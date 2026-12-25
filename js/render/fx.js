// 特效总管：弹道、命中、爆炸、收集、升级、击倒、环境小动静。
// 所有特效共 8 次绘制：雪块 / 弹体 / 贴花 / 雪浪 / 拖尾 / 粒子 / 每帧精灵 / 落点圈。
import * as THREE from 'three';
import { TEAMS, armOf, TICK } from '../config.js';
import { clamp, lerp, TAU } from '../core/util.js';
import { F, FXU } from './fx/common.js';
import { particleMaterial, Particles, Sprites } from './fx/particles.js';
import { Chunks } from './fx/chunks.js';
import { Shots } from './fx/shots.js';
import { Decals, Waves, Marker } from './fx/decals.js';
import { xmasFx } from './fx/xmas.js';
import { siegeFx } from './fx/siege.js';
import { siegeShow } from './fx/siege-show.js';

const rnd = Math.random;
const R = (a, b) => a + (b - a) * rnd();
const S = (a) => (rnd() * 2 - 1) * a;
const GOLD = [2.6, 1.45, 0.42], ICE = [0.62, 1.05, 1.7], WHITE = [0.95, 0.98, 1];
const SURF_SNOW = { snow: 1, road: 0.35, stone: 0.3, wood: 0.4, ice: 0.25 };
/** 无尽抵御里炮塔和捣蛋鬼的雪球（7 以上）借用哪种武器的外观 */
const LOOK = [0, 1, 2, 3, 4, 5, 6, 2, 3, 2, 0, 3];
const V = { x: 0, y: 0, z: 0 }, B = { ax: 1, ay: 0, az: 0, bx: 0, by: 0, bz: 1 };

/** 由法线求切向基，写入 B */
function basis(nx, ny, nz) {
  let ux = 0, uy = 1, uz = 0; if (Math.abs(ny) > 0.9) { ux = 1; uy = 0; }
  let ax = uy * nz - uz * ny, ay = uz * nx - ux * nz, az = ux * ny - uy * nx; const l = Math.hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
  B.ax = ax; B.ay = ay; B.az = az; B.bx = ny * az - nz * ay; B.by = nz * ax - nx * az; B.bz = nx * ay - ny * ax;
}

export class Fx {
  constructor(stage, world) {
    this.stage = stage; this.world = world; this.t = 0; this.load_ = 0; this.k = 1;
    this.tracks = new Map(); this.free = []; this.ghosts = []; this.pocks = []; this.pst = []; this.tint = [];
    this.fixedStep = 0; this.dots = 0; this.amb = 0; this.aimK = 0;
  }

  async load(progress) {
    progress?.(0.1);
    const tex = await new THREE.TextureLoader().loadAsync(new URL('../../assets/fx/atlas.webp', import.meta.url).href);
    tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 2; tex.premultiplyAlpha = false;
    FXU.uMap.value = tex; progress?.(0.6);
    const sc = this.stage.scene, mat = particleMaterial();
    this.chunks = new Chunks(sc, 640); this.shots = new Shots(sc, 96); this.decals = new Decals(sc, 320); this.waves = new Waves(sc, 24);
    this.ps = new Particles(sc, mat, 3072); this.sp = new Sprites(sc, mat, 160); this.marker = new Marker(sc);
    this.systems = [this.chunks, this.decals, this.waves, this.ps];
    this.reset(); progress?.(1);
  }

  reset() {
    if (!this.ps) return;
    this.t = 0; this.load_ = 0; for (const s of this.systems) { s.clear(); s.now = 0; }
    this.shots.clear(); this.sp.clear(); this.marker.mesh.visible = false; this.tracks.clear(); this.ghosts.length = 0; this.pocks.length = 0; this.pst.length = 0; this.tint.length = 0; this.aimK = 0; this._showReset();
    FXU.uTime.value = 0;
  }

  // ---------- 小工具 ----------
  /** 按画质与距离缩减数量；0 表示直接跳过 */
  _n(n, x, y, z) {
    const c = this.stage.camera.position, d = Math.hypot(x - c.x, y - c.y, z - c.z);
    const v = n * this.k * (d > 55 ? 0.25 : d > 28 ? 0.55 : 1), i = Math.floor(v); return i + (rnd() < v - i ? 1 : 0);
  }
  _floor(x, y, z) { return this.world.floorAt(x, z, 0.05, y + 0.2); }
  /** 雪雾团。dens 控制整体浓度，画面雾量过大时自动变淡 */
  _puff(x, y, z, vx, vy, vz, s0, s1, life, a, floor = -999, col = WHITE) {
    const s = this.ps.begin(); s.x = x; s.y = y; s.z = z; s.vx = vx; s.vy = vy; s.vz = vz; s.s0 = s0; s.s1 = s1; s.life = life; s.a = a / (1 + this.load_ * 0.005); s.f = F.puff + ((rnd() * 6) | 0);
    s.rot = rnd() * TAU; s.spin = S(1.1); s.k = 3.4; s.g = 0.5; s.floor = floor; s.erode = 0.92; s.soft = 0.42; s.fin = 0.03; s.r = col[0]; s.gr = col[1]; s.b = col[2];
    this.load_ += s1 * s1 * 0.8; return s;
  }
  /** 雪粒：一张图里几十颗，便宜又细碎 */
  _spray(x, y, z, vx, vy, vz, s0, s1, life, a, floor, f = F.spray) {
    const s = this.ps.begin(); s.x = x; s.y = y; s.z = z; s.vx = vx; s.vy = vy; s.vz = vz; s.s0 = s0; s.s1 = s1; s.life = life; s.a = a; s.f = f + (f === F.spray ? (rnd() * 2) | 0 : 0);
    s.rot = rnd() * TAU; s.spin = S(2); s.k = 1.5; s.g = 7; s.floor = floor; s.erode = 0.85; s.soft = 0.2; return s;
  }
  _spark(x, y, z, vx, vy, vz, size, life, c, a = 1, f = F.star, g = 0, k = 2) {
    const s = this.ps.begin(); s.x = x; s.y = y; s.z = z; s.vx = vx; s.vy = vy; s.vz = vz; s.s0 = size; s.s1 = size * 0.3; s.life = life; s.a = a; s.f = f; s.rot = rnd() * TAU; s.spin = S(3); s.k = k; s.g = g;
    s.r = c[0]; s.gr = c[1]; s.b = c[2]; s.glow = 1; s.erode = 0; s.soft = 0.85; return s;
  }
  _flake(x, y, z, vx, vy, vz, size, life, c, glow = 0.35, delay = 0) {
    const s = this.ps.begin(); s.x = x; s.y = y; s.z = z; s.vx = vx; s.vy = vy; s.vz = vz; s.s0 = size; s.s1 = size * 0.9; s.life = life; s.f = F.flake + ((rnd() * 3) | 0); s.rot = rnd() * TAU; s.spin = S(3); s.k = 1.6; s.g = 0.9; s.sway = 0.1;
    s.r = c[0]; s.gr = c[1]; s.b = c[2]; s.glow = glow; s.erode = 0; s.soft = 0.6; s.fin = 0.08; s.delay = delay; return s;
  }
  /** 从命中点沿法线锥形喷出 */
  _burst(x, y, z, nx, ny, nz, o) {
    basis(nx, ny, nz); const fl = this._floor(x + nx * 0.1, y, z + nz * 0.1), k = o.k ?? 1;
    for (let i = this._n(o.puffs, x, y, z); i > 0; i--) { const a = rnd() * TAU, w = R(0.2, 1) * o.wide, sp = R(0.5, 1) * o.speed; const c = Math.cos(a) * w, d = Math.sin(a) * w; this._puff(x + nx * 0.08, y + ny * 0.08, z + nz * 0.08, (nx + B.ax * c + B.bx * d) * sp, (ny + B.ay * c + B.by * d) * sp + 0.4, (nz + B.az * c + B.bz * d) * sp, 0.16 * k, R(0.45, 0.8) * k, R(0.45, 0.8), o.a ?? 0.85, fl); }
    for (let i = this._n(o.sprays, x, y, z); i > 0; i--) { const a = rnd() * TAU, w = R(0.1, 1.1) * o.wide, sp = R(0.7, 1.5) * o.speed; const c = Math.cos(a) * w, d = Math.sin(a) * w; this._spray(x + nx * 0.06, y + ny * 0.06, z + nz * 0.06, (nx + B.ax * c + B.bx * d) * sp, (ny + B.ay * c + B.by * d) * sp + 1.1, (nz + B.az * c + B.bz * d) * sp, 0.12 * k, R(0.5, 1.0) * k, R(0.35, 0.65), 0.95, fl); }
    for (let i = this._n(o.chunks, x, y, z); i > 0; i--) { const a = rnd() * TAU, w = R(0.1, 1.2) * o.wide, sp = R(0.6, 1.4) * o.speed; const c = Math.cos(a) * w, d = Math.sin(a) * w; this._chunk(x + nx * 0.1, y + ny * 0.1, z + nz * 0.1, (nx + B.ax * c + B.bx * d) * sp, (ny + B.ay * c + B.by * d) * sp + 1.5, (nz + B.az * c + B.bz * d) * sp, R(0.018, 0.045) * k, fl); }
  }
  /** 有重力的雪块；自动求落点高度 */
  _chunk(x, y, z, vx, vy, vz, size, fl, life = R(1.6, 3.2)) {
    const g = 13, t = (vy + Math.sqrt(Math.max(0, vy * vy + 2 * g * Math.max(0, y - fl)))) / g; if (!this.world.flat) fl = Math.max(this.world.heightAt(x + vx * t, z + vz * t), y - 6);
    this.chunks.add(x, y, z, vx, vy, vz, size, g, fl, life + t); if (size > 0.09) this._pock(x + vx * t, z + vz * t, size * 1.3, t);
  }
  /** 脚印、弹坑等由 stage.onEvent 自动压印；没有该能力时返回 false，改用贴花兜底 */
  _ground() { return !!this.stage.stampSnow; }
  /** 雪块落地时在雪面留个小坑 */
  _pock(x, z, r, delay) { if (this.stage.stampSnow && this.pocks.length < 24) this.pocks.push({ x, z, r, t: this.t + delay }); }

  _color(p, match, view) {
    // 自己：冰蓝；队友与敌人：队色；个人战敌人：暖珊瑚色
    if (match.x) return this._xcolor(match.players[p], match, view);
    if (match.siege) return this._scolor(p, view);
    let c = this.tint[p]; if (c) return c;
    if (p === view.meId && !match.teams) c = [0.55, 0.92, 1.25];
    else if (match.teams) { const q = new THREE.Color(TEAMS[match.players[p].team].color); c = [lerp(q.r * 1.6, 0.9, 0.34), lerp(q.g * 1.6, 0.9, 0.34), lerp(q.b * 1.6, 0.9, 0.34)]; } else c = [1.35, 0.66, 0.40];
    return (this.tint[p] = c);
  }

  _track(q, match, view) {
    let k = this.tracks.get(q.id); if (k) return k;
    k = this.free.pop() || { ox: 0, oy: 0, oz: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, seen: 0, acc: 0, owner: 0, slot: 0, age: 0, ph: 0, g: 0, ice: 0 };
    k.ox = k.oy = k.oz = 0; k.acc = 0; k.ice = 0; k.cut = -9; k.roll = 0; k.ring = false; k.owner = q.owner; k.c = match.siege ? this._shotc(q, view) : null; k.slot = LOOK[q.slot]; k.ph = rnd() * TAU; k.x = q.px; k.y = q.py; k.z = q.pz; k.g = q.g;
    const p = match.players[q.owner], m = p && q.slot < 7 && view.muzzle?.(q.owner, V);
    if (m && Math.hypot(V.x - q.px, V.y - q.py, V.z - q.pz) < 2.2 && p.alive) { k.ox = V.x - q.px; k.oy = V.y - q.py; k.oz = V.z - q.pz; k.x = V.x; k.y = V.y; k.z = V.z; }
    this.tracks.set(q.id, k); return k;
  }

  // ---------- 事件 ----------
  onEvent(ev, match, view) { if (!this.ps) return; const f = this['on_' + ev.type]; if (f) f.call(this, ev, match, view); }

  _muzzlePos(e, view) { const m = view.muzzle?.(e.p, V); if (!m || Math.hypot(V.x - e.x, V.y - e.y, V.z - e.z) > 2.5) { V.x = e.x; V.y = e.y; V.z = e.z; } return V; }

  on_throw(e, m, view) {
    const v = this._muzzlePos(e, view), x = v.x, y = v.y, z = v.z;
    for (let i = this._n(3, x, y, z); i > 0; i--) this._spray(x, y, z, e.dx * R(2, 6) + S(1), e.dy * 3 + S(0.8), e.dz * R(2, 6) + S(1), 0.08, R(0.25, 0.45), 0.35, 0.8, -999, F.dust);
  }
  on_shoot(e, m, view) {
    const v = this._muzzlePos(e, view), x = v.x, y = v.y, z = v.z, mine = e.p === view.meId, { dx, dy, dz } = e, al = mine ? 0.42 : 0.7;
    const rx = -dz, rz = dx; // 枪身右侧
    if (e.slot === 3) {
      this.stage.flash(x, y, z, '#d5e8ff', 16, 7, 0.12);
      this._spark(x, y, z, dx, dy, dz, 1.0, 0.09, [2.2, 2.6, 3.2], 0.9, F.glow);
      for (let i = this._n(mine ? 3 : 7, x, y, z); i > 0; i--) { const sp = R(2, 7); this._puff(x + dx * 0.2, y, z + dz * 0.2, dx * sp + S(1.6), dy * sp + (mine ? R(-1.6, -0.2) : S(1.2)), dz * sp + S(1.6), 0.2, R(0.5, 0.9), mine ? R(0.22, 0.38) : R(0.35, 0.6), mine ? 0.3 : al); }
      // 尾喷：向后一大股
      for (let i = this._n(mine ? 4 : 8, x, y, z); i > 0; i--) { const sp = R(3, 9); this._puff(x - dx * 1.1, y - (mine ? 0.25 : 0), z - dz * 1.1, -dx * sp + S(1.4), mine ? R(-2.4, -0.8) : R(0, 1), -dz * sp + S(1.4), 0.18, R(0.6, 1.1), mine ? R(0.25, 0.4) : R(0.4, 0.7), mine ? 0.22 : al); }
      for (let i = this._n(6, x, y, z); i > 0; i--) this._spray(x, y, z, dx * R(5, 13) + S(2), dy * 8 + S(2), dz * R(5, 13) + S(2), 0.15, R(0.6, 1), 0.4, 0.9, -999);
      const g = this.world.heightAt(x, z); if (y - g < 2.2) this.waves.add(2, x, g, z, 0.3, 2.2, 0, 0.4, 0.95, 0.98, 1, 0.45, 0, 0.9);
      return;
    }
    if (e.slot === 6) {   // 榴弹炮：闷响，一大团白气
      this.stage.flash(x, y, z, '#ffe2b0', mine ? 8 : 12, 6, 0.1); this._spark(x, y, z, dx, dy, dz, 0.7, 0.08, [2.4, 1.9, 1.1], 0.85, F.glow);
      for (let i = this._n(mine ? 5 : 8, x, y, z); i > 0; i--) { const sp = R(1.5, 5); this._puff(x + dx * 0.15, y, z + dz * 0.15, dx * sp + S(1.1), dy * sp + R(-0.2, 0.7), dz * sp + S(1.1), 0.14, R(0.4, 0.75), R(0.3, 0.55), mine ? 0.42 : al); }
      for (let i = this._n(4, x, y, z); i > 0; i--) this._spray(x, y, z, dx * R(4, 9) + S(1.6), dy * 7 + S(1.6), dz * R(4, 9) + S(1.6), 0.1, R(0.35, 0.6), 0.32, 0.85, -999);
      return;
    }
    const big = e.slot === 1 ? 1 : 0.8;
    if (e.slot === 1 || rnd() < 0.55) this.stage.flash(x, y, z, '#cfe4ff', (mine ? 6 : 9) * big, 5, 0.07);
    this._spark(x + dx * 0.06, y + dy * 0.06, z + dz * 0.06, 0, 0, 0, 0.42 * big, 0.055, [1.7, 2.1, 2.8], 0.85, F.star);
    for (let i = this._n(e.slot === 1 ? 3 : 1.6, x, y, z); i > 0; i--) { const sp = R(1.5, 5); this._puff(x + dx * 0.1, y, z + dz * 0.1, dx * sp + S(0.5), dy * sp + R(0, 0.7), dz * sp + S(0.5), 0.07 * big, R(0.22, 0.4) * big, R(0.22, 0.4), al); }
    for (let i = this._n(e.slot === 1 ? 2.4 : 1.6, x, y, z); i > 0; i--) this._spray(x, y, z, dx * R(5, 11) + S(1.4), dy * 8 + S(1.4), dz * R(5, 11) + S(1.4), 0.06, R(0.25, 0.45), 0.25, 0.85, -999, F.dust);
    // 抛冰壳
    if (e.slot === 1 || rnd() < 0.6 * this.k) { const fl = m.players[e.p].ry ?? y - 1.2, sp = R(1.2, 2.1); this._chunk(x - dx * 0.42, y + 0.05, z - dz * 0.42, rx * sp - dx * 0.4, R(1.6, 2.6), rz * sp - dz * 0.4, R(0.016, 0.024), fl, 1.2); }
  }

  /** 榴弹弹起：溅一小片雪；拖尾从这里重新算 */
  on_bounce(e) {
    const k = this.tracks.get(e.id), s = clamp(e.v / 9, 0.3, 1); if (k) k.cut = this.t; const fl = e.mat === 'player' ? -999 : this.world.heightAt(e.x, e.z);
    this._burst(e.x, e.y - 0.08, e.z, 0, 1, 0, { puffs: 3 * s, sprays: 4 * s, chunks: 3 * s, speed: 2.4 * s, wide: 1.1, k: 0.8 * s }); if (fl > -900 && !this._ground()) this.decals.add(e.x, fl, e.z, 0, 1, 0, rnd() * TAU, 0.5 * s, 0.5 * s, F.crater, 7, 0.8, 0.86, 0.95, 0.7, 0, 0.9, 0.9);
  }
  on_impact(e, match, view) {
    const k = this.tracks.get(e.id); if (k) { this._ghost(k, e, match, view); this.tracks.delete(e.id); this.free.push(k); } else this._instant(e, match, view);
    const sl = LOOK[e.slot]; if (sl === 3) return; // 交给 explode
    const s = [0.95 + e.charge * 0.55, 0.72, 0.62, 1, 0.8, 0.5][sl], { x, y, z, nx, ny, nz, mat } = e;
    if (mat === 'player') { const q = 0.55 + s * 0.6; this._burst(x, y, z, nx * 0.7, ny * 0.7 + 0.25, nz * 0.7, { puffs: 6 * q, sprays: 6 * q, chunks: 8 * q, speed: 3, wide: 1, k: q * 1.15, a: 0.95 }); this._spark(x + nx * 0.1, y, z + nz * 0.1, 0, 0, 0, 0.75 * q, 0.07, [1.1, 1.25, 1.5], 0.8, F.star); return; }
    if (mat === 'air') { this._puff(x, y, z, 0, 0, 0, 0.1, 0.5, 0.5, 0.5); return; }
    const flat = ny > 0.7;
    if (mat === 'foliage') { this._foliage(x, y, z, s); return; }
    if (flat && mat === 'snow') {
      // 贴着来向往前溅
      this._burst(x, y, z, e.dx * 0.55, 0.85, e.dz * 0.55, { puffs: 2.4 * s, sprays: 3 * s, chunks: 3 * s, speed: 2.8, wide: 0.6, k: s });
      if (!this._ground()) this.decals.add(x, y, z, nx, ny, nz, rnd() * TAU, 0.6 * s, 0.6 * s, F.crater, 9, 0.8, 0.86, 0.95, 0.75, 0, 0.9, 0.9);
      return;
    }
    if (mat === 'ice') {
      this._burst(x, y, z, nx, ny, nz, { puffs: 1.6 * s, sprays: 3.4 * s, chunks: 2 * s, speed: 2.8, wide: 1, k: s, a: 0.6 });
      this.decals.add(x, y, z, nx, ny, nz, rnd() * TAU, 0.95 * s, 0.95 * s, F.crack, 12, 1.5, 1.6, 1.7, 0.85, 0, 0.7, 0.2);
      for (let i = this._n(5, x, y, z); i > 0; i--) this._shard(x, y, z, nx, ny, nz, 2.6, R(0.05, 0.11)); return;
    }
    // 竖直或硬质表面：雪渍 + 粘住的雪团
    this._burst(x, y, z, nx, ny, nz, { puffs: 2.2 * s, sprays: 2.8 * s, chunks: 3 * s, speed: 2.1, wide: 1.1, k: s, a: 0.7 });
    this._splat(e, s, mat === 'glass' ? 1.12 : 1, flat);
    if (mat === 'metal') for (let i = this._n(7, x, y, z); i > 0; i--) { basis(nx, ny, nz); const a = rnd() * TAU, c = Math.cos(a), d = Math.sin(a), sp = R(2, 5); const q = this._spark(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, (nx + B.ax * c + B.bx * d) * sp, (ny + B.ay * c + B.by * d) * sp + 1, (nz + B.az * c + B.bz * d) * sp, 0.05, R(0.16, 0.34), ICE, 1, F.streak, 9, 1); q.stretch = 0.6; q.s1 = 0.03; }
    if (mat === 'glass') { this._spark(x + nx * 0.06, y, z + nz * 0.06, 0, 0, 0, 0.8 * s, 0.14, [1.6, 1.5, 1.2], 0.8, F.star); for (let i = this._n(4, x, y, z); i > 0; i--) this._shard(x, y, z, nx, ny, nz, 2, R(0.03, 0.07)); }
    if (mat === 'cloth') this._puff(x, y - 0.1, z, nx * 0.5, -0.6, nz * 0.5, 0.2, 0.7 * s, 0.7, 0.6);
  }
  _shard(x, y, z, nx, ny, nz, sp, size) {
    basis(nx, ny, nz); const a = rnd() * TAU, c = Math.cos(a) * 0.9, d = Math.sin(a) * 0.9; sp *= R(0.6, 1.4);
    const s = this._spark(x + nx * 0.05, y + ny * 0.05, z + nz * 0.05, (nx + B.ax * c + B.bx * d) * sp, (ny + B.ay * c + B.by * d) * sp + 1.2, (nz + B.az * c + B.bz * d) * sp, size, R(0.4, 0.75), [0.8, 1.15, 1.6], 0.9, F.shard, 10, 0.6);
    s.glow = 0.45; s.s1 = size * 0.7; s.spin = S(14); s.soft = 0.3; return s;
  }
  /** 墙面雪渍：先探测四周是否还有墙，避免贴花悬空 */
  _splat(e, s, bright, flat) {
    const { x, y, z, nx, ny, nz } = e; let r = (0.42 + 0.2 * rnd()) * s, ok = r; basis(nx, ny, nz);
    for (let i = 0; i < 4; i++) {
      const u = i < 2 ? (i ? -1 : 1) : 0, v = i < 2 ? 0 : i === 2 ? 1 : -1, px = x + nx * 0.1 + (B.ax * u + B.bx * v) * r * 0.8, py = y + ny * 0.1 + (B.ay * u + B.by * v) * r * 0.8, pz = z + nz * 0.1 + (B.az * u + B.bz * v) * r * 0.8;
      const h = this.world.raycast(px, py, pz, -nx, -ny, -nz, 0.25, SHOT); if (!h) ok = Math.min(ok, r * 0.5);
    }
    const w = ok * R(1.6, 2.1), life = R(8, 13) * (this.k < 0.6 ? 0.6 : 1);
    this.decals.add(x, y, z, nx, ny, nz, flat ? rnd() * TAU : S(0.5) + (rnd() < 0.5 ? Math.PI : 0), w, w, F.splat + ((rnd() * 4) | 0), life, 0.93 * bright, 0.965 * bright, bright, 0.96, flat ? 0 : R(0.02, 0.06), 0.95, 1);
    if (!flat) for (let i = this._n(2.6 * s, x, y, z); i > 0; i--) { const u = S(ok * 0.45), v = S(ok * 0.45); this.chunks.add(x + nx * 0.005 + (B.ax * u + B.bx * v), y + (B.ay * u + B.by * v), z + nz * 0.005 + (B.az * u + B.bz * v), 0, 0, 0, R(0.025, 0.055) * s, 1, null, R(2.5, 6), 0.95, 0.98, 1, R(0.006, 0.05)); }
  }
  /** 打在松树、灌木上：积雪簌簌落下 */
  _foliage(x, y, z, s) {
    const n = this._n(9 * s, x, y, z), fl = this.world.heightAt(x, z);
    for (let i = 0; i < n; i++) { const a = rnd() * TAU, r = R(0.1, 0.8), px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r, py = y + R(-0.3, 0.7); if (i & 1) { const q = this._puff(px, py, pz, S(0.4), R(-1.4, -0.4), S(0.4), 0.12, R(0.4, 0.75) * s, R(0.6, 1.1), 0.65, fl); q.delay = R(0, 0.28); q.g = 5; } }
    for (let i = this._n(7 * s, x, y, z); i > 0; i--) { const a = rnd() * TAU, r = R(0.1, 0.9); const q = this._spray(x + Math.cos(a) * r, y + R(-0.2, 0.8), z + Math.sin(a) * r, S(0.5), R(-1, 0.3), S(0.5), R(0.2, 0.35), R(0.5, 0.9), R(0.7, 1.2), 0.9, fl); q.delay = 0; }
    for (let i = this._n(4 * s, x, y, z); i > 0; i--) this._chunk(x + S(0.6), y + S(0.4), z + S(0.6), S(0.6), S(0.6), S(0.6), R(0.03, 0.065), fl);
  }

  on_explode(e, m, view) {
    if (m.siege && e.kind && e.kind !== 'mortar' && e.kind !== 'big') { this._sboom(e, m, view); return; }
    if (e.kind && !m.siege) { this._xboom(e, m, view); return; }
    const { x, y, z, r } = e, fl = this._floor(x, y + 0.3, z), low = y - fl < 1.6, c = this.stage.camera.position, near = Math.hypot(c.x - x, c.y - y, c.z - z);
    if (m.siege && e.kind === 'mortar') this._mortarHit(e, fl, low);
    const th = near < 7 ? 0.62 : 1; // 离镜头很近时减薄
    this.stage.flash(x, y + 0.7, z, '#dcecff', 45, 11, 0.35);
    this._spark(x, y + 0.3, z, 0, 0, 0, 5.2, 0.12, [1.8, 2.2, 2.9], 0.8, F.glow); this._spark(x, y + 0.3, z, 0, 0, 0, 3.4, 0.09, [2.6, 3, 3.6], 1, F.star).s1 = 3.6;
    if (low) {
      this.waves.add(0, x, fl, z, 0.4, r * 1.08, 1.35, 0.8, 0.95, 0.98, 1, 1.15 * th, 0, 2.2);
      this.waves.add(2, x, fl, z, 0.4, r * 1.35, 0, 0.36, 1.2, 1.5, 2.0, 0.42, 0.5, 0.55);
      if (!this._ground()) this.decals.add(x, fl, z, 0, 1, 0, rnd() * TAU, 3.6, 3.6, F.crater, 22, 0.80, 0.86, 0.95, 0.85, 0, 0.92, 1);
      this.decals.add(x, fl + 0.004, z, 0, 1, 0, rnd() * TAU, 5, 5, F.splat + 3, 16, 0.98, 0.99, 1, 0.6, 0, 0.95, 0.8);
      // 贴地滚动的雪雾
      for (let i = 0, n = this._n(20, x, y, z); i < n; i++) { const a = (i / n) * TAU + S(0.25), sp = R(6, 15), q = this._puff(x + Math.cos(a) * 0.5, fl + R(0.2, 0.5), z + Math.sin(a) * 0.5, Math.cos(a) * sp, R(0.4, 1.8), Math.sin(a) * sp, 0.7, R(1.8, 2.8), R(0.75, 1.15), 0.95 * th, fl); q.k = 3.6; q.spin = S(2.4); }
      for (let i = this._n(6, x, y, z); i > 0; i--) { const a = rnd() * TAU, d = R(0, 1.4), q = this._puff(x + Math.cos(a) * d, fl + 0.4, z + Math.sin(a) * d, Math.cos(a) * 1.5, R(0.6, 1.6), Math.sin(a) * 1.5, 1.0, R(2, 2.8), R(0.7, 1.05), 0.6 * th, fl); q.delay = 0.05; }
    }
    // 雪柱：越往上越细碎
    for (let i = this._n(14, x, y, z); i > 0; i--) { const a = rnd() * TAU, w = R(0, 1.6), h = rnd(); const q = this._puff(x + S(0.25), y + 0.2 + h * 0.6, z + S(0.25), Math.cos(a) * w, 4 + h * 13, Math.sin(a) * w, 0.7, lerp(2.5, 1.2, h), R(0.6, 0.95), 0.95 * th, low ? fl : -999); q.k = 3.4; q.g = 5; }
    for (let i = this._n(low ? 6 : 14, x, y, z); i > 0; i--) { const a = rnd() * TAU, u = S(1), w = Math.sqrt(1 - u * u), sp = R(3, 9); this._puff(x, y + 0.2, z, Math.cos(a) * w * sp, u * sp, Math.sin(a) * w * sp, 0.6, R(1.5, 2.3), R(0.5, 0.85), 0.9 * th, low ? fl : -999); }
    // 雪粒冠与大雪块
    for (let i = this._n(16, x, y, z); i > 0; i--) { const a = rnd() * TAU, sp = R(3, 10), q = this._spray(x, y + 0.15, z, Math.cos(a) * sp, R(3, 10), Math.sin(a) * sp, 0.3, R(0.9, 1.8), R(0.5, 0.95), 1, low ? fl : -999); q.g = 13; q.k = 1.2; }
    for (let i = this._n(26, x, y, z); i > 0; i--) { const a = rnd() * TAU, sp = R(1.5, 7.5); this._chunk(x + S(0.3), y + 0.2, z + S(0.3), Math.cos(a) * sp, R(3, 9.5), Math.sin(a) * sp, rnd() < 0.25 ? R(0.1, 0.17) : R(0.03, 0.085), fl, R(3, 6)); }
    for (let i = this._n(8, x, y, z); i > 0; i--) { const a = rnd() * TAU; const q = this._shard(x, y + 0.2, z, Math.cos(a) * 0.7, 0.7, Math.sin(a) * 0.7, 7, R(0.12, 0.24)); q.glow = 0.7; }
    for (let i = this._n(10, x, y, z); i > 0; i--) { const a = rnd() * TAU, q = R(0.6, 2.8); const s = this._flake(x + Math.cos(a) * q, y + R(1.2, 3), z + Math.sin(a) * q, S(0.6), R(-0.2, 0.8), S(0.6), R(0.05, 0.1), R(1.2, 2.2), WHITE, 0.15, R(0.15, 0.4)); s.floor = fl; }
  }

  on_hit(e, m, view) {
    const { x, y, z } = e; if (e.slot === 3) { if (e.victim !== view.meId) this._burst(x, y, z, e.dx * 0.4, 0.8, e.dz * 0.4, { puffs: 3, sprays: 3, chunks: 4, speed: 3, wide: 1, k: 1 }); return; }
    const mine = e.victim === view.meId;
    if (e.head) {
      const v = m.players[e.victim], hx = v.rx, hy = (v.ry ?? v.y) + 1.5, hz = v.rz;
      if (!mine) { this._spark(x, y, z, 0, 0, 0, 1.3, 0.1, [2.0, 1.8, 1.3], 0.9, F.star).s1 = 1.7; const r0 = this._spark(x, y, z, 0, 0, 0, 0.3, 0.2, [0.8, 0.85, 0.9], 0.45, F.softring); r0.s1 = 1.6; r0.spin = 0; for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU + S(0.2), q = this._spark(x, y, z, Math.cos(a) * 4.2 * -e.dz, Math.sin(a) * 4.2, Math.cos(a) * 4.2 * e.dx, 0.07, 0.2, [2.2, 1.7, 0.8], 1, F.streak, 0, 5); q.stretch = 0.9; } }
      // 帽子上的雪粉整顶掀起来
      for (let i = this._n(6, hx, hy, hz); i > 0; i--) this._puff(hx + S(0.15), hy + R(0, 0.15), hz + S(0.15), e.dx * 2 + S(1.4), R(1, 2.6), e.dz * 2 + S(1.4), 0.2, R(0.45, 0.8), R(0.35, 0.6), 0.85);
      for (let i = this._n(7, hx, hy, hz); i > 0; i--) this._spray(hx, hy, hz, e.dx * 3 + S(2.4), R(1, 4), e.dz * 3 + S(2.4), 0.14, R(0.5, 0.8), R(0.4, 0.7), 1, -999);
      for (let i = this._n(9, hx, hy, hz); i > 0; i--) this._chunk(hx, hy, hz, e.dx * 2 + S(2.4), R(1.5, 4), e.dz * 2 + S(2.4), R(0.02, 0.05), v.ry ?? v.y, 2);
    } else for (let i = this._n(2.5, x, y, z); i > 0; i--) this._puff(x, y + 0.45, z, S(0.7), R(0.5, 1.3), S(0.7), 0.08, 0.35, 0.4, 0.5);
    if (m.players[e.victim].shield > 0) this._ringFlash(m.players[e.victim], ICE);
  }
  _ringFlash(p, c) { const s = this._spark(p.rx, (p.ry ?? p.y) + 0.85, p.rz, 0, 0, 0, 1.5, 0.18, c, 0.28, F.softring); s.s1 = 1.9; s.spin = 0; }
  on_blocked(e, m) { this._ringFlash(m.players[e.victim], [1.2, 1.5, 2]); this._spark(e.x, e.y, e.z, 0, 0, 0, 0.6, 0.12, [1.6, 1.9, 2.4], 0.9); for (let i = 0; i < 3; i++) this._flake(e.x, e.y, e.z, S(1.5), R(0, 1.5), S(1.5), 0.1, 0.6, ICE, 0.7); }
  on_shieldBreak(e, m) {
    const p = m.players[e.p], x = p.rx, y = (p.ry ?? p.y) + 0.85, z = p.rz; this.stage.flash(x, y, z, '#9fd2ff', 20, 6, 0.18);
    const s = this._spark(x, y, z, 0, 0, 0, 1.2, 0.24, [0.6, 1.0, 1.7], 0.5, F.softring); s.s1 = 3; s.spin = 0; this._spark(x, y, z, 0, 0, 0, 2.2, 0.12, [1.2, 1.8, 2.6], 0.6, F.glow);
    for (let i = this._n(18, x, y, z); i > 0; i--) { const a = rnd() * TAU, u = S(0.9), w = Math.sqrt(1 - u * u), q = this._shard(x + Math.cos(a) * w * 0.6, y + u * 0.7, z + Math.sin(a) * w * 0.6, Math.cos(a) * w, u + 0.2, Math.sin(a) * w, 3.6, R(0.13, 0.28)); q.life = R(0.55, 0.95); q.glow = 0.75; }
    for (let i = this._n(6, x, y, z); i > 0; i--) this._flake(x + S(0.5), y + S(0.5), z + S(0.5), S(2), R(0, 2), S(2), R(0.09, 0.15), R(0.7, 1.1), ICE, 0.8);
  }

  on_ko(e, m, view) {
    const p = m.players[e.victim], x = p.rx, y = p.ry ?? p.y, z = p.rz, me = e.victim === view.meId, th = me ? 0.55 : 1;
    this.waves.add(0, x, y, z, 0.35, 2.1, 0.5, 0.6, 0.95, 0.98, 1, 0.95 * th, 0, 1.2);
    for (let i = 0, n = this._n(14, x, y, z); i < n; i++) { const a = (i / n) * TAU + S(0.3), sp = R(2, 4.4); this._puff(x + Math.cos(a) * 0.25, y + R(0.2, 1.3), z + Math.sin(a) * 0.25, Math.cos(a) * sp, R(0.4, 2), Math.sin(a) * sp, 0.45, R(0.95, 1.5), R(0.6, 0.95), 0.95 * th, y); }
    for (let i = this._n(9, x, y, z); i > 0; i--) this._puff(x + S(0.25), y + R(0.5, 1.5), z + S(0.25), S(0.7), R(1.5, 4), S(0.7), 0.5, R(0.9, 1.4), R(0.5, 0.8), 0.95 * th, y);
    for (let i = this._n(8, x, y, z); i > 0; i--) this._spray(x, y + 0.8, z, S(4), R(1.5, 5), S(4), 0.25, R(0.7, 1.2), R(0.5, 0.8), 1, y);
    for (let i = this._n(14, x, y, z); i > 0; i--) this._chunk(x + S(0.3), y + R(0.3, 1.4), z + S(0.3), S(3.2), R(1.5, 5), S(3.2), R(0.025, 0.08), y, R(2, 4));
    for (let i = this._n(9, x, y, z); i > 0; i--) { const a = rnd() * TAU; this._flake(x + Math.cos(a) * 0.5, y + R(0.6, 1.8), z + Math.sin(a) * 0.5, Math.cos(a) * R(0.5, 1.6), R(0.4, 1.8), Math.sin(a) * R(0.5, 1.6), R(0.08, 0.15), R(0.9, 1.6), WHITE, 0.4); }
    if (e.attacker === view.meId && !me) for (let i = 0; i < 5; i++) this._spark(x + S(0.4), y + R(0.8, 1.9), z + S(0.4), S(1), R(0.5, 2), S(1), R(0.18, 0.34), R(0.35, 0.6), GOLD, 1);
  }
  on_streak(e, m) { const p = m.players[e.p], y = (p.ry ?? p.y) + 1.7; for (let i = 0, n = Math.min(12, 4 + e.n); i < n; i++) { const a = (i / n) * TAU; this._spark(p.rx + Math.cos(a) * 0.35, y, p.rz + Math.sin(a) * 0.35, Math.cos(a) * 1.4, 1.5, Math.sin(a) * 1.4, R(0.16, 0.26), R(0.5, 0.8), GOLD, 1, F.star, 2); } }

  on_spawn(e, m, view) {
    const p = m.players[e.p], x = p.x, y = p.y, z = p.z; if (e.first && m.time > 0.5) return; const me = e.p === view.meId, a0 = me ? 0.4 : 0.85;
    this.waves.add(1, x, y, z, 0.8, 0.6, 5, 1.3, 0.42, 0.66, 1.05, 0.7 * a0, 1, 1); this.waves.add(2, x, y, z, 0.3, 1.5, 0, 0.6, 0.35, 0.55, 0.9, 0.7, 1, 0.3);
    for (let i = this._n(16, x, y, z); i > 0; i--) { const a = rnd() * TAU, r = R(0.3, 0.75), h = R(1.4, 4); const s = this._flake(x + Math.cos(a) * r, y + h, z + Math.sin(a) * r, 0, -h * 0.9, 0, R(0.1, 0.19), R(0.9, 1.5), [0.8, 1.05, 1.4], 0.75, R(0, 0.25)); s.k = 0.5; s.g = 0.4; s.floor = y; }
    for (let i = this._n(5, x, y, z); i > 0; i--) { const a = rnd() * TAU; this._puff(x, y + 0.15, z, Math.cos(a) * 2.4, 0.3, Math.sin(a) * 2.4, 0.25, 0.8, 0.6, 0.5 * a0, y); }
  }

  on_upgradeStart(e, m) { const p = m.players[e.p]; for (let k = 0; k < 3; k++) this.waves.add(2, p.rx, p.ry ?? p.y, p.rz, 1.45, 0.3, 0, 0.55, GOLD[0] * 0.3, GOLD[1] * 0.3, GOLD[2] * 0.3, 0.9, 1, 0.16, k * 0.22); }
  on_upgradeCancel(e, m) { const p = m.players[e.p]; for (let i = 0; i < 3; i++) this._puff(p.rx + S(0.3), (p.ry ?? p.y) + 0.9, p.rz + S(0.3), S(1), R(-0.5, 0.5), S(1), 0.2, 0.6, 0.4, 0.5); }
  on_upgrade(e, m, view) {
    const p = m.players[e.p], x = p.rx, y = p.ry ?? p.y, z = p.rz, T = e.tier, me = e.p === view.meId; // 越高级越华丽
    this.stage.flash(x, y + 1.1, z, '#ffd58a', 7 + T * 2.5, 5 + T, 0.45);
    this.waves.add(1, x, y, z, 0.5, 0.95 + T * 0.1, 2.2 + T * 0.7, 0.7 + T * 0.1, GOLD[0] * 0.26, GOLD[1] * 0.26, GOLD[2] * 0.3, me ? 0.5 : 0.85, 1, 1);
    this.waves.add(2, x, y, z, 0.3, 1.6 + T * 0.5, 0, 0.55, GOLD[0] * 0.4, GOLD[1] * 0.4, GOLD[2] * 0.4, 0.8, 1, 0.3);
    if (T > 1) this.waves.add(2, x, y, z, 0.3, 2.2 + T * 0.5, 0, 0.7, 0.3, 0.45, 0.7, 0.8, 1, 0.22, 0.12);
    for (let i = 0, n = this._n(10 + T * 5, x, y, z); i < n; i++) this._orbit(x, y + R(0, 0.5), z, R(0.45, 0.75), R(1, 1.9 + T * 0.4), (i / n) * TAU, R(4.5, 7), R(0.14, 0.24), R(0.8, 1.2), i % 3 ? [1.0, 1.1, 1.3] : GOLD, i % 3 ? 0.7 : 1, i % 3 ? F.flake + (i % 3) : F.star, 0.35);
    for (let i = this._n(8 + T * 6, x, y, z); i > 0; i--) { const a = rnd() * TAU, sp = R(1, 2.6 + T * 0.4); this._spark(x + Math.cos(a) * 0.3, y + R(0.5, 1.4), z + Math.sin(a) * 0.3, Math.cos(a) * sp, R(1, 3.4), Math.sin(a) * sp, R(0.12, 0.3), R(0.5, 1.1), GOLD, 1, rnd() < 0.6 ? F.star : F.glow, 3.5, 1.4); }
  }
  /** 绕身体盘旋上升 */
  _orbit(x, y, z, r, up, ph, w, size, life, c, glow, f, grow = 0) {
    const s = this.ps.begin(); s.mode = 1; s.x = x; s.y = y; s.z = z; s.vx = r; s.vy = up; s.vz = ph; s.g = grow; s.k = w; s.s0 = size; s.s1 = size * 0.7; s.life = life; s.f = f; s.rot = rnd() * TAU; s.spin = S(3); s.r = c[0]; s.gr = c[1]; s.b = c[2]; s.glow = glow; s.erode = 0; s.soft = 0.6; s.fin = 0.15; return s;
  }

  on_pickup(e, m, view) {
    const { x, z } = e, y = e.y + 0.45, me = e.p === view.meId, k = { cocoa: [2.4, 1.0, 0.45], snow: [1.1, 1.4, 1.9], bag: [1.1, 1.4, 1.9], speed: [1.0, 2.3, 0.8], shield: [0.6, 1.3, 2.6] }[e.effect] || GOLD, p = m.players[e.p];
    const s = this._spark(x, y, z, 0, 0, 0, 0.3, 0.28, k, 0.35, F.softring); s.s1 = 1.5; s.spin = 0; this._spark(x, y, z, 0, 0, 0, 1.1, 0.16, k, 0.9, F.star);
    for (let i = this._n(me ? 14 : 9, x, y, z); i > 0; i--) { const a = rnd() * TAU, sp = R(0.8, 2.6); this._spark(x, y, z, Math.cos(a) * sp, R(0.8, 3.2), Math.sin(a) * sp, R(0.12, 0.26), R(0.45, 0.9), k, 1, rnd() < 0.7 ? F.star : F.glow, 3.5, 1.5); }
    for (let i = 0, n = this._n(8, x, y, z); i < n; i++) this._orbit(p.rx, (p.ry ?? p.y) + 0.1, p.rz, 0.55, R(1, 1.8), (i / n) * TAU, 5, R(0.13, 0.2), R(0.7, 1), k, 0.9, e.effect === 'cocoa' ? F.glow : F.flake + (i % 3));
    if (e.effect === 'cocoa') for (let i = this._n(4, x, y, z); i > 0; i--) { const q = this._puff(x + S(0.1), y, z + S(0.1), S(0.3), R(0.8, 1.6), S(0.3), 0.12, 0.5, 0.9, 0.4); q.g = -0.8; }
    if (e.kind === 'bag') for (let i = this._n(5, x, y, z); i > 0; i--) this._chunk(x, y, z, S(1.8), R(1.5, 3), S(1.8), R(0.02, 0.05), e.y, 1.4);
  }
  // 抢礼物：捡起和送达沿用拾取的星光
  on_parcelTake(e, m, view) { this.on_pickup({ ...e, kind: 'parcel', effect: 'parcel' }, m, view); }
  on_deliver(e, m, view) { this.on_parcelTake(e, m, view); }
  on_pickupSpawn(e, m) { for (const p of m.pickups) if (p.id === e.id) { for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; this._spark(p.x + Math.cos(a) * 0.3, p.y + 0.4, p.z + Math.sin(a) * 0.3, Math.cos(a) * 0.8, R(0.6, 1.6), Math.sin(a) * 0.8, R(0.08, 0.16), R(0.5, 0.8), e.kind === 'cocoa' ? [2.2, 1.1, 0.5] : GOLD, 0.9); } break; } }

  on_propHit(e, m) { const p = m.props[e.id]; if (!p) return; const y = this.world.heightAt(p.x, p.z), c = p.collider; for (let i = this._n(4, p.x, y, p.z); i > 0; i--) { const u = S(c.hx * 0.8); this._chunk(p.x + c._c * u, y + p.h * R(0.6, 1), p.z - c._sn * u, S(1.4), R(0.6, 2.2), S(1.4), R(0.03, 0.08), y); } }
  on_propBreak(e, m) {
    const p = m.props[e.id], c = p?.collider, y = this.world.heightAt(e.x, e.z), hx = c?.hx ?? 0.5, hz = c?.hz ?? 0.4, co = c?._c ?? 1, sn = c?._sn ?? 0;
    for (let i = this._n(34, e.x, y, e.z); i > 0; i--) { const u = S(hx), v = S(hz), h = rnd(), a = rnd() * TAU, sp = R(0.6, 3.4); this._chunk(e.x + co * u + sn * v, y + h * e.h, e.z - sn * u + co * v, Math.cos(a) * sp, R(0.8, 4.4) * (0.4 + h), Math.sin(a) * sp, rnd() < 0.35 ? R(0.12, 0.22) : R(0.04, 0.1), y, R(3, 7)); }
    for (let i = this._n(9 + hx * 3, e.x, y, e.z); i > 0; i--) { const u = S(hx), v = S(hz); this._puff(e.x + co * u + sn * v, y + rnd() * e.h, e.z - sn * u + co * v, S(2), R(0.4, 2.2), S(2), 0.35, R(0.8, 1.4), R(0.5, 0.85), 0.75, y); }
    for (let i = this._n(8, e.x, y, e.z); i > 0; i--) { const u = S(hx); this._spray(e.x + co * u, y + e.h * 0.6, e.z - sn * u, S(3), R(1, 4), S(3), 0.25, R(0.7, 1.2), R(0.5, 0.8), 1, y); }
  }
  on_propRestore(e, m) { const p = m.props[e.id]; if (!p) return; const y = this.world.heightAt(p.x, p.z), c = p.collider; for (let i = this._n(12, p.x, y, p.z); i > 0; i--) { const u = S(c.hx), q = this._puff(p.x + c._c * u, y + 0.1, p.z - c._sn * u, S(0.4), R(1, 2.4), S(0.4), 0.3, 0.8, 0.8, 0.55, y); q.delay = rnd() * 0.2; } for (let i = 0; i < 8; i++) this._orbit(p.x, y, p.z, c.hx, R(0.8, 1.6), rnd() * TAU, 3, 0.12, 0.9, WHITE, 0.4, F.flake); }

  on_step(e, m, view) {
    const p = m.players[e.p], x = p.rx, y = p.ry ?? p.y, z = p.rz, sp = Math.hypot(p.vx, p.vz) || 1, dx = p.vx / sp, dz = p.vz / sp, st = this.pst[e.p] || (this.pst[e.p] = this._newPst()), side = (st.foot = -st.foot) * 0.12;
    const fx = x - dz * side, fz = z + dx * side;
    if (e.surface === 'snow' && y < this.world.heightAt(fx, fz) + 0.06) {
      if (!this._ground() && this._n(1, x, y, z)) { const w = this.world, h = 0.15, nx = w.flat ? 0 : (w.heightAt(fx - h, fz) - w.heightAt(fx + h, fz)), nz = w.flat ? 0 : (w.heightAt(fx, fz - h) - w.heightAt(fx, fz + h)), l = Math.hypot(nx, 2 * h, nz); this.decals.add(fx, w.heightAt(fx, fz), fz, nx / l, (2 * h) / l, nz / l, Math.atan2(-dx, -dz) + (st.foot > 0 ? 0.12 : -0.12), 0.3, 0.36, F.foot, 11, 0.66, 0.74, 0.9, 0.85, 0, 0.9, 1); }
      if (sp > 3.5) { for (let i = this._n(1.3, x, y, z); i > 0; i--) this._spray(fx, y + 0.05, fz, -dx * R(0.4, 1.6) + S(0.5), R(0.9, 2), -dz * R(0.4, 1.6) + S(0.5), 0.1, R(0.25, 0.45), R(0.28, 0.42), 0.8, y); if (rnd() < 0.55 * this.k) this._puff(fx, y + 0.08, fz, -dx * 0.6, 0.35, -dz * 0.6, 0.1, 0.4, 0.45, 0.32, y); }
    } else if (sp > 4 && rnd() < 0.4 * this.k) this._puff(fx, y + 0.05, fz, -dx * 0.5, 0.25, -dz * 0.5, 0.08, 0.3, 0.35, 0.2, y);
  }
  on_jump(e, m) { const p = m.players[e.p], x = p.rx, y = p.ry ?? p.y, z = p.rz, k = SURF_SNOW[this.world.surfaceAt(x, z)] ?? 0.4; for (let i = this._n(4 * k, x, y, z); i > 0; i--) { const a = rnd() * TAU; this._puff(x, y + 0.08, z, Math.cos(a) * 1.4, 0.4, Math.sin(a) * 1.4, 0.12, 0.45, 0.4, 0.4, y); } }
  on_land(e, m) {
    const p = m.players[e.p], x = p.rx, y = p.ry ?? p.y, z = p.rz, k = (SURF_SNOW[this.world.surfaceAt(x, z)] ?? 0.4) * clamp(e.v / 7, 0.4, 1.4);
    for (let i = 0, n = this._n(8 * k, x, y, z); i < n; i++) { const a = (i / n) * TAU + S(0.3), sp = R(1.6, 3) * k; this._puff(x + Math.cos(a) * 0.2, y + 0.08, z + Math.sin(a) * 0.2, Math.cos(a) * sp, 0.35, Math.sin(a) * sp, 0.14, R(0.4, 0.65), R(0.35, 0.55), 0.5, y); }
    for (let i = this._n(4 * k, x, y, z); i > 0; i--) this._spray(x, y + 0.1, z, S(2), R(0.8, 2.2), S(2), 0.12, 0.45, 0.4, 0.8, y);
  }
  on_end(e, m) { for (const p of m.players) if (p.alive && (m.mode !== 'ffa' ? p.team === e.winner : p.id === e.winner)) { this.waves.add(1, p.rx, p.ry ?? p.y, p.rz, 0.6, 0.9, 4, 1.6, GOLD[0] * 0.24, GOLD[1] * 0.24, GOLD[2] * 0.3, 0.8, 1, 1); for (let i = 0; i < 14; i++) this._flake(p.rx + S(1), (p.ry ?? p.y) + R(1.5, 3.4), p.rz + S(1), S(0.6), R(-0.4, 0.6), S(0.6), R(0.09, 0.17), R(1.6, 2.8), i % 2 ? GOLD : WHITE, 0.8, rnd() * 0.5); } }

  // ---------- 拖尾残影 ----------
  _ghost(k, e, match, view) {
    const c = k.c || this._color(k.owner, match, view), g = this.ghosts.length < 40 ? {} : this.ghosts.shift();
    g.x = e.x; g.y = e.y; g.z = e.z; g.vx = k.vx; g.vy = k.vy; g.vz = k.vz; g.g = k.g; g.age = k.age; g.ox = k.ox; g.oy = k.oy; g.oz = k.oz; g.slot = k.slot; g.t = 0; g.c = c; this.ghosts.push(g);
  }
  /** 出膛即命中：没有见过这颗弹体，补一段枪口到命中点的拖尾 */
  _instant(e, match, view) {
    const p = match.players[e.owner], m = p && e.slot < 7 && view.muzzle?.(e.owner, V); if (!m) return; const w = armOf(e.slot), d = Math.hypot(e.x - V.x, e.y - V.y, e.z - V.z), sp = w.speed; if (d > 4 || !p.alive) return;
    this.ghosts.push({ x: e.x, y: e.y, z: e.z, vx: (e.x - V.x) / d * sp, vy: (e.y - V.y) / d * sp, vz: (e.z - V.z) / d * sp, g: 0, age: d / sp, ox: 0, oy: 0, oz: 0, slot: e.slot, t: 0, c: this._color(e.owner, match, view) });
  }

  _shots(dt, view, match) {
    const a = view.alpha, sh = this.shots, sp = this.sp, cam = this.stage.camera.position; this.fixedStep++;
    for (const q of match.projectiles) {
      const sl = LOOK[q.slot], k = this._track(q, match, view), w = armOf(sl), c = sl === 6 ? NADE_C : k.c || this._color(q.owner, match, view), foe = match.siege ? q.owner < 0 : q.owner !== view.meId && (match.mode === 'ffa' || !view.me || match.players[q.owner].team !== view.me.team);
      k.seen = this.fixedStep; const age = Math.max(0, match.time - q.born - (1 - a) * TICK); k.age = age; k.vx = q.vx; k.vy = q.vy; k.vz = q.vz;
      const bt = sl === 0 ? 0.24 : sl === 3 ? 0.2 : 0.13, zz = 1 - clamp(age / bt, 0, 1), f = zz * zz;
      const bx = q.px + (q.x - q.px) * a, by = q.py + (q.y - q.py) * a, bz = q.pz + (q.z - q.pz) * a, x = bx + k.ox * f, y = by + k.oy * f, z = bz + k.oz * f;
      const still = !!q.rest, v = still ? 1 : Math.hypot(q.vx, q.vy, q.vz) || 1, dx = still ? 1 : q.vx / v, dy = q.vy / v, dz = q.vz / v, far = Math.hypot(x - cam.x, y - cam.y, z - cam.z);
      const T = [0.13, 0.12, 0.1, 0.3, 0.1, 0.16, still ? 0 : Math.min(0.16, this.t - (k.cut ?? -9))][sl], wd = [0.12, 0.095, 0.08, 0.3, 0.1, 0.15, 0.17][sl] * (1 + (q.charge || 0) * 0.35);
      const N = sl === 6, blink = N ? blinkOf(age / w.fuse) : 0; sh.ball(x, y, z, N ? 0.185 + 0.03 * blink : sl === 3 ? 0.25 : q.r * (sl ? 0.95 : 1.05), dx, dy, dz, [1.12, 1.6, 1.85, 1.12, 1, 1.3, 1][sl], N ? 0.95 + 1.1 * blink : lerp(0.96, c[0], 0.36), N ? 0.1 + 0.75 * blink : lerp(0.98, c[1], 0.36), N ? 0.08 + 0.3 * blink : lerp(1, c[2], 0.36), (sl === 6 ? (k.roll = (k.roll || 0) + (still ? 0 : v * dt * 3)) : age * [9, 26, 26, 13, 9, 22][sl]) + k.ph, foe ? 0.34 : 0.2, k.ph);
      sh.trail(bx, by, bz, q.g, q.vx, q.vy, q.vz, age, k.ox, k.oy, k.oz, bt, c[0], c[1], c[2], [0.62, 0.85, 0.85, 0.7, 0.7, 1.1, 0.8][sl] * (foe ? 1.1 : 0.9), 0, Math.min(age, T), wd, foe ? 0.55 : 0.38);
      if (sl === 6) this._fuse(q, k, w, x, y, z, age, v, still, match, view);
      // 敌弹加一圈淡光晕，远处也能看见来向
      if (sl === 5) sp.put(x, y, z, 0.62, F.star, 2.4, 1.5, 0.5, 0.95, 1, age * 9);
      if (q.slot === 7) sp.put(x, y, z, 0.36, F.streak, c[0] * 1.7, c[1] * 1.7, c[2] * 1.7, 0.9, 1, 0, q.vx, q.vy, q.vz, 0.075);   // 冰雹：一道光痕
      if (foe || sl === 3) sp.put(x, y, z, (sl === 3 ? 1.15 : 0.42) * (1 + far * 0.012), F.glow, c[0], c[1], c[2], sl === 3 ? 0.42 : 0.55);
      this._shed(sl, k, x, y, z, dx, dy, dz, far, dt);
      k.x = x; k.y = y; k.z = z;
    }
    for (const [id, k] of this.tracks) if (k.seen !== this.fixedStep) { this.tracks.delete(id); this.free.push(k); }
    for (let i = this.ghosts.length - 1; i >= 0; i--) {
      const g = this.ghosts[i]; g.t += dt; const L = [0.16, 0.14, 0.12, 0.4, 0.1, 0.16, 0.1][g.slot], u = g.t / L; if (u >= 1) { this.ghosts.splice(i, 1); continue; }
      const T = Math.min(g.age, [0.13, 0.12, 0.1, 0.3, 0.1, 0.16, 0.1][g.slot]); if (T > 0.002) sh.trail(g.x, g.y, g.z, g.g, g.vx, g.vy, g.vz, g.age, g.ox, g.oy, g.oz, 0.15, g.c[0], g.c[1], g.c[2], 0.7 * (1 - u), 0, T * (1 - u * 0.5), [0.12, 0.095, 0.08, 0.3, 0.1, 0.15, 0.15][g.slot] * (1 + u), 0.35 * (1 - u));
    }
  }
  /** 沿途洒落的雪尘；按路程计数，与帧率无关 */
  _shed(sl, k, x, y, z, dx, dy, dz, far, dt) {
    if (dt <= 0) return; const L = Math.hypot(x - k.x, y - k.y, z - k.z), gap = [1.5, 2.6, 3.4, 0.42, 9, 1.8, 0.8][sl] / this.k * (far > 30 ? 2 : 1); k.acc += L; let n = 0;
    while (k.acc > gap && n++ < 14) {
      k.acc -= gap; const u = clamp(1 - k.acc / Math.max(L, 1e-3), 0, 1), px = lerp(k.x, x, u), py = lerp(k.y, y, u), pz = lerp(k.z, z, u);
      if (sl === 3) {
        const s = this._puff(px - dx * 0.2, py - dy * 0.2, pz - dz * 0.2, -dx * 1.6 + S(0.5), -dy * 1.6 + S(0.5) + 0.2, -dz * 1.6 + S(0.5), 0.2, R(0.55, 0.85), R(0.5, 0.85), 0.5); s.k = 2.2; this.load_ -= s.s1 * s.s1 * 0.5;
        if (rnd() < 0.55) { const e = this._spark(px, py, pz, -dx * 4 + S(2.2), -dy * 4 + S(2.2), -dz * 4 + S(2.2), R(0.05, 0.1), R(0.25, 0.5), [1.5, 2.1, 3], 1, F.star, 5, 1.5); e.spin = S(9); }
      } else this._spray(px, py, pz, dx * 2 + S(0.5), S(0.5), dz * 2 + S(0.5), 0.06, R(0.18, 0.34), R(0.25, 0.4), 0.6, -999, F.dust).g = 2.5;
    }
  }

  // ---------- 角色身上的持续效果 ----------
  _newPst() { return { foot: 1, breath: R(0.5, 2.5), col: 0, up: 0, run: 0, aura: 0, charge: 0 }; }
  _players(dt, view, match) {
    if (dt <= 0) return; const cam = this.stage.camera.position, t = match.time, near = view.camDist < 0.9;
    for (const p of match.players) {
      const st = this.pst[p.id] || (this.pst[p.id] = this._newPst()); if (!p.alive) continue;
      const x = p.rx, y = p.ry, z = p.rz, d = Math.hypot(x - cam.x, y - cam.y, z - cam.z); if (d > 48) continue;
      const s = Math.sin(p.ryaw), c = Math.cos(p.ryaw), me = p.id === view.meId, sp = Math.hypot(p.vx, p.vz), lod = this.k * (d > 22 ? 0.45 : 1);
      if (p.collecting) {
        // 雪从脚前卷起，划一道弧线进背包
        st.col += dt * (p.collectPile >= 0 ? 60 : 38) * lod; const L = 0.46, bx = x + s * 0.2, bz = z + c * 0.2, by = y + 1.02;
        while (st.col >= 1) {
          st.col--; const a = rnd() * TAU, r = R(0.25, 0.85), px = x - s * 0.55 + Math.cos(a) * r, pz = z - c * 0.55 + Math.sin(a) * r, py = y + 0.05, k = rnd(), G = 9;
          const q = k < 0.5 ? this._spray(px, py, pz, 0, 0, 0, R(0.24, 0.42), 0.14, L * R(0.85, 1.15), 1, -999) : k < 0.72 ? this._puff(px, py, pz, 0, 0, 0, 0.22, 0.3, L, 0.8) : this._flake(px, py, pz, 0, 0, 0, R(0.1, 0.17), L, [1.0, 1.15, 1.4], 0.7); if (k < 0.5) q.glow = 0.25;
          q.k = 0; q.g = G; q.sway = 0; q.vx = (bx - px) / q.life; q.vz = (bz - pz) / q.life; q.vy = (by - py + 0.5 * G * q.life * q.life) / q.life;
        }
        if (rnd() < dt * 12 * lod) this._puff(x - s * 0.55 + S(0.35), y + 0.1, z - c * 0.55 + S(0.35), S(0.9), R(0.5, 1.1), S(0.9), 0.2, 0.65, 0.6, 0.7, y); if (rnd() < dt * 6 * lod) this._chunk(x - s * 0.5 + S(0.3), y + 0.1, z - c * 0.5 + S(0.3), s * 1.2 + S(0.8), R(2, 3.4), c * 1.2 + S(0.8), R(0.03, 0.06), y, 0.9);
      }
      if (p.upgrading > 0) { st.up += dt * 34 * lod; while (st.up >= 1) { st.up--; const g = rnd() < 0.45; this._orbit(x, y + 0.05, z, R(0.62, 0.95), R(1.3, 2), t * 7 + rnd() * TAU, 6.5, g ? R(0.16, 0.28) : R(0.13, 0.2), R(0.6, 0.9), g ? GOLD : [1.0, 1.1, 1.3], g ? 1 : 0.7, g ? F.star : F.flake + ((rnd() * 3) | 0), -0.55); } }
      const boost = t < p.speedUntil;
      if (boost && sp > 2) { st.run += dt * 16 * lod; while (st.run >= 1) { st.run--; const q = this._spark(x + S(0.28), y + R(0.15, 1.2), z + S(0.28), -p.vx * 0.15, S(0.2), -p.vz * 0.15, 0.05, R(0.22, 0.4), [0.7, 1.9, 0.75], 0.75, F.streak, 0, 1); q.stretch = 6; q.vx = p.vx * 0.02 - p.vx * 0.2; q.vz = p.vz * 0.02 - p.vz * 0.2; if (rnd() < 0.3) this._puff(x, y + 0.08, z, S(0.4), 0.4, S(0.4), 0.12, 0.45, 0.4, 0.3, y); } }
      const prot = t < p.protectUntil && p.protectUntil - t < 3; if (prot && !(me && near)) { st.aura += dt * 9 * lod; while (st.aura >= 1) { st.aura--; this._orbit(x, y + R(0.1, 1.1), z, 0.62, R(0.1, 0.5), rnd() * TAU, 2.2, R(0.07, 0.12), R(0.7, 1), [1, 1.2, 1.5], 0.9, F.flake + ((rnd() * 3) | 0)); } }
      if (p.charging && p.slot === 0 && d < 26) { st.charge += dt * 20 * lod; while (st.charge >= 1) { st.charge--; if (view.muzzle?.(p.id, V)) { const a = rnd() * TAU, q = this._spray(V.x + Math.cos(a) * 0.22, V.y + S(0.2), V.z + Math.sin(a) * 0.22, 0, 0, 0, 0.16, 0.05, 0.2, 0.8, -999, F.dust); q.g = 0; q.k = 0; q.vx = (V.x - q.x) / 0.22; q.vy = (V.y - q.y) / 0.22; q.vz = (V.z - q.z) / 0.22; } } }
      // 白气
      if (d < 15 && !(me && near)) { st.breath -= dt * (sp > 3 ? 1.7 : 1); if (st.breath <= 0) { st.breath = R(2, 3.1); const n = this.k < 0.6 ? 1 : 3; for (let i = 0; i < n; i++) { const q = this._puff(x - s * 0.34, y + 1.27, z - c * 0.34, -s * R(0.5, 1) + p.vx * 0.55, 0.12, -c * R(0.5, 1) + p.vz * 0.55, 0.05, R(0.2, 0.34), R(0.7, 1.1), 0.24); q.f = F.haze + (i & 1); q.delay = i * 0.09; q.g = -0.5; q.k = 2; q.fin = 0.15; } } }
    }
  }

  /** 榴弹的引信：越接近爆炸闪得越快；自己的榴弹滚慢以后在地上画出爆炸范围 */
  _fuse(q, k, w, x, y, z, age, v, still, match, view) {
    const u = clamp(age / w.fuse, 0, 1), b = blinkOf(u); this.sp.put(x, y + 0.05, z, 0.55 + 0.75 * b * (0.4 + u), F.glow, 3.4, 0.9 + 0.5 * b, 0.3, 0.45 + 0.5 * b);
    if (q.owner === view.meId && !q.pellet && !k.ring && (still || (age > 0.5 && v < 4.5))) { k.ring = true; const r = w.splashRadius * (match.x ? match.x.radiusMul(match.players[q.owner]) : 1), fl = this.world.heightAt(x, z); if (y - fl < 1) this._ringG(x, fl, z, r * 0.9, r, Math.max(0.15, w.fuse - age), ORANGE_, 0.85, 0.16); }
  }

  /** 抛物线与落点圈，只给本地玩家：徒手蓄力，以及按住瞄准的火箭筒和榴弹炮（圈就是爆炸范围） */
  _aim(dt, view, match) {
    const me = view.me, big = me && view.holdAim && me.slot > 0 ? armOf(me.slot).splashRadius : 0, on = me && me.alive && match.state === 'playing' && (big > 0 || (me.charging && me.slot === 0 && me.charge > 0.02)); this.aimK = clamp(this.aimK + (on ? dt * 9 : -dt * 14), 0, 1);
    if (!on) { this.marker.mesh.visible = false; return; }
    const pts = match.predict(me), n = pts.length / 3, ddx = me.rx - me.x, ddy = me.ry - me.y, ddz = me.rz - me.z, ch = big ? 0.75 : me.charge, k = this.aimK, cam = this.stage.camera.position;
    let ox = 0, oy = 0, oz = 0; if (view.muzzle?.(me.id, V)) { ox = V.x - pts[0] - ddx; oy = V.y - pts[1] - ddy; oz = V.z - pts[2] - ddz; if (Math.hypot(ox, oy, oz) > 2) ox = oy = oz = 0; }
    const full = ch >= 1, G0 = 0.62, r = lerp(0.85, 2.0, ch), g = lerp(1.15, 1.25, ch), b = lerp(1.6, 0.45, ch), flow = (this.t * 1.6) % 1; let acc = (flow - 1) * G0 - 0.7, tot = 0;
    for (let i = 1; i < n; i++) {
      const ax = pts[i * 3 - 3], ay = pts[i * 3 - 2], az = pts[i * 3 - 1], bx = pts[i * 3], by = pts[i * 3 + 1], bz = pts[i * 3 + 2], l = Math.hypot(bx - ax, by - ay, bz - az); acc += l;
      while (acc > 0) { const u = clamp(1 - acc / l, 0, 1), at = tot + l * u, f = Math.max(0, 1 - at / 5), q = f * f, x = ax + (bx - ax) * u + ddx + ox * q, y = ay + (by - ay) * u + ddy + oy * q, z = az + (bz - az) * u + ddz + oz * q, dc = Math.hypot(x - cam.x, y - cam.y, z - cam.z); acc -= Math.max(G0, dc * 0.075); this.sp.put(x, y, z, Math.max(0.06, dc * 0.0085) * (full ? 1.15 + 0.12 * Math.sin(this.t * 14) : 1), F.disc, r, g, b, 0.85 * k * clamp((dc - 0.9) * 1.2, 0, 1)); }
      tot += l;
    }
    const e = n * 3 - 3, x = pts[e], y = pts[e + 1], z = pts[e + 2], lx = x - pts[e - 3], ly = y - pts[e - 2], lz = z - pts[e - 1], L = Math.hypot(lx, ly, lz) || 1, h = this.world.raycast(pts[e - 3], pts[e - 2], pts[e - 1], lx / L, ly / L, lz / L, L + 0.25, SHOT), M = this.marker;
    if (big) { this._blast(match, me, h, x, y, z, big, k, view); return; }
    if (!h) { M.mesh.visible = false; return; }
    const dc = Math.hypot(x - cam.x, y - cam.y, z - cam.z), foe = view.aim.enemy >= 0; M.mesh.visible = true; M.u.uPos.value.set(x, y, z); M.u.uNor.value.set(h.nx, h.ny, h.nz);
    M.u.uK.value.set(this.t * 2, Math.max(0.3, dc * 0.021) * lerp(1.25, 1, ch), k * 0.9, 0); if (foe) M.u.uCol.value.set(1.9, 0.5, 0.25); else M.u.uCol.value.set(r, g, b);
  }

  /** 按住瞄准时的爆炸范围圈 */
  _blast(match, me, h, x, y, z, r, k, view) {
    const M = this.marker, R0 = r * (match.x ? match.x.radiusMul(me) : 1), foe = view.aim.enemy >= 0; let nx = 0, ny = 1, nz = 0;
    if (h && h.ny < 0.6) { nx = h.nx; ny = h.ny; nz = h.nz; } else { const g = this.world.raycast(x, y + 0.4, z, 0, -1, 0, 6, SHOT); if (!g) { M.mesh.visible = false; return; } y = g.y; nx = g.nx; ny = g.ny; nz = g.nz; }
    M.mesh.visible = true; M.u.uPos.value.set(x + nx * 0.08, y + ny * 0.08, z + nz * 0.08); M.u.uNor.value.set(nx, ny, nz); M.u.uK.value.set(this.t * 1.2, ny > 0.6 ? R0 / 0.84 : 0.9, k * 0.9, ny > 0.6 ? 1 : 0); if (foe) M.u.uCol.value.set(1.9, 0.5, 0.25); else M.u.uCol.value.set(2.0, 1.25, 0.45);
  }

  update(dt, view, match) {
    if (!this.ps) return; const st = this.stage, cam = st.camera; this.k = st.quality === 'low' ? 0.42 : st.quality === 'medium' ? 0.7 : 1; if (match?.siege) this.k *= this._thrift(dt);
    this.t += dt; this.load_ *= Math.exp(-1.7 * dt); FXU.uTime.value = this.t; for (const s of this.systems) s.now = this.t;
    FXU.uPx.value = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(320, innerHeight); if (st.scene.fog) FXU.uFogD.value = st.scene.fog.density ?? 0.0075;
    this.shots.start(); this.sp.start(this.t);
    if (match) { this._shots(dt, view, match); this._players(dt, view, match); this._aim(dt, view, match); this._pickups(dt, match); if (match.x) this._xmas(dt, view, match); if (match.siege) this._siege(dt, view, match); } else { this.marker.mesh.visible = false; if (dt > 0) this._idle(dt, view); }
    for (let i = this.pocks.length - 1; i >= 0; i--) { const p = this.pocks[i]; if (this.t >= p.t) { if (this.world.surfaceAt(p.x, p.z) === 'snow') this.stage.stampSnow(p.x, p.z, p.r, 0.6, 0, 0, 0); this.pocks.splice(i, 1); } }
    this.shots.finish(); this.sp.finish(); for (const s of this.systems) s.flush(this.t);
  }
  /** 道具偶尔闪一下，方便远处发现 */
  _pickups(dt, m) { for (const p of m.pickups) if (p.active && rnd() < dt * 1.3 * this.k) this._spark(p.x + S(0.25), p.y + R(0.3, 0.8), p.z + S(0.25), 0, 0.25, 0, R(0.12, 0.24), R(0.3, 0.5), p.kind === 'cocoa' ? [2.2, 1.2, 0.6] : p.kind === 'bag' ? ICE : GOLD, 0.85); }
  /** 大厅与领奖台：慢悠悠落下的金箔与雪花 */
  _idle(dt, view) {
    const res = view.screen === 'results', L = this.world.layout, o = res ? L.podium : L.lobby; if (!o) return; this.amb += dt * (res ? 20 : 2.5) * this.k;
    while (this.amb >= 1) { this.amb--; const gold = res && rnd() < 0.5, w = res ? 4.6 : 3, x = o.x + S(w), z = o.z + S(res ? 2.5 : 2), y = this.world.heightAt(o.x, o.z) + R(2.6, 4.4), q = this._flake(x, y, z, S(0.4), -0.5, S(0.4), R(0.05, 0.12), R(3, 4.6), gold ? GOLD : WHITE, gold ? 0.8 : 0.3); q.k = 1.2; q.g = 0.9; q.sway = 0.22; q.floor = this.world.heightAt(o.x, o.z); if (gold && rnd() < 0.5) q.f = F.star; }
  }
}
const SHOT = { shot: true }, blinkOf = (u) => 0.5 + 0.5 * Math.sin(TAU * (2.2 * u + 5.5 * u * u * u) - 1.5), NADE_C = [2.0, 1.15, 0.5], ORANGE_ = [2.2, 1.0, 0.35];
Object.assign(Fx.prototype, xmasFx, siegeFx, siegeShow);
