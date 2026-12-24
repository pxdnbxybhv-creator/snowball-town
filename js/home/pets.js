// 六种宠物：代码拼的小模型（身体、头、四条腿、尾巴分开），走路、坐下、睡觉、吃东西、被摸都是算出来的动作。
// 正面朝 +z；高度大约 0.45–0.75 米。逛到哪里由每台设备自己算，不走服务器（只是好看，不影响数值）。
import * as THREE from 'three';
import { Kit } from './kit.js';

const PI = Math.PI, INK = '#221d28';
const part = (fn) => { const k = new Kit(); fn(k); return k.done(); };
const eyes = (k, x, y, z, r = 0.02) => { for (const s of [-1, 1]) k.ball(r, INK, s * x, y, z, { n: 8, m: 1 }).ball(r * 0.35, '#ffffff', s * x + r * 0.3, y + r * 0.4, z + r * 0.8, { n: 5, m: 2 }); };
const scarf = (k, R, y, z, c, rx = 0) => k.ring(R, 0.026, c, 0, y, z, { rx: PI / 2 + rx, k: 7, n: 18 }).box(0.05, 0.13, 0.022, c, R * 0.45, y - 0.13, z + R * 0.95, { r: 0.008, rz: 0.15 });

/** 每种：body / head / leg / tail 的几何与挂点；hip 为腿根高度，lay 为趴下时身体降多少 */
const SHAPE = {
  cat: { hip: 0.17, at: [0.07, 0.13], neck: [0, 0.34, 0.17], tail: [0, 0.3, -0.19], sway: 1,
    body: (k) => { k.ball(0.115, '#e39a52', 0, 0.25, 0, { sz: 1.85, n: 14 }).ball(0.085, '#f4f1ee', 0, 0.225, 0.11, { sz: 1.2, n: 10 }); for (const z of [-0.09, -0.01, 0.07]) k.ring(0.108, 0.011, '#c0763a', 0, 0.255, z, { arc: PI, k: 5, n: 12 }); scarf(k, 0.085, 0.315, 0.155, '#418a62', -0.5); },
    head: (k) => { k.ball(0.125, '#e39a52', 0, 0.05, 0.03, { sy: 0.92, n: 16 }).ball(0.062, '#f4f1ee', 0, 0.015, 0.115, { sy: 0.75, n: 10 }).ball(0.014, '#ee9bab', 0, 0.04, 0.172, { n: 6 }); eyes(k, 0.052, 0.068, 0.136); for (const s of [-1, 1]) k.cyl(0, 0.045, 0.085, '#e39a52', s * 0.075, 0.135, 0.02, { n: 4, rz: -s * 0.22 }).cyl(0, 0.026, 0.055, '#ee9bab', s * 0.075, 0.14, 0.036, { n: 4, rz: -s * 0.22 }).box(0.09, 0.004, 0.004, '#ffffff', s * 0.09, 0.022, 0.145, { rz: s * 0.12 }); },
    leg: (k) => k.cyl(0.03, 0.026, 0.16, '#e39a52', 0, -0.16, 0, { n: 8 }).ball(0.034, '#f4f1ee', 0, -0.155, 0.01, { sy: 0.6, sz: 1.2, n: 8 }), tl: (k) => k.tube([[0, 0, 0], [0, 0.08, -0.09], [0, 0.2, -0.11], [0.02, 0.29, -0.06]], 0.024, '#e39a52', { k: 7 }).ball(0.028, '#f4f1ee', 0.02, 0.295, -0.057, { n: 7 }) },
  dog: { hip: 0.19, at: [0.08, 0.15], neck: [0, 0.37, 0.2], tail: [0, 0.34, -0.21], wag: 1,
    body: (k) => { k.ball(0.13, '#cf8a4c', 0, 0.28, 0, { sz: 1.8, n: 14 }).ball(0.1, '#fbeed8', 0, 0.25, 0.12, { sz: 1.15, n: 10 }); scarf(k, 0.095, 0.35, 0.17, '#cf4650', -0.45); },
    head: (k) => { k.ball(0.13, '#cf8a4c', 0, 0.06, 0.02, { sy: 0.95, n: 16 }).ball(0.075, '#fbeed8', 0, 0.02, 0.12, { sy: 0.8, sz: 1.15, n: 10 }).ball(0.024, INK, 0, 0.055, 0.2, { sy: 0.8, n: 8, m: 1 }).ball(0.022, '#ee7d8c', 0, -0.03, 0.17, { sy: 0.5, n: 6 }); eyes(k, 0.055, 0.09, 0.128, 0.021); for (const s of [-1, 1]) k.ball(0.05, '#b87a42', s * 0.125, 0.06, 0.0, { sy: 1.7, sx: 0.5, rz: s * 0.25, n: 9 }).ball(0.018, '#fbeed8', s * 0.05, 0.125, 0.115, { sy: 0.6, n: 6 }); },
    leg: (k) => k.cyl(0.036, 0.032, 0.18, '#cf8a4c', 0, -0.18, 0, { n: 8 }).ball(0.042, '#fbeed8', 0, -0.17, 0.012, { sy: 0.6, sz: 1.2, n: 8 }), tl: (k) => k.tube([[0, 0, 0], [0, 0.09, -0.07], [0, 0.18, -0.04], [0, 0.2, 0.03]], 0.034, '#cf8a4c', { k: 7 }).ball(0.036, '#fbeed8', 0, 0.2, 0.035, { n: 7 }) },
  bunny: { hip: 0.1, at: [0.065, 0.08], neck: [0, 0.27, 0.1], tail: [0, 0.18, -0.16],
    body: (k) => { k.ball(0.125, '#f6f1ec', 0, 0.17, -0.02, { sz: 1.25, n: 14 }).ball(0.08, '#ffffff', 0, 0.15, 0.08, { n: 10 }); scarf(k, 0.075, 0.24, 0.08, '#5b84c4', -0.4); },
    head: (k) => { k.ball(0.105, '#f6f1ec', 0, 0.04, 0.02, { sy: 0.95, n: 15 }).ball(0.045, '#ffffff', 0, 0.01, 0.095, { sy: 0.8, n: 9 }).ball(0.012, '#ee9bab', 0, 0.035, 0.136, { n: 6 }); eyes(k, 0.05, 0.058, 0.103, 0.017); for (const s of [-1, 1]) k.ball(0.034, '#f6f1ec', s * 0.045, 0.2, -0.01, { sy: 3.2, sz: 0.6, rz: -s * 0.14, n: 9 }).ball(0.02, '#f3b6c1', s * 0.045, 0.2, 0.006, { sy: 3.4, sz: 0.5, rz: -s * 0.14, n: 8 }); },
    leg: (k) => k.ball(0.04, '#f6f1ec', 0, -0.065, 0.015, { sz: 1.5, sy: 0.9, n: 8 }), tl: (k) => k.ball(0.05, '#ffffff', 0, 0, 0, { n: 9 }) },
  penguin: { hip: 0.07, at: [0.055, 0], neck: [0, 0.36, 0.01], tail: [0, 0.1, -0.12], two: 1,
    body: (k) => { k.ball(0.14, '#3a4b6e', 0, 0.21, 0, { sy: 1.3, n: 16 }).ball(0.118, '#fbf8f0', 0, 0.2, 0.042, { sy: 1.32, n: 14 }); scarf(k, 0.105, 0.345, 0.0, '#cf4650'); for (const s of [-1, 1]) k.ball(0.04, '#3a4b6e', s * 0.145, 0.22, 0, { sy: 2.5, sx: 0.45, rz: s * 0.28, n: 8 }); },
    head: (k) => { k.ball(0.115, '#3a4b6e', 0, 0.06, 0, { n: 16 }); for (const s of [-1, 1]) k.ball(0.055, '#fbf8f0', s * 0.036, 0.05, 0.066, { n: 10 }).ball(0.022, '#f3a7a7', s * 0.078, 0.022, 0.078, { sz: 0.5, n: 6 }); eyes(k, 0.042, 0.075, 0.112, 0.016); k.cyl(0, 0.03, 0.065, '#f2a53c', 0, 0.045, 0.105, { rx: PI / 2, n: 7, sx: 1.25 }); k.lathe([[0.075, 0], [0.07, 0.03], [0.035, 0.1], [0, 0.14]], '#cf4650', 0, 0.13, -0.01, { n: 12, rx: -0.12 }).ring(0.074, 0.018, '#fbf8f0', 0, 0.138, -0.01, { rx: PI / 2 - 0.12, k: 6 }).ball(0.026, '#fbf8f0', 0, 0.275, -0.03, { n: 7 }); },
    leg: (k) => k.ball(0.05, '#f2a53c', 0, -0.052, 0.03, { sy: 0.36, sz: 1.3, n: 8 }), tl: (k) => k.cyl(0, 0.045, 0.08, '#3a4b6e', 0, -0.02, 0.02, { rx: -1.1, n: 6 }) },
  fox: { hip: 0.18, at: [0.07, 0.14], neck: [0, 0.36, 0.19], tail: [0, 0.28, -0.2], sway: 1,
    body: (k) => { k.ball(0.115, '#eef1f7', 0, 0.265, 0, { sz: 1.95, n: 14 }).ball(0.09, '#ffffff', 0, 0.245, 0.125, { sz: 1.15, n: 10 }); scarf(k, 0.085, 0.335, 0.165, '#5b84c4', -0.45); },
    head: (k) => { k.ball(0.12, '#eef1f7', 0, 0.05, 0.02, { sy: 0.9, n: 16 }).cyl(0.018, 0.075, 0.13, '#ffffff', 0, 0.02, 0.08, { rx: PI / 2 - 0.05, n: 10, sz: 1 }).ball(0.02, INK, 0, 0.022, 0.215, { n: 7, m: 1 }); eyes(k, 0.054, 0.078, 0.118, 0.019); for (const s of [-1, 1]) k.cyl(0, 0.055, 0.13, '#eef1f7', s * 0.076, 0.115, 0.005, { n: 4, rz: -s * 0.2 }).cyl(0, 0.032, 0.085, '#8c97b5', s * 0.076, 0.122, 0.024, { n: 4, rz: -s * 0.2 }).ball(0.05, '#ffffff', s * 0.07, 0.018, 0.075, { sy: 0.7, n: 8 }); },
    leg: (k) => k.cyl(0.031, 0.027, 0.17, '#8c97b5', 0, -0.17, 0, { n: 8 }).cyl(0.034, 0.033, 0.06, '#eef1f7', 0, -0.05, 0, { n: 8 }).ball(0.033, '#8c97b5', 0, -0.162, 0.01, { sy: 0.6, sz: 1.2, n: 7 }), tl: (k) => k.ball(0.085, '#eef1f7', 0, 0.07, -0.13, { sz: 2, rx: 0.5, n: 12 }).ball(0.062, '#ffffff', 0, 0.145, -0.255, { sz: 1.4, rx: 0.5, n: 10 }) },
  fawn: { hip: 0.32, at: [0.075, 0.15], neck: [0, 0.56, 0.23], tail: [0, 0.46, -0.21],
    body: (k) => { k.ball(0.125, '#c08a58', 0, 0.42, 0, { sz: 1.8, n: 14 }).ball(0.095, '#f6e6cc', 0, 0.38, 0.02, { sz: 1.9, n: 10 }).cyl(0.058, 0.078, 0.2, '#c08a58', 0, 0.42, 0.16, { rx: 0.45, n: 10 }); for (const [x, z] of [[0.6, -0.1], [-0.5, -0.05], [0.35, 0.03], [-0.7, 0.07], [0.1, -0.14], [-0.15, 0.0]]) k.ball(0.016, '#fff4e4', Math.sin(x) * 0.12, 0.42 + Math.cos(x) * 0.12, z, { n: 6 }); scarf(k, 0.072, 0.52, 0.205, '#cf4650', -0.45); },
    head: (k) => { k.ball(0.1, '#c08a58', 0, 0.06, 0.03, { sz: 1.1, n: 14 }).ball(0.055, '#f6e6cc', 0, 0.03, 0.125, { sz: 1.1, sy: 0.85, n: 10 }).ball(0.022, '#cf4650', 0, 0.045, 0.185, { n: 8, m: 1 }); eyes(k, 0.058, 0.08, 0.108, 0.019); for (const s of [-1, 1]) k.ball(0.04, '#c08a58', s * 0.115, 0.115, -0.01, { sx: 1.7, sz: 0.5, rz: s * 0.45, n: 8 }).cyl(0.01, 0.014, 0.075, '#8a5f3e', s * 0.04, 0.14, 0.0, { n: 6, rz: -s * 0.2 }).ball(0.014, '#e8d7b6', s * 0.055, 0.215, 0, { n: 6 }); },
    leg: (k) => k.cyl(0.026, 0.02, 0.3, '#c08a58', 0, -0.3, 0, { n: 8 }).cyl(0.022, 0.026, 0.045, '#5a4032', 0, -0.32, 0.002, { n: 8 }), tl: (k) => k.ball(0.036, '#fff4e4', 0, 0, -0.01, { sy: 1.5, n: 8 }) },
};
const geos = new Map();
const geoOf = (kind) => { let g = geos.get(kind); if (!g) { const s = SHAPE[kind]; g = { body: part(s.body), head: part(s.head), leg: part(s.leg), tail: part(s.tl) }; geos.set(kind, g); } return g; };

/** 一只宠物的画面：root 放进屋子；pose(dt, { move, mode }) 每帧调用。mode：'' 站着 · sit 坐下 · nap 睡觉 · eat 吃 · joy 开心 */
export class PetView {
  constructor(kind, mats) {
    const s = this.s = SHAPE[kind], g = geoOf(kind), mesh = (q) => { const m = new THREE.Mesh(q, q.userData.mats.map((i) => mats[i])); m.castShadow = true; return m; }; this.kind = kind; this.root = new THREE.Group(); this.in = new THREE.Group(); this.root.add(this.in);
    this.body = mesh(g.body); this.head = mesh(g.head); this.head.position.set(...s.neck); this.tail = mesh(g.tail); this.tail.position.set(...s.tail); this.in.add(this.body, this.head, this.tail); this.legs = [];
    for (const z of s.two ? [1] : [1, -1]) for (const x of [-1, 1]) { const l = mesh(g.leg); l.position.set(x * s.at[0], s.hip, z * s.at[1]); this.in.add(l); this.legs.push(l); } this.t = Math.random() * 9; this.ph = 0; this.w = { sit: 0, nap: 0, eat: 0, joy: 0, move: 0 };
  }
  pose(dt, { move = 0, mode = '' } = {}) {
    const w = this.w, S = Math.sin, s = this.s, t = (this.t += dt), hop = this.kind === 'bunny'; for (const k of ['sit', 'nap', 'eat', 'joy']) w[k] += ((mode === k ? 1 : 0) - w[k]) * Math.min(1, dt * 7); w.move += (Math.min(1, move) - w.move) * Math.min(1, dt * 9);
    this.ph += dt * (hop ? 7 : s.two ? 9 : 10.5) * Math.min(1, move + 0.02) * (move > 0.02 ? 1 : 0); const p = this.ph, m = w.move, down = w.nap, up = hop ? Math.abs(S(p)) * 0.11 * m : Math.abs(S(p)) * 0.014 * m, jo = Math.abs(S(t * 9)) * 0.07 * w.joy * (1 - m);
    this.in.position.y = up + jo - s.hip * 0.72 * down; this.in.rotation.set(-0.3 * w.sit * (s.two ? 0 : 1) + (hop ? S(p * 2) * 0.12 * m : 0), 0, s.two ? S(p) * 0.13 * m : S(t * 9) * 0.03 * w.joy); if (!s.two) this.in.position.y -= 0.03 * w.sit;
    this.legs.forEach((l, i) => { const back = i > 1, side = i & 1, q = hop ? (back ? 0.6 : -0.6) * S(p) : S(p + (side !== +back ? 0 : PI)) * 0.55; l.rotation.x = q * m + (back ? 0.95 : 0.3) * w.sit * (s.two ? 0 : 1) + (back ? 1.35 : -1.35) * down * (s.two ? 0 : 1); l.position.y = s.hip + (s.two ? Math.max(0, S(p + side * PI)) * 0.03 * m : 0) + s.hip * 0.3 * down; });
    this.head.rotation.set(0.5 * down + 0.85 * w.eat + S(t * 8) * 0.12 * w.eat - 0.12 * w.joy + 0.28 * w.sit * (s.two ? 0 : 1) + S(t * 1.3) * 0.03, S(t * 0.7) * 0.25 * (1 - m) * (1 - down) * (1 - w.eat), S(t * 6) * 0.12 * w.joy + 0.35 * down); this.head.position.y = s.neck[1] - 0.05 * down - 0.05 * w.eat + S(t * 2.2) * 0.004;
    this.tail.rotation.set(0.9 * down, s.wag ? S(t * (10 + 6 * w.joy)) * (0.25 + 0.5 * w.joy + 0.15 * m) * (1 - down) : S(t * 1.9) * 0.3 * (s.sway ? 1 : 0.2) + S(t * 10) * 0.3 * w.joy, 0); this.body.scale.setScalar(1 + 0.012 * S(t * (down > 0.5 ? 1.5 : 2.6)));
  }
  /** 头顶高度（名字和爱心放这里） */
  get top() { return this.s.neck[1] + 0.32; }
}
