// 程序化骨骼动画：手工前向运动学 + 双骨 IK + 弹簧二次运动。
// 所有姿势都在“根空间”里计算：原点在脚底，正面朝 -Z（即准星朝向），+X 为右。
import * as THREE from 'three';
import { clamp, lerp, damp, smooth, wrapAngle, TAU } from '../../core/util.js';
import { BONES, B, ARM, SHOULDER, LEG, HAT_BONES, HAT_CHAIN } from './rig.js';
import { EYE, MOUTH } from './textures.js';
import { armOf, PLAYER, SNOW, XMAS } from '../../config.js';
import { COAT } from '../../data/siege.js';

const V3 = THREE.Vector3, Q4 = THREE.Quaternion;
const X = new V3(1, 0, 0), Y = new V3(0, 1, 0), Z = new V3(0, 0, 1), ONE = new V3(1, 1, 1), SZ = new V3();
const eul = new THREE.Euler();
const qE = (q, x, y, z, o = 'XYZ') => q.setFromEuler(eul.set(x, y, z, o));
/** 临时对象池：每次 pose() 开始时归零，不产生垃圾 */
const PV = Array.from({ length: 160 }, () => new V3()), PQ = Array.from({ length: 80 }, () => new Q4()); let iv = 0, iq = 0;
const v3 = (x = 0, y = 0, z = 0) => PV[iv++].set(x, y, z), q4 = () => PQ[iq++].identity();
const ease = (t) => t * t * (3 - 2 * t), back = (t) => 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2;

/** 阻尼弹簧 */
class Spring { constructor(k, c) { this.k = k; this.c = c; this.x = 0; this.v = 0; } step(dt, target = 0) { const n = dt > 0.017 ? 2 : 1, h = dt / n; for (let i = 0; i < n; i++) { this.v += ((target - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; } return this.x; } }

// 武器在“瞄准空间”（原点为胸口枢轴，随俯仰旋转）里的握持：g 握把位置，left 左手相对握把，muz 枪口（武器空间），stance 上身侧转
export const HOLD = [
  { stance: 0, muz: [0, 0, 0] },
  { g: [0.185, 0.075, -0.37], left: [-0.035, -0.03, 0.0], lrot: [0.1, 0.5, 0.35], stance: -0.12, muz: [0, 0.088, -0.35], scale: 1.12, drop: 0.02 },
  { g: [0.2, -0.005, -0.15], left: [0, 0.03, -0.3], lrot: [-0.35, 0.1, 1.15], stance: -0.62, muz: [0, 0.085, -0.67], scale: 1.05, drop: 0.03 },
  { g: [0.355, 0.065, -0.09], left: [0, -0.01, -0.235], lrot: [0, 0.15, 0.1], stance: -0.42, muz: [0, 0.165, -0.6], scale: 1.0, drop: 0.045 },
  { stance: -0.3, muz: [0, 0.95, -0.4], scale: 1.0, drop: 0.02 },      // 4 镰刀：姿势见 _scythe
  { g: [0.355, 0.06, -0.09], left: [0, -0.01, -0.235], lrot: [0, 0.15, 0.1], stance: -0.42, muz: [0, 0.165, -0.56], scale: 1.0, drop: 0.045 },   // 5 圣诞星炮
  { g: [0.215, 0.0, -0.17], left: [0, 0.0, -0.29], lrot: [-0.2, 0.1, 0.9], stance: -0.56, muz: [0, 0.105, -0.53], scale: 1.06, drop: 0.035 },   // 6 榴弹炮
];
/** 由柄方向 S（+Y）与刀尖方向 D（-Z）求朝向 */
const bX = new V3(), bY = new V3(), bZ = new V3(), bM = new THREE.Matrix4();
const poleQ = (q, S, D) => { bY.copy(S).normalize(); bZ.copy(D).negate().addScaledVector(bY, bY.dot(D)).normalize(); bX.crossVectors(bY, bZ); return q.setFromRotationMatrix(bM.makeBasis(bX, bY, bZ)); };
const SWING = 0.62, WIND = 0.2, CUT = 0.38;      // 挥砍总长、前摇结束、扫完
/** 常态表情：r / l 为角色右眼、左眼 */
const MOODS = { wink: { r: EYE.open, l: EYE.happy, m: MOUTH.smirk, b: 0.1 }, stars: { r: EYE.star, l: EYE.star, m: MOUTH.laugh, b: 0.16 }, tongue: { r: EYE.hurt, l: EYE.wide, m: MOUTH.tongue, b: 0.12 } };
const CAN_BLINK = new Set([EYE.open, EYE.focus, EYE.sad, EYE.wide]), NO_SHINE = new Set([EYE.closed, EYE.happy, EYE.hurt, EYE.star]);
const PIV = [0, 1.0, 0.02];
const KICK = [0, 1, 0.5, 2.6, 0, 0.85, 1.9];
const bindR = new Q4().setFromAxisAngle(Z, -ARM.ang), bindL = new Q4().setFromAxisAngle(Z, ARM.ang);
const dirR = new V3(ARM.dx, ARM.dy, 0), dirL = new V3(-ARM.dx, ARM.dy, 0), DOWN = new V3(0, -1, 0);
const HANDLEN = 0.066 * 1.12;

export class Kid {
  /** @param {{skin:number, team:number, hat:string}} o */
  constructor(o) {
    this.o = { ...o, hat: '' }; this.mood = '';
    this.root = new THREE.Group(); this.root.matrixAutoUpdate = false;
    this.bones = BONES.map(([n]) => { const b = new THREE.Bone(); b.name = n; return b; });
    const W = BONES.map(([, , p]) => p); this.rest = [];
    BONES.forEach(([, par], i) => { const p = W[i], q = par < 0 ? [0, 0, 0] : W[par]; this.rest.push(new V3(p[0] - q[0], p[1] - q[1], p[2] - q[2])); this.bones[i].position.copy(this.rest[i]); if (par >= 0) this.bones[par].add(this.bones[i]); });
    this.root.add(this.bones[0]); this.root.updateMatrixWorld(true); this.skeleton = new THREE.Skeleton(this.bones); this.setHat(o.hat);
    this.bones[B.head].scale.setScalar(1.1); this.bones[B.handL].scale.setScalar(1.12); this.bones[B.handR].scale.setScalar(1.12);
    for (const f of [B.footL, B.footR]) this.bones[f].scale.setScalar(1.04);
    // 输出：武器/手中雪球（根空间矩阵 + 缩放）
    this.gun = { slot: 0, m: new THREE.Matrix4(), scale: 0, ammo: 1, spin: 0 }; this.ball = { p: new V3(), r: 0 }; this.clump = { p: new V3(), r: 0 };
    this.face = { eye: EYE.open, mouth: MOUTH.smile, brow: 0, lit: 3 };
    this.feet = [[0, 0, 0], [0, 0, 0]]; this.pos = new V3(); this.yaw = 0; this.scale = new V3(1, 1, 1); this.size = 1;
    this.reset();
  }

  /** 换帽型：重设帽子骨骼的绑定位置与父子关系 */
  setHat(hat) {
    if (this.o.hat === hat) return; this.o.hat = hat; const ov = HAT_BONES[hat] || {}, at = (i) => ov[BONES[i][0]] || BONES[i][2];
    for (const i of [B.hatA, B.hatB, B.hatC]) { const par = i === B.hatA || !HAT_CHAIN[hat] ? B.head : i - 1, p = at(i), q = at(par); this.rest[i].set(p[0] - q[0], p[1] - q[1], p[2] - q[2]); this.bones[i].position.copy(this.rest[i]); this.bones[par].add(this.bones[i]); this.skeleton.boneInverses[i].makeTranslation(-p[0], -p[1], -p[2]); }
  }

  reset() {
    this.emo = null;
    this.hq = null; this.tw = [null, null, null, null]; this.eo = [null, null];
    this.t = Math.random() * 10; this.phase = 0; this.vr = 0; this.vf = 0; this.lvr = 0; this.lvf = 0; this.hipYaw = 0; this.back = false;
    this.w = { move: 0, air: 0, col: 0, up: 0, rel: 0, chg: 0, ice: 0, gun: 0, act: 0, pnc: 0, glo: 0 };
    this.sq = new Spring(260, 15); this.kickZ = new Spring(230, 19); this.kickP = new Spring(190, 15); this.push = new Spring(120, 13);
    this.tx = new Spring(130, 11); this.tz = new Spring(130, 11); this.hx = new Spring(90, 8); this.hz = new Spring(90, 8);
    this.swx = new Spring(60, 6); this.swz = new Spring(60, 6); this.hatx = new Spring(110, 7); this.hatz = new Spring(110, 7); this.bagj = new Spring(170, 10); this.haty = new Spring(150, 8);
    this.accF = 0; this.accR = 0; this.throwT = 9; this.formT = 9; this.throwC = 0; this.swT = 9; this.upT = 9; this.hurtT = 9; this.joyT = 9; this.blinkT = 1 + Math.random() * 3; this.colT = 0; this.spinV = 0; this.spin = 0; this.flash = 0; this.landT = 9;
    this.lastSlot = -1; this.crouch = 0; this.pitch = 0; this.swgT = 9; this.pncT = 9; this.fade = 1; this.snowed = 0; this.acc = 0; this.popT = 9; this.stepSide = 0; this.lvy = 0; this.look = 0; this.lookT = 2; this.lookDir = 1;
  }

  // ---------- 事件 ----------
  /** 做表情：约 1.4 秒的上半身动作；开火、装填等会立即打断 */
  onEmote(mood) { this.emo = { name: 'emo', mood: mood || 'wink', t: 0, len: 1.45 }; }
  /** 打断表情并让持枪姿势立刻归位；返回是否真的打断了 */
  cutEmote() { if (!this.emo) return false; this.emo = null; this.w.act = 0; this.w.gun = this.lastSlot > 0 ? 1 : 0; this.hq = null; return true; }
  onShoot(slot) { const k = KICK[slot]; this.kickZ.v += k * 1.05; this.kickP.v += k * (slot === 3 ? 1.7 : 2.4); this.push.v += slot === 3 ? 3.4 : k * 0.28; this.sq.v -= slot === 3 ? 1.3 : 0.15; this.spinV += slot === 2 ? 9 : 0; this.fireT = 0; }
  onThrow(c) { this.throwT = 0; this.throwC = c; this.formT = -0.17; }
  onHit(dx, dz, dmg) { const s = Math.sin(this.yaw), k = Math.cos(this.yaw), r = dx * k - dz * s, f = -dx * s - dz * k, a = clamp(dmg / 38, 0.25, 1.25); this.tx.v -= f * 5.2 * a; this.tz.v -= r * 5.2 * a; this.hx.v -= f * 8 * a; this.hz.v -= r * 8 * a; this.sq.v -= 0.9 * a; this.flash = Math.min(1, 0.35 + a * 0.5); this.hurtT = 0; }
  onLand(v) { this.sq.v -= clamp(v, 0, 11) * 0.26; this.landT = 0; this.bagj.v += 1.5; this.haty.v += 2; }
  onSwing() { this.swgT = 0; this.emo = null; }
  onPounce() { this.pncT = 0; this.sq.v += 1.6; this.haty.v += 3; this.emo = null; }
  onJump() { this.sq.v += 1.7; }
  onUpgrade() { this.upT = 0; this.sq.v += 1.2; this.joyT = 0; }
  onSwitch() { this.swT = 0; }

  /**
   * 对战中：由玩家状态驱动。
   * @param {any} p 玩家  @param {number} dt  @param {number} time 对局时间  @param {string} surf 脚下地表
   */
  drive(p, dt, time, surf) {
    const c = this.c || (this.c = {}); const s = Math.sin(this.yaw), k = Math.cos(this.yaw);
    c.vr = p.vx * k - p.vz * s; c.vf = -p.vx * s - p.vz * k; c.vy = p.vy; c.grounded = p.grounded; c.pitch = p.pitch; c.slot = p.slot;
    c.charging = p.charging; c.charge = p.charge; c.collecting = p.collecting; c.up = p.upgrading > 0 ? 1 - p.upgrading / SNOW.upgradeTime : -1;
    c.reload = p.reloading > 0 ? 1 - p.reloading / (armOf(p.slot).reload || 1) : -1; c.snow = p.snow / SNOW.max; c.ice = surf === 'ice';
    c.ammo = p.slot > 0 ? (armOf(p.slot).mag === Infinity ? 1 : Math.min(1, p.mag[p.slot] / armOf(p.slot).mag)) : 1; c.cool = p.cool; c.snowed = p.snowed; c.hp = p.xs ? (p.hp / p.xs.hpMax) : p.hp / (PLAYER.hp + (p.sg ? p.sg.coat * COAT.hp : 0)); c.speedy = p.speedUntil > time;
    const e = this.emo; if (e) { e.t += dt; if (p.charging || p.reloading > 0 || p.collecting || p.upgrading > 0) this.cutEmote(); else if (e.t >= e.len) this.emo = null; } c.act = this.emo;
    const xs = p.xs; c.gloat = !!xs && xs.gloatUntil > time;
    if (xs && xs.turnUntil > time) { const a = this._turn || (this._turn = { name: 'turn', t: 0, len: XMAS.turn }); a.t = Math.max(0, XMAS.turn - (xs.turnUntil - time)); this.emo = null; c.act = a; }
    const sg = p.sg; if (sg && (sg.gun >= 0 || sg.helm)) { const a = this._crew || (this._crew = { name: 'man', t: 0, len: 99, turn: 0 }), d = sg.helm ? wrapAngle(this.yaw - (a.yaw ?? this.yaw)) / Math.max(dt, 0.008) : 0; a.yaw = this.yaw; a.turn = damp(a.turn, clamp(d, -3, 3), 6, dt); a.name = sg.helm ? 'helm' : 'man'; a.pitch = p.pitch; a.t += dt; c.act = a; c.slot = 0; c.reload = -1; c.charging = false; }   // 守在炮塔或指挥位上
    this.step(c, dt);
  }

  /** 姿势求解。c 为输入状态；act 为大厅/领奖台动作 {name,t} */
  step(c, dt) {
    iv = iq = 0; const w = this.w, R = this.rest, bn = this.bones; this.t += dt; const t = this.t;
    for (const k of ['throwT', 'formT', 'swT', 'upT', 'hurtT', 'joyT', 'landT', 'popT', 'swgT', 'pncT']) this[k] += dt;
    // ---- 运动参数 ----
    this.vr = damp(this.vr, c.vr, 16, dt); this.vf = damp(this.vf, c.vf, 16, dt);
    if (dt > 0) { this.accF = damp(this.accF, clamp((c.vf - this.lvf) / dt, -60, 60), 9, dt); this.accR = damp(this.accR, clamp((c.vr - this.lvr) / dt, -60, 60), 9, dt); this.lvf = c.vf; this.lvr = c.vr; }
    const sp = Math.hypot(this.vr, this.vf), run = clamp(sp / 6.2, 0, 1.35), D = (k, v, r) => { w[k] = damp(w[k], v, r, dt); return w[k]; };
    const wm = D('move', smooth(0.25, 1.3, sp), 14), wa = D('air', c.grounded ? 0 : 1, c.grounded ? 18 : 13), wc = D('col', c.collecting ? 1 : 0, 13), wi = D('ice', c.ice && c.grounded ? 1 : 0, 6);
    const upA = c.up >= 0 || this.upT < 0.34, wu = D('up', upA ? 1 : 0, upA ? 16 : 11), wr = D('rel', c.reload >= 0 && c.slot > 0 ? 1 : 0, 11), wq = D('chg', c.charging ? 1 : 0, c.charging ? 15 : 24);
    const slot = c.slot, H = HOLD[slot], act = c.act, wA = D('act', act ? 1 : 0, 10);
    const wg = D('gun', slot > 0 && !c.collecting && !act ? 1 : 0, 13);
    if (this.lastSlot !== slot) { if (this.lastSlot >= 0) this.swT = Math.min(this.swT, 0); this.lastSlot = slot; }
    if (this.back ? this.vf > -0.12 * sp : this.vf < -0.4 * sp) this.back = !this.back;
    // 下半身朝移动方向扭转
    const mv = sp > 0.3 ? (this.back ? Math.atan2(this.vr, -this.vf) : Math.atan2(-this.vr, this.vf)) : 0;
    const stance = H.stance * wg, hipT = lerp(stance * 0.6, clamp(mv, -1.0, 1.0), wm); this.hipYaw = damp(this.hipYaw, hipT, 11, dt); const hipYaw = this.hipYaw;
    // ---- 步态 ----
    const L = 1.15 + 0.31 * sp, T = 0.62, duty = clamp(T / L, 0.18, 0.55); this.phase = (this.phase + (sp * dt) / L * (1 + wi * 0.5)) % 1; const ph = this.phase, br = Math.sin(t * 2.1), ch = c.charge || 0;
    const sq = this.sq.step(dt, c.grounded ? 0 : clamp(c.vy * 0.012, -0.03, 0.08)), kz = this.kickZ.step(dt), kp = this.kickP.step(dt), pu = this.push.step(dt), tx = this.tx.step(dt), tz = this.tz.step(dt), hx = this.hx.step(dt), hz = this.hz.step(dt);
    const colU = (this.colT = c.collecting ? (this.colT + dt / 0.62) % 1 : 0);
    let hy = -0.012 - 0.03 * wm - 0.235 * wc - 0.05 * wq * (0.4 + ch) - (H.drop || 0) * wg - 0.03 * wi + 0.006 * br * (1 - wm) - 0.05 * wu, hzOff = 0.07 * wc, hr = 0;
    hy += -0.032 * run * wm * (1 - wa) * Math.cos(TAU * 2 * (ph - duty * 0.5)); hy += -0.03 * wa; hy += Math.max(0, 0.16 - this.landT) * -0.5 * (this.landT < 0.16 ? 1 : 0);
    const slip = wi * (0.35 + Math.min(1, Math.hypot(this.accF, this.accR) / 14)), wob = slip * Math.sin(t * 7.3), wob2 = slip * Math.sin(t * 5.1 + 1);
    // ---- 上身倾斜（根空间；x<0 前倾，z<0 右倾）----
    let lx = -0.13 * wm * clamp(this.vf / 6.2, -0.7, 1.2) - clamp(this.accF * 0.0045, -0.16, 0.16), lz = -0.10 * wm * clamp(this.vr / 6.2, -1, 1) - clamp(this.accR * 0.004, -0.14, 0.14);
    lx += tx + pu * 0.5 + 0.02 * br * (1 - wm) + wob * 0.16; lz += tz + wob2 * 0.22; lx -= wc * (0.6 + 0.2 * Math.sin(colU * TAU)); lx += wq * (0.06 + 0.2 * ch); lx += wa * (c.vy > 0 ? -0.1 : 0.05); lx += wu * 0.08;
    let cy = stance + 0.13 * Math.sin(TAU * ph) * wm * (1 - wg * 0.6) * run, hl = 0, hpX = 0, hyaw = 0;
    // 投掷
    const tt = this.throwT, thr = tt < 0.42 ? 1 : 0; cy += -wq * (0.35 + 0.5 * ch) ;
    if (thr) { const a = tt < 0.09 ? ease(tt / 0.09) : 1 - ease((tt - 0.09) / 0.33), g = 0.6 + 0.6 * this.throwC; cy += 0.75 * a * g; lx -= 0.42 * a * g; hy -= 0.05 * a * g; hzOff -= 0.07 * a * g; }
    // 捣蛋鬼：驼背、挥砍时拧身、飞扑前倾、得手后抖肩偷笑
    const wp = D('pnc', this.pncT < 0.33 ? 1 : 0, this.pncT < 0.33 ? 26 : 12), wl = D('glo', c.gloat ? 1 : 0, 10), sg = slot === 4 && !act ? this.swgT : 9;
    if (this.ghoul) { lx -= (0.1 + 0.1 * wm) * (1 - wA); hpX += 0.16 * (1 - wA); hy -= 0.02; hl += 0.05 * Math.sin(t * 1.7) * (1 - wm); }
    if (sg < SWING) { const a = sg < WIND ? -0.85 * ease(sg / WIND) : sg < CUT ? lerp(-0.85, 0.95, ease((sg - WIND) / (CUT - WIND))) : 0.95 * (1 - ease((sg - CUT) / (SWING - CUT))), b = Math.exp(-(((sg - 0.3) / 0.09) ** 2)); cy += a; lx += sg < WIND ? 0.12 * ease(sg / WIND) : -0.2 * b; hy -= 0.07 * b; hzOff -= 0.1 * b; hyaw -= a * 0.1; }
    if (wp > 0.01) { lx -= 0.95 * wp; hpX += 0.75 * wp; hy += 0.04 * wp; }
    if (wl > 0.01) { const s = Math.abs(Math.sin(t * 15)); hy += 0.022 * s * wl; lx += (0.13 + 0.05 * s) * wl; hpX += 0.12 * wl; hl += 0.1 * Math.sin(t * 7.5) * wl; }
    const pitch = (this.pitch = damp(this.pitch, c.pitch, 26, dt)), aimP = pitch * (1 - 0.7 * wc) * (1 - wu * 0.6) * (1 - wA);
    // ---- 动作（大厅、领奖台）----
    const A = act ? this._act(act, dt) : null; if (A) { hy += A.hy * wA; lx += A.lx * wA; lz += A.lz * wA; cy += A.cy * wA; hl += A.hl * wA; hpX += A.hp * wA; hyaw += A.hw * wA; hr += A.hr * wA; }

    // ---- 骨盆、胸、头 ----
    const Hp = v3(this.vr * 0.004 + A?.hxo * wA || 0, 0.5 + hy, hzOff + 0.02 * wg), Qh = qE(q4(), lx * 0.32, hipYaw + 0.12 * Math.sin(TAU * ph) * wm, lz * 0.4 + 0.05 * Math.sin(TAU * ph) * wm * run + hr);
    const Qc = q4().multiply(qE(q4(), lx + aimP * 0.42, 0, lz)).multiply(qE(q4(), 0, cy, 0)), Qs = q4().slerpQuaternions(Qh, Qc, 0.5);
    this.look = damp(this.look, this.lookT > 0 && this.lookT < 1.4 && wm < 0.3 && wg < 0.3 && !act ? this.lookDir * 0.5 : 0, 5, dt); this.lookT -= dt; if (this.lookT < 0) { this.lookT = 3 + Math.random() * 5; this.lookDir = Math.random() < 0.5 ? -1 : 1; }
    const Qhd = qE(q4(), aimP * 0.8 + hx * 0.8 + lx * 0.25 - 0.25 * wc + 0.25 * wu + hpX, hyaw + this.look + cy * 0.18, hz * 0.8 + lz * 0.3 + (slot === 3 || slot === 5 ? 0.13 : slot === 2 ? -0.05 : 0) * wg + hl, 'YXZ');
    const Qn = q4().slerpQuaternions(Qc, Qhd, 0.45);
    const Ps = v3().copy(R[B.spine]).applyQuaternion(Qh).add(Hp), Pc = v3().copy(R[B.chest]).applyQuaternion(Qs).add(Ps); Pc.y += 0.004 * br;
    this._set(B.hips, Hp, Qh, null); this._rot(B.spine, Qs, Qh); this._rot(B.chest, Qc, Qs); bn[B.chest].position.copy(R[B.chest]); bn[B.chest].position.y += 0.004 * br; this._rot(B.neck, Qn, Qc); this._rot(B.head, Qhd, Qn);

    // ---- 腿 ----
    const dx = sp > 0.05 ? this.vr / sp : 0, dz = sp > 0.05 ? -this.vf / sp : -1, hs = Math.sin(hipYaw), hk = Math.cos(hipYaw), spread = 1 + 0.3 * wc + 0.45 * wi + 0.12 * wg + 0.15 * wq;
    for (let i = 0; i < 2; i++) {
      const sd = i ? 1 : -1, ox = sd * LEG.x * spread, st = (stance ? sd * -0.05 * wg : 0) + (wq * sd * 0.1) + (wc * sd * 0.07);
      // 站立位
      let fx = ox * hk + st * hs, fz = -ox * hs + st * hk, fy = 0, fp = 0;
      const f = (ph + i * 0.5) % 1; let al, up, pi;
      if (f < duty) { const s = f / duty; al = 0.22 - s * T; up = 0; pi = s < 0.25 ? 0.3 * (1 - s / 0.25) : -0.95 * smooth(0.45, 1, s) * run; } else { const s = (f - duty) / (1 - duty), e = ease(s); al = 0.22 - T + T * e + 0.05 * Math.sin(Math.PI * s); up = Math.sin(Math.PI * Math.pow(s, 0.8)) * (0.06 + 0.17 * run); pi = lerp(-0.95 * run, 0.3, smooth(0, 0.75, s)) - 0.5 * run * Math.sin(Math.PI * Math.min(1, s * 1.6)); }
      const k = wm * (1 - 0.35 * wi), nx = ox * hk * 0.85 + dx * al * k, nz = -ox * hs * 0.85 + dz * al * k; fx = lerp(fx, nx, wm); fz = lerp(fz, nz, wm); fy = up * wm; fp = pi * wm * (this.back ? -0.45 : 1);
      if (A) { fx += A.f[i][0] * wA; fy += A.f[i][1] * wA; fz += A.f[i][2] * wA; fp += A.f[i][3] * wA; }
      // 滞空
      if (wa > 0.01) { const rise = clamp(c.vy / 6, -1, 1), ay = i ? 0.16 + 0.05 * rise : 0.09 - 0.05 * rise, az = i ? -0.13 : 0.14; fx = lerp(fx, ox * hk * 1.05, wa); fy = lerp(fy, ay + 0.03, wa); fz = lerp(fz, az - ox * hs, wa); fp = lerp(fp, i ? -0.25 : -0.75, wa); }
      if (wp > 0.01) { fx = lerp(fx, ox * 0.8, wp); fy = lerp(fy, 0.3 + 0.07 * i, wp); fz = lerp(fz, 0.4 + 0.07 * i, wp); fp = lerp(fp, -1.25, wp); }
      const F = this.feet[i]; F[0] = fx; F[1] = fy; F[2] = fz; this._leg(i, fx, fy, fz, fp, hipYaw + sd * -0.12 * (1 - wm), Hp, Qh);
    }

    // ---- 手与武器 ----
    const PC = v3(PIV[0] + lx * -0.0, PIV[1] + hy * 0.92 + 0.01 * br, PIV[2] + hzOff - 0.02 * lx), Qa = qE(q4(), pitch, 0, 0); PC.x += -lz * 0.45; PC.z += lx * 0.45;
    const G = this.gun, Pg = v3(), Qg = q4(), rP = v3(), lP = v3(), rQ = q4(), lQ = q4(); let rPole = v3(0.75, -1, 0.35), lPole = v3(-0.75, -1, 0.1); let ballR = 0; const ballP = v3(); let clR = 0; const clP = v3();
    // (a) 徒手基准姿势：跑动摆臂 / 站立捧雪球
    const sw = Math.sin(TAU * ph) * wm * Math.min(1, run + 0.2), an = 0.5 + 0.5 * wm;
    rP.set(0.285 - 0.03 * wm, 0.72 + 0.1 * wm + 0.05 * sw, -0.13 - 0.02 * wm - 0.2 * sw); lP.set(-0.3 + 0.03 * wm, 0.62 + 0.18 * wm - 0.05 * sw, -0.03 - 0.1 * wm + 0.2 * sw);
    rP.y += hy * 0.9 + 0.006 * br; lP.y += hy * 0.9 + 0.006 * br; lP.x += -0.02 * br * (1 - wm); qE(rQ, 0.55 + 0.5 * an, 0.1, 0.12); qE(lQ, 0.2 + 0.7 * wm, -0.1, -0.16);
    if (wa > 0.01) { rP.lerp(v3(0.4, 0.98 + hy, -0.12), wa * 0.8); lP.lerp(v3(-0.42, 1.0 + hy, -0.08), wa * 0.8); }
    if (slip > 0.02) { const s = Math.min(1, slip); rP.lerp(v3(0.44, 0.88 + 0.14 * wob, -0.08 + 0.1 * wob2), s * 0.8); lP.lerp(v3(-0.44, 0.88 - 0.14 * wob, -0.08 - 0.1 * wob2), s * 0.8); }
    if (slot === 0 && !act) {
      ballR = 1; const fm = this.formT;
      if (fm < 0) ballR = this.throwT < 0.035 ? 1 + 0.5 * this.throwC : 0;
      else if (fm < 0.34) { // 搓雪球
        const g = smooth(0, 0.06, fm) * (1 - smooth(0.26, 0.34, fm)), a = t * 26; ballR = 0.35 + 0.65 * smooth(0, 0.3, fm); rP.lerp(v3(0.075 + 0.012 * Math.sin(a), 0.86 + hy + 0.03 * Math.cos(a), -0.3 + 0.02 * Math.sin(a)), g); lP.lerp(v3(-0.065 - 0.012 * Math.sin(a), 0.86 + hy - 0.03 * Math.cos(a), -0.3 - 0.02 * Math.sin(a)), g); rQ.slerp(qE(q4(), 1.35, 0.5, 0.1), g); lQ.slerp(qE(q4(), 1.35, -0.5, -0.1), g);
      }
      if (wq > 0.01) { // 蓄力：先在胸前搓捏，随后后仰高举
        const pk = Math.max(0, 1 - ch / 0.32), a = t * 24, e = smooth(0.12, 0.85, ch), sh = ch > 0.97 ? 0.008 * Math.sin(t * 60) : 0, P = v3(0.25, 0.98 + hy, -0.2).lerp(v3(0.37 + sh, 1.42 + hy, 0.33), e); P.applyAxisAngle(X, 0); P.y += pitch * 0.05;
        const pL = v3(-0.1, 1.0 + hy + pitch * 0.3, -0.4); if (pk > 0) { P.lerp(v3(0.075, 0.93 + hy + 0.025 * Math.cos(a), -0.31 + 0.02 * Math.sin(a)), pk); pL.lerp(v3(-0.065, 0.93 + hy - 0.025 * Math.cos(a), -0.31 - 0.02 * Math.sin(a)), pk); }
        rP.lerp(P, wq); lP.lerp(pL, wq); rQ.slerp(qE(q4(), lerp(1.35, 2.5, e), lerp(0.4, 0.1, e), 0.15), wq); lQ.slerp(qE(q4(), 1.6, lerp(-0.4, 0.1, e), -0.1), wq); ballR = lerp(ballR, 1 + 0.55 * ch, wq); rPole.set(lerp(0.75, 1, e), lerp(-1, -0.25, e), lerp(0.35, 0.2, e));
      }
      if (thr) { // 甩臂
        const a = tt / 0.42, P0 = v3(0.37, 1.42 + hy, 0.33).lerp(v3(0.27, 1.2 + hy, -0.05), 1 - this.throwC), P1 = v3(0.2, 1.36 + hy + pitch * 0.3, -0.4), P2 = v3(-0.08, 0.74 + hy, -0.38), P = v3(); if (a < 0.2) P.lerpVectors(P0, P1, ease(a / 0.2)); else P.lerpVectors(P1, P2, ease(Math.min(1, (a - 0.2) / 0.26)));
        const g = 1 - smooth(0.62, 1, a); rP.lerp(P, g); rQ.slerp(qE(q4(), lerp(2.3, 0.7, smooth(0.05, 0.5, a)), 0, 0.1), g); lP.lerp(v3(-0.3, 0.74 + hy, 0.12), g); rPole.set(0.9, -0.5, 0.2);
      }
    }
    // (b) 镰刀：双手握柄；挥砍横扫、飞扑高举、做动作时斜背在身后
    if (slot === 4) {
      const S1 = v3(0.16 + 0.05 * Math.sin(TAU * ph) * wm, 1, 0.02 + 0.2 * run * wm), D1 = v3(-1, 0.06, 0.1), Q2 = q4(), S2 = v3(), D2 = v3(), P2 = v3();
      Pg.set(0.255, 0.93 + hy + 0.008 * br + 0.016 * Math.cos(TAU * 2 * ph) * wm * run, -0.27); poleQ(Qg, S1, D1);
      if (sg < SWING) {
        const k = sg < WIND ? ease(sg / WIND) : sg < CUT ? 1 : 1 - ease((sg - CUT) / (SWING - CUT)), u = clamp((sg - WIND) / (CUT - WIND), 0, 1), f = lerp(-0.7, 3.25, 1 - (1 - u) ** 1.6), s = Math.sin(f), q = Math.cos(f), tl = lerp(0.62, -0.16, u);
        S2.set(q, tl, -s); D2.set(-s, 0.06, -q); P2.set(0.03 + 0.29 * q, 0.98 + hy + 0.28 * Math.max(0, tl), -0.12 - 0.27 * Math.max(-0.4, s)); Qg.slerp(poleQ(Q2, S2, D2), k); Pg.lerp(P2, k);
      }
      if (wp > 0.01) { S2.set(-0.12, 0.6, -0.85); D2.set(0, -1, -0.5); Qg.slerp(poleQ(Q2, S2, D2), wp); Pg.lerp(P2.set(0.13, 1.08 + hy, -0.58), wp); }
      const wh = clamp(1 - wg, 0, 1); if (wh > 0.01) { S2.set(0.5, 0.86, 0.02); D2.set(0.8, -0.3, 0.45); Qg.slerp(poleQ(Q2, S2, D2).premultiply(Qc), wh); Pg.lerp(P2.set(-0.03, -0.02, 0.3).applyQuaternion(Qc).add(Pc), wh); }
      G.scale = H.scale * (0.35 + 0.65 * back(Math.max(0.05, clamp(this.swT / 0.24, 0, 1))));
      if (wg > 0.01) { rP.lerp(Pg, wg); const gL = v3(0, -0.26, 0).applyQuaternion(Qg).add(Pg); lP.lerp(gL, wg); rQ.slerp(q4().copy(Qg).multiply(qE(q4(), Math.PI / 2 - 0.2, 0, 0)), wg); lQ.slerp(q4().copy(Qg).multiply(qE(q4(), 0, Math.PI, 0)).multiply(qE(q4(), Math.PI / 2 - 0.2, 0, 0)), wg); rPole.set(1, -0.5, 0.35); lPole.set(-0.8, -1, 0.1); }
      if (wl > 0.01) { lP.lerp(v3(-0.05, 1.12 + hy, -0.46), wl); lQ.slerp(qE(q4(), 2.2, -0.9, 0), wl); }
    } else if (slot > 0) { // (b') 持枪
      let px = H.g[0], py = H.g[1], pz = H.g[2], rx = 0, ry = 0, rz = 0; const bobx = 0.012 * Math.sin(TAU * ph) * wm * run, boby = 0.014 * Math.cos(TAU * 2 * ph) * wm * run;
      px += bobx; py += boby + 0.004 * br; pz += kz * 0.11 + 0.0; rx += kp * 0.16; ry += -bobx * 1.2; if (slot !== 1) rz += -0.05 * Math.sin(TAU * ph) * wm * run;
      const lOff = v3(...H.left), lE = v3(...H.lrot); let lw = 1; const lAlt = v3(), lAltQ = q4(); let clg = 0;
      if (wr > 0.01) { const r = c.reload >= 0 ? c.reload : 1, P = this._reload(slot, r, t, hy); px += P.g[0] * wr; py += P.g[1] * wr; pz += P.g[2] * wr; rx += P.r[0] * wr; ry += P.r[1] * wr; rz += P.r[2] * wr; lw = 1 - P.lw * wr; lAlt.set(P.l[0], P.l[1] + hy, P.l[2]); lAltQ.copy(P.lq); clg = P.clump * wr; if (P.spin) this.spinV = Math.max(this.spinV, P.spin); hpX -= 0.2 * wr; }
      const swp = clamp(this.swT / 0.24, 0, 1), sin = 1 - ease(swp); py -= 0.26 * sin; pz += 0.12 * sin; rx -= 1.0 * sin; G.scale = H.scale * (0.35 + 0.65 * back(Math.max(0.05, swp)));
      Pg.set(px, py, pz).applyQuaternion(Qa).add(PC); Qg.copy(Qa).multiply(qE(q4(), rx, ry, rz, 'YXZ'));
      // 收集/动作时挎在身侧
      const wh = clamp(1 - wg + 0, 0, 1) * (1 - wu); if (wh > 0.01) { const SP = v3(-0.29 - (slot === 3 || slot === 5 ? 0.06 : 0), 0.66, 0.05).applyQuaternion(Qh).add(v3(Hp.x, hy, Hp.z)), SQ = q4().copy(Qh).multiply(qE(q4(), slot === 1 ? -1.9 : 1.05, 0.25, 0.2)); Pg.lerp(SP, wh); Qg.slerp(SQ, wh); G.scale *= lerp(1, 0.86, wh); }
      // 升级：双手高举搓雪
      if (wu > 0.01) { const a = c.up >= 0 ? c.up : 1; Pg.lerp(v3(0.02, 1.74 + hy, -0.14), wu); const spn = c.up >= 0 ? a * a * 9 : 0; Qg.slerp(qE(q4(), 0.12, 0.6 + spn, 0.25), wu); G.scale *= c.up >= 0 ? lerp(1, 0.25, smooth(0.15, 0.7, a)) : this.upT < 0.34 ? 1.15 + 0.5 * Math.exp(-this.upT * 12) * Math.cos(this.upT * 30) : 1; }
      const gw = Math.max(wg, 0) * (1 - wu); if (gw > 0.01) { const gR = v3(0, 0, 0.005).applyQuaternion(Qg).add(Pg), gL = lOff.multiplyScalar(G.scale).applyQuaternion(Qg).add(Pg); rP.lerp(gR, gw); lP.lerp(lw < 1 ? gL.lerp(lAlt, 1 - lw) : gL, gw); const qr = q4().copy(Qg).multiply(qE(q4(), Math.PI / 2 - 0.2, 0, 0)), ql = q4().copy(Qg).multiply(qE(q4(), Math.PI / 2 + lE.x, lE.y, lE.z, 'ZYX')); if (lw < 1) ql.slerp(lAltQ, 1 - lw); rQ.slerp(qr, gw); lQ.slerp(ql, gw); if (slot === 3 || slot === 5) rPole.set(1, -0.7, 0.3); else if (slot === 2) rPole.set(1, -0.75, 0.3); lPole.set(-0.5, -1, 0); }
      if (clg > 0.02) { clR = clg; clP.set(0, -0.08, slot === 3 ? -0.09 : -0.03).applyQuaternion(lQ).add(lP); }
    } else G.scale = 0;
    // (c) 收集：双手拢雪 → 举过肩塞进背包
    if (wc > 0.01) {
      const u = colU, a = v3(), b = v3(), y0 = 0.12; if (u < 0.42) { const e = ease(u / 0.42); a.set(lerp(0.3, 0.075, e), y0 - 0.03 * Math.sin(Math.PI * e), lerp(-0.3, -0.4, Math.sin(Math.PI * e))); b.set(-a.x, a.y, a.z); clR = Math.max(clR, 0.95 * smooth(0.35, 1, e) * wc); } else if (u < 0.72) { const e = ease((u - 0.42) / 0.3); a.set(lerp(0.075, 0.2, e), lerp(y0, 1.08, e), lerp(-0.4, 0.02, e * e)); b.set(lerp(-0.075, 0.06, e), lerp(y0, 1.06, e), lerp(-0.4, -0.06, e * e)); clR = Math.max(clR, 0.95 * (1 - smooth(0.85, 1, e)) * wc); if (e > 0.9 && !this._stuff) { this._stuff = true; this.bagj.v += 3.2; } } else { const e = ease((u - 0.72) / 0.28); a.set(lerp(0.2, 0.3, e), lerp(1.08, y0, e), lerp(0.02, -0.3, e)); b.set(lerp(0.06, -0.3, e), lerp(1.06, y0, e), lerp(-0.06, -0.3, e)); this._stuff = false; }
      rP.lerp(a, wc); lP.lerp(b, wc); rQ.slerp(qE(q4(), 0.9, 0.55, 0), wc); lQ.slerp(qE(q4(), 0.9, -0.55, 0), wc); clP.addVectors(rP, lP).multiplyScalar(0.5); clP.y += 0.02; clP.z -= 0.05; ballR *= 1 - wc;
    }
    if (wu > 0.01) { // 升级：双手高举
      const a = t * 22, e = c.up >= 0 ? 1 : 0.4, C = v3(0.02, 1.6 + hy, -0.14); rP.lerp(v3(C.x + 0.22 + 0.02 * Math.sin(a) * e, C.y + 0.05 * Math.cos(a) * e, C.z + 0.03 * Math.sin(a) * e), wu); lP.lerp(v3(C.x - 0.22 - 0.02 * Math.sin(a) * e, C.y - 0.05 * Math.cos(a) * e, C.z - 0.03 * Math.sin(a) * e), wu); rQ.slerp(qE(q4(), 3.0, 0, 0.3), wu); lQ.slerp(qE(q4(), 3.0, 0, -0.3), wu); rPole.set(1, 0, 0.1); lPole.set(-1, 0, 0.1);
      if (c.up >= 0) { clR = 0.9 + 1.35 * smooth(0, 0.8, c.up) + 0.12 * Math.sin(t * 40); clP.copy(C); clP.y += 0.14; ballR *= 1 - wu; }
    }
    if (A) { rP.lerp(v3(A.r[0], A.r[1] + hy, A.r[2]), wA); lP.lerp(v3(A.l[0], A.l[1] + hy, A.l[2]), wA); rQ.slerp(qE(q4(), A.rq[0], A.rq[1], A.rq[2]), wA); lQ.slerp(qE(q4(), A.lq[0], A.lq[1], A.lq[2]), wA); if (A.rPole) rPole.set(A.rPole[0], A.rPole[1], A.rPole[2]); if (A.lPole) lPole.set(A.lPole[0], A.lPole[1], A.lPole[2]); if (A.ball > 0) { ballR = A.ball; } }

    // 手腕朝向做时间平滑，避免不同动作混合时四元数走远路造成翻腕
    const hk2 = this.hq ? 1 - Math.exp(-34 * dt) : 1; this.tk = 1 - Math.exp(-15 * dt); if (!this.hq) this.hq = [new Q4(), new Q4()]; rQ.copy(this.hq[1].slerp(rQ, hk2)); lQ.copy(this.hq[0].slerp(lQ, hk2));
    this.str = 1.16 + 0.34 * wu; this._arm(1, rP, rQ, rPole, Pc, Qc); this._arm(0, lP, lQ, lPole, Pc, Qc);
    // 手中雪球：放在掌心前侧
    if (ballR > 0.02) { ballP.set(-0.062 - 0.03 * ballR, -0.075, -0.03).applyQuaternion(rQ).add(rP); if (A && A.ballP) ballP.set(A.ballP[0], A.ballP[1] + hy, A.ballP[2]); if (slot === 0 && wq < 0.5 && this.formT >= 0 && this.formT < 0.3 && !act) ballP.lerpVectors(rP, lP, 0.5); }
    this.ball.p.copy(ballP); this.ball.r = ballR; this.clump.p.copy(clP); this.clump.r = clR;
    G.slot = slot; G.m.compose(Pg, Qg, v3(1, 1, 1).multiplyScalar(Math.max(1e-3, G.scale))); G.ammo = c.reload >= 0 && slot > 0 ? (slot === 3 ? (c.reload > 0.62 ? 1 : 0) : smooth(0.45, 0.85, c.reload)) : c.ammo; if (slot === 3 && c.reload < 0 && c.ammo > 0) G.ammo = c.cool > 0.45 ? 0 : c.ammo > 0.6 ? 1 : 0.5;
    this.spinV *= Math.exp(-3.2 * dt); this.spin = (this.spin + this.spinV * dt) % TAU; G.spin = this.spin;

    // ---- 二次运动：围巾、帽子、背包 ----
    const fw = clamp(this.vf, -3, 9), gust = 0.5 + 0.5 * Math.sin(t * 0.7), sx = this.swx.step(dt, fw * 0.13 + clamp(-c.vy * 0.09, -0.3, 0.7) * wa), sz = this.swz.step(dt, -this.vr * 0.075 + 0.05 * Math.sin(t * 1.3) * gust);
    const fl = 0.05 + 0.028 * sp, a1 = clamp(sx, -0.12, 1.45), stream = (i) => fl * Math.sin(t * (8 + sp * 0.8) - i * 1.25);
    qE(bn[B.tailA1].quaternion, -a1 * 0.62 - lx * 0.5 - stream(0) * 0.6, stream(0.5) * 0.7, sz * 0.8 - 0.06); qE(bn[B.tailA2].quaternion, -a1 * 0.28 - stream(1), 0, sz * 0.5 + stream(1.4) * 0.6); qE(bn[B.tailA3].quaternion, -a1 * 0.16 - stream(2) * 1.4, 0, sz * 0.4 + stream(2.4) * 0.8);
    const b1 = clamp(-sx * 0.7 - lx, -0.15, 0.9); qE(bn[B.tailB1].quaternion, b1 * 0.6 + 0.03 * Math.sin(t * 5), 0, sz * 0.6); qE(bn[B.tailB2].quaternion, b1 * 0.35 + stream(1) * 0.7, 0, sz * 0.5);
    const hvx = this.hatx.step(dt, clamp(fw * 0.045 + lx * 0.4, -0.3, 0.5)), hvz = this.hatz.step(dt, -this.vr * 0.04), hvy = this.haty.step(dt, clamp(-c.vy * 0.05, -0.35, 0.35) * wa) + 0.05 * run * wm * Math.cos(TAU * 2 * ph + 1);
    const wig = 0.03 * Math.sin(t * 3.1) + 0.05 * run * wm * Math.sin(TAU * 2 * ph);
    if (HAT_CHAIN[this.o.hat]) { qE(bn[B.hatA].quaternion, hvx * 0.7 - hvy, 0, hvz + wig * 0.6); qE(bn[B.hatB].quaternion, hvx * 0.7 - hvy * 1.2, 0, hvz + wig); qE(bn[B.hatC].quaternion, hvx * 0.9 - hvy * 1.6, 0, hvz * 1.4 + wig * 1.6); }
    else if (this.o.hat === 'earflap') { const o = clamp(hvy * 1.6 + 0.12 * run * wm * (0.5 + 0.5 * Math.cos(TAU * 2 * ph)), -0.02, 0.9); qE(bn[B.hatA].quaternion, hvx * 1.5, 0, -o); qE(bn[B.hatB].quaternion, hvx * 1.5, 0, o); }
    else { const k = this.o.hat === 'antler' || this.o.hat === 'bear' ? 0.5 : this.o.hat === 'tree' ? 0.8 : this.o.hat === 'pumpkin' ? 0.6 : 1.3; qE(bn[B.hatA].quaternion, (hvx - hvy) * k, 0, (hvz + wig) * k); qE(bn[B.hatB].quaternion, (hvx - hvy) * k, 0, (hvz - wig) * k); }
    qE(bn[B.hairL].quaternion, clamp(hvx * 1.6 + 0.25 * run * wm * Math.sin(TAU * 2 * ph), -0.5, 0.9), 0, -Math.max(0, hvy) + hvz); qE(bn[B.hairR].quaternion, clamp(hvx * 1.6 - 0.25 * run * wm * Math.sin(TAU * 2 * ph), -0.5, 0.9), 0, Math.max(0, hvy) + hvz);
    if (this.ghoul) { // 披风：两片各自随速度向后扬起
      const a = Math.min(0.7, 0.04 + a1 * 0.55 + wa * 0.25 - lx * 0.6) * (1 - 0.3 * wp); qE(bn[B.wingR].quaternion, -a - stream(0.3) * 0.9, 0.05 * Math.sin(t * 2.1), sz * 0.6 + stream(1.2) * 0.4); qE(bn[B.wingL].quaternion, -a - stream(1.1) * 0.9, -0.05 * Math.sin(t * 2.1), sz * 0.6 + stream(2.1) * 0.4);
    } else { // 翅膀：平时缓缓开合，跑动随步伐扇，腾空时快扇
    const wf = 0.1 * Math.sin(t * 2.3) + 0.2 * run * wm * Math.sin(TAU * 2 * ph) + wa * (0.12 + 0.34 * Math.sin(t * 24)) - hvy * 0.4, wy = -0.12 - 0.05 * Math.sin(t * 2.3 + 0.8) - 0.22 * run * wm; qE(bn[B.wingR].quaternion, 0, wy, wf); qE(bn[B.wingL].quaternion, 0, -wy, -wf); }
    const bj = this.bagj.step(dt, 0) + 0.02 * run * wm * Math.sin(TAU * 2 * ph), sn = (this.snow = damp(this.snow ?? c.snow, c.snow, 8, dt)), bg = bn[B.bag];
    bg.scale.set((0.9 + 0.2 * sn) * (1 + bj * 0.25), (0.93 + 0.13 * sn) * (1 - bj * 0.35), (0.84 + 0.42 * sn) * (1 + bj * 0.3)); qE(bg.quaternion, -0.04 - 0.1 * bj, 0, 0.05 * Math.sin(TAU * ph) * wm);
    const bs = bn[B.bagSnow]; bs.scale.set(0.9 + 0.12 * sn, 0.05 + 1.35 * smooth(0.02, 1, sn), 0.92 + 0.1 * sn); bs.position.copy(R[B.bagSnow]); bs.position.y += -0.075 * (1 - smooth(0, 0.25, sn));

    // ---- 根 ----
    const s1 = clamp(1 + sq, 0.62, 1.35), pop = this.popT < 0.5 ? 1 + Math.exp(-this.popT * 9) * Math.cos(this.popT * 26) * -0.35 : 1; this.scale.set((1 / Math.sqrt(s1)) * (2 - pop), s1 * pop, (1 / Math.sqrt(s1)) * (2 - pop));
    this._face(c, dt); this.flash = Math.max(0, this.flash - dt * 3.6); this.snowed = damp(this.snowed, c.snowed || 0, 12, dt); this.sp = sp;
  }

  /** 装填：返回枪偏移 g、旋转 r、左手目标 l/lq/lw、雪团大小 */
  _reload(slot, r, t, hy) {
    const o = this._rl || (this._rl = { g: [0, 0, 0], r: [0, 0, 0], l: [0, 0, 0], lq: new Q4(), lw: 1, clump: 0, spin: 0 }); o.spin = 0; o.g[0] = o.g[1] = o.g[2] = o.r[0] = o.r[1] = o.r[2] = 0;
    const seg = (a, b) => smooth(a, b, r), P = o.l, put = (x, y, z) => { P[0] = x; P[1] = y; P[2] = z; }, mix3 = (a, b, k) => put(lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)), bag = [-0.27, 0.86, 0.2];
    o.lw = seg(0, 0.08) * (1 - seg(0.9, 1)); qE(o.lq, 1.6, -0.3, -0.2);
    if (slot === 1) {
      const d = seg(0.02, 0.18) * (1 - seg(0.84, 1)), hit = Math.exp(-(((r - 0.62) / 0.05) ** 2)); o.g[0] = -0.05 * d; o.g[1] = (-0.09 - 0.045 * hit) * d; o.g[2] = 0.07 * d; o.r[0] = 0.22 * d; o.r[2] = 0.3 * d; const top = [0.14, 1.22, -0.33], up = [0.02, 1.34, -0.3];
      if (r < 0.28) mix3([-0.02, 1.0, -0.34], bag, seg(0.02, 0.26)); else if (r < 0.52) mix3(bag, up, seg(0.28, 0.5)); else if (r < 0.7) mix3(up, top, seg(0.52, 0.62)); else mix3(top, [0.1, 1.04, -0.36], seg(0.72, 0.92));
      qE(o.lq, lerp(1.2, 2.2, seg(0.3, 0.5)), -0.5, -0.5); o.clump = seg(0.22, 0.3) * (1 - seg(0.6, 0.68)) * 0.75;
    } else if (slot === 2 || slot === 6) {
      const d = seg(0.02, 0.14) * (1 - seg(0.86, 1)), hit = Math.exp(-(((r - 0.5) / 0.04) ** 2)); o.g[0] = -0.05 * d; o.g[1] = (-0.13 + 0.03 * hit) * d; o.g[2] = 0.04 * d; o.r[0] = (0.42 + 0.1 * hit) * d; o.r[2] = -0.42 * d; const dr = [0.05, 0.93, -0.27], ap = [-0.16, 0.86, -0.3];
      if (r < 0.24) mix3([0.0, 0.98, -0.42], bag, seg(0.02, 0.22)); else if (r < 0.44) mix3(bag, ap, seg(0.24, 0.42)); else if (r < 0.6) mix3(ap, dr, seg(0.44, 0.5)); else { const a = r * 30, k = seg(0.6, 0.66) * (1 - seg(0.82, 0.9)); mix3(dr, [0.0, 0.98, -0.42], seg(0.86, 0.96)); P[1] += Math.cos(a) * 0.05 * k; P[2] += Math.sin(a) * 0.05 * k; if (k > 0.5) o.spin = 14; }
      qE(o.lq, 1.5, -0.8, -0.3); o.clump = seg(0.18, 0.26) * (1 - seg(0.48, 0.54)) * 0.95;
    } else {
      const d = seg(0.0, 0.16) * (1 - seg(0.8, 0.97)), hit = Math.exp(-(((r - 0.6) / 0.05) ** 2)); o.g[0] = -0.17 * d; o.g[1] = (-0.27 - 0.03 * hit) * d; o.g[2] = (0.12 + 0.05 * hit) * d; o.r[0] = 0.55 * d; o.r[1] = 0.3 * d; const mz = [-0.02, 1.3, -0.62], pre = [-0.12, 1.36, -0.72];
      if (r < 0.26) mix3([-0.05, 0.98, -0.3], [-0.3, 0.84, 0.16], seg(0.02, 0.24)); else if (r < 0.52) mix3([-0.3, 0.84, 0.16], pre, seg(0.27, 0.5)); else if (r < 0.7) mix3(pre, [0.0, 1.22, -0.52], seg(0.52, 0.62)); else mix3([0.0, 1.22, -0.52], [0.2, 0.98, -0.33], seg(0.72, 0.9));
      void mz; qE(o.lq, 1.9, -0.1, -0.35); o.clump = seg(0.2, 0.46) * (1 - seg(0.6, 0.64)) * 1.45;
    }
    return o;
  }

  // ---------- 大厅与领奖台动作 ----------
  _act(a, dt) {
    const o = this._ac || (this._ac = { f: [[0, 0, 0, 0], [0, 0, 0, 0]], r: [0, 0, 0], l: [0, 0, 0], rq: [0, 0, 0], lq: [0, 0, 0] }), t = a.t, S = Math.sin, br = S(this.t * 2.1);
    o.hy = o.lx = o.lz = o.cy = o.hl = o.hp = o.hw = o.hr = o.hxo = 0; o.ball = 0; o.ballP = null; o.rPole = o.lPole = null; for (const f of o.f) f.fill(0);
    const set = (k, x, y, z) => { const q = o[k]; q[0] = x; q[1] = y; q[2] = z; };
    set('r', 0.3, 0.63 + 0.006 * br, -0.05); set('l', -0.3, 0.63 + 0.006 * br, -0.05); set('rq', 0.25, 0, 0.16); set('lq', 0.25, 0, -0.16);
    const jump = (h, T, off = 0) => { const u = ((t + off) / T) % 1, up = u < 0.62 ? S(Math.PI * (u / 0.62)) : 0, cr = u >= 0.62 ? S(Math.PI * ((u - 0.62) / 0.38)) : 0; o.hy = up * h - cr * 0.07; for (const f of o.f) { f[1] = up * h; f[3] = -0.6 * up; } this.haty.v += (up - (this._lu || 0)) * -6; this._lu = up; return up; };
    switch (a.name) {
      case 'wave': { const k = smooth(0, 0.3, t) * (1 - smooth(a.len - 0.35, a.len, t)), s = S(t * 9); set('r', lerp(0.3, 0.42 + 0.05 * s, k), lerp(0.63, 1.38, k), lerp(-0.05, -0.12, k)); set('rq', lerp(0.25, 3.0, k), 0, lerp(0.16, 0.25 + 0.4 * s, k)); o.rPole = [1, -0.6, 0.1]; o.hl = -0.12 * k; o.lz = 0.05 * k; o.hr = -0.03 * k; o.hy = 0.012 * S(t * 9) * k; break; }
      case 'turn': { // 被感染：抱头发抖、越蹲越低，最后猛地弹起
        const k = smooth(0, 0.2, t), u = smooth(0.2, 1.5, t), up = smooth(1.58, 1.8, t), j = (0.007 + 0.013 * u) * (1 - up), q = S(t * 57), q2 = S(t * 43 + 1); o.rPole = [1, -0.2, -0.2]; o.lPole = [-1, -0.2, -0.2];
        o.hy = lerp(-0.2 * u * k, 0.16, up); o.lx = lerp(-0.3 * u, 0.12, up); o.hp = lerp(-0.25 * u, 0.3, up); o.hw = 0.13 * q2 * k * (1 - up); o.hl = 0.09 * q * k * (1 - up); o.hxo = j * q; for (const f of o.f) f[1] = Math.max(0, o.hy);
        set('r', lerp(lerp(0.3, 0.27 + j * q2, k), 0.52, up), lerp(lerp(0.63, 1.3 - 0.1 * u, k), 1.42, up), lerp(lerp(-0.05, -0.1 - 0.14 * u, k), -0.05, up)); set('l', -o.r[0], o.r[1], o.r[2]); set('rq', lerp(0.25, 2.7, k), 0, lerp(0.16, lerp(-0.45, 0.6, up), k)); set('lq', o.rq[0], 0, -o.rq[2]); break;
      }
      case 'emo': { // 表情动作：眨眼挥手、星星眼举手小跳、吐舌扇手
        const k = smooth(0, 0.16, t) * (1 - smooth(a.len - 0.25, a.len, t)), s = S(t * (a.mood === 'tongue' ? 21 : 13)), still = 1 - this.w.move; o.rPole = [1, -0.6, 0.1]; o.lPole = [-1, -0.6, 0.1];
        const pose = (x, y, z, rx, ry, rz, L) => { const g = L ? -1 : 1; set(L ? 'l' : 'r', g * lerp(0.3, x, k), lerp(0.63, y, k), lerp(-0.05, z, k)); set(L ? 'lq' : 'rq', lerp(0.25, rx, k), g * ry * k, g * lerp(0.16, rz, k)); };
        if (a.mood === 'stars') { jump(0.17 * k * still, 0.62); for (const f of o.f) f[3] *= k * still; o.hy *= still; pose(0.37 + 0.03 * s, 1.5, -0.08, 3.0, 0, 0.25, 0); pose(0.37 + 0.03 * s, 1.5, -0.08, 3.0, 0, 0.25, 1); o.hp = 0.14 * k; o.lx = 0.05 * k; }
        else if (a.mood === 'tongue') { pose(0.37, 1.2, -0.12, 2.9, 0.5, 0.1 + 0.55 * s, 0); pose(0.37, 1.2, -0.12, 2.9, 0.5, 0.1 + 0.55 * s, 1); o.hl = 0.14 * S(t * 8) * k; o.lx = -0.1 * k; o.hp = 0.06 * k; }
        else { pose(0.42 + 0.05 * s, 1.36, -0.16, 3.0, 0, 0.2 + 0.4 * s, 0); pose(0.27, 0.66, 0.03, 0.5, 0.9, 0.7, 1); o.lPole = [-1, 0, 0.4]; o.hl = -0.17 * k; o.lz = 0.06 * k; o.hr = -0.05 * k; o.cy = -0.12 * k; }
        break;
      }
      case 'man': { const y = 0.98 + 0.12 * (a.pitch || 0), k = this.kickZ.x; set('r', 0.2, y, -0.4 + k); set('l', -0.2, y, -0.4 + k); set('rq', 1.5, 0, 0.1); set('lq', 1.5, 0, -0.1); o.rPole = [1, -0.7, 0.2]; o.lPole = [-1, -0.7, 0.2]; o.lx = -0.08 + 0.1 * (a.pitch || 0); o.hy = -0.04; o.f[0][2] = 0.1; o.f[1][2] = -0.06; break; }
      case 'helm': { const u = clamp(a.turn * 0.35, -1, 1), s = 0.24 * Math.cos(u), q = 0.24 * S(u); set('r', s, 1.0 + q, -0.44); set('l', -s, 1.0 - q, -0.44); set('rq', 1.6, 0, 0.15); set('lq', 1.6, 0, -0.15); o.rPole = [1, -0.8, 0.2]; o.lPole = [-1, -0.8, 0.2]; o.lz = 0.06 * u; o.hl = 0.05 * u; o.lx = -0.05; break; }
      case 'climb': { const u = S(this.t * 9), q = S(this.t * 9 + Math.PI); set('r', 0.2, 1.24 + 0.16 * u, -0.3); set('l', -0.2, 1.24 + 0.16 * q, -0.3); set('rq', 2.7, 0, 0.1); set('lq', 2.7, 0, -0.1); o.rPole = [1, -0.5, 0.1]; o.lPole = [-1, -0.5, 0.1]; o.lx = -0.1; o.hp = 0.3; o.f[0][1] = 0.16 + 0.12 * u; o.f[1][1] = 0.16 + 0.12 * q; o.f[0][2] = o.f[1][2] = -0.12; break; }
      case 'hang': { set('r', 0.13, 1.56, -0.03); set('l', -0.13, 1.56, -0.03); set('rq', 3.05, 0, 0.05); set('lq', 3.05, 0, -0.05); o.rPole = [1, -0.2, 0.1]; o.lPole = [-1, -0.2, 0.1]; o.lz = 0.1 * S(this.t * 1.7); o.f.forEach((f, i) => { f[1] = 0.02; f[2] = 0.13 * S(this.t * 5 + i * 3); f[3] = -0.3; }); break; }
      case 'carry': { const j = 0.02 * S(this.t * 17); set('r', 0.25, 1.52 + j, -0.02); set('l', -0.25, 1.52 + j, -0.02); set('rq', 2.9, 0, 0.35); set('lq', 2.9, 0, -0.35); o.rPole = [1, -0.4, 0.1]; o.lPole = [-1, -0.4, 0.1]; break; }
      case 'shield': { set('r', 0.2, 0.86, -0.34); set('l', -0.2, 0.86, -0.34); set('rq', 1.5, 0, 0.1); set('lq', 1.5, 0, -0.1); o.rPole = [1, -0.6, 0.2]; o.lPole = [-1, -0.6, 0.2]; o.lx = -0.14; break; }
      case 'stamp': { const k = smooth(0, 0.25, t) * (1 - smooth(a.len - 0.3, a.len, t)), u = t * 5.2, l = Math.max(0, S(u)) * k, r = Math.max(0, -S(u)) * k, rb = S(t * 22) * 0.02 * k; o.f[0][1] = l * 0.1; o.f[1][1] = r * 0.1; o.f[0][3] = -l * 0.35; o.f[1][3] = -r * 0.35; o.hr = 0.05 * S(u) * k; o.hy = -0.02 * k + 0.012 * Math.abs(S(u)); set('r', lerp(0.3, 0.075, k), lerp(0.63, 1.03, k) + rb, lerp(-0.05, -0.32, k)); set('l', lerp(-0.3, -0.075, k), lerp(0.63, 1.03, k) - rb, lerp(-0.05, -0.32, k)); set('rq', lerp(0.25, 2.3, k), 0.4 * k, lerp(0.16, -0.2, k)); set('lq', lerp(0.25, 2.3, k), -0.4 * k, lerp(-0.16, 0.2, k)); o.hp = -0.16 * k; o.lx = -0.06 * k; break; }
      case 'toss': { const u = (t % 0.95) / 0.95, k = smooth(0, 0.25, t) * (1 - smooth(a.len - 0.3, a.len, t)), air = u > 0.15 && u < 0.85, h = air ? S(Math.PI * ((u - 0.15) / 0.7)) : 0, dip = u <= 0.15 ? S(Math.PI * (u / 0.15)) : u >= 0.85 ? S(Math.PI * ((u - 0.85) / 0.15)) : 0; const y = 0.84 - 0.05 * dip; set('r', lerp(0.3, 0.2, k), lerp(0.63, y, k), lerp(-0.05, -0.32, k)); set('rq', lerp(0.25, 1.45, k), 0, lerp(0.16, -1.35, k)); o.ball = k > 0.5 ? 1.05 : 0; o.ballP = [0.17, y + 0.085 + h * 0.46, -0.4]; o.hp = (0.05 + 0.3 * h) * k; o.hw = -0.18 * k; o.hy = -0.014 * dip * k; break; }
      case 'cheer': { const u = jump(0.2, 0.86, a.off), s = S(t * 14); set('r', 0.36 + 0.03 * s, 1.5 + 0.12 * u, -0.06); set('l', -0.36 - 0.03 * s, 1.5 + 0.12 * u, -0.06); set('rq', 3.0, 0, 0.2); set('lq', 3.0, 0, -0.2); o.rPole = [1, -0.4, 0.1]; o.lPole = [-1, -0.4, 0.1]; o.hp = 0.12; o.lz = 0.05 * S(t * 3.6); break; }
      case 'clap': { const s = Math.pow(Math.abs(S(t * 8.5 + (a.off || 0) * 5)), 0.7), x = 0.05 + 0.13 * s; set('r', x, 0.98, -0.34); set('l', -x, 0.98, -0.34); set('rq', 2.0, 0.25, 0); set('lq', 2.0, -0.25, 0); o.hy = 0.02 * Math.abs(S(t * 4.25 + (a.off || 0) * 2.5)); o.hl = 0.07 * S(t * 2.1); o.hr = 0.03 * S(t * 4.25); break; }
      case 'fist': { const u = jump(0.07, 0.72, a.off); set('r', 0.3, 1.46 + 0.1 * u, -0.12); set('rq', 2.9, 0, 0.1); o.rPole = [1, -0.4, 0.1]; set('l', -0.24, 0.72, -0.12); o.hl = -0.08; break; }
      case 'sad': { o.lx = -0.16; o.hp = -0.3; o.hy = -0.03 + 0.004 * br; set('r', 0.25, 0.55, -0.12); set('l', -0.25, 0.55, -0.12); const k = S(t * 1.1); o.hw = 0.16 * k; o.f[1][2] = -0.05; const kick = Math.max(0, S(t * 1.7) - 0.6) * 2.5; o.f[1][2] -= 0.12 * kick; o.f[1][1] = 0.05 * kick; o.f[1][3] = 0.25 * kick; break; }
      case 'look': { const k = S(Math.PI * clamp(t / a.len, 0, 1)); o.hw = (a.dir || 1) * 0.6 * k; o.cy = (a.dir || 1) * 0.18 * k; o.hp = 0.08 * k; set('l', -0.26, 0.66, -0.12); break; }
      default: { o.lz = 0.014 * S(this.t * 0.9); o.hr = 0.02 * S(this.t * 0.9); o.hl = 0.03 * S(this.t * 0.6); break; }
    }
    // 坐在椅子上（家园）：两脚往前伸，臀部不动；lap 为手放在腿上
    if (a.sit) { o.hy *= 0.25; o.f.forEach((f, i) => { f[0] = 0; f[1] = 0.05 + 0.02 * S(this.t * 1.7 + i * 2.2); f[2] = -0.34; f[3] = 0.15; }); if (a.name === 'idle') { set('r', 0.19, 0.6, -0.2); set('l', -0.19, 0.6, -0.2); set('rq', 0.9, 0.3, 0); set('lq', 0.9, -0.3, 0); } }
    void dt; return o;
  }

  // ---------- 表情 ----------
  _face(c, dt) {
    const f = this.face, md = MOODS[this.emo ? this.emo.mood : c.act?.mood || this.mood]; let e = EYE.open, m = MOUTH.smile, b = 0, l = -1;
    // 选中的表情是常态脸；受击、击倒、用力、虚弱这些强表情优先
    if (c.act?.name === 'turn') { e = c.act.t < 1.55 ? EYE.hurt : EYE.wide; m = MOUTH.wavy; b = 0.4; }
    else if (md && ((c.act?.name === 'emo' && this.hurtT > 0.42) || !(c.act?.name === 'sad' || this.hurtT < 0.42 || c.up >= 0 || c.collecting || c.hp < 0.32 || (c.charging && c.charge > 0.6)))) { e = md.r; l = md.l; m = md.m; b = md.b; }
    else if (c.act) { const n = c.act.name; if (n === 'cheer') { e = Math.sin(this.t * 1.3) > -0.2 ? EYE.happy : EYE.open; m = MOUTH.laugh; b = 0.1; } else if (n === 'wave' || n === 'fist') { e = EYE.open; m = MOUTH.grin; b = 0.12; } else if (n === 'clap') { e = EYE.happy; m = MOUTH.grin; } else if (n === 'sad') { e = EYE.sad; m = MOUTH.sad; b = 0.38; } else if (n === 'stamp') { m = MOUTH.oh; b = 0.15; } else if (n === 'toss') { m = MOUTH.grin; } }
    else if (this.hurtT < 0.42) { e = EYE.hurt; m = MOUTH.wavy; b = 0.35; }
    else if (this.joyT < 1.5) { e = EYE.happy; m = MOUTH.laugh; }
    else if (c.up >= 0) { e = EYE.focus; m = MOUTH.effort; b = -0.3; }
    else if (c.charging && c.charge > 0.25) { e = EYE.focus; m = c.charge > 0.6 ? MOUTH.effort : MOUTH.flat; b = -0.35; }
    else if (this.throwT < 0.3) { e = EYE.wide; m = MOUTH.oh; b = 0.1; }
    else if (!c.grounded) { e = EYE.wide; m = MOUTH.oh; b = 0.15; }
    else if (c.ice && Math.hypot(this.accF, this.accR) > 6) { e = EYE.wide; m = MOUTH.wavy; b = 0.3; }
    else if (c.collecting) { m = MOUTH.effort; b = -0.15; }
    else if (c.hp < 0.32) { e = EYE.sad; m = MOUTH.wavy; b = 0.32; }
    else if (c.slot > 0 && this.kickP.x > 0.02) { e = EYE.focus; m = MOUTH.effort; b = -0.3; }
    else if (c.speedy) { m = MOUTH.grin; }
    if (l < 0) l = e; this.blinkT -= dt; if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 3.2; if (this.blinkT < 0.13) { const q = this.blinkT > 0.09 || this.blinkT < 0.03 ? EYE.half : EYE.closed; if (CAN_BLINK.has(e)) e = q; if (CAN_BLINK.has(l)) l = q; }
    f.eye = e + 16 * l; f.mouth = m; f.brow = damp(f.brow, b, 16, dt); f.lit = (NO_SHINE.has(e) ? 0 : 1) + (NO_SHINE.has(l) ? 0 : 2);
  }

  // ---------- 基础工具 ----------
  _set(i, p, q) { this.bones[i].position.copy(p); this.bones[i].quaternion.copy(q); }
  _rot(i, q, parent) { this.bones[i].quaternion.copy(parent).invert().multiply(q); }

  /** 双骨 IK：返回肘/膝位置（写入 mid），并给出拉伸系数 */
  _ik(S, W, a, b, pole, mid, maxS, key = -1) {
    const d = v3().subVectors(W, S); let L = d.length(); const m = a + b; let st = 1; if (L > m * 0.998) { st = Math.min(maxS, L / (m * 0.998)); } a *= st; b *= st; d.multiplyScalar(1 / (L || 1)); L = Math.min(L, (a + b) * 0.9995); if (L < Math.abs(a - b) + 0.01) L = Math.abs(a - b) + 0.01;
    W.copy(d).multiplyScalar(L).add(S);
    const ca = clamp((a * a + L * L - b * b) / (2 * a * L), -1, 1), sa = Math.sqrt(1 - ca * ca), o = v3().copy(pole).addScaledVector(d, -pole.dot(d)); if (o.lengthSq() < 1e-6) o.set(0, 0, 1); o.normalize();
    if (key >= 0) { // 手肘绕手臂轴转过去，不瞬移：极向量快与手臂平行时目标方位会突然翻到另一侧
      const e = this.eo[key]; if (!e) this.eo[key] = new V3().copy(o);
      else { e.addScaledVector(d, -e.dot(d)); if (e.lengthSq() > 1e-4) { e.normalize(); const x = v3().crossVectors(e, o).dot(d), an = Math.atan2(x, e.dot(o)) * this.tk; o.copy(e).applyAxisAngle(d, an); } e.copy(o); }
    }
    mid.copy(S).addScaledVector(d, a * ca).addScaledVector(o, a * sa); return st;
  }

  /** 方向立即到位，只把绕骨骼自身的扭转做时间平滑：肘部折满或手臂举直时最小旋转的转轴会突然反向 */
  _twist(k, q, f) {
    let s = this.tw[k]; if (!s) s = this.tw[k] = { q: new Q4().copy(q), d: new V3().copy(f) };
    else q.copy(q4().setFromUnitVectors(s.d, f).multiply(s.q).slerp(q, this.tk)).normalize();
    s.q.copy(q); s.d.copy(f); return q;
  }

  /** side 1=右手。hand 为掌心目标，Qw 为臂空间朝向（-Y 指尖，-Z 拇指） */
  _arm(side, hand, Qw, pole, Pc, Qc) {
    const sg = side ? 1 : -1, iU = side ? B.armR : B.armL, R = this.rest, bn = this.bones, jv = iv, jq = iq;
    const off = v3().copy(R[iU]), S = v3(), W = v3(0, HANDLEN, 0).applyQuaternion(Qw).add(hand);
    // 耸肩：肩关节向目标微移，扩大可达范围
    S.copy(off).applyQuaternion(Qc).add(Pc); const re = v3().subVectors(W, S), l = re.length(), sh = (0.05 + 0.05 * this.w.up) * smooth(0.22, 0.42, l); S.addScaledVector(re, sh / (l || 1)); off.copy(S).sub(Pc).applyQuaternion(q4().copy(Qc).invert()); bn[iU].position.copy(off);
    const E = v3(), st = this._ik(S, W, ARM.up, ARM.fore, pole, E, this.str, side), dir = side ? dirR : dirL, ua = v3().subVectors(E, S).normalize(), fa = v3().subVectors(W, E).normalize();
    // 以胸腔带动的方向为基准做最小旋转，避免肩部扭麻花
    const d0 = v3().copy(dir).applyQuaternion(Qc), Qu = this._twist(side * 2, q4().setFromUnitVectors(d0, ua).multiply(Qc), ua), d1 = v3().copy(dir).applyQuaternion(Qu), Qf = this._twist(side * 2 + 1, q4().setFromUnitVectors(d1, fa).multiply(Qu), fa);
    this._rot(iU, Qu, Qc); this._rot(iU + 1, Qf, Qu); bn[iU + 1].position.copy(R[iU + 1]).multiplyScalar(st); bn[iU + 2].position.copy(R[iU + 2]).multiplyScalar(st);
    this._rot(iU + 2, q4().copy(Qw).multiply(side ? bindR : bindL), Qf); void sg; iv = jv; iq = jq;
  }

  /** 脚：fx,fy,fz 为鞋底位置（根空间），pitch>0 勾脚尖 */
  _leg(i, fx, fy, fz, pitch, yaw, Hp, Qh) {
    const iU = i ? B.thighR : B.thighL, R = this.rest, bn = this.bones, jv = iv, jq = iq, Qf = qE(q4(), pitch, yaw, 0, 'YXZ');
    const S = v3().copy(R[iU]).applyQuaternion(Qh).add(Hp), W = v3(0, LEG.ankle, 0), toe = v3(0, 0.0, pitch < 0 ? -0.11 : 0.06), Qy = qE(q4(), 0, yaw, 0);
    // 绕脚尖（蹬地）或脚跟（着地）滚动
    W.sub(toe).applyQuaternion(Qf).add(toe.applyQuaternion(Qy)); W.x += fx; W.y += fy; W.z += fz;
    const K = v3(), pole = v3(0.0, 0.15, -1).applyQuaternion(Qh); pole.x += (i ? 0.22 : -0.22); const st = this._ik(S, W, LEG.up, LEG.lo, pole, K, 1.12);
    const ta = v3().subVectors(K, S).normalize(), sa = v3().subVectors(W, K).normalize(), d0 = v3().copy(DOWN).applyQuaternion(Qh), Qt = q4().setFromUnitVectors(d0, ta).multiply(Qh), d1 = v3().copy(DOWN).applyQuaternion(Qt), Qs = q4().setFromUnitVectors(d1, sa).multiply(Qt);
    this._rot(iU, Qt, Qh); this._rot(iU + 1, Qs, Qt); bn[iU + 1].position.copy(R[iU + 1]).multiplyScalar(st); bn[iU + 2].position.copy(R[iU + 2]).multiplyScalar(st); this._rot(iU + 2, Qf, Qs); iv = jv; iq = jq;
  }

  /** 把 pos/yaw/scale 写进根矩阵 */
  place() { this.root.quaternion.setFromAxisAngle(Y, this.yaw); this.root.matrix.compose(this.pos, this.root.quaternion, this.size === 1 ? this.scale : SZ.copy(this.scale).multiplyScalar(this.size)); this.root.matrixWorldNeedsUpdate = true; }
}
void wrapAngle; void ONE; void SHOULDER;
