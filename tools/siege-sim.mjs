// 无尽抵御批量模拟：AI 守塔，看能撑到第几波、金币和伤害从哪来。
// 用法：node tools/siege-sim.mjs [局数=24] [人数=1] [AI 水平=normal] [起始种子=1] [限制 JSON] [难度=normal]
//       限制例：'{"gun":false}' 不上炮塔（炮塔全部托管）；'{"helm":3}' 三人以上时有人指挥；'{"buy":["gun","up"]}' 只买这些
//       node tools/siege-sim.mjs duel [局数=16]   同一座炮塔，托管和真人水平各打一遍，比每秒伤害
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { TICK } from '../js/config.js';
import { World } from '../js/sim/world.js';
import { Match } from '../js/sim/game.js';
import { Bots } from '../js/sim/bots.js';
import { LAYOUT } from '../js/map/layout.js';
import { GUN_IDS } from '../js/data/siege.js';
import { Flow } from '../js/sim/siegeflow.js';

let world = null; const W = () => (world = world || new World(LAYOUT));
/** 守一局，直到塔倒或到 cap 波 */
export function playOne(seed, n = 1, skill = 'normal', opt = {}, level = 'normal', cap = 40) {
  const roster = Array.from({ length: n }, (_, i) => ({ name: 'P' + i, team: 0, bot: true, skin: i })), m = new Match({ world: W(), layout: LAYOUT, mode: 'siege', roster, seed, rules: { crew: n, level } }), bots = new Bots(m, skill, seed + 1, { siege: opt });
  const S = m.siege, r = { seed, wave: 0, time: 0, sum: null, coins: 0, down: 0, hp: [], len: [], peak: 0, faults: [], stuck: 0 }; let at = 0;
  try {
    for (let k = 0; k < 7200 / TICK && m.state !== 'over' && S.wave < cap; k++) {
      bots.update(TICK); m.step(TICK); r.peak = Math.max(r.peak, S.mobs.list.length);
      for (const e of m.drain()) if (e.type === 'wave') at = m.time; else if (e.type === 'cleared') { r.hp.push(+(S.tower.hp / S.tower.hpMax).toFixed(2)); r.len.push(Math.round(m.time - at)); if (m.time - at > 200) r.stuck++; } else if (e.type === 'downed') r.down++;
    }
  } catch (err) { r.faults.push(String((err && err.stack) || err)); }
  r.wave = m.state === 'over' ? S.wave - 1 : S.wave; r.time = m.time; r.sum = S.sum; r.tower = { ...S.tower }; r.guns = S.guns.map((g) => (g.kind || '-') + g.lv); r.arm = m.players.map((p) => [p.sg.own, p.sg.lv, p.sg.core]); r.theme = S.next ? S.next.theme : ''; m.dispose(); return r;
}

/**
 * 一座炮塔对一群打不倒、不停走过来的靶子（走近了就换到远处），比每秒伤害。who：auto 托管，其余为操作者的水平；
 * kind 为 arm1 / arm2 / arm3 时改测手里的武器
 */
export function duel(seed, kind, who, lv = 1, secs = 80) {
  const m = new Match({ world: W(), layout: LAYOUT, mode: 'siege', roster: [{ name: 'P', team: 0, bot: true, skin: 0 }], seed, rules: { crew: 1 } }), auto = who === 'auto', arm = kind.startsWith('arm') ? +kind[3] : 0, S = m.siege, g = S.guns[0], p = m.players[0];
  const bots = new Bots(m, auto ? 'normal' : who, seed + 1, { siege: auto ? { still: true } : { buy: [], gun: !arm } }), F = Flow.for(W()), n = F.nav, spots = []; if (arm) { p.sg.own |= 1 << arm; p.tier = arm; p.sg.lv = lv; } else { g.kind = kind; g.lv = lv; }
  const from = S.gunAt(0); for (const a of n.nodes) { const x = n.x[a], z = n.z[a], d = Math.hypot(x, z); if (d > 17 && d < 23 && z < 0 && Math.abs(x) < -z * 0.75 && F.lanes[0].dist[a] < 60 && m.world.clear(from.x, from.y, from.z, x, n.y[a] + 0.9, z)) spots.push(a); }
  const put = (q) => { const a = m.rng.pick(spots); q.x = q.px = n.x[a]; q.z = q.pz = n.z[a]; q.y = q.py = q.T.air ? 9 : n.y[a]; q.node = a; q.state = q.T.air ? 'fly' : 'go'; q.vx = q.vz = 0; }; let t0 = 0, got = 0;
  for (let k = 0; k < (secs + 8) / TICK; k++) {
    bots.update(TICK); m.step(TICK); m.drain(); if (m.state !== 'playing') continue; S.tower.hp = S.tower.hpMax; p.hp = 100; p.snow = 200;
    if (S.phase === 'build') { S.wave = 5; S.phase = 'fight'; S.queue = [{ at: 1e9, side: 0, kinds: [0] }]; t0 = m.time; for (const c of [0, 0, 1, 1, 2, kind === 'mortar' ? 0 : 5, 0]) put(S.mobs.spawn(c, 0)); } if (m.time - t0 > secs) break;
    for (const q of S.mobs.list) { got += q.hpMax - q.hp; q.hp = q.hpMax = 1e5; if (Math.hypot(q.x, q.z) < 8 || q.z > -2) put(q); }
  } m.dispose(); return got / secs;
}

const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);
export function summary(rs) {
  const w = rs.map((r) => r.wave).sort((a, b) => a - b), src = {}; for (const r of rs) for (const k of ['arm', 'gun', 'auto', 'trap', 'item', 'mix', 'burn', 'whirl', 'slide']) src[k] = (src[k] || 0) + (r.sum[k] || 0); const all = Object.values(src).reduce((a, b) => a + b, 0) || 1; for (const k in src) src[k] = Math.round((src[k] / all) * 100) + '%';
  const end = {}; for (const r of rs) end[r.theme] = (end[r.theme] || 0) + 1; return { n: rs.length, wave: { min: w[0], mid: w[w.length >> 1], avg: +avg(w).toFixed(1), max: w[w.length - 1] }, minutes: +(avg(rs.map((r) => r.time)) / 60).toFixed(1), down: +avg(rs.map((r) => r.down)).toFixed(1), src, coins: Math.round(avg(rs.map((r) => r.sum.coins))), peak: Math.max(...rs.map((r) => r.peak)), stuck: rs.reduce((a, r) => a + r.stuck, 0), end, faults: rs.flatMap((r) => r.faults).slice(0, 2) };
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] === self) {
  if (process.argv[2] === '--child') { const j = JSON.parse(process.argv[3]), out = j.duel ? j.jobs.map((q) => ({ ...q, d: duel(q.seed, q.kind, q.who, q.lv) })) : j.seeds.map((s) => playOne(s, j.n, j.skill, j.opt, j.level)); process.send(out, () => process.exit(0)); } else {
    const cores = Math.max(1, cpus().length), run = (list) => Promise.all(list.map((j) => new Promise((ok, no) => { const c = fork(self, ['--child', JSON.stringify(j)]); c.on('message', ok); c.on('error', no); }))).then((a) => a.flat());
    if (process.argv[2] === 'duel') {
      const n = +(process.argv[3] || 16), jobs = []; const kinds = [...GUN_IDS, 'arm1', 'arm2', 'arm3'], whos = ['auto', 'easy', 'normal', 'hard']; for (const kind of kinds) for (const lv of [1, 4]) for (const who of whos) for (let s = 1; s <= n; s++) jobs.push({ seed: s, kind, who, lv });
      const out = await run(Array.from({ length: cores }, (_, i) => ({ duel: true, jobs: jobs.filter((_, k) => k % cores === i) }))); for (const kind of kinds) for (const lv of [1, 4]) console.log(kind, 'lv' + lv, whos.map((who) => who + ' ' + avg(out.filter((q) => q.kind === kind && q.lv === lv && q.who === who).map((q) => q.d)).toFixed(1)).join('  '));
    } else {
      const n = +(process.argv[2] || 24), crew = +(process.argv[3] || 1), skill = process.argv[4] || 'normal', s0 = +(process.argv[5] || 1), opt = JSON.parse(process.argv[6] || '{}'), level = process.argv[7] || 'normal', seeds = Array.from({ length: n }, (_, i) => s0 + i);
      const out = await run(Array.from({ length: Math.min(cores, n) }, (_, i) => ({ seeds: seeds.filter((_, k) => k % cores === i), n: crew, skill, opt, level }))); console.log(JSON.stringify(summary(out))); if (process.env.V) for (const r of out) console.log(JSON.stringify(r));
    }
  }
}
