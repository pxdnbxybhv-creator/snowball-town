// 无尽抵御的音效：全部用已有的声音调音高和音量，不加新素材。方法名对应 js/sim/siege.js 的事件，混进 GameAudio。
import { clamp } from '../core/util.js';
import { MOBS, SHOW, TOWER } from '../data/siege.js';

const CLICK = Math.PI / 12;   // 转塔时每转过 15 度响一声棘轮

export const siegeSounds = {
  /** 每帧一次：转塔的雪地摩擦声和棘轮，还有排着队的烟花、金币 */
  _siegeLive(dt, m) {
    const s = m.siege, a = s.rturn ?? s.turn, w = this.sg ||= { m: null, a, r: 0, click: 0, late: [], coin: 0 }; if (w.m !== m) { w.m = m; w.a = a; w.r = 0; w.click = 0; w.late.length = 0; }
    let d = a - w.a; if (Math.abs(d) > 0.5) d = 0; w.a = a; w.r += (Math.abs(d) / Math.max(dt, 1e-3) - w.r) * Math.min(1, dt * 9); w.click += Math.abs(d); w.coin = Math.max(0, w.coin - dt * 1.4);
    const near = s.on(m.players[0]) ? 1 : 0.55, k = m.state === 'playing' ? clamp(w.r / 0.8, 0, 1) : 0; this._loop('turn', 'scoop:0', k < 0.04 ? 0 : (0.16 + 0.34 * k) * near, 0.42 + 0.3 * k, 0, 2600);
    if (w.click > CLICK) { w.click %= CLICK; this._at('stepWood', 0, TOWER.y, 0, { g: 0.5 * near, cat: 'step', ref: 9, far: 45, rate: 0.62 + Math.random() * 0.06 }); }
    for (let i = w.late.length - 1; i >= 0; i--) { const q = w.late[i]; if ((q.t -= dt) > 0) continue; w.late.splice(i, 1); this._play(q.name, q.o); }
  },
  _soon(t, name, o) { const l = this.sg?.late; if (l && l.length < 60) l.push({ t, name, o }); },
  on_fling(e) { this._at('xswing', e.x, e.y, e.z, { g: 0.7, cat: 'body', ref: 8, far: 50, rate: 0.8 + Math.random() * 0.2 }); },
  on_slide() { this._play('explode', { g: 0.8, cat: 'boom', rate: 0.5, force: true }); this._soon(0.4, 'poof', { g: 1, cat: 'impact', rate: 0.55 }); this._soon(0.45, 'xfreeze', { g: 0.6, cat: 'misc', rate: 0.7 }); },
  on_mobSpawn(e) { if (!MOBS[e.kind].boss) return; this._play('toll', { g: 0.7, cat: 'misc', rate: 0.6, force: true }); this._soon(0.5, 'xlaugh', { g: 0.9, cat: 'misc', rate: 0.5 }); },
  on_gunFire(e) { const mine = this._mine(e.p); this._at(e.slot === 8 ? 'explode' : 'throw', e.x, e.y, e.z, { g: (e.slot === 8 ? 0.45 : 0.5) * (mine ? 1 : 0.55), cat: mine ? 'me' : 'shot', ref: 8, far: 60, rate: (e.slot === 8 ? 1.7 : 1.35) * (0.96 + Math.random() * 0.08) }); this.heat = Math.min(1, this.heat + 0.004); },
  on_overheat(e) { if (this._gunMine(e.gun)) this._play('need', { g: 0.6, cat: 'me' }); },
  on_mobHit(e) { if (e.by !== 0) return; this._play(e.head ? 'headmark' : 'hitmark', { g: 0.45, cat: 'me', rate: 0.98 + Math.random() * 0.06 }); },
  on_mobDown(e) { const boss = e.kind >= 9; this._at('poof', e.x, e.y, e.z, { g: boss ? 1.2 : 0.5, cat: 'impact', ref: 8, far: 60, rate: boss ? 0.6 : 1 + Math.random() * 0.2 }); if (e.by === 0) { this._play('komark', { g: 0.4, cat: 'me' }); const w = this.sg; if (w) { this._soon(0.55, 'tick', { g: 0.32, cat: 'ui', rate: 1.2 + 0.12 * Math.min(6, w.coin | 0) }); w.coin = Math.min(7, w.coin + 1); } } if (boss) for (let i = 0; i < 3; i++) this._soon(0.25 + i * 0.3 + SHOW.rise, 'xfirework', { g: 0.6, cat: 'boom', rate: 0.9 + Math.random() * 0.25, pan: Math.random() * 1.2 - 0.6 }); this.heat = Math.min(1, this.heat + 0.03); },
  on_foeHit(e) { if (e.victim === 0) this._play('hitBody', { g: 0.9, cat: 'me' }); },
  on_downed(e) { if (e.p === 0) this._play('downed', { g: 0.9, cat: 'me' }); },
  on_towerHit(e) { this._at('propBreak', e.x, e.y, e.z, { g: Math.min(0.9, 0.25 + e.dmg / 90), cat: 'impact', ref: 8, far: 60, rate: 0.8 + Math.random() * 0.1 }); },
  on_slam(e) { this._at('explode', e.x, e.y, e.z, { g: 1.1, cat: 'boom', ref: 14, far: 90, rate: 0.7 }); }, on_stomp(e) { this._at('explode', e.x, e.y, e.z, { g: 0.3, cat: 'boom', ref: 12, far: 60, rate: 0.55 }); },
  on_mix(e) { this._at('shieldBreak', e.x, e.y, e.z, { g: 0.8, cat: 'impact', ref: 10, far: 60 }); }, on_zap(e) { if (Number.isFinite(e.x)) this._at('headmark', e.x, e.y, e.z, { g: 0.5, cat: 'impact', ref: 8, far: 40, rate: 1.6 }); },
  on_laid(e) { this._at('hitSnow', e.x, e.y, e.z, { g: 0.8, cat: 'impact', ref: 8, far: 40, rate: 0.8 }); }, on_trapGo(e) { this._at('blocked', e.x, e.y, e.z, { g: 0.6, cat: 'impact', ref: 8, far: 40 }); },
  on_built() { this._play('up2', { g: 0.7, cat: 'me' }); }, on_bought(e) { if (e.p === 0) this._play('up1', { g: 0.6, cat: 'me' }); }, on_used(e) { if (e.p === 0) this._play('gift', { g: 0.7, cat: 'me' }); }, on_fix() { this._play('reload', { g: 0.5, cat: 'me' }); }, on_man(e) { if (e.p === 0) this._play('switch', { g: 0.7, cat: 'me', rate: e.on ? 0.8 : 1 }); },
  on_deny(e) { if (e.p === 0) this._play('need', { g: 0.4, cat: 'me' }); }, on_mark(e) { if (e.p === 0) this._play('ready', { g: 0.5, cat: 'me' }); },
  on_hurry() { this._play('toll', { g: 0.5, cat: 'me' }); }, on_wave() { this._play('go', { g: 0.8, cat: 'me' }); }, on_cleared(e) { this._play('bag', { g: 0.8, cat: 'me' }); for (let i = 0, n = SHOW.fireworks(e.n); i < n; i++) this._soon(i * SHOW.gap + SHOW.rise, 'xfirework', { g: 0.5 + Math.random() * 0.2, cat: 'boom', rate: 0.88 + Math.random() * 0.3, pan: Math.random() * 1.4 - 0.7 }); }, on_fall(e) { void e; this._play('explode', { g: 1, cat: 'boom', rate: 0.6 }); },
  _gunMine(i) { const g = this.siegeGuns?.[i]; return !!g && g.by === 0; },
};
