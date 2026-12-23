// 建筑：木筋房商铺、原木屋、市政厅钟楼、可穿行的车站大厅/谷仓、教堂、长棚站台、小棚屋、售票亭。
// 每个函数都以物件自身的局部坐标建模（正面朝 +Z），尺寸与 layout.js 里的碰撞体一一对应。
import { noise, TAU } from './geo.js';
import { at, up, world, lightString, eaveLights, lantern, icicles, gableRoof, gableWall, pyramid, wreath, garland, win, roundWin, lancet, door, sign, awning, strut, bulb, SHOP, WARMS } from './build-core.js';
const { cos, sin, PI, max, min, abs, round, hypot } = Math;

/** 外墙四面：把局部坐标搬到每面墙的底边中点，+Z 朝外 */
function face(S, i, w, d, fn, z = 0) { at(S, [0, w / 2, 0, -w / 2][i], 0, [d / 2, 0, -d / 2, 0][i] + z, [0, PI / 2, PI, -PI / 2][i]); fn(i % 2 ? d : w); up(S); }

// 每栋房子的配色：灰泥、木梁、首层材质与颜色、门窗漆色、百叶、瓦、雨棚、橱窗
const P = [
  { pl: '#efd29a', tb: '#4b2d1b', gm: 'brick', gc: '#c9bfb6', tr: '#efe3cc', ac: '#7d2424', rf: '#6a5450', aw: ['#9c2320', '#f2e6d0'], shop: 'candles' },
  { pl: '#f3e0bd', tb: '#5b3720', gm: 'paint', gc: '#a35a28', tr: '#f3e8d2', ac: '#8a451c', rf: '#7a4a3a', aw: ['#c46a22', '#f6ead2'], shop: 'bread' },
  { pl: '#e2cda6', tb: '#3b2618', gm: 'paint', gc: '#2f5442', tr: '#ecdfc4', ac: '#274b3a', rf: '#4e5a5e', aw: ['#2d5c46', '#f0e6cf'], shop: 'cups' },
  { pl: '#efc3a6', tb: '#4d2c1c', gm: 'paint', gc: '#93302c', tr: '#f3e6d4', ac: '#8f2a28', rf: '#5c4a4c', aw: ['#b02a28', '#f4ead8'], shop: 'hats' },
  { pl: '#f1dca6', tb: '#40291a', gm: 'paint', gc: '#1f6150', tr: '#f2e7cf', ac: '#b03126', rf: '#7c4438', aw: ['#1f6a56', '#f4e6c4'], shop: 'toys' },
  { pl: '#bcd0d6', tb: '#352a26', gm: 'paint', gc: '#2a4c78', tr: '#eee6d6', ac: '#274670', rf: '#4a5766', aw: ['#2c5288', '#eee8dc'], shop: 'books' },
  { pl: '#f5cdc3', tb: '#5c332a', gm: 'paint', gc: '#c04350', tr: '#fbeee6', ac: '#b8323e', rf: '#7a4b46', aw: ['#d0333c', '#fdf3ec'], shop: 'candy' },
  { pl: '#ead9b4', tb: '#3a2c22', gm: 'paint', gc: '#235c80', tr: '#efe6d2', ac: '#1f5474', rf: '#50585e', aw: ['#23638a', '#efe6d2'], shop: 'books' },
  { pl: '#dccba6', tb: '#3f2c1e', gm: 'ashlar', gc: '#a7a39a', tr: '#e9dfca', ac: '#2f5038', rf: '#55504c', aw: ['#2f5a3e', '#e9dfc4'], shop: 'clocks' },
  { pl: '#c9d6b6', tb: '#473120', gm: 'brick', gc: '#c2b4a8', tr: '#efe8d4', ac: '#a8842c', rf: '#70504a', aw: ['#b8862a', '#f2e8cc'], shop: 'clocks' },
  { pl: '#a83c2c', tb: '#f1e8d8', gm: 'siding', gc: '#a8382a', tr: '#f4ecdc', ac: '#f0e6d2', rf: '#4c5258', shop: 'cups', wood: 1 },
  { pl: '#2f6468', tb: '#f0e8d8', gm: 'siding', gc: '#326a6e', tr: '#f2eadb', ac: '#c8452e', rf: '#5c4a44', shop: 'cups', wood: 1 },
  { pl: '#ccd8d8', tb: '#33302e', gm: 'ashlar', gc: '#9ea6ac', tr: '#eceadf', ac: '#2c4a74', rf: '#4a5058', aw: ['#31568a', '#eceadf'], shop: 'hats' },
  { pl: '#d99654', tb: '#6b3a1e', gm: 'brick', gc: '#d0b8a0', tr: '#fff6e6', ac: '#8f3a22', rf: '#8a5038', aw: ['#b8492a', '#fff2dc'], shop: 'bread' },
  { pl: '#efe0cc', tb: '#4e2f26', gm: 'paint', gc: '#6a3350', tr: '#f2e6d8', ac: '#6a2c4a', rf: '#5e4a50', aw: ['#7d3454', '#f3e6d8'], shop: 'hats' },
  { pl: '#d9d0a0', tb: '#35301e', gm: 'paint', gc: '#35593c', tr: '#ece4c8', ac: '#3a5c34', rf: '#56604e', aw: ['#3d6b45', '#ece4c8'], shop: 'cups' },
];

export function house(S, p) {
  const m = S.m, C = P[p.c % P.length], { w, d, f1, j, e, r } = p, bd = p.bd, W = w + j * 2, D = d + j * 2, G = S.rng, hut = !!C.wood || !j && !bd;
  const small = e < 4;                                                             // 单层小屋
  // 主体
  m.detail(0).mat(C.gm, C.gc); m.wall(0, -0.5, 0, w, (j ? f1 : e) + 0.5, d, 0.03);
  m.detail(1).mat('ashlar', '#9aa0a6', { s: 0.5 }); m.wall(0, -0.5, 0, w + 0.07, 0.82, d + 0.07, 0.03);
  if (j) { m.detail(0).mat('plaster', C.pl); m.wall(0, f1, 0, W, e - f1, D, 0.02); }
  else if (!small) { m.mat('plaster', C.pl); m.wall(0, f1, 0, w + 0.02, e - f1, d + 0.02, 0.02); }
  const T = (o) => m.mat('timber', C.tb, { s: 0.25, ...o });
  const faces = bd ? [0, 1, 3] : [0, 1, 2, 3];
  // 首层
  for (const i of faces) face(S, i, w, d, (L) => {
    if (i === 0) shopFront(S, p, C, L, small);
    else {
      const n = max(1, round(L / 3.1)), back = i === 2 && !small;
      for (let q = 0; q < n; q++) { const x = ((q + 0.5) / n - 0.5) * L; if (back && q === (p.c % n)) { door(S, x, 0.02, { color: C.ac, trim: C.tr, cell: p.c, h: 2.05 }); lantern(S, x + 0.85, 1.85, 0.16, 0.9); continue; } win(S, x, 0.98, 0.98, 1.2, { trim: C.tr, shut: n < 3 || q % 2 === 0 ? C.ac : null, cell: p.c * 3 + i + q, mull: [1, 2], box: back && q !== (p.c % n) }); }
      if (C.gm === 'ashlar' || C.gm === 'brick') return; m.detail(1).mat('smooth', C.tr); for (const k of [-1, 1]) m.box(k * (L / 2 - 0.06), 0.3, 0.012, 0.16, (small ? e : f1) - 0.3, 0.05, 0.008);
    }
  });
  if (small) { roofs(S, p, C, W, D, e, r, G); return; }
  // 二层出挑处的梁头
  m.detail(1); T(); for (const k of [-1, 1]) { m.box(0, f1 - 0.02, k * (D / 2 - 0.02), W + 0.08, 0.22, 0.14, 0.02, 'x'); m.box(k * (W / 2 - 0.02), f1 - 0.02, 0, 0.14, 0.22, D + 0.08, 0.02, 'z'); }
  if (j) { m.detail(2); const n = round(W / 0.62); for (const k of bd ? [1] : [-1, 1]) for (let i = 0; i <= n; i++) m.box(-W / 2 + 0.12 + (W - 0.24) * i / n, f1 - 0.17, k * (d / 2 + j / 2 + 0.04), 0.13, 0.17, j + 0.14, 0.02, 'z'); }
  // 二层木筋与窗
  for (const i of faces) face(S, i, W, D, (L) => {
    const gable = (p.g === 'f') === (i % 2 === 0), n = max(1, round(L / 2.35)), ww = 0.95, y0 = f1 + 0.95, hh = 1.22, X = (q) => ((q + 0.5) / n - 0.5) * (L - 0.5), z = 0.018;
    m.detail(1); T(); const post = (x, a, b, wd = 0.16) => strut(m, x, a, x, b, wd, z);
    post(-L / 2 + 0.09, f1 + 0.18, e, 0.18); post(L / 2 - 0.09, f1 + 0.18, e, 0.18); strut(m, -L / 2, e - 0.1, L / 2, e - 0.1, 0.18, z); strut(m, -L / 2 + 0.18, y0 - 0.2, L / 2 - 0.18, y0 - 0.2, 0.13, z);
    for (let q = 0; q < n; q++) { const x = X(q), a = ww / 2 + 0.17; post(x - a, f1 + 0.18, e - 0.18, 0.13); post(x + a, f1 + 0.18, e - 0.18, 0.13); if (!(i === 0 && p.sign && abs(x - (p.door ?? 0)) < 1.5)) { m.detail(2); strut(m, x - a + 0.05, f1 + 0.22, x + a - 0.05, y0 - 0.26, 0.09, z); strut(m, x + a - 0.05, f1 + 0.22, x - a + 0.05, y0 - 0.26, 0.09, z); m.detail(1); } }
    const gap = X(0) - (ww / 2 + 0.25) + L / 2 - 0.18; if (gap > 0.4) for (const k of [-1, 1]) { const a = k * (L / 2 - 0.2), b = k * (L / 2 - 0.14 - gap); strut(m, a, f1 + 0.25, b, e - 0.2, 0.12, z); }
    if (n > 1) for (let q = 0; q < n - 1; q++) { const a = X(q) + ww / 2 + 0.25, b = X(q + 1) - ww / 2 - 0.25; if (b - a > 0.45) strut(m, q % 2 ? a : b, f1 + 0.2, q % 2 ? b : a, e - 0.2, 0.11, z); }
    for (let q = 0; q < n; q++) win(S, X(q), y0, ww, hh, { trim: C.tr, cell: p.c * 5 + i * 3 + q * 2 + 1, box: i === 0 && q % 2 === (p.c & 1), e: G() < 0.16 ? 0.25 : 1.75 });
    if (gable) { // 山墙
      const R = r, H = L / 2; m.detail(0).mat('plaster', C.pl); at(S, 0, 0, 0); m._need(3, 1); const s = m.inv, a = m.v(-H, e, 0, 0, 0, 1, -H * s, e * s), b = m.v(H, e, 0, 0, 0, 1, H * s, e * s), c = m.v(0, e + R, 0, 0, 0, 1, 0, (e + R) * s); m.t(a, b, c); up(S);
      m.detail(1); T(); strut(m, -H, e + 0.08, H, e + 0.08, 0.2, z); const ym = e + R * 0.52, hm = H * 0.48; strut(m, -hm - 0.1, ym, hm + 0.1, ym, 0.14, z);
      for (const k of [-1, 1]) { strut(m, k * H * 0.98, e + 0.06, 0, e + R * 0.98, 0.17, z); strut(m, k * 0.62, e + 0.18, k * 0.62, ym, 0.13, z); strut(m, k * H * 0.72, e + 0.18, k * 0.66, ym - 0.06, 0.11, z); } strut(m, 0, ym, 0, e + R - 0.1, 0.13, z);
      if (R > 2.4) win(S, 0, e + 0.36, 0.74, min(1, R * 0.52 - 0.52), { trim: C.tr, cell: p.c + 3, mull: [1, 1] });
    }
  });
  if (p.sign) { at(S, p.door ?? 0, f1 + 0.16, D / 2); sign(S, p.sign, 0, 0, 2.05, 0.09, { frame: C.tb }); for (const k of [-1, 1]) { m.detail(2).mat('smooth', '#1f2226').tube([[k * 0.62, 0.86, 0.02], [k * 0.62, 1.0, 0.2], [k * 0.62, 0.96, 0.34], [k * 0.62, 0.88, 0.36]], 0.014, 4); m.mat('smooth', '#ffcf86', { e: 4 }).sphere(k * 0.62, 0.84, 0.36, 0.045, 6); m.detail(1); } up(S); }
  roofs(S, p, C, W, D, e, r, G);
}
function shopFront(S, p, C, L, small) {
  const m = S.m, dx = p.door, y = 0.15, H = L / 2;
  const segs = dx === null || dx === undefined ? [[-H + 0.2, H - 0.2]] : [[-H + 0.2, dx - 0.85], [dx + 0.85, H - 0.2]];
  if (dx !== null && dx !== undefined) {
    m.detail(0).mat('paver', '#a9adb2', { s: 0.6 }); m.box(dx, -0.5, 0.4, 1.7, 0.65, 0.8, 0.03);
    door(S, dx, y, { color: C.ac, trim: C.tr, cell: p.c }); lantern(S, dx + 0.95, 1.92, 0.2, 1.1); lantern(S, dx - 0.95, 1.92, 0.2, 1.1);
    if (!C.aw || p.c % 3 === 0) garland(S, [[dx - 0.72, 0.5, 0.12], [dx - 0.74, 1.5, 0.12], [dx - 0.7, 2.42, 0.13], [dx, 2.52, 0.14], [dx + 0.7, 2.42, 0.13], [dx + 0.74, 1.5, 0.12], [dx + 0.72, 0.5, 0.12]], { r: 0.1, warm: true });
  }
  for (const [a, b] of segs) {
    const l = b - a; if (l < 1.1) continue; const n = max(1, round(l / 2.5)), ww = min(1.95, l / n - 0.34), wh = small ? 1.35 : 1.5;
    for (let i = 0; i < n; i++) { const x = a + l * (i + 0.5) / n; win(S, x, 0.82, ww, wh, { trim: C.tr, shop: SHOP[C.shop] + (i & 1 ? 0 : 0), mull: [2, 0], e: 1.9, deep: 0.1 }); m.detail(1).mat('paint', C.ac); m.box(x, 0.34, 0.03, ww + 0.1, 0.32, 0.05, 0.012); }
    if (C.aw && !small) awning(S, (a + b) / 2, 2.78, min(l - 0.05, n * (ww + 0.34)), 0.95, 0.4, C.aw[0], C.aw[1]);
    else if (small) eaveLights(S, [a, 2.42, 0.13], [b, 2.42, 0.13], { warm: true });
  }
  m.detail(1).mat('smooth', C.tr); for (const k of [-1, 1]) m.box(k * (H - 0.08), 0.3, 0.02, 0.2, (small ? p.e : p.f1) - 0.3, 0.08, 0.015);
}
function roofs(S, p, C, W, D, e, r, G) {
  const m = S.m, f = p.g === 'f', L = f ? D : W, half = (f ? W : D) / 2, small = e < 4; if (f) at(S, 0, 0, 0, PI / 2);
  if (small && true) for (const k of [-1, 1]) { at(S, 0, 0, 0, k > 0 ? PI / 2 : -PI / 2); at(S, 0, 0, L / 2 + 0.003); m.detail(0).mat(C.gm, C.gc); m._need(3, 1); const s = m.inv; m.t(m.v(-half, e, 0, 0, 0, 1, -half * s, e * s), m.v(half, e, 0, 0, 0, 1, half * s, e * s), m.v(0, e + r, 0, 0, 0, 1, 0, (e + r) * s)); m.detail(1).mat('smooth', C.tr); strut(m, -half, e, half, e, 0.13, 0.015); roundWin(S, 0, e + r * 0.36, 0.32, { trim: C.tr }); up(S); up(S); }
  const R = gableRoof(S, L, half, e, r, { color: C.rf, trim: small ? C.tr : C.tb, t: 0.3 });
  // 老虎窗
  if (!f && !small) { const n = p.bd ? 1 : 2; for (const k of p.bd ? [1] : [1, -1]) for (let i = 0; i < n; i++) dormer(S, k * ((i + 0.5) / n - 0.5) * L * 0.92 + (n === 1 ? L * 0.12 : 0), half, e, r, k, C, p.c + i); }
  const col = { warm: (p.c % 3) !== 1 };
  for (const k of p.bd ? [1] : [1, -1]) eaveLights(S, [-R.X * k, R.eaveY - 0.12, k * (R.eaveZ + 0.02)], [R.X * k, R.eaveY - 0.12, k * (R.eaveZ + 0.02)], col);
  for (const k of [1, -1]) for (const q of [1, -1]) eaveLights(S, [k * (R.X + 0.07), R.eaveY - 0.1, q * (R.eaveZ - 0.02)], [k * (R.X + 0.07), e + r - 0.18, 0], { ...col, sag: 0.05, span: 1.6 });
  if (f) up(S);
  if (p.ch && !p.bd || p.ch && p.c % 2) { const [x, z] = p.ch; chimney(S, x, e, z, 0.75, r + 0.75, small ? 'rubble' : 'brick'); }
}
function chimney(S, x, y, z, w, h, mat = 'brick') {
  const m = S.m; m.detail(0).mat(mat, mat === 'brick' ? '#cbb8ac' : '#a4a6a8'); m.box(x, y, z, w - 0.08, h - 0.12, w - 0.08, 0.02); m.detail(1).mat('paver', '#a7a49e'); m.box(x, y + h - 0.2, z, w + 0.06, 0.13, w + 0.06, 0.025); m.mat('smooth', '#9c4f34'); m.cyl(x, y + h - 0.07, z, 0.15, 0.12, 0.32, 8); m.snow().snowPad(x, y + h - 0.07, z, w + 0.02, w + 0.02, 0.13, { ov: 0.03, dr: 0.06, step: 0.35 });
  S.smoke.push(world(S, x, y + h + 0.28, z));
}
function dormer(S, x, half, e, r, k, C, c) {
  const m = S.m, zf = half * 0.74, y = e + r * (1 - zf / half) - 0.1, dl = half * 0.98; at(S, x, y, k * zf, k > 0 ? 0 : PI);
  m.detail(0).mat('plaster', C.pl); m.box(0, 0, -dl / 2, 1.3, 1.3, dl, 0.015); m._need(3, 1); m.t(m.v(-0.65, 1.3, 0, 0, 0, 1, 0, 0), m.v(0.65, 1.3, 0, 0, 0, 1, 0.5, 0), m.v(0, 1.95, 0, 0, 0, 1, 0.25, 0.25));
  m.detail(1).mat('timber', C.tb); for (const q of [-1, 1]) { strut(m, q * 0.58, 0, q * 0.58, 1.3, 0.14, 0.02); strut(m, q * 0.65, 1.3, 0, 1.94, 0.12, 0.02); } strut(m, -0.65, 1.3, 0.65, 1.3, 0.12, 0.02); win(S, 0, 0.32, 0.72, 0.84, { trim: C.tr, cell: c + 2, mull: [1, 1] });
  at(S, 0, 0, -dl / 2, PI / 2); gableRoof(S, dl, 0.65, 1.3, 0.65, { over: 0.2, end: 0.2, t: 0.2, bare: true, ice: false, color: C.rf, trim: C.tb, melt: 0.2 }); up(S); up(S);
}

// ---------- 原木小屋 ----------
export function cabin(S, p) {
  const m = S.m, { w, d, e, r } = p, R = 0.145, n = round((e + 0.1) / 0.262), G = S.rng; m.detail(0).mat('timber', '#3a2416'); m.box(0, -0.6, 0, w - 0.24, e + 0.6, d - 0.24, 0);
  const log = (ax, ay, az, bx, by, bz, c) => { m.detail(1).mat('timber', c, { s: 0.35 }); m.along(ax, ay, az, bx, by, bz); m.lathe(0, 0, 0, [[R, 0], [R, m.len]], 7); for (const q of [0, 1]) { m.push(0, q * m.len, 0, 0, q ? -PI / 2 : PI / 2); m.mat('misc', '#d9b48a'); m._need(8, 7); const u = 0.75, v = 0.75, c0 = m.v(0, 0, 0, 0, 0, 1, u, v), b = m.vn; for (let i = 0; i <= 7; i++) { const a = i / 7 * TAU; m.v(cos(a) * R, sin(a) * R, 0, 0, 0, 1, u + cos(a) * 0.24, v + sin(a) * 0.24); } for (let i = 0; i < 7; i++) m.t(c0, b + i, b + i + 1); m.pop(); } m.pop(); };
  const col = ['#8a5a36', '#7d4f2e', '#96653e', '#855433'];
  for (let i = 0; i < n; i++) { const y = -0.05 + i * 0.262, o = 0.13; log(-w / 2 - o, y, d / 2 - R, w / 2 + o, y, d / 2 - R, col[i % 4]); log(-w / 2 - o, y, -d / 2 + R, w / 2 + o, y, -d / 2 + R, col[(i + 1) % 4]); log(w / 2 - R, y + 0.131, -d / 2 - o, w / 2 - R, y + 0.131, d / 2 + o, col[(i + 2) % 4]); log(-w / 2 + R, y + 0.131, -d / 2 - o, -w / 2 + R, y + 0.131, d / 2 + o, col[(i + 3) % 4]); }
  for (const i of [0, 1, 2, 3]) face(S, i, w, d, (L) => {
    if (i % 2 === 0) { m.detail(0).mat('siding', '#8a5a36'); m._need(3, 1); const s = m.inv, H = L / 2; m.t(m.v(-H, e, -0.03, 0, 0, 1, -H * s, e * s), m.v(H, e, -0.03, 0, 0, 1, H * s, e * s), m.v(0, e + r, -0.03, 0, 0, 1, 0, (e + r) * s)); m.detail(1).mat('timber', '#5b3720'); strut(m, -H, e, H, e, 0.17, 0.0); roundWin(S, 0, e + r * 0.36, 0.34, { trim: '#5b3720' }); }
    if (i === 0) { m.detail(0).mat('deck', '#8b7a68', { s: 0.75 }); m.box(0, -0.6, 0.55, 2, 0.78, 1.1, 0.02, 'x'); door(S, 0, 0.18, { color: '#2f5a3c', trim: '#5b3720', cell: 1, h: 1.95 }); lantern(S, 0.88, 1.78, 0.2, 1.15); win(S, -1.62, 0.95, 0.9, 1.0, { trim: '#5b3720', shut: null, cell: 2, box: true }); win(S, 1.85, 0.95, 0.72, 1.0, { trim: '#5b3720', cell: 5, mull: [1, 1] }); garland(S, [[-0.72, 0.6, 0.12], [-0.72, 2.18, 0.14], [0, 2.36, 0.16], [0.72, 2.18, 0.14], [0.72, 0.6, 0.12]], { r: 0.11, warm: true }); }
    else win(S, 0.1, 0.95, 1.05, 1.05, { trim: '#5b3720', shut: i === 2 ? null : '#2f5a3c', cell: i + 3, box: i !== 2 });
  });
  at(S, 0, 0, 0, PI / 2); const Q = gableRoof(S, d, w / 2, e, r, { color: '#6a5140', trim: '#5b3720', t: 0.36 }); for (const k of [1, -1]) for (const q of [1, -1]) eaveLights(S, [k * (Q.X + 0.07), Q.eaveY - 0.1, q * Q.eaveZ], [k * (Q.X + 0.07), e + r - 0.18, 0], { warm: true, sag: 0.05, span: 1.4 }); for (const k of [1, -1]) eaveLights(S, [-Q.X, Q.eaveY - 0.12, k * Q.eaveZ], [Q.X, Q.eaveY - 0.12, k * Q.eaveZ], { warm: true }); up(S);
  m.detail(0).mat('rubble', '#a2a4a8', { s: 0.3 }); m.box(p.ch[0], -0.5, p.ch[1], 0.85, e + r + 0.95, 0.85, 0.05); m.snow().snowPad(p.ch[0], e + r + 0.45, p.ch[1], 0.85, 0.85, 0.15, { ov: 0.03, dr: 0.06, step: 0.4 }); S.smoke.push(world(S, p.ch[0], e + r + 0.65, p.ch[1]));
}

// ---------- 市政厅 ----------
const HALL = '#d9cfbd', STONE = '#b9bcc0';
export function cityhall(S) {
  const m = S.m, tr = '#ece4d2', G = S.rng;
  for (const s of [-1, 1]) {
    m.detail(0).mat('ashlar', HALL); m.wall(s * 7.6, -0.5, 0, 11, 6.9, 9, 0.04); m.detail(1).mat('paver', STONE, { s: 0.5 }); m.wall(s * 7.6, -0.5, 0, 11.08, 1.0, 9.08, 0.03); m.mat('paver', '#cfc8ba', { s: 0.7 }); m.box(s * 7.6, 3.28, 0, 11.12, 0.2, 9.12, 0.03, 'x'); m.box(s * 7.6, 6.12, 0, 11.24, 0.3, 9.24, 0.05, 'x');
    at(S, s * 7.6, 0, 0); for (const i of [0, 1, 2, 3]) { if (i === (s > 0 ? 3 : 1)) continue; face(S, i, 11, 9, (L) => {
      const n = i % 2 ? 3 : 4; for (let q = 0; q < n; q++) { const x = ((q + 0.5) / n - 0.5) * (L - 0.4); win(S, x, 0.98, 1.12, 1.72, { trim: tr, cell: q * 3 + i, mull: [1, 2], box: i === 0 && q % 2 === 0 }); win(S, x, 3.95, 1.05, 1.5, { trim: tr, cell: q + 2 + i, mull: [1, 2] }); }
      m.detail(1).mat('paver', '#d8d2c6'); for (let q = 0; q <= n; q++) { const x = (q / n - 0.5) * (L - 0.4); m.box(x, 0.5, 0.02, 0.3, 5.7, 0.09, 0.02); }
      if (i === 0) for (let q = 1; q < n; q++) { const x = (q / n - 0.5) * (L - 0.4); m.detail(1).mat('cloth', q % 2 ? '#a81f1f' : '#1f5a38'); m.surf([-0.3, 0, 0.3], [0, 0.4, 0.8, 1.2, 1.6, 2.0], (u, v) => [x + u, 5.7 - v - (v > 1.9 ? (0.3 - abs(u)) * 0.7 : 0), 0.12 + 0.03 * sin(v * 4 + x)]); m.mat('smooth', '#e0b050', { e: 0.2 }); m.beam(x - 0.38, 5.72, 0.12, x + 0.38, 5.72, 0.12, 0.05, 0.05, 0.01); wreath(S, x, 5.05, 0.17, 0.2, { n: 8, lit: false }); }
    }); }
    const R = gableRoof(S, 11, 4.5, 6.4, 3.2, { color: '#46606a', trim: '#d8d2c6', t: 0.34 }); for (const k of [1, -1]) eaveLights(S, [-R.X, R.eaveY - 0.12, k * R.eaveZ], [R.X, R.eaveY - 0.12, k * R.eaveZ], { warm: true }); for (const k of [1, -1]) for (const x of [-2.6, 2.6]) dormer(S, x, 4.5, 6.4, 3.2, k, { pl: HALL, tb: '#d8d2c6', tr, rf: '#46606a' }, 3);
    // 山墙
    face(S, s > 0 ? 1 : 3, 11, 9, (L) => { m.detail(0).mat('ashlar', HALL); m._need(3, 1); const u = m.inv; m.t(m.v(-4.5, 6.4, 0, 0, 0, 1, -4.5 * u, 6.4 * u), m.v(4.5, 6.4, 0, 0, 0, 1, 4.5 * u, 6.4 * u), m.v(0, 9.6, 0, 0, 0, 1, 0, 9.6 * u)); roundWin(S, 0, 7.5, 0.55, { trim: tr }); });
    up(S);
    chimney(S, s * 11, 6.4, -2.2, 0.8, 3.9);
    // 门洞墩柱
    for (const z of [4.7, -4.7]) { m.detail(0).mat('ashlar', '#cfc9bd'); m.wall(s * 2.55, -0.5, z, 1.1, 4.0, 0.9, 0.05); m.detail(1).mat('paver', '#cfc8ba'); m.box(s * 2.55, 0.1, z, 1.18, 0.25, 0.98, 0.04); m.box(s * 2.55, 2.7, z, 1.2, 0.2, 1.0, 0.04); at(S, s * 2.55, 0, z > 0 ? z + 0.45 : z - 0.45, z > 0 ? 0 : PI); lantern(S, 0, 2.05, 0.2, 1.5); up(S); }
  }
  // 门洞上方与拱圈
  m.detail(0).mat('ashlar', HALL); m.wall(0, 3.4, 0, 4.3, 3.0, 9, 0.02); m.mat('ashlar', '#cfc9bd'); m.wall(0, 3.5, 0, 6.2, 3.1, 10.3, 0.05); m.detail(1).mat('paver', '#cfc8ba', { s: 0.8 }); m.box(0, 6.5, 0, 6.5, 0.24, 10.6, 0.05, 'x');
  for (const z of [5.16, -5.16]) { const k = z > 0 ? 1 : -1; m.detail(1).mat('paver', '#ddd6c8'); const A = 13; for (let i = 0; i < A; i++) { const a = -0.62 + 1.24 * (i + 0.5) / A, R0 = 3.55; m.push(sin(a) * R0, 3.72 - R0 + cos(a) * R0 - 0.13, z, 0, 0, -a); m.box(0, 0, k * 0.02, 0.33, i === 6 ? 0.52 : 0.4, 0.14, 0.025); m.pop(); } }
  // 门洞内的顶板圆角、灯与花彩
  m.detail(1).mat('siding', '#7a5236'); m.box(0, 3.34, 0, 4.2, 0.07, 9, 0, 'z'); for (const z of [-3, 0, 3]) { m.mat('timber', '#5a3822'); m.box(0, 3.14, z, 4.2, 0.22, 0.22, 0.02, 'x'); m.mat('smooth', '#22262b'); m.beam(0, 3.14, z, 0, 2.8, z, 0.03); lantern(S, 0, 2.38, z, 1.5); }
  for (const k of [1, -1]) { at(S, 0, 0, k * 5.2, k > 0 ? 0 : PI); garland(S, [[-2.02, 0.7, 0], [-2.04, 2.4, 0.02], [-1.6, 3.12, 0.05], [0, 3.42, 0.06], [1.6, 3.12, 0.05], [2.04, 2.4, 0.02], [2.02, 0.7, 0]], { r: 0.17, step: 0.1 }); wreath(S, 0, 4.75, 0.04, 0.66, { n: 24 }); if (k > 0) sign(S, '市政厅', 0, 5.6, 2.2, 0.06); up(S); }
  // 钟楼
  m.detail(0).mat('ashlar', HALL); m.wall(0, 6.6, 1.6, 5.6, 8.9, 5.6, 0.06); m.detail(1).mat('paver', '#d8d2c6', { s: 0.6 }); for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(a * 2.68, 6.6, 1.6 + b * 2.68, 0.5, 8.9, 0.5, 0.05); m.box(0, 10.0, 1.6, 5.8, 0.24, 5.8, 0.04); m.box(0, 15.42, 1.6, 6.2, 0.36, 6.2, 0.08); m.box(0, 15.78, 1.6, 5.7, 0.3, 5.7, 0.06);
  at(S, 0, 0, 1.6); for (const i of [0, 1, 2, 3]) face(S, i, 5.6, 5.6, () => {
    lancet(S, 0, 7.1, 1.05, 2.3, { cell: i, trim: '#d8d2c6' }); const cy = 12.65, R = 1.72; m.detail(0).mat('misc', '#ffffff', { e: 1.5 }); m.quad([-R, cy - R, 0.05], [R, cy - R, 0.05], [R, cy + R, 0.05], [-R, cy + R, 0.05], [0.002, 0.502, 0.498, 0.998]);
    m.detail(1).mat('smooth', '#caa24a', { e: 0.1 }); const c = []; for (let q = 0; q <= 28; q++) { const a = q / 28 * TAU; c.push([cos(a) * R * 0.97, cy + sin(a) * R * 0.97, 0.07]); } m.tube(c, 0.11, 6, { caps: false }); m.mat('paver', '#d8d2c6'); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { m._need(3, 1); const q = R + 0.02; m.t(...(x * y > 0 ? [[x * q, cy + y * q], [x * q * 0.3, cy + y * q], [x * q, cy + y * q * 0.3]] : [[x * q, cy + y * q], [x * q, cy + y * q * 0.3], [x * q * 0.3, cy + y * q]]).map((v) => m.v(v[0], v[1], 0.055, 0, 0, 1, v[0], v[1]))); }
    S.clock.push(world(S, 0, cy, 0.13).concat([S.m.m[6], S.m.m[8]]));
    m.snow().detail(1).snowPad(0, 15.78, 0.1, 5.9, 0.28, 0.14, { ov: 0.03, dr: 0.08 }); eaveLights(S, [-3, 15.36, 0.36], [3, 15.36, 0.36], { warm: true });
  });
  // 钟亭
  for (const a of [-1, 1]) for (const b of [-1, 1]) { m.detail(0).mat('timber', '#e6dcc8'); m.box(a * 1.85, 16.08, b * 1.85, 0.42, 2.15, 0.42, 0.04); } m.mat('timber', '#e6dcc8'); m.box(0, 18.0, 0, 4.4, 0.28, 4.4, 0.05, 'x'); m.detail(1).box(0, 16.05, 0, 3.4, 0.75, 3.4, 0.04); m.mat('smooth', '#d9a53c', { e: 0.35 }); m.lathe(0, 16.95, 0, [[0.62, 0], [0.6, 0.06], [0.42, 0.3], [0.34, 0.7], [0.2, 0.86], [0, 0.9]], 14); m.mat('smooth', '#ffc870', { e: 3 }).sphere(0, 17.78, 0, 0.16, 8);
  pyramid(S, 0, 18.28, 0, 4.7, 6.2, '#46606a', { flare: true }); up(S);
  // 尖顶星星
  m.detail(1).mat('smooth', '#ffd36a', { e: 3.2 }); star(m, 0, 25.0, 1.6, 0.42, 0.12);
}
/** 五角星（XY 平面） */
export function star(m, x, y, z, R, t) { m._need(24, 20); for (const k of [1, -1]) { const c = m.v(x, y, z + t * k, 0, 0, k, 0, 0), b = m.vn; for (let i = 0; i < 10; i++) { const a = PI / 2 + i * PI / 5, r = i % 2 ? R * 0.44 : R; m.v(x + cos(a) * r, y + sin(a) * r, z, cos(a) * 0.5, sin(a) * 0.5, k * 0.8, 0, 0); } for (let i = 0; i < 10; i++) if (k > 0) m.t(c, b + i, b + (i + 1) % 10); else m.t(c, b + (i + 1) % 10, b + i); } }

export function terrace(S) {
  const m = S.m; m.detail(0).mat('ashlar', '#bdbbb4', { s: 0.3 }); m.wall(0, -0.5, 0, 7, 1.18, 2.5, 0.03); m.mat('paver', '#b4b8bc', { s: 0.55 }); m.box(0, 0.68, 0, 7.04, 0.12, 2.54, 0.025); for (const s of [-1, 1]) { m.box(s * 3.95, -0.5, 0, 0.9, 0.9, 2.5, 0.03); }
  m.mat('paver', '#cdc7ba'); m.box(0, 0.8, 1.1, 7, 0.12, 0.3, 0.02); m.box(0, 1.42, 1.1, 7, 0.12, 0.32, 0.03); m.detail(1); m.box(0, 0.9, 1.1, 7, 0.55, 0.1, 0); for (let i = 0; i < 18; i++) { const x = -3.2 + 6.4 * i / 17; m.lathe(x, 0.92, 1.1, [[0.07, 0], [0.1, 0.12], [0.05, 0.27], [0.075, 0.42], [0.07, 0.5]], 6); } for (const x of [-3.3, 0, 3.3]) m.box(x, 0.8, 1.1, 0.36, 0.74, 0.36, 0.03);
  m.snow().snowPad(0, 1.54, 1.1, 6.98, 0.28, 0.12, { ov: 0.03, dr: 0.05 }); m.detail(1).snowPad(0, 0.8, -0.95, 6.9, 0.5, 0.1, { ov: 0, dr: 0.01 }); garland(S, [[-3.3, 1.5, 1.3], [-2.4, 1.18, 1.3], [-1.65, 1.1, 1.3], [-0.8, 1.2, 1.3], [0, 1.5, 1.3], [0.8, 1.2, 1.3], [1.65, 1.1, 1.3], [2.4, 1.18, 1.3], [3.3, 1.5, 1.3]], { r: 0.12, warm: true });
}

// ---------- 可穿行的大屋 ----------
export function passage(S, p) {
  const m = S.m, st = p.v === 'station', w = 13, d = 7.5, e = p.e, r = p.r, H = w / 2, wall = st ? 'brick' : 'siding', wc = st ? '#d6c2b4' : '#a53a2a', tr = st ? '#e6dfd0' : '#f0e8d8', rf = st ? '#4a5f68' : '#5e4a40';
  for (const s of [-1, 1]) { m.detail(0).mat(wall, wc); m.wall(s * 4.25, -0.5, 0, 4.5, 3.8, d, 0.03); m.detail(1).mat('ashlar', '#a3a7ab', { s: 0.5 }); m.wall(s * 4.25, -0.5, 0, 4.56, 0.95, d + 0.06, 0.03); }
  m.detail(0).mat(wall, wc); m.wall(0, 3.3, 0, w, e - 3.3, d, 0.02); m.detail(1).mat('siding', '#7a5236'); m.box(0, 3.24, 0, 4.1, 0.07, d, 0, 'z'); m.mat('timber', st ? '#6a4a30' : '#e8dfce'); for (const z of [-2.5, 0, 2.5]) m.box(0, 3.02, z, 4.05, 0.24, 0.22, 0.02, 'x');
  for (const z of [-1.6, 1.6]) { m.mat('smooth', '#22262b').beam(0, 3.05, z, 0, 2.72, z, 0.03); lantern(S, 0, 2.3, z, 1.45); }
  // 门洞内壁：站内海报与挂钩 / 马具与干草
  for (const s of [-1, 1]) { at(S, s * 2, 0, 0, s > 0 ? -PI / 2 : PI / 2); m.detail(1).mat('timber', tr); m.box(0, 0.95, 0.03, d - 0.3, 0.12, 0.06, 0.01, 'x'); for (const q of [-2, 1.4]) { m.mat('timber', '#3a2618'); m.box(q, 1.25, 0.03, 0.94, 1.0, 0.05, 0.01); m.mat('misc', '#ffffff', { e: 0.2 }); const u = s > 0 ? [0.002, 0.002, 0.498, 0.498] : [0.502, 0.002, 0.998, 0.498]; m.quad([q - 0.42, 1.31, 0.06], [q + 0.42, 1.31, 0.06], [q + 0.42, 2.19, 0.06], [q - 0.42, 2.19, 0.06], u); } win(S, -0.3, 1.35, 1.0, 1.0, { trim: tr, cell: st ? 3 : 6 }); up(S); }
  for (const i of [0, 1, 2, 3]) face(S, i, w, d, (L) => {
    if (i % 2) { for (const x of [-2.2, 0, 2.2]) { win(S, x, 1.0, 1.0, 1.3, { trim: tr, cell: i + (x > 0 ? 2 : 4), shut: st ? null : '#f0e8d8' }); if (e > 5.2) win(S, x, 3.75, 0.9, 1.05, { trim: tr, cell: i + 1, mull: [1, 1] }); } m.detail(1).mat('timber', tr); for (const k of [-1, 1]) m.box(k * (L / 2 - 0.1), 0.45, 0.02, 0.2, e - 0.45, 0.06, 0.012); return; }
    // 门洞框
    m.detail(1).mat(st ? 'paver' : 'timber', tr); for (const k of [-1, 1]) { m.box(k * 2.14, 0, 0.05, 0.3, 3.3, 0.14, 0.025); m.box(k * (H - 0.12), 0.45, 0.02, 0.24, e - 0.45, 0.07, 0.015); } m.box(0, 3.28, 0.06, 4.6, 0.3, 0.17, 0.03, 'x'); for (const k of [-1, 1]) { m.beam(k * 2.0, 2.55, 0.05, k * 1.15, 3.3, 0.05, 0.16, 0.12, 0.015); }
    for (const k of [-1, 1]) { win(S, k * 4.2, 0.95, 2.1, 1.45, { trim: tr, shop: st ? (k > 0 ? 6 : 7) : (k > 0 ? 0 : 5), mull: [2, 0], e: 1.9 }); lantern(S, k * 2.42, 2.25, 0.2, 1.25); if (st) awning(S, k * 4.2, 2.95, 2.9, 0.95, 0.38, '#23563f', '#efe6d2'); else for (const q of [-1, 1]) { m.detail(1).mat('timber', tr); } win(S, k * 4.2, 3.72, 1.05, 1.1, { trim: tr, cell: 4 + k, mull: [1, 1], box: !st }); }
    garland(S, [[-2.14, 0.8, 0.16], [-2.16, 2.8, 0.18], [-1.7, 3.42, 0.2], [0, 3.5, 0.22], [1.7, 3.42, 0.2], [2.16, 2.8, 0.18], [2.14, 0.8, 0.16]], { r: 0.16, step: 0.11 });
    // 山墙
    m.detail(0).mat(st ? 'brick' : 'siding', wc); m._need(3, 1); const s = m.inv; m.t(m.v(-H, e, 0, 0, 0, 1, -H * s, e * s), m.v(H, e, 0, 0, 0, 1, H * s, e * s), m.v(0, e + r, 0, 0, 0, 1, 0, (e + r) * s)); m.detail(1).mat('timber', tr); strut(m, -H, e, H, e, 0.2, 0.02, 0.09); for (const k of [-1, 1]) strut(m, k * H, e, 0, e + r, 0.2, 0.02, 0.09);
    sign(S, st ? '圣诞小镇站' : '雪橇驿站', 0, st ? 3.86 : 3.8, 3.1, 0.08, { frame: '#3a2618' });
    if (st) { const cy = e + 1.25, R = 0.78; m.detail(0).mat('misc', '#ffffff', { e: 1.5 }); m.quad([-R, cy - R, 0.05], [R, cy - R, 0.05], [R, cy + R, 0.05], [-R, cy + R, 0.05], [0.03, 0.53, 0.47, 0.97]); m.detail(1).mat('smooth', '#2a3036'); const c = []; for (let q = 0; q <= 22; q++) { const a = q / 22 * TAU; c.push([cos(a) * R, cy + sin(a) * R, 0.06]); } m.tube(c, 0.09, 6, { caps: false }); m.mat('brick', wc); S.clock.push(world(S, 0, cy, 0.11).concat([S.m.m[6], S.m.m[8], 0.46])); }
    else { const y = e + 0.35; m.detail(1).mat('siding', '#8d2f22'); m.box(0, y, 0.03, 1.7, 1.75, 0.08, 0.01); m.mat('timber', tr); for (const k of [-1, 1]) m.box(k * 0.85, y - 0.05, 0.06, 0.13, 1.85, 0.1, 0.012); m.box(0, y - 0.05, 0.06, 1.8, 0.13, 0.1, 0.012, 'x'); m.box(0, y + 1.72, 0.06, 1.8, 0.13, 0.1, 0.012, 'x'); strut(m, -0.8, y + 0.05, 0.8, y + 1.7, 0.11, 0.08); strut(m, 0.8, y + 0.05, -0.8, y + 1.7, 0.11, 0.08); wreath(S, 0, y + 0.9, 0.16, 0.42, { n: 18 }); }
  });
  at(S, 0, 0, 0, PI / 2); const R = gableRoof(S, d, H, e, r, { color: rf, trim: tr, t: 0.34 }); for (const k of [1, -1]) for (const q of [1, -1]) eaveLights(S, [k * (R.X + 0.07), R.eaveY - 0.1, q * (R.eaveZ - 0.02)], [k * (R.X + 0.07), e + r - 0.2, 0], { warm: st, sag: 0.06, span: 1.5 }); up(S);
  if (st) chimney(S, 4.2, e, -1.8, 0.8, r + 0.4); else { m.detail(0).mat('siding', '#a53a2a'); m.box(0, e + r - 0.5, 0, 1.3, 1.5, 1.3, 0.02); at(S, 0, e + r + 0.9, 0); pyramid(S, 0, 0, 0, 1.5, 1.1, rf); up(S); }
}

// ---------- 站台长棚 ----------
export function platform(S, p) {
  const m = S.m, st = p.v === 'station', pc = st ? '#24503c' : '#6e4426'; m.detail(0).mat(st ? 'ashlar' : 'siding', st ? '#aeb1b2' : '#6a4a32'); m.wall(0, -0.5, 0, 25.9, 0.84, 2.8, 0.02); m.mat('deck', st ? '#9a8672' : '#8c6f54', { s: 0.42 }); m.box(0, 0.33, 0, 26, 0.09, 2.9, 0.02, 'x');
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) { const x = -8 + i * 4; m.detail(0).mat('timber', pc); m.box(x, 0.42, s * 1.05, 0.2, 2.75, 0.2, 0.025); m.detail(1); m.box(x, 0.42, s * 1.05, 0.28, 0.22, 0.28, 0.025); for (const k of [-1, 1]) m.beam(x, 2.45, s * 1.05, x + k * 0.6, 3.08, s * 1.05, 0.1, 0.1, 0.012); m.beam(x, 2.45, s * 1.05, x, 3.08, s * 1.62, 0.1, 0.1, 0.012); if (s > 0) garland(S, [[x, 0.7, 1.17], [x - 0.12, 1.1, 1.18], [x + 0.12, 1.5, 1.18], [x - 0.12, 1.9, 1.18], [x + 0.1, 2.3, 1.18]], { r: 0.07, warm: true }); }
  for (const s of [-1, 1]) { m.detail(0).mat('timber', pc); m.box(0, 3.06, s * 1.05, 18.2, 0.2, 0.2, 0.02, 'x'); } m.detail(1).mat('siding', '#8a6a4c'); m.box(0, 3.24, 0, 18.2, 0.05, 3.2, 0, 'x'); gableRoof(S, 18.2, 1.55, 3.3, 0.62, { over: 0.3, end: 0.1, t: 0.24, color: st ? '#4a5f68' : '#6a5140', trim: pc, bare: true, melt: 0.35 });
  for (const s of [-1, 1]) eaveLights(S, [-9.2, 3.12, s * 1.88], [9.2, 3.12, s * 1.88], { warm: !st }); for (let i = 0; i < 4; i++) { const x = -6 + i * 4; m.detail(1).mat('smooth', '#22262b').beam(x, 3.2, 0, x, 2.8, 0, 0.025); lantern(S, x, 2.38, 0, 1.45); }
  for (const x of [-4, 4]) { m.detail(1).mat('smooth', '#22262b').beam(x - 0.6, 3.2, 0, x - 0.6, 2.95, 0, 0.02).beam(x + 0.6, 3.2, 0, x + 0.6, 2.95, 0, 0.02); at(S, x, 0, 0); sign(S, st ? '圣诞小镇站' : '雪橇驿站', 0, 2.36, 1.7, 0, { two: true }); up(S); }
  for (const s of [-1, 1]) { m.detail(1).snow().snowPad(s * 11.3, 0.42, 0, 3.3, 2.86, 0.1, { ov: 0.02, dr: 0.06 }); }
}

// ---------- 教堂 ----------
export function church(S) {
  const m = S.m, c = '#cfc8ba', tr = '#e2dccf', W = 7, D = 11, zc = -0.6;
  m.detail(0).mat('ashlar', c); m.wall(0, -0.8, zc, W, 6.0, D, 0.04); m.detail(1).mat('rubble', '#a5a7aa', { s: 0.5 }); m.wall(0, -0.8, zc, W + 0.1, 1.5, D + 0.1, 0.04);
  const glass = ['#ffd9a8', '#ffb38c', '#d8e0ff', '#ffe0a0', '#ffc0a0', '#cfe8d0'];
  at(S, 0, 0, zc); for (const i of [1, 3]) face(S, i, W, D, (L) => { for (let q = 0; q < 4; q++) { const x = ((q + 0.5) / 4 - 0.5) * (L - 0.6); lancet(S, x, 1.25, 0.95, 2.9, { cell: q * 3 + i, color: glass[(q + i) % 6], trim: tr, e: 2 }); } m.detail(0).mat('ashlar', tr, { s: 0.7 }); for (let q = 0; q <= 4; q++) { const x = (q / 4 - 0.5) * (L - 0.6); m.box(x, 0.3, 0.05, 0.4, 3.9, 0.14, 0.03); m.box(x, 0, 0.07, 0.48, 1.2, 0.18, 0.03); } });
  for (const k of [1, -1]) { m.detail(0).mat('ashlar', c); m._need(3, 1); const s = m.inv, z = k * (D / 2); const a = [[-3.5 * k, 5.2], [3.5 * k, 5.2], [0, 9.2]].map((v) => m.v(v[0], v[1], z, 0, 0, k, v[0] * s, v[1] * s)); m.t(...a); } face(S, 2, W, D, () => { lancet(S, 0, 1.6, 1.5, 3.7, { cell: 3, color: '#ffd0a0', trim: tr }); roundWin(S, 0, 6.7, 0.6, { trim: tr }); });
  at(S, 0, 0, 0, PI / 2); const R = gableRoof(S, D, 3.5, 5.2, 4, { color: '#53626c', trim: tr, t: 0.36 }); for (const k of [1, -1]) eaveLights(S, [-R.X, R.eaveY - 0.12, k * R.eaveZ], [R.X, R.eaveY - 0.12, k * R.eaveZ], { warm: true }); up(S); up(S);
  // 塔
  at(S, 0, 0, 5.4); m.detail(0).mat('ashlar', c); m.wall(0, -0.8, 0, 3.8, 11.8, 3.8, 0.05); m.detail(1).mat('ashlar', tr, { s: 0.6 }); for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(a * 1.78, -0.2, b * 1.78, 0.42, 11.1, 0.42, 0.04); for (const y of [4.6, 7.4]) m.box(0, y, 0, 3.98, 0.2, 3.98, 0.04); m.box(0, 10.85, 0, 4.2, 0.3, 4.2, 0.07); m.box(0, 11.15, 0, 4.0, 0.35, 4.0, 0.05); m.snow().snowPad(0, 11.45, 0, 4.1, 4.1, 0.14, { ov: 0.02, dr: 0.06 });
  for (const i of [0, 1, 2, 3]) face(S, i, 3.8, 3.8, () => { lancet(S, 0, 7.95, 1.15, 2.4, { cell: 2 + i, color: '#ffcf90', trim: tr, e: 1.6 }); if (i !== 2) lancet(S, 0, 5.15, 0.7, 1.75, { cell: 1, trim: tr }); if (i === 0) {
    m.detail(1).mat('ashlar', tr, { s: 0.5 }); for (const k of [-1, 1]) { m.box(k * 1.02, -0.4, 0.09, 0.3, 2.9, 0.24, 0.03); m.beam(k * 1.02, 2.45, 0.09, 0, 3.7, 0.09, 0.3, 0.24, 0.03); } m.mat('siding', '#7a4a2a'); m._need(3, 1); m.t(m.v(-0.9, 2.5, 0.03, 0, 0, 1, 0, 0), m.v(0.9, 2.5, 0.03, 0, 0, 1, 1, 0), m.v(0, 3.5, 0.03, 0, 0, 1, 0.5, 0.6)); for (const k of [-1, 1]) door(S, k * 0.44, 0.18, { w: 0.86, h: 2.2, color: '#6a3420', trim: '#5a3a24', cell: 0, wreath: k }); wreath(S, 0, 3.02, 0.24, 0.34, { n: 14 }); for (const k of [-1, 1]) lantern(S, k * 1.45, 1.95, 0.2, 1.4); garland(S, [[-1.24, 0.6, 0.24], [-1.24, 2.5, 0.24], [0, 3.95, 0.26], [1.24, 2.5, 0.24], [1.24, 0.6, 0.24]], { r: 0.13, warm: true }); m.detail(0).mat('paver', '#b0b4b8', { s: 0.6 }); m.box(0, -0.8, 0.35, 2.4, 0.98, 0.8, 0.03); } });
  pyramid(S, 0, 11.5, 0, 3.9, 7.2, '#53626c', { flare: true, finial: false }); m.detail(1).mat('smooth', '#ffd36a', { e: 2.6 }); star(m, 0, 19.15, 0, 0.42, 0.12); m.mat('smooth', '#e8b84a', { e: 0.2 }).cyl(0, 18.4, 0, 0.05, 0.03, 0.5, 6, 0); up(S);
}

// ---------- 小棚与售票亭 ----------
export function shed(S, p) {
  const m = S.m, c = p.x < 0 ? '#8a5230' : '#5a6f58'; m.detail(0).mat('siding', c); m.wall(0, -0.5, 0, 3.4, 2.9, 2.6, 0.02); m.detail(1).mat('timber', '#efe6d6'); for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(a * 1.66, -0.3, b * 1.26, 0.13, 2.7, 0.13, 0.015); face(S, 0, 3.4, 2.6, () => { door(S, -0.75, 0.03, { color: '#7a2c22', w: 0.92, h: 1.9, glass: false }); win(S, 0.72, 0.95, 0.85, 0.9, { cell: 4, shut: null, box: true }); lantern(S, 0.04, 1.75, 0.16, 1.05); });
  for (const i of [1, 2, 3]) face(S, i, 3.4, 2.6, () => win(S, 0, 1.0, 0.8, 0.85, { cell: i + 1, mull: [1, 1] })); for (const k of [1, -1]) { m.detail(0).mat('siding', c); at(S, k * 1.7, 0, 0, k * PI / 2); m._need(3, 1); const s = m.inv; m.t(m.v(-1.3, 2.4, 0, 0, 0, 1, -1.3 * s, 2.4 * s), m.v(1.3, 2.4, 0, 0, 0, 1, 1.3 * s, 2.4 * s), m.v(0, 3.5, 0, 0, 0, 1, 0, 3.5 * s)); up(S); }
  const R = gableRoof(S, 3.4, 1.3, 2.4, 1.1, { over: 0.3, end: 0.26, t: 0.28, color: '#6a5140', trim: '#efe6d6', bare: true }); for (const k of [1, -1]) eaveLights(S, [-R.X, R.eaveY - 0.08, k * R.eaveZ], [R.X, R.eaveY - 0.08, k * R.eaveZ], {});
}
export function booth(S, p) {
  const m = S.m, red = abs(p.x) > 40; m.detail(0).mat('paint', red ? '#b22c28' : '#2a5a48'); m.wall(0, -0.5, 0, 1.8, 3.0, 1.8, 0.03); m.detail(1).mat('smooth', '#f3e6c8'); for (const a of [-1, 1]) for (const b of [-1, 1]) m.box(a * 0.85, 0, b * 0.85, 0.16, 2.5, 0.16, 0.02); m.box(0, 0.86, 0, 1.94, 0.09, 1.94, 0.02);
  for (const i of [0, 1, 2, 3]) face(S, i, 1.8, 1.8, () => { win(S, 0, 1.05, 1.15, 1.0, { trim: '#f3e6c8', shop: red ? 7 : 1, mull: [1, 0], e: 1.9 }); m.detail(1).mat('paint', '#f3e6c8'); m.box(0, 0.12, 0.02, 1.2, 0.62, 0.03, 0.01); }); at(S, 0, 0, 0.9); sign(S, red ? '售票处' : '热可可', 0, 2.2, 1.25, 0.1); up(S);
  m.detail(0).mat('timber', '#f3e6c8'); m.box(0, 2.46, 0, 2.2, 0.12, 2.2, 0.03, 'x'); pyramid(S, 0, 2.6, 0, 2.05, 0.95, red ? '#8e2a26' : '#3c5a52', {}); for (const i of [0, 1, 2, 3]) face(S, i, 2.26, 2.26, () => eaveLights(S, [-1.12, 2.44, 0.02], [1.12, 2.44, 0.02], { sag: 0.07, span: 0.75 }));
}
