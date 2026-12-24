// 大厅频道：统计在线人数，把正在公开匹配的房间告诉大厅里的人，并替“快速匹配”挑房间。只用于普通服务器（node.mjs）。
// 连接对象与 Room 相同：{ send, close }；外层把消息交给 message()，断开时调用 gone()，每隔一小会儿调用 tick()。
import { SIM_V, MAX_HUMANS, NET_MODES } from '../js/net/proto.js';

export class Hub {
  /** @param {{rooms:Map<string, any>, make:(mode:string)=>any}} o rooms：所有房间；make：新开一个公开房间，服务器满了返回 null */
  constructor({ rooms, make }) { this.rooms = rooms; this.make = make; this.conns = new Set(); this.last = ''; }

  message(conn, data, now) {
    if (typeof data !== 'string' || data.length > 300) return; if (data === 'ping') { conn.send('pong'); return; }
    let d; try { d = JSON.parse(data); } catch { return; } if (!d || typeof d !== 'object') return;
    if (d.t === 'hi' && !conn.key) {
      if (typeof d.key !== 'string' || d.key.length < 8 || d.key.length > 64) { conn.close(4000, 'bad'); return; }
      conn.key = d.key; conn.old = d.v !== SIM_V; this.conns.add(conn); if (conn.old) conn.send('{"t":"old"}'); this.tick(now); conn.send(this.last);
    } else if (d.t === 'quick' && conn.key) {
      if (conn.old) { conn.send('{"t":"old"}'); return; } const was = conn.pick, same = was && now < was.until && was.r.made && was.r.match?.state !== 'over' && was.r.online.length < MAX_HUMANS ? was.r : null;   // 连着点几次还是同一间，不重复占座
      const r = same || this.quick(NET_MODES.includes(d.mode) ? d.mode : 'team', now); if (r && !same) conn.pick = { r, until: now + 6000 }; conn.send(JSON.stringify(r ? { t: 'go', code: r.code } : { t: 'busy' })); this.tick(now);
    }
  }
  gone(conn, now) { if (this.conns.delete(conn)) this.tick(now); }

  /** 还能进人的公开房间；正在等人的排前面，其次人多的 */
  list(now) { return [...this.rooms.values()].filter((r) => r.open && r.made && r.match?.state !== 'over' && r.online.length + r.due(now) < MAX_HUMANS).sort((a, b) => a.live - b.live || b.online.length - a.online.length); }
  /** 先凑人，再看模式：有人在等就进去，哪怕模式不同；都没有才新开一间 */
  quick(mode, now) { const l = this.list(now), r = l.find((x) => !x.live && x.opts.mode === mode) || l.find((x) => !x.live) || l.find((x) => x.opts.mode === mode) || l[0] || this.make(mode); r?.expect(now); return r || null; }
  /** 同一个人的大厅连接和房间连接只算一个 */
  count() { const s = new Set(); for (const c of this.conns) s.add(c.key); for (const r of this.rooms.values()) for (const m of r.online) s.add(m.key); return s.size; }
  tick(now) {
    const s = JSON.stringify({ t: 'hub', n: this.count(), rooms: this.list(now).filter((r) => r.online.length).slice(0, 3).map((r) => ({ code: r.code, who: r.host.name, n: r.online.length, mode: r.opts.mode, live: r.live })) });
    if (s === this.last) return; this.last = s; for (const c of this.conns) c.send(s);
  }
}
