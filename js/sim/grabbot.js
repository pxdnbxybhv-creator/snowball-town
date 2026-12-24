// 抢礼物的电脑玩家：给每队分工（谁去捡、谁护送、谁拦截），再把分工变成 bots.js 里的目标。走位、瞄准、开火都沿用 bots.js。
// 礼包和扛着它的人对所有玩家都是公开的（小地图和头顶标记），所以这里直接读它们的位置，与真人知道的一样多。
import { GRAB, PLAYER } from '../config.js';

const ROLES = 4;                          // 每队最多派出几个人，剩下的照常攒雪和交战
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

export class Crew {
  constructor(match) { this.m = match; this.at = -9; this.role = match.players.map(() => null); this.ai = match.players.map((p) => p.bot); }   // 开局时记下谁由电脑操作：批量模拟里的“真人替身”也要分工，真正的玩家不分工

  /** 每 0.4 秒重新分工一次；role[玩家] = {type:'fetch'|'cut'|'escort', q} 或 null */
  update(t) {
    if (t < this.at) return; this.at = t + 0.4; const next = this.role.map(() => null);
    for (const team of [0, 1]) this._split(team, next); this.role = next;
  }

  _split(team, next) {
    const m = this.m, free = m.players.filter((p) => this.ai[p.id] && p.alive && p.team === team && p.parcel < 0), jobs = []; let left = ROLES;
    for (const q of m.grab.parcels) {
      const o = q.by >= 0 ? m.players[q.by] : null;
      if (!o) jobs.push([0, 'fetch', q, 1]); else if (o.team !== team) jobs.push([1, 'cut', q, 2]); else jobs.push([2, 'escort', q, o.bot ? 1 : 2]); // 真人扛着时多一个人护送
    }
    jobs.sort((a, b) => a[0] - b[0] || a[2].id - b[2].id);
    for (const [, type, q, n] of jobs) for (let k = 0; k < n && left > 0; k++) {
      let best = null, bs = 1e9;
      for (const p of free) {
        if (type === 'fetch' && q.lock === p.id) continue;           // 刚脱手的人要先走开，让别人去
        const old = this.role[p.id]; let v = dist(p, q) - (old && old.type === type && old.q === q ? 8 : 0); // 尽量不换人
        if (type !== 'fetch') v -= p.tier * 5;                       // 有武器的优先护送和拦截
        if (v < bs) { bs = v; best = p; }
      }
      if (!best) break; next[best.id] = { type, q }; free.splice(free.indexOf(best), 1); left--;
    }
  }
}

/** 按分工给目标打分（由 Brain.think 调用） */
export function grabOffer(b, offer, vis, hp, under) {
  const r = b.ai.crew.role[b.p.id]; if (!r) return; const p = b.p, e = dist(p, r.q), weak = Math.max(0, 55 - hp) * b.per.caution;
  if (r.type === 'fetch') offer('fetch', 94 - e * 0.3 - (vis ? weak * 0.8 : 0) - (under ? 8 : 0), r.q);
  else if (r.type === 'cut') offer('cut', 74 + p.tier * 6 - e * 0.35 - weak * 0.6, r.q);
  else if (e > 7) offer('escort', 64 + p.tier * 4 - e * 0.25 - weak * 0.5, r.q);
}

/** 把目标落到地图上的一个位置（由 Brain.begin 调用） */
export function grabGoal(b, type, q, t) {
  const m = b.m, p = b.p, G = m.grab;
  if (type === 'carry') { const s = G.base(p.team); return { x: s.x, y: G.baseY(p.team), z: s.z, reach: 0.8, until: t + 40 }; }
  if (type === 'fetch') return { x: q.x, y: q.y, z: q.z, id: q.id, reach: 0.35, until: t + 25 };
  const o = m.players[q.by]; if (!o) return null; const s = G.base(o.team), v = PLAYER.speed * GRAB.carry; let x = o.x, z = o.z;
  if (type === 'cut') for (let k = 0; k <= 0.9; k += 0.1) { x = o.x + (s.x - o.x) * k; z = o.z + (s.z - o.z) * k; if (Math.hypot(x - p.x, z - p.z) / PLAYER.speed <= Math.hypot(x - o.x, z - o.z) / v + 0.5) break; } // 赶到对方回家的路上
  else { const l = dist(o, s) || 1, k = Math.min(5, l) / l; x += (s.x - o.x) * k; z += (s.z - o.z) * k; }                                                                       // 走在队友前面几步
  const n = b.nav.nearest(x, m.world.heightAt(x, z), z, 5, m.props); if (n < 0) return { x: o.x, y: o.y, z: o.z, reach: 3, until: t + 1.5 };
  return { x: b.nav.x[n], y: b.nav.y[n], z: b.nav.z[n], reach: type === 'cut' ? 1.5 : 2.5, until: t + 1.6 };
}
