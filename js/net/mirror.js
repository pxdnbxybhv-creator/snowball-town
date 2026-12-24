// 联机对局在浏览器里的镜像：接口与 Match 相同，渲染、界面、声音照旧读它，不知道是联机。
// 本人（永远是 0 号）立即按操作预测，收到快照后从服务器状态重算；其他人按稍早一点的服务器时间插值。说明见 docs/ONLINE.md
import { TICK, PLAYER, armOf } from '../config.js';
import { clamp, lerp, lerpAngle } from '../core/util.js';
import { Match, segCyl } from '../sim/game.js';
import { SEND_EVERY, STAT, applyOwn, mine, packInput, quant, readSnap, remap, shotRng } from './proto.js';

const MY_ID = 1e6;                         // 本机预测的弹体编号从这里开始，不和服务器的撞
const LOCAL_POP = [true, true, true];      // 徒手、手枪、步枪打在墙上可以先出效果；火箭弹等服务器

export class NetMatch extends Match {
  /** @param {{send:(b:ArrayBuffer)=>void, pid:number}} net pid 为本人在服务器上的编号；roster 已经换成本机顺序 */
  constructor(o, net) {
    super(o); this.net = net; this.clock = net.clock || (() => performance.now()); this.map = (i) => (i === net.pid ? 0 : i === 0 ? net.pid : i); this.events = []; this.rate = 1;
    this.seq = 0; this.pending = []; this.out = []; this.quiet = false; this.err = { x: 0, y: 0, z: 0 };
    this.snaps = []; this.inbox = []; this.off = null; this.late = 0; this.delay = 0.1; this.rt = -1; this.qmin = 9; this.qn = 0; this.lastAt = this.clock();
    this.shots = new Map(); this.links = new Map(); this.shotN = 0; this.fix = this.players.map(() => null); this.piles.forEach((s) => { s.want = s.amount; });
    if (this.grab) { this.grab.drop = () => {}; this.grab.tick = () => {}; }   // 放下、捡起都由服务器决定
    this.scrap = { ...this.players[0].stats };   // 战绩以服务器为准，预测时记到废纸上
    this.stats = { snaps: 0, fixes: 0, maxErr: 0, bytes: 0 };
  }

  emit(type, data) { if (this.quiet) return; super.emit(type, data); }
  _noise() {}

  // ---------- 收 ----------
  onSnap(buf) {
    const s = readSnap(buf); if (!s || s.p.length !== this.players.length) return; const now = this.clock() / 1000; this.lastAt = this.clock(); this.stats.snaps++; this.stats.bytes += buf.byteLength;
    // 服务器时钟：取延迟最小的样本，慢慢放松以适应时钟漂移；late 为最近的抖动
    const o = s.time - now; this.off = this.off === null ? o : Math.max(this.off - 0.0004, o); const L = this.off - o; this.late = Math.max(L, this.late * 0.992);
    if (s.p.length) { const [a, b] = [s.p[0], s.p[this.net.pid]]; s.p[0] = b; s.p[this.net.pid] = a; }
    this.snaps.push(s); if (this.snaps.length > 40) this.snaps.shift();
    this.state = this.state === 'over' ? 'over' : s.state === 'over' ? this.state : s.state; this.overtime = s.overtime; this.timeLeft = s.timeLeft; this.countdown = s.countdown; this.teamScore = s.score; this.leader = this.teams || s.leader < 0 ? s.leader : this.map(s.leader);
    s.piles.forEach((k, i) => { if (this.piles[i]) this.piles[i].amount = k * this.piles[i].max; }); if (s.own) this._reconcile(s.own);
  }
  onMsg(d) {
    if (d.t === 'ev') for (const e of d.e) { const f = remap(e, this.map, this.mode === 'ffa'); f.at = f.t; this.inbox.push(f); }
    else if (d.t === 'emote') this.inbox.push({ type: 'emote', p: this.map(d.p), mood: d.mood, at: 0 });
    else if (d.t === 'st') this._slow(d);
  }
  _slow(d) {
    if (d.s) d.s.forEach((v, i) => { const p = this.players[this.map(i)]; if (!p) return; STAT.forEach((k, j) => { p.stats[k] = v[j]; }); p.streak = v[STAT.length]; });
    if (d.k) this.pickups = d.k.map(([id, kind, x, y, z, a, amount]) => ({ id, kind, x, y, z, active: !!a, amount, at: 0, spot: id < 10000 }));
    if (d.g && this.grab) this.grab.parcels = d.g.map(([id, x, y, z, by]) => ({ id, x, y, z, by: by < 0 ? -1 : this.map(by), home: false, at: 0, freeAt: 0, lock: -1 }));
  }

  /** 从服务器确认的状态出发，把还没确认的操作重算一遍；和刚才预测的位置之差慢慢抹平 */
  _reconcile(w) {
    const me = this.players[0], T = this.time, live = me.cmd, was = me.alive && this.stats.snaps > 1, ox = me.x, oy = me.y, oz = me.z, step = me.stepAcc; while (this.pending.length && this.pending[0].seq <= w.ack) this.pending.shift();
    this.time = T - this.pending.length * TICK; applyOwn(me, w, this.time); if (this.grab) me.parcel = this._parcel(me.parcel); me.px = me.x; me.py = me.y; me.pz = me.z;
    if (me.alive) { this.quiet = true; for (const c of this.pending) { me.cmd = c; this.time += TICK; this._own(me, TICK); } this.quiet = false; } this.time = T; me.cmd = live; me.stepAcc = step;
    const E = this.err; if (!was || !me.alive) { E.x = E.y = E.z = 0; } else { E.x += ox - me.x; E.y += oy - me.y; E.z += oz - me.z; const l = Math.hypot(E.x, E.y, E.z); this.stats.maxErr = Math.max(this.stats.maxErr, l); if (l > 0.02) this.stats.fixes++; if (l > 0.35) this.stats.jumps = (this.stats.jumps || 0) + 1; if (l > 2.5) E.x = E.y = E.z = 0; }
    // 服务器那边积压的操作太少就走快一点，太多就慢一点
    this.qmin = Math.min(this.qmin, w.queue); if (++this.qn >= 15) { this.rate = this.qmin < 1 ? 1.04 : this.qmin > 5 ? 0.94 : this.qmin > 2 ? 0.98 : 1; this.qn = 0; this.qmin = 99; }
  }
  _parcel(v) { return v < 0 ? -1 : this.grab?.parcels.find((q) => q.id % 255 === v)?.id ?? v; }

  // ---------- 本机预测：主循环照常每个模拟步调用 ----------
  step(dt = TICK) {
    const me = this.players[0], c = me.cmd; this.time += dt; if (this.state === 'playing') this.timeLeft -= dt; else if (this.state === 'countdown') this.countdown -= dt;
    if (!me.alive || this.state === 'over') { c.mx = c.mz = 0; c.fire = c.jump = c.collect = c.reload = c.upgrade = c.aim = false; c.slot = -1; }
    quant(c); const r = { ...c, seq: ++this.seq }; this.pending.push(r); if (this.pending.length > 150) this.pending.shift(); this.out.push(r);
    if (me.alive) { me.cmd = r; this._own(me, dt); me.cmd = c; } else { me.px = me.x; me.py = me.y; me.pz = me.z; }
    this._fly(dt); if (this.out.length >= SEND_EVERY) { this.net.send(packInput(this.out, this.rt >= 0 ? this.rt : 0, this.net.id)); this.out = []; }
  }
  /** 本人走一步：完整的单机规则，再加上被别人挤开 */
  _own(me, dt) {
    const st = me.stats; me.stats = this.scrap; me.px = me.x; me.py = me.y; me.pz = me.z; this._player(me, dt); me.stats = st; const r = PLAYER.radius * 2;
    for (const o of this.players) { if (o === me || !o.alive || Math.abs(o.y - me.y) > PLAYER.height) continue; const dx = me.x - o.x, dz = me.z - o.z, d = Math.hypot(dx, dz); if (d < r && d > 1e-3) { const q = (r - d) * 0.25 / d; me.x += dx * q; me.z += dz * q; } }
  }
  _fire(p, w, charge) {
    const list = this.projectiles, rng = this.rng; this.rng = shotRng(this.net.pid, p.cmd.seq); if (this.quiet) this.projectiles = []; super._fire(p, w, charge); this.rng = rng;
    if (this.quiet) { this.projectiles = list; return; }
    const q = list[list.length - 1]; q.id = MY_ID + this.shotN++; q.mine = true; q.seq = p.cmd.seq; this.shots.set(q.seq, q); if (this.shots.size > 60) this.shots.delete(this.shots.keys().next().value);
  }
  /** 本机预测的弹体：自己飞；轻弹打在墙上先出效果，其余停在原地等服务器的结果 */
  _fly(dt) {
    const L = this.projectiles;
    for (let i = L.length - 1; i >= 0; i--) {
      const q = L[i]; if (!q.mine) continue; q.px = q.x; q.py = q.y; q.pz = q.z; if (q.rest) { if (this.time > q.until) L.splice(i, 1); continue; }
      const dx = q.vx * dt, dy = q.vy * dt - 0.5 * q.g * dt * dt, dz = q.vz * dt, l = Math.hypot(dx, dy, dz) || 1e-6, ux = dx / l, uy = dy / l, uz = dz / l; q.vy -= q.g * dt; const h = this.world.raycast(q.x, q.y, q.z, ux, uy, uz, l, { shot: true }); let t = h ? h.t / l : 1, body = false;
      for (const v of this.players) if (v.alive && this.isEnemy(this.players[0], v)) { const k = segCyl(q.x, q.y, q.z, dx, dy, dz, v.x, v.y, v.z, PLAYER.radius + q.r + 0.04, PLAYER.height + q.r); if (k >= 0 && k < t) { t = k; body = true; } }
      q.x += dx * t; q.y += dy * t; q.z += dz * t; if (!body && !h) { if (this.time - q.born > 5) L.splice(i, 1); continue; }
      const c = h?.collider;
      if (!body && LOCAL_POP[q.slot] && c?.prop === undefined) { q.done = true; L.splice(i, 1); this.emit('impact', { id: q.id, owner: 0, slot: q.slot, x: q.x, y: q.y, z: q.z, nx: h.nx, ny: h.ny, nz: h.nz, dx: ux, dy: uy, dz: uz, mat: c ? c.mat || 'wood' : this.world.surfaceAt(q.x, q.z), target: -1, charge: q.charge }); }
      else { q.rest = true; q.until = this.time + 0.4; if (body && q.slot !== 3) L.splice(i, 1); }
    }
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
      p.parcel = this.grab ? this._parcel(u.parcel) : -1; p.protectUntil = u.guard ? T + 0.2 : 0; p.speedUntil = u.fast ? T + 0.2 : 0; if (!p.alive && u.wait > 0) p.respawnAt = T + u.wait; p.px = p.x; p.py = p.y; p.pz = p.z;
      if (p.alive && p.grounded) { p.stepAcc += Math.min(1, Math.hypot(p.x - x0, p.z - z0)); if (p.stepAcc > 1.55) { p.stepAcc = 0; super.emit('step', { p: i, surface: this.world.surfaceAt(p.x, p.z) }); } }
    }
    const me = this.players[0]; me.snowed = a.p[0].snowed;
    if (this.grab) for (const q of this.grab.parcels) if (q.by >= 0) { const p = this.players[q.by]; q.x = p.x; q.y = p.y; q.z = p.z; }
    // 别人的弹体：起点和初速度已知，直接算此刻在哪
    for (let i = this.projectiles.length - 1; i >= 0; i--) { const q = this.projectiles[i]; if (q.mine) continue; const t = rt - q.t0; if (t > 5) { this.projectiles.splice(i, 1); continue; } this._at(q, t); q.born = T - t - (1 - alpha) * TICK; }
  }
  _at(q, t) { t = Math.max(0, t); q.x = q.px = q.x0 + q.vx * t; q.z = q.pz = q.z0 + q.vz * t; q.y = q.py = q.y0 + q.vy0 * t - 0.5 * q.g * t * t; q.vy = q.vy0 - q.g * t; }

  /** 处理到时间的事件：和本人有关的立刻处理，其余等画面走到那一刻 */
  _events() {
    if (!this.inbox.length) return; const keep = [], P = this.players;
    for (const e of this.inbox) {
      if (e.at > this.rt && !mine(e)) { keep.push(e); continue; } e.t = this.time;
      switch (e.type) {
        case 'shoot': case 'throw': {
          const w = armOf(e.slot), own = e.p === 0 && this.shots.get(e.q); if (own) { this.shots.delete(e.q); this.links.set(e.id, own); if (this.links.size > 60) this.links.delete(this.links.keys().next().value); continue; }
          this.projectiles.push({ id: e.id, owner: e.p, slot: e.slot, x: e.x, y: e.y, z: e.z, px: e.x, py: e.y, pz: e.z, x0: e.x, y0: e.y, z0: e.z, vx: e.vx, vy: e.vy, vz: e.vz, vy0: e.vy, g: w.gravity, r: w.radius * (1 + e.charge * 0.5), born: this.time, t0: e.at, dmg: 0, charge: e.charge }); break;
        }
        case 'impact': {
          const own = e.owner === 0 && this.links.get(e.id); if (own) { this.links.delete(e.id); const i = this.projectiles.indexOf(own); if (i >= 0) this.projectiles.splice(i, 1); if (own.done && e.target < 0) continue; e.id = own.id; } else { const i = this.projectiles.findIndex((q) => q.id === e.id); if (i >= 0) this.projectiles.splice(i, 1); } break;
        }
        case 'spawn': { const p = P[e.p]; p.alive = true; p.x = p.px = p.rx = e.x; p.y = p.py = p.ry = e.y; p.z = p.pz = p.rz = e.z; p.yaw = p.ryaw = e.yaw; p.stepAcc = 0; this.fix[e.p] = { t: e.at, alive: true, x: e.x, y: e.y, z: e.z }; if (e.p === 0) { p.killer = -1; const c = p.cmd; c.yaw = e.yaw; c.pitch = 0; c.mx = c.mz = 0; c.fire = c.jump = c.collect = c.reload = c.upgrade = false; c.slot = -1; } break; }
        case 'ko': { const v = P[e.victim]; v.alive = false; v.hp = 0; v.killer = e.attacker; v.respawnAt = this.time + e.wait; this.fix[e.victim] = { t: e.at, alive: false }; break; }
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
