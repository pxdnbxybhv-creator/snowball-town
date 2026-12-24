// 抢礼物的规则：大礼包的刷新、搬运、掉落、送达。由 game.js 在 this.grab 不为空时调用，其他模式完全不经过这里。
// 数值在 config.js 的 GRAB，基地与刷新点在 layout.js 的 LAYOUT.grab，说明见 docs/GRAB.md。
import { GRAB, SNOW, armOf } from '../config.js';

export class Grab {
  /** @param {any} match */
  constructor(match) {
    const G = match.layout.grab; this.m = match;
    this.bases = G.bases;                 // [{x,z,r}]，下标即队伍
    this.mid = G.mid; this.sides = G.sides;   // 中线上的单个点（到两边一样远）；左右镜像、一次刷一对的点（只写东侧）
    /** 场上的礼包：{id,x,y,z, by 扛着的玩家或 -1, home 还在刷新点没人动过, at 落地时刻, freeAt 之前谁也不能捡, lock 刚放下它的玩家（走开后才能再捡）} */
    this.parcels = [];
    this._id = 0; this.turn = 0; this.nextAt = 0; this.last = '';
  }

  /** 场上的礼包，按 id 查 */
  get(id) { return this.parcels.find((q) => q.id === id) || null; }
  base(team) { return this.bases[team]; }
  baseY(team) { const b = this.bases[team], w = this.m.world; return w.floorAt(b.x, b.z, 0.3, w.heightAt(b.x, b.z) + 0.6); }

  // ---------- 由 game.js 调用 ----------
  tick() {
    const m = this.m, t = m.time, list = this.parcels; if (m.state !== 'playing') return;
    if (t >= this.nextAt && list.length < GRAB.max) this._drop();
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i];
      if (q.by >= 0) {
        const p = m.players[q.by], b = this.bases[p.team]; q.x = p.x; q.y = p.y; q.z = p.z;
        if (Math.hypot(p.x - b.x, p.z - b.z) < b.r && Math.abs(p.y - this.baseY(p.team)) < 1.4) { this._deliver(p, q, i); if (m.state !== 'playing') return; }
        continue;
      }
      if (!q.home && t - q.at > GRAB.idle) { list.splice(i, 1); this.nextAt = Math.max(this.nextAt, t + 1); m.emit('parcelGone', { id: q.id, x: q.x, y: q.y, z: q.z }); continue; }
      if (q.lock >= 0) { const o = m.players[q.lock]; if (!o.alive || Math.hypot(o.x - q.x, o.z - q.z) > GRAB.radius + 0.5) q.lock = -1; }
      if (t < q.freeAt) continue;
      let who = null, bd = GRAB.radius;   // 离得最近的人拿到，和玩家编号无关
      for (const p of m.players) {
        if (!p.alive || p.parcel >= 0 || p.id === q.lock || p.upgrading > 0 || Math.abs(p.y - q.y) > 1.3) continue;
        const d = Math.hypot(p.x - q.x, p.z - q.z); if (d < bd) { bd = d; who = p; }
      }
      if (who) this._take(who, q);
    }
  }

  /** 移动倍率：扛着的时候一律按 GRAB.carry，不再叠加武器自身的减速 */
  speedMul(p) { return p.parcel >= 0 ? GRAB.carry / armOf(p.slot).move : 1; }

  /** 扛着的人只能走、跳和放下；返回 true 表示这一步不再处理武器、收雪和升级 */
  act(p, c) {
    if (p.parcel < 0) { if (p.grabHold && c.fire) return true; p.grabHold = false; return false; }
    p.upHeld = c.upgrade; p.colHeld = c.collect;
    if (!c.fire) p.grabHold = false;      // 捡起时正按着开火，要先松开，免得刚拿到就扔掉
    else if (!p.grabHold) this.drop(p, 'put');
    return true;
  }

  /** 挨打：短时间内累计掉的体温（护盾挡下的不算）到 GRAB.drop 就脱手 */
  hurt(v, a, dmg) {
    if (v.parcel < 0) return; const t = this.m.time;
    v.grabDmg = (t - v.grabAt > GRAB.forget ? 0 : v.grabDmg) + dmg; v.grabAt = t;
    if (v.hp > 0 && v.grabDmg >= GRAB.drop) this.drop(v, 'hit', a);
  }
  ko(v, a) { if (v.parcel >= 0) this.drop(v, 'ko', a); }

  /** 礼包落在脚边。why：put 自己放下 / hit 被打掉 / ko 倒下 */
  drop(p, why, by = null) {
    const m = this.m, q = this.get(p.parcel); p.parcel = -1; p.grabDmg = 0; p.grabHold = !!p.cmd.fire; if (!q) return;
    q.by = -1; q.home = false; q.at = m.time; q.x = p.x; q.z = p.z; q.y = m.world.floorAt(p.x, p.z, 0.3, p.y + 0.3);
    q.freeAt = m.time + GRAB.lock; q.lock = p.id;
    if (by && by !== p) by.stats.strips++;
    m.emit('parcelDrop', { p: p.id, id: q.id, why, by: by && by !== p ? by.id : -1, x: q.x, y: q.y, z: q.z });
  }

  /** 个人贡献：结算排名和 MVP 用 */
  points(p) { return p.stats.gifts * 3 + p.stats.strips + p.stats.ko; }

  // ---------- 内部 ----------
  _take(p, q) {
    const m = this.m; m._stopCollect(p); p.charging = false; p.charge = 0; p.reloading = 0; p.protectUntil = 0;
    q.by = p.id; q.home = false; q.lock = -1; p.parcel = q.id; p.grabDmg = 0; p.grabAt = -99; p.grabHold = !!p.cmd.fire;
    m.emit('parcelTake', { p: p.id, id: q.id, x: q.x, y: q.y, z: q.z });
  }

  _deliver(p, q, i) {
    const m = this.m; this.parcels.splice(i, 1); p.parcel = -1; p.grabDmg = 0; p.stats.gifts++; m.teamScore[p.team]++;
    p.snow = Math.min(SNOW.max, p.snow + GRAB.snow); this.nextAt = Math.max(this.nextAt, m.time + GRAB.gap);
    m.emit('deliver', { p: p.id, id: q.id, team: p.team, score: m.teamScore[p.team], x: p.x, y: p.y, z: p.z });
    m._checkLead(); m._checkWin();
  }

  /** 刷新：平时在中线上放一个；每 GRAB.pairEvery 次在两侧各放一个，位置左右镜像，两队机会相同 */
  _drop() {
    const m = this.m, room = GRAB.max - this.parcels.length, pair = this.sides.length > 0 && this.turn % GRAB.pairEvery === GRAB.pairEvery - 1;
    if (pair && room < 2) return;         // 等场上空出两个位置再刷一对
    const ok = (x, z) => !this.parcels.some((q) => Math.hypot(q.x - x, q.z - z) < 6), key = (s) => s.x + ',' + s.z;
    let L = (pair ? this.sides : this.mid).filter((s) => ok(s.x, s.z) && (!pair || ok(-s.x, s.z))); if (!L.length) return;
    const F = L.filter((s) => key(s) !== this.last); if (F.length) L = F;
    const s = m.rng.pick(L); this.last = key(s); this.turn++; this.nextAt = m.time + GRAB.gap;
    this._put(s.x, s.z); if (pair) this._put(-s.x, s.z);
  }
  _put(x, z) {
    const w = this.m.world, q = { id: this._id++, x, y: w.floorAt(x, z, 0.3, w.heightAt(x, z) + 0.6), z, by: -1, home: true, at: this.m.time, freeAt: this.m.time, lock: -1 };
    this.parcels.push(q); this.m.emit('parcelSpawn', { id: q.id, x: q.x, y: q.y, z: q.z });
  }
}
