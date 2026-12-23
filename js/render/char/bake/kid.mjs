// 冬装小朋友的公共身体：头、羽绒服、裤子、雪地靴、连指手套、围巾、背包。
import { Mesh, V, S, TAU, clamp, mix, ss, curve, noise, xform } from './geo.mjs';
import { B, PAL, MAT, ARM, SHOULDER, LEG, HEAD } from '../rig.js';

const seq = (n) => Array.from({ length: n + 1 }, (_, i) => i / n);
/** 绗缝：每段中间疏、两头密地取样 */
export const quiltSamples = (bs, fs) => { const o = []; for (let i = 0; i < bs.length - 1; i++) for (const f of fs) o.push(mix(bs[i], bs[i + 1], f)); o.push(bs[bs.length - 1]); return o; };
const pillow = (f) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * f - 1), 2.3)), 0.55);
const quilt = (bs, y) => { if (y <= bs[0] || y >= bs[bs.length - 1]) return [0, 0, 0]; let i = 0; while (y > bs[i + 1]) i++; const f = (y - bs[i]) / (bs[i + 1] - bs[i]); return [pillow(f), i + f, f]; };
export const F_LO2 = [0, 0.1, 0.3, 0.5, 0.7, 0.9];
const F_HI = [0, 0.05, 0.16, 0.34, 0.5, 0.66, 0.84, 0.95], F_LO = [0, 0.12, 0.5, 0.88];
const bell = (x, s) => Math.exp(-(x * x) / (2 * s * s));

// ---------- 羽绒服躯干 ----------
export const TQ = [0.43, 0.545, 0.66, 0.77, 0.87, 0.955];
const TP = curve([[0.385, 0.2, 0.17], [0.44, 0.226, 0.192], [0.55, 0.24, 0.206], [0.68, 0.227, 0.196], [0.8, 0.204, 0.177], [0.9, 0.17, 0.152], [0.96, 0.125, 0.122], [1.04, 0.095, 0.1]]);
/** θ=0 为正面，θ=90° 为右侧；off 为离面距离 */
export function torso(th, y, off = 0) {
  const [rx, rz] = TP(y), [p] = quilt(TQ, y), s = Math.sin(th), c = Math.cos(th);
  const k = Math.pow(Math.pow(Math.abs(s), 2.25) + Math.pow(Math.abs(c), 2.25), -1 / 2.25);
  const lump = p * 0.004 * noise(s * 3 + 7, y * 26, c * 3);
  const o = off + p * 0.024 - 0.008 + lump, l = Math.hypot(rx * s, rz * c) * k;
  return [s * k * (rx + o * rx * k / l), y, -c * k * (rz + o * rz * k / l) - 0.01 * bell(y - 0.55, 0.12)];
}
/** 同一轮廓但没有绗缝（毛衣、圣诞老人装） */
export function torsoPlain(th, y, off = 0) {
  const [rx, rz] = TP(y), s = Math.sin(th), c = Math.cos(th), k = Math.pow(Math.pow(Math.abs(s), 2.25) + Math.pow(Math.abs(c), 2.25), -1 / 2.25), l = Math.hypot(rx * s, rz * c) * k;
  return [s * k * (rx + off * rx * k / l), y, -c * k * (rz + off * rz * k / l) - 0.01 * bell(y - 0.55, 0.12)];
}
export const torsoW = (p) => {
  const y = p[1], a = ss(0.5, 0.68, y), b = ss(0.68, 0.86, y), leg = (1 - ss(0.4, 0.53, y)) * 0.34 * ss(0.02, 0.1, Math.abs(p[0]));
  const w = [[B.hips, (1 - a) * (1 - leg)], [B.spine, a * (1 - b)], [B.chest, b]];
  if (leg > 0) w.push([p[0] < 0 ? B.thighL : B.thighR, (1 - a) * leg]);
  return w;
};

function jacket(m, hi) {
  const nu = hi ? 40 : 20, ys = quiltSamples(TQ, hi ? F_HI : F_LO);
  m.surf((u, v) => torso(u * TAU, v), { nu, vs: ys, pal: PAL.JACKET, mat: MAT.PUFFER, w: torsoW, uv: (u, v) => [u * 9, quilt(TQ, Math.min(v, TQ[5] - 1e-5))[1]], out: [0, 0.7, 0] });
  // 领口与下摆罗纹
  m.surf((u, v) => torso(u * TAU, Math.min(0.945 + 0.085 * v, 1.03), 0.012 * Math.sin(v * Math.PI)), { nu: hi ? 28 : 14, nv: hi ? 4 : 2, pal: PAL.JACKET2, mat: MAT.KNIT, w: () => [[B.chest, 1]], uv: [6, 0.6], out: [0, 0.98, 0] });
  m.surf((u, v) => torso(u * TAU, mix(0.388, 0.437, Math.min(1, v)), 0.012 + 0.008 * Math.sin(Math.min(1, v) * Math.PI) - (v < 0.02 ? 0.05 : 0) - (v > 1 ? 0.03 : 0)), { nu, vs: hi ? [0, 0.04, 0.2, 0.5, 0.8, 1, 1.01] : [0, 0.1, 0.5, 1, 1.01], pal: PAL.JACKET2, mat: MAT.KNIT, w: torsoW, uv: [11, 0.5], out: [0, 0.41, 0] });
  // 门襟与按扣
  m.surf((u, v) => { const y = mix(0.4, 0.985, v), x = (u - 0.5) * 2, e = 1 - Math.pow(Math.abs(x), 4); return torso(x * 0.085, y, (hi ? -0.01 : -0.002) + 0.016 * e + 0.004 * (1 - Math.abs(x))); }, { nu: hi ? 6 : 3, vs: hi ? seq(26) : seq(14), pal: PAL.JACKET2, mat: MAT.FELT, w: torsoW, uv: [0.3, 5], out: [0, 0.7, 0.3] });
  if (hi) for (const y of [0.49, 0.6, 0.715, 0.82]) { const c = torso(0, y, 0.022); m.surf((u, v) => { const a = u * TAU, b = v * Math.PI / 2; return [c[0] + Math.cos(a) * Math.cos(b) * 0.0145, c[1] + Math.sin(a) * Math.cos(b) * 0.0145, c[2] - Math.sin(b) * 0.01]; }, { nu: 10, nv: 3, pal: PAL.GOLD, mat: MAT.METAL, w: () => torsoW(c), out: [c[0], c[1], c[2] + 0.03] }); }
  // 口袋袋盖
  for (const s of [-1, 1]) m.surf((u, v) => { const x = u * 2 - 1, y = v * 2 - 1, e = Math.max(0, 1 - Math.pow(Math.abs(x), 5)) * Math.max(0, 1 - Math.pow(Math.abs(y), 5)); return torso(s * (0.86 + x * 0.25), 0.578 + y * 0.036 - 0.008 * (1 - x * x), (hi ? -0.004 : 0.004) + 0.024 * Math.pow(e, 0.4)); }, { nu: hi ? 8 : 4, nv: hi ? 6 : 3, pal: PAL.JACKET2, mat: MAT.PUFFER, w: torsoW, uv: (u, v) => [u * 1.6, 0.15 + v * 0.7], out: [0, 0.578, 0] });
}

// ---------- 手臂（在“臂空间”建模：原点在肩，沿 -Y 伸出，-Z 为拇指方向），再转到绑定姿势 ----------
const SQ = [-0.035, 0.05, 0.123, 0.195, 0.262, 0.328];
export const SR = curve([[-0.1, 0.02], [-0.085, 0.055], [-0.05, 0.082], [0, 0.092], [0.1, 0.088], [0.195, 0.081], [0.28, 0.076], [0.33, 0.068], [0.37, 0.06]]);
export const armXf = xform(SHOULDER, [0, 0, ARM.ang]);
const L = ARM.up + ARM.fore;
export const armW = (up, fo, ha) => (p) => { const s = -p[1], e = ss(ARM.up - 0.06, ARM.up + 0.06, s), h = ss(L - 0.03, L + 0.03, s); return [[up, 1 - e], [fo, e * (1 - h)], [ha, h]]; };
export const armBones = armW(B.armR, B.foreR, B.handR);
function sleeveR(hi) {
  const m = new Mesh(), w = armBones;
  const vs = [-0.095, -0.075, ...quiltSamples(SQ, hi ? [0, 0.06, 0.2, 0.5, 0.8, 0.94] : [0, 0.2, 0.5, 0.8])];
  m.surf((u, v) => { const [p] = quilt(SQ, v), r = SR(v) + p * 0.016 - 0.006, a = u * TAU; return [Math.sin(a) * r, -v, -Math.cos(a) * r * 1.02]; }, { nu: hi ? 22 : 12, vs, pal: PAL.JACKET, mat: MAT.PUFFER, w, uv: (u, v) => [u * 4, v < SQ[0] ? 0.5 : quilt(SQ, Math.min(v, SQ[5] - 1e-5))[1]], out: [0, -0.1, 0] });
  return m;
}
function gloveR(hi) {
  const m = new Mesh();
  // 毛绒手套口
  m.surf((u, v) => { const a = u * TAU, r = v < 0 || v > 1 ? 0.034 : 0.058 + 0.016 * Math.pow(Math.sin(Math.PI * clamp(v, 0.02, 0.98)), 0.5) + (hi ? 0.0025 * noise(Math.sin(a) * 9, v * 5, Math.cos(a) * 9) : 0); return [Math.sin(a) * r, -mix(0.322, 0.39, clamp(v)), -Math.cos(a) * r]; }, { nu: hi ? 20 : 10, vs: hi ? [-0.01, 0, 0.08, 0.3, 0.6, 0.9, 1, 1.01] : [-0.01, 0, 0.3, 0.8, 1, 1.01], pal: PAL.HATTRIM, mat: MAT.FUR, w: () => [[B.handR, 1]], uv: [3, 0.5], out: [0, -0.35, 0] });
  // 连指手套
  const y0 = -L;
  const f = (x, y, z) => { y -= y0; let d = S.ell(x, y, z, [0, -0.066, 0.004], [0.047, 0.08, 0.06]); d = S.un(d, S.cap(x, y, z, [-0.004, -0.03, -0.03], [-0.012, -0.066, -0.074], 0.026, 0.022), 0.022); return S.un(d, S.cap(x, y, z, [0, 0.02, 0], [0, -0.03, 0], 0.045), 0.03); };
  m.sdf(f, { min: [-0.075, y0 - 0.165, -0.115], max: [0.075, y0 + 0.085, 0.085], res: hi ? 0.0175 : 0.028, pal: PAL.MITT, mat: MAT.KNIT, w: () => [[B.handR, 1]], uv: (u, v, p) => [p[2] * 9, p[1] * 9] });
  return m;
}
const mirrorBone = { [B.wingR]: B.wingL, [B.armR]: B.armL, [B.foreR]: B.foreL, [B.handR]: B.handL, [B.thighR]: B.thighL, [B.shinR]: B.shinL, [B.footR]: B.footL, [B.hairR]: B.hairL, [B.hatB]: B.hatA };
export const mirrorMap = (b) => mirrorBone[b] ?? b;
export const MIR = xform([0, 0, 0], [0, 0, 0], [-1, 1, 1]);
/** 把右侧部件放到绑定姿势并镜像出左侧 */
export const bothArms = (m, a) => { m.append(a, armXf); m.append(a, (p, n) => { [p, n] = armXf(p, n); return MIR(p, n); }, { map: mirrorMap }); };
export const bothSides = (m, a) => { m.append(a); m.append(a, MIR, { map: mirrorMap }); };

// ---------- 腿 ----------
function pantsR(hi) {
  const m = new Mesh(), X = LEG.x;
  const R = curve([[0.1, 0.05], [0.14, 0.058], [0.2, 0.074], [0.26, 0.092], [0.33, 0.096], [0.42, 0.1], [0.5, 0.1], [0.56, 0.08]]);
  const w = (p) => { const y = p[1], h = ss(LEG.hip + 0.03, LEG.hip - 0.05, y), k = ss(LEG.hip - LEG.up + 0.055, LEG.hip - LEG.up - 0.055, y); return [[B.hips, 1 - h], [B.thighR, h * (1 - k)], [B.shinR, h * k]]; };
  m.surf((u, v) => { const a = u * TAU, y = mix(0.12, 0.55, v), fold = (0.0075 * Math.sin(y * 105 + Math.sin(a) * 1.1) * (1 - ss(0.22, 0.36, y)) + 0.003 * Math.sin(y * 60 + a * 2)) * ss(0.11, 0.15, y), r = R(y) + fold; return [X - 0.006 * ss(0.3, 0.5, y) + Math.sin(a) * r, y, -Math.cos(a) * r * 1.02]; }, { nu: hi ? 18 : 10, nv: hi ? 16 : 7, pal: PAL.PANTS, mat: MAT.CANVAS, w, uv: [3, 3], out: [X, 0.3, 0] });
  return m;
}
export const footW = (p) => { const k = 0.8 * ss(0.095, 0.185, p[1]); return [[B.footR, 1 - k], [B.shinR, k]]; };
/** 鞋底 */
export function sole(m, hi) {
  const X = LEG.x, fw = footW;
  m.surf((u, v) => { const a = u * TAU, s = Math.sin(a), c = Math.cos(a), r = 0.066 + 0.008 * Math.sin(Math.PI * clamp(v, 0.05, 1)) - (v < 0.02 ? 0.012 : 0) - (v > 1 ? 0.03 : 0), zc = c > 0 ? -0.09 : 0.04; const hx = r * 1.07 * Math.sign(s) * Math.pow(Math.abs(s), 0.82); return [X + hx, mix(0.002, 0.034, Math.min(1, v)), zc - c * r * (c > 0 ? 1.04 : 0.95)]; }, { nu: hi ? 24 : 12, vs: hi ? [0, 0.12, 0.5, 0.88, 1, 1.01] : [0, 0.5, 1, 1.01], pal: PAL.LEATHER, mat: MAT.LEATHER, w: fw, uv: [4, 0.3], out: [X, 0.018, -0.02] });
}
/** 毛绒靴口 */
export function bootCuff(m, hi, pal = PAL.BOOTCUFF, y0 = 0.186) {
  const X = LEG.x, fw = footW;
  m.surf((u, v) => { const a = u * TAU, b = v * TAU, n = hi ? 0.006 * noise(Math.sin(a) * 6, Math.cos(a) * 6 + 3, v * 7) : 0, r = 0.031 + n; const R0 = hi ? 0.071 : 0.076; return [X + Math.sin(a) * (R0 + Math.cos(b) * r), y0 + Math.sin(b) * r * 1.08, 0.004 - Math.cos(a) * (R0 + Math.cos(b) * r)]; }, { nu: hi ? 24 : 12, nv: hi ? 9 : 5, pal, mat: MAT.FUR, w: fw, uv: [4, 1.4], out: [X, 0.182, 0.004] });
}
/** 靴子 */
function bootR(hi) {
  const m = new Mesh(), X = LEG.x, fw = footW, res = hi ? 0.0195 : 0.027;
  const foot = (x, y, z, e) => S.cap((x - X) / 1.06, y, z, [0, 0.064, -0.09], [0, 0.064, 0.04], 0.064 + e, 0.058 + e);
  m.sdf((x, y, z) => { const d = S.un(foot(x, y, z, 0), S.cap(x - X, y, z, [0, 0.09, 0.022], [0, 0.165, 0.006], 0.064, 0.07), 0.05); return S.sub(d, y - 0.018, 0.01); }, { min: [X - 0.1, -0.02, -0.19], max: [X + 0.1, 0.26, 0.14], res, pal: PAL.BOOT, mat: MAT.LEATHER, w: fw, uv: (u, v, p) => [p[2] * 7 + p[0] * 4, p[1] * 7] });
  sole(m, hi); bootCuff(m, hi);
  // 靴带扣
  if (hi) m.surf((u, v) => { const a = (u - 0.5) * 3.6, x = v * 2 - 1, r = 0.0735 + 0.006 * (1 - x ** 4); return [X + Math.sin(a) * r, 0.118 + x * 0.011 - 0.012 * Math.cos(a), 0.006 - Math.cos(a) * r * 1.02]; }, { nu: 14, nv: 3, pal: PAL.ACCENT, mat: MAT.LEATHER, w: fw, uv: [3, 0.2], out: [X, 0.118, 0.006] });
  return m;
}

// ---------- 头 ----------
const HR = [0.262, 0.236, 0.243];
export function headP(th, ph, off = 0) { // th：0 正面；ph：-π/2 下 .. π/2 上
  const c = Math.cos(ph), dx = Math.sin(th) * c, dy = Math.sin(ph), dz = -Math.cos(th) * c;
  const jaw = 1 + 0.045 * bell(dy + 0.32, 0.28) - 0.05 * ss(0.35, 1, -dy);           // 两腮鼓、下巴收
  let r = 1 / Math.sqrt((dx / HR[0]) ** 2 + (dy / HR[1]) ** 2 + (dz / HR[2]) ** 2) * jaw;
  const x = dx * r, y = dy * r;
  if (dz < 0) {
    r += 0.0115 * bell(Math.hypot(Math.abs(x) - 0.128, (y + 0.075) * 1.1), 0.05);       // 脸蛋
    r -= 0.006 * bell(Math.hypot((Math.abs(x) - 0.088) * 0.9, y + 0.012), 0.032);        // 眼窝
    r += 0.026 * bell(Math.hypot(x, (y + 0.043) * 1.08), 0.0185);                        // 圆鼻头
    r += 0.003 * bell(Math.hypot(x * 0.55, y + 0.11), 0.018);
  }
  return [HEAD[0] + dx * (r + off), HEAD[1] + dy * (r + off), HEAD[2] + dz * (r + off)];
}
export const headW = () => [[B.head, 1]];
function head(m, hi) {
  const n = hi ? 40 : 20, A = 0.62, us = seq(n).map((s) => s - (A * Math.sin(TAU * s)) / TAU);
  const phs = hi ? [-1.57, -1.2, -0.92, -0.72, -0.57, -0.46, -0.37, -0.3, -0.24, -0.185, -0.13, -0.07, 0, 0.09, 0.19, 0.3, 0.45, 0.7, 1.1, 1.57] : [-1.57, -1, -0.62, -0.4, -0.26, -0.18, -0.08, 0.08, 0.28, 0.6, 1.57];
  m.surf((u, v) => headP(u * TAU, v), { us, vs: phs, pal: PAL.SKIN, mat: MAT.FACE, w: headW, out: HEAD, uv: (u, v, p) => (p[2] < HEAD[2] - 0.02 ? [p[0] - HEAD[0], p[1] - HEAD[1]] : [p[0] < 0 ? -0.5 : 0.5, p[1] - HEAD[1]]) });
}

// ---------- 围巾 ----------
function scarf(m, hi) {
  const nu = hi ? 34 : 16, nv = hi ? 10 : 6, w = () => [[B.chest, 0.6], [B.neck, 0.4]];
  const loop = (R, y, tilt, a, b, ph) => (u, v) => {
    const th = u * TAU, q = v * TAU, wob = 0.006 * Math.sin(th * 3 + ph) + 0.004 * Math.sin(th * 5 + ph * 2);
    const fold = 1 + 0.1 * Math.cos(q * 3 + th * 2 + ph), ra = a * fold, rb = b * fold, cr = Math.cos(q) * rb, cy = Math.sin(q) * ra;
    const r = R + wob + cr - cy * 0.25; return [Math.sin(th) * r * 1.06, y + tilt * Math.cos(th) + cy + wob, -Math.cos(th) * r * 0.98 + 0.002];
  };
  m.surf(loop(0.158, 1.022, -0.02, 0.047, 0.04, 0.4), { nu, nv, pal: PAL.SCARF, mat: MAT.KNIT, w, uv: [9, 1.6], flag: 1, out: [0, 1.02, 0] });
  m.surf(loop(0.15, 1.072, -0.006, 0.041, 0.043, 2.2), { nu, nv, pal: PAL.SCARF, mat: MAT.KNIT, w, uv: [9, 1.6], flag: 1, out: [0, 1.07, 0] });
  // 结
  const K = [-0.125, 1.035, 0.142];
  m.surf((u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI, c = Math.cos(b); return [K[0] + Math.sin(a) * c * 0.043, K[1] + Math.sin(b) * 0.05, K[2] - Math.cos(a) * c * 0.04]; }, { nu: hi ? 12 : 7, nv: hi ? 8 : 5, pal: PAL.SCARF, mat: MAT.KNIT, w: () => [[B.chest, 1]], uv: [2, 1], out: K });
  // 飘尾：带厚度的长条，末端流苏
  const tail = (P, bones, wd, th, nrm) => {
    const c = curve(P.map((p, j) => [j, ...p])), pt = (t) => c(clamp(t) * (P.length - 1));
    const ws = (t) => { const k = clamp(t) * bones.length - 0.5, i = Math.floor(k), f = ss(0, 1, k - i); return [[bones[clamp(i, 0, bones.length - 1)], 1 - f], [bones[clamp(i + 1, 0, bones.length - 1)], f]]; };
    const sec = (u) => { const a = u * TAU, s = Math.sin(a), k = Math.cos(a); return [Math.sign(s) * Math.pow(Math.abs(s), 0.55), Math.sign(k) * Math.pow(Math.abs(k), 0.9)]; };
    const N = V.norm(nrm);
    m.surf((u, v) => { const p = pt(v), T = V.norm(V.sub(pt(v + 0.02), pt(v - 0.02))), W = V.norm(V.cross(T, N)), n = V.cross(W, T), [a, b] = sec(u), k = wd * (0.62 + 0.38 * ss(0, 0.35, v)), e = v > 0.999 || v < 0.001 ? 0.35 : 1; return V.add(p, V.add(V.mul(W, a * k), V.mul(n, b * th * e))); },
      { nu: hi ? 12 : 6, vs: hi ? [...seq(11).map((v) => v * 0.985), 1] : seq(5), pal: PAL.SCARF, mat: MAT.KNIT, flag: 2, w: (p, u, v) => ws(v), uv: (u, v) => [Math.sin(u * TAU) * 0.8, v * 3], out: pt(0.5) });
    if (hi) { const e = pt(1), T = V.norm(V.sub(pt(1), pt(0.95))), W = V.norm(V.cross(T, N)); for (let i = 0; i < 5; i++) { const o = V.add(e, V.mul(W, (i / 2 - 1) * wd * 0.82)); m.surf((u, v) => { const a = u * TAU, r = 0.0085 * (0.7 + 0.6 * v) * (v > 0.99 ? 0.3 : 1); return V.add(V.add(o, V.mul(T, v * 0.042 - 0.006)), V.add(V.mul(W, Math.sin(a) * r), V.mul(N, Math.cos(a) * r))); }, { nu: 5, vs: [0, 0.6, 1], pal: PAL.SCARF2, mat: MAT.KNIT, w: () => [[bones[bones.length - 1], 1]], uv: [0.3, 0.4], out: V.add(o, V.mul(T, 0.02)) }); } }
  };
  tail([[-0.12, 1.03, 0.15], [-0.165, 0.93, 0.205], [-0.19, 0.82, 0.228], [-0.2, 0.7, 0.235]], [B.tailA1, B.tailA2, B.tailA3], 0.05, 0.012, [-0.35, 0.15, 1]);
  tail([[0.035, 1.02, -0.155], [0.05, 0.93, -0.215], [0.06, 0.83, -0.228], [0.066, 0.76, -0.236]], [B.tailB1, B.tailB2], 0.045, 0.012, [0.12, 0.2, -1]);
}

// ---------- 背包 ----------
export const BAGC = [0, 0.262];
export function bag(m, hi, sack = false) {
  const w = () => [[B.bag, 1]], ZC = sack ? 0.285 : BAGC[1], kx = sack ? 1.24 : 1, kz = sack ? 1.3 : 1;
  const R = sack ? curve([[0.5, 0.07, 0.045], [0.515, 0.115, 0.08], [0.56, 0.158, 0.115], [0.64, 0.182, 0.13], [0.72, 0.178, 0.127], [0.8, 0.15, 0.108], [0.862, 0.108, 0.08], [0.88, 0.13, 0.096], [0.905, 0.158, 0.114]]) : curve([[0.572, 0.06, 0.035], [0.585, 0.1, 0.06], [0.62, 0.13, 0.082], [0.7, 0.145, 0.095], [0.78, 0.143, 0.094], [0.845, 0.128, 0.082], [0.862, 0.118, 0.074], [0.88, 0.124, 0.08], [0.905, 0.132, 0.086]]);
  const P = (u, y, off = 0) => { const a = u * TAU, s = Math.sin(a), c = Math.cos(a), k = Math.pow(Math.abs(s) ** 2.7 + Math.abs(c) ** 2.7, -1 / 2.7), [rx, rz] = R(y), wr = 0.004 * noise(s * 3, y * 18, c * 3) + (sack ? 0.007 : 0.0035) * Math.sin(a * 11) * bell(y - 0.862, sack ? 0.05 : 0.022); return [s * k * (rx + off + wr), y, ZC - c * k * (rz + off + wr)]; };
  const ys = sack ? (hi ? [0.5, 0.515, 0.535, 0.56, 0.6, 0.64, 0.69, 0.74, 0.79, 0.83, 0.85, 0.862, 0.874, 0.888, 0.905] : [0.5, 0.54, 0.64, 0.76, 0.862, 0.905]) : hi ? [0.572, 0.585, 0.61, 0.65, 0.7, 0.75, 0.8, 0.835, 0.853, 0.862, 0.872, 0.888, 0.905] : [0.572, 0.6, 0.7, 0.8, 0.862, 0.905];
  m.surf((u, y) => P(u, y), { nu: hi ? 30 : 14, vs: ys, pal: PAL.BAG, mat: MAT.CANVAS, w, uv: (u, y) => [u * 7, y * 9], out: [0, 0.75, ZC] });
  m.surf((u, v) => { const a = v * TAU, r = 0.0145, p = P(u, 0.905, Math.cos(a) * r); p[1] += Math.sin(a) * r; return p; }, { nu: hi ? 30 : 14, nv: hi ? 7 : 4, pal: PAL.BAG, mat: MAT.CANVAS, w, uv: [7, 0.4], out: [0, 0.905, ZC] });
  m.surf((u, v) => { const p = P(u, 0.895, -0.004); return V.lerp([0, 0.862, ZC], p, v); }, { nu: hi ? 20 : 10, nv: 1, pal: PAL.LEATHER, mat: MAT.CANVAS, w, uv: [3, 1], out: [0, 0.6, ZC] });
  // 抽绳
  m.surf((u, v) => { const a = v * TAU, r = sack ? 0.015 : 0.0075, p = P(u, 0.862, 0.002 + Math.cos(a) * r); p[1] += Math.sin(a) * r; return p; }, { nu: hi ? 30 : 12, nv: hi ? 5 : 3, pal: sack ? PAL.GOLD : PAL.LEATHER, mat: sack ? MAT.KNIT : MAT.LEATHER, w, uv: [8, 0.2], out: [0, 0.862, ZC] });
  // 圆形徽章布贴
  const cy = sack ? 0.67 : 0.722; m.surf((u, v) => { const a = u * TAU, r = v * 0.068, p = [Math.sin(a) * r, cy + Math.cos(a) * r]; const e = v > 0.99 ? -0.004 : v > 0.9 ? 0.007 : 0.008; const uu = 0.5 - p[0] / (sack ? 0.18 : 0.145) / 5.2; const q = P(uu, p[1], e); return [p[0], p[1], q[2]]; }, { nu: hi ? 24 : 12, vs: hi ? [0, 0.35, 0.7, 0.9, 0.95, 1] : [0, 0.7, 1], pal: PAL.WHITE, mat: MAT.FELT, flag: 3, w, uv: (u, v) => [0.5 + Math.sin(u * TAU) * v * 0.5, 0.5 + Math.cos(u * TAU) * v * 0.5], out: [0, cy, 0] });
  // 铃铛
  if (hi && !sack) { const c = [0.142, 0.835, ZC + 0.03]; m.surf((u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI, r = 0.024 * (1 - 0.1 * bell(v - 0.45, 0.04)); return [c[0] + Math.sin(a) * Math.cos(b) * r, c[1] - 0.012 + Math.sin(b) * r, c[2] - Math.cos(a) * Math.cos(b) * r]; }, { nu: 12, vs: [0, 0.15, 0.3, 0.41, 0.45, 0.49, 0.65, 0.85, 1], pal: PAL.GOLD, mat: MAT.METAL, w, out: c }); }
  // 雪堆（骨骼 bagSnow 控制高度）
  m.surf((u, v) => { const a = u * TAU, s = Math.sin(a), c = Math.cos(a), k = Math.pow(Math.abs(s) ** 2.5 + Math.abs(c) ** 2.5, -1 / 2.5), q = v * Math.PI / 2, n = 1 + 0.1 * noise(s * v * 4, 2, c * v * 4 + 5) * Math.sin(v * 3); return [s * k * 0.112 * kx * Math.sin(q) * n, (sack ? 0.892 : 0.884) + (sack ? 0.125 : 0.085) * Math.cos(q) * (1 + 0.22 * noise(s * v * 3.2 + 9, 1, c * v * 3.2)), ZC - c * k * 0.068 * kz * Math.sin(q) * n]; }, { nu: hi ? 20 : 10, nv: hi ? 7 : 4, pal: PAL.SNOW, mat: MAT.SNOW, w: () => [[B.bagSnow, 1]], uv: [4, 1], out: [0, 0.85, ZC] });
  if (hi && !sack) for (const [x, y, z, r] of [[0.045, 0.95, 0.235, 0.034], [-0.05, 0.945, 0.275, 0.038], [0.012, 0.962, 0.29, 0.03]]) m.surf((u, v) => { const a = u * TAU, b = (v - 0.5) * Math.PI, R0 = r * (1 + 0.1 * noise(Math.sin(a) * 2 + x * 90, b * 2, Math.cos(a) * 2)); return [x + Math.sin(a) * Math.cos(b) * R0, y + Math.sin(b) * R0, z - Math.cos(a) * Math.cos(b) * R0]; }, { nu: 10, nv: 6, pal: PAL.SNOW, mat: MAT.SNOW, w: () => [[B.bagSnow, 1]], uv: [1.5, 1], out: [x, y, z] });
}
/** 背带 */
function straps(m, hi) {
  const path = curve([[0, 2.5, 0.88], [1, 2.35, 0.955], [2, 1.75, 0.992], [3, 1.1, 0.972], [4, 0.78, 0.9], [5, 0.72, 0.8], [6, 0.86, 0.7], [7, 1.3, 0.63], [8, 2.0, 0.61], [9, 2.75, 0.64]]);
  for (const s of [-1, 1]) m.surf((u, v) => {
    const t = v * 9, [th, y] = path(t), o = 0.012, p = torso(th, y, o), q = torso(...path(Math.min(9, t + 0.05)), o), q0 = torso(...path(Math.max(0, t - 0.05)), o), T = V.norm(V.sub(q, q0));
    const n = V.norm([p[0], 0.25 * ss(0.85, 1, y), p[2]]), W = V.norm(V.cross(T, n)), a = u * TAU, x = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.5), h = Math.cos(a);
    const r = V.add(p, V.add(V.mul(W, x * 0.03), V.mul(n, h * 0.009 + 0.006))); return [r[0] * s, r[1], r[2]];
  }, { nu: hi ? 8 : 4, nv: hi ? 30 : 13, pal: PAL.LEATHER, mat: MAT.CANVAS, w: torsoW, uv: [0.5, 9], out: [0, 0.8, 0] });
}

/** 公共身体，按可替换部位拆开 */
export function buildParts(hi) {
  const o = {}; for (const k of ['head', 'core', 'coat', 'scarf', 'straps', 'bag', 'boots']) o[k] = new Mesh();
  const m = o.core; head(o.head, hi); bothArms(m, gloveR(hi)); bothSides(m, pantsR(hi));
  m.surf((u, v) => { const th = u * TAU, b = (v - 0.5) * Math.PI; return [Math.sin(th) * Math.cos(b) * 0.182, 0.485 + Math.sin(b) * 0.095, -Math.cos(th) * Math.cos(b) * 0.158]; }, { nu: hi ? 20 : 12, nv: hi ? 7 : 4, pal: PAL.PANTS, mat: MAT.CANVAS, w: (p) => [[B.hips, 0.7], [B.thighL, 0.3 * ss(0.05, -0.05, p[0])], [B.thighR, 0.3 * ss(-0.05, 0.05, p[0])]], uv: [5, 2], out: [0, 0.485, 0] });
  jacket(o.coat, hi); bothArms(o.coat, sleeveR(hi)); scarf(o.scarf, hi); straps(o.straps, hi); bag(o.bag, hi); bothSides(o.boots, bootR(hi));
  return o;
}
