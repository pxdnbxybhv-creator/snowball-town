// 特效共用：图集编号、光照/雾 GLSL、环形实例缓冲。
import * as THREE from 'three';
import { TOWN, LAMP_PARS, FOG_GLSL, MAX_FLASH, townState } from '../shading.js';

/** 图集格子（assets/fx/gen_atlas.py，8×4） */
export const F = {
  puff: 0, wisp: 4, haze: 6, spray: 8, clump: 10, flake: 12, shard: 15,
  splat: 16, crack: 20, crater: 21, foot: 22, softring: 23,
  glow: 24, star: 25, streak: 26, ring: 27, disc: 28, spraywide: 29, dust: 30, solid: 31,
};

/** 全部特效材质共享的 uniform（同一引用） */
export const FXU = {
  uMap: { value: /** @type {any} */ (null) },
  uTime: { value: 0 },
  uAmb: { value: new THREE.Vector3(0.20, 0.285, 0.50) },     // 露天雪面在月光/天光下的亮度
  uLampK: { value: 0.17 },                                     // 暖灯照度 → 雪面亮度
  uFogD: { value: 0.012 },
  uPx: { value: 0.0012 },                                     // 1 像素对应的 (世界尺寸/距离)
  uNoise: TOWN.uTownNoise,
};

export function uniforms(extra = {}) { return Object.assign({}, TOWN, FXU, extra); }
export function defines(extra = {}) { return townState.hills ? { TOWN_HILLS: '', ...extra } : { ...extra }; }

export const ATLAS_GLSL = /* glsl */`
vec2 fxCell(float f, vec2 uv) { return (vec2(mod(f, 8.0), 3.0 - floor(f / 8.0)) + clamp(uv, 0.004, 0.996)) / vec2(8.0, 4.0); }
`;

/** 顶点阶段：某点的雪面亮度（冷天光 + 烘焙暖灯 + 短促点光）与雾 */
export const LIGHT_GLSL = /* glsl */`
uniform vec3 uAmb; uniform float uLampK, uFogD, uTime, uPx;
uniform int uTownFlashN; uniform vec4 uTownFlashP[${MAX_FLASH}]; uniform vec3 uTownFlashC[${MAX_FLASH}];
${LAMP_PARS}
${FOG_GLSL}
vec3 fxLight(vec3 p) {
  vec4 l = townLampAt(p);
  vec3 c = uAmb * (0.5 + 0.5 * l.a) + min(max(l.rgb, vec3(0.0)), vec3(9.0)) * uLampK;
  for (int i = 0; i < uTownFlashN; i++) {
    vec3 q = uTownFlashP[i].xyz - p; float r = dot(q, q), f = max(1.0 - r * uTownFlashP[i].w, 0.0);
    c += min(uTownFlashC[i] * f * f / (1.4 + r) * 0.05, vec3(0.4));
  }
  return c;
}
vec4 fxFog(vec3 p) { vec3 o = p - cameraPosition; return vec4(townFogColor(o), townFogAmount(o, uFogD)); }
`;

/** 片元阶段收尾：色调映射与色彩空间（直接画到屏幕时生效；画到 HDR 目标时自动为空操作），再做预乘 */
export const OUT_GLSL = /* glsl */`
void fxOut(vec3 c, float a, float add) {
  #ifdef TONE_MAPPING
  c = toneMapping(c);
  #endif
  gl_FragColor = vec4(linearToOutputTexel(vec4(c, 1.0)).rgb * a, a * (1.0 - add));
}
`;

export const BLEND = { transparent: true, depthWrite: false, depthTest: true, blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor };

/** 交错实例缓冲：names 每项 4 个浮点。环形写入，只上传改动的区段。 */
export class Ring {
  constructor(geo, names, max, dynamic = false) {
    this.max = max; this.stride = names.length * 4; this.head = 0; this.used = 0; this.lo = Infinity; this.hi = -1; this.dead = 0; this.all = dynamic;
    this.data = new Float32Array(max * this.stride);
    this.buf = new THREE.InstancedInterleavedBuffer(this.data, this.stride, 1); this.buf.setUsage(THREE.DynamicDrawUsage);
    names.forEach((n, i) => geo.setAttribute(n, new THREE.InterleavedBufferAttribute(this.buf, 4, i * 4)));
    this.geo = geo; geo.instanceCount = 0;
    this._r = [{ start: 0, count: 0 }];
  }
  /** 取下一个槽位的浮点偏移 */
  next() {
    const i = this.head; this.head = (i + 1) % this.max; if (i + 1 > this.used) this.used = i + 1;
    if (i < this.lo) this.lo = i; if (i > this.hi) this.hi = i;
    return i * this.stride;
  }
  /** 提交上传；life：全部实例死亡的时刻，过了就不再绘制 */
  flush(now) {
    if (this.hi >= 0) {
      // 环绕时 lo..hi 会覆盖整段，此时整段上传（很少发生）
      const u = this.buf.updateRanges, r = this._r[0];
      if (u.length) { this.lo = Math.min(this.lo, r.start / this.stride); this.hi = Math.max(this.hi, (r.start + r.count) / this.stride - 1); }  // 上次还没被渲染取走
      u.length = 0; r.start = this.lo * this.stride; r.count = (this.hi - this.lo + 1) * this.stride; u.push(r);
      this.buf.needsUpdate = true; this.lo = Infinity; this.hi = -1;
    }
    this.geo.instanceCount = now < this.dead ? this.used : 0;
    if (now >= this.dead && this.buf.updateRanges.length === 0) { this.head = 0; this.used = 0; }
  }
  clear() { this.dead = 0; this.head = 0; this.used = 0; this.geo.instanceCount = 0; this.lo = Infinity; this.hi = -1; }
}

export function quadGeo() {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}

/** 捏出来的雪团：带凹凸的低模球 */
export function lumpGeo(detail, amp, seed = 1) {
  const s = new THREE.IcosahedronGeometry(1, detail), p = s.attributes.position, n = new Float32Array(p.count * 3), acc = new Map();
  const v = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const w = (x, y, z) => Math.sin(x * 3.1 + seed) * Math.sin(y * 2.7 + seed * 1.7) * Math.sin(z * 3.4 + seed * 2.3) + 0.5 * Math.sin(x * 6.3 + y * 4.1 + seed) * Math.sin(z * 5.7 - y * 3.3) + 0.25 * Math.sin(x * 11 + z * 9) * Math.sin(y * 12 + seed);
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = 1 + amp * w(v.x, v.y, v.z); p.setXYZ(i, v.x * k, v.y * k, v.z * k); }
  const key = (i) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2); b.sub(a); c.sub(a); b.cross(c);
    for (let k = 0; k < 3; k++) { const q = key(i + k); const o = acc.get(q) || new THREE.Vector3(); o.add(b); acc.set(q, o); }
  }
  // 合并重复顶点并生成索引
  const idx = [], pos = [], nor = [], map = new Map();
  for (let i = 0; i < p.count; i++) { const q = key(i); let j = map.get(q); if (j === undefined) { j = pos.length / 3; map.set(q, j); pos.push(p.getX(i), p.getY(i), p.getZ(i)); const o = acc.get(q).normalize(); nor.push(o.x, o.y, o.z); } idx.push(j); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3)); g.setIndex(idx);
  return g;
}

/** 特效网格的统一外壳：不做视锥裁剪、不投影 */
export function mesh(geo, mat, order) {
  const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = false; return m;
}
