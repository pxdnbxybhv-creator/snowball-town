// 圣诞特供批量模拟：全 AI 对局，统计胜率、最后一战比例、时长和各分支表现。
// 用法：node tools/xmas-sim.mjs [局数=200] [难度=normal] [起始种子=1]
//       node tools/xmas-sim.mjs 100 normal 1 only:frost   人类只投入某一分支
// 4 核机器上 200 局约 2–3 分钟（按核数并行）。
import { fork } from 'node:child_process';
import { cpus } from 'node:os';
import { fileURLToPath } from 'node:url';
import { TICK, XMAS } from '../js/config.js';
import { World } from '../js/sim/world.js';
import { Match } from '../js/sim/game.js';
import { Bots } from '../js/sim/bots.js';
import { LAYOUT } from '../js/map/layout.js';
import { xmasTeams } from '../js/sim/xmas.js';

let world = null;
// 调参：XMAS_TUNE='{"ghoulRespawn":6}' 临时覆盖 config.js 的 XMAS（只影响本次模拟）
if (process.env.XMAS_TUNE) { const t = JSON.parse(process.env.XMAS_TUNE); for (const k in t) if (t[k] && typeof t[k] === 'object') Object.assign(XMAS[k], t[k]); else XMAS[k] = t[k]; }
/** 跑一局，返回摘要 */
export function playOne(seed, difficulty = 'normal', policy = 'auto', side = 0) {
  world = world || new World(LAYOUT);
  const teams = xmasTeams(side), roster = teams.map((team, i) => ({ name: 'P' + i, team, bot: true, skin: i }));
  const pol = {}; roster.forEach((r, i) => { pol[i] = policy; });
  const m = new Match({ world, layout: LAYOUT, mode: 'xmas', roster, seed, rules: { policy: pol } }), bots = new Bots(m, difficulty, seed + 1);
  const r = { seed, winner: -1, time: 0, final: false, finalWon: false, infected: 0, ghoulKo: 0, perks: 0, faults: [] };
  let finalAt = -1;
  try {
    for (let k = 0; k < (m.rules.time + 200) / TICK && m.state !== 'over'; k++) {
      bots.update(TICK); m.step(TICK);
      for (const e of m.drain()) {
        if (e.type === 'infected') r.infected++;
        else if (e.type === 'turnStart') (r.turns || (r.turns = [])).push(+(m.time - (m.rules.countdown ?? 3)).toFixed(1));
        else if (e.type === 'ko') r.ghoulKo++;
        else if (e.type === 'perk') r.perks++;
        else if (e.type === 'final') { r.final = true; finalAt = m.time; }
      }
    }
  } catch (err) { r.faults.push(String(err && err.stack || err)); }
  r.winner = m.winner; r.time = m.time - (m.rules.countdown ?? 3); r.finalWon = r.final && m.winner === 0; r.finalLen = finalAt >= 0 ? m.time - finalAt : 0;
  m.dispose();
  return r;
}

export function summary(rs) {
  const n = rs.length, f = rs.filter((r) => r.final);
  return {
    n, humanWin: rs.filter((r) => r.winner === 0).length / n, final: f.length / n, finalWin: f.length ? f.filter((r) => r.finalWon).length / f.length : 0,
    minutes: rs.reduce((s, r) => s + r.time, 0) / n / 60, infected: rs.reduce((s, r) => s + r.infected, 0) / n, ghoulKo: rs.reduce((s, r) => s + r.ghoulKo, 0) / n,
    faults: rs.reduce((s, r) => s + r.faults.length, 0),
    t1: rs.reduce((s, r) => s + (r.turns ? r.turns[0] : 330), 0) / n, tf: f.length ? f.reduce((s, r) => s + r.turns[r.turns.length - 1], 0) / f.length : 0,
  };
}

const self = fileURLToPath(import.meta.url);
if (process.argv[1] === self) {
  if (process.argv[2] === '--child') {
    const [, , , from, to, diff, pol] = process.argv;
    const out = []; for (let s = +from; s < +to; s++) out.push(playOne(s, diff, pol));
    process.send(out); process.exit(0);
  }
  const n = +(process.argv[2] || 200), diff = process.argv[3] || 'normal', s0 = +(process.argv[4] || 1), pol = process.argv[5] || 'auto';
  const k = Math.max(1, Math.min(cpus().length, n)), per = Math.ceil(n / k), jobs = [];
  for (let i = 0; i < k; i++) { const a = s0 + i * per, b = Math.min(s0 + n, a + per); if (a >= b) continue; jobs.push(new Promise((res) => fork(self, ['--child', a, b, diff, pol]).on('message', res))); }
  const rs = (await Promise.all(jobs)).flat(), S = summary(rs);
  const pc = (x) => (x * 100).toFixed(1) + '%';
  console.log(`${pol} ${diff} ${S.n} 局：人类胜 ${pc(S.humanWin)}，进最后一战 ${pc(S.final)}，最后一战人类胜 ${pc(S.finalWin)}，平均 ${S.minutes.toFixed(2)} 分钟，感染 ${S.infected.toFixed(1)}，捣蛋鬼倒下 ${S.ghoulKo.toFixed(1)}，错误 ${S.faults}，首次感染 ${S.t1.toFixed(0)} 秒，进最后一战 ${S.tf.toFixed(0)} 秒`);
  if (S.faults) console.log(rs.find((r) => r.faults.length).faults[0]);
  if (process.env.JSON) console.log(JSON.stringify(S));
}
