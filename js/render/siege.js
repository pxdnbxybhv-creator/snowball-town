// 无尽抵御的画面：防御塔、炮塔、指挥位、设施、陷阱、捣蛋鬼、预警圈、光束与血条。
// 只读 match.siege 的状态和事件，不改任何规则。模型在 siege-models.js，一次性特效在 fx/siege.js。
import * as THREE from 'three';
import { clamp, damp, dampAngle, lerp, smooth, wrapAngle, TAU } from '../core/util.js';
import { glowMesh, setLean } from '../map/dynamic.js';
import { TOWER, towerAt, GUN, MOB, TRAPS, SIDES, MOBS } from '../data/siege.js';
import { ACT } from '../sim/siegemob.js';
import { makePalette } from './char/material.js';
import { B } from './char/rig.js';
import * as G from './siege-models.js';

const M = new THREE.Matrix4(), M2 = new THREE.Matrix4(), M3 = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), E = new THREE.Euler(), SPH = new THREE.Sphere();
const at = (m, x, y, z, ry = 0, rx = 0, s = 1, rz = 0) => m.compose(P.set(x, y, z), Q.setFromEuler(E.set(rx, ry, rz, 'YXZ')), S.set(s, s, s));

/** 各种捣蛋鬼的配色：帽子都是南瓜，衣服一眼能分出种类 */
const PALS = {
  runner: { JACKET: '#c43a2a', JACKET2: '#ffc53d', SCARF: '#ffc53d', SCARF2: '#c43a2a', PANTS: '#4a1f1f' },
  thrower: { JACKET: '#2f62b8', JACKET2: '#cfe6ff', SCARF: '#cfe6ff', SCARF2: '#2f62b8', PANTS: '#1f2c4a' },
  climber: { JACKET: '#2f8a4a', JACKET2: '#c8f08a', SCARF: '#c8f08a', SCARF2: '#2f8a4a', PANTS: '#1f3a28' },
  shield: { JACKET: '#5a6474', JACKET2: '#c9d2e0', SCARF: '#ff8a1f', SCARF2: '#5a6474', PANTS: '#2c313a' },
  flyer: { JACKET: '#23202e', JACKET2: '#b06cff', SCARF: '#b06cff', SCARF2: '#5b2a80', PANTS: '#1c1a26' },
  bomber: { JACKET: '#3a2a22', JACKET2: '#ff5a2a', SCARF: '#ff5a2a', SCARF2: '#7a1f10', PANTS: '#241a16' },
  drummer: { JACKET: '#8a2be2', JACKET2: '#ffe08a', SCARF: '#ffe08a', SCARF2: '#8a2be2', PANTS: '#33154f' },
  balloon: { JACKET: '#d2609a', JACKET2: '#ffe3f1', SCARF: '#ffe3f1', SCARF2: '#d2609a', PANTS: '#5a2744' },
  giant: { HAT: '#d8540e', JACKET: '#3a1a5e', JACKET2: '#f2b632', SCARF: '#c9241f', SCARF2: '#f2b632', PANTS: '#1d1430', MITT: '#c9241f', BOOTCUFF: '#f2b632' },
};
const BASE = { HAT: '#f27a16', JACKET: '#5b2a80', JACKET2: '#ff8a1f', PANTS: '#2a2140', SCARF: '#ff8a1f', SCARF2: '#5a2f96', HATTRIM: '#43246f', MITT: '#ff9a35', BOOT: '#33264a', BOOTCUFF: '#7a4cc0', LEATHER: '#2a2030', ACCENT: '#ff8a1f', GREEN: '#6f7f2f' };
/** 炮口到转轴的距离 */
const MUZ = { hail: 1.06, mortar: 0.86, beam: 1.14 }, KICK = { hail: 0.07, mortar: 0.3, beam: 0.02 };
const REMAINS = 14;   // 场上最多同时留多少个“变成的雪人”

/** 会话里反复画的同一种小物件 */
class Many {
  constructor(geo, mat, cap, parent, shadow = true) { const m = this.mesh = new THREE.InstancedMesh(geo, mat, cap); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = shadow; m.receiveShadow = true; m.count = 0; m.visible = false; this.cap = cap; this.n = 0; parent.add(m); }
  put(m) { if (this.n < this.cap) this.mesh.setMatrixAt(this.n++, m); }
  end() { const m = this.mesh; m.count = this.n; m.visible = this.n > 0; if (this.n) m.instanceMatrix.needsUpdate = true; this.n = 0; }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mesh.dispose(); }
}

/** 朝向镜头的光带：寒光炮的光束、连锁电弧 */
function ribbonMesh(n) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const mk = (k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }, a = mk('iA'), b = mk('iB'), c = mk('iC'); g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 } },
    vertexShader: 'attribute vec4 iA, iB, iC; varying vec2 vU; varying vec4 vC; varying float vL; void main(){ vec3 d=iB.xyz-iA.xyz; vL=length(d); vec3 p=mix(iA.xyz,iB.xyz,position.y), s=normalize(cross(d,cameraPosition-p)+vec3(1e-5)); vU=vec2(position.x,position.y*vL); vC=iC; p+=s*position.x*iA.w; gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }',
    fragmentShader: 'varying vec2 vU; varying vec4 vC; varying float vL; uniform float uT; void main(){ float w=sin(vU.y*7.-uT*34.)*.22+sin(vU.y*17.+uT*51.)*.14, x=abs(vU.x+w*vC.a), a=exp(-x*x*34.)*1.5+exp(-vU.x*vU.x*5.)*.35*smoothstep(1.,.6,abs(vU.x)); a*=smoothstep(0.,.15,vU.y)*(.8+.2*sin(vU.y*3.-uT*22.)); if(a<.004) discard; gl_FragColor=vec4(mix(vC.rgb,vec3(min(2.4,1.2*max(vC.r,max(vC.g,vC.b)))),exp(-x*x*90.)*.7)*a,1.); }' });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 8; m.visible = false; m.userData = { a, b, c, n, k: 0 }; return m;
}
/** 头顶血条：一块面片一条，颜色与比例写在实例里 */
function barMesh(n) {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  const mk = (k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, a); return a; }, a = mk('iPos'), b = mk('iVal'); g.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { uA: { value: 1 } },
    vertexShader: 'attribute vec4 iPos, iVal; varying vec2 vU; varying vec4 vV; uniform float uA; void main(){ vU=position.xy; vV=iVal; vec4 c=projectionMatrix*viewMatrix*vec4(iPos.xyz,1.); float w=max(iPos.w*projectionMatrix[1][1]/c.w,.024); c.xy+=position.xy*vec2(w/uA,w*.15)*c.w; gl_Position=c; }',
    fragmentShader: 'varying vec2 vU; varying vec4 vV; void main(){ float x=vU.x*.5+.5, ey=abs(vU.y), ex=abs(vU.x); float edge=max(ey-.55,ex-.965)>0.?1.:0.; vec3 full=vV.z>.5?vec3(1.,.22,.12):vec3(1.,.56,.14); vec3 c=edge>.5?vec3(.03,.04,.09):x<vV.x?full*(1.+.25*(1.-ey)):x<vV.y?vec3(1.,.93,.8):vec3(.12,.12,.2); gl_FragColor=vec4(c,vV.w*(edge>.5?.75:.95)); }' });
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.renderOrder = 12; m.visible = false; m.userData = { a, b, n, k: 0 }; return m;
}

/** 炮塔的射界：从炮塔铺到地面上的一把 120 度扇子，两条边亮，往外渐渐淡掉；t 让光纹一圈圈往外走 */
function fanMesh() {
  const n = 28, pos = [], uv = [], idx = []; for (let i = 0; i <= n; i++) { const u = i / n * 2 - 1, a = u * GUN.arc; for (const v of [0, 1]) { const r = lerp(FAN[0], FAN[1], v); pos.push(-Math.sin(a) * r, 0, -Math.cos(a) * r); uv.push(u, v); } if (i < n) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, uniforms: { uC: { value: new THREE.Color() }, uK: { value: 0 }, uT: { value: 0 }, uA: { value: 0 }, uS: { value: 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: `varying vec2 vU; uniform vec3 uC; uniform float uK, uT, uA, uS; void main(){ float r=mix(${FAN[0].toFixed(2)},${FAN[1].toFixed(2)},vU.y), side=(1.-abs(vU.x))*r*${GUN.arc.toFixed(4)}, fade=smoothstep(0.,.12,vU.y)*pow(1.-vU.y,1.3); float e=exp(-side*side*26.)*1.6+exp(-side*1.6)*.35, w=smoothstep(.86,1.,sin(r*1.5-uT*3.2))*.16; float aim=abs(vU.x*${GUN.arc.toFixed(4)}-uA)*r; float l=exp(-aim*aim*9.)*uS*.8; float a=(e+w+.07+l)*fade*uK; if(a<.003) discard; gl_FragColor=vec4(uC*a,1.); }` });
  const m = new THREE.Mesh(g, mat); m.renderOrder = 2; m.visible = false; return m;
}
const FAN = [0.6, 19], FANC = { hail: [0.45, 0.95, 1.6], mortar: [0.5, 1.5, 0.7], beam: [0.85, 0.7, 1.9] };

/** 本地对局：把上一步与这一步之间的位置插出来（联机由镜像自己写 rx、ry、rz、ryaw 和 rturn） */
export function poseMobs(match, a, dt) {
  const s = match.siege; if (!s) return; s.rturn = s.turn - s.dturn * (1 - a);
  for (const q of s.mobs.list) { q.rx = q.px + (q.x - q.px) * a; q.ry = q.py + (q.y - q.py) * a; q.rz = q.pz + (q.z - q.pz) * a; q.ryaw = q.ryaw === undefined ? q.yaw : dampAngle(q.ryaw, q.yaw, 14, dt); }
}

export class SiegeView {
  constructor(stage, world, town, characters) {
    this.stage = stage; this.world = world; this.town = town; this.ch = characters; this.g = null; this.match = null; this.time = 0;
    /** 界面写进来的摆放预览：{ id, x, z, yaw, ok }，不在摆放时为 null */
    this.place = null; this.mobRecs = new Map();
    /** 四座极光射线这一刻打到的点和连锁经过的点：[x, y, z, …]，n 是点数。特效照着它撒碎冰 */
    this.tips = [0, 1, 2, 3].map(() => Object.assign([], { n: 0 }));
  }

  // ---------- 建立与拆除 ----------
  setMatch(match) {
    this._drop(); if (!match?.siege) return; const s = match.siege, g = this.g = new THREE.Group(); g.name = 'siege'; this.stage.scene.add(g); this.match = match; this.lean = this.stage.quality === 'low'; setLean(this.lean); this.mat = this.town.mat; this.time = 0;
    this.pals = Object.fromEntries(MOBS.map((T) => [T.id, makePalette({ ...BASE, ...(PALS[T.id] || {}) })]));
    const many = (geo, n, sh) => new Many(geo, this.mat, n, g, sh);
    this.many = { frost: many(G.trapGeo('frost'), 32, false), syrup: many(G.trapGeo('syrup'), 32, false), ember: many(G.trapGeo('ember'), 32, false), lights: many(G.trapGeo('lights'), 32), snowman: many(G.trapGeo('snowman'), 32), spring: many(G.trapGeo('spring'), 32), wall: many(G.trapGeo('wall'), 32),
      lid: many(G.lidGeo(), 24), drum: many(G.drumGeo(), 24), broom: many(G.broomGeo(), 24), bomb: many(G.bombGeo(), 24), balloon: many(G.balloonGeo(), 24), crown: many(G.crownGeo(), 4), ship: many(G.shipGeo(), 4), prop: many(G.propGeo(), 4), boulder: many(G.boulderGeo(), 24) };
    // body：跟着塔身一起转的全部东西；里面的位置都按塔身自己的坐标放
    this.body = new THREE.Group(); g.add(this.body); this.turn = match.siege.turn; this._cs = 1; this._sn = 0; this.tower = null; this.track = null; this.towerKey = ''; this.guns = [0, 1, 2, 3].map(() => ({ key: null, base: null, yaw: null, barrel: null, geo: [], y: 0, l: 0, p: 0, fan: null, fk: 0 })); this.facs = [null, null, null, null]; this.facKey = ['', '', '', ''];
    const one = (geo) => { const m = new THREE.Mesh(geo, this.mat); m.castShadow = m.receiveShadow = true; return m; }; this.compass = one(G.compassGeo()); this.helm = one(G.helmGeo()); this.wheel = one(G.wheelGeo()); this.wheel.position.set(0, 0.95, -0.55); this.helm.add(this.wheel); this.compass.position.y = this.helm.position.y = TOWER.y; this.body.add(this.compass, this.helm); this.helmYaw = 0; this.roll = 0; this.one = one;
    for (const v of this.guns) { v.fan = fanMesh(); this.body.add(v.fan); }
    this.glow = glowMesh(96); this.rib = ribbonMesh(64); this.bars = barMesh(26); g.add(this.glow, this.rib, this.bars);
    this.warns = []; this.zaps = []; this.pop = new Map(); this.men = []; this.ch.extra = (dt, view, m, cam) => this._mobs(dt, view, m, cam); void s;
  }
  _drop() {
    this.place = null; this.match = null; this.ch.extra = null; for (const r of this.mobRecs.values()) if (r.c) this.ch.dropMob(r.c); this.mobRecs.clear(); if (!this.g) return;
    for (const k in this.many) this.many[k].dispose(); const used = new Set(); this.g.traverse((o) => { if (o.geometry) used.add(o.geometry); if (o.material && o.material !== this.mat) used.add(o.material); }); for (const o of used) o.dispose(); this.g.removeFromParent(); this.g = null;
  }

  // ---------- 事件 ----------
  onEvent(e, match) {
    if (!this.g) return; const R = (id) => this.mobRecs.get(id), s = match.siege;
    switch (e.type) {
      case 'warn': this.warns.push({ x: e.x, y: e.y, z: e.z, r: e.r, t: 0, wait: Math.max(0.1, e.wait), fx: e.fx, fy: e.fy, fz: e.fz }); if (this.warns.length > 24) this.warns.shift(); break;
      case 'zap': for (let i = 1; i < e.pts.length; i++) this.zaps.push({ a: e.pts[i - 1], b: e.pts[i], t: 0 }); break;
      case 'mobHit': { const r = R(e.id); if (!r) break; r.shown = 3.2; if (r.c && e.src !== 'burn') { const q = r.q, b = match.players[e.by], dx = b ? q.x - b.x : 0, dz = b ? q.z - b.z : 0, d = Math.hypot(dx, dz) || 1; r.c.kid.onHit(dx / d, dz / d, q.T.boss ? 6 : e.dmg); } break; }
      case 'stagger': { const r = R(e.id); if (r?.c) { r.c.kid.sq.v -= 2; r.c.kid.hurtT = 0; } break; }
      case 'mobDown': { const r = R(e.id); if (!r) break; this._fell(r, match); break; }
      case 'climbed': { const r = R(e.id); if (r?.c) r.c.kid.sq.v += 2.4; break; }
      case 'fuse': { const r = R(e.id); if (r) r.fuse = 0; break; }
      case 'laid': this.pop.set(e.id, 0); break;
      case 'mobSpawn': break;
      default: void s;
    }
  }
  /** 击退：普通的原地变成一个南瓜雪人，大的炸成雪团 */
  _fell(r, match) {
    const q = r.q, c = r.c; this.mobRecs.delete(q.id); if (!c) return; const fx = this.ch.fx, k = c.kid, y = this.world.floorAt(q.x, q.z, 0.3, q.y + 0.5), n = this.men; while (n.length && n[0].until < match.time) n.shift();
    if (q.T.boss) { for (let i = 0; i < 4; i++) fx.burst(q.x, q.y + 0.8 + i * 0.9, q.z, 26, 4.2, 4.6, 1.3); } else if (q.T.size <= 1.16 && !q.T.air && n.length < REMAINS) { const until = match.time + 2.6; fx.addSnowman(1000 + (this.slot = ((this.slot || 0) + 1) % REMAINS), 'pumpkin', c.palette, q.x, y, q.z, k.yaw, until); n.push({ until }); } else fx.burst(q.x, q.y + 0.9, q.z, 14, 2.6, 2.6, 0.7);
    this.ch.dropMob(c);
  }

  // ---------- 每帧 ----------
  update(dt, view, match) {
    if (!this.g || match !== this.match) return; const s = match.siege, T = s.tower, t = (this.time += dt), H = this.many; this._gi = 0; this.rib.userData.k = 0;
    // 塔身：整座一起转；脚下的轨道不动
    const turn = s.rturn ?? s.turn, was = this.turn; this.turn = turn; this.body.rotation.y = turn; this._sn = Math.sin(turn); this._cs = Math.cos(turn); this.rate = dt > 0 ? damp(this.rate || 0, wrapAngle(turn - was) / dt, 10, dt) : this.rate || 0;
    const tl = Math.min(T.lv, TOWER.hp.length), key = `${tl}:${s.half}`; if (key !== this.towerKey) { this.towerKey = key; const g = G.towerGeo(tl, s.half), r = G.trackGeo(s.half); if (this.tower) { this.tower.geometry.dispose(); this.tower.geometry = g; this.track.geometry.dispose(); this.track.geometry = r; } else { this.tower = this.one(g); this.body.add(this.tower); this.track = this.one(r); this.track.castShadow = false; this.g.add(this.track); } }
    for (let i = 0; i < 4; i++) { this._gun(i, s, match, dt); this._fac(i, s); }
    // 指挥位：立柱站在指挥的人面前，没人时朝着塔身的正面；塔身转多快，手轮就滚多快
    const hp = s.helm >= 0 ? match.players[s.helm] : null; this.helmYaw = dampAngle(this.helmYaw, hp ? (hp.ryaw ?? hp.yaw) - turn : 0, 12, dt); this.helm.rotation.y = this.helmYaw; this.roll = wrapAngle(this.roll + this.rate * dt * 5); this.wheel.rotation.set(Math.PI / 2 - 0.35, 0, 0); this.wheel.rotateY(this.roll); this._ring(0, TOWER.y + 0.05, 0, 1.05, [0.95, 0.62, 0.2], hp ? 0.9 : 0.35);
    this._traps(dt, s, match); this._signs(dt, s, match, view);
    // 光束与电弧
    for (const g of s.guns) if (g.kind === 'beam' && g.on) this._beam(g, s, match);
    for (let i = this.zaps.length - 1; i >= 0; i--) { const z = this.zaps[i]; z.t += dt; if (z.t > 0.22) { this.zaps.splice(i, 1); continue; } this._rib(z.a.x, z.a.y, z.a.z, z.b.x, z.b.y, z.b.z, 0.3, [0.7, 1.1, 2.2], 1 - z.t / 0.22, 1); }
    for (const k in H) if (TRAPS[k]) H[k].end(); H.boulder.end();
    const gm = this.glow.geometry; gm.instanceCount = this._gi; this.glow.visible = this._gi > 0; gm.attributes.iPos.needsUpdate = gm.attributes.iCol.needsUpdate = true; this.glow.material.uniforms.uT.value = t;
    const u = this.rib.userData; this.rib.geometry.instanceCount = u.k; this.rib.visible = u.k > 0; u.a.needsUpdate = u.b.needsUpdate = u.c.needsUpdate = true; this.rib.material.uniforms.uT.value = t;
  }
  _add(x, y, z, r, c, k, kind) { const D = this.glow.userData, i = this._gi; if (i >= D.n || k <= 0.004) return; D.pos[i * 4] = x; D.pos[i * 4 + 1] = y; D.pos[i * 4 + 2] = z; D.pos[i * 4 + 3] = r; D.col[i * 4] = c[0] * k; D.col[i * 4 + 1] = c[1] * k; D.col[i * 4 + 2] = c[2] * k; D.col[i * 4 + 3] = kind; this._gi++; }
  _ring(x, y, z, r, c, k) { this._add(x, y, z, r, c, k, 1); }
  _rib(ax, ay, az, bx, by, bz, w, c, k, wob) { const u = this.rib.userData; if (u.k >= u.n) return; u.a.setXYZW(u.k, ax, ay, az, w); u.b.setXYZW(u.k, bx, by, bz, 1); u.c.setXYZW(u.k, c[0] * k, c[1] * k, c[2] * k, wob); u.k++; }

  /** 塔身坐标 → 画面里的世界坐标 */
  _out(x, z) { const o = this._o || (this._o = { x: 0, z: 0 }); o.x = x * this._cs + z * this._sn; o.z = z * this._cs - x * this._sn; return o; }
  /** 炮口的世界坐标（特效用） */
  muzzle(i, out = {}) { const s = this.match?.siege, g = s?.guns[i]; if (!g || !g.kind) return null; const v = this.guns[i], p = this._pivot(i, s), l = MUZ[g.kind], c = Math.cos(v.p); out.x = p.x - Math.sin(v.y) * c * l; out.y = p.y + Math.sin(v.p) * l; out.z = p.z - Math.cos(v.y) * c * l; return out; }

  _pivot(i, s) { const D = SIDES[i], h = s.half + GUN.out, q = this._out(D.x * h, D.z * h), o = this._pv || (this._pv = {}); o.x = q.x; o.y = TOWER.y + GUN.up; o.z = q.z; return o; }

  _gun(i, s, match, dt) {
    const g = s.guns[i], v = this.guns[i], open = i < towerAt(TOWER.guns, s.tower.lv), key = g.kind ? `${g.kind}${g.lv}` : open ? 'spot' : '', D = SIDES[i];
    if (v.key !== key) {
      for (const m of v.geo) { m.removeFromParent(); m.geometry.dispose(); } v.geo = []; if (v.yaw) v.yaw.removeFromParent(); v.yaw = v.barrel = v.base = null; const first = v.key !== null; v.key = key; v.popT = first ? 0 : 9;
      if (key) { v.base = this.one(g.kind ? G.gunBaseGeo(g.lv) : G.gunSpotGeo()); v.base.rotation.y = D.yaw; v.geo.push(v.base); this.body.add(v.base); }
      if (g.kind) { v.yaw = new THREE.Group(); const m = this.one(G.gunMountGeo(g.kind, g.lv)); v.barrel = this.one(G.gunBarrelGeo(g.kind, g.lv)); v.barrel.rotation.order = 'YXZ'; v.yaw.add(m, v.barrel); v.geo.push(m, v.barrel); this.body.add(v.yaw); v.l = g.yaw - s.turn; v.p = g.pitch; }
    }
    this._fan(i, s, match, dt); if (!key) return; const h = s.half + GUN.out, lx = D.x * h, lz = D.z * h; v.popT = (v.popT ?? 9) + dt; const k = v.popT < 0.7 ? 1 + Math.exp(-v.popT * 7) * Math.cos(v.popT * 24) * -0.4 : 1; v.base.position.set(lx, TOWER.y, lz); v.base.scale.setScalar(k);
    if (!g.kind) { const p = this._out(lx, lz); if (s.phase === 'build') this._ring(p.x, TOWER.y + 0.08, p.z, 0.5 + 0.04 * Math.sin(this.time * 3), [0.4, 0.9, 1.5], 0.55); return; }
    const mine = g.by >= 0, r = mine ? 30 : 16; v.l = dampAngle(v.l, g.yaw - s.turn, r, dt); v.y = v.l + this.turn; v.p = damp(v.p, g.pitch, r, dt); v.yaw.position.set(lx, TOWER.y + GUN.up, lz); v.yaw.rotation.y = v.l; v.yaw.scale.setScalar(k);
    const u = clamp((match.time - g.shotAt) / (g.kind === 'mortar' ? 0.55 : 0.11), 0, 1), kick = KICK[g.kind] * (1 - smooth(0, 1, u)), hot = g.over > match.time; v.barrel.rotation.x = v.p + (hot ? -0.28 + 0.03 * Math.sin(this.time * 31) : 0); v.barrel.position.set(0, -Math.sin(v.p) * kick, Math.cos(v.p) * kick);
    const m = this.muzzle(i, this._mz || (this._mz = {})); if (hot || g.heat > 0.55) this._add(m.x, m.y, m.z, 0.42, [2.4, 0.5, 0.1], hot ? 0.9 : (g.heat - 0.55) * 1.4, 0); else if (g.kind === 'beam') this._add(m.x, m.y, m.z, 0.34, [0.4, 0.95, 1.9], 0.5 + 0.12 * Math.sin(this.time * 4), 0);
  }
  /** 射界：操作炮塔的人看到自己那一座的，指挥的人看到四座的；备战时淡淡地都亮着，方便商量 */
  _fan(i, s, match, dt) {
    const g = s.guns[i], v = this.guns[i], f = v.fan, D = SIDES[i], me = match.players[0], own = g.by === 0, cmd = me.alive && me.sg.helm, h = s.half + GUN.out; const want = !g.kind || match.state === 'over' ? 0 : own ? 1 : cmd ? 0.75 : s.phase === 'build' && match.state === 'playing' && s.on(me) ? 0.3 : 0;
    v.fk = damp(v.fk, want, 7, dt || 1); f.visible = v.fk > 0.02 && !!g.kind; if (!f.visible) return; const U = f.material.uniforms, c = FANC[g.kind]; f.position.set(D.x * h, 0.05, D.z * h); f.rotation.y = D.yaw; U.uC.value.setRGB(c[0], c[1], c[2]); U.uK.value = v.fk; U.uT.value = this.time; U.uA.value = wrapAngle(v.l - D.yaw); U.uS.value = own || cmd ? 1 : 0.4;
  }
  _fac(i, s) {
    const f = s.facs[i], key = f ? f.kind + f.lv : ''; if (this.facKey[i] !== key) { this.facKey[i] = key; const o = this.facs[i]; if (o) { o.removeFromParent(); o.geometry.dispose(); this.facs[i] = null; } if (f) { const m = this.facs[i] = this.one(G.facGeo(f.kind, f.lv)); this.body.add(m); } }
    const m = this.facs[i]; if (!m) return; const l = s._corner(i), p = this._out(l.x, l.z); m.position.set(l.x, TOWER.y, l.z); m.rotation.y = Math.atan2(l.x, l.z); if (f.kind === 'stove') this._add(p.x * 0.93, TOWER.y + 0.45, p.z * 0.93, 0.85, [1.9, 0.75, 0.18], 0.55 + 0.1 * Math.sin(this.time * 9 + i), 0); else if (f.kind === 'flag') this._ring(p.x, TOWER.y + 0.06, p.z, 0.62, [1.6, 1.0, 0.3], 0.4);
  }

  _traps(dt, s, match) {
    for (const p of s.traps) {
      const D = TRAPS[p.kind]; let k = 1; if (this.pop.has(p.id)) { const u = this.pop.get(p.id) + dt; if (u > 0.7) this.pop.delete(p.id); else { this.pop.set(p.id, u); k = 1 - Math.exp(-u * 8) * Math.cos(u * 22); } }
      const left = p.hpMax ? p.hp / p.hpMax : p.max ? p.left / p.max : 1; at(M, p.x, p.y + (p.kind === 'wall' ? -0.5 * (1 - left) : 0.01), p.z, p.yaw || 0, 0, k); this.many[p.kind].put(M);
      if (p.kind === 'lights') this._add(p.x, p.y + 0.9, p.z, 2.4, [0.5, 0.95, 1.7], 0.22 + (match.time - (p.at ?? -9) < 0.2 ? 0.5 : 0), 0); else if (p.kind === 'ember') this._add(p.x, p.y + 0.3, p.z, D.r * 1.15, [1.7, 0.55, 0.1], 0.3 + 0.06 * Math.sin(this.time * 7 + p.id), 0);
    }
    const g = this.place; if (!g || !TRAPS[g.id]) return; const D = TRAPS[g.id], y = this.world.heightAt(g.x, g.z), c = g.ok ? [0.35, 1.6, 0.6] : [2.0, 0.25, 0.15], r = D.blast || D.r || D.hx; at(M, g.x, y + 0.03, g.z, g.yaw || 0, 0, 0.96 + 0.03 * Math.sin(this.time * 6)); this.many[g.id].put(M); this._ring(g.x, y + 0.05, g.z, r + 0.15, c, 1.3); this._add(g.x, y, g.z, 0.35, c, 0.7, 2);
  }

  /** 预警：礼物弹落点、巨人的砸击范围、标记的目标、下一波的来路 */
  _signs(dt, s, match, view) {
    for (let i = this.warns.length - 1; i >= 0; i--) {
      const w = this.warns[i]; w.t += dt; const u = w.t / w.wait; if (u >= 1) { this.warns.splice(i, 1); continue; } const p = 0.75 + 0.25 * Math.sin(w.t * 18); this._ring(w.x, w.y + 0.07, w.z, w.r, [2.2, 0.32, 0.12], p); this._ring(w.x, w.y + 0.08, w.z, w.r * (1 - u) + 0.1, [2.2, 0.8, 0.2], 0.7);
      if (w.fx === undefined) continue; const f = u * u * 0.35 + u * 0.65; at(M, lerp(w.fx, w.x, f), lerp(w.fy, w.y, f) + 5 * f * (1 - f), lerp(w.fz, w.z, f), w.t * 5, w.t * 7, 0.42); this.many.boulder.put(M);
    }
    for (const q of s.mobs.list) {
      if (q.wind) { const o = s.inner(q.x, q.z, 0), x = o.x, z = o.z, y = s.wall(q.x, q.z) < 3.5 ? TOWER.y : this.world.heightAt(x, z), u = clamp(1 - (q.wind - match.time) / MOB.slam.wind, 0, 1); this._ring(x, y + 0.08, z, MOB.slam.r, [2.4, 0.3, 0.1], 0.6 + 0.5 * u); this._ring(x, y + 0.09, z, Math.max(0.1, MOB.slam.r * u), [2.4, 0.9, 0.2], 0.9); }
      if (q.id === s.focus) { const y = q.T.air ? q.ry - 0.1 : q.ry + 0.06; this._ring(q.rx, y, q.rz, q.r + 0.55 + 0.06 * Math.sin(this.time * 7), [2.4, 0.5, 0.12], 1.2); this._add(q.rx, q.ry + q.hh * 0.9, q.rz, 0.24, [2.4, 0.5, 0.12], 0.8, 2); }
      if (q.buff > match.time) this._ring(q.rx, q.ry + 0.05, q.rz, q.r + 0.12, [1.5, 0.45, 1.9], 0.5);
    }
    // 备战时，来路上亮起红光，方便提前布置
    if (s.phase === 'build' && s.next) for (const d of s.next.dirs || []) { const D = SIDES[d]; if (!D) continue; for (let i = 0; i < 3; i++) { const r = s.half + 7 + i * 3.4, x = D.x * r, z = D.z * r, k = 0.5 + 0.5 * Math.sin(this.time * 3.2 + i * 1.1); this._ring(x, this.world.heightAt(x, z) + 0.07, z, 0.75 - i * 0.12, [2.0, 0.34, 0.14], 0.18 + 0.5 * k); } }
    void view;
  }

  _beam(g, s) {
    const T = this.tips[g.id]; T.n = 0; const put = (x, y, z) => { T[T.n * 3] = x; T[T.n * 3 + 1] = y; T[T.n * 3 + 2] = z; T.n++; }, beat = 0.85 + 0.15 * Math.sin(this.time * 23 + g.id);
    const a = this.muzzle(g.id, {}), p = this._pivot(g.id, s), v = this.guns[g.id], c = Math.cos(v.p), L = Math.max(1.2, g.len), x = p.x - Math.sin(v.y) * c * L, y = p.y + Math.sin(v.p) * L, z = p.z - Math.cos(v.y) * c * L, w = 0.26 + g.lv * 0.05; let bx = x, by = y, bz = z;
    // 三层：外面两道绿、紫的极光慢慢摆，中间一道冷白的芯
    this._rib(a.x, a.y, a.z, bx, by, bz, w * 2.1, [0.12, 0.62, 0.36], 0.8, 1.1); if (!this.lean) this._rib(a.x, a.y, a.z, bx, by, bz, w * 1.7, [0.5, 0.2, 0.95], 0.6, -1.3); this._rib(a.x, a.y, a.z, bx, by, bz, w, [0.45, 1.25, 2.6], beat, 0.35);
    this._add(a.x, a.y, a.z, 0.62, [0.5, 1.2, 2.4], beat, 0); this._add(bx, by, bz, 0.95 * beat, [0.45, 1.1, 2.2], 1, 0); this._add(bx, by, bz, 0.4, [1.8, 2.2, 2.6], 0.9, 2); put(bx, by, bz);
    for (const id of g.links || []) { const q = s.mobs.get(id); if (!q) continue; const nx = q.rx, ny = q.ry + q.hh * 0.55, nz = q.rz; this._rib(bx, by, bz, nx, ny, nz, 0.26, [0.8, 0.9, 2.6], 0.9, 1); this._add(nx, ny, nz, 0.6, [0.6, 0.9, 2.2], 0.8 * beat, 0); put(nx, ny, nz); bx = nx; by = ny; bz = nz; }
  }

  // ---------- 捣蛋鬼 ----------
  /** 由 Characters.update 调用（它的实例池这时是打开的） */
  _mobs(dt, view, match, cam) {
    const s = match.siege, seen = this._live || (this._live = new Set()); seen.clear(); const fr = this.ch.fr, H = this.many, U = this.bars.userData; U.k = 0; this.bars.material.uniforms.uA.value = view.camera.aspect;
    for (const q of s.mobs.list) {
      if (q.rx === undefined) { q.rx = q.x; q.ry = q.y; q.rz = q.z; q.ryaw = q.yaw; } let r = this.mobRecs.get(q.id); if (r && r.q !== q) { if (r.c) this.ch.dropMob(r.c); r = null; }
      if (!r) { r = { q, c: q.T.id === 'ship' ? null : this.ch.mob(this.pals[q.T.id], q.T.size), act: -1, actAt: -9, shown: 0, skip: 0, acc: 0, bar: 1, b: { vr: 0, vf: 0, vy: 0, grounded: true, pitch: 0, slot: 0, charging: false, charge: 0, collecting: false, up: -1, reload: -1, snow: 0.7, ice: false, ammo: 1, cool: 0, snowed: 0, hp: 1, speedy: false, act: null, gloat: false }, a: { name: 'idle', t: 0, len: 99 } }; this.mobRecs.set(q.id, r); if (r.c) { r.c.kid.yaw = q.ryaw; r.c.kid.popT = 0; } }
      seen.add(q.id); r.shown = Math.max(0, r.shown - dt); SPH.center.set(q.rx, q.ry + q.hh * 0.5, q.rz); SPH.radius = q.hh * 0.75 + (q.T.air ? 2 : 0.4); const vis = fr.intersectsSphere(SPH), d = Math.hypot(q.rx - cam.x, q.ry + 1 - cam.y, q.rz - cam.z);
      if (r.c) this._mob(r, q, match, dt, vis, d); else this._ship(r, q, match, dt);
      if (vis && (r.shown > 0 || q.T.boss) && q.hp < q.hpMax - 0.01 && U.k < U.n) { const k = clamp(q.hp / q.hpMax, 0, 1); r.bar = r.bar < k ? k : damp(r.bar, k, 5, dt); const y = q.ry + q.hh + (q.T.id === 'balloon' ? 0.2 : q.T.boss ? 0.7 : 0.42); U.a.setXYZW(U.k, q.rx, y, q.rz, q.T.boss ? 1.25 : 0.46); U.b.setXYZW(U.k, k, r.bar, q.T.boss ? 1 : 0, q.T.boss ? 1 : clamp(r.shown * 2, 0, 1)); U.k++; }
    }
    for (const [id, r] of this.mobRecs) if (!seen.has(id)) { if (r.c) this.ch.dropMob(r.c); this.mobRecs.delete(id); }
    for (const k in H) if (!TRAPS[k] && k !== 'boulder') H[k].end(); this.bars.geometry.instanceCount = U.k; this.bars.visible = U.k > 0; U.a.needsUpdate = U.b.needsUpdate = true;
  }

  _mob(r, q, match, dt, vis, d) {
    const c = r.c, k = c.kid, b = r.b, id = q.T.id, t = match.time, z = q.T.size, H = this.many, ice = q.frozen > t, stun = q.stun > t, fx = this.ch.fx; k.pos.set(q.rx, q.ry, q.rz); k.yaw = q.ryaw; k.root.visible = true; c.d = d;
    const s = Math.sin(k.yaw), o = Math.cos(k.yaw), born = q.act !== r.act || q.actAt !== r.actAt; r.act = q.act; r.actAt = q.actAt; r.a.t += dt; b.vr = (q.vx * o - q.vz * s) / z; b.vf = (-q.vx * s - q.vz * o) / z; b.vy = q.vy || 0; b.grounded = q.T.air ? true : q.grounded; b.pitch = clamp(q.pitch || 0, -0.8, 0.8); b.hp = q.hp / q.hpMax; b.snowed = ice ? 1 : clamp(q.chill / 100, 0, 1) * 0.85; b.slot = id === 'imp' ? 4 : 0; b.charging = false; b.charge = 0; b.act = null;
    const act = (name, sit = false) => { r.a.name = name; r.a.sit = sit; b.act = r.a; };
    // 各自的动作
    if (stun) { act('sad'); b.vr = b.vf = 0; }
    else if (id === 'imp') { if (born && q.act === ACT.hit) k.onSwing(); }
    else if (id === 'giant') { if (q.act === ACT.wind) { b.charging = true; b.charge = clamp(1 - (q.wind - t) / MOB.slam.wind, 0, 1); } else if (born && (q.act === ACT.hit || q.act === ACT.toss)) { k.onThrow(1); k.sq.v -= q.act === ACT.hit ? 2.6 : 0; } }
    else if (id === 'thrower') { if (q.act === ACT.wind) { r.wind = (r.wind || 0) + dt; b.charging = true; b.charge = clamp(r.wind / 0.45, 0, 1); } else { r.wind = 0; if (born && q.act === ACT.toss) k.onThrow(1); } }
    else if (id === 'climber' && q.state === 'climb') { act('climb'); b.vr = b.vf = 0; }
    else if (id === 'shield') act('shield');
    else if (id === 'flyer') { act('idle', true); if (born && q.act === ACT.toss) { k.sq.v += 2; k.tx.v += 3; } }
    else if (id === 'bomber') act('carry');
    else if (id === 'drummer') act('clap');
    else if (id === 'balloon') act('hang');
    if (!stun && id !== 'imp' && id !== 'giant' && id !== 'flyer' && id !== 'balloon' && born && q.act === ACT.hit) { k.onThrow(0.7); k.tx.v -= 2.4; }
    // 远处和画面外少算几帧；冻住就停在原来的姿势
    r.acc += dt; const every = !vis ? 6 : d > 42 ? 3 : d > 22 ? 2 : 1; if (ice) r.acc = 0; else if (++r.skip >= every || dt === 0) { k.step(b, Math.min(r.acc, 0.1)); r.acc = 0; r.skip = 0; } k.snowed = Math.max(k.snowed, b.snowed); k.place(); c.fade = 1;
    c.mesh.visible = vis; c.mesh.castShadow = d < 34; if (!vis) return; this.ch._dress(c, id === 'giant' && !this.lean ? 0 : 1); this.ch._apply(c, 1, 0); const R = k.root.matrix, hold = (inst, x, y, zz, ry = 0, rx = 0, sc = 1, rz = 0) => inst.put(M2.multiplyMatrices(R, at(M, x, y, zz, ry, rx, sc, rz)));
    if (id === 'imp' || id === 'thrower') this.ch._props(c, 1, 1, 0);
    const bob = 0.02 * Math.sin(this.time * 9 + q.id); if (id === 'shield') { const u = clamp((t - q.actAt) / 0.3, 0, 1), push = q.act === ACT.hit ? Math.sin(u * Math.PI) * 0.3 : 0; hold(H.lid, 0, 0.8 + bob, -0.46 - push, 0, 0.06); }
    else if (id === 'drummer') hold(H.drum, 0, 0.74 + bob, -0.46, 0, 0.35);
    else if (id === 'flyer') hold(H.broom, 0, 0.4, -0.12, 0, -0.08 + 0.05 * Math.sin(this.time * 2 + q.id));
    else if (id === 'balloon') hold(H.balloon, 0, 1.6, -0.03, 0, 0.05 * Math.sin(this.time * 1.3 + q.id), 1, 0.05 * Math.sin(this.time * 1.7));
    else if (id === 'bomber') { const f = q.act === ACT.wind ? 1 : 0, u = f ? (r.fz = (r.fz || 0) + dt) : (r.fz = 0); hold(H.bomb, 0, 1.98 + bob, -0.02, 0, 0, 1 + (f ? 0.18 * (0.5 + 0.5 * Math.sin(u * 40)) + u * 0.3 : 0)); const e = 2.62; fx.sparks.put(q.rx, q.ry + e * z, q.rz, 0.22 + (f ? 0.2 : 0), 2.6, 1.1, 0.3, 0.9, 0, this.time * 9); }
    else if (id === 'giant') {
      k.root.updateMatrixWorld(true); const hb = k.bones[B.head]; at(M, 0, 0.4, 0.0, 0, -0.05, 1.25); H.crown.put(M2.multiplyMatrices(hb.matrixWorld, M)); if (b.charging || (q.act === ACT.toss && t - q.actAt < 0.08) || (q.next < 1.1 && q.next > 0 && !q.wind)) { P.set(0, 0.02, 0); M3.copy(k.bones[B.handR].matrixWorld); P.applyMatrix4(M3); at(M, P.x, P.y + 0.75, P.z, this.time, 0, 0.82 * (b.charging ? smooth(0, 0.35, b.charge) : 1)); this.many.boulder.put(M); }
    }
    this.ch._shadow(c, q.T.air ? this.world.floorAt(q.rx, q.rz, 0.3, q.ry + 0.3) : q.grounded ? q.ry : this.world.floorAt(q.rx, q.rz, 0.25, q.ry + 0.3), 1);
    // 身上的状态
    if (ice) fx.shells.add(q.rx, q.ry + 0.88 * z, q.rz, 0.82 * z, 1, 0, 1); if (dt > 0 && q.burn > t && Math.random() < dt * 26) { const a = Math.random() * TAU; fx.sparks.emit({ x: q.rx + Math.cos(a) * 0.35 * z, y: q.ry + (0.2 + Math.random() * 1.1) * z, z: q.rz + Math.sin(a) * 0.35 * z, vx: 0, vy: 1.3 + Math.random(), vz: 0, life: 0.5, size: 0.14 * z, r: 2.5, gg: 0.8, b: 0.15, kind: 0, spin: 4 }); }
    if (dt > 0 && q.sticky > t && Math.random() < dt * 10) fx.sparks.emit({ x: q.rx + (Math.random() - 0.5) * 0.6, y: q.ry + 0.5, z: q.rz + (Math.random() - 0.5) * 0.6, vx: 0, vy: -0.6, vz: 0, life: 0.5, size: 0.1, r: 1.1, gg: 0.55, b: 0.15, kind: 2, alpha: 0.8 });
    if (stun) for (let i = 0; i < 3; i++) { const a = this.time * 5 + i * 2.094; fx.sparks.put(q.rx + Math.cos(a) * 0.34 * z, q.ry + (q.T.air ? 1.9 : 1.95) * z, q.rz + Math.sin(a) * 0.34 * z, 0.16, 2.2, 1.7, 0.5, 1, 0, a); }
  }

  _ship(r, q, match, dt) {
    const sp = Math.hypot(q.vx, q.vz), roll = 0.05 * Math.sin(this.time * 1.1) + clamp(sp * 0.02, 0, 0.1), ice = q.frozen > match.time; if (!ice) r.spin = (r.spin || 0) + dt * 14; at(M, q.rx, q.ry, q.rz, q.ryaw, 0.03 * Math.sin(this.time * 0.9), 1, roll); this.many.ship.put(M); this.many.prop.put(M2.multiplyMatrices(M, at(M3, 0, 2.05, 2.62, 0, 0, 1.15, r.spin)));
    const fx = this.ch.fx; if (ice) fx.shells.add(q.rx, q.ry + 1.7, q.rz, 2.2, 1, 0, 1); if (q.hp < q.hpMax * 0.5 && dt > 0 && Math.random() < dt * 14) fx.sparks.emit({ x: q.rx + (Math.random() - 0.5), y: q.ry + 2.2, z: q.rz + (Math.random() - 0.5), vx: 0, vy: 1.4, vz: 0, life: 0.8, size: 0.2, r: 2.4, gg: 0.7, b: 0.15, kind: 0, spin: 3 });
    fx.blobs.add(q.rx, this.world.floorAt(q.rx, q.rz, 0.3, 6), q.rz, 1.6, 2.4, q.ryaw, 0.35, 0.1, r.up || (r.up = new THREE.Vector3(0, 1, 0)));
  }
}
