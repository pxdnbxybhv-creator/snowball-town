// 无尽抵御：捣蛋鬼怎么从四面八方走到塔下。整张导航网格预先算好“离塔还有多远”，每个捣蛋鬼只管往近处走，不用各自寻路。
// 只依赖静态地图，按 World 缓存；塔的碰撞体不参与（走到塔附近后改成直走，见 siegemob.js）。
import { mulberry } from '../core/util.js';
import { Nav } from './nav.js';

export const RING = 9.6;                  // 走到离塔中心这么近，就不再看路线，直接走向塔墙
const LANES = 3, cache = new WeakMap();

export class Flow {
  static for(world) { let f = cache.get(world); if (!f) cache.set(world, f = new Flow(world)); return f; }

  constructor(world) {
    this.world = world; const n = this.nav = Nav.for(world), N = n.n; this.goal = [];
    for (let a = 0; a < N; a++) if (n.main[a] && n.y[a] < world.heightAt(n.x[a], n.z[a]) + 0.5) { const d = Math.hypot(n.x[a], n.z[a]); if (d > RING - 1.6 && d < RING + 0.4) this.goal.push(a); }
    // 几条路线各带一点随机偏好，免得所有人排成一列走同一条巷子
    this.lanes = Array.from({ length: LANES }, (_, i) => this._run(i + 1, null));
    // 巨人走的路：避开窄巷和棚子
    const wide = new Float32Array(N); for (let a = 0; a < N; a++) if (n.main[a]) wide[a] = world.fits(n.x[a], n.z[a], 1.25, n.y[a] + 0.1, 3) ? 0 : world.fits(n.x[a], n.z[a], 0.8, n.y[a] + 0.1, 3) ? 3 : 7;
    this.wide = this._run(9, wide); this.spawns = this._spots();
  }

  /** 从塔边往外算一遍最短路。next[a] 为 a 的下一格，dist[a] 为剩下的路程 */
  _run(salt, extra) {
    const n = this.nav, N = n.n, { link, pen, x: X, z: Z, cell } = n, D = new Float32Array(N).fill(Infinity), next = new Int32Array(N).fill(-1), done = new Uint8Array(N), rnd = mulberry(salt * 977), zone = new Float32Array(4096).map(() => rnd() * 0.5);
    const heap = [], up = (a) => { let i = heap.length; heap.push(a); while (i > 0) { const p = (i - 1) >> 1; if (D[heap[p]] <= D[a]) break; heap[i] = heap[p]; i = p; } heap[i] = a; };
    const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && D[heap[c + 1]] < D[heap[c]]) c++; if (D[heap[c]] >= D[last]) break; heap[i] = heap[c]; i = c; } heap[i] = last; } return top; };
    for (const a of this.goal) { D[a] = Math.hypot(X[a], Z[a]) - RING + 2; up(a); }
    while (heap.length) {
      const a = pop(); if (done[a]) continue; done[a] = 1;
      for (let d = 0; d < 8; d++) {
        const b = link[a * 8 + d]; if (b < 0 || done[b]) continue; if (n.y[a] - n.y[b] > 0.6) continue;   // 这里是倒着算：b 走到 a，不能往上跳高台
        const k = (((X[b] + 64) >> 3) * 31 + ((Z[b] + 64) >> 3)) & 4095, g = D[a] + (d < 4 ? cell : cell * Math.SQRT2) * (1 + pen[b] * 1.6 + zone[k] + (n.prop[b] ? 2.5 : 0) + (extra ? extra[b] : 0));
        if (g < D[b]) { D[b] = g; next[b] = a; up(b); }
      }
    }
    return { dist: D, next };
  }

  /** 四个方向各一批出场点：离塔 33–46 米、走得到塔下的地面 */
  _spots() {
    const n = this.nav, out = [[], [], [], []], L = this.lanes[0].dist, seen = new Set();
    for (const a of n.nodes) {
      const x = n.x[a], z = n.z[a], d = Math.hypot(x, z); if (d < 33 || d > 46 || !Number.isFinite(L[a]) || L[a] > 90 || n.prop[a] || n.y[a] > this.world.heightAt(x, z) + 0.3) continue;
      const k = (Math.round(x / 3) + 99) * 999 + Math.round(z / 3); if (seen.has(k)) continue; seen.add(k); out[side(x, z)].push({ x, y: n.y[a], z, node: a, wide: this.wide.dist[a] < 120 });
    }
    return out;
  }
}

/** 点在塔的哪一边：0 北 1 东 2 南 3 西 */
export const side = (x, z) => (Math.abs(x) > Math.abs(z) ? (x > 0 ? 1 : 3) : z < 0 ? 0 : 2);
