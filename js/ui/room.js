// 联机对话框：快速匹配、开房间、输房间号、分享链接、分队、房主开局。状态都在 js/net/online.js，这里只负责画。
import { h, ico, show } from './dom.js';
import { btn, dialog, countdown } from './menu.js';
import { MODES, DIFFICULTY, TEAMS, XTEAMS, nightmareOpen } from '../config.js';
import { SKINS } from '../data/skins.js';
import { NET_MODES, MAX_HUMANS, cleanCode, validCode } from '../net/proto.js';
import { L, nameOf } from '../core/i18n.js';

const TICON = ['deer', 'snowman'], XICON = ['human', 'pumpkin'];
const WHY = () => ({
  gone: L('没找到这个房间，可能已经散了。', 'That room doesn’t exist any more.'), full: L(`房间满了，最多 ${MAX_HUMANS} 人。`, `That room is full (${MAX_HUMANS} players max).`),
  version: L('游戏刚更新过，请刷新页面再进。', 'The game was just updated. Refresh the page and try again.'), lost: L('连不上联机服务器，请检查网络后再试。', 'Can’t reach the game server. Check your connection and try again.'),
  idle: L('你有一会儿没动，已经离开这局。', 'You were away for a while, so you left the match.'), busy: L('服务器满了，过一会儿再试。', 'The server is full. Try again in a bit.'),
  moved: L('你在另一个页面进了这个房间。', 'You joined this room from another tab.'), bad: L('出了点问题，请刷新页面再试。', 'Something went wrong. Refresh the page and try again.'),
});

export function buildRoom(ui) {
  const O = ui.hooks.online, S = ui.settings, max = L(8, 12), body = h('div', { class: 'room' }); let sig = '', sentName = S.name, nameT = 0, codeText = '';
  const quit = () => { ui.sound('close'); O.leave(); ui.close('room'); };
  const el = dialog('friends', L('联机', 'Play online'), quit, body), title = el.querySelector('h2');
  const nick = () => { const i = h('input', { type: 'text', maxlength: max, value: S.name, placeholder: L('起个名字', 'Pick a name'), autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-label': L('昵称', 'Nickname'), oninput: () => { S.name = [...i.value.trim()].slice(0, max).join(''); ui.save(); clearTimeout(nameT); nameT = setTimeout(() => { if (O.status === 'in' && S.name !== sentName) { sentName = S.name; O.send({ t: 'me', name: S.name, skin: S.skin, look: S.look }); } }, 500); }, onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); i.blur(); } } }); return h('div', { class: 'field room-name' }, h('span', { class: 'lab' }, L('昵称', 'Nickname')), i); };
  const note = () => O.why && h('p', { class: 'room-err', role: 'alert' }, WHY()[O.why] || WHY().bad);

  function idle() {
    if (O.invite) return [note(), h('p', { class: 'room-lead' }, L('朋友邀请你进房间', 'A friend invited you to room')), h('p', { class: 'room-code num', lang: 'en' }, O.invite), nick(), btn('red big', L('进房间', 'Join the room'), 'play', () => { ui.sound('start'); O.join(O.invite); })];
    const code = h('input', { type: 'text', class: 'num', maxlength: 9, value: codeText, placeholder: L('房间号', 'Room code'), autocomplete: 'off', autocapitalize: 'characters', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'go', 'aria-label': L('房间号', 'Room code'), oninput: () => { const v = cleanCode(code.value); if (v !== code.value) code.value = v; codeText = v; go.disabled = !validCode(v); }, onkeydown: (e) => { if (e.key === 'Enter' && !go.disabled) go.click(); } });
    const go = btn('pine', L('加入', 'Join'), null, () => { ui.sound('start'); O.join(codeText); }); go.disabled = !validCode(codeText);
    return [note(), h('p', { class: 'room-lead' }, L(`快速匹配会通知大厅里的人；开房间就把链接发给朋友。最多 ${MAX_HUMANS} 人，空位由电脑补齐（无尽抵御里全是真人）。`, `Quick match lets everyone in the lobby know. Or open a room and send friends the link. Up to ${MAX_HUMANS} players; bots fill in, except in Endless Defence.`)), nick(), h('div', { class: 'room-pick' }, btn('red big', L('快速匹配', 'Quick match'), 'mates', () => { ui.sound('start'); O.quick(); }), btn('pine big', L('开房间', 'Open a room'), 'home', () => { ui.sound('start'); O.create(); })), h('div', { class: 'field room-join' }, h('span', { class: 'lab' }, L('朋友已经开好了？', 'Got a code?')), h('div', { class: 'room-row' }, code, go))];
  }
  const wait = () => [h('p', { class: 'room-wait', role: 'status' }, h('i', { class: 'spin', 'aria-hidden': 'true' }, ico('flake')), L('正在连接服务器…', 'Connecting…'))];

  async function share(b) {
    const url = O.link(), text = L('来圣诞雪仗打一局！', 'Join my snowball fight!'), said = (t) => { b.lastChild.textContent = t; setTimeout(() => { if (b.isConnected) b.lastChild.textContent = L('发链接给朋友', 'Send the link'); }, 2200); }; ui.sound('click');
    if (navigator.share && ui.mode === 'touch') { try { await navigator.share({ title: L('圣诞雪仗', 'Snowball Town'), text, url }); return; } catch (e) { if (e?.name === 'AbortError') return; } }
    try { await navigator.clipboard.writeText(url); said(L('链接已复制', 'Link copied')); } catch { const i = h('input', { type: 'text', value: url, readonly: true, class: 'room-link', 'aria-label': L('邀请链接', 'Invite link') }); b.after(i); i.focus(); i.select(); }
  }
  function inside() {
    const R = O.room, open = !!R.open, host = !open && R.you === R.host, m = MODES[R.mode], sg = R.mode === 'siege', teams = R.mode !== 'ffa' && !sg, x = R.mode === 'xmas', cap = x ? [m.humans, m.players - m.humans] : [m.players / 2, m.players / 2], on = R.list.filter((p) => p.on);
    const who = (p, i) => h('li', { class: `${i === R.you ? 'me' : ''} ${p.on ? '' : 'off'}` }, h('i', { class: 'sw', style: `--a:${SKINS[p.skin].jacket};--b:${SKINS[p.skin].scarf}` }), h('b', null, i === R.you ? L(`${p.name || '你'}（你）`, `${p.name || 'You'}${p.name ? ' (you)' : ''}`) : p.name || L(`玩家${i + 1}`, `Player ${i + 1}`)), !open && i === R.host && h('span', { class: 'room-host' }, ico('crown'), L('房主', 'Host')));
    const rows = R.list.map((p, i) => [p, i]), bots = (n) => n > 0 && h('li', { class: 'bots' }, L(`电脑 ${n} 名`, `${n} bot${n > 1 ? 's' : ''}`));
    const col = (t) => { const l = rows.filter(([p]) => p.team === t), mine = R.list[R.you].team === t; return h('div', { class: `room-team ${x ? 'x' : 't'}${t}` }, h('h3', null, ico((x ? XICON : TICON)[t]), nameOf((x ? XTEAMS : TEAMS)[t])), h('ul', null, l.map(([p, i]) => who(p, i)), bots(cap[t] - l.filter(([p]) => p.on).length)), !open && !mine && !R.live && l.length < cap[t] && btn('pine slim', x ? (t ? L('当捣蛋鬼', 'Be a trickster') : L('当人类', 'Be a human')) : L('换到这队', 'Join this team'), null, () => { ui.sound('click'); O.send({ t: 'team', team: t }); })); };
    const seg = (name, list, cur, set, label) => h('div', { class: 'seg', role: 'radiogroup', 'aria-label': label }, list.map(([id, t]) => h('label', null, h('input', { type: 'radio', name, value: id, checked: cur === id, onchange: () => { ui.sound('click'); set(id); } }), h('span', null, t))));
    const levels = Object.entries(DIFFICULTY).filter(([id]) => id !== 'nightmare' || nightmareOpen(S) || R.level === id).map(([id, d]) => [id, nameOf(d)]);
    const b = btn('pine', L('发链接给朋友', 'Send the link'), 'globe', () => share(b)), alone = on.length < 2;
    return [h('div', { class: 'room-top' }, open ? h('div', null, h('span', { class: 'lab' }, L(`${m.name}，开打倒计时`, `${m.en} starts in`)), countdown(h('p', { class: 'room-code num', lang: 'en', role: 'timer' }), () => O.room?.at)) : h('div', null, h('span', { class: 'lab' }, L('房间号', 'Room code')), h('p', { class: 'room-code num', lang: 'en' }, R.code)), b),
      teams ? h('div', { class: 'room-teams' }, col(0), col(1)) : h('div', { class: 'room-team solo' }, h('ul', null, rows.map(([p, i]) => who(p, i)), !sg && bots(m.players - on.length))),
      open ? h('p', { class: 'room-lead' }, alone && sg ? L('已经通知大厅里的人。没人来也可以先一个人守塔，别人随时能加入。', 'Everyone in the lobby can see you. If nobody comes, hold the tower alone and people can still jump in.') : sg ? L('有人来了，马上一起守塔。', 'You’ve got company! Defending together soon.') : alone ? L('已经通知大厅里的人。没人来就先和电脑打，别人随时能加入。', 'Everyone in the lobby can see you. If nobody comes, you start with bots and people can still jump in.') : L('有人来了，马上开打。空位由电脑补齐。', 'You’ve got company! Starting soon, with bots in the empty spots.')) : host ? h('div', { class: 'room-set' }, seg('room-mode', NET_MODES.map((id) => [id, nameOf(MODES[id])]), R.mode, (mode) => O.send({ t: 'set', mode }), L('模式', 'Mode')), seg('room-level', levels, R.level, (level) => O.send({ t: 'set', level }), sg ? L('难度', 'Difficulty') : L('电脑难度', 'Bot difficulty'))) : null,
      h('div', { class: 'room-foot' }, btn('pine', L('离开', 'Leave'), null, quit), R.live ? h('p', { class: 'room-info', role: 'status' }, L('正在进入对局…', 'Joining the match…')) : open ? (alone ? btn('red big', sg ? L('先开始守塔', 'Start defending') : L('先和电脑打', 'Start with bots'), null, () => { ui.sound('start'); O.send({ t: 'go' }); }) : h('p', { class: 'room-info', role: 'status' }, L(`${on.length} 人，准备开打…`, `${on.length} players, get ready…`))) : host ? btn('red big', on.length > 1 ? L(`开打（${on.length} 人）`, `Start (${on.length} players)`) : L('开打', 'Start'), null, () => { ui.sound('start'); O.send({ t: 'go' }); }) : h('p', { class: 'room-info', role: 'status' }, h('span', null, sg ? L(`${nameOf(m)}，难度${nameOf(DIFFICULTY[R.level])}`, `${nameOf(m)}, ${nameOf(DIFFICULTY[R.level])}`) : L(`${nameOf(m)}，电脑难度${nameOf(DIFFICULTY[R.level])}`, `${nameOf(m)}, ${nameOf(DIFFICULTY[R.level])} bots`)), L('等房主开始…', 'Waiting for the host…')))];
  }
  function draw(force) {
    const s = O.status === 'in' && O.room ? 'in' : O.status === 'wait' ? 'wait' : 'idle', k = JSON.stringify([s, O.why, O.invite, O.room]); if (!force && k === sig) return; sig = k; const f = document.activeElement, tag = body.contains(f) ? f.name || f.className : '';
    title.textContent = s !== 'in' ? L('联机', 'Play online') : O.room.open ? L('快速匹配', 'Quick match') : L('和朋友一起玩', 'Play with friends');
    body.className = `room is-${s} ${s === 'in' && O.room.open ? 'is-open' : ''}`; body.replaceChildren(...(s === 'in' ? inside() : s === 'wait' ? wait() : idle()).filter(Boolean)); show(el.querySelector('.x'), s !== 'in');
    if (tag && ui.mode !== 'touch') { const n = [...body.querySelectorAll('input,button')].find((e) => (e.name || e.className) === tag && (e.type !== 'radio' || e.checked)); n?.focus({ preventScroll: true }); }
  }
  draw(true); return { el, changed: () => draw(false), quit };
}
