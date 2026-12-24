// 圣诞特供的联机部分：服务器把模式状态打包，浏览器用 NetXmas 代替 Xmas（只预测本人的动作，不裁决伤害、感染和选卡）。
// 规则都在 js/sim/xmas.js；说明见 docs/ONLINE.md
import { XMAS, SLOT_SCYTHE, SLOT_NADE, armOf } from '../config.js';
import { BRANCHES, PERK, branchOf } from '../data/perks.js';
import { Xmas, HUMAN, GHOUL } from '../sim/xmas.js';

export const PICK = 15;                   // 边打边选：一组卡最多想几秒，过了由电脑代选
const TAU = Math.PI * 2, r3 = (v) => Math.round(v * 1000) / 1000, u16 = (v) => Math.round(v > 0 ? (v < 65535 ? v : 65535) : 0);

// ---------- 快照：所有人都看得到的部分，每人 8 字节 ----------
export const X_BYTES = 8;
const FLAGS = [['frozen', 'frozenUntil'], ['ghost', 'ghostUntil'], ['haste', 'hasteUntil'], ['slow', 'slowUntil'], ['pounce', 'pounceUntil'], ['gloat', 'gloatUntil']];
export function packX(d, o, m) {
  const t = m.time;
  for (const p of m.players) {
    const X = p.xs; let f = (p.team === GHOUL ? 1 : 0) | (X.turnUntil > 0 ? 2 : 0); FLAGS.forEach(([, k], i) => { if (X[k] > t) f |= 4 << i; });
    d.setUint8(o, f); d.setUint8(o + 1, X.turnUntil > 0 ? Math.max(1, Math.min(255, Math.round((X.turnUntil - t) * 100))) : 0); d.setUint8(o + 2, Math.floor(((X.orbitA % TAU) / TAU) * 256) & 255); d.setUint8(o + 3, 0);
    d.setUint16(o + 4, p.hp > 0 ? Math.max(1, u16(p.hp * 20)) : 0); d.setUint16(o + 6, u16(X.hpMax)); o += X_BYTES;
  }
  return o;
}
export function readX(d, o) {
  const f = d.getUint8(o), q = { ghoul: !!(f & 1), turning: !!(f & 2), turn: d.getUint8(o + 1) / 100, orbit: (d.getUint8(o + 2) / 256) * TAU, hp: d.getUint16(o + 4) / 20, hpMax: d.getUint16(o + 6) || 1 }; FLAGS.forEach(([n], i) => { q[n] = !!(f & (4 << i)); }); return q;
}

// ---------- 快照：本人预测要用的完整状态 ----------
const NUM = ['slow', 'pounceCool', 'pdx', 'pdz', 'haste', 'hasteRate'], REL = ['turnUntil', 'rushUntil', 'slowUntil', 'auraUntil', 'frozenUntil', 'swingAt', 'pounceUntil', 'gloatUntil', 'stagUntil', 'hasteUntil', 'ghostUntil', 'lungeUntil', 'ultAt'];
const NEVER = -1e6;                       // 规则里用 0 表示“没有”，换算成相对时间后要还原成 0
export const X_OWN = (NUM.length + REL.length) * 4 + 2;
export function packXOwn(d, o, m, p) {
  const X = p.xs; for (const k of NUM) { d.setFloat32(o, X[k]); o += 4; } for (const k of REL) { d.setFloat32(o, X[k] > 0 ? X[k] - m.time : NEVER); o += 4; }
  d.setUint8(o, (X.aimHeld ? 1 : 0) | (X.ultHeld ? 2 : 0)); d.setInt8(o + 1, X.lock); return o + 2;
}
export function readXOwn(d, o) {
  const w = { rel: {} }; for (const k of NUM) { w[k] = d.getFloat32(o); o += 4; } for (const k of REL) { w.rel[k] = d.getFloat32(o); o += 4; }
  const f = d.getUint8(o); w.aimHeld = !!(f & 1); w.ultHeld = !!(f & 2); w.lock = d.getInt8(o + 1); return w;
}

// ---------- 变化不频繁的部分（JSON） ----------
/** 每个人的心、能力、抓人数；all 时带上场上的炮台（平时靠事件） */
export function slowX(m, all) {
  const x = m.x, t = m.time, o = { f: x.final ? [x.final.p, r3(t - x.final.at)] : 0, h: x.humansStart, u: x.ultist ? x.ultist.id : -1, p: m.players.map((p) => { const X = p.xs; return [X.hearts, X.maxHearts, X.deaths, X.infected > 0 ? r3(t - X.infected) : -1, X.caught || 0, X.koAt ?? -1, X.perks]; }) };
  if (all) o.t = x.turrets.map((q) => [q.id, q.owner, r3(q.x), r3(q.y), r3(q.z), r3(q.yaw), r3(q.until - t)]); return o;
}
export const slowSig = (m) => JSON.stringify([m.x.final?.p, m.x.ultist?.id, m.players.map((p) => [p.xs.hearts, p.xs.maxHearts, p.xs.deaths, p.xs.infected > 0, p.xs.caught, p.xs.perks])]);
/** 只发给本人：待选的卡、大招。left 为多少秒后由电脑代选 */
export const ownX = (p, left) => ({ t: 'own', o: p.xs.offer, n: p.xs.pending, u: p.xs.ultOffer, k: p.xs.ult, l: p.xs.ultLv, w: r3(left) });

const levels = (perks) => { const b = BRANCHES.map(() => 0); for (const id in perks) if (!PERK[id].ult) b[branchOf(id)] += perks[id]; return b; };

/** 浏览器里的规则：动作和数值照旧，结果都等服务器 */
export class NetXmas extends Xmas {
  constructor(m) { super(m); this.mine = { offer: null, ult: null, until: 0 }; }
  _grantUlt() {}
  tick() {}
  damage() { return false; }
  castUlt() { return false; }              // 大招等服务器放出来，按键照样会发过去
  offerFor(id) { return id === 0 ? this.mine.offer : null; }
  ultOfferFor(id) { return id === 0 ? this.mine.ult : null; }
  /** 发出选择，先把卡收起来；服务器会再告诉一次还有没有 */
  choose(id, i) { const c = id === 0 && this.mine.offer?.[i]; if (!c) return false; this.m.net.tell({ t: 'pick', c }); this.mine.offer = null; return true; }
  chooseUlt(id, i) { const u = id === 0 && this.mine.ult?.[i]; if (!u) return false; this.m.net.tell({ t: 'pick', u }); this.mine.ult = null; return true; }

  // ---------- 收状态 ----------
  own(d) { const M = this.mine, X = this.m.players[0].xs; M.offer = d.o; M.ult = d.u; M.until = this.m.time + d.w; X.pending = d.n; X.ult = d.k; X.ultLv = d.l; }
  /** 本人：从快照恢复（now 为对应的本机时间） */
  restore(p, w, u, now) { const X = p.xs; if (u.ghoul) this._become(p); X.hpMax = u.hpMax; for (const k of NUM) X[k] = w[k]; for (const k of REL) X[k] = w.rel[k] <= NEVER / 2 ? 0 : Math.max(1e-6, now + w.rel[k]); X.aimHeld = w.aimHeld; X.ultHeld = w.ultHeld; X.lock = w.lock < 0 ? -1 : this.m.map(w.lock); }
  /** 别人：每帧按插值用的那份快照更新 */
  see(p, u) {
    const X = p.xs, T = this.m.time; if (u.ghoul) this._become(p); X.hpMax = u.hpMax; p.hp = u.hp; if (u.turning) X.turnUntil = T + u.turn;   // 快照可能比事件旧一点：变身和阵营只进不退
    for (const [n, k] of FLAGS) X[k] = u[n] ? T + 0.2 : 0;
  }
  spin(p, u, dt) { p.xs.orbitA = u.orbit + dt * 3.4 * (1 + 0.25 * (p.xs.perks.p_time || 0)); }
  slow(d) {
    const m = this.m, T = m.time, at = (i) => m.players[m.map(i)]; this.humansStart = d.h; this.ultist = d.u >= 0 ? at(d.u) : null; if (d.f && !this.final) this.final = { p: m.map(d.f[0]), at: T - d.f[1] };
    d.p.forEach(([h, mh, de, inf, ca, ko, perks], i) => { const X = at(i).xs; X.hearts = h; X.maxHearts = mh; X.deaths = de; X.infected = inf < 0 ? 0 : X.infected || Math.max(1e-3, T - inf); X.caught = ca; X.koAt = ko < 0 ? undefined : ko; this._perks(X, perks); });
    if (d.t) this.turrets = d.t.map(([id, owner, x, y, z, yaw, left]) => ({ id, owner: m.map(owner), x, y, z, yaw, until: T + left }));
  }
  _perks(X, perks) { X.perks = perks; X.blv = levels(perks); }
  _become(p) { if (p.team === GHOUL) return; const X = p.xs; p.team = p.side = GHOUL; p.tier = 0; p.slot = SLOT_SCYTHE; X.turnUntil = 0; X.hearts = 0; X.infected ||= this.m.time; this._perks(X, {}); if (p.id === 0) this.mine.offer = null; }

  /** 事件到时间时先更新状态；返回 false 表示界面和特效不用再处理 */
  event(e) {
    const m = this.m, T = m.time, P = m.players, X = e.p >= 0 ? P[e.p]?.xs : null;
    switch (e.type) {
      case 'slash': return e.p !== 0 || e.hits > 0;                                    // 本人挥空的已经演过；砍中的再补一刀金光和声音
      case 'hit': if (e.hearts !== undefined) P[e.victim].xs.hearts = e.hearts; break;
      case 'heart': X.hearts = e.left; break;
      case 'turnStart': if (P[e.p].team === HUMAN) X.turnUntil = Math.max(X.turnUntil, T + XMAS.turn); X.hearts = 0; if (e.p === 0) this.mine.offer = null; break;
      case 'infected': this._become(P[e.p]); X.turnUntil = 0; break;
      case 'final': this.final ||= { p: e.p, at: T }; break;
      case 'ko': { const V = P[e.victim].xs; V.deaths = e.d; if (V.ult) V.ultLv = e.u; break; }
      case 'perk': this._perks(X, { ...X.perks, [e.id]: e.lv }); break;
      case 'ultPick': X.ult = e.id; X.ultLv = 1; this.ultist = P[e.p]; break;
      case 'ult': e.back = e.back.map(m.map); break;
      case 'turret': e.until = T + e.left; if (!this.turrets.some((q) => q.id === e.id)) this.turrets.push({ id: e.id, owner: e.owner, x: e.x, y: e.y, z: e.z, yaw: P[e.owner].yaw, until: e.until }); break;
      case 'turretGone': this.turrets = this.turrets.filter((q) => q.id !== e.id); break;
      case 'turretShot': { const q = this.turrets.find((k) => k.id === e.id); if (q) q.yaw = Math.atan2(-e.dx, -e.dz); m.ghost(e, e.n, 1, e.vx, e.vy, e.vz); break; }
      case 'firework': e.at = T + e.fuse; break;
      case 'freeze': e.until = T + e.left; if (e.p !== 0) X.frozenUntil = Math.max(X.frozenUntil, e.until); break;
      default:
    }
    return true;
  }
}

// ---------- 榴弹：会弹跳，不能直接套抛物线，按同样的规则一步步算 ----------
export const isNade = (q) => q.slot === SLOT_NADE;
export const FUSE = armOf(SLOT_NADE).fuse;
