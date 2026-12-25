// 家具小游戏只记录输入。页面和服务器各跑一遍同一套规则，特效另用自己的随机数。
// 接礼物、敲雪怪每秒 60 步、一局 30 秒；另外三款只在按键时计算，不按请求里的时间空跑。
import { clamp, mulberry } from '../core/util.js';

export const STEPS = 60, FRAMES = 30 * STEPS, MAX_TAPS = 512;
const DT = 1 / STEPS;

export function basket(seed) {
  const rng = mulberry(seed), things = [];
  let next = 0.4;
  return {
    x: 240, frame: 0, score: 0, things,
    step(target, onCatch = null) {
      this.x = clamp(this.x + clamp(target - this.x, -560 * DT, 560 * DT), 30, 450);
      const hard = 1 + ++this.frame / FRAMES;
      if ((next -= DT) <= 0) {
        next = rng.range(0.42, 0.72) / hard;
        const r = rng();
        things.push({ k: r < 0.2 ? 'coal' : r < 0.32 ? 'star' : 'gift', x: rng.range(22, 458), y: -16, v: rng.range(80, 115) * hard });
      }
      for (let i = things.length - 1; i >= 0; i--) {
        const q = things[i]; q.y += q.v * DT;
        if (q.y > 224 && q.y < 248 && Math.abs(q.x - this.x) < 36) {
          things.splice(i, 1);
          const p = q.k === 'gift' ? 5 : q.k === 'star' ? 10 : -8;
          this.score = Math.max(0, this.score + p);
          onCatch?.(q, p);
        } else if (q.y > 290) things.splice(i, 1);
      }
    },
  };
}

export function holes(seed) {
  const rng = mulberry(seed), cells = Array.from({ length: 9 }, () => ({ k: '', t: 0, hit: false }));
  let next = 0.5;
  return {
    cells, frame: 0, score: 0,
    step(onShow = null, onHide = null) {
      const hard = 1 + ++this.frame / (STEPS * 26);
      if ((next -= DT) <= 0) {
        next = rng.range(0.38, 0.7) / hard;
        const free = cells.map((s, i) => s.k ? -1 : i).filter((i) => i >= 0);
        if (free.length > 4) {
          const i = rng.pick(free), r = rng(), s = cells[i];
          s.k = r < 0.16 ? 'deer' : r < 0.28 ? 'gold' : 'yeti'; s.t = rng.range(0.95, 1.35) / Math.sqrt(hard); s.hit = false;
          onShow?.(i, s.k);
        }
      }
      cells.forEach((s, i) => { if (s.k && (s.t -= DT) <= 0) { s.k = ''; onHide?.(i); } });
    },
    tap(i) {
      const s = cells[i];
      if (!s.k || s.hit) return 0;
      s.hit = true; s.t = 0.3;
      const p = s.k === 'deer' ? -6 : s.k === 'gold' ? 6 : 3;
      this.score = Math.max(0, this.score + p);
      return p;
    },
  };
}

export function memory(seed) {
  const rng = mulberry(seed), deck = Array.from({ length: 16 }, (_, i) => i % 8), taken = new Set();
  for (let i = deck.length - 1; i > 0; i--) { const j = rng.int(i + 1); [deck[i], deck[j]] = [deck[j], deck[i]]; }
  let first = -1;
  return {
    deck, moves: 0, got: 0, score: 0,
    flip(i, ms) {
      if (i === first || taken.has(i)) return null;
      if (first < 0) { first = i; return 0; }
      const other = first; first = -1; this.moves++;
      if (deck[other] !== deck[i]) return 0;
      taken.add(other); taken.add(i); this.got++;
      const p = Math.max(5, 13 - (this.moves - this.got) - Math.floor(ms / 25000));
      this.score += p;
      return p;
    },
  };
}

// 复用原有按键目标和判定窗口。声音和画面仍由页面处理。
export function keyboard() {
  const SONG = 'E1E1E2E1E1E2E1G1C1D1E4F1F1F1F1F1E1E2E1D1D1E1D2G2E1E1E2E1E1E2E1G1C1D1E4F1F1F1F1F1E1E2G1G1F1D1C4', NOTE = 'CDEFG', beat = 0.36, FALL = 1.5; let at = FALL + 0.6; const notes = [...SONG.matchAll(/([C-G])(\d)/g)].map((m) => { const q = { k: NOTE.indexOf(m[1]), t: at, done: 0 }; at += +m[2] * beat; return q; });
  return {
    notes, FALL, score: 0, duration: Math.round((notes.at(-1).t + 1.4) * 1000),
    press(k, ms) {
      const t = ms / 1000;
      let best = null;
      for (const q of notes) if (!q.done && q.k === k && Math.abs(q.t - t) < 0.24 && (!best || Math.abs(q.t - t) < Math.abs(best.t - t))) best = q;
      if (!best) return 0;
      const p = Math.abs(best.t - t) < 0.11 ? 2 : 1;
      best.done = 1; this.score += p;
      return p;
    },
  };
}

export const RINGS = [12, 28, 52, 78, 104], POINTS = [50, 40, 30, 20, 10];
const FLIGHT = 220, GAP = FLIGHT + 350, FINISH = FLIGHT + 1100;
export function dartAim(seed) {
  const base = mulberry(seed).range(0, 9);
  return (k, ms) => {
    const t = base + (ms - k * GAP) / 1000, sp = 1 + k * 0.13;
    const x = Math.sin(t * 1.9 * sp) * 84 + Math.sin(t * 3.1 * sp) * 22;
    const y = Math.sin(t * 2.6 * sp + 1) * 74 + Math.cos(t * 1.3 * sp) * 18;
    const r = Math.hypot(x, y);
    return { x: 240 + x, y: 131 + y, points: POINTS[RINGS.findIndex((v) => r <= v)] || 0 };
  };
}

const uint = (v, max) => Number.isInteger(v) && v >= 0 && v <= max;
function taps(actions, maxTime, maxKey) {
  let prev = 0;
  for (const a of actions) {
    if (!Array.isArray(a) || a.length !== 2 || !uint(a[0], maxTime) || a[0] < prev || !uint(a[1], maxKey)) return false;
    prev = a[0];
  }
  return true;
}

/** elapsedMs 由服务端从开局算起。非法或未完成返回 null，完成但没得分返回 0。 */
export function arcadeScore(g, seed, actions, elapsedMs) {
  if (!uint(seed, 0xffffffff) || !Number.isSafeInteger(elapsedMs) || elapsedMs < 0 || !Array.isArray(actions)) return null;
  if (g === 'catch') {
    // 每步一个篮筐目标横坐标，最多 1800 个整数，JSON 不超过 7201 字节。
    if (elapsedMs < 30000 || actions.length !== FRAMES) return null;
    const game = basket(seed);
    for (const x of actions) { if (!uint(x, 480)) return null; game.step(x); }
    return game.score;
  }
  if (actions.length > MAX_TAPS) return null;
  if (g === 'whack') {
    // 只记有效敲击的 [模拟步, 洞]，不能重复敲同一只。
    if (elapsedMs < 30000 || !taps(actions, FRAMES - 1, 8)) return null;
    const game = holes(seed);
    for (const [frame, i] of actions) {
      while (game.frame < frame) game.step();
      if (!game.tap(i)) return null;
    }
    return game.score;
  }
  if (g === 'cards') {
    if (actions.length < 16 || actions.length % 2 || !taps(actions, elapsedMs - 700, 15)) return null;
    // 允许同帧双击，但整局平均每秒不能超过 20 次有效翻牌。
    if (actions.at(-1)[0] - actions[0][0] < (actions.length - 1) * 50) return null;
    const game = memory(seed);
    for (const [ms, i] of actions) if (game.flip(i, ms) === null) return null;
    return game.got === 8 ? game.score : null;
  }
  if (g === 'piano') {
    const game = keyboard();
    if (elapsedMs < game.duration || !taps(actions, game.duration, 4)) return null;
    for (const [ms, k] of actions) game.press(k, ms);
    return game.score;
  }
  if (g === 'darts') {
    if (actions.length !== 6) return null;
    const aim = dartAim(seed);
    let score = 0;
    for (let k = 0; k < 6; k++) {
      const ms = actions[k];
      if (!uint(ms, elapsedMs - FINISH) || (k && ms - actions[k - 1] < GAP)) return null;
      score += aim(k, ms).points;
    }
    return score;
  }
  return null;
}
