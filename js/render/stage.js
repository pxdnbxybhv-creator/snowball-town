// 渲染器、相机、灯光、天空、地面、后期、画质。【临时占位，由“光影”负责人重写】
import * as THREE from 'three';

export class Stage {
  constructor(canvas, settings) {
    this.canvas = canvas; this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color('#26375e'); this.scene.fog = new THREE.FogExp2('#31456f', 0.012);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.08, 400);
    this.quality = settings.quality === 'auto' ? 'high' : settings.quality;
    this.time = 0;
  }
  async load(layout, world, progress) {
    this.scene.add(new THREE.HemisphereLight('#9db8ff', '#5a6a8c', 1.6));
    const sun = new THREE.DirectionalLight('#cfe0ff', 1.6); sun.position.set(-30, 50, 20); this.scene.add(sun);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(300, 300).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#dfe9f5', roughness: 0.9 })); this.scene.add(g);
    progress?.(1);
  }
  setQuality(q) { this.quality = q; }
  resize() { const w = innerWidth, h = innerHeight; this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
  /** 短促点光：枪口、爆炸 */
  flash(x, y, z, color = '#ffd9a0', intensity = 10, radius = 8, life = 0.12) {}
  update(dt, view) { this.time += dt; }
  render(dt, view) { this.renderer.render(this.scene, this.camera); }
}
