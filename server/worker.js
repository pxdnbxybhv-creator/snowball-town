// Cloudflare 版本：每个房间是一个 Durable Object。等人时可以休眠（不计时长），开局后靠定时器持续运行。
import { DurableObject } from 'cloudflare:workers';
import { Room } from './room.js';
import { validCode } from '../js/net/proto.js';

/** 允许哪些网页连接：正式站点与本机调试；其他网站不能借用这个服务器 */
const okOrigin = (o, env) => !o || (env.ORIGINS || '').split(',').includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);

export default {
  async fetch(req, env) {
    const u = new URL(req.url), code = /^\/room\/([0-9A-Z]+)$/.exec(u.pathname)?.[1] || ''; if (!code) return new Response('Snowball Town game server', { status: u.pathname === '/' ? 200 : 404 });
    if (req.headers.get('upgrade') !== 'websocket' || !validCode(code)) return new Response('Bad request', { status: 400 }); if (!okOrigin(req.headers.get('origin'), env)) return new Response('Forbidden', { status: 403 });
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
  },
};

export class RoomObject extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.timer = 0; this.conns = new Map(); ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));   // 心跳不唤醒休眠中的房间
    ctx.blockConcurrencyWhile(async () => {
      const s = await ctx.storage.get('room'); this.room = new Room({ code: s?.code || '', changed: (r) => this.save(r) }); if (!s) return; Object.assign(this.room, { opts: s.opts, made: s.made });
      const back = ctx.getWebSockets().map((ws) => ({ ws, a: ws.deserializeAttachment() })).filter((x) => x.a).sort((x, y) => x.a.nth - y.a.nth);   // 休眠后醒来：从连接上的附件恢复名单，顺序决定谁是房主
      for (const { ws, a } of back) this.room.restore(this.wrap(ws), a);
      if (!this.room.members.length) this.room.made = false;
    });
  }
  wrap(ws) { let c = this.conns.get(ws); if (!c) this.conns.set(ws, c = { member: null, send: (d) => { try { ws.send(d); } catch { /* 正在断开 */ } }, close: (k, why) => { try { ws.close(k, why); } catch { /* 已经断开 */ } } }); return c; }
  save(r) {
    for (const [ws, c] of this.conns) if (c.member) { const m = c.member; try { ws.serializeAttachment({ key: m.key, name: m.name, skin: m.skin, look: m.look, team: m.team, nth: r.members.indexOf(m) }); } catch { /* 正在断开 */ } }
    const s = JSON.stringify([r.code, r.opts, r.made]); if (s !== this.saved) { this.saved = s; if (r.made) this.ctx.storage.put('room', { code: r.code, opts: r.opts, made: true }); else this.ctx.storage.deleteAll(); } this.pump();
  }
  /** 有对局时才开定时器；没有就停掉，让房间可以休眠 */
  pump() {
    if (this.room.live && !this.timer) this.timer = setInterval(() => { try { this.room.advance(Date.now()); } catch (e) { console.error('对局出错', e); this.room.stop(); this.room.tell(); } if (!this.room.live) this.pump(); }, 15);
    else if (!this.room.live && this.timer) { clearInterval(this.timer); this.timer = 0; }
  }
  async fetch(req) { const code = new URL(req.url).pathname.split('/').pop(); if (!this.room.code) this.room.code = code; const [a, b] = Object.values(new WebSocketPair()); this.ctx.acceptWebSocket(b); return new Response(null, { status: 101, webSocket: a }); }
  webSocketMessage(ws, d) { this.room.message(this.wrap(ws), d, Date.now()); this.pump(); }
  webSocketClose(ws, code) { this.bye(ws); try { ws.close(code === 1005 || code === 1006 ? 1000 : code); } catch { /* 已经断开 */ } }
  webSocketError(ws) { this.bye(ws); }
  bye(ws) { const c = this.conns.get(ws); if (!c) return; this.conns.delete(ws); this.room.gone(c, Date.now()); this.pump(); }
}
