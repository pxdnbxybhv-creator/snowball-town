// 家园总管：把账号连接、3D 小屋和界面接在一起。界面在 js/ui/home.js，规则和数值在 js/data/home.js。
import { L } from '../core/i18n.js';
import { SKINS } from '../data/skins.js';
import { ITEM } from '../data/furniture.js';
import { HomeLink } from '../net/home.js';

export class House {
  /**
   * @param {any} game
   * @param {{enter:Function, exit:Function}} api enter 切到家园画面；exit 回大厅
   */
  constructor(game, api) {
    this.game = game; this.api = api; this.view = null; this.thumbs = null; this.here = null; this.notes = []; this.pay = null; this.tune = 0; this.wantEdit = '';
    const S = game.settings, face = () => ({ name: S.name, skin: S.skin, look: S.look, lang: L('zh', 'en') });
    this.link = new HomeLink({ site: !!document.querySelector('meta[name=online]'), face, on: { change: () => this._change(), msg: (d) => this._msg(d), note: (n) => this._note(n) } });
  }
  get ready() { return this.link.site; }
  get me() { return this.link.me; }
  get ui() { return this.game.ui?.home; }
  /** 当前在自己家里 */
  get mine() { return !!this.here?.mine; }
  _change() { this.ui?.changed(); }

  // ---------- 进出 ----------
  /** 准备好 3D 小屋；第一次会花一点时间 */
  async _ready() {
    if (this.view) return; const [{ HomeView }, { Thumbs }] = await Promise.all([import('./scene.js'), import('./thumbs.js')]); if (this.view) return; const { stage, characters } = this.game;
    const v = new HomeView(stage, characters, (n, d) => this._ev(n, d)); this.thumbs = new Thumbs(stage.renderer, v.mat.on); v.decor({ lay: Object.values(ITEM).filter((t) => t.lit).slice(0, 2).map((t) => ({ i: t.id, x: 0, z: 0, r: 0 })), paper: 'paper_cream', plank: 'plank_oak' });
    const c = characters.guest(0, null); v.folkG.add(c.kid.root); await stage.prepare(v.scene, v.camera); v.folkG.remove(c.kid.root); characters.dropGuest(c); this.view = v;
  }
  /** 进屋；uid 省略为自己家，off 返回 true 表示等的时候已经关掉了。返回 true，或原因：none off down full old err left */
  async enter(uid = '', off = () => false) {
    if (!(await this.link.ensure())) return this.link.status; try { await this._ready(); } catch (e) { console.error('小屋载入失败', e); return 'err'; }
    if (off() || this.game.state !== 'lobby') return 'left'; this.here = null; this.link.go(uid || this.link.uid); this.api.enter(); return true;
  }
  /** 从别的地方去串门：已经在家园里就直接换一间 */
  go(uid) { if (this.game.state === 'home') { this.stopEdit(false); this.here = null; this.link.go(uid || this.link.uid); this.ui.moving(); return Promise.resolve(true); } return this.enter(uid); }
  exit() { this.stopEdit(false); this.link.out(); this.here = null; this.view?.leave(); this.api.exit(); }

  // ---------- 服务器的消息 ----------
  _msg(d) {
    const v = this.view, in3 = this.game.state === 'home' && v;
    if (d.t === 'room') { if (!in3) { if (!d.mine && this.game.state === 'lobby') this.ui.visit(d.host.uid); return; } this.link.place = d.mine ? this.link.uid : d.host.uid; const E = v.edit && d.mine && this.here?.mine ? v.edit.list : null, dirty = v.edit?.dirty; this.here = { host: d.host, mine: d.mine, you: d.you }; if (!v.on) v.enter(); v.room(d); if (E) { v.startEdit(); v.reuse(E, dirty); } this.ui.arrived(); return; }
    if (d.t === 'invite' || d.t === 'knock') { this._note({ k: d.t, from: d.from, at: Date.now() }); return; }
    if (d.t === 'welcome') { this.ui.say(L(`${d.name}请你进屋。`, `${d.name} let you in.`), 'door'); this.ui.visit(d.from.uid); return; }
    if (d.t === 'say') { this.ui.said(d); return; }
    if (d.t === 'end') { this.ui.ended(d.why); return; }
    if (d.t === 'cut') { if (in3) this.ui.cut(d.moved); return; }
    if (!in3 || !this.here) return;
    if (d.t === 'come') { v.come(d.p); this.ui.say(d.p.host ? L(`${d.p.name}回来了`, `${d.p.name} is home`) : L(`${d.p.name}来做客了`, `${d.p.name} came to visit`), 'door'); this.game.audio.ui('open'); } else if (d.t === 'left') { const f = v.folk.get(d.id); if (f) this.ui.say(L(`${f.name}走了`, `${f.name} left`), 'door'); v.left(d.id); } else if (d.t === 'mv') v.moved(d.l);
    else if (d.t === 'emo') v.emote(d.id, d.e); else if (d.t === 'lay') { if (!v.edit) v.decor(d); } else if (d.t === 'pets') { v.setPets(d.pets); if (d.ate) v.petDo(d.ate, 'eat'); }
  }
  /** 通知：打仗的时候先攒着，回到大厅再说；邀请和敲门过了十分钟就不提了 */
  _note(n) { if (n.k === 'pay') { this.pay = { ...n, at: Date.now() }; this.ui?.paid(this.pay); if (this.game.state === 'match' || this.game.state === 'results') return; } this.notes.push(n); if (this.notes.length > 12) this.notes.shift(); this.flush(); }
  flush() { if (this.game.state === 'match' || !this.ui) return; const l = this.notes; this.notes = []; for (const n of l) if (!n.at || Date.now() - n.at < 600e3) this.ui.note(n); }

  // ---------- 小屋里的事 ----------
  _ev(n, d) {
    const A = this.game.audio, U = this.ui; if (n === 'move') { if (d && this.here) this.link.send({ t: 'mv', ...d }); return; } if (!U) return;
    if (n === 'use') { if (d.act === 'game') U.play(d.game); else if (d.act === 'tune') { this.tune = (this.tune + 1) % 3; A.music(['menu', 'results', null][this.tune]); U.say([L('唱片机：大厅的曲子', 'Record: the town theme'), L('唱片机：颁奖的曲子', 'Record: the winners’ tune'), L('唱片机停了', 'The record stopped')][this.tune], 'note'); A.ui('click'); } else A.ui(d.act === 'light' ? 'click' : 'hover'); }
    else if (n === 'sound') A.ui('click'); else U.ev(n, d);
  }
  emote(e) { const v = this.view; if (!v?.me) return; v.emote(v.me.id, e); this.link.send({ t: 'emo', e }); }
  startEdit() { if (!this.mine || this.view.edit) return; this.view.startEdit(); this.deco = { paper: this.view.paper, plank: this.view.plank }; }
  /** 不保存：摆放、墙纸和地板都回到原来 */
  stopEdit(keep) { const v = this.view; if (!v?.edit) return; v.endEdit(keep); if (!keep && this.me) v.decor({ lay: this.me.lay, paper: this.me.paper, plank: this.me.plank }); }
  get dirty() { const v = this.view; return !!v?.edit && (v.edit.dirty || v.paper !== this.me?.paper || v.plank !== this.me?.plank); }
  async save() {
    const v = this.view; if (!v?.edit) return { ok: true }; if (!this.dirty) { this.stopEdit(false); return { ok: true }; } const r = await this.link.post('save', { rev: this.me.rev, lay: v.edit.list, paper: v.paper, plank: v.plank });
    if (r.ok) this.stopEdit(true); else if (r.why === 'rev') { await this.link.post('me'); this.stopEdit(false); } return r;
  }
  /** 仓库里还剩几件（装修时按正在改的清单算） */
  left(id) { const M = this.me; if (!M) return 0; const l = this.view?.edit ? this.view.edit.list : M.lay; let n = M.own[id] || 0; for (const o of l) if (o.i === id) n--; return n; }

  // ---------- 单机对局的金币 ----------
  /** 不阻塞开局。开局和结算都绑定到同一局，慢响应不会覆盖下一场的结算栏。 */
  async beginSolo(match) {
    if (!(await this.link.ensure()) || this.game.match !== match) return null;
    const r = await this.link.post('begin', { mode: match.mode }, true);
    return r.ok ? r.ticket : null;
  }
  async solo(match, round) {
    const ticket = await round;
    if (!ticket) return;
    const r = await this.link.post('solo', { mode: match.mode, ticket });
    if (this.game.match !== match || this.game.state !== 'results') return;
    if (r.ok) {
      this.pay = { k: 'pay', n: r.got, cap: r.cap, at: Date.now() };
      this.ui?.paid(this.pay);
    } else this.ui?.why(r);
  }
  update(dt) { const v = this.view; if (!v) return; v.update(dt); this.thumbs.update(); }
  swatch(i) { const s = SKINS[i] || SKINS[0]; return `--a:${s.jacket};--b:${s.scarf}`; }
}
