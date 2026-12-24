// 圣诞特供：真人捣蛋鬼的三个大招（三选一，对全队生效，每倒下一次升 1 级）。数值在 js/config.js 的 XMAS.ult，规则在 js/sim/xmas.js。
import { XMAS } from '../config.js';

const U = XMAS.ult, pc = (v) => Math.round(v * 100);
export const ULTS = [
  { id: 'rush', name: '南瓜狂奔', en: 'Stampede', color: '#ffb02e', tag: '冲锋', ten: 'Charge', short: ['全队加速、出刀更快，不怕减速和冰冻', 'Whole team runs and slashes faster'],
    desc: (n) => { const v = ultStat('rush', n); return [`全队加速 ${pc(v.speed)}%，出刀更快，不怕减速和冰冻，持续 ${v.dur} 秒`, `The whole team runs ${pc(v.speed)}% faster, slashes faster and shrugs off slows and freezes for ${v.dur} s`]; },
    up: '每倒下一次：更快、更久', uen: 'Each time you go down: faster and longer', go: '全队冲锋', gen: 'Everyone charge!' },
  { id: 'ghost', name: '幽灵迷雾', en: 'Ghost Fog', color: '#9be8c8', tag: '潜行', ten: 'Stealth', short: ['全队少受伤害，远处的人类看不见', 'Whole team is tougher and hard to spot'],
    desc: (n) => { const v = ultStat('ghost', n); return [`全队少受 ${pc(v.cut)}% 伤害，${U.ghost.see} 米外的人类看不见你们，持续 ${v.dur} 秒`, `The whole team takes ${pc(v.cut)}% less damage and can’t be seen from beyond ${U.ghost.see} m for ${v.dur} s`]; },
    up: '每倒下一次：更硬、更久', uen: 'Each time you go down: tougher and longer', go: '全队隐身', gen: 'Everyone vanish!' },
  { id: 'call', name: '南瓜集结', en: 'Pumpkin Call', color: '#c79bff', tag: '召唤', ten: 'Summon', short: ['倒下的队友在身边复活，全队回血', 'Revive fallen teammates, heal everyone'],
    desc: (n) => { const v = ultStat('call', n); return [`最多 ${v.n} 个倒下的队友立刻在你身边复活，全队回 ${pc(v.heal)}% 血并小跑一阵`, `Up to ${v.n} fallen teammates return at your side. The whole team heals ${pc(v.heal)}% and gets a burst of speed`]; },
    up: '每倒下一次：复活更多、回血更多', uen: 'Each time you go down: more returns, more healing', go: '全队集结', gen: 'Everyone to me!' },
];
export const ULT = Object.fromEntries(ULTS.map((u) => [u.id, u]));

/** 大招 id 在 lv 级时的实际数值；pvp：人类那边还有真人，按 XMAS.ult.pvp 减弱 */
export function ultStat(id, lv, pvp = false) {
  const V = pvp ? U.pvp : { cool: 1, dur: 1, power: 1 }, u = U[id], k = Math.min(U.max, Math.max(1, lv)) - 1, r = (v) => Math.round(v * 100) / 100;
  return { cool: r(Math.max(U.coolMin, u.cool - U.coolUp * k) * V.cool), dur: Math.round(r((u.dur || 0) + (u.durUp || 0) * k) * V.dur * (pvp ? 10 : 100)) / (pvp ? 10 : 100), speed: r(((u.speed || 0) + (u.speedUp || 0) * k) * V.power), cut: r(((u.cut || 0) + (u.cutUp || 0) * k) * V.power), n: Math.ceil(((u.n || 0) + (u.nUp || 0) * k) * V.power), heal: r(Math.min(1, (u.heal || 0) + (u.healUp || 0) * k) * V.power) };
}
