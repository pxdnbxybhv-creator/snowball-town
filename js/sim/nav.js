// 导航网格：从碰撞世界采样可站立表面，A* 寻路 + 可直达判定。纯 JS，供 AI 使用。
//
// - 每格（默认 0.8 m）可有多层节点（地面、平台、楼梯、桥面）；相邻节点需能按 PLAYER.step 真实走通才连边
// - 只保留最大连通块；屋顶、围墙内等不可达位置不会出现在结果里
// - 可破坏掩体（layout.destructibles）不参与建网，只在节点上记下编号：完好时绕行，打碎后自动可走，无需重建
// - 网格只依赖静态地图，按 World 缓存；再次开局不重建
import { PLAYER } from '../config.js';

const R = PLAYER.radius, FR = R * 0.7, H = PLAYER.height, STEP = PLAYER.step;
const DX = [1, 0, -1, 0, 1, -1, -1, 1], DZ = [0, 1, 0, -1, 1, 1, -1, -1];
const OFF = [[0, 0], [0.24, 0], [-0.24, 0], [0, 0.24], [0, -0.24], [0.24, 0.24], [-0.24, 0.24], [0.24, -0.24], [-0.24, -0.24]];
const cache = new WeakMap();

export class Nav {
  /** 同一个 World 只建一次；可在载入阶段提前调用以分摊耗时 */
  static for(world) { let n = cache.get(world); if (!n) cache.set(world, n = new Nav(world)); return n; }

  constructor(world, cell = 0.8) {
    this.world = world; this.cell = cell;
    const b = world.bounds;
    this.x0 = b.minX + R + 0.02; this.z0 = b.minZ + R + 0.02;
    this.w = Math.max(1, Math.floor((b.maxX - R - 0.02 - this.x0) / cell) + 1);
    this.h = Math.max(1, Math.floor((b.maxZ - R - 0.02 - this.z0) / cell) + 1);
    this._build();
  }

  // ---------- 建网 ----------
  _build() {
    const { w, h, cell, world } = this;
    let cap = w * h * 2, n = 0, X = new Float32Array(cap), Y = new Float32Array(cap), Z = new Float32Array(cap), NEXT = new Int32Array(cap), OFFS = new Uint8Array(cap);
    const grow = (a) => { const b = new a.constructor(cap); b.set(a); return b; };
    const first = this.first = new Int32Array(w * h).fill(-1), list = [], tops = [];
    for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) {
      const cx = this.x0 + i * cell, cz = this.z0 + k * cell;
      list.length = 0;
      for (const c of world.near(cx, cz, 0.75)) if (!c.noWalk && c.prop === undefined) list.push(c);
      let head = -1, low = false;
      for (let o = 0; o < OFF.length; o++) {
        const x = cx + OFF[o][0], z = cz + OFF[o][1], g = world.heightAt(x, z);
        tops.length = 0; tops.push(g);
        for (const c of list) if (c.y1 > g + 0.02 && c.y1 < g + 4.5 && world._overlap2(c, x, z, FR)) tops.push(c.y1);
        for (const y of tops) {
          let ok = true;
          for (const c of list) {
            if (c.y1 <= y + 0.02 || c.y0 >= y + H) continue;
            if (c.y1 <= y + STEP) { if (world._overlap2(c, x, z, FR)) { ok = false; break; } } // 实际会站到更高的那层
            else if (world._overlap2(c, x, z, R + 0.04)) { ok = false; break; }
          }
          if (!ok) continue;
          let dup = false; for (let a = head; a >= 0; a = NEXT[a]) if (Math.abs(Y[a] - y) < 0.6) dup = true;
          if (dup) continue;
          if (y < g + 1.3) low = true;
          if (n === cap) { cap *= 2; X = grow(X); Y = grow(Y); Z = grow(Z); NEXT = grow(NEXT); OFFS = grow(OFFS); }
          X[n] = x; Y[n] = y; Z[n] = z; NEXT[n] = head; OFFS[n] = o; head = n++;
        }
        if (low || !list.length) break;  // 地面层已有落脚点；否则换个偏移再试，照顾窄门和小巷
        if (!o) { // 格心已在障碍里面：任何偏移都不可能站得下，直接跳过
          let deep = false; for (const c of list) if (c.y1 > g + STEP && c.y0 < g + H && world._overlap2(c, x, z, 0.07)) { deep = true; break; }
          if (deep) break;
        }
      }
      first[k * w + i] = head;
    }
    this.n = n;
    this.x = X = X.slice(0, n); this.y = Y = Y.slice(0, n); this.z = Z = Z.slice(0, n); this.next = NEXT = NEXT.slice(0, n);
    const link = this.link = new Int32Array(n * 8).fill(-1);
    // 正交边
    for (let k = 0; k < h; k++) for (let i = 0; i < w; i++) for (let a = first[k * w + i]; a >= 0; a = NEXT[a]) for (let d = 0; d < 2; d++) {
      const i2 = i + DX[d], k2 = k + DZ[d]; if (i2 >= w || k2 >= h) continue;
      const b = this._join(a, first[k2 * w + i2], OFFS); if (b >= 0) { link[a * 8 + d] = b; link[b * 8 + d + 2] = a; }
    }
    // 斜边：两条直角路都要通，避免擦墙角
    for (let a = 0; a < n; a++) for (let d = 4; d < 8; d++) {
      const dx = DX[d] > 0 ? 0 : 2, dz = DZ[d] > 0 ? 1 : 3, p = link[a * 8 + dx], q = link[a * 8 + dz];
      if (p < 0 || q < 0) continue;
      const b = link[p * 8 + dz]; if (b >= 0 && b === link[q * 8 + dx] && ((!OFFS[a] && !OFFS[b]) || this._walk(X[a], Y[a], Z[a], X[b], Y[b], Z[b]))) link[a * 8 + d] = b;
    }
    // 最大连通块
    const comp = new Int32Array(n).fill(-1), stack = new Int32Array(n); let best = -1, size = 0;
    for (let s = 0, cid = 0; s < n; s++) if (comp[s] < 0) {
      let sp = 0, cnt = 0; stack[sp++] = s; comp[s] = cid;
      while (sp) { const a = stack[--sp]; cnt++; for (let d = 0; d < 4; d++) { const b = link[a * 8 + d]; if (b >= 0 && comp[b] < 0) { comp[b] = cid; stack[sp++] = b; } } }
      if (cnt > size) { size = cnt; best = cid; } cid++;
    }
    const main = this.main = new Uint8Array(n), pen = this.pen = new Float32Array(n), snow = this.snow = new Uint8Array(n), nodes = this.nodes = new Int32Array(size);
    for (let a = 0, j = 0; a < n; a++) if (comp[a] === best) {
      main[a] = 1; nodes[j++] = a;
      let open = 0; for (let d = 0; d < 8; d++) if (link[a * 8 + d] >= 0) open++;
      const s = world.surfaceAt(X[a], Z[a]);
      pen[a] = (8 - open) * 0.09 + (s === 'ice' ? 0.35 : 0);
      if (s === 'snow' && Y[a] < world.heightAt(X[a], Z[a]) + 0.25) snow[a] = 1;
    }
    // 可破坏掩体占用的节点
    this.prop = new Int16Array(n); // 0 无；i+1 = props[i]
    (world.layout.destructibles || []).forEach((d, i) => {
      const c = Math.cos(d.yaw || 0), s = Math.sin(d.yaw || 0), r = Math.hypot(d.hx, d.hz) + R + 0.1, y0 = world.heightAt(d.x, d.z) - 0.2, y1 = y0 + 0.2 + d.h;
      this._cells(d.x, d.z, r, (a) => {
        const dx = this.x[a] - d.x, dz = this.z[a] - d.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
        const ex = Math.max(Math.abs(lx) - d.hx, 0), ez = Math.max(Math.abs(lz) - d.hz, 0);
        if (ex * ex + ez * ez < (R + 0.08) ** 2 && this.y[a] < y1 && this.y[a] + H > y0) this.prop[a] = i + 1;
      });
    });
    this._g = new Float32Array(n); this._f = new Float32Array(n); this._par = new Int32Array(n); this._st = new Int32Array(n); this._run = 0;
    this._heap = new Int32Array(n * 2 + 16);
  }

  _join(a, b, off) {
    for (; b >= 0; b = this.next[b]) {
      const dy = Math.abs(this.y[a] - this.y[b]); if (dy > 1.7) continue;
      if (dy < 0.22 && !off[a] && !off[b]) return b;
      const up = this.y[a] <= this.y[b], p = up ? a : b, q = up ? b : a;
      if (this._walk(this.x[p], this.y[p], this.z[p], this.x[q], this.y[q], this.z[q], true)) return b;
    }
    return -1;
  }

  /** 按真实移动规则从 a 直线走到 b（小步长）。stat=true 时忽略可破坏掩体 */
  _walk(ax, ay, az, bx, by, bz, stat = false) {
    const w = this.world, d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / (stat ? 0.2 : 0.3)));
    let y = ay;
    for (let i = 1; i <= n; i++) {
      const t = i / n, x = ax + (bx - ax) * t, z = az + (bz - az) * t, f = this._floor(x, z, y + STEP, stat);
      if (f > y + STEP + 0.02 && f - y > 0.75 * (d / n) + STEP) return false;
      if (f < y - 0.75) return false;
      y = f;
      for (const c of w.near(x, z, R)) {
        if (c.noWalk || (stat && c.prop !== undefined) || c.y1 <= y + STEP || c.y0 >= y + H) continue;
        if (w._overlap2(c, x, z, R - 0.02)) return false;
      }
    }
    return Math.abs(y - by) < 0.3;
  }

  _floor(x, z, maxY, stat) {
    if (!stat) return this.world.floorAt(x, z, FR, maxY);
    let y = this.world.heightAt(x, z);
    for (const c of this.world.near(x, z, FR)) if (!c.noWalk && c.prop === undefined && c.y1 <= maxY && c.y1 > y && this.world._overlap2(c, x, z, FR)) y = c.y1;
    return y;
  }

  // ---------- 查询 ----------
  _cells(x, z, r, fn) {
    const i0 = Math.max(0, Math.floor((x - r - this.x0) / this.cell)), i1 = Math.min(this.w - 1, Math.ceil((x + r - this.x0) / this.cell));
    const k0 = Math.max(0, Math.floor((z - r - this.z0) / this.cell)), k1 = Math.min(this.h - 1, Math.ceil((z + r - this.z0) / this.cell));
    for (let k = k0; k <= k1; k++) for (let i = i0; i <= i1; i++) for (let a = this.first[k * this.w + i]; a >= 0; a = this.next[a]) fn(a);
  }

  /** 离 (x,y,z) 最近的可达节点；-1 表示 maxR 内没有。props 传 match.props 时避开完好的掩体 */
  nearest(x, y, z, maxR = 5, props = null) {
    const ci = Math.round((x - this.x0) / this.cell), ck = Math.round((z - this.z0) / this.cell), m = Math.ceil(maxR / this.cell);
    let best = -1, bd = Infinity;
    for (let r = 0; r <= m; r++) {
      if (best >= 0 && (r - 1) * this.cell > Math.sqrt(bd)) break;
      for (let k = ck - r; k <= ck + r; k++) {
        if (k < 0 || k >= this.h) continue;
        const edge = k === ck - r || k === ck + r;
        for (let i = ci - r; i <= ci + r; i += edge ? 1 : Math.max(1, 2 * r)) {
          if (i < 0 || i >= this.w) continue;
          for (let a = this.first[k * this.w + i]; a >= 0; a = this.next[a]) {
            if (!this.main[a] || (props && this.blocked(a, props))) continue;
            const dx = this.x[a] - x, dy = (this.y[a] - y) * 2.5, dz = this.z[a] - z, d = dx * dx + dy * dy + dz * dz;
            if (d < bd) { bd = d; best = a; }
          }
        }
      }
    }
    return best;
  }

  blocked(a, props) { const q = this.prop[a]; return q > 0 && !!props && !!props[q - 1] && !props[q - 1].broken; }

  /** 两点间能否直线走过去（含当前完好的可破坏掩体） */
  walkable(ax, ay, az, bx, by, bz) { return this._walk(ax, ay, az, bx, by, bz); }

  /**
   * A*。返回途经点 [x,y,z, x,y,z, ...]（不含起点，末尾为终点节点），不可达时返回 null。
   * o: { props: match.props, salt: 每个 AI 不同，令路线略有差异, avoid: [{x,z,r,w}] 尽量绕开的圆 }
   */
  find(ax, ay, az, bx, by, bz, o = {}) {
    const props = o.props || null, s = this.nearest(ax, ay, az, 4, null), t = this.nearest(bx, by, bz, 6, props);
    if (s < 0 || t < 0) return null;
    if (s === t) return [this.x[t], this.y[t], this.z[t]];
    const { _g: G, _f: F, _par: P, _st: S, link, pen, x: X, z: Z, cell } = this, run = ++this._run * 2, heap = this._heap, avoid = o.avoid, salt = (o.salt | 0) * 7919;
    const tx = X[t], tz = Z[t], D = cell * Math.SQRT2;
    let hn = 0;
    const push = (a) => { let i = hn++; const f = F[a]; while (i > 0) { const p = (i - 1) >> 1; if (F[heap[p]] <= f) break; heap[i] = heap[p]; i = p; } heap[i] = a; };
    const pop = () => { const top = heap[0], last = heap[--hn], f = F[last]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= hn) break; if (c + 1 < hn && F[heap[c + 1]] < F[heap[c]]) c++; if (F[heap[c]] >= f) break; heap[i] = heap[c]; i = c; } heap[i] = last; return top; };
    const est = (a) => { const dx = Math.abs(X[a] - tx), dz = Math.abs(Z[a] - tz); return (Math.max(dx, dz) + 0.4142 * Math.min(dx, dz)) * 1.12; };
    // S: run=开放，run+1=关闭
    G[s] = 0; F[s] = est(s); S[s] = run; P[s] = -1; push(s);
    let ok = false, cap = heap.length - 10;
    while (hn) {
      const a = pop(); if (a === t) { ok = true; break; }
      if (S[a] === run + 1) continue; S[a] = run + 1;
      const ga = G[a];
      for (let d = 0; d < 8; d++) {
        const b = link[a * 8 + d]; if (b < 0 || S[b] === run + 1) continue;
        if (this.prop[b] && this.blocked(b, props)) continue;
        let c = 1 + pen[b];
        if (salt) { const q = Math.imul((((X[b] + 512) >> 3) * 73856093) ^ (((Z[b] + 512) >> 3) * 19349663) ^ salt, 0x5bd1e995); c += ((q >>> 24) & 255) * 0.0016; }
        if (avoid) for (let i = 0; i < avoid.length; i++) { const v = avoid[i], dx = X[b] - v.x, dz = Z[b] - v.z; if (dx * dx + dz * dz < v.r * v.r) c += v.w; }
        const g = ga + (d < 4 ? cell : D) * c;
        if (S[b] === run && g >= G[b]) continue;
        G[b] = g; F[b] = g + est(b); S[b] = run; P[b] = a; if (hn < cap) push(b);
      }
    }
    if (!ok) return null;
    // 回溯并合并共线点
    const rev = []; for (let a = t; a >= 0; a = P[a]) rev.push(a);
    const out = []; let pdx = 9, pdz = 9;
    for (let i = rev.length - 2; i >= 0; i--) {
      const a = rev[i], b = i > 0 ? rev[i - 1] : -1, dx = b < 0 ? 9 : X[b] - X[a], dz = b < 0 ? 9 : Z[b] - Z[a];
      if (b < 0 || Math.abs(dx - pdx) > 0.02 || Math.abs(dz - pdz) > 0.02 || Math.abs(this.y[b] - this.y[a]) > 0.1) out.push(X[a], this.y[a], Z[a]);
      pdx = dx; pdz = dz;
    }
    return out;
  }
}
