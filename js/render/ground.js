// 地面：覆盖全图并延伸到远山脚下的一整块地形网格 + 多材质雪地着色 + 动态脚印贴图
import * as THREE from 'three';
import { TOWN, townMaterial } from './shading.js';
import { fsMaterial, drawPass } from './post-pass.js';

const ENV = new URL('../../assets/env/', import.meta.url);
const ICE_N = 10, MASK = 512, LAYERS = ['cobble', 'setts', 'planks', 'ice', 'snow'];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

async function loadPixels(url, w, h) {
  const img = new Image(); img.src = url; await img.decode();
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, w, h);
  const d = x.getImageData(0, 0, w, h).data; c.width = c.height = 1; return d;
}

/** 载入 CC0 地表贴图并打包成两张纹理数组：A = 反照率 + 高度，B = 法线 xy */
export async function loadGroundTextures(size, aniso, progress) {
  const px = size * size, A = new Uint8Array(px * 4 * 4), B = new Uint8Array(px * 2 * 5);
  let done = 0; const tick = () => progress?.(++done / 9);
  await Promise.all(LAYERS.map(async (name, i) => {
    const n = await loadPixels(new URL(`${name}_n.webp`, ENV), size, size * 3); tick();
    for (let k = 0, o = i * px * 2; k < px; k++) { B[o++] = n[k * 4]; B[o++] = n[(k + px) * 4]; }
    if (i < 4) {
      const c = await loadPixels(new URL(`${name}_c.webp`, ENV), size, size); tick();
      for (let k = 0, o = i * px * 4; k < px; k++) { A[o++] = c[k * 4]; A[o++] = c[k * 4 + 1]; A[o++] = c[k * 4 + 2]; A[o++] = n[(k + px * 2) * 4]; }
    }
  }));
  const mk = (data, n, fmt, srgb) => {
    const t = new THREE.DataArrayTexture(data, size, size, n); t.format = fmt; t.type = THREE.UnsignedByteType; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.unpackAlignment = 1; t.needsUpdate = true; return t;
  };
  return { albedo: mk(A, 4, THREE.RGBAFormat, true), normal: mk(B, 5, THREE.RGFormat, false) };
}

const PARS = /* glsl */`
#define ICE_N ${ICE_N}
uniform sampler2D uGndC, uGndD, uGndX, uGndM, uFoot;
uniform highp sampler2DArray uGndA, uGndB;
uniform vec4 uFootC;   // 窗口中心 xz, 1/窗口边长, 纹素
uniform vec4 uIceP[ICE_N]; uniform vec3 uIceL[ICE_N];   // 冰湖周围的灯，用于冰面倒影
vec4 gC = vec4(0.0, 0.0, 0.0, 1.0), gD = vec4(0.0); vec3 gIce = vec3(0.0);
// 冰刀划痕：每格一段圆弧，宽度按屏幕像素自适应
float gSkate(vec2 p, float s) {
  vec2 c = floor(p / s), f = (p / s - c - 0.5) * s; vec2 k = mod(c, 311.0); vec3 h = fract(vec3(k.xyx) * vec3(0.1031, 0.1030, 0.0973)); h += dot(h, h.yzx + 33.33); h = fract((h.xxy + h.yzz) * h.zyx);
  float r = s * (0.20 + 0.22 * h.x); vec2 q = f - (h.yz - 0.5) * (s - 2.0 * r) * 0.9; float l = length(q), w = 0.004 + (abs(dFdx(p.x)) + abs(dFdy(p.x))) * 0.5;
  float a = fract(atan(q.y, q.x) / 6.2831853 + h.z * 7.0); return (1.0 - smoothstep(w * 0.4, w, abs(l - r))) * smoothstep(0.0, 0.12, a) * (1.0 - smoothstep(0.20 + 0.35 * h.x, 0.42 + 0.35 * h.x, a));
}
`;

const CODE = /* glsl */`
{
  vec2 P = vTownPos.xz, gUV = (P - uTownRect.xy) * uTownRect.zw;
  vec2 dPx = dFdx(P), dPy = dFdy(P);
  float gDist = length(vViewPosition), gNear = 1.0 - smoothstep(14.0, 46.0, gDist);
  vec4 n0 = texture2D(uTownNoise, P * 0.0173), n1 = texture2D(uTownNoise, P * 0.094 + 0.37), n2 = texture2D(uTownNoise, P * 0.71);
  vec4 X = texture2D(uGndX, gUV); vec4 M = texture2D(uGndM, gUV);
  gC = texture2D(uGndC, gUV); gD = texture2D(uGndD, gUV);
  townFarShadow = X.r;
  vec3 gG = townToWorld(normal);

  // 各地表权重：柔边遮罩 + 噪声，得到自然破碎的交界
  float jag = (n2.r - 0.5) * 0.34 + (n2.b - 0.5) * 0.2;
  float wR = smoothstep(0.36, 0.60, M.r + jag), wS = smoothstep(0.36, 0.60, M.g + jag), wW = smoothstep(0.42, 0.56, M.b + jag * 0.35), wI = smoothstep(0.40, 0.55, M.a + jag * 0.6);
  float wT = wR + wS + wW + wI; if (wT > 1.0) { wR /= wT; wS /= wT; wW /= wT; wI /= wT; wT = 1.0; }

  // 蓬松新雪
  vec2 q1 = P * 0.42, q2 = mat2(0.8, -0.6, 0.6, 0.8) * P * 0.155;
  vec2 s1 = textureGrad(uGndB, vec3(q1, 4.0), dPx * 0.42, dPy * 0.42).rg - 0.5; s1.y = -s1.y;
  vec2 s2 = textureGrad(uGndB, vec3(q2, 4.0), dPx * 0.155, dPy * 0.155).rg - 0.5;
  s2 = mat2(0.8, 0.6, -0.6, 0.8) * vec2(s2.x, -s2.y);
  // 风纹：沿风向拉长的细波
  vec2 wv = vec2(0.82, 0.57); vec2 wq = vec2(dot(P, wv), dot(P, vec2(-wv.y, wv.x)));
  float rA = texture2D(uTownNoise, vec2(wq.x * 0.30 + n1.r * 0.25, wq.y * 0.045)).g;
  #ifdef TOWN_LOW
  float rB = rA;
  #else
  float rB = texture2D(uTownNoise, vec2((wq.x + 0.09) * 0.30 + n1.r * 0.25, wq.y * 0.045)).g;
  #endif
  float ripple = (rA - rB) * smoothstep(0.42, 0.72, n1.g) * 2.6;
  vec2 slope = s1 * 1.05 + s2 * 2.0 + (n1.ba - 0.5) * 0.16 + wv * ripple * 0.6 + (n2.ba - 0.5) * 0.07 * gNear;
  slope *= mix(0.55, 1.0, gNear);
  float tone = n0.r * 0.6 + n1.g * 0.4;
  #ifdef TOWN_LOW
  float gClose = 0.0; vec4 n3 = vec4(0.5);
  #else
  float gClose = 1.0 - smoothstep(3.0, 11.0, gDist); vec4 n3 = texture2D(uTownNoise, P * 3.3 + 0.21);
  #endif
  slope += (n3.ba - 0.5) * 0.30 * gClose;                 // 近处的雪粒
  vec3 alb = mix(vec3(0.755, 0.835, 0.945), vec3(0.90, 0.94, 0.985), smoothstep(0.25, 0.7, tone + (s1.x + s1.y) * 0.4));
  alb *= 1.0 + (n3.r - 0.5) * 0.10 * gClose;
  float rough = 0.78, cover = 1.0, dirt = 0.0;

  // 脚印、拖痕、弹坑（跟随玩家的滚动窗口）
  vec2 fo = abs(P - uFootC.xy) * uFootC.z * 2.0; float fIn = 1.0 - smoothstep(0.86, 0.97, max(fo.x, fo.y));
  float foot = 0.0; vec2 footS = vec2(0.0);
  if (fIn > 0.0) {
    vec2 fu = P * uFootC.z; float e = uFootC.w;
    vec4 f0 = texture2D(uFoot, fu); float fx = texture2D(uFoot, fu + vec2(e, 0.0)).r - texture2D(uFoot, fu - vec2(e, 0.0)).r, fz = texture2D(uFoot, fu + vec2(0.0, e)).r - texture2D(uFoot, fu - vec2(0.0, e)).r;
    foot = f0.r * fIn; dirt = f0.g * fIn; footS = vec2(fx, fz) * fIn;
  }

  if (wT > 0.004) {
    float bare = 0.0;
    if (wR + wS > 0.004) {
      // 清扫过的鹅卵石 / 小方石：缝隙里嵌着雪，成片的压实雪斑
      vec3 cA = vec3(0.0); vec2 cN = vec2(0.0); float cH = 0.0, k = 1.0 / max(wR + wS, 1e-4);
      if (wR > 0.004) { vec4 t = textureGrad(uGndA, vec3(P * 0.60, 0.0), dPx * 0.60, dPy * 0.60); vec2 m = textureGrad(uGndB, vec3(P * 0.60, 0.0), dPx * 0.60, dPy * 0.60).rg - vec2(0.514, 0.512); cA += t.rgb * wR * k; cH += t.a * wR * k; cN += m * wR * k * 2.0; }
      if (wS > 0.004) { vec4 t = textureGrad(uGndA, vec3(P * 0.62, 1.0), dPx * 0.62, dPy * 0.62); vec2 m = textureGrad(uGndB, vec3(P * 0.62, 1.0), dPx * 0.62, dPy * 0.62).rg - vec2(0.506, 0.504); cA += t.rgb * wS * k; cH += t.a * wS * k; cN += m * wS * k * 2.0; }
      float inside = max(M.r, M.g);
      float patchy = n1.r * 0.62 + n0.g * 0.30 + (n2.g - 0.5) * 0.30 + (1.0 - smoothstep(0.55, 0.98, inside)) * 0.42;
      // 高度混合：斑块强的地方石头被埋住，弱的地方只剩缝里的雪
      float sn = smoothstep(-0.10, 0.12, patchy - 0.30 - cH * 0.62);
      sn = max(sn, smoothstep(0.42, 0.10, cH) * 0.75);
      float w = wR + wS;
      cA = pow(max(cA, vec3(0.0)), vec3(1.08)) * vec3(0.76, 0.86, 1.02) * mix(0.82, 1.18, n1.a);
      vec3 packed = mix(vec3(0.60, 0.66, 0.76), vec3(0.80, 0.85, 0.92), smoothstep(0.2, 0.9, patchy));
      alb = mix(alb, mix(cA, packed, sn), w);
      rough = mix(rough, mix(mix(0.62, 0.40, cH), 0.60, sn), w);
      slope = mix(slope, mix(cN * vec2(1.0, -1.0), slope * 0.42 + cN * vec2(1.0, -1.0) * 0.22, sn), w);
      cover = mix(cover, sn * 0.55, w); foot *= 1.0 - w * (1.0 - sn * 0.45); footS *= 1.0 - w * (1.0 - sn * 0.45);
    }
    if (wW > 0.004) {
      vec2 u = P * 0.5; vec4 t = textureGrad(uGndA, vec3(u, 2.0), dPx * 0.5, dPy * 0.5); vec2 m = textureGrad(uGndB, vec3(u, 2.0), dPx * 0.5, dPy * 0.5).rg - 0.5;
      float sn = smoothstep(0.50, 0.70, n1.r * 0.6 + n2.r * 0.42 + (1.0 - smoothstep(0.6, 1.0, M.b)) * 0.3 - t.a * 0.10);
      alb = mix(alb, mix(t.rgb * vec3(1.05, 0.92, 0.82), vec3(0.80, 0.85, 0.93), sn), wW); rough = mix(rough, mix(0.62, 0.75, sn), wW);
      slope = mix(slope, mix(m * vec2(1.6, -1.6), slope * 0.5, sn), wW); cover = mix(cover, sn * 0.7, wW); foot *= 1.0 - wW * 0.75; footS *= 1.0 - wW * 0.75;
    }
    if (wI > 0.004) {
      // 冰：两层视差（表层划痕、深处裂纹与气泡），薄雪吹成条带
      vec3 vW = townToWorld(normalize(vViewPosition)); vec2 par = vW.xz / max(vW.y, 0.25);
      vec2 u = P * 0.16, uD = (P - par * 0.16) * 0.16;
      vec4 deep = textureGrad(uGndA, vec3(uD, 3.0), dPx * 0.16, dPy * 0.16); vec4 top = textureGrad(uGndA, vec3(u * 2.7 + 0.31, 3.0), dPx * 0.43, dPy * 0.43);
      float crack = smoothstep(0.30, 0.72, deep.g), fine = smoothstep(0.42, 0.85, top.g);
      float scr = clamp(gSkate(P, 6.1) + gSkate(mat2(0.8, -0.6, 0.6, 0.8) * P + 3.7, 4.3) + gSkate(mat2(0.6, 0.8, -0.8, 0.6) * P - 9.1, 7.7) + gSkate(P.yx + 21.3, 3.1), 0.0, 1.0) * gNear * (0.45 + 0.8 * n2.r);
      vec2 bq = (P - par * 0.09) * 5.0; vec2 bc = floor(bq); vec3 bh = fract(sin(vec3(dot(bc, vec2(12.98, 78.2)), dot(bc, vec2(39.3, 11.1)), dot(bc, vec2(73.1, 52.7)))) * 43758.5);
      float bub = step(0.80, bh.z) * (1.0 - smoothstep(0.05, 0.20 * bh.x + 0.07, length(fract(bq) - 0.3 - 0.4 * bh.xy))) * gNear;
      float sn = smoothstep(0.50, 0.95, rA * 0.34 + n1.r * 0.62 + (n2.r - 0.5) * 0.16 + (1.0 - smoothstep(0.5, 0.98, M.a)) * 0.45);
      vec3 ice = mix(vec3(0.050, 0.140, 0.195), vec3(0.24, 0.43, 0.52), crack * 0.8 + fine * 0.18) + bub * vec3(0.16, 0.24, 0.28);
      ice = mix(ice, vec3(0.58, 0.72, 0.82), scr * 0.42);
      alb = mix(alb, mix(ice, vec3(0.82, 0.88, 0.95), sn), wI); rough = mix(rough, mix(0.09 + 0.30 * scr + 0.08 * fine, 0.72, sn), wI);
      slope = mix(slope, mix((n2.ba - 0.5) * 0.03 + s2 * 0.12, slope * 0.6, sn), wI); cover = mix(cover, sn * 0.8, wI); foot *= 1.0 - wI * 0.9; footS *= 1.0 - wI * 0.9;
      // 周围灯火在冰面上拉长的倒影
      vec3 iN = normalize(vec3(slope.x * 0.6, 1.0, slope.y * 0.6)), iV = normalize(vW + vec3(0.0, 1e-3, 0.0)), iS = vec3(0.0); float iA = 0.0055 + 0.03 * scr;
      for (int i = 0; i < ICE_N; i++) {
        vec3 iL = uIceP[i].xyz - vTownPos; float i2 = dot(iL, iL); if (i2 > uIceP[i].w) continue; iL /= sqrt(i2);
        vec3 iH = normalize(iL + iV); float nh = clamp(dot(iN, iH), 0.0, 1.0), q = nh * nh * (iA - 1.0) + 1.0, vh = 1.0 - clamp(dot(iV, iH), 0.0, 1.0);
        float vh2 = vh * vh; iS += uIceL[i] * min(iA / (3.1416 * q * q), 40.0) * (0.04 + 0.96 * vh2 * vh2 * vh) * (1.0 - i2 / uIceP[i].w) / (1.0 + i2 * 0.02);
      }
      gIce = iS * wI * (1.0 - sn);
    }
  }

  alb *= mix(vec3(1.0), vec3(0.66, 0.76, 0.92), clamp(foot, 0.0, 1.0) * 0.55);
  alb = mix(alb, vec3(0.17, 0.17, 0.20), clamp(dirt, 0.0, 1.0) * 0.6);
  rough = mix(rough, 0.62, clamp(foot, 0.0, 1.0) * 0.5);
  gC.a *= 1.0 - clamp(foot, 0.0, 1.0) * 0.35;
  diffuseColor.rgb = alb; roughnessFactor = clamp(rough, 0.06, 1.0); metalnessFactor = 0.0;
  slope += footS * 1.7;
  vec3 nn = vec3(gG.x / max(gG.y, 0.2) + slope.x, 1.0, gG.z / max(gG.y, 0.2) + slope.y);
  normal = normalize(townToView(nn)); townN = townToWorld(normal);
  townSnow = cover; totalEmissiveRadiance += gIce;
}
`;

/** 滚动窗口脚印贴图。R = 压痕深度，G = 焦黑/湿痕 */
class SnowTrails {
  constructor(renderer, size, world) {
    this.renderer = renderer; this.size = size; this.world = world; this.cx = 1e9; this.cz = 1e9; this.queue = []; this.fade = 0; this.max = 256;
    this.rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.UnsignedByteType, format: THREE.RGFormat, depthBuffer: false, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    this.uniform = new THREE.Vector4(0, 0, 1 / world, 1 / size);
    const g = this.geo = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.b = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 4), 4); this.a.setUsage(THREE.DynamicDrawUsage); this.b.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iA', this.a); g.setAttribute('iB', this.b);
    this.mat = new THREE.ShaderMaterial({
      name: 'snowStamp', glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, side: THREE.DoubleSide, transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      vertexShader: 'in vec4 iA; in vec4 iB; out vec2 vQ; flat out vec4 vB; void main() { vQ = position.xy * 1.4; vB = iB; vec2 d = iB.xy, q = iA.xy + (vec2(-d.y, d.x) * vQ.x * iA.z + d * vQ.y * iA.w); gl_Position = vec4(q * 2.0 - 1.0, 0.0, 1.0); }',
      fragmentShader: `in vec2 vQ; flat in vec4 vB; layout(location = 0) out vec4 o;
void main() { float r = length(vQ); float w = atan(vQ.y, vQ.x + 1e-5); r *= 1.0 + 0.05 * sin(w * 5.0 + vB.z * 40.0); float d = 1.0 - smoothstep(0.55, 1.02, r); o = vec4(d * vB.z, (1.0 - smoothstep(0.1, 1.25, r)) * vB.w, 0.0, 1.0); }`,
    });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.scene = new THREE.Scene(); this.scene.add(this.mesh); this.cam = new THREE.Camera();
    this.fadeMat = fsMaterial('snowFade', 'layout(location = 0) out vec4 o; uniform vec4 uV; void main() { o = uV; }', { uV: { value: new THREE.Vector4() } }, { transparent: true, blending: THREE.CustomBlending, blendEquation: THREE.ReverseSubtractEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor });
    this.clear();
  }
  clear() { const r = this.renderer, p = r.getRenderTarget(), c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); r.setRenderTarget(this.rt); r.clear(true, false, false); r.setRenderTarget(p); r.setClearColor(c, a); this.queue.length = 0; }
  stamp(x, z, rx, ry, dx, dz, depth, dirt) { if (this.queue.length < this.max * 7) this.queue.push(x, z, rx, ry, dx, dz, depth, dirt); }
  update(dt, x, z) {
    const r = this.renderer, W = this.world, step = W / 32, cx = Math.round(x / step) * step, cz = Math.round(z / step) * step, prev = r.getRenderTarget(), auto = r.autoClear; let bound = false;
    const bind = () => { if (!bound) { r.autoClear = false; bound = true; } };
    if (cx !== this.cx || cz !== this.cz) { bind(); this._scroll(cx, cz); this.cx = cx; this.cz = cz; this.uniform.x = cx; this.uniform.y = cz; }
    this.fade += dt;
    if (this.fade > 0.42) { this.fade = 0; bind(); this.fadeMat.uniforms.uV.value.set(1 / 255, 1.4 / 255, 0, 0); drawPass(r, this.fadeMat, this.rt); }
    if (this.queue.length) {
      bind(); const q = this.queue, A = this.a.array, B = this.b.array; let n = 0;
      for (let i = 0; i < q.length && n < this.max; i += 8) {
        if (Math.abs(q[i] - cx) > W * 0.5 + 1 || Math.abs(q[i + 1] - cz) > W * 0.5 + 1) continue;
        const u = q[i] / W, v = q[i + 1] / W, fu = u - Math.floor(u), fv = v - Math.floor(v), e = Math.max(q[i + 2], q[i + 3]) * 1.45 / W;
        for (let ox = -1; ox <= 1; ox++) for (let oz = -1; oz <= 1; oz++) {           // 跨边的印子在另一侧补画
          const X = fu + ox, Z = fv + oz; if (X < -e || X > 1 + e || Z < -e || Z > 1 + e || n >= this.max) continue;
          A.set([X, Z, q[i + 2] / W, q[i + 3] / W], n * 4); B.set([q[i + 4], q[i + 5], q[i + 6], q[i + 7]], n * 4); n++;
        }
      }
      q.length = 0;
      if (n) { this.a.clearUpdateRanges(); this.b.clearUpdateRanges(); this.a.addUpdateRange(0, n * 4); this.b.addUpdateRange(0, n * 4); this.a.needsUpdate = this.b.needsUpdate = true; this.geo.instanceCount = n; r.setRenderTarget(this.rt); r.render(this.scene, this.cam); }
    }
    if (bound) { r.setRenderTarget(prev); r.autoClear = auto; }
  }
  /** 窗口移动时把新进入的条带清空 */
  _scroll(cx, cz) {
    const r = this.renderer, W = this.world, S = this.size, dx = cx - this.cx, dz = cz - this.cz;
    if (Math.abs(dx) >= W || Math.abs(dz) >= W) { this.clear(); return; }
    const c = r.getClearColor(new THREE.Color()), a = r.getClearAlpha(); r.setClearColor(0, 0); r.setRenderTarget(this.rt);
    const strip = (from, len, vertical) => {                                          // from: 世界坐标起点，len: 长度
      let p = ((from / W) % 1 + 1) % 1 * S, l = (len / W) * S;
      while (l > 0.01) { const k = Math.min(l, S - p); const s0 = Math.floor(p), s1 = Math.ceil(k) + 1; this.rt.scissorTest = true; if (vertical) this.rt.scissor.set(s0, 0, s1, S); else this.rt.scissor.set(0, s0, S, s1); r.setRenderTarget(this.rt); r.clear(true, false, false); l -= k; p = 0; }
      this.rt.scissorTest = false; this.rt.scissor.set(0, 0, S, S);
    };
    if (dx) strip(dx > 0 ? this.cx + W / 2 : cx - W / 2, Math.abs(dx), true);
    if (dz) strip(dz > 0 ? this.cz + W / 2 : cz - W / 2, Math.abs(dz), false);
    r.setClearColor(c, a);
  }
}

export class Ground {
  constructor(stage, layout, world, bake, noise) { this.stage = stage; this.layout = layout; this.world = world; this.bake = bake; this.noise = noise; }

  async load(quality, progress) {
    const { bake, stage } = this, hi = quality === 'high';
    const tex = this.tex = await loadGroundTextures(hi ? 1024 : 512, hi ? 8 : 4, progress);
    this.mask = this._mask();
    this.trails = new SnowTrails(stage.renderer, hi ? 2048 : 1024, 56);
    const U = { uGndC: { value: bake.gC.texture }, uGndD: { value: bake.gD.texture }, uGndX: { value: bake.gX.texture }, uGndM: { value: this.mask.tex }, uGndA: { value: tex.albedo }, uGndB: { value: tex.normal }, uFoot: { value: this.trails.rt.texture }, uFootC: { value: this.trails.uniform }, ...this._iceLamps() };
    const mat = this.material = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }); mat.name = 'ground';
    townMaterial(mat, { surface: { pars: PARS, code: CODE, uniforms: U }, glint: true, sparkle: 1 });
    this.mesh = new THREE.Mesh(this._geometry(quality), mat); this.mesh.receiveShadow = true; this.mesh.castShadow = false; this.mesh.name = 'ground'; this.mesh.matrixAutoUpdate = false; this.mesh.frustumCulled = false;
    stage.scene.add(this.mesh);
  }

  /** 冰面附近最亮的几盏灯 */
  _iceLamps() {
    const w = this.world, c = new THREE.Color(), near = (l) => { for (const r of [2, 5, 8.5]) for (let a = 0; a < 6.28; a += 0.6) if (w.surfaceAt(l.x + Math.cos(a) * r, l.z + Math.sin(a) * r) === 'ice') return true; return false; };
    const L = this.layout.lamps.filter((l) => (l.intensity ?? 1) >= 0.7 && near(l)).sort((a, b) => (b.intensity ?? 1) - (a.intensity ?? 1)).slice(0, ICE_N), P = [], C = [];
    for (let i = 0; i < ICE_N; i++) { const l = L[i]; P.push(l ? new THREE.Vector4(l.x, l.y, l.z, 900) : new THREE.Vector4(0, -99, 0, 1)); c.set(l?.color ?? '#ffb765'); C.push(new THREE.Vector3(c.r, c.g * 1.1, c.b).multiplyScalar(l ? (l.intensity ?? 1) * 0.55 : 0)); }
    return { uIceP: { value: P }, uIceL: { value: C } };
  }

  /** 地表遮罩：R 路 G 石 B 木 A 冰；边缘柔化约 0.5 m */
  _mask() {
    const N = MASK, { rect } = this.bake, b = this.layout.bounds, w = this.world, d = new Float32Array(N * N * 4), ix = { road: 0, stone: 1, wood: 2, ice: 3 };
    const cl = (v, a, c) => Math.min(c, Math.max(a, v));
    for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) {
      const x = rect.x + ((i + 0.5) / N) * rect.z, z = rect.y + ((k + 0.5) / N) * rect.w, out = Math.max(b.minX - x, x - b.maxX, b.minZ - z, z - b.maxZ, 0);
      const s = ix[w.surfaceAt(cl(x, b.minX + 0.2, b.maxX - 0.2), cl(z, b.minZ + 0.2, b.maxZ - 0.2))];
      if (s !== undefined) d[(k * N + i) * 4 + s] = 1 - smooth(1.5, 9, out);
    }
    const r = Math.max(1, Math.round(0.42 / (rect.z / N))), t = new Float32Array(d.length);
    const blur = (src, dst, sx, sz) => { const n = 2 * r + 1; for (let k = 0; k < N; k++) for (let i = 0; i < N; i++) for (let c = 0; c < 4; c++) { let s = 0; for (let o = -r; o <= r; o++) { const x = cl(i + o * sx, 0, N - 1), z = cl(k + o * sz, 0, N - 1); s += src[(z * N + x) * 4 + c]; } dst[(k * N + i) * 4 + c] = s / n; } };
    blur(d, t, 1, 0); blur(t, d, 0, 1);
    const u8 = new Uint8Array(d.length); for (let i = 0; i < d.length; i++) u8[i] = Math.round(cl(d[i], 0, 1) * 255);
    const tex = new THREE.DataTexture(u8, N, N, THREE.RGBAFormat); tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.needsUpdate = true;
    const at = (x, z, c) => { const u = cl(((x - rect.x) / rect.z) * N - 0.5, 0, N - 1.001), v = cl(((z - rect.y) / rect.w) * N - 0.5, 0, N - 1.001), i = Math.floor(u), k = Math.floor(v), fx = u - i, fz = v - k, o = (k * N + i) * 4 + c; return (d[o] * (1 - fx) + d[o + 4] * fx) * (1 - fz) + (d[o + N * 4] * (1 - fx) + d[o + N * 4 + 4] * fx) * fz; };
    return { tex, at, hard: (x, z) => at(x, z, 0) + at(x, z, 1) + at(x, z, 2) + at(x, z, 3) };
  }

  /** 界外的缓坡与远处雪原 */
  outside(x, z) {
    const b = this.layout.bounds, dx = Math.max(b.minX - x, x - b.maxX, 0), dz = Math.max(b.minZ - z, z - b.maxZ, 0), o = Math.hypot(dx, dz); if (o <= 0) return 0;
    const n = this.noise.userData.at, k = smooth(4, 60, o), hills = (n(x * 0.0021 + 0.2, z * 0.0021 + 0.6, 0) - 0.32) * 26 + (n(x * 0.009, z * 0.009, 1) - 0.4) * 5;
    return k * hills + smooth(60, 190, o) * 9;
  }
  /** 地面可视高度（含雪的微起伏；与碰撞高度相差不超过几厘米） */
  visualY(x, z) {
    const b = this.layout.bounds, cx = Math.min(b.maxX, Math.max(b.minX, x)), cz = Math.min(b.maxZ, Math.max(b.minZ, z)), n = this.noise.userData.at, hard = Math.min(1, this.mask.hard(x, z)), snow = 1 - smooth(0.25, 0.75, hard);
    const bank = smooth(0.02, 0.3, hard) * (1 - smooth(0.34, 0.62, hard));
    return this.world.heightAt(cx, cz) + this.outside(x, z) + snow * (0.012 + (n(x * 0.031, z * 0.031, 0) - 0.35) * 0.075 + (n(x * 0.11, z * 0.11, 1) - 0.5) * 0.045) + bank * (0.035 + 0.05 * n(x * 0.21, z * 0.21, 1)) - (1 - snow) * 0.012;
  }

  _geometry(q) {
    const b = this.layout.bounds, cell = q === 'high' ? 0.6 : q === 'medium' ? 0.8 : 1.15, pad = 8, far = 175;
    const axis = (lo, hi) => { const a = [], n = Math.ceil((hi - lo + pad * 2) / cell); for (let i = 0; i <= n; i++) a.push(lo - pad + ((hi - lo + pad * 2) * i) / n); let s = cell, x = a[a.length - 1], y = a[0]; const L = [], R = []; while (x - hi < far) { s = Math.min(s * 1.22, 11); x += s; y -= s; R.push(x); L.unshift(y); } return L.concat(a, R); };
    const X = axis(b.minX, b.maxX), Z = axis(b.minZ, b.maxZ), W = X.length, H = Z.length, pos = new Float32Array(W * H * 3), nor = new Float32Array(W * H * 3);
    for (let k = 0, o = 0; k < H; k++) for (let i = 0; i < W; i++, o += 3) { pos[o] = X[i]; pos[o + 1] = this.visualY(X[i], Z[k]); pos[o + 2] = Z[k]; }
    const y = (i, k) => pos[(Math.min(H - 1, Math.max(0, k)) * W + Math.min(W - 1, Math.max(0, i))) * 3 + 1];
    for (let k = 0, o = 0; k < H; k++) for (let i = 0; i < W; i++, o += 3) {
      const nx = (y(i - 1, k) - y(i + 1, k)) / (X[Math.min(W - 1, i + 1)] - X[Math.max(0, i - 1)]), nz = (y(i, k - 1) - y(i, k + 1)) / (Z[Math.min(H - 1, k + 1)] - Z[Math.max(0, k - 1)]), l = Math.hypot(nx, 1, nz);
      nor[o] = nx / l; nor[o + 1] = 1 / l; nor[o + 2] = nz / l;
    }
    const idx = new Uint32Array((W - 1) * (H - 1) * 6); let o = 0;
    for (let k = 0; k < H - 1; k++) for (let i = 0; i < W - 1; i++) { const a = k * W + i, c = a + W; if ((i + k) & 1) { idx[o++] = a; idx[o++] = c; idx[o++] = a + 1; idx[o++] = a + 1; idx[o++] = c; idx[o++] = c + 1; } else { idx[o++] = a; idx[o++] = c; idx[o++] = c + 1; idx[o++] = a; idx[o++] = c + 1; idx[o++] = a + 1; } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere(); return g;
  }

  /** 压出一个雪印。没有方向时为圆坑；有方向时为沿该方向拉长的鞋印/拖痕 */
  stamp(x, z, radius, strength, dirX, dirZ, dirt = 0) {
    const l = Math.hypot(dirX || 0, dirZ || 0); if (!this.trails) return;
    if (l > 1e-4) this.trails.stamp(x, z, radius * 0.52, radius, dirX / l, dirZ / l, strength, dirt); else this.trails.stamp(x, z, radius, radius, 0, 1, strength, dirt);
  }
  update(dt, x, z) { this.trails?.update(dt, x, z); }
}
