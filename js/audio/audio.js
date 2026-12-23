// 音乐与音效（WebAudio 合成）。【临时占位，由“特效与声音”负责人重写】
export class GameAudio {
  constructor(settings) { this.settings = settings; }
  /** 首次用户手势时调用，可重复调用 */
  unlock() {}
  /** 音量设置变化 */
  applySettings() {}
  /** 'menu' | 'match' | 'overtime' | 'results' | null */
  music(track) {}
  /** 界面音：'click' | 'hover' | 'open' | 'close' | 'start' */
  ui(name) {}
  pause(on) {}
  onEvent(ev, match, view) {}
  update(dt, view, match) {}
}
