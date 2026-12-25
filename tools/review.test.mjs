// 联机复核只在服务器本地观察。模拟输入全部在测试进程内，不连接线上服务。
import test from 'node:test';
import assert from 'node:assert/strict';
import { Home } from '../server/home.js';
import { Room } from '../server/room.js';
import { MatchReview } from '../server/review.js';
import { Participation, synchronized } from '../server/participation.js';
import { PAY } from '../js/data/home.js';
import { SIM_V } from '../js/net/proto.js';
import { emptyCmd } from '../js/sim/game.js';

const member = (pid, uid) => ({ pid, uid, conn: {}, credit: { active: true } });
function table() {
  const log = [], review = new MatchReview('team', e => log.push(e));
  const M = { state: 'playing', players: [] }, members = [];
  for (let i = 0; i < 3; i++) {
    const m = member(i, String(1000001 + i));
    const p = { alive: true, stats: { hits: 0 }, cmd: emptyCmd() };
    M.players.push(p); members.push(m); review.connect(m, p);
  }
  const input = (n, m, cmd) => review.input(n, m, M, M.players[m.pid], cmd && { ...emptyCmd(), ...cmd, seq: n + 1 });
  return { M, review, log, members, input };
}

test('重复操作需要多个完整周期。服务器每席位每种只标一次，重连不重复写，换账号不继承', () => {
  const { review, input, members: [m], M, log } = table();
  const cycle = n => input(n * 90, m, [{ mx: 1 }, { mz: -1 }, { jump: true }][n % 3]);
  for (let i = 0; i < 14; i++) cycle(i);
  assert.deepEqual(log, []);
  for (let i = 14; i < 40; i++) cycle(i);
  review.connect(m, M.players[0]); cycle(40);
  assert.equal(log.length, 1);
  const { at, ...entry } = log[0]; assert.ok(Number.isFinite(at));
  assert.deepEqual(entry, { uid: m.uid, mode: 'team', kind: 'input-loop', samples: 15 });
  m.credit = { active: true }; m.uid = '1000009'; review.connect(m, M.players[0]); cycle(41);
  assert.equal(log.length, 1);
});

test('多人标记只匹配长时间同步、视角和按键均有变化的两名独立账号', () => {
  for (const variant of ['match', 'guest', 'same', 'late', 'turn', 'simple']) {
    const { review, input, members, log } = table(), [a, b, c] = members;
    if (variant === 'guest') b.uid = '';
    if (variant === 'same') b.uid = a.uid;
    for (let n = 0; n < 28; n++) {
      const cmd = { mx: (n % 3) - 1, mz: 1, yaw: variant === 'simple' ? 0 : (n % 16) / 4 - 2 };
      input(n * 60, a, cmd);
      input(n * 60 + (variant === 'late' ? 20 : 3), b, variant === 'turn' ? { ...cmd, yaw: cmd.yaw + 0.1 } : cmd);
      input(n * 60, c, { mx: 1, yaw: cmd.yaw });
    }
    review.finish(members);
    const flags = log.filter(e => e.kind === 'synchronized');
    assert.equal(flags.length, variant === 'match' ? 1 : 0, variant);
    if (flags.length) assert.deepEqual([flags[0].uid, flags[0].peer].sort(), [a.uid, b.uid]);
  }
});

test('复核不要求频繁换键。排除备战、倒地和冻结，认可能操作的炮位、指挥与有效订单', () => {
  const { review, input, M, members, log } = table(), [a, b, c] = members;
  for (const p of M.players) p.sg = { gun: -1, helm: false };
  M.players[0].sg.gun = 0; M.players[1].sg.helm = true;
  M.siege = { phase: 'build', spin: 0.2, guns: [{ on: true }] };
  for (let n = 0; n < 3000; n++) input(n, c, null);
  M.siege.phase = 'fight';
  M.players[2].alive = false;
  for (let n = 3000; n < 6000; n++) input(n, c, null);
  M.players[2].alive = true;
  M.x = { locked: () => true };
  for (let n = 6000; n < 9000; n++) input(n, c, null);
  M.x = null;
  for (let n = 9000; n < 12000; n++) {
    input(n, a, { fire: true }); input(n, b, { mx: 1 }); input(n, c, null);
    if (n % 600 === 0) review.order(c, { k: 'fund' });
  }
  review.finish(members);
  assert.deepEqual(log, []);
});

test('同一人反复击倒低参与账号才提示复核，互有击倒、托管和不同对手不计', () => {
  for (const variant of ['one', 'both', 'bot', 'different', 'active']) {
    const { review, input, M, members, log } = table(), [a, b, c] = members;
    for (let t = 0; t < 3000; t++) {
      input(t, a, { mx: 1, yaw: t / 600 }); input(t, b, variant === 'active' ? { mx: 1, yaw: t / 600 } : null);
    }
    if (variant === 'bot') b.conn = null;
    const ko = (attacker, victim) => review.events(3001, members, M, [{ type: 'ko', attacker: attacker.pid, victim: victim.pid }]);
    for (let i = 0; i < 4; i++) ko(a, b);
    if (variant === 'both') ko(b, a);
    if (variant === 'different') { ko(a, c); ko(a, c); }
    b.conn = {};
    review.finish(members);
    const flags = log.filter(e => e.kind === 'one-sided');
    assert.equal(flags.length, variant === 'one' ? 1 : 0, variant);
    if (flags.length) assert.deepEqual([flags[0].uid, flags[0].peer, flags[0].knockouts], [a.uid, b.uid, 4]);
  }
});

test('长局操作摘要有固定上限，镜头或长按单独不能构成同步操作', () => {
  const p = new Participation();
  for (let i = 0; i < 4000; i++) p.input(i * 15, { ...emptyCmd(), fire: true, yaw: i % 2 }, {});
  assert.equal(p.trace.length, 128);
  assert.equal(p.loop, 0);
  assert.equal(synchronized(p.trace, p.trace), false);
});

test('真实房间低参与仍按原规则发奖，标记不进入网络、结算或家园存档，日志出错也不影响游戏', async () => {
  const store = { ok: true, recs: new Map(), commit: async () => true };
  const home = new Home({ store }), lines = [], flags = [], users = [];
  let scores;
  const room = new Room({ code: 'TEST2', report(e) { flags.push(e); throw Error('日志不可用'); }, done(list) {
    scores = list; home.matchDone(list.map(x => ({ ...x, uid: x.conn.uid })));
  } });
  for (let i = 0; i < 2; i++) {
    const { token } = await home.call('start', { name: 'Player' + i }, null, 'test');
    const r = home.who(token), c = { uid: r.u, send(data) { if (typeof data === 'string') lines.push(data); }, close() { assert.fail('不应踢人'); } };
    room.hello(c, { t: 'hi', key: 'session-' + i, v: SIM_V, create: i === 0 }, 0);
    users.push(r);
  }
  room.start(0); room.bots.update = () => {};
  let now = 0;
  const run = seconds => { for (let n = 0; n < seconds * 10; n++) room.advance(now += 100); };
  run(4);
  for (const m of room.members) m.queue.push({ ...emptyCmd(), jump: true, seq: 1, view: room.match.time });
  run(50);
  room.match._end(room.match.players[0].team); run(2);
  assert.equal(room.live, false); assert.equal(room.review, null);
  assert.deepEqual(flags.map(e => e.kind), ['low-activity', 'low-activity']);
  assert.deepEqual(flags.map(e => e.uid), users.map(r => r.u));
  assert.ok(scores.every(x => x.active && x.secs >= 45));
  users.forEach((r, i) => {
    const x = scores[i];
    assert.equal(r.day.online, PAY.online.play + (x.won ? PAY.online.win : 0) + PAY.online.ko * x.kos);
    assert.deepEqual(Object.keys(x).sort(), ['active', 'conn', 'key', 'kos', 'secs', 'won']);
  });
  assert.doesNotMatch(JSON.stringify([users, lines]), /low-activity|fair-play|snap-aim|rapid-trigger|input-loop|synchronized|one-sided/);
});

test('统计异常时只停用本局观察，玩家输入和结算仍然生效，下一局重新开启', (t) => {
  const errors = t.mock.method(console, 'error', () => {});
  let scores;
  const room = new Room({ code: 'TEST2', done(list) { scores = list; } });
  const c = { uid: '1000001', send() {}, close() { assert.fail('不应踢人'); } };
  room.hello(c, { t: 'hi', key: 'player-1', v: SIM_V, create: true }, 0);
  room.start(0);
  room.review.input = () => { throw new Error('测试错误'); };
  c.member.queue.push({ ...emptyCmd(), seq: 1, view: 0 });
  room.advance(100);
  assert.equal(c.member.ack, 1); assert.equal(room.review, null);
  assert.equal(errors.mock.callCount(), 1);
  room.match._end(0);
  for (let n = 2; n <= 20; n++) room.advance(n * 100);
  assert.equal(scores.length, 1); assert.equal(scores[0].conn, c);
  room.start(2100); assert.ok(room.review); room.stop();
});

test('高频短循环也需持续足够长的时间。视角相同但节奏有变化的普通操作不标记', () => {
  for (const jitter of [false, true]) {
    const { input, members: [m], log } = table();
    let t = 0;
    for (let n = 0; n < 100; n++) {
      input(t, m, [{ mx: 1 }, { mz: 1 }, { jump: true }][n % 3]);
      if (t < 1080) assert.deepEqual(log, []);
      t += 15 + (jitter ? n % 13 : 0);
    }
    assert.deepEqual(log.map(e => e.kind), jitter ? [] : ['input-loop']);
  }
});

test('默认后台日志使用独立前缀，游客没有 UID，输入和连接信息不会写入', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const review = new MatchReview('team'), m = member(0, '');
  const p = { alive: true, stats: { hits: 0 } };
  m.key = 'private-key'; m.name = 'private-name'; m.conn.ip = 'private-network';
  review.connect(m, p);
  for (let i = 0; i < 2700; i++) review.input(i, m, { state: 'playing' }, p, i ? null : { ...emptyCmd(), mx: 1 });
  review.finish([m]); review.finish([m]);
  assert.equal(warn.mock.callCount(), 1);
  const [prefix, line] = warn.mock.calls[0].arguments;
  assert.equal(prefix, '[fair-play]');
  const { at, ...entry } = JSON.parse(line);
  assert.ok(Number.isFinite(at));
  assert.deepEqual(entry, { uid: null, mode: 'team', kind: 'low-activity', seconds: 45, covered: 12 });
});
