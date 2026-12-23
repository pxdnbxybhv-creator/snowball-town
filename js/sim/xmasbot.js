// 圣诞特供：捣蛋鬼的 AI。复用 bots.js 的 Brain（寻路、限速转身、脱困），只替换决策与出手。
// 捣蛋鬼靠“嗅觉”大致知道人类在哪（每隔一段时间更新一次带误差的位置），看得见时直接扑上去。
import { PLAYER, XMAS } from '../config.js';
import { wrapAngle } from '../core/util.js';

const EYE = PLAYER.eye;

/** 由 Brain.update 在 p.team === 1 时调用，写 p.cmd */
export function ghoulBrain(b, dt, t) {
  const p = b.p, m = b.m, c = p.cmd, sk = b.sk, rng = b.rng, X = p.xs;
  c.slot = -1; c.jump = c.reload = c.collect = c.upgrade = false; c.aim = false;
  if (!b.g) b.g = { tgt: -1, t: 0, x: 0, y: 0, z: 0, path: 0, swingT: 0, pT: t + 1 + rng() * 2 };
  const G = b.g;
  // 选目标：近、没被别的捣蛋鬼围住、不在无敌中；最后一战时全体压上
  if (t >= G.t) {
    G.t = t + sk.think * 0.55 + rng() * 0.25;
    let best = -1, bs = 1e9;
    for (const o of m.players) {
      if (!o.alive || !m.isEnemy(p, o) || m.x.turning(o)) continue;
      let crowd = 0; for (const q of m.players) if (q !== p && q.team === p.team && q.alive && q.cmd.tgt === o.id) crowd++;
      const d = Math.hypot(o.x - p.x, o.z - p.z), v = d + crowd * 6 + (t < o.protectUntil ? 10 : 0) + (o.id === G.tgt ? -4 : 0) - (o.bot ? 0 : sk.crowd < 2 ? -6 : 0);
      if (v < bs) { bs = v; best = o.id; }
    }
    G.tgt = best; c.tgt = best;
    if (best >= 0) { const o = m.players[best], err = Math.min(6, Math.hypot(o.x - p.x, o.z - p.z) * 0.08) * (1 - Math.min(1, sk.aim / 10)); G.x = o.x + (rng() - 0.5) * 2 * err; G.y = o.y; G.z = o.z + (rng() - 0.5) * 2 * err; }
  }
  const o = G.tgt >= 0 ? m.players[G.tgt] : null;
  let mx = 0, mz = 0, yaw = b.yaw, d = 99, see = false;
  if (o && o.alive) {
    d = Math.hypot(o.x - p.x, o.z - p.z);
    see = d < sk.sight && b.w.clear(p.x, p.y + EYE, p.z, o.x, o.y + 1, o.z);
    const straight = see && d < 14 && Math.abs(o.y - p.y) < 1.2 && b.nav.walkable(p.x, p.y, p.z, o.x, o.y, o.z);
    if (straight) {
      const lead = Math.min(0.5, d / 12) * sk.lead, tx = o.x + o.vx * lead, tz = o.z + o.vz * lead, dx = tx - p.x, dz = tz - p.z, l = Math.hypot(dx, dz) || 1;
      mx = dx / l; mz = dz / l; b.path = null; G.path = 0;
      // 靠近后左右晃一下，别直线送
      if (d > 3 && d < 9 && sk.strafe > 0.3) { const q = Math.sin(t * 3.3 + p.id * 1.7) * 0.45 * sk.strafe; const ox = mx; mx += -mz * q; mz += ox * q; }
      yaw = Math.atan2(-dx, -dz);
    } else {
      if (t >= G.path) { G.path = t + 0.7 + rng() * 0.4; const tx = see ? o.x : G.x, ty = see ? o.y : G.y, tz = see ? o.z : G.z; b.go(tx, ty, tz); }
      b.follow(t, 0.8); mx = b.mvx; mz = b.mvz;
      yaw = see ? Math.atan2(-(o.x - p.x), -(o.z - p.z)) : mx || mz ? Math.atan2(-mx, -mz) : b.yaw;
    }
    // 挥砍：进了攻击距离、大致对准
    const off = Math.abs(wrapAngle(Math.atan2(-(o.x - p.x), -(o.z - p.z)) - b.yaw));
    c.fire = see && d < 2.55 && off < 0.75 && t >= G.swingT && t >= o.protectUntil - 0.15;
    if (c.fire) G.swingT = t + 0.1 + (1 - Math.min(1, 6 / (sk.pace * 4))) * 0.3 * rng();
    // 飞扑：中距离、看得见、地面平整
    if (see && X.pounceCool <= 0 && d > 3.2 && d < XMAS.pounce.dist + 1.2 && off < 0.25 + sk.err && t >= G.pT && t >= o.protectUntil - 0.2 && Math.abs(o.y - p.y) < 0.8 && b.nav.walkable(p.x, p.y, p.z, o.x, o.y, o.z)) {
      G.pT = t + 0.6 + rng() * (1.6 * sk.pace);
      if (rng() < 0.35 + 0.6 * Math.min(1, sk.aim / 6)) c.aim = true;
    }
  } else {
    // 没目标：去地图中央附近转转
    if (t >= G.path) { G.path = t + 3; const n = b.nav.nodes[rng.int(b.nav.nodes.length)]; b.go(b.nav.x[n], b.nav.y[n], b.nav.z[n]); }
    b.follow(t, 2); mx = b.mvx; mz = b.mvz; yaw = mx || mz ? Math.atan2(-mx, -mz) : b.yaw; c.fire = false;
  }
  // 转身（带误差），世界方向 → 相对视角
  if (t > b.errT) { b.errT = t + 0.3 + rng() * 0.3; b.tx = (rng() - 0.5) * sk.err * 1.6; }
  b.view(dt, yaw + b.tx * 0.5, 0, sk.aim);
  const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  b.unstick(t, mx, mz); if (b.stuck > 1 && b.freeT > t) { mx = b.fx; mz = b.fz; }
  const S = Math.sin(b.yaw), K = Math.cos(b.yaw); c.mx = mx * K - mz * S; c.mz = -mx * S - mz * K;
  if (b.press) { b.press = false; if (p.grounded) c.jump = true; }
  c.yaw = b.yaw; c.pitch = b.pitch;
  c.ax = p.x - S * 10; c.ay = p.y + EYE; c.az = p.z - K * 10;
}
