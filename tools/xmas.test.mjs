// 圣诞特供的规则断言：node --test tools/xmas.test.mjs   （不需要浏览器）
import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK, WEAPONS, XMAS, SLOT_SCYTHE, SLOT_SUPER, armOf } from '../js/config.js';
import { World } from '../js/sim/world.js';
import { Match } from '../js/sim/game.js';
import { LAYOUT } from '../js/map/layout.js';
import { xmasTeams, HUMAN, GHOUL } from '../js/sim/xmas.js';
import { PERKS, PERK, BRANCHES, ULT_AT } from '../js/data/perks.js';
import { playOne } from './xmas-sim.mjs';

// 平地 + 一堵墙；只测规则，不放 AI
const spawns = [HUMAN, GHOUL].flatMap((side) => Array.from({ length: 6 }, (_, i) => ({ x: i * 3 - 8, z: side ? -26 : 26, yaw: side ? Math.PI : 0, side })));
const layout = { bounds: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 }, heightAt: null, surfaceAt: () => 'snow', spawns, piles: [], pickups: [], props: [],
  colliders: [{ type: 'box', x: 20, z: 0, hx: 3, hz: 0.2, y0: 0, y1: 3, mat: 'wood' }] };
function setup(side = HUMAN, bot = false) {
  const m = new Match({ world: new World(layout), layout, mode: 'xmas', seed: 9, rules: { countdown: 0.001 }, roster: xmasTeams(side).map((team, i) => ({ name: 'P' + i, team, bot: bot || i > 0, skin: i })) });
  m.step(TICK); m.step(TICK); m.drain();
  return { m, x: m.x, humans: m.players.filter((p) => p.team === HUMAN), ghouls: m.players.filter((p) => p.team === GHOUL) };
}
const put = (p, x, z) => { p.x = p.px = x; p.z = p.pz = z; p.y = p.py = 0; p.vx = p.vy = p.vz = 0; p.protectUntil = 0; };
const run = (m, sec) => { const ev = []; for (let i = 0; i < Math.round(sec / TICK); i++) { m.step(TICK); ev.push(...m.drain()); } return ev; };
const hit = (m, v, a, dmg = 10, slot = 1) => { v.protectUntil = 0; return m._damage(v, a, dmg, slot, v.x, v.y + 1, v.z, 0, -1, false); };
const slay = (m, v, a) => { hit(m, v, a, 9999); return m.drain(); };
const infect = (m, v, a) => { a.xs.gloatUntil = 0; while (v.xs.hearts > 0) hit(m, v, a, 1, SLOT_SCYTHE); return run(m, XMAS.turn + 0.1); };
const types = (ev) => ev.map((e) => e.type);

test('规则 1：玩家选任一阵营，开局都是 6 名人类对 4 名捣蛋鬼', () => {
  for (const side of [HUMAN, GHOUL]) {
    const { m, humans, ghouls } = setup(side);
    assert.equal(m.players[0].team, side); assert.equal(humans.length, 6); assert.equal(ghouls.length, 4);
    assert.ok(humans.every((p) => p.slot === 1 && p.snow === 60 && p.xs.hearts === 2));
  }
});

test('规则 2：捣蛋鬼只用近战镰刀，前摇后砍中面前的人，墙后砍不到，不能射击、收集、升级', () => {
  const { m, humans: [h], ghouls: [g] } = setup();
  assert.equal(WEAPONS.length, 4); assert.equal(armOf(SLOT_SCYTHE).id, 'scythe');
  put(g, 0, 0); put(h, 0, -1.8); g.cmd.yaw = 0; g.cmd.fire = true;
  const ev = run(m, 0.4); assert.ok(types(ev).includes('swing') && types(ev).includes('slash')); assert.equal(h.xs.hearts, 1);
  assert.ok(!types(ev).includes('fire')); assert.equal(m.projectiles.length, 0);
  const q = setup(), a = q.ghouls[0], b = q.humans[0]; put(a, 20, 0.8); put(b, 20, -0.8); a.cmd.yaw = 0; a.cmd.fire = true;
  run(q.m, 0.4); assert.equal(b.xs.hearts, 2, '隔墙不受伤');
  a.cmd.fire = false; a.cmd.collect = true; a.cmd.upgrade = true; run(q.m, 1); assert.equal(a.snow, 0); assert.equal(a.tier, 0); assert.equal(a.slot, SLOT_SCYTHE);
});

test('规则 2：飞扑按边沿触发，按住不会连续飞扑', () => {
  const { m, ghouls: [g] } = setup(); put(g, 0, 0); g.xs.pounceCool = 0; g.cmd.yaw = 0; g.cmd.aim = true;
  const ev = run(m, XMAS.pounce.cool + 2); assert.equal(ev.filter((e) => e.type === 'pounce').length, 1);
  assert.ok(g.z < -3, '向前扑出去了');
});

test('规则 3：每次击倒都给三张不同分支的卡，连续击倒会排队；AI 自动选', () => {
  const { m, x, humans: [h], ghouls } = setup();
  const ev = slay(m, ghouls[0], h), of = ev.find((e) => e.type === 'perkOffer');
  assert.equal(of.p, 0); assert.equal(new Set(of.cards.map((c) => PERK[c].b)).size, 3);
  slay(m, ghouls[1], h); assert.equal(h.xs.pending, 2);
  assert.equal(x.choose(0, 7), false); assert.ok(x.choose(0, 1)); assert.equal(h.xs.pending, 1); assert.ok(x.offerFor(0));
  assert.ok(x.choose(0, 0)); assert.equal(h.xs.picked.length, 2); assert.equal(x.offerFor(0), null);
  const q = setup(HUMAN, true); slay(q.m, q.ghouls[0], q.humans[1]); assert.equal(q.humans[1].xs.picked.length, 1);
});

test('规则 3：五个分支各 4 张普通卡 + 1 张终极卡，投满 3 级后必出终极卡', () => {
  assert.equal(BRANCHES.length, 5);
  for (const b of BRANCHES) { const l = PERKS.filter((c) => c.b === b.id); assert.equal(l.filter((c) => !c.ult).length, 4); assert.equal(l.filter((c) => c.ult).length, 1); }
  for (const c of PERKS) assert.ok(c.name && c.en && c.desc && c.den, c.id + ' 两种语言都要有');
  const { x, humans: [h] } = setup();
  for (let b = 0; b < 5; b++) { h.xs.blv[b] = ULT_AT; assert.ok(PERK[x._cardOf(h, b)].ult); }
});

test('规则 4：捣蛋鬼会在远处复活，血量随自己倒下次数线性增加', () => {
  const { m, humans, ghouls: [g] } = setup(), [h] = humans; humans.forEach((p, i) => put(p, i * 2 - 5, 24));
  for (let n = 1; n <= 3; n++) {
    slay(m, g, h); assert.equal(g.alive, false); run(m, XMAS.ghoulRespawn + 0.1);
    assert.ok(g.alive); assert.equal(g.xs.hpMax, XMAS.ghoulHp + XMAS.ghoulStep * n);
    assert.ok(Math.min(...humans.map((p) => Math.hypot(p.x - g.x, p.z - g.z))) >= 16);
  }
});

test('规则 5：人类挨两下后变成捣蛋鬼，第一下后有无敌，能力全部失效', () => {
  const { m, humans: [h, o], ghouls: [g] } = setup(); h.xs.perks = { r_dmg: 2 };
  put(h, 0, 0); hit(m, h, g, 1, SLOT_SCYTHE); assert.equal(h.xs.hearts, 1); assert.equal(h.team, HUMAN);
  assert.equal(m._damage(h, g, 1, SLOT_SCYTHE, 0, 1, 0, 0, -1, false), false, '无敌期间打不中'); assert.equal(h.xs.hearts, 1);
  hit(m, h, g, 1, SLOT_SCYTHE); m.drain(); h.cmd.mz = 1; const x0 = h.x, z0 = h.z; run(m, 1);
  assert.ok(Math.hypot(h.x - x0, h.z - z0) < 0.6, '变身时不能动'); assert.equal(h.team, HUMAN);
  const ev = run(m, XMAS.turn); assert.ok(types(ev).includes('infected')); assert.equal(h.team, GHOUL); assert.equal(h.slot, SLOT_SCYTHE);
  assert.deepEqual(h.xs.perks, {}); assert.ok(m.isEnemy(h, o)); assert.ok(!m.isEnemy(h, g));
});

test('自己的火箭只击退，不扣心', () => { const { m, humans: [h] } = setup(); hit(m, h, h, 80, 3); assert.equal(h.xs.hearts, 2); });

test('规则 6：只剩一人时得到超级武器和血条；守满 60 秒人类胜', () => {
  const { m, x, humans, ghouls: [g] } = setup(), last = humans[5]; let ev = [];
  for (const v of humans.slice(0, 5)) ev.push(...infect(m, v, g));
  assert.equal(x.final.p, last.id); assert.equal(last.slot, SLOT_SUPER); assert.equal(last.hp, XMAS.final.hp); assert.ok(last.hp > 100);
  assert.equal(XMAS.final.time, 60); assert.ok(m.state !== 'over');
  const t = m.timeLeft; ev = run(m, t - 0.5); assert.notEqual(m.state, 'over'); run(m, 1); assert.equal(m.state, 'over'); assert.equal(m.winner, HUMAN);
});

test('规则 6：最后一人被打败则捣蛋鬼胜', () => {
  const { m, humans, ghouls: [g] } = setup();
  for (const v of humans.slice(0, 5)) infect(m, v, g);
  hit(m, humans[5], g, 50); assert.notEqual(m.state, 'over'); hit(m, humans[5], g, 9999); assert.equal(m.state, 'over'); assert.equal(m.winner, GHOUL);
});

test('时间到仍有两名以上人类：人类胜', () => { const { m } = setup(); m.timeLeft = 0.05; run(m, 0.2); assert.equal(m.state, 'over'); assert.equal(m.winner, HUMAN); });

test('真实地图全 AI 整局：能打完、不报错、同种子可复现', () => {
  for (const s of [1, 2]) { const a = playOne(s); assert.deepEqual(a.faults, []); assert.ok(a.winner === HUMAN || a.winner === GHOUL); assert.deepEqual(playOne(s), a); }
  assert.ok(LAYOUT);
});
