// 联机测试：模拟网络上的整套流程。node --test tools/net.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { Lab } from './netlab.mjs';
import { Room } from '../server/room.js';
import { MODES, TICK } from '../js/config.js';
import { emptyCmd } from '../js/sim/game.js';
import { HUMAN, GHOUL } from '../js/sim/xmas.js';
import { PICK } from '../js/net/xmas.js';
import { packInput, readInput, quant, cleanCode, validCode, MAX_LAG, SIM_V, STAT } from '../js/net/proto.js';

const pair = (o = {}) => { const lab = new Lab({ rtt: 80, jitter: 20, seed: 3, ...o }), a = lab.add({ name: '小明', create: true, brain: o.brain ?? 'normal' }); lab.run(300); const b = lab.add({ name: 'Bob', brain: o.brain ?? 'normal' }); lab.run(300); return { lab, a, b, room: lab.room }; };
const begin = (s, mode = 'team', level = 'normal') => { s.a.tell({ t: 'set', mode, level }); s.lab.run(200); s.a.tell({ t: 'go' }); s.lab.run(400); assert.ok(s.room.live, '没有开局'); return s; };

test('协议：操作编码后读回一致，再编码不变；房间号校验', () => {
  const c = { ...emptyCmd(), mx: 0.3, mz: -0.77, yaw: 2.9, pitch: -0.4, ax: 12.34, ay: 1.5, az: -40.2, fire: true, upgrade: true, slot: 2, seq: 7 }, q = quant({ ...c }), again = quant({ ...q }); assert.deepEqual(again, q); assert.ok(Math.abs(q.yaw - 2.9) < 1e-3 && Math.abs(q.az + 40.2) < 0.01 && q.fire && !q.jump && q.slot === 2);
  const l = readInput(packInput([{ ...q, seq: 7 }, { ...q, seq: 8 }], 5)); assert.equal(l.length, 2); assert.equal(l[1].seq, 8); assert.ok(Math.abs(l[0].view - (5 - 1 / 60)) < 1e-4);
  assert.equal(readInput(new ArrayBuffer(3)), null); assert.equal(readInput(new ArrayBuffer(40)), null); assert.equal(cleanCode(' ab-c2 3xx'), 'ABC23'); assert.ok(validCode('ABC23')); assert.ok(!validCode('ABC10'));
});

test('输入：整包通过检查才推进序号，重复包只消费一次', () => {
  const { room, lab, a } = pair(); room.start(lab.t);
  const m = a.conn.member, cmd = (seq) => ({ ...emptyCmd(), seq }), send = (b) => room.message(a.conn, b, lab.t);
  for (const view of [NaN, Infinity, -Infinity]) send(packInput([cmd(1)], view));
  send(packInput([cmd(0xffffffff), cmd(0)], 0));
  const batch = packInput([cmd(1), cmd(2)], 0);
  for (const slot of [-2, 32]) { new DataView(batch).setInt8(batch.byteLength - 1, slot); send(batch); }
  assert.equal(m.got, 0); assert.equal(m.queue.length, 0);
  const good = packInput([cmd(1), cmd(2)], 0);
  send(good); send(good); send(packInput([cmd(2), cmd(3)], 0));
  assert.deepEqual(m.queue.map((q) => q.seq), [1, 2, 3]);
  room._feed(m); room._feed(m); room._feed(m); send(good);
  assert.equal(m.ack, 3); assert.equal(m.queue.length, 0);
});

test('输入：补偿容忍批次抖动，画面时间异常时仍能操作但不能回溯命中', () => {
  const { room, lab, a } = pair(); room.start(lab.t);
  const m = a.conn.member, M = room.match, p = M.players[m.pid]; M.time = 10;
  const lag = (view) => {
    const cmd = { ...emptyCmd(), seq: m.got + 1, mx: 1 };
    room.message(a.conn, packInput([cmd], view), lab.t); room._feed(m);
    assert.equal(p.cmd.seq, cmd.seq); assert.equal(p.cmd.mx, 1); return p.cmd.lag;
  };
  assert.equal(lag(8), 0); assert.equal(lag(9.5), MAX_LAG);
  assert.equal(lag(9.875), 0.125); assert.equal(lag(9.85), 0.125);
  assert.equal(lag(9.7), 0); assert.equal(lag(12), 0);
  assert.equal(lag(9.9375), 0.0625, '错误时间不影响下一条正常操作');
});

test('进房间：版本不符、房间不存在、重名房间、满员都有明确答复；房主离开后换人', () => {
  const lab = new Lab({ seed: 5 }), x = lab.add({ name: 'X' }); lab.run(300); assert.equal(x.refused, 'gone'); const v = lab.add({ name: 'V', create: true, v: 'old' }); lab.run(300); assert.equal(v.refused, 'version');
  const a = lab.add({ name: 'A\u202e<b>很长很长很长很长很长', create: true }); lab.run(300); assert.equal(a.info.code, 'TEST2'); assert.equal([...a.info.list[0].name].length, 12); assert.ok(!a.info.list[0].name.includes('\u202e'));
  const dup = lab.add({ name: 'D', create: true }); lab.run(300); assert.equal(dup.refused, 'taken'); const more = Array.from({ length: 8 }, (_, i) => lab.add({ name: 'P' + i })); lab.run(400); assert.equal(more.filter((c) => c.refused === 'full').length, 1); assert.equal(lab.room.members.length, 8);
  const second = more.find((c) => c.key === lab.room.members[1].key), third = more.find((c) => c.key === lab.room.members[2].key); assert.equal(second.info.host, 0); a.tell({ t: 'bye' }); lab.run(300); assert.equal(second.info.you, second.info.host); third.tell({ t: 'set', mode: 'ffa' }); lab.run(200); assert.equal(lab.room.opts.mode, 'team', '不是房主不能改设置');
  second.tell({ t: 'set', mode: 'nope', level: '__proto__' }); lab.run(200); assert.deepEqual(lab.room.opts, { mode: 'team', level: 'normal' });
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

// 用真实房间和虚拟时钟，手动控制座位上的击倒数，区分真人与电脑各自的战绩。
function scoring() {
  const room = new Room({ code: 'T', rand: () => 0.5 }); let now = 0;
  const join = (name, uid = '') => {
    const c = { uid, send() {}, close(code, why) { this.closed = why; } };
    room.hello(c, { t: 'hi', v: SIM_V, key: 'player-' + name, name, create: !room.made }, now);
    return c;
  };
  const advance = (secs) => { for (let i = 0; i < secs * 10; i++) room.advance(now += 100); };
  const a = join('a', '1000001'), b = join('b'); room.start(now); room.bots.update = () => {};
  const score = (c) => room._scores().find((x) => x.conn === c);
  const play = (c, cmd) => room.message(c, packInput([{ ...emptyCmd(), ...cmd, seq: c.member.got + 1 }], room.match.time, room.id), now);
  return { room, a, b, join, advance, score, play, drop: (c) => room.gone(c, now) };
}

test('计奖：重连保留本人战绩，电脑托管、他人账号、结算等待和下一局不混算', () => {
  const { room, a, join, advance, score, play, drop } = scoring(), p = room.match.players[a.member.pid];
  advance(4); play(a, { mx: 1 }); p.stats.ko = 2; advance(1);
  assert.equal(score(a).active, true); assert.equal(join('a', '1000002').closed, 'bad'); assert.ok(a.member);
  drop(a); assert.equal(score(a), undefined); assert.equal(p.bot, true);
  p.stats.ko += 9; advance(10); assert.equal(join('a').closed, 'bad');
  const back = join('a', '1000001'); assert.equal(back.member.pid, p.id); p.stats.ko += 3; advance(1);
  assert.equal(score(back).kos, 5); assert.equal(score(back).active, true); assert.ok(Math.abs(score(back).secs - 6) <= TICK);
  room.match._end(p.team); const before = score(back).secs; advance(1); assert.equal(score(back).secs, before);
  advance(1); room.start(room.now); assert.equal(score(back).kos, 0); assert.equal(score(back).secs, 0); assert.equal(score(back).active, false);
});

test('计奖：游客可以登录，登录前和顶替座位前的战绩不发给新账号', () => {
  const { room, b, join, advance, score, play } = scoring();
  advance(4); play(b, { jump: true }); room.match.players[b.member.pid].stats.ko = 2; advance(1);
  const guest = join('b'); assert.equal(score(guest).kos, 2); assert.ok(score(guest).active);
  const signed = join('b', '1000002'); assert.equal(score(signed).kos, 0); assert.equal(score(signed).secs, 0); assert.equal(score(signed).active, false);
  for (const p of room.match.players) if (p.bot) p.stats.ko = 8;
  const late = join('c', '1000003'); advance(1);
  assert.equal(score(late).kos, 0); assert.ok(Math.abs(score(late).secs - 1) <= TICK);
});

test('计奖：长期只转镜头、静止和无效选卡不算参战，在场时间仍然累计', () => {
  const { room, a, b, advance, score, play } = scoring(); advance(4);
  for (let i = 0; i < 45; i++) { play(a, { yaw: i }); play(b, {}); advance(1); }
  room.message(a, JSON.stringify({ t: 'pick', c: 'invalid' }), room.now);
  for (const c of [a, b]) { assert.ok(score(c).secs >= 45); assert.equal(score(c).active, false); }
  play(a, { fire: true }); advance(1); assert.equal(score(a).active, true);
});

test('乱发数据不会弄坏房间', () => {
  const s = begin(pair()), r = s.lab.rng, M = s.room.match; const junk = ['', '{', 'null', '[]', '{"t":"go"}', '{"t":"set","mode":{}}', '{"t":"me","name":{"a":1},"skin":"x","look":[1]}', '{"t":"team","team":"9"}', '{"t":"pick","c":"r_ult"}', '{"t":"pick","u":[1]}', 'x'.repeat(5000)];
  for (let i = 0; i < 400; i++) { if (i % 2) s.b.tell(junk[i % junk.length]); else { const b = new Uint8Array(Math.floor(r() * 80)); for (let k = 0; k < b.length; k++) b[k] = r() * 256; b[0] = 1; s.b.tell(b.buffer); const n = 1 + (i % 5), f = new Uint8Array(10 + n * 14).map(() => r() * 256); f[0] = 1; f[1] = n; f.set([0, 0, i >> 8, i & 255], 2); s.b.tell(f.buffer); } s.lab.run(30); }
  s.lab.run(1000); assert.ok(s.room.live); for (const p of M.players) assert.ok(Number.isFinite(p.x + p.y + p.z + p.hp + p.snow + p.yaw), `${p.id} 状态坏了`); assert.ok(s.a.match.stats.snaps > 100);
});

test('网络很差时（延迟 250、抖动 80、偶尔卡 150 毫秒）仍能玩', () => { const s = begin(pair({ rtt: 250, jitter: 80, spike: 0.03 })); s.lab.run(60000); const m = s.a.match; assert.ok(m.delay <= 0.29); assert.ok(m.pending.length < 60, `积压 ${m.pending.length}`); assert.ok(s.room.members[0].queue.length <= 9); });

// ---------- 圣诞特供 ----------
/** 让电脑都站着不动、心和血都满，方便一步步摆局面 */
const still = (s) => { const M = s.room.match; s.room.bots.update = () => {}; let i = 0; for (const p of M.players) { p.protectUntil = 0; if (p.id !== s.a.pid && p.id !== s.b.pid) { p.x = -44 + i++ * 1.6; p.z = -46; p.cmd = emptyCmd(); } } return M; };
const hurt = (M, v, a, dmg = 50, slot = a.team ? 4 : 1) => { v.protectUntil = 0; if (v.team === GHOUL) v.hp = 1; M._damage(v, a, dmg, slot, v.x, v.y + 1, v.z, 0, 1, false); };
const same = (c, M) => { const m = c.match; for (const p of m.players) { const q = M.players[m.map(p.id)]; assert.equal(p.team, q.team, `${p.id} 阵营不一致`); for (const k of ['hearts', 'maxHearts', 'deaths', 'hpMax']) assert.equal(p.xs[k], q.xs[k], `${p.id} ${k} 不一致`); assert.deepEqual({ ...p.xs.perks }, { ...q.xs.perks }); assert.equal(p.xs.caught, q.xs.caught || 0); assert.equal(p.xs.infected > 0, q.xs.infected > 0); } assert.equal(m.x.humans(), M.x.humans()); };

for (const [rtt, team, seed] of [[80, 0, 11], [170, 1, 12]]) test(`圣诞特供整局，往返 ${rtt} 毫秒，${team ? '一人选捣蛋鬼' : '两人都是人类'}：胜负、阵营、心、能力、抓人数两边一致`, () => {
  const s = pair({ rtt, seed }); s.a.tell({ t: 'set', mode: 'xmas' }); s.lab.run(200); if (team) { s.b.tell({ t: 'team', team: 1 }); s.lab.run(200); } begin(s, 'xmas'); const M = s.room.match, A = M.players[s.a.pid], B = M.players[s.b.pid]; let far = 0, n = 0, k = 0; assert.equal(A.team, HUMAN); assert.equal(B.team, team); assert.equal(M.x.humans(), 6); assert.equal(M.players.filter((p) => p.bot).length, 8);
  s.lab.run(480000, () => { if (M.state === 'playing' && ++k % 100 === 0) for (const c of [s.a, s.b]) { const p = c.match.players[0], q = M.players[c.pid]; if (!p.alive || !q.alive) continue; n++; if (Math.hypot(p.x - q.x, p.z - q.z) > 7 * (rtt / 1000 + 0.12) + 1.2) far++; } return s.room.live; }); s.lab.run(800);
  assert.equal(M.state, 'over'); assert.ok(far / n < 0.03, `偏离过大 ${far}/${n}`); for (const c of [s.a, s.b]) { assert.equal(c.match.state, 'over'); assert.equal(c.match.winner, M.winner); same(c, M); assert.ok((c.match.stats.jumps || 0) / M.time < 0.5, `大偏差太多 ${c.match.stats.jumps}`); assert.ok(!c.match.projectiles.some((q) => !Number.isFinite(q.x))); assert.ok(c.events.some((e) => e.type === 'final')); }
  const ults = M.players.filter((p) => p.xs.ult); assert.ok(ults.length <= 1, '大招不止一个'); s.lab.run(300); s.a.tell({ t: 'go' }); s.lab.run(500); assert.ok(s.room.live); assert.equal(s.room.match.x.humans(), 6, '下一局重新分阵营');
});

test('圣诞特供：仅成功选择当前卡牌才算活跃', () => {
  const s = begin(pair({ brain: '' }), 'xmas'), M = still(s), A = M.players[s.a.pid], m = s.a.conn.member;
  s.lab.run(4000); hurt(M, M.players.find((p) => p.team === GHOUL), A);
  const pick = (c) => s.room.message(s.a.conn, JSON.stringify({ t: 'pick', c }), s.lab.t);
  const old = m.act, card = A.xs.offer[0]; assert.ok(old < s.room.n);
  pick('invalid'); assert.equal(m.act, old);
  pick(card); assert.equal(m.act, s.room.n);
  const at = m.act; s.lab.run(200); pick(card); assert.equal(m.act, at);
});

test('圣诞特供：击倒后边打边选，对局不停；选别人的卡、没有的卡都无效；15 秒没选由电脑代选', () => {
  const s = begin(pair({ brain: '' }), 'xmas'), M = still(s), A = M.players[s.a.pid], x = s.a.match.x, gh = M.players.filter((p) => p.team === GHOUL); s.lab.run(4000); hurt(M, gh[0], A); hurt(M, gh[1], A); s.lab.run(300); assert.deepEqual(x.offerFor(0), A.xs.offer); assert.equal(s.a.match.players[0].xs.pending, 2); assert.equal(s.b.match.x.offerFor(0), null, '别人不该看到我的卡');
  const t = M.time, first = A.xs.offer, not = ['r_dmg', 'f_chill', 'b_splash', 'g_heart', 'p_orbit', 'r_ult'].find((c) => !first.includes(c)); s.b.tell({ t: 'pick', c: first[0] }); s.a.tell({ t: 'pick', c: not }); s.a.tell({ t: 'pick', u: 'rush' }); s.lab.run(300); assert.equal(A.xs.picked.length, 0); assert.ok(M.time - t > 0.25, '对局停了');
  assert.ok(x.choose(0, 2)); assert.equal(x.offerFor(0), null, '选完先收起'); s.lab.run(400); assert.equal(A.xs.picked[0], first[2]); assert.equal(s.a.match.players[0].xs.perks[first[2]], 1); assert.equal(s.b.match.players[s.b.match.map(s.a.pid)].xs.perks[first[2]], 1); assert.ok(x.offerFor(0), '第二组没出来'); assert.equal(A.xs.picked.length, 1);
  s.lab.run((PICK - 1) * 1000); assert.equal(A.xs.picked.length, 1); s.lab.run(1500); assert.equal(A.xs.picked.length, 2, '到时间没有代选'); assert.equal(x.offerFor(0), null);
});

test('圣诞特供：只有第一个变成捣蛋鬼的真人有大招；掉线回来还在；对面有真人时大招减弱', () => {
  const s = begin(pair({ brain: '' }), 'xmas'), M = still(s), A = M.players[s.a.pid], B = M.players[s.b.pid], g = M.players.find((p) => p.team === GHOUL); s.lab.run(4000); hurt(M, B, g); hurt(M, B, g); s.lab.run(300); assert.ok(s.b.match.players[0].xs.turnUntil > 0); assert.equal(s.b.match.x.humans(), 5); s.lab.run(2400); assert.equal(B.team, GHOUL); assert.equal(s.b.match.players[0].team, GHOUL); assert.equal(s.a.match.players[s.a.match.map(B.id)].team, GHOUL);
  assert.equal(s.b.match.x.ultOfferFor(0)?.length, 3); assert.ok(s.b.match.x.chooseUlt(0, 1)); s.lab.run(300); assert.equal(B.xs.ult, 'ghost'); assert.equal(s.b.match.players[0].xs.ult, 'ghost'); assert.ok(s.b.match.x.ultReady(s.b.match.players[0])); const weak = M.x.ultOf(B);
  s.b.drive = (c, m) => { m.players[0].cmd.collect = m.seq % 20 === 0; }; s.lab.run(700); s.b.drive = null; assert.ok(B.xs.ultAt > M.time, '大招没放出来'); assert.ok(s.b.events.some((e) => e.type === 'ult' && e.p === 0)); assert.ok(s.a.events.some((e) => e.type === 'ult' && e.p === s.a.match.map(B.id)));
  s.b.drop(); s.lab.run(500); assert.ok(B.bot); s.b.connect(); s.lab.run(600); assert.equal(B.bot, false); assert.equal(s.b.match.players[0].team, GHOUL); assert.equal(s.b.match.players[0].xs.ult, 'ghost'); assert.equal(s.b.match.x.ultOfferFor(0), null); same(s.b, M);
  hurt(M, A, g); hurt(M, A, g); s.lab.run(2800); assert.equal(A.team, GHOUL); assert.equal(s.a.match.x.ultOfferFor(0), null, '第二个变的不该有大招'); assert.equal(A.xs.ultOffer, null); assert.ok(M.x.ultOf(B).cool < weak.cool && M.x.ultOf(B).cut > weak.cut, '对面没有真人后应恢复');
});

test('圣诞特供：没选完的卡掉线后由电脑选；中途进来顶替人类电脑，人类只剩两名时当捣蛋鬼；最后一战状态同步', () => {
  const s = begin(pair({ brain: '' }), 'xmas'), M = still(s), A = M.players[s.a.pid], g = M.players.find((p) => p.team === GHOUL); s.lab.run(4000); hurt(M, g, A); s.lab.run(100); assert.ok(A.xs.offer); s.a.drop(); s.lab.run(300); assert.equal(A.xs.offer, null); assert.equal(A.xs.picked.length, 1); s.a.connect(); s.lab.run(400);
  const c = s.lab.add({ name: 'C', brain: '' }); s.lab.run(500); assert.equal(M.players[c.pid].team, HUMAN); same(c, M); assert.ok(Math.abs(c.match.time - M.time) < 0.5, '中途进来的人时间对不上');
  for (const p of M.players) if (p.team === HUMAN && p.bot) { hurt(M, p, g); hurt(M, p, g); } s.lab.run(2600); hurt(M, M.players[c.pid], g); hurt(M, M.players[c.pid], g); s.lab.run(2600); assert.equal(M.x.humans(), 2); const d = s.lab.add({ name: 'D', brain: '' }); s.lab.run(500); assert.equal(M.players[d.pid].team, GHOUL); assert.equal(d.match.players[0].team, GHOUL); same(d, M);
  const B = M.players[s.b.pid]; hurt(M, B, g); hurt(M, B, g); s.lab.run(400); assert.equal(M.x.final.p, A.id); assert.equal(s.a.match.x.final.p, 0); assert.equal(s.a.match.players[0].slot, 5); assert.equal(s.a.match.players[0].mag[5], Infinity); assert.ok(A.xs.hpMax > 275, '真人捣蛋鬼多，最后一人要更耐打'); assert.ok(Math.abs(s.b.match.players[s.b.match.map(A.id)].hp - A.hp) < 1); const e = s.lab.add({ name: 'E', brain: '' }); s.lab.run(500); assert.equal(e.match.x.final.p, e.match.map(A.id)); assert.ok(e.match.timeLeft < 60 && e.match.timeLeft > 50);
});

test('圣诞特供：多重弹、榴弹、星炮、炮台的弹体两边对得上，不残留', () => {
  const s = begin(pair({ brain: '' }), 'xmas'), M = still(s), A = M.players[s.a.pid]; s.lab.run(4000); A.xs.perks = { r_multi: 2, p_turret: 1 }; s.lab.run(300); Object.assign(A, { x: 0, z: 20, yaw: 0 }); A.y = M.world.floorAt(0, 20, 0.3, 1.2); s.lab.run(300);
  const aim = (slot, fire) => { s.a.drive = (c, m) => { const p = m.players[0], k = p.cmd; k.yaw = 0; k.pitch = 0; k.ax = p.x; k.ay = p.y + 1; k.az = p.z - 14; k.slot = slot; k.fire = fire(m.seq); }; }; aim(1, (q) => q % 30 < 2); s.lab.run(1500); const mine = s.a.events.filter((e) => e.type === 'shoot' && e.p === 0).length, theirs = s.b.events.filter((e) => e.type === 'shoot' && e.p === s.b.match.map(A.id)); assert.ok(mine > 2); assert.ok(theirs.length >= mine - 1); assert.ok(theirs.every((e) => e.more.length === 2));
  aim(6, () => false); s.lab.run(300); aim(6, (q) => q % 60 < 2); let seen = 0, off = 0; s.lab.run(2600, () => { const q = s.a.match.projectiles.find((k) => k.slot === 6), v = s.b.match.projectiles.find((k) => k.slot === 6); if (v && v.sim.t > 0.8) { seen++; const h = s.b.events.find((e) => e.id === v.id); if (!h || !Number.isFinite(v.x)) off++; } return !(q && !Number.isFinite(q.x)); }); assert.ok(seen > 20 && !off); assert.ok(s.b.events.some((e) => e.type === 'explode' && e.kind === undefined || e.type === 'explode'));
  s.a.drive = null; const g = M.players.find((p) => p.team === GHOUL && p.alive); hurt(M, g, A); s.lab.run(400); assert.equal(s.b.match.x.turrets.length, M.x.turrets.length); assert.ok(M.x.turrets.length >= 1); const late = s.lab.add({ name: 'L', brain: '' }); s.lab.run(500); assert.equal(late.match.x.turrets.length, M.x.turrets.length, '中途进来的人看不到炮台'); s.lab.run(9000); for (const c of [s.a, s.b, late]) { assert.equal(c.match.x.turrets.length, 0); assert.equal(c.match.projectiles.length, 0, '弹体残留'); }
});
