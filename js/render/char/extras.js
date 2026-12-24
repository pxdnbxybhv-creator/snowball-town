// 角色周边：实例化的武器 / 手中雪球 / 雪块，KO 雪人，护盾与保护罩，小粒子。
import * as THREE from 'three';
import { clamp, smooth, TAU } from '../../core/util.js';
import { toGeometry, subset } from './model.js';
import { kidMaterial, makePalette } from './material.js';
import { B, PAL, HEAD } from './rig.js';

const CAP = 24, M4 = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler();
export const NAMES = [null, 'pistol', 'rifle', 'rocket', 'scythe', 'super', 'nade'];

/** 一种实例化网格 */
class Pool {
  constructor(geo, mat, cap, parent, { shadow = true, order = 0 } = {}) {
    this.state = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.tint = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
    this.state.setUsage(THREE.DynamicDrawUsage); this.tint.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aState', this.state); geo.setAttribute('aTint', this.tint);
    const m = (this.mesh = new THREE.InstancedMesh(geo, mat, cap)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = shadow; m.renderOrder = order; m.count = 0; m.visible = false; this.cap = cap; this.n = 0; parent.add(m);
  }
  begin() { this.n = 0; }
  add(matrix, snowed, fade, protect, ammo, col, spin) { const i = this.n; if (i >= this.cap) return; this.n++; this.mesh.setMatrixAt(i, matrix); this.state.setXYZW(i, snowed, fade, protect, ammo); this.tint.setXYZW(i, col ? col.r : 1, col ? col.g : 1, col ? col.b : 1, spin || 0); }
  end() { const m = this.mesh; m.count = this.n; m.visible = this.n > 0; if (this.n) { m.instanceMatrix.needsUpdate = this.state.needsUpdate = this.tint.needsUpdate = true; } }
}

const SPARK_V = /* glsl */`
attribute vec4 aP; attribute vec4 aC; attribute vec2 aK; varying vec2 vU; varying vec4 vC; varying float vK;
void main() { vU = position.xy; vC = aC; vK = aK.x; vec4 mv = modelViewMatrix * vec4(aP.xyz, 1.0); float s = sin(aK.y), c = cos(aK.y); mv.xy += vec2(position.x * c - position.y * s, position.x * s + position.y * c) * aP.w; gl_Position = projectionMatrix * mv; }`;
const SPARK_F = /* glsl */`
varying vec2 vU; varying vec4 vC; varying float vK;
void main() { vec2 p = vU; float r = length(p), a; 
  if (vK < 0.5) { float q = abs(p.x * p.y) * 26.0; a = exp(-q * 3.0) * smoothstep(1.0, 0.1, r) + exp(-r * r * 22.0); }
  else if (vK < 1.5) { float g = atan(p.y, p.x), f = abs(fract(g / 1.0471976 + 0.5) - 0.5) * 1.0471976, x = r * cos(f), y = r * sin(f); float d = min(abs(y), min(abs(y * 0.5 - (x - 0.42) * 0.866) , abs(y * 0.5 - (x - 0.68) * 0.866)) + step(0.24, y) * 9.0); a = smoothstep(0.085, 0.02, d) * smoothstep(0.98, 0.9, r) + exp(-r * r * 9.0) * 0.18; }
  else { a = smoothstep(1.0, 0.0, r); a *= a * 0.6; }
  gl_FragColor = vec4(vC.rgb * a * vC.a, 1.0); 
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
/** 小粒子：星芒(0) / 雪花(1) / 雾气(2)，一次绘制 */
class Sparks {
  constructor(parent, cap = 160) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.p = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.c = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.k = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); for (const a of [this.p, this.c, this.k]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aP', this.p); g.setAttribute('aC', this.c); g.setAttribute('aK', this.k);
    const m = (this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: SPARK_V, fragmentShader: SPARK_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }))); m.frustumCulled = false; m.renderOrder = 6; parent.add(m); this.cap = cap; this.list = []; this.n = 0; g.instanceCount = 0; this.g = g;
  }
  /** o:{x,y,z,vx,vy,vz,g,life,size,r,g2,b,kind,grow,spin} */
  emit(o) { if (this.list.length < this.cap - 40) { o.t = 0; o.a = Math.random() * TAU; this.list.push(o); } }
  /** 仅本帧显示一个 */
  put(x, y, z, size, r, g, b, a, kind, rot) { const i = this.n; if (i >= this.cap) return; this.n++; this.p.setXYZW(i, x, y, z, size); this.c.setXYZW(i, r, g, b, a); this.k.setXY(i, kind, rot); }
  begin(dt) { this.n = 0; const L = this.list; for (let i = L.length - 1; i >= 0; i--) { const o = L[i]; o.t += dt; if (o.t >= o.life) { L[i] = L[L.length - 1]; L.pop(); continue; } o.vy -= (o.g || 0) * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; const q = o.t / o.life; this.put(o.x, o.y, o.z, o.size * (1 + (o.grow || 0) * q), o.r, o.gg, o.b, smooth(0, 0.12, q) * (1 - q) * (o.alpha ?? 1), o.kind, o.a + (o.spin || 0) * o.t); } }
  end() { this.g.instanceCount = this.n; this.mesh.visible = this.n > 0; if (this.n) this.p.needsUpdate = this.c.needsUpdate = this.k.needsUpdate = true; }
  clear() { this.list.length = 0; }
}

const SHELL_V = /* glsl */`
attribute vec4 aS; varying vec3 vN; varying vec3 vV; varying vec3 vL; varying vec4 vS;
void main() { vL = position; vS = aS; vec4 w = instanceMatrix * vec4(position, 1.0); vec4 mv = modelViewMatrix * w; vN = normalize(normalMatrix * mat3(instanceMatrix) * position); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`;
const SHELL_F = /* glsl */`
uniform float uT; varying vec3 vN; varying vec3 vV; varying vec3 vL; varying vec4 vS;
float hex(vec2 p) { p = abs(p); return max(p.x * 0.866 + p.y * 0.5, p.y); }
void main() {
  float nv = abs(dot(normalize(vN), normalize(vV))), fr = pow(1.0 - nv, 2.4);
  vec3 L = normalize(vL); vec2 uv = vec2(atan(L.x, L.z) * 1.9099, L.y * 2.6); // 六边形冰格
  vec2 s = vec2(1.0, 1.7320508), a = mod(uv * 1.35, s) - s * 0.5, b = mod(uv * 1.35 - s * 0.5, s) - s * 0.5, g = dot(a, a) < dot(b, b) ? a : b; float e = smoothstep(0.40, 0.49, hex(vec2(g.y, g.x)));
  float an = atan(g.y, g.x), r = length(g), f = abs(fract(an / 1.0471976) - 0.5) * 1.0471976, fl = smoothstep(0.035, 0.012, abs(r * sin(f))) * step(r, 0.3) + smoothstep(0.03, 0.01, abs(r * sin(f) * 0.6 + r * cos(f) - 0.21)) * step(abs(r * sin(f)), 0.075);
  float cap = 1.0 - smoothstep(0.72, 0.95, abs(L.y)), sweep = smoothstep(0.88, 1.0, sin(L.y * 3.0 - uT * 2.6));
  float k = fr * 0.30 + (e * 0.10 + fl * 0.20 * smoothstep(0.15, 0.7, 1.0 - nv + sweep)) * cap * (0.35 + 0.65 * fr + sweep * 0.6) + 0.012;
  if (vS.z > 0.5) k = fr * 0.5 + 0.035 + e * 0.05 + fl * 0.07 * cap;   // 冻住：厚一层的白蓝冰壳，不流动
  float crack = vS.y; k = k * mix(1.0, 1.6, crack) * vS.x;
  gl_FragColor = vec4(mix(vec3(0.34, 0.78, 1.25), vec3(0.95, 1.05, 1.2), e * 0.5 + fl * 0.6) * k, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
class Shells {
  constructor(parent, cap = CAP) {
    const g = new THREE.SphereGeometry(1, 28, 18); this.s = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4); this.s.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aS', this.s);
    this.u = { uT: { value: 0 } }; const m = (this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ uniforms: this.u, vertexShader: SHELL_V, fragmentShader: SHELL_F, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, fog: false }), cap)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.renderOrder = 5; m.count = 0; m.visible = false; parent.add(m); this.n = 0; this.cap = cap;
  }
  begin(t) { this.n = 0; this.u.uT.value = t; }
  add(x, y, z, r, a, crack, ice = 0) { if (this.n >= this.cap || a < 0.01) return; this.mesh.setMatrixAt(this.n, M4.compose(P.set(x, y, z), Q.identity(), S.set(r, r * 1.16, r))); this.s.setXYZW(this.n++, a, crack, ice, 0); }
  end() { const m = this.mesh; m.count = this.n; m.visible = this.n > 0; if (this.n) m.instanceMatrix.needsUpdate = this.s.needsUpdate = true; }
}

const BLOB_V = /* glsl */`
attribute vec2 aA; varying vec2 vU; varying vec2 vA;
void main() { vU = position.xz; vA = aA; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }`;
const BLOB_F = /* glsl */`
varying vec2 vU; varying vec2 vA;
void main() { float r = length(vU), a = smoothstep(1.0, vA.y, r); a *= a * vA.x; if (a < 0.004) discard; gl_FragColor = vec4(0.004, 0.009, 0.03, a);
  #include <colorspace_fragment>
}`;
/** 脚底与身下的接触阴影，贴地软圆片 */
class Blobs {
  constructor(parent, cap = 110) {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 2), 2); this.a.setUsage(THREE.DynamicDrawUsage); g.setAttribute('aA', this.a);
    const m = (this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ vertexShader: BLOB_V, fragmentShader: BLOB_F, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }), cap)); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.renderOrder = 1; m.count = 0; m.visible = false; parent.add(m); this.n = 0; this.cap = cap;
  }
  begin() { this.n = 0; }
  /** N 为地面法线 */
  add(x, y, z, rx, rz, yaw, alpha, soft, N) { if (this.n >= this.cap || alpha < 0.01) return; Q.setFromUnitVectors(UP, N); QY.setFromAxisAngle(UP, yaw); Q.multiply(QY); this.mesh.setMatrixAt(this.n, M4.compose(P.set(x, y + 0.012, z), Q, S.set(rx, 1, rz))); this.a.setXY(this.n++, alpha, soft); }
  end() { const m = this.mesh; m.count = this.n; m.visible = this.n > 0; if (this.n) m.instanceMatrix.needsUpdate = this.a.needsUpdate = true; }
}
const UP = new THREE.Vector3(0, 1, 0), QY = new THREE.Quaternion();

export class Extras {
  constructor(group, chunks) {
    this.group = group; this.chunks = chunks; const pal = (this.pal = makePalette({})); this.pools = {};
    for (const n of NAMES) { if (!n) continue; const pivot = n === 'rifle' ? new THREE.Vector3(-0.012, -0.118, 1) : null, mat = kidMaterial({ palette: pal, pivot, wrap: 0.35, rim: 0.9 }).mat, gc = [0, 1].map((l) => chunks[`${n}_glass${l}`]), gl = gc[0] && kidMaterial({ palette: pal, pivot, wrap: 0.2, rim: 0.6, glass: true }).mat; this.pools[n] = [0, 1].map((l) => { const o = [new Pool(toGeometry([chunks[`${n}_${l}`]], { skin: false }), mat, CAP, group)]; if (gc[l]) o.push(new Pool(toGeometry([gc[l]], { skin: false }), gl, CAP, group, { shadow: false, order: 3 })); return o; }); }
    const snow = kidMaterial({ palette: pal, wrap: 0.5, rim: 0.9 }).mat; this.balls = new Pool(toGeometry([chunks.ball_0], { skin: false }), snow, 72, group); this.turrets = [0, 1].map((l) => new Pool(toGeometry([chunks[`turret_${l}`]], { skin: false }), snow, 18, group)); this.tur = new Map(); this.clumps = new Pool(toGeometry([chunks.clump_0], { skin: false }), snow, 160, group, { shadow: false });
    this.blobs = new Blobs(group); this.sparks = new Sparks(group); this.shells = new Shells(group); this.chunksFx = []; this.men = []; this.geo = new Map();
  }
  begin(dt, t) { for (const k in this.pools) for (const l of this.pools[k]) for (const p of l) p.begin(); for (const p of this.turrets) p.begin(); this.balls.begin(); this.clumps.begin(); this.sparks.begin(dt); this.shells.begin(t); this.blobs.begin(); }
  end() { for (const k in this.pools) for (const l of this.pools[k]) for (const p of l) p.end(); for (const p of this.turrets) p.end(); this.balls.end(); this.clumps.end(); this.sparks.end(); this.shells.end(); this.blobs.end(); }
  weapon(slot, lod, m, snowed, fade, protect, ammo, col, spin) { const p = this.pools[NAMES[slot]][lod]; p[0].add(m, snowed, fade, protect, ammo, col, spin); if (p[1] && fade > 0.6) p[1].add(m, 0, fade, protect, ammo, col, spin); }
  ball(x, y, z, r, fade = 1, rot = 0) { this.balls.add(M4.compose(P.set(x, y, z), Q.setFromEuler(E.set(rot * 1.3, rot, 0)), S.setScalar(r * 10)), 0, fade, 0, 1); }

  /** 雪人炮台：出现时弹出，开炮时一缩，消失时塌成一滩 */
  updateTurrets(dt, list, time, cam, normal) {
    if (!list && !this.tur.size) return;
    for (const q of list || []) { let s = this.tur.get(q.id); if (!s) { this.tur.set(q.id, (s = { t: 0, end: -1, yaw: q.yaw, kick: 0 })); this.burst(q.x, q.y + 0.35, q.z, 10, 1.8, 2.2, 0.55); } s.x = q.x; s.y = q.y; s.z = q.z; s.to = q.yaw; s.seen = this._tk = time; if (q.until - time < 0.35 && s.end < 0) s.end = 0; }
    for (const [id, s] of this.tur) {
      if (s.end < 0 && s.seen !== time) s.end = 0; if (s.end === 0) this.burst(s.x, s.y + 0.4, s.z, 9, 1.4, 1.4, 0.6); if (s.end >= 0 && (s.end += dt + 1e-5) > 0.35) { this.tur.delete(id); continue; }
      s.t += dt; s.kick *= Math.exp(-9 * dt); let d = (s.to - s.yaw) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; s.yaw += d * (1 - Math.exp(-12 * dt));
      const p = s.t < 0.9 ? 1 - Math.exp(-s.t * 7) * Math.cos(s.t * 17) : 1, m = s.end >= 0 ? s.end / 0.35 : 0, sy = Math.max(0.02, p * (1 - m * m) * (1 - 0.18 * s.kick)), sx = (0.55 + 0.45 * p) * (1 + 0.4 * m) * (1 + 0.1 * s.kick), l = Math.hypot(cam.x - s.x, cam.z - s.z) < 9 ? 0 : 1, k = 0.09 * s.kick;
      this.turrets[l].add(M4.compose(P.set(s.x + Math.sin(s.yaw) * k, s.y, s.z + Math.cos(s.yaw) * k), Q.setFromAxisAngle(UP, s.yaw), S.set(sx, sy, sx)), 0, 1, 0, 1); this.blobs.add(s.x, s.y, s.z, 0.42, 0.42, 0, 0.6 * (1 - m), 0.3, normal(s.x, s.z, s.y));
    }
  }

  /** 迸出一把雪块 */
  burst(x, y, z, n, sp, up = 2.4, size = 0.6) { for (let i = 0; i < n && this.chunksFx.length < 140; i++) { const a = Math.random() * TAU, k = sp * (0.35 + Math.random() * 0.75); this.chunksFx.push({ x: x + Math.cos(a) * 0.2, y: y + (Math.random() - 0.5) * 0.5, z: z + Math.sin(a) * 0.2, vx: Math.cos(a) * k, vz: Math.sin(a) * k, vy: up * (0.4 + Math.random()), s: size * (0.5 + Math.random() * 0.9), t: 0, life: 0.7 + Math.random() * 0.5, r: Math.random() * 6, w: (Math.random() - 0.5) * 16 }); } }

  // ---------- KO 雪人 ----------
  /** hat 为 kids.bin 里的头饰块名 */
  _manGeo(hat, lod) {
    const k = `${hat}_${lod}`; let g = this.geo.get(k); if (g) return g;
    const h = subset(this.chunks[k], (b, pal) => pal !== PAL.HAIR), p = h.pos; for (let i = 0; i < p.length; i += 3) { p[i] *= 1.1; p[i + 1] = 1.08 + (p[i + 1] - 1.08) * 1.1; p[i + 2] *= 1.1; }   // 与角色的头同样放大 1.1 倍
    g = toGeometry([this.chunks[`snowman_${lod}`], h], { skin: false }); this.geo.set(k, g); return g;
  }
  addSnowman(id, hat, palette, x, y, z, yaw, until) {
    let m = this.men.find((q) => q.id === id && q.free);
    if (!m) { const { mat, u } = kidMaterial({ palette, wrap: 0.5, rim: 1 }); m = { id, u, mesh: new THREE.Mesh(this._manGeo(hat, 0), mat) }; m.mesh.castShadow = m.mesh.receiveShadow = true; this.group.add(m.mesh); this.men.push(m); }
    m.free = false; m.hat = hat; m.u.uFace.value.set(hat === 'pumpkin' ? 0.75 : 0, 0, 0, 0); m.u.uPal.value = palette; m.t = 0; m.until = until; m.end = -1; m.x = x; m.y = y; m.z = z; m.yaw = yaw; m.mesh.visible = true; m.mesh.position.set(x, y, z); m.mesh.rotation.set(0, yaw, 0); this.burst(x, y + 0.7, z, 14, 2.6, 2.6, 0.7);
    for (let i = 0; i < 6; i++) this.sparks.emit({ x: x + (Math.random() - 0.5) * 0.7, y: y + 0.3 + Math.random() * 1.1, z: z + (Math.random() - 0.5) * 0.7, vx: (Math.random() - 0.5) * 2, vy: 0.6 + Math.random(), vz: (Math.random() - 0.5) * 2, life: 0.5, size: 0.3, grow: 1.2, r: 0.2, gg: 0.23, b: 0.3, kind: 2, alpha: 0.45 });
  }
  melt(id) { for (const m of this.men) if (m.id === id && !m.free && m.end < 0) m.end = 0; }
  updateMen(dt, cam, time, normal) {
    for (const m of this.men) {
      if (m.free) continue; m.t += dt; if (m.end < 0 && time !== null && time > m.until) m.end = 0; const o = m.mesh, d = Math.hypot(cam.x - m.x, cam.z - m.z); o.geometry = this._manGeo(m.hat, d > 11 ? 1 : 0); this.blobs.add(m.x, m.y, m.z, 0.62, 0.62, 0, m.end >= 0 ? 0.2 : 0.6, 0.35, normal(m.x, m.z, m.y));
      if (m.end >= 0) { const f = m.end === 0; m.end += dt; if (f) { this.burst(m.x, m.y + 0.8, m.z, 26, 2.2, 2.4, 1.1); } const q = m.end / 0.32; if (q >= 1) { m.free = true; o.visible = false; continue; } const s = 1 - q * q; o.scale.set(1 + 0.35 * q, Math.max(0.02, s), 1 + 0.35 * q); continue; }
      // 砰地鼓起来，晃两下站稳
      const t = m.t, g = t < 0.16 ? 0.25 + 0.75 * (t / 0.16) : 1, w = t > 0.1 ? Math.exp(-(t - 0.1) * 5.5) * Math.cos((t - 0.1) * 21) : 0; o.scale.set(g * (1 + 0.24 * w), g * (1 - 0.3 * w), g * (1 + 0.24 * w)); o.rotation.set(0, m.yaw, 0.09 * Math.exp(-t * 2.2) * Math.sin(t * 13));
    }
  }
  updateChunks(dt, floor) {
    const L = this.chunksFx; for (let i = L.length - 1; i >= 0; i--) { const c = L[i]; c.t += dt; if (c.t > c.life) { L[i] = L[L.length - 1]; L.pop(); continue; } c.vy -= 13 * dt; c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt; const gy = floor(c.x, c.z) + 0.03; if (c.y < gy) { c.y = gy; c.vy *= -0.25; c.vx *= 0.5; c.vz *= 0.5; c.w *= 0.4; } c.r += c.w * dt; const s = c.s * (1 - smooth(0.55, 1, c.t / c.life)); this.clumps.add(M4.compose(P.set(c.x, c.y, c.z), Q.setFromEuler(E.set(c.r, c.r * 0.7, 0)), S.setScalar(Math.max(0.01, s))), 0, 1, 0, 1); }
  }
  clear() { this.chunksFx.length = 0; this.tur.clear(); this.sparks.clear(); for (const m of this.men) { m.free = true; m.mesh.visible = false; } }
}
void clamp;
