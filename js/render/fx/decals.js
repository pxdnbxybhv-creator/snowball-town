// 贴花：墙上的雪渍、冰裂纹、弹坑、脚印；以及冲击环/光柱与落点圈。
import * as THREE from 'three';
import { uniforms, defines, ATLAS_GLSL, LIGHT_GLSL, OUT_GLSL, BLEND, Ring, quadGeo, mesh } from './common.js';
import { MOON_DIR_GLSL } from '../sky-palette.js';

const VERT = /* glsl */`
attribute vec4 iA; // 位置, 出生
attribute vec4 iB; // 法线, 旋转
attribute vec4 iC; // 宽, 高, 图集格, 寿命
attribute vec4 iD; // 颜色, 不透明度
attribute vec4 iE; // 下滑速度, 溶解终点, 凹凸强度, 自发光
varying vec2 vUv; varying vec4 vC; varying vec3 vL, vN, vT, vB; varying vec4 vFog; varying vec4 vP;
${LIGHT_GLSL}
${ATLAS_GLSL}
void main() {
  float age = uTime - iA.w, t = age / iC.w;
  if (age < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 N = iB.xyz, U = abs(N.y) > 0.9 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0), T = normalize(cross(U, N)), B = cross(N, T);
  float c = cos(iB.w), s = sin(iB.w); vec3 T2 = T * c + B * s, B2 = B * c - T * s;
  float pop = 1.0 + 0.25 * exp(-age * 18.0) - exp(-age * 60.0) * 0.6;
  vec3 p = iA.xyz + N * 0.018, q = T2 * position.x * iC.x * pop + B2 * position.y * iC.y * pop;
  // 化开后往下滑，边滑边拉长
  float sl = iE.x * max(age - 1.2, 0.0); sl = sl * (0.35 + 0.65 * t); q.y *= 1.0 + sl * 0.6 / max(iC.y, 0.1) * (1.0 - abs(N.y)); q.y -= sl * (1.0 - abs(N.y));
  vec3 w = p + q; float dist = length(cameraPosition - w); w += (cameraPosition - w) / max(dist, 0.01) * min(0.004 * dist, 0.05);
  vUv = fxCell(iC.z, position.xy + 0.5); vC = iD; vL = fxLight(p + N * 0.3); vFog = fxFog(w); vN = N; vT = T2; vB = B2;
  vP = vec4(iE.y * smoothstep(0.25, 1.0, t), iE.z, iE.w, 1.0 - smoothstep(0.85, 1.0, t));
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const FRAG = /* glsl */`
uniform sampler2D uMap;
varying vec2 vUv; varying vec4 vC; varying vec3 vL, vN, vT, vB; varying vec4 vFog; varying vec4 vP;
${OUT_GLSL}
void main() {
  vec3 t = texture2D(uMap, vUv).rgb; float a = smoothstep(vP.x, vP.x + 0.22, t.b) * vC.a * vP.w; if (a < 0.006) discard;
  vec2 n = (t.rg * 2.0 - 1.0) * vP.y; vec3 N = normalize(vT * n.x + vB * n.y + vN * sqrt(max(1.0 - dot(n, n), 0.05)));
  float hemi = N.y * 0.5 + 0.5, moon = clamp(dot(N, ${MOON_DIR_GLSL}) * 0.7 + 0.3, 0.0, 1.0);
  vec3 c = vC.rgb * vL * (mix(vec3(0.46, 0.56, 0.78), vec3(0.93, 0.96, 1.0), hemi) + moon * vec3(0.34, 0.36, 0.38)); c = mix(c, vC.rgb, vP.z);
  fxOut(mix(c, vFog.rgb, vFog.a), a, 0.0);
}`;

export class Decals {
  constructor(scene, max) {
    const g = quadGeo(); this.ring = new Ring(g, ['iA', 'iB', 'iC', 'iD', 'iE'], max);
    this.mesh = mesh(g, new THREE.ShaderMaterial({ name: 'fx-decals', uniforms: uniforms(), defines: defines(), vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, ...BLEND, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), 8);
    scene.add(this.mesh); this.now = 0;
  }
  add(x, y, z, nx, ny, nz, rot, w, h, f, life, r, gr, b, a, slide = 0, erode = 0.95, bump = 1, glow = 0) {
    const R = this.ring, d = R.data; let o = R.next(); if (this.now + life > R.dead) R.dead = this.now + life;
    d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = this.now; d[o++] = nx; d[o++] = ny; d[o++] = nz; d[o++] = rot; d[o++] = w; d[o++] = h; d[o++] = f; d[o++] = life;
    d[o++] = r; d[o++] = gr; d[o++] = b; d[o++] = a; d[o++] = slide; d[o++] = erode; d[o++] = bump; d[o++] = glow;
  }
  flush(now) { this.ring.flush(now); }
  clear() { this.ring.clear(); }
}

// ---------- 冲击环 / 光柱 ----------
const WAVE_VERT = /* glsl */`
attribute vec4 iA; // 位置, 出生
attribute vec4 iB; // 起始半径, 结束半径, 高度, 寿命
attribute vec4 iC; // 颜色, 不透明度
attribute vec4 iD; // 种类(0 雪浪 1 光柱 2 贴地环), 自发光, 环宽, 相位
varying vec2 vQ; varying vec4 vC; varying vec4 vP; varying vec3 vL; varying vec4 vFog; varying float vK; varying float vE;
uniform sampler2D uNoise;
${LIGHT_GLSL}
void main() {
  float age = uTime - iA.w, t = age / iB.w;
  if (age < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float e = 1.0 - pow(1.0 - t, 2.6), r = mix(iB.x, iB.y, e), v = position.y, a = position.x * 6.2831853, y = 0.0;
  if (iD.x < 0.5) { float w = iD.z * (0.6 + 0.8 * t); r = max(r + (v - 0.65) * w, 0.0); float n = texture2D(uNoise, vec2(position.x * 2.0 + iD.w, 0.3 + t * 0.4)).r + 0.6 * texture2D(uNoise, vec2(position.x * 4.0, iD.w - t * 0.6)).g;
    r += (n - 0.8) * 0.5 * w * v; y = iB.z * (1.0 - t * 0.8) * sin(1.5708 * pow(v, 1.25)) * (0.45 + 0.75 * n); }   // 向外翻的雪粉冠，上缘在片元里被噪声啃掉
  else if (iD.x < 1.5) y = v * iB.z;
  else { r = max(r + (v - 1.0) * iD.z, 0.0); y = 0.07; }
  vec3 p = iA.xyz + vec3(cos(a) * r, y, sin(a) * r);
  #ifdef TOWN_HILLS
  if (iD.x != 1.0) p.y += townGroundY((p.xz - uTownRect.xy) * uTownRect.zw) - townGroundY((iA.xz - uTownRect.xy) * uTownRect.zw);
  #endif
  vec3 vv = normalize(vec3(cameraPosition.x - p.x, 0.0, cameraPosition.z - p.z)); vE = abs(vv.x * cos(a) + vv.z * sin(a));   // 柱面侧缘淡出，看不出是个圆筒
  vQ = vec2(position.x, v); vC = iC; vP = vec4(t, iD.y, iD.w, age); vK = iD.x; vL = fxLight(iA.xyz + vec3(0.0, 0.5, 0.0)); vFog = fxFog(p);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
const WAVE_FRAG = /* glsl */`
uniform sampler2D uNoise;
varying vec2 vQ; varying vec4 vC; varying vec4 vP; varying vec3 vL; varying vec4 vFog; varying float vK; varying float vE;
${OUT_GLSL}
void main() {
  float a, add = vP.y, s = 1.0; float t = vP.x;
  if (vK < 0.5) {
    float k = 1.0 + 3.0 * t; vec2 q = vec2(vQ.x * 4.0 * k + vP.z, vQ.y * 0.8 - t * 0.5);
    float n = texture2D(uNoise, q).r * 0.6 + texture2D(uNoise, q * 2.7 + 0.37).g * 0.4;
    float c = 0.22 + 0.62 * (0.55 * texture2D(uNoise, vec2(vQ.x * 9.0 + vP.z, vQ.y * 0.7 - t * 0.8)).r + 0.45 * texture2D(uNoise, vec2(vQ.x * 23.0, vQ.y * 1.9 + vP.z - t)).g);
    a = smoothstep(0.0, 0.22, vQ.y) * (1.0 - smoothstep(c - 0.2, c + 0.24, vQ.y));
    a *= smoothstep(t * 0.95 - 0.1, t * 0.95 + 0.22, n) * (1.0 - t * t); s = 0.62 + 0.75 * n;
  } else if (vK < 1.5) {
    float n = texture2D(uNoise, vec2(vQ.x * 3.0 + vP.z, vQ.y * 0.25 + vP.w * 0.7)).r;
    a = vE * vE * pow(1.0 - vQ.y, 1.7) * (0.05 + 1.5 * n * n * n) * smoothstep(0.0, 0.12, t) * (1.0 - smoothstep(0.45, 1.0, t)) * smoothstep(0.0, 0.04, vQ.y);
  } else {
    a = smoothstep(0.0, 0.85, vQ.y) * (1.0 - smoothstep(0.92, 1.0, vQ.y)); a *= a * (1.0 - t) * (0.7 + 0.5 * texture2D(uNoise, vec2(vQ.x * 6.0, vP.z)).r);
  }
  a *= vC.a; if (a < 0.004) discard;
  vec3 c = mix(vC.rgb * vL * s, vC.rgb, vP.y); c = mix(c, vFog.rgb, vFog.a * (1.0 - vP.y));
  fxOut(c, min(a, 1.0), add);
}`;

export class Waves {
  constructor(scene, max = 24) {
    const U = 72, V = 8, g = new THREE.InstancedBufferGeometry(), p = [], ix = [];
    for (let i = 0; i <= U; i++) for (let j = 0; j <= V; j++) { p.push(i / U, j / V, 0); if (i < U && j < V) { const a = i * (V + 1) + j, b = a + V + 1; ix.push(a, b, a + 1, b, b + 1, a + 1); } }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3)); g.setIndex(ix);
    this.ring = new Ring(g, ['iA', 'iB', 'iC', 'iD'], max);
    this.mesh = mesh(g, new THREE.ShaderMaterial({ name: 'fx-waves', uniforms: uniforms(), defines: defines(), vertexShader: WAVE_VERT, fragmentShader: WAVE_FRAG, side: THREE.DoubleSide, ...BLEND, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -24 }), 18);
    scene.add(this.mesh); this.now = 0;
  }
  /** kind：0 雪浪 1 光柱 2 贴地环 */
  add(kind, x, y, z, r0, r1, h, life, r, g, b, a, glow = 0, width = 1, delay = 0) {
    const R = this.ring, d = R.data; let o = R.next(); const born = this.now + delay; if (born + life > R.dead) R.dead = born + life;
    d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = born; d[o++] = r0; d[o++] = r1; d[o++] = h; d[o++] = life; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a; d[o++] = kind; d[o++] = glow; d[o++] = width; d[o++] = (x * 3.7 + z * 1.3 + born) % 6.28;
  }
  flush(now) { this.ring.flush(now); }
  clear() { this.ring.clear(); }
}

// ---------- 徒手蓄力的落点圈 ----------
export class Marker {
  constructor(scene) {
    this.u = { uPos: { value: new THREE.Vector3() }, uNor: { value: new THREE.Vector3(0, 1, 0) }, uCol: { value: new THREE.Vector3(1, 1, 1) }, uK: { value: new THREE.Vector4(0, 0.5, 0, 0) } };
    this.mesh = mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      name: 'fx-marker', uniforms: this.u, side: THREE.DoubleSide, ...BLEND, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -8,
      vertexShader: `uniform vec3 uPos, uNor; uniform vec4 uK; varying vec2 vQ;
        void main() { vec3 U = abs(uNor.y) > 0.9 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0), T = normalize(cross(U, uNor)), B = cross(uNor, T); vQ = position.xy;
        vec3 p = uPos + uNor * 0.03 + (T * position.x + B * position.y) * uK.y; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`,
      fragmentShader: `uniform vec3 uCol; uniform vec4 uK; varying vec2 vQ; ${OUT_GLSL}
        void main() { float r = length(vQ), an = atan(vQ.y, vQ.x) / 6.2831853 + uK.x * 0.12, w = fwidth(r) * 1.2;
        float th = mix(0.10, 0.022, uK.w), dt = mix(0.13, 0.045, uK.w), ring = 1.0 - smoothstep(th, th + w, abs(r - 0.84)), dash = smoothstep(0.30, 0.36, abs(fract(an * mix(8.0, 26.0, uK.w)) - 0.5) + 0.12);   // uK.w：1 为细线大圈（爆炸范围）
        float a = ring * dash + 1.0 - smoothstep(dt, dt + w, r) + (1.0 - smoothstep(0.0, 0.84, r)) * 0.10; float o = (1.0 - smoothstep(th * 1.7, th * 1.7 + w, abs(r - 0.84))) * dash * 0.45;
        a = clamp(a, 0.0, 1.0) * uK.z; o *= uK.z; float t = max(a, o * (1.0 - a)); if (t < 0.01) discard;
        fxOut(mix(vec3(0.02, 0.05, 0.13), uCol, a / max(a + o * (1.0 - a), 1e-3)), t, 0.0); }`,
    }), 22);
    this.mesh.visible = false; scene.add(this.mesh);
  }
}
