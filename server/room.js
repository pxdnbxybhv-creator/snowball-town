// 好友房间：成员、开局、收操作、发快照。不依赖任何平台——Cloudflare（worker.js）和普通服务器（node.mjs）都用它。
// 连接对象 conn 由外层提供：{ send(字符串|ArrayBuffer), close(代码, 原因) }；外层把收到的消息交给 message()，断开时调用 gone()。
import { TICK, MODES, DIFFICULTY, BOT_NAMES, SLOT_NADE } from '../js/config.js';
import { xmasTeams } from '../js/sim/xmas.js';
import { ownX, slowSig, slowX } from '../js/net/xmas.js';
import { slowSiege } from '../js/net/siege.js';
import { SIEGE_WIN } from '../js/data/siege.js';
import { LAYOUT } from '../js/map/layout.js';
import { World } from '../js/sim/world.js';
import { Bots } from '../js/sim/bots.js';
import { emptyCmd } from '../js/sim/game.js';
import { SKINS } from '../js/data/skins.js';
import { ITEMS, MOODS, SLOTS } from '../js/data/outfits.js';
import { randomLook } from '../js/core/progress.js';
import { SIM_V, MAX_HUMANS, MAX_LAG, NET_MODES, SNAP_EVERY, SEND_EVERY, PREDICTED, PRIVATE, STAT, packSnap, packOwn, readInput } from '../js/net/proto.js';
import { HostMatch } from './host.js';
import { MatchReview } from './review.js';
import { safeName } from './names.js';

const HOLD = 45, STALE = 9, KEEP_Q = 4, AFTER = 1.5;   // 掉线保留席位（秒）；操作积压上限与裁剪后保留的条数；结束后多久停下
// 公开匹配（毫秒）：独自等多久就先和电脑开打；来了人再等多久；坐满后多久；打完一局后多久接着打；预留的座位保留多久
const ALONE = 20000, MORE = 8000, FULL = 3000, AGAIN = 20000, DUE = 8000, IDLE = 60 * 60;   // IDLE：公开匹配里多少步没有操作就移出
const clean = (s, n) => [...String(s ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim()].slice(0, n).join('');
const r3 = (v) => Math.round(v * 1000) / 1000;
const okLook = (l) => { const o = {}; for (const s of SLOTS) { const v = l?.[s.id]; o[s.id] = ITEMS.some((i) => i.id === v && i.slot === s.id) ? v : ''; } o.mood = MOODS.some((m) => m.id === l?.mood) ? l.mood : MOODS[0].id; return o; };
/** 整理昵称、角色和服饰；家园也用它 */
export const face = (m) => ({ name: clean(m.name, 12), skin: SKINS.some((s) => s.id === m.skin) ? m.skin : 0, look: okLook(m.look) });

/** 先按协议检查字段类型，余额、阶段和物品可用性仍由 Siege.order 判定。 */
function validOrder(o) {
  if (!o || typeof o !== 'object' || Array.isArray(o)) return false;
  switch (o.k) {
    case 'ready': return o.on === undefined || typeof o.on === 'boolean';
    case 'fund': return typeof o.key === 'string' && (o.all === undefined || typeof o.all === 'boolean');
    case 'fix': return o.all === undefined || typeof o.all === 'boolean';
    case 'sell': return (o.what === 'gun' || o.what === 'fac') && Number.isInteger(o.i) && o.i >= 0 && o.i < 4;
    case 'arm': return Number.isInteger(o.slot) && o.slot >= 0 && o.slot <= SLOT_NADE;
    case 'core': case 'item': case 'use': return typeof o.id === 'string';
    case 'trap': return typeof o.id === 'string' && Number.isFinite(o.x) && Number.isFinite(o.z);
    case 'armlv': case 'coat': return true;
    default: return false;
  }
}

export class Room {
  /** @param {{code:string, rand?:()=>number, changed?:(r:Room)=>void, open?:string, done?:(list:any[])=>void, report?:(event:any)=>void}} o changed：需要持久化的内容变了；open：公开匹配的房间，值为模式；done：打完一局后收到每名真人的结果（家园发金币用）；report：只供服务端复核 */
  constructor({ code, rand = Math.random, changed = () => {}, open = '', done = () => {}, report }) {
    this.report = report; this.code = code; this.rand = rand; this.changed = changed; this.done = done; this.members = []; this.opts = { mode: 'team', level: 'normal' }; this.made = false;
    this.match = null; this.bots = null; this.world = null; this.acc = 0; this.last = 0; this.n = 0;
    this.id = 0; this.open = !!open; this.until = 0; this.now = 0; this.dues = []; if (open) { this.opts.mode = open; this.made = true; }
  }
  get live() { return this.match !== null; }
  get online() { return this.members.filter((m) => m.conn); }
  // ---------- 公开匹配：没有房主，到时间自动开局，打着的时候别人也能进来顶替电脑 ----------
  /** 给正要进来的人留一个座位 */
  expect(now) { this.dues.push(now + DUE); }
  due(now) { this.dues = this.dues.filter((t) => t > now); return this.dues.length; }
  _soon(now) { const n = this.online.length; this.until = n === 1 ? now + ALONE : n >= MAX_HUMANS ? now + FULL : Math.max(now + 4000, Math.min(this.until, now + MORE)); }
  /** 开局前两队人数相差不超过一个：把后来的人挪过去 */
  _even() { if (this.opts.mode === 'siege') return; if (this.opts.mode === 'xmas') { this._camps(); return; } for (;;) { const c = this._sizes(), t = c[0] > c[1] ? 0 : 1; if (Math.abs(c[0] - c[1]) < 2) return; this.members.findLast((m) => m.team === t).team = 1 - t; } }
  _wait(now) { if (this.online.length) { if (now >= this.until) this.start(now); } else if (this.made && !this.due(now)) this.made = false; }
  _idle(now) { for (const m of [...this.members]) if (m.conn && m.pid >= 0 && this.n - m.act > IDLE) { const c = m.conn; c.send('{"t":"no","why":"idle"}'); this._drop(m); this.gone(c, now); c.close(4000, 'idle'); if (!this.live) return; } }

  // ---------- 进出 ----------
  /** 新连接的第一条消息；成功返回成员，失败时已回复原因并返回 null */
  hello(conn, d, now) {
    this.now = now;
    const no = (why) => { conn.send(JSON.stringify({ t: 'no', why })); conn.close(4000, why); return null; };
    if (d?.t !== 'hi' || typeof d.key !== 'string' || d.key.length < 8 || d.key.length > 64) return no('bad');
    if (d.v !== SIM_V) return no('version');
    const uid = conn.uid || '';   // 只看连接上的账号。游客可登录，已有账号的座位只允许本人重连。
    let m = this.members.find((x) => x.key === d.key);
    if (m?.uid && m.uid !== uid) return no('bad');
    if (!m) {
      if (d.create && this.made) return no('taken'); if (!d.create && !this.made) return no('gone');
      this.members = this.members.filter((x) => x.conn || this._held(x, now)); if (this.members.length >= MAX_HUMANS) return no('full');
      m = { key: d.key, conn: null, team: this._side(), pid: -1, left: 0, ...fresh() }; this.members.push(m);
    } else if (m.conn && m.conn !== conn) { const old = m.conn; m.conn = null; old.member = null; old.close(4001, 'moved'); }   // 同一个人重连：顶掉旧连接
    if (m.uid !== uid) { m.uid = uid; m.credit = null; }
    this.made = true; Object.assign(m, this._face(d), { conn, left: 0 }, fresh()); conn.member = m; this.dues.shift();
    if (this.live) this._join(m); else if (this.open) this._soon(now); this.tell(); this.changed(this); return m;
  }
  _face(d) { const f = face(d); if (this.open) f.name = safeName(f.name); return f; }
  /** 外层从休眠中恢复一名成员 */
  restore(conn, a) { const m = { key: a.key, team: a.team ? 1 : 0, pid: -1, left: 0, ...face(a), ...fresh(), conn }; conn.member = m; this.members.push(m); }
  gone(conn, now) { this.now = now; const m = conn.member; if (!m) return; conn.member = null; if (m.conn !== conn) return; m.conn = null; m.left = now; this._leaveSeat(m); if (!this.live) this._drop(m); this._ended(); this.tell(); this.changed(this); }
  _drop(m) { const i = this.members.indexOf(m); if (i >= 0) this.members.splice(i, 1); }
  _held(m, now) { return this.live && m.pid >= 0 && now - m.left < HOLD * 1000; }
  /** 没有人在线就停下对局，房间作废 */
  _ended() { if (this.online.length) return; this.stop(); this.members = []; this.made = false; }
  /** 新来的人先放哪边：圣诞特供先当人类，坐满再当捣蛋鬼；其他模式去人少的一边 */
  _side() { const [a, b] = this._sizes(); return this.opts.mode === 'siege' ? 0 : this.opts.mode === 'xmas' ? (a < MODES.xmas.humans ? 0 : 1) : a <= b ? 0 : 1; }
  _camps() { this.members.forEach((m, i) => { m.team = i < MODES.xmas.humans ? 0 : 1; }); }
  _sizes() { const n = [0, 0]; for (const m of this.members) n[m.team]++; return n; }
  get host() { return this.members.find((m) => m.conn) || null; }

  // ---------- 消息 ----------
  message(conn, data, now) {
    this.now = now; const m = conn.member;
    if (typeof data !== 'string') { if (m && this.live) this._input(m, data); return; }
    if (data === 'ping') { conn.send('pong'); return; } if (data.length > 1500) return;
    let d; try { d = JSON.parse(data); } catch { return; } if (!d || typeof d !== 'object') return;
    if (!m) { this.hello(conn, d, now); return; }
    const host = m === this.host && (!this.open || (d.t === 'go' && this.online.length === 1));   // 公开匹配没有房主；只有一个人在等时可以提前开打
    if (d.t === 'set' && host && !this.live) { if (NET_MODES.includes(d.mode)) this._mode(d.mode); if (Object.hasOwn(DIFFICULTY, d.level)) this.opts.level = d.level; }
    else if (d.t === 'team' && !this.live && !this.open && this.opts.mode !== 'siege') m.team = d.team ? 1 : 0;
    else if (d.t === 'pick') { if (this.live && m.pid >= 0 && this.match.pick(m.pid, d)) { this._played(m); this._observe('order', m); } return; }
    else if (d.t === 'sg') {
      const s = this.match?.siege, o = d.o;
      if (!s || m.pid < 0 || !validOrder(o) || !this._quota(m, now)) return;
      if (o.k === 'ready' && s.ready.has(m.pid) === (o.on !== false)) return;
      if (s.order(m.pid, o) === '') { this._played(m); this._observe('order', m, o, s.wave); }
      return;
    }
    else if (d.t === 'me') { Object.assign(m, this._face(d)); }
    else if (d.t === 'go' && host && !this.live) { this.start(now); return; }
    else if (d.t === 'emote' && this.live && m.pid >= 0 && now - m.emoteAt > 1200) { m.emoteAt = now; this._cast({ t: 'emote', p: m.pid, mood: m.look.mood }, m); return; }
    else if (d.t === 'bye') { this.gone(conn, now); this._drop(m); this.changed(this); conn.close(1000, 'bye'); return; }
    else return;
    this.tell(); this.changed(this);
  }
  // 观察失败仅关闭本局的统计。照常处理输入、广播和结算。
  _observe(method, ...args) {
    try { this.review?.[method](...args); }
    catch { this.review = null; console.error('本局后台复核已停用'); }
  }
  _played(m) { m.act = this.n; m.credit.active = true; }
  /** 无尽抵御里买东西、凑钱的操作：每秒最多十来次，多的不理 */
  _quota(m, now) { m.orders = Math.min(20, m.orders + (now - m.orderAt) * 0.012); m.orderAt = now; if (m.orders < 1) return false; m.orders--; return true; }
  /** 换模式：进出圣诞特供、无尽抵御时分边的意思变了，重新分一次 */
  _mode(id) { const was = this.opts.mode; this.opts.mode = id; const odd = (k) => k === 'xmas' || k === 'siege'; if (id === was || (!odd(id) && !odd(was))) return; if (id === 'xmas') this._camps(); else if (id === 'siege') for (const m of this.members) m.team = 0; else this.members.forEach((m, i) => { m.team = i % 2; }); }
  _cast(o, skip) { const s = JSON.stringify(o); for (const m of this.members) if (m.conn && m !== skip) m.conn.send(s); }
  /** 房间名单，每人收到的 you 不同 */
  tell() {
    const list = this.members.map((m) => ({ name: m.name, skin: m.skin, look: m.look, team: m.team, on: !!m.conn, pid: m.pid })), host = this.members.indexOf(this.host);
    this.members.forEach((m, i) => { if (m.conn) m.conn.send(JSON.stringify({ t: 'room', code: this.code, you: i, host, live: this.live, ...(this.open && { open: true, left: Math.max(0, Math.round(this.until - this.now)) }), ...this.opts, list })); });
  }

  // ---------- 开局 ----------
  start(now) {
    const { mode, level } = this.opts, siege = mode === 'siege', n = siege ? MAX_HUMANS : MODES[mode].players, solo = mode === 'ffa', seed = (this.rand() * 1e9) | 0, on = this.online; this.members = this.members.filter((m) => m.conn); if (this.open) this._even();
    // 真人先入座：组队模式里单数号是 1 队，圣诞特供按 6 名人类、4 名捣蛋鬼排；一队坐满就换到另一队
    const side = mode === 'xmas' ? xmasTeams(0) : Array.from({ length: n }, (_, i) => (solo ? -1 : siege ? 0 : i % 2));   // 无尽抵御没有电脑：座位按上限留着，没人坐的先空着
    const seats = Array(n).fill(null); for (const m of on) { let i = -1; for (let k = 0; k < n && i < 0; k++) if (!seats[k] && (solo || side[k] === m.team)) i = k; if (i < 0) i = seats.indexOf(null); seats[i] = m; m.pid = i; if (!solo) m.team = side[i]; }
    const pool = (a) => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }, names = pool(BOT_NAMES.map((_, i) => i)), skins = pool(SKINS.map((s) => s.id));
    this.roster = seats.map((m, i) => ({ name: m ? m.name : '', nick: m ? -1 : names[i], team: side[i], skin: m ? m.skin : skins[i % skins.length], look: m ? m.look : randomLook(this.rand), human: !!m }));
    this.review = new MatchReview(mode, this.report);
    this.world ||= new World(LAYOUT); this.id = (this.id % 250) + 1;
    this.match = new HostMatch({ world: this.world, layout: LAYOUT, mode, seed, rules: mode === 'xmas' || siege ? { level } : undefined, roster: this.roster.map((r) => ({ ...r, bot: !r.human && !siege })) }); if (siege) for (const p of this.match.players) if (!seats[p.id]) this.match.siege.quit(p); this.bots = siege ? { update() {}, seat() {} } : new Bots(this.match, level, seed + 1, { relative: mode === 'xmas' });
    this.acc = 0; this.last = now; this.n = 0; this.overT = 0; this.sig = ''; this.psig = ''; this.xsig = ''; this.gsig = {}; for (const m of this.members) { m.credit = null; Object.assign(m, fresh()); this._begin(m); } this.match.drain(); this.tell(); this.changed(this);
  }
  _begin(m) {
    // 每次入座从当前击倒数算起。断线保留本局已挣的部分，电脑接管期间的战绩留在计分板。
    const M = this.match; m.credit ||= { ticks: 0, kos: 0, active: false }; m.k0 = M.players[m.pid].stats.ko;
    this._observe('connect', m, M.players[m.pid]);
    m.sent = -1; m.osig = ''; if (M.x) this.roster.forEach((r, i) => { r.team = M.players[i].team; });   // 有人已经变成捣蛋鬼了
    m.conn.send(JSON.stringify({ t: 'begin', id: this.id, pid: m.pid, time: r3(M.time), mode: M.mode, level: this.opts.level, roster: this.roster, at: M.players.map((p) => [p.x, p.y, p.z, p.yaw].map(r3)), props: M.props.filter((q) => q.broken || q.hp < q.max).map((q) => [q.id, q.broken ? 0 : q.hp / q.max]) })); m.conn.send(this._slow(true));
  }
  /** 对局进行中加入或重连：回到原来的座位，或顶替人少那队的一名电脑 */
  _join(m) {
    const P = this.match.players, solo = this.match.mode === 'ffa', used = (i) => this.members.some((x) => x !== m && x.pid === i); let i = m.pid;
    if (this.match.siege) { const s = this.match.siege, back = i >= 0; if (!back) i = P.find((p) => p.gone && !used(p.id))?.id ?? -1; if (i < 0) return; m.pid = i; m.team = 0; m.act = this.n; P[i].cmd = { ...emptyCmd(), yaw: P[i].yaw, pitch: 0 }; if (P[i].gone) s.enter(P[i], !back); this._seat(i, m); this._begin(m); return; }
    if (i < 0 && this.match.x) i = this._infected(P.filter((p) => p.bot && !used(p.id)));
    else if (i < 0) { const c = [0, 1].map((t) => this.members.filter((x) => x !== m && x.pid >= 0 && x.pid % 2 === t).length), t = c[0] <= c[1] ? 0 : 1; const free = P.filter((p) => p.bot && !used(p.id)); i = (free.find((p) => solo || p.team === t) || free[0])?.id ?? -1; }
    if (i < 0) return; m.pid = i; if (!solo && !this.match.x) m.team = P[i].team; this.bots.seat(i, false); m.act = this.n; P[i].cmd = { ...emptyCmd(), yaw: P[i].yaw, pitch: 0 }; this._seat(i, m); this._begin(m);
  }
  /** 圣诞特供中途进来：还有两名以上人类就顶替心最多的那名电脑，否则当捣蛋鬼 */
  _infected(free) {
    const x = this.match.x, hum = free.filter((p) => x.isHuman(p) && x.final?.p !== p.id).sort((a, b) => b.xs.hearts - a.xs.hearts), gh = free.filter((p) => p.team === 1);
    return ((x.humans() > 2 && hum[0]) || gh[0] || hum[0] || free[0])?.id ?? -1;
  }
  _leaveSeat(m) { if (!this.live || m.pid < 0) return; if (this.match.siege) this.match.siege.quit(this.match.players[m.pid]); this.bots.seat(m.pid, true); this._seat(m.pid, m, false); }
  _seat(i, m, human = true) { const r = this.roster[i], p = this.match.players[i]; Object.assign(r, { name: m.name, nick: -1, skin: m.skin, look: m.look, human }); p.name = m.name; p.skin = m.skin; p.look = m.look; this._cast({ t: 'seat', p: i, name: m.name, skin: m.skin, look: m.look, human }, m); }
  stop() { this.review = null; if (this.match) this.match.dispose(); this.match = null; this.bots = null; for (const m of this.members) m.pid = -1; }

  // ---------- 操作 ----------
  _input(m, data) {
    if (data.byteLength > 600 || m.pid < 0) return; const list = readInput(data, this.id);
    // 整包检查后再更新已收序号，非法槽位不能传入塔防的武器位掩码。
    if (!list || !list[0].seq || list.at(-1).seq > 0xffffffff || !Number.isFinite(list[0].view) || list.some((c) => c.slot < -1 || c.slot > SLOT_NADE)) return;
    for (const c of list) { if (c.seq <= m.got) continue; m.got = c.seq; m.queue.push(c); }
    while (m.queue.length > KEEP_Q && (m.starve > 0 || m.queue.length > STALE)) { this._skip(m); m.starve = Math.max(0, m.starve - 1); if (m.queue.length <= KEEP_Q) break; }
  }
  /** 丢掉积压里最早的一条，点按类的操作并到下一条，免得丢键 */
  _skip(m) { const a = m.queue.shift(), b = m.queue[0]; for (const k of this.match.x ? ['jump', 'upgrade', 'reload', 'aim', 'collect'] : this.match.siege ? ['jump', 'upgrade', 'reload', 'collect'] : ['jump', 'upgrade', 'reload']) b[k] ||= a[k]; if (b.slot < 0) b.slot = a.slot; m.ack = a.seq; }
  _feed(m) {
    const p = this.match.players[m.pid], q = m.queue.shift();
    this._observe('input', this.n, m, this.match, p, q);
    if (q) {
      m.ack = q.seq; m.idle = 0;
      // 等待复活、倒计时和镜头转动可保留公开房座位，但不能单独作为参战依据。
      if (!p.alive || this.match.state !== 'playing') m.act = this.n;
      else if (q.mx || q.mz || q.fire || q.jump || q.collect || q.aim) this._played(m);
      else if (Math.abs(q.yaw - m.yaw) > 0.02) m.act = this.n;
      m.yaw = q.yaw;
      // 同帧发出的多包会在包头回退几步。允许一个包的抖动，但补偿用的画面时间只能前进。
      // 未来、明显过期或倒退的画面不回溯命中，按键照常处理。
      const t = this.match.time;
      q.lag = 0;
      if (q.view <= t && t - q.view <= 1 && q.view >= m.view - SEND_EVERY * TICK) {
        m.view = Math.max(m.view, q.view); q.lag = Math.min(MAX_LAG, t - m.view);
      }
      if (!p.alive) { q.mx = q.mz = 0; q.fire = q.jump = q.collect = q.upgrade = q.reload = q.aim = false; q.slot = -1; }
      p.cmd = q; return;
    }
    // 没收到新操作：先照旧走一小会儿，太久就停下
    m.starve = Math.min(20, m.starve + 1); m.idle++; const c = p.cmd; c.slot = -1; if (m.idle > 18) { c.mx = c.mz = 0; c.fire = c.jump = c.collect = c.upgrade = c.reload = c.aim = false; }
  }

  // ---------- 主循环：外层大约每 16 毫秒调用一次 ----------
  advance(now) {
    this.now = now; if (!this.live) { if (this.open) this._wait(now); if (!this.live) return; } this.acc += Math.min(0.25, Math.max(0, (now - this.last) / 1000)); this.last = now;
    while (this.acc >= TICK && this.live) {
      this.acc -= TICK; const M = this.match, count = M.state !== 'over'; for (const m of this.members) if (m.conn && m.pid >= 0) this._feed(m);
      this.bots.update(TICK); M.step(TICK); this.n++;
      for (const m of this.members) if (m.conn && m.pid >= 0) {
        const p = M.players[m.pid]; p.cmd.slot = -1;
        if (count) { m.credit.ticks++; m.credit.kos += Math.max(0, p.stats.ko - m.k0); m.k0 = p.stats.ko; }
      }
      this._events(M.drain()); if (M.x) this._own(); if (this.n % SNAP_EVERY === 0) this._snap(); if (this.n % 6 === 0) this._slowTick();
      if (M.state === 'over' && (this.overT += TICK) > AFTER) { this._observe('finish', this.members); this.done(this._scores()); this.stop(); this.members = this.members.filter((m) => m.conn); this.until = now + AGAIN; this.tell(); this.changed(this); }
      if (this.open && this.live && this.n % 60 === 0) this._idle(now);
    }
  }
  /** 这一局每名在场真人的结果：是否获胜、击倒数、在场秒数 */
  _scores() {
    const M = this.match;
    return this.members.filter((m) => m.conn && m.pid >= 0).map((m) => {
      const p = M.players[m.pid], won = M.siege ? M.siege.kept >= SIEGE_WIN : M.mode === 'ffa' ? M.winner === p.id : M.winner === p.team;
      return { conn: m.conn, key: m.key, won, kos: m.credit.kos, secs: m.credit.ticks * TICK, active: m.credit.active };
    });
  }
  _events(list) {
    this._observe('events', this.n, this.members, this.match, list);
    const out = []; let end = false;
    for (const e of list) { if (e.type === 'step') continue; for (const k in e) if (typeof e[k] === 'number' && k !== 'q') e[k] = r3(e[k]); if (e.type === 'end') end = true; out.push(e); }
    if (end) this._slowTick(true); if (!out.length) return;
    for (const m of this.members) {
      if (!m.conn) continue; const l = out.filter((e) => (e.p === m.pid ? !PREDICTED.has(e.type) : !PRIVATE.has(e.type))); if (l.length) m.conn.send(JSON.stringify({ t: 'ev', e: l }));
    }
  }
  _snap() { const c = packSnap(this.match); for (const m of this.members) if (m.conn && m.pid >= 0) m.conn.send(packOwn(c, this.match, this.match.players[m.pid], m.ack, m.queue.length)); }
  /** 圣诞特供：每个人待选的卡和大招，变了就告诉他本人 */
  _own() { const M = this.match; for (const m of this.members) { if (!m.conn || m.pid < 0) continue; const p = M.players[m.pid], X = p.xs, s = JSON.stringify([X.offer, X.pending, X.ultOffer, X.ult, X.ultLv]); if (s === m.osig) continue; m.osig = s; m.conn.send(JSON.stringify(ownX(p, M.pickLeft(p)))); } }
  /** 变化不频繁的内容：战绩、道具、礼包、圣诞特供的心和能力 */
  _slow(all, st = true, pk = true, xs = true, sg = null) {
    const M = this.match, o = { t: 'st' }; if (all || st) o.s = M.players.map((p) => [...STAT.map((k) => Math.round(p.stats[k])), p.streak]);
    if (all || pk) o.k = M.pickups.map((i) => [i.id, i.kind, r3(i.x), r3(i.y), r3(i.z), i.active ? 1 : 0, i.amount || 0]); if (M.grab && (all || pk)) o.g = M.grab.parcels.map((q) => [q.id, r3(q.x), r3(q.y), r3(q.z), q.by]); if (M.x && (all || xs)) o.x = slowX(M, all); if (M.siege && (all || sg)) { o.sg = sg || slowSiege(M); o.now = r3(M.time); } return JSON.stringify(o);
  }
  /** 无尽抵御：只挑出变了的几块；force 为结束时全发一次 */
  _parts(M, force) { const o = slowSiege(M), out = {}; let any = false; for (const k in o) { const s = JSON.stringify(o[k]); if (!force && s === this.gsig[k]) continue; this.gsig[k] = s; out[k] = o[k]; any = true; } return any ? out : null; }
  _slowTick(force) {
    const M = this.match, a = M.pickups.map((i) => i.id * 2 + (i.active ? 1 : 0)).join() + (M.grab ? '|' + M.grab.parcels.map((q) => `${q.id}:${q.by}:${q.by < 0 ? r3(q.x) : ''}`).join() : ''), pk = a !== this.psig; let st = force;
    if (!st && this.n % 30 === 0) { const s = M.players.map((p) => STAT.map((k) => Math.round(p.stats[k])).join()).join('|'); st = s !== this.sig; this.sig = s; } const q = M.x ? slowSig(M) : '', xs = q !== this.xsig, sg = M.siege ? this._parts(M, force) : null; if (!pk && !st && !xs && !sg) return; this.psig = a; this.xsig = q; const s = this._slow(false, st, pk, xs, sg); for (const m of this.members) if (m.conn) m.conn.send(s);
  }
}
const fresh = () => ({ orders: 20, orderAt: 0, queue: [], got: 0, ack: 0, view: 0, starve: 0, idle: 0, emoteAt: 0, act: 0, yaw: 0 });
