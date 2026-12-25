// 大厅、玩法说明、设置、暂停、结算、载入页。
import { siegeTable, siegeResults, siegeHelp } from './siege.js';
import { buildHub } from './hub.js';
import { MODES, WEAPONS, DIFFICULTY, TEAMS, XTEAMS, XMAS, SNOW, GRAB, PICKUPS, NIGHTMARE_WINS, nightmareOpen } from '../config.js';
import { SKINS } from '../data/skins.js';
import { L, TITLE, lang, nameOf } from '../core/i18n.js';
import { ITEMS } from '../data/outfits.js';
import { wear } from './icons-wear.js';
import { h, ico, key, put, plural, ordinal } from './dom.js';
import { ICONS, WEAPON_ICON, TEAM_ICON } from './icons.js';
import { XICON, XNAME, xRank, xResults, xHelp } from './xmas.js';

const minutes = (s) => { const m = Math.floor(s / 60), r = s % 60; return r ? L(`${m} 分 ${r} 秒`, `${m}:${String(r).padStart(2, '0')}`) : L(`${m} 分钟`, `${m} min`); };
/** 字标：默认横排，stack 叠排 */
const LOGO = (stack) => `assets/ui/logo${L('', '-en')}${stack ? '-stack' : ''}.svg`;
/** 倒计时数字：at() 给出到点的时刻；元素离开页面后自己停 */
export function countdown(e, at) { const f = () => put(e, String(Math.max(0, Math.ceil(((at() || 0) - performance.now()) / 1000)))); f(); let seen = false; const t = setInterval(() => { if (e.isConnected) { seen = true; f(); } else if (seen) clearInterval(t); }, 200); return e; }
export const btn = (cls, label, iconName, onclick, attrs) => h('button', { type: 'button', class: `btn ${cls}`, onclick, ...attrs }, iconName && ico(iconName), h('span', null, label));

// ---------- 载入页：织一条围巾 ----------
const TIPS = [
  ['正中脑袋的雪球更冷', 'Aim for the head. It’s colder up there'], ['雪堆收雪比雪地快得多', 'Snow piles fill you up much faster than open ground'], ['雪也是弹药，别一次花光', 'Snow is ammo too, so don’t spend it all at once'], ['热可可和篝火都能回暖', 'Hot cocoa and campfires both warm you up'],
  ['升级时挨打会被打断', 'Getting hit interrupts your upgrade'], ['火箭筒能炸碎雪墙', 'Rockets blow snow walls to bits'], ['倒下会掉一级武器，也会掉下雪包', 'Get knocked out and you lose a weapon level and drop a bag of snow'], [`背包里雪最多装 ${SNOW.max} 份`, `You can carry up to ${SNOW.max} snow`],
];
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
  const text = h('p', { class: 'load-text' }, L('正在布置小镇', 'Decorating the town')), pct = h('b', { class: 'load-pct' }, '0%'), tip = h('p', { class: 'load-tip' }, L(...TIPS[(Math.random() * TIPS.length) | 0]));
  const bar = h('div', { class: 'scarf', role: 'progressbar', 'aria-label': L('载入进度', 'Loading progress'), 'aria-valuemin': 0, 'aria-valuemax': 100 }, clip, needles);
  const el = h('section', { class: 'screen loading' }, h('div', { class: 'load-hills', html: HILLS }), h('div', { class: 'load-body' }, h('img', { class: 'logo', src: LOGO(lang() === 'en'), alt: TITLE[lang()], width: L(792, 1179), height: L(258, 507) }), bar, h('div', { class: 'load-line' }, text, pct), tip));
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
const LEVEL_NOTE = { easy: ['第一次玩，选这个', 'New here? Start with this one'], normal: ['有来有回，正好练手', 'A good, fair scrap'], hard: ['会躲闪，会找掩护，别大意', 'They dodge, take cover and punish mistakes'], nightmare: ['几乎不会失手，祝你好运', 'They hardly ever miss. Good luck!'] };
/** 三颗雪球表示噩梦的解锁进度 */
const winDots = (wins, need) => h('span', { class: 'wins', 'aria-hidden': 'true' }, Array.from({ length: need }, (_, i) => h('i', { class: i < wins ? 'on' : '' })));
export function buildMenu(ui) {
  const S = ui.settings, n = (m) => MODES[m];
  const ticket = (m, iconName, big, line, name = nameOf(n(m)), tag) => h('label', { class: `ticket t-${m}` },
    h('input', { type: 'radio', name: 'mode', value: m, checked: S.mode === m, onchange: () => { S.mode = m; ui.save(); ui.sound('click'); sync(); } }),
    h('span', { class: 'ticket-paper' }, h('span', { class: 'stub' }, ico(iconName)), tag && h('span', { class: 'limited' }, tag), h('span', { class: 'ticket-main' }, h('b', null, name), h('em', null, big), h('small', null, line)), h('span', { class: 'punch' }, ico('check'))));
  const note = h('p', { class: 'mode-note', 'aria-live': 'polite' });
  // 圣诞特供：先选阵营
  const X = n('xmas'), camp = (t, count, line) => h('label', { class: `camp x${t}` }, h('input', { type: 'radio', name: 'side', value: t, checked: (S.side ? 1 : 0) === t, onchange: () => { S.side = t; ui.save(); ui.sound('click'); sync(); } }), h('span', null, ico(XICON[t]), h('span', null, h('b', null, nameOf(XTEAMS[t])), h('small', null, L(`${count} 人，${line}`, `${count}, ${line}`)))));
  const camps = h('div', { class: 'camps', role: 'radiogroup', 'aria-label': L('选择阵营', 'Choose a side') }, camp(0, X.humans, L('撑到最后', 'hold out')), camp(1, X.players - X.humans, L('抓住所有人', 'catch them all')));
  // 难度：噩梦没解锁时是一格带锁的按钮，点了说明怎么解锁；存着噩梦但没解锁（清过数据）按困难显示
  const level = () => (S.difficulty === 'nightmare' && !nightmareOpen(S) ? 'hard' : S.difficulty in DIFFICULTY ? S.difficulty : 'easy');
  const diff = h('div', { class: 'seg levels', role: 'radiogroup', 'aria-label': L('电脑对手难度', 'Bot difficulty') }), about = h('small', { class: 'level-note', role: 'status' });
  let hintT = 0;
  const tellLevel = () => { clearTimeout(hintT); about.classList.remove('tell'); put(about, L(...LEVEL_NOTE[level()])); };
  const tellLock = () => {
    const wins = S.hardWins || 0, left = NIGHTMARE_WINS - wins; ui.sound('click'); clearTimeout(hintT); hintT = setTimeout(tellLevel, 5000);
    put(about, L(`困难再赢 ${left} 场解锁（${wins}/${NIGHTMARE_WINS}）`, `Win ${left} more on Hard to unlock (${wins}/${NIGHTMARE_WINS})`)); about.classList.remove('tell'); void about.offsetWidth; about.classList.add('tell');
  };
  let drawn = '';
  function drawLevels() {
    const open = nightmareOpen(S), sig = `${open}|${S.hardWins}`;
    if (sig !== drawn) {
      drawn = sig;
      diff.replaceChildren(...Object.entries(DIFFICULTY).map(([id, d]) => (id === 'nightmare' && !open
        ? h('button', { type: 'button', class: 'level-lock', 'aria-label': L(`${d.name}，未解锁，困难胜场 ${S.hardWins || 0}/${NIGHTMARE_WINS}`, `${d.en}, locked. Hard wins: ${S.hardWins || 0} of ${NIGHTMARE_WINS}`), onclick: tellLock }, h('b', null, ico('lock'), nameOf(d)), winDots(S.hardWins || 0, NIGHTMARE_WINS))
        : h('label', { class: `lv-${id}` }, h('input', { type: 'radio', name: 'difficulty', value: id, onchange: () => { S.difficulty = id; ui.save(); ui.sound('click'); tellLevel(); } }), h('span', null, id === 'nightmare' && ico('nightmare'), nameOf(d))))));
    }
    for (const i of diff.querySelectorAll('input')) i.checked = i.value === level();
    tellLevel();
  }
  const max = L(8, 12), name = h('input', { type: 'text', id: 'nick', maxlength: max, value: S.name, placeholder: L('起个名字', 'Pick a name'), autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': L('昵称', 'Nickname'), oninput: () => { S.name = [...name.value.trim()].slice(0, max).join(''); ui.save(); }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); name.blur(); } } });
  const start = btn('red big start', L('开始打雪仗', 'Start the fight'), null, () => { ui.sound('start'); ui.hooks.start({ mode: S.mode, difficulty: level(), side: S.side ? 1 : 0 }); });
  const card = h('div', { class: 'menu-card sheet snowy' },
    h('fieldset', { class: 'tickets' }, h('legend', { class: 'sr' }, L('选择模式', 'Choose a mode')), ticket('ffa', 'ball', L(`${n('ffa').players} 人混战`, `${n('ffa').players}-player brawl`), L(`先击倒 ${n('ffa').target} 人`, `First to ${n('ffa').target} KOs`)), ticket('team', 'deer', L(`${n('team').players / 2} 对 ${n('team').players / 2}`, `${n('team').players / 2} v ${n('team').players / 2}`), L(`先得 ${n('team').target} 分`, `First team to ${n('team').target}`)), ticket('grab', 'gift', L(`${n('grab').players / 2} 对 ${n('grab').players / 2}`, `${n('grab').players / 2} v ${n('grab').players / 2}`), L(`先送到 ${n('grab').target} 件`, `First to ${n('grab').target} gifts`)), ticket('xmas', 'pumpkin', L(`${X.humans} 对 ${X.players - X.humans}`, `${X.humans} v ${X.players - X.humans}`), L('捣蛋鬼来了', 'Tricksters!'), XNAME(), L('限定', 'Limited')), ticket('siege', 'shield', L('单人或合作', 'Solo or co-op'), L('守住防御塔', 'Hold the tower'))),
    camps, note,
    h('div', { class: 'field' }, h('div', { class: 'lab-line' }, h('span', { class: 'lab' }, L('对手', 'Bots')), about), diff),
    h('div', { class: 'menu-foot' }, h('div', { class: 'field name' }, h('label', { class: 'lab', for: 'nick' }, L('昵称', 'Nickname')), name), h('div', { class: 'start-row' }, start, ui.hooks.online?.ready && btn('pine mates', L('联机', 'Online'), 'mates', () => ui.openRoom(), { 'aria-label': L('联机对战', 'Play online') }))),
    h('p', { class: 'credit' }, L('本游戏完全免费 · 作者：落鸿 · 保留所有权利', 'Free to play · Made by 落鸿 · All rights reserved')));   // 版权说明见根目录 LICENSE
  const skinName = h('b', { class: 'skin-name', 'aria-live': 'polite' }), dots = h('div', { class: 'skin-dots' });
  const setSkin = (i, quiet) => { i = (i + SKINS.length) % SKINS.length; S.skin = i; if (!quiet) { ui.sound('click'); ui.hooks.skin(i); } sync(); };
  SKINS.forEach((s, i) => dots.append(h('button', { type: 'button', class: 'dot', 'aria-label': nameOf(s), title: nameOf(s), style: `--a:${s.jacket};--b:${s.scarf};--c:${s.accent}`, onclick: () => setSkin(i) }, h('i'))));
  // 换装牌两侧：成就、衣柜
  const side = (i, t, page) => h('button', { type: 'button', class: `side-tag ${page}`, onclick: () => ui.open('closet', page) }, ico(i), h('span', null, t));
  const closet = side('closet', L('衣柜', 'Outfits'), 'wear'), awards = side('cup', L('成就', 'Awards'), 'ach');
  const ward = h('div', { class: 'wardrobe', role: 'group', 'aria-label': L('换装', 'Outfit') }, h('div', { class: 'ward-row' }, awards, h('div', { class: 'skin-tag' }, h('button', { type: 'button', class: 'arrow', 'aria-label': L('上一套', 'Previous outfit'), onclick: () => setSkin(S.skin - 1), html: ICONS.prev }), skinName, h('button', { type: 'button', class: 'arrow', 'aria-label': L('下一套', 'Next outfit'), onclick: () => setSkin(S.skin + 1), html: ICONS.next })), closet), dots);
  const fresh = () => closet.classList.toggle('has-new', ITEMS.some((i) => ui.hooks.progress?.isNew(i.id)));
  const canFull = document.fullscreenEnabled || /** @type {any} */ (document).webkitFullscreenEnabled;
  // 语言牌写对方的语言，看不懂当前界面的人也找得到
  const other = lang() === 'zh' ? { v: 'en', t: 'EN', full: 'English', tag: 'en' } : { v: 'zh', t: '中文', full: '中文', tag: 'zh-CN' };
  const tongue = hanger('globe', other.t, () => { ui.sound('click'); ui.setLanguage(other.v); }, { class: 'hanger tongue', lang: other.tag, 'aria-label': other.full, title: other.full });
  // 家园：只有联机服务器提供的网页才有（GitHub Pages 上没有服务器，存不了东西）
  const mine = ui.hooks.house?.ready && hanger('home', L('我的家', 'My home'), () => ui.open('hm-gate', ''), { class: 'hanger is-home' }), home = (on) => { if (mine) mine.classList.toggle('has-new', !!on); };
  const hang = h('nav', { class: `hangers ${mine ? 'has-home' : ''}`, 'aria-label': L('更多', 'More') }, mine, tongue, hanger('book', L('玩法', 'Help'), () => ui.open('help')), hanger('gear', L('设置', 'Settings'), () => ui.open('settings')), canFull && hanger('full', L('全屏', 'Fullscreen'), () => ui.fullscreen()));
  const hub = ui.hooks.online?.hub ? buildHub(ui) : null;
  const el = h('section', { class: `screen menu ${hub ? 'net' : ''}` }, h('h1', { class: 'menu-logo' }, h('picture', null, h('source', { media: '(max-height:560px),(orientation:portrait)', srcset: LOGO(false) }), h('img', { src: LOGO(true), alt: TITLE[lang()] }))), card, ward, hang, hub?.el);
  let wasX, sided;
  function sync() {
    const m = n(S.mode), half = m.players / 2, xmas = S.mode === 'xmas', ghoul = xmas && S.side === 1; el.classList.toggle('is-xmas', xmas); if (xmas !== wasX) { wasX = xmas; ui.view0 = ''; }
    if (sided !== undefined && sided !== ghoul) ui.hooks.side?.(ghoul); sided = ghoul;
    put(note, S.mode === 'siege' ? L('守住小镇中央的防御塔，捣蛋鬼一波比一波多。打倒他们赚金币，修塔、装炮塔、布陷阱。', 'Hold the tower in the middle of town as the waves grow. Earn coins, repair, add turrets and lay traps.') : xmas ? (ghoul ? L('砍中两下就让人类入伙。开局选一个全队大招，越倒下越强。', 'Two slashes turn a human. Pick a team ultimate that grows each time you fall.') : L(`打倒捣蛋鬼选能力，挨 ${XMAS.hearts} 下就会变成他们。`, `Drop tricksters for perks. ${XMAS.hearts} hits and you join them.`)) : S.mode === 'grab'
      ? L('把大礼包扛回自己的基地。扛着走得慢，不能开火，挨打会掉。', 'Carry the big gifts to your base. You’re slow, you can’t fire, and hits make you drop them.') : S.mode === 'team'
      ? L(`${TEAMS[0].name}对${TEAMS[1].name}，每队 ${half} 人。${minutes(m.time)}到了就比总分。`, `${TEAMS[0].en} vs ${TEAMS[1].en}. Top score in ${minutes(m.time)} wins.`)
      : L(`人人都是对手。${minutes(m.time)}到了，击倒最多的人赢。`, `No friends here. Most KOs in ${minutes(m.time)} wins.`));
    fresh(); drawLevels(); put(skinName, nameOf(SKINS[S.skin])); [...dots.children].forEach((d, i) => { d.setAttribute('aria-pressed', i === S.skin); });
  }
  sync();
  return { el, sync, start, tongue, fresh, hub, home };
}
const hanger = (i, t, f, attrs) => h('button', { type: 'button', class: 'hanger', onclick: f, ...attrs }, h('span', { class: 'hanger-tag' }, ico(i), h('span', null, t)));

// ---------- 对话框通用外壳 ----------
export function dialog(cls, title, onclose, ...body) {
  const id = `dlg-${cls}`;
  return h('div', { class: `overlay ov-${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id }, h('div', { class: `sheet snowy dlg ${cls}` }, h('header', null, h('h2', { id }, title), onclose && h('button', { type: 'button', class: 'x', 'aria-label': L('关闭', 'Close'), onclick: onclose, html: ICONS.close })), h('div', { class: 'dlg-body' }, body)));
}

// ---------- 玩法 ----------
const put48 = (n, x, y, s, color, i2) => `<g transform="translate(${x} ${y}) scale(${s})" color="${color}" style="--i2:${i2}">${ICONS[n].replace(/<\/?svg[^>]*>/g, '')}</g>`;
const ground = '<path fill="#e9f1f7" d="M0 104c50-12 90 0 140-6s70-10 120-2v44H0z"/><path fill="#bcd3e4" d="M0 122c70-10 120 2 260-6v24H0z"/>';
const flakes = '<g fill="#fff" opacity=".7"><circle cx="24" cy="20" r="2"/><circle cx="92" cy="14" r="1.5"/><circle cx="150" cy="30" r="2"/><circle cx="214" cy="16" r="1.6"/><circle cx="240" cy="48" r="2"/><circle cx="60" cy="44" r="1.5"/></g>';
const kid = (x, y, coat, hat, flip = 1) => `<g transform="translate(${x} ${y}) scale(${flip} 1)"><path fill="#2b3450" d="M-9 14h7v14h-9zM2 14h7l2 14H2z"/><path fill="${coat}" d="M-13-12h26l3 28h-32z"/><path fill="${coat}" d="m10-10 17 4-2 8-15-3z"/><circle fill="#f6ecd6" cx="27" cy="-3" r="5"/><circle fill="#f2c6a5" cx="0" cy="-23" r="13"/><path fill="${hat}" d="M-14-25c0-20 28-20 28 0z"/><path fill="#f6ecd6" d="M-15-28h30v6h-30z"/><circle fill="#f6ecd6" cx="0" cy="-42" r="5"/><path fill="#2b1b14" d="M3-20h3v4H3zM10-20h2.5v4H10z"/></g>`;
const SCENES = () => [
  `<rect width="260" height="140" fill="#24406b"/>${flakes}${ground}<path fill="#fff" d="M118 120c0-22 14-30 26-28 4-22 34-28 44-10 18-6 30 8 28 20 14 0 20 10 20 18z"/><path fill="#a9cfe3" d="M130 114c14-12 30-8 40-2 16-8 30 0 54 0-20 6-60 6-94 2z"/>${kid(70, 88, '#d8343a', '#2c8f55')}<g fill="#fff"><circle cx="108" cy="72" r="5"/><circle cx="122" cy="58" r="4"/><circle cx="98" cy="52" r="3.5"/></g><path fill="none" stroke="#e3ae4c" stroke-width="4" stroke-dasharray="7 5" d="M152 74C142 44 112 34 92 50"/><path fill="#e3ae4c" d="m84 60 3-18 13 11z"/>`,
  `<rect width="260" height="140" fill="#1b4a3c"/><path fill="#e9f1f7" d="M0 122h65v-20h65V82h65V60h65v80H0z"/><path fill="#bcd3e4" d="M0 128h71v-20h65V88h65V66h59v74H0z"/>${[['hand', 0, 84, 0], ['pistol', 65, 62, 1], ['rifle', 130, 42, 2], ['rocket', 195, 20, 3]].map(([n, x, y]) => put48(n, x + 8, y, 1.02, '#f6ecd6', '#1b4a3c')).join('')}${[122, 102, 80].map((y, i) => `<text x="${i * 65 + 98}" y="${y}" text-anchor="middle" font-size="15" fill="#8f161f" class="num">${WEAPONS[i + 1].cost} ${L('雪', 'snow')}</text>`).join('')}`,
  `<rect width="260" height="140" fill="#24406b"/>${flakes}${ground}${kid(48, 88, '#2c8f55', '#c8262e')}<path fill="none" stroke="#f6ecd6" stroke-width="3" stroke-dasharray="3 8" d="M82 80C112 52 146 52 172 72"/><g fill="#fff"><circle cx="182" cy="76" r="10"/><circle cx="166" cy="62" r="3.5"/><circle cx="170" cy="92" r="3"/><circle cx="184" cy="56" r="2.6"/><circle cx="160" cy="78" r="2.2"/></g>${put48('snowman', 194, 44, 2, '#fff', '#24406b')}<path fill="#f6ecd6" d="M192 20h60v10h-60z"/><path fill="#c8262e" d="M194 22h16v6h-16z"/>`,
];
export function buildHelp(ui) {
  const pics = SCENES(), card = (i, t, ...d) => h('li', { class: 'how' }, h('div', { class: 'how-pic', html: `<svg viewBox="0 0 260 140" aria-hidden="true">${pics[i]}</svg>` }), h('h3', null, h('i', null, i + 1), t), h('p', null, d));
  const row = (act, t) => h('li', null, key(act), h('span', null, t));
  const mode = ui.hud.match && ui.screen !== 'menu' ? ui.hud.match.mode : ui.settings.mode, special = xHelp(), first = mode === 'xmas', haul = grabHelp(), gFirst = mode === 'grab', hold = siegeHelp(MODES.siege), sFirst = mode === 'siege';
  return dialog('help', L('怎么玩', 'How to play'), () => ui.close('help'), first && special, gFirst && haul, sFirst && hold,
    h('ol', { class: 'hows' },
      card(0, L('收雪', 'Gather snow'), L('站在雪地上按住 ', 'Stand on snow and hold '), key('collect'), L('。雪堆比雪地快得多，石板路上没有雪。', '. Piles fill you up much faster than open ground. Stone paths have none.')),
      card(1, L('升级', 'Upgrade'), L('雪攒够了按 ', 'Got enough snow? Press '), key('upgrade'), L('，徒手升手枪，再升步枪、火箭筒。', '. Bare hands become a pistol, then a rifle, then a rocket launcher.')),
      card(2, L('开打', 'Fight'), L('按 ', 'Press '), key('fire'), L(' 开火。体温打到零，对手就会变成雪人。', ' to fire. Bare hands? Hold it to pack a harder snowball. At zero warmth, they turn into a snowman.'))),
    h('ul', { class: 'keys' }, row('move', L('走动', 'Move')), row('look', L('转视角', 'Look')), row('fire', L('开火；徒手时按住蓄力', 'Fire or throw')), row('aim', L('瞄准；捣蛋鬼飞扑', 'Aim or pounce')), row('collect', L('收集雪', 'Gather snow')), row('upgrade', L('升级武器', 'Upgrade')), row('reload', L('装填', 'Reload')), row('jump', L('跳', 'Jump')), row('view', L('高位视角：从高处往下看，身后也看得见', 'High view: look down from above and see behind you')), row('slot', L('换武器', 'Switch weapon')), row('scores', L('看比分', 'Scores')), row('emote', L('做表情', 'Emote'))),
    h('ul', { class: 'facts' },
      h('li', null, ico('ball'), L(`雪也是弹药：手枪、步枪一发 1 份，火箭筒一发 ${WEAPONS[3].snowPerRound} 份。徒手捏雪球不花雪。`, `Snow is ammo too: 1 per pistol or rifle shot, ${WEAPONS[3].snowPerRound} per rocket. Throwing by hand is free.`)),
      h('li', null, ico('gift'), L('道具走过去自动拾取，不用按键。礼物里可能是雪、加速或护盾。', 'Walk over an item to pick it up, no button needed. Gifts hold snow, a speed boost or a shield.')),
      h('li', null, ico('cocoa'), L(`热可可回 ${PICKUPS.cocoa.heal} 点体温，体温满了就变成护盾。篝火旁会慢慢回暖。`, `Hot cocoa gives back ${PICKUPS.cocoa.heal} warmth, or a shield if you’re already toasty. Campfires warm you up bit by bit.`)),
      h('li', null, ico('snowman'), L('倒下后掉一级武器，留下一个雪包，几秒后重新上场。', 'Get knocked out and you lose a weapon level and drop a bag of snow. You’re back in a few seconds.'))), !gFirst && haul, !sFirst && hold, !first && special);
}
/** 抢礼物的玩法说明；规则见 docs/GRAB.md */
function grabHelp() {
  const li = (i, ...t) => h('li', null, ico(i), h('span', null, t)), T = MODES.grab;
  return h('section', { class: 'xhelp ghelp' }, h('h3', null, ico('gift'), nameOf(T)),
    h('ul', { class: 'facts' },
      li('gift', L('大礼包从天而降，小地图上一直看得见。走过去就扛起来，一次扛一件。', 'Big gifts keep landing around town and always show on the minimap. Walk up to one to lift it, one at a time.')),
      li('home', L(`扛进自己基地的光圈算送达，另得 ${GRAB.snow} 份雪。先送到 ${T.target} 件的队伍赢。`, `Step into your base ring to deliver it and earn ${GRAB.snow} snow. First team to ${T.target} wins.`)),
      li('ball', L('扛着的时候走得慢，不能开火、收雪和升级。按 ', 'While carrying you’re slow and can’t fire, gather or upgrade. Press '), key('fire'), L(' 可以放下。', ' to put it down.')),
      li('snowman', L(`短时间内掉 ${GRAB.drop} 点体温，或者倒下，礼包就会掉在原地，谁都能捡。护盾能帮你挡一阵。`, `Lose ${GRAB.drop} warmth quickly, or get knocked out, and it drops for anyone to take. A shield buys you time.`))));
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
  const pct = (v) => `${Math.round(v * 100)}%`, x = (v) => L(`${v.toFixed(1)} 倍`, `${v.toFixed(1)}×`);
  const tongue = h('div', { class: 'seg', role: 'radiogroup', 'aria-label': L('语言', 'Language') }, [['zh', '中文', 'zh-CN'], ['en', 'English', 'en']].map(([v, t, tag]) => h('label', { lang: tag }, h('input', { type: 'radio', name: 'set-lang', value: v, checked: lang() === v, onchange: () => { ui.sound('click'); ui.setLanguage(v); } }), h('span', null, t))));
  return dialog('settings', L('设置', 'Settings'), () => ui.close('settings'),
    row(L('语言', 'Language'), tongue),
    row(L('画质', 'Graphics'), seg('quality', L('画质', 'Graphics'), [['auto', L('自动', 'Auto')], ['high', L('高', 'High')], ['medium', L('中', 'Medium')], ['low', L('低', 'Low')]])),
    row(L('音乐', 'Music'), range('music', L('音乐音量', 'Music volume'), 0, 1, 0.05, pct, true)), row(L('音效', 'Sound effects'), range('sfx', L('音效音量', 'Sound effects volume'), 0, 1, 0.05, pct, true)),
    row(L('鼠标与手柄灵敏度', 'Look speed'), range('sens', L('鼠标与手柄灵敏度', 'Look speed, mouse and controller'), 0.3, 3, 0.1, x), L('', 'Mouse and controller')), row(L('触屏灵敏度', 'Touch look speed'), range('touchSens', L('触屏灵敏度', 'Touch look speed'), 0.3, 3, 0.1, x)),
    row(L('震屏', 'Screen shake'), range('shake', L('震屏强度', 'Screen shake strength'), 0, 1, 0.1, pct)),
    row(L('高位视角', 'High view'), toggle('highView', L('高位视角', 'High view')), L('镜头升高往下看，身后几米也看得见；对战中可随时切换', 'Raises the camera so you can see behind you. You can switch any time in a match')),
    row(L('松开开火键才发射', 'Fire on release'), toggle('holdFire', L('松开开火键才发射', 'Fire on release')), L('火箭筒和榴弹炮：按住时先瞄准，松开才打出去', 'Rocket and grenade launchers: hold to aim, let go to shoot')),
    row(L('辅助瞄准', 'Aim assist'), toggle('aimAssist', L('辅助瞄准', 'Aim assist')), L('触屏和手柄有效', 'Touch and controller only')), row(L('上下视角反转', 'Invert up and down'), toggle('invertY', L('上下视角反转', 'Invert up and down'))), row(L('左手开火键', 'Left-hand fire button'), toggle('leftFire', L('左手开火键', 'Left-hand fire button')), L('触屏有效', 'Touch only')),
    row(L('连杀合并选卡', 'Group perk picks'), toggle('comboPick', L('连杀合并选卡', 'Group perk picks')), L(`圣诞特供：击倒后读条 ${XMAS.combo} 秒，再击倒就重新计时，最后一起选`, `Xmas Special: each KO restarts a ${XMAS.combo} s timer, then you pick all your perks at once`)),
    row(L('自定义按键', 'Customize buttons'), btn('pine slim', L('调整', 'Edit'), 'move', () => ui.open('pads')), L('触屏有效', 'Touch only')), ver && h('p', { class: 'ver' }, L(`版本 ${ver}`, `Version ${ver}`)));
}

// ---------- 暂停 ----------
export function buildPause(ui) {
  let armed = false;
  const quit = btn('pine', L('退出对局', 'Leave match'), 'home', () => { if (armed) { ui.sound('close'); ui.hooks.quit(); } else { armed = true; put(quit.lastChild, L('再按一次退出', 'Press again to leave')); quit.classList.add('armed'); ui.sound('click'); } });
  const d = dialog('pause', L('歇一会儿', 'Taking a break'), null, btn('red big', L('继续', 'Resume'), 'play', () => { ui.sound('close'); ui.hooks.resume(); }), btn('pine', L('玩法', 'How to play'), 'book', () => ui.open('help')), btn('pine', L('设置', 'Settings'), 'gear', () => ui.open('settings')), btn('pine', L('自定义按键', 'Customize buttons'), 'move', () => ui.open('pads')), quit);
  return { el: d, reset() { armed = false; put(quit.lastChild, L('退出对局', 'Leave match')); quit.classList.remove('armed'); } };
}

// ---------- 结算 ----------
export function rankTable(match, cap, xh, board = true) {
  if (match.siege) return siegeTable(match, cap);
  if (match.x) return xRank(match, xh, board);
  const team = match.teams, all = match.ranking(), haul = !!match.grab;   // 抢礼物：看送达和拦下，不看助攻和命中
  const head = () => h('tr', null, (haul ? L(['名次', '玩家', '送达', '拦下', '击倒', '倒下', '伤害'], ['Rank', 'Player', 'Gifts', 'Stops', 'KOs', 'Downs', 'Damage']) : L(['名次', '玩家', '击倒', '助攻', '倒下', '伤害', '命中'], ['Rank', 'Player', 'KOs', 'Assists', 'Downs', 'Damage', 'Hit %'])).map((t, i) => h('th', { scope: 'col', class: i === 1 ? 'who' : i > 4 ? 'opt' : '' }, i === 0 ? h('span', { class: 'sr' }, t) : t)));
  const line = (p, i) => h('tr', { class: p.id === 0 ? 'me' : '' }, h('td', { class: 'rk' }, i + 1), h('td', { class: 'who' }, h('i', { class: 'sw', style: `--a:${SKINS[p.skin].jacket};--b:${SKINS[p.skin].scarf}` }), h('span', null, p.name)), haul ? [h('td', { class: 'big' }, p.stats.gifts), h('td', null, p.stats.strips), h('td', null, p.stats.ko), h('td', { class: 'opt' }, p.stats.down), h('td', { class: 'opt' }, Math.round(p.stats.dmg))] : [h('td', { class: 'big' }, p.stats.ko), h('td', null, p.stats.assist), h('td', null, p.stats.down), h('td', { class: 'opt' }, Math.round(p.stats.dmg)), h('td', { class: 'opt' }, p.stats.shots ? `${Math.min(100, Math.round((p.stats.hits / p.stats.shots) * 100))}%` : '—')]);
  if (!team) return [h('table', { class: 'rank' }, h('caption', { class: 'sr' }, cap), h('thead', null, head()), h('tbody', null, all.map(line)))];
  return [0, 1].map((t) => h('table', { class: `rank team t${t}` }, h('caption', null, ico(TEAM_ICON[t]), h('b', null, nameOf(TEAMS[t])), h('em', null, match.teamScore[t])), h('thead', null, head()), h('tbody', null, all.filter((p) => p.team === t).map(line))));
}
/** 称号：每人最多一个，优先让玩家自己拿到 */
export function honours(match) {
  const P = match.players, best = (f, min) => { let b = null, v = min; for (const p of P) { const q = f(p); if (q > v || (q === v && b && p.id === 0)) { v = q; b = p; } } return b && { p: b, v }; };
  const acc = (p) => (p.stats.shots >= 15 ? p.stats.hits / p.stats.shots : 0);
  const list = [
    ...(match.grab ? [
      ['gift', L('礼物快手', 'Top Porter'), best((p) => p.stats.gifts, 2), (v) => L(`送达 ${v} 件`, `${plural(v, 'gift')} delivered`)],
      ['shield', L('守门高手', 'Gatekeeper'), best((p) => p.stats.strips, 2), (v) => L(`打掉 ${v} 件礼包`, `Knocked ${plural(v, 'gift')} loose`)]] : []),
    ['aim', L('雪球神投手', 'Deadeye'), best(acc, 0.2), (v) => { const q = Math.round(Math.min(1, v) * 100); return L(`命中 ${q}%`, `${q}% hit rate`); }],
    ['shovel', L('铲雪冠军', 'Snowplow'), best((p) => p.stats.snow, 60), (v) => L(`收了 ${Math.round(v)} 份雪`, `Dug ${Math.round(v)} snow`)],
    ['rocket', L('小镇爆破手', 'Demolition Kid'), best((p) => p.stats.rocketKo, 1), (v) => L(`火箭筒击倒 ${v} 人`, plural(v, 'rocket KO'))],
    ['hand', L('徒手高手', 'Old School'), best((p) => p.stats.handKo, 1), (v) => L(`徒手击倒 ${v} 人`, `${plural(v, 'KO')} by hand`)],
    ['hat', L('专打帽子', 'Hat Trick'), best((p) => p.stats.heads, 3), (v) => L(`正中脑袋 ${v} 次`, plural(v, 'headshot'))],
    ['flame', L('停不下来', 'On a Roll'), best((p) => p.stats.best, 3), (v) => L(`连续击倒 ${v} 人`, `${plural(v, 'KO')} in a row`)],
    ['heart', L('热心队友', 'Best Buddy'), best((p) => p.stats.assist, 2), (v) => L(`助攻 ${v} 次`, plural(v, 'assist'))],
    ['snowman', L('雪人专业户', 'Pro Snowman'), best((p) => p.stats.down, 5), (v) => L(`变成雪人 ${v} 次`, `Snowed under ${plural(v, 'time')}`)],
  ].filter((x) => x[2]);
  const used = new Set(), out = [];
  for (const mine of [true, false]) for (const [i, t, b, f] of list) if (out.length < 4 && !used.has(b.p.id) && (b.p.id === 0) === mine) { used.add(b.p.id); out.push({ icon: i, title: t, name: b.p.name, me: b.p.id === 0, value: f(b.v) }); }
  return out.slice(0, 3);
}
export function buildResults(ui, { match, won, progress, record, best, gained = [] }) {
  const team = match.teams, r = match.ranking(), place = r.findIndex((p) => p.id === 0) + 1, me = match.players[0];
  const w = team && match.winner >= 0 ? TEAMS[match.winner] : null, [A, B] = match.teamScore || [];
  const title = team ? (!w ? L('握手言和', 'It’s a draw!') : L(won ? `${w.name}获胜` : `${w.name}赢了`, won ? `${w.en} win!` : `${w.en} win`)) : won ? L('你是雪仗冠军', 'Snowball champion!') : L(`你拿了第 ${place} 名`, `You finished ${ordinal(place)}`);
  const sub = team ? L(`${TEAMS[0].name} ${A} 比 ${B} ${TEAMS[1].name}`, `${TEAMS[0].en} ${A}, ${TEAMS[1].en} ${B}`) : won ? L(`击倒 ${me.stats.ko} 人，全镇第一`, `${plural(me.stats.ko, 'KO')}, best in town`) : L(`冠军是${r[0].name}，击倒 ${r[0].stats.ko} 人`, `${r[0].name} won with ${plural(r[0].stats.ko, 'KO')}`);
  const x = match.siege ? siegeResults(match, record, best) : match.x ? xResults(match, ui.hud.x) : null;   // 圣诞特供有自己的标题、称号与能力条
  const net = !!match.net, open = net && !!ui.hooks.online.room?.open, again = btn('red big', net && !open ? L('回到房间', 'Back to room') : L('再来一局', 'Play again'), net && !open ? 'home' : 'again', () => { ui.sound('start'); ui.hooks.rematch(); }), home = btn('pine', net ? L('离开', 'Leave') : L('返回大厅', 'Lobby'), net ? null : 'home', () => { ui.sound('close'); ui.hooks.quit(); });
  // 噩梦难度：困难获胜后显示进度；刚解锁时盖一枚大印章，并留一个直接开打的入口
  const nm = DIFFICULTY.nightmare, bits = [];
  if (open) { const t = h('span', { class: 'num' }); bits.push(h('p', { class: 'next-chip', role: 'status' }, L('下一局 ', 'Next match in '), t, L(' 秒后开始', ' s'))); countdown(t, () => ui.hooks.online.room?.at); }   // 公开匹配：不点也会接着打
  if (progress?.unlocked) {
    bits.push(h('button', { type: 'button', class: 'nm-chip open', onclick: () => { ui.settings.difficulty = 'nightmare'; ui.save(); ui.sound('start'); ui.hooks.start({ mode: match.mode, difficulty: 'nightmare', side: ui.settings.side ? 1 : 0 }); } }, ico('nightmare'), h('b', null, L(`${nm.name}难度已解锁`, `${nm.en} unlocked`)), h('span', null, L('去试试', 'Try it'))));
    const pop = h('div', { class: 'nm-pop', role: 'status' }, h('div', { class: 'nm-burst', 'aria-hidden': 'true' }, Array.from({ length: 16 }, (_, i) => h('i', { style: `--a:${i * 22.5}deg;--d:${i % 2 ? 1 : 0.72}` }))), h('div', { class: 'nm-stamp' }, ico('nightmare'), h('b', null, L(`${nm.name}难度已解锁！`, `${nm.en} unlocked!`)), h('small', null, L('他们几乎不会失手', 'They hardly ever miss'))));
    bits.push(pop); setTimeout(() => pop.remove(), 4200); ui.sound('start');
  } else if (progress) bits.push(h('p', { class: 'nm-chip' }, ico('lock'), h('b', null, L(`${nm.name}解锁进度 ${progress.wins}/${progress.need}`, `${nm.en} unlock: ${progress.wins}/${progress.need}`)), winDots(progress.wins, progress.need)));
  const coins = h('p', { class: 'res-coins', role: 'status', hidden: true });   // 金币到账后由 js/ui/home.js 的 paid 填上
  // 本局达成的成就
  const got = gained.map((a) => ITEMS.find((i) => i.id === a.item)).filter(Boolean), gain = got.length > 0 && h('div', { class: 'res-gain' },
    h('span', { class: 'gain-pics', 'aria-hidden': 'true' }, got.slice(0, 4).map((i) => h('span', { class: 'wico', html: wear(i.id) }))),
    h('p', null, h('b', null, L('解锁了 ', 'Unlocked ')), got.length > 2 ? L(`${got.length} 件服装`, `${got.length} new outfits`) : got.map(nameOf).join(L('、', ' and '))),
    h('button', { type: 'button', onclick: () => ui.toCloset(got[0].slot) }, L('去衣柜看看', 'Try it on')));
  const el = h('section', { class: `screen results ${won ? 'won' : 'lost'} ${team || x ? 'is-team' : ''} ${match.x ? 'is-xmas' : ''} ${progress ? 'has-nm' : ''}` },
    h('header', { class: 'res-title' }, h('div', { class: 'ribbon' }, ico(x ? x.icon : won ? 'crown' : 'snowman'), h('h2', null, x ? x.title : title)), h('p', null, x ? x.sub : sub), bits[0]),
    h('ul', { class: 'honours' }, (x ? x.honours : honours(match)).map((o, i) => h('li', { class: o.me ? 'me' : '', style: `--i:${i}` }, ico(o.icon), h('b', null, o.title), h('span', null, o.name), h('small', null, o.value)))),
    h('div', { class: 'sheet snowy res-sheet' }, h('div', { class: 'res-tables' }, rankTable(match, L('完整排名', 'Full standings'), ui.hud.x, false)), x && x.perks, gain, coins, h('div', { class: 'res-btns' }, again, home)), bits[1]);
  return { el, focus: again, coins };
}
export { WEAPON_ICON };
