// 玩具雪球武器、手中雪球与 KO 雪人。武器空间：原点在右手握把，枪口朝 -Z，+Y 朝上。
import { Mesh, V, S, TAU, clamp, mix, ss, curve, noise, xform } from './geo.mjs';
import { PAL, MAT } from '../rig.js';

const spow = (s, k) => Math.sign(s) * Math.pow(Math.abs(s), k), seq = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);
/** 绕 Z 轴的旋转体：prof=[[z,r]...] 折线（重复点产生硬边） */
const lathe = (m, prof, o) => { const { cx = 0, cy = 0 } = o, n = prof.length - 1; m.surf((u, v) => { const k = clamp(v) * n, i = Math.min(n - 1, Math.floor(k + 1e-6)), t = k - i, z = mix(prof[i][0], prof[i + 1][0], t), r = mix(prof[i][1], prof[i + 1][1], t) * (o.lump ? 1 + o.lump * noise(Math.sin(u * TAU) * 5, z * 40, Math.cos(u * TAU) * 5) : 1), a = u * TAU; return [cx + Math.sin(a) * r, cy + Math.cos(a) * r, z]; }, { nu: o.nu || 18, vs: seq(n), uv: o.spiral ? (u, v, p) => [u * o.spiral[0] + p[2] * o.spiral[1], v] : (u, v, p) => [u * 3, p[2] * 6], ...o, out: [cx, cy, (prof[0][0] + prof[n][0]) / 2] }); };
/** 圆角剖面：把折线的拐角磨圆 */
let LO = false;
const round = (P, r = 0.006, k = 1) => { if (LO) return P; const o = [P[0]]; for (let i = 1; i < P.length - 1; i++) { const a = P[i - 1], b = P[i], c = P[i + 1], la = Math.hypot(a[0] - b[0], a[1] - b[1]), lc = Math.hypot(c[0] - b[0], c[1] - b[1]), q = Math.min(r, la / 2.1, lc / 2.1), p0 = [b[0] + (a[0] - b[0]) / la * q, b[1] + (a[1] - b[1]) / la * q], p1 = [b[0] + (c[0] - b[0]) / lc * q, b[1] + (c[1] - b[1]) / lc * q]; for (let j = 0; j <= k; j++) { const t = j / k; o.push([(1 - t) ** 2 * p0[0] + 2 * t * (1 - t) * b[0] + t * t * p1[0], (1 - t) ** 2 * p0[1] + 2 * t * (1 - t) * b[1] + t * t * p1[1]]); } } o.push(P[P.length - 1]); return o; };
const ball = (m, c, r, o) => { const R = Array.isArray(r) ? r : [r, r, r]; m.surf((u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI, k = o.lump ? 1 + o.lump * noise(Math.sin(a) * Math.cos(b) * o.lf + c[0] * 9, Math.sin(b) * o.lf + c[1] * 7, Math.cos(a) * Math.cos(b) * o.lf + c[2] * 9) : 1; return [c[0] + Math.sin(a) * Math.cos(b) * R[0] * k, c[1] + Math.sin(b) * R[1] * k, c[2] - Math.cos(a) * Math.cos(b) * R[2] * k]; }, { nu: o.n || 10, nv: o.nv || Math.max(4, ((o.n || 10) * 0.6) | 0), uv: [3, 1.5], ...o, out: c }); };
/** 沿路径的圆角截面：P=[[x,y,z,半宽,半高]...] */
const sweep = (m, P, o) => { const c = curve(P.map((p, i) => [i, ...p])), n = P.length - 1, at = (t) => c(clamp(t) * n); m.surf((u, v) => { const t = clamp(v), p = at(t), T = V.norm(V.sub(at(t + 0.02), at(t - 0.02))), side = V.norm(V.sub([1, 0, 0], V.mul(T, T[0]))), up = V.cross(T, side), a = u * TAU, e = v > 1 ? 0.02 : v < 0 ? 0.02 : o.cap && (v > 0.985 || v < 0.015) ? 0.86 : 1, k = o.sq || 0.8, w = o.wave ? 1 + o.wave * Math.max(0, Math.sin(t * TAU * 3.5)) * Math.max(0, -Math.cos(a)) : 1; return V.add(p, V.add(V.mul(side, spow(Math.sin(a), k) * p[3] * e * w), V.mul(up, spow(Math.cos(a), k) * p[4] * e * w))); }, { nu: o.nu || 12, vs: LO ? [-0.01, ...seq(o.nv || 4), 1.01] : [-0.01, 0, 0.015, ...seq(o.nv || 10).slice(1, -1), 0.985, 1, 1.01], uv: [1.5, 3], ...o, out: at(0.5) }); };
const torus = (m, c, R, r, o) => m.surf((u, v) => { const a = u * TAU, b = v * TAU, n = o.lump ? 1 + o.lump * noise(Math.sin(a) * o.lf, Math.cos(a) * o.lf, b * 1.3) : 1, q = R + Math.cos(b) * r * n; return [c[0] + Math.sin(a) * q, c[1] + Math.cos(a) * q, c[2] + Math.sin(b) * r * n * (o.wz || 1)]; }, { nu: o.nu || 18, nv: o.nv || 6, uv: [6, 1], ...o, out: c });
/** 丝带蝴蝶结，朝 +Y */
const bow = (m, c, s, hi, pal = PAL.TINT) => {
  const band = (path, w, o = {}) => m.surf((u, v) => { const p = path(v), q = path(v + 0.01), T = V.norm(V.sub(q, path(v - 0.01))), n = V.norm(V.cross([0, 0, 1], T)), a = u * TAU, W = w * (o.taper ? o.taper(v) : 1); return V.add(c, V.add(V.add(p, [0, 0, spow(Math.sin(a), 0.5) * W]), V.mul(n, Math.cos(a) * 0.0045 * s))); }, { nu: hi ? 6 : 4, nv: hi ? 13 : 6, pal, mat: MAT.FELT, uv: [1, 3], out: V.add(c, path(0.5)) });
  for (const k of [-1, 1]) {
    band((t) => [k * s * (0.012 + 0.15 * Math.sin(Math.PI * t)), s * (0.012 + 0.055 * Math.sin(Math.PI * t) + 0.062 * Math.sin(TAU * t)), 0], 0.036 * s, { taper: (t) => 0.55 + 0.6 * Math.sin(Math.PI * clamp(t)) });
    band((t) => [k * s * (0.01 + 0.14 * t), s * (0.012 - 0.06 * t - 0.05 * t * t + 0.018 * Math.sin(t * 6)), 0.03 * s * t], 0.03 * s, { taper: (t) => 0.6 + 0.5 * clamp(t) });
  }
  ball(m, V.add(c, [0, 0.016 * s, 0]), [0.026 * s, 0.026 * s, 0.032 * s], { n: hi ? 10 : 6, pal, mat: MAT.FELT });
};
const holly = (m, c, s, N, hi) => { const n = V.norm(N), t = V.norm(V.cross(Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [0, 0, 1], n)), b = V.cross(n, t), W = (x, y, z) => V.add(c, V.add(V.add(V.mul(t, x * s), V.mul(b, y * s)), V.mul(n, z * s))); for (const a of [0.9, -0.9]) m.surf((u, v) => { const x = (u - 0.5) * 2, w = 0.034 * Math.sin(Math.PI * Math.pow(v, 0.8)) * (1 + 0.22 * Math.cos(v * 18.8)), X = x * w, Y = v * 0.085; return W(X * Math.cos(a) + Y * Math.sin(a), -X * Math.sin(a) + Y * Math.cos(a), 0.012 + 0.01 * (1 - x * x)); }, { nu: hi ? 4 : 2, nv: hi ? 8 : 4, pal: PAL.GREEN, mat: MAT.FELT, out: V.sub(c, n) }); for (const [x, y] of [[-0.013, 0], [0.013, 0.004], [0, -0.016]]) ball(m, W(x, y, 0.018), 0.0125 * s, { n: hi ? 8 : 5, pal: PAL.RED, mat: MAT.GLOSS }); };
/** 堆在仓里的小雪球：uv.x 存序号，剩余弹量低于序号时着色器收起 */
const ammo = (m, P, r, hi, o = {}) => P.forEach((p, i) => ball(m, p, r * (0.93 + 0.12 * ((i * 7) % 5) / 5), { n: hi ? 7 : 5, nv: hi ? 5 : 3, pal: PAL.SNOW, mat: MAT.SNOW, flag: 5, uv: () => [o.t ? o.t(i) : (i + 0.5) / P.length, 0], lump: 0.1, lf: 3 }));

function pistol(hi) {
  const m = new Mesh(), g = new Mesh(), Y = 0.088, nu = hi ? 20 : 10;
  // 圆滚滚的枪身
  lathe(m, round([[0.088, 0], [0.086, 0.022], [0.06, 0.046], [0.0, 0.055], [-0.07, 0.052], [-0.118, 0.04], [-0.12, 0]], 0.02, 3), { cy: Y, nu, pal: PAL.RED, mat: MAT.GLOSS });
  // 红白条纹炮管、金环、喇叭口
  lathe(m, [[-0.11, 0.036], [-0.18, 0.036], [-0.25, 0.036], [-0.3, 0.036]], { cy: Y, nu, pal: PAL.SNOW, mat: MAT.CANDY, spiral: [2, 11] });
  lathe(m, round([[-0.1, 0.03], [-0.1, 0.049], [-0.128, 0.049], [-0.128, 0.034]], 0.006), { cy: Y, nu, pal: PAL.GOLD, mat: MAT.METAL });
  lathe(m, round([[-0.285, 0.034], [-0.285, 0.044], [-0.325, 0.06], [-0.347, 0.062], [-0.347, 0.044], [-0.315, 0.03], [-0.3, 0.0]], 0.006), { cy: Y, nu, pal: PAL.GOLD, mat: MAT.METAL });
  lathe(m, round([[0.082, 0.0], [0.082, 0.02], [0.108, 0.024], [0.118, 0.014], [0.12, 0]], 0.005), { cy: Y, nu: hi ? 12 : 7, pal: PAL.GOLD, mat: MAT.METAL });
  // 握把、扳机
  sweep(m, [[0, 0.055, 0.012, 0.027, 0.04], [0, 0.0, 0.012, 0.026, 0.034], [0, -0.055, 0.034, 0.029, 0.036], [0, -0.078, 0.042, 0.03, 0.037]], { nu: hi ? 14 : 8, nv: hi ? 10 : 5, wave: 0.12, pal: PAL.WOOD, mat: MAT.WOOD });
  m.surf((u, v) => { const a = -0.5 + v * 3.9, b = u * TAU, R = 0.032, r = 0.0062; return [Math.sin(b) * r, 0.03 - Math.cos(a) * (R + Math.cos(b) * r) * 0.8, -0.05 - Math.sin(a) * (R + Math.cos(b) * r)]; }, { nu: 6, nv: hi ? 14 : 7, pal: PAL.GOLD, mat: MAT.METAL, out: [0, 0.03, -0.05] });
  sweep(m, [[0, 0.045, -0.04, 0.007, 0.007], [0, 0.028, -0.046, 0.007, 0.006], [0, 0.014, -0.058, 0.006, 0.005]], { nu: 6, nv: 4, pal: PAL.GREEN, mat: MAT.GLOSS });
  // 雪球水晶仓
  const c = [0, Y + 0.108, -0.01];
  lathe(m, round([[0, 0.02], [0, 0.05], [0.018, 0.053], [0.03, 0.045], [0.03, 0]], 0.006), { nu, pal: PAL.GOLD, mat: MAT.METAL, xf: (p, n) => [[p[0], Y + 0.036 + p[2], c[2] + p[1]], [n[0], n[2], n[1]]] });
  ball(m, [0, c[1] + 0.076, c[2]], [0.016, 0.014, 0.016], { n: hi ? 10 : 6, pal: PAL.GOLD, mat: MAT.METAL });
  const P = []; for (const [y, r, n] of [[-0.036, 0.03, 5], [-0.004, 0.038, 5], [0.03, 0.022, 3]]) for (let i = 0; i < n; i++) { const a = i / n * TAU + y * 40; P.push([c[0] + Math.sin(a) * r, c[1] + y, c[2] + Math.cos(a) * r]); }
  ammo(m, P.slice(0, 12), 0.021, hi); ball(g, c, 0.072, { n: hi ? 20 : 10, nv: hi ? 12 : 6, pal: PAL.ICE, mat: MAT.GLASS });
  if (hi) holly(m, [0.052, Y + 0.012, 0.016], 0.62, [1, 0.25, 0], hi);
  return [m, g];
}

function rifle(hi) {
  const m = new Mesh(), g = new Mesh(), Y = 0.085, nu = hi ? 16 : 9;
  // 木托（弧形枪托 + 贴腮）与握把
  sweep(m, [[0, 0.078, 0.03, 0.034, 0.046], [0, 0.06, 0.1, 0.031, 0.041], [0, 0.038, 0.17, 0.036, 0.057], [0, 0.028, 0.245, 0.041, 0.078]], { nu: hi ? 16 : 8, nv: hi ? 10 : 5, cap: true, pal: PAL.WOOD, mat: MAT.WOOD });
  sweep(m, [[0, 0.03, 0.238, 0.044, 0.081], [0, 0.0285, 0.252, 0.046, 0.084], [0, 0.027, 0.266, 0.043, 0.08]], { nu: hi ? 16 : 8, nv: 2, cap: true, pal: PAL.COPPER, mat: MAT.METAL });
  sweep(m, [[0, 0.05, 0.0, 0.024, 0.034], [0, 0.0, 0.01, 0.024, 0.03], [0, -0.055, 0.034, 0.027, 0.033], [0, -0.072, 0.04, 0.027, 0.034]], { nu: hi ? 12 : 7, nv: hi ? 8 : 4, wave: 0.12, pal: PAL.WOOD, mat: MAT.WOOD });
  // 铜机匣：圆筒 + 散热环
  lathe(m, round([[0.05, 0], [0.05, 0.045], [0.02, 0.06], [-0.17, 0.06], [-0.19, 0.046], [-0.19, 0]], 0.014), { cy: Y, nu, pal: PAL.COPPER, mat: MAT.METAL });
  for (const z of [0.012, -0.03, -0.155]) torus(m, [0, Y, z], 0.06, 0.0075, { nu, nv: hi ? 6 : 4, pal: PAL.GOLD, mat: MAT.METAL });
  // 条纹护木 + 炮管 + 铜喇叭口
  lathe(m, round([[-0.185, 0], [-0.185, 0.04], [-0.2, 0.05], [-0.42, 0.044], [-0.43, 0.032], [-0.43, 0]], 0.006), { cy: Y, nu, pal: PAL.SNOW, mat: MAT.CANDY, spiral: [2, 8] });
  lathe(m, [[-0.42, 0.029], [-0.56, 0.029]], { cy: Y, nu: hi ? 14 : 8, pal: PAL.COPPER, mat: MAT.METAL });
  for (const z of [-0.3, -0.435, -0.5]) torus(m, [0, Y, z], z === -0.3 ? 0.048 : 0.031, z === -0.3 ? 0.008 : 0.009, { nu, nv: hi ? 6 : 4, pal: PAL.GOLD, mat: MAT.METAL });
  lathe(m, round([[-0.52, 0.029], [-0.555, 0.036], [-0.61, 0.052], [-0.655, 0.09], [-0.67, 0.093], [-0.662, 0.078], [-0.61, 0.038], [-0.56, 0.0]], 0.008), { cy: Y, nu: hi ? 22 : 10, pal: PAL.COPPER, mat: MAT.METAL });
  // 雪弹鼓：轴向 X，雪球一圈，中心雪花铜盖
  const D = [0, -0.012, -0.118], R = 0.102, xf = (p, n) => [[p[2] + D[0], p[1] + D[1], D[2] + p[0]], [n[2], n[1], n[0]]];
  const P = []; for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; P.push([D[0], D[1] + Math.cos(a) * 0.066, D[2] + Math.sin(a) * 0.066]); }
  ammo(m, P, 0.028, hi); lathe(g, round([[-0.042, 0], [-0.042, R - 0.004], [0.042, R - 0.004], [0.042, 0]], 0.014, 3), { nu: hi ? 24 : 12, xf, pal: PAL.ICE, mat: MAT.GLASS });
  for (const s of [-1, 1]) lathe(m, round([[s * 0.034, 0.034], [s * 0.05, 0.034], [s * 0.06, 0.02], [s * 0.06, 0]], 0.005), { nu: hi ? 12 : 7, xf, pal: PAL.COPPER, mat: MAT.METAL });
  for (const s of [-1, 1]) m.surf((u, v) => { const a = u * TAU, b = v * TAU, q = R - 0.003 + Math.cos(b) * 0.008; return [D[0] + s * 0.042 + Math.sin(b) * 0.008, D[1] + Math.cos(a) * q, D[2] + Math.sin(a) * q]; }, { nu: hi ? 24 : 12, nv: 4, pal: PAL.COPPER, mat: MAT.METAL, out: [s * 0.042, D[1], D[2]] });
  if (hi) for (const s of [-1, 1]) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; sweep(m, [[s * 0.049, D[1] + Math.cos(a) * 0.03, D[2] + Math.sin(a) * 0.03, 0.005, 0.0055], [s * 0.049, D[1] + Math.cos(a) * 0.095, D[2] + Math.sin(a) * 0.095, 0.005, 0.0055]], { nu: 4, nv: 1, flag: 6, pal: PAL.COPPER, mat: MAT.METAL }); }
  // 星星准星、摇柄、蝴蝶结
  m.surf((u, v) => { const a = u * TAU, r = (0.022 + 0.011 * Math.cos(a * 5)) * Math.sin(Math.PI * clamp(v, 0.0, 1)), z = Math.cos(Math.PI * v) * 0.007; return [Math.sin(a) * r, Y + 0.1 + Math.cos(a) * r, -0.64 + z]; }, { nu: hi ? 20 : 10, nv: 4, pal: PAL.GOLD, mat: MAT.METAL, out: [0, Y + 0.1, -0.64] });
  torus(m, [0, Y + 0.09, 0.0], 0.022, 0.006, { nu: hi ? 12 : 8, nv: 5, pal: PAL.GOLD, mat: MAT.METAL }); sweep(m, [[0, Y + 0.05, 0, 0.006, 0.006], [0, Y + 0.068, 0, 0.006, 0.006]], { nu: 6, nv: 1, pal: PAL.GOLD, mat: MAT.METAL });
  bow(m, [0, Y + 0.056, -0.245], 0.62, hi);
  return [m, g];
}

function rocket(hi) {
  const m = new Mesh(), g = new Mesh(), Y = 0.165, nu = hi ? 22 : 11, R = 0.104;
  lathe(m, [[0.33, R], [0.2, R], [0.05, R], [-0.1, R], [-0.25, R], [-0.4, R]], { cy: Y, nu, pal: PAL.SNOW, mat: MAT.CANDY, spiral: [2, 4.2] });
  // 炮口：金色翻边；炮尾：红色喇叭
  lathe(m, round([[-0.37, 0.1], [-0.37, 0.122], [-0.4, 0.126], [-0.47, 0.15], [-0.5, 0.152], [-0.5, 0.124], [-0.44, 0.1], [-0.4, 0.0]], 0.01), { cy: Y, nu, pal: PAL.GOLD, mat: MAT.METAL });
  lathe(m, round([[0.29, 0.1], [0.29, 0.117], [0.33, 0.117], [0.4, 0.125], [0.5, 0.165], [0.525, 0.166], [0.525, 0.148], [0.42, 0.095], [0.38, 0.0]], 0.01), { cy: Y, nu, pal: PAL.RED, mat: MAT.GLOSS });
  for (const [z, r] of [[0.3, 0.121], [0.522, 0.158], [0.12, 0.106]]) torus(m, [0, Y, z], r, 0.0105, { nu, nv: hi ? 6 : 4, pal: PAL.GOLD, mat: MAT.METAL });
  // 冬青松枝环 + 彩球
  torus(m, [0, Y, -0.315], 0.118, 0.034, { nu: hi ? 30 : 14, nv: hi ? 7 : 4, lump: hi ? 0.75 : 0.2, lf: 9, pal: PAL.GREEN, mat: MAT.FUR });
  for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + 0.2; ball(m, [Math.sin(a) * 0.15, Y + Math.cos(a) * 0.15, -0.315 + 0.012 * Math.sin(i * 4)], 0.0185, { n: hi ? 8 : 5, nv: hi ? 5 : 3, pal: [PAL.RED, PAL.GOLD, PAL.SNOW][i % 3], mat: i % 3 === 1 ? MAT.METAL : MAT.GLOSS }); }
  // 弹头大雪球 + 待发雪球仓
  ball(m, [0, Y, -0.475], 0.128, { n: hi ? 22 : 11, nv: hi ? 14 : 7, lump: 0.07, lf: 3.4, pal: PAL.SNOW, mat: MAT.SNOW, flag: 5, uv: () => [0.25, 0] });
  const c = [0, Y + 0.085, 0.205]; ball(m, c, 0.066, { n: hi ? 14 : 8, lump: 0.08, lf: 3, pal: PAL.SNOW, mat: MAT.SNOW, flag: 5, uv: () => [0.75, 0] }); ball(g, c, 0.084, { n: hi ? 20 : 10, nv: hi ? 12 : 6, pal: PAL.ICE, mat: MAT.GLASS });
  m.surf((u, v) => { const a = u * TAU, b = v * TAU, q = 0.076 + Math.cos(b) * 0.009, x = Math.sin(a) * q, y0 = Math.sqrt(Math.max(0, 0.107 ** 2 - x * x)); return [x, Y + y0 + Math.sin(b) * 0.009, c[2] - Math.cos(a) * q]; }, { nu: hi ? 20 : 10, nv: hi ? 6 : 4, pal: PAL.GOLD, mat: MAT.METAL, out: [0, Y + 0.09, c[2]] });
  // 握把、前把、扳机、肩垫
  sweep(m, [[0, 0.075, -0.005, 0.026, 0.036], [0, 0.0, 0.0, 0.026, 0.032], [0, -0.055, 0.018, 0.029, 0.035], [0, -0.076, 0.024, 0.03, 0.036]], { nu: hi ? 14 : 8, nv: hi ? 10 : 5, wave: 0.12, pal: PAL.WOOD, mat: MAT.WOOD });
  sweep(m, [[0, 0.075, -0.235, 0.024, 0.024], [0, 0.0, -0.235, 0.024, 0.024], [0, -0.04, -0.235, 0.028, 0.028]], { nu: hi ? 12 : 7, nv: hi ? 6 : 3, pal: PAL.WOOD, mat: MAT.WOOD }); ball(m, [0, -0.046, -0.235], [0.032, 0.018, 0.032], { n: hi ? 10 : 6, pal: PAL.GOLD, mat: MAT.METAL });
  m.surf((u, v) => { const a = -0.5 + v * 3.9, b = u * TAU, Q = 0.034, r = 0.0068; return [Math.sin(b) * r, 0.03 - Math.cos(a) * (Q + Math.cos(b) * r) * 0.8, -0.055 - Math.sin(a) * (Q + Math.cos(b) * r)]; }, { nu: 6, nv: hi ? 12 : 6, pal: PAL.GOLD, mat: MAT.METAL, out: [0, 0.03, -0.055] });
  m.surf((u, v) => { const x = (u - 0.5) * 2, z = (v - 0.5) * 2, e = Math.pow(Math.max(0, 1 - Math.abs(x) ** 4) * Math.max(0, 1 - Math.abs(z) ** 4), 0.4), a = x * 0.95, r = R - 0.004 + 0.026 * e; return [Math.sin(a) * r, Y - Math.cos(a) * r, 0.18 + z * 0.09]; }, { nu: hi ? 12 : 6, nv: hi ? 8 : 4, pal: PAL.GREEN, mat: MAT.PUFFER, uv: [2, 2], out: [0, Y, 0.18] });
  // 大蝴蝶结 + 丝带箍
  lathe(m, round([[-0.13, 0.1], [-0.13, 0.112], [-0.055, 0.112], [-0.055, 0.1]], 0.004), { cy: Y, nu, pal: PAL.TINT, mat: MAT.FELT }); bow(m, [0, Y + 0.108, -0.092], 1.18, hi);
  return [m, g];
}

/** 五角星（朝 -Z），圆润有厚度 */
const star = (m, c, r0, r1, th, hi, o) => { const R = (a) => { const q = ((a / TAU * 5) % 1 + 1) % 1; return mix(r1, r0, Math.pow(Math.abs(2 * q - 1), 0.85)); }; for (const s of [1, -1]) m.surf((u, v) => { const a = u * TAU, r = R(a) * Math.sin(v * Math.PI / 2); return [c[0] + Math.sin(a) * r, c[1] + Math.cos(a) * r, c[2] + s * th * Math.pow(Math.cos(v * Math.PI / 2), 0.7)]; }, { nu: hi ? 30 : 10, nv: hi ? 5 : 2, mat: MAT.GLOSS, uv: () => [0.2, 0], ...o, out: c }); };

/** 南瓜镰刀：长柄沿 Y（原点为右手，左手在下方），刀刃从顶端朝 -Z 弯出，刃口发橙光 */
function scythe(hi) {
  const m = new Mesh();
  sweep(m, [[0, -0.5, 0.03, 0.021, 0.021], [0, -0.25, -0.008, 0.021, 0.021], [0, 0, 0, 0.021, 0.021], [0, 0.4, 0.012, 0.022, 0.022], [0, 0.75, 0.006, 0.024, 0.024], [0, 0.97, 0, 0.026, 0.026]].map(([x, y, z, a, b]) => [x, y, z, a, b]), { nu: hi ? 10 : 6, nv: hi ? 16 : 7, sq: 1, pal: PAL.WOOD, mat: MAT.WOOD, uv: [1, 5] });
  const ring = (y, h, r, pal, mat) => m.surf((u, v) => { const a = u * TAU, q = r * (v < 0 || v > 1 ? 0.3 : 1) * (1 + (mat === MAT.KNIT ? 0.09 * Math.cos(v * 40 + a) : 0)); return [Math.sin(a) * q, y + (clamp(v) - 0.5) * h, 0.004 + Math.cos(a) * q]; }, { nu: hi ? 12 : 7, vs: [-0.01, ...seq(hi ? 7 : 2), 1.01], pal, mat, uv: [2, 2], out: [0, y, 0] });
  ring(0, 0.13, 0.03, PAL.CARROT, MAT.KNIT); ring(-0.26, 0.13, 0.03, PAL.CARROT, MAT.KNIT); ring(-0.495, 0.05, 0.03, PAL.GOLD, MAT.METAL); ring(0.9, 0.1, 0.04, PAL.GOLD, MAT.METAL);
  const c = curve([[0, 0.075, 0.915, 0.03], [1, 0, 0.955, 0.078], [2, -0.2, 1.0, 0.1], [3, -0.42, 0.965, 0.09], [4, -0.61, 0.85, 0.062], [5, -0.72, 0.69, 0.012]]);
  const at = (t) => { const p = c(t * 5), a = c(Math.max(0, t * 5 - 0.05)), b = c(Math.min(5, t * 5 + 0.05)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return { p, n: [(b[1] - a[1]) / l, -(b[0] - a[0]) / l] }; };   // n 朝外（刀背）
  m.surf((u, v) => { const { p, n } = at(clamp(v)), a = u * TAU, k = Math.cos(a), w = p[2] * k, th = 0.019 * Math.sin(a) * (0.45 + 0.55 * ss(-1, 0.4, k)) * (v > 0.98 ? 0.3 : 1); return [th, p[1] + n[1] * w, p[0] + n[0] * w]; }, { nu: hi ? 12 : 6, nv: hi ? 24 : 9, pal: PAL.ICE, mat: MAT.METAL, uv: [1, 3], out: [0, 0.9, -0.3] });
  m.surf((u, v) => { const { p, n } = at(mix(0.12, 1, v)), a = u * TAU, w = -p[2] * 0.93 + Math.cos(a) * 0.013; return [Math.sin(a) * 0.0105, p[1] + n[1] * w, p[0] + n[0] * w]; }, { nu: hi ? 8 : 4, nv: hi ? 22 : 8, pal: PAL.CARROT, mat: MAT.GLOSS, flag: 9, uv: () => [0.1, 0], out: [0, 0.9, -0.3] });
  // 挂着的小南瓜
  const q = [0, 0.9, 0.1]; m.surf((u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI, r = 0.056 * (1 - 0.12 * Math.abs(Math.cos(a * 3.5))); return [q[0] + Math.sin(a) * Math.cos(b) * r, q[1] - 0.065 + Math.sin(b) * 0.045, q[2] - Math.cos(a) * Math.cos(b) * r]; }, { nu: hi ? 28 : 10, nv: hi ? 8 : 5, pal: PAL.CARROT, mat: MAT.LEATHER, out: [0, 0.835, 0.1] }); ball(m, [0, 0.887, 0.1], [0.011, 0.024, 0.011], { n: 6, pal: PAL.GREEN, mat: MAT.WOOD });
  return [m, null];
}

/** 圣诞星炮：金色大炮，炮口一颗大星，炮身缠彩灯 */
function superGun(hi) {
  const m = new Mesh(), Y = 0.165, nu = hi ? 24 : 12;
  lathe(m, round([[0.3, 0], [0.3, 0.1], [0.26, 0.128], [0.02, 0.132], [-0.02, 0.118], [-0.36, 0.104], [-0.38, 0.12], [-0.5, 0.16], [-0.53, 0.162], [-0.53, 0.12], [-0.48, 0.085], [-0.44, 0]], 0.014, 2), { cy: Y, nu, pal: PAL.GOLD, mat: MAT.METAL });
  lathe(m, [[-0.05, 0.123], [-0.12, 0.121], [-0.2, 0.119], [-0.27, 0.117]], { cy: Y, nu, pal: PAL.SNOW, mat: MAT.CANDY, spiral: [2, 7] });
  for (const [z, r, k] of [[-0.045, 0.124, 0.013], [-0.275, 0.117, 0.013], [0.13, 0.133, 0.012], [-0.525, 0.15, 0.014]]) torus(m, [0, Y, z], r, k, { nu, nv: hi ? 6 : 4, pal: PAL.RED, mat: MAT.GLOSS });
  // 炮口大星 + 炮膛里的光
  star(m, [0, Y, -0.47], 0.315, 0.17, 0.05, hi, { pal: PAL.GOLD, flag: 10 });
  for (let i = 0; i < 5; i++) { const a = i / 5 * TAU; ball(m, [Math.sin(a) * 0.285, Y + Math.cos(a) * 0.285, -0.505], 0.026, { n: hi ? 9 : 5, pal: [PAL.RED, PAL.ICE, PAL.GREEN, PAL.ICE, PAL.RED][i], mat: MAT.GLOSS, flag: 9, uv: () => [i * 0.2, 0] }); }
  lathe(m, [[-0.45, 0.092], [-0.5, 0.06], [-0.515, 0]], { cy: Y, nu, pal: PAL.CREAM, mat: MAT.GLOSS, flag: 9, uv: () => [0.5, 0], spiral: null });
  // 炮尾：发光的冰晶球 + 三片星翼
  ball(m, [0, Y, 0.36], 0.105, { n: hi ? 20 : 10, pal: PAL.ICE, mat: MAT.GLOSS, flag: 9, uv: () => [0.8, 0] }); torus(m, [0, Y, 0.3], 0.104, 0.018, { nu, nv: hi ? 6 : 4, pal: PAL.GOLD, mat: MAT.METAL }); torus(m, [0, Y, 0.4], 0.09, 0.012, { nu, nv: hi ? 6 : 4, pal: PAL.GOLD, mat: MAT.METAL });
  for (const a of [0, 2.1, -2.1]) sweep(m, [[Math.sin(a) * 0.1, Y + Math.cos(a) * 0.1, 0.27, 0.012, 0.03], [Math.sin(a) * 0.17, Y + Math.cos(a) * 0.17, 0.38, 0.012, 0.026], [Math.sin(a) * 0.2, Y + Math.cos(a) * 0.2, 0.5, 0.009, 0.01]], { nu: 8, nv: hi ? 8 : 3, pal: PAL.RED, mat: MAT.GLOSS });
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU * 2 + 0.3, z = 0.22 - i * 0.026; if (Math.cos(a) > -0.75) ball(m, [Math.sin(a) * 0.14, Y + Math.cos(a) * 0.14, z], 0.0165, { n: hi ? 8 : 5, pal: [PAL.RED, PAL.GREEN, PAL.ICE][i % 3], mat: MAT.GLOSS, flag: 9, uv: () => [i * 0.31 % 1, 0] }); }
  sweep(m, [[0, 0.075, -0.005, 0.027, 0.036], [0, 0.0, 0.0, 0.027, 0.032], [0, -0.055, 0.018, 0.03, 0.035], [0, -0.076, 0.024, 0.031, 0.036]], { nu: hi ? 14 : 8, nv: hi ? 10 : 5, wave: 0.12, pal: PAL.RED, mat: MAT.GLOSS });
  sweep(m, [[0, 0.075, -0.235, 0.024, 0.024], [0, 0.0, -0.235, 0.024, 0.024], [0, -0.04, -0.235, 0.028, 0.028]], { nu: hi ? 12 : 7, nv: hi ? 6 : 3, pal: PAL.RED, mat: MAT.GLOSS }); ball(m, [0, -0.046, -0.235], [0.032, 0.018, 0.032], { n: hi ? 10 : 6, pal: PAL.GOLD, mat: MAT.METAL });
  bow(m, [0, Y + 0.125, 0.02], 1.15, hi, PAL.RED);
  return [m, null];
}

/** 榴弹炮：短粗炮管 + 装着雪球的转轮，木托；右手握把，左手托前护木 */
function nade(hi) {
  const m = new Mesh(), Y = 0.105, nu = hi ? 22 : 11;
  // 炮管：糖果条纹 + 金色喇叭口
  lathe(m, [[-0.16, 0.066], [-0.24, 0.066], [-0.34, 0.066], [-0.43, 0.068]], { cy: Y, nu, pal: PAL.SNOW, mat: MAT.CANDY, spiral: [2, 6] });
  lathe(m, round([[-0.41, 0.066], [-0.41, 0.082], [-0.45, 0.086], [-0.51, 0.104], [-0.535, 0.104], [-0.535, 0.082], [-0.47, 0.062], [-0.42, 0.0]], 0.01), { cy: Y, nu, pal: PAL.GOLD, mat: MAT.METAL });
  torus(m, [0, Y, -0.29], 0.071, 0.01, { nu, nv: hi ? 6 : 4, pal: PAL.GOLD, mat: MAT.METAL });
  // 转轮：前后两片圆盘夹着六颗雪球
  lathe(m, round([[-0.165, 0.0], [-0.165, 0.118], [-0.135, 0.124], [-0.125, 0.112], [-0.125, 0.0]], 0.008), { cy: Y, nu, pal: PAL.GREEN, mat: MAT.GLOSS });
  lathe(m, round([[0.035, 0.0], [0.035, 0.112], [0.045, 0.124], [0.075, 0.118], [0.075, 0.0]], 0.008), { cy: Y, nu, pal: PAL.GREEN, mat: MAT.GLOSS });
  lathe(m, [[-0.13, 0.034], [0.04, 0.034]], { cy: Y, nu: hi ? 10 : 6, pal: PAL.GOLD, mat: MAT.METAL });
  ammo(m, Array.from({ length: 6 }, (_, i) => { const a = i / 6 * TAU; return [Math.sin(a) * 0.079, Y + Math.cos(a) * 0.079, -0.045]; }), 0.045, hi, { t: (i) => (Math.floor(i / 2) + 0.5) / 3 });
  // 机匣与枪托
  lathe(m, round([[0.07, 0.0], [0.07, 0.07], [0.16, 0.06], [0.2, 0.042], [0.2, 0.0]], 0.012), { cy: Y - 0.012, nu, pal: PAL.RED, mat: MAT.GLOSS });
  sweep(m, [[0, Y - 0.015, 0.17, 0.024, 0.034], [0, Y - 0.03, 0.26, 0.022, 0.034], [0, Y - 0.05, 0.36, 0.024, 0.052], [0, Y - 0.055, 0.4, 0.024, 0.056]], { nu: hi ? 14 : 8, nv: hi ? 10 : 4, pal: PAL.WOOD, mat: MAT.WOOD });
  ball(m, [0, Y - 0.055, 0.405], [0.028, 0.062, 0.018], { n: hi ? 12 : 7, pal: PAL.RED, mat: MAT.FELT });
  // 握把、扳机圈、前护木
  sweep(m, [[0, 0.06, -0.002, 0.025, 0.034], [0, 0.0, 0.004, 0.025, 0.031], [0, -0.055, 0.02, 0.028, 0.034], [0, -0.075, 0.026, 0.029, 0.035]], { nu: hi ? 14 : 8, nv: hi ? 9 : 4, wave: 0.12, pal: PAL.WOOD, mat: MAT.WOOD });
  m.surf((u, v) => { const a = -0.5 + v * 3.9, b = u * TAU, Q = 0.032, r = 0.0066; return [Math.sin(b) * r, 0.012 - Math.cos(a) * (Q + Math.cos(b) * r) * 0.8, -0.05 - Math.sin(a) * (Q + Math.cos(b) * r)]; }, { nu: 6, nv: hi ? 12 : 6, pal: PAL.GOLD, mat: MAT.METAL, out: [0, 0.012, -0.05] });
  sweep(m, [[0, Y - 0.07, -0.19, 0.036, 0.026], [0, Y - 0.074, -0.28, 0.038, 0.028], [0, Y - 0.066, -0.37, 0.03, 0.022]], { nu: hi ? 14 : 8, nv: hi ? 7 : 3, pal: PAL.WOOD, mat: MAT.WOOD });
  bow(m, [0, Y + 0.074, -0.225], 0.82, hi);
  return [m, null];
}

/** 雪人炮台：约 0.9 米高（帽顶略高），胡萝卜当炮口 */
function turret(hi) {
  const m = new Mesh(), H = 0.7;
  m.sdf((x, y, z) => { const n = 0.01 * noise(x * 9, y * 9, z * 9); let d = S.ell(x, y, z, [0, 0.25, 0], [0.32, 0.29, 0.31]); d = S.un(d, S.ell(x, y, z, [0, H, 0], [0.235, 0.215, 0.225]), 0.07); return S.sub(d, y, 0.02) + n; }, { min: [-0.4, -0.05, -0.4], max: [0.4, 0.98, 0.4], res: hi ? 0.052 : 0.09, pal: PAL.SNOW, mat: MAT.SNOW, uv: (u, v, p) => [(Math.atan2(p[0], -p[2]) / TAU + 0.5) * 5, p[1] * 3], wrapU: 5 });
  lathe(m, round([[-0.17, 0.075], [-0.25, 0.066], [-0.34, 0.055], [-0.44, 0.046], [-0.455, 0.046], [-0.455, 0.028], [-0.38, 0.02], [-0.36, 0]], 0.008), { cy: H - 0.01, nu: hi ? 16 : 8, pal: PAL.CARROT, mat: MAT.LEATHER }); for (const z of [-0.26, -0.33]) torus(m, [0, H - 0.01, z], z < -0.3 ? 0.057 : 0.066, 0.006, { nu: hi ? 14 : 8, nv: 4, pal: PAL.CARROT, mat: MAT.LEATHER });
  for (const s of [-1, 1]) { ball(m, [s * 0.09, H + 0.055, -0.2], [0.027, 0.033, 0.02], { n: hi ? 10 : 6, pal: PAL.COAL, mat: MAT.GLOSS }); sweep(m, [[s * 0.045, H + 0.1, -0.21, 0.01, 0.01], [s * 0.13, H + 0.13, -0.185, 0.01, 0.01]], { nu: 6, nv: 2, pal: PAL.COAL, mat: MAT.WOOD }); sweep(m, [[s * 0.27, 0.36, 0, 0.014, 0.014], [s * 0.4, 0.45, -0.04, 0.012, 0.012], [s * 0.5, 0.58, -0.06, 0.008, 0.008]], { nu: 6, nv: hi ? 5 : 2, pal: PAL.WOOD, mat: MAT.WOOD }); }
  for (const y of [0.4, 0.28]) ball(m, [0, y, -0.3 + (y - 0.26) ** 2 * 1.2], [0.023, 0.023, 0.016], { n: 6, pal: PAL.COAL, mat: MAT.GLOSS });
  m.surf((u, v) => { const a = u * TAU, b = v * TAU; return [Math.sin(a) * (0.19 + Math.cos(b) * 0.04), 0.49 + Math.sin(b) * 0.042, -Math.cos(a) * (0.185 + Math.cos(b) * 0.04)]; }, { nu: hi ? 26 : 12, nv: hi ? 7 : 4, pal: PAL.GREEN, mat: MAT.KNIT, uv: [8, 1.3], out: [0, 0.49, 0] });
  // 小水桶当头盔
  m.surf((u, v) => { const a = u * TAU, y = H + 0.14 + 0.2 * clamp(v), r = v < 0 ? 0.05 : v > 1 ? 0.01 : mix(0.2, 0.135, v); return [Math.sin(a) * r, y - Math.cos(a) * 0.02, -Math.cos(a) * r]; }, { nu: hi ? 22 : 10, vs: [-0.01, 0, 0.5, 1, 1.01], pal: PAL.RED, mat: MAT.GLOSS, out: [0, H + 0.24, 0] }); m.surf((u, v) => { const a = u * TAU, b = v * TAU; return [Math.sin(a) * (0.202 + Math.cos(b) * 0.016), H + 0.145 + Math.sin(b) * 0.014 - Math.cos(a) * 0.02, -Math.cos(a) * (0.202 + Math.cos(b) * 0.016)]; }, { nu: hi ? 24 : 12, nv: 5, pal: PAL.GOLD, mat: MAT.METAL, out: [0, H + 0.145, 0] });
  return m;
}

/** 手中的雪球（单位半径 0.1） */
const snowball = (hi) => { const m = new Mesh(); ball(m, [0, 0, 0], 0.1, { n: hi ? 26 : 9, nv: hi ? 16 : 6, lump: 0.13, lf: 2.6, pal: PAL.SNOW, mat: MAT.SNOW, uv: [3, 1.6] }); return m; };

/** KO 雪人身体；头心在 y=1.32，戴角色自己的帽子 */
function snowman(hi) {
  const m = new Mesh();
  m.sdf((x, y, z) => { const n = 0.012 * noise(x * 7, y * 7, z * 7); let d = S.ell(x, y, z, [0, 0.33, 0], [0.43, 0.38, 0.41]); d = S.un(d, S.ell(x, y, z, [0, 0.83, 0], [0.325, 0.3, 0.31]), 0.1); d = S.un(d, S.ell(x, y, z, [0, 1.322, 0], [0.285, 0.258, 0.268]), 0.05); return S.sub(d, y, 0.02) + n; }, { min: [-0.5, -0.05, -0.5], max: [0.5, 1.65, 0.5], res: hi ? 0.058 : 0.1, pal: PAL.SNOW, mat: MAT.SNOW, uv: (u, v, p) => [(Math.atan2(p[0], -p[2]) / TAU + 0.5) * 6, p[1] * 3], wrapU: 6 });
  const on = (x, y, c, r) => -Math.sqrt(Math.max(0, 1 - (x / r[0]) ** 2 - ((y - c) / r[1]) ** 2)) * r[2];
  for (const s of [-1, 1]) { ball(m, [s * 0.09, 1.345, on(s * 0.09, 1.345, 1.322, [0.285, 0.258, 0.268]) - 0.004], [0.028, 0.032, 0.018], { n: hi ? 10 : 6, pal: PAL.COAL, mat: MAT.GLOSS }); }
  for (let i = 0; i < 5; i++) { const x = (i - 2) * 0.042, y = 1.222 + Math.abs(i - 2) ** 2 * 0.0075; ball(m, [x, y, on(x, y, 1.322, [0.285, 0.258, 0.268]) - 0.002], 0.0125, { n: 6, pal: PAL.COAL, mat: MAT.GLOSS }); }
  for (const y of [0.98, 0.84, 0.7]) ball(m, [0, y, on(0, y, 0.83, [0.325, 0.3, 0.31]) - 0.004], [0.025, 0.025, 0.015], { n: hi ? 8 : 6, pal: PAL.COAL, mat: MAT.GLOSS });
  const cone = curve([[0, 0.034], [0.6, 0.02], [1, 0.004]]); m.surf((u, v) => { const a = u * TAU, r = cone(v); return [Math.sin(a) * r, 1.29 + Math.cos(a) * r, -0.255 - v * 0.15]; }, { nu: hi ? 12 : 7, nv: hi ? 8 : 4, pal: PAL.CARROT, mat: MAT.FELT, out: [0, 1.29, -0.3] });
  for (const s of [-1, 1]) { const stick = (P, r) => { const c = curve(P.map((p, i) => [i, ...p])), n = P.length - 1; m.surf((u, v) => { const p = c(v * n), a = u * TAU, q = r * (1 - 0.5 * v); return [s * p[0], p[1] + Math.cos(a) * q, p[2] + Math.sin(a) * q]; }, { nu: 6, nv: hi ? 6 : 3, pal: PAL.LEATHER, mat: MAT.WOOD, uv: [0.5, 1], out: V.mul(P[1], 1) .map((v, i) => (i ? v : v * s)) }); }; stick([[0.27, 0.9, 0], [0.42, 1.0, -0.03], [0.56, 1.12, -0.05]], 0.016); stick([[0.47, 1.04, -0.035], [0.54, 1.05, -0.07], [0.6, 1.08, -0.1]], 0.01); }
  // 围巾
  const loop = (Rr, y, a, b, ph) => m.surf((u, v) => { const th = u * TAU, q = v * TAU, f = 1 + 0.1 * Math.cos(q * 3 + th * 2 + ph), r = Rr + Math.cos(q) * b * f; return [Math.sin(th) * r * 1.04, y + Math.sin(q) * a * f + 0.006 * Math.sin(th * 3 + ph), -Math.cos(th) * r]; }, { nu: hi ? 32 : 16, nv: hi ? 9 : 5, pal: PAL.SCARF, mat: MAT.KNIT, flag: 1, uv: [10, 1.6], out: [0, y, 0] }); loop(0.232, 1.075, 0.05, 0.05, 1);
  m.surf((u, v) => { const a = u * TAU, x = spow(Math.sin(a), 0.5) * 0.052, h = Math.cos(a) * 0.012, y = 1.08 - 0.27 * v, z = -0.268 - 0.055 * Math.sin(v * 1.9); return [0.12 + x + 0.03 * v, y, z - h]; }, { nu: hi ? 10 : 6, nv: hi ? 8 : 4, pal: PAL.SCARF, mat: MAT.KNIT, flag: 2, uv: (u, v) => [Math.sin(u * TAU) * 0.8, v * 3], out: [0.13, 0.95, -0.3] });
  return m;
}
/** 雪块（散开与铲雪用） */
const clump = () => { const m = new Mesh(); ball(m, [0, 0, 0], 0.1, { n: 8, nv: 5, lump: 0.35, lf: 2.2, pal: PAL.SNOW, mat: MAT.SNOW, uv: [1, 0.6] }); return m; };

export function buildWeapons() {
  const o = {}; for (const [k, f] of [['pistol', pistol], ['rifle', rifle], ['rocket', rocket], ['scythe', scythe], ['super', superGun], ['nade', nade]]) { LO = false; const [a, g] = f(true); LO = true; const [b, h] = f(false); LO = false; o[k] = g ? { 0: a, 1: b, glass0: g, glass1: h } : { 0: a, 1: b }; }
  o.ball = { 0: snowball(true), 1: snowball(false) }; o.snowman = { 0: snowman(true), 1: snowman(false) }; o.clump = { 0: clump() }; LO = false; const t0 = turret(true); LO = true; o.turret = { 0: t0, 1: turret(false) }; LO = false; return o;
}
void ss; void xform;
