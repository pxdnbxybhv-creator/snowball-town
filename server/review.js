// 只向服务端输出复核线索。观察数据与对局、积分、家园存档分开，结束时一并释放。
import { TICK } from '../js/config.js';
import { AimCheck } from './aim-check.js';
import { Participation, synchronized } from './participation.js';

const log = (event) => console.warn('[fair-play]', JSON.stringify(event));

export class MatchReview {
  constructor(mode, report = log) {
    this.mode = mode;
    this.report = report;
    this.records = new WeakMap();
  }

  // 用本局参战记录区分玩家。断线保留已发标记，重新绑定账号后重新统计。
  connect(m, p) {
    let r = this.records.get(m.credit);
    if (!r) {
      r = { play: new Participation(), sent: new Set(), defeats: new WeakMap(), total: 0 };
      this.records.set(m.credit, r);
    }
    r.aim = new AimCheck();
    r.hits = p.stats.hits;
  }

  _flag(m, event) {
    const r = this.records.get(m.credit);
    if (!event || r.sent.has(event.kind)) return;
    r.sent.add(event.kind);
    // uid 仅取自登录连接。房间号、重连密钥、IP、昵称和玩家操作都不进入日志。
    try { this.report({ at: Date.now(), mode: this.mode, uid: m.uid || null, ...event }); }
    catch { /* 日志不可用不影响游戏 */ }
  }

  order(m, order, wave) {
    const { play } = this.records.get(m.credit);
    if (order?.k === 'ready') {
      if (order.on === false || play.readyWave === wave) return;
      play.readyWave = wave;
    }
    play.mark();
  }

  input(tick, m, M, p, q) {
    if (M.state !== 'playing' || !p.alive || M.x?.locked(p)) return;
    const { aim, play, sent } = this.records.get(m.credit);
    if (q) {
      aim.input(tick, p, q);
      play.input(tick, q, p, M.siege);
      if (play.loop && !sent.has('input-loop')) this._flag(m, { kind: 'input-loop', samples: play.loop });
    }
    if (M.siege?.phase !== 'build') play.step();
  }

  // 从服务端事件中统计对阵。电脑、同账号和非对称阵营的击倒不作为互刷依据。
  events(tick, members, M, events) {
    for (const m of members) {
      if (!m.conn || m.pid < 0) continue;
      const r = this.records.get(m.credit), p = M.players[m.pid];
      if (p.alive && p.cmd.fire && p.stats.hits > r.hits) r.play.mark();
      r.hits = p.stats.hits;
      this._flag(m, r.aim.events(tick, m.pid, events));
    }
    // 长局也要复核，避免先前的同步行为被有限长度的摘要覆盖。
    if (tick % Math.round(10 / TICK) === 0) this._pairs(members, false);
    if (M.x || M.siege) return;
    for (const e of events) {
      if (e.type !== 'ko' || e.attacker === e.victim) continue;
      const a = members.find(m => m.conn && m.pid === e.attacker);
      const v = members.find(m => m.conn && m.pid === e.victim);
      if (!a?.uid || !v?.uid || a.uid === v.uid) continue;
      const r = this.records.get(a.credit);
      r.total++;
      r.defeats.set(v.credit, (r.defeats.get(v.credit) || 0) + 1);
    }
  }

  finish(members) {
    for (const m of members) {
      if (!m.conn || m.pid < 0) continue;
      const r = this.records.get(m.credit), p = r.play;
      if (p.sparse && m.credit.active) this._flag(m, { kind: 'low-activity',
        seconds: Math.round(p.playable * TICK), covered: Math.round(p.covered * TICK) });
    }
    this._pairs(members, true);
  }

  _pairs(members, final) {
    const seated = members.filter(m => m.conn && m.pid >= 0 && m.uid);
    // 同一网络、经常组队、战绩好都不产生标记。最多八人，两两复核。
    for (let i = 0; i < seated.length; i++) for (let j = 0; j < i; j++) {
      const a = seated[i], b = seated[j];
      if (a.uid === b.uid) continue;
      const x = this.records.get(a.credit), y = this.records.get(b.credit);
      if (!x.sent.has('synchronized') && synchronized(x.play.trace, y.play.trace)) {
        this._flag(a, { kind: 'synchronized', peer: b.uid, samples: Math.min(x.play.trace.length, y.play.trace.length) });
      }
      if (final) { this._pair(a, x, b, y); this._pair(b, y, a, x); }
    }
  }

  _pair(a, x, b, y) {
    const n = x.defeats.get(b.credit) || 0;
    if (n >= 4 && n >= x.total * 0.8 && !y.defeats.has(a.credit) && y.play.sparse && b.credit.active) {
      this._flag(a, { kind: 'one-sided', peer: b.uid, knockouts: n, humanTotal: x.total });
    }
  }
}
