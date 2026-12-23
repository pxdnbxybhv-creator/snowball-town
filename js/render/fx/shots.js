// 弹体与拖尾：每帧写实例；拖尾用解析弹道在顶点着色器里反推，不需要历史记录。
import * as THREE from 'three';
import { uniforms, defines, LIGHT_GLSL, OUT_GLSL, BLEND, Ring, lumpGeo, mesh } from './common.js';
import { SNOW_FRAG } from './chunks.js';

const BALL_VERT = /* glsl */`
attribute vec4 iA; // 位置, 半径
attribute vec4 iB; // 飞行方向(单位), 拉伸
attribute vec4 iC; // 颜色, 自转角
attribute vec4 iD; // 自发光, 相位, -, -
varying vec3 vN, vW, vL; varying vec4 vC; varying vec4 vFog;
${LIGHT_GLSL}
mat3 rx(vec3 a, float t) { float c = cos(t), s = sin(t), k = 1.0 - c; return mat3(a.x*a.x*k+c, a.x*a.y*k+a.z*s, a.x*a.z*k-a.y*s, a.x*a.y*k-a.z*s, a.y*a.y*k+c, a.y*a.z*k+a.x*s, a.x*a.z*k+a.y*s, a.y*a.z*k-a.x*s, a.z*a.z*k+c); }
void main() {
  vec3 D = iB.xyz, A = normalize(vec3(D.z + 0.3 * sin(iD.y), 0.45 * cos(iD.y * 1.7), -D.x + 1e-3));
  mat3 R = rx(A, iC.w); vec3 q = R * position; vN = R * normal;
  float d = dot(q, D); q += D * d * (iB.w - 1.0) - D * max(-d, 0.0) * (iB.w - 1.0) * 0.8;   // 尾部拖长
  vN = normalize(vN - D * dot(vN, D) * (1.0 - 1.0 / iB.w));
  vec3 p = iA.xyz; float dist = length(cameraPosition - p), r = max(iA.w, uPx * dist * 2.3);
  vW = p + q * r; vL = fxLight(p); vFog = fxFog(p); vFog.a *= 0.55; vC = vec4(iC.rgb, iD.x);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
}`;

const TRAIL_VERT = /* glsl */`
attribute vec4 iA; // 参考点位置, 重力
attribute vec4 iB; // 参考点速度, 自出膛时间
attribute vec4 iC; // 枪口视觉偏移, 混合时长
attribute vec4 iD; // 颜色, 不透明度
attribute vec4 iE; // 头部回溯时间, 尾部回溯时间, 半宽, 自发光
varying vec2 vQ; varying vec4 vC; varying float vG; varying vec2 vLen; varying vec3 vL; varying vec4 vFog;
${LIGHT_GLSL}
vec3 at(float s) { float z = clamp((iB.w - s) / max(iC.w, 1e-3), 0.0, 1.0); z = 1.0 - z; return iA.xyz - iB.xyz * s + vec3(0.0, -0.5 * iA.w * s * s, 0.0) + iC.xyz * z * z; }
void main() {
  float u = position.x, s = mix(iE.x, iE.y, u); vec3 p = at(s), q = at(s + 0.006), T = q - p, V = cameraPosition - p; float dist = length(V);
  vec3 S = cross(T, V); float l = length(S); S = l > 1e-6 ? S / l : vec3(0.0, 1.0, 0.0);
  float w = max(iE.z, uPx * dist * 2.1) * mix(1.0, 0.45, u);
  vec3 W = p + S * position.y * w;
  vQ = vec2(u, position.y); vC = iD; vC.a *= smoothstep(0.3, 1.3, dist); vG = iE.w; vLen = vec2(dot(p, vec3(0.61, 0.33, 0.72)), s);
  vL = fxLight(p); vFog = fxFog(p);
  gl_Position = projectionMatrix * viewMatrix * vec4(W, 1.0);
}`;
const TRAIL_FRAG = /* glsl */`
uniform sampler2D uNoise;
varying vec2 vQ; varying vec4 vC; varying float vG; varying vec2 vLen; varying vec3 vL; varying vec4 vFog;
${OUT_GLSL}
void main() {
  float y = abs(vQ.y), n = texture2D(uNoise, vec2(vLen.x * 0.45, vQ.y * 0.16 + vLen.x * 0.05)).r;
  float m = texture2D(uNoise, vec2(vLen.x * 1.7, vQ.y * 0.4)).g;
  float body = exp(-y * y * 4.0) * smoothstep(0.25 + 0.4 * vQ.x, 0.75 + 0.3 * vQ.x, n * 0.6 + m * 0.6), core = exp(-y * y * 26.0) * (0.5 + 0.7 * m) * (1.0 - vQ.x);
  float along = (1.0 - vQ.x); along *= along; along *= smoothstep(0.0, 0.03, vQ.x);
  float a = (body * 0.8 + core * 0.55) * along * vC.a; a *= 1.0 - smoothstep(0.7, 1.0, y);
  if (a < 0.004) discard;
  vec3 c = mix(vec3(0.95, 0.98, 1.0), vC.rgb, 0.68 + 0.3 * vQ.x) * (vL * 1.05 + vG * (0.55 + core * 0.7)); c = mix(c, vFog.rgb, vFog.a * 0.5);
  fxOut(c, min(a, 1.0), 0.35);
}`;

export class Shots {
  constructor(scene, max) {
    const g = lumpGeo(2, 0.09, 5); this.balls = new Ring(g, ['iA', 'iB', 'iC', 'iD'], max, true);
    this.ballMesh = mesh(g, new THREE.ShaderMaterial({ name: 'fx-balls', uniforms: uniforms(), defines: defines(), vertexShader: BALL_VERT, fragmentShader: SNOW_FRAG }), 3); scene.add(this.ballMesh);
    const N = 12, t = new THREE.InstancedBufferGeometry(), p = new Float32Array((N + 1) * 6), ix = [];
    for (let i = 0; i <= N; i++) { const u = (i / N) ** 1.35; p.set([u, -1, 0, u, 1, 0], i * 6); if (i < N) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    t.setAttribute('position', new THREE.BufferAttribute(p, 3)); t.setIndex(ix);
    this.trails = new Ring(t, ['iA', 'iB', 'iC', 'iD', 'iE'], max * 2, true);
    this.trailMesh = mesh(t, new THREE.ShaderMaterial({ name: 'fx-trails', uniforms: uniforms(), defines: defines(), vertexShader: TRAIL_VERT, fragmentShader: TRAIL_FRAG, side: THREE.DoubleSide, ...BLEND }), 19); scene.add(this.trailMesh);
    this.nb = 0; this.nt = 0;
  }
  start() { this.nb = 0; this.nt = 0; }
  ball(x, y, z, r, dx, dy, dz, stretch, cr, cg, cb, spin, glow, phase) {
    if (this.nb >= this.balls.max) return; const d = this.balls.data; let o = this.nb++ * this.balls.stride;
    d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = r; d[o++] = dx; d[o++] = dy; d[o++] = dz; d[o++] = stretch; d[o++] = cr; d[o++] = cg; d[o++] = cb; d[o++] = spin; d[o++] = glow; d[o++] = phase; d[o++] = 0; d[o++] = 0;
  }
  trail(x, y, z, g, vx, vy, vz, age, ox, oy, oz, blend, cr, cg, cb, a, s0, s1, w, glow) {
    if (this.nt >= this.trails.max) return; const d = this.trails.data; let o = this.nt++ * this.trails.stride;
    d[o++] = x; d[o++] = y; d[o++] = z; d[o++] = g; d[o++] = vx; d[o++] = vy; d[o++] = vz; d[o++] = age; d[o++] = ox; d[o++] = oy; d[o++] = oz; d[o++] = blend;
    d[o++] = cr; d[o++] = cg; d[o++] = cb; d[o++] = a; d[o++] = s0; d[o++] = s1; d[o++] = w; d[o++] = glow;
  }
  finish() { up(this.balls, this.nb); up(this.trails, this.nt); }
  clear() { this.nb = this.nt = 0; this.balls.geo.instanceCount = 0; this.trails.geo.instanceCount = 0; }
}
function up(r, n) { r.geo.instanceCount = n; if (!n) return; const u = r.buf.updateRanges, q = r._r[0]; u.length = 0; q.start = 0; q.count = n * r.stride; u.push(q); r.buf.needsUpdate = true; }
