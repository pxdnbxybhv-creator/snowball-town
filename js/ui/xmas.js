// 圣诞特供的界面：战斗 HUD 的模式部分、选卡、排行与称号、玩法说明。规则与字段见 docs/XMAS.md。
import { WEAPONS, SNOW, XMAS, XTEAMS, COUNTDOWN, armOf } from '../config.js';
import { BRANCHES, PERK, ULT_AT, branchOf } from '../data/perks.js';
import { ULT, ULTS } from '../data/ults.js';
import { SKINS } from '../data/skins.js';
import { saveSettings } from '../core/settings.js';
import { L, nameOf } from '../core/i18n.js';
import { h, ico, key, put, cls, sty, show, seticon, fmtTime, inputMode, plural } from './dom.js';
import { PICK } from '../net/xmas.js';
import { WEAPON_ICON, icon } from './icons.js';
import { chip, perkIcon, colorOf, ultIcon, ultChip } from './icons-xmas.js';

export const XICON = ['human', 'pumpkin'];
export const XNAME = () => L('圣诞特供', 'Xmas Special');
const HEART = '<svg viewBox="0 0 40 36" aria-hidden="true"><path d="M20 33C8 24 3 18 3 11 3 2 15 0 20 9c5-9 17-7 17 2 0 7-5 13-17 22z" fill="var(--hf)" stroke="#fff4dc" stroke-width="3"/><path class="shine" d="M9 13c0-4 2-6 5-6" fill="none" stroke="#ffc9bd" stroke-width="3" stroke-linecap="round"/><path class="crack" d="m21 9-5 6 7 4-5 8" fill="none" stroke="#fff4dc" stroke-width="2.500"/></svg>';

/** 剩余血量比例：普通人类按心数，捣蛋鬼与最后一人按血条 */
export function lifeOf(match, p) {
  const X = p.xs, last = match.x.final && match.x.final.p === p.id;
  return Math.max(0, Math.min(1, p.team === 1 || last ? p.hp / X.hpMax : X.hearts / X.maxHearts));
}

/** 挂在 Hud 上：mode 为 xmas 时接管比分牌、体力、提示与引导，其他模式完全不介入 */
export class XHud {
  constructor(hud) { this.h = hud; this.on = false; this.reset(); }
  reset() { this.role = ''; this.picked = []; this.infects = new Map(); this.koAt = new Map(); this.goAt = COUNTDOWN; this.endAt = 0; this.step = -1; this.stepSig = ''; this.chipSig = ''; this.heartsN = -1; this.ultUsed = 0; this.ultSig = ''; this.offering = false; this.offSig = ''; }

  /** 建节点；非本模式时都藏着 */
  build() {
    const E = this.h.E;
    E.xfNum = h('b', { class: 'num' }); E.xfName = h('b'); E.xfHp = h('b', { class: 'num' }); E.xfBar = h('i');
    E.xfinal = h('div', { class: 'xfinal', 'data-act': 'scores', 'aria-label': L('最后一战', 'Last stand') }, h('div', { class: 'xf-n' }, E.xfNum), h('div', { class: 'xf-b' }, h('b', { class: 'xf-t' }, L('最后一战', 'Last Stand')), h('div', { class: 'xf-who' }, ico('human'), E.xfName, E.xfHp), h('div', { class: 'xf-hp' }, E.xfBar)));
    // 连杀读条：走完再一起选卡
    E.cbN = h('b', { class: 'num' }); E.cbBar = h('i'); E.combo = h('div', { class: 'combo', 'aria-hidden': 'true' }, h('span', null, ico('gift'), L('能力卡', 'Perks'), E.cbN), h('div', { class: 'cb-bar' }, E.cbBar)); E.prompts.prepend(E.combo);
    E.hearts = h('div', { class: 'hearts', role: 'img' }); E.perks = h('div', { class: 'perks' });
    // 键鼠与手柄：右下角的招式牌
    E.xCool = h('b', { class: 'num' }); E.xCoolBar = h('i'); const tile = (cl, act, i, t, ...more) => h('div', { class: `xtile ${cl}` }, key(act), ico(i, WEAPON_ICON.includes(i) ? 'w' : ''), h('span', null, t), more);
    E.xPounce = tile('pounce', 'aim', 'pounce', L('飞扑', 'Pounce'), h('div', { class: 'xcool' }, E.xCoolBar), E.xCool);
    // 大招：触屏借用收雪键的位置（自定义按键也跟着走），键鼠与手柄是一块招式牌
    E.xuNum = h('b', { class: 'num' }); E.xuBar = h('i'); E.xuIco = h('span', { class: 'ico' }); E.xuName = h('span'); E.xuLv = h('em', { class: 'num xlv' });
    E.xUlt = h('div', { class: 'xtile xult' }, key('collect'), E.xuIco, E.xuName, h('div', { class: 'xcool' }, E.xuBar), E.xuNum, E.xuLv);
    E.tuNum = h('b', { class: 'num tcool' }); E.tuLv = h('em', { class: 'num xlv' }); E.tCol.append(E.tuNum, E.tuLv);
    E.xarms = h('div', { class: 'xarms' }, h('div', { class: 'xset g' }, E.xUlt, tile('', 'fire', 'scythe', L('挥镰刀', 'Slash')), E.xPounce), h('div', { class: 'xset l' }, tile('star', 'fire', 'star5', L('圣诞星炮，不耗雪', 'Star Cannon, free ammo'))));
    E.tCool = h('b', { class: 'num tcool' }); E.tAim.append(E.tCool);
    E.score.after(E.xfinal); E.hp.after(E.hearts); E.map.append(E.perks); this.h.el.append(E.xarms);
    // 联机：不暂停，边打边选
    E.ofT = h('b'); E.ofN = h('b', { class: 'num pick-n' }); E.ofBar = h('i'); E.ofList = h('div', { class: 'of-list' }); E.offer = h('div', { class: 'offer', role: 'group' }, h('div', { class: 'of-top' }, E.ofT, E.ofN, h('span', { class: 'of-bar', 'aria-hidden': 'true' }, E.ofBar)), E.ofList); E.xfinal.after(E.offer);
    for (const k of ['offer', 'xfinal', 'hearts', 'perks', 'xarms', 'tCool', 'combo', 'tuNum', 'tuLv', 'xUlt']) show(E[k], false);
  }

  bind(match) {
    const E = this.h.E, on = this.on = match.mode === 'xmas'; this.reset(); this.h.el.classList.remove('is-human', 'is-ghoul', 'is-last', 'solo'); cls(this.h.el, 'xmas', on);
    for (const k of ['hearts', 'perks', 'xarms', 'xfinal']) show(E[k], on && k !== 'xfinal'); show(E.score, true); show(E.hp, true); show(E.tCool, false); show(E.combo, false); show(E.offer, false); this._ultOff();
    for (const b of [E.tFire, E.tFire2]) seticon(b.firstChild, 'ball'); seticon(E.tAim.firstChild, 'aim'); cls(E.tAim, 'cooling', false); E.mine.s.parentElement.classList.remove('me'); E.theirs.s.parentElement.classList.remove('me');
    if (!on) return;
    this.total = match.players.length; seticon(E.mine.i, XICON[0]); seticon(E.theirs.i, XICON[1]); put(E.mine.s, nameOf(XTEAMS[0])); put(E.theirs.s, nameOf(XTEAMS[1])); E.perks.replaceChildren();
    this._role(this.h.me, match);
  }
  /** 收雪键变回收雪 */
  _ultOff() { const E = this.h.E; seticon(E.tCol.firstChild, 'collect'); for (const c of ['has-ult', 'cooling', 'active']) E.tCol.classList.remove(c); this.h.el.classList.remove('has-ult'); for (const k of ['tuNum', 'tuLv', 'xUlt']) show(E[k], false); this.ultSig = ''; }
  /** 每帧：大招键的图标、等级与冷却 */
  _ult(me, match) {
    const E = this.h.E, X = me.xs; if (!X.ult) return; const v = match.x.ultOf(me), sig = `${X.ult}${X.ultLv}`, t = match.time;
    if (sig !== this.ultSig) {
      this.ultSig = sig; const U = ULT[X.ult]; seticon(E.tCol.firstChild, 'u_' + X.ult); E.xuIco.innerHTML = ultIcon(X.ult); put(E.xuName, nameOf(U)); E.tCol.setAttribute('aria-label', nameOf(U)); this.h.el.classList.add('has-ult'); E.tCol.classList.add('has-ult'); E.tCol.style.setProperty('--uc', U.color); E.xUlt.style.setProperty('--uc', U.color);
      put(E.tuLv, X.ultLv); put(E.xuLv, X.ultLv); show(E.tuLv, true); show(E.xUlt, true);
    }
    const c = Math.max(0, X.ultAt - t), busy = c > 0.05, txt = busy ? String(Math.ceil(c)) : '', k = 1 - Math.min(1, c / v.cool), on = X.hasteUntil > t || X.ghostUntil > t;
    put(E.tuNum, txt); show(E.tuNum, busy); put(E.xuNum, txt); for (const e of [E.tCol, E.xUlt]) { cls(e, 'cooling', busy); cls(e, 'active', on); } sty(E.tCol, '--cool', `${(k * 360).toFixed(0)}deg`); sty(E.xuBar, 'transform', `scaleX(${k.toFixed(2)})`);
  }
  adopt(old) { for (const k of ['ultUsed', 'picked', 'infects', 'koAt', 'goAt', 'endAt', 'step', 'tally', 'done']) if (old[k] !== undefined) this[k] = old[k]; }

  // ---------- 联机：边打边选 ----------
  _offer(match) {
    const E = this.h.E, x = match.x, M = x.mine, ult = x.ultOfferFor(0), list = match.state === 'over' ? null : ult || x.offerFor(0), sig = list ? `${ult ? 'u' : 'p'}${list}|${inputMode()}` : ''; this.offering = !!list;
    if (sig !== this.offSig) {
      const fresh = list && this.offSig.split('|')[0] !== sig.split('|')[0]; this.offSig = sig; show(E.offer, !!list); if (!list) return; const X = match.players[0].xs, keys = inputMode() === 'pad' ? ['←', '↑', '→'] : ['Z', 'X', 'C'];
      if (fresh) { this.offAt = performance.now(); this.h.ui.sound('perkopen'); } put(E.ofT, ult ? L('选一个大招', 'Pick your ultimate') : L('选一张能力卡', 'Pick a perk')); E.offer.setAttribute('aria-label', E.ofT.textContent); cls(E.offer, 'ult', !!ult);
      E.ofList.replaceChildren(...list.map((id, i) => {
        const c = ult ? ULT[id] : PERK[id], lv = X.perks[id] || 0, text = ult ? c.short : [c.desc, c.den];
        return h('button', { type: 'button', class: `oc ${ult || c.ult ? 'ult' : ''}`, tabindex: -1, style: `--bc:${ult ? c.color : colorOf(id)};--i:${i}`, onpointerdown: (e) => { e.preventDefault(); this.take(i); }, onclick: (e) => { if (e.detail === 0) this.take(i); } },   // 一只手按着摇杆时 iOS 不会给第二根手指发 click，所以按下就算
          h('span', { class: 'oc-i', html: ult ? ultIcon(id) : perkIcon(id) }), h('span', { class: 'oc-t' }, h('b', null, nameOf(c), !ult && !c.ult && lv > 0 && h('em', { class: 'num' }, lv + 1)), h('small', null, L(...text))), h('kbd', null, keys[i]));
      }));
    }
    if (!list) return; const left = Math.max(0, M.until - match.time), n = ult ? 1 : match.players[0].xs.pending; put(E.ofN, n > 1 ? `×${n}` : ''); show(E.ofN, n > 1); sty(E.ofBar, 'transform', `scaleX(${Math.min(1, left / PICK).toFixed(3)})`); cls(E.offer, 'late', left < 4);
  }
  /** 选第 i 张；刚出现的 0.25 秒内不算，免得正好按在那里 */
  take(i) { const m = this.h.match; if (!this.offering || !m?.net || performance.now() - this.offAt < 250) return; if (m.x.ultOfferFor(0) ? m.x.chooseUlt(0, i) : m.x.choose(0, i)) { this.h.ui.sound('click'); this._offer(m); } }

  // ---------- 阵营切换 ----------
  _role(me, match) {
    const f = match.x.final, role = me.team === 1 ? 'ghoul' : f && f.p === me.id ? 'last' : 'human'; if (role === this.role) return;
    const E = this.h.E, el = this.h.el, was = this.role; this.role = role;
    for (const r of ['human', 'ghoul', 'last']) el.classList.toggle(`is-${r}`, r === role); el.classList.toggle('solo', role !== 'human');
    E.mine.s.parentElement.classList.toggle('me', me.team === 0); E.theirs.s.parentElement.classList.toggle('me', me.team === 1);
    show(E.hearts, role === 'human'); show(E.hp, role !== 'human'); cls(E.hp, 'ghoul', role === 'ghoul'); show(E.hpState, false);
    const fire = role === 'ghoul' ? 'scythe' : role === 'last' ? 'star5' : 'ball'; for (const b of [E.tFire, E.tFire2]) { seticon(b.firstChild, fire); b.firstChild.classList.toggle('w', role !== 'human'); }
    seticon(E.tAim.firstChild, role === 'ghoul' ? 'pounce' : 'aim'); cls(E.tAim, 'lit', false); cls(E.tAim, 'on', false); cls(E.tAim, 'cooling', false); show(E.tCool, false);
    show(E.up, false); show(E.upping, false); show(E.flag, role === 'human');
    this.step = role !== 'last' && !((this.h.settings.seenXmas || 0) & (me.team === 1 ? 2 : 1)) ? 0 : -1; this.done = 0; this.stepSig = ''; if (this.step < 0) show(E.steps, false);
    if (was && role === 'ghoul') this.h.plates.sides(match);
  }

  /** 每帧 */
  frame(t, me, match) {
    const E = this.h.E; this._role(me, match); if (match.net) this._offer(match); const X = me.xs, role = this.role, cb = this.h.view?.combo; show(E.combo, !!cb);
    if (cb) { const s = `×${cb.n}`; if (E.cbN._t !== s) { put(E.cbN, s); E.cbN.animate?.([{ transform: 'scale(1.7)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' }); } sty(E.cbBar, 'transform', `scaleX(${cb.k.toFixed(3)})`); }
    if (role === 'human') {
      this.h._bars(t, me, match);
      const n = X.maxHearts, sig = n * 10 + X.hearts; if (sig !== this.heartsN) {
        const lost = this.heartsN >= 0 ? X.hearts : -1; this.heartsN = sig;
        E.hearts.replaceChildren(...Array.from({ length: n }, (_, i) => h('span', { class: `hrt ${i < X.hearts ? '' : 'gone'} ${i === lost ? 'pop' : ''}`, html: HEART }))); E.hearts.setAttribute('aria-label', L(`还剩 ${X.hearts} 颗心`, plural(X.hearts, 'heart') + ' left'));
      }
      cls(E.hearts, 'low', X.hearts === 1); cls(E.hearts, 'safe', me.protectUntil > match.time);
    } else {
      const v = Math.max(0, me.hp) / X.hpMax; put(E.hpN, Math.max(0, Math.ceil(me.hp))); sty(E.hpFill, 'transform', `translateX(${(-(1 - v) * 100).toFixed(1)}%)`); sty(E.shield, 'transform', 'scaleX(0)'); cls(E.hp, 'low', me.alive && v < 0.35); cls(E.hp, 'jolt', t - (this.h.jolt ?? -9) < 0.18); cls(E.hp, 'warming', false); show(E.up, false); show(E.upping, false);
      if (role === 'ghoul') {
        const c = X.pounceCool, busy = c > 0.05, txt = busy ? String(Math.ceil(c)) : ''; put(E.xCool, txt); put(E.tCool, txt); show(E.tCool, busy); cls(E.tAim, 'cooling', busy); cls(E.xPounce, 'cooling', busy);
        this._ult(me, match);
        const k = (1 - Math.min(1, c / XMAS.pounce.cool)); sty(E.xCoolBar, 'transform', `scaleX(${k.toFixed(2)})`); sty(E.tAim, '--cool', `${(k * 360).toFixed(0)}deg`);
      }
    }
    const f = match.x.final; if (f) { const p = match.players[f.p], v = lifeOf(match, p), left = Math.max(0, match.timeLeft); put(E.xfNum, Math.ceil(left)); cls(E.xfinal, 'hurry', left <= 10); sty(E.xfBar, 'transform', `scaleX(${v.toFixed(3)})`); put(E.xfHp, Math.max(0, Math.ceil(p.hp))); }
  }

  /** 10 Hz：人数与能力栏 */
  score(me, match) {
    const E = this.h.E, x = match.x, a = x.humans(), b = this.total - a, f = x.final;
    put(E.mine.n, a); put(E.theirs.n, b); sty(E.mine.bar, 'transform', `scaleX(${Math.min(1, a / Math.max(1, x.humansStart)).toFixed(3)})`); sty(E.theirs.bar, 'transform', `scaleX(${(b / this.total).toFixed(3)})`);
    put(E.goal, me.team === 1 ? L('全都抓住', 'Catch everyone') : L('撑到最后', 'Hold out')); cls(E.score, 'late', match.timeLeft <= 30);
    show(E.score, !f); show(E.xfinal, !!f); if (f) put(E.xfName, f.p === 0 ? L('你', 'You') : match.players[f.p].name);
    const P = me.xs.perks, sig = JSON.stringify(P); if (match.net && !this.picked.length && sig !== '{}') this.picked = Object.keys(P).flatMap((id) => Array(P[id]).fill(id));   // 断线重连后从现有能力补上
    if (sig !== this.chipSig) {
      const fresh = this.chipSig && this.picked[this.picked.length - 1]; this.chipSig = sig;
      E.perks.replaceChildren(...sortPerks(P).map((id) => chip(id, P[id], id === fresh))); show(E.perks, sig !== '{}'); cls(this.h.el, 'perked', sig !== '{}');
    }
  }

  // ---------- 事件；返回 true 表示通用逻辑不再处理 ----------
  event(ev, match) {
    const H = this.h, me = H.me, P = match.players, t = H.t, N = (p) => (p.id === 0 ? L('你', 'you') : p.name);
    switch (ev.type) {
      case 'start': this.goAt = ev.t; return false;
      case 'hit':
        if (ev.attacker === 0 && ev.hearts !== undefined) { H.reticle.hit(ev.ko ? 2 : 1, t); this.done |= 1; if (ev.hearts > 0) H.tell([L('砍中 ', 'Hit '), h('b', null, P[ev.victim].name), L(`，还剩 ${ev.hearts} 颗心`, `. ${plural(ev.hearts, 'heart')} left`)], 1.6, 'good'); return true; }
        return false;
      case 'heart': if (ev.p === 0) H.call(duo(L(`还剩 ${ev.left} 颗心`, `${plural(ev.left, 'heart')} left`), L('趁现在碰不到你，快跑', 'They can’t touch you for a moment. Run!')), 'heart', 'hot duo', 2.2); return true;
      case 'ko': {
        const v = P[ev.victim], a = P[ev.attacker], self = a === v;
        H.feed([!self && H._name(a), ico(self ? 'pumpkin' : WEAPON_ICON[ev.slot], self ? '' : 'w'), ev.head && ico('hat'), H._name(v)], ev.attacker === 0 || ev.victim === 0);
        if (ev.attacker === 0 && !self) { this.done |= 1; if (v.team === 1) H.tell([L('击倒 ', 'You got '), h('b', null, v.name), L('，奖励一张能力卡', '! Pick a perk')], 1.6, 'good'); } else if (ev.assist === 0) H.tell([L('助攻击倒 ', 'Assist on '), h('b', null, v.name)], 1.4, 'good');
        if (ev.victim === 0 && v.team === 1) this.dead(a, ev.slot, self, match);
        return true;
      }
      case 'turnStart': {
        const v = P[ev.p], a = P[ev.by], n = match.x.humans(); this.infects.set(ev.by, (this.infects.get(ev.by) || 0) + 1); if (ev.by === 0) this.done |= 4;
        H.feed([H._name(a), ico('scythe', 'w'), H._name(v), h('span', null, L('入伙了', v.id === 0 ? 'joined them' : 'joined up'))], ev.by === 0 || ev.p === 0);
        if (ev.p === 0) { H.calls.length = 0; H.callT = Math.min(H.callT, 0.01); H.call(duo(L('你被抓住了', 'You got caught'), L('加入捣蛋鬼，去抓剩下的人', 'You’re a trickster now. Go get the others')), 'pumpkin', 'pump duo', 3); } else if (n > 1) H.call(duo(ev.by === 0 ? L(`你抓到了 ${v.name}`, `You caught ${v.name}`) : L(`${v.name} 变成了捣蛋鬼`, `${v.name} turned trickster`), L(`还剩 ${n} 名人类`, `${n} humans left`)), 'pumpkin', 'pump duo', 2);
        return true;
      }
      case 'infected': this.koAt.set(ev.p, P[ev.p].stats.ko); H.plates.sides(match); return true;
      case 'final': {
        const p = P[ev.p]; if (me.team === 0 && ev.p !== 0) return true;   // 我正在变身，变身提示更要紧
        H.call(ev.p === 0 ? duo(L('只剩你一个了', 'You’re the last one'), L(`圣诞星炮归你，撑过 ${ev.time} 秒`, `The Star Cannon is yours. Hold out ${ev.time} seconds`)) : duo(L(`最后一人：${p.name}`, `Last one: ${p.name}`), L(`${ev.time} 秒内打倒他`, `Get them within ${ev.time} seconds`)), ev.p === 0 ? 'star5' : 'human', ev.p === 0 ? 'gold duo' : 'hot duo', 3.4); return true;
      }
      case 'timeWarn': if (match.x.final && ev.left > 10) return true; if (match.x.final) { H.call(this.role === 'last' ? L('最后 10 秒，撑住！', '10 seconds. Hang on!') : L('最后 10 秒，快拿下！', '10 seconds. Finish it!'), null, 'hot', 1.6); return true; } return false;
      case 'perk': if (ev.p === 0) { const c = PERK[ev.id]; this.picked.push(ev.id); this.done |= 2; H.tell([h('i', { class: 'pk-dot', style: `--bc:${colorOf(ev.id)}`, html: perkIcon(ev.id) }), h('b', null, nameOf(c)), c.ult ? L(' 终极能力就绪', ' is ready') : L(` ${ev.lv} 级`, ` level ${ev.lv}`)], 1.8, 'good'); } return true;
      case 'ultPick': if (ev.p === 0) H.tell([h('i', { class: 'pk-dot', style: `--bc:${ULT[ev.id].color}`, html: ultIcon(ev.id) }), h('b', null, nameOf(ULT[ev.id])), L(' 就绪，按 ', ' ready. Press '), claw('collect', ev.id), L(' 全队释放', ' for the whole team')], 3.2, 'good'); return true;
      case 'ult': {
        const U = ULT[ev.id], n = ev.back.length; if (ev.p === 0) this.ultUsed++;
        H.call(duo(nameOf(U), ev.id === 'call' ? (n ? L(`${n} 个队友回来了`, `${plural(n, 'teammate')} back`) : L('全队回血', 'Everyone heals')) : L(`${U.go}，${ev.dur} 秒`, `${U.gen} ${ev.dur} s`)), 'u_' + ev.id, 'pump duo', 1.7); return true;
      }
      case 'angel': if (ev.p === 0) H.call(L('圣诞天使替你挡下一击', 'Your angel took that one'), 'heart', 'gold', 2); return true;
      case 'freeze': if (ev.p === 0) H.tell(L('你被冻住了', 'You’re frozen'), 1.2, 'warn'); return true;
      case 'pounce': if (ev.p === 0) this.done |= 2; return true;
      case 'pickup': if (ev.p === 0) H.tell(L(...(ev.effect === 'bag' ? ['捡到一包雪', 'Grabbed a bag of snow'] : ev.effect === 'snow' ? [`礼物：${XMAS.giftSnow} 份雪`, `Gift: +${XMAS.giftSnow} snow`] : ev.kind === 'cocoa' ? [`热可可：加速 ${XMAS.cocoaRush} 秒`, `Hot cocoa: ${XMAS.cocoaRush} seconds of speed`] : ['礼物：加速 9 秒', 'Gift: 9 seconds of speed'])), 1.8, 'good'); return true;
      case 'end': this.endAt = ev.t; this.tally = null; this._learned(me.team); this.step = -1; show(H.E.steps, false); H.calls.length = 0; H.callT = Math.min(H.callT, 0.01); H.call(ev.winner === 0 ? L('人类撑到了最后', 'The humans made it!') : L('捣蛋鬼占领了小镇', 'The tricksters took the town!'), XICON[ev.winner], ev.winner === 0 ? 'gold' : 'pump', 4); return true;
      default: return false;
    }
  }
  dead(a, slot, self, match) {
    const H = this.h, E = H.E, hp = match.x.maxHp(H.me); H.deadOn = [a, slot, self];
    E.deadT.replaceChildren(...(self ? [L('你散架了', 'You fell apart')] : [H._name(a), L(' 用', ' got you with'), ico(WEAPON_ICON[slot], 'w'), L('打散了你', '')]));
    const X = H.me.xs, U = X.ult && ULT[X.ult], full = X.ultLv >= XMAS.ult.max;
    put(E.deadS, U ? (full ? L(`再上场：${hp} 点血，${U.name}已满级`, `Back with ${hp} HP. ${U.en} is maxed out`) : L(`再上场：${hp} 点血，${U.name}升到 ${X.ultLv} 级`, `Back with ${hp} HP. ${U.en} is now level ${X.ultLv}`)) : L(`再上场时更结实：${hp} 点血`, `You’ll come back tougher, with ${hp} HP`)); show(E.dead, true);
  }

  /** 中下提示：返回 [标识, 节点函数, 样式]，没有则返回 null */
  hint(t, me, match) {
    if (this.role === 'ghoul' && me.alive && this.ultUsed < 3 && me.xs.ult && match.x.ultReady(me) && match.players.some((p) => p.alive && match.isEnemy(me, p) && Math.hypot(p.x - me.x, p.z - me.z) < 16)) return ['ult' + me.xs.ult, () => [L('按 ', 'Press '), claw('collect', me.xs.ult), L(` 放大招：${ULT[me.xs.ult].name}`, ` for ${ULT[me.xs.ult].en}`)], 'good'];
    if (this.role === 'ghoul' && this.step < 0 && me.xs.pounceCool <= 0) {
      let d = 1e9; for (const p of match.players) if (p.alive && match.isEnemy(me, p) && p.xs.turnUntil <= 0) d = Math.min(d, Math.hypot(p.x - me.x, p.z - me.z));
      if (d > 3 && d < 8) return ['pounce', () => [L('按 ', 'Press '), claw('aim'), L(' 飞扑过去', ' to pounce')], ''];
    }
    return null;
  }

  // ---------- 新手步骤：两个阵营各一套 ----------
  tutor(t, me, playing) {
    const E = this.h.E; if (this.step < 0) return; if (!playing || me.xs.turnUntil > 0) { this.stepSig = ''; show(E.steps, false); return; }
    const g = this.role === 'ghoul', d = this.done; let s = g ? (d & 4 ? 3 : d & 2 ? 2 : d & 1 ? 1 : 0) : d & 2 ? 2 : d & 1 ? 1 : 0;
    if (g && s === 2 && !(d & 1)) s = 0;
    if (s !== this.step) { this.step = s; this.stepT = t; } this.stepT ??= t;
    if (s === (g ? 3 : 2) && t - this.stepT > 7) { this._learned(me.team); this.step = -1; show(E.steps, false); return; }
    const sig = `${g}${s}`; if (sig === this.stepSig) return; this.stepSig = sig; show(E.steps, true);
    const text = g
      ? [[L('贴近人类，按 ', 'Get close to a human and press '), claw('fire'), L(' 挥镰刀', ' to slash')], [L('追不上就按 ', 'Can’t catch up? Press '), claw('aim'), L(' 飞扑，扑中也算一下', ' to pounce. That counts as a hit')], [L('每个人挨两下就会变成你的同伴', 'Two hits and a human joins your side')], [L('就是这样，把所有人都变成同伴', 'That’s it. Turn them all')]][s]
      : [[L('瞄准南瓜头按住 ', 'Aim at a pumpkin head and hold '), key('fire'), L('，打倒一个', ' until it drops')], [L('每打倒一个，就能选一张能力卡', 'Every takedown lets you pick a perk')], [L(`挨 ${XMAS.hearts} 下就会变成捣蛋鬼，离镰刀远点`, `${XMAS.hearts} hits and you become one of them. Keep away from the scythes`)]][s];
    const pips = []; L(g ? ['挥砍', '飞扑', '抓人'] : ['打倒', '选卡', '别被抓'], g ? ['Slash', 'Pounce', 'Catch'] : ['Drop one', 'Pick', 'Survive']).forEach((n, i) => { if (i) pips.push(ico('next')); pips.push(h('span', { class: i < s ? 'done' : i === s ? 'now' : '' }, h('i', null, i < s ? ico('check') : i + 1), n)); });
    E.steps.replaceChildren(h('div', { class: 'pips' }, pips), h('p', null, text));
  }
  _learned(team) { const S = this.h.settings, bit = team === 1 ? 2 : 1; if (this.step >= 0 && !((S.seenXmas || 0) & bit)) { S.seenXmas = (S.seenXmas || 0) | bit; saveSettings(S); } }

  /** 某人抓了几个人、作为人类撑了多少秒 */
  caught(p) { return p.xs.caught ?? this.infects.get(p.id) ?? 0; }   // 联机以服务器数的为准：中途进来的人也看得到之前的
  lasted(match, p) { return Math.max(0, (p.xs.infected > 0 ? p.xs.infected - XMAS.turn : this.endAt || match.time) - this.goAt); }
}
/** 捣蛋鬼的键帽：触屏上开火、瞄准两个键换了图标，提示里也跟着换 */
const claw = (act, ult) => (inputMode() === 'touch' ? h('kbd', { class: 'key pic', role: 'img', 'aria-label': act === 'fire' ? L('镰刀键', 'Slash button') : act === 'collect' ? L('大招键', 'Ultimate button') : L('飞扑键', 'Pounce button'), html: act === 'collect' ? ultIcon(ult || 'rush') : icon(act === 'fire' ? 'scythe' : 'pounce') }) : key(act));
const duo = (a, b) => [h('b', null, a), h('small', null, b)];
/** 按分支归拢，终极卡排在本支最前 */
const sortPerks = (P) => Object.keys(P).sort((a, b) => branchOf(a) - branchOf(b) || (PERK[b].ult ? 1 : 0) - (PERK[a].ult ? 1 : 0));

// ---------- 选卡 ----------
/** 三张贺卡选一张。打开后 0.35 秒内不响应，必须在同一张卡上按下再抬起 */
export function buildPick(ui, { cards, me, ult, nth = 1, total = 1 }, done) {
  const X = me.xs, t0 = performance.now(), ready = () => performance.now() - t0 > 350; let down = null, over = false;
  const take = (i) => {
    if (over || !cards[i]) return; over = true; list[i].classList.add('taken'); el.classList.add('closing'); ui.sound('click'); setTimeout(() => done(i), 230);
  };
  const list = cards.map((id, i) => {
    if (ult) {
      const U = ULT[id], e = h('button', { type: 'button', class: 'card ult team', style: `--bc:${U.color};--i:${i}`,
        onpointerdown: () => { down = ready() ? e : null; }, onclick: (v) => { if (ready() && (v.detail === 0 || down === e)) take(i); },
        onkeydown: (v) => { if ((v.code === 'Enter' || v.code === 'Space') && (v.repeat || !ready())) v.preventDefault(); } },
      h('span', { class: 'card-top' }, h('span', { class: 'card-b' }, L(U.tag, U.ten)), h('span', { class: 'medal' }, h('span', { class: 'ico', html: ultIcon(id) })), h('kbd', { class: 'card-k' }, i + 1)),
      h('span', { class: 'card-main' }, h('b', null, nameOf(U)), h('span', { class: 'card-d' }, L(...U.desc(1)))),
      h('span', { class: 'card-lv' }, h('b', null, L('全队生效', 'Whole team')), h('small', null, L(U.up, U.uen))));
      return e;
    }
    const c = PERK[id], b = branchOf(id), B = BRANCHES[b], lv = X.perks[id] || 0, need = ULT_AT - (X.blv[b] + 1);
    const e = h('button', { type: 'button', class: `card ${c.ult ? 'ult' : ''}`, style: `--bc:${B.color};--i:${i}`,
      onpointerdown: () => { down = ready() ? e : null; }, onclick: (v) => { if (ready() && (v.detail === 0 || down === e)) take(i); },
      onkeydown: (v) => { if ((v.code === 'Enter' || v.code === 'Space') && (v.repeat || !ready())) v.preventDefault(); } },
    h('span', { class: 'card-top' }, h('span', { class: 'card-b' }, nameOf(B)), h('span', { class: 'medal' }, h('span', { class: 'ico', html: perkIcon(id) })), h('kbd', { class: 'card-k' }, i + 1)),
    h('span', { class: 'card-main' }, h('b', null, nameOf(c)), h('span', { class: 'card-d' }, L(c.desc, c.den))),
    h('span', { class: 'card-lv' }, c.ult ? h('b', null, L('终极能力', 'Ultimate')) : [h('span', { class: 'pips-lv', 'aria-hidden': 'true' }, Array.from({ length: c.max }, (_, k) => h('i', { class: k < lv ? 'on' : k === lv ? 'next' : '' }))), h('b', null, lv ? L(`${lv} 级升 ${lv + 1} 级`, `Level ${lv} to ${lv + 1}`) : L('新能力', 'New'))],
      !c.ult && !X.perks[`${id[0]}_ult`] && h('small', null, need > 0 ? L(`再选 ${need} 张${B.name}卡出终极`, `${need} more ${B.en} for the ultimate`) : L(`选它，下次就有${B.name}终极卡`, `Unlocks the ${B.en} ultimate`))));
    return e;
  });
  const own = sortPerks(X.perks);
  const el = h('div', { class: `pick n${cards.length}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': ult ? L('选一个大招', 'Pick your ultimate') : L('选一张能力卡', 'Pick a perk') },
    h('header', null, h('h2', null, ult ? L('选一个大招', 'Pick your ultimate') : L('选一张能力卡', 'Pick a perk'), total > 1 && h('span', { class: 'pick-n num' }, `${nth} / ${total}`)), own.length > 0 && h('div', { class: 'pick-own' }, own.map((id) => chip(id, X.perks[id])))),
    h('div', { class: 'cards' }, list),
    ui.hooks.pause && h('button', { type: 'button', class: 'tb pause', 'aria-label': L('暂停', 'Pause'), onclick: () => ui.hooks.pause() }, ico('pause')));
  return { el, take: (i) => { if (ready()) take(i); }, cards: list, ready };
}

// ---------- 排行 ----------
const swatch = (p) => h('i', { class: 'sw', style: `--a:${SKINS[p.skin].jacket};--b:${SKINS[p.skin].scarf}` });
/** board 为真：只按当前阵营分两栏；否则人类榜列出开局的全部人类 */
export function xRank(match, xh, board) {
  const P = match.players, first = (p) => p.team === 0 || p.xs.infected > 0 || p.xs.turnUntil > 0, last = match.x.final?.p;
  const kos = (p) => (p.team === 0 ? p.stats.ko : p.xs.koAt ?? xh.koAt.get(p.id) ?? 0), H = P.filter((p) => (board ? p.team === 0 : first(p)));
  const G = P.filter((p) => p.team === 1).sort((a, b) => xh.caught(b) - xh.caught(a) || a.stats.down - b.stats.down);
  H.sort((a, b) => Math.round(xh.lasted(match, b)) - Math.round(xh.lasted(match, a)) || (b.id === last) - (a.id === last) || kos(b) - kos(a));
  const table = (t, rows, cols, cells) => h('table', { class: `rank team x${t}` }, h('caption', null, ico(XICON[t]), h('b', null, nameOf(XTEAMS[t])), h('em', null, board ? rows.length : '')), h('thead', null, h('tr', null, h('th', { scope: 'col' }, h('span', { class: 'sr' }, L('名次', 'Rank'))), h('th', { scope: 'col', class: 'who' }, L('玩家', 'Player')), cols.map((c) => h('th', { scope: 'col' }, c)))),
    h('tbody', null, rows.map((p, i) => h('tr', { class: p.id === 0 ? 'me' : '' }, h('td', { class: 'rk' }, i + 1), h('td', { class: 'who' }, swatch(p), h('span', null, p.name), p.id === last && t === 0 && ico('star5', 'w last')), cells(p).map((v, j) => h('td', { class: j ? '' : 'big' }, v))))));
  const out = [H.length > 0 && table(0, H, L(['坚持', '击倒'], ['Lasted', 'KOs']), (p) => [fmtTime(Math.round(xh.lasted(match, p))), kos(p)]), table(1, G, L(['抓人', '倒下'], ['Caught', 'Downs']), (p) => [xh.caught(p), p.xs.deaths])].filter(Boolean);
  return !board && P[0].team === 1 ? out.reverse() : out;   // 结算时自己最后所在的阵营排前面
}
/** 结算页的标题、副标题、称号与能力条 */
export function xResults(match, xh) {
  const me = match.players[0], w = match.winner, n = xh.caught(me), T = fmtTime(Math.round(xh.lasted(match, me))), was = me.team === 0 || me.xs.infected > 0, last = match.x.final?.p === 0;
  const catches = n ? L(`抓到 ${n} 人`, `caught ${n}`) : L('没抓到人', 'caught no one');
  const sub = me.team === 0 ? (last ? (w === 0 ? L('你一个人撑过了最后一分钟', 'You held out the last minute alone') : L(`你独自撑到了 ${T}`, `You held out alone until ${T}`)) : L('你一直没被抓住', 'They never caught you')) : was ? L(`你撑了 ${T}，入伙后${catches}`, `You lasted ${T}, then ${catches}`) : L(`你${catches}，倒下 ${me.xs.deaths} 次`, `You ${catches} and went down ${plural(me.xs.deaths, 'time')}`);
  const P = match.players, best = (f, min) => { let b = null, v = min; for (const p of P) { const q = f(p); if (q > v || (q === v && b && p.id === 0)) { v = q; b = p; } } return b && { p: b, v }; };
  const kos = (p) => (p.team === 0 ? p.stats.ko : p.xs.koAt ?? xh.koAt.get(p.id) ?? 0);
  const titles = [
    ['scythe', L('抓人能手', 'Top Catcher'), best((p) => xh.caught(p), 1), (v) => L(`抓到 ${v} 人`, `Caught ${v}`)],
    ['pumpkin', L('南瓜克星', 'Pumpkin Smasher'), best(kos, 1), (v) => L(`打倒 ${v} 个捣蛋鬼`, plural(v, 'trickster') + ' down')],
    ['human', L('滑不留手', 'Slippery'), best((p) => (p.team === 0 || p.xs.infected > 0 ? xh.lasted(match, p) : 0), 20), (v) => L(`撑了 ${fmtTime(Math.round(v))}`, `Lasted ${fmtTime(Math.round(v))}`)],
    ['snowman', L('打不死的南瓜', 'Comeback Pumpkin'), best((p) => p.xs.deaths, 3), (v) => L(`倒下 ${v} 次又回来`, `Back from ${v} downs`)],
    ['shovel', L('铲雪冠军', 'Snowplow'), best((p) => p.stats.snow, 60), (v) => L(`收了 ${Math.round(v)} 份雪`, `Dug ${Math.round(v)} snow`)],
  ].filter((x) => x[2]);
  const used = new Set(), out = []; for (const mine of [true, false]) for (const [i, t, b, f] of titles) if (!used.has(b.p.id) && (b.p.id === 0) === mine) { used.add(b.p.id); out.push({ icon: i, title: t, name: b.p.name, me: b.p.id === 0, value: f(b.v) }); }
  const got = {}; for (const id of xh.picked) got[id] = (got[id] || 0) + 1;
  const ids = sortPerks(got);
  return { title: w === 0 ? L('人类撑到了最后', 'The humans made it!') : L('捣蛋鬼占领了小镇', 'Tricksters took the town!'), icon: XICON[w] || 'pumpkin', sub, honours: out.slice(0, 3), perks: (ids.length > 0 || me.xs.ult) && h('div', { class: 'res-perks' }, h('span', null, ids.length ? L('你的能力', 'Your perks') : L('你的大招', 'Your ultimate')), h('div', null, ids.map((id) => chip(id, got[id])), me.xs.ult && ultChip(me.xs.ult, me.xs.ultLv))) };
}

// ---------- 玩法说明 ----------
export function xHelp() {
  const li = (i, ...t) => h('li', null, ico(i, WEAPON_ICON.includes(i) ? 'w' : ''), h('span', null, t)), col = (t, line, ...items) => h('div', { class: `xh x${t}` }, h('h4', null, ico(XICON[t]), nameOf(XTEAMS[t]), h('small', null, line)), h('ul', null, items));
  return h('section', { class: 'xhelp' }, h('h3', null, XNAME(), h('i', { class: 'limited' }, L('限定', 'Limited'))),
    h('div', { class: 'xhs' },
      col(0, L('6 人，撑到最后', '6 players. Hold out'), li('pistol', L('用雪球武器打倒捣蛋鬼，收雪升级照旧。', 'Take tricksters down with snow weapons. Gather and upgrade as usual.')), li('nade', L('第五格是榴弹炮：1.5 秒后爆炸，把捣蛋鬼推开，伤害不高。', 'Slot 5 is the Grenade Launcher. It goes off after 1.5 seconds and knocks tricksters away for light damage.')), li('gift', L('每打倒一个选一张能力卡，五种流派，同一派选满 3 张出终极卡。', `Each takedown lets you pick a perk. Take ${ULT_AT} from one of the five branches to unlock its ultimate.`)), li('heart', L(`你有 ${XMAS.hearts} 颗心，挨 ${XMAS.hearts} 下就会变成捣蛋鬼。`, `You have ${XMAS.hearts} hearts. Lose them all and you become a trickster.`)), li('star5', L(`只剩一人时，他会得到圣诞星炮和一条长血条，撑过 ${XMAS.final.time} 秒人类就赢。`, `The last human gets the Star Cannon and a big health bar. Survive ${XMAS.final.time} seconds and the humans win.`))),
      col(1, L('4 人，抓住所有人', '4 players. Catch everyone'), li('scythe', L('按 ', 'Press '), claw('fire'), L(' 挥镰刀，每人挨两下就会入伙。', ' to slash. Two hits and a human joins you.')), li('pounce', L('按 ', 'Press '), claw('aim'), L(` 飞扑，扑中也算一下，${XMAS.pounce.cool} 秒后能再用。`, ` to pounce. It counts as a hit and recharges in ${XMAS.pounce.cool} seconds.`)), li('u_call', L(`变成捣蛋鬼时选一个大招：${ULTS.map((u) => u.name).join('、')}。按 `, `Pick an ultimate when you become a trickster: ${ULTS.map((u) => u.en).join(', ')}. Press `), claw('collect'), L(' 释放，全队都受益。', ' and the whole team benefits.')), li('pumpkin', L('倒下还会回来，血更多，大招也升一级。', 'You always come back, with more HP and a stronger ultimate.')))));
}
