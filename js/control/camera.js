// 第三人称越肩相机：视角、避障、准星取点、辅助瞄准、后坐与震屏。
// 高位视角（high）：镜头升到身后高处俯看，身后几米也在画面里；准星离开画面中心，上下拖动改变瞄多远（reach，米）。
import * as THREE from '../../vendor/three.module.js';
import { PLAYER, armOf } from '../config.js';
import { clamp, damp, wrapAngle, lerp } from '../core/util.js';

const CAM = { cam: true }, SHOT = { shot: true };
/** 高位视角：h 高、back 后退（米）；tilt 角色在画面中心下方的角度；top 准星最多高出画面中心的角度；els 被房子挡住时依次改用的更陡仰角 */
const HI = { h: 10.4, back: 9.6, tilt: 0.02, top: 0.42, els: [0, 0.16, 0.3, 0.44], near: 2.4, far: 46, fov: 60, ads: 50 };
const HI_E = Math.atan2(HI.h, HI.back), HI_L = Math.hypot(HI.h, HI.back), ease = (t) => t * t * (3 - 2 * t);

/** 正在操作炮塔或站在指挥位上 */
const seated = (p) => !!p.sg && (p.sg.gun >= 0 || p.sg.helm);

export class CameraRig {
  constructor(camera, world, settings) {
    this.camera = camera; this.world = world; this.settings = settings;
    this.yaw = 0; this.pitch = 0; this.dist = 3.2; this.ads = 0; this.shake = 0; this.kick = 0; this.y = 0;
    this.baseFov = 62; this.aim = { x: 0, y: 0, z: 0, enemy: -1, dist: 0, blocked: false, sx: 0, sy: 0 }; this._v = new THREE.Vector3();
    this.assist = -1; this._t = 0;
    this.want = this.high = !!settings.highView; this.roof = 0;   // want：玩家的选择；high：实际状态，站在棚子或拱门下面时暂时回到近镜头
    this.hi = this.high ? 1 : 0; this.reach = 12; this.el = HI_E; this.hd = HI_L; this.ap = -0.5; this.facing = 0; this.seen = 3.2; this.up = 0;   // up：无尽抵御里上了炮塔或指挥位，镜头抬高拉远
  }

  reset(p) { this.yaw = p.yaw; this.pitch = -0.04; this.dist = 3.2; this.y = p.y; this.kick = 0; this.shake = 0; this.high = this.want; this.roof = 0; this.hi = this.high ? 1 : 0; this.reach = 12; this.el = HI_E; this.hd = HI_L; }
  /** 切换高位视角，尽量保持正在瞄的那个点不变 */
  setHigh(on, me) { this.want = on; this.roof = 0; this._flip(on, me); }
  _flip(on, me) {
    if (on === this.high) return; const A = this.aim, r = Math.hypot(A.x - me.rx, A.z - me.rz); this.high = on;
    if (on) this.reach = clamp(r || 12, 5, 24); else this.pitch = clamp(Math.atan2(A.y - (me.ry + 1.45), Math.max(3, r)), -0.45, 0.35);
  }
  /** 准星转动 1 弧度，瞄准点前后移动多少米 */
  _span() { const b = HI.back + this.reach; return (HI.h * HI.h + b * b) / HI.h; }
  addShake(a) { this.shake = Math.min(1, this.shake + a * this.settings.shake); }
  recoil(slot) { this.kick += [0.004, 0.009, 0.0065, 0.035, 0.012, 0.011, 0.022][slot] ?? 0.005; }

  /** 应用视角输入；mode 非 kbm 时启用辅助瞄准 */
  look(dx, dy, dt, match, me, mode, moving) {
    let slow = 1; this.assist = -1;
    if (mode !== 'kbm' && this.settings.aimAssist && me.alive) {
      let best = 0.16, tgt = null, ty = 0, tp = 0;
      const look = this.high ? this.ap : this.pitch, cx = this.camera.position.x, cy = this.camera.position.y, cz = this.camera.position.z;
      for (const o of match.players) {
        if (!o.alive || !match.isEnemy(me, o)) continue;
        const x = o.rx - cx, y = o.ry + 0.95 - cy, z = o.rz - cz, d = Math.hypot(x, z);
        if (d > 48 || d < 1) continue;
        const ey = wrapAngle(Math.atan2(-x, -z) - this.yaw), ep = Math.atan2(y, d) - look;
        const a = Math.hypot(ey, ep * 0.8) - Math.min(0.1, 0.35 / d);
        if (a < best && this.world.clear(cx, cy, cz, o.rx, o.ry + 1, o.rz)) { best = a; tgt = o; ty = ey; tp = ep; }
      }
      if (match.siege) for (const q of match.siege.mobs.list) {   // 无尽抵御：对手是捣蛋鬼，不在玩家名单里
        if (!q.alive || q.rx === undefined) continue; const x = q.rx - cx, y = q.ry + q.hh * 0.6 - cy, z = q.rz - cz, d = Math.hypot(x, z); if (d > 48 || d < 1) continue;
        const ey = wrapAngle(Math.atan2(-x, -z) - this.yaw), ep = Math.atan2(y, d) - look, a = Math.hypot(ey, ep * 0.8) - Math.min(0.1, 0.35 / d); if (a < best && this.world.clear(cx, cy, cz, q.rx, q.ry + q.hh * 0.6, q.rz)) { best = a; tgt = q; ty = ey; tp = ep; }
      }
      if (tgt) {
        this.assist = tgt.T ? -1 : tgt.id;
        const s = 1 - clamp(best, 0, 0.16) / 0.16;
        slow = 1 - 0.45 * s;
        if (moving || Math.abs(dx) + Math.abs(dy) > 1e-4 || me.cmd.fire) { const k = (me.cmd.fire ? 5 : 2.2) * s * dt; this.yaw += clamp(ty * k, -0.03, 0.03); const v = clamp(tp * k * 0.8, -0.02, 0.02); if (this.high) this.reach += v * this._span(); else this.pitch += v; }
      }
    }
    const z = lerp(1, 0.62, this.ads) * slow;
    this.yaw = wrapAngle(this.yaw + dx * z);
    if (this.high) this.reach = clamp(this.reach + dy * z * this._span(), HI.near, HI.far); else this.pitch = clamp(this.pitch + dy * z, -1.1, 1.0);
  }

  /** 每帧更新相机位置并计算准星指向 */
  update(dt, match, me, ads) {
    const cam = this.camera; this._t += dt;
    this.ads = damp(this.ads, ads ? 1 : 0, 14, dt);
    this.kick = damp(this.kick, 0, 9, dt); this.shake = Math.max(0, this.shake - dt * 1.9);
    this.y = Math.abs(me.ry - this.y) > 2 ? me.ry : damp(this.y, me.ry, 18, dt);
    const pitch = this.pitch + this.kick, s = Math.sin(this.yaw), k = Math.cos(this.yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const fx = -s * cp, fy = sp, fz = -k * cp; this.up = damp(this.up, seated(me) ? 1 : 0, 8, dt); if (this.up < 0.002) this.up = 0;
    const px = me.rx, py = this.y + 1.45 + this.up * 1.3 + (sp < 0 ? 0 : -sp * 0.25), pz = me.rz;
    // 肩部横移（避墙）
    let side = lerp(0.62, 0.52, this.ads) * (1 - this.up * 0.9);
    const hs = this.world.raycast(px, py, pz, k, 0, -s, side + 0.22, CAM); if (hs) side = Math.max(0, hs.t - 0.22);
    const ox = px + k * side, oz = pz - s * side;
    const want = lerp(3.3, 2.15, this.ads) + this.up * 2.2;
    let d = want;
    for (const [u, v] of [[0, 0], [0.18, 0], [-0.18, 0], [0, 0.16], [0, -0.16]]) {
      const h = this.world.raycast(ox + k * u, py + v, oz - s * u, -fx, -fy, -fz, want + 0.25, CAM);
      if (h) d = Math.min(d, Math.max(0.35, h.t - 0.25));
    }
    this.dist = d < this.dist ? damp(this.dist, d, 30, dt) : damp(this.dist, d, 6, dt);
    if (this.dist > d + 0.4) this.dist = d;
    const D = this.dist;
    let cx = ox - fx * D, cy = Math.max(py - fy * D, this.world.heightAt(ox - fx * D, oz - fz * D) + 0.22), cz = oz - fz * D, cr = pitch, gx = 0, gy = 0, gz = 0;
    const H = this.want || this.hi > 0 ? this._high(dt, px, pz, s, k) : null;
    if (this.want) { this.roof = H.open === this.high ? 0 : this.roof + dt; if (this.roof > (this.high ? 0.2 : 0.4)) { this.roof = 0; this._flip(H.open, me); } }
    this.hi = damp(this.hi, this.high ? 1 : 0, 9, dt); if (Math.abs(this.hi - (this.high ? 1 : 0)) < 0.003) this.hi = this.high ? 1 : 0;
    if (this.hi > 0 || this.high) {
      const q = ease(this.hi); gx = px - s * this.reach; gz = pz - k * this.reach; gy = this.world.heightAt(gx, gz) + 0.05;
      this.ap = Math.atan2(gy - H.y, Math.hypot(gx - H.x, gz - H.z)); const hp = Math.max(HI.tilt - this.el, this.ap - HI.top) + this.kick;
      cx = lerp(cx, H.x, q); cy = lerp(cy, H.y, q); cz = lerp(cz, H.z, q); cr = lerp(cr, hp, q);
    }
    this.seen = lerp(D, HI_L, this.hi);
    cam.position.set(cx, cy, cz); cam.rotation.set(cr, this.yaw, 0, 'YXZ');
    if (this.shake > 0.001) {
      const q = this.shake * this.shake, t = this._t * 34;
      cam.rotation.x += Math.sin(t * 1.1) * 0.022 * q; cam.rotation.y += Math.sin(t * 1.37 + 1) * 0.02 * q; cam.rotation.z += Math.sin(t * 0.93 + 2) * 0.03 * q;
    }
    const fov = lerp(lerp(this.baseFov, 46, this.ads), lerp(HI.fov, HI.ads, this.ads), ease(this.hi));
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    if (this.high) { const dx = gx - cx, dy = gy - cy, dz = gz - cz, l = Math.hypot(dx, dy, dz) || 1; this._aim(match, me, dx / l, dy / l, dz / l, true); } else this._aim(match, me, fx, fy, fz, false);
  }

  /** 往 (dx,dy,dz) 看多远才被挡住；灯罩、招牌这类小东西不算 */
  _clear(x, y, z, dx, dy, dz, max) {
    let t = 0; for (let i = 0; i < 4; i++) { const h = this.world.raycast(x + dx * t, y + dy * t, z + dz * t, dx, dy, dz, max - t, CAM); if (!h) return max; const c = h.collider, w = c ? (c.type === 'cyl' ? c.r : Math.max(c.hx, c.hz)) : 9; if (w > 0.7) return t + h.t; t += h.t + w * 2 + 0.2; if (t >= max) return max; }
    return t;
  }

  /** 高位镜头的位置：正常在身后斜上方；身后有房子就抬得更陡。头顶有棚子时 open 为 false，位置保持不动，由 update 换回近镜头 */
  _high(dt, px, pz, s, k) {
    const o = this._h || (this._h = { x: 0, y: 0, z: 0 }), B = this.world.layout?.bounds, py = this.y + 1.1; let el = HI_E, best = -1, len = HI_L;
    for (const a of HI.els) {
      const e = HI_E + a, c = Math.cos(e), v = Math.sin(e), t = this._clear(px, py, pz, s * c, v, k * c, HI_L + 0.4), h = t < HI_L + 0.4, x = px + s * c * HI_L, z = pz + k * c * HI_L;
      const out = B ? Math.max(0, B.minX - x, x - B.maxX, B.minZ - z, z - B.maxZ) : 0, d = h ? Math.max(1.6, t - 0.4) : HI_L, score = d - out * 0.9; if (score > best + 0.3) { best = score; el = e; len = d; } if (!h && out <= 0) break;
    }
    o.open = len > 6.5; if (o.open || !this.high) { this.el = damp(this.el, el, 7, dt); this.hd = damp(this.hd, len, len < this.hd ? 14 : 4, dt); }
    const c = Math.cos(this.el) * this.hd; o.x = px + s * c; o.y = py + Math.sin(this.el) * this.hd; o.z = pz + k * c; return o;
  }

  /** 准星取点：沿 (fx,fy,fz) 从镜头出发，越过自己之后第一个碰到的东西；high 时准星不在画面中心，位置写进 sx、sy */
  _aim(match, me, fx, fy, fz, high) {
    const c = this.camera.position, A = this.aim, fh = Math.hypot(fx, fz) || 1;
    const skip = high ? Math.max(0, ((me.rx - c.x) * fx + (me.rz - c.z) * fz) / (fh * fh)) + 0.45 : Math.max(0, (me.rx - c.x) * fx + (me.ry + 1.2 - c.y) * fy + (me.rz - c.z) * fz) + 0.35, fat = high ? 0.25 : 0.05;
    const ox = c.x + fx * skip, oy = c.y + fy * skip, oz = c.z + fz * skip;
    const h = this.world.raycast(ox, oy, oz, fx, fy, fz, 95, SHOT); let t = h ? h.t : 70; A.enemy = -1;
    for (const o of match.players) {
      if (o === me || !o.alive || !match.isEnemy(me, o)) continue;
      // 近似：点到射线距离
      const x = o.x - ox, y = o.y + PLAYER.height / 2 - oy, z = o.z - oz, q = x * fx + y * fy + z * fz; if (q < 0 || q > t) continue;
      const ex = x - fx * q, ey = y - fy * q, ez = z - fz * q;
      if (Math.hypot(ex, ez) < PLAYER.radius + fat && Math.abs(ey) < PLAYER.height / 2 + 0.05) { t = q; A.enemy = o.id; }
    }
    A.foe = -1; if (match.siege) for (const o of match.siege.mobs.list) {
      if (!o.alive) continue; const x = o.x - ox, y = o.y + o.hh / 2 - oy, z = o.z - oz, q = x * fx + y * fy + z * fz; if (q < 0 || q > t) continue; const ex = x - fx * q, ey = y - fy * q, ez = z - fz * q;
      if (Math.hypot(ex, ez) < o.r + fat && Math.abs(ey) < o.hh / 2 + 0.05) { t = q; A.foe = o.id; }
    }
    A.x = ox + fx * t; A.y = oy + fy * t; A.z = oz + fz * t; A.dist = t + skip;
    if (high) {
      const v = this._v.set(A.x, A.y, A.z).project(this.camera); A.sx = v.x; A.sy = clamp(v.y, -0.95, 0.95);
      const w = armOf(me.slot); if (A.enemy < 0 && A.foe < 0 && !seated(me) && h && !h.collider && h.ny > 0.6 && (!w.splash || w.pierce)) A.y += 0.85;   // 子弹从准星那里齐胸飞过，不往地里钻
      this.facing = clamp(Math.atan2(A.y - (me.ry + 1.3), Math.max(1, Math.hypot(A.x - me.rx, A.z - me.rz))), -0.9, 0.9);
    } else { A.sx = A.sy = 0; this.facing = this.pitch; }
    // 枪口被近处遮挡提示
    const m = match.muzzle(me, this._m || (this._m = {})), dx = A.x - m.x, dy = A.y - m.y, dz = A.z - m.z, l = Math.hypot(dx, dy, dz);
    A.blocked = !seated(me) && l > 1.5 && me.slot > 0 && !armOf(me.slot).melee && !!this.world.raycast(m.x, m.y, m.z, dx / l, dy / l, dz / l, l - 0.6, SHOT);
  }

  /** 倒下时：绕着原地的雪人缓慢环视，并看向击倒者 */
  death(dt, x, y, z, killer) {
    const cam = this.camera; this._t += dt; this.shake = 0; this.kick = 0; this.ads = 0; if (this.hi > 0.5) { this.pitch = -0.85; this.dist = 5; } this.hi = 0; this.aim.sx = this.aim.sy = 0;
    if (killer) { const want = Math.atan2(x - killer.rx, z - killer.rz); this.yaw = wrapAngle(this.yaw + wrapAngle(want - this.yaw) * (1 - Math.exp(-1.6 * dt))); } else this.yaw += dt * 0.25;
    this.pitch = damp(this.pitch, -0.3, 3, dt);
    const cp = Math.cos(this.pitch), fx = -Math.sin(this.yaw) * cp, fy = Math.sin(this.pitch), fz = -Math.cos(this.yaw) * cp, oy = y + 1.3;
    const h = this.world.raycast(x, oy, z, -fx, -fy, -fz, 5, CAM), d = h ? Math.max(0.8, h.t - 0.3) : 4.7;
    this.dist = damp(this.dist, d, 5, dt); if (this.dist > d) this.dist = d;
    cam.position.set(x - fx * this.dist, oy - fy * this.dist, z - fz * this.dist);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    if (cam.fov !== this.baseFov) { cam.fov = damp(cam.fov, this.baseFov, 8, dt); cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(); this.seen = this.dist;
  }
}
