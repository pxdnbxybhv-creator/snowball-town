// 对战模拟：玩家、弹道、雪量经济、道具、计分。固定步长 TICK，纯 JS，可在 Node 里无界面运行。
// 渲染/音频/界面只读 Match 的状态，并消费 drain() 返回的事件；不要反向修改模拟状态。
import { TICK, PLAYER, WEAPONS, SNOW, PICKUPS, MODES, OVERTIME, COUNTDOWN, XMAS, armOf, SLOT_NADE } from '../config.js';
import { clamp, mulberry } from '../core/util.js';
import { Xmas } from './xmas.js';
import { Grab } from './grab.js';
import { Siege } from './siege.js';

export const emptyCmd = () => ({
  mx: 0, mz: 0,            // 相对视角的移动：mx 右为正，mz 前为正，长度 ≤ 1
  yaw: 0, pitch: 0,        // 视角；yaw=0 朝 -Z，向左转为正；pitch 向上为正
  ax: 0, ay: 0, az: 0,     // 准星指向的世界坐标
  fire: false, jump: false, collect: false, reload: false, upgrade: false,
  aim: false,              // 瞄准键；圣诞特供里捣蛋鬼按下的瞬间飞扑
  slot: -1,                // 0..3 切换武器，-1 不变
});

export class Match {
  /**
   * @param {{world:any, layout:any, mode:'ffa'|'team'|'grab'|'xmas'|'siege', roster:any[], rules?:any, seed?:number}} o
   * roster: [{ name, team, bot, skin }]，下标即玩家 id；个人战 team 传 -1；圣诞特供 0 人类 1 捣蛋鬼
   */
  constructor({ world, layout, mode, roster, rules = {}, seed = 1 }) {
    this.world = world; this.layout = layout; this.mode = mode;
    this.teams = mode === 'team' || mode === 'grab';   // 按队伍计分（圣诞特供另算）
    this.rules = { ...MODES[mode], ...rules };
    this.rng = mulberry(seed);
    this.time = 0;
    this.timeLeft = this.rules.time;
    this.state = 'countdown';
    this.countdown = this.rules.countdown ?? COUNTDOWN;
    this.overtime = false;
    this.teamScore = [0, 0];
    this.winner = null;       // 结束后：玩家 id（个人战）/ 队伍 id（团队战）/ -1 平局
    this.leader = -1;
    this.events = [];
    this.projectiles = [];
    this.noises = [];         // 最近的响动 {t,p,x,z,r}，供 AI “听见”；r 为可听半径
    this._pid = 0;
    this.x = mode === 'xmas' ? this._xmas() : null;   // 圣诞特供的规则，见 js/sim/xmas.js
    this.grab = mode === 'grab' ? new Grab(this) : null;   // 抢礼物的规则，见 js/sim/grab.js
    this.siege = mode === 'siege' ? this._siege() : null;   // 无尽抵御的规则，见 js/sim/siege.js
    this.players = roster.map((r, i) => this._makePlayer(i, r));
    if (this.siege) for (const p of this.players) this.siege.init(p);
    if (this.x) for (const p of this.players) this.x.init(p);
    this.piles = (layout.piles || []).map((p, i) => ({ id: i, x: p.x, z: p.z, r: p.r, max: p.amount ?? 120, amount: p.amount ?? 120 }));
    this.pickups = (layout.pickupSpots || []).map((p, i) => ({ id: i, kind: p.kind, x: p.x, y: world.floorAt(p.x, p.z, 0.3, (p.y ?? world.heightAt(p.x, p.z)) + 0.6), z: p.z, active: true, at: 0, spot: true }));
    this._bagId = 10000;
    this.props = (layout.destructibles || []).map((d, i) => {
      const c = world.add({ type: 'box', x: d.x, z: d.z, hx: d.hx, hz: d.hz, y0: world.heightAt(d.x, d.z) - 0.2, y1: world.heightAt(d.x, d.z) + d.h, yaw: d.yaw || 0, mat: 'snow', prop: i });
      return { id: i, kind: d.kind, x: d.x, z: d.z, h: d.h, hp: d.hp, max: d.hp, collider: c, broken: false, at: 0 };
    });
    for (const p of this.players) this._spawn(p, true);
  }

  /** 释放动态碰撞体（重新开局前调用） */
  dispose() { for (const p of this.props) if (!p.broken) this.world.remove(p.collider); this.props = []; if (this.siege) this.siege.dispose(); }

  emit(type, data) { data.type = type; data.t = this.time; this.events.push(data); }
  drain() { const e = this.events; this.events = []; return e; }
  _noise(p, x, z, r) { this.noises.push({ t: this.time, p, x, z, r }); if (this.noises.length > 48) this.noises.splice(0, 16); }

  _makePlayer(id, r) {
    return {
      id, name: r.name, team: this.teams || this.mode === 'xmas' ? r.team : -1, bot: !!r.bot, skin: r.skin ?? id % 8, look: r.look || null,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, px: 0, py: 0, pz: 0, grounded: true, landed: 0,
      yaw: 0, pitch: 0, ax: 0, ay: 0, az: 0,
      alive: false, hp: PLAYER.hp, shield: 0,
      snow: SNOW.start, tier: 0, slot: 0, mag: [0, 1, 2, 3, 4, 5, 6].map((i) => armOf(i).mag),
      cool: 0, bloom: 0, shotAt: -99, charging: false, charge: 0, reloading: 0,
      collecting: false, collectPile: -1, upgrading: 0,
      speedUntil: 0, protectUntil: 0, respawnAt: 0, hurtAt: -99, snowed: 0,
      nearFire: false, stepAcc: 0, side: r.team >= 0 ? r.team : -1,
      killer: -1, dmgFrom: new Map(), streak: 0,
      jumpHeld: false, upHeld: false, colHeld: false,
      dryFrom: 0,                // 因没雪自动换成徒手前用的武器；攒到雪后自动换回
      stats: { ko: 0, down: 0, assist: 0, dmg: 0, shots: 0, hits: 0, heads: 0, snow: 0, upgrades: 0, best: 0, rocketKo: 0, handKo: 0, gifts: 0, strips: 0 },
      parcel: -1, grabDmg: 0, grabAt: -99, grabHold: false,   // 抢礼物：扛着的礼包 id，见 js/sim/grab.js
      cmd: emptyCmd(),
    };
  }

  isEnemy(a, b) { return a.id !== b.id && (a.team < 0 || a.team !== b.team); }

  _xmas() { return new Xmas(this); }      // 联机镜像换成不裁决胜负的版本（js/net/xmas.js）
  _siege() { return new Siege(this); }    // 联机镜像同样换成只显示的版本（js/net/siege.js）
  _moved() {}                             // 重生后又被挪到别处；联机服务器据此更正发出去的位置

  /** 玩家在 lag 秒之前的位置；只有联机服务器记录历史（server/host.js），单机永远是现在 */
  past(v) { return v; }

  // ---------- 主循环 ----------
  step(dt = TICK) {
    this.time += dt;
    if (this.state === 'countdown') {
      const before = Math.ceil(this.countdown);
      this.countdown -= dt;
      const now = Math.ceil(this.countdown);
      if (now !== before && now > 0) this.emit('countdown', { n: now });
      if (this.countdown <= 0) { this.state = 'playing'; this.emit('start', {}); }
    } else if (this.state === 'playing' && !this.siege) {
      const before = this.timeLeft;
      this.timeLeft -= dt;
      for (const w of [60, 30, 10]) if (!this.overtime && before > w && this.timeLeft <= w) this.emit('timeWarn', { left: w });
      if (this.timeLeft <= 0) this._timeUp();
    }
    for (const p of this.players) {
      p.px = p.x; p.py = p.y; p.pz = p.z;
      if (p.alive) this._player(p, dt);
      else if (this.state === 'playing' && this.time >= p.respawnAt) this._spawn(p);
    }
    this._separate();
    if (this.siege) { this.siege.fly(dt); this.siege.tick(dt); } else this._projectiles(dt);
    if (this.x) this.x.tick(dt);
    if (this.grab) this.grab.tick();
    this._items(dt);
  }

  _player(p, dt) {
    const c = p.cmd, frozen = this.state !== 'playing' || (this.x !== null && this.x.locked(p));
    p.yaw = c.yaw; p.pitch = c.pitch; p.ax = c.ax; p.ay = c.ay; p.az = c.az;
    let w = armOf(p.slot);
    p.cool = Math.max(0, p.cool - dt);
    if (this.time - p.shotAt > (w.interval || 0) + 0.06) p.bloom = Math.max(0, p.bloom - dt * 0.09); // 连射时不回稳
    p.snowed = Math.max(0, p.snowed - dt * 0.14);

    // 移动
    let mx = frozen ? 0 : c.mx, mz = frozen ? 0 : c.mz;
    const ml = Math.hypot(mx, mz); if (ml > 1) { mx /= ml; mz /= ml; }
    let sp = PLAYER.speed * w.move;
    if (this.x) sp *= this.x.speedMul(p);
    if (this.grab) sp *= this.grab.speedMul(p);
    if (this.time < p.speedUntil) sp *= PICKUPS.gift.speedMul;
    if (p.collecting) sp *= SNOW.collectMove; else if (p.upgrading > 0) sp *= SNOW.upgradeMove;
    if (mz < -0.1) sp *= 0.86;
    const s = Math.sin(p.yaw), k = Math.cos(p.yaw);
    const tx = (mx * k - mz * s) * sp, tz = (-mx * s - mz * k) * sp;
    const surf = p.grounded ? this.world.surfaceAt(p.x, p.z) : 'air';
    const acc = (surf === 'air' ? PLAYER.airAccel : surf === 'ice' && p.y < this.world.heightAt(p.x, p.z) + 0.05 ? PLAYER.iceAccel : PLAYER.accel) * dt;
    const ex = tx - p.vx, ez = tz - p.vz, el = Math.hypot(ex, ez);
    if (this.x && this.x.drive(p, dt)) { /* 飞扑中 */ } else if (el <= acc) { p.vx = tx; p.vz = tz; } else { p.vx += (ex / el) * acc; p.vz += (ez / el) * acc; }
    if (!frozen && c.jump && !p.jumpHeld && p.grounded) { p.vy = PLAYER.jump; p.grounded = false; this._stopCollect(p); this.emit('jump', { p: p.id }); }
    p.jumpHeld = c.jump;
    if (this.siege && !frozen) this.siege.pre(p, c, dt);
    this.world.move(p, dt, PLAYER.radius, PLAYER.height, PLAYER.step, PLAYER.gravity);
    const gy = this.world.heightAt(p.x, p.z); if (p.y < gy) p.y = gy; // 起跳或被炸飞时冲上坡，不允许钻进坡里
    if (p.landed > 3) this.emit('land', { p: p.id, v: p.landed });
    if (p.grounded) {
      p.stepAcc += Math.hypot(p.vx, p.vz) * dt;
      if (p.stepAcc > 1.55) { p.stepAcc = 0; this.emit('step', { p: p.id, surface: this.world.surfaceAt(p.x, p.z) }); }
    }

    // 回暖
    p.nearFire = false;
    for (const f of this.layout.fires || []) if (Math.hypot(f.x - p.x, f.z - p.z) < f.r) p.nearFire = true;
    if (this.siege) this.siege.mend(p, dt);
    else if (p.hp < PLAYER.hp && !this.x) {   // 圣诞特供不回暖
      let h = p.nearFire ? PICKUPS.fireHeal : 0;
      if (this.time - p.hurtAt > PLAYER.regenDelay) h += PLAYER.regen;
      p.hp = Math.min(PLAYER.hp, p.hp + h * dt);
    }
    if (frozen) { p.charging = false; p.charge = 0; return; }
    if (this.x && this.x.act(p, c, dt)) return;   // 捣蛋鬼：挥砍与飞扑
    if (this.grab && this.grab.act(p, c)) return;   // 扛着礼包：只能走、跳和放下
    if (this.siege && this.siege.act(p, c, dt)) return;   // 在炮塔上或在指挥

    // 切换武器
    if (c.slot >= 0 && c.slot !== p.slot && this.hasSlot(p, c.slot)) { p.dryFrom = 0; this._switch(p, c.slot); w = armOf(p.slot); }

    // 升级
    if (c.upgrade && !p.upHeld && p.upgrading <= 0) {
      if (this.canUpgrade(p)) { p.upgrading = SNOW.upgradeTime; this._stopCollect(p); p.reloading = 0; p.charging = false; p.charge = 0; this.emit('upgradeStart', { p: p.id, tier: p.tier + 1 }); }
      else if (p.tier < 3) this.emit('needSnow', { p: p.id, need: WEAPONS[p.tier + 1].cost - p.snow });
    }
    p.upHeld = c.upgrade;
    if (p.upgrading > 0) {
      p.upgrading -= dt;
      if (p.upgrading <= 0) {
        p.upgrading = 0; p.tier++; p.snow = Math.max(0, p.snow - WEAPONS[p.tier].cost); p.dryFrom = 0; p.bloom = 0; p.slot = p.tier; p.mag[p.tier] = this.magOf(p, p.tier); p.cool = 0.15; p.stats.upgrades++;
        this.emit('upgrade', { p: p.id, tier: p.tier });
      }
      return;
    }

    // 收集：站在雪地或雪堆旁按住
    const was = p.collecting; p.collecting = false; p.collectPile = -1;
    if (c.collect && p.grounded && !c.fire && !p.charging && !(this.siege && this.siege.on(p))) { // 正在蓄力时先把手里的扔出去
      const src = this.collectSource(p);
      if (src && p.snow < SNOW.max) {
        p.collecting = true; p.reloading = 0; p.charging = false; p.charge = 0;
        const cm = this.x ? this.x.collectMul(p) : 1;
        let amt = SNOW.ground * cm * dt;
        if (src.pile) { amt = Math.min(SNOW.pile * cm * dt, src.pile.amount); src.pile.amount -= amt; p.collectPile = src.pile.id; }
        amt = Math.min(amt, SNOW.max - p.snow);
        p.snow += amt; p.stats.snow += amt;
        if (!was) this.emit('collectStart', { p: p.id, pile: p.collectPile });
      } else if (!was && !p.colHeld) this.emit('collectFail', { p: p.id, reason: p.snow >= SNOW.max ? 'full' : 'surface' });
    }
    p.colHeld = c.collect;
    if (was && !p.collecting) {
      this.emit('collectStop', { p: p.id });
      // 之前因为没雪被迫换成徒手：攒够了就自动把枪拿回来
      if (p.dryFrom > 0 && p.slot === 0 && p.dryFrom <= p.tier && p.snow >= Math.min(WEAPONS[p.dryFrom].mag * 0.5, 2) * WEAPONS[p.dryFrom].snowPerRound) { this._switch(p, p.dryFrom); p.dryFrom = 0; w = armOf(p.slot); }
    }
    if (p.collecting) return;

    // 装填
    if (p.reloading > 0) {
      p.reloading -= dt;
      if (p.reloading <= 0) {
        p.reloading = 0;
        const n = Math.min(this.magOf(p, p.slot) - p.mag[p.slot], Math.floor(p.snow / w.snowPerRound));
        p.mag[p.slot] += n; p.snow -= n * w.snowPerRound;
        this.emit('reloadEnd', { p: p.id, slot: p.slot });
      }
    } else if (p.slot > 0 && (c.reload || p.mag[p.slot] === 0) && p.mag[p.slot] < this.magOf(p, p.slot)) {
      if (p.snow >= w.snowPerRound) { p.reloading = w.reload * (this.x ? this.x.reloadMul(p) : 1); this.emit('reloadStart', { p: p.id, slot: p.slot }); }
      else if (p.mag[p.slot] === 0) {
        this.emit('dry', { p: p.id });
        let best = 0; for (let i = p.tier; i > 0; i--) if ((!this.siege || this.hasSlot(p, i)) && (p.mag[i] > 0 || p.snow >= WEAPONS[i].snowPerRound)) { best = i; break; }
        if (best !== p.slot) { if (best === 0) p.dryFrom = p.slot; this._switch(p, best); w = armOf(p.slot); }
      }
    }

    // 开火
    if (p.slot === 0) {
      if (c.fire && p.cool <= 0) { if (!p.charging) { p.charging = true; p.charge = 0; } p.charge = Math.min(1, p.charge + dt / w.chargeTime); }
      else if (p.charging) { this._fire(p, w, p.charge); p.charging = false; p.charge = 0; p.cool = w.interval; }
    } else if (c.fire && p.cool <= 0 && p.reloading <= 0 && p.mag[p.slot] > 0) {
      this._fire(p, w, 0);
      if (!this.x) { p.mag[p.slot]--; p.cool = w.interval; } else { if (!this.x.noAmmo(p)) p.mag[p.slot]--; p.cool = w.interval / this.x.rateMul(p); }
    }
  }

  _stopCollect(p) { if (p.collecting) { p.collecting = false; p.collectPile = -1; this.emit('collectStop', { p: p.id }); } }

  _switch(p, slot) {
    p.slot = slot; p.reloading = 0; p.charging = false; p.charge = 0; p.cool = Math.max(p.cool, 0.22); p.bloom = 0;
    this.emit('switch', { p: p.id, slot });
  }

  canUpgrade(p) { return !this.siege && p.alive && p.tier < 3 && p.snow >= WEAPONS[p.tier + 1].cost && !(this.x && !this.x.canUpgrade(p)); }
  /** 手上有没有这件武器：0–3 看等级，榴弹炮只有圣诞特供的人类有 */
  hasSlot(p, slot) { if (this.siege) return this.siege.has(p, slot); return slot <= p.tier || (slot === SLOT_NADE && !!this.x && this.x.canUpgrade(p)); }
  /** 弹匣容量（圣诞特供的卡牌会加大） */
  magOf(p, slot) { if (this.siege) return this.siege.magOf(p, slot); return this.x ? this.x.magOf(p, slot) : armOf(slot).mag; }

  /** 当前位置能否收集雪；返回 {pile} / {} / null */
  collectSource(p) {
    for (const s of this.piles) if (s.amount > 1 && Math.hypot(s.x - p.x, s.z - p.z) < s.r + 1.1) return { pile: s };
    if (this.world.surfaceAt(p.x, p.z) === 'snow' && p.y < this.world.heightAt(p.x, p.z) + 0.3) return {};
    return null;
  }

  /** 枪口/出手点世界坐标，写入 out {x,y,z}；会避免穿进墙里 */
  muzzle(p, out) {
    const s = Math.sin(p.yaw), k = Math.cos(p.yaw);
    const r = 0.3, f = p.slot === 0 ? 0.3 : 0.62, h = p.slot === 3 ? 1.36 : 1.16;
    const ox = p.x, oy = p.y + h, oz = p.z;
    let dx = r * k - f * s, dz = -r * s - f * k; const d = Math.hypot(dx, dz); dx /= d; dz /= d;
    const hit = this.world.raycast(ox, oy, oz, dx, 0, dz, d + 0.12, { shot: true, ground: false });
    const q = hit ? Math.max(0, hit.t - 0.12) : d;
    out.x = ox + dx * q; out.y = oy; out.z = oz + dz * q;
    return out;
  }

  /** 从 from 发射、以 speed/gravity 命中 (tx,ty,tz) 的初速度，写入 out {x,y,z} */
  solve(from, tx, ty, tz, speed, g, out) {
    const dx = tx - from.x, dy = ty - from.y, dz = tz - from.z, d = Math.hypot(dx, dz) || 1e-4;
    const line = Math.atan2(dy, d), v2 = speed * speed, disc = v2 * v2 - g * (g * d * d + 2 * dy * v2);
    let th = disc > 0 ? Math.atan2(v2 - Math.sqrt(disc), g * d) : line + 0.32;
    th = clamp(th, line - 0.05, line + 0.32);
    const ch = Math.cos(th) * speed;
    out.x = (dx / d) * ch; out.y = Math.sin(th) * speed; out.z = (dz / d) * ch;
    return out;
  }

  /** 榴弹的初速度：按距离定飞行时间，正好落在 (tx,ty,tz)；超出射程就落在同方向最远处 */
  _lob(from, tx, ty, tz, w, out) {
    let dx = tx - from.x, dy = ty - from.y, dz = tz - from.z; const d = Math.hypot(dx, dz), k = d > w.lob ? w.lob / d : 1; dx *= k; dy *= k; dz *= k;
    const T = clamp(0.36 + (d * k) / 30, 0.42, 1.2); out.x = dx / T; out.y = dy / T + w.gravity * T * 0.5; out.z = dz / T; return out;
  }

  /** 榴弹飞一步：碰到东西就弹开，慢下来后停住。返回撞击速度（没碰到为 0） */
  _roll(q, w, dt) {
    if (q.rest) return 0;
    const dx = q.vx * dt, dy = q.vy * dt - 0.5 * q.g * dt * dt, dz = q.vz * dt, l = Math.hypot(dx, dy, dz) || 1e-6; q.vy -= q.g * dt;
    const h = this.world.raycast(q.x, q.y, q.z, dx / l, dy / l, dz / l, l + q.r, { shot: true }); let nx = 0, ny = 1, nz = 0, on = false;
    if (h) { const k = Math.max(0, h.t - q.r) / l; q.x += dx * k; q.y += dy * k; q.z += dz * k; nx = h.nx; ny = h.ny; nz = h.nz; on = true; } else { q.x += dx; q.y += dy; q.z += dz; }
    const g = this.world.heightAt(q.x, q.z) + q.r; if (q.y < g) { q.y = g; on = true; if (!h) { nx = nz = 0; ny = 1; } }
    if (!on) return 0;
    const vn = q.vx * nx + q.vy * ny + q.vz * nz; if (vn >= 0) return 0;
    const up = -vn * w.bounce, k = ny > 0.5 ? 1 - w.grip * Math.min(1, 0.25 - vn * 0.25) : 0.8;
    q.vx = (q.vx - vn * nx) * k; q.vy = (q.vy - vn * ny) * k; q.vz = (q.vz - vn * nz) * k;
    if (ny > 0.5 && up < 1.1) { if (Math.hypot(q.vx, q.vz) < 0.7) { q.rest = true; q.vx = q.vy = q.vz = 0; q.g = 0; } } else { q.vx += nx * up; q.vy += ny * up; q.vz += nz * up; }
    return -vn;
  }

  /** 预测轨迹：返回 [x,y,z,...]，最后一点为落点（榴弹为爆炸点，前 land 个点为第一次落地之前） */
  predict(p, charge = p.charge, steps = 40) {
    const w = armOf(p.slot);
    if (w.fuse) {
      const o = this.muzzle(p, {}), v = this._lob(o, p.ax, p.ay, p.az, w, {}), q = { x: o.x, y: o.y, z: o.z, vx: v.x, vy: v.y, vz: v.z, g: w.gravity, r: w.radius, rest: false }, pts = [q.x, q.y, q.z]; pts.land = 0;
      for (let i = 1, n = Math.round(w.fuse / TICK); i <= n && !q.rest; i++) { const hit = this._roll(q, w, TICK); if (hit && !pts.land) pts.land = pts.length / 3; if (i % 3 === 0 || hit || i === n) pts.push(q.x, q.y, q.z); }
      return pts;
    }
    const m = this.muzzle(p, {}), sp = w.speedMax ? w.speed + (w.speedMax - w.speed) * charge : w.speed;
    const v = this.solve(m, p.ax, p.ay, p.az, sp, w.gravity, {}), pts = [m.x, m.y, m.z], h = 0.05;
    for (let i = 0; i < steps; i++) {
      const dx = v.x * h, dy = v.y * h - 0.5 * w.gravity * h * h, dz = v.z * h, l = Math.hypot(dx, dy, dz);
      const hit = this.world.raycast(m.x, m.y, m.z, dx / l, dy / l, dz / l, l, { shot: true });
      if (hit) { pts.push(hit.x, hit.y, hit.z); break; }
      m.x += dx; m.y += dy; m.z += dz; v.y -= w.gravity * h; pts.push(m.x, m.y, m.z);
    }
    return pts;
  }

  _fire(p, w, charge) {
    const m = this.muzzle(p, {}), sp = w.speedMax ? w.speed + (w.speedMax - w.speed) * charge : w.speed;
    let ax = p.ax, ay = p.ay, az = p.az;
    const fx = ax - m.x, fz = az - m.z, fl = Math.hypot(fx, ay - m.y, fz);
    // 准星点贴脸、落在身后或无效时，改用视线方向
    if (!(fl >= 1) || -fx * Math.sin(p.yaw) - fz * Math.cos(p.yaw) < -0.2 * fl) { ax = m.x - Math.sin(p.yaw) * 20; ay = m.y + Math.tan(p.pitch) * 20; az = m.z - Math.cos(p.yaw) * 20; }
    const v = w.fuse ? this._lob(m, ax, ay, az, w, {}) : this.solve(m, ax, ay, az, sp, w.gravity, {});
    const sd = w.spread + p.bloom + (p.grounded ? 0 : w.spread * 1.5);
    if (sd > 0) {
      const a = this.rng() * Math.PI * 2, r = Math.sqrt(this.rng()) * sd * sp, h = Math.hypot(v.x, v.z) || 1;
      const rx = -v.z / h, rz = v.x / h; v.x += rx * Math.cos(a) * r; v.z += rz * Math.cos(a) * r; v.y += Math.sin(a) * r;
    }
    p.bloom = Math.min(w.bloom * 9, p.bloom + w.bloom);
    p.stats.shots++; p.shotAt = this.time; p.protectUntil = 0;
    this._noise(p.id, p.x, p.z, w.noise);
    const dmg = (w.dmgMax ? w.dmg + (w.dmgMax - w.dmg) * charge : w.dmg) * (this.x ? this.x.dmgMul(p) : this.siege ? this.siege.dmgMul(p) : 1);
    const q = { id: this._pid++, owner: p.id, slot: p.slot, x: m.x, y: m.y, z: m.z, px: m.x, py: m.y, pz: m.z, vx: v.x, vy: v.y, vz: v.z, g: w.gravity, r: w.radius * (1 + charge * 0.5), born: this.time, dmg, charge };
    this.projectiles.push(q);
    if (this.x) this.x.onFire(p, q, w, v);
    const l = Math.hypot(v.x, v.y, v.z);
    this.emit(p.slot === 0 ? 'throw' : 'shoot', { p: p.id, slot: p.slot, charge, x: m.x, y: m.y, z: m.z, dx: v.x / l, dy: v.y / l, dz: v.z / l });
  }

  _projectiles(dt) {
    const list = this.projectiles;
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i];
      q.px = q.x; q.py = q.y; q.pz = q.z;
      if (q.slot === SLOT_NADE) { this._nade(q, i, dt); continue; }
      const dx = q.vx * dt, dy = q.vy * dt - 0.5 * q.g * dt * dt, dz = q.vz * dt, l = Math.hypot(dx, dy, dz) || 1e-6;
      q.vy -= q.g * dt;
      const ux = dx / l, uy = dy / l, uz = dz / l;
      const wall = this.world.raycast(q.x, q.y, q.z, ux, uy, uz, l, { shot: true });
      let best = wall ? wall.t : l, victim = null;
      const o = this.players[q.owner];
      for (const v of this.players) {
        if (!v.alive || !this.isEnemy(o, v) || (q.hit && q.hit.includes(v.id))) continue;
        const h = q.lag ? this.past(v, q.lag) : v;   // 联机：按出手的人当时看到的位置判定
        const t = segCyl(q.x, q.y, q.z, dx, dy, dz, h.x, h.y, h.z, PLAYER.radius + q.r + 0.04, PLAYER.height + q.r);
        if (t >= 0 && t * l < best) { best = t * l; victim = v; }
      }
      let w = armOf(q.slot); const through = victim && w.pierce;   // 穿透：打中人不停下
      const done = victim || wall || this.time - q.born > 5 || q.y < -20;
      q.x += done ? ux * best : dx; q.y += done ? uy * best : dy; q.z += done ? uz * best : dz;
      if (!done) continue;
      if (through) (q.hit || (q.hit = [])).push(victim.id); else list.splice(i, 1);
      if (this.x && w.splash) w = this.x.blast(o, w);
      let hits = 0;
      const col = !victim && wall ? wall.collider : null;
      this.emit('impact', { id: q.id, owner: q.owner, slot: q.slot, x: q.x, y: q.y, z: q.z, nx: victim ? -ux : wall ? wall.nx : 0, ny: victim ? -uy : wall ? wall.ny : 1, nz: victim ? -uz : wall ? wall.nz : 0, dx: ux, dy: uy, dz: uz, mat: victim ? 'player' : col ? col.mat || 'wood' : wall ? this.world.surfaceAt(q.x, q.z) : 'air', target: victim ? victim.id : -1, charge: q.charge });
      if (victim) {
        const head = q.y - (q.lag ? this.past(victim, q.lag) : victim).y > PLAYER.headY;
        if (this._damage(victim, o, q.dmg * (head ? w.headMul : 1), q.slot, q.x, q.y, q.z, ux, uz, head && w.headMul > 1, q)) { hits++; victim.vx += ux * w.knock; victim.vz += uz * w.knock; }
      } else if (col && col.prop !== undefined) this._hitProp(col.prop, q.dmg, q.owner);
      if (w.splash) hits += this._explode(q, w, o, victim, victim ? null : wall, ux, uy, uz);
      else if (q.sx) hits += this._explode(q, { splash: q.dmg * q.sx.f, splashMin: q.dmg * q.sx.f * 0.4, splashRadius: q.sx.r, selfMul: 0, knock: q.sx.k, noise: 20, noSelf: true, kind: 'splash' }, o, victim, victim ? null : wall, ux, uy, uz);
      if (hits) o.stats.hits++;     // 一发弹体最多算一次命中
    }
  }

  /** 榴弹：碰到敌人会撞停掉在脚边，时间到了才爆 */
  _nade(q, i, dt) {
    let w = armOf(q.slot); const o = this.players[q.owner], dx = q.vx * dt, dy = q.vy * dt, dz = q.vz * dt;
    if (!q.rest && !q.bump) for (const v of this.players) if (v.alive && this.isEnemy(o, v) && segCyl(q.x, q.y, q.z, dx, dy, dz, v.x, v.y, v.z, PLAYER.radius + q.r, PLAYER.height + q.r) >= 0) { q.bump = true; q.vx *= -0.12; q.vz *= -0.12; q.vy = Math.min(q.vy, 0); this.emit('bounce', { id: q.id, x: q.x, y: q.y, z: q.z, v: 5, mat: 'player' }); break; }
    const hit = this._roll(q, w, dt); if (hit > 2) this.emit('bounce', { id: q.id, x: q.x, y: q.y, z: q.z, v: hit, mat: 'snow' });
    if (this.time - q.born < w.fuse - 1e-6 && q.y > -20) return;
    this.projectiles.splice(i, 1); if (this.x) w = this.x.blast(o, w);
    if (q.pellet) w = { ...w, splash: w.splash * 0.5, splashMin: w.splashMin * 0.5, knock: w.knock * 0.6 };
    q.y += 0.08; if (this._explode(q, w, o, null, null, 0, 0, 0)) o.stats.hits++;
  }

  _explode(q, w, o, direct, wall, ux, uy, uz) {
    if (this.siege) return this.siege.splash(q, w, null, wall);
    this.emit('explode', { x: q.x, y: q.y, z: q.z, r: w.splashRadius, owner: q.owner, kind: w.kind });
    this._noise(q.owner, q.x, q.z, w.noise);
    // 爆心沿命中面法线退开一点，避免遮挡判定从墙体内部开始
    const R = w.splashRadius, bk = 0.12;
    const bx = q.x + (wall ? wall.nx * 0.14 : 0) - ux * bk, bz = q.z + (wall ? wall.nz * 0.14 : 0) - uz * bk;
    const by = q.y + (wall ? wall.ny * 0.14 : 0) - uy * bk * 0.5; let hits = 0;
    for (const v of this.players) {
      if (!v.alive || (v.id !== o.id && !this.isEnemy(o, v)) || (w.noSelf && v === o)) continue;
      const s = q.lag && v.id !== o.id ? this.past(v, q.lag) : v, cy = s.y + PLAYER.height * 0.5, dx = s.x - q.x, dy = cy - q.y, dz = s.z - q.z;
      const d = Math.max(0, Math.hypot(dx, dy, dz) - PLAYER.radius);
      if (d > R) continue;
      if (v !== direct && !this.world.clear(bx, by, bz, s.x, cy, s.z) && !this.world.clear(bx, by, bz, s.x, s.y + 1.4, s.z)) continue;
      const f = 1 - d / R, dmg = (w.splashMin + (w.splash - w.splashMin) * f) * (v === o ? w.selfMul : 1), h = Math.hypot(dx, dz) || 1, kf = w.knockMin ? w.knockMin + (1 - w.knockMin) * f : f;
      if (v.id !== o.id || this.time >= v.protectUntil) { if (!this._damage(v, o, dmg, q.slot, v.x, cy, v.z, dx / h, dz / h, false, q)) continue; if (v !== o) hits++; }
      v.vx += (dx / h) * w.knock * kf; v.vz += (dz / h) * w.knock * kf; v.vy += w.knock * 0.55 * kf; if (kf > 0.15) v.grounded = false;
    }
    for (const pr of this.props) if (!pr.broken) {
      const d = Math.hypot(pr.x - q.x, pr.z - q.z); if (d < R + 0.6) this._hitProp(pr.id, w.splash * 1.6 * (1 - d / (R + 1.2)), q.owner);
    }
    return hits;
  }

  _hitProp(id, dmg, by) {
    const pr = this.props[id]; if (!pr || pr.broken) return;
    pr.hp -= dmg;
    if (pr.hp > 0) { this.emit('propHit', { id, hp: pr.hp / pr.max, by }); return; }
    pr.broken = true; pr.at = this.time + 28; this.world.remove(pr.collider);
    this.emit('propBreak', { id, x: pr.x, z: pr.z, h: pr.h, by });
  }

  /** 结算伤害；真正造成伤害时返回 true（重生保护、已倒下、已结束时返回 false） */
  _damage(v, a, dmg, slot, x, y, z, dx, dz, head, src = null) {
    if (this.x) return this.x.damage(v, a, dmg, slot, x, y, z, dx, dz, head, src);
    if (!v.alive || this.state === 'over') return false;
    if (this.time < v.protectUntil) { this.emit('blocked', { victim: v.id, attacker: a.id, x, y, z }); return false; }
    let left = dmg;
    if (v.shield > 0) { const s = Math.min(v.shield, left); v.shield -= s; left -= s; if (v.shield <= 0) this.emit('shieldBreak', { p: v.id }); }
    v.hp -= left; v.hurtAt = this.time; v.snowed = Math.min(1, v.snowed + dmg / 70);
    if (v.upgrading > 0) { v.upgrading = 0; this.emit('upgradeCancel', { p: v.id }); }
    if (a !== v) {
      a.stats.dmg += dmg + Math.min(0, v.hp); if (head) a.stats.heads++;
      const r = v.dmgFrom.get(a.id) || { d: 0, t: 0 }; r.d = (this.time - r.t > 10 ? 0 : r.d) + dmg; r.t = this.time; v.dmgFrom.set(a.id, r);
    }
    const ko = v.hp <= 0;
    if (this.grab && !ko) this.grab.hurt(v, a, left);
    this.emit('hit', { victim: v.id, attacker: a.id, dmg, slot, x, y, z, dx, dz, head, ko });
    if (ko) this._ko(v, a, slot, head);
    return true;
  }

  _ko(v, a, slot, head) {
    if (this.x) return this.x.ko(v, a, slot, head);
    v.hp = 0; v.alive = false; v.respawnAt = this.time + PLAYER.respawn; v.killer = a.id;
    if (this.grab) this.grab.ko(v, a);
    v.stats.down++; const ended = v.streak; v.streak = 0;
    this._stopCollect(v);
    v.charging = false; v.charge = 0; v.reloading = 0; v.upgrading = 0;
    let assist = -1, ad = 24;
    for (const [id, r] of v.dmgFrom) if (id !== a.id && id !== v.id && this.time - r.t < 8 && r.d > ad) { ad = r.d; assist = id; }
    v.dmgFrom.clear();
    if (assist >= 0) this.players[assist].stats.assist++;
    if (a !== v) {
      a.stats.ko++; a.streak++; a.stats.best = Math.max(a.stats.best, a.streak);
      if (slot === 3) a.stats.rocketKo++; if (slot === 0) a.stats.handKo++;
      a.snow = Math.min(SNOW.max, a.snow + SNOW.koBonus);
      if (a.alive) a.hp = Math.min(PLAYER.hp, a.hp + SNOW.koWarm);
      if (this.mode === 'team') this.teamScore[a.team]++;
    } else if (this.teams) { /* 自己炸倒自己不扣队伍分 */ } else v.stats.ko = Math.max(0, v.stats.ko - 1);
    this.emit('ko', { victim: v.id, attacker: a.id, slot, head, assist, ended });
    if (a !== v && a.streak >= 3) this.emit('streak', { p: a.id, n: a.streak });
    const bag = this._bagSpot(v, a);
    this.pickups.push({ id: this._bagId++, kind: 'bag', x: bag.x, y: bag.y, z: bag.z, active: true, at: this.time + PICKUPS.bag.life, amount: SNOW.dropBag + Math.floor(v.snow * 0.3), spot: false });
    v.snow = Math.floor(v.snow * SNOW.dropKeep);
    v.tier = Math.max(0, v.tier - 1);
    this._checkLead(); this._checkWin();
  }

  /** 雪包掉在雪人旁边约 0.95 m 的空位，优先朝击倒者一侧；四周都不行就落在原地 */
  _bagSpot(v, a) {
    const w = this.world, B = this.layout.bounds, base = a !== v ? Math.atan2(a.x - v.x, a.z - v.z) : 0;
    for (const o of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4, Math.PI]) {
      const x = v.x + Math.sin(base + o) * 0.95, z = v.z + Math.cos(base + o) * 0.95;
      if (x < B.minX + 0.5 || x > B.maxX - 0.5 || z < B.minZ + 0.5 || z > B.maxZ - 0.5) continue;
      const y = w.floorAt(x, z, 0.3, v.y + 0.5);
      if (Math.abs(y - v.y) < 0.6 && w.fits(x, z, 0.35, y, 1) && w.clear(v.x, v.y + 0.6, v.z, x, y + 0.6, z)) return { x, y, z };
    }
    return { x: v.x, y: w.floorAt(v.x, v.z, 0.3, v.y + 0.5), z: v.z };
  }

  _checkLead() {
    let lead = -1;
    if (this.teams) { const [x, y] = this.teamScore; lead = x > y ? 0 : y > x ? 1 : -1; } else { const r = this.ranking(); if (r[0].stats.ko > (r[1]?.stats.ko ?? 0)) lead = r[0].id; }
    if (lead !== -1 && lead !== this.leader) { this.leader = lead; this.emit('lead', { who: lead }); }
  }

  _checkWin() {
    if (this.state !== 'playing' || this.x) return;
    const t = this.rules.target;
    if (this.teams) {
      const [x, y] = this.teamScore;
      if (x >= t || y >= t || (this.overtime && x !== y)) this._end(x > y ? 0 : 1);
    } else {
      const r = this.ranking();
      if (r[0].stats.ko >= t || (this.overtime && r[0].stats.ko > r[1].stats.ko)) this._end(r[0].id);
    }
  }

  _timeUp() {
    if (this.x) return this.x.timeUp();
    let tie, win;
    if (this.teams) { const [x, y] = this.teamScore; tie = x === y; win = x > y ? 0 : 1; } else { const r = this.ranking(); tie = r.length > 1 && r[0].stats.ko === r[1].stats.ko; win = r[0].id; }
    if (!tie) this._end(win);
    else if (!this.overtime) { this.overtime = true; this.timeLeft = OVERTIME; this.emit('overtime', {}); }
    else this._end(this.teams ? -1 : win);
  }

  _end(winner) { this.state = 'over'; this.winner = winner; this.timeLeft = Math.max(0, this.timeLeft); for (const p of this.players) { this._stopCollect(p); if (p.upgrading > 0) { p.upgrading = 0; this.emit('upgradeCancel', { p: p.id }); } p.charging = false; p.charge = 0; p.reloading = 0; } this.emit('end', { winner }); }

  /** 个人排名（团队战同样可用于 MVP） */
  ranking() { if (this.grab) { const G = this.grab; return [...this.players].sort((a, b) => G.points(b) - G.points(a) || b.stats.gifts - a.stats.gifts || a.stats.down - b.stats.down || a.id - b.id); } return [...this.players].sort((a, b) => b.stats.ko - a.stats.ko || a.stats.down - b.stats.down || b.stats.dmg - a.stats.dmg || a.id - b.id); }

  _spawn(p, first = false) {
    if (this.siege) return this._rise(p, first);
    const sp = this.layout.spawns; let best = sp[0], bs = -Infinity;
    for (const s of sp) {
      let score = this.rng() * 6, near = 99, mate = 99;
      if ((first && (this.teams || this.x) || this.grab) && s.side !== p.team) score -= 5000;   // 抢礼物每次都从自己那半边重生
      const sy = this.world.heightAt(s.x, s.z);
      for (const o of this.players) {
        if (o === p || !o.alive) continue;
        const d = Math.hypot(o.x - s.x, o.z - s.z);
        if (d < 1.6) score -= 1000;
        if (this.isEnemy(p, o)) {
          near = Math.min(near, d);
          if (!first && d < 40 && this.world.clear(o.x, o.y + PLAYER.eye, o.z, s.x, sy + 1.1, s.z)) score -= 16; // 别在敌人眼前重生
        } else mate = Math.min(mate, d);
      }
      score += Math.min(near, 45);
      if (near < 14) score -= 40;
      if (this.x) score += this.x.spawnScore(p, near, first);
      if (this.teams && mate < 99) score -= Math.min(mate, 40) * 0.35;
      if (score > bs) { bs = score; best = s; }
    }
    p.x = p.px = best.x; p.z = p.pz = best.z; p.y = p.py = this.world.floorAt(best.x, best.z, 0.3, this.world.heightAt(best.x, best.z) + 0.6);
    p.vx = p.vy = p.vz = 0; p.grounded = true;
    p.yaw = best.yaw ?? Math.atan2(best.x, best.z); p.pitch = 0;
    // 清掉倒下前残留的按键，否则重生瞬间会误开火并丢掉保护
    const c = p.cmd; c.yaw = p.yaw; c.pitch = 0; c.mx = c.mz = 0; c.fire = c.jump = c.collect = c.reload = c.upgrade = c.aim = false; c.slot = -1;
    c.ax = p.x - Math.sin(p.yaw) * 20; c.ay = p.y + 1.2; c.az = p.z - Math.cos(p.yaw) * 20;
    p.hp = PLAYER.hp; p.shield = 0; p.alive = true; p.snowed = 0; p.hurtAt = -99; p.speedUntil = 0;
    p.slot = p.tier; for (let i = 1; i <= p.tier; i++) p.mag[i] = this.magOf(p, i);
    p.protectUntil = this.time + (first ? 0 : PLAYER.protect); p.dmgFrom.clear(); p.killer = -1; p.cool = 0; p.bloom = 0; p.dryFrom = 0; p.stepAcc = 0;
    if (this.x) this.x.onSpawn(p, first);
    this.emit('spawn', { p: p.id, first });
  }
  /** 无尽抵御：总是回到塔上 */
  _rise(p, first) {
    this.siege.place(p); p.vx = p.vy = p.vz = 0; p.grounded = true; p.pitch = 0;
    const c = p.cmd; c.yaw = p.yaw; c.pitch = 0; c.mx = c.mz = 0; c.fire = c.jump = c.collect = c.reload = c.upgrade = c.aim = false; c.slot = -1; c.ax = p.x - Math.sin(p.yaw) * 20; c.ay = p.y; c.az = p.z - Math.cos(p.yaw) * 20;
    p.shield = 0; p.alive = true; p.snowed = 0; p.hurtAt = -99; p.speedUntil = 0; p.protectUntil = this.time + (first ? 0 : PLAYER.protect); p.dmgFrom.clear(); p.killer = -1; p.cool = 0; p.bloom = 0; p.dryFrom = 0; p.stepAcc = 0;
    this.siege.onSpawn(p, first); this.emit('spawn', { p: p.id, first });
  }

  _separate() {
    if (this.siege) return;   // 无尽抵御里都是自己人，塔顶又小：互相不挡路
    const r = PLAYER.radius * 2;
    for (let i = 0; i < this.players.length; i++) for (let j = i + 1; j < this.players.length; j++) {
      const a = this.players[i], b = this.players[j];
      if (!a.alive || !b.alive || Math.abs(a.y - b.y) > PLAYER.height) continue;
      let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
      if (d >= r) continue;
      if (d < 1e-3) { dx = 1e-3; dz = 0; d = 1e-3; } // 完全重叠时任选一个方向推开
      const q = (r - d) * 0.25 / d; a.x -= dx * q; a.z -= dz * q; b.x += dx * q; b.z += dz * q;
    }
  }

  _items(dt) {
    for (const s of this.piles) s.amount = Math.min(s.max, s.amount + SNOW.pileRegrow * dt);
    for (const pr of this.props) if (pr.broken && this.time >= pr.at) {
      let blocked = false; const c = pr.collider;
      for (const p of this.players) if (p.alive && Math.hypot(p.x - c.x, p.z - c.z) < Math.max(c.hx, c.hz) + 0.8) blocked = true;
      if (!blocked) { pr.broken = false; pr.hp = pr.max; this.world.add(c); this.emit('propRestore', { id: pr.id }); }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const it = this.pickups[i];
      if (!it.active) { if (this.time >= it.at) { it.active = true; this.emit('pickupSpawn', { id: it.id, kind: it.kind }); } continue; }
      if (it.kind === 'bag' && this.time >= it.at) { this.pickups.splice(i, 1); continue; }
      for (const p of this.players) {
        if (!p.alive || Math.hypot(p.x - it.x, p.z - it.z) > PICKUPS.radius || Math.abs(p.y - it.y) > 1.3) continue;
        if (this._take(p, it, i)) break;
      }
    }
  }

  /** 用不上的道具：提示一次，不消耗 */
  _full(p, it) { if (p.fullId === it.id && this.time - p.fullAt < 4) return; p.fullId = it.id; p.fullAt = this.time; this.emit('pickupFull', { p: p.id, id: it.id, kind: it.kind }); }

  _take(p, it, i) {
    let effect = it.kind, shield = 0;
    if (this.x) { effect = this.x.take(p, it); if (!effect) return false; }
    else if (it.kind === 'cocoa') {
      // 真人随时能喝：满体温时多余的变成护盾；AI 满体温时不浪费
      const C = PICKUPS.cocoa, over = p.hp + C.heal - PLAYER.hp, want = Math.min(C.shield, Math.round(over * 0.5));
      if (p.hp >= PLAYER.hp - 1 && (p.bot || p.shield >= want)) { this._full(p, it); return false; }
      p.hp = Math.min(PLAYER.hp, p.hp + C.heal);
      if (want > p.shield) { shield = want; p.shield = want; }
    } else if (it.kind === 'bag') { if (p.snow >= SNOW.max) { this._full(p, it); return false; } p.snow = Math.min(SNOW.max, p.snow + it.amount); }
    else {
      const g = PICKUPS.gift; effect = this.rng.pick(p.snow > SNOW.max - 40 ? ['speed', 'shield'] : ['snow', 'snow', 'speed', 'shield']);
      if (effect === 'snow') p.snow = Math.min(SNOW.max, p.snow + g.snow);
      else if (effect === 'speed') p.speedUntil = this.time + g.speedTime;
      else p.shield = g.shield;
    }
    this.emit('pickup', { p: p.id, id: it.id, kind: it.kind, effect, shield, x: it.x, y: it.y, z: it.z });
    if (it.spot) { it.active = false; it.at = this.time + PICKUPS[it.kind].respawn; } else this.pickups.splice(i, 1);
    return true;
  }
}

/** 线段与直立圆柱求交，返回 0..1 或 -1 */
export function segCyl(ox, oy, oz, dx, dy, dz, cx, cy, cz, r, h) {
  const px = ox - cx, pz = oz - cz, a = dx * dx + dz * dz, b = px * dx + pz * dz, c = px * px + pz * pz - r * r;
  let t = 0;
  if (c > 0) { const d = b * b - a * c; if (d < 0 || a < 1e-9) return -1; t = (-b - Math.sqrt(d)) / a; if (t < 0 || t > 1) return -1; }
  const y = oy + dy * t - cy;
  if (y >= 0 && y <= h) return t;
  if (Math.abs(dy) < 1e-9) return -1;
  const t2 = ((y > h ? h : 0) + cy - oy) / dy;
  if (t2 < t || t2 > 1) return -1;
  const qx = px + dx * t2, qz = pz + dz * t2;
  return qx * qx + qz * qz <= r * r ? t2 : -1;
}


