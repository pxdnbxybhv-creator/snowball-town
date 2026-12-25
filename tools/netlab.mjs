// 联机实验台：虚拟时钟 + 模拟网络（延迟、抖动、有序到达），服务器和多个客户端在同一个进程里跑。供 net.test.mjs 使用，也可单独运行：
//   node tools/netlab.mjs --rtt 80 --jitter 30 --mode team
import { TICK, MODES } from '../js/config.js';
import { mulberry } from '../js/core/util.js';
import { LAYOUT } from '../js/map/layout.js';
import { World } from '../js/sim/world.js';
import { Bots } from '../js/sim/bots.js';
import { Room } from '../server/room.js';
import { NetMatch } from '../js/net/mirror.js';
import { SIM_V } from '../js/net/proto.js';

export class Lab {
  constructor({ rtt = 80, jitter = 20, seed = 1, spike = 0, open = '' } = {}) { this.t = 1000; this.rng = mulberry(seed); this.rtt = rtt; this.jitter = jitter; this.spike = spike; this.q = []; this.clients = []; this.room = new Room({ code: 'TEST2', rand: this.rng, open }); if (open) this.room.expect(this.t); }
  /** 有序到达：后发的不会早于先发的 */
  post(link, fn) { let d = this.rtt / 2 + this.rng() * this.jitter; if (this.spike && this.rng() < this.spike) d += 150; const at = Math.max(link.at || 0, this.t + d); link.at = at; this.q.push({ at, fn, n: this.n = (this.n || 0) + 1 }); }
  add(o = {}) { const c = new Client(this, o); this.clients.push(c); return c; }
  /** 推进 ms 毫秒：每毫秒投递到期的消息；服务器每 16 毫秒、客户端每 fps 帧各走各的 */
  run(ms, each) {
    const end = this.t + ms; while (this.t < end) {
      this.t++; if (this.q.length) { const due = this.q.filter((m) => m.at <= this.t); if (due.length) { this.q = this.q.filter((m) => m.at > this.t); due.sort((a, b) => a.at - b.at || a.n - b.n); for (const m of due) m.fn(); } }
      if (Math.floor(this.t) % 16 === 0) this.room.advance(this.t); for (const c of this.clients) c.poll(); if (each && each() === false) return;
    }
  }
}

export class Client {
  constructor(lab, { name = 'A', key = 'key-' + name + '-000000', brain = 'normal', create = false, fps = 60, drive = null, v = SIM_V }) {
    Object.assign(this, { lab, name, key, brain, fps, drive, v }); this.up = {}; this.down = {}; this.next = lab.t; this.acc = 0; this.events = []; this.log = []; this.match = null; this.connect(create);
  }
  connect(create = false) {
    const lab = this.lab, me = this, conn = this.conn = { open: true, send: (d) => { const x = typeof d === 'string' ? d : d.slice(0); lab.post(me.down, () => { if (me.conn === conn) me.recv(x); }); }, close: (code, why) => { conn.open = false; me.closed = why; } };
    this.tell({ t: 'hi', v: this.v, key: this.key, name: this.name, skin: 1, look: {}, create });
  }
  drop() { const c = this.conn; this.conn = null; this.lab.post(this.up, () => this.lab.room.gone(c, this.lab.t)); }
  tell(d) { const c = this.conn; if (!c) return; const x = d instanceof ArrayBuffer ? d : typeof d === 'string' ? d : JSON.stringify(d); this.lab.post(this.up, () => this.lab.room.message(c, x, this.lab.t)); }
  recv(d) {
    if (typeof d !== 'string') { this.match?.onSnap(d); return; } const o = JSON.parse(d); this.log.push(o.t);
    if (o.t === 'room') this.info = o; else if (o.t === 'no') this.refused = o.why; else if (o.t === 'begin') this.begin(o); else if (o.t === 'seat') { const p = this.match?.players[this.match.map(o.p)]; if (p) { p.name = o.name; p.seat = o.human; p.bot = !o.human && !this.match.siege; if (this.match.siege) p.gone = !o.human; } } else this.match?.onMsg(o);
  }
  /** 圣诞特供：卡一出来就随手选一张 */
  pick(m) { if (m.x.ultOfferFor(0)) m.x.chooseUlt(0, this.lab.rng() * 3 | 0); if (m.x.offerFor(0)) m.x.choose(0, 0); if (m.players[0].team === 1 && m.x.ultReady(m.players[0]) && m.seq % 60 === 0) m.players[0].cmd.collect = true; }
  begin(o) {
    if (this.match) this.match.dispose(); const r = o.roster.map((q) => ({ ...q, name: q.name || 'bot' + q.nick, bot: !q.human })); [r[0], r[o.pid]] = [r[o.pid], r[0]]; this.world ||= new World(LAYOUT); this.pid = o.pid;
    this.match = new NetMatch({ world: this.world, layout: LAYOUT, mode: o.mode, roster: r, seed: 1, rules: o.mode === 'xmas' || o.mode === 'siege' ? { level: o.level } : undefined }, { pid: o.pid, id: o.id, time: o.time, send: (b) => this.tell(b), tell: (d) => this.tell(d), clock: () => this.lab.t }); for (const [id, k] of o.props) this.match.setProp(id, k); this.match.place(o.at); this.events = []; this.acc = 0;
    const real = this.match.players.map((p) => !p.bot); for (const p of this.match.players) p.bot = p.id === 0 && !!this.brain; this.ai = this.brain ? new Bots(this.match, this.brain, 5) : null; for (const p of this.match.players) p.bot = p.id > 0 && !real[p.id]; if (this.match.siege) for (const p of this.match.players) if ((p.gone = p.bot)) { p.bot = false; p.alive = false; }
  }
  poll() {
    if (this.lab.t < this.next) return; const dt = 1 / this.fps; this.next += 1000 / this.fps; const m = this.match; if (!m || !this.conn) return; this.acc += dt * m.rate;
    while (this.acc >= TICK) { this.acc -= TICK; this.ai?.update(TICK); if (m.x && this.brain) this.pick(m); this.drive?.(this, m); m.step(TICK); m.players[0].cmd.slot = -1; } m.frame(dt, this.acc / TICK); for (const e of m.drain()) { this.events.push(e); this.onEvent?.(e); }
  }
}

if (process.argv[1]?.endsWith('netlab.mjs')) {
  const A = process.argv, arg = (k, d) => (A.includes('--' + k) ? A[A.indexOf('--' + k) + 1] : d), mode = arg('mode', 'team'), rows = [];
  for (let seed = 1; seed <= +arg('seeds', 3); seed++) {
    const lab = new Lab({ rtt: +arg('rtt', 80), jitter: +arg('jitter', 20), spike: +arg('spike', 0), seed }), a = lab.add({ name: 'A', create: true, brain: arg('brain', 'normal') }); lab.run(400); a.tell({ t: 'set', mode, level: 'normal' }); lab.run(200); a.tell({ t: 'go' }); lab.run(400);
    const room = lab.room, M = room.match, pid = a.pid, hum = M.players[pid]; let bytes = 0, up = 0; const s0 = a.conn.send; a.conn.send = (d) => { bytes += d.length || d.byteLength; s0(d); }; const t0 = a.tell; a.tell = function (d) { up++; t0.call(this, d); };
    lab.run((MODES[mode].time + 80) * 1000, () => room.live); lab.run(600); const bots = M.players.filter((p) => p !== hum), avg = (f) => bots.reduce((s, p) => s + f(p), 0) / bots.length, S = a.match.stats;
    rows.push({ 种子: seed, 时长: +M.time.toFixed(0), 胜者: `${M.winner}/${a.match.winner}`, 真人命中率: +(hum.stats.hits / Math.max(1, hum.stats.shots)).toFixed(2), 电脑命中率: +avg((p) => p.stats.hits / Math.max(1, p.stats.shots)).toFixed(2), 真人击倒: hum.stats.ko, 真人倒下: hum.stats.down, 电脑平均击倒: +avg((p) => p.stats.ko).toFixed(1), 纠正次数每秒: +(S.fixes / M.time).toFixed(2), 最大偏差: +S.maxErr.toFixed(2), 大偏差次数: S.jumps || 0, 画面延迟ms: Math.round(a.match.delay * 1000), 下行KBs: +(bytes / M.time / 1024).toFixed(1), 上行条每秒: +(up / M.time).toFixed(1) });
  }
  console.table(rows);
}
