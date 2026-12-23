// 降雪（GPU 顶点着色器全算）与灯晕：雪花飘过暖灯时会被照亮
import * as THREE from 'three';
import { TOWN, LAMP_PARS, townState } from './shading.js';
import { mulberry } from '../core/util.js';

export class Snowfall {
  constructor(scene) {
    const N = this.max = 5200, rnd = mulberry(31), a = new Float32Array(N * 3), b = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) { a.set([rnd(), rnd(), rnd()], i * 3); const big = i % 26 === 0 ? 1 : 0; b.set([big ? 1 : 0, rnd(), rnd() * 6.2832, 0.7 + rnd() * 0.6], i * 4); }
    const g = this.geo = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aS', new THREE.BufferAttribute(b, 4));
    this.u = { ...pick(), uCen: { value: new THREE.Vector3() }, uPx: { value: 600 }, uMaxPx: { value: 12 }, uAmt: { value: 1 }, uClear: { value: 0 } };
    const m = this.mat = new THREE.ShaderMaterial({
      name: 'snowfall', uniforms: this.u, transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: `attribute vec4 aS; uniform vec3 uCen; uniform float uPx, uMaxPx, uAmt, uClear, uTownTime; varying vec4 vC; varying float vSoft; ${LAMP_PARS}
const vec3 BOX = vec3(30.0, 15.0, 30.0);
void main() {
  float t = uTownTime; vec3 v = vec3(0.55 + 0.25 * aS.y, -1.05 * aS.w - 0.25 * aS.x, 0.38 + 0.2 * aS.w);
  vec3 q = position * BOX + v * t; q.x += sin(t * (0.7 + aS.y) + aS.z) * 0.32; q.z += cos(t * (0.55 + aS.y * 0.8) + aS.z * 1.7) * 0.28;
  vec3 p = uCen + (fract((q - uCen) / BOX) - 0.5) * BOX;
  vec4 mv = viewMatrix * vec4(p, 1.0); float d = max(-mv.z, 0.05);
  gl_Position = projectionMatrix * mv;
  float r = mix(0.013 + 0.012 * aS.y, 0.022, aS.x), px = r * uPx / d;
  float cap = mix(uMaxPx * 0.5, uMaxPx, aS.x), s = clamp(px, 1.4, cap);
  float a = min(px / s, 1.0); a *= a;
  // 贴脸的雪花淡出；准星附近更淡，保证瞄准清楚
  a *= smoothstep(1.1, 3.2, d); vec2 n = gl_Position.xy / max(gl_Position.w, 0.01); a *= mix(0.42, 1.0, smoothstep(0.02, 0.34, length(n))) ;
  a *= 1.0 - uClear * (1.0 - smoothstep(0.15, 0.7, length(n))) * 0.8;
  vec3 e = abs(p - uCen) / (BOX * 0.5); a *= 1.0 - smoothstep(0.72, 1.0, max(e.x, e.z));
  vec4 L = townLampAt(p);
  a *= smoothstep(0.12, 0.45, L.a) * uAmt;                         // 屋檐、墙根处雪花稀少
  vec3 c = vec3(0.30, 0.38, 0.54) + min(L.rgb, vec3(3.0)) * 0.42;
  vC = vec4(c, clamp(a * mix(0.85, 0.40, aS.x), 0.0, 1.0)); vSoft = clamp((s - 3.0) / 6.0, 0.0, 1.0);
  gl_PointSize = s; if (vC.a < 0.012) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`,
      fragmentShader: 'varying vec4 vC; varying float vSoft; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; float a = vC.a * (1.0 - smoothstep(mix(0.45, 0.1, vSoft), 1.0, r)); gl_FragColor = vec4(vC.rgb * a, a); }',
    });
    if (townState.hills) m.defines = { TOWN_HILLS: 1 };
    this.points = new THREE.Points(g, m); this.points.frustumCulled = false; this.points.renderOrder = 950; this.points.matrixAutoUpdate = false; this.points.name = 'snowfall'; scene.add(this.points);
    this._f = new THREE.Vector3();
  }
  setCount(n) { this.geo.setDrawRange(0, Math.min(n, this.max)); }
  update(camera, viewH, view) {
    const f = camera.getWorldDirection(this._f), l = Math.hypot(f.x, f.z) || 1, k = 10 / l;
    this.u.uCen.value.set(camera.position.x + f.x * k, Math.max(camera.position.y + 1.5 + f.y * 4, 4.5), camera.position.z + f.z * k);
    this.u.uPx.value = viewH / Math.tan((camera.fov * Math.PI) / 360); this.u.uMaxPx.value = viewH * 0.016; this.u.uClear.value = view?.ads || 0;
  }
}

/** 灯晕：每盏灯一片朝向相机的柔光，像雪雾里散开的暖光（一次绘制） */
export class LampHalos {
  constructor(scene, layout) {
    const L = layout.lamps, n = L.length, A = new Float32Array(Math.max(1, n) * 4), B = new Float32Array(Math.max(1, n) * 4), c = new THREE.Color(), fires = layout.fires || [];
    L.forEach((l, i) => { const fire = fires.some((f) => Math.hypot(f.x - l.x, f.z - l.z) < 1.2); c.set(l.color ?? (fire ? '#ff8a3a' : '#ffb765')); const k = Math.min(1.6, l.intensity ?? 1); A.set([l.x, l.y, l.z, (fire ? 3.2 : 2.5) * Math.sqrt(k)], i * 4); B.set([c.r * k, c.g * k, c.b * k, fire ? 1 : 0], i * 4); });
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(A, 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(B, 4)); g.instanceCount = n;
    const m = new THREE.ShaderMaterial({ name: 'lampHalo', uniforms: { uTownFire: TOWN.uTownFire }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, toneMapped: false,
      vertexShader: 'attribute vec4 iA, iB; uniform float uTownFire; varying vec2 vQ; varying vec3 vC; void main() { vec4 mv = viewMatrix * vec4(iA.xyz, 1.0); float d = max(length(mv.xyz), 0.1); mv.xyz *= 1.0 - min(0.45 / d, 0.5); vQ = position.xy; mv.xy += position.xy * iA.w; vC = iB.rgb * mix(1.0, uTownFire, iB.w) * smoothstep(0.8, 4.0, d) * exp(-d * 0.010); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying vec2 vQ; varying vec3 vC; void main() { float r = length(vQ); float e = max(1.0 - r, 0.0); float g = e * e * (0.045 + 0.30 * exp(-r * 9.0)); gl_FragColor = vec4(vC * g, 1.0); }' });
    this.mesh = new THREE.Mesh(g, m); this.mesh.frustumCulled = false; this.mesh.renderOrder = 940; this.mesh.matrixAutoUpdate = false; this.mesh.name = 'halos'; if (n) scene.add(this.mesh);
  }
}

function pick() { const o = {}; for (const k of ['uTownVolC', 'uTownVolD', 'uTownRect', 'uTownFire', 'uTownHgt', 'uTownHgtR', 'uTownTime']) o[k] = TOWN[k]; return o; }
