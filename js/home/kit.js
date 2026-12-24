// 家具几何小工具：用圆角盒、圆柱、球、旋转体拼一件东西，全部带顶点色，按材质合并成一份几何。
// 三组材质：0 亚光（木头、布）· 1 光滑（釉面、金属）· 2 发光（灯泡、火、屏幕）。不用任何图片素材。
import * as THREE from 'three';

const C = new THREE.Color(), M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), P = new THREE.Vector3(), S = new THREE.Vector3(), V = new THREE.Vector3(), N = new THREE.Vector3(), N3 = new THREE.Matrix3();

/** 圆角盒：每条棱两段，底面中心在原点 */
function rbox(w, h, d, r) {
  r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3); const g = new THREE.BoxGeometry(1, 1, 1, 3, 3, 3), p = g.attributes.position, n = g.attributes.normal, half = [w / 2, h / 2, d / 2];
  for (let i = 0; i < p.count; i++) {
    const q = [p.getX(i), p.getY(i), p.getZ(i)], o = q.map((v) => (Math.abs(v) > 0.4 ? Math.sign(v) : 0)), l = Math.hypot(...o) || 1;
    const inn = q.map((v, k) => Math.sign(v) * (half[k] - r)); p.setXYZ(i, inn[0] + (o[0] / l) * r, inn[1] + (o[1] / l) * r + h / 2, inn[2] + (o[2] / l) * r); n.setXYZ(i, o[0] / l, o[1] / l, o[2] / l);
  }
  return g;
}

export class Kit {
  constructor() { this.part = [[], [], []]; }
  /** 把一个 three 几何加进来：color 可以是颜色，也可以是 (x,y,z)→颜色 */
  add(g, color, x = 0, y = 0, z = 0, o = {}) {
    Q.setFromEuler(E.set(o.rx || 0, o.ry || 0, o.rz || 0, o.order || 'YXZ')); S.set(o.sx || 1, o.sy || 1, o.sz || 1); M.compose(P.set(x, y, z), Q, S); if (this.base) M.premultiply(this.base); N3.getNormalMatrix(M);
    const p = g.attributes.position, n = g.attributes.normal, ix = g.index, cnt = ix ? ix.count : p.count, fn = typeof color === 'function'; if (!fn) C.set(color);
    const pos = new Float32Array(cnt * 3), nor = new Float32Array(cnt * 3), col = new Float32Array(cnt * 3), m = o.m || 0;
    for (let i = 0; i < cnt; i++) {
      const k = ix ? ix.getX(i) : i; if (fn) { const t = i - (i % 3), a = ix ? ix.getX(t) : t, b = ix ? ix.getX(t + 1) : t + 1, c = ix ? ix.getX(t + 2) : t + 2; C.set(color((p.getX(a) + p.getX(b) + p.getX(c)) / 3, (p.getY(a) + p.getY(b) + p.getY(c)) / 3, (p.getZ(a) + p.getZ(b) + p.getZ(c)) / 3)); }
      V.fromBufferAttribute(p, k).applyMatrix4(M); N.fromBufferAttribute(n, k).applyMatrix3(N3).normalize();
      const sh = m === 2 ? 1 : 0.84 + 0.16 * Math.min(1, N.y * 0.5 + 0.75);            // 朝下的面压暗一点，省掉环境遮蔽
      V.toArray(pos, i * 3); N.toArray(nor, i * 3); col[i * 3] = C.r * sh; col[i * 3 + 1] = C.g * sh; col[i * 3 + 2] = C.b * sh;
    }
    this.part[m].push([pos, nor, col]); g.dispose(); return this;
  }
  /** 在一个局部坐标里搭：at(x,y,z,ry,fn) */
  at(x, y, z, ry, fn) { const old = this.base; this.base = new THREE.Matrix4().makeRotationY(ry).setPosition(x, y, z); if (old) this.base.premultiply(old); fn(this); this.base = old; return this; }
  box(w, h, d, c, x, y, z, o = {}) { if (o.r) return this.add(rbox(w, h, d, o.r), c, x, y, z, o); const g = new THREE.BoxGeometry(w, h, d); g.translate(0, h / 2, 0); return this.add(g, c, x, y, z, o); }
  cyl(a, b, h, c, x, y, z, o = {}) { const g = new THREE.CylinderGeometry(a, b, h, o.n || 14, 1, !!o.open, 0, o.arc || Math.PI * 2); g.translate(0, h / 2, 0); return this.add(o.flat ? flat(g) : g, c, x, y, z, o); }
  ball(r, c, x, y, z, o = {}) { const n = o.n || 12; return this.add(new THREE.SphereGeometry(r, n, Math.max(5, Math.round(n * 0.65)), 0, Math.PI * 2, 0, o.cap || Math.PI), c, x, y, z, o); }
  lathe(pts, c, x, y, z, o = {}) { return this.add(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), o.n || 18), c, x, y, z, o); }
  ring(R, r, c, x, y, z, o = {}) { return this.add(new THREE.TorusGeometry(R, r, o.k || 7, o.n || 20, o.arc || Math.PI * 2), c, x, y, z, o); }
  tube(pts, r, c, o = {}) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), !!o.loop), o.n || pts.length * 4, r, o.k || 6, !!o.loop), c, 0, 0, 0, o); }
  /** 平面图形挤出：pts 在 xy 平面，厚度朝 +z */
  slab(pts, t, c, x, y, z, o = {}) { const s = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1]))); return this.add(new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: !!o.bevel, bevelSize: o.bevel || 0, bevelThickness: o.bevel || 0, bevelSegments: 1 }), c, x, y, z, o); }
  star(R, t, c, x, y, z, o = {}) { const k = o.k || 5, q = o.in || 0.45, a = []; for (let i = 0; i < k * 2; i++) { const r = i % 2 ? R * q : R, g = (i / (k * 2)) * Math.PI * 2 + Math.PI / 2; a.push([Math.cos(g) * r, Math.sin(g) * r]); } return this.slab(a, t, c, x, y, z, o); }
  /** 织物：nx×nz 个小格，每格一个颜色（返回空就不织），铺在 y 高度 */
  knit(w, d, nx, nz, y, fn) {
    const pos = [], nor = [], col = [], a = w / nx, b = d / nz;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx;) {
      const f = (q) => fn(q, j, (q + 0.5) / nx * 2 - 1, (j + 0.5) / nz * 2 - 1) || 0, c = f(i), from = i; while (++i < nx && f(i) === c); if (!c) continue;       // 同色的一段织成一条
      C.set(c); const s = 0.95 + 0.05 * (j & 1), x = from * a - w / 2, X = i * a - w / 2, z = j * b - d / 2;
      pos.push(x, y, z, x, y, z + b, X, y, z, X, y, z, x, y, z + b, X, y, z + b); for (let k = 0; k < 6; k++) { nor.push(0, 1, 0); col.push(C.r * s, C.g * s, C.b * s); }
    }
    this.part[0].push([new Float32Array(pos), new Float32Array(nor), new Float32Array(col)]); return this;
  }
  /** 直接给三角形顶点，整片同一个法线；c 是颜色，或线性的 [r, g, b] */
  raw(a, n, c, m = 0) { if (Array.isArray(c)) C.setRGB(...c); else C.set(c); const q = a.length / 3, nor = new Float32Array(a.length), col = new Float32Array(a.length); for (let i = 0; i < q; i++) { nor.set(n, i * 3); C.toArray(col, i * 3); } this.part[m].push([new Float32Array(a), nor, col]); return this; }
  /** 合并：一份几何，按材质分组；mats 是用到的材质编号 */
  done() {
    const all = this.part.flat(), n = all.reduce((s, q) => s + q[0].length, 0), g = new THREE.BufferGeometry(), out = [0, 1, 2].map(() => new Float32Array(n)); let at = 0; g.userData.mats = [];
    this.part.forEach((l, m) => { const from = at / 3; for (const q of l) { q.forEach((a, k) => out[k].set(a, at)); at += q[0].length; } if (l.length) { g.addGroup(from, at / 3 - from, g.userData.mats.length); g.userData.mats.push(m); } });
    g.setAttribute('position', new THREE.BufferAttribute(out[0], 3)); g.setAttribute('normal', new THREE.BufferAttribute(out[1], 3)); g.setAttribute('color', new THREE.BufferAttribute(out[2], 3)); g.computeBoundingBox(); g.computeBoundingSphere(); this.part = null; return g;
  }
}
function flat(g) { const q = g.toNonIndexed(); q.computeVertexNormals(); g.dispose(); return q; }
/** 固定种子的小随机，同一件东西每台设备长得一样 */
export const dice = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
