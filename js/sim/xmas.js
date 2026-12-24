// 圣诞特供：人类（team 0）对捣蛋鬼（team 1）的感染模式 + 肉鸽卡牌。
// Match 在 mode === 'xmas' 时创建一个 Xmas 挂在 match.x 上，并在少数几处钩子里调用它；
// 其余模式完全不经过这里。规则、字段与事件说明见 docs/XMAS.md。
import { PLAYER, WEAPONS, SNOW, XMAS, armOf, SLOT_SCYTHE, SLOT_SUPER, SLOT_NADE } from '../config.js';
import { BRANCHES, PERKS, PERK, ULT_AT, branchOf } from '../data/perks.js';
import { ULTS, ultStat } from '../data/ults.js';

export const HUMAN = 0, GHOUL = 1;
const SCYTHE = armOf(SLOT_SCYTHE), SUPER = armOf(SLOT_SUPER);
const ARC = (SCYTHE.arc * Math.PI) / 360;            // 半角
const ORBIT_R = 1.55, TURRET_MAX = 3, FW_MAX = 12;

/** 卡牌等级 */
export const lv = (p, id) => (p.xs ? p.xs.perks[id] || 0 : 0);

export class Xmas {
  constructor(m) {
    this.m = m; this.final = null; this.turrets = []; this.fireworks = []; this._tid = 0;
    this.policy = m.rules.policy || {};      // 模拟工具用：{ [id]: 'auto' | 'only:frost' ... }
    this.humansStart = 0;
  }

  /** _makePlayer 之后调用：给每个玩家挂上本模式的状态 */
  init(p) {
    p.xs = {
      hearts: XMAS.hearts, maxHearts: XMAS.hearts, perks: {}, blv: BRANCHES.map(() => 0), picked: [],
      pending: 0, offer: null, turnUntil: 0, turnBy: -1, rushUntil: 0,
      slowUntil: 0, slow: 0, auraUntil: 0, frost: 0, frostT: 0, frozenUntil: 0,
      swingAt: 0, pounceUntil: 0, pounceCool: 0, pdx: 0, pdz: 0, pounceHit: -1, aimHeld: false,
      gloatUntil: 0, stagUntil: 0, angelAt: 0, zeroAt: 0, orbitA: 0, orbitHit: new Map(), hpMax: PLAYER.hp, deaths: 0, infected: 0,
      // 大招（只有第一个变成捣蛋鬼的真人有，见 _grantUlt）：ult 已选的 id，ultOffer 待选，ultLv 等级，ultAt 何时可用；haste/ghost 是全队都会得到的增益
      ult: null, ultOffer: null, ultLv: 0, ultAt: 0, ultHeld: false, hasteUntil: 0, haste: 0, hasteRate: 1, ghostUntil: 0, ghostCut: 0,
      lock: -1, lungeUntil: 0,
    };
    if (p.team === HUMAN) this.humansStart++; else this._grantUlt(p);
  }
  /** 全场只有一个大招：给第一个变成捣蛋鬼的真人（开局就选捣蛋鬼的算第一个）；这个人掉线由电脑接手后，才轮到下一个变的真人 */
  _grantUlt(p) {
    const o = this.ultist, X = p.xs; if (p.bot || (o && o !== p && !o.bot) || (o === p && (X.ult || X.ultOffer))) return;
    if (o && o !== p) { o.xs.ult = o.xs.ultOffer = null; o.xs.ultLv = 0; } this.ultist = p; X.ultOffer = ULTS.map((u) => u.id);
  }
  /** 联机：座位换人（on 为电脑接手）。没选完的卡由电脑选掉；真人坐进捣蛋鬼的座位也算变成捣蛋鬼 */
  seat(p, on) { if (on) this.autoPick(p); else if (p.team === GHOUL) this._grantUlt(p); }
  /** 替真人选掉一组待选的卡 */
  autoPick(p) { const X = p.xs; if (X.offer) this.choose(p.id, this._botPick(p, X.offer)); }
  /** 真人捣蛋鬼的数值：一名真人对付一群 AI 时用 XMAS.hero，真人越多越靠近 XMAS.many，免得一群真人捣蛋鬼谁也挡不住 */
  hero() {
    const n = Math.max(1, this.heroes()) + (this.rivals() ? 0.5 : 0), C = this._hero || (this._hero = {}); if (C[n]) return C[n]; if (n === 1) return (C[1] = XMAS.hero);   // 对面还有真人，再多算半个
    const mix = (a, b) => { const o = {}; for (const k in a) o[k] = typeof a[k] === 'object' ? mix(a[k], b[k]) : b[k] + (a[k] - b[k]) / (n * n); return o; }; return (C[n] = mix(XMAS.hero, XMAS.many));
  }
  heroes() { let n = 0; for (const p of this.m.players) if (!p.bot && p.team === GHOUL) n++; return n; }
  /** 联机：真人出手时，对方按他当时看到的位置算（最多往前 0.2 秒，免得挨刀的人觉得隔空被砍）；单机永远是现在 */
  _saw(p, v) { return p.bot ? v : this.m.past(v, Math.min(0.2, p.cmd.lag || 0)); }

  // ---------- 查询 ----------
  isHuman(p) { return p.team === HUMAN && p.xs.turnUntil <= 0; }
  humans() { let n = 0; for (const p of this.m.players) if (this.isHuman(p)) n++; return n; }
  ghouls() { let n = 0; for (const p of this.m.players) if (p.team === GHOUL) n++; return n; }
  turning(p) { return p.xs.turnUntil > 0; }
  frozen(p) { return p.xs.frozenUntil > this.m.time; }
  pouncing(p) { return p.xs.pounceUntil > this.m.time; }
  locked(p) { return this.turning(p) || this.frozen(p); }
  /** 真人待选的卡（没有返回 null）；main.js 据此暂停模拟 */
  offerFor(id) { const p = this.m.players[id]; return p && !p.bot && p.xs.offer ? p.xs.offer : null; }
  /** 真人捣蛋鬼待选的大招；main.js 据此暂停模拟 */
  ultOfferFor(id) { const p = this.m.players[id]; return p && !p.bot && p === this.ultist && p.xs.ultOffer ? p.xs.ultOffer : null; }
  hasted(p) { return p.xs.hasteUntil > this.m.time; }
  ghosted(p) { return p.xs.ghostUntil > this.m.time; }
  /** 幽灵迷雾：离得远的人类 AI 与炮台看不见 */
  unseen(p, d) { return this.ghosted(p) && d > XMAS.ult.ghost.see; }
  /** AI 捣蛋鬼的难度系数：真人全是人类时用 level 表；捣蛋鬼里已经有真人就用 ally 表，不再额外变强；没有真人或没给难度时为 null */
  foe() { let any = false; for (const q of this.m.players) if (!q.bot) { any = true; if (q.team === GHOUL) return XMAS.ally[this.m.rules.level] || null; } return any ? XMAS.level[this.m.rules.level] || null : null; }
  maxHp(p) { return Math.round((XMAS.ghoulHp + XMAS.ghoulStep * p.xs.deaths) * (this.foe()?.hp ?? 1) * (p.bot ? 1 : this.hero().hp)); }
  finalLeft() { return this.final ? Math.max(0, this.m.timeLeft) : -1; }

  speedMul(p) {
    const t = this.m.time, X = p.xs;
    if (p.team === GHOUL) {
      let s = !p.bot ? Math.max(this.hero().speed, this.final ? XMAS.final.speed : 0) : this.final ? XMAS.final.speed : XMAS.ghoulSpeed * (this.foe()?.speed ?? 1), slow = 0;
      const fast = X.hasteUntil > t; if (fast) s *= 1 + X.haste;
      if (X.slowUntil > t) slow = Math.max(slow, X.slow);
      if (X.auraUntil > t) slow = Math.max(slow, 0.2);
      if (X.stagUntil > t) slow = Math.max(slow, p.bot ? XMAS.stagger.slow : this.hero().stag);   // 刚被雪球打中，踉跄一下
      if (fast || X.ghostUntil > t) slow = 0;
      if (X.swingAt > t || X.gloatUntil > t) s *= X.gloatUntil > t ? 0.12 : XMAS.swingMove;     // 挥砍前摇、得手后偷笑时放慢
      return s * (1 - slow);
    }
    let s = 1 + 0.04 * lv(p, 'g_speed');
    if (X.rushUntil > t) s *= XMAS.hurtRushMul;
    return s;
  }
  collectMul(p) { return 1 + 0.25 * lv(p, 'g_snow'); }
  dmgMul(p) { return 1 + 0.3 * lv(p, 'r_dmg') + 0.35 * lv(p, 'b_radius'); }
  rateMul(p) { return 1 + 0.25 * lv(p, 'r_rof') + (lv(p, 'r_ult') ? 0.35 : 0); }
  reloadMul(p) { return 1 / (1 + 0.25 * lv(p, 'r_mag')); }
  magOf(p, slot) { const m = armOf(slot).mag; return slot > 0 && m !== Infinity ? Math.round(m * (1 + 0.4 * lv(p, 'r_mag'))) : m; }
  noAmmo(p) { return lv(p, 'r_ult') > 0; }
  radiusMul(p) { return 1 + 0.25 * lv(p, 'b_radius'); }
  knockMul() { return 1; }   // 推开敌人会把人群打散，反而削弱爆炸，所以“冲击波”只加踉跄和溅射伤害
  guardTime(p) { return XMAS.hurtGuard + 0.2 * lv(p, 'g_guard'); }
  palMul(p) { return 1 + 0.3 * lv(p, 'p_dmg'); }
  orbits(p) { return p.team === HUMAN ? lv(p, 'p_orbit') + (lv(p, 'p_ult') ? 2 : 0) : 0; }
  /** 环绕雪球 i 的世界坐标 */
  orbitPos(p, i, out, n = this.orbits(p), x = p.x, y = p.y, z = p.z) { const a = p.xs.orbitA + (i / Math.max(1, n)) * Math.PI * 2; out.x = x + Math.cos(a) * ORBIT_R; out.y = y + 1.0; out.z = z + Math.sin(a) * ORBIT_R; return out; }

  /** 能不能升级、能不能用榴弹炮：活着的人类，且不在最后一战 */
  canUpgrade(p) { return p.team === HUMAN && p.slot !== SLOT_SUPER; }

  // ---------- 出生 ----------
  onSpawn(p, first) {
    const X = p.xs, m = this.m;
    X.frozenUntil = X.slowUntil = X.auraUntil = 0; X.frost = 0; X.swingAt = 0; X.pounceUntil = 0; X.gloatUntil = 0; X.stagUntil = 0; X.lungeUntil = 0; X.lock = -1; X.hasteUntil = X.ghostUntil = 0; X.pounceCool = first ? 1.5 : 0.8; X.aimHeld = false;
    if (p.team === GHOUL) {
      X.hpMax = this.maxHp(p); p.hp = X.hpMax; p.tier = 0; p.slot = SLOT_SCYTHE; p.snow = 0; p.shield = 0;
    } else if (first) {
      p.tier = XMAS.startTier; p.slot = p.tier; p.snow = XMAS.startSnow; for (let i = 1; i <= p.tier; i++) p.mag[i] = this.magOf(p, i); p.mag[SLOT_NADE] = this.magOf(p, SLOT_NADE);
    }
    if (first) p.protectUntil = 0; else if (p.team === GHOUL) p.protectUntil = m.time + 1.2;
  }

  /** 出生点打分修正：捣蛋鬼复活点离人类至少 spawnAway 米 */
  spawnScore(p, near, first) { return !first && p.team === GHOUL && near < XMAS.spawnAway ? -3000 : 0; }

  // ---------- 玩家每步 ----------
  /** 移动阶段：飞扑时由这里接管速度，返回 true 跳过普通加速 */
  drive(p, dt) {
    const X = p.xs, t = this.m.time;
    if (this.pouncing(p)) { p.vx = X.pdx; p.vz = X.pdz; return true; }
    if (X.lungeUntil <= t || X.lock < 0) return false;
    // 真人挥刀前摇：朝锁定的目标突进，贴上就停
    const v = this.m.players[X.lock], h = this._saw(p, v), dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz), sp = this.hero().lunge.speed;
    if (!v.alive || d < 1.25) return false;
    p.vx = (dx / d) * sp; p.vz = (dz / d) * sp; return true;
  }

  /** 真人捣蛋鬼的辅助瞄准：正前方 cone 半角、dist 米内最合适的人类 */
  _lock(p, dist, cone) {
    const m = this.m, fx = -Math.sin(p.yaw), fz = -Math.cos(p.yaw); let best = null, bs = 1e9;
    for (const v of m.players) {
      const h = this._saw(p, v); if (!v.alive || !m.isEnemy(p, v) || this.turning(v) || Math.abs(h.y - p.y) > 1.5) continue;
      const dx = h.x - p.x, dz = h.z - p.z, d = Math.hypot(dx, dz); if (d > dist) continue;
      const a = d > 0.3 ? Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) : 0; if (a > cone) continue;
      const s = d + a * 3 + (m.time < v.protectUntil ? 4 : 0); if (s < bs && m.world.clear(p.x, p.y + 1.2, p.z, h.x, h.y + 1.1, h.z)) { bs = s; best = v; }
    }
    return best;
  }

  /** 动作阶段（移动之后、换枪之前）：捣蛋鬼的挥砍与飞扑在这里处理，返回 true 跳过人类的武器逻辑 */
  act(p, c, dt) {
    const X = p.xs, t = this.m.time;
    if (p.team === HUMAN) {
      if (this.final && this.final.p === p.id) { c.slot = -1; c.upgrade = false; }
      X.aimHeld = !!c.aim; return false;
    }
    X.pounceCool = Math.max(0, X.pounceCool - dt);
    // 挥砍：前摇结束时结算
    if (X.swingAt > 0 && t >= X.swingAt) { X.swingAt = 0; this._slash(p); }
    else if (c.fire && X.swingAt <= 0 && p.cool <= 0 && !this.pouncing(p) && X.gloatUntil <= t) {
      const q = X.hasteUntil > t ? X.hasteRate : 1; X.swingAt = t + SCYTHE.windup / q; p.cool = SCYTHE.interval / q; p.protectUntil = 0;
      if (!p.bot) { const L = this.hero().lunge, v = this._lock(p, L.dist, L.cone); X.lock = v ? v.id : -1; X.lungeUntil = v ? X.swingAt : 0; }
      this.m.emit('swing', { p: p.id });
    }
    // 飞扑：瞄准键按下的瞬间
    if (c.aim && !X.aimHeld && X.gloatUntil <= t && X.pounceCool <= 0 && p.grounded && X.swingAt <= 0) {
      const P = XMAS.pounce, v = P.dist / P.time, o = p.bot ? null : this._lock(p, P.dist + 1.6, this.hero().pounceAim), tf = P.time * 0.6, h = o && this._saw(p, o);
      const yaw = o ? Math.atan2(-(h.x + o.vx * tf - p.x), -(h.z + o.vz * tf - p.z)) : p.yaw, s = Math.sin(yaw), k = Math.cos(yaw);
      X.pdx = -s * v; X.pdz = -k * v; X.pounceUntil = t + P.time; X.pounceCool = P.cool; X.pounceHit = -1; p.protectUntil = 0;
      p.vy = 3.2; p.grounded = false; p.vx = X.pdx; p.vz = X.pdz;
      this.m._noise(p.id, p.x, p.z, 26);
      this.m.emit('pounce', { p: p.id, x: p.x, y: p.y, z: p.z, dx: -s, dz: -k });
    }
    X.aimHeld = !!c.aim;
    if (c.collect && !X.ultHeld) this.castUlt(p);
    X.ultHeld = !!c.collect;
    return true;
  }

  // ---------- 大招 ----------
  /** 选大招（界面调用）；变身或开局时三选一，整局不变 */
  chooseUlt(id, i, guard = true) {
    const p = this.m.players[id], X = p.xs; if (p !== this.ultist || !X.ultOffer || !X.ultOffer[i]) return false;
    X.ult = X.ultOffer[i]; X.ultOffer = null; X.ultLv = 1; X.ultAt = 0; X.ultHeld = true;
    if (guard && this.m.state === 'playing') p.protectUntil = Math.max(p.protectUntil, this.m.time + 1.5);
    this.m.emit('ultPick', { p: id, id: X.ult }); return true;
  }

  /** 人类那边还有真人（联机）：大招减弱，不能让一个人左右整局 */
  rivals() { for (const p of this.m.players) if (!p.bot && p.team === HUMAN) return true; return false; }
  ultOf(p) { return ultStat(p.xs.ult, p.xs.ultLv, this.rivals()); }
  ultReady(p) { return p === this.ultist && !!p.xs.ult && this.m.time >= p.xs.ultAt; }

  castUlt(p) {
    const m = this.m, t = m.time, X = p.xs; if (!p.alive || p.team !== GHOUL || !this.ultReady(p) || this.locked(p)) return false;
    const v = this.ultOf(p), team = m.players.filter((q) => q.team === GHOUL), back = []; X.ultAt = t + v.cool;
    const haste = (q, sec, sp, rate) => { q.xs.hasteUntil = t + sec; q.xs.haste = sp; q.xs.hasteRate = rate; q.xs.frozenUntil = 0; q.xs.frost = 0; };
    if (X.ult === 'rush') for (const q of team) { if (q.alive) haste(q, v.dur, v.speed, XMAS.ult.rush.rate); }
    else if (X.ult === 'ghost') for (const q of team) { if (q.alive) { q.xs.ghostUntil = t + v.dur; q.xs.ghostCut = v.cut; } }
    else if (X.ult === 'call') {
      const dead = team.filter((q) => !q.alive).sort((a, b) => b.respawnAt - a.respawnAt).slice(0, v.n);
      dead.forEach((q, i) => { m._spawn(q); this._beside(q, p, i, dead.length); q.protectUntil = t + 1.5; back.push(q.id); });
      for (const q of team) if (q.alive) { q.hp = Math.min(q.xs.hpMax, q.hp + q.xs.hpMax * v.heal); haste(q, XMAS.ult.call.rush, XMAS.ult.call.speed, XMAS.ult.call.rate); }
    }
    m._noise(p.id, p.x, p.z, 24);
    m.emit('ult', { p: p.id, id: X.ult, lv: X.ultLv, dur: v.dur, back, x: p.x, y: p.y, z: p.z });
    return true;
  }

  /** 把 q 放到 p 身边第 i 个空位 */
  _beside(q, p, i, n) {
    const w = this.m.world;
    for (let k = 0; k < 10; k++) {
      const a = p.yaw + ((i + 0.5) / n) * Math.PI * 2 + k * 0.7, r = 1.7 + (k % 3) * 0.5, x = p.x + Math.sin(a) * r, z = p.z + Math.cos(a) * r, y = w.floorAt(x, z, 0.3, p.y + 0.5);
      if (Math.abs(y - p.y) > 0.8 || !w.fits(x, z, 0.36, y, PLAYER.height) || !w.clear(p.x, p.y + 0.8, p.z, x, y + 0.8, z)) continue;
      q.x = q.px = x; q.z = q.pz = z; q.y = q.py = y; q.yaw = q.cmd.yaw = p.yaw; this.m._moved(q); return;
    }
    q.x = q.px = p.x; q.z = q.pz = p.z; q.y = q.py = p.y; q.yaw = q.cmd.yaw = p.yaw; this.m._moved(q);
  }

  _slash(p) {
    const m = this.m, s = Math.sin(p.yaw), k = Math.cos(p.yaw), fx = -s, fz = -k; let hits = 0;
    m._noise(p.id, p.x, p.z, SCYTHE.noise);
    for (const v of m.players) {
      if (!v.alive || !m.isEnemy(p, v)) continue;
      const o = this._saw(p, v), dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      if (d - PLAYER.radius > SCYTHE.reach || Math.abs(o.y - p.y) > 1.5) continue;
      if (v.id !== p.xs.lock && d > 0.3 && Math.acos(Math.max(-1, Math.min(1, (dx * fx + dz * fz) / d))) > ARC) continue;
      if (!m.world.clear(p.x, p.y + 1.1, p.z, o.x, o.y + 1.0, o.z) && !m.world.clear(p.x, p.y + 1.4, p.z, o.x, o.y + 1.4, o.z)) continue;  // 被墙挡住
      const h = d || 1;
      if (m._damage(v, p, XMAS.final.slash * (this.foe()?.dmg ?? 1), SLOT_SCYTHE, v.x, v.y + 1.1, v.z, dx / h, dz / h, false)) { hits++; v.vx += (dx / h) * SCYTHE.knock; v.vz += (dz / h) * SCYTHE.knock; }
    }
    m.emit('slash', { p: p.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw, hits });
  }

  // ---------- 伤害 ----------
  /** 替代 Match._damage；返回是否真的造成了效果 */
  damage(v, a, dmg, slot, x, y, z, dx, dz, head, src) {
    const m = this.m, t = m.time, X = v.xs;
    if (!v.alive || m.state === 'over') return false;
    if (v === a) return true;                                   // 自己的爆炸：只击退，不扣心也不扣血
    if (this.turning(v)) { m.emit('blocked', { victim: v.id, attacker: a.id, x, y, z }); return false; }
    if (v.team === HUMAN) {
      if (t < v.protectUntil) { m.emit('blocked', { victim: v.id, attacker: a.id, x, y, z }); return false; }
      if (this.final && this.final.p === v.id) {               // 最后一战：改用血条
        const d = dmg;
        v.hp -= d; v.hurtAt = t; a.stats.dmg += d;
        let ko = v.hp <= 0;
        if (ko && this._angel(v)) { v.hp = 1; ko = false; }
        m.emit('hit', { victim: v.id, attacker: a.id, dmg: d, slot, x, y, z, dx, dz, head: false, ko });
        if (ko) { v.hp = 0; v.stats.down++; a.stats.ko++; m.emit('ko', { victim: v.id, attacker: a.id, slot, head: false, assist: -1, ended: 0 }); m._end(GHOUL); }
        else { v.protectUntil = t + (v.bot ? XMAS.final.guard : XMAS.final.heroGuard); }
        return true;
      }
      X.hearts--; v.hurtAt = t; a.stats.dmg += 1;
      if (a.team === GHOUL && XMAS.gloat > 0) a.xs.gloatUntil = t + (a.bot ? XMAS.gloat : this.hero().gloat);
      if (X.hearts <= 0 && this._angel(v)) X.hearts = 1;
      const left = X.hearts;
      m.emit('hit', { victim: v.id, attacker: a.id, dmg: 50, slot, x, y, z, dx, dz, head: false, ko: left <= 0, hearts: left });
      if (left <= 0) this._turn(v, a);
      else { v.protectUntil = t + this.guardTime(v); X.rushUntil = t + XMAS.hurtRush; m.emit('heart', { p: v.id, left, by: a.id }); }
      return true;
    }
    // 捣蛋鬼挨打
    if (t < v.protectUntil) { m.emit('blocked', { victim: v.id, attacker: a.id, x, y, z }); return false; }
    let d = dmg;
    if (this.frozen(v) && lv(a, 'f_shatter')) d *= 1 + 0.4 * lv(a, 'f_shatter');
    if (this.ghosted(v)) d *= 1 - v.xs.ghostCut;
    v.hp -= d; v.hurtAt = t; v.snowed = Math.min(1, v.snowed + d / 70);
    if (a !== v && a.team === HUMAN) {
      a.stats.dmg += d + Math.min(0, v.hp); if (head) a.stats.heads++;
      const r = v.dmgFrom.get(a.id) || { d: 0, t: 0 }; r.d = (t - r.t > 10 ? 0 : r.d) + d; r.t = t; v.dmgFrom.set(a.id, r);
      if (slot === SLOT_NADE) { v.xs.pounceUntil = 0; v.xs.lungeUntil = 0; }   // 榴弹能把飞扑炸断
      if (src && src.boom) v.xs.stagUntil = t + XMAS.stagger.time + 0.25;   // 被炸到也会踉跄
      if (!(src && src.pal)) { v.xs.stagUntil = t + XMAS.stagger.time + 0.2 * lv(a, 'r_dmg') + 0.3 * lv(a, 'b_knock'); this._frost(v, a); }
    }
    const ko = v.hp <= 0;
    m.emit('hit', { victim: v.id, attacker: a.id, dmg: d, slot, x, y, z, dx, dz, head, ko });
    if (ko) this.ko(v, a, slot, head);
    return true;
  }

  _angel(v) {
    const t = this.m.time;
    if (!lv(v, 'g_ult') || t < v.xs.angelAt) return false;
    v.xs.angelAt = t + 150; v.protectUntil = t + 2.5; v.xs.rushUntil = t + 2.5;
    this.m.emit('angel', { p: v.id, x: v.x, y: v.y, z: v.z });
    return true;
  }

  _frost(v, a) {
    const t = this.m.time, X = v.xs, ch = lv(a, 'f_chill'), fr = lv(a, 'f_freeze');
    if (ch) { X.slow = Math.max(X.slowUntil > t ? X.slow : 0, 0.16 * ch); X.slowUntil = t + 2; }
    if (fr && !this.frozen(v)) {
      if (t - X.frostT > 3) X.frost = 0;
      X.frost++; X.frostT = t;
      if (X.frost >= 6 - fr) this._freeze(v, 1.2, a);
    }
  }

  _freeze(v, sec, a) {
    const X = v.xs, t = this.m.time; X.frost = 0; if (this.hasted(v)) return;
    X.frozenUntil = Math.max(X.frozenUntil, t + sec); X.swingAt = 0; X.pounceUntil = 0;
    this.m.emit('freeze', { p: v.id, by: a ? a.id : -1, until: X.frozenUntil });
  }

  /** 被感染：原地变身 XMAS.turn 秒，期间无敌且不能动 */
  _turn(v, a) {
    const m = this.m, X = v.xs;
    X.turnUntil = m.time + XMAS.turn; X.turnBy = a.id; X.hearts = 0; X.pending = 0; X.offer = null;
    v.collecting = false; v.charging = false; v.charge = 0; v.reloading = 0; v.upgrading = 0;
    this.turrets = this.turrets.filter((q) => q.owner !== v.id);
    a.stats.ko++; a.streak++; a.stats.best = Math.max(a.stats.best, a.streak);
    m.emit('turnStart', { p: v.id, by: a.id, x: v.x, y: v.y, z: v.z });
    this._census();
  }

  _infect(v) {
    const m = this.m, X = v.xs;
    X.turnUntil = 0; v.team = GHOUL; v.side = GHOUL; X.infected = m.time;
    X.perks = {}; X.blv = BRANCHES.map(() => 0); X.picked = []; X.deaths = 0; X.angelAt = 0;
    v.tier = 0; v.slot = SLOT_SCYTHE; v.snow = 0; v.shield = 0; X.hpMax = this.maxHp(v); v.hp = X.hpMax; v.cool = 0.5; v.dryFrom = 0;
    v.protectUntil = m.time + 0.6; v.dmgFrom.clear(); v.streak = 0;
    this._grantUlt(v);
    m.emit('infected', { p: v.id, by: X.turnBy });
  }

  /** 人数变化后：剩 1 人进入最后一战，0 人捣蛋鬼胜 */
  _census() {
    const m = this.m; if (m.state !== 'playing') return;
    const n = this.humans();
    if (n === 0) { m._end(GHOUL); return; }
    if (n === 1 && !this.final) {
      const p = m.players.find((q) => this.isHuman(q));
      this.final = { p: p.id, at: m.time };
      m.timeLeft = XMAS.final.time;
      p.xs.hpMax = p.hp = XMAS.final.hp + XMAS.final.heartHp * lv(p, 'g_heart') + XMAS.final.perReal * Math.max(0, this.heroes() - 1); p.slot = SLOT_SUPER; p.reloading = 0; p.charging = false; p.charge = 0; p.upgrading = 0; p.collecting = false;
      p.protectUntil = m.time + 2; p.xs.offer = p.bot ? null : p.xs.offer;
      // 开场冲击波：近处的捣蛋鬼被震开并定住，被围在中间的人也来得及跑
      for (const g of m.players) {
        if (!g.alive || g.team !== GHOUL) continue; const dx = g.x - p.x, dz = g.z - p.z, d = Math.hypot(dx, dz) || 1; if (d > XMAS.final.blast) continue;
        const k = 11 * (1 - d / XMAS.final.blast) + 3; g.vx += (dx / d) * k; g.vz += (dz / d) * k; g.xs.gloatUntil = m.time + XMAS.final.daze * (g.bot ? 1 : 0.5); g.xs.swingAt = 0; g.xs.pounceUntil = 0;
      }
      m.emit('final', { p: p.id, time: XMAS.final.time });
    }
  }

  /** 捣蛋鬼被击倒：复活时血量上限更高 */
  ko(v, a, slot, head) {
    const m = this.m, X = v.xs, frozen = this.frozen(v);
    v.hp = 0; v.alive = false; v.respawnAt = m.time + (!v.bot ? this.hero().respawn : (this.final ? XMAS.final.respawn : XMAS.ghoulRespawn) * (this.foe()?.respawn ?? 1)); v.killer = a.id;
    if (X.ult) { X.ultLv = Math.min(XMAS.ult.max, X.ultLv + 1); X.ultAt -= XMAS.ult.refund; }   // 每倒下一次，大招升一级并返还一部分冷却
    v.stats.down++; X.deaths++; const ended = v.streak; v.streak = 0;
    X.swingAt = 0; X.pounceUntil = 0; X.frozenUntil = 0; X.slowUntil = 0; X.frost = 0;
    let assist = -1, ad = 24;
    for (const [id, r] of v.dmgFrom) if (id !== a.id && id !== v.id && m.time - r.t < 8 && r.d > ad) { ad = r.d; assist = id; }
    v.dmgFrom.clear();
    if (assist >= 0) m.players[assist].stats.assist++;
    if (a !== v) {
      a.stats.ko++; a.streak++; a.stats.best = Math.max(a.stats.best, a.streak);
      if (slot === 3) a.stats.rocketKo++; if (slot === 0) a.stats.handKo++;
      if (a.team === HUMAN) a.snow = Math.min(SNOW.max, a.snow + SNOW.koBonus + 15 * lv(a, 'g_snow'));
    }
    m.emit('ko', { victim: v.id, attacker: a.id, slot, head, assist, ended });
    if (a !== v && a.streak >= 3) m.emit('streak', { p: a.id, n: a.streak });
    if (a.team !== HUMAN || !a.xs) return;
    // 击倒奖励
    const x = v.x, y = v.y + 0.9, z = v.z;
    if (frozen && lv(a, 'f_shatter')) { m.emit('shatter', { p: v.id, x, y, z }); this._boom(a, x, y, z, 2.6, 22 * lv(a, 'f_shatter'), 'shatter'); }
    const pop = lv(a, 'b_ko');
    if (pop) { this._boom(a, x, y, z, 4, 56 + 30 * pop, 'pop'); if (lv(a, 'b_ult')) this._fireworks(a, x, y, z); }
    const mag = lv(a, 'r_mag') && a.slot > 0 && a.slot !== SLOT_SUPER ? a.slot : 0;   // 大弹匣：击倒时手里的弹匣自动装满
    if (mag) { a.mag[mag] = this.magOf(a, mag); a.reloading = 0; }
    if (lv(a, 'r_rof')) a.xs.rushUntil = Math.max(a.xs.rushUntil, m.time + 1 + 0.5 * lv(a, 'r_rof'));   // 快手：击倒后小跑一阵
    const tur = lv(a, 'p_turret') || lv(a, 'p_ult') ? (lv(a, 'p_ult') ? 2 : 1) : 0;
    for (let i = 0; i < tur; i++) this._turret(a, i);
    this.reward(a);
  }

  /** 以 owner 名义的一次爆炸（击倒爆炸、碎冰、烟花） */
  _boom(o, x, y, z, r, dmg, kind) {
    const k = this.knockMul(o), w = { splash: dmg * (1 + 0.25 * lv(o, 'b_knock')), splashMin: dmg * 0.4, splashRadius: r * this.radiusMul(o), selfMul: 0, knock: 4 * k, noise: 30, noSelf: true, kind };
    this.m._explode({ x, y, z, owner: o.id, slot: 1, pal: true, boom: true }, w, o, null, null, 0, -1, 0);
  }

  _fireworks(o, x, y, z) {
    const m = this.m;
    for (let i = 0; i < 3 && this.fireworks.length < FW_MAX; i++) {
      const a = m.rng() * Math.PI * 2, r = 2.2 + m.rng() * 2;
      const f = { owner: o.id, x: x + Math.cos(a) * r, y: y + 0.6, z: z + Math.sin(a) * r, at: m.time + 0.45 + i * 0.18 };
      f.y = m.world.floorAt(f.x, f.z, 0.2, y + 1) + 0.7;
      this.fireworks.push(f); m.emit('firework', { owner: o.id, x0: x, y0: y, z0: z, x: f.x, y: f.y, z: f.z, at: f.at });
    }
  }

  _turret(o, i) {
    const m = this.m;
    if (this.turrets.filter((q) => q.owner === o.id).length >= TURRET_MAX) { const j = this.turrets.findIndex((q) => q.owner === o.id); m.emit('turretGone', { id: this.turrets[j].id }); this.turrets.splice(j, 1); }
    const a = o.yaw + Math.PI + (i ? 0.8 : -0.8), x0 = o.x + Math.sin(a) * 1.3, z0 = o.z + Math.cos(a) * 1.3;
    const ok = m.world.fits(x0, z0, 0.35, m.world.floorAt(x0, z0, 0.3, o.y + 0.5), 1);
    const x = ok ? x0 : o.x, z = ok ? z0 : o.z, y = m.world.floorAt(x, z, 0.3, o.y + 0.5);
    const q = { id: this._tid++, owner: o.id, x, y, z, yaw: o.yaw, until: m.time + XMAS.pal.life * (1 + 0.4 * lv(o, 'p_time')), cool: 0.4, rate: lv(o, 'p_turret') >= 2 || lv(o, 'p_ult') ? 0.5 : 0.8 };
    this.turrets.push(q); m.emit('turret', { id: q.id, owner: o.id, x, y, z, until: q.until });
  }

  // ---------- 卡牌 ----------
  reward(a) {
    if (a.team !== HUMAN) return;
    a.xs.pending++;
    if (!a.xs.offer) this._offer(a);
  }

  /** 抽三张不同分支的卡；已投入的分支权重更高；分支满 ULT_AT 级给终极卡 */
  draw(a) {
    const m = this.m, X = a.xs, pol = this.policy[a.id] || 'auto', cand = [];
    for (let b = 0; b < BRANCHES.length; b++) { const c = this._cardOf(a, b); if (c) cand.push({ b, c, w: 1 + 1.5 * X.blv[b] }); }
    if (pol.startsWith('only:')) { const b = BRANCHES.findIndex((q) => q.id === pol.slice(5)), c = cand.find((q) => q.b === b); if (c) return [c.c]; }
    const out = [];
    while (out.length < 3 && cand.length) {
      let sum = 0; for (const q of cand) sum += q.w; let r = m.rng() * sum, j = 0;
      for (; j < cand.length - 1; j++) { r -= cand[j].w; if (r <= 0) break; }
      out.push(cand[j].c); cand.splice(j, 1);
    }
    return out;
  }

  _cardOf(a, b) {
    const X = a.xs, id = BRANCHES[b].id, ult = PERKS.find((c) => c.b === id && c.ult);
    if (X.blv[b] >= ULT_AT && !X.perks[ult.id]) return ult.id;
    const list = PERKS.filter((c) => c.b === id && !c.ult && (X.perks[c.id] || 0) < c.max);
    return list.length ? this.m.rng.pick(list).id : null;
  }

  _offer(a) {
    const X = a.xs, cards = this.draw(a);
    if (!cards.length) { X.pending = 0; return; }
    X.offer = cards;
    if (a.bot) this.choose(a.id, this._botPick(a, cards));
    else this.m.emit('perkOffer', { p: a.id, cards: [...cards] });
  }

  _botPick(a, cards) {
    const X = a.xs; let best = 0, bs = -1;
    for (let i = 0; i < cards.length; i++) { const c = PERK[cards[i]], v = (c.ult ? 100 : 0) + X.blv[branchOf(c.id)] * 3 + (cards.length - i) * 0.1; if (v > bs) { bs = v; best = i; } }
    return best;
  }

  /** 选卡（真人由界面调用）；返回是否成功 */
  choose(id, i) {
    const a = this.m.players[id], X = a.xs; if (!X.offer || i < 0 || i >= X.offer.length) return false;
    const cid = X.offer[i], c = PERK[cid], b = branchOf(cid);
    X.perks[cid] = (X.perks[cid] || 0) + 1; if (!c.ult) X.blv[b]++; X.picked.push(cid);
    if (cid === 'g_heart') { X.maxHearts++; X.hearts = Math.min(X.maxHearts, X.hearts + 1); if (this.final && this.final.p === id) { X.hpMax += XMAS.final.heartHp; a.hp += XMAS.final.heartHp; } }
    if (cid === 'r_mag') for (let s = 1; s <= Math.min(3, a.tier); s++) a.mag[s] = Math.min(a.mag[s], this.magOf(a, s));
    X.offer = null; X.pending = Math.max(0, X.pending - 1);
    this.m.emit('perk', { p: id, id: cid, branch: b, lv: X.perks[cid] });
    if (X.pending > 0 && a.team === HUMAN) this._offer(a);
    return true;
  }

  // ---------- 开火修正（人类） ----------
  /** Match._fire 推入弹体后调用：多重弹、溅射、冰霜标记 */
  onFire(p, q, w, v) {
    if (p.team !== HUMAN || q.slot === 0) return;
    const m = this.m, sp = lv(p, 'b_splash');
    if (sp && !w.splash) q.sx = { r: (1.5 + 0.5 * sp) * this.radiusMul(p), f: (0.25 + 0.2 * sp) * (1 + 0.25 * lv(p, 'b_knock')), k: 3.6 * this.knockMul(p) };
    const n0 = lv(p, 'r_multi') + (lv(p, 'r_ult') ? 2 : 0), n = q.slot === SLOT_SUPER ? Math.min(3, n0) : n0;
    for (let i = 0; i < n; i++) {
      const a = (i % 2 ? 1 : -1) * (0.05 + 0.035 * Math.floor(i / 2)) + (m.rng() - 0.5) * 0.02, c = Math.cos(a), s = Math.sin(a);
      m.projectiles.push({ ...q, id: m._pid++, vx: v.x * c - v.z * s, vz: v.x * s + v.z * c, vy: v.y + (m.rng() - 0.5) * 0.6, dmg: q.dmg * 0.6, pellet: true });
    }
  }

  /** 爆炸武器的修正（火箭、星炮）：返回改过的武器参数 */
  blast(p, w) {
    if (!p.xs || p.team !== HUMAN) return w;
    const r = this.radiusMul(p), k = this.knockMul(p); if (r === 1 && k === 1) return w;
    return { ...w, splashRadius: w.splashRadius * r, knock: w.knock * k, splash: w.splash * (1 + 0.25 * lv(p, 'b_knock')) };
  }

  // ---------- 每步 ----------
  tick(dt) {
    const m = this.m, t = m.time; if (m.state !== 'playing') return;
    for (const p of m.players) {
      const X = p.xs;
      if (X.turnUntil > 0 && t >= X.turnUntil) this._infect(p);
      if (!p.alive) continue;
      if (p.team === GHOUL) {
        // 飞扑命中：同一次飞扑最多打中一人
        if (this.pouncing(p) && X.pounceHit < 0) for (const v of m.players) {
          const o = this._saw(p, v); if (!v.alive || !m.isEnemy(p, v) || Math.hypot(o.x - p.x, o.z - p.z) > (p.bot ? XMAS.pounce.hitR : this.hero().hitR) || Math.abs(o.y - p.y) > 1.4) continue;
          const dx = o.x - p.x, dz = o.z - p.z, h = Math.hypot(dx, dz) || 1;
          X.pounceHit = v.id;
          if (m._damage(v, p, XMAS.final.pounce * (this.foe()?.dmg ?? 1), SLOT_SCYTHE, v.x, v.y + 1, v.z, dx / h, dz / h, false)) { v.vx += (dx / h) * 5; v.vz += (dz / h) * 5; m.emit('pounceHit', { p: p.id, victim: v.id }); }
          break;
        }
        this.landPounce(p); continue;
      }
      if (X.turnUntil > 0) continue;
      // 人类：环绕雪球、寒气光环、绝对零度
      const n = this.orbits(p);
      if (n) {
        X.orbitA += dt * 3.4 * (1 + 0.25 * lv(p, 'p_time'));
        const o = this._o || (this._o = { x: 0, y: 0, z: 0 }), dmg = XMAS.pal.orbit * this.palMul(p);
        for (let i = 0; i < n; i++) {
          this.orbitPos(p, i, o, n);
          for (const g of m.players) {
            if (!g.alive || g.team !== GHOUL || Math.hypot(g.x - o.x, g.z - o.z) > PLAYER.radius + 0.35 || o.y < g.y || o.y > g.y + PLAYER.height + 0.2) continue;
            const key = g.id * 8 + i, last = X.orbitHit.get(key) ?? -9; if (t - last < 0.45) continue;
            X.orbitHit.set(key, t); const dx = g.x - p.x, dz = g.z - p.z, h = Math.hypot(dx, dz) || 1;
            if (m._damage(g, p, dmg, 1, o.x, o.y, o.z, dx / h, dz / h, false, { pal: true, owner: p.id })) { g.vx += (dx / h) * 1.5; g.vz += (dz / h) * 1.5; m.emit('orbitHit', { p: p.id, victim: g.id, x: o.x, y: o.y, z: o.z }); }
          }
        }
      }
      const au = lv(p, 'f_aura');
      if (au) for (const g of m.players) if (g.alive && g.team === GHOUL && Math.hypot(g.x - p.x, g.z - p.z) < 3 + au) g.xs.auraUntil = t + 0.25;
      if (lv(p, 'f_ult') && t >= X.zeroAt) {
        let any = false;
        for (const g of m.players) if (g.alive && g.team === GHOUL && Math.hypot(g.x - p.x, g.z - p.z) < 6 && t >= g.protectUntil) { this._freeze(g, 1.4, p); any = true; }
        if (any) { X.zeroAt = t + 8; m.emit('zero', { p: p.id, x: p.x, y: p.y, z: p.z }); } else X.zeroAt = t + 0.5;
      }
    }
    // 雪人炮台
    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const q = this.turrets[i], o = m.players[q.owner];
      if (t >= q.until || o.team !== HUMAN) { this.turrets.splice(i, 1); m.emit('turretGone', { id: q.id }); continue; }
      q.cool -= dt; if (q.cool > 0) continue;
      let best = null, bd = 22;
      for (const g of m.players) { if (!g.alive || g.team !== GHOUL || t < g.protectUntil) continue; const d = Math.hypot(g.x - q.x, g.z - q.z); if (!this.unseen(g, d) && d < bd && m.world.clear(q.x, q.y + 1.1, q.z, g.x, g.y + 1, g.z)) { bd = d; best = g; } }
      if (!best) { q.cool = 0.25; continue; }
      q.cool = q.rate; this._turretShot(q, o, best);
    }
    // 烟花
    for (let i = this.fireworks.length - 1; i >= 0; i--) { const f = this.fireworks[i]; if (t < f.at) continue; this.fireworks.splice(i, 1); const o = m.players[f.owner]; if (o.team === HUMAN) this._boom(o, f.x, f.y, f.z, 2.6, 34, 'firework'); }
  }

  _turretShot(q, o, g) {
    const m = this.m, w = WEAPONS[1], from = { x: q.x, y: q.y + 1.15, z: q.z }, d = Math.hypot(g.x - q.x, g.z - q.z), tf = d / w.speed;
    const v = m.solve(from, g.x + g.vx * tf * 0.6, g.y + 0.95, g.z + g.vz * tf * 0.6, w.speed, w.gravity, {});
    q.yaw = Math.atan2(-(g.x - q.x), -(g.z - q.z));
    m.projectiles.push({ id: m._pid++, owner: o.id, slot: 1, x: from.x, y: from.y, z: from.z, px: from.x, py: from.y, pz: from.z, vx: v.x, vy: v.y, vz: v.z, g: w.gravity, r: w.radius, born: m.time, dmg: XMAS.pal.turret * this.palMul(o), charge: 0, pal: true });
    const l = Math.hypot(v.x, v.y, v.z);
    m.emit('turretShot', { id: q.id, owner: o.id, x: from.x, y: from.y, z: from.z, dx: v.x / l, dy: v.y / l, dz: v.z / l });
  }

  landPounce(p) { const X = p.xs; if (X.pounceUntil > 0 && this.m.time >= X.pounceUntil) { X.pounceUntil = 0; p.vx *= 0.3; p.vz *= 0.3; } }

  // ---------- 输赢 ----------
  timeUp() {
    const m = this.m;
    if (this.final) { m._end(HUMAN); return; }
    m._end(this.humans() >= XMAS.tooFewWin ? HUMAN : GHOUL);
  }

  /** 拾取：捣蛋鬼不能拾取；可可与礼物不回复心、不给护盾 */
  take(p, it) {
    if (p.team !== HUMAN || this.turning(p)) return null;
    const m = this.m;
    if (it.kind === 'bag') { if (p.snow >= SNOW.max) { m._full(p, it); return null; } p.snow = Math.min(SNOW.max, p.snow + it.amount); return 'bag'; }
    if (it.kind === 'cocoa') { p.speedUntil = m.time + XMAS.cocoaRush; return 'speed'; }
    const e = m.rng.pick(p.snow > SNOW.max - 40 ? ['speed'] : ['snow', 'snow', 'speed']);
    if (e === 'snow') p.snow = Math.min(SNOW.max, p.snow + XMAS.giftSnow); else p.speedUntil = m.time + 9;
    return e;
  }
}

/** 名单：0 号玩家选的阵营 side；其余按 6 人类 4 捣蛋鬼补齐 */
export function xmasTeams(side, n = 10, humans = 6) {
  const out = [side]; let h = humans - (side === HUMAN ? 1 : 0), g = n - humans - (side === GHOUL ? 1 : 0);
  for (let i = 1; i < n; i++) { if (h > 0 && (g === 0 || h >= g)) { out.push(HUMAN); h--; } else { out.push(GHOUL); g--; } }
  return out;
}

