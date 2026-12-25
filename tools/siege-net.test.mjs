// 无尽抵御的联机测试：几个人一起守塔、各领各的金币、凑钱共建、中途来去。node --test tools/siege-net.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Lab } from './netlab.mjs';
import { NET_MODES } from '../js/net/proto.js';
import { wrapAngle } from '../js/core/util.js';

const deg = (r) => Math.round((r * 1800) / Math.PI) / 10;

/** n 个人进同一个房间开一局；brain 为 null 时站着不动，由测试直接下命令 */
const party = (n, o = {}) => {
  const lab = new Lab({ rtt: 80, jitter: 20, seed: 6, ...o }), C = [lab.add({ name: 'A', create: true, brain: o.brain ?? null })]; lab.run(300); for (let i = 1; i < n; i++) C.push(lab.add({ name: 'ABCDEFGH'[i], brain: o.brain ?? null })); lab.run(400);
  C[0].tell({ t: 'set', mode: 'siege', level: 'easy' }); lab.run(200); C[0].tell({ t: 'go' }); lab.run(600); assert.ok(lab.room.live, '没有开局'); const M = lab.room.match, S = M.siege; lab.run(6000, () => M.state !== 'playing'); lab.run(300); return { lab, C, M, S, room: lab.room, me: (c) => M.players[c.pid] };
};
const ask = (g, c, o) => { c.match.siege.order(0, o); g.lab.run(260); };

test('联机：八个座位都是同一边，没有电脑；空着的座位不出现，也不算人数', () => {
  assert.ok(NET_MODES.includes('siege')); const g = party(3), { M, S, C } = g; assert.equal(M.players.length, 8); assert.ok(M.players.every((p) => p.team === 0 && !p.bot)); assert.equal(S.humans(), 3); assert.equal(M.players.filter((p) => p.alive).length, 3);
  for (const c of C) { assert.deepEqual(c.match.players.filter((p) => !p.gone).map((p) => p.name).sort(), ['A', 'B', 'C']); assert.equal(c.match.siege.crew, 3); assert.equal(c.match.siege.phase, 'build'); assert.equal(c.match.siege.next.wave ?? 1, 1); }
});

test('联机：金币各算各的，凑钱共建时每人出自己的，凑够才动工，各人看到的一致', () => {
  const g = party(3), { S, C, me, lab } = g; for (const [i, c] of C.entries()) me(c).sg.coins = 100 * (i + 1); lab.run(300); assert.deepEqual(C.map((c) => Math.floor(c.match.players[0].sg.coins)), [100, 200, 300]);
  me(C[2]).sg.coins = 5000; lab.run(200); ask(g, C[0], { k: 'fund', key: 'lv' }); assert.equal(S.tower.lv, 1); assert.equal(Math.floor(me(C[0]).sg.coins), 50); assert.equal(C[1].match.siege.fund.lv.sum, 50);
  ask(g, C[2], { k: 'fund', key: 'lv', all: true }); assert.equal(S.tower.lv, 2); for (const c of C) assert.equal(c.match.siege.tower.lv, 2); assert.equal(Math.floor(me(C[1]).sg.coins), 200, '没出钱的人不该少钱');
  const before = me(C[2]).sg.coins; ask(g, C[2], { k: 'arm', slot: 2 }); assert.ok(me(C[2]).sg.coins < before); assert.ok(C[2].match.players[0].sg.own & 4); assert.ok(!(me(C[0]).sg.own & 4), '武器只归买的人');
});

test('联机：炮塔由不同的人上去操作，转向和开火以本人为准，一座只坐一个人，指挥席也同步', () => {
  const g = party(3), { S, C, me, lab } = g; S.guns.forEach((q) => { q.kind = 'hail'; q.lv = 1; }); lab.run(200);
  const put = (c, i) => { const p = me(c), q = S.gunAt(i); p.x = p.px = q.x * 0.82; p.z = p.pz = q.z * 0.82; }; put(C[0], 0); put(C[1], 1); const u = me(C[2]); u.x = u.px = 0; u.z = u.pz = 0; lab.run(500); for (const c of C) c.match.players[0].cmd.collect = true; lab.run(500);
  assert.equal(me(C[0]).sg.gun, 0); assert.equal(me(C[1]).sg.gun, 1); assert.equal(S.helm, C[2].pid); assert.equal(C[0].match.players[0].sg.gun, 0); assert.ok(C[2].match.players[0].sg.helm || C[2].match.siege.helm === 0);
  const w = C[2].match, map = w.players.filter((p) => p.sg.gun >= 0).map((p) => p.name + p.sg.gun).sort(); assert.deepEqual(map, ['A0', 'B1']);
});

test('联机：指挥转动塔身时，各人看到的塔身角度跟得上；站着的人和走动的人都跟着塔转，画面里不会被一下一下拉回去', () => {
  const g = party(3), { S, C, me, lab } = g, u = me(C[2]), w = me(C[0]), q = me(C[1]); S.guns[0].kind = 'hail'; S.guns[0].lv = 1; u.x = u.px = 0; u.z = u.pz = 0; w.x = w.px = 2.4; w.z = w.pz = -2.6; q.x = q.px = -2.5; q.z = q.pz = 2.4; lab.run(500); C[2].match.players[0].cmd.collect = true; lab.run(500); assert.equal(S.helm, C[2].pid); C[2].match.players[0].cmd.collect = false;
  const v = C.map((c) => c.match), l0 = S.loc(w.x, w.z), f0 = v.map((m) => m.stats.fixes); let worst = 0, off = 0, t = 0; C[2].match.players[0].cmd.mx = 1;
  lab.run(6000, () => { t++; C[2].match.players[0].cmd.mx = 1; const a = C[1].match.players[0]; a.cmd.mx = Math.floor(lab.t / 400) % 2 ? 0.6 : -0.6; for (const i of [0, 1]) { const n = v[i], p = n.players[0], e = Math.hypot(n.err.x, n.err.z); if (t > 60) worst = Math.max(worst, e); if (i === 0) { const k = n.siege.loc(p.x, p.z); off = Math.max(off, Math.hypot(k.x - l0.x, k.z - l0.z)); } } });
  assert.ok(Math.abs(S.spin) > 0.8, '转速 ' + S.spin); assert.ok(off < 0.05, '站着的人在塔上滑动了 ' + off); assert.ok(v[0].stats.fixes - f0[0] <= 2, '站着的人被纠正 ' + (v[0].stats.fixes - f0[0])); assert.ok(worst < 0.25, '走动的人被拉回 ' + worst);
  for (const n of v) assert.ok(Math.abs(wrapAngle(S.turn - n.siege.turn)) < 0.35, '塔身角度差 ' + deg(wrapAngle(S.turn - n.siege.turn))); C[2].match.players[0].cmd.mx = 0; lab.run(900); for (const n of v) assert.ok(Math.abs(wrapAngle(S.turn - n.siege.turn)) < 0.01); const e = S.loc(w.x, w.z); assert.ok(Math.hypot(e.x - l0.x, e.z - l0.z) < 0.05);
});

test('联机：掉线的人位置让出来，炮塔转托管，金币留着；重连后接着用。中途来的人有起步金币', () => {
  const g = party(2), { S, C, M, me, lab, room } = g; S.guns[0].kind = 'hail'; S.guns[0].lv = 1; const p = me(C[1]); p.sg.coins = 777; p.sg.own |= 2; S.board?.(p, 0); lab.run(300); C[1].drop(); lab.run(600);
  assert.ok(p.gone && !p.alive); assert.equal(S.guns[0].by, -1); assert.equal(S.humans(), 1); assert.ok(C[0].match.players.find((q) => q.name === 'B').gone); assert.equal(Math.floor(p.sg.coins), 777);
  C[1].connect(); lab.run(900); assert.ok(!p.gone && p.alive, '回来后应当站到塔上'); assert.equal(Math.floor(C[1].match.players[0].sg.coins), 777); assert.ok(C[1].match.players[0].sg.own & 2); assert.ok(room.live);
  me(C[0]).sg.earned = 1000; p.sg.earned = 1000; const d = lab.add({ name: 'D', brain: null }); lab.run(900); const q = M.players[d.pid]; assert.ok(q && !q.gone && q.alive); assert.equal(q.sg.own, me(C[0]).sg.own); assert.ok(q.sg.coins >= 700 && q.sg.coins <= 900, '起步金币 ' + q.sg.coins); assert.equal(S.humans(), 3); assert.equal(d.match.siege.crew, C[0].match.siege.crew);
});

test('联机：来路不明的操作一律不生效，也不会让服务器出错；刷屏的操作会被丢掉', () => {
  const g = party(2), { S, C, M, me, lab } = g, p = me(C[0]); p.sg.coins = 1e5; lab.run(100); const was = JSON.stringify([S.tower.lv, S.tower.ext, S.guns.map((q) => [q.kind, q.lv]), S.facs, me(C[1]).sg.coins]);
  const bad = [null, 1, [], {}, { k: 'constructor' }, { k: 'fund' }, { k: 'fund', key: '__proto__' }, { k: 'fund', key: 'gun:0:constructor' }, { k: 'fund', key: 'fac:0:toString' }, { k: 'fund', key: 'gun:9:hail' }, { k: 'fund', key: { a: 1 } }, { k: 'arm', slot: 'x' }, { k: 'arm', slot: -1 }, { k: 'arm', slot: 1e9 }, { k: 'core', id: '__proto__' }, { k: 'item', id: 'constructor' }, { k: 'use', id: 'valueOf' }, { k: 'trap', id: 'constructor', x: 0, z: 0 }, { k: 'trap', id: 'spike', x: NaN, z: 'a' }, { k: 'trap', id: 'wall', x: 1e9, z: 0 }, { k: 'sell', what: 'gun', i: -1 }, { k: 'sell', what: 'constructor', i: 0 }, { k: 'x'.repeat(500) }];
  for (const o of bad) { C[0].tell({ t: 'sg', o }); lab.run(120); } lab.run(500); assert.equal(JSON.stringify([S.tower.lv, S.tower.ext, S.guns.map((q) => [q.kind, q.lv]), S.facs, me(C[1]).sg.coins]), was); assert.equal(p.sg.coins, 1e5); assert.ok(M.state === 'playing' && Number.isFinite(p.sg.coins)); assert.equal(S.traps.length, 0);
  let n = 0; const f = S.order.bind(S); S.order = (...a) => { n++; return f(...a); }; for (let i = 0; i < 300; i++) C[0].tell({ t: 'sg', o: { k: 'ready', on: i % 2 === 0 } }); lab.run(600); assert.ok(n <= 30, '放过了 ' + n + ' 次');
});

test('联机：订单字段类型正确且成功才算活跃，重复准备无效', () => {
  const { room, lab, S, C, me } = party(2), c = C[0], m = c.conn.member, p = me(c), old = m.act;
  const send = (o) => room.message(c.conn, JSON.stringify({ t: 'sg', o }), lab.t);
  p.sg.coins = 1000; assert.ok(old < room.n);
  for (const order of [{ k: 'ready', on: 1 }, { k: 'arm', slot: '2' }, { k: 'fund', key: ['lv'] }, { k: 'item', id: ['kit'] }, { k: 'trap', id: 'wall', x: null, z: 14 }, { k: 'use', id: 'kit' }]) send(order);
  assert.equal(m.act, old); assert.equal(p.sg.coins, 1000); assert.ok(!S.ready.has(m.pid));
  send({ k: 'ready', on: true }); assert.equal(m.act, room.n); assert.ok(S.ready.has(m.pid));
  const at = m.act; lab.run(200); send({ k: 'ready', on: true }); assert.equal(m.act, at);
  send({ k: 'arm', slot: 2 }); assert.equal(m.act, room.n); assert.ok(p.sg.coins < 1000);
});

test('联机：三个人打上几波，各人看到的塔、金币、捣蛋鬼和服务器一致，自己的位置很少被纠正', () => {
  const g = party(3, { brain: 'normal' }), { S, C, M, me, lab } = g; let far = 0, n = 0, mob = 0, mn = 0; lab.run(150000, () => {
    if (M.state !== 'playing') return false; if (Math.floor(lab.t) % 200) return; const p = C[0].match.players[0], q = me(C[0]); if (p.alive && q.alive) { n++; if (Math.hypot(p.x - q.x, p.z - q.z) > 1) far++; } mn++; mob += Math.abs(C[1].match.siege.mobs.list.length - S.mobs.list.length); });
  assert.ok(S.wave >= 2, '只到第 ' + S.wave + ' 波'); assert.ok(far / n < 0.03, `离得远 ${far}/${n}`); assert.ok(mob / mn < 1.5, '捣蛋鬼数量差 ' + mob / mn); assert.ok(C[0].match.stats.fixes / C[0].match.stats.snaps < 0.1, '纠正太多 ' + C[0].match.stats.fixes); assert.ok(C.reduce((a, c) => a + me(c).sg.ko, 0) > 5);
  lab.run(400); for (const c of C) { const s = c.match.siege; assert.equal(s.wave, S.wave); assert.equal(s.tower.lv, S.tower.lv); assert.ok(Math.abs(s.tower.hp - S.tower.hp) <= 60); assert.ok(Math.abs(c.match.players[0].sg.earned - me(c).sg.earned) <= 60); } assert.ok(C[0].match.stats.bytes / 150 < 25000);
});

test('联机：塔倒了大家一起结束，结果按守住的波数算；再开一局从头来', () => {
  const g = party(2), { S, C, M, lab, room } = g; S.wave = 12; S.phase = 'fight'; S.queue = []; S.tower.hp = 1; S.damage(500, { x: 0, z: 0 }); lab.run(1500); assert.equal(M.state, 'over'); for (const c of C) { assert.equal(c.match.state, 'over'); assert.equal(c.match.siege.kept, 11); assert.ok(c.events.some((e) => e.type === 'end')); }
  lab.run(20000, () => room.live); lab.run(600); C[0].tell({ t: 'go' }); lab.run(900); if (room.live) { assert.equal(room.match.siege.wave, 0); assert.equal(room.match.siege.humans(), 2); }
});
