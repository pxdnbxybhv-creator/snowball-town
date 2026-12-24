// 联机连接：进房间、断线重连、把消息分给房间界面和对局。
import { SIM_V } from './version.js';
import { CODE_CHARS, CODE_LEN } from './proto.js';

const WAITS = [300, 800, 1500, 2500, 4000, 6000, 8000, 8000, 8000];   // 断线后每次重试前等多久（毫秒），合计不超过服务器保留席位的 45 秒
const uid = () => { const b = crypto.getRandomValues(new Uint8Array(12)); return [...b].map((v) => v.toString(16).padStart(2, '0')).join(''); };
export const newCode = () => { const b = crypto.getRandomValues(new Uint32Array(CODE_LEN)); return [...b].map((v) => CODE_CHARS[v % CODE_CHARS.length]).join(''); };
/** 同一个标签页刷新后还是同一个人，能回到原来的座位 */
export function myKey() { try { let k = sessionStorage.getItem('snowtown.key'); if (!k) sessionStorage.setItem('snowtown.key', k = uid()); return k; } catch { return uid(); } }

export class Net {
  /**
   * on：room(名单) begin(开局) seat(换人) status('open'|'retry'|'closed', 原因) msg(对局消息) snap(快照)
   * @param {{url:string, key:string, me:()=>object, on:any}} o
   */
  constructor({ url, key, me, on }) { this.url = url.replace(/^http/, 'ws').replace(/\/$/, ''); this.me = me; this.on = on; this.key = key; this.ws = null; this.code = ''; this.room = null; this.tries = 0; this.dead = true; this.seen = 0; this.beat = 0; document.addEventListener('visibilitychange', () => { if (!document.hidden && !this.dead && this.ws?.readyState !== 1 && this.wait) { clearTimeout(this.wait); this._open(false); } }); }
  get live() { return !this.dead; }

  create() { this._start(newCode(), true); }
  join(code) { this._start(code, false); }
  _start(code, create) { this.leave(); this.dead = false; this.code = code; this.tries = 0; this.everIn = false; this._open(create); }
  _open(create) {
    this.wait = 0; let ws; try { ws = new WebSocket(`${this.url}/room/${this.code}`); } catch { this._lost(create); return; } this.ws = ws; ws.binaryType = 'arraybuffer';
    const t = setTimeout(() => { if (ws.readyState === 0) ws.close(); }, 9000);
    ws.onopen = () => { clearTimeout(t); this.seen = performance.now(); ws.send(JSON.stringify({ t: 'hi', v: SIM_V, key: this.key, create, ...this.me() })); clearInterval(this.beat); this.beat = setInterval(() => this._beat(ws), 5000); };
    ws.onmessage = (e) => { if (this.ws !== ws) return; this.seen = performance.now(); if (typeof e.data !== 'string') { this.on.snap(e.data); return; } if (e.data === 'pong') return; let d; try { d = JSON.parse(e.data); } catch { return; } this._msg(d); };
    ws.onclose = () => { clearTimeout(t); if (this.ws !== ws) return; this.ws = null; clearInterval(this.beat); this._lost(create && !this.everIn); };
  }
  _beat(ws) { if (this.ws !== ws || ws.readyState !== 1) return; if (performance.now() - this.seen > 14000) { ws.close(); this.ws = null; clearInterval(this.beat); this._lost(false); return; } ws.send('ping'); }
  _lost(create) { if (this.dead) return; if (this.tries >= (this.everIn ? WAITS.length : 2)) { this._stop('lost'); return; } this.on.status('retry', this.everIn ? 'again' : 'first'); this.wait = setTimeout(() => this._open(create), WAITS[this.tries++]); }
  _stop(why) { this.dead = true; this.room = null; clearTimeout(this.wait); clearInterval(this.beat); const w = this.ws; this.ws = null; if (w) { w.onclose = null; w.close(); } this.on.status('closed', why); }
  _msg(d) {
    if (d.t === 'no') { if (d.why === 'taken' && !this.everIn) { this.code = newCode(); const w = this.ws; this.ws = null; w?.close(); this._open(true); return; } this._stop(d.why); return; }
    if (d.t === 'room') { const first = !this.everIn || this.tries > 0; this.everIn = true; this.tries = 0; this.room = d; if (first) this.on.status('open'); this.on.room(d); return; }
    if (d.t === 'begin') { this.on.begin(d); return; } if (d.t === 'seat') { this.on.seat(d); return; } this.on.msg(d);
  }
  send(d) { if (this.ws?.readyState === 1) this.ws.send(d instanceof ArrayBuffer ? d : JSON.stringify(d)); }
  leave() { if (this.dead) return; this.send({ t: 'bye' }); this.dead = true; this.room = null; clearTimeout(this.wait); clearInterval(this.beat); const w = this.ws; this.ws = null; if (w) { w.onclose = null; setTimeout(() => w.close(), 60); } }
}
