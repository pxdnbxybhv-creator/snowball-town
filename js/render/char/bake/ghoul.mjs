// 圣诞特供的捣蛋鬼：南瓜灯头 + 破边披风长袍。脸（坏笑）由着色器按标记 12 刻出并发光。
import { TAU, clamp, mix, ss } from './geo.mjs';
import { B, PAL, MAT, HEAD } from '../rig.js';
import { torsoPlain, torsoW, headW, armBones, bothArms } from './kid.mjs';
import { ball, tube } from './hats.mjs';
import { plainBody, plainSleeve } from './outfits.mjs';

const HX = HEAD[0], HY = HEAD[1], HZ = HEAD[2];
const tri = (x) => { const f = ((x % 1) + 1) % 1; return 1 - Math.abs(2 * f - 1); };

export function pumpkin(m, hi) {
  const N = 10, P = (a, ph) => {
    const g = tri(a / TAU * N + 0.5), rib = 1 - 0.1 * Math.exp(-((g / 0.3) ** 2)) * Math.pow(Math.cos(ph), 0.35), c = Math.pow(Math.max(0, Math.cos(ph)), 0.82), dent = 1 - 0.22 * Math.exp(-(((ph - Math.PI / 2) / 0.5) ** 2));
    return [HX + Math.sin(a) * c * 0.332 * rib, HY - 0.004 + Math.sin(ph) * 0.262 * dent * (0.94 + 0.06 * rib), HZ - Math.cos(a) * c * 0.318 * rib];
  };
  m.surf((u, v) => P((u - 0.5) * TAU, (v - 0.5) * Math.PI), { nu: hi ? 70 : 30, nv: hi ? 20 : 9, pal: PAL.HAT, mat: MAT.LEATHER, flag: 12, w: headW, uv: (u, v, p) => [(u - 0.5) * TAU, (p[1] - HY) / 0.29], out: HEAD });
  const w = (p) => { const k = ss(HY + 0.22, HY + 0.33, p[1]); return [[B.head, 1 - k], [B.hatA, k]]; };
  tube(m, [[0, HY + 0.17, 0, 0.066], [0.004, HY + 0.225, 0.002, 0.05], [0.016, HY + 0.29, 0.01, 0.041], [0.045, HY + 0.345, 0.024, 0.038], [0.085, HY + 0.375, 0.034, 0.044]], { nu: hi ? 15 : 7, nv: hi ? 10 : 5, pal: PAL.GREEN, mat: MAT.WOOD, w, uv: [1, 1.5], prof: (u) => 1 + 0.13 * Math.cos(u * TAU * 5) });
  // 叶子与卷须
  m.surf((u, v) => { const x = (u - 0.5) * 2, wd = 0.07 * Math.sin(Math.PI * Math.pow(clamp(v, 0.02, 0.98), 0.7)) * (1 + 0.18 * Math.cos(v * 20)); return [HX - 0.03 - 0.16 * v, HY + 0.225 + 0.035 * Math.sin(v * 2.6) - 0.075 * v * v - 0.012 * x * x, HZ - 0.05 + x * wd - 0.03 * v]; }, { nu: hi ? 6 : 2, nv: hi ? 10 : 4, pal: PAL.GREEN, mat: MAT.FELT, w: headW, uv: [1, 2], out: [HX - 0.1, HY, HZ] });
  if (hi) tube(m, Array.from({ length: 9 }, (_, i) => { const a = i * 1.15; return [0.05 + i * 0.016 + 0.02 * Math.cos(a), HY + 0.235 - i * 0.004 + 0.022 * Math.sin(a), -0.07 - i * 0.006, 0.0065]; }), { nu: 5, nv: 30, pal: PAL.GREEN, mat: MAT.FELT, w: headW });
}

/** 双面布片：外层与衬里 */
const cloth = (m, f, o, lining) => { m.surf((u, v) => f(u, v, 0), o); m.surf((u, v) => f(u, v, -0.012), { ...o, pal: lining, flip: !o.flip }); };

export function robe(m, hi) {
  const felt = { pal: PAL.JACKET, mat: MAT.FELT };
  plainBody(m, hi, 0.012, 0.4, 0.985, { ...felt, uv: [6, 3] });
  const sl = plainSleeve(hi, 0.018, 0.006, { ...felt, uv: [3, 3] });
  cloth(sl, (u, v, off) => { const a = u * TAU, r = 0.085 + 0.034 * v + off, s = mix(0.265, 0.345 + 0.05 * tri(u * 7), v); return [Math.sin(a) * r, -s, -Math.cos(a) * r]; }, { nu: hi ? 42 : 14, nv: hi ? 4 : 2, ...felt, flag: 13, w: armBones, uv: [3, 4], out: [0, -0.31, 0] }, PAL.JACKET2);
  bothArms(m, sl);
  // 破边下摆
  cloth(m, (u, v, off) => { const th = u * TAU, y1 = 0.3 - 0.075 * tri(u * 13) - 0.02 * Math.sin(th * 3), y = mix(0.47, y1, v), p = torsoPlain(th, Math.max(0.4, y), 0.02 + off + 0.07 * v * v + 0.008 * Math.cos(th * 11) * v); return [p[0], y, p[2]]; }, { nu: hi ? 78 : 26, nv: hi ? 5 : 2, ...felt, flag: 13, w: torsoW, uv: [6, 4], out: [0, 0.4, 0] }, PAL.JACKET2);
  // 绳结腰带、大扣子
  m.surf((u, v) => { const th = u * TAU, q = v * TAU, tw = 1 + 0.2 * Math.cos(th * 26 + q * 2), p = torsoPlain(th, 0.6, 0.02 + Math.cos(q) * 0.016 * tw); p[1] += Math.sin(q) * 0.02 * tw; return p; }, { nu: hi ? 78 : 20, nv: hi ? 6 : 4, pal: PAL.JACKET2, mat: MAT.KNIT, w: torsoW, uv: [9, 0.5], out: [0, 0.6, 0] });
  for (const y of [0.7, 0.8, 0.9]) ball(m, torsoPlain(0, y, 0.022), [0.026, 0.026, 0.014], { n: hi ? 12 : 6, pal: PAL.JACKET2, mat: MAT.GLOSS, w: torsoW });
  // 披风：后半圈，下缘破成尖角；下半段挂在 wingL / wingR 骨上飘动
  const cw = (p) => { const k = ss(0.9, 0.5, p[1]), x = ss(-0.16, 0.16, p[0]); return [[B.chest, 1 - k], [B.wingL, k * (1 - x)], [B.wingR, k * x]]; }, A0 = 1.62;
  cloth(m, (u, v, off) => {
    const th = mix(A0, TAU - A0, u), e = Math.abs(u * 2 - 1), y1 = 0.17 + 0.1 * tri(u * 7 + 0.5) + 0.16 * e * e, y = mix(1.0, y1, v), yy = Math.max(0.42, y), fold = 0.016 * Math.cos(th * 9) * ss(0.1, 0.6, v), p = torsoPlain(th, Math.min(0.95, yy), 0.04 + off + 0.11 * v * v + fold);
    return [p[0] * (1 + 0.1 * v), y, p[2]];
  }, { nu: hi ? 56 : 21, nv: hi ? 14 : 5, ...felt, flag: 14, w: cw, uv: [4, 4], out: [0, 0.6, 0] }, PAL.JACKET2);
  // 竖起的尖领
  cloth(m, (u, v, off) => { const th = mix(0.95, TAU - 0.95, u), h = 0.1 + 0.1 * tri(u * 5 + 0.5) * v, r = 0.135 + 0.125 * Math.pow(v, 0.8) + off; return [Math.sin(th) * r * 1.12, 0.965 + h * v * 1.15, -Math.cos(th) * r]; }, { nu: hi ? 50 : 20, nv: hi ? 5 : 2, ...felt, flag: 13, w: () => [[B.chest, 0.85], [B.neck, 0.15]], uv: [5, 4], out: [0, 1.0, 0] }, PAL.JACKET2);
  m.surf((u, v) => { const th = u * TAU, q = v * TAU; return [Math.sin(th) * (0.13 + Math.cos(q) * 0.05), 1.01 + Math.sin(q) * 0.055, -Math.cos(th) * (0.125 + Math.cos(q) * 0.05)]; }, { nu: hi ? 28 : 12, nv: hi ? 7 : 4, pal: PAL.JACKET2, mat: MAT.KNIT, w: () => [[B.chest, 0.6], [B.neck, 0.4]], uv: [8, 1.2], out: [0, 1.01, 0] });
}
