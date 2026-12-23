// 纯 JS 声音合成：乐器单音与全部音效都在这里算成 Float32Array。
// 不依赖 DOM / WebAudio，浏览器 Worker 与 Node 都能运行（离线检查用的就是同一份代码）。
import { mulberry, clamp, TAU } from '../core/util.js';

export const SR = 44100, LO = 22050;
const TAU_ = Math.PI * 2;
const buf = (sec, sr = SR) => new Float32Array(Math.ceil(sec * sr));
export const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// ---------- 基础积木 ----------
/** RBJ 双二阶滤波，原地处理。f 可以是函数 f(秒) */
export function filt(x, type, f, q = 0.707, sr = SR, db = 0) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0, b0 = 1, b1 = 0, b2 = 0, a1 = 0, a2 = 0; const dyn = typeof f === 'function';
  const set = (fr) => {
    const w = (TAU * clamp(fr, 12, sr * 0.47)) / sr, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q); let a0;
    if (type === 'lp') { b1 = 1 - c; b0 = b2 = b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; } else if (type === 'hp') { b1 = -(1 + c); b0 = b2 = -b1 / 2; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; } else if (type === 'bp') { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; } else { const A = 10 ** (db / 40); b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
    b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  };
  if (!dyn) set(f);
  for (let i = 0; i < x.length; i++) { if (dyn && (i & 31) === 0) set(f(i / sr)); const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  return x;
}
/** 衰减正弦模态叠加：list = [频率, 振幅, T60 秒] */
function modes(o, at, list, sr = SR, gain = 1) {
  const s0 = Math.max(0, Math.round(at * sr));
  for (const [f, a, t60] of list) {
    if (f > sr * 0.46) continue; const w = (TAU * f) / sr, r = 10 ** (-3 / (t60 * sr)), k = 2 * r * Math.cos(w), r2 = r * r, n = Math.min(o.length - s0, Math.ceil(t60 * 1.25 * sr)); let y1 = 0, y2 = -Math.sin(w) * a * gain / r; // y[0]=0 起振，避免爆点
    for (let i = 0; i < n; i++) { const y = k * y1 - r2 * y2; o[s0 + i] += i === 0 ? (y2 = y1, y1 = Math.sin(w) * a * gain, 0) : ((y2 = y1), (y1 = y), y); }
  }
  return o;
}
/** 正弦滑音（鼓身、爆炸低频）；f 从 f0 指数滑到 f1 */
function thump(o, at, f0, f1, slide, dec, amp, sr = SR, drive = 0) {
  const s0 = Math.round(at * sr); let ph = 0; const n = Math.min(o.length - s0, Math.ceil(dec * 1.6 * sr));
  for (let i = 0; i < n; i++) { const t = i / sr, f = f1 + (f0 - f1) * Math.exp(-t / slide); ph += (TAU * f) / sr; let v = Math.sin(ph) * Math.exp((-5 * t) / dec) * Math.min(1, t * 900); if (drive) v = Math.tanh(v * drive) / Math.tanh(drive); o[s0 + i] += v * amp; }
}
/** 噪声段：env(t 秒)->增益，经过一串滤波后叠加进 o */
function hiss(o, at, dur, env, amp, rng, chain = [], sr = SR) {
  const x = buf(dur, sr); for (let i = 0; i < x.length; i++) x[i] = rng() * 2 - 1;
  for (const [t, f, q] of chain) filt(x, t, f, q, sr);
  const s0 = Math.round(at * sr); for (let i = 0; i < x.length && s0 + i < o.length; i++) { const t = i / sr; o[s0 + i] += x[i] * env(t) * amp * Math.min(1, (x.length - i) / 60); }
}
/** 细碎雪粒：许多极短的阻尼小音，组成“咯吱、沙沙” */
function grit(o, at, dur, n, f0, f1, amp, rng, shape = (u) => 1 - u, sr = SR, t60 = 0.008) {
  for (let i = 0; i < n; i++) { const u = rng(), f = f0 * (f1 / f0) ** rng(); modes(o, at + u * dur, [[f, amp * shape(u) * (0.3 + 0.7 * rng()) * (rng() < 0.5 ? -1 : 1), t60 * (0.5 + rng())]], sr); }
}
const ad = (a, d, p = 5) => (t) => Math.min(1, t / a) * Math.exp((-p * Math.max(0, t - a)) / d);
const bell = (d, p = 2) => (t) => Math.sin(Math.PI * clamp(t / d, 0, 1)) ** p;
export function norm(x, peak = 0.9) { let m = 0, dc = 0; for (const v of x) dc += v; dc /= x.length; for (let i = 0; i < x.length; i++) { x[i] -= dc; const a = Math.abs(x[i]); if (a > m) m = a; } if (m > 0) { const k = peak / m; for (let i = 0; i < x.length; i++) x[i] *= k; } return x; }
function fadeOut(x, sec, sr = SR) { const n = Math.min(x.length, Math.round(sec * sr)); for (let i = 0; i < n; i++) { const k = i / n; x[x.length - 1 - i] *= k * k * (3 - 2 * k); } return x; }
function drive(x, k) { const d = Math.tanh(k); for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * k) / d; return x; }
function mix(o, x, at = 0, g = 1, sr = SR) { const s = Math.round(at * sr); for (let i = 0; i < x.length && s + i < o.length; i++) o[s + i] += x[i] * g; return o; }
function half(x) { const y = new Float32Array(x.length >> 1); for (let i = 1; i < y.length; i++) y[i] = (x[2 * i - 1] + 2 * x[2 * i] + (x[2 * i + 1] || 0)) / 4; return y; }
/** 首尾交叉淡化，做成无缝循环 */
function loopify(x, sec, sr = SR) { const n = Math.round(sec * sr), L = x.length - n, y = new Float32Array(L); for (let i = 0; i < L; i++) { if (i < n) { const k = i / n; y[i] = x[i] * Math.sqrt(k) + x[L + i] * Math.sqrt(1 - k); } else y[i] = x[i]; } return y; }

/** Karplus–Strong 拨弦：一阶低通 + 全通分数延迟，音准误差 < 1 音分 */
function pluck(f, sec, sr, { t60 = 1, damp = 0.4, hard = 0.5, pos = 0.17, seed = 1 }) {
  const rng = mulberry(seed * 7919 + Math.round(f)), o = buf(sec, sr), per = sr / f, s = damp, g = 10 ** (-3 / (f * t60));
  let N = Math.floor(per - s - 0.15); const d = per - s - N, C = (1 - d) / (1 + d), line = new Float32Array(N), ex = new Float32Array(N);
  let lp = 0; for (let i = 0; i < N; i++) { lp += ((rng() * 2 - 1) - lp) * hard; ex[i] = lp; }
  const pk = Math.max(1, Math.round(N * pos)); let mean = 0; for (let i = 0; i < N; i++) { line[i] = ex[i] - ex[(i - pk + N) % N]; mean += line[i]; } mean /= N; for (let i = 0; i < N; i++) line[i] -= mean;
  let p = 0, xm = 0, ax = 0, ay = 0;
  for (let i = 0; i < o.length; i++) { const x = line[p]; o[i] = x; const y = g * ((1 - s) * x + s * xm); xm = x; const a = C * y + ax - C * ay; ax = y; ay = a; line[p] = a; if (++p >= N) p = 0; }
  return o;
}
/** 带限锯齿/方波合奏 */
function ensemble(f, sec, voices, cents, vib, seed, square = false) {
  const rng = mulberry(seed), o = buf(sec);
  for (let v = 0; v < voices; v++) {
    const det = 2 ** (((voices > 1 ? (v / (voices - 1)) * 2 - 1 : 0) * cents + (rng() - 0.5) * cents * 0.25) / 1200), vr = 4.6 + rng() * 1.1, vp = rng() * TAU; let ph = rng(), prev = 0;
    for (let i = 0; i < o.length; i++) {
      const t = i / SR, dt = (f * det * (1 + vib * Math.min(1, t * 2.2) * Math.sin(TAU * vr * t + vp))) / SR; ph += dt; if (ph >= 1) ph -= 1; let s = 2 * ph - 1;
      const bl = (p) => (p < dt ? ((p /= dt), p + p - p * p - 1) : p > 1 - dt ? ((p = (p - 1) / dt), p * p + p + p + 1) : 0);
      s -= bl(ph); if (square) { const q = (ph + 0.5) % 1; s -= 2 * q - 1 - bl(q); s *= 0.7; }
      prev = s; o[i] += s / voices;
    }
  }
  return o;
}

// ---------- 乐器单音 ----------
/** 每件乐器：采样音高表、渲染函数。play 时取最近的采样变调。 */
export const INST = {
  box: { notes: range(66, 92, 4), sr: SR, render(m) { const f = mtof(m), o = buf(2.6), T = clamp(2.6 * (523 / f) ** 0.45, 0.7, 2.6); modes(o, 0, [[f, 1, T], [f * 1.0009, 0.35, T * 0.9], [f * 2.002, 0.16, T * 0.45], [f * 3.01, 0.06, T * 0.25], [f * 6.27, 0.13, 0.16], [f * 9.4, 0.03, 0.06]]); const r = mulberry(m); hiss(o, 0, 0.012, ad(0.0008, 0.008), 0.16, r, [['bp', 3600, 1]]); return fadeOut(norm(o, 0.8), 0.25); } },
  glock: { notes: range(73, 97, 4), sr: SR, render(m) { const f = mtof(m), o = buf(1.9), T = clamp(1.9 * (1046 / f) ** 0.4, 0.6, 1.9); modes(o, 0, [[f, 1, T], [f * 2.756, 0.26, T * 0.32], [f * 5.404, 0.13, T * 0.14], [f * 8.93, 0.045, 0.06]]); const r = mulberry(m); hiss(o, 0, 0.006, ad(0.0005, 0.004), 0.18, r, [['hp', 4200, 0.8]]); return fadeOut(norm(o, 0.8), 0.2); } },
  pizz: { notes: range(56, 89, 3), sr: SR, render(m) { const f = mtof(m), o = pluck(f, 0.85, SR, { t60: clamp(0.62 * (196 / f) ** 0.35, 0.28, 0.8), damp: 0.44, hard: 0.42, pos: 0.23, seed: m }); filt(o, 'pk', 290, 1.1, SR, 4); filt(o, 'pk', 520, 1.4, SR, 3); filt(o, 'lp', 3600, 0.6); const r = mulberry(m + 5); hiss(o, 0, 0.02, ad(0.001, 0.014), 0.05, r, [['bp', 900, 0.8]]); return fadeOut(norm(o, 0.8), 0.15); } },
  harp: { notes: range(44, 88, 4), sr: LO, render(m) { const f = mtof(m), o = pluck(f, 2.4, LO, { t60: clamp(2.3 * (262 / f) ** 0.4, 0.9, 3), damp: 0.28, hard: 0.3, pos: 0.4, seed: m + 90 }); filt(o, 'lp', 4200, 0.6, LO); filt(o, 'pk', 230, 1, LO, 2); return fadeOut(norm(o, 0.8), 0.4, LO); } },
  bass: { notes: range(28, 55, 4), sr: LO, render(m) { const f = mtof(m), o = pluck(f, 1.5, LO, { t60: 1.25, damp: 0.5, hard: 0.16, pos: 0.3, seed: m + 30 }); filt(o, 'lp', 900, 0.7, LO); const sub = buf(1.5, LO); modes(sub, 0, [[f, 0.5, 0.8], [f * 2, 0.22, 0.45]], LO); norm(o, 0.75); mix(o, sub, 0, 0.7, LO); return fadeOut(norm(o, 0.85), 0.3, LO); } },
  strings: { notes: range(48, 80, 5), sr: LO, render(m) { const f = mtof(m), o = ensemble(f, 3.6, 5, 11, 0.0035, m * 13 + 1); filt(o, 'lp', Math.min(5200, 1500 + f * 2.6), 0.6); filt(o, 'lp', 5200, 0.6); filt(o, 'hp', f * 0.7, 0.7); filt(o, 'pk', 420, 0.9, SR, 2.5); const h = half(o); for (let i = 0; i < h.length; i++) h[i] *= Math.min(1, i / LO / 0.07); return fadeOut(norm(h, 0.7), 0.5, LO); } },
  choir: { notes: range(54, 74, 5), sr: LO, render(m) { const f = mtof(m), o = ensemble(f, 3.8, 6, 15, 0.006, m * 17 + 3), a = Float32Array.from(o), b = Float32Array.from(o), c = Float32Array.from(o); filt(o, 'lp', Math.max(450, f * 1.6), 0.7); filt(a, 'bp', 680, 5); filt(b, 'bp', 1080, 6); filt(c, 'bp', 2700, 6); for (let i = 0; i < o.length; i++) o[i] = o[i] * 0.55 + a[i] * 1.0 + b[i] * 0.6 + c[i] * 0.16; filt(o, 'hp', f * 0.7, 0.7); const h = half(o); for (let i = 0; i < h.length; i++) h[i] *= Math.min(1, i / LO / 0.16); return fadeOut(norm(h, 0.7), 0.6, LO); } },
  horn: { notes: range(50, 80, 4), sr: LO, render(m) { const f = mtof(m), o = ensemble(f, 2.8, 2, 4, 0.0022, m * 11 + 7); filt(o, 'lp', (t) => 260 + f * (1.1 + 3.1 * (1 - Math.exp(-t / 0.05)) * (0.72 + 0.28 * Math.exp(-t / 0.5))), 0.8); filt(o, 'lp', 3000, 0.7); filt(o, 'pk', 480, 1.2, SR, 3); const h = half(o); for (let i = 0; i < h.length; i++) h[i] *= 1 - Math.exp(-i / LO / 0.022); return fadeOut(norm(h, 0.7), 0.4, LO); } },
  clar: { notes: range(56, 84, 4), sr: SR, render(m) { const f = mtof(m), r = mulberry(m + 40), o = ensemble(f, 2.2, 1, 0, 0.0032, m * 5 + 2, true); filt(o, 'lp', Math.min(5000, 700 + f * 2.4), 0.7); filt(o, 'lp', 4200, 0.6); for (let i = 0; i < o.length; i++) { const t = i / SR; o[i] *= 1 - Math.exp(-t / 0.018); } hiss(o, 0, 2.2, (t) => 0.4 + 0.6 * Math.exp(-t / 0.06), 0.035, r, [['bp', f * 2, 0.8]]); return fadeOut(norm(o, 0.7), 0.3); } },
  timp: { notes: [38, 43, 48], sr: LO, render(m) { const f = mtof(m), r = mulberry(m), o = buf(1.7, LO); modes(o, 0, [[f, 1, 1.5], [f * 1.504, 0.6, 1.0], [f * 1.99, 0.4, 0.75], [f * 2.44, 0.24, 0.5], [f * 0.63, 0.3, 0.2]], LO); thump(o, 0, f * 1.5, f, 0.03, 0.18, 0.5, LO); hiss(o, 0, 0.05, ad(0.002, 0.03), 0.4, r, [['lp', 500, 0.7]], LO); return fadeOut(norm(o, 0.85), 0.3, LO); } },
};
function range(a, b, s) { const r = []; for (let i = a; i <= b; i += s) r.push(i); return r; }

function sleigh(seed, len = 0.42, n = 5) {
  const r = mulberry(seed), o = buf(len);
  for (let j = 0; j < n; j++) { const at = j === 0 ? 0 : r() ** 1.6 * 0.07, g = j === 0 ? 1 : 0.35 + r() * 0.5; for (let i = 0; i < 9; i++) modes(o, at + r() * 0.004, [[3300 + 6100 * r() ** 1.1, g * (0.4 + r() * 0.6), 0.07 + r() * 0.24]]); }
  hiss(o, 0, 0.09, ad(0.002, 0.05), 1.1, r, [['hp', 5200, 0.7]]); filt(o, 'hp', 2600, 0.7); return fadeOut(norm(o, 0.8), 0.08);
}
/** 打击乐（无音高） */
export const PERC = {
  jingle: { v: 4, render: (i) => sleigh(100 + i) },
  shake: { v: 2, render: (i) => { const o = buf(0.7); for (let k = 0; k < 6; k++) mix(o, sleigh(140 + i * 9 + k, 0.35, 3), k * 0.075, 0.35 + 0.65 * Math.sin(((k + 1) / 7) * Math.PI)); return norm(o, 0.8); } },
  snare: { v: 3, render: (i) => { const r = mulberry(200 + i), o = buf(0.26); hiss(o, 0, 0.24, ad(0.001, 0.15), 0.8, r, [['bp', 3300, 0.45], ['hp', 900, 0.7]]); modes(o, 0, [[196, 0.45, 0.11], [331, 0.25, 0.07]]); return fadeOut(norm(o, 0.8), 0.05); } },
  brush: { v: 3, render: (i) => { const r = mulberry(220 + i), o = buf(0.24); hiss(o, 0, 0.22, (t) => Math.min(1, t / 0.018) * Math.exp(-t / 0.055), 0.9, r, [['bp', 4200, 0.5], ['lp', 9000, 0.7]]); return fadeOut(norm(o, 0.7), 0.05); } },
  roll: { v: 1, render: () => { const r = mulberry(231), o = buf(1.3); for (let k = 0; k < 30; k++) { const t = k * 0.041; hiss(o, t, 0.09, ad(0.001, 0.05), 0.18 + 0.82 * (k / 30) ** 1.7, r, [['bp', 3000, 0.5]]); modes(o, t, [[196, 0.12 * (k / 30), 0.05]]); } return fadeOut(norm(o, 0.8), 0.08); } },
  kick: { v: 1, render: () => { const o = buf(0.42); thump(o, 0, 128, 52, 0.028, 0.34, 1, SR, 1.4); hiss(o, 0, 0.02, ad(0.001, 0.012), 0.14, mulberry(240), [['lp', 1400, 0.7]]); return fadeOut(norm(o, 0.85), 0.06); } },
  tamb: { v: 2, render: (i) => { const r = mulberry(250 + i), o = buf(0.24); for (let k = 0; k < 14; k++) modes(o, r() * 0.012, [[5200 + r() * 6500, 0.3 + r() * 0.5, 0.05 + r() * 0.12]]); hiss(o, 0, 0.12, ad(0.001, 0.05), 1, r, [['hp', 6000, 0.7]]); return fadeOut(norm(o, 0.7), 0.05); } },
  blockH: { v: 1, render: () => { const o = buf(0.16); modes(o, 0, [[1180, 1, 0.075], [1890, 0.4, 0.04], [2950, 0.18, 0.025]]); return fadeOut(norm(o, 0.8), 0.03); } },
  blockL: { v: 1, render: () => { const o = buf(0.18); modes(o, 0, [[790, 1, 0.09], [1310, 0.38, 0.05], [2080, 0.16, 0.03]]); return fadeOut(norm(o, 0.8), 0.03); } },
  tri: { v: 1, render: () => { const o = buf(1.5); modes(o, 0, [[2480, 0.35, 1.3], [4210, 0.6, 1.2], [5630, 0.5, 1.0], [7340, 0.4, 0.8], [9120, 0.25, 0.5]]); return fadeOut(norm(o, 0.6), 0.3); } },
  crash: { v: 1, render: () => { const r = mulberry(260), o = buf(2.2); hiss(o, 0, 2.2, (t) => Math.min(1, t / 0.003) * (0.55 * Math.exp(-t / 0.16) + 0.45 * Math.exp(-t / 0.62)), 1, r, [['hp', 2400, 0.6], ['pk', 6000, 0.7]]); for (let k = 0; k < 30; k++) modes(o, 0, [[2300 + 7500 * r(), 0.05, 0.4 + r()]]); return fadeOut(norm(o, 0.7), 0.4); } },
  swell: { v: 1, render: () => { const r = mulberry(270), o = buf(1.7); hiss(o, 0, 1.7, (t) => (t / 1.5) ** 2.6 * (t > 1.5 ? Math.exp(-(t - 1.5) / 0.05) : 1), 1, r, [['hp', 2600, 0.6], ['lp', (t) => 3500 + 5200 * (t / 1.5), 0.6]]); return fadeOut(norm(o, 0.7), 0.08); } },
};

// ---------- 音效 ----------
const chord = (o, list, inst = 'glock') => { for (const [at, m, g, len] of list) { const x = INST[inst].render(m), y = INST[inst].sr === LO ? up2(x) : x; if (len) { const n = Math.round(len * SR), k = Math.round(0.08 * SR); for (let i = n; i < y.length; i++) y[i] *= Math.max(0, 1 - (i - n) / k); } mix(o, y, at, g); } return o; };
function up2(x) { const y = new Float32Array(x.length * 2); for (let i = 0; i < x.length; i++) { y[2 * i] = x[i]; y[2 * i + 1] = (x[i] + (x[i + 1] || 0)) / 2; } return y; }
function pat(o, at, r, k = 1) { thump(o, at, 170, 85, 0.02, 0.09, 0.5 * k); hiss(o, at, 0.12, ad(0.003, 0.07), 0.7 * k, r, [['lp', 2100, 0.6], ['hp', 160, 0.7]]); }
function crunch(o, at, dur, r, k = 1, lo = 900, hi = 3600) {
  // 踩雪“咯吱”：粘滑脉冲激励共振，加细碎雪粒
  let t = 0; const f1 = 0.75 + r() * 0.5; while (t < dur) { const u = t / dur, a = Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.7; modes(o, at + t, [[(1250 + 500 * u) * f1, 0.34 * a * k * (0.6 + 0.4 * r()), 0.011], [(2350 + 700 * u) * f1, 0.22 * a * k, 0.007]]); t += (0.0052 - 0.0022 * u) * (0.75 + 0.5 * r()); }
  grit(o, at, dur * 1.15, Math.round(70 * dur / 0.12), lo, hi, 0.3 * k, r, (u) => Math.sin(Math.PI * Math.min(1, u * 1.05)) ** 0.6 + 0.1, SR, 0.007); hiss(o, at, dur * 1.2, bell(dur * 1.2, 1.3), 0.22 * k, r, [['bp', 1900, 0.6]]);
}
const debris = (o, at, dur, n, r, k) => { grit(o, at, dur, n, 1100, 5200, 0.28 * k, r, (u) => (1 - u) ** 1.4, SR, 0.009); hiss(o, at, dur, (t) => (1 - t / dur) ** 2 * Math.min(1, t / 0.03), 0.15 * k, r, [['bp', 3000, 0.6]]); };
function impact(r, mat) {
  const o = buf(mat === 'metal' ? 0.8 : 0.5), k = 0.94 + r() * 0.12;
  if (mat === 'snow') { pat(o, 0, r, 0.8); hiss(o, 0, 0.17, ad(0.002, 0.08), 0.85, r, [['bp', 1700 * k, 0.5]]); crunch(o, 0.004, 0.06, r, 0.8); debris(o, 0.05, 0.22, 26, r, 0.7); } else if (mat === 'stone') { hiss(o, 0, 0.05, ad(0.0008, 0.02), 0.9, r, [['bp', 2100 * k, 0.8]]); pat(o, 0.001, r, 0.8); debris(o, 0.05, 0.36, 46, r, 1.1); } else if (mat === 'wood') { modes(o, 0, [[178 * k, 0.8, 0.13], [402 * k, 0.55, 0.085], [655 * k, 0.32, 0.06], [1130 * k, 0.14, 0.03]]); hiss(o, 0, 0.05, ad(0.001, 0.025), 0.5, r, [['bp', 1500, 0.7]]); pat(o, 0, r, 0.45); debris(o, 0.05, 0.3, 32, r, 0.8); } else if (mat === 'metal') { modes(o, 0, [[742 * k, 0.4, 0.5], [1187 * k, 0.34, 0.42], [1933 * k, 0.26, 0.34], [2741 * k, 0.17, 0.24], [4120 * k, 0.09, 0.14]]); pat(o, 0, r, 0.7); debris(o, 0.05, 0.26, 26, r, 0.6); } else if (mat === 'glass') { modes(o, 0, [[1870 * k, 0.26, 0.17], [2960 * k, 0.24, 0.13], [4480 * k, 0.15, 0.09]]); modes(o, 0, [[150, 0.35, 0.07]]); pat(o, 0, r, 0.6); debris(o, 0.04, 0.3, 40, r, 0.8); } else if (mat === 'foliage') { for (let i = 0; i < 6; i++) hiss(o, i * 0.035 + r() * 0.03, 0.12, bell(0.12, 1.4), 0.5 * (1 - i / 8), r, [['bp', 2600 + r() * 2600, 0.7]]); pat(o, 0, r, 0.35); debris(o, 0.12, 0.34, 40, r, 0.9); } else if (mat === 'ice') { let ph = 0; for (let i = 0; i < 0.09 * SR; i++) { const t = i / SR; ph += (TAU * (750 + 5200 * Math.exp(-t / 0.011))) / SR; o[i] += Math.sin(ph) * Math.exp(-t / 0.02) * 0.3 * Math.min(1, t * 2500); } for (let i = 0; i < 7; i++) modes(o, i * 0.012 * (1 + r()), [[2400 + r() * 4200, 0.35 * (1 - i / 9), 0.03 + r() * 0.03]]); pat(o, 0, r, 0.5); } else { pat(o, 0, r, 1); hiss(o, 0, 0.1, ad(0.004, 0.06), 0.4, r, [['lp', 900, 0.7]]); }
  return fadeOut(norm(o, 0.85), 0.05);
}

/** 音效表：v 变体数，render(i) → 单声道；loop 表示可循环 */
export const SFX = {
  // 界面
  click: { v: 2, render: (i) => { const o = buf(0.12); modes(o, 0, [[880 * (1 + i * 0.03), 0.6, 0.05], [1760, 0.3, 0.035], [2640, 0.12, 0.02]]); hiss(o, 0, 0.012, ad(0.0008, 0.006), 0.25, mulberry(i + 1), [['bp', 2600, 0.8]]); return fadeOut(norm(o, 0.6), 0.02); } },
  hover: { v: 1, render: () => { const o = buf(0.06); modes(o, 0, [[1320, 0.6, 0.03], [2640, 0.15, 0.015]]); return fadeOut(norm(o, 0.35), 0.015); } },
  open: { v: 1, render: () => { const o = buf(0.7); chord(o, [[0, 79, 0.5], [0.075, 84, 0.6]], 'box'); hiss(o, 0, 0.2, bell(0.2), 0.12, mulberry(5), [['bp', (t) => 900 + 5000 * t, 0.7]]); return fadeOut(norm(o, 0.6), 0.3); } },
  close: { v: 1, render: () => { const o = buf(0.6); chord(o, [[0, 84, 0.5], [0.075, 79, 0.5]], 'box'); return fadeOut(norm(o, 0.55), 0.3); } },
  uistart: { v: 1, render: () => { const o = buf(1.7); chord(o, [[0, 79, 0.5], [0.07, 83, 0.5], [0.14, 86, 0.55], [0.21, 91, 0.7]]); mix(o, PERC.shake.render(0), 0.05, 0.4); return fadeOut(norm(o, 0.75), 0.5); } },
  // 武器
  throw: { v: 3, render: (i) => { const r = mulberry(300 + i), o = buf(0.3), k = 0.9 + i * 0.12; hiss(o, 0, 0.26, bell(0.26, 1.7), 1, r, [['bp', (t) => k * (420 + 1500 * Math.sin(Math.min(1, t / 0.2) * Math.PI) ** 1.2), 1.1], ['lp', 4200, 0.7]]); hiss(o, 0.02, 0.1, bell(0.1), 0.2, r, [['bp', 3200, 0.7]]); return fadeOut(norm(o, 0.8), 0.05); } },
  pistol: { v: 4, render: (i) => { const r = mulberry(320 + i), o = buf(0.32), k = 0.96 + r() * 0.08; thump(o, 0, 980 * k, 235 * k, 0.016, 0.085, 1); thump(o, 0.002, 300 * k, 120, 0.03, 0.13, 0.5); hiss(o, 0, 0.03, ad(0.0006, 0.012), 0.55, r, [['bp', 1500, 0.8]]); hiss(o, 0.012, 0.2, ad(0.008, 0.11), 0.2, r, [['bp', 2600, 0.5]]); grit(o, 0.02, 0.14, 16, 1800, 5200, 0.09, r); return fadeOut(norm(o, 0.88), 0.05); } },
  rifle: { v: 5, render: (i) => { const r = mulberry(340 + i), o = buf(0.2), k = 0.95 + r() * 0.1; hiss(o, 0, 0.02, ad(0.0004, 0.006), 0.85, r, [['bp', 2900 * k, 0.7]]); thump(o, 0, 620 * k, 170 * k, 0.012, 0.055, 0.95); thump(o, 0, 190, 90, 0.02, 0.07, 0.4); grit(o, 0.008, 0.1, 26, 2300, 7000, 0.17, r, (u) => (1 - u) ** 1.5, SR, 0.006); hiss(o, 0.006, 0.12, ad(0.004, 0.06), 0.16, r, [['hp', 3000, 0.6]]); return fadeOut(norm(o, 0.85), 0.03); } },
  rocket: { v: 2, render: (i) => { const r = mulberry(360 + i), o = buf(1.25); thump(o, 0, 210, 58, 0.05, 0.4, 0.85, SR, 2.8); thump(o, 0, 420, 130, 0.025, 0.2, 0.5, SR, 1.6); hiss(o, 0, 0.5, ad(0.002, 0.24), 1, r, [['lp', (t) => 260 + 2400 * Math.exp(-t / 0.07), 0.8]]); hiss(o, 0.03, 1.1, (t) => Math.min(1, t / 0.12) * Math.exp(-t / 0.3), 0.55, r, [['bp', (t) => 520 + 1700 * Math.min(1, t / 0.6), 0.9]]); return fadeOut(norm(drive(o, 1.25), 0.92), 0.2); } },
  rocketfly: { v: 1, loop: true, render: () => { const r = mulberry(370), o = buf(1.6); hiss(o, 0, 1.6, () => 1, 0.8, r, [['bp', 760, 1.6]]); hiss(o, 0, 1.6, (t) => 0.75 + 0.25 * Math.sin(TAU * 13.75 * t), 0.5, r, [['bp', 1900, 1.4]]); hiss(o, 0, 1.6, () => 1, 0.6, r, [['lp', 210, 0.9]]); return loopify(norm(o, 0.7), 0.3); } },
  flyby: { v: 3, render: (i) => { const r = mulberry(380 + i), o = buf(0.24); hiss(o, 0, 0.23, (t) => Math.exp(-(((t - 0.075) / 0.04) ** 2)), 1, r, [['bp', (t) => 3600 - 9000 * t, 2.2]]); return fadeOut(norm(o, 0.75), 0.04); } },
  dry: { v: 1, render: () => { const o = buf(0.2), r = mulberry(390); for (const [t, g] of [[0, 1], [0.062, 0.6]]) { modes(o, t, [[1650, 0.5 * g, 0.03], [2540, 0.3 * g, 0.02], [610, 0.4 * g, 0.03]]); hiss(o, t, 0.01, ad(0.0005, 0.005), 0.4 * g, r, [['hp', 2500, 0.7]]); } return fadeOut(norm(o, 0.7), 0.03); } },
  switch: { v: 2, render: (i) => { const o = buf(0.24), r = mulberry(395 + i); hiss(o, 0, 0.12, bell(0.12), 0.35, r, [['bp', 1800, 0.7]]); modes(o, 0.085, [[1250 + i * 120, 0.6, 0.035], [2310, 0.3, 0.02], [430, 0.5, 0.04]]); return fadeOut(norm(o, 0.65), 0.03); } },
  reload: { v: 2, render: (i) => { const o = buf(0.62), r = mulberry(400 + i); crunch(o, 0.0, 0.13, r, 0.8); crunch(o, 0.24, 0.11, r, 0.9, 1100, 4200); pat(o, 0.4, r, 0.7); return fadeOut(norm(o, 0.75), 0.06); } },
  reloadEnd: { v: 1, render: () => { const o = buf(0.42), r = mulberry(410); modes(o, 0, [[980, 0.5, 0.035], [1710, 0.35, 0.025], [360, 0.5, 0.04]]); modes(o, 0.07, [[1340, 0.7, 0.045], [2260, 0.4, 0.03], [420, 0.4, 0.04]]); hiss(o, 0.07, 0.012, ad(0.0005, 0.006), 0.35, r, [['hp', 2500, 0.7]]); modes(o, 0.075, [[2637, 0.16, 0.28]]); return fadeOut(norm(o, 0.75), 0.06); } },
  charged: { v: 1, render: () => { const o = buf(0.3); modes(o, 0, [[1568, 0.5, 0.2], [3136, 0.16, 0.1]]); return fadeOut(norm(o, 0.5), 0.06); } },
  // 命中
  hitSnow: { v: 4, render: (i) => impact(mulberry(420 + i), 'snow') }, hitStone: { v: 3, render: (i) => impact(mulberry(430 + i), 'stone') }, hitWood: { v: 3, render: (i) => impact(mulberry(440 + i), 'wood') }, hitMetal: { v: 2, render: (i) => impact(mulberry(450 + i), 'metal') },
  hitGlass: { v: 2, render: (i) => impact(mulberry(455 + i), 'glass') }, hitFoliage: { v: 3, render: (i) => impact(mulberry(460 + i), 'foliage') }, hitIce: { v: 2, render: (i) => impact(mulberry(465 + i), 'ice') }, hitCloth: { v: 1, render: (i) => impact(mulberry(470 + i), 'cloth') },
  hitBody: { v: 4, render: (i) => { const r = mulberry(480 + i), o = buf(0.36), k = 0.93 + r() * 0.14; thump(o, 0, 230 * k, 88 * k, 0.022, 0.13, 1, SR, 1.3); hiss(o, 0, 0.14, ad(0.0012, 0.06), 1.3, r, [['bp', 1250 * k, 0.5]]); crunch(o, 0.004, 0.07, r, 0.9); debris(o, 0.06, 0.2, 24, r, 0.7); return fadeOut(norm(o, 0.88), 0.05); } },
  explode: { v: 2, render: (i) => { const r = mulberry(500 + i), o = buf(2.5); thump(o, 0, 170, 46, 0.07, 0.85, 0.78, SR, 3.2); thump(o, 0, 390, 98, 0.04, 0.34, 0.8, SR, 2.2); hiss(o, 0, 1.2, (t) => Math.min(1, t / 0.002) * (0.8 * Math.exp(-t / 0.055) + 0.45 * Math.exp(-t / 0.28)), 1.15, r, [['lp', (t) => 230 + 5200 * Math.exp(-t / 0.13), 0.7]]);
    // 雪崩般的沙沙尾音
    hiss(o, 0.12, 2.3, (t) => Math.min(1, t / 0.16) * Math.exp(-t / 0.5) * (0.72 + 0.28 * Math.sin(t * 31 + i) * Math.sin(t * 17)), 0.42, r, [['bp', (t) => 2100 - 500 * t, 0.45]]); grit(o, 0.2, 1.7, 420, 900, 5200, 0.13, r, (u) => (1 - u) ** 1.6, SR, 0.012); for (let j = 0; j < 9; j++) pat(o, 0.35 + r() * 1.1, r, 0.16 * (1 - j / 12)); return fadeOut(norm(drive(o, 1.5), 0.95), 0.5); } },
  hitmark: { v: 2, render: (i) => { const o = buf(0.1); modes(o, 0, [[2093 * (1 + i * 0.02), 0.6, 0.045], [3136, 0.35, 0.035]]); hiss(o, 0, 0.012, ad(0.0005, 0.006), 0.35, mulberry(510 + i), [['bp', 4200, 0.8]]); return fadeOut(norm(o, 0.7), 0.02); } },
  headmark: { v: 1, render: () => { const o = buf(0.5); modes(o, 0, [[2637, 0.6, 0.22], [3951, 0.35, 0.16], [7270, 0.12, 0.05]]); modes(o, 0.055, [[3520, 0.6, 0.32], [5274, 0.25, 0.2]]); return fadeOut(norm(o, 0.75), 0.12); } },
  komark: { v: 1, render: () => { const o = buf(1.1), r = mulberry(520); pat(o, 0, r, 0.8); hiss(o, 0, 0.3, ad(0.006, 0.2), 0.4, r, [['bp', 1300, 0.5]]); chord(o, [[0.03, 84, 0.42], [0.1, 88, 0.42], [0.17, 91, 0.6]]); return fadeOut(norm(o, 0.82), 0.3); } },
  poof: { v: 2, render: (i) => { const r = mulberry(530 + i), o = buf(0.8); thump(o, 0, 150, 62, 0.04, 0.2, 0.9); hiss(o, 0, 0.6, (t) => Math.min(1, t / 0.012) * Math.exp(-t / 0.13), 1, r, [['lp', (t) => 700 + 2600 * Math.exp(-t / 0.12), 0.6], ['hp', 150, 0.7]]); debris(o, 0.12, 0.5, 60, r, 0.9); return fadeOut(norm(o, 0.85), 0.12); } },
  hurt: { v: 3, render: (i) => { const r = mulberry(540 + i), o = buf(0.4); thump(o, 0, 165 + i * 14, 58, 0.035, 0.26, 1, SR, 1.8); hiss(o, 0, 0.16, ad(0.002, 0.09), 0.7, r, [['lp', 620, 0.8]]); crunch(o, 0.01, 0.05, r, 0.28); return fadeOut(norm(o, 0.9), 0.06); } },
  downed: { v: 1, render: () => { const o = buf(2.0); chord(o, [[0, 67, 0.5, 0.26], [0.26, 63, 0.5, 0.26], [0.52, 60, 0.55, 0.9]], 'horn'); chord(o, [[0, 79, 0.25], [0.26, 75, 0.25], [0.52, 72, 0.3]], 'box'); return fadeOut(norm(o, 0.72), 0.5); } },
  heart: { v: 1, render: () => { const o = buf(0.55); thump(o, 0, 78, 46, 0.03, 0.17, 1, SR, 2); thump(o, 0.2, 70, 42, 0.03, 0.2, 0.75, SR, 2); return fadeOut(norm(o, 0.85), 0.08); } },
  shiver: { v: 2, render: (i) => { const r = mulberry(560 + i), o = buf(0.62); let t = 0; while (t < 0.5) { modes(o, t, [[1450 + r() * 300, 0.5 * bell(0.55, 0.8)(t + 0.02), 0.012], [2900, 0.2, 0.007]]); t += 0.052 + r() * 0.018; } hiss(o, 0, 0.6, (u) => bell(0.6, 1)(u) * (0.55 + 0.45 * Math.sin(TAU * 13 * u)), 0.12, r, [['bp', 1100, 0.9]]); return fadeOut(norm(o, 0.6), 0.08); } },
  shieldBreak: { v: 1, render: () => { const r = mulberry(570), o = buf(1.1); hiss(o, 0, 0.16, ad(0.0008, 0.06), 0.8, r, [['hp', 2600, 0.6]]); for (let i = 0; i < 26; i++) modes(o, r() ** 2 * 0.34, [[1900 + 5600 * r(), 0.22 * (0.4 + r()), 0.07 + r() * 0.28]]); thump(o, 0, 260, 110, 0.02, 0.12, 0.6); return fadeOut(norm(o, 0.85), 0.25); } },
  blocked: { v: 2, render: (i) => { const o = buf(0.36); modes(o, 0, [[1318 + i * 60, 0.5, 0.2], [2637, 0.3, 0.14], [3951, 0.16, 0.08]]); hiss(o, 0, 0.04, ad(0.001, 0.02), 0.4, mulberry(580 + i), [['bp', 1800, 0.7]]); return fadeOut(norm(o, 0.65), 0.08); } },
  propBreak: { v: 2, render: (i) => { const r = mulberry(590 + i), o = buf(1.4); thump(o, 0, 120, 48, 0.05, 0.4, 0.9, SR, 1.7); for (let j = 0; j < 11; j++) pat(o, r() ** 1.5 * 0.6, r, 0.75 * (1 - j / 16)); hiss(o, 0, 1.2, (t) => Math.min(1, t / 0.01) * Math.exp(-t / 0.27), 0.55, r, [['bp', 1500, 0.4]]); for (let j = 0; j < 4; j++) crunch(o, 0.03 + r() * 0.4, 0.09, r, 0.5); debris(o, 0.2, 1, 170, r, 1.1); return fadeOut(norm(o, 0.9), 0.3); } },
  // 脚步与身体
  stepSnow: { v: 6, render: (i) => { const r = mulberry(600 + i), o = buf(0.26); crunch(o, 0.004, 0.1 + r() * 0.035, r, 1); thump(o, 0, 120, 72, 0.02, 0.06, 0.3); return fadeOut(norm(o, 0.8), 0.04); } },
  stepStone: { v: 4, render: (i) => { const r = mulberry(620 + i), o = buf(0.16), k = 0.9 + r() * 0.2; hiss(o, 0, 0.03, ad(0.0008, 0.012), 0.8, r, [['bp', 1250 * k, 0.9]]); thump(o, 0, 210 * k, 105, 0.012, 0.05, 0.7); grit(o, 0.012, 0.07, 9, 2200, 5200, 0.12, r); return fadeOut(norm(o, 0.75), 0.03); } },
  stepWood: { v: 4, render: (i) => { const r = mulberry(640 + i), o = buf(0.2), k = 0.9 + r() * 0.2; modes(o, 0, [[134 * k, 0.8, 0.09], [262 * k, 0.6, 0.07], [421 * k, 0.32, 0.05], [790 * k, 0.12, 0.025]]); hiss(o, 0, 0.02, ad(0.001, 0.009), 0.3, r, [['bp', 1700, 0.8]]); return fadeOut(norm(o, 0.75), 0.03); } },
  stepIce: { v: 3, render: (i) => { const r = mulberry(660 + i), o = buf(0.24); modes(o, 0, [[2300 + r() * 500, 0.35, 0.03], [3700, 0.2, 0.02]]); hiss(o, 0.005, 0.18, bell(0.18, 1.5), 0.5, r, [['bp', (t) => 3400 + 4000 * t, 1.6]]); thump(o, 0, 170, 100, 0.01, 0.04, 0.4); return fadeOut(norm(o, 0.65), 0.04); } },
  jump: { v: 2, render: (i) => { const r = mulberry(670 + i), o = buf(0.26); crunch(o, 0, 0.06, r, 0.8); hiss(o, 0.03, 0.18, bell(0.18), 0.35, r, [['bp', (t) => 700 + 3400 * t, 1]]); return fadeOut(norm(o, 0.7), 0.05); } },
  land: { v: 2, render: (i) => { const r = mulberry(675 + i), o = buf(0.34); thump(o, 0, 140, 66, 0.025, 0.13, 0.9); crunch(o, 0.003, 0.12, r, 1); return fadeOut(norm(o, 0.85), 0.05); } },
  // 收集与升级
  scoop: { v: 1, loop: true, render: () => { const r = mulberry(680), P = 0.34, o = buf(P * 4 + 0.1); for (let j = 0; j < 5; j++) { const k = 0.85 + r() * 0.3; hiss(o, j * P, 0.27, (t) => bell(0.27, 1.2)(t), 0.75 * k, r, [['bp', (t) => k * (1000 + 5200 * t), 0.8]]); crunch(o, j * P + 0.03, 0.13, r, 0.55 * k); pat(o, j * P + 0.25, r, 0.3); } return loopify(norm(o, 0.75), 0.1); } },
  tick: { v: 1, render: () => { const o = buf(0.22); modes(o, 0, [[1046.5, 0.6, 0.12], [2093, 0.2, 0.06]]); return fadeOut(norm(o, 0.5), 0.05); } },
  ready: { v: 1, render: () => { const o = buf(1.2); chord(o, [[0, 84, 0.4], [0.09, 91, 0.6]]); return fadeOut(norm(o, 0.6), 0.4); } },
  upStart: { v: 1, render: () => { const r = mulberry(690), o = buf(1.15), sc = [72, 74, 76, 79, 81, 84, 86, 88, 91, 93, 96]; sc.forEach((m, j) => { const x = INST.box.render(m); mix(o, fadeOut(x.slice(0, Math.round(0.5 * SR)), 0.3), j * 0.075, 0.16 + 0.03 * j); }); hiss(o, 0, 0.92, (t) => (t / 0.9) ** 1.7 * (t > 0.86 ? Math.max(0, 1 - (t - 0.86) / 0.06) : 1), 0.24, r, [['bp', (t) => 500 + 5200 * (t / 0.9) ** 2, 1.1]]); return fadeOut(norm(o, 0.7), 0.15); } },
  upCancel: { v: 1, render: () => { const o = buf(0.8); chord(o, [[0, 79, 0.4], [0.08, 75, 0.4], [0.16, 70, 0.45]], 'box'); return fadeOut(norm(o, 0.6), 0.35); } },
  up1: { v: 1, render: () => upgrade(1) }, up2: { v: 1, render: () => upgrade(2) }, up3: { v: 1, render: () => upgrade(3) },
  need: { v: 1, render: () => { const o = buf(0.3); modes(o, 0, [[311, 0.7, 0.09], [622, 0.25, 0.05]]); modes(o, 0.09, [[262, 0.7, 0.12], [524, 0.25, 0.06]]); return fadeOut(norm(o, 0.55), 0.06); } },
  // 道具
  cocoa: { v: 1, render: () => { const o = buf(1.3); chord(o, [[0, 72, 0.5], [0.08, 76, 0.5], [0.16, 79, 0.6]], 'box'); for (let k = 0; k < 3; k++) { let ph = 0; const s = Math.round((0.02 + k * 0.075) * SR); for (let i = 0; i < 0.06 * SR; i++) { const t = i / SR; ph += (TAU * (300 + k * 90 + 3400 * t)) / SR; o[s + i] += Math.sin(ph) * Math.sin((Math.PI * t) / 0.06) * 0.2; } } return fadeOut(norm(o, 0.7), 0.4); } },
  // 圣诞特供：挥刀、砍中、坏笑、变身、冻结、天使、星炮、烟花、掉心、能力
  xswing: { v: 2, render: (i) => { const o = buf(0.42); hiss(o, 0, 0.36, bell(0.36, 2.2), 1, mulberry(610 + i), [['bp', (t) => 500 + 3600 * Math.exp(-(((t - 0.17) / 0.09) ** 2)), 1.1]]); modes(o, 0.13, [[3150, 0.05, 0.12], [4720, 0.03, 0.09]]); return fadeOut(norm(o, 0.7), 0.08); } },
  xcut: { v: 2, render: (i) => { const r = mulberry(620 + i), o = buf(0.5); thump(o, 0, 210, 74, 0.02, 0.12, 0.9, SR, 1.6); hiss(o, 0, 0.1, ad(0.0008, 0.035), 1, r, [['bp', 2900, 0.7]]); modes(o, 0, [[2210, 0.25, 0.16], [3370, 0.18, 0.12], [5120, 0.1, 0.08]]); crunch(o, 0.005, 0.09, r, 0.8); return fadeOut(norm(o, 0.85), 0.08); } },
  xlaugh: { v: 3, render: (i) => {
    // “嘿嘿嘿”：锯齿声源过两个共振峰，逐声下滑
    const r = mulberry(630 + i), n = [4, 5, 3][i], o = buf(0.16 * n + 0.25), src = new Float32Array(o.length), f0 = [310, 350, 270][i]; let ph = 0;
    for (let k = 0; k < src.length; k++) { const t = k / SR, u = t / 0.15, j = Math.floor(u), q = (u - j) * 0.15; if (j >= n) break; ph += (f0 * (1 - j * 0.07) * (1 + 0.25 * Math.exp(-q / 0.03))) / SR; src[k] = (2 * (ph % 1) - 1 + (r() - 0.5) * 0.5) * Math.min(1, q / 0.008) * Math.exp(-q / 0.05) * (1 - j * 0.1); }
    mix(o, filt(src.slice(), 'bp', 620, 4), 0, 1.2); mix(o, filt(src.slice(), 'bp', 1850, 6), 0, 1); mix(o, filt(src, 'bp', 3100, 5), 0, 0.4); return fadeOut(norm(o, 0.75), 0.08); } },
  xturn: { v: 1, render: () => { const o = buf(2.3), r = mulberry(640); let a = 0, b = 0; for (let k = 0; k < o.length; k++) { const t = k / SR, u = Math.min(1, t / 2), f = 110 * 2 ** (u * 2.2) * (1 + 0.03 * Math.sin(t * (30 + 40 * u))); a += f / SR; b += (f * 1.414) / SR; o[k] = (Math.sin(TAU_ * a) + 0.6 * Math.sin(TAU_ * b)) * 0.3 * u * (1 - Math.max(0, (t - 2) / 0.3)); } hiss(o, 0, 2.2, (t) => (t / 2.2) ** 2, 0.5, r, [['bp', (t) => 400 + 1500 * t, 1.2]]); chord(o, [[0, 63, 0.4], [0.06, 69, 0.4]], 'box'); return fadeOut(norm(o, 0.75), 0.25); } },
  xfreeze: { v: 2, render: (i) => { const r = mulberry(650 + i), o = buf(0.9); for (let k = 0; k < 18; k++) modes(o, r() ** 1.6 * 0.22, [[2300 + 5200 * r(), 0.2 * (0.4 + r()), 0.12 + 0.3 * r()]]); hiss(o, 0, 0.25, ad(0.002, 0.08), 0.5, r, [['hp', 3600, 0.7]]); return fadeOut(norm(o, 0.7), 0.3); } },
  xangel: { v: 1, render: () => { const o = buf(2.6); chord(o, [[0, 67, 0.4], [0.07, 71, 0.4], [0.14, 74, 0.42], [0.21, 79, 0.46], [0.28, 83, 0.5], [0.35, 86, 0.55], [0.42, 91, 0.6]], 'harp'); chord(o, [[0.42, 91, 0.35], [0.5, 95, 0.3]]); return fadeOut(norm(o, 0.75), 0.8); } },
  xstar: { v: 3, render: (i) => { const r = mulberry(660 + i), o = buf(0.42); thump(o, 0, 320, 96, 0.018, 0.09, 0.8, SR, 1.8); hiss(o, 0, 0.12, ad(0.0008, 0.04), 0.8, r, [['bp', 1700, 0.6]]); modes(o, 0.004, [[1568 * (1 + i * 0.02), 0.22, 0.16], [3136, 0.12, 0.1], [4704, 0.05, 0.07]]); return fadeOut(norm(o, 0.75), 0.1); } },
  xspark: { v: 3, render: (i) => { const r = mulberry(670 + i), o = buf(0.45); hiss(o, 0, 0.12, ad(0.001, 0.05), 0.8, r, [['bp', 1500, 0.5]]); for (let k = 0; k < 6; k++) modes(o, r() * 0.08, [[1800 + 3800 * r(), 0.22, 0.1 + 0.12 * r()]]); return fadeOut(norm(o, 0.7), 0.12); } },
  xfirework: { v: 2, render: (i) => { const r = mulberry(680 + i), o = buf(1.5); thump(o, 0, 190, 60, 0.03, 0.25, 0.9, SR, 2); hiss(o, 0, 0.5, ad(0.001, 0.12), 0.9, r, [['lp', (t) => 600 + 4500 * Math.exp(-t / 0.08), 0.7]]); grit(o, 0.16, 1.1, 90, 1800, 6500, 0.4, r, (u) => (1 - u) ** 1.2, SR, 0.006); return fadeOut(norm(o, 0.85), 0.3); } },
  xheart: { v: 1, render: () => { const o = buf(1.1); thump(o, 0, 150, 58, 0.03, 0.2, 0.9); chord(o, [[0, 75, 0.5], [0.09, 69, 0.55]], 'box'); for (let k = 0; k < 7; k++) modes(o, 0.02 + k * 0.012, [[2400 + 420 * ((k * 5) % 7), 0.16, 0.14]]); return fadeOut(norm(o, 0.8), 0.3); } },
  perkopen: { v: 1, render: () => { const o = buf(1.1); chord(o, [[0, 79, 0.4], [0.05, 82, 0.4], [0.1, 86, 0.5]], 'harp'); mix(o, PERC.shake.render(0), 0.02, 0.3); return fadeOut(norm(o, 0.65), 0.4); } },
  xperk: { v: 1, render: () => { const o = buf(1.3); chord(o, [[0, 74, 0.45], [0.06, 79, 0.45], [0.12, 86, 0.6]]); modes(o, 0.12, [[2960, 0.12, 0.6]]); return fadeOut(norm(o, 0.72), 0.45); } },
  // 成就解锁；三种表情各一声：眨眼“叮”、星星眼一串上行、鬼脸噗噗声
  unlock: { v: 1, render: () => { const o = buf(2); chord(o, [[0, 74, 0.45], [0.09, 78, 0.45], [0.18, 81, 0.5], [0.27, 86, 0.7], [0.27, 90, 0.4]]); mix(o, PERC.shake.render(0), 0.27, 0.35); return fadeOut(norm(o, 0.75), 0.6); } },
  moodwink: { v: 1, render: () => { const o = buf(0.8); chord(o, [[0, 88, 0.4], [0.07, 93, 0.6]], 'box'); return fadeOut(norm(o, 0.6), 0.3); } },
  moodstars: { v: 1, render: () => { const o = buf(1.1); chord(o, [[0, 81, 0.4], [0.05, 85, 0.4], [0.1, 88, 0.45], [0.15, 93, 0.5], [0.2, 97, 0.55]], 'box'); return fadeOut(norm(o, 0.6), 0.4); } },
  moodtongue: { v: 1, render: () => { const o = buf(0.5); let ph = 0; for (let i = 0; i < o.length; i++) { const t = i / SR, f = 150 - 90 * t; ph += f / SR; const flap = 0.55 + 0.45 * Math.sin(2 * Math.PI * 27 * t); o[i] = (2 * (ph % 1) - 1 + 0.5 * Math.sin(4 * Math.PI * ph)) * flap * Math.min(1, t / 0.02) * Math.exp(-t * 5); } return fadeOut(norm(o, 0.5), 0.15); } },
  gift: { v: 1, render: () => { const o = buf(1.4); chord(o, [[0, 79, 0.45], [0.06, 83, 0.45], [0.12, 86, 0.5], [0.18, 91, 0.65]]); mix(o, sleigh(705), 0.02, 0.35); return fadeOut(norm(o, 0.72), 0.5); } },
  bag: { v: 1, render: () => { const o = buf(0.9), r = mulberry(710); crunch(o, 0, 0.1, r, 0.9); chord(o, [[0.05, 84, 0.45]], 'box'); return fadeOut(norm(o, 0.7), 0.3); } },
  speed: { v: 1, render: () => { const o = buf(1.3), r = mulberry(715); hiss(o, 0, 0.5, bell(0.5, 1.6), 0.5, r, [['bp', (t) => 500 + 7000 * t, 1.3]]); mix(o, PERC.shake.render(1), 0.05, 0.5); chord(o, [[0.05, 84, 0.35], [0.12, 88, 0.35], [0.19, 93, 0.5]]); return fadeOut(norm(o, 0.72), 0.4); } },
  shield: { v: 1, render: () => { const o = buf(1.6); chord(o, [[0, 74, 0.35], [0.03, 78, 0.35], [0.06, 81, 0.35], [0.12, 86, 0.45]], 'box'); modes(o, 0.05, [[2960, 0.12, 1.1], [3951, 0.1, 0.9], [5274, 0.06, 0.7]]); return fadeOut(norm(o, 0.7), 0.5); } },
  spawn: { v: 1, render: () => { const o = buf(1.4), r = mulberry(720); hiss(o, 0, 0.8, bell(0.8, 1.4), 0.4, r, [['bp', (t) => 3800 - 3400 * t, 1.1]]); [96, 91, 88, 84, 79].forEach((m, j) => mix(o, INST.box.render(m), j * 0.07, 0.24)); return fadeOut(norm(o, 0.65), 0.4); } },
  // 赛况
  count: { v: 1, render: () => { const o = buf(1.1); chord(o, [[0, 79, 0.8]]); chord(o, [[0, 67, 0.4]], 'box'); modes(o, 0, [[1180, 0.25, 0.05]]); return fadeOut(norm(o, 0.75), 0.4); } },
  go: { v: 1, render: () => { const o = buf(2.2); chord(o, [[0, 91, 0.6], [0, 86, 0.4], [0, 83, 0.4]]); chord(o, [[0, 67, 0.4, 0.7], [0, 71, 0.35, 0.7], [0, 74, 0.35, 0.7]], 'horn'); mix(o, PERC.shake.render(0), 0, 0.55); mix(o, PERC.crash.render(), 0, 0.22); thump(o, 0, 110, 50, 0.04, 0.35, 0.5); return fadeOut(norm(o, 0.85), 0.7); } },
  toll: { v: 1, render: () => { const o = buf(5), f = 233; modes(o, 0, [[f * 0.5, 0.55, 5], [f, 0.7, 3.6], [f * 1.003, 0.3, 3.4], [f * 1.19, 0.6, 2.8], [f * 1.5, 0.3, 2.1], [f * 2, 0.9, 2.3], [f * 2.006, 0.35, 2.1], [f * 2.52, 0.25, 1.2], [f * 3.01, 0.32, 1.1], [f * 4.02, 0.22, 0.7], [f * 5.4, 0.12, 0.35]]); hiss(o, 0, 0.03, ad(0.001, 0.015), 0.35, mulberry(730), [['bp', 1300, 0.8]]); return fadeOut(norm(o, 0.85), 1.2); } },
  clock: { v: 2, render: (i) => { const o = buf(0.16); modes(o, 0, [[i ? 1568 : 1175, 0.8, 0.07], [i ? 2489 : 1865, 0.3, 0.04]]); return fadeOut(norm(o, 0.65), 0.03); } },
  leadUp: { v: 1, render: () => { const o = buf(1.3); chord(o, [[0, 79, 0.45], [0.1, 84, 0.45], [0.2, 88, 0.6]]); return fadeOut(norm(o, 0.65), 0.4); } },
  leadDown: { v: 1, render: () => { const o = buf(1.1); chord(o, [[0, 76, 0.5], [0.13, 71, 0.55]], 'box'); return fadeOut(norm(o, 0.6), 0.4); } },
  streak: { v: 1, render: () => { const o = buf(1.3); chord(o, [[0, 79, 0.4], [0.055, 84, 0.4], [0.11, 88, 0.45], [0.165, 91, 0.6]]); mix(o, sleigh(740), 0.15, 0.4); return fadeOut(norm(o, 0.75), 0.4); } },
  win: { v: 1, render: () => { const o = buf(3.4); chord(o, [[0, 67, 0.4, 0.14], [0.16, 67, 0.4, 0.14], [0.32, 72, 0.45, 0.28], [0.32, 64, 0.35, 0.28], [0.64, 76, 0.5, 1.6], [0.64, 72, 0.4, 1.6], [0.64, 67, 0.4, 1.6], [0.64, 60, 0.4, 1.6]], 'horn'); chord(o, [[0.64, 84, 0.3], [0.72, 88, 0.3], [0.8, 91, 0.35], [0.88, 96, 0.4]]); mix(o, up2(INST.timp.render(48)), 0.32, 0.4); mix(o, up2(INST.timp.render(48)), 0.64, 0.6); mix(o, PERC.crash.render(), 0.64, 0.3); mix(o, PERC.shake.render(1), 0.7, 0.35); return fadeOut(norm(o, 0.85), 0.8); } },
  lose: { v: 1, render: () => { const o = buf(3.0); chord(o, [[0, 72, 0.4, 0.4], [0.42, 71, 0.4, 0.4], [0.84, 67, 0.45, 1.3], [0.84, 64, 0.35, 1.3], [0.84, 60, 0.35, 1.3]], 'horn'); chord(o, [[0, 84, 0.25], [0.42, 83, 0.25], [0.84, 79, 0.3], [0.96, 76, 0.25], [1.08, 72, 0.25]], 'box'); return fadeOut(norm(o, 0.75), 0.8); } },
  // 环境循环
  fire: { v: 1, loop: true, render: () => { const r = mulberry(800), o = buf(5.4); hiss(o, 0, 5.4, (t) => 0.8 + 0.2 * Math.sin(t * 3.1), 0.12, r, [['lp', 420, 0.7]]); hiss(o, 0, 5.4, () => 1, 0.035, r, [['bp', 2400, 0.5]]); for (let i = 0; i < 74; i++) { const t = r() * 5.2, g = r() ** 2.4; modes(o, t, [[900 + 3600 * r(), 0.5 * g + 0.05, 0.004 + 0.012 * r()]]); if (g > 0.3) hiss(o, t, 0.03, ad(0.0005, 0.012), 0.5 * g, r, [['bp', 1500 + 2500 * r(), 0.9]]); } return loopify(norm(o, 0.7), 0.4); } },
  wind: { v: 2, loop: true, render: (i) => { const r = mulberry(820 + i * 31), n = Math.ceil(11 * LO), x = new Float32Array(n); for (let k = 0; k < n; k++) x[k] = r() * 2 - 1; const y = Float32Array.from(x), T = 9.5; filt(x, 'bp', (t) => 330 + 150 * Math.sin((TAU * t) / T * 2 + i) + 70 * Math.sin((TAU * t) / T * 5 + i * 2), 1.4, LO); filt(y, 'bp', (t) => 780 + 260 * Math.sin((TAU * t) / T * 3 + 1 + i), 3.2, LO); for (let k = 0; k < n; k++) { const t = k / LO; x[k] = x[k] * (0.7 + 0.3 * Math.sin((TAU * t) / T * 2 + 0.7 + i)) + y[k] * 0.32 * (0.5 + 0.5 * Math.sin((TAU * t) / T * 3 + 2 * i)) ** 2; } filt(x, 'hp', 110, 0.7, LO); return loopify(norm(x, 0.6), 1.5, LO); }, sr: LO },
};
function upgrade(T) {
  const o = buf(1.3 + T * 0.45), base = [0, 4, 7, 12, 16, 19, 24], n = 3 + T, step = 0.075 - T * 0.006;
  for (let j = 0; j < n; j++) chord(o, [[j * step, 79 + base[j] - (T > 2 ? 0 : 0), 0.3 + 0.05 * j]]);
  const e = n * step; chord(o, [[e, 91, 0.4], [e, 86, 0.3], [e, 83, 0.3]]); mix(o, sleigh(700 + T), e, 0.3 + 0.1 * T);
  if (T > 1) chord(o, [[e * 0.5, 67, 0.3, 0.5 + T * 0.12], [e * 0.5, 71, 0.28, 0.5 + T * 0.12], [e * 0.5, 74, 0.28, 0.5 + T * 0.12]], 'horn');
  if (T > 2) { chord(o, [[0, 55, 0.35, 0.2], [e * 0.5, 62, 0.3, 0.9]], 'horn'); mix(o, PERC.shake.render(1), e, 0.5); mix(o, PERC.crash.render(), e * 0.5, 0.25); mix(o, up2(INST.timp.render(43)), e * 0.5, 0.55); chord(o, [[e + 0.08, 95, 0.25], [e + 0.16, 98, 0.25], [e + 0.24, 103, 0.3]]); } else thump(o, e, 150, 70, 0.03, 0.16, 0.35);
  return fadeOut(norm(o, 0.82), 0.5);
}

/** 程序化混响脉冲（立体声）：早期反射 + 高频更快衰减的扩散尾 */
export function impulse(sec, bright, seed) {
  const out = [];
  for (let c = 0; c < 2; c++) {
    const r = mulberry(seed + c * 77), o = buf(sec), n = o.length; let lp = 0;
    for (let i = 0; i < n; i++) { const t = i / SR, cut = clamp(bright * Math.exp(-t * 1.6 / sec) , 0.03, 0.95); lp += ((r() * 2 - 1) - lp) * cut; o[i] = lp / Math.sqrt(cut) * Math.exp((-6.9 * t) / sec) * Math.min(1, t / 0.012); }
    for (let k = 0; k < 7; k++) { const t = 0.008 + 0.055 * r() ** 1.3, j = Math.round(t * SR); o[j] += (r() < 0.5 ? -1 : 1) * (0.9 - k * 0.1); }
    filt(o, 'hp', 170, 0.7); let e = 0; for (const v of o) e += v * v; const g = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) o[i] *= g; fadeOut(o, sec * 0.2); out.push(o);
  }
  return out;
}

/** 单项渲染：id 形如 "i:box:60"、"p:kick:0"、"s:pistol:2"、"r:hall:0" → { id, sr, ch:[Float32Array], loop } */
export function renderItem(id) {
  const [k, name, x] = id.split(':'), n = +x;
  if (k === 'i') return { id, sr: INST[name].sr, ch: [INST[name].render(n)], loop: false };
  if (k === 'p') return { id, sr: SR, ch: [PERC[name].render(n)], loop: false };
  if (k === 'r') return { id, sr: SR, ch: name === 'hall' ? impulse(2.3, 0.55, 11) : impulse(0.9, 0.42, 29), loop: false };
  return { id, sr: SFX[name].sr || SR, ch: [SFX[name].render(n)], loop: !!SFX[name].loop };
}
