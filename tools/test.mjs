// 快速断言：node --test tools/test.mjs   （约 10 秒；不需要浏览器）
import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK, PLAYER, WEAPONS, SNOW, PICKUPS, MODES, DIFFICULTY, NIGHTMARE_WINS, nightmareOpen } from '../js/config.js';
import { World } from '../js/sim/world.js';
import { Match } from '../js/sim/game.js';
import { Bots } from '../js/sim/bots.js';
import { Nav } from '../js/sim/nav.js';
import { LAYOUT } from '../js/map/layout.js';

// ---------- 小型测试场地：平台、台阶、窄门、屋顶、雪墙 ----------
const box = (x, z, hx, hz, y0, y1, o = {}) => ({ type: 'box', x, z, hx, hz, y0, y1, mat: 'wood', ...o });
const arena = (o = {}) => ({
  bounds: { minX: -30, maxX: 30, minZ: -30, maxZ: 30 }, heightAt: null, surfaceAt: (x) => (x > 20 ? 'road' : 'snow'),
  colliders: [], spawns: [{ x: 0, z: 24, yaw: 0, side: 0 }, { x: 3, z: 24, yaw: 0, side: 0 }, { x: 0, z: -24, yaw: Math.PI, side: 1 }, { x: 3, z: -24, yaw: Math.PI, side: 1 }], piles: [], pickupSpots: [], destructibles: [], fires: [], ...o,
});
function duel(o = {}, mode = 'ffa', rules = {}) {
  const layout = arena(o), world = new World(layout);
  const m = new Match({ world, layout, mode, seed: 5, rules: { countdown: 0.001, ...rules }, roster: [{ name: 'a', team: 0 }, { name: 'b', team: 1 }] });
  m.step(TICK); m.step(TICK); m.drain(); return { m, a: m.players[0], b: m.players[1], world };
}
const put = (p, x, z, y = 0) => { p.x = p.px = x; p.z = p.pz = z; p.y = p.py = y; p.vx = p.vy = p.vz = 0; p.protectUntil = 0; };
const face = (p, o, y = 0.9) => { const c = p.cmd; c.yaw = Math.atan2(p.x - o.x, p.z - o.z); c.ax = o.x; c.ay = o.y + y; c.az = o.z; };
const run = (m, sec, fn) => { const ev = []; for (let i = 0; i < Math.round(sec / TICK); i++) { if (fn) fn(i); m.step(TICK); ev.push(...m.drain()); } return ev; };
const arm = (p, tier, snow = 100) => { p.tier = p.slot = tier; p.snow = snow; for (let i = 1; i <= tier; i++) p.mag[i] = WEAPONS[i].mag; };
const near = (a, b, e, msg) => assert.ok(Math.abs(a - b) <= e, `${msg || ''} 期望 ${b}±${e}，实际 ${a}`);

test('移动：被墙挡住、贴墙滑动、能上矮台阶、上不了高台、不出界', () => {
  const w = new World(arena({ colliders: [box(0, -5, 6, 0.3, 0, 3), box(10, -5, 2, 2, 0, 0.4), box(-15, -5, 2, 2, 0, 0.7)] }));
  const go = (x, z, vx, vz, sec) => { const b = { x, y: 0, z, vx, vy: 0, vz, grounded: true, landed: 0 }; for (let i = 0; i < sec / TICK; i++) { b.vx = vx; b.vz = vz; w.move(b, TICK, PLAYER.radius, PLAYER.height, PLAYER.step, PLAYER.gravity); } return b; };
  const a = go(0, 0, 0, -6, 2); near(a.z, -5 + 0.3 + PLAYER.radius, 0.02, '停在墙前');
  const s = go(0, 0, 3, -6, 1.2); near(s.z, -5 + 0.3 + PLAYER.radius, 0.02, '滑动时不穿墙'); near(s.x, 3.6, 0.1, '沿墙滑动');
  near(go(10, 0, 0, -5, 1).y, 0.4, 0.001, '迈上台阶'); near(go(-15, 0, 0, -5, 1).y, 0, 0.001, '迈不上 0.7 m');
  const o = go(0, 5, 0, 20, 4); near(o.z, 30 - PLAYER.radius, 0.001, '边界');
  const j = { x: -15, y: 0, z: -2.4, vx: 0, vy: PLAYER.jump, vz: -4, grounded: false, landed: 0 }; for (let i = 0; i < 60; i++) { j.vz = -4; w.move(j, TICK, PLAYER.radius, PLAYER.height, PLAYER.step, PLAYER.gravity); } near(j.y, 0.7, 0.001, '跳得上 0.7 m');
});

test('移动：朝上坡起跳不会钻进地里', () => {
  const { m, a, world } = duel({ heightAt: (x) => Math.max(0, x) * 0.5 }); put(a, 0, 0); a.cmd.yaw = -Math.PI / 2; a.cmd.mz = 1; a.speedUntil = 99;
  run(m, 3, (i) => { a.cmd.jump = i % 40 === 5; assert.ok(a.y >= world.heightAt(a.x, a.z) - 1e-6, `y=${a.y}`); }); assert.ok(a.x > 10);
});

test('弹道：各武器在不同距离都能命中准星处的人', () => {
  for (const [slot, dists] of [[0, [4, 10, 18, 24]], [1, [3, 12, 25, 45]], [2, [3, 15, 30, 50]], [3, [7, 18, 35, 50]]]) for (const d of dists) {
    const { m, a, b } = duel(); arm(a, slot); put(a, -20, 0); put(b, -20 + d, 0); const q = { ...WEAPONS[slot] }; let hit = null;
    m.rng = () => 0; // 去掉散布
    const n = Math.round((WEAPONS[0].chargeTime + 0.05) / TICK);
    for (let i = 0; i < 260 && !hit; i++) { face(a, b); a.cmd.fire = slot ? i === 2 : i < n; m.step(TICK); hit = m.drain().find((e) => e.type === 'hit'); }
    assert.ok(hit && hit.victim === 1, `${q.name} ${d} m 未命中`);
    assert.ok(a.stats.shots === 1 && a.stats.hits === 1, '命中次数按弹体计');
  }
});

test('弹道：满蓄力爆头伤害、墙后打不到', () => {
  const { m, a, b } = duel(); put(a, 0, 0); put(b, 10, 0);
  let e = run(m, 2, (i) => { face(a, b, 1.35); a.cmd.fire = i < 70; }).find((x) => x.type === 'hit'); assert.ok(e.head); near(e.dmg, WEAPONS[0].dmgMax * WEAPONS[0].headMul, 0.01);
  const w = duel({ colliders: [box(5, 0, 0.2, 3, 0, 3)] }); arm(w.a, 2); put(w.a, 0, 0); put(w.b, 10, 0);
  e = run(w.m, 2, () => { face(w.a, w.b); w.a.cmd.fire = true; }); assert.ok(!e.some((x) => x.type === 'hit')); assert.ok(e.some((x) => x.type === 'impact' && x.mat === 'wood'));
});

test('准星点在身后或无效时按视线方向出手', () => {
  const { m, a } = duel(); arm(a, 1); put(a, 0, 0); a.cmd.yaw = 0; a.cmd.pitch = 0; a.cmd.ax = 0; a.cmd.ay = 1; a.cmd.az = 5; a.cmd.fire = true;
  let e = run(m, 0.05).find((x) => x.type === 'shoot'); assert.ok(e.dz < -0.9);
  a.cool = 0; a.cmd.ax = NaN; e = run(m, 0.05).find((x) => x.type === 'shoot'); assert.ok(e.dz < -0.9);
});

test('收集与升级：雪量守恒，逐级升级，雪堆会耗尽并回长', () => {
  const { m, a } = duel({ piles: [{ x: 10, z: 0, r: 1.3, amount: 60 }] }); put(a, 0, 0); a.cmd.collect = true;
  let e = run(m, 2); near(a.snow, SNOW.ground * 2, 0.5); assert.equal(e.filter((x) => x.type === 'collectStart').length, 1);
  put(a, 11.5, 0); a.snow = 0; run(m, 60 / SNOW.pile); assert.ok(m.piles[0].amount < 12); near(a.snow, 60, 3);
  a.cmd.collect = false; e = run(m, 0.05); assert.equal(e.filter((x) => x.type === 'collectStop').length, 1);
  for (let t = 1; t <= 3; t++) { a.snow = WEAPONS[t].cost + 5; a.cmd.upgrade = true; e = run(m, SNOW.upgradeTime + 0.1); a.cmd.upgrade = false; run(m, 0.05); assert.equal(a.tier, t); assert.equal(a.slot, t); near(a.snow, 5, 1e-6); assert.equal(a.mag[t], WEAPONS[t].mag); assert.ok(e.some((x) => x.type === 'upgrade' && x.tier === t)); }
  a.snow = 150; a.cmd.upgrade = true; run(m, 1); assert.equal(a.tier, 3); near(a.snow, 150, 1e-6);
});

test('收集：非雪地失败、起跳和升级会正常结束收集、蓄力中按收集先扔出去', () => {
  const { m, a } = duel(); put(a, 25, 0); a.cmd.collect = true; let e = run(m, 0.2); assert.deepEqual(e.filter((x) => x.type === 'collectFail').map((x) => x.reason), ['surface']);
  a.cmd.collect = false; put(a, 0, 0); run(m, 0.05); a.cmd.collect = true; run(m, 0.2); a.cmd.jump = true; e = run(m, 0.05); assert.equal(e.filter((x) => x.type === 'collectStop').length, 1);
  a.cmd.jump = false; a.cmd.collect = false; run(m, 1); a.snow = 60; a.cmd.collect = true; run(m, 0.2); a.cmd.upgrade = true; e = run(m, 0.05); assert.equal(e.filter((x) => x.type === 'collectStop').length, 1);
  const q = duel(); put(q.a, 0, 0); face(q.a, { x: 0, y: 0, z: -9 }); q.a.cmd.fire = true; run(q.m, 0.5); q.a.cmd.fire = false; q.a.cmd.collect = true; e = run(q.m, 0.1); assert.ok(e.some((x) => x.type === 'throw')); assert.ok(q.a.collecting);
});

test('升级被打断不扣雪', () => {
  const { m, a, b } = duel(); put(a, 0, 0); put(b, 8, 0); a.snow = 50; a.cmd.upgrade = true; run(m, 0.3); assert.ok(a.upgrading > 0);
  m._damage(a, b, 10, 1, 0, 1, 0, 1, 0, false); const e = run(m, 1.5); assert.equal(a.tier, 0); near(a.snow, 50, 1e-6); assert.ok(e.some((x) => x.type === 'upgradeCancel'));
});

test('装填：按雪量补弹、雪不够装一部分、没雪自动换徒手、攒雪后自动换回', () => {
  const { m, a } = duel(); put(a, 0, 0); arm(a, 1, 5); a.mag[1] = 0; let e = run(m, WEAPONS[1].reload + 0.1); assert.equal(a.mag[1], 5); near(a.snow, 0, 1e-6); assert.ok(e.some((x) => x.type === 'reloadStart') && e.some((x) => x.type === 'reloadEnd'));
  a.mag[1] = 0; e = run(m, 0.1); assert.equal(a.slot, 0); assert.ok(e.some((x) => x.type === 'dry'));
  a.cmd.collect = true; run(m, 1.5); a.cmd.collect = false; run(m, 0.1); assert.equal(a.slot, 1); run(m, WEAPONS[1].reload + 0.1); assert.ok(a.mag[1] > 0);
  arm(a, 3, 100); a.mag[3] = 0; run(m, WEAPONS[3].reload + 0.1); assert.equal(a.mag[3], WEAPONS[3].mag); near(a.snow, 100 - WEAPONS[3].mag * WEAPONS[3].snowPerRound, 1e-6);
  arm(a, 2, 50); a.mag[2] = 3; a.cmd.slot = 1; a.cmd.reload = true; m.step(TICK); assert.equal(a.slot, 1); assert.equal(a.reloading, 0, '满弹匣不应因切枪进入装填');
});

test('倒下：掉一级、保留部分雪、掉落雪包可捡、重生保护与残留按键', () => {
  const { m, a, b } = duel(); put(a, 0, 0); put(b, 8, 0); arm(b, 2, 100); b.cmd.fire = true; b.cmd.mx = 1; m._damage(b, a, 500, 0, 0, 1, 0, 1, 0, false);
  assert.equal(b.tier, 1); near(b.snow, Math.floor(100 * SNOW.dropKeep), 1); assert.equal(a.stats.ko, 1); near(a.snow, SNOW.koBonus, 1e-6);
  const bag = m.pickups.find((p) => p.kind === 'bag'); assert.ok(bag); put(a, bag.x, bag.z); let e = run(m, 0.1); assert.ok(e.some((x) => x.type === 'pickup' && x.effect === 'bag'));
  e = run(m, PLAYER.respawn + 0.1); assert.ok(b.alive && b.slot === 1 && m.time < b.protectUntil, '重生且受保护'); assert.ok(!e.some((x) => x.type === 'throw' || x.type === 'shoot'), '重生瞬间不误开火');
  const hp = b.hp; m._damage(b, a, 30, 1, 0, 1, 0, 1, 0, false); assert.equal(b.hp, hp);
});

test('道具：可可、礼物、篝火、刷新', () => {
  const { m, a } = duel({ pickupSpots: [{ kind: 'cocoa', x: 5, z: 0 }, { kind: 'gift', x: -5, z: 0 }], fires: [{ x: 15, z: 0, r: 3 }] });
  a.bot = true; put(a, 5, 0); run(m, 0.1); assert.ok(m.pickups[0].active, 'AI 满体温不浪费可可'); a.hp = 20; run(m, 0.05); near(a.hp, 20 + PICKUPS.cocoa.heal, 1); assert.ok(!m.pickups[0].active);
  put(a, -5, 0); const e = run(m, 0.05).find((x) => x.type === 'pickup'); assert.ok(['snow', 'speed', 'shield'].includes(e.effect));
  put(a, 15, 0); a.hp = 30; a.shield = 0; a.hurtAt = m.time; run(m, 2); near(a.hp, 30 + 2 * PICKUPS.fireHeal, 1.5);
  const r = run(m, PICKUPS.gift.respawn + 1); assert.equal(r.filter((x) => x.type === 'pickupSpawn').length, 2);
});

test('火箭筒：溅射、墙挡溅射、自伤打折、炸碎雪墙后恢复', () => {
  const R = WEAPONS[3].splashRadius; let { m, a, b } = duel(); arm(a, 3); put(a, 0, 0); put(b, 15, 1.6); m.rng = () => 0;
  let e = run(m, 1.5, (i) => { face(a, { x: 15, y: 0, z: 0 }, 0.02); a.cmd.fire = i === 1; }); let h = e.find((x) => x.type === 'hit'); assert.ok(h && h.dmg > WEAPONS[3].splashMin && h.dmg < WEAPONS[3].splash);
  ({ m, a, b } = duel({ colliders: [box(15, 0.6, 3, 0.15, 0, 3)] })); arm(a, 3); put(a, 0, 0); put(b, 15, 1.6); m.rng = () => 0; e = run(m, 1.5, (i) => { face(a, { x: 15, y: 0, z: -0.4 }, 0.02); a.cmd.fire = i === 1; }); assert.ok(e.some((x) => x.type === 'explode')); assert.ok(!e.some((x) => x.type === 'hit'), '墙后不受溅射');
  ({ m, a, b } = duel()); arm(a, 3); put(a, 0, 0); put(b, 25, 25); e = run(m, 0.5, (i) => { a.cmd.yaw = 0; a.cmd.pitch = -1.2; a.cmd.ax = 0; a.cmd.ay = 0; a.cmd.az = -1.2; a.cmd.fire = i === 1; }); h = e.find((x) => x.type === 'hit' && x.victim === 0); assert.ok(h && h.dmg <= WEAPONS[3].splash * WEAPONS[3].selfMul + 0.01); assert.ok(a.alive);
  const s = duel({ destructibles: [{ kind: 'snowwall', x: 12, z: 0, yaw: Math.PI / 2, hx: 1.4, hz: 0.35, h: 1.15, hp: 120 }] }); arm(s.a, 3, 150); put(s.a, 0, 0); put(s.b, 0, 25); s.m.rng = () => 0; const n = s.world.colliders.length;
  e = run(s.m, 6, () => { face(s.a, { x: 12, y: 0, z: 0 }, 0.6); s.a.cmd.fire = !s.m.props[0].broken; }); assert.ok(e.some((x) => x.type === 'propBreak')); assert.equal(s.world.colliders.length, n - 1);
  e = run(s.m, 30); assert.ok(e.some((x) => x.type === 'propRestore')); assert.equal(s.world.colliders.length, n); s.m.dispose(); assert.equal(s.world.colliders.length, n - 1);
});

test('计分：达到目标分、平局进加时、加时先得分者胜、加时仍平', () => {
  let { m, a, b } = duel({}, 'ffa', { target: 2, time: 999 }); const ko = (v, k) => { v.alive = true; v.hp = 1; v.protectUntil = 0; m._damage(v, k, 50, 1, 0, 1, 0, 1, 0, false); };
  ko(b, a); assert.equal(m.state, 'playing'); ko(b, a); assert.equal(m.state, 'over'); assert.equal(m.winner, 0);
  for (const mode of ['ffa', 'team']) {
    ({ m, a, b } = duel({}, mode, { target: 50, time: 1 })); ko(b, a); ko(a, b); let e = run(m, 1.1); assert.ok(e.some((x) => x.type === 'overtime')); assert.equal(m.state, 'playing'); assert.ok(m.timeLeft > 50); ko(a, b); assert.equal(m.state, 'over'); assert.equal(m.winner, 1);
    ({ m, a, b } = duel({}, mode, { target: 50, time: 1 })); e = run(m, 63); assert.equal(e.filter((x) => x.type === 'overtime').length, 1); assert.equal(m.state, 'over'); if (mode === 'team') assert.equal(m.winner, -1); else assert.ok(m.winner >= 0); assert.equal(m.timeLeft, 0);
    const t = m.time; run(m, 2); assert.ok(m.time > t && m.state === 'over');
  }
});

// ---------- 寻路 ----------
const stairs = [0, 1, 2, 3].map((i) => box(8 + i * 0.4, -8, 0.2 + (3 - i) * 0.2 * 0, 1.2, 0, 0.3 * (i + 1)));
const HOUSE = [box(-10, -14, 4, 0.2, 0, 3), box(-14, -10, 0.2, 4, 0, 3), box(-6, -10, 0.2, 4, 0, 3), box(-12.3, -6, 1.7, 0.2, 0, 3), box(-7.75, -6, 1.75, 0.2, 0, 3), box(-10, -10, 4.4, 4.4, 3, 3.3)];
test('寻路：楼梯上平台、1.1 m 窄门可进、屋顶不可达、雪墙绕行与打碎后通行', () => {
  const L = arena({ colliders: [...stairs, box(12, -8, 2.6, 3, 0, 1.2), ...HOUSE, box(-16, 10, 14, 0.3, 0, 2.5), box(16.6, 10, 13.4, 0.3, 0, 2.5)], destructibles: [{ kind: 'snowwall', x: 0.6, z: 10, yaw: 0, hx: 2.55, hz: 0.35, h: 1.15, hp: 100 }] }), w = new World(L), nav = new Nav(w);
  const m = new Match({ world: w, layout: L, mode: 'ffa', roster: [{ name: 'a' }, { name: 'b' }] });
  const top = nav.find(0, 0, 0, 12, 1.2, -8, { props: m.props }); assert.ok(top); near(top.at(-2), 1.2, 0.01, '走上平台');
  assert.ok(nav.find(0, 0, 0, -10, 0, -10), '进屋'); const n = nav.nearest(-10, 3.3, -10, 1); assert.ok(n < 0 || nav.y[n] < 1, '屋顶不可达');
  assert.equal(nav.find(0, 0, 0, 0, 0, 18, { props: m.props }), null, '雪墙完好时过不去'); m._hitProp(0, 999, 0); assert.ok(nav.find(0, 0, 0, 0, 0, 18, { props: m.props }), '打碎后可走');
  walk(w, nav, m, [0, 0, 0], [12, 1.2, -8]); walk(w, nav, m, [0, 0, 0], [-10, 0, -10]);
});

/** 用真实移动规则沿路径走到终点 */
function walk(w, nav, m, A, B) {
  const P = nav.find(...A, ...B, { props: m.props }); assert.ok(P, `无路 ${A} → ${B}`); const b = { x: A[0], y: A[1], z: A[2], vx: 0, vy: 0, vz: 0, grounded: true, landed: 0 }; let i = 0, t = 0, len = 0, px = A[0], pz = A[2]; for (let k = 0; k < P.length; k += 3) { len += Math.hypot(P[k] - px, P[k + 2] - pz); px = P[k]; pz = P[k + 2]; }
  while (i < P.length && t < len / 6 * 1.8 + 3) { const dx = P[i] - b.x, dz = P[i + 2] - b.z, d = Math.hypot(dx, dz); if (d < 0.3) { i += 3; continue; } b.vx = dx / d * 6; b.vz = dz / d * 6; w.move(b, TICK, PLAYER.radius, PLAYER.height, PLAYER.step, PLAYER.gravity); t += TICK; }
  assert.ok(i >= P.length, `从 (${A.map((v) => v.toFixed(1))}) 到 (${B.map((v) => v.toFixed(1))}) 走不到，卡在 (${b.x.toFixed(1)}, ${b.y.toFixed(1)}, ${b.z.toFixed(1)})`);
}

// ---------- 正式地图 ----------
const TW = new World(LAYOUT), TN = Nav.for(TW); let BUILD = 1e9; for (let i = 0; i < 4; i++) { const t = performance.now(); new Nav(new World(LAYOUT)); BUILD = Math.min(BUILD, performance.now() - t); }
test('小镇：建网耗时与连通规模', (t) => { t.diagnostic(`节点 ${TN.n}，可达 ${TN.nodes.length}，建网 ${BUILD.toFixed(0)} ms`); assert.ok(BUILD < 250, `建网 ${BUILD} ms`); assert.ok(TN.nodes.length > TN.n * 0.6, '最大连通块过小'); });

test('小镇：出生点、雪堆、道具、篝火都可达且不在碰撞体内', () => {
  const B = LAYOUT.bounds, bad = []; assert.ok(LAYOUT.spawns.filter((s) => s.side === 0).length >= 5 && LAYOUT.spawns.filter((s) => s.side === 1).length >= 5, '每边至少 5 个出生点'); assert.ok(LAYOUT.spawns.length >= 10);
  LAYOUT.spawns.forEach((s, i) => { const y = TW.floorAt(s.x, s.z, 0.3, TW.heightAt(s.x, s.z) + 0.6); if (!TW.fits(s.x, s.z, PLAYER.radius, y, PLAYER.height)) bad.push(`spawn${i} (${s.x},${s.z}) 与碰撞体重叠`); const n = TN.nearest(s.x, y, s.z, 1); if (n < 0) bad.push(`spawn${i} (${s.x},${s.z}) 不可达`); if (s.x < B.minX + 0.5 || s.x > B.maxX - 0.5 || s.z < B.minZ + 0.5 || s.z > B.maxZ - 0.5) bad.push(`spawn${i} 出界`); });
  for (let i = 0; i < LAYOUT.spawns.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(LAYOUT.spawns[i].x - LAYOUT.spawns[j].x, LAYOUT.spawns[i].z - LAYOUT.spawns[j].z) < 1.2) bad.push(`spawn${i} 与 spawn${j} 太近`);
  LAYOUT.piles.forEach((s, i) => { const n = TN.nearest(s.x, TW.heightAt(s.x, s.z), s.z, s.r + 1); if (n < 0 || Math.hypot(TN.x[n] - s.x, TN.z[n] - s.z) > s.r + 1) bad.push(`pile${i} (${s.x},${s.z}) 够不着`); });
  LAYOUT.pickupSpots.forEach((s, i) => { const y = TW.floorAt(s.x, s.z, 0.3, (s.y ?? TW.heightAt(s.x, s.z)) + 0.6), n = TN.nearest(s.x, y, s.z, 1.1); if (n < 0 || Math.hypot(TN.x[n] - s.x, TN.z[n] - s.z) > PICKUPS.radius || Math.abs(TN.y[n] - y) > 1.2) bad.push(`pickup${i} ${s.kind} (${s.x},${s.z}) 够不着`); });
  LAYOUT.fires.forEach((s, i) => { const n = TN.nearest(s.x, TW.heightAt(s.x, s.z), s.z, s.r); if (n < 0 || Math.hypot(TN.x[n] - s.x, TN.z[n] - s.z) > s.r) bad.push(`fire${i} 够不着`); });
  assert.deepEqual(bad, []);
});

test('小镇：随机路线都能按真实移动走到（80 条），寻路平均 < 2 ms', () => {
  const m = new Match({ world: TW, layout: LAYOUT, mode: 'ffa', roster: [{ name: 'a' }], seed: 3 }), r = m.rng, pt = () => { for (;;) { const n = TN.nodes[r.int(TN.nodes.length)]; if (!TN.blocked(n, m.props)) return [TN.x[n], TN.y[n], TN.z[n]]; } };
  for (let i = 0; i < 80; i++) walk(TW, TN, m, pt(), pt());
  const t = performance.now(); for (let i = 0; i < 200; i++) assert.ok(TN.find(...pt(), ...pt(), { props: m.props, salt: 1 + i % 8 })); const ms = (performance.now() - t) / 200; assert.ok(ms < 2, `平均 ${ms} ms`); m.dispose();
});

for (const [mode, diff] of [['ffa', 'hard'], ['team', 'normal']]) test(`整局模拟：${MODES[mode].name}·${diff} 无 NaN、不越界、不卡死、可复现`, () => {
  const play = () => {
    const w = new World(LAYOUT), n = MODES[mode].players, m = new Match({ world: w, layout: LAYOUT, mode, seed: 77, roster: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, team: i % 2, bot: true })) }), b = new Bots(m, diff, 78), B = LAYOUT.bounds, still = new Array(n).fill(0), prev = m.players.map(() => [0, 0]); let co = 0, worst = 0, idle = 0; const doze = new Array(n).fill(0);
    for (let i = 0; i < (m.rules.time + 80) / TICK && m.state !== 'over'; i++) {
      b.update(TICK); m.step(TICK); for (const e of m.drain()) { if (e.type === 'collectStart') co++; if (e.type === 'collectStop') co--; for (const k in e) assert.ok(typeof e[k] !== 'number' || Number.isFinite(e[k]), `事件 ${e.type}.${k} 非有限数`); }
      if (i % 10) continue;
      for (const p of m.players) {
        for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'yaw', 'pitch', 'hp', 'snow', 'cool', 'bloom', 'ax', 'ay', 'az']) assert.ok(Number.isFinite(p[k]), `${k}=${p[k]}`);
        assert.ok(p.x >= B.minX && p.x <= B.maxX && p.z >= B.minZ && p.z <= B.maxZ && p.y > w.heightAt(p.x, p.z) - 0.05 && p.y < 30, `越界 ${p.x},${p.y},${p.z}`); assert.ok(p.snow >= -1e-6 && p.snow <= SNOW.max + 1e-6 && p.tier >= 0 && p.tier <= 3 && p.slot <= Math.max(p.tier, 0) + (p.alive ? 0 : 1) && p.hp <= PLAYER.hp);
        const q = prev[p.id], mv = Math.hypot(p.x - q[0], p.z - q[1]), want = Math.hypot(p.cmd.mx, p.cmd.mz) > 0.5 && p.alive && m.state === 'playing' && p.upgrading <= 0; still[p.id] = want && mv < 0.05 ? still[p.id] + 1 / 6 : 0; worst = Math.max(worst, still[p.id]); const lazy = p.alive && m.state === 'playing' && mv < 0.05 && !p.collecting && p.upgrading <= 0 && p.reloading <= 0 && b.byId.get(p.id).goal.type !== 'heal' && m.time - p.shotAt > 1.5; doze[p.id] = lazy ? doze[p.id] + 1 / 6 : 0; idle = Math.max(idle, doze[p.id]); q[0] = p.x; q[1] = p.z;
      }
      for (const q of m.projectiles) assert.ok(Number.isFinite(q.x + q.y + q.z));
    }
    assert.equal(m.state, 'over'); assert.equal(co, 0, 'collectStart/Stop 不配对'); assert.ok(worst < 4, `有 AI 连续卡住 ${worst.toFixed(1)} s`); assert.ok(idle < 4, `有 AI 发呆 ${idle.toFixed(1)} s`); return JSON.stringify([m.winner, m.time.toFixed(3), m.players.map((p) => [p.stats.ko, p.stats.down, p.stats.shots])]);
  };
  assert.equal(play(), play(), '同种子结果应一致');
});

test('热可可满体温也能喝：多余变护盾；再捡同类会提示而不是没反应', () => {
  const w = new World(LAYOUT), m = new Match({ world: w, layout: LAYOUT, mode: 'ffa', roster: [{ name: 'a', team: 0 }, { name: 'b', team: 1 }], rules: { countdown: 0.01 } });
  for (let i = 0; i < 5; i++) m.step();
  const p = m.players[0], cups = m.pickups.filter((x) => x.kind === 'cocoa');
  const at = (it) => { p.x = it.x; p.z = it.z; p.y = it.y; p.vx = p.vy = p.vz = 0; m.drain(); m.step(); return m.drain().map((e) => e.type); };
  assert.ok(at(cups[0]).includes('pickup')); assert.equal(p.hp, 100); assert.ok(p.shield > 0);
  assert.ok(at(cups[1]).includes('pickupFull')); assert.ok(cups[1].active);
  p.hp = 30; p.shield = 0; assert.ok(at(cups[2]).includes('pickup')); assert.ok(p.hp >= 80);
});

test('难度逐级变强，噩梦需要困难三胜解锁', () => {
  const D = Object.values(DIFFICULTY); assert.equal(D.length, 4);
  for (let i = 1; i < D.length; i++) { assert.ok(D[i].err < D[i - 1].err); assert.ok(D[i].react[0] < D[i - 1].react[0]); assert.ok(D[i].pace < D[i - 1].pace); }
  assert.ok(!nightmareOpen({})); assert.ok(!nightmareOpen({ hardWins: NIGHTMARE_WINS - 1 })); assert.ok(nightmareOpen({ hardWins: NIGHTMARE_WINS }));
});

test('倒下掉落的雪包在雪人旁边、可达且能捡到', () => {
  const w = new World(LAYOUT), m = new Match({ world: w, layout: LAYOUT, mode: 'ffa', roster: Array.from({ length: 6 }, (_, i) => ({ name: 'b' + i, team: i % 2, bot: true })), seed: 11, rules: { countdown: 0.01, target: 99, time: 200 } }), b = new Bots(m, 'nightmare', 3);
  let near = 0, n = 0, bags = 0;
  for (let i = 0; i < 60 * 150; i++) { b.update(TICK); const had = new Set(m.pickups.map((x) => x.id)); m.step(TICK); for (const e of m.drain()) { if (e.type === 'ko') { const v = m.players[e.victim], it = m.pickups.find((x) => x.kind === 'bag' && !had.has(x.id)); if (it) { n++; const d = Math.hypot(it.x - v.x, it.z - v.z); if (d > 0.6 && d < 1.2) near++; assert.ok(w.fits(it.x, it.z, 0.25, it.y, 0.8)); } } if (e.type === 'pickup' && e.kind === 'bag') bags++; } }
  assert.ok(n > 5 && near / n > 0.85, `${near}/${n}`); assert.ok(bags > 0);
});

test('成就：累计、达成、解锁服装、存档', async () => {
  const mem = {}; globalThis.localStorage = { getItem: (k) => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; } };
  const { Progress } = await import('../js/core/progress.js'), { ACHIEVEMENTS, ITEMS, SLOTS } = await import('../js/data/outfits.js');
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.item)).size, ITEMS.length, '每件服装恰好对应一个成就');
  for (const a of ACHIEVEMENTS) assert.ok(ITEMS.some((i) => i.id === a.item), a.id); for (const i of ITEMS) assert.ok(SLOTS.some((s) => s.id === i.slot), i.id);
  const m = { players: [{ stats: { ko: 4, handKo: 1, rocketKo: 0, heads: 2, snow: 300.7, upgrades: 2, best: 6 } }] }, p = new Progress({ hardWins: 0 });
  for (const a of ACHIEVEMENTS) assert.equal(p.value(a.key), 0, a.key + ' 是有效字段');
  p.begin(m); assert.deepEqual(p.tick(1).map((a) => a.id), ['streak'], '对局中即时达成'); assert.ok(p.has('wings') && !p.has('santa'));
  p.onEvent({ type: 'pickup', p: 0 }); p.onEvent({ type: 'pickup', p: 3 });
  assert.deepEqual(p.end({ finished: true, won: true, mode: 'team', difficulty: 'hard' }).map((a) => a.id), ['first', 'win1']);
  assert.equal(p.total.pickups, 1); assert.equal(p.total.teamWins, 1); assert.equal(p.total.hardWins, 1); assert.equal(p.total.snow, 300); assert.equal(p.gained.length, 3);
  p.begin(m); p.end(); assert.equal(p.total.played, 1, '中途退出不算场次'); assert.equal(p.total.ko, 8);
  p.begin(m, false); assert.equal(p.tick(1).length, 0); p.end({ finished: true, won: true }); assert.equal(p.total.played, 1, 'AI 代打不计');
  const q = new Progress({}); assert.equal(q.total.ko, 8); assert.ok(q.isNew('santa')); q.seen('santa'); assert.ok(!new Progress({}).isNew('santa'));
  assert.deepEqual([q.look({ look: { head: 'santa', face: 'beard', back: 'wings', mood: 'stars' } })].map((l) => [l.head, l.face, l.back, l.mood])[0], ['santa', '', 'wings', 'stars'], '没解锁的服装会被清掉');
  delete globalThis.localStorage;
});
