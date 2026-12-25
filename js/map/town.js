// 小镇可视化：按区块合并静态模型，动态物（雪堆、补给、可破坏掩体、木马、钟、火、烟）见 dynamic.js。
import * as THREE from 'three';
import { mulberry } from '../core/util.js';
import { Mesher } from './geo.js';
import { loadTextures, makeTownMat, makeFrondMat } from './mats.js';
import { buildProp, buildStrings, buildOutskirts, buildPileMark } from './build-props.js';
import { Dynamic, onStage, bulbMesh } from './dynamic.js';

/** 各画质的距离分级（米，量到区块近侧）：[细节档消失, 常规档消失] */
const LOD = { high: [13, 47], medium: [10, 38], low: [-99, 15] };
const CLEAR = 8.6, CELL = 24;                                   // 区块边长（米）
const tick = () => new Promise((r) => setTimeout(r, 0));

export class Town {
  constructor(stage, layout, world) { this.stage = stage; this.layout = layout; this.world = world; this.group = new THREE.Group(); this.group.name = 'town'; stage.scene.add(this.group); this.chunks = []; }

  async load(progress) {
    const q = this.stage.quality, k = q === 'low' ? 0.5 : 1; this.quality = q; progress?.(0.02);
    this.tex = await loadTextures(q, (v) => progress?.(0.02 + v * 0.3));
    this.mat = makeTownMat(this.tex); this.frondMat = makeFrondMat(this.tex);
    const secs = new Map(), smoke = [], clock = [], spin = [], bulbs = [];
    const sec = (x, z) => { const i = Math.max(-3, Math.min(2, Math.floor(x / CELL))), j = Math.max(-3, Math.min(2, Math.floor(z / CELL))), key = i + ',' + j; let s = secs.get(key); if (!s) { secs.set(key, s = { m: new Mesher(key, 30000, 60000), f: new Mesher(key + 'f', 8000, 16000), smoke, clock, spin, bulbs, q: k, world: this.world, seed: (i + 9) * 31 + j + 9 }); s.m.noFine = s.f.noFine = s.m.lean = k < 1; } return s; };   // 低画质不生成细节档
    // 广场正中的圣诞树、礼物、长椅和从树上牵出去的灯串单独成块：“无尽抵御”里这块地方要盖防御塔，整块收起来（见 js/sim/siege.js 的 CLEAR）
    const mid = sec(0, 0), ctr = { ...mid, m: new Mesher('mid', 30000, 60000), f: new Mesher('midf', 8000, 16000), bulbs: [] }; ctr.m.noFine = ctr.f.noFine = ctr.m.lean = k < 1;
    const inner = (p) => ['tree', 'gift', 'bench'].includes(p.k) && Math.hypot(p.x, p.z) < CLEAR;
    const P = this.layout.props; let t0 = performance.now();
    for (let i = 0; i < P.length; i++) {
      const p = P[i], S = inner(p) ? ctr : sec(p.x, p.z); S.rng = mulberry(i * 7919 + 13); buildProp(S, p);
      if (performance.now() - t0 > 14) { progress?.(0.35 + 0.5 * i / P.length); await tick(); t0 = performance.now(); }
    }
    { const S = sec(0, 0); S.rng = mulberry(5); let n = 0; const ST = this.layout.strings; buildStrings((x, z) => { const a = ST[n++]?.a; return a && Math.hypot(a[0], a[2]) < 4 ? ctr : sec(x, z); }, this.layout, mulberry(77)); this.layout.piles.forEach((p, i) => { if (onStage(p.x, p.z)) return; const q = sec(p.x, p.z); q.rng = mulberry(i * 31 + 7); buildPileMark(q, p); }); } await tick();
    // 镇外远景单独成块：不投影
    const fars = new Map(), farRng = mulberry(99), sector = (a) => { const i = Math.floor(((a / (Math.PI * 2)) % 1 + 1) % 1 * 8) & 7; let s = fars.get(i); if (!s) { fars.set(i, s = { m: new Mesher('far' + i, 6000, 9000), f: new Mesher('farf' + i, 16, 16), smoke, clock, spin, bulbs, q: k, world: this.world, rng: farRng }); s.m.gy = s.f.gy = null; s.m.noFine = s.m.lean = k < 1; } return s; };
    buildOutskirts(sector, this.layout); progress?.(0.9); await tick();
    for (const s of [...secs.values(), ...fars.values()]) for (const [ms, mat] of [[s.m, this.mat], [s.f, this.frondMat]]) { if (ms.tris) this._chunk(ms, mat, ms.name.startsWith('far')); }
    this.mid = []; for (const [ms, mat] of [[ctr.m, this.mat], [ctr.f, this.frondMat]]) if (ms.tris) this.mid.push(this._chunk(ms, mat, false));
    await tick();
    const few = (b) => (k < 1 ? b.filter((q) => q[7] < 2) : b);
    this.dyn = new Dynamic(this, { smoke, fire: smoke.fire || [], clock, spin, bulbs: few(bulbs) }); if (ctr.bulbs.length) { this.midBulbs = bulbMesh(few(ctr.bulbs)); this.group.add(this.midBulbs); } progress?.(1);
  }

  _chunk(ms, mat, far) {
    const g = ms.geometry(), me = new THREE.Mesh(g, mat), L = g.userData.lod; me.name = 'town:' + ms.name; me.castShadow = !far; me.receiveShadow = !far; me.matrixAutoUpdate = false; me.updateMatrix();
    // 阴影只画结构档，省掉窗棂、灯泡等小三角形
    const rec = { me, L, c: g.boundingSphere.center, r: g.boundingSphere.radius, far, sh: true, box: g.boundingBox };
    me.onBeforeShadow = () => { g.drawRange.count = rec.sh ? L[0] : 0; }; me.onAfterShadow = () => { g.drawRange.count = me.userData.n; }; me.userData.n = L[3]; g.setDrawRange(0, L[3]);
    this.group.add(me); this.chunks.push(rec); return rec;
  }

  /** match 为 null 时（大厅）只做环境动画 */
  update(dt, view, match) {
    const mid = !match?.siege; if (this._mid !== mid) { this._mid = mid; for (const r of this.mid) r.me.visible = mid; if (this.midBulbs) this.midBulbs.visible = mid; }
    if (this.midBulbs && mid) { const u = this.midBulbs.material.uniforms, v = this.dyn?.bulbs?.material.uniforms; if (v) { u.uT.value = v.uT.value; u.uH.value = v.uH.value; } }
    const cam = this.stage.camera.position, [D1, D0] = LOD[this.stage.quality] || LOD.high;
    for (const k of this.chunks) { const d = Math.hypot(cam.x - k.c.x, cam.z - k.c.z) - k.r * 0.6, n = d > D0 && !k.far ? k.L[1] : d > D1 ? k.L[2] : k.L[3]; if (k.me.userData.n !== n) { k.me.userData.n = n; k.me.geometry.drawRange.count = n; } }
    // 阴影：按光照空间里的真实包围盒再筛一遍（包围球太松）
    const X = this.stage._bx, Y = this.stage._by, sun = this.stage.sun;
    if (X && sun) {
      const t = sun.target.position, a0 = t.dot(X), b0 = t.dot(Y), R = this.stage.range + 1.5;
      for (const k of this.chunks) {
        if (k.far) continue; if (!k.ls) { const b = k.box, q = k.ls = [1e9, -1e9, 1e9, -1e9]; for (let i = 0; i < 8; i++) { const x = i & 1 ? b.max.x : b.min.x, y = i & 2 ? b.max.y : b.min.y, z = i & 4 ? b.max.z : b.min.z, a = x * X.x + y * X.y + z * X.z, c = x * Y.x + y * Y.y + z * Y.z; q[0] = Math.min(q[0], a); q[1] = Math.max(q[1], a); q[2] = Math.min(q[2], c); q[3] = Math.max(q[3], c); } }
        const q = k.ls; k.sh = q[1] > a0 - R && q[0] < a0 + R && q[3] > b0 - R && q[2] < b0 + R;
      }
    }
    this.dyn?.update(dt, view, match);
  }
  onEvent(ev, match) { this.dyn?.onEvent(ev, match); }
}
