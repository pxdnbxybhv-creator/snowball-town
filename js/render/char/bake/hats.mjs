// 各皮肤专属部件：帽子、头发、小配饰。顺序与 js/data/skins.js 一致。
import { Mesh, V, S, TAU, clamp, mix, ss, curve, noise } from './geo.mjs';
import { B, PAL, MAT, HEAD, HAT_BONES } from '../rig.js';
import { torso, torsoW, mirrorMap, MIR, TQ, quiltSamples } from './kid.mjs';

const HX = HEAD[0], HY = HEAD[1], HZ = HEAD[2];
const seq = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);
const bell = (x, s) => Math.exp(-(x * x) / (2 * s * s));
const onHead = () => [[B.head, 1]];
const spow = (s, k) => Math.sign(s) * Math.pow(Math.abs(s), k);

/** 球/椭球小件 */
const ball = (m, c, r, o) => { const R = Array.isArray(r) ? r : [r, r, r]; m.surf((u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI, k = o.lump ? 1 + o.lump * noise(Math.sin(a) * Math.cos(b) * o.lf + c[0] * 9, Math.sin(b) * o.lf, Math.cos(a) * Math.cos(b) * o.lf) : 1; return [c[0] + Math.sin(a) * Math.cos(b) * R[0] * k, c[1] + Math.sin(b) * R[1] * k, c[2] - Math.cos(a) * Math.cos(b) * R[2] * k]; }, { nu: o.n || 10, nv: o.nv || Math.max(4, ((o.n || 10) * 0.6) | 0), w: onHead, uv: [3, 1.5], ...o, out: c }); };
/** 沿路径的管子：P=[[x,y,z,r]...] */
const tube = (m, P, o) => {
  const c = curve(P.map((p, i) => [i, ...p])), n = P.length - 1, at = (t) => c(clamp(t) * n);
  const T = (t) => V.norm(V.sub(at(t + 0.01), at(t - 0.01)));
  // 平行移动标架
  const K = 48, fr = []; let N = V.norm(V.cross(T(0), Math.abs(T(0)[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
  for (let i = 0; i <= K; i++) { const t = T(i / K); N = V.norm(V.sub(N, V.mul(t, V.dot(N, t)))); fr.push([N, V.cross(t, N)]); }
  m.surf((u, v) => { const p = at(v), [a, b] = fr[Math.round(clamp(v) * K)], q = u * TAU, e = o.cap === false ? 1 : v > 0.999 || (o.cap0 && v < 0.001) ? 0.05 : 1, r = p[3] * e * (o.prof ? o.prof(u, v) : 1), sq = o.flat || 1; return V.add(p, V.add(V.mul(a, Math.sin(q) * r), V.mul(b, Math.cos(q) * r * sq))); },
    { nu: o.nu || 10, vs: o.vs || [...seq(o.nv || 12).map((v) => v * 0.99), 1], uv: [2, 4], w: onHead, ...o, out: at(0.5) });
};

// 帽身：把帽檐线 brim(θ) 到帽顶的曲面
const brimY = (o, th) => o.yc + o.yf * Math.cos(th);
const headR = (y) => Math.sqrt(Math.max(0.05, 1 - (y / 0.262) ** 2));
function dome(m, hi, o) {
  const pad = o.pad ?? 0.03;
  m.surf((u, v) => {
    const th = u * TAU, a = v * Math.PI / 2, y0 = brimY(o, th) + (o.lift ?? 0.04), c = Math.pow(Math.cos(a), o.px ?? 0.8), s = Math.pow(Math.sin(a), o.py ?? 1);
    const R = headR(y0) + (1 - headR(y0)) * 0.6 * Math.sin(a * 2), bul = 1 + (o.bulge ?? 0) * Math.sin(Math.PI * Math.min(1, v * 1.15));
    const y = mix(y0, o.top, s), rib = o.ribs ? 1 + 0.014 * Math.cos(th * o.ribs) * (1 - v) : 1;
    const sl = o.slouch ? ss(0.25, 1, v) : 0, wr = o.wr ? 0.006 * noise(Math.sin(th) * 3, v * 7, Math.cos(th) * 3) * Math.sin(v * 3.1) : 0;
    return [HX + Math.sin(th) * ((0.262 + pad) * R * c * bul * rib + wr) + (o.lean ?? 0) * v, HY + y - (o.slouch ?? 0) * 0.25 * sl * sl, HZ - Math.cos(th) * ((0.243 + pad) * R * c * bul * rib + wr) + (o.slouch ?? 0) * sl + (o.back ?? 0) * v];
  }, { nu: hi ? (o.nu ?? 30) : 14, vs: hi ? seq(o.nv ?? 11) : seq(5), pal: PAL.HAT, mat: o.mat ?? MAT.KNIT, flag: o.flag ?? 0, w: (p, u, v) => { const k = (o.jig ?? 0) * ss(0.45, 1, v); return [[B.head, 1 - k], [B.hatA, k]]; }, uv: o.uv ?? [9, 3], out: [HX, HY + 0.1, HZ] });
}
function cuff(m, hi, o) {
  const h = o.ch ?? 0.075, t = o.ct ?? 0.024, pad = o.pad ?? 0.03;
  m.surf((u, v) => {
    const th = u * TAU, q = v * TAU, s = Math.sin(q), c = Math.cos(q), y0 = brimY(o, th) + (o.cy ?? 0.03) + spow(c, 0.7) * h * 0.5;
    const R = headR(brimY(o, th) + 0.03), fur = o.fur ? 0.007 * noise(Math.sin(th) * 9, v * 6, Math.cos(th) * 9) : 0, rib = o.ribs2 ? 1 + 0.1 * Math.cos(th * o.ribs2) * Math.max(0, s) : 1, r = pad + 0.004 + spow(s, 0.75) * t * rib + fur;
    return [HX + Math.sin(th) * (0.262 * R + r), HY + y0, HZ - Math.cos(th) * (0.243 * R + r)];
  }, { nu: hi ? (o.cnu ?? 36) : 14, vs: hi ? [0, 0.06, 0.13, 0.25, 0.37, 0.44, 0.5, 0.75, 1] : [0, 0.12, 0.25, 0.38, 0.5, 1], pal: o.cpal ?? PAL.HATTRIM, mat: o.fur ? MAT.FUR : MAT.KNIT, flag: o.cflag ?? 0, w: onHead, uv: (u, v) => [u * 10, v * 2.0], out: [HX, HY + 0.06, HZ], torus: 1 });
}
const pom = (m, hi, c, r, bone, pal = PAL.HATTRIM) => ball(m, c, r, { n: hi ? 18 : 9, nv: hi ? 12 : 6, lump: hi ? 0.16 : 0, lf: 5.5, pal, mat: MAT.FUR, w: () => [[bone, 1]], uv: [4, 2] });

const holly = (m, hi, c, s, yaw = 0, w = onHead) => {
  for (const [a, k] of [[0.95, 1], [-0.95, 1], [0, 0.85]]) m.surf((u, v) => { const x = (u - 0.5) * 2, y = v, wd = 0.034 * s * Math.sin(Math.PI * Math.pow(y, 0.8)) * (1 + 0.22 * Math.cos(y * 18.8)), X = x * wd, Y = y * 0.085 * s * k, Z = -0.01 * s * (1 - x * x) - 0.012 * Math.sin(y * 3); const ca = Math.cos(a), sa = Math.sin(a), px = X * ca + Y * sa, py = -X * sa + Y * ca; return [c[0] + px * Math.cos(yaw) + Z * Math.sin(yaw), c[1] + py, c[2] - px * Math.sin(yaw) + Z * Math.cos(yaw)]; }, { nu: hi ? 4 : 2, nv: hi ? 9 : 4, pal: PAL.GREEN, mat: MAT.FELT, w, out: [c[0] * 0.8, c[1], c[2] + (c[2] < 0 ? 0.2 : -0.2)] });
  for (const [x, y] of [[-0.014, 0], [0.014, 0.004], [0, -0.018]]) ball(m, [c[0] + x * s * Math.cos(yaw), c[1] + y * s, c[2] - x * s * Math.sin(yaw) - 0.014 * s], 0.0135 * s, { n: hi ? 8 : 5, pal: PAL.RED, mat: MAT.GLOSS, w });
};

// ---------- 头发 ----------
/** o.brim：帽檐参数，头发在帽檐上方被裁掉；o.full：不戴帽檐的整头 */
function hair(m, hi, type, o = {}) {
  const low = { short: -0.12, bob: -0.185, braids: -0.13, curly: -0.1 }[type], T = [], curls = [];
  const lock = (n, a0, y, y1, r0, r1, out) => { for (let i = 0; i < n; i++) { const a = a0 + (i / (n - 1)) * (TAU - 2 * a0), s = Math.sin(a), c = Math.cos(a), w = Math.sin(i * 2.4) * 0.012; T.push([[s * 0.243, y, -c * 0.228], [s * (0.25 + out), y1 + w, -c * (0.237 + out)], r0, r1]); } };
  if (type === 'bob') lock(hi ? 17 : 13, 0.98, -0.02, -0.15, 0.046, 0.043, 0.014);
  if (type === 'short') lock(15, 1.22, 0.02, -0.1, 0.045, 0.026, -0.004);
  if (type === 'braids') lock(15, 1.18, 0.02, -0.1, 0.046, 0.034, 0);
  if (type === 'curly') for (let i = 0; i < 26; i++) { const row = i % 2, a = 1.1 + (i / 25) * (TAU - 2.2), k = 0.247 + 0.01 * Math.sin(i * 3.7); curls.push([Math.sin(a) * k * 1.03, row ? 0.0 : -0.085 + 0.018 * Math.sin(i * 2.1), -Math.cos(a) * k * 0.96, 0.054 + 0.007 * Math.sin(i * 5.1)]); }
  if (o.full) for (let i = 0; i < 16; i++) { const a = i / 16 * TAU, k = 0.215; curls.push([Math.sin(a) * k, 0.105 + 0.02 * Math.sin(i * 2.7), -Math.cos(a) * k * 0.95, 0.056]); }
  for (const [x, x2, y2, r] of o.bangs || [[-0.17, -0.2, 0.02, 0.034], [-0.11, -0.145, 0.045, 0.034], [-0.04, -0.075, 0.055, 0.034], [0.03, 0.0, 0.052, 0.034], [0.1, 0.085, 0.05, 0.034], [0.165, 0.19, 0.02, 0.034]]) { const z = (x) => -0.238 * Math.sqrt(Math.max(0, 1 - (x / 0.27) ** 2)); T.push([[x, 0.13, z(x) * 0.9], [x2, y2, z(x2) * 0.985], r, r * 0.55]); }
  const br = o.brim, cut = (x, y, z) => (br ? y - (br.yc + br.yf * (-z / (Math.hypot(x, z) + 1e-6)) + 0.035) : y - 0.3), k = type === 'bob' ? 0.03 : type === 'curly' ? 0.014 : 0.024;
  const g = (X, Y, Z) => {
    const x = X - HX, y = Y - HY, z = Z - HZ;
    let d = S.ell(x, y, z, [0, 0.012, 0.01], [0.274, 0.25, 0.252]);
    if (type === 'bob') { const q = Math.hypot(x / 1.05, z) - 0.243, h = Math.abs(y + 0.075) - 0.075; d = S.un(d, Math.min(Math.max(q, h), 0) + Math.hypot(Math.max(q, 0), Math.max(h, 0)) - 0.012, 0.03); }
    d = S.sub(d, S.ell(x, y, z, [0, -0.075, -0.25], [0.212, 0.205, 0.2]), 0.03);
    d = S.sub(d, y - low, 0.02);
    for (const [a, b, r0, r1] of T) d = S.un(d, S.cap(x, y, z, a, b, r0, r1), k);
    for (const c of curls) d = S.un(d, S.sphere(x, y, z, c, c[3]), 0.012);
    return Math.max(d, cut(x, y, z));
  };
  const tmp = new Mesh(); tmp.sdf(g, { min: [-0.36, HY - 0.26, -0.33], max: [0.36, HY + (br ? 0.17 : 0.3), 0.34], res: hi ? 0.0215 : 0.038, pal: PAL.HAIR, mat: MAT.HAIR, w: onHead, uv: (u, v, p) => [(Math.atan2(p[0] - HX, -(p[2] - HZ)) / TAU + 0.5) * 8, (p[1] - HY) * 5], wrapU: 8 });
  // 删掉埋在头里和帽子里的三角形
  const keep = []; for (let t = 0; t < tmp.idx.length; t += 3) { let vis = false; for (let k = 0; k < 3; k++) { const i = tmp.idx[t + k] * 3, p = [tmp.pos[i] - HX, tmp.pos[i + 1] - HY, tmp.pos[i + 2] - HZ]; if (S.ell(...p, [0, 0, 0], [0.255, 0.229, 0.236]) > 0 && cut(...p) < -0.006) vis = true; } if (vis) keep.push(tmp.idx[t], tmp.idx[t + 1], tmp.idx[t + 2]); }
  tmp.idx = keep; m.append(tmp);
  if (type === 'braids') {
    const one = new Mesh(), P = [[0.238, 1.2, 0.03], [0.262, 1.15, -0.02], [0.262, 1.09, -0.07], [0.24, 1.03, -0.105], [0.222, 0.97, -0.122]], w = () => [[B.hairR, 1]];
    P.forEach((p, i) => ball(one, p, [0.036 - i * 0.002, 0.041, 0.036 - i * 0.002], { n: hi ? 10 : 6, pal: PAL.HAIR, mat: MAT.HAIR, w: i ? w : onHead, uv: [2, 1] }));
    ball(one, [0.216, 0.932, -0.128], [0.027, 0.016, 0.027], { n: hi ? 10 : 6, pal: PAL.ACCENT, mat: MAT.GLOSS, w }); ball(one, [0.21, 0.898, -0.132], [0.025, 0.034, 0.025], { n: hi ? 10 : 6, pal: PAL.HAIR, mat: MAT.HAIR, w, uv: [2, 1] });
    m.append(one); m.append(one, MIR, { map: mirrorMap });
  }
}

/** 糖霜波浪线，贴着躯干一圈 */
const icing = (m, hi, y, n, amp) => m.surf((u, v) => { const th = u * TAU, q = v * TAU, yy = y + amp * Math.sin(th * n), r = hi ? 0.0085 : 0.011, p = torso(th, yy, (hi ? 0.006 : 0.012) + Math.cos(q) * r); p[1] += Math.sin(q) * r * 1.5; return p; }, { nu: hi ? 84 : 28, nv: hi ? 5 : 3, pal: PAL.WHITE, mat: MAT.GLOSS, w: torsoW, uv: [9, 0.2], out: [0, y, 0], torus: 1 });

/** 换上别的头饰时统一用的帽檐线（各套头发的裁切线都落在它的帽圈范围内） */
export const STD_BRIM = { yc: 0.03, yf: 0.055 };
const CURLY_BANGS = [[-0.15, -0.19, 0.06, 0.045], [-0.07, -0.1, 0.09, 0.045], [0.02, 0.0, 0.1, 0.045], [0.1, 0.11, 0.09, 0.045], [0.17, 0.2, 0.05, 0.04]];
/** 部件：hat 帽子，hair 头发，hairB 换帽后的头发（仅小雪人），nose 鼻子，ears 尖耳，trim 外套上的装饰 */
export const SKIN_PARTS = ['hat', 'hair', 'hairB', 'nose', 'ears', 'trim'];
export const SKIN_BUILD = [
  // 0 红帽子：大毛球帽 + 齐耳短发
  (P, hi) => {
    const m = P.hat;
    const o = { yc: 0.035, yf: 0.052, top: 0.335, px: 0.8, bulge: 0.03, jig: 0.35, back: 0.035 };
    dome(m, hi, o); cuff(m, hi, { ...o, fur: 1, ct: 0.03, ch: 0.08 }); pom(m, hi, [0, HY + 0.378, 0.04], 0.09, B.hatA); hair(P.hair, hi, 'bob', { brim: o });
  },
  // 1 小驯鹿：鹿角帽 + 鹿耳 + 红鼻头
  (P, hi) => {
    const m = P.hat;
    const o = { yc: 0.02, yf: 0.07, top: 0.285, px: 0.75, bulge: 0.015 };
    dome(m, hi, { ...o, mat: MAT.FELT }); cuff(m, hi, { ...o, ct: 0.017, ch: 0.05, fur: 1 }); hair(P.hair, hi, 'short', { brim: o });
    const a = new Mesh(), w = () => [[B.hatB, 1]], A = { pal: PAL.CREAM, mat: MAT.FELT, w, nu: hi ? 9 : 5, uv: [1, 3] };
    tube(a, [[0.105, 1.545, 0], [0.15, 1.62, 0.005], [0.205, 1.68, 0.0], [0.232, 1.755, -0.012], [0.222, 1.82, -0.03]].map((p, i) => [...p, [0.032, 0.03, 0.028, 0.025, 0.02][i]]), { ...A, nv: hi ? 12 : 6 });
    tube(a, [[0.17, 1.64, 0, 0.024], [0.158, 1.7, -0.02, 0.024], [0.135, 1.75, -0.04, 0.018]], { ...A, nv: hi ? 6 : 3 }); tube(a, [[0.215, 1.69, 0, 0.024], [0.27, 1.725, -0.005, 0.023], [0.31, 1.775, -0.015, 0.018]], { ...A, nv: hi ? 6 : 3 });
    a.surf((u, v) => { const q = u * TAU, t = v, r = Math.sin(Math.PI * Math.pow(clamp(t, 0.001, 0.999), 0.72)); return [0.235 + t * 0.13 + 0, 1.475 + 0.02 * t + Math.cos(q) * r * 0.042, 0.01 + Math.sin(q) * r * 0.02 + 0.02 * t]; }, { nu: hi ? 10 : 6, nv: hi ? 8 : 4, pal: PAL.HAT, mat: MAT.FELT, w: () => [[B.head, 0.6], [B.hatB, 0.4]], out: [0.3, 1.485, 0.02] });
    a.surf((u, v) => { const q = u * TAU, r = v * 0.7, X = 0.3 + Math.sin(q) * r * 0.05, Y = 1.486 + Math.cos(q) * r * 0.032; return [X, Y, -0.004 + 0.02 * (X - 0.3) * 6 - 0.006 * (1 - v)]; }, { nu: hi ? 10 : 6, nv: 2, pal: PAL.ACCENT, mat: MAT.FELT, w: () => [[B.head, 0.6], [B.hatB, 0.4]], out: [0.3, 1.486, 0.1] });
    m.append(a); m.append(a, MIR, { map: mirrorMap });
    ball(P.nose, [0, HY - 0.042, HZ - 0.273], [0.031, 0.028, 0.026], { n: hi ? 14 : 8, pal: PAL.RED, mat: MAT.GLOSS });
    holly(m, hi, [0.0, HY + 0.155, -0.262], 0.85);
  },
  // 2 小雪人：礼帽 + 卷发 + 胡萝卜鼻子
  (P, hi) => {
    const m = P.hat;
    const tilt = -0.16, c = Math.cos(tilt), s = Math.sin(tilt), C = [0.012, HY + 0.152, 0.012], X = (x, y, z) => [C[0] + x * c - y * s, C[1] + x * s + y * c, C[2] + z + y * 0.1];
    const prof = [[0, 0.0], [0.2, 0.002], [0.268, 0.012], [0.282, 0.026], [0.274, 0.036], [0.2, 0.02], [0.176, 0.026], [0.172, 0.05], [0.176, 0.12], [0.186, 0.215], [0.182, 0.232], [0.16, 0.238], [0, 0.236]], pc = curve(prof.map((p, i) => [i, ...p]));
    m.surf((u, v) => { const [r, y] = pc(v * 12), a = u * TAU; return X(Math.sin(a) * r * 1.02, y + (r > 0.2 ? 0.012 * Math.cos(a * 2) * (r - 0.2) / 0.08 : 0), -Math.cos(a) * r); }, { nu: hi ? 34 : 16, nv: hi ? 24 : 12, pal: PAL.HAT, mat: MAT.FELT, w: onHead, uv: [8, 6], out: [0, HY + 0.24, 0] });
    m.surf((u, v) => { const a = u * TAU, r = 0.176 + 0.007 * Math.sin(Math.PI * v) + v * 0.004; return X(Math.sin(a) * r * 1.02, 0.03 + v * 0.052, -Math.cos(a) * r); }, { nu: hi ? 30 : 14, nv: hi ? 4 : 2, pal: PAL.HATTRIM, mat: MAT.FELT, w: onHead, uv: [8, 0.4], out: [0, HY + 0.2, 0] });
    holly(m, hi, [0.1, HY + 0.225, -0.172], 1.05, -0.5); hair(P.hair, hi, 'curly', { full: true, bangs: CURLY_BANGS });
    hair(P.hairB, hi, 'curly', { brim: STD_BRIM, bangs: CURLY_BANGS });
    tube(P.nose, [[0, HY - 0.042, HZ - 0.245, 0.024], [0, HY - 0.043, HZ - 0.285, 0.021], [0.003, HY - 0.044, HZ - 0.325, 0.013], [0.006, HY - 0.043, HZ - 0.35, 0.005]], { nu: hi ? 12 : 7, nv: hi ? 8 : 4, pal: PAL.CARROT, mat: MAT.FELT, prof: (u, v) => 1 + 0.05 * Math.sin(v * 40) });
    // 帽檐上的积雪
    m.surf((u, v) => { const a = u * TAU, q = v * Math.PI, r = 0.222 + 0.036 * Math.cos(q) + 0.006 * noise(Math.sin(a) * 4, 1, Math.cos(a) * 4), h = 0.02 * Math.sin(q) * (0.7 + 0.5 * noise(Math.sin(a) * 3 + 4, 2, Math.cos(a) * 3)); return X(Math.sin(a) * r * 1.02, 0.018 + h + 0.012 * Math.cos(a * 2) * Math.max(0, r - 0.2) / 0.08, -Math.cos(a) * r); }, { nu: hi ? 32 : 12, nv: hi ? 5 : 3, pal: PAL.SNOW, mat: MAT.SNOW, w: onHead, uv: [8, 0.5], out: [0, HY + 0.13, 0] });
  },
  // 3 圣诞精灵：长尖帽 + 铃铛 + 尖耳朵 + 麻花辫
  (P, hi) => {
    const m = P.hat;
    const o = { yc: 0.035, yf: 0.055, pad: 0.03 }, PC = curve([[0, 0, 0.09, 0, 1], [1, 0, 0.195, 0.012, 0.86], [2, 0.004, 0.29, 0.045, 0.6], [3, 0.012, 0.36, 0.11, 0.4], [4, 0.024, 0.375, 0.19, 0.265], [5, 0.036, 0.335, 0.26, 0.17], [6, 0.046, 0.265, 0.3, 0.085]]);
    m.surf((u, v) => {
      const t = v * 6, [cx, cy, cz, k] = PC(t), th = u * TAU, sx = Math.sin(th), co = Math.cos(th), R = headR(brimY(o, th) + 0.03), d = 0.05, p1 = PC(Math.min(6, t + d)), p0 = PC(Math.max(0, t - d)), Tn = V.norm([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]);
      const side = V.norm(V.sub([1, 0, 0], V.mul(Tn, Tn[0]))), f = V.cross(Tn, side), wr = 1 + (0.05 * noise(sx * 2, t * 2.5, co * 2) + 0.03 * Math.sin(t * 9 + co)) * ss(0.8, 2, t), end = Math.sqrt(1 - ss(5.7, 6, t) * 0.97);
      const kk = (t < 1 ? mix(R, k, ss(0, 1, t)) : k) * wr * end, c = [cx, t < 1 ? mix(brimY(o, th) + 0.03, cy, t) : cy, cz], F = t < 1 ? V.norm(V.lerp([0, 0, -1], f, t)) : f;
      const q = V.add(c, V.add(V.mul(side, sx * 0.292 * kk), V.mul(F, co * 0.273 * kk))); return [HX + q[0], HY + q[1], HZ + q[2]];
    },
      { nu: hi ? 26 : 12, vs: hi ? seq(24) : seq(9), pal: PAL.HAT, mat: MAT.FELT, uv: [6, 5], out: [HX, HY + 0.2, HZ + 0.05], w: (p, u, v) => { const t = v * 6, a = ss(1.2, 2.8, t), b = ss(2.8, 4.1, t), c = ss(4.1, 5.4, t); return [[B.head, 1 - a], [B.hatA, a * (1 - b)], [B.hatB, b * (1 - c)], [B.hatC, c]]; } });
    // 锯齿帽檐
    const zig = (th) => { const f = (th / TAU * 14) % 1; return 1 - Math.abs(2 * f - 1); };
    m.surf((u, v) => { const th = u * TAU, R = headR(brimY(o, th) + 0.03), y = brimY(o, th) + mix(0.085, 0.03 - 0.055 * zig(th), v), r = 0.034 + 0.012 * Math.sin(Math.PI * clamp(v, 0.05, 0.95)) + 0.01 * v; return [HX + Math.sin(th) * (0.262 * R + r), HY + y, HZ - Math.cos(th) * (0.243 * R + r)]; }, { nu: hi ? 56 : 28, nv: hi ? 4 : 2, pal: PAL.HATTRIM, mat: MAT.FELT, w: onHead, uv: [8, 0.7], out: [HX, HY + 0.06, HZ] });
    m.surf((u, v) => { const th = u * TAU, R = headR(brimY(o, th) + 0.03), y = brimY(o, th) + mix(0.03 - 0.055 * zig(th), 0.08, v), r = 0.022 + 0.022 * (1 - v); return [HX + Math.sin(th) * (0.262 * R + r), HY + y, HZ - Math.cos(th) * (0.243 * R + r)]; }, { nu: hi ? 28 : 14, nv: 1, pal: PAL.HATTRIM, mat: MAT.FELT, w: onHead, flip: true, out: [HX, HY + 0.06, HZ] });
    ball(m, [0.05, HY + 0.225, HZ + 0.312], 0.036, { n: hi ? 14 : 8, pal: PAL.GOLD, mat: MAT.METAL, w: () => [[B.hatC, 1]] });
    const e = new Mesh(); e.surf((u, v) => { const q = u * TAU, t = v, r = Math.sin(Math.PI * Math.pow(clamp(t, 0.001, 0.999), 0.6)) * (1 - 0.35 * t), px = 0.238 + 0.15 * t, py = HY - 0.03 + 0.075 * t * t; return [px, py + Math.cos(q) * r * 0.047, 0.012 + 0.045 * t + Math.sin(q) * r * 0.021]; }, { nu: hi ? 12 : 6, nv: hi ? 9 : 5, pal: PAL.SKIN, mat: MAT.SKIN, w: onHead, out: [0.3, HY - 0.01, 0.03] });
    e.surf((u, v) => { const q = u * TAU, r = v * 0.6, t = 0.42 + Math.sin(q) * r * 0.42; return [0.238 + 0.15 * t, HY - 0.03 + 0.075 * t * t + Math.cos(q) * r * 0.033, 0.012 + 0.045 * t - 0.0195 * Math.sqrt(1 - v * 0.8) - 0.002]; }, { nu: hi ? 10 : 5, nv: 2, pal: PAL.SKIN2, mat: MAT.SKIN, w: onHead, out: [0.3, HY, 0.15] });
    P.ears.append(e); P.ears.append(e, MIR); hair(P.hair, hi, 'braids', { brim: o });
  },
  // 4 小企鹅：护耳帽（帽檐是企鹅脸）+ 白肚皮
  (P, hi) => {
    const m = P.hat;
    const o = { yc: 0.045, yf: 0.045, top: 0.29, px: 0.72, bulge: 0.02 };
    dome(m, hi, { ...o, mat: MAT.FELT }); cuff(m, hi, { ...o, ct: 0.026, ch: 0.07, fur: 1 });
    // 前翻檐
    m.surf((u, v) => { const x = (u - 0.5) * 2, th = x * 0.72, y = 0.075 + 0.15 * v - 0.035 * v * x * x, e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x), 6)) * Math.max(0, 1 - Math.pow(Math.abs(v * 2 - 1), 8)), 0.35), r = -0.012 + 0.04 * e; const R = headR(0.1) * (1 - 0.12 * v); return [HX + Math.sin(th) * (0.29 * R + r), HY + y + 0.02, HZ - Math.cos(th) * (0.275 * R + r)]; }, { nu: hi ? 18 : 9, nv: hi ? 10 : 5, pal: PAL.HATTRIM, mat: MAT.FUR, w: onHead, uv: [4, 1.5], out: [HX, HY + 0.1, HZ] });
    for (const s of [-1, 1]) ball(m, [s * 0.052, HY + 0.195, HZ - 0.287], [0.016, 0.021, 0.012], { n: hi ? 10 : 6, pal: PAL.COAL, mat: MAT.GLOSS });
    m.surf((u, v) => { const q = u * TAU, r = 1 - v; return [Math.cos(q) * 0.036 * r, HY + 0.15 + Math.sin(q) * 0.019 * r - 0.012 * v, HZ - 0.29 - 0.05 * Math.pow(v, 0.8)]; }, { nu: hi ? 12 : 6, nv: hi ? 5 : 3, pal: PAL.SCARF, mat: MAT.FELT, w: onHead, out: [0, HY + 0.15, HZ - 0.29] });
    // 护耳：毛绒内衬 + 外层 + 系绳小球
    const f = new Mesh(), w = (p, u, v) => { const k = ss(0.1, 0.45, v); return [[B.head, 1 - k], [B.hatB, k]]; };
    const side = (th, y, off) => { const k = Math.sqrt(Math.max(0.2, 1 - (y / 0.3) ** 2)); return [HX + Math.sin(th) * (0.266 * k + off), HY + y, HZ - Math.cos(th) * (0.247 * k + off)]; }, wid = (v) => 0.47 * Math.pow(Math.max(0, 1 - Math.pow(v, 3)), 0.5) * (1 - 0.18 * v) + 0.01;
    f.surf((u, v) => { const q = u * TAU, x = spow(Math.sin(q), 0.8), c = Math.cos(q); return side(1.5 - x * wid(v), 0.06 - 0.265 * v, 0.032 + c * 0.026); }, { nu: hi ? 18 : 8, vs: hi ? [0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.82, 0.92, 0.98, 1] : [0, 0.3, 0.6, 0.85, 1], pal: PAL.HATTRIM, mat: MAT.FUR, w, uv: [2, 2], out: [0.285, HY - 0.05, 0] });
    f.surf((u, v) => { const x = (u - 0.5) * 2; return side(1.5 - x * wid(v) * 0.82, 0.08 - 0.262 * v, 0.05 + 0.016 * Math.pow(Math.max(0, 1 - x ** 6), 0.5) * (v > 0.96 ? 0.2 : 1)); }, { nu: hi ? 9 : 4, vs: hi ? [0, 0.2, 0.4, 0.6, 0.78, 0.9, 0.97, 1] : [0, 0.4, 0.8, 1], pal: PAL.HAT, mat: MAT.FELT, w, uv: [1, 2], out: [0.15, HY - 0.05, 0] });
    if (hi) tube(f, [[0.258, HY - 0.195, -0.015, 0.007], [0.256, HY - 0.235, -0.02, 0.007], [0.25, HY - 0.268, -0.026, 0.007]], { nu: 5, nv: 3, pal: PAL.SCARF, mat: MAT.KNIT, w: () => [[B.hatB, 1]] });
    pom(f, hi, [0.248, HY - 0.29, -0.028], 0.026, B.hatB, PAL.SCARF);
    m.append(f); m.append(f, MIR, { map: mirrorMap }); hair(P.hair, hi, 'short', { brim: o });
    // 白肚皮：与外套同样的绗缝取样，略微垫高
    const Y0 = 0.436, Y1 = 0.93, ys = quiltSamples(TQ, hi ? [0, 0.05, 0.16, 0.34, 0.5, 0.66, 0.84, 0.95] : [0, 0.12, 0.5, 0.88]).filter((y) => y > Y0 + 0.004 && y < Y1 - 0.004).map((y) => (y - Y0) / (Y1 - Y0));
    P.trim.surf((u, v) => { const x = (u - 0.5) * 2, y = mix(Y0, Y1, v), wd = 0.74 * Math.pow(Math.max(0.03, 1 - Math.pow(Math.abs(v * 2 - 1), 3.5)), 0.5), e = Math.pow(1 - Math.pow(Math.abs(x), 6), 0.5); return torso(x * wd, y, -0.006 + (hi ? 0.012 : 0.02) * e); }, { nu: hi ? 14 : 10, vs: [0, ...ys, 1], pal: PAL.WHITE, mat: MAT.PUFFER, w: torsoW, uv: (u, v, p) => { let i = 0; while (i < 4 && p[1] > TQ[i + 1]) i++; return [u * 3, i + (p[1] - TQ[i]) / (TQ[i + 1] - TQ[i])]; }, out: [0, 0.7, 0.2] });
  },
  // 5 姜饼人：垂坠毛线帽 + 糖霜花边 + 糖豆扣
  (P, hi) => {
    const m = P.hat;
    const o = { yc: 0.03, yf: 0.055, top: 0.355, px: 0.78, bulge: 0.07, slouch: 0.11, jig: 0.55, wr: 1, back: 0.03 };
    dome(m, hi, { ...o, nv: 14 }); cuff(m, hi, { ...o, ct: 0.022, ch: 0.082, ribs2: 26, cnu: 52 }); hair(P.hair, hi, 'short', { brim: o });
    m.surf((u, v) => { const th = u * TAU, q = v * TAU, R = headR(brimY(o, th) + 0.03), r = 0.009, y = brimY(o, th) + 0.115 + 0.016 * Math.sin(th * 9) + Math.sin(q) * r * 1.3, k = 1 - 0.02; return [HX + Math.sin(th) * ((0.262 + 0.03) * R * k + 0.004 + Math.cos(q) * r), HY + y, HZ - Math.cos(th) * ((0.243 + 0.03) * R * k + 0.004 + Math.cos(q) * r) + 0.004]; }, { nu: hi ? 72 : 26, nv: hi ? 5 : 3, pal: PAL.WHITE, mat: MAT.GLOSS, w: onHead, out: [HX, HY + 0.13, HZ] });
    icing(P.trim, hi, 0.712, 12, 0.014); icing(P.trim, hi, 0.487, 14, 0.014);
    [[0.6, PAL.ACCENT], [0.82, PAL.GREEN]].forEach(([y, pal]) => ball(P.trim, V.add(torso(0, y, 0.03), [0, 0, 0]), [0.026, 0.026, 0.018], { n: hi ? 12 : 7, pal, mat: MAT.GLOSS, w: torsoW }));
    ball(m, [0.13, HY + 0.13, HZ - 0.262], [0.034, 0.034, 0.018], { n: hi ? 12 : 7, pal: PAL.ACCENT, mat: MAT.GLOSS });
  },
  // 6 紫围巾：提花毛线帽 + 双毛球 + 长发
  (P, hi) => {
    const m = P.hat;
    const o = { yc: 0.03, yf: 0.056, top: 0.3, px: 0.66, bulge: 0.02 };
    dome(m, hi, { ...o, flag: 4, uv: [12, 1] }); cuff(m, hi, { ...o, ct: 0.022, ch: 0.075, ribs2: 26, cnu: 52, cpal: PAL.HATTRIM });
    for (const s of [-1, 1]) pom(m, hi, [s * 0.165, HY + 0.262, 0.012], 0.066, s < 0 ? B.hatA : B.hatB); hair(P.hair, hi, 'bob', { brim: o, bangs: [[-0.18, -0.2, 0.01, 0.034], [-0.125, -0.13, 0.04, 0.036], [-0.06, -0.06, 0.043, 0.036], [0.005, 0.005, 0.045, 0.036], [0.07, 0.07, 0.043, 0.036], [0.13, 0.135, 0.04, 0.036], [0.18, 0.2, 0.01, 0.034]] });
    if (hi) for (const [x, y, z] of [[-0.215, 0.055, -0.165]]) for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; ball(m, [HX + x + Math.sin(a) * 0.017 * 0.8, HY + y + Math.cos(a) * 0.017, HZ + z - 0.022 - Math.sin(a) * 0.012], 0.0125, { n: 7, pal: PAL.ACCENT, mat: MAT.GLOSS }); }
  },
  // 7 北极熊：熊耳绒帽（帽前有小熊脸）+ 蓬蓬卷发
  (P, hi) => {
    const m = P.hat;
    const o = { yc: 0.02, yf: 0.075, top: 0.292, px: 0.68, bulge: 0.02 };
    dome(m, hi, { ...o, mat: MAT.FUR, uv: [10, 4] }); cuff(m, hi, { ...o, ct: 0.024, ch: 0.06, fur: 1 });
    const a = new Mesh(), w = () => [[B.hatB, 0.7], [B.head, 0.3]];
    a.surf((u, v) => { const q = u * TAU, b = (v - 0.5) * Math.PI; return [0.182 + Math.sin(q) * Math.cos(b) * 0.072, HY + 0.246 + Math.cos(q) * Math.cos(b) * 0.072, 0.0 + Math.sin(b) * 0.034]; }, { nu: hi ? 18 : 9, nv: hi ? 8 : 5, pal: PAL.HAT, mat: MAT.FUR, w, uv: [3, 1.5], out: [0.182, HY + 0.246, 0] });
    a.surf((u, v) => { const q = u * TAU, r = v * 0.046; return [0.184 + Math.sin(q) * r, HY + 0.247 + Math.cos(q) * r, -0.0365 + 0.012 * v * v]; }, { nu: hi ? 14 : 7, nv: 3, pal: PAL.ACCENT, mat: MAT.FELT, w, uv: [1, 1], out: [0.184, HY + 0.247, 0.1] });
    ball(a, [0.066, HY + 0.178, HZ - 0.262], [0.014, 0.018, 0.012], { n: hi ? 10 : 6, pal: PAL.COAL, mat: MAT.GLOSS }); m.append(a); m.append(a, MIR, { map: mirrorMap });
    ball(m, [0, HY + 0.15, HZ - 0.262], [0.05, 0.036, 0.03], { n: hi ? 14 : 8, pal: PAL.WHITE, mat: MAT.FUR }); ball(m, [0, HY + 0.163, HZ - 0.29], [0.019, 0.014, 0.012], { n: hi ? 10 : 6, pal: PAL.COAL, mat: MAT.GLOSS }); hair(P.hair, hi, 'curly', { brim: o });
  },
];
export { ball, tube, cuff, pom, headR, brimY, seq };
void HAT_BONES;
