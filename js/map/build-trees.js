// 树：广场圣诞树（全场焦点）、松树、树篱、远景林。枝叶全部由松枝卡片层层叠成，再压上圆润的雪团。
import { noise, TAU } from './geo.js';
import { at, up, world, frond, bulb, bow, garland, lightString, BULBS, WARMS } from './build-core.js';
import { star } from './build-houses.js';
const { cos, sin, PI, max, min, round, sqrt, hypot } = Math;

/** 枝头的一团雪：沿枝条方向拉长的扁圆 */
function clump(m, x, y, z, a, len, w, t) {
  m.push(x, y, z, -a); const us = [-1, -0.62, 0, 0.62, 1], vs = [-1, -0.55, 0.55, 1];
  m.surf(us, vs, (u, v) => { const k = sqrt(max(0, 1 - u * u * 0.98)), q = sqrt(max(0, 1 - v * v * 0.98)), h = k * q; return [u * len / 2, h * t - 0.02 - (1 + u) * len * 0.09, v * w / 2 * (0.35 + 0.65 * k)]; }, { flip: false }); m.pop();
}
/**
 * 松树：h 总高，R 最大半径，y0 最低一层离地。detail 1 精细 / 0 远景
 */
export function conifer(S, x, y, z, h, R, o = {}) {
  const f = S.f, m = S.m, G = S.rng, hi = o.hi !== false, y0 = o.y0 ?? h * 0.1, tiers = o.tiers ?? (hi ? max(7, round(h * 1.9)) : 6), top = h * 0.985, snow = o.snow ?? 0.62, green = o.color ?? G.pick(['#6fa27c', '#669b78', '#7aa67a']);
  m.detail(0).mat('bark', '#6a4a34'); m.cyl(x, y - 0.3, z, h * 0.028 + 0.03, h * 0.02, h * 0.4, hi ? 7 : 4, 0);
  m.mat('leaf', '#244a34', { s: 0.15 }); m.lathe(x, y, z, [[0.02, y0 + h * 0.03], [R * 0.6, y0 + h * 0.05], [R * 0.3, h * 0.55], [0, h * 0.93]], hi ? 8 : 6, { smooth: 2 });
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), yy = y0 + (top - y0) * (1 - (1 - t) ** 1.12), r = R * (1 - t) ** 0.92 + h * 0.018, n = max(hi ? 5 : 4, round((hi ? 5.2 : 3.4) + r * (hi ? 5.6 : 3))), a0 = i * 2.4 + G() * 0.8;
    for (let k = 0; k < n; k++) {
      const a = a0 + (k + (G() - 0.5) * 0.45) / n * TAU, L = r * (0.92 + 0.22 * G()), dr = 0.16 + 0.22 * (1 - t), yk = yy + (G() - 0.5) * h * 0.02 + L * 0.2, c = cos(a), s = sin(a), wd = min(L * 0.92, TAU * r / n * 1.75 + 0.1);
      f.detail(0).ao = 0.72 + 0.28 * t + (G() - 0.5) * 0.1; f.mat('smooth', green, { s: snow }); frond(f, x + c * L * 0.04, y + yk, z + s * L * 0.04, c, 0.12 + t * 0.4, s, L * 1.02, wd, dr + 0.12, hi ? 3 : 2, 0.16); f.ao = 1;
      if (hi && G() < (o.clump ?? 0.5)) { m.detail(1).snow(); const q = 0.5 + G() * 0.28; clump(m, x + c * L * q, y + yk + L * q * 0.1 - (dr + 0.12) * q * q * L + 0.02, z + s * L * q, a, L * (0.42 + 0.2 * G()), wd * 0.44, 0.07 + r * 0.05); }
    }
  }
  if (hi) { m.detail(1).snow().lathe(x, y + h * 0.9, z, [[h * 0.022, 0], [h * 0.02, h * 0.03], [0, h * 0.1]], 6, { smooth: -1 }); }
}

/** 广场大圣诞树：高 16.6 m，底层枝条半径约 4.4 m */
export function bigTree(S) {
  const f = S.f, m = S.m, G = S.rng, Hh = 15.9, y0 = 2.3, tiers = 23, R0 = 4.35;
  // 基座：石砌圆台 + 矮围栏 + 积雪
  m.detail(0).mat('ashlar', '#b4b4b0', { s: 0.2 }); m.lathe(0, 0, 0, [[3.32, -0.3], [3.32, 0.1], [3.24, 0.16], [3.24, 0.56], [3.36, 0.62], [3.36, 0.74], [3.3, 0.78], [2.96, 0.78], [2.96, 0.6]], 40, { wrap: true }); m.snow().lathe(0, 0, 0, [[2.96, 0.62], [2.0, 0.78], [0, 0.95]], 32, { smooth: -1, wob: 0.03 }); m.detail(1).lathe(0, 0, 0, [[3.39, 0.73], [3.4, 0.82], [3.28, 0.885], [3.06, 0.87], [2.94, 0.74]], 40, { smooth: -1, wob: 0.012 });
  for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; bulb(S, cos(a) * 3.4, 0.5, sin(a) * 3.4, 0.05, WARMS[i % 3], 4); }
  m.detail(0).mat('bark', '#6b4b35'); m.cyl(0, 0.6, 0, 0.55, 0.4, 5, 12, 0); m.mat('leaf', '#1d3f2c'); m.lathe(0, 0, 0, [[0.4, 2.5], [2.3, 2.9], [1.5, 7], [0.7, 12], [0, 15.4]], 14, { smooth: 2 });
  const prof = (t) => R0 * (1 - t) ** 0.88 * (1 + 0.05 * sin(t * 40)) + 0.22, orn = [];
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1), yy = y0 + (Hh - 0.6 - y0) * (1 - (1 - t) ** 1.1), r = prof(t), n = round(6 + r * 5.6);
    for (let ring = 0; ring < 2; ring++) for (let k = 0; k < n; k++) {
      const a = (k + ring * 0.5 + G() * 0.35 + i * 0.37) / n * TAU, L = r * (ring ? 0.78 : 1.02) * (0.93 + 0.16 * G()), dr = 0.2 + 0.2 * (1 - t), yk = yy + ring * 0.24 + L * 0.2 + (G() - 0.5) * 0.12, c = cos(a), s = sin(a), wd = min(1.45, TAU * r / n * 1.9 + 0.12);
      f.detail(0).ao = (ring ? 0.72 : 0.92) + (G() - 0.5) * 0.12; f.mat('smooth', ring ? '#5f9a74' : '#73ad80', { s: 0.42 }); frond(f, c * L * 0.08, yk, s * L * 0.08, c, 0.14 + t * 0.35, s, L * 0.96, wd, dr + 0.1, 4, 0.15);
      // 枝条两侧再各伸一小枝，边缘更蓬松
      if (r > 1) for (const q of [-0.5, 0.5]) { const b = a + q, e = 0.55; frond(f, c * L * e, yk + L * e * 0.12 - (dr + 0.1) * e * e * L, s * L * e, cos(b), 0.02, sin(b), L * 0.4, wd * 0.62, 0.3, 2, 0.14); } f.ao = 1;
      const tip = 0.93, tx = c * L * tip, tz = s * L * tip, ty = yk + L * tip * 0.13 - (dr + 0.1) * tip * tip * L; if (!ring) orn.push([tx, ty, tz, t, a, r]);
      if (!ring && G() < 0.42) { m.detail(1).snow(); clump(m, c * L * 0.62, yk + L * 0.62 * 0.14 - (dr + 0.1) * 0.384 * L + 0.02, s * L * 0.62, a, L * 0.42, wd * 0.42, 0.1 + r * 0.02); }
    }
  }
  // 挂球、小礼盒、姜饼、拐杖糖
  const ball = ['#d3201f', '#e8b13a', '#c8d6e8', '#d3201f', '#2f7fd0', '#e8b13a', '#1f8a4c'];
  orn.forEach(([x, y, z, t, a], i) => { if (i % 2) return; const r = 0.12 + 0.09 * (1 - t) * (0.6 + G() * 0.8), k = i / 2 | 0; m.detail(1); if (k % 7 === 5) { m.push(x, y - 0.36, z, -a, 0, 0.2); m.mat('candy', '#ffffff').tube([[0, -0.1, 0], [0, 0.18, 0], [0.03, 0.26, 0], [0.09, 0.28, 0], [0.13, 0.22, 0]], 0.028, 6, { candy: 1.2 }); m.pop(); return; }
    m.mat('smooth', ball[k % 7], { e: 0.32 }).sphere(x, y - r - 0.09, z, r, 9); m.detail(2).mat('smooth', '#e9c25a', { e: 0.2 }).cyl(x, y - 0.1, z, r * 0.24, r * 0.2, 0.05, 6, 0); });
  // 螺旋灯串与金色拉花
  const helix = (turns, ph, off, y1 = Hh - 0.8) => { const out = [], n = round(turns * 26); for (let i = 0; i <= n; i++) { const t = i / n, yy = y0 + 0.1 + (y1 - y0) * t, tt = (yy - y0) / (Hh - 0.6 - y0), r = prof(1 - (1 - tt) ** (1 / 1.1)) * 0.93 + off, a = ph + t * turns * TAU, sg = 0.1 * sin(i / 26 * TAU * 5); out.push([cos(a) * r, yy + sg, sin(a) * r]); } return out; };
  const g1 = helix(6, 0.4, 0.03), g2 = helix(6, 3.54, 0.03); for (const g of [g1, g2]) { m.detail(1).mat('smooth', '#f0b840', { e: 0.55 }); m.tube(g, 0.045, 4, { caps: false }); let i = 0; for (const p of g) { m.bulb(p[0], p[1], p[2], i++ % 2 ? 0.085 : 0.055, 1); } }
  for (let s = 0; s < 3; s++) { const h = helix(9, s * TAU / 3 + 0.9, 0.12); for (let i = 0; i < h.length; i++) { const p = h[i], q = G() * 0.24 - 0.1; bulb(S, p[0] * (1 + q * 0.12), p[1] + q, p[2] * (1 + q * 0.12), 0.062, s === 0 ? WARMS[i % 3] : BULBS[(i + s) % 5], s === 0 ? 5 : 4.4); } }
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3; m.detail(1); at(S, cos(a) * 3.95, 3.0, sin(a) * 3.95, PI / 2 - a); bow(S, 0, 0, 0.1, 0.36); up(S); }
  m.detail(0).mat('smooth', '#ffd76e', { e: 4.2 }); star(m, 0, Hh + 0.42, 0, 0.78, 0.2); m.push(0, 0, 0, PI / 2); star(m, 0, Hh + 0.42, 0, 0.55, 0.18); m.pop(); m.mat('smooth', '#e8b84a', { e: 0.4 }).cyl(0, Hh - 0.9, 0, 0.08, 0.05, 1.0, 6, 0);
  // 基座上的礼物堆（碰撞为 r=2.35、高 1.75 的圆柱）
  const col = [['#b8221f', '#f0d9a0'], ['#1f5f42', '#e23a2c'], ['#e9dfca', '#b8221f'], ['#23538a', '#f2ead8'], ['#d99a2c', '#8a1f1c'], ['#6e1f2c', '#e8c060']]; let q = 0;
  for (const [r, n, s, y] of [[1.95, 11, 0.86, 0.72], [1.2, 6, 0.95, 0.75], [1.75, 8, 0.52, 1.42], [1.05, 6, 0.62, 1.4]]) for (let i = 0; i < n; i++) { const a = i / n * TAU + r * 3, k = s * (0.8 + G() * 0.32); giftBox(S, cos(a) * r, y, sin(a) * r, k, k * (0.7 + G() * 0.35), k, a + G(), ...col[q++ % 6]); }
}
/** 礼物盒：盒身 + 盒盖 + 丝带 + 蝴蝶结 */
export function giftBox(S, x, y, z, w, h, d, ry, c1, c2, snow = false) {
  const m = S.m; m.push(x, y, z, ry); const l = h * 0.2, rb = min(0.16, w * 0.16); m.detail(0).mat('smooth', c1, { s: snow ? 0.5 : 0.12 }); m.box(0, -0.02, 0, w * 0.95, h - l + 0.02, d * 0.95, 0.025); m.box(0, h - l, 0, w, l, d, 0.03);
  m.detail(1).mat('cloth', c2, { s: 0.1 }); m.box(0, 0, 0, rb, h + 0.008, d + 0.012, 0.004); m.box(0, 0, 0, w + 0.012, h + 0.008, rb, 0.004); m.push(0, h + 0.03, 0, 0.6, -PI / 2 + 0.25); m.pop();
  for (let i = 0; i < 4; i++) { const a = i * PI / 2 + 0.6; m.push(0, h + 0.005, 0, a); m.surf([0, 0.4, 0.8, 1], [0, 0.5, 1, 1.5, 2], (u, v) => { const an = v * PI, k = sin(min(1, u * 1.2) * PI * 0.5) * 0.5; return [u * w * 0.3, 0.02 + u * w * 0.12 + cos(an) * k * w * 0.11, sin(an) * k * w * 0.2]; }, { flip: true }); m.pop(); } m.sphere(0, h + 0.03, 0, w * 0.055, 5); m.pop();
}
/** 修剪树篱：叶面盒 + 表面零散枝条 + 厚雪顶 */
export function hedge(S, w, h, d, o = {}) {
  const m = S.m, f = S.f, t = 0.13; m.detail(0).mat('leaf', '#4a7a56', { s: 0.1 }); m.wall(0, -0.4, 0, w - 0.02, h - t + 0.4, d - 0.02, 0.09); const n = round((w * h * 3 + d * h * 2) * (o.k ?? 1) * S.q), G = S.rng; f.mat('smooth', '#7fb18a', { s: 0.35 });
  for (let i = 0; i < n; i++) { const side = G() < 0.42 ? 1 : G() < 0.72 ? -1 : 0, y = 0.12 + G() * (h - 0.35); if (side) frond(f, (G() - 0.5) * (w - 0.2), y, side * (d / 2 - 0.04), G() - 0.5, 0.35 + G() * 0.5, side * 0.45, 0.34, 0.26, 0.4, 1, 0.08, 0.2); else { const k = G() < 0.5 ? 1 : -1; frond(f, k * (w / 2 - 0.04), y, (G() - 0.5) * (d - 0.1), k * 0.45, 0.35 + G() * 0.5, G() - 0.5, 0.34, 0.26, 0.4, 1, 0.08, 0.2); } }
  m.snow().snowPad(0, h - t, 0, w - 0.04, d - 0.04, t * 1.12, { ov: 0.05, dr: 0.07, step: 0.55 });
}
