// 小镇建模工具：把倒角盒、车削体、管、积雪毯等直接写进类型化数组，最后按区块合并成一次绘制。
// 一个 Mesher = 一种材质 × 一个区块。三角形分三档：0 结构（投影用） 1 常规 2 细节（远处与低画质省略）。
import * as THREE from 'three';

const { cos, sin, PI, hypot, max, min, abs, sqrt, floor } = Math;
export const TAU = PI * 2;

/** 图层编号（见 assets/town/albedo.webp，4 列 × 6 行，从左到右从上到下）与平铺尺寸（米） */
export const LAYER = {
  plaster: [0, 2.6], timber: [1, 1.1], siding: [2, 1.9], paint: [3, 1.3], brick: [4, 1.55], ashlar: [5, 2.3], rubble: [6, 1.9], shingle: [7, 2.1],
  bark: [8, 1.0], cloth: [9, 0.42], thatch: [10, 1.5], snow: [11, 3.0], paver: [12, 2.2], smooth: [13, 1.6], leaf: [14, 1.5], deck: [15, 1.7],
  candy: [16, 1], misc: [17, 1], win0: [18, 1], win1: [19, 1], shop0: [20, 1], shop1: [21, 1], sign0: [22, 1], sign1: [23, 1],
};
const _c = new THREE.Color();
const tintCache = new Map();
/** 颜色字符串 → 线性 rgb 的平方根（0..255），在着色器里再平方回来，暗色不断层 */
function tint(s) { let t = tintCache.get(s); if (!t) { _c.set(s); t = [sqrt(_c.r) * 255, sqrt(_c.g) * 255, sqrt(_c.b) * 255]; tintCache.set(s, t); } return t; }

// ---- 值噪声（世界坐标，确定性） ----
const hash = (i, k) => { let h = Math.imul(i, 374761393) + Math.imul(k, 668265263) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function noise(x, y) {
  const i = floor(x), k = floor(y), fx = x - i, fy = y - k, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(i, k), b = hash(i + 1, k), c = hash(i, k + 1), d = hash(i + 1, k + 1);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}

// ---- 倒角盒拓扑模板：8 角 × 3 面 = 24 顶点，44 三角形 ----
const BOX = (() => {
  const cs = []; for (let i = 0; i < 8; i++) cs.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]);
  const P = [], N = []; for (const c of cs) for (let a = 0; a < 3; a++) { const p = c.map((v, k) => v * (k === a ? 1 : 0.8)), n = [0, 0, 0]; n[a] = c[a]; P.push(p); N.push(n); }
  const tri = [];
  const add = (a, b, c) => { const p = P[a], q = P[b], r = P[c], u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]], v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; const m = [0, 1, 2].map((k) => N[a][k] + N[b][k] + N[c][k]); if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) tri.push(a, c, b); else tri.push(a, b, c); };
  const id = (x, y, z, a) => ((x > 0 ? 1 : 0) + (y > 0 ? 2 : 0) + (z > 0 ? 4 : 0)) * 3 + a;
  const faces = []; // 每面两三角形，记录面序号以便跳过
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, q = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => { const p = []; p[a] = s; p[b] = u; p[c] = v; return id(p[0], p[1], p[2], a); }); const t0 = tri.length; add(q[0], q[1], q[2]); add(q[0], q[2], q[3]); faces.push([a, s, t0]); }
  for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, c = (a + 2) % 3; for (const u of [-1, 1]) for (const v of [-1, 1]) { const mk = (t, f) => { const p = []; p[a] = t; p[b] = u; p[c] = v; return id(p[0], p[1], p[2], f); }; const A = mk(-1, b), B = mk(1, b), C = mk(1, c), D = mk(-1, c); add(A, B, C); add(A, C, D); } }
  for (let i = 0; i < 8; i++) add(i * 3, i * 3 + 1, i * 3 + 2);
  return { cs, tri: Uint8Array.from(tri), plain: Uint8Array.from(tri.slice(0, 36)) };
})();

export class Mesher {
  constructor(name = '', v = 4096, t = 8192) {
    this.name = name; this.vn = 0; this.cap = v;
    this.P = new Float32Array(v * 3); this.N = new Int8Array(v * 4); this.U = new Float32Array(v * 2); this.C = new Uint8Array(v * 4); this.A = new Uint8Array(v * 4);
    this.I = [0, 1, 2].map(() => new Uint32Array(t)); this.tn = [0, 0, 0];
    this.m = new Float64Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]); this.stack = [];
    this.lay = 13; this.inv = 1; this.cr = this.cg = this.cb = 255; this.em = 0; this.sn = 0; this.ph = 0; this.ao = 1; this.lod = 1; this.gy = null; this.k = 0; this.mir = 1;
  }
  // ---- 状态 ----
  /** 选材质：层名、颜色、{s 积雪 0–1, e 自发光倍率 0–8, ph 闪烁相位 0–1（0 不闪）} */
  mat(name, color = '#ffffff', o) { const L = LAYER[name]; this.lay = L[0]; this.inv = 1 / L[1]; const t = tint(color); this.cr = t[0]; this.cg = t[1]; this.cb = t[2]; this.sn = o?.s !== undefined ? o.s * 255 : 0; this.em = o?.e ? min(255, o.e * 32) : 0; this.ph = o?.ph ? o.ph * 255 : 0; return this; }
  /** 细节档 0/1/2 */
  detail(n) { this.lod = n; return this; }
  push(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
    const m = this.m; this.stack.push(m, this.mir); const cy = cos(ry), s_y = sin(ry), cx = cos(rx), s_x = sin(rx), cz = cos(rz), s_z = sin(rz);
    // R = Ry·Rx·Rz
    const a0 = cy * cz + s_y * s_x * s_z, a1 = cx * s_z, a2 = -s_y * cz + cy * s_x * s_z, b0 = -cy * s_z + s_y * s_x * cz, b1 = cx * cz, b2 = s_y * s_z + cy * s_x * cz, c0 = s_y * cx, c1 = -s_x, c2 = cy * cx;
    return this._mul(a0 * sx, a1 * sx, a2 * sx, b0 * sy, b1 * sy, b2 * sy, c0 * sz, c1 * sz, c2 * sz, x, y, z);
  }
  _mul(a0, a1, a2, b0, b1, b2, c0, c1, c2, x, y, z) {
    const m = this.m, n = new Float64Array(12);
    for (let i = 0; i < 3; i++) { n[i] = m[i] * a0 + m[3 + i] * a1 + m[6 + i] * a2; n[3 + i] = m[i] * b0 + m[3 + i] * b1 + m[6 + i] * b2; n[6 + i] = m[i] * c0 + m[3 + i] * c1 + m[6 + i] * c2; n[9 + i] = m[i] * x + m[3 + i] * y + m[6 + i] * z + m[9 + i]; }
    this.m = n; const d = a0 * (b1 * c2 - b2 * c1) - b0 * (a1 * c2 - a2 * c1) + c0 * (a1 * b2 - a2 * b1); if (d < 0) this.mir = -this.mir; return this;
  }
  /** 从 a 指向 b 的局部坐标系：+Y 沿线段，原点在 a */
  along(ax, ay, az, bx, by, bz, roll = 0) {
    let dx = bx - ax, dy = by - ay, dz = bz - az; const l = hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    let ux = 0, uy = 0, uz = 1; if (abs(dz) > 0.92) { ux = 0; uy = 1; uz = 0; }
    let rx = dy * uz - dz * uy, ry = dz * ux - dx * uz, rz = dx * uy - dy * ux; const q = hypot(rx, ry, rz); rx /= q; ry /= q; rz /= q;
    let fx = ry * dz - rz * dy, fy = rz * dx - rx * dz, fz = rx * dy - ry * dx;
    if (roll) { const c = cos(roll), s = sin(roll), a = rx * c + fx * s, b = ry * c + fy * s, e = rz * c + fz * s; fx = fx * c - rx * s; fy = fy * c - ry * s; fz = fz * c - rz * s; rx = a; ry = b; rz = e; }
    this.stack.push(this.m, this.mir); this._mul(rx, ry, rz, dx, dy, dz, fx, fy, fz, ax, ay, az); this.len = l; return this;
  }
  pop() { this.mir = this.stack.pop(); this.m = this.stack.pop(); return this; }

  // ---- 底层写入 ----
  _need(v, t) {
    if (this.vn + v > this.cap) { let c = this.cap; while (c < this.vn + v) c = floor(c * 1.7) + 256; for (const [k, n] of [['P', 3], ['N', 4], ['U', 2], ['C', 4], ['A', 4]]) { const a = new this[k].constructor(c * n); a.set(this[k]); this[k] = a; } this.cap = c; }
    const I = this.I[this.lod], n = this.tn[this.lod]; if (n + t * 3 > I.length) { let c = I.length; while (c < n + t * 3) c = floor(c * 1.7) + 256; const a = new Uint32Array(c); a.set(I); this.I[this.lod] = a; }
  }
  v(x, y, z, nx, ny, nz, u, w) {
    const m = this.m, i = this.vn++, p = i * 3, q = i * 4; const X = m[0] * x + m[3] * y + m[6] * z + m[9], Y = m[1] * x + m[4] * y + m[7] * z + m[10], Z = m[2] * x + m[5] * y + m[8] * z + m[11];
    this.P[p] = X; this.P[p + 1] = Y; this.P[p + 2] = Z;
    // 非均匀缩放时法线用伴随矩阵近似：先除以各轴长度平方
    let a = nx, b = ny, c = nz; if (this.nonuni) { a /= m[0] * m[0] + m[1] * m[1] + m[2] * m[2]; b /= m[3] * m[3] + m[4] * m[4] + m[5] * m[5]; c /= m[6] * m[6] + m[7] * m[7] + m[8] * m[8]; }
    const NX = m[0] * a + m[3] * b + m[6] * c, NY = m[1] * a + m[4] * b + m[7] * c, NZ = m[2] * a + m[5] * b + m[8] * c, l = 127 / (sqrt(NX * NX + NY * NY + NZ * NZ) || 1);
    this.N[q] = NX * l; this.N[q + 1] = NY * l; this.N[q + 2] = NZ * l;
    this.U[i * 2] = u; this.U[i * 2 + 1] = w;
    let ao = this.ao; if (this.gy !== null) { const h = Y - this.gy; if (h < 0.55) ao *= 0.62 + 0.38 * max(0, h) / 0.55; }
    const C = this.C, A = this.A; C[q] = this.cr; C[q + 1] = this.cg; C[q + 2] = this.cb; C[q + 3] = ao * 255; A[q] = this.lay; A[q + 1] = this.em; A[q + 2] = this.sn; A[q + 3] = this.ph;
    return i;
  }
  t(a, b, c) { const l = this.lod, I = this.I[l]; let n = this.tn[l]; I[n++] = a; if (this.mir > 0) { I[n++] = b; I[n++] = c; } else { I[n++] = c; I[n++] = b; } this.tn[l] = n; }

  // ---- 基本体 ----
  /** 倒角盒：中心 (x,z)、底 y、宽高深 w h d、倒角 b；grain 指定木纹方向 'x'|'y'|'z' */
  box(x, y, z, w, h, d, b = 0.02, grain = 'y', skipBottom = false) {
    const hx = w / 2, hy = h / 2, hz = d / 2, cy = y + hy, plain = !(b > 0); b = plain ? 0 : min(b, hx * 0.49, hy * 0.49, hz * 0.49); this._need(24, 44);
    const s = this.inv, o0 = this.fixed ? 0 : hash(this.k, 11) * 7, o1 = this.fixed ? 0 : hash(this.k++, 23) * 7, base = this.vn, g = grain === 'x' ? 0 : grain === 'y' ? 1 : 2;
    for (let i = 0; i < 8; i++) {
      const c = BOX.cs[i], px = c[0] * hx, py = c[1] * hy, pz = c[2] * hz, ix = px - c[0] * b, iy = py - c[1] * b, iz = pz - c[2] * b;
      // X 面
      let u = iz, v = iy; if (g === 2) { u = iy; v = iz; } this.v(x + px, cy + iy, z + iz, c[0], 0, 0, u * s + o0, v * s + o1);
      u = ix; v = iz; if (g === 0) { u = iz; v = ix; } this.v(x + ix, cy + py, z + iz, 0, c[1], 0, u * s + o0, v * s + o1);
      u = ix; v = iy; if (g === 0) { u = iy; v = ix; } this.v(x + ix, cy + iy, z + pz, 0, 0, c[2], u * s + o0, v * s + o1);
    }
    const T = plain ? BOX.plain : BOX.tri; for (let i = 0; i < T.length; i += 3) { if (skipBottom && i >= 12 && i < 18) continue; this.t(base + T[i], base + T[i + 1], base + T[i + 2]); }
    return this;
  }
  /** 贴墙板条：背面与背缘省略（22 三角形）。(x,y) 为底边中点，从 z 凸出到 z+dep */
  panel(x, y, z, w, h, dep, b = 0.012, grain = 'y') {
    const hx = w / 2; b = min(b, hx * 0.49, h * 0.49, dep * 0.9); this._need(20, 22); const s = this.inv, o0 = hash(this.k, 11) * 7, o1 = hash(this.k++, 23) * 7, X = grain === 'x', f = (u, v) => (X ? [v * s + o0, u * s + o1] : [u * s + o0, v * s + o1]), B = this.vn, z1 = z + dep, zb = z1 - b;
    const P4 = [[-1, 0], [1, 0], [1, 1], [-1, 1]]; for (const [i, k] of P4) { const q = f(i * hx, k * h); this.v(x + i * (hx - b), y + (k ? h - b : b), z1, 0, 0, 1, q[0], q[1]); } // 0-3 正面
    for (const [i, k] of P4) { const q = f(i * hx, k * h); this.v(x + i * hx, y + (k ? h - b : b), zb, i, 0, 0, q[0], q[1]); const r = f(i * hx + i * dep, k * h); this.v(x + i * hx, y + (k ? h : 0), z, i, 0, 0, r[0], r[1]); } // 4-11 左右
    for (const [i, k] of P4) { const q = f(i * hx, k * h); this.v(x + i * (hx - b), y + k * h, zb, 0, k ? 1 : -1, 0, q[0], q[1]); const r = f(i * hx, k * h + (k ? dep : -dep)); this.v(x + i * hx, y + k * h, z, 0, k ? 1 : -1, 0, r[0], r[1]); } // 12-19 上下
    const t = (a, c, d) => this.t(B + a, B + c, B + d); t(0, 1, 2); t(0, 2, 3); const L = (i) => 4 + i * 2, U = (i) => 12 + i * 2;
    t(1, L(1), L(2)); t(1, L(2), 2); t(0, 3, L(3)); t(0, L(3), L(0)); t(3, 2, U(2)); t(3, U(2), U(3)); t(1, 0, U(0)); t(1, U(0), U(1));
    t(L(1), L(1) + 1, L(2) + 1); t(L(1), L(2) + 1, L(2)); t(L(3), L(3) + 1, L(0) + 1); t(L(3), L(0) + 1, L(0)); t(U(3), U(2), U(2) + 1); t(U(3), U(2) + 1, U(3) + 1); t(U(1), U(0), U(0) + 1); t(U(1), U(0) + 1, U(1) + 1);
    t(0, L(0), U(0)); t(1, U(1), L(1)); t(2, L(2), U(2)); t(3, U(3), L(3)); return this;
  }
  /** 平面内两点之间的贴墙木条 */
  strip(ax, ay, bx, by, z, w, dep, b = 0.012) { this.along(ax, ay, 0, bx, by, 0); this.panel(0, 0, z, w, this.len, dep, b, 'y'); return this.pop(); }
  /** 以墙面为单位平铺（不加随机偏移），用于大墙体：u/v 直接取局部坐标 */
  wall(x, y, z, w, h, d, b = 0.02) { this.fixed = true; this.box(x, y, z, w, h, d, b); this.fixed = false; return this; }
  /** 两点之间的梁，截面 w×h */
  beam(ax, ay, az, bx, by, bz, w, h = w, b = 0.015, roll = 0) { this.along(ax, ay, az, bx, by, bz, roll); this.box(0, 0, 0, w, this.len, h, b, 'y'); return this.pop(); }
  /** 任意四边形（逆时针），uv 可给 [u0,v0,u1,v1] */
  quad(p0, p1, p2, p3, uv, two = false) {
    this._need(8, 4); const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2], vx = p3[0] - p0[0], vy = p3[1] - p0[1], vz = p3[2] - p0[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const q = uv || [0, 0, hypot(ux, uy, uz) * this.inv, hypot(vx, vy, vz) * this.inv]; const a = this.v(...p0, nx, ny, nz, q[0], q[1]), b = this.v(...p1, nx, ny, nz, q[2], q[1]), c = this.v(...p2, nx, ny, nz, q[2], q[3]), d = this.v(...p3, nx, ny, nz, q[0], q[3]);
    this.t(a, b, c); this.t(a, c, d);
    if (two) { const a2 = this.v(...p0, -nx, -ny, -nz, q[0], q[1]), b2 = this.v(...p1, -nx, -ny, -nz, q[2], q[1]), c2 = this.v(...p2, -nx, -ny, -nz, q[2], q[3]), d2 = this.v(...p3, -nx, -ny, -nz, q[0], q[3]); this.t(a2, c2, b2); this.t(a2, d2, c2); }
    return this;
  }
  /** 车削体。pts=[[r,y],...] 从下到上；相邻两段夹角大时自动硬边 */
  lathe(x, y, z, pts, seg = 12, o = {}) {
    const n = pts.length, sm = o.smooth ?? 0.55, nr = []; // 每段法线
    for (let i = 0; i < n - 1; i++) { const dr = pts[i + 1][0] - pts[i][0], dy = pts[i + 1][1] - pts[i][1], l = hypot(dr, dy) || 1; nr.push([dy / l, -dr / l]); }
    const a0 = o.a0 || 0, a1 = o.a1 ?? TAU, s = this.inv, ur = o.ur ?? 0; let R = 0; for (const p of pts) R = max(R, p[0]); const uk = (a1 - a0) * (ur || R) * s; const us = o.wrap ? max(1, Math.round(uk)) : uk;
    this._need((n - 1) * 2 * (seg + 1), (n - 1) * seg * 2); let vv = 0; const o0 = hash(this.k++, 5) * 3;
    for (let i = 0; i < n - 1; i++) {
      const [r0, y0] = pts[i], [r1, y1] = pts[i + 1], N = nr[i]; let A = N, B = N;
      if (i > 0) { const q = nr[i - 1]; if (q[0] * N[0] + q[1] * N[1] > sm) A = [q[0] + N[0], q[1] + N[1]]; } if (i < n - 2) { const q = nr[i + 1]; if (q[0] * N[0] + q[1] * N[1] > sm) B = [q[0] + N[0], q[1] + N[1]]; }
      const L = hypot(r1 - r0, y1 - y0) * s, base = this.vn;
      for (let k = 0; k <= seg; k++) { const a = a0 + (a1 - a0) * k / seg, c = cos(a), d = sin(a), u = k / seg * us + o0, w = o.wob ? 1 + o.wob * noise(c * 2.1 + x + i, d * 2.1 + z) : 1; this.v(x + c * r0 * w, y + y0, z + d * r0 * w, c * A[0], A[1], d * A[0], u, vv); this.v(x + c * r1 * w, y + y1, z + d * r1 * w, c * B[0], B[1], d * B[0], u, vv + L); }
      for (let k = 0; k < seg; k++) { const a = base + k * 2; if (r0 > 1e-5) this.t(a, a + 1, a + 2); if (r1 > 1e-5) this.t(a + 2, a + 1, a + 3); }
      vv += L;
    }
    return this;
  }
  /** 倒角圆柱/圆台 */
  cyl(x, y, z, r0, r1, h, seg = 10, b = 0.015) { const p = b > 0 ? [[0, 0], [r0 - b, 0], [r0, b], [r1, h - b], [r1 - b, h], [0, h]] : [[r0, 0], [r1, h]]; return this.lathe(x, y, z, p, seg); }
  sphere(x, y, z, r, seg = 10, sy = 1, rings = max(4, seg >> 1), from = 0) { const p = []; for (let i = 0; i <= rings; i++) { const a = -PI / 2 + (from + (1 - from) * i / rings) * PI; p.push([abs(cos(a)) < 1e-6 ? 0 : cos(a) * r, sin(a) * r * sy]); } return this.lathe(x, y, z, p, seg, { smooth: -1 }); }
  /** 小灯泡：8 面体加平滑法线 */
  bulb(x, y, z, r, sy = 1.25) {
    this._need(6, 8); const a = this.v(x, y + r * sy, z, 0, 1, 0, 0, 0), b = this.v(x, y - r * sy, z, 0, -1, 0, 0, 0), c = [[1, 0], [0, 1], [-1, 0], [0, -1]].map(([i, k]) => this.v(x + i * r, y, z + k * r, i, 0, k, 0, 0));
    for (let i = 0; i < 4; i++) { this.t(c[i], a, c[(i + 1) % 4]); this.t(c[(i + 1) % 4], b, c[i]); } return this;
  }
  /** 管道。pts=[[x,y,z],...]；taper 尾端半径倍率；candy 时 uv 走螺旋条纹 */
  tube(pts, r, seg = 6, o = {}) {
    const n = pts.length; this._need(n * (seg + 1) + 2, (n - 1) * seg * 2 + seg * 2); const T = [];
    for (let i = 0; i < n; i++) { const a = pts[max(0, i - 1)], b = pts[min(n - 1, i + 1)], d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = hypot(...d) || 1; T.push([d[0] / l, d[1] / l, d[2] / l]); }
    let u = abs(T[0][1]) < 0.9 ? [0, 1, 0] : [1, 0, 0], len = 0; const base = this.vn, C = TAU * r, so = o.candy ? 0 : hash(this.k++, 3) * 4;
    for (let i = 0; i < n; i++) {
      const t = T[i], q = u[0] * t[0] + u[1] * t[1] + u[2] * t[2]; u = [u[0] - t[0] * q, u[1] - t[1] * q, u[2] - t[2] * q]; const l = hypot(...u) || 1; u = [u[0] / l, u[1] / l, u[2] / l];
      const w = [t[1] * u[2] - t[2] * u[1], t[2] * u[0] - t[0] * u[2], t[0] * u[1] - t[1] * u[0]]; if (i) len += hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
      const R = r * (o.taper ? 1 + (o.taper - 1) * i / (n - 1) : 1) * (o.rad ? o.rad(i / (n - 1)) : 1);
      for (let k = 0; k <= seg; k++) { const a = k / seg * TAU, c = cos(a), s = sin(a), nx = u[0] * c + w[0] * s, ny = u[1] * c + w[1] * s, nz = u[2] * c + w[2] * s; this.v(pts[i][0] + nx * R, pts[i][1] + ny * R, pts[i][2] + nz * R, nx, ny, nz, o.candy ? k / seg : k / seg * C * this.inv + so, o.candy ? len / (C * o.candy) : len * this.inv); }
    }
    for (let i = 0; i < n - 1; i++) for (let k = 0; k < seg; k++) { const a = base + i * (seg + 1) + k, b = a + seg + 1; this.t(a, a + 1, b); this.t(a + 1, b + 1, b); }
    if (o.caps !== false) for (const e of [0, n - 1]) { const s = e ? 1 : -1, c = this.v(...pts[e], T[e][0] * s, T[e][1] * s, T[e][2] * s, 0, 0), q = base + e * (seg + 1); for (let k = 0; k < seg; k++) if (e) this.t(c, q + k, q + k + 1); else this.t(c, q + k + 1, q + k); }
    return this;
  }
  /** 参数曲面：f(u,v) → [x,y,z]，法线由差分得到。us/vs 为参数数组；du/dv 朝向决定正面 */
  surf(us, vs, f, o = {}) {
    const a = us.length, b = vs.length, G = new Float64Array(a * b * 3), s = this.inv; this._need(a * b, (a - 1) * (b - 1) * 2);
    for (let i = 0; i < a; i++) for (let k = 0; k < b; k++) { const p = f(us[i], vs[k], i, k), q = (i * b + k) * 3; G[q] = p[0]; G[q + 1] = p[1]; G[q + 2] = p[2]; }
    const base = this.vn, at = (i, k) => (min(a - 1, max(0, i)) * b + min(b - 1, max(0, k))) * 3, sg = o.flip ? -1 : 1;
    for (let i = 0; i < a; i++) for (let k = 0; k < b; k++) {
      const p = at(i, k), u0 = at(i - 1, k), u1 = at(i + 1, k), v0 = at(i, k - 1), v1 = at(i, k + 1);
      const ux = G[u1] - G[u0], uy = G[u1 + 1] - G[u0 + 1], uz = G[u1 + 2] - G[u0 + 2], vx = G[v1] - G[v0], vy = G[v1 + 1] - G[v0 + 1], vz = G[v1 + 2] - G[v0 + 2];
      let nx = (vy * uz - vz * uy) * sg, ny = (vz * ux - vx * uz) * sg, nz = (vx * uy - vy * ux) * sg; if (nx * nx + ny * ny + nz * nz < 1e-14) ny = 1;
      if (o.uv) { const q = o.uv(us[i], vs[k], i, k); this.v(G[p], G[p + 1], G[p + 2], nx, ny, nz, q[0], q[1]); } else this.v(G[p], G[p + 1], G[p + 2], nx, ny, nz, G[p] * s, G[p + 2] * s);
    }
    for (let i = 0; i < a - 1; i++) for (let k = 0; k < b - 1; k++) { const q = base + i * b + k; if (o.flip) { this.t(q, q + b, q + 1); this.t(q + 1, q + b, q + b + 1); } else { this.t(q, q + 1, q + b); this.t(q + 1, q + b + 1, q + b); } }
    return this;
  }
  /** 平顶积雪垫：矩形 w×d，厚 t，四边外溢 ov 并垂下 dr，圆润收边 */
  snowPad(x, y, z, w, d, t, o = {}) {
    const ov = o.ov ?? 0.04, dr = o.dr ?? 0.05, hw = w / 2 + ov, hd = d / 2 + ov, e = min(0.3, hw * 0.45, hd * 0.45), wob = o.wob ?? 1, m = this.m;
    const lo = o.lo ?? min(w, d) < 0.36, ax = (h, n) => { if (lo) { const r = [-h, -h + e * 0.16, -h + e]; for (let i = 1; i < n; i++) r.push(-h + e + (2 * h - 2 * e) * i / n); r.push(h - e, h - e * 0.16, h); return r; } const r = [-h, -h, -h + e * 0.1, -h + e * 0.38, -h + e]; for (let i = 1; i < n; i++) r.push(-h + e + (2 * h - 2 * e) * i / n); r.push(h - e, h - e * 0.38, h - e * 0.1, h, h); return r; };
    const nx = max(1, Math.round((2 * hw - 2 * e) / (o.step ?? 0.7))), nz = max(1, Math.round((2 * hd - 2 * e) / (o.step ?? 0.7))), us = ax(hw, nx), vs = ax(hd, nz), P = [0, 0.02, 0.5, 0.86, 1];
    const pr = lo ? (i, n) => [0, 0.62, 1][min(2, i, n - 1 - i)] : (i, n) => P[min(4, i, n - 1 - i)], na = us.length, nb = vs.length, ox = m[9] + m[0] * x + m[6] * z, oz = m[11] + m[2] * x + m[8] * z;
    return this.surf(us, vs, (u, v, i, k) => {
      const q = pr(i, na) * pr(k, nb), rim = min(i, na - 1 - i, k, nb - 1 - k) === 0, n = noise((ox + u) * 1.3, (oz + v) * 1.3) * wob;
      const cx = abs(u) / hw, cz = abs(v) / hd, sq = 1 - 0.07 * cx * cx * cx * cz * cz * cz;                 // 四角略微收圆
      if (rim) return [x + u * sq * 0.985, y - dr * (0.7 + 0.5 * n), z + v * sq * 0.985];
      return [x + u * sq, y + t * q * (1 + 0.28 * n) - (1 - q) * dr * 0.35, z + v * sq];
    });
  }
  /** 圆顶积雪（木桶、灯帽、石墩） */
  snowCap(x, y, z, r, t, seg = 10, dr = 0.04) { return this.lathe(x, y, z, [[r * 0.985, -dr], [r * 1.03, t * 0.18], [r * 0.97, t * 0.55], [r * 0.76, t * 0.86], [r * 0.4, t * 0.98], [0, t]], seg, { smooth: -1, wob: 0.045 }); }
  /** 雪材质快捷方式 */
  snow(c = '#eaf1fb') { return this.mat('snow', c, { s: 1 }); }

  // ---- 复用 ----
  /** 把另一个 Mesher 的全部内容按当前矩阵拷进来（颜色可整体乘 tintK） */
  stamp(src, o = {}) {
    const n = src.vn, m = this.m, b = this.vn; const lod = this.lod; this._need(n, 0);
    for (let l = 0; l < 3; l++) { this.lod = l; this._need(0, src.tn[l] / 3); } this.lod = lod;
    const l0 = 127 / hypot(m[0], m[1], m[2]) / 127, sP = src.P, sN = src.N, P = this.P, N = this.N; let p = b * 3, q = b * 4;
    for (let i = 0, a = 0, c = 0; i < n; i++, a += 3, c += 4, p += 3, q += 4) {
      const x = sP[a], y = sP[a + 1], z = sP[a + 2], u = sN[c], v = sN[c + 1], w = sN[c + 2];
      P[p] = m[0] * x + m[3] * y + m[6] * z + m[9]; P[p + 1] = m[1] * x + m[4] * y + m[7] * z + m[10]; P[p + 2] = m[2] * x + m[5] * y + m[8] * z + m[11];
      N[q] = (m[0] * u + m[3] * v + m[6] * w) * l0; N[q + 1] = (m[1] * u + m[4] * v + m[7] * w) * l0; N[q + 2] = (m[2] * u + m[5] * v + m[8] * w) * l0;
    }
    this.U.set(src.U.subarray(0, n * 2), b * 2); this.C.set(src.C.subarray(0, n * 4), b * 4); this.A.set(src.A.subarray(0, n * 4), b * 4);
    if (o.tint) { const t = tint(o.tint); for (let i = b * 4, e = (b + n) * 4; i < e; i += 4) { this.C[i] = this.C[i] * t[0] / 255; this.C[i + 1] = this.C[i + 1] * t[1] / 255; this.C[i + 2] = this.C[i + 2] * t[2] / 255; } }
    this.vn += n;
    for (let l = 0; l < 3; l++) { const s = src.I[l], c = src.tn[l], D = this.I[l]; let k = this.tn[l]; if (this.mir > 0) for (let i = 0; i < c; i++) D[k++] = s[i] + b; else for (let i = 0; i < c; i += 3) { D[k++] = s[i] + b; D[k++] = s[i + 2] + b; D[k++] = s[i + 1] + b; } this.tn[l] = k; }
    return this;
  }
  /** 三角形总数 */
  get tris() { return (this.tn[0] + this.tn[1] + this.tn[2]) / 3; }
  /** 转成 BufferGeometry；userData.lod = [结构, +常规, 全部] 的索引数量 */
  geometry() {
    const n = this.vn, g = new THREE.BufferGeometry(), T = this.tn, tot = T[0] + T[1] + T[2], I = n > 65535 ? new Uint32Array(tot) : new Uint16Array(tot); let k = 0;
    for (let l = 0; l < 3; l++) { I.set(this.I[l].subarray(0, T[l]), k); k += T[l]; }
    g.setAttribute('position', new THREE.BufferAttribute(this.P.slice(0, n * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.N.slice(0, n * 4), 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(this.U.slice(0, n * 2), 2));
    g.setAttribute('aCol', new THREE.BufferAttribute(this.C.slice(0, n * 4), 4, true)); g.setAttribute('aMat', new THREE.BufferAttribute(this.A.slice(0, n * 4), 4, false)); g.setIndex(new THREE.BufferAttribute(I, 1));
    g.userData.lod = [T[0], T[0] + T[1], tot]; g.computeBoundingSphere(); g.computeBoundingBox(); return g;
  }
}
