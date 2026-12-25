// GPU 粒子：出生时写一次实例数据，之后运动、溶解、贴地淡出全在着色器里算，CPU 每帧零开销。
import * as THREE from 'three';
import { uniforms, defines, ATLAS_GLSL, LIGHT_GLSL, OUT_GLSL, BLEND, Ring, quadGeo, mesh } from './common.js';

const VERT = /* glsl */`
attribute vec4 iA; // 位置, 出生时刻
attribute vec4 iB; // 速度, 寿命
attribute vec4 iC; // 起始尺寸, 结束尺寸, 重力, 阻力
attribute vec4 iD; // 颜色(反照率或自发光), 不透明度
attribute vec4 iE; // 图集格, 初始角, 角速度, 速度拉伸
attribute vec4 iF; // 地面高度, 落地时刻, 自发光 0..1, 溶解终点
attribute vec4 iG; // 淡入比例, 边缘柔度, 飘动幅度, 模式(0 弹道 1 盘旋)
varying vec2 vUv; varying vec4 vCol; varying vec4 vP; varying vec3 vL; varying vec2 vRot; varying vec4 vFog; varying float vGround;
${LIGHT_GLSL}
${ATLAS_GLSL}
void main() {
  float age = uTime - iA.w, t = age / iB.w;
  if (age < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float te = min(age, iF.y), k = iC.w; vec3 G = vec3(0.0, -iC.z, 0.0), p, v;
  if (iG.w > 0.5) {
    // 盘旋：iB.x 半径, iB.y 上升速度, iB.z 相位；iC.z 半径变化率, iC.w 角速度
    float a = iB.z + iC.w * age, r = max(iB.x + iC.z * age, 0.0);
    p = iA.xyz + vec3(cos(a) * r, iB.y * age, sin(a) * r); v = vec3(-sin(a) * r * iC.w, iB.y, cos(a) * r * iC.w);
  } else if (k > 0.001) {
    float e = exp(-k * te); vec3 vt = G / k; p = iA.xyz + vt * te + (iB.xyz - vt) * (1.0 - e) / k; v = vt + (iB.xyz - vt) * e;
  } else { p = iA.xyz + iB.xyz * te + 0.5 * G * te * te; v = iB.xyz + G * te; }
  if (iG.z > 0.0) { float s = iE.y * 7.0; p += vec3(sin(age * 2.1 + s) - sin(s), 0.35 * (sin(age * 1.7 + s * 2.0) - sin(s * 2.0)), cos(age * 1.8 + s) - cos(s)) * iG.z; }
  float sz = mix(iC.x, iC.y, 1.0 - pow(1.0 - t, 2.2));
  vec4 mv = viewMatrix * vec4(p, 1.0);
  float dist = max(-mv.z, 0.01);
  vec2 c = position.xy, axis; float ang = iE.y + iE.z * min(age, iF.y);
  if (iE.w > 0.0) {
    vec3 vv = (viewMatrix * vec4(v, 0.0)).xyz; float sp = length(vv.xy); axis = sp > 1e-3 ? vv.xy / sp : vec2(1.0, 0.0);
    c.x *= 1.0 + iE.w * sp;
  } else axis = vec2(cos(ang), sin(ang));
  sz = max(sz, uPx * dist * 1.6);
  vec2 off = (axis * c.x + vec2(-axis.y, axis.x) * c.y) * sz;
  mv.xy += off;
  vec3 w = p + (vec4(off, 0.0, 0.0) * viewMatrix).xyz;
  vGround = iF.x < -900.0 ? 1.0 : (w.y - iF.x) / (0.30 * sz + 0.02);
  // 贴脸淡出：大团雪雾不会糊住镜头
  float near = smoothstep(0.25 + sz * 0.25, 0.7 + sz * 1.15, dist);
  float fin = iG.x > 0.0 ? smoothstep(0.0, iG.x, t) : 1.0;
  vCol = vec4(iD.rgb, iD.a * near * fin);
  vP = vec4(iF.w * t * t, iG.y, iF.z, 1.0 - smoothstep(0.72, 1.0, t));
  vL = fxLight(p); vFog = fxFog(p); vRot = axis;
  vUv = fxCell(iE.x, position.xy + 0.5);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */`
uniform sampler2D uMap;
varying vec2 vUv; varying vec4 vCol; varying vec4 vP; varying vec3 vL; varying vec2 vRot; varying vec4 vFog; varying float vGround;
${OUT_GLSL}
void main() {
  vec3 t = texture2D(uMap, vUv).rgb;
  float a = smoothstep(vP.x, vP.x + vP.y, t.b) * vCol.a * vP.w * clamp(vGround, 0.0, 1.0);
  if (a < 0.004) discard;
  vec2 n = t.rg * 2.0 - 1.0; float up = n.x * vRot.y + n.y * vRot.x;
  // 上亮下暗、暗面偏蓝：一团有体积的雪粉
  float s = clamp(up * 0.85 + 0.5, 0.0, 1.0);
  vec3 lit = vCol.rgb * vL * mix(vec3(0.50, 0.60, 0.82), vec3(1.16, 1.13, 1.08), s) * (0.82 + 0.25 * t.b);
  vec3 c = mix(lit, vCol.rgb, vP.z);
  c = mix(c, vFog.rgb, vFog.a * (1.0 - vP.z)); a *= 1.0 - vFog.a * vP.z;
  fxOut(c, a, vP.z);
}`;

export function particleMaterial() {
  return new THREE.ShaderMaterial({ name: 'fx-particles', uniforms: uniforms(), defines: defines(), vertexShader: VERT, fragmentShader: FRAG, ...BLEND });
}
const NAMES = ['iA', 'iB', 'iC', 'iD', 'iE', 'iF', 'iG'];

/** 一次性粒子池。用法：const s = ps.begin(); s.x=…;（s 是复用对象，无需提交） */
export class Particles {
  constructor(scene, mat, max, order = 20) {
    const g = quadGeo(); this.ring = new Ring(g, NAMES, max); this.mesh = mesh(g, mat, order); scene.add(this.mesh);
    this.now = 0; this.count = 0; this.s = {}; this.pend = false; this.begin(); this.pend = false;
  }
  /** 返回可继续修改的参数对象；在下一次 begin() 或 flush() 时才真正写入 */
  begin() {
    if (this.pend) this._write(); this.pend = true; const s = this.s;
    s.x = s.y = s.z = s.vx = s.vy = s.vz = 0; s.delay = 0; s.life = 1; s.s0 = 0.1; s.s1 = 0.1; s.g = 0; s.k = 0;
    s.r = 0.94; s.gr = 0.97; s.b = 1; s.a = 1; s.f = 0; s.rot = 0; s.spin = 0; s.stretch = 0; s.floor = -999; s.hit = 1e3; s.glow = 0; s.erode = 0.9;
    s.fin = 0; s.soft = 0.3; s.sway = 0; s.mode = 0;
    return s;
  }
  _write() {
    this.count++; this.pend = false; const s = this.s, r = this.ring, d = r.data; let o = r.next(); const b = this.now + s.delay, end = b + s.life; if (end > r.dead) r.dead = end;
    d[o++] = s.x; d[o++] = s.y; d[o++] = s.z; d[o++] = b; d[o++] = s.vx; d[o++] = s.vy; d[o++] = s.vz; d[o++] = s.life;
    d[o++] = s.s0; d[o++] = s.s1; d[o++] = s.g; d[o++] = s.k; d[o++] = s.r; d[o++] = s.gr; d[o++] = s.b; d[o++] = s.a;
    d[o++] = s.f; d[o++] = s.rot; d[o++] = s.spin; d[o++] = s.stretch; d[o++] = s.floor; d[o++] = s.hit; d[o++] = s.glow; d[o++] = s.erode;
    d[o++] = s.fin; d[o++] = s.soft; d[o++] = s.sway; d[o++] = s.mode;
  }
  flush(now) { if (this.pend) this._write(); this.ring.flush(now); }
  clear() { this.pend = false; this.ring.clear(); }
}

/** 每帧重写的精灵：弹体光晕、预测线雪点等 */
export class Sprites {
  constructor(scene, mat, max, order = 21) { const g = quadGeo(); this.ring = new Ring(g, NAMES, max, true); this.mesh = mesh(g, mat, order); scene.add(this.mesh); this.n = 0; this.now = 0; }
  start(now) { this.n = 0; this.now = now; }
  /** glow=1 自发光；vx.. 与 stretch 用于沿速度拉长 */
  put(x, y, z, size, f, r, g, b, a, glow = 1, rot = 0, vx = 0, vy = 0, vz = 0, stretch = 0) {
    if (this.n >= this.ring.max) return; const d = this.ring.data; let o = this.n++ * this.ring.stride;
    d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = this.now; d[o++] = vx; d[o++] = vy; d[o++] = vz; d[o++] = 1;
    d[o++] = size; d[o++] = size; d[o++] = 0; d[o++] = 0; d[o++] = r; d[o++] = g; d[o++] = b; d[o++] = a;
    d[o++] = f; d[o++] = rot; d[o++] = 0; d[o++] = stretch; d[o++] = -999; d[o++] = 1e3; d[o++] = glow; d[o++] = 0;
    d[o++] = 0; d[o++] = glow > 0.5 ? 0.9 : 0.25; d[o++] = 0; d[o++] = 0;
  }
  finish() {
    const r = this.ring; r.geo.instanceCount = this.n; if (!this.n) return;
    const u = r.buf.updateRanges, q = r._r[0]; u.length = 0; q.start = 0; q.count = this.n * r.stride; u.push(q); r.buf.needsUpdate = true;
  }
  clear() { this.n = 0; this.ring.geo.instanceCount = 0; }
}
