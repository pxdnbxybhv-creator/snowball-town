// 家园的 3D 小屋：场景、灯光、镜头、走路、点选、装修、宠物逛屋子。
// 只管画面和操作，不碰网络和界面：发生的事通过 ev(名字, 数据) 交给 js/ui/home.js。规则（放不放得下）在 place.js。
import * as THREE from 'three';
import { ITEM, ROOM } from '../data/furniture.js';
import { PET } from '../data/pets.js';
import { WALLS, ENTRY, angle, blocks, boxOf, heightOf, under, why, tidy, step, push, findSpot } from './place.js';
import { gridOf, route } from './walk.js';
import { modelOf } from './models.js';
import { wallOf, floorOf, yardOf } from './room.js';
import { PetView } from './pets.js';

const PI = Math.PI, FAR = 400, WALK = 2.5, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const turnTo = (a, b, k, dt) => { let d = (b - a) % (2 * PI); if (d > PI) d -= 2 * PI; if (d < -PI) d += 2 * PI; return a + d * (1 - Math.exp(-k * dt)); };
const copy = (l) => l.map((o) => ({ ...o }));
/** 沙发和长凳能坐两个人 */
const seatsOf = (t) => (t.act === 'sit' && t.size[0] >= 1.5 ? 2 : 1);
const V = new THREE.Vector3(), M = new THREE.Matrix4(), M2 = new THREE.Matrix4();

/** 射线（局部坐标）和立着的方盒：b 为 { x, z, a, b, c, s }，y0–y1 为高低。返回距离，没碰到为 Infinity */
export function rayBox(o, d, b, y0, y1) {
  const dx = o.x - b.x, dz = o.z - b.z, p = [dx * b.c - dz * b.s, o.y - (y0 + y1) / 2, dx * b.s + dz * b.c], q = [d.x * b.c - d.z * b.s, d.y, d.x * b.s + d.z * b.c], e = [b.a, (y1 - y0) / 2, b.b]; let t0 = 0, t1 = Infinity;
  for (let k = 0; k < 3; k++) { if (Math.abs(q[k]) < 1e-9) { if (Math.abs(p[k]) > e[k]) return Infinity; continue; } const u = (-e[k] - p[k]) / q[k], v = (e[k] - p[k]) / q[k]; t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v)); } return t0 <= t1 ? t0 : Infinity;
}
/** 一件东西占的立体方盒 */
export function solidOf(list, k) {
  const o = list[k], t = ITEM[o.i]; if (t.kind !== 'wall') { const y = heightOf(list, k); return { b: boxOf(o), y0: y, y1: y + Math.max(0.04, t.size[1]) }; }
  const W = WALLS[o.w], [x, z] = W.at(o.x), d = Math.max(0.08, t.size[2]); return { b: { x: x + (W.n[0] * d) / 2, z: z + (W.n[1] * d) / 2, a: t.size[0] / 2, b: d / 2, c: Math.cos(W.yaw), s: Math.sin(W.yaw) }, y0: o.y - t.size[1] / 2, y1: o.y + t.size[1] / 2 };
}

export class HomeView {
  /** ev(name, data)：move 位置变了 · use 用家具 · pet 点宠物 · folk 点客人 · select 选中家具 · change 摆放变了 · bad 放不下 · far 走不过去 · sound 声音 */
  constructor(stage, characters, ev) {
    this.stage = stage; this.chars = characters; this.ev = ev; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#0b1531'); this.root = new THREE.Group(); this.root.position.set(FAR, 0, FAR); this.scene.add(this.root);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 90); this.root.add(this.camera); this.cam = { yaw: 0.62, pitch: 0.66, dist: 9, x: 0, z: 0, y: 0.7, wy: 0.62, wp: 0.66, wd: 9 };
    this._mats(); this._lights(); this.shell = new THREE.Group(); this.stuff = new THREE.Group(); this.zoo = new THREE.Group(); this.folkG = new THREE.Group(); this.root.add(this.shell, this.stuff, this.zoo, this.folkG);
    const yard = this._mesh(yardOf(), this.mat.yard); yard.receiveShadow = false; yard.castShadow = false; this.root.add(yard); this.walls = [null, null, null, null]; this.lay = []; this.items = []; this.pets = new Map(); this.folk = new Map(); this.paper = this.plank = ''; this.on = false; this.t = 0;
    this.off = new Set(); this.keys = { x: 0, z: 0 }; this.edit = null; this.near = -1; this.grid = null; this.ptr = new Map(); this.mark = this._marker();
  }

  // ---------- 材质与灯 ----------
  _mats() {
    const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, ...o }), lit = (k) => new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(k, k, k) });
    const set = (glow, o = {}) => [std({ roughness: 0.86, ...o }), std({ roughness: 0.36, ...o }), glow]; this.fire = lit(1.7); const on = lit(1.55);
    this.mat = { on: set(on), warm: null, off: null, yard: [lit(0.62), lit(0.62), lit(0.9)], pick: set(on, { emissive: '#7a5a1c', emissiveIntensity: 0.55 }), bad: set(lit(1), { emissive: '#a01c1c', emissiveIntensity: 0.9 }) };
    this.mat.warm = [this.mat.on[0], this.mat.on[1], this.fire]; this.mat.off = [this.mat.on[0], this.mat.on[1], lit(0.32)];
  }
  _lights() {
    const low = this.stage.quality === 'low'; this.hemi = new THREE.HemisphereLight('#fff4e6', '#d9bfa6', 2.5); const s = this.sun = new THREE.DirectionalLight('#ffeacd', 2.3); s.position.set(4.6, 10.5, 3.8); s.target.position.set(0, 0, 0); s.castShadow = true; s.shadow.mapSize.setScalar(low ? 1024 : 2048);
    const c = s.shadow.camera; c.left = -8.2; c.right = 8.2; c.top = 7.4; c.bottom = -7.4; c.near = 2; c.far = 22; s.shadow.bias = -0.0006; s.shadow.normalBias = 0.03; s.shadow.radius = 3; this.root.add(this.hemi, s, s.target);
    this.bulbs = Array.from({ length: low ? 2 : 4 }, () => { const p = new THREE.PointLight('#ffc98a', 0, 6, 2); this.root.add(p); return p; });
  }
  _mesh(g, set) { const m = new THREE.Mesh(g, g.userData.mats.map((i) => set[i])); m.receiveShadow = true; return m; }
  _marker() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0, -0.5], 3)); const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: '#ffd27a', transparent: true, opacity: 0.34, depthWrite: false })); m.visible = false; this.root.add(m); return m; }

  // ---------- 进出 ----------
  enter() { this.on = true; this.stage.room = this; this.cam.yaw = this.cam.wy = 0.62; this.cam.pitch = this.cam.wp = 0.66; this.cam.wd = this.cam.dist = 9; }
  leave() { this.on = false; this.stage.room = null; this.edit = null; this.mark.visible = false; for (const f of [...this.folk.keys()]) this.left(f); for (const p of this.pets.values()) this.zoo.remove(p.view.root); this.pets.clear(); this.me = null; this.ptr.clear(); this.keys.x = this.keys.z = 0; }
  /** 服务器发来的整间屋子 */
  room(d) {
    for (const f of [...this.folk.keys()]) this.left(f); this.edit = null; this.off.clear(); this.you = d.you; this.mine = d.mine; this.lay = []; this.decor(d); this.setPets(d.pets, true); for (const p of d.folk) this.come(p);
    this.me = this.folk.get(d.you) || null; if (this.me) { this.me.goal = null; this.me.path = []; this.cam.x = this.me.x; this.cam.z = this.me.z; }
  }
  /** 换家具清单、墙纸、地板 */
  decor({ lay, paper, plank }) {
    if (paper && paper !== this.paper) { this.paper = paper; this.walls.forEach((w, i) => { if (w) { this.shell.remove(w); w.geometry.dispose(); } const W = WALLS[i], m = this.walls[i] = this._mesh(wallOf(i, paper, W.len), this.mat.on), [x, z] = W.at(0); m.position.set(x, 0, z); m.rotation.y = W.yaw; this.shell.add(m); }); }
    if (plank && plank !== this.plank) { this.plank = plank; if (this.floor) { this.shell.remove(this.floor); this.floor.geometry.dispose(); } this.floor = this._mesh(floorOf(plank), this.mat.on); this.shell.add(this.floor); }
    if (!lay) return; const same = lay.length === this.lay.length && lay.every((o, k) => o.i === this.lay[k].i); this.lay = copy(lay); for (const f of this.folk.values()) if (f.s >= 0 && (!same || !this._seat(f.s))) this._stand(f); this._build();
  }
  /** 清单变了：能复用的模型留着，其余重建 */
  _build() {
    const list = this.list, old = this.items; this.items = list.map((o, k) => { const j = old.findIndex((q) => q && q.id === o.i); let it; if (j >= 0) { it = old[j]; old[j] = null; } else { const m = this._mesh(modelOf(o.i), this.mat.on); m.castShadow = ITEM[o.i].kind !== 'rug'; it = { id: o.i, m, pop: 1, set: 'on' }; this.stuff.add(m); } it.k = k; return it; });
    for (const q of old) if (q) this.stuff.remove(q.m); this._lay(); this.solid();
  }
  get list() { return this.edit ? this.edit.list : this.lay; }
  /** 按清单摆好每件东西 */
  _lay() { const l = this.list; l.forEach((o, k) => { const m = this.items[k].m; if (ITEM[o.i].kind === 'wall') { const W = WALLS[o.w], [x, z] = W.at(o.x); m.position.set(x, o.y, z); m.rotation.y = W.yaw; } else { m.position.set(o.x, heightOf(l, k) + (ITEM[o.i].kind === 'rug' ? 0.002 * (k % 5) : 0), o.z); m.rotation.y = angle(o.r); } }); this.bulbAt = -1; }
  solid() { this.boxes = blocks(this.list); this.grid = gridOf(this.boxes); this.pgrid = null; if (this.me && this.me.s < 0) { push(this.me, this.boxes); this.me.path = []; } }

  // ---------- 人 ----------
  come(p) {
    if (this.folk.has(p.id)) this.left(p.id); const c = this.chars.guest(p.skin, p.look), f = { id: p.id, uid: p.uid, name: p.name, skin: p.skin, host: p.host, c, x: p.x, z: p.z, yaw: p.yaw, s: p.s ?? -1, tx: p.x, tz: p.z, ty: p.yaw, vx: 0, vz: 0, act: { name: 'idle', t: 0, len: 99, sit: false }, emo: null, from: null, path: [] };
    c.kid.root.position.set(0, 0, 0); this.folkG.add(c.kid.root); c.kid.yaw = f.yaw; c.kid.pos.set(f.x, 0, f.z); this.folk.set(p.id, f); return f;
  }
  left(id) { const f = this.folk.get(id); if (!f) return; this.folk.delete(id); this.chars.dropGuest(f.c); if (f === this.me) this.me = null; }
  moved(l) { for (const [id, x, z, yaw, s] of l) { const f = this.folk.get(id); if (!f || f === this.me) continue; f.tx = x; f.tz = z; f.ty = yaw; if (s >= 0 && !this._seat(s)) f.s = -1; else f.s = s; } }
  emote(id, e) { const f = this.folk.get(id); if (!f) return; const L = { wave: 2.2, cheer: 1.9, emo: 1.6 }; f.emo = { name: e, mood: f.c.look?.mood || 'stars', t: 0, len: L[e] || 1.6 }; }
  _seat(s) { const o = this.lay[s]; return !!o && ['sit', 'lie'].includes(ITEM[o.i].act); }
  _stand(f) { f.s = -1; if (f.from) { f.x = f.from.x; f.z = f.from.z; } f.from = null; if (f === this.me) { push(f, this.boxes || []); this.ev('move'); } }
  /** 坐在第 s 件上的人各自的位置：同一张沙发按先来后到分左右 */
  _spot(f) {
    const o = this.lay[f.s], t = ITEM[o.i], a = angle(o.r), n = seatsOf(t), mates = [...this.folk.values()].filter((q) => q.s === f.s).sort((p, q) => p.id - q.id), i = Math.max(0, mates.indexOf(f)), dx = n > 1 ? (i % 2 ? 1 : -1) * t.size[0] * 0.22 : 0, dz = t.act === 'lie' ? 0.62 : t.size[2] > 0.8 && o.i !== 'beanbag' ? 0.2 : 0.03, c = Math.cos(a), s = Math.sin(a);
    return { x: o.x + dx * c + dz * s, z: o.z - dx * s + dz * c, yaw: a + PI, y: t.seat, lie: t.act === 'lie', a };
  }
  /** 有人占着、坐不下了 */
  taken(k) { const t = ITEM[this.lay[k].i]; return [...this.folk.values()].filter((q) => q !== this.me && q.s === k).length >= seatsOf(t); }

  /** 自己走路：按键优先，否则沿着点出来的路线 */
  _walk(f, dt) {
    let mx = 0, mz = 0; const K = this.keys, n = Math.hypot(K.x, K.z);
    if (n > 0.15 && !this.edit) { const c = Math.cos(this.cam.yaw), s = Math.sin(this.cam.yaw), u = K.x / Math.max(1, n), v = K.z / Math.max(1, n); mx = u * c + v * s; mz = -u * s + v * c; f.path = []; f.goal = null; if (f.s >= 0) this._stand(f); }
    else if (f.path.length && f.s < 0) { const [x, z] = f.path[0], dx = x - f.x, dz = z - f.z, d = Math.hypot(dx, dz); if (d < 0.07) f.path.shift(); else { const q = Math.min(1, d / Math.max(0.001, WALK * dt)); mx = (dx / d) * q; mz = (dz / d) * q; } }
    const ox = f.x, oz = f.z; if (mx || mz) { const go = step(f, mx * WALK * dt, mz * WALK * dt, this.boxes); if (!go && f.path.length && (f.stuck = (f.stuck || 0) + dt) > 0.35) { f.path = []; f.stuck = 0; } if (go) f.stuck = 0; f.yaw = turnTo(f.yaw, Math.atan2(-mx, -mz), 12, dt); }
    if (dt > 0) { f.vx = (f.x - ox) / dt; f.vz = (f.z - oz) / dt; } if (!f.path.length && f.goal && !(mx || mz)) { const g = f.goal; f.goal = null; this._arrive(g); }
    const w = f.sent || (f.sent = {}); f.wait = (f.wait || 0) - dt; if (f.wait <= 0 && (Math.abs(f.x - w.x) > 0.02 || Math.abs(f.z - w.z) > 0.02 || Math.abs(f.yaw - w.yaw) > 0.06 || f.s !== w.s || w.x === undefined)) { f.wait = 0.12; Object.assign(w, { x: f.x, z: f.z, yaw: f.yaw, s: f.s }); this.ev('move', { x: +f.x.toFixed(2), z: +f.z.toFixed(2), yaw: +f.yaw.toFixed(2), s: f.s }); }
  }
  /** 点了地面、家具、宠物或客人：先走过去 */
  walkTo(x, z, goal = null) { const f = this.me; if (!f) return; if (f.s >= 0) this._stand(f); const p = route(this.grid, f.x, f.z, x, z, !!goal); if (!p) { this.ev('far'); return; } f.path = p; f.goal = goal; }
  /** 走到家具前面再用 */
  goUse(k) {
    const o = this.lay[k], f = this.me; if (!o || !f) return; const t = ITEM[o.i]; if (f.s === k) { this._stand(f); return; } if (this._reach(k)) { if (f.s >= 0) this._stand(f); this._arrive({ use: k }); return; }
    let x, z; if (t.kind === 'wall') { const W = WALLS[o.w], [a, b] = W.at(o.x), d = o.i === 'darts' ? 1.3 : 0.5; x = a + W.n[0] * d; z = b + W.n[1] * d; } else { const a = angle(o.r), d = t.size[2] / 2 + 0.38; x = o.x + Math.sin(a) * d; z = o.z + Math.cos(a) * d; } this.walkTo(x, z, { use: k });
  }
  /** 够不够得着：到方框边的距离 */
  _reach(k, m = 0.95) { const f = this.me, { b } = solidOf(this.lay, k), dx = f.x - b.x, dz = f.z - b.z, u = Math.max(0, Math.abs(dx * b.c - dz * b.s) - b.a), v = Math.max(0, Math.abs(dx * b.s + dz * b.c) - b.b); return Math.hypot(u, v) < m; }
  _arrive(g) {
    const f = this.me; if (g.pet !== undefined) { const p = this.pets.get(g.pet); if (p) { f.yaw = Math.atan2(-(p.x - f.x), -(p.z - f.z)); p.wait = 6; p.path = []; p.face = f; this.ev('pet', g.pet); } return; } if (g.folk !== undefined) { this.ev('folk', g.folk); return; }
    const k = g.use, o = this.lay[k]; if (!o) return; if (!this._reach(k, 1.5)) { this.ev('far'); return; } const t = ITEM[o.i], s = solidOf(this.lay, k).b; f.yaw = Math.atan2(-(s.x - f.x), -(s.z - f.z)); this.items[k].pop = 0;
    if (t.act === 'sit' || t.act === 'lie') { if (this.taken(k)) { this.ev('busy'); return; } f.from = { x: f.x, z: f.z }; f.s = k; f.path = []; const q = this._spot(f); f.x = q.x; f.z = q.z; f.yaw = q.yaw; this.ev('use', { k, id: o.i, act: t.act }); }
    else if (t.act === 'light') { if (this.off.has(k)) this.off.delete(k); else this.off.add(k); this.bulbAt = -1; this.ev('use', { k, id: o.i, act: 'light', on: !this.off.has(k) }); } else if (t.act) this.ev('use', { k, id: o.i, act: t.act, game: t.game });
  }
  /** 离得最近、面前能用的家具（按 E 用） */
  _nearest() { const f = this.me; if (!f || this.edit) return -1; if (f.s >= 0) return f.s; let best = -1, d = 0.85; this.lay.forEach((o, k) => { const t = ITEM[o.i]; if (!t.act) return; const { b } = solidOf(this.lay, k), dx = f.x - b.x, dz = f.z - b.z, u = Math.max(0, Math.abs(dx * b.c - dz * b.s) - b.a), v = Math.max(0, Math.abs(dx * b.s + dz * b.c) - b.b), e = Math.hypot(u, v), q = e + (Math.sin(f.yaw) * (b.x - f.x) + Math.cos(f.yaw) * (b.z - f.z) > 0 ? 0.35 : 0); if (q < d) { d = q; best = k; } }); return best; }
  /** 身边最近的宠物：{ p, close }，没有为 null */
  get nearPet() { const f = this.me; if (!f || f.s >= 0) return null; let pet = null, d = 0.9; for (const p of this.pets.values()) { const e = Math.hypot(p.x - f.x, p.z - f.z); if (e < d) { d = e; pet = p; } } return pet && { p: pet, close: d < 0.6 }; }
  useNear() { const f = this.me; if (!f) return; if (f.s >= 0) { this._stand(f); return; } const q = this.nearPet; if (q && (this.near < 0 || q.close)) this._arrive({ pet: q.p.id }); else if (this.near >= 0) this._arrive({ use: this.near }); }

  _folk(dt) {
    for (const f of this.folk.values()) {
      if (f === this.me) this._walk(f, dt); else if (f.s < 0) { const x = damp(f.x, f.tx, 9, dt), z = damp(f.z, f.tz, 9, dt), far = Math.hypot(f.tx - f.x, f.tz - f.z) > 4; if (dt > 0) { f.vx = far ? 0 : (x - f.x) / dt; f.vz = far ? 0 : (z - f.z) / dt; } f.x = far ? f.tx : x; f.z = far ? f.tz : z; f.yaw = turnTo(f.yaw, f.ty, 10, dt); }
      const k = f.c.kid, sit = f.s >= 0 && this._seat(f.s) ? this._spot(f) : null, a = f.act; a.t += dt; if (f.emo && (f.emo.t += dt) > f.emo.len) f.emo = null; let v = Math.hypot(f.vx, f.vz), lie = null; const act = f.emo || a;
      if (sit) { f.x = sit.x; f.z = sit.z; f.yaw = sit.yaw; f.vx = f.vz = v = 0; k.yaw = sit.yaw; k.pos.set(sit.x, sit.y - 0.46, sit.z); const o = this.lay[f.s]; if (o.i === 'rocker') { const r = Math.sin(this.t * 1.7) * 0.09; this.items[f.s].m.rotation.x = r; k.pos.y += r * 0.1; } if (sit.lie) { lie = M.makeRotationY(sit.a).setPosition(sit.x, sit.y + 0.13 + Math.sin(this.t * 1.6) * 0.004, sit.z).multiply(M2.makeRotationX(-PI / 2)); M2.makeRotationY(PI); lie.multiply(M2); } }
      else { k.yaw = f.yaw; k.pos.set(f.x, 0, f.z); } act.sit = !!sit && !sit.lie; const c = Math.cos(f.yaw), s = Math.sin(f.yaw); this.chars.poseGuest(f.c, dt, { r: f.vx * c - f.vz * s, f: -f.vx * s - f.vz * c }, v > 0.3 ? null : act, lie);
    }
  }

  // ---------- 宠物：自己逛、休息、跟人 ----------
  setPets(l, fresh = false) {
    const keep = new Set(); if (fresh) { for (const p of this.pets.values()) this.zoo.remove(p.view.root); this.pets.clear(); }
    for (const d of l) { if (d.out === false) continue; keep.add(d.id); const was = this.pets.get(d.id); if (was) { Object.assign(was, { n: d.n, f: d.f, lv: d.lv }); continue; } const view = new PetView(d.k, this.mat.on), a = Math.random() * 7, p = { id: d.id, k: d.k, n: d.n, f: d.f, lv: d.lv, view, x: Math.cos(a) * 2, z: Math.sin(a) * 1.5, yaw: a, path: [], wait: Math.random() * 3, mode: '', v: 0 }; push(p, this.boxes || [], 0.2); view.root.scale.setScalar(1.18); this.zoo.add(view.root); this.pets.set(d.id, p); }
    for (const [id, p] of this.pets) if (!keep.has(id)) { this.zoo.remove(p.view.root); this.pets.delete(id); }
  }
  /** 被摸了 / 吃东西了：joy | eat */
  petDo(id, mode) { const p = this.pets.get(id); if (!p) return; if (mode === 'eat') { const k = this.lay.findIndex((o) => o.i === 'petbowl'); if (k >= 0) { const o = this.lay[k]; p.path = this._pr(p, o.x + 0.35, o.z); p.next = { mode: 'eat', wait: 3.2, look: o }; p.wait = 0; p.mode = ''; return; } } p.path = []; p.next = null; p.mode = mode; p.wait = mode === 'eat' ? 3 : 1.9; }
  _pr(p, x, z) { this.pgrid ||= gridOf(this.boxes, 0.2); return route(this.pgrid, p.x, p.z, x, z); }
  _pets(dt) {
    for (const p of this.pets.values()) {
      const S = PET[p.k]; let v = 0; const f = this.me;
      if (p.path.length) { const [x, z] = p.path[0], dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz), sp = S.speed * (p.f > 0 && p.f < 15 ? 0.6 : 1); if (d < 0.08) p.path.shift(); else { const q = Math.min(d, sp * dt); p.yaw = turnTo(p.yaw, Math.atan2(dx, dz), 7, dt); if (step(p, (dx / d) * q, (dz / d) * q, this.boxes, 0.18)) { v = 1; p.stuck = 0; } else if ((p.stuck = (p.stuck || 0) + dt) > 0.4) p.path = []; } }
      else if (p.next) { p.mode = p.next.mode; p.wait = p.next.wait; if (p.next.look) p.yaw = Math.atan2(p.next.look.x - p.x, p.next.look.z - p.z); p.next = null; }
      else if ((p.wait -= dt) <= 0) {
        const r = Math.random(), bed = this.lay.findIndex((o) => o.i === 'petbed'); p.mode = ''; p.face = null;
        if (r < 0.2 && f) { const a = Math.random() * 7; p.path = this._pr(p, f.x + Math.cos(a) * 0.8, f.z + Math.sin(a) * 0.8); p.next = { mode: 'sit', wait: 3 + Math.random() * 4 }; p.face = f; } else if (r < 0.32 && bed >= 0 && ![...this.pets.values()].some((q) => q !== p && q.bed)) { const o = this.lay[bed]; p.path = this._pr(p, o.x, o.z); p.next = { mode: 'nap', wait: 12 + Math.random() * 14 }; p.bed = true; }
        else if (r < 0.42) { p.mode = 'nap'; p.wait = 8 + Math.random() * 8; } else if (r < 0.58) { p.mode = 'sit'; p.wait = 3 + Math.random() * 5; } else { p.path = this._pr(p, (Math.random() - 0.5) * (ROOM.w - 1.4), (Math.random() - 0.5) * (ROOM.d - 1.4)); p.wait = 1 + Math.random() * 3; p.bed = false; }
      }
      if (!v && p.face && p.mode !== 'nap') p.yaw = turnTo(p.yaw, Math.atan2(p.face.x - p.x, p.face.z - p.z), 5, dt); p.view.pose(dt, { move: v * Math.min(1, S.speed), mode: v ? '' : p.mode }); p.view.root.position.set(p.x, p.bed && p.mode === 'nap' ? 0.07 : 0, p.z); p.view.root.rotation.y = p.yaw;
    }
  }

  // ---------- 镜头 ----------
  _cam(dt) {
    const c = this.cam, f = this.me, a = this.camera.aspect, E = this.edit; const tx = E ? 0 : f ? clamp(f.x * 0.82, -4.4, 4.4) : 0, tz = E ? 0 : f ? clamp(f.z * 0.82, -3, 3) : 0; c.x = damp(c.x, tx, 4, dt); c.z = damp(c.z, tz, 4, dt); c.yaw = damp(c.yaw, c.wy, 14, dt); c.pitch = damp(c.pitch, c.wp, 14, dt); c.dist = damp(c.dist, c.wd, 9, dt);
    const d = c.dist * (a < 1 ? 1.3 : 1), q = Math.cos(c.pitch), cam = this.camera; cam.position.set(c.x + Math.sin(c.yaw) * q * d, c.y + Math.sin(c.pitch) * d, c.z + Math.cos(c.yaw) * q * d); M.lookAt(cam.position, V.set(c.x, c.y, c.z), cam.up); cam.quaternion.setFromRotationMatrix(M); cam.updateWorldMatrix(true, false);
    this.hid = WALLS.map((W, i) => { const [x, z] = W.at(0), on = (cam.position.x - x) * W.n[0] + (cam.position.z - z) * W.n[1] > 0.15; if (this.walls[i]) this.walls[i].visible = on; return !on; }); this.list.forEach((o, k) => { if (ITEM[o.i].kind === 'wall') this.items[k].m.visible = !this.hid[o.w]; });
  }
  orbit(dx, dy) { this.cam.wy -= dx * 0.0062; this.cam.wp = clamp(this.cam.wp + dy * 0.005, 0.2, 1.35); }
  zoom(k) { this.cam.wd = clamp(this.cam.wd * k, 3.6, 14); }
  /** 屋里的点在屏幕上的位置（CSS 像素）；在镜头后面返回 null */
  project(x, y, z) { V.set(x + FAR, y, z + FAR).project(this.camera); if (V.z > 1) return null; const r = this.stage._css || [1, 1]; return { x: (V.x * 0.5 + 0.5) * r[0], y: (0.5 - V.y * 0.5) * r[1] }; }
  _ray(px, py) { const r = this.stage._css || [1, 1], cam = this.camera; V.set((px / r[0]) * 2 - 1, 1 - (py / r[1]) * 2, 0.5).unproject(cam); const o = cam.position; const d = new THREE.Vector3(V.x - FAR - o.x, V.y - o.y, V.z - FAR - o.z).normalize(); return { o, d }; }

  // ---------- 点选 ----------
  /** 射线碰到的最近一件家具；rugs 为 false 时不算地毯 */
  _hitItem(r, rugs = true) { const l = this.list; let k = -1, t = Infinity; l.forEach((o, i) => { const u = ITEM[o.i]; if ((u.kind === 'wall' && this.hid?.[o.w]) || (u.kind === 'rug' && !rugs)) return; const s = solidOf(l, i), d = rayBox(r.o, r.d, s.b, s.y0, s.y1); if (d < t) { t = d; k = i; } }); return { k, t }; }
  _tap(px, py) {
    const r = this._ray(px, py); if (this.edit) { const { k } = this._hitItem(r); this.select(k); return; } let { k, t } = this._hitItem(r, false), pet = null, guy = null; const ball = (x, y, z, R) => { const dx = x - r.o.x, dy = y - r.o.y, dz = z - r.o.z, b = dx * r.d.x + dy * r.d.y + dz * r.d.z, e = dx * dx + dy * dy + dz * dz - b * b; return b > 0 && e < R * R ? b - R : Infinity; };
    for (const p of this.pets.values()) { const d = ball(p.x, 0.32, p.z, 0.42); if (d < t) { t = d; pet = p; guy = null; } } for (const f of this.folk.values()) if (f !== this.me) for (const y of [0.4, 1.0]) { const d = ball(f.x, y + (f.s >= 0 ? 0.1 : 0), f.z, 0.42); if (d < t) { t = d; guy = f; pet = null; } }
    if (k >= 0 && !pet && !guy && !ITEM[this.lay[k].i].act) { let d = t + 1.1; this.lay.forEach((o, i) => { const u = ITEM[o.i]; if (!u.act || (u.kind === 'wall' && this.hid?.[o.w])) return; const s = solidOf(this.lay, i), e = rayBox(r.o, r.d, s.b, s.y0, s.y1); if (e < d) { d = e; k = i; } }); }   // 桌子后面露出来的凳子也点得到
    if (pet) { this.walkTo(pet.x, pet.z, { pet: pet.id }); pet.wait = 5; pet.path = []; pet.next = null; pet.face = this.me; return; } if (guy) { this.ev('folk', guy.id); return; } if (k >= 0 && ITEM[this.lay[k].i].act) { this.goUse(k); return; }
    const u = -r.o.y / r.d.y; if (k >= 0) { const o = this.lay[k]; if (ITEM[o.i].kind !== 'wall') this.walkTo(o.x, o.z); } else if (u > 0) { const x = r.o.x + r.d.x * u, z = r.o.z + r.d.z * u; if (Math.abs(x) < ROOM.w / 2 + 0.4 && Math.abs(z) < ROOM.d / 2 + 0.4) { this.walkTo(clamp(x, -ROOM.w / 2 + 0.3, ROOM.w / 2 - 0.3), clamp(z, -ROOM.d / 2 + 0.3, ROOM.d / 2 - 0.3)); this.ping = { x, z, t: 0 }; } }
  }
  /** 手指和鼠标：一根手指拖动转镜头（装修时按住家具拖动是搬家具），两根手指或滚轮缩放，轻点是走过去或使用 */
  down(id, x, y) {
    this.ptr.set(id, { x, y, x0: x, y0: y, t: performance.now(), far: false }); if (this.ptr.size === 2) { const [a, b] = [...this.ptr.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); for (const p of this.ptr.values()) p.far = true; if (this.drag) this._drop(); return; }
    if (this.edit) { const { k } = this._hitItem(this._ray(x, y)); if (k >= 0 && (k === this.edit.sel || ITEM[this.edit.list[k].i].kind !== 'rug')) this.hold = { id, k }; }
  }
  move(id, x, y) {
    const p = this.ptr.get(id); if (!p) return; const dx = x - p.x, dy = y - p.y; p.x = x; p.y = y; if (this.ptr.size >= 2) { const [a, b] = [...this.ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (this.pinch > 10 && d > 10) this.zoom(this.pinch / d); this.pinch = d; this.orbit(dx * 0.5, dy * 0.5); return; }
    if (!p.far && Math.hypot(x - p.x0, y - p.y0) > 9) { p.far = true; if (this.hold?.id === id) { this.select(this.hold.k); this._grab(p.x0, p.y0); } } if (!p.far) return; if (this.drag) this._drag(x, y); else this.orbit(dx, dy);
  }
  up(id, cancel = false) { const p = this.ptr.get(id); this.ptr.delete(id); this.hold = null; if (!p) return; if (this.drag) { this._drop(cancel); return; } if (!p.far && !cancel && performance.now() - p.t < 600) this._tap(p.x, p.y); }

  // ---------- 装修 ----------
  /** 打开装修：在副本上改，save 时由界面交给服务器 */
  startEdit() { if (this.edit) return; if (this.me?.s >= 0) this._stand(this.me); if (this.me) { this.me.path = []; this.me.goal = null; } this.edit = { list: copy(this.lay), sel: -1, dirty: false }; this.off.clear(); this.cam.wd = Math.max(this.cam.wd, 11.5); this.cam.wp = Math.max(this.cam.wp, 0.82); this._build(); }
  /** 断线重连后接着改刚才那份清单 */
  reuse(list, dirty) { this.edit.list = copy(list); this.edit.dirty = !!dirty; this._build(); }
  /** 关上装修；keep 为 false 时恢复原样 */
  endEdit(keep) { const E = this.edit; if (!E) return; this.select(-1); this.edit = null; this.drag = null; if (keep) this.lay = E.list; this.cam.wd = 9; this.cam.wp = 0.66; this._build(); }
  select(k) { const E = this.edit; if (!E || k === E.sel) return; E.sel = k; this._paint(); this.ev('select', k < 0 ? null : { k, id: E.list[k].i }); }
  /** 连同台面上的小件一起搬：返回跟着动的下标 */
  _kids(k) { const l = this.edit.list; return ITEM[l[k].i].top ? l.map((_, j) => j).filter((j) => j !== k && under(l, j) === k) : []; }
  _paint() { const E = this.edit; this.items.forEach((it, k) => { const bad = E && this.drag?.bad?.includes(k), set = bad ? 'bad' : E && k === E.sel ? 'pick' : this.off.has(k) ? 'off' : ITEM[it.id].warm ? 'warm' : 'on'; if (it.set !== set) { it.set = set; const m = this.mat[set]; it.m.material = it.m.geometry.userData.mats.map((i) => m[i]); } }); }
  _bad(ks) { const l = this.edit.list; return ks.filter((k) => why(l, k)); }
  _grab(x, y) { const E = this.edit, k = E.sel; if (k < 0) return; const o = E.list[k], kids = this._kids(k); this.drag = { k, was: copy([o, ...kids.map((j) => E.list[j])]), kids, rel: kids.map((j) => ({ dx: E.list[j].x - o.x, dz: E.list[j].z - o.z })), bad: [], off: null }; const p = this._point(x, y, o); if (p && ITEM[o.i].kind !== 'wall') this.drag.off = { x: o.x - p.x, z: o.z - p.z }; }
  /** 屏幕上的点落在哪里：小件可以落到台面上，挂墙的落在看得见的墙上 */
  _point(px, py, o) {
    const r = this._ray(px, py), t = ITEM[o.i];
    if (t.kind === 'wall') { let best = null; WALLS.forEach((W, w) => { if (this.hid[w]) return; const [x, z] = W.at(0), dn = r.d.x * W.n[0] + r.d.z * W.n[1]; if (dn > -1e-4) return; const u = ((x - r.o.x) * W.n[0] + (z - r.o.z) * W.n[1]) / dn; if (u <= 0) return; const hx = r.o.x + r.d.x * u, hz = r.o.z + r.d.z * u, y = r.o.y + r.d.y * u, e = W.at(1), al = (hx - x) * (e[0] - x) + (hz - z) * (e[1] - z), out = Math.max(0, Math.abs(al) - W.len / 2) + Math.max(0, y - ROOM.h, -y); if (!best || out < best.out - 1e-6 || (Math.abs(out - best.out) < 1e-6 && u < best.u)) best = { w, x: al, y, u, out }; }); return best; }
    let y = 0; if (t.kind === 'small') { const l = this.edit.list; let d = Infinity; l.forEach((q, j) => { const T = ITEM[q.i]; if (!T.top || q === o) return; const u = (T.top - r.o.y) / r.d.y; if (u <= 0 || u >= d) return; const b = boxOf(q), dx = r.o.x + r.d.x * u - b.x, dz = r.o.z + r.d.z * u - b.z; if (Math.abs(dx * b.c - dz * b.s) <= b.a && Math.abs(dx * b.s + dz * b.c) <= b.b) { d = u; y = T.top; } }); }
    const u = (y - r.o.y) / r.d.y; return u > 0 && u < 60 ? { x: r.o.x + r.d.x * u, z: r.o.z + r.d.z * u, y } : null;
  }
  _drag(x, y) {
    const D = this.drag, E = this.edit, o = E.list[D.k], t = ITEM[o.i], p = this._point(x, y, o); if (!p) return;
    if (t.kind === 'wall') { const W = WALLS[p.w], w = t.size[0] / 2, h = t.size[1] / 2; Object.assign(o, tidy({ i: o.i, w: p.w, x: clamp(p.x, -W.len / 2 + w, W.len / 2 - w), y: clamp(p.y, 0.3 + h, ROOM.h - 0.05 - h) })); }
    else { if (t.kind === 'small') D.off = null; const b = boxOf(o), ex = Math.abs(b.a * b.c) + Math.abs(b.b * b.s), ez = Math.abs(b.a * b.s) + Math.abs(b.b * b.c), X = ROOM.w / 2 - ex, Z = ROOM.d / 2 - ez, q = tidy({ ...o, x: clamp(p.x + (D.off?.x || 0), -X, X), z: clamp(p.z + (D.off?.z || 0), -Z, Z) }); o.x = q.x; o.z = q.z; this._carry(D.k, D.kids, D.rel); }
    D.bad = this._bad([D.k, ...D.kids]); this._lay(); this._paint();
  }
  _carry(k, kids, rel) { const l = this.edit.list, o = l[k]; kids.forEach((j, n) => { l[j].x = Math.round((o.x + rel[n].dx) * 20) / 20; l[j].z = Math.round((o.z + rel[n].dz) * 20) / 20; }); }
  _drop(cancel = false) { const D = this.drag, E = this.edit; this.drag = null; if (!D || !E) return; const ks = [D.k, ...D.kids], bad = this._bad(ks); if (bad.length || cancel) { const y = bad.length ? why(E.list, bad[0]) : ''; ks.forEach((k, n) => { E.list[k] = D.was[n]; }); if (y) this.ev('bad', y); } else this._changed(); this._lay(); this._paint(); }
  _changed() { this.edit.dirty = true; this.solid(); this.ev('change'); }
  /** 转 n 格（每格 15°）；台面上的小件跟着转 */
  rotate(n) {
    const E = this.edit, k = E?.sel ?? -1; if (k < 0 || this.drag) return; const o = E.list[k]; if (ITEM[o.i].kind === 'wall') return; const kids = this._kids(k), was = copy([o, ...kids.map((j) => E.list[j])]);
    for (let g = 1; g <= 24; g++) { const a = (n * g * 2 * PI) / 24, c = Math.cos(a), s = Math.sin(a); o.r = (((was[0].r + n * g) % 24) + 24) % 24; kids.forEach((j, i) => { const q = was[i + 1], dx = q.x - o.x, dz = q.z - o.z; Object.assign(E.list[j], tidy({ i: q.i, x: o.x + dx * c + dz * s, z: o.z - dx * s + dz * c, r: q.r + n * g })); }); if (!this._bad([k, ...kids]).length) { this._changed(); this._lay(); this.ev('sound', 'tick'); return; } if (g >= 6) break; }
    [k, ...kids].forEach((j, i) => { E.list[j] = was[i]; }); this.ev('bad', 'hit');
  }
  /** 键盘微调：地上按镜头方向挪一小格，墙上按左右上下 */
  nudge(dx, dy) {
    const E = this.edit, k = E?.sel ?? -1; if (k < 0) return; const o = E.list[k], kids = this._kids(k), was = copy([o, ...kids.map((j) => E.list[j])]), rel = kids.map((j) => ({ dx: E.list[j].x - o.x, dz: E.list[j].z - o.z }));
    if (ITEM[o.i].kind === 'wall') Object.assign(o, tidy({ ...o, x: o.x + dx * 0.1, y: o.y - dy * 0.1 })); else { const q = Math.round(this.cam.yaw / (PI / 2)) * (PI / 2), c = Math.round(Math.cos(q)), s = Math.round(Math.sin(q)); Object.assign(o, tidy({ ...o, x: o.x + (dx * c + dy * s) * 0.1, z: o.z + (-dx * s + dy * c) * 0.1 })); this._carry(k, kids, rel); }
    if (this._bad([k, ...kids]).length) { [k, ...kids].forEach((j, i) => { E.list[j] = was[i]; }); this.ev('bad', 'hit'); } else this._changed(); this._lay();
  }
  /** 收回仓库；台面上的小件一起收 */
  putAway() { const E = this.edit, k = E?.sel ?? -1; if (k < 0) return; const gone = new Set([k, ...this._kids(k)]); this.select(-1); E.list = E.list.filter((_, j) => !gone.has(j)); this._build(); this._changed(); }
  /** 从仓库拿出一件，放到第一个空位并选中；放不下返回 false */
  take(id) { const E = this.edit; if (!E) return false; const o = findSpot(E.list, id, Math.sin(this.cam.yaw) * 0.6, Math.cos(this.cam.yaw) * 0.6); if (!o) return false; E.list.push(o); this._build(); this._changed(); this.select(E.list.length - 1); this.items[E.list.length - 1].pop = 0; return true; }

  // ---------- 每帧 ----------
  /** 把有限的几盏灯分给亮着的东西：范围大的、离人近的优先 */
  _glow() {
    const l = this.list, f = this.me || { x: 0, z: 0 }; if (this.bulbAt >= 0 && this.t - this.bulbAt < 0.6) return; this.bulbAt = this.t;
    const on = l.map((o, k) => ({ o, k, L: ITEM[o.i].lit })).filter((q) => q.L && !this.off.has(q.k)).map((q) => ({ ...q, w: q.L[3] * 2 - Math.hypot((q.o.x || 0) - f.x, (q.o.z || 0) - f.z) * 0.25 })).sort((a, b) => b.w - a.w); this.lamps = this.bulbs.map((p, i) => { const q = on[i]; if (!q) return null; const m = this.items[q.k].m; m.updateMatrix(); V.set(q.L[0], q.L[1], q.L[2]).applyMatrix4(m.matrix); p.position.copy(V); p.color.set(ITEM[q.o.i].warm ? '#ff9a4a' : '#ffc98a'); p.distance = q.L[3] * 2.4; return { I: q.L[3] * 1.5, warm: ITEM[q.o.i].warm }; }); this._paint();
  }
  update(dt) {
    if (!this.on) return; this.t += dt; const fl = 1 + 0.1 * Math.sin(this.t * 11) + 0.07 * Math.sin(this.t * 17.3 + 1); this._cam(dt); this._folk(dt); this._pets(dt); this._glow(); this.fire.color.setScalar(1.7 * fl); this.bulbs.forEach((p, i) => { const q = this.lamps[i]; p.intensity = damp(p.intensity, q ? q.I * (q.warm ? fl : 1) : 0, 14, dt); });
    this.items.forEach((it) => { if (it.pop < 1) { it.pop = Math.min(1, it.pop + dt * 2.6); it.m.scale.setScalar(1 + 0.07 * Math.sin(it.pop * PI * 3) * (1 - it.pop)); } }); const E = this.edit, k = E ? E.sel : -1, mk = this.mark; this.near = this._nearest();
    if (k >= 0 && ITEM[E.list[k].i].kind !== 'wall') { const o = E.list[k], t = ITEM[o.i]; mk.visible = true; mk.position.set(o.x, heightOf(E.list, k) + 0.014, o.z); mk.rotation.y = angle(o.r); mk.scale.set(t.size[0] + 0.12, 1, t.size[2] + 0.12); mk.material.color.set(this.drag?.bad.length ? '#ff5a4a' : '#ffd27a'); mk.material.opacity = 0.4; } else if (this.ping && (this.ping.t += dt) < 0.5) { mk.visible = true; mk.position.set(this.ping.x, 0.016, this.ping.z); mk.rotation.y = PI / 4; mk.scale.setScalar(0.12 + 0.3 * this.ping.t); mk.material.color.set('#fff1cf'); mk.material.opacity = 0.7 * (1 - this.ping.t * 2); } else mk.visible = false;
  }
}
