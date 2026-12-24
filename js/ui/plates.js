// 头顶名牌、道具名牌与伤害飘字：DOM 池 + transform，投影自己算，不读布局。
import { PICKUPS, PLAYER, SNOW, XMAS } from '../config.js';
import { XICON, lifeOf } from './xmas.js';
import { clamp } from '../core/util.js';
import { L } from '../core/i18n.js';
import { h, ico, put, cls, sty, seticon } from './dom.js';
import { TEAM_ICON } from './icons.js';
import { wear } from './icons-wear.js';

export class Plates {
  constructor(root) { this.root = root; this.list = []; this.nums = []; this.m = new Float64Array(16); this.o = [0, 0, 0]; this.seen = new Map(); this.shot = new Map(); this.dealt = new Map(); this.rr = 0; for (let i = 0; i < 12; i++) { const e = h('b', { class: 'dmg num' }); e.style.visibility = 'hidden'; root.append(e); this.nums.push({ e, t: -9, v: 0, id: -1 }); }
    this.items = [0, 1].map(() => { const i = h('span', { class: 'ico' }), n = h('b'), f = h('em'), e = h('div', { class: 'plate-i' }, i, n, f); e.style.visibility = 'hidden'; root.append(e); return { e, i, n, f, it: null }; }); this.itemAt = 0;
    this.goals = Array.from({ length: 3 }, () => { const i = ico('gift'), n = h('b', { class: 'num' }), e = h('div', { class: 'goal-tag' }, i, n); e.style.visibility = 'hidden'; root.append(e); return { e, i, n }; });   // 抢礼物：最多同时 3 件，GRAB.max
    this.faces = Array.from({ length: 4 }, () => { const i = h('span'), e = h('div', { class: 'mood-pop' }, i); e.style.visibility = 'hidden'; root.append(e); return { e, i, t: -9, p: -1 }; });
  }

  bind(match) {
    for (const p of this.list) p?.e.remove(); this.list = []; this.seen.clear(); this.shot.clear(); this.dealt.clear(); for (const n of this.nums) n.t = -9; for (const q of this.items) { q.it = null; sty(q.e, 'visibility', 'hidden'); } this.itemAt = 0; for (const f of this.faces) { f.t = -9; sty(f.e, 'visibility', 'hidden'); }
    const me = match.players[0];
    for (const p of match.players) {
      if (p === me) { this.list.push(null); continue; }
      const fill = h('i'), i = p.team >= 0 && ico(''), e = h('div', { class: 'plate-n' }, h('span', null, i, h('b', null, p.name)), h('div', null, fill));
      e.style.visibility = 'hidden'; this.root.append(e); this.list.push({ e, i, fill, mate: false, los: -9 });
    }
    this.sides(match); for (const q of this.goals) sty(q.e, 'visibility', 'hidden');
    if (match.grab) this.home = { x: match.grab.base(me.team).x, y: match.grab.baseY(me.team) + 1.9, z: match.grab.base(me.team).z, team: me.team };
  }
  /** 敌我与队伍色；圣诞特供里有人换阵营时重来一遍 */
  sides(match) {
    const me = match.players[0], X = !!match.x; this.x = X;
    this.list.forEach((q, i) => {
      if (!q) return; const p = match.players[i], mate = !match.isEnemy(me, p); q.mate = mate; q.e.classList.toggle('mate', mate); q.e.classList.toggle('foe', !mate);
      if (p.team >= 0) { for (const k of [0, 1]) q.e.classList.toggle(`${X ? 'x' : 't'}${k}`, p.team === k); seticon(q.i, (X ? XICON : TEAM_ICON)[p.team]); }
    });
  }

  /** 合成视图投影矩阵；屏幕尺寸由外部缓存 */
  _matrix(cam) { const a = cam.projectionMatrix.elements, b = cam.matrixWorldInverse.elements, m = this.m; for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) m[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3]; }
  _project(x, y, z, W, H) { const m = this.m, w = m[3] * x + m[7] * y + m[11] * z + m[15]; if (w < 0.1) return false; this.o[0] = ((m[0] * x + m[4] * y + m[8] * z + m[12]) / w * 0.5 + 0.5) * W; this.o[1] = (0.5 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w * 0.5) * H; this.o[2] = w; return true; }

  /** 投影后收进画面内：看不见的目标贴在画面边上指方向（背后的贴左右两边）。o[0]、o[1] 是屏幕坐标 */
  _edge(x, y, z, W, H) {
    const m = this.m, w = m[3] * x + m[7] * y + m[11] * z + m[15], q = Math.max(0.1, Math.abs(w)); let X = (m[0] * x + m[4] * y + m[8] * z + m[12]) / q, Y = (m[1] * x + m[5] * y + m[9] * z + m[13]) / q;
    if (w < 0.1) { X = X < 0 ? -1 : 1; Y = 0; } this.o[0] = (clamp(X, -0.86, 0.86) * 0.5 + 0.5) * W; this.o[1] = (0.5 - clamp(Y, -0.4, 0.62) * 0.5) * H;
  }
  /** 抢礼物：空手时标出每件礼包（画面外的看小地图），扛着时只标自己的基地并一直指路 */
  _goals(match, me, W, H) {
    const G = match.grab, list = this.goals; let k = 0; const far = (x, z) => Math.round(Math.hypot(x - me.rx, z - me.rz));
    const set = (q, icon, d, c) => { seticon(q.i, icon); put(q.n, L(`${d} 米`, `${d} m`)); cls(q.e, 'foe', c === 'foe'); cls(q.e, 'mate', c === 'mate'); cls(q.e, 't0', c === 0); cls(q.e, 't1', c === 1); q.e.style.transform = `translate3d(${this.o[0].toFixed(1)}px,${this.o[1].toFixed(1)}px,0) translate(-50%,-100%)`; sty(q.e, 'visibility', 'visible'); };
    if (me.alive && match.state === 'playing') {
      if (me.parcel >= 0) { const b = this.home; this._edge(b.x, b.y, b.z, W, H); set(list[k++], 'home', far(b.x, b.z), b.team); } else for (const q of G.parcels) {
        const p = q.by >= 0 ? match.players[q.by] : null, x = p ? p.rx : q.x, z = p ? p.rz : q.z; if (k >= list.length) break;
        if (!this._project(x, p ? p.ry + 2.02 : q.y + 1.35, z, W, H) || this.o[0] < 0 || this.o[0] > W || this.o[1] < 0 || this.o[1] > H) continue;
        if (p) this.o[1] -= 30;   // 让出名牌的位置
        set(list[k++], 'gift', far(x, z), !p ? '' : match.isEnemy(me, p) ? 'foe' : 'mate');
      }
    }
    while (k < list.length) sty(list[k++].e, 'visibility', 'hidden');
  }

  /** 短时间内打中同一人的伤害合并成一个数字 */
  damage(ev, t) {
    this.dealt.set(ev.victim, t);
    let n = this.nums.find((q) => q.id === ev.victim && t - q.t < 0.32 && !q.ko);
    if (!n) { n = this.nums.reduce((a, b) => (b.t < a.t ? b : a)); n.id = ev.victim; n.v = 0; n.head = false; n.dx = (Math.random() - 0.5) * 26; }
    n.v += ev.dmg; n.head = n.head || ev.head; n.ko = ev.ko; n.t = t; n.x = ev.x; n.y = ev.y + 0.35; n.z = ev.z;
    put(n.e, Math.max(1, Math.round(n.v))); cls(n.e, 'head', n.head); cls(n.e, 'ko', ev.ko);
  }

  /** 头顶冒一个表情气泡 */
  emote(ev, t) {
    const f = this.faces.find((q) => q.p === ev.p) || this.faces.reduce((a, b) => (b.t < a.t ? b : a)); f.p = ev.p; f.t = t;
    if (f.mood !== ev.mood) { f.mood = ev.mood; f.i.innerHTML = wear(ev.mood || 'face'); } f.e.getAnimations?.({ subtree: true }).forEach((a) => { a.currentTime = 0; });
  }
  _faces(t, match, c, W, H) {
    for (const f of this.faces) {
      const p = t - f.t < 1.5 ? match.players[f.p] : null, q = p && this.list[f.p];
      // 敌人躲在墙后时不显示，免得暴露位置
      const on = p && p.alive && (!q || q.mate || t - q.los < 0.4) && Math.hypot(p.rx - c.x, p.rz - c.z) < 45 && this._project(p.rx, p.ry + (q ? 2.02 : 1.95), p.rz, W, H);
      if (on) f.e.style.transform = `translate3d(${this.o[0].toFixed(1)}px,${(Math.max(74, this.o[1] - (q ? 24 : 0))).toFixed(1)}px,0) translate(-50%,-100%)`;
      sty(f.e, 'visibility', on ? 'visible' : 'hidden');
    }
  }

  /** 身边 7 米内看得见的道具，最近的两个标出名称和作用（6 Hz 挑选，每帧只做投影） */
  _items(t, match, me, c, W, H) {
    if (t >= this.itemAt) {
      this.itemAt = t + 0.16; const near = [];
      if (me.alive && !(this.x && me.team === 1)) for (const it of match.pickups) { if (!it.active) continue; const d = Math.hypot(it.x - me.rx, it.z - me.rz); if (d < 7 && Math.abs(it.y - me.ry) < 3) near.push([d, it]); }
      near.sort((a, b) => a[0] - b[0]); let k = 0;
      for (const [, it] of near) { if (k >= 2) break; if (!match.world.clear(c.x, c.y, c.z, it.x, it.y + 0.6, it.z)) continue; const q = this.items[k++]; q.it = it; this._label(q, it, me); }
      while (k < 2) this.items[k++].it = null;
    }
    let px = -999, py = -999;
    for (const q of this.items) {
      const it = q.it, on = it && it.active && this._project(it.x, it.y + 1.12, it.z, W, H) && this.o[0] > 0 && this.o[0] < W && this.o[1] > 0 && this.o[1] < H;
      if (on) {
        const x = this.o[0]; let y = this.o[1]; if (Math.abs(x - px) < 170 && Math.abs(y - py) < 27) y = py - 27; px = x; py = y;   // 两块名牌挨着时上下错开
        q.e.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-100%)`;
      }
      sty(q.e, 'visibility', on ? 'visible' : 'hidden');
    }
  }
  _label(q, it, me) {
    let name = L('圣诞礼物', 'Christmas gift'), does = L('随机惊喜', 'Surprise!'), no = false; const C = PICKUPS.cocoa;
    if (this.x && it.kind !== 'bag') { if (it.kind === 'cocoa') { name = L('热可可', 'Hot cocoa'); does = L(`加速 ${XMAS.cocoaRush} 秒`, `${XMAS.cocoaRush} s of speed`); } } else if (it.kind === 'cocoa') {
      const full = me.hp >= PLAYER.hp - 1; no = full && me.shield >= C.shield; name = L('热可可', 'Hot cocoa');
      does = no ? L('现在用不上', 'Not needed now') : full ? L(`+${C.shield} 护盾`, `+${C.shield} shield`) : L(`+${C.heal} 体温`, `+${C.heal} warmth`);
    } else if (it.kind === 'bag') { const n = Math.round(it.amount); no = me.snow >= SNOW.max; name = L('雪包', 'Snow bag'); does = no ? L('背包满了', 'No room') : L(`+${n} 雪`, `+${n} snow`); }
    seticon(q.i, it.kind); put(q.n, name); put(q.f, does); cls(q.e, 'no', no);
  }

  update(t, match, me, view, W, H) {
    const cam = view.camera, c = cam.position, list = this.list, n = list.length; this._matrix(cam);
    // 视线检查限频：每帧最多两名敌人
    for (let k = 0, i = 0; i < n && k < 2; i++) {
      this.rr = (this.rr + 1) % n; const q = list[this.rr], p = match.players[this.rr]; if (!q || q.mate || !p.alive) continue; k++;
      if (Math.hypot(p.rx - c.x, p.rz - c.z) > 62 || !this._project(p.rx, p.ry + 1, p.rz, W, H) || this.o[0] < 0 || this.o[0] > W || this.o[1] < 0 || this.o[1] > H) continue;
      if (match.world.clear(c.x, c.y, c.z, p.rx, p.ry + 1.45, p.rz) || match.world.clear(c.x, c.y, c.z, p.rx, p.ry + 0.8, p.rz)) { q.los = t; this.seen.set(p.id, t); }
    }
    for (let i = 0; i < n; i++) {
      const q = list[i]; if (!q) continue;
      const p = match.players[i], d = Math.hypot(p.rx - c.x, p.ry - c.y, p.rz - c.z);
      let on = p.alive && this._project(p.rx, p.ry + 2.02, p.rz, W, H) && this.o[0] > -60 && this.o[0] < W + 60 && this.o[1] > -20 && this.o[1] < H + 20;
      if (on && !q.mate) on = t - q.los < 0.22 && (d < 26 || view.aim.enemy === p.id || t - (this.dealt.get(p.id) ?? -9) < 3);
      if (!on) { sty(q.e, 'visibility', 'hidden'); continue; }
      const s = clamp(1.12 - d / 90, 0.72, 1);
      q.e.style.transform = `translate3d(${this.o[0].toFixed(1)}px,${this.o[1].toFixed(1)}px,0) translate(-50%,-100%) scale(${s.toFixed(2)})`;
      sty(q.e, 'visibility', 'visible'); sty(q.fill, 'transform', `scaleX(${(this.x ? lifeOf(match, p) : Math.ceil(p.hp / 2) / 50).toFixed(2)})`); cls(q.e, 'far', q.mate && d > 30); cls(q.e, 'hurt', p.hp < 35);
    }
    this._items(t, match, me, c, W, H); this._faces(t, match, c, W, H); if (match.grab) this._goals(match, me, W, H);
    for (const q of this.nums) {
      const a = (t - q.t) / 0.85;
      if (a >= 1 || a < 0 || !this._project(q.x, q.y, q.z, W, H)) { sty(q.e, 'visibility', 'hidden'); continue; }
      const pop = a < 0.12 ? 1.35 - a * 2.9 : 1, y = this.o[1] - 26 * (1 - (1 - a) * (1 - a));
      q.e.style.transform = `translate3d(${(this.o[0] + q.dx).toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-100%) scale(${pop.toFixed(2)})`; q.e.style.opacity = a > 0.6 ? ((1 - a) / 0.4).toFixed(2) : '1'; sty(q.e, 'visibility', 'visible');
    }
  }
}
