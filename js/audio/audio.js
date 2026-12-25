// 音乐与音效（WebAudio）。全部声音由 synth.js 合成，不含任何录音。
import { siegeSounds } from './siege.js';
import { SIEGE_WIN } from '../data/siege.js';
import { Bank } from './bank.js';
import { SFX } from './synth.js';
import { Music } from './music.js';
import { LAYOUT } from '../map/layout.js';
import { clamp, smooth } from '../core/util.js';

/** 类别：同时发声上限、最短间隔（秒） */
const CAT = { shot: [6, 0.028], impact: [7, 0.03], step: [5, 0.045], body: [5, 0.03], boom: [3, 0.05], me: [12, 0], ui: [6, 0.02], fly: [3, 0.09], misc: [6, 0.03] };
const MAT = { snow: 'hitSnow', road: 'hitStone', stone: 'hitStone', wood: 'hitWood', metal: 'hitMetal', glass: 'hitGlass', foliage: 'hitFoliage', ice: 'hitIce', cloth: 'hitCloth', air: 'hitSnow', player: 'hitBody' };
const STEP = { snow: 'stepSnow', road: 'stepStone', stone: 'stepStone', wood: 'stepWood', ice: 'stepIce' };
const R = (a, b) => a + (b - a) * Math.random();
/** 音量滑杆 → 增益；存档里的坏值按默认处理 */
const vol = (v, d) => clamp(Number.isFinite(+v) ? +v : d, 0, 1) ** 1.5;

export class GameAudio {
  constructor(settings, opt = {}) {
    this.settings = settings; this.opt = opt; this.ctx = opt.ctx || null; this.bank = opt.bank || new Bank(); this.track = null; this.want = null; this.paused = false; this.won = false;
    this.voices = []; this.last = {}; this.heat = 0; this.loops = new Map(); this.flown = new Map(); this.beat = 0; this.shiver = 3; this.tickSnow = 0; this.wasReady = false; this.lastSec = 99; this.full = false; this.cd = false;
    this.offset = 0;   // 测试用：把事件安排到离线时间线的某一刻
    if (this.ctx) this._build(); else { this.bank.start(); if (typeof document !== 'undefined') { document.addEventListener('visibilitychange', () => this._visible()); addEventListener('pageshow', () => this._visible()); } }
  }

  // ---------- 生命周期 ----------
  /** 首次用户手势时调用，可重复调用（每次手势都会调到，用来从 interrupted / suspended 恢复） */
  unlock() {
    if (this.dead) return;                    // 初始化失败过就不再反复创建（iOS 限制 AudioContext 个数）
    if (!this.ctx) {
      const AC = window.AudioContext || /** @type {any} */ (window).webkitAudioContext; if (!AC) return;
      try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch { try { this.ctx = new AC(); } catch { this.ctx = null; this.dead = true; return; } }
      try { this._build(); } catch (e) { console.warn('音频初始化失败，本局静音', e); try { this.ctx.close(); } catch { /* 忽略 */ } this.ctx = null; this.mus = null; this.dead = true; return; }
      this.ctx.onstatechange = () => { const c = this.ctx; if (/** @type {any} */ (c.state) === 'interrupted' && !document.hidden) setTimeout(() => this._resume(), 400); };   // 来电、Siri 打断后自动恢复
      try { const s = this.ctx.createBufferSource(); s.buffer = this.ctx.createBuffer(1, 1, 22050); s.connect(this.ctx.destination); s.start(0); } catch { /* 老系统解锁用，失败无妨 */ }
    }
    if (this.ctx.state !== 'running' && this.ctx.state !== 'closed') this._resume();
  }
  _resume() { try { const p = this.ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch { /* 下一次手势再试 */ } }
  _visible() { const c = this.ctx; if (!c || c.state === 'closed') return; if (document.hidden) { try { const p = c.suspend(); if (p && p.catch) p.catch(() => {}); } catch { /* 忽略 */ } } else this._resume(); }

  _build() {
    const c = this.ctx, g = (v, to) => { const n = c.createGain(); n.gain.value = v; if (to) n.connect(to); return n; };
    // 主输出：限幅器 + 软削波兜底
    const clip = c.createWaveShaper(), N = 2049, cv = new Float32Array(N); for (let i = 0; i < N; i++) { const x = (i / (N - 1)) * 2 - 1, a = Math.abs(x); cv[i] = Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.27 * Math.tanh((a - 0.7) / 0.27)); } clip.curve = cv; clip.connect(c.destination);
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -7; lim.knee.value = 5; lim.ratio.value = 14; lim.attack.value = 0.002; lim.release.value = 0.14; lim.connect(clip);
    this.master = g(0.82, lim);
    // 音乐：胶合压缩 → 闷音滤波（暂停、低体温）→ 闪避 → 音量
    this.musicVol = g(0, this.master); this.duck = g(1, this.musicVol); this.muffle = c.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 18000; this.muffle.Q.value = 0.5; this.muffle.connect(this.duck);
    const glue = c.createDynamicsCompressor(); glue.threshold.value = -20; glue.knee.value = 12; glue.ratio.value = 2.6; glue.attack.value = 0.012; glue.release.value = 0.2; glue.connect(this.muffle); 
    const dip = c.createBiquadFilter(); dip.type = 'peaking'; dip.frequency.value = 480; dip.Q.value = 0.7; dip.gain.value = -2.5; const air = c.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 3200; air.gain.value = 4; dip.connect(air); air.connect(glue); this.musicIn = g(0.9, dip);
    this.hall = c.createConvolver(); this.hall.connect(g(1.0, dip)); this.hallIn = g(1, this.hall);
    // 音效：总线压缩 + 小镇街道混响
    this.sfxVol = g(0, this.master); this.sfxGate = g(1, this.sfxVol); const bus = c.createDynamicsCompressor(); bus.threshold.value = -14; bus.knee.value = 8; bus.ratio.value = 3.5; bus.attack.value = 0.003; bus.release.value = 0.12; bus.connect(this.sfxGate);
    const lo = c.createBiquadFilter(); lo.type = 'lowshelf'; lo.frequency.value = 95; lo.gain.value = -5; const cut = c.createBiquadFilter(); cut.type = 'highpass'; cut.frequency.value = 38; cut.connect(lo); lo.connect(bus); this.sfxIn = g(1, cut);
    this.town = c.createConvolver(); this.town.connect(g(0.7, cut)); this.townIn = g(1, this.town);
    this.uiVol = g(0, this.master); this.uiIn = g(1, this.uiVol);
    this.mus = new Music(c, this.bank, this.musicIn, this.hallIn); this.applySettings(); if (this.want) { const w = this.want; this.want = null; this.track = null; this.music(w); }
  }
  /** 音量设置变化 */
  applySettings() {
    if (!this.ctx) return; this.mus.cap = this.opt.ctx ? 1e9 : this.settings.quality === 'low' ? 56 : 100; const t = this.ctx.currentTime, m = vol(this.settings.music, 0.6), s = vol(this.settings.sfx, 0.9);
    this._set(this.musicVol.gain, m * 1.25 * (this.paused ? 0.4 : 1), 0.08, t); this._set(this.sfxVol.gain, s * 0.95, 0.05, t); this._set(this.uiVol.gain, s * 0.7, 0.05, t);
  }
  _set(p, v, tc, t = this.ctx.currentTime) { if (!Number.isFinite(v)) return; if (this.opt.ctx) p.value = v; else p.setTargetAtTime(v, t, tc); }

  /** 'menu' | 'match' | 'overtime' | 'results' | null */
  music(track) {
    if (!this.ctx) { this.want = track; return; } if (track === this.track && track !== 'match') return; this.track = track; this.waitGo = false;
    if (track === 'match') { this.mus.stop(0.5); this.waitGo = true; this.cd = false; this._resetMatch(); } else if (track === 'overtime') { this._play('p:swell:0', { g: 0.5, cat: 'me', music: true }); this.mus.play('overtime', 0.7, 0.9); } else if (track === 'results') { this._stopLoops(); this.mus.level(1, this.won ? 0.6 : 0); this.mus.level(2, 0); this.mus.tempo = 1; this.mus.play(this.won ? 'win' : 'lose', 0.6, 0.15); } else { this._stopLoops(); this.mus.tempo = 1; this.mus.level(1, 0); this.mus.level(2, 0); this.mus.play(track, 0.9, 0.2); }
  }
  _resetMatch() { this.heat = 0; this.flown.clear(); this.tickSnow = 0; this.wasReady = false; this.lastSec = 99; this.beat = 0; this.mus.tempo = 1; this.mus.level(1, 0, 0.1); this.mus.level(2, 0, 0.1); this._muffle(false); }

  /** 界面音：'click' | 'hover' | 'open' | 'close' | 'start' */
  ui(name) { this._play(name === 'start' ? 'uistart' : name, { g: name === 'hover' ? 0.5 : 0.8, cat: 'ui', ui: true }); }
  pause(on) {
    this.paused = on; if (!this.ctx) return; this._set(this.sfxGate.gain, on ? 0 : 1, 0.05); this._muffle(on); this.applySettings();
  }
  _muffle(on) { if (this._muf === on) return; this._muf = on; this._set(this.muffle.frequency, on ? 850 : 18000, 0.12); }

  // ---------- 发声 ----------
  /**
   * o: { g 音量, rate, pos:{x,y,z} 有则空间化, ref 参考距离, far 最远, cat, pr 优先级, pan, wet, ui }
   */
  _play(name, o = {}) {
    const c = this.ctx; if (!c || (c.state !== 'running' && !this.opt.ctx) || (this.paused && !o.ui)) return null;
    const S = SFX[name], b = this.bank.get(name.includes(':') ? name : `s:${name}:${S ? (Math.random() * S.v) | 0 : 0}`); if (!b) return null;
    const cat = o.cat || 'misc', lim = CAT[cat], now = c.currentTime + this.offset; let g = o.g ?? 1, pan = o.pan ?? 0, lp = 20000, wet = o.wet ?? 0.05;
    if (o.pos) { const q = this._space(o.pos, o.ref ?? 6, o.far ?? 60); if (!q) return null; g *= q.g; pan = q.pan; lp = q.lp; wet = q.wet; }
    if (!(g >= 0.006) || !Number.isFinite(g + pan + lp + wet + (o.rate ?? 1) + (o.delay || 0))) return null; const lt = this.last[cat] ?? -9; if (now - lt < lim[1] && !o.force) return null;
    // 同类超限：顶掉最弱的一个
    let n = 0, weak = null, all = 0; for (let i = this.voices.length - 1; i >= 0; i--) { const v = this.voices[i]; if (v.end <= now) { this.voices.splice(i, 1); continue; } all++; if (v.cat === cat) { n++; if (!weak || v.g < weak.g) weak = v; } }
    if (n >= lim[0] || all >= 34) { if (!weak || weak.g > g * 1.1) return null; this._kill(weak); }
    this.last[cat] = now; const src = c.createBufferSource(), vg = c.createGain(), nodes = [vg]; src.buffer = b; const rate = src.playbackRate.value = o.rate ?? R(0.96, 1.04); vg.gain.value = g; let tail = src;
    if (lp < 15000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.4; tail.connect(f); tail = f; nodes.push(f); } tail.connect(vg); tail = vg;
    if (pan && c.createStereoPanner) { const p = c.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); vg.connect(p); tail = p; nodes.push(p); }
    tail.connect(o.ui ? this.uiIn : o.music ? this.musicIn : this.sfxIn); if (wet > 0.01 && !o.ui) { const w = c.createGain(); w.gain.value = wet; tail.connect(w); w.connect(this.townIn); nodes.push(w); }
    const when = now + (o.delay || 0); src.start(when); const v = { src, vg, g, cat, end: when + b.duration / rate }; this.voices.push(v); src.onended = () => { for (const x of nodes) x.disconnect(); }; return v;
  }
  _kill(v) { const t = this.ctx.currentTime + this.offset; try { v.vg.gain.setTargetAtTime(0, t, 0.012); v.src.stop(t + 0.06); } catch { /* 已结束 */ } const i = this.voices.indexOf(v); if (i >= 0) this.voices.splice(i, 1); }
  /** 相机空间定位；返回复用对象或 null（听不见） */
  _space(p, ref, far) {
    const cam = this.view?.camera, q = this._q || (this._q = { g: 1, pan: 0, lp: 20000, wet: 0.1, d: 0 }); if (!cam) { q.g = 0.5; q.pan = 0; q.lp = 20000; q.wet = 0.1; q.d = 0; return q; }
    const o = this.view.ear || cam.position, e = cam.matrixWorld.elements, dx = p.x - o.x, dy = (p.y ?? 1) - o.y, dz = p.z - o.z,   // 高位视角时以角色的耳朵为准
      d = Math.hypot(dx, dy, dz); if (d > far) return null;
    const side = d > 0.01 ? (dx * e[0] + dy * e[1] + dz * e[2]) / d : 0, back = d > 0.01 ? (dx * e[8] + dy * e[9] + dz * e[10]) / d : 0, x = Math.max(0, d - 2.5) / ref;
    q.d = d; q.g = (1 / (1 + x ** 1.35)) * (1 - smooth(far * 0.7, far, d)) * (back > 0 ? 1 - 0.12 * back : 1); q.pan = side * 0.82 * smooth(0.4, 5, d); q.lp = clamp(19000 * Math.exp(-d / 21) * (back > 0 ? 1 - 0.35 * back : 1), 750, 20000); q.wet = 0.05 + Math.min(0.34, d / 85); return q;
  }
  _at(name, x, y, z, o) { o.pos = this._pos || (this._pos = { x: 0, y: 0, z: 0 }); o.pos.x = x; o.pos.y = y; o.pos.z = z; return this._play(name, o); }

  /** 循环声：g=0 时淡出并停止 */
  _loop(key, name, g, rate = 1, pan = 0, lp = 20000) {
    let L = this.loops.get(key); const c = this.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime;
    if (!L) { if (g <= 0.004) return; const b = this.bank.get(`s:${name}`); if (!b) return; L = { src: c.createBufferSource(), g: c.createGain(), p: c.createStereoPanner ? c.createStereoPanner() : null, f: c.createBiquadFilter(), off: 0 }; L.src.buffer = b; L.src.loop = true; L.f.type = 'lowpass'; L.f.frequency.value = lp; L.g.gain.value = 0; L.src.connect(L.f); L.f.connect(L.g); if (L.p) { L.p.pan.value = pan; L.g.connect(L.p); L.p.connect(this.sfxIn); } else L.g.connect(this.sfxIn); L.src.start(t, Math.random() * b.duration); this.loops.set(key, L); }
    if (!Number.isFinite(g + rate + pan + lp)) return;
    L.g.gain.setTargetAtTime(g, t, 0.07); L.src.playbackRate.setTargetAtTime(rate, t, 0.05); L.f.frequency.setTargetAtTime(lp, t, 0.08); if (L.p) L.p.pan.setTargetAtTime(clamp(pan, -1, 1), t, 0.05); L.seen = this._tick;
    if (g <= 0.004) { L.src.stop(t + 0.5); L.src.onended = () => { L.g.disconnect(); L.p?.disconnect(); }; this.loops.delete(key); }
  }
  _stopLoops() { for (const k of [...this.loops.keys()]) this._loop(k, '', 0); }
  _duck(k, tc = 0.35) { const p = this.duck.gain, t = this.ctx.currentTime; if (this.opt.ctx) return; p.cancelScheduledValues(t); p.setTargetAtTime(k, t, 0.015); p.setTargetAtTime(1, t + 0.09, tc); }

  // ---------- 事件 ----------
  onEvent(ev, match, view) { if (view) this.view = view; if (ev.type === 'end') { const me = match.players[0]; this.won = match.siege ? match.siege.kept >= SIEGE_WIN : match.mode !== 'ffa' ? match.winner === me.team : match.winner === me.id; } if (!this.ctx) return; const f = this['on_' + ev.type]; if (f) f.call(this, ev, match, view); }
  _mine(id) { return this.view && id === this.view.meId; }
  _who(id, m) { const p = m.players[id]; return p; }

  on_throw(e) { this._heat(e, 0.05); if (this._mine(e.p)) this._play('throw', { g: 0.4 + 0.25 * e.charge, rate: 0.92 + 0.22 * e.charge, cat: 'me', pan: 0.12, wet: 0.03 }); else this._at('throw', e.x, e.y, e.z, { g: 0.5, cat: 'shot', ref: 3.5, far: 26 }); }
  on_shoot(e) {
    this._heat(e, 0.06); const n = ['throw', 'pistol', 'rifle', 'rocket', 'throw', 'xstar', 'rocket'][e.slot], nade = e.slot === 6, mine = this._mine(e.p);
    if (mine) { this._play(n, { g: [0.5, 0.5, 0.42, 0.85, 0.5, 0.5, 0.5][e.slot], cat: 'me', pan: 0.1, wet: 0.1, rate: nade ? R(1.7, 1.8) : R(0.975, 1.025) }); if (e.slot === 3) this._duck(0.6); } else this._at(n, e.x, e.y, e.z, { g: [0.5, 0.62, 0.55, 1.15, 0.5, 0.7, 0.6][e.slot], cat: e.slot === 3 ? 'boom' : 'shot', ref: e.slot === 3 ? 13 : 7, far: e.slot === 3 ? 90 : 62 });
  }
  on_bounce(e) { this._at(e.mat === 'player' ? 'hitBody' : 'hitSnow', e.x, e.y, e.z, { g: 0.3 + 0.35 * clamp(e.v / 9, 0, 1), cat: 'impact', ref: 5, far: 34, rate: R(0.7, 0.8) }); }
  on_impact(e) { if (e.slot === 3 || e.mat === 'player') return; const mine = this._mine(e.owner); this._heat(e, 0.03); this._at(MAT[e.mat] || 'hitSnow', e.x, e.y, e.z, { g: (mine ? 0.75 : 0.6) * ([1, 0.72, 0.6][e.slot] ?? 0.6), cat: 'impact', ref: 5, far: 42, rate: R(0.93, 1.07) * (e.slot ? 1.08 : 0.96) }); }
  on_explode(e) { if (e.kind) { this._xboom(e); return; } this._heat(e, 0.5); const v = this._at('explode', e.x, e.y, e.z, { g: 1.35, cat: 'boom', ref: 15, far: 110, rate: R(0.94, 1.05), force: true }); if (v && this._q.d < 20) this._duck(0.42 + 0.02 * this._q.d, 0.5); }
  on_hit(e, m) {
    const me = this._mine(e.victim), mine = this._mine(e.attacker) && !me; if (me || mine) this.heat = Math.min(1.4, this.heat + 0.25);
    if (me) { this._play('hurt', { g: clamp(0.45 + e.dmg / 70, 0.45, 1), cat: 'me', force: true }); this._play('hitBody', { g: 0.5, cat: 'body', force: true }); } else this._at('hitBody', e.x, e.y, e.z, { g: mine ? 0.8 : 0.6, cat: 'body', ref: 6, far: 45 });
    if (mine) { if (e.ko) this._play('komark', { g: 0.62, cat: 'me', rate: 1, wet: 0.08 }); else if (e.head) this._play('headmark', { g: 0.5, cat: 'me', rate: 1, wet: 0.05 }); else this._play('hitmark', { g: 0.4, cat: 'me', rate: 0.96 + clamp(e.dmg / 90, 0, 0.3), wet: 0 }); }
  }
  on_emote(e, m) { const p = this._who(e.p, m), n = `mood${e.mood || 'wink'}`; if (this._mine(e.p)) this._play(n, { g: 0.5, cat: 'me', wet: 0.1 }); else this._at(n, p.x, p.y + 1.4, p.z, { g: 0.6, cat: 'misc', ref: 6, far: 28 }); }
  on_blocked(e) { this._at('blocked', e.x, e.y, e.z, { g: this._mine(e.attacker) || this._mine(e.victim) ? 0.7 : 0.35, cat: 'body', ref: 6, far: 40 }); }
  on_shieldBreak(e, m) { const p = this._who(e.p, m); if (this._mine(e.p)) this._play('shieldBreak', { g: 0.75, cat: 'me' }); else this._at('shieldBreak', p.x, p.y + 1, p.z, { g: 0.75, cat: 'misc', ref: 7, far: 45 }); }
  on_ko(e, m) { const p = this._who(e.victim, m); if (this._mine(e.victim)) { this._play('poof', { g: 0.7, cat: 'me' }); this._play('downed', { g: 0.5, cat: 'me', rate: 1, delay: 0.12, wet: 0.2 }); this._duck(0.35, 1.2); } else this._at('poof', p.x, p.y + 0.8, p.z, { g: 0.85, cat: 'body', ref: 8, far: 55, force: true }); }
  on_streak(e) { if (this._mine(e.p)) this._play('streak', { g: 0.5, cat: 'me', rate: 2 ** (Math.min(7, e.n - 3) / 12), delay: 0.22, wet: 0.15 }); }
  on_spawn(e, m) { if (e.first) return; const p = m.players[e.p]; if (this._mine(e.p)) this._play('spawn', { g: 0.55, cat: 'me', rate: 1, wet: 0.2 }); else this._at('spawn', p.x, p.y + 1, p.z, { g: 0.4, cat: 'misc', ref: 6, far: 30 }); }
  on_jump(e, m) { const p = m.players[e.p]; if (this._mine(e.p)) this._play('jump', { g: 0.3, cat: 'me' }); else this._at('jump', p.x, p.y, p.z, { g: 0.32, cat: 'step', ref: 4, far: 20 }); }
  on_land(e, m) { const p = m.players[e.p], g = clamp(e.v / 9, 0.3, 1); if (this._mine(e.p)) this._play('land', { g: 0.5 * g, cat: 'me' }); else this._at('land', p.x, p.y, p.z, { g: 0.5 * g, cat: 'step', ref: 4.5, far: 24 }); }
  on_step(e, m) { const p = m.players[e.p], n = STEP[e.surface] || 'stepSnow'; if (this._mine(e.p)) this._play(n, { g: n === 'stepSnow' ? 0.22 : 0.26, cat: 'me', rate: R(0.9, 1.1), pan: R(-0.08, 0.08), wet: 0.02 }); else this._at(n, p.x, p.y, p.z, { g: 0.42, cat: 'step', ref: 4, far: 22, rate: R(0.88, 1.1) }); }
  on_dry(e) { if (this._mine(e.p)) this._play('dry', { g: 0.5, cat: 'me', rate: 1 }); }
  on_switch(e) { if (this._mine(e.p)) this._play('switch', { g: 0.45, cat: 'me', rate: [1.12, 1.06, 1, 0.84, 0.9, 0.9, 0.94][e.slot] ?? 0.9 }); }
  on_reloadStart(e, m) { const o = { rate: [1, 1.18, 1, 0.8][e.slot] ?? 0.86 }; if (this._mine(e.p)) this._play('reload', { ...o, g: 0.48, cat: 'me' }); else { const p = m.players[e.p]; this._at('reload', p.x, p.y + 1, p.z, { ...o, g: 0.36, cat: 'misc', ref: 3.5, far: 16 }); } }
  on_reloadEnd(e) { if (this._mine(e.p)) this._play('reloadEnd', { g: 0.5, cat: 'me', rate: [1, 1.1, 1, 0.82][e.slot] ?? 0.9 }); }
  on_collectFail(e) { if (this._mine(e.p)) this._play('need', { g: 0.42, cat: 'me', rate: 1 }); }
  on_needSnow(e) { if (this._mine(e.p)) this._play('need', { g: 0.5, cat: 'me', rate: 1 }); }
  on_upgradeStart(e, m) { const p = m.players[e.p], r = [1, 0.94, 1, 1.06][e.tier]; if (this._mine(e.p)) this._up = this._play('upStart', { g: 0.55, cat: 'me', rate: r, wet: 0.15 }); else this._at('upStart', p.x, p.y + 1, p.z, { g: 0.4, cat: 'misc', ref: 5, far: 26, rate: r }); }
  on_upgradeCancel(e) { if (this._mine(e.p)) { if (this._up) this._kill(this._up); this._up = null; this._play('upCancel', { g: 0.5, cat: 'me', rate: 1 }); } }
  on_upgrade(e, m) { const p = m.players[e.p]; this._up = null; if (this._mine(e.p)) { this._play('up' + e.tier, { g: 0.72, cat: 'me', rate: 1, wet: 0.22 }); this._duck(0.55, 0.9); this.tickSnow = 0; this.wasReady = false; } else this._at('up' + e.tier, p.x, p.y + 1, p.z, { g: 0.5, cat: 'misc', ref: 8, far: 45, rate: 1 }); }
  on_pickup(e) { const n = e.kind === 'bag' ? 'bag' : e.effect === 'snow' ? 'gift' : e.effect; if (this._mine(e.p)) this._play(n, { g: 0.6, cat: 'me', rate: 1, wet: 0.12 }); else this._at(n, e.x, e.y + 0.5, e.z, { g: 0.32, cat: 'misc', ref: 5, far: 24, rate: 1 }); }
  on_parcelTake(e) { this.on_pickup({ ...e, kind: 'gift', effect: 'snow' }); }   // 抢礼物：捡起和送达先沿用礼物的声音
  on_deliver(e) { this.on_parcelTake(e); }
  on_propHit(e, m) { const p = m.props[e.id]; if (p) this._at('hitSnow', p.x, p.h * 0.6, p.z, { g: 0.6, cat: 'impact', ref: 5, far: 36, rate: 0.8 }); }
  on_propBreak(e) { this._heat(e, 0.15); this._at('propBreak', e.x, 0.6, e.z, { g: 0.95, cat: 'boom', ref: 9, far: 60, force: true }); }
  on_countdown() { this._play('count', { g: 0.6, cat: 'me', rate: 1, wet: 0.2 }); }
  on_start() { this._play('go', { g: 0.75, cat: 'me', rate: 1, wet: 0.2 }); if (this.waitGo) { this.waitGo = false; this.mus.play(this.xm ? 'xmas' : 'match', 0.4, 0.55); } }
  on_timeWarn(e) { const n = e.left >= 60 ? 3 : e.left >= 30 ? 2 : 1; for (let i = 0; i < n; i++) this._play('toll', { g: 0.62, cat: 'me', rate: 1, wet: 0.4, delay: i * 1.15, force: true }); this._duck(0.6, 1.6); }
  on_overtime() { this._play('toll', { g: 0.7, cat: 'me', rate: 0.84, wet: 0.4 }); }
  on_lead(e, m, view) { const me = m.players[view.meId]; if (!me || m.time < 6) return; const mine = m.teams ? e.who === me.team : e.who === me.id; if (mine) { this._led = true; this._play('leadUp', { g: 0.42, cat: 'me', rate: 1, delay: 0.3, wet: 0.15 }); } else if (this._led || m.teams) { this._led = false; this._play('leadDown', { g: 0.38, cat: 'me', rate: 1, delay: 0.3, wet: 0.15 }); } }
  on_end() { this._stopLoops(); this.mus.stop(0.7); this._play(this.won ? 'win' : 'lose', { g: 0.85, cat: 'me', rate: 1, wet: 0.2, delay: 0.1, force: true }); if (this.track === 'match' || this.track === 'overtime') this.track = 'ended'; }

  // ---------- 圣诞特供 ----------
  /** 自己的走近场，别人的按距离 */
  _x(n, id, e, g = 0.6, o = {}) { if (this._mine(id)) this._play(n, { g, cat: 'me', wet: 0.12, ...o }); else this._at(n, e.x, (e.y ?? 0) + 1, e.z, { g: g * 0.9, cat: 'misc', ref: 7, far: 44, ...o }); }
  _xp(n, id, m, g, o) { const p = m.players[id]; this._x(n, id, p, g, o); }
  _xboom(e) {
    const k = e.kind; this._heat(e, 0.12);
    if (k === 'splash') this._at('hitSnow', e.x, e.y, e.z, { g: 0.55, cat: 'impact', ref: 5, far: 34, rate: R(0.78, 0.9) }); else if (k === 'nade') { const v = this._at('explode', e.x, e.y, e.z, { g: 1, cat: 'boom', ref: 12, far: 80, rate: R(1.08, 1.18), force: true }); if (v && this._q.d < 12) this._duck(0.6, 0.35); } else if (k === 'star') this._at('xspark', e.x, e.y, e.z, { g: 0.5, cat: 'impact', ref: 6, far: 45, rate: R(0.9, 1.15) });
    else if (k === 'firework') this._at('xfirework', e.x, e.y, e.z, { g: 0.95, cat: 'boom', ref: 11, far: 80, rate: R(0.9, 1.12) }); else this._at('explode', e.x, e.y, e.z, { g: 0.75, cat: 'boom', ref: 10, far: 70, rate: k === 'shatter' ? R(1.5, 1.7) : R(1.2, 1.35) });
  }
  on_swing(e, m) { this._xp('xswing', e.p, m, 0.6, { rate: R(0.93, 1.07) }); }
  on_slash(e) { if (e.hits) this._x('xcut', e.p, e, 0.75); }
  on_pounce(e) { this._x('xswing', e.p, e, 0.7, { rate: 0.7 }); this._x('xlaugh', e.p, e, 0.55, { rate: R(1.05, 1.2) }); }
  on_heart(e, m) { if (this._mine(e.p)) { this._play('xheart', { g: 0.7, cat: 'me', force: true }); this._duck(0.5, 0.8); } this._xp('xlaugh', e.by, m, 0.6, { rate: R(0.92, 1.08), delay: 0.2 }); }
  on_turnStart(e) { this._x('xturn', e.p, e, 0.8, { force: true }); if (this._mine(e.p)) this._duck(0.3, 2); }
  on_infected(e, m) { this._xp('poof', e.p, m, 0.7); this._xp('xlaugh', e.p, m, 0.85, { rate: 0.86, force: true }); }
  on_freeze(e, m) { this._xp('xfreeze', e.p, m, 0.55); }
  on_zero(e) { this._x('xfreeze', e.p, e, 0.9, { rate: 0.7, force: true }); }
  on_shatter(e) { this._at('shieldBreak', e.x, e.y, e.z, { g: 0.7, cat: 'misc', ref: 7, far: 45 }); }
  on_angel(e) { this._x('xangel', e.p, e, 0.9, { force: true, wet: 0.35 }); }
  on_turret(e) { this._x('bag', e.owner, e, 0.5, { rate: 1.25 }); }
  on_turretShot(e) { this._at('throw', e.x, e.y, e.z, { g: 0.4, cat: 'shot', ref: 4, far: 26, rate: 1.35 }); }
  on_perk(e, m) { if (this._mine(e.p)) this._play(e.lv === 1 && /_ult$/.test(e.id) ? 'up3' : 'xperk', { g: 0.65, cat: 'me', wet: 0.2, force: true }); }
  on_ultPick(e) { if (this._mine(e.p)) this._play('up3', { g: 0.6, cat: 'me', wet: 0.25, rate: 0.8, force: true }); }
  on_ult(e, m) {
    this._duck(0.6, 0.9); this._xp('xlaugh', e.p, m, 0.8, { rate: 0.82, force: true, wet: 0.3 });
    if (e.id === 'rush') { this._xp('xswing', e.p, m, 0.9, { rate: 0.5, force: true }); this._xp('xlaugh', e.p, m, 0.5, { rate: 1.2, delay: 0.18, force: true }); }
    else if (e.id === 'ghost') { this._xp('xturn', e.p, m, 0.6, { rate: 1.9, force: true }); this._xp('xfreeze', e.p, m, 0.5, { rate: 0.5, delay: 0.1, force: true }); }
    else { this._xp('toll', e.p, m, 0.6, { rate: 0.8, force: true, wet: 0.4 }); for (const id of e.back) this._at('xlaugh', m.players[id].x, 1, m.players[id].z, { g: 0.5, cat: 'misc', ref: 7, far: 44, delay: 0.25 + 0.12 * (id % 4), rate: 1 + (id % 5) * 0.06 }); }
  }
  on_final(e) { if (this.track === 'match') { this.track = 'overtime'; this._play('p:swell:0', { g: 0.5, cat: 'me', music: true }); this.mus.play('laststand', 0.7, 0.9); } for (let i = 0; i < 3; i++) this._play('toll', { g: 0.65, cat: 'me', rate: 1, wet: 0.4, delay: i * 0.9, force: true }); if (this._mine(e.p)) this._play('up3', { g: 0.75, cat: 'me', wet: 0.25, delay: 0.4, force: true }); }

  _heat(e, k) { const c = this.view?.camera; if (!c) return; const d = Math.hypot(e.x - c.position.x, e.z - c.position.z); if (d < 30) this.heat = Math.min(1.4, this.heat + k * (1 - d / 34)); }

  // ---------- 每帧 ----------
  update(dt, view, match) {
    this.view = view; this.xm = !!match?.x; const c = this.ctx; if (!c) return; if (c.state !== 'running' && !this.opt.ctx) return; this._tick = (this._tick || 0) + 1;
    if (!this.irDone) this._reverb();
    this.mus.update(); if (this.paused || this.opt.ctx) return;
    const lob = !match; this._loop('w0', 'wind:0', lob ? 0.1 : 0.15, 1, -0.75); this._loop('w1', 'wind:1', lob ? 0.1 : 0.15, 1, 0.75); this._fire(view); if (!match) { for (const k of this.loops.keys()) if (k !== 'w0' && k !== 'w1' && k !== 'fire') this._loop(k, '', 0); return; }
    const me = view.me; if (match.state === 'countdown' && !this.cd) { this.cd = true; if (match.countdown > 2.2) this.on_countdown(); }
    if (this.waitGo && match.state === 'playing') { this.waitGo = false; this.mus.play(match.x ? 'xmas' : 'match', 0.4); }
    this.siegeGuns = match.siege?.guns; if (match.siege) this._siegeLive(dt, match);
    // 战况 → 配器层与速度
    this.heat = Math.max(0, this.heat - dt * (0.1 + this.heat * 0.16)); const T = match.rules.target, best = match.teams ? Math.max(...match.teamScore) : match.leader >= 0 ? match.players[match.leader].stats.ko : 0, late = match.state === 'playing' && (match.siege ? match.siege.phase === 'fight' && match.siege.tower.hp < match.siege.tower.hpMax * 0.3 : match.x ? !!match.x.final : match.overtime || match.timeLeft <= 60 || best >= T * 0.88);
    if (match.state === 'playing') { this.mus.level(1, late ? 1 : Math.round(smooth(0.12, 0.6, this.heat) * 20) / 20, this.heat > 0.4 ? 0.35 : 1.4); this.mus.level(2, late ? 1 : 0, 0.8); this.mus.tempo = late ? 1.05 : 1; }
    // 最后十秒
    const sec = Math.ceil(match.timeLeft); if (match.state === 'playing' && sec !== this.lastSec) { if (sec <= 10 && sec > 0 && this.lastSec < 99) this._play(sec <= 3 ? 's:clock:1' : 's:clock:0', { g: sec <= 3 ? 0.6 : 0.4, cat: 'me', rate: 1 }); this.lastSec = sec; }
    if (me) this._self(dt, me, match, view); this._others(dt, match, view);
  }
  /** 混响脉冲就绪后装入。ConvolverNode 要求采样率与声卡一致（iPad 是 48000，合成用 44100），不一致时先重采样 */
  _reverb() {
    const h = this.bank.get('r:hall:0'), t = this.bank.get('r:town:0'); if (!h || !t) return; this.irDone = true;
    try { this.hall.buffer = this._fit(h); this.town.buffer = this._fit(t); } catch (e) { console.warn('混响不可用，改为干声', e); }
  }
  _fit(b) {
    const c = this.ctx, sr = c.sampleRate; if (b.sampleRate === sr) return b;
    const k = b.sampleRate / sr, n = Math.max(1, Math.floor(b.length / k)), o = c.createBuffer(b.numberOfChannels, n, sr);
    for (let ch = 0; ch < b.numberOfChannels; ch++) { const x = b.getChannelData(ch), y = o.getChannelData(ch); for (let i = 0; i < n; i++) { const p = i * k, j = p | 0, f = p - j; y[i] = x[j] * (1 - f) + (x[j + 1] || 0) * f; } }
    return o;
  }
  /** 最近的一处篝火 */
  _fire(view) {
    const cam = view.camera; let best = null, bd = 18; for (const f of LAYOUT.fires || []) { const d = Math.hypot(f.x - cam.position.x, f.z - cam.position.z); if (d < bd) { bd = d; best = f; } }
    if (best) { const p = this._pos || (this._pos = { x: 0, y: 0, z: 0 }); p.x = best.x; p.y = 0.5; p.z = best.z; const q = this._space(p, 4, 18); if (q) { this._loop('fire', 'fire:0', q.g * 0.6, 1, q.pan, q.lp); return; } } if (this.loops.has('fire')) this._loop('fire', '', 0);
  }
  _self(dt, me, match, view) {
    // 收集：铲雪循环 + 越来越高的刻度音；攒够升级时提示
    if (me.alive && me.collecting) { this._loop('scoop', 'scoop:0', me.collectPile >= 0 ? 0.4 : 0.3, 0.95 + me.snow / 600 + (me.collectPile >= 0 ? 0.12 : 0), 0.05); const k = Math.floor(me.snow / 10); if (k > this.tickSnow && this.tickSnow >= 0) this._play('tick', { g: 0.22, cat: 'me', rate: 2 ** (Math.min(18, k) / 12) * 0.8, wet: 0.05 }); this.tickSnow = k; } else { if (this.loops.has('scoop')) this._loop('scoop', '', 0); this.tickSnow = Math.floor(me.snow / 10); }
    const ready = match.canUpgrade(me); if (ready && !this.wasReady && match.state === 'playing') this._play('ready', { g: 0.4, cat: 'me', rate: 1, wet: 0.12 }); this.wasReady = ready;
    const full = me.charging && me.charge >= 1; if (full && !this.full) this._play('charged', { g: 0.34, cat: 'me', rate: 1 }); this.full = full;
    // 低体温：心跳、哆嗦，音乐变闷
    const hp = !match.x ? me.hp : me.team === 1 || match.x.final?.p === me.id ? (me.hp / me.xs.hpMax) * 100 : 100;   // 圣诞特供的人类按心数算，不走体温心跳
    const low = me.alive && hp < 32 && match.state === 'playing'; this._muffle(low || (!me.alive && match.state === 'playing')); if (low) { this.beat -= dt; if (this.beat <= 0) { this.beat = 0.62 + (hp / 32) * 0.42; this._play('heart', { g: 0.75 - hp / 80, cat: 'me', rate: 1, wet: 0 }); } this.shiver -= dt; if (this.shiver <= 0) { this.shiver = R(3.5, 6); this._play('shiver', { g: 0.3, cat: 'me' }); } } else this.beat = 0.15;
  }
  _others(dt, match, view) {
    // 别人的收集声（只取最近一个）
    let bp = null, bd = 13; const cam = view.ear || view.camera.position; for (const p of match.players) if (p.id !== view.meId && p.alive && p.collecting) { const d = Math.hypot(p.x - cam.x, p.z - cam.z); if (d < bd) { bd = d; bp = p; } }
    const P = this._pos || (this._pos = { x: 0, y: 0, z: 0 }); if (bp) { P.x = bp.x; P.y = bp.y; P.z = bp.z; const q = this._space(P, 3.5, 14); if (q) this._loop('scoop2', 'scoop:0', q.g * 0.34, 0.92, q.pan, q.lp); } else if (this.loops.has('scoop2')) this._loop('scoop2', '', 0);
    // 火箭弹呼啸（多普勒）与贴耳飞过的雪弹
    let rk = null, rd = 45; for (const q of match.projectiles) {
      const dx = cam.x - q.x, dy = cam.y - q.y, dz = cam.z - q.z, d = Math.hypot(dx, dy, dz); if (q.slot === 3 && d < rd) { rd = d; rk = q; }
      if (q.owner !== view.meId && d < 6 && !this.flown.has(q.id)) { const v2 = q.vx * q.vx + q.vy * q.vy + q.vz * q.vz, t = (dx * q.vx + dy * q.vy + dz * q.vz) / v2; if (t > -0.02 && t < 0.06) { const cx = dx - q.vx * t, cy = dy - q.vy * t, cz = dz - q.vz * t, m = Math.hypot(cx, cy, cz); if (m < 2.6) { this.flown.set(q.id, 1); if (this.flown.size > 60) this.flown.delete(this.flown.keys().next().value); this._at('flyby', q.x - 0, q.y, q.z, { g: 0.6 * (1 - m / 3.4), cat: 'fly', ref: 8, far: 12, rate: R(0.9, 1.15) * (q.slot === 0 ? 0.75 : 1) }); } } }
    }
    if (rk) { P.x = rk.x; P.y = rk.y; P.z = rk.z; const q = this._space(P, 9, 48), l = rd || 1, vr = ((cam.x - rk.x) * rk.vx + (cam.y - rk.y) * rk.vy + (cam.z - rk.z) * rk.vz) / l; if (q) this._loop('rocket', 'rocketfly:0', q.g * 0.6, clamp(1 / (1 - vr / 160), 0.75, 1.35), q.pan, q.lp); } else if (this.loops.has('rocket')) this._loop('rocket', '', 0);
  }
}

Object.assign(GameAudio.prototype, siegeSounds);   // 无尽抵御
