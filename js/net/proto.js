// 联机协议：服务器和浏览器共用。快照和操作用二进制，其余用 JSON。说明见 docs/ONLINE.md
import { SNOW } from '../config.js';
import { mulberry } from '../core/util.js';
import { X_BYTES, X_OWN, packX, packXOwn, readX, readXOwn } from './xmas.js';
import { packSiege, readSiege, siegeBytes } from './siege.js';
export { SIM_V } from './version.js';

export const MAX_HUMANS = 8;              // 一个房间最多几名真人
export const SEND_EVERY = 3;              // 客户端每几个模拟步发一次操作
export const SNAP_EVERY = 2;              // 服务器每几个模拟步发一次快照
export const MAX_LAG = 0.3;               // 命中判定最多按多久以前的画面算（秒）
export const NET_MODES = ['ffa', 'team', 'grab', 'xmas', 'siege'];
export const CODE_CHARS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ', CODE_LEN = 5;   // 不含容易看错的 0 O 1 I L
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '').slice(0, CODE_LEN);
export const validCode = (s) => s.length === CODE_LEN && [...s].every((c) => CODE_CHARS.includes(c));

const PI = Math.PI, TAU = PI * 2, wrap = (a) => { a = (a + PI) % TAU; return a < 0 ? a + PI : a - PI; };
const cl = (v, a, b) => (v > a ? (v < b ? v : b) : a);   // NaN 会落到 a
const i16 = (v, s) => Math.round(cl(v * s, -32767, 32767)), u8 = (v) => Math.round(cl(v, 0, 255));

// ---------- 操作：每个模拟步一条，14 字节 ----------
export const CMD_BYTES = 14, IN_HEAD = 10;
const KEYS = ['fire', 'jump', 'collect', 'reload', 'upgrade', 'aim'];
export function writeCmd(d, o, c) {
  d.setInt8(o, Math.round(cl(c.mx, -1, 1) * 127)); d.setInt8(o + 1, Math.round(cl(c.mz, -1, 1) * 127));
  d.setInt16(o + 2, i16(wrap(c.yaw) / PI, 32767)); d.setInt16(o + 4, i16(c.pitch, 16000));
  d.setInt16(o + 6, i16(c.ax, 200)); d.setInt16(o + 8, i16(c.ay, 200)); d.setInt16(o + 10, i16(c.az, 200));
  let f = 0; for (let i = 0; i < KEYS.length; i++) if (c[KEYS[i]]) f |= 1 << i; d.setUint8(o + 12, f); d.setInt8(o + 13, c.slot >= 0 && c.slot <= 6 ? c.slot : -1);
}
export function readCmd(d, o, c = {}) {
  c.mx = d.getInt8(o) / 127; c.mz = d.getInt8(o + 1) / 127; c.yaw = d.getInt16(o + 2) / 32767 * PI; c.pitch = d.getInt16(o + 4) / 16000;
  c.ax = d.getInt16(o + 6) / 200; c.ay = d.getInt16(o + 8) / 200; c.az = d.getInt16(o + 10) / 200;
  const f = d.getUint8(o + 12); for (let i = 0; i < KEYS.length; i++) c[KEYS[i]] = !!(f & (1 << i)); c.slot = d.getInt8(o + 13); return c;
}
const tmp = new DataView(new ArrayBuffer(CMD_BYTES));
/** 把操作变成服务器读到的样子（先量化再在本机预测，两边算出来才一致） */
export const quant = (c) => { writeCmd(tmp, 0, c); return readCmd(tmp, 0, c); };

/** [1][条数][首条序号 u32][画面时间 f32][操作…]；view 为最后一条操作发出时，屏幕上其他人对应的服务器时间 */
/** id：第几局（1–250，开局消息里给出）。上一局还在路上的操作编号更大，不区分的话新一局的操作会全被当成旧的 */
export function packInput(list, view, id = 1) {
  const b = new ArrayBuffer(IN_HEAD + list.length * CMD_BYTES), d = new DataView(b); d.setUint8(0, id); d.setUint8(1, list.length); d.setUint32(2, list[0].seq); d.setFloat32(6, view);
  list.forEach((c, i) => writeCmd(d, IN_HEAD + i * CMD_BYTES, c)); return b;
}
export function readInput(b, id = 1) {
  const d = new DataView(b); if (b.byteLength < IN_HEAD || d.getUint8(0) !== id) return null; const n = d.getUint8(1), seq = d.getUint32(2), view = d.getFloat32(6); if (!n || n > 30 || b.byteLength !== IN_HEAD + n * CMD_BYTES) return null;
  return Array.from({ length: n }, (_, i) => { const c = readCmd(d, IN_HEAD + i * CMD_BYTES); c.seq = seq + i; c.view = view - (n - 1 - i) / 60; return c; });
}

/** 散布用的随机数：由操作序号决定，本机预测的弹道才和服务器一致 */
export const shotRng = (pid, seq) => mulberry((pid * 7919 + seq * 104729) >>> 0);

// ---------- 快照 ----------
const STATES = ['countdown', 'playing', 'over'], P_BYTES = 23, HEAD = 20;
const FLAGS = ['alive', 'grounded', 'charging', 'collecting', 'nearFire'];
/** 所有人都一样的部分；圣诞特供在后面多一段（js/net/xmas.js），无尽抵御也是（js/net/siege.js） */
export function packSnap(m) {
  const n = m.players.length, k = m.piles.length, b = new Uint8Array(HEAD + n * P_BYTES + k + (m.x ? n * X_BYTES : 0) + (m.siege ? siegeBytes(m) : 0)), d = new DataView(b.buffer), t = m.time;
  d.setUint8(0, 2); d.setUint8(1, STATES.indexOf(m.state) | (m.overtime ? 4 : 0) | (m.x ? 8 : 0) | (m.siege ? 16 : 0)); d.setFloat32(2, t); d.setFloat32(6, m.timeLeft); d.setFloat32(10, m.countdown); d.setUint8(14, m.teamScore[0]); d.setUint8(15, m.teamScore[1]); d.setInt8(16, m.leader); d.setUint8(17, n); d.setUint8(18, k);
  let o = HEAD;
  for (const p of m.players) {
    d.setInt16(o, i16(p.x, 300)); d.setInt16(o + 2, i16(p.y, 300)); d.setInt16(o + 4, i16(p.z, 300)); d.setInt16(o + 6, i16(wrap(p.yaw) / PI, 32767)); d.setInt8(o + 8, Math.round(cl(p.pitch, -1.5, 1.5) * 80));
    let f = 0; for (let i = 0; i < FLAGS.length; i++) if (p[FLAGS[i]]) f |= 1 << i; if (t < p.protectUntil) f |= 32; if (t < p.speedUntil) f |= 64; d.setUint8(o + 9, f);
    d.setUint8(o + 10, p.slot | (p.tier << 4)); d.setUint8(o + 11, p.hp > 0 ? Math.max(1, u8(p.hp)) : 0); d.setUint8(o + 12, u8(p.shield)); d.setUint8(o + 13, u8(p.snow)); d.setUint8(o + 14, u8(p.charge * 255)); d.setUint8(o + 15, u8(p.upgrading / SNOW.upgradeTime * 255)); d.setUint8(o + 16, u8(p.reloading * 50)); d.setUint8(o + 17, u8(p.snowed * 255));
    d.setUint8(o + 18, p.parcel >= 0 ? p.parcel % 255 : 255); d.setInt8(o + 19, p.collectPile); d.setUint8(o + 20, p.alive ? 0 : u8((p.respawnAt - t) * 40)); d.setInt16(o + 21, i16(p.vy, 300)); o += P_BYTES;
  }
  for (const s of m.piles) d.setUint8(o++, u8(s.amount / s.max * 255)); if (m.x) packX(d, o, m); if (m.siege) packSiege(d, o, m); return b;
}

/** 本人的完整状态：预测要从这里重新推算，精度比别人高 */
const EXACT = ['x', 'y', 'z', 'vx', 'vy', 'vz', 'cool', 'bloom', 'reloading', 'upgrading', 'charge', 'snow', 'hp', 'shield'], REL = ['speedUntil', 'protectUntil', 'respawnAt', 'shotAt', 'hurtAt'], BITS = ['alive', 'grounded', 'charging', 'collecting', 'jumpHeld', 'upHeld', 'colHeld', 'grabHold'], MAGS = 7;
const OWN = 5 + (EXACT.length + REL.length) * 4 + 1 + 5 + MAGS;
export function packOwn(common, m, p, ack, queue) {
  const b = new Uint8Array(common.length + OWN + (m.x ? X_OWN : 0)); b.set(common); const d = new DataView(b.buffer); let o = common.length;
  d.setUint32(o, ack); d.setUint8(o + 4, Math.min(255, queue)); o += 5; for (const k of EXACT) { d.setFloat32(o, p[k]); o += 4; } for (const k of REL) { d.setFloat32(o, p[k] - m.time); o += 4; }
  let f = 0; for (let i = 0; i < 8; i++) if (p[BITS[i]]) f |= 1 << i; d.setUint8(o++, f); d.setUint8(o++, p.slot); d.setUint8(o++, p.tier); d.setUint8(o++, p.dryFrom); d.setUint8(o++, p.parcel >= 0 ? p.parcel % 255 : 255); d.setInt8(o++, p.collectPile);
  for (let i = 0; i < MAGS; i++) d.setUint8(o++, u8(p.mag[i])); if (m.x) packXOwn(d, o, m, p); return b.buffer;
}
export function readSnap(buf) {
  const d = new DataView(buf); if (d.getUint8(0) !== 2) return null; const st = d.getUint8(1), n = d.getUint8(17), k = d.getUint8(18);
  const s = { state: STATES[st & 3], overtime: !!(st & 4), time: d.getFloat32(2), timeLeft: d.getFloat32(6), countdown: d.getFloat32(10), score: [d.getUint8(14), d.getUint8(15)], leader: d.getInt8(16), p: [], piles: [], own: null }; let o = HEAD;
  for (let i = 0; i < n; i++, o += P_BYTES) {
    const f = d.getUint8(o + 9), st2 = d.getUint8(o + 10), q = { x: d.getInt16(o) / 300, y: d.getInt16(o + 2) / 300, z: d.getInt16(o + 4) / 300, yaw: d.getInt16(o + 6) / 32767 * PI, pitch: d.getInt8(o + 8) / 80, guard: !!(f & 32), fast: !!(f & 64), slot: st2 & 15, tier: st2 >> 4, hp: d.getUint8(o + 11), shield: d.getUint8(o + 12), snow: d.getUint8(o + 13), charge: d.getUint8(o + 14) / 255, upgrading: d.getUint8(o + 15) / 255 * SNOW.upgradeTime, reloading: d.getUint8(o + 16) / 50, snowed: d.getUint8(o + 17) / 255, parcel: d.getUint8(o + 18), collectPile: d.getInt8(o + 19), wait: d.getUint8(o + 20) / 40, vy: d.getInt16(o + 21) / 300 };
    for (let j = 0; j < FLAGS.length; j++) q[FLAGS[j]] = !!(f & (1 << j)); if (q.parcel === 255) q.parcel = -1; s.p.push(q);
  }
  for (let i = 0; i < k; i++) s.piles.push(d.getUint8(o++) / 255); const xmas = !!(st & 8); if (xmas) for (const q of s.p) { q.xs = readX(d, o); o += X_BYTES; }
  if (st & 16) { s.sg = readSiege(d, o); o = s.sg.end; }
  if (d.byteLength >= o + OWN) {
    const w = s.own = { ack: d.getUint32(o), queue: d.getUint8(o + 4), rel: {}, mag: [] }; o += 5; for (const e of EXACT) { w[e] = d.getFloat32(o); o += 4; } for (const e of REL) { w.rel[e] = d.getFloat32(o); o += 4; }
    const f = d.getUint8(o++); for (let i = 0; i < 8; i++) w[BITS[i]] = !!(f & (1 << i)); w.slot = d.getUint8(o++); w.tier = d.getUint8(o++); w.dryFrom = d.getUint8(o++); w.parcel = d.getUint8(o++); if (w.parcel === 255) w.parcel = -1; w.collectPile = d.getInt8(o++); for (let i = 0; i < MAGS; i++) w.mag.push(d.getUint8(o++)); if (xmas) w.xs = readXOwn(d, o);
  }
  return s;
}
/** 把快照里的本人状态写进玩家对象；now 为对应的本机时间 */
export function applyOwn(p, w, now) { for (const k of EXACT) p[k] = w[k]; for (const k of REL) p[k] = now + w.rel[k]; for (const k of BITS) p[k] = w[k]; p.slot = w.slot; p.tier = w.tier; p.dryFrom = w.dryFrom; p.parcel = w.parcel; p.collectPile = w.collectPile; for (let i = 0; i < MAGS; i++) p.mag[i] = w.mag[i] === 255 ? Infinity : w.mag[i]; }

// ---------- 事件 ----------
/** 这些事件本机已经预测过，服务器不用再告诉本人 */
export const PREDICTED = new Set(['jump', 'land', 'step', 'upgradeStart', 'upgrade', 'needSnow', 'collectStart', 'collectStop', 'collectFail', 'reloadStart', 'reloadEnd', 'switch', 'dry', 'swing', 'pounce', 'perkOffer']);
/** 只有本人关心的事件 */
export const PRIVATE = new Set(['needSnow', 'collectFail', 'dry', 'pickupFull', 'reloadEnd', 'perkOffer', 'deny']);
const WHO = ['p', 'victim', 'attacker', 'owner', 'by', 'assist', 'target'];
/** 事件里的玩家编号换成本机编号（本人永远是 0 号） */
export function remap(e, map, solo) { for (const k of WHO) if (typeof e[k] === 'number' && e[k] >= 0) e[k] = map(e[k]); if (solo) { if (e.type === 'lead' && e.who >= 0) e.who = map(e.who); if (e.type === 'end' && e.winner >= 0) e.winner = map(e.winner); } return e; }
export const mine = (e) => e.p === 0 || e.victim === 0 || e.attacker === 0 || e.owner === 0 || e.by === 0;
export const STAT = ['ko', 'down', 'assist', 'dmg', 'shots', 'hits', 'heads', 'snow', 'upgrades', 'best', 'rocketKo', 'handKo', 'gifts', 'strips'];
