// 天空：蓝调时刻的天穹、星星、月亮、薄云与极淡极光，远山与森林剪影，以及与之匹配的环境反射
import * as THREE from 'three';
import { SKY_GLSL, FOG_GLSL, MOON_SKY_GLSL, MOON_DIR_GLSL, GLOW_DIR, MOON_SKY_DIR } from './sky-palette.js';
import { TOWN } from './shading.js';
import { mulberry } from '../core/util.js';

const DOME_VERT = /* glsl */`
varying vec3 vDir;
void main() {
  vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
  vDir = (vec4(v.xyz / v.w, 0.0) * viewMatrix).xyz;
  gl_Position = vec4(position.xy, 0.9999995, 1.0);
}`;
const DOME_FRAG = /* glsl */`
varying vec3 vDir; uniform sampler2D uTownNoise; uniform float uTownTime; uniform float uEnv;
${SKY_GLSL}
void main() {
  vec3 d = normalize(vDir); vec3 c = townSky(d); float h = d.y;
  float g = clamp(dot(d.xz, vec2(${GLOW_DIR.x.toFixed(4)}, ${GLOW_DIR.z.toFixed(4)})) / max(length(d.xz), 1e-3) * 0.5 + 0.5, 0.0, 1.0);
  // 月亮：柔光晕 + 带环形山的圆盘
  float m = dot(d, ${MOON_SKY_GLSL});
  float halo = exp(-(1.0 - m) * 34.0) * 0.075 + exp(-(1.0 - m) * 520.0) * 0.20;
  if (h > 0.0) {
    float inv = 1.0 / (h + 0.16); vec2 q = d.xz * inv;
    // 薄云：两层拉长的卷云，朝余晖的一侧被染成桃色
    vec2 w = vec2(uTownTime * 0.0011, uTownTime * 0.0004);
    float n1 = texture2D(uTownNoise, q * vec2(0.055, 0.12) + w).r, n2 = texture2D(uTownNoise, q * vec2(0.17, 0.33) - w * 1.7 + n1 * 0.12).g, n3 = texture2D(uTownNoise, q * vec2(0.6, 1.0) + w * 3.0).g;
    float cl = smoothstep(0.50, 0.92, n1 * 0.62 + n2 * 0.38 + (n3 - 0.5) * 0.14) * smoothstep(0.02, 0.16, h) * (1.0 - smoothstep(0.5, 0.95, h) * 0.6);
    vec3 cc = mix(vec3(0.060, 0.098, 0.20), vec3(0.60, 0.36, 0.205), pow(g, 7.0) * exp(-h * 3.4)) + vec3(0.42, 0.54, 0.72) * exp(-(1.0 - m) * 22.0) * 0.55;
    c = mix(c, cc, cl * 0.62); halo *= 1.0 - cl * 0.45;
    // 极淡的极光：背向余晖的高空，竖直光帘
    float az = atan(d.x, d.z), cur = texture2D(uTownNoise, vec2(az * 0.42 + uTownTime * 0.0012, 0.31)).r;
    float base = 0.20 + cur * 0.20, ray = texture2D(uTownNoise, vec2(az * 2.6 + cur * 0.8 + uTownTime * 0.004, 0.11 + uTownTime * 0.002)).g;
    float au = smoothstep(base - 0.03, base + 0.03, h) * exp(-max(h - base, 0.0) * 7.5) * (0.35 + ray * 0.9) * smoothstep(0.62, 0.25, g) * (1.0 - cl);
    c += au * mix(vec3(0.020, 0.115, 0.085), vec3(0.020, 0.060, 0.120), smoothstep(base, base + 0.3, h)) * 0.75;
  }
  if (uEnv < 0.5) {
    vec3 M = ${MOON_SKY_GLSL}, X = normalize(cross(vec3(0.0, 1.0, 0.0), M)), Y = cross(M, X); vec2 p = vec2(dot(d, X), dot(d, Y)) / 0.0185;
    float r = length(p); if (m > 0.0 && r < 1.1) {
      float disc = 1.0 - smoothstep(0.965, 1.02, r); float limb = sqrt(max(1.0 - r * r, 0.0));
      float mar = texture2D(uTownNoise, p * 0.13 + 0.42).r, cr = texture2D(uTownNoise, p * 0.42 + 0.17).g;
      float term = smoothstep(-0.35, 0.45, dot(vec3(p, limb), normalize(vec3(-0.55, 0.30, 0.62))));
      vec3 mc = vec3(1.0, 0.965, 0.88) * (0.78 + 0.34 * limb) * mix(0.58, 1.12, smoothstep(0.30, 0.68, mar * 0.7 + cr * 0.3)) * (0.10 + 0.90 * term);
      c = mix(c, mc * 1.25 + c * 0.35, disc);
    }
  }
  c += vec3(0.66, 0.80, 1.0) * halo * (uEnv > 0.5 ? 2.2 : 1.0);
  // 环境反射用：脚下是雪地反光，地平线一圈小镇暖光
  if (uEnv > 0.5) { c += vec3(1.0, 0.50, 0.18) * exp(-abs(h + 0.02) * 9.0) * 0.16; c = mix(c, vec3(0.20, 0.27, 0.42), smoothstep(0.02, -0.18, h) * 0.75); }
  gl_FragColor = vec4(max(c, vec3(0.0)), 1.0);
}`;

const FAR_PARS = /* glsl */`${FOG_GLSL}
const vec3 MOON = ${MOON_DIR_GLSL};
`;

export class Sky {
  constructor(stage) { this.stage = stage; this.group = new THREE.Group(); this.group.name = 'sky'; stage.scene.add(this.group); }

  build(noise, ground, quality) {
    const tri = new THREE.BufferGeometry(); tri.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const mk = (env) => new THREE.ShaderMaterial({ name: 'skyDome', vertexShader: DOME_VERT, fragmentShader: DOME_FRAG, uniforms: { uTownNoise: { value: noise }, uTownTime: TOWN.uTownTime, uEnv: { value: env } }, depthWrite: false, depthTest: !env, fog: false, toneMapped: false });
    const dome = this.dome = new THREE.Mesh(tri, mk(0)); dome.frustumCulled = false; dome.renderOrder = 900; dome.matrixAutoUpdate = false; this.group.add(dome);
    this.group.add(this._stars(), this._mountains(noise, quality), this._forest(ground, quality));
    this.envScene = new THREE.Scene(); const e = new THREE.Mesh(tri, mk(1)); e.frustumCulled = false; this.envScene.add(e);
  }

  /** 与天空匹配的环境反射（也提供漫反射环境光） */
  makeEnv(renderer) {
    const p = new THREE.PMREMGenerator(renderer), rt = p.fromScene(this.envScene, 0, 0.1, 100, { size: 128 }); p.dispose();
    this.envRT?.dispose(); this.envRT = rt; return rt.texture;
  }

  _stars() {
    const rnd = mulberry(5), N = 640, pos = new Float32Array(N * 3), a = new Float32Array(N * 4);
    for (let i = 0, n = 0; n < N && i < N * 12; i++) {
      const y = 0.03 + rnd() * 0.97, t = rnd() * 6.2832, r = Math.sqrt(1 - y * y), x = Math.cos(t) * r, z = Math.sin(t) * r;
      if (x * MOON_SKY_DIR.x + y * MOON_SKY_DIR.y + z * MOON_SKY_DIR.z > 0.9965) continue;
      const g = (x * GLOW_DIR.x + z * GLOW_DIR.z) / Math.max(r, 1e-3); if (rnd() < Math.max(0, g) * (1 - y) * 1.1) continue;     // 余晖一侧星星稀疏
      pos.set([x * 500, y * 500, z * 500], n * 3); const m = Math.pow(rnd(), 5.5);
      a.set([1.05 + m * 1.7, (0.14 + 1.5 * m) * Math.min(1, 0.25 + y * 2.2), rnd() * 6.28, rnd()], n * 4); n++;
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aS', new THREE.BufferAttribute(a, 4));
    this.starU = { uPx: { value: 1 }, uTownTime: TOWN.uTownTime };
    const m = new THREE.ShaderMaterial({ name: 'stars', uniforms: this.starU, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      vertexShader: 'attribute vec4 aS; uniform float uPx, uTownTime; varying vec4 vC; void main() { vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); p.z = p.w * 0.999999; gl_Position = p; float tw = 0.78 + 0.22 * sin(uTownTime * (1.1 + aS.w * 2.6) + aS.z); gl_PointSize = max(aS.x * uPx, 1.5); vC = vec4(mix(vec3(0.72, 0.84, 1.0), vec3(1.0, 0.88, 0.72), step(0.8, aS.w)), aS.y * tw); }',
      fragmentShader: 'varying vec4 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = clamp(1.0 - r, 0.0, 1.0); gl_FragColor = vec4(vC.rgb * vC.a * a * a * 1.7, 1.0); }' });
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 901; p.matrixAutoUpdate = false; return p;
  }

  _mountains(noise, q) {
    const n = noise.userData.at, A = q === 'low' ? 160 : 320, R = q === 'low' ? 9 : 16, pos = [], idx = [];
    const ridged = (u, v, c) => 1 - Math.abs(n(u, v, c) * 2 - 1);
    for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
      const t = (i / A) * Math.PI * 2, f = j / R, r = 235 + f * 290, x = Math.cos(t) * r, z = Math.sin(t) * r;
      const env = Math.pow(Math.sin(Math.min(1, f * 1.25) * Math.PI * 0.5), 1.25), big = 0.45 + 0.85 * n(Math.cos(t) * 0.21 + 0.4, Math.sin(t) * 0.21 + 0.4, 0);
      const h = (ridged(x * 0.0016, z * 0.0016, 0) * 62 + ridged(x * 0.0047 + 0.3, z * 0.0047, 1) * 26 + ridged(x * 0.013, z * 0.013, 1) * 9) * env * big - 6;
      pos.push(x, h, z);
    }
    for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) { const a = j * (A + 1) + i, b = a + A + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    // 首尾接缝法线一致
    const N = g.attributes.normal; for (let j = 0; j <= R; j++) { const a = j * (A + 1), b = a + A; const v = new THREE.Vector3(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, v.x, v.y, v.z); N.setXYZ(b, v.x, v.y, v.z); }
    const m = new THREE.ShaderMaterial({ name: 'mountains', uniforms: { uTownNoise: { value: noise } }, side: THREE.DoubleSide, fog: false, toneMapped: false,
      vertexShader: 'varying vec3 vP, vN; void main() { vP = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }',
      fragmentShader: `varying vec3 vP, vN; uniform sampler2D uTownNoise; ${FAR_PARS}
void main() {
  vec3 n = normalize(vN); if (n.y < 0.0) n = -n;
  vec4 a = texture2D(uTownNoise, vP.xz * 0.011 + vP.y * 0.006), b = texture2D(uTownNoise, vP.xz * 0.043 - vP.y * 0.021);
  n = normalize(n + vec3(b.b - 0.5, 0.0, b.a - 0.5) * 0.55 + vec3(a.b - 0.5, 0.0, a.a - 0.5) * 0.5);
  float snow = smoothstep(0.50, 0.66, n.y + (a.g - 0.5) * 0.5 + clamp(vP.y * 0.0035, 0.0, 0.2));
  vec3 alb = mix(vec3(0.055, 0.070, 0.105), vec3(0.80, 0.86, 0.95), snow);
  float ml = max(dot(n, MOON) * 0.8 + 0.2, 0.0);
  vec2 gd = vec2(${GLOW_DIR.x.toFixed(4)}, ${GLOW_DIR.z.toFixed(4)}); float gl = max(dot(n.xz, gd), 0.0) * clamp(dot(normalize(vP.xz), -gd) * 0.5 + 0.55, 0.0, 1.0);
  vec3 c = alb * (vec3(0.105, 0.155, 0.285) * (0.55 + 0.45 * n.y) + vec3(0.21, 0.275, 0.40) * ml + vec3(0.42, 0.20, 0.12) * gl * smoothstep(8.0, 60.0, vP.y));
  vec3 o = vP - cameraPosition; vec3 d = normalize(o);
  vec3 hz = townSky(normalize(vec3(d.x, 0.045, d.z)));
  float f = 1.0 - exp(-length(o) * 0.0011) ; f = mix(0.93, f, smoothstep(-4.0, 46.0, vP.y));
  gl_FragColor = vec4(mix(c, hz, clamp(f, 0.0, 1.0)), 1.0);
}` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 890; o.name = 'mountains'; return o;
  }

  /** 镇外森林：三层圆锥的雪松，一次绘制 */
  _forest(ground, q) {
    const pos = [], col = [], idx = [], cone = (y0, y1, r, seg, s) => {
      const base = pos.length / 3; pos.push(0, y1, 0); col.push(1, 0, 0);
      for (let i = 0; i < seg; i++) { const a = (i / seg) * 6.2832 + s, rr = r * (i & 1 ? 0.80 : 1.06); pos.push(Math.cos(a) * rr, y0 - (i & 1 ? 0 : 0.10), Math.sin(a) * rr); col.push(i & 1 ? 0.55 : 0.12, 0, 0); }
      for (let i = 0; i < seg; i++) idx.push(base, base + 1 + ((i + 1) % seg), base + 1 + i);
    };
    const seg = q === 'low' ? 6 : 9; cone(0.10, 0.50, 0.215, seg, 0); cone(0.30, 0.72, 0.170, seg, 0.5); cone(0.50, 0.90, 0.122, seg, 0.2); cone(0.70, 1.05, 0.075, seg, 0.8);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aC', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    const rnd = mulberry(77), b = ground.layout.bounds, n = ground.noise.userData.at, max = q === 'low' ? 420 : q === 'medium' ? 900 : 1500, inst = [];
    for (let i = 0; i < 20000 && inst.length < max * 4; i++) {
      const t = rnd() * 6.2832, r = 66 + Math.pow(rnd(), 1.3) * 125, x = Math.cos(t) * r, z = Math.sin(t) * r, dx = Math.max(b.minX - x, x - b.maxX, 0), dz = Math.max(b.minZ - z, z - b.maxZ, 0), o = Math.hypot(dx, dz);
      if (o < 13) continue; if (n(x * 0.013, z * 0.013, 0) + rnd() * 0.25 < 0.50) continue;
      const s = 6.5 + rnd() * 6.5 + Math.min(4, o * 0.05); inst.push(x, ground.visualY(x, z) - 0.4, z, s);
    }
    g.setAttribute('iP', new THREE.InstancedBufferAttribute(new Float32Array(inst), 4)); g.instanceCount = inst.length / 4;
    const m = new THREE.ShaderMaterial({ name: 'forest', uniforms: { uTownNoise: { value: ground.noise } }, side: THREE.DoubleSide, fog: false, toneMapped: false,
      vertexShader: 'attribute vec4 iP; attribute vec3 aC; varying vec3 vP, vN; varying float vS, vR; void main() { float r = fract(sin(dot(iP.xz, vec2(12.98, 78.23))) * 43758.5); float a = r * 6.28, c = cos(a), s = sin(a); vec3 p = position * vec3(iP.w * (0.85 + r * 0.4), iP.w, iP.w * (0.85 + r * 0.4)); p.xz = mat2(c, s, -s, c) * p.xz; vN = normal; vN.xz = mat2(c, s, -s, c) * vN.xz; vP = p + iP.xyz; vS = aC.x; vR = r; gl_Position = projectionMatrix * viewMatrix * vec4(vP, 1.0); }',
      fragmentShader: `varying vec3 vP, vN; varying float vS, vR; uniform sampler2D uTownNoise; ${FAR_PARS}
void main() {
  vec3 n = normalize(vN); if (dot(n, cameraPosition - vP) < 0.0) n = -n;
  float snow = smoothstep(0.42, 0.72, vS + (texture2D(uTownNoise, vec2(vP.x + vP.z, vP.y) * 0.16 + vR).g - 0.5) * 0.75) * smoothstep(-0.2, 0.4, n.y);
  vec3 alb = mix(mix(vec3(0.020, 0.045, 0.045), vec3(0.030, 0.062, 0.052), vR), vec3(0.72, 0.80, 0.92), snow * 0.85);
  vec3 c = alb * (vec3(0.105, 0.160, 0.300) * (0.6 + 0.4 * n.y) + vec3(0.21, 0.275, 0.40) * max(dot(n, MOON) * 0.75 + 0.25, 0.0));
  vec3 o = vP - cameraPosition; float f = townFogAmount(o, 0.0092);
  gl_FragColor = vec4(mix(c, townFogColor(o), f), 1.0);
}` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.matrixAutoUpdate = false; o.renderOrder = 880; o.name = 'forest'; return o;
  }
  update(px) { if (this.starU) this.starU.uPx.value = px; }
}
