// 抢礼物的规则测试：node --test tools/grab.test.mjs   （约 10 秒；不需要浏览器）
import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK, PLAYER, GRAB, MODES, OVERTIME } from '../js/config.js';
import { World } from '../js/sim/world.js';
import { Match } from '../js/sim/game.js';
import { Bots } from '../js/sim/bots.js';
import { Nav } from '../js/sim/nav.js';
import { LAYOUT } from '../js/map/layout.js';

const arena = () => ({
  bounds: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 }, heightAt: null, surfaceAt: () => 'snow', colliders: [],
  spawns: [{ x: -26, z: 20, yaw: 0, side: 0 }, { x: -26, z: 24, yaw: 0, side: 0 }, { x: 26, z: 20, yaw: 0, side: 1 }, { x: 26, z: 24, yaw: 0, side: 1 }], piles: [], pickupSpots: [], destructibles: [], fires: [],
  grab: { bases: [{ x: -24, z: 0, r: 3 }, { x: 24, z: 0, r: 3 }], mid: [{ x: 0, z: 0 }], sides: [] },
});
/** 小场地 2 对 2：0、2 是 0 队，1、3 是 1 队 */
function game(rules = {}) {
  const layout = arena(), world = new World(layout), m = new Match({ world, layout, mode: 'grab', seed: 5, rules: { countdown: 0.001, ...rules }, roster: [0, 1, 0, 1].map((team, i) => ({ name: 'P' + i, team })) });
  m.players.forEach((p, i) => put(p, -20 + i * 13, 15)); run(m, 0.1); return m;
}
const put = (p, x, z) => { p.x = p.px = x; p.z = p.pz = z; p.y = p.py = 0; p.vx = p.vy = p.vz = 0; p.protectUntil = 0; };
const run = (m, sec, fn) => { const ev = []; for (let i = 0; i < Math.round(sec / TICK); i++) { if (fn) fn(i); m.step(TICK); ev.push(...m.drain()); } return ev; };
const of = (ev, type) => ev.filter((e) => e.type === type);
/** 让 p 走到场地中央扛起礼包 */
const take = (m, p) => { const q = m.grab.parcels.find((o) => o.by < 0); put(p, q.x, q.z); const ev = run(m, 0.05); assert.equal(p.parcel, q.id); return ev; };

test('刷新与捡起：场上有礼包，离得最近的人扛起来，一人只能扛一个', () => {
  const m = game(), G = m.grab; assert.equal(G.parcels.length, 1);
  put(m.players[0], 1.0, 0); put(m.players[1], -0.5, 0); const ev = run(m, 0.05);
  assert.equal(m.players[1].parcel, G.parcels[0].id); assert.equal(m.players[0].parcel, -1); assert.equal(of(ev, 'parcelTake').length, 1);
  G._put(0, 0); put(m.players[0], 10, 10); run(m, 0.5); assert.equal(G.parcels.filter((q) => q.by === 1).length, 1, '手上已有一个就不再捡');
});

test('搬运：速度按 GRAB.carry，不能开火、收雪、升级；放下后恢复', () => {
  const m = game(), p = m.players[0]; p.tier = p.slot = 2; p.mag[2] = 30; p.snow = 200; take(m, p);
  p.cmd.mz = 1; run(m, 1); assert.ok(Math.abs(Math.hypot(p.vx, p.vz) - PLAYER.speed * GRAB.carry) < 0.02, '走路速度'); p.cmd.mz = 0;
  p.cmd.collect = p.cmd.upgrade = true; let ev = run(m, 0.5); assert.equal(p.collecting, false); assert.equal(p.upgrading, 0); p.cmd.collect = p.cmd.upgrade = false; run(m, 0.05);
  p.cmd.fire = true; ev = run(m, 0.6); assert.equal(of(ev, 'shoot').length, 0, '按住同一下不会接着开火'); assert.equal(of(ev, 'parcelDrop')[0].why, 'put'); assert.equal(p.parcel, -1);
  p.cmd.fire = false; run(m, 0.05); p.cmd.fire = true; ev = run(m, 0.3); assert.ok(of(ev, 'shoot').length > 0, '松开再按就能开火');
});

test('捡起时正按着开火：要先松开再按才会放下', () => {
  const m = game(), p = m.players[0]; p.cmd.fire = true; run(m, 0.2); take(m, p); run(m, 1); assert.ok(p.parcel >= 0);
  p.cmd.fire = false; run(m, 0.05); p.cmd.fire = true; run(m, 0.05); assert.equal(p.parcel, -1);
});

test('放下的人要走开才能再捡，队友马上能接', () => {
  const m = game(), [a, , b] = m.players; take(m, a); m.grab.drop(a, 'put'); run(m, 2); assert.equal(a.parcel, -1);
  put(a, 5, 0); run(m, 0.05); put(a, 0.5, 0); run(m, 0.05); assert.ok(a.parcel >= 0, '走开再回来可以捡');
  m.grab.drop(a, 'put'); put(b, 0.5, 0.5); run(m, GRAB.lock + 0.1); assert.ok(b.parcel >= 0, '队友接手');
});

test('掉落：累计伤害到了才脱手，隔久了重新累计，护盾挡下的不算，倒下一定掉', () => {
  const m = game(), [a, e] = m.players, hit = (d) => m._damage(a, e, d, 1, a.x, 1, a.z, 1, 0, false); take(m, a);
  hit(GRAB.drop - 5); assert.ok(a.parcel >= 0); a.hp = 100; run(m, GRAB.forget + 0.2); hit(GRAB.drop - 5); assert.ok(a.parcel >= 0, '重新累计'); hit(6); assert.equal(a.parcel, -1); assert.equal(e.stats.strips, 1);
  assert.equal(of(m.drain(), 'parcelDrop')[0].why, 'hit');
  put(a, 6, 0); a.hp = 100; run(m, GRAB.lock + 0.1); take(m, a); a.shield = 50; hit(50); assert.ok(a.parcel >= 0, '护盾挡下的不算'); hit(200); assert.equal(a.alive, false); assert.equal(a.parcel, -1);
  const d = of(m.drain(), 'parcelDrop'); assert.equal(d[0].why, 'ko'); assert.equal(d[0].by, e.id); assert.equal(m.teamScore[1], 0, '击倒不计分');
});

test('送达：只有自己的基地算分，得到雪；敌人的基地不算', () => {
  const m = game(), p = m.players[0]; take(m, p); put(p, 24, 0); run(m, 0.1); assert.deepEqual(m.teamScore, [0, 0]);
  const snow = p.snow; put(p, -24, 0); const ev = run(m, 0.05); assert.deepEqual(m.teamScore, [1, 0]); assert.equal(p.stats.gifts, 1); assert.equal(p.parcel, -1); assert.equal(p.snow, snow + GRAB.snow);
  assert.equal(of(ev, 'deliver')[0].score, 1); assert.equal(m.ranking()[0], p); run(m, GRAB.gap + 0.1); assert.equal(m.grab.parcels.length, 1, '过一会儿再刷新');
});

test('没人捡的礼包会收走，再刷一个新的', () => {
  const m = game(), p = m.players[0]; take(m, p); put(p, 10, 10); run(m, 0.05); m.grab.drop(p, 'put'); put(p, -20, 15); const ev = run(m, GRAB.idle + GRAB.gap + 1); assert.equal(of(ev, 'parcelGone').length, 1); assert.ok(m.grab.parcels.some((q) => q.home && q.x === 0));
});

test('胜负：先到目标件数、到时比件数、平局加时先送到者胜、加时仍平', () => {
  let m = game({ target: 1 }); take(m, m.players[1]); put(m.players[1], 24, 0); run(m, 0.05); assert.equal(m.state, 'over'); assert.equal(m.winner, 1);
  m = game({ time: 1 }); m.teamScore[0] = 2; run(m, 1.1); assert.equal(m.winner, 0);
  m = game({ time: 1 }); run(m, 1.1); assert.equal(m.overtime, true); take(m, m.players[0]); put(m.players[0], -24, 0); run(m, 0.05); assert.equal(m.winner, 0);
  m = game({ time: 1 }); run(m, OVERTIME + 1.2); assert.equal(m.state, 'over'); assert.equal(m.winner, -1);
});

test('小镇：基地与刷新点可达、不在碰撞体里，两队到中线一样远、到两侧左右对称', () => {
  const w = new World(LAYOUT), nav = Nav.for(w), G = LAYOUT.grab, fl = (s) => w.floorAt(s.x, s.z, 0.3, w.heightAt(s.x, s.z) + 0.6);
  const len = (a, b) => { const P = nav.find(a.x, fl(a), a.z, b.x, fl(b), b.z, {}); assert.ok(P, `走不到 ${a.x},${a.z}`); let s = 0; for (let i = 3; i < P.length; i += 3) s += Math.hypot(P[i] - P[i - 3], P[i + 2] - P[i - 1]); return s; };
  for (const s of [...G.bases, ...G.mid, ...G.sides, ...G.sides.map((q) => ({ x: -q.x, z: q.z }))]) assert.ok(w.fits(s.x, s.z, PLAYER.radius, fl(s), PLAYER.height), `${s.x},${s.z} 站不下`);
  for (const s of G.mid) { const a = len(s, G.bases[0]), b = len(s, G.bases[1]); assert.ok(Math.abs(a - b) < 1.5, `中线 z=${s.z}：${a.toFixed(1)} / ${b.toFixed(1)}`); }
  for (const s of G.sides) { const a = len({ x: -s.x, z: s.z }, G.bases[0]), b = len(s, G.bases[1]); assert.ok(Math.abs(a - b) < 3, `两侧 ${s.x},${s.z}：${a.toFixed(1)} / ${b.toFixed(1)}`); }
});

test('整局模拟：无 NaN、不越界、有人送达、每次都从自己那边重生、可复现', () => {
  const play = () => {
    const w = new World(LAYOUT), n = MODES.grab.players, m = new Match({ world: w, layout: LAYOUT, mode: 'grab', seed: 77, roster: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, team: i % 2, bot: true })) }), b = new Bots(m, 'normal', 78), log = [], held = new Set();
    for (let k = 0; k < (MODES.grab.time + 70) / TICK && m.state !== 'over'; k++) {
      b.update(TICK); m.step(TICK);
      for (const e of m.drain()) { if (e.type === 'deliver') log.push(e.t.toFixed(3) + ':' + e.p); if (e.type === 'spawn') assert.ok((m.players[e.p].x < 0) === (m.players[e.p].team === 0)); if (e.type === 'parcelTake') held.add(e.p); if (e.type === 'parcelDrop' || e.type === 'deliver') held.delete(e.p); if (e.type === 'shoot' || e.type === 'throw') assert.ok(!held.has(e.p), '扛着礼包开了火'); }
      if (k % 30 === 0) for (const p of m.players) { assert.ok(Number.isFinite(p.x + p.y + p.z + p.hp + p.snow)); assert.ok(p.x >= LAYOUT.bounds.minX && p.x <= LAYOUT.bounds.maxX); }
      assert.ok(m.grab.parcels.length <= GRAB.max); for (const q of m.grab.parcels) if (q.by >= 0) assert.equal(m.players[q.by].parcel, q.id);
    }
    assert.equal(m.state, 'over'); return { log, score: [...m.teamScore] };
  };
  const a = play(), b = play(); assert.deepEqual(a, b); assert.ok(a.log.length >= 6, `只送到 ${a.log.length} 件`);
});
