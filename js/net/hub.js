// 大厅频道的连接：在线人数、谁在公开匹配、快速匹配。连不上就安静地重试，界面自己藏起来，不影响单机。
import { SIM_V } from './version.js';

const WAITS = [1000, 3000, 8000, 20000, 40000];

export class HubLink {
  /** on：change() 状态变了；go(房间号) 匹配到了；fail(原因) 匹配不了 */
  constructor({ url, key, on }) {
    this.url = url.replace(/^http/, 'ws').replace(/\/$/, ''); this.key = key; this.on = on; this.up = false; this.old = false; this.n = 0; this.rooms = []; this.tries = 0; this.want = ''; this.ws = null;
    document.addEventListener('visibilitychange', () => { if (!document.hidden && !this.ws) this._open(); else if (!document.hidden) this._beat(); }); addEventListener('online', () => { if (!this.ws) this._open(); });
  }
  start() { if (!this.ws) this._open(); }
  _open() {
    clearTimeout(this.wait); let ws; try { ws = new WebSocket(this.url + '/lobby'); } catch { this._later(); return; } this.ws = ws; this.seen = performance.now();
    ws.onopen = () => { ws.send(JSON.stringify({ t: 'hi', v: SIM_V, key: this.key })); clearInterval(this.beat); this.beat = setInterval(() => this._beat(), 12000); };
    ws.onmessage = (e) => { if (this.ws !== ws) return; this.seen = performance.now(); if (e.data === 'pong') return; let d; try { d = JSON.parse(e.data); } catch { return; } this._msg(d); };
    ws.onclose = () => { if (this.ws === ws) this._down(); };
  }
  _down() { const ws = this.ws; this.ws = null; clearInterval(this.beat); if (ws) { ws.onclose = null; ws.close(); } const was = this.up; this.up = false; this.rooms = []; if (was) this.on.change(); this._later(); }
  _later() { clearTimeout(this.wait); if (document.hidden) return; this.wait = setTimeout(() => this._open(), WAITS[Math.min(this.tries++, WAITS.length - 1)]); }
  _beat() { if (this.ws?.readyState !== 1) return; if (performance.now() - this.seen > 30000) { this._down(); return; } this.ws.send('ping'); }
  _msg(d) {
    if (d.t === 'hub') { this.up = true; this.tries = 0; this.n = d.n; this.rooms = d.rooms; this.on.change(); if (this.want) this._ask(); } else if (d.t === 'old') { this.old = true; this.on.change(); this._done('version'); }
    else if (d.t === 'go' && this.asked) { this.cancel(); this.on.go(d.code); } else if (d.t === 'busy' && this.asked) this._done('busy');
  }
  _ask() { if (this.asked || !this.up) return; this.asked = true; this.ws.send(JSON.stringify({ t: 'quick', mode: this.want })); }
  _done(why) { if (!this.want) return; this.cancel(); this.on.fail(why); }
  /** 请服务器挑一个公开房间；没连上会等一会儿 */
  quick(mode) { this.cancel(); this.want = mode; this.late = setTimeout(() => this._done('lost'), 8000); if (this.up) this._ask(); else { this.tries = 0; this.start(); } }
  cancel() { this.want = ''; this.asked = false; clearTimeout(this.late); }
}
