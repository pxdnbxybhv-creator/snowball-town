// 仅供复核的联机信号。每个真人席位每局一份，重连或替补时重建，不参与判定、计分。
import { TICK } from '../js/config.js';
import { wrapAngle } from '../js/core/util.js';

const SNAPS = 8, TAPS = 10;

export class AimCheck {
  constructor() {
    this.snaps = []; this.taps = [];
    this.aimSent = this.triggerSent = false;
    this.tick = this.turnAt = -Infinity;
    this.press = null;
  }

  /** 模拟前，仅传新消费的操作。丢帧、跳号、换武器后重新找起点，不能把补帧当作按键。 */
  input(tick, p, q) {
    const valid = p.alive && !p.bot && !p.gone && (p.slot === 1 || p.slot === 2)
      && !(p.sg?.gun >= 0 || p.sg?.helm || p.parcel >= 0 || p.charging || p.reloading || p.upgrading)
      && !(q.slot >= 0 && q.slot !== p.slot) && q.seq > 0 && Number.isFinite(q.yaw);
    const next = valid && tick === this.tick + 1 && q.seq === this.seq + 1 && p.slot === this.slot;
    if (!next) {
      this.turnAt = -Infinity; this.press = null; this.taps.length = 0;
      if (!valid) { this.tick = -Infinity; return; }
    } else {
      // 高视角、触屏辅助、枪口视差都会影响瞄点。只观察水平大转向，不限制转速。
      if (Math.abs(wrapAngle(q.yaw - this.yaw)) >= 1.2) { this.turnAt = tick; this.turnYaw = q.yaw; }
      if (this.down && !q.fire && !this.triggerSent) this._release(tick);
    }
    this.edge = next && !this.down && q.fire;
    this.tick = tick; this.seq = q.seq; this.slot = p.slot; this.down = q.fire; this.yaw = q.yaw;
  }

  _release(tick) {
    const a = this.taps, shot = this.press; this.press = null;
    if (!shot || tick - shot.at > 2) { a.length = 0; return; }
    shot.width = tick - shot.at;
    const prev = a.at(-1), gap = prev && shot.at - prev.at;
    if (prev && (gap < 5 || gap > 22 || shot.width !== prev.width)) a.length = 0;
    else if (a.length >= 2 && gap !== prev.at - a.at(-2).at) a.splice(0, a.length - 1);
    if (a.length === TAPS) a.shift();
    a.push(shot);
  }

  _shoot(e) {
    const snap = !this.aimSent && this.tick - this.turnAt <= 2
      && Math.abs(wrapAngle(Math.atan2(-e.dx, -e.dz) - this.turnYaw)) < 0.12;
    if (!snap && (!this.edge || this.triggerSent)) return;
    const shot = { at: this.tick, id: e.id, slot: e.slot, x: e.x, z: e.z, target: -1 };
    // 只认按下那一步实际发出的主弹；武器自带的长按连射不增加点按次数。
    if (this.edge && !this.triggerSent) this.press = shot;
    if (snap) {
      this.turnAt = -Infinity;
      if (this.snaps.length === SNAPS) this.snaps.shift();
      this.snaps.push(shot);
    }
  }

  /** 模拟后，传入递增后的步数和原始事件（坐标取整前）。每种信号至多一次。 */
  events(tick, pid, list) {
    if (this.aimSent && this.triggerSent) return null;
    let impact = null, resolved = false;
    for (const e of list) {
      if (e.type === 'shoot' && e.p === pid && this.tick + 1 === tick && this.down && e.q === this.seq
        && e.slot === this.slot && !e.more?.length) this._shoot(e);
      // 模拟器同步发出碰撞和伤害，中间可能夹着破盾等事件。排除溅射、炮台和未造成伤害的碰撞。
      if (e.type === 'impact') {
        impact = e.owner === pid && e.mat === 'player' ? e : null;
        if (e.owner === pid && this.snaps.length === SNAPS && this.snaps.some(s => s.id === e.id)) resolved = true;
      }
      if (!impact || !(e.dmg > 0) || e.x !== impact.x || e.y !== impact.y || e.z !== impact.z) continue;
      const direct = impact.mob >= 0
        ? e.type === 'mobHit' && e.by === pid && e.src === 'arm' && e.id === impact.mob
        : e.type === 'hit' && e.attacker === pid && e.slot === impact.slot && e.victim === impact.target;
      if (!direct) continue;
      const match = s => s.id === impact.id && s.slot === impact.slot;
      const shot = this.press && match(this.press) ? this.press : this.snaps.find(match) || this.taps.find(match);
      if (shot && shot.target < 0 && (tick - shot.at) * TICK <= 2) {
        shot.target = impact.mob >= 0 ? impact.mob : impact.target;
        shot.far = Math.hypot(e.x - shot.x, e.z - shot.z) >= 8;
      }
      impact = null;
    }

    if (!this.aimSent && resolved && (tick - this.snaps[0].at) * TICK <= 20) {
      const hits = this.snaps.filter(s => s.far);
      if (hits.length >= 7 && new Set(hits.map(s => s.target)).size >= 3) {
        this.aimSent = true;
        return { kind: 'snap-aim', samples: SNAPS, hits: hits.length };
      }
    }
    if (!this.triggerSent && this.taps.length === TAPS) {
      this.triggerSent = true;
      return { kind: 'rapid-trigger', samples: TAPS, hits: this.taps.filter(s => s.target >= 0).length };
    }
    return null;
  }
}
