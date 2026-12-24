// 舞台：渲染器、相机、主光与阴影、天空、地面、降雪、后期、画质与动态分辨率。
// 每帧：main 先调 update(dt, view)，最后调 render(dt, view)。
import * as THREE from 'three';
import { TOWN, MAX_FLASH, setTownVariant } from './shading.js';
import { MOON_LIGHT_DIR, MOON_COLOR } from './sky-palette.js';
import { makeNoise } from './ground-noise.js';
import { LightBake } from './ground-bake.js';
import { Ground } from './ground.js';
import { Sky } from './sky.js';
import { Snowfall, LampHalos } from './snowfall.js';
import { Post } from './post.js';

/** 各档画质。px：画面像素预算；min：动态分辨率下限 */
const TIER = {
  high: { dpr: 2, px: 3.3e6, samples: 4, levels: 6, shadow: 2048, range: 27, flakes: 5200, min: 0.62, sharp: 0.32 },
  medium: { dpr: 1.6, px: 1.9e6, samples: 4, levels: 5, shadow: 1536, range: 23, flakes: 2600, min: 0.58, sharp: 0.38 },
  low: { dpr: 1.25, px: 1.15e6, samples: 0, levels: 4, shadow: 1024, range: 17, flakes: 1100, min: 0.6, sharp: 0 },
};
const ORDER = ['low', 'medium', 'high'];
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Stage {
  constructor(canvas, settings) {
    this.canvas = canvas; this.settings = settings;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    r.toneMapping = THREE.NoToneMapping; r.outputColorSpace = THREE.SRGBColorSpace; r.info.autoReset = false; r.setClearColor(0x0a1226, 1);
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene(); this.scene.fog = new THREE.FogExp2('#4a5f8c', 0.0062); this.scene.background = null;
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.1, 900);
    this.auto = settings.quality === 'auto'; this.quality = this.auto ? this._guess() : settings.quality;
    this.time = 0; this.exposure = 1.12; this.scale = 1; this.hurt = 0; this.focus = 0; this._hurtT = 0; this._focusT = 0;
    this.flashes = Array.from({ length: MAX_FLASH }, () => ({ life: 0, max: 1, c: new THREE.Vector3(), p: new THREE.Vector4() }));
    /** 家园的场景与相机（js/home/scene.js）；为空时画小镇 */
    this.room = /** @type {{scene:any,camera:any}|null} */ (null);
    this.feet = new Map(); this.loaded = false; this._v = new THREE.Vector3(); this.hz = 60; this._perf = { last: 0, ema: 0, dev: 0, good: 0, bad: 0, hold: 0, cap: 1, tick: 0, no120: 0, back: 15, skip: 0, fails: 0, from: '', lock30: false, screen: '' };
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this._restore(); });
  }

  /** 自动档的起点：手机从中档开始，平板与电脑从高档开始，之后按真实帧时间升降 */
  _guess() {
    let gpu = ''; try { const gl = this.renderer.getContext(), x = gl.getExtension('WEBGL_debug_renderer_info'); gpu = String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER)); } catch { /* 有的浏览器禁止读取 */ }
    if (/swiftshader|llvmpipe|software|basic render/i.test(gpu)) return /[?&]dbg/.test(location.search) ? 'high' : 'low';
    const coarse = matchMedia('(pointer: coarse)').matches, small = Math.min(screen.width, screen.height) < 600;
    if (coarse && small) return /Apple|Adreno \(TM\) [78]|Immortalis|Mali-G[79]1[05]|Mali-G72/i.test(gpu) ? 'medium' : 'low';
    if (/Mali-(4|T|G3|G5)|Adreno \(TM\) [3-5]|PowerVR|Intel.*(HD|UHD) Graphics [2-6]/i.test(gpu)) return 'low';
    if (/Intel|Mali|Adreno/i.test(gpu)) return 'medium';
    return 'high';
  }

  /** 趁还没开始渲染，量一下屏幕刷新率（ProMotion 120 / 普通 60） */
  async _refreshRate() {
    const a = []; await new Promise((ok) => { let p = 0; const t0 = performance.now(), f = (t) => { if (p) a.push(t - p); p = t; if (a.length >= 14 || t - t0 > 400) ok(0); else requestAnimationFrame(f); }; requestAnimationFrame(f); setTimeout(ok, 600); });
    a.sort((x, y) => x - y); return a.length ? 1000 / Math.max(4, a[a.length >> 1]) : 60;
  }

  async load(layout, world, progress) {
    const { renderer: r, scene } = this; this.layout = layout; this.world = world;
    this.hz = await this._refreshRate();
    setTownVariant({ low: this.quality === 'low' });
    const noise = this.noise = makeNoise(256); TOWN.uTownNoise.value = noise; progress?.(0.12);
    this.bake = new LightBake(r, layout, world); progress?.(0.25);
    this.ground = new Ground(this, layout, world, this.bake, noise);
    await this.ground.load(this.quality, (v) => progress?.(0.25 + v * 0.45)); progress?.(0.75);
    this.sky = new Sky(this); this.sky.build(noise, this.ground, this.quality);
    scene.environment = this.sky.makeEnv(r); scene.environmentIntensity = 1.35; progress?.(0.88);

    // 主光：冷色月光；阴影跟随玩家并做纹素对齐
    const T = TIER[this.quality], sun = this.sun = new THREE.DirectionalLight(MOON_COLOR, 1.25);
    sun.castShadow = true; sun.shadow.mapSize.set(T.shadow, T.shadow); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.035; sun.shadow.radius = 3.2;
    const c = sun.shadow.camera; c.near = 1; c.far = 130; this._shadowRange(T.range); scene.add(sun, sun.target);

    this.snow = new Snowfall(scene); this.snow.setCount(T.flakes); this.halos = new LampHalos(scene, layout);
    this.post = new Post(r, noise); this.loaded = true; this._applySize(); progress?.(1);
    if (typeof ResizeObserver !== 'undefined') { this._ro = new ResizeObserver(() => this.resize()); this._ro.observe(this.canvas); }
    window.visualViewport?.addEventListener('resize', () => this.resize());
    document.addEventListener('visibilitychange', () => this._settle(2000)); addEventListener('pageshow', () => { this.resize(); this._settle(2000); });
  }

  _shadowRange(k) { const c = this.sun.shadow.camera; c.left = c.bottom = -k; c.right = c.top = k; c.updateProjectionMatrix(); this.range = k; }

  /** 进入大厅前由 main 调用：预编译全部材质并真正画一帧，避免开局卡顿 */
  async warmup() {
    const r = this.renderer; if (!this.post) return;
    r.setRenderTarget(this.post.scene);
    try { await r.compileAsync(this.scene, this.camera); } catch (e) { console.warn('预编译失败', e); }
    r.setRenderTarget(null); this.render(0, null); this._settle(2000);
  }

  /** 进小屋之前先把那边的着色器编好 */
  async prepare(scene, camera) { const r = this.renderer; if (!this.post) return; r.setRenderTarget(this.post.scene); let p = null; try { p = r.compileAsync(scene, camera); } catch (e) { console.warn('预编译失败', e); } r.setRenderTarget(null); if (p) await p.catch(() => {}); this._settle(2000); }

  setQuality(q) {
    const auto = q === 'auto', next = auto ? this._guess() : q; this.auto = auto; this._relax(); this._perf.lock30 = false;
    if (next === this.quality) { this.scale = 1; return; }
    this._applyTier(next, true);
  }
  _applyTier(q, full) {
    this.quality = q; this.scale = 1; this._relax(); if (!this.loaded) return;
    const T = TIER[q]; if (full) setTownVariant({ low: q === 'low' }); else this._pendingVariant = true;      // 对局中不重编译，等回到大厅再换着色器变体
    const s = this.sun.shadow; if (s.mapSize.x !== T.shadow) { s.mapSize.set(T.shadow, T.shadow); s.map?.dispose(); s.map = null; } this._shadowRange(T.range);
    this.snow.setCount(T.flakes); this._force = true; this.resize();
  }

  /**
   * 尺寸变化时随便调几次都行。以画布的实际排版尺寸为准（Safari 地址栏伸缩、分屏、横竖屏都不会拉伸）；
   * 相机比例立刻跟上，渲染目标等尺寸稳定后在下一次 render 里重建，拖动过程中不会反复分配显存或闪黑。
   */
  resize() {
    const c = this.canvas, w = Math.max(1, c.clientWidth || innerWidth), h = Math.max(1, c.clientHeight || innerHeight), first = !this._css;
    const turned = !first && Math.abs(w / h - this._css[0] / this._css[1]) > 0.3; this._css = [w, h, devicePixelRatio || 1];
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    if (first || !this.post) this._applySize(); else this._sizeAt = performance.now() + (turned || this._force ? 0 : 140);
    this._force = false;
  }
  _applySize() {
    this._sizeAt = 0; const [w, h, dpr] = this._css, T = TIER[this.quality], r = this.renderer, d = Math.min(dpr, T.dpr, Math.sqrt(T.px / (w * h)));
    const pw = Math.max(2, Math.floor(w * d)), ph = Math.max(2, Math.floor(h * d));
    if (pw !== this.pw || ph !== this.ph || this.canvas.width !== pw) { r.setPixelRatio(1); r.setSize(pw, ph, false); this.pw = pw; this.ph = ph; }
    if (this.post) { this.post.configure(pw, ph, Math.min(T.samples, this._maxSamples()), T.levels); this.post.comp.uniforms.uSharp.value = T.sharp; }
    this._settle(900);
  }
  /** 半浮点 MSAA 支持的最大采样数因设备而异，直接问驱动 */
  _maxSamples() {
    if (this._ms === undefined) { this._ms = 4; try { const gl = this.renderer.getContext(), a = gl.getInternalformatParameter(gl.RENDERBUFFER, this.post.hdr ? gl.RGBA16F : gl.RGBA8, gl.SAMPLES); this._ms = a && a.length ? Math.max(...a) : 0; } catch { /* 保持默认 */ } }
    return this._ms;
  }

  // ---------- 对外小接口 ----------
  /** 短促点光：枪口、爆炸。固定 4 盏的池，不改变着色器 */
  flash(x, y, z, color = '#ffd9a0', intensity = 10, radius = 8, life = 0.12) {
    let f = this.flashes[0]; for (const k of this.flashes) if (k.life <= 0) { f = k; break; } else if (k.life / k.max < f.life / f.max) f = k;
    _c.set(color); f.c.set(_c.r, _c.g, _c.b).multiplyScalar(intensity); f.p.set(x, y, z, 1 / Math.max(0.25, radius * radius)); f.life = f.max = Math.max(0.03, life);
  }
  /** 在雪地上压出印子。strength 0–1；给了方向就是沿该方向拉长的鞋印/拖痕；dirt 0–1 为焦黑/湿痕 */
  stampSnow(x, z, radius, strength = 0.6, dirX = 0, dirZ = 0, dirt = 0) { this.ground?.stamp(x, z, radius, strength, dirX, dirZ, dirt); }
  /** 受击 0..1：画面边缘结霜、褪色（平滑过渡） */
  setHurt(v) { this._hurtT = Math.min(1, Math.max(0, v || 0)); }
  /** 瞄准 0..1：暗角加深、准星附近雪花变淡 */
  setFocus(v) { this._focusT = Math.min(1, Math.max(0, v || 0)); }

  /** 模拟事件：自动留下脚印、落地坑、弹坑。由 main 在事件分发处调用 */
  onEvent(ev, match) {
    if (!this.ground) return;
    const P = (i) => match?.players?.[i];
    switch (ev.type) {
      case 'step': { const p = P(ev.p); if (!p) return; const k = ev.surface === 'snow' ? 1 : ev.surface === 'road' || ev.surface === 'stone' ? 0.7 : 0.4; let dx = p.x - p.px, dz = p.z - p.pz, l = Math.hypot(dx, dz); if (l < 1e-3) { dx = -Math.sin(p.yaw); dz = -Math.cos(p.yaw); l = 1; } dx /= l; dz /= l; const s = (this.feet.get(ev.p) ?? 1) * -1; this.feet.set(ev.p, s); this.stampSnow(p.x - dz * 0.13 * s, p.z + dx * 0.13 * s, 0.21, 0.8 * k, dx, dz); break; }
      case 'land': { const p = P(ev.p); if (p) { this.stampSnow(p.x - 0.14, p.z, 0.24, 0.9, 0, 0); this.stampSnow(p.x + 0.14, p.z, 0.24, 0.9, 0, 0); } break; }
      case 'explode': if (ev.y - this.world.heightAt(ev.x, ev.z) < 2) { this.stampSnow(ev.x, ev.z, ev.r * 0.21, 1, 0, 0, 0.55); for (let i = 0; i < 17; i++) { const a = i * 2.4 + ev.x, q = ev.r * (0.16 + 0.021 * i), c = Math.cos(a), s = Math.sin(a), k = 1 - i / 22; this.stampSnow(ev.x + c * q, ev.z + s * q, 0.62 * k + 0.14, 0.9 * k, i < 6 ? 0 : c, i < 6 ? 0 : s, 0.3 * k); } } break;
      case 'impact': if (ev.mat === 'snow' && ev.y - this.world.heightAt(ev.x, ev.z) < 0.25) this.stampSnow(ev.x, ev.z, ev.slot === 0 ? 0.2 : 0.12, 0.7, ev.dx, ev.dz); break;
      case 'ko': { const p = P(ev.victim); if (p) this.stampSnow(p.x, p.z, 0.95, 0.7, Math.sin(p.yaw), Math.cos(p.yaw)); break; }
      case 'collectStart': case 'collectStop': { const p = P(ev.p); if (p) this.stampSnow(p.x - Math.sin(p.yaw) * 0.5, p.z - Math.cos(p.yaw) * 0.5, 0.5, 0.75); break; }
      default:
    }
  }

  update(dt, view) {
    if (!this.loaded) return; this.time += dt; const t = this.time, cam = this.camera;
    if (this._pendingVariant && view?.screen && view.screen !== 'match') { this._pendingVariant = false; setTownVariant({ low: this.quality === 'low' }); }
    TOWN.uTownTime.value = t; TOWN.uTownFire.value = 0.92 + 0.10 * Math.sin(t * 9.1) * Math.sin(t * 5.3 + 1) + 0.07 * Math.sin(t * 17.7 + 2) + 0.04 * Math.sin(t * 31);
    // 点闪光
    let n = 0; for (const f of this.flashes) { if (f.life <= 0) continue; f.life -= dt; if (f.life <= 0) continue; const k = f.life / f.max; TOWN.uTownFlashP.value[n].copy(f.p); TOWN.uTownFlashC.value[n].copy(f.c).multiplyScalar(k * k); n++; }
    // 大厅与领奖台：镜头左上方一盏柔和的补光，让角色正面清楚好看（对局中不占用）
    if (n < MAX_FLASH && (view?.screen === 'lobby' || view?.screen === 'results')) { const e = cam.matrixWorld.elements; TOWN.uTownFlashP.value[n].set(cam.position.x - e[0] * 1.9 + e[4] * 1.3, cam.position.y - e[1] * 1.9 + e[5] * 1.3, cam.position.z - e[2] * 1.9 + e[6] * 1.3, 1 / 196); TOWN.uTownFlashC.value[n].set(15, 12, 9); n++; }
    TOWN.uTownFlashN.value = n;
    // 阴影与脚印窗口的焦点
    const f = cam.getWorldDirection(this._v), l = Math.hypot(f.x, f.z) || 1, me = view?.me, far = this.range * 0.52;
    const fx = f.x / l, fz = f.z / l; let sx = cam.position.x + fx * far, sz = cam.position.z + fz * far, sy = Math.min(cam.position.y, 8) * 0.5;
    this._aimShadow(sx, sy, sz);
    this.ground.update(dt, me && me.rx !== undefined ? me.rx + fx * 8 : cam.position.x + fx * 6, me && me.rz !== undefined ? me.rz + fz * 8 : cam.position.z + fz * 6);
    this.hurt += (this._hurtT - this.hurt) * (1 - Math.exp(-(this._hurtT > this.hurt ? 26 : 5) * Math.max(dt, 0.0001))); this.focus += (this._focusT - this.focus) * (1 - Math.exp(-10 * dt));
  }

  /** 光空间纹素对齐，镜头移动时阴影边缘不会游动 */
  _aimShadow(x, y, z) {
    const s = this.sun, d = MOON_LIGHT_DIR; if (!this._bx) { this._bx = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), d).normalize(); this._by = new THREE.Vector3().crossVectors(d, this._bx).normalize(); }
    const X = this._bx, Y = this._by, q = (this.range * 2) / s.shadow.mapSize.x, a = Math.round((x * X.x + y * X.y + z * X.z) / q) * q, b = Math.round((x * Y.x + y * Y.y + z * Y.z) / q) * q, c = x * d.x + y * d.y + z * d.z;
    s.target.position.set(X.x * a + Y.x * b + d.x * c, X.y * a + Y.y * b + d.y * c, X.z * a + Y.z * b + d.z * c); s.position.copy(s.target.position).addScaledVector(d, 65); s.target.updateMatrixWorld(); s.updateMatrixWorld();
  }

  render(dt, view) {
    const r = this.renderer; r.info.reset(); if (this.lost) return;
    if (!this.post) { r.setRenderTarget(null); r.render(this.scene, this.camera); return; }
    this._pace(view); this._n = (this._n || 0) + 1; const css = this._css;
    if (this._n % 45 === 0 && (this.canvas.clientWidth !== css[0] || this.canvas.clientHeight !== css[1] || devicePixelRatio !== css[2])) this.resize();
    if (this._sizeAt && performance.now() >= this._sizeAt) this._applySize();
    // 阴影隔帧更新（低档隔两帧）：人物影子慢一帧看不出来，省掉一大半阴影开销
    r.shadowMap.autoUpdate = false; if (this._n % (this.quality === 'low' ? 3 : 2) === 0 || this._n < 4 || dt === 0) r.shadowMap.needsUpdate = true;
    const S = this.post.scene, w = Math.max(2, Math.round((this.pw * this.scale) / 2) * 2), h = Math.max(2, Math.round((this.ph * this.scale) / 2) * 2), vw = Math.min(w, S.width), vh = Math.min(h, S.height);
    S.viewport.set(0, 0, vw, vh); S.scissor.set(0, 0, vw, vh); S.scissorTest = vw < S.width || vh < S.height;
    // 在家园里时画小屋的场景，小镇的天空、雪花不用算
    const H = this.room, cam = H ? H.camera : this.camera;
    if (H) { const a = css[0] / css[1]; if (Math.abs(cam.aspect - a) > 1e-3) { cam.aspect = a; cam.updateProjectionMatrix(); } } else { this.sky.update(Math.max(1, vh / 720)); this.snow.update(this.camera, vh, view); }
    r.setRenderTarget(S); r.render(H ? H.scene : this.scene, cam);
    const U = this.post.comp.uniforms; U.uHurt.value = this.hurt; U.uFocus.value = Math.max(this.focus, view?.ads || 0); U.uExposure.value = this.exposure;
    this.post.render(vw / S.width, vh / S.height, this.time, cam.aspect); r.setRenderTarget(null);
  }

  /** 切屏、换画面、改尺寸之后先稳定一会儿再评估帧率，长帧不算数 */
  _settle(ms) { const P = this._perf; P.skip = performance.now() + ms; P.last = 0; P.ema = 0; P.tick = 0; P.bad = 0; }

  /** 根据真实帧间隔平滑调整分辨率；自动档在最低分辨率仍达不到时才降一档 */
  _pace(view) {
    const P = this._perf, now = performance.now(); if (view?.screen !== P.screen) { P.screen = view?.screen; this._settle(1600); }
    const ms = now - P.last, first = !P.last; P.last = now; if (first || document.hidden) return;
    if (ms > 180) { this._settle(1500); return; }                                                    // 从后台回来、系统弹窗、加载卡顿
    if (now < P.skip) return;
    const v = Math.min(ms, 50); P.ema = P.ema ? P.ema + (v - P.ema) * 0.05 : v; P.dev += (Math.abs(v - P.ema) - P.dev) * 0.05;
    P.tick += ms; if (P.tick < 500) return; const el = P.tick / 1000; P.tick = 0; P.hold = Math.max(0, P.hold - el); P.no120 = Math.max(0, P.no120 - el);
    if (now < P.skip + 900) return;
    // 目标：ProMotion 先争取 120（8.3 ms），争取不到就稳在 60；低电量模式被系统锁在 30 帧时，降画质没有意义
    const T = TIER[this.quality], pro = this.hz > 95 && P.no120 <= 0, budget = P.lock30 || this.hz < 45 ? 35.5 : pro ? 9.8 : 17.8, min = pro ? Math.max(T.min, 0.8) : T.min;
    if (P.ema > budget * 1.07) {
      P.good = 0; P.bad += el;
      if (this.scale > min + 0.005) {
        if (P.bad < 0.9) return;                                                                     // 偶发的一两次慢帧不理会
        const k = Math.min(0.96, Math.max(0.88, Math.sqrt(budget / P.ema))); P.cap = this.scale - 0.02; P.hold = Math.min(120, 12 * 1.7 ** P.fails++); this.scale = Math.max(min, this.scale * k); P.ema = budget; P.bad = 0.5;
      } else if (P.bad > 4) {
        if (pro) { P.back = Math.min(900, P.back * 3); P.no120 = P.back; this._relax(); } else {
          // 稳定在 33.3 ms：可能是系统锁 30 帧，也可能是真慢。先降一档试试，仍一动不动就认定是系统锁帧，把画质还回去
          const flat = Math.abs(P.ema - 33.4) < 1.6 && P.dev < 3, down = this.auto && !P.lock30 && this.quality !== 'low';
          if (flat && (P.from || !down)) { const q = P.from; P.lock30 = true; P.from = ''; if (q) this._applyTier(q, false); else this._relax(); } else if (down && P.ema > 21) { const q = this.quality; this._applyTier(ORDER[ORDER.indexOf(q) - 1], false); P.from = flat ? q : ''; }
        }
      }
    } else {
      P.bad = Math.max(0, P.bad - el * 2); P.good += el; const top = P.hold > 0 ? Math.min(1, P.cap) : 1; if (P.lock30 && P.ema < 24) P.lock30 = false; if (P.good > 6) P.from = '';
      if (P.good > 2.5 && this.scale < top) { this.scale = Math.min(top, this.scale + 0.025); P.good = 1.2; }
    }
  }
  _relax() { const P = this._perf; P.bad = 0; P.ema = 0; P.cap = 1; P.hold = 0; P.good = 0; P.fails = 0; }

  _restore() { if (!this.loaded) return; try { this.bake.run(); this.scene.environment = this.sky.makeEnv(this.renderer); this.ground.trails.clear(); } catch (e) { console.warn('恢复画面失败', e); } }
}
const _c = new THREE.Color();
