// 输入：键鼠 / 触屏 / 手柄 → 统一的动作状态。
// 触屏按钮由界面放置，只要带 data-act 属性即可：
//   shop | ready | item:道具（无尽抵御） | fire | jump | collect | reload | upgrade | aim（切换） | view（高位视角） | pause | scores（按住） | slot:0..3、slot:6
// 摇杆：#stick（底盘）与 #stickKnob（摇杆帽）；左半屏任意处按下时底盘移动到手指位置。
import { SLOT_NADE } from '../config.js';
import { ITEM_IDS } from '../data/siege.js';
import { clamp } from '../core/util.js';

/** 无尽抵御的道具键，顺序同 ITEM_IDS */
const ITEM_KEYS = ['Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus'];

const KEYS = {
  KeyW: 'f', ArrowUp: 'f', KeyS: 'b', ArrowDown: 'b', KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r',
  Space: 'jump', KeyE: 'collect', KeyR: 'reload', KeyF: 'upgrade', KeyQ: 'upgrade', Tab: 'scores',
};

export class Input {
  constructor(canvas, settings) {
    this.canvas = canvas; this.settings = settings;
    this.enabled = false;
    this.mode = matchMedia('(pointer: coarse)').matches ? 'touch' : 'kbm';
    this.held = new Set();         // 键盘/鼠标按住
    this.touchHeld = new Map();    // pointerId -> act
    this.look = { x: 0, y: 0 };    // 本帧累计视角增量（弧度，未乘瞄准减速）
    this.stick = { x: 0, y: 0 };
    this.slotReq = -1; this.wheel = 0;
    this.edge = 0;                 // 鼠标没锁定时，停在屏幕左右边缘持续转动：-1（左）到 1（右）
    this.aimToggle = false;
    this.scores = false; /** 滚轮轮换的武器，由 main.js 提供 @type {(p:any)=>number[]} */ this.slots = (p) => Array.from({ length: p.tier + 1 }, (_, i) => i);
    this.pad = { mx: 0, my: 0, lx: 0, ly: 0, b: {} };
    this._tapUp = 0;
    /** @type {(why?:string)=>void} */ this.onPause = () => {};
    /** @type {(mode:string)=>void} */ this.onMode = () => {};
    /** 联机的圣诞特供：有卡可选时 picking 为真，Z X C 或十字键左上右选第几张 @type {(i:number)=>void} */ this.onPick = () => {}; this.picking = false;
    /** 无尽抵御（siege 为真时）：shop | ready | item | close。free：商店开着，鼠标放开；placing：正在摆陷阱，Esc 先取消摆放 @type {(name:string,v?:string)=>void} */ this.onAct = () => {}; this.siege = this.free = this.placing = false;
    this._bind();
  }

  setMode(m) { if (m !== this.mode) { this.mode = m; if (m !== 'kbm') this._free(); this.onMode(m); } }

  enable(on) {
    this.enabled = on;
    this.held.clear(); this.touchHeld.clear(); this.stick.x = this.stick.y = 0; this.look.x = this.look.y = 0; this.slotReq = -1; this.aimToggle = false; this.scores = false;
    this._stickId = this._lookId = undefined; this._knob(0, 0, false);
    this._free(); this._wantLock = false;
    document.querySelectorAll('[data-act].on').forEach((e) => e.classList.remove('on'));
    if (!on && document.pointerLockElement) document.exitPointerLock();
  }

  /** 锁定鼠标；锁不上也能转视角（见 mousemove），所以失败不用另外处理 */
  lock(retry = false) {
    if (this.mode !== 'kbm' || document.pointerLockElement === this.canvas || !this.canvas.requestPointerLock) return;
    if (this._esc) { this._wantLock = true; return; }   // Esc 还按着时锁上，火狐会随即解锁并弹出暂停
    this._retrying = retry; this._byClick = false;
    try { const r = this.canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch { /* 不支持时直接跟随鼠标 */ }
  }

  /** 忘掉没锁定时记下的鼠标位置，下一次移动重新起算 */
  _free() { this._mx = this._my = undefined; this.edge = 0; }

  _bind() {
    const w = window, c = this.canvas;
    w.addEventListener('keydown', (e) => { if (e.code === 'Escape') this._esc = true; }, true);
    w.addEventListener('keyup', (e) => { if (e.code !== 'Escape') return; this._esc = false; if (this._wantLock) { this._wantLock = false; if (this.enabled && !this.free) this.lock(); } }, true);
    w.addEventListener('keydown', (e) => {
      if (!this.enabled || (e.code === 'Escape' && e.defaultPrevented)) return;   // 暂停菜单已经用这次 Esc 返回了游戏
      const tag = /** @type {HTMLElement} */ (e.target)?.tagName; if (tag === 'INPUT' || tag === 'SELECT') return;
      if (e.code === 'Escape' && (this.free || this.placing)) { e.preventDefault(); if (!e.repeat) this.onAct('close'); return; }
      if (this.siege && !e.repeat) { const i = ITEM_KEYS.indexOf(e.code); if (e.code === 'KeyB') this.onAct('shop'); else if (e.code === 'KeyN') this.onAct('ready'); else if (i >= 0) this.onAct('item', ITEM_IDS[i]); }
      if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat) this.onPause('key'); return; }
      const k = KEYS[e.code];
      if (k) { e.preventDefault(); this.held.add(k); this.setMode('kbm'); if (k === 'collect' && !e.repeat) this.colTap = true; }
      if (e.code === 'KeyT' && !e.repeat) this.emoteReq = true;
      if (e.code === 'KeyV' && !e.repeat) this.viewReq = true;
      if (this.picking && !e.repeat && /^Key[ZXC]$/.test(e.code)) { this.setMode('kbm'); this.onPick('ZXC'.indexOf(e.code[3])); }
      if (/^Digit[1-4]$/.test(e.code)) this.slotReq = +e.code[5] - 1;
      if (e.code === 'Digit5') this.slotReq = SLOT_NADE;
    });
    w.addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) this.held.delete(k); });
    w.addEventListener('blur', () => { this.held.clear(); this._free(); this._esc = this._wantLock = false; });
    c.addEventListener('mousedown', (e) => {
      if (!this.enabled || this._recentTouch()) return;
      this._esc = false; this.setMode('kbm'); if (this.free) { this.onAct('close'); return; }   // 点商店外面就关上
      if (document.pointerLockElement !== c) { this.lock(); this._byClick = true; this._drag = true; if (c.requestPointerLock && !this._noLock) return; }
      if (e.button === 0) { this.held.add('fire'); this.fireTap = true; } if (e.button === 2) this.held.add('aim');
    });
    w.addEventListener('mouseup', (e) => { this._drag = false; if (e.button === 0) this.held.delete('fire'); if (e.button === 2) this.held.delete('aim'); });
    w.addEventListener('mousemove', (e) => {
      if (!this.enabled || this._recentTouch()) return this._free();
      if (document.pointerLockElement === c) return this._turn(e.movementX, e.movementY);
      // 没锁定（浏览器拒绝、不支持，或还没点过画面）：不用按键，鼠标在画面上移动就转视角
      if (this.free || (e.target !== c && !this._drag)) return this._free();
      if (this._mx !== undefined) this._turn(e.clientX - this._mx, e.clientY - this._my);
      this._mx = e.clientX; this._my = e.clientY;
      const z = Math.max(48, innerWidth * 0.08);
      this.edge = clamp((e.clientX - (innerWidth - z)) / z, 0, 1) - clamp((z - e.clientX) / z, 0, 1);
    });
    document.addEventListener('mouseout', (e) => { if (!e.relatedTarget) this._free(); });   // 鼠标移出窗口
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { if (this.enabled) { e.preventDefault(); this.wheel += Math.sign(e.deltaY); } }, { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this._free();
      if (document.pointerLockElement === c) { this._locked = true; this._noLock = false; }
      else if (this._locked) { this._locked = false; if (this.enabled && this.mode === 'kbm' && !this.free) this.onPause(this.placing ? 'key' : 'unlock'); }
    });
    document.addEventListener('pointerlockerror', () => {
      if (this._byClick) this._noLock = true;   // 点了画面还锁不上：之后的点击照常开火
      // Chrome 在按 Esc 解锁后约 1 秒内拒绝重新锁定（点“继续”太快就会碰上）：点击的授权还在，过一会儿补锁一次
      if (!this._retrying && navigator.userActivation?.isActive) setTimeout(() => { if (this.enabled && !this.free) this.lock(true); }, 1300);
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.enabled) this.onPause('hidden'); });

    // 触屏与 Apple Pencil：用 Pointer 事件（部分 iOS Safari 的 TouchList 不可遍历，不能依赖 touch 事件）
    const on = (type, phase) => w.addEventListener(type, (e) => { if (this.enabled && e.pointerType !== 'mouse') this._pointer(e, phase); }, { passive: false, capture: true });
    on('pointerdown', 0); on('pointermove', 1); on('pointerup', 2); on('pointercancel', 2);
    // 只负责拦下长按选字、双击放大、边缘滚动等系统手势
    for (const type of ['touchstart', 'touchmove', 'touchend']) document.addEventListener(type, (e) => { if (this.enabled && !this._plain(e.target) && e.cancelable) e.preventDefault(); }, { passive: false });
    // 鼠标点击带 data-act 的按钮（桌面上也能点）
    document.addEventListener('mousedown', (e) => {
      if (!this.enabled || this._recentTouch()) return;
      const act = this._act(e.target); if (!act) return;
      e.preventDefault(); this._press('m', act); w.addEventListener('mouseup', () => this._release('m'), { once: true });
    });
  }

  /** 鼠标移动了这么多像素 */
  _turn(dx, dy) {
    const k = 0.0021 * this.settings.sens;
    this.look.x -= clamp(dx, -400, 400) * k; this.look.y -= clamp(dy, -400, 400) * k * (this.settings.invertY ? -1 : 1);
  }

  _recentTouch() { return performance.now() - (this._lastTouch || -1e9) < 700; }
  _act(t) { const el = t && t.closest ? t.closest('[data-act]') : null; return el ? { el, act: el.dataset.act } : null; }

  /** 自定义布局里按键可能重叠：取圆心离手指最近的那个，而不是盖在上面的那个 */
  _near(a, x, y) {
    if (!a || !a.el.dataset.pad) return a; let best = a, bd = Infinity;
    for (const el of a.el.closest('.hud')?.querySelectorAll('[data-act][data-pad]') || []) {
      const r = el.getBoundingClientRect(); if (!r.width || x < r.left || x > r.right || y < r.top || y > r.bottom) continue;
      const d = Math.hypot(x - r.left - r.width / 2, y - r.top - r.height / 2) / r.width; if (d < bd) { bd = d; best = { el, act: el.dataset.act }; }
    }
    return best;
  }

  _press(id, a) {
    a.el.classList.add('on');
    this.touchHeld.set(id, a);
    if (a.act.startsWith('slot:')) this.slotReq = +a.act.slice(5);
    else if (a.act === 'pause') this.onPause('button');
    else if (a.act === 'aim') { this.aimToggle = !this.aimToggle; this.aimTap = true; }
    else if (a.act === 'emote') this.emoteReq = true;
    else if (a.act === 'view') this.viewReq = true;
    else if (a.act === 'fire') this.fireTap = true;
    else if (a.act === 'collect') this.colTap = true;
    else if (a.act === 'shop' || a.act === 'ready') this.onAct(a.act); else if (a.act.startsWith('item:')) this.onAct('item', a.act.slice(5));
  }

  _release(id) { const a = this.touchHeld.get(id); if (a) { a.el.classList.remove('on'); this.touchHeld.delete(id); } }

  /** 普通控件（非游戏按键）：交给浏览器默认处理 */
  _plain(t) { return !!(t && t.closest && t.closest('button:not([data-act]),input,select,a,[data-ui]')); }

  _pointer(e, phase) {
    const id = e.pointerId, x = e.clientX, y = e.clientY;
    this._lastTouch = performance.now();
    if (phase === 0) {
      if (this._plain(e.target)) return;
      // 系统手势可能吞掉抬起事件；新的首个触点到来时清掉残留状态
      if (e.isPrimary) { for (const k of [...this.touchHeld.keys()]) this._release(k); this._stickId = this._lookId = undefined; this.stick.x = this.stick.y = 0; }
      this.setMode('touch');
      const a = this._near(this._act(e.target), x, y);
      if (a) { this._press(id, a); a.x = x; a.y = y; }
      else if (this._stickZone(x) && this._stickId === undefined) { this._stickId = id; this._sx = x; this._sy = y; this._knob(0, 0, true); }
      else if (this._lookId === undefined) { this._lookId = id; this._lx = x; this._ly = y; }
    } else if (phase === 1) {
      if (id === this._stickId) {
        const R = this._radius(); let dx = x - this._sx, dy = y - this._sy; const l = Math.hypot(dx, dy);
        if (l > R * 1.25) { const q = 1 - (R * 1.25) / l; this._sx += dx * q; this._sy += dy * q; dx = x - this._sx; dy = y - this._sy; }
        const n = Math.hypot(dx, dy) || 1, m = clamp((n / R - 0.12) / 0.7, 0, 1);
        this.stick.x = (dx / n) * m; this.stick.y = (dy / n) * m; this._knob(dx, dy, true);
      } else if (id === this._lookId) { this._lookBy(x - this._lx, y - this._ly); this._lx = x; this._ly = y; }
      else { const a = this.touchHeld.get(id); if (a && a.act === 'fire') { this._lookBy(x - a.x, y - a.y); a.x = x; a.y = y; } }
    } else {
      if (id === this._stickId) { this._stickId = undefined; this.stick.x = this.stick.y = 0; this._knob(0, 0, false); }
      if (id === this._lookId) this._lookId = undefined;
      this._release(id);
    }
  }

  _lookBy(dx, dy) {
    // 以屏幕短边归一，手机与平板手感一致
    const k = (2.6 / Math.min(innerWidth, innerHeight)) * this.settings.touchSens;
    const sp = Math.hypot(dx, dy), acc = 1 + Math.min(0.8, sp / 60);
    this.look.x -= dx * k * acc; this.look.y -= dy * k * 0.8 * acc * (this.settings.invertY ? -1 : 1);
  }

  /** 摇杆感应区：底盘在哪半边，哪半边（42% 宽）就归摇杆；其余空白处转视角 */
  _stickZone(x) { const s = document.getElementById('stick'), r = s && s.offsetWidth ? s.getBoundingClientRect() : null; return r && r.left + r.width / 2 > innerWidth / 2 ? x > innerWidth * 0.58 : x < innerWidth * 0.42; }

  _radius() { const s = document.getElementById('stick'); return s ? Math.max(30, s.offsetWidth * 0.42) : 56; }
  _knob(dx, dy, on) {
    const s = document.getElementById('stick'), k = document.getElementById('stickKnob');
    if (!s || !k) return;
    const R = this._radius(), l = Math.hypot(dx, dy), q = l > R ? R / l : 1;
    k.style.transform = `translate(${dx * q}px, ${dy * q}px)`;
    s.classList.toggle('on', on);
    if (on) { s.style.left = `${this._sx}px`; s.style.top = `${this._sy}px`; s.style.bottom = 'auto'; } else { s.style.left = s.style.top = s.style.bottom = ''; }
  }

  _pollPad(dt) {
    const g = navigator.getGamepads ? [...navigator.getGamepads()].find((p) => p && p.connected && p.mapping === 'standard') : null;
    const P = this.pad; if (!g) { P.on = false; P.mx = P.my = 0; P.b = {}; return; }
    const dz = (x, y) => { const l = Math.hypot(x, y); if (l < 0.16) return [0, 0]; const q = Math.min(1, (l - 0.16) / 0.8) / l; return [x * q, y * q]; };
    const [mx, my] = dz(g.axes[0], g.axes[1]), [lx, ly] = dz(g.axes[2], g.axes[3]);
    const b = (i) => !!(g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.4));
    if (mx || my || lx || ly || g.buttons.some((x) => x.pressed)) this.setMode('pad');
    P.on = true; P.mx = mx; P.my = my;
    const curve = (v) => v * (0.35 + 0.65 * Math.abs(v)), k = 3.4 * this.settings.sens * dt;
    this.look.x -= curve(lx) * k; this.look.y -= curve(ly) * k * 0.7 * (this.settings.invertY ? -1 : 1);
    const prev = P.b, now = { fire: b(7), aim: b(6), jump: b(0), collect: b(2) || b(4), reload: b(1), upgrade: b(3), next: b(5) || b(15), prev: b(14), pause: b(9), scores: b(8) };
    if (this.siege) { const t = (i) => b(i) && !P.s?.[i]; if (t(10)) this.onAct('shop'); else if (this.free) { for (const [i, d] of [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right'], [0, 'ok']]) if (t(i)) this.onAct('nav', d); if (t(1)) this.onAct('close'); now.jump = now.reload = now.next = now.prev = now.emote = false; } else if (t(13)) this.onAct('ready'); P.s = [...g.buttons].map((_, i) => b(i)); }   // 按下左摇杆开商店，十字键下准备；商店里十字键选、A 确认、B 关
    if (this.picking) { [14, 12, 15].forEach((k, i) => { if (b(k) && !P.d?.[i]) this.onPick(i); }); now.prev = false; now.next = b(5); }   // 十字键借给选卡，换枪还能用 RB
    P.d = [14, 12, 15].map(b);
    if (now.next && !prev.next) this.wheel++; if (now.prev && !prev.prev) this.wheel--;
    if (now.pause && !prev.pause) this.onPause('pad');
    if (b(12) && !prev.emote && !this.picking && !this.free) this.emoteReq = true; now.emote = b(12); if (b(11) && !prev.view) this.viewReq = true; now.view = b(11);
    P.b = now;
  }

  _is(act) { if (this.held.has(act) || this.pad.b[act]) return true; for (const a of this.touchHeld.values()) if (a.act === act) return true; return false; }

  /** 每帧调用一次；返回动作。视角增量用 takeLook() 取走 */
  poll(dt, player) {
    if (!this.enabled) return { mx: 0, mz: 0, fire: false, aim: false, jump: false, collect: false, reload: false, upgrade: false, slot: -1 };
    this._pollPad(dt);
    if (this.edge && !this.free && document.pointerLockElement !== this.canvas) this.look.x -= this.edge * 2.4 * this.settings.sens * dt;
    let mx = this.stick.x + this.pad.mx, mz = -this.stick.y - this.pad.my;
    if (this.held.has('r')) mx += 1; if (this.held.has('l')) mx -= 1; if (this.held.has('f')) mz += 1; if (this.held.has('b')) mz -= 1;
    const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
    let slot = this.slotReq; this.slotReq = -1; const emote = !!this.emoteReq; this.emoteReq = false; const view = !!this.viewReq; this.viewReq = false; const aimTap = !!this.aimTap, fireTap = !!this.fireTap, colTap = !!this.colTap; this.aimTap = this.fireTap = this.colTap = false;   // aimTap：触屏点了一下瞄准键（捣蛋鬼用来飞扑）
    if (this.wheel && player) { const own = this.slots(player), n = own.length; slot = own[(((own.indexOf(player.slot) + Math.sign(this.wheel)) % n) + n) % n]; } this.wheel = 0;
    this.scores = this._is('scores');
    return { mx, mz, fire: this._is('fire'), aim: this._is('aim') || this.aimToggle, aimHold: aimTap || this._is('aim'), fireTap, colTap, jump: this._is('jump'), collect: this._is('collect'), reload: this._is('reload'), upgrade: this._is('upgrade'), slot, emote, view };
  }

  takeLook() { const x = this.look.x, y = this.look.y; this.look.x = this.look.y = 0; return { x, y }; }
}
