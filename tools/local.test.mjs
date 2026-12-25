// 浏览器单机对局的边界，不需要图形环境。
import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../js/config.js';
import { World } from '../js/sim/world.js';
import { LAYOUT } from '../js/map/layout.js';
import { LocalMatch, playOptions } from '../js/core/local.js';
import { House } from '../js/home/house.js';
import { HomeLink } from '../js/net/home.js';

test('正式站点保留普通参数，调试和时间控制只在本机可用', () => {
  const search = '?dbg&skip=10&speed=2&freeze&auto&cam=1&stay&lang=zh&room=AAAAA';
  for (const hostname of ['example.org', 'localhost.example.org', '127.0.0.1.example.org']) {
    assert.deepEqual([...playOptions({ hostname, search })], [['lang', 'zh'], ['room', 'AAAAA']]);
  }
  for (const hostname of ['localhost', '127.0.0.1', '[::1]']) {
    assert.equal(playOptions({ hostname, search }).get('speed'), '2');
  }
});

test('塔防在两帧之间不能结算伤害，模拟步内正常击倒和发奖，异常后保护仍生效', () => {
  const match = new LocalMatch({ world: new World(LAYOUT), layout: LAYOUT, mode: 'siege', roster: [{ name: 'A', team: 0 }], rules: { countdown: 0 } });
  match.step(TICK); const s = match.siege, p = match.players[0];
  s._start(match.time);
  const q = s.mobs.spawn(0, 0), hp = q.hp, coins = p.sg.coins;
  const cause = { by: 0, src: 'arm', x: q.x, y: q.y, z: q.z };
  const outside = () => {
    assert.equal(s.mobs.hurt(q, hp, cause), 0);
    assert.equal(q.hp, hp); assert.equal(p.sg.ko, 0); assert.equal(p.sg.coins, coins);
  };
  outside();
  const tick = s.tick;
  s.tick = () => { throw new Error('test'); };
  assert.throws(() => match.step(TICK), /test/);
  s.tick = tick; outside();
  s.shells.push({ at: match.time, x: q.x, y: q.y, z: q.z, by: 0, r: 4, dmg: 200 });
  match.step(TICK);
  assert.equal(q.alive, false); assert.equal(p.sg.ko, 1); assert.ok(p.sg.coins > coins);
  assert.equal(match.drain().filter((e) => e.type === 'mobDown' && e.id === q.id).length, 1);
  match.dispose();
});

test('单机开局和结算不发战绩，慢响应不覆盖下一局奖励', async () => {
  const match = { mode: 'ffa' }, calls = [], paid = [];
  const house = Object.create(House.prototype);
  house.game = { match, state: 'match', ui: { home: { paid: (msg) => paid.push(msg) } } };
  house.link = { ensure: async () => true, post: async (k, d) => {
    calls.push([k, d]);
    if (k === 'begin') return { ok: true, ticket: 'test' };
    house.game.match = { mode: 'team' };
    return { ok: true, got: 15 };
  } };
  const pending = house.beginSolo(match); house.game.state = 'results';
  await house.solo(match, pending);
  assert.deepEqual(calls, [['begin', { mode: 'ffa' }], ['solo', { mode: 'ffa', ticket: 'test' }]]);
  assert.deepEqual(paid, []);
});

test('弱网下重开排在上一局结算之后，失败不阻塞后续开局和其他请求', async () => {
  for (const verb of ['game', 'solo']) {
    const link = new HomeLink({ site: false }), calls = [], pending = Promise.withResolvers();
    link._post = async (k) => { calls.push(k); return k === verb ? pending.promise : { ok: true }; };
    const claim = link.post(verb);
    await Promise.resolve();
    const next = link.post('begin');
    await link.post('face');
    assert.deepEqual(calls, [verb, 'face']);
    if (verb === 'game') { pending.resolve({ ok: true }); assert.ok((await claim).ok); }
    else { pending.reject(new Error('test')); await assert.rejects(claim, /test/); }
    assert.ok((await next).ok);
    assert.deepEqual(calls, [verb, 'face', 'begin']);
  }
});
