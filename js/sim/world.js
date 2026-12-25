// 碰撞世界：静态/动态碰撞体、射线、角色移动。纯 JS，不依赖 DOM 与 three，可在 Node 里运行。
//
// 碰撞体：
//   { type:'box', x, z, hx, hz, y0, y1, yaw?, mat?, noCam?, noShot?, noWalk?, id? }
//   { type:'cyl', x, z, r, y0, y1, mat?, noCam?, noShot?, noWalk?, id? }
// yaw 与 three 的 rotation.y 一致。mat: wood|stone|snow|metal|glass|foliage|cloth|ice

const CELL = 4;
const EPS = 1e-6;

export class World {
  /** @param {any} layout 见 docs/CONTRACT.md「地图数据」 */
  constructor(layout) {
    this.layout = layout;
    this.bounds = layout.bounds;
    this.colliders = [];
    this.grid = new Map();
    this._stamp = 0;
    this._near = [];
    this.flat = !layout.heightAt;
    for (const c of layout.colliders) this.add(c);
  }

  heightAt(x, z) { return this.flat ? 0 : this.layout.heightAt(x, z); }
  surfaceAt(x, z) { return this.layout.surfaceAt ? this.layout.surfaceAt(x, z) : 'snow'; }

  add(c) {
    c._s = 0;
    if (c.type === 'box') {
      const yaw = c.yaw || 0;
      c._c = Math.cos(yaw); c._sn = Math.sin(yaw);
      c._ex = Math.abs(c.hx * c._c) + Math.abs(c.hz * c._sn);
      c._ez = Math.abs(c.hx * c._sn) + Math.abs(c.hz * c._c);
    } else { c._ex = c._ez = c.r; }
    c._cells = [];
    const x0 = Math.floor((c.x - c._ex) / CELL), x1 = Math.floor((c.x + c._ex) / CELL);
    const z0 = Math.floor((c.z - c._ez) / CELL), z1 = Math.floor((c.z + c._ez) / CELL);
    for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) {
      const key = i * 4096 + k;
      let a = this.grid.get(key);
      if (!a) this.grid.set(key, a = []);
      a.push(c); c._cells.push(key);
    }
    this.colliders.push(c);
    return c;
  }

  /** 挪动或转动一个已经放进来的碰撞体 */
  shift(c, x, z, yaw) { this.remove(c); c.x = x; c.z = z; if (c.type === 'box') c.yaw = yaw; return this.add(c); }
  remove(c) {
    const i = this.colliders.indexOf(c);
    if (i < 0) return;
    this.colliders.splice(i, 1);
    for (const key of c._cells) {
      const a = this.grid.get(key), j = a.indexOf(c);
      if (j >= 0) a.splice(j, 1);
    }
  }

  /** 收集 (x,z) 周围 r 内可能相交的碰撞体；返回内部复用数组 */
  near(x, z, r) {
    const out = this._near; out.length = 0;
    const s = ++this._stamp;
    const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
    const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
    for (let i = x0; i <= x1; i++) for (let k = z0; k <= z1; k++) {
      const a = this.grid.get(i * 4096 + k);
      if (a) for (const c of a) if (c._s !== s) { c._s = s; out.push(c); }
    }
    return out;
  }

  /** (x,z) 处半径 r 的脚底支撑面高度：不高于 maxY 的最高表面 */
  floorAt(x, z, r, maxY) {
    let y = this.heightAt(x, z);
    for (const c of this.near(x, z, r)) {
      if (c.noWalk || c.y1 > maxY || c.y1 <= y) continue;
      if (this._overlap2(c, x, z, r)) y = c.y1;
    }
    return y;
  }

  _overlap2(c, x, z, r) {
    const dx = x - c.x, dz = z - c.z;
    if (c.type === 'cyl') { const q = r + c.r; return dx * dx + dz * dz < q * q; }
    const lx = dx * c._c - dz * c._sn, lz = dx * c._sn + dz * c._c;
    const ex = Math.max(Math.abs(lx) - c.hx, 0), ez = Math.max(Math.abs(lz) - c.hz, 0);
    return ex * ex + ez * ez < r * r;
  }

  /** 该位置是否能站下一个人（脚底 y） */
  fits(x, z, r, y, h) {
    for (const c of this.near(x, z, r)) {
      if (c.noWalk || c.y1 <= y + 0.05 || c.y0 >= y + h) continue;
      if (this._overlap2(c, x, z, r)) return false;
    }
    return true;
  }

  /**
   * 射线。返回 { t, x, y, z, nx, ny, nz, collider } 或 null。collider 为 null 表示打到地面。
   * opt: { cam:true 跳过 noCam；shot:true 跳过 noShot；ground:false 忽略地面 }
   */
  raycast(ox, oy, oz, dx, dy, dz, max, opt = {}) {
    let best = max, hit = null, nx = 0, ny = 0, nz = 0, found = false;
    // 地面
    if (opt.ground !== false) {
      if (this.flat) {
        if (dy < -EPS) { const t = -oy / dy; if (t >= 0 && t < best) { best = t; found = true; ny = 1; } }
      } else {
        const stepLen = 0.75; let t0 = 0, h0 = oy - this.heightAt(ox, oz);
        if (h0 >= 0) for (let t = Math.min(stepLen, best); ; t = Math.min(t + stepLen, best)) {
          const h1 = oy + dy * t - this.heightAt(ox + dx * t, oz + dz * t);
          if (h1 < 0) {
            let a = t0, b = t;
            for (let i = 0; i < 10; i++) { const m = (a + b) / 2; if (oy + dy * m - this.heightAt(ox + dx * m, oz + dz * m) < 0) b = m; else a = m; }
            best = b; found = true;
            const gx = ox + dx * b, gz = oz + dz * b, e = 0.2;
            nx = this.heightAt(gx - e, gz) - this.heightAt(gx + e, gz); nz = this.heightAt(gx, gz - e) - this.heightAt(gx, gz + e); ny = 2 * e;
            const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
            break;
          }
          if (t >= best) break;
          t0 = t; h0 = h1;
        }
      }
    }
    // DDA 走格子
    const s = ++this._stamp;
    let i = Math.floor(ox / CELL), k = Math.floor(oz / CELL);
    const si = dx > 0 ? 1 : -1, sk = dz > 0 ? 1 : -1;
    const tdx = Math.abs(dx) < EPS ? Infinity : CELL / Math.abs(dx), tdz = Math.abs(dz) < EPS ? Infinity : CELL / Math.abs(dz);
    let tx = tdx === Infinity ? Infinity : ((dx > 0 ? (i + 1) * CELL - ox : ox - i * CELL) / Math.abs(dx));
    let tz = tdz === Infinity ? Infinity : ((dz > 0 ? (k + 1) * CELL - oz : oz - k * CELL) / Math.abs(dz));
    let enter = 0;
    for (let guard = 0; guard < 400 && enter <= best; guard++) {
      const a = this.grid.get(i * 4096 + k);
      if (a) for (const c of a) {
        if (c._s === s) continue; c._s = s;
        if ((opt.cam && c.noCam) || (opt.shot && c.noShot)) continue;
        const r = c.type === 'cyl' ? rayCyl(c, ox, oy, oz, dx, dy, dz, best) : rayBox(c, ox, oy, oz, dx, dy, dz, best);
        if (r) { best = r.t; found = true; hit = c; nx = r.nx; ny = r.ny; nz = r.nz; }
      }
      if (tx < tz) { enter = tx; tx += tdx; i += si; } else { enter = tz; tz += tdz; k += sk; }
      if (enter === Infinity) break;
    }
    if (!found) return null;
    return { t: best, x: ox + dx * best, y: oy + dy * best, z: oz + dz * best, nx, ny, nz, collider: hit };
  }

  /** a、b 之间是否无遮挡（按弹道遮挡计算） */
  clear(ax, ay, az, bx, by, bz) {
    let dx = bx - ax, dy = by - ay, dz = bz - az;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.01) return true;
    return !this.raycast(ax, ay, az, dx / d, dy / d, dz / d, d - 0.02, SHOT);
  }

  /** 角色移动：body {x,y,z,vx,vy,vz,grounded}。落地时设置 body.landed = 冲击速度 */
  move(b, dt, r, h, step, gravity) {
    b.landed = 0;
    b.vy -= gravity * dt;
    b.x += b.vx * dt; b.z += b.vz * dt;
    const bd = this.bounds;
    b.x = Math.min(Math.max(b.x, bd.minX + r), bd.maxX - r);
    b.z = Math.min(Math.max(b.z, bd.minZ + r), bd.maxZ - r);
    const st = b.grounded ? step : 0.22;
    for (let iter = 0; iter < 3; iter++) {
      let any = false;
      for (const c of this.near(b.x, b.z, r)) {
        if (c.noWalk || c.y1 <= b.y + st || c.y0 >= b.y + h) continue;
        if (this._push(c, b, r)) any = true;
      }
      if (!any) break;
    }
    let ny = b.y + b.vy * dt;
    if (b.vy > 0) {
      for (const c of this.near(b.x, b.z, r * 0.7)) {
        if (c.noWalk || c.y0 < b.y + h * 0.6 || c.y0 > ny + h) continue;
        if (this._overlap2(c, b.x, b.z, r * 0.7)) { ny = Math.min(ny, c.y0 - h); b.vy = 0; }
      }
    }
    const floor = this.floorAt(b.x, b.z, r * 0.7, b.y + st + 0.001);
    const snap = b.grounded && b.vy <= 0 ? step : 0;
    if (ny <= floor + snap && b.vy <= 0) {
      if (!b.grounded) b.landed = -b.vy;
      ny = floor; b.vy = 0; b.grounded = true;
    } else {
      b.grounded = false;
      // 上升途中冲上坡面：夹在地面以上，避免钻进地里
      const g = this.heightAt(b.x, b.z); if (ny < g) { ny = g; if (b.vy < 0) b.vy = 0; }
    }
    b.y = ny;
  }

  _push(c, b, r) {
    const dx = b.x - c.x, dz = b.z - c.z;
    if (c.type === 'cyl') {
      const q = r + c.r, d2 = dx * dx + dz * dz;
      if (d2 >= q * q) return false;
      const d = Math.sqrt(d2) || 1e-4, ux = d2 ? dx / d : 1, uz = d2 ? dz / d : 0;
      b.x = c.x + ux * q; b.z = c.z + uz * q;
      slide(b, ux, uz);
      return true;
    }
    const lx = dx * c._c - dz * c._sn, lz = dx * c._sn + dz * c._c;
    const cx = Math.min(Math.max(lx, -c.hx), c.hx), cz = Math.min(Math.max(lz, -c.hz), c.hz);
    let ex = lx - cx, ez = lz - cz, nx, nz, px, pz;
    const d2 = ex * ex + ez * ez;
    if (d2 > 1e-10) {
      if (d2 >= r * r) return false;
      const d = Math.sqrt(d2); nx = ex / d; nz = ez / d; px = cx + nx * r; pz = cz + nz * r;
    } else {
      const ox = c.hx - Math.abs(lx), oz = c.hz - Math.abs(lz);
      if (ox < oz) { nx = lx < 0 ? -1 : 1; nz = 0; px = nx * (c.hx + r); pz = lz; } else { nx = 0; nz = lz < 0 ? -1 : 1; px = lx; pz = nz * (c.hz + r); }
    }
    b.x = c.x + px * c._c + pz * c._sn; b.z = c.z - px * c._sn + pz * c._c;
    slide(b, nx * c._c + nz * c._sn, -nx * c._sn + nz * c._c);
    return true;
  }
}

const SHOT = { shot: true };

function slide(b, nx, nz) {
  const vn = b.vx * nx + b.vz * nz;
  if (vn < 0) { b.vx -= vn * nx; b.vz -= vn * nz; }
}

const R = { t: 0, nx: 0, ny: 0, nz: 0 };

function rayBox(c, ox, oy, oz, dx, dy, dz, max) {
  const rx = ox - c.x, rz = oz - c.z;
  const px = rx * c._c - rz * c._sn, pz = rx * c._sn + rz * c._c;
  const vx = dx * c._c - dz * c._sn, vz = dx * c._sn + dz * c._c;
  let t0 = 0, t1 = max, ax = 0, sg = 0;
  // x
  if (Math.abs(vx) < EPS) { if (px < -c.hx || px > c.hx) return null; }
  else { let a = (-c.hx - px) / vx, b = (c.hx - px) / vx, s = -1; if (a > b) { const q = a; a = b; b = q; s = 1; } if (a > t0) { t0 = a; ax = 1; sg = s; } if (b < t1) t1 = b; if (t0 > t1) return null; }
  if (Math.abs(vz) < EPS) { if (pz < -c.hz || pz > c.hz) return null; }
  else { let a = (-c.hz - pz) / vz, b = (c.hz - pz) / vz, s = -1; if (a > b) { const q = a; a = b; b = q; s = 1; } if (a > t0) { t0 = a; ax = 3; sg = s; } if (b < t1) t1 = b; if (t0 > t1) return null; }
  if (Math.abs(dy) < EPS) { if (oy < c.y0 || oy > c.y1) return null; }
  else { let a = (c.y0 - oy) / dy, b = (c.y1 - oy) / dy, s = -1; if (a > b) { const q = a; a = b; b = q; s = 1; } if (a > t0) { t0 = a; ax = 2; sg = s; } if (b < t1) t1 = b; if (t0 > t1) return null; }
  if (ax === 0) return null; // 起点在内部：忽略，避免卡住
  R.t = t0;
  if (ax === 2) { R.nx = 0; R.ny = sg; R.nz = 0; } else {
    const nx = ax === 1 ? sg : 0, nz = ax === 3 ? sg : 0;
    R.nx = nx * c._c + nz * c._sn; R.ny = 0; R.nz = -nx * c._sn + nz * c._c;
  }
  return R;
}

function rayCyl(c, ox, oy, oz, dx, dy, dz, max) {
  const px = ox - c.x, pz = oz - c.z;
  const a = dx * dx + dz * dz, b = px * dx + pz * dz, q = px * px + pz * pz - c.r * c.r;
  if (q < 0 && oy > c.y0 && oy < c.y1) return null;
  let best = max, ok = false;
  if (a > EPS) {
    const disc = b * b - a * q;
    if (disc >= 0) {
      const t = (-b - Math.sqrt(disc)) / a;
      if (t >= 0 && t < best) { const y = oy + dy * t; if (y >= c.y0 && y <= c.y1) { best = t; ok = true; R.nx = (px + dx * t) / c.r; R.ny = 0; R.nz = (pz + dz * t) / c.r; } }
    }
  }
  if (Math.abs(dy) > EPS) {
    const yy = dy < 0 ? c.y1 : c.y0, t = (yy - oy) / dy;
    if (t >= 0 && t < best) { const hx = px + dx * t, hz = pz + dz * t; if (hx * hx + hz * hz <= c.r * c.r) { best = t; ok = true; R.nx = 0; R.ny = dy < 0 ? 1 : -1; R.nz = 0; } }
  }
  if (!ok) return null;
  R.t = best;
  return R;
}
