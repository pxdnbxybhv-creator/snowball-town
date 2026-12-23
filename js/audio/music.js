// 音序器：按拍推进乐谱，把单音采样排进 WebAudio 时间线；三层配器随战况淡入淡出。
import { song, LISTS, MIX, PERCS } from './score.js';
import { PERC } from './synth.js';

const SUSTAIN = new Set(['strings', 'choir', 'horn', 'clar']);
const RING = { box: 0.9, glock: 0.8, harp: 0.7, timp: 0.6, bass: 0.12, pizz: 0.2 };

export class Music {
  /** out：干声总线；wet：混响输入 */
  constructor(ctx, bank, out, wet) { this.ctx = ctx; this.bank = bank; this.out = out; this.wet = wet; this.deck = null; this.layers = [1, 0, 0]; this.tempo = 1; this.ahead = 0.32; this.cap = 110; this.shuffle = 0; }

  /** 切换曲目单；fade 秒 */
  play(list, fade = 0.8, delay = 0) {
    if (this.deck && this.deck.list === list) return; this.stop(fade); if (!list) return;
    const c = this.ctx, d = { list, songs: LISTS[list], k: LISTS[list].length > 1 ? this.shuffle++ % LISTS[list].length : 0, i: 0, beat: 0, time: c.currentTime + 0.08 + delay, gain: c.createGain(), send: c.createGain(), layer: [], strips: new Map(), wait: true };
    d.gain.connect(this.out); d.send.connect(this.wet); for (let l = 0; l < 3; l++) { const a = c.createGain(), b = c.createGain(); a.gain.value = b.gain.value = this.layers[l]; a.connect(d.gain); b.connect(d.send); d.layer.push([a, b]); }
    d.song = song(d.songs[d.k]); this.deck = d; d.voices = 0;         // 声部按曲目各自计数：旧曲的尾音不占、也不误减新曲的名额
  }
  stop(fade = 0.8) {
    const d = this.deck; this.deck = null; if (!d) return; const t = this.ctx.currentTime; for (const g of [d.gain, d.send]) { g.gain.setValueAtTime(1, t); g.gain.linearRampToValueAtTime(0, t + fade); } setTimeout(() => { d.gain.disconnect(); d.send.disconnect(); }, (fade + 0.5) * 1000);
  }
  /** 设置某层目标音量 0..1 */
  level(l, v, tc = 0.7) { if (Math.abs(this.layers[l] - v) < 0.01) return; this.layers[l] = v; const d = this.deck; if (d) for (const g of d.layer[l]) g.gain.setTargetAtTime(v, this.ctx.currentTime, tc); }

  _strip(d, inst, l) {
    const k = inst + l; let s = d.strips.get(k); if (s) return s; const c = this.ctx, [lv, pan, rv] = MIX[inst]; s = c.createGain(); s.gain.value = lv; let o = s; if (c.createStereoPanner) { o = c.createStereoPanner(); o.pan.value = pan; s.connect(o); }
    o.connect(d.layer[l][0]); const w = c.createGain(); w.gain.value = rv; o.connect(w); w.connect(d.layer[l][1]); d.strips.set(k, s); return s;
  }
  _note(d, e, at, spb) {
    const c = this.ctx, src = c.createBufferSource(), g = c.createGain(); let len; const v = e.v * (0.94 + Math.random() * 0.12); at = Math.max(c.currentTime, at + (Math.random() - 0.5) * 0.007);
    if (PERCS.has(e.i)) { const b = this.bank.get(`p:${e.i}:${e.m % PERC[e.i].v}`); if (!b) return; src.buffer = b; src.playbackRate.value = 0.985 + Math.random() * 0.03; g.gain.value = v; len = b.duration + 0.05; src.start(at); } else {
      const p = this.bank.pitch(e.i, e.m); if (!p) return; src.buffer = p[1]; const rate = src.playbackRate.value = 2 ** ((e.m - p[0]) / 12), hold = Math.max(0.05, e.d * spb), max = p[1].duration / rate;
      if (SUSTAIN.has(e.i)) { const at0 = hold > 0.9 ? (e.i === 'horn' || e.i === 'clar' ? 0.03 : 0.16) : 0.012, rel = hold > 0.6 ? 0.14 : 0.06, end = Math.min(hold, max - 0.1); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v, at + at0); g.gain.setTargetAtTime(0, at + end, rel); len = end + rel * 6; } else { g.gain.setValueAtTime(v, at); const end = Math.min(max, hold + RING[e.i]); g.gain.setTargetAtTime(0, at + end, 0.12); len = Math.min(max, end + 0.7); }
      src.start(at); src.stop(at + len + 0.02);
    }
    src.connect(g); g.connect(this._strip(d, e.i, e.l)); d.voices++; src.onended = () => { d.voices--; g.disconnect(); };
  }
  /** 每帧调用：把前瞻窗口内的音排好 */
  update() {
    const d = this.deck, c = this.ctx; if (!d) return; const now = c.currentTime;
    if (d.wait) { if (!this.bank.pitch('box', 72) || !this.bank.pitch('bass', 41) || (d.list !== 'menu' && !this.bank.pitch('pizz', 64))) { d.time = now + 0.1; return; } d.wait = false; }
    // 卡顿或从后台回来：从下一个音接着往下走，不补发。要看“下一个音”是否过期，不能看上一个音，否则遇到长音/休止会一直往后推
    { const n = d.song.ev[d.i], next = d.time + ((n ? n.b : d.song.len) - d.beat) * 60 / (d.song.bpm * this.tempo); if (next < now - 0.25) d.time += now + 0.05 - next; }
    const until = now + this.ahead;
    for (let guard = 0; guard < 4000; guard++) {
      const s = d.song, spb = 60 / (s.bpm * this.tempo), e = s.ev[d.i], b = e ? e.b : s.len, t = d.time + (b - d.beat) * spb; if (t > until) return;
      d.time = t; d.beat = b;
      if (!e) { d.k = (d.k + 1) % d.songs.length; d.song = song(d.songs[d.k]); d.i = 0; d.beat = 0; continue; }
      d.i++; if (this.layers[e.l] > 0.02 && d.voices < this.cap) this._note(d, e, t, spb);
    }
  }
}
