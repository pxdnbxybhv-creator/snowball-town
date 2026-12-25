// 联机局只用服务器实际处理过的操作。下列时间均按模拟步计算，不看客户端时钟。
import { TICK } from '../js/config.js';
import { wrapAngle } from '../js/core/util.js';

const SECOND = Math.round(1 / TICK), SAMPLE = Math.round(SECOND / 4), KEEP = 128;
const axis = (v) => v > 0.15 ? 1 : v < -0.15 ? 2 : 0;

export class Participation {
  constructor() {
    this.playable = 0; this.covered = 0; this.until = 0;
    this.readyWave = -1; this.loop = 0;
    this.trace = []; this.keys = 0; this.yaw = 0; this.pitch = 0;
  }

  // 倒计时、倒地、冻结、备战时不统计低参与时长。一次操作最多覆盖之后 12 秒的战斗。
  step() {
    if (this.playable < this.until) this.covered++;
    this.playable++;
  }
  mark() { this.until = this.playable + 12 * SECOND; }
  get sparse() { return this.playable >= 45 * SECOND && this.covered * 3 < this.playable; }

  /** 长按本身只算一次。实际命中、操炮、指挥以及成功的订单由房间另行计入。 */
  input(tick, q, p, siege) {
    const move = axis(q.mx) + 3 * axis(q.mz);
    const keys = move | (q.fire ? 16 : 0) | (q.jump ? 32 : 0) | (q.collect ? 64 : 0) | (q.aim ? 128 : 0) | (p.sg?.helm && q.upgrade ? 256 : 0);
    const changed = keys !== this.keys;
    this.keys = keys;
    if (!keys) return;
    const turned = Math.abs(wrapAngle(q.yaw - this.yaw)) >= 0.12 || Math.abs(q.pitch - this.pitch) >= 0.1;
    if (changed || turned) {
      this.yaw = q.yaw; this.pitch = q.pitch;
      this.mark();
      // 仅在本局内保留少量量化后的操作变化，按房间模拟步比对，不存原始包和坐标。
      if (!this.trace.length || tick - this.trace.at(-1).tick >= SAMPLE) {
        const view = (Math.round(q.yaw * 60) + 200) * 256 + Math.round(q.pitch * 60) + 128;
        this.trace.push({ tick, keys, view });
        if (this.trace.length > KEEP) this.trace.shift();
        if (!this.loop) this.loop = repeatedLoop(this.trace);
      }
    }
    if (siege && (p.sg.helm && axis(q.mx) && Math.abs(siege.spin) > 0.01 ||
                  p.sg.gun >= 0 && q.fire && siege.guns[p.sg.gun]?.on)) this.mark();
  }
}

/** 多轮重复同一组按键、视角和间隔才提示复核。单一动作、长按和武器射速不参与。 */
function repeatedLoop(trace) {
  const n = trace.length;
  if (n < 15 || trace[n - 1].tick - trace[0].tick < 18 * SECOND) return 0;
  for (let size = 3; size <= 12 && size * 5 <= n; size++) {
    const period = trace[n - 1].tick - trace[n - 1 - size].tick;
    let start = n - size;
    while (start > 0) {
      const a = trace[start - 1], b = trace[start - 1 + size];
      if (a.keys !== b.keys || a.view !== b.view || Math.abs(b.tick - a.tick - period) > 1) break;
      start--;
    }
    if (n - start < size * 5 || trace[n - 1].tick - trace[start].tick < 18 * SECOND) continue;
    if (new Set(trace.slice(-size).map((e) => e.keys)).size >= 3) return n - start;
  }
  return 0;
}

/** 两边绝大多数变化都要一一对应。共同前进、原地连射或朝向同一目标都不足以判定。 */
export function synchronized(a, b) {
  if (Math.min(a.length, b.length) < 20) return false;
  let i = 0, j = 0, same = 0, first = -1, last = 0;
  const views = new Set(), keys = new Set();
  while (i < a.length && j < b.length) {
    const x = a[i], y = b[j];
    if (x.tick < y.tick - 6) { i++; continue; }
    if (y.tick < x.tick - 6) { j++; continue; }
    i++; j++;
    if (x.keys !== y.keys || x.view !== y.view) continue;
    if (!same) first = x.tick;
    same++; last = x.tick; views.add(x.view); keys.add(x.keys);
  }
  return last - first >= 20 * SECOND && same >= 0.95 * Math.max(a.length, b.length) && views.size >= 12 && keys.size >= 3;
}
