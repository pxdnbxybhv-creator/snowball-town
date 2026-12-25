// 无尽抵御的模型：防御塔、炮塔、指挥位、设施、陷阱、飞艇、捣蛋鬼手里的东西。全部用小镇的建模零件拼出来，材质与小镇共用。
// 约定：正面朝 −Z；塔的模型以塔中心地面为原点，其余以自己的底面中心（炮管以转轴）为原点。
import { kit, manGeo } from '../map/dynamic.js';
import { TAU } from '../map/geo.js';
import { lightString, bow, lantern } from '../map/build-core.js';
import { star } from '../map/build-houses.js';
import { giftBox } from '../map/build-trees.js';
import { TOWER, SIDES, TRAPS } from '../data/siege.js';
const { cos, sin, atan2, PI, max, min, abs, round, floor } = Math;

const GOLD = '#f2b632', RED = '#c9241f', GREEN = '#1f7a48', DARK = '#23272f', CREAM = '#fbf3e0', ICE = '#9fd8ff', WOOD = '#8a5a3a', WOOD2 = '#6b4228';
/** 每一级的墙面：木寨、红木、砖、深砖、石、雪白石 */
const WALLS = [['timber', '#8d5d3b'], ['timber', '#a35a38'], ['brick', '#a9553f'], ['brick', '#8c4a48'], ['ashlar', '#93a0b8'], ['ashlar', '#c3ccdc']];
const TRIM = ['#5b3823', '#5b3823', '#e8dcc4', '#e8dcc4', '#dfe7f4', '#f2b632'];

/** 塔身、平台、护栏与装饰。碰撞体是边长 2h 的方块，模型不能比它更胖 */
export const towerGeo = (lv, h) => kit((m, S) => {
  const Y = TOWER.y, W = h * 2, [skin, col] = WALLS[lv - 1], trim = TRIM[lv - 1], G = S.rng, R = TOWER.rail; m.gy = 0;
  m.detail(0).mat(skin, col, { s: 0.12 }).box(0, -0.6, 0, W - 0.26, Y + 0.35, W - 0.26, 0.04);
  m.mat(lv < 3 ? 'rubble' : 'ashlar', '#7f8797', { s: 0.35 }).box(0, -0.6, 0, W - 0.04, 1.25, W - 0.04, 0.05);
  // 平台
  m.mat('timber', WOOD2, { s: 0.1 }).box(0, Y - 0.34, 0, W, 0.2, W, 0.03); m.mat('deck', '#a9774d', { s: 0.06 }).box(0, Y - 0.14, 0, W - 0.06, 0.14, W - 0.06, 0.02);
  for (const s of SIDES) {
    m.push(s.x * h, 0, s.z * h, s.yaw);   // 局部：−Z 朝外，墙面在 z = 0
    // 立柱、斜撑与横带
    m.detail(0).mat('timber', lv < 5 ? trim : '#cfd8e8', { s: 0.15 }); const n = max(2, round(W / 2.4)); for (let i = 1; i < n; i++) { const x = -h + W * i / n; m.box(x, 0.6, 0.1, 0.2, Y - 0.95, 0.12, 0.02); }
    m.box(0, Y - 0.62, 0.09, W - 0.1, 0.24, 0.14, 0.03, 'x'); if (lv < 3) for (let i = 0; i < n; i++) { const a = -h + W * i / n + 0.12, b = -h + W * (i + 1) / n - 0.12; m.beam(i % 2 ? a : b, 0.75, 0.09, i % 2 ? b : a, Y - 0.7, 0.09, 0.13, 0.07, 0.01); }
    // 亮着的小窗
    const k = W > 7.5 ? [-1, 1] : [0]; for (const q of k) { const x = q * W * 0.25; m.mat('timber', WOOD2).box(x, 1.72, 0.1, 0.82, 1.06, 0.1, 0.02); m.mat('smooth', '#ffc56e', { e: 1.7 }).box(x, 1.8, 0.075, 0.62, 0.86, 0.08, 0.01); m.mat('timber', WOOD2).box(x, 1.8, 0.045, 0.05, 0.86, 0.06, 0); m.box(x, 2.2, 0.045, 0.62, 0.05, 0.06, 0); m.snow().box(x, 1.66, 0.05, 0.9, 0.1, 0.2, 0.04); }
    // 护栏：两段木栏加雪帽，中间留给炮塔
    m.detail(0); const gap = 0.72; for (const q of [-1, 1]) { const a = q * gap, b = q * (h - 0.06), c = (a + b) / 2, w = abs(b - a); m.mat('timber', '#9a6540', { s: 0.12 }).box(c, Y + 0.1, 0.08, w, 0.2, 0.1, 0.02, 'x'); m.box(c, Y + 0.5, 0.08, w, 0.2, 0.1, 0.02, 'x'); m.mat('timber', WOOD2, { s: 0.12 }).box(c, Y + R - 0.16, 0.08, w + 0.08, 0.12, 0.2, 0.03, 'x'); const nn = max(1, round(w / 0.95)); for (let i = 0; i <= nn; i++) m.box(a + (b - a) * i / nn, Y, 0.08, 0.13, R - 0.12, 0.15, 0.02); m.snow().snowPad(c, Y + R - 0.05, 0.08, w, 0.24, 0.1, { ov: 0.02, dr: 0.04, step: 0.45 }); }
    m.mat('timber', WOOD2, { s: 0.1 }).box(0, Y + 0.12, 0.08, gap * 2, 0.16, 0.1, 0.02, 'x');
    // 墙脚的雪
    m.snow().snowPad(0, 0, -0.12, W + 0.3, 0.62, 0.34, { ov: 0, dr: 0.06, step: 0.7 });
    // 彩灯：二级起
    m.gy = null; if (lv >= 2) { m.detail(1); for (const q of [-1, 1]) lightString(S, [q * gap, Y + R - 0.05, -0.05], [q * h, Y + R + 0.3, -0.04], 0.16, { step: 0.34, r: 0.05, off: lv, wire: 1, e: 3.6 }); }
    // 旗幔：三级起；四级起带金星
    if (lv >= 3) { m.detail(0); for (const q of W > 7.5 ? [-0.5, 0.5] : [-0.62, 0.62]) { m.mat('cloth', lv >= 5 ? '#2d5fb8' : RED, { e: 0.08 }).box(q * W * 0.5, Y - 2.0, -0.02, 0.62, 1.4, 0.03, 0.008); m.mat('cloth', GOLD, { e: 0.15 }).box(q * W * 0.5, Y - 2.05, -0.025, 0.66, 0.1, 0.04, 0.008); if (lv >= 4) { m.mat('smooth', '#ffe08a', { e: 1.6 }); star(m, q * W * 0.5, Y - 1.2, -0.05, 0.2, 0.03); } } }
    if (lv >= 6) { m.detail(1).mat('smooth', ICE, { e: 1.1 }); for (let i = 0; i < floor(W / 0.55); i++) { const x = -h + 0.3 + i * 0.55 + (G() - 0.5) * 0.2, l = 0.24 + G() * 0.4; m.push(x, Y - 0.36, -0.03, 0, PI); m.cyl(0, 0, 0, 0.05, 0.005, l, 5, 0); m.pop(); } }
    m.gy = 0; m.pop();
  }
  // 四角的拐杖糖柱与灯笼
  m.gy = null; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const x = a * (h - 0.1), z = b * (h - 0.1), T = Y + 1.55 + lv * 0.08; m.push(x + a * 0.02, 0.2, z + b * 0.02, atan2(a, b), PI / 2); m.detail(0).mat('smooth', '#3a414d').cyl(0, -0.1, 0, 0.17, 0.17, 0.2, 14, 0.02); m.mat('smooth', GOLD, { e: 0.35 }).cyl(0, 0.1, 0, 0.07, 0.07, 0.03, 10, 0.01); m.pop(); m.detail(0).mat('candy', '#ffffff', { e: 0.12 }).tube([[x, 0.2, z], [x, Y * 0.5, z], [x, T - 0.3, z], [x - a * 0.03, T, z - b * 0.03], [x - a * 0.2, T + 0.2, z - b * 0.2], [x - a * 0.4, T + 0.12, z - b * 0.4], [x - a * 0.45, T - 0.08, z - b * 0.45]], 0.13, 9, { candy: 1.4 });
    m.detail(1); lantern(S, x - a * 0.45, T - 0.52, z - b * 0.45, 1.15, 4.2); m.detail(0).snow().snowCap(x - a * 0.2, T + 0.3, z - b * 0.2, 0.16, 0.1, 8, 0.02); if (lv >= 4) { m.mat('smooth', '#ffe08a', { e: 2.4 }); star(m, x - a * 0.2, T + 0.62, z - b * 0.2, 0.24, 0.06); }
  }
}, 40 + lv);

/** 塔身脚下的环形轨道：塔身转动时，四角的滚轮沿着它走。固定在地面上，不跟着转 */
export const trackGeo = (h) => kit((m) => {
  const r = h * Math.SQRT2; m.detail(0).mat('ashlar', '#6f7890', { s: 0.3 }).lathe(0, 0, 0, [[r - 0.62, 0], [r - 0.6, 0.05], [r + 0.28, 0.05], [r + 0.32, 0]], 64);
  m.mat('smooth', GOLD, { e: 0.3 }); for (const q of [r - 0.3, r - 0.02]) m.lathe(0, 0.05, 0, [[q, 0], [q + 0.015, 0.035], [q + 0.065, 0.035], [q + 0.08, 0]], 64);
  const n = round(r * TAU / 0.5); m.mat('timber', WOOD2, { s: 0.2 }); for (let i = 0; i < n; i++) { m.push(0, 0.05, 0, i * TAU / n); m.box(0, 0, -(r - 0.12), 0.14, 0.02, 0.62, 0); m.pop(); }
}, 59);
/** 炮塔底座：从墙上挑出来的石托 + 转盘（以炮塔转轴正下方的平台高度为原点，−Z 朝外） */
export const gunBaseGeo = (lv) => kit((m) => {
  m.detail(0).mat('timber', WOOD2, { s: 0.15 }); for (const q of [-1, 1]) m.beam(q * 0.42, -1.15, 0.36, q * 0.42, -0.12, -0.5, 0.16, 0.16, 0.02); m.mat('timber', WOOD, { s: 0.12 }).box(0, -0.16, -0.02, 1.36, 0.18, 1.16, 0.03);
  m.mat('smooth', DARK).cyl(0, 0.02, 0, 0.5, 0.46, 0.14, 16, 0.02); m.mat('smooth', GOLD, { e: 0.2 }).lathe(0, 0.1, 0, [[0.47, 0], [0.5, 0.02], [0.5, 0.06], [0.45, 0.08]], 18); m.mat('smooth', '#4a5160').cyl(0, 0.14, 0, 0.3, 0.2, 0.44, 12, 0.02);
  m.snow().snowPad(-0.5, 0.0, 0.32, 0.3, 0.4, 0.09, { ov: 0, dr: 0.02, step: 0.3 }); for (let i = 0; i < lv; i++) { m.mat('smooth', '#ffe08a', { e: 2 }); star(m, (i - (lv - 1) / 2) * 0.24, -0.06, -0.62, 0.095, 0.03); }
}, 60);
/** 空位：一块写着“可以建炮塔”的木台 */
export const gunSpotGeo = () => kit((m) => { m.detail(0).mat('timber', WOOD2, { s: 0.15 }); for (const q of [-1, 1]) m.beam(q * 0.42, -1.0, 0.36, q * 0.42, -0.12, -0.35, 0.13, 0.13, 0.02); m.mat('timber', WOOD, { s: 0.3 }).box(0, -0.16, 0, 1.2, 0.14, 1.0, 0.03); m.mat('smooth', '#4a5160').lathe(0, -0.02, 0, [[0.34, 0], [0.38, 0.02], [0.38, 0.05], [0.33, 0.06]], 16); m.snow().snowPad(0.1, -0.02, 0.05, 0.62, 0.5, 0.08, { ov: 0, dr: 0.02, step: 0.3 }); }, 61);

/** 随炮塔左右转的托架与护盾（原点为转轴） */
export const gunMountGeo = (kind, lv) => kit((m) => {
  const c = kind === 'hail' ? RED : kind === 'mortar' ? GREEN : '#2b5fb4', k = kind === 'mortar' ? 0.36 : 0.27; m.detail(0).mat('smooth', '#4a5160').cyl(0, -0.42, 0, 0.26, 0.3, 0.12, 14, 0.02);
  for (const q of [-1, 1]) { m.mat('smooth', c, { e: 0.1 }).box(q * k, -0.34, 0.02, 0.09, 0.46, 0.3, 0.03); m.mat('smooth', GOLD, { e: 0.25 }); m.push(q * (k + 0.05), 0, 0, 0, 0, PI / 2); m.cyl(0, -0.03, 0, 0.09, 0.09, 0.06, 12, 0.01); m.pop(); }
  // 护盾：等级越高越宽
  const w = 0.5 + lv * 0.06; for (const q of [-1, 1]) { m.push(q * (k + 0.13), -0.24, -0.16, -q * 0.32); m.mat('smooth', c, { e: 0.1 }).box(q * w * 0.36, 0, 0, w * 0.72, 0.56 + lv * 0.05, 0.05, 0.02); m.mat('smooth', CREAM, { e: 0.08 }).box(q * w * 0.36, 0.2, -0.015, w * 0.72, 0.08, 0.05, 0.01); m.snow().snowCap(q * w * 0.36, 0.55 + lv * 0.05, 0, 0.14, 0.07, 7, 0.01); m.pop(); }
  // 操纵者的握把
  m.mat('smooth', DARK).beam(-0.2, -0.16, 0.46, 0.2, -0.16, 0.46, 0.05, 0.05, 0.01); m.beam(0, -0.3, 0.1, 0, -0.16, 0.46, 0.06, 0.06, 0.01);
}, 62);
/** 炮管（原点为转轴，沿 −Z 伸出）。等级越高越粗、环越多 */
export const gunBarrelGeo = (kind, lv) => kit((m) => {
  const L = lv - 1; m.detail(0); const along = (z0, z1) => m.push(0, 0, z0, 0, -PI / 2), len = (a, b) => abs(b - a);
  if (kind === 'hail') {
    m.mat('smooth', '#58606f').box(0, -0.15, 0.06, 0.32, 0.3, 0.46, 0.05); m.mat('smooth', RED, { e: 0.12 }).box(0, 0.1, 0.06, 0.34, 0.07, 0.48, 0.02); const n = 4 + L, r = 0.095 + L * 0.012;
    for (let i = 0; i < n; i++) { const a = i / n * TAU; m.push(cos(a) * r, sin(a) * r, -0.12, 0, -PI / 2); m.mat('smooth', '#7d8798').cyl(0, 0, 0, 0.036, 0.034, 0.92 + L * 0.05, 7, 0); m.pop(); }
    along(-0.12); m.mat('smooth', '#3a414d').cyl(0, 0, 0, 0.18 + L * 0.012, 0.18 + L * 0.012, 0.1, 14, 0.02); for (let i = 0; i <= 1 + L; i++) { m.mat('smooth', i % 2 ? CREAM : GOLD, { e: 0.25 }); const y = 0.3 + i * 0.18; m.lathe(0, y, 0, [[r + 0.03, 0], [r + 0.055, 0.015], [r + 0.055, 0.05], [r + 0.03, 0.065]], 14); } m.pop();
    m.snow().sphere(0, 0.3, 0.12, 0.2 + L * 0.015, 12, 0.92); m.mat('smooth', '#7ec8ff', { e: 0.7 }).lathe(0, 0.12, 0.12, [[0.16, 0], [0.2, 0.03], [0.19, 0.08]], 14);
  } else if (kind === 'mortar') {
    const r = 0.235 + L * 0.022; along(0.24); m.mat('smooth', '#3a414d').lathe(0, 0, 0, [[0, 0], [r * 0.8, 0.02], [r * 1.04, 0.14], [r, 0.3], [r * 0.94, 0.86], [r * 1.18, 0.92], [r * 1.2, 1.02], [r * 0.86, 1.03], [r * 0.8, 0.75], [0, 0.72]], 18); for (let i = 0; i <= 1 + L; i++) { m.mat('smooth', i % 2 ? CREAM : GOLD, { e: 0.25 }).lathe(0, 0.3 + i * 0.15, 0, [[r * 0.98, 0], [r * 1.09, 0.015], [r * 1.09, 0.055], [r * 0.98, 0.07]], 18); } m.pop();
    m.snow().sphere(0, 0, -0.52, r * 0.78, 12, 1); m.mat('smooth', GREEN, { e: 0.1 }).box(0, -r - 0.06, 0.06, 0.3, 0.1, 0.4, 0.03);
  } else {
    along(0.2); m.mat('smooth', '#e9f1fb', { e: 0.1 }).lathe(0, 0, 0, [[0, 0], [0.16, 0.02], [0.2, 0.14], [0.13, 0.32], [0.1, 0.62], [0.12, 0.66], [0, 0.66]], 14); for (let i = 0; i <= 2 + L; i++) m.mat('smooth', i % 2 ? '#a78bff' : '#5ef0d0', { e: 2.2 }).lathe(0, 0.2 + i * 0.1, 0, [[0.15 - i * 0.006, 0], [0.2 - i * 0.006, 0.015], [0.2 - i * 0.006, 0.035], [0.15 - i * 0.006, 0.05]], 14); m.mat('smooth', '#bff6ff', { e: 2.8 }).lathe(0, 0.64, 0, [[0, 0], [0.09 + L * 0.012, 0.12], [0.06, 0.28], [0, 0.42 + L * 0.03]], 6, { smooth: -1 }); m.pop();
    for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + PI / 2; m.mat('smooth', '#7ed8ff', { e: 1.2 }).beam(cos(a) * 0.2, sin(a) * 0.2, -0.1, cos(a) * (0.17 + L * 0.02), sin(a) * (0.17 + L * 0.02), -0.72, 0.035, 0.035, 0.005); }
  }
}, 63);

/** 指挥位：地上的罗盘跟着塔身；立柱跟着指挥的人转，手轮随塔身的转速滚动 */
export const compassGeo = () => kit((m) => { m.detail(0).mat('smooth', '#3a2f55').cyl(0, 0, 0, 1.02, 1.0, 0.035, 28, 0.01); m.mat('smooth', GOLD, { e: 0.35 }).lathe(0, 0.03, 0, [[0.9, 0], [0.92, 0.012], [0.97, 0.012], [0.99, 0]], 32); m.mat('smooth', CREAM, { e: 0.3 }); for (let i = 0; i < 8; i++) { m.push(0, 0.034, 0, i * TAU / 8); m.box(0, 0, -0.78, i % 2 ? 0.03 : 0.06, 0.008, i % 2 ? 0.12 : 0.2, 0); m.pop(); } }, 64);
export const helmGeo = () => kit((m) => {
  m.detail(0).mat('smooth', '#ff5a3c', { e: 1.4 }); m.push(0, 0.05, -0.74, 0, -PI / 2); m.cyl(0, 0, 0, 0.13, 0, 0.26, 3, 0); m.pop(); m.box(0, 0.036, -0.5, 0.05, 0.014, 0.42, 0);
  m.mat('timber', WOOD2).box(0, 0, -0.62, 0.16, 0.78, 0.16, 0.03); m.mat('smooth', GOLD, { e: 0.25 }).cyl(0, 0.76, -0.62, 0.1, 0.12, 0.06, 12, 0.01);
}, 65);
/** 手轮：圆心为原点，轮面朝 +Y */
export const wheelGeo = () => kit((m) => {
  m.detail(0).mat('timber', '#9a5a30'); const p = []; for (let i = 0; i <= 18; i++) p.push([cos(i / 18 * TAU) * 0.26, 0, sin(i / 18 * TAU) * 0.26]); m.tube(p, 0.026, 6, { caps: false }); for (let i = 0; i < 4; i++) { const a = i * PI / 4; m.beam(cos(a) * -0.34, 0, sin(a) * -0.34, cos(a) * 0.34, 0, sin(a) * 0.34, 0.03, 0.03, 0.005); } m.mat('smooth', GOLD, { e: 0.4 }).cyl(0, -0.03, 0, 0.06, 0.06, 0.07, 10, 0.01); m.mat('smooth', RED, { e: 0.5 }).sphere(0.34, 0.02, 0, 0.05, 8, 1);
}, 68);

const pips = (m, lv, y, r) => { m.mat('smooth', '#ffe08a', { e: 2 }); for (let i = 0; i < lv; i++) star(m, (i - (lv - 1) / 2) * 0.2, y, -r, 0.08, 0.025); };
/** 六种设施；正面朝 −Z，运行时转向塔心 */
export const facGeo = (kind, lv) => kit((m, S) => {
  m.detail(0); m.mat('timber', WOOD2, { s: 0.1 }).cyl(0, 0, 0, 0.42, 0.4, 0.08, 14, 0.01); const k = 1 + (lv - 1) * 0.07; m.push(0, 0.08, 0, 0, 0, 0, k);
  if (kind === 'stove') { m.mat('smooth', '#33373f').lathe(0, 0, 0, [[0.18, 0], [0.3, 0.1], [0.32, 0.36], [0.24, 0.6], [0.14, 0.66], [0, 0.66]], 16); m.mat('smooth', '#ff8a2a', { e: 3.4 }).box(0, 0.2, -0.29, 0.24, 0.2, 0.06, 0.02); m.mat('smooth', '#1c1f25'); for (const q of [-0.06, 0.06]) m.box(q, 0.2, -0.325, 0.02, 0.2, 0.02, 0); m.cyl(0, 0.62, 0.06, 0.075, 0.075, 0.85, 10, 0); m.cyl(0, 1.45, 0.06, 0.15, 0.02, 0.12, 10, 0); m.mat('smooth', RED, { e: 0.2 }).lathe(0, 0.64, -0.08, [[0, 0], [0.1, 0.01], [0.12, 0.08], [0.05, 0.14], [0, 0.15]], 10); }
  else if (kind === 'maker') { m.mat('smooth', '#3f79c4', { e: 0.1 }).cyl(0, 0, 0, 0.3, 0.28, 0.46, 16, 0.03); m.mat('smooth', '#dbe9fa', { e: 0.15 }); m.push(0, 0.62, 0, 0, -PI / 2 + 0.4); m.lathe(0, -0.2, 0, [[0.2, 0], [0.26, 0.05], [0.3, 0.34], [0.26, 0.36], [0.2, 0.1], [0, 0.08]], 16); m.mat('smooth', '#8fd2ff', { e: 0.9 }); for (let i = 0; i < 4; i++) { m.push(0, 0.02, 0, i * PI / 2, 0.35); m.box(0.11, 0, 0, 0.2, 0.02, 0.09, 0.005); m.pop(); } m.pop(); m.snow().snowCap(0, 0.46, 0.14, 0.18, 0.12, 9, 0.01); }
  else if (kind === 'bench') { m.mat('timber', WOOD); for (const [x, z] of [[-0.3, -0.18], [0.3, -0.18], [-0.3, 0.18], [0.3, 0.18]]) m.box(x, 0, z, 0.08, 0.6, 0.08, 0.01); m.mat('deck', '#b98555').box(0, 0.58, 0, 0.8, 0.08, 0.52, 0.02); m.mat('smooth', '#6a7382').box(0.22, 0.66, 0.02, 0.16, 0.14, 0.12, 0.02); m.mat('timber', '#7a4a2a'); m.push(-0.14, 0.7, -0.04, 0.6, 0, PI / 2); m.cyl(0, -0.16, 0, 0.018, 0.018, 0.32, 6, 0); m.mat('smooth', '#8b95a6').box(0, 0.12, 0, 0.16, 0.08, 0.07, 0.01); m.pop(); m.mat('smooth', RED, { e: 0.1 }).box(0, 0.1, 0, 0.44, 0.24, 0.3, 0.03); }
  else if (kind === 'flag') { m.mat('timber', '#9a6540').cyl(0, 0, 0, 0.05, 0.035, 2.5, 8, 0); m.mat('smooth', GOLD, { e: 0.7 }); star(m, 0, 2.62, 0, 0.17, 0.05); m.mat('cloth', RED, { e: 0.22 }); for (const f of [false, true]) m.surf([0, 0.2, 0.4, 0.6, 0.8, 1], [0, 0.5, 1], (u, v) => [0.04 + u * 1.02, 2.4 - v * (0.66 - 0.16 * u), sin(u * 5) * 0.09 * u], { flip: f }); m.mat('smooth', '#ffe08a', { e: 1.2 }); star(m, 0.42, 2.1, -0.09, 0.14, 0.02); star(m, 0.42, 2.1, 0.09, 0.14, 0.02); m.mat('smooth', '#4a5160').cyl(0, 0, 0, 0.16, 0.1, 0.16, 12, 0.02); }
  else if (kind === 'bell') { m.mat('timber', WOOD); for (const q of [-1, 1]) m.beam(q * 0.34, 0, 0, q * 0.26, 1.2, 0, 0.09, 0.09, 0.01); m.beam(-0.36, 1.2, 0, 0.36, 1.2, 0, 0.1, 0.1, 0.01); m.mat('smooth', GOLD, { e: 0.5 }).lathe(0, 0.58, 0, [[0.27, 0], [0.25, 0.05], [0.18, 0.16], [0.15, 0.36], [0.08, 0.47], [0, 0.49]], 18); m.mat('smooth', '#8a5a14').sphere(0, 0.57, 0, 0.06, 8, 1); m.snow().snowPad(0, 1.24, 0, 0.7, 0.16, 0.08, { ov: 0.01, dr: 0.02, step: 0.3 }); bow(S, 0, 1.12, -0.08, 0.2, RED); }
  else { m.mat('timber', WOOD2); for (let i = 0; i < 3; i++) { const a = i / 3 * TAU + PI / 6; m.beam(cos(a) * 0.32, 0, sin(a) * 0.32, 0, 0.82, 0, 0.05, 0.05, 0.01); } m.push(0, 0.92, 0, PI, -PI / 2 + 0.16); m.mat('smooth', '#a06a2c', { e: 0.1 }).cyl(0, -0.42, 0, 0.07, 0.09, 0.46, 12, 0); m.mat('smooth', GOLD, { e: 0.35 }).cyl(0, 0.02, 0, 0.1, 0.12, 0.5, 12, 0); m.mat('smooth', ICE, { e: 1.4 }).cyl(0, 0.5, 0, 0.1, 0.1, 0.03, 12, 0); m.pop(); }
  m.pop(); pips(m, lv, 0.04, 0.44);
}, 66);

/** 七种陷阱，半径与数据一致 */
export const trapGeo = (kind) => (kind === 'snowman' ? manGeo(0) : kit((m, S) => {
  const D = TRAPS[kind], r = D.r, G = S.rng; m.detail(0);
  if (kind === 'frost') { m.mat('smooth', '#bfe6ff', { e: 0.38 }).lathe(0, 0, 0, [[r, 0.0], [r * 0.96, 0.05], [r * 0.6, 0.06], [0, 0.065]], 26, { smooth: -1 }); m.mat('smooth', '#e9f8ff', { e: 0.9 }); for (let i = 0; i < 6; i++) { m.push(0, 0.066, 0, i * TAU / 6); m.box(0, 0, -r * 0.42, 0.07, 0.012, r * 0.8, 0); for (const q of [-1, 1]) { m.push(0, 0, -r * 0.55, q * 0.9); m.box(0, 0, -0.17, 0.05, 0.012, 0.34, 0); m.pop(); } m.pop(); } m.mat('smooth', '#9fdcff', { e: 0.7 }); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + G() * 0.4; m.push(cos(a) * r * 0.93, 0, sin(a) * r * 0.93, a, 0.3 * (G() - 0.5)); m.cyl(0, 0, 0, 0.09, 0.01, 0.26 + G() * 0.2, 5, 0); m.pop(); } }
  else if (kind === 'syrup') { m.mat('smooth', '#a4561c', { e: 0.3 }).lathe(0, 0, 0, [[r, 0.0], [r * 0.95, 0.045], [r * 0.7, 0.06], [0, 0.065]], 26, { smooth: -1, wob: 0.09 }); m.mat('smooth', '#e39a3a', { e: 0.55 }); for (let i = 0; i < 11; i++) { const a = G() * TAU, d = Math.sqrt(G()) * r * 0.8; m.sphere(cos(a) * d, 0.05, sin(a) * d, 0.06 + G() * 0.1, 8, 0.5); } m.mat('smooth', '#c97b2a', { e: 0.15 }); m.push(r * 0.62, 0.05, 0, 0.4, 0, 1.25); m.cyl(0, 0, 0, 0.16, 0.13, 0.42, 12, 0.02); m.mat('smooth', CREAM).cyl(0, 0.13, 0, 0.166, 0.155, 0.16, 12, 0); m.pop(); }
  else if (kind === 'ember') { m.mat('smooth', '#2b2622').lathe(0, 0, 0, [[r * 0.98, 0], [r, 0.05], [r * 0.97, 0.12], [r * 0.9, 0.1], [r * 0.88, 0.04], [0, 0.035]], 24); for (let i = 0; i < 46; i++) { const a = G() * TAU, d = Math.sqrt(G()) * r * 0.84, q = G(); m.mat('smooth', q < 0.45 ? '#ff7a1e' : q < 0.7 ? '#ffb347' : '#3a2620', { e: q < 0.7 ? 2.2 : 0.15, ph: 0.1 + G() * 0.8 }); m.push(cos(a) * d, 0.03, sin(a) * d, G() * 3, G(), G()); const s = 0.1 + G() * 0.12; m.box(0, 0, 0, s, s * 0.8, s, 0.02); m.pop(); } }
  else if (kind === 'lights') { const P = [0, 1, 2, 3].map((i) => { const a = i * TAU / 4 + PI / 4; return [cos(a) * r * 0.86, 1.1, sin(a) * r * 0.86]; }); for (const p of P) { m.mat('candy', '#ffffff', { e: 0.15 }).tube([[p[0], -0.05, p[2]], [p[0], 0.55, p[2]], [p[0], 1.12, p[2]]], 0.06, 7, { candy: 1 }); m.mat('smooth', '#bfe9ff', { e: 3 }).sphere(p[0], 1.18, p[2], 0.1, 8, 1); } for (let i = 0; i < 4; i++) lightString(S, P[i], P[(i + 1) % 4], 0.35, { step: 0.36, r: 0.06, off: i, wire: 1, e: 4.2 }); lightString(S, P[0], P[2], 0.6, { step: 0.4, r: 0.055, wire: 1, e: 4 }); lightString(S, P[1], P[3], 0.6, { step: 0.4, r: 0.055, wire: 1, e: 4 }); }
  else if (kind === 'spring') { giftBox(S, 0, 0, 0, 1.1, 0.42, 1.1, 0, '#7a3fc0', '#ffd45e'); m.mat('smooth', '#c9d2e0', { e: 0.15 }); const p = []; for (let i = 0; i <= 40; i++) p.push([cos(i * 0.62) * 0.24, 0.44 + i * 0.012, sin(i * 0.62) * 0.24]); m.tube(p, 0.03, 5); m.mat('smooth', RED, { e: 0.3 }).cyl(0, 0.92, 0, 0.42, 0.4, 0.1, 16, 0.03); m.mat('smooth', '#ffe08a', { e: 1.6 }); m.push(0, 1.03, 0, 0, PI / 2); star(m, 0, 0, 0, 0.24, 0.02); m.pop(); }
  else { const w = D.hx * 2, h = D.h, d = D.hz * 2; m.mat('smooth', '#a8672f', { e: 0.06 }); for (let i = 0; i < 3; i++) { m.box(-w / 2 + w * (i + 0.5) / 3, -0.1, 0, w / 3 - 0.03, h + 0.02 - (i === 1 ? 0 : 0.12), d * 0.7, 0.06); } m.mat('smooth', '#fffaf0', { e: 0.25 }); for (const s of [-1, 1]) { for (let i = 0; i < 3; i++) { const x = -w / 2 + w * (i + 0.5) / 3, y = h * 0.5, q = 0.36; m.tube([[x - q, y - q, s * d * 0.36], [x + q, y - q, s * d * 0.36], [x + q, y + q * 0.8, s * d * 0.36], [x - q, y + q * 0.8, s * d * 0.36], [x - q, y - q, s * d * 0.36]], 0.03, 5); m.mat('smooth', ['#e0312a', '#2fae5a', '#ffc53d'][i], { e: 0.45 }).sphere(x, y, s * d * 0.36, 0.1, 8, 1); m.mat('smooth', '#fffaf0', { e: 0.25 }); } } m.snow().snowPad(0, h - 0.06, 0, w - 0.1, d * 0.6, 0.09, { ov: 0, dr: 0.04, step: 0.5 }); m.snow().snowPad(0, 0, 0, w + 0.2, d + 0.3, 0.12, { ov: 0, dr: 0.04, step: 0.5 }); }
}, 67));

// ---------- 捣蛋鬼的东西 ----------
/** 锅盖：圆心为原点，正面朝 −Z */
export const lidGeo = () => kit((m) => { m.detail(0); m.push(0, 0, 0, 0, -PI / 2); m.mat('smooth', '#aeb8c8', { e: 0.06 }).lathe(0, 0, 0, [[0.52, 0], [0.55, 0.03], [0.5, 0.07], [0.3, 0.15], [0, 0.18]], 22); m.mat('smooth', '#6f7a8c').lathe(0, 0, 0, [[0.5, 0.0], [0.3, -0.02], [0, -0.02]], 18); m.mat('smooth', '#2a2f38').cyl(0, 0.17, 0, 0.05, 0.08, 0.1, 10, 0.02); m.mat('smooth', '#5b2a80', { e: 0.25 }).lathe(0, 0.1, 0, [[0.4, 0], [0.42, 0.006], [0.38, 0.03], [0.36, 0.03]], 20); m.pop(); }, 70);
/** 大鼓：背在身前 */
export const drumGeo = () => kit((m) => { m.detail(0); m.push(0, 0, 0, 0, -PI / 2); m.mat('smooth', '#8a2be2', { e: 0.16 }).cyl(0, -0.22, 0, 0.42, 0.42, 0.44, 18, 0.01); m.mat('smooth', '#fbf0d8', { e: 0.12 }).cyl(0, 0.22, 0, 0.4, 0.39, 0.03, 18, 0); m.mat('smooth', '#ff8a1f', { e: 0.5 }); for (const y of [-0.2, 0.14]) m.lathe(0, y, 0, [[0.42, 0], [0.445, 0.012], [0.445, 0.05], [0.42, 0.06]], 20); m.pop(); m.mat('smooth', '#ff8a1f', { e: 0.8 }); star(m, 0, 0, -0.26, 0.2, 0.012); }, 71);
export const broomGeo = () => kit((m) => { m.detail(0).mat('timber', '#7a4a2a'); m.beam(0, 0, -1.0, 0, 0.02, 0.6, 0.05, 0.05, 0.01); m.push(0, 0.01, 0.55, 0, PI / 2); m.mat('thatch', '#d9a441').lathe(0, 0, 0, [[0.05, 0], [0.16, 0.16], [0.2, 0.5], [0.12, 0.66], [0, 0.62]], 12); m.mat('cloth', '#8a2be2', { e: 0.3 }).lathe(0, 0.08, 0, [[0.1, 0], [0.145, 0.02], [0.155, 0.07], [0.13, 0.09]], 12); m.pop(); }, 72);
export const bombGeo = () => kit((m) => { m.detail(0).mat('smooth', '#23252c').sphere(0, 0, 0, 0.42, 18, 1); m.mat('smooth', '#4a4f5c').cyl(0, 0.38, 0, 0.12, 0.11, 0.1, 10, 0.01); m.mat('cloth', '#e8dcc4').tube([[0, 0.46, 0], [0.04, 0.58, 0], [0.14, 0.64, 0.02]], 0.025, 5); m.mat('smooth', '#ff9a2a', { e: 6 }).sphere(0.15, 0.65, 0.02, 0.06, 8, 1); m.mat('smooth', '#ff7a1e', { e: 1.8 }); for (const s of [-1, 1]) m.box(s * 0.14, 0.02, -0.39, 0.1, 0.09, 0.05, 0.02); m.box(0, -0.16, -0.375, 0.26, 0.05, 0.05, 0.01); }, 73);
/** 三个气球加绳子：原点在手的位置 */
export const balloonGeo = () => kit((m) => { m.detail(0); const B = [['#ff5a4a', -0.42, 1.55, 0.1], ['#ffb52a', 0.4, 1.7, -0.05], ['#8a4be0', 0, 2.25, 0]]; for (const [c, x, y, z] of B) { m.mat('smooth', c, { e: 0.4 }).sphere(x, y, z, 0.48, 14, 1.16); m.cyl(x, y - 0.6, z, 0.03, 0.06, 0.06, 6, 0); m.mat('smooth', '#e8e2d2').beam(0, 0, 0, x, y - 0.56, z, 0.014, 0.014, 0); } }, 74);
export const crownGeo = () => kit((m) => { m.detail(0).mat('smooth', GOLD, { e: 0.6 }).lathe(0, 0, 0, [[0.2, 0], [0.22, 0.02], [0.22, 0.1], [0.19, 0.12]], 16); for (let i = 0; i < 6; i++) { const a = i / 6 * TAU; m.push(cos(a) * 0.2, 0.08, sin(a) * 0.2, 0, sin(a) * 0.25, -cos(a) * 0.25); m.mat('smooth', GOLD, { e: 0.6 }).cyl(0, 0, 0, 0.05, 0.005, 0.18, 6, 0); m.mat('smooth', '#ff4a3a', { e: 2 }).sphere(0, 0.18, 0, 0.026, 6, 1); m.pop(); } }, 75);
/** 捣蛋飞艇：南瓜气囊、木吊舱、螺旋桨。原点在底部中心，头朝 −Z，整体高约 3.2 米 */
export const shipGeo = () => kit((m, S) => {
  m.detail(0); m.push(0, 2.05, 0, 0, PI / 2); m.mat('smooth', '#f07a1c', { e: 0.24 }); for (let i = 0; i < 8; i++) { m.push(0, 0, 0, i * TAU / 8); m.surf([0, 0.12, 0.28, 0.5, 0.72, 0.88, 1], [-1, -0.5, 0, 0.5, 1], (u, v) => { const a = v * PI / 8, r = 1.12 * Math.pow(max(0, sin(u * PI)), 0.62) * (1 + 0.12 * cos(v * PI / 2)); return [sin(a) * r, 2.5 * (u * 2 - 1), cos(a) * r]; }); m.pop(); } m.pop();
  m.mat('smooth', '#5b3a1c').cyl(0, 2.98, 0.2, 0.12, 0.08, 0.3, 8, 0.01); m.mat('smooth', '#ffd060', { e: 3.4 }); for (const s of [-1, 1]) { m.push(s * 0.5, 2.3, -1.98, -s * 0.36, 0.2); m.cyl(0, 0, 0, 0.26, 0, 0.34, 3, 0); m.pop(); } m.push(0, 1.62, -2.08, 0, -0.35); for (let i = 0; i < 5; i++) m.box((i - 2) * 0.2, i % 2 ? 0.05 : 0, 0, 0.16, 0.17, 0.12, 0.02); m.pop();
  m.mat('timber', WOOD).box(0, 0.0, 0.1, 0.95, 0.62, 2.1, 0.12); m.mat('timber', WOOD2).box(0, 0.58, 0.1, 1.05, 0.09, 2.2, 0.03); m.mat('smooth', '#8a2be2', { e: 0.3 }).box(0, 0.24, 0.1, 0.98, 0.14, 2.12, 0.02);
  m.mat('smooth', '#e8e2d2'); for (const [x, z] of [[-0.48, -0.85], [0.48, -0.85], [-0.48, 1.05], [0.48, 1.05]]) m.beam(x, 0.62, z, x * 1.3, 1.35, z * 1.1, 0.03, 0.03, 0);
  m.mat('cloth', '#5b2a80', { e: 0.2 }); for (const [a, l] of [[0, 1.2], [PI, 1.2], [PI / 2, 1.0], [-PI / 2, 1.0]]) { m.push(0, 2.05, 1.75, 0, 0, a); m.box(0, 0.35, 0.35, 0.06, l * 0.75, 0.95, 0.02); m.pop(); } m.detail(1); lightString(S, [-0.5, 0.7, -0.95], [-0.5, 0.7, 1.15], 0.14, { step: 0.3, r: 0.055, wire: 1, e: 4 }); lightString(S, [0.5, 0.7, -0.95], [0.5, 0.7, 1.15], 0.14, { step: 0.3, r: 0.055, wire: 1, e: 4 }); lantern(S, 0, -0.45, -0.6, 1.4, 5);
}, 76);
export const propGeo = () => kit((m) => { m.detail(0).mat('smooth', GOLD, { e: 0.4 }).sphere(0, 0, 0, 0.1, 8, 1); m.mat('timber', '#9a6540'); for (const q of [0, PI]) { m.push(0, 0, 0, 0, 0, q); m.box(0.4, -0.07, 0, 0.7, 0.14, 0.035, 0.01); m.pop(); } }, 77);
export const boulderGeo = () => kit((m) => { m.detail(0).snow('#e6effb').sphere(0, 0, 0, 1, 16, 1, 9); m.mat('smooth', '#8fb0d8', { e: 0.1 }); for (let i = 0; i < 6; i++) { const a = i * 2.4, b = i * 0.9 - 2; m.sphere(cos(a) * cos(b) * 0.9, sin(b) * 0.9, sin(a) * cos(b) * 0.9, 0.2, 7, 1); } }, 78);
