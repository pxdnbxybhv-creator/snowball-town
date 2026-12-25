// 装配与主循环。各模块接口见 docs/CONTRACT.md
import { TICK, MODES, BOT_NAMES, BOT_NAMES_EN, NIGHTMARE_WINS, nightmareOpen, XMAS, SLOT_NADE, armOf } from './config.js';
import { L } from './core/i18n.js';
import { clamp, lerp, dampAngle, wrapAngle } from './core/util.js';
import { loadSettings, saveSettings } from './core/settings.js';
import { Progress, randomLook } from './core/progress.js';
import { SKINS } from './data/skins.js';
import { LAYOUT } from './map/layout.js';
import { World } from './sim/world.js';
import { LocalMatch, playOptions } from './core/local.js';
import { Bots } from './sim/bots.js';
import { Nav } from './sim/nav.js';
import { xmasTeams } from './sim/xmas.js';
import { Stage } from './render/stage.js';
import { Town } from './map/town.js';
import { Characters } from './render/characters.js';
import { Fx } from './render/fx.js';
import { SiegeView, poseMobs } from './render/siege.js';
import { TRAPS, MOBS, BOSS_THEMES, SIEGE_WIN } from './data/siege.js';
import { GameAudio } from './audio/audio.js';
import { UI } from './ui/ui.js';
import { Input } from './control/input.js';
import { CameraRig } from './control/camera.js';
import { Online } from './net/online.js';
import { House } from './home/house.js';

const Q = playOptions(location);
const DBG = Q.has('dbg');
// 绘制接口持有对局引用。正式页面不允许在运行时替换塔防的帧回调。
if (!DBG) Object.freeze(SiegeView.prototype);
const num = (k, d) => (Q.has(k) ? +Q.get(k) : d);

const settings = loadSettings();
if (Q.has('q')) settings.quality = Q.get('q');
const progress = new Progress(settings); settings.look = progress.look(settings);
const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('view'));

/** 传给各模块的每帧视图信息 */
const view = {
  t: 0, dt: 0, alpha: 1, screen: 'loading',
  camera: /** @type {any} */ (null), me: /** @type {any} */ (null), meId: -1,
  camDist: 3, ads: 0, aim: { x: 0, y: 0, z: 0, enemy: -1, dist: 0, blocked: false, sx: 0, sy: 0 }, holdAim: false, ear: /** @type {any} */ (null),
  inputMode: 'kbm', scores: false, ghost: false,
};

const game = { settings, progress, ward: null, view, Q, state: 'boot', match: null, bots: null, lastOpts: null };
if (DBG) /** @type {any} */ (window).__game = game;

/** 隔离各模块：任何一个出错都不能拖垮主循环，画面必须继续。同一处最多记录 3 次 */
const faults = new Map();
function guard(name, fn) {
  try { fn(); } catch (e) { const n = (faults.get(name) || 0) + 1; faults.set(name, n); if (n <= 3) console.error(`[${name}]`, e); }
}
game.faults = faults;

/** 圣诞特供里各种小爆炸的震屏强度（火箭弹为 0.75） */
const KIND_SHAKE = { splash: 0.03, star: 0.06, pop: 0.3, shatter: 0.22, firework: 0.2, nade: 0.42, mortar: 0.3, works: 0.35, snowman: 0.4, salvo: 0.6 };
/** 衣柜镜头对准的高度（离脚底，米） */
const WARD_Y = { head: 1.25, face: 1.2, neck: 1.05, mood: 1.2, body: 0.9, back: 0.95, feet: 0.6 };

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r(0)));

async function boot() {
  const world = new World(LAYOUT), online = game.online = new Online(game, { enter: (m, b, o) => enter(m, b, o), lobby: () => toLobby(), results: () => toResults() });
  const house = game.house = new House(game, { enter: () => toHome(), exit: () => toLobby() });
  const ui = new UI(document.getElementById('ui'), settings, {
    house,
    start: (o) => startMatch(o), resume: () => resume(), quit: () => { online.leave(); toLobby(); }, rematch: () => { if (online.active) { toLobby(); ui.openRoom(); } else startMatch(game.lastOpts); }, online,
    order: (o) => order(o), shop: (on) => setShop(on), place: (id) => startPlace(id),   // 无尽抵御
    skin: (id) => { settings.skin = id; saveSettings(settings); house.link.faceSoon(); if (game.state === 'lobby') characters.showLobby(id, LAYOUT.lobby, settings.look, game.ghoul); },
    progress,
    // 衣柜：界面改好 settings.look 后调用 look()；wardrobe(部位|null) 拉近镜头并转到对应朝向；spin(弧度) 手动转身
    look: () => { saveSettings(settings); house.link.faceSoon(); if (game.state === 'lobby') characters.showLobby(settings.skin, LAYOUT.lobby, settings.look, game.ghoul); },
    wardrobe: (slot) => { game.ward = slot; if (slot && game.ghoul) { game.ghoul = false; characters.showLobby(settings.skin, LAYOUT.lobby, settings.look); } characters.turnTo?.(slot === 'back' ? Math.PI * 0.86 : 0); },
    spin: (d) => characters.spin?.(d),
    side: (ghoul) => { saveSettings(settings); if (game.state === 'lobby' && game.ghoul !== ghoul) { game.ghoul = ghoul; characters.showLobby(settings.skin, LAYOUT.lobby, settings.look, ghoul); } },
    settings: () => { saveSettings(settings); house.link.faceSoon(); if (rig.want !== !!settings.highView) setHigh(!!settings.highView, game.match && view.me?.alive ? view.me : null); stage.setQuality(settings.quality); stage.resize(); audio.applySettings(); },
    sound: (n) => audio.ui(n),
    pause: () => pause(),
  });
  ui.show('loading');
  const weights = { stage: 0.35, town: 0.4, characters: 0.15, fx: 0.1 }, got = {};
  const prog = (k) => (v) => { got[k] = v; let s = 0; for (const i in weights) s += weights[i] * (got[i] || 0); ui.progress(s, L('正在布置小镇', 'Decorating the town')); };
  ui.progress(0, L('正在布置小镇', 'Decorating the town'));
  const stage = new Stage(canvas, settings); view.camera = stage.camera; stage.resize();
  await stage.load(LAYOUT, world, prog('stage')); await nextFrame();
  const town = new Town(stage, LAYOUT, world); await town.load(prog('town')); await nextFrame();
  const characters = new Characters(stage, world); await characters.load(prog('characters')); await nextFrame();
  const siegeView = new SiegeView(stage, world, town, characters);
  const fx = new Fx(stage, world); await fx.load(prog('fx')); fx.sv = siegeView; await nextFrame();
  Nav.for(world);   // 预建导航网格，按 world 缓存，开局不再卡顿
  const audio = new GameAudio(settings);
  const input = new Input(canvas, settings); input.slots = (p) => [0, 1, 2, 3, SLOT_NADE].filter((i) => game.match?.hasSlot(p, i));
  const rig = new CameraRig(stage.camera, world, settings);
  Object.assign(game, { world, ui, stage, town, characters, fx, audio, input, rig, layout: LAYOUT, startMatch, toLobby, resume, pause });

  view.muzzle = (id, out) => (characters.muzzleWorld ? characters.muzzleWorld(id, out) : null);
  const unlock = () => guard('audio.unlock', () => audio.unlock());
  for (const e of ['pointerdown', 'touchend', 'keydown', 'click']) window.addEventListener(e, unlock, { passive: true, capture: true });
  addEventListener('resize', () => stage.resize());
  addEventListener('orientationchange', () => setTimeout(() => stage.resize(), 250));
  for (const e of ['gesturestart', 'gesturechange', 'dblclick']) document.addEventListener(e, (x) => x.preventDefault(), { passive: false });
  input.onMode = (m) => { view.inputMode = m; ui.setInputMode(m); };
  view.inputMode = input.mode; ui.setInputMode(input.mode);
  input.onPause = () => pause(); input.onPick = (i) => ui.hud.x.take(i); input.onAct = siegeAct;

  // ---------- 无尽抵御：商店、陷阱摆放与按键；规则在 js/sim/siege.js，界面在 js/ui/siege.js ----------
  /** 所有花钱和使用道具都走这里：单机直接交给规则，联机发给服务器（返回空字符串表示已接受或已发出） */
  function order(o) { const m = game.match; return !m?.siege ? 'bad' : m.net ? (online.send({ t: 'sg', o }), '') : m.siege.order(0, o); }
  function setShop(on, relock = true) {
    if (!game.match?.siege || game.auto) on = false; if (on === !!game.shop) return; if (on) endPlace();
    game.shop = on; input.free = on; input.held.clear(); ui.hud.sg.open(on); if (on) { if (document.pointerLockElement) document.exitPointerLock(); } else if (relock && input.enabled) input.lock();
  }
  function startPlace(id) { setShop(false); game.place = { id }; input.placing = true; input.aimToggle = false; ui.hud.sg.placing(id, ''); }
  function endPlace() { if (!game.place) return; game.place = null; input.placing = false; input.aimToggle = false; game.holdOff = true; siegeView.place = null; ui.hud.sg.placing(null); }
  function siegeAct(name, v) {
    const m = game.match; if (game.state !== 'match' || !m?.siege || game.auto) return; const me = m.players[0];
    if (name === 'close') { if (game.shop) setShop(false); else endPlace(); } else if (name === 'nav') ui.hud.sg.nav(v); else if (name === 'shop') setShop(!game.shop);
    else if (name === 'ready') order({ k: 'ready', on: !m.siege.ready.has(0) }); else if (name === 'item' && me.sg.bag[v] > 0) order({ k: 'use', id: v });
  }
  /** 炮塔和指挥位上按住就开火；开着商店或正在摆陷阱时，开火键不打出去 */
  function siegeCmd(dt, act, me, c, m) {
    const S = me.sg, G = game; G.sgFire = act.fireTap ? 0.05 : Math.max(0, (G.sgFire || 0) - dt); G.sgUse = act.colTap ? 0.05 : Math.max(0, (G.sgUse || 0) - dt); c.collect = act.collect || G.sgUse > 0;
    if (S.gun >= 0 || S.helm) { dropHold(); c.fire = act.fire || G.sgFire > 0; } if (G.shop) { c.fire = false; act.aim = false; return; }
    const P = G.place; if (!P) return; c.fire = false; G.holdOff = act.fire; if (act.aim || S.gun >= 0 || S.helm) { endPlace(); act.aim = false; return; }
    const A = rig.aim, x = Math.round(A.x * 10) / 10, z = Math.round(A.z * 10) / 10, why = m.siege.canTrap(P.id, x, z) || (S.coins < TRAPS[P.id].cost ? 'coins' : '');
    siegeView.place = { id: P.id, x, z, yaw: Math.atan2(x, z), ok: !why }; ui.hud.sg.placing(P.id, why);
    if (act.fireTap) { order({ k: 'trap', id: P.id, x, z }); if (S.coins < TRAPS[P.id].cost) endPlace(); }
  }
  function siegeEvent(e, me, m) {
    const near = (r) => 1 - clamp(Math.hypot(e.x - me.x, e.z - me.z) / r, 0, 1);
    if (e.type === 'foeHit' && e.victim === 0) { rig.addShake(clamp(e.dmg / 60, 0.12, 0.7)); game.hurt = 0.35; } else if (e.type === 'slam') rig.addShake(0.8 * near(16)); else if (e.type === 'stomp') rig.addShake(0.3 * near(26)); else if (e.type === 'slide') { if (Math.hypot(me.x, me.z) < e.r + 4) rig.addShake(0.55); } else if (e.type === 'mobSpawn') { if (MOBS[e.kind].boss) rig.addShake(0.35); }
    else if (e.type === 'towerHit' && m.siege.on(me)) rig.addShake(clamp(e.dmg / 260, 0.02, 0.3)); else if (e.type === 'gunFire' && e.p === 0) rig.recoil(e.slot);
    else if (e.type === 'wave') { setShop(false); guard('audio.music', () => audio.music(e.theme in BOSS_THEMES ? 'overtime' : 'match')); } else if (e.type === 'cleared') guard('audio.music', () => audio.music('match')); else if (e.type === 'fall' || (e.type === 'downed' && e.p === 0)) { setShop(false); endPlace(); }
  }

  function startMatch(o) {
    online.leave(); if (o.difficulty === 'nightmare' && !nightmareOpen(settings) && !DBG) o = { ...o, difficulty: 'hard' };
    game.lastOpts = { ...o }; progress.end();      // 中途重开：上一局已发生的数据照样累计
    if (game.match) game.match.dispose();
    const xmas = o.mode === 'xmas', side = xmas ? (o.side ? 1 : 0) : 0, mode = o.mode, siege = mode === 'siege', n = siege ? 1 : MODES[mode].players, seed = num('seed', (Math.random() * 1e9) | 0);
    const names = [...L(BOT_NAMES, BOT_NAMES_EN)].sort(() => Math.random() - 0.5), skins = SKINS.map((s) => s.id).filter((i) => i !== settings.skin).sort(() => Math.random() - 0.5);
    const teams = xmas ? xmasTeams(side) : null;
    const roster = [{ name: settings.name || L('你', 'You'), team: side, bot: false, skin: settings.skin, look: settings.look }];
    for (let i = 1; i < n; i++) roster.push({ name: names[i % names.length], team: teams ? teams[i] : i % 2, bot: true, skin: skins[(i - 1) % skins.length], look: randomLook() });
    const match = new LocalMatch({ world, layout: LAYOUT, mode, roster, seed, rules: xmas || siege ? { level: o.difficulty } : undefined });
    if (Q.has('auto')) match.players[0].bot = true;          // 调试：让 AI 代打
    enter(match, new Bots(match, o.difficulty, seed + 1, { relative: xmas }), { auto: Q.has('auto'), side });
    for (let s = num('skip', 0); s > 0; s -= TICK) { game.bots.update(TICK); match.step(TICK); if (s > 0.6) match.drain(); }
  }

  let soloRound = null;
  /** 对局对象备好之后的部分，单机和联机共用；resume 为断线后接着打同一局 */
  function enter(match, bots, { auto = false, side = 0, resume = false } = {}) {
    game.match = match; game.bots = bots; game.auto = auto; house.pay = null;
    soloRound = !match.net && !auto && !DBG && !Q.has('speed') && !Q.has('skip') && !Q.has('freeze') && house.ready ? house.beginSolo(match) : null;
    if (resume) progress.follow(match); else { if (match.net) progress.end(); progress.begin(match, !auto); } game.emoteAt = -9; game.ward = null; closePick(); game.side0 = side;
    view.me = match.players[0]; view.meId = 0; game.acc = 0; game.overT = 0;
    for (const p of match.players) { p.rx = p.x; p.ry = p.y; p.rz = p.z; p.ryaw = p.yaw; }
    game.shop = false; game.place = null; input.free = input.placing = false; input.siege = !!match.siege;
    fx.reset(); characters.setMatch(match); siegeView.setMatch(match.siege ? match : null); ui.bindMatch(match, LAYOUT); rig.want = !!settings.highView; rig.reset(view.me); dropHold();
    setState('match'); ui.show('hud'); input.enable(true); input.lock(); guard('audio.music', () => audio.music('match')); audio.pause(false);
  }

  function toLobby() {
    progress.end(); game.ward = null; closePick(); game.ghoul = settings.mode === 'xmas' && !!settings.side;
    if (game.match) { game.match.dispose(); game.match = null; }
    view.me = null; view.meId = -1; fx.reset(); siegeView.setMatch(null); input.free = input.placing = input.siege = false; input.enable(false);
    characters.showLobby(settings.skin, LAYOUT.lobby, settings.look, game.ghoul); setState('lobby'); ui.show('menu'); guard('audio.music', () => audio.music('menu')); audio.pause(false); house.flush();
  }

  /** 切到家园画面：3D 小屋由 js/home/ 负责，小镇停画 */
  function toHome() { online.leave(); game.ward = null; input.enable(false); setState('home'); ui.show('home'); guard('audio.music', () => audio.music('menu')); }

  function toResults() {
    const m = game.match, r = m.ranking(), team = m.mode !== 'ffa';
    const winners = team ? (m.winner < 0 ? r : r.filter((p) => p.team === m.winner)) : r;
    const top = winners.slice(0, team ? 5 : 3).map((p) => ({ skin: p.skin, look: p.look, team: m.x || m.siege ? -1 : p.team, ghoul: !!m.x && p.team === 1, name: p.name, me: p.id === 0 }));
    const won = m.siege ? m.siege.kept >= SIEGE_WIN : team ? m.winner === m.players[0].team : m.winner === 0;
    if (m.siege) { const B = settings.siegeBest = { ...settings.siegeBest }, k = m.players.filter((p) => !p.gone).length > 1 ? 'team' : game.lastOpts.difficulty; game.record = !game.auto && m.siege.kept > (B[k] || 0); if (game.record) { B[k] = m.siege.kept; saveSettings(settings); } setShop(false, false); endPlace(); input.siege = false; }
    // 困难难度赢满场次解锁噩梦；progress 只在困难获胜且尚未解锁时给界面
    let night = null;
    if (won && !m.siege && !game.auto && game.lastOpts.difficulty === 'hard' && !nightmareOpen(settings)) {
      settings.hardWins = (settings.hardWins || 0) + 1; saveSettings(settings);
      night = { wins: settings.hardWins, need: NIGHTMARE_WINS, unlocked: nightmareOpen(settings) };
    }
    progress.end({ finished: true, won, mode: m.mode, difficulty: game.lastOpts.difficulty });
    input.enable(false); fx.reset(); siegeView.setMatch(null); characters.showPodium(top, LAYOUT.podium, won);
    setState('results'); ui.show('results', { match: m, won, top, record: !!m.siege && game.record, best: m.siege ? settings.siegeBest : null, progress: night, gained: game.auto ? [] : [...progress.gained] }); guard('audio.music', () => audio.music('results'));
    // 金币：联机由服务器结算（可能已经先到了），单机报上去领
    if (m.net) { if (house.pay) ui.home.paid(house.pay); } else if (soloRound) house.solo(m, soloRound); house.flush();
  }

  /** 做表情：角色动作 + 头顶气泡；纯表现，不进模拟 */
  function emote(p) {
    const e = { type: 'emote', p: p.id, mood: p.look?.mood || 'wink', t: game.match.time };
    if (p.id === 0 && game.match.net) online.send({ t: 'emote' });
    guard('characters.ev', () => characters.onEvent(e, game.match, view)); guard('ui.ev', () => ui.onEvent(e, game.match, view)); guard('audio.ev', () => audio.onEvent(e, game.match, view));
  }

  function pause() { if (game.state !== 'match' || game.paused || game.match.state === 'over') return; setShop(false, false); endPlace(); game.paused = true; dropHold(); input.enable(false); ui.show('pause'); if (!game.match.net) audio.pause(true); }   // 联机停不下来，只是松开按键
  function resume() { if (!game.paused) return; game.paused = false; ui.show('hud'); if (!game.pick) { input.enable(true); input.lock(); } audio.pause(false); }

  /** 圣诞特供：真人击倒捣蛋鬼后选能力。开卡期间模拟停住，选完继续；排队的下一组隔一小会儿再弹 */
  function pickFlow(dt, m) {
    input.picking = false; if (m.net) { input.picking = !!m.x && ui.hud.x.offering; return; }   // 联机停不下来：卡条由 HUD 显示，边打边选
    // 捣蛋鬼的大招在倒计时里（选了捣蛋鬼阵营）或变身完成后三选一；人类每次击倒选能力卡
    const x = m.x && !game.auto && m.state !== 'over' ? m.x : null, ult = x && x.ultOfferFor(0), cards = ult || (x && m.state === 'playing' ? x.offerFor(0) : null); if (!cards) { game.pickT = 0; view.combo = game.combo = null; return; }
    if (game.pick) return;
    const X = m.players[0].xs;
    if (!ult && settings.comboPick) {   // 连杀读条：每多一次击倒就重新计时
      const C = game.combo; if (!C || C.n !== X.pending) game.combo = { n: X.pending, until: m.time + XMAS.combo };
      const left = game.combo.until - m.time; view.combo = { n: X.pending, k: clamp(left / XMAS.combo, 0, 1) }; if (left > 0) return;
    } else if ((game.pickT = (game.pickT || 0) + dt) < 0.45) return;
    view.combo = game.combo = null; game.pick = true; input.enable(false); const total = ult ? 1 : X.pending; let nth = 0;
    // 攒下的卡在暂停里连着选完，再一起回到战斗
    const show = (list) => {
      nth++; audio.ui('perkopen');
      const done = (i) => {
        if (!game.pick || game.match !== m) return; const k = clamp(i | 0, 0, list.length - 1); if (!(ult ? m.x.chooseUlt(0, k) : m.x.choose(0, k))) return;
        const next = ult ? null : m.x.offerFor(0); if (next) { show(next); return; } closePick(); input.enable(true); input.lock();
      };
      if (ui.pickPerk) guard('ui.pick', () => ui.pickPerk({ cards: [...list], me: m.players[0], ult: !!ult, nth, total }, done)); else done(0);
    };
    show(cards);
  }
  function closePick() { view.combo = game.combo = null; if (game.pick) guard('ui.pick', () => ui.closePerk?.()); game.pick = false; game.pickT = 0; }
  function setState(s) { game.state = s; game.paused = false; view.screen = s; game.hurt = 0; if (s !== 'match') stage.setHurt?.(0); }

  let last = performance.now();
  const freeze = Q.has('freeze');
  function frame(now) {
    requestAnimationFrame(frame);
    const raw = (now - last) / 1000; last = now;
    tick(clamp(raw, 0, 0.1));
  }
  function tick(dt) {
    view.dt = dt; view.t += dt;
    const m = game.match;
    if (game.state === 'home') {
      online.update(); guard('home', () => house.update(dt)); guard('ui', () => ui.update(dt, view, null)); guard('audio', () => audio.update(dt, view, null)); guard('render', () => stage.render(dt, view)); game.frames = (game.frames || 0) + 1; return;
    }
    if (game.state === 'match') matchFrame(game.paused && !m.net ? 0 : dt, m); else staticCam(game.state === 'results' ? LAYOUT.podium.cam : LAYOUT.lobby.cam, dt);
    if (Q.has('cam')) { const c = Q.get('cam').split(',').map(Number); stage.camera.position.set(c[0], c[1], c[2]); stage.camera.lookAt(c[3], c[4], c[5]); stage.camera.updateMatrixWorld(); view.camDist = 9; }
    const live = game.state === 'match' ? m : null, vd = (game.paused && !live?.net) || game.pick ? 0 : dt; online.update();
    guard('town', () => town.update(vd, view, live)); guard('characters', () => characters.update(vd, view, live));
    guard('siege', () => siegeView.update(vd, view, live)); guard('fx', () => fx.update(vd, view, live)); guard('stage', () => stage.update(vd, view, live));
    guard('ui', () => ui.update(dt, view, live)); guard('audio', () => audio.update(dt, view, live));
    guard('render', () => stage.render(dt, view));
    game.frames = (game.frames || 0) + 1;
  }
  game.tick = tick;

  let wardK = 0, wardY = 0;
  function staticCam(c, dt) {
    const cam = stage.camera, sway = Math.sin(view.t * 0.25) * 0.12, wide = cam.aspect < 1, W = game.state === 'lobby' && game.ward;
    // 竖屏时后退，保证角色完整可见
    const k = wide ? 1.35 : 1; let x = c.tx + (c.x - c.tx) * k + sway, y = c.ty + (c.y - c.ty) * k + Math.sin(view.t * 0.19) * 0.05, z = c.tz + (c.z - c.tz) * k, tx = c.tx, ty = c.ty, tz = c.tz;
    // 衣柜：镜头推到角色面前；横屏把角色让到右侧，竖屏让到上方，给面板留位置
    const q = 1 - Math.exp(-6 * dt); wardK += ((W ? 1 : 0) - wardK) * q; if (W) wardY += ((WARD_Y[game.ward] ?? 0.95) - wardY) * q;
    if (wardK > 0.002 && game.state === 'lobby') {
      const s = LAYOUT.lobby, e = wardK * wardK * (3 - 2 * wardK), fl = world.heightAt(s.x, s.z), d = wide ? 4.6 : 3.7, dx = c.x - s.x, dz = c.z - s.z, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l;
      const off = wide ? 0 : Math.min(0.62, 0.36 * cam.aspect), low = wide ? 0.75 : 0, px = s.x - uz * off, pz = s.z + ux * off;   // off 沿镜头左侧平移目标点，角色就落在画面右侧
      x = lerp(x, px + ux * d, e); z = lerp(z, pz + uz * d, e); y = lerp(y, fl + wardY + 0.22, e); tx = lerp(tx, px, e); tz = lerp(tz, pz, e); ty = lerp(ty, fl + wardY - low, e);
    }
    cam.position.set(x, y, z); cam.lookAt(tx, ty, tz);
    const fov = c.fov || 50; if (cam.fov !== fov) { cam.fov = fov; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld(); view.camDist = 9; view.ads = 0;
  }

  /** 高位视角的开关（按键、触屏按钮、设置共用），记在设置里 */
  function setHigh(on, me) { settings.highView = on; saveSettings(settings); if (me) rig.setHigh(on, me); else rig.want = rig.high = on; }

  /** 火箭筒和榴弹炮：按住只瞄准，松开才发射。按住时换枪、装填或收雪算取消；冷却没好时松手，最多等 0.6 秒补发 */
  function holdFire(dt, act, me) {
    const G = game, on = settings.holdFire && !!armOf(me.slot).hold; if (!act.fire) G.holdOff = false;
    if (G.holdSlot >= 0 && (!on || G.holdSlot !== me.slot || act.reload || act.collect)) { dropHold(); G.holdOff = act.fire; }
    if (!on) { G.shotT = 0; return act.fire && !G.holdOff; }
    if ((act.fire || act.fireTap) && !G.holdOff) { G.holdSlot = me.slot; G.shotT = 0; }
    if (!act.fire && G.holdSlot >= 0) { G.holdSlot = -1; G.shotT = 0.6; }
    view.holdAim = G.holdSlot >= 0; G.shotT = Math.max(0, G.shotT - dt); return G.shotT > 0;
  }
  function dropHold() { game.holdSlot = -1; game.holdOff = false; game.shotT = 0; view.holdAim = false; }

  function matchFrame(dt, m) {
    const me = view.me, act = input.poll(dt, me), lk = input.takeLook(); view.scores = input.scores; if (!me.alive || !input.enabled) dropHold();
    if (!game.auto) {
      if (me.alive) {
        rig.look(lk.x, lk.y, dt, m, me, input.mode, Math.abs(act.mx) + Math.abs(act.mz) > 0.1);
        const c = me.cmd, A = rig.aim; c.mx = act.mx; c.mz = act.mz; c.yaw = rig.yaw; c.pitch = rig.facing; c.ax = A.x; c.ay = A.y; c.az = A.z;
        if (act.emote && view.t - game.emoteAt > 1.6) { game.emoteAt = view.t; emote(me); }
        if (act.view) setHigh(!rig.want, me);
        if (m.x && me.team === 1) { act.aim = false; input.aimToggle = false; c.aim = c.aim || act.aimHold; }   // 捣蛋鬼：瞄准键是飞扑
        // 镰刀有冷却：点得早或点得短也算数，缓冲 0.22 秒
        game.fireBuf = act.fireTap ? 0.22 : Math.max(0, (game.fireBuf || 0) - dt); const chop = m.x && me.team === 1 && game.fireBuf > 0;
        // 抢礼物：扛着礼包时开火键是放下。刚扛起的 0.4 秒内（连点会顺延，最多 1.5 秒）、以及之前就按着的那一下都不算，免得边打边捡时马上又扔掉；放下后松开之前也不会接着开火
        if (me.parcel >= 0) { if (game.haul !== me.parcel) { game.haul = me.parcel; game.haulT = 0.4; game.haulAge = 0; } game.haulAge += dt; if (game.haulT > 0 && act.fireTap && game.haulAge < 1.5) game.haulT = 0.4; game.haulT -= dt; if (game.haulT > 0) { game.fireBuf = 0; game.haulOff = act.fire; } else if (!act.fire) game.haulOff = false; dropHold(); game.holdOff = act.fire; c.fire = !game.haulOff && (act.fire || game.fireBuf > 0); }
        else { game.haul = -1; c.fire = holdFire(dt, act, me) || chop; }
        c.jump = act.jump; const cast = m.x && me.team === 1 && (game.ultTap = game.ultTap || act.colTap); c.collect = act.collect || !!cast;   // 捣蛋鬼：收雪键放大招，点一下锁存到模拟步
        c.reload = act.reload; c.upgrade = act.upgrade; if (act.slot >= 0) c.slot = act.slot; if (m.siege) siegeCmd(dt, act, me, c, m);
      }
    } else if (me.alive) { rig.yaw = dampAngle(rig.yaw, me.yaw, 8, dt); rig.pitch = lerp(rig.pitch, me.pitch - 0.05, 0.1); }
    pickFlow(dt, m);
    if (!freeze && !game.pick) {
      game.acc += dt * num('speed', 1) * (m.rate || 1); let n = 0;
      while (game.acc >= TICK && n++ < 12) { game.bots.update(TICK); m.step(TICK); me.cmd.slot = -1; if (m.x) { me.cmd.aim = false; if (game.ultTap) { game.ultTap = false; me.cmd.collect = false; } } game.acc -= TICK; }
      if (n >= 12) game.acc = 0;
    }
    const a = freeze ? 1 : clamp(game.acc / TICK, 0, 1); view.alpha = a; if (m.net) m.frame(dt, a);
    for (const p of m.players) {
      p.rx = lerp(p.px, p.x, a); p.ry = lerp(p.py, p.y, a); p.rz = lerp(p.pz, p.z, a);
      p.ryaw = p.id === 0 && !game.auto ? rig.yaw : p.ryaw + wrapAngle(p.yaw - p.ryaw) * (1 - Math.exp(-22 * dt));
    }
    if (m.siege && !m.net) poseMobs(m, a, dt);
    if (m.net) { me.rx += m.err.x; me.ry += m.err.y; me.rz += m.err.z; }   // 预测和服务器的偏差慢慢抹平
    const evs = m.drain();
    for (const e of evs) {
      if (e.type === 'spawn' && e.p === 0) { rig.reset(me); me.ryaw = me.yaw; }
      if ((e.type === 'shoot' || e.type === 'throw') && e.p === 0) { rig.recoil(e.slot); if (armOf(e.slot).hold) { game.shotT = 0; me.cmd.fire = false; } }
      if (e.type === 'hit' && e.victim === 0) rig.addShake(clamp(e.dmg / 60, 0.12, 0.7));
      if (e.type === 'explode') rig.addShake((e.kind ? KIND_SHAKE[e.kind] ?? 0.2 : 0.75) * (1 - clamp(Math.hypot(e.x - me.x, e.z - me.z) / 22, 0, 1)));
      if (e.type === 'land' && e.p === 0) rig.addShake(clamp((e.v - 4) / 30, 0, 0.3));
      if (e.type === 'hit' && e.victim === 0) game.hurt = 0.35;
      if (m.siege) { siegeEvent(e, me, m); guard('siege.ev', () => siegeView.onEvent(e, m)); }
      if (!(e.type === 'explode' && (e.kind === 'splash' || e.kind === 'star'))) guard('stage.ev', () => stage.onEvent?.(e, m)); guard('town.ev', () => town.onEvent(e, m)); guard('characters.ev', () => characters.onEvent(e, m, view));
      guard('fx.ev', () => fx.onEvent(e, m, view)); guard('ui.ev', () => ui.onEvent(e, m, view)); guard('audio.ev', () => audio.onEvent(e, m, view));
      progress.onEvent(e);
      if (e.type === 'ko' && e.attacker > 0 && m.players[e.attacker].bot && m.players[e.attacker].look?.mood && Math.random() < 0.3) { const b = m.players[e.attacker]; if (b.alive) emote(b); }
      if (e.type === 'overtime') guard('audio.music', () => audio.music('overtime'));
    }
    if (dt > 0) { const got = progress.tick(dt); if (got.length) { guard('ui.ach', () => ui.achieved?.(got)); guard('audio.ach', () => audio.ui('unlock')); } }
    if (me.alive) rig.update(dt, m, me, act.aim); else rig.death(dt, me.rx, me.ry, me.rz, !m.siege && me.killer > 0 ? m.players[me.killer] : null);
    view.camDist = rig.seen; view.ear = rig.hi > 0.5 && me.alive ? (game.ear || (game.ear = { x: 0, y: 0, z: 0 })) : null; if (view.ear) { view.ear.x = me.rx; view.ear.y = me.ry + 1.6; view.ear.z = me.rz; } view.ads = rig.ads; Object.assign(view.aim, rig.aim);
    game.hurt = Math.max(0, (game.hurt || 0) - dt * 0.9);
    stage.setHurt?.(me.alive ? Math.min(1, low(me, m) * 0.8 + game.hurt) : 1);
    if (m.state === 'over' && (!game.paused || m.net)) { game.overT += dt; if (game.overT > 3.2 && !Q.has('stay')) toResults(); }
  }

  /** 画面边缘泛红的程度：0 健康，1 危急 */
  function low(p, m) {
    if (m.siege) return Math.max(0, 1 - p.hp / (m.siege.hpMax(p) * 0.45));
    if (!m.x) return Math.max(0, 1 - p.hp / 45); const X = p.xs;
    return p.team === 1 || m.x.final?.p === p.id ? Math.max(0, 1 - p.hp / (X.hpMax * 0.45)) : X.turnUntil > 0 ? 1 : X.hearts <= 1 ? 0.35 : 0;
  }

  // 预编译着色器，避免开局卡顿
  if (stage.warmup) await stage.warmup();
  ui.progress(1, L('准备好了', 'Ready'));
  toLobby(); online.hub?.start(); house.link.peek(); if (online.invite) ui.openRoom();
  if (Q.has('start')) startMatch({ mode: Q.get('start') || 'ffa', difficulty: Q.get('diff') || 'normal', side: num('side', settings.side) });
  if (Q.has('ui') && Q.get('ui') === '0') document.getElementById('ui').style.display = 'none';
  /** @type {any} */ (window).__ready = true;
  requestAnimationFrame((t) => { last = t; frame(t); });
}

boot().catch((e) => {
  console.error(e);
  const d = document.createElement('div'); d.className = 'fatal'; d.setAttribute('role', 'alert');
  d.textContent = /webgl/i.test(String(e)) ? L('这个浏览器没有开启 WebGL 2，无法运行游戏。请换用最新版的 Safari、Chrome 或 Edge。', 'WebGL 2 is not available in this browser. Please try the latest Safari, Chrome or Edge.') : L(`载入失败：${e && e.message || e}。请刷新重试。`, `Failed to load: ${e && e.message || e}. Please refresh.`);
  document.body.append(d);
});
