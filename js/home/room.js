// 屋子本身：四面墙（各自可以隐去）、地板、门、墙外的雪地。墙纸和地板花纹也是用小色块拼的，不用图片。
import { ROOM } from '../data/furniture.js';
import { Kit, dice } from './kit.js';

const H = ROOM.h, PI = Math.PI;
/** 朝屋里（+z）的一片色块；左下角 (x, y) */
const tile = (k, x, y, w, h, c, z = 0) => k.raw([x, y, z, x + w, y, z, x + w, y + h, z, x, y, z, x + w, y + h, z, x, y + h, z], [0, 0, 1], c);
const pave = (k, x, z, w, d, c, y = 0) => k.raw([x, y, z, x, y, z + d, x + w, y, z + d, x, y, z, x + w, y, z + d, x + w, y, z], [0, 1, 0], c);

/** 墙纸：在 [x0, x1] × [y0, y1] 里画一段（门洞两侧和门楣分开画，花纹仍然对得上） */
const PAPER = {
  paper_cream(k, x0, x1, y0, y1) { const s = 0.3; for (let i = Math.floor(x0 / s); i * s < x1; i++) { const a = Math.max(x0, i * s), b = Math.min(x1, i * s + s); tile(k, a, y0, b - a, y1 - y0, i & 1 ? '#f1dfbd' : '#e7cb9d'); if (!(i & 1) && a === i * s && b - a > 0.29) for (let y = 1.35 + (i & 2 ? 0.3 : 0); y < H - 0.3; y += 0.6) if (y - 0.05 > y0 && y + 0.06 < y1) k.star(0.045, 0.003, '#c98f55', i * s + 0.15, y, 0, { k: 4, in: 0.4 }); } },
  paper_pine(k, x0, x1, y0, y1) { const s = 0.24, t = ['#b57a47', '#a96f40', '#bd8350', '#b0753f']; for (let i = Math.floor(x0 / s); i * s < x1; i++) { const a = Math.max(x0, i * s), b = Math.min(x1, i * s + s); tile(k, a, y0, b - a, y1 - y0, t[((i * 7) % 4 + 4) % 4]); tile(k, a, y0, 0.018, y1 - y0, '#6d4425', 0.002); const y = 1.3 + (((i * 13) % 9 + 9) % 9) * 0.2; if (y > y0 && y + 0.06 < y1 && b - a > 0.2) k.cyl(0.022, 0.022, 0.003, '#7f5230', a + 0.12, y, 0, { rx: PI / 2, n: 9, sx: 0.8 }); } },
  paper_night(k, x0, x1, y0, y1) {
    const g = [[0, 0.95, '#3a4f92'], [0.95, 1.6, '#4660a8'], [1.6, 2.3, '#3a5196'], [2.3, H, '#2e4283']]; for (const [a, b, c] of g) { const p = Math.max(a, y0), q = Math.min(b, y1); if (q > p) tile(k, x0, p, x1 - x0, q - p, c); }
    for (let i = Math.floor(x0 / 0.35); i * 0.35 < x1; i++) for (let j = 0; j < 6; j++) { const r = dice(i * 131 + j * 977 + 50021); r(); r(); const x = i * 0.35 + r() * 0.3, y = 1.15 + j * 0.36 + r() * 0.3; if (x < x0 + 0.06 || x > x1 - 0.06 || y < y0 + 0.06 || y > y1 - 0.06) continue; const q = r(); if (q > 0.86) k.star(0.055, 0.003, '#ffdf8f', x, y, 0, {}); else if (q > 0.35) tile(k, x, y, 0.016, 0.016, '#dfe8ff', 0.003); }
  },
  paper_berry(k, x0, x1, y0, y1) { tile(k, x0, y0, x1 - x0, y1 - y0, '#a9444c'); const s = 0.42; for (let i = Math.floor(x0 / s); i * s < x1; i++) for (let j = 2; j < 9; j++) { const x = i * s + (j & 1 ? s / 2 : 0), y = j * 0.36 + 0.42; if (x < x0 + 0.12 || x > x1 - 0.12 || y < y0 + 0.12 || y > y1 - 0.1) continue; for (const q of [-1, 1]) k.star(0.06, 0.003, '#2f7650', x + q * 0.055, y + 0.02, 0, { k: 4, in: 0.42, rz: q * 0.5 }); k.star(0.03, 0.005, '#f0d9a8', x, y - 0.03, 0, { k: 8, in: 0.9 }); } },
};
const TRIM = { paper_cream: ['#f5eddb', '#e6d6b6'], paper_pine: ['#8a5a34', '#74492a'], paper_night: ['#eef2fb', '#cfdaf0'], paper_berry: ['#f3e6cb', '#e0c99c'] };

/** 第 w 面墙的几何；局部坐标：x 沿墙向右（从屋里看），y 向上，z 朝屋里 */
export function wallOf(w, paper, len) {
  const k = new Kit(), L = len / 2, [a, b] = TRIM[paper], door = w === ROOM.door.wall, dx = -ROOM.door.z, hw = ROOM.door.half, dh = ROOM.door.high, spans = door ? [[-L, dx - hw, 0, H], [dx + hw, L, 0, H], [dx - hw, dx + hw, dh, H]] : [[-L, L, 0, H]];
  for (const [x0, x1, y0, y1] of spans) {
    PAPER[paper](k, x0, x1, Math.max(y0, y0 ? y0 : 0.95), y1); if (y0) continue;
    // 护墙板、腰线、踢脚
    tile(k, x0, 0, x1 - x0, 0.95, a); k.box(x1 - x0, 0.05, 0.05, b, (x0 + x1) / 2, 0.93, 0.025).box(x1 - x0, 0.13, 0.035, b, (x0 + x1) / 2, 0, 0.018); const n = Math.max(1, Math.round((x1 - x0) / 0.75)), s = (x1 - x0) / n; for (let i = 0; i < n; i++) { const x = x0 + (i + 0.5) * s; tile(k, x - s * 0.4, 0.21, s * 0.8, 0.64, b, 0.004); tile(k, x - s * 0.4 + 0.025, 0.235, s * 0.8 - 0.05, 0.59, a, 0.007); }
  }
  k.box(len + 0.24, 0.1, 0.16, '#7b4b2c', 0, H, -0.05).box(len, 0.09, 0.07, b, 0, H - 0.09, 0.035); k.box(len + 0.24, H, 0.1, '#6b4128', 0, 0, -0.155);
  if (door) {
    const red = '#b02a36', D = '#8f1f2b'; k.box(2 * hw, dh, 0.06, red, dx, 0, -0.03, {}).box(0.11, dh + 0.1, 0.12, '#f3e6cb', dx - hw - 0.02, 0, 0.03, { r: 0.02 }).box(0.11, dh + 0.1, 0.12, '#f3e6cb', dx + hw + 0.02, 0, 0.03, { r: 0.02 }).box(2 * hw + 0.3, 0.13, 0.15, '#f3e6cb', dx, dh, 0.04, { r: 0.025 });
    for (const q of [-1, 1]) for (const [y, h] of [[0.16, 0.62], [0.92, 0.5]]) k.box(0.42, h, 0.02, D, dx + q * 0.27, y, 0.005, { r: 0.012 }); k.box(0.72, 0.42, 0.02, '#f3e6cb', dx, 1.55, 0.004, { r: 0.012 }).box(0.62, 0.32, 0.012, '#6f95d8', dx, 1.6, 0.016, { m: 2 }).box(0.03, 0.34, 0.03, '#f3e6cb', dx, 1.59, 0.014).box(0.64, 0.03, 0.03, '#f3e6cb', dx, 1.745, 0.014).ball(0.045, '#e2ab46', dx + 0.46, 1.0, 0.055, { m: 1, n: 10 }); k.box(1.05, 0.02, 0.6, '#5b7a4d', dx, 0.004, 0.36, { r: 0.008 }).box(0.9, 0.012, 0.45, '#7d9c68', dx, 0.016, 0.36);
    for (let i = 0; i < 7; i++) k.ball(0.075, i & 1 ? '#2f7650' : '#3c8a5c', dx - 0.54 + i * 0.18, dh + 0.12 + Math.sin((i / 6) * PI) * 0.05, 0.1, { sy: 0.7, sz: 0.6, n: 7 }).ball(0.03, i & 1 ? '#e2ab46' : '#c4303a', dx - 0.45 + i * 0.15, dh + 0.1, 0.15, { n: 6, m: 1 });
  }
  return k.done();
}

const PLANK = { plank_oak: ['#c79a6c', '#be9062', '#cfa476', '#c39566', '#875f3c'], plank_dark: ['#855a3b', '#7a5134', '#8f6342', '#815639', '#4d3020'], plank_snow: ['#dcc7a3', '#d3bc95', '#e4d2b1', '#d8c29c', '#a88d66'] };
export function floorOf(id) {
  const k = new Kit(), W = ROOM.w, D = ROOM.d, r = dice(77);
  if (id === 'plank_tile') { const s = 0.5; pave(k, -W / 2, -D / 2, W, D, '#c9b79a'); for (let i = 0; i < W / s; i++) for (let j = 0; j < D / s; j++) { const v = r() * 0.05; pave(k, -W / 2 + i * s + 0.008, -D / 2 + j * s + 0.008, s - 0.016, s - 0.016, (i + j) & 1 ? [0.4 + v, 0.055, 0.065] : [0.83 + v, 0.74 + v, 0.6 + v], 0.003); } }
  else { const c = PLANK[id], s = 0.25; pave(k, -W / 2, -D / 2, W, D, c[4]); for (let j = 0; j < D / s; j++) { let x = -W / 2 - r() * 1.6; while (x < W / 2) { const l = 1.3 + r() * 1.2, a = Math.max(x, -W / 2), b = Math.min(x + l, W / 2); if (b > a) pave(k, a + 0.005, -D / 2 + j * s + 0.005, b - a - 0.01, s - 0.01, c[(r() * 4) | 0], 0.003); x += l; } } }
  // 屋基的木边
  for (const s of [-1, 1]) k.box(W + 0.5, 0.22, 0.2, '#5c3722', 0, -0.2, s * (D / 2 + 0.13)).box(0.2, 0.22, D + 0.5, '#5c3722', s * (W / 2 + 0.13), -0.2, 0); return k.done();
}

/** 窗外：雪地、小松树、几堆雪 */
export function yardOf() {
  const k = new Kit(), r = dice(19); k.cyl(17, 17, 0.02, '#5f7cb4', 0, -0.24, 0, { n: 48 }); for (let i = 0; i < 26; i++) { const a = i * 2.4, R = 9.6 + r() * 5.6, x = Math.sin(a) * R, z = Math.cos(a) * R, s = 0.8 + r() * 0.9; if (i % 4 === 3) { k.ball(0.9 * s, '#7d99cc', x, -0.35, z, { sy: 0.5, n: 10 }); continue; } k.cyl(0.09 * s, 0.12 * s, 0.4 * s, '#2c2a38', x, -0.25, z, { n: 6 }); for (let j = 0; j < 3; j++) k.cyl(0.02, (0.78 - j * 0.2) * s, 0.95 * s, j === 2 ? '#a9bfe6' : ['#1c3f4a', '#234c55'][j], x, (0.05 + j * 0.55) * s, z, { n: 8, flat: 1 }); }
  return k.done();
}
