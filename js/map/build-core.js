// 建模零件库：窗、门、屋顶与积雪、冰凌、彩灯、松枝、花环、灯笼、招牌、雨棚……供各建筑共用。
// S = 当前区块的构建上下文：S.m 主材质网格，S.f 松枝网格，S.smoke 烟囱口，S.rng 随机数，S.q 画质系数（1 或 0.5）。
import { noise, TAU } from './geo.js';
const { cos, sin, PI, hypot, max, min, abs, atan2, floor, round, sqrt } = Math;

export const BULBS = ['#ffb84a', '#ff3a2a', '#3fd060', '#3a9cff', '#ff7a1e'];
export const WARMS = ['#ffc060', '#ffb04a', '#ffcf80'];
const ICE = '#b8dcff';

/** 在主网格与松枝网格上同时压入同一变换 */
export function at(S, x, y, z, ry = 0, rx = 0, rz = 0, s = 1) { S.m.push(x, y, z, ry, rx, rz, s); S.f.push(x, y, z, ry, rx, rz, s); }
export function up(S) { S.m.pop(); S.f.pop(); }
/** 局部坐标 → 世界坐标 */
export function world(S, x, y, z) { const m = S.m.m; return [m[0] * x + m[3] * y + m[6] * z + m[9], m[1] * x + m[4] * y + m[7] * z + m[10], m[2] * x + m[5] * y + m[8] * z + m[11]]; }

// ---------- 灯 ----------
export function bulb(S, x, y, z, r = 0.04, color, e = 4.2) {
  const c = color || S.rng.pick(BULBS), ph = 0.05 + S.rng() * 0.95; if (!S.bulbs) { S.m.mat('smooth', c, { e, ph }).bulb(x, y, z, r); return; }
  const m = S.m, q = m.pt(x, y, z), k = hypot(m.m[0], m.m[1], m.m[2]); S.bulbs.push([q[0], q[1], q[2], r * k, c, e, ph, m.lod]);     // 见 dynamic.js：全镇灯泡一次画完
}
/** 悬链线灯串：a→b，下垂 sag，每 step 米一颗 */
export function lightString(S, a, b, sag, o = {}) {
  const m = S.m, L = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = max(2, round(L / (o.step ?? 0.42))), k = max(3, min(12, round(L / 0.7))), at_ = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t], pal = o.warm ? WARMS : BULBS;
  const l = m.lod; m.detail(o.wire ?? 2).mat('smooth', '#1c2420'); const pts = []; for (let i = 0; i <= k; i++) pts.push(at_(i / k)); m.tube(pts, o.wr ?? 0.012, 3, { caps: false }); m.detail(l);
  for (let i = 0; i < n; i++) { const p = at_((i + 0.5) / n); bulb(S, p[0], p[1] - (o.r ?? 0.045) * 1.3, p[2], o.r ?? 0.045, pal[(i + (o.off | 0)) % pal.length], o.e ?? 4.2); }
}
/** 檐口短垂灯串：沿一条线每 span 米一小段 */
export function eaveLights(S, a, b, o = {}) { const L = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = max(1, round(L / (o.span ?? 1.25))); for (let i = 0; i < n; i++) { const p = (t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t); lightString(S, p(i / n), p((i + 1) / n), o.sag ?? 0.12, { step: 0.26, r: 0.036, off: i * 2, ...o }); } }
/** 壁灯/挂灯：小铁皮灯笼 */
export function lantern(S, x, y, z, k = 1, e = 4.5) {
  const m = S.m; m.push(x, y, z, 0, 0, 0, k); m.mat('smooth', '#20242a'); m.lathe(0, 0, 0, [[0, 0], [0.095, 0], [0.105, 0.03], [0.085, 0.045]], 6); m.lathe(0, 0.27, 0, [[0.085, 0], [0.13, 0.0], [0.05, 0.09], [0.03, 0.13], [0, 0.14]], 6);
  for (let i = 0; i < 3; i++) { const a = i * TAU / 3 + 0.5; m.box(cos(a) * 0.088, 0.04, sin(a) * 0.088, 0.014, 0.235, 0.014, 0); }
  m.mat('smooth', '#ffc56e', { e }).lathe(0, 0.045, 0, [[0.05, 0], [0.074, 0.05], [0.074, 0.17], [0.05, 0.225]], 6); m.snow().snowCap(0, 0.33, 0, 0.1, 0.075, 7, 0.02); m.pop();
}

// ---------- 雪与冰 ----------
/** 一排冰凌：沿 a→b 随机分布 */
export function icicles(S, a, b, dens = 4, len = 0.34) {
  const m = S.m, L = hypot(b[0] - a[0], b[2] - a[2]), n = round(L * dens * S.q), l = m.lod; m.detail(2);
  for (let i = 0; i < n; i++) { const t = S.rng(), g = noise(t * L * 0.9 + a[0], a[2] * 1.7); if (g < -0.25) continue; const h = len * (0.35 + 0.9 * S.rng()) * (0.7 + 0.5 * g), r = 0.017 + h * 0.055; m.mat('smooth', ICE, { e: 0.05 }).lathe(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - h, a[2] + (b[2] - a[2]) * t, [[0, 0], [r * 0.45, h * 0.4], [r, h]], 4, { smooth: -1 }); } m.detail(l);
}
/**
 * 双坡屋顶（屋脊沿局部 X）：两片带厚度的瓦面 + 山墙封檐板 + 一整张圆润的雪毯 + 冰凌 + 檐口灯。
 * L 屋脊长（不含出挑） half 半跨 e 檐高 r 矢高
 */
export function gableRoof(S, L, half, e, r, o = {}) {
  const m = S.m, over = o.over ?? 0.45, end = o.end ?? 0.32, th = atan2(r, half), sl = hypot(half + over, r * (half + over) / half), X = L / 2 + end, T = o.t ?? 0.3, c = cos(th), s = sin(th), l0 = m.lod;
  m.detail(0);
  for (const q of [0, PI]) { m.push(0, e + r, 0, q, th); m.mat('shingle', o.color ?? '#5a4a48', { s: 0.35 }); m.box(0, -0.13, sl / 2 - 0.03, L + end * 2, 0.13, sl, 0.02); m.detail(1).mat('timber', o.trim ?? '#4a2f20', { s: 0.2 }); for (const k of [-1, 1]) m.box(k * (X + 0.02), -0.2, sl / 2 - 0.02, 0.06, 0.24, sl + 0.05, 0.015, 'z'); m.box(0, -0.2, sl - 0.03, L + end * 2, 0.16, 0.05, 0.012, 'x'); m.detail(0); m.pop(); }
  if (!o.bare) { m.detail(2).mat('timber', o.trim ?? '#4a2f20'); const n = round(L / 0.85); for (const k of [-1, 1]) for (let i = 0; i <= n; i++) { const x = -L / 2 + L * i / n, a = half + over * 0.86; m.push(x, e + r - r * a / half - 0.2, k * a, 0, k * th); m.box(0, -0.02, 0, 0.09, 0.12, 0.34, 0); m.pop(); } }
  // 雪毯
  const seed = (o.seed ?? S.rng() * 90), Xs = [[-X + 0.03, 0], [-X - 0.045, 0.3], [-X - 0.03, 0.78], [-X + 0.16, 1]], lite = o.lite || L < 3.4, st = max(2, round((2 * X - 0.32) / (o.step ?? (S.q < 1 ? 1.0 : 0.62)))), us = [];
  if (lite) Xs.splice(2, 1); for (const p of Xs) us.push(p); for (let i = 1; i < st; i++) us.push([-X + 0.16 + (2 * X - 0.32) * i / st, 1]); for (const p of [...Xs].reverse()) us.push([-p[0], p[1]]);
  const prof = [[sl - 0.16, 0, 0.01], [sl + 0.005, 0, 0.09], [sl + 0.085, 0.32, 0.03], [sl + 0.01, 0.8, 0], [sl - 0.2, 1, 0], [sl * 0.62, 1.03, 0], [sl * 0.3, 1.0, 0], [0.16, 1.0, 0]].filter((_, i) => (lite ? i === 1 || i === 2 || i === 3 || i === 5 : i !== 6)), vs = [];
  for (const p of prof) vs.push([-1, ...p]); vs.push([0, 0, 1.12, 0]); for (const p of [...prof].reverse()) vs.push([1, ...p]);
  m.detail(0.5).snow(); const retreat = (x, k) => max(0, noise(x * 0.42 + seed, k * 7.3 + seed) - 0.18) * (o.melt ?? 0.55);
  m.surf(us, vs, (u, v) => {
    const [x, hx] = u, [k, a0, h0, dr] = v; let a = a0; const rt = retreat(x, k); if (a0 > sl * 0.6) a -= rt * (a0 - sl * 0.6) / (sl * 0.4);
    const n = noise(x * 0.9 + seed, k * a * 0.7 + 3), h = (h0 === 0 ? 0 : T * h0 * hx * (1 + 0.24 * n)), y = e + r - a * s, z = k * a * c, dd = dr * (0.6 + 0.9 * (noise(x * 1.7 + seed, k * 3) + 0.5)) * hx + (hx === 0 ? 0.02 : 0);
    if (k === 0) return [x, e + r + h * 1.02 + (hx === 0 ? -0.03 : 0), 0];
    return [x, y + c * h - dd, z + k * s * h];
  }, { arc: 1 });
  if (o.ice !== false) for (const k of [-1, 1]) { const a = sl + 0.03; icicles(S, [-X, e + r - a * s - 0.02, k * a * c], [X, e + r - a * s - 0.02, k * a * c], o.ice ?? 3.2); }
  m.detail(l0);
  return { th, sl, X, eaveY: e + r - sl * s, eaveZ: sl * c };
}
/** 山墙三角（局部 XY 平面，朝 ±Z 两面） */
export function gableWall(m, half, y, r, z, dep = 0.12) { const s = m.inv; for (const k of [1, -1]) { m._need(3, 1); const n = k, a = m.v(-half * k, y, z * k, 0, 0, n, -half * s, y * s), b = m.v(half * k, y, z * k, 0, 0, n, half * s, y * s), c = m.v(0, y + r, z * k, 0, 0, n, 0, (y + r) * s); m.t(a, b, c); } }
/** 四棱锥尖顶 + 雪 */
export function pyramid(S, x, y, z, w, h, color = '#4c5a62', o = {}) {
  const m = S.m, k = w / 2, seg = 4; m.mat('shingle', color, { s: 0.4 }); m.push(x, y, z, PI / 4); const R = k * Math.SQRT2;
  m.lathe(0, 0, 0, o.flare ? [[R - 0.05, -0.1], [R + 0.14, -0.06], [R * 0.82, h * 0.13], [R * 0.4, h * 0.5], [0, h]] : [[R - 0.05, -0.08], [R + 0.08, -0.05], [0, h]], seg, { smooth: 2 });
  m.snow(); const lo = o.lo ?? 0.0, p = o.flare ? [[R * 0.9, h * 0.05], [R + 0.17, -0.09], [R + 0.18, 0.05], [R * 0.86, h * 0.17], [R * 0.47, h * 0.49], [R * 0.2, h * 0.79], [0.04, h * 1.02]] : [[R * 0.96, 0.02], [R + 0.13, -0.08], [R + 0.13, 0.08], [R * 0.52, h * 0.5 + 0.1], [0.05, h * 1.02]];
  m.lathe(0, lo, 0, p, seg * 2, { smooth: -1, wob: 0.05 }); m.pop();
  if (o.finial !== false) { m.mat('smooth', '#e8b84a', { e: 0.25 }); m.cyl(x, y + h, z, 0.03, 0.02, 0.5, 6, 0); m.sphere(x, y + h + 0.5, z, 0.09, 8); }
}

// ---------- 松枝 ----------
/** 一根松枝卡片：从 (x,y,z) 沿 (dx,dy,dz) 伸出，末端下垂 droop */
export function frond(f, x, y, z, dx, dy, dz, len, wid, droop, segs = 3, fold = 0.18, nUp = 0.55, face = null) {
  const l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; let sx = dz, sz = -dx; const q = hypot(sx, sz); if (q < 1e-3) { sx = 1; sz = 0; } else { sx /= q; sz /= q; }
  let sy = 0, ox = 0, oy = -1, oz = 0; if (face) { sx = dy * face[2] - dz * face[1]; sy = dz * face[0] - dx * face[2]; sz = dx * face[1] - dy * face[0]; const k = hypot(sx, sy, sz) || 1, n = hypot(face[0], face[1], face[2]); sx /= -k; sy /= -k; sz /= -k; ox = -face[0] / n; oy = -face[1] / n; oz = -face[2] / n; }   // 花环、花彩：卡片正对 face
  f._need((segs + 1) * 3, segs * 4); const b = f.vn;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs, d = droop * t * t * len, px = x + dx * len * t, py = y + dy * len * t - d, pz = z + dz * len * t, w = wid / 2, ny = face ? face[1] : 1, nx = face ? face[0] : dx * nUp, nz = face ? face[2] : dz * nUp;
    const e = fold * wid; f.v(px - sx * w + ox * e, py - sy * w + oy * e, pz - sz * w + oz * e, nx - sx * 0.45, ny - sy * 0.45, nz - sz * 0.45, 0.14, t); f.v(px, py, pz, nx, ny, nz, 0.5, t); f.v(px + sx * w + ox * e, py + sy * w + oy * e, pz + sz * w + oz * e, nx + sx * 0.45, ny + sy * 0.45, nz + sz * 0.45, 0.86, t);
  }
  for (let i = 0; i < segs; i++) for (let k = 0; k < 2; k++) { const a = b + i * 3 + k; f.t(a, a + 1, a + 3); f.t(a + 1, a + 4, a + 3); }
}
/** 花环（局部 XY 平面，正面 +Z） */
export function wreath(S, x, y, z, r = 0.36, o = {}) {
  const f = S.f, m = S.m, n = o.n ?? 16, l = m.lod, lf = f.lod; f.detail(1);
  for (let i = 0; i < n; i++) for (const k of [0, 1]) { const a = (i + k * 0.5) / n * TAU, t = a + (k ? 0.5 : 0.12), c = cos(a), q = sin(a), R = r * (k ? 1.02 : 0.98); f.mat('smooth', k ? '#74b083' : '#5c9a70'); frond(f, x + c * R, y + q * R, z + r * (k ? 0.12 : 0.18), -sin(t), cos(t), 0.1, r * 0.6, r * (k ? 0.46 : 0.4), -0.04, 1, 0.06, 0, [c * (k ? 0.6 : -0.3), q * (k ? 0.6 : -0.3) + 0.12, 0.9]); }
  m.detail(1).mat('leaf', '#3d7049', { s: 0.1 }); const p = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * TAU; p.push([x + cos(a) * r, y + sin(a) * r, z + r * 0.05]); } m.tube(p, r * 0.2, 5, { caps: false });
  m.detail(2); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU + 0.3; m.mat('smooth', '#d8261c', { e: 0.25 }).bulb(x + cos(a) * r, y + sin(a) * r, z + r * 0.27, r * 0.095, 1); } if (o.lit !== false) for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; bulb(S, x + cos(a) * r * 1.02, y + sin(a) * r * 1.02, z + r * 0.3, 0.024, WARMS[i % 3], 4); }
  m.detail(1); bow(S, x, y - r * 0.98, z + r * 0.26, r * 0.62, o.bow); m.detail(l); f.detail(lf);
}
/** 蝴蝶结 */
export function bow(S, x, y, z, s = 0.2, color = '#c91f1c') {
  const m = S.m; m.mat('cloth', color, { s: 0.2 }); for (const k of [-1, 1]) { m.push(x, y, z, 0, 0, k * 0.42); m.surf([0, 0.4, 1], [0, 0.4, 0.8, 1.2, 1.6, 2], (u, v) => { const a = v * PI, w = sin(min(1, u * 1.2) * PI * 0.5) * 0.36; return [k * u * s, cos(a) * w * s * (0.35 + u * 0.75), sin(a) * w * s * 0.75]; }, { flip: k < 0 }); m.pop(); m.push(x, y, z, 0, 0, k * 0.5); m.box(k * s * 0.12, -s * 1.15, 0, s * 0.26, s * 1.1, 0.012, 0); m.pop(); }
  m.bulb(x, y, z + s * 0.12, s * 0.18, 1);
}
/** 松枝花彩：沿折线铺枝条，可带灯和蝴蝶结 */
export function garland(S, pts, o = {}) {
  const f = S.f, m = S.m, r = o.r ?? 0.11, l = m.lod; m.detail(1).mat('leaf', '#3d7049', { s: 0.35 }).tube(pts, r * 0.55, 5, { caps: false });
  let acc = 0; const st = (o.step ?? 0.13) * 1.15; f.mat('smooth', '#6fa87c', { s: 0.45 }); let flip = 0;
  for (let i = 0; i < pts.length - 1; i++) { const a = pts[i], b = pts[i + 1], L = hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); for (; acc < L; acc += st / S.q) { const t = acc / L, w = 0.8, d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L, (b[2] - a[2]) / L];
    // 两侧交替外张，像捆扎的松枝
    const q = S.rng(), an = (flip++ % 3) * 2.1 + q, ox = cos(an), oy = sin(an), nx = d[1] * 0 - d[2], nz = d[0], nl = hypot(nx, nz) || 1, sx = nl > 0.2 ? nx / nl : 1, sz = nl > 0.2 ? nz / nl : 0, ux = abs(d[1]) > 0.8 ? 1 : 0, uy = 1 - ux, X = a[0] + d[0] * L * t, Y = a[1] + d[1] * L * t, Z = a[2] + d[2] * L * t, dx = d[0] * w + (sx * ox + ux * oy) * 0.7, dy = d[1] * w + uy * oy * 0.7, dz = d[2] * w + sz * ox * 0.7 + 0.12;
    frond(f, X, Y, Z, dx, dy, dz, r * 2.5, r * 1.7, 0.1, 1, 0.1, 0.4, [sx * ox * 0.6 + ux * oy * 0.6, 0.35 + uy * oy * 0.7, sz * ox * 0.6 + 0.35]);
    if (o.lit !== false && S.rng() < 0.42) { m.detail(2); bulb(S, X + (sx * ox + ux * oy) * r * 0.9, Y + uy * oy * r * 0.9, Z + abs(sz * ox) * r * 0.7 + r * 0.5, 0.026, S.rng.pick(o.warm ? WARMS : BULBS), 4); m.detail(1); } } acc -= L; }
  m.detail(l);
}

// ---------- 门窗 ----------
/** 贴图格：小窗 8 种、橱窗 8 种、招牌 24 种 → [层名, uv] */
export const winCell = (i) => { i = ((i % 8) + 8) % 8; const k = i & 3, c = k & 1, r = k >> 1; return [i < 4 ? 'win0' : 'win1', [c / 2 + 0.004, 0.5 - r / 2 + 0.004, c / 2 + 0.496, 1 - r / 2 - 0.004]]; };
export const shopCell = (i) => { i &= 7; const k = i & 3, c = k & 1, r = k >> 1; return [i < 4 ? 'shop0' : 'shop1', [c / 2 + 0.004, 0.5 - r / 2 + 0.004, c / 2 + 0.496, 1 - r / 2 - 0.004]]; };
export const SHOP = { bread: 0, books: 1, toys: 2, candy: 3, candles: 4, hats: 5, clocks: 6, cups: 7 };
export const SIGNS = ['微光烛坊', '炉火面包房', '鹿角咖啡', '红围巾裁缝', '胡桃木玩具', '雪页书屋', '拐杖糖铺', '极光邮局', '云杉钟表', '银铃乐器', '冰刀小屋', '湖畔热饮', '北风帽店', '姜饼工坊', '羊毛织坊', '松针茶馆', '圣诞小镇站', '雪橇驿站', '旋转木马', '市政厅', '热可可', '姜饼屋', '烤栗子', '售票处'];
const signCell = (i) => { const k = i % 12, c = k & 1, r = k >> 1; return [i < 12 ? 'sign0' : 'sign1', [c / 2 + 0.002, 1 - (r + 1) / 6 + 0.002, c / 2 + 0.498, 1 - r / 6 - 0.002]]; };
/** 单扇窗：中心 x、底 y、贴在 z=0 平面上。o:{trim,cell,e,mull:[竖,横],shut 百叶颜色,box 花箱,arch} */
export function win(S, x, y, w, h, o = {}) {
  const m = S.m, l0 = m.lod, tr = o.trim ?? '#efe6d6', f = 0.075, d = o.deep ?? 0.085, [ln, uv] = o.shop !== undefined ? shopCell(o.shop) : winCell(o.cell ?? floor(S.rng() * 8));
  m.detail(0).mat(ln, '#ffffff', { e: o.e ?? 1.75, ph: 0 }); m.quad([x - w / 2, y, 0.014], [x + w / 2, y, 0.014], [x + w / 2, y + h, 0.014], [x - w / 2, y + h, 0.014], uv);
  m.detail(1).mat('smooth', tr); const F = (a, b, ww, hh, g) => m.panel(a, b, 0, ww, hh, d, 0.014, g); F(x - w / 2 - f / 2, y - f, f, h + f * 2); F(x + w / 2 + f / 2, y - f, f, h + f * 2); F(x, y - f, w, f, 'x'); F(x, y + h, w, f, 'x');
  const [mv, mh] = o.mull ?? [1, 2]; m.detail(1); for (let i = 1; i <= mv; i++) m.bar(x - w / 2 + w * i / (mv + 1), y, 0.014, 0.034, h, 0.036); for (let i = 1; i <= mh; i++) m.bar(x, y + h * i / (mh + 1) - 0.016, 0.014, w, 0.032, 0.032);
  m.panel(x, y - f - 0.055, 0, w + 0.26, 0.06, 0.16, 0.014, 'x'); m.panel(x, y + h + f - 0.005, 0, w + 0.24, 0.06, 0.115, 0.012, 'x');
  m.snow(); m.snowPad(x, y - f + 0.004, 0.085, w + 0.2, 0.15, 0.075, { ov: 0.012, dr: 0.02, step: 0.6 }); m.detail(2).snowPad(x, y + h + f + 0.054, 0.058, w + 0.2, 0.1, 0.06, { ov: 0.012, dr: 0.015, step: 0.8 });
  if (o.shut) for (const k of [-1, 1]) { const sw = w * 0.48, X = x + k * (w / 2 + f + sw / 2 + 0.01); m.detail(1).mat('paint', o.shut, { s: 0.15 }); m.panel(X, y - 0.04, 0, sw, h + 0.08, 0.046, 0.008); m.detail(2); for (const q of [0.16, 0.8]) m.bar(X, y + h * q, 0.045, sw - 0.04, 0.07, 0.022); }
  if (o.box) { m.detail(1).mat('timber', '#6a3f26', { s: 0.1 }); m.box(x, y - f - 0.27, 0.15, w + 0.06, 0.2, 0.22, 0.016, 'x'); const fr = S.f; fr.mat('smooth', '#86b58f', { s: 0.8 }); const n = round((w + 0.1) / 0.13 * S.q); for (let i = 0; i < n; i++) { const a = x - w / 2 + (i + 0.5) / n * w; frond(fr, a, y - f - 0.1, 0.16, (S.rng() - 0.5) * 1.2, 0.55, 0.8, 0.26 + S.rng() * 0.1, 0.17, 0.75, 2, 0.1); } m.detail(2); for (let i = 0; i < 5; i++) m.mat('smooth', '#d8261c', { e: 0.15 }).bulb(x + (i / 4 - 0.5) * w * 0.86, y - f - 0.06, 0.27, 0.04, 1); }
  m.detail(l0);
}
/** 圆顶窗/圆窗 */
export function roundWin(S, x, y, r, o = {}) {
  const m = S.m, [ln, u] = winCell(o.cell ?? 5); m.detail(0).mat(ln, '#ffffff', { e: o.e ?? 1.7 }); m._need(18, 16); const cu = (u[0] + u[2]) / 2, cv = (u[1] + u[3]) / 2, ru = (u[2] - u[0]) / 2, c = m.v(x, y, 0.014, 0, 0, 1, cu, cv), b = m.vn; for (let i = 0; i <= 16; i++) { const a = i / 16 * TAU; m.v(x + cos(a) * r, y + sin(a) * r, 0.014, 0, 0, 1, cu + cos(a) * ru, cv + sin(a) * ru); } for (let i = 0; i < 16; i++) m.t(c, b + i, b + i + 1);
  m.detail(1).mat('smooth', o.trim ?? '#efe6d6'); const p = []; for (let i = 0; i <= 16; i++) { const a = i / 16 * TAU; p.push([x + cos(a) * r, y + sin(a) * r, 0.03]); } m.tube(p, 0.05, 5, { caps: false }); m.box(x, y - r, 0.03, 0.035, r * 2, 0.03, 0); m.box(x, y - 0.017, 0.03, r * 2, 0.034, 0.03, 0);
}
/** 哥特尖拱窗（教堂） */
export function lancet(S, x, y, w, h, o = {}) {
  const m = S.m, [ln, u] = winCell(o.cell ?? 0), n = 7, pts = [[-w / 2, 0], [w / 2, 0]]; for (let i = 0; i <= n; i++) { const t = i / n * PI / 3; pts.push([-w / 2 + w * cos(t), h - w * 0.87 + w * sin(t)]); } for (let i = n - 1; i >= 0; i--) { const t = i / n * PI / 3; pts.push([w / 2 - w * cos(t), h - w * 0.87 + w * sin(t)]); }
  m.detail(0).mat(ln, o.color ?? '#ffffff', { e: o.e ?? 1.9 }); m._need(pts.length + 1, pts.length); const c = m.v(x, y + h * 0.5, 0.02, 0, 0, 1, (u[0] + u[2]) / 2, (u[1] + u[3]) / 2), b = m.vn; for (const p of pts) m.v(x + p[0], y + p[1], 0.02, 0, 0, 1, u[0] + (u[2] - u[0]) * (p[0] / w + 0.5), u[1] + (u[3] - u[1]) * p[1] / h); for (let i = 0; i < pts.length; i++) m.t(c, b + i, b + (i + 1) % pts.length);
  m.detail(1).mat('smooth', o.trim ?? '#b9b2a6'); m.tube([...pts.slice(1), pts[0]].map((p) => [x + p[0], y + p[1], 0.04]), 0.065, 5, { caps: false }); m.box(x, y, 0.04, 0.04, h * 0.95, 0.04, 0); m.box(x, y - 0.09, 0.08, w + 0.25, 0.09, 0.18, 0.015, 'x'); m.detail(2).box(x, y + h * 0.35, 0.04, w, 0.035, 0.035, 0); m.box(x, y + h * 0.62, 0.04, w, 0.035, 0.035, 0); m.snow().snowPad(x, y, 0.09, w + 0.18, 0.15, 0.08, { ov: 0.01, dr: 0.02 });
}
/** 木门：中心 x、底 y=0.15（门前石阶）。o:{color,trim,w,h,wreath,glass} */
export function door(S, x, y, o = {}) {
  const m = S.m, w = o.w ?? 1.05, h = o.h ?? 2.1, c = o.color ?? '#7a2420', tr = o.trim ?? '#efe6d6', l0 = m.lod;
  m.detail(1).mat('smooth', tr); m.panel(x - w / 2 - 0.07, y, 0, 0.14, h + 0.12, 0.125, 0.016); m.panel(x + w / 2 + 0.07, y, 0, 0.14, h + 0.12, 0.125, 0.016); m.panel(x, y + h, 0, w + 0.44, 0.17, 0.15, 0.018, 'x');
  m.detail(0).mat('paint', c); m.box(x, y, 0.02, w, h, 0.05, 0.004); m.detail(1).mat('timber', c); for (const k of [-1, 1]) { m.panel(x + k * w * 0.42, y, 0.037, w * 0.14, h, 0.03, 0.006); } for (const q of [0.02, 0.44, 0.93]) m.panel(x, y + h * q, 0.037, w * 0.72, min(0.11, h * (1 - q)), 0.028, 0.006, 'x');
  if (o.glass !== false) { const [ln, uv] = winCell(o.cell ?? 0); m.mat(ln, '#ffffff', { e: 1.7 }).quad([x - w * 0.3, y + h * 0.52, 0.05], [x + w * 0.3, y + h * 0.52, 0.05], [x + w * 0.3, y + h * 0.92, 0.05], [x - w * 0.3, y + h * 0.92, 0.05], uv); }
  m.detail(2).mat('smooth', '#d9a441').sphere(x + w * 0.36, y + h * 0.47, 0.095, 0.035, 6); m.detail(1).snow().snowPad(x, y + h + 0.17, 0.08, w + 0.4, 0.15, 0.09, { ov: 0.015, dr: 0.02 });
  if (o.wreath !== false) wreath(S, x, y + h * 0.68, 0.085, 0.25, { n: 10, lit: false });
  m.detail(l0);
}
/** 招牌板（贴墙，中心 x、底 y） */
export function sign(S, name, x, y, w = 2.3, z = 0.06, o = {}) {
  const i = SIGNS.indexOf(name); if (i < 0) return; const m = S.m, h = w / 3, [ln, uv] = signCell(i), l0 = m.lod;
  m.detail(1).mat('timber', o.frame ?? '#5a3a22', { s: 0.3 }); m.box(x, y - 0.05, z, w + 0.12, h + 0.1, 0.09, 0.02, 'x'); m.mat(ln, '#ffffff', { e: o.e ?? 0.42 }).quad([x - w / 2, y, z + 0.047], [x + w / 2, y, z + 0.047], [x + w / 2, y + h, z + 0.047], [x - w / 2, y + h, z + 0.047], uv);
  if (o.two) m.quad([x + w / 2, y, z - 0.047], [x - w / 2, y, z - 0.047], [x - w / 2, y + h, z - 0.047], [x + w / 2, y + h, z - 0.047], uv);
  m.snow().snowPad(x, y + h + 0.05, z, w + 0.1, 0.09, 0.085, { ov: 0.03, dr: 0.035 }); m.detail(l0);
}
/** 条纹雨棚：x 中心、挂点 y、宽 w、出挑 d、落差 h */
export function awning(S, x, y, w, d, h, c1 = '#b5231f', c2 = '#f4ead8', o = {}) {
  const m = S.m, n = max(3, round(w / 0.32)), l0 = m.lod, sw = w / n;
  m.detail(1); for (let i = 0; i < n; i++) { const a = x - w / 2 + i * sw, sag = 0.03; m.mat('cloth', i & 1 ? c2 : c1, { s: 0 }); m.surf([a, a + sw], [0, 0.5, 1, 1.0001, 1.12], (u, v, _, k) => [u, y - h * v + (k === 1 ? -sag : 0) - (k === 4 ? 0.1 : 0), d * min(1, v)], { flip: false }); m.surf([a, a + sw], [0, 1], (u, v) => [u, y - h * v - 0.012, d * v], { flip: true }); if (!o.plain) { m._need(3, 1); const p = m.v(a, y - h - 0.12 * h, d, 0, 0, 1, 0, 0), q = m.v(a + sw / 2, y - h - 0.12 * h - 0.09, d, 0, 0, 1, 0.5, 0), r = m.v(a + sw, y - h - 0.12 * h, d, 0, 0, 1, 1, 0); m.t(p, q, r); } }
  // 棚面积雪：顺着斜面的一张薄毯，下缘不到边，露出条纹
  if (o.snow !== false) { m.snow(); const t = 0.13, k = o.cover ?? 0.8, sd = S.rng() * 50, us = [0, 0.012, 0.04, 0.12], U = [...us.map((v) => v), 0.3, 0.5, 0.7, ...us.map((v) => 1 - v).reverse()], E = [0, 0.6, 0.95, 1, 1, 1, 1, 1, 0.95, 0.6, 0]; m.surf(U, [0, 0.25, 0.55, 0.8, 0.94, 1, 0.985], (u, v, i, j) => { const kk = k * (1 + 0.16 * noise(u * w * 1.6 + sd, sd)) * v, th = t * E[i] * [0.7, 1, 1, 0.95, 0.7, 0.3, 0][j] * (1 + 0.3 * noise(u * w * 1.4 + sd, v * 2)); return [x - w / 2 + 0.02 + u * (w - 0.04), y - h * kk + th + 0.004, d * kk + th * 0.4]; }); }
  m.detail(l0);
}
/** 墙面贴木梁：平面内两点，宽 w，凸出 0.05 */
export function strut(m, ax, ay, bx, by, w = 0.17, z = 0.02, dep = 0.075) { m.strip(ax, ay, bx, by, z - dep / 2, w, dep, 0.014); }
