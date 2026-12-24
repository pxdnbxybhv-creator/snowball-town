// 摆放规则：越界、重叠、台面高度、走路碰撞。服务器保存前和页面拖动时用的是同一份代码，不依赖画面。
// 落地、小件、地毯：{ i, x, z, r }，r 为 0–23 的转角格；挂墙：{ i, w, x, y }，w 为墙号，x 沿墙的位置，y 为中心高度。
import { ITEM, ROOM, TURN, CAPS } from '../data/furniture.js';

const EPS = 0.02, snap = (v) => Math.round(v * 20) / 20;
export const angle = (r) => (r / TURN) * Math.PI * 2;
/** 四面墙：法线朝屋里；along 为沿墙方向（从屋里看向右为正） */
export const WALLS = [
  { len: ROOM.w, at: (x) => [x, -ROOM.d / 2], yaw: 0, n: [0, 1] },
  { len: ROOM.d, at: (x) => [ROOM.w / 2, x], yaw: -Math.PI / 2, n: [-1, 0] },
  { len: ROOM.w, at: (x) => [-x, ROOM.d / 2], yaw: Math.PI, n: [0, -1] },
  { len: ROOM.d, at: (x) => [-ROOM.w / 2, -x], yaw: Math.PI / 2, n: [1, 0] },
];

/** 地面上的方框：中心、半宽半深、朝向 */
export function boxOf(o) { const [w, , d] = ITEM[o.i].size, a = angle(o.r || 0); return { x: o.x, z: o.z, a: w / 2, b: d / 2, c: Math.cos(a), s: Math.sin(a) }; }
/** 方框四角 */
const corners = (b) => [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]) => [b.x + i * b.a * b.c + j * b.b * b.s, b.z - i * b.a * b.s + j * b.b * b.c]);
function apart(p, q, ax, az) { let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const [x, z] of p) { const v = x * ax + z * az; a0 = Math.min(a0, v); a1 = Math.max(a1, v); } for (const [x, z] of q) { const v = x * ax + z * az; b0 = Math.min(b0, v); b1 = Math.max(b1, v); } return a1 <= b0 + EPS || b1 <= a0 + EPS; }
/** 两个转过角度的方框是否重叠（分离轴） */
export function hit(A, B) { const p = corners(A), q = corners(B); return !(apart(p, q, A.c, -A.s) || apart(p, q, A.s, A.c) || apart(p, q, B.c, -B.s) || apart(p, q, B.s, B.c)); }
const inside = (b) => corners(b).every(([x, z]) => Math.abs(x) <= ROOM.w / 2 + EPS && Math.abs(z) <= ROOM.d / 2 + EPS);
/** 门口要留空，不然谁也进不来 */
const DOOR = { x: -ROOM.w / 2 + 0.55, z: ROOM.door.z, a: 0.55, b: ROOM.door.half, c: 1, s: 0 };
/** 点在方框里（m 为往里收的边） */
const holds = (b, x, z, m = 0) => { const dx = x - b.x, dz = z - b.z; return Math.abs(dx * b.c - dz * b.s) <= b.a - m && Math.abs(dx * b.s + dz * b.c) <= b.b - m; };

/** 小件脚下的台面：返回托着它的家具下标，直接放地上为 -1 */
export function under(list, k) {
  const o = list[k]; if (ITEM[o.i].kind !== 'small') return -1;
  return list.findIndex((q, j) => j !== k && ITEM[q.i].top && holds(boxOf(q), o.x, o.z, 0.04));
}
export const heightOf = (list, k) => { const j = under(list, k); return j < 0 ? 0 : ITEM[list[j].i].top; };

/** 把一件东西的数值整理成合法格式；不认识的返回 null */
export function tidy(o) {
  const t = o && typeof o === 'object' && Object.hasOwn(ITEM, o.i) ? ITEM[o.i] : null; if (!t || t.kind === 'paper' || t.kind === 'plank') return null; if (!Number.isFinite(o.x)) return null;
  if (t.kind === 'wall') { const w = o.w | 0; return w < 0 || w > 3 || !Number.isFinite(o.y) ? null : { i: o.i, w, x: snap(o.x), y: snap(o.y) }; }
  return Number.isFinite(o.z) ? { i: o.i, x: snap(o.x), z: snap(o.z), r: (((o.r | 0) % TURN) + TURN) % TURN } : null;
}

/** 第 k 件现在放得下吗：'' 可以，'out' 出界，'door' 挡门，'hit' 压到别的东西 */
export function why(list, k) {
  const o = list[k], t = ITEM[o.i];
  if (t.kind === 'wall') {
    const [w, h] = t.size, W = WALLS[o.w]; if (Math.abs(o.x) + w / 2 > W.len / 2 + EPS || o.y - h / 2 < 0.3 - EPS || o.y + h / 2 > ROOM.h - 0.05 + EPS) return 'out';
    if (o.w === ROOM.door.wall && Math.abs(-o.x - ROOM.door.z) < w / 2 + ROOM.door.half + 0.1 && o.y - h / 2 < ROOM.door.high + 0.1) return 'door';
    return list.some((q, j) => j !== k && ITEM[q.i].kind === 'wall' && q.w === o.w && Math.abs(q.x - o.x) < (ITEM[q.i].size[0] + w) / 2 - EPS && Math.abs(q.y - o.y) < (ITEM[q.i].size[1] + h) / 2 - EPS) ? 'hit' : '';
  }
  const b = boxOf(o); if (!inside(b)) return 'out'; if (t.kind === 'rug') return '';
  const on = under(list, k); if (on < 0 && t.solid !== false && hit(b, DOOR)) return 'door';
  if (on >= 0 && !corners(b).every(([x, z]) => holds(boxOf(list[on]), x, z, -0.06))) return 'hit';
  return list.some((q, j) => { if (j === k || j === on) return false; const u = ITEM[q.i]; if (u.kind === 'wall' || u.kind === 'rug') return false; if (u.kind === 'small' && under(list, j) !== on) return false; if (u.kind === 'floor' && on >= 0) return false; return hit(b, boxOf(q)); }) ? 'hit' : '';
}

/** 整屋检查（服务器保存时用）：own 为拥有的数量。返回整理好的清单，或 { bad: 原因 } */
export function checkLayout(raw, own) {
  if (!Array.isArray(raw) || raw.length > CAPS.placed) return { bad: 'many' }; const list = [], n = {};
  for (const r of raw) { const o = tidy(r); if (!o) return { bad: 'item' }; n[o.i] = (n[o.i] || 0) + 1; if (n[o.i] > (own[o.i] || 0)) return { bad: 'own' }; list.push(o); }
  for (let k = 0; k < list.length; k++) { const y = why(list, k); if (y) return { bad: y, at: k }; } return { list };
}

/** 给新拿出来的家具找第一个放得下的位置，从 (x, z) 往外绕圈找；找不到返回 null */
export function findSpot(list, id, x = 0, z = 0) {
  const t = ITEM[id];
  if (t.kind === 'wall') { for (const w of [0, 3, 1, 2]) for (const y of [1.75, 2.4, 1.1]) for (let s = 0; s < WALLS[w].len / 2; s += 0.25) for (const g of [1, -1]) { const o = tidy({ i: id, w, x: s * g, y }); if (!why([...list, o], list.length)) return o; } return null; }
  for (let R = 0; R < 9; R += 0.3) { const n = R ? Math.ceil(R * 8) : 1; for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2, o = tidy({ i: id, x: x + Math.cos(a) * R, z: z + Math.sin(a) * R, r: 0 }); if (!why([...list, o], list.length)) return o; } } return null;
}

// ---------- 走路 ----------
export const BODY = 0.27;
/** 进门站的位置 */
export const ENTRY = { x: -ROOM.w / 2 + 0.75, z: ROOM.door.z, yaw: -Math.PI / 2 };
/** 会挡路的方框 */
export const blocks = (list) => list.filter((o, k) => { const t = ITEM[o.i]; return (t.kind === 'floor' && t.solid !== false) || (t.kind === 'small' && under(list, k) < 0); }).map(boxOf);
/** 把圆形的身体从家具和墙里推出来；直接改写 p */
export function push(p, boxes, r = BODY) {
  for (let n = 0; n < 4; n++) {
    let moved = false;
    for (const b of boxes) {
      const dx = p.x - b.x, dz = p.z - b.z, u = dx * b.c - dz * b.s, v = dx * b.s + dz * b.c, cu = Math.max(-b.a, Math.min(b.a, u)), cv = Math.max(-b.b, Math.min(b.b, v)); let eu = u - cu, ev = v - cv, d = Math.hypot(eu, ev); if (d >= r) continue;
      let ku, kv; if (d > 1e-5) { ku = u + (eu / d) * (r - d); kv = v + (ev / d) * (r - d); } else { const pu = b.a - Math.abs(u), pv = b.b - Math.abs(v); if (pu < pv) { ku = (u < 0 ? -1 : 1) * (b.a + r); kv = v; } else { ku = u; kv = (v < 0 ? -1 : 1) * (b.b + r); } }
      p.x = b.x + ku * b.c + kv * b.s; p.z = b.z - ku * b.s + kv * b.c; moved = true;
    }
    const X = ROOM.w / 2 - r, Z = ROOM.d / 2 - r; p.x = Math.max(-X, Math.min(X, p.x)); p.z = Math.max(-Z, Math.min(Z, p.z)); if (!moved) break;
  }
  return p;
}
/** 走一小步：先沿着障碍滑开，滑不开就留在原地；返回是否走动了 */
export function step(p, dx, dz, boxes, r = BODY) { const q = push({ x: p.x + dx, z: p.z + dz }, boxes, r); if (blocked(q.x, q.z, boxes, r - 0.03) || Math.hypot(q.x - p.x, q.z - p.z) > Math.hypot(dx, dz) + 0.12) return false; const go = Math.hypot(q.x - p.x, q.z - p.z) > 1e-4; p.x = q.x; p.z = q.z; return go; }
export const blocked = (x, z, boxes, r = BODY) => { const p = push({ x, z }, boxes, r); return Math.hypot(p.x - x, p.z - z) > 0.03; };
