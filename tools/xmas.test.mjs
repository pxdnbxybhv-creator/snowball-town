// 圣诞特供的规则断言：node --test tools/xmas.test.mjs   （不需要浏览器）
import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK, WEAPONS, XMAS, SLOT_SCYTHE, SLOT_SUPER, SLOT_NADE, armOf } from '../js/config.js';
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

// ---------- 真人捣蛋鬼的大招 ----------
const ultMatch = (id) => {
  const m = new Match({ world: new World(LAYOUT), layout: LAYOUT, mode: 'xmas', roster: xmasTeams(1).map((team, i) => ({ name: 'p' + i, team, bot: i > 0 })), seed: 7 });
  const offered = m.x.ultOfferFor(0); m.x.chooseUlt(0, offered.indexOf(id)); while (m.state === 'countdown') m.step(1 / 60);
  const me = m.players[0], mates = m.players.filter((p) => p.team === 1 && p.id), foe = m.players.find((p) => p.team === 0); m.drain();
  const press = () => { me.cmd.collect = true; m.step(1 / 60); me.cmd.collect = false; m.step(1 / 60); };
  return { m, me, mates, foe, press, offered };
};
test('大招：选捣蛋鬼阵营时三选一，AI 没有大招', () => {
  const { m, me, offered } = ultMatch('rush'); assert.equal(offered.length, 3); assert.equal(me.xs.ult, 'rush'); assert.equal(m.x.ultOfferFor(0), null);
  for (const p of m.players) if (p.bot) assert.equal(p.xs.ult, null);
});
test('大招：南瓜狂奔让全队加速且不会被冻住，冷却中不能再放', () => {
  const { m, me, mates, foe, press } = ultMatch('rush'), v0 = mates.map((q) => m.x.speedMul(q)); press();
  mates.forEach((q, i) => assert.ok(m.x.speedMul(q) > v0[i] * 1.15)); m.x._freeze(mates[0], 2, foe); assert.equal(m.x.frozen(mates[0]), false);
  const n = m.drain().filter((e) => e.type === 'ult').length; press(); assert.equal(n, 1); assert.equal(m.drain().filter((e) => e.type === 'ult').length, 0);
});
test('大招：幽灵迷雾给全队减伤并在远处隐身', () => {
  const { m, mates, foe, press } = ultMatch('ghost'); press(); const q = mates[0]; q.protectUntil = 0; const h = q.hp; m._damage(q, foe, 10, 1, q.x, q.y + 1, q.z, 0, 1, false);
  assert.ok(Math.abs(h - q.hp - 10 * (1 - XMAS.ult.ghost.cut)) < 1e-6); assert.equal(m.x.unseen(q, 12), true); assert.equal(m.x.unseen(q, 3), false); for (let i = 0; i < 60 * 6; i++) m.step(1 / 60); assert.equal(m.x.unseen(q, 12), false);
});
test('大招：南瓜集结把倒下的队友叫到身边，每倒下一次升一级且不超过上限', () => {
  const { m, me, mates, foe, press } = ultMatch('call'); for (const q of mates) m.x.ko(q, foe, 1, false); press();
  for (const q of mates) { assert.equal(q.alive, true); assert.ok(Math.hypot(q.x - me.x, q.z - me.z) < 4); }
  for (let i = 1; i <= 12; i++) { me.alive = true; m.x.ko(me, foe, 1, false); assert.equal(me.xs.ultLv, Math.min(XMAS.ult.max, 1 + i)); }
});
test('大招：真人被感染后可以选', () => {
  const m = new Match({ world: new World(LAYOUT), layout: LAYOUT, mode: 'xmas', roster: xmasTeams(0).map((team, i) => ({ name: 'p' + i, team, bot: i > 0 })), seed: 3 }); while (m.state === 'countdown') m.step(1 / 60);
  const me = m.players[0], g = m.players.find((p) => p.team === 1); assert.equal(m.x.ultOfferFor(0), null);
  for (let i = 0; i < 2; i++) { me.protectUntil = 0; m._damage(me, g, 50, 4, me.x, me.y + 1, me.z, 0, 1, false); } for (let i = 0; i < 130; i++) m.step(1 / 60);
  assert.equal(me.team, 1); assert.equal(m.x.ultOfferFor(0).length, 3);
});

test('大招：多名真人时只有第一个变成捣蛋鬼的有；持有者掉线后轮到下一个变的', () => {
  const make = (side, real) => { const m = new Match({ world: new World(LAYOUT), layout: LAYOUT, mode: 'xmas', roster: xmasTeams(side).map((team, i) => ({ name: 'p' + i, team, bot: !real(team, i) })), seed: 3 }); while (m.state === 'countdown') m.step(1 / 60); return m; };
  const m = make(0, (team) => team === 0), [a, b, c, d] = m.players.filter((p) => p.team === 0), has = (p) => !!m.x.ultOfferFor(p.id) || !!p.xs.ult;
  m.x._infect(a); m.x._infect(b); assert.ok(has(a)); assert.ok(!has(b)); assert.equal(m.x.chooseUlt(b.id, 0), false); assert.equal(m.x.chooseUlt(a.id, 0), true); assert.ok(m.x.ultReady(a)); assert.equal(m.x.castUlt(b), false);
  a.bot = true; assert.ok(!has(b), '早就变了的人不补发'); m.x._infect(c); assert.ok(has(c)); a.bot = false; assert.equal(m.x.ultReady(a), false, '回来后不会变成两份'); m.x._infect(d); assert.ok(!has(d));
  const n = make(1, () => true), first = n.players.filter((p) => n.x.ultOfferFor(p.id)); assert.equal(first.length, 1, '开局几名真人捣蛋鬼也只有一份'); n.x._infect(n.players.find((p) => p.team === 0)); assert.equal(n.players.filter((p) => n.x.ultOfferFor(p.id)).length, 1);
});

// ---------- 榴弹炮（人类副武器） ----------
const NADE = armOf(SLOT_NADE);
/** 0 号拿榴弹炮瞄着地面 (0, z)，打出一发 */
const nadeMatch = (z = -10) => {
  const q = setup(), [h] = q.humans; put(h, 0, 0); h.cmd.yaw = 0; h.cmd.ax = 0; h.cmd.ay = 0; h.cmd.az = z; h.cmd.slot = SLOT_NADE; run(q.m, 0.3); h.cmd.slot = -1;
  return { ...q, h, fire: () => { h.cmd.fire = true; q.m.step(TICK); h.cmd.fire = false; return q.m.drain(); } };
};
test('榴弹炮：人类开局就有，捣蛋鬼、最后一战和其他模式都拿不到', () => {
  const { m, h, ghouls: [g] } = nadeMatch(); assert.equal(h.slot, SLOT_NADE); assert.equal(h.mag[SLOT_NADE], NADE.mag);
  g.cmd.slot = SLOT_NADE; run(m, 0.1); assert.equal(g.slot, SLOT_SCYTHE);
  h.snow = 200; assert.ok(m.canUpgrade(h), '拿着榴弹炮也能升级'); h.cmd.upgrade = true; run(m, 1.2); assert.equal(h.slot, 2);
  const f = new Match({ world: new World(layout), layout, mode: 'ffa', seed: 3, rules: { countdown: 0.001 }, roster: Array.from({ length: 8 }, (_, i) => ({ name: 'P' + i, team: -1, bot: i > 0, skin: i })) }); run(f, 0.1);
  f.players[0].cmd.slot = SLOT_NADE; run(f, 0.2); assert.equal(f.players[0].slot, 0);
  const s = setup(), [last, ...rest] = s.humans; for (const p of rest) infect(s.m, p, s.ghouls[0]); run(s.m, 0.2); assert.equal(last.slot, SLOT_SUPER); last.cmd.slot = SLOT_NADE; run(s.m, 0.2); assert.equal(last.slot, SLOT_SUPER);
});
test('榴弹炮：落在准星附近，出膛 1.5 秒才爆，与预测一致；撞到人不会提前爆', () => {
  for (const z of [-4, -10, -18, -25]) {
    const { m, h, fire } = nadeMatch(z), pts = m.predict(h); fire(); let at = -1, ex = null;
    for (let i = 1; i < 120 && !ex; i++) { m.step(TICK); ex = m.drain().find((e) => e.type === 'explode'); at = i * TICK; }
    assert.ok(ex && ex.kind === 'nade'); assert.ok(Math.abs(at - 1.5) < 0.04, `引信 ${at}`); assert.ok(Math.hypot(ex.x, ex.z - z) < 2.6, `落点差 ${Math.hypot(ex.x, ex.z - z)}`);
    assert.ok(Math.hypot(ex.x - pts.at(-3), ex.z - pts.at(-1)) < 0.25, '预测爆点');
  }
  const { m, ghouls: [g], fire } = nadeMatch(-12); put(g, 0, -5); g.hp = g.xs.hpMax = 99; fire(); const ev = []; for (let i = 0; i < 60; i++) { put(g, 0, -5); m.step(TICK); ev.push(...m.drain()); }
  assert.ok(ev.some((e) => e.type === 'bounce' && e.mat === 'player')); assert.ok(!ev.some((e) => e.type === 'explode')); assert.equal(g.hp, 99);
});
test('榴弹炮：把一群捣蛋鬼推开并炸断飞扑，满血的炸不死，也不伤自己和队友', () => {
  const { m, h, humans: [, ally], ghouls: [a, b], fire } = nadeMatch(-6); put(a, 1, -7); put(b, -1, -7); put(ally, 0, -4.5); const hp = a.hp; fire();
  for (let i = 0; i < 100 && a.hp === hp; i++) { put(a, 1, -7); put(b, -1, -7); put(ally, 0, -4.5); a.xs.pounceUntil = m.time + 1; a.xs.pdx = a.xs.pdz = 0; m.step(TICK); }
  assert.ok(a.hp > 0 && b.hp > 0 && a.hp < hp); assert.ok(hp - a.hp <= NADE.splash); assert.equal(a.xs.pounceUntil, 0); assert.equal(ally.xs.hearts, 2); assert.equal(h.xs.hearts, 2);
  const d0 = Math.hypot(a.x, a.z + 6); run(m, 0.8); assert.ok(Math.hypot(a.x, a.z + 6) > d0 + 2, `推开 ${Math.hypot(a.x, a.z + 6) - d0}`);
});
