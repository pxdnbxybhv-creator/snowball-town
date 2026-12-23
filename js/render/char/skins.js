// 皮肤 → 调色板。团队战只替换羽绒服与帽子主色，帽型、裤子、围巾、背包保留各自特征。
import * as THREE from 'three';
import { SKINS } from '../../data/skins.js';
import { TEAMS } from '../../config.js';
import { makePalette } from './material.js';

const shade = (hex, l, s = 1) => { const c = new THREE.Color(hex), h = { h: 0, s: 0, l: 0 }; c.getHSL(h); return '#' + new THREE.Color().setHSL(h.h, Math.min(1, h.s * s), Math.min(1, Math.max(0, h.l + l))).getHexString(); };
/** 每套皮肤的补充配色 */
const EX = [
  { HAT: '#d8343a', HATTRIM: '#fbf6ec', MITT: '#f4c542', BAG: '#c98f4e', SCARF2: '#2c8f55', JACKET2: '#fbf6ec', BOOT: '#7a4a2c' },
  { HAT: '#8a5a34', HATTRIM: '#f2dfb8', MITT: '#5b3a24', BAG: '#d8343a', SCARF2: '#f4efe2', JACKET2: '#f2dfb8', BOOT: '#4a3222' },
  { HAT: '#2a3142', HATTRIM: '#2f9e63', MITT: '#2f9e63', BAG: '#7fa6c9', SCARF2: '#f4efe2', JACKET2: '#2f9e63', BOOT: '#3a4252', GOLD: '#23202a' },
  { HAT: '#2c8f55', HATTRIM: '#f4c542', MITT: '#c2303a', BAG: '#a3683a', SCARF2: '#c2303a', JACKET2: '#c2303a', BOOT: '#8a5a2c' },
  { HAT: '#26364f', HATTRIM: '#f7f4ee', MITT: '#f5b83d', BAG: '#f0a63a', SCARF2: '#e8872f', JACKET2: '#33476a', BOOT: '#ef9a2f' },
  { HAT: '#9c5b2c', HATTRIM: '#c98548', MITT: '#e84a5f', BAG: '#e9d2a8', SCARF2: '#e84a5f', JACKET2: '#8f542a', BOOT: '#74462a' },
  { HAT: '#6f4fb0', HATTRIM: '#f7d3e2', MITT: '#f2b8d0', BAG: '#e58fb4', SCARF2: '#fff0a8', JACKET2: '#573c92', BOOT: '#e9dcea' },
  { HAT: '#f3f6fa', HATTRIM: '#d9ecf7', MITT: '#ffffff', BAG: '#ff8f70', SCARF2: '#7fc4e8', JACKET2: '#f3f6fa', BOOT: '#e8eef4' },
];
/** 服装自带的配色。个人战直接生效；团队战里外套与帽子主色仍是队伍色 */
const WEAR = {
  santa: { HAT: '#d3262f', HATTRIM: '#fbf6ec' }, tree: { HAT: '#d3262f' },
  sweater: { JACKET: '#2c8f55', JACKET2: '#fbf3e0' }, comet: { JACKET: '#4b3a94', JACKET2: '#f0c860' }, suit: { JACKET: '#cf2630', JACKET2: '#fbf6ec', HATTRIM: '#fbf6ec', PANTS: '#a81f28' }, sack: { BAG: '#b07c46' },
};
export function skinPalette(id, team, look) {
  const s = SKINS[id], e = { ...EX[id] }; let jacket = s.jacket, pants = s.pants;
  if (team >= 0) { const T = TEAMS[team]; jacket = T.color; e.HAT = T.color; e.JACKET2 = id === 0 || id === 7 ? '#fbf6ec' : T.dark; if (id === 5) e.HATTRIM = shade(T.color, -0.1); if (id === 2) e.HATTRIM = '#fbf6ec'; }
  if (id === 2 && look && (look.head || look.face || look.neck || look.body || look.back || look.feet)) delete e.GOLD;   // 小雪人的煤球扣是把金色改黑，穿了服装就还原成金色
  if (look) for (const k of [look.head, look.back, look.body]) {
    const o = WEAR[k]; if (!o) continue; for (const n in o) { if (n === 'JACKET') { if (team < 0) jacket = o[n]; } else if (n === 'PANTS') pants = team < 0 ? o[n] : TEAMS[team].dark; else if (n !== 'HAT' || team < 0) e[n] = o[n]; }
  }
  return makePalette({ SKIN: s.skin, SKIN2: shade(s.skin, -0.06, 1.2), HAIR: s.hair, JACKET: jacket, PANTS: pants, SCARF: s.scarf, ACCENT: s.accent, BOOTCUFF: id === 7 ? '#ffffff' : '#f0e7d6', LEATHER: '#5a3a26', ...e });
}
export const hatType = (id, look) => look?.head || (id === 6 ? 'pom2' : SKINS[id].hat);
/** 网格由哪些部件拼成（kids.bin 里的块名，不带 LOD 后缀） */
export function partsOf(id, look) {
  const L = look || {}, o = ['head', 'core', 'straps'];
  o.push(L.head || `hat${id}`, L.head && id === 2 ? 'hairB2' : `hair${id}`);
  if ((id === 1 || id === 2) && L.face !== 'rednose') o.push(`nose${id}`); if (id === 3) o.push('ears3'); if (L.face) o.push(L.face);
  if (L.neck !== 'bells') o.push('scarf'); if (L.neck) o.push(L.neck);
  if (L.body === 'sweater' || L.body === 'suit') o.push(L.body); else { o.push('coat'); if ((id === 4 || id === 5) && !L.body) o.push(`trim${id}`); }
  if (L.back !== 'sack') o.push('bag'); if (L.back) o.push(L.back); o.push(L.feet || 'boots'); return o;
}

/** 捣蛋鬼：所有人同一种造型 */
export const GHOUL_PARTS = ['core', 'boots', 'robe', 'pumpkin'];
export const ghoulPalette = () => makePalette({ HAT: '#f27a16', JACKET: '#5b2a80', JACKET2: '#ff8a1f', PANTS: '#2a2140', SCARF: '#ff8a1f', SCARF2: '#5a2f96', HATTRIM: '#43246f', MITT: '#ff9a35', BOOT: '#33264a', BOOTCUFF: '#7a4cc0', LEATHER: '#2a2030', ACCENT: '#ff8a1f', GREEN: '#6f7f2f' });
