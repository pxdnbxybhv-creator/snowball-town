// AI 对手。只写 player.cmd，与真人走同一套规则；只知道自己看见、听见、挨打和队友喊出来的信息。
//
// 每个 AI 一个 Brain：感知（视野锥 + 视线 + 反应时间 + 记忆）→ 决策（效用打分选目标）→ 走位（寻路 / 横移 / 掩体）→ 瞄准（限速转身 + 误差）→ 开火节奏。
// 难度参数在 config.js 的 DIFFICULTY，性格倾向在下面的 PERSONAS。
import { PLAYER, WEAPONS, SNOW, PICKUPS, DIFFICULTY, armOf } from '../config.js';
import { mulberry, wrapAngle, clamp } from '../core/util.js';
import { Nav } from './nav.js';
import { ghoulBrain } from './xmasbot.js';
import { siegeBrain } from './siegebot.js';
import { Crew, grabOffer, grabGoal } from './grabbot.js';

// aggr 好斗；range 交战距离倍率；want 对“升到手枪/步枪/火箭筒”的渴望；caution 惜命；hand 近战爱用徒手的概率；aim 误差倍率
const PERSONAS = {
  all: { aggr: 0.6, range: 1, want: [1, 0.75, 0.3], caution: 0.75, hand: 0.1, aim: 1 },
  rush: { aggr: 1, range: 0.72, want: [0.9, 0.55, 0.05], caution: 0.45, hand: 0.15, aim: 1.08 },
  sniper: { aggr: 0.45, range: 1.4, want: [0.95, 0.9, 0.2], caution: 0.95, hand: 0, aim: 0.85 },
  hoard: { aggr: 0.3, range: 1.05, want: [1, 1.05, 1.1], caution: 0.85, hand: 0, aim: 1.05 },
  brawl: { aggr: 0.85, range: 0.62, want: [0.6, 0.42, 0.08], caution: 0.5, hand: 0.55, aim: 0.95 },
};
const ORDER = ['all', 'rush', 'hoard', 'sniper', 'brawl', 'all', 'rush', 'hoard', 'sniper', 'all'];
const PREF = [10, 13, 19, 17];           // 各武器的理想交战距离
const RESERVE = [0, 20, 40, 45];         // 各等级希望留在背包里的弹药雪
const EYE = PLAYER.eye;

export class Bots {
  /**
   * @param {any} match
   * @param {'easy'|'normal'|'hard'} difficulty
   * @param {{skill?:Record<number,string|object>, persona?:Record<number,string>, relative?:boolean}} opt skill/persona 仅供模拟工具单独指定某个玩家；
   *   relative：难度只作用于真人的敌人，只当同伴的固定普通（圣诞特供里阵营会变，每步按当前阵营重算）
   */
  constructor(match, difficulty = 'normal', seed = 7, opt = {}) {
    this.match = match; this.rng = mulberry(seed); this.nav = Nav.for(match.world);
    this.claims = new Map();               // 雪堆/道具 → 正在前往的 AI，避免一窝蜂
    const order = [...ORDER]; for (let i = order.length - 1; i > 0; i--) { const j = this.rng.int(i + 1); [order[i], order[j]] = [order[j], order[i]]; }
    this.brains = []; this.byId = new Map(); let k = 0;
    for (const p of match.players) if (p.bot) {
      const s = opt.skill?.[p.id] ?? difficulty, sk = typeof s === 'string' ? DIFFICULTY[s] || DIFFICULTY.normal : s;
      const name = opt.persona?.[p.id] ?? order[k++ % order.length];
      const b = new Brain(this, p, sk, name, mulberry((seed * 131 + p.id * 7717) >>> 0)); this.brains.push(b); this.byId.set(p.id, b);
    }
    this.budget = 0; this.first = 0; this.watch = new Int16Array(match.players.length);
    this.team = match.mode !== 'ffa';      // 有队友（团队战、圣诞特供）
    this.sk = DIFFICULTY[difficulty] || DIFFICULTY.normal; this.seed = seed; this.order = order;
    this.rel = opt.relative ? { foe: DIFFICULTY[difficulty] || DIFFICULTY.normal, mate: DIFFICULTY.normal } : null;
    this.opt = opt;
    this.crew = match.grab ? new Crew(match) : null; // 抢礼物的分工
  }

  /** 联机：真人离开时 on=true 由电脑接手，回来时 on=false 交还 */
  seat(id, on) {
    const p = this.match.players[id], old = this.byId.get(id); if (on === !!old) return; p.bot = on; if (this.crew) this.crew.ai[id] = on; this.match.x?.seat(p, on);
    if (on) { const b = new Brain(this, p, this.sk, this.order[id % this.order.length], mulberry((this.seed * 131 + id * 7717) >>> 0)); this.brains.push(b); this.byId.set(id, b); }
    else { old.release(); this.brains.splice(this.brains.indexOf(old), 1); this.byId.delete(id); }
  }

  /** 每个模拟步在 match.step() 之前调用，写 player.cmd */
  update(dt) {
    const n = this.brains.length; if (!n) return;
    this.budget = 1;                       // 每步最多一次 A*
    if (this.crew) this.crew.update(this.match.time);
    this.watch.fill(0);
    for (const b of this.brains) if (b.p.alive && b.target >= 0) this.watch[b.target]++;
    if (this.rel) { const P = this.match.players, real = P.filter((p) => !p.bot), us = real.length ? real : [P[0]]; for (const b of this.brains) if (this.opt.skill?.[b.p.id] === undefined) b.sk = us.some((p) => this.match.isEnemy(p, b.p)) ? this.rel.foe : this.rel.mate; }
    this.first = (this.first + 1) % n;
    for (let i = 0; i < n; i++) this.brains[(this.first + i) % n].update(dt);
  }
}

class Brain {
  constructor(ai, p, sk, persona, rng) {
    this.ai = ai; this.m = ai.match; this.w = ai.match.world; this.nav = ai.nav; this.p = p; this.sk = sk; this.persona = persona; this.per = PERSONAS[persona]; this.rng = rng;
    this.seen = this.m.players.map(() => ({ vis: false, known: false, since: 0, react: 0, t: -99, x: 0, y: 0, z: 0, vx: 0, vz: 0, vt: 0 }));
    this.si = p.id; this.heard = 0; this.muz = { x: 0, y: 0, z: 0 }; this.aimP = { x: 0, y: 0, z: 0 };
    this.reset();
  }

  reset() {
    const p = this.p, t = this.m.time;
    for (const s of this.seen) { s.vis = s.known = false; s.t = -99; }
    this.dead = false; this.target = -1; this.goal = { type: 'roam', x: p.x, y: p.y, z: p.z, done: true, until: 0 }; this.path = null; this.pi = 0; this.wantPath = false; this.lookT = 0;
    this.yaw = p.yaw; this.pitch = 0; this.dy = 0; this.dp = 0; this.wy = this.yaw; this.wp = 0;       // 当前视角 = 期望视角 + 尚未转完的角度
    this.ex = 0; this.ey = 0; this.tx = 0; this.ty = 0; this.errT = 0; this.lead = 1; this.head = false;
    this.thinkT = this.rng() * 0.4; this.fireT = t + 0.3; this.burst = 0; this.lineT = 0; this.line = false; this.lineOk = t; this.flankT = 0; this.flank = false; this.feet = false; this.area = null; this.areaT = 0; this.areaSeen = 0; this.wantCharge = 0.6;
    this.side = this.rng() < 0.5 ? 1 : -1; this.sideT = 0; this.probeT = 0; this.canSide = this.canFwd = true; this.boxed = 0; this.hurtSeen = p.hurtAt; this.underT = -99; this.jumpT = t + 1 + this.rng() * 3;
    this.stuckT = 0; this.sx = p.x; this.sz = p.z; this.stuck = 0; this.dodgeT = 0; this.dodge = 0; this.scan = this.yaw; this.scanT = 0; this.coverT = 0; this.cover = null; this.useHand = this.rng() < this.per.hand; this.slotT = 0;
    this.bad = []; this.help = null; this.wait = t + this.rng() * 0.5; this.claim = null; this.press = false;
  }

  // ---------- 主流程 ----------
  update(dt) {
    const p = this.p, m = this.m, c = p.cmd, t = m.time;
    if (!p.alive) { if (!this.dead) { this.dead = true; this.release(); this.target = -1; } return; }
    if (this.dead) this.reset();
    c.slot = -1; c.jump = c.reload = c.collect = c.upgrade = false;
    if (m.state !== 'playing') { c.mx = c.mz = 0; c.fire = false; if (this.scanT < t) { this.scanT = t + 0.8 + this.rng() * 1.5; this.scan = p.yaw + (this.rng() - 0.5) * 0.9; } this.view(dt, this.scan, 0, 3); c.yaw = this.yaw; c.pitch = this.pitch; return; } // 倒数时四下张望
    if (m.siege) return siegeBrain(this, dt, t);   // 无尽抵御：守塔
    if (m.x && p.team === 1) { if (!this.g) { this.release(); this.target = -1; } return ghoulBrain(this, dt, t); } // 圣诞特供的捣蛋鬼
    this.sense(t);
    if (this.target >= 0 && !m.players[this.target].alive) { this.target = -1; this.area = null; this.thinkT = Math.min(this.thinkT, 0.1 + this.rng() * 0.25); }
    if (m.grab && (p.parcel >= 0) !== (this.goal.type === 'carry')) { this.thinkT = 0; if (p.parcel < 0) this.goal.done = true; } // 刚扛起或刚脱手：马上重新决定
    this.thinkT -= dt;
    if (this.thinkT <= 0 && t > this.wait) { this.thinkT = this.sk.think * (0.7 + this.rng() * 0.6); this.think(t); }
    this.act(dt, t);
  }

  // ---------- 感知 ----------
  sense(t) {
    const m = this.m, p = this.p, P = m.players, n = P.length;
    for (let i = 0; i < n; i++) { this.si = (this.si + 1) % n; if (m.isEnemy(p, P[this.si])) break; }
    const o = P[this.si], s = this.seen[this.si];
    if (m.isEnemy(p, o)) {
      if (!o.alive) { s.vis = s.known = false; s.t = -99; } else {
        const dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
        let vis = false;
        if ((d < this.sk.sight || (s.vis && d < this.sk.sight + 6)) && !(m.x && m.x.unseen(o, d))) {
          const off = Math.abs(wrapAngle(Math.atan2(-dx, -dz) - this.yaw)), fov = t - s.t < 1.2 ? 1.7 : 1.15;
          if (off < fov || d < 3.6) vis = this.w.clear(p.x, p.y + EYE, p.z, o.x, o.y + 0.95, o.z) || this.w.clear(p.x, p.y + EYE, p.z, o.x, o.y + 1.45, o.z);
        }
        if (vis) {
          if (!s.vis) { const fresh = t - s.t < 1.5; s.vis = true; s.since = t; s.react = this.rng.range(this.sk.react[0], this.sk.react[1]) * (fresh ? 0.35 : d > 26 ? 1.3 : 1); s.vx = o.vx * 0.5; s.vz = o.vz * 0.5; s.vt = t; }
          const k = 1 - Math.exp(-(t - s.vt) / this.sk.vlag); s.vx += (o.vx - s.vx) * k; s.vz += (o.vz - s.vz) * k; s.vt = t;
          s.x = o.x; s.y = o.y; s.z = o.z; s.t = t;
          if (!s.known && t - s.since >= s.react) { s.known = true; if (this.target < 0 || !this.seen[this.target].known) this.thinkT = 0; }
        } else if (s.vis) { s.vis = s.known = false; if (this.si === this.target) this.thinkT = Math.min(this.thinkT, 0.35); }
      }
    }
    // 听觉
    const N = m.noises;
    for (let i = N.length - 1; i >= 0 && N[i].t > this.heard; i--) {
      const q = N[i]; if (q.p === p.id) continue;
      const d = Math.hypot(q.x - p.x, q.z - p.z); if (d > q.r) continue;
      if (m.isEnemy(p, P[q.p])) {
        const e = this.seen[q.p]; if (e.vis || !P[q.p].alive || t - e.t < 1) continue;
        const r = 1 + d * 0.13; e.x = q.x + (this.rng() - 0.5) * 2 * r; e.z = q.z + (this.rng() - 0.5) * 2 * r; e.y = p.y; e.vx = e.vz = 0; e.t = t - 0.8;
      } else if (this.ai.team) this.help = { x: q.x, z: q.z, t };
    }
    this.heard = t;
    // 挨打：大致知道来自哪个方向
    if (p.hurtAt > this.hurtSeen) {
      this.hurtSeen = p.hurtAt; this.underT = t; let a = -1, at = -1;
      for (const [id, r] of p.dmgFrom) if (r.t > at) { at = r.t; a = id; }
      this.ex += (this.rng() - 0.5) * this.sk.err * 1.6; this.ey += (this.rng() - 0.3) * this.sk.err;
      if (a >= 0 && P[a].alive) {
        const e = this.seen[a], o2 = P[a];
        if (!e.vis) { const r = 0.6 + Math.hypot(o2.x - p.x, o2.z - p.z) * 0.12; e.x = o2.x + (this.rng() - 0.5) * 2 * r; e.z = o2.z + (this.rng() - 0.5) * 2 * r; e.y = o2.y; e.t = t - 0.1; e.vx = e.vz = 0; }
        this.hitBy = a; this.hitT = t;
        this.thinkT = Math.min(this.thinkT, this.sk.react[0] * 0.6);
      }
      if (this.rng() < this.sk.dodge) { this.side = -this.side; this.sideT = t + 0.4 + this.rng() * 0.5; if (this.rng() < 0.35) this.press = true; }
    }
  }

  // ---------- 决策 ----------
  pickTarget(t) {
    const m = this.m, p = this.p; let best = -1, bs = 0;
    for (const o of m.players) {
      if (!o.alive || !m.isEnemy(p, o)) continue;
      const s = this.seen[o.id], age = t - s.t; if (age > 7) continue;
      if (!s.known && s.vis && t - s.since < s.react && o.id !== this.target) continue;
      const d = Math.hypot(s.x - p.x, s.z - p.z), mine = o.id === this.target, revenge = this.hitBy === o.id && t - this.hitT < 3;
      let v = 60 - d * (0.9 - 0.25 * (this.per.range - 1)) - age * 7 + (s.known ? 22 : 0) + (mine ? 9 : 0) + (revenge ? 16 : 0);
      const h = o.dmgFrom.get(p.id); if (h && t - h.t < 5) v += Math.min(18, h.d * 0.25);
      if (s.vis && t < o.protectUntil) v -= 45;
      if (m.grab && o.parcel >= 0) v += 26;  // 抢礼物：先打扛着礼包的人
      const crowd = this.ai.watch[o.id] - (mine ? 1 : 0);
      v -= crowd * 8;
      if (!o.bot && crowd >= this.sk.crowd && !(revenge && d < 22) && d > 7) v -= this.ai.team ? 42 : 60;
      if (p.tier === 3 && s.vis) for (const q of m.players) if (q !== o && q.alive && m.isEnemy(p, q) && this.seen[q.id].vis && Math.hypot(q.x - o.x, q.z - o.z) < 4.5) v += 14;
      if (v > bs) { bs = v; best = o.id; }
    }
    return best;
  }

  think(t) {
    const m = this.m, p = this.p, per = this.per, rng = this.rng, G = this.goal;
    if (this.ai.team) for (const b of this.ai.brains) if (b !== this && b.p.alive && b.p.team === p.team && b.target >= 0) { // 队友报点
      const e = b.seen[b.target], s = this.seen[b.target]; if (e.known && t - s.t > 1.5 && Math.hypot(b.p.x - p.x, b.p.z - p.z) < 45) { s.x = e.x; s.y = e.y; s.z = e.z; s.vx = s.vz = 0; s.t = t - 0.9; }
      if (t - b.underT < 1.5) this.help = { x: b.p.x, z: b.p.z, t };
    }
    if (m.grab) {
      if (p.parcel >= 0) { this.target = -1; this.area = null; if (G.type !== 'carry' || G.done || t > G.until) this.begin({ type: 'carry' }, t, null); return; } // 扛着礼包：只管回家
      for (const o of m.players) if (o.alive && o.parcel >= 0 && m.isEnemy(p, o)) { const s = this.seen[o.id]; if (t - s.t > 1.2 && Math.hypot(o.x - p.x, o.z - p.z) < 40) { s.x = o.x; s.y = o.y; s.z = o.z; s.vx = s.vz = 0; s.t = t - 0.9; } } // 扛礼包的人位置是公开的
    }
    const prev = this.target; this.target = this.pickTarget(t);
    if (this.target !== prev) { this.head = rng() < this.sk.head; this.line = false; this.lineT = 0; if (this.target >= 0 && prev >= 0) this.fireT = Math.max(this.fireT, t + this.sk.react[0] * 0.5); }
    const s = this.target >= 0 ? this.seen[this.target] : null, o = this.target >= 0 ? m.players[this.target] : null;
    const vis = !!s && s.known, d = s ? Math.hypot(s.x - p.x, s.z - p.z) : 99, age = s ? t - s.t : 99, hp = p.hp + p.shield * 0.7, under = t - this.underT < 1.6;
    const aggr = Math.min(1, per.aggr + (p.tier === 3 ? 0.35 : 0)); // 扛上火箭筒就主动出击
    const fin = p.slot > 3, need = p.tier < 3 && !fin ? WEAPONS[p.tier + 1].cost : 0, w = WEAPONS[p.tier], rounds = p.tier ? p.mag[p.tier] + Math.floor(p.snow / w.snowPerRound) : 9;
    const j = () => rng() * 9; let best = null, bs = -1e9;
    const offer = (type, v, extra) => { v += j() + (G.type === type && !G.done ? 8 : 0); if (v > bs) { bs = v; best = { type, extra }; } };

    if (vis) offer('fight', 58 + 20 * aggr + (p.tier - o.tier) * 5 + (d < 10 ? 8 : 0) - Math.max(0, 55 - hp) * per.caution * 0.7 - (d > 34 ? 14 : 0) - (rounds < 2 ? 12 : 0) - (t < o.protectUntil ? 40 : 0));
    else if (s && age < 7) offer('hunt', (m.x && !fin ? 6 : 36) + 26 * aggr - age * 5 - Math.max(0, 60 - hp) * per.caution * 0.8 + (p.tier - 1) * 5);
    if (need && p.snow < need) offer('gather', 8 + 64 * per.want[p.tier] + 16 * (p.snow / need) - (vis ? (d < 14 ? 48 : d < 25 ? 30 : 14) : 0) - (under ? 40 : 0));
    else if (!fin && (!need || p.snow < RESERVE[p.tier])) { if (p.snow < RESERVE[p.tier]) offer('gather', 20 + 50 * (1 - p.snow / RESERVE[p.tier]) + (rounds < 3 ? 14 : 0) - (vis ? 26 : 0) - (under ? 34 : 0)); }
    if (m.canUpgrade(p)) offer('upgrade', 48 + 42 * per.want[p.tier] + (vis ? (d > 24 ? 0 : -26) : 12) - (under ? 26 : 0));
    if (hp < 72 && !m.x) offer('heal', (78 - hp) * 1.15 * per.caution + (vis ? -4 : 8) + (under ? 6 : 0));
    let it = null, iv = 0;
    if (!fin) for (const q of m.pickups) {
      if (!q.active || q.kind === 'cocoa' || this.ai.claims.has('i' + q.id) && this.ai.claims.get('i' + q.id) !== p.id || this.isBad(q.x, q.z)) continue;
      const e = Math.hypot(q.x - p.x, q.z - p.z); if (e > (q.kind === 'bag' ? 24 : 34) || (q.kind === 'bag' && (p.snow > SNOW.max - 15 || q.at - t < e / 5))) continue;
      const v = (q.kind === 'gift' ? 58 : 46 + Math.min(16, q.amount * 0.25) * (need ? 1 : 0.4)) - e * 1.15 - (vis ? 24 : 0); if (v > iv) { iv = v; it = q; }
    }
    if (it) offer('take', iv, it);
    if (this.ai.team && !vis && this.help && t - this.help.t < 4 && Math.hypot(this.help.x - p.x, this.help.z - p.z) > 9) offer('help', 36 + 16 * aggr - Math.hypot(this.help.x - p.x, this.help.z - p.z) * 0.5);
    if (m.x && !fin && !vis) { const g = this.mate(); if (g && g.d > 11) offer('regroup', 30 + Math.min(26, g.d * 0.7), g); }   // 圣诞特供：人类抱团
    if (m.grab) grabOffer(this, offer, vis, hp, under);
    offer('roam', 22 + 14 * aggr);
    if (best.type === G.type && !G.done && t < G.until && !(best.type === 'hunt' && Math.hypot(G.x - s.x, G.z - s.z) > 5) && !((best.type === 'take' || best.type === 'fetch') && G.id !== best.extra.id)) return;
    this.begin(best, t, s);
  }

  begin(choice, t, s) {
    const p = this.p, m = this.m, type = choice.type; this.release(); this.cover = null;
    let g = null;
    if (type === 'fight') { g = { x: p.x, y: p.y, z: p.z, until: t + 4 }; if (this.goal.type !== 'fight') { this.lineOk = t; this.flank = false; } }
    else if (type === 'hunt') g = { x: s.x, y: s.y, z: s.z, until: t + 5, reach: 2.2 };
    else if (type === 'gather') g = this.gatherSpot(t);
    else if (type === 'upgrade') g = { x: p.x, y: p.y, z: p.z, until: t + 2.5 };
    else if (type === 'heal') g = this.healSpot(t);
    else if (type === 'take') { const q = choice.extra; g = { x: q.x, y: q.y, z: q.z, id: q.id, reach: 0.4, until: t + 9 }; this.take('i' + q.id); }
    else if (type === 'help') g = { x: this.help.x, y: p.y, z: this.help.z, reach: 7, until: t + 6 };
    else if (type === 'regroup') { const q = choice.extra.p; g = { x: q.x, y: q.y, z: q.z, reach: 6, until: t + 3 }; }
    else if (type === 'carry' || type === 'fetch' || type === 'cut' || type === 'escort') g = grabGoal(this, type, choice.extra, t);
    if (!g) g = this.roamSpot(t);
    g.type = g.type || type; g.done = false; g.arrived = false; g.reach = g.reach || 0.7; this.goal = g;
    if (type !== 'fight' && type !== 'upgrade') this.go(g.x, g.y, g.z); else this.path = null;
  }

  /** 圣诞特供：身边人最多的同伴（自己除外），用来抱团 */
  mate() {
    const p = this.p, m = this.m; let best = null, bs = 1e9;
    for (const o of m.players) {
      if (o === p || !m.x.isHuman(o)) continue; const d = Math.hypot(o.x - p.x, o.z - p.z); let v = d;
      for (const q of m.players) if (q !== p && q !== o && m.x.isHuman(q)) v -= Math.max(0, 12 - Math.hypot(q.x - o.x, q.z - o.z)) * 0.8;
      if (v < bs) { bs = v; best = { p: o, d }; }
    }
    return best;
  }
  take(k) { this.claim = k; this.ai.claims.set(k, this.p.id); }
  release() { if (this.claim !== null && this.claim !== undefined) { if (this.ai.claims.get(this.claim) === this.p.id) this.ai.claims.delete(this.claim); this.claim = null; } }
  isBad(x, z) { const t = this.m.time; for (const b of this.bad) if (b.t > t && Math.hypot(b.x - x, b.z - z) < 1.6) return true; return false; }

  /** 威胁来源：当前或刚见过的敌人 */
  threats(t) { const out = []; for (const o of this.m.players) { const s = this.seen[o.id]; if (o.alive && this.m.isEnemy(this.p, o) && t - s.t < 5) out.push(s); } out.sort((a, b) => b.t - a.t); if (out.length > 3) out.length = 3; return out; }
  hidden(x, y, z, th) { for (const s of th) if (this.w.clear(s.x, s.y + EYE, s.z, x, y + 1, z)) return false; return true; }

  gatherSpot(t) {
    const p = this.p, m = this.m, nav = this.nav, th = this.threats(t), need = (p.tier < 3 ? WEAPONS[p.tier + 1].cost : RESERVE[3] + 20) - p.snow; let best = null, bs = 1e9;
    for (const s of m.piles) {
      const e = Math.hypot(s.x - p.x, s.z - p.z), k = 'p' + s.id, own = this.ai.claims.get(k);
      if (s.amount < 25 || e > 60 || this.isBad(s.x, s.z)) continue;
      let c = e / 5 + Math.min(need, s.amount) / SNOW.pile + Math.max(0, need - s.amount) / SNOW.ground + this.rng() * 1.5; if (own !== undefined && own !== p.id) c += 4;
      for (const q of th) c += Math.max(0, 20 - Math.hypot(q.x - s.x, q.z - s.z)) * 0.35;
      if (m.x) { const g = this.mate(); if (g) c += Math.max(0, Math.hypot(g.p.x - s.x, g.p.z - s.z) - 10) * 0.25; }
      if (c < bs) { bs = c; best = { x: s.x, y: this.w.heightAt(s.x, s.z), z: s.z, pile: s.id, reach: s.r + 0.75, until: t + 22, k }; }
    }
    // 就近找一块看不见敌人的雪地
    for (let i = 0; i < 9; i++) {
      const a = this.rng() * 6.283, r = i ? 2 + this.rng() * 13 : 0, n = nav.nearest(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r, 2.5, m.props);
      if (n < 0 || !nav.snow[n] || this.isBad(nav.x[n], nav.z[n])) continue;
      const x = nav.x[n], y = nav.y[n], z = nav.z[n], e = Math.hypot(x - p.x, z - p.z);
      let c = e / 5 + need / SNOW.ground + 0.5; if (th.length && !this.hidden(x, y, z, th)) c += 5 + this.per.caution * 3;
      if (c < bs) { bs = c; best = { x, y, z, reach: 0.35, until: t + 20 }; }
    }
    if (best && best.k) this.take(best.k);
    return best;
  }

  healSpot(t) {
    const p = this.p, m = this.m, th = this.threats(t); let best = null, bs = 1e9;
    const cost = (x, z) => { let c = Math.hypot(x - p.x, z - p.z); for (const q of th) c += Math.max(0, 14 - Math.hypot(q.x - x, q.z - z)) * 1.2; return c; };
    for (const q of m.pickups) if (q.active && q.kind === 'cocoa' && !this.isBad(q.x, q.z) && !(this.ai.claims.has('i' + q.id) && this.ai.claims.get('i' + q.id) !== p.id)) { const c = cost(q.x, q.z); if (c < bs && c < 60) { bs = c; best = { x: q.x, y: q.y, z: q.z, id: q.id, reach: 0.4, until: t + 11, k: 'i' + q.id }; } }
    for (const f of this.w.layout.fires || []) { const c = cost(f.x, f.z) + 7; if (c < bs) { const n = this.nav.nearest(f.x + (this.rng() - 0.5) * f.r, this.w.heightAt(f.x, f.z), f.z + (this.rng() - 0.5) * f.r, 3, m.props); if (n >= 0) { bs = c; best = { x: this.nav.x[n], y: this.nav.y[n], z: this.nav.z[n], reach: 0.8, until: t + 14, fire: true }; } } }
    if (th.length && bs > 14) { const c = this.findCover(th, 16); if (c) best = { ...c, reach: 0.6, until: t + 8, hide: true }; }
    if (best && best.k) this.take(best.k);
    return best;
  }

  roamSpot(t) {
    const m = this.m, p = this.p, rng = this.rng, L = this.w.layout; let best = null, bs = -1e9;
    for (let i = 0; i < 7; i++) {
      let x, z, bonus = 0; const q = rng();
      if (q < 0.3 && m.piles.length) { const s = rng.pick(m.piles); x = s.x; z = s.z; bonus = 5; } else if (q < 0.5 && m.pickups.length) { const s = rng.pick(m.pickups); x = s.x; z = s.z; bonus = 6; } else { const n = this.nav.nodes[rng.int(this.nav.nodes.length)]; x = this.nav.x[n]; z = this.nav.z[n]; }
      const b = L.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2, e = Math.hypot(x - p.x, z - p.z);
      let v = bonus - Math.hypot(x - cx, z - cz) * 0.45 - Math.abs(e - 24) * 0.25 + rng() * 8; if (e < 6 || this.isBad(x, z)) v -= 60;
      if (this.ai.team) for (const o of m.players) if (o !== p && o.alive && o.team === p.team) v -= Math.max(0, 8 - Math.hypot(o.x - x, o.z - z)) * 0.5;
      if (v > bs) { bs = v; best = { x, z }; }
    }
    const n = this.nav.nearest(best.x, this.w.heightAt(best.x, best.z), best.z, 6, m.props);
    if (n < 0) return { type: 'roam', x: p.x, y: p.y, z: p.z, until: t + 1 };
    return { type: 'roam', x: this.nav.x[n], y: this.nav.y[n], z: this.nav.z[n], reach: 2, until: t + 12 };
  }

  /** 附近看不见威胁的位置 */
  findCover(th, maxR = 13) {
    const p = this.p, nav = this.nav; let best = null, bs = 1e9; const a0 = this.rng() * 6.283;
    for (let i = 0; i < 14; i++) {
      const a = a0 + i * 2.4, r = 1.5 + (i / 13) * (maxR - 1.5), n = nav.nearest(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r, 1.6, this.m.props);
      if (n < 0) continue;
      const x = nav.x[n], y = nav.y[n], z = nav.z[n]; let c = Math.hypot(x - p.x, z - p.z);
      for (const s of th) { const d0 = Math.hypot(s.x - p.x, s.z - p.z), d1 = Math.hypot(s.x - x, s.z - z); if (d1 < d0 - 1) c += (d0 - d1) * 1.4; }
      if (c < bs && this.hidden(x, y, z, th)) { bs = c; best = { x, y, z }; }
    }
    return best;
  }

  // ---------- 寻路 ----------
  go(x, y, z) { this.dx = x; this.dz = z; this.dyy = y; this.wantPath = true; }

  /** 沿路径走；返回期望的世界方向（写入 this.mvx/mvz），到达返回 true */
  follow(t, reach) {
    const p = this.p; this.mvx = this.mvz = 0;
    if (this.wantPath) {
      if (this.ai.budget > 0) {
        this.ai.budget--; this.wantPath = false;
        this.path = this.nav.find(p.x, p.y, p.z, this.dx, this.dyy, this.dz, { props: this.m.props, salt: p.id + 1 }); this.pi = 0; this.lookT = 0;
        if (!this.path) { this.bad.push({ x: this.dx, z: this.dz, t: t + 10 }); if (this.bad.length > 6) this.bad.shift(); this.goal.done = true; this.thinkT = Math.min(this.thinkT, 0.05); return false; }
      } else if (!this.path) return false;
    }
    const e = Math.hypot(this.dx - p.x, this.dz - p.z);
    if (e < reach && Math.abs(this.dyy - p.y) < 1.5) return true;
    const P = this.path; if (!P) return true;
    const last = P.length / 3 - 1;
    if (t > this.lookT) { // 视线拉直：能直接走到更远的点就跳过中间点
      this.lookT = t + 0.09 + this.rng() * 0.05;
      for (let k = Math.min(last, this.pi + 3); k > this.pi; k--) if (Math.hypot(P[k * 3] - p.x, P[k * 3 + 2] - p.z) < 11 && this.nav.walkable(p.x, p.y, p.z, P[k * 3], P[k * 3 + 1], P[k * 3 + 2])) { this.pi = k; break; }
    }
    let dx = P[this.pi * 3] - p.x, dz = P[this.pi * 3 + 2] - p.z, d = Math.hypot(dx, dz);
    if (d < (this.pi < last ? 0.55 : 0.3)) { if (this.pi >= last) return true; this.pi++; this.lookT = 0; dx = P[this.pi * 3] - p.x; dz = P[this.pi * 3 + 2] - p.z; d = Math.hypot(dx, dz) || 1; }
    this.mvx = dx / d; this.mvz = dz / d;
    return false;
  }

  // ---------- 执行 ----------
  act(dt, t) {
    const p = this.p, m = this.m, c = p.cmd, sk = this.sk, G = this.goal, o = this.target >= 0 ? m.players[this.target] : null, s = o ? this.seen[this.target] : null;
    const vis = !!s && s.known && o.alive, d = s ? Math.hypot(s.x - p.x, s.z - p.z) : 99, under = t - this.underT < 1.2;
    let mx = 0, mz = 0, collect = false, busy = p.upgrading > 0;
    this.mvx = this.mvz = 0;
    // 走位
    if (G.type === 'fight') {
      if (!s || (!vis && t - s.t > 0.8)) { G.done = true; this.thinkT = Math.min(this.thinkT, 0.05); }
      else this.fightMove(dt, t, o, s, d);
      mx = this.mvx; mz = this.mvz;
    } else if (G.type === 'upgrade') {
      if (!busy && !m.canUpgrade(p)) { G.done = true; this.thinkT = Math.min(this.thinkT, 0.1); }
      else if (!busy) {
        // 先躲开视线再升级；躲不掉就赌一把
        if (vis && d < 26 && this.cover === null && t > this.coverT) { this.coverT = t + 1; this.cover = this.findCover(this.threats(t)) || false; if (this.cover) this.go(this.cover.x, this.cover.y, this.cover.z); }
        if (this.cover) { if (this.follow(t, 0.7) || !vis && t - s?.t > 0.5) { this.cover = false; } mx = this.mvx; mz = this.mvz; }
        else if (!under) c.upgrade = !p.upHeld;
        else { this.strafe(t, s); mx = this.mvx; mz = this.mvz; }
        if (t > G.until + 2) G.done = true;
      }
    } else {
      const there = this.follow(t, G.reach); mx = this.mvx; mz = this.mvz;
      if (t > G.until) { G.done = true; this.thinkT = Math.min(this.thinkT, 0.05); }
      if (there) {
        if (!G.arrived) { G.arrived = true; G.at = t; }
        if (G.type === 'gather') {
          const goalSnow = p.tier < 3 ? WEAPONS[p.tier + 1].cost + (this.per.want[p.tier] > 0.9 ? 6 : 0) : SNOW.max * 0.75, src = m.collectSource(p);
          if (!src || p.snow >= Math.min(goalSnow, SNOW.max)) { G.done = true; this.thinkT = 0; if (!src) { this.bad.push({ x: G.x, z: G.z, t: t + 8 }); if (this.bad.length > 6) this.bad.shift(); } } else if (G.pile !== undefined && !src.pile && need(p) > 45 && t - G.at > 1) { G.done = true; this.thinkT = 0; } else collect = true;
        } else if (G.type === 'heal') {
          if (p.hp > 92 || (!G.fire && !G.hide) || t - G.at > 9 || (vis && under)) { G.done = true; this.thinkT = Math.min(this.thinkT, 0.1); }
          else if (p.snow < SNOW.max * 0.6 && m.collectSource(p) && !vis) collect = true; // 回暖时顺手攒雪
        } else {
          if (G.type === 'hunt' && s && !s.vis) { s.t = -99; this.target = -1; this.scanT = 0; } // 扑空：不再惦记这个位置
          if (G.type === 'help') this.help = null;
          if (G.type === 'take') { this.bad.push({ x: G.x, z: G.z, t: t + 8 }); if (this.bad.length > 6) this.bad.shift(); } // 到了却没捡到（例如雪包落在够不着的地方）
          G.done = true; this.thinkT = Math.min(this.thinkT, 0.05);
        }
      } else if (G.type === 'take') { let on = false; for (const q of m.pickups) if (q.id === G.id && q.active) on = true; if (!on) { G.done = true; this.thinkT = Math.min(this.thinkT, 0.05); } }
      else if (G.type === 'fetch') { const q = m.grab.get(G.id); if (!q || q.by >= 0) { G.done = true; this.thinkT = Math.min(this.thinkT, 0.05); } }
      if (G.type === 'heal' && G.id !== undefined && p.hp > 94) G.done = true;
      // 赶路时被打：轻微左右晃
      if (under && !there && (mx || mz) && sk.strafe > 0.5) { const q = Math.sin(t * 5 + p.id) * 0.55 * sk.strafe; const ox = mx; mx += -mz * q; mz += ox * q; }
    }
    if (m.x && p.team === 0 && !busy && this.kite(t)) { mx = this.mvx; mz = this.mvz; collect = false; } // 圣诞特供：被捣蛋鬼贴近时边退边打
    if (this.dodgeT > t && !collect) { mx += this.dodge * Math.cos(this.yaw); mz -= this.dodge * Math.sin(this.yaw); }

    // 瞄准
    const shoot = vis && !collect && !busy && !(G.type === 'upgrade' && !under), dist = this.aim(dt, t, o, s, vis, d, mx, mz, collect);
    // 武器与开火
    this.weapon(t, vis, d);
    if (p.slot === 3 && !vis && s && t > this.areaT && !this.area) { this.areaT = t + 0.3; if (s.t !== this.areaSeen && t - s.t < 2 && t - s.t > 0.25 && d < 26 && this.sk.think < 0.7) this.scoutArea(t, s); }
    if (vis) this.area = null;
    if (shoot) this.trigger(t, o, s, d); else if (this.area && !collect && !busy) this.areaFire(t); else { this.burst = 0; if (p.charging && G.type === 'hunt' && sk.think < 0.6 && p.charge < 1) { /* 转角前先蓄着 */ } else c.fire = false; }
    if (p.slot > 0 && !vis && !p.reloading && !collect && p.mag[p.slot] < m.magOf(p, p.slot) * 0.55 && p.snow >= armOf(p.slot).snowPerRound && t - (s ? s.t : -9) > 0.8) c.reload = true;
    if (p.parcel >= 0) c.fire = c.reload = false; // 扛着礼包：开火键是放下，别误按
    if (collect && !p.charging) { c.fire = false; c.collect = true; mx = mz = 0; }

    // 世界方向 → 相对视角
    const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    this.unstick(t, mx, mz); if (this.stuck > 1 && this.freeT > t) { mx = this.fx; mz = this.fz; }
    const S = Math.sin(this.yaw), K = Math.cos(this.yaw); c.mx = mx * K - mz * S; c.mz = -mx * S - mz * K;
    if (this.press) { this.press = false; if (p.grounded && !collect && !busy) c.jump = true; }
    c.yaw = this.yaw; c.pitch = this.pitch;
    const cp = Math.cos(this.pitch); c.ax = p.x - S * cp * dist; c.ay = p.y + EYE + Math.sin(this.pitch) * dist; c.az = p.z - K * cp * dist;
  }

  strafe(t, s) {
    const p = this.p; if (t > this.sideT) { this.sideT = t + 0.45 + this.rng() * 1.1; if (this.rng() < 0.72) this.side = -this.side; }
    const dx = s ? s.x - p.x : -Math.sin(this.yaw), dz = s ? s.z - p.z : -Math.cos(this.yaw), d = Math.hypot(dx, dz) || 1;
    this.mvx = (-dz / d) * this.side * this.sk.strafe; this.mvz = (dx / d) * this.side * this.sk.strafe;
  }

  fightMove(dt, t, o, s, d) {
    const p = this.p, sk = this.sk, w = armOf(p.slot);
    // 装填或体温低时躲到掩体后
    const weak = p.slot > 0 && p.reloading > 0.5 || p.hp < 38 * this.per.caution + 6;
    if (weak && t > this.coverT && !this.cover) { this.coverT = t + 1.4; if (this.rng() < sk.cover) { this.cover = this.findCover(this.threats(t), 9); if (this.cover) this.go(this.cover.x, this.cover.y, this.cover.z); } }
    if (this.cover) {
      const at = this.follow(t, 0.6);
      if (!weak || t - this.coverT > 2.2 || (at && !p.reloading)) this.cover = null; else if (!at) return;
      if (at) { this.mvx = this.mvz = 0; return; }
    }
    const pref = (PREF[p.slot] ?? 14) * this.per.range, near = pref * 0.6, far = pref * 1.35;
    if (d > far + 7 || (Math.abs(s.y - p.y) > 1.6 && d > near)) { // 远：走路径靠近
      if (t > (this.repath || 0)) { this.repath = t + 1.1 + this.rng() * 0.5; this.go(s.x, s.y, s.z); }
      this.follow(t, near); if (this.mvx || this.mvz) return;
    }
    // 看得见却打不着（隔着矮墙、栅栏对瞪）：换到能出手的位置，找不到就绕过去
    if (t - this.lineOk > 0.7 && p.reloading <= 0) {
      if (!this.flank || t > this.flankT) { this.flank = true; this.flankT = t + 2.5; const q = this.vantage(s) || s; this.go(q.x, q.y, q.z); }
      const at = this.follow(t, 0.5); if (at) this.flankT = 0; if (this.mvx || this.mvz || this.wantPath) return;
    } else this.flank = false;
    const dx = (s.x - p.x) / (d || 1), dz = (s.z - p.z) / (d || 1); let rad = d > far ? 0.8 : d < near ? -0.75 : this.per.aggr > 0.8 ? 0.25 : 0;
    if (w.id === 'rocket' && d < 7) rad = -1;
    this.strafe(t, s);
    let mx = this.mvx + dx * rad, mz = this.mvz + dz * rad;
    if (t > this.probeT) { // 前方有墙或台阶边缘就换方向
      this.probeT = t + 0.14; const l = Math.hypot(mx, mz) || 1, q = 1.15, ux = mx / l, uz = mz / l;
      this.canSide = l < 0.2 || this.step(ux * q, uz * q);
      if (!this.canSide) { this.side = -this.side; this.sideT = t + 0.6 + this.rng() * 0.6; this.canFwd = this.step(dx * Math.sign(rad || 1) * q, dz * Math.sign(rad || 1) * q); if (!this.canFwd && ++this.boxed > 5) { this.boxed = 0; this.lineOk = -99; } } else this.boxed = 0; // 被围住：按路径走出去
    }
    if (!this.canSide) { mx = this.canFwd ? dx * rad : 0; mz = this.canFwd ? dz * rad : 0; }
    this.mvx = mx; this.mvz = mz;
    if (t > this.jumpT) { this.jumpT = t + 2 + this.rng() * 6; if (this.rng() < sk.dodge && d < 24) this.press = true; }
    if (sk.dodge > 0.2 && t > (this.dodgeSee || 0)) { this.dodgeSee = t + 0.12; this.incoming(t); }
  }

  /** 圣诞特供的人类：最近的捣蛋鬼进入一定距离就后撤（带一点横移），撞墙就换方向；返回是否接管了走位 */
  kite(t) {
    const p = this.p, m = this.m, R = 5 + 5 * this.sk.strafe; let g = null, gd = R;
    for (const o of m.players) {
      if (!o.alive || o.team !== 1 || m.x.locked(o)) continue;
      const s = this.seen[o.id], d = Math.hypot(o.x - p.x, o.z - p.z);
      if (d < gd && (t - s.t < 1 || d < 3.5)) { gd = d; g = o; }
    }
    if (!g) return false;
    const d = gd || 1, ax = (p.x - g.x) / d, az = (p.z - g.z) / d;
    if (t > this.sideT) { this.sideT = t + 0.8 + this.rng() * 1.2; if (this.rng() < 0.5) this.side = -this.side; }
    const tries = [[0.55 * this.side, 1], [-0.55 * this.side, 1], [1.4 * this.side, 1], [-1.4 * this.side, 1]];
    for (const [a] of tries) {
      const c = Math.cos(a), sn = Math.sin(a), ux = ax * c - az * sn, uz = ax * sn + az * c;
      if (this.step(ux * 1.3, uz * 1.3)) { this.mvx = ux; this.mvz = uz; if (a !== tries[0][0]) this.side = Math.sign(a); return true; }
    }
    return false;
  }

  /** 附近能直接打到目标的位置 */
  vantage(s) {
    const p = this.p, nav = this.nav, a0 = this.rng() * 6.283; let best = null, bs = 1e9;
    for (let i = 0; i < 12; i++) {
      const a = a0 + i * 2.4, r = 1.6 + i * 0.6, n = nav.nearest(p.x + Math.cos(a) * r, p.y, p.z + Math.sin(a) * r, 1.4, this.m.props); if (n < 0) continue;
      const x = nav.x[n], y = nav.y[n], z = nav.z[n], c = Math.hypot(x - p.x, z - p.z) + (Math.hypot(x - s.x, z - s.z) < 3 ? 5 : 0);
      if (c > 1 && c < bs && this.w.clear(x, y + 1.16, z, s.x, s.y + 1.1, s.z)) { bs = c; best = { x, y, z }; }
    }
    return best;
  }

  step(dx, dz) { const p = this.p, x = p.x + dx, z = p.z + dz, y = this.w.floorAt(x, z, PLAYER.radius * 0.7, p.y + PLAYER.step); return y > p.y - 0.7 && this.nav.walkable(p.x, p.y, p.z, x, y, z); }

  /** 看见朝自己飞来的火箭或蓄力雪球时闪开 */
  incoming(t) {
    const p = this.p, m = this.m;
    for (const q of m.projectiles) {
      if (q.slot === 1 || q.slot === 2 || (q.slot === 0 && q.charge < 0.6) || !m.isEnemy(p, m.players[q.owner]) || !this.seen[q.owner].vis) continue;
      const dx = p.x - q.x, dz = p.z - q.z, v2 = q.vx * q.vx + q.vz * q.vz, k = (dx * q.vx + dz * q.vz) / v2; if (k < 0.12 || k > 0.75) continue;
      const cx = q.x + q.vx * k - p.x, cz = q.z + q.vz * k - p.z; if (Math.hypot(cx, cz) > (q.slot === 3 ? 3 : 1)) continue;
      if (this.rng() > this.sk.dodge * 0.6) { this.dodgeSee = t + 0.6; return; }
      this.dodge = cx * Math.cos(this.yaw) - cz * Math.sin(this.yaw) > 0 ? -2 : 2; this.dodgeT = t + 0.45; if (q.slot === 3 && this.rng() < 0.5) this.press = true; return;
    }
  }

  unstick(t, mx, mz) {
    const p = this.p;
    if (t < this.stuckT) return; this.stuckT = t + 0.5;
    const moved = Math.hypot(p.x - this.sx, p.z - this.sz), want = Math.hypot(mx, mz); this.sx = p.x; this.sz = p.z;
    if (want < 0.5 || this.lastWant < 0.5 || moved > 0.55) { this.stuck = moved > 0.55 ? 0 : this.stuck; this.lastWant = want; return; }
    this.lastWant = want; this.stuck++;
    if (this.stuck === 1) { this.press = true; this.wantPath = this.path !== null; } else {
      const a = Math.atan2(mz, mx) + (this.rng() < 0.5 ? 1 : -1) * (1.2 + this.rng() * 1.2); this.fx = Math.cos(a); this.fz = Math.sin(a); this.freeT = t + 0.45; this.press = this.rng() < 0.6; this.wantPath = this.path !== null; this.side = -this.side;
      if (this.stuck > 4) { this.bad.push({ x: this.goal.x, z: this.goal.z, t: t + 12 }); if (this.bad.length > 6) this.bad.shift(); this.goal.done = true; this.thinkT = 0; this.stuck = 0; }
    }
  }

  // ---------- 瞄准 ----------
  /** 期望视角跳变时不瞬移：差值进入 dy/dp，再以限速收敛 */
  view(dt, yaw, pitch, rate) {
    const lim = this.sk.turn * dt, K = rate * dt;
    let j = wrapAngle(yaw - this.wy); if (Math.abs(j) > lim) this.dy -= j - Math.sign(j) * lim; this.wy = yaw;
    j = pitch - this.wp; if (Math.abs(j) > lim) this.dp -= j - Math.sign(j) * lim; this.wp = pitch;
    this.dy = wrapAngle(this.dy); this.dy -= clamp(this.dy * K, -lim, lim); this.dp -= clamp(this.dp * K, -lim, lim);
    this.yaw = wrapAngle(this.wy + this.dy); this.pitch = clamp(this.wp + this.dp, -1.2, 1.2);
  }

  aim(dt, t, o, s, vis, d, mx, mz, collect) {
    const p = this.p, m = this.m, sk = this.sk, A = this.aimP, ey = p.y + EYE;
    if (t > this.errT) {
      this.errT = t + 0.22 + this.rng() * 0.28;
      const kn = s && s.vis ? t - s.since : 0, lat = s && d > 0.5 ? Math.abs((s.x - p.x) * (s.vz - p.vz * 0.5) - (s.z - p.z) * (s.vx - p.vx * 0.5)) / d : 0;
      const crowd = o ? Math.max(0, this.ai.watch[o.id] - 1) : 0;
      let q = sk.err * this.per.aim * (1 + 0.9 * Math.exp(-kn / sk.settle)) * (1 + 1.6 / Math.max(2, d)) * (1 + lat * 0.06) * (p.grounded ? 1 : 1.5) * (1 + (o && !o.bot ? 0.3 : 0.1) * crowd) * (p.slot === 0 ? 0.85 : 1);
      const r = Math.sqrt(-2 * Math.log(1 - this.rng() * 0.98)), a = this.rng() * 6.283; this.tx = Math.cos(a) * r * q; this.ty = Math.sin(a) * r * q * 0.7;
      this.lead = clamp(sk.lead + (this.rng() - 0.5) * (1.25 - sk.lead), 0, 1.25);
    }
    const k = 1 - Math.exp(-dt * 8); this.ex += (this.tx - this.ex) * k; this.ey += (this.ty - this.ey) * k;
    if (vis) {
      const w = armOf(p.slot), sp = p.slot === 0 ? w.speed + (w.speedMax - w.speed) * Math.max(p.charge, this.wantCharge) : w.speed, tf = Math.hypot(s.x - p.x, s.z - p.z) / sp * this.lead;
      A.x = o.x + s.vx * tf; A.z = o.z + s.vz * tf; A.y = o.y + (this.head ? 1.36 : 0.92);
      if (p.slot === 3 && this.feet) A.y = o.y - 0.1; // 打脚下：略微压低，宁可打近也别从头顶飞过去
    } else if (this.area) { A.x = this.area.x; A.y = this.area.y; A.z = this.area.z; }
    else {
      // 没有目标：看向最后已知位置 / 行进方向 / 四处张望
      let y = this.scan;
      if (s && t - s.t < 3.5 && !collect && (this.goal.type === 'hunt' || t - s.t < 1.5 || d < 12)) y = Math.atan2(p.x - s.x, p.z - s.z);
      else {
        if (t > this.scanT) { this.scanT = t + 0.7 + this.rng() * 1.6; const base = mx || mz ? Math.atan2(-mx, -mz) : s && t - s.t < 8 ? Math.atan2(p.x - s.x, p.z - s.z) : this.yaw; this.scanOff = (this.rng() - 0.5) * (mx || mz ? 1.1 : collect ? 2.2 : 1.6); this.scan = base + this.scanOff; }
        if (mx || mz) this.scan = Math.atan2(-mx, -mz) + (this.scanOff || 0) * 0.6;
        y = this.scan;
      }
      this.view(dt, y, -0.03, 3.4); return 25;
    }
    const dx = A.x - p.x, dz = A.z - p.z, h = Math.hypot(dx, dz) || 0.1;
    this.view(dt, Math.atan2(-dx, -dz) + this.ex, Math.atan2(A.y - ey, h) + this.ey * (p.slot === 3 ? 0.45 : 1), sk.aim);
    return Math.max(1.5, Math.hypot(h, A.y - ey));
  }

  // ---------- 武器 ----------
  weapon(t, vis, d) {
    const p = this.p; if (p.slot > 3 || t < this.slotT || p.upgrading > 0 || p.charging || (p.reloading > 0 && !(vis && d < 16))) return; this.slotT = t + 0.35;
    const ok = (i) => p.mag[i] > 0 || p.snow >= WEAPONS[i].snowPerRound * (i === 3 ? 1 : 3); let want = 0;
    for (let i = p.tier; i > 0; i--) { if (i === 3 && vis && d < 5.2 && (ok(2) || ok(1))) continue; if (ok(i)) { want = i; break; } }
    // 弹匣打空而敌人就在眼前：换一把有弹的
    if (vis && d < 20 && want > 1 && p.mag[want] === 0 && this.sk.think < 0.6) for (let i = want - 1; i > 0; i--) if (p.mag[i] > 3) { want = i; break; }
    if (this.useHand && vis && d < 9 && want < 3) want = 0;
    if (want !== p.slot) { p.cmd.slot = want; this.fireT = Math.max(this.fireT, t + 0.25); this.slotT = t + (want < p.slot ? 2.4 : 1.1); }
  }

  /** 从枪口到目标的弹道是否通畅；火箭筒优先打脚下，脚被矮墙挡住才打身体 */
  clearShot(t, o) {
    if (t > this.lineT) {
      this.lineT = t + 0.11; const M = this.m.muzzle(this.p, this.muz), W = this.w;
      if (this.p.slot === 3) { this.feet = o.y < this.p.y + 1.4 && W.clear(M.x, M.y, M.z, o.x, o.y + 0.2, o.z); this.line = this.feet || W.clear(M.x, M.y, M.z, o.x, o.y + 0.9, o.z); } else this.line = W.clear(M.x, M.y, M.z, o.x, o.y + 1.25, o.z);
      if (this.line) this.lineOk = t;
    }
    return this.line;
  }

  trigger(t, o, s, d) {
    const p = this.p, c = p.cmd, sk = this.sk, w = armOf(p.slot), easyFar = d > w.range * 0.85;
    const off = Math.hypot(wrapAngle(this.dy), this.dp) * d;
    const line = this.clearShot(t, o), ready = off < 0.8 + d * 0.02 && line && t >= this.fireT && !easyFar && t >= o.protectUntil;
    if (p.slot === 0) {
      if (!p.charging) { this.wantCharge = clamp(this.rng.range(sk.charge[0], sk.charge[1]) + (d - 10) * 0.02, 0.05, 1); c.fire = p.cool <= 0 && t >= this.fireT && line && !easyFar; return; }
      const over = p.charge >= 1 && !line; c.fire = !(p.charge >= this.wantCharge && ready) && !(over && this.rng() < 0.02);
      if (!c.fire) { this.fireT = t + w.interval * (sk.pace - 0.75 + this.rng() * 0.5); this.head = this.rng() < sk.head; }
      return;
    }
    if (p.slot === 3) {
      c.fire = ready && d > w.splashRadius * 0.95 && d < 38 && p.mag[3] > 0 && p.cool <= 0;
      if (c.fire) this.fireT = t + w.interval + (sk.pace - 1) * 1.1 + this.rng() * 0.35 * sk.pace;
      return;
    }
    if (p.slot === 1 || p.slot === 5) { c.fire = ready && p.cool <= 0 && p.mag[1] > 0; if (c.fire) { this.fireT = t + w.interval * (sk.pace + this.rng() * 0.5); this.head = this.rng() < sk.head; } return; }
    // 步枪：点射
    if (this.burst > 0) { c.fire = line && off < 1.6 + d * 0.03; if (p.cool <= 0 && c.fire) { this.burst--; if (this.burst <= 0) { this.fireT = t + this.rng.range(sk.rest[0], sk.rest[1]); this.head = this.rng() < sk.head; } } if (!line) this.burst = 0; }
    else { c.fire = false; if (ready) { this.burst = Math.round(this.rng.range(sk.burst[0], sk.burst[1]) * (d < 9 ? 1.6 : 1)); c.fire = true; } }
  }

  /** 敌人刚躲起来：找一个打得到、又能溅到最后已知位置的落点；挡路的是雪墙就直接轰雪墙 */
  scoutArea(t, s) {
    const p = this.p, M = this.m.muzzle(p, this.muz), R = WEAPONS[3].splashRadius;
    for (const [ox, oy] of [[0, 0.9], [0, 0.1], [1.8, 0.1], [-1.8, 0.1]]) {
      const d0 = Math.hypot(s.x - p.x, s.z - p.z) || 1, x = s.x - (s.z - p.z) / d0 * ox, z = s.z + (s.x - p.x) / d0 * ox, y = s.y + oy;
      const dx = x - M.x, dy = y - M.y, dz = z - M.z, l = Math.hypot(dx, dy, dz), h = this.w.raycast(M.x, M.y, M.z, dx / l, dy / l, dz / l, l + 1, { shot: true });
      const hx = h ? h.x : x, hy = h ? h.y : y, hz = h ? h.z : z;
      if (Math.hypot(hx - p.x, hz - p.z) < R * 1.1) continue;
      if ((h && h.collider && h.collider.prop !== undefined) || Math.hypot(hx - s.x, hy - s.y, hz - s.z) < R * 0.5) { this.area = { x: hx, y: hy, z: hz, until: t + 1.6 }; this.areaSeen = s.t; return; }
    }
  }

  /** 火箭筒：炸刚躲到掩体后面的人 */
  areaFire(t) {
    const p = this.p, c = p.cmd, A = this.area; c.fire = false;
    if (p.slot !== 3 || t > A.until || p.mag[3] <= 0) { this.area = null; return; }
    const d = Math.hypot(A.x - p.x, A.z - p.z);
    if (t >= this.fireT && p.cool <= 0 && Math.hypot(this.dy, this.dp) * d < 0.9 && d > WEAPONS[3].splashRadius * 1.05) { c.fire = true; this.area = null; this.fireT = t + WEAPONS[3].interval * this.sk.pace; }
  }
}

const need = (p) => (p.tier < 3 ? WEAPONS[p.tier + 1].cost : SNOW.max * 0.6) - p.snow;
