// 家园的对话框：进门、签到、商店、宠物、好友、信箱、送礼、客人名片。每个函数返回 { el, home?, closed?, draw? }，资料变了会调用 home()。
import { h, ico, put, show, cls } from './dom.js';
import { dialog, btn } from './menu.js';
import { ITEM, CATS, CAPS, FURNITURE } from '../data/furniture.js';
import { PETS, PET, FOODS, LOVE, loveLevel, fullness, CARE } from '../data/pets.js';
import { CHECK, GIFT, SOCIAL, WORDS, PAY, GAME_CAP } from '../data/home.js';
import { L, nameOf } from '../core/i18n.js';
import { buildGame } from './games.js';

const SEEN = 'snowtown.home.seen';
/** 服务器说不行的原因，换成人话 */
export const whyText = (w) => ({
  round: L('本局无法核对，请重新开局。', 'Could not verify this round. Start another to earn coins.'),
  short: L(`单机对局满 ${PAY.solo.need} 秒才有参与奖。`, `Solo rewards require ${PAY.solo.need} seconds of play.`),
  net: L('没连上服务器，请稍后再试。', 'Can’t reach the server. Try again soon.'), keep: L('没连上服务器。改动还在，请再点一次保存。', 'Can’t reach the server. Your changes are still here, so press Save again.'), save: L('服务器没能保存，这次操作没有生效。', 'The server couldn’t save, so nothing was changed.'),
  slow: L('点得太快了，歇一下再试。', 'Too fast. Take a breath and try again.'), soon: L('刚刚领过，过一会儿再试。', 'Just claimed. Try again in a moment.'), poor: L('金币不够。打雪仗、签到和小游戏都能得金币。', 'Not enough coins. Play matches, check in or try the mini-games.'), many: L('数量到上限了。', 'You’ve reached the limit.'),
  done: L('今天已经签过到了。', 'You’ve already checked in today.'), who: L('这台设备上的账号失效了，请重新进门。', 'This device is no longer signed in. Go home again.'), full: L('小镇的住户已经满了。', 'The town is full.'), off: L('家园暂不可用。', 'Homes are unavailable right now.'),
  rev: L('房间在别的页面改过了，已经换成最新的样子。', 'Your room was changed elsewhere, so the latest version is shown.'), fit: L('有家具放不下，请挪一挪再保存。', 'Something doesn’t fit. Move it and save again.'), own: L('仓库里没有这件了。', 'You don’t have one in storage.'),
  name: L('这个名字不能用，换一个吧。', 'That name can’t be used. Try another.'), three: L('屋里最多同时放三只宠物。', 'Up to three pets can be in the room.'), fed: L('它已经吃饱了，晚点再喂。', 'It’s full. Feed it later.'),
  gone: L('找不到这个人了。', 'Can’t find them.'), friend: L('你们已经是好友了。', 'You’re already friends.'), sent: L('申请已经发过了，等对方同意。', 'Request already sent.'), theirs: L('对方的好友或申请已经满了。', 'Their list is full.'), cool: L('对方婉拒过，一天之后才能再申请。', 'They said no. You can ask again in a day.'),
  day: L('今天的次数用完了，明天再来。', 'That’s all for today. Come back tomorrow.'), today: L('今天已经给这位好友送过红包了。', 'You already sent this friend coins today.'), box: L('对方的信箱满了。', 'Their mailbox is full.'), got: L(`今天收的红包够 ${GIFT.got} 个了，明天再拆。`, `You’ve opened ${GIFT.got} coin gifts today. Open this one tomorrow.`),
}[w] || L('没有成功，请再试一次。', 'That didn’t work. Please try again.'));

export const hearts = (n) => h('span', { class: 'hm-hearts', role: 'img', 'aria-label': L(`亲密度 ${n} 级`, `Bond level ${n}`) }, Array.from({ length: LOVE.length - 1 }, (_, i) => h('i', { class: i < n ? 'on' : '' }, ico('heart'))));
export async function copyUid(S) { const u = S.me?.uid; if (!u) return; try { await navigator.clipboard.writeText(u); S.say(L('UID 已复制，发给朋友就能加你。', 'UID copied. Send it to a friend.'), 'copy'); } catch { S.say(`UID ${u}`, 'copy', 6000); } }
const price = (n) => h('span', { class: 'hm-price' }, ico('coin'), h('span', { class: 'num' }, n));
const box = (name, title, S, ...body) => { const el = dialog(`hm-${name}`, title, () => S.ui.close(`hm-${name}`), ...body); el.classList.add('hm'); return el; };
const purse = (S) => { const n = h('b', { class: 'num' }), e = h('p', { class: 'hm-purse' }, ico('coin'), n); return { e, draw: () => put(n, String(S.me?.coins ?? 0)) }; };
const pic = (S, id) => (S.H.thumbs ? S.H.thumbs.get(id) : h('span', { class: 'thumb is-ico' }, ico(id.startsWith('pet:') ? 'paw' : 'gift')));
/** 点一下先变成“确定？”，三秒内再点才真的做 */
const sure = (b, label, f, s = b.lastChild) => { let t = 0; const was = s.textContent; b.addEventListener('click', () => { if (t) { clearTimeout(t); t = 0; s.textContent = was; b.classList.remove('sure'); f(); return; } s.textContent = label; b.classList.add('sure'); t = setTimeout(() => { t = 0; s.textContent = was; b.classList.remove('sure'); }, 3000); }); return b; };
const once = async (b, f) => { if (b.disabled) return; b.disabled = true; try { await f(); } finally { b.disabled = false; } };

export function buildPanel(S, name, a) { return { 'hm-gate': gate, 'hm-check': check, 'hm-shop': shop, 'hm-pets': pets, 'hm-friends': friends, 'hm-mail': mail, 'hm-gift': gift, 'hm-card': card, 'hm-game': buildGame }[name](S, a); }

// ---------- 进门 ----------
const rules = () => h('ul', { class: 'facts hm-facts' },
  h('li', null, ico('lock'), h('span', null, L('账号绑定在这台设备的这个浏览器里，不需要密码。', 'Your account lives in this browser on this device. No password needed.'))),
  h('li', null, ico('flake'), h('span', null, h('b', null, L('清除浏览器数据，或者换浏览器、换设备，就进不来这间小屋了，目前没有办法找回。', 'If you clear browsing data or switch browser or device, you lose this home, and there is no way to recover it yet.')), L('微信里打开的网页也算另一个浏览器。', ' In-app browsers count as a different browser.'))),
  h('li', null, ico('mates'), h('span', null, L('UID 是公开的，发给朋友就能加你为好友。', 'Your UID is public. Share it so friends can add you.'))));
function gate(S, uid = '') {
  const H = S.H, K = H.link, body = h('div', { class: 'hm-gatebox' }), el = box('gate', L('我的家', 'My home'), S, body); let gone = false, going = false;
  const seen = () => { try { return localStorage.getItem(SEEN) === K.uid && !!K.uid; } catch { return !!K.uid; } };
  const wait = () => body.replaceChildren(h('div', { class: 'room-wait' }, h('span', { class: 'spin' }, ico('flake')), h('p', { role: 'status' }, L('正在开门…', 'Opening the door…'))));
  const go = async () => {
    if (going) return; going = true; wait(); const ok = await H.link.ensure(); if (gone) return; if (ok !== true) { going = false; fail(K.status); return; } try { localStorage.setItem(SEEN, K.uid); } catch { /* 忽略 */ }
    const r = await H.enter(uid, () => gone); going = false; if (r !== true && !gone) fail(r);
  };
  const fail = (s) => {
    const T = { none: L('家园要连着联机服务器才能用，现在这个网址只能单机玩。请用联机网址打开游戏。', 'Homes need the online server, and this address is for solo play only. Open the game from its online address.'), off: L('家园暂不可用：服务器还没有打开存档功能。对战照常能玩。', 'Homes are unavailable: storage is not set up on the server yet. Matches still work.'), down: L('没连上服务器，请检查网络后再试。', 'Can’t reach the server. Check your connection and try again.'), full: L('小镇的住户已经满了，暂时不能再开新的小屋。', 'The town is full, so no new homes for now.'), old: L('游戏更新了，刷新页面后再进门。', 'There’s a new version. Refresh the page first.'), err: L('小屋没能载入，请再试一次。', 'Your home failed to load. Please try again.') };
    body.replaceChildren(h('p', { class: 'hm-lead', role: 'alert' }, T[s] || T.down), s === 'none' ? btn('pine', L('知道了', 'OK'), null, () => S.ui.close('hm-gate')) : s === 'old' ? btn('red big', L('刷新', 'Refresh'), 'again', () => location.reload()) : btn('red big', L('再试一次', 'Try again'), 'again', go));
  };
  const intro = () => body.replaceChildren(h('p', { class: 'hm-lead' }, K.lost ? L(`这台设备上原来的账号（UID ${K.lost}）已经找不到了，多半是浏览器数据被清除过。你可以重新领一间小屋。`, `The account that was on this device (UID ${K.lost}) can’t be found. Browsing data was probably cleared. You can start a new home.`) : L('每个人都能在镇上领一间小屋，里面的家具随你摆，还能养宠物、请朋友来做客。', 'Everyone gets a little house in town. Furnish it your way, keep pets and invite friends over.')), rules(), btn('red big', K.me ? L('进屋看看', 'Step inside') : L('领取小屋', 'Get my home'), 'home', () => { S.ui.sound('start'); go(); }));
  if (!H.ready) fail('none'); else if (K.me && seen()) go(); else if (K.me || K.status === 'idle') intro(); else { wait(); K._get().then(() => { if (gone) return; if (K.me && seen()) go(); else if (K.me || K.status === 'idle') intro(); else fail(K.status); }); }
  return { el, closed: () => { gone = true; } };
}

// ---------- 签到 ----------
function check(S) {
  const days = h('ol', { class: 'hm-days' }), lead = h('p', { class: 'hm-lead' }), act = btn('red big', '', 'day', () => once(act, async () => { const r = await S.H.link.post('checkin'); if (r.ok) { S.ui.sound('unlock'); S.toast({ icon: 'coin', text: L(`签到成功，得到 ${r.got} 金币。`, `Checked in. You got ${r.got} coins.`), life: 4000 }); } else S.why(r); }));
  const el = box('check', L('每日签到', 'Daily check-in'), S, lead, days, act, h('p', { class: 'hm-small' }, L(`每天按北京时间零点更新。断签后从第一天重新算。打完一局联机对战最多得 ${PAY.online.play + PAY.online.win + PAY.online.ko * PAY.online.kos} 金币，单机满 ${PAY.solo.need} 秒可得 ${PAY.solo.play} 金币，家具小游戏每天最多 ${GAME_CAP} 金币。`, `Resets at midnight Beijing time. Miss a day and you start again from day 1. An online match pays up to ${PAY.online.play + PAY.online.win + PAY.online.ko * PAY.online.kos} coins, a solo match of at least ${PAY.solo.need}s pays ${PAY.solo.play}, and mini-games up to ${GAME_CAP} a day.`)));
  const home = () => { const c = S.me?.check; if (!c) return; const i = (c.done ? c.run - 1 : c.run) % CHECK.length; days.replaceChildren(...CHECK.map((n, k) => h('li', { class: `${k < i || (k === i && c.done) ? 'got' : ''} ${k === i ? 'now' : ''}` }, h('small', null, L(`第 ${k + 1} 天`, `Day ${k + 1}`)), ico(k < i || (k === i && c.done) ? 'check' : k === 6 ? 'gift' : 'coin'), h('b', { class: 'num' }, n)))); put(lead, L(`连续签到 ${c.run} 天，一共签到 ${c.total} 天。`, `Streak: ${c.run}. Total check-ins: ${c.total}.`)); put(act.lastChild, c.done ? L('今天签过了', 'Done for today') : L(`签到领 ${c.next} 金币`, `Claim ${c.next} coins`)); act.classList.toggle('off', c.done); act.setAttribute('aria-disabled', c.done); };
  home(); return { el, home };
}

// ---------- 商店 ----------
const TAGS = { sit: ['sofa', '能坐', 'Sit'], lie: ['bed', '能躺', 'Lie down'], light: ['bulb', '能开关', 'Switch'], tune: ['note', '能放歌', 'Music'], game: ['pad', '小游戏', 'Mini-game'] };
function shop(S, cat) {
  let cur = CATS.some((c) => c[0] === cat) ? cat : S.shopCat || 'seat', cells = []; const P = purse(S), tabs = h('div', { class: 'hm-tabs', role: 'tablist', 'aria-label': L('家具分类', 'Furniture types') }), grid = h('div', { class: 'hm-grid' }), el = box('shop', L('家具店', 'Furniture shop'), S, P.e, tabs, grid);
  el.querySelector('header').insertBefore(P.e, el.querySelector('.x'));
  const buy = (t, b) => once(b, async () => { const r = await S.H.link.post('buy', { id: t.id, n: 1 }); if (!r.ok) { S.why(r); return; } S.ui.sound('unlock'); const c = cells.find((q) => q.t === t); if (c) { c.b.classList.remove('bought'); void c.b.offsetWidth; c.b.classList.add('bought'); } });
  const draw = () => {
    S.shopCat = cur; tabs.replaceChildren(...CATS.map(([c, a, b]) => h('button', { type: 'button', role: 'tab', 'aria-selected': c === cur ? 'true' : 'false', onclick: () => { cur = c; S.ui.sound('click'); draw(); el.querySelector('.dlg-body').scrollTop = 0; } }, L(a, b))));
    cells = FURNITURE.filter((t) => t.cat === cur).map((t) => { const tag = TAGS[t.act], own = h('small'), pay = btn('red slim', '', null, () => buy(t, pay)), put1 = btn('pine slim', L('摆出来', 'Place it'), null, () => { S.ui.closeAll(); S.place(t.id); }); pay.replaceChildren(t.price ? price(t.price) : h('span', null, L('自带', 'Included'))); pay.setAttribute('aria-label', L(`买${t.name}，${t.price} 金币`, `Buy ${t.en}, ${t.price} coins`)); const b = h('div', { class: 'hm-ware' }, h('div', { class: 'hm-pic' }, S.H.thumbs.get(t.id), tag && h('span', { class: 'hm-tagv' }, ico(tag[0]), L(tag[1], tag[2]))), h('b', null, nameOf(t)), own, h('div', { class: 'hm-row' }, pay, put1)); return { t, b, own, pay, put1 }; });
    grid.replaceChildren(...cells.map((c) => c.b)); home();
  };
  const home = () => { P.draw(); const M = S.me; if (!M) return; for (const { t, own, pay, put1 } of cells) { const n = M.own[t.id] || 0, one = t.kind === 'paper' || t.kind === 'plank', left = one ? n : S.H.left(t.id); put(own, n ? (one ? L('已经有了', 'Owned') : L(`已有 ${n} 件，仓库里 ${left} 件`, `${n} owned, ${left} in storage`)) : one ? L('买一次就一直能用', 'Yours to keep') : L('还没有', 'None yet')); show(pay, !(one && n) && (one || n < CAPS.same)); cls(pay, 'poor', M.coins < t.price); show(put1, left > 0 && S.H.mine); } };
  draw(); return { el, home };
}

// ---------- 宠物 ----------
function pets(S) {
  const P = purse(S), mine = h('div', { class: 'hm-list' }), grid = h('div', { class: 'hm-grid' }), more = h('p', { class: 'hm-small' }), el = box('pets', L('宠物', 'Pets'), S, mine, h('h3', { class: 'hm-h' }, ico('paw'), L('带一只回家', 'Bring one home')), more, grid); el.querySelector('header').insertBefore(P.e, el.querySelector('.x')); const K = S.H.link; let rows = new Map();
  const row = (p) => {
    const name = h('input', { type: 'text', maxlength: 8, value: p.n, placeholder: nameOf(PET[p.k]), 'aria-label': L('宠物的名字', 'Pet name'), autocomplete: 'off', enterkeyhint: 'done' }), lv = h('span'), bar = h('i'), full = h('span'), out = h('input', { type: 'checkbox' }), note = h('small');
    name.addEventListener('change', async () => { const n = name.value.trim(); if (n === rows.get(p.id)?.p.n) return; const r = await K.post('petset', { id: p.id, name: n }); if (!r.ok) { S.why(r); name.value = rows.get(p.id).p.n; } else name.value = S.me.pets.find((x) => x.id === p.id)?.n || ''; }); name.addEventListener('keydown', (e) => { if (e.key === 'Enter') name.blur(); });
    out.addEventListener('change', async () => { const r = await K.post('petset', { id: p.id, out: out.checked }); if (!r.ok) { S.why(r); out.checked = !out.checked; } });
    const feed = FOODS.map((f) => { const b = h('button', { type: 'button', class: 'hm-tool', onclick: () => once(b, async () => { const r = await K.post('feed', { id: p.id, food: f.id }); if (!r.ok) S.why({ why: r.why === 'full' ? 'fed' : r.why }); else S.ui.sound('unlock'); }) }, ico('bowl'), h('span', null, nameOf(f)), h('small', null, ico('coin'), f.price)); return b; });
    const e = h('div', { class: 'hm-petrow' }, pic(S, `pet:${p.k}`), h('div', { class: 'hm-petmain' }, h('div', { class: 'field' }, name), h('p', null, lv, note), h('p', { class: 'hm-full' }, full, h('span', { class: 'bar' }, bar)), h('div', { class: 'hm-feed' }, feed)), h('div', { class: 'hm-out' }, h('small', null, L('放在屋里', 'In the room')), h('label', { class: 'toggle' }, out, h('span'))));
    return { e, p, set: (q) => { rows.get(p.id).p = q; const f = Math.round(fullness({ f: q.f, t: K.at }, K.now())), n = loveLevel(q.lv); if (document.activeElement !== name && name.value !== q.n) name.value = q.n; if (lv._n !== n) { lv._n = n; lv.replaceChildren(hearts(n)); } put(note, n < LOVE.length - 1 ? L(`再 ${LOVE[n + 1] - q.lv} 点升级`, `${LOVE[n + 1] - q.lv} to next level`) : L('最亲密的伙伴', 'Best friends')); bar.style.transform = `scaleX(${f / 100})`; put(full, L(`饱食 ${f}`, `Fullness ${f}`)); out.checked = q.out; } };
  };
  const shopCells = PETS.map((k) => { const pay = price(k.price), b = btn('red slim', ''), buy = () => once(b, async () => { const r = await K.post('petbuy', { k: k.id, name: '' }); if (!r.ok) S.why(r); else { S.ui.sound('unlock'); el.querySelector('.dlg-body').scrollTop = 0; S.toast({ icon: 'paw', text: L(`${k.name}跟你回家了，给它起个名字吧。`, `Your ${k.en.toLowerCase()} is home. Give it a name.`), life: 4500 }); } }); b.replaceChildren(pay); sure(b, L('确定？', 'Sure?'), buy, pay.lastChild); b.setAttribute('aria-label', L(`带${k.name}回家，${k.price} 金币`, `Adopt the ${k.en.toLowerCase()}, ${k.price} coins`)); return { k, b, e: h('div', { class: 'hm-ware' }, h('div', { class: 'hm-pic' }, S.H.thumbs.get(`pet:${k.id}`)), h('b', null, nameOf(k)), h('div', { class: 'hm-row' }, b)) }; }); grid.replaceChildren(...shopCells.map((c) => c.e));
  const home = () => {
    P.draw(); const M = S.me; if (!M) return; const ids = new Set(M.pets.map((p) => p.id)); for (const k of rows.keys()) if (!ids.has(k)) rows.delete(k); let grew = false; for (const p of M.pets) { if (!rows.has(p.id)) { rows.set(p.id, row(p)); grew = true; } rows.get(p.id).set(p); } if (grew || !M.pets.length) mine.replaceChildren(...(M.pets.length ? [...rows.values()].map((r) => r.e) : [h('p', { class: 'hm-lead' }, L('家里还没有宠物。它们会在屋里走动，你可以摸它们、喂它们。', 'No pets yet. They wander around your room, and you can pat and feed them.'))]));
    put(more, L(`最多养 ${CAPS.pets} 只，屋里同时放 3 只。饿了只是没精神，不会生病。每天前 ${CARE.pats} 次抚摸和前 ${CARE.meals} 次喂食会增加亲密度。`, `Keep up to ${CAPS.pets}, three in the room at a time. Hungry pets just get sleepy, never sick. The first ${CARE.pats} pats and ${CARE.meals} meals each day raise the bond.`)); for (const c of shopCells) cls(c.b, 'poor', M.coins < c.k.price);
  };
  home(); return { el, home };
}

// ---------- 好友 ----------
const face = (S, c, ...more) => [h('i', { class: 'sw', style: S.H.swatch(c.skin) }), h('div', { class: 'hm-who' }, h('b', null, c.name), h('small', null, `UID ${c.uid}`), ...more)];
const mini = (label, icon, f, c = 'pine') => { const b = btn(`${c} slim`, label, icon, () => once(b, f)); return b; };
async function askFor(S, uid) { const r = await S.H.link.post('ask', { uid }); if (r.ok) { S.ui.sound('unlock'); S.say(r.now === 'friend' ? L('你们已经是好友了。', 'You’re friends now.') : L('申请发出去了，等对方同意。', 'Request sent.'), 'mates'); } else S.why(r); return r; }
function friends(S) {
  const K = S.H.link, q = h('input', { type: 'search', maxlength: 24, placeholder: L('输入昵称或 UID', 'Nickname or UID'), 'aria-label': L('按昵称或 UID 搜索', 'Search by nickname or UID'), autocomplete: 'off', enterkeyhint: 'search' }), res = h('div', { class: 'hm-list', 'aria-live': 'polite' }), asks = h('div', { class: 'hm-list' }), list = h('div', { class: 'hm-list' }), sent = h('div', { class: 'hm-list' }), askH = h('h3', { class: 'hm-h' }, ico('mail'), L('好友申请', 'Requests')), sentH = h('h3', { class: 'hm-h' }, ico('mates'), L('等对方同意', 'Waiting for a reply')), num = h('span'), uid = h('b', { class: 'num' }); let found = null, sig = '';
  const look = () => once(go, async () => { const v = q.value.trim(); if (!v) { found = null; drawFound(); return; } const r = await K.post('find', { q: v }, true); if (!r.ok) { S.why(r); return; } found = r.list; drawFound(); }), go = btn('red slim', L('搜索', 'Search'), 'find', look); q.addEventListener('keydown', (e) => { if (e.key === 'Enter') look(); });
  const el = box('friends', L('好友', 'Friends'), S, h('p', { class: 'hm-myuid' }, L('我的 UID ', 'My UID '), uid, h('button', { type: 'button', class: 'hm-link', onclick: () => copyUid(S) }, ico('copy'), L('复制', 'Copy'))), h('div', { class: 'field hm-find' }, q, go), res, askH, asks, h('h3', { class: 'hm-h' }, ico('heart'), L('我的好友', 'My friends'), num), list, sentH, sent);
  const rel = (c) => { const M = S.me; return M.friends.some((f) => f.uid === c.uid) ? 'friend' : M.asks.some((f) => f.uid === c.uid) ? 'asks' : M.sent.some((f) => f.uid === c.uid) ? 'sent' : ''; };
  const answer = (c, yes) => async () => { const r = await K.post('answer', { uid: c.uid, yes }); if (!r.ok) S.why(r); else if (yes) S.ui.sound('unlock'); };
  function drawFound() { res.replaceChildren(...(!found ? [] : !found.length ? [h('p', { class: 'hm-lead' }, L('没有找到。昵称要写对方现在用的，UID 是 7 位数字。', 'No one found. Use their current nickname or their 7-digit UID.'))] : found.map((c) => { const r = rel(c); return h('div', { class: 'hm-person' }, face(S, c), r === 'friend' ? h('em', null, L('已是好友', 'Friends')) : r === 'sent' ? h('em', null, L('已申请', 'Requested')) : r === 'asks' ? mini(L('同意', 'Accept'), 'check', answer(c, true), 'red') : mini(L('加好友', 'Add'), 'plus', () => askFor(S, c.uid), 'red')); }))); }
  const home = () => {
    const M = S.me; if (!M) return; put(uid, M.uid); const s = JSON.stringify([M.asks, M.friends, M.sent, S.H.mine, S.H.here?.host.uid]); if (s === sig) return; sig = s; put(num, ` ${M.friends.length} / ${SOCIAL.friends}`); show(askH, M.asks.length); show(sentH, M.sent.length);
    asks.replaceChildren(...M.asks.map((c) => h('div', { class: 'hm-person' }, face(S, c), mini(L('同意', 'Accept'), 'check', answer(c, true), 'red'), mini(L('婉拒', 'Decline'), null, answer(c, false)))));
    list.replaceChildren(...(M.friends.length ? [...M.friends].sort((a, b) => (b.on ? 1 : 0) - (a.on ? 1 : 0)).map((c) => h('div', { class: `hm-person ${c.on ? 'on' : ''}` }, face(S, c, h('small', { class: 'hm-on' }, c.on ? L('在线', 'Online') : L('不在线', 'Offline'))), h('div', { class: 'hm-acts' }, c.on && S.H.here?.host.uid !== c.uid && mini(L('去做客', 'Visit'), 'door', async () => { if (S.H.dirty) { S.visit(c.uid); return; } if (!K.send({ t: 'knock', uid: c.uid })) S.why({ why: 'net' }); }), c.on && S.H.mine && mini(L('邀请', 'Invite'), 'home', async () => { if (!K.send({ t: 'invite', uid: c.uid })) S.why({ why: 'net' }); }), mini(L('送礼', 'Gift'), 'gift', async () => S.ui.open('hm-gift', c.uid), 'red'), sure(btn('ghost slim', L('删除', 'Remove'), null, () => {}), L('确定删除', 'Sure?'), async () => { const r = await K.post('unfriend', { uid: c.uid }); if (!r.ok) S.why(r); })))) : [h('p', { class: 'hm-lead' }, L('还没有好友。搜索对方的昵称或 UID，对方同意后就能互相送礼、串门。', 'No friends yet. Search for a nickname or UID. Once they accept, you can swap gifts and visit.'))]));
    sent.replaceChildren(...M.sent.map((c) => h('div', { class: 'hm-person' }, face(S, c), mini(L('撤回', 'Cancel'), null, async () => { const r = await K.post('cancel', { uid: c.uid }); if (!r.ok) S.why(r); })))); drawFound();
  };
  home(); return { el, home };
}

// ---------- 送礼 ----------
function gift(S, uid) {
  const K = S.H.link, who = () => S.me?.friends.find((f) => f.uid === uid) || (S.H.here?.host.uid === uid ? S.H.here.host : null), c = who(), grid = h('div', { class: 'hm-grid small', role: 'radiogroup', 'aria-label': L('选礼物', 'Choose a gift') }), note = h('p', { class: 'hm-small' }), words = h('div', { class: 'hm-words', role: 'radiogroup', 'aria-label': L('附一句话', 'Add a note') }); let pick = 'coin', w = 0, sig = '';
  const send = btn('red big', L('送出', 'Send'), 'gift', () => once(send, async () => { const r = await K.post('gift', { uid, ...(pick === 'coin' ? { k: 'coin' } : { k: 'item', id: pick }), w }); if (!r.ok) { S.why(r); return; } S.ui.sound('unlock'); S.toast({ icon: 'gift', text: L(`礼物送到${c?.name || '对方'}的信箱了。`, `Your gift is in ${c?.name || 'their'}’s mailbox.`), life: 4000 }); S.ui.close('hm-gift'); }));
  const el = box('gift', c ? L(`送给${c.name}`, `A gift for ${c.name}`) : L('送礼', 'Send a gift'), S, grid, note, h('h3', { class: 'hm-h' }, ico('smile'), L('附一句话', 'Add a note')), words, send);
  words.replaceChildren(...WORDS.map((x, i) => h('button', { type: 'button', class: 'hm-word', role: 'radio', 'aria-checked': i === w ? 'true' : 'false', onclick: () => { w = i; S.ui.sound('click'); [...words.children].forEach((b, k) => b.setAttribute('aria-checked', k === w ? 'true' : 'false')); } }, L(x[0], x[1]))));
  const home = () => {
    const M = S.me; if (!M) return; const l = FURNITURE.filter((t) => t.kind !== 'paper' && t.kind !== 'plank' && S.H.left(t.id) > 0), s = l.map((t) => t.id + S.H.left(t.id)).join() + pick; if (pick !== 'coin' && !l.some((t) => t.id === pick)) pick = 'coin'; if (s === sig) return; sig = s;
    const cell = (id, p, n, m) => h('button', { type: 'button', class: 'hm-cell', role: 'radio', 'aria-checked': pick === id ? 'true' : 'false', onclick: () => { pick = id; S.ui.sound('click'); home(); } }, p, h('span', null, n), h('small', null, m)); grid.replaceChildren(cell('coin', h('span', { class: 'thumb is-ico' }, ico('coin')), L('小红包', 'Coin gift'), L(`${GIFT.coin} 金币`, `${GIFT.coin} coins`)), ...l.map((t) => cell(t.id, pic(S, t.id), nameOf(t), L(`仓库里 ${S.H.left(t.id)} 件`, `${S.H.left(t.id)} in storage`))));
    put(note, pick === 'coin' ? L(`红包由小镇出钱，不扣你的金币。每位好友每天一个，今天还能送 ${Math.max(0, GIFT.send - (M.day.sent?.length || 0))} 个。`, `The town pays for coin gifts. One per friend a day, ${Math.max(0, GIFT.send - (M.day.sent?.length || 0))} left today.`) : L(`家具会从你的仓库里送出去。今天还能送 ${Math.max(0, GIFT.items - (M.day.items || 0))} 件。`, `The item leaves your storage. ${Math.max(0, GIFT.items - (M.day.items || 0))} left to send today.`));
  };
  home(); return { el, home };
}

// ---------- 信箱 ----------
function mail(S) {
  const list = h('div', { class: 'hm-list' }), el = box('mail', L('信箱', 'Mailbox'), S, list, h('p', { class: 'hm-small' }, L(`信箱最多存 ${GIFT.mail} 件，每天能拆 ${GIFT.got} 个红包。`, `Holds up to ${GIFT.mail} gifts. You can open ${GIFT.got} coin gifts a day.`))); let sig = '';
  const home = () => {
    const M = S.me; if (!M) return; const s = M.mail.map((m) => m.id).join() + '|'; if (s === sig) return; sig = s;
    list.replaceChildren(...(M.mail.length ? [...M.mail].reverse().map((m) => { const t = m.k === 'item' ? ITEM[m.v] : null, W = WORDS[m.w] || WORDS[0]; return h('div', { class: 'hm-person' }, t ? pic(S, t.id) : h('span', { class: 'thumb is-ico' }, ico('coin')), h('div', { class: 'hm-who' }, h('b', null, t ? nameOf(t) : L(`${m.v} 金币`, `${m.v} coins`)), h('small', null, L(`${m.name}：${W[0]}`, `${m.name}: ${W[1]}`))), mini(L('领取', 'Open'), 'gift', async () => { const r = await S.H.link.post('open', { id: m.id }); if (!r.ok) { S.why(r); return; } S.ui.sound('unlock'); S.say(t ? L(`${t.name}放进仓库了。`, `${t.en} is in your storage.`) : L(`得到 ${m.v} 金币。`, `You got ${m.v} coins.`), 'gift'); }, 'red')); }) : [h('p', { class: 'hm-lead' }, L('信箱是空的。好友送你的礼物会放在这里。', 'Nothing here yet. Gifts from friends land here.'))]));
  };
  home(); return { el, home };
}

// ---------- 客人名片 ----------
function card(S, id) {
  const f = S.v?.folk.get(id), acts = h('div', { class: 'hm-acts big' }), el = box('card', f?.name || L('客人', 'Guest'), S, f && h('div', { class: 'hm-person' }, h('i', { class: 'sw', style: S.H.swatch(f.skin ?? 0) }), h('div', { class: 'hm-who' }, h('b', null, f.name), h('small', null, `UID ${f.uid}`), f.host && h('small', null, L('这间屋子的主人', 'Host')))), acts), K = S.H.link; let sig = '';
  const home = () => {
    const M = S.me; if (!M || !f) return; const c = f, isF = M.friends.some((x) => x.uid === c.uid), asked = M.asks.some((x) => x.uid === c.uid), out = M.sent.some((x) => x.uid === c.uid), s = `${isF}${asked}${out}`; if (s === sig) return; sig = s;
    acts.replaceChildren(...[isF ? btn('red', L('送礼', 'Send a gift'), 'gift', () => { S.ui.close('hm-card'); S.ui.open('hm-gift', c.uid); }) : asked ? mini(L('同意加好友', 'Accept request'), 'check', async () => { const r = await K.post('answer', { uid: c.uid, yes: true }); if (!r.ok) S.why(r); }, 'red') : out ? h('em', null, L('已经发过好友申请', 'Friend request sent')) : mini(L('加好友', 'Add friend'), 'plus', () => askFor(S, c.uid), 'red'), S.H.mine && sure(btn('pine', L('请对方回家', 'Ask to leave'), 'door', () => {}), L('确定吗', 'Sure?'), () => { K.send({ t: 'kick', uid: c.uid }); S.ui.close('hm-card'); })].filter(Boolean));
  };
  home(); return { el, home };
}
