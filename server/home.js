// 家园与好友的全部规则：账号、金币、签到、购买、摆放、宠物、礼物、好友、做客。不碰网络和磁盘细节：
// 接口层（node.mjs）把请求交给 call()，把 /home 的 WebSocket 交给 message()/gone()，每隔一小会儿调用 tick()。
// 页面只说“我想做什么”，数字一律由这里算。每个操作同步改完内存再写盘，所以同时点两次也不会多花或多拿。
import crypto from 'node:crypto';
import { ITEM, STARTER, CAPS, HOME_V, ROOM } from '../js/data/furniture.js';
import { PET, FOOD, CARE, fullness } from '../js/data/pets.js';
import { dayOf, CHECK, PAY, GAMES, GAME_CAP, GAME_GAP, coinsFor, GIFT, SOCIAL, WORDS, EMOTES } from '../js/data/home.js';
import { arcadeScore } from '../js/data/arcade.js';
import { checkLayout, ENTRY } from '../js/home/place.js';
import { MODES } from '../js/config.js';
import { face } from './room.js';
import { safeName } from './names.js';

const MAX_USERS = 20000, BLANK = 30 * 24 * 3600e3, hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
const int = (v, a, b) => Math.max(a, Math.min(b, Math.floor(Number.isFinite(v) ? v : a)));
const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);

/** 漏桶限速：每个键每 per 毫秒回一次，最多攒 burst 次 */
export class Limit {
  constructor() { this.m = new Map(); }
  take(key, burst, per, now) { let b = this.m.get(key); if (!b) this.m.set(key, b = { n: burst, t: now, full: burst * per }); b.n = Math.min(burst, b.n + Math.max(0, now - b.t) / per); b.t = now; if (b.n < 1) return false; b.n--; return true; }
  sweep(now) { for (const [k, b] of this.m) if (now - b.t > b.full) this.m.delete(k); }
}

export class Home {
  /** @param {{store:any, now?:()=>number}} o */
  constructor({ store, now = Date.now }) {
    this.store = store; this.now = now; this.recs = store.recs; this.keys = new Map(); this.limit = new Limit(); this.conns = new Map(); this.houses = new Map(); this.grants = new Map(); this.rounds = new Map(); this.nid = 0; this.swept = 0;
    const t = now(), dead = []; for (const r of this.recs.values()) if (r.blank && t - r.seen > BLANK) dead.push(r.u); else this.keys.set(r.h, r); if (dead.length) store.drop(dead);   // 三十天没回来、什么都没做过的空账号不留
  }
  /** 凭证 → 账号；没有就返回 null */
  who(token) { return typeof token === 'string' && token.length === 43 ? this.keys.get(hash(token)) || null : null; }

  // ---------- 账号 ----------
  _uid() { for (;;) { const u = String(crypto.randomInt(1000000, 10000000)); if (!this.recs.has(u)) return u; } }
  _create(d) {
    const token = crypto.randomBytes(32).toString('base64url'), u = this._uid(), t = this.now();
    const r = { u, h: hash(token), n: '', sk: 0, lk: {}, born: t, seen: t, blank: true, c: STARTER.coins, ci: { d: 0, s: 0, n: 0 }, own: { ...STARTER.own }, lay: STARTER.lay.map((o) => ({ ...o })), pa: STARTER.paper, pl: STARTER.plank, rev: 1, pets: [], day: { d: 0 }, fr: [], inq: [], outq: [], no: {}, mail: [], mid: 0 };
    this._face(r, d); if (!r.n) r.n = (d?.lang === 'en' ? 'Snowkid ' : '雪人') + u.slice(-4); this.recs.set(u, r); this.keys.set(r.h, r); return { r, token };
  }
  _face(r, d) { const f = face({ name: d?.name, skin: d?.skin, look: d?.look }), n = safeName(f.name); if (n) r.n = n; r.sk = f.skin; r.lk = f.look; }
  /** 今天的计数，过了零点自动清空 */
  _day(r) { const d = dayOf(this.now()); if (r.day.d !== d) r.day = { d }; return r.day; }

  // ---------- 给页面看的数据 ----------
  card(r, extra) { return { uid: r.u, name: r.n, skin: r.sk, look: r.lk, ...extra }; }
  _cards(l) { return l.map((u) => this.recs.get(u)).filter(Boolean); }
  pets(r) { const t = this.now(); return r.pets.map((p) => ({ id: p.id, k: p.k, n: p.n, f: Math.round(fullness(p, t)), lv: p.lv, out: !!p.out })); }
  me(r) {
    const d = this._day(r), today = d.d, done = r.ci.d === today, run = done || r.ci.d === today - 1 ? r.ci.s : 0;
    return {
      uid: r.u, name: r.n, coins: r.c, check: { done, run, total: r.ci.n, next: CHECK[(done ? run - 1 : run) % CHECK.length] }, own: r.own, lay: r.lay, paper: r.pa, plank: r.pl, rev: r.rev, pets: this.pets(r),
      day: { solo: d.solo || 0, online: d.online || 0, game: d.game || 0, sent: d.sent || [], items: d.items || 0, pat: d.pat || {}, meal: d.meal || {} },
      friends: this._cards(r.fr).map((f) => this.card(f, { on: this.conns.has(f.u) })), asks: this._cards(r.inq).map((f) => this.card(f)), sent: this._cards(r.outq).map((f) => this.card(f)),
      mail: r.mail.map((m) => ({ id: m.id, uid: m.u, name: m.n, k: m.k, v: m.v, w: m.w, t: m.t })),
    };
  }
  /** 正在摆着的数量 */
  _used(r) { const n = {}; for (const o of r.lay) n[o.i] = (n[o.i] || 0) + 1; return n; }

  // ---------- 接口 ----------
  /**
   * 一次请求。返回 { status, body, token? }；token 只在新建账号时有，由接口层写进 cookie。
   * @param {string} verb @param {any} d @param {any} r 当前账号或 null @param {string} ip
   */
  async call(verb, d, r, ip = '') {
    const t = this.now(), no = (why, status = 200) => ({ status, body: { ok: false, why } }); if (t - this.swept > 60e3) { this.swept = t; this.limit.sweep(t); }
    if (!this.limit.take('ip' + ip, 120, 60, t)) return no('slow', 429); if (r && !this.limit.take('u' + r.u, 30, 250, t)) return no('slow', 429); if (!d || typeof d !== 'object' || Array.isArray(d)) d = {};
    if (!this.store.ok) return no('save', 503);
    if (verb === 'start') {
      if (r) { this._face(r, d); r.seen = t; return this._save([r], { me: this.me(r) }); }
      if (this.recs.size >= MAX_USERS) return no('full', 503); if (!this.limit.take('new' + ip, 20, 180e3, t)) return no('slow', 429);
      const n = this._create(d); return this._save([n.r], { me: this.me(n.r), fresh: true }, n.token);
    }
    if (!r) return no('who', 401); const f = has(VERBS, verb) ? VERBS[verb] : null; if (!f) return no('verb', 404);
    const out = f.call(this, r, d, t); if (typeof out === 'string') return no(out); const { recs = [r], ...body } = out; if (!recs.length) return { status: 200, body: { ok: true, ...body } };
    delete r.blank; r.seen = t; return this._save([...new Set(recs)], body, '', body.quiet ? null : r);
  }
  async _save(recs, body, token = '', r = null) { const line = r ? { me: this.me(r), ...body } : body; if (!(await this.store.commit(recs))) return { status: 503, body: { ok: false, why: 'save' } }; return { status: 200, body: { ok: true, ...line }, token }; }

  /** 联机对局结束：list 为 [{ uid, won, kos, secs, active }]。两名以上不同账号才算联机奖励，否则算单机那一份 */
  matchDone(list) {
    // 先确认有效参与，再按不同账号数分档。同一账号多开只结算一次。
    const eligible = new Map();
    for (const x of list) {
      if (!this.recs.has(x.uid) || x.active !== true || !Number.isFinite(x.secs) || x.secs < PAY.online.need) continue;
      if (!eligible.has(x.uid)) eligible.set(x.uid, x);
    }
    const kind = eligible.size > 1 ? 'online' : 'solo', recs = [], say = [];
    for (const [uid, x] of eligible) {
      const r = this.recs.get(uid), n = this._pay(r, kind, { won: x.won === true, kos: int(x.kos, 0, PAY[kind].kos) });
      delete r.blank; recs.push(r); say.push([r, n]);
    }
    if (recs.length) this.store.commit(recs).then((ok) => { if (ok) for (const [r, n] of say) this._tell(r.u, { k: 'pay', n, cap: !n }); });
  }
  _pay(r, kind, x) { const p = PAY[kind], d = this._day(r), n = Math.min(p.cap - (d[kind] || 0), p.play + (x.won ? p.win : 0) + Math.min(p.kos, x.kos) * p.ko); const got = Math.max(0, n); d[kind] = (d[kind] || 0) + got; r.c += got; return got; }

  /** 同一个账号只能有一局待领。凭据只放在内存里，发奖时间和金币一起存档。 */
  _takeRound(r, ticket, kind, id, t) {
    const round = this.rounds.get(r.u);
    if (!round || ticket !== round.ticket || kind !== round.kind || id !== round.id) return null;
    this.rounds.delete(r.u);  // 同步消费，先于计分和异步写盘
    return t >= round.start && t < round.expires ? round : null;
  }
  _atGame(r, g) {
    return r.lay.some((o) => ITEM[o.i].game === g) && [...(this.conns.get(r.u) || [])].some((c) => c.house?.uid === r.u);
  }

  // ---------- 在线连接 ----------
  /** 一条 /home 连接接进来；同一账号最多三个页面 */
  join(conn, r) {
    let s = this.conns.get(r.u); const first = !s; if (!s) this.conns.set(r.u, s = new Set()); if (s.size >= 3) { const old = [...s][0]; this.gone(old); old.close(4001, 'moved'); s = this.conns.get(r.u) || s; this.conns.set(r.u, s); }
    if (this.now() - r.seen > 24 * 3600e3) { r.seen = this.now(); this.store.commit([r]); }
    conn.uid = r.u; conn.id = ++this.nid; conn.act = 0; s.add(conn); if (first) this._presence(r, true); conn.send(JSON.stringify({ t: 'me', me: this.me(r), now: this.now(), v: HOME_V }));
  }
  gone(conn) { const s = this.conns.get(conn.uid); if (!s?.has(conn)) return; this._out(conn); s.delete(conn); if (!s.size) { this.conns.delete(conn.uid); const r = this.recs.get(conn.uid); if (r) this._presence(r, false); } }
  _presence(r, on) { for (const u of r.fr) this._send(u, { t: 'on', uid: r.u, on }); }
  _send(uid, d) { const s = this.conns.get(uid); if (!s) return false; const m = JSON.stringify(d); for (const c of s) c.send(m); return true; }
  /** 把最新数据连同一条消息推给某个账号的所有页面 */
  _tell(uid, note) { const r = this.recs.get(uid); if (r && this.conns.has(uid)) this._send(uid, { t: 'me', me: this.me(r), note }); }

  message(conn, data) {
    if (typeof data !== 'string' || data.length > 600) return; if (data === 'ping') { conn.send('pong'); return; } const t = this.now(), r = this.recs.get(conn.uid); if (!r || !this.limit.take('c' + conn.id, 60, 50, t)) return;
    let d; try { d = JSON.parse(data); } catch { return; } if (!d || typeof d !== 'object') return; const say = (o) => conn.send(JSON.stringify(o));
    if (d.t === 'in') this._in(conn, r, d.uid === undefined ? r.u : String(d.uid));
    else if (d.t === 'out') this._out(conn);
    else if (d.t === 'mv') { if (!conn.house || ![d.x, d.z, d.yaw].every(Number.isFinite)) return; const X = ROOM.w / 2, Z = ROOM.d / 2, b = conn.body; b.x = Math.max(-X, Math.min(X, d.x)); b.z = Math.max(-Z, Math.min(Z, d.z)); b.yaw = d.yaw % 7; b.s = int(d.s, -1, CAPS.placed); conn.moved = true; conn.act = t; }
    else if (d.t === 'emo') { if (conn.house && EMOTES.includes(d.e)) this._cast(conn.house, { t: 'emo', id: conn.id, e: d.e }, conn); }
    else if (d.t === 'invite') { const f = this._pal(r, d.uid); if (!f) return; if (!this._send(f.u, { t: 'invite', from: this.card(r) })) { say({ t: 'say', k: 'off', name: f.n }); return; } this._grant(r.u, f.u, SOCIAL.invite); say({ t: 'say', k: 'asked', name: f.n }); }
    else if (d.t === 'knock') { const f = this._pal(r, d.uid); if (!f) return; if (this._may(f.u, r.u)) { this._in(conn, r, f.u); return; } if (!this.limit.take(`k${r.u}>${f.u}`, 3, 20e3, t)) { say({ t: 'say', k: 'slow' }); return; } if (!this._send(f.u, { t: 'knock', from: this.card(r) })) { say({ t: 'say', k: 'off', name: f.n }); return; } this.knocks ||= new Map(); this.knocks.set(r.u + '>' + f.u, t + SOCIAL.invite); say({ t: 'say', k: 'knocked', name: f.n }); }
    else if (d.t === 'admit') { const f = this._pal(r, d.uid), k = f && f.u + '>' + r.u; if (!f || !(this.knocks?.get(k) > t)) return; this.knocks.delete(k); if (d.yes) this._grant(r.u, f.u, SOCIAL.grant); this._send(f.u, { t: d.yes ? 'welcome' : 'say', k: 'nope', name: r.n, from: this.card(r) }); }
    else if (d.t === 'kick') { this.grants.delete(r.u + '>' + d.uid); const h = this.houses.get(r.u); if (h) for (const c of [...h.folk]) if (c.uid === String(d.uid) && c.uid !== r.u) { this._out(c); c.send('{"t":"end","why":"kick"}'); } }
  }
  _pal(r, uid) { uid = String(uid); return r.fr.includes(uid) ? this.recs.get(uid) || null : null; }
  _grant(host, guest, ms) { this.grants.set(host + '>' + guest, this.now() + ms); }
  /** 客人现在能不能进门：必须还是好友，而且主人邀请过或同意过 */
  _may(host, guest) { return (this.grants.get(host + '>' + guest) || 0) > this.now(); }
  _in(conn, r, host) {
    const h = this.recs.get(host), end = (why) => conn.send(JSON.stringify({ t: 'end', why })); if (!h) { end('gone'); return; } const mine = host === r.u;
    if (!mine && (!r.fr.includes(host) || !this._may(host, r.u))) { end('shut'); return; }
    this._out(conn); for (const c of this.conns.get(r.u) || []) if (c !== conn && c.house) { this._out(c); c.send('{"t":"end","why":"moved"}'); }
    let H = this.houses.get(host); if (!H) this.houses.set(host, H = { uid: host, folk: new Set() }); if (!mine) { if ([...H.folk].filter((c) => c.uid !== host).length >= SOCIAL.guests) { end('full'); return; } this._grant(host, r.u, Math.max(SOCIAL.grant, this.grants.get(host + '>' + r.u) - this.now())); }
    conn.house = H; conn.act = this.now(); conn.body = { x: ENTRY.x, z: ENTRY.z, yaw: ENTRY.yaw, s: -1 }; H.folk.add(conn); this._cast(H, { t: 'come', p: this._body(conn) }, conn);
    conn.send(JSON.stringify({ t: 'room', host: this.card(h), mine, you: conn.id, lay: h.lay, paper: h.pa, plank: h.pl, pets: this.pets(h), folk: [...H.folk].map((c) => this._body(c)) }));
  }
  _body(c) { const r = this.recs.get(c.uid); return { id: c.id, ...this.card(r), ...c.body, host: c.house.uid === c.uid }; }
  _out(conn) { const H = conn.house; if (!H) return; conn.house = null; H.folk.delete(conn); this._cast(H, { t: 'left', id: conn.id }); if (!H.folk.size) this.houses.delete(H.uid); }
  _cast(H, d, but = null) { const m = JSON.stringify(d); for (const c of H.folk) if (c !== but) c.send(m); }
  _room(uid, d) { const H = this.houses.get(uid); if (H) this._cast(H, d); }
  /** 大约每 120 毫秒一次：把动过的人的位置发给同屋的人 */
  tick() {
    for (const H of this.houses.values()) { if (H.folk.size < 2) continue; const l = []; for (const c of H.folk) if (c.moved) { c.moved = false; const b = c.body; l.push([c.id, +b.x.toFixed(2), +b.z.toFixed(2), +b.yaw.toFixed(2), b.s]); } if (l.length) this._cast(H, { t: 'mv', l }); }
    const t = this.now(); if (t - (this.old || 0) > 60e3) { this.old = t; for (const m of [this.grants, this.knocks || this.grants]) for (const [k, v] of m) if (v < t) m.delete(k); for (const [uid, round] of this.rounds) if (t >= round.expires) this.rounds.delete(uid); }
  }
  /** 最近三分钟在屋里走动过的人数：自动更新时别打断他们 */
  busy() { const t = this.now(); let n = 0; for (const H of this.houses.values()) for (const c of H.folk) if (t - c.act < 180e3) n++; return n; }

  // ---------- 好友 ----------
  _befriend(a, b) { for (const [x, y] of [[a, b], [b, a]]) { x.inq = x.inq.filter((u) => u !== y.u); x.outq = x.outq.filter((u) => u !== y.u); if (!x.fr.includes(y.u)) x.fr.push(y.u); delete x.no[y.u]; } }

}

/** 每个操作：返回字符串表示不行的原因；返回对象表示成功，recs 为改动过的账号（省略时只有自己） */
const VERBS = {
  me(r) { return { recs: [], me: this.me(r) }; },
  face(r, d) { const was = JSON.stringify([r.n, r.sk, r.lk]); this._face(r, d); return was === JSON.stringify([r.n, r.sk, r.lk]) ? { recs: [], name: r.n } : { name: r.n }; },
  checkin(r) {
    const d = this._day(r).d; if (r.ci.d >= d) return 'done'; const s = r.ci.d === d - 1 ? r.ci.s + 1 : 1, got = CHECK[(s - 1) % CHECK.length]; r.ci = { d, s, n: r.ci.n + 1 }; r.c += got; return { got };
  },
  buy(r, d) {
    const t = has(ITEM, d.id) ? ITEM[d.id] : null, n = int(d.n ?? 1, 1, 10); if (!t) return 'item'; const one = t.kind === 'paper' || t.kind === 'plank', mine = r.own[t.id] || 0;
    if (one ? mine || n > 1 : mine + n > CAPS.same || Object.values(r.own).reduce((a, b) => a + b, 0) + n > CAPS.own) return 'many'; if (r.c < t.price * n) return 'poor'; r.c -= t.price * n; r.own[t.id] = mine + n; return { got: t.id };
  },
  save(r, d) {
    if (d.rev !== r.rev) return 'rev'; const c = checkLayout(d.lay, r.own); if (c.bad) return c.bad; for (const [k, kind] of [['paper', 'paper'], ['plank', 'plank']]) if (!has(r.own, d[k]) || ITEM[d[k]].kind !== kind) return 'own';
    r.lay = c.list; r.pa = d.paper; r.pl = d.plank; r.rev++; this._room(r.u, { t: 'lay', lay: r.lay, paper: r.pa, plank: r.pl }); return {};
  },
  // —— 宠物
  petbuy(r, d) { const k = has(PET, d.k) ? PET[d.k] : null; if (!k) return 'item'; if (r.pets.length >= CAPS.pets) return 'many'; if (r.c < k.price) return 'poor'; r.c -= k.price; r.mid++; r.pets.push({ id: 'p' + r.mid, k: k.id, n: petName(d.name), f: 80, t: this.now(), lv: 0, out: r.pets.filter((p) => p.out).length < 3 }); this._room(r.u, { t: 'pets', pets: this.pets(r) }); return {}; },
  petset(r, d) { const p = r.pets.find((x) => x.id === d.id); if (!p) return 'item'; if (typeof d.name === 'string') { const n = petName(d.name); if (d.name.trim() && !n) return 'name'; p.n = n; } if (typeof d.out === 'boolean') { if (d.out && !p.out && r.pets.filter((x) => x.out).length >= 3) return 'three'; p.out = d.out; } this._room(r.u, { t: 'pets', pets: this.pets(r) }); return {}; },
  feed(r, d, t) {
    const p = r.pets.find((x) => x.id === d.id), f = has(FOOD, d.food) ? FOOD[d.food] : null; if (!p || !f) return 'item'; const now = fullness(p, t); if (now > 92) return 'full'; if (r.c < f.price) return 'poor'; r.c -= f.price; p.f = Math.min(100, now + f.full); p.t = t;
    const y = this._day(r), m = (y.meal ||= {}); if ((m[p.id] || 0) < CARE.meals) { m[p.id] = (m[p.id] || 0) + 1; p.lv += f.love; } this._room(r.u, { t: 'pets', pets: this.pets(r), ate: p.id }); return {};
  },
  pat(r, d) { const p = r.pets.find((x) => x.id === d.id); if (!p) return 'item'; const m = (this._day(r).pat ||= {}); if ((m[p.id] || 0) >= CARE.pats) return { recs: [] }; m[p.id] = (m[p.id] || 0) + 1; p.lv += CARE.patLove; return { up: true }; },
  // —— 金币
  begin(r, d, t) {
    const game = Object.hasOwn(d, 'g');
    if (game === Object.hasOwn(d, 'mode')) return 'item';  // 两种开局只能选一种
    if (game ? !has(GAMES, d.g) : !has(MODES, d.mode)) return 'item';
    if (game && !this._atGame(r, d.g)) return 'own';
    const ticket = crypto.randomBytes(16).toString('hex'), seed = game ? crypto.randomInt(2 ** 32) : undefined;
    this.rounds.set(r.u, { ticket, seed, kind: game ? 'game' : 'solo', id: game ? d.g : d.mode,
      start: t, expires: t + (game ? 30 * 60e3 : 6 * 3600e3) });
    return { recs: [], ticket, seed };
  },
  solo(r, d, t) {
    if (!has(MODES, d.mode)) return 'item';
    const round = this._takeRound(r, d.ticket, 'solo', d.mode, t);
    if (!round) return 'round';
    if (t - round.start < PAY.solo.need * 1000) return 'short';
    if (t - (r.lastSolo ?? -Infinity) < PAY.solo.gap) return 'soon';
    // 本地模拟无法证明胜负或击倒数，只有服务器实际模拟的房间才给战绩加成。
    const got = this._pay(r, 'solo', { won: false, kos: 0 });
    if (got) r.lastSolo = t;
    return { got, cap: !got };
  },
  game(r, d, t) {
    if (!has(GAMES, d.g)) return 'item';
    const round = this._takeRound(r, d.ticket, 'game', d.g, t);
    if (!round) return 'round';
    if (!this._atGame(r, d.g)) return 'own';
    if (t - (r.lastGame ?? -Infinity) < GAME_GAP) return 'soon';
    const score = arcadeScore(d.g, round.seed, d.actions, t - round.start);
    if (!Number.isSafeInteger(score) || score < 0) return 'round';
    const amount = coinsFor(d.g, score);
    if (!amount) return { recs: [], got: 0, cap: false };
    const y = this._day(r), got = Math.max(0, Math.min(amount, GAME_CAP - (y.game || 0)));
    if (got) { y.game = (y.game || 0) + got; r.c += got; r.lastGame = t; }
    return { got, cap: !got };
  },
  // —— 好友
  find(r, d, t) {
    if (!this.limit.take('f' + r.u, 20, 3000, t)) return 'slow'; const q = String(d.q ?? '').normalize('NFKC').trim().slice(0, 24).toLowerCase(); if (!q) return { recs: [], list: [], quiet: true };
    const l = [], out = (x) => this.card(x, { rel: r.fr.includes(x.u) ? 'friend' : r.outq.includes(x.u) ? 'sent' : r.inq.includes(x.u) ? 'asks' : '' }), id = /^(uid)?[\s:：#]*(\d{7})$/.exec(q)?.[2]; if (id) { const x = this.recs.get(id); if (x && x !== r) l.push(x); }
    const part = []; for (const x of this.recs.values()) { if (x === r || x.u === id) continue; const n = x.n.toLowerCase(); if (n === q) l.push(x); else if (part.length < 12 && n.includes(q)) part.push(x); if (l.length >= 12) break; } return { recs: [], quiet: true, list: [...l, ...part].slice(0, 12).map(out) };
  },
  ask(r, d, t) {
    const x = this.recs.get(String(d.uid)), y = this._day(r); if (!x || x === r) return 'gone'; if (r.fr.includes(x.u)) return 'friend'; if (r.outq.includes(x.u)) return 'sent'; if (r.fr.length >= SOCIAL.friends) return 'many';
    if (r.inq.includes(x.u)) { if (x.fr.length >= SOCIAL.friends) return 'theirs'; this._befriend(r, x); this._later(x.u, { k: 'friend', name: r.n }); return { recs: [r, x], now: 'friend' }; }   // 对方已经申请过你：直接成为好友
    if ((r.no[x.u] || 0) > t) return 'cool'; if ((y.asks || 0) >= SOCIAL.day) return 'day'; if (r.outq.length >= SOCIAL.asks) return 'many'; if (x.inq.length >= SOCIAL.asks || x.fr.length >= SOCIAL.friends) return 'theirs';
    for (const [k, v] of Object.entries(r.no)) if (v < t) delete r.no[k]; y.asks = (y.asks || 0) + 1; r.outq.push(x.u); x.inq.push(r.u); this._later(x.u, { k: 'ask', name: r.n }); return { recs: [r, x], now: 'sent' };
  },
  answer(r, d, t) {
    const x = this.recs.get(String(d.uid)); if (!r.inq.includes(String(d.uid))) return 'gone'; if (!x) { r.inq = r.inq.filter((u) => u !== String(d.uid)); return {}; }
    if (d.yes === true) { if (r.fr.length >= SOCIAL.friends) return 'many'; if (x.fr.length >= SOCIAL.friends) return 'theirs'; this._befriend(r, x); this._later(x.u, { k: 'friend', name: r.n }); } else { r.inq = r.inq.filter((u) => u !== x.u); x.outq = x.outq.filter((u) => u !== r.u); x.no[r.u] = t + SOCIAL.cool; this._later(x.u, null); } return { recs: [r, x] };
  },
  cancel(r, d) { const x = this.recs.get(String(d.uid)); r.outq = r.outq.filter((u) => u !== String(d.uid)); if (!x) return {}; x.inq = x.inq.filter((u) => u !== r.u); this._later(x.u, null); return { recs: [r, x] }; },
  unfriend(r, d) {
    const u = String(d.uid), x = this.recs.get(u); if (!r.fr.includes(u)) return 'gone'; r.fr = r.fr.filter((v) => v !== u); if (!x) return {}; x.fr = x.fr.filter((v) => v !== r.u); this._later(u, null);
    for (const [h, g] of [[r.u, u], [u, r.u]]) { this.grants.delete(h + '>' + g); const H = this.houses.get(h); if (H) for (const c of [...H.folk]) if (c.uid === g) { this._out(c); c.send('{"t":"end","why":"kick"}'); } } return { recs: [r, x] };
  },
  gift(r, d) {
    const x = this._pal(r, d.uid), y = this._day(r), w = int(d.w ?? 0, 0, WORDS.length - 1); if (!x) return 'gone'; if (x.mail.length >= GIFT.mail) return 'box';
    if (d.k === 'coin') { const s = (y.sent ||= []); if (s.includes(x.u)) return 'today'; if (s.length >= GIFT.send) return 'day'; s.push(x.u); }
    else if (d.k === 'item') { if (!has(ITEM, d.id) || ITEM[d.id].kind === 'paper' || ITEM[d.id].kind === 'plank') return 'item'; if ((y.items || 0) >= GIFT.items) return 'day'; if ((r.own[d.id] || 0) - (this._used(r)[d.id] || 0) < 1) return 'own'; y.items = (y.items || 0) + 1; if (--r.own[d.id] <= 0) delete r.own[d.id]; } else return 'item';
    x.mail.push({ id: ++x.mid, u: r.u, n: r.n, k: d.k, v: d.k === 'coin' ? GIFT.coin : d.id, w, t: this.now() }); this._later(x.u, { k: 'gift', name: r.n }); return { recs: [r, x] };
  },
  open(r, d) {
    const i = r.mail.findIndex((m) => m.id === d.id), m = r.mail[i]; if (!m) return 'gone';
    if (m.k === 'coin') { const y = this._day(r); if ((y.got || 0) >= GIFT.got) return 'got'; y.got = (y.got || 0) + 1; r.c += m.v; } else { if (!has(ITEM, m.v)) { r.mail.splice(i, 1); return {}; } if ((r.own[m.v] || 0) >= CAPS.same || Object.values(r.own).reduce((a, b) => a + b, 0) >= CAPS.own) return 'many'; r.own[m.v] = (r.own[m.v] || 0) + 1; }
    r.mail.splice(i, 1); return { got: m.v };
  },
};
const petName = (n) => safeName([...String(n ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g, '').trim()].slice(0, 8).join(''));
/** 等这次操作写进磁盘后再通知对方 */
Home.prototype._later = function (uid, note) { Promise.resolve().then(() => this.store.commit([])).then((ok) => { if (ok) this._tell(uid, note); }); };
