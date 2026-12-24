// 联机测试：模拟网络上的整套流程。node --test tools/net.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Lab } from './netlab.mjs';
import { MODES } from '../js/config.js';
import { emptyCmd } from '../js/sim/game.js';
import { packInput, readInput, quant, cleanCode, validCode, STAT } from '../js/net/proto.js';

const pair = (o = {}) => { const lab = new Lab({ rtt: 80, jitter: 20, seed: 3, ...o }), a = lab.add({ name: '小明', create: true, brain: o.brain ?? 'normal' }); lab.run(300); const b = lab.add({ name: 'Bob', brain: o.brain ?? 'normal' }); lab.run(300); return { lab, a, b, room: lab.room }; };
const begin = (s, mode = 'team', level = 'normal') => { s.a.tell({ t: 'set', mode, level }); s.lab.run(200); s.a.tell({ t: 'go' }); s.lab.run(400); assert.ok(s.room.live, '没有开局'); return s; };

test('协议：操作编码后读回一致，再编码不变；房间号校验', () => {
  const c = { ...emptyCmd(), mx: 0.3, mz: -0.77, yaw: 2.9, pitch: -0.4, ax: 12.34, ay: 1.5, az: -40.2, fire: true, upgrade: true, slot: 2, seq: 7 }, q = quant({ ...c }), again = quant({ ...q }); assert.deepEqual(again, q); assert.ok(Math.abs(q.yaw - 2.9) < 1e-3 && Math.abs(q.az + 40.2) < 0.01 && q.fire && !q.jump && q.slot === 2);
  const l = readInput(packInput([{ ...q, seq: 7 }, { ...q, seq: 8 }], 5)); assert.equal(l.length, 2); assert.equal(l[1].seq, 8); assert.ok(Math.abs(l[0].view - (5 - 1 / 60)) < 1e-4);
  assert.equal(readInput(new ArrayBuffer(3)), null); assert.equal(readInput(new ArrayBuffer(40)), null); assert.equal(cleanCode(' ab-c2 3xx'), 'ABC23'); assert.ok(validCode('ABC23')); assert.ok(!validCode('ABC10'));
});

test('进房间：版本不符、房间不存在、重名房间、满员都有明确答复；房主离开后换人', () => {
  const lab = new Lab({ seed: 5 }), x = lab.add({ name: 'X' }); lab.run(300); assert.equal(x.refused, 'gone'); const v = lab.add({ name: 'V', create: true, v: 'old' }); lab.run(300); assert.equal(v.refused, 'version');
  const a = lab.add({ name: 'A\u202e<b>很长很长很长很长很长', create: true }); lab.run(300); assert.equal(a.info.code, 'TEST2'); assert.equal([...a.info.list[0].name].length, 12); assert.ok(!a.info.list[0].name.includes('\u202e'));
  const dup = lab.add({ name: 'D', create: true }); lab.run(300); assert.equal(dup.refused, 'taken'); const more = Array.from({ length: 8 }, (_, i) => lab.add({ name: 'P' + i })); lab.run(400); assert.equal(more.filter((c) => c.refused === 'full').length, 1); assert.equal(lab.room.members.length, 8);
  const second = more.find((c) => c.key === lab.room.members[1].key), third = more.find((c) => c.key === lab.room.members[2].key); assert.equal(second.info.host, 0); a.tell({ t: 'bye' }); lab.run(300); assert.equal(second.info.you, second.info.host); third.tell({ t: 'set', mode: 'ffa' }); lab.run(200); assert.equal(lab.room.opts.mode, 'team', '不是房主不能改设置');
  second.tell({ t: 'set', mode: 'xmas', level: '__proto__' }); lab.run(200); assert.deepEqual(lab.room.opts, { mode: 'team', level: 'normal' });
});

test('组队：两名真人可以同队也可以对打，其余由电脑补齐', () => {
  for (const same of [true, false]) { const s = pair(); s.a.tell({ t: 'team', team: 1 }); s.b.tell({ t: 'team', team: same ? 1 : 0 }); s.lab.run(200); begin(s); const M = s.room.match, A = M.players[s.a.pid], B = M.players[s.b.pid]; assert.equal(A.team, 1); assert.equal(A.team === B.team, same); assert.equal(M.players.filter((p) => p.bot).length, MODES.team.players - 2); assert.equal(s.a.match.players[0].team, 1); assert.equal(s.a.match.players[0].name, '小明'); assert.equal(s.a.match.players[s.a.match.map(s.b.pid)].name, 'Bob'); }
});

for (const [mode, rtt] of [['ffa', 60], ['team', 160], ['grab', 100]]) test(`整局 ${mode}，往返 ${rtt} 毫秒：两边看到的胜负、比分、战绩与服务器一致，位置跟得上`, () => {
  const s = begin(pair({ rtt, seed: 11 }), mode), M = s.room.match; let far = 0, n = 0, shots = 0; const P = s.a.pid; s.a.onEvent = (e) => { if ((e.type === 'throw' || e.type === 'shoot') && e.p === 0) shots++; };
  s.lab.run((MODES[mode].time + 80) * 1000, () => { if (M.state === 'playing' && M.players[P].alive && s.a.match.players[0].alive && Math.floor(s.lab.t) % 100 === 0) { n++; const p = s.a.match.players[0], q = M.players[P]; if (Math.hypot(p.x - q.x, p.z - q.z) > 6.2 * (rtt / 1000 + 0.12) + 0.9) far++; } return s.room.live; }); s.lab.run(800);
  assert.equal(M.state, 'over'); assert.ok(far / n < 0.02, `偏离过大 ${far}/${n}`); assert.ok(Math.abs(shots - M.players[P].stats.shots) <= Math.max(3, M.players[P].stats.shots * 0.06), `本机打出 ${shots} 发，服务器 ${M.players[P].stats.shots} 发`);
  for (const c of [s.a, s.b]) { const m = c.match, solo = mode === 'ffa'; assert.equal(m.state, 'over'); assert.equal(solo ? m.map(m.winner) : m.winner, M.winner); assert.deepEqual([...m.teamScore], [...M.teamScore]); for (const p of m.players) for (const k of STAT) assert.ok(Math.abs(p.stats[k] - M.players[m.map(p.id)].stats[k]) <= 0.51, `${k} 不一致`); assert.ok(!m.projectiles.some((q) => !Number.isFinite(q.x))); }
  assert.equal(s.a.info.live, false, '结束后回到房间'); s.a.tell({ t: 'go' }); s.lab.run(500); assert.ok(s.room.live, '可以再来一局'); s.lab.run(6000); for (const m of s.room.members) assert.ok(m.got > 200 && m.got < 600, `新一局的操作没被接受：${m.got}`);
});

test('延迟补偿：瞄着屏幕上看到的位置打得中；去掉补偿就打不中', () => {
  const hit = (comp) => {
    const s = begin(pair({ rtt: 180, jitter: 10, brain: null }), 'ffa'), M = s.room.match, A = M.players[s.a.pid], B = M.players[s.b.pid]; if (!comp) M.past = (v) => v; s.room.bots.update = () => {}; let i = 0; for (const p of M.players) { p.protectUntil = 0; if (p !== A && p !== B) { p.x = -44 + i++ * 1.6; p.z = -46; p.cmd = emptyCmd(); } } s.lab.run(3500);
    Object.assign(A, { x: 0, z: 20, tier: 1, slot: 1 }); A.y = M.world.floorAt(0, 20, 0.3, 1.2); Object.assign(B, { x: -4, z: 11 }); B.y = M.world.floorAt(-4, 11, 0.3, 1.2);
    s.b.drive = (c, m) => { const p = m.players[0], k = p.cmd; k.yaw = 0; if (p.x > 4) c.way = -1; if (p.x < -4 || !c.way) c.way = 1; k.mx = c.way; k.mz = 0; };   // 目标左右来回走
    s.a.drive = (c, m) => { const o = m.players[m.map(s.b.pid)], p = m.players[0], k = p.cmd, d = Math.hypot(o.x - p.x, o.z - p.z), T = d / 40; k.mx = k.mz = 0; k.ax = o.x + o.vx * T; k.az = o.z + o.vz * T; k.ay = o.y + 0.8; k.yaw = Math.atan2(-(k.ax - p.x), -(k.az - p.z)); k.pitch = 0; k.fire = m.seq % 30 < 2; };
    let shots = 0, hits = 0; for (let k = 0; k < 200; k++) { s.lab.run(100); A.mag[1] = 12; A.bloom = 0; A.hp = B.hp = 100; if (s.a.match.players[0].tier !== 1) continue; } shots = A.stats.shots; hits = A.stats.hits; assert.ok(shots > 25, `只打出 ${shots} 发`); return hits / shots;
  };
  const on = hit(true), off = hit(false); assert.ok(on > off + 0.2 && on > 0.5, `有补偿 ${on.toFixed(2)}，无补偿 ${off.toFixed(2)}`); console.log(`  命中率：有补偿 ${on.toFixed(2)}，无补偿 ${off.toFixed(2)}`);
});

test('掉线：电脑接手，回来还是原来的座位和战绩；中途加入顶替电脑；全走光则房间作废', () => {
  const s = begin(pair()), M = s.room.match, pid = s.b.pid, B = M.players[pid]; s.lab.run(20000); const before = B.stats.snow; s.b.drop(); s.lab.run(500); assert.equal(B.bot, true); const z = [B.x, B.z]; s.lab.run(8000); assert.ok(Math.hypot(B.x - z[0], B.z - z[1]) > 0.5 || !B.alive || B.stats.snow > before, '电脑没有接手'); assert.equal(s.a.match.players[s.a.match.map(pid)].seat, false);
  s.b.connect(); s.lab.run(500); assert.equal(s.b.pid, pid); assert.equal(B.bot, false); assert.equal(s.b.match.players[0].stats.ko, B.stats.ko); s.lab.run(3000); assert.ok(Math.hypot(s.b.match.players[0].x - B.x, s.b.match.players[0].z - B.z) < 2.5 || !B.alive);
  const c = s.lab.add({ name: 'C' }); s.lab.run(500); assert.ok(c.match, '中途没能加入'); assert.ok(c.pid !== pid && c.pid !== s.a.pid); assert.equal(M.players[c.pid].bot, false); assert.equal(M.players.filter((p) => !p.bot).length, 3); s.lab.run(5000); assert.ok(c.match.stats.snaps > 100);
  for (const k of [s.a, s.b, c]) k.drop(); s.lab.run(500); assert.equal(s.room.live, false); assert.equal(s.room.made, false); const l = s.lab.add({ name: 'L' }); s.lab.run(300); assert.equal(l.refused, 'gone');
});

test('乱发数据不会弄坏房间', () => {
  const s = begin(pair()), r = s.lab.rng, M = s.room.match; const junk = ['', '{', 'null', '[]', '{"t":"go"}', '{"t":"set","mode":{}}', '{"t":"me","name":{"a":1},"skin":"x","look":[1]}', '{"t":"team","team":"9"}', 'x'.repeat(5000)];
  for (let i = 0; i < 400; i++) { if (i % 2) s.b.tell(junk[i % junk.length]); else { const b = new Uint8Array(Math.floor(r() * 80)); for (let k = 0; k < b.length; k++) b[k] = r() * 256; b[0] = 1; s.b.tell(b.buffer); const n = 1 + (i % 5), f = new Uint8Array(10 + n * 14).map(() => r() * 256); f[0] = 1; f[1] = n; f.set([0, 0, i >> 8, i & 255], 2); s.b.tell(f.buffer); } s.lab.run(30); }
  s.lab.run(1000); assert.ok(s.room.live); for (const p of M.players) assert.ok(Number.isFinite(p.x + p.y + p.z + p.hp + p.snow + p.yaw), `${p.id} 状态坏了`); assert.ok(s.a.match.stats.snaps > 100);
});

test('网络很差时（延迟 250、抖动 80、偶尔卡 150 毫秒）仍能玩', () => { const s = begin(pair({ rtt: 250, jitter: 80, spike: 0.03 })); s.lab.run(60000); const m = s.a.match; assert.ok(m.delay <= 0.29); assert.ok(m.pending.length < 60, `积压 ${m.pending.length}`); assert.ok(s.room.members[0].queue.length <= 9); });
