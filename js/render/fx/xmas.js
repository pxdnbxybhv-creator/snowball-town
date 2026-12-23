// 圣诞特供的特效：镰刀、飞扑、感染、冰霜、烟花、天使、炮台、最后一战。
// 混入 Fx.prototype，复用同一批粒子、光柱与贴花，不增加绘制调用。事件与字段见 docs/XMAS.md。
import { clamp, TAU } from '../../core/util.js';
import { BRANCHES, PERK } from '../../data/perks.js';
import { ULT } from '../../data/ults.js';
import { F } from './common.js';

const rnd = Math.random, R = (a, b) => a + (b - a) * rnd(), S = (a) => (rnd() * 2 - 1) * a;
const GOLD = [2.6, 1.45, 0.42], ICE = [0.62, 1.05, 1.7], ORANGE = [2.6, 0.95, 0.18], PURPLE = [1.0, 0.32, 1.9], PINK = [2.4, 0.6, 1.0], WHITE = [0.95, 0.98, 1];
const SMOKE = [0.34, 0.16, 0.46], PARTY = [[2.6, 0.5, 0.4], [0.5, 2.2, 0.7], [0.5, 1.1, 2.6], GOLD, [2.2, 0.6, 2.2]];
const rgb = (hex, k = 2) => { const n = parseInt(hex.slice(1), 16), f = (v) => Math.pow(v / 255, 2.2) * k; return [f(n >> 16), f((n >> 8) & 255), f(n & 255)]; };
const BR = BRANCHES.map((b) => rgb(b.color, 2.4)), UC = Object.fromEntries(Object.values(ULT).map((u) => [u.id, rgb(u.color, 2.4)])), FOG = [0.42, 0.72, 0.6];
const yOf = (p) => p.ry ?? p.y;

export const xmasFx = {
  /** 雪弹颜色：跟着投入最多的分支走，一眼看出流派；没有能力时自己冰蓝、别人偏白 */
  _xcolor(p, m, view) {
    if (m.x.final?.p === p.id) return GOLD; const v = p.xs.blv; let b = -1, n = 0; for (let i = 0; i < v.length; i++) if (v[i] > n) { n = v[i]; b = i; }
    return b >= 0 ? BR[b] : p.id === view.meId ? [0.55, 0.92, 1.25] : [0.8, 0.9, 1.05];
  },
  _ringG(x, y, z, r0, r1, life, c, a = 0.8, w = 0.3, delay = 0) { this.waves.add(2, x, y, z, r0, r1, 0, life, c[0] * 0.4, c[1] * 0.4, c[2] * 0.4, a, 1, w, delay); },
  _pillar(x, y, z, r, h, life, c, a = 0.8) { this.waves.add(1, x, y, z, r, r * 1.2, h, life, c[0] * 0.26, c[1] * 0.26, c[2] * 0.26, a, 1, 1); },
  _stars(x, y, z, n, sp, c, size = 0.2, up = 1.5, life = 0.7, g = 3.5) { for (let i = this._n(n, x, y, z); i > 0; i--) { const a = rnd() * TAU, u = S(1), w = Math.sqrt(1 - u * u) * sp * R(0.5, 1.1); this._spark(x, y, z, Math.cos(a) * w, u * sp * 0.6 + up, Math.sin(a) * w, size * R(0.6, 1.3), life * R(0.6, 1.2), Array.isArray(c[0]) ? c[(rnd() * c.length) | 0] : c, 1, rnd() < 0.7 ? F.star : F.glow, g, 1.8); } },

  // ---------- 镰刀 ----------
  on_slash(e, m, view) {
    const p = m.players[e.p], y = yOf(p) + 0.95, near = e.p === view.meId && view.camDist < 0.9, n = this._n(near ? 10 : 20, p.rx, y, p.rz), c = e.hits ? GOLD : ORANGE;
    for (let i = 0; i < n; i++) {
      const u = i / Math.max(1, n - 1), a = e.yaw + (0.96 - 1.92 * u), r = R(1.35, 1.9), sx = -Math.sin(a), sz = -Math.cos(a);
      const s = this._spark(p.rx + sx * r, y + 0.22 - 0.44 * u + S(0.05), p.rz + sz * r, sz * -7, -0.5, sx * 7, R(0.09, 0.16), R(0.14, 0.24), i % 4 ? c : PURPLE, 0.95, F.streak, 0, 4); s.stretch = 0.9; s.delay = u * 0.07;
    }
    for (let i = this._n(4, p.rx, y, p.rz); i > 0; i--) { const a = e.yaw + S(0.9); this._puff(p.rx - Math.sin(a) * 1.7, y - 0.6, p.rz - Math.cos(a) * 1.7, -Math.sin(a) * 2, 0.4, -Math.cos(a) * 2, 0.15, R(0.4, 0.7), 0.4, 0.4); }
  },
  on_pounce(e) {
    const y = this._floor(e.x, e.y + 0.3, e.z); for (let i = this._n(12, e.x, y, e.z); i > 0; i--) this._puff(e.x + S(0.3), y + 0.15, e.z + S(0.3), -e.dx * R(2, 6) + S(1.4), R(0.3, 1.4), -e.dz * R(2, 6) + S(1.4), 0.25, R(0.7, 1.2), R(0.4, 0.7), 0.8, y);
    this._ringG(e.x, y, e.z, 0.2, 1.6, 0.35, ORANGE, 0.7, 0.4);
  },
  on_pounceHit(e, m) { const v = m.players[e.victim]; this._stars(v.rx, yOf(v) + 1, v.rz, 10, 3.4, ORANGE); },
  on_heart(e, m) { const p = m.players[e.p], y = yOf(p) + 1.1; this._stars(p.rx, y, p.rz, 14, 3, PINK, 0.24, 2); this._ringFlash(p, PINK); this.stage.flash(p.rx, y, p.rz, '#ff7a9a', 14, 5, 0.25); },

  // ---------- 感染 ----------
  on_turnStart(e) {
    const y = this._floor(e.x, e.y + 0.3, e.z); this._ringG(e.x, y, e.z, 2.4, 0.4, 1.0, PURPLE, 0.9, 0.35); this._ringG(e.x, y, e.z, 0.3, 1.5, 1.9, ORANGE, 0.8, 0.22, 0.1); this.stage.flash(e.x, y + 1, e.z, '#a04bff', 20, 7, 0.6);
  },
  on_infected(e, m) {
    const p = m.players[e.p], x = p.rx, y = yOf(p), z = p.rz; this.stage.flash(x, y + 1.2, z, '#ff8a2a', 34, 9, 0.5); this._pillar(x, y, z, 0.7, 4.2, 0.9, ORANGE, 0.9); this._ringG(x, y, z, 0.3, 3, 0.55, ORANGE, 0.9, 0.5);
    for (let i = 0, n = this._n(16, x, y, z); i < n; i++) { const a = (i / n) * TAU, sp = R(2, 4.5); this._puff(x, y + R(0.3, 1.5), z, Math.cos(a) * sp, R(0.5, 2.4), Math.sin(a) * sp, 0.4, R(0.9, 1.5), R(0.6, 1), 0.85, y, SMOKE); }
    for (let i = this._n(12, x, y, z); i > 0; i--) this.chunks.add(x + S(0.2), y + 1.3, z + S(0.2), S(4), R(2, 5.5), S(4), R(0.05, 0.11), 13, y, R(2, 3.5), 1.5, 0.5, 0.08);   // 南瓜碎块
    this._stars(x, y + 1.2, z, 16, 4.5, [ORANGE, PURPLE], 0.26, 2);
  },

  // ---------- 冰霜 ----------
  on_freeze(e, m) {
    const p = m.players[e.p], x = p.rx, y = yOf(p), z = p.rz; this._ringG(x, y, z, 0.2, 1.3, 0.4, ICE, 0.9, 0.4); this._spark(x, y + 0.9, z, 0, 0, 0, 1.8, 0.14, [1.2, 1.9, 2.8], 0.7, F.glow);
    for (let i = this._n(9, x, y, z); i > 0; i--) { const a = rnd() * TAU; this._shard(x + Math.cos(a) * 0.35, y + R(0.3, 1.5), z + Math.sin(a) * 0.35, Math.cos(a), 0.4, Math.sin(a), 2, R(0.09, 0.18)); }
  },
  on_zero(e) {
    const y = this._floor(e.x, e.y + 0.3, e.z); this.stage.flash(e.x, y + 1, e.z, '#9fe2ff', 34, 10, 0.4); this.waves.add(0, e.x, y, e.z, 0.5, 6, 0.7, 0.7, 0.75, 0.95, 1.2, 0.8, 0.3, 1.4); this._ringG(e.x, y, e.z, 0.5, 6.2, 0.55, ICE, 1, 0.5);
    for (let i = this._n(26, e.x, y, e.z); i > 0; i--) { const a = rnd() * TAU, r = R(0.8, 5.6); const s = this._flake(e.x + Math.cos(a) * r, y + R(0.2, 1.8), e.z + Math.sin(a) * r, Math.cos(a), R(0.4, 1.6), Math.sin(a), R(0.12, 0.24), R(0.8, 1.5), ICE, 0.9, r * 0.05); s.floor = y; }
  },
  on_shatter(e) { for (let i = this._n(20, e.x, e.y, e.z); i > 0; i--) { const a = rnd() * TAU, u = S(0.9), w = Math.sqrt(1 - u * u), q = this._shard(e.x, e.y, e.z, Math.cos(a) * w, u + 0.3, Math.sin(a) * w, 6, R(0.12, 0.26)); q.glow = 0.8; } },

  // ---------- 爆炸（能力卡与星炮；比火箭轻，出现得多，不能糊屏） ----------
  _xboom(e) {
    const { x, y, z, r, kind } = e, fl = this._floor(x, y + 0.3, z), low = y - fl < 1.6;
    if (kind === 'splash') { this._burst(x, y, z, 0, 1, 0, { puffs: 3, sprays: 3, chunks: 2, speed: r * 1.6, wide: 1.6, k: 0.7, a: 0.6 }); this._spark(x, y, z, 0, 0, 0, r * 0.7, 0.09, [2.2, 1.1, 0.6], 0.6, F.softring).s1 = r * 1.5; return; }
    if (kind === 'star') { this._spark(x, y, z, 0, 0, 0, 1.3, 0.1, GOLD, 0.8, F.star).s1 = 1.8; this._stars(x, y, z, 6, 4, GOLD, 0.16, 1.2, 0.45); this._burst(x, y, z, 0, 1, 0, { puffs: 2, sprays: 3, chunks: 2, speed: 3, wide: 1.4, k: 0.9, a: 0.55 }); if (low && rnd() < 0.5) this._ringG(x, fl, z, 0.3, r, 0.3, GOLD, 0.6, 0.35); return; }
    if (kind === 'firework') { const c = PARTY[(rnd() * PARTY.length) | 0], n = this._n(26, x, y, z); this.stage.flash(x, y, z, '#ffd7a0', 22, 8, 0.25); this._spark(x, y, z, 0, 0, 0, 2.2, 0.12, c, 0.8, F.glow); for (let i = 0; i < n; i++) { const a = rnd() * TAU, u = S(1), w = Math.sqrt(1 - u * u), sp = R(4.5, 6.5), q = this._spark(x, y, z, Math.cos(a) * w * sp, u * sp + 1, Math.sin(a) * w * sp, R(0.1, 0.18), R(0.5, 0.9), i % 5 ? c : WHITE, 1, i % 3 ? F.star : F.streak, 4, 2.2); if (!(i % 3)) q.stretch = 0.6; } return; }
    if (kind === 'nade') {   // 榴弹：一圈往外推的雪浪，比火箭弹轻
      this.stage.flash(x, y + 0.5, z, '#ffd9a0', 30, 9, 0.22); this._spark(x, y + 0.2, z, 0, 0, 0, r * 0.6, 0.1, [2.6, 1.8, 0.9], 0.8, F.glow);
      if (low) { this.waves.add(0, x, fl, z, 0.4, r * 1.15, 0.9, 0.5, 0.95, 0.98, 1, 0.9, 0, 1.6); this._ringG(x, fl, z, 0.4, r * 1.1, 0.32, GOLD, 0.8, 0.4); if (!this._ground()) this.decals.add(x, fl, z, 0, 1, 0, rnd() * TAU, 1.9, 1.9, F.crater, 12, 0.72, 0.8, 0.92, 0.85, 0, 0.9, 1); }
      for (let i = this._n(14, x, y, z); i > 0; i--) { const a = rnd() * TAU, sp = R(4, r * 2.6); this._puff(x + Math.cos(a) * 0.4, y + R(0, 0.5), z + Math.sin(a) * 0.4, Math.cos(a) * sp, R(0.3, 1.8), Math.sin(a) * sp, 0.35, R(0.8, 1.3), R(0.35, 0.6), 0.75, low ? fl : -999); }
      this._burst(x, y, z, 0, 1, 0, { puffs: 4, sprays: 9, chunks: 9, speed: 5.5, wide: 1.5, k: 1.15 }); return;
    }
    // pop / shatter：中等爆炸
    const ice = kind === 'shatter', c = ice ? ICE : ORANGE; this.stage.flash(x, y + 0.4, z, ice ? '#a8e4ff' : '#ff9a4a', 26, 8, 0.25); this._spark(x, y, z, 0, 0, 0, r * 0.9, 0.12, c, 0.8, F.glow);
    if (low) { this.waves.add(0, x, fl, z, 0.3, r, 0.7, 0.55, 0.95, 0.98, 1, 0.8, 0, 1.5); this._ringG(x, fl, z, 0.3, r * 1.15, 0.4, c, 0.9, 0.5); }
    for (let i = this._n(10, x, y, z); i > 0; i--) { const a = rnd() * TAU, sp = R(2, r * 2); this._puff(x, y + S(0.3), z, Math.cos(a) * sp, R(0.5, 2.5), Math.sin(a) * sp, 0.4, R(0.9, 1.4), R(0.45, 0.75), 0.75, low ? fl : -999); }
    if (!ice) this._stars(x, y, z, 12, 5, [ORANGE, GOLD], 0.2, 2);
  },
  on_firework(e, m) { (this.fw || (this.fw = [])).push({ ...e, t0: m.time }); if (this.fw.length > 24) this.fw.shift(); },

  // ---------- 守护、伙伴、能力 ----------
  on_angel(e) {
    const y = this._floor(e.x, e.y + 0.3, e.z); this.stage.flash(e.x, y + 1.4, e.z, '#ffe6a8', 44, 11, 0.7); this._pillar(e.x, y, e.z, 0.9, 6, 1.6, GOLD, 1); this._ringG(e.x, y, e.z, 0.4, 4, 0.7, GOLD, 1, 0.6); this._ringG(e.x, y, e.z, 0.4, 2.6, 0.9, GOLD, 0.8, 0.25, 0.15);
    for (let i = this._n(26, e.x, y, e.z); i > 0; i--) { const a = rnd() * TAU, s = this._flake(e.x + Math.cos(a) * 0.6, y + R(1, 3), e.z + Math.sin(a) * 0.6, Math.cos(a) * 1.4, R(0.2, 1.6), Math.sin(a) * 1.4, R(0.14, 0.26), R(1.4, 2.4), i % 2 ? GOLD : [1.4, 1.4, 1.4], 0.9, rnd() * 0.3); s.floor = y; if (i % 2 === 0) s.f = F.wisp; }
  },
  on_turret(e) { (this.tur || (this.tur = new Map())).set(e.id, e); for (let i = this._n(10, e.x, e.y, e.z); i > 0; i--) { const a = rnd() * TAU; this._puff(e.x, e.y + 0.2, e.z, Math.cos(a) * 1.8, R(0.4, 1.4), Math.sin(a) * 1.8, 0.25, 0.8, 0.6, 0.7, e.y); } this._ringG(e.x, e.y, e.z, 0.2, 1.4, 0.45, BR[4], 0.8, 0.35); },
  on_turretGone(e) { const t = this.tur?.get(e.id); if (!t) return; this.tur.delete(e.id); for (let i = this._n(8, t.x, t.y, t.z); i > 0; i--) this._puff(t.x + S(0.2), t.y + R(0.2, 0.9), t.z + S(0.2), S(1), R(-0.2, 0.8), S(1), 0.3, 0.7, 0.6, 0.6, t.y); },
  on_turretShot(e) { this._spark(e.x + e.dx * 0.3, e.y, e.z + e.dz * 0.3, 0, 0, 0, 0.36, 0.06, BR[4], 0.8); },
  on_orbitHit(e) { this._burst(e.x, e.y, e.z, 0, 1, 0, { puffs: 2, sprays: 2, chunks: 2, speed: 2, wide: 1.2, k: 0.6, a: 0.7 }); },
  on_perk(e, m, view) {
    const p = m.players[e.p], x = p.rx, y = yOf(p), z = p.rz, c = BR[e.branch], ult = !!PERK[e.id].ult, me = e.p === view.meId; if (!me && !ult) { this._ringG(x, y, z, 0.3, 1.4, 0.5, c, 0.7, 0.3); return; }
    this.stage.flash(x, y + 1.1, z, BRANCHES[e.branch].color, ult ? 26 : 12, ult ? 9 : 6, 0.5); this._pillar(x, y, z, 0.6, ult ? 5 : 2.8, ult ? 1.4 : 0.8, c, me ? 0.55 : 0.9); this._ringG(x, y, z, 0.3, ult ? 3.4 : 1.9, 0.6, c, 0.9, 0.35); if (ult) this._ringG(x, y, z, 0.3, 4.6, 0.9, GOLD, 0.8, 0.25, 0.12);
    for (let i = 0, n = this._n(ult ? 30 : 14, x, y, z); i < n; i++) this._orbit(x, y + R(0, 0.5), z, R(0.5, 0.85), R(1, 2.4), (i / n) * TAU, R(4.5, 7), R(0.14, 0.26), R(0.8, 1.3), i % 3 ? c : GOLD, 1, i % 2 ? F.star : F.glow, 0.4);
  },
  // ---------- 捣蛋鬼的大招 ----------
  on_ultPick(e, m) { const p = m.players[e.p], x = p.rx, y = yOf(p), z = p.rz, c = UC[e.id]; this._ringG(x, y, z, 0.3, 2.6, 0.6, c, 0.9, 0.35); this._stars(x, y + 1.1, z, 18, 4, [c, PURPLE], 0.24, 2); },
  on_ult(e, m) {
    const c = UC[e.id], y0 = this._floor(e.x, e.y + 0.3, e.z); this.stage.flash(e.x, y0 + 1.4, e.z, ULT[e.id].color, 16, 11, 0.45);
    this._ringG(e.x, y0, e.z, 0.5, 9, 0.7, c, 1, 0.7); this._ringG(e.x, y0, e.z, 0.5, 5, 0.9, PURPLE, 0.9, 0.4, 0.12);
    for (const p of m.players) {   // 每个受益的队友脚下都亮一下
      if (p.team !== 1 || !p.alive) continue; const x = p.x, z = p.z, y = this._floor(x, p.y + 0.3, z), back = e.back.includes(p.id), me = p.id === e.p;
      this._ringG(x, y, z, 0.2, back ? 2.4 : 1.7, 0.6, c, 0.9, 0.4); if (!me) this._pillar(x, y, z, back ? 0.7 : 0.4, back ? 5 : 2.4, back ? 1.1 : 0.7, c, back ? 0.9 : 0.6);
      for (let i = 0, n = this._n(me ? 16 : 9, x, y, z); i < n; i++) this._orbit(x, y + R(0, 0.4), z, R(0.5, 0.9), R(1, 2.2), (i / n) * TAU, R(5, 8), R(0.13, 0.24), R(0.6, 1), i % 3 ? c : PURPLE, 1, i % 2 ? F.star : F.glow, 0.5);
      if (back) for (let i = this._n(10, x, y, z); i > 0; i--) { const a = rnd() * TAU, sp = R(1.5, 3.5); this._puff(x, y + R(0.1, 0.6), z, Math.cos(a) * sp, R(0.4, 1.8), Math.sin(a) * sp, 0.35, R(0.7, 1.2), R(0.5, 0.9), 0.8, y, SMOKE); }
      if (e.id === 'ghost') for (let i = this._n(8, x, y, z); i > 0; i--) { const a = rnd() * TAU; this._puff(x, y + R(0.2, 1.2), z, Math.cos(a) * 1.6, R(0.2, 1), Math.sin(a) * 1.6, 0.4, R(1, 1.6), R(0.8, 1.3), 0.55, y, FOG); }
    }
  },
  on_final(e, m) {
    const p = m.players[e.p], x = p.rx, y = yOf(p), z = p.rz; this.stage.flash(x, y + 2, z, '#ffdf90', 60, 16, 1.2); this._pillar(x, y, z, 1.1, 14, 3, GOLD, 1); this._ringG(x, y, z, 0.5, 7, 1, GOLD, 1, 0.8); this._ringG(x, y, z, 0.5, 4.5, 1.2, GOLD, 0.8, 0.4, 0.2); this._stars(x, y + 1.4, z, 30, 6, GOLD, 0.3, 3, 1.1);
  },

  /** 每帧：变身旋涡、飞扑拖尾、冻住的寒气、烟花尾迹、最后一人的光圈 */
  _xmas(dt, view, m) {
    if (dt <= 0) return; const X = m.x, t = m.time, cam = this.stage.camera.position; this.xa = (this.xa || 0) + dt * 40 * this.k; const n = Math.floor(this.xa); this.xa -= n;
    for (const p of m.players) {
      if (!p.alive) continue; const x = p.rx, y = p.ry, z = p.rz, q = p.xs; if (Math.hypot(x - cam.x, z - cam.z) > 45) continue; const me = p.id === view.meId && view.camDist < 0.9;
      if (q.turnUntil > 0) { const k = 1 - clamp((q.turnUntil - t) / 2, 0, 1); for (let i = 0; i < n; i++) { this._orbit(x, y + 0.05, z, R(0.7, 1.15) * (1.2 - k * 0.5), R(1.2, 2.4), rnd() * TAU, 6 + k * 6, R(0.12, 0.24), R(0.5, 0.8), rnd() < 0.5 ? PURPLE : ORANGE, 1, rnd() < 0.5 ? F.star : F.glow, -0.4); if (i % 3 === 0) this._puff(x + S(0.4), y + R(0.1, 1.2), z + S(0.4), S(0.5), R(0.5, 1.4), S(0.5), 0.3, 0.8, 0.6, 0.5, y, SMOKE); } }
      if (q.pounceUntil > t && !me) for (let i = 0; i < n; i++) { const s = this._spark(x + S(0.35), y + R(0.3, 1.5), z + S(0.35), -p.vx * 0.1, 0, -p.vz * 0.1, 0.1, R(0.2, 0.35), i % 2 ? ORANGE : PURPLE, 0.9, F.streak, 0, 1); s.stretch = 1.4; }
      if (q.hasteUntil > t && Math.hypot(p.vx, p.vz) > 1.5) for (let i = 0; i < n; i++) { const s = this._spark(x + S(0.4), y + R(0.05, 1.1), z + S(0.4), p.vx * 0.1, R(0.1, 0.5), p.vz * 0.1, R(0.07, 0.13), R(0.25, 0.45), i % 3 ? UC.rush : ORANGE, 0.95, F.streak, 0, 1.5); s.stretch = 1.1; }
      if (q.ghostUntil > t) { if (rnd() < dt * 11 * this.k) this._puff(x + S(0.45), y + R(0.1, 1.3), z + S(0.45), S(0.3), R(0.2, 0.7), S(0.3), 0.3, R(0.6, 1), R(0.7, 1.1), me ? 0.22 : 0.4, y, FOG); if (rnd() < dt * 9 * this.k) this._orbit(x, y + 0.1, z, R(0.5, 0.75), R(1, 1.9), rnd() * TAU, 3, R(0.08, 0.15), 0.9, UC.ghost, 0.9, F.glow, 0.3); }
      if (q.frozenUntil > t && rnd() < dt * 14 * this.k) this._flake(x + S(0.45), y + R(0.2, 1.6), z + S(0.45), S(0.2), -0.2, S(0.2), R(0.07, 0.13), 0.7, ICE, 0.9);
      else if (q.slowUntil > t && rnd() < dt * 7 * this.k) this._flake(x + S(0.3), y + R(0.1, 0.9), z + S(0.3), 0, -0.3, 0, R(0.05, 0.09), 0.5, ICE, 0.7);
    }
    const L = X.final && m.players[X.final.p];
    if (L && L.alive && (this.fa = (this.fa || 0) - dt) <= 0) { this.fa = 0.9; this._ringG(L.rx, L.ry, L.rz, 0.5, 2.2, 0.9, GOLD, 0.7, 0.22); this._orbit(L.rx, L.ry + 0.2, L.rz, 0.7, 1.4, rnd() * TAU, 5, 0.22, 1, GOLD, 1, F.star); }
    const W = this.fw; if (W) for (let i = W.length - 1; i >= 0; i--) {
      const f = W[i], u = (t - f.t0) / Math.max(0.01, f.at - f.t0); if (u >= 1 || u < 0) { W.splice(i, 1); continue; }
      const x = f.x0 + (f.x - f.x0) * u, z = f.z0 + (f.z - f.z0) * u, y = f.y0 + (f.y - f.y0) * u + Math.sin(u * Math.PI) * 2.2; this.sp.put(x, y, z, 0.32, F.star, GOLD[0], GOLD[1], GOLD[2], 1, 1, t * 12); this._spark(x, y, z, S(0.6), S(0.4), S(0.6), R(0.07, 0.13), R(0.2, 0.4), rnd() < 0.5 ? GOLD : PINK, 1, F.star, 2);
    }
  },
};
