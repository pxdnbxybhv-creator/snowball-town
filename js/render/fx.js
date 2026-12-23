// 弹道、粒子、贴花。【临时占位，由“特效与声音”负责人重写】
import * as THREE from 'three';

export class Fx {
  constructor(stage, world) { this.stage = stage; this.world = world; this.max = 160; this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#8ab' }), this.max); this.mesh.frustumCulled = false; this.mesh.count = 0; stage.scene.add(this.mesh); this._o = new THREE.Object3D(); }
  async load(progress) { progress?.(1); }
  reset() { this.mesh.count = 0; }
  onEvent(ev, match, view) {}
  update(dt, view, match) { if (!match) { this.mesh.count = 0; return; } let n = 0; for (const q of match.projectiles) { if (n >= this.max) break; const a = view.alpha; this._o.position.set(q.px + (q.x - q.px) * a, q.py + (q.y - q.py) * a, q.pz + (q.z - q.pz) * a); this._o.scale.setScalar(q.r); this._o.updateMatrix(); this.mesh.setMatrixAt(n++, this._o.matrix); } this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = true; }
}
