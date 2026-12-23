// 采样库：优先在 Worker 里合成；Worker 不可用时在主线程空闲时一个一个算。
import { INST, PERC, SFX, renderItem } from './synth.js';

/** 按需要的先后排队：混响 → 界面与大厅音乐 → 武器与命中 → 其余 */
export function itemList() {
  const L = ['r:hall:0', 'r:town:0'], seen = new Set(), put = (id) => { if (!seen.has(id)) { seen.add(id); L.push(id); } };
  const inst = (...n) => n.forEach((k) => INST[k].notes.forEach((m) => put(`i:${k}:${m}`))), sfx = (...n) => n.forEach((k) => { for (let i = 0; i < SFX[k].v; i++) put(`s:${k}:${i}`); }), perc = (...n) => n.forEach((k) => { for (let i = 0; i < PERC[k].v; i++) put(`p:${k}:${i}`); });
  sfx('click', 'hover', 'open', 'close', 'uistart'); inst('box', 'harp', 'bass'); sfx('wind', 'fire', 'count', 'go', 'throw', 'hitSnow', 'hitBody', 'hitmark', 'stepSnow', 'pistol', 'scoop', 'hurt', 'poof'); inst('strings', 'choir'); perc('tri', 'jingle'); inst('pizz', 'clar'); sfx('rifle', 'rocket', 'explode', 'hitWood', 'hitStone');
  perc(...Object.keys(PERC)); inst('glock', 'horn', 'timp'); sfx(...Object.keys(SFX)); return L;
}

export class Bank {
  constructor() { this.map = new Map(); this.done = false; this.near = new Map(); this.waiters = []; }
  start(delay = 250) { if (this.begun) return; this.begun = true; setTimeout(() => this._go(), delay); }
  _go() {
    const list = itemList();
    try {
      const w = new Worker(new URL('./bank.worker.js', import.meta.url), { type: 'module' }); let last = performance.now(), dead = false;
      // Worker 载入失败、模块类型不支持或中途没了动静：把剩下的放到主线程空闲时算
      const fall = () => { if (dead) return; dead = true; clearInterval(dog); w.terminate(); if (!this.done) this._slice(list.filter((id) => !this.map.has(id))); };
      const dog = setInterval(() => { if (document.hidden) last = performance.now(); else if (performance.now() - last > 9000) fall(); }, 1500);
      w.onmessage = (e) => { if (dead) return; last = performance.now(); if (!e.data) { this.done = true; dead = true; clearInterval(dog); w.terminate(); return; } try { this.put(e.data); } catch (x) { console.warn('采样载入失败', e.data.id, x); } };
      w.onerror = (e) => { e.preventDefault?.(); fall(); }; w.onmessageerror = fall;
      w.postMessage(list);
    } catch { this._slice(list); }
  }
  _slice(list) { const next = () => { const id = list.shift(); if (!id) { this.done = true; return; } try { this.put(renderItem(id)); } catch (x) { console.warn('采样合成失败', id, x); } setTimeout(next, 24); }; next(); }
  /** 测试用：同步算完 */
  all() { for (const id of itemList()) if (!this.map.has(id)) this.put(renderItem(id)); this.done = this.begun = true; }
  put(r) {
    const b = new AudioBuffer({ length: r.ch[0].length, numberOfChannels: r.ch.length, sampleRate: r.sr }); r.ch.forEach((c, i) => b.copyToChannel(c, i)); this.map.set(r.id, b);
    const [k, name, m] = r.id.split(':'); if (k === 'i') { const a = this.near.get(name) || []; a.push([+m, b]); this.near.set(name, a); }
  }
  get(id) { return this.map.get(id); }
  /** 离 midi 最近的采样 → [采样音高, buffer] */
  pitch(name, midi) { const a = this.near.get(name); if (!a) return null; let r = a[0]; for (const x of a) if (Math.abs(x[0] - midi) < Math.abs(r[0] - midi)) r = x; return Math.abs(r[0] - midi) > 7 ? null : r; }
}
