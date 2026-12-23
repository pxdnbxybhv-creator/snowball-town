// 灯光烘焙：把 layout.lamps 变成一张 2D 地面灯光图 + 一个低清体积灯光图（GPU 一次性完成，几十毫秒）。
// 建筑按“高度场”遮挡：沿光线步进，得到柔和的墙后阴影；同时算天空可见度（环境遮蔽）和月光可见度。
import * as THREE from 'three';
import { TOWN, VOL, setTownVariant } from './shading.js';
import { fsMaterial, drawPass, halfTarget } from './post-pass.js';
import { MOON_LIGHT_DIR } from './sky-palette.js';

const OCC = 768, GND = 1024, VIS = 512, VOLN = 176;
const toHalf = THREE.DataUtils.toHalfFloat;

/** 把碰撞体画成高度场（世界绝对高度） */
function occluders(layout, heightAt, rect) {
  const N = OCC, data = new Float32Array(N * N).fill(-50), sx = rect.w / N, sz = rect.h / N;
  for (const c of layout.colliders) {
    const g = heightAt(c.x, c.z);
    if (c.noShot && c.mat !== 'foliage') continue;                                 // 隐形边界不挡光
    if (c.y0 > g + 0.9 || c.y1 < g + 0.35) continue;                                // 悬空屋檐、矮台阶不参与
    if (c.type === 'cyl' ? c.r < 0.24 : Math.min(c.hx, c.hz) < 0.09) continue;      // 灯柱、栏杆不挡光
    const yaw = c.yaw || 0, cs = Math.cos(yaw), sn = Math.sin(yaw);
    const ex = c.type === 'box' ? Math.abs(c.hx * cs) + Math.abs(c.hz * sn) : c.r, ez = c.type === 'box' ? Math.abs(c.hx * sn) + Math.abs(c.hz * cs) : c.r;
    const x0 = Math.max(0, Math.floor((c.x - ex - rect.x) / sx)), x1 = Math.min(N - 1, Math.ceil((c.x + ex - rect.x) / sx));
    const z0 = Math.max(0, Math.floor((c.z - ez - rect.y) / sz)), z1 = Math.min(N - 1, Math.ceil((c.z + ez - rect.y) / sz));
    for (let k = z0; k <= z1; k++) for (let i = x0; i <= x1; i++) {
      const dx = rect.x + (i + 0.5) * sx - c.x, dz = rect.y + (k + 0.5) * sz - c.z; let y = c.y1;
      if (c.type === 'box') { if (Math.abs(dx * cs - dz * sn) > c.hx || Math.abs(dx * sn + dz * cs) > c.hz) continue; } else {
        const d = Math.hypot(dx, dz) / c.r; if (d > 1) continue;
        if (c.mat === 'foliage') y = c.y0 + (c.y1 - c.y0) * (1 - d * 0.82);          // 树冠当圆锥
      }
      const o = k * N + i; if (y > data[o]) data[o] = y;
    }
  }
  const h = new Uint16Array(N * N); for (let i = 0; i < h.length; i++) h[i] = toHalf(data[i]);
  const t = new THREE.DataTexture(h, N, N, THREE.RedFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

function heightTexture(heightAt, rect) {
  const N = 192, a = new Float32Array(N * N); let lo = 1e9, hi = -1e9;
  for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) { const y = heightAt(rect.x + ((i + 0.5) / N) * rect.w, rect.y + ((k + 0.5) / N) * rect.h); a[k * N + i] = y; lo = Math.min(lo, y); hi = Math.max(hi, y); }
  const r = Math.max(hi - lo, 1e-3), h = new Uint16Array(N * N); for (let i = 0; i < h.length; i++) h[i] = toHalf((a[i] - lo) / r);
  const t = new THREE.DataTexture(h, N, N, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return { tex: t, lo, range: r, hills: r > 0.3 };
}

const COMMON = /* glsl */`
uniform sampler2D tOcc; uniform sampler2D tHgt; uniform vec2 uHgtR; uniform vec4 uRect; uniform float uLayer; // <0 表示贴地
float groundY(vec2 uv) { return uHgtR.x + uHgtR.y * texture(tHgt, uv).r; }
float occ(vec2 w) { return textureLod(tOcc, (w - uRect.xy) * uRect.zw, 0.0).r; }
float layerY() { return uLayer < 0.0 ? 0.12 : ${VOL.y0} + ${VOL.a} * uLayer + ${VOL.b} * uLayer * uLayer; }
`;

const LAMP_VERT = /* glsl */`
in vec4 iLamp; in vec4 iCol; uniform vec4 uRect; out vec2 vW; flat out vec4 vLamp; flat out vec4 vCol;
void main() {
  vLamp = iLamp; vCol = iCol; vW = iLamp.xz + position.xy * iLamp.w;
  gl_Position = vec4((vW - uRect.xy) * uRect.zw * 2.0 - 1.0, 0.0, 1.0);
}`;
const LAMP_FRAG = /* glsl */`
in vec2 vW; flat in vec4 vLamp; flat in vec4 vCol;
${COMMON}
#ifdef MRT
layout(location = 0) out vec4 oC; layout(location = 1) out vec4 oD;
#else
layout(location = 0) out vec4 oC; uniform float uWhich;
#endif
float visible(vec3 a, vec3 b) {
  // a 受光点 → b 灯。两端各容忍一小段“在墙体内”的情况（墙面贴图采样、贴墙的灯）
  vec2 d = b.xz - a.xz; float len = max(length(d), 1e-3), v = 1.0; int N = int(clamp(len * 4.2, 7.0, 40.0));
  float skipA = min(0.55 / len, 0.3), skipB = 1.0 - min(0.5 / len, 0.3);
  for (int i = 0; i < N; i++) {
    float t = mix(skipA, skipB, (float(i) + 0.5) / float(N)); vec3 p = mix(a, b, t);
    float over = occ(p.xz) - p.y;                 // > 0 被挡
    float pen = 0.05 + 0.34 * t * (1.0 - t) * min(len, 9.0) * 0.35;
    v = min(v, 1.0 - smoothstep(-pen, pen * 0.6, over));
  }
  return v;
}
void main() {
  vec2 uv = (vW - uRect.xy) * uRect.zw; vec3 p = vec3(vW.x, groundY(uv) + layerY(), vW.y);
  vec3 L = vLamp.xyz - p; float d2 = dot(L, L), r = vLamp.w, q = d2 / (r * r);
  if (q >= 1.0) discard;
  float w = 1.0 - q; w *= w;
  float e = 21.0 * w / (d2 + 2.2);
  e *= mix(1.0, visible(p, vLamp.xyz), 0.97);
  vec3 c = vCol.rgb * e; float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
  vec3 dir = L / max(sqrt(d2), 1e-3);
  vec4 D = vec4(dir * lum, vCol.a * lum);
  #ifdef MRT
  oC = vec4(c, 0.0); oD = D;
  #else
  oC = uWhich < 0.5 ? vec4(c, 0.0) : D;
  #endif
}`;

const VIS_FRAG = /* glsl */`
in vec2 vUv; layout(location = 0) out vec4 o; ${COMMON}
uniform vec3 uMoon; uniform float uMode;
float skyVis(vec3 p) {
  float s = 0.0;
  for (int a = 0; a < 14; a++) {
    float an = (float(a) + 0.5) / 14.0 * 6.2831853; vec2 dir = vec2(cos(an), sin(an)); float mx = 0.0;
    for (int k = 0; k < 7; k++) {
      float f = (float(k) + 0.6) / 7.0, dist = 0.12 + 11.0 * f * f;
      mx = max(mx, (occ(p.xz + dir * dist) - p.y) / dist);
    }
    s += 1.0 / (1.0 + mx * mx);
  }
  return s / 14.0;
}
void main() {
  vec3 p = vec3(uRect.x + vUv.x / uRect.z, 0.0, uRect.y + vUv.y / uRect.w); p.y = groundY(vUv) + layerY();
  if (uMode < 0.5) { o = vec4(skyVis(p)); return; }
  float v = 1.0; vec2 dir = uMoon.xz / length(uMoon.xz); float tn = uMoon.y / length(uMoon.xz);
  for (int i = 0; i < 48; i++) { float t = 0.15 + 0.36 * float(i); float over = occ(p.xz + dir * t) - (p.y + tn * t); float pen = 0.06 + t * 0.035; v = min(v, 1.0 - smoothstep(-pen, pen, over)); }
  o = vec4(v, skyVis(p), 0.0, 1.0);
}`;

// 合成：直射 + 一次反弹（模糊后的暖光，让阴影里也有一点暖意），alpha 写入天空可见度
const COMP_FRAG = /* glsl */`
in vec2 vUv; layout(location = 0) out vec4 o; uniform sampler2D tC, tB, tV;
void main() { vec3 c = max(texture(tC, vUv).rgb, vec3(0.0)); vec3 b = max(texture(tB, vUv).rgb, vec3(0.0)); c += b * 0.10; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c *= (l + 0.02) / (l + 0.13);          // 趾部：弱光更快退回冷蓝
  c = mix(vec3(l) * vec3(1.02, 1.0, 0.92), c, 0.42 + 0.58 * smoothstep(0.02, 0.62, l));   // 微弱的暖光降饱和，雪地暗部不发棕
  c /= 1.0 + 0.17 * dot(c, vec3(0.2126, 0.7152, 0.0722));                               // 肩部：灯下的雪不烧白
  o = vec4(min(c, vec3(20.0)), 0.30 + 0.70 * clamp(texture(tV, vUv).r, 0.0, 1.0)); }`;
const BLUR_FRAG = /* glsl */`
in vec2 vUv; layout(location = 0) out vec4 o; uniform sampler2D tC; uniform vec2 uStep;
void main() { vec4 s = vec4(0.0); float w = 0.0; for (int i = -6; i <= 6; i++) { float g = exp(-float(i * i) / 14.0); s += texture(tC, vUv + uStep * float(i)) * g; w += g; } o = s / w; }`;

export class LightBake {
  constructor(renderer, layout, world) {
    this.renderer = renderer; this.layout = layout;
    const b = layout.bounds, m = 14, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, s = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) + m * 2;
    const rect = this.rect = new THREE.Vector4(cx - s / 2, cz - s / 2, s, s), r = { x: rect.x, y: rect.y, w: s, h: s };
    const hAt = (x, z) => world.heightAt(x, z), H = heightTexture(hAt, r);
    this.hgt = H; this.occ = occluders(layout, hAt, r);
    TOWN.uTownRect.value.set(rect.x, rect.y, 1 / s, 1 / s);
    TOWN.uTownHgt.value = H.tex; TOWN.uTownHgtR.value.set(H.lo, H.range);
    setTownVariant({ hills: H.hills });

    // 目标
    this.gC = halfTarget(GND, GND, {}); this.gD = halfTarget(VIS, VIS); this.gX = new THREE.WebGLRenderTarget(VIS, VIS, { depthBuffer: false });
    const o3 = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false };
    this.vC = new THREE.WebGL3DRenderTarget(VOLN, VOLN, VOL.layers, o3); this.vD = new THREE.WebGL3DRenderTarget(VOLN, VOLN, VOL.layers, o3);
    this.vC.texture.wrapR = this.vD.texture.wrapR = THREE.ClampToEdgeWrapping;
    this.run();
  }

  run() {
    const { renderer, layout, rect } = this, prevRT = renderer.getRenderTarget(), prevAuto = renderer.autoClear, cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha();
    const uR = new THREE.Vector4(rect.x, rect.y, 1 / rect.z, 1 / rect.w), base = { tOcc: { value: this.occ }, tHgt: { value: this.hgt.tex }, uHgtR: { value: new THREE.Vector2(this.hgt.lo, this.hgt.range) }, uRect: { value: uR }, uLayer: { value: -1 } };
    // 灯实例
    const L = layout.lamps, n = L.length, A = new Float32Array(Math.max(n, 1) * 4), B = new Float32Array(Math.max(n, 1) * 4), col = new THREE.Color(), fires = layout.fires || [];
    L.forEach((l, i) => {
      const fire = fires.some((f) => Math.hypot(f.x - l.x, f.z - l.z) < 1.2) ? 1 : 0;
      col.set(l.color ?? (fire ? '#ff8a3a' : '#ffb765')); const k = l.intensity ?? 1, lum = col.r * 0.2126 + col.g * 0.7152 + col.b * 0.0722;
      if (col.r > col.b) { col.r += (lum - col.r) * 0.12; col.g = (col.g + (lum - col.g) * 0.12) * 1.2; col.b += (lum - col.b) * 0.24; }   // 暖光略偏金白：落在雪上才像雪而不是沙
      A.set([l.x, l.y, l.z, l.radius ?? 11], i * 4); B.set([col.r * k, col.g * k, col.b * k, fire], i * 4);
    });
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('iLamp', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = n;
    const lm = new THREE.ShaderMaterial({ name: 'bakeLamp', glslVersion: THREE.GLSL3, vertexShader: LAMP_VERT, fragmentShader: LAMP_FRAG, uniforms: { ...base, uWhich: { value: 0 } }, depthTest: false, depthWrite: false, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, lm); mesh.frustumCulled = false; const sc = new THREE.Scene(); sc.add(mesh); const cam = new THREE.Camera();
    const vis = fsMaterial('bakeVis', VIS_FRAG, { ...base, uMoon: { value: MOON_LIGHT_DIR }, uMode: { value: 0 } });
    const blur = fsMaterial('bakeBlur', BLUR_FRAG, { tC: { value: null }, uStep: { value: new THREE.Vector2() } });
    const comp = fsMaterial('bakeComp', COMP_FRAG, { tC: { value: null }, tB: { value: null }, tV: { value: null } });
    renderer.setClearColor(0, 0); renderer.autoClear = false;
    const lamps = (rt, layer, which) => { lm.uniforms.uWhich.value = which; renderer.setRenderTarget(rt, layer); renderer.clear(true, false, false); if (n) renderer.render(sc, cam); };
    const bounce = (src, a, b) => { blur.uniforms.tC.value = src; blur.uniforms.uStep.value.set(1 / 64, 0).multiplyScalar(0.55); drawPass(renderer, blur, a); blur.uniforms.tC.value = a.texture; blur.uniforms.uStep.value.set(0, 1 / 64).multiplyScalar(0.55); drawPass(renderer, blur, b); };
    const b1 = halfTarget(64, 64), b2 = halfTarget(64, 64);
    // 地面
    { const t = halfTarget(GND, GND);
      lamps(t, 0, 0); lamps(this.gD, 0, 1);
      vis.uniforms.uMode.value = 1; drawPass(renderer, vis, this.gX);
      vis.uniforms.uMode.value = 0; const v = halfTarget(VIS, VIS); drawPass(renderer, vis, v);
      bounce(t.texture, b1, b2); comp.uniforms.tC.value = t.texture; comp.uniforms.tB.value = b2.texture; comp.uniforms.tV.value = v.texture; drawPass(renderer, comp, this.gC);
      t.dispose(); v.dispose(); }
    // 体积
    { const t = halfTarget(VOLN, VOLN), v = halfTarget(VOLN, VOLN);
      for (let k = 0; k < VOL.layers; k++) {
        base.uLayer.value = k; lamps(t, 0, 0); lamps(this.vD, k, 1); drawPass(renderer, vis, v);
        bounce(t.texture, b1, b2); comp.uniforms.tC.value = t.texture; comp.uniforms.tB.value = b2.texture; comp.uniforms.tV.value = v.texture; drawPass(renderer, comp, this.vC, k);
      }
      t.dispose(); v.dispose(); }
    b1.dispose(); b2.dispose(); g.dispose(); lm.dispose(); vis.dispose(); blur.dispose(); comp.dispose();
    renderer.setRenderTarget(prevRT); renderer.autoClear = prevAuto; renderer.setClearColor(cc, ca);
    TOWN.uTownVolC.value = this.vC.texture; TOWN.uTownVolD.value = this.vD.texture;
  }
}
