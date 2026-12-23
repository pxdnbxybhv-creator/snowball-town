// 第三人称越肩相机：视角、避障、准星取点、辅助瞄准、后坐与震屏。
import { PLAYER, armOf } from '../config.js';
import { clamp, damp, wrapAngle, lerp } from '../core/util.js';

const CAM = { cam: true }, SHOT = { shot: true };

export class CameraRig {
  constructor(camera, world, settings) {
    this.camera = camera; this.world = world; this.settings = settings;
    this.yaw = 0; this.pitch = 0; this.dist = 3.2; this.ads = 0; this.shake = 0; this.kick = 0; this.y = 0;
    this.baseFov = 62; this.aim = { x: 0, y: 0, z: 0, enemy: -1, dist: 0, blocked: false };
    this.assist = -1; this._t = 0;
  }

  reset(p) { this.yaw = p.yaw; this.pitch = -0.04; this.dist = 3.2; this.y = p.y; this.kick = 0; this.shake = 0; }
  addShake(a) { this.shake = Math.min(1, this.shake + a * this.settings.shake); }
  recoil(slot) { this.kick += [0.004, 0.009, 0.0065, 0.035, 0.012, 0.011][slot] ?? 0.005; }

  /** 应用视角输入；mode 非 kbm 时启用辅助瞄准 */
  look(dx, dy, dt, match, me, mode, moving) {
    let slow = 1; this.assist = -1;
    if (mode !== 'kbm' && this.settings.aimAssist && me.alive) {
      let best = 0.16, tgt = null, ty = 0, tp = 0;
      const cx = this.camera.position.x, cy = this.camera.position.y, cz = this.camera.position.z;
      for (const o of match.players) {
        if (!o.alive || !match.isEnemy(me, o)) continue;
        const x = o.rx - cx, y = o.ry + 0.95 - cy, z = o.rz - cz, d = Math.hypot(x, z);
        if (d > 48 || d < 1) continue;
        const ey = wrapAngle(Math.atan2(-x, -z) - this.yaw), ep = Math.atan2(y, d) - this.pitch;
        const a = Math.hypot(ey, ep * 0.8) - Math.min(0.1, 0.35 / d);
        if (a < best && this.world.clear(cx, cy, cz, o.rx, o.ry + 1, o.rz)) { best = a; tgt = o; ty = ey; tp = ep; }
      }
      if (tgt) {
        this.assist = tgt.id;
        const s = 1 - clamp(best, 0, 0.16) / 0.16;
        slow = 1 - 0.45 * s;
        if (moving || Math.abs(dx) + Math.abs(dy) > 1e-4 || me.cmd.fire) { const k = (me.cmd.fire ? 5 : 2.2) * s * dt; this.yaw += clamp(ty * k, -0.03, 0.03); this.pitch += clamp(tp * k * 0.8, -0.02, 0.02); }
      }
    }
    const z = lerp(1, 0.62, this.ads) * slow;
    this.yaw = wrapAngle(this.yaw + dx * z); this.pitch = clamp(this.pitch + dy * z, -1.1, 1.0);
  }

  /** 每帧更新相机位置并计算准星指向 */
  update(dt, match, me, ads) {
    const cam = this.camera; this._t += dt;
    this.ads = damp(this.ads, ads ? 1 : 0, 14, dt);
    this.kick = damp(this.kick, 0, 9, dt); this.shake = Math.max(0, this.shake - dt * 1.9);
    this.y = Math.abs(me.ry - this.y) > 2 ? me.ry : damp(this.y, me.ry, 18, dt);
    const pitch = this.pitch + this.kick, s = Math.sin(this.yaw), k = Math.cos(this.yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const fx = -s * cp, fy = sp, fz = -k * cp;
    const px = me.rx, py = this.y + 1.45 + (sp < 0 ? 0 : -sp * 0.25), pz = me.rz;
    // 肩部横移（避墙）
    let side = lerp(0.62, 0.52, this.ads);
    const hs = this.world.raycast(px, py, pz, k, 0, -s, side + 0.22, CAM); if (hs) side = Math.max(0, hs.t - 0.22);
    const ox = px + k * side, oz = pz - s * side;
    const want = lerp(3.3, 2.15, this.ads);
    let d = want;
    for (const [u, v] of [[0, 0], [0.18, 0], [-0.18, 0], [0, 0.16], [0, -0.16]]) {
      const h = this.world.raycast(ox + k * u, py + v, oz - s * u, -fx, -fy, -fz, want + 0.25, CAM);
      if (h) d = Math.min(d, Math.max(0.35, h.t - 0.25));
    }
    this.dist = d < this.dist ? damp(this.dist, d, 30, dt) : damp(this.dist, d, 6, dt);
    if (this.dist > d + 0.4) this.dist = d;
    const D = this.dist;
    cam.position.set(ox - fx * D, Math.max(py - fy * D, this.world.heightAt(ox - fx * D, oz - fz * D) + 0.22), oz - fz * D);
    cam.rotation.set(pitch, this.yaw, 0, 'YXZ');
    if (this.shake > 0.001) {
      const q = this.shake * this.shake, t = this._t * 34;
      cam.rotation.x += Math.sin(t * 1.1) * 0.022 * q; cam.rotation.y += Math.sin(t * 1.37 + 1) * 0.02 * q; cam.rotation.z += Math.sin(t * 0.93 + 2) * 0.03 * q;
    }
    const fov = lerp(this.baseFov, 46, this.ads);
    if (Math.abs(cam.fov - fov) > 0.01) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    this._aim(match, me, fx, fy, fz);
  }

  _aim(match, me, fx, fy, fz) {
    const c = this.camera.position, A = this.aim, skip = Math.max(0, (me.rx - c.x) * fx + (me.ry + 1.2 - c.y) * fy + (me.rz - c.z) * fz) + 0.35;
    const ox = c.x + fx * skip, oy = c.y + fy * skip, oz = c.z + fz * skip;
    const h = this.world.raycast(ox, oy, oz, fx, fy, fz, 95, SHOT); let t = h ? h.t : 70; A.enemy = -1;
    for (const o of match.players) {
      if (o === me || !o.alive || !match.isEnemy(me, o)) continue;
      // 近似：点到射线距离
      const x = o.x - ox, y = o.y + PLAYER.height / 2 - oy, z = o.z - oz, q = x * fx + y * fy + z * fz; if (q < 0 || q > t) continue;
      const ex = x - fx * q, ey = y - fy * q, ez = z - fz * q;
      if (Math.hypot(ex, ez) < PLAYER.radius + 0.05 && Math.abs(ey) < PLAYER.height / 2 + 0.05) { t = q; A.enemy = o.id; }
    }
    A.x = ox + fx * t; A.y = oy + fy * t; A.z = oz + fz * t; A.dist = t + skip;
    // 枪口被近处遮挡提示
    const m = match.muzzle(me, this._m || (this._m = {})), dx = A.x - m.x, dy = A.y - m.y, dz = A.z - m.z, l = Math.hypot(dx, dy, dz);
    A.blocked = l > 1.5 && me.slot > 0 && !armOf(me.slot).melee && !!this.world.raycast(m.x, m.y, m.z, dx / l, dy / l, dz / l, l - 0.6, SHOT);
  }

  /** 倒下时：绕着原地的雪人缓慢环视，并看向击倒者 */
  death(dt, x, y, z, killer) {
    const cam = this.camera; this._t += dt; this.shake = 0; this.kick = 0; this.ads = 0;
    if (killer) { const want = Math.atan2(x - killer.rx, z - killer.rz); this.yaw = wrapAngle(this.yaw + wrapAngle(want - this.yaw) * (1 - Math.exp(-1.6 * dt))); } else this.yaw += dt * 0.25;
    this.pitch = damp(this.pitch, -0.3, 3, dt);
    const cp = Math.cos(this.pitch), fx = -Math.sin(this.yaw) * cp, fy = Math.sin(this.pitch), fz = -Math.cos(this.yaw) * cp, oy = y + 1.3;
    const h = this.world.raycast(x, oy, z, -fx, -fy, -fz, 5, CAM), d = h ? Math.max(0.8, h.t - 0.3) : 4.7;
    this.dist = damp(this.dist, d, 5, dt); if (this.dist > d) this.dist = d;
    cam.position.set(x - fx * this.dist, oy - fy * this.dist, z - fz * this.dist);
    cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    if (cam.fov !== this.baseFov) { cam.fov = damp(cam.fov, this.baseFov, 8, dt); cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
  }
}
