// 无尽抵御的热闹场面：转塔、三种炮塔开火、金币、捣蛋鬼登场、开波、塔顶落雪、塔角甩人、升级、守住一波的烟花。
// 混入 Fx.prototype。全部用 fx.js 里同一批粒子和光圈，不增加绘制调用；延迟的动作写在粒子的 delay 里。
// 只管好看，不影响胜负。人多怪多时 _thrift 会自动少撒一些，上限在 SHOW.budget。
import { TAU, clamp, lerp, wrapAngle } from '../../core/util.js';
import { MOBS, SHOW, SIDES, TOWER } from '../../data/siege.js';
import { F } from './common.js';

const rnd = Math.random, R = (a, b) => a + (b - a) * rnd(), S = (a) => (rnd() * 2 - 1) * a;
const GOLD = [2.6, 1.45, 0.42], ICE = [0.62, 1.05, 1.7], FROST = [1.0, 1.7, 2.7], ORANGE = [2.6, 0.95, 0.18], PURPLE = [1.25, 0.4, 2.4], WHITE = [0.95, 0.98, 1], LIME = [1.05, 2.3, 0.8], SMOKE = [0.34, 0.16, 0.46];
const PARTY = [[2.6, 0.5, 0.4], [0.5, 2.2, 0.7], [0.5, 1.1, 2.6], GOLD, [2.2, 0.6, 2.2], FROST], HEX = ['#ff8a70', '#8affa0', '#8ab4ff', '#ffd98a', '#ff9aff', '#c8ecff'];
const MINE = [0.55, 0.92, 1.25], HAIL = [0.8, 1.1, 1.45], MORTAR = [1.15, 1.9, 0.75];
const GEM = 1.9, CORNER = [[-1, -1], [1, -1], [1, 1], [-1, 1]], P = { x: 0, z: 0 }, MZ = { x: 0, y: 0, z: 0 };

export const siegeShow = {
  /** Fx.reset 时调用：这里的累加器、转速和待办都清空 */
  _showReset() { this.show = { a: null, c: 1, s: 0, rate: 0, on: false, snow: 0, spark: 0, lamp: 0, dust: 0, amb: 0, flow: 0, count: this.ps?.count || 0, late: [] }; },
  /** 塔身坐标 → 世界坐标，写进 P */
  _spun(x, z) { const q = this.show; P.x = x * q.c + z * q.s; P.z = z * q.c - x * q.s; return P; },
  /** 过一会儿再做（只给闪光这类不能带 delay 的用） */
  _later(wait, f) { const l = this.show.late; if (l.length < 40) l.push({ t: this.t + wait, f }); },
  /** 亮星：图集里的星星只有芯子是亮的，远处看着小，所以整体放大 */
  _gem(x, y, z, vx, vy, vz, size, life, c, a, f, g, k) { return this._spark(x, y, z, vx, vy, vz, size * GEM, life, c, a, f, g, k); },
  /** 人多怪多时少撒一些：按最近每秒写了多少颗粒子，返回 0.35 到 1 的系数 */
  _thrift(dt) {
    const q = this.show, n = this.ps.count; if (dt > 0) { q.flow += ((n - q.count) / dt - q.flow) * Math.min(1, dt * 2.5); q.count = n; }
    return clamp((SHOW.budget[this.stage.quality] ?? SHOW.budget.high) / Math.max(1, q.flow), 0.35, 1);
  },
  /** 雪弹颜色：炮塔按种类分，好认是谁家的火力；返回 null 表示照旧按人分 */
  _shotc(q, view) { return q.slot === 8 ? MORTAR : q.slot === 7 ? (q.owner === view.meId ? MINE : HAIL) : null; },

  // ---------- 每帧 ----------
  _show(dt, view, m) {
    const s = m.siege, q = this.show, a = s.rturn ?? s.turn; if (q.a === null) q.a = a; q.c = Math.cos(a); q.s = Math.sin(a);
    if (dt <= 0) return; q.rate += (wrapAngle(a - q.a) / dt - q.rate) * Math.min(1, dt * 10); q.a = a;
    for (let i = q.late.length - 1; i >= 0; i--) if (this.t >= q.late[i].t) { const o = q.late[i]; q.late.splice(i, 1); o.f(); }
    this._turning(dt, s, q); this._rays(dt, s); this._aura(dt, s, q);
  },

  /** 转塔：塔角犁起雪浪，滚轮在轨道上擦出火星，四角的灯笼拖出彩色流光，栏杆上的浮雪被甩出去 */
  _turning(dt, s, q) {
    const w = q.rate, v = Math.abs(w), h = s.half, r = h * Math.SQRT2;
    if (q.on ? v < 0.05 : v > 0.16) {   // 起步和刹住的那一下
      q.on = !q.on; const d = Math.sign(w) * (q.on ? -1 : 1);
      for (const [a, b] of CORNER) { const p = this._spun(a * h, b * h), x = p.x, z = p.z; for (let i = this._n(7, x, 0.3, z); i > 0; i--) this._puff(x, R(0.1, 0.4), z, z * d * R(0.2, 0.7) + S(0.6), R(0.5, 1.4), -x * d * R(0.2, 0.7) + S(0.6), 0.5, R(1.3, 2.1), R(0.6, 1.1), 0.85, 0); }
    }
    if (v < 0.05) return; const c = this.stage.camera.position, far = Math.hypot(c.x, c.y - 3, c.z), f = dt * v * this.k * (far > 55 ? 0.3 : 1);
    q.snow += f * 95; while (q.snow >= 1) {
      q.snow--; const [a, b] = CORNER[(rnd() * 4) | 0], p = this._spun(a * h, b * h), x = p.x, z = p.z, y = this._floor(x, 0.4, z), tx = z * w, tz = -x * w, ox = x / r, oz = z / r, o = R(0.4, 2.2), k = R(0.55, 1.05);
      if (rnd() < 0.42) this._puff(x + S(0.3), y + R(0.1, 0.35), z + S(0.3), tx * k + ox * o, R(0.6, 2), tz * k + oz * o, 0.35, R(1, 1.9), R(0.55, 1.05), 0.85, y);
      else this._spray(x + S(0.25), y + 0.15, z + S(0.25), tx * k * 1.2 + ox * o * 1.3, R(1.4, 3.6), tz * k * 1.2 + oz * o * 1.3, 0.2, R(0.75, 1.35), R(0.45, 0.8), 1, y);
    }
    if (v > 0.3) {
      q.spark += f * 44; while (q.spark >= 1) {
        q.spark--; const [a, b] = CORNER[(rnd() * 4) | 0], p = this._spun(a * (h - 0.12), b * (h - 0.12)), x = p.x, z = p.z, tx = z * w, tz = -x * w, k = R(0.2, 0.75);
        const e = this._gem(x, 0.14, z, -tx * k + S(0.9), R(0.9, 3), -tz * k + S(0.9), R(0.1, 0.19), R(0.35, 0.7), rnd() < 0.6 ? GOLD : ORANGE, 1, F.star, 9, 0.4); e.floor = 0; e.hit = 1e3;
      }
    }
    for (let i = 0; i < 4; i++) { const g = h - 0.55, p = this._spun(CORNER[i][0] * g, CORNER[i][1] * g), c = PARTY[i]; this.sp.put(p.x, TOWER.y + 0.78 + Math.min(6, s.tower.lv) * 0.08, p.z, 2.4, F.glow, c[0], c[1], c[2], Math.min(0.6, v * 0.8)); }
    // 灯笼的流光：按走过的路程点亮，与帧率无关
    const step = 0.17 / Math.max(0.45, this.k); q.lamp += v * r * dt; if (q.lamp >= step) {
      q.lamp %= step; const g = h - 0.55, y = TOWER.y + 0.78 + Math.min(6, s.tower.lv) * 0.08;
      for (let i = 0; i < 4; i++) { const p = this._spun(CORNER[i][0] * g, CORNER[i][1] * g), e = this._spark(p.x, y, p.z, 0, 0, 0, 1.05, 1.15, PARTY[i], Math.min(1, 0.65 + 0.4 * v), F.glow, 0, 0); e.s1 = 0.4; e.spin = 0; if (rnd() < 0.2) this._gem(p.x, y + S(0.1), p.z, S(0.4), R(-0.6, 0.2), S(0.4), 0.16, R(0.5, 0.9), PARTY[i], 1, F.star, 1.2, 1); }
    }
    q.dust += f * 22; while (q.dust >= 1) {
      q.dust--; const D = SIDES[(rnd() * 4) | 0], t = S(h), p = this._spun(D.x * h - D.z * t, D.z * h + D.x * t), x = p.x, z = p.z, l = Math.hypot(x, z), o = R(0.2, 1.4), k = R(0.35, 0.8), y = TOWER.y + R(0.1, 1.05);
      if (rnd() < 0.55) this._spray(x, y, z, z * w * k + (x / l) * o, R(-0.2, 0.9), -x * w * k + (z / l) * o, 0.1, R(0.35, 0.65), R(0.5, 0.9), 0.8, -999, F.dust).g = 2.6; else this._flake(x, y, z, z * w * k + (x / l) * o, R(0, 0.8), -x * w * k + (z / l) * o, R(0.05, 0.1), R(0.9, 1.6), WHITE, 0.45);
    }
  },

  /** 极光射线：炮口聚拢冷光，光柱沿途飘冰晶，打到的地方迸出碎冰和寒雾 */
  _rays(dt, s) {
    for (const g of s.guns) {
      if (g.kind !== 'beam' || !g.on) continue; const T = this.sv?.tips?.[g.id], a = this.sv?.muzzle(g.id, MZ); if (!T || !T.n || !a) continue; const f = dt * this.k * (0.8 + 0.12 * g.lv), x = T[0], y = T[1], z = T[2], dx = a.x - x, dy = a.y - y, dz = a.z - z, d = Math.hypot(dx, dy, dz) || 1;
      if (rnd() < f * 15) this._shard(x, y, z, dx / d, dy / d + 0.5, dz / d, 3.4, R(0.07, 0.15)).glow = 0.8;
      if (rnd() < f * 9) { const e = this._puff(x + S(0.25), y + S(0.25), z + S(0.25), S(0.9), R(0.2, 1), S(0.9), 0.3, R(0.8, 1.3), R(0.5, 0.9), 0.45, -999, [0.75, 0.95, 1.2]); e.f = F.haze + (rnd() < 0.5 ? 0 : 1); e.g = -0.3; }
      if (rnd() < f * 22) this._gem(x, y, z, S(3.4), R(-0.4, 3.2), S(3.4), R(0.12, 0.24), R(0.25, 0.5), rnd() < 0.7 ? FROST : PURPLE, 1, F.star, 4, 1.6);
      for (let i = 1; i < T.n; i++) if (rnd() < f * 9) this._gem(T[i * 3], T[i * 3 + 1], T[i * 3 + 2], S(2.4), R(0, 2.2), S(2.4), R(0.12, 0.2), R(0.2, 0.4), FROST, 1, F.star, 3, 1.6);
      if (rnd() < f * 18) { const u = R(0, TAU), e = R(-1, 1), c = Math.sqrt(1 - e * e) * 0.7, ox = Math.cos(u) * c, oy = e * 0.7, oz = Math.sin(u) * c, L = 0.26; this._gem(a.x + ox, a.y + oy, a.z + oz, -ox / L, -oy / L, -oz / L, 0.13, L, FROST, 1, F.star, 0, 0); }
      if (rnd() < f * 13) { const u = R(0.05, 0.95); this._flake(lerp(a.x, x, u) + S(0.15), lerp(a.y, y, u) + S(0.15), lerp(a.z, z, u) + S(0.15), S(0.6), R(-0.2, 0.5), S(0.6), R(0.06, 0.12), R(0.6, 1.1), FROST, 0.9); }
    }
  },

  /** 塔越高级越亮：栏杆上零星的闪光，7 级以后有金光绕塔上升 */
  _aura(dt, s, q) {
    const lv = s.tower.lv, h = s.half; q.amb += dt * this.k * (1 + Math.min(lv, 6) * 0.35 + Math.min(10, Math.max(0, lv - 6)) * 0.9); while (q.amb >= 1) {
      q.amb--; if (lv > 6 && rnd() < 0.6) { this._orbit(0, R(0.2, 1.5), 0, h * Math.SQRT2 + R(0.3, 0.8), R(0.9, 1.7), rnd() * TAU, R(0.5, 0.9) * (q.rate > 0 ? -1 : 1), R(0.23, 0.42), R(2, 3), rnd() < 0.75 ? GOLD : FROST, 1, F.star, 0); continue; }
      const D = SIDES[(rnd() * 4) | 0], t = S(h), p = this._spun(D.x * h - D.z * t, D.z * h + D.x * t); this._gem(p.x, TOWER.y + TOWER.rail + R(0, 0.35), p.z, 0, 0.15, 0, R(0.14, 0.26), R(0.35, 0.6), PARTY[(rnd() * PARTY.length) | 0], 0.9);
    }
  },

  // ---------- 炮塔 ----------
  on_gunFire(e, m, view) {
    const v = Math.hypot(e.vx, e.vy, e.vz) || 1, dx = e.vx / v, dy = e.vy / v, dz = e.vz / v, mine = e.p === view.meId; if (e.slot === 8) this._mortar(e, dx, dy, dz, mine); else this._hail(e, dx, dy, dz, mine);
  },
  /** 冰雹机炮：冰蓝的星形火光，一侧往外蹦冰碴 */
  _hail(e, dx, dy, dz, mine) {
    const { x, y, z } = e, a = mine ? 0.35 : 0.6; if (rnd() < 0.3) this.stage.flash(x, y, z, '#cfe6ff', 6, 4.5, 0.06);
    const s = this._spark(x + dx * 0.1, y + dy * 0.1, z + dz * 0.1, 0, 0, 0, mine ? 0.7 : 1.15, 0.06, FROST, 0.95, F.star); s.s1 = s.s0;
    for (let i = this._n(1.1, x, y, z); i > 0; i--) { const sp = R(1.5, 4); this._puff(x + dx * 0.15, y, z + dz * 0.15, dx * sp + S(0.5), dy * sp + R(0, 0.8), dz * sp + S(0.5), 0.1, R(0.2, 0.36), R(0.25, 0.45), a); }
    for (let i = this._n(1.1, x, y, z); i > 0; i--) this._spray(x, y, z, dx * R(4, 10) + S(1.5), dy * 7 + S(1.5), dz * R(4, 10) + S(1.5), 0.08, R(0.25, 0.5), 0.28, 0.85, -999, F.dust);
    for (let i = this._n(0.6, x, y, z); i > 0; i--) { const q = this._shard(x - dx * 0.95, y - dy * 0.95 + 0.12, z - dz * 0.95, -dz * 0.8, 0.7, dx * 0.8, 2.5, R(0.07, 0.11)); q.glow = 0.6; }
  },
  /** 雪球臼炮：炮口吐出一个烟圈，火光往前喷，彩星四溅 */
  _mortar(e, dx, dy, dz, mine) {
    const { x, y, z } = e, a = mine ? 0.45 : 0.75; this.stage.flash(x, y, z, '#dcffc8', 18, 8, 0.14); this._spark(x, y, z, 0, 0, 0, 1.3, 0.1, [2.0, 2.6, 1.6], 0.85, F.glow);
    const h = Math.hypot(dx, dz) || 1, rx = -dz / h, rz = dx / h, ux = -rz * dy, uy = rz * dx - rx * dz, uz = rx * dy, o = this._spark(x + dx * 0.3, y + dy * 0.3, z + dz * 0.3, dx * 2, dy * 2, dz * 2, 0.5, 0.3, LIME, 0.7, F.softring); o.s1 = 2.6; o.spin = 0;
    for (let i = 0, n = this._n(16, x, y, z); i < n; i++) { const t = (i / n) * TAU, c = Math.cos(t), s = Math.sin(t), px = rx * c + ux * s, py = uy * s, pz = rz * c + uz * s, q = this._puff(x + px * 0.25, y + py * 0.25, z + pz * 0.25, dx * 5 + px * 3.4, dy * 5 + py * 3.4, dz * 5 + pz * 3.4, 0.16, R(0.5, 0.75), R(0.5, 0.8), a); q.k = 2.8; }
    for (let i = this._n(6, x, y, z); i > 0; i--) { const sp = R(3, 9); this._puff(x + dx * 0.15, y, z + dz * 0.15, dx * sp + S(1), dy * sp + S(0.8), dz * sp + S(1), 0.12, R(0.5, 0.9), R(0.25, 0.5), a); }
    for (let i = this._n(9, x, y, z); i > 0; i--) { const sp = R(3, 9); this._gem(x, y, z, dx * sp + S(2), dy * sp + S(2) + 0.6, dz * sp + S(2), R(0.12, 0.22), R(0.35, 0.7), i & 1 ? LIME : GOLD, 1, F.star, 8, 0.9); }
  },
  /** 臼炮落地：在大爆炸之外加一圈绿金色的光和彩星 */
  _mortarHit(e, fl, low) {
    const { x, y, z, r } = e; if (low) { this._ringG(x, fl, z, 0.5, r * 1.15, 0.55, LIME, 0.95, 0.5); this._ringG(x, fl, z, 0.2, r * 0.7, 0.4, GOLD, 0.8, 0.3, 0.09); }
    for (let i = this._n(20, x, y, z); i > 0; i--) { const a = rnd() * TAU, sp = R(2.5, 7.5); this._gem(x, y + 0.3, z, Math.cos(a) * sp, R(3, 9), Math.sin(a) * sp, R(0.16, 0.3), R(0.6, 1.1), i % 3 ? LIME : GOLD, 1, F.star, 11, 0.7); }
  },

  // ---------- 捣蛋鬼 ----------
  /** 登场：紫色光圈张开，火星打着旋往外散，人从雾里钻出来 */
  on_mobSpawn(e) {
    const T = MOBS[e.kind], s = T.size; if (T.boss) { this._bossIn(e, T); return; } const y = e.y + 0.9 * s, a = this._spark(e.x, y, e.z, 0, 0, 0, 0.5 * s, 0.55, PURPLE, 0.9, F.softring, 0, 0); a.s1 = 2.7 * s; a.spin = 3;
    this._spark(e.x, y, e.z, 0, 0, 0, 2.6 * s, 0.35, PURPLE, 0.55, F.glow);
    for (let i = this._n(6, e.x, y, e.z); i > 0; i--) this._orbit(e.x, e.y + 0.1, e.z, 0.25, R(1.2, 2.6), rnd() * TAU, R(4, 7), R(0.3, 0.5), R(0.5, 0.95), i & 1 ? ORANGE : PURPLE, 1, F.star, 1.2);
    if (!T.air) for (let i = this._n(4 * s, e.x, y, e.z); i > 0; i--) { const u = rnd() * TAU; this._puff(e.x + Math.cos(u) * 0.3, e.y + 0.2, e.z + Math.sin(u) * 0.3, Math.cos(u) * 1.4, R(0.5, 1.6), Math.sin(u) * 1.4, 0.3 * s, 0.9 * s, R(0.5, 0.9), 0.7, e.y, SMOKE); }
  },
  /** 巨人和飞艇：光柱冲天，震开一圈雪，老远就看得见 */
  _bossIn(e, T) {
    const fl = this._floor(e.x, T.air ? 0.4 : e.y + 0.3, e.z), y = T.air ? e.y + 1.5 : e.y + 0.9 * T.size; this.stage.flash(e.x, y, e.z, '#b98aff', 70, 24, 0.9); this._pillar(e.x, fl, e.z, 2.6, 24, 2.6, PURPLE, 1); this._pillar(e.x, fl, e.z, 1.2, 30, 2, ORANGE, 0.9);
    this._ringG(e.x, fl, e.z, 0.5, 12, 1.2, PURPLE, 1, 1.1); this._ringG(e.x, fl, e.z, 0.5, 8, 1, ORANGE, 1, 0.6, 0.2); if (!T.air) this.waves.add(0, e.x, fl, e.z, 0.6, 9, 1.7, 1.1, 0.95, 0.98, 1, 1.1, 0, 2.4);
    for (let i = 0; i < 3; i++) { const q = this._spark(e.x, y, e.z, 0, 0, 0, 1, 0.8, i & 1 ? ORANGE : PURPLE, 0.9, F.softring, 0, 0); q.s1 = 9 - i; q.delay = i * 0.16; }
    for (let i = this._n(46, e.x, y, e.z); i > 0; i--) { const q = this._orbit(e.x, fl, e.z, R(1, 3), R(3, 9), rnd() * TAU, R(1.5, 3.5), R(0.55, 1), R(1.1, 2.2), i & 1 ? ORANGE : PURPLE, 1, F.star, R(-0.3, 1)); q.delay = R(0, 0.7); }
    for (let i = this._n(18, e.x, y, e.z); i > 0; i--) { const a = rnd() * TAU, sp = R(3, 9), b = T.air ? y : fl + 0.4; this._puff(e.x + Math.cos(a), b, e.z + Math.sin(a), Math.cos(a) * sp, R(0.6, 2.6), Math.sin(a) * sp, 0.8, R(1.6, 2.8), R(0.8, 1.4), 0.85, T.air ? -999 : fl, i & 1 ? SMOKE : WHITE); }
  },
  /** 金币：从倒下的地方跳起来，飞向赚到它的人 */
  _coins(e, T, m, view) {
    const y = e.y + 0.8 * T.size, L = m.players; if (T.boss) { for (const p of L) if (p.alive && !p.gone) this._pay(e.x, y, e.z, p, p.id === view.meId ? 12 : 4, 1.4, m, view); return; }
    if (e.by >= 0) { if (L[e.by]) this._pay(e.x, y, e.z, L[e.by], 2 + Math.min(3, (T.coin / 9) | 0), 0.35, m, view); } else if (view.me) this._pay(e.x, y, e.z, view.me, 1, 0.3, m, view);
  },
  _pay(x, y, z, p, n, wide, m, view) {
    if (!p.alive || p.gone) return; const mine = p.id === view.meId, X = p.rx ?? p.x, Y = (p.ry ?? p.y) + 0.95, Z = p.rz ?? p.z, w = m.siege.on(p) ? this.show.rate : 0; n = Math.max(1, Math.round(n * this.k));
    for (let i = 0; i < n; i++) {
      const wait = i * 0.055, t = 0.6 + Math.hypot(X - x, Z - z) * 0.014 + R(0, 0.12), a = w * (t + wait), c = Math.cos(a), s = Math.sin(a), tx = X * c + Z * s, tz = Z * c - X * s, ox = x + S(wide), oy = y + R(0, wide), oz = z + S(wide), g = 17;
      const q = this._gem(ox, oy, oz, (tx - ox) / t, (Y - oy) / t + g * t * 0.5, (tz - oz) / t, i & 1 ? 0.3 : 0.24, t, GOLD, 1, i & 1 ? F.star : F.disc, g, 0); q.s1 = q.s0 * 0.75; q.delay = wait; q.spin = R(4, 8);
      if (mine) { const u = this._gem(tx, Y + 0.15, tz, 0, 0.9, 0, 0.42, 0.24, GOLD, 0.85, F.star); u.delay = t + wait - 0.08; }
    }
  },

  // ---------- 塔 ----------
  /** 塔角甩人：顺着转动方向的一道弧光，雪和星星跟着飞 */
  on_fling(e) {
    const r = Math.hypot(e.x, e.z) || 1, tx = (e.z / r) * e.s, tz = (-e.x / r) * e.s, ox = e.x / r, oz = e.z / r, y = e.y + 0.7;
    for (let i = this._n(6, e.x, y, e.z); i > 0; i--) { const sp = R(7, 14), q = this._spark(e.x - tx * 0.6 + S(0.3), y + S(0.5), e.z - tz * 0.6 + S(0.3), tx * sp + ox * 3, R(0.5, 2.5), tz * sp + oz * 3, R(0.4, 0.65), R(0.18, 0.34), i & 1 ? WHITE : FROST, 0.95, F.streak, 2, 2); q.stretch = 0.32; q.s1 = q.s0 * 0.5; }
    this._burst(e.x, y, e.z, tx * 0.8 + ox * 0.4, 0.6, tz * 0.8 + oz * 0.4, { puffs: 6, sprays: 7, chunks: 6, speed: 6, wide: 0.8, k: 1.4 }); this._stars(e.x, y, e.z, 9, 5, [GOLD, WHITE], 0.4, 2.6, 0.8);
    const q = this._spark(e.x, y, e.z, 0, 0, 0, 0.4, 0.22, WHITE, 0.7, F.softring); q.s1 = 2; q.spin = 0;
  },
  /** 塔顶落雪：四面的积雪一起滑下来，落地震开一圈寒气 */
  on_slide(e, m) {
    const h = m.siege.half + 0.25, y = TOWER.y - 0.2, r = e.r, T = 0.42; this.stage.flash(0, y, 0, '#dff0ff', 40, r + 6, 0.4); this._later(T, () => this.stage.flash(0, 1, 0, '#bfe4ff', 70, r + 9, 0.6));
    for (let i = this._n(60, 0, y, 0); i > 0; i--) {
      const D = SIDES[i & 3], t = S(h), p = this._spun(D.x * h - D.z * t, D.z * h + D.x * t), x = p.x, z = p.z, l = Math.hypot(x, z), o = R(1, 3.6), ox = (x / l) * o, oz = (z / l) * o;
      if (i % 3) { const q = this._puff(x, y + R(-0.3, 0.5), z, ox, R(-5, -1), oz, 0.6, R(1.4, 2.2), R(0.7, 1.05), 0.95, 0); q.g = 9; q.k = 0.9; q.delay = R(0, 0.12); } else { const q = this._spray(x, y, z, ox * 1.4, R(-3, 0.5), oz * 1.4, 0.4, R(0.9, 1.5), R(0.6, 0.9), 1, 0); q.g = 12; q.delay = R(0, 0.15); }
      if (i & 1) this._chunk(x, y + S(0.3), z, ox * 1.5, R(-2, 1), oz * 1.5, R(0.06, 0.16), 0);
    }
    this.waves.add(0, 0, 0, 0, h, r, 2.1, 0.95, 0.95, 0.98, 1, 1.2, 0, 2.8, T); this._ringG(0, 0, 0, h, r + 0.6, 0.7, FROST, 1, 1, T); this._ringG(0, 0, 0, h, r * 0.8, 0.6, WHITE, 0.8, 0.4, T + 0.12);
    for (let i = this._n(34, 0, 2, 0); i > 0; i--) { const a = rnd() * TAU, c = Math.cos(a), s = Math.sin(a), sp = R(5, 13), q = this._puff(c * h, R(0.2, 0.7), s * h, c * sp, R(0.4, 2.4), s * sp, 0.7, R(1.6, 2.6), R(0.7, 1.2), 0.9, 0); q.delay = T + R(0, 0.1); }
    for (let i = this._n(26, 0, 2, 0); i > 0; i--) { const a = rnd() * TAU, c = Math.cos(a), s = Math.sin(a), d = R(h, r), q = this._shard(c * d, 0.3, s * d, c * 0.5, 0.9, s * 0.5, 6, R(0.12, 0.26)); q.glow = 0.9; q.delay = T + (d - h) * 0.05; }
    for (let i = this._n(40, 0, 4, 0); i > 0; i--) { const a = rnd() * TAU, d = R(h, r + 1), q = this._flake(Math.cos(a) * d, R(1.5, 5), Math.sin(a) * d, S(0.5), R(-0.8, 0.1), S(0.5), R(0.09, 0.17), R(1.8, 3.2), i % 3 ? WHITE : FROST, 0.7, T + R(0, 0.5)); q.floor = 0; }
  },
  /** 开波：来犯的方向升起紫色光柱，塔下荡开一圈警示光 */
  on_wave(e, m) {
    const L = e.dirs || [], n = L.length > 2 ? 2 : 3; this._ringG(0, 0.02, 0, m.siege.half + 0.5, m.siege.half + 14, 1.3, ORANGE, 0.9, 0.9);
    for (const d of L) {
      const D = SIDES[d]; if (!D) continue; for (let i = 0; i < n; i++) {
        const o = (i - (n - 1) / 2) * 7, x = D.x * 25 - D.z * o, z = D.z * 25 + D.x * o, y = this._floor(x, 1, z), c = i & 1 ? ORANGE : PURPLE; this.waves.add(1, x, y, z, 1.3, 1.7, 17, 1.9, c[0] * 0.3, c[1] * 0.3, c[2] * 0.3, 0.95, 1, 1, i * 0.14);
        for (let j = this._n(12, x, y, z); j > 0; j--) { const q = this._orbit(x, y, z, R(0.4, 1.5), R(3, 8), rnd() * TAU, R(1.5, 4), R(0.5, 0.9), R(0.9, 1.8), j & 1 ? ORANGE : PURPLE, 1, F.star, 0.3); q.delay = i * 0.14 + R(0, 0.5); }
      }
    }
  },
  /** 升级或扩建塔身：金光绕着塔盘旋而上，天上放两朵烟花 */
  _towerUp(m) {
    const h = m.siege.half, r = h * Math.SQRT2 + 0.6; this._ringG(0, 0.02, 0, h, h + 10, 1.1, GOLD, 1, 1.2); this._pillar(0, 0, 0, r, 13, 1.5, GOLD, 0.7); this._later(0.35, () => this.stage.flash(0, 7, 0, '#ffe3a0', 60, 20, 0.6));
    for (let i = 0, n = this._n(64, 0, 4, 0); i < n; i++) { const u = i / n, q = this._orbit(0, 0.2, 0, r + S(0.2), R(4.4, 5.2), (i & 1 ? 0 : Math.PI) + u * 5, 3, R(0.53, 0.84), R(1.5, 2), i % 4 ? GOLD : WHITE, 1, F.star, -0.4); q.delay = u * 0.9; }
    for (let i = 0; i < 2; i++) this._rocket(i ? 6 : -6, TOWER.y + R(10, 13), i ? -5 : 5, 0.5 + i * 0.35, 3, 5, i * 2);
  },

  /** 守住一波：正对着镜头的天上放烟花，逢五更多，逢十最多 */
  on_cleared(e, m) {
    for (const p of m.players) if (p.alive && !p.gone) { const y = p.ry ?? p.y; for (let i = this._n(10, p.rx, y, p.rz); i > 0; i--) this._flake(p.rx + S(0.9), y + R(1.3, 2.8), p.rz + S(0.9), S(0.6), R(-0.3, 0.6), S(0.6), R(0.08, 0.15), R(1.4, 2.4), i % 2 ? GOLD : WHITE, 0.8, rnd() * 0.4); }
    this._ringG(0, 4.64, 0, 0.5, m.siege.half + 1.5, 0.9, GOLD, 0.8, 0.3);
    const n = SHOW.fireworks(e.n); for (let i = 0; i < n; i++) this._later(i * SHOW.gap, () => this._skyshot(i, n));
  },
  /** 在镜头此刻正对着的天上放一枚；轮到它升空时才定位置，玩家转头也看得见 */
  _skyshot(i, n) {
    const c = this.stage.camera, M = c.matrixWorld.elements, yaw = Math.atan2(-M[8], -M[10]), up = clamp(Math.asin(clamp(-M[9], -1, 1)) + 0.24, 0.14, 0.62), a = yaw + (i & 1 ? 1 : -1) * R(0.06, 0.42 + n * 0.02), d = R(17, 26), y = Math.max(TOWER.y + 6, c.position.y + d * Math.tan(up + S(0.12))), k = (rnd() * PARTY.length) | 0;
    this._rocket(c.position.x + Math.sin(a) * d, y, c.position.z + Math.cos(a) * d, R(0, 0.12), k, (k + 1 + ((rnd() * 4) | 0)) % PARTY.length, i === n - 1 && n > 4 ? 1 : (rnd() * 4) | 0);
  },

  // ---------- 烟花 ----------
  /** 一枚烟花：先拖着金线升空，再炸开。kind：0 圆球，1 雪花，2 双层，3 垂柳 */
  _rocket(x, y, z, wait, ci, cj, kind) {
    const T = SHOW.rise, H = 9, y0 = y - H, v0 = (2 * H) / T, g = v0 / T, at = wait + T, c = PARTY[ci], c2 = PARTY[cj], K = 1.7;
    const add = (vx, vy, vz, size, life, col, grav = 2.4, k = K) => { const q = this._gem(x, y, z, vx, vy, vz, size, life, col, 1, F.star, grav, k); q.s1 = size * 0.28; q.delay = at; return q; };
    this._gem(x, y0, z, 0, v0, 0, 0.5, T, GOLD, 1, F.star, g, 0).delay = wait;
    for (let i = 0, n = this._n(11, x, y, z); i < n; i++) { const t = (T * i) / n; this._gem(x + S(0.1), y0 + v0 * t - 0.5 * g * t * t, z + S(0.1), S(0.4), R(-1.2, 0), S(0.4), R(0.18, 0.3), R(0.35, 0.6), GOLD, 0.9, F.star, 1.5, 0.8).delay = wait + t; }
    const b = this._spark(x, y, z, 0, 0, 0, 9, 0.26, c, 0.5, F.glow); b.delay = at; const w = this._spark(x, y, z, 0, 0, 0, 5, 0.14, [2.4, 2.4, 2.4], 0.9, F.star); w.delay = at; this._later(at, () => this.stage.flash(x, y, z, HEX[ci], 46, 28, 0.35));
    if (kind === 1) {   // 正对镜头的六角雪花：所有光点用同一个阻力，散开后形状不变
      const M = this.stage.camera.matrixWorld.elements, rx = M[0], ry = M[1], rz = M[2], ux = M[4], uy = M[5], uz = M[6], put = (a, b2, col, s) => { const sp = 13; add((rx * a + ux * b2) * sp, (ry * a + uy * b2) * sp, (rz * a + uz * b2) * sp, s, R(1.35, 1.6), col, 1.6); }, lean = this.k < 0.6;
      for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU + Math.PI / 6, ca = Math.cos(a), sa = Math.sin(a); for (const r of lean ? [0.4, 0.7, 1] : [0.22, 0.4, 0.55, 0.7, 0.85, 1]) put(ca * r, sa * r, c, 0.75); for (const [r, l] of lean ? [[0.62, 0.3]] : [[0.5, 0.17], [0.62, 0.32], [0.82, 0.18]]) for (const q of [-1, 1]) { const t = a + q * 1.05; put(ca * r + Math.cos(t) * l, sa * r + Math.sin(t) * l, c2, 0.62); } } return;
    }
    const ball = (n, sp, col, size, life, grav, tail = 0.07) => { for (let i = this._n(n, x, y, z); i > 0; i--) { const u = S(1), a = rnd() * TAU, r = Math.sqrt(1 - u * u), v = sp * R(0.88, 1.06); add(Math.cos(a) * r * v, u * v, Math.sin(a) * r * v, size, life * R(0.8, 1.15), col, grav).stretch = tail; } };
    if (kind === 3) { ball(46, 10, GOLD, 0.75, 2.3, 4.2, 0.16); ball(12, 4.5, c, 0.6, 1.4, 3); } else if (kind === 2) { ball(42, 12, c, 0.78, 1.3, 2.4); ball(22, 6, c2, 0.72, 1.3, 2.4); } else ball(58, 11.5, c, 0.78, 1.45, 2.4);
    for (let i = this._n(12, x, y, z); i > 0; i--) { const u = S(1), a = rnd() * TAU, r = Math.sqrt(1 - u * u) * R(2.5, 6); this._gem(x + Math.cos(a) * r, y + u * 5 - 0.8, z + Math.sin(a) * r, 0, -0.6, 0, R(0.6, 1), R(0.14, 0.24), i & 1 ? WHITE : c2, 1, F.star).delay = at + R(0.5, 1.25); }
  },
};
