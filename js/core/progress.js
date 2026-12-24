// 生涯统计、成就与服装解锁。只统计真人（0 号玩家），数据存在本机浏览器里。
import { ACHIEVEMENTS, ITEMS, EMPTY_LOOK, MOODS, SLOTS } from '../data/outfits.js';

const KEY = 'snowtown.progress.v1';
/** 从对局 stats 直接累加的字段 */
const SUM = ['ko', 'handKo', 'rocketKo', 'heads', 'snow', 'upgrades'];
const ZERO = { played: 0, wins: 0, ffaWins: 0, teamWins: 0, hardWins: 0, nightmareWins: 0, ko: 0, handKo: 0, rocketKo: 0, heads: 0, snow: 0, upgrades: 0, pickups: 0, breaks: 0, best: 0 };

export class Progress {
  constructor(settings) {
    let d = {}; try { d = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { /* 数据损坏时从头开始 */ }
    this.total = { ...ZERO, ...d.total }; this.done = { ...d.done }; this.fresh = new Set(d.fresh || []);
    this.total.hardWins = Math.max(this.total.hardWins, settings?.hardWins || 0);   // 老玩家已有的困难胜场照算
    this.cur = null; this.gained = []; this._acc = 0; this._check();
  }
  save() { try { localStorage.setItem(KEY, JSON.stringify({ total: this.total, done: this.done, fresh: [...this.fresh] })); } catch { /* 无痕模式等情况忽略 */ } }

  /** 开始统计一局；track=false 时（AI 代打）整局不计 */
  begin(match, track = true) { this.cur = track ? { m: match, pickups: 0, breaks: 0 } : null; this.gained = []; this._acc = 0; }
  /** 联机断线重连：接着统计同一局 */
  follow(match) { if (this.cur) this.cur.m = match; else this.begin(match); }
  onEvent(e) { const c = this.cur; if (!c) return; if (e.type === 'pickup' && e.p === 0) c.pickups++; else if (e.type === 'propBreak' && e.by === 0) c.breaks++; }

  /** 当前数值 = 生涯累计 + 正在进行的这一局 */
  value(key) {
    const c = this.cur, t = this.total[key] || 0; if (!c) return t; const s = c.m.players[0].stats;
    if (key === 'best') return Math.max(t, s.best || 0);
    if (key === 'pickups' || key === 'breaks') return t + c[key];
    return SUM.includes(key) ? t + Math.floor(s[key] || 0) : t;
  }
  _check() {
    const out = [];
    for (const a of ACHIEVEMENTS) if (!this.done[a.id] && this.value(a.key) >= a.need) { this.done[a.id] = 1; if (a.item) this.fresh.add(a.item); out.push(a); }
    if (out.length) { this.gained.push(...out); this.save(); }
    return out;
  }
  /** 对局中每帧调用，返回刚达成的成就（多数时候是空数组） */
  tick(dt) { if (!this.cur || (this._acc += dt) < 0.5) return NONE; this._acc = 0; return this._check(); }

  /** 收尾：finished 为打完整局；中途退出只累计已发生的数据，不算场次 */
  end({ finished = false, won = false, mode = 'ffa', difficulty = 'easy' } = {}) {
    if (!this.cur) return NONE;
    const next = {}; for (const k in ZERO) next[k] = this.value(k);
    if (finished) { next.played++; if (won) { next.wins++; if (mode === 'ffa') next.ffaWins++; if (mode === 'team') next.teamWins++; if (difficulty === 'hard') next.hardWins++; if (difficulty === 'nightmare') next.nightmareWins++; } }
    this.total = next; this.cur = null; const out = this._check(); this.save(); return out;
  }

  /** 某件服装是否已解锁 */
  has(itemId) { const a = ACHIEVEMENTS.find((x) => x.item === itemId); return !a || !!this.done[a.id]; }
  /** 界面用：[{...成就, value, done}] */
  list() { return ACHIEVEMENTS.map((a) => ({ ...a, value: Math.min(a.need, this.value(a.key)), done: !!this.done[a.id] })); }
  count() { return { done: ACHIEVEMENTS.filter((a) => this.done[a.id]).length, all: ACHIEVEMENTS.length }; }
  /** 新解锁还没看过的服装（界面显示红点），看过后调用 seen(id) */
  isNew(itemId) { return this.fresh.has(itemId); }
  seen(itemId) { if (this.fresh.delete(itemId)) this.save(); }

  /** 清掉设置里没解锁或不存在的服装，返回可用的 look */
  look(settings) { const o = { ...EMPTY_LOOK, ...settings.look }; for (const s of SLOTS) if (o[s.id] && (!ITEMS.some((i) => i.id === o[s.id] && i.slot === s.id) || !this.has(o[s.id]))) o[s.id] = ''; return o; }
}
const NONE = Object.freeze([]);

/** 给 AI 随机搭一身，让玩家看到能解锁的东西；k 为每个部位穿戴的概率 */
export function randomLook(rnd = Math.random, k = 0.22) {
  const o = { ...EMPTY_LOOK }; for (const s of SLOTS) if (rnd() < k) { const l = ITEMS.filter((i) => i.slot === s.id); o[s.id] = l[Math.floor(rnd() * l.length)].id; }
  if (rnd() < 0.5) o.mood = MOODS[1 + Math.floor(rnd() * (MOODS.length - 1))].id;
  return o;
}
