// 圣诞特供能力卡的 25 个图标：深色剪影压在分支色上，--i2 为分支色（镂空处）。
import { ICONS, sq, FILL as c, HOLE as k, ln, ln2 } from './icons.js';
import { PERK, BRANCHES, branchOf } from '../data/perks.js';
import { ULT } from '../data/ults.js';
import { h } from './dom.js';
import { nameOf, L } from '../core/i18n.js';

const man = (x, y, s) => `<g transform="translate(${x} ${y}) scale(${s})"><path ${c} d="M-5-13H5v4h3v3H-8v-3h3z"/><circle ${c} cx="0" cy="-1.500" r="5.500"/><circle ${c} cx="0" cy="8" r="8"/><path ${k} d="M-3-3.500h2v2h-2zM1.500-3.500h2v2h-2z"/></g>`;
const four = (d) => [0, 90, 180, 270].map((a) => `<path ${c} transform="rotate(${a} 16 16)" d="${d}"/>`).join('');
const STAR = (x, y, s) => `<path ${c} transform="translate(${x} ${y}) scale(${s})" d="M0-8 2-2 8 0 2 2 0 8-2 2-8 0-2-2z"/>`;
const G = {
  r_dmg: `<circle ${c} cx="16" cy="16" r="7"/>${four('M9 0h14l-7 7z')}`,
  r_rof: `<path ${c} d="m2 5 9 11L2 27h6l9-11L8 5zM14 5l9 11-9 11h6l9-11-9-11z"/>`,
  r_mag: `<path ${c} d="M7 1h18v30H7z"/><circle ${k} cx="16" cy="7.500" r="3.600"/><circle ${k} cx="16" cy="16" r="3.600"/><circle ${k} cx="16" cy="24.500" r="3.600"/>`,
  r_multi: `${ln('M4 16 24 5M4 16h22M4 16l20 11', 2.4)}<circle ${c} cx="5" cy="16" r="4"/><circle ${c} cx="25" cy="5.500" r="4.500"/><circle ${c} cx="27" cy="16" r="4.500"/><circle ${c} cx="25" cy="26.500" r="4.500"/>`,
  r_ult: `<path ${c} d="M2 3h28v5H2zM6 10h22v4.500H6zM9 16.500h15V21H9zM14 23h9v3.500h-9zM17 28h4v3h-4z"/>${STAR(5, 21, 0.55)}${STAR(28, 21, 0.55)}`,
  f_chill: `<path ${c} d="M5 5c0-6 9-6 9 0v12c5 4 3 13-4.500 13S0 21 5 17z"/><path ${k} d="M8.300 12h2.400v7.500a3.500 3.500 0 1 1-2.400 0z"/><path ${c} d="M21 4h6v15h4.500L24 29l-7.500-10H21z"/>`,
  f_freeze: `<path ${c} d="M16 1 30 8.500v15L16 31 2 23.500v-15z"/>${ln2('M3 9l13 7 13-7M16 16v14', 2.2)}<path ${k} d="m6 14 3 1.600v5L6 19z"/>`,
  f_shatter: `<path ${c} d="m13 1 7 9-9 3zM24 6l7 4-5 8-5-4zM2 9l7 6-5 6-4-4zM12 15l9 2-2 9-8-3zM22 20l7 2-4 8-5-4zM4 23l6 3-2 5-6-2z"/>`,
  f_aura: `<circle ${c} cx="16" cy="16" r="4.500"/><circle cx="16" cy="16" r="9" fill="none" stroke="currentColor" stroke-width="2.600"/><circle cx="16" cy="16" r="14" fill="none" stroke="currentColor" stroke-width="2.600" stroke-dasharray="6 5"/>`,
  f_ult: `<path ${c} d="M10 0h12l10 10v12L22 32H10L0 22V10z"/>${ln2('M16 4v24M5.600 10l20.800 12M26.400 10 5.600 22M12 6.500l4 3.500 4-3.500M12 25.500l4-3.500 4 3.500', 2.6)}`,
  b_splash: `<circle ${c} cx="16" cy="16" r="6.500"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a, i) => `<circle ${c} transform="rotate(${a} 16 16)" cx="16" cy="${i % 2 ? 4.5 : 3}" r="${i % 2 ? 2.2 : 3}"/>`).join('')}`,
  b_radius: `<circle ${c} cx="16" cy="16" r="5.500"/>${four('M1 1h11L8.500 4.500l4 4-4 4-4-4L1 12z')}`,
  b_knock: `<circle ${c} cx="4" cy="16" r="3.500"/>${ln('M9 8c5 5 5 11 0 16', 3.6)}${ln('M16 4c8 7 8 17 0 24', 3.8)}${ln('M23.500 1c10 9 10 21 0 30', 4)}`,
  b_ko: `<path ${c} d="m16 0 3.500 6.500L26 3l-.5 7.500 6.500 1-4.500 5L31 23l-7 1-1 7-7-3.500L9 31l-1-7-7-1 3.500-6.500-4.500-5 6.500-1L6 3l6.500 3.500z"/><path ${k} d="m9 12.500 4.500 3H9zM23 12.500l-4.500 3H23zM9 18.500l3 1 2-1 2 1.500 2-1.500 2 1 3-1c-1.500 6-12.500 6-14 0z"/>`,
  b_ult: `${ln('M16 31c0-8 0-10-8-17M16 31V16M16 31c0-8 0-10 9-15', 2.4)}${STAR(6.5, 10, 0.85)}${STAR(16, 9, 1.1)}${STAR(26, 12, 0.8)}`,
  g_heart: `<path ${c} d="M16 30C5 21 1 16 1 9.500 1 2 12 0 16 7.500 20 0 31 2 31 9.500 31 16 27 21 16 30z"/><path ${k} d="M14 9.500h4v4.500h4.500v4H18v4.500h-4V18H9.500v-4H14z"/>`,
  g_speed: 'speed', g_snow: 'shovel',
  g_guard: `<path ${c} d="M16 1c4 3 9 4 13 4 0 13-3 22-13 26C6 27 3 18 3 5c4 0 9-1 13-4z"/><path ${k} d="m16 8 2.200 4.800 5.300.600-4 3.500 1.200 5.100-4.700-2.700-4.700 2.700 1.200-5.100-4-3.500 5.300-.600z"/>`,
  g_ult: `<ellipse cx="16" cy="3.500" rx="6" ry="2.300" fill="none" stroke="currentColor" stroke-width="2.200"/><circle ${c} cx="16" cy="11" r="4.400"/><path ${c} d="M16 15.500 24 31H8zM10.500 16C5 9 0 9.500 0 13c0 6 4 9 9 9.500zM21.500 16C27 9 32 9.500 32 13c0 6-4 9-9 9.500z"/>`,
  p_orbit: `<circle ${c} cx="16" cy="16" r="5"/><circle cx="16" cy="16" r="12" fill="none" stroke="currentColor" stroke-width="2.600" stroke-dasharray="17 5" stroke-dashoffset="8"/><circle ${c} cx="25.500" cy="7" r="5"/><circle ${c} cx="6" cy="24" r="4"/>`,
  p_turret: man(16, 14.5, 1.1),
  p_dmg: `<circle ${c} cx="8" cy="22" r="8"/><circle ${c} cx="24" cy="22" r="8"/><path ${c} d="M18 0 9 11h5l-2 7L23 7h-5.500L20 0z"/>`,
  p_time: `<path ${c} d="M5 1h22v4.500H5zM5 26.500h22V31H5zM7 7h18c0 5-6 7-6 9s6 4 6 9H7c0-5 6-7 6-9S7 12 7 7z"/><path ${k} d="M11 9h10c-1 2.500-4 4-5 5-1-1-4-2.500-5-5zM11 24c1-2.500 4-3.500 5-3.500s4 1 5 3.500z"/>`,
  p_ult: man(6.5, 17, 0.8) + man(25.5, 17, 0.8) + man(16, 15, 1.05),
};
const art = {};
export const perkIcon = (id) => art[id] || (art[id] = ICONS[G[id]] || sq(G[id]));
/** 分支主图标 */
export const branchIcon = (b) => ICONS[BRANCHES[b].icon] || '';
export const colorOf = (id) => BRANCHES[branchOf(id)].color;
/** 大招小图标 */
export const ultIcon = (id) => ICONS['u_' + id] || '';
export const ultChip = (id, lv) => h('span', { class: 'pk ult', style: `--bc:${ULT[id].color}`, role: 'img', 'aria-label': `${nameOf(ULT[id])}${L(` ${lv} 级`, `, level ${lv}`)}` }, h('span', { class: 'ico', html: ultIcon(id) }), lv > 1 && h('i', null, lv));
/** 能力小图标：分支色底，右下角为等级；终极卡是深底金边 */
export function chip(id, lv, fresh) {
  const p = PERK[id];
  return h('span', { class: `pk ${p.ult ? 'ult' : ''} ${fresh ? 'new' : ''}`, style: `--bc:${colorOf(id)}`, role: 'img', 'aria-label': `${nameOf(p)}${p.ult ? '' : L(` ${lv} 级`, `, level ${lv}`)}` }, h('span', { class: 'ico', html: perkIcon(id) }), !p.ult && lv > 1 && h('i', null, lv));
}
