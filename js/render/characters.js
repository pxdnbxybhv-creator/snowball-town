// 角色与武器模型、动画。【临时占位，由“角色”负责人重写】
import * as THREE from 'three';
import { SKINS } from '../data/skins.js';
import { TEAMS } from '../config.js';

export class Characters {
  constructor(stage, world) { this.stage = stage; this.world = world; this.group = new THREE.Group(); stage.scene.add(this.group); this.list = []; }
  async load(progress) { progress?.(1); }
  _make(skin, team) {
    const s = SKINS[skin], g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.6, 6, 14), new THREE.MeshStandardMaterial({ color: team >= 0 ? TEAMS[team].color : s.jacket })); b.position.y = 0.65;
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.28, 20, 14), new THREE.MeshStandardMaterial({ color: s.skin })); h.position.y = 1.35;
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, 0.5), new THREE.MeshStandardMaterial({ color: '#cfe' })); w.position.set(0.32, 1.1, -0.4);
    g.add(b, h, w); g.userData.w = w; return g;
  }
  /** 新对局：按 match.players 建立角色 */
  setMatch(match) { this.group.clear(); this.list = match.players.map((p) => { const g = this._make(p.skin, p.team); this.group.add(g); return g; }); }
  /** 大厅：在 spot{x,z,yaw} 展示一个角色 */
  showLobby(skin, spot) { this.group.clear(); this.list = []; const g = this._make(skin, -1); g.position.set(spot.x, this.world.heightAt(spot.x, spot.z), spot.z); g.rotation.y = spot.yaw + Math.PI; this.group.add(g); }
  /** 领奖：entries=[{skin,team,name}] 按名次；spot 为中心 */
  showPodium(entries, spot, win) { this.group.clear(); this.list = []; entries.forEach((e, i) => { const g = this._make(e.skin, e.team); g.position.set(spot.x + [0, -1.6, 1.6, -3.1, 3.1][i], this.world.heightAt(spot.x, spot.z), spot.z); g.rotation.y = Math.PI; this.group.add(g); }); }
  onEvent(ev, match, view) {}
  update(dt, view, match) { if (match) match.players.forEach((p, i) => { const g = this.list[i]; g.position.set(p.rx, p.ry, p.rz); g.rotation.y = p.ryaw; g.visible = p.alive && !(p.id === view.meId && view.camDist < 0.9); g.userData.w.scale.setScalar(0.3 + p.slot * 0.5); }); }
}
