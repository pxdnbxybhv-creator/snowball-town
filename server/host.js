// 服务器上的对局：在单机规则之外，多记一段位置历史（命中按出手的人看到的画面判定），并给事件补上网络需要的字段。
import { Match } from '../js/sim/game.js';
import { shotRng } from '../js/net/proto.js';

const KEEP = 24;                          // 历史长度（模拟步），略长于 MAX_LAG

export class HostMatch extends Match {
  constructor(o) { super(o); this.hist = this.players.map((p) => Array.from({ length: KEEP }, () => ({ x: p.x, y: p.y, z: p.z }))); this.tick = 0; }

  step(dt) {
    super.step(dt); this.tick++; const i = this.tick % KEEP;
    for (const p of this.players) { const h = this.hist[p.id][i]; h.x = p.x; h.y = p.y; h.z = p.z; }
  }

  past(v, lag) { const n = Math.min(KEEP - 2, Math.round(lag * 60)); return n > 0 ? this.hist[v.id][(this.tick - n + KEEP * 2) % KEEP] : v; }

  _fire(p, w, charge) {
    const human = !p.bot && p.cmd.seq > 0, r = this.rng; if (human) this.rng = shotRng(p.id, p.cmd.seq);
    super._fire(p, w, charge); this.rng = r;
    const q = this.projectiles[this.projectiles.length - 1], e = this.events[this.events.length - 1]; e.id = q.id; e.vx = q.vx; e.vy = q.vy; e.vz = q.vz;
    if (human) { q.lag = p.cmd.lag || 0; e.q = p.cmd.seq; }
  }

  _spawn(p, first) {
    super._spawn(p, first); const e = this.events[this.events.length - 1]; e.x = p.x; e.y = p.y; e.z = p.z; e.yaw = p.yaw;
    if (this.hist) for (const h of this.hist[p.id]) { h.x = p.x; h.y = p.y; h.z = p.z; }   // 重生是瞬移，旧位置不能再被打中
  }

  _ko(v, a, slot, head) { const n = this.events.length; super._ko(v, a, slot, head); for (let i = n; i < this.events.length; i++) if (this.events[i].type === 'ko') this.events[i].wait = v.respawnAt - this.time; }
}
