// 会动的部分：雪堆、补给、可打碎的掩体、木马与风车、钟针、篝火、烟。全部实例化，绘制次数固定。
import * as THREE from 'three';
import { Mesher, TAU } from './geo.js';
import { mulberry, clamp, damp } from '../core/util.js';
import { PICKUPS, GRAB, TEAMS } from '../config.js';
import { FOG_GLSL } from '../render/shading.js';
import { giftBox } from './build-trees.js';
import { bow } from './build-core.js';
import { star } from './build-houses.js';
const { cos, sin, PI, max, min, abs, round } = Math;

const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(), EU = new THREE.Euler(), AXY = new THREE.Vector3(0, 1, 0);
let LEAN = false;
/** 低画质时其他文件里的模型也用精简网格 */
export const setLean = (v) => { LEAN = v; };
export const kit = (fn, seed = 3) => { const S = { m: new Mesher('dyn', 1500, 4000), f: new Mesher('dynf', 16, 16), rng: mulberry(seed), q: 1, smoke: [] }; S.m.lean = S.m.noFine = LEAN; fn(S.m, S); return S.m.geometry(); };
/** 果冻式出现：0→1 */
const pop = (t) => (t >= 1 ? 1 : 1 - Math.exp(-5.5 * t) * cos(9 * t));

// ---------- 模型 ----------
const moundGeo = () => kit((m, S) => { m.detail(0).snow(); m.lathe(0, 0, 0, [[1.5, -0.12], [1.28, -0.02], [1.08, 0.07], [0.88, 0.22], [0.66, 0.42], [0.4, 0.56], [0.16, 0.62], [0, 0.63]], 22, { smooth: -1, wob: 0.075 }); const G = S.rng; for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + G() * 1.2, r = 1.2 + G() * 0.18, q = 0.075 + G() * 0.05; m.sphere(cos(a) * r, q * 0.7, sin(a) * r, q, 9, 1); } });
const ballGeo = () => kit((m) => { m.detail(0).snow('#f4f9ff').sphere(0, 0, 0, 1, 14, 1, 8); });
const cocoaGeo = () => kit((m, S) => {
  m.detail(0).mat('smooth', '#c9241f', { e: 0.12 }); m.lathe(0, 0, 0, [[0.17, 0], [0.225, 0.03], [0.25, 0.14], [0.25, 0.42], [0.262, 0.44], [0.24, 0.45], [0.23, 0.4]], 20); m.tube([[0.235, 0.36, 0], [0.36, 0.36, 0], [0.4, 0.25, 0], [0.36, 0.14, 0], [0.225, 0.12, 0]], 0.036, 7, { caps: false }); m.mat('smooth', '#fff6e4', { e: 0.15 }); m.lathe(0, 0, 0, [[0.253, 0.2], [0.262, 0.205], [0.262, 0.29], [0.253, 0.295]], 20); m.mat('smooth', '#6a3216', { e: 0.1 }).cyl(0, 0.385, 0, 0.232, 0.232, 0.02, 18, 0);
  const G = S.rng; m.mat('smooth', '#fffaf0', { e: 0.35 }); for (let i = 0; i < 7; i++) { const a = i * 2.4, r = i ? 0.13 : 0; m.push(cos(a) * r, 0.4 + (i ? 0 : 0.045), sin(a) * r, a, G() * 0.5); m.cyl(0, 0, 0, 0.055, 0.055, 0.07, 9, 0.018); m.pop(); } m.mat('candy', '#ffffff', { e: 0.15 }).tube([[-0.12, 0.3, -0.1], [-0.17, 0.62, -0.13], [-0.18, 0.7, -0.12], [-0.13, 0.76, -0.09], [-0.07, 0.72, -0.06]], 0.024, 7, { candy: 1.2 }); star(m, 0, 0.245, 0.27, 0.05, 0.015);
});
/** 可拾取礼物：全镇唯一的金色盒子 + 红丝带 + 顶上一颗星（装饰礼物盒一律不用金色盒身） */
const giftGeo = () => kit((m) => {
  m.detail(0).mat('smooth', '#f4b52a', { e: 0.55 }); m.box(0, 0, 0, 0.46, 0.34, 0.46, 0.03); m.box(0, 0.32, 0, 0.52, 0.12, 0.52, 0.03); m.mat('cloth', '#d0141a', { e: 0.35 }); m.box(0, -0.004, 0, 0.11, 0.452, 0.532, 0.004); m.box(0, -0.004, 0, 0.532, 0.452, 0.11, 0.004);
  for (const r of [0.6, 2.17]) { m.push(0, 0.44, 0, r); for (const k of [-1, 1]) { m.push(0, 0, 0, 0, 0, k * 0.5); for (const fl of [false, true]) m.surf([0, 0.4, 1], [0, 0.4, 0.8, 1.2, 1.6, 2], (u, v) => { const a = v * PI, w = sin(min(1, u * 1.2) * PI * 0.5) * 0.4; return [k * u * 0.2, cos(a) * w * 0.1 * (0.4 + u), sin(a) * w * 0.18]; }, { flip: fl }); m.pop(); } m.pop(); }
  m.mat('smooth', '#ffe08a', { e: 2.6 }); star(m, 0, 0.66, 0, 0.15, 0.05);
});
/** 抢礼物的大礼包：绿盒子奶油色丝带，个头比补给礼物大一圈，不会认错 */
const parcelGeo = () => kit((m, S) => giftBox(S, 0, 0, 0, 0.78, 0.62, 0.78, 0, '#17a05c', '#fff0cc'));
const bagGeo = () => kit((m) => { m.detail(0).mat('cloth', '#dcc7a0', { e: 0.06 }); m.lathe(0, 0, 0, [[0, 0], [0.2, 0.01], [0.27, 0.1], [0.28, 0.24], [0.2, 0.38], [0.11, 0.45], [0.19, 0.54]], 14, { smooth: -1, wob: 0.06 }); m.mat('cloth', '#2f86d0', { e: 0.2 }).lathe(0, 0, 0, [[0.115, 0.41], [0.14, 0.43], [0.14, 0.47], [0.115, 0.49]], 12); m.snow().sphere(0, 0.52, 0, 0.17, 10, 0.75); m.mat('smooth', '#7ec8ff', { e: 0.9 }); for (let i = 0; i < 3; i++) for (const s of [1]) { m.push(0, 0.23, 0.272 * s, 0, 0, i * PI / 3); m.box(0, -0.1, 0, 0.022, 0.2, 0.014, 0); m.pop(); } for (let i = 0; i < 3; i++) { m.push(0, 0.23, -0.272, 0, 0, i * PI / 3); m.box(0, -0.1, 0, 0.022, 0.2, 0.014, 0); m.pop(); } });
/** 雪墙：stage 0 完好 1 有缺口 2 摇摇欲坠 3 碎堆 */
const wallGeo = (st) => kit((m, S) => {
  const G = S.rng, w = 2.8, h = 1.15, d = 0.7; m.detail(0);
  if (st === 3) { m.snow(); for (let i = 0; i < 16; i++) { m.push((G() - 0.5) * 2.7, 0.02, (G() - 0.5) * 0.95, G() * 3, (G() - 0.5) * 0.5, (G() - 0.5) * 0.5); const s = 0.14 + G() * 0.16; m.box(0, -0.05, 0, s * 1.4, s, s, 0.05); m.pop(); } m.snowPad(0, 0.0, 0, 2.7, 0.8, 0.12, { ov: 0, dr: 0.03, step: 0.5 }); return; }
  const H = h / 3; for (let j = 0; j < 3; j++) { const n = 4, o = j % 2 ? 0.5 : 0; for (let i = -1; i <= n; i++) { const a = max(-w / 2, -w / 2 + (i + o) * w / n), b = min(w / 2, -w / 2 + (i + 1 + o) * w / n); if (b - a < 0.1) continue; const k = st * (0.3 + 0.7 * j / 2), sh = st ? (G() - 0.5) * 0.09 * k : 0, cut = st && G() < 0.32 * st * (0.4 + j * 0.4) ? 0.35 + G() * 0.25 : 0, bw = (b - a - 0.02) * (1 - cut * 0.6), bh = (H - 0.014) * (1 - (j === 2 ? cut * 0.75 : 0)); m.mat('snow', (i + j) % 2 ? '#dfe9f8' : '#f0f6fe', { s: 0.55 }); m.push((a + b) / 2 + sh, j * H - (j ? 0 : 0.12), sh * 0.8, sh * 1.2, 0, sh * 0.6); m.box(cut ? (G() - 0.5) * 0.1 : 0, 0, 0, bw, bh + (j ? 0 : 0.12), d - (j === 2 ? 0.05 : 0) - st * 0.03, 0.075); m.pop(); if (cut) { m.snow().sphere((a + b) / 2 + (b - a) * 0.3, j * H + 0.06, (G() - 0.5) * 0.3, 0.12 + G() * 0.05, 7, 0.8); } } }
  if (st) { m.mat('smooth', '#5e7ba6'); for (let i = 0; i < st * 4; i++) for (const s of [1, -1]) { let x = (G() - 0.5) * 2.3, y = 0.2 + G() * 0.7; for (let q = 0; q < 3; q++) { const nx = x + (G() - 0.5) * 0.24, ny = y - 0.07 - G() * 0.1; m.beam(x, y, s * (d / 2 - 0.004 - st * 0.012), nx, ny, s * (d / 2 - 0.004 - st * 0.012), 0.018 - q * 0.004, 0.012, 0); x = nx; y = ny; } } m.snow(); for (let i = 0; i < 7 * st; i++) { m.sphere((G() - 0.5) * 2.8, 0.03, (G() < 0.5 ? 1 : -1) * (0.42 + G() * 0.16), 0.05 + G() * 0.06, 6, 0.8); } }
  if (st < 2) m.snow().snowPad(0, h - 0.06, 0, w - 0.08 - st * 0.7, d - 0.12, 0.07, { ov: 0, dr: 0.03, step: 0.5 }); m.snow().snowPad(0, 0, 0, w, d + 0.34, 0.14, { ov: 0, dr: 0.04, step: 0.5 });
}, 11 + st);
export const manGeo = (st) => kit((m, S) => {
  const G = S.rng; m.detail(0).snow();
  if (st === 3) { m.lathe(0, 0, 0, [[0.62, -0.05], [0.56, 0.08], [0.36, 0.2], [0, 0.25]], 14, { smooth: -1, wob: 0.12 }); for (let i = 0; i < 6; i++) m.sphere((G() - 0.5) * 1.1, 0.06, (G() - 0.5) * 1.1, 0.09 + G() * 0.09, 7, 0.8); m.push(0.3, 0.22, 0.12, 0.6, 1.1, 0.4); hat(m); m.pop(); m.mat('smooth', '#f07a1c', { e: 0.1 }); m.along(-0.3, 0.16, 0.2, -0.12, 0.22, 0.34); m.cyl(0, 0, 0, 0.035, 0.006, 0.24, 7, 0); m.pop(); return; }
  const bl = (y, r, sq) => m.sphere(0, y, 0, r, 16, sq); m.lathe(0, 0, 0, [[0.5, -0.05], [0.44, 0.05]], 14); bl(0.4, 0.5, 0.88); const tx = st === 2 ? 0.05 : 0; m.push(tx * 0.4, 0, 0); bl(0.95, 0.365, 0.92); m.pop(); m.push(tx, 1.36, 0, 0, st === 2 ? 0.16 : 0, -st * 0.07); m.sphere(0, 0, 0, 0.262, 14);
  m.mat('smooth', '#15171b'); for (const s of [-1, 1]) m.sphere(s * 0.09, 0.07, 0.235, 0.03, 7); for (let i = 0; i < 5; i++) { const a = -0.55 + i * 0.275; m.sphere(sin(a) * 0.15, -0.07 - cos(a) * 0.055, 0.225 - abs(a) * 0.02, 0.016, 5); } m.mat('smooth', '#f07a1c', { e: 0.12 }); m.along(0, 0.005, 0.235, 0.0, -0.01, 0.5); m.cyl(0, 0, 0, 0.042, 0.006, 0.27, 8, 0); m.pop(); if (st < 2) { m.push(0, 0.17, 0, 0, -0.06, st ? 0.22 : 0.06); hat(m); m.pop(); } m.pop();
  m.mat('cloth', '#c4221d', { e: 0.05 }); m.lathe(tx * 0.8, 1.1, 0, [[0.22, 0], [0.285, 0.03], [0.29, 0.09], [0.225, 0.13]], 14); m.push(0.13, 0.82, 0.31, 0.25, -0.12, 0.12); m.box(0, 0, 0, 0.13, 0.34, 0.035, 0.012); m.pop(); m.mat('smooth', '#17191d'); for (let i = 0; i < 3; i++) m.sphere(tx * 0.4, 0.8 + i * 0.13, 0.335 + (i === 1 ? 0.02 : -0.005 * i), 0.026, 6);
  m.mat('bark', '#5a3c26'); for (const s of st === 2 ? [1] : [-1, 1]) { m.tube([[s * 0.32, 1.0, 0.05], [s * 0.44, 1.12, 0.1], [s * 0.49, 1.28, 0.12]], 0.02, 5); m.tube([[s * 0.44, 1.12, 0.1], [s * 0.5, 1.16, 0.2]], 0.014, 4); }
  if (st) { m.snow(); for (let i = 0; i < 6 * st; i++) { const a = G() * TAU; m.sphere(cos(a) * 0.56, 0.03, sin(a) * 0.56, 0.05 + G() * 0.05, 6, 0.8); } m.mat('smooth', '#8fb0d8'); for (let i = 0; i < 3 * st; i++) { const a = G() * TAU, y = 0.3 + G() * 0.6, r = y < 0.7 ? 0.47 : 0.355; m.sphere(cos(a) * r, y, sin(a) * r, 0.06, 7, 1); } }
}, 21 + st);
function hat(m) { m.mat('cloth', '#1f242c'); m.lathe(0, 0, 0, [[0.27, 0], [0.275, 0.02], [0.17, 0.035], [0.165, 0.2], [0.155, 0.215], [0, 0.22]], 16); m.mat('cloth', '#c4221d', { e: 0.05 }).lathe(0, 0, 0, [[0.172, 0.036], [0.176, 0.04], [0.174, 0.085], [0.168, 0.09]], 16); m.snow().lathe(0, 0, 0, [[0.158, 0.205], [0.15, 0.235], [0.08, 0.25], [0, 0.253]], 12, { smooth: -1 }); }

// ---------- 着色器：火焰 / 烟 / 光晕 ----------
const NOISE = /* glsl */`float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);} float fb(vec2 p){return vn(p)*.55+vn(p*2.1+7.)*.3+vn(p*4.3+3.)*.15;}`;
const quad = (n) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.instanceCount = n; return g; };
export function fireMesh(list) {
  const n = list.length * 3, g = quad(n), a = new Float32Array(n * 4), b = new Float32Array(n * 2); list.forEach((f, i) => { for (let k = 0; k < 3; k++) { const o = (i * 3 + k), an = k * 2.1; a.set([f[0] + cos(an) * f[3] * 0.16 * (k ? 1 : 0), f[1] - 0.06, f[2] + sin(an) * f[3] * 0.16 * (k ? 1 : 0), f[3] * (k ? 0.72 : 1)], o * 4); b.set([i * 3.7 + k * 1.9, k], o * 2); } });
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(b, 2));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT: { value: 0 } }, vertexShader: `attribute vec4 iPos; attribute vec2 iSeed; varying vec2 vU; varying float vS; void main(){ vU=vec2(position.x+.5,position.y); vS=iSeed.x; vec3 c=iPos.xyz, d=cameraPosition-c; vec2 r=normalize(vec2(d.z,-d.x)+1e-4); vec3 p=c+vec3(r.x,0.,r.y)*position.x*iPos.w*1.15; p.y+=position.y*iPos.w*1.55; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `varying vec2 vU; varying float vS; uniform float uT; ${NOISE} void main(){ vec2 u=vU; float t=uT*1.35+vS*5.; float sw=(fb(vec2(u.y*2.2-t*1.1,vS))-.5)*u.y*.62; float x=(u.x-.5+sw)*2.; float w=mix(.62,.02,pow(u.y,.82))*(.86+.3*fb(vec2(u.y*3.-t*2.,vS+4.))); float n=fb(vec2(x*1.8+vS,u.y*2.6-t*2.1)); float d=1.-abs(x)/max(w,.02); float f=smoothstep(0.,.55,d+ (n-.52)*1.35*(.25+u.y)); f*=smoothstep(0.,.07,u.y)*smoothstep(1.,.55,u.y+n*.22-.05); float core=smoothstep(.35,1.15,d*1.05+(n-.5)*.5)*(1.-u.y*.85); vec3 c=mix(vec3(3.6,.62,.06),vec3(6.2,2.5,.42),smoothstep(.2,.8,f)); c=mix(c,vec3(7.5,5.2,2.1),core); gl_FragColor=vec4(c*f,f*.5); }` });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 6; return m;
}
function smokeMesh(list, per) {
  const n = list.length * per, g = quad(n), a = new Float32Array(n * 4), b = new Float32Array(n * 2); list.forEach((f, i) => { const k0 = f[3] ?? 1; for (let k = 0; k < per; k++) { const o = i * per + k; a.set([f[0], f[1], f[2], k0], o * 4); b.set([(k + (i * 0.37) % 1) / per, (i * 13.7 + k * 7.1) % 50], o * 2); } });
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(b, 2));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 } }, vertexShader: `attribute vec4 iPos; attribute vec2 iSeed; varying vec2 vU; varying float vA; varying float vS; varying vec3 vO; varying float vG; void main(){ float k=iPos.w; float a=fract(iSeed.x+uT*(.075/ (.35+.65*k))); vS=iSeed.y; vU=position.xy+vec2(.5,0.); float s=mix(.26,1.75,pow(a,.75))*k; vec3 c=iPos.xyz+vec3(.62,1.,.28)*vec3(pow(a,1.6)*3.4*k,a*3.9*k,pow(a,1.6)*3.4*k); c.x+=sin(a*7.+vS)*.16*k; vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vec3 p=c+(r*position.x+u*(position.y-.5))*s; vA=smoothstep(0.,.1,a)*pow(1.-a,1.5); vG=1.-smoothstep(0.,.22,a); vO=p-cameraPosition; vA*=smoothstep(.5,1.8,length(vO)); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`.replace('attribute vec4', 'uniform float uT; attribute vec4'),
    fragmentShader: `varying vec2 vU; varying float vA; varying float vS; varying vec3 vO; varying float vG; uniform float uT; ${NOISE} ${FOG_GLSL} void main(){ vec2 q=vU-.5; float r=length(q)*2.; float n=fb(vU*3.2+vS+vec2(0.,-uT*.12)); float d=smoothstep(1.,.1,r+(n-.5)*.95); float a=d*vA*.42; if(a<.004) discard; vec3 c=mix(vec3(.17,.23,.36),vec3(.34,.42,.58),clamp(.5+q.y+(n-.5),0.,1.)); c=mix(c,vec3(.85,.45,.2),vG*.55); float f=townFogAmount(vO,.0062); gl_FragColor=vec4(mix(c,townFogColor(vO),f),a*(1.-f*.7)); }` });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 5; return m;
}
/** 加色光效，按实例选样式（iCol.a）：0 柔光团 1 地面圆环 2 竖直光柱。圆环的亮线正好落在 iPos.w 处 */
const PILLAR = 2.9;
export function glowMesh(n) {
  const g = quad(n), pos = new Float32Array(n * 4), col = new Float32Array(n * 4); g.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 4).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(col, 4).setUsage(THREE.DynamicDrawUsage));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3, uniforms: { uT: { value: 0 } }, vertexShader: `attribute vec4 iPos; attribute vec4 iCol; varying vec2 vU; varying vec3 vC; varying float vK; varying float vS; void main(){ vC=iCol.rgb; vK=iCol.a; vS=iPos.x*3.1+iPos.z*1.7; vU=vec2(position.x,position.y-.5)*2.; vec3 p;
      if(iCol.a>1.5){ vec3 d=cameraPosition-iPos.xyz; float l=length(d.xz); vec2 r=vec2(d.z,-d.x)/max(l,1e-3); float w=iPos.w*(1.+.02*min(l,40.)); p=iPos.xyz+vec3(r.x,0.,r.y)*position.x*2.*w; p.y+=position.y*${PILLAR.toFixed(1)}; vU.y=position.y; vC*=smoothstep(.9,2.6,l)*(1.+.045*min(l,32.)); }
      else if(iCol.a>.5){ vU*=1.12; p=iPos.xyz+vec3(position.x,0.,position.y-.5)*iPos.w*2.24; }
      else { vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); p=iPos.xyz+(r*position.x+u*(position.y-.5))*iPos.w*2.; }
      gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `varying vec2 vU; varying vec3 vC; varying float vK; varying float vS; uniform float uT; void main(){ float a;
      if(vK>1.5){ float x=abs(vU.x), y=vU.y, up=pow(1.-y,1.35)*smoothstep(0.,.05,y); float body=exp(-x*x*5.)*(1.-smoothstep(.75,1.,x)), core=exp(-x*x*42.); float st=.86+.14*sin(vU.x*9.+vS+uT*.7)*sin(vU.x*17.-uT*.5+vS); float band=.9+.1*sin(y*9.-uT*2.2+vS); a=up*(body*.5*st+core*.34)*band; }
      else { float r=length(vU); if(vK>.5){ float w=1.+.012*sin(uT*2.4+vS); a=smoothstep(.075,0.,abs(r-w))*.85+smoothstep(1.,.35,r)*(1.-step(1.,r))*.16; } else a=pow(max(1.-r,0.),2.2)*.55; }
      if(a<.002) discard; gl_FragColor=vec4(vC*a,1.); }` });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 7; m.userData = { pos, col, n }; return m;
}
/** 全镇小灯泡：朝向相机的小圆片，HDR 灯芯 + 柔和光晕；远处不小于一个像素并相应减暗，避免闪烁 */
export function bulbMesh(list) {
  const n = list.length, g = quad(n), a = new Float32Array(n * 4), b = new Float32Array(n * 4), c = new THREE.Color(); list.forEach((q, i) => { a.set([q[0], q[1], q[2], q[3]], i * 4); c.set(q[4]); b.set([c.r * q[5], c.g * q[5], c.b * q[5], q[6]], i * 4); });
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('iCol', new THREE.InstancedBufferAttribute(b, 4));
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uT: { value: 0 }, uH: { value: 720 } }, vertexShader: `uniform float uT,uH; attribute vec4 iPos; attribute vec4 iCol; varying vec2 vU; varying vec3 vC; varying float vS; ${FOG_GLSL} void main(){ vec3 d=iPos.xyz-cameraPosition; float l=length(d), px=iPos.w*projectionMatrix[1][1]*uH*.5/l, k=max(1.,1.15/px), R=iPos.w*k; vS=mix(4.2,2.6,smoothstep(2.,1.,px)); vU=vec2(position.x,position.y-.5)*2.*vS; float tw=.72+.28*sin(uT*(1.1+2.6*iCol.a)+iCol.a*190.); vC=iCol.rgb*tw/(k*k)*(1.-.85*townFogAmount(d,.0062)); vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),u=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]); vec3 p=iPos.xyz-d/l*min(l*.4,iPos.w*2.2+.03)+(r*position.x+u*(position.y-.5))*2.*vS*R; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
    fragmentShader: `varying vec2 vU; varying vec3 vC; varying float vS; void main(){ vec2 q=vU; q.y*=.86; float r=length(q); float a=smoothstep(1.08,.82,r), h=max(0.,1.-r/vS); h*=h; float hot=smoothstep(.95,.1,length(q-vec2(-.12,.16))); vec3 c=vC*(.55+.75*hot)+dot(vC,vec3(.33))*hot*hot*.35; gl_FragColor=vec4(c*a+vC*h*h*.2,a); }` });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 4; return m;
}

const PICK_R = PICKUPS.radius ?? 1.4, GLOW = { cocoa: [1.55, 0.5, 0.14], gift: [1.5, 1.0, 0.2], bag: [0.3, 0.8, 1.6], pile: [0.3, 0.55, 0.95], parcel: [0.25, 1.35, 0.6] };
const BASE_C = TEAMS.map((t) => { const c = new THREE.Color(t.color); return [c.r * 1.7, c.g * 1.7, c.b * 1.7]; });

/** 大厅与领奖台镜头前的那片空地：结算和大厅时这里的雪堆、道具不显示 */
export const onStage = (x, z) => abs(x) < 4.6 && z > 7.5 && z < 17.5;

export class Dynamic {
  constructor(town, o) {
    LEAN = town.quality === 'low';
    this.town = town; this.stage = town.stage; const g = this.g = new THREE.Group(); town.group.add(g); this.t = 0; const L = town.layout, mat = town.mat;
    const inst = (geo, n, cast = true) => { const m = new THREE.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = false; const A = new Float32Array(n * 16), T = m.instanceMatrix.array; /* 先写进 all，再只把看得见的压紧提交 */ m.put = (i, x) => x.toArray(A, i * 16); m.flush = (see) => { let k = 0; for (let i = 0; i < n; i++) { const o = i * 16; if (A[o + 5] === 0 || !see(A[o + 12], A[o + 14])) continue; for (let q = 0; q < 16; q++) T[k + q] = A[o + q]; k += 16; } m.count = k / 16; m.visible = k > 0; if (k) m.instanceMatrix.needsUpdate = true; }; g.add(m); return m; };
    /** 粗略可见性：身边的（影子要用）、或在镜头水平视角内且不太远的 */
    this.see = (x, z) => { if (this.show && onStage(x, z)) return false; const v = this._v, dx = x - v[0], dz = z - v[1], d = Math.hypot(dx, dz); return d < 13 || (d < v[5] && dx * v[2] + dz * v[3] > d * v[4] - 3); }; this._v = [0, 0, 0, -1, -1, 1e3];
    // 转动物
    this.spin = o.spin.map((s) => { const r = new THREE.Group(), b = new THREE.Group(); r.position.set(...s.at); r.rotation.y = s.yaw || 0; r.add(b); const me = new THREE.Mesh(s.m.geometry(), mat); me.castShadow = me.receiveShadow = true; b.add(me); if (s.f.tris) b.add(new THREE.Mesh(s.f.geometry(), town.frondMat)); g.add(r); return { b, s }; });
    // 钟针
    { const geo = kit((m) => { m.detail(0).mat('smooth', '#1c1712'); m.box(0, -0.16, 0, 0.12, 1.16, 0.03, 0.01); }), h = this.hands = inst(geo, o.clock.length * 2, false); this.clock = o.clock; this._clock(); }
    // 雪堆
    this.nP = L.piles.length; this.mound = inst(moundGeo(), this.nP, false); this.balls = inst(ballGeo(), this.nP * 6, false); this.pAmt = new Float32Array(this.nP).fill(1); this.pSeen = new Float32Array(this.nP).fill(-1);
    // 可打碎掩体
    const D = L.destructibles; this.kinds = [['snowwall', wallGeo], ['snowman', manGeo]].map(([k, f]) => { const ids = D.map((d, i) => (d.kind === k ? i : -1)).filter((i) => i >= 0); return { ids, st: [0, 1, 2, 3].map((s) => inst(f(s), max(1, ids.length))) }; });
    this.pr = D.map((d) => ({ st: 0, grow: 1, shake: 0, dirty: true, y: town.world.heightAt(d.x, d.z) }));
    // 补给
    this.pk = { cocoa: inst(cocoaGeo(), 20, false), gift: inst(giftGeo(), 20, false), bag: inst(bagGeo(), 14, false) }; this.pkS = new Map(); this.parcel = inst(parcelGeo(), GRAB.max); this.glow = glowMesh(190); g.add(this.glow);
    this.lobbyPk = L.pickupSpots.map((s, i) => ({ id: i, kind: s.kind, x: s.x, y: town.world.floorAt(s.x, s.z, 0.3, (s.y ?? town.world.heightAt(s.x, s.z)) + 0.6), z: s.z, active: true }));
    if (o.bulbs?.length) g.add(this.bulbs = bulbMesh(o.bulbs)); if (o.fire.length) g.add(this.fire = fireMesh(o.fire)); if (o.smoke.length) g.add(this.smoke = smokeMesh(o.smoke, town.quality === 'low' ? 4 : 7));
      }

  _clock() { // 平安夜 23:5x，慢慢走向零点
    const h = this.hands; if (!h) return; const mins = 47 + (this.t / 60) % 13, a1 = mins / 60 * TAU, a0 = (11 + mins / 60) / 12 * TAU; this.clock.forEach((c, i) => { const yaw = Math.atan2(c[3], c[4]), k = (c[5] ?? 1) * 1.05; for (const [q, a, l, w] of [[0, a0, 0.78, 1.5], [1, a1, 1.22, 1]]) { Q.setFromEuler(EU.set(0, yaw, -a, 'YXZ')); P.set(c[0] + sin(yaw) * q * 0.03, c[1], c[2] + cos(yaw) * q * 0.03); h.put(i * 2 + q, M.compose(P, Q, SC.set(k * w, l * k, 1))); } }); h.flush(() => true);
  }

  _piles(match, dt) {
    const L = this.town.layout.piles;
    for (let i = 0; i < this.nP; i++) {
      const p = L[i], a = match ? match.piles[i].amount / match.piles[i].max : 1, k = this.pAmt[i] = dt > 0 ? damp(this.pAmt[i], a, 7, dt) : a; if (abs(k - this.pSeen[i]) < 0.002) continue; this.pSeen[i] = k;
      const y = this.town.world.heightAt(p.x, p.z), r = p.r * (0.62 + 0.38 * k), hh = p.r * (0.14 + 0.78 * k); Q.setFromAxisAngle(AXY, i * 1.7); this.mound.put(i, M.compose(P.set(p.x, y, p.z), Q, SC.set(r, hh, r)));
      const top = y + hh * 0.62, s = 0.15 + p.r * 0.035, n = p.amount > 150 ? 6 : 4; for (let q = 0; q < 6; q++) { let b = 0, bx = 0, by = 0, bz = 0; const on = q < n ? clamp(k * n * 1.12 - q, 0, 1) : 0; if (on > 0) { b = s * on; if (q < 3) { const an = q * TAU / 3 + i; bx = cos(an) * s * 1.12; bz = sin(an) * s * 1.12; by = s * 0.55; } else if (q === 3) by = s * 2.1; else { const an = q * 2.6 + i; bx = cos(an) * p.r * 0.62; bz = sin(an) * p.r * 0.62; by = -hh * 0.62 * 0.52 + s * 0.5; } } this.balls.put(i * 6 + q, M.compose(P.set(p.x + bx, top + by, p.z + bz), Q, SC.set(b, b, b))); }
    }
    this.mound.flush(this.see); this.balls.flush(this.see);
  }

  _props(match, dt) {
    const D = this.town.layout.destructibles;
    for (const K of this.kinds) {
      
      K.ids.forEach((id, i) => {
        const s = this.pr[id], d = D[id], p = match ? match.props[id] : null, r = p ? p.hp / p.max : 1, st = p && p.broken ? 3 : r > 0.67 ? 0 : r > 0.34 ? 1 : 2;
        if (st !== s.st) { if (s.st === 3 && dt > 0) s.grow = 0; else s.grow = 1; s.st = st; s.dirty = true; }
        if (s.grow < 1) { s.grow = min(1, s.grow + dt * 1.5); s.dirty = true; } if (s.shake > 0) { s.shake = max(0, s.shake - dt * 4); s.dirty = true; }
        if (!s.dirty) return; s.dirty = false; const g = pop(s.grow), w = s.shake * 0.05 * sin(this.t * 46); Q.setFromEuler(EU.set(w, d.yaw, w * 0.7, 'YXZ'));
        for (let q = 0; q < 4; q++) K.st[q].put(i, q === st ? M.compose(P.set(d.x, s.y, d.z), Q, SC.set(0.85 + 0.15 * g, max(0.02, g), 0.85 + 0.15 * g)) : M.makeScale(0, 0, 0));
      });
      K.st.forEach((m) => m.flush(this.see));
    }
  }

  _pickups(list, dt, play, match) {
    const N = { cocoa: 0, gift: 0, bag: 0 }, G = this.glow.userData; let gi = 0; const add = (x, y, z, r, c, k, kind) => { if (gi >= G.n || k <= 0.003) return; G.pos.set([x, y, z, r], gi * 4); G.col.set([c[0] * k, c[1] * k, c[2] * k, kind], gi * 4); gi++; };
    for (const it of list) {
      const me = this.pk[it.kind]; let s = this.pkS.get(it.id); if (!s) this.pkS.set(it.id, s = { a: it.active && this.t - this._mt > 0.5 ? 0 : 1, no: 0 }); s.seen = this.t; s.no = max(0, s.no - dt * 2.4);
      s.a = clamp(s.a + (it.active ? 1.3 : -8) * dt, 0, 1); if (s.a <= 0 || !this.see(it.x, it.z)) continue;
      const c = GLOW[it.kind], k = it.active ? pop(s.a) : s.a * (1 + 1.2 * (1 - s.a)), on = it.active ? s.a : 0;                    // 被取走：光柱与光圈当帧熄灭，物件自己缩没
      if (play) { add(it.x, it.y + 0.02, it.z, 0.6, c, 1.9 * on * on, 2); add(it.x, it.y + 0.05, it.z, PICK_R * (0.4 + 0.6 * k), c, 0.85 * on, 1); }
      if (N[it.kind] >= me.instanceMatrix.count) continue;
      const bob = 0.56 + 0.08 * sin(this.t * 2.2 + it.id * 1.3), sh = s.no > 0 ? sin(this.t * 34) * 0.07 * s.no : 0; Q.setFromAxisAngle(AXY, this.t * 1.1 + it.id); me.put(N[it.kind]++, M.compose(P.set(it.x + sh, it.y + bob, it.z), Q, SC.setScalar(1.28 * k))); add(it.x, it.y + bob + 0.28, it.z, 0.95, c, 0.6 * on, 0);
    }
    for (const k in this.pk) { const me = this.pk[k]; M.makeScale(0, 0, 0); for (let i = N[k]; i < (me.userData.n || 0); i++) me.put(i, M); me.userData.n = N[k]; me.flush(() => true); }
    // 雪堆的淡蓝提示圈
    const L = this.town.layout.piles; for (let i = 0; i < this.nP; i++) { const p = L[i]; if (this.see(p.x, p.z)) add(p.x, this.town.world.heightAt(p.x, p.z) + 0.05, p.z, p.r * 1.42, GLOW.pile, 0.7 * this.pAmt[i], 1); }
    this._grab(match, add);
    const g = this.glow.geometry; g.instanceCount = gi; this.glow.visible = gi > 0; g.attributes.iPos.needsUpdate = g.attributes.iCol.needsUpdate = true;
    if (this.pkS.size > 60) for (const [id, s] of this.pkS) if (s.seen < this.t - 2) this.pkS.delete(id);
  }

  /** 抢礼物：两个基地的光圈，地上的礼包，和背在身后的礼包 */
  _grab(match, add) {
    const G = match?.grab, me = this.parcel; if (!G && !me.userData.n) return; let k = 0;
    if (G) {
      G.bases.forEach((b, i) => { if (!this.see(b.x, b.z)) return; const y = G.baseY(i); add(b.x, y + 0.05, b.z, b.r, BASE_C[i], 1.1, 1); add(b.x, y + 0.06, b.z, b.r * 0.72, BASE_C[i], 0.5, 1); add(b.x, y + 0.02, b.z, 1.3, BASE_C[i], 0.55, 2); });
      for (const q of G.parcels) {
        const p = q.by >= 0 ? match.players[q.by] : null; if (k >= GRAB.max || !this.see(q.x, q.z)) continue;
        if (p) { const s = sin(p.ryaw), c = cos(p.ryaw), sway = sin(this.t * 7 + p.id) * 0.03; Q.setFromEuler(EU.set(0.16, p.ryaw, sway, 'YXZ')); me.put(k++, M.compose(P.set(p.rx + s * 0.52, p.ry + 0.72 + abs(sway), p.rz + c * 0.52), Q, SC.setScalar(0.92))); }   // 正前方是 (-sin, -cos)，背后取反
        else { Q.setFromAxisAngle(AXY, this.t * 0.7 + q.id); me.put(k++, M.compose(P.set(q.x, q.y + 0.16 + 0.05 * sin(this.t * 2 + q.id), q.z), Q, SC.setScalar(1.1))); add(q.x, q.y + 0.02, q.z, 0.8, GLOW.parcel, 1.7, 2); add(q.x, q.y + 0.05, q.z, GRAB.radius, GLOW.parcel, 0.9, 1); }
      }
    }
    M.makeScale(0, 0, 0); for (let i = k; i < (me.userData.n || 0); i++) me.put(i, M); me.userData.n = k; me.flush(() => true);
  }

  /** 相机这一帧由 main 稍后再定也没关系：留了 3 米与十几度余量 */
  _look() { const c = this.stage.camera, e = c.matrixWorld.elements, x = -e[8], z = -e[10], l = Math.hypot(x, z), v = this._v, h = Math.atan(Math.tan(c.fov * PI / 360) * c.aspect); v[0] = c.position.x; v[1] = c.position.z; v[2] = l > 0.35 ? x / l : 0; v[3] = l > 0.35 ? z / l : 0; v[4] = l > 0.35 ? cos(min(PI, h / l + 0.22)) : -1; v[5] = this.stage.quality === 'low' ? 60 : 95; }
  update(dt, view, match) {
    this.show = view?.screen === 'lobby' || view?.screen === 'results' || !match; this._look(); this.t += dt; const t = this.t; if (match !== this._m) { this._m = match; this._mt = t; this.pkS.clear(); this.pSeen.fill(-1); for (const s of this.pr) { s.dirty = true; s.grow = 1; s.shake = 0; } }
    for (const s of this.spin) s.b.rotation[s.s.axis] = t * s.s.speed; if (t - (this._ck || 0) > 1) { this._ck = t; this._clock(); }
    this._piles(match, dt); this._props(match, dt); this._pickups(match ? match.pickups : this.lobbyPk, dt, !!match, match); this.glow.material.uniforms.uT.value = t; if (this.bulbs) { const u = this.bulbs.material.uniforms, r = this.stage.renderer; u.uT.value = t; u.uH.value = r.domElement.height; } if (this.fire) this.fire.material.uniforms.uT.value = t; if (this.smoke) this.smoke.material.uniforms.uT.value = t;
  }
  onEvent(ev) { if (ev.type === 'pickupFull') { const s = this.pkS.get(ev.id); if (s && ev.p === 0) s.no = 1; } else if (ev.type === 'propHit') { const s = this.pr[ev.id]; if (s) { s.shake = 1; s.dirty = true; } } else if (ev.type === 'propRestore') { const s = this.pr[ev.id]; if (s) { s.grow = 0; s.dirty = true; } } }
}
