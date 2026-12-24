// 家园存档：内存里一份，磁盘上一份快照加流水。没有依赖。
// 每次操作把改动过的账号整条写成流水里的一行，一行就是一次完整的操作，所以送礼这种牵涉两个人的事不会只成一半。
// 写进磁盘（fsync）之后 commit() 才返回 true。写不进去时 ok 变成 false，外层应当拒绝新的操作；之后自动重试，恢复了再放行。
// 目录里的文件：home.jsonl 快照（第一行是头），home.N.log 流水。备份时把整个目录复制走即可。
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

const VERSION = 1, BIG = 24 << 20, idle = () => new Promise((r) => setImmediate(r));

export class Store {
  /** 目录不能写时直接抛错，由外层决定关掉家园 */
  static async open(dir, { big = BIG } = {}) {
    await fsp.mkdir(dir, { recursive: true, mode: 0o700 }); const probe = path.join(dir, `.probe-${process.pid}`); await fsp.writeFile(probe, 'ok'); await fsp.unlink(probe);
    const s = new Store(dir, big); s._load(); await s._roll(); s._snapshot(); return s;
  }
  constructor(dir, big) { this.dir = dir; this.big = big; this.recs = new Map(); this.ok = true; this.gen = 0; this.fh = null; this.size = 0; this.queue = []; this.running = null; this.snapping = null; this.closed = false; }
  _file(n) { return path.join(this.dir, `home.${n}.log`); }
  _logs() { return fs.readdirSync(this.dir).map((f) => +(/^home\.(\d+)\.log$/.exec(f)?.[1] ?? -1)).filter((n) => n >= 0).sort((a, b) => a - b); }

  _load() {
    const snap = path.join(this.dir, 'home.jsonl'); let from = 0;
    if (fs.existsSync(snap)) {
      const lines = fs.readFileSync(snap, 'utf8').split('\n'), head = JSON.parse(lines[0]); if (head.v !== VERSION) throw new Error(`存档版本不认识：${head.v}`);
      from = head.gen; for (let i = 1; i < lines.length; i++) if (lines[i]) { const r = JSON.parse(lines[i]); this.recs.set(r.u, r); }
    }
    for (const n of this._logs()) {
      this.gen = Math.max(this.gen, n); if (n < from) continue;
      const lines = fs.readFileSync(this._file(n), 'utf8').split('\n');
      lines.forEach((l, i) => { if (!l) return; try { for (const r of JSON.parse(l)) if (r.x) this.recs.delete(r.u); else this.recs.set(r.u, r); } catch { console.error(`流水 ${n} 第 ${i + 1} 行没写完整，已跳过`); } });
    }
    this.gen = Math.max(this.gen, from);
  }
  /** 换一份新的流水文件 */
  async _roll() { const n = this.gen + 1, fh = await fsp.open(this._file(n), 'a', 0o600), old = this.fh; this.gen = n; this.fh = fh; this.size = 0; await old?.close(); }

  /** 记下一次操作改动的账号；true 表示已经在磁盘上 */
  commit(recs) { if (this.closed) return Promise.resolve(false); return new Promise((ok) => { this.queue.push({ line: JSON.stringify(recs) + '\n', ok }); this.running ||= this._drain(); }); }
  /** 删掉账号 */
  drop(uids) { for (const u of uids) this.recs.delete(u); return this.commit(uids.map((u) => ({ u, x: 1 }))); }

  async _drain() {
    while (this.queue.length) {
      const batch = this.queue.splice(0, 400), data = batch.map((b) => b.line).join('');
      try { await this.fh.appendFile(data); await this.fh.datasync(); this.size += Buffer.byteLength(data); if (!this.ok) { this.ok = true; console.error('存档恢复正常'); } for (const b of batch) b.ok(true); }
      catch (e) {
        if (this.ok) console.error('存档写不进去', e.message); this.ok = false; for (const b of batch) { b.ok(false); b.ok = () => {}; }   // 告诉玩家没存上，内容留着重试
        this.queue.unshift(...batch); await this.fh.truncate(this.size).catch(() => {}); if (this.closed) break; await new Promise((r) => { this.retry = setTimeout(r, 2000); this.retry.unref?.(); });
      }
      if (this.size > this.big && !this.snapping) { try { await this._roll(); this._snapshot(); } catch (e) { console.error('换流水文件失败', e.message); } }
    }
    this.running = null;
  }

  /** 把内存里的全部账号写成新快照，再删掉用不着的旧流水。分批进行，不耽误对局 */
  _snapshot() {
    const gen = this.gen, to = path.join(this.dir, 'home.jsonl'), tmp = to + '.tmp';
    this.snapping = (async () => {
      const fh = await fsp.open(tmp, 'w', 0o600);
      try {
        await fh.appendFile(JSON.stringify({ v: VERSION, gen }) + '\n'); let part = '', n = 0;
        for (const r of this.recs.values()) { part += JSON.stringify(r) + '\n'; if (++n % 100 === 0) { await fh.appendFile(part); part = ''; await idle(); } } if (part) await fh.appendFile(part); await fh.datasync();
      } finally { await fh.close(); }
      await fsp.rename(tmp, to); for (const n of this._logs()) if (n < gen) await fsp.unlink(this._file(n));
    })().catch((e) => console.error('写快照失败，流水还在，不影响存档', e.message)).finally(() => { this.snapping = null; });
    return this.snapping;
  }
  /** 关服前调用：等排队的写完 */
  async close() { this.closed = true; await this.snapping; await this.running; await this.fh?.close(); this.fh = null; }
}
