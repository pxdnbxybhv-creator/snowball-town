// 无尽抵御：捣蛋鬼的行走、攻击、受伤和身上的状态。由 siege.js 驱动；数值在 js/data/siege.js 的 MOBS、MOB、MIX。
// 捣蛋鬼不是玩家，不占玩家座位；字段名和玩家保持一致，方便画面直接套用角色模型。
import { PLAYER } from '../config.js';
import { clamp, wrapAngle } from '../core/util.js';
import { MOBS, MOB, MIX, TOWER, SIEGE, KIND } from '../data/siege.js';
import { Flow, RING, side } from './siegeflow.js';

/** 动作：给画面看的。0 走路 1 抬手 2 挥下 3 投掷 4 攀墙 5 飞行 6 晕住 7 敲鼓 */
export const ACT = { walk: 0, wind: 1, hit: 2, toss: 3, climb: 4, fly: 5, stun: 6, drum: 7 };

export class Mobs {
  constructor(siege) { this.s = siege; this.m = siege.m; this.list = []; this.nid = 0; this.flow = null; this.auraT = 0; }

  get(id) { return this.list.find((q) => q.id === id) || null; }
  /** 联机判定：lag 秒之前的位置；单机永远是现在 */
  past(q, lag) { if (!lag || !q.hist) return q; const k = Math.min(q.hist.length - 1, Math.round(lag * 60)); return q.hist[(q.hi - k + q.hist.length * 2) % q.hist.length] || q; }

  // ---------- 出场 ----------
  spawn(c, sideId, at = null) {
    const S = this.s, m = this.m, T = MOBS[c], w = S.wave, rng = m.rng; this.flow ||= Flow.for(m.world);
    const hpK = 1 + MOB.hpUp * (w - 1) + MOB.hpLate * Math.max(0, w - MOB.late) ** 2, boss = !!T.boss, k = Math.max(0, w / 5 - 1);
    const hp = T.hp * (boss ? (1 + MOB.bossUp * k + 0.05 * Math.max(0, k - 3) ** 2) * (1 + SIEGE.bossCrowd * (S.crew - 1)) : hpK * S.tough) * S.level.hp;
    const L = this.flow.spawns[sideId].filter((q) => T.id !== 'giant' || q.wide), pt = at || (L.length ? rng.pick(L) : { x: 0, y: 0, z: -40, node: -1 }), z = T.size;
    const q = {
      id: this.nid = (this.nid % 250) + 1, kind: c, T, name: T.name, team: 1, skin: (rng() * 8) | 0, alive: true,
      x: pt.x, y: pt.y, z: pt.z, px: pt.x, py: pt.y, pz: pt.z, vx: 0, vy: 0, vz: 0, grounded: true, landed: 0, yaw: Math.atan2(pt.x, pt.z), pitch: 0,
      hp, hpMax: hp, dmg: T.dmg * (1 + MOB.dmgUp * (w - 1)) * (boss ? 1 : 1 + (S.tough - 1) * 0.5) * S.level.dmg, r: MOB.radius * z, hh: MOB.height * z, headY: MOB.head * z,
      node: pt.node ?? -1, lane: T.id === 'giant' ? this.flow.wide : this.flow.lanes[(rng() * this.flow.lanes.length) | 0], side: sideId, off: rng.range(-0.75, 0.75), stand: 1.75 + rng() * 0.75,
      state: T.air ? 'fly' : 'go', t: 0, cool: rng.range(0.2, 0.9), act: T.air ? ACT.fly : 0, actAt: -9, next: 0, stuck: 0, sx: pt.x, sz: pt.z, st: 0, ghost: 0,
      chill: 0, frozen: 0, burn: 0, burnBy: -1, burnK: 1, sticky: 0, slow: 1, slowT: 0, stun: 0, toss: 0, whirl: 0, buff: 0, rage: 1, hurtAt: -9, mixAt: -9, stag: 0, by: new Map(), born: m.time, hist: null, hi: 0, stepAcc: 0,
    };
    while (this.list.some((o) => o.id === q.id)) q.id = this.nid = (this.nid % 250) + 1;
    if (T.air && !at) { q.y = 12 + rng() * 3; q.ang = Math.atan2(q.x, q.z); q.spin = rng() < 0.5 ? -1 : 1; q.t = rng.range(2.5, 4.5); if (T.id === 'ship') { q.r = 1.7; q.hh = 3.2; q.headY = 9; q.y = 13; q.next = 5; q.drop = 9; } if (T.id === 'balloon') { q.hh = 3.6; q.y = 11; } }
    q.py = q.y; if (m.hist) { q.hist = Array.from({ length: 24 }, () => ({ x: q.x, y: q.y, z: q.z })); }
    this.list.push(q); m.emit('mobSpawn', { id: q.id, kind: c, x: q.x, y: q.y, z: q.z }); return q;
  }

  // ---------- 每个模拟步 ----------
  tick(dt) {
    const m = this.m, t = m.time, L = this.list;
    if ((this.auraT -= dt) <= 0) { this.auraT = 0.4; for (const d of L) if (d.T.aura && d.frozen < t && d.stun < t) for (const q of L) if (q !== d && Math.hypot(q.x - d.x, q.z - d.z) < d.T.aura) q.buff = t + 0.7; }
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i]; q.px = q.x; q.py = q.y; q.pz = q.z; if (this.s.dturn && (q.state === 'climb' || q.state === 'top')) this.s.carry(q, this.s.dturn);   // 攀在墙上、站在塔上的跟着塔身一起转
      this._status(q, dt); if (!q.alive) { L.splice(L.indexOf(q), 1); continue; }
      if (q.toss > t) { q.act = ACT.stun; this.m.world.move(q, dt, PLAYER.radius, PLAYER.height, PLAYER.step, PLAYER.gravity); if (q.grounded && q.toss < t + 0.6) q.toss = 0; } else if (q.frozen > t || q.stun > t) { q.vx = q.vz = 0; q.act = q.frozen > t ? q.act : ACT.stun; if (!q.T.air && q.state !== 'climb') this._fall(q, dt); } else (q.T.air ? this._air : q.T.boss ? this._giant : this._walk).call(this, q, dt);
      if (!q.alive) { const k = L.indexOf(q); if (k >= 0) L.splice(k, 1); }
      if (q.hist) { q.hi = (q.hi + 1) % q.hist.length; const h = q.hist[q.hi]; h.x = q.x; h.y = q.y; h.z = q.z; }
    }
    this._apart();
  }

  _fall(q, dt) { if (q.T.boss) return; q.vx *= 0.8; q.vz *= 0.8; this.m.world.move(q, dt, PLAYER.radius, PLAYER.height, PLAYER.step, PLAYER.gravity); }

  /** 甩出去：向外 out、顺着塔转的方向 side、向上 up；落地后晕一会儿 */
  hurl(q, out, side, up, stun) { const t = this.m.time, d = Math.hypot(q.x, q.z) || 1, x = q.x / d, z = q.z / d; q.vx = x * out + z * side; q.vz = z * out - x * side; q.vy = up; q.grounded = false; q.node = -1; q.wind = 0; q.t = 0; q.toss = t + 0.9; q.stun = Math.max(q.stun, t + 0.3 + stun); }

  _status(q, dt) {
    const t = this.m.time;
    if (q.frozen <= t && q.chill > 0) q.chill = Math.max(0, q.chill - MIX.chillFade * dt);
    if (q.buff > t && q.hp < q.hpMax) q.hp = Math.min(q.hpMax, q.hp + MOB.drum.heal * dt);
    if (q.burn > t) {
      if ((q.burnT = (q.burnT || 0) + dt) >= 0.5) {
        q.burnT = 0; const wild = q.sticky > t; this.hurt(q, q.burnD * 0.5 * (wild ? MIX.burnK : 1), { by: q.burnBy, src: 'burn', x: q.x, y: q.y + q.hh * 0.6, z: q.z }); if (!q.alive) return;
        if (wild) for (const o of this.list) if (o !== q && o.alive && o.burn <= t && Math.hypot(o.x - q.x, o.z - q.z) < MIX.spread + o.r && Math.abs(o.y - q.y) < 2) { this.ignite(o, q.burnBy, q.burnD); if (!q.blazed) { q.blazed = true; this.m.emit('mix', { kind: 'blaze', x: q.x, y: q.y, z: q.z, r: MIX.spread }); } }
      }
    } else q.blazed = false;
  }

  /** 当前速度倍率：冷意、糖浆、陷阱的减速取最慢的一个，再乘鼓声和着急 */
  pace(q) {
    const t = this.m.time; let k = 1 - 0.4 * Math.min(1, q.chill / 100); if (q.slowT > t) k = Math.min(k, 1 - q.slow); if (q.T.boss) k = 0.5 + k * 0.5;
    return Math.max(MIX.slowMin, k) * (q.buff > t ? MOB.drum.speed : 1) * q.rage;
  }

  // ---------- 地面 ----------
  _walk(q, dt) {
    const S = this.s, m = this.m, t = m.time, T = q.T, W = m.world, half = S.half; q.act = q.act === ACT.hit && t - q.actAt < 0.3 ? ACT.hit : q.act === ACT.toss && t - q.actAt < 0.35 ? ACT.toss : 0; q.cool -= dt;
    if (q.state === 'climb') return this._climb(q, dt);
    if (q.state === 'top') return this._top(q, dt);
    const l = S.loc(q.x, q.z), ax = Math.abs(l.x), az = Math.abs(l.z), wall = Math.max(ax, az) - half, d = Math.hypot(q.x, q.z), front = () => S.out(ax > az ? 0 : l.x, ax > az ? l.z : 0); let gx = 0, gz = 0, go = true;
    // 塔下有人就近追打
    let prey = null, pd = MOB.chase; if (T.id !== 'drummer' && T.id !== 'bomber') for (const p of m.players) if (p.alive && p.y < TOWER.y - 0.6 && Math.abs(p.y - q.y) < 1.6) { const k = Math.hypot(p.x - q.x, p.z - q.z); if (k < pd) { pd = k; prey = p; } }
    if (prey && m.world.clear(q.x, q.y + 1, q.z, prey.x, prey.y + 1, prey.z)) {
      if (pd < 1.5) { go = false; this._face(q, prey.x, prey.z, dt); if (q.cool <= 0) { q.cool = T.every; q.act = ACT.hit; q.actAt = t; S.hurt(prey, T.stand ? 8 : q.dmg * 0.9, q); prey.vx += (prey.x - q.x) * 2.4; prey.vz += (prey.z - q.z) * 2.4; } } else { gx = prey.x; gz = prey.z; }
      q.node = -1;
    } else if (T.stand && d < T.stand + 1.5 && (T.aura ? d < T.stand : this._view(q))) {
      go = false; q.sx = q.x; q.sz = q.z; if (T.aura) { this._face(q, 0, 0, dt); q.act = ACT.drum; } else this._pitch(q, dt);
    } else if (wall < q.stand && Math.min(ax, az) < half + 0.9) {   // 正对着墙面；角落外面的先挪到墙前
      const f = front(); this._face(q, f.x, f.z, dt); go = false; q.sx = q.x; q.sz = q.z;
      if (T.id === 'climber') { if (wall < 0.75) { q.state = 'climb'; q.t = 0; q.vx = q.vz = 0; return; } go = true; gx = f.x; gz = f.z; }
      else if (T.id === 'bomber') { if (!q.t) { q.t = t + 0.55; m.emit('fuse', { id: q.id }); } q.act = ACT.wind; if (t >= q.t) { this.boom(q, true); return; } }
      else {
        if (wall < 1.5) { const o = S.out(ax > az ? l.x * 2 : l.x, ax > az ? l.z : l.z * 2); go = true; gx = o.x; gz = o.z; }   // 被同伴挤到墙根就退半步：站在栏杆边的人要看得见他
        if (q.cool <= 0) { q.cool = T.every; q.act = ACT.hit; q.actAt = t; S.damage(q.dmg, q.x, q.y + 1.2, q.z, q); }
      }
    } else if (d < RING + 0.8) {   // 广场上：直接走向塔墙上属于自己的那一小段
      const o = q.off * half * 0.4, g = ax > az ? S.out(Math.sign(l.x) * half, clamp(l.z, -half, half) * 0.6 + o) : S.out(clamp(l.x, -half, half) * 0.6 + o, Math.sign(l.z) * half); gx = g.x; gz = g.z; q.node = -1;
    } else { const p = this._route(q); gx = p.x; gz = p.z; }
    this._drive(q, dt, go, gx, gz);
  }

  _route(q) {
    const F = q.lane, n = this.flow.nav; if (q.node < 0) { q.node = n.nearest(q.x, q.y, q.z, 4); if (q.node < 0) return { x: 0, z: 0 }; }
    let a = q.node; const near = (k) => Math.hypot(n.x[k] - q.x, n.z[k] - q.z), r = q.T.boss ? 1.7 : 0.62; for (let i = 0; i < 4; i++) { const b = F.next[a]; if (b < 0 || (near(a) > r && near(b) > near(a))) break; a = q.node = b; }
    // 开阔处往前多看几格，走起来不会一顿一顿
    let c = a; for (let i = 0; i < (q.T.boss ? 5 : 3); i++) { const b = F.next[c]; if (b < 0 || (!q.T.boss && n.pen[b] > 0.05)) break; c = b; } return { x: n.x[c], z: n.z[c] };
  }

  _drive(q, dt, go, gx, gz) {
    const m = this.m, t = m.time, W = m.world, sp = q.T.speed * this.pace(q); let tx = 0, tz = 0;
    if (go) { const dx = gx - q.x, dz = gz - q.z, d = Math.hypot(dx, dz) || 1; tx = (dx / d) * sp; tz = (dz / d) * sp; this._face(q, gx, gz, dt); }
    const k = Math.min(1, 9 * dt); if (q.grounded) { q.vx += (tx - q.vx) * k; q.vz += (tz - q.vz) * k; }
    if (q.ghost > t) { q.x += q.vx * dt; q.z += q.vz * dt; q.y = W.floorAt(q.x, q.z, 0.25, q.y + 0.6); } else W.move(q, dt, PLAYER.radius, PLAYER.height, PLAYER.step, PLAYER.gravity);
    q.stepAcc += Math.hypot(q.vx, q.vz) * dt;
    if (!go) { q.st = 0; q.stuck = 0; return; }
    // 走不动：挡路的是路障或雪墙就砸，否则换条路；实在出不来就穿过去一小段
    if ((q.st += dt) >= 0.45) {
      const mv = Math.hypot(q.x - q.sx, q.z - q.sz); q.sx = q.x; q.sz = q.z; q.st = 0;
      if (mv > sp * 0.45 * 0.35) { q.stuck = 0; return; }
      const f = this._block(q, gx, gz); if (f) { this._face(q, f.x, f.z, dt); if (q.cool <= 0 || q.T.id === 'bomber') { if (q.T.id === 'bomber') { this.boom(q, false); return; } q.cool = q.T.every; q.act = ACT.hit; q.actAt = t; if (f.trap !== undefined) this.s.hitWall(f.trap, Math.max(12, q.dmg * 1.6)); else m._hitProp(f.prop, 30, -1); } return; }
      q.stuck++; if (q.stuck === 2) q.node = -1; if (q.stuck >= 4) { q.ghost = t + 0.9; q.stuck = 0; q.node = -1; }
    }
  }
  /** 身前挡着的路障或雪墙 */
  _block(q, gx, gz) { const d = Math.hypot(gx - q.x, gz - q.z) || 1, x = q.x + ((gx - q.x) / d) * 0.55, z = q.z + ((gz - q.z) / d) * 0.55; for (const c of this.m.world.near(x, z, 0.5)) if ((c.trap !== undefined || c.prop !== undefined) && this.m.world._overlap2(c, x, z, 0.5)) return c; return null; }

  _face(q, x, z, dt) { const w = Math.atan2(q.x - x, q.z - z); q.yaw += clamp(wrapAngle(w - q.yaw), -9 * dt, 9 * dt); }

  // ---------- 投手 ----------
  _view(q) { if (q.seenT > this.m.time) return q.seen; q.seenT = this.m.time + 0.4; const d = Math.hypot(q.x, q.z), r = this.s.edge(q.x, q.z); return (q.seen = this.m.world.clear(q.x, q.y + 1.35, q.z, (q.x / d) * (r + 0.4), TOWER.y - 0.8, (q.z / d) * (r + 0.4))); }
  _pitch(q, dt) {
    const m = this.m, t = m.time, S = this.s; const p = S.nearest(q.x, q.z, 20); this._face(q, p ? p.x : 0, p ? p.z : 0, dt); q.vx *= 0.8; q.vz *= 0.8;
    if (q.cool > 0) { if (q.cool < 0.45) q.act = ACT.wind; return; }
    q.cool = q.T.every * m.rng.range(0.85, 1.2); q.act = ACT.toss; q.actAt = t; const at = p && m.rng() < 0.62;
    const d = Math.hypot(q.x, q.z), o = S.edge(q.x, q.z), tx = at ? p.x + p.vx * 0.4 : (q.x / d) * o, ty = at ? p.y + 0.9 : TOWER.y * m.rng.range(0.4, 0.8), tz = at ? p.z + p.vz * 0.4 : (q.z / d) * o;
    S.toss(q, { x: q.x, y: q.y + 1.5, z: q.z }, tx + m.rng.range(-0.5, 0.5), ty + m.rng.range(-0.3, 0.3), tz + m.rng.range(-0.5, 0.5), 18, 12, { dmg: q.dmg, r: 0.16, splash: 0 });
  }

  // ---------- 攀墙 ----------
  _climb(q, dt) {
    const S = this.s, h = S.half, l = S.loc(q.x, q.z), x = Math.abs(l.x) > Math.abs(l.z); q.act = ACT.climb; q.vx = q.vz = q.vy = 0; q.grounded = true;
    const up = q.y + 1.35 * this.pace(q) * dt >= TOWER.y + 0.3, e = up ? h - 0.8 : h + 0.36, k = h - 0.4, a = S.out(x ? Math.sign(l.x) * e : clamp(l.x, -k, k), x ? clamp(l.z, -k, k) : Math.sign(l.z) * e), f = S.out(x ? 0 : l.x, x ? l.z : 0);
    q.x = a.x; q.z = a.z; this._face(q, f.x, f.z, dt); q.y += 1.35 * this.pace(q) * dt;
    if (up) { q.y = TOWER.y; q.state = 'top'; q.cool = 0.9; q.stun = this.m.time + 0.35; this.m.emit('climbed', { id: q.id, x: q.x, y: q.y, z: q.z }); }
  }
  _top(q, dt) {
    const S = this.s, m = this.m, t = m.time; if (q.y < TOWER.y - 0.7) { q.state = 'go'; q.node = -1; return; }
    let p = null, d = 99; for (const v of m.players) if (v.alive && v.y > TOWER.y - 0.5) { const k = Math.hypot(v.x - q.x, v.z - q.z); if (k < d) { d = k; p = v; } }
    if (p) { const near = d < 1.35; this._drive(q, dt, !near, p.x, p.z); this._face(q, p.x, p.z, dt); if (near && q.cool <= 0) { q.cool = q.T.every; q.act = ACT.hit; q.actAt = t; const k = q.T.id === 'climber' ? 1 : 0.8; p.vx += (p.x - q.x) * 2.5; p.vz += (p.z - q.z) * 2.5; S.hurt(p, q.dmg * k, q); } return; }
    const c = Math.hypot(q.x, q.z) > 1.4; this._drive(q, dt, c, 0, 0); if (!c && q.cool <= 0) { q.cool = q.T.every; q.act = ACT.hit; q.actAt = t; S.damage(q.dmg * 1.3, q.x, q.y + 0.6, q.z, q); }
  }

  // ---------- 天上 ----------
  _air(q, dt) {
    const S = this.s, m = this.m, t = m.time, T = q.T, sp = T.speed * this.pace(q); q.cool -= dt; q.act = q.act === ACT.toss && t - q.actAt < 0.35 ? ACT.toss : ACT.fly; q.grounded = false;
    let gx, gy, gz, k = 2.6; const d = Math.hypot(q.x, q.z);
    if (T.id === 'ship') {
      q.ang += (q.spin * sp * dt) / 17; gx = Math.sin(q.ang) * 17; gz = Math.cos(q.ang) * 17; gy = 11.5 + Math.sin(t * 0.7) * 0.6; k = 1.2;
      if (d < 24) { if ((q.next -= dt) <= 0) { q.next = T.every; S.salvo(q); q.act = ACT.toss; q.actAt = t; } if ((q.drop -= dt) <= 0) { q.drop = 13; this._cargo(q, 2); } }
    } else if (T.id === 'balloon') {
      if (q.state === 'leave') { gx = q.x * 3; gz = q.z * 3; gy = 20; if (d > 34) { q.alive = false; m.emit('mobGone', { id: q.id }); return; } } else { gx = 0; gz = 0; gy = Math.max(TOWER.y + 3.4, Math.min(11, TOWER.y + 2.2 + d * 0.4)); if (d < S.half * 0.55) { this._cargo(q, T.cargo, true); q.state = 'leave'; } } k = 1.1;
    } else if (q.state === 'dive') {
      const p = S.nearest(q.x, q.z, 40); gx = p ? p.x : 0; gz = p ? p.z : 0; gy = TOWER.y + 3.4; const e = Math.hypot(gx - q.x, gz - q.z);
      if (e < 6.5 && q.cool <= 0) { q.cool = T.every; q.act = ACT.toss; q.actAt = t; const at = p && m.rng() < 0.75; S.toss(q, { x: q.x, y: q.y + 0.2, z: q.z }, at ? p.x + p.vx * 0.3 : m.rng.range(-1, 1) * S.half, at ? p.y + 0.8 : TOWER.y, at ? p.z + p.vz * 0.3 : m.rng.range(-1, 1) * S.half, 17, 10, { dmg: q.dmg, r: 0.16, splash: 0 }); }
      if (e < 2.6 || (q.t -= dt) < 0) { q.state = 'fly'; q.t = m.rng.range(2.4, 4); q.ang = Math.atan2(q.vx || 1, q.vz || 1) + m.rng.range(-0.6, 0.6); }
    } else {
      if (d < 22) q.ang += (q.spin * sp * dt) / 14; gx = Math.sin(q.ang) * 14; gz = Math.cos(q.ang) * 14; gy = d > 20 ? 12.5 : 9.4 + Math.sin(t * 1.3 + q.id) * 0.8;
      if (d < 20 && (q.t -= dt) < 0) { q.state = 'dive'; q.t = 4; }
    }
    const dx = gx - q.x, dy = gy - q.y, dz = gz - q.z, l = Math.hypot(dx, dy, dz) || 1, v = Math.min(sp, l * 2), a = Math.min(1, k * dt);
    q.vx += ((dx / l) * v - q.vx) * a; q.vy += ((dy / l) * v - q.vy) * a; q.vz += ((dz / l) * v - q.vz) * a; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
    if (Math.hypot(q.vx, q.vz) > 0.3) q.yaw += clamp(wrapAngle(Math.atan2(-q.vx, -q.vz) - q.yaw), -4 * dt, 4 * dt);
  }
  /** 放下货物：落在平台上，或者落到地面 */
  _cargo(q, n, top = false) {
    const m = this.m, S = this.s, F = this.flow; for (let i = 0; i < n; i++) {
      if (top) { const a = (i / n) * 6.28 + q.id, e = this.spawn(KIND.imp, q.side, { x: Math.sin(a) * 0.9, y: TOWER.y, z: Math.cos(a) * 0.9, node: -1 }); e.state = 'top'; e.stun = m.time + 0.8; continue; }
      const d = Math.hypot(q.x, q.z) || 1, r = Math.max(d, S.half + 3), x = (q.x / d) * r + i * 0.9, z = (q.z / d) * r, a = F.nav.nearest(x, m.world.heightAt(x, z), z, 5); if (a < 0) continue;
      const e = this.spawn(q.T.boss ? KIND.runner : KIND.imp, side(x, z), { x: F.nav.x[a], y: F.nav.y[a], z: F.nav.z[a], node: a }); e.stun = m.time + 0.9;
    }
  }

  // ---------- 巨人 ----------
  _giant(q, dt) {
    const S = this.s, m = this.m, t = m.time, M = MOB.slam, wall = S.wall(q.x, q.z), d = Math.hypot(q.x, q.z); q.cool -= dt; let go = true, p;
    if (q.wind) {
      go = false; q.act = ACT.wind;
      if (q.stag >= q.hpMax * M.stag) { q.wind = 0; q.stun = t + M.stun; q.cool = 1.2; m.emit('stagger', { id: q.id, x: q.x, y: q.y + q.hh, z: q.z }); return; }
      if (t >= q.wind) { q.wind = 0; q.cool = q.T.every; q.act = ACT.hit; q.actAt = t; const o = S.inner(q.x, q.z); S.slam(q, o.x, o.z); }
    } else if (q.act === ACT.hit && t - q.actAt < 0.5) go = false;
    else if (wall < 2.3) { go = false; q.act = 0; if (q.cool <= 0) { q.wind = t + M.wind; q.stag = 0; m.emit('wind', { id: q.id, at: M.wind, ...S.inner(q.x, q.z) }); } }
    else { q.act = q.act === ACT.toss && t - q.actAt < 0.5 ? ACT.toss : 0; if (d < 32 && d > 12 && (q.next -= dt) <= 0) { q.next = MOB.toss.every; q.act = ACT.toss; q.actAt = t; const v = S.nearest(q.x, q.z, 40), a = m.rng.range(-0.8, 0.8); S.toss(q, { x: q.x, y: q.y + q.hh, z: q.z }, v ? v.x + a : a, TOWER.y + 0.4, v ? v.z - a : -a, 22, 13, { dmg: MOB.toss.dmg * S.level.dmg, r: 0.55, splash: MOB.toss.splash, hurt: MOB.toss.hurt }); } }
    let tx = 0, tz = 0; if (d < RING + 1.5) p = { x: 0, z: 0 }; else p = this._route(q);
    if (wall < 1.3 && !go) { tx = (q.x / (d || 1)) * 1.6; tz = (q.z / (d || 1)) * 1.6; }   // 塔角转过来时退开半步
    this._face(q, go ? p.x : 0, go ? p.z : 0, dt * 0.4); if (go) { const e = Math.hypot(p.x - q.x, p.z - q.z) || 1, sp = q.T.speed * this.pace(q); tx = ((p.x - q.x) / e) * sp; tz = ((p.z - q.z) / e) * sp; }
    const k = Math.min(1, 5 * dt); q.vx += (tx - q.vx) * k; q.vz += (tz - q.vz) * k; q.x += q.vx * dt; q.z += q.vz * dt; const y = m.world.heightAt(q.x, q.z); q.y += (y - q.y) * Math.min(1, 6 * dt); q.grounded = true;
    q.stepAcc += Math.hypot(q.vx, q.vz) * dt; if (q.stepAcc > 2.3) { q.stepAcc = 0; m.emit('stomp', { x: q.x, y: q.y, z: q.z }); }
    for (const pr of m.props) if (!pr.broken && Math.hypot(pr.x - q.x, pr.z - q.z) < 2) m._hitProp(pr.id, 999, -1);
    S.crush(q);
  }

  // ---------- 互相推开 ----------
  _apart() {
    const L = this.list; for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
      const a = L[i], b = L[j]; if (Math.abs(a.y - b.y) > 1.5 || a.T.air !== b.T.air || a.state === 'climb' || b.state === 'climb') continue; const r = (a.r + b.r) * 0.92; let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz); if (d >= r) continue;
      if (d < 1e-3) { dx = 0.01; dz = 0; d = 0.01; } const ka = a.T.boss ? 0 : b.T.boss ? 0.6 : 0.3, kb = b.T.boss ? 0 : a.T.boss ? 0.6 : 0.3, e = (r - d) / d; a.x -= dx * e * ka; a.z -= dz * e * ka; b.x += dx * e * kb; b.z += dz * e * kb;
    }
    // 塔下的人和捣蛋鬼不能重叠；塔上也一样
    for (const p of this.m.players) if (p.alive) for (const q of L) { if (q.T.air || q.T.boss || Math.abs(p.y - q.y) > 1.5) continue; const r = 0.72, dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz); if (d < r && d > 1e-3) { const e = (r - d) * 0.5 / d; q.x -= dx * e; q.z -= dz * e; } }
  }

  // ---------- 命中与受伤 ----------
  /** 弹体这一步会不会打中谁；返回 {q, t}（t 为 0–1）或 null。lag 按出手的人当时看到的位置判定 */
  sweep(x, y, z, dx, dy, dz, r, lag, skip) {
    let best = null, bt = 2; for (const q of this.list) { if (!q.alive || (skip && skip.includes(q.id))) continue; const h = this.past(q, lag), t = seg(x, y, z, dx, dy, dz, h.x, h.y, h.z, q.r + r, q.hh + r); if (t >= 0 && t < bt) { bt = t; best = q; } } return best ? { q: best, t: bt } : null;
  }

  /**
   * 造成伤害。o: { by 玩家编号或 -1, src: 'arm'|'gun'|'auto'|'trap'|'item'|'mix'|'burn', x,y,z, dx,dz 来向, head, blast }
   * 返回真正造成的伤害；挡下的部分不算
   */
  hurt(q, dmg, o) {
    const m = this.m, t = m.time; if (!q.alive || dmg <= 0) return 0; let k = 1, block = false;
    if (q.T.block && q.frozen <= t && q.stun <= t && !o.blast && o.dx !== undefined && o.src !== 'burn') { const f = -(-Math.sin(q.yaw) * o.dx - Math.cos(q.yaw) * o.dz); if (f > 0.3) { k = q.T.block; block = true; } }
    if (q.buff > t && !q.T.boss) k *= MOB.drum.guard; if (q.T.boss && q.stun > t) k *= 1.5;
    if (o.blast && q.frozen > t) { k *= MIX.shatter; if (t - q.mixAt > 0.5) { q.mixAt = t; m.emit('mix', { kind: 'shatter', x: q.x, y: q.y + 1, z: q.z, r: 1.6 }); } }
    const d = Math.min(q.hp, dmg * k); q.hp -= d; q.hurtAt = t; if (q.wind && o.head) q.stag += d;
    if (o.by >= 0) { const r = q.by.get(o.by) || { d: 0, t: 0 }; r.d += d; r.t = t; q.by.set(o.by, r); const p = m.players[o.by]; p.stats.dmg += d; if (o.head) p.stats.heads++; } this.s.tally(o.src, d);
    m.emit('mobHit', { id: q.id, by: o.by, dmg: Math.round(d), x: o.x, y: o.y, z: o.z, head: !!o.head, block, src: o.src });
    if (q.hp <= 0) this._down(q, o); return d;
  }

  _down(q, o) {
    const m = this.m, S = this.s; q.alive = false; q.hp = 0; m.emit('mobDown', { id: q.id, kind: q.kind, by: o.by, src: o.src, x: q.x, y: q.y, z: q.z }); S.reward(q, o);
    if (q.T.id === 'bomber') this.boom(q, false, o.by); if (q.T.id === 'balloon' && q.state !== 'leave') this._cargo(q, q.T.cargo);
  }

  /** 炸弹怪：贴着塔就炸塔；半路被打倒就炸到同伴 */
  boom(q, tower, by = -1) {
    const m = this.m, S = this.s, R = q.T.blast; if (q.boomed) return; q.boomed = true; q.alive = false; m.emit('boom', { x: q.x, y: q.y + 0.8, z: q.z, r: R, why: 'bomber' });
    if (tower) { S.damage(q.dmg, q.x, q.y + 0.8, q.z, q); m.emit('mobGone', { id: q.id }); } else {
      for (const o of [...this.list]) if (o !== q && o.alive) { const d = Math.hypot(o.x - q.x, o.y - q.y, o.z - q.z); if (d < R + o.r) this.hurt(o, 90 * (1 - (d / (R + o.r)) * 0.5), { by, src: 'mix', x: o.x, y: o.y + 0.8, z: o.z, blast: true }); }
      for (const t of S.traps) if (t.kind === 'wall' && Math.hypot(t.x - q.x, t.z - q.z) < R + 0.6) S.hitWall(t.id, 160);
      if (S.wall(q.x, q.z) < 1.6) S.damage(q.dmg * 0.4, q.x, q.y + 0.8, q.z, q); if (by < 0) m.emit('mobGone', { id: q.id });
    }
    for (const p of m.players) if (p.alive && Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) < R + 0.4) S.hurt(p, 32 * S.level.dmg, q);
  }

  // ---------- 状态与组合 ----------
  chill(q, n, by) {
    const t = this.m.time; if (!q.alive || q.frozen > t) return; q.chill = Math.min(100, q.chill + n * (q.T.boss ? 0.3 : 1)); if (q.burn > t && q.chill >= 40 && this._burst(q, by)) return;
    if (q.chill >= 100) { if (q.T.boss) { q.chill = 0; q.slow = 0.6; q.slowT = t + 1.6; } else { q.frozen = t + MIX.freeze; q.chill = MIX.thaw; q.wind = 0; } this.m.emit('frozen', { id: q.id, t: q.T.boss ? 0.4 : MIX.freeze }); }
  }
  freeze(q, time) { const t = this.m.time; if (q.T.boss) { q.slow = 0.7; q.slowT = t + time; return; } q.frozen = Math.max(q.frozen, t + time); q.chill = MIX.thaw; this.m.emit('frozen', { id: q.id, t: time }); }
  ignite(q, by, dps) {
    const t = this.m.time; if (!q.alive) return; if ((q.chill >= 40 || q.frozen > t) && this._burst(q, by)) return;
    if (q.burn <= t) { q.burnD = 0; this.m.emit('alight', { id: q.id }); } q.burn = t + MIX.burn; q.burnBy = by; q.burnD = Math.max(q.burnD || 0, dps);
  }
  /** 冰火炸裂：又冷又着火时炸开，两种状态都清掉 */
  _burst(q, by) {
    const m = this.m, t = m.time; if (t - (q.burstAt || -9) < 0.8) return false; q.burstAt = t; const ice = q.frozen > t; q.chill = 0; q.burn = 0; q.frozen = 0; const k = this.s.power(by), x = q.x, y = q.y + 0.9, z = q.z;
    m.emit('mix', { kind: 'burst', x, y, z, r: MIX.burstR }); for (const o of [...this.list]) if (o.alive) { const d = Math.hypot(o.x - x, o.y + 0.9 - y, o.z - z); if (d < MIX.burstR + o.r) this.hurt(o, MIX.burst * k * (o === q ? (ice ? 1.6 : 1.2) : 0.8), { by, src: 'mix', x: o.x, y: o.y + 0.9, z: o.z, blast: true }); } return true;
  }
  /** 电光：在附近的捣蛋鬼之间跳；变冷的更导电，跳得更远更多 */
  zap(q, dmg, n, by, src = 'mix') {
    const m = this.m, t = m.time, pts = [q.x, q.y + 0.9, q.z], seen = new Set([q]); let c = q, k = 1; if (q.chill >= 25 || q.frozen > t) n += 2; this.hurt(q, dmg, { by, src, x: q.x, y: q.y + 0.9, z: q.z }); if (q.alive && !q.T.boss) q.stun = Math.max(q.stun, t + MIX.stun * 0.6);
    for (let i = 0; i < n; i++) {
      let best = null, bd = MIX.zapR; for (const o of this.list) if (o.alive && !seen.has(o)) { const d = Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z) * (o.chill >= 25 ? 0.7 : 1); if (d < bd) { bd = d; best = o; } } if (!best) break;
      seen.add(best); c = best; k *= 0.85; pts.push(c.x, c.y + 0.9, c.z); this.hurt(c, dmg * k, { by, src, x: c.x, y: c.y + 0.9, z: c.z }); if (c.alive && !c.T.boss) c.stun = Math.max(c.stun, t + MIX.stun * 0.6);
    } m.emit('zap', { pts });
  }
}

/** 线段与直立圆柱：返回 0..1 或 -1（与 game.js 的 segCyl 相同，放在这里避免互相引用） */
function seg(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, h) {
  const px = ox - cx, pz = oz - cz, a = dx * dx + dz * dz, b = px * dx + pz * dz, c = px * px + pz * pz - r * r; let t = 0;
  if (c > 0) { const d = b * b - a * c; if (d < 0 || a < 1e-9) return -1; t = (-b - Math.sqrt(d)) / a; if (t < 0 || t > 1) return -1; }
  const y = oy + dy * t - cy; if (y >= 0 && y <= h) return t; if (Math.abs(dy) < 1e-9) return -1;
  const e = ((y > h ? h : 0) + cy - oy) / dy; if (e < t || e > 1) return -1; const qx = px + dx * e, qz = pz + dz * e; return qx * qx + qz * qz <= r * r ? e : -1;
}
