// 17 件可搭配服装。每件返回一个 Mesh，替换或叠加在公共身体上（装配规则见 ../../characters.js 的 parts()）。
import { Mesh, V, S, TAU, clamp, mix, ss, curve, noise } from './geo.mjs';
import { B, PAL, MAT, LEG, HEAD } from '../rig.js';
import { torsoPlain, torsoW, headP, headW, SR, armBones, bothArms, bothSides, footW, sole, bootCuff, bag } from './kid.mjs';
import { ball, tube, cuff, pom, headR, brimY, seq, STD_BRIM } from './hats.mjs';

const HX = HEAD[0], HY = HEAD[1], HZ = HEAD[2];
/** 着色器标记：7 星空，8 毛衣花纹，9 闪烁灯泡（uv.x 为相位），10 柔和自发光，11 毛衣条纹 */
const F = { BULB: 9, GLOW: 10, KNIT: 8, STRIPE: 11 };
const on = (b) => () => [[b, 1]];
const LIGHTS = [PAL.RED, PAL.GOLD, PAL.GREEN, PAL.ICE];
const bulb = (m, hi, c, r, i, w = headW) => ball(m, c, [r, r * 1.25, r], { n: hi ? 8 : 5, nv: hi ? 6 : 3, pal: LIGHTS[i % 4], mat: MAT.GLOSS, flag: F.BULB, w, uv: () => [(i * 0.37) % 1, 0] });
/** 圆润的五角星（有厚度）。at 把平面坐标 (x,y,z 朝外) 映射到世界 */
const star = (m, hi, at, r0, r1, th, o) => {
  const R = (a) => { const q = ((a / TAU * 5) % 1 + 1) % 1, k = Math.pow(Math.abs(2 * q - 1), 0.85); return mix(r1, r0, k); };
  for (const s of [1, -1]) m.surf((u, v) => { const a = u * TAU, r = R(a) * Math.sin(v * Math.PI / 2); return at(Math.sin(a) * r, Math.cos(a) * r, s * th * Math.pow(Math.cos(v * Math.PI / 2), 0.8)); }, { nu: hi ? 30 : 10, nv: hi ? 4 : 2, mat: MAT.GLOSS, uv: () => [0.2, 0], ...o, out: at(0, 0, 0) });
};
/** 铃铛：球 + 中缝 */
const bell = (m, hi, c, r, w) => {
  m.surf((u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI, k = r * (1 + 0.1 * Math.exp(-(((v - 0.5) / 0.05) ** 2))); return [c[0] + Math.sin(a) * Math.cos(b) * k, c[1] + Math.sin(b) * r, c[2] - Math.cos(a) * Math.cos(b) * k]; }, { nu: hi ? 14 : 7, vs: hi ? [0, 0.14, 0.28, 0.41, 0.46, 0.5, 0.54, 0.59, 0.72, 0.86, 1] : [0, 0.25, 0.5, 0.75, 1], pal: PAL.GOLD, mat: MAT.METAL, w, out: c });
};

// ---------- 头饰 ----------
function santa(m, hi) {
  const o = { ...STD_BRIM }, P = curve([[0, 0, 0.09, 0, 1], [1, 0, 0.2, 0.012, 0.9], [2, 0.012, 0.3, 0.03, 0.67], [3, 0.055, 0.372, 0.055, 0.47], [4, 0.135, 0.382, 0.085, 0.33], [5, 0.218, 0.33, 0.11, 0.23], [6, 0.272, 0.238, 0.125, 0.15]]);
  m.surf((u, v) => {
    const t = v * 6, [cx, cy, cz, k] = P(t), th = u * TAU, sx = Math.sin(th), co = Math.cos(th), R = headR(brimY(o, th) + 0.03), p1 = P(Math.min(6, t + 0.05)), p0 = P(Math.max(0, t - 0.05)), T = V.norm([p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]]);
    const f = V.norm(V.sub([0, 0, -1], V.mul(T, -T[2]))), side = V.cross(f, T), wr = 1 + (0.06 * noise(sx * 2, t * 2.2, co * 2) + 0.035 * Math.sin(t * 8 + co)) * ss(0.8, 2, t), kk = (t < 1 ? mix(R, k, ss(0, 1, t)) : k) * wr;
    const c = [cx, t < 1 ? mix(brimY(o, th) + 0.03, cy, t) : cy, cz], q = V.add(c, V.add(V.mul(side, sx * 0.292 * kk), V.mul(f, co * 0.273 * kk))); return [HX + q[0], HY + q[1], HZ + q[2]];
  }, { nu: hi ? 28 : 12, vs: hi ? seq(24) : seq(9), pal: PAL.HAT, mat: MAT.FELT, uv: [6, 5], out: [HX, HY + 0.2, HZ], w: (p, u, v) => { const t = v * 6, a = ss(1.2, 2.6, t), b = ss(2.6, 3.8, t), c = ss(3.8, 5, t); return [[B.head, 1 - a], [B.hatA, a * (1 - b)], [B.hatB, b * (1 - c)], [B.hatC, c]]; } });
  cuff(m, hi, { ...o, fur: 1, ct: 0.04, ch: 0.095 }); pom(m, hi, [HX + 0.292, HY + 0.17, HZ + 0.13], 0.078, B.hatC);
}
function tree(m, hi) {
  const o = { ...STD_BRIM }; cuff(m, hi, { ...o, ct: 0.024, ch: 0.095, ribs2: 26, cnu: 52, cpal: PAL.HAT });
  const T = [[0.07, 0.35, 0.27], [0.215, 0.268, 0.23], [0.345, 0.185, 0.21]], tilt = (y, th) => 0.045 * Math.cos(th) * (1 - ss(0.05, 0.3, y));
  const w = (p) => { const k = 0.85 * ss(HY + 0.26, HY + 0.42, p[1]); return [[B.head, 1 - k], [B.hatA, k]]; };
  T.forEach(([y0, r0, h], i) => {
    const e = [[0, r0 * 0.55, 0.03], [1, r0 * 0.86, -0.004], [2, r0, 0.004], [3, r0 * 0.95, 0.034], [4, r0 * 0.68, h * 0.42], [5, r0 * 0.36, h * 0.76], [6, i < 2 ? r0 * 0.2 : 0.004, h]], c = curve(e);
    m.surf((u, v) => { const th = u * TAU, [r, y] = c(v * 6), lobe = 1 + 0.075 * Math.cos(th * 9 + i * 1.6) * (1 - ss(0.3, 0.85, v)), y1 = y0 + y - 0.02 * Math.cos(th * 9 + i * 1.6) * (1 - ss(0.2, 0.6, v)); return [HX + Math.sin(th) * r * lobe, HY + y1 + tilt(y0 + y, th), HZ + 0.005 - Math.cos(th) * r * lobe * 0.96]; }, { nu: hi ? 45 : 18, vs: hi ? seq(12) : [0, 0.17, 0.33, 0.5, 0.75, 1], pal: PAL.GREEN, mat: MAT.FUR, w, uv: [9, 2], out: [HX, HY + y0 + h * 0.4, HZ] });
    const n = [9, 7, 5][i]; for (let k = 0; k < n; k++) { const th = (k + 0.5 * (i % 2)) / n * TAU + 0.2, y = y0 + 0.05, r = r0 * 0.985, p = [HX + Math.sin(th) * r, HY + y + tilt(y, th), HZ + 0.005 - Math.cos(th) * r * 0.96]; if (k % 2) ball(m, p, 0.029, { n: hi ? 10 : 6, pal: [PAL.RED, PAL.GOLD, PAL.WHITE][(k >> 1) % 3], mat: MAT.GLOSS, w }); else bulb(m, hi, p, 0.022, k + i, w); }
  });
  star(m, hi, (x, y, z) => [HX + x, HY + 0.6 + y, HZ + 0.005 - z], 0.088, 0.042, 0.03, { pal: PAL.GOLD, flag: F.GLOW, w: on(B.hatA) });
}
function crown(m, hi) {
  const o = { ...STD_BRIM }, cut = (x, z) => o.yc + o.yf * (-z / (Math.hypot(x, z) + 1e-6)) - 0.005, L = [];
  for (let i = 0; i < 17; i++) { const a = i / 17 * TAU + 0.1, s = Math.sin(a), c = Math.cos(a); L.push([[s * 0.05, 0.243, 0.05 - c * 0.05], [s * 0.2, 0.165, 0.015 - c * 0.185]], [[s * 0.2, 0.165, 0.015 - c * 0.185], [s * 0.262, 0.03, 0.01 - c * 0.24]]); }
  const g = (X, Y, Z) => { const x = X - HX, y = Y - HY, z = Z - HZ; let d = S.ell(x, y, z, [0, 0.012, 0.01], [0.27, 0.247, 0.248]); for (const [a, b] of L) d = S.un(d, S.cap(x, y, z, a, b, 0.03, 0.036), 0.022); return Math.max(d, cut(x, z) - y); };
  m.sdf(g, { min: [-0.34, HY - 0.08, -0.32], max: [0.34, HY + 0.33, 0.33], res: hi ? 0.024 : 0.042, pal: PAL.HAIR, mat: MAT.HAIR, w: headW, uv: (u, v, p) => [(Math.atan2(p[0] - HX, -(p[2] - HZ)) / TAU + 0.5) * 8, (p[1] - HY) * 5], wrapU: 8 });
  const at = (th, y, off) => { const k = headR(brimY(o, th) + 0.05); return [HX + Math.sin(th) * (0.276 * k + off), HY + brimY(o, th) + y, HZ + 0.004 - Math.cos(th) * (0.258 * k + off)]; };
  for (const [y, t, h, pal, mat, fl] of [[0.048, 0.017, 0.044, PAL.ICE, MAT.GLOSS, F.GLOW], [0.01, 0.024, 0.02, PAL.SNOW, MAT.SNOW, 0], [0.094, 0.02, 0.013, PAL.WHITE, MAT.METAL, 0]]) m.surf((u, v) => { const q = v * TAU, s = Math.sin(q), c = Math.cos(q), lp = mat === MAT.SNOW ? 1 + 0.3 * noise(Math.sin(u * TAU) * 7, 1, Math.cos(u * TAU) * 7) : 1; return at(u * TAU, y + Math.sign(c) * Math.pow(Math.abs(c), 0.7) * h * lp, 0.022 + Math.sign(s) * Math.pow(Math.abs(s), 0.7) * t * lp); }, { nu: hi ? 36 : 14, nv: hi ? 8 : 5, pal, mat, flag: fl, w: headW, uv: [10, 0.5], out: [HX, HY + 0.08, HZ] });
  // 冰晶：六棱尖柱，前高后低
  const N = 11; for (let i = 0; i < N; i++) {
    const th = i / N * TAU, big = i % 2 === 0, h = (big ? 0.2 : 0.125) * (0.82 + 0.3 * (0.5 + 0.5 * Math.cos(th))), r = big ? 0.043 : 0.032, b = at(th, 0.085, 0.022), up = V.norm([Math.sin(th) * 0.2, 1, -Math.cos(th) * 0.2]), ax = [Math.cos(th), 0, Math.sin(th)], az = V.cross(ax, up);
    m.surf((u, v) => { const a = (Math.round(u * 6) / 6) * TAU, k = v < 0.01 ? 0.72 : v < 0.65 ? 1 : 0.02, y = v < 0.01 ? -0.015 : v < 0.65 ? h * 0.55 : h; return V.add(V.add(b, V.mul(up, y)), V.add(V.mul(ax, Math.sin(a) * r * k), V.mul(az, Math.cos(a) * r * k * 0.8))); }, { nu: 6, vs: [0, 0.6, 1], pal: PAL.ICE, mat: MAT.GLOSS, flag: F.GLOW, w: headW, out: V.add(b, V.mul(up, h * 0.4)) });
  }
  const g0 = at(0, 0.05, 0.045); star(m, hi, (x, y, z) => [g0[0] + x, g0[1] + y, g0[2] - z], 0.05, 0.026, 0.016, { pal: PAL.GOLD, flag: F.GLOW, w: headW });
}

// ---------- 脸部 ----------
const rednose = (m, hi) => ball(m, [HX, HY - 0.042, HZ - 0.277], [0.05, 0.046, 0.044], { n: hi ? 20 : 10, nv: hi ? 12 : 6, pal: PAL.RED, mat: MAT.GLOSS, flag: F.GLOW, w: headW });
function shades(m, hi) {
  const P = (x, y, off) => headP(Math.asin(clamp(x / 0.262, -1, 1)), Math.asin(clamp(y / 0.236, -1, 1)), off), R = (a) => { const q = ((a / TAU * 5) % 1 + 1) % 1; return mix(0.056, 0.098, Math.pow(Math.abs(2 * q - 1), 1.15)); };
  for (const s of [-1, 1]) {
    const cx = s * 0.099, cy = -0.006, q = (a, k) => [cx + Math.sin(a) * R(a) * k, cy + Math.cos(a) * R(a) * k];
    m.surf((u, v) => { const [x, y] = q(u * TAU, v); return P(x, y, 0.03 + 0.008 * (1 - v * v)); }, { nu: hi ? 30 : 10, nv: hi ? 4 : 2, pal: PAL.COAL, mat: MAT.GLOSS, w: headW, out: [cx, HY, -0.1] });
    m.surf((u, v) => { const b = v * TAU, r = 0.0125, [x, y] = q(u * TAU, 1 + Math.cos(b) * r / 0.08); return P(x, y, 0.031 + Math.sin(b) * r); }, { nu: hi ? 40 : 10, nv: hi ? 6 : 4, pal: PAL.GOLD, mat: MAT.GLOSS, w: headW, out: P(cx, cy, 0.03) });
    const side = (a, y, off) => headP(a, Math.asin(y / 0.236), off); tube(m, [[...side(s * 0.72, 0.02, 0.03), 0.011], [...side(s * 1.05, 0.03, 0.034), 0.011], [...side(s * 1.45, 0.03, 0.036), 0.01]], { nu: hi ? 6 : 4, nv: hi ? 6 : 3, pal: PAL.GOLD, mat: MAT.GLOSS, w: headW, cap0: 1 });
  }
  tube(m, [[...P(-0.045, 0.012, 0.032), 0.01], [...P(0, 0.02, 0.036), 0.01], [...P(0.045, 0.012, 0.032), 0.01]], { nu: hi ? 6 : 4, nv: hi ? 5 : 2, pal: PAL.GOLD, mat: MAT.GLOSS, w: headW });
}
function beard(m, hi) {
  const C = [], add = (th, y, off, r) => { const p = headP(th, Math.asin(clamp(y / 0.24, -1, 1)), off); C.push([[p[0] - HX, p[1] - HY, p[2] - HZ], r]); };
  for (let i = -3; i <= 3; i++) add(i * 0.33, -0.185 + 0.0135 * i * i, 0.005, 0.056 - Math.abs(i) * 0.0055);
  for (let i = -3; i <= 3; i++) C.push([[i * 0.052, -0.255 + 0.009 * i * i, -0.205 + 0.006 * i * i], 0.052]);
  for (const [x, y, r] of [[-0.05, -0.31, 0.04], [0.05, -0.31, 0.04], [0, -0.345, 0.042]]) C.push([[x, y, -0.225], r]);
  const ms = []; for (const s of [-1, 1]) { const a = headP(s * 0.09, -0.36, 0.012), b = headP(s * 0.3, -0.42, 0.016), c = headP(s * 0.47, -0.36, 0.012); for (const [p, q, r0, r1] of [[a, b, 0.03, 0.026], [b, c, 0.026, 0.011]]) ms.push([V.sub(p, HEAD), V.sub(q, HEAD), r0, r1]); }
  const lump = (x, y, z) => 0.009 * noise(x * 24, y * 20, z * 24);
  const f = (X, Y, Z) => { const x = X - HX, y = Y - HY, z = Z - HZ; let d = 1; for (const [c, r] of C) d = S.un(d, S.sphere(x, y, z, c, r), 0.03); d = S.sub(d, S.ell(x, y, z, [0, -0.128, -0.26], [0.062, 0.036, 0.1]), 0.012); for (const [a, b, r0, r1] of ms) d = S.un(d, S.cap(x, y, z, a, b, r0, r1), 0.008); return d + lump(x, y, z); };
  const t = new Mesh(); t.sdf(f, { min: [-0.34, HY - 0.42, -0.36], max: [0.34, HY + 0.08, 0.02], res: hi ? 0.0185 : 0.032, pal: PAL.WHITE, mat: MAT.FUR, w: headW, uv: (u, v, p) => [p[0] * 9, p[1] * 7] });
  const keep = []; for (let i = 0; i < t.idx.length; i += 3) { let vis = false; for (let k = 0; k < 3; k++) { const j = t.idx[i + k] * 3; if (S.ell(t.pos[j] - HX, t.pos[j + 1] - HY, t.pos[j + 2] - HZ, [0, 0, 0], [0.255, 0.229, 0.236]) > 0) vis = true; } if (vis) keep.push(t.idx[i], t.idx[i + 1], t.idx[i + 2]); } t.idx = keep; m.append(t);
}

// ---------- 颈饰 ----------
const neckW = () => [[B.chest, 0.6], [B.neck, 0.4]];
function bells(m, hi) {
  const ring = (R, y, a, b, o) => m.surf((u, v) => { const th = u * TAU, q = v * TAU, c = Math.cos(q), s = Math.sin(q), r = R + c * b * (o.tw ? 1 + 0.14 * Math.cos(th * 16 + q * 2) : 1); return [Math.sin(th) * r * 1.06, y - 0.02 * Math.cos(th) + s * a, -Math.cos(th) * r * 0.98 + 0.002]; }, { nu: hi ? 40 : 16, nv: hi ? 9 : 5, w: neckW, out: [0, y, 0], ...o });
  ring(0.15, 1.035, 0.056, 0.05, { pal: PAL.RED, mat: MAT.FELT, uv: [8, 1.5] }); ring(0.163, 1.075, 0.014, 0.034, { pal: PAL.GOLD, mat: MAT.LEATHER, uv: [8, 0.3] }); ring(0.166, 0.996, 0.014, 0.034, { pal: PAL.GOLD, mat: MAT.LEATHER, uv: [8, 0.3] });
  const N = 9; for (let i = 0; i < N; i++) { const th = i / N * TAU, r = i ? 0.036 : 0.052, R = 0.2 + r * 0.62; bell(m, hi, [Math.sin(th) * R * 1.05, 1.022 - 0.02 * Math.cos(th) - r * 0.35, -Math.cos(th) * R * 0.98], r, neckW); }
}
function lights(m, hi) {
  const at = (th, y) => { const r = 0.207 - 1.6 * (y - 1.04) ** 2 * 10 * 0.4; return [Math.sin(th) * r * 1.07, y - 0.014 * Math.cos(th), -Math.cos(th) * r]; }, zz = (th) => 1.044 + 0.036 * Math.sin(th * 7);
  m.surf((u, v) => { const th = u * TAU, q = v * TAU, p = at(th, zz(th)), n = V.norm([p[0], 0, p[2]]); return [p[0] + n[0] * Math.cos(q) * 0.0085, p[1] + Math.sin(q) * 0.0085, p[2] + n[2] * Math.cos(q) * 0.0085]; }, { nu: hi ? 70 : 28, nv: hi ? 5 : 3, pal: PAL.GREEN, mat: MAT.LEATHER, w: neckW, uv: [12, 0.2], out: [0, 1.04, 0] });
  for (let i = 0; i < 14; i++) { const th = (i + 0.5) / 14 * TAU, p = at(th, zz(th) + (i % 2 ? 0.012 : -0.014)), n = V.norm([p[0], 0, p[2]]); bulb(m, hi, V.add(p, V.mul(n, 0.012)), 0.0235, i, neckW); }
  // 顺着围巾飘尾挂下来的几颗
  for (const [p, b, i] of [[[-0.158, 0.945, 0.222], B.tailA1, 1], [[-0.196, 0.875, 0.246], B.tailA2, 2], [[-0.19, 0.8, 0.254], B.tailA2, 3], [[-0.212, 0.725, 0.26], B.tailA3, 4], [[0.036, 0.94, -0.236], B.tailB1, 5], [[0.07, 0.865, -0.25], B.tailB1, 6], [[0.056, 0.79, -0.258], B.tailB2, 7]]) bulb(m, hi, p, 0.0225, i, on(b));
}

// ---------- 外套 ----------
export const plainBody = (m, hi, off, y0, y1, o) => m.surf((u, v) => { const th = u * TAU, y = mix(y0, y1, v); return torsoPlain(th, y, off + 0.004 * noise(Math.sin(th) * 3, y * 9, Math.cos(th) * 3)); }, { nu: hi ? 40 : 20, nv: hi ? 18 : 8, w: torsoW, out: [0, 0.7, 0], ...o });
const ribs = (m, hi, y0, y1, off, o, k = 34) => m.surf((u, v) => { const th = u * TAU, q = clamp(v), y = mix(y0, y1, q); return torsoPlain(th, y, off + 0.012 * Math.pow(Math.sin(Math.PI * clamp(q, 0.04, 0.96)), 0.5) + (hi ? 0.0035 * Math.cos(th * k) : 0) - (v < 0 || v > 1 ? 0.05 : 0)); }, { nu: hi ? k * 2 + 4 : 20, vs: hi ? [-0.01, 0, 0.12, 0.5, 0.88, 1, 1.01] : [-0.01, 0, 0.5, 1, 1.01], mat: MAT.KNIT, w: torsoW, uv: [12, 0.5], out: [0, (y0 + y1) / 2, 0], ...o });
export const plainSleeve = (hi, off, wrinkle, o) => { const m = new Mesh(); m.surf((u, v) => { const a = u * TAU, r = SR(v) + off + wrinkle * Math.sin(v * 62 + Math.sin(a) * 1.4) * ss(0.02, 0.1, v); return [Math.sin(a) * r, -v, -Math.cos(a) * r * 1.02]; }, { nu: hi ? 20 : 11, vs: (hi ? seq(17) : seq(8)).map((t) => mix(-0.095, 0.335, t)), w: armBones, out: [0, -0.1, 0], ...o }); return m; };
function sweater(m, hi) {
  plainBody(m, hi, 0.004, 0.43, 0.965, { pal: PAL.JACKET, mat: MAT.KNIT, flag: F.KNIT, uv: (u, v, p) => [u * 8, (p[1] - 0.43) / 0.175] });
  ribs(m, hi, 0.385, 0.45, 0.004, { pal: PAL.JACKET2 }); ribs(m, hi, 0.94, 1.03, 0.006, { pal: PAL.JACKET2 }, 24);
  bothArms(m, plainSleeve(hi, 0.006, 0.003, { pal: PAL.JACKET, mat: MAT.KNIT, flag: F.STRIPE, uv: (u, v) => [u * 4, v / 0.1075] }));
  // 胸前的毛毡圣诞树：三层 + 星星 + 会亮的小灯
  const at = (x, y, off) => torsoPlain(x / 0.215, y, off);
  for (const [y0, w0, h, k] of [[0.575, 0.092, 0.11, 0], [0.645, 0.075, 0.1, 1], [0.71, 0.056, 0.09, 2]]) m.surf((u, v) => { const x = u * 2 - 1, wd = w0 * (1 - Math.pow(v, 1.1)) + 0.004, e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x), 6)) * Math.max(0, 1 - Math.pow(Math.abs(2 * v - 1), 12)), 0.4); return at(x * wd, y0 + v * h - 0.008 * (1 - x * x) * (1 - v), 0.002 + (0.018 + k * 0.004) * e); }, { nu: hi ? 8 : 4, nv: hi ? 7 : 3, pal: k === 1 ? PAL.RED : PAL.GREEN, mat: MAT.FELT, w: torsoW, uv: [1, 1], out: [0, y0, 0.1] });
  star(m, hi, (x, y, z) => { const p = at(x, 0.815 + y, 0.02); return [p[0], p[1], p[2] - z]; }, 0.034, 0.016, 0.01, { pal: PAL.GOLD, flag: F.GLOW, w: torsoW });
  [[-0.058, 0.592], [0.0, 0.6], [0.058, 0.592], [-0.034, 0.662], [0.036, 0.664], [0.0, 0.732]].forEach(([x, y], i) => bulb(m, hi, at(x, y, 0.03), 0.0125, i, torsoW));
  for (const [x, y, i] of [[-0.14, 0.66, 0], [0.14, 0.66, 1], [-0.125, 0.8, 2], [0.125, 0.8, 0], [-0.13, 0.52, 1], [0.13, 0.52, 2]]) ball(m, at(x, y, 0.014), 0.023, { n: hi ? 10 : 6, lump: hi ? 0.2 : 0, lf: 5, pal: [PAL.RED, PAL.GOLD, PAL.WHITE][i], mat: MAT.FUR, w: torsoW });
}
function suit(m, hi) {
  plainBody(m, hi, 0.01, 0.42, 0.965, { pal: PAL.JACKET, mat: MAT.FELT, uv: [6, 3] });
  bothArms(m, plainSleeve(hi, 0.012, 0.005, { pal: PAL.JACKET, mat: MAT.FELT, uv: [3, 3] }));
  const fur = { pal: PAL.WHITE, mat: MAT.FUR, w: torsoW }, n = (a, b) => (hi ? 0.007 * noise(a, b, 4) : 0);
  const ring = (y, a, b, off, o = {}) => m.surf((u, v) => { const th = u * TAU, q = v * TAU, p = torsoPlain(th, y, off + Math.cos(q) * b + n(Math.sin(th) * 8 + q, Math.cos(th) * 8)); p[1] += Math.sin(q) * a; return p; }, { nu: hi ? 40 : 18, nv: hi ? 8 : 5, uv: [9, 1.2], out: [0, y, 0], ...fur, ...o });
  ring(0.415, 0.045, 0.03, 0.012); ring(0.985, 0.045, 0.034, 0.018, { w: () => [[B.chest, 1]] });
  m.surf((u, v) => { const x = u * 2 - 1, y = mix(0.44, 0.96, v), e = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x), 4)), 0.5); return torsoPlain(x * 0.19 + n(y * 30, x) * 1.5, y, -0.004 + 0.034 * e); }, { nu: hi ? 8 : 4, nv: hi ? 16 : 7, uv: [1, 6], out: [0, 0.7, 0.3], ...fur });
  ring(0.625, 0.036, 0.012, 0.026, { pal: PAL.COAL, mat: MAT.LEATHER, uv: [6, 0.4] });
  m.surf((u, v) => { const a = u * TAU, b = v * TAU, s = Math.sin(a), c = Math.cos(a), k = Math.pow(Math.abs(s) ** 6 + Math.abs(c) ** 6, -1 / 6), r = 1 + Math.cos(b) * 0.2, p = torsoPlain(s * k * r * 0.26, 0.625, 0.05 + Math.sin(b) * 0.009); return [p[0], 0.625 + c * k * r * 0.045, p[2]]; }, { nu: hi ? 24 : 8, nv: hi ? 6 : 4, pal: PAL.GOLD, mat: MAT.METAL, w: () => torsoW([0, 0.625, 0]), out: torsoPlain(0, 0.625, 0.05) });
  for (const y of [0.735, 0.84]) ball(m, torsoPlain(0, y, 0.034), [0.021, 0.021, 0.012], { n: hi ? 10 : 6, pal: PAL.COAL, mat: MAT.GLOSS, w: torsoW });
}

// ---------- 背饰 ----------
function canes(m, hi) {
  const a = new Mesh(), P = [[-0.25, 0.4, 0.175], [-0.13, 0.6, 0.195], [0.0, 0.8, 0.205], [0.12, 0.98, 0.215], [0.25, 1.17, 0.225], [0.325, 1.28, 0.23], [0.4, 1.335, 0.23], [0.475, 1.3, 0.23], [0.49, 1.215, 0.225], [0.455, 1.15, 0.22]];
  tube(a, P.map((p) => [...p, 0.034]), { nu: hi ? 12 : 7, vs: [0, ...(hi ? seq(34) : seq(16)).map((v) => 0.008 + v * 0.984), 1], cap0: 1, pal: PAL.SNOW, mat: MAT.CANDY, w: on(B.chest), uv: (u, v) => [v * 9 + u, 0] });
  m.append(a); m.append(a, (p, n) => [[-p[0], p[1], p[2] + 0.03], [-n[0], n[1], n[2]]]);
}
function sack(m, hi) {
  bag(m, hi, true); const w = on(B.bag);
  const box = (c, h, ry, rz, pal, rib) => {
    const cy = Math.cos(ry), sy = Math.sin(ry), cz = Math.cos(rz), sz = Math.sin(rz), T = (x, y, z) => { [x, y] = [x * cz - y * sz, x * sz + y * cz]; [x, z] = [x * cy + z * sy, -x * sy + z * cy]; return [c[0] + x, c[1] + y, c[2] + z]; };
    const rb = (k, o) => m.surf((u, v) => { const q = u * TAU, b = (v - 0.5) * Math.PI, e = (s) => Math.sign(s) * Math.pow(Math.abs(s), 0.28); return T(e(Math.sin(q)) * e(Math.cos(b)) * h[0] * k[0], e(Math.sin(b)) * h[1] * k[1], -e(Math.cos(q)) * e(Math.cos(b)) * h[2] * k[2]); }, { us: (hi ? [0, 0.08, 0.125, 0.17, 0.25, 0.33, 0.375, 0.42, 0.5, 0.58, 0.625, 0.67, 0.75, 0.83, 0.875, 0.92, 1] : [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1]), vs: hi ? [0, 0.12, 0.25, 0.5, 0.75, 0.88, 1] : [0, 0.25, 0.75, 1], mat: MAT.GLOSS, w, out: c, uv: [1, 1], ...o });
    rb([1, 1, 1], { pal }); rb([0.24, 1.05, 1.05], { pal: rib }); rb([1.05, 1.05, 0.24], { pal: rib }); for (const s of [-1, 1]) ball(m, T(s * 0.022, h[1] + 0.014, 0), [0.024, 0.015, 0.014], { n: hi ? 8 : 5, pal: rib, mat: MAT.GLOSS, w });
  };
  box([-0.078, 0.965, 0.265], [0.058, 0.058, 0.055], 0.5, 0.28, PAL.RED, PAL.GOLD); box([0.075, 0.955, 0.3], [0.05, 0.062, 0.05], -0.35, -0.22, PAL.GREEN, PAL.WHITE);
  tube(m, [[0.0, 0.88, 0.25, 0.017], [0.005, 1.0, 0.245, 0.017], [0.01, 1.07, 0.245, 0.017], [0.035, 1.115, 0.245, 0.017], [0.072, 1.1, 0.245, 0.017], [0.078, 1.055, 0.245, 0.017]], { nu: hi ? 8 : 5, nv: hi ? 14 : 7, pal: PAL.SNOW, mat: MAT.CANDY, w, uv: (u, v) => [v * 6 + u, 0] });
}
function wings(m, hi) {
  const a = new Mesh(), w = on(B.wingR), arc = curve([[0, 0.055, 0.86, 0.2], [1, 0.15, 1.0, 0.255], [2, 0.27, 1.1, 0.285], [3, 0.4, 1.135, 0.295]]);
  const feather = (s, len, ang, wd, dz, pal) => {
    const b = arc(s * 3), d = [Math.cos(ang), Math.sin(ang), 0.1], sd = [-Math.sin(ang), Math.cos(ang), 0];
    a.surf((u, v) => { const q = u * TAU, t = clamp(v), wv = wd * Math.pow(Math.sin(Math.PI * clamp(0.1 + 0.88 * Math.pow(t, 0.75), 0, 1)), 0.6), x = Math.sin(q), c = Math.cos(q); return [b[0] + d[0] * t * len + sd[0] * x * wv, b[1] + d[1] * t * len + sd[1] * x * wv - 0.03 * t * t, b[2] + dz + d[2] * t * len + c * 0.011 * (1 - 0.5 * t) + 0.05 * t * t * 0.6]; }, { nu: hi ? 8 : 5, vs: hi ? [0, 0.15, 0.35, 0.55, 0.75, 0.88, 0.96, 1] : [0, 0.35, 0.75, 1], pal, mat: MAT.FELT, w, uv: [1, 2], out: [b[0] + d[0] * len / 2, b[1] + d[1] * len / 2, b[2] + dz] });
  };
  const n = hi ? 9 : 6; for (let i = 0; i < n; i++) { const s = i / (n - 1); feather(0.12 + s * 0.88, mix(0.2, 0.36, Math.pow(s, 0.8)), mix(-1.5, -0.32, s), hi ? 0.042 : 0.056, 0, PAL.WHITE); }
  const k = hi ? 7 : 4; for (let i = 0; i < k; i++) { const s = i / (k - 1); feather(0.1 + s * 0.86, mix(0.12, 0.2, s), mix(-1.45, -0.2, s), hi ? 0.042 : 0.06, 0.018, PAL.SNOW); feather(0.1 + s * 0.86, mix(0.12, 0.2, s), mix(-1.45, -0.2, s), hi ? 0.042 : 0.06, -0.018, PAL.SNOW); }
  tube(a, [0, 0.2, 0.45, 0.7, 0.9, 1].map((s, i) => { const p = arc(s * 3); return [p[0], p[1], p[2], [0.028, 0.036, 0.042, 0.04, 0.032, 0.018][i]]; }), { nu: hi ? 10 : 6, nv: hi ? 12 : 6, pal: PAL.WHITE, mat: MAT.FUR, w, uv: [2, 5], cap0: 1 });
  bothSides(m, a);
}

// ---------- 鞋 ----------
const X = LEG.x;
const shoe = (m, hi, f, o) => m.sdf(f, { min: [X - 0.12, -0.02, -0.24], max: [X + 0.12, 0.27, 0.17], res: hi ? 0.0195 : 0.03, w: footW, uv: (u, v, p) => [p[2] * 7 + p[0] * 4, p[1] * 7], ...o });
function bunny(m, hi) {
  const a = new Mesh(), w = footW;
  shoe(a, hi, (x, y, z) => { x -= X; const d = S.un(S.ell(x, y, z, [0, 0.075, -0.085], [0.09, 0.075, 0.108]), S.un(S.ell(x, y, z, [0, 0.07, 0.035], [0.078, 0.07, 0.085]), S.cap(x, y, z, [0, 0.09, 0.022], [0, 0.17, 0.006], 0.066, 0.07), 0.05), 0.05); return S.sub(d, y - 0.016, 0.01); }, { pal: PAL.WHITE, mat: MAT.FUR });
  sole(a, hi); bootCuff(a, hi, PAL.PINK, 0.192);
  for (const s of [-1, 1]) {
    const c = [X + s * 0.036, 0.13, -0.09], T = [X + s * 0.075, 0.262, -0.055], ear = (k, dz, o) => a.surf((u, v) => { const q = u * TAU, b = v, p = V.lerp(c, T, b), r = Math.pow(Math.sin(Math.PI * clamp(0.12 + 0.86 * b)), 0.65) * 0.028 * k; return [p[0] + Math.sin(q) * r, p[1] + 0.02 * Math.sin(b * 3), p[2] + 0.03 * b * b - Math.cos(q) * r * 0.45 + dz]; }, { nu: hi ? 10 : 6, vs: hi ? [0.04, 0.2, 0.4, 0.6, 0.8, 0.93, 1] : [0.05, 0.4, 0.8, 1], w: () => [[B.footR, 1]], uv: [1, 2], out: V.lerp(c, T, 0.5), ...o });
    ear(1, 0, { pal: PAL.WHITE, mat: MAT.FUR }); ear(0.6, -0.008, { pal: PAL.PINK, mat: MAT.FELT });
    ball(a, [X + s * 0.04, 0.094, -0.173], [0.0105, 0.0145, 0.009], { n: hi ? 8 : 5, pal: PAL.COAL, mat: MAT.GLOSS, w });
  }
  ball(a, [X, 0.076, -0.194], [0.015, 0.011, 0.01], { n: hi ? 8 : 5, pal: PAL.PINK, mat: MAT.GLOSS, w }); ball(a, [X, 0.09, 0.125], 0.036, { n: hi ? 12 : 7, lump: hi ? 0.16 : 0, lf: 5, pal: PAL.WHITE, mat: MAT.FUR, w });
  bothSides(m, a);
}
function curly(m, hi) {
  const a = new Mesh(), w = footW;
  shoe(a, hi, (x, y, z) => { x -= X; const d = S.un(S.cap(x / 1.04, y, z, [0, 0.062, -0.085], [0, 0.062, 0.04], 0.06, 0.056), S.cap(x, y, z, [0, 0.09, 0.022], [0, 0.18, 0.006], 0.062, 0.066), 0.05); return S.sub(d, y - 0.018, 0.01); }, { pal: PAL.GREEN, mat: MAT.FELT }); sole(a, hi);
  tube(a, [[X, 0.062, -0.1, 0.055], [X, 0.058, -0.16, 0.047], [X, 0.075, -0.215, 0.037], [X, 0.125, -0.247, 0.03], [X, 0.18, -0.232, 0.025], [X, 0.202, -0.185, 0.02], [X, 0.18, -0.15, 0.014]], { nu: hi ? 12 : 7, nv: hi ? 16 : 8, pal: PAL.GREEN, mat: MAT.FELT, w: on(B.footR), uv: [2, 3] });
  bell(a, hi, [X, 0.158, -0.14], 0.028, on(B.footR));
  const zig = (u) => { const f = (u * 7) % 1; return 1 - Math.abs(2 * f - 1); };
  for (const s of [0, 1]) a.surf((u, v) => { const th = u * TAU, y = mix(0.232, 0.178 - 0.05 * zig(u), v), r = 0.082 + 0.012 * Math.sin(Math.PI * v) + 0.01 * v - s * 0.008; return [X + Math.sin(th) * r, y, 0.006 - Math.cos(th) * r]; }, { nu: hi ? 42 : 14, nv: hi ? 4 : 2, pal: PAL.RED, mat: MAT.FELT, w, uv: [4, 0.6], flip: !!s, out: [X, 0.2, 0.006] });
  a.surf((u, v) => { const th = u * TAU, b = v * TAU; return [X + Math.sin(th) * (0.078 + Math.cos(b) * 0.013), 0.23 + Math.sin(b) * 0.013, 0.006 - Math.cos(th) * (0.078 + Math.cos(b) * 0.013)]; }, { nu: hi ? 24 : 12, nv: hi ? 6 : 4, pal: PAL.GOLD, mat: MAT.FELT, w, uv: [4, 0.4], out: [X, 0.23, 0.006] });
  bothSides(m, a);
}
function skates(m, hi) {
  const a = new Mesh(), w = footW;
  shoe(a, hi, (x, y, z) => { x -= X; const d = S.un(S.cap(x / 1.04, y, z, [0, 0.1, -0.082], [0, 0.1, 0.036], 0.054, 0.052), S.cap(x, y, z, [0, 0.12, 0.02], [0, 0.185, 0.006], 0.065, 0.075), 0.045); return S.sub(d, y - 0.062, 0.01); }, { pal: PAL.WHITE, mat: MAT.LEATHER });
  bootCuff(a, hi, PAL.BOOTCUFF, 0.198);
  // 底板 + 冰刀（最低点离地约 8 毫米）
  a.surf((u, v) => { const q = u * TAU, s = Math.sin(q), c = Math.cos(q), r = v < 0 || v > 1 ? 0.02 : 0.054, zc = c > 0 ? -0.082 : 0.036; return [X + r * 1.05 * Math.sign(s) * Math.pow(Math.abs(s), 0.82), mix(0.05, 0.07, clamp(v)), zc - c * r]; }, { nu: hi ? 24 : 12, vs: [-0.01, 0, 1, 1.01], pal: PAL.COAL, mat: MAT.GLOSS, w, out: [X, 0.06, -0.02] });
  const bl = (x0, z0, z1, y0, y1, o) => a.surf((u, v) => { const q = u * TAU, e = (s) => Math.sign(s) * Math.pow(Math.abs(s), 0.3), k = v < 0 || v > 1 ? 0.3 : 1, z = mix(z0, z1, 0.5 - 0.5 * e(Math.cos(q)) * k), y = mix(y0, y1, clamp(v)); return [X + e(Math.sin(q)) * x0 * k, y + (o.toe ? 0.034 * ss(-0.1, -0.185, z) * (1 - v) : 0), z]; }, { us: [0, 0.06, 0.125, 0.19, 0.25, 0.31, 0.375, 0.44, 0.5, 0.56, 0.625, 0.69, 0.75, 0.81, 0.875, 0.94, 1], vs: [-0.01, 0, 1, 1.01], pal: PAL.ICE, mat: MAT.METAL, w, out: [X, (y0 + y1) / 2, (z0 + z1) / 2], ...o });
  // 刀身沿 z 方向分段，前端上翘
  a.surf((u, v) => { const z = mix(-0.185, 0.105, v), q = u * TAU, up = 0.045 * Math.pow(ss(-0.12, -0.19, z), 1.2), h = 0.011 * (1 - 0.6 * ss(-0.16, -0.185, z)), e = (s) => Math.sign(s) * Math.pow(Math.abs(s), 0.35); return [X + e(Math.sin(q)) * 0.0085, 0.021 + up - e(Math.cos(q)) * h, z]; }, { nu: 8, nv: hi ? 14 : 6, pal: PAL.ICE, mat: MAT.METAL, w, out: [X, 0.025, -0.04] });
  bl(0.013, -0.12, -0.06, 0.026, 0.054, {}); bl(0.013, 0.02, 0.075, 0.026, 0.054, {});
  if (hi) for (let i = 0; i < 4; i++) { const y = 0.152 + i * 0.013, z = -0.105 + i * 0.022; tube(a, [[X - 0.03, y - 0.004, z + 0.01, 0.006], [X, y + 0.006, z - 0.004, 0.006], [X + 0.03, y - 0.004, z + 0.01, 0.006]], { nu: 5, nv: 4, pal: PAL.RED, mat: MAT.KNIT, w, cap0: 1 }); }
  bothSides(m, a);
}

/** id → [造型函数, 替换掉的公共部件（烘焙遮蔽时不参与）] */
export const OUTFITS = {
  santa: [santa, ['hat']], tree: [tree, ['hat']], crown: [crown, ['hat']], rednose: [rednose, ['nose']], shades: [shades, []], beard: [beard, []],
  bells: [bells, ['scarf']], lights: [lights, []], sweater: [sweater, ['coat', 'trim']], suit: [suit, ['coat', 'trim']],
  canes: [canes, []], sack: [sack, ['bag']], wings: [wings, []], bunny: [bunny, ['boots']], curly: [curly, ['boots']], skates: [skates, ['boots']],
};
