// 小地图：以自己为中心、随视角旋转。静态底图只画一次，动态层约 30 Hz。
import { SIDES, GUN } from '../data/siege.js';
import { clamp } from '../core/util.js';
import { TEAMS, XTEAMS } from '../config.js';

const COL = { snow: '#e4edf2', plaza: '#cbbfa8', road: '#b7ad9a', ice: '#a4d3ea', building: '#2a4d43', wall: '#7c8a86', tree: '#4f8f70' };
const RANGE = 34, TAU = Math.PI * 2;

export class MiniMap {
  constructor(canvas) { this.cv = canvas; this.g = canvas.getContext('2d'); this.acc = 1; this.px = 0; }
  resize() { const w = this.cv.clientWidth; if (!w) return; const d = Math.min(devicePixelRatio || 1, 2); if (w * d === this.px) return; this.px = this.cv.width = this.cv.height = Math.round(w * d); this.d = d; if (this.layout) this._base(); }

  bind(layout) { this.layout = layout; this.px = 0; this.resize(); }

  _base() {
    const L = this.layout, b = L.bounds, s = this.px / (RANGE * 2), pad = 6; this.s = s; this.ox = b.minX - pad; this.oz = b.minZ - pad;
    const c = this.base = document.createElement('canvas'); c.width = Math.ceil((b.maxX - b.minX + pad * 2) * s); c.height = Math.ceil((b.maxZ - b.minZ + pad * 2) * s);
    const g = c.getContext('2d'); g.fillStyle = '#8aa1a6'; g.fillRect(0, 0, c.width, c.height); g.scale(s, s); g.translate(-this.ox, -this.oz);
    g.fillStyle = COL.snow; g.fillRect(b.minX, b.minZ, b.maxX - b.minX, b.maxZ - b.minZ);
    let list = L.minimap || [];
    if (!list.length) list = L.colliders.filter((q) => !q.noWalk).map((q) => { if (q.type === 'cyl') return { type: 'circle', x: q.x, z: q.z, r: q.r, kind: q.mat === 'foliage' ? 'tree' : 'wall' }; const k = Math.cos(q.yaw || 0), n = Math.sin(q.yaw || 0); return { type: 'poly', kind: q.y1 > 3 ? 'building' : 'wall', pts: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const x = u * q.hx, z = v * q.hz; return [q.x + x * k + z * n, q.z - x * n + z * k]; }) }; });
    for (const kind of ['plaza', 'road', 'ice', 'wall', 'building', 'tree']) for (const m of list) {
      if (m.kind !== kind) continue;
      g.beginPath();
      if (m.type === 'circle') g.arc(m.x, m.z, m.r, 0, TAU); else m.pts.forEach((p, i) => { const x = Array.isArray(p) ? p[0] : p.x, z = Array.isArray(p) ? p[1] : p.z; if (i) g.lineTo(x, z); else g.moveTo(x, z); });
      g.closePath(); g.fillStyle = COL[kind]; g.fill();
      if (kind === 'building') { g.lineWidth = 0.55; g.strokeStyle = '#fbf6ea'; g.stroke(); }
    }
  }

  /** seen: Map id→最近暴露时间 */
  update(dt, match, me, seen, t) {
    this.acc += dt; if (this.acc < 1 / 30 || !this.base) return; this.acc = 0;
    const g = this.g, P = this.px, h = P / 2, s = this.s, d = this.d, yaw = me.ryaw, sn = Math.sin(yaw), cs = Math.cos(yaw);
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#8aa1a6'; g.fillRect(0, 0, P, P);
    const cy = h * 1.12;
    g.translate(h, cy); g.rotate(yaw); g.drawImage(this.base, (this.ox - me.rx) * s, (this.oz - me.rz) * s);
    g.setTransform(1, 0, 0, 1, 0, 0);
    const R = h - 7 * d;
    // 世界坐标 → 画布；clampEdge 时贴边
    const at = (x, z, edge) => { const u = (x - me.rx) * s, v = (z - me.rz) * s; let X = u * cs - v * sn + h, Y = u * sn + v * cs + cy; const q = Math.hypot(X - h, Y - h); if (q > R) { if (!edge) return null; X = h + ((X - h) / q) * R; Y = h + ((Y - h) / q) * R; } return [X, Y, q > R]; };
    const dot = (p, r, fill, line = '#0c2a23', lw = 1.4) => { g.beginPath(); g.arc(p[0], p[1], r * d, 0, TAU); g.fillStyle = fill; g.fill(); g.lineWidth = lw * d; g.strokeStyle = line; g.stroke(); };
    for (const f of this.layout.fires || []) { const p = at(f.x, f.z); if (p) { g.beginPath(); g.arc(p[0], p[1], f.r * s, 0, TAU); g.fillStyle = 'rgba(240,138,40,.32)'; g.fill(); this._flame(p, d); } }
    // 雪堆：最近的一个贴边显示；捣蛋鬼用不上雪和道具，不画
    const T = match.x ? XTEAMS : TEAMS, ghoul = !!match.x && me.team === 1; let near = null, nd = 1e9;
    if (!ghoul) for (const q of match.piles) { const l = Math.hypot(q.x - me.rx, q.z - me.rz); if (q.amount > 12 && l < nd) { nd = l; near = q; } }
    this.nearest = near ? nd : -1;
    if (!ghoul) for (const q of match.piles) { const p = at(q.x, q.z, q === near); if (p) this._pile(p, d, q.amount / q.max, p[2]); }
    if (!ghoul) for (const it of match.pickups) if (it.active) { const p = at(it.x, it.z); if (p) this._item(p, it.kind, d); }
    // 抢礼物：两边的基地和地上的礼包；自己的基地和礼包在图外时贴边指路
    if (match.siege) {   // 无尽抵御：塔、陷阱、捣蛋鬼；下一波来的方向在备战时闪着提示
      const S = match.siege, c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => { const o = S.out(a * S.half, b * S.half); return at(o.x, o.z, false); });
      for (const w of S.guns) if (w.kind) {   // 四座炮塔各自的射界，跟着塔身一起转
        const o = S.gunAt(w.id), y = S.mid(w.id), r = 17, L = [at(o.x, o.z, false)]; for (let i = -4; i <= 4; i++) { const a = y + (i / 4) * GUN.arc; L.push(at(o.x - Math.sin(a) * r, o.z - Math.cos(a) * r, true)); } if (!L[0]) continue;
        g.beginPath(); L.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fillStyle = w.by === 0 ? 'rgba(255,211,107,.42)' : w.by > 0 ? 'rgba(255,248,232,.26)' : 'rgba(159,216,255,.2)'; g.fill();
      }
      if (c.every(Boolean)) { g.beginPath(); c.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fillStyle = '#b5523b'; g.fill(); g.lineWidth = 1.6 * d; g.strokeStyle = '#fff8e8'; g.stroke(); }
      for (const q of S.traps) { const p = at(q.x, q.z, false); if (p) dot(p, 2.2, '#ffd36b', '#5a3a1a', 1); }
      if (S.phase === 'build' && S.next && t % 1 < 0.6) for (const i of S.next.dirs) { const w = SIDES[i], p = at(w.x * 34, w.z * 34, true); if (p) this._diamond(p, 5 * d, '#ff8a3d', d); }
      for (const q of S.mobs.list) if (q.alive) { const p = at(q.x, q.z, q.T.boss); if (p) this._diamond(p, (q.T.boss ? 6.5 : 3.4) * d, q.T.air ? '#9a5be0' : '#e5383b', d); }
    }
    if (match.grab) {
      match.grab.bases.forEach((b, i) => { const p = at(b.x, b.z, i === me.team); if (p) this._home(p, p[2] ? 4.5 * d : Math.max(b.r * s, 6 * d), TEAMS[i].color, d); });
      for (const q of match.grab.parcels) if (q.by < 0) { const p = at(q.x, q.z, true); this._parcel(p[0], p[1], (p[2] ? 3.6 : 4.4) * d, d); }
    }
    // 捣蛋鬼闻得到人味：人类一直显示在小地图上，最近的一个贴边指路
    let prey = null; if (ghoul) { let b = 1e9; for (const o of match.players) if (o.alive && match.isEnemy(me, o)) { const l = Math.hypot(o.rx - me.rx, o.rz - me.rz); if (l < b) { b = l; prey = o; } } }
    for (const o of match.players) {
      if (o === me || !o.alive) continue;
      const mate = !match.isEnemy(me, o), haul = o.parcel >= 0; if (!mate && !ghoul && !haul && !(t - (seen.get(o.id) ?? -9) < 1.2)) continue;
      const p = at(o.rx, o.rz, mate || o === prey || haul); if (!p) continue;
      if (mate) this._arrow(p, o.ryaw - yaw, 4.6 * d, T[o.team].color, '#fff'); else { g.globalAlpha = ghoul || haul ? 1 : clamp((1.2 - (t - seen.get(o.id))) * 3, 0.2, 1); this._diamond(p, 5 * d, o.team >= 0 ? T[o.team].color : '#e5383b', d); g.globalAlpha = 1; }
      if (haul) this._parcel(p[0], p[1] - 8 * d, 3.2 * d, d);   // 扛着礼包的人所有人都看得见
    }
    this._arrow([h, cy], 0, 7.5 * d, '#f2b632', '#0c2a23');
  }

  _home(p, r, fill, d) { const g = this.g; g.beginPath(); g.arc(p[0], p[1], r, 0, TAU); g.globalAlpha = 0.45; g.fillStyle = fill; g.fill(); g.globalAlpha = 1; g.lineWidth = 3.4 * d; g.strokeStyle = '#fff8e8'; g.stroke(); g.lineWidth = 2 * d; g.strokeStyle = fill; g.stroke(); }
  /** 大礼包：绿盒子奶油色丝带，和金红色的补给礼物分开 */
  _parcel(x, y, r, d) { const g = this.g; g.lineWidth = 2.4 * d; g.strokeStyle = '#0c2a23'; g.strokeRect(x - r, y - r, r * 2, r * 2); g.fillStyle = '#22a565'; g.fillRect(x - r, y - r, r * 2, r * 2); g.fillStyle = '#fff3d2'; g.fillRect(x - r * 0.25, y - r, r * 0.5, r * 2); g.fillRect(x - r, y - r * 0.25, r * 2, r * 0.5); }
  _arrow(p, a, r, fill, line) { const g = this.g; g.save(); g.translate(p[0], p[1]); g.rotate(-a); g.beginPath(); g.moveTo(0, -r * 1.25); g.lineTo(r * 0.85, r); g.lineTo(0, r * 0.5); g.lineTo(-r * 0.85, r); g.closePath(); g.lineWidth = r * 0.42; g.strokeStyle = line; g.stroke(); g.fillStyle = fill; g.fill(); g.restore(); }
  _diamond(p, r, fill, d) { const g = this.g; g.beginPath(); g.moveTo(p[0], p[1] - r); g.lineTo(p[0] + r, p[1]); g.lineTo(p[0], p[1] + r); g.lineTo(p[0] - r, p[1]); g.closePath(); g.lineWidth = 2.4 * d; g.strokeStyle = '#fff'; g.stroke(); g.fillStyle = fill; g.fill(); }
  _pile(p, d, v, edge) { const g = this.g, r = (edge ? 4 : 5) * d; g.beginPath(); g.moveTo(p[0] - r * 1.35, p[1] + r * 0.8); g.quadraticCurveTo(p[0] - r, p[1] - r * 0.4, p[0] - r * 0.3, p[1] - r * 0.5); g.quadraticCurveTo(p[0] + r * 0.2, p[1] - r * 1.5, p[0] + r * 0.7, p[1] - r * 0.4); g.quadraticCurveTo(p[0] + r * 1.2, p[1] - r * 0.2, p[0] + r * 1.35, p[1] + r * 0.8); g.closePath(); g.lineJoin = 'round'; g.lineWidth = 2.6 * d; g.strokeStyle = '#1b5f86'; g.stroke(); g.fillStyle = v < 0.15 ? '#9db8c6' : '#fff'; g.fill(); }
  _flame(p, d) { const g = this.g, r = 4.4 * d; g.beginPath(); g.moveTo(p[0], p[1] - r * 1.4); g.quadraticCurveTo(p[0] + r * 1.3, p[1] - r * 0.1, p[0] + r * 0.7, p[1] + r * 0.8); g.quadraticCurveTo(p[0], p[1] + r * 1.4, p[0] - r * 0.7, p[1] + r * 0.8); g.quadraticCurveTo(p[0] - r * 1.3, p[1], p[0], p[1] - r * 1.4); g.lineWidth = 2 * d; g.strokeStyle = '#7a2c08'; g.stroke(); g.fillStyle = '#ff9a2e'; g.fill(); }
  _item(p, kind, d) {
    const g = this.g, r = 3.6 * d; g.lineWidth = 2 * d; g.strokeStyle = '#fff8e8';
    if (kind === 'gift') { g.strokeRect(p[0] - r, p[1] - r, r * 2, r * 2); g.fillStyle = '#c8262e'; g.fillRect(p[0] - r, p[1] - r, r * 2, r * 2); g.fillStyle = '#ffd37a'; g.fillRect(p[0] - r * 0.25, p[1] - r, r * 0.5, r * 2); g.fillRect(p[0] - r, p[1] - r * 0.25, r * 2, r * 0.5); } else { g.beginPath(); g.arc(p[0], p[1], r, 0, TAU); g.stroke(); g.fillStyle = kind === 'cocoa' ? '#7b4326' : '#dff2ff'; g.fill(); if (kind === 'bag') { g.lineWidth = 1.2 * d; g.strokeStyle = '#1b5f86'; g.stroke(); } }
  }
}
