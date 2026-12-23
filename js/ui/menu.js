// 大厅、玩法说明、设置、暂停、结算、载入页。
import { MODES, WEAPONS, DIFFICULTY, TEAMS, SNOW, PICKUPS } from '../config.js';
import { SKINS } from '../data/skins.js';
import { h, ico, key, put } from './dom.js';
import { ICONS, WEAPON_ICON, TEAM_ICON } from './icons.js';

const minutes = (s) => (s % 60 ? `${Math.floor(s / 60)} 分 ${s % 60} 秒` : `${s / 60} 分钟`);
export const btn = (cls, label, iconName, onclick, attrs) => h('button', { type: 'button', class: `btn ${cls}`, onclick, ...attrs }, iconName && ico(iconName), h('span', null, label));

// ---------- 载入页：织一条围巾 ----------
const TIPS = ['正中脑袋的雪球更冷', '雪堆收雪比雪地快得多', '雪也是弹药，别一次花光', '热可可和篝火都能回暖', '升级时挨打会被打断', '火箭筒能炸碎雪墙', '倒下会掉一级武器，也会掉下雪包', '背包里雪最多装 ' + SNOW.max + ' 份'];
const COLS = 60, ROWS = 11;
// 费尔岛花样：1 奶白 2 松绿 3 金，其余为红底
const MOTIF = ['...1...1....', '1.1.1.1.1.1.', '.........2..', '1..1..1.222.', '.1.1.1.22222', '..111...222.', '1111111.222.', '..111..22222', '.1.1.1...3..', '1.1.1.1.1.1.', '...1...1....'];
function scarf(canvas) {
  const s = 3, w = 11, ht = 9, g = canvas.getContext('2d'); canvas.width = COLS * w * s; canvas.height = (ROWS * ht + 6) * s; g.scale(s, s);
  const col = { '.': '#c8262e', 1: '#f6ecd6', 2: '#1f6b52', 3: '#e3ae4c' };
  g.fillStyle = '#6d0f18'; g.fillRect(0, 0, COLS * w, ROWS * ht + 5);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const X = x * w, Y = y * ht;
    for (const d of [-1, 1]) {
      g.save(); g.translate(X + w / 2 + d * 2.55, Y + ht / 2 + 1.5); g.rotate(d * 0.5); g.beginPath(); g.ellipse(0, 0, 2.7, 5.6, 0, 0, 7);
      g.fillStyle = col[MOTIF[y][x % 12]]; g.fill(); g.strokeStyle = 'rgba(40,0,6,.35)'; g.lineWidth = 0.7; g.stroke();
      g.beginPath(); g.moveTo(-0.6, -3.6); g.lineTo(-0.6, 3.6); g.strokeStyle = 'rgba(255,255,255,.16)'; g.lineWidth = 0.9; g.stroke(); g.restore();
    }
  }
}
export function buildLoading() {
  const cv = h('canvas', { 'aria-hidden': 'true' }); scarf(cv);
  const clip = h('div', { class: 'scarf-clip' }, cv), needles = h('div', { class: 'needles', html: '<svg viewBox="0 0 90 120" aria-hidden="true"><path d="M8 4 78 112" stroke="#8a5a16" stroke-width="7"/><path d="M8 4 78 112" stroke="#e8bf78" stroke-width="4"/><circle cx="8" cy="5" r="6.5" fill="#1f6b52"/><path d="M14 114 74 10" stroke="#8a5a16" stroke-width="7"/><path d="M14 114 74 10" stroke="#e8bf78" stroke-width="4"/><circle cx="74" cy="9" r="6.5" fill="#1f6b52"/></svg>' });
  const text = h('p', { class: 'load-text' }, '正在布置小镇'), pct = h('b', { class: 'load-pct' }, '0%'), tip = h('p', { class: 'load-tip' }, TIPS[(Math.random() * TIPS.length) | 0]);
  const bar = h('div', { class: 'scarf', role: 'progressbar', 'aria-label': '载入进度', 'aria-valuemin': 0, 'aria-valuemax': 100 }, clip, needles);
  const el = h('section', { class: 'screen loading' }, h('div', { class: 'load-hills', html: HILLS }), h('div', { class: 'load-body' }, h('img', { class: 'logo', src: 'assets/ui/logo.svg', alt: '圣诞雪仗', width: 792, height: 258 }), bar, h('div', { class: 'load-line' }, text, pct), tip));
  let shown = 0;
  return {
    el,
    set(v, t) {
      shown = Math.max(shown, v); const c = Math.round(shown * COLS) / COLS;
      bar.style.setProperty('--p', c.toFixed(4)); bar.setAttribute('aria-valuenow', Math.round(shown * 100)); put(pct, `${Math.round(shown * 100)}%`); if (t) put(text, t);
    },
  };
}
// 剪影小镇：三层卡纸
const tree = (x, y, s, f) => `<path fill="${f}" d="M${x} ${y - 70 * s}l${16 * s} ${24 * s}h${-7 * s}l${15 * s} ${22 * s}h${-8 * s}l${18 * s} ${26 * s}H${x - 34 * s}l${18 * s} ${-26 * s}h${-8 * s}l${15 * s} ${-22 * s}h${-7 * s}z"/>`;
const house = (x, y, w, t, f, lit) => { let s = `<path fill="${f}" d="M${x} ${y}V${y - t}L${x + w / 2} ${y - t - w * 0.62}L${x + w} ${y - t}V${y}Z"/><path fill="#f3f7fa" d="M${x - 7} ${y - t + 5}L${x + w / 2} ${y - t - w * 0.62 - 9}L${x + w + 7} ${y - t + 5}l-9 2L${x + w / 2} ${y - t - w * 0.62 + 7}L${x + 2} ${y - t + 7}Z"/>`; for (const [a, b] of lit) s += `<path fill="#ffc766" d="M${x + w * a} ${y - t * b}h${w * 0.18}v${w * 0.24}h${-w * 0.18}z"/>`; return s; };
const HILLS = `<svg viewBox="0 0 1600 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path fill="#2a3f6b" d="M0 230C200 150 380 200 560 170S900 110 1100 160s340 40 500-10v270H0z"/>${[60, 150, 420, 980, 1240, 1500].map((x, i) => tree(x, 215 - (i % 2) * 14, 0.9, '#22345c')).join('')}${house(520, 250, 90, 60, '#33466f', [[0.2, 0.8], [0.6, 0.8]])}${house(640, 250, 120, 90, '#2c3e66', [[0.18, 0.85], [0.6, 0.85], [0.4, 0.4]])}${house(800, 252, 84, 66, '#33466f', [[0.4, 0.8]])}<path fill="#8fa9cc" d="M0 290C240 220 420 270 700 240s520-10 900 40v140H0z"/>${[250, 340, 1080, 1180, 1390].map((x, i) => tree(x, 300 - (i % 3) * 10, 1.25, '#17473a')).join('')}${house(930, 300, 110, 74, '#7c2229', [[0.16, 0.8], [0.62, 0.8]])}<path fill="#e6eef5" d="M0 350c260-60 520-20 800-30s560-50 800 0v100H0z"/>${[90, 1490].map((x) => tree(x, 392, 2, '#0f3a2f')).join('')}</svg>`;

// ---------- 大厅 ----------
export function buildMenu(ui) {
  const S = ui.settings, n = (m) => MODES[m];
  const ticket = (m, iconName, big, line) => h('label', { class: `ticket t-${m}` },
    h('input', { type: 'radio', name: 'mode', value: m, checked: S.mode === m, onchange: () => { S.mode = m; ui.save(); ui.sound('click'); sync(); } }),
    h('span', { class: 'ticket-paper' }, h('span', { class: 'stub' }, ico(iconName)), h('span', { class: 'ticket-main' }, h('b', null, n(m).name), h('em', null, big), h('small', null, line)), h('span', { class: 'punch' }, ico('check'))));
  const note = h('p', { class: 'mode-note', 'aria-live': 'polite' });
  const diff = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': '电脑对手难度' }, Object.entries(DIFFICULTY).map(([id, d]) => h('label', null, h('input', { type: 'radio', name: 'difficulty', value: id, checked: S.difficulty === id, onchange: () => { S.difficulty = id; ui.save(); ui.sound('click'); } }), h('span', null, d.name))));
  const name = h('input', { type: 'text', id: 'nick', maxlength: 8, value: S.name, placeholder: '最多 8 个字', autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done', oninput: () => { S.name = [...name.value.trim()].slice(0, 8).join(''); ui.save(); }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); name.blur(); } } });
  const start = btn('red big start', '开始打雪仗', null, () => { ui.sound('start'); ui.hooks.start({ mode: S.mode, difficulty: S.difficulty }); });
  const card = h('div', { class: 'menu-card sheet snowy' },
    h('fieldset', { class: 'tickets' }, h('legend', { class: 'sr' }, '选择模式'), ticket('ffa', 'ball', `${n('ffa').players} 人混战`, `先击倒 ${n('ffa').target} 人`), ticket('team', 'deer', `${n('team').players / 2} 对 ${n('team').players / 2}`, `先得 ${n('team').target} 分`)),
    note,
    h('div', { class: 'menu-row' }, h('div', { class: 'field' }, h('span', { class: 'lab' }, '对手'), diff), h('div', { class: 'field name' }, h('label', { class: 'lab', for: 'nick' }, '昵称'), name)),
    start);
  const skinName = h('b', { class: 'skin-name', 'aria-live': 'polite' }), dots = h('div', { class: 'skin-dots' });
  const setSkin = (i, quiet) => { i = (i + SKINS.length) % SKINS.length; S.skin = i; if (!quiet) { ui.sound('click'); ui.hooks.skin(i); } sync(); };
  SKINS.forEach((s, i) => dots.append(h('button', { type: 'button', class: 'dot', 'aria-label': s.name, title: s.name, style: `--a:${s.jacket};--b:${s.scarf};--c:${s.accent}`, onclick: () => setSkin(i) }, h('i'))));
  const ward = h('div', { class: 'wardrobe', role: 'group', 'aria-label': '换装' }, h('div', { class: 'skin-tag' }, h('button', { type: 'button', class: 'arrow', 'aria-label': '上一套', onclick: () => setSkin(S.skin - 1), html: ICONS.prev }), skinName, h('button', { type: 'button', class: 'arrow', 'aria-label': '下一套', onclick: () => setSkin(S.skin + 1), html: ICONS.next })), dots);
  const canFull = document.fullscreenEnabled || /** @type {any} */ (document).webkitFullscreenEnabled;
  const hang = h('nav', { class: 'hangers', 'aria-label': '更多' }, hanger('book', '玩法', () => ui.open('help')), hanger('gear', '设置', () => ui.open('settings')), canFull && hanger('full', '全屏', () => ui.fullscreen()));
  const el = h('section', { class: 'screen menu' }, h('h1', { class: 'menu-logo' }, h('picture', null, h('source', { media: '(max-height:560px),(orientation:portrait)', srcset: 'assets/ui/logo.svg' }), h('img', { src: 'assets/ui/logo-stack.svg', alt: '圣诞雪仗' }))), card, ward, hang);
  function sync() {
    const m = n(S.mode), half = m.players / 2;
    put(note, S.mode === 'team' ? `${TEAMS[0].name}对${TEAMS[1].name}，每队 ${half} 人。${minutes(m.time)}到了就比总分。` : `人人都是对手。${minutes(m.time)}到了，击倒最多的人赢。`);
    put(skinName, SKINS[S.skin].name); [...dots.children].forEach((d, i) => { d.setAttribute('aria-pressed', i === S.skin); });
  }
  sync();
  return { el, sync, start };
}
const hanger = (i, t, f) => h('button', { type: 'button', class: 'hanger', onclick: f }, h('span', { class: 'hanger-tag' }, ico(i), h('span', null, t)));

// ---------- 对话框通用外壳 ----------
export function dialog(cls, title, onclose, ...body) {
  const id = `dlg-${cls}`;
  return h('div', { class: `overlay ov-${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id }, h('div', { class: `sheet snowy dlg ${cls}` }, h('header', null, h('h2', { id }, title), onclose && h('button', { type: 'button', class: 'x', 'aria-label': '关闭', onclick: onclose, html: ICONS.close })), h('div', { class: 'dlg-body' }, body)));
}

// ---------- 玩法 ----------
const put48 = (n, x, y, s, color, i2) => `<g transform="translate(${x} ${y}) scale(${s})" color="${color}" style="--i2:${i2}">${ICONS[n].replace(/<\/?svg[^>]*>/g, '')}</g>`;
const ground = '<path fill="#e9f1f7" d="M0 104c50-12 90 0 140-6s70-10 120-2v44H0z"/><path fill="#bcd3e4" d="M0 122c70-10 120 2 260-6v24H0z"/>';
const flakes = '<g fill="#fff" opacity=".7"><circle cx="24" cy="20" r="2"/><circle cx="92" cy="14" r="1.5"/><circle cx="150" cy="30" r="2"/><circle cx="214" cy="16" r="1.6"/><circle cx="240" cy="48" r="2"/><circle cx="60" cy="44" r="1.5"/></g>';
const kid = (x, y, coat, hat, flip = 1) => `<g transform="translate(${x} ${y}) scale(${flip} 1)"><path fill="#2b3450" d="M-9 14h7v14h-9zM2 14h7l2 14H2z"/><path fill="${coat}" d="M-13-12h26l3 28h-32z"/><path fill="${coat}" d="m10-10 17 4-2 8-15-3z"/><circle fill="#f6ecd6" cx="27" cy="-3" r="5"/><circle fill="#f2c6a5" cx="0" cy="-23" r="13"/><path fill="${hat}" d="M-14-25c0-20 28-20 28 0z"/><path fill="#f6ecd6" d="M-15-28h30v6h-30z"/><circle fill="#f6ecd6" cx="0" cy="-42" r="5"/><path fill="#2b1b14" d="M3-20h3v4H3zM10-20h2.5v4H10z"/></g>`;
const SCENES = [
  `<rect width="260" height="140" fill="#24406b"/>${flakes}${ground}<path fill="#fff" d="M118 120c0-22 14-30 26-28 4-22 34-28 44-10 18-6 30 8 28 20 14 0 20 10 20 18z"/><path fill="#a9cfe3" d="M130 114c14-12 30-8 40-2 16-8 30 0 54 0-20 6-60 6-94 2z"/>${kid(70, 88, '#d8343a', '#2c8f55')}<g fill="#fff"><circle cx="108" cy="72" r="5"/><circle cx="122" cy="58" r="4"/><circle cx="98" cy="52" r="3.5"/></g><path fill="none" stroke="#e3ae4c" stroke-width="4" stroke-dasharray="7 5" d="M152 74C142 44 112 34 92 50"/><path fill="#e3ae4c" d="m84 60 3-18 13 11z"/>`,
  `<rect width="260" height="140" fill="#1b4a3c"/><path fill="#e9f1f7" d="M0 122h65v-20h65V82h65V60h65v80H0z"/><path fill="#bcd3e4" d="M0 128h71v-20h65V88h65V66h59v74H0z"/>${[['hand', 0, 84, 0], ['pistol', 65, 62, 1], ['rifle', 130, 42, 2], ['rocket', 195, 20, 3]].map(([n, x, y]) => put48(n, x + 8, y, 1.02, '#f6ecd6', '#1b4a3c')).join('')}${[122, 102, 80].map((y, i) => `<text x="${i * 65 + 98}" y="${y}" text-anchor="middle" font-size="15" fill="#8f161f" class="num">${WEAPONS[i + 1].cost} 雪</text>`).join('')}`,
  `<rect width="260" height="140" fill="#24406b"/>${flakes}${ground}${kid(48, 88, '#2c8f55', '#c8262e')}<path fill="none" stroke="#f6ecd6" stroke-width="3" stroke-dasharray="3 8" d="M82 80C112 52 146 52 172 72"/><g fill="#fff"><circle cx="182" cy="76" r="10"/><circle cx="166" cy="62" r="3.5"/><circle cx="170" cy="92" r="3"/><circle cx="184" cy="56" r="2.6"/><circle cx="160" cy="78" r="2.2"/></g>${put48('snowman', 194, 44, 2, '#fff', '#24406b')}<path fill="#f6ecd6" d="M192 20h60v10h-60z"/><path fill="#c8262e" d="M194 22h16v6h-16z"/>`,
];
export function buildHelp(ui) {
  const card = (i, t, ...d) => h('li', { class: 'how' }, h('div', { class: 'how-pic', html: `<svg viewBox="0 0 260 140" aria-hidden="true">${SCENES[i]}</svg>` }), h('h3', null, h('i', null, i + 1), t), h('p', null, d));
  const row = (act, t) => h('li', null, key(act), h('span', null, t));
  return dialog('help', '怎么玩', () => ui.close('help'),
    h('ol', { class: 'hows' },
      card(0, '收雪', '站在雪地上按住 ', key('collect'), '。雪堆比雪地快得多，石板路上没有雪。'),
      card(1, '升级', '雪攒够了按 ', key('upgrade'), '，徒手升手枪，再升步枪、火箭筒。'),
      card(2, '开打', '按 ', key('fire'), ' 开火。体温打到零，对手就会变成雪人。')),
    h('ul', { class: 'keys' }, row('move', '走动'), row('look', '转视角'), row('fire', '开火；徒手时按住蓄力'), row('aim', '瞄准'), row('collect', '收集雪'), row('upgrade', '升级武器'), row('reload', '装填'), row('jump', '跳'), row('slot', '换武器'), row('scores', '看比分')),
    h('ul', { class: 'facts' },
      h('li', null, ico('ball'), '雪也是弹药：手枪、步枪一发 1 份，火箭筒一发 ' + WEAPONS[3].snowPerRound + ' 份。徒手捏雪球不花雪。'),
      h('li', null, ico('gift'), '道具走过去自动拾取，不用按键。礼物里可能是雪、加速或护盾。'),
      h('li', null, ico('cocoa'), `热可可回 ${PICKUPS.cocoa.heal} 点体温，体温满了就变成护盾。篝火旁会慢慢回暖。`),
      h('li', null, ico('snowman'), '倒下后掉一级武器，留下一个雪包，几秒后重新上场。')));
}

// ---------- 设置 ----------
export function buildSettings(ui) {
  const S = ui.settings, ver = document.documentElement.dataset.v;
  const row = (label, ctl, hint, cls = '') => h('div', { class: `set ${cls}` }, h('span', { class: 'set-l' }, label, hint && h('small', null, hint)), ctl);
  const range = (k, label, min, max, step, fmt, live) => {
    const out = h('output', null, fmt(S[k])), fill = () => inp.style.setProperty('--v', (S[k] - min) / (max - min));
    const inp = h('input', { type: 'range', min, max, step, value: S[k], 'aria-label': label, oninput: () => { S[k] = +inp.value; put(out, fmt(S[k])); fill(); if (live) ui.applySoon(); }, onchange: () => { ui.apply(); if (k === 'sfx') ui.sound('click'); } });
    fill(); return h('div', { class: 'range' }, inp, out);
  };
  const toggle = (k, label) => h('label', { class: 'toggle' }, h('input', { type: 'checkbox', role: 'switch', checked: !!S[k], 'aria-label': label, onchange: (e) => { S[k] = e.target.checked; ui.sound('click'); ui.apply(); } }), h('span'));
  const seg = (k, label, opts) => h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, opts.map(([v, t]) => h('label', null, h('input', { type: 'radio', name: `set-${k}`, value: v, checked: S[k] === v, onchange: () => { S[k] = v; ui.sound('click'); ui.apply(); } }), h('span', null, t))));
  const pct = (v) => `${Math.round(v * 100)}%`, x = (v) => `${v.toFixed(1)} 倍`;
  return dialog('settings', '设置', () => ui.close('settings'),
    row('画质', seg('quality', '画质', [['auto', '自动'], ['high', '高'], ['medium', '中'], ['low', '低']])),
    row('音乐', range('music', '音乐音量', 0, 1, 0.05, pct, true)), row('音效', range('sfx', '音效音量', 0, 1, 0.05, pct, true)),
    row('鼠标与手柄灵敏度', range('sens', '鼠标与手柄灵敏度', 0.3, 3, 0.1, x)), row('触屏灵敏度', range('touchSens', '触屏灵敏度', 0.3, 3, 0.1, x)),
    row('震屏', range('shake', '震屏强度', 0, 1, 0.1, pct)),
    row('辅助瞄准', toggle('aimAssist', '辅助瞄准'), '触屏和手柄有效'), row('上下视角反转', toggle('invertY', '上下视角反转')), row('左手开火键', toggle('leftFire', '左手开火键'), '触屏有效'), ver && h('p', { class: 'ver' }, `版本 ${ver}`));
}

// ---------- 暂停 ----------
export function buildPause(ui) {
  let armed = false;
  const quit = btn('pine', '退出对局', 'home', () => { if (armed) { ui.sound('close'); ui.hooks.quit(); } else { armed = true; put(quit.lastChild, '再按一次退出'); quit.classList.add('armed'); ui.sound('click'); } });
  const d = dialog('pause', '歇一会儿', null, btn('red big', '继续', 'play', () => { ui.sound('close'); ui.hooks.resume(); }), btn('pine', '玩法', 'book', () => ui.open('help')), btn('pine', '设置', 'gear', () => ui.open('settings')), quit);
  return { el: d, reset() { armed = false; put(quit.lastChild, '退出对局'); quit.classList.remove('armed'); } };
}

// ---------- 结算 ----------
export function rankTable(match, cap) {
  const team = match.mode === 'team', all = match.ranking();
  const head = () => h('tr', null, ['名次', '玩家', '击倒', '助攻', '倒下', '伤害', '命中'].map((t, i) => h('th', { scope: 'col', class: i === 1 ? 'who' : i > 4 ? 'opt' : '' }, i === 0 ? h('span', { class: 'sr' }, t) : t)));
  const line = (p, i) => h('tr', { class: p.id === 0 ? 'me' : '' }, h('td', { class: 'rk' }, i + 1), h('td', { class: 'who' }, h('i', { class: 'sw', style: `--a:${SKINS[p.skin].jacket};--b:${SKINS[p.skin].scarf}` }), h('span', null, p.name)), h('td', { class: 'big' }, p.stats.ko), h('td', null, p.stats.assist), h('td', null, p.stats.down), h('td', { class: 'opt' }, Math.round(p.stats.dmg)), h('td', { class: 'opt' }, p.stats.shots ? `${Math.min(100, Math.round((p.stats.hits / p.stats.shots) * 100))}%` : '—'));
  if (!team) return [h('table', { class: 'rank' }, h('caption', { class: 'sr' }, cap), h('thead', null, head()), h('tbody', null, all.map(line)))];
  return [0, 1].map((t) => h('table', { class: `rank team t${t}` }, h('caption', null, ico(TEAM_ICON[t]), h('b', null, TEAMS[t].name), h('em', null, match.teamScore[t])), h('thead', null, head()), h('tbody', null, all.filter((p) => p.team === t).map(line))));
}
/** 称号：每人最多一个，优先让玩家自己拿到 */
export function honours(match) {
  const P = match.players, best = (f, min) => { let b = null, v = min; for (const p of P) { const q = f(p); if (q > v || (q === v && b && p.id === 0)) { v = q; b = p; } } return b && { p: b, v }; };
  const acc = (p) => (p.stats.shots >= 15 ? p.stats.hits / p.stats.shots : 0);
  const list = [
    ['aim', '雪球神投手', best(acc, 0.2), (v) => `命中 ${Math.round(Math.min(1, v) * 100)}%`],
    ['shovel', '铲雪冠军', best((p) => p.stats.snow, 60), (v) => `收了 ${Math.round(v)} 份雪`],
    ['rocket', '小镇爆破手', best((p) => p.stats.rocketKo, 1), (v) => `火箭筒击倒 ${v} 人`],
    ['hand', '徒手高手', best((p) => p.stats.handKo, 1), (v) => `徒手击倒 ${v} 人`],
    ['hat', '专打帽子', best((p) => p.stats.heads, 3), (v) => `正中脑袋 ${v} 次`],
    ['flame', '停不下来', best((p) => p.stats.best, 3), (v) => `连续击倒 ${v} 人`],
    ['heart', '热心队友', best((p) => p.stats.assist, 2), (v) => `助攻 ${v} 次`],
    ['snowman', '雪人专业户', best((p) => p.stats.down, 5), (v) => `变成雪人 ${v} 次`],
  ].filter((x) => x[2]);
  const used = new Set(), out = [];
  for (const mine of [true, false]) for (const [i, t, b, f] of list) if (out.length < 4 && !used.has(b.p.id) && (b.p.id === 0) === mine) { used.add(b.p.id); out.push({ icon: i, title: t, name: b.p.name, me: b.p.id === 0, value: f(b.v) }); }
  return out.slice(0, 3);
}
export function buildResults(ui, { match, won }) {
  const team = match.mode === 'team', r = match.ranking(), place = r.findIndex((p) => p.id === 0) + 1, me = match.players[0];
  const title = team ? (match.winner < 0 ? '握手言和' : won ? `${TEAMS[match.winner].name}获胜` : `${TEAMS[match.winner].name}赢了`) : won ? '你是雪仗冠军' : `你拿了第 ${place} 名`;
  const sub = team ? `${TEAMS[0].name} ${match.teamScore[0]} 比 ${match.teamScore[1]} ${TEAMS[1].name}` : won ? `击倒 ${me.stats.ko} 人，全镇第一` : `冠军是${r[0].name}，击倒 ${r[0].stats.ko} 人`;
  const again = btn('red big', '再来一局', 'again', () => { ui.sound('start'); ui.hooks.rematch(); }), home = btn('pine', '返回大厅', 'home', () => { ui.sound('close'); ui.hooks.quit(); });
  const el = h('section', { class: `screen results ${won ? 'won' : 'lost'} ${team ? 'is-team' : ''}` },
    h('header', { class: 'res-title' }, h('div', { class: 'ribbon' }, ico(won ? 'crown' : 'snowman'), h('h2', null, title)), h('p', null, sub)),
    h('ul', { class: 'honours' }, honours(match).map((o, i) => h('li', { class: o.me ? 'me' : '', style: `--i:${i}` }, ico(o.icon), h('b', null, o.title), h('span', null, o.name), h('small', null, o.value)))),
    h('div', { class: 'sheet snowy res-sheet' }, h('div', { class: 'res-tables' }, rankTable(match, '完整排名')), h('div', { class: 'res-btns' }, again, home)));
  return { el, focus: again };
}
export { WEAPON_ICON };
