// 联机对局在浏览器里的镜像：接口与 Match 相同，渲染、界面、声音照旧读它，不知道是联机。
// 本人（永远是 0 号）立即按操作预测，收到快照后从服务器状态重算；其他人按稍早一点的服务器时间插值。说明见 docs/ONLINE.md
import { TICK, PLAYER, armOf } from '../config.js';
import { clamp, lerp, lerpAngle } from '../core/util.js';
import { Match, segCyl } from '../sim/game.js';
import { SEND_EVERY, STAT, applyOwn, mine, packInput, quant, readSnap, remap, shotRng } from './proto.js';
import { FUSE, NetXmas, isNade } from './xmas.js';
import { NetSiege } from './siege.js';

const MY_ID = 1e6;                         // 本机预测的弹体编号从这里开始，不和服务器的撞
const LOCAL_POP = [true, true, true];      // 徒手、手枪、步枪打在墙上可以先出效果；火箭弹等服务器

export class NetMatch extends Match {
  /** @param {{send:(b:ArrayBuffer)=>void, tell?:(d:object)=>void, pid:number}} net pid 为本人在服务器上的编号；roster 已经换成本机顺序；time 为服务器上已经打了多久 */
  constructor(o, net) {
    super(o); this.net = net; this.clock = net.clock || (() => performance.now()); this.map = (i) => (i === net.pid ? 0 : i === 0 ? net.pid : i); this.events = []; this.rate = 1; this.time = net.time || 0;
    this.seq = 0; this.pending = []; this.out = []; this.quiet = false; this.err = { x: 0, y: 0, z: 0 };
    this.snaps = []; this.inbox = []; this.off = null; this.late = 0; this.delay = 0.1; this.rt = -1; this.qmin = 9; this.qn = 0; this.lastAt = this.clock();
    this.shots = new Map(); this.links = new Map(); this.shotN = 0; this.fix = this.players.map(() => null); this.piles.forEach((s) => { s.want = s.amount; });
    if (this.grab) { this.grab.drop = () => {}; this.grab.tick = () => {}; }   // 放下、捡起都由服务器决定
    this.scrap = { ...this.players[0].stats };   // 战绩以服务器为准，预测时记到废纸上
    this.stats = { snaps: 0, fixes: 0, maxErr: 0, bytes: 0 };
  }

  emit(type, data) { if (this.quiet) return; super.emit(type, data); }
  _noise() {}
  _xmas() { return new NetXmas(this); }
  _siege() { return new NetSiege(this); }

  // ---------- 收 ----------
  onSnap(buf) {
    const s = readSnap(buf); if (!s || s.p.length !== this.players.length) return; const now = this.clock() / 1000; this.lastAt = this.clock(); this.stats.snaps++; this.stats.bytes += buf.byteLength;
    // 服务器时钟：取延迟最小的样本，慢慢放松以适应时钟漂移；late 为最近的抖动
    const o = s.time - now; this.off = this.off === null ? o : Math.max(this.off - 0.0004, o); const L = this.off - o; this.late = Math.max(L, this.late * 0.992);
    if (s.p.length) { const [a, b] = [s.p[0], s.p[this.net.pid]]; s.p[0] = b; s.p[this.net.pid] = a; }
    if (s.sg && this.siege) this.siege.snap(s.sg); this._crowd(s); this.snaps.push(s); if (this.snaps.length > 40) this.snaps.shift();
    this.state = this.state === 'over' ? 'over' : s.state === 'over' ? this.state : s.state; this.overtime = s.overtime; this.timeLeft = s.timeLeft; this.countdown = s.countdown; this.teamScore = s.score; this.leader = this.teams || s.leader < 0 ? s.leader : this.map(s.leader);
    s.piles.forEach((k, i) => { if (this.piles[i]) this.piles[i].amount = k * this.piles[i].max; }); if (s.own) this._reconcile(s.own, s.p[0]);
  }
  onMsg(d) {
    if (d.t === 'ev') for (const e of d.e) { const f = remap(e, this.map, this.mode === 'ffa'); f.at = f.t; this.inbox.push(f); }
    else if (d.t === 'emote') this.inbox.push({ type: 'emote', p: this.map(d.p), mood: d.mood, at: 0 });
    else if (d.t === 'st') this._slow(d); else if (d.t === 'own') this.x?.own(d);
  }
  _slow(d) {
    if (d.s) d.s.forEach((v, i) => { const p = this.players[this.map(i)]; if (!p) return; STAT.forEach((k, j) => { p.stats[k] = v[j]; }); p.streak = v[STAT.length]; });
    if (d.k) this.pickups = d.k.map(([id, kind, x, y, z, a, amount]) => ({ id, kind, x, y, z, active: !!a, amount, at: 0, spot: id < 10000 }));
    if (d.g && this.grab) this.grab.parcels = d.g.map(([id, x, y, z, by]) => ({ id, x, y, z, by: by < 0 ? -1 : this.map(by), home: false, at: 0, freeAt: 0, lock: -1 })); if (d.x && this.x) this.x.slow(d.x); if (d.sg && this.siege) this.siege.slow(d.sg, d.now);
  }

  /** 从服务器确认的状态出发，把还没确认的操作重算一遍；和刚才预测的位置之差慢慢抹平 */
  _reconcile(w, u) {
    const me = this.players[0], T = this.time, live = me.cmd, was = me.alive && this.stats.snaps > 1, ox = me.x, oy = me.y, oz = me.z, step = me.stepAcc; while (this.pending.length && this.pending[0].seq <= w.ack) this.pending.shift();
    this.time = T - this.pending.length * TICK; applyOwn(me, w, this.time); if (this.siege) this.siege.align(me); if (w.xs) this.x.restore(me, w.xs, u.xs, this.time); if (this.grab) me.parcel = this._parcel(me.parcel); me.px = me.x; me.py = me.y; me.pz = me.z;
    if (me.alive) { this.quiet = true; let k = 0; for (const c of this.pending) { me.cmd = c; this.time += TICK; this._own(me, TICK, ++k * TICK); } this.quiet = false; } this.time = T; me.cmd = live; me.stepAcc = step;
    const E = this.err; if (!was || !me.alive) { E.x = E.y = E.z = 0; } else { E.x += ox - me.x; E.y += oy - me.y; E.z += oz - me.z; const l = Math.hypot(E.x, E.y, E.z); this.stats.maxErr = Math.max(this.stats.maxErr, l); if (l > 0.02) this.stats.fixes++; if (l > 0.35) this.stats.jumps = (this.stats.jumps || 0) + 1; if (l > 2.5) E.x = E.y = E.z = 0; }
    // 服务器那边积压的操作太少就走快一点，太多就慢一点
    this.qmin = Math.min(this.qmin, w.queue); if (++this.qn >= 15) { this.rate = this.qmin < 1 ? 1.04 : this.qmin > 5 ? 0.94 : this.qmin > 2 ? 0.98 : 1; this.qn = 0; this.qmin = 99; }
  }
  /** 推挤要按操作在服务器上生效那一刻的位置算：记下最新快照里每个人的位置和速度，用时往前推 */
  _crowd(s) {
    const o = this.snaps[this.snaps.length - 1], dt = o ? s.time - o.time : 0;
    this.near = s.p.map((q, i) => { const w = o?.p[i], on = dt > 0 && w.alive && q.alive && Math.hypot(q.x - w.x, q.z - w.z) < 2; return { alive: q.alive, x: q.x, y: q.y, z: q.z, vx: on ? (q.x - w.x) / dt : 0, vz: on ? (q.z - w.z) / dt : 0 }; });
  }
  _parcel(v) { return v < 0 ? -1 : this.grab?.parcels.find((q) => q.id % 255 === v)?.id ?? v; }

  // ---------- 本机预测：主循环照常每个模拟步调用 ----------
  step(dt = TICK) {
    const me = this.players[0], c = me.cmd; this.time += dt; if (this.state === 'playing') this.timeLeft -= dt; else if (this.state === 'countdown') this.countdown -= dt;
    if (!me.alive || this.state === 'over') { c.mx = c.mz = 0; c.fire = c.jump = c.collect = c.reload = c.upgrade = c.aim = false; c.slot = -1; }
    quant(c); const r = { ...c, seq: ++this.seq }; this.pending.push(r); if (this.pending.length > 150) this.pending.shift(); this.out.push(r);
    if (me.alive) { me.cmd = r; this._own(me, dt, this.pending.length * TICK); me.cmd = c; } else { me.px = me.x; me.py = me.y; me.pz = me.z; }
    this._fly(dt); if (this.out.length >= SEND_EVERY) { this.net.send(packInput(this.out, this.rt >= 0 ? this.rt : 0, this.net.id)); this.out = []; }
  }
  /** 本人走一步：完整的单机规则，再加上被别人挤开 */
  _own(me, dt, lead) {
    const st = me.stats; me.stats = this.scrap; me.px = me.x; me.py = me.y; me.pz = me.z; this._player(me, dt); me.stats = st; if (this.x) this.x.landPounce(me); const r = PLAYER.radius * 2;
    const t = Math.min(0.3, lead), N = this.near; if (N && !this.siege) for (let i = 1; i < N.length; i++) { const o = N[i]; if (!o.alive || Math.abs(o.y - me.y) > PLAYER.height) continue; const dx = me.x - o.x - o.vx * t, dz = me.z - o.z - o.vz * t, d = Math.hypot(dx, dz); if (d < r && d > 1e-3) { const q = (r - d) * 0.25 / d; me.x += dx * q; me.z += dz * q; } }
  }
  _fire(p, w, charge) {
    const list = this.projectiles, rng = this.rng, made = this.projectiles = []; this.rng = shotRng(this.net.pid, p.cmd.seq); super._fire(p, w, charge); this.rng = rng; this.projectiles = list; if (this.quiet) return;
    for (const q of made) { q.id = MY_ID + this.shotN++; q.mine = true; list.push(q); } this.shots.set(p.cmd.seq, made); if (this.shots.size > 60) this.shots.delete(this.shots.keys().next().value);
  }
  /** 本机预测的弹体：自己飞；轻弹打在墙上先出效果，其余停在原地等服务器的结果 */
  _fly(dt) {
    const L = this.projectiles;
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i]; if (!q.mine) continue; q.px = q.x; q.py = q.y; q.pz = q.z; if (q.rest) { if (this.time > q.until) L.splice(i, 1); continue; } if (isNade(q)) { this._toss(q, i, dt); continue; }
      const dx = q.vx * dt, dy = q.vy * dt - 0.5 * q.g * dt * dt, dz = q.vz * dt, l = Math.hypot(dx, dy, dz) || 1e-6, ux = dx / l, uy = dy / l, uz = dz / l; q.vy -= q.g * dt; const h = this.world.raycast(q.x, q.y, q.z, ux, uy, uz, l, { shot: true }); let t = h ? h.t / l : 1, body = false;
      if (!armOf(q.slot).pierce) for (const v of this.players) if (v.alive && this.isEnemy(this.players[0], v)) { const k = segCyl(q.x, q.y, q.z, dx, dy, dz, v.x, v.y, v.z, PLAYER.radius + q.r + 0.04, PLAYER.height + q.r); if (k >= 0 && k < t) { t = k; body = true; } }
      if (this.siege) { const k = this.siege.mobs.sweep(q.x, q.y, q.z, dx, dy, dz, q.r + 0.04, 0); if (k && k.t < t) { t = k.t; body = true; } }
      q.x += dx * t; q.y += dy * t; q.z += dz * t; if (!body && !h) { if (this.time - q.born > 5) L.splice(i, 1); continue; }
      const c = h?.collider;
      if (!body && LOCAL_POP[q.slot] && c?.prop === undefined) { q.done = true; L.splice(i, 1); this.emit('impact', { id: q.id, owner: 0, slot: q.slot, x: q.x, y: q.y, z: q.z, nx: h.nx, ny: h.ny, nz: h.nz, dx: ux, dy: uy, dz: uz, mat: c ? c.mat || 'wood' : this.world.surfaceAt(q.x, q.z), target: -1, charge: q.charge }); }
      else { q.rest = true; q.until = this.time + 0.4; if (body && q.slot !== 3) L.splice(i, 1); }
    }
  }

  /** 榴弹：弹跳照规则算，爆不爆等服务器；q.rest 对榴弹表示停住了 */
  _toss(q, i, dt) {
    const w = armOf(q.slot), age = this.time - q.born; if (age > FUSE + 0.6) { this.projectiles.splice(i, 1); return; } if (age > FUSE) return;
    if (!q.rest && !q.bump) for (const v of this.players) if (v.alive && this.isEnemy(this.players[0], v) && segCyl(q.x, q.y, q.z, q.vx * dt, q.vy * dt, q.vz * dt, v.x, v.y, v.z, PLAYER.radius + q.r, PLAYER.height + q.r) >= 0) { q.bump = true; q.vx *= -0.12; q.vz *= -0.12; q.vy = Math.min(q.vy, 0); this.emit('bounce', { id: q.id, x: q.x, y: q.y, z: q.z, v: 5, mat: 'player' }); break; }
    if (!q.rest && !q.bump && this.siege?.mobs.sweep(q.x, q.y, q.z, q.vx * dt, q.vy * dt, q.vz * dt, q.r, 0)) { q.bump = true; q.vx *= -0.12; q.vz *= -0.12; q.vy = Math.min(q.vy, 0); this.emit('bounce', { id: q.id, x: q.x, y: q.y, z: q.z, v: 5, mat: 'player' }); }
    const hit = this._roll(q, w, dt); if (hit > 2) this.emit('bounce', { id: q.id, x: q.x, y: q.y, z: q.z, v: hit, mat: 'snow' });
  }
  /** 别人的弹体：从事件给出的起点和速度开始 */
  ghost(e, id, slot, vx, vy, vz, charge = 0) {
    const w = armOf(slot), q = { id, owner: e.p ?? e.owner, slot, x: e.x, y: e.y, z: e.z, px: e.x, py: e.y, pz: e.z, x0: e.x, y0: e.y, z0: e.z, vx, vy, vz, vy0: vy, g: w.gravity, r: w.radius * (1 + charge * 0.5), born: this.time, t0: e.at, dmg: 0, charge };
    if (isNade(q)) q.sim = { x: e.x, y: e.y, z: e.z, vx, vy, vz, g: w.gravity, r: q.r, rest: false, t: 0 }; this.projectiles.push(q);
  }

  // ---------- 每帧：在模拟步之后、取事件之前 ----------
  frame(dt, alpha) {
    const now = this.clock() / 1000; if (this.off === null) return; const want = clamp(0.045 + this.late, 0.055, 0.28); this.delay += (want - this.delay) * (1 - Math.exp(-(want > this.delay ? 6 : 0.6) * dt));
    this.rt = Math.max(this.rt, now + this.off - this.delay); const k = Math.exp(-11 * dt), E = this.err; E.x *= k; E.y *= k; E.z *= k; this._events(); this._others(dt, alpha);
  }
  _others(dt, alpha) {
    const S = this.snaps, rt = this.rt; while (S.length > 2 && S[1].time <= rt) S.shift(); if (!S.length) return; const a = S[0], b = S[1] || a, k = b === a ? 0 : clamp((rt - a.time) / (b.time - a.time), 0, 1), T = this.time;
    for (let i = 1; i < this.players.length; i++) {
      const p = this.players[i], u = a.p[i]; let v = b.p[i], q = k; const F = this.fix[i], x0 = p.x, z0 = p.z; if (u.alive !== v.alive || Math.hypot(u.x - v.x, u.z - v.z) > 4) { v = u; q = 0; }   // 倒下、重生是瞬间的，不插值
      p.alive = u.alive; p.x = lerp(u.x, v.x, q); p.y = lerp(u.y, v.y, q); p.z = lerp(u.z, v.z, q); p.hp = u.hp;
      if (F) { if (a.time < F.t) { p.alive = F.alive; if (F.alive) { p.x = F.x; p.y = F.y; p.z = F.z; } } else this.fix[i] = null; }   // 事件比快照先到：以事件为准
      p.yaw = lerpAngle(u.yaw, v.yaw, q); p.pitch = lerp(u.pitch, v.pitch, q); const span = b.time - a.time; if (span > 0 && v !== u) { p.vx = (v.x - u.x) / span; p.vz = (v.z - u.z) / span; } else if (!p.alive) p.vx = p.vz = 0; p.vy = u.vy;
      for (const f of ['grounded', 'charging', 'collecting', 'nearFire', 'slot', 'tier', 'shield', 'snow', 'charge', 'upgrading', 'reloading', 'snowed', 'collectPile']) p[f] = u[f];
      p.parcel = this.grab ? this._parcel(u.parcel) : -1; p.protectUntil = u.guard ? T + 0.2 : 0; p.speedUntil = u.fast ? T + 0.2 : 0; if (!p.alive && u.wait > 0) p.respawnAt = T + u.wait; p.px = p.x; p.py = p.y; p.pz = p.z; if (u.xs) { this.x.see(p, u.xs); this.x.spin(p, u.xs, rt - a.time); }
      if (p.alive && p.grounded) { p.stepAcc += Math.min(1, Math.hypot(p.x - x0, p.z - z0)); if (p.stepAcc > 1.55) { p.stepAcc = 0; super.emit('step', { p: i, surface: this.world.surfaceAt(p.x, p.z) }); } }
    }
    if (a.sg && b.sg) this.siege.show(a.sg, b.sg, k, b.time - a.time); const me = this.players[0]; me.snowed = a.p[0].snowed; if (a.p[0].xs) this.x.spin(me, a.p[0].xs, rt - a.time);
    if (this.grab) for (const q of this.grab.parcels) if (q.by >= 0) { const p = this.players[q.by]; q.x = p.x; q.y = p.y; q.z = p.z; }
    // 别人的弹体：起点和初速度已知，直接算此刻在哪
    for (let i = this.projectiles.length - 1; i >= 0; i--) { const q = this.projectiles[i]; if (q.mine) continue; const t = rt - q.t0; if (t > (q.sim ? FUSE + 0.6 : 5)) { this.projectiles.splice(i, 1); continue; } if (q.sim) this._bowl(q, Math.min(t, FUSE)); else this._at(q, t); q.born = T - t - (1 - alpha) * TICK; }
  }
  _at(q, t) { t = Math.max(0, t); q.x = q.px = q.x0 + q.vx * t; q.z = q.pz = q.z0 + q.vz * t; q.y = q.py = q.y0 + q.vy0 * t - 0.5 * q.g * t * t; q.vy = q.vy0 - q.g * t; }

  /** 别人的榴弹：按模拟步算到 t，再补上不足一步的零头 */
  _bowl(q, t) { const s = q.sim, w = armOf(q.slot); while (s.t + TICK <= t) { this._roll(s, w, TICK); s.t += TICK; } const k = s.rest ? 0 : Math.max(0, t - s.t); q.rest = s.rest; q.vx = s.vx; q.vy = s.vy; q.vz = s.vz; q.g = s.g; q.x = q.px = s.x + s.vx * k; q.y = q.py = s.y + s.vy * k; q.z = q.pz = s.z + s.vz * k; }

  /** 处理到时间的事件：和本人有关的立刻处理，其余等画面走到那一刻 */
  _events() {
    if (!this.inbox.length) return; const keep = [], P = this.players;
    for (const e of this.inbox) {
      if (e.at > this.rt && !mine(e)) { keep.push(e); continue; } e.t = this.time; if (this.x && !this.x.event(e)) continue; if (this.siege) this.siege.event(e);
      switch (e.type) {
        case 'shoot': case 'throw': {
          const all = [[e.id, e.vx, e.vy, e.vz], ...(e.more || [])], own = e.p === 0 && this.shots.get(e.q);
          if (own) { this.shots.delete(e.q); all.forEach(([id], i) => { if (own[i]) this.links.set(id, own[i]); }); while (this.links.size > 160) this.links.delete(this.links.keys().next().value); continue; }
          for (const [id, vx, vy, vz] of all) this.ghost(e, id, e.slot, vx, vy, vz, e.charge); break;
        }
        case 'impact': {
          const own = e.owner === 0 && this.links.get(e.id); if (e.target >= 0 && armOf(e.slot)?.pierce) { if (own) e.id = own.id; break; }   // 穿透：弹体接着飞
          if (own) { this.links.delete(e.id); const i = this.projectiles.indexOf(own); if (i >= 0) this.projectiles.splice(i, 1); if (own.done && e.target < 0 && !(e.mob >= 0)) continue; e.id = own.id; } else { const i = this.projectiles.findIndex((q) => q.id === e.id); if (i >= 0) this.projectiles.splice(i, 1); } break;
        }
        case 'explode': if (e.n >= 0) { const q = this.links.get(e.n), i = this.projectiles.findIndex((k) => (q ? k === q : k.id === e.n)); if (i >= 0) this.projectiles.splice(i, 1); this.links.delete(e.n); } break;
        case 'bounce': {   // 本人的榴弹自己演过了；只有撞到人这件事以服务器为准
          const own = this.links.get(e.id), q = own || this.projectiles.find((k) => k.id === e.id), s = own || q?.sim; if (s && e.mat === 'player' && !s.bump) { s.x = e.x; s.y = e.y; s.z = e.z; s.vx = e.vx; s.vy = e.vy; s.vz = e.vz; s.bump = true; if (q.sim) s.t = Math.max(0, e.at - q.t0); } if (own) continue; break;
        }
        case 'spawn': { const p = P[e.p]; p.alive = true; p.x = p.px = p.rx = e.x; p.y = p.py = p.ry = e.y; p.z = p.pz = p.rz = e.z; p.yaw = p.ryaw = e.yaw; p.stepAcc = 0; this.fix[e.p] = { t: e.at, alive: true, x: e.x, y: e.y, z: e.z }; if (e.p === 0) { p.killer = -1; const c = p.cmd; c.yaw = e.yaw; c.pitch = 0; c.mx = c.mz = 0; c.fire = c.jump = c.collect = c.reload = c.upgrade = false; c.slot = -1; } break; }
        case 'ko': { const v = P[e.victim]; if (this.x && v.team === 0) break; v.alive = false; v.hp = 0; v.killer = e.attacker; v.respawnAt = this.time + e.wait; this.fix[e.victim] = { t: e.at, alive: false }; break; }
        case 'hit': P[e.victim].hurtAt = this.time; break;
        case 'propHit': { const q = this.props[e.id]; if (q) q.hp = e.hp * q.max; break; }
        case 'propBreak': this.setProp(e.id, 0); break;
        case 'propRestore': this.setProp(e.id, 1); break;
        case 'end': this.state = 'over'; this.winner = e.winner; break;
        default:
      }
      this.events.push(e);
    }
    this.inbox = keep;
  }
  /** 开局时按服务器的位置和朝向站好；at 按服务器编号排列 */
  place(at) { at.forEach(([x, y, z, yaw], i) => { const p = this.players[this.map(i)]; p.x = p.px = p.rx = x; p.y = p.py = p.ry = y; p.z = p.pz = p.rz = z; p.yaw = p.ryaw = p.cmd.yaw = yaw; }); }
  setProp(id, k) { const q = this.props[id]; if (!q) return; if (k <= 0) { if (!q.broken) { q.broken = true; this.world.remove(q.collider); } q.hp = 0; } else { if (q.broken) { q.broken = false; this.world.add(q.collider); } q.hp = q.max * k; } }
}
