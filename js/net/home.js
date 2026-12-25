// 家园的连接：账号资料走 /api/操作（POST，凭证在浏览器自己带的 HttpOnly cookie 里，脚本碰不到），串门和通知走 /home 的 WebSocket。
// 只在游戏由联机服务器自己提供时可用；GitHub Pages 上没有服务器，status 一直是 none。
import { HOME_V } from '../data/furniture.js';

const WAITS = [1000, 3000, 8000, 20000, 40000], KEEP = 'snowtown.home';   // KEEP：这台设备开过账号的记号（只有 UID，不是凭证），用来在账号丢了时说清楚

export class HomeLink {
  /**
   * @param {{site:boolean, face:()=>any, on:{change:Function, msg:Function, note:Function}}} o
   * status：none 这个网址没有服务器 · idle 还没开户 · load 正在连 · ok 可用 · off 服务器没开家园 · down 连不上 · full 名额满了 · old 页面太旧
   */
  constructor({ site, face, on }) {
    this.site = site; this.face = face; this.on = on; this.status = site ? 'idle' : 'none'; this.me = null; this.skew = 0; this.at = 0; this.ws = null; this.tries = 0; this.place = null; this.lost = ''; this.sent = '';
    if (!site) return;
    document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (!this.ws) this._open(); else this._beat(); }); addEventListener('online', () => { if (!this.ws) this._open(); });
  }
  /** 服务器的现在（毫秒） */
  now() { return Date.now() + this.skew; }
  get up() { return this.ws?.readyState === 1 && !!this.live; }
  get uid() { return this.me?.uid || ''; }

  // ---------- 账号 ----------
  /** 开网页时看一眼有没有账号，不新建 */
  async peek() { if (!this.site) return; const r = await this._get(); if (r) this._open(); this.on.change(); }
  async _get() {
    try {
      const a = await fetch('/api/me', { cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(10000) }), d = await a.json();
      if (d.ok && d.v !== HOME_V) { this.status = 'old'; return null; } if (!d.ok) { this.status = d.why === 'off' ? 'off' : 'down'; return null; } if (d.me) { this._me(d.me, d.now); this.status = 'ok'; return d.me; }
      let was = ''; try { was = localStorage.getItem(KEEP) || ''; } catch { /* 忽略 */ } this.lost = was; this.me = null; this.status = 'idle'; return null;
    } catch { this.status = 'down'; return null; }
  }
  /** 确保有账号：没有就开一个。两个标签页同时来也只开一个（navigator.locks）。返回 true 或 false，原因看 status */
  ensure() {
    if (!this.site) return Promise.resolve(false); if (this.me && this.status === 'ok') return Promise.resolve(true); if (this.busy) return this.busy; if (this.status !== 'off') this.status = 'load'; this.on.change();
    const run = async () => {
      if (await this._get()) return true; if (this.status !== 'idle') return false; const r = await this.post('start', this.face(), true); if (r.ok) { this.status = 'ok'; this.sent = this._sig(); return true; } this.status = r.why === 'full' ? 'full' : r.why === 'off' ? 'off' : 'down'; return false;
    };
    const locks = /** @type {any} */ (navigator).locks, go = locks?.request ? locks.request('snowhome', run) : run();
    this.busy = Promise.resolve(go).catch(() => { this.status = 'down'; return false; }).then((ok) => { this.busy = null; if (ok) { this.tries = 0; this._open(); } this.on.change(); return ok; }); return this.busy;
  }
  /** 昵称、角色、服装改了就告诉服务器；合并连续的改动 */
  faceSoon() { if (!this.me) return; clearTimeout(this.ft); this.ft = setTimeout(() => { const s = this._sig(); if (s === this.sent) return; this.sent = s; this.post('face', this.face()); }, 1500); }
  _sig() { return JSON.stringify(this.face()); }
  _me(me, now) {
    if (now && now < this.at) return; if (now) { this.at = now; this.skew = now - Date.now(); } this.me = me; this.lost = ''; try { if (localStorage.getItem(KEEP) !== me.uid) localStorage.setItem(KEEP, me.uid); } catch { /* 忽略 */ }
  }
  /** 一次操作。返回 { ok, why?, ...}；why 多一个 net 表示没连上 */
  post(verb, data = {}, quiet = false) {
    // 同一账号只有一局待领。快速重开时等上一局提交完成，其他操作不受影响。
    if (verb !== 'begin' && verb !== 'solo' && verb !== 'game') return this._post(verb, data, quiet);
    const sent = (this.roundPending || Promise.resolve()).then(() => this._post(verb, data, quiet));
    this.roundPending = sent.then(() => {}, () => {});
    return sent;
  }
  async _post(verb, data, quiet) {
    let d; try { const a = await fetch('/api/' + verb, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data), cache: 'no-store', credentials: 'same-origin', signal: AbortSignal.timeout(10000) }); d = await a.json(); } catch { return { ok: false, why: 'net' }; }
    if (d.me) this._me(d.me, d.now); if (d.why === 'who') { this.me = null; this.status = 'idle'; this._shut(); } if (d.why === 'off') this.status = 'off'; if (!quiet) this.on.change(); return d;
  }

  // ---------- 串门与通知 ----------
  _open() {
    clearTimeout(this.wait); if (!this.me || this.ws || this.status !== 'ok') return; let ws; try { ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/home'); } catch { this._later(); return; } this.ws = ws; this.live = false; this.seen = performance.now();
    ws.onopen = () => { this.live = true; clearInterval(this.beat); this.beat = setInterval(() => this._beat(), 12000); if (this.place) this.send({ t: 'in', ...(this.place !== this.uid && { uid: this.place }) }); this.on.change(); };
    ws.onmessage = (e) => { if (this.ws !== ws) return; this.seen = performance.now(); this.tries = 0; if (e.data === 'pong') return; let d; try { d = JSON.parse(e.data); } catch { return; } this._msg(d); };
    ws.onclose = (e) => { if (this.ws === ws) this._down(e.code === 4001); };
  }
  _msg(d) {
    if (d.t === 'me') { if (d.v !== undefined && d.v !== HOME_V) { this.status = 'old'; this._shut(); this.on.change(); return; } this._me(d.me, d.now); this.on.change(); if (d.note) this.on.note(d.note); return; }
    if (d.t === 'on') { const f = this.me?.friends.find((x) => x.uid === d.uid); if (f) { f.on = d.on; this.on.change(); } return; }
    this.on.msg(d);
  }
  _shut() { const ws = this.ws; this.ws = null; this.live = false; clearInterval(this.beat); if (ws) { ws.onclose = null; ws.close(); } }
  /** moved：同一个账号开了太多页面，这一页先让出来，不自动重连 */
  _down(moved = false) { const was = this.live; this._shut(); if (was) { this.on.change(); this.on.msg({ t: 'cut', moved }); } if (!moved) this._later(); }
  _later() { clearTimeout(this.wait); if (document.hidden || !this.me) return; this.wait = setTimeout(() => this._open(), WAITS[Math.min(this.tries++, WAITS.length - 1)]); }
  _beat() { if (this.ws?.readyState !== 1) return; if (performance.now() - this.seen > 30000) { this._down(); return; } this.ws.send('ping'); }
  send(d) { if (this.ws?.readyState !== 1) return false; this.ws.send(JSON.stringify(d)); return true; }
  /** 进屋：不带 uid 是回自己家。断线重连后会自动再进一次 */
  go(uid = this.uid) { this.place = uid; if (!this.ws) { this.tries = 0; this._open(); return; } this.send({ t: 'in', ...(uid !== this.uid && { uid }) }); }
  out() { if (this.place) this.send({ t: 'out' }); this.place = null; }
}
