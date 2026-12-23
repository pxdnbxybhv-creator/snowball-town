// AI。【临时占位，由“玩法”负责人重写】
import { WEAPONS } from '../config.js';
import { mulberry } from '../core/util.js';

export class Bots {
  constructor(match, difficulty = 'normal', seed = 7) {
    this.match = match; this.rng = mulberry(seed); this.mem = new Map();
    for (const p of match.players) if (p.bot) this.mem.set(p.id, { t: 0, yaw: p.yaw, target: null, collect: 0 });
  }
  /** 每个模拟步在 match.step() 之前调用，写 player.cmd */
  update(dt) {
    const m = this.match;
    for (const [id, b] of this.mem) {
      const p = m.players[id], c = p.cmd; if (!p.alive) continue;
      b.t -= dt;
      if (b.t <= 0) {
        b.t = 0.6 + this.rng() * 1.2; b.collect = p.snow < 60 && this.rng() < 0.5 ? 1 : 0; b.yaw += (this.rng() - 0.5) * 2.4;
        if (Math.hypot(p.x, p.z) > 45) b.yaw = Math.atan2(p.x, p.z);
        b.target = null; let bd = 40;
        for (const o of m.players) if (o.alive && m.isEnemy(p, o)) { const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd && m.world.clear(p.x, p.y + 1.2, p.z, o.x, o.y + 1, o.z)) { bd = d; b.target = o; } }
      }
      c.mx = 0; c.mz = 1; c.jump = false; c.collect = b.collect && !b.target; c.upgrade = m.canUpgrade(p) && !b.target; c.fire = false;
      if (b.target && b.target.alive) {
        const o = b.target; c.yaw = Math.atan2(p.x - o.x, p.z - o.z); c.ax = o.x; c.ay = o.y + 1; c.az = o.z; c.mx = Math.sin(m.time * 1.7 + id); c.mz = 0.2;
        c.fire = p.slot === 0 ? !(p.charging && p.charge > 0.5) : (m.time * 0.7 + id) % 1 < 0.6;
      } else { c.yaw = b.yaw; c.ax = p.x - Math.sin(b.yaw) * 20; c.ay = p.y + 1; c.az = p.z - Math.cos(b.yaw) * 20; }
    }
  }
}
