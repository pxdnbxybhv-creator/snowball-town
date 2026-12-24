// 家具里的小游戏：接礼物、钢琴、翻牌、敲雪怪、飞镖。外壳管开始、计时、算分和领金币，每个游戏只管自己的玩法。
// 分数换金币的比例和每日上限在 js/data/home.js，由服务器结算。
import { h, ico, put, show } from './dom.js';
import { dialog, btn } from './menu.js';
import { GAMES, GAME_CAP, coinsFor } from '../data/home.js';
import { L, nameOf } from '../core/i18n.js';

const TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), pick = (l) => l[(Math.random() * l.length) | 0], clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const C = { cream: '#f6ecd6', pine: '#123a30', pine2: '#1c5443', red: '#c8262e', gold: '#e3ae4c', ice: '#a9cfe3', night: '#16233f', ink: '#17332b', wood: '#8a5a34' };

// ---------- 声音 ----------
/** 一个短音，走界面音量 */
export function tone(A, f, { at = 0, len = 0.5, g = 0.2, type = 'triangle', soft = false } = {}) {
  const c = A?.ctx; if (!c || c.state !== 'running') return; const t = c.currentTime + at, v = c.createGain(); v.gain.setValueAtTime(0.0001, t); v.gain.exponentialRampToValueAtTime(g, t + 0.008); v.gain.exponentialRampToValueAtTime(0.0001, t + len); v.connect(A.uiIn);
  for (const [k, w] of soft ? [[1, 1], [2, 0.28], [3, 0.1]] : [[1, 1]]) { const o = c.createOscillator(), q = c.createGain(); o.type = soft ? 'sine' : type; o.frequency.value = f * k; q.gain.value = w; o.connect(q); q.connect(v); o.start(t); o.stop(t + len + 0.05); }
}
export function chime(ui, fs, gap = 0.08) { const A = ui.hooks.house?.game.audio; fs.forEach((f, i) => tone(A, f, { at: i * gap, len: 0.35, g: 0.12, soft: true })); }

// ---------- 外壳 ----------
const HOW = () => ({
  catch: L('左右移动篮子，接住掉下来的礼物和星星，躲开煤块。手指拖动、鼠标移动或按左右方向键都行，一局 30 秒。', 'Move the basket to catch gifts and stars, and dodge the coal. Drag, use the mouse or the left and right keys. 30 seconds.'),
  piano: L('音符落到横线时按下对应的琴键，弹一段《铃儿响叮当》。可以点琴键，也可以按数字键 1 到 5。', 'Press each key as its note reaches the line and play Jingle Bells. Tap the keys or use 1 to 5.'),
  cards: L('翻开两张一样的牌就能收走。翻得越少、收得越快，分数越高。', 'Flip two cards to find a pair. Fewer flips and faster finds score higher.'),
  whack: L('雪怪从洞里探头就敲它，戴金帽子的分更多。小鹿是来看热闹的，别敲。可以点，也可以按数字键 1 到 9，一局 30 秒。', 'Bonk the yetis as they pop up. Gold hats are worth more, and leave the deer alone. Tap or press 1 to 9. 30 seconds.'),
  darts: L('准星会自己晃动，对准靶心时点一下或按空格出手，一共六支。', 'The aim drifts by itself. Tap or press Space when it crosses the bull. Six darts.'),
});
const ICON = { catch: 'gift', piano: 'note', cards: 'star', whack: 'snowman', darts: 'aim' };

export function buildGame(S, g) {
  if (!GAMES[g]) g = 'catch'; const K = S.H.link, G = GAMES[g], body = h('div', { class: `hm-play is-${g}` }), score = h('b', { class: 'num' }, '0'), time = h('b', { class: 'num' }), bar = h('p', { class: 'hm-score', hidden: true }, h('span', null, L('得分 ', 'Score '), score), time);
  const el = dialog('hm-game', nameOf(G), () => S.ui.close('hm-game'), bar, body); el.classList.add('hm'); let run = null, raf = 0, last = 0, gone = false;
  const stop = () => { cancelAnimationFrame(raf); run?.stop?.(); run = null; };
  const loop = (now) => { if (!run) return; raf = requestAnimationFrame(loop); const dt = Math.min(0.05, (now - last) / 1000); last = now; run.tick?.(dt); };
  const start = () => { stop(); S.ui.sound('start'); show(bar, true); put(score, '0'); put(time, ''); body.replaceChildren(); let over = false; run = PLAY[g]({ body, A: S.H.game.audio, ui: S.ui, score: (n) => put(score, String(n)), time: (t) => put(time, L(`${Math.ceil(t)} 秒`, `${Math.ceil(t)} s`)), info: (t) => put(time, t), end: (n) => { if (over) return; over = true; finish(Math.max(0, Math.round(n))); } }); last = performance.now(); raf = requestAnimationFrame(loop); };
  const finish = async (n) => {
    stop(); show(bar, false); const line = h('p', { class: 'hm-lead', role: 'status' }, L('正在领金币…', 'Claiming coins…')), again = btn('red big', L('再玩一局', 'Play again'), 'again', start); body.replaceChildren(h('div', { class: 'hm-end' }, ico(ICON[g]), h('p', null, L('得分', 'Score')), h('b', { class: 'num' }, n), line, h('div', { class: 'hm-row' }, again, btn('pine', L('不玩了', 'Done'), null, () => S.ui.close('hm-game'))))); S.ui._focus(again); chime(S.ui, [523, 659, 784, 1047], 0.09);
    const set = (t) => put(line, t); if (!S.H.mine) { set(L('在朋友家玩不发金币，图个开心。', 'No coins at a friend’s place, just for fun.')); return; } if (!coinsFor(g, n)) { set(L('这局没有拿到金币，再试一次吧。', 'No coins this time. Have another go.')); return; }
    const r = await K.post('game', { g, score: n }); if (gone) return; if (r.ok) set(r.got ? L(`得到 ${r.got} 金币。今天的小游戏金币 ${S.me.day.game} / ${GAME_CAP}。`, `You earned ${r.got} coins. Mini-game coins today: ${S.me.day.game} / ${GAME_CAP}.`) : L('今天的小游戏金币已经拿满，还可以接着玩。', 'You’ve hit today’s mini-game coin limit, but keep playing if you like.')); else S.why(r), set(L('这局的金币没有领到。', 'The coins for this round were not claimed.'));
  };
  body.replaceChildren(h('div', { class: 'hm-end' }, ico(ICON[g]), h('p', { class: 'hm-lead' }, HOW()[g]), btn('red big', L('开始', 'Start'), 'play', start)));
  return { el, closed: () => { gone = true; stop(); }, key: (e) => !!run?.key?.(e), up: (e) => run?.up?.(e) };
}

/** 按 480×270 画的画布，自动适应清晰度 */
function board(body, W = 480, H = 270) {
  const c = h('canvas', { class: 'hm-canvas', width: W * 2, height: H * 2 }), g = c.getContext('2d'); body.append(c); const at = (e) => { const r = c.getBoundingClientRect(); return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H }; }; g.setTransform(2, 0, 0, 2, 0, 0); g.lineJoin = 'round'; return { c, g, at, W, H };
}
const disc = (g, x, y, r, f) => { g.fillStyle = f; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const rect = (g, x, y, w, k, f) => { g.fillStyle = f; g.fillRect(x, y, w, k); };
const text = (g, s, x, y, size, f, a = 'center') => { g.fillStyle = f; g.font = `800 ${size}px system-ui, "PingFang SC", "Microsoft YaHei", sans-serif`; g.textAlign = a; g.textBaseline = 'middle'; g.fillText(s, x, y); };
function starAt(g, x, y, r, f, a = 0) { g.fillStyle = f; g.beginPath(); for (let i = 0; i < 10; i++) { const q = a - Math.PI / 2 + (i * TAU) / 10, k = i % 2 ? r * 0.45 : r; g.lineTo(x + Math.cos(q) * k, y + Math.sin(q) * k); } g.closePath(); g.fill(); }
/** 飘字 */
const floats = () => { const l = []; return { add: (x, y, s, f) => l.push({ x, y, s, f, t: 0 }), draw(g, dt) { for (let i = l.length - 1; i >= 0; i--) { const q = l[i]; q.t += dt; if (q.t > 0.8) { l.splice(i, 1); continue; } g.globalAlpha = 1 - q.t / 0.8; text(g, q.s, q.x, q.y - q.t * 34, 17, q.f); g.globalAlpha = 1; } } }; };

const PLAY = {
  // —— 接礼物：街机
  catch({ body, A, score, time, end }) {
    const { c, g, at, W, H } = board(body), F = floats(), snow = Array.from({ length: 34 }, () => ({ x: rnd(0, W), y: rnd(0, H), r: rnd(0.8, 2.2), v: rnd(14, 34) })), COL = [[C.red, C.gold], [C.pine2, C.red], ['#3a78c2', C.cream], [C.gold, C.red]]; let x = W / 2, want = x, left = 30, n = 0, next = 0.4, things = [], hold = 0, shake = 0; const keys = new Set();
    const go = (e) => { want = at(e).x; }; c.addEventListener('pointerdown', (e) => { try { c.setPointerCapture(e.pointerId); } catch { /* 忽略 */ } go(e); }); c.addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse' || e.buttons) go(e); });
    const dir = (k) => (k === 'ArrowLeft' || k === 'KeyA' ? -1 : k === 'ArrowRight' || k === 'KeyD' ? 1 : 0);
    return {
      key: (e) => { const d = dir(e.code); if (!d) return false; e.preventDefault(); keys.add(d); return true; }, up: (e) => keys.delete(dir(e.code)),
      tick(dt) {
        left -= dt; time(Math.max(0, left)); if (left <= 0) { end(n); return; } for (const d of keys) want = clamp(x + d * 60, 0, W); x += clamp(want - x, -560 * dt, 560 * dt); x = clamp(x, 30, W - 30); const hard = 1 + (30 - left) / 30; next -= dt;
        if (next <= 0) { next = rnd(0.42, 0.72) / hard; const r = Math.random(); things.push({ k: r < 0.2 ? 'coal' : r < 0.32 ? 'star' : 'gift', x: rnd(22, W - 22), y: -16, v: rnd(80, 115) * hard, a: rnd(0, 6), w: rnd(-2, 2), c: pick(COL) }); } hold = Math.max(0, hold - dt); shake = Math.max(0, shake - dt * 3);
        const s = g.createLinearGradient(0, 0, 0, H); s.addColorStop(0, '#16233f'); s.addColorStop(1, '#35598a'); g.fillStyle = s; g.fillRect(0, 0, W, H); for (const q of snow) { q.y += q.v * dt; if (q.y > H) { q.y = -3; q.x = rnd(0, W); } disc(g, q.x, q.y, q.r, 'rgba(255,255,255,.75)'); }
        g.fillStyle = '#e9f1f7'; g.beginPath(); g.moveTo(0, H - 22); g.quadraticCurveTo(W * 0.25, H - 36, W * 0.5, H - 24); g.quadraticCurveTo(W * 0.8, H - 12, W, H - 28); g.lineTo(W, H); g.lineTo(0, H); g.fill(); const by = H - 36;
        for (let i = things.length - 1; i >= 0; i--) {
          const q = things[i]; q.y += q.v * dt; q.a += q.w * dt; if (q.y > by - 10 && q.y < by + 14 && Math.abs(q.x - x) < 36) { things.splice(i, 1); const p = q.k === 'gift' ? 5 : q.k === 'star' ? 10 : -8; n = Math.max(0, n + p); score(n); F.add(q.x, by - 20, p > 0 ? `+${p}` : `${p}`, p > 0 ? '#ffe08a' : '#ff9a8a'); hold = 0.15; if (p < 0) shake = 1; tone(A, p < 0 ? 150 : q.k === 'star' ? 1175 : 784, { len: 0.22, g: 0.16, soft: p > 0, type: 'square' }); continue; } if (q.y > H + 20) { things.splice(i, 1); continue; }
          g.save(); g.translate(q.x, q.y); g.rotate(Math.sin(q.a) * 0.35); if (q.k === 'gift') { rect(g, -12, -9, 24, 20, q.c[0]); rect(g, -14, -12, 28, 6, q.c[0]); rect(g, -3, -12, 6, 23, q.c[1]); g.strokeStyle = q.c[1]; g.lineWidth = 3; g.beginPath(); g.ellipse(-5, -16, 5, 3.4, 0.5, 0, TAU); g.ellipse(5, -16, 5, 3.4, -0.5, 0, TAU); g.stroke(); } else if (q.k === 'star') starAt(g, 0, 0, 15, '#ffd75a', q.a * 0.4); else { g.fillStyle = '#20242c'; g.beginPath(); [[-12, 2], [-7, -10], [5, -12], [13, -2], [8, 10], [-6, 11]].forEach(([a, b]) => g.lineTo(a, b)); g.fill(); g.fillStyle = '#525a68'; g.beginPath(); g.moveTo(-6, -7); g.lineTo(4, -9); g.lineTo(-1, -1); g.fill(); } g.restore();
        }
        g.save(); g.translate(x + Math.sin(shake * 40) * shake * 5, by + (hold > 0 ? 3 : 0)); g.fillStyle = '#b5793c'; g.beginPath(); g.moveTo(-34, -4); g.lineTo(34, -4); g.lineTo(26, 24); g.lineTo(-26, 24); g.fill(); g.strokeStyle = '#8a5528'; g.lineWidth = 2.5; for (const k of [-18, -6, 6, 18]) { g.beginPath(); g.moveTo(k * 1.25, -4); g.lineTo(k, 24); g.stroke(); } g.beginPath(); g.moveTo(-31, 8); g.lineTo(31, 8); g.stroke(); rect(g, -38, -9, 76, 8, C.red); g.restore(); F.draw(g, dt);
      },
    };
  },
  // —— 钢琴：James Lord Pierpont 的《铃儿响叮当》（1857，已进入公有领域）副歌
  piano({ body, A, score, info, end }) {
    const SONG = 'E1E1E2E1E1E2E1G1C1D1E4F1F1F1F1F1E1E2E1D1D1E1D2G2E1E1E2E1E1E2E1G1C1D1E4F1F1F1F1F1E1E2G1G1F1D1C4', NOTE = 'CDEFG', HZ = [523.25, 587.33, 659.26, 698.46, 783.99], beat = 0.36, FALL = 1.5; let at = FALL + 0.6; const notes = [...SONG.matchAll(/([C-G])(\d)/g)].map((m) => { const q = { k: NOTE.indexOf(m[1]), t: at, done: 0 }; at += +m[2] * beat; return q; });
    const { g, W, H } = board(body, 480, 190), F = floats(), LINE = H - 20, w = W / 5, down = [0, 0, 0, 0, 0], name = L(['哆', '来', '咪', '发', '嗦'], ['do', 're', 'mi', 'fa', 'so']); let t = 0, n = 0, hit = 0, combo = 0;
    const press = (k) => { down[k] = 0.16; tone(A, HZ[k], { len: 1.1, g: 0.3, soft: true }); let best = null; for (const q of notes) if (!q.done && q.k === k && Math.abs(q.t - t) < 0.24 && (!best || Math.abs(q.t - t) < Math.abs(best.t - t))) best = q; const x = k * w + w / 2; if (!best) { combo = 0; return; } const p = Math.abs(best.t - t) < 0.11 ? 2 : 1; best.done = 1; n += p; hit++; combo++; score(n); F.add(x, LINE - 22, p === 2 ? L('准', 'Perfect') : L('不错', 'Good'), p === 2 ? '#ffe08a' : '#cfe3ef'); };
    const row = h('div', { class: 'hm-keys' }, HZ.map((_, k) => h('button', { type: 'button', class: 'hm-pkey', 'aria-label': name[k], onpointerdown: (e) => { e.preventDefault(); press(k); }, onclick: (e) => { if (e.detail === 0) press(k); } }, h('b', { class: 'num' }, k + 1), h('span', null, name[k])))); body.append(row);
    return {
      key: (e) => { const m = /^(?:Digit|Numpad)([1-5])$/.exec(e.code), k = m ? +m[1] - 1 : ['KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyG'].indexOf(e.code); if (k < 0) return false; e.preventDefault(); if (!e.repeat) press(k); return true; },
      tick(dt) {
        t += dt; rect(g, 0, 0, W, H, C.night); for (let k = 0; k < 5; k++) { rect(g, k * w + 1, 0, w - 2, H, down[k] > 0 ? '#2f4a78' : k % 2 ? '#1c2c4e' : '#203258'); down[k] = Math.max(0, down[k] - dt); [...row.children][k].classList.toggle('on', down[k] > 0); } rect(g, 0, LINE - 2, W, 4, C.gold);
        for (const q of notes) { if (q.done) continue; const y = LINE - ((q.t - t) / FALL) * LINE; if (y < -14) break; if (q.t < t - 0.24) { q.done = 2; combo = 0; continue; } const x = q.k * w + w / 2, near = Math.abs(q.t - t) < 0.11; disc(g, x, y, 13, near ? '#fff3c4' : [C.red, '#e3843a', C.gold, '#4fae7a', '#59b8ff'][q.k]); disc(g, x, y + 1.5, 5, C.night); rect(g, x - 2.5, y - 17, 5, 5, C.gold); }
        F.draw(g, dt); info(combo > 2 ? L(`连对 ${combo}`, `Streak ${combo}`) : `${hit} / ${notes.length}`); if (t > notes[notes.length - 1].t + 1.4) end(n);
      },
    };
  },
  // —— 翻牌：牌桌
  cards({ body, A, score, info, end }) {
    const FACE = [['gift', C.red], ['star', '#c98a1e'], ['snowman', '#3a78c2'], ['cocoa', C.wood], ['flake', '#2d8bb8'], ['heart', '#d4477a'], ['crown', '#a87a12'], ['paw', '#5c6b52']], deck = [...FACE, ...FACE].map((f) => ({ f, r: Math.random() })).sort((a, b) => a.r - b.r).map((q) => q.f); let open = [], got = 0, moves = 0, n = 0, wait = 0, T = 0, fin = 0;
    const grid = h('div', { class: 'hm-memo' }), cells = deck.map((f, i) => h('button', { type: 'button', class: 'hm-mcard', 'aria-label': L(`第 ${i + 1} 张`, `Card ${i + 1}`), onclick: () => flip(i) }, h('span', { class: 'back' }, ico('flake')), h('span', { class: 'front', style: `color:${f[1]}` }, ico(f[0])))); grid.append(...cells); body.append(grid); if (matchMedia('(hover:hover)').matches) cells[0].focus();
    const flip = (i) => { if (wait > 0) { wait = 0; hide(); } const e = cells[i]; if (open.includes(i) || e.classList.contains('got')) return; open.push(i); e.classList.add('up'); tone(A, 420, { len: 0.12, g: 0.1 }); if (open.length < 2) return; moves++; const [a, b] = open; if (deck[a] === deck[b]) { got++; for (const k of open) cells[k].classList.add('got'); open = []; const p = Math.max(5, 13 - Math.max(0, moves - got) - Math.floor(T / 25)); n += p; score(n); tone(A, 784, { len: 0.3, g: 0.14, soft: true }); tone(A, 1047, { at: 0.09, len: 0.35, g: 0.14, soft: true }); if (got === 8) fin = 0.7; } else wait = 0.85; info(L(`翻了 ${moves} 次`, `${moves} flips`)); };
    const hide = () => { for (const k of open) cells[k].classList.remove('up'); open = []; };
    return { key: (e) => { const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[e.code]; if (!d) return false; e.preventDefault(); const i = cells.indexOf(/** @type {any} */ (document.activeElement)); cells[i < 0 ? 0 : (i + d + 16) % 16].focus(); return true; }, tick(dt) { T += dt; if (wait > 0 && (wait -= dt) <= 0) hide(); if (fin > 0 && (fin -= dt) <= 0) end(n); } };
  },
  // —— 敲雪怪：打地鼠机
  whack({ body, A, score, time, end }) {
    const YETI = (gold) => `<svg viewBox="0 0 80 80" aria-hidden="true"><path fill="#e9f3fb" d="M10 80V42C10 18 24 8 40 8s30 10 30 34v38z"/><path fill="#c4dcec" d="M10 60c8 6 12-2 18 4s14 0 22 2 14-2 20-4v18H10z"/><ellipse cx="40" cy="38" rx="21" ry="17" fill="#8fc3e6"/><circle cx="32" cy="35" r="4" fill="#16233f"/><circle cx="48" cy="35" r="4" fill="#16233f"/><path fill="none" stroke="#16233f" stroke-width="3" stroke-linecap="round" d="M31 46q9 7 18 0"/><path fill="#fff" d="m35 47 3 5 3-5z"/>${gold ? '<path fill="#e3ae4c" d="M18 20 40-4l22 24z"/><path fill="#fff3d0" d="M14 18h52v8H14z"/>' : '<path fill="#c8dbe8" d="M16 24 8 8l16 8zM64 24l8-16-16 8z"/>'}</svg>`, DEER = '<svg viewBox="0 0 80 80" aria-hidden="true"><path fill="none" stroke="#6b4326" stroke-width="5" stroke-linecap="round" d="M26 22C20 14 18 8 18 0M20 10l-8-4M54 22c6-8 8-14 8-22M60 10l8-4"/><path fill="#b57a48" d="M14 80V50c0-20 10-32 26-32s26 12 26 32v30z"/><ellipse cx="40" cy="58" rx="16" ry="13" fill="#e8cba6"/><circle cx="31" cy="40" r="4" fill="#2b1b14"/><circle cx="49" cy="40" r="4" fill="#2b1b14"/><circle cx="40" cy="53" r="6" fill="#c8262e"/></svg>';
    let left = 30, n = 0, next = 0.5; const st = Array.from({ length: 9 }, () => ({ k: '', t: 0, hit: 0 })), cells = st.map((s, i) => h('button', { type: 'button', class: 'hm-hole', 'aria-label': L(`第 ${i + 1} 个洞`, `Hole ${i + 1}`), onpointerdown: (e) => { e.preventDefault(); bonk(i); }, onclick: (e) => { if (e.detail === 0) bonk(i); } }, h('span', { class: 'mob' }), h('em', { class: 'num' }), h('small', { class: 'num' }, i + 1))); body.append(h('div', { class: 'hm-holes' }, cells));
    const bonk = (i) => { const s = st[i], e = cells[i]; if (!s.k || s.hit) { tone(A, 200, { len: 0.08, g: 0.08 }); return; } s.hit = 1; s.t = 0.3; const p = s.k === 'deer' ? -6 : s.k === 'gold' ? 6 : 3; n = Math.max(0, n + p); score(n); e.classList.add('hit'); e.children[1].textContent = p > 0 ? `+${p}` : p; tone(A, p < 0 ? 160 : 520 + Math.random() * 120, { len: 0.18, g: 0.18, type: p < 0 ? 'square' : 'triangle' }); };
    return { key: (e) => { const m = /^(?:Digit|Numpad)([1-9])$/.exec(e.code); if (!m || e.repeat) return !!m; const k = +m[1]; e.preventDefault(); bonk(e.code.startsWith('Numpad') ? [6, 7, 8, 3, 4, 5, 0, 1, 2][k - 1] : k - 1); return true; }, tick(dt) {
      left -= dt; time(Math.max(0, left)); if (left <= 0) { end(n); return; } const hard = 1 + (30 - left) / 26; next -= dt; if (next <= 0) { next = rnd(0.38, 0.7) / hard; const free = st.map((s, i) => (s.k ? -1 : i)).filter((i) => i >= 0); if (free.length > 4) { const i = pick(free), r = Math.random(), s = st[i]; s.k = r < 0.16 ? 'deer' : r < 0.28 ? 'gold' : 'yeti'; s.t = rnd(0.95, 1.35) / Math.sqrt(hard); s.hit = 0; const e = cells[i]; e.children[0].innerHTML = s.k === 'deer' ? DEER : YETI(s.k === 'gold'); e.classList.remove('hit'); e.classList.add('up'); } }
      st.forEach((s, i) => { if (s.k && (s.t -= dt) <= 0) { s.k = ''; cells[i].classList.remove('up'); s.t = 0; } });
    } };
  },
  // —— 飞镖：靶子
  darts({ body, A, score, info, end }) {
    const { c, g, W, H } = board(body), F = floats(), X = W / 2, Y = H / 2 - 4, R = [12, 28, 52, 78, 104], P = [50, 40, 30, 20, 10], COL = [C.red, C.gold, C.pine2, C.cream, C.pine], stuck = []; let t = rnd(0, 9), n = 0, k = 0, fly = null, wait = 0;
    const aim = () => { const sp = 1 + k * 0.13; return { x: X + Math.sin(t * 1.9 * sp) * 84 + Math.sin(t * 3.1 * sp) * 22, y: Y + Math.sin(t * 2.6 * sp + 1) * 74 + Math.cos(t * 1.3 * sp) * 18 }; }, toss = () => { if (fly || wait > 0 || k >= 6) return; const q = aim(); fly = { ...q, t: 0 }; tone(A, 300, { len: 0.12, g: 0.1 }); }; c.addEventListener('pointerdown', (e) => { e.preventDefault(); toss(); });
    return { key: (e) => { if (e.code !== 'Space' && e.code !== 'Enter') return false; e.preventDefault(); if (!e.repeat) toss(); return true; }, tick(dt) {
      if (!fly && wait <= 0) t += dt; info(L(`还剩 ${6 - k} 支`, `${6 - k} left`)); rect(g, 0, 0, W, H, '#6e4527'); for (let y = 0; y < H; y += 27) { rect(g, 0, y, W, 2, '#593620'); } disc(g, X, Y + 4, 116, 'rgba(20,10,4,.35)'); disc(g, X, Y, 113, '#3a2415'); for (let i = 4; i >= 0; i--) disc(g, X, Y, R[i], COL[i]); g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 1; for (const r of R) { g.beginPath(); g.arc(X, Y, r, 0, TAU); g.stroke(); } P.forEach((p, i) => { if (i) text(g, p, X, Y - (R[i] + R[i - 1]) / 2, 11, i === 3 ? C.pine : i === 1 ? C.ink : C.cream); });
      const dart = (x, y, s) => { g.save(); g.translate(x, y); g.scale(s, s); g.strokeStyle = '#d7dde2'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 0); g.lineTo(15, 17); g.stroke(); g.fillStyle = C.red; g.beginPath(); g.moveTo(11, 12); g.lineTo(27, 17); g.lineTo(23, 23); g.lineTo(17, 27); g.fill(); g.restore(); }; for (const q of stuck) dart(q.x, q.y, 1);
      if (fly) { fly.t += dt / 0.22; if (fly.t >= 1) { const d = Math.hypot(fly.x - X, fly.y - Y), i = R.findIndex((r) => d <= r), p = i < 0 ? 0 : P[i]; stuck.push(fly); fly = null; k++; n += p; score(n); F.add(stuck[k - 1].x, stuck[k - 1].y - 14, p ? `+${p}` : L('脱靶', 'Miss'), p >= 40 ? '#ffe08a' : '#fff'); tone(A, p >= 40 ? 988 : p ? 660 : 180, { len: 0.3, g: 0.16, soft: p > 0 }); wait = k >= 6 ? 1.1 : 0.35; } else dart(fly.x + (1 - fly.t) * 90, fly.y + (1 - fly.t) * 130, 1 + (1 - fly.t) * 2.2); }
      else if (wait > 0) { wait -= dt; if (wait <= 0 && k >= 6) { end(n); return; } } if (!fly && k < 6 && wait <= 0) { const q = aim(); for (const [w, s] of [[5, 'rgba(10,20,18,.75)'], [2.4, '#fff']]) { g.strokeStyle = s; g.lineWidth = w; g.beginPath(); g.arc(q.x, q.y, 13, 0, TAU); g.moveTo(q.x - 20, q.y); g.lineTo(q.x - 6, q.y); g.moveTo(q.x + 6, q.y); g.lineTo(q.x + 20, q.y); g.moveTo(q.x, q.y - 20); g.lineTo(q.x, q.y - 6); g.moveTo(q.x, q.y + 6); g.lineTo(q.x, q.y + 20); g.stroke(); } } F.draw(g, dt);
    } };
  },
};
/** 测试用：每个小游戏的玩法函数 */
export { PLAY };
