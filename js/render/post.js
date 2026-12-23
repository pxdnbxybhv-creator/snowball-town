// 后期：半浮点 MSAA 画面 → 克制的多级泛光 → 电影感色调映射 → 调色、暗角、结霜、抖动
import * as THREE from 'three';
import { fsMaterial, drawPass, halfTarget } from './post-pass.js';

const SAFE = 'vec3 safe(vec3 c) { return min(max(c, vec3(0.0)), vec3(48.0)); }\n';   // NaN / 无穷防护：max(NaN,0)=0

const PRE = /* glsl */`
in vec2 vUv; layout(location = 0) out vec4 o; uniform sampler2D tS; uniform vec2 uT; uniform vec2 uScale;
${SAFE}
vec3 tap(vec2 d) { vec2 u = min((vUv * uScale) + d * uT, uScale - uT * 0.75); vec3 c = safe(texture(tS, max(u, vec2(0.0))).rgb); float l = max(c.r, max(c.g, c.b)); float k = max(l - 1.25, 0.0); c *= k / max(l, 1e-3); return c; }
void main() {
  // 13 抽头 + Karis 平均，压住单像素闪烁
  vec3 a = tap(vec2(-1.0, -1.0)), b = tap(vec2(1.0, -1.0)), c = tap(vec2(-1.0, 1.0)), d = tap(vec2(1.0, 1.0)), e = tap(vec2(0.0));
  vec3 f = tap(vec2(-2.0, 0.0)), g = tap(vec2(2.0, 0.0)), h = tap(vec2(0.0, -2.0)), i = tap(vec2(0.0, 2.0));
  vec3 s = vec3(0.0); float w = 0.0;
  #define ADD(x, k) { float q = k / (1.0 + max(x.r, max(x.g, x.b)) * 0.35); s += x * q; w += q; }
  ADD(a, 0.13) ADD(b, 0.13) ADD(c, 0.13) ADD(d, 0.13) ADD(e, 0.16) ADD(f, 0.08) ADD(g, 0.08) ADD(h, 0.08) ADD(i, 0.08)
  o = vec4(s / max(w, 1e-4), 1.0);
}`;
const DOWN = /* glsl */`
in vec2 vUv; layout(location = 0) out vec4 o; uniform sampler2D tS; uniform vec2 uT;
void main() {
  vec3 s = texture(tS, vUv).rgb * 0.20;
  s += (texture(tS, vUv + uT * vec2(-1.0, -1.0)).rgb + texture(tS, vUv + uT * vec2(1.0, -1.0)).rgb + texture(tS, vUv + uT * vec2(-1.0, 1.0)).rgb + texture(tS, vUv + uT * vec2(1.0, 1.0)).rgb) * 0.125;
  s += (texture(tS, vUv + uT * vec2(-2.0, 0.0)).rgb + texture(tS, vUv + uT * vec2(2.0, 0.0)).rgb + texture(tS, vUv + uT * vec2(0.0, -2.0)).rgb + texture(tS, vUv + uT * vec2(0.0, 2.0)).rgb) * 0.075;
  o = vec4(s, 1.0);
}`;
const UP = /* glsl */`
in vec2 vUv; layout(location = 0) out vec4 o; uniform sampler2D tS, tB; uniform vec2 uT; uniform float uMix;
void main() {
  vec3 s = texture(tS, vUv).rgb * 0.25;
  s += (texture(tS, vUv + uT * vec2(-1.0, 0.0)).rgb + texture(tS, vUv + uT * vec2(1.0, 0.0)).rgb + texture(tS, vUv + uT * vec2(0.0, -1.0)).rgb + texture(tS, vUv + uT * vec2(0.0, 1.0)).rgb) * 0.125;
  s += (texture(tS, vUv + uT * vec2(-1.0, -1.0)).rgb + texture(tS, vUv + uT * vec2(1.0, -1.0)).rgb + texture(tS, vUv + uT * vec2(-1.0, 1.0)).rgb + texture(tS, vUv + uT * vec2(1.0, 1.0)).rgb) * 0.0625;
  o = vec4(texture(tB, vUv).rgb + s * uMix, 1.0);
}`;
const COMP = /* glsl */`
in vec2 vUv; layout(location = 0) out vec4 o;
uniform sampler2D tS, tB, uTownNoise; uniform vec2 uScale, uT; uniform float uBloom, uExposure, uHurt, uFocus, uTime, uAspect, uSharp, uFade;
${SAFE}
// ACES 拟合（Hill），暖光高光过渡到奶白而不是死黄
vec3 rrt(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 tone(vec3 c) {
  const mat3 I = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 O = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  return clamp(O * rrt(I * c), 0.0, 1.0);
}
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
void main() {
  vec2 lim = uScale - uT * 0.5, u = min(vUv * uScale, lim);
  vec3 c = safe(texture(tS, u).rgb);
  #ifdef SHARP
  { // 只在局部对比不大时增强细节，避免光边
    vec3 a = safe(texture(tS, min(u + vec2(uT.x, 0.0), lim)).rgb), b = safe(texture(tS, max(u - vec2(uT.x, 0.0), vec2(0.0))).rgb), d = safe(texture(tS, min(u + vec2(0.0, uT.y), lim)).rgb), e = safe(texture(tS, max(u - vec2(0.0, uT.y), vec2(0.0))).rgb);
    vec3 mn = min(c, min(min(a, b), min(d, e))), mx = max(c, max(max(a, b), max(d, e)));
    float k = uSharp * (1.0 - smoothstep(0.25, 0.8, (mx.g - mn.g) / (mx.g + 0.04)));
    c = clamp(c + (c - (a + b + d + e) * 0.25) * k, mn, mx);
  }
  #endif
  vec3 bl = max(texture(tB, vUv).rgb, vec3(0.0));
  c += bl * uBloom;

  vec2 q = vUv * 2.0 - 1.0; float edge = length(q * vec2(0.82, 0.86));
  if (uHurt > 0.002) {
    // 受击：画面边缘结霜，整体褪色发冷
    vec2 fu = vUv * vec2(uAspect, 1.0); float n = texture(uTownNoise, fu * 0.9).g, f1 = 1.0 - abs(texture(uTownNoise, fu * 2.3 + n * 0.12).b * 2.0 - 1.0), f2 = 1.0 - abs(texture(uTownNoise, fu * 5.1 - n * 0.2).a * 2.0 - 1.0);
    float cr = pow(clamp(f1 * 0.6 + f2 * 0.4, 0.0, 1.0), 3.0), m = edge + (n - 0.5) * 0.55 + (cr - 0.3) * 0.22;
    float fr = smoothstep(1.32 - uHurt * 0.62, 1.62 - uHurt * 0.45, m) * min(uHurt * 1.6, 1.0);
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, vec3(l) * vec3(0.86, 0.97, 1.16), uHurt * 0.58);
    c = mix(c, vec3(0.42, 0.55, 0.74) * (0.45 + 1.0 * cr) + c * 0.25, fr * 0.86);
  }
  float vig = 1.0 - smoothstep(0.55, 1.55, edge) * (0.34 + 0.30 * uFocus);
  c *= vig * uExposure;
  c = tone(c);
  // 调色：暗部偏靛、亮部偏暖，轻微提升饱和
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(l), c, 1.10); c *= vec3(0.994, 1.008, 0.998);
  c += vec3(-0.006, 0.000, 0.016) * (1.0 - smoothstep(0.0, 0.35, l)) + vec3(0.014, 0.004, -0.012) * smoothstep(0.45, 0.95, l);
  c = clamp(c, 0.0, 1.0) * uFade;
  c = mix(c * 12.92, 1.055 * pow(max(c, vec3(1e-5)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c));
  c += (hash(gl_FragCoord.xy + fract(uTime) * 61.0) + hash(gl_FragCoord.xy + 17.3 + fract(uTime) * 37.0) - 1.0) / 255.0;
  o = vec4(c, 1.0);
}`;

export class Post {
  constructor(renderer, noise) {
    this.renderer = renderer; this.hdr = !!(renderer.extensions.has('EXT_color_buffer_float') || renderer.extensions.has('EXT_color_buffer_half_float'));
    this.pre = fsMaterial('bloomPre', PRE, { tS: { value: null }, uT: { value: new THREE.Vector2() }, uScale: { value: new THREE.Vector2(1, 1) } });
    this.down = fsMaterial('bloomDown', DOWN, { tS: { value: null }, uT: { value: new THREE.Vector2() } });
    this.up = fsMaterial('bloomUp', UP, { tS: { value: null }, tB: { value: null }, uT: { value: new THREE.Vector2() }, uMix: { value: 1 } });
    this.comp = fsMaterial('composite', COMP, { tS: { value: null }, tB: { value: null }, uTownNoise: { value: noise }, uScale: { value: new THREE.Vector2(1, 1) }, uT: { value: new THREE.Vector2() }, uBloom: { value: 0.56 }, uExposure: { value: 1 }, uHurt: { value: 0 }, uFocus: { value: 0 }, uTime: { value: 0 }, uAspect: { value: 1 }, uSharp: { value: 0.35 }, uFade: { value: 1 } }, { defines: { SHARP: 1 } });
    this.d = []; this.u = []; this.w = this.h = 0; this.samples = 0; this.levels = 0;
  }
  /** w,h：画面渲染目标的最大尺寸；samples：MSAA；levels：泛光级数 */
  configure(w, h, samples, levels) {
    if (w === this.w && h === this.h && samples === this.samples && levels === this.levels) return;
    this.dispose(); this.w = w; this.h = h; this.samples = samples; this.levels = levels;
    const type = this.hdr ? THREE.HalfFloatType : THREE.UnsignedByteType;
    this.scene = new THREE.WebGLRenderTarget(w, h, { type, format: THREE.RGBAFormat, samples, depthBuffer: true, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: false });
    let bh = Math.min(Math.round(h / 2), 560), bw = Math.round((bh * w) / h);
    for (let i = 0; i < levels; i++) { this.d.push(halfTarget(Math.max(2, bw), Math.max(2, bh), { type })); if (i < levels - 1) this.u.push(halfTarget(Math.max(2, bw), Math.max(2, bh), { type })); bw = Math.round(bw / 2); bh = Math.round(bh / 2); }
  }
  dispose() { this.scene?.dispose(); for (const t of this.d) t.dispose(); for (const t of this.u) t.dispose(); this.d = []; this.u = []; }
  /** sx, sy：本帧实际使用的画面比例（动态分辨率，不重建目标） */
  render(sx, sy, time, aspect) {
    const r = this.renderer, { d, u } = this, S = this.scene, auto = r.autoClear; r.autoClear = false;
    let U = this.pre.uniforms; U.tS.value = S.texture; U.uT.value.set((0.5 * sx) / d[0].width, (0.5 * sy) / d[0].height); U.uScale.value.set(sx, sy); drawPass(r, this.pre, d[0]);
    U = this.down.uniforms; for (let i = 1; i < d.length; i++) { U.tS.value = d[i - 1].texture; U.uT.value.set(0.5 / d[i].width, 0.5 / d[i].height); drawPass(r, this.down, d[i]); }
    U = this.up.uniforms; let src = d[d.length - 1];
    for (let i = d.length - 2; i >= 0; i--) { U.tS.value = src.texture; U.tB.value = d[i].texture; U.uT.value.set(1 / src.width, 1 / src.height); U.uMix.value = 0.82; drawPass(r, this.up, u[i]); src = u[i]; }
    U = this.comp.uniforms; U.tS.value = S.texture; U.tB.value = src.texture; U.uScale.value.set(sx, sy); U.uT.value.set(1 / S.width, 1 / S.height); U.uTime.value = time; U.uAspect.value = aspect; drawPass(r, this.comp, null);
    r.autoClear = auto;
  }
}
