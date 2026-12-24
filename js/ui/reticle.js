// 准星画布：散布、蓄力环、装填/升级环、命中标记、受击方向。只有状态变化时才重画。
import { armOf, SNOW } from '../config.js';
import { clamp } from '../core/util.js';

const SIZE = 264, C = SIZE / 2, TAU = Math.PI * 2;
const INK = 'rgba(5,26,21,.72)', PAPER = '#fff8e8', RED = '#ff5a45', GOLD = '#ffc24d', ICE = '#d8f0ff';

export class Reticle {
  constructor(canvas) { this.cv = canvas; this.g = canvas.getContext('2d'); this.hits = []; this.mark = null; this.sig = ''; this.resize(); }
  resize() { const d = Math.min(window.devicePixelRatio || 1, 2); this.cv.width = this.cv.height = SIZE * d; this.d = d; this.sig = ''; }
  reset() { this.hits.length = 0; this.mark = null; this.sig = ''; }
  /** kind: 0 普通 1 爆头 2 击倒 */
  hit(kind, t) { if (!this.mark || kind >= this.mark.kind || t - this.mark.t > 0.16) this.mark = { kind, t }; }
  hurt(dx, dz, power, t) {
    const a = Math.atan2(-dz, -dx);
    for (const q of this.hits) if (Math.abs(Math.atan2(Math.sin(q.a - a), Math.cos(q.a - a))) < 0.35) { q.t = t; q.a = a; q.p = Math.max(q.p, power); return; }
    this.hits.push({ a, t, p: power }); if (this.hits.length > 5) this.hits.shift();
  }

  update(t, me, view, playing) {
    const w = armOf(me.slot), cam = view.camera, f = innerHeight / 2 / Math.tan((cam.fov * Math.PI) / 360);
    const sd = w.spread + me.bloom + (me.grounded ? 0 : w.spread * 1.5);
    const alive = me.alive, gap = Math.round(clamp(sd * f, 0, 60) * 2) / 2, enemy = view.aim.enemy >= 0 || view.aim.foe >= 0, blocked = view.aim.blocked;
    const charge = me.charging ? me.charge : -1, rel = me.reloading > 0 ? Math.max(0, 1 - me.reloading / (w.reload * (me.xs?.perks.r_mag ? 1 / (1 + 0.25 * me.xs.perks.r_mag) : 1))) : -1, up = me.upgrading > 0 ? 1 - me.upgrading / SNOW.upgradeTime : -1;
    const mk = this.mark && t - this.mark.t < 0.34 ? (t - this.mark.t) / 0.34 : -1;
    while (this.hits.length && t - this.hits[0].t > 1.3) this.hits.shift();
    const hs = this.hits.filter((q) => t - q.t < 1.3);
    const sig = !alive && !hs.length ? 'off' : `${me.slot}|${gap}|${enemy}|${blocked}|${view.holdAim}|${charge.toFixed(2)}|${me.slot === 4 ? Math.max(0, me.cool).toFixed(1) : ''}|${rel.toFixed(2)}|${up.toFixed(2)}|${mk.toFixed(2)}|${playing}|${hs.length ? `${t.toFixed(2)}${me.ryaw.toFixed(2)}` : ''}`;
    if (sig === this.sig) return; this.sig = sig;
    const g = this.g; g.setTransform(this.d, 0, 0, this.d, 0, 0); g.clearRect(0, 0, SIZE, SIZE); g.translate(C, C);
    if (sig === 'off') return;
    if (alive) {
      const col = enemy ? RED : PAPER;
      if (me.slot === 4) this._claw(col, me.cool > 0 ? 1 - me.cool / w.interval : -1, enemy); else if (me.slot === 5) this._star(col, gap, enemy); else if (me.slot === 0) this._hand(col, charge, enemy); else if (me.slot === 3 || me.slot === 6) this._rocket(col, enemy, view.holdAim); else this._ticks(col, me.slot === 1 ? 8 : 7, gap + (me.slot === 1 ? 6 : 5), enemy, me.slot === 2);
      if (blocked) { this._path((c) => { c.moveTo(-7, -7); c.lineTo(7, 7); c.moveTo(7, -7); c.lineTo(-7, 7); }, GOLD, 3); }
      if (rel >= 0) this._ring(27, rel, PAPER, 3.5); if (up >= 0) this._ring(30, up, GOLD, 5);
      if (mk >= 0) this._mark(mk);
    }
    const s = Math.sin(me.ryaw), k = Math.cos(me.ryaw);
    for (const q of hs) {
      const dx = Math.cos(q.a), dz = Math.sin(q.a), x = dx * k - dz * s, y = -dx * s - dz * k, a = Math.atan2(x, y) - Math.PI / 2, age = (t - q.t) / 1.3, w2 = 0.2 + q.p * 0.22;
      g.globalAlpha = clamp((1 - age) * 1.6, 0, 1);
      g.beginPath(); g.arc(0, 0, 118, a - w2, a + w2); g.arc(0, 0, 106 - q.p * 6, a + w2 * 0.82, a - w2 * 0.82, true); g.closePath();
      g.fillStyle = '#e02f36'; g.fill(); g.lineWidth = 2; g.strokeStyle = '#fff1dc'; g.stroke(); g.globalAlpha = 1;
    }
  }

  _path(f, col, w) { const g = this.g; g.lineCap = 'butt'; g.beginPath(); f(g); g.strokeStyle = INK; g.lineWidth = w + 2.4; g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
  _dot(col, r) { const g = this.g; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fillStyle = col; g.fill(); g.lineWidth = 1.4; g.strokeStyle = INK; g.stroke(); }
  _ring(r, v, col, w) { this._path((c) => c.arc(0, 0, r, 0, TAU), 'rgba(255,248,232,.22)', w); this._path((c) => c.arc(0, 0, r, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(v, 0.001, 1)), col, w); }
  _ticks(col, len, gap, enemy, dot) {
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this._path((c) => { c.moveTo(x * gap, y * gap); c.lineTo(x * (gap + len), y * (gap + len)); }, col, 2.6);
    if (dot || enemy) this._dot(col, enemy ? 2.4 : 1.8);
  }
  _hand(col, v, enemy) {
    this._dot(col, 2.6);
    if (v < 0) { for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; this._path((c) => c.arc(0, 0, 15, a - 0.32, a + 0.32), col, enemy ? 3 : 2.2); } return; }
    const full = v >= 0.995; this._ring(full ? 19 : 17, v, full ? GOLD : ICE, full ? 5.5 : 4);
  }
  _rocket(col, enemy, hold) {
    if (hold) for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; this._path((c) => c.arc(0, 0, 29, a - 0.2, a + 0.2), GOLD, 4); }   // 按住瞄准中，松开发射
    this._dot(col, 2.2);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; this._path((c) => c.arc(0, 0, 21, a + 0.28, a + Math.PI / 2 - 0.28), col, enemy ? 3.4 : 2.6); }
    this._path((c) => { c.moveTo(-6, 9); c.lineTo(0, 13); c.lineTo(6, 9); }, col, 2.2);
  }
  /** 镰刀：左右两道弧，挥完收拢 */
  _claw(col, cool, enemy) {
    const r = cool >= 0 ? 17 + 7 * cool : 24; this._dot(col, 2.4);
    for (const a of [0, Math.PI]) this._path((c) => c.arc(0, 0, r, a - 0.62, a + 0.62), cool >= 0 ? 'rgba(255,248,232,.6)' : col, enemy ? 4.4 : 3.2);
    this._path((c) => { c.moveTo(-5, 13); c.lineTo(0, 9); c.lineTo(5, 13); }, col, 2.2);
  }
  _star(col, gap, enemy) {
    const r = 13 + gap; this._dot(col, 2.2);
    for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, x = Math.cos(a), y = Math.sin(a); this._path((c) => { c.moveTo(x * r - y * 6, y * r + x * 6); c.lineTo(x * (r - 6), y * (r - 6)); c.lineTo(x * r + y * 6, y * r - x * 6); }, enemy ? col : GOLD, 3); }
  }
  _mark(v) {
    const k = this.mark.kind, g = this.g, r0 = (k === 2 ? 12 : 9) + v * (k === 2 ? 9 : 4), len = k === 2 ? 13 : k === 1 ? 10 : 7;
    g.globalAlpha = 1 - v * v;
    for (const [x, y] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) this._path((c) => { c.moveTo(x * r0 * 0.707, y * r0 * 0.707); c.lineTo(x * (r0 + len) * 0.707, y * (r0 + len) * 0.707); }, k === 2 ? RED : k === 1 ? GOLD : '#fff', k ? 3.8 : 2.8);
    g.globalAlpha = 1;
  }
}
