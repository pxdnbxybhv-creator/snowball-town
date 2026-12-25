// 界面总控：载入页、大厅、HUD、暂停、结算之间的切换；对话框焦点；手柄操作菜单。
import { h, setKeys, show } from './dom.js';
import { installPaper } from './paper.js';
import { buildLoading, buildMenu, buildHelp, buildSettings, buildPause, buildResults } from './menu.js';
import { Hud } from './hud.js';
import { buildPadEdit, placePads } from './padedit.js';
import { buildCloset } from './wardrobe.js';
import { buildPick } from './xmas.js';
import { buildRoom } from './room.js';
import { HomeScreen } from './home.js';
import { LAYOUT } from '../map/layout.js';
import { BOT_NAMES, BOT_NAMES_EN } from '../config.js';
import { L, lang, setLang } from '../core/i18n.js';

const FOCUS = 'button:not([disabled]),input:not([disabled]),select,[href]';

export class UI {
  /** hooks: start({mode,difficulty}) resume() quit() rematch() skin(id) settings() sound(name) */
  constructor(root, settings, hooks) {
    this.root = root; this.settings = settings; this.hooks = hooks; this.screen = ''; this.stack = []; settings.leftFire ??= true;
    installPaper(); document.getElementById('boot')?.remove(); root.classList.add('ui');
    this.loading = buildLoading(); this.hud = new Hud(this); this.menu = buildMenu(this); this.pauseBox = buildPause(this); this.home = new HomeScreen(this);
    this.layers = h('div', { class: 'overlays' });
    root.append(this.loading.el, this.menu.el, this.hud.el, this.home.el, this.layers, this.home.notes); show(this.menu.el, false); show(this.hud.el, false);
    this.setInputMode('kbm'); this.applyPads();
    addEventListener('resize', () => this._resize()); addEventListener('orientationchange', () => setTimeout(() => this._resize(), 260));
    addEventListener('keydown', (e) => this._key(e)); addEventListener('keyup', (e) => this.stack[this.stack.length - 1]?.ctl?.up?.(e)); addEventListener('pointerdown', () => root.classList.remove('padnav', 'keynav'), true);
    document.addEventListener('pointerlockerror', () => { this.lockFails = (this.lockFails || 0) + 1; if (this.lockFails > 2) this.noLockHint = true; });
    document.addEventListener('pointerlockchange', () => { if (document.pointerLockElement) { this.lockFails = 0; this.noLockHint = false; } });   // 锁上过就说明只是一时被拒
    this.view0 = ''; this.shift = { x: 0, y: 0, z: 1 };
    document.fonts?.addEventListener?.('loadingdone', () => { this.view0 = ''; });   // 字体到位后面板高度会变，重算画面平移
  }
  sound(n) { this.hooks.sound(n); }
  save() { clearTimeout(this._sv); this._sv = setTimeout(() => this.hooks.settings(), 200); }
  /** 设置改动立即生效；拖动音量时合并 */
  apply() { clearTimeout(this._ap); this._ap = 0; this.hooks.settings(); }
  applySoon() { if (!this._ap) this._ap = setTimeout(() => this.apply(), 120); }

  /** 自定义按键布局写到战斗界面上；转屏、改布局、重建 HUD 后都要重来 */
  applyPads() { placePads(this.hud.el, this.settings.pads); show(this.hud.E.tFire2, this.settings.leftFire); }

  /** 切换语言：原地重建大厅、暂停、HUD，不重新载入；对局照常，打开着的对话框原样重开 */
  setLanguage(v) {
    if (v === lang()) return;
    setLang(v); this.settings.lang = v; this.apply();
    const q = new URLSearchParams(location.search);   // 网址里指定过语言的话去掉，不然刷新又变回去
    if (q.has('lang')) { q.delete('lang'); try { history.replaceState(null, '', location.pathname + (q.size ? `?${q}` : '') + location.hash); } catch { /* 忽略 */ } }
    const open = this.stack.map((s) => ({ name: s.name, a: s.a, y: s.el.querySelector('.dlg-body')?.scrollTop || 0 })), was = document.activeElement?.closest?.('.tongue') ? 'tongue' : '';
    for (const s of this.stack) s.el.remove(); this.stack = [];
    const swap = (old, el) => { el.hidden = old.hidden; el._v = old._v; old.replaceWith(el); };
    const menu = buildMenu(this), hud = new Hud(this), m = this.hud.match;
    if (m) { const from = L(BOT_NAMES_EN, BOT_NAMES), to = L(BOT_NAMES, BOT_NAMES_EN); for (const p of m.players) { const i = from.indexOf(p.name); if (p.id === 0) { if (!this.settings.name) p.name = L('你', 'You'); } else if (i >= 0) p.name = to[i]; } }
    swap(this.menu.el, menu.el); this.menu = menu; hud.adopt(this.hud); swap(this.hud.el, hud.el); this.hud = hud; this.pauseBox = buildPause(this); this.home.rebuild();
    if (this.pick) this.pickPerk(this.pick.data, this.pick.done);
    this.setInputMode(this.mode); this.applyPads(); this.hud.resize(); this.view0 = '';
    for (const o of open) { const d = o.name === 'pause' ? { el: this.pauseBox.el } : this._dialog(o.name, o.a); this._push(o.name, d.el, d, o.a); const e = this.stack[this.stack.length - 1].el; e.classList.add('still'); const b = e.querySelector('.dlg-body'); if (b) b.scrollTop = o.y; }
    if (open.length) this._focus(this.stack[this.stack.length - 1].el.querySelector('input[name=set-lang]:checked')); else if (was) this._focus(this.menu.tongue);
    this._inert();
  }

  progress(v, text) { this.loading.set(v, text); }

  /** 'loading' | 'menu' | 'hud' | 'pause' | 'results' | 'home' */
  show(screen, data) {
    const was = this.screen; this.screen = screen; this.root.dataset.screen = screen; this.closeAll();
    if (screen !== 'loading' && was === 'loading') { const e = this.loading.el; e.classList.add('gone'); setTimeout(() => e.remove(), 700); }
    if (screen !== 'hud' && screen !== 'pause') this.closePerk();
    show(this.menu.el, screen === 'menu'); show(this.hud.el, screen === 'hud' || screen === 'pause'); show(this.home.el, screen === 'home');
    if (this.results) { this.results.el.remove(); this.results = null; }
    if (screen === 'results') { this.results = buildResults(this, data); this.root.insertBefore(this.results.el, this.layers); this._focus(this.results.focus); }
    if (screen === 'pause') { this.pauseBox.reset(); this._push('pause', this.pauseBox.el); this.sound('open'); }
    if (screen === 'menu') { this.menu.sync(); this.menu.hub?.changed(); this._focus(this.menu.start); }
    if (screen === 'hud') { document.activeElement?.blur?.(); this.hud.resize(); }
    if (screen === 'home') { document.activeElement?.blur?.(); this.home.opened(); }
    this.view0 = ''; this.settle = 2;   // 等相机真正换到大厅/领奖台机位再算平移
  }

  // ---------- 对话框 ----------
  _dialog(name, a) { return name.startsWith('hm-') ? this.home.panel(name, ...(a || [])) : name === 'pads' ? buildPadEdit(this) : name === 'room' ? buildRoom(this) : name === 'closet' ? buildCloset(this, ...a) : { el: name === 'help' ? buildHelp(this) : buildSettings(this) }; }
  /** 'help' | 'settings' | 'pads'（自定义按键）| 'closet'（衣柜；参数为页签 wear/ach 与部位）| 'hm-…'（家园的面板，见 js/ui/home-panels.js） */
  open(name, ...a) { if (this.stack.some((s) => s.name === name)) return; this.sound('open'); const d = this._dialog(name, a); this._push(name, d.el, d, a); d.draw?.(); d.open?.(); }
  /** 好友房间；房间状态变化时由 js/net/online.js 调用 roomChanged */
  openRoom() { this.open('room'); }
  hubChanged() { this.menu.hub?.changed(); }
  roomChanged() { this.stack.find((s) => s.name === 'room')?.ctl?.changed(); }
  toCloset(slot) { this.hooks.quit(); this.open('closet', 'wear', slot); }
  // ---------- 圣诞特供：选卡（不进对话框栈，暂停菜单能盖在上面） ----------
  pickPerk(data, done) {
    this.closePerk(); const p = this.pick = { ...buildPick(this, data, done), data, done }; this.root.insertBefore(p.el, this.layers); this._inert();
    if (this.mode !== 'touch') setTimeout(() => { if (this.pick === p && !this.stack.length) this._focus(p.cards[0]); }, 360);   // 过了防误触时间再给焦点，免得按着空格就选了
  }
  closePerk() { if (this.pick) { this.pick.el.remove(); this.pick = null; this._inert(); } }
  close(name) { const i = this.stack.findIndex((s) => s.name === name); if (i < 0) return; const s = this.stack.splice(i, 1)[0]; s.el.remove(); s.ctl?.closed?.(); this.sound('close'); this._inert(); this._focus(s.back); }
  closeAll() { for (const s of this.stack) { s.el.remove(); s.ctl?.closed?.(); } this.stack = []; this._inert(); }
  _push(name, el, ctl, a) { if (this.stack.some((s) => s.name === name)) return; this.stack.push({ name, el, ctl, a, back: document.activeElement }); this.layers.append(el); this._inert(); this._focus((!/^hm-(?!gate|check|game)/.test(name) && el.querySelector('.btn')) || el.querySelector('.x')); }   // 家园里会花金币的面板先把焦点放在关闭上
  _inert() { const top = this.stack.length; for (const e of [this.menu.el, this.hud.el, this.home.el, this.results?.el, this.pick?.el]) if (e) e.inert = top > 0; if (this.pick) this.hud.el.inert = true; this.root.classList.toggle('picking', !!this.pick); this.stack.forEach((s, i) => { s.el.inert = i < top - 1; }); const n = this.stack[top - 1]?.name; this.root.classList.toggle('editing', n === 'pads'); this.dressing = n === 'closet'; this.root.classList.toggle('dressing', this.dressing); }
  _focus(e) { if (e && e.isConnected && this.mode !== 'touch') e.focus({ preventScroll: true }); }

  _key(e) {
    if (e.code === 'Tab' || e.code.startsWith('Arrow') || e.code === 'Enter' || e.code === 'Space') this.root.classList.add('keynav');
    if (this.pick && !this.stack.length) {
      const c = this.pick.cards, n = /^(?:Digit|Numpad)([1-3])$/.exec(e.code), i = c.indexOf(document.activeElement);
      if (n && !e.repeat) this.pick.take(+n[1] - 1); else if (e.code === 'Escape' && !e.repeat) this.hooks.pause?.(); else if (/^Arrow|^Tab$/.test(e.code)) { e.preventDefault(); const d = /Left|Up/.test(e.code) || e.shiftKey ? -1 : 1; c[i < 0 ? 0 : (i + d + c.length) % c.length].focus(); }
      return;
    }
    if (this.screen === 'hud' || this.screen === 'loading') return;
    this.root.classList.remove('padnav');
    if (this.stack[this.stack.length - 1]?.ctl?.key?.(e)) return; if (this.screen === 'home' && !this.stack.length) { this.home.key(e); return; }
    if (e.code === 'Escape' && !e.repeat) this.back(e);
    // 对话框内循环 Tab
    if (e.code === 'Tab' && this.stack.length) { const l = this._focusables(), i = l.indexOf(document.activeElement); if (l.length && ((e.shiftKey && i <= 0) || (!e.shiftKey && i === l.length - 1))) { e.preventDefault(); l[e.shiftKey ? l.length - 1 : 0].focus(); } }
  }
  back(e) { const top = this.stack[this.stack.length - 1]; if (!top) return; e?.preventDefault?.(); if (top.name === 'pause') { this.sound('close'); this.hooks.resume(); } else if (top.name === 'room') top.ctl.quit(); else this.close(top.name); }
  _focusables() { if (this.pick && !this.stack.length) return this.pick.cards; const r = this.stack.length ? this.stack[this.stack.length - 1].el : this.results?.el || (this.screen === 'home' ? this.home.el : this.menu.el); return [...r.querySelectorAll(FOCUS)].filter((x) => x.offsetParent !== null && !(x.type === 'radio' && !x.checked)); }

  /** 手柄操作菜单：方向键/左摇杆移动焦点，A 确定，B 返回 */
  _pad(dt = 0) {
    const g = navigator.getGamepads ? [...navigator.getGamepads()].find((p) => p && p.connected) : null; if (!g) { this.pb = null; this.home.stick(null); return; }
    const walk = this.screen === 'home' && !this.stack.length; this.home.stick(walk ? g : null, dt);   // 在小屋里左摇杆是走路，换焦点只用十字键
    const b = (i) => !!g.buttons[i]?.pressed, ax = walk ? 0 : g.axes[0] || 0, ay = walk ? 0 : g.axes[1] || 0;
    const now = { u: b(12) || ay < -0.6, d: b(13) || ay > 0.6, l: b(14) || ax < -0.6, r: b(15) || ax > 0.6, a: b(0), b: b(1), s: b(9) }, p = this.pb || now; this.pb = now;
    const hit = (k) => now[k] && !p[k]; if (!Object.keys(now).some(hit)) return;
    this.root.classList.add('padnav', 'keynav');
    const l = this._focusables(), cur = document.activeElement, i = l.indexOf(cur);
    if (hit('u') || hit('d')) l[(i + (hit('d') ? 1 : -1) + l.length) % l.length]?.focus();
    else if (hit('l') || hit('r')) {
      const s = hit('r') ? 1 : -1;
      if (cur?.type === 'range') { cur.value = +cur.value + s * cur.step; cur.dispatchEvent(new Event('input')); cur.dispatchEvent(new Event('change')); } else if (cur?.type === 'radio') { const rs = [...cur.closest('fieldset,[role=radiogroup]').querySelectorAll('input[type=radio]')], n = rs[(rs.indexOf(cur) + s + rs.length) % rs.length]; n.focus(); n.click(); } else l[(i + s + l.length) % l.length]?.focus();
    } else if (hit('a')) { if (i < 0) l[0]?.focus(); else cur.click(); } else if (hit('s') && this.pick && !this.stack.length) this.hooks.pause?.(); else if (hit('b') || (hit('s') && this.screen === 'pause')) this.back();
  }

  fullscreen() {
    const d = /** @type {any} */ (document), e = /** @type {any} */ (d.documentElement); this.sound('click');
    if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); return; }
    const lock = () => { if (this.mode === 'touch') /** @type {any} */ (screen.orientation)?.lock?.('landscape')?.catch?.(() => {}); };
    try { const r = (e.requestFullscreen || e.webkitRequestFullscreen).call(e, { navigationUI: 'hide' }); if (r?.then) r.then(lock, () => {}); } catch { /* 不允许全屏时忽略 */ }
  }

  // ---------- 对局 ----------
  bindMatch(match, layout) { const c = this._cam; if (c?.view?.enabled) c.clearViewOffset(); this.view0 = ''; this.hud.bind(match, layout); }
  setInputMode(mode) { this.mode = mode; this.root.dataset.input = mode; setKeys(this.root, mode); this.hud.stepSig = this.hud.hintSig = this.hud.x.stepSig = ''; }
  onEvent(ev, match, view) { this.hud.onEvent(ev, match, view); }
  /** 对局中刚达成的成就 */
  achieved(list) { this.hud.achieved(list); }

  /** 大厅与领奖台：平移（必要时缩小）画面，让主体落在面板之外的空白处；只在尺寸或界面变化时计算 */
  _frame(view) {
    const cam = view.camera, W = innerWidth, H = innerHeight; if (!cam || !W || !H) return; this._cam = cam; if (this.settle-- > 0) return;
    const res = this.screen === 'results', sig = `${this.screen}|${W}|${H}`;
    // 衣柜有自己的机位：平移量平滑收回到零，关上后再平滑放回去
    if (this.dressing || this._ease > 0) {
      const g = this.dressing ? this.wearing === 'feet' && W < H ? [-0.09, -0.034, 1.18] : [0, 0, 1] :   // 竖屏看鞋：退远一点，脚露在面板上方
        this._goalSig === sig ? this._goal : null, v = cam.view;
      if (g) {
        const k = 1 - Math.exp(-6 * view.dt), z = v?.enabled ? [v.offsetX / W, v.offsetY / H, v.width / W] : [0, 0, 1], n = z.map((a, i) => a + (g[i] - a) * k);
        this._ease = this.dressing ? 1.6 : this._ease - view.dt; if (this._ease <= 0) n.splice(0, 3, ...g);
        cam.setViewOffset(W, H, n[0] * W, n[1] * H, n[2] * W, n[2] * H); return;
      }
      if (cam.view?.enabled) cam.clearViewOffset(); this.view0 = ''; if ((this._ease -= view.dt) > 0) return;   // 在衣柜里转过屏：等镜头回到大厅机位再重算
    }
    if (sig === this.view0 && cam.view?.enabled) return;
    const box = (q) => (res ? this.results.el : this.menu.el).querySelector(q)?.getBoundingClientRect();
    const card = box(res ? '.res-sheet' : '.menu-card'); if (!card || !card.width) return; this.view0 = sig;
    (res ? this.results.el : this.menu.el).style.setProperty('--card', `${Math.round(card.height)}px`);
    const spot = res ? LAYOUT.podium : LAYOUT.lobby, side = W > H, low = box(res ? '.honours' : '.wardrobe'), high = box(res ? '.res-title' : '.menu-logo');
    // 空白区域
    let x0 = 0, x1 = W, y0 = 0, y1 = H;
    if (side) { if (card.left < W * 0.3) x0 = card.right; else x1 = card.left; if (low?.height) y1 = low.top; if (res) y0 = high.bottom; } else { y1 = card.top; y0 = high.bottom; if (low?.height) { if (low.top + low.bottom > y0 + y1) y1 = low.top; else y0 = low.bottom; } }
    if (cam.view?.enabled) cam.clearViewOffset();
    const P = cam.projectionMatrix.elements, V = cam.matrixWorldInverse.elements, gy = spot.y ?? 0;
    const proj = (x, y, z) => { const a = V[0] * x + V[4] * y + V[8] * z + V[12], b = V[1] * x + V[5] * y + V[9] * z + V[13], c = V[2] * x + V[6] * y + V[10] * z + V[14]; return [((P[0] * a + P[8] * c) / -c * 0.5 + 0.5) * W, (0.5 - (P[5] * b + P[9] * c) / -c * 0.5) * H, P[0] * W * 0.5 / -c]; };
    const foot = proj(spot.x, gy - 0.1, spot.z), head = proj(spot.x, gy + (res ? 2.6 : 1.95), spot.z), ppm = foot[2];
    const wide = (res ? (this.results.el.classList.contains('is-team') ? 7.4 : 4.6) : 1.6) * ppm, tall = foot[1] - head[1];
    const k = Math.min(1.9, Math.max(1, wide / (x1 - x0 - 16), tall / (y1 - y0 - 12)));
    let tx = (x0 + x1) / 2 + (res || !side ? 0 : (x1 - x0) * 0.07); if (!res && side && low) tx = Math.min(tx, W - 18 - low.width / 2);   // 换装牌不贴屏幕边
    const ty = Math.min((foot[1] - H / 2) / k + H / 2, y1 - 8);
    this._goal = [(foot[0] - tx * k) / W, (foot[1] - ty * k) / H, k]; this._goalSig = sig; cam.setViewOffset(W, H, this._goal[0] * W, this._goal[1] * H, W * k, H * k);
    if (!res) this.menu.el.style.setProperty('--char', `${Math.round(tx)}px`);
  }

  update(dt, view, match) {
    if (this.screen === 'hud' && match) { if (this.pick) this._pad(); this.hud.update(dt, view, match); }
    else if (this.screen === 'home') { this._pad(dt); this.home.update(); }
    else if (this.screen !== 'loading') { if (!match) this._frame(view); this._pad(); }
  }
  _resize() { this.view0 = ''; this.applyPads(); this.hud.resize(); this.home.drawerH = 0; this.stack[this.stack.length - 1]?.ctl?.draw?.(); }
}
