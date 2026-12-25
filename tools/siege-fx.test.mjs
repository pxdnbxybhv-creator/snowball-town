// 无尽抵御的特效自检：用真的模拟带动 Fx 和 SiegeView，不开浏览器也能查出报错、坏数值和超量的粒子。
// 画面好不好看这里看不出来，要在浏览器里看。运行：node --test tools/siege-fx.test.mjs（需要 Node 22.15 以上，低版本会跳过）
import test from 'node:test';
import assert from 'node:assert/strict';
import module from 'node:module';

const HERE = new URL('../', import.meta.url).href, ok = typeof module.registerHooks === 'function';
if (ok) module.registerHooks({ resolve(s, c, next) { return next(s === 'three' ? HERE + 'vendor/three.module.js' : s.startsWith('three/addons/') ? HERE + 'vendor/addons/' + s.slice(13) : s, c); } });

async function rig(quality, crew, seed) {
  globalThis.innerHeight ??= 720; globalThis.innerWidth ??= 1280;
  const THREE = await import('three'); THREE.TextureLoader.prototype.loadAsync = async () => new THREE.Texture();
  const { World } = await import('../js/sim/world.js'), { Match } = await import('../js/sim/game.js'), { Bots } = await import('../js/sim/bots.js'), { LAYOUT } = await import('../js/map/layout.js'), { Fx } = await import('../js/render/fx.js'), { SiegeView, poseMobs } = await import('../js/render/siege.js');
  const bad = [], fin = (k, o) => { for (const i in o) if (typeof o[i] === 'number' && !Number.isFinite(o[i])) bad.push(`${k}.${i}`); }, camera = new THREE.PerspectiveCamera(62, 1.7, 0.1, 900), stage = { scene: new THREE.Scene(), camera, quality, flash(...a) { fin('flash', a); }, stampSnow() {}, onEvent() {} };
  const world = new World(LAYOUT), fx = new Fx(stage, world); await fx.load(); const sv = new SiegeView(stage, world, { mat: new THREE.MeshStandardMaterial() }, { fx: { burst() {}, addSnowman() {} }, dropMob() {} }); fx.sv = sv; sv._mobs = () => {};   // 人物模型要读资源，这里不画
  const write = fx.ps._write, put = fx.sp.put, wave = fx.waves.add; fx.ps._write = function () { fin('ps', this.s); write.call(this); }; fx.sp.put = function (...a) { fin('sp', a); put.apply(this, a); }; fx.waves.add = function (...a) { fin('wave', a); wave.apply(this, a); };
  const m = new Match({ world, layout: LAYOUT, mode: 'siege', roster: Array.from({ length: crew }, (_, i) => ({ name: 'P' + i, team: 0, bot: true, skin: i })), seed, rules: { crew, level: 'normal' } }), bots = new Bots(m, 'normal', seed + 1, { siege: { helm: 1 } }); sv.setMatch(m); fx.reset();
  const view = { me: m.players[0], meId: 0, camera, alpha: 1, time: 0 }, dt = 1 / 60;
  const draw = (evs) => {
    const p = view.me; camera.position.set(p.x + Math.sin(p.yaw) * 4, p.y + 3, p.z + Math.cos(p.yaw) * 4); camera.lookAt(p.x, p.y + 1.5, p.z); camera.updateMatrixWorld(); poseMobs(m, 1, dt); for (const q of m.players) { q.rx = q.x; q.ry = q.y; q.rz = q.z; q.ryaw = q.yaw; }
    for (const e of evs) { sv.onEvent(e, m); fx.onEvent(e, m, view); } sv.update(dt, view, m); fx.update(dt, view, m);
  };
  return { m, bots, fx, bad, draw, step() { bots.update(dt); m.step(dt); draw(m.drain()); } };
}

test('打三波：三种画质都不报错、没有坏数值，粒子数不超上限', { skip: !ok }, async () => {
  const { SHOW } = await import('../js/data/siege.js');
  for (const [quality, crew] of [['low', 4], ['medium', 1], ['high', 8]]) {
    const r = await rig(quality, crew, 11), s = r.m.siege; let sec = 0, last = 0; const flow = [];
    for (let i = 0; i < 60 * 400 && r.m.state !== 'over' && (s.wave < 3 || s.phase === 'fight'); i++) { r.step(); if ((sec += 1 / 60) >= 1) { sec -= 1; flow.push(r.fx.ps.count - last); last = r.fx.ps.count; } }
    assert.ok(s.wave >= 3, `${quality} 应当打到第三波`); assert.deepEqual([...new Set(r.bad)], [], quality);
    assert.ok(flow.reduce((a, b) => a + b, 0) / flow.length < SHOW.budget[quality], `${quality} 平均每秒粒子数`); r.m.dispose?.();
  }
});

test('少见的场面逐个放一遍：巨人登场、落雪、甩人、升级、逢十的烟花、塔倒下', { skip: !ok }, async () => {
  const { MOBS } = await import('../js/data/siege.js'), r = await rig('high', 2, 5), n = 60; for (let i = 0; i < n; i++) r.step();
  const at = { x: 14, y: 0, z: -9 }, evs = [...MOBS.map((_, kind) => ({ type: 'mobSpawn', id: 900 + kind, kind, ...at })), ...MOBS.map((_, kind) => ({ type: 'mobDown', id: 900 + kind, kind, by: kind % 3 - 1, src: 'gun', ...at })),
    { type: 'fling', id: 1, x: 5, y: 0, z: 5, s: 1 }, { type: 'slide', r: 9, n: 3 }, { type: 'built', key: 'lv', n: 9 }, { type: 'built', key: 'ext', n: 1 }, { type: 'built', key: 'gun:2', n: 1 }, { type: 'wave', n: 10, theme: 'giant', dirs: [0, 1, 2, 3] }, { type: 'cleared', n: 10, bonus: 50 }, { type: 'explode', kind: 'mortar', r: 3, p: 0, ...at }, { type: 'fall', wave: 10 }];
  for (const e of evs) { const a = r.fx.ps.count; r.draw([e]); assert.ok(r.fx.ps.count > a, `${e.type} ${e.key ?? e.kind ?? ''} 应当有特效`); }
  for (let i = 0; i < 60 * 7; i++) r.draw([]); assert.deepEqual([...new Set(r.bad)], []); assert.equal(r.fx.show.late.length, 0, '排队的烟花都放完了');
  r.fx.reset(); assert.equal(r.fx.show.rate, 0); r.m.dispose?.();
});
