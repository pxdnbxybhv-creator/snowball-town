// 小镇布局：纯数据，无 three 依赖，Node 可用。字段见 docs/CONTRACT.md「地图数据」。
//
// 组织方式：每个物件 = props[] 里的一条 { k:种类, x,y,z,yaw, ...尺寸 }，由 KIND[k] 生成碰撞体与暖灯；
// js/map/town.js 用同一份 props 建模，所以碰撞与看得见的模型永远是同一组数字。
// 局部坐标：物件正面朝局部 +Z；局部 → 世界 的旋转与 three 的 rotation.y 一致。
//
// 地图结构（约 108×108 m，左右镜像 + 四角 180° 旋转对称，团队战两侧公平）：
//   中央广场：圣诞树 / 集市摊位环 / 北音乐台 / 南结冰喷泉
//   中环街道：|x|≈27.7、|z|≈26.6 的一圈鹅卵石街
//   北 市政厅钟楼（门洞可穿） 南 冰湖溜冰场与木拱桥 东 火车站 西 雪橇驿站
//   东北 教堂小坡 西南 松林营地（同高的小坡） 西北 儿童雪堡 东南 旋转木马游乐场
const { cos, sin, PI, hypot, max, min, abs, atan2 } = Math;
const D2R = PI / 180;
const smooth = (a, b, v) => { const t = max(0, min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** 可活动范围的可见边界（围墙内侧面） */
export const EDGE = 53.3;

// ---------- 地形 ----------
export const HILL = { h: 2.3, r1: 9.5, r2: 17, church: [39.5, -39.5], camp: [-39.5, 39.5] };
export function heightAt(x, z) {
  const s = x > 0 ? 1 : -1;                       // 两座小坡互为 180° 旋转
  const dx = x * s - HILL.church[0], dz = z * s - HILL.church[1], d2 = dx * dx + dz * dz;
  if (d2 >= HILL.r2 * HILL.r2) return 0;
  return HILL.h * smooth(HILL.r2, HILL.r1, Math.sqrt(d2));
}

// ---------- 地表 ----------
export const RINK = { x: 0, z: 37.5, rx: 12.6, rz: 8.1 };
export const PLAZA_R = 14.6;
/** 直路：[x0,z0,x1,z1,半宽] */
export const ROADS = [
  [0, -14, 0, -24, 2.3], [0, 14, 0, 24, 2.3], [14, 0, 26, 0, 2.2], [-14, 0, -26, 0, 2.2],       // 广场 → 中环
  [0, -28, 0, -33.4, 2.1], [30, 0, 42, 0, 1.9], [-30, 0, -42, 0, 1.9],                          // 中环 → 外圈
  [12.5, 15.7, 25.5, 15.7, 0.95], [-12.5, 15.7, -25.5, 15.7, 0.95], [12.5, -15.7, 25.5, -15.7, 0.95], [-12.5, -15.7, -25.5, -15.7, 0.95], // 四条小巷
];
/** 中环圆角矩形：半边长、圆角半径、半宽 */
export const RING = { x: 27.7, z: 26.6, r: 5.5, w: 2.35 };
const wob = (x, z) => sin(x * 0.61 + z * 0.23) * 0.16 + sin(z * 0.83 - x * 0.37 + 1.7) * 0.14 + sin((x + z) * 1.9) * 0.05;
function segDist(x, z, a) { const vx = a[2] - a[0], vz = a[3] - a[1], t = max(0, min(1, ((x - a[0]) * vx + (z - a[1]) * vz) / (vx * vx + vz * vz))); return hypot(x - a[0] - vx * t, z - a[1] - vz * t) - a[4]; }
function ringDist(x, z) { const qx = abs(x) - (RING.x - RING.r), qz = abs(z) - (RING.z - RING.r); const d = hypot(max(qx, 0), max(qz, 0)) + min(max(qx, qz), 0) - RING.r; return abs(d) - RING.w; }
/** 'snow' | 'road'（鹅卵石街）| 'stone'（广场石板）| 'wood' | 'ice'，只有 snow 能随地收集 */
export function surfaceAt(x, z) {
  const ix = (x - RINK.x) / RINK.rx, iz = (z - RINK.z) / RINK.rz;
  if (ix * ix + iz * iz < 1) return 'ice';
  const ax = abs(x);
  if (z > -42 && z < -33 && ax < 2.05) return 'stone';                    // 市政厅门洞
  if (ax > 31 && ax < 38.5 && abs(z) < 2) return x > 0 ? 'stone' : 'wood'; // 车站大厅 / 驿站谷仓
  const w = wob(x, z), r = hypot(x, z);
  if (r < PLAZA_R + w && r > 5.3 + w * 1.6) return 'stone';
  for (const s of ROADS) if (segDist(x, z, s) + w < 0) return 'road';
  if (ringDist(x, z) + w < 0) return 'road';
  return 'snow';
}

// ---------- 收集容器 ----------
const colliders = [], spawns = [], piles = [], pickupSpots = [], lamps = [], destructibles = [], fires = [], props = [], strings = [];
const WARM = '#ffb066', AMBER = '#ff9a4a', PALE = '#ffd9a0';

/** 供 KIND 使用的局部坐标绘制器 */
function ctx(p) {
  const c = cos(p.yaw), s = sin(p.yaw);
  const wx = (a, b) => p.x + a * c + b * s, wz = (a, b) => p.z - a * s + b * c;
  return {
    box(a, b, w, d, y0, y1, mat = 'wood', o = {}) { colliders.push({ ...o, type: 'box', x: wx(a, b), z: wz(a, b), hx: w / 2, hz: d / 2, y0: p.y + y0, y1: p.y + y1, yaw: p.yaw + (o.yaw || 0), mat, k: p.k }); },
    cyl(a, b, r, y0, y1, mat = 'wood', o = {}) { colliders.push({ ...o, type: 'cyl', x: wx(a, b), z: wz(a, b), r, y0: p.y + y0, y1: p.y + y1, mat, k: p.k }); },
    lamp(a, y, b, color = WARM, intensity = 1, radius = 8) { lamps.push({ x: wx(a, b), y: p.y + y, z: wz(a, b), color, intensity, radius, k: p.k }); },
  };
}

/** 双坡屋顶的公共尺寸：檐口出挑、山墙出挑、积雪厚度 */
export const ROOF = { over: 0.45, end: 0.32, snow: 0.3 };
/** 屋顶碰撞：若干层薄盒逼近（含积雪）。dir='s' 屋脊沿局部 X，'f' 屋脊沿局部 Z */
function roof(g, cx, cz, W, D, e, r, dir, n = 5, over = ROOF.over) {
  const half = (dir === 'f' ? W : D) / 2, L = (dir === 'f' ? D : W) + ROOF.end * 2, yb = e - r * over / half * 0.55, yt = e + r + ROOF.snow;
  for (let i = 0; i < n; i++) {
    const a = yb + (yt - yb) * i / n, b = yb + (yt - yb) * (i + 1) / n, m = (a + b) / 2;
    const s = max(0.12, min(half + over, half * (1 - (m - ROOF.snow - e) / r)));
    if (dir === 'f') g.box(cx, cz, s * 2, L, a, b, 'snow'); else g.box(cx, cz, L, s * 2, a, b, 'snow');
  }
}
function spire(g, cx, cz, w, y0, h, n = 6) { for (let i = 0; i < n; i++) { const k = 1 - (i + 0.5) / n; g.box(cx, cz, w * k, w * k, y0 + h * i / n, y0 + h * (i + 1) / n, 'snow'); } }

/** 只挡镜头：不挡人也不挡雪球，免得第三人称镜头钻进货堆里 */
const CAM = { noShot: true, noWalk: true };
const KIND = {
  // ---- 广场 ----
  tree(g) {
    g.cyl(0, 0, 3.3, -0.5, 0.75, 'stone');
    for (const [r, a, b] of [[4.3, 2.15, 3.9], [3.75, 3.9, 5.6], [3.1, 5.6, 7.6], [2.4, 7.6, 9.8], [1.65, 9.8, 12], [0.9, 12, 14.4], [0.35, 14.4, 16.6]]) g.cyl(0, 0, r, a, b, 'foliage');
    g.cyl(0, 0, 2.35, 0.7, 1.75, 'cloth'); g.cyl(0, 0, 0.55, 1.7, 2.2, 'wood');
    for (let i = 0; i < 6; i++) { const a = i * PI / 3; g.lamp(cos(a) * 3.9, 2.4, sin(a) * 3.9, WARM, 1.1, 9); g.lamp(cos(a + 0.5) * 2.7, 6.5, sin(a + 0.5) * 2.7, PALE, 0.8, 10); }
    g.lamp(0, 16.8, 0, PALE, 1.2, 16);
  },
  bandstand(g) {
    g.cyl(0, 0, 3.15, -0.5, 0.8, 'stone');
    for (const s of [1, -1]) g.box(0, s * 3.3, 2.4, 0.9, -0.5, 0.4, 'stone');
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * PI / 4; g.cyl(cos(a) * 2.85, sin(a) * 2.85, 0.1, 0.8, 3.5, 'wood');
      if (i === 1 || i === 5) continue;                                     // 南北两侧开口接台阶
      const m = (i + 1) * PI / 4, R = 2.85 * cos(PI / 8); g.box(cos(m) * R, sin(m) * R, 0.1, 2.1, 0.8, 1.65, 'wood', { yaw: -m });
    }
    for (const [r, a, b] of [[3.55, 3.45, 3.95], [2.75, 3.95, 4.5], [1.7, 4.5, 5.05], [0.75, 5.05, 5.6]]) g.cyl(0, 0, r, a, b, 'snow');
    g.lamp(0, 3.0, 0, WARM, 1.6, 9); for (let i = 0; i < 4; i++) { const a = (i + 0.5) * PI / 2; g.lamp(cos(a) * 3.2, 3.3, sin(a) * 3.2, WARM, 0.6, 6); }
  },
  fountain(g) {
    g.cyl(0, 0, 2.6, -0.5, 0.62, 'stone'); g.cyl(0, 0, 0.42, 0.6, 2.75, 'ice'); g.cyl(0, 0, 1.25, 1.35, 1.72, 'ice'); g.cyl(0, 0, 0.72, 2.2, 2.5, 'ice');
    g.lamp(0, 0.9, 1.9, PALE, 0.5, 5); g.lamp(0, 0.9, -1.9, PALE, 0.5, 5);
  },
  /** 集市摊位 3.2×2.1：前柜台 + 两侧矮柜 + 背板货架，里面能翻进去躲一个人 */
  stall(g) {
    g.box(0, 0.8, 3.2, 0.5, -0.5, 1.02); g.box(-1.42, -0.12, 0.36, 1.36, -0.5, 1.02); g.box(1.42, -0.12, 0.36, 1.36, -0.5, 1.02); g.box(0, -0.92, 3.2, 0.26, -0.5, 2.6);
    for (const s of [-1, 1]) g.box(s * 1.52, 0.97, 0.12, 0.12, 1.02, 2.65);
    g.box(0, 0.05, 3.7, 2.7, 2.62, 2.95, 'snow'); g.box(0, 0.05, 3.7, 1.7, 2.95, 3.3, 'snow'); g.box(0, 0.05, 3.7, 0.7, 3.3, 3.62, 'snow');
    g.lamp(0, 2.2, 0.3, WARM, 1.5, 6.5); g.lamp(-1.3, 2.35, 1.35, AMBER, 0.45, 4.5); g.lamp(1.3, 2.35, 1.35, AMBER, 0.45, 4.5);
  },
  gift(g, p) { g.box(0, 0, p.w, p.d ?? p.w, -0.3, p.h, 'cloth'); },
  bench(g) { g.box(0, 0.05, 1.8, 0.5, -0.3, 0.47); g.box(0, -0.24, 1.8, 0.1, 0.47, 0.92); },
  lamppost(g, p) { g.cyl(0, 0, 0.16, -0.5, 0.7, 'metal'); g.cyl(0, 0, 0.07, 0.7, 3.2, 'metal'); g.cyl(0, 0, 0.2, 3.2, 3.85, 'metal', { noCam: true }); g.lamp(0, 3.45, 0, WARM, p.i ?? 2.2, p.r ?? 10); },
  brazier(g, p) { g.cyl(0, 0, 0.42, -0.5, 0.78, 'metal'); g.lamp(0, 1.15, 0, AMBER, 2.6, 9); fires.push({ x: p.x, z: p.z, r: 3 }); },
  bonfire(g, p) { g.cyl(0, 0, 0.85, -0.5, 0.42, 'wood'); g.lamp(0, 0.95, 0, AMBER, 3.2, 11); fires.push({ x: p.x, z: p.z, r: 3.4 }); },
  statue(g) { g.cyl(0, 0, 1.45, -0.5, 0.55, 'stone'); g.cyl(0, 0, 0.62, 0.55, 1.15, 'stone'); g.cyl(0, 0, 0.42, 1.15, 3.6, 'wood'); g.lamp(0, 0.9, 1.6, PALE, 0.5, 5); g.lamp(0, 0.9, -1.6, PALE, 0.5, 5); },
  arch(g, p) { const w = p.w; for (const s of [-1, 1]) { g.box(s * w / 2, 0, 0.8, 0.8, -0.5, 3.4, 'stone'); g.lamp(s * w / 2, 2.6, 0.75, WARM, 0.8, 6); g.lamp(s * w / 2, 2.6, -0.75, WARM, 0.8, 6); } g.box(0, 0, w + 1.1, 0.7, 3.4, 4.35, 'stone'); },

  // ---- 房屋 ----
  /** 木筋房：w 面宽 d 进深 f1 首层高 j 二层出挑 e 檐高 r 屋顶高 g 屋脊方向 door 门位置 */
  house(g, p) {
    const { w, d, f1, j, e, r } = p;
    if (j) { g.box(0, 0, w, d, -0.5, f1, p.mat); g.box(0, 0, w + j * 2, d + j * 2, f1, e, 'wood'); } else g.box(0, 0, w, d, -0.5, e, p.mat);
    roof(g, 0, 0, w + j * 2, d + j * 2, e, r, p.g);
    if (p.ch) g.box(p.ch[0], p.ch[1], 0.75, 0.75, e, e + r + 0.75, 'stone');
    if (p.door !== null) { g.box(p.door, d / 2 + 0.4, 1.7, 0.8, -0.5, 0.15, 'stone'); g.lamp(p.door + 0.95, 2.1, d / 2 + 0.35, WARM, 1.2, 6.5); }
    // 窗光：四面各按面宽布灯
    for (const [L, dd, a] of [[w, d / 2, 0], [d, w / 2, 1], [w, d / 2, 2], [d, w / 2, 3]]) {
      const n = max(1, Math.round(L / 3.4));
      for (let i = 0; i < n; i++) { const t = ((i + 0.5) / n - 0.5) * L, o = dd + 0.5, q = [[t, o], [o, -t], [-t, -o], [-o, t]][a]; g.lamp(q[0], 1.5, q[1], AMBER, a === 0 ? 0.62 : 0.4, 4.6); }
    }
  },
  /** 原木小屋 */
  cabin(g, p) {
    const { w, d, e, r } = p; g.box(0, 0, w, d, -0.8, e); roof(g, 0, 0, w, d, e, r, 'f');
    g.box(p.ch[0], p.ch[1], 0.85, 0.85, -0.5, e + r + 0.6, 'stone'); g.box(0, d / 2 + 0.55, 2.0, 1.1, -0.8, 0.18);
    g.lamp(0.85, 2.0, d / 2 + 0.4, WARM, 1.3, 7); g.lamp(-1.5, 1.5, d / 2 + 0.5, AMBER, 0.7, 5); g.lamp(w / 2 + 0.5, 1.5, 0, AMBER, 0.6, 5); g.lamp(-w / 2 - 0.5, 1.5, 0, AMBER, 0.6, 5);
  },
  /** 市政厅：左右翼 + 中央钟楼，底层门洞贯穿南北 */
  cityhall(g) {
    for (const s of [-1, 1]) { g.box(s * 7.6, 0, 11, 9, -0.5, 6.4, 'stone'); roof(g, s * 7.6, 0, 11, 9, 6.4, 3.2, 's', 5); g.box(s * 2.55, 4.7, 1.1, 0.9, -0.5, 3.5, 'stone'); g.box(s * 2.55, -4.7, 1.1, 0.9, -0.5, 3.5, 'stone'); }
    g.box(0, 0, 4.4, 9, 3.4, 6.4, 'stone'); g.box(0, 0, 6.2, 10.3, 3.5, 6.6, 'stone');
    g.box(0, 1.6, 5.6, 5.6, 6.6, 15.5, 'stone'); g.box(0, 1.6, 6.2, 6.2, 15.5, 16.1, 'stone'); g.box(0, 1.6, 4.2, 4.2, 16.1, 18.2, 'wood'); spire(g, 0, 1.6, 5.2, 18.2, 6.4);
    for (const s of [-1, 1]) { g.lamp(0, 2.9, s * 2.8, WARM, 1.6, 7); g.lamp(s * 2.55, 2.5, 5.5, WARM, 1.2, 7); g.lamp(s * 2.55, 2.5, -5.5, WARM, 1, 7); for (const t of [4.6, 7.6, 10.6]) { g.lamp(s * t, 2.1, 5.1, AMBER, 0.8, 5.5); g.lamp(s * t, 1.8, -5.1, AMBER, 0.55, 5); } g.lamp(s * 13.7, 1.8, 0, AMBER, 0.5, 5); }
    g.lamp(0, 12.8, 5.4, PALE, 0.8, 9);
  },
  /** 市政厅前的石台：0.8 m 高，两端各一级台阶，正面有栏杆 */
  terrace(g) { g.box(0, 0, 7, 2.5, -0.5, 0.8, 'stone'); for (const s of [-1, 1]) g.box(s * 3.95, 0, 0.9, 2.5, -0.5, 0.4, 'stone'); g.box(0, 1.1, 7, 0.3, 0.8, 1.6, 'stone'); },
  /** 可东西穿过的大屋：两侧实体 + 二层横跨；门洞宽 4 */
  passage(g, p) {
    const w = 13, d = 7.5;                                                       // 局部 X 沿街（南北），局部 Z 为穿行方向
    for (const s of [-1, 1]) g.box(s * 4.25, 0, 4.5, d, -0.5, 3.3, p.mat);
    g.box(0, 0, w, d, 3.3, p.e, p.mat); roof(g, 0, 0, w, d, p.e, p.r, 'f', 6);
    for (const s of [-1, 1]) { g.lamp(0, 2.8, s * 2.2, WARM, 1.6, 7); for (const t of [-4.25, 4.25]) g.lamp(t, 1.7, s * (d / 2 + 0.5), AMBER, 0.9, 6); g.lamp(s * 2.4, 2.4, d / 2 + 0.5, WARM, 0.8, 6); g.lamp(s * 2.4, 2.4, -d / 2 - 0.5, WARM, 0.8, 6); }
  },
  /** 站台 / 驿站长棚：0.42 高的木台 + 立柱 + 棚顶 */
  platform(g) {
    g.box(0, 0, 26, 2.9, -0.5, 0.42);
    for (let i = 0; i < 5; i++) for (const s of [-1, 1]) g.box(-8 + i * 4, s * 1.05, 0.2, 0.2, 0.42, 3.15);
    g.box(0, 0, 18.4, 3.7, 3.1, 3.5, 'snow'); g.box(0, 0, 18.4, 2.2, 3.5, 3.9, 'snow'); g.box(0, 0, 18.4, 0.9, 3.9, 4.2, 'snow');
    for (let i = 0; i < 4; i++) g.lamp(-6 + i * 4, 2.75, 0, WARM, 1.3, 6.5);
  },
  loco(g) { g.box(0, 1.55, 2.1, 2.1, 0.0, 3.35, 'metal'); g.box(0, -1.05, 1.7, 3.1, 0.0, 2.3, 'metal'); g.cyl(0, -1.9, 0.27, 2.3, 3.3, 'metal'); g.box(0, -2.85, 2.0, 0.5, 0, 0.75, 'metal'); g.lamp(0, 1.9, -3.1, PALE, 1.6, 8); g.lamp(1.4, 2.3, 1.6, AMBER, 0.6, 5); g.lamp(-1.4, 2.3, 1.6, AMBER, 0.6, 5); },
  coach(g) { g.box(0, 0, 2.2, 5.6, 0.0, 3.0); g.box(0, 0, 1.6, 5.7, 3.0, 3.35, 'snow'); for (const s of [-1, 1]) for (const t of [-1.6, 1.6]) g.lamp(s * 1.6, 1.9, t, AMBER, 0.75, 5); },
  flatcar(g) { g.box(0, 0, 2.1, 5.0, 0.0, 1.3); g.box(0, 0, 2.1, 5.0, 1.3, 1.6, 'cloth', CAM); },
  haywagon(g) { g.box(0, 0, 2.2, 5.4, 0.0, 3.0, 'cloth'); g.box(0, 0, 1.5, 5.4, 3.0, 3.3, 'snow'); g.lamp(0, 2.2, 2.95, WARM, 0.8, 5); },
  haystack(g) { g.cyl(0, 0, 1.55, -0.5, 1.5, 'cloth'); g.cyl(0, 0, 1.2, 1.5, 2.2, 'snow'); g.cyl(0, 0, 0.6, 2.2, 2.75, 'snow'); },
  sleigh(g) { g.box(0, -0.35, 1.7, 3.0, 0.0, 1.35); g.box(0, -1.2, 1.5, 1.3, 1.35, 2.25, 'cloth'); g.lamp(0, 1.6, 1.5, WARM, 0.8, 5); },
  reindeer(g) { g.box(0, 0, 0.5, 1.5, 0, 1.5, 'wood'); g.box(0, 0.75, 0.3, 0.4, 1.5, 2.2, 'wood'); },
  logpile(g, p) { g.box(0, 0, p.w ?? 2.1, p.d ?? 5, -0.5, p.h ?? 1.3); },

  // ---- 教堂 ----
  church(g) {
    g.box(0, -0.6, 7, 11, -0.8, 5.2, 'stone'); roof(g, 0, -0.6, 7, 11, 5.2, 4, 'f', 6);
    g.box(0, 5.4, 3.8, 3.8, -0.8, 11, 'stone'); g.box(0, 5.4, 4.2, 4.2, 11, 11.5, 'stone'); spire(g, 0, 5.4, 4.3, 11.5, 7.5);
    g.box(0, 7.65, 2.4, 0.8, -0.8, 0.18, 'stone');
    g.lamp(0, 2.9, 7.7, WARM, 1.6, 8); for (const s of [-1, 1]) { for (const t of [-4, -0.8, 2.4]) g.lamp(s * 4.1, 2.4, t, AMBER, 0.75, 6); g.lamp(s * 1.6, 2.2, 7.7, WARM, 0.7, 6); } g.lamp(0, 9.6, 7.6, PALE, 0.6, 7);
  },
  /** 顺坡石阶：沿局部 -Z 方向上坡，n 级 */
  stairs(g, p) {
    for (const s of stairSteps(p)) g.box(0, s.b, p.w, p.run + 0.02, s.y - 0.6 - p.y, s.y - p.y, p.mat);
  },

  // ---- 冰湖 ----
  /** 木拱桥：阶梯式桥面，桥洞能滑过去 */
  bridge(g) {
    for (const st of bridgeSteps()) {
      g.box(0, st.z, 2.8, st.d, st.y - (st.y > 1.2 ? 0.24 : 2), st.y);
      for (const s of [-1, 1]) g.box(s * 1.34, st.z, 0.1, st.d, st.y, st.y + 0.85);
    }
    for (const a of [-1, 1]) for (const b of [-1, 1]) g.lamp(a * 1.5, 1.6, b * 8.1, WARM, 1.1, 7);
    for (const s of [-1, 1]) g.lamp(0, 3.0, s * 1.6, WARM, 0.8, 7);
  },
  iceblock(g, p) { g.box(0, 0, p.w, p.d, -0.1, p.h, 'ice'); g.lamp(0, 0.4, 0, '#8fd0ff', 0.25, 3.5); },
  swan(g) { g.cyl(0, 0, 0.8, -0.1, 0.5, 'ice'); g.cyl(0, 0, 0.5, 0.5, 1.35, 'ice'); g.cyl(0, 0.35, 0.16, 1.35, 2.2, 'ice'); g.lamp(0, 0.5, 0, '#8fd0ff', 0.35, 4); },

  // ---- 雪堡 ----
  fortwall(g, p) { g.box(0, 0, p.w, 0.6, -0.5, 1.15, 'snow'); },
  forttower(g) { g.cyl(0, 0, 1.15, -0.5, 2.05, 'snow'); },
  fortkeep(g) {
    g.box(0, 0, 4.4, 4.4, -0.5, 1.35, 'snow');
    g.box(0, 2.45, 1.8, 0.5, -0.5, 0.9, 'snow'); g.box(0, 2.95, 1.8, 0.5, -0.5, 0.45, 'snow');
    g.box(0, -2.0, 4.4, 0.4, 1.35, 2.1, 'snow'); g.box(-2.0, 0.2, 0.4, 4.0, 1.35, 2.1, 'snow'); g.box(2.0, -0.6, 0.4, 2.4, 1.35, 2.1, 'snow'); g.box(-1.55, 2.0, 1.3, 0.4, 1.35, 2.1, 'snow'); g.box(1.55, 2.0, 1.3, 0.4, 1.35, 2.1, 'snow');
    g.cyl(1.9, 1.9, 0.05, 2.1, 5, 'wood', { noCam: true }); g.lamp(-1.8, 2.5, 1.9, WARM, 1, 6);
  },
  igloo(g) { for (const [r, a, b] of [[2.2, -0.5, 0.75], [2.0, 0.75, 1.3], [1.6, 1.3, 1.75], [1.0, 1.75, 2.12]]) g.cyl(0, 0, r, a, b, 'snow'); g.box(0, 2.35, 1.6, 1.1, -0.5, 1.25, 'snow'); g.lamp(0, 0.7, 3.2, AMBER, 1.2, 5.5); },

  // ---- 游乐场 ----
  /** 旋转木马：中心柱挡弹，木马圈只挡人（会转，弹丸可以从缝隙穿过） */
  carousel(g) {
    g.cyl(0, 0, 4.0, -0.5, 0.4, 'wood'); g.cyl(0, 0, 3.35, 0.4, 3.3, 'wood', { noShot: true, noCam: true }); g.cyl(0, 0, 1.15, 0.4, 3.3, 'wood');
    for (const [r, a, b] of [[4.25, 3.3, 3.95], [3.3, 3.95, 4.55], [2.1, 4.55, 5.15], [0.9, 5.15, 5.8]]) g.cyl(0, 0, r, a, b, 'cloth');
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; g.lamp(cos(a) * 3.9, 3.0, sin(a) * 3.9, i % 2 ? WARM : PALE, 1, 6.5); } g.lamp(0, 2.2, 1.9, WARM, 0.8, 5);
  },
  candycane(g) { g.cyl(0, 0, 0.1, -0.5, 2.5, 'wood'); },
  hedge(g, p) { g.box(0, 0, p.w, 0.8, -0.5, p.h ?? 1.15, 'foliage'); },
  /** 礼物山：0.45 一级、可以走上去的礼盒台 */
  giftmount(g) { g.box(0, 0, 3.4, 3.4, -0.5, 1.35, 'cloth'); g.box(0, 2.0, 1.8, 0.6, -0.5, 0.9, 'cloth'); g.box(0, 2.6, 1.8, 0.6, -0.5, 0.45, 'cloth'); g.box(-0.95, -1.0, 1.3, 1.2, 1.35, 2.35, 'cloth'); g.box(0.75, -1.15, 0.9, 0.9, 1.35, 2.05, 'cloth'); g.lamp(0, 2.2, 1.8, WARM, 0.7, 5.5); },
  booth(g) { g.box(0, 0, 1.8, 1.8, -0.5, 2.5); g.box(0, 0, 2.3, 2.3, 2.5, 2.85, 'snow'); g.box(0, 0, 1.4, 1.4, 2.85, 3.3, 'snow'); g.lamp(0, 1.9, 1.3, WARM, 1.2, 6); },

  // ---- 街道小物 ----
  car(g) { g.box(0, 0, 1.75, 3.9, 0, 0.98, 'metal'); g.box(0, -0.15, 1.5, 2.1, 0.98, 1.55, 'snow'); },
  carriage(g) { g.box(0, -0.1, 1.6, 2.6, 0, 1.15); g.box(0, -0.55, 1.6, 1.6, 1.15, 2.35, 'cloth'); g.lamp(0.9, 1.6, 0.7, WARM, 0.7, 5); g.lamp(-0.9, 1.6, 0.7, WARM, 0.7, 5); },
  /** 热可可推车 */
  cart(g) { g.box(0, 0, 2.2, 1.1, 0, 1.08); g.box(0, 0, 2.2, 1.1, 1.08, 2.45, 'wood', CAM); g.box(0, -0.05, 2.5, 1.5, 2.45, 2.75, 'cloth'); for (const s of [-1, 1]) g.box(s * 1.05, 0, 0.08, 0.08, 1.08, 2.45, 'wood', { noCam: true }); g.lamp(0, 2.1, 0.5, WARM, 1.4, 6.5); },
  barrel(g) { g.cyl(0, 0, 0.36, -0.3, 0.98); },
  crate(g, p) { g.box(0, 0, p.w, p.d ?? p.w, -0.3, p.h ?? p.w); },
  woodstack(g, p) { g.box(0, 0, p.w, 0.75, -0.5, p.h ?? 1.15); },
  mailbox(g) { g.box(0, 0, 0.5, 0.45, -0.3, 1.32, 'metal'); },
  /** 广告柱 */
  column(g) { g.cyl(0, 0, 0.62, -0.5, 2.7, 'wood'); g.cyl(0, 0, 0.78, 2.7, 3.35, 'snow'); g.lamp(0, 2.5, 1.0, WARM, 0.5, 4.5); },
  planter(g, p) { g.box(0, 0, p.w, p.d ?? p.w, -0.4, 0.62, 'stone'); if (p.pine) pineC(g, p.pine, 0.55); },
  /** 长条花箱里并排两棵松树：挡住整条街的视线 */
  pinebox(g, p) { g.box(0, 0, 3.3, 1.4, -0.4, 0.62, 'stone'); for (const s of [-1, 1]) pineC(g, p.h ?? 3.5, 0.55, s * 0.82); g.lamp(0, 1.0, 1.1, WARM, 0.35, 4); g.lamp(0, 1.0, -1.1, WARM, 0.35, 4); },
  pine(g, p) { pineC(g, p.h, 0); },
  wall(g, p) { g.box(0, 0, p.w, 0.5, -0.8, p.h ?? 1.1, 'stone'); },
  /** 高木板围挡，挂花环 */
  screen(g, p) { g.box(0, 0, p.w, 0.16, -0.5, 2.1, 'wood'); for (const s of [-1, 1]) g.box(s * p.w / 2, 0, 0.22, 0.26, -0.5, 2.25, 'wood'); },
  fence(g, p) { g.box(0, 0, p.w, 0.12, -0.4, 1.02, 'wood'); },
  bank(g, p) { g.box(0, 0, p.w, 0.8, -0.4, 0.95, 'snow'); },
  shed(g) { g.box(0, 0, 3.4, 2.6, -0.5, 2.4); roof(g, 0, 0, 3.4, 2.6, 2.4, 1.1, 's', 3, 0.3); g.lamp(0, 2.0, 1.7, WARM, 1.1, 6.5); },
  well(g) { g.cyl(0, 0, 0.95, -0.5, 0.85, 'stone'); for (const s of [-1, 1]) g.box(s * 0.8, 0, 0.14, 0.14, 0.85, 2.3); g.box(0, 0, 2.1, 1.7, 2.3, 2.6, 'snow'); g.box(0, 0, 2.1, 0.8, 2.6, 3.0, 'snow'); },
  signpost(g) { g.cyl(0, 0, 0.09, -0.5, 2.7); },
  sledrack(g) { g.box(0, 0, 2.2, 0.6, -0.3, 1.25); },
  logseat(g, p) { g.box(0, 0, p.w ?? 1.9, 0.46, -0.3, 0.42); },
  tent(g) { g.box(0, 0, 2.6, 3.2, -0.5, 0.7, 'cloth'); g.box(0, 0, 1.6, 3.2, 0.7, 1.4, 'cloth'); g.box(0, 0, 0.6, 3.2, 1.4, 2.0, 'cloth'); g.lamp(0, 0.9, 1.9, AMBER, 0.9, 5); },
  windmill(g) { g.cyl(0, 0, 1.75, -0.5, 1.6, 'stone'); g.cyl(0, 0, 1.55, 1.6, 4.2, 'wood'); g.cyl(0, 0, 1.3, 4.2, 6.6, 'wood'); g.cyl(0, 0, 0.9, 6.6, 7.7, 'snow'); g.lamp(0, 1.9, 2.2, WARM, 0.9, 6); },

  // ---- 地图边界 ----
  bwall(g, p) { g.box(0, -0.5, p.w, 1, -0.8, 1.85, 'stone'); },
  bhedge(g, p) { g.box(0, -0.6, p.w, 1.2, -0.8, 2.1, 'foliage'); },
  bfence(g, p) { g.box(0, -0.14, p.w, 0.28, -0.6, 1.85, 'wood'); },
  bsnow(g, p) { g.box(0, -0.9, p.w, 1.8, -0.8, 1.7, 'snow'); },
};
/** 松树三层碰撞；最下层离地较低，不能钻进去 */
function pineC(g, h, y, x = 0) {
  g.cyl(x, 0, h * 0.045, y - 0.8, y + h * 0.2, 'wood');
  g.cyl(x, 0, h * 0.215, y + h * 0.1, y + h * 0.38, 'foliage'); g.cyl(x, 0, h * 0.15, y + h * 0.38, y + h * 0.66, 'foliage'); g.cyl(x, 0, h * 0.075, y + h * 0.66, y + h * 0.95, 'foliage');
}
/** 拱桥的台阶表（局部 z、进深 d、高度 y） */
export function bridgeSteps() {
  const out = [{ z: 0, d: 3.2, y: 2.1 }], run = 1.12;
  for (let i = 1; i <= 6; i++) for (const s of [-1, 1]) out.push({ z: s * (1.6 + (i - 0.5) * run), d: run, y: 2.1 - i * 0.3 });
  return out;
}
/** 顺坡台阶表：b 局部 z，y 世界高度 */
export function stairSteps(p) {
  const out = [], at = (b) => heightAt(p.x + b * sin(p.yaw), p.z + b * cos(p.yaw));
  for (let i = 0; i < p.n; i++) { const b = -(i + 0.5) * p.run; out.push({ b, y: max(at(b), at(b - p.run / 2)) + 0.03 }); }
  return out;
}

// ---------- 摆放工具 ----------
const norm = (a) => { a %= 2 * PI; return a > PI ? a - 2 * PI : a <= -PI ? a + 2 * PI : a; };
function put(k, x, z, yaw = 0, o = {}) {
  if (!KIND[k]) throw new Error('未知物件 ' + k);
  const p = { k, x, z, yaw: norm(yaw), y: heightAt(x, z), ...o }; props.push(p);
  KIND[k](ctx(p), p); return p;
}
/** 左右镜像各放一个（第二组参数给西侧） */
function duo(k, x, z, yaw = 0, o = {}, o2 = {}) { put(k, x, z, yaw, o); put(k, -x, z, -yaw, { ...o, ...o2 }); }
/** 绕地图中心旋转 180° 各放一个 */
function rot(k, x, z, yaw = 0, o = {}, k2 = k, o2 = {}) { put(k, x, z, yaw, o); put(k2, -x, -z, yaw + PI, { ...o, ...o2 }); }
const E = PI / 2, W = -PI / 2, S = 0, N = PI;         // 正面朝向
const H = (w, d, o) => ({ w, d, f1: 2.95, j: 0.22, e: 5.5, r: 3.1, g: 's', door: 0, ch: [w * 0.28, -d * 0.18], mat: 'wood', ...o });

// ================= 中央广场 =================
put('tree', 0, 0);
put('bandstand', 0, -12.7);
put('fountain', 0, 20.2);
const STALLS = [24, 55, 125, 156, 204, 235, 305, 336], WARES = ['cocoa', 'ginger', 'toys', 'candle', 'chestnut', 'scarf', 'candy', 'wreath'];
STALLS.forEach((a, i) => { const t = a * D2R, R = 12.6; put('stall', cos(t) * R, sin(t) * R, atan2(-cos(t), -sin(t)), { v: WARES[i] }); });
[[38, 1.05, 1.0], [142, 1.1, 1.05], [218, 1.05, 1.0], [322, 1.1, 1.05]].forEach(([a, w, h], i) => { const t = a * D2R; put('gift', cos(t) * 4.75, sin(t) * 4.75, -t + 0.3, { w, h, c: i }); put('gift', cos(t + 0.26) * 4.55, sin(t + 0.26) * 4.55, t, { w: 0.62, h: 0.55, c: i + 2 }); });
duo('bench', 7.4, 0, E);
for (const a of [38, 142, 218, 322]) put('lamppost', cos(a * D2R) * 8.8, sin(a * D2R) * 8.8);
duo('brazier', 8.1, -3.4); duo('barrel', 14.9, 7.9, 0.4); duo('crate', 15.2, 8.9, 0.3, { w: 0.8 }); duo('barrel', 9.6, -13.2);
duo('candycane', 2.9, 16.3); duo('candycane', 2.9, -16.8);
duo('pinebox', 6.4, 20.4, 0, { h: 3.2 }); duo('pinebox', 7.0, -19.6, 0, { h: 3.2 });
duo('bench', 5.6, 15.9, N); duo('wall', 8.8, 23.6, 0, { w: 3 }); duo('wall', 7.6, -22.6, 0, { w: 3.4 });
duo('arch', 21.4, 0, E, { w: 5 }); duo('wall', 21.4, 4.6, E, { w: 2.6 }); duo('wall', 21.4, -4.6, E, { w: 2.6 });

// 广场四角商铺（正面朝广场）
duo('house', 14.7, -20.3, S, H(8.4, 6.4, { g: 'f', c: 0, sign: '微光烛坊', door: 1.6 }), { c: 1, sign: '炉火面包房', door: -1.6 });
duo('house', 14.7, 20.3, N, H(8.4, 6.4, { g: 'f', c: 2, sign: '鹿角咖啡', door: -1.6 }), { c: 3, sign: '红围巾裁缝', door: 1.6 });
duo('house', 21.2, -10.6, W, H(7.6, 6.2, { c: 4, sign: '胡桃木玩具', e: 5.8, door: 1.4 }), { c: 5, sign: '雪页书屋', door: -1.4 });
duo('house', 21.2, 10.6, W, H(7.6, 6.2, { c: 6, sign: '拐杖糖铺', door: -1.4 }), { c: 7, sign: '极光邮局', door: 1.4 });

// ================= 中环街道 =================
put('statue', 27.7, 0, W, { v: 'nutcracker' }); put('statue', -27.7, 0, E, { v: 'deer' });
duo('pinebox', 25.95, -4.0); duo('pinebox', 29.0, 4.0);
duo('car', 29.6, -9.2, 0.05, { c: 0 }, { c: 1 }); duo('carriage', 26.0, 9.6, 0.12); duo('barrel', 25.0, -6.4); duo('crate', 25.2, 5.9, 0.2, { w: 0.95 }); duo('crate', 25.1, 4.9, -0.1, { w: 0.6 });
duo('bench', 30.4, 12.2, W); duo('woodstack', 25.0, -12.2, E, { w: 2.4 }); duo('mailbox', 30.2, -13.6, W);
for (const s of [-1, 1]) { duo('lamppost', s < 0 ? 30.5 : 24.9, s * (s < 0 ? 5.4 : 3.5)); duo('lamppost', 25.0, s * 19.6); duo('lamppost', s < 0 ? 9.6 : 10.8, s * (s < 0 ? 29.6 : 29.2)); duo('lamppost', 21.4, s * 29.4); }
duo('column', 23.6, -27.6); duo('column', 24.4, 24.4);
duo('planter', 30.6, -24.2, 0.4, { w: 1.7, pine: 3.6 }); duo('planter', 30.4, 25.0, 0.3, { w: 1.7, pine: 3.6 });
put('car', 16.8, -28.0, E + 0.06, { c: 2 }); put('carriage', -16.4, -27.9, -E - 0.1);
put('car', -16.2, 27.8, E - 0.05, { c: 3 }); put('carriage', 16.2, 27.4, -E + 0.1);
duo('pinebox', 12.6, -25.7, E); duo('pinebox', 4.6, -28.5, E); duo('cart', 4.8, 26.6, N); duo('pinebox', 12.2, 25.7, E); duo('pinebox', 8.9, 27.0, 0.35); duo('booth', 27.0, -32.6, 0.4); duo('hedge', 26.6, 32.4, 0.25, { w: 3.6, h: 1.95 });
duo('barrel', 19.7, -24.0); duo('barrel', 20.5, -24.05); duo('crate', 19.8, 24.1, 0.1, { w: 0.9 });

// ================= 北：市政厅 =================
put('cityhall', 0, -37.5, S);
duo('terrace', 7.9, -31.7, S);
duo('house', 19.7, -37.6, S, H(6.8, 6.6, { c: 8, sign: '云杉钟表', e: 5.3, g: 'f' }), { c: 9, sign: '银铃乐器', door: 0 });
duo('wall', 15.0, -32.0, E, { w: 2.6 });
put('brazier', 0, -47.8); put('pinebox', 0, -51.4, 0, { h: 3.6 }); duo('logseat', 2.3, -47.3, E); duo('shed', 8.8, -49.4, S); duo('woodstack', 6.0, -43.3, S, { w: 2.6 }); duo('barrel', 11.4, -48.8);
duo('hedge', 13.4, -45.6, E, { w: 4, h: 1.95 }); duo('wall', 20.2, -46.4, S, { w: 4 }); duo('bench', 18.6, -51.6, S); duo('pine', 14.6, -51.2, 0, { h: 6.6 }); duo('screen', 25.0, -50.6, E, { w: 5 });
duo('lamppost', 12.2, -44.0); duo('lamppost', 4.4, -51.4); duo('crate', 15.0, -42.6, 0.2, { w: 1.0 }); duo('barrel', 16.1, -42.0);

// ================= 南：冰湖 =================
put('bridge', 0, 37.5);
for (const a of [38, 66, 114, 142, 218, 246, 294, 322]) { const t = a * D2R, x = cos(t) * 13.9, z = sin(t) * 9.4; put('bank', RINK.x + x, RINK.z + z, atan2(x / (13.9 * 13.9), z / (9.4 * 9.4)), { w: 3.7 }); }
duo('iceblock', 6.2, 34.2, 0.3, { w: 2.4, d: 1.0, h: 1.9 }); duo('swan', 7.2, 40.6, W); duo('iceblock', 3.6, 41.2, E - 0.2, { w: 1.6, d: 0.9, h: 1.2 });
duo('house', 20.0, 37.5, W, H(6.4, 6, { c: 10, j: 0, e: 3.4, r: 2.7, f1: 3.4, sign: '冰刀小屋', door: 1.2, ch: [1.8, -1.2] }), { c: 11, sign: '湖畔热饮', door: -1.2 });
duo('sledrack', 15.4, 42.3, W); duo('bench', 15.8, 33.2, W); duo('lamppost', 14.9, 31.0); duo('lamppost', 14.8, 44.2);
put('brazier', 0, 49.2); duo('logseat', 2.3, 49.6, E); duo('shed', 8.4, 50.6, N); duo('hedge', 13.2, 48.6, E, { w: 4.2, h: 1.95 }); duo('pine', 15.2, 51.4, 0, { h: 6.4 }); duo('screen', 25.4, 50.4, E, { w: 5 }); duo('pine', 26.8, 42.6, 0, { h: 5.0 });
duo('wall', 20.4, 46.0, S, { w: 4 }); duo('barrel', 11.2, 50.0); duo('lamppost', 4.6, 47.4); duo('crate', 24.4, 34.6, 0.2, { w: 1.0 });

// ================= 东：火车站 / 西：雪橇驿站 =================
put('house', 34.75, -16, W, H(8, 7.5, { c: 12, sign: '北风帽店', g: 'f', e: 5.6, r: 3.6 })); put('house', 34.75, 16, W, H(8, 7.5, { c: 13, sign: '姜饼工坊', g: 'f', e: 5.6, r: 3.6 }));
put('house', -34.75, -16, E, H(8, 7.5, { c: 14, sign: '羊毛织坊', g: 'f', e: 5.6, r: 3.6 })); put('house', -34.75, 16, E, H(8, 7.5, { c: 15, sign: '松针茶馆', g: 'f', e: 5.6, r: 3.6 }));
put('passage', 34.75, 0, W, { v: 'station', e: 5.4, r: 3.3, mat: 'stone' }); put('passage', -34.75, 0, E, { v: 'barn', e: 5.0, r: 3.9, mat: 'wood' });
duo('crate', 33.4, 1.35, 0.1, { w: 1.0 }); duo('crate', 34.5, 1.45, -0.15, { w: 0.75 }); duo('barrel', 36.4, -1.5);
put('platform', 42.0, 0, E, { v: 'station' }); put('platform', -42.0, 0, W, { v: 'stable' });
put('loco', 46.6, 9.8, N); put('coach', 46.6, 2.9); put('coach', 46.6, -4.3); put('flatcar', 46.6, -11.2, 0, { v: 'gifts' });
put('haywagon', -46.6, 9.8, N); put('sleigh', -46.6, 3.6); put('reindeer', -46.0, 5.9, 0.1); put('haystack', -46.6, -1.4); put('haystack', -46.4, -5.2); put('logpile', -46.6, -11.2);
duo('bench', 42.0, -5, E); duo('bench', 42.0, 5, E); duo('crate', 41.6, 9.8, 0.1, { w: 0.9, y: 0.42 }); duo('crate', 41.8, 10.8, 0.4, { w: 0.65, y: 0.42 }); duo('barrel', 42.6, -9.6, 0, { y: 0.42 });
duo('woodstack', 32.6, -9.4, S, { w: 2.2 }); duo('barrel', 37.2, -8.0); duo('crate', 32.8, 9.7, 0.15, { w: 1.1 }); duo('crate', 33.9, 8.8, -0.2, { w: 0.7 }); duo('barrel', 37.4, 8.1); duo('fence', 39.4, -9.2, S, { w: 1.8 });
duo('lamppost', 39.6, -14.2); duo('lamppost', 39.6, 14.2); duo('lamppost', 50.2, -8.8); duo('lamppost', 50.2, 9.2); duo('lamppost', 50.4, 0.4, 0, { i: 1.6 });
duo('screen', 44.4, -17.8, 0.12, { w: 4.6 }); duo('screen', 44.4, 17.8, -0.12, { w: 4.6 }); duo('hedge', 50.6, -20.6, S, { w: 4.4, h: 1.95 }); duo('hedge', 50.6, 20.6, S, { w: 4.4, h: 1.95 });
duo('pine', 39.8, -21.0, 0, { h: 6.2 }); duo('pine', 39.8, 21.2, 0, { h: 6.2 }); duo('pine', 35.6, 23.0, 0, { h: 4.8 }); duo('woodstack', 36.2, -22.4, 0.1, { w: 2.6, h: 1.9 }); duo('signpost', 39.8, -17.6); duo('crate', 49.0, 15.6, 0.3, { w: 0.95 });

// ================= 东北：教堂小坡 / 西南：松林营地 =================
put('church', 40.9, -40.9, -PI / 4);
{
  const [cx, cz] = HILL.church;
  const ring = (a, r) => [cx + cos(a * D2R) * r, cz + sin(a * D2R) * r];
  for (const [a, w] of [[104, 3.6], [83, 3.4], [166, 3.6], [187, 3.4], [25, 3.4], [245, 3.4]]) { const [x, z] = ring(a, 9.7); rot('wall', x, z, PI / 2 - a * D2R, { w, h: 1.05 }, 'logpile', { w, d: 0.7, h: 1.05 }); }
  const s = 16.1, k = Math.SQRT1_2;
  rot('stairs', cx - s * k, cz + s * k, -PI / 4, { n: 13, run: 0.5, w: 3.2, mat: 'stone' }, 'stairs', { mat: 'wood' });
  for (const q of [-2.35, 2.35]) rot('lamppost', cx - 15.6 * k + q * k, cz + 15.6 * k + q * k);
  put('brazier', 32.2, -40.8); put('lamppost', 38.0, -31.6); put('lamppost', 47.6, -47.4); put('lamppost', 31.4, -45.2);
  for (const [a, r, h] of [[60, 13.4, 6.2], [38, 12.4, 5.4], [10, 12.0, 6.4], [212, 13.2, 6.0], [232, 12.4, 5.2], [262, 12.2, 6.4], [100, 14.2, 5], [170, 14.6, 5]]) { const [x, z] = ring(a, r); rot('pine', x, z, a, { h }); }
}
put('cabin', -44.8, 37.2, E, { w: 5.6, d: 4.8, e: 2.7, r: 2.3, ch: [1.6, -2.0] }); put('cabin', -37.2, 44.8, N, { w: 5.6, d: 4.8, e: 2.7, r: 2.3, ch: [-1.6, -2.0] });
put('bonfire', -37.0, 37.0); put('logseat', -34.7, 37.2, E); put('logseat', -37.2, 34.7, 0); put('logseat', -38.6, 38.8, -PI / 4);
put('tent', -44.0, 44.2, 3 * PI / 4); put('woodstack', -41.2, 41.4, -PI / 4, { w: 2 }); put('lamppost', -32.0, 41.0); put('lamppost', -41.4, 32.0); put('pine', -48.6, 41.8, 0, { h: 6.4 }); put('pine', -41.8, 48.8, 0, { h: 6.2 }); put('pine', -48.8, 48.6, 0, { h: 6.8 });

// ================= 西北：儿童雪堡 / 东南：游乐场 =================
{
  const fx = -37.2, fz = -38.2;
  put('fortkeep', fx, fz, E);
  // 墙段（相对中心）；东南侧用树篱对应
  const seg = [[-5.6, -7.6, 0, 5.6], [4.3, -7.6, 0, 5.4], [-5.4, 7.4, 0, 3.6], [0.6, 7.4, 0, 4.2], [6.0, 7.4, 0, 1.9], [8.2, -4.3, 1, 4.2], [8.2, 3.9, 1, 4.4], [-8.4, -4.6, 1, 4.4], [-8.4, 3.9, 1, 4.6]];
  for (const [x, z, v, w] of seg) rot('fortwall', fx + x, fz + z, v ? E : 0, { w }, 'hedge', { h: 1.15 });
  for (const [x, z] of [[8.2, -7.6], [-8.4, 7.4], [8.2, 7.4]]) put('forttower', fx + x, fz + z);
  put('igloo', -48.6, -47.4, E * 0.6); put('lamppost', fx + 6.2, fz + 0.4); put('lamppost', fx - 6.4, fz + 0.4); put('lamppost', -46.8, -31.4); put('lamppost', -30.8, -48.4);
  put('sledrack', -31.8, -28.8, 0.2); put('bench', -41.0, -28.4, S); put('pine', -50.6, -40.4, 0, { h: 6.2 }); put('pine', -50.2, -34.4, 0, { h: 5.2 }); put('pine', -42.8, -50.4, 0, { h: 6.4 }); put('pine', -37.4, -50.8, 0, { h: 5.4 }); put('crate', -47.4, -28.0, 0.4, { w: 1 }); put('well', -44.8, -27.0, 0.3);
}
{
  const fx = 37.2, fz = 38.2;
  put('carousel', fx, fz, 0);
  put('giftmount', 49.2, 46.6, -3 * PI / 4); put('booth', 43.8, 32.8, W * 0.5); put('cart', 31.4, 43.4, -PI / 4 - PI / 2);
  for (const [x, z] of [[-8.2, -8.1], [8.8, -7.9], [-8.4, 8.0], [8.9, 8.1]]) put('candycane', fx + x, fz + z);
  put('lamppost', fx - 6.2, fz - 0.4); put('lamppost', fx + 6.4, fz - 0.4); put('lamppost', 46.8, 31.4); put('lamppost', 30.8, 48.4);
  put('bench', 31.8, 28.8, S); put('bench', 41.0, 28.4, N); put('stall', 50.4, 38.4, W, { v: 'candy' }); put('stall', 40.4, 50.4, N, { v: 'toys' });
  put('pine', 50.6, 33.0, 0, { h: 5.4 }); put('pine', 35.0, 51.0, 0, { h: 5.6 }); put('pine', 50.8, 51.0, 0, { h: 6.6 }); put('gift', 45.6, 48.8, 0.4, { w: 1.0, h: 0.95, c: 2 }); put('crate', 48.6, 28.4, 0.4, { w: 1 }); put('windmill', 45.4, 26.4, -2.4);
}

// ================= 边界 =================
// 内侧面都在 ±EDGE；bhouse 的正面朝镇内，更远处的房屋与山林由 town.js 补全
{
  const sides = {
    N: [[-54, -44, 'bsnow'], [-44, -35, 'bwall'], [-35, -26, 'bhouse', 0], [-26, -17, 'bhedge'], [-17, -8, 'bhouse', 5], [-8, 8, 'bwall'], [8, 17, 'bhouse', 9], [17, 26, 'bhedge'], [26, 35, 'bhouse', 2], [35, 54, 'bwall']],
    S: [[-54, -29, 'bfence'], [-29, -20, 'bhouse', 6], [-20, -12, 'bhedge'], [-12, 12, 'bsnow'], [12, 20, 'bhedge'], [20, 29, 'bhouse', 3], [29, 54, 'bfence']],
    E: [[-54, -31, 'bwall'], [-31, -22, 'bhouse', 7], [-22, 22, 'bfence'], [22, 31, 'bhouse', 1], [31, 54, 'bfence']],
    W: [[-54, -31, 'bsnow'], [-31, -22, 'bhouse', 10], [-22, 22, 'bfence'], [22, 31, 'bhouse', 4], [31, 54, 'bfence']],
  };
  const face = { N: S, S: N, E: W, W: E };
  for (const sd in sides) for (const [a, b, t, c] of sides[sd]) {
    const at = (u, o) => ({ N: [u, -EDGE - o], S: [u, EDGE + o], E: [EDGE + o, u], W: [-EDGE - o, u] }[sd]);
    if (t === 'bhouse') { const [x, z] = at((a + b) / 2, 3.3); put('house', x, z, face[sd], H(b - a - 0.1, 6.6, { c, j: 0, e: 5.3, r: 3.2, g: c % 2 ? 'f' : 's', door: null, y: 0, bd: 1 })); continue; }
    const n = max(1, Math.round((b - a) / 3.2)), w = (b - a) / n;
    for (let i = 0; i < n; i++) { const [x, z] = at(a + (i + 0.5) * w, 0); put(t, x, z, face[sd], { w: w + 0.02, i, y: max(heightAt(x, z), heightAt(...at(a + i * w, 0)), heightAt(...at(a + (i + 1) * w, 0))) }); }
  }
}

// ================= 可打碎的掩体 =================
const snowwall = (x, z, yaw) => destructibles.push({ kind: 'snowwall', x, z, yaw, hx: 1.4, hz: 0.35, h: 1.15, hp: 120 });
const snowman = (x, z, yaw) => destructibles.push({ kind: 'snowman', x, z, yaw, hx: 0.5, hz: 0.5, h: 1.75, hp: 70 });
for (const s of [1, -1]) {
  snowwall(s * 17.4, -2.2, s * 1.45); snowwall(s * 28.4, -17.4, s * 0.15); snowwall(s * 27.2, 17.2, s * -0.1); snowwall(s * 49.6, -12.6, 0.1 * s); snowwall(s * 49.8, 13.2, -0.15 * s);
  snowwall(s * 24.6, -41.6, 0.1 * s); snowwall(s * 17.6, 31.2, s * 0.5); snowwall(s * 4.6, -23.6, 0.1 * s);
  snowman(s * 10.4, -16.0, 0); snowman(s * 22.6, 32.4, N + s * 0.5); snowman(s * 40.4, -24.8, s * -0.6);
}
snowman(-32.6, -41.8, 0.5); snowman(-33.0, -34.2, -0.4); snowman(32.6, 41.8, 0.5 + PI); snowman(33.4, 33.6, 2.6); snowman(4.4, 23.6, 0.3); snowman(-9.2, 46.9, 2.6);

// ================= 雪堆（amount 越大越值得争） =================
const pile = (x, z, r, amount) => piles.push({ x, z, r, amount });
pile(0, -7.3, 1.5, 240); pile(0, 13.9, 1.5, 220);                                              // 树下：全场最富，也最危险
for (const s of [1, -1]) {
  pile(s * 51.2, -4.4, 1.15, 90); pile(s * 51.2, 6.4, 1.15, 90); pile(s * 41.6, -15.6, 1.1, 90); pile(s * 41.6, 15.6, 1.1, 90); // 出生区
  pile(s * 16.9, -13.2, 0.95, 100); pile(s * 30.0, 21.2, 1.2, 130); pile(s * 17.6, -31.8, 1.2, 130); pile(s * 5.4, 47.4 + 3.6, 1.1, 120); pile(s * 5.6, -45.8, 1.1, 120);
}
pile(-39.8, -34.0, 1.45, 180); pile(43.4, 42.0, 1.45, 180); pile(33.0, -36.0, 1.25, 170); pile(-41.0, 34.8, 1.25, 170);

// ================= 补给点 =================
const spot = (kind, x, z, y) => pickupSpots.push(y === undefined ? { kind, x, z } : { kind, x, z, y });
spot('gift', 0, -12.7, 0.8); spot('gift', 0, 37.5, 2.1); spot('cocoa', 0, -37.5); spot('cocoa', 0, 24.6);
for (const s of [1, -1]) { spot('cocoa', s * 35.6, 0); spot(s > 0 ? 'cocoa' : 'gift', s * 16.4, 15.6); spot(s > 0 ? 'gift' : 'cocoa', s * 16.4, -15.6); spot('cocoa', s * 20.2, -49.0); spot('cocoa', s * 20.6, 48.6); spot('gift', s * 42.0, 0, 0.42); }
spot('gift', -37.2, -38.2, 1.35); spot('gift', 49.0, 46.4, 1.35); spot('cocoa', 33.8, -44.0); spot('cocoa', -33.8, 42.6); spot('gift', 46.0, -33.4); spot('gift', -46.4, 32.6);

// ================= 抢礼物：基地与大礼包刷新点（用法见 js/sim/grab.js） =================
// 两个基地左右镜像，两队到中线的路程相同，都在车站正门前的小广场上：露天、从街上看得见，高位视角也不会被屋檐挡住
const grab = {
  bases: [{ x: -29, z: 8, r: 3 }, { x: 29, z: 8, r: 3 }],
  mid: [8, -20, 28, -28].map((z) => ({ x: 0, z })),
  sides: [{ x: 22, z: -22 }, { x: 22, z: 22 }, { x: 24, z: -34 }],
};

// ================= 出生点：正面朝开阔处 =================
const sp = (x, z, tx, tz) => spawns.push({ x, z, yaw: atan2(x - tx, z - tz), side: x < 0 ? 0 : 1 });
for (const s of [-1, 1]) {
  for (const [z, t] of [[-17.6, -6], [-10.4, 2], [-1.6, -12], [2.6, 14], [11, 0], [17.4, 6]]) sp(s * 51.4, z, s * 49.4, t);
  sp(s * 39.8, -11.6, s * 26, -11); sp(s * 39.8, 11.6, s * 26, 11); sp(s * 47.6, -23.6, s * 36, -24); sp(s * 45.8, 22.8, s * 34, 25);
  sp(s * 22.4, -44.2, s * 26, -30); sp(s * 22.6, 43.4, s * 25, 30); sp(s * 6.6, -47.4, 0, -46); sp(s * 8.2, 48.0, 0, 47);
}
sp(-43.2, -43.8, -38, -36); sp(43.2, 43.8, 38, 34); sp(27.4, -48.6, 23.6, -40); sp(-27.4, 48.6, -23.6, 40); sp(50.6, -45.6, 47, -34); sp(-50.6, 45.6, -47, 34);

// ================= 跨街灯串（纯装饰，无碰撞） =================
const str = (x0, y0, z0, x1, y1, z1, sag = 0.9, v = 0) => strings.push({ a: [x0, y0, z0], b: [x1, y1, z1], sag, v });
STALLS.forEach((d, i) => { const b = d * D2R; str(cos(b) * 3.2, 5.4, sin(b) * 3.2, cos(b) * 12.4, 3.75, sin(b) * 12.4, 0.8, i % 2); });
for (const s of [1, -1]) {
  for (const z of [-15.0, -7.4, 8.4, 14.0]) str(s * 24.5, 4.9, z, s * 31.0, 5.1, z * 1.06, 0.8);
  for (const q of [-1, 1]) str(s * 14, 5.0, q * 23.7, s * (q < 0 ? 17.8 : 16.6), 4.9, q * (q < 0 ? 34.2 : 30.5), 0.9);
  str(s * 18.3, 4.6, -13.9, s * 17.2, 4.6, -17.0, 0.4); str(s * 18.3, 4.6, 13.9, s * 17.2, 4.6, 17.0, 0.4);
  for (const q of [-1, 1]) { str(s * 10.3, 4.9, q * 17.4, 0, q < 0 ? 4.1 : 4.4, q < 0 ? -15.6 : 20.2, 0.9, 1); str(s * 32, 4.3, q * 6.4, s * 32, 4.6, q * 12.1, 0.6, 1); }
}
for (const q of strings) { const m = [0, 1, 2].map((i) => (q.a[i] + q.b[i]) / 2); lamps.push({ x: m[0], y: m[1] - q.sag, z: m[2], color: '#ffbf80', intensity: 0.55, radius: 6, k: 'string' }); }

// ================= 小地图 =================
const minimap = [];
{
  const poly = (kind, pts) => minimap.push({ type: 'poly', kind, pts }), circle = (kind, x, z, r) => minimap.push({ type: 'circle', kind, x, z, r });
  const quad = (kind, x, z, w, d, yaw = 0) => { const c = cos(yaw), s = sin(yaw); poly(kind, [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [x + a * w / 2 * c + b * d / 2 * s, z - a * w / 2 * s + b * d / 2 * c])); };
  const rr = (o) => { const out = [], X = RING.x + o, Z = RING.z + o, R = RING.r + o; for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 90], [-1, -1, 180], [1, -1, 270]]) for (let i = 0; i <= 6; i++) { const a = (a0 + i * 15) * D2R; out.push([sx * (X - R) + cos(a) * R, sz * (Z - R) + sin(a) * R]); } return out; };
  const A = rr(RING.w), B = rr(-RING.w); for (let i = 0; i < A.length; i++) { const k = (i + 1) % A.length; poly('road', [A[i], A[k], B[k], B[i]]); }
  for (const [x0, z0, x1, z1, hw] of ROADS) quad('road', (x0 + x1) / 2, (z0 + z1) / 2, x0 === x1 ? hw * 2 : abs(x1 - x0), z0 === z1 ? hw * 2 : abs(z1 - z0));
  circle('plaza', 0, 0, PLAZA_R);
  poly('ice', Array.from({ length: 28 }, (_, i) => { const a = i / 28 * 2 * PI; return [RINK.x + cos(a) * RINK.rx, RINK.z + sin(a) * RINK.rz]; }));
  for (const p of props) {
    if (p.k === 'house' || p.k === 'cabin') quad('building', p.x, p.z, p.w, p.d, p.yaw);
    else if (p.k === 'cityhall') { quad('building', -7.6, p.z, 11, 9); quad('building', 7.6, p.z, 11, 9); quad('building', 0, p.z, 4.4, 9); }
    else if (p.k === 'church') { quad('building', p.x + 0.42, p.z - 0.42, 7, 11, p.yaw); quad('building', p.x - 3.8, p.z + 3.8, 3.8, 3.8, p.yaw); }
    else if (p.k === 'passage') for (const s of [-1, 1]) quad('building', p.x, s * 4.25, 7.5, 4.5);
    else if (p.k === 'platform') quad('road', p.x, p.z, 26, 2.9, p.yaw);
    else if (p.k === 'bridge') quad('road', p.x, p.z, 2.8, 16.6);
    else if (['loco', 'coach', 'flatcar', 'haywagon'].includes(p.k)) quad('wall', p.x, p.z, 2.1, 5.4, p.yaw);
    else if (p.k === 'stall') quad('building', p.x, p.z, 3.2, 2.1, p.yaw);
    else if (p.k === 'shed') quad('building', p.x, p.z, 3.4, 2.6, p.yaw);
    else if (['wall', 'fortwall', 'hedge', 'screen', 'pinebox', 'bank', 'fence', 'woodstack'].includes(p.k)) quad('wall', p.x, p.z, p.w ?? 3.3, p.k === 'pinebox' ? 1.4 : 0.6, p.yaw);
    else if (['bwall', 'bhedge', 'bfence', 'bsnow'].includes(p.k)) quad('wall', p.x, p.z, p.w, 0.7, p.yaw);
    else if (p.k === 'fortkeep') quad('wall', p.x, p.z, 4.4, 4.4); else if (p.k === 'giftmount') quad('wall', p.x, p.z, 3.4, 3.4, p.yaw);
    else if (p.k === 'forttower') circle('wall', p.x, p.z, 1.15); else if (p.k === 'igloo') circle('building', p.x, p.z, 2.2); else if (p.k === 'carousel') circle('building', p.x, p.z, 4);
    else if (p.k === 'bandstand') circle('building', p.x, p.z, 3.15); else if (p.k === 'fountain') circle('ice', p.x, p.z, 2.6); else if (p.k === 'windmill') circle('building', p.x, p.z, 1.75); else if (p.k === 'statue') circle('wall', p.x, p.z, 1.45);
    else if (p.k === 'pine') circle('tree', p.x, p.z, p.h * 0.24); else if (p.k === 'tree') circle('tree', 0, 0, 4.3); else if (p.k === 'haystack') circle('wall', p.x, p.z, 1.5);
    else if (p.k === 'sleigh') quad('wall', p.x, p.z, 1.7, 3); else if (p.k === 'logpile') quad('wall', p.x, p.z, p.w ?? 2.1, p.d ?? 5, p.yaw);
  }
}

export const LAYOUT = {
  name: '圣诞小镇',
  bounds: { minX: -54, maxX: 54, minZ: -54, maxZ: 54 },
  heightAt, surfaceAt, colliders, spawns, piles, pickupSpots, destructibles, lamps, fires, grab,
  props, strings, minimap,
  // 大厅与领奖台都在树的正南：身后依次是圣诞树、音乐台与钟楼
  lobby: { x: 2.6, z: 9.6, yaw: 0.12, cam: { x: 1.2, y: 1.25, z: 15.4, tx: 1.1, ty: 2.3, tz: 8, fov: 50 } },
  podium: { x: 0, z: 8.6, yaw: 0, cam: { x: 0, y: 1.7, z: 16.2, tx: 0, ty: 2.2, tz: 8, fov: 50 } },
};
