// 无尽抵御的联机部分：服务器把塔、炮塔、捣蛋鬼打包；浏览器用 NetSiege 代替 Siege，只显示，不裁决伤害、金币和波次。
// 本机只预测两件事：自己的走动，以及自己操作的那座炮塔朝哪边瞄。规则都在 js/sim/siege.js；说明见 docs/ENDLESS.md。
// 塔身的角度跟着快照走，和别人、捣蛋鬼在同一条时间线上；自己站在塔上时，位置换算成“塔身上的哪里”再和服务器对。
import { clamp, lerp, lerpAngle, wrapAngle } from '../core/util.js';
import { GUN, GUNS, MOB, MOBS } from '../data/siege.js';
import { Siege } from '../sim/siege.js';
import { ACT } from '../sim/siegemob.js';

const PI = Math.PI, HEAD = 7, GUN_B = 10, MOB_B = 12, KINDS = Object.keys(GUNS);
const i16 = (v, s) => Math.round(clamp(v * s, -32767, 32767)), u8 = (v) => Math.round(clamp(v, 0, 255)), a16 = (v) => i16(wrapAngle(v) / PI, 32767), r2 = (v) => Math.round(v * 100) / 100;

// ---------- 快照：每两步一次的部分 ----------
export const siegeBytes = (m) => HEAD + 4 * GUN_B + m.siege.mobs.list.length * MOB_B;
export function packSiege(d, o, m) {
  const s = m.siege, t = m.time, L = s.mobs.list;
  d.setUint16(o, Math.ceil(clamp(s.tower.hp, 0, 65535))); d.setInt8(o + 2, s.helm); d.setUint8(o + 3, s.focus > 0 ? s.focus : 0); d.setInt16(o + 4, a16(s.turn)); d.setUint8(o + 6, L.length); o += HEAD;
  for (const g of s.guns) { d.setInt16(o, a16(g.yaw)); d.setInt8(o + 2, Math.round(clamp(g.pitch, -1.5, 1.5) * 80)); d.setUint8(o + 3, u8(g.heat * 255)); d.setUint8(o + 4, (g.by + 1) | (g.over > t ? 16 : 0) | (g.on ? 32 : 0)); d.setUint8(o + 5, u8((g.len || 0) * 4)); for (let i = 0; i < 4; i++) d.setUint8(o + 6 + i, g.links?.[i] || 0); o += GUN_B; }
  for (const q of L) {   // 动作开始的时刻只留两位，够画面分辨“又来了一下”
    d.setUint8(o, q.id); d.setUint8(o + 1, q.kind | (q.act << 4)); d.setInt16(o + 2, i16(q.x, 300)); d.setInt16(o + 4, i16(q.y, 300)); d.setInt16(o + 6, i16(q.z, 300)); d.setUint8(o + 8, Math.round(((wrapAngle(q.yaw) + PI) / (PI * 2)) * 256) & 255); d.setUint8(o + 9, Math.max(1, u8((q.hp / q.hpMax) * 255)));
    d.setUint8(o + 10, (q.frozen > t ? 1 : 0) | (q.sticky > t ? 2 : 0) | (q.burn > t ? 4 : 0) | (q.buff > t ? 8 : 0) | (q.grounded ? 16 : 0) | (q.state === 'climb' ? 32 : 0) | ((Math.floor(q.actAt * 4) & 3) << 6)); d.setUint8(o + 11, u8(q.chill * 2)); o += MOB_B;
  }
  return o;
}
export function readSiege(d, o) {
  const s = { hp: d.getUint16(o), helm: d.getInt8(o + 2), focus: d.getUint8(o + 3) || -1, turn: (d.getInt16(o + 4) / 32767) * PI, guns: [], mobs: [] }, n = d.getUint8(o + 6); o += HEAD;
  for (let i = 0; i < 4; i++, o += GUN_B) { const f = d.getUint8(o + 4); s.guns.push({ yaw: (d.getInt16(o) / 32767) * PI, pitch: d.getInt8(o + 2) / 80, heat: d.getUint8(o + 3) / 255, by: (f & 15) - 1, over: !!(f & 16), on: !!(f & 32), len: d.getUint8(o + 5) / 4, links: [0, 1, 2, 3].map((k) => d.getUint8(o + 6 + k)).filter(Boolean) }); }
  for (let i = 0; i < n; i++, o += MOB_B) { const k = d.getUint8(o + 1), f = d.getUint8(o + 10); s.mobs.push({ id: d.getUint8(o), kind: k & 15, act: k >> 4, x: d.getInt16(o + 2) / 300, y: d.getInt16(o + 4) / 300, z: d.getInt16(o + 6) / 300, yaw: (d.getUint8(o + 8) / 256) * PI * 2 - PI, hp: d.getUint8(o + 9) / 255, frozen: !!(f & 1), sticky: !!(f & 2), burn: !!(f & 4), buff: !!(f & 8), grounded: !!(f & 16), climb: !!(f & 32), beat: f >> 6, chill: d.getUint8(o + 11) / 2 }); }
  s.end = o; return s;
}

// ---------- 变化不频繁的部分（JSON）：分成几块，哪块变了发哪块 ----------
export function slowSiege(m) {
  const s = m.siege, T = s.tower, X = s.next, sum = {}; for (const k in s.sum) sum[k] = Math.round(s.sum[k]);
  return {
    w: [s.wave, s.phase, s.crew, r2(s.until), [...s.ready], s.queue.reduce((a, q) => a + q.kinds.length, 0)], T: [T.lv, T.ext, T.hpMax], G: s.guns.map((g) => (g.kind ? [KINDS.indexOf(g.kind), g.lv, Math.round(g.paid)] : 0)), F: s.facs.map((f) => (f ? [f.kind, f.lv, Math.round(f.paid)] : 0)), f: s.fund,
    t: s.traps.map((t) => [t.id, t.kind, r2(t.x), r2(t.y), r2(t.z), r2(t.yaw), t.by, Math.ceil((t.left / (t.max || 1)) * 10) / 10, t.hpMax ? Math.ceil((t.hp / t.hpMax) * 10) / 10 : 0]),
    n: X && { n: X.n, theme: X.theme, dirs: X.dirs, count: X.count, total: X.total, tough: X.tough }, ...(s.phase !== 'fight' && { S: sum }),
    P: m.players.map((p) => { const S = p.sg; return p.gone ? 0 : [Math.floor(S.coins + 1e-6), Math.round(S.earned), S.own, S.lv, S.core, S.coat, S.bag, S.ko, Math.round(S.spent), r2(S.luck), r2(S.itemAt)]; }),
  };
}

// ---------- 浏览器里的镜像 ----------
export class NetSiege extends Siege {
  constructor(m) { super(m); this.rest = 0; this.srvTurn = 0; this.recs = new Map(); this.dead = new Map(); }
  /** 只管自己：上了炮塔或在指挥时不碰手里的武器，炮塔先在本机转起来 */
  act(p, c, dt) {
    const S = p.sg; p.upHeld = true; if (S.gun < 0 && !S.helm) return false; p.charging = false; p.reloading = 0; if (S.helm) return true; const g = this.guns[S.gun];
    if (g.kind && !this.m.quiet) this._turn(g, this._launch(GUNS[g.kind], this.gunAt(g.id), p.ax, p.ay, p.az, {}), dt, GUN.turn * (this.helm >= 0 ? GUN.helm : 1)); return true;
  }
  /** 把画面里的塔身转到这个角度；自己站在上面就带着一起转 */
  rotate(turn, span) {
    const me = this.m.players[0], on = me.alive && this.rides(me), d = this.pose(turn); this.rturn = this.turn; if (span) this.spin += (wrapAngle(span.d) / span.t - this.spin) * 0.25; if (!d || !on) return;
    const E = this.m.err, o = { x: me.px, z: me.pz }, e = { x: E.x, z: E.z }; this.carry(me, d); this.carry(o, d); this.carry(e, d); me.px = o.x; me.pz = o.z; E.x = e.x; E.z = e.z;
  }
  /** 服务器说的位置是它那一刻塔身上的位置：换成画面里这个塔身角度下的同一处 */
  align(p) {
    const t = this.srvTurn, d = wrapAngle(this.turn - t); if (!d || !this.on(p)) return; const s = Math.sin(t), k = Math.cos(t); if (Math.max(Math.abs(p.x * k - p.z * s), Math.abs(p.x * s + p.z * k)) < this.half + 0.1) this.carry(p, d);
  }
  left() { return this.mobs.list.length + this.rest; }
  /** 买东西、凑钱都交给服务器，结果随后发回来 */
  order(pid, o) { if (pid === 0) this.m.net.tell?.({ t: 'sg', o }); return ''; }
  tick() {} fly() {} damage() {} hurt() {}

  /** 刚到的快照：谁在哪个位置上，立刻生效 */
  snap(s) {
    const m = this.m, id = (i) => (i < 0 ? -1 : m.map(i)); this.tower.hp = s.hp; this.focus = s.focus; this.helm = id(s.helm); this.srvTurn = s.turn;
    for (const p of m.players) { p.sg.gun = -1; p.sg.helm = p.id === this.helm; } s.guns.forEach((u, i) => { const g = this.guns[i]; g.by = id(u.by); if (g.by >= 0) m.players[g.by].sg.gun = i; });
  }
  /** 每帧：炮塔和捣蛋鬼按画面时间在两张快照之间插值 */
  show(a, b, k, span) {
    const T = this.m.time; this.rotate(lerpAngle(a.turn, b.turn, k), span ? { d: b.turn - a.turn, t: span } : null);
    this.guns.forEach((g, i) => { const u = a.guns[i], v = b.guns[i]; g.heat = lerp(u.heat, v.heat, k); g.over = u.over ? T + 0.2 : 0; g.on = u.on; g.len = u.len; g.links = u.links; if (g.by === 0) return; g.yaw = lerpAngle(u.yaw, v.yaw, k); g.pitch = lerp(u.pitch, v.pitch, k); });
    for (const [id, t] of this.dead) if (T > t) this.dead.delete(id); const L = this.mobs.list; L.length = 0;
    for (const u of a.mobs) {
      if (this.dead.has(u.id)) continue; const w = b === a ? u : b.mobs.find((q) => q.id === u.id && q.kind === u.kind) || u, K = MOBS[u.kind]; if (!K) continue; let q = this.recs.get(u.id);
      if (!q || q.kind !== u.kind) { const z = K.size; this.recs.set(u.id, q = { id: u.id, kind: u.kind, T: K, name: K.name, team: 1, skin: (u.id * 5) & 7, alive: true, r: K.id === 'ship' ? 1.7 : MOB.radius * z, hh: K.id === 'ship' ? 3.2 : K.id === 'balloon' ? 3.6 : MOB.height * z, headY: MOB.head * z, hpMax: 100, act: -1, actAt: -9, beat: -1, wind: 0, next: 0, stun: 0, pitch: 0, hist: null }); }
      q.x = q.px = lerp(u.x, w.x, k); q.y = q.py = lerp(u.y, w.y, k); q.z = q.pz = lerp(u.z, w.z, k); q.yaw = lerpAngle(u.yaw, w.yaw, k); q.hp = u.hp * 100; q.chill = u.chill; q.grounded = u.grounded; q.state = u.climb ? 'climb' : ''; q.vx = w === u || !span ? 0 : (w.x - u.x) / span; q.vy = w === u || !span ? 0 : (w.y - u.y) / span; q.vz = w === u || !span ? 0 : (w.z - u.z) / span;
      if (q.act !== u.act || q.beat !== u.beat) { q.act = u.act; q.beat = u.beat; q.actAt = T; q.wind = K.id === 'giant' && u.act === ACT.wind ? T + MOB.slam.wind : 0; } for (const f of ['frozen', 'sticky', 'burn', 'buff']) q[f] = u[f] ? T + 0.2 : 0; q.stun = u.act === ACT.stun ? T + 0.2 : 0; q.seen = T; L.push(q);
    }
    for (const [id, q] of this.recs) if (T - q.seen > 1) this.recs.delete(id);
  }

  slow(d, t) {
    const m = this.m, off = m.time - t, id = (i) => (i < 0 ? -1 : m.map(i)), T = this.tower; let walls = false;
    if (d.w) { const [wave, phase, crew, until, ready, rest] = d.w; this.wave = wave; this.phase = phase; this.crew = crew; this.until = until + off; this.ready = new Set(ready.map(id)); this.rest = rest; } if (d.T) { walls = T.ext !== d.T[1]; [T.lv, T.ext, T.hpMax] = d.T; }
    if (d.G) d.G.forEach((v, i) => { const g = this.guns[i]; g.kind = v ? KINDS[v[0]] : null; g.lv = v ? v[1] : 0; g.paid = v ? v[2] : 0; }); if (d.F) { this.facs = d.F.map((v) => (v ? { kind: v[0], lv: v[1], paid: v[2] } : null)); walls = true; } if (walls) this._build();
    if (d.f) { this.fund = {}; for (const k in d.f) { const F = d.f[k], by = {}; for (const i in F.by) by[id(+i)] = F.by[i]; this.fund[k] = { sum: F.sum, by }; } } if ('n' in d) this.next = d.n; if (d.S) this.sum = d.S; if (d.t) this._lines(d.t, id);
    if (d.P) d.P.forEach((v, i) => { const p = m.players[id(i)]; if (!p || !v) return; const S = p.sg; [S.coins, S.earned, S.own, S.lv, S.core, S.coat, S.bag, S.ko, S.spent] = v; S.luck = v[9] ? v[9] + off : 0; S.itemAt = v[10] ? v[10] + off : 0; });
  }
  /** 陷阱：雪墙挡路，本机也要有碰撞 */
  _lines(list, id) {
    const W = this.m.world, old = new Map(this.traps.map((t) => [t.id, t]));
    this.traps = list.map(([n, kind, x, y, z, yaw, by, left, hp]) => { let t = old.get(n); if (t && (t.kind !== kind || t.x !== x || t.z !== z)) t = null; if (t) old.delete(n); else { t = { id: n, kind, x, y, z, yaw, at: 0 }; if (kind === 'wall') t.col = W.add(this.wallBox(t)); } t.by = id(by); t.left = left; t.max = 1; t.hp = hp; t.hpMax = kind === 'wall' ? 1 : 0; return t; });
    for (const t of old.values()) if (t.col) W.remove(t.col);
  }

  /** 弹体、倒下这些要改状态的事件 */
  event(e) {
    const m = this.m, T = m.time;
    if (e.type === 'gunFire') { this.guns[e.gun].shotAt = T; const G = GUNS[KINDS.find((k) => GUNS[k].slot === e.slot)]; if (G && G.id !== 'beam') this._ghost(e, { owner: e.p, gun: e.gun, g: G.gravity, r: G.id === 'mortar' ? 0.3 : 0.1 }); }
    else if (e.type === 'foeToss') this._ghost(e, { owner: -1, foe: e.mob, g: e.g, r: e.r }); else if (e.type === 'mobDown' || e.type === 'mobGone') this.dead.set(e.id, T + 0.6); else if (e.type === 'mobSpawn') this.dead.delete(e.id);
    else if (e.type === 'cleared') m.projectiles = m.projectiles.filter((q) => !q.foe);
    else if (e.type === 'downed') { const v = m.players[e.p]; v.alive = false; v.hp = 0; v.killer = -1; v.respawnAt = T + e.wait; m.fix[e.p] = { t: e.at, alive: false }; } else if (e.type === 'foeHit') m.players[e.victim].hurtAt = T;
  }
  _ghost(e, o) { this.m.projectiles.push({ id: e.id, slot: e.slot, x: e.x, y: e.y, z: e.z, px: e.x, py: e.y, pz: e.z, x0: e.x, y0: e.y, z0: e.z, vx: e.vx, vy: e.vy, vz: e.vz, vy0: e.vy, born: this.m.time, t0: e.at, dmg: 0, charge: 0, ...o }); }
}
