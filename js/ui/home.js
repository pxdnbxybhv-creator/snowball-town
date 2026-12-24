// 家园画面：走动和点选的手势层、门牌、底部菜单、装修抽屉、名字牌、通知。对话框在 js/ui/home-panels.js，小游戏在 js/ui/games.js。
import './icons-home.js';
import { h, ico, put, show, cls } from './dom.js';
import { btn } from './menu.js';
import { ITEM, CATS, CAPS, FURNITURE } from '../data/furniture.js';
import { PET, FOODS, fullness, loveLevel } from '../data/pets.js';
import { EMOTES } from '../data/home.js';
import { L, nameOf } from '../core/i18n.js';
import { buildPanel, whyText, copyUid, hearts } from './home-panels.js';
import { chime } from './games.js';

const KEYS = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
const ACT = { wave: 'wave', cheer: 'cheer', emo: 'smile' }, EMO = () => ({ wave: L('挥手', 'Wave'), cheer: L('欢呼', 'Cheer'), emo: L('做表情', 'Make a face') });
const typing = () => /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');

export class HomeScreen {
  constructor(ui) {
    this.ui = ui; this.H = ui.hooks.house; this.down = new Set(); this.padK = { x: 0, z: 0 }; this.pet = ''; this.cat = 'seat'; this.wait = ''; this.coins = -1;
    this.notes = h('div', { class: 'hm-notes hm', 'aria-live': 'polite' }); this.build();
    addEventListener('keyup', (e) => this.down.delete(e.code)); addEventListener('blur', () => this.down.clear());
  }
  get v() { return this.H.view; }
  get me() { return this.H.me; }
  /** 换语言时原地重建 */
  rebuild() { const old = this.el; this.build(); this.el.hidden = old.hidden; this.el._v = old._v; old.replaceWith(this.el); if (this.v?.edit) this.drawEdit(); }

  build() {
    const pad = this.pad = h('div', { class: 'hm-pad', role: 'application', 'aria-label': L('小屋。用方向键走动，按 E 使用面前的家具', 'Your home. Walk with the arrow keys, press E to use what is in front of you') }), at = (f) => (e) => { if (this.v?.on) f(e); };
    pad.addEventListener('pointerdown', at((e) => { document.activeElement?.blur?.(); try { pad.setPointerCapture(e.pointerId); } catch { /* 忽略 */ } this.v.down(e.pointerId, e.clientX, e.clientY); })); pad.addEventListener('pointermove', at((e) => this.v.move(e.pointerId, e.clientX, e.clientY)));
    pad.addEventListener('pointerup', at((e) => this.v.up(e.pointerId))); pad.addEventListener('pointercancel', at((e) => this.v.up(e.pointerId, true))); pad.addEventListener('contextmenu', (e) => e.preventDefault());
    pad.addEventListener('wheel', at((e) => { e.preventDefault(); this.v.zoom(Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.003)); }), { passive: false });
    this.tags = h('div', { class: 'hm-tags', 'aria-hidden': 'true' }); this.tag = new Map();
    // 门牌
    this.name = h('b'); this.uid = h('button', { type: 'button', class: 'hm-uid', onclick: () => copyUid(this) }); this.crowd = h('div', { class: 'hm-crowd' });
    this.plate = h('div', { class: 'hm-plate' }, ico('door'), h('div', null, this.name, this.uid));
    this.purse = h('b', { class: 'num' }); this.coinEl = h('div', { class: 'hm-coins', role: 'status' }, ico('coin'), this.purse); this.coins = -1;
    const round = (i, t, f, c = '') => h('button', { type: 'button', class: `hm-round ${c}`, 'aria-label': t, title: t, onclick: f }, ico(i));
    this.top = h('div', { class: 'hm-top' }, this.coinEl, round('gear', L('设置', 'Settings'), () => this.ui.open('settings')), btn('pine slim hm-exit', L('回大厅', 'Lobby'), 'home', () => { this.ui.sound('close'); this.H.exit(); }));
    // 底部菜单
    const item = (k, i, t, f) => { const n = h('i', { class: 'hm-dot', hidden: true }), b = h('button', { type: 'button', class: `hm-item is-${k}`, onclick: () => { this.ui.sound('click'); f(); } }, ico(i), h('span', null, t), n); b.dot = n; return b; }, O = (n) => () => this.ui.open(n);
    this.items = { check: item('check', 'day', L('签到', 'Check in'), O('hm-check')), edit: item('edit', 'brush', L('装修', 'Decorate'), () => this.edit()), shop: item('shop', 'shop', L('商店', 'Shop'), O('hm-shop')), pets: item('pets', 'paw', L('宠物', 'Pets'), O('hm-pets')), friends: item('friends', 'mates', L('好友', 'Friends'), O('hm-friends')), mail: item('mail', 'mail', L('信箱', 'Mail'), O('hm-mail')), gift: item('gift', 'gift', L('送礼', 'Send a gift'), () => this.ui.open('hm-gift', this.H.here?.host.uid)), back: item('back', 'door', L('回我家', 'My home'), () => this.visit('')) };
    this.dock = h('nav', { class: 'hm-dock', 'aria-label': L('家园', 'Home') }, Object.values(this.items));
    const E = EMO(); this.emos = h('div', { class: 'hm-emos', role: 'group', 'aria-label': L('表情动作', 'Emotes') }, EMOTES.map((e) => round(ACT[e], E[e], () => this.H.emote(e))));
    this.act = h('button', { type: 'button', class: 'btn red hm-act', hidden: true, onclick: () => this.v?.useNear() }, h('kbd', { class: 'key hm-e' }, 'E'), h('span')); this.petbar = h('div', { class: 'hm-petbar', role: 'group', hidden: true });
    this.msgs = h('div', { class: 'hm-msgs', role: 'status' });
    this.walkUi = h('div', { class: 'hm-walk' }, this.dock, this.emos, this.act, this.petbar);
    // 装修
    this.tabs = h('div', { class: 'hm-tabs', role: 'tablist', 'aria-label': L('家具分类', 'Furniture types') }); this.strip = h('div', { class: 'hm-strip' }); this.count = h('span', { class: 'hm-count' }); this.selName = h('b');
    const tool = (i, t, f, k) => h('button', { type: 'button', class: 'hm-tool', 'aria-label': t, title: k ? `${t} (${k})` : t, onclick: f }, ico(i), h('span', null, t)); this.turns = [tool('turnL', L('左转', 'Left'), () => this.v.rotate(1), 'Q'), tool('turnR', L('右转', 'Right'), () => this.v.rotate(-1), 'R')];
    this.tools = h('div', { class: 'hm-tools', role: 'group', 'aria-label': L('选中的家具', 'Selected furniture'), hidden: true }, this.selName, this.turns, tool('box', L('收起', 'Put away'), () => this.putAway(), 'Del'));
    this.keep = btn('red slim', L('保存', 'Save'), 'check', () => this.save()); this.drop = btn('pine slim', L('取消', 'Cancel'), null, () => this.cancel());
    this.editUi = h('div', { class: 'hm-edit', hidden: true }, h('div', { class: 'hm-bar' }, h('div', null, h('b', null, L('布置小屋', 'Decorating')), this.count), this.drop, this.keep), this.tools, h('div', { class: 'hm-drawer sheet' }, this.tabs, this.strip));
    this.coverText = h('p', { role: 'status' }); this.cover = h('div', { class: 'hm-cover' }, h('div', { class: 'spin' }, ico('flake')), this.coverText, btn('pine', L('回大厅', 'Lobby'), 'home', () => this.H.exit()));
    this.el = h('section', { class: 'screen home hm', hidden: true }, pad, this.tags, this.plate, this.crowd, this.top, this.walkUi, this.editUi, this.msgs, this.cover); this.changed();
  }

  // ---------- 进出 ----------
  /** 切到家园画面后先盖着门，等服务器把屋子发来 */
  opened() { this.pet = ''; this.down.clear(); this.moving(); this.changed(); }
  moving() { this.busyAt = performance.now(); this.coverText.textContent = L('正在开门…', 'Opening the door…'); this.cover.classList.remove('gone'); this.cover.inert = false; this._mode(); }
  arrived() {
    const H = this.H, w = H.here; this.cover.classList.add('gone'); this.cover.inert = true; this.offline(false); this.pet = ''; for (const t of this.tag.values()) t.el.remove(); this.tag.clear();
    put(this.name, w.mine ? L('我的家', 'My home') : L(`${w.host.name}的家`, `${w.host.name}’s home`)); this.changed(); this._mode(); if (H.view.edit) this.drawEdit();
    if (w.mine && this.want) { const id = this.want; this.want = ''; this.place(id); }
    if (w.mine && !this.hinted) { this.hinted = true; this.say(this.ui.mode === 'touch' ? L('点地板走过去，拖动屏幕转镜头，双指缩放。', 'Tap the floor to walk, drag to look around, pinch to zoom.') : L('点地板或按 WASD 走动，按 E 使用家具，拖动画面转镜头。', 'Click the floor or use WASD to walk, E to use furniture, drag to look around.'), 'smile', 7000); }
  }
  /** 去串门；uid 为空是回自己家。装修没保存时先不走 */
  async visit(uid) {
    if (this.H.dirty) { this.say(L('先保存或取消布置，再出门。', 'Save or cancel your changes first.'), 'brush'); return; } this.ui.closeAll(); const S = this.H.game.state;
    if (S === 'home') { this.H.go(uid); return; } if (S === 'match') return; if (this.H.game.online.active || S === 'results') this.ui.hooks.quit(); this.ui.open('hm-gate', uid);
  }
  /** 主人关了门、满员、被请出来或屋子没了 */
  ended(why) {
    const T = { shut: L('主人这会儿没开门，要先收到邀请或敲门。', 'The door is closed. Ask for an invite or knock first.'), full: L('客人已经满了，过一会儿再来吧。', 'The house is full. Try again later.'), kick: L('主人要休息了，下次再来玩吧。', 'The host is wrapping up. See you next time.'), gone: L('找不到这间屋子了。', 'That home is gone.'), moved: L('你在另一个页面进了屋，这一页先回大厅。', 'You went home in another tab, so this one is back in the lobby.') };
    this.toast({ icon: 'door', text: T[why] || T.gone, life: 6000 }); if (this.H.game.state !== 'home') return; this.ui.closeAll(); if (why === 'moved') this.H.exit(); else this.H.go('');
  }
  cut(moved) { if (moved) { this.toast({ icon: 'door', text: L('家园在别的页面打开了，这一页先回大厅。', 'Your home is open in another tab, so this one is back in the lobby.'), life: 6000 }); this.H.exit(); return; } this.offline(true); }
  offline(on) { if (!on) { this.offEl?.remove(); this.offEl = null; return; } if (this.offEl) return; this.offEl = h('p', { class: 'hm-off' }, ico('flake'), L('连接断了，正在重连…', 'Connection lost. Reconnecting…')); this.msgs.prepend(this.offEl); }
  said(d) {
    const T = { off: L(`${d.name}现在不在线。`, `${d.name} is offline right now.`), asked: L(`邀请已经发给${d.name}，等对方过来。`, `Invite sent to ${d.name}.`), knocked: L(`敲过${d.name}的门了，对方同意后你会自动进屋。`, `You knocked on ${d.name}’s door. You’ll walk in once they say yes.`), nope: L(`${d.name}这会儿不方便。`, `${d.name} can’t have guests right now.`), slow: L('敲得太快了，等一会儿再试。', 'Too many knocks. Wait a little.') }; this.say(T[d.k] || '', 'door', 5000);
  }

  // ---------- 提示 ----------
  /** 一行小字，过几秒自己消失；不在家园画面时改用通知条 */
  say(text, icon = '', life = 3600) { if (!text) return; if (this.ui.screen !== 'home' || this.ui.stack.length) { this.toast({ icon: icon || 'check', text, life }); return; } const e = h('p', { class: 'hm-say' }, icon && ico(icon), h('span', null, text)); while (this.msgs.querySelectorAll('.hm-say').length > 2) this.msgs.querySelector('.hm-say').remove(); this.msgs.append(e); setTimeout(() => e.remove(), life); }
  why(r) { this.ui.sound('close'); this.say(whyText(r.why), 'flake'); }
  /** 带按钮的通知条；key 相同的只留最新一条 */
  toast({ key = '', icon, text, acts = [], life = 8000 }) {
    if (key) this.notes.querySelector(`[data-k="${CSS.escape(key)}"]`)?.remove(); while (this.notes.children.length > 3) this.notes.firstChild.remove(); const off = () => { clearTimeout(t); e.remove(); }, e = h('div', { class: 'hm-note', 'data-k': key }, ico(icon), h('p', null, text), acts.map(([label, f, red]) => btn(`${red ? 'red' : 'pine'} slim`, label, null, () => { off(); f(); })), h('button', { type: 'button', class: 'x', 'aria-label': L('关闭', 'Close'), onclick: () => off() }, ico('close'))), t = setTimeout(() => off(), life); this.notes.append(e); this.ui.sound(acts.length ? 'perkopen' : 'open');
  }
  note(n) {
    const who = n.name || n.from?.name, go = (p) => () => this.ui.open(p), S = this.H.link;
    if (n.k === 'ask') this.toast({ key: 'ask', icon: 'mates', text: L(`${who}想加你为好友。`, `${who} wants to be friends.`), acts: [[L('去看看', 'View'), go('hm-friends'), true]], life: 12000 });
    else if (n.k === 'friend') this.toast({ icon: 'mates', text: L(`你和${who}成为好友了。`, `You and ${who} are now friends.`) });
    else if (n.k === 'gift') this.toast({ key: 'gift', icon: 'gift', text: L(`${who}送了你一份礼物。`, `${who} sent you a gift.`), acts: [[L('去信箱', 'Open mail'), go('hm-mail'), true]], life: 12000 });
    else if (n.k === 'pay') { if (n.n) this.toast({ icon: 'coin', text: L(`对局奖励：${n.n} 金币。`, `Match reward: ${n.n} coins.`) }); }
    else if (n.k === 'invite') this.toast({ key: `i${n.from.uid}`, icon: 'door', text: L(`${who}邀请你去做客。`, `${who} invites you over.`), acts: [[L('现在去', 'Go'), () => this.visit(n.from.uid), true]], life: 60000 });
    else if (n.k === 'knock') this.toast({ key: `k${n.from.uid}`, icon: 'door', text: L(`${who}敲门，想来你家做客。`, `${who} is knocking and wants to visit.`), acts: [[L('请进', 'Let in'), () => S.send({ t: 'admit', uid: n.from.uid, yes: true }), true], [L('不方便', 'Not now'), () => S.send({ t: 'admit', uid: n.from.uid, yes: false })]], life: 60000 });
  }
  /** 结算页上的金币一栏 */
  paid(p) { const e = this.ui.results?.coins; if (e) { e.hidden = false; e.replaceChildren(ico('coin'), h('span', null, p.n ? L(`获得 ${p.n} 金币`, `Earned ${p.n} coins`) : L('今天的对局金币已经拿满', 'You’ve hit today’s match coin limit'))); if (p.n) this.ui.sound('unlock'); } }

  // ---------- 资料变了 ----------
  changed() {
    const M = this.me, w = this.H.here; if (M) { put(this.uid, `UID ${M.uid}`); if (M.coins !== this.coins) { if (this.coins >= 0 && M.coins > this.coins) { this.coinEl.classList.remove('up'); void this.coinEl.offsetWidth; this.coinEl.classList.add('up'); } this.coins = M.coins; put(this.purse, String(M.coins)); } }
    const D = (k, on, n) => { const d = this.items[k].dot; show(d, on); put(d, n ? String(n) : ''); }; if (M) { D('check', !M.check.done); D('friends', M.asks.length, M.asks.length); D('mail', M.mail.length, M.mail.length); D('pets', M.pets.some((p) => p.out && fullness({ f: p.f, t: this.H.link.at }, this.H.link.now()) < 30)); } this.ui.menu?.home?.(M ? !M.check.done || M.asks.length || M.mail.length : false);
    for (const s of this.ui.stack || []) s.ctl?.home?.(); if (w && !w.mine && M && !M.friends.some((f) => f.uid === w.host.uid)) show(this.items.gift, false); if (this.pet) this.drawPet(); if (this.v?.edit) this.drawStrip();
  }
  _mode() { const w = this.H.here, mine = !!w?.mine, ed = !!this.v?.edit, I = this.items; for (const k of ['edit', 'shop', 'pets']) show(I[k], mine || !w); show(I.gift, !!w && !mine); show(I.back, !!w && !mine); show(I.check, mine || !w); show(this.walkUi, !ed); show(this.editUi, ed); show(this.uid, mine); this.el.classList.toggle('is-edit', ed); this.el.classList.toggle('is-guest', !!w && !mine); }

  // ---------- 小屋里发生的事 ----------
  ev(n, d) {
    if (n === 'pet') { this.pet = d; this.pat(); } else if (n === 'folk') this.ui.open('hm-card', d); else if (n === 'far') this.say(L('那边走不过去。', 'You can’t get there.'), 'door', 1800); else if (n === 'busy') this.say(L('已经有人在用了。', 'Someone is using it.'), 'sofa', 2200);
    else if (n === 'bad') { this.ui.sound('close'); this.say(d === 'door' ? L('要给门口留出路。', 'Keep the doorway clear.') : d === 'out' ? L('这里超出房间了。', 'That’s outside the room.') : L('这里放不下，和别的东西挤在一起了。', 'It doesn’t fit there.'), 'box', 2200); }
    else if (n === 'select') this.drawSel(); else if (n === 'change') { this.sure = false; this.drawStrip(); }
  }
  play(g) { this.down.clear(); this.ui.open('hm-game', g); }

  // ---------- 宠物 ----------
  async pat() { const p = this.v.pets.get(this.pet); if (!p) return; this.v.petDo(this.pet, 'joy'); this.pop(p, 'heart'); chime(this.ui, [660, 880], 0.07); this.drawPet(); if (!this.H.mine) return; const id = this.pet, r = await this.H.link.post('pat', { id }); if (r.ok && r.up) this.pop(p, 'plus'); }
  async feed(food) { const id = this.pet, r = await this.H.link.post('feed', { id, food }); if (!r.ok) this.why({ why: r.why === 'full' ? 'fed' : r.why }); else { const p = this.v?.pets.get(id); if (p) this.pop(p, 'heart'); chime(this.ui, [523, 659, 784], 0.08); } }
  drawPet() {
    const p = this.v?.pets.get(this.pet), q = this.me?.pets.find((x) => x.id === this.pet); if (!p) { show(this.petbar, false); return; } const mine = this.H.mine && q, now = this.H.link.now(), f = mine ? Math.round(fullness({ f: q.f, t: this.H.link.at }, now)) : 0, sig = `${this.pet}|${mine}|${f}|${p.n}|${q?.lv}|${this.me?.coins}`; show(this.petbar, true); if (this.petSig === sig) return; this.petSig = sig;
    this.petbar.replaceChildren(h('div', { class: 'hm-pet-t' }, h('b', null, p.n || nameOf(PET[p.k])), mine && hearts(loveLevel(q.lv)), mine && h('span', { class: 'hm-full' }, L(`饱食 ${f}`, `Fullness ${f}`), h('span', { class: 'bar' }, h('i', { style: `transform:scaleX(${f / 100})` })))),
      h('div', { class: 'hm-pet-b' }, h('button', { type: 'button', class: 'hm-tool', onclick: () => this.pat() }, ico('heart'), h('span', null, L('摸摸', 'Pat'))), mine && FOODS.map((x) => h('button', { type: 'button', class: 'hm-tool', 'aria-label': `${nameOf(x)} ${x.price}`, onclick: () => this.feed(x.id) }, ico('bowl'), h('span', null, nameOf(x)), h('small', null, ico('coin'), x.price)))));
  }
  /** 头顶飘起一个小图标 */
  pop(at, icon) { const e = h('span', { class: `hm-pop is-${icon}` }, ico(icon)), q = this.v.project(at.x, 1.0, at.z); if (!q) return; e.style.left = `${q.x + (Math.random() - 0.5) * 30}px`; e.style.top = `${q.y}px`; this.tags.append(e); setTimeout(() => e.remove(), 1100); }

  // ---------- 装修 ----------
  edit() { if (!this.H.mine) return; this.H.startEdit(); this.pet = ''; show(this.petbar, false); this.sure = false; if (!this._cats().some((c) => c[0] === this.cat)) this.cat = this._cats()[0]?.[0] || 'seat'; this._mode(); this.drawEdit(); }
  _done() { this._mode(); this.changed(); }
  _cats() { const own = this.me?.own || {}; return CATS.filter(([c]) => FURNITURE.some((t) => t.cat === c && own[t.id])); }
  drawEdit() { this.drawStrip(true); this.drawSel(); }
  drawSel() { const E = this.v?.edit, k = E ? E.sel : -1, t = k >= 0 ? ITEM[E.list[k].i] : null; show(this.tools, !!t); if (!t) return; put(this.selName, nameOf(t)); for (const b of this.turns) show(b, t.kind !== 'wall'); }
  /** 仓库：数量变了只改数字，分类变了才重建 */
  drawStrip(full = false) {
    const E = this.v?.edit, M = this.me; if (!E || !M) return; const cats = this._cats(), sig = cats.map((c) => c[0]).join() + this.cat + FURNITURE.filter((t) => t.cat === this.cat && M.own[t.id]).map((t) => t.id).join(); put(this.count, L(`已摆 ${E.list.length} / ${CAPS.placed} 件`, `${E.list.length} of ${CAPS.placed} placed`));
    if (full || sig !== this.stripSig) {
      this.stripSig = sig; this.tabs.replaceChildren(...cats.map(([c, a, b]) => h('button', { type: 'button', role: 'tab', 'aria-selected': c === this.cat ? 'true' : 'false', onclick: () => { this.cat = c; this.ui.sound('click'); this.drawStrip(true); } }, L(a, b))), h('button', { type: 'button', class: 'hm-toshop', onclick: () => this.ui.open('hm-shop', this.cat) }, ico('shop'), L('商店', 'Shop')));
      this.cells = FURNITURE.filter((t) => t.cat === this.cat && M.own[t.id]).map((t) => { const n = h('small'), b = h('button', { type: 'button', class: 'hm-cell', onclick: () => this.place(t.id) }, this.H.thumbs.get(t.id), h('span', null, nameOf(t)), n); return { t, n, b }; }); this.strip.replaceChildren(...this.cells.map((c) => c.b)); this.strip.scrollLeft = 0;
    }
    for (const { t, n, b } of this.cells) { const own = t.kind === 'paper' || t.kind === 'plank', on = own && (this.v.paper === t.id || this.v.plank === t.id), left = own ? 1 : this.H.left(t.id); put(n, own ? (on ? L('使用中', 'In use') : L('换上', 'Use')) : L(`剩 ${left} 件`, `${left} left`)); cls(b, 'none', left < 1); cls(b, 'on', on); }
  }
  /** 从仓库拿出来；没在装修就先打开装修 */
  place(id) {
    if (!this.H.mine) return; if (!this.v.edit) this.edit(); const t = ITEM[id], v = this.v; if (t.cat !== this.cat) { this.cat = t.cat; this.drawStrip(true); }
    if (t.kind === 'paper' || t.kind === 'plank') { v.decor({ lay: v.lay, [t.kind]: id }); this.ui.sound('click'); this.drawStrip(); return; }
    if (this.H.left(id) < 1) { this.say(L('这件已经全摆出来了，可以去商店再买。', 'They’re all placed. You can buy more in the shop.'), 'box'); return; } if (v.edit.list.length >= CAPS.placed) { this.say(L(`最多摆 ${CAPS.placed} 件，先收起几件吧。`, `You can place up to ${CAPS.placed}. Put something away first.`), 'box'); return; }
    if (v.take(id)) { this.ui.sound('click'); this.drawSel(); } else this.say(L('屋里找不到空位了，先挪一挪别的家具。', 'No free spot. Move something first.'), 'box');
  }
  putAway() { this.v.putAway(); this.ui.sound('close'); this.drawSel(); }
  async save() { if (this.saving) return; this.saving = true; this.keep.disabled = true; const r = await this.H.save(); this.saving = false; this.keep.disabled = false; if (r.ok) { this.ui.sound('start'); this.say(L('布置保存好了。', 'Your room is saved.'), 'check'); this._done(); return; } this.why({ why: { net: 'keep', out: 'fit', door: 'fit', hit: 'fit' }[r.why] || r.why }); if (r.why === 'rev') this._done(); }
  cancel() { if (this.H.dirty && !this.sure) { this.sure = true; this.say(L('还没有保存。再点一次取消，这次的改动就不要了。', 'Not saved yet. Cancel again to throw away these changes.'), 'brush', 4500); return; } this.H.stopEdit(false); this.ui.sound('close'); this._done(); }

  // ---------- 键盘与手柄 ----------
  key(e) {
    if (typing()) return; const v = this.v, c = e.code; if (!v?.on || !this.cover.classList.contains('gone')) return; const btnOn = document.activeElement?.tagName === 'BUTTON' && (c === 'Enter' || c === 'Space'); if (btnOn || e.ctrlKey || e.metaKey || e.altKey) return;
    if (v.edit) {
      const n = KEYS[c], has = v.edit.sel >= 0; if (has && n) { e.preventDefault(); v.nudge(...n); } else if (n) { e.preventDefault(); v.orbit(-n[0] * 26, n[1] * 20); } else if (e.repeat && c !== 'KeyQ' && c !== 'KeyR') return; else if (has && c === 'KeyQ') v.rotate(1); else if (has && c === 'KeyR') v.rotate(-1); else if (has && (c === 'Delete' || c === 'Backspace')) { e.preventDefault(); this.putAway(); } else if (c === 'Escape') { e.preventDefault(); if (has) v.select(-1); else this.cancel(); } return;
    }
    if (KEYS[c]) { e.preventDefault(); this.down.add(c); document.activeElement?.blur?.(); return; } if (e.repeat) return;
    if (c === 'KeyE' || c === 'Enter' || c === 'Space') { e.preventDefault(); v.useNear(); } else if (/^Digit[1-3]$/.test(c)) this.H.emote(EMOTES[+c[5] - 1]); else if (c === 'KeyQ') v.orbit(60, 0); else if (c === 'KeyR') v.orbit(-60, 0); else if (c === 'Escape' && this.pet) { this.pet = ''; show(this.petbar, false); }
  }
  /** 手柄：左摇杆走，右摇杆转镜头，X 使用；十字键和 A 键照常操作按钮 */
  stick(g, dt) { const d = (x) => (Math.abs(x || 0) < 0.22 ? 0 : x), v = this.v; this.padK.x = d(g?.axes[0]); this.padK.z = d(g?.axes[1]); if (!g || !v?.on) return; const x = d(g.axes[2]), y = d(g.axes[3]); if (x || y) v.orbit(-x * 420 * dt, y * 300 * dt); const X = !!g.buttons[2]?.pressed; if (X && !this.padX && !v.edit) v.useNear(); this.padX = X; }

  // ---------- 每帧 ----------
  update() {
    const v = this.v; if (!v?.on) { if (this.busyAt && performance.now() - this.busyAt > 9000) put(this.coverText, L('服务器还没有回应，正在重试…', 'Still waiting for the server…')); return; }
    const free = !this.ui.stack.length; let x = this.padK.x, z = this.padK.z; if (free) for (const k of this.down) { x += KEYS[k][0]; z += KEYS[k][1]; } v.keys.x = free ? x : 0; v.keys.z = free ? z : 0; const f = v.me; if (v.edit) { this._tags(false); this._tool(); return; } this._tags(true);
    // 面前能用的东西
    const k = v.near, o = k >= 0 ? v.lay[k] : null, t = o && ITEM[o.i]; let text = ''; const np = v.nearPet; if (f && f.s >= 0) text = L('起来', 'Get up'); else if (np && !(t && !np.close)) text = L(`摸摸${np.p.n || nameOf(PET[np.p.k])}`, `Pat ${np.p.n || nameOf(PET[np.p.k])}`); else if (t) text = t.act === 'sit' ? L('坐下', 'Sit') : t.act === 'lie' ? L('躺下', 'Lie down') : t.act === 'light' ? (v.off.has(k) ? L('点亮', 'Light up') : L('熄灭', 'Turn off')) : t.act === 'tune' ? L('换一张唱片', 'Change record') : t.act === 'game' ? L(`玩${nameOf(t)}`, `Play the ${nameOf(t)}`) : '';
    show(this.act, !!text); if (text) put(this.act.lastChild, text); if (this.pet && f) { const p = v.pets.get(this.pet); if (!p || Math.hypot(p.x - f.x, p.z - f.z) > 2.6) { this.pet = ''; show(this.petbar, false); } }
  }
  /** 工具条跟着选中的家具走，不挡住它，也不出屏幕 */
  _tool() { const v = this.v, k = v.edit.sel; if (k < 0) return; const o = v.edit.list[k], t = ITEM[o.i], m = v.items[k].m.position, q = v.project(m.x, m.y + (t.kind === 'wall' ? t.size[1] / 2 : t.size[1]) + 0.15, m.z); if (!q) return; const w = this.tools.offsetWidth || 260, y = Math.max(70, Math.min(q.y - 74, innerHeight - (this.drawerH || (this.drawerH = this.editUi.lastChild.offsetHeight || 160)) - 70)); this.tools.style.transform = `translate(${Math.round(Math.max(8, Math.min(innerWidth - w - 8, q.x - w / 2)))}px,${Math.round(y)}px)`; this.tools.classList.toggle('busy', !!v.drag); }
  /** 名字牌：人一直有，宠物走近了才有 */
  _tags(on) {
    const v = this.v, seen = new Set(), put1 = (key, name, x, y, z, c, emo) => { const q = v.project(x, y, z); if (!q) return; seen.add(key); let T = this.tag.get(key); if (!T) { const bub = h('span', { class: 'hm-bub', hidden: true }), nm = h('b'); T = { el: h('div', { class: `hm-tag ${c}` }, bub, nm), nm, bub }; this.tag.set(key, T); this.tags.append(T.el); } put(T.nm, name); show(T.bub, !!emo); if (emo && T.emo !== emo) { T.emo = emo; T.bub.replaceChildren(ico(ACT[emo] || 'smile')); } T.el.style.transform = `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px) translate(-50%,-100%)`; };
    if (on) { for (const f of v.folk.values()) if (f !== v.me || f.emo) put1(`f${f.id}`, f === v.me ? '' : f.name, f.x, f.s >= 0 ? 1.62 : 1.72, f.z, f === v.me ? 'me' : '', f.emo?.name); const m = v.me; if (m) for (const p of v.pets.values()) if (p.id === this.pet || Math.hypot(p.x - m.x, p.z - m.z) < 1.8) put1(`p${p.id}`, p.n || nameOf(PET[p.k]), p.x, 0.95, p.z, 'pet'); }
    for (const [k, T] of this.tag) if (!seen.has(k)) { T.el.remove(); this.tag.delete(k); }
    const n = [...v.folk.values()].filter((f) => f !== v.me).map((f) => f.id + f.name).join(); if (n !== this.crowdSig) { this.crowdSig = n; this.crowd.replaceChildren(...[...v.folk.values()].filter((f) => f !== v.me).map((f) => h('button', { type: 'button', class: 'hm-guest', onclick: () => this.ui.open('hm-card', f.id) }, h('i', { class: 'sw', style: this.H.swatch(f.skin) }), h('span', null, f.name), f.host && ico('home')))); }
  }
  /** 对话框 */
  panel(name, a) { return buildPanel(this, name, a); }
}
