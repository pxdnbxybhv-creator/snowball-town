// 大厅频道与公开匹配的测试。node --test tools/hub.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Lab } from './netlab.mjs';
import { Hub } from '../server/hub.js';
import { Room } from '../server/room.js';
import { safeName } from '../server/names.js';
import { SIM_V } from '../js/net/proto.js';

const world = (max = 40) => {
  const w = { t: 1000, rooms: new Map(), n: 0 }; w.hub = new Hub({ rooms: w.rooms, make: (mode) => { if (w.rooms.size >= max) return null; const r = new Room({ code: 'R' + ++w.n, open: mode }); w.rooms.set(r.code, r); return r; } });
  const conn = (to) => { const c = { log: [], bin: 0, send: (d) => { if (typeof d === 'string') c.log.push(d === 'pong' ? { t: d } : JSON.parse(d)); else c.bin++; }, close: (k, why) => { c.closed = why; }, last: (t) => c.log.findLast((x) => x.t === t), tell: (d) => to().message(c, JSON.stringify(d), w.t) }; return c; };
  w.sit = (name, v = SIM_V) => { const c = conn(() => w.hub); c.name = name; c.tell({ t: 'hi', v, key: 'key-' + name + '-00000' }); return c; };
  w.enter = (name, code) => { const r = w.rooms.get(code), c = conn(() => r); c.tell({ t: 'hi', v: SIM_V, key: 'key-' + name + '-00000', name, skin: 1, look: {} }); return c; };
  w.go = (ms) => { for (const e = w.t + ms; w.t < e;) { w.t += 16; for (const r of w.rooms.values()) r.advance(w.t); if (w.t % 512 < 16) w.hub.tick(w.t); } }; return w;
};

test('在线人数：同一个人的大厅和房间连接只算一个，离开就减', () => {
  const w = world(), a = w.sit('a'), b = w.sit('b'); assert.equal(a.last('hub').n, 2); w.sit('a'); assert.equal(w.hub.count(), 2);
  a.tell({ t: 'quick', mode: 'team' }); const ra = w.enter('a', a.last('go').code); w.go(600); assert.equal(b.last('hub').n, 2); w.hub.gone(b, w.t); assert.equal(a.last('hub').n, 1); assert.ok(ra.last('room').open);
});

test('有人匹配时大厅收到通知；第二个人快速匹配会进同一间，模式不同也先凑人；满员后不再通知并另开一间', () => {
  const w = world(), a = w.sit('a'), b = w.sit('b'); a.tell({ t: 'quick', mode: 'grab' }); const code = a.last('go').code; assert.equal(b.last('hub').rooms.length, 0, '人还没进去就不通知'); w.enter('a', code); w.go(600);
  assert.deepEqual(b.last('hub').rooms, [{ code, who: 'a', n: 1, mode: 'grab', live: false }]); b.tell({ t: 'quick', mode: 'ffa' }); assert.equal(b.last('go').code, code); b.tell({ t: 'quick', mode: 'ffa' }); assert.equal(w.rooms.get(code).due(w.t), 1, '连点不重复占座');
  for (const n of ['b', 'c', 'd', 'e', 'f', 'g', 'h']) w.enter(n, code); w.go(600); assert.equal(b.last('hub').rooms.length, 0); const z = w.sit('z'); z.tell({ t: 'quick', mode: 'team' }); assert.notEqual(z.last('go').code, code);
});

test('同时点匹配的人会凑到一起，不会各开一间；预留的人没来就把空房间收掉', () => {
  const w = world(), l = ['a', 'b', 'c'].map((n) => w.sit(n)); for (const c of l) c.tell({ t: 'quick', mode: 'team' }); assert.equal(new Set(l.map((c) => c.last('go').code)).size, 1); w.go(9000); assert.equal([...w.rooms.values()][0].made, false);
  const x = world(1), p = x.sit('p'); p.tell({ t: 'quick' }); const r = x.rooms.get(p.last('go').code); for (let i = 0; i < 8; i++) x.enter('q' + i, r.code); const q = x.sit('late'); q.tell({ t: 'quick' }); assert.ok(q.last('busy'), '服务器满了有答复');
  const o = w.sit('old', 'x'); assert.ok(o.last('old')); o.tell({ t: 'quick' }); assert.equal(o.last('go'), undefined); for (const j of ['', '{', 'null', '[]', '{"t":"quick","mode":{}}', '{"t":"hi","key":5}']) w.hub.message(l[0], j, w.t);
});

test('开局时间：独自等 20 秒后和电脑开打；第二个人来了 8 秒内开打；一个人可以提前开打，两个人不行', () => {
  const w = world(), a = w.sit('a'); a.tell({ t: 'quick', mode: 'team' }); const code = a.last('go').code, r = w.rooms.get(code), ra = w.enter('a', code); assert.ok(ra.last('room').left > 19000); w.go(19500); assert.equal(r.live, false); w.go(700); assert.equal(r.live, true); assert.ok(ra.last('begin'));
  const b = w.sit('b'); assert.equal(b.last('hub').rooms[0].live, true); const rb = w.enter('b', code); assert.ok(rb.last('begin'), '打着的时候也能进'); assert.equal(r.match.players.filter((p) => !p.bot).length, 2); assert.notEqual(ra.last('begin').pid % 2, rb.last('begin').pid % 2, '分到两队');
  const v = world(), c = v.sit('c'); c.tell({ t: 'quick', mode: 'ffa' }); const k = c.last('go').code, q = v.rooms.get(k), rc = v.enter('c', k); v.go(3000); const rd = v.enter('d', k); assert.ok(rd.last('room').left <= 8000); rc.tell({ t: 'go' }); assert.equal(q.live, false); rc.tell({ t: 'set', mode: 'team' }); assert.equal(q.opts.mode, 'ffa'); v.go(8100); assert.equal(q.live, true);
  const u = world(), e = u.sit('e'); e.tell({ t: 'quick', mode: 'team' }); const re = u.enter('e', e.last('go').code); re.tell({ t: 'go' }); assert.ok(re.last('begin'));
});

test('公开匹配打完整局后自动再开一局；一直不动的人会被移出，动着的人不会', () => {
  const lab = new Lab({ rtt: 60, seed: 4, open: 'grab' }), a = lab.add({ name: 'A' }), b = lab.add({ name: 'B' }); lab.run(500); assert.ok(a.info.open); lab.run(9000); assert.ok(lab.room.live); const M = lab.room.match;
  lab.run(400000, () => lab.room.match === M); assert.equal(lab.room.live, false); assert.equal(lab.room.online.length, 2, '在玩的人被误移出'); lab.run(300); assert.ok(a.info.left > 15000); lab.run(20500); assert.ok(lab.room.live, '没有自动再开'); assert.notEqual(lab.room.match, M);
  b.drive = (c, m) => { const k = m.players[0].cmd; k.mx = k.mz = 0; k.fire = k.jump = k.aim = k.collect = false; k.yaw = 1; }; lab.run(75000); assert.equal(b.refused, 'idle'); assert.equal(lab.room.online.length, 1); assert.ok(lab.room.live);
});

test('好友房间不受影响：不进大厅通知，不自动开局，不移出', () => {
  const w = world(), a = w.sit('a'), r = new Room({ code: 'PRIV' }); w.rooms.set('PRIV', r); const c = w.enter('h', 'PRIV'); assert.equal(c.last('no').why, 'gone'); r.message(c, '{}', w.t); const l = []; r.hello({ send: (d) => l.push(d), close() {} }, { t: 'hi', v: SIM_V, key: 'key-h-000000', name: '傻逼', create: true }, w.t); w.go(30000);
  assert.equal(r.live, false); assert.equal(a.last('hub').rooms.length, 0); assert.equal(a.last('hub').n, 2); assert.equal(r.members[0].name, '傻逼', '好友房间不过滤');
});

test('公开匹配的昵称过滤：该拦的拦，正常名字不误伤', () => {
  for (const n of ['傻逼', '傻 逼', 'F.u.c.k', 'fuck3r', 'sh1t', '加V123456', '138 1234 5678', 'QQ1234567', 'www.abc.com']) assert.equal(safeName(n), '', n);
  for (const n of ['小明', '雪球大王', 'Christopher1', 'Hancock', 'Peacock', 'Dickens', 'Bob2015', '操场小王子', '圣诞老人是我呀', 'Alexandra Jo', '妈妈最棒', '七', '', 'ZhangWei88', '鸡蛋仔', '日月同辉']) assert.equal(safeName(n), n, n);
});

test('公开匹配的圣诞特供：先坐满人类再当捣蛋鬼；打着的时候进来顶替人类电脑；下一局重新分', () => {
  const w = world(), a = w.sit('a'); a.tell({ t: 'quick', mode: 'xmas' }); const code = a.last('go').code, r = w.rooms.get(code), c = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((n) => w.enter(n, code)); assert.equal(r.opts.mode, 'xmas'); c[0].tell({ t: 'team', team: 1 }); w.go(8200); assert.ok(r.live);
  const team = () => r.members.map((m) => r.match.players[m.pid].team).join(''); assert.equal(team(), '0000001'); assert.equal(r.match.x.humans(), 6); const h = w.enter('h', code); assert.ok(h.last('begin')); assert.equal(team(), '00000011', '人类座位都是真人时只能当捣蛋鬼'); assert.equal(h.last('begin').roster[r.members[7].pid].team, 1); assert.ok(r.match.players.every((p) => !p.xs.ult || !p.bot));
  r.match._end(1); w.go(2000); assert.equal(r.live, false); w.go(20500); assert.ok(r.live); assert.equal(team(), '00000011');
  const v = world(), p = v.sit('p'); p.tell({ t: 'quick', mode: 'xmas' }); const k = p.last('go').code, q = v.rooms.get(k), rp = v.enter('p', k); rp.tell({ t: 'go' }); assert.ok(q.live); const x = v.enter('x', k); assert.ok(x.last('begin')); assert.equal(q.match.players[q.members[1].pid].team, 0);
});
