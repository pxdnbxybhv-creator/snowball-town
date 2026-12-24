// 同种子对照：确认改动没有影响原有模式。先检出一份 main（git worktree add ../base main），再：node tools/same.mjs ../base
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
const here = resolve(import.meta.dirname, '..'), base = process.argv[2] && resolve(process.argv[2]);
if (!base) { console.log('用法：node tools/same.mjs <另一份检出的目录>'); process.exit(1); }
async function digest(root, seeds) {
  const im = (p) => import(pathToFileURL(resolve(root, 'js', p)).href), out = [];
  const { TICK, MODES } = await im('config.js'), { World } = await im('sim/world.js'), { Match } = await im('sim/game.js'), { Bots } = await im('sim/bots.js'), { LAYOUT } = await im('map/layout.js');
  for (const mode of ['ffa', 'team', 'xmas']) for (const seed of seeds) {
    const m = new Match({ world: new World(LAYOUT), layout: LAYOUT, mode, seed, roster: Array.from({ length: MODES[mode].players }, (_, i) => ({ name: 'P' + i, team: mode === 'ffa' ? i : mode === 'team' ? i % 2 : 0, bot: true })) }), b = new Bots(m, 'normal', seed + 1), h = createHash('sha1');
    let n = 0; for (let k = 0; k < 700 / TICK && m.state !== 'over'; k++) { b.update(TICK); m.step(TICK); const ev = m.drain(); n += ev.length; h.update(JSON.stringify(ev)); if (k % 60 === 0) h.update(JSON.stringify(m.players.map((p) => [p.x, p.y, p.z, p.hp, p.snow, p.alive]))); }
    out.push(`${mode} 种子 ${seed}：${m.time.toFixed(1)} 秒，${n} 个事件，胜者 ${m.winner}，${h.digest('hex').slice(0, 16)}`);
  }
  return out;
}
const a = await digest(base, [11, 12]), b = await digest(here, [11, 12]); let bad = 0;
a.forEach((s, i) => { const ok = s === b[i]; if (!ok) bad++; console.log(ok ? '一致  ' : '不同  ', s, ok ? '' : '→ ' + b[i]); }); process.exit(bad ? 1 : 0);
