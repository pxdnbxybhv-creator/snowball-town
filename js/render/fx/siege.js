// 无尽抵御的特效：炮塔开火、捣蛋鬼挨打与倒下、陷阱、组合反应、巨人砸地、飞艇齐射、塔受伤与升级。
// 混入 Fx.prototype，复用同一批粒子、光柱与贴花，不增加绘制调用。事件与字段见 docs/ENDLESS.md 第 5 节。
import { TAU } from '../../core/util.js';
import { MOBS, TRAP_IDS } from '../../data/siege.js';
import { F } from './common.js';

const rnd = Math.random, R = (a, b) => a + (b - a) * rnd(), S = (a) => (rnd() * 2 - 1) * a;
const GOLD = [2.6, 1.45, 0.42], ICE = [0.62, 1.05, 1.7], ORANGE = [2.6, 0.95, 0.18], PURPLE = [1.0, 0.32, 1.9], WHITE = [0.95, 0.98, 1], VOLT = [2.2, 2.0, 0.7], GREEN = [0.6, 2.1, 0.9], AMBER = [2.0, 1.0, 0.2];
const MINE = [0.55, 0.92, 1.25], ALLY = [0.85, 0.95, 1.1], FOE = [2.1, 0.75, 0.5], SMOKE = [0.34, 0.16, 0.46], PARTY = [[2.6, 0.5, 0.4], [0.5, 2.2, 0.7], [0.5, 1.1, 2.6], GOLD, [2.2, 0.6, 2.2]];
const TCOL = { frost: ICE, syrup: AMBER, ember: ORANGE, lights: VOLT, snowman: WHITE, spring: GREEN, wall: ICE };
const mob = (m, id) => m.siege.mobs.list.find((q) => q.id === id), size = (m, id) => mob(m, id)?.T.size ?? 1;

export const siegeFx = {
  /** 雪弹颜色：自己冰蓝，队友与托管炮塔偏白，捣蛋鬼橙红 */
  _scolor(p, view) { return p < 0 ? FOE : p === view.meId ? MINE : ALLY; },
  _sring(x, y, z, r, c, life = 0.5, a = 0.9) { this._ringG(x, this._floor(x, y + 0.3, z), z, r * 0.25, r, life, c, a, 0.35); },

  _sboom(e, m, view) {
    const { x, y, z, r, kind } = e, fl = this._floor(x, y + 0.3, z), low = y - fl < 1.6;
    if (kind === 'works') {
      const c = PARTY[(rnd() * PARTY.length) | 0]; this.stage.flash(x, y, z, '#ffd7a0', 26, 10, 0.28); this._spark(x, y, z, 0, 0, 0, 2.4, 0.12, c, 0.8, F.glow); this._stars(x, y, z, 26, 6.5, [c, GOLD], 0.2, 1.2, 0.8);
      if (low) this._sring(x, y, z, r, c, 0.4); return;
    }
    if (kind === 'salvo') {
      this.stage.flash(x, y + 0.4, z, '#ff9a4a', 26, 9, 0.25); this._spark(x, y + 0.2, z, 0, 0, 0, r, 0.12, ORANGE, 0.8, F.glow); this._sring(x, y, z, r, ORANGE, 0.4); this._stars(x, y + 0.2, z, 10, 5, [ORANGE, PURPLE], 0.2, 2);
      for (let i = this._n(9, x, y, z); i > 0; i--) { const a = rnd() * TAU, sp = R(2, r * 2.2); this._puff(x, y + 0.2, z, Math.cos(a) * sp, R(0.5, 2.5), Math.sin(a) * sp, 0.35, R(0.8, 1.3), R(0.4, 0.7), 0.75, low ? fl : -999); } return;
    }
    if (kind === 'snowman') {
      this.stage.flash(x, y + 0.6, z, '#ffe2b0', 40, 12, 0.3); this._spark(x, y + 0.4, z, 0, 0, 0, r, 0.12, [2.4, 2.2, 2.0], 0.85, F.glow); this.waves.add(0, x, fl, z, 0.4, r, 1.1, 0.7, 0.95, 0.98, 1, 1, 0, 2); this._sring(x, y, z, r, GOLD, 0.4);
      for (let i = this._n(18, x, y, z); i > 0; i--) { const a = rnd() * TAU, sp = R(3, r * 2.6); this._puff(x, y + R(0.2, 1), z, Math.cos(a) * sp, R(0.5, 4), Math.sin(a) * sp, 0.5, R(1.1, 1.9), R(0.5, 0.9), 0.85, fl); }
      this._burst(x, y + 0.4, z, 0, 1, 0, { puffs: 4, sprays: 12, chunks: 20, speed: 7, wide: 1.4, k: 1.3 }); return;
    }
    this._xboom(e);
  },

  on_gunFire(e, m, view) {
    const { x, y, z } = e, v = Math.hypot(e.vx, e.vy, e.vz) || 1, dx = e.vx / v, dy = e.vy / v, dz = e.vz / v, mine = e.p === view.meId, big = e.slot === 8;
    if (big || rnd() < 0.4) this.stage.flash(x, y, z, '#d5e8ff', big ? 14 : 6, big ? 7 : 4.5, big ? 0.12 : 0.06);
    this._spark(x, y, z, 0, 0, 0, big ? 0.9 : 0.4, big ? 0.09 : 0.055, [1.9, 2.2, 2.8], 0.85, big ? F.glow : F.star);
    for (let i = this._n(big ? 8 : 1.4, x, y, z); i > 0; i--) { const sp = R(1.5, big ? 6 : 4); this._puff(x + dx * 0.15, y, z + dz * 0.15, dx * sp + S(big ? 1.4 : 0.5), dy * sp + R(0, 0.8), dz * sp + S(big ? 1.4 : 0.5), 0.1, big ? R(0.5, 0.95) : R(0.2, 0.36), R(0.25, 0.5), mine ? 0.35 : 0.6); }
    for (let i = this._n(big ? 5 : 1.2, x, y, z); i > 0; i--) this._spray(x, y, z, dx * R(4, 10) + S(1.5), dy * 7 + S(1.5), dz * R(4, 10) + S(1.5), 0.08, R(0.25, 0.5), 0.28, 0.85, -999, F.dust);
  },
  on_overheat(e, m) { const g = m.siege.gunAt(e.gun); for (let i = this._n(8, g.x, 5.6, g.z); i > 0; i--) { const q = this._puff(g.x + S(0.3), 5.5 + R(0, 0.4), g.z + S(0.3), S(0.5), R(1, 2.4), S(0.5), 0.2, R(0.6, 1.1), R(0.8, 1.4), 0.6); q.f = F.haze + (i & 1); q.g = -0.6; } if (e.hit) this._stars(g.x, 5.6, g.z, 12, 4, [ORANGE, GOLD], 0.2, 2); },

  on_mobSpawn(e, m) { const k = MOBS[e.kind]; if (k.air) return; const s = k.size; for (let i = this._n(4 * s, e.x, e.y, e.z); i > 0; i--) { const a = rnd() * TAU; this._puff(e.x + Math.cos(a) * 0.3, e.y + 0.2, e.z + Math.sin(a) * 0.3, Math.cos(a) * 1.4, R(0.5, 1.6), Math.sin(a) * 1.4, 0.3 * s, 0.9 * s, R(0.5, 0.9), 0.7, e.y, SMOKE); } },
  on_mobHit(e, m, view) {
    if (e.src === 'burn') return; const s = Math.min(1.7, size(m, e.id)), mine = e.by === view.meId;
    if (e.block) { this._spark(e.x, e.y, e.z, 0, 0, 0, 0.7, 0.09, [1.8, 1.9, 2.2], 0.9, F.star); this._stars(e.x, e.y, e.z, 4, 3.5, [1.8, 1.7, 1.4], 0.09, 1, 0.3); return; }
    if (e.head) { this._spark(e.x, e.y, e.z, 0, 0, 0, 1.2 * s, 0.1, [2.0, 1.8, 1.3], 0.9, F.star); this._stars(e.x, e.y, e.z, 7, 4, GOLD, 0.13, 1.5, 0.35); }
    if (mine || rnd() < 0.5) this._burst(e.x, e.y, e.z, 0, 0.6, 0, { puffs: 2 * s, sprays: 3 * s, chunks: 3 * s, speed: 2.6, wide: 1.2, k: 0.75 * s, a: 0.8 });
  },
  on_mobDown(e) {
    const T = MOBS[e.kind], s = T.size, y = e.y + 0.8 * s;
    if (T.boss) { this.stage.flash(e.x, y + 1, e.z, '#ffb060', 60, 18, 0.6); this._pillar(e.x, e.y, e.z, 1.6, 9, 1.4, ORANGE); this._sring(e.x, e.y, e.z, 7, GOLD, 0.8); this._stars(e.x, y + 1, e.z, 40, 8, [ORANGE, PURPLE, GOLD], 0.3, 4, 1.2); }
    for (let i = this._n(5 * s, e.x, y, e.z); i > 0; i--) { const a = rnd() * TAU, sp = R(0.6, 2.4) * s; this._puff(e.x + S(0.2) * s, y + S(0.4) * s, e.z + S(0.2) * s, Math.cos(a) * sp, R(0.3, 1.8), Math.sin(a) * sp, 0.3 * s, R(0.7, 1.2) * s, R(0.45, 0.85), 0.8, -999, i & 1 ? SMOKE : WHITE); }
    this._stars(e.x, y, e.z, 7, 3.2 * Math.sqrt(s), [ORANGE, PURPLE], 0.15, 1.8, 0.6);
    if (e.by >= 0 && !T.boss) for (let i = 0; i < 3; i++) this._spark(e.x + S(0.25), y + 0.4, e.z + S(0.25), S(0.5), R(2, 3), S(0.5), 0.16, 0.6, GOLD, 1, F.star, 4, 1);   // 金币
  },
  on_climbed(e) { for (let i = this._n(4, e.x, e.y, e.z); i > 0; i--) this._puff(e.x, e.y + 0.1, e.z, S(1.2), R(0.3, 1), S(1.2), 0.2, 0.6, 0.5, 0.6, e.y); },
  on_stagger(e) { this._stars(e.x, e.y + 3.4, e.z, 14, 4, [GOLD, WHITE], 0.22, 2, 0.8); },
  on_frozen(e, m) { const q = mob(m, e.id); if (!q) return; const y = q.y + q.hh * 0.5; this._sring(q.x, q.y, q.z, 1.3 * q.T.size, ICE, 0.35, 0.8); for (let i = this._n(6, q.x, y, q.z); i > 0; i--) this._shard(q.x, y, q.z, S(1), R(0.2, 1), S(1), 2.6, R(0.07, 0.14)); },
  on_mix(e) {
    const c = e.kind === 'shatter' ? ICE : e.kind === 'blaze' ? ORANGE : [1.6, 2.0, 2.2]; this.stage.flash(e.x, e.y + 0.5, e.z, e.kind === 'blaze' ? '#ff9a4a' : '#bfe8ff', 24, 8, 0.25); this._sring(e.x, e.y, e.z, e.r, c, 0.4); this._spark(e.x, e.y + 0.6, e.z, 0, 0, 0, e.r * 0.7, 0.12, c, 0.75, F.glow);
    if (e.kind === 'shatter') { for (let i = this._n(14, e.x, e.y, e.z); i > 0; i--) { const a = rnd() * TAU, q = this._shard(e.x, e.y + 0.7, e.z, Math.cos(a), R(0, 0.7), Math.sin(a), 6, R(0.1, 0.22)); q.glow = 0.8; } } else this._stars(e.x, e.y + 0.6, e.z, 12, 4.5, [c, GOLD], 0.2, 2);
    if (e.kind === 'burst') for (let i = this._n(9, e.x, e.y, e.z); i > 0; i--) { const a = rnd() * TAU, q = this._puff(e.x, e.y + 0.4, e.z, Math.cos(a) * R(1, 4), R(0.8, 2.4), Math.sin(a) * R(1, 4), 0.4, R(0.9, 1.5), R(0.6, 1), 0.6); q.g = -0.4; }
  },
  on_boom(e) { this.stage.flash(e.x, e.y + 0.5, e.z, '#ff9a4a', 40, 11, 0.3); this._spark(e.x, e.y + 0.4, e.z, 0, 0, 0, e.r, 0.12, ORANGE, 0.85, F.glow); this._sring(e.x, e.y, e.z, e.r, ORANGE, 0.45); this._burst(e.x, e.y + 0.3, e.z, 0, 1, 0, { puffs: 9, sprays: 9, chunks: 12, speed: 6, wide: 1.4, k: 1.2 }); this._stars(e.x, e.y + 0.4, e.z, 16, 5.5, [ORANGE, GOLD], 0.2, 2.5); },
  on_slam(e) {
    const fl = e.y; this.stage.flash(e.x, fl + 0.5, e.z, '#ffd0a0', 50, 14, 0.35); this.waves.add(0, e.x, fl, e.z, 0.5, e.r, 1.2, 0.8, 0.95, 0.98, 1, 1.1, 0, 2.2); this._ringG(e.x, fl + 0.03, e.z, 0.5, e.r, 0.5, ORANGE, 1, 0.5);
    for (let i = this._n(18, e.x, fl, e.z); i > 0; i--) { const a = rnd() * TAU, sp = R(3, e.r * 2); this._puff(e.x + Math.cos(a) * 0.5, fl + R(0.1, 0.5), e.z + Math.sin(a) * 0.5, Math.cos(a) * sp, R(0.4, 2), Math.sin(a) * sp, 0.5, R(1.1, 1.8), R(0.5, 0.9), 0.8, fl); }
    this._burst(e.x, fl + 0.2, e.z, 0, 1, 0, { puffs: 2, sprays: 8, chunks: 14, speed: 6, wide: 1.4, k: 1.2 });
  },
  on_stomp(e) { for (let i = this._n(7, e.x, e.y, e.z); i > 0; i--) { const a = rnd() * TAU, sp = R(1, 3.4); this._puff(e.x + Math.cos(a) * 0.5, e.y + 0.15, e.z + Math.sin(a) * 0.5, Math.cos(a) * sp, R(0.2, 1), Math.sin(a) * sp, 0.3, R(0.7, 1.2), R(0.4, 0.7), 0.7, e.y); } },
  on_towerHit(e) { if (e.x === undefined) return; this._burst(e.x, e.y, e.z, e.x * 0.12, 0.5, e.z * 0.12, { puffs: 3, sprays: 4, chunks: 5, speed: 3, wide: 1.1, k: 0.9, a: 0.7 }); },
  on_foeHit(e, m, view) { if (e.victim !== view.meId) this._burst(e.x, e.y, e.z, 0, 0.7, 0, { puffs: 4, sprays: 4, chunks: 5, speed: 2.6, wide: 1.1, k: 0.9 }); },
  on_downed(e, m) { const p = m.players[e.p], y = p.ry ?? p.y; this._sring(p.rx, y, p.rz, 1.8, ORANGE, 0.5); for (let i = this._n(9, p.rx, y, p.rz); i > 0; i--) this._puff(p.rx + S(0.3), y + R(0.2, 1.2), p.rz + S(0.3), S(1.4), R(0.2, 1.5), S(1.4), 0.4, R(0.9, 1.4), R(0.6, 1), 0.85, y); },
  on_shieldBreak(e, m) { const p = m.players[e.p], y = (p.ry ?? p.y) + 0.9; for (let i = this._n(12, p.rx, y, p.rz); i > 0; i--) this._shard(p.rx, y, p.rz, S(1), R(-0.2, 1), S(1), 4, R(0.08, 0.16)); },

  on_laid(e) { const c = TCOL[TRAP_IDS[e.kind] ?? e.kind] || WHITE; this._sring(e.x, e.y, e.z, 1.7, c, 0.5); this._stars(e.x, e.y + 0.3, e.z, 8, 2.6, c, 0.14, 2, 0.6); },
  on_trapGo(e) {
    const k = TRAP_IDS[e.kind] ?? e.kind, c = TCOL[k] || WHITE; if (k === 'spring') { this._pillar(e.x, e.y, e.z, 0.7, 2.6, 0.4, GREEN); this._burst(e.x, e.y + 0.1, e.z, 0, 1, 0, { puffs: 4, sprays: 5, chunks: 4, speed: 5, wide: 0.6, k: 0.9 }); } else this._sring(e.x, e.y, e.z, 2.2, c, 0.35);
  },
  on_trapEnd(e) { if (e.why === 'broken') this._burst(e.x, e.y + 0.4, e.z, 0, 1, 0, { puffs: 5, sprays: 6, chunks: 14, speed: 3.6, wide: 1.3, k: 1.1 }); else for (let i = this._n(4, e.x, e.y, e.z); i > 0; i--) this._puff(e.x + S(0.8), e.y + 0.1, e.z + S(0.8), S(0.5), R(0.4, 1), S(0.5), 0.3, 0.8, 0.7, 0.5, e.y); },
  on_zap(e) { for (const q of e.pts) { this._spark(q[0] ?? q.x, q[1] ?? q.y, q[2] ?? q.z, 0, 0, 0, 0.7, 0.1, VOLT, 0.9, F.star); } },

  /** 建成、修塔、金币：都在塔顶给一点反馈 */
  on_built(e, m) {
    const S0 = m.siege, k = String(e.key), i = +(k.split(':')[1] || 0); let x = 0, z = 0, r = S0.half + 0.6; if (/^gun:|^up:/.test(k)) { const g = S0.gunAt(i); x = g.x; z = g.z; r = 1.5; } else if (/^fac/.test(k)) { const f = S0.facAt(i); x = f.x; z = f.z; r = 1.2; }
    this.stage.flash(x, 6, z, '#ffe0a0', 26, 10, 0.4); this._pillar(x, 4.6, z, r * 0.8, 3.4, 0.9, GOLD, 0.7); this._ringG(x, 4.64, z, 0.3, r, 0.7, GOLD, 0.9, 0.35); this._stars(x, 5.2, z, 20, 3.6, [GOLD, WHITE], 0.2, 2.5, 0.9);
  },
  on_fix(e, m) { const p = m.players[e.p]; this._stars(p.rx, (p.ry ?? p.y) + 0.6, p.rz, 6, 2.2, [GREEN, GOLD], 0.14, 1.8, 0.6); },
  on_used(e, m) { const p = m.players[e.p], y = p.ry ?? p.y; this._ringFlash(p, e.id === 'cocoa' ? AMBER : GOLD); this._stars(p.rx, y + 1, p.rz, 9, 2.6, [GOLD, WHITE], 0.16, 1.8, 0.6); },
  on_cleared(e, m) { for (const p of m.players) if (p.alive) { const y = p.ry ?? p.y; for (let i = 0; i < 10; i++) this._flake(p.rx + S(0.9), y + R(1.3, 2.8), p.rz + S(0.9), S(0.6), R(-0.3, 0.6), S(0.6), R(0.08, 0.15), R(1.4, 2.4), i % 2 ? GOLD : WHITE, 0.8, rnd() * 0.4); } this._ringG(0, 4.64, 0, 0.5, m.siege.half + 1.5, 0.9, GOLD, 0.8, 0.3); },
  on_fall(e, m) { for (let i = 0; i < 26; i++) { const a = rnd() * TAU, r = R(1, m.siege.half + 1.5); this._puff(Math.cos(a) * r, R(0.3, 5), Math.sin(a) * r, Math.cos(a) * R(1, 4), R(0.5, 3), Math.sin(a) * R(1, 4), 0.8, R(1.8, 3), R(1, 1.8), 0.9); } this.stage.flash(0, 4, 0, '#ff9a5a', 60, 18, 0.7); },

  _siege(dt, view, m) {
    if (dt <= 0) return; const S1 = m.siege;
    for (const p of m.players) if (p.alive && p.sg.helm && rnd() < dt * 6 * this.k) this._orbit(p.rx, p.ry + 0.2, p.rz, 0.95, R(0.6, 1.2), rnd() * TAU, 1.6, R(0.1, 0.16), 0.8, GOLD, 1, F.star, 0);
    const f = 1 - S1.tower.hp / S1.tower.hpMax; if (f > 0.5 && rnd() < dt * 14 * (f - 0.35) * this.k) { const a = rnd() * TAU, r = S1.half, x = Math.max(-r, Math.min(r, Math.cos(a) * r * 1.4)), z = Math.max(-r, Math.min(r, Math.sin(a) * r * 1.4)); const q = this._puff(x, R(1.5, 4.4), z, S(0.3), R(0.6, 1.4), S(0.3), 0.3, R(0.9, 1.6), R(1.2, 2), 0.4, -999, [0.42, 0.42, 0.48]); q.g = -0.5; }
    for (const t of S1.traps) { const k = TRAP_IDS[t.kind] ?? t.kind; if (k === 'ember' && rnd() < dt * 5 * this.k) this._spark(t.x + S(1.4), t.y + 0.1, t.z + S(1.4), S(0.2), R(0.8, 1.8), S(0.2), R(0.05, 0.11), R(0.5, 0.9), ORANGE, 1, F.star, -0.5, 0.6); else if (k === 'frost' && rnd() < dt * 1.6 * this.k) this._flake(t.x + S(1.3), t.y + 0.1, t.z + S(1.3), S(0.2), R(0.3, 0.7), S(0.2), R(0.05, 0.1), 1.1, ICE, 0.6); }
  },
};
