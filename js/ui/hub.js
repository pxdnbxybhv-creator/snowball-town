// 大厅右上角的联机条：在线人数、快速匹配；有人在公开匹配时变成通知，一点就能加入。
import { h, ico, put, show } from './dom.js';
import { btn } from './menu.js';
import { MODES } from '../config.js';
import { L, nameOf } from '../core/i18n.js';

/** 上次提醒过的房间：同一间只响一次，切换语言重建界面后也不再响 */
let told = '';
export const newsOf = (r) => { const who = r.who || L('有人', 'Someone'), more = r.n - 1, m = MODES[r.mode]; return r.live ? L(`${who}${more ? `等 ${r.n} 人` : ''}正在打${m.name}`, `${who}${more ? ` +${more}` : ''} in a ${m.en} match`) : L(`${who}${more ? `等 ${r.n} 人` : ''}正在匹配${m.name}`, `${who}${more ? ` +${more}` : ''} wants a ${m.en} match`); };

export function buildHub(ui) {
  const O = ui.hooks.online, count = h('span', { class: 'hub-n' }), news = h('b', { class: 'hub-news', 'aria-live': 'polite' }), act = btn('red slim', '', null, () => go()), el = h('div', { class: 'hub', role: 'group', 'aria-label': L('联机', 'Online') }, h('div', { class: 'hub-text' }, h('p', null, h('i', { 'aria-hidden': 'true' }), count), news), act), label = act.lastChild; let room = null, stale = false;
  function go() { ui.sound('start'); if (stale) { location.reload(); return; } if (room) O.joinOpen(room.code); else O.quick(); ui.openRoom(); }
  function changed() {
    const H = O.hub; stale = H.old; room = stale ? null : H.rooms.find((r) => MODES[r.mode]) || null; show(el, H.up || stale); el.classList.toggle('has-room', !!room);
    put(count, L(`${H.n} 人在线`, `${H.n} online`)); put(news, stale ? L('游戏更新了', 'New version out') : room ? newsOf(room) : ''); show(news, stale || !!room); put(label, stale ? L('刷新', 'Refresh') : room ? L('加入', 'Join') : L('快速匹配', 'Quick match'));
    if (!room) { if (!H.rooms.length && H.up) told = ''; return; } if (room.code === told || ui.screen !== 'menu' || document.hidden) return;
    told = room.code; el.classList.remove('ring'); void el.offsetWidth; el.classList.add('ring'); if (O.status === 'idle') ui.sound('perkopen');
  }
  changed(); return { el, changed };
}
