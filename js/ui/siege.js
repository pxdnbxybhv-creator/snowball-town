// 无尽抵御的界面：塔血与波次、商店、道具、炮塔提示、小结。规则在 js/sim/siege.js，数值在 js/data/siege.js，说明见 docs/ENDLESS.md。
// 只读 match.siege；所有花钱的动作都交给 ui.hooks.order(o)，失败原因从 deny 事件回来，单机和联机走同一条路。
import { armOf } from '../config.js';
import { L, nameOf } from '../core/i18n.js';
import './icons-home.js';
import { h, ico, put, cls, sty, show, fmtTime, key } from './dom.js';
import { WEAPON_ICON } from './icons.js';
import { SIEGE, TOWER, towerAt, GUNS, GUN_IDS, GUN, FACS, FAC_IDS, ARMS, ARM, CORES, CORE_IDS, COAT, TRAPS, TRAP_IDS, ITEMS, ITEM_IDS, BAG_MAX, MOBS, SIDES, themeOf } from '../data/siege.js';

const ICON = { hail: 'flake', mortar: 'nade', beam: 'sun', stove: 'flame', maker: 'flake', bench: 'gear', flag: 'medal', bell: 'gift', scope: 'aim', frost: 'flake', syrup: 'cocoa', ember: 'flame', lights: 'star', snowman: 'snowman', spring: 'jump', wall: 'shield', cocoa: 'cocoa', flask: 'ball', chime: 'flake', works: 'rocket', kit: 'gear', sock: 'gift', spark: 'star' };
const say = (x) => L(x.desc, x.den), side = (i) => L(`${SIDES[i].name}侧`, SIDES[i].en), pct = (v) => `${Math.round(v * 100)}%`;
/** 不能买、不能放的原因 */
const WHY = {
  coins: () => L('金币不够', 'Not enough coins'), phase: () => L('等这一波打完再弄', 'Wait until this wave is over'), max: () => L('已经满了', 'Already maxed out'), tower: () => L('先升级防御塔', 'Upgrade the tower first'), full: () => L('已经放满或带满了', 'No room for more'),
  far: () => L('离塔太近或太远', 'Too close to the tower or too far away'), near: () => L('离别的陷阱太近', 'Too close to another trap'), spot: () => L('这里放不下', 'It won’t fit here'), slot: () => L('先扩建平台', 'Extend the platform first'), taken: () => L('这里已经有了', 'Already taken'), dup: () => L('已经建过了', 'Already built'), cool: () => L('刚用过道具，稍等一下', 'Give it a moment'), down: () => L('先等重新上场', 'You’re down right now'),
};
const why = (w) => (WHY[w] || (() => L('现在不行', 'Not right now')))();
/** 共建项目的名字，用在播报里 */
function keyName(k, s) { const [a, b, c] = k.split(':'); return a === 'lv' ? L('防御塔升级', 'Tower upgrade') : a === 'ext' ? L('扩建平台', 'Platform extension') : a === 'gun' ? side(b) + L('', ' ') + nameOf(GUNS[c]) : a === 'up' ? L(`${side(b)}${s.guns[b].kind ? nameOf(GUNS[s.guns[b].kind]) : '炮塔'}升级`, `${side(b)} turret upgrade`) : a === 'fac' ? nameOf(FACS[c]) : s.facs[b] ? L(`${nameOf(FACS[s.facs[b].kind])}升级`, `${nameOf(FACS[s.facs[b].kind])} upgrade`) : ''; }

export class SiegeHud {
  constructor(hud) { this.hud = hud; this.on = false; this.tab = 'tower'; this.isOpen = false; this.rows = []; this.sig = ''; }

  build() {
    const e = this.e = {}, H = this.hud, bar = (c) => h('div', { class: c }, h('i'));
    e.wave = h('b'); e.theme = h('span'); e.clock = h('b', { class: 'num' }); e.hp = bar('sg-hp'); e.hpN = h('span', { class: 'num' }); e.next = h('p', { class: 'sg-next' });
    e.coins = h('b', { class: 'num' }); e.shop = h('button', { type: 'button', class: 'sg-btn', 'data-act': 'shop', tabindex: -1 }, ico('coin'), e.coins, h('span', null, L('商店', 'Shop')), key('shop'));
    e.rdyT = h('span'); e.ready = h('button', { type: 'button', class: 'sg-btn', 'data-act': 'ready', tabindex: -1 }, ico('check'), e.rdyT, key('ready'));
    e.bag = ITEM_IDS.map((id, i) => { const n = h('b', { class: 'num' }), b = h('button', { type: 'button', class: 'sg-btn sg-item', 'data-act': `item:${id}`, 'aria-label': nameOf(ITEMS[id]), title: nameOf(ITEMS[id]), tabindex: -1 }, ico(ICON[id]), n, h('kbd', { class: 'key sg-key' }, '67890-'[i])); return { id, n, b }; });
    e.top = h('div', { class: 'sg sg-top' }, h('div', { class: 'sg-line' }, e.wave, e.theme, e.clock), h('div', { class: 'sg-tower', role: 'img', 'aria-label': L('防御塔的血量', 'Tower health') }, ico('shield'), e.hp, e.hpN), e.next, h('div', { class: 'sg-row' }, e.shop, e.ready, e.bag.map((x) => x.b)));
    H.E.score.after(e.top);
    e.tipT = h('span'); e.heat = bar('sg-heat'); e.tip = h('div', { class: 'sg sg-tip' }, e.tipT, e.heat); H.E.prompts.prepend(e.tip);
    e.msg = h('p', { class: 'sg-msg', role: 'status' }); e.list = h('div', { class: 'sg-list' }); e.purse = h('b', { class: 'num' });
    e.tabs = h('div', { class: 'sg-tabs', role: 'tablist' }, [['tower', L('防御塔', 'Tower')], ['guns', L('炮塔', 'Turrets')], ['arms', L('武器', 'Gear')], ['traps', L('陷阱', 'Traps')], ['items', L('道具', 'Items')]].map(([t, n]) => h('button', { type: 'button', role: 'tab', 'data-tab': t, onclick: () => { this.tab = t; this.sig = ''; H.ui.sound('click'); this._shop(true); } }, n)));
    e.panel = h('section', { class: 'sg sg-shop sheet', 'data-ui': '', role: 'dialog', 'aria-label': L('商店', 'Shop'), hidden: true }, h('header', null, h('h2', null, L('商店', 'Shop')), h('span', { class: 'sg-purse' }, ico('coin'), e.purse), h('button', { type: 'button', class: 'sg-x', 'aria-label': L('关闭', 'Close'), onclick: () => H.ui.hooks.shop(false) }, ico('close'))), e.tabs, e.msg, e.list);
    H.el.append(e.panel);
  }

  bind(match) {
    this.m = match; this.on = !!match.siege; cls(this.hud.el, 'siege', this.on); this.open(false); this.placing(null); this.tipSig = ''; if (!this.on) return; this.hud.step = -1; this.sig = ''; this.nextSig = '';
    this.hud.call(L('小镇遭到了入侵！击退捣蛋鬼们！', 'The town is under attack! Drive the tricksters back!'), 'shield', '', 4);
  }
  /** 换语言时界面会重建：商店开着就继续开着 */
  adopt(old) { this.tab = old.tab; if (old.isOpen) this.open(true); }

  // ---------- 商店 ----------
  open(on) { this.isOpen = on; show(this.e.panel, on); put(this.e.msg, ''); if (on) { this.sig = ''; this._shop(true); this.hud.ui.sound('open'); } }
  /** 手柄在商店里移动和确认 */
  nav(d) {
    if (d === 'left' || d === 'right') { const T = [...this.e.tabs.children], i = T.findIndex((b) => b.dataset.tab === this.tab); T[(i + (d === 'right' ? 1 : T.length - 1)) % T.length].click(); return; }
    const B = [...this.e.list.querySelectorAll('button:not([disabled])')], i = B.indexOf(document.activeElement); if (!B.length) return; if (d === 'ok') { (B[i] || B[0]).click(); return; } B[i < 0 ? 0 : (i + (d === 'down' ? 1 : B.length - 1)) % B.length].focus();
  }
  _order(o) { const w = this.hud.ui.hooks.order(o); if (!w) put(this.e.msg, ''); this._shop(); return w; }

  /** 一个带价格的按钮；q() 返回 { ok, cost, why }，have 为真时金币不够也能按（凑钱） */
  _buy(label, q, o, have) {
    const t = h('span'), c = h('b', { class: 'num' }), i = ico('coin'), b = h('button', { type: 'button', class: 'sg-buy', onclick: () => { if (typeof o === 'function') o(); else this._order(o); } }, t, i, c);
    this.rows.push(() => { const v = q(), poor = v.ok && !have && this.me.sg.coins < v.cost; put(t, v.ok ? label : why(v.why)); put(c, v.ok ? Math.ceil(v.cost) : ''); show(i, v.ok); show(c, v.ok); if (b.disabled !== (!v.ok || poor)) b.disabled = !v.ok || poor; cls(b, 'poor', poor); }); return b;
  }
  _row(icon, name, desc, ...btns) { const n = h('b'), d = h('small'); this.rows.push(() => { put(n, typeof name === 'function' ? name() : name); put(d, typeof desc === 'function' ? desc() : desc); }); return h('div', { class: 'sg-item-row' }, ico(icon, WEAPON_ICON.includes(icon) ? 'w' : ''), h('div', null, n, d), h('div', { class: 'sg-buys' }, btns)); }
  /** 大家一起凑钱的项目：单人一次付清，多人可以凑 50 或补齐 */
  _fund(k, label) {
    const s = this.m.siege, q = () => { const v = s.quote(k); return v.ok && s.phase !== 'build' ? { ok: false, why: 'phase' } : v.ok ? { ok: true, cost: v.cost - (s.fund[k]?.sum || 0) } : v; };
    return s.crew > 1 ? [this._buy(L('凑一份', 'Chip in'), () => { const v = q(); return v.ok ? { ok: true, cost: Math.min(SIEGE.step, v.cost) } : v; }, { k: 'fund', key: k }), this._buy(label, q, { k: 'fund', key: k, all: true }, true)] : [this._buy(label, q, { k: 'fund', key: k, all: true })];
  }
  _sell(what, i) { const s = this.m.siege, b = h('button', { type: 'button', class: 'sg-buy sell', onclick: () => this._order({ k: 'sell', what, i }) }, L('拆掉，退七成', 'Sell for 70%')); this.rows.push(() => { b.disabled = s.phase !== 'build'; }); return b; }

  _shop(now) {
    if (!this.isOpen || !this.on) return; const s = this.m.siege, e = this.e, T = s.tower, me = this.me, sig = `${this.tab}|${T.ext}|${s.crew > 1}|${s.guns.map((g) => g.kind)}|${s.facs.map((f) => f && f.kind)}|${Object.keys(s.fund).filter((k) => k.startsWith('fac:'))}`;
    put(e.purse, Math.floor(me.sg.coins)); if (sig !== this.sig || now) { this.sig = sig; this.rows = []; for (const b of e.tabs.children) { cls(b, 'on', b.dataset.tab === this.tab); b.setAttribute('aria-selected', b.dataset.tab === this.tab); } e.list.replaceChildren(...this[`_${this.tab}`](s, T, me)); } for (const f of this.rows) f();
  }
  _tower(s, T) {
    const need = () => T.hpMax - T.hp, fix = (all) => () => (s.phase !== 'build' ? { ok: false, why: 'phase' } : need() < 1 ? { ok: false, why: 'max' } : { ok: true, cost: Math.min(Math.ceil(need() / TOWER.fix), all ? 1e9 : SIEGE.step) });
    const free = () => { const i = [...Array(TOWER.slots[T.ext]).keys()].find((j) => !s.facs[j]); return i ?? -1; };
    const fac = (id) => {
      const at = s.facs.findIndex((f) => f && f.kind === id), F = FACS[id]; if (at >= 0) return this._row(ICON[id], () => L(`${F.name} ${s.facs[at]?.lv} 级`, `${F.en} Lv ${s.facs[at]?.lv}`), say(F), ...this._fund(`facup:${at}`, L('升级', 'Upgrade')), this._sell('fac', at));
      const part = Object.keys(s.fund).find((k) => k.startsWith('fac:') && k.endsWith(`:${id}`)), i = part ? +part.split(':')[1] : free(); return this._row(ICON[id], nameOf(F), say(F), ...(i < 0 ? [this._buy('', () => ({ ok: false, why: 'slot' }), {})] : this._fund(`fac:${i}:${id}`, L('建造', 'Build'))));
    };
    return [
      this._row('heart', L('修补防御塔', 'Repair the tower'), () => L(`现在 ${Math.ceil(T.hp)}，最多 ${T.hpMax}`, `${Math.ceil(T.hp)} of ${T.hpMax} health`), this._buy(L('修一些', 'Patch up'), fix(false), { k: 'fix' }), this._buy(L('尽量修满', 'Repair all'), fix(true), { k: 'fix', all: true }, true)),
      this._row('upgrade', () => L(`防御塔 ${T.lv} 级`, `Tower level ${T.lv}`), () => (T.lv < TOWER.hp.length ? L(`下一级：塔更结实，回雪每秒 ${TOWER.snow[T.lv]}，陷阱最多 ${s.trapMax() + TOWER.traps[T.lv] - TOWER.traps[T.lv - 1]} 个，炮塔和武器能升得更高`, `Next: tougher walls, ${TOWER.snow[T.lv]} snow a second, up to ${s.trapMax() + TOWER.traps[T.lv] - TOWER.traps[T.lv - 1]} traps, higher turret and weapon levels`) : L('再升一级：塔更结实，所有炮塔和武器的伤害再多一成，没有上限', 'Next: tougher walls and a tenth more damage for every turret and weapon. No limit')), ...this._fund('lv', L('升级', 'Upgrade'))),
      this._row('home', () => L(`平台扩建 ${T.ext} 次`, `Platform extended ${T.ext}×`), () => L(`现在能放 ${TOWER.slots[T.ext]} 件设施，扩建后站得更开，塔血也更多`, `Room for ${TOWER.slots[T.ext]} facilities. Extending adds space and health`), ...this._fund('ext', L('扩建', 'Extend'))),
      ...FAC_IDS.map(fac)];
  }
  _guns(s) {
    return [h('p', { class: 'sg-note' }, L('四边各能装一座炮塔，每座管住身前 120 度，跟着塔身一起转。没人操作时会自动开火，威力约为新手的八成。', 'One turret fits on each side. Each covers 120 degrees in front of it and turns with the tower. Left alone they fire by themselves, at about 80% of what a beginner manages.')), ...s.guns.map((g, i) => {
      if (!g.kind) return h('div', { class: 'sg-side' }, h('h3', null, L(`${side(i)}，还空着`, `${side(i)}, empty`)), GUN_IDS.map((id) => this._row(ICON[id], nameOf(GUNS[id]), say(GUNS[id]), ...this._fund(`gun:${i}:${id}`, L('建造', 'Build')))));
      return h('div', { class: 'sg-side' }, h('h3', null, side(i)), this._row(ICON[g.kind], () => L(`${nameOf(GUNS[g.kind] || GUNS.hail)} ${g.lv} 级`, `${nameOf(GUNS[g.kind] || GUNS.hail)} Lv ${g.lv}`), () => (g.lv < GUN.lv.length ? L(`升级后伤害是一级的 ${GUN.lv[g.lv]} 倍`, `Next level hits ${GUN.lv[g.lv]}× as hard as level 1`) : L('已经是最高级了', 'Fully upgraded')), ...this._fund(`up:${i}`, L('升级', 'Upgrade')), this._sell('gun', i)));
    })];
  }
  _arms(s, T, me) {
    const S = me.sg, own = (ok) => (ok ? { ok: false, why: 'dup' } : null);
    return [
      this._row('upgrade', () => L(`武器 ${S.lv} 级`, `Weapon level ${S.lv}`), () => (S.lv < ARM.lv.length ? L(`下一级：所有武器伤害 ${ARM.lv[S.lv]} 倍，弹匣也更大`, `Next: all weapons hit ${ARM.lv[S.lv]}× as hard, with bigger magazines`) : L('已经是最高级了', 'Fully upgraded')), this._buy(L('升级', 'Upgrade'), () => (S.lv >= ARM.lv.length ? { ok: false, why: 'max' } : S.lv >= towerAt(TOWER.arms, s.tower.lv) ? { ok: false, why: 'tower' } : { ok: true, cost: ARM.up[S.lv] }), { k: 'armlv' })),
      ...Object.keys(ARMS).map(Number).filter((i) => ARMS[i].cost > 0).map((i) => this._row(WEAPON_ICON[i] || 'nade', nameOf(armOf(i)), L('买下就一直是你的，倒下也不会丢', 'Yours to keep, even when you’re knocked down'), this._buy(L('购买', 'Buy'), () => own(s.has(me, i)) || { ok: true, cost: ARMS[i].cost }, { k: 'arm', slot: i }))),
      ...CORE_IDS.map((id) => this._row(ICON[id], nameOf(CORES[id]), say(CORES[id]), this._buy(L('装上', 'Fit'), () => own(S.core === id) || { ok: true, cost: CORES[id].cost }, { k: 'core', id }))),
      this._row('shield', () => L(`厚外套 ${S.coat} 件`, `Thick coat ×${S.coat}`), L(`体温上限每件加 ${COAT.hp}`, `+${COAT.hp} warmth each`), this._buy(L('购买', 'Buy'), () => (S.coat >= COAT.cost.length ? { ok: false, why: 'max' } : { ok: true, cost: COAT.cost[S.coat] }), { k: 'coat' }))];
  }
  _traps(s) {
    const n = h('p', { class: 'sg-note' }); this.rows.push(() => put(n, L(`已经放了 ${s.traps.length} 个，最多 ${s.trapMax()} 个。不同陷阱叠在一起会有额外效果，比如先冻住再砸碎。`, `${s.traps.length} of ${s.trapMax()} placed. Traps combine: freeze them first, then shatter.`)));
    return [n, ...TRAP_IDS.map((id) => this._row(ICON[id], nameOf(TRAPS[id]), say(TRAPS[id]), this._buy(L('去摆放', 'Place'), () => (s.traps.length >= s.trapMax() ? { ok: false, why: 'full' } : { ok: true, cost: TRAPS[id].cost }), () => this.hud.ui.hooks.place(id))))];
  }
  _items(s, T, me) { return ITEM_IDS.map((id) => this._row(ICON[id], () => L(`${ITEMS[id].name}，带着 ${me.sg.bag[id] || 0} 个`, `${ITEMS[id].en}, carrying ${me.sg.bag[id] || 0}`), say(ITEMS[id]), this._buy(L('购买', 'Buy'), () => ((me.sg.bag[id] || 0) >= BAG_MAX ? { ok: false, why: 'full' } : { ok: true, cost: ITEMS[id].cost }), { k: 'item', id }))); }

  /** 正在摆陷阱：w 是放不下的原因，空字符串表示可以放 */
  placing(id, w = '') { this.put = id ? { id, w } : null; }
  get me() { return this.m.players[0]; }

  // ---------- 每帧与每 0.1 秒 ----------
  frame(t, me) {
    const s = this.m.siege, S = me.sg, T = s.tower, e = this.e; sty(e.hp.firstChild, 'transform', `scaleX(${Math.max(0, T.hp / T.hpMax).toFixed(3)})`); cls(e.hp, 'low', T.hp < T.hpMax * 0.3); cls(e.hp, 'jolt', t - (this.hitT ?? -9) < 0.15);
    const g = S.gun >= 0 ? s.guns[S.gun] : null; show(e.heat, !!g); if (g) { sty(e.heat.firstChild, 'transform', `scaleX(${Math.min(1, g.heat).toFixed(3)})`); cls(e.heat, 'over', this.m.time < g.over); }
  }
  slow(me, match) {
    const s = match.siege, S = me.sg, T = s.tower, e = this.e, build = s.phase === 'build', n = Math.max(1, build ? s.wave + 1 : s.wave), P = s.next, th = build ? P && themeOf(P.theme) : this.theme && themeOf(this.theme);
    put(e.wave, L(`第 ${n} 波`, `Wave ${n}`)); put(e.theme, th ? nameOf(th) : ''); put(e.clock, build ? (P ? fmtTime(s.until - match.time) : '') : L(`剩 ${s.left()} 个`, `${s.left()} left`)); cls(e.clock, 'soon', build && s.until - match.time < 6);
    put(e.hpN, `${Math.ceil(T.hp)}/${T.hpMax}`); put(e.coins, Math.floor(S.coins)); show(e.next, build && !!P);
    if (build && P) { const sig = `${n}|${P.dirs}`; if (sig !== this.nextSig) { this.nextSig = sig; put(e.next, L(`从${P.dirs.map((d) => SIDES[d].name).join('、')}面来，约 ${P.total} 个`, `${P.total} coming from the ${P.dirs.map((d) => SIDES[d].en).join(', ')}`)); } }
    const H = s.humans(), on = s.ready.has(0); show(e.ready, build); cls(e.ready, 'on', on); put(e.rdyT, on ? L(`等其他人 ${s.ready.size}/${H}`, `Waiting ${s.ready.size}/${H}`) : H > 1 ? L(`准备好了 ${s.ready.size}/${H}`, `Ready ${s.ready.size}/${H}`) : L('直接开始', 'Start now'));
    for (const b of e.bag) { const k = S.bag[b.id] || 0; show(b.b, k > 0); put(b.n, k); cls(b.b, 'wait', match.time < S.itemAt); }
    const spot = S.gun < 0 && !S.helm && me.alive ? s.spot(me) : null, tip = this.put ? `put:${this.put.id}:${this.put.w}` : S.gun >= 0 ? `gun:${match.time < s.guns[S.gun].over}${s.helm < 0 ? '' : ':led'}` : S.helm ? 'helm' : spot ? `spot:${spot.helm ? 'h' : spot.gun}` : '';
    if (tip !== this.tipSig) { this.tipSig = tip; show(e.tip, !!tip); const K = this.put; e.tipT.replaceChildren(...(K ? [K.w ? why(K.w) : nameOf(TRAPS[K.id]), h('i'), key('fire'), L('放下', 'Place'), h('i'), key('aim'), L('收起', 'Cancel')] : S.gun >= 0 ? [tip.startsWith('gun:true') ? L('炮管过热，正在冷却', 'Overheated, cooling down') : nameOf(GUNS[s.guns[S.gun].kind] || GUNS.hail), h('i'), key('fire'), L('开炮', 'Fire'), ...(s.helm < 0 ? [h('i'), key('turn'), L('慢慢转动塔身', 'Turn the tower slowly')] : []), h('i'), key('collect'), L('离开', 'Leave')] : S.helm ? [key('turn'), L('转动塔身', 'Turn the tower'), h('i'), key('upgrade'), L('对准你看的方向', 'Line up with your view'), h('i'), key('fire'), L('集火目标', 'Mark target'), h('i'), key('collect'), L('离开', 'Leave')] : spot ? [key('collect'), spot.helm ? L('指挥，转动整座塔', 'Take the wheel and turn the tower') : L(`操作${nameOf(GUNS[s.guns[spot.gun].kind])}`, `Man the ${nameOf(GUNS[s.guns[spot.gun].kind])}`)] : [])); }
    cls(this.hud.el, 'helm', S.helm); cls(this.hud.E.tCol, 'lit', !!spot || S.gun >= 0 || S.helm); this._shop();
  }

  // ---------- 事件 ----------
  /** 返回 true 表示普通模式不用再处理 */
  event(ev, match) {
    const H = this.hud, s = match.siege, t = H.t, P = match.players, mine = ev.p === 0, who = (id) => H._name(P[id]);
    switch (ev.type) {
      case 'mobHit': if (ev.by === 0) { H.plates.damage({ victim: 1000 + ev.id, dmg: ev.dmg, head: ev.head, ko: false, x: ev.x, y: ev.y, z: ev.z }, t); H.reticle.hit(ev.head ? 1 : 0, t); } return true;
      case 'mobDown': if (ev.by === 0) H.reticle.hit(2, t); if (ev.by >= 0 && KINDS_BIG(ev.kind)) H.feed([who(ev.by), ico('ball'), h('span', null, nameOf(MOBS[ev.kind]))], ev.by === 0); return true;
      case 'foeHit': if (ev.victim === 0) { const x = ev.x - H.me.x, z = ev.z - H.me.z, l = Math.hypot(x, z) || 1; H.reticle.hurt(-x / l, -z / l, Math.min(1, ev.dmg / 60), t); H.jolt = t; } return true;
      case 'downed': H.feed([who(ev.p), h('span', null, L('倒下了', 'went down'))], mine); if (mine) { H.deadOn = [null, 0, true]; H.E.deadT.replaceChildren(ev.kind >= 0 ? L(`你被${MOBS[ev.kind].name}打倒了`, `A ${MOBS[ev.kind].en} knocked you down`) : L('你倒下了', 'You went down')); put(H.E.deadS, L('一会儿回到塔上，金币和武器都还在', 'You’ll be back on the tower with your coins and weapons')); show(H.E.dead, true); } return true;
      case 'towerHit': this.hitT = t; if (ev.hp < s.tower.hpMax * 0.3 && t - (this.lowT ?? -99) > 20) { this.lowT = t; H.call(L('防御塔快撑不住了！', 'The tower is about to fall!'), 'shield', 'red', 2); } return true;
      case 'slide': H.call(L('塔檐的积雪滑落，冲开了周围的捣蛋鬼', 'Roof snow swept the tricksters away'), 'flake', '', 2.2); return true;
      case 'fling': if (t - (this.flingT ?? -99) > 40) { this.flingT = t; H.tell(L('塔角把他们甩出去了！', 'The turning tower flung them off!'), 1.6, 'good'); } return true;
      case 'wave': { this.theme = ev.theme; const T = themeOf(ev.theme); H.call(L(`第 ${ev.n} 波，${T ? T.name : '捣蛋鬼来了'}`, `Wave ${ev.n}: ${T ? T.en : 'here they come'}`), 'snowman', '', 2.4); return true; }
      case 'cleared': H.call(L(`守住了第 ${ev.n} 波，每人得 ${ev.bonus} 金币`, `Wave ${ev.n} held! ${ev.bonus} coins each`), 'coin', 'gold', 2.8); return true;
      case 'fall': H.call(L('防御塔倒下了', 'The tower has fallen'), 'snowman', 'red', 3); return true;
      case 'built': H.call(L(`${keyName(ev.key, s)}完成`, `${keyName(ev.key, s)} done`), 'upgrade', '', 1.6); return true;
      case 'fund': if (s.crew > 1) H.feed([who(ev.p), h('span', null, L(`为${keyName(ev.key, s)}出了 ${ev.n} 金币`, `put ${ev.n} coins into ${keyName(ev.key, s)}`))], mine); return true;
      case 'fix': if (s.crew > 1) H.feed([who(ev.p), h('span', null, L(`花 ${ev.n} 金币修了塔`, `spent ${ev.n} coins on repairs`))], mine); return true;
      case 'ready': if (!mine && ev.on) H.feed([who(ev.p), h('span', null, L('准备好了', 'is ready'))]); return true;
      case 'deny': if (mine) { if (this.isOpen) put(this.e.msg, why(ev.why)); H.tell(why(ev.why), 1.4); } return true;
      case 'mix': if (t - (this.mixT ?? -9) > 6) { this.mixT = t; H.tell(ev.kind === 'shatter' ? L('冰冻碎裂！', 'Shatter!') : ev.kind === 'blaze' ? L('糖浆烧起来了！', 'Syrup blaze!') : L('连锁爆发！', 'Chain burst!'), 1.4, 'good'); } return true;
      case 'hit': case 'ko': return true;
    } return false;
  }
}
const KINDS_BIG = (k) => !!MOBS[k]?.boss;

// ---------- 比分板与小结 ----------
export function siegeTable(match, cap) {
  const P = match.players.filter((p) => !p.gone).sort((a, b) => b.sg.ko - a.sg.ko || a.id - b.id);
  return [h('table', { class: 'rank' }, h('caption', { class: 'sr' }, cap), h('thead', null, h('tr', null, L(['名次', '玩家', '击退', '赚到金币', '倒下', '伤害'], ['Rank', 'Player', 'KOs', 'Coins', 'Downs', 'Damage']).map((t, i) => h('th', { scope: 'col', class: i === 1 ? 'who' : i > 4 ? 'opt' : '' }, i ? t : h('span', { class: 'sr' }, t))))),
    h('tbody', null, P.map((p, i) => h('tr', { class: p.id === 0 ? 'me' : '' }, h('td', { class: 'rk' }, i + 1), h('td', { class: 'who' }, h('span', null, p.name)), h('td', { class: 'big' }, p.sg.ko), h('td', null, Math.round(p.sg.earned)), h('td', null, p.stats.down), h('td', { class: 'opt' }, Math.round(p.stats.dmg))))))];
}
export function siegeResults(match, record, best) {
  const s = match.siege, me = match.players[0], n = s.kept, T = s.tower, top = Math.max(n, ...Object.values(best || {}));
  return { icon: 'shield', title: L(`守住了 ${n} 波`, `You held ${n} ${n === 1 ? 'wave' : 'waves'}`), sub: L(`第 ${s.wave} 波捣蛋鬼攻破了防御塔。你击退了 ${me.sg.ko} 个，赚到 ${Math.round(me.sg.earned)} 金币。`, `Wave ${s.wave} broke through. You drove off ${me.sg.ko} tricksters and earned ${Math.round(me.sg.earned)} coins.`),
    honours: [{ icon: 'snowman', title: L('一共击退', 'Driven off'), name: L(`${s.sum.kos} 个捣蛋鬼`, `${s.sum.kos} tricksters`), value: '' }, { icon: 'upgrade', title: L('防御塔', 'Tower'), name: L(`${T.lv} 级`, `Level ${T.lv}`), value: L(`扩建 ${T.ext} 次`, `Extended ${T.ext}×`) }, { icon: 'crown', title: record ? L('新纪录', 'New record') : L('最高纪录', 'Best'), name: L(`${top} 波`, `${top} waves`), value: '', me: record }] };
}
/** 怎么玩里的一节 */
export function siegeHelp(T) {
  const li = (i, ...t) => h('li', null, ico(i), h('span', null, t));
  return h('section', { class: 'xhelp ghelp' }, h('h3', null, ico('shield'), nameOf(T)), h('ul', { class: 'facts' },
    li('home', L('守住小镇中央的防御塔，塔倒下这一局就结束。每打退一波，都有一段时间修塔、建造和买东西。', 'Hold the tower in the middle of town. If it falls, the run ends. After every wave there’s time to repair, build and shop.')),
    li('coin', L('打倒捣蛋鬼得金币，各人的钱归各人。按 ', 'Tricksters drop coins, and everyone keeps their own. Press '), key('shop'), L(' 开商店；塔、平台和炮塔可以一起凑钱。', ' for the shop. The tower, platform and turrets can be paid for together.')),
    li('aim', L('走到炮塔旁按 ', 'Walk up to a turret and press '), key('collect'), L(' 亲自操作。没人操作时它会自动开火，但威力约为新手的八成。', ' to man it. Left alone it fires by itself, at about 80% of what a beginner manages.')),
    li('rotate', L('站到塔中央按 ', 'Stand in the middle of the tower and press '), key('collect'), L(' 指挥：左右移动就能转动整座塔，炮塔和塔上的人都跟着转。每座炮塔只管身前 120 度，捣蛋鬼集中的那一边，要靠指挥把炮塔转过去。转动的塔角还能把挤在塔脚的捣蛋鬼甩出去。', ' to take the wheel. Move left or right to turn the whole tower, turrets, friends and all. Each turret covers only 120 degrees, so bring them round to where the crowd is. The turning corners also fling away anyone crowding the foot of the tower.')),
    li('snowman', L('后面会有会飞的捣蛋鬼和巨人。陷阱和道具搭着用效果更好。', 'Fliers and giants turn up later. Traps and items work best in combination.'))));
}
