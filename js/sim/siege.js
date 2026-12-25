// 无尽抵御：塔、炮塔、金币与共建、陷阱、道具、波次。由 Match 在各处挂钩调用；其他模式里 match.siege 为 null，不会走到这里。
// 捣蛋鬼的行为在 siegemob.js，波次内容在 siegewave.js，全部数值在 js/data/siege.js；说明见 docs/ENDLESS.md。
import { PLAYER, SNOW, armOf, SLOT_NADE } from '../config.js';
import { clamp, wrapAngle } from '../core/util.js';
import { SIEGE, TOWER, towerAt, towerHp, towerCost, towerDmg, GUNS, GUN, FACS, ARMS, ARM, CORES, COAT, TRAPS, TRAP, ITEMS, BAG_MAX, MIX, MOB, SIDES } from '../data/siege.js';
import { Mobs } from './siegemob.js';
import { plan } from './siegewave.js';

/** 难度只改捣蛋鬼的血量和伤害 */
export const LEVELS = { easy: { hp: 0.8, dmg: 0.7 }, normal: { hp: 1, dmg: 1 }, hard: { hp: 1.25, dmg: 1.25 }, nightmare: { hp: 1.55, dmg: 1.5 } };
const five = (v) => Math.round(v / 5) * 5;
const CLEAR = 8.6;                         // 塔占了中央这一圈（连同塔身转动时四个角扫过的地方）：圣诞树、礼物、长椅让位
const KEY = /^(lv|ext|(gun|fac):[0-3]:[a-z]+|(up|facup):[0-3])$/;   // 共建项目的写法；联机时来自别人的机器，要先核对
export const FOE = 10, FOE_BIG = 11;       // 捣蛋鬼扔的雪球、巨人扔的大雪球（弹体的 slot）

export class Siege {
  constructor(m) {
    this.m = m; this.level = LEVELS[m.rules.level] || LEVELS.normal; this.wave = 0; this.phase = 'build'; this.until = 0; this.ready = new Set(); this.crew = 1; this.tough = 1;
    this.tower = { lv: 1, ext: 0, hp: TOWER.hp[0], hpMax: TOWER.hp[0] };
    this.guns = SIDES.map((s, i) => ({ id: i, kind: null, lv: 0, yaw: s.yaw, pitch: 0, heat: 0, over: 0, cool: 0, by: -1, target: -1, think: 0, shotAt: -9, paid: 0, hold: 0, on: false }));
    this.facs = [null, null, null, null];  // {kind, lv, paid}
    this.turn = 0; this.spin = 0; this.goal = null; this.dturn = 0; this.push = 0; this.pushN = 0; this.pusher = -1; this.hand = -1; this.slid = 0; this.slideAt = 0; this._sn = 0; this._cs = 1;   // turn：塔身转过的角度（向左为正）；spin：每秒转多少；goal：自动转向要停在的角度；dturn：这一步转了多少
    this.helm = -1; this.focus = -1; this.fund = {}; this.traps = []; this.tid = 0; this.shells = []; this.queue = []; this.fightAt = 0; this.lastAt = 0;
    this.sum = { arm: 0, gun: 0, auto: 0, trap: 0, item: 0, mix: 0, burn: 0, kos: 0, coins: 0, taken: 0 };
    this.mobs = new Mobs(this); this.next = null; this.away = []; this.cols = [];
    this._clear(); this._build();
  }

  // ---------- 场地 ----------
  /** 中央的树、礼物、长椅让出位置；换局时放回去 */
  _clear() { const W = this.m.world; this.away = W.colliders.filter((c) => ['tree', 'gift', 'bench'].includes(c.k) && Math.hypot(c.x, c.z) < CLEAR); for (const c of this.away) W.remove(c); }
  dispose() { const W = this.m.world; for (const c of this.cols) W.remove(c); for (const t of this.traps) if (t.col) W.remove(t.col); for (const c of this.away) W.add(c); this.cols = []; this.away = []; this.traps = []; }
  get half() { return TOWER.half[this.tower.ext]; }
  /** 塔身和栏杆的碰撞体。栏杆挡人不挡雪球，否则塔下贴墙的打不着 */
  _build() {
    const W = this.m.world, h = this.half, y = TOWER.y, add = (o) => this.cols.push(W.add(o)); for (const c of this.cols) W.remove(c); this.cols = [];
    const put = (lx, lz, o) => add({ ...this.out(lx, lz), yaw: this.turn, lx, lz, mat: 'wood', ...o });   // lx、lz：在塔身上的位置，转动时照它重新摆
    put(0, 0, { type: 'box', hx: h, hz: h, y0: -0.6, y1: y, k: 'tower' });
    for (const s of SIDES) put(s.x * (h - 0.07), s.z * (h - 0.07), { type: 'box', hx: s.x ? 0.07 : h, hz: s.x ? h : 0.07, y0: y, y1: y + TOWER.rail, noShot: true, noCam: true, k: 'rail' });
    this.facs.forEach((f, i) => { if (f) { const q = this._corner(i); put(q.x, q.z, { type: 'cyl', r: 0.36, y0: y, y1: y + 1, noShot: true, noCam: true, k: 'fac' }); } });
  }

  // ---------- 塔身转动：塔上的一切都先按没转动时的位置算，再转过 turn ----------
  /** 塔身上的位置 → 世界坐标 */
  out(x, z) { const s = this._sn, k = this._cs; return { x: x * k + z * s, z: z * k - x * s }; }
  /** 世界坐标 → 塔身上的位置 */
  loc(x, z) { const s = this._sn, k = this._cs; return { x: x * k - z * s, z: x * s + z * k }; }
  /** 离塔墙多远；在平台范围以内为负 */
  wall(x, z) { const l = this.loc(x, z); return Math.max(Math.abs(l.x), Math.abs(l.z)) - this.half; }
  /** 平台范围内离 (x,z) 最近的一点；in 为往里缩多少 */
  inner(x, z, pad = 0) { const l = this.loc(x, z), h = this.half - pad; return this.out(clamp(l.x, -h, h), clamp(l.z, -h, h)); }
  /** 朝 (x,z) 的方向，塔墙离中心多远 */
  edge(x, z) { const l = this.loc(x, z), m = Math.max(Math.abs(l.x), Math.abs(l.z)); return m < 1e-6 ? this.half : (this.half * Math.hypot(l.x, l.z)) / m; }
  /** 第 i 座炮塔正对着的方向 */
  mid(i) { return SIDES[i].yaw + this.turn; }
  /** 把塔身摆到 turn 这个角度，返回转了多少；站在塔上的东西由调用的人带着转 */
  pose(turn) { const d = wrapAngle(turn - this.turn); if (!d) return 0; this.turn = wrapAngle(turn); this._sn = Math.sin(this.turn); this._cs = Math.cos(this.turn); const W = this.m.world; for (const c of this.cols) { const q = this.out(c.lx, c.lz); W.shift(c, q.x, q.z, this.turn); } for (const g of this.guns) g.yaw = wrapAngle(g.yaw + d); return d; }
  /** 跟着塔身转 d：位置绕塔心转，朝向不变，这样瞄准的时候画面是稳的 */
  carry(p, d) { const s = Math.sin(d), k = Math.cos(d), x = p.x; p.x = x * k + p.z * s; p.z = p.z * k - x * s; }
  /** 脚下是不是塔（含跳起来的一瞬间，以及正攀着塔墙往上爬） */
  rides(p) { return (this.on(p) && this.wall(p.x, p.z) < 0.1) || (p.sg && p.sg.wallAt > this.m.time - 0.1); }
  /** 每一步：指挥按左右来转；没有人指挥时，炮手们一起按也能慢慢转 */
  _spin(dt) {
    const T = TOWER.spin, n = this.pushN, u = n ? this.push / n : 0; this.push = this.pushN = 0; let want = -u * T.max * (this.helm >= 0 ? 1 : T.crew);
    if (u) this.goal = null; else if (this.goal !== null) { const d = wrapAngle(this.goal - this.turn); if (Math.abs(d) < 0.01 && Math.abs(this.spin) < 0.1) this.goal = null; else want = clamp(d * 2.4, -T.max, T.max); }
    if (n && u) this.hand = this.helm >= 0 ? this.helm : this.pusher; else if (!this.spin) this.hand = -1;
    this.spin += clamp(want - this.spin, -T.acc * dt, T.acc * dt); if (!want && Math.abs(this.spin) < 0.004) this.spin = 0; this.dturn = this.spin ? this.pose(this.turn + this.spin * dt) : 0;
    if (this.dturn) for (const p of this.m.players) if (p.alive && this.rides(p)) this.carry(p, this.dturn);
  }
  /** 按左右转塔：v 为 -1 到 1，往右为正 */
  _steer(v, p) { this.pushN++; if (p && Math.abs(v) > 0.15) this.pusher = p.id; if (Math.abs(v) > 0.15) this.push += clamp(v, -1, 1); }
  /** 转动的塔角像桨一样，把塔脚的捣蛋鬼甩出去 */
  _fling() {
    const F = TOWER.fling, m = this.m, t = m.time, R = this.sweep + F.reach, s = Math.sign(this.spin), k = this.power(), by = this.hand;
    for (const q of [...this.mobs.list]) {
      if (!q.alive || q.T.boss || q.T.air || q.state !== 'go' || t < q.whirl) continue; const r = Math.hypot(q.x, q.z); if (r > R || r < 0.5) continue;
      const l = this.loc(q.x, q.z), c = Math.PI / 2, a = Math.atan2(l.x, l.z) - c / 2; if (Math.abs(a - Math.round(a / c) * c) > 0.16) continue;
      q.whirl = t + F.every; this.mobs.hurl(q, F.out, F.side * s, F.up, F.stun); m.emit('fling', { id: q.id, x: q.x, y: q.y, z: q.z, s }); this.mobs.hurt(q, F.dmg * k, { by, src: 'whirl', x: q.x, y: q.y + q.hh * 0.5, z: q.z });
    }
  }
  /** 塔檐的积雪滑落：给守塔的人争取一点时间 */
  _slide() {
    const A = TOWER.slide, k = this.power(), y = 0.5; this.slideAt = 0; this.m.emit('slide', { r: this.half + A.r, n: this.slid });
    for (const q of [...this.mobs.list]) if (q.alive && this.wall(q.x, q.z) < A.r) { this.mobs.freeze(q, A.freeze); if (!q.T.boss && !q.T.air && q.state !== 'top') { q.state = 'go'; this.mobs.hurl(q, A.out, 0, A.up, 0.9); } this.mobs.hurt(q, A.dmg * k * (q.T.boss ? 2 : 1), { by: -1, src: 'slide', x: q.x, y: q.y + y, z: q.z }); }
  }

  /** 离 yaw 这个方向最近的那座炮塔转过去要停在哪；一座炮塔都没有时用最近的一面墙 */
  nearTurn(yaw) { let b = this.turn, bd = 9; const any = this.guns.some((g) => g.kind); for (const g of this.guns) if (g.kind || !any) { const d = wrapAngle(yaw - this.mid(g.id)); if (Math.abs(d) < bd) { bd = Math.abs(d); b = this.turn + d; } } return wrapAngle(b); }

  _corner(i) { const h = this.half - 0.62; return { x: i === 0 || i === 3 ? -h : h, z: i < 2 ? -h : h }; }
  facAt(i) { const q = this._corner(i); return this.out(q.x, q.z); }
  gunAt(i) { const s = SIDES[i], h = this.half + GUN.out, q = this.out(s.x * h, s.z * h); q.y = TOWER.y + GUN.up; return q; }
  seatAt(i) { const s = SIDES[i], h = this.half - 0.72, q = this.out(s.x * h, s.z * h); q.y = TOWER.y; return q; }
  on(p) { return p.y > TOWER.y - 0.5; }
  fac(kind) { for (const f of this.facs) if (f && f.kind === kind) return FACS[kind].v[f.lv - 1]; return 0; }

  // ---------- 玩家 ----------
  init(p) {
    p.team = 0; p.tier = 1;
    p.sg = { coins: SIEGE.coins, earned: 0, own: 0b11, lv: 1, core: null, coat: 0, bag: {}, gun: -1, helm: false, itemAt: 0, luck: 0, wallAt: -9, spark: 0, ko: 0, spent: 0, eHeld: false, fHeld: false, upHeld: false };
  }
  /** 完整守住了几波 */
  get kept() { return this.phase === 'build' ? this.wave : this.wave - 1; }
  hpMax(p) { return PLAYER.hp + p.sg.coat * COAT.hp; }
  has(p, slot) { return (p.sg.own & (1 << slot)) !== 0; }
  magOf(p, slot) { return Math.round(armOf(slot).mag * ARM.mag[p.sg.lv - 1]); }
  dmgMul(p) { return ARM.lv[p.sg.lv - 1] * (ARM.base[p.slot] ?? 1) * towerDmg(this.tower.lv); }
  power() { return 1 + TRAP.lv * (this.tower.lv - 1); }
  humans() { return this.m.rules.crew || this.m.players.filter((p) => !p.bot && !p.gone).length || 1; }
  /** 出生在塔上，朝着自己那一边 */
  place(p) { const n = this.m.players.length, a = (p.id / n) * Math.PI * 2, r = n > 1 ? 1.7 : 1.2; p.x = p.px = -Math.sin(a) * r; p.z = p.pz = -Math.cos(a) * r; p.y = p.py = TOWER.y; p.yaw = a; }
  onSpawn(p) { p.hp = this.hpMax(p); p.slot = p.tier; for (let i = 1; i < 7; i++) if (this.has(p, i)) p.mag[i] = this.magOf(p, i); p.snow = Math.max(p.snow, 60); }

  /** 移动之前：炮手和指挥定在原位；贴着塔墙按住跳就能爬回来 */
  pre(p, c, dt) {
    const S = p.sg;
    if (S.gun >= 0 || S.helm) { const s = S.helm ? { x: 0, z: 0 } : this.seatAt(S.gun); p.x += (s.x - p.x) * Math.min(1, 14 * dt); p.z += (s.z - p.z) * Math.min(1, 14 * dt); p.vx = p.vz = 0; return; }
    const top = TOWER.y + TOWER.rail; if (c.jump && p.y < top + 0.05 && p.y > -1) { const l = this.loc(p.x, p.z), ax = Math.abs(l.x), az = Math.abs(l.z), w = Math.max(ax, az) - this.half; if (w > 0 && w < PLAYER.radius + 0.3 && Math.min(ax, az) < this.half) { p.vy = 3.6; p.grounded = false; S.wallAt = this.m.time; const k = p.y > TOWER.y - 0.2 ? 3 : 0.6, v = this.loc(p.vx, p.vz); if (ax > az) v.x = -Math.sign(l.x) * k; else v.z = -Math.sign(l.z) * k; const o = this.out(v.x, v.z); p.vx = o.x; p.vz = o.z; } }
  }

  /** 站在塔上回雪；有暖炉就回暖 */
  mend(p, dt) {
    const T = this.tower, max = this.hpMax(p); if (this.on(p)) { const v = towerAt(TOWER.snow, T.lv) * (1 + this.fac('maker')); p.snow = Math.min(SNOW.max, p.snow + v * dt); }
    if (p.hp < max) { let h = p.nearFire ? 14 : 0; if (this.on(p)) h += this.fac('stove'); if (this.m.time - p.hurtAt > PLAYER.regenDelay) h += PLAYER.regen * (this.phase === 'build' ? 3 : 1); p.hp = Math.min(max, p.hp + h * dt); }
  }

  /** 上下炮塔、指挥、开炮。返回 true 表示这一步不再处理手里的武器 */
  act(p, c, dt) {
    const S = p.sg, press = c.collect && !S.eHeld, fire = c.fire && !S.fHeld, up = c.upgrade && !S.upHeld, jump = c.jump && !S.jHeld; S.eHeld = c.collect; S.fHeld = c.fire; S.upHeld = c.upgrade; S.jHeld = c.jump; p.upHeld = true;
    if (S.gun >= 0 || S.helm) { if (press || jump || !this.on(p)) { this.leave(p); return true; } }
    else if (press && this.on(p)) { const t = this.spot(p); if (t) { this._enter(p, t); return true; } }
    if (S.gun >= 0) { p.charging = false; p.reloading = 0; if (this.helm < 0) this._steer(c.mx, p); this._manned(this.guns[S.gun], p, c, dt); return true; }
    if (S.helm) {
      p.charging = false; p.reloading = 0; this._steer(c.mx, p); if (up) { this.goal = this.nearTurn(p.yaw); this.m.emit('bear', { p: p.id, to: this.goal }); }
      if (fire) { const q = this._pick(p); this.focus = q ? q.id : -1; this.m.emit('mark', { p: p.id, id: this.focus }); } return true;
    }
    return false;
  }
  /** 身边能用的位置：{gun:i} 或 {helm:true} */
  spot(p) {
    let best = null, bd = 1.45; if (!this.on(p)) return null; for (const g of this.guns) if (g.kind && g.by < 0) { const s = this.seatAt(g.id), d = Math.hypot(s.x - p.x, s.z - p.z); if (d < bd) { bd = d; best = { gun: g.id }; } }
    if (this.helm < 0 && Math.hypot(p.x, p.z) < Math.min(1.25, bd)) best = { helm: true }; return best;
  }
  _enter(p, t) { const S = p.sg; this.m._stopCollect(p); p.charging = false; p.charge = 0; p.reloading = 0; if (t.helm) { S.helm = true; this.helm = p.id; } else { S.gun = t.gun; this.guns[t.gun].by = p.id; this.guns[t.gun].target = -1; } this.m.emit('man', { p: p.id, gun: t.helm ? -1 : t.gun, on: true }); }
  leave(p) { const S = p.sg; if (S.gun < 0 && !S.helm) return; const i = S.gun; if (S.gun >= 0) { this.guns[S.gun].by = -1; this.guns[S.gun].on = false; } if (S.helm) this.helm = -1; S.gun = -1; S.helm = false; p.cool = Math.max(p.cool, 0.25); this.m.emit('man', { p: p.id, gun: i, on: false }); }
  /** 准星附近的捣蛋鬼 */
  _pick(p) { let best = null, bs = 0.16; const ex = p.x, ey = p.y + PLAYER.eye, ez = p.z, dx = p.ax - ex, dy = p.ay - ey, dz = p.az - ez, l = Math.hypot(dx, dy, dz) || 1; for (const q of this.mobs.list) { const x = q.x - ex, y = q.y + q.hh * 0.5 - ey, z = q.z - ez, d = Math.hypot(x, y, z) || 1, a = Math.acos(clamp((x * dx + y * dy + z * dz) / (d * l), -1, 1)) - Math.min(0.12, q.r / d); if (a < bs) { bs = a; best = q; } } return best; }

  // ---------- 炮塔 ----------
  range(G) { return G.range * (1 + this.fac('scope')); }
  gunDmg(g, manned) { return GUNS[g.kind].dmg * GUN.lv[g.lv - 1] * towerDmg(this.tower.lv) * (manned ? GUN.man : GUN.auto.dmg); }
  /** 打到 (tx,ty,tz) 需要的初速度；臼炮用固定仰角的抛物线 */
  _launch(G, from, tx, ty, tz, out) {
    if (G.id === 'beam') { const x = tx - from.x, y = ty - from.y, z = tz - from.z, l = (Math.hypot(x, y, z) || 1) / 200; out.x = x / l; out.y = y / l; out.z = z / l; return out; }
    if (G.id !== 'mortar') return this.m.solve(from, tx, ty, tz, G.speed, G.gravity, out);
    let dx = tx - from.x, dz = tz - from.z, d = Math.hypot(dx, dz) || 0.01; const far = this.range(G), k = clamp(d, G.min, far) / d; dx *= k; dz *= k; d *= k; const c = 0.766, t = 0.839, v = Math.sqrt((G.gravity * d * d) / (2 * c * c * Math.max(1, d * t - (ty - from.y))));
    out.x = (dx / d) * c * v; out.y = 0.643 * v; out.z = (dz / d) * c * v; return out;
  }
  _turn(g, v, dt, rate) {
    const w = Math.atan2(-v.x, -v.z), p = Math.atan2(v.y, Math.hypot(v.x, v.z)), mid = this.mid(g.id), rel = wrapAngle(w - mid), y = mid + clamp(rel, -GUN.arc, GUN.arc), dy = wrapAngle(y - g.yaw), dp = clamp(p, GUN.pitch[0], GUN.pitch[1]) - g.pitch; g.yaw = wrapAngle(g.yaw + clamp(dy, -rate * dt, rate * dt)); g.pitch += clamp(dp, -rate * dt, rate * dt); return Math.hypot(wrapAngle(w - g.yaw), p - g.pitch);
  }
  _manned(g, p, c, dt) {
    const G = GUNS[g.kind], from = this.gunAt(g.id), v = this._launch(G, from, p.ax, p.ay, p.az, {}); this._turn(g, v, dt, GUN.turn * (this.helm >= 0 ? GUN.helm : 1)); g.v = Math.hypot(v.x, v.y, v.z);
    g.on = c.fire && this.m.time >= g.over; if (g.on) this._shoot(g, G, p, 1);
  }
  _auto(g, dt) {
    const m = this.m, G = GUNS[g.kind], A = GUN.auto, t = m.time, from = this.gunAt(g.id); g.on = false;
    if (t >= g.think) { g.think = t + A.react * (0.85 + m.rng() * 0.3); const q = this._target(g, G, from); const id = q ? q.id : -1; if (id !== g.target) { g.target = id; g.hold = t + A.react * 0.6; } g.ex = (m.rng() + m.rng() - 1) * A.err * 1.6; g.ey = (m.rng() + m.rng() - 1) * A.err; }
    const q = g.target >= 0 ? this.mobs.get(g.target) : null; if (!q) { g.pitch += (0 - g.pitch) * Math.min(1, 2 * dt); const w = this.mid(g.id); g.yaw = wrapAngle(g.yaw + clamp(wrapAngle(w - g.yaw), -A.turn * 0.5 * dt, A.turn * 0.5 * dt)); return; }
    const d = Math.hypot(q.x - from.x, q.z - from.z), T = G.id === 'beam' ? 0 : G.id === 'mortar' ? 0.9 + d * 0.026 : d / G.speed, k = T * A.lead, v = this._launch(G, from, q.x + q.vx * k + (g.ex || 0) * d, q.y + (G.id === 'mortar' ? 0.2 : q.hh * 0.5) + (g.ey || 0) * d, q.z + q.vz * k - (g.ex || 0) * d, {});
    g.v = Math.hypot(v.x, v.y, v.z); const off = this._turn(g, v, dt, A.turn * (this.helm >= 0 ? GUN.helm : 1)); if (g.heat > 0.85) g.rest = true; if (g.heat < 0.25) g.rest = false;
    if (off < 0.09 && t >= g.hold && t >= g.over && !g.rest) { g.on = true; this._shoot(g, G, null, G.auto); }
  }
  /** 托管时挑目标：先打被标记的，再打离塔近的；每座炮塔只管自己转得到、看得见的 */
  _target(g, G, from) {
    let best = null, bs = Infinity; const R = this.range(G), mid = this.mid(g.id);
    for (const q of this.mobs.list) {
      if (q.T.air && !G.air) continue; const dx = q.x - from.x, dz = q.z - from.z, d = Math.hypot(dx, dz), y = q.y + q.hh * 0.5; if (d > R || (G.min && d < G.min)) continue; if (Math.abs(wrapAngle(Math.atan2(-dx, -dz) - mid)) > GUN.arc) continue;
      if (-(y - from.y) > Math.tan(-GUN.pitch[0]) * d) continue; let s = d + (q.id === g.target ? -3 : 0) - (q.id === this.focus ? 60 : 0) - (q.state === 'climb' ? 5 : 0) + (q.T.id === 'shield' && G.id === 'hail' ? 8 : 0); if (s >= bs) continue;
      if (G.id !== 'mortar' && !this.m.world.clear(from.x, from.y, from.z, q.x, y, q.z)) continue; bs = s; best = q;
    } return best;
  }
  _shoot(g, G, p, rate) {
    const m = this.m, t = m.time; if (g.cool > 0) return; g.cool += G.every / (rate * (1 + this.fac('flag'))); g.heat += G.heat; g.shotAt = t; if (g.heat >= 1) { g.heat = 1; g.over = t + GUN.over; m.emit('overheat', { gun: g.id }); }
    const from = this.gunAt(g.id), cp = Math.cos(g.pitch); let dx = -Math.sin(g.yaw) * cp, dy = Math.sin(g.pitch), dz = -Math.cos(g.yaw) * cp; const by = p ? p.id : -1; if (p) p.stats.shots++;
    if (G.id === 'beam') { this._beam(g, G, from, dx, dy, dz, by); return; }
    const sp = g.v || G.speed, s = G.spread; dx += (m.rng() - 0.5) * 2 * s; dy += (m.rng() - 0.5) * 2 * s; dz += (m.rng() - 0.5) * 2 * s; const x = from.x + dx * 0.7, y = from.y + dy * 0.7, z = from.z + dz * 0.7;
    const q = { id: m._pid++, owner: by, gun: g.id, slot: G.slot, x, y, z, px: x, py: y, pz: z, vx: dx * sp, vy: dy * sp, vz: dz * sp, g: G.gravity, r: G.id === 'mortar' ? 0.3 : 0.1, born: t, dmg: this.gunDmg(g, !!p), charge: 0, lag: p ? p.cmd.lag || 0 : 0 }; m.projectiles.push(q);
    m.emit('gunFire', { id: q.id, gun: g.id, p: by, slot: G.slot, x, y, z, vx: q.vx, vy: q.vy, vz: q.vz });
  }
  _beam(g, G, from, dx, dy, dz, by) {
    const m = this.m, R = this.range(G), w = m.world.raycast(from.x, from.y, from.z, dx, dy, dz, R, { shot: true }), l = w ? w.t : R, h = this.mobs.sweep(from.x, from.y, from.z, dx * l, dy * l, dz * l, 0.28, by >= 0 ? m.players[by].cmd.lag || 0 : 0), end = h ? h.t * l : l, src = by >= 0 ? 'gun' : 'auto';
    g.len = end; g.links = []; if (!h) return; const d = this.gunDmg(g, by >= 0) * G.every, seen = new Set([h.q]); let c = h.q, k = 1; const mark = (q) => (by >= 0 && q.id === this.focus ? GUN.mark : 1); if (by >= 0) m.players[by].stats.hits++;
    const x = from.x + dx * end, y = from.y + dy * end, z = from.z + dz * end; this.mobs.hurt(c, d * mark(c), { by, src, x, y, z, dx, dz, gun: g.id }); this.mobs.chill(c, G.chill * G.every * 3, by);
    for (let i = 0; i < G.chain[g.lv - 1]; i++) { let b = null, bd = 4.6; for (const o of this.mobs.list) if (o.alive && !seen.has(o)) { const e = Math.hypot(o.x - c.x, o.y - c.y, o.z - c.z); if (e < bd) { bd = e; b = o; } } if (!b) break; seen.add(b); c = b; k *= 0.7; g.links.push(b.id); this.mobs.hurt(b, d * k, { by, src, x: b.x, y: b.y + 0.9, z: b.z }); this.mobs.chill(b, G.chill * G.every * 3 * k, by); }
  }

  // ---------- 弹体：这个模式里全部弹体都在这里飞 ----------
  fly(dt) {
    const m = this.m, L = m.projectiles, W = m.world;
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i]; q.px = q.x; q.py = q.y; q.pz = q.z;
      if (q.slot === SLOT_NADE && !q.foe) { if (!q.rest && !q.bump) { const h = this.mobs.sweep(q.x, q.y, q.z, q.vx * dt, q.vy * dt, q.vz * dt, q.r, q.lag); if (h) { q.bump = true; q.vx *= -0.12; q.vz *= -0.12; q.vy = Math.min(q.vy, 0); m.emit('bounce', { id: q.id, x: q.x, y: q.y, z: q.z, v: 5, mat: 'player' }); } } m._nade(q, i, dt); continue; }
      const dx = q.vx * dt, dy = q.vy * dt - 0.5 * q.g * dt * dt, dz = q.vz * dt, l = Math.hypot(dx, dy, dz) || 1e-6, ux = dx / l, uy = dy / l, uz = dz / l; q.vy -= q.g * dt;
      const wall = W.raycast(q.x, q.y, q.z, ux, uy, uz, l, { shot: true }); let best = wall ? wall.t : l, mob = null, man = null;
      if (q.foe) { for (const v of m.players) if (v.alive) { const t = cyl(q, dx, dy, dz, v, PLAYER.radius + q.r, PLAYER.height); if (t >= 0 && t * l < best) { best = t * l; man = v; } } } else { const h = this.mobs.sweep(q.x, q.y, q.z, dx, dy, dz, q.r + 0.04, q.lag); if (h && h.t * l < best) { best = h.t * l; mob = h.q; } }
      const done = mob || man || wall || m.time - q.born > 6 || q.y < -20; q.x += done ? ux * best : dx; q.y += done ? uy * best : dy; q.z += done ? uz * best : dz; if (!done) continue; L.splice(i, 1);
      const col = !mob && !man && wall ? wall.collider : null, hit = mob || man;
      m.emit('impact', { id: q.id, owner: q.owner, slot: q.slot, foe: !!q.foe, x: q.x, y: q.y, z: q.z, nx: hit ? -ux : wall ? wall.nx : 0, ny: hit ? -uy : wall ? wall.ny : 1, nz: hit ? -uz : wall ? wall.nz : 0, dx: ux, dy: uy, dz: uz, mat: hit ? 'player' : col ? col.mat || 'wood' : wall ? W.surfaceAt(q.x, q.z) : 'air', target: man ? man.id : -1, mob: mob ? mob.id : -1, charge: q.charge || 0 });
      if (q.foe) { this._foeLand(q, man, col); continue; }
      if (col && col.prop !== undefined) m._hitProp(col.prop, q.dmg, q.owner);
      if (q.gun !== undefined) this._gunLand(q, mob, ux, uz); else this._armLand(q, mob, wall, ux, uy, uz);
    }
  }
  _foeLand(q, man, col) {
    const m = this.m, src = this.mobs.get(q.foe) || q;
    if (q.splash) { m.emit('explode', { x: q.x, y: q.y, z: q.z, r: q.splash, owner: -1, kind: 'big', foe: true }); for (const p of m.players) if (p.alive) { const d = Math.hypot(p.x - q.x, p.y + 0.8 - q.y, p.z - q.z); if (d < q.splash + 0.4) { this.hurt(p, q.hurtD * this.level.dmg * (1 - (d / (q.splash + 0.4)) * 0.6), src); p.vx += ((p.x - q.x) / (d || 1)) * 4; p.vz += ((p.z - q.z) / (d || 1)) * 4; } } }
    if (man && !q.splash) this.hurt(man, q.dmg * 0.8, src); else if ((col && (col.k === 'tower' || col.k === 'fac')) || (q.splash && this.wall(q.x, q.z) < 1)) this.damage(q.dmg, q.x, q.y, q.z, src);
  }
  _gunLand(q, mob, ux, uz) {
    const g = this.guns[q.gun], man = q.owner >= 0, src = man ? 'gun' : 'auto', k = (o) => (man && o.id === this.focus ? GUN.mark : 1), M = this.mobs;
    if (q.slot === GUNS.mortar.slot) { const R = GUNS.mortar.splash * (1 + 0.08 * ((g.lv || 1) - 1)); this.m.emit('explode', { x: q.x, y: q.y, z: q.z, r: R, owner: q.owner, kind: 'mortar' }); const n = this.blast(q.x, q.y, q.z, R, (o) => q.dmg * k(o), q.owner, src, 5); if (n && man) this.m.players[q.owner].stats.hits++; return; }
    if (!mob) return; const head = man && q.y - M.past(mob, q.lag).y > mob.headY; if (man) this.m.players[q.owner].stats.hits++; M.hurt(mob, q.dmg * k(mob) * (head ? 1.35 : 1), { by: q.owner, src, x: q.x, y: q.y, z: q.z, dx: ux, dz: uz, head });
  }
  _armLand(q, mob, wall, ux, uy, uz) {
    const m = this.m, p = m.players[q.owner], w = armOf(q.slot), M = this.mobs, k = mob && mob.id === this.focus ? GUN.mark : 1; let hits = 0;
    if (mob) { const head = q.y - M.past(mob, q.lag).y > mob.headY, hk = head ? w.headMul + this.fac('scope') : 1; if (M.hurt(mob, q.dmg * k * hk, { by: p.id, src: 'arm', x: q.x, y: q.y, z: q.z, dx: ux, dz: uz, head: head && w.headMul > 1 })) { hits++; if (!mob.T.boss) { mob.vx += ux * w.knock; mob.vz += uz * w.knock; } this.touch(p, mob, q.dmg); } }
    if (w.splash) hits += this.splash(q, w, mob, wall, ux, uy, uz); if (hits) p.stats.hits++;
  }
  /** 手里武器的爆炸（火箭筒、榴弹）。不伤自己，也不推自己 */
  splash(q, w, direct, wall) {
    const m = this.m, p = m.players[q.owner], k = q.dmg > 0 && w.dmg ? q.dmg / w.dmg : ARM.lv[p.sg.lv - 1] * (ARM.base[q.slot] ?? 1) * towerDmg(this.tower.lv); m.emit('explode', { x: q.x, y: q.y, z: q.z, r: w.splashRadius, owner: q.owner, kind: w.kind }); m._noise(q.owner, q.x, q.z, w.noise);
    const y = q.y + (wall ? wall.ny * 0.15 : 0.1); let n = 0; for (const o of [...this.mobs.list]) { if (!o.alive) continue; const cy = o.y + o.hh * 0.5, dx = o.x - q.x, dz = o.z - q.z, d = Math.max(0, Math.hypot(dx, cy - q.y, dz) - o.r); if (d > w.splashRadius) continue; if (o !== direct && !m.world.clear(q.x, y, q.z, o.x, cy, o.z)) continue; const f = 1 - d / w.splashRadius, dmg = (w.splashMin + (w.splash - w.splashMin) * f) * k; if (this.mobs.hurt(o, dmg * (o.id === this.focus ? GUN.mark : 1), { by: p.id, src: 'arm', x: o.x, y: cy, z: o.z, blast: true })) n++; if (o.alive && !o.T.boss && !o.T.air) { const h = Math.hypot(dx, dz) || 1; o.vx += (dx / h) * w.knock * f; o.vz += (dz / h) * w.knock * f; o.vy += w.knock * 0.3 * f; o.grounded = false; if (o.state === 'climb') { o.state = 'go'; o.node = -1; } } if (o.alive) this.touch(p, o, dmg); }
    for (const pr of m.props) if (!pr.broken && Math.hypot(pr.x - q.x, pr.z - q.z) < w.splashRadius) m._hitProp(pr.id, w.splash, q.owner); return n;
  }
  /** 雪芯：打中之后附带的效果 */
  touch(p, q, dmg) {
    const c = p.sg.core, M = this.mobs, k = dmg / 20; if (!c || !q.alive) return; if (c === 'frost') M.chill(q, 15 * Math.min(3, k / ARM.lv[p.sg.lv - 1]), p.id); else if (c === 'ember') M.ignite(q, p.id, 5 * this.power() * ARM.lv[p.sg.lv - 1]); else if ((p.sg.spark += k / ARM.lv[p.sg.lv - 1]) >= 4) { p.sg.spark = 0; M.zap(q, MIX.zap * ARM.lv[p.sg.lv - 1], MIX.zapN, p.id); }
  }
  /** 对捣蛋鬼的范围伤害 */
  blast(x, y, z, r, dmg, by, src, push = 6) {
    let n = 0; for (const o of [...this.mobs.list]) if (o.alive) { const dx = o.x - x, dz = o.z - z, d = Math.max(0, Math.hypot(dx, o.y + o.hh * 0.5 - y, dz) - o.r); if (d > r) continue; const f = 1 - (d / r) * 0.55; this.mobs.hurt(o, dmg(o) * f, { by, src, x: o.x, y: o.y + o.hh * 0.5, z: o.z, blast: true }); n++; if (o.alive && !o.T.boss && !o.T.air) { const h = Math.hypot(dx, dz) || 1; o.vx += (dx / h) * push * f; o.vz += (dz / h) * push * f; } } return n;
  }

  // ---------- 捣蛋鬼打过来 ----------
  toss(q, from, tx, ty, tz, speed, g, o) { const m = this.m, v = m.solve(from, tx, ty, tz, speed, g, {}); const b = { id: m._pid++, owner: -1, foe: q.id, slot: o.splash ? FOE_BIG : FOE, x: from.x, y: from.y, z: from.z, px: from.x, py: from.y, pz: from.z, vx: v.x, vy: v.y, vz: v.z, g, r: o.r, born: m.time, dmg: o.dmg, splash: o.splash || 0, hurtD: o.hurt || 0, charge: 0 }; m.projectiles.push(b); m.emit('foeToss', { id: b.id, mob: q.id, slot: b.slot, x: b.x, y: b.y, z: b.z, vx: v.x, vy: v.y, vz: v.z, g, r: o.r }); }
  damage(d, x, y, z) { const T = this.tower, m = this.m; if (m.state !== 'playing') return; T.hp -= d; const A = TOWER.slide.at; if (T.hp > 0 && this.slid < A.length && T.hp < T.hpMax * A[this.slid]) { this.slid++; this.slideAt = m.time; } this.sum.taken += d; m.emit('towerHit', { dmg: Math.round(d), x, y, z, hp: Math.max(0, T.hp) }); if (T.hp <= 0) { T.hp = 0; this.phase = 'over'; m.emit('fall', { wave: this.wave }); m._end(-1); } }
  hurt(p, d, q) {
    const m = this.m; if (!p.alive || m.state !== 'playing') return; if (m.time < p.protectUntil) return; let left = d; if (p.shield > 0) { const s = Math.min(p.shield, left); p.shield -= s; left -= s; if (p.shield <= 0) m.emit('shieldBreak', { p: p.id }); }
    p.hp -= left; p.hurtAt = m.time; p.snowed = Math.min(1, p.snowed + d / 70); m.emit('foeHit', { victim: p.id, dmg: d, mob: q && q.T ? q.id : -1, x: q ? q.x : 0, y: q ? q.y : 0, z: q ? q.z : 0, ko: p.hp <= 0 }); if (p.hp <= 0) this._downed(p, q);
  }
  _downed(p, q) { const m = this.m, w = this.phase === 'build' ? 2 : SIEGE.down(this.wave) / (1 + this.fac('stove') / 14); this.leave(p); m._stopCollect(p); p.hp = 0; p.alive = false; p.charging = false; p.reloading = 0; p.respawnAt = m.time + w; p.stats.down++; m.emit('downed', { p: p.id, wait: w, kind: q && q.T ? q.kind : -1 }); }
  /** 巨人砸塔：塔掉耐久，附近的人被震开，那一边的炮塔停一会儿 */
  slam(q, x, z) {
    const M = MOB.slam, m = this.m; m.emit('slam', { id: q.id, x, y: TOWER.y, z, r: M.r }); this.damage(q.dmg, x, TOWER.y * 0.7, z, q); for (const p of m.players) if (p.alive && this.on(p)) { const dx = p.x - x, dz = p.z - z, d = Math.hypot(dx, dz) || 0.1; if (d < M.r) { this.leave(p); this.hurt(p, M.hurt * this.level.dmg * (1 - (d / M.r) * 0.5), q); p.vx -= (p.x / (Math.hypot(p.x, p.z) || 1)) * M.push * 0.5; p.vz -= (p.z / (Math.hypot(p.x, p.z) || 1)) * M.push * 0.5; p.vy = Math.max(p.vy, 3.5); p.grounded = false; } }
    for (const g of this.guns) if (g.kind) { const s = this.seatAt(g.id); if (Math.hypot(s.x - x, s.z - z) < 3) { g.over = Math.max(g.over, m.time + 2.5); m.emit('overheat', { gun: g.id, hit: true }); } }
  }
  /** 飞艇齐射：先亮出落点 */
  salvo(q) { const S = MOB.salvo, m = this.m, up = m.players.filter((p) => p.alive && this.on(p)); for (let i = 0; i < S.n; i++) { const p = i < up.length + 1 && up.length ? m.rng.pick(up) : null, h = this.half - 0.3, { x, z } = p ? this.inner(p.x + p.vx * 0.6, p.z + p.vz * 0.6, 0.3) : this.out(m.rng.range(-h, h), m.rng.range(-h, h)); this.shells.push({ at: m.time + S.warn + i * 0.16, x, y: TOWER.y, z, r: S.r, dmg: q.dmg, hurt: S.hurt * this.level.dmg, foe: q.id, by: -1 }); m.emit('warn', { x, y: TOWER.y, z, r: S.r, wait: S.warn + i * 0.16, fx: q.x, fy: q.y, fz: q.z }); } }
  crush(q) { for (const t of [...this.traps]) if (t.kind === 'wall' && Math.hypot(t.x - q.x, t.z - q.z) < q.r + 1.3) this.hitWall(t.id, 9999); }
  /** 站在塔上、离 (x,z) 最近的人；塔上没人时找地面上的 */
  nearest(x, z, r) { let b = null, bd = r; for (const p of this.m.players) if (p.alive) { const d = Math.hypot(p.x - x, p.z - z) + (this.on(p) ? 0 : 4); if (d < bd) { bd = d; b = p; } } return b; }
  tally(src, d) { this.sum[src] = (this.sum[src] || 0) + d; }

  // ---------- 金币 ----------
  earn(p, n) { if (!p || p.gone || n <= 0) return; let v = n * (1 + this.fac('bell')); if (p.sg.luck > this.m.time) v *= 2; p.sg.coins += v; p.sg.earned += v; this.sum.coins += v; }
  reward(q, o) {
    const m = this.m, t = m.time, c = q.T.coin * (1 + Math.min(0.6, 0.02 * (this.wave - 1))) * (q.T.boss ? 1 : this.tough), P = m.players; this.sum.kos++;
    if (o.by >= 0) { const p = P[o.by]; p.stats.ko++; p.sg.ko++; p.streak++; p.stats.best = Math.max(p.stats.best, p.streak); }
    if (q.T.boss) { for (const p of P) this.earn(p, c); return; }
    if (o.by < 0) { const here = this.here(); for (const p of here) this.earn(p, c / here.length); return; }
    this.earn(P[o.by], c); for (const p of P) { if (p.id === o.by) continue; const r = q.by.get(p.id); if ((r && t - r.t < 8 && r.d > q.hpMax * 0.2) || (this.helm === p.id && o.src === 'gun')) { this.earn(p, c * SIEGE.assist); p.stats.assist++; } }
  }

  // ---------- 共建 ----------
  share(c) { return five(c * (1 + SIEGE.share * (this.crew - 1))); }
  /** 共建项目的价格与能不能做。key：lv | ext | gun:i:kind | up:i | fac:i:kind | facup:i */
  quote(key) {
    const [k, a, b] = key.split(':'), i = +a, T = this.tower, no = (why) => ({ cost: 0, ok: false, why });
    if (k === 'lv') return { cost: this.share(towerCost(T.lv + 1)), ok: true };
    if (k === 'ext') return T.ext < TOWER.half.length - 1 ? { cost: this.share(TOWER.ext[T.ext + 1]), ok: true } : no('max');
    if (k === 'gun') { const g = this.guns[i]; return !g || !Object.hasOwn(GUNS, b) ? no('bad') : g.kind ? no('taken') : { cost: this.share(GUNS[b].cost), ok: true }; }
    if (k === 'up') { const g = this.guns[i]; if (!g || !g.kind) return no('bad'); if (g.lv >= GUN.lv.length) return no('max'); const cost = this.share(GUNS[g.kind].up[g.lv]); return g.lv >= towerAt(TOWER.guns, T.lv) ? { cost, ok: false, why: 'tower' } : { cost, ok: true }; }
    if (k === 'fac') { if (!Object.hasOwn(FACS, b) || !(i >= 0 && i < TOWER.slots[T.ext])) return no('slot'); if (this.facs[i]) return no('taken'); if (this.facs.some((f) => f && f.kind === b)) return no('dup'); return { cost: this.share(FACS[b].cost[0]), ok: true }; }
    if (k === 'facup') { const f = this.facs[i]; return !f ? no('bad') : f.lv >= 3 ? no('max') : { cost: this.share(FACS[f.kind].cost[f.lv]), ok: true }; }
    return no('bad');
  }
  _done(key) {
    const [k, a, b] = key.split(':'), i = +a, T = this.tower, F = this.fund[key]; delete this.fund[key]; const paid = F.sum;
    if (k === 'lv') { T.lv++; this._cap(); } else if (k === 'ext') { T.ext++; this._cap(); this._build(); this._sweep(); }
    else if (k === 'gun') { const g = this.guns[i]; g.kind = b; g.lv = 1; g.paid = paid; g.heat = 0; g.over = 0; this._refund('gun:' + i + ':'); } else if (k === 'up') { const g = this.guns[i]; g.lv++; g.paid += paid; }
    else if (k === 'fac') { this.facs[i] = { kind: b, lv: 1, paid }; this._build(); this._refund('fac:' + i + ':'); for (const key of Object.keys(this.fund)) if (key.startsWith('fac:') && key.endsWith(':' + b)) this._refund(key); } else if (k === 'facup') { this.facs[i].lv++; this.facs[i].paid += paid; }
    this.m.emit('built', { key, n: k === 'lv' ? T.lv : k === 'ext' ? T.ext : k === 'gun' ? 1 : k === 'up' ? this.guns[i].lv : this.facs[i].lv });
  }
  /** 人数变了价格也会变：已经凑够的直接完成 */
  _settle() { for (const k of Object.keys(this.fund)) { const q = this.quote(k); if (!q.ok) this._refund(k); else if (this.fund[k].sum >= q.cost - 0.01) this._done(k); } }
  _refund(pre) { for (const k of Object.keys(this.fund)) if (k.startsWith(pre)) { const F = this.fund[k]; for (const id in F.by) this.m.players[id].sg.coins += F.by[id]; delete this.fund[k]; } }
  _cap() { const T = this.tower, max = Math.round(towerHp(T.lv) * (1 + TOWER.extHp * T.ext)); T.hp += Math.max(0, max - T.hpMax); T.hpMax = max; }
  /** 塔身转动时四个角扫过的圈子有多大 */
  get sweep() { return this.half * Math.SQRT2; }
  /** 扩建以后：人和设施跟着往外挪，会被塔角扫到的陷阱退钱 */
  _sweep() { for (const t of [...this.traps]) if (Math.hypot(t.x, t.z) - this.sweep < 0.3) { const p = this.m.players[t.by]; if (p) p.sg.coins += TRAPS[t.kind].cost; this._drop(t); } }

  /**
   * 玩家的一次操作。o.k：fund（共建）/ fix / sell / arm / armlv / core / coat / trap / item / use / ready
   * 返回空字符串表示成功，否则是原因：coins 钱不够 | phase 要等这一波打完 | max | tower 要先升塔 | full | far | spot | cool | ...
   */
  order(pid, o) {
    const m = this.m, p = m.players[pid]; if (!p || p.gone || !o || m.state !== 'playing') return 'bad'; const why = this._order(p, o) || ''; if (why) m.emit('deny', { p: pid, why, k: String(o.k).slice(0, 12) }); return why;
  }
  _order(p, o) {
    const m = this.m, S = p.sg, build = this.phase === 'build', T = this.tower, pay = (c) => { if (S.coins + 1e-6 < c) return false; S.coins -= c; S.spent += c; return true; };
    switch (o.k) {
      case 'ready': if (!build) return 'phase'; if (o.on === false) this.ready.delete(p.id); else this.ready.add(p.id); m.emit('ready', { p: p.id, on: this.ready.has(p.id) }); return '';
      case 'fund': {
        if (!build) return 'phase'; const key = String(o.key); if (!KEY.test(key)) return 'bad'; const q = this.quote(key); if (!q.ok) return q.why; const F = this.fund[key] || { sum: 0, by: {} }, left = q.cost - F.sum, n = Math.min(left, o.all || this.crew === 1 ? left : SIEGE.step);
        if (S.coins + 1e-6 < n) { if (!o.all || S.coins < 1) return 'coins'; } const v = Math.min(n, Math.floor(S.coins)); if (v <= 0) return 'coins'; pay(v); F.sum += v; F.by[p.id] = (F.by[p.id] || 0) + v; this.fund[key] = F; m.emit('fund', { p: p.id, key, n: v, sum: F.sum, cost: q.cost }); if (F.sum >= q.cost - 0.01) this._done(key); return '';
      }
      case 'fix': { if (!build) return 'phase'; const need = T.hpMax - T.hp; if (need < 1) return 'max'; const c = Math.min(Math.floor(S.coins), Math.ceil(need / TOWER.fix), o.all ? 1e9 : SIEGE.step); if (c <= 0) return 'coins'; pay(c); T.hp = Math.min(T.hpMax, T.hp + c * TOWER.fix); m.emit('fix', { p: p.id, n: c, hp: T.hp }); return ''; }
      case 'sell': { if (!build) return 'phase'; const i = o.i | 0, f = o.what === 'gun' ? this.guns[i] : this.facs[i]; if (!f || !f.kind) return 'bad'; const back = f.paid * 0.7, here = this.here(); for (const v of here) v.sg.coins += back / here.length; if (o.what === 'gun') { if (f.by >= 0) this.leave(m.players[f.by]); this._refund('up:' + i); f.kind = null; f.lv = 0; f.paid = 0; } else { this._refund('facup:' + i); this.facs[i] = null; this._build(); } m.emit('sold', { p: p.id, what: o.what, i, n: Math.round(back) }); return ''; }
      case 'arm': { const s = o.slot | 0; if (!ARMS[s]) return 'bad'; if (this.has(p, s)) return 'max'; if (!pay(ARMS[s].cost)) return 'coins'; S.own |= 1 << s; if (s < 4) p.tier = Math.max(p.tier, s); p.mag[s] = this.magOf(p, s); if (p.alive && S.gun < 0 && !S.helm) m._switch(p, s); m.emit('bought', { p: p.id, what: 'arm', id: s }); return ''; }
      case 'armlv': { if (S.lv >= ARM.lv.length) return 'max'; if (S.lv >= towerAt(TOWER.arms, T.lv)) return 'tower'; if (!pay(ARM.up[S.lv])) return 'coins'; S.lv++; m.emit('bought', { p: p.id, what: 'armlv', id: S.lv }); return ''; }
      case 'core': if (!Object.hasOwn(CORES, o.id)) return 'bad'; if (S.core === o.id) return 'max'; if (!pay(CORES[o.id].cost)) return 'coins'; S.core = o.id; m.emit('bought', { p: p.id, what: 'core', id: o.id }); return '';
      case 'coat': if (S.coat >= COAT.cost.length) return 'max'; if (!pay(COAT.cost[S.coat])) return 'coins'; S.coat++; p.hp += COAT.hp; m.emit('bought', { p: p.id, what: 'coat', id: S.coat }); return '';
      case 'item': if (!Object.hasOwn(ITEMS, o.id)) return 'bad'; if ((S.bag[o.id] || 0) >= BAG_MAX) return 'full'; if (!pay(ITEMS[o.id].cost)) return 'coins'; S.bag[o.id] = (S.bag[o.id] || 0) + 1; m.emit('bought', { p: p.id, what: 'item', id: o.id }); return '';
      case 'use': return this._use(p, o.id);
      case 'trap': { const id = o.id, w = this.canTrap(id, +o.x, +o.z); if (w) return w; if (S.coins + 1e-6 < TRAPS[id].cost) return 'coins'; pay(TRAPS[id].cost); this._lay(id, +o.x, +o.z, p.id); return ''; }
    } return 'bad';
  }

  // ---------- 道具 ----------
  _use(p, id) {
    const S = p.sg, m = this.m, t = m.time; if (!Object.hasOwn(ITEMS, id) || !(S.bag[id] > 0)) return 'none'; if (!p.alive) return 'down'; if (t < S.itemAt) return 'cool'; const I = ITEMS[id], T = this.tower;
    if (id === 'cocoa') { const max = this.hpMax(p), over = p.hp + I.heal - max; if (over >= I.heal && p.shield >= 50) return 'full'; p.hp = Math.min(max, p.hp + I.heal); if (over > 0) p.shield = Math.min(50, p.shield + over); } else if (id === 'flask') { if (p.snow >= SNOW.max - 1) return 'full'; p.snow = Math.min(SNOW.max, p.snow + I.snow); }
    else if (id === 'chime') { for (const q of this.mobs.list) if (Math.hypot(q.x, q.z) < I.r) this.mobs.freeze(q, I.time); } else if (id === 'kit') { if (T.hp >= T.hpMax) return 'full'; T.hp = Math.min(T.hpMax, T.hp + T.hpMax * I.fix); } else if (id === 'sock') S.luck = Math.max(t, S.luck) + I.time;
    else { let x = p.ax - p.x, z = p.az - p.z; const d = Math.hypot(x, z) || 1, k = Math.min(1, 40 / d); x = p.x + x * k; z = p.z + z * k; for (let i = 0; i < I.n; i++) { const a = i * 2.4, r = i ? 1.2 + i * 0.35 : 0, sx = x + Math.cos(a) * r, sz = z + Math.sin(a) * r; this.shells.push({ at: t + 0.7 + i * 0.13, x: sx, y: m.world.heightAt(sx, sz) + 0.2, z: sz, r: I.r, dmg: I.dmg * this.power(), foe: 0, by: p.id }); } }
    S.bag[id]--; S.itemAt = t + I.cool; m.emit('used', { p: p.id, id, x: id === 'works' ? p.ax : p.x, y: p.y, z: id === 'works' ? p.az : p.z }); return '';
  }
  _shells() {
    const m = this.m; for (let i = this.shells.length - 1; i >= 0; i--) { const s = this.shells[i]; if (m.time < s.at) continue; this.shells.splice(i, 1); m.emit('explode', { x: s.x, y: s.y, z: s.z, r: s.r, owner: s.by, kind: s.foe ? 'salvo' : 'works', foe: !!s.foe });
      if (!s.foe) { this.blast(s.x, s.y, s.z, s.r, () => s.dmg, s.by, 'item', 5); continue; } this.damage(s.dmg, s.x, s.y, s.z); const q = this.mobs.get(s.foe); for (const p of m.players) if (p.alive) { const d = Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z); if (d < s.r + 0.3) this.hurt(p, s.hurt * (1 - (d / (s.r + 0.3)) * 0.4), q); } }
  }

  // ---------- 陷阱 ----------
  trapMax() { return towerAt(TOWER.traps, this.tower.lv) + 2 * (this.crew - 1); }
  /** 这里能不能放：返回空字符串或原因 */
  canTrap(id, x, z) {
    if (!Object.hasOwn(TRAPS, id) || !Number.isFinite(x) || !Number.isFinite(z)) return 'bad'; if (this.traps.length >= this.trapMax()) return 'full'; const D = TRAPS[id], W = this.m.world, y = W.heightAt(x, z), r0 = Math.hypot(x, z); if (r0 - this.sweep < TRAP.near || r0 > TRAP.far) return 'far';
    for (const t of this.traps) if (Math.hypot(t.x - x, t.z - z) < TRAP.gap) return 'near'; const r = id === 'wall' ? 0.7 : 0.5; return W.fits(x, z, r, y + 0.1, 1.6) && Math.abs(W.floorAt(x, z, 0.3, y + 3) - y) < 0.3 ? '' : 'spot';
  }
  _lay(id, x, z, by) {
    const m = this.m, W = m.world, D = TRAPS[id], y = W.heightAt(x, z), yaw = Math.atan2(x, z), t = { id: (this.tid = (this.tid % 250) + 1), kind: id, x, y, z, yaw, by, left: D.life, max: D.life, hp: 0, hpMax: 0, at: m.time + 0.6 }; while (this.traps.some((o) => o.id === t.id)) t.id = this.tid = (this.tid % 250) + 1;
    if (id === 'wall') { t.hp = t.hpMax = D.hp * this.power(); t.col = W.add(this.wallBox(t)); } this.traps.push(t); m.emit('laid', { p: by, id: t.id, kind: id, x, y, z }); return t;
  }
  wallBox(t) { const D = TRAPS.wall; return { type: 'box', x: t.x, z: t.z, hx: D.hx, hz: D.hz, y0: t.y - 0.2, y1: t.y + D.h, yaw: t.yaw, mat: 'wood', trap: t.id, k: 'trap' }; }
  _drop(t, why = '') { const i = this.traps.indexOf(t); if (i < 0) return; this.traps.splice(i, 1); if (t.col) this.m.world.remove(t.col); this.m.emit('trapEnd', { id: t.id, kind: t.kind, x: t.x, y: t.y, z: t.z, why }); }
  hitWall(id, d) { const t = this.traps.find((q) => q.id === id); if (!t) return; t.hp -= d; if (t.hp <= 0) this._drop(t, 'broken'); else this.m.emit('trapHit', { id, hp: t.hp / t.hpMax, x: t.x, y: t.y, z: t.z }); }
  _trapTick(dt) {
    const m = this.m, now = m.time, M = this.mobs, k = this.power();
    for (const t of [...this.traps]) {
      if (t.kind === 'wall' || now < t.at) continue; const D = TRAPS[t.kind], hit = []; for (const q of M.list) if (q.alive && !q.T.air && q.state !== 'climb' && q.state !== 'top' && Math.abs(q.y - t.y) < 1.2 && Math.hypot(q.x - t.x, q.z - t.z) < D.r + (q.T.boss ? 0.8 : 0.15)) hit.push(q); if (!hit.length) continue; const by = t.by;
      if (t.kind === 'frost') { for (const q of hit) { M.chill(q, D.chill * dt * (1 + 0.1 * (this.tower.lv - 1)), by); q.slow = D.slow; q.slowT = now + 0.2; } t.left -= dt * hit.length; }
      else if (t.kind === 'syrup') { for (const q of hit) { q.sticky = now + 0.3; q.slow = D.slow; q.slowT = now + 0.2; } t.left -= dt * hit.length; }
      else if (t.kind === 'ember') { for (const q of hit) M.ignite(q, by, D.burn * k); t.left -= dt * hit.length; }
      else if (t.kind === 'lights') { t.at = now + D.every; t.left--; m.emit('trapGo', { id: t.id, kind: t.kind, x: t.x, y: t.y, z: t.z }); M.zap(hit[0], D.dmg * k, D.n - 1, by, 'trap'); }
      else if (t.kind === 'snowman') { t.left = 0; m.emit('explode', { x: t.x, y: t.y + 0.6, z: t.z, r: D.blast, owner: by, kind: 'snowman' }); this.blast(t.x, t.y + 0.6, t.z, D.blast, () => D.dmg * k, by, 'trap', 9); }
      else { t.at = now + D.every; t.left--; m.emit('trapGo', { id: t.id, kind: t.kind, x: t.x, y: t.y, z: t.z }); for (const q of hit) { M.hurt(q, D.dmg * k, { by, src: 'trap', x: q.x, y: q.y + 0.6, z: q.z }); if (q.alive && !q.T.boss) { M.hurl(q, D.push, 0, 6.2, 0.9); } } }
      if (t.left <= 0) this._drop(t, 'used');
    }
  }

  // ---------- 波次 ----------
  tick(dt) {
    const m = this.m, t = m.time, T = this.tower; if (m.state !== 'playing') return;
    if (!this.next) { this.crew = this.humans(); this.next = this._plan(1); this.until = t + SIEGE.first; m.emit('build', { wave: 1, wait: SIEGE.first }); }
    this._spin(dt); for (const g of this.guns) { if (!g.kind) continue; g.cool = g.cool > 0 ? g.cool - dt : 0; if (t - g.shotAt > 0.35) g.heat = Math.max(0, g.heat - GUN.cool * dt); if (t >= g.over && g.heat >= 1) g.heat = 0.35; if (g.by < 0) this._auto(g, dt); }
    this._trapTick(dt); this._shells(); if (this.slideAt) this._slide(); if (Math.abs(this.spin) > TOWER.fling.min) this._fling(); this.mobs.tick(dt); if (m.state !== 'playing') return; if (this.focus >= 0 && !this.mobs.get(this.focus)) this.focus = -1;
    const mend = this.fac('bench'); if (mend && T.hp < T.hpMax) T.hp = Math.min(T.hpMax, T.hp + mend * dt);
    if (this.phase === 'build') this._rest(t); else if (this.phase === 'fight') this._fight(t);
  }
  _plan(w) { const P = plan(w, this.crew, this.m.rng, this.next ? this.next.theme : ''); return P; }
  _rest(t) { const all = this.m.players.filter((p) => !p.gone && (!p.bot || this.m.rules.crew)); if (all.length && all.every((p) => this.ready.has(p.id)) && this.until > t + SIEGE.warn) { this.until = t + SIEGE.warn; this.m.emit('hurry', { wait: SIEGE.warn }); } if (t >= this.until) this._start(t); }
  _start(t) { this.wave++; this.slid = TOWER.slide.at.filter((k) => this.tower.hp < this.tower.hpMax * k).length; this.slideAt = 0; this.phase = 'fight'; this.tough = this.next.tough; this.fightAt = this.lastAt = t; this.queue = this.next.squads.map((s) => ({ at: t + s.at, side: s.side, kinds: [...s.kinds] })); this.ready.clear(); this.m.emit('wave', { n: this.wave, theme: this.next.theme, dirs: this.next.dirs }); }
  _fight(t) {
    const L = this.mobs.list, cap = SIEGE.alive; for (const s of this.queue) { if (t < s.at) break; if (!s.kinds.length) continue; if (L.length >= cap) break; if (t >= (s.nx || 0)) { this.mobs.spawn(s.kinds.shift(), s.side); s.nx = t + 0.35; this.lastAt = t; } } while (this.queue.length && !this.queue[0].kinds.length) this.queue.shift();
    if (this.queue.length) return; if (!L.length) { this._won(t); return; } if (t - this.lastAt > SIEGE.rush) for (const q of L) q.rage = Math.min(2, 1 + (t - this.lastAt - SIEGE.rush) * 0.02);
  }
  _won(t) {
    const m = this.m, w = this.wave; this.crew = this.humans(); for (const p of m.players) { this.earn(p, SIEGE.bonus(w)); if (!p.alive) p.respawnAt = Math.min(p.respawnAt, t + 1); } this.tower.hp += (this.tower.hpMax - this.tower.hp) * SIEGE.mend; this.phase = 'build'; this.until = t + SIEGE.rest; this.next = this._plan(w + 1); this._settle(); this.focus = -1; this.shells = this.shells.filter((s) => !s.foe); for (let i = m.projectiles.length - 1; i >= 0; i--) if (m.projectiles[i].foe) m.projectiles.splice(i, 1); m.emit('cleared', { n: w, bonus: SIEGE.bonus(w), wait: SIEGE.rest });
  }
  /** 还剩多少个没打倒（含还没出场的） */
  left() { return this.mobs.list.length + this.queue.reduce((a, s) => a + s.kinds.length, 0); }
  // ---------- 联机：座位有空着的，也有人中途来去 ----------
  /** 在场的人 */
  here() { return this.m.players.filter((p) => !p.gone); }
  /** 人不在：身体收起来，炮塔和指挥的位置让出来，金币和装备留着等他回来 */
  quit(p) { this.leave(p); this.m._stopCollect(p); this.ready.delete(p.id); p.gone = true; p.alive = false; p.hp = 0; p.charging = false; p.respawnAt = Infinity; }
  /** 人来了：下一步就站到塔上。fresh 为新来的人，按在场的人平均赚到的六成补一笔起步金币 */
  enter(p, fresh) {
    if (fresh) { const o = this.here(), v = o.reduce((a, q) => a + q.sg.earned, 0) / (o.length || 1); p.tier = 1; for (const k in p.stats) p.stats[k] = 0; p.streak = 0; p.slot = 1; this.init(p); p.sg.coins += five(v * 0.6); }
    p.gone = false; p.respawnAt = this.m.time;
  }
}

function cyl(q, dx, dy, dz, v, r, h) {   // 够用的近似：弹体这一步离人的中轴最近的一点
  const a = dx * dx + dz * dz, t = a < 1e-9 ? 0 : clamp(((v.x - q.x) * dx + (v.z - q.z) * dz) / a, 0, 1), x = q.x + dx * t - v.x, z = q.z + dz * t - v.z, y = q.y + dy * t - v.y; return x * x + z * z < r * r && y > -0.1 && y < h + 0.1 ? t : -1;
}
