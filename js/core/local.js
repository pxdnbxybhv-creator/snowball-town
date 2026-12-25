// 浏览器单机局的保护。只能减少页面脚本误用，家园奖励仍由服务器单独判定。
import { Match } from '../sim/game.js';

/** 调试开关仅供本机开发，语言、画质、邀请码等常规参数原样保留。 */
export function playOptions({ hostname, search }) {
  const q = new URLSearchParams(search);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(hostname)) {
    for (const k of ['dbg', 'auto', 'speed', 'skip', 'freeze', 'stay', 'cam']) q.delete(k);
  }
  return q;
}

/** 伤害只在模拟步内结算，暂停、绘制和两帧之间的回调不应产生击倒。 */
export class LocalMatch extends Match {
  #stepping = false;

  constructor(options) {
    super(options);
    if (!this.siege) return;
    const mobs = this.siege.mobs, hurt = mobs.hurt.bind(mobs);
    Object.defineProperty(mobs, 'hurt', {
      value: (q, dmg, cause) => this.#stepping && this.state === 'playing' ? hurt(q, dmg, cause) : 0,
    });
  }

  step(dt) {
    this.#stepping = true;
    try { super.step(dt); } finally { this.#stepping = false; }
  }
}
