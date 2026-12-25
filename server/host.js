// 服务器上的对局：在单机规则之外，多记一段位置历史（命中按出手的人看到的画面判定），并给事件补上网络需要的字段。
import { SLOT_NADE } from '../js/config.js';
import { Match } from '../js/sim/game.js';
import { shotRng } from '../js/net/proto.js';
import { PICK } from '../js/net/xmas.js';

const KEEP = 24;                          // 历史长度（模拟步），略长于 MAX_LAG
const r3 = (v) => Math.round(v * 1000) / 1000;

export class HostMatch extends Match {
  constructor(o) { super(o); this.hist = this.players.map((p) => Array.from({ length: KEEP }, () => ({ x: p.x, y: p.y, z: p.z }))); this.tick = 0; }

  step(dt) {
    super.step(dt); this.tick++; const i = this.tick % KEEP;
    for (const p of this.players) { const h = this.hist[p.id][i]; h.x = p.x; h.y = p.y; h.z = p.z; }
    if (this.x) this._picks();
  }

  past(v, lag) { const n = Math.min(KEEP - 2, Math.round(lag * 60)); return n > 0 ? this.hist[v.id][(this.tick - n + KEEP * 2) % KEEP] : v; }

  /** 圣诞特供的事件：时间都换成“还剩几秒”，弹体和榴弹带上编号与速度 */
  emit(type, data) {
    if (this.x && this.hist) {
      const P = this.players;
      if (type === 'ko') { const v = P[data.victim]; data.wait = Math.max(0, v.respawnAt - this.time); data.d = v.xs.deaths; data.u = v.xs.ultLv; }
      else if (type === 'turnStart') { const a = P[data.by].xs; a.caught = (a.caught || 0) + 1; }
      else if (type === 'infected') P[data.p].xs.koAt = P[data.p].stats.ko;
      else if (type === 'turretShot') { const q = this.projectiles[this.projectiles.length - 1]; data.n = q.id; data.vx = q.vx; data.vy = q.vy; data.vz = q.vz; }
      else if (type === 'turret' || type === 'freeze') data.left = data.until - this.time;
      else if (type === 'firework') data.fuse = data.at - this.time;
      else if (type === 'bounce') { const q = this.projectiles.find((k) => k.id === data.id); if (q) { data.owner = q.owner; data.vx = q.vx; data.vy = q.vy; data.vz = q.vz; } }
    }
    if (this.siege && this.hist && type === 'bounce') { const q = this.projectiles.find((k) => k.id === data.id); if (q) { data.owner = q.owner; data.vx = q.vx; data.vy = q.vy; data.vz = q.vz; } }
    super.emit(type, data);
  }

  _fire(p, w, charge) {
    const human = !p.bot && p.cmd.seq > 0, r = this.rng, n = this.projectiles.length; if (human) this.rng = shotRng(p.id, p.cmd.seq);
    super._fire(p, w, charge); this.rng = r;
    const made = this.projectiles.slice(n), q = made[0], e = this.events[this.events.length - 1]; e.id = q.id; e.vx = q.vx; e.vy = q.vy; e.vz = q.vz;
    if (made.length > 1) e.more = made.slice(1).map((s) => [s.id, r3(s.vx), r3(s.vy), r3(s.vz)]);   // 圣诞特供的多重弹
    if (human) { for (const s of made) s.lag = p.cmd.lag || 0; e.q = p.cmd.seq; }
  }

  _explode(q, ...a) { const n = this.events.length, hits = super._explode(q, ...a); if (q.slot === SLOT_NADE) this.events[n].n = q.id; return hits; }

  _spawn(p, first) { super._spawn(p, first); this._moved(p); }
  /** 重生是瞬移：发出去的位置要对，旧位置不能再被打中 */
  _moved(p) {
    const e = this.events.findLast((k) => k.type === 'spawn' && k.p === p.id); if (e) { e.x = p.x; e.y = p.y; e.z = p.z; e.yaw = p.yaw; }
    if (this.hist) for (const h of this.hist[p.id]) { h.x = p.x; h.y = p.y; h.z = p.z; }
  }

  _ko(v, a, slot, head) { const n = this.events.length; super._ko(v, a, slot, head); for (let i = n; i < this.events.length; i++) if (this.events[i].type === 'ko') this.events[i].wait = v.respawnAt - this.time; }

  // ---------- 圣诞特供：真人边打边选 ----------
  /** 新的一组卡从出现时开始计时，到时间没选就代选 */
  _picks() {
    if (this.state === 'over') return;
    for (const p of this.players) {
      const X = p.xs, o = p.bot ? null : X.ultOffer || X.offer; if (o !== X.asked) { X.asked = o; X.askedAt = this.time; } if (!o || this.time - X.askedAt < PICK) continue;
      if (X.ultOffer) this.x.chooseUlt(p.id, 0, false); else this.x.autoPick(p);
    }
  }
  pickLeft(p) { const X = p.xs; return X.asked ? Math.max(0, PICK - (this.time - X.askedAt)) : PICK; }
  pick(id, d) {
    const p = this.players[id], X = p.xs; if (!this.x || p.bot || this.state === 'over') return false;
    if (typeof d.c === 'string') { const i = X.offer ? X.offer.indexOf(d.c) : -1; return i >= 0 && this.x.choose(id, i); }
    if (typeof d.u === 'string') { const i = X.ultOffer ? X.ultOffer.indexOf(d.u) : -1; return i >= 0 && this.x.chooseUlt(id, i, false); }
    return false;
  }
}
