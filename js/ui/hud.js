// 对战 HUD：体温、雪量与升级目标、武器栏、比分、播报、提示、计分板、触屏按钮。
import { WEAPONS, SNOW, PLAYER, PICKUPS, TEAMS, SLOT_NADE, armOf } from '../config.js';
import { XHud } from './xmas.js';
import { SiegeHud } from './siege.js';
import { saveSettings } from '../core/settings.js';
import { L, nameOf } from '../core/i18n.js';
import { h, ico, key, put, cls, sty, show, seticon, fmtTime, inputMode, ordinal } from './dom.js';
import { WEAPON_ICON, TEAM_ICON } from './icons.js';
import { Reticle } from './reticle.js';
import { MiniMap } from './minimap.js';
import { Plates } from './plates.js';
import { rankTable } from './menu.js';
import { wear } from './icons-wear.js';
import { ITEMS } from '../data/outfits.js';

const STREAK = { 3: ['三连击倒', 'Three in a row!'], 4: ['四连击倒', 'Four in a row!'], 5: ['五连击倒', 'Five in a row!'], 6: ['六连击倒', 'Six in a row!'], 7: ['七连击倒', 'Seven in a row!'], 8: ['八连击倒', 'Eight in a row!'] };

export class Hud {
  constructor(ui) {
    this.ui = ui; this.settings = ui.settings; this.t = 0; this.slow = 0; this.x = new XHud(this); this.sg = new SiegeHud(this);   // 圣诞特供的部分在 x 里，其他模式不启用
    this.build(); this.resize();
  }

  build() {
    const E = this.E = {};
    // 世界锚定层
    this.world = h('div', { class: 'hud-world', 'aria-hidden': 'true' }); this.plates = new Plates(this.world);
    const cross = h('canvas', { class: 'reticle' }); this.reticle = new Reticle(cross); this.world.append(cross);
    E.blocked = h('div', { class: 'blocked' }, L('枪口被挡住了', 'Shot blocked')); this.world.append(E.blocked);

    // 顶部比分
    const side = (k) => { const n = h('b', { class: 'num' }), s = h('span'), i = h('span', { class: 'ico' }), bar = h('i'); E[k] = { n, s, i, bar }; return h('div', { class: `side ${k}` }, h('div', { class: 'side-top' }, i, n), s, h('div', { class: 'goal' }, bar)); };
    E.time = h('b', { class: 'num' }); E.goal = h('small');
    E.score = h('div', { class: 'score', 'data-act': 'scores', 'aria-label': L('比分，按住看完整比分', 'Score. Hold for the full scoreboard') }, side('mine'), h('div', { class: 'clock' }, E.time, E.goal), side('theirs'));
    E.steps = h('div', { class: 'tutor', role: 'status' }); E.call = h('div', { class: 'callout', role: 'status' });
    E.feed = h('ul', { class: 'feed', 'aria-label': L('战况', 'Knockouts') });

    // 小地图
    const map = h('canvas'); this.map = new MiniMap(map); E.near = h('b', { class: 'num' }); E.nearBox = h('div', { class: 'near' }, ico('pile'), E.near);
    E.map = h('div', { class: 'map', role: 'img', 'aria-label': L('小地图', 'Minimap') }, map, E.nearBox);

    // 体温与雪量
    E.hpN = h('b', { class: 'num' }); E.hpFill = h('div', { class: 'merc' }); E.shield = h('div', { class: 'shield' }); E.hpIco = h('span', { class: 'ico' }); E.hpTxt = h('span');
    E.hpState = h('div', { class: 'hp-state' }, E.hpIco, E.hpTxt);
    E.hp = h('div', { class: 'temp', role: 'img' }, h('div', { class: 'bulb' }, E.hpN), h('div', { class: 'tube' }, E.hpFill, h('div', { class: 'ticks' }), E.shield), E.hpState);
    E.snowN = h('b', { class: 'num' }); E.snowFill = h('div', { class: 'drift' }); E.flagIco = h('span', { class: 'ico' }); E.flag = h('div', { class: 'flag' }, E.flagIco);
    E.goalA = h('span'); E.goalN = h('b', { class: 'num' }); E.goalB = h('span'); E.goalLine = h('div', { class: 'snow-goal' }, E.goalA, E.goalN, E.goalB);
    E.snow = h('div', { class: 'snow', role: 'img' }, h('div', { class: 'snow-n' }, ico('ball'), E.snowN), h('div', { class: 'trough' }, h('div', { class: 'clip' }, E.snowFill), E.flag), E.goalLine);
    E.buffs = h('div', { class: 'buffs' }); E.speed = this._buff('speed', L('加速', 'Speed')); E.guard = this._buff('shield', L('重生保护', 'Spawn shield')); E.buffs.append(E.speed.e, E.guard.e);
    E.vitals = h('div', { class: 'vitals' }, E.buffs, E.hp, E.snow);

    // 武器栏
    E.slots = [0, 1, 2, 3, SLOT_NADE].map((i, n) => { const w = armOf(i); const am = h('span', { class: 'mag num' }), cost = h('span', { class: 'cost num' }, `${w.cost}`), e = h('button', { type: 'button', class: `slot ${i === SLOT_NADE ? 'extra' : ''}`, 'data-act': `slot:${i}`, 'aria-label': nameOf(w), tabindex: -1 }, h('kbd', { class: 'nk' }, n + 1), ico(WEAPON_ICON[i], 'w'), am, h('span', { class: 'locked' }, ico('lock'), cost)); return { e, am, i }; });
    E.mag = h('b', { class: 'num' }); E.magMax = h('span', { class: 'num' }); E.res = h('span', { class: 'num' }); E.resBox = h('div', { class: 'reserve' }, L('备弹', 'Spare'), E.res); E.wname = h('div', { class: 'wname' }); E.relBar = h('i');
    E.ammo = h('div', { class: 'ammo' }, E.wname, h('div', { class: 'mag-line' }, E.mag, E.magMax, E.resBox), h('div', { class: 'rel' }, E.relBar));
    E.arms = h('div', { class: 'arms' }, E.ammo, h('div', { class: 'slots', role: 'group', 'aria-label': L('武器', 'Weapons') }, E.slots.map((s) => s.e)));

    // 中下提示
    E.upName = h('b'); E.upIco = h('span', { class: 'ico w' }); E.up = h('button', { type: 'button', class: 'up-prompt', 'data-act': 'upgrade', tabindex: -1 }, key('upgrade'), h('span', null, L('升级成', 'Upgrade to')), E.upIco, E.upName);
    E.upBar = h('i'); E.upping = h('div', { class: 'upping' }, h('span', null, L('正在升级，别挨打', 'Upgrading. Don’t get hit!')), h('div', null, E.upBar));
    E.hint = h('div', { class: 'hint' }); E.prompts = h('div', { class: 'prompts', 'aria-live': 'polite' }, E.upping, E.up, E.hint);

    // 倒计时、重生、计分板
    E.countN = h('b', { class: 'num' }); E.count = h('div', { class: 'count', 'aria-hidden': 'true' }, h('div', { class: 'bauble', html: BAUBLE }, null), E.countN);
    E.deadT = h('p'); E.deadS = h('small'); E.deadN = h('b', { class: 'num' }); E.dead = h('div', { class: 'dead' }, h('div', { class: 'dead-n' }, E.deadN), h('div', null, E.deadT, E.deadS));
    E.board = h('div', { class: 'board sheet' });

    // 触屏
    const tb = (act, i, label, c = '') => h('button', { type: 'button', class: `tb ${act} ${c}`, 'data-act': act, 'data-pad': c === 'left' ? 'fire2' : act, 'aria-label': label, tabindex: -1 }, ico(i));
    E.tUp = tb('upgrade', 'upgrade', L('升级', 'Upgrade')); E.tCol = tb('collect', 'collect', L('收集雪', 'Gather snow')); E.tRel = tb('reload', 'reload', L('装填', 'Reload')); E.tFire = tb('fire', 'ball', L('开火', 'Fire')); E.tAim = tb('aim', 'aim', L('瞄准', 'Aim'));
    E.touch = h('div', { class: 'touch' }, h('div', { id: 'stick', class: 'stick', 'data-pad': 'stick', 'aria-hidden': 'true' }, h('div', { id: 'stickKnob', class: 'stick-knob' })), h('div', { class: 'pad' }, E.tFire, E.tCol, E.tUp, tb('jump', 'jump', L('跳', 'Jump')), E.tRel, E.tAim, E.tMood = tb('emote', 'smile', L('做表情', 'Emote')), E.tView = tb('view', 'view', L('高位视角', 'High view'))), E.tFire2 = tb('fire', 'ball', L('左手开火', 'Left-hand fire'), 'left'));
    E.pause = h('button', { type: 'button', class: 'tb pause', 'data-act': 'pause', 'data-pad': 'pause', 'aria-label': L('暂停', 'Pause'), tabindex: -1 }, ico('pause'));
    E.turn = h('div', { class: 'turn' }, ico('rotate'), L('横过来更好玩', 'Turn sideways to play'));

    this.el = h('section', { class: 'hud', 'aria-label': L('对战界面', 'Match') }, this.world, E.touch, E.map, h('div', { class: 'top' }, E.score, E.steps, E.call, E.turn, E.link = h('div', { class: 'turn link', role: 'status' }, ico('globe'), L('网络断了，正在重连…', 'Connection lost. Reconnecting…'))), E.feed, E.pause, E.vitals, E.arms, E.prompts, E.count, E.dead, E.board);
    for (const k of ['blocked', 'up', 'upping', 'hint', 'count', 'dead', 'board', 'steps', 'call', 'turn', 'link']) show(E[k], false);
    this.x.build(); this.sg.build();
  }
  _buff(i, t) { const n = h('b', { class: 'num' }), l = h('span', null, t), e = h('div', { class: 'buff' }, ico(i), l, n); show(e, false); return { e, n, t: l }; }

  resize() { this.W = innerWidth; this.H = innerHeight; this.reticle.resize(); this.map.resize(); }

  bind(match, layout) {
    this.match = match; this.layout = layout; const me = this.me = match.players[0], E = this.E, team = match.teams;
    this.plates.bind(match); this.reticle.reset(); this.map.bind(layout); E.feed.replaceChildren(); this.calls = []; this.callT = 0; this.hintUntil = 0; this.note = null; this.lastCollect = 0; this.upShown = false; this.leadWas = -1; this.boardT = 0;
    cls(this.el, 'team', team); show(E.count, false); show(E.dead, false); show(E.call, false); show(E.board, false); cls(E.tAim, 'on', false);
    seticon(E.mine.i, team ? TEAM_ICON[me.team] : 'star'); seticon(E.theirs.i, team ? TEAM_ICON[1 - me.team] : 'crown');
    put(E.mine.s, team ? nameOf(TEAMS[me.team]) : ''); put(E.theirs.s, team ? nameOf(TEAMS[1 - me.team]) : ''); put(E.goal, L(match.grab ? `先送到 ${match.rules.target} 件` : team ? `先得 ${match.rules.target} 分` : `先击倒 ${match.rules.target} 人`, `First to ${match.rules.target}`));
    const mood = me.look?.mood || 'wink'; if (E.tMood._m !== mood) { E.tMood._m = mood; E.tMood.firstChild.innerHTML = wear(mood); }
    this._haul(me.parcel >= 0);
    // 新手引导
    this.step = this.settings.seenHelp ? -1 : 0; this.hits0 = Infinity; this.stepT = 0; show(E.steps, false); this.stepSig = '';
    this.slow = 1; this.x.bind(match); if (this.x.on) this.step = -1; this.sg.bind(match); put(E.guard.t, this.x.on ? L('碰不到你', 'Untouchable') : L('重生保护', 'Spawn shield'));
  }

  /** 对局中切换语言：新界面接手旧界面的进度（引导步、名牌视线、倒下倒计时等） */
  adopt(old) {
    if (!old.match) return; this.t = old.t; this.bind(old.match, old.layout);
    for (const k of ['step', 'hits0', 'stepT', 'goT', 'jolt', 'leadWas', 'lastCollect', 'turnT', 'aiming']) if (old[k] !== undefined) this[k] = old[k];
    this.x.adopt(old.x); if (this.sg.on) this.sg.adopt(old.sg);
    for (const k of ['seen', 'dealt']) for (const [a, b] of old.plates[k]) this.plates[k].set(a, b);
    if (old.deadOn) { if (this.x.on) this.x.dead(...old.deadOn, old.match); else this._dead(...old.deadOn); }
  }

  /** 联机：断线提示；有人进出 */
  link(off) { show(this.E.link, off); }
  seat(p, human) { this.feed([this._name(p), h('span', null, human ? L('加入了', 'joined') : this.match.siege ? L('离开了', 'left') : L('离开了，电脑接手', 'left. A bot takes over'))]); }

  // ---------- 播报 ----------
  call(text, iconName, tone = '', secs = 1.9) { if (this.calls.length > 3) { const i = this.calls.findIndex((c) => !c.item); if (i >= 0) this.calls.splice(i, 1); } this.calls.push({ text, iconName, tone, secs }); }
  /** 达成成就：和播报共用一条队列，一次只出一条，不挡准星 */
  achieved(list) { for (const a of list) { const it = ITEMS.find((i) => i.id === a.item); this.calls.push({ item: a.item, text: [h('small', null, L(`成就：${a.name}`, `Award: ${a.en}`)), it && h('b', null, L(`解锁 ${it.name}`, `${it.en} unlocked`))], tone: 'ach', secs: 3 }); } }
  tell(node, secs = 1.8, tone = '') { this.note = { node, tone, until: this.t + secs }; this.slow = 1; }
  _name(p) { return h('span', { class: `who ${p.team >= 0 ? `${this.x.on ? 'x' : 't'}${p.team}` : ''}` }, p.id === 0 ? L('你', 'You') : p.name); }

  /** 战况里加一行 */
  feed(nodes, mine) { const li = h('li', { class: mine ? 'mine' : '' }, nodes); this.E.feed.append(li); while (this.E.feed.children.length > 5) this.E.feed.firstChild.remove(); setTimeout(() => li.remove(), 5200); }

  onEvent(ev, match, view) {
    const me = this.me; if (!me) return; const t = this.t, P = match.players; if (this.x.on && this.x.event(ev, match)) return; if (this.sg.on && this.sg.event(ev, match)) return;
    switch (ev.type) {
      case 'shoot': case 'throw': if (ev.p !== 0) this.plates.seen.set(ev.p, t); break;
      case 'hit':
        if (ev.attacker === 0 && ev.victim !== 0) { this.plates.damage(ev, t); this.reticle.hit(ev.ko ? 2 : ev.head ? 1 : 0, t); }
        if (ev.victim === 0) { this.reticle.hurt(ev.dx, ev.dz, Math.min(1, ev.dmg / 60), t); this.jolt = t; }
        break;
      case 'ko': {
        const v = P[ev.victim], a = P[ev.attacker], self = a === v;
        this.feed([!self && this._name(a), ico(self ? 'snowman' : WEAPON_ICON[ev.slot], self ? '' : 'w'), ev.head && ico('hat'), this._name(v), self && h('span', null, L('炸到了自己', `blew ${ev.victim === 0 ? 'yourself' : 'themselves'} up`))], ev.attacker === 0 || ev.victim === 0);
        if (ev.attacker === 0 && !self) this.tell([L('击倒 ', 'You got '), h('b', null, v.name), L(`，得 ${SNOW.koBonus} 份雪`, `! +${SNOW.koBonus} snow`)], 1.6, 'good');
        else if (ev.assist === 0) this.tell([L('助攻击倒 ', 'Assist on '), h('b', null, v.name)], 1.4, 'good');
        if (ev.victim === 0) this._dead(a, ev.slot, self);
        break;
      }
      case 'emote': this.plates.emote(ev, t); break;
      case 'spawn': if (ev.p === 0) { show(this.E.dead, false); this.deadOn = false; } break;
      case 'streak': if (ev.p === 0) this.call(L(...(STREAK[ev.n] || [`${ev.n} 连击倒`, `${ev.n} in a row!`])), 'flame', 'hot'); else if (ev.n === 5) this.call(L(`${P[ev.p].name} 已经五连击倒`, `${P[ev.p].name} has five in a row`), 'flame'); break;
      case 'lead': this._lead(ev.who, match); break;
      case 'timeWarn': this.call(ev.left === 60 ? L('还剩 1 分钟', '1 minute left') : L(`还剩 ${ev.left} 秒`, `${ev.left} seconds left`), null, ev.left <= 10 ? 'hot' : ''); break;
      case 'overtime': this.call(L('加时赛：下一次领先就赢', 'Overtime! Take the lead to win'), 'flame', 'hot', 3); break;
      case 'start': this.goT = t; if (match.grab) this.tell(L('抢到大礼包，扛回自己的基地', 'Grab the big gifts and carry them to your base'), 5); break;
      // 抢礼物
      case 'parcelTake': if (ev.p === 0) this.tell(L('扛起来了，送回自己的基地', 'Got it! Take it to your base'), 1.8, 'good'); break;
      case 'parcelDrop':
        if (ev.p === 0 && ev.why === 'hit') this.tell(L('礼包被打掉了，快捡回来', 'They knocked it loose. Grab it back!'), 1.8, 'warn');
        if (ev.by === 0) this.tell([L('打掉了 ', 'You knocked it off '), h('b', null, P[ev.p].name), L(' 的礼包', '')], 1.6, 'good');
        break;
      case 'deliver': {
        const left = match.rules.target - ev.score, own = ev.team === me.team, who = TEAMS[ev.team];
        this.feed([this._name(P[ev.p]), ico('gift'), h('span', null, L('送达', 'delivered'))], ev.p === 0);
        if (ev.p === 0) { this.note = null; this.call(L('礼物到家！', 'Delivered!'), 'gift', 'gold', 1.6); }
        if (left > 0 && left <= 2) this.call(L(`${who.name}还差 ${left} 件`, `${who.en}: ${left} to go`), TEAM_ICON[ev.team], own ? 'gold' : 'hot');
        break;
      }
      case 'end': this._learned(); this.step = -1; show(this.E.steps, false); if (match.siege) { const n = match.siege.kept; this.call(L(`防御塔被攻破了，守住了 ${n} 波`, `The tower fell. Waves held: ${n}`), 'crown', 'hot', 4); break; } this.call(match.teams ? (ev.winner < 0 ? L('平局', 'It’s a draw') : L(`${TEAMS[ev.winner].name}获胜`, `${TEAMS[ev.winner].en} win!`)) : ev.winner === 0 ? L('你赢了', 'You win!') : L(`${P[ev.winner].name} 赢了`, `${P[ev.winner].name} wins`), 'crown', ev.winner === (match.teams ? me.team : 0) ? 'hot' : '', 4); break;
      case 'collectStart': if (ev.p === 0) this.lastCollect = t; break;
      case 'collectFail': if (ev.p === 0) this.tell(ev.reason === 'full' ? this._full() : L('这里没有雪，去雪地或雪堆', 'No snow here. Try open snow or a pile'), 1.8, 'warn'); break;
      case 'needSnow': if (ev.p === 0) this.tell([L('还差 ', 'You need '), h('b', { class: 'num' }, Math.ceil(ev.need)), L(` 份雪才能升级成${WEAPONS[me.tier + 1].name}`, ` more snow for the ${WEAPONS[me.tier + 1].en}`)], 1.8, 'warn'); break;
      case 'upgrade': if (ev.p === 0) { this.call(L(`升级成${WEAPONS[ev.tier].name}`, `${WEAPONS[ev.tier].en} ready!`), WEAPON_ICON[ev.tier], 'gold', 1.8); this.upFlash = t; } break;
      case 'upgradeCancel': if (ev.p === 0) this.tell(L('升级被打断了', 'Upgrade interrupted'), 1.6, 'warn'); break;
      case 'dry': if (ev.p === 0) this.tell(L('没雪装填了，先收雪或徒手扔', 'Out of snow. Gather some, or throw by hand'), 2, 'warn'); break;
      case 'pickup': if (ev.p === 0) this.tell(L(...({
        cocoa: ev.shield ? [`热可可：体温满了，护盾加 ${ev.shield}`, `Hot cocoa: already toasty, +${ev.shield} shield`] : [`热可可：体温加 ${PICKUPS.cocoa.heal}`, `Hot cocoa: +${PICKUPS.cocoa.heal} warmth`], bag: ['捡到一包雪', 'Grabbed a bag of snow'],
        snow: [`礼物：${PICKUPS.gift.snow} 份雪`, `Gift: +${PICKUPS.gift.snow} snow`], speed: [`礼物：加速 ${PICKUPS.gift.speedTime} 秒`, `Gift: ${PICKUPS.gift.speedTime} seconds of speed`], shield: [`礼物：护盾 ${PICKUPS.gift.shield}`, `Gift: +${PICKUPS.gift.shield} shield`],
      }[ev.effect] || ['捡到补给', 'Picked up supplies'])), 1.8, 'good'); break;
      case 'pickupFull': if (ev.p === 0) this.tell(ev.kind === 'bag' ? this._full() : L('体温和护盾都满了，先留着', 'Warmth and shield are full. Save it for later'), 1.8, 'warn'); break;
      case 'shieldBreak': if (ev.p === 0) this.tell(L('护盾碎了', 'Shield broken'), 1.2, 'warn'); break;
      default:
    }
  }
  _full() { return L(`背包满了，最多装 ${SNOW.max} 份`, `Your bag is full (${SNOW.max} snow)`); }
  _lead(who, match) {
    if (match.teams) { if (match.teamScore[0] + match.teamScore[1] > 1) this.call(L(`${TEAMS[who].name}领先`, `${TEAMS[who].en} take the lead`), TEAM_ICON[who], who === this.me.team ? 'gold' : ''); } else if (who === 0) this.call(L('你现在是第一', 'You’re in the lead'), 'crown', 'gold'); else if (this.leadWas === 0) this.call(L(`${match.players[who].name} 反超了你`, `${match.players[who].name} passed you`), 'crown');
    this.leadWas = who;
  }
  _dead(a, slot, self) {
    const E = this.E, me = this.me; this.deadOn = [a, slot, self];
    E.deadT.replaceChildren(...(self ? [L('你把自己炸成了雪人', 'You froze yourself solid')] : [this._name(a), L(' 用', ' froze you with'), ico(WEAPON_ICON[slot], 'w'), L('把你打成了雪人', '')]));
    put(E.deadS, me.tier > 0 ? L(`重新上场时带${WEAPONS[me.tier].name}`, `You’ll be back with the ${WEAPONS[me.tier].en}`) : L('重新上场后先收雪，再升级', 'When you’re back, gather snow and upgrade')); show(E.dead, true);
  }

  // ---------- 每帧 ----------
  update(dt, view, match) {
    const me = view.me; if (!me || match !== this.match) return;
    const E = this.E, t = this.t += dt, playing = match.state === 'playing'; this.view = view;
    this.plates.update(t, match, me, view, this.W, this.H);
    this.reticle.update(t, me, view, playing);
    this.map.update(dt, match, me, this.plates.seen, t);
    show(E.blocked, view.aim.blocked && me.alive);
    const A = view.aim, ox = Math.round(A.sx * this.W) / 2, oy = Math.round(-A.sy * this.H) / 2, off = ox || oy ? `translate(${ox}px, ${oy}px)` : ''; sty(this.reticle.cv, 'transform', off); sty(E.blocked, 'translate', off ? `${ox}px ${oy}px` : '');   // 高位视角的准星不在正中
    cls(E.tView, 'lit', !!this.settings.highView);
    this.aiming = view.ads > 0.5; if (this.x.on) this.x.frame(t, me, match); else this._bars(t, me, match); if (this.sg.on) this.sg.frame(t, me);
    if (E.count._v || match.state === 'countdown' || t - (this.goT ?? -9) < 1.1) this._count(t, match);
    if (this.deadOn) put(E.deadN, Math.max(1, Math.ceil(me.respawnAt - match.time)));
    // 播报队列
    if (this.callT > 0) { this.callT -= dt; if (this.callT <= 0) show(E.call, false); } else if (this.calls.length) { const c = this.calls.shift(); E.call.className = `callout ${c.tone}`; E.call._c = null; E.call.replaceChildren(...(c.item ? [h('span', { class: 'wico', html: wear(c.item) })] : c.iconName ? [ico(c.iconName, WEAPON_ICON.includes(c.iconName) ? 'w' : '')] : []), h('span', null, c.text)); show(E.call, true); E.call.getAnimations?.().forEach((a) => { a.currentTime = 0; }); this.callT = c.item ? c.secs : this.calls.length ? Math.min(1.2, c.secs) : c.secs; }
    // 计分板
    if (view.scores !== this.boardOn) { this.boardOn = view.scores; show(E.board, view.scores); this.boardT = 0; }
    if (view.scores && (this.boardT -= dt) <= 0) { this.boardT = 0.5; E.board.replaceChildren(...rankTable(match, L('比分', 'Scoreboard'), this.x)); }
    this.slow += dt; if (this.slow > 0.1) { this.slow = 0; this._slow(t, me, match, view, playing); }
  }

  _bars(t, me, match) {
    const E = this.E, hp = Math.ceil(me.hp), low = me.alive && me.hp < 35;
    put(E.hpN, hp); sty(E.hpFill, 'transform', `translateX(${(-(1 - me.hp / (match.siege ? match.siege.hpMax(me) : PLAYER.hp)) * 100).toFixed(1)}%)`); sty(E.shield, 'transform', `scaleX(${(me.shield / PICKUPS.gift.shield).toFixed(3)})`);
    cls(E.hp, 'low', low); cls(E.hp, 'jolt', t - (this.jolt ?? -9) < 0.18);
    const v = me.snow / SNOW.max, next = me.tier < 3 && !match.siege ? WEAPONS[me.tier + 1] : null; put(E.snowN, Math.floor(me.snow)); sty(E.snowFill, 'transform', `translateX(${(-(1 - v) * 100).toFixed(1)}%)`);
    const can = match.canUpgrade(me); cls(E.snow, 'ready', can); cls(E.snow, 'taking', me.collecting); cls(E.tUp, 'ready', can); cls(E.tCol, 'busy', me.collecting); cls(E.tAim, 'lit', this.aiming);
    if (next) { sty(E.flag, 'left', `${((next.cost / SNOW.max) * 100).toFixed(2)}%`); cls(E.flag, 'flip', next.cost > SNOW.max * 0.8); seticon(E.flagIco, WEAPON_ICON[me.tier + 1]); put(E.goalA, can ? L('可以升级成', 'Ready for the') : L('再收', '')); put(E.goalN, can ? '' : Math.max(1, Math.ceil(next.cost - me.snow))); put(E.goalB, can ? nameOf(next) : L(`升级${next.name}`, `more for the ${next.en}`)); } else { put(E.goalA, match.siege ? L('站在塔上会慢慢回雪', 'Snow refills on the tower') : L('最高级，雪留作弹药', 'Maxed out. Snow is ammo now')); put(E.goalN, ''); put(E.goalB, ''); }
    show(E.flag, !!next);
    // 武器
    const w = armOf(me.slot);
    for (const s of E.slots) { const i = s.i, own = match.hasSlot(me, i); if (i === SLOT_NADE) show(s.e, own); cls(s.e, 'own', own); cls(s.e, 'cur', i === me.slot); cls(s.e, 'soon', !match.siege && i === me.tier + 1); cls(s.e, 'empty', i > 0 && own && me.mag[i] === 0); put(s.am, i > 0 && own ? me.mag[i] : ''); }
    put(E.wname, nameOf(w)); put(E.mag, me.slot ? me.mag[me.slot] : L('不限', 'Unlimited')); put(E.magMax, me.slot ? `/${match.magOf(me, me.slot)}` : ''); show(E.resBox, me.slot > 0); if (me.slot) put(E.res, Math.floor(me.snow / w.snowPerRound));
    cls(E.ammo, 'hand', !me.slot); cls(E.ammo, 'dry', me.slot > 0 && me.mag[me.slot] <= match.magOf(me, me.slot) * 0.2 && !me.reloading); const rel = me.reloading > 0; cls(E.ammo, 'loading', rel); cls(E.tRel, 'busy', rel); if (rel) sty(E.relBar, 'transform', `scaleX(${Math.max(0, 1 - me.reloading / (w.reload * (match.x ? match.x.reloadMul(me) : 1))).toFixed(2)})`);
    const up = me.upgrading > 0; show(E.upping, up); if (up) sty(E.upBar, 'transform', `scaleX(${(1 - me.upgrading / SNOW.upgradeTime).toFixed(2)})`);
    show(E.up, can && !up && match.state === 'playing'); if (can) { seticon(E.upIco, WEAPON_ICON[me.tier + 1]); put(E.upName, nameOf(next)); }
  }

  _count(t, match) {
    const E = this.E, go = t - (this.goT ?? -9) < 0.9 && match.state === 'playing', on = match.state === 'countdown' || go; show(E.count, on); if (!on) return;
    const n = go ? L('开打', 'Go!') : String(Math.max(1, Math.ceil(match.countdown))); if (E.countN._t !== n) { put(E.countN, n); cls(E.count, 'go', go); E.count.getAnimations?.({ subtree: true }).forEach((a) => { a.currentTime = 0; }); }
  }

  /** 10 Hz：比分、提示、状态文字 */
  _slow(t, me, match, view, playing) {
    const E = this.E, team = match.teams, T = match.rules.target;
    if (match.grab) this._haul(me.parcel >= 0);
    put(E.time, fmtTime(match.timeLeft)); cls(E.score, 'late', match.timeLeft <= 30 || match.overtime);
    if (this.sg.on) this.sg.slow(me, match); else if (this.x.on) this.x.score(me, match); else { let a, b;
    if (team) { a = match.teamScore[me.team]; b = match.teamScore[1 - me.team]; } else {
      const r = match.ranking(), i = r.indexOf(me), o = r[0] === me ? r[1] : r[0]; a = me.stats.ko; b = o.stats.ko; put(E.mine.s, L(`你第 ${i + 1}`, `You’re ${ordinal(i + 1)}`)); put(E.theirs.s, o.name); cls(E.score, 'first', i === 0 && a > 0); seticon(E.mine.i, i === 0 && a > 0 ? 'crown' : 'star'); seticon(E.theirs.i, i === 0 && a > 0 ? 'star' : 'crown');
    }
    put(E.mine.n, a); put(E.theirs.n, b); sty(E.mine.bar, 'transform', `scaleX(${Math.min(1, a / T).toFixed(3)})`); sty(E.theirs.bar, 'transform', `scaleX(${Math.min(1, b / T).toFixed(3)})`); }
    // 体温状态
    let st = '', si = 'flame', warm = false;
    if (this.x.on) st = ''; else if (me.alive && me.hp < PLAYER.hp) { if (me.nearFire) { st = L('篝火回暖', 'By the fire'); warm = true; } else if (match.time - me.hurtAt > PLAYER.regenDelay) { st = L('正在回暖', 'Warming up'); warm = true; } else if (me.hp < 35) { st = L('快冻僵了', 'Freezing!'); si = 'temp'; } } else if (me.shield > 0) { st = L('有护盾', 'Shielded'); si = 'shield'; }
    put(E.hpTxt, st); seticon(E.hpIco, si); show(E.hpState, !!st); cls(E.hp, 'warming', warm);
    E.hp.setAttribute('aria-label', L('体温', 'Warmth') + ` ${Math.ceil(me.hp / 5) * 5}`); E.snow.setAttribute('aria-label', L('雪量', 'Snow') + ` ${Math.floor(me.snow / 5) * 5}`);
    const sp = me.speedUntil - match.time, gd = me.protectUntil - match.time; show(E.speed.e, sp > 0); if (sp > 0) put(E.speed.n, Math.ceil(sp)); show(E.guard.e, gd > 0); if (gd > 0) put(E.guard.n, Math.ceil(gd)); cls(this.el, 'buffed', sp > 0 || gd > 0);
    show(E.nearBox, this.map.nearest >= 0 && me.snow < SNOW.max && (!this.x.on || this.x.role === 'human')); put(E.near, `${Math.round(this.map.nearest)} ${L('米', 'm')}`);
    show(E.turn, inputMode() === 'touch' && this.H > this.W && this.W < 560 && (this.turnT = (this.turnT || 0) + 0.1) < 12);
    show(E.tFire2, this.settings.leftFire);
    if (this.x.on) this.x.tutor(t, me, playing); else this._tutor(t, me, match, playing);
    this._hint(t, me, match, view, playing);
    if (me.collecting) this.lastCollect = t;
  }

  /** 抢礼物：扛着大礼包时，开火键改成放下，武器栏变暗 */
  _haul(on) { const E = this.E; if (this.hauling === on) return; this.hauling = on; cls(this.el, 'haul', on); for (const b of [E.tFire, E.tFire2]) { seticon(b.firstChild, on ? 'gift' : 'ball'); b.setAttribute('aria-label', on ? L('放下礼包', 'Put it down') : b === E.tFire ? L('开火', 'Fire') : L('左手开火', 'Left-hand fire')); } }

  _hint(t, me, match, view, playing) {
    const E = this.E, m = inputMode(); let sig = '', tone = '', make = null;
    if (this.note && t < this.note.until) { if (this.noteOn !== this.note) { this.noteOn = this.note; this.hintSig = ''; } sig = 'note'; tone = this.note.tone; const n = this.note.node; make = () => (Array.isArray(n) ? n : [n]); } else if (!me.alive || !playing) sig = ''; else if (this.sg.on || this.sg.put) sig = ''; else if (m === 'kbm' && !document.pointerLockElement && !this.ui.noLockHint) { sig = 'lock'; make = () => [ico('mouseL'), L('点一下画面，用鼠标转视角', 'Click to look around with the mouse')]; } else if (me.collecting) { const pile = me.collectPile >= 0; sig = `c${pile}`; make = () => [ico('collect'), pile ? L('正在铲雪堆，很快', 'Digging into the pile. Nice and quick') : L('正在收雪，雪堆会更快', 'Gathering snow. Piles are quicker')]; } else if (me.upgrading > 0) sig = ''; else if (this.x.on && this.x.role !== 'human') { const x = this.x.hint(t, me, match); if (x) [sig, make, tone] = x; } else if (me.parcel >= 0) { sig = 'haul'; make = () => [ico('gift'), L('扛回自己的基地，按 ', 'Carry it to your base. Press '), key('fire'), L(' 可以放下', ' to put it down')]; } else if (me.hp < 35 && !this.x.on) { sig = 'cold'; tone = 'warn'; make = () => [L('体温太低，去篝火或喝热可可', 'You’re freezing! Find a fire or hot cocoa')]; } else if (me.snow < SNOW.max && this.step !== 0) {
      const src = match.collectSource(me), calm = match.time - me.hurtAt > 3 && match.time - (me.shotAt ?? -9) > 2.5;
      if (src && src.pile) { sig = 'pile'; make = () => [L('按住 ', 'Hold '), key('collect'), L(' 铲雪堆', ' to dig into the pile')]; } else if (src && calm && me.tier < 3 && !match.canUpgrade(me) && t - this.lastCollect > 5) { sig = 'ground'; make = () => [L('按住 ', 'Hold '), key('collect'), L(' 收雪', ' to gather snow')]; }
    }
    if (sig !== this.hintSig) { this.hintSig = sig; if (make) { E.hint.className = `hint ${tone}`; E.hint.replaceChildren(...make()); } show(E.hint, !!make); }
  }

  // ---------- 首局引导：收雪 → 升级 → 开打 ----------
  _tutor(t, me, match, playing) {
    const E = this.E; if (this.step < 0) { return; }
    if (!playing) { show(E.steps, false); return; }
    if (this.step <= 1) this.step = me.tier > 0 ? 2 : match.canUpgrade(me) || me.upgrading > 0 ? 1 : 0;
    if (this.step === 2) { this.hits0 = Math.min(this.hits0, me.stats.hits); if (me.stats.hits - this.hits0 >= 3) { this.step = 3; this.stepT = t; this._learned(); } }
    if (this.step === 3 && t - this.stepT > 6) { this.step = -1; show(E.steps, false); return; }
    const need = WEAPONS[1].cost, v = this.step === 0 ? Math.min(1, me.snow / need) : this.step === 2 ? Math.min(1, (me.stats.hits - this.hits0) / 3) : 1, sig = `${this.step}|${v}`;
    if (sig === this.stepSig) return; const fresh = this.stepSig[0] !== sig[0]; this.stepSig = sig; show(E.steps, true);
    if (fresh) {
      const text = [
        [L('站在雪地里按住 ', 'Stand on snow and hold '), key('collect'), L('，攒够 ', ' until you have '), h('b', { class: 'num' }, need), L(' 份雪', ' snow')], [L('雪够了，按一下 ', 'That’s enough! Press '), key('upgrade'), L(' 换成雪球手枪', ' for a Snow Pistol')],
        [L('准星对准对手，按住 ', 'Aim at someone, hold '), key('fire'), L(' 打中 3 次', ' and land 3 hits')], [L('学会了！雪也是弹药，冷了就去篝火旁', 'You’ve got it! Snow is ammo too. Cold? Find a fire')]][this.step];
      E.stepBar = h('i'); const pips = [];
      L(['收雪', '升级', '开打'], ['Gather', 'Upgrade', 'Fight']).forEach((n, i) => { if (i) pips.push(ico('next')); pips.push(h('span', { class: i < this.step ? 'done' : i === this.step ? 'now' : '' }, h('i', null, i < this.step ? ico('check') : i + 1), n)); });
      E.steps.replaceChildren(h('div', { class: 'pips' }, pips), h('p', null, text), h('div', { class: 'step-bar' }, E.stepBar));
    }
    sty(E.stepBar, 'transform', `scaleX(${v.toFixed(3)})`);
  }
  /** 引导学完或打完第一局后不再出现 */
  _learned() { if (!this.settings.seenHelp) { this.settings.seenHelp = true; saveSettings(this.settings); } }
}

const BAUBLE = '<svg viewBox="0 0 200 224" aria-hidden="true"><path fill="none" stroke="#e3ae4c" stroke-width="5" d="M100 22c-14-10-10-20 0-20s14 10 0 20z"/><path fill="#8a5a16" d="M82 22h36v18H82z"/><path fill="#e3ae4c" d="M82 20h36v14H82z"/><circle cx="100" cy="128" r="92" fill="#7c121b"/><circle cx="100" cy="124" r="92" fill="#f6ecd6"/><circle cx="100" cy="124" r="86" fill="#c8262e"/><path fill="none" stroke="#f6ecd6" stroke-width="4" stroke-dasharray="9 7" d="M17 98c40 18 126 18 166 0M17 150c40 18 126 18 166 0"/></svg>';
