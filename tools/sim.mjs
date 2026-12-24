// 无界面批量模拟：检验 AI 与数值平衡。
//   node tools/sim.mjs                        两种模式 × 三种难度，各 12 局
//   node tools/sim.mjs --seeds 30 --mode ffa --diff normal
//   node tools/sim.mjs --duel 200             同水平 1 对 1，各级武器两两对战
//   node tools/sim.mjs --human easy           0 号玩家按“真人”对待，用指定水平的替身（beginner|easy|normal|hard）
//   --jobs 3 并行进程数   --json 只输出 JSON
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { TICK, WEAPONS, MODES, SNOW, DIFFICULTY, PLAYER } from '../js/config.js';
import { World } from '../js/sim/world.js';
import { Match } from '../js/sim/game.js';
import { Bots } from '../js/sim/bots.js';
import { LAYOUT } from '../js/map/layout.js';

/** 第一次玩的人：反应慢、瞄不准、很少横移，比“轻松”AI 更弱一点 */
export const BEGINNER = { ...DIFFICULTY.easy, turn: 3.6, aim: 4.2, vlag: 0.5, think: 0.75, sight: 38, react: [0.8, 1.3], err: 0.095, settle: 1.4, lead: 0.3, pace: 1.5, burst: [5, 12], strafe: 0.35, dodge: 0, cover: 0.1, crowd: 9 };
const skill = (s) => (s === 'beginner' ? BEGINNER : s);

export function runMatch({ mode, diff, seed, human = null, world = null, onStep = null }) {
  world = world || new World(LAYOUT);
  const n = MODES[mode].players, roster = [];
  for (let i = 0; i < n; i++) roster.push({ name: 'P' + i, team: i % 2, bot: true, skin: i });
  const m = new Match({ world, layout: LAYOUT, mode, roster, seed });
  const bots = new Bots(m, diff, seed + 1, human ? { skill: { 0: skill(human) } } : {});
  if (human) m.players[0].bot = false; // 其余 AI 按真人规则对待它
  const W = () => WEAPONS.map(() => 0), out = {
    mode, diff, seed, ko: W(), koHead: 0, shots: W(), hits: W(), ttk: W(), ttkN: W(), reach: n, first: Array.from({ length: n }, () => [0, null, null, null]), hold: W(),
    pick: {}, props: 0, self: 0, stuck: 0, idle: 0, alive: 0, noFight: 0, goals: {}, crowd: 0, crowdN: 0, maxCrowd: 0, nan: 0, oob: 0, cpu: 0, steps: 0, flips: 0, upCancel: 0, upStart: 0, upgrades: 0,
  };
  if (m.grab) out.grab = { spawn: 0, take: 0, put: 0, hit: 0, ko: 0, gone: 0, deliver: [0, 0], carry: 0, wait: 0, waitN: 0, field: 0, dead: 0, lead: 0, runs: [], tiers: 0 }; // 抢礼物
  const grabAt = new Map(); let lead = 0;
  const eng = new Map(), hitOf = new Set(), st = m.players.map(() => ({ x: 0, z: 0, t: 0, idle: 0, stuck: 0, lastAct: 0, mx: 0, mz: 0 }));
  const max = (m.rules.time + 70) / TICK; let t0 = 0;
  for (let k = 0; k < max && m.state !== 'over'; k++) {
    const a = performance.now(); bots.update(TICK); m.step(TICK); out.cpu += performance.now() - a; out.steps++;
    if (m.state === 'playing' && !t0) t0 = m.time;
    for (const e of m.drain()) {
      if (e.type === 'shoot' || e.type === 'throw') { out.shots[e.slot]++; st[e.p].lastAct = m.time; }
      else if (e.type === 'hit') {
        if (e.victim !== e.attacker) { const key = e.attacker * 100 + e.victim, g = eng.get(key); if (!g || m.time - g.l > 5) eng.set(key, { s: m.time, l: m.time }); else g.l = m.time; const hk = m.time + ':' + e.attacker + ':' + e.slot; if (!hitOf.has(hk)) { hitOf.add(hk); out.hits[e.slot]++; if (hitOf.size > 200) hitOf.clear(); } }
      } else if (e.type === 'ko') {
        if (e.victim === e.attacker) { out.self++; continue; }
        out.ko[e.slot]++; if (e.head) out.koHead++; const key = e.attacker * 100 + e.victim, g = eng.get(key); if (g) { out.ttk[e.slot] += m.time - g.s; out.ttkN[e.slot]++; eng.delete(key); }
      } else if (e.type === 'upgrade') { out.upgrades++; if (out.first[e.p][e.tier] === null) out.first[e.p][e.tier] = m.time - t0; } else if (e.type === 'upgradeStart') out.upStart++; else if (e.type === 'upgradeCancel') out.upCancel++;
      else if (out.grab && (e.type.startsWith('parcel') || e.type === 'deliver')) {
        const g = out.grab, k = e.id; if (e.type === 'parcelSpawn') { g.spawn++; grabAt.set(k, { s: m.time, c: 0 }); } else if (e.type === 'parcelTake') { g.take++; const q = grabAt.get(k); if (q.s) { g.wait += m.time - q.s; g.waitN++; q.s = 0; q.f = m.time; } } else if (e.type === 'parcelDrop') g[e.why]++; else if (e.type === 'parcelGone') g.gone++;
        else { g.deliver[e.team]++; g.runs.push(m.time - grabAt.get(k).f); const d = Math.sign(m.teamScore[0] - m.teamScore[1]); if (d && d !== lead) { if (lead) g.lead++; lead = d; } }
      } else if (e.type === 'pickup') out.pick[e.effect] = (out.pick[e.effect] || 0) + 1; else if (e.type === 'propBreak') out.props++;
    }
    if (m.state !== 'playing') continue;
    if (k % 6 === 0) {
      if (out.grab) { out.grab.field += m.grab.parcels.length; out.grab.carry += m.grab.parcels.filter((q) => q.by >= 0).length; }
      let fighting = 0;
      for (const b of bots.brains) {
        const p = b.p, s = st[p.id]; if (!p.alive) { s.t = m.time; s.x = p.x; s.z = p.z; s.idle = s.stuck = 0; continue; }
        out.alive++; out.hold[p.tier]++; out.goals[b.goal.type] = (out.goals[b.goal.type] || 0) + 1;
        if (!(p.x === p.x && p.y === p.y && p.z === p.z && p.yaw === p.yaw && p.hp === p.hp && p.snow === p.snow)) out.nan++;
        const B = world.bounds; if (p.x < B.minX || p.x > B.maxX || p.z < B.minZ || p.z > B.maxZ || p.y < world.heightAt(p.x, p.z) - 0.2) out.oob++;
        const sp = Math.hypot(p.x - s.x, p.z - s.z) / 0.1, want = Math.hypot(p.cmd.mx, p.cmd.mz); s.x = p.x; s.z = p.z;
        s.stuck = want > 0.5 && sp < 1 ? s.stuck + 0.1 : 0; if (s.stuck > 1) { out.stuck++; if (onStep) onStep('stuck', b, m); }
        s.idle = want < 0.2 && !p.collecting && p.upgrading <= 0 && !p.charging && p.reloading <= 0 && m.time - s.lastAct > 1.5 && !(b.goal.type === 'heal') ? s.idle + 0.1 : 0; if (s.idle > 1.5) { out.idle++; if (onStep) onStep('idle', b, m); }
        if (k % 24 === 0) { if (b.goal.type !== 'fight' && s.mt === 'n' && p.vx * s.mx + p.vz * s.mz < -7) out.flips++; s.mx = p.vx; s.mz = p.vz; s.mt = b.goal.type !== 'fight' ? 'n' : 'f'; } // 非交战时的掉头
        if (m.time - s.lastAct < 2) fighting++;
      }
      if (!fighting) out.noFight++;
      const w0 = bots.watch[0]; if (m.players[0].alive) { out.crowd += w0; out.crowdN++; out.maxCrowd = Math.max(out.maxCrowd, w0); }
    }
  }
  out.dur = m.time - t0; out.ot = m.overtime; out.byTarget = m.timeLeft > 0 && !m.overtime; out.winner = m.winner;
  const r = m.ranking(); out.scores = r.map((p) => p.stats.ko); out.rank0 = r.findIndex((p) => p.id === 0); out.me = { ko: m.players[0].stats.ko, down: m.players[0].stats.down };
  out.team = m.teamScore; out.snow = m.players.reduce((s, p) => s + p.stats.snow, 0) / n; out.persona = {}; for (const b of bots.brains) (out.persona[b.persona] = out.persona[b.persona] || []).push(b.p.stats.ko);
  if (bots.brains[0]) bots.brains.forEach((b) => b.release());
  m.dispose();
  return out;
}

/** 固定武器等级的 1 对 1，返回高一级胜率 */
export function runDuel({ ta, tb, n, diff = 'normal', seed = 1, world = null }) {
  world = world || new World(LAYOUT); let win = 0, lose = 0, draw = 0, time = 0;
  for (let i = 0; i < n; i++) {
    const swap = i % 2, m = new Match({ world, layout: LAYOUT, mode: 'ffa', roster: [{ name: 'a', team: 0, bot: true }, { name: 'b', team: 1, bot: true }], seed: seed + i, rules: { countdown: 0.01, target: 1, time: 999 } });
    m.canUpgrade = () => false; m.pickups.length = 0;
    const bots = new Bots(m, diff, seed + i * 13, { persona: { 0: 'all', 1: 'all' } }), nav = bots.nav, rng = m.rng; let a = 0, b = 0;
    for (let k = 0; k < 4000; k++) { a = nav.nodes[rng.int(nav.nodes.length)]; b = nav.nodes[rng.int(nav.nodes.length)]; const d = Math.hypot(nav.x[a] - nav.x[b], nav.z[a] - nav.z[b]); if (d > 12 && d < 26 && world.clear(nav.x[a], nav.y[a] + 1.3, nav.z[a], nav.x[b], nav.y[b] + 1, nav.z[b])) break; }
    [a, b].forEach((q, j) => { const p = m.players[j], r = j ? a : b; p.tier = p.slot = (j === swap ? ta : tb); for (let s = 1; s <= p.tier; s++) p.mag[s] = WEAPONS[s].mag; p.snow = SNOW.max; p.x = nav.x[q]; p.y = nav.y[q]; p.z = nav.z[q]; p.yaw = p.cmd.yaw = Math.atan2(p.x - nav.x[r], p.z - nav.z[r]); });
    bots.brains.forEach((q) => q.reset());
    let k = 0; for (; k < 60 / TICK && m.state !== 'over'; k++) { bots.update(TICK); m.step(TICK); m.drain(); for (const p of m.players) p.hurtAt = Math.max(p.hurtAt, m.time - 5.9); }
    time += k * TICK; const A = m.players[swap], B = m.players[1 - swap];
    if (A.stats.ko > B.stats.ko || (!B.stats.ko && B.stats.down)) win++; else if (B.stats.ko > A.stats.ko || A.stats.down) lose++; else draw++;
    m.dispose();
  }
  return { ta, tb, win, lose, draw, rate: win / Math.max(1, win + lose), time: time / n };
}

// ---------- 命令行 ----------
const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain && process.send) {
  const world = new World(LAYOUT);
  process.on('message', (j) => { process.send(j.duel ? runDuel({ ...j.duel, world }) : runMatch({ ...j, world })); });
} else if (isMain) {
  const A = process.argv.slice(2), arg = (k, d) => { const i = A.indexOf('--' + k); return i < 0 ? d : A[i + 1] && !A[i + 1].startsWith('--') ? A[i + 1] : true; };
  const seeds = +arg('seeds', 12), modes = String(arg('mode', 'ffa,team')).split(','), diffs = String(arg('diff', 'easy,normal,hard')).split(','), human = arg('human', null), base = +arg('base', 100);
  const jobs = []; if (A.includes('--duel')) { const n = arg('duel', 200) === true ? 200 : +arg('duel', 200), c = 25; for (const d of String(arg('diff', 'normal')).split(',')) for (const [x, y] of [[1, 0], [2, 1], [3, 2], [2, 0], [3, 1], [3, 0], [1, 1]]) for (let i = 0; i < n; i += c) jobs.push({ duel: { ta: x, tb: y, n: c, diff: d, seed: base + i * 7 } }); } else for (const mode of modes) for (const diff of diffs) for (let i = 0; i < seeds; i++) jobs.push({ mode, diff, seed: base + i * 17, human });
  const res = await pool(jobs, +arg('jobs', 3));
  if (A.includes('--json')) console.log(JSON.stringify(res)); else if (A.includes('--duel')) printDuel(jobs, res); else for (const mode of modes) for (const diff of diffs) print(mode, diff, res.filter((r) => r.mode === mode && r.diff === diff), human);
}

function pool(jobs, n) {
  return new Promise((ok, fail) => {
    const out = new Array(jobs.length); let next = 0, left = jobs.length; if (!left) ok(out);
    for (let w = 0; w < Math.min(n, jobs.length); w++) {
      const c = fork(fileURLToPath(import.meta.url)); let cur = -1;
      const go = () => { if (next < jobs.length) { cur = next++; c.send(jobs[cur]); } else c.kill(); };
      c.on('message', (r) => { out[cur] = r; cur = -1; if (--left === 0) ok(out); go(); }); c.on('exit', (code) => { if (cur >= 0) fail(new Error('子进程异常退出 ' + code)); }); go();
    }
  });
}

function printDuel(jobs, res) {
  const g = {}; res.forEach((r, i) => { const k = `${jobs[i].duel.diff} ${WEAPONS[r.ta].name} vs ${WEAPONS[r.tb].name}`; const q = g[k] = g[k] || { win: 0, lose: 0, draw: 0, time: 0, n: 0 }; q.win += r.win; q.lose += r.lose; q.draw += r.draw; q.time += r.time; q.n++; });
  for (const k in g) { const q = g[k]; console.log(`${k.padEnd(26, ' ')} 胜率 ${(100 * q.win / (q.win + q.lose)).toFixed(1)}%  平局 ${q.draw}  平均 ${(q.time / q.n).toFixed(1)}s`); }
}

function print(mode, diff, R, human) {
  if (!R.length) return;
  const N = R.length, n = MODES[mode].players, sum = (f) => R.reduce((s, r) => s + f(r), 0), avg = (f) => sum(f) / N, pc = (v) => (100 * v).toFixed(0) + '%', q = (a, p) => { a = [...a].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * p))]; }, vec = (k) => [0, 1, 2, 3].map((i) => sum((r) => r[k][i]));
  const ko = vec('ko'), K = ko.reduce((a, b) => a + b, 0), shots = vec('shots'), hits = vec('hits'), tt = vec('ttk'), tn = vec('ttkN'), hold = vec('hold'), Ht = hold.reduce((a, b) => a + b, 0), dur = R.map((r) => r.dur);
  console.log(`\n== ${MODES[mode].name} · ${DIFFICULTY[diff].name}${human ? ` · 真人替身 ${human}` : ''} · ${N} 局 ==`);
  console.log(`时长 平均 ${avg((r) => r.dur).toFixed(0)}s  P10–P90 ${q(dur, 0.1).toFixed(0)}–${q(dur, 0.9).toFixed(0)}s  达到目标分结束 ${pc(avg((r) => +r.byTarget))}  加时 ${pc(avg((r) => +r.ot))}  总击倒/局 ${(K / N).toFixed(1)}  自爆 ${avg((r) => r.self).toFixed(1)}  爆头击倒 ${pc(sum((r) => r.koHead) / K)}`);
  console.log('武器      击倒占比 持有时间 每分钟击倒 命中率 击倒用时');
  for (let i = 0; i < 4; i++) console.log(`${WEAPONS[i].name.padEnd(8, '　')} ${pc(ko[i] / K).padStart(5)} ${pc(hold[i] / Ht).padStart(8)} ${(ko[i] / (hold[i] * 0.1 / 60 || 1)).toFixed(2).padStart(9)} ${pc(hits[i] / Math.max(1, shots[i])).padStart(8)} ${(tt[i] / Math.max(1, tn[i])).toFixed(1).padStart(7)}s`);
  const reach = [1, 2, 3].map((t) => { const a = R.flatMap((r) => r.first.map((f) => f[t]).filter((v) => v !== null)); return `${WEAPONS[t].name} ${pc(a.length / (N * n))}（平均 ${(a.reduce((x, y) => x + y, 0) / Math.max(1, a.length)).toFixed(0)}s）`; });
  console.log('用上过：' + reach.join('  '));
  if (mode === 'ffa') console.log(`击倒数 第一 ${avg((r) => r.scores[0]).toFixed(1)}  第二 ${avg((r) => r.scores[1]).toFixed(1)}  中位 ${avg((r) => r.scores[n >> 1]).toFixed(1)}  末位 ${avg((r) => r.scores[n - 1]).toFixed(1)}`); else console.log(`比分 胜方 ${avg((r) => Math.max(...r.team)).toFixed(1)}  负方 ${avg((r) => Math.min(...r.team)).toFixed(1)}  个人第一 ${avg((r) => r.scores[0]).toFixed(1)}  末位 ${avg((r) => r.scores[n - 1]).toFixed(1)}`);
  if (R[0].grab) {
    const G = (f) => avg((r) => f(r.grab)), dl = R.map((r) => r.grab.deliver[0] + r.grab.deliver[1]), runs = R.flatMap((r) => r.grab.runs), win = (k) => R.filter((r) => r.winner === k).length;
    console.log(`礼包/局 出现 ${G((g) => g.spawn).toFixed(1)}  捡起 ${G((g) => g.take).toFixed(1)}  送达 ${avg((r) => r.grab.deliver[0] + r.grab.deliver[1]).toFixed(1)}（最少 ${Math.min(...dl)}）  被打掉 ${G((g) => g.hit).toFixed(1)}  倒下掉 ${G((g) => g.ko).toFixed(1)}  放下 ${G((g) => g.put).toFixed(1)}  没人捡 ${G((g) => g.gone).toFixed(1)}`);
    console.log(`第一次捡起前等 ${(sum((r) => r.grab.wait) / Math.max(1, sum((r) => r.grab.waitN))).toFixed(1)}s  从捡起到送达 中位 ${runs.length ? q(runs, 0.5).toFixed(0) : '-'}s  P90 ${runs.length ? q(runs, 0.9).toFixed(0) : '-'}s  场上平均 ${(sum((r) => r.grab.field) * 0.1 / sum((r) => r.dur)).toFixed(1)} 个，其中扛着 ${(sum((r) => r.grab.carry) * 0.1 / sum((r) => r.dur)).toFixed(1)} 个  领先易手 ${G((g) => g.lead).toFixed(1)} 次  西队胜 ${win(0)} 东队胜 ${win(1)} 平 ${win(-1)}`);
  }
  const pk = {}; R.forEach((r) => { for (const k in r.pick) pk[k] = (pk[k] || 0) + r.pick[k] / N; }); console.log('道具/局 ' + Object.entries(pk).map(([k, v]) => `${k} ${v.toFixed(1)}`).join('  ') + `  打碎雪墙 ${avg((r) => r.props).toFixed(1)}  升级 ${avg((r) => r.upgrades).toFixed(1)}  升级被打断 ${pc(sum((r) => r.upCancel) / Math.max(1, sum((r) => r.upStart)))}`);
  const al = sum((r) => r.alive), gs = {}; R.forEach((r) => { for (const k in r.goals) gs[k] = (gs[k] || 0) + r.goals[k]; }); console.log(`行为 卡住 ${pc(sum((r) => r.stuck) / al)}(${(100 * sum((r) => r.stuck) / al).toFixed(2)})  发呆 ${(100 * sum((r) => r.idle) / al).toFixed(2)}%  非战斗掉头/分 ${(sum((r) => r.flips) / (al * 0.1 / 60)).toFixed(1)}  全场无交火 ${pc(sum((r) => r.noFight) / (sum((r) => r.steps) / 6))}  目标 ${Object.entries(gs).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + ' ' + pc(v / al)).join(' ')}`);
  const ps = {}; R.forEach((r) => { for (const k in r.persona) (ps[k] = ps[k] || []).push(...r.persona[k]); }); console.log('性格平均击倒 ' + Object.entries(ps).map(([k, v]) => `${k} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}`).join('  ') + `  NaN ${sum((r) => r.nan)}  越界 ${sum((r) => r.oob)}  每步耗时 ${(sum((r) => r.cpu) / sum((r) => r.steps)).toFixed(3)}ms`);
  if (human) { const pos = R.map((r) => r.rank0 + 1); console.log(mode === 'ffa' ? `真人：第一名 ${pc(pos.filter((v) => v === 1).length / N)}  前三 ${pc(pos.filter((v) => v <= 3).length / N)}  平均名次 ${avg((r) => r.rank0 + 1).toFixed(1)}  击倒/倒下 ${avg((r) => r.me.ko).toFixed(1)}/${avg((r) => r.me.down).toFixed(1)}` : `真人队获胜 ${pc(avg((r) => +(r.winner === 0)))}  真人击倒/倒下 ${avg((r) => r.me.ko).toFixed(1)}/${avg((r) => r.me.down).toFixed(1)}`); console.log(`盯着真人的 AI 平均 ${(sum((r) => r.crowd) / Math.max(1, sum((r) => r.crowdN))).toFixed(2)}  最多 ${Math.max(...R.map((r) => r.maxCrowd))}`); }
}
