// 商店和仓库里的小图：用同一套 3D 模型现画，画过的存下来。每帧最多画两张，不卡界面。
import * as THREE from 'three';
import { ITEM } from '../data/furniture.js';
import { modelOf } from './models.js';
import { wallOf, floorOf } from './room.js';
import { PetView } from './pets.js';

const N = 144, V = new THREE.Vector3(), CURVE = new Uint8ClampedArray(4096);
for (let i = 0; i < 4096; i++) { const v = i / 4095, s = v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055; CURVE[i] = Math.round(s * 255); }

export class Thumbs {
  /** mats：HomeView 的一组材质 [亚光, 光面, 发光] */
  constructor(renderer, mats) {
    this.r = renderer; this.mats = mats; this.done = new Map(); this.want = []; this.scene = new THREE.Scene(); this.scene.add(new THREE.HemisphereLight('#fff6ea', '#d8c2ae', 2.7)); const s = new THREE.DirectionalLight('#fff0d8', 2.6); s.position.set(2, 3.4, 3); this.scene.add(s);
    this.cam = new THREE.PerspectiveCamera(22, 1, 0.05, 60);
  }
  /** 一张小图的画布；id 为家具编号，宠物写成 pet:编号 */
  get(id) {
    const c = document.createElement('canvas'); c.width = c.height = N; c.className = 'thumb'; c.setAttribute('aria-hidden', 'true'); const d = this.done.get(id); if (d) c.getContext('2d').putImageData(d, 0, 0); else this.want.push({ id, c }); return c;
  }
  /** 每帧调用 */
  update() {
    for (let n = 0; n < 2 && this.want.length;) { const { id, c } = this.want.shift(); if (!c.isConnected) continue; let d = this.done.get(id); if (!d) { d = this._draw(id); this.done.set(id, d); n++; } c.getContext('2d').putImageData(d, 0, 0); }
    if (this.want.length > 200) this.want = this.want.filter((w) => w.c.isConnected);
  }
  _object(id) {
    if (id.startsWith('pet:')) { const v = new PetView(id.slice(4), this.mats); v.pose(0.016, { move: 0, mode: '' }); return { o: v.root, yaw: 0.62, up: 0.24 }; }
    const t = ITEM[id], g = t.kind === 'paper' ? wallOf(0, id, 2.6) : t.kind === 'plank' ? floorOf(id) : modelOf(id), m = new THREE.Mesh(g, g.userData.mats.map((i) => this.mats[i])); return { o: m, own: t.kind === 'paper' || t.kind === 'plank', yaw: t.kind === 'wall' ? 0.3 : t.kind === 'paper' || t.kind === 'plank' ? 0 : 0.6, up: t.kind === 'wall' ? 0.08 : t.kind === 'paper' ? 0 : t.kind === 'plank' ? 1.5 : t.kind === 'rug' ? 0.95 : 0.4, flat: t.kind };
  }
  _draw(id) {
    const r = this.r, q = this._object(id), cam = this.cam; this.scene.add(q.o); q.o.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(q.o); if (q.flat === 'plank') b.set(new THREE.Vector3(-1.1, -0.01, -1.1), new THREE.Vector3(1.1, 0.01, 1.1)); if (q.flat === 'paper') b.set(new THREE.Vector3(-1, 0.1, 0), new THREE.Vector3(1, 2.1, 0.02));
    const c = b.getCenter(new THREE.Vector3()), dir = new THREE.Vector3(Math.sin(q.yaw) * Math.cos(q.up), Math.sin(q.up), Math.cos(q.yaw) * Math.cos(q.up)), T = Math.tan((cam.fov * Math.PI) / 360); let d = 0.5; cam.position.copy(c).add(dir); cam.up.set(0, 1, q.up > 1.4 ? -1 : 0); cam.lookAt(c); cam.updateMatrixWorld();
    // 刚好装下：把八个角投到镜头坐标里，求最近能退到多远。墙纸和地板要铺满整张图
    const ex = V.set(1, 0, 0).applyQuaternion(cam.quaternion).clone(), ey = V.set(0, 1, 0).applyQuaternion(cam.quaternion).clone(); for (let i = 0; i < 8; i++) { V.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(c); d = Math.max(d, Math.max(Math.abs(V.dot(ex)), Math.abs(V.dot(ey))) / T + V.dot(dir)); }
    cam.position.copy(c).addScaledVector(dir, d * (q.flat === 'plank' || q.flat === 'paper' ? 0.94 : 1.07)); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
    this.rt ||= new THREE.WebGLRenderTarget(N, N, { samples: 4, type: THREE.UnsignedByteType }); const was = r.getRenderTarget(), col = r.getClearColor(new THREE.Color()), al = r.getClearAlpha(), au = r.autoClear; r.setClearColor(0x000000, 0); r.autoClear = true; r.setRenderTarget(this.rt); r.render(this.scene, cam); const px = new Uint8Array(N * N * 4); r.readRenderTargetPixels(this.rt, 0, 0, N, N, px); r.setRenderTarget(was); r.setClearColor(col, al); r.autoClear = au;
    this.scene.remove(q.o); if (q.own) q.o.geometry.dispose(); return tidyPixels(px);
  }
}
/** 上下翻过来，把线性颜色换成屏幕颜色，边缘的半透明还原成不发黑的颜色 */
export function tidyPixels(px) {
  const o = new Uint8ClampedArray(N * N * 4); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = ((N - 1 - y) * N + x) * 4, j = (y * N + x) * 4, a = px[i + 3]; if (!a) continue; for (let k = 0; k < 3; k++) o[j + k] = CURVE[Math.min(4095, Math.round((px[i + k] / a) * 4095))]; o[j + 3] = a; } return new ImageData(o, N, N);
}
