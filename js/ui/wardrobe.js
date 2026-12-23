// 衣柜与成就：同一块面板的两个页签。面板占左侧（竖屏占下半部），其余空白处拖动可以转动角色。
import { L, nameOf } from '../core/i18n.js';
import { SKINS } from '../data/skins.js';
import { SLOTS, ITEMS, MOODS, ACHIEVEMENTS } from '../data/outfits.js';
import { h, ico, put, show } from './dom.js';
import { ICONS } from './icons.js';
import { wear } from './icons-wear.js';

const TABS = [...SLOTS, { id: 'mood', name: '表情', en: 'Mood' }];
const TAB_ICON = { head: 'santa', face: 'shades', neck: 'bells', body: 'sweater', back: 'sack', feet: 'curly', mood: 'wink' };
export const wico = (id, cls = '') => h('span', { class: `wico ${cls}`, html: wear(id) });
const need = (n) => n.toLocaleString('en-US');

export function buildCloset(ui, page = 'wear', slot = 'head') {
  const S = ui.settings, P = ui.hooks.progress, K = ui.hooks, seen = new Set();
  let tab = page, cur = slot;
  const by = (item) => P.list().find((a) => a.item === item);
  const bar = (a) => h('div', { class: 'ach-bar' }, h('div', { class: 'bar' }, h('i', { style: `transform:scaleX(${(a.value / a.need).toFixed(3)})` })), h('small', { class: 'num' }, `${need(a.value)}/${need(a.need)}`));

  // ---------- 衣柜 ----------
  const slots = h('div', { class: 'cl-slots', role: 'tablist', 'aria-label': L('部位', 'Body part') }, TABS.map((t) => h('button', { type: 'button', role: 'tab', 'data-slot': t.id, onclick: () => { ui.sound('click'); pick(t.id); } }, wico(TAB_ICON[t.id]), h('span', null, nameOf(t)))));
  const grid = h('div', { class: 'cl-grid', role: 'radiogroup' });
  const choose = (v) => { ui.sound('click'); S.look[cur] = v; K.look(); draw(); };
  function cards() {
    if (cur === 'mood') return MOODS.map((m) => card(m.id, wico(m.id || 'face'), nameOf(m)));
    const k = SKINS[S.skin], own = card('', h('i', { class: 'own', style: `--a:${k.jacket};--b:${k.scarf}` }), L('自带', 'Default'));
    return [own, ...ITEMS.filter((i) => i.slot === cur).map((i) => {
      if (P.has(i.id)) { const fresh = P.isNew(i.id); if (fresh) seen.add(i.id); return card(i.id, wico(i.id), nameOf(i), fresh); }
      const a = by(i.id); const e = h('button', { type: 'button', class: 'cl-card locked', 'data-item': i.id, 'aria-label': L(`${i.name}，未解锁：${a.desc}，${a.value}/${a.need}`, `${i.en}, locked: ${a.den}, ${a.value}/${a.need}`), onclick: () => { ui.sound('click'); e.classList.remove('no'); void e.offsetWidth; e.classList.add('no'); } }, h('span', { class: 'cl-pic' }, wico(i.id), ico('lock')), h('span', { class: 'cl-txt' }, h('b', null, nameOf(i)), h('small', null, L(a.desc, a.den)), bar(a))); return e;
    })];
  }
  const card = (v, pic, name, fresh) => { const on = (S.look[cur] || '') === v; return h('button', { type: 'button', role: 'radio', class: `cl-card ${on ? 'on' : ''}`, 'data-item': v, 'aria-checked': String(on), onclick: () => choose(v) }, h('span', { class: 'cl-pic' }, pic), h('span', { class: 'cl-txt' }, h('b', null, name), on ? h('small', null, L(cur === 'mood' ? '使用中' : '穿戴中', cur === 'mood' ? 'In use' : 'Wearing')) : null), on && h('span', { class: 'cl-on' }, ico('check')), fresh && h('i', { class: 'fresh' })); };
  function draw() {
    grid.replaceChildren(...cards()); grid.setAttribute('aria-label', nameOf(TABS.find((t) => t.id === cur)));
    for (const b of slots.children) { const id = /** @type {HTMLElement} */ (b).dataset.slot, on = id === cur; b.setAttribute('aria-selected', String(on)); b.classList.toggle('has-new', !on && ITEMS.some((i) => i.slot === id && P.isNew(i.id))); if (on) b.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }
  }
  /** 离开这一格时把看过的新衣服红点去掉 */
  function mark() { for (const i of seen) P.seen(i); seen.clear(); ui.menu.fresh(); }
  function pick(id) { mark(); cur = id; draw(); grid.scrollTop = 0; ui.wearing = id; K.wardrobe(id); }

  // ---------- 成就 ----------
  const list = h('ul', { class: 'ach' });
  function drawAch() {
    list.replaceChildren(...P.list().map((a) => { const it = ITEMS.find((i) => i.id === a.item); return h('li', { class: a.done ? 'done' : '' }, wico(a.item), h('div', { class: 'ach-t' }, h('b', null, nameOf(a)), h('small', null, L(a.desc, a.den)), a.done ? h('em', null, L(`已获得 ${it.name}`, `Unlocked ${it.en}`)) : bar(a)), h('span', { class: 'ach-ok' }, a.done ? ico('check') : ico('lock'))); }));
  }

  const count = h('span', { class: 'num' }), wearPage = h('div', { class: 'cl-page' }, slots, grid), achPage = h('div', { class: 'cl-page' }, list);
  const tabs = h('div', { class: 'cl-tabs', role: 'tablist' }, h('button', { type: 'button', role: 'tab', 'data-page': 'wear', onclick: () => turn('wear') }, ico('closet'), h('span', null, L('衣柜', 'Outfits'))), h('button', { type: 'button', role: 'tab', 'data-page': 'ach', onclick: () => turn('ach') }, ico('cup'), h('span', null, L('成就', 'Awards')), count));
  function turn(p) { if (p !== tab) ui.sound('click'); tab = p; show(wearPage, p === 'wear'); show(achPage, p === 'ach'); for (const b of tabs.children) b.setAttribute('aria-selected', String(/** @type {HTMLElement} */ (b).dataset.page === p)); if (p === 'ach') { mark(); drawAch(); } else draw(); }
  const c = P.count(); put(count, `${c.done}/${c.all}`);
  const panel = h('div', { class: 'closet sheet snowy' }, h('header', null, tabs, h('button', { type: 'button', class: 'x', 'aria-label': L('关闭', 'Close'), onclick: () => ui.close('closet'), html: ICONS.close })), wearPage, achPage);
  const el = h('div', { class: 'closet-wrap', role: 'dialog', 'aria-modal': 'true', 'aria-label': L('衣柜与成就', 'Outfits and awards') }, h('p', { class: 'cl-spin' }, ico('reload'), L('拖动转身', 'Drag to turn')), panel);
  let id = -1, x = 0;
  el.addEventListener('pointerdown', (e) => { if (e.target !== el) return; id = e.pointerId; x = e.clientX; try { el.setPointerCapture(id); } catch { /* 忽略 */ } });
  el.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; K.spin((e.clientX - x) * 0.012); x = e.clientX; el.classList.add('spun'); });
  const up = (e) => { if (e.pointerId === id) id = -1; }; el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  turn(tab);
  for (const type of ['touchstart', 'touchmove', 'touchend']) el.addEventListener(type, (e) => { if (e.cancelable && !panel.contains(/** @type {Node} */ (e.target))) e.preventDefault(); }, { passive: false });   // 同自定义按键：拖动不交给浏览器识别
  return { el, open: () => { ui.wearing = cur; K.wardrobe(cur); }, closed: () => { mark(); K.wardrobe(null); if (ui.settings.mode === 'xmas' && ui.settings.side === 1) K.side?.(true); } };
}
export const ACH_ALL = ACHIEVEMENTS.length;
