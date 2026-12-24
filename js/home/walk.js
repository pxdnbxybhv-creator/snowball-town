// 点地板走过去：在 0.25 米的格子上找路，再把能直走的拐点省掉；到不了的地方走到最近的位置。不依赖画面。
import { ROOM } from '../data/furniture.js';
import { blocked, BODY } from './place.js';

const G = 0.25, NX = Math.round(ROOM.w / G), NZ = Math.round(ROOM.d / G), DIAG = Math.SQRT2;
const cx = (i) => (i + 0.5) * G - ROOM.w / 2, cz = (j) => (j + 0.5) * G - ROOM.d / 2;
const cell = (x, z) => [Math.max(0, Math.min(NX - 1, Math.floor((x + ROOM.w / 2) / G))), Math.max(0, Math.min(NZ - 1, Math.floor((z + ROOM.d / 2) / G)))];

/** 哪些格子站得下人；家具变动后重算一次 */
export function gridOf(boxes, r = BODY) { const free = new Uint8Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) free[j * NX + i] = blocked(cx(i), cz(j), boxes, r) ? 0 : 1; return { free, boxes, r }; }
/** 两点之间能不能直着走 */
export function clear(g, ax, az, bx, bz) { const d = Math.hypot(bx - ax, bz - az), n = Math.ceil(d / 0.1); for (let k = 1; k <= n; k++) if (blocked(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, g.boxes, g.r)) return false; return true; }

/** 从 (x, z) 走到 (tx, tz)：返回拐点 [[x, z], …]，一步都走不了时返回 []。near 为 true 时终点必须离目标不超过 1.1 米，否则返回 null */
export function route(g, x, z, tx, tz, near = false) {
  const [si, sj] = cell(x, z), S = sj * NX + si, cost = new Float32Array(NX * NZ).fill(1e9), from = new Int16Array(NX * NZ).fill(-1), open = [S], done = new Uint8Array(NX * NZ); cost[S] = 0;
  let best = S, bd = Math.hypot(cx(si) - tx, cz(sj) - tz);
  while (open.length) {
    let m = 0; for (let k = 1; k < open.length; k++) if (cost[open[k]] < cost[open[m]]) m = k; const c = open[m]; open[m] = open[open.length - 1]; open.pop(); if (done[c]) continue; done[c] = 1;
    const i = c % NX, j = (c - i) / NX, d = Math.hypot(cx(i) - tx, cz(j) - tz); if (d < bd - 1e-6 && g.free[c]) { bd = d; best = c; if (d < G * 0.72) break; }
    for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) {
      const a = i + u, b = j + v, q = b * NX + a; if ((!u && !v) || a < 0 || b < 0 || a >= NX || b >= NZ || !g.free[q] || done[q]) continue; if (u && v && !(g.free[j * NX + a] && g.free[b * NX + i])) continue;
      const w = cost[c] + (u && v ? DIAG : 1); if (w < cost[q]) { cost[q] = w; from[q] = c; open.push(q); }
    }
  }
  if (near && bd > 1.1) return null; const pts = []; for (let c = best; c >= 0 && c !== S; c = from[c]) pts.push([cx(c % NX), cz(Math.floor(c / NX))]); pts.reverse();
  if (!blocked(tx, tz, g.boxes, g.r) && bd < G) { if (pts.length) pts[pts.length - 1] = [tx, tz]; else pts.push([tx, tz]); }
  const out = []; let p = [x, z], k = 0; while (k < pts.length) { let e = k; for (let q = pts.length - 1; q > k; q--) if (clear(g, p[0], p[1], pts[q][0], pts[q][1])) { e = q; break; } out.push(pts[e]); p = pts[e]; k = e + 1; } return out;
}
