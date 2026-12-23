// 菜单、HUD、小地图、结算。【临时占位，由“界面”负责人重写】
export class UI {
  constructor(root, settings, hooks) { this.root = root; this.settings = settings; this.hooks = hooks; this.el = document.createElement('div'); this.el.style.cssText = 'position:fixed;left:12px;top:12px;color:#fff;font:16px sans-serif;white-space:pre'; root.append(this.el); this.btn = document.createElement('button'); this.btn.textContent = '开始'; this.btn.style.cssText = 'position:fixed;left:50%;bottom:20%;font-size:24px'; this.btn.onclick = () => hooks.start({ mode: settings.mode, difficulty: settings.difficulty }); root.append(this.btn); }
  progress(v, text) { this.el.textContent = `${text} ${Math.round(v * 100)}%`; }
  show(screen, data) { this.screen = screen; this.btn.hidden = screen === 'hud' || screen === 'loading'; this.btn.textContent = screen === 'pause' ? '继续' : '开始'; this.btn.onclick = () => (screen === 'pause' ? this.hooks.resume() : this.hooks.start({ mode: this.settings.mode, difficulty: this.settings.difficulty })); }
  bindMatch(match, layout) {}
  setInputMode(mode) {}
  onEvent(ev, match, view) {}
  update(dt, view, match) { if (match && view.me) { const p = view.me; this.el.textContent = `体温 ${p.hp | 0}  雪量 ${p.snow | 0}  等级 ${p.tier}  弹药 ${p.mag[p.slot]}\n${Math.ceil(match.timeLeft)}s  ${match.teamScore}`; } }
}
