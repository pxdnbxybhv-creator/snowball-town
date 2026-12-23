// 三维雪块：爆开的雪渣、火箭弹的大雪块、碎墙。GPU 抛物线，落地后留在原地，最后缩进雪里。
import * as THREE from 'three';
import { uniforms, defines, LIGHT_GLSL, OUT_GLSL, BLEND, Ring, lumpGeo, mesh } from './common.js';
import { MOON_DIR_GLSL } from '../sky-palette.js';

/** 雪团通用着色：天光半球 + 月光 + 边缘透光，保证夜里也看得清 */
export const SNOW_FRAG = /* glsl */`
varying vec3 vN, vW, vL; varying vec4 vC; varying vec4 vFog;
${OUT_GLSL}
void main() {
  vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
  float hemi = N.y * 0.5 + 0.5, moon = clamp(dot(N, ${MOON_DIR_GLSL}) * 0.7 + 0.3, 0.0, 1.0), rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 3.0);
  vec3 c = vC.rgb * vL * (mix(vec3(0.46, 0.56, 0.78), vec3(0.95, 0.97, 1.0), hemi) + moon * vec3(0.34, 0.36, 0.38) + rim * 0.5) + vC.rgb * vC.a;
  c = mix(c, vFog.rgb, vFog.a);
  fxOut(c, 1.0, 0.0);
}`;

const VERT = /* glsl */`
attribute vec4 iA; // 位置, 出生
attribute vec4 iB; // 速度, 寿命
attribute vec4 iC; // 尺寸, 重力, 落地时刻, 随机相位
attribute vec4 iD; // 颜色, 贴墙后下滑速度
varying vec3 vN, vW, vL; varying vec4 vC; varying vec4 vFog;
${LIGHT_GLSL}
mat3 rotAx(vec3 a, float t) { float c = cos(t), s = sin(t), k = 1.0 - c; return mat3(a.x*a.x*k+c, a.x*a.y*k+a.z*s, a.x*a.z*k-a.y*s, a.x*a.y*k-a.z*s, a.y*a.y*k+c, a.y*a.z*k+a.x*s, a.x*a.z*k+a.y*s, a.y*a.z*k-a.x*s, a.z*a.z*k+c); }
void main() {
  float age = uTime - iA.w, t = age / iB.w;
  if (age < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float te = min(age, iC.z); vec3 p = iA.xyz + iB.xyz * te; p.y -= 0.5 * iC.y * te * te;
  float rest = max(age - iC.z, 0.0);
  p.y -= iD.w * rest * rest * 0.5;
  vec3 h = fract(sin(iC.w * vec3(12.98, 78.23, 37.71)) * 43758.5);
  mat3 R = rotAx(normalize(h - 0.5 + 1e-3), iC.w * 6.0 + te * (4.0 + 9.0 * h.x));
  float s = iC.x * (1.0 - smoothstep(0.78, 1.0, t)) * smoothstep(0.0, 0.04, age), sq = rest > 0.0 && iD.w == 0.0 ? 0.72 : 1.0;
  vec3 q = R * (position * mix(vec3(1.0), 0.65 + 0.6 * h, 0.8)) * s; q.y *= sq;
  vN = R * normal; vW = p + q; vL = fxLight(p); vFog = fxFog(p); vC = vec4(iD.rgb, 0.0);
  float dist = length(cameraPosition - p); if (dist < 0.45) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

export class Chunks {
  constructor(scene, max) {
    const g = lumpGeo(1, 0.22, 3); this.ring = new Ring(g, ['iA', 'iB', 'iC', 'iD'], max);
    const m = new THREE.ShaderMaterial({ name: 'fx-chunks', uniforms: uniforms(), defines: defines(), vertexShader: VERT, fragmentShader: SNOW_FRAG });
    this.mesh = mesh(g, m, 2); scene.add(this.mesh); this.now = 0; this.seed = 0;
  }
  /** floor：落点高度；slide>0 表示贴在墙上慢慢滑落（此时 floor 传 null，hit 传 0） */
  add(x, y, z, vx, vy, vz, size, g, floor, life, r = 0.95, gr = 0.98, b = 1, slide = 0, delay = 0) {
    const R = this.ring, d = R.data; let o = R.next(); const born = this.now + delay;
    let hit = 0;
    if (floor !== null) { const h = Math.max(0, y - floor - size * 0.35); hit = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * h))) / g; }
    if (born + life > R.dead) R.dead = born + life;
    d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = born; d[o++] = vx; d[o++] = vy; d[o++] = vz; d[o++] = life;
    d[o++] = size; d[o++] = g; d[o++] = hit; d[o++] = (this.seed = (this.seed + 0.618) % 1); d[o++] = r; d[o++] = gr; d[o++] = b; d[o++] = slide;
  }
  flush(now) { this.ring.flush(now); }
  clear() { this.ring.clear(); }
}
