// 无尽抵御的规则断言：node --test tools/siege.test.mjs   （不需要浏览器）
import test from 'node:test';
import assert from 'node:assert/strict';
import { TICK } from '../js/config.js';
import { World } from '../js/sim/world.js';
import { Match } from '../js/sim/game.js';
import { LAYOUT } from '../js/map/layout.js';
import { SIEGE, TOWER, towerHp, towerCost, towerDmg, GUNS, GUN_IDS, GUN, FACS, FAC_IDS, CORES, TRAPS, TRAP_IDS, ITEMS, ITEM_IDS, MOBS, KIND, MOB, MIX, THEMES, BOSS_THEMES, ARMS, themeOf, budget } from '../js/data/siege.js';
import { Flow, side } from '../js/sim/siegeflow.js';
import { plan } from '../js/sim/siegewave.js';
import { mulberry } from '../js/core/util.js';
import { playOne, duel, summary } from './siege-sim.mjs';

const world = new World(LAYOUT);
function setup(n = 1, rules = {}) {
  const m = new Match({ world, layout: LAYOUT, mode: 'siege', seed: 7, rules: { countdown: 0.001, ...rules }, roster: Array.from({ length: n }, (_, i) => ({ name: 'P' + i, team: 0, bot: false, skin: i })) });
  for (let i = 0; i < 6; i++) m.step(TICK); m.drain(); return { m, S: m.siege, P: m.players };
}
const run = (m, sec, each) => { const ev = []; for (let i = 0; i < Math.round(sec / TICK) && m.state === 'playing'; i++) { if (each) each(i); m.step(TICK); ev.push(...m.drain()); } return ev; };
const types = (ev) => ev.map((e) => e.type);
/** 直接进入战斗，场上只有测试放进去的捣蛋鬼 */
const fight = (S, w = 1) => { S.wave = w; S.phase = 'fight'; S.queue = [{ at: 1e9, side: 0, kinds: [0] }]; S.fightAt = S.lastAt = S.m.time; };
const mob = (S, id, x, z, hp) => { const q = S.mobs.spawn(KIND[id], side(x, z)); q.x = q.px = x; q.z = q.pz = z; if (!q.T.air) q.y = q.py = world.heightAt(x, z); q.node = -1; if (hp) q.hp = q.hpMax = hp; return q; };
const rich = (S, n = 1e5) => { for (const p of S.m.players) p.sg.coins = n; };
const put = (p, x, y, z) => { p.x = p.px = x; p.y = p.py = y; p.z = p.pz = z; p.vx = p.vy = p.vz = 0; };
const aimAt = (p, x, y, z) => { const c = p.cmd, dx = x - p.x, dz = z - p.z, dy = y - p.y - 1.62; c.yaw = Math.atan2(-dx, -dz); c.pitch = Math.atan2(dy, Math.hypot(dx, dz)); c.ax = x; c.ay = y; c.az = z; };

test('塔建在小镇正中央，人站在塔顶；中央的圣诞树在这个模式里撤走，结束后全部还原', () => {
  const before = world.colliders.length, { m, S, P } = setup(3); assert.ok(P.every((p) => Math.abs(p.x) < S.half && Math.abs(p.z) < S.half)); run(m, 0.5); assert.ok(P.every((p) => Math.abs(p.y - TOWER.y) < 0.05 && p.grounded));
  assert.ok(!world.colliders.some((c) => c.k === 'tree' && Math.hypot(c.x, c.z) < 5)); assert.equal(S.phase, 'build'); assert.equal(S.next.n, 1); m.dispose(); assert.equal(world.colliders.length, before);
  const n = new Match({ world, layout: LAYOUT, mode: 'ffa', seed: 1, roster: [{ name: 'a', team: 0, bot: false }] }); assert.equal(n.siege, null);
});

test('四个方向都有出场点，每一处都走得到塔下', () => {
  const F = Flow.for(world), n = F.nav; assert.equal(F.spawns.length, 4);
  F.spawns.forEach((L, s) => { assert.ok(L.length > 20 && L.filter((p) => p.wide).length > 10); for (const p of L) { assert.equal(side(p.x, p.z), s); for (const lane of [...F.lanes, ...(p.wide ? [F.wide] : [])]) { let a = p.node, k = 0; while (Math.hypot(n.x[a], n.z[a]) > 10.4 && k++ < 500) { a = lane.next[a]; assert.ok(a >= 0); } assert.ok(k < 500); } } });
});

test('波次：第 5 波起每五波有一次巨人或飞艇，越来越多，前四波逐个认识新面孔，预告与实际相同', () => {
  const rng = mulberry(5); let last = ''; const cost = []; for (let w = 1; w <= 30; w++) {
    const p = plan(w, 1, rng, last), boss = p.squads.some((s) => s.kinds.some((c) => MOBS[c].boss)); assert.equal(boss, w % 5 === 0, 'w' + w); assert.equal(p.total, p.squads.reduce((a, s) => a + s.kinds.length, 0)); assert.ok(p.dirs.length >= 1 && p.squads.every((s) => p.dirs.includes(s.side)));
    for (const s of p.squads) for (const c of s.kinds) assert.ok(MOBS[c].from <= w || p.theme === 'climb', w + MOBS[c].id); if (w % 5) cost.push([w, p.squads.reduce((a, s) => a + s.kinds.reduce((b, c) => b + MOBS[c].cost, 0), 0), p.tough]); if (w > 5) assert.notEqual(p.theme === last && w % 5 !== 0, true); last = p.theme;
  }
  assert.ok(cost.every(([w, v, k]) => v * k >= budget(w) - 0.7 && v * k < budget(w) + 5)); const big = plan(28, 1, mulberry(3)), four = plan(28, 4, mulberry(3)); assert.ok(big.total <= SIEGE.most && big.tough > 1.2 && four.total <= SIEGE.most + SIEGE.mostUp * 3); assert.ok(budget(20) > budget(10) * 2); assert.ok(plan(8, 4, mulberry(1)).total > plan(8, 1, mulberry(1)).total * 1.8);
  assert.ok(plan(20, 1, mulberry(1)).count[KIND.ship] && plan(20, 1, mulberry(1)).count[KIND.giant]);
});

test('备战倒数到了开始，所有真人都准备好就提前开始；清空一波后每人都拿到奖金并回到备战', () => {
  const { m, S, P } = setup(2); assert.ok(S.until - m.time > SIEGE.first - 1); S.order(0, { k: 'ready' }); run(m, 0.2); assert.ok(S.until - m.time > 20); S.order(1, { k: 'ready' }); const ev = run(m, SIEGE.warn + 0.3); assert.ok(types(ev).includes('hurry') && types(ev).includes('wave')); assert.equal(S.phase, 'fight');
  S.queue = []; S.mobs.list.length = 0; const c = P.map((p) => p.sg.coins); const e2 = run(m, 0.2); assert.ok(types(e2).includes('cleared')); P.forEach((p, i) => assert.equal(p.sg.coins, c[i] + SIEGE.bonus(1))); assert.equal(S.phase, 'build'); assert.equal(S.next.n, 2); m.dispose();
});

test('金币各算各的：谁打倒谁拿，帮了忙的拿一半，托管炮塔打倒的平分，巨人人人有份', () => {
  const { m, S, P } = setup(3); fight(S); const c0 = P[0].sg.coins, q = mob(S, 'imp', 8, 0, 100); S.mobs.hurt(q, 40, { by: 1, src: 'arm', x: 8, y: 1, z: 0 }); S.mobs.hurt(q, 999, { by: 0, src: 'arm', x: 8, y: 1, z: 0 }); const c = MOBS[0].coin;
  assert.deepEqual(P.map((p) => p.sg.coins - c0), [c, c * SIEGE.assist, 0]); assert.equal(P[0].sg.ko, 1); assert.equal(P[1].stats.assist, 1);
  const a = P.map((p) => p.sg.coins); S.mobs.hurt(mob(S, 'imp', 8, 0), 999, { by: -1, src: 'auto', x: 8, y: 1, z: 0 }); P.forEach((p, i) => assert.ok(Math.abs(p.sg.coins - a[i] - c / 3) < 1e-6));
  const b = P.map((p) => p.sg.coins); S.mobs.hurt(mob(S, 'giant', 12, 0), 1e6, { by: 2, src: 'arm', x: 8, y: 1, z: 0 }); P.forEach((p, i) => assert.ok(Math.abs(p.sg.coins - b[i] - MOBS[KIND.giant].coin) < 1e-6)); m.dispose();
});

test('共建：几个人凑钱，凑够了才动工；价格随人数上涨；改主意的那份退回；打着的时候不能共建', () => {
  const { m, S, P } = setup(2); rich(S, 1000); const key = 'gun:0:hail', cost = S.quote(key).cost; assert.ok(cost > GUNS.hail.cost); assert.equal(S.order(0, { k: 'fund', key }), ''); assert.equal(S.guns[0].kind, null); assert.equal(P[0].sg.coins, 1000 - SIEGE.step);
  S.order(1, { k: 'fund', key: 'gun:0:beam' }); assert.equal(P[1].sg.coins, 1000 - SIEGE.step); assert.equal(S.order(1, { k: 'fund', key, all: true }), ''); assert.equal(S.guns[0].kind, 'hail'); assert.equal(P[1].sg.coins, 1000 - (cost - SIEGE.step)); assert.equal(Object.keys(S.fund).length, 0);
  assert.equal(S.quote('gun:0:beam').why, 'taken'); assert.equal(S.quote('gun:4:hail').ok, false); assert.equal(S.quote('gun:1:nope').ok, false); fight(S); assert.equal(S.order(0, { k: 'fund', key: 'lv' }), 'phase'); assert.equal(S.order(0, { k: 'fix' }), 'phase'); assert.equal(S.order(0, { k: 'item', id: 'kit' }), ''); m.dispose();
});

test('炮塔最多四座，在四条边的正中间；升级要先升塔；卖掉退七成', () => {
  const { m, S, P } = setup(); rich(S); for (let i = 0; i < 4; i++) assert.equal(S.order(0, { k: 'fund', key: `gun:${i}:${GUN_IDS[i % 3]}` }), ''); assert.equal(S.guns.length, 4);
  S.guns.forEach((g, i) => { const a = S.gunAt(i); assert.ok(Math.min(Math.abs(a.x), Math.abs(a.z)) < 1e-9 && Math.abs(Math.max(Math.abs(a.x), Math.abs(a.z)) - S.half) < 0.6); });
  assert.equal(S.order(0, { k: 'fund', key: 'up:0' }), ''); assert.equal(S.guns[0].lv, 2); assert.equal(S.order(0, { k: 'fund', key: 'up:0' }), 'tower'); S.tower.lv = 4; S.order(0, { k: 'fund', key: 'up:0' }); S.order(0, { k: 'fund', key: 'up:0' }); assert.equal(S.guns[0].lv, 4); assert.equal(S.order(0, { k: 'fund', key: 'up:0' }), 'max');
  const c = P[0].sg.coins; assert.equal(S.order(0, { k: 'sell', what: 'gun', i: 1 }), ''); assert.equal(S.guns[1].kind, null); assert.ok(Math.abs(P[0].sg.coins - c - GUNS.mortar.cost * 0.7) < 1e-6); m.dispose();
});

test('升塔：耐久、雪的恢复、陷阱数量都跟着涨；扩建：平台变大，多出放设施的位置，人还站得稳', () => {
  const { m, S, P } = setup(); rich(S); const p = P[0]; p.snow = 0; run(m, 2); const slow = p.snow; assert.ok(Math.abs(slow - TOWER.snow[0] * 2) < 1); const T = S.trapMax(), hp = S.tower.hpMax; for (let i = 0; i < 3; i++) assert.equal(S.order(0, { k: 'fund', key: 'lv' }), ''); p.snow = 0; run(m, 2); assert.ok(Math.abs(p.snow - TOWER.snow[3] * 2) < 1.5 && p.snow > slow * 1.8); assert.ok(S.tower.hpMax > hp && S.trapMax() > T);
  assert.equal(S.quote('fac:0:stove').ok, false); const half = S.half; S.order(0, { k: 'fund', key: 'ext' }); assert.ok(S.half > half); put(p, S.half - 0.6, TOWER.y, 0); run(m, 0.5); assert.ok(Math.abs(p.y - TOWER.y) < 0.05); assert.equal(S.order(0, { k: 'fund', key: 'fac:0:stove' }), ''); assert.equal(S.quote('fac:1:stove').why, 'dup'); assert.equal(S.quote('fac:3:bell').ok, false);
  S.order(0, { k: 'fund', key: 'ext' }); S.order(0, { k: 'fund', key: 'ext' }); assert.equal(S.quote('ext').why, 'max'); for (const [i, f] of ['maker', 'bench', 'flag'].entries()) assert.equal(S.order(0, { k: 'fund', key: `fac:${i + 1}:${f}` }), ''); for (let i = 0; i < 2; i++) assert.equal(S.order(0, { k: 'fund', key: 'facup:1' }), ''); assert.equal(S.quote('facup:1').why, 'max'); assert.equal(FAC_IDS.length, Object.keys(FACS).length); m.dispose();
});

test('上炮塔：E 坐上去、再按离开，坐着不能走；边上的位置一次只坐一个人；倒下或离开就让出来', () => {
  const { m, S, P } = setup(2); rich(S); S.order(0, { k: 'fund', key: 'gun:0:hail', all: true }); const s = S.seatAt(0); put(P[0], s.x, TOWER.y, s.z); put(P[1], s.x + 0.5, TOWER.y, s.z + 0.3); P[0].cmd.collect = true; run(m, 0.1); assert.equal(P[0].sg.gun, 0); assert.equal(S.guns[0].by, 0); P[1].cmd.collect = true; run(m, 0.1); assert.equal(P[1].sg.gun, -1); P[0].cmd.collect = false; P[0].cmd.mz = 1; const z = P[0].z; run(m, 0.5); assert.ok(Math.abs(P[0].z - z) < 0.3);
  P[0].cmd.mz = 0; P[0].cmd.collect = true; run(m, 0.1); assert.equal(P[0].sg.gun, -1); assert.equal(S.guns[0].by, -1); S._enter(P[0], { gun: 0 }); fight(S); S.hurt(P[0], 9999, null); run(m, 0.05); assert.equal(P[0].alive, false); assert.equal(S.guns[0].by, -1); const ev = run(m, SIEGE.down(1) + 0.5); assert.ok(P[0].alive && Math.abs(P[0].y - TOWER.y) < 0.3, types(ev).join()); m.dispose();
});

test('托管炮塔的威力约为真人新手的八成，三种炮塔都不会超过新手', () => {
  const f = (kind, who, lv) => { let s = 0; for (let k = 3; k < 10; k++) s += duel(k, kind, who, lv, 60); return s / 7; }, all = [];
  for (const kind of GUN_IDS) for (const lv of [1, 4]) { const auto = f(kind, 'auto', lv), easy = f(kind, 'easy', lv), r = auto / easy; all.push(r); assert.ok(r > 0.62 && r < 0.97, `${kind} lv${lv} auto ${auto.toFixed(1)} easy ${easy.toFixed(1)}`); }
  const avg = all.reduce((a, b) => a + b, 0) / all.length; assert.ok(avg > 0.72 && avg < 0.88, '平均 ' + avg.toFixed(2));
});

/** 转塔时用：让塔身直接转到某个角度，人和设施照规则跟着走 */
const deg = (r) => (r * 180) / Math.PI, near = (a, b, e = 0.02) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < e;
const helm = (m, S, p) => { put(p, 0, TOWER.y, 0); p.cmd.collect = true; run(m, 0.05); p.cmd.collect = false; run(m, 0.05); };

test('指挥按左右转动整座塔：起步和停下有分量，离开后停在原地；开火标记目标', () => {
  const { m, S, P } = setup(2); rich(S); S.order(0, { k: 'fund', key: 'gun:0:hail', all: true }); S.order(0, { k: 'fund', key: 'gun:1:hail', all: true }); const p = P[0]; helm(m, S, p); assert.equal(S.helm, 0); assert.ok(p.sg.helm);
  p.cmd.mx = 1; run(m, 0.1); assert.ok(S.spin < 0 && S.spin > -TOWER.spin.max * 0.5, '刚起步时还不快'); run(m, 1.4); assert.ok(Math.abs(S.spin + TOWER.spin.max) < 1e-6); assert.ok(S.turn < -0.9, '往右按就往右转'); assert.ok(Math.hypot(p.x, p.z) < 0.05);
  p.cmd.mx = 0; run(m, 1); assert.equal(S.spin, 0); const t = S.turn; p.cmd.collect = true; run(m, 0.05); p.cmd.collect = false; assert.equal(S.helm, -1); run(m, 1); assert.equal(S.turn, t);
  p.cmd.mx = 0.1; helm(m, S, p); p.cmd.mx = 0.1; run(m, 0.5); assert.equal(S.turn, t, '摇杆轻轻碰到不算'); p.cmd.mx = -1; run(m, 1); assert.ok(S.turn > t); p.cmd.mx = 0;
  fight(S, 5); const q = mob(S, 'giant', 14, -14); aimAt(p, q.x, q.y + 2.5, q.z); p.cmd.fire = true; run(m, 0.1); assert.equal(S.focus, q.id); m.dispose();
});

test('指挥按 F：最近的一座炮塔转过来正对着他看的方向，途中按左右就取消', () => {
  const { m, S, P } = setup(2); rich(S); S.order(0, { k: 'fund', key: 'gun:0:hail', all: true }); S.order(0, { k: 'fund', key: 'gun:1:hail', all: true }); const p = P[0]; helm(m, S, p);
  p.cmd.yaw = Math.PI * 0.45; p.cmd.upgrade = true; run(m, 0.05); p.cmd.upgrade = false; run(m, 4); assert.ok(near(S.mid(0), p.cmd.yaw), deg(S.mid(0))); assert.equal(S.spin, 0); assert.equal(S.goal, null);
  p.cmd.yaw = -2.4; p.cmd.upgrade = true; run(m, 0.05); p.cmd.upgrade = false; run(m, 0.3); assert.ok(S.goal !== null); p.cmd.mx = 1; run(m, 0.05); assert.equal(S.goal, null); m.dispose();
});

test('没人指挥时炮手也能转塔，但只有一半的速度；有人指挥就听指挥的', () => {
  const { m, S, P } = setup(3); rich(S); for (const i of [0, 1]) S.order(0, { k: 'fund', key: `gun:${i}:hail`, all: true }); S._enter(P[0], { gun: 0 }); P[0].cmd.mx = 1; run(m, 1.5); assert.ok(Math.abs(S.spin + TOWER.spin.max * TOWER.spin.crew) < 1e-6);
  S._enter(P[1], { gun: 1 }); P[1].cmd.mx = -1; run(m, 1); assert.equal(S.spin, 0, '两个人方向相反就转不动'); helm(m, S, P[2]); P[1].cmd.mx = 1; P[2].cmd.mx = -1; run(m, 1.5); assert.ok(Math.abs(S.spin - TOWER.spin.max) < 1e-6); m.dispose();
});

test('塔身转动时，人、炮塔、设施、栏杆和塔上的捣蛋鬼都跟着转；看的方向不变，地面上的陷阱不动', () => {
  const { m, S, P } = setup(3); rich(S); S.tower.ext = 2; S._cap(); S._build(); for (let i = 0; i < 4; i++) S.order(0, { k: 'fund', key: `gun:${i}:hail`, all: true }); S.order(0, { k: 'fund', key: 'fac:1:stove', all: true }); fight(S);
  S._enter(P[1], { gun: 2 }); run(m, 0.6); put(P[2], 3, TOWER.y, -3.6); P[2].cmd.yaw = 0.7; const foe = mob(S, 'imp', 0, 1.2, 9999); foe.y = foe.py = TOWER.y; foe.state = 'top'; foe.stun = 1e9; assert.ok([[9.5, 1], [9.5, -0.5], [9.8, 6], [1, 10.2], [-10, 2]].some(([x, z]) => S.order(0, { k: 'trap', id: 'frost', x, z }) === '')); const trap = { ...S.traps[0] };
  const before = [P[1], P[2], foe].map((v) => S.loc(v.x, v.z)), fac = S.facAt(1); helm(m, S, P[0]); P[0].cmd.mx = -1; run(m, 2.2); P[0].cmd.mx = 0; run(m, 0.8); assert.ok(S.turn > 1.2, S.turn);
  [P[1], P[2], foe].forEach((v, i) => { const l = S.loc(v.x, v.z); assert.ok(Math.hypot(l.x - before[i].x, l.z - before[i].z) < 0.12, `${i}: ${l.x},${l.z}`); }); assert.equal(P[2].yaw, 0.7); assert.ok(P.every((p) => S.on(p) && p.grounded)); assert.ok(Math.hypot(S.facAt(1).x - fac.x, S.facAt(1).z - fac.z) > 3);
  assert.deepEqual([S.traps[0].x, S.traps[0].z], [trap.x, trap.z]); for (const c of S.cols) { const q = S.out(c.lx, c.lz); assert.ok(Math.hypot(c.x - q.x, c.z - q.z) < 1e-9 && (c.type !== 'box' || near(c.yaw, S.turn, 1e-9))); }
  for (let i = 0; i < 4; i++) { const g = S.gunAt(i); assert.ok(near(Math.atan2(-g.x, -g.z), S.mid(i))); assert.ok(world.floorAt(S.seatAt(i).x, S.seatAt(i).z, 0.2, 6) === TOWER.y); } const c = S.out(S.half - 0.2, S.half - 0.2); assert.equal(world.floorAt(c.x, c.z, 0.05, TOWER.y + 0.3), TOWER.y); m.dispose(); assert.equal(world.colliders.filter((c) => c.lx !== undefined).length, 0);
});

test('塔角扫过来只会把塔下的人和捣蛋鬼推开，不会卡进塔里；攀在墙上的跟着一起转', () => {
  const { m, S, P } = setup(2); S.tower.ext = 3; S._cap(); S._build(); fight(S); const L = []; for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; L.push(mob(S, i % 4 ? 'shield' : 'climber', Math.sin(a) * 7.2, Math.cos(a) * 7.2, 1e6)); } put(P[1], 6.3, world.heightAt(6.3, 0), 0); P[1].protectUntil = 1e9; helm(m, S, P[0]); P[0].protectUntil = 1e9; P[0].cmd.mx = 1; let climbed = 0;
  run(m, 9, () => { S.tower.hp = 1000; for (const v of [P[1], ...L]) if (v.alive && v.y < TOWER.y - 0.7) { const w = S.wall(v.x, v.z); assert.ok(w > -0.25, `陷进塔里 ${w}`); if (v.state === 'climb') climbed++; } }); assert.ok(climbed > 60); assert.ok(L.some((q) => q.state === 'top')); m.dispose();
});

test('每座炮塔管 120 度：四座合起来四面都照顾得到，单独一座照顾不到的方向转一转塔就行', () => {
  assert.ok(Math.abs(GUN.arc * 2 - (Math.PI * 2) / 3) < 1e-9); const { m, S, P } = setup(1); rich(S); S.order(0, { k: 'fund', key: 'gun:0:hail', all: true }); fight(S); const covered = (a) => [0, 1, 2, 3].filter((i) => Math.abs(Math.atan2(Math.sin(a - S.mid(i)), Math.cos(a - S.mid(i)))) <= GUN.arc).length;
  let two = 0; for (let d = 0; d < 360; d++) { const n = covered((d / 180) * Math.PI); assert.ok(n >= 1 && n <= 2); if (n === 2) two++; } assert.ok(two > 115 && two < 126);
  const p = P[0]; S._enter(p, { gun: 0 }); aimAt(p, 0, 1, 20); run(m, 1); assert.ok(near(S.guns[0].yaw, GUN.arc) || near(S.guns[0].yaw, -GUN.arc), '炮口停在 60 度的边上'); p.cmd.mx = 1; run(m, 5.2, () => aimAt(p, 0, 1, 20)); p.cmd.mx = 0; const g = S.gunAt(0); assert.ok(near(S.guns[0].yaw, Math.atan2(g.x, g.z - 20), 0.03), deg(S.guns[0].yaw)); m.dispose();
});

test('手里的武器打得到塔下和远处的捣蛋鬼；雪芯三种效果各自生效', () => {
  const { m, S, P } = setup(); fight(S); const p = P[0]; put(p, 0, TOWER.y, -2.9); p.slot = 1; const q = mob(S, 'imp', 0, -9, 4000); const shoot = (sec) => run(m, sec, () => { aimAt(p, q.x, q.y + 0.9, q.z); p.cmd.fire = true; p.snow = 200; }); shoot(1.2); assert.ok(q.hp < 4000); p.cmd.fire = false;
  p.sg.core = 'frost'; shoot(3); assert.ok(q.chill > 0 || q.frozen > m.time); p.sg.core = 'ember'; shoot(1.2); assert.ok(q.burn > m.time); p.sg.core = 'spark'; const near = mob(S, 'imp', q.x + 1.5, q.z, 400); const ev = shoot(3); assert.ok(types(ev).includes('zap')); assert.ok(near.hp < 400); assert.equal(Object.keys(CORES).length, 3); m.dispose();
});

test('买武器、升级、棉衣：只算自己的钱，等级受塔限制', () => {
  const { m, S, P } = setup(2); rich(S, 2000); const p = P[0]; assert.equal(S.has(p, 2), false); assert.equal(S.order(0, { k: 'arm', slot: 2 }), ''); assert.ok(S.has(p, 2) && !S.has(P[1], 2)); assert.equal(P[1].sg.coins, 2000); assert.equal(p.sg.coins, 2000 - ARMS[2].cost); assert.equal(S.order(0, { k: 'arm', slot: 2 }), 'max'); assert.equal(S.order(0, { k: 'arm', slot: 5 }), 'bad');
  const d = S.dmgMul(p, 1); assert.equal(S.order(0, { k: 'armlv' }), ''); assert.ok(S.dmgMul(p, 1) > d); assert.equal(S.order(0, { k: 'armlv' }), 'tower'); const hp = S.hpMax(p); S.order(0, { k: 'coat' }); assert.ok(S.hpMax(p) > hp); p.sg.coins = 3; assert.equal(S.order(0, { k: 'core', id: 'frost' }), 'coins'); assert.equal(S.order(0, { k: 'core', id: '__proto__' }), 'bad'); assert.equal(S.order(0, null), 'bad'); assert.equal(S.order(9, { k: 'fix' }), 'bad'); m.dispose();
});

const trapRig = (id) => { const { m, S, P } = setup(); rich(S); let at = null; for (let r = 7; r < 14 && !at; r += 0.5) for (let a = 0; a < 6.28 && !at; a += 0.2) { const x = Math.sin(a) * r, z = Math.cos(a) * r; if (!S.canTrap(id, x, z)) at = { x, z }; } assert.ok(at); return { m, S, P, at }; };
test('陷阱：七种各自起作用；塔边、太远、挤在一起、数量满了都不能放', () => {
  const see = { frost: (q, m) => q.chill > 0 || q.frozen > m.time, syrup: (q, m) => q.sticky > m.time - 0.2, ember: (q, m) => q.burn > m.time, lights: (q) => q.hp < 500, snowman: (q) => q.hp < 500, spring: (q) => q.hp < 500, wall: () => true };
  for (const id of TRAP_IDS) { const { m, S, at } = trapRig(id); assert.equal(S.order(0, { k: 'trap', id, ...at }), ''); fight(S); run(m, 0.8); const q = mob(S, 'imp', at.x * 1.02, at.z * 1.02, 500); q.stun = m.time + 3; const ev = run(m, 0.9); assert.ok(see[id](q, m), id); if (id === 'spring') assert.ok(types(ev).includes('trapGo')); assert.ok(TRAPS[id].name && TRAPS[id].en && TRAPS[id].desc && TRAPS[id].den); m.dispose(); }
  const { m, S, at } = trapRig('frost'); assert.equal(S.order(0, { k: 'trap', id: 'frost', x: 0, z: 0 }), 'far'); assert.equal(S.order(0, { k: 'trap', id: 'frost', x: 40, z: 0 }), 'far'); assert.equal(S.order(0, { k: 'trap', id: 'frost', x: NaN, z: 0 }), 'bad'); S.order(0, { k: 'trap', id: 'frost', ...at }); assert.equal(S.order(0, { k: 'trap', id: 'syrup', x: at.x + 0.3, z: at.z }), 'near'); while (S.traps.length < S.trapMax()) S._lay('frost', 12, 12, 0); assert.equal(S.order(0, { k: 'trap', id: 'frost', x: at.x + 4, z: at.z }), 'full'); m.dispose();
});

test('搭配：冻住的挨炸翻倍；冷的着火会炸开；糖浆上的火会蔓延；电沿着变冷的多跳几个', () => {
  const { m, S } = setup(); fight(S); const a = mob(S, 'imp', 9, 0, 1000), b = mob(S, 'imp', 9, 6, 1000); S.mobs.freeze(a, 3); S.mobs.hurt(a, 100, { by: 0, src: 'item', blast: true, x: 9, y: 1, z: 0 }); S.mobs.hurt(b, 100, { by: 0, src: 'item', blast: true, x: 9, y: 1, z: 6 }); assert.equal(1000 - a.hp, 100 * MIX.shatter); assert.equal(1000 - b.hp, 100);
  const c = mob(S, 'imp', -9, 0, 1000), d = mob(S, 'imp', -9, 1.2, 1000); S.mobs.chill(c, 70, 0); S.mobs.ignite(c, 0, 5); const ev = m.drain(); assert.ok(ev.some((e) => e.type === 'mix' && e.kind === 'burst')); assert.ok(c.hp < 1000 && d.hp < 1000);
  const L = [0, 1.5, 3].map((o) => mob(S, 'imp', o, 12, 1000)); for (const q of L) { q.sticky = m.time + 5; q.stun = m.time + 3; } S.mobs.ignite(L[0], 0, 9); run(m, 2.4, () => { for (const q of L) q.sticky = m.time + 1; }); assert.ok(L.every((q) => q.hp < 1000)); const count = (cold) => { const G = [0, 1, 2, 3, 4, 5].map((o) => mob(S, 'imp', -12 + o * 2, -14, 1000)); if (cold) for (const q of G) S.mobs.chill(q, 40, 0); S.mobs.zap(G[0], 10, MIX.zapN, 0, 'arm'); const n = G.filter((q) => q.hp < 1000).length; for (const q of G) S.mobs.hurt(q, 1e5, { by: 0, src: 'arm', x: 0, y: 0, z: 0 }); return n; }; assert.ok(count(true) > count(false)); m.dispose();
});

test('道具：六种都能用，用完就没有，有冷却，满了不浪费', () => {
  const { m, S, P } = setup(); rich(S); const p = P[0]; for (const id of ITEM_IDS) { assert.equal(S.order(0, { k: 'item', id }), ''); assert.ok(ITEMS[id].name && ITEMS[id].den); } fight(S); p.snow = 200; assert.equal(S.order(0, { k: 'use', id: 'flask' }), 'full'); p.snow = 0; assert.equal(S.order(0, { k: 'use', id: 'flask' }), ''); assert.equal(p.snow, 140); assert.equal(S.order(0, { k: 'use', id: 'cocoa' }), 'cool'); run(m, 1.1); p.hp = 20; assert.equal(S.order(0, { k: 'use', id: 'cocoa' }), ''); assert.ok(p.hp >= 90); run(m, 1.1);
  assert.equal(S.order(0, { k: 'use', id: 'kit' }), 'full'); S.tower.hp = 100; assert.equal(S.order(0, { k: 'use', id: 'kit' }), ''); assert.ok(Math.abs(S.tower.hp - 100 - S.tower.hpMax * ITEMS.kit.fix) < 1); run(m, ITEMS.kit.cool + 0.1); const q = mob(S, 'imp', 9, 0, 3000); assert.equal(S.order(0, { k: 'use', id: 'chime' }), ''); assert.ok(q.frozen > m.time); run(m, 3.1); q.x = q.px = 12; q.z = q.pz = 0; q.stun = m.time + 4; aimAt(p, 12, 0, 0); run(m, 0.05); assert.equal(S.order(0, { k: 'use', id: 'works' }), ''); const hp = q.hp; run(m, 2.5); assert.ok(q.hp < hp - 60); run(m, 1);
  assert.equal(S.order(0, { k: 'use', id: 'sock' }), ''); const c = p.sg.coins; S.earn(p, 10); assert.equal(p.sg.coins - c, 20); assert.equal(S.order(0, { k: 'use', id: 'sock' }), 'none'); m.dispose();
});

const siegeRig = (id, x, z, w = 9) => { const { m, S, P } = setup(1); fight(S, w); S.tower.hp = S.tower.hpMax = 1e6; P[0].cmd.fire = false; const q = mob(S, id, x, z); return { m, S, p: P[0], q, hurt: () => 1e6 - S.tower.hp }; };
test('捣蛋鬼各有各的路数：走来砸墙、站远处扔、爬上塔顶、自爆、助威、飞来投弹、空投', () => {
  for (const id of ['imp', 'runner', 'shield']) { const r = siegeRig(id, 0, 13); run(r.m, 12); assert.ok(r.hurt() > 0, id); r.m.dispose(); }
  { const r = siegeRig('thrower', 0, 20); const ev = run(r.m, 14); assert.ok(types(ev).includes('foeToss')); assert.ok(Math.hypot(r.q.x, r.q.z) > 8); r.m.dispose(); }
  { const r = siegeRig('climber', 0, 13); const ev = run(r.m, 12); assert.ok(types(ev).includes('climbed')); assert.equal(r.q.state, 'top'); assert.ok(r.p.hp < 100 || r.hurt() > 0); r.m.dispose(); }
  { const r = siegeRig('bomber', 0, 12); run(r.m, 10); assert.ok(!r.q.alive && r.hurt() >= MOBS[KIND.bomber].dmg * 0.9); r.m.dispose(); }
  { const r = siegeRig('drummer', 0, 16), a = mob(r.S, 'imp', 1.5, 16); run(r.m, 1.2); assert.ok(a.buff > r.m.time); r.m.dispose(); }
  { const r = siegeRig('flyer', 0, 25); const ev = run(r.m, 16); assert.ok(r.q.y > 4); assert.ok(types(ev).includes('foeToss')); r.m.dispose(); }
  { const r = siegeRig('balloon', 0, 14); run(r.m, 14); assert.ok(r.S.mobs.list.some((q) => q.T.id === 'imp' && q.state === 'top')); r.m.dispose(); }
  { const r = siegeRig('shield', 0, 12); r.q.yaw = 0; const hp = r.q.hp; r.S.mobs.hurt(r.q, 20, { by: 0, src: 'arm', x: 0, y: 1, z: 11, dx: 0, dz: 1 }); const front = hp - r.q.hp; r.S.mobs.hurt(r.q, 20, { by: 0, src: 'arm', x: 0, y: 1, z: 13, dx: 0, dz: -1 }); assert.ok(front < 8 && hp - r.q.hp - front === 20); r.m.dispose(); }
});

test('巨人：走到塔下抬手砸塔；抬手时狠打脑袋能打断，倒地时更疼。飞艇：齐射前先亮出落点，还会空投', () => {
  { const r = siegeRig('giant', 0, 14, 5); const ev = run(r.m, 14); assert.ok(types(ev).includes('wind') && types(ev).includes('slam')); assert.ok(r.hurt() >= MOBS[KIND.giant].dmg); let guard = 0; while (!r.q.wind && guard++ < 1200) r.m.step(TICK); assert.ok(r.q.wind); const h = r.hurt(); r.S.mobs.hurt(r.q, r.q.hpMax * (MOB.slam.stag + 0.01), { by: 0, src: 'arm', head: true, x: 0, y: 4, z: 5 }); const e2 = run(r.m, 1.6); assert.ok(types(e2).includes('stagger')); assert.equal(r.hurt(), h); r.m.dispose(); }
  { const r = siegeRig('ship', 0, 25, 10); const ev = run(r.m, 30); assert.ok(types(ev).includes('warn')); assert.ok(r.hurt() > 0); assert.ok(r.S.mobs.list.some((q) => q !== r.q), 'cargo'); r.m.dispose(); }
});

test('塔倒了就结束，记下撑过的波数；人倒下不会结束；掉下去能爬回来', () => {
  const { m, S, P } = setup(); fight(S, 6); S.hurt(P[0], 9999, null); run(m, 1); assert.equal(m.state, 'playing'); run(m, SIEGE.down(6)); const p = P[0]; assert.ok(p.alive); put(p, S.half + 1.2, 0.2, 0); p.cmd.yaw = Math.PI / 2; run(m, 6, () => { p.cmd.mz = -1; p.cmd.jump = true; p.cmd.mx = 0; }); const up = p.y > TOWER.y - 0.2; p.cmd.mz = 1; if (!up) { put(p, S.half + 1.2, 0.2, 0); run(m, 6, () => { p.cmd.jump = true; }); } assert.ok(p.y > TOWER.y - 0.2, 'y' + p.y); p.cmd.jump = false; const ev = []; S.damage(1e6, 0, 0, 0, null); ev.push(...m.drain()); assert.equal(m.state, 'over'); assert.ok(types(ev).includes('fall')); assert.equal(S.phase, 'over'); m.dispose();
});

test('主题、设施、炮塔都有中英文名字与说明', () => {
  for (const t of [...Object.values(THEMES), ...Object.values(BOSS_THEMES), ...MOBS]) assert.ok(t.name && t.en); for (const t of [...Object.values(GUNS), ...Object.values(FACS), ...Object.values(CORES), ...Object.values(ITEMS)]) assert.ok(t.name && t.en && t.desc && t.den); assert.ok(themeOf('giant') && themeOf('mix'));
});

test('转动的塔角把塔脚的捣蛋鬼甩出去：离得远的、停着不转时都不受影响，巨人甩不动', () => {
  const { m, S, P } = setup(1), p = P[0]; fight(S, 5); helm(m, S, p); const r = S.sweep + 0.5, at = (a) => [Math.sin(a) * r, Math.cos(a) * r], near = mob(S, 'imp', ...at(-Math.PI / 4 + 0.35), 5000), far = mob(S, 'imp', 0, r + 4, 5000), big = mob(S, 'giant', ...at(Math.PI / 4 - 0.35), 9e4);
  for (const q of [near, far, big]) q.stun = m.time + 9; let ev = run(m, 0.5); assert.ok(!ev.some((e) => e.type === 'fling')); near.stun = far.stun = m.time + 9; const d0 = Math.hypot(near.x, near.z); p.cmd.mx = -1; ev = run(m, 1.1); p.cmd.mx = 0;
  const f = ev.filter((e) => e.type === 'fling'); assert.deepEqual([...new Set(f.map((e) => e.id))], [near.id], types(ev).join()); assert.ok(near.hp < 5000); run(m, 0.9); assert.ok(Math.hypot(near.x, near.z) > d0 + 2.5, '甩出去 ' + (Math.hypot(near.x, near.z) - d0).toFixed(1)); assert.ok(Math.hypot(far.x, far.z) < r + 5 && S.sum.whirl > 0); m.dispose();
});

test('塔的耐久在一波里掉到六成、三成五、一成五时积雪各滑落一次，把塔脚的人冲开并冻住；守住一波塔会修好一部分', () => {
  const { m, S } = setup(1), T = S.tower; fight(S, 5); S.slid = 0; const q = mob(S, 'shield', 0, -S.half - 2, 5000), far = mob(S, 'shield', 0, -S.half - 14, 5000); S.damage(T.hpMax * 0.3, 0, 2, -4); assert.ok(!types(run(m, 0.1)).includes('slide'));
  S.damage(T.hpMax * 0.15, 0, 2, -4); assert.equal(types(run(m, 0.1)).filter((k) => k === 'slide').length, 1); assert.ok(q.frozen > m.time + 2 && q.hp < 5000 && far.hp === 5000 && far.frozen === 0); run(m, 1); assert.ok(Math.hypot(q.x, q.z) > S.half + 3.5);
  S.damage(1, 0, 2, -4); assert.ok(!types(run(m, 0.1)).includes('slide'), '同一档只有一次'); S.damage(T.hpMax * 0.22, 0, 2, -4); assert.ok(types(run(m, 0.1)).includes('slide')); S.damage(T.hpMax * 0.2, 0, 2, -4); assert.ok(types(run(m, 0.1)).includes('slide')); assert.equal(S.slid, 3);
  const hp = T.hp, lost = T.hpMax - hp; for (const o of [...S.mobs.list]) S.mobs.hurt(o, 1e6, { by: 0, src: 'arm', x: 0, y: 0, z: 0 }); S.queue = []; assert.ok(types(run(m, 0.2)).includes('cleared')); assert.ok(Math.abs(T.hp - hp - lost * SIEGE.mend) < 2); m.dispose();
});

test('塔的等级没有上限：六级以后每升一级，耐久、价格和所有伤害都再多一些', () => {
  const { m, S, P } = setup(1); S.tower.lv = 6; S._cap(); const hp = S.tower.hpMax, dm = S.gunDmg({ kind: 'hail', lv: 4 }, true), hand = S.dmgMul(P[0]), price = S.quote('lv').cost; assert.ok(price > TOWER.up[5]); rich(S); for (let i = 0; i < 5; i++) assert.equal(S.order(0, { k: 'fund', key: 'lv' }), '');
  assert.equal(S.tower.lv, 11); assert.equal(S.tower.hpMax, Math.round(hp + 5 * TOWER.more.hp)); assert.ok(Math.abs(S.gunDmg({ kind: 'hail', lv: 4 }, true) / dm - 1.5) < 1e-9 && Math.abs(S.dmgMul(P[0]) / hand - 1.5) < 1e-9); assert.ok(S.quote('lv').cost > price * 1.9 && S.quote('lv').ok); assert.equal(towerHp(3), TOWER.hp[2]); assert.equal(towerCost(4), TOWER.up[3]); assert.equal(towerDmg(6), 1); assert.ok(S.trapMax() >= TOWER.traps[5]); run(m, 1); m.dispose();
});

test('不卡玩家：新手水平的人单人守塔，也能守过第 20 波', () => {
  for (const s of [3, 21]) { const r = playOne(s, 1, 'easy', {}, 'normal', 21); assert.deepEqual(r.faults, []); assert.ok(r.wave >= 20, `种子 ${s} 只到第 ${r.wave} 波`); }
});

test('电脑守塔能打完整局：不报错、不卡关，同一种子结果相同；人多也打得起来', () => {
  const a = playOne(11, 1, 'normal', {}, 'normal', 14), b = playOne(11, 1, 'normal', {}, 'normal', 14), c = playOne(12, 4, 'normal', { helm: 4 }, 'normal', 12); const s = summary([a, c]); assert.deepEqual(s.faults, []); assert.equal(s.stuck, 0); assert.equal(a.wave, b.wave); assert.equal(a.time, b.time); assert.ok(a.wave >= 2 && a.time < 2400); assert.ok(c.wave >= 2);
});
