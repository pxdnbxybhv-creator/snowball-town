// 自定义触屏按键：拖动改位置、滑杆改大小，横竖屏分开保存。
// settings.pads = { land:{act:{x,y,s}}, port:{…} }，只存改动过的键；x、y 是按键中心在安全区里的比例（0–1）。
// 左手开火的显示与否沿用 settings.leftFire。位置通过 CSS 变量（--cx --cy --cs）生效，见 game.css 的 .moved。
import { L } from '../core/i18n.js';
import { h, ico } from './dom.js';
import { btn } from './menu.js';

export const PAD_KEYS = {
  stick: ['摇杆', 'Move stick'], fire: ['开火', 'Fire'], fire2: ['左手开火', 'Left-hand fire'], collect: ['收集雪', 'Gather snow'], upgrade: ['升级', 'Upgrade'],
  jump: ['跳', 'Jump'], reload: ['装填', 'Reload'], aim: ['瞄准', 'Aim'], emote: ['表情', 'Emote'], view: ['高位视角', 'High view'], pause: ['暂停', 'Pause'],
};
const MIN = 0.7, MAX = 1.5, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const padSide = () => (innerWidth > innerHeight ? 'land' : 'port');

/** 把一套布局写到按键上；没改过的键回到默认位置 */
export function placePads(root, pads) {
  const set = pads?.[padSide()] || {};
  for (const e of root.querySelectorAll('[data-pad]')) {
    const v = set[e.dataset.pad], on = !!v && Number.isFinite(v.x) && Number.isFinite(v.y);
    e.classList.toggle('moved', on);
    for (const [k, q] of [['--cx', on && clamp(v.x, 0, 1)], ['--cy', on && clamp(v.y, 0, 1)], ['--cs', on && clamp(v.s || 1, MIN, MAX)]]) if (q === false) e.style.removeProperty(k); else e.style.setProperty(k, String(q));
  }
}

export function buildPadEdit(ui) {
  const S = ui.settings, copy = (o) => ({ land: { ...o?.land }, port: { ...o?.port } });
  let work = copy(S.pads), left = !!S.leftFire, sel = '', drag = null;

  // 用战斗界面的副本做底：按键可以拖，其余淡影
  const hud = /** @type {HTMLElement} */ (ui.hud.el.cloneNode(true)); hud.hidden = false; hud.inert = false; hud.classList.remove('buffed', 'haul', 'xmas', 'is-human', 'is-ghoul', 'is-last', 'solo', 'perked'); hud.setAttribute('aria-label', L('按键布局', 'Button layout'));
  for (const e of hud.querySelectorAll('.hud-world,.tutor,.callout,.turn,.feed,.prompts,.count,.dead,.board,.buffs')) e.remove();
  hud.querySelectorAll('[id]').forEach((e) => e.removeAttribute('id')); hud.querySelectorAll('[data-act]').forEach((e) => e.removeAttribute('data-act'));
  hud.querySelectorAll('.top,.map,.vitals,.arms').forEach((e) => { e.setAttribute('inert', ''); });
  const src = /** @type {HTMLCanvasElement} */ (ui.hud.el.querySelector('.map canvas')), dst = /** @type {HTMLCanvasElement} */ (hud.querySelector('.map canvas')); if (src.width && dst) dst.getContext('2d').drawImage(src, 0, 0);
  /** @type {Record<string, HTMLElement>} */ const keys = {};
  hud.querySelectorAll('[data-pad]').forEach((e) => { const k = /** @type {HTMLElement} */ (e).dataset.pad; keys[k] = /** @type {HTMLElement} */ (e); e.className = e.className.replace(/\b(on|busy|lit|ready)\b/g, ''); e.hidden = false; e.removeAttribute('aria-hidden'); e.setAttribute('role', 'button'); e.setAttribute('tabindex', '0'); e.setAttribute('aria-label', L(...PAD_KEYS[k])); });

  const safe = h('div', { class: 'pe-safe' }), gx = h('i', { class: 'pe-guide v', hidden: true }), gy = h('i', { class: 'pe-guide h', hidden: true });
  const name = h('b'), size = h('input', { type: 'range', min: MIN, max: MAX, step: 0.05, value: 1, 'aria-label': L('按键大小', 'Button size'), oninput: () => scale(+size.value) }), out = h('output');
  const eye = h('button', { type: 'button', class: 'pe-eye', onclick: () => { left = !left; ui.sound('click'); draw(); } });
  const tip = h('p', { class: 'pe-tip', role: 'status' });
  const reset = btn('pine', L('恢复默认', 'Reset'), null, () => { work[padSide()] = {}; left = true; ui.sound('click'); draw(); });
  const head = h('div', { class: 'pe-head' }, ico('move'), h('h2', { id: 'dlg-pads' }, L('自定义按键', 'Customize buttons')));
  const panel = h('div', { class: 'pe-panel sheet' }, head, tip, h('div', { class: 'pe-row' }, name, size, out, eye),
    h('div', { class: 'pe-btns' }, reset, btn('pine', L('取消', 'Cancel'), null, () => ui.close('pads')), btn('red', L('保存', 'Save'), null, save)));
  const el = h('div', { class: 'overlay padedit', 'data-input': 'touch', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dlg-pads' }, safe, hud, gx, gy, panel);

  const box = () => safe.getBoundingClientRect();
  const at = (k) => { const r = keys[k].getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; };
  const on = (k) => k !== 'fire2' || left;

  function save() {
    for (const k of ['land', 'port']) if (!Object.keys(work[k]).length) delete work[k];
    S.pads = Object.keys(work).length ? work : null; S.leftFire = left; ui.applyPads(); ui.apply(); ui.close('pads');
  }
  function put(k, x, y, s) {
    const b = box(), r = keys[k].offsetWidth / 2, cx = clamp(x, b.left + r, b.right - r), cy = clamp(y, b.top + r, b.bottom - r), old = work[padSide()][k];
    work[padSide()][k] = { x: +((cx - b.left) / b.width).toFixed(4), y: +((cy - b.top) / b.height).toFixed(4), s: s ?? old?.s ?? 1 };
  }
  function scale(s) { if (!sel) return; const c = at(sel); put(sel, c.x, c.y, s); draw(); const n = at(sel); put(sel, n.x, n.y); draw(); }

  /** 重叠检查：键与键、键与武器栏 */
  function clashes() {
    const l = Object.keys(keys).filter(on), c = Object.fromEntries(l.map((k) => [k, at(k)])), bad = new Set(), w = hud.querySelector('.slots').getBoundingClientRect();
    l.forEach((a, i) => {
      for (const b of l.slice(i + 1)) if (Math.hypot(c[a].x - c[b].x, c[a].y - c[b].y) < c[a].r + c[b].r - 3) { bad.add(a); bad.add(b); }
      const dx = Math.max(w.left - c[a].x, 0, c[a].x - w.right), dy = Math.max(w.top - c[a].y, 0, c[a].y - w.bottom); if (Math.hypot(dx, dy) < c[a].r - 3) bad.add(a);
    });
    return bad;
  }
  /** 面板压住按键时挪到最近的空处；它始终在最上层，保证存得了 */
  function dodge() {
    const l = Object.keys(keys).filter(on).map(at), p = panel.getBoundingClientRect(), W = innerWidth, H = innerHeight;
    const hits = (x, y) => l.reduce((s, c) => { const dx = Math.max(x - c.x, 0, c.x - x - p.width), dy = Math.max(y - c.y, 0, c.y - y - p.height); return s + Math.max(0, c.r + 6 - Math.hypot(dx, dy)); }, 0);
    if (!hits(p.left, p.top)) return; let best = null;
    for (let i = 0; i <= 12; i++) for (let j = 0; j <= 12; j++) { const x = 4 + (W - p.width - 8) * i / 12, y = 4 + (H - p.height - 8) * j / 12, v = hits(x, y) * 40 + Math.hypot(x - p.left, y - p.top); if (!best || v < best[0]) best = [v, x, y]; }
    Object.assign(panel.style, { left: `${best[1]}px`, top: `${best[2]}px`, translate: 'none' });
  }
  function draw() {
    placePads(hud, work); const bad = clashes();
    for (const k in keys) { keys[k].classList.toggle('sel', k === sel); keys[k].classList.toggle('off', !on(k)); keys[k].classList.toggle('clash', bad.has(k)); keys[k].setAttribute('aria-pressed', String(k === sel)); }
    name.textContent = sel ? L(...PAD_KEYS[sel]) : L('点一个按键', 'Pick a button'); size.disabled = !sel; const s = work[padSide()][sel]?.s || 1; size.value = String(s); size.style.setProperty('--v', String((s - MIN) / (MAX - MIN))); out.textContent = `${Math.round(s * 100)}%`;
    eye.hidden = sel !== 'fire2'; eye.textContent = left ? L('隐藏', 'Hide') : L('显示', 'Show');
    tip.textContent = bad.size ? L('红框里的按键重叠了，仍然可以保存', 'Buttons outlined in red overlap. You can still save') : L('拖动按键换位置，横屏和竖屏分开保存', 'Drag buttons to move them. Portrait and landscape are saved separately'); tip.classList.toggle('warn', !!bad.size);
  }
  /** 靠近其他键的中线时吸附 */
  function snap(k, x, y) {
    let sx = null, sy = null, dx = 7, dy = 7;
    for (const q in keys) if (q !== k && on(q)) { const c = drag.others[q]; if (Math.abs(c.x - x) < dx) { dx = Math.abs(c.x - x); sx = c.x; } if (Math.abs(c.y - y) < dy) { dy = Math.abs(c.y - y); sy = c.y; } }
    gx.hidden = sx === null; gy.hidden = sy === null; if (sx !== null) gx.style.left = `${sx}px`; if (sy !== null) gy.style.top = `${sy}px`; return [sx ?? x, sy ?? y];
  }

  el.addEventListener('pointerdown', (e) => {
    const t = /** @type {HTMLElement} */ (e.target), k = /** @type {HTMLElement} */ (t.closest('[data-pad]'))?.dataset.pad;
    if (k) {
      e.preventDefault(); if (sel !== k) ui.sound('click'); sel = k; const c = at(k);
      drag = { id: e.pointerId, k, dx: c.x - e.clientX, dy: c.y - e.clientY, x: e.clientX, y: e.clientY, live: false, others: Object.fromEntries(Object.keys(keys).map((q) => [q, at(q)])) };
    } else if (t.closest('.pe-head')) { e.preventDefault(); const r = panel.getBoundingClientRect(); drag = { id: e.pointerId, panel: true, dx: r.left - e.clientX, dy: r.top - e.clientY, w: r.width, h: r.height }; } else return;
    try { el.setPointerCapture(e.pointerId); } catch { /* 忽略 */ } draw();
  });
  el.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id) return; e.preventDefault();
    if (drag.panel) { Object.assign(panel.style, { left: `${clamp(e.clientX + drag.dx, 4, innerWidth - drag.w - 4)}px`, top: `${clamp(e.clientY + drag.dy, 4, innerHeight - drag.h - 4)}px`, translate: 'none' }); return; }
    if (!drag.live && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return; drag.live = true; el.classList.add('dragging');
    const [x, y] = snap(drag.k, e.clientX + drag.dx, e.clientY + drag.dy); put(drag.k, x, y); draw();
  });
  const end = (e) => { if (drag && e.pointerId === drag.id) { const moved = drag.live; drag = null; el.classList.remove('dragging'); gx.hidden = gy.hidden = true; draw(); if (moved) dodge(); } };
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  // 拖动时不让浏览器自己识别滑动、长按选字、双击放大：否则拖完紧接着点“保存”会被当成滑动的收尾而没反应
  for (const type of ['touchstart', 'touchmove', 'touchend']) el.addEventListener(type, (e) => { if (e.cancelable && !/** @type {HTMLElement} */ (e.target).closest('.pe-panel button, .pe-panel input')) e.preventDefault(); }, { passive: false });
  // 键盘：方向键微调选中的键
  el.addEventListener('focusin', (e) => { const k = /** @type {HTMLElement} */ (e.target).dataset?.pad; if (k && k !== sel) { sel = k; draw(); } });
  el.addEventListener('keydown', (e) => { const d = { ArrowLeft: [-4, 0], ArrowRight: [4, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] }[e.code]; if (!d || !sel || e.target === size) return; e.preventDefault(); const c = at(sel); put(sel, c.x + d[0], c.y + d[1]); draw(); });
  return { el, draw: () => { panel.removeAttribute('style'); draw(); } };
}
