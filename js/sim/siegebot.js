// 无尽抵御：替人守塔的 AI。联机时有人离开由它接手；批量模拟（tools/siege-sim.mjs）也用它。
// 复用 bots.js 的 Brain 存放难度与随机数，自己决定：备战时买什么、打起来站哪里、瞄准谁。
import { PLAYER, WEAPONS } from '../config.js';
import { clamp, wrapAngle } from '../core/util.js';
import { GUNS, GUN_IDS, GUN, ARMS, ARM, COAT, CORE_IDS, TRAPS, ITEMS, TOWER, towerAt, SIDES, themeOf } from '../data/siege.js';
import { Flow } from './siegeflow.js';

const EYE = PLAYER.eye;
/** 由 Brain.update 调用。b.opt（可选）供模拟工具限制行为：{ gun:false 不上炮塔, buy:[...] 只买这些, still:true 什么都不做 } */
export function siegeBrain(b, dt, t) {
  const p = b.p, m = b.m, S = m.siege, c = p.cmd, G = b.sg || (b.sg = { role: '', roleT: 0, buyT: t + 1 + b.rng() * 2, tgt: -1, tgtT: 0, ex: 0, ey: 0, eT: 0, on: 0, eUp: false, sx: 0, sz: 0, los: false, losT: 0, wantT: 0 }), O = b.ai.opt.siege || {};
  c.slot = -1; c.jump = c.reload = c.collect = c.upgrade = c.aim = false; c.fire = false; c.mx = c.mz = 0; if (O.still) return;
  if (S.phase === 'build') build(b, G, S, p, t, O); else if (t >= G.itemT || G.itemT === undefined) { G.itemT = t + 1.5; useItems(b, S, p); }
  if (t >= G.roleT) { G.roleT = t + 1.2 + b.rng() * 0.6; role(b, G, S, p, O); }
  // 走到位
  const mine = p.sg.gun >= 0 ? 'gun' + p.sg.gun : p.sg.helm ? 'helm' : '';
  if (mine && mine !== G.role) { c.collect = !p.sg.eHeld; } else if (!mine) {
    const s = G.role.startsWith('gun') ? S.seatAt(+G.role[3]) : G.role === 'helm' ? { x: 0, z: 0 } : { x: G.sx, z: G.sz }, dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz);
    if (!S.on(p)) { const q = S.inner(p.x, p.z, 1); walk(c, p, b, q.x, q.z); c.jump = true; }
    else { if (d > (G.role === 'free' ? 0.12 : 0.35)) walk(c, p, b, s.x, s.z); if (G.role !== 'free' && d < 1) c.collect = !p.sg.eHeld; }
  }
  aim(b, G, S, p, c, dt, t); if (p.sg.helm || (p.sg.gun >= 0 && S.helm < 0 && O.steer !== false)) steer(b, G, S, p, c, t);
}

/** 转塔：塔脚下围了几个人就一直转，用塔角把他们甩出去；平时挑一个让炮塔照顾到最多捣蛋鬼的角度。在指挥时四座炮塔都算，自己坐在炮塔上时只算自己这座 */
function steer(b, G, S, p, c, t) {
  if (t >= (G.whT || 0)) { G.whT = t + 0.5; let k = 0; for (const q of S.mobs.list) if (!q.T.boss && !q.T.air && q.state === 'go' && S.wall(q.x, q.z) < 2.8) k++; G.whirl = k >= (b.sk.think > 0.5 ? 4 : 2) ? G.whirl || (b.rng() < 0.5 ? 1 : -1) : 0; }
  if (G.whirl) { c.mx = G.whirl; return; }
  if (t >= (G.stT || 0)) {
    G.stT = t + 0.5 + b.rng() * 0.3; let best = 0, bs = -1; const L = S.mobs.list, guns = S.guns.filter((g) => g.kind && (p.sg.helm || g.id === p.sg.gun));
    for (let i = 0; i < 24; i++) {
      const d = ((i > 12 ? i - 24 : i) * Math.PI) / 12; let v = 0; for (const g of guns) { const D = GUNS[g.kind], mid = S.mid(g.id) + d, k = GUN.lv[g.lv - 1] * (g.by >= 0 ? 2 : 1), R = S.range(D) + S.half; for (const q of L) { const r = Math.hypot(q.x, q.z); if ((q.T.air && !D.air) || r > R || (D.min && r < D.min + S.half)) continue; const a = Math.abs(wrapAngle(Math.atan2(-q.x, -q.z) - mid)); if (a < GUN.arc * 0.9) v += (k * (q.T.boss ? 5 : 1)) / (6 + r); } }
      v *= 1 - Math.abs(d) * 0.06; if (v > bs + 1e-9) { bs = v; best = d; }
    } G.goal = bs > 0 ? S.turn + best : null;
  }
  const d = G.goal === null || G.goal === undefined ? 0 : wrapAngle(G.goal - S.turn); c.mx = Math.abs(d) < 0.12 ? 0 : -clamp(d * 2, -1, 1); if (c.mx && Math.abs(c.mx) < 0.3) c.mx = Math.sign(c.mx) * 0.3;
}
/** 这座炮塔现在是不是对着下一波来的方向 */
const faces = (S, id) => !!S.next && S.next.dirs.some((d) => Math.abs(wrapAngle(SIDES[d].yaw - S.mid(id))) < GUN.arc);

function walk(c, p, b, x, z) { const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz) || 1, yaw = b.yaw, s = Math.sin(yaw), k = Math.cos(yaw), wx = dx / d, wz = dz / d; c.mx = wx * k - wz * s; c.mz = -wx * s - wz * k; const q = Math.min(1, d * 2.5); c.mx *= q; c.mz *= q; }

/** 上哪座炮塔、去指挥、还是用自己的武器 */
function role(b, G, S, p, O) {
  const L = S.mobs.list, m = b.m, crew = m.players.filter((q) => q.alive).length, top = L.some((q) => q.state === 'top'); let best = 'free', bs = 4 + (top ? 40 : 0) + (p.sg.gun < 0 && !p.sg.helm ? 3 : 0);
  for (const q of L) if (q.state !== 'top' && S.wall(q.x, q.z) < 5) bs += (q.T.boss ? 16 : 10) / Math.max(1, crew * 0.6);   // 已经到了墙根下的，炮塔多半转不过去，用手里的武器探身打
  if (O.gun !== false) for (const g of S.guns) if (g.kind && (g.by < 0 || g.by === p.id)) {
    const D = GUNS[g.kind], from = S.gunAt(g.id), mid = S.mid(g.id); let v = p.sg.gun === g.id ? 3 : 0; for (const q of L) { if (q.T.air && !D.air) continue; const d = Math.hypot(q.x - from.x, q.z - from.z); if (d > S.range(D) * 1.15 || Math.abs(wrapAngle(Math.atan2(-(q.x - from.x), -(q.z - from.z)) - mid)) > GUN.arc) continue; v += (3 + (q.T.boss ? 12 : 0)) * (1 + g.lv * 0.25); }
    if (S.phase === 'build') v += faces(S, g.id) ? 8 : 4; if (v > bs) { bs = v; best = 'gun' + g.id; }
  }
  if (O.helm && crew >= O.helm && (S.helm < 0 || S.helm === p.id) && p.id === m.players.length - 1) best = 'helm';
  if (S.phase === 'build') best = 'free'; G.role = best;
  // 用自己的武器：站到离最近的捣蛋鬼最近的栏杆边，这样连墙根下的也打得到；几个人时各自分开站
  if (best === 'free') { let q = null, bd = 1e9; const h = S.half - 0.42; for (const o of L) { let d = S.wall(o.x, o.z) + Math.hypot(o.x - p.x, o.z - p.z) * 0.6 - (o.state === 'top' ? 20 : 0); for (const f of m.players) if (f !== p && f.alive && f.sg.gun < 0 && Math.hypot(o.x - f.x, o.z - f.z) < Math.hypot(o.x - p.x, o.z - p.z)) d += 4; if (d < bd) { bd = d; q = o; } } if (q && q.state !== 'top') { const o = S.inner(q.x, q.z, 0.42); G.sx = o.x; G.sz = o.z; } else { const a = (p.id / m.players.length) * 6.28; G.sx = Math.sin(a) * (h - 1); G.sz = Math.cos(a) * (h - 1); } }
}

function aim(b, G, S, p, c, dt, t) {
  const sk = b.sk, rng = b.rng, m = b.m, g = p.sg.gun >= 0 ? S.guns[p.sg.gun] : null, D = g ? GUNS[g.kind] : null, from = g ? S.gunAt(g.id) : { x: p.x, y: p.y + EYE, z: p.z }, mid = g ? S.mid(g.id) : 0;
  if (t >= G.tgtT || !S.mobs.get(G.tgt)) {
    G.tgtT = t + sk.think * 0.6; let best = -1, bs = 1e9; for (const q of S.mobs.list) {
      const d = Math.hypot(q.x - from.x, q.z - from.z), y = q.y + q.hh * 0.5; if (g) { if ((q.T.air && !D.air) || d > S.range(D) || (D.min && d < D.min) || Math.abs(wrapAngle(Math.atan2(-(q.x - from.x), -(q.z - from.z)) - mid)) > GUN.arc) continue; } else if (d > 34) continue;
      let v = d + (q.state === 'top' && !g ? -40 : 0) + (q.id === G.tgt ? -4 : 0) - (q.id === S.focus ? 12 : 0) + (q.T.id === 'shield' ? 5 : 0) - (q.T.id === 'bomber' ? 5 : 0) - (q.wind ? 25 : 0) - (!g && S.wall(q.x, q.z) < 3 ? 22 : 0) - (q.T.id === 'drummer' ? 4 : 0); if (g && D.splash) { let k = 0; for (const o of S.mobs.list) if (o !== q && Math.hypot(o.x - q.x, o.z - q.z) < D.splash) k++; v -= k * 4; } if (v >= bs) continue; if (!(D && D.splash) && !b.w.clear(from.x, from.y, from.z, q.x, y, q.z)) { v += 60; if (v >= bs) continue; } bs = v; best = q.id;
    } if (best !== G.tgt) { G.tgt = best; G.on = t + (sk.react[0] + rng() * (sk.react[1] - sk.react[0])) * 0.4; G.at = t; }
  }
  const q = S.mobs.get(G.tgt); let yaw = p.yaw, pitch = -0.25;
  if (!q) { if (S.phase === 'build' && S.next) yaw = SIDES[S.next.dirs[p.id % S.next.dirs.length]].yaw; else if (g) yaw = mid; }
  if (t >= G.eT) { G.eT = t + 0.35; const e = sk.err * (0.45 + 0.55 * Math.exp(-(t - (G.at || 0)) / sk.settle)); G.ex = gauss(rng) * e; G.ey = gauss(rng) * e * 0.6; }
  let d = 12, tx = 0, ty = 0, tz = 0;
  if (q) {
    d = Math.hypot(q.x - from.x, q.z - from.z); const w = g ? null : WEAPONS[p.slot], T = g ? (D.id === 'beam' ? 0 : D.id === 'mortar' ? 0.9 + d * 0.026 : d / D.speed) : d / (w.speedMax || w.speed), k = T * (0.5 + 0.5 * sk.lead); const head = g && D.id === 'hail' ? 0.72 : sk.head > 0.04 ? 0.78 : 0.55;
    tx = q.x + q.vx * k; ty = q.y + (g && D.splash ? 0.2 : (!g && p.slot === 3 && !q.T.air ? 0.15 : q.hh * head)); tz = q.z + q.vz * k; const ex = p.x, ey = p.y + EYE, ez = p.z; yaw = Math.atan2(-(tx - ex), -(tz - ez)) + G.ex; pitch = Math.atan2(ty - ey, Math.hypot(tx - ex, tz - ez)) + G.ey; d = Math.hypot(tx - ex, ty - ey, tz - ez);
  }
  if (p.sg.helm) { let x = 0, z = 0; for (const o of S.mobs.list) { const w = 1 / (5 + Math.hypot(o.x, o.z)); x += o.x * w; z += o.z * w; } if (Math.hypot(x, z) > 0.2) yaw = Math.atan2(-x, -z); const F = S.mobs.list.find((o) => o.T.boss) || S.mobs.list.find((o) => o.T.id === 'bomber' || o.T.id === 'drummer'); if (F && S.focus !== F.id && t > (G.mk || 0)) { G.mk = t + 1; S.focus = F.id; } }
  const r = sk.turn * 1.5 * dt, f = Math.min(1, sk.aim * 1.6 * dt); b.yaw = wrapAngle(b.yaw + clamp(wrapAngle(yaw - b.yaw) * f, -r, r)); b.pitch += clamp((pitch - b.pitch) * f, -r, r); c.yaw = b.yaw; c.pitch = b.pitch;
  const cp = Math.cos(b.pitch); c.ax = p.x - Math.sin(b.yaw) * cp * d; c.ay = p.y + EYE + Math.sin(b.pitch) * d; c.az = p.z - Math.cos(b.yaw) * cp * d;
  if (!q || p.sg.helm || t < G.on) return; const off = Math.hypot(wrapAngle(yaw - b.yaw), pitch - b.pitch), size = Math.atan2(q.r + (D && D.splash ? 2 : 0.25), d) + 0.05; if (off > size * 1.4) return;
  if (g) { if (g.heat > 0.93) G.cool = true; if (g.heat < 0.35) G.cool = false; c.fire = !G.cool; return; }
  if (t >= G.wantT) { G.wantT = t + 1.2; let n = 0; for (const o of S.mobs.list) if (Math.hypot(o.x - q.x, o.z - q.z) < 3.5) n++; const has = (s) => S.has(p, s) && (p.mag[s] > 0 || p.snow > 20), w = has(3) && (n >= 3 || q.T.boss) && d > 5 ? 3 : has(2) ? 2 : has(1) ? 1 : 0; if (w !== p.slot) c.slot = w; }
  if (p.slot === 0) c.fire = !p.charging || p.charge < 0.6; else { const pace = sk.pace; G.beat = (G.beat || 0) + dt; const cyc = WEAPONS[p.slot].interval * 6; c.fire = pace <= 1.05 || (G.beat % (cyc * pace)) < cyc; }
}
const gauss = (r) => (r() + r() + r() - 1.5) * 1.6;

function useItems(b, S, p) {
  const B = p.sg.bag, near = S.mobs.list.filter((q) => Math.hypot(q.x, q.z) < 11).length, T = S.tower, go = (id) => B[id] > 0 && !S.order(p.id, { k: 'use', id });
  if (p.hp < 45 && go('cocoa')) return; if (T.hp < T.hpMax * 0.45 && go('kit')) return; if (near >= 7 && go('chime')) return; if (near >= 5 && b.sg.tgt >= 0 && go('works')) return; if (p.snow < 12 && go('flask')) return;
}

/** 备战：每隔一会儿买一样最想要的；想要的买不起就先攒着，快开始时再买便宜的 */
function build(b, G, S, p, t, O) {
  if (t < G.buyT) return; G.buyT = t + 0.5 + b.rng() * 0.5; const c = p.sg.coins, w = S.wave + 1, T = S.tower, left = S.until - t, W = [], add = (v, cost, o) => W.push({ v: v * (0.92 + b.rng() * 0.16), cost, o }), can = (k) => !O.buy || O.buy.includes(k), solo = S.crew === 1, dirs = S.next ? S.next.dirs : [], th = S.next ? themeOf(S.next.theme) : null;
  const shared = (v, key, k) => { if (!can(k)) return; const q = S.quote(key); if (!q.ok) return; const F = S.fund[key], rest = q.cost - (F ? F.sum : 0); add(v + (F ? 25 : 0), solo ? rest : Math.min(rest, 50), { k: 'fund', key }); };
  const hurt = 1 - T.hp / T.hpMax; if (hurt > 0.12 && can('fix')) add(40 + hurt * 160, 1, { k: 'fix' });
  const n = S.guns.filter((g) => g.kind).length, want = Math.min(4, 1 + Math.floor(w / 2)); for (const g of S.guns) { if (!g.kind) { if (n < want + 1) { const id = O.kind || GUN_IDS[(g.id * 2 + (b.ai.seed || 0)) % 3], id2 = n === 0 ? O.kind || 'hail' : id; shared((n < want ? 95 : 40) + (faces(S, g.id) ? 12 : 0), `gun:${g.id}:${id2}`, 'gun'); } } else shared(58 - g.lv * 8 + w * 1.5 + (faces(S, g.id) ? 4 : 0), `up:${g.id}`, 'up'); }
  shared(50 + (w - T.lv * 2.6) * 9, 'lv', 'lv'); shared(38 + (w - T.ext * 4 - 3) * 6, 'ext', 'ext');
  if (T.ext > 0) { const L = ['bell', 'maker', 'flag', 'bench', 'scope', 'stove']; for (let i = 0; i < TOWER.slots[T.ext]; i++) { const f = S.facs[i]; if (f) shared(36 + w * 1.6 - f.lv * 8, 'facup:' + i, 'fac'); else { const id = L.find((x) => !S.facs.some((q) => q && q.kind === x)); if (id) shared(56, `fac:${i}:${id}`, 'fac'); } } }
  if (can('arm')) { for (const s of [2, 3]) if (!S.has(p, s)) add(s === 2 ? 70 : 30 + w * 2, ARMS[s].cost, { k: 'arm', slot: s }); if (p.sg.lv < towerAt(TOWER.arms, T.lv)) add(62 - p.sg.lv * 6 + w * 1.6, ARM.up[p.sg.lv], { k: 'armlv' }); if (!p.sg.core) add(44 + w, 120, { k: 'core', id: CORE_IDS[p.id % 3] }); if (p.sg.coat < COAT.cost.length) add(18 + w * 1.2 - p.sg.coat * 8, COAT.cost[p.sg.coat], { k: 'coat' }); }
  if (can('trap') && S.traps.length < S.trapMax() && th) { const id = pickTrap(b, S, th), at = trapSpot(b, S, id, dirs); if (at) add((O.trap || 70) + w - S.traps.length * 5, TRAPS[id].cost, { k: 'trap', id, x: at.x, z: at.z }); }
  if (can('item')) for (const id of ['kit', 'chime', 'cocoa', 'works']) if ((p.sg.bag[id] || 0) < 1) add(26 + w * 1.4 + (id === 'kit' ? 6 : 0), ITEMS[id].cost, { k: 'item', id });
  W.sort((a, q) => q.v - a.v); let did = false; const save = left > 14 && !S.ready.has(p.id) && W.length && W[0].cost > c && W[0].v > 80 ? 0 : 1; for (const o of W) { if (o.cost > c) { if (!save) break; continue; } if (o.v < 12) break; if (S.order(p.id, o.o) === '') did = true; break; }
  if (!did && c < 60 + w * 4) S.ready.has(p.id) || S.order(p.id, { k: 'ready' }); if (!did && (left < 20)) S.ready.has(p.id) || S.order(p.id, { k: 'ready' });
}
function pickTrap(b, S, th) { const have = (k) => S.traps.filter((t) => t.kind === k).length, L = [['frost', 3], ['ember', 2.4], ['syrup', 2.2], ['snowman', 2], ['lights', 2], ['spring', 1], ['wall', 0.8]]; let best = 'frost', bs = -9; for (const [k, v] of L) { const s = v - have(k) * 0.9 + b.rng() * 1.4; if (s > bs) { bs = s; best = k; } } return best; }
/** 陷阱放在下一波会经过的路上，离塔 6–13 米；一半的机会放在已有陷阱旁边凑组合 */
function trapSpot(b, S, id, dirs) {
  const F = Flow.for(b.w), n = F.nav, rng = b.rng; for (let k = 0; k < 8; k++) { const near = S.traps.length && rng() < 0.5 ? rng.pick(S.traps) : null; let x, z; if (near) { const a = rng() * 6.28; x = near.x + Math.cos(a) * 1.7; z = near.z + Math.sin(a) * 1.7; } else { const L = F.spawns[dirs.length ? rng.pick(dirs) : rng.int(4)]; if (!L.length) continue; let a = rng.pick(L).node; const r = rng.range(S.sweep + 0.8, 14), N = F.lanes[rng.int(F.lanes.length)].next; for (let i = 0; i < 200 && a >= 0 && Math.hypot(n.x[a], n.z[a]) > r; i++) { if (N[a] < 0) break; a = N[a]; } x = n.x[a]; z = n.z[a]; } if (!S.canTrap(id, x, z)) return { x, z }; } return null;
}
