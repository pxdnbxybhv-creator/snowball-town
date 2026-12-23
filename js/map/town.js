// 小镇可视化。【临时占位，由“小镇”负责人重写】
import * as THREE from 'three';
import { townMaterial } from '../render/shading.js';

export class Town {
  constructor(stage, layout, world) { this.stage = stage; this.layout = layout; this.world = world; this.group = new THREE.Group(); stage.scene.add(this.group); }
  async load(progress) {
    const mats = { wood: '#9c6b46', stone: '#8d93a1', foliage: '#1f5a3c', snow: '#ffffff' };
    for (const c of this.layout.colliders) {
      const h = c.y1 - c.y0, geo = c.type === 'box' ? new THREE.BoxGeometry(c.hx * 2, h, c.hz * 2) : new THREE.CylinderGeometry(c.mat === 'foliage' ? 0.2 : c.r, c.r, h, 16);
      const m = new THREE.Mesh(geo, townMaterial(new THREE.MeshStandardMaterial({ color: mats[c.mat] || '#aaa' }), { snow: 1 })); m.position.set(c.x, (c.y0 + c.y1) / 2, c.z); m.rotation.y = c.yaw || 0; this.group.add(m);
    }
    this.dyn = new THREE.Group(); this.group.add(this.dyn);
    progress?.(1);
  }
  /** match 为 null 时（大厅）只做环境动画 */
  update(dt, view, match) {
    if (!match) { this.dyn.visible = false; return; } this.dyn.visible = true;
    if (this._m !== match) { this._m = match; this.dyn.clear(); this.props = match.props.map((p) => { const c = p.collider, m = new THREE.Mesh(new THREE.BoxGeometry(c.hx * 2, p.h, c.hz * 2), new THREE.MeshStandardMaterial({ color: '#fff' })); m.position.set(c.x, p.h / 2, c.z); m.rotation.y = c.yaw; this.dyn.add(m); return m; }); this.piles = match.piles.map((p) => { const m = new THREE.Mesh(new THREE.SphereGeometry(p.r, 16, 8), new THREE.MeshStandardMaterial({ color: '#fff' })); m.position.set(p.x, 0, p.z); this.dyn.add(m); return m; }); this.pk = new Map(); }
    match.props.forEach((p, i) => { this.props[i].visible = !p.broken; }); match.piles.forEach((p, i) => { this.piles[i].scale.setScalar(0.3 + 0.7 * p.amount / p.max); });
    for (const it of match.pickups) { let m = this.pk.get(it.id); if (!m) { m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshStandardMaterial({ color: { cocoa: '#8a4b2a', gift: '#d22', bag: '#eef' }[it.kind] })); this.dyn.add(m); this.pk.set(it.id, m); } m.position.set(it.x, it.y + 0.5, it.z); m.visible = it.active; }
    for (const [id, m] of this.pk) if (!match.pickups.some((i) => i.id === id)) { this.dyn.remove(m); this.pk.delete(id); }
  }
  onEvent(ev, match) {}
}
