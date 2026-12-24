// 联机与游戏本体之间的胶水：保存房间状态给界面看，处理快速匹配，把服务器的开局消息变成一局 NetMatch。
import { BOT_NAMES, BOT_NAMES_EN, ONLINE_URL } from '../config.js';
import { L } from '../core/i18n.js';
import { NET_MODES, cleanCode, validCode } from './proto.js';
import { Net, myKey } from './client.js';
import { HubLink } from './hub.js';
import { NetMatch } from './mirror.js';

const NOBOTS = { update() {} };
/** 服务器地址：网址里的 ?server= 优先（调试用）；游戏文件由联机服务器自己提供时用同一个地址；否则用配置里的 */
function serverUrl(Q) { const q = Q.get('server'); if (q && /^(https?|wss?):\/\//.test(q)) return q; const m = document.querySelector('meta[name=online]'); return m ? location.origin : ONLINE_URL; }

export class Online {
  /** @param {any} game @param {{enter:Function, lobby:Function, results:Function}} api */
  constructor(game, api) {
    this.game = game; this.api = api; this.url = serverUrl(game.Q); this.status = 'idle'; this.why = ''; this.room = null; this.invite = ''; this.fresh = false;
    const c = cleanCode(game.Q.get('room')); if (this.url && validCode(c)) this.invite = c;
    this.seek = 0; const key = myKey(); this.hub = this.url ? new HubLink({ url: this.url, key, on: { change: () => this.game.ui?.hubChanged(), go: (c) => this._go(c), fail: (why) => this._noGo(why) } }) : null;
    this.net = this.url ? new Net({ url: this.url, key, me: () => this._me(), on: { room: (d) => this._room(d), begin: (d) => this._begin(d), seat: (d) => this._seat(d), status: (s, w) => this._status(s, w), msg: (d) => this.match?.onMsg(d), snap: (b) => this.match?.onSnap(b) } }) : null;
  }
  get ready() { return !!this.net; }
  get active() { return !!this.net?.live; }
  get match() { const m = this.game.match; return m && m.net ? m : null; }
  _me() { const S = this.game.settings; return { name: S.name, skin: S.skin, look: S.look }; }
  _draw() { this.game.ui.roomChanged(); }

  // ---------- 快速匹配：大厅频道挑好房间，再按普通房间进去；刚好散了或满了就重新挑，最多两次 ----------
  quick() { this._seek(); this._pick(); this._draw(); }
  _seek() { if (this.net.live) this.net.leave(); this.hub.cancel(); this.room = null; this.fresh = false; this.invite = ''; this.status = 'wait'; this.why = ''; this.seek = 3; this._url(''); }
  /** 大厅通知上的“加入” */
  joinOpen(code) { this._seek(); this._go(code); this._draw(); }
  _pick() { const m = this.game.settings.mode; this.hub.quick(NET_MODES.includes(m) ? m : 'team'); }
  _go(code) { if (!this.seek) return; this._home(() => { if (this.seek) this.net.join(code); }); }
  /** 联机的金币要记到账号上：连之前先确保开过户，最多等 1.5 秒，等不到也照常联机 */
  _home(f) { const K = this.game.house?.link, n = this.nth = (this.nth || 0) + 1; if (!K?.site || K.me || K.status === 'off') { f(); return; } Promise.race([K.ensure(), new Promise((r) => setTimeout(r, 1500))]).then(() => { if (n === this.nth) f(); }); }
  _noGo(why) { if (!this.seek) return; this.seek = 0; this.status = 'idle'; this.why = why; this._draw(); }

  // ---------- 房间界面调用 ----------
  create() { this.fresh = true; this.status = 'wait'; this.why = ''; this._home(() => this.net.create()); this._draw(); }
  join(code) { this.fresh = false; this.status = 'wait'; this.why = ''; this._home(() => this.net.join(code)); this._draw(); }
  leave() { this.seek = 0; this.nth = (this.nth || 0) + 1; this.hub?.cancel(); if (this.net?.live) this.net.leave(); this.status = 'idle'; this.room = null; this.why = ''; this.invite = ''; this._url(''); }
  send(d) { this.net.send(d); }
  link() { const q = new URLSearchParams(location.search); for (const k of [...q.keys()]) if (k !== 'server') q.delete(k); q.set('room', this.room?.code || ''); return `${location.origin}${location.pathname}?${q}`; }
  /** 网址里带上房间号：刷新页面还能回来 */
  _url(code) { const q = new URLSearchParams(location.search); if ((q.get('room') || '') === code) return; if (code) q.set('room', code); else q.delete('room'); try { history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + location.hash); } catch { /* 忽略 */ } }

  // ---------- 服务器消息 ----------
  _status(s, why) {
    if (s === 'closed' && this.seek > 1 && (why === 'gone' || why === 'full')) { this.seek--; this._pick(); return; }
    if (s === 'open') { this.status = 'in'; this.invite = ''; this.seek = 0; } else if (s === 'retry') { if (this.status !== 'in' || why === 'first') this.status = 'wait'; } else {
      this.status = 'idle'; this.room = null; this.why = why; this.seek = 0; this._url(''); if (this.match || this.game.state === 'results') { if (this.game.state !== 'results') this.api.lobby(); } if (this.game.state === 'lobby') this.game.ui.openRoom();
    }
    this._draw();
  }
  _room(d) {
    const first = !this.room; this.room = d; d.at = performance.now() + (d.left || 0); this.status = 'in'; this._url(d.open ? '' : d.code);   // at：公开匹配自动开局的时刻
   
    if (first && this.fresh && d.you === d.host) { const S = this.game.settings; this.fresh = false; this.send({ t: 'set', mode: NET_MODES.includes(S.mode) ? S.mode : 'team', level: S.difficulty }); if (S.mode === 'xmas' && S.side) this.send({ t: 'team', team: 1 }); }
    const m = this.match; if (m && this.game.state === 'match' && !d.live && m.state !== 'over') { this.api.lobby(); this.game.ui.openRoom(); }   // 掉线期间对局已经结束，或服务器重启过
    this._draw();
  }
  _names(d) { return d.roster.map((r, i) => (i === d.pid ? this.game.settings.name || L('你', 'You') : r.nick >= 0 ? L(BOT_NAMES, BOT_NAMES_EN)[r.nick] : r.name || L(`玩家${i + 1}`, `Player ${i + 1}`))); }
  _begin(d) {
    const g = this.game, old = this.match; if (old && g.state === 'match' && old.state === 'over') this.api.results(); const resume = !!old && g.state === 'match' && old.state !== 'over', names = this._names(d);
    const roster = d.roster.map((r, i) => ({ name: names[i], team: r.team, bot: !r.human, skin: r.skin, look: r.look })); [roster[0], roster[d.pid]] = [roster[d.pid], roster[0]]; const siege = d.mode === 'siege', off = d.roster.map((r) => !r.human); [off[0], off[d.pid]] = [off[d.pid], off[0]]; if (siege) for (const r of roster) r.bot = false; if (g.match) g.match.dispose();
    const m = new NetMatch({ world: g.world, layout: g.layout, mode: d.mode, roster, seed: 1, rules: d.mode === 'xmas' || siege ? { level: d.level } : undefined }, { pid: d.pid, id: d.id, time: d.time, send: (b) => this.net.send(b), tell: (o) => this.net.send(o) }); for (const [id, k] of d.props) m.setProp(id, k); m.place(d.at);
    if (siege) m.players.forEach((p, i) => { p.gone = off[i]; if (off[i]) p.alive = false; });   // 空着的座位
    m.players[0].bot = false; g.lastOpts = { mode: d.mode, difficulty: 'online' }; this.api.enter(m, NOBOTS, { side: roster[0].team > 0 ? 1 : 0, resume });
  }
  _seat(d) {
    const m = this.match; if (!m) return; const i = m.map(d.p), p = m.players[i]; if (!p || i === 0) return; p.name = d.name || L(`玩家${d.p + 1}`, `Player ${d.p + 1}`); p.bot = !d.human && !m.siege; if (m.siege) p.gone = !d.human; const re = p.skin !== d.skin || JSON.stringify(p.look) !== JSON.stringify(d.look); p.skin = d.skin; p.look = d.look;
    if (re) this.game.characters.recast?.(i, m); this.game.ui.hud.seat?.(p, d.human);
  }
  /** 每帧调用：对局中网络断了就在屏幕上说明 */
  update() { const m = this.match; if (!m || this.game.state !== 'match') return; this.game.ui.hud.link?.(m.state !== 'over' && performance.now() - m.lastAt > 1500); }
}
