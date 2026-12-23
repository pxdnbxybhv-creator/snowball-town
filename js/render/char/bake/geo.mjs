// 烘焙用几何工具（仅 Node）：参数曲面、SDF 网格化、射线环境光遮蔽。
export const TAU = Math.PI * 2;
export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]), norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const rng = (s) => () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** 单调三次插值：pts=[[x,...vals]] */
export function curve(pts) {
  const n = pts.length, m = pts[0].length - 1;
  return (x) => {
    let i = 0; while (i < n - 2 && x > pts[i + 1][0]) i++;
    const a = pts[Math.max(0, i - 1)], b = pts[i], c = pts[i + 1], d = pts[Math.min(n - 1, i + 2)];
    const h = c[0] - b[0], t = clamp((x - b[0]) / h), t2 = t * t, t3 = t2 * t, out = [];
    for (let k = 1; k <= m; k++) {
      const m0 = (c[k] - a[k]) / (c[0] - a[0]) * h, m1 = (d[k] - b[k]) / (d[0] - b[0]) * h;
      out.push((2 * t3 - 3 * t2 + 1) * b[k] + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * c[k] + (t3 - t2) * m1);
    }
    return m === 1 ? out[0] : out;
  };
}

// 值噪声
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647 ^ 0x5bd1e995); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); let u = x - i, v = y - j, w = z - k; u = u * u * (3 - 2 * u); v = v * v * (3 - 2 * v); w = w * w * (3 - 2 * w);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(hash(i, j, k), hash(i + 1, j, k), u), L(hash(i, j + 1, k), hash(i + 1, j + 1, k), u), v), L(L(hash(i, j, k + 1), hash(i + 1, j, k + 1), u), L(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), u), v), w) * 2 - 1;
}

/** 顶点数组；每个 part 追加进来 */
export class Mesh {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; this.pal = []; this.mat = []; this.skin = []; this.idx = []; this.ao = []; this.f = []; }
  get nv() { return this.pos.length / 3; }
  get nt() { return this.idx.length / 3; }

  /**
   * 参数曲面。f(u,v)→[x,y,z]，u,v∈[0,1]。
   * o: {us|nu, vs|nv, pal, mat, w(骨名或函数 (p,u,v)→[[骨,权]]), uv:[su,sv]|fn(u,v,p), fd:用有限差分求法线, out:朝外参考点, flip, palFn, xf}
   */
  surf(f, o) {
    const us = o.us || Array.from({ length: o.nu + 1 }, (_, i) => i / o.nu), vs = o.vs || Array.from({ length: o.nv + 1 }, (_, i) => i / o.nv);
    const base = this.nv, W = us.length, H = vs.length, P = [];
    for (const v of vs) for (const u of us) P.push(f(u, v));
    const tris = [];
    const area = (a, b, c) => V.len(V.cross(V.sub(P[b], P[a]), V.sub(P[c], P[a])));
    for (let j = 0; j < H - 1; j++) for (let i = 0; i < W - 1; i++) {
      const a = j * W + i, b = a + 1, c = a + W, d = c + 1;
      // 选较短的对角线
      const s = V.len(V.sub(P[a], P[d])) <= V.len(V.sub(P[b], P[c])) ? [[a, b, d], [a, d, c]] : [[a, b, c], [b, d, c]];
      for (const t of s) if (area(...t) > 1e-9) tris.push(t);
    }
    this._finish(P, tris, us.length * vs.length, (i) => [us[i % W], vs[(i / W) | 0]], o, base, o.fd ? (i) => {
      const u = us[i % W], v = vs[(i / W) | 0], e = 1e-3;
      return V.norm(V.cross(V.sub(f(u + e, v), f(u - e, v)), V.sub(f(u, Math.min(1, v + e)), f(u, Math.max(0, v - e)))));
    } : null);
    return this;
  }

  /** SDF 网格化（surface nets + 投影 + 切向松弛）。o 额外：{min,max,res} */
  sdf(f, o) {
    const { min, res } = o, n = [0, 1, 2].map((k) => Math.ceil((o.max[k] - min[k]) / res) + 1), [nx, ny, nz] = n;
    const g = new Float32Array(nx * ny * nz), at = (i, j, k) => i + nx * (j + ny * k);
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) g[at(i, j, k)] = f(min[0] + i * res, min[1] + j * res, min[2] + k * res);
    const vid = new Map(), P = [], quads = [];
    const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]], E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const s = C.map((c) => g[at(i + c[0], j + c[1], k + c[2])]); let m = 0, x = 0, y = 0, z = 0;
      for (const [a, b] of E) if ((s[a] < 0) !== (s[b] < 0)) { const t = s[a] / (s[a] - s[b]); x += mix(C[a][0], C[b][0], t); y += mix(C[a][1], C[b][1], t); z += mix(C[a][2], C[b][2], t); m++; }
      if (m) { vid.set(at(i, j, k), P.length); P.push([min[0] + (i + x / m) * res, min[1] + (j + y / m) * res, min[2] + (k + z / m) * res]); }
    }
    const q = (a, b, c, d, flip) => { if ([a, b, c, d].some((v) => v === undefined)) return; quads.push(flip ? [a, d, c, b] : [a, b, c, d]); };
    for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const s = g[at(i, j, k)] < 0;
      if (s !== g[at(i + 1, j, k)] < 0) q(vid.get(at(i, j - 1, k - 1)), vid.get(at(i, j, k - 1)), vid.get(at(i, j, k)), vid.get(at(i, j - 1, k)), !s);
      if (s !== g[at(i, j + 1, k)] < 0) q(vid.get(at(i - 1, j, k - 1)), vid.get(at(i - 1, j, k)), vid.get(at(i, j, k)), vid.get(at(i, j, k - 1)), !s);
      if (s !== g[at(i, j, k + 1)] < 0) q(vid.get(at(i - 1, j - 1, k)), vid.get(at(i, j - 1, k)), vid.get(at(i, j, k)), vid.get(at(i - 1, j, k)), !s);
    }
    const e = res * 0.12, grad = (p) => [f(p[0] + e, p[1], p[2]) - f(p[0] - e, p[1], p[2]), f(p[0], p[1] + e, p[2]) - f(p[0], p[1] - e, p[2]), f(p[0], p[1], p[2] + e) - f(p[0], p[1], p[2] - e)].map((v) => v / (2 * e));
    const project = (p) => { for (let i = 0; i < 3; i++) { const d = f(...p), G = grad(p), l = V.dot(G, G) || 1; let s = -d / l; s = clamp(s, -res, res); p[0] += G[0] * s; p[1] += G[1] * s; p[2] += G[2] * s; } };
    const nb = P.map(() => new Set()); for (const [a, b, c, d] of quads) { nb[a].add(b); nb[b].add(a); nb[b].add(c); nb[c].add(b); nb[c].add(d); nb[d].add(c); nb[d].add(a); nb[a].add(d); }
    for (let it = 0; it < 4; it++) {
      P.forEach(project);
      const Q = P.map((p, i) => { let s = [0, 0, 0]; for (const j of nb[i]) s = V.add(s, P[j]); s = V.mul(s, 1 / (nb[i].size || 1)); const n = V.norm(grad(p)); let d = V.sub(s, p); d = V.sub(d, V.mul(n, V.dot(d, n))); return V.add(p, V.mul(d, 0.6)); });
      Q.forEach((p, i) => { P[i] = p; });
    }
    P.forEach(project);
    const tris = []; for (const [a, b, c, d] of quads) { if (V.len(V.sub(P[a], P[c])) <= V.len(V.sub(P[b], P[d]))) tris.push([a, b, c], [a, c, d]); else tris.push([a, b, d], [b, c, d]); }
    // 朝向：按梯度统一
    for (const t of tris) { const n = V.cross(V.sub(P[t[1]], P[t[0]]), V.sub(P[t[2]], P[t[0]])), G = grad(P[t[0]]); if (V.dot(n, G) < 0) t.reverse(); }
    this._finish(P, tris, P.length, () => [0, 0], { ...o, keep: true }, this.nv, (i) => V.norm(grad(P[i])));
    return this;
  }

  _finish(P, tris, n, uvAt, o, base, nf) {
    if (!o.keep) {
      // 自动朝外：相对质心（或 o.out）
      let c = o.out; if (!c) { c = [0, 0, 0]; for (const p of P) c = V.add(c, p); c = V.mul(c, 1 / P.length); }
      let s = 0; for (const [a, b, d] of tris) s += V.dot(V.cross(V.sub(P[b], P[a]), V.sub(P[d], P[a])), V.sub(P[a], c));
      if ((s < 0) !== !!o.flip) for (const t of tris) t.reverse();
    }
    const key = (p) => `${Math.round(p[0] * 2e4)},${Math.round(p[1] * 2e4)},${Math.round(p[2] * 2e4)}`, W = new Map();
    for (const [a, b, c] of tris) {
      const N = V.cross(V.sub(P[b], P[a]), V.sub(P[c], P[a]));
      for (const [i, j, k] of [[a, b, c], [b, c, a], [c, a, b]]) {
        const e1 = V.norm(V.sub(P[j], P[i])), e2 = V.norm(V.sub(P[k], P[i])), an = Math.acos(clamp(V.dot(e1, e2), -1, 1)), kk = key(P[i]);
        const s = W.get(kk) || [0, 0, 0], nn = V.norm(N); W.set(kk, [s[0] + nn[0] * an, s[1] + nn[1] * an, s[2] + nn[2] * an]);
      }
    }
    const used = new Set(tris.flat()), map = new Map();
    for (let i = 0; i < P.length; i++) {
      if (!used.has(i)) continue;
      map.set(i, base + map.size);
      let N = V.norm(W.get(key(P[i])) || [0, 1, 0]);
      if (nf) { const G = nf(i); if (V.len(G) > 0.5) N = V.dot(G, N) < 0 ? V.mul(G, -1) : G; }
      let p = P[i]; const [u, v] = uvAt(i);
      const w = typeof o.w === 'function' ? o.w(p, u, v) : [[o.w ?? 0, 1]];
      const uv = typeof o.uv === 'function' ? o.uv(u, v, p, N) : o.uv ? [u * o.uv[0], v * o.uv[1]] : [p[0], p[1]];
      if (o.xf) { [p, N] = o.xf(p, N); }
      this.pos.push(...p); this.nrm.push(...N); this.uv.push(...uv);
      this.pal.push(o.palFn ? o.palFn(p, u, v) : o.pal ?? 0); this.mat.push(o.mat ?? 0); this.f.push(o.flag ?? 0); this.ao.push(1);
      const ws = w.filter((x) => x[1] > 1e-3).sort((a, b) => b[1] - a[1]).slice(0, 4), t = ws.reduce((s, x) => s + x[1], 0); this.skin.push(ws.map((x) => [x[0], x[1] / t]));
    }
    const t0 = this.idx.length;
    for (const t of tris) this.idx.push(map.get(t[0]), map.get(t[1]), map.get(t[2]));
    if (o.wrapU) this._wrap(t0, o.wrapU);
  }

  /** SDF 部件用角度作 u 时，把跨接缝的三角形的顶点复制一份 */
  _wrap(t0, period) {
    const dup = new Map();
    for (let t = t0; t < this.idx.length; t += 3) {
      const u = [0, 1, 2].map((k) => this.uv[this.idx[t + k] * 2]), hi = Math.max(...u);
      for (let k = 0; k < 3; k++) if (hi - u[k] > period / 2) {
        const i = this.idx[t + k]; let j = dup.get(i);
        if (j === undefined) { j = this.nv; dup.set(i, j); this.pos.push(...this.pos.slice(i * 3, i * 3 + 3)); this.nrm.push(...this.nrm.slice(i * 3, i * 3 + 3)); this.uv.push(this.uv[i * 2] + period, this.uv[i * 2 + 1]); this.pal.push(this.pal[i]); this.mat.push(this.mat[i]); this.f.push(this.f[i]); this.ao.push(1); this.skin.push(this.skin[i]); }
        this.idx[t + k] = j;
      }
    }
  }

  append(m, xf, over = {}) {
    const b = this.nv;
    for (let i = 0; i < m.nv; i++) {
      let p = m.pos.slice(i * 3, i * 3 + 3), n = m.nrm.slice(i * 3, i * 3 + 3); if (xf) [p, n] = xf(p, n);
      this.pos.push(...p); this.nrm.push(...n); this.uv.push(m.uv[i * 2], m.uv[i * 2 + 1]); this.pal.push(over.pal ?? m.pal[i]); this.mat.push(m.mat[i]); this.f.push(m.f[i]); this.ao.push(m.ao[i]); this.skin.push(over.w !== undefined ? [[over.w, 1]] : over.map ? m.skin[i].map((x) => [over.map(x[0]), x[1]]) : m.skin[i]);
    }
    let flip = false; if (xf) { const o = xf([0, 0, 0], [0, 0, 0])[0], X = V.sub(xf([1, 0, 0], [0, 0, 0])[0], o), Y = V.sub(xf([0, 1, 0], [0, 0, 0])[0], o), Z = V.sub(xf([0, 0, 1], [0, 0, 0])[0], o); flip = V.dot(V.cross(X, Y), Z) < 0; }
    for (let t = 0; t < m.idx.length; t += 3) { const [a, c, d] = [m.idx[t], m.idx[t + 1], m.idx[t + 2]]; if (flip) this.idx.push(a + b, d + b, c + b); else this.idx.push(a + b, c + b, d + b); }
    return this;
  }
}

/** 刚体变换：rot 为 XYZ 欧拉角（先 X 后 Y 后 Z），s 为缩放 */
export function xform(t = [0, 0, 0], r = [0, 0, 0], s = 1) {
  const S = Array.isArray(s) ? s : [s, s, s], [a, b, c] = r.map(Math.cos), [d, e, f] = r.map(Math.sin);
  const rot = (p) => { let [x, y, z] = p; [y, z] = [y * a - z * d, y * d + z * a]; [x, z] = [x * b + z * e, -x * e + z * b]; [x, y] = [x * c - y * f, x * f + y * c]; return [x, y, z]; };
  return (p, n) => [V.add(rot([p[0] * S[0], p[1] * S[1], p[2] * S[2]]), t), V.norm(rot([n[0] / S[0], n[1] / S[1], n[2] / S[2]]))];
}

// ---------- SDF 基元 ----------
export const S = {
  sphere: (x, y, z, c, r) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r,
  ell: (x, y, z, c, r) => { const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2], k0 = Math.hypot(a, b, d), k1 = Math.hypot(a / r[0], b / r[1], d / r[2]); return k1 > 1e-6 ? k0 * (k0 - 1) / k1 : -Math.min(...r); },
  cap: (x, y, z, a, b, ra, rb = ra) => { const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2], px = x - a[0], py = y - a[1], pz = z - a[2], h = clamp((px * bx + py * by + pz * bz) / (bx * bx + by * by + bz * bz)); return Math.hypot(px - bx * h, py - by * h, pz - bz * h) - (ra + (rb - ra) * h); },
  box: (x, y, z, c, h, r) => { const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r; },
  un: (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; },
  sub: (a, b, k) => -S.un(-a, b, k),
};

// ---------- AO：BVH + 余弦采样 ----------
export function bakeAO(target, occluders, { rays = 48, dist = 0.22, power = 1, floor = 0.25 } = {}) {
  const T = []; for (const m of occluders) for (let t = 0; t < m.idx.length; t += 3) T.push([0, 1, 2].map((k) => { const i = m.idx[t + k] * 3; return [m.pos[i], m.pos[i + 1], m.pos[i + 2]]; }));
  const cen = T.map((t) => V.mul(V.add(V.add(t[0], t[1]), t[2]), 1 / 3)), order = T.map((_, i) => i), nodes = [];
  const build = (a, b) => {
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = a; i < b; i++) for (const p of T[order[i]]) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[k]); hi[k] = Math.max(hi[k], p[k]); }
    const id = nodes.length; nodes.push(null); let l = -1, r = -1;
    if (b - a > 6) { const e = V.sub(hi, lo), ax = e[0] > e[1] && e[0] > e[2] ? 0 : e[1] > e[2] ? 1 : 2, s = order.slice(a, b).sort((x, y) => cen[x][ax] - cen[y][ax]); for (let i = 0; i < s.length; i++) order[a + i] = s[i]; const m = (a + b) >> 1; l = build(a, m); r = build(m, b); }
    nodes[id] = { lo, hi, l, r, a, b }; return id;
  };
  build(0, T.length);
  const hit = (o, d) => {
    const st = [0], inv = d.map((v) => 1 / (Math.abs(v) < 1e-9 ? 1e-9 : v)); let best = dist;
    while (st.length) {
      const n = nodes[st.pop()]; let t0 = 0, t1 = best;
      for (let k = 0; k < 3; k++) { let a = (n.lo[k] - o[k]) * inv[k], b = (n.hi[k] - o[k]) * inv[k]; if (a > b) [a, b] = [b, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, b); }
      if (t0 > t1) continue;
      if (n.l >= 0) { st.push(n.l, n.r); continue; }
      for (let i = n.a; i < n.b; i++) {
        const [A, B, C] = T[order[i]], e1 = V.sub(B, A), e2 = V.sub(C, A), p = V.cross(d, e2), det = V.dot(e1, p); if (Math.abs(det) < 1e-12) continue;
        const s = V.sub(o, A), u = V.dot(s, p) / det; if (u < 0 || u > 1) continue; const q = V.cross(s, e1), v = V.dot(d, q) / det; if (v < 0 || u + v > 1) continue;
        const t = V.dot(e2, q) / det; if (t > 1e-4 && t < best) best = t;
      }
    }
    return best;
  };
  const R = rng(5), dirs = Array.from({ length: rays }, (_, i) => { const u = (i + 0.5) / rays, a = i * 2.399963 + R() * 0.2, r = Math.sqrt(u); return [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)]; });
  const cache = new Map();
  for (let i = 0; i < target.nv; i++) {
    const p = target.pos.slice(i * 3, i * 3 + 3), n = target.nrm.slice(i * 3, i * 3 + 3), kk = p.map((v) => Math.round(v * 1e4)).join() + n.map((v) => Math.round(v * 20)).join(); let a = cache.get(kk);
    if (a === undefined) {
      const t = V.norm(Math.abs(n[1]) < 0.9 ? V.cross(n, [0, 1, 0]) : V.cross(n, [1, 0, 0])), b = V.cross(n, t), o = V.add(p, V.mul(n, 0.004)); let s = 0;
      for (const d of dirs) { const w = [0, 1, 2].map((k) => t[k] * d[0] + b[k] * d[1] + n[k] * d[2]), h = hit(o, w) / dist; s += h * h * (3 - 2 * h) * 0.5 + h * 0.5; }
      a = Math.max(floor, Math.pow(s / rays, power)); cache.set(kk, a);
    }
    target.ao[i] = a;
  }
}

/** 顶点缓存优化不做；仅统计 */
export const stat = (m) => `${m.nv}v ${m.nt}t`;
