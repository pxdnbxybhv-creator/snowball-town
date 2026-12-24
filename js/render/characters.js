// 角色与武器：模型、材质、动画的总装。模型几何由 js/render/char/bake 离线烘焙到 assets/char/kids.bin。
import * as THREE from 'three';
import { SKINS } from '../data/skins.js';
import { TEAMS, PLAYER, SNOW } from '../config.js';
import { clamp, damp, smooth, wrapAngle } from '../core/util.js';
import { loadModel, toGeometry } from './char/model.js';
import { kidMaterial, sharedTextures } from './char/material.js';
import { skinPalette, hatType, partsOf, ghoulPalette, GHOUL_PARTS } from './char/skins.js';
import { PAL, MAT } from './char/rig.js';
import { Kid, HOLD } from './char/anim.js';
import { Extras } from './char/extras.js';

const V = new THREE.Vector3(), V2 = new THREE.Vector3(), M = new THREE.Matrix4(), FR = new THREE.Frustum(), PM = new THREE.Matrix4(), SPH = new THREE.Sphere();
/** 近处用高模的距离与数量上限（按画质） */
const LOD = { high: { d: 10, n: 5 }, medium: { d: 6.5, n: 3 }, low: { d: 4.2, n: 1 } };
/** 拼好的网格最多留这么多份（正在用的不算），多了从最久没用的开始释放；闲置角色实例上限 */
const GEO_KEEP = 24, KID_KEEP = 12, KID_SIEGE = 26;
const RANK_POSE = ['cheer', 'clap', 'fist', 'clap', 'fist'];

export class Characters {
  constructor(stage, world) { this.stage = stage; this.world = world; this.group = new THREE.Group(); this.group.name = 'characters'; stage.scene.add(this.group); this.list = []; this.mode = 'none'; this.time = 0; this.geo = new Map(); this.pool = []; this.guests = new Set(); this.keep = KID_KEEP; this.turn = 0; this.off = 0; this.stats = { near: 0 }; }

  async load(progress) {
    progress?.(0.05); this.chunks = await loadModel(new URL('../../assets/char/kids.bin?v=4', import.meta.url)); progress?.(0.6);
    sharedTextures(); progress?.(0.85); this.fx = new Extras(this.group, this.chunks); this.glow = sharedTextures().uGlowT; this.key = sharedTextures().uKey.value;
    // 隐藏的样板，让 stage.warmup() 提前编译“蒙皮”和“KO 雪人”两种着色器变体
    const w = this._make(0, -1); this.group.remove(w.kid.root); w.kid.root.visible = false; w.mesh.visible = false; this.warm = new THREE.Group(); this.warm.visible = false; this.warm.add(w.kid.root, new THREE.Mesh(this.fx._manGeo('hat0', 1), kidMaterial({ palette: w.palette }).mat)); this.group.add(this.warm);
    progress?.(1);
  }

  /** 角色网格：公共身体 + 皮肤部件 + 服装拼成一个，一次绘制 */
  _geo(c, lod) {
    const k = c.geoKey + lod; let g = this.geo.get(k); if (g) return g;
    // 星空外套沿用羽绒服网格，只把外套面料换成星空标记
    const info = c.look?.body === 'comet' ? (a) => { for (let i = 0; i < a.length; i += 4) if (a[i] === PAL.JACKET && a[i + 1] === MAT.PUFFER) a[i + 3] = 7; } : null;
    g = toGeometry((c.ghoul ? GHOUL_PARTS : partsOf(c.skin, c.look)).map((n) => this.chunks[`${n}_${lod}`]), { info }); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.6); this.geo.set(k, g); this._trim(); return g;
  }
  _dress(c, lod) { if (c.shown === lod) return; c.shown = lod; c.mesh.geometry = this._geo(c, lod); const k = c.geoKey + lod, g = this.geo.get(k); this.geo.delete(k); this.geo.set(k, g); }
  _trim() {
    if (this.geo.size <= GEO_KEEP) return; const used = new Set(); for (const c of [...this.list, ...this.guests]) { used.add(c.geoKey + 0); used.add(c.geoKey + 1); } if (this.making) used.add(this.making + 0).add(this.making + 1);
    for (const [k, g] of this.geo) { if (this.geo.size <= GEO_KEEP) break; if (!used.has(k)) { this.geo.delete(k); g.dispose(); } }
  }

  /** 建立（或复用）一个角色实例；look 见 js/data/outfits.js，可为空；ghoul 为捣蛋鬼（不看 skin / look），pal 可换它的配色 */
  _make(skin, team, look = null, ghoul = false, pal = null) {
    if (ghoul) { look = null; team = -1; } let c = this.pool.pop(); const palette = ghoul ? pal || this.gpal || (this.gpal = ghoulPalette()) : skinPalette(skin, team, look), hat = ghoul ? 'pumpkin' : hatType(skin, look);
    if (!c) {
      const kid = new Kid({ skin, team, hat }), { mat, u } = kidMaterial({ palette, emblem: skin }), mesh = new THREE.SkinnedMesh(new THREE.BufferGeometry(), mat);
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; kid.root.add(mesh); c = { kid, mesh, u, tint: new THREE.Color() };
    }
    c.skin = skin; c.team = team; c.look = look = look ? { ...look } : null; c.palette = palette; c.u.uPal.value = palette; c.u.uEmblem.value = skin; c.ghoul = ghoul; c.kid.ghoul = ghoul; c.hat = ghoul ? 'pumpkin' : look?.head || `hat${skin}`; c.kid.o.skin = skin; c.kid.o.team = team; c.kid.size = 1; c.kid.setHat(hat); c.kid.mood = look?.mood || '';
    c.geoKey = (ghoul ? GHOUL_PARTS : partsOf(skin, look)).join() + (look?.body === 'comet' ? '*' : '') + '|'; c.shown = -1; c.lod = 1; this.making = c.geoKey; this._dress(c, 1); this.making = ''; if (!c.bound) { c.bound = true; c.mesh.bind(c.kid.skeleton, new THREE.Matrix4()); }
    if (team >= 0) c.tint.set(TEAMS[team].color); else { c.tint.copy(palette[PAL.JACKET]); if (c.tint.r + c.tint.g + c.tint.b > 1.9) c.tint.set(SKINS[skin].scarf); }
    c.kid.reset(); c.alive = true; c.skip = 0; c.shield = 0; c.crack = 0; c.fade = 1; c.act = null; c.over = 0; c.d = 5; this.group.add(c.kid.root); return c;
  }
  /** 实例收回备用池，池满就释放 */
  _back(c) { c.kid.root.removeFromParent(); c.kid.root.visible = true; if (this.pool.length < this.keep) this.pool.push(c); else { c.mesh.material.dispose(); c.kid.skeleton.dispose(); } }
  _clear() {
    for (const c of this.list) this._back(c);
    this.list = []; this.fx.clear();
  }

  // ---------- 家园里的人（js/home/scene.js 自己管位置和动作） ----------
  guest(skin, look) { const c = this._make(skin, -1, look); this._dress(c, this.stage.quality === 'low' ? 1 : 0); this.guests.add(c); return c; }
  dropGuest(c) { if (!this.guests.delete(c)) return; this._back(c); }
  /** 走一帧：v 为身体坐标里的速度 { r, f }，act 为动作（可为空）；lie 为躺下时整个人的矩阵 */
  poseGuest(c, dt, v, act, lie = null) {
    const b = this._gb || (this._gb = { vr: 0, vf: 0, vy: 0, grounded: true, pitch: 0, slot: 0, charging: false, charge: 0, collecting: false, up: -1, reload: -1, snow: 0.7, ice: false, ammo: 1, cool: 0, snowed: 0, hp: 1, speedy: false, act: null }), k = c.kid;
    b.vr = v.r; b.vf = v.f; b.act = act; k.step(b, dt); k.place(); if (lie) { k.root.matrix.copy(lie); k.root.matrixWorldNeedsUpdate = true; } c.mesh.visible = true; this._apply(c, 1, 0);
  }

  /** 新对局：按 match.players 建立角色 */
  setMatch(match) { this.keep = match.siege ? KID_SIEGE : KID_KEEP; this._clear(); while (this.pool.length > this.keep) { const c = this.pool.pop(); c.mesh.material.dispose(); c.kid.skeleton.dispose(); } this.turn = this.off = 0; if (match.x || match.siege) { const w = this._make(0, -1, null, true); this._geo(w, 0); this.group.remove(w.kid.root); this.pool.push(w); } this.mode = 'match'; this.match = match; this.list = match.players.map((p) => { const c = this._cast(p, match); c.id = p.id; c.kid.pos.set(p.x, p.y, p.z); c.kid.yaw = p.yaw; c.alive = p.alive; return c; }); }

  /** 无尽抵御的捣蛋鬼不在 match.players 里，由 js/render/siege.js 借用实例、自己管位置和动作 */
  mob(pal, size) { const c = this._make(0, -1, null, true, pal); c.kid.size = size; this.guests.add(c); return c; }
  dropMob(c) { if (this.guests.delete(c)) this._back(c); }

  /** 圣诞特供里人类穿自己的衣服，捣蛋鬼统一造型；其余模式按队伍染色 */
  _cast(p, match) { return match.siege ? this._make(p.skin, -1, p.look) : match.x ? this._make(p.skin, -1, p.look, p.team === 1) : this._make(p.skin, p.team, p.look); }
  /** 被感染：原地换成捣蛋鬼实例，位置、朝向、死活不变 */
  /** 联机：座位换了人，换上新的衣服 */
  recast(id, match) { if (this.mode === 'match' && this.list[id]) this._swap(id, match); }
  _swap(id, match) {
    const o = this.list[id], p = match.players[id], c = this._cast(p, match), k = c.kid; c.id = id; c.alive = o.alive; k.pos.copy(o.kid.pos); k.yaw = o.kid.yaw; k.root.visible = o.kid.root.visible; c.lod = o.lod; c.d = o.d; this._dress(c, o.lod);
    this.list[id] = c; this.group.remove(o.kid.root); if (this.pool.length < this.keep) this.pool.push(o); k.popT = 0; k.sq.v = 2.6; k.drive(p, 1e-3, match.time, ''); k.place(); const q = k.pos;
    for (let i = 0; i < 22; i++) { const a = i / 22 * 6.28, r = 0.8 + Math.random(); this.fx.sparks.emit({ x: q.x + Math.cos(a) * 0.4, y: q.y + 0.3 + Math.random() * 1.2, z: q.z + Math.sin(a) * 0.4, vx: Math.cos(a) * r, vy: 0.8 + Math.random() * 1.4, vz: Math.sin(a) * r, g: 1.5, life: 0.8, size: 0.13, r: 2.2, gg: 0.85, b: 0.15, kind: 0, spin: 3 }); }
  }

  /** 大厅：在 spot{x,z,yaw} 展示一个角色，面向镜头。再次调用即换角色/换装：保持当前转角，弹一下并撒点闪光 */
  showLobby(skin, spot, look = null, ghoul = false) {
    const old = this.mode === 'lobby' && this.list[0], prev = old ? { skin: old.skin, ghoul: old.ghoul, mood: old.kid.mood, key: old.geoKey } : null; this._clear(); if (!prev) this.turn = this.off = 0; this.mode = 'lobby'; this.match = null; this.spot = spot;
    const c = this._make(skin, -1, look, ghoul), k = c.kid; this._stand(c, spot.x, spot.z, spot); this.lobbyYaw = k.yaw; k.yaw += this.off; this.act = { name: 'idle', t: 0, len: 2.6 }; this.list = [c]; if (!prev) return;
    if (k.mood && k.mood !== prev.mood) this.act = { name: 'emo', mood: k.mood, t: 0, len: 1.45 }; if (prev.skin === skin && prev.key === c.geoKey) return;
    k.sq.v = prev.skin === skin ? 2.4 : 1.6; if (prev.skin !== skin || prev.ghoul !== ghoul) k.popT = 0; k.haty.v = 2.5; k.bagj.v = 2; const p = k.pos;
    for (let i = 0; i < 14; i++) { const a = Math.random() * 6.28; this.fx.sparks.emit({ x: p.x + Math.cos(a) * 0.45, y: p.y + 0.3 + Math.random() * 1.3, z: p.z + Math.sin(a) * 0.45, vx: Math.cos(a) * 0.9, vy: 0.5 + Math.random(), vz: Math.sin(a) * 0.9, g: 1.2, life: 0.7, size: 0.08, r: 1.1, gg: 1.0, b: 0.9, kind: i % 2, spin: 2 }); }
  }
  /** 大厅角色平滑转到相对镜头的偏角（0 = 正面朝镜头），走近的一侧 */
  turnTo(rad) { this.turn = this.off + wrapAngle(rad - this.off); }
  /** 拖动旋转：在当前朝向上叠加（弧度） */
  spin(d) { this.turn += d; this.off += d; }

  /** 领奖：entries=[{skin,team,name,me}] 按名次；spot 为中心；win 为玩家是否获胜 */
  showPodium(entries, spot, win) {
    this._clear(); this.mode = 'podium'; this.match = null; this.spot = spot; const Q = spot.slots || null, off = [0, -1.6, 1.6, -3.1, 3.1], s = Math.sin(spot.yaw || 0), k = Math.cos(spot.yaw || 0);
    this.list = entries.slice(0, 5).map((e, i) => { const c = this._make(e.skin, e.ghoul === undefined ? e.team : -1, e.look, !!e.ghoul), q = Q && Q[i]; this._stand(c, q ? q.x : spot.x + off[i] * k, q ? q.z : spot.z - off[i] * s, spot, q ? q.y : undefined); c.me = e.me; c.act = { name: e.me && !win ? 'sad' : RANK_POSE[i], t: i * 0.27, off: i * 0.31, len: 99 }; c.kid.popT = 0; return c; });
  }
  _stand(c, x, z, spot, y) { const p = c.kid.pos, h = this.world.heightAt(x, z); p.set(x, y ?? this.world.floorAt(x, z, 0.25, h + 1.6), z); c.floor = p.y; const cam = spot.cam; c.kid.yaw = cam ? Math.atan2((x - cam.x) * 0.8 + (spot.x - cam.x) * 0.2, z * 0.8 + spot.z * 0.2 - cam.z) : (spot.yaw || 0) + Math.PI; }

  onEvent(ev, match, view) {
    const c = (this.list[ev.p] || this.list[0])?.kid; if (this.mode !== 'match') return;
    switch (ev.type) {
      case 'spawn': { const p = match.players[ev.p], q = this.list[ev.p]; this.fx.melt(ev.p); q.alive = true; q.kid.reset(); q.kid.popT = 0; q.kid.yaw = p.yaw; q.kid.pos.set(p.x, p.y, p.z); q.fade = 1; q.skip = 0; if (!ev.first) for (let i = 0; i < 14; i++) { const a = i / 14 * 6.28; this.fx.sparks.emit({ x: p.x + Math.cos(a) * 0.5, y: p.y + 0.2 + Math.random() * 1.2, z: p.z + Math.sin(a) * 0.5, vx: Math.cos(a) * 1.3, vy: 0.6, vz: Math.sin(a) * 1.3, life: 0.8, size: 0.12, r: 0.6, gg: 0.95, b: 1.4, kind: 1, spin: 3 }); } break; }
      case 'emote': if (this.list[ev.p]?.alive) c.onEmote(ev.mood); break;
      case 'jump': c.onJump(); break;
      case 'land': c.onLand(ev.v); break;
      case 'throw': this._cut(ev.p, match); c.onThrow(ev.charge); break;
      case 'shoot': this._cut(ev.p, match); c.onShoot(ev.slot); break;
      case 'switch': c.onSwitch(); break;
      case 'swing': c.onSwing(); break;
      case 'pounce': c.onPounce(); break;
      case 'infected': if (!this.list[ev.p].ghoul && match.players[ev.p].team === 1) this._swap(ev.p, match); break;
      case 'final': { const p = c.pos; for (let i = 0; i < 30; i++) { const a = i / 30 * 6.28; this.fx.sparks.emit({ x: p.x + Math.cos(a) * 0.5, y: p.y + 0.2 + Math.random() * 1.5, z: p.z + Math.sin(a) * 0.5, vx: Math.cos(a) * 1.6, vy: 1 + Math.random() * 1.6, vz: Math.sin(a) * 1.6, g: 1.6, life: 1.1, size: 0.15, r: 2.4, gg: 1.7, b: 0.5, kind: 0, spin: 3 }); } break; }
      case 'turretShot': { const s = this.fx.tur.get(ev.id); if (s) s.kick = 1; break; }
      case 'upgrade': { c.onUpgrade(); const p = c.pos, s = Math.sin(c.yaw), k = Math.cos(c.yaw), x = p.x + 0.1 * s * -1, z = p.z - 0.1 * k; this.fx.burst(x, p.y + 1.75, z, 16, 2.6, 2.2, 0.6); for (let i = 0; i < 18; i++) { const a = Math.random() * 6.28, r = 0.6 + Math.random() * 1.6; this.fx.sparks.emit({ x, y: p.y + 1.75, z, vx: Math.cos(a) * r, vy: 0.4 + Math.random() * 2, vz: Math.sin(a) * r, g: 3, life: 0.6 + Math.random() * 0.4, size: 0.1 + Math.random() * 0.06, r: 2.2, gg: 1.4, b: 0.45, kind: 0, spin: 3 }); } break; }
      case 'hit': if (!ev.ko) this.list[ev.victim].kid.onHit(ev.dx, ev.dz, ev.dmg); break;
      case 'shieldBreak': { const q = this.list[ev.p]; q.crack = 1; const p = q.kid.pos; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28; this.fx.sparks.emit({ x: p.x + Math.cos(a) * 0.8, y: p.y + 0.3 + Math.random() * 1.2, z: p.z + Math.sin(a) * 0.8, vx: Math.cos(a) * 2.4, vy: Math.random() * 1.4, vz: Math.sin(a) * 2.4, g: 4, life: 0.6, size: 0.12, r: 0.55, gg: 1.0, b: 1.6, kind: 1, spin: 5 }); } break; }
      case 'ko': { const p = match.players[ev.victim], q = this.list[ev.victim]; q.alive = false; this.fx.addSnowman(ev.victim, q.hat, q.palette, p.x, this.world.floorAt(p.x, p.z, 0.3, p.y + 0.5), p.z, q.kid.yaw, p.respawnAt - 0.3); const a = ev.attacker !== ev.victim && this.list[ev.attacker]; if (a) a.kid.joyT = 0; break; }
      case 'end': { for (const q of this.list) q.over = match.mode !== 'ffa' ? (ev.winner < 0 ? 0 : match.players[q.id].team === ev.winner ? 1 : -1) : q.id === ev.winner ? 1 : -1; break; }
      default:
    }
    void view;
  }

  /** 开火时打断表情动作，并当场把持枪姿势摆正，枪口火光才会出现在对的位置 */
  _cut(id, match) { const k = this.list[id].kid; if (k.cutEmote()) { k.drive(match.players[id], 0, match.time, ''); k.place(); } }

  /** 可见枪口的世界坐标（徒手为手中雪球位置）；角色不存在或倒下时返回 null */
  muzzleWorld(id, out = {}) {
    const c = this.list[id]; if (!c || !c.alive || this.mode !== 'match') return null; const k = c.kid, g = k.gun, h = HOLD[g.slot];
    if (g.slot === 0) V.copy(k.ball.p); else V.set(h.muz[0], h.muz[1], h.muz[2]).applyMatrix4(g.m);
    V.applyMatrix4(k.root.matrix); out.x = V.x; out.y = V.y; out.z = V.z; return out;
  }
  /** 头顶世界坐标（名牌用） */
  headWorld(id, out = {}) { const c = this.list[id]; if (!c) return null; const p = c.kid.pos; out.x = p.x; out.y = p.y + (c.ghoul ? 2.02 : c.look?.head === 'tree' ? 2.1 : c.look?.head === 'crown' ? 2.0 : 1.92); out.z = p.z; return out; }

  update(dt, view, match) {
    if (!this.fx) return; this.time += dt; this.glow.value = this.time; const fx = this.fx, cam = view.camera.position; fx.begin(dt, this.time);
    FR.setFromProjectionMatrix(PM.multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse));
    const nf = this._nf || (this._nf = (x, z, y) => this._normal(x, z, y)); this.fr = FR; if (match?.x || fx.tur.size) fx.updateTurrets(dt, this.mode === 'match' ? match?.x?.turrets : null, match ? match.time : 0, cam, nf);
    if (this.mode === 'match' && match) { this._match(dt, view, match, cam); this.extra?.(dt, view, match, cam); } else if (this.list.length) this._stageShow(dt, cam);
    this.key.w = this.mode === 'match' ? 0.1 : 0.52; fx.updateMen(dt, cam, match ? match.time : null, (x, z, y) => this._normal(x, z, y)); fx.updateChunks(dt, (x, z) => this.world.heightAt(x, z)); fx.end();
  }

  _match(dt, view, match, cam) {
    const lod = LOD[this.stage.quality] || LOD.high, near = this._near || (this._near = []); near.length = 0;
    for (const c of this.list) { const p = match.players[c.id]; c.d = Math.hypot(p.rx - cam.x, p.ry + 0.9 - cam.y, p.rz - cam.z); if (c.alive) near.push(c); }
    near.sort((a, b) => a.d - b.d); near.forEach((c, i) => { c.lod = i < lod.n && c.d < lod.d * (c.lod === 0 ? 1.12 : 1) ? 0 : 1; });
    if (match.x) for (let i = 0; i < this.list.length; i++) if (this.list[i].ghoul !== (match.players[i].team === 1)) this._swap(i, match);   // 快进时事件被丢弃的兜底
    for (const c of this.list) {
      const p = match.players[c.id], kid = c.kid, xs = p.xs, iced = !!xs && xs.frozenUntil > match.time; if (p.alive && !c.alive) c.alive = true; // 快进时事件被丢弃的兜底
      const vis = p.alive; kid.root.visible = vis; if (!vis) continue;
      kid.pos.set(p.rx, p.ry, p.rz); kid.yaw = p.ryaw; SPH.center.set(p.rx, p.ry + 0.9, p.rz); SPH.radius = 1.7; const seen = FR.intersectsSphere(SPH);
      // 屏外或远处降低动画频率
      const every = !seen ? (c.id === view.meId ? 1 : 6) : c.d > 45 ? 3 : c.d > 24 ? 2 : 1; c.acc = (c.acc || 0) + dt; if (iced) c.acc = 0; else if (++c.skip >= every || dt === 0) { const st = Math.min(c.acc, 0.1); c.acc = 0; c.skip = 0; if (match.state === 'over' && c.over) this._over(c, p, st); else kid.drive(p, st, match.time, p.grounded ? this.world.surfaceAt(p.x, p.z) : ''); }
      kid.place();
      const me = c.id === view.meId; c.fade = me ? clamp(smooth(0.42, 0.95, view.camDist), 0, 1) : 1; if (xs && xs.ghostUntil > match.time) c.fade *= (me ? 0.62 : 0.5) + 0.08 * Math.sin(this.time * 5 + c.id);   // 幽灵迷雾：半透明
      const prot = match.time < p.protectUntil ? (0.55 + 0.45 * Math.sin(this.time * 11)) * smooth(0, 0.35, p.protectUntil - match.time) : 0;
      c.mesh.visible = c.fade > 0.02 && seen; c.mesh.castShadow = c.d < 30; const lodN = c.lod; this._dress(c, lodN);
      this._apply(c, c.fade, iced ? 0.8 : prot); if (seen) { this._props(c, lodN, c.fade, prot); this._shadow(c, p.grounded ? p.ry : this.world.floorAt(p.rx, p.rz, 0.25, p.ry + 0.3), c.fade); }
      // 护盾、保护罩、加速
      c.shield = damp(c.shield, p.shield > 0 ? 0.45 + 0.55 * clamp(p.shield / 50, 0, 1) : 0, 9, dt); c.crack = Math.max(0, c.crack - dt * 2.2); const sa = Math.max(c.shield, prot * 0.7) * (me ? 0.5 * c.fade : 1); if (seen && (sa > 0.01 || c.crack > 0)) this.fx.shells.add(p.rx, p.ry + 0.86, p.rz, 0.86 + c.crack * 0.0, sa + c.crack * 0.5, kid.flash);
      if (iced && seen) this.fx.shells.add(p.rx, p.ry + 0.88, p.rz, 0.8, 1, 0, 1);
      if (xs && seen && !c.ghoul) { // 环绕雪球；变身时冒橙紫色火星
        const n = match.x.orbits(p); for (let j = 0; j < n; j++) { const o = match.x.orbitPos(p, j, V, n, p.rx, p.ry, p.rz); this.fx.ball(o.x, o.y + 0.06 * Math.sin(this.time * 4 + j * 2), o.z, 0.15, me ? Math.max(0.35, c.fade) : 1, this.time * 5 + j); this.fx.sparks.put(o.x, o.y, o.z, 0.34, 0.35, 0.6, 1.0, 0.55, 1, this.time * 2 + j); }
        if (dt > 0 && xs.turnUntil > match.time) { c.trail = (c.trail || 0) + dt * 34; while (c.trail > 1) { c.trail--; const a = Math.random() * 6.28, u = Math.random() < 0.5; this.fx.sparks.emit({ x: p.rx + Math.cos(a) * 0.5, y: p.ry + 0.1 + Math.random() * 0.8, z: p.rz + Math.sin(a) * 0.5, vx: -Math.sin(a) * 1.2, vy: 1.1 + Math.random(), vz: Math.cos(a) * 1.2, life: 0.7, size: 0.11, r: u ? 2.2 : 1.1, gg: u ? 0.8 : 0.35, b: u ? 0.1 : 1.9, kind: 0, spin: 4 }); } }
      }
      if (seen && prot > 0) for (let i = 0; i < 5; i++) { const a = this.time * 2.4 + i * 1.2566; this.fx.sparks.put(p.rx + Math.cos(a) * 0.72, p.ry + 0.75 + 0.45 * Math.sin(this.time * 1.7 + i * 1.9), p.rz + Math.sin(a) * 0.72, 0.1, 0.65, 1.0, 1.5, 0.8 * prot + 0.2, 1, a); }
      if (seen && dt > 0 && p.speedUntil > match.time && kid.sp > 1.5) { c.trail = (c.trail || 0) + dt * 26; while (c.trail > 1) { c.trail--; const s = Math.sin(p.ryaw), k = Math.cos(p.ryaw), o = (Math.random() - 0.5) * 0.45; this.fx.sparks.emit({ x: p.rx + o * k - p.vx * 0.05, y: p.ry + 0.08 + Math.random() * 0.75, z: p.rz - o * s - p.vz * 0.05, vx: p.vx * 0.16, vy: 0.25 + Math.random() * 0.4, vz: p.vz * 0.16, life: 0.42 + Math.random() * 0.25, size: 0.05 + Math.random() * 0.07, r: 1.9, gg: 1.25, b: 0.4, kind: 0, spin: 4 }); } }
    }
  }
  _over(c, p, dt) { const a = c.act && c.act.over ? c.act : (c.act = { name: c.over > 0 ? 'cheer' : 'sad', t: 0, off: c.id * 0.17, len: 99, over: true }); a.t += dt; const q = c.kid.c || (c.kid.c = {}); Object.assign(q, { vr: 0, vf: 0, vy: 0, grounded: true, pitch: 0, slot: p.slot, charging: false, charge: 0, collecting: false, up: -1, reload: -1, snow: p.snow / SNOW.max, ice: false, ammo: 1, cool: 0, snowed: p.snowed, hp: p.hp / PLAYER.hp, speedy: false, act: a }); c.kid.step(q, dt); }

  /** 地面法线（用于接触阴影贴地）；站在台面上时视为水平 */
  _normal(x, z, y) { const w = this.world, h = w.heightAt(x, z), n = this._n || (this._n = new THREE.Vector3()); if (Math.abs(y - h) > 0.12) return n.set(0, 1, 0); const e = 0.3; return n.set(h - w.heightAt(x + e, z), e, h - w.heightAt(x, z + e)).normalize(); }
  _shadow(c, gy, fade) {
    const k = c.kid, p = k.pos, s = Math.sin(k.yaw), q = Math.cos(k.yaw), lift = Math.max(0, p.y - gy), N = this._normal(p.x, p.z, gy), B = this.fx.blobs, a = fade * Math.exp(-lift * 1.6); if (c.d > 45) return;
    B.add(p.x, gy, p.z, 0.5 + lift * 0.16, 0.46 + lift * 0.16, k.yaw, 0.5 * a, 0.1, N);
    if (c.d < 26) for (const f of k.feet) { const h = lift + f[1]; B.add(p.x + f[0] * q + f[2] * s, gy + 0.002, p.z - f[0] * s + f[2] * q, 0.13, 0.19, k.yaw + k.hipYaw, 0.62 * fade * Math.exp(-h * 9), 0.25, N); }
  }
  _apply(c, fade, prot) { const u = c.u, f = c.kid.face; if (c.ghoul) { const g = c.kid.w.glo, h = c.kid.hurtT < 0.3 ? 0.5 : 0; u.uFace.value.set(1 + 0.35 * g - h, Math.max(g, h), 0, 0); } else u.uFace.value.set(f.eye, f.mouth, f.lit, f.brow); u.uState.value.set(c.kid.snowed, fade, prot, c.kid.flash * 0.32); }
  /** 武器、手中雪球、雪团 */
  _props(c, lod, fade, prot) {
    const k = c.kid, g = k.gun, R = k.root.matrix; if (fade < 0.02) return;
    if (g.slot > 0 && g.scale > 0.01) this.fx.weapon(g.slot, lod, M.multiplyMatrices(R, g.m), k.snowed * 0.7, fade, prot, g.ammo, c.tint, g.spin);
    if (k.ball.r > 0.05) { V.copy(k.ball.p).applyMatrix4(R); this.fx.ball(V.x, V.y, V.z, 0.088 * k.ball.r, fade, k.t * (k.ball.r > 1.02 ? 3 : 0)); }
    if (k.clump.r > 0.05) { V2.copy(k.clump.p).applyMatrix4(R); this.fx.ball(V2.x, V2.y, V2.z, 0.1 * k.clump.r, fade, k.t * 6); }
  }

  /** 大厅与领奖台 */
  _stageShow(dt, cam) {
    const base = this._idle || (this._idle = { vr: 0, vf: 0, vy: 0, grounded: true, pitch: 0, slot: 0, charging: false, charge: 0, collecting: false, up: -1, reload: -1, snow: 0.7, ice: false, ammo: 1, cool: 0, snowed: 0, hp: 1, speedy: false, act: null });
    for (const c of this.list) {
      let a = c.act; const k = c.kid;
      if (this.mode === 'lobby') {
        a = this.act; a.t += dt; if (a.t > a.len) { const r = Math.random(); this.act = a = a.name !== 'idle' ? { name: 'idle', t: 0, len: 1.6 + Math.random() * 2.2 } : r < 0.28 ? { name: 'wave', t: 0, len: 2.2 } : r < 0.52 && !c.ghoul ? { name: 'stamp', t: 0, len: 2.7 } : r < 0.82 && !c.ghoul ? { name: 'toss', t: 0, len: 3.8 } : { name: 'look', t: 0, len: 2.4, dir: Math.random() < 0.5 ? -1 : 1 }; }
        this.off = damp(this.off, this.turn, 9, dt); k.yaw = this.lobbyYaw + this.off;
        // 哈气
        if (a.name === 'stamp' && a.t > 0.5 && a.t < a.len - 0.5 && dt > 0 && Math.random() < dt * 9) { const s = Math.sin(k.yaw), q = Math.cos(k.yaw), p = k.pos; this.fx.sparks.emit({ x: p.x - s * 0.4, y: p.y + 1.16, z: p.z - q * 0.4, vx: -s * 0.35, vy: 0.22, vz: -q * 0.35, life: 0.9, size: 0.06, grow: 2.6, r: 0.1, gg: 0.12, b: 0.15, kind: 2, alpha: 0.8 }); }
      } else a.t += dt;
      base.slot = c.ghoul ? 4 : 0; base.gloat = c.ghoul && a.name === 'look'; base.act = c.ghoul && (a.name === 'idle' || a.name === 'look') ? null : a; k.root.visible = true; k.step(base, dt); k.place(); c.mesh.visible = true; c.lod = this.list.length > 3 && this.stage.quality === 'low' ? 1 : 0; this._dress(c, c.lod); this._apply(c, 1, 0); this._props(c, c.lod, 1, 0); c.d = 5; this._shadow(c, c.floor ?? k.pos.y, 1);
    }
    void cam;
  }
}
