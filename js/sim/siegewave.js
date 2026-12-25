// 无尽抵御：每一波来些什么。备战一开始就定好并公开，大家可以照着预告布置。
import { MOBS, KIND, THEMES, SIEGE, budget, themeOf } from '../data/siege.js';

const OPEN = ['mix', 'rush', 'pitch', 'climb'];        // 前几波按顺序认识新面孔
/**
 * @param {number} w 第几波 @param {number} n 真人数 @param {any} rng
 * @returns {{n:number, theme:string, dirs:number[], squads:{at:number, side:number, kinds:number[]}[], count:number[], total:number, tough:number}}
 */
export function plan(w, n, rng, last = '') {
  const boss = w % 5 === 0, k = w / 5; let theme;
  if (boss) theme = k >= 4 && k % 2 === 0 ? 'duo' : k % 2 ? 'giant' : 'ship';
  else if (w <= OPEN.length) theme = OPEN[w - 1];
  else { const L = Object.keys(THEMES).filter((id) => THEMES[id].from <= w && id !== last); theme = THEMES.ring.from <= w && last !== 'ring' && w % 5 === 4 ? 'ring' : rng.pick(L); }
  const T = themeOf(theme), dirs = pickDirs(w < 3 ? 1 : w < 9 ? Math.min(2, T.dirs) : T.dirs, rng), count = MOBS.map(() => 0), kinds = [], most = SIEGE.most + SIEGE.mostUp * (n - 1), full = budget(w) * (1 + SIEGE.crowd * (n - 1)) * (boss ? 0.62 : 1);
  let left = full;
  const mix = Object.entries(T.mix).filter(([id]) => MOBS[KIND[id]].from <= w || theme === 'climb'), sum = mix.reduce((a, [, v]) => a + v, 0);
  while (left > 0.6 && kinds.length < most) { let r = rng() * sum, id = mix[0][0]; for (const [i, v] of mix) { r -= v; if (r <= 0) { id = i; break; } } const c = KIND[id]; kinds.push(c); left -= MOBS[c].cost; }
  const tough = left > 1 ? full / (full - left) : 1;   // 人数到顶后，剩下的份量变成体力
  // 分成小队：同一队从同一个方向一起来，队与队之间留出喘息
  const squads = [], size = Math.min(7, 3 + Math.floor(w / 4) + (n > 2 ? 1 : 0)), span = Math.min(52, 14 + w * 1.6); kinds.sort((a, b) => rank(a) - rank(b));
  const groups = Math.max(1, Math.ceil(kinds.length / size)); for (let i = 0; i < groups; i++) squads.push({ at: groups > 1 ? (i / (groups - 1)) * span : 0, side: dirs[i % dirs.length], kinds: [] });
  kinds.forEach((c, i) => squads[i % groups].kinds.push(c));
  if (T.boss) T.boss.forEach((id, i) => squads.push({ at: 3 + i * 9, side: dirs[i % dirs.length], kinds: [KIND[id]] }));
  squads.sort((a, b) => a.at - b.at); for (const s of squads) for (const c of s.kinds) count[c]++;
  return { n: w, theme, dirs, squads, count, tough, total: count.reduce((a, b) => a + b, 0) };
}
const rank = (c) => (MOBS[c].id === 'shield' ? 0 : MOBS[c].id === 'imp' ? 1 : MOBS[c].id === 'drummer' ? 3 : 2);   // 每队都先分到锅盖兵，再分其他
function pickDirs(n, rng) { const a = [0, 1, 2, 3]; for (let i = 3; i > 0; i--) { const j = rng.int(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, n).sort(); }
