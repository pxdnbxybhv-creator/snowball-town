// 小镇可视化：按区块合并静态模型，动态物（雪堆、补给、可破坏掩体、木马、钟、火、烟）见 dynamic.js。
import * as THREE from 'three';
import { mulberry } from '../core/util.js';
import { Mesher } from './geo.js';
import { loadTextures, makeTownMat, makeFrondMat } from './mats.js';
import { buildProp, buildStrings, buildOutskirts, buildPileMark } from './build-props.js';
import { Dynamic } from './dynamic.js';

const CELL = 24;                                   // 区块边长（米）
const tick = () => new Promise((r) => setTimeout(r, 0));

export class Town {
  constructor(stage, layout, world) { this.stage = stage; this.layout = layout; this.world = world; this.group = new THREE.Group(); this.group.name = 'town'; stage.scene.add(this.group); this.chunks = []; }

  async load(progress) {
    const q = this.stage.quality, k = q === 'low' ? 0.5 : 1; this.quality = q; progress?.(0.02);
    this.tex = await loadTextures(q, (v) => progress?.(0.02 + v * 0.3));
    this.mat = makeTownMat(this.tex); this.frondMat = makeFrondMat(this.tex);
    const secs = new Map(), smoke = [], clock = [], spin = [];
    const sec = (x, z) => { const i = Math.max(-3, Math.min(2, Math.floor(x / CELL))), j = Math.max(-3, Math.min(2, Math.floor(z / CELL))), key = i + ',' + j; let s = secs.get(key); if (!s) secs.set(key, s = { m: new Mesher(key, 30000, 60000), f: new Mesher(key + 'f', 8000, 16000), smoke, clock, spin, q: k, world: this.world, seed: (i + 9) * 31 + j + 9 }); return s; };
    const P = this.layout.props; let t0 = performance.now();
    for (let i = 0; i < P.length; i++) {
      const p = P[i], S = sec(p.x, p.z); S.rng = mulberry(i * 7919 + 13); buildProp(S, p);
      if (performance.now() - t0 > 14) { progress?.(0.35 + 0.5 * i / P.length); await tick(); t0 = performance.now(); }
    }
    { const S = sec(0, 0); S.rng = mulberry(5); buildStrings(sec, this.layout, mulberry(77)); this.layout.piles.forEach((p, i) => { const q = sec(p.x, p.z); q.rng = mulberry(i * 31 + 7); buildPileMark(q, p); }); } await tick();
    // 镇外远景单独成块：不投影
    const far = { m: new Mesher('far', 20000, 40000), f: new Mesher('farf', 30000, 60000), smoke, clock, spin, q: k, world: this.world, rng: mulberry(99) }; buildOutskirts(far, this.layout); progress?.(0.9); await tick();
    for (const [key, s] of [...secs, ['far', far]]) for (const [ms, mat] of [[s.m, this.mat], [s.f, this.frondMat]]) { if (!ms.tris) continue; this._chunk(ms, mat, key === 'far'); }
    await tick();
    this.dyn = new Dynamic(this, { smoke, fire: smoke.fire || [], clock, spin }); progress?.(1);
  }

  _chunk(ms, mat, far) {
    const g = ms.geometry(), me = new THREE.Mesh(g, mat), L = g.userData.lod; me.name = 'town:' + ms.name; me.castShadow = !far; me.receiveShadow = !far; me.matrixAutoUpdate = false; me.updateMatrix();
    // 阴影只画结构档，省掉窗棂、灯泡等小三角形
    me.onBeforeShadow = () => { g.drawRange.count = L[0]; }; me.onAfterShadow = () => { g.drawRange.count = me.userData.n; }; me.userData.n = L[2]; g.setDrawRange(0, L[2]);
    this.group.add(me); this.chunks.push({ me, L, c: g.boundingSphere.center, r: g.boundingSphere.radius, far });
  }

  /** match 为 null 时（大厅）只做环境动画 */
  update(dt, view, match) {
    const cam = this.stage.camera.position, low = this.stage.quality === 'low';
    for (const k of this.chunks) { const d = Math.hypot(cam.x - k.c.x, cam.z - k.c.z) - k.r * 0.6, n = low || d > 38 ? k.L[1] : k.L[2]; if (k.me.userData.n !== n) { k.me.userData.n = n; k.me.geometry.drawRange.count = n; } }
    this.dyn?.update(dt, view, match);
  }
  onEvent(ev, match) { this.dyn?.onEvent(ev, match); }
}
