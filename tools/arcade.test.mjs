// 服务器只收到输入。这里固定种子和输入，核对五种计分规则、模拟步数和结算时刻。
import test from 'node:test';
import assert from 'node:assert/strict';
import { arcadeScore, FRAMES, MAX_TAPS, keyboard } from '../js/data/arcade.js';

test('接礼物：每步一个目标位置，跑满 30 秒才能领，包体小于 16 KiB', () => {
  const actions = Array(FRAMES).fill(240);
  assert.ok(Buffer.byteLength(JSON.stringify({ g: 'catch', ticket: 'x'.repeat(64), actions })) < 16384);
  assert.equal(arcadeScore('catch', 42, actions, 30000), 72);
  assert.equal(arcadeScore('catch', 42, actions, 29999), null);
  assert.equal(arcadeScore('catch', 42, actions.slice(1), 30000), null);
  assert.equal(arcadeScore('catch', 42, [...actions, 1], 30000), null);
  for (const x of [-1, 481, 0.5, null, '240']) {
    actions[0] = x;
    assert.equal(arcadeScore('catch', 42, actions, 30000), null);
  }
});

test('敲雪怪：按模拟步重现洞口，重复敲和空洞不能计入输入', () => {
  const score = (a) => arcadeScore('whack', 42, a, 30000);
  assert.equal(score([[32, 4], [66, 4]]), 9);
  assert.equal(score([[32, 4], [66, 4], [165, 6]]), 3);
  assert.equal(score([[32, 4], [33, 4]]), null);
  assert.equal(score([[32, 9]]), null);
  assert.equal(score([[0, 4]]), null);
  assert.equal(score([[FRAMES, 1]]), null);
  assert.equal(arcadeScore('whack', 42, [[32, 4]], 29999), null);
});

test('翻牌：只接受八对完成的记录，计入失误扣分和最后的展示时间', () => {
  const turns = [0, 4, 1, 3, 2, 12, 5, 15, 6, 13, 7, 14, 8, 11, 9, 10].map((i, n) => [500 + n * 500, i]);
  const score = (a, elapsed = 8700) => arcadeScore('cards', 42, a, elapsed);
  assert.equal(score(turns), 104);
  assert.equal(score([[0, 0], [200, 1], ...turns]), 96);
  assert.equal(score(turns, 8699), null);
  assert.equal(score(turns.slice(2)), null);
  assert.equal(score([[0, 0], [200, 0], ...turns]), null);
  assert.equal(score([...turns, [8100, 0], [8300, 4]], 9000), null);
  assert.equal(score(turns.map(([, i]) => [0, i])), null);
});

test('节奏游戏：命中只能算一次，拒绝提前完赛、倒序、超额及越界按键', () => {
  const { duration, notes } = keyboard();
  const score = (a, ms = duration) => arcadeScore('piano', 0, a, ms);
  const first = [Math.round(notes[0].t * 1000), notes[0].k];
  assert.equal(score([first, first]), 2);
  assert.equal(score([first], duration - 1), null);
  assert.equal(score([first, [0, 0]]), null);
  assert.equal(score([[duration + 1, 1]]), null);
  assert.equal(score([[1, 5]]), null);
  assert.equal(score(Array(MAX_TAPS + 1).fill(first)), null);
  assert.equal(score([]), 0);
});

test('飞镖：只有六支，强制投掷间隔、结束动画和本局种子', () => {
  const a = [1000, 2000, 3000, 4000, 5000, 6000];
  assert.equal(arcadeScore('darts', 42, a, 7320), 70);
  assert.equal(arcadeScore('darts', 1, a, 7320), 80);
  assert.equal(arcadeScore('darts', 42, a, 7319), null);
  assert.equal(arcadeScore('darts', 42, a.slice(1), 8000), null);
  assert.equal(arcadeScore('darts', 42, [1500, ...a.slice(1)], 8000), null);
});

test('未知种类、异常时钟和非法操作一律拒绝，不按客户端指定的时长循环', () => {
  assert.equal(arcadeScore('unknown', 1, [], 30000), null);
  for (const t of [NaN, Infinity, -1, '30000', null]) assert.equal(arcadeScore('whack', 1, [], t), null);
  for (const seed of [-1, 2 ** 32, '1', 1.5]) assert.equal(arcadeScore('whack', seed, [], 30000), null);
  for (const actions of [null, {}, '10', [null], [[0]], [[0, 0, 1]], [[1e15, 0]], [[1, 0.5]]]) {
    assert.equal(arcadeScore('whack', 1, actions, 30000), null);
  }
});
