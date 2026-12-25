// 家园与好友的测试。node --test tools/home.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Store } from '../server/store.js';
import { Home } from '../server/home.js';
import { serve } from '../server/node.mjs';
import { FURNITURE, ITEM, STARTER, ROOM, HOME_V } from '../js/data/furniture.js';
import { PETS, CARE, fullness } from '../js/data/pets.js';
import { arcadeScore } from '../js/data/arcade.js';
import { CHECK, PAY, GAMES, GAME_CAP, GAME_GAP, coinsFor, GIFT, SOCIAL } from '../js/data/home.js';
import { checkLayout, why, findSpot, blocks, blocked, step, ENTRY, tidy, heightOf } from '../js/home/place.js';
import { SIM_V } from '../js/net/proto.js';
import { Room } from '../server/room.js';

const ROOTFILE = fileURLToPath(import.meta.url), DAY = 24 * 3600e3, dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'home-')), tick = () => new Promise((r) => setTimeout(r, 0));
/** 一个能拨时间的家园；存档用内存里的假盘，写盘相关的测试另外用真的 */
function town() {
  const w = { t: Date.UTC(2026, 11, 24, 6), ok: true, lines: [] }, store = { recs: new Map(), get ok() { return w.ok; }, commit: async (r) => { w.lines.push(JSON.parse(JSON.stringify(r))); return w.ok; }, drop: async (l) => { for (const u of l) store.recs.delete(u); return true; } };
  w.home = new Home({ store, now: () => w.t }); let ip = 0;
  w.add = async (name) => { const o = await w.home.call('start', { name }, null, '10.0.0.' + ++ip), r = w.home.who(o.token); const p = { r, uid: r.u, token: o.token, me: o.body.me, do: async (v, d = {}) => { w.t += 300; const b = (await w.home.call(v, d, r, '10.0.1.1')).body; if (b.me) p.me = b.me; return b; } }; return p; };
  w.line = (p) => { const c = { log: [], send: (m) => c.log.push(m === 'pong' ? { t: m } : JSON.parse(m)), close: (k, why2) => { c.closed = why2; }, last: (t) => c.log.findLast((x) => x.t === t), say: (d) => { w.t += 60; w.home.message(c, JSON.stringify(d)); } }; w.home.join(c, p.r); return c; };
  w.pals = async (a, b) => { assert.ok((await a.do('ask', { uid: b.uid })).ok); assert.ok((await b.do('answer', { uid: a.uid, yes: true })).ok); }; return w;
}

// ---------- 家具与摆放 ----------
test('家具不少于 30 种，编号不重复，尺寸能放进屋里；至少五种能玩小游戏', () => {
  const l = FURNITURE.filter((f) => f.kind !== 'paper' && f.kind !== 'plank'); assert.ok(l.length >= 30, String(l.length)); assert.equal(new Set(FURNITURE.map((f) => f.id)).size, FURNITURE.length);
  for (const f of l) { assert.ok(f.name && f.en && f.price > 0 && f.size.every((v) => v > 0), f.id); assert.ok(findSpot(STARTER.lay, f.id), f.id + ' 放不进新家'); } const g = l.filter((f) => f.act === 'game'); assert.ok(g.length >= 5); for (const f of g) assert.ok(GAMES[f.game], f.id); assert.ok(PETS.length >= 4);
});
test('摆放：出界、重叠、挡门、没买过、数量不够、乱写的数据都不收；小件能放桌上，转角后按真实轮廓算', () => {
  const own = { ...STARTER.own, sofa_red: 1, globe: 2, table_long: 1, painting: 1, arcade: 1 }, bad = (l, o = own) => checkLayout(l, o).bad; assert.deepEqual(checkLayout(STARTER.lay, STARTER.own).list, STARTER.lay);
  assert.equal(bad([{ i: 'sofa_red', x: 5.5, z: 0, r: 0 }]), 'out'); assert.equal(bad([{ i: 'sofa_red', x: 0, z: 0, r: 0 }, { i: 'arcade', x: 0.5, z: 0.2, r: 0 }]), 'hit'); assert.equal(bad([{ i: 'sofa_red', x: -5.2, z: ROOM.door.z, r: 6 }]), 'door'); assert.equal(bad([{ i: 'piano', x: 0, z: 0, r: 0 }]), 'own'); assert.equal(bad([{ i: 'sofa_red', x: 0, z: 0, r: 0 }, { i: 'sofa_red', x: 0, z: 3, r: 0 }]), 'own');
  for (const x of [null, 3, 'x', {}, { i: '__proto__', x: 0, z: 0 }, { i: 'constructor', x: 0, z: 0 }, { i: 'sofa_red', x: NaN, z: 0 }, { i: 'sofa_red', x: '1', z: 0 }, { i: 'paper_cream', x: 0, z: 0 }, { i: 'painting', w: 9, x: 0, y: 1.5 }]) assert.equal(bad([x]), 'item'); assert.equal(bad('x'), 'many'); assert.equal(bad(Array(500).fill({ i: 'globe', x: 0, z: 0 })), 'many');
  const l = [{ i: 'table_long', x: 0, z: 0, r: 0 }, { i: 'globe', x: 0.8, z: 0.2, r: 0 }, { i: 'globe', x: -0.8, z: 0, r: 3 }]; assert.ok(checkLayout(l, own).list); assert.equal(heightOf(l, 1), ITEM.table_long.top); assert.equal(bad([l[0], { i: 'globe', x: 1.19, z: 0, r: 0 }]), 'hit', '不能悬在桌边'); assert.equal(bad([l[0], l[1], { i: 'globe', x: 0.9, z: 0.2, r: 0 }]), 'hit');
  const near = [{ i: 'sofa_red', x: 0, z: 0, r: 0 }, { i: 'table_long', x: 0, z: 1.15, r: 0 }]; assert.ok(checkLayout(near, own).list); near[1].r = 3; assert.equal(bad(near), 'hit', '转 45° 后会碰到沙发');
  assert.equal(bad([{ i: 'painting', w: 3, x: -ROOM.door.z, y: 1.6 }]), 'door'); assert.equal(bad([{ i: 'painting', w: 0, x: 5.6, y: 1.6 }]), 'out'); assert.equal(tidy({ i: 'sofa_red', x: 0.123, z: 0.04, r: 25 }).r, 1);
});
test('走路：推不进家具和墙；门口永远进得来', () => {
  const B = blocks(STARTER.lay); assert.equal(blocked(ENTRY.x, ENTRY.z, B), false); const p = { x: ENTRY.x, z: ENTRY.z }; let s = 7, far = 0; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; let a = 0; for (let i = 0; i < 20000; i++) { if (i % 40 === 0) a = rnd() * 6.283; step(p, Math.cos(a) * 0.05, Math.sin(a) * 0.05, B); far = Math.max(far, p.x); assert.ok(Math.abs(p.x) < ROOM.w / 2 && Math.abs(p.z) < ROOM.d / 2); assert.equal(blocked(p.x, p.z, B, 0.22), false, `${p.x},${p.z}`); } assert.ok(far > 3, '能走遍屋子');
  assert.equal(why(STARTER.lay, 0), '');
});

// ---------- 账号 ----------
test('每个账号有独立的 7 位 UID；存档里没有原始凭证；UID 不能当凭证用', async () => {
  const w = town(), l = []; for (let i = 0; i < 30; i++) l.push(await w.add('玩家' + i)); assert.equal(new Set(l.map((p) => p.uid)).size, 30); for (const p of l) assert.match(p.uid, /^[1-9]\d{6}$/);
  const disk = JSON.stringify(w.lines); for (const p of l) { assert.equal(disk.includes(p.token), false); assert.equal(w.home.who(p.token), p.r); assert.equal(w.home.who(p.uid), null); assert.equal(w.home.who(p.r.h), null); assert.equal(JSON.stringify(p.me).includes(p.r.h), false, '哈希不发给页面'); }
});
test('昵称过滤沿用联机的规则；同一个 IP 不能无限建号', async () => {
  const w = town(), a = await w.add('加微信123456'); assert.match(a.me.name, /^雪人\d{4}$/); await a.do('face', { name: '拂雪', skin: 2, look: {} }); assert.equal(a.me.name, '拂雪'); await a.do('face', { name: '傻逼', skin: 2 }); assert.equal(a.r.n, '拂雪', '不合适的名字保留原来的');
  let n = 0; for (let i = 0; i < 40; i++) if ((await w.home.call('start', {}, null, '9.9.9.9')).token) n++; assert.equal(n, 20);
});

// ---------- 金币 ----------
test('签到：一天一次，连续七天一轮，断了从头来；按北京时间换日', async () => {
  const w = town(), a = await w.add('a'); let c = a.me.coins; for (let i = 0; i < 8; i++) { const o = await a.do('checkin'); assert.equal(o.got, CHECK[i % 7]); c += o.got; assert.equal(a.me.coins, c); assert.equal((await a.do('checkin')).why, 'done'); w.t += DAY; }
  w.t += DAY; assert.equal(a.me.check.done, true); assert.equal((await a.do('me')).me.check.run, 0); assert.equal((await a.do('checkin')).got, CHECK[0]);
  w.t = Date.UTC(2027, 0, 5, 15, 59); await a.do('checkin'); w.t = Date.UTC(2027, 0, 5, 16, 1); assert.ok((await a.do('checkin')).ok, '北京时间零点后可以再签'); w.t -= 3 * DAY; assert.equal((await a.do('checkin')).why, 'done', '服务器时间倒退也不会重复领');
});
test('同时发来的多次签到、购买只算该算的次数', async () => {
  const w = town(), a = await w.add('a'), r = a.r, all = await Promise.all(Array.from({ length: 10 }, () => w.home.call('checkin', {}, r, 'x'))); assert.equal(all.filter((o) => o.body.ok).length, 1);
  const coins = r.c, buys = await Promise.all(Array.from({ length: 10 }, () => w.home.call('buy', { id: 'rug_star' }, r, 'x'))), n = buys.filter((o) => o.body.ok).length; assert.equal(n, Math.floor(coins / ITEM.rug_star.price)); assert.equal(r.c, coins - n * ITEM.rug_star.price); assert.ok(r.c >= 0); assert.equal(r.own.rug_star, n); assert.equal(buys.find((o) => !o.body.ok).body.why, 'poor');
});
test('购买：不存在的、负数数量、重复的墙纸都不行', async () => {
  const w = town(), a = await w.add('a'); a.r.c = 99999; assert.equal((await a.do('buy', { id: 'nope' })).why, 'item'); assert.equal((await a.do('buy', { id: 'toString' })).why, 'item'); await a.do('buy', { id: 'globe', n: -5 }); assert.equal(a.r.own.globe, 1); assert.ok(a.r.c < 99999); await a.do('buy', { id: 'paper_night' }); assert.equal((await a.do('buy', { id: 'paper_night' })).why, 'many'); assert.equal((await a.do('buy', { id: 'globe', n: NaN })).ok, true); assert.equal(a.r.own.globe, 2);
});
test('单机只领参与奖：凭据绑定账号、模式和开局时间，不能重复或并发领取', async () => {
  const w = town(), a = await w.add('a'), b = await w.add('b'), c0 = a.r.c;
  const mode = 'siege', start = async () => (await a.do('begin', { mode })).ticket;
  assert.equal((await a.do('begin', { mode: 'other' })).why, 'item');
  assert.equal((await a.do('begin', { mode, g: 'catch' })).why, 'item');
  assert.equal((await a.do('solo', { mode, won: true, kos: 99 })).why, 'round');
  const early = await start();
  assert.equal((await a.do('solo', { mode, ticket: early })).why, 'short');
  const replaced = await start(), ticket = await start();
  w.t += PAY.solo.need * 1000;
  assert.equal((await a.do('solo', { mode, ticket: replaced })).why, 'round');
  assert.equal((await a.do('solo', { mode, ticket: early })).why, 'round');
  assert.equal((await b.do('solo', { mode, ticket })).why, 'round');
  assert.equal((await a.do('solo', { mode: 'team', ticket })).why, 'round');
  assert.equal((await a.do('game', { g: 'catch', ticket })).why, 'round');
  assert.equal(a.r.c, c0);
  const claim = () => a.do('solo', { mode, ticket, won: true, kos: 99 });
  const two = await Promise.all([claim(), claim()]);
  assert.equal(two.filter((r) => r.ok).length, 1);
  assert.equal(a.r.c, c0 + PAY.solo.play);
  assert.equal((await claim()).why, 'round');
  const expired = await start(); w.t += 7 * 3600e3;
  assert.equal((await a.do('solo', { mode, ticket: expired })).why, 'round');
  await start(); w.t += 7 * 3600e3; w.home.tick();
  assert.equal(w.home.rounds.size, 0);
});

test('参与奖的冷却随存档保留，重启后旧凭据失效，跨日重算上限', async () => {
  const w = town(), a = await w.add('a'), mode = 'team', c0 = a.r.c;
  const play = async (duration) => {
    const { ticket } = await a.do('begin', { mode }); w.t += duration;
    return a.do('solo', { mode, ticket });
  };
  assert.equal((await play(PAY.solo.need * 1000)).got, PAY.solo.play);
  const stale = await a.do('begin', { mode });
  w.home = new Home({ store: w.home.store, now: () => w.t });
  assert.equal((await a.do('solo', { mode, ticket: stale.ticket })).why, 'round');
  assert.equal((await play(PAY.solo.need * 1000)).why, 'soon');
  for (let i = 0; i < 16; i++) await play(PAY.solo.gap);
  assert.equal(a.r.c, c0 + PAY.solo.cap);
  assert.equal((await play(PAY.solo.gap)).cap, true);
  w.t += DAY;
  assert.equal((await play(PAY.solo.gap)).got, PAY.solo.play);
});

test('小游戏必须在自家用已摆放的家具开局并结算，按服务端重算结果发奖', async (t) => {
  const w = town(), a = await w.add('a'), line = w.line(a), g = 'darts';
  t.mock.method(crypto, 'randomInt', () => 42);  // 固定靶心轨迹，保证首局有奖才能测试冷却
  const actions = [1000, 2000, 3000, 4000, 5000, 6000], begin = () => a.do('begin', { g });
  assert.equal((await a.do('game', { g, score: 300 })).why, 'round');
  line.say({ t: 'in' }); assert.equal((await begin()).why, 'own');
  a.r.own.darts = 1;
  const lay = [...a.r.lay, findSpot(a.r.lay, 'darts')];
  const save = (l) => a.do('save', { rev: a.r.rev, lay: l, paper: 'paper_cream', plank: 'plank_oak' });
  assert.ok((await save(lay)).ok);
  const gone = await begin(); line.say({ t: 'out' }); w.t += 8000;
  assert.equal((await a.do('game', { g, actions, ticket: gone.ticket })).why, 'own');
  assert.equal((await begin()).why, 'own');
  line.say({ t: 'in' });
  const moved = await begin(); assert.ok((await save(STARTER.lay)).ok); w.t += 8000;
  assert.equal((await a.do('game', { g, actions, ticket: moved.ticket })).why, 'own');
  assert.ok((await save(lay)).ok);
  const bad = await begin(); w.t += 8000;
  assert.equal((await a.do('game', { g, ticket: bad.ticket, score: 300 })).why, 'round');
  assert.equal((await a.do('game', { g, ticket: bad.ticket, actions })).why, 'round');
  const early = await begin();
  assert.equal((await a.do('game', { g, actions, ticket: early.ticket })).why, 'round');
  const c0 = a.r.c;
  for (let i = 0; i < 40 && (a.r.day.game || 0) < GAME_CAP; i++) {
    const { ticket, seed } = await begin(); assert.ok(ticket); w.t += GAME_GAP;
    assert.equal((await a.do('game', { g: 'catch', actions, ticket })).why, 'round');
    const before = a.r.day.game || 0, expected = coinsFor(g, arcadeScore(g, seed, actions, GAME_GAP));
    const result = await a.do('game', { g, actions, ticket, score: 1e12 });
    assert.equal(result.got, Math.min(GAME_CAP - before, expected));
    assert.equal((await a.do('game', { g, actions, ticket })).why, 'round');
    if (i === 0) {
      const next = await begin(); w.t += 8000;
      assert.equal((await a.do('game', { g, actions, ticket: next.ticket })).why, 'soon');
    }
  }
  assert.equal(a.r.c, c0 + GAME_CAP);
});

test('联机按符合条件的不同账号分档，短时加入、未参与、重复账号均不增加人数', async () => {
  const w = town(), a = await w.add('a'), b = await w.add('b'), ca = a.r.c, la = w.line(a);
  const x = { uid: a.uid, won: true, kos: 4, secs: 200, active: true }, y = { uid: b.uid, won: false, kos: 2, secs: 200, active: true };
  w.home.matchDone([x, { ...y, secs: 10 }, { ...y, active: false }, { ...y, active: undefined }, { ...y, secs: NaN }]); await tick();
  assert.equal(a.r.c - ca, PAY.solo.play + PAY.solo.win + 4 * PAY.solo.ko);
  assert.equal(b.r.c, STARTER.coins); assert.equal(la.last('me').note.k, 'pay');
  const c = a.r.c; w.home.matchDone([x, x, { ...y, uid: '' }]);
  assert.equal(a.r.c - c, PAY.solo.play + PAY.solo.win + 4 * PAY.solo.ko);
  w.home.matchDone([{ ...y, secs: 5 }, x, y]);
  assert.equal(a.r.day.online, PAY.online.play + PAY.online.win + 4 * PAY.online.ko);
  assert.equal(b.r.day.online, PAY.online.play + 2 * PAY.online.ko);
  for (let i = 0; i < 50; i++) w.home.matchDone([x, y]);
  assert.equal(a.r.day.online, PAY.online.cap); assert.equal(b.r.day.online, PAY.online.cap);
});
test('联机房间打完一局会把每名真人的胜负、击倒和在场时间交出来', () => {
  let got = null; const r = new Room({ code: 'T', rand: () => 0.5, done: (l) => { got = l; } }), conn = () => ({ send() {}, close() {}, member: null }), a = conn(), b = conn(), hi = (c, n, create) => r.message(c, JSON.stringify({ t: 'hi', v: SIM_V, key: 'key-' + n + '-000000', name: n, skin: 0, look: {}, create }), 0);
  hi(a, 'a', true); hi(b, 'b', false); r.start(0);
  let t = 0; const M = r.match, pa = M.players[a.member.pid], pb = M.players[b.member.pid];
  pa.stats.ko = 5;
  for (let i = 0; i < 5; i++) r.advance((t += 16));
  M._end(pa.team);
  for (let i = 0; i < 200 && !got; i++) r.advance((t += 16));
  assert.equal(got.length, 2);
  const x = got.find((q) => q.conn === a), y = got.find((q) => q.conn === b);
  assert.equal(x.won, true); assert.equal(x.kos, 5); assert.equal(y.won, pb.team === pa.team);
  assert.equal(x.active, false); assert.equal(y.active, false); assert.ok(x.secs > 0 && x.secs < 10);
});

// ---------- 装修、宠物 ----------
test('保存装修：版本号对不上就拒绝；别人的家改不了；没买的墙纸不能用', async () => {
  const w = town(), a = await w.add('a'), rev = a.r.rev; assert.ok((await a.do('save', { rev, lay: [], paper: 'paper_cream', plank: 'plank_oak' })).ok); assert.equal((await a.do('save', { rev, lay: STARTER.lay, paper: 'paper_cream', plank: 'plank_oak' })).why, 'rev'); assert.equal((await a.do('save', { rev: a.r.rev, lay: [], paper: 'paper_night', plank: 'plank_oak' })).why, 'own'); assert.equal((await a.do('save', { rev: a.r.rev, lay: [], paper: 'plank_oak', plank: 'plank_oak' })).why, 'own'); assert.equal(a.r.lay.length, 0);
});
test('宠物：买、起名、喂食、抚摸；会饿但不会低于零；亲密度每天有上限；最多三只在屋里走', async () => {
  const w = town(), a = await w.add('a'); assert.equal((await a.do('petbuy', { k: 'fawn' })).why, 'poor'); a.r.c = 1e5; await a.do('petbuy', { k: 'cat', name: ' 年糕 ' }); const p = a.r.pets[0]; assert.equal(p.n, '年糕'); assert.equal(a.r.c, 1e5 - PETS[0].price); assert.equal((await a.do('petset', { id: p.id, name: 'fuck' })).why, 'name'); w.t += 10 * 3600e3; assert.equal(Math.round(fullness(p, w.t)), 80 - 10 * CARE.hungry); w.t += 40 * DAY; assert.equal(fullness(p, w.t), 0);
  assert.ok((await a.do('feed', { id: p.id, food: 'feast' })).ok); assert.equal((await a.do('feed', { id: p.id, food: 'feast' })).why, 'full'); const lv = p.lv; for (let i = 0; i < 20; i++) await a.do('pat', { id: p.id }); assert.equal(p.lv, lv + CARE.pats * CARE.patLove); for (let i = 0; i < 9; i++) await a.do('petbuy', { k: 'dog' }); assert.equal(a.r.pets.length, 6); assert.equal(a.r.pets.filter((x) => x.out).length, 3); assert.equal((await a.do('petset', { id: a.r.pets[5].id, out: true })).why, 'three');
});

// ---------- 好友与礼物 ----------
test('搜索：UID 精确、昵称完整匹配优先再到包含；找不到自己；结果里只有公开资料', async () => {
  const w = town(), a = await w.add('拂雪'), b = await w.add('雪'), c = await w.add('小雪人'), d = await w.add('Rime'); assert.deepEqual((await a.do('find', { q: b.uid })).list.map((x) => x.uid), [b.uid]); assert.deepEqual((await a.do('find', { q: 'UID ' + d.uid })).list.map((x) => x.uid), [d.uid]); const l = (await a.do('find', { q: '雪' })).list; assert.equal(l[0].uid, b.uid); assert.ok(l.some((x) => x.uid === c.uid) && !l.some((x) => x.uid === a.uid)); assert.deepEqual((await a.do('find', { q: 'rime' })).list.map((x) => x.uid), [d.uid]); assert.deepEqual(Object.keys(l[0]).sort(), ['look', 'name', 'rel', 'skin', 'uid']);
  let slow = 0; for (let i = 0; i < 60; i++) if ((await a.do('find', { q: 'x' })).why === 'slow') slow++; assert.ok(slow > 20);
});
test('好友：申请、同意、婉拒后冷却、互相申请直接成为好友、删除后两边都没了', async () => {
  const w = town(), a = await w.add('a'), b = await w.add('b'), c = await w.add('c'), lb = w.line(b); assert.equal((await a.do('ask', { uid: a.uid })).why, 'gone'); await a.do('ask', { uid: b.uid }); await tick(); assert.equal(lb.last('me').note.k, 'ask'); assert.equal((await a.do('ask', { uid: b.uid })).why, 'sent'); assert.equal((await c.do('answer', { uid: a.uid, yes: true })).why, 'gone', '不能替别人同意'); await b.do('answer', { uid: a.uid, yes: false }); assert.deepEqual([a.r.outq, b.r.inq, a.r.fr], [[], [], []]); assert.equal((await a.do('ask', { uid: b.uid })).why, 'cool'); w.t += SOCIAL.cool + 1; assert.ok((await a.do('ask', { uid: b.uid })).ok);
  assert.equal((await b.do('ask', { uid: a.uid })).now, 'friend'); assert.deepEqual([a.r.fr, b.r.fr, a.r.outq, b.r.inq], [[b.uid], [a.uid], [], []]); await a.do('unfriend', { uid: b.uid }); assert.deepEqual([a.r.fr, b.r.fr], [[], []]); await a.do('ask', { uid: c.uid }); await a.do('cancel', { uid: c.uid }); assert.deepEqual([a.r.outq, c.r.inq], [[], []]);
});
test('礼物：只能送好友；红包每人每天一次；家具从仓库里扣，摆着的不能送；拆开才到手，只能拆一次', async () => {
  const w = town(), a = await w.add('a'), b = await w.add('b'); assert.equal((await a.do('gift', { uid: b.uid, k: 'coin' })).why, 'gone'); await w.pals(a, b); const cb = b.r.c; assert.ok((await a.do('gift', { uid: b.uid, k: 'coin', w: 1 })).ok); assert.equal((await a.do('gift', { uid: b.uid, k: 'coin' })).why, 'today'); assert.equal(b.r.c, cb); const id = b.r.mail[0].id; assert.ok((await b.do('open', { id })).ok); assert.equal(b.r.c, cb + GIFT.coin); assert.equal((await b.do('open', { id })).why, 'gone');
  assert.equal((await a.do('gift', { uid: b.uid, k: 'item', id: 'bed_pine' })).why, 'own', '摆着的床不能送'); await a.do('buy', { id: 'teddy' }); assert.ok((await a.do('gift', { uid: b.uid, k: 'item', id: 'teddy' })).ok); assert.equal(a.r.own.teddy, undefined); assert.equal((await a.do('gift', { uid: b.uid, k: 'item', id: 'teddy' })).why, 'own'); const last = w.lines.at(-1); assert.ok(w.lines.some((l) => l.length === 2 && l.some((r) => r.u === a.uid) && l.some((r) => r.u === b.uid && r.mail.some((m) => m.v === 'teddy'))), '两个人的改动在同一条流水里'); void last; await b.do('open', { id: b.r.mail[0].id }); assert.equal(b.r.own.teddy, 1);
  const two = await Promise.all([1, 2].map(() => w.home.call('gift', { uid: a.uid, k: 'item', id: 'teddy' }, b.r, 'z'))); assert.equal(two.filter((o) => o.body.ok).length, 1); assert.equal(a.r.mail.length, 1);
});

// ---------- 做客 ----------
test('做客：没有邀请进不去；邀请后能进，能看到布置，互相看得到走动；客人改不了主人的家；请离后进不来', async () => {
  const w = town(), a = await w.add('a'), b = await w.add('b'), c = await w.add('c'); await w.pals(a, b); const la = w.line(a), lb = w.line(b), lc = w.line(c); la.say({ t: 'in' }); assert.equal(la.last('room').mine, true); lb.say({ t: 'in', uid: a.uid }); assert.equal(lb.last('end').why, 'shut'); lc.say({ t: 'in', uid: a.uid }); assert.equal(lc.last('end').why, 'shut'); la.say({ t: 'invite', uid: c.uid }); assert.equal(lc.last('invite'), undefined, '不是好友不能邀请');
  la.say({ t: 'invite', uid: b.uid }); assert.equal(lb.last('invite').from.uid, a.uid); lb.say({ t: 'in', uid: a.uid }); const room = lb.last('room'); assert.equal(room.mine, false); assert.deepEqual(room.lay, a.r.lay); assert.equal(room.folk.length, 2); assert.equal(la.last('come').p.uid, b.uid); lb.say({ t: 'mv', x: 99, z: 1.234, yaw: 0.5, s: -1 }); w.home.tick(); const mv = la.last('mv').l[0]; assert.equal(mv[0], room.you); assert.equal(mv[1], ROOM.w / 2, '位置限制在屋里'); lb.say({ t: 'emo', e: 'wave' }); assert.equal(la.last('emo').id, room.you); lb.say({ t: 'mv', x: NaN, z: 0, yaw: 0 });
  await a.do('buy', { id: 'globe' }); const lay = [...a.r.lay, findSpot(a.r.lay, 'globe', 2, 2)]; await a.do('save', { rev: a.r.rev, lay, paper: 'paper_cream', plank: 'plank_oak' }); assert.equal(lb.last('lay').lay.length, lay.length); const before = JSON.stringify(a.r.lay); await b.do('save', { rev: b.r.rev, lay: [], paper: 'paper_cream', plank: 'plank_oak' }); assert.equal(JSON.stringify(a.r.lay), before);
  la.say({ t: 'kick', uid: b.uid }); assert.equal(lb.last('end').why, 'kick'); assert.ok(la.last('left')); lb.say({ t: 'in', uid: a.uid }); assert.equal(lb.last('end').why, 'shut');
});
test('做客：好友敲门，主人同意才进；邀请会过期；删掉好友立刻请出去；人数有上限；离线只对好友可见', async () => {
  const w = town(), a = await w.add('a'), g = []; for (let i = 0; i < 7; i++) { const p = await w.add('g' + i); await w.pals(p, a); g.push(p); } const la = w.line(a), l0 = w.line(g[0]); assert.equal(la.last('on').uid, g[0].uid); l0.say({ t: 'knock', uid: a.uid }); assert.equal(la.last('knock').from.uid, g[0].uid); la.say({ t: 'admit', uid: g[1].uid, yes: true }); la.say({ t: 'admit', uid: g[0].uid, yes: true }); assert.equal(l0.last('welcome').from.uid, a.uid); l0.say({ t: 'in', uid: a.uid }); assert.ok(l0.last('room'));
  const l1 = w.line(g[1]); l1.say({ t: 'in', uid: a.uid }); assert.equal(l1.last('end').why, 'shut', '没敲门就同意不算数'); la.say({ t: 'invite', uid: g[1].uid }); w.t += SOCIAL.invite + 1; l1.say({ t: 'in', uid: a.uid }); assert.equal(l1.last('room'), undefined); await a.do('unfriend', { uid: g[0].uid }); assert.equal(l0.last('end').why, 'kick'); l0.say({ t: 'in', uid: a.uid }); assert.equal(l0.last('end').why, 'shut');
  const ls = [l1, ...g.slice(2).map((p) => w.line(p))]; for (const [i, l] of ls.entries()) { la.say({ t: 'invite', uid: g[i + 1].uid }); l.say({ t: 'in', uid: a.uid }); } assert.equal(ls.filter((l) => l.last('room')).length, SOCIAL.guests); assert.equal(ls.at(-1).last('end').why, 'full'); assert.equal(w.home.busy() > 0, true); w.home.gone(la); assert.equal(l1.last('on').on, false); assert.equal(a.do.length >= 0, true);
});

// ---------- 存档 ----------
test('重启后数据都在；没写完整的最后一行会跳过；写满会换快照', async () => {
  const d = dir(), s = await Store.open(d, { big: 4000 }), h = new Home({ store: s }), o = await h.call('start', { name: '拂雪' }, null, '1'), r = h.who(o.token); for (let i = 0; i < 12; i++) { r.c += 40; await h.call('buy', { id: 'stool' }, r, '1'); } const c = r.c; await s.close();
  const logs = fs.readdirSync(d).filter((f) => f.endsWith('.log')); assert.equal(logs.length, 1, '旧流水会删掉'); fs.appendFileSync(path.join(d, logs[0]), '[{"u":"' + r.u + '","c":999999'); const s2 = await Store.open(d), h2 = new Home({ store: s2 }), r2 = h2.who(o.token); assert.equal(r2.u, r.u); assert.equal(r2.c, c); assert.equal(r2.own.stool, 14); assert.equal(fs.statSync(path.join(d, 'home.jsonl')).mode & 0o077, 0); assert.equal(fs.readdirSync(d).some((f) => fs.readFileSync(path.join(d, f), 'utf8').includes(o.token)), false); await s2.close(); fs.rmSync(d, { recursive: true });
});
test('磁盘写不进去时告诉玩家没存上，并拒绝新的操作；恢复后内容补写回去', async () => {
  const d = dir(), s = await Store.open(d), h = new Home({ store: s }), o = await h.call('start', {}, null, '1'), r = h.who(o.token), real = s.fh, log = console.error; console.error = () => {}; await s.snapping; s.fh = { appendFile: async () => { throw new Error('ENOSPC'); }, datasync: async () => {}, truncate: async () => {}, close: async () => {} };
  const a = await h.call('checkin', {}, r, '1'); assert.equal(a.status, 503); assert.equal(a.body.why, 'save'); assert.equal((await h.call('buy', { id: 'stool' }, r, '1')).status, 503); s.fh = real; await new Promise((ok) => setTimeout(ok, 2200)); assert.equal(s.ok, true); console.error = log; await s.close(); const s2 = await Store.open(d); assert.equal(s2.recs.get(r.u).ci.n, 1); await s2.close(); fs.rmSync(d, { recursive: true });
});

// ---------- 接口 ----------
test('接口：凭证只在 HttpOnly 的 cookie 里；跨站请求、错误格式被拒；家园连接要凭证；没有目录时说明没开启', async () => {
  const d = dir(), s = await serve({ port: 0, data: d }), at = `http://127.0.0.1:${s.port}`, post = (v, b, h = {}) => fetch(`${at}/api/${v}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: at, ...h }, body: typeof b === 'string' ? b : JSON.stringify(b) });
  assert.deepEqual((await (await fetch(at + '/api/me')).json()).me, null); assert.equal(s.home.recs.size, 0, '只是看一眼不会建账号'); const q = await post('start', { name: '拂雪' }), ck = q.headers.get('set-cookie'); assert.match(ck, /^snowhome=[\w-]{43}; Path=\/; Max-Age=34560000; HttpOnly; SameSite=Strict$/); const j = await q.json(), cookie = ck.split(';')[0]; assert.equal(j.me.name, '拂雪'); assert.equal(JSON.stringify(j).includes(cookie.slice(9)), false);
  const me = await fetch(at + '/api/me', { headers: { cookie } }); assert.equal((await me.json()).me.uid, j.me.uid); assert.match(me.headers.get('set-cookie'), /Max-Age/); assert.equal((await post('checkin', {})).status, 401); assert.equal((await (await post('checkin', {}, { cookie })).json()).ok, true); assert.equal((await post('checkin', {}, { cookie, origin: 'https://evil.example' })).status, 403); assert.equal((await post('checkin', {}, { cookie, 'content-type': 'text/plain' })).status, 403); assert.equal((await fetch(at + '/api/checkin', { headers: { cookie } })).status, 403); assert.equal((await post('buy', '{bad', { cookie })).status, 400); assert.equal((await post('constructor', {}, { cookie })).status, 404); await assert.rejects(post('save', 'x'.repeat(40000), { cookie }));
  const open = (h) => new Promise((ok) => { const w = new WebSocket(at.replace('http', 'ws') + '/home', /** @type {any} */ ({ headers: h })); w.onmessage = (e) => ok([w, JSON.parse(e.data)]); w.onerror = () => ok([null]); }); assert.equal((await open({ origin: at }))[0], null); assert.equal((await open({ origin: 'https://evil.example', cookie }))[0], null); const [w, m] = await open({ origin: at, cookie }); assert.equal(m.t, 'me'); assert.equal(m.v, HOME_V); assert.equal(m.me.uid, j.me.uid); w.close(); await s.close(); fs.rmSync(d, { recursive: true, force: true });
  const s2 = await serve({ port: 0 }), o2 = await (await fetch(`http://127.0.0.1:${s2.port}/api/me`)).json(); assert.deepEqual(o2, { ok: false, why: 'off' }); assert.equal((await fetch(`http://127.0.0.1:${s2.port}/`)).status, 200); await s2.close(); const log = console.error; console.error = () => {}; const s3 = await serve({ port: 0, data: path.join(ROOTFILE, 'x') }); console.error = log; assert.equal(s3.home, null, '目录不能写时家园关闭，网页和对战照常'); await s3.close();
});
