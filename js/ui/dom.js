// DOM 小工具：建节点、值变了才写、键位提示。
import { icon } from './icons.js';
import { L } from '../core/i18n.js';

/** h('div', { class:'a', onclick }, '文字', 节点, ...)；html 属性写入受信任的 SVG 字符串 */
export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) for (const k in attrs) {
    const v = attrs[k];
    if (v === undefined || v === null || v === false) continue;
    if (k === 'html') e.innerHTML = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== null && c !== undefined && c !== false) e.append(c);
  return e;
}
export const ico = (name, cls = '') => h('span', { class: `ico ${cls}`, html: icon(name) });

/** 以下写入函数都带缓存，值没变就不碰 DOM */
export const put = (e, v) => { if (e._t !== v) { e._t = v; e.textContent = v; } };
export const cls = (e, name, on) => { on = !!on; const c = e._c || (e._c = {}); if (c[name] !== on) { c[name] = on; e.classList.toggle(name, on); } };
export const sty = (e, name, v) => { const c = e._s || (e._s = {}); if (c[name] !== v) { c[name] = v; if (name[0] === '-') e.style.setProperty(name, v); else e.style[name] = v; } };
export const seticon = (e, name) => { if (e._i !== name) { e._i = name; e.innerHTML = icon(name); } };
export const show = (e, on) => { on = !!on; if (e._v !== on) { e._v = on; e.hidden = !on; } };
export const fmtTime = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** 英文复数与序数：plural(1, 'KO') → 1 KO；ordinal(2) → 2nd */
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const ordinal = (n) => { const t = n % 100, u = n % 10; return `${n}${t > 10 && t < 14 ? 'th' : u === 1 ? 'st' : u === 2 ? 'nd' : u === 3 ? 'rd' : 'th'}`; };

// 键位：字符串为文字键帽，{i} 为图标键帽；t 供读屏与说明文字。[中文, 英文]
const K = {
  kbm: { fire: { i: 'mouseL', t: ['鼠标左键', 'Left click'] }, aim: { i: 'mouseR', t: ['鼠标右键', 'Right click'] }, collect: 'E', upgrade: 'F', reload: 'R', jump: ['空格', 'Space'], scores: 'Tab', pause: 'Esc', slot: '1-5', view: 'V', emote: 'T', move: 'WASD', turn: 'A D', look: ['鼠标', 'Mouse'], shop: 'B', ready: 'N' },
  pad: { fire: 'RT', aim: 'LT', collect: 'X', upgrade: 'Y', reload: 'B', jump: 'A', scores: 'View', pause: 'Menu', slot: 'RB', view: ['按下右摇杆', 'R stick click'], emote: ['十字键上', 'D-pad up'], move: ['左摇杆', 'L stick'], turn: ['左摇杆', 'L stick'], look: ['右摇杆', 'R stick'], shop: ['按下左摇杆', 'L stick click'], ready: ['十字键下', 'D-pad down'] },
  touch: { shop: ['商店键', 'Shop button'], ready: ['开始键', 'Start button'], view: { i: 'view', t: ['高位视角键', 'High view button'] }, fire: { i: 'ball', t: ['开火键', 'Fire button'] }, aim: { i: 'aim', t: ['瞄准键', 'Aim button'] }, collect: { i: 'collect', t: ['收集键', 'Gather button'] }, upgrade: { i: 'upgrade', t: ['升级键', 'Upgrade button'] }, reload: { i: 'reload', t: ['装填键', 'Reload button'] }, jump: { i: 'jump', t: ['跳跃键', 'Jump button'] }, scores: ['点比分牌', 'Tap score'], pause: { i: 'pause', t: ['暂停键', 'Pause button'] }, slot: ['点武器', 'Tap weapon'], emote: { i: 'smile', t: ['表情键', 'Emote button'] }, move: ['左侧摇杆', 'Left stick'], turn: ['左侧摇杆', 'Left stick'], look: ['右侧滑动', 'Swipe right'] },
};
const say = (v) => (Array.isArray(v) ? L(v[0], v[1]) : v);
let mode = 'kbm';
function fill(e) {
  const v = K[mode][e.dataset.key];
  if (!v.i) { e.textContent = say(v); e.removeAttribute('aria-label'); e.classList.remove('pic'); } else { e.innerHTML = icon(v.i); e.setAttribute('aria-label', say(v.t)); e.setAttribute('role', 'img'); e.classList.add('pic'); }
}
/** 键帽元素，输入方式变化时自动改写 */
export const key = (act) => { const e = h('kbd', { class: 'key', 'data-key': act }); fill(e); return e; };
export function setKeys(root, m) { mode = m; root.querySelectorAll('.key[data-key]').forEach(fill); }
export const inputMode = () => mode;
