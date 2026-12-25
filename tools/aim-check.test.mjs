// 本地构造服务器模拟步与事件，不经过网络。
import test from 'node:test';
import assert from 'node:assert/strict';
import { AimCheck } from '../server/aim-check.js';
import { HostMatch } from '../server/host.js';
import { LAYOUT } from '../js/map/layout.js';
import { World } from '../js/sim/world.js';
import { TICK } from '../js/config.js';

function simulate(slot, ticks, held) {
  const m = new HostMatch({ world: new World(LAYOUT), layout: LAYOUT, mode: 'ffa', roster: [{ name: 'A' }] });
  const p = m.players[0], check = new AimCheck(), signals = [];
  Object.assign(p, { slot, tier: slot, snow: 120 }); m.state = 'playing';
  for (let tick = 0; tick < ticks; tick++) {
    p.cmd.seq = tick + 1; p.cmd.fire = held(tick);
    check.input(tick, p, p.cmd); m.step(TICK);
    const signal = check.events(tick + 1, p.id, m.drain());
    if (signal) signals.push(signal);
  }
  m.dispose();
  return { signals, shots: p.stats.shots, mag: m.magOf(p, slot) };
}

test('实际联机模拟：长按手枪和步枪跨弹匣连射，只按下一次', () => {
  for (const slot of [1, 2]) {
    const { signals, shots, mag } = simulate(slot, 450, tick => tick > 0);
    assert.ok(shots > mag);
    assert.deepEqual(signals, []);
  }
});

test('实际联机模拟：手枪和步枪在弹量、冷却约束下均能采到足够的点按样本', () => {
  for (const [slot, period] of [[1, 16], [2, 9]]) {
    const { signals, shots } = simulate(slot, period * 10, tick => tick % period === 1);
    assert.equal(shots, 10);
    assert.deepEqual(signals, [{ kind: 'rapid-trigger', samples: 10, hits: 0 }]);
  }
});

// 第一步建立视角和按键基线。后续每帧只传当步的输入及其对应事件。
function trace(player = {}) {
  const check = new AimCheck(), signals = [], p = { alive: true, slot: 2, ...player };
  let tick = 0, seq = 0, id = 0;
  function step({ fire = false, yaw = 0, skip = false, gap = false, shoot = false, list = [] } = {}) {
    seq += gap ? 2 : 1;
    if (!skip) check.input(tick, p, { fire, yaw, seq, slot: -1 });
    if (shoot) list = [{ type: 'shoot', p: 0, slot: p.slot, q: seq, id: id++, x: 0, z: 0,
      dx: -Math.sin(yaw), dz: -Math.cos(yaw), ...shoot }, ...list];
    const signal = check.events(++tick, 0, list);
    if (signal) signals.push(signal);
  }
  step();
  return { check, signals, step };
}

function taps({ player, period = () => 9, width = () => 1, shoot = true, count = 12, gap, skip } = {}) {
  const { signals, step } = trace(player);
  for (let i = 0; i < count; i++) {
    step({ fire: true, shoot });
    for (let j = 1; j < period(i); j++) step({ fire: j < width(i), gap: i === gap && j === 1, skip: i === skip && j === 1 });
  }
  return signals;
}

test('只提示连续同周期、同按压时长且每次确实出弹的短点按，每局至多一次', () => {
  assert.deepEqual(taps({ count: 9 }), []);
  assert.deepEqual(taps({ count: 22 }), [{ kind: 'rapid-trigger', samples: 10, hits: 0 }]);
  assert.deepEqual(taps({ player: { slot: 1 }, period: () => 16, width: () => 2 }), [{ kind: 'rapid-trigger', samples: 10, hits: 0 }]);
  for (const opt of [{ period: i => 9 + i % 2 }, { width: i => 1 + i % 2 }, { width: () => 4 },
    { gap: 6 }, { skip: 6 }, { shoot: false }, { shoot: { q: undefined } }, { shoot: { p: 1 } }, { shoot: { more: [[1]] } }]) {
    assert.deepEqual(taps(opt), []);
  }
});

test('蓄力、换弹、死亡、托管、炮位和掌舵期间不计按键', () => {
  for (const player of [{ slot: 0 }, { slot: 3 }, { slot: 6 }, { charging: true }, { reloading: 1 },
    { alive: false }, { bot: true }, { gone: true }, { sg: { gun: 0 } }, { sg: { helm: true } }]) {
    assert.deepEqual(taps({ player }), []);
  }
});

function turns({ siege = false, angle = 1.5, range = 15, targets = 3, count = 8, miss = 0,
  delay = 1, flight = 12, pause = 10, shoot = true, impact = {}, hit = {}, gap = false } = {}) {
  const t = trace();
  for (let id = 0; id < count; id++) {
    const yaw = id % 2 ? -angle : angle, target = id % targets + 1;
    const xyz = { x: -Math.sin(yaw) * range, y: 1, z: -Math.cos(yaw) * range };
    for (let i = 0; i < delay; i++) t.step({ yaw, gap });
    t.step({ yaw, fire: true, shoot });
    for (let i = 1; i < flight; i++) t.step({ yaw });
    const list = [{ type: 'impact', id, slot: 2, owner: 0, mat: 'player', target: siege ? -1 : target,
      mob: siege ? target : -1, ...xyz, ...impact }, { type: 'shieldBreak', p: target }];
    if (id >= miss) list.push({ ...(siege ? { type: 'mobHit', id: target, by: 0, src: 'arm' }
      : { type: 'hit', victim: target, attacker: 0, slot: 2 }), dmg: 10, ...xyz, ...hit });
    t.step({ yaw, list });
    for (let i = 0; i < pause; i++) t.step({ yaw });
  }
  return t;
}

test('突转后多次远距离命中不同目标，关联弹号、操作序号、碰撞和实际伤害', () => {
  assert.deepEqual(turns({ count: 7 }).signals, []);
  assert.deepEqual(turns({ count: 20 }).signals, [{ kind: 'snap-aim', samples: 8, hits: 8 }]);
  assert.deepEqual(turns({ siege: true, miss: 1 }).signals, [{ kind: 'snap-aim', samples: 8, hits: 7 }]);
  for (const opt of [{ miss: 2 }, { impact: { id: 100 } }, { impact: { owner: 1 } }, { hit: { x: 0 } },
    { hit: { dmg: 0 } }, { hit: { victim: 4 } }, { siege: true, hit: { src: 'auto' } }, { shoot: { q: 1 } },
    { shoot: { dx: 0, dz: -1 } }, { delay: 4 }, { gap: true }, { flight: 130 }, { pause: 180 }]) {
    assert.deepEqual(turns(opt).signals, []);
  }
});

test('穿过 ±π、触控微调、贴脸和反复击中同一目标均不提示，长局记录有上限', () => {
  for (const opt of [{ angle: Math.PI - 0.02 }, { angle: 0.015 }, { range: 3 }, { targets: 1, count: 500 }]) {
    const { signals, check } = turns(opt);
    assert.deepEqual(signals, []);
    assert.ok(check.snaps.length <= 8 && check.taps.length <= 10);
  }
});
