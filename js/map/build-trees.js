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
/** 一层枝裙：下缘是 n 个下垂的枝尖，枝尖之间内收；snow 时为压在枝上的雪毯 */
function skirt(m, x, y, z, r, rise, n, a0, seed, snow, lo, top = false) {
  const us = [], N = n * 2; for (let i = 0; i <= N; i++) us.push(i); const vs = snow ? (lo ? (top ? [0, 1, 2] : [1, 2]) : (top ? [0, 1, 2, 3] : [1, 2, 3])) : (lo ? [0, 2] : [0, 1, 2, 3]);
  m.surf(us, vs, (i, k) => {
    const j = i % N, pt = j % 2 === 0, w = noise(j * 1.37 + seed, seed * 0.7), a = a0 + (j + w * 0.32) / N * TAU, R = r * (1 + 0.13 * w), c = cos(a), s = sin(a); let q, h;
    if (snow) { [q, h] = lo ? [[0.05, 1], [pt ? 0.62 : 0.42, pt ? 0.44 : 0.52], [pt ? 0.9 : 0.55, pt ? 0.0 : 0.3]][k] : [[0.04, 1.02], [pt ? 0.46 : 0.36, pt ? 0.62 : 0.66], [pt ? 0.86 : 0.55, pt ? 0.17 : 0.42], [pt ? 0.9 : 0.57, pt ? -0.02 : 0.27]][k]; h *= rise; if (k === 1 || (!lo && k === 2)) h += 0.05 + r * 0.05; }
    else { [q, h] = [[0.06, 1], [pt ? 0.55 : 0.46, pt ? 0.5 : 0.52], [pt ? 1 : 0.72, pt ? -0.06 : 0.17], [pt ? 0.55 : 0.4, pt ? -0.02 : 0.16]][k]; h *= rise; }
    return [x + c * R * q, y + h, z + s * R * q];
  }, { flip: true, uv: snow ? null : (i, _, __, k) => [i * TAU * r * 0.62 / N * 0.95, (lo ? [0, 1] : [0, 0.5, 1, 1.45])[k] * r * 0.95], arc: snow ? 1.3 : 0, ao: snow ? null : (lo ? (i, k) => [0.5, 1][k] : (i, k) => [0.42, i % 2 ? 0.62 : 0.8, 1, 0.45][k]) });
}
/**
 * 松树：h 总高，R 最大半径，y0 最低一层离地。每层 = 枝裙（体积）+ 松枝卡片（毛边）+ 压枝的厚雪
 */
export function conifer(S, x, y, z, h, R, o = {}) {
  const f = S.f, m = S.m, G = S.rng, hi = o.hi !== false, y0 = o.y0 ?? h * 0.1, tiers = o.tiers ?? (hi ? max(6, min(S.q < 1 ? 7 : 9, round(3 + h * 0.85))) : 6), snow = o.snow ?? 0.6, green = o.color ?? G.pick(['#5f9a70', '#558f69', '#6c9f6c']), dark = o.dark ?? G.pick(['#3f7550', '#38694a', '#4a7a4e']), seed = G() * 90, top = h - y0;
  m.detail(0).mat('bark', '#6a4a34'); m.cyl(x, y - 0.3, z, h * 0.028 + 0.03, h * 0.022, y0 + 0.5, hi ? 7 : 5, 0);
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers, yy = y0 + top * (1 - (1 - t) ** 1.12), nx = y0 + top * (1 - (1 - (i + 1) / tiers) ** 1.12), r = R * (1 - t) ** 0.86 + h * 0.012, rise = (nx - yy) * (i === tiers - 1 ? 1 : 1.5) + r * 0.1, n = hi ? max(5, round(4.6 + r * 2.2)) : max(5, 9 - i), a0 = i * 2.4 + G();
    m.detail(0).ao = 0.74 + 0.26 * t; m.mat('leaf', dark, { s: 0.22 }); skirt(m, x, y + yy, z, r * (hi ? 0.93 : 1), rise, n, a0, seed + i * 7.3, false, !hi); m.ao = 1;
    if (hi && S.q >= 1) { f.detail(1).mat('smooth', green, { s: 0.3 }); const N = n * 2; for (let j = 0; j < N; j += 2) { const pt = j % 2 === 0, w = noise(j * 1.37 + seed + i * 7.3, (seed + i * 7.3) * 0.7), a = a0 + (j + w * 0.32) / N * TAU, c = cos(a), s = sin(a), L = r * (pt ? 0.62 : 0.5), b = pt ? 0.5 : 0.34; f.ao = 0.8 + 0.2 * t + (G() - 0.5) * 0.12; frond(f, x + c * r * b, y + yy + rise * (pt ? 0.5 : 0.62) + 0.02, z + s * r * b, c, -rise * 0.5 / max(0.2, r * 0.5), s, L * 1.05, min(L * 1.15, TAU * r / N * 2.5 + 0.08), 0.1, 2, 0.14); } f.ao = 1; }
    if (G() < 0.25 + snow) { m.detail(0.5).snow(); skirt(m, x, y + yy + 0.015, z, r * (0.66 + 0.3 * snow) * (hi ? 0.95 : 1), rise, n, a0, seed + i * 7.3, true, !hi || r < 0.35, i === tiers - 1); }
  }
  if (hi) { m.detail(1).snow().lathe(x, y + h * 0.95, z, [[h * 0.016, 0], [h * 0.014, h * 0.02], [0, h * 0.065]], 5, { smooth: -1 }); }
}

/** 广场大圣诞树：高 16.6 m，底层枝条半径约 4.4 m */
export function bigTree(S) {
  const f = S.f, m = S.m, G = S.rng, Hh = 15.9, y0 = 2.3, tiers = 14, R0 = 4.35;
  // 基座：石砌圆台 + 矮围栏 + 积雪
  m.detail(0).mat('ashlar', '#b4b4b0', { s: 0.2 }); m.lathe(0, 0, 0, [[3.32, -0.3], [3.32, 0.1], [3.24, 0.16], [3.24, 0.56], [3.36, 0.62], [3.36, 0.74], [3.3, 0.78], [2.96, 0.78], [2.96, 0.6]], 40, { wrap: true }); m.snow().lathe(0, 0, 0, [[2.96, 0.62], [2.0, 0.78], [0, 0.95]], 32, { smooth: -1, wob: 0.03 }); m.detail(1).lathe(0, 0, 0, [[3.39, 0.73], [3.4, 0.82], [3.28, 0.885], [3.06, 0.87], [2.94, 0.74]], 40, { smooth: -1, wob: 0.012 });
  for (let i = 0; i < 20; i++) { const a = i / 20 * TAU; bulb(S, cos(a) * 3.4, 0.5, sin(a) * 3.4, 0.05, WARMS[i % 3], 4); }
  m.detail(0).mat('bark', '#6b4b35'); m.cyl(0, 0.6, 0, 0.55, 0.4, 4, 12, 0);
  const prof = (t) => R0 * (1 - t) ** 0.88 + 0.22, orn = [], span = Hh - 0.5 - y0, yOf = (t) => y0 + span * (1 - (1 - t) ** 1.1);
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers, yy = yOf(t), r = prof(t), rise = (yOf((i + 1) / tiers) - yy) * (i === tiers - 1 ? 1.1 : 1.75) + r * 0.09, n = round(7 + r * 4.2), a0 = i * 2.4, sd = i * 7.3 + 11;
    m.detail(0).mat('leaf', i % 2 ? '#356a48' : '#3a7350', { s: 0.12 }); skirt(m, 0, yy, 0, r * 0.95, rise, n, a0, sd, false, false);
    f.detail(1); const N = n * 2; for (let j = 0; j < N; j++) {
      const pt = j % 2 === 0, w = noise(j * 1.37 + sd, sd * 0.7), a = a0 + (j + w * 0.32) / N * TAU, c = cos(a), q = sin(a), R = r * (1 + 0.13 * w), wd = min(1.0, TAU * r / N * 2.3 + 0.1);
      f.ao = 0.94 + (G() - 0.5) * 0.12; f.mat('smooth', pt ? '#62a873' : '#558f66', { s: 0.2 }); const b = pt ? 0.56 : 0.44, e = pt ? 1.1 : 0.96, y1 = yy + rise * 0.52, y2 = yy - rise * (pt ? 0.1 : -0.06), L = R * (e - b); frond(f, c * R * b, y1 + 0.03, q * R * b, c, (y2 - y1) / L + 0.12, q, hypot(L, y1 - y2), wd, 0.1, 2, 0.15);
      f.ao = 0.7; f.mat('smooth', '#4f8a60', { s: 0.12 }); if (i < tiers - 1) frond(f, c * R * 0.16, yy + rise * 0.98, q * R * 0.16, c, -0.42 * rise / (R * 0.42), q, hypot(R * 0.42, rise * 0.44), wd * 0.9, 0.04, 1, 0.12); f.ao = 1;
      if (pt) { orn.push([c * R * 0.98, yy - 0.02 * rise, q * R * 0.98, t, a, r]); if (G() < 0.34) { m.detail(1).snow(); clump(m, c * R * 0.76, yy + rise * 0.27 + 0.05, q * R * 0.76, a, R * 0.36, wd * 0.62, 0.1 + r * 0.02); } }
    }
  }
  // 挂球、小礼盒、姜饼、拐杖糖
  const ball = ['#d3201f', '#e8b13a', '#c8d6e8', '#d3201f', '#2f7fd0', '#e8b13a', '#1f8a4c'];
  orn.forEach(([x, y, z, t, a], i) => { if (i % 5 === 3) return; const r = 0.12 + 0.09 * (1 - t) * (0.6 + G() * 0.8), k = i; m.detail(1); if (k % 7 === 5) { m.push(x, y - 0.36, z, -a, 0, 0.2); m.mat('candy', '#ffffff').tube([[0, -0.1, 0], [0, 0.18, 0], [0.03, 0.26, 0], [0.09, 0.28, 0], [0.13, 0.22, 0]], 0.028, 6, { candy: 1.2 }); m.pop(); return; }
    m.mat('smooth', ball[k % 7], { e: 0.32 }).sphere(x, y - r - 0.09, z, r, 9, 1, 5); m.detail(2).mat('smooth', '#e9c25a', { e: 0.2 }).cyl(x, y - 0.1, z, r * 0.24, r * 0.2, 0.05, 6, 0); });
  // 螺旋灯串与金色拉花
  const helix = (turns, ph, off, y1 = Hh - 0.8) => { const out = [], n = round(turns * 26); for (let i = 0; i <= n; i++) { const t = i / n, yy = y0 + 0.1 + (y1 - y0) * t, tt = min(1, (yy - y0) / span), r = prof(1 - (1 - tt) ** (1 / 1.1)) * 0.95 + off, a = ph + t * turns * TAU, sg = 0.1 * sin(i / 26 * TAU * 5); out.push([cos(a) * r, yy + sg, sin(a) * r]); } return out; };
  const g1 = helix(6, 0.4, 0.03), g2 = helix(6, 3.54, 0.03); for (const g of [g1, g2]) { m.detail(1).mat('smooth', '#f0b840', { e: 0.55 }); m.tube(g, 0.045, 4, { caps: false }); let i = 0; for (const p of g) { if (i % 2) { i++; continue; } m.bulb(p[0], p[1], p[2], i++ % 4 ? 0.085 : 0.06, 1); } }
  for (let s = 0; s < 3; s++) { const h = helix(9, s * TAU / 3 + 0.9, 0.12); for (let i = 0; i < h.length; i++) { const p = h[i], q = G() * 0.24 - 0.1; bulb(S, p[0] * (1 + q * 0.12), p[1] + q, p[2] * (1 + q * 0.12), 0.062, s === 0 ? WARMS[i % 3] : BULBS[(i + s) % 5], s === 0 ? 5 : 4.4); } }
  for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3; m.detail(1); at(S, cos(a) * 3.95, 3.0, sin(a) * 3.95, PI / 2 - a); bow(S, 0, 0, 0.1, 0.36); up(S); }
  m.detail(0).mat('smooth', '#ffd76e', { e: 4.2 }); star(m, 0, Hh + 0.42, 0, 0.78, 0.2); m.push(0, 0, 0, PI / 2); star(m, 0, Hh + 0.42, 0, 0.55, 0.18); m.pop(); m.mat('smooth', '#e8b84a', { e: 0.4 }).cyl(0, Hh - 0.9, 0, 0.08, 0.05, 1.0, 6, 0);
  // 基座上的礼物堆（碰撞为 r=2.35、高 1.75 的圆柱）
  const col = [['#b8221f', '#f0d9a0'], ['#1f5f42', '#e23a2c'], ['#e9dfca', '#b8221f'], ['#23538a', '#f2ead8'], ['#2f7f86', '#f3e6cc'], ['#6e1f2c', '#f3e6cc']]; let q = 0;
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
