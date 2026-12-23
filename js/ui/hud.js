// 对战 HUD：体温、雪量与升级目标、武器栏、比分、播报、提示、计分板、触屏按钮。
import { WEAPONS, SNOW, PLAYER, PICKUPS, TEAMS } from '../config.js';
import { saveSettings } from '../core/settings.js';
import { h, ico, key, put, cls, sty, show, seticon, fmtTime, inputMode } from './dom.js';
import { WEAPON_ICON, TEAM_ICON } from './icons.js';
import { Reticle } from './reticle.js';
import { MiniMap } from './minimap.js';
import { Plates } from './plates.js';
import { rankTable } from './menu.js';

const STREAK = { 3: '三连击倒', 4: '四连击倒', 5: '五连击倒', 6: '六连击倒', 7: '七连击倒', 8: '八连击倒' };

export class Hud {
  constructor(ui) {
    this.ui = ui; this.settings = ui.settings; this.t = 0; this.slow = 0;
    this.build(); this.resize();
  }

  build() {
    const E = this.E = {};
    // 世界锚定层
    this.world = h('div', { class: 'hud-world', 'aria-hidden': 'true' }); this.plates = new Plates(this.world);
    const cross = h('canvas', { class: 'reticle' }); this.reticle = new Reticle(cross); this.world.append(cross);
    E.blocked = h('div', { class: 'blocked' }, '枪口被挡住了'); this.world.append(E.blocked);

    // 顶部比分
    const side = (k) => { const n = h('b', { class: 'num' }), s = h('span'), i = h('span', { class: 'ico' }), bar = h('i'); E[k] = { n, s, i, bar }; return h('div', { class: `side ${k}` }, h('div', { class: 'side-top' }, i, n), s, h('div', { class: 'goal' }, bar)); };
    E.time = h('b', { class: 'num' }); E.goal = h('small');
    E.score = h('div', { class: 'score', 'data-act': 'scores', 'aria-label': '比分，按住看完整比分' }, side('mine'), h('div', { class: 'clock' }, E.time, E.goal), side('theirs'));
    E.steps = h('div', { class: 'tutor', role: 'status' }); E.call = h('div', { class: 'callout', role: 'status' });
    E.feed = h('ul', { class: 'feed', 'aria-label': '战况' });

    // 小地图
    const map = h('canvas'); this.map = new MiniMap(map); E.near = h('b', { class: 'num' }); E.nearBox = h('div', { class: 'near' }, ico('pile'), E.near);
    E.map = h('div', { class: 'map', role: 'img', 'aria-label': '小地图' }, map, E.nearBox);

    // 体温与雪量
    E.hpN = h('b', { class: 'num' }); E.hpFill = h('div', { class: 'merc' }); E.shield = h('div', { class: 'shield' }); E.hpIco = h('span', { class: 'ico' }); E.hpTxt = h('span');
    E.hpState = h('div', { class: 'hp-state' }, E.hpIco, E.hpTxt);
    E.hp = h('div', { class: 'temp', role: 'img' }, h('div', { class: 'bulb' }, E.hpN), h('div', { class: 'tube' }, E.hpFill, h('div', { class: 'ticks' }), E.shield), E.hpState);
    E.snowN = h('b', { class: 'num' }); E.snowFill = h('div', { class: 'drift' }); E.flagIco = h('span', { class: 'ico' }); E.flag = h('div', { class: 'flag' }, E.flagIco);
    E.goalA = h('span'); E.goalN = h('b', { class: 'num' }); E.goalB = h('span'); E.goalLine = h('div', { class: 'snow-goal' }, E.goalA, E.goalN, E.goalB);
    E.snow = h('div', { class: 'snow', role: 'img' }, h('div', { class: 'snow-n' }, ico('ball'), E.snowN), h('div', { class: 'trough' }, h('div', { class: 'clip' }, E.snowFill), E.flag), E.goalLine);
    E.buffs = h('div', { class: 'buffs' }); E.speed = this._buff('speed', '加速'); E.guard = this._buff('shield', '重生保护'); E.buffs.append(E.speed.e, E.guard.e);
    E.vitals = h('div', { class: 'vitals' }, E.buffs, E.hp, E.snow);

    // 武器栏
    E.slots = WEAPONS.map((w, i) => { const am = h('span', { class: 'mag num' }), cost = h('span', { class: 'cost num' }, `${w.cost}`), e = h('button', { type: 'button', class: 'slot', 'data-act': `slot:${i}`, 'aria-label': w.name, tabindex: -1 }, h('kbd', { class: 'nk' }, i + 1), ico(WEAPON_ICON[i], 'w'), am, h('span', { class: 'locked' }, ico('lock'), cost)); return { e, am }; });
    E.mag = h('b', { class: 'num' }); E.magMax = h('span', { class: 'num' }); E.res = h('span', { class: 'num' }); E.resBox = h('div', { class: 'reserve' }, '备弹', E.res); E.wname = h('div', { class: 'wname' }); E.relBar = h('i');
    E.ammo = h('div', { class: 'ammo' }, E.wname, h('div', { class: 'mag-line' }, E.mag, E.magMax, E.resBox), h('div', { class: 'rel' }, E.relBar));
    E.arms = h('div', { class: 'arms' }, E.ammo, h('div', { class: 'slots', role: 'group', 'aria-label': '武器' }, E.slots.map((s) => s.e)));

    // 中下提示
    E.upName = h('b'); E.upIco = h('span', { class: 'ico w' }); E.up = h('button', { type: 'button', class: 'up-prompt', 'data-act': 'upgrade', tabindex: -1 }, key('upgrade'), h('span', null, '升级成'), E.upIco, E.upName);
    E.upBar = h('i'); E.upping = h('div', { class: 'upping' }, h('span', null, '正在升级，别挨打'), h('div', null, E.upBar));
    E.hint = h('div', { class: 'hint' }); E.prompts = h('div', { class: 'prompts', 'aria-live': 'polite' }, E.upping, E.up, E.hint);

    // 倒计时、重生、计分板
    E.countN = h('b', { class: 'num' }); E.count = h('div', { class: 'count', 'aria-hidden': 'true' }, h('div', { class: 'bauble', html: BAUBLE }, null), E.countN);
    E.deadT = h('p'); E.deadS = h('small'); E.deadN = h('b', { class: 'num' }); E.dead = h('div', { class: 'dead' }, h('div', { class: 'dead-n' }, E.deadN), h('div', null, E.deadT, E.deadS));
    E.board = h('div', { class: 'board sheet' });

    // 触屏
    const tb = (act, i, label, c = '') => h('button', { type: 'button', class: `tb ${act} ${c}`, 'data-act': act, 'aria-label': label, tabindex: -1 }, ico(i));
    E.tUp = tb('upgrade', 'upgrade', '升级'); E.tCol = tb('collect', 'collect', '收集雪'); E.tRel = tb('reload', 'reload', '装填'); E.tFire = tb('fire', 'ball', '开火'); E.tAim = tb('aim', 'aim', '瞄准');
    E.touch = h('div', { class: 'touch' }, h('div', { id: 'stick', 'aria-hidden': 'true' }, h('div', { id: 'stickKnob' })), h('div', { class: 'pad' }, E.tFire, E.tCol, E.tUp, tb('jump', 'jump', '跳'), E.tRel, E.tAim), E.tFire2 = tb('fire', 'ball', '左手开火', 'left'));
    E.pause = h('button', { type: 'button', class: 'tb pause', 'data-act': 'pause', 'aria-label': '暂停', tabindex: -1 }, ico('pause'));
    E.turn = h('div', { class: 'turn' }, ico('rotate'), '横过来更好玩');

    this.el = h('section', { class: 'hud', 'aria-label': '对战界面' }, this.world, E.touch, E.map, h('div', { class: 'top' }, E.score, E.steps, E.call, E.turn), E.feed, E.pause, E.vitals, E.arms, E.prompts, E.count, E.dead, E.board);
    for (const k of ['blocked', 'up', 'upping', 'hint', 'count', 'dead', 'board', 'steps', 'call', 'turn']) show(E[k], false);
  }
  _buff(i, t) { const n = h('b', { class: 'num' }), e = h('div', { class: 'buff' }, ico(i), h('span', null, t), n); show(e, false); return { e, n }; }

  resize() { this.W = innerWidth; this.H = innerHeight; this.reticle.resize(); this.map.resize(); }

  bind(match, layout) {
    this.match = match; this.layout = layout; const me = this.me = match.players[0], E = this.E, team = match.mode === 'team';
    this.plates.bind(match); this.reticle.reset(); this.map.bind(layout); E.feed.replaceChildren(); this.calls = []; this.callT = 0; this.hintUntil = 0; this.note = null; this.lastCollect = 0; this.upShown = false; this.leadWas = -1; this.boardT = 0;
    cls(this.el, 'team', team); show(E.count, false); show(E.dead, false); show(E.call, false); show(E.board, false); cls(E.tAim, 'on', false);
    seticon(E.mine.i, team ? TEAM_ICON[me.team] : 'star'); seticon(E.theirs.i, team ? TEAM_ICON[1 - me.team] : 'crown');
    put(E.mine.s, team ? TEAMS[me.team].name : ''); put(E.theirs.s, team ? TEAMS[1 - me.team].name : ''); put(E.goal, team ? `先得 ${match.rules.target} 分` : `先击倒 ${match.rules.target} 人`);
    // 新手引导
    this.step = this.settings.seenHelp ? -1 : 0; this.hits0 = Infinity; this.stepT = 0; show(E.steps, false); this.stepSig = '';
    this.slow = 1;
  }

  // ---------- 播报 ----------
  call(text, iconName, tone = '', secs = 1.9) { if (this.calls.length > 3) this.calls.shift(); this.calls.push({ text, iconName, tone, secs }); }
  tell(node, secs = 1.8, tone = '') { this.note = { node, tone, until: this.t + secs }; this.slow = 1; }
  _name(p) { return h('span', { class: `who ${p.team >= 0 ? `t${p.team}` : ''}` }, p.id === 0 ? '你' : p.name); }

  onEvent(ev, match, view) {
    const me = this.me; if (!me) return; const t = this.t, P = match.players;
    switch (ev.type) {
      case 'shoot': case 'throw': if (ev.p !== 0) this.plates.seen.set(ev.p, t); break;
      case 'hit':
        if (ev.attacker === 0 && ev.victim !== 0) { this.plates.damage(ev, t); this.reticle.hit(ev.ko ? 2 : ev.head ? 1 : 0, t); }
        if (ev.victim === 0) { this.reticle.hurt(ev.dx, ev.dz, Math.min(1, ev.dmg / 60), t); this.jolt = t; }
        break;
      case 'ko': {
        const v = P[ev.victim], a = P[ev.attacker], mine = ev.attacker === 0 || ev.victim === 0, self = a === v;
        const li = h('li', { class: mine ? 'mine' : '' }, !self && this._name(a), ico(self ? 'snowman' : WEAPON_ICON[ev.slot], self ? '' : 'w'), ev.head && ico('hat'), this._name(v), self && h('span', null, '炸到了自己'));
        this.E.feed.append(li); while (this.E.feed.children.length > 5) this.E.feed.firstChild.remove(); setTimeout(() => li.remove(), 5200);
        if (ev.attacker === 0 && !self) this.tell(['击倒 ', h('b', null, v.name), `，得 ${SNOW.koBonus} 份雪`], 1.6, 'good');
        else if (ev.assist === 0) this.tell(['助攻击倒 ', h('b', null, v.name)], 1.4, 'good');
        if (ev.victim === 0) this._dead(a, ev.slot, self);
        break;
      }
      case 'spawn': if (ev.p === 0) { show(this.E.dead, false); this.deadOn = false; } break;
      case 'streak': if (ev.p === 0) this.call(STREAK[ev.n] || `${ev.n} 连击倒`, 'flame', 'hot'); else if (ev.n === 5) this.call(`${P[ev.p].name} 已经五连击倒`, 'flame'); break;
      case 'lead': this._lead(ev.who, match); break;
      case 'timeWarn': this.call(ev.left === 60 ? '还剩 1 分钟' : `还剩 ${ev.left} 秒`, null, ev.left <= 10 ? 'hot' : ''); break;
      case 'overtime': this.call('加时赛：下一次领先就赢', 'flame', 'hot', 3); break;
      case 'start': this.goT = t; break;
      case 'end': this._learned(); this.step = -1; show(this.E.steps, false); this.call(match.mode === 'team' ? (ev.winner < 0 ? '平局' : `${TEAMS[ev.winner].name}获胜`) : ev.winner === 0 ? '你赢了' : `${P[ev.winner].name} 赢了`, 'crown', ev.winner === (match.mode === 'team' ? me.team : 0) ? 'hot' : '', 4); break;
      case 'collectStart': if (ev.p === 0) this.lastCollect = t; break;
      case 'collectFail': if (ev.p === 0) this.tell(ev.reason === 'full' ? `背包满了，最多装 ${SNOW.max} 份` : '这里没有雪，去雪地或雪堆', 1.8, 'warn'); break;
      case 'needSnow': if (ev.p === 0) this.tell(['还差 ', h('b', { class: 'num' }, Math.ceil(ev.need)), ` 份雪才能升级成${WEAPONS[me.tier + 1].name}`], 1.8, 'warn'); break;
      case 'upgrade': if (ev.p === 0) { this.call(`升级成${WEAPONS[ev.tier].name}`, WEAPON_ICON[ev.tier], 'gold', 1.8); this.upFlash = t; } break;
      case 'upgradeCancel': if (ev.p === 0) this.tell('升级被打断了', 1.6, 'warn'); break;
      case 'dry': if (ev.p === 0) this.tell('没雪装填了，先收雪或徒手扔', 2, 'warn'); break;
      case 'pickup': if (ev.p === 0) this.tell({ cocoa: ev.shield ? `热可可：体温满了，护盾加 ${ev.shield}` : `热可可：体温加 ${PICKUPS.cocoa.heal}`, bag: '捡到一包雪', snow: `礼物：${PICKUPS.gift.snow} 份雪`, speed: `礼物：加速 ${PICKUPS.gift.speedTime} 秒`, shield: `礼物：护盾 ${PICKUPS.gift.shield}` }[ev.effect] || '捡到补给', 1.8, 'good'); break;
      case 'pickupFull': if (ev.p === 0) this.tell(ev.kind === 'bag' ? `背包满了，最多装 ${SNOW.max} 份` : '体温和护盾都满了，先留着', 1.8, 'warn'); break;
      case 'shieldBreak': if (ev.p === 0) this.tell('护盾碎了', 1.2, 'warn'); break;
      default:
    }
  }
  _lead(who, match) {
    if (match.mode === 'team') { if (match.teamScore[0] + match.teamScore[1] > 1) this.call(`${TEAMS[who].name}领先`, TEAM_ICON[who], who === this.me.team ? 'gold' : ''); } else if (who === 0) this.call('你现在是第一', 'crown', 'gold'); else if (this.leadWas === 0) this.call(`${match.players[who].name} 反超了你`, 'crown');
    this.leadWas = who;
  }
  _dead(a, slot, self) {
    const E = this.E, me = this.me; this.deadOn = true;
    E.deadT.replaceChildren(...(self ? ['你把自己炸成了雪人'] : [this._name(a), ' 用', ico(WEAPON_ICON[slot], 'w'), '把你打成了雪人']));
    put(E.deadS, me.tier > 0 ? `重新上场时带${WEAPONS[me.tier].name}` : '重新上场后先收雪，再升级'); show(E.dead, true);
  }

  // ---------- 每帧 ----------
  update(dt, view, match) {
    const me = view.me; if (!me || match !== this.match) return;
    const E = this.E, t = this.t += dt, playing = match.state === 'playing';
    this.plates.update(t, match, me, view, this.W, this.H);
    this.reticle.update(t, me, view, playing);
    this.map.update(dt, match, me, this.plates.seen, t);
    show(E.blocked, view.aim.blocked && me.alive);
    this.aiming = view.ads > 0.5; this._bars(t, me, match);
    if (E.count._v || match.state === 'countdown' || t - (this.goT ?? -9) < 1.1) this._count(t, match);
    if (this.deadOn) put(E.deadN, Math.max(1, Math.ceil(me.respawnAt - match.time)));
    // 播报队列
    if (this.callT > 0) { this.callT -= dt; if (this.callT <= 0) show(E.call, false); } else if (this.calls.length) { const c = this.calls.shift(); E.call.className = `callout ${c.tone}`; E.call._c = null; E.call.replaceChildren(...(c.iconName ? [ico(c.iconName, WEAPON_ICON.includes(c.iconName) ? 'w' : '')] : []), h('span', null, c.text)); show(E.call, true); E.call.getAnimations?.().forEach((a) => { a.currentTime = 0; }); this.callT = this.calls.length ? Math.min(1.2, c.secs) : c.secs; }
    // 计分板
    if (view.scores !== this.boardOn) { this.boardOn = view.scores; show(E.board, view.scores); this.boardT = 0; }
    if (view.scores && (this.boardT -= dt) <= 0) { this.boardT = 0.5; E.board.replaceChildren(...rankTable(match, '比分')); }
    this.slow += dt; if (this.slow > 0.1) { this.slow = 0; this._slow(t, me, match, view, playing); }
  }

  _bars(t, me, match) {
    const E = this.E, hp = Math.ceil(me.hp), low = me.alive && me.hp < 35;
    put(E.hpN, hp); sty(E.hpFill, 'transform', `translateX(${(-(1 - me.hp / PLAYER.hp) * 100).toFixed(1)}%)`); sty(E.shield, 'transform', `scaleX(${(me.shield / PICKUPS.gift.shield).toFixed(3)})`);
    cls(E.hp, 'low', low); cls(E.hp, 'jolt', t - (this.jolt ?? -9) < 0.18);
    const v = me.snow / SNOW.max, next = me.tier < 3 ? WEAPONS[me.tier + 1] : null; put(E.snowN, Math.floor(me.snow)); sty(E.snowFill, 'transform', `translateX(${(-(1 - v) * 100).toFixed(1)}%)`);
    const can = match.canUpgrade(me); cls(E.snow, 'ready', can); cls(E.snow, 'taking', me.collecting); cls(E.tUp, 'ready', can); cls(E.tCol, 'busy', me.collecting); cls(E.tAim, 'lit', this.aiming);
    if (next) { sty(E.flag, 'left', `${((next.cost / SNOW.max) * 100).toFixed(2)}%`); cls(E.flag, 'flip', next.cost > SNOW.max * 0.8); seticon(E.flagIco, WEAPON_ICON[me.tier + 1]); put(E.goalA, can ? '可以升级成' : '再收'); put(E.goalN, can ? '' : Math.max(1, Math.ceil(next.cost - me.snow))); put(E.goalB, can ? next.name : `升级${next.name}`); } else { put(E.goalA, '最高级，雪留作弹药'); put(E.goalN, ''); put(E.goalB, ''); }
    show(E.flag, !!next);
    // 武器
    const w = WEAPONS[me.slot];
    for (let i = 0; i < 4; i++) { const s = E.slots[i]; cls(s.e, 'own', i <= me.tier); cls(s.e, 'cur', i === Math.min(me.slot, me.tier)); cls(s.e, 'soon', i === me.tier + 1); cls(s.e, 'empty', i > 0 && i <= me.tier && me.mag[i] === 0); put(s.am, i > 0 && i <= me.tier ? me.mag[i] : ''); }
    put(E.wname, w.name); put(E.mag, me.slot ? me.mag[me.slot] : '不限'); put(E.magMax, me.slot ? `/${w.mag}` : ''); show(E.resBox, me.slot > 0); if (me.slot) put(E.res, Math.floor(me.snow / w.snowPerRound));
    cls(E.ammo, 'hand', !me.slot); cls(E.ammo, 'dry', me.slot > 0 && me.mag[me.slot] <= w.mag * 0.2 && !me.reloading); const rel = me.reloading > 0; cls(E.ammo, 'loading', rel); cls(E.tRel, 'busy', rel); if (rel) sty(E.relBar, 'transform', `scaleX(${(1 - me.reloading / w.reload).toFixed(2)})`);
    const up = me.upgrading > 0; show(E.upping, up); if (up) sty(E.upBar, 'transform', `scaleX(${(1 - me.upgrading / SNOW.upgradeTime).toFixed(2)})`);
    show(E.up, can && !up && match.state === 'playing'); if (can) { seticon(E.upIco, WEAPON_ICON[me.tier + 1]); put(E.upName, next.name); }
  }

  _count(t, match) {
    const E = this.E, go = t - (this.goT ?? -9) < 0.9 && match.state === 'playing', on = match.state === 'countdown' || go; show(E.count, on); if (!on) return;
    const n = go ? '开打' : String(Math.max(1, Math.ceil(match.countdown))); if (E.countN._t !== n) { put(E.countN, n); cls(E.count, 'go', go); E.count.getAnimations?.({ subtree: true }).forEach((a) => { a.currentTime = 0; }); }
  }

  /** 10 Hz：比分、提示、状态文字 */
  _slow(t, me, match, view, playing) {
    const E = this.E, team = match.mode === 'team', T = match.rules.target;
    put(E.time, fmtTime(match.timeLeft)); cls(E.score, 'late', match.timeLeft <= 30 || match.overtime);
    let a, b;
    if (team) { a = match.teamScore[me.team]; b = match.teamScore[1 - me.team]; } else {
      const r = match.ranking(), i = r.indexOf(me), o = r[0] === me ? r[1] : r[0]; a = me.stats.ko; b = o.stats.ko; put(E.mine.s, `你第 ${i + 1}`); put(E.theirs.s, o.name); cls(E.score, 'first', i === 0 && a > 0); seticon(E.mine.i, i === 0 && a > 0 ? 'crown' : 'star'); seticon(E.theirs.i, i === 0 && a > 0 ? 'star' : 'crown');
    }
    put(E.mine.n, a); put(E.theirs.n, b); sty(E.mine.bar, 'transform', `scaleX(${Math.min(1, a / T).toFixed(3)})`); sty(E.theirs.bar, 'transform', `scaleX(${Math.min(1, b / T).toFixed(3)})`);
    // 体温状态
    let st = '', si = 'flame';
    if (me.alive && me.hp < PLAYER.hp) { if (me.nearFire) st = '篝火回暖'; else if (match.time - me.hurtAt > PLAYER.regenDelay) st = '正在回暖'; else if (me.hp < 35) { st = '快冻僵了'; si = 'temp'; } } else if (me.shield > 0) { st = '有护盾'; si = 'shield'; }
    put(E.hpTxt, st); seticon(E.hpIco, si); show(E.hpState, !!st); cls(E.hp, 'warming', st === '篝火回暖' || st === '正在回暖');
    E.hp.setAttribute('aria-label', `体温 ${Math.ceil(me.hp / 5) * 5}`); E.snow.setAttribute('aria-label', `雪量 ${Math.floor(me.snow / 5) * 5}`);
    const sp = me.speedUntil - match.time, gd = me.protectUntil - match.time; show(E.speed.e, sp > 0); if (sp > 0) put(E.speed.n, Math.ceil(sp)); show(E.guard.e, gd > 0); if (gd > 0) put(E.guard.n, Math.ceil(gd));
    show(E.nearBox, this.map.nearest >= 0 && me.snow < SNOW.max); put(E.near, `${Math.round(this.map.nearest)} 米`);
    show(E.turn, inputMode() === 'touch' && this.H > this.W && this.W < 560 && (this.turnT = (this.turnT || 0) + 0.1) < 12);
    show(E.tFire2, this.settings.leftFire);
    this._tutor(t, me, match, playing); this._hint(t, me, match, view, playing);
    if (me.collecting) this.lastCollect = t;
  }

  _hint(t, me, match, view, playing) {
    const E = this.E, m = inputMode(); let sig = '', tone = '', make = null;
    if (this.note && t < this.note.until) { if (this.noteOn !== this.note) { this.noteOn = this.note; this.hintSig = ''; } sig = 'note'; tone = this.note.tone; const n = this.note.node; make = () => (Array.isArray(n) ? n : [n]); } else if (!me.alive || !playing) sig = ''; else if (m === 'kbm' && !document.pointerLockElement && !this.ui.noLockHint) { sig = 'lock'; make = () => [ico('mouseL'), '点一下画面，用鼠标转视角']; } else if (me.collecting) { const pile = me.collectPile >= 0; sig = `c${pile}`; make = () => [ico('collect'), pile ? '正在铲雪堆，很快' : '正在收雪，雪堆会更快']; } else if (me.upgrading > 0) sig = ''; else if (me.hp < 35) { sig = 'cold'; tone = 'warn'; make = () => ['体温太低，去篝火或喝热可可']; } else if (me.snow < SNOW.max && this.step !== 0) {
      const src = match.collectSource(me), calm = match.time - me.hurtAt > 3 && match.time - (me.shotAt ?? -9) > 2.5;
      if (src && src.pile) { sig = 'pile'; make = () => ['按住 ', key('collect'), ' 铲雪堆']; } else if (src && calm && me.tier < 3 && !match.canUpgrade(me) && t - this.lastCollect > 5) { sig = 'ground'; make = () => ['按住 ', key('collect'), ' 收雪']; }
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
      const text = [['站在雪地里按住 ', key('collect'), '，攒够 ', h('b', { class: 'num' }, need), ' 份雪'], ['雪够了，按一下 ', key('upgrade'), ' 换成雪球手枪'], ['准星对准对手，按住 ', key('fire'), ' 打中 3 次'], ['学会了！雪也是弹药，冷了就去篝火旁']][this.step];
      E.stepBar = h('i'); const pips = [];
      ['收雪', '升级', '开打'].forEach((n, i) => { if (i) pips.push(ico('next')); pips.push(h('span', { class: i < this.step ? 'done' : i === this.step ? 'now' : '' }, h('i', null, i < this.step ? ico('check') : i + 1), n)); });
      E.steps.replaceChildren(h('div', { class: 'pips' }, pips), h('p', null, text), h('div', { class: 'step-bar' }, E.stepBar));
    }
    sty(E.stepBar, 'transform', `scaleX(${v.toFixed(3)})`);
  }
  /** 引导学完或打完第一局后不再出现 */
  _learned() { if (!this.settings.seenHelp) { this.settings.seenHelp = true; saveSettings(this.settings); } }
}

const BAUBLE = '<svg viewBox="0 0 200 224" aria-hidden="true"><path fill="none" stroke="#e3ae4c" stroke-width="5" d="M100 22c-14-10-10-20 0-20s14 10 0 20z"/><path fill="#8a5a16" d="M82 22h36v18H82z"/><path fill="#e3ae4c" d="M82 20h36v14H82z"/><circle cx="100" cy="128" r="92" fill="#7c121b"/><circle cx="100" cy="124" r="92" fill="#f6ecd6"/><circle cx="100" cy="124" r="86" fill="#c8262e"/><path fill="none" stroke="#f6ecd6" stroke-width="4" stroke-dasharray="9 7" d="M17 98c40 18 126 18 166 0M17 150c40 18 126 18 166 0"/></svg>';
