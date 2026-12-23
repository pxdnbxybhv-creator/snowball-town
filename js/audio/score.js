// 乐谱与编配。旋律全部是已进入公有领域的传统圣诞曲调，编配为本项目自写。
//   Jingle Bells（J. Pierpont 1857）· Deck the Halls（威尔士民谣）· We Wish You a Merry Christmas（英格兰民谣）
//   Good King Wenceslas（中世纪 Tempus adest floridum）· Joy to the World（L. Mason 1839）
//   Shchedryk / Carol of the Bells（M. Leontovych 1916）
//   O Christmas Tree（德国民谣）· Silent Night（F. X. Gruber 1818）· God Rest Ye Merry, Gentlemen（英格兰民谣）· Auld Lang Syne（苏格兰民谣）
// 记谱：音名:拍数，省略拍数为 1；r 为休止；| 为小节线（tools 检查每小节拍数）。和弦谱同理。

export const TUNES = {
  jingleVerse: { key: 'G', bar: 4, mel: `D4 B4 A4 G4 | D4:3 D4:.5 D4:.5 | D4 B4 A4 G4 | E4:4 | E4 C5 B4 A4 | F#4:4 | D5 D5 C5 A4 | B4:4 |
      D4 B4 A4 G4 | D4:4 | D4 B4 A4 G4 | E4:3 E4 | E4 C5 B4 A4 | D5 D5 D5 D5 | E5 D5 C5 A4 | G4:2 D5:2 |`,
    ch: 'G | G | G | C | C:2 Am:2 | D7 | D7 | G | G | G | G | C | C:2 Am:2 | G:2 D:2 | D7 | G:2 D7:2' },
  jingleChorus: { key: 'G', bar: 4, mel: `B4 B4 B4:2 | B4 B4 B4:2 | B4 D5 G4:1.5 A4:.5 | B4:4 | C5 C5 C5:1.5 C5:.5 | C5 B4 B4 B4:.5 B4:.5 | B4 A4 A4 B4 | A4:2 D5:2 |
      B4 B4 B4:2 | B4 B4 B4:2 | B4 D5 G4:1.5 A4:.5 | B4:4 | C5 C5 C5:1.5 C5:.5 | C5 B4 B4 B4:.5 B4:.5 | D5 D5 C5 A4 | G4:4 |`,
    ch: 'G | G | G | G7 | C | G | A7 | D:2 D7:2 | G | G | G | G7 | C | G | D7 | G' },
  deck: { key: 'F', bar: 4, mel: `C5:1.5 Bb4:.5 A4 G4 | F4 G4 A4 F4 | G4:.5 A4:.5 Bb4:.5 G4:.5 A4:1.5 G4:.5 | F4 E4 F4:2 |
      C5:1.5 Bb4:.5 A4 G4 | F4 G4 A4 F4 | G4:.5 A4:.5 Bb4:.5 G4:.5 A4:1.5 G4:.5 | F4 E4 F4:2 |
      G4:1.5 A4:.5 Bb4 G4 | A4:1.5 Bb4:.5 C5 G4 | A4:.5 B4:.5 C5 D5:.5 E5:.5 F5 | E5 D5 C5:2 |
      C5:1.5 Bb4:.5 A4 G4 | F4 G4 A4 F4 | D5:.5 D5:.5 D5:.5 D5:.5 C5:1.5 Bb4:.5 | A4 G4 F4:2 |`,
    ch: 'F:2 F:1 C7:1 | F:1 C:1 F:2 | C7:2 F:2 | F:1 C7:1 F:2 | F:2 F:1 C7:1 | F:1 C:1 F:2 | C7:2 F:2 | F:1 C7:1 F:2 | C7:4 | F:3 C:1 | F:2 G7:2 | C:1 G7:1 C7:2 | F:2 F:1 C7:1 | F:1 C:1 F:2 | Bb:2 F:2 | F:1 C7:1 F:2' },
  wishVerse: { key: 'G', bar: 3, up: 'D4', mel: `G4 G4:.5 A4:.5 G4:.5 F#4:.5 | E4 E4 E4 | A4 A4:.5 B4:.5 A4:.5 G4:.5 | F#4 D4 D4 | B4 B4:.5 C5:.5 B4:.5 A4:.5 | G4 E4 D4:.5 D4:.5 | E4 A4 F#4 | G4:2 D4 |
      G4 G4:.5 A4:.5 G4:.5 F#4:.5 | E4 E4 E4 | A4 A4:.5 B4:.5 A4:.5 G4:.5 | F#4 D4 D4 | B4 B4:.5 C5:.5 B4:.5 A4:.5 | G4 E4 D4:.5 D4:.5 | E4 A4 F#4 | G4:2 D4 |`,
    ch: 'G | C | A7 | D | B7 | Em | C:1 D7:2 | G | G | C | A7 | D | B7 | Em | C:1 D7:2 | G' },
  wishRefrain: { key: 'G', bar: 3, mel: `G4 G4 G4 | F#4:2 F#4 | G4 F#4 E4 | D4:2 A4 | B4 A4 G4 | D5 D4 D4:.5 D4:.5 | E4 A4 F#4 | G4:2 D4 |
      G4 G4:.5 A4:.5 G4:.5 F#4:.5 | E4 E4 E4 | A4 A4:.5 B4:.5 A4:.5 G4:.5 | F#4 D4 D4 | B4 B4:.5 C5:.5 B4:.5 A4:.5 | G4 E4 D4:.5 D4:.5 | E4 A4 F#4 | G4:3 |`,
    ch: 'G | D | A7 | D | G | G:1 D7:2 | C:1 D7:2 | G | G | C | A7 | D | B7 | Em | C:1 D7:2 | G' },
  wenceslas: { key: 'G', bar: 4, mel: `G4 G4 G4 A4 | G4 G4 D4:2 | E4 D4 E4 F#4 | G4:2 G4:2 | G4 G4 G4 A4 | G4 G4 D4:2 | E4 D4 E4 F#4 | G4:2 G4:2 |
      D5 C5 B4 A4 | B4 A4 G4:2 | E4 D4 E4 F#4 | G4:2 G4:2 | D4 D4 E4 F#4 | G4 G4 A4:2 | D5 C5 B4 A4 | G4:2 C5:2 | G4:4 |`,
    ch: 'G:3 D:1 | G:2 D:2 | C:1 G:1 C:1 D:1 | G | G:3 D:1 | G:2 D:2 | C:1 G:1 C:1 D:1 | G | G:1 D7:1 G:1 D:1 | G:1 D:1 G:2 | C:1 G:1 C:1 D:1 | G | G:2 C:1 D:1 | G:2 D:2 | G:1 D7:1 G:1 D:1 | Em:2 C:2 | G' },
  joy: { key: 'D', bar: 4, mel: `D5:2 C#5:1.5 B4:.5 | A4:3 G4 | F#4:2 E4:2 | D4:3 A4 | B4:3 B4 | C#5:3 C#5 | D5:3 D5 | D5 C#5 B4 A4 | A4:1.5 G4:.5 F#4 D5 | D5 C#5 B4 A4 | A4:1.5 G4:.5 F#4 F#4 |
      F#4 F#4 F#4 F#4:.5 G4:.5 | A4:3 G4:.5 F#4:.5 | E4 E4 E4 E4:.5 F#4:.5 | G4:3 F#4:.5 E4:.5 | D4 D5:2 B4 | A4:1.5 G4:.5 F#4 G4 | F#4:2 E4:2 | D4:4 |`,
    ch: 'D:2 A:1 G:1 | D:3 G:1 | D:2 A7:2 | D | G | A | D | D:1 A:1 G:1 D:1 | D | D:1 A:1 G:1 D:1 | D | D | D | A7 | A7 | D:2 G:2 | D:3 G:1 | D:2 A7:2 | D' },
  tannenbaum: { key: 'F', bar: 3, up: 'r:.5 C4:.5', mel: `F4:.75 F4:.25 F4:1.5 G4:.5 | A4:.75 A4:.25 A4:1.5 A4:.5 | G4:.5 A4:.5 Bb4 E4 | G4 F4 r:.5 C4:.5 | F4:.75 F4:.25 F4:1.5 G4:.5 | A4:.75 A4:.25 A4:1.5 A4:.5 | G4:.5 A4:.5 Bb4 E4 | G4 F4 r:.5 C5:.5 |
      C5:.5 A4:.5 D5:1.5 C5:.5 | C5:.5 Bb4:.5 Bb4:1.5 Bb4:.5 | Bb4:.5 G4:.5 C5:1.5 Bb4:.5 | Bb4:.5 A4:.5 A4 r:.5 C4:.5 | F4:.75 F4:.25 F4:1.5 G4:.5 | A4:.75 A4:.25 A4:1.5 A4:.5 | G4:.5 A4:.5 Bb4 E4 | G4 F4 r |`,
    ch: 'F | F | Gm:2 C7:1 | C7:1 F:2 | F | F | Gm:2 C7:1 | C7:1 F:2 | F:1 D7:2 | Gm | C7 | F | F | F | Gm:2 C7:1 | C7:1 F:2' },
  silent: { key: 'C', bar: 3, mel: `G4:1.5 A4:.5 G4 | E4:3 | G4:1.5 A4:.5 G4 | E4:3 | D5:2 D5 | B4:3 | C5:2 C5 | G4:3 | A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3 | A4:2 A4 | C5:1.5 B4:.5 A4 | G4:1.5 A4:.5 G4 | E4:3 |
      D5:2 D5 | F5:1.5 D5:.5 B4 | C5:3 | E5:3 | C5 G4 E4 | G4:1.5 F4:.5 D4 | C4:3 | C4:3 |`,
    ch: 'C | C | C | C | G7 | G7 | C | C7 | F | F | C | C | F | F | C | C | G7 | G7 | C | Am | C | G7 | C | C' },
  restYe: { key: 'Em', bar: 4, up: 'E4', mel: `E4 B4 B4 A4 | G4 F#4 E4 D4 | E4 F#4 G4 A4 | B4:3 E4 | E4 B4 B4 A4 | G4 F#4 E4 D4 | E4 F#4 G4 A4 | B4:3 B4 | C5 A4 B4 C5 | D5 E5 B4 A4 | G4 E4 F#4 G4 | A4:2 G4 A4 |
      B4:2 C5 B4 | B4 A4 G4 F#4 | E4:2 G4:.5 F#4:.5 E4 | A4:2 G4 A4 | B4 C5 D5 E5 | B4 A4 G4 F#4 | E4:3 E4 |`,
    ch: 'Em | Em:2 C:1 D:1 | C:2 Am:2 | B7 | Em | Em:2 C:1 D:1 | C:2 Am:2 | B7 | Am | G | Em | D | G | B7 | Em | D | G:2 C:2 | B7 | Em' },
  // 《钟声颂歌》Shchedryk（M. Leontovych，1916，公有领域）：四音动机与上行句，和声为自写
  bells: { key: 'Gm', bar: 3, mel: `Bb4 A4:.5 Bb4:.5 G4 | Bb4 A4:.5 Bb4:.5 G4 | Bb4 A4:.5 Bb4:.5 G4 | Bb4 A4:.5 Bb4:.5 G4 | Bb4 A4:.5 Bb4:.5 G4 | Bb4 A4:.5 Bb4:.5 G4 | Bb4 A4:.5 Bb4:.5 G4 | Bb4 A4:.5 Bb4:.5 G4 |
      D5 C5:.5 D5:.5 Bb4 | D5 C5:.5 D5:.5 Bb4 | D5 C5:.5 D5:.5 Bb4 | D5 C5:.5 D5:.5 Bb4 | G5 G5 G5:.5 F5:.5 | Eb5 D5 D5 | C5 C5 D5:.5 C5:.5 | G4 G4 G4 |
      D4:.5 E4:.5 F#4:.5 G4:.5 A4:.5 Bb4:.5 | C5:.5 Bb4:.5 A4 G4 | D4:.5 E4:.5 F#4:.5 G4:.5 A4:.5 Bb4:.5 | C5:.5 D5:.5 C5 A4 | Bb4 A4:.5 Bb4:.5 G4 | Bb4 A4:.5 Bb4:.5 G4 | Bb4 A4:.5 Bb4:.5 G4 | G4:3 |`,
    ch: 'Gm | F | Eb | D7 | Gm | F | Eb | D7 | Gm | F | Eb | D7 | Eb | Gm | Cm | D7 | D7 | Gm | D7 | Gm | Gm | F | Eb:2 D7:1 | Gm' },
  auld: { key: 'F', bar: 4, up: 'C4', mel: `F4:1.5 E4:.5 F4 A4 | G4:1.5 F4:.5 G4 A4 | F4:1.5 F4:.5 A4 C5 | D5:3 D5 | C5:1.5 A4:.5 A4 F4 | G4:1.5 F4:.5 G4 A4 | F4:1.5 D4:.5 D4 C4 | F4:3 D5 |
      C5:1.5 A4:.5 A4 F4 | G4:1.5 F4:.5 G4 D5 | C5:1.5 A4:.5 A4 C5 | D5:3 D5 | C5:1.5 A4:.5 A4 F4 | G4:1.5 F4:.5 G4 A4 | F4:1.5 D4:.5 D4 C4 | F4:4 |`,
    ch: 'F | C7 | F:2 F7:2 | Bb | F | C7 | Bb:2 C7:2 | F | F | C7 | F:2 F7:2 | Bb | F | C7 | Bb:2 C7:2 | F' },
};

const PC = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function note(s) { const m = /^([A-G])([#b]?)(-?\d)$/.exec(s); if (!m) throw new Error('音名 ' + s); return PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + 12 * (+m[3] + 1); }
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11] };
function chordOf(s) { const m = /^([A-G])([#b]?)(m7|maj7|m|7)?$/.exec(s); if (!m) throw new Error('和弦 ' + s); const r = (PC[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? 11 : 0)) % 12, q = QUAL[m[3] || '']; return { r, pcs: q.map((x) => (r + x) % 12), name: s }; }

/** 解析旋律 → [{b, d, m}]；同时返回每小节拍数，供检查 */
export function parse(src, bar) {
  const out = [], bars = []; let b = 0; for (const seg of src.split('|')) { const t = seg.trim(); if (!t) continue; const b0 = b; for (const k of t.split(/\s+/)) { const [n, d] = k.split(':'), len = d ? +d : 1; if (n !== 'r') out.push({ b, d: len, m: note(n) }); b += len; } bars.push(b - b0); }
  return { notes: out, bars, len: b, bar };
}
export function parseChords(src, bar) { const out = [], bars = []; let b = 0; for (const seg of src.split('|')) { const t = seg.trim(); if (!t) continue; const b0 = b; for (const k of t.split(/\s+/)) { const [n, d] = k.split(':'), len = d ? +d : bar; out.push({ b, d: len, c: chordOf(n) }); b += len; } bars.push(b - b0); } return { list: out, bars, len: b }; }

// ---------- 编配积木 ----------
/** 声部连接：在 [lo,hi] 内取离上一个和弦最近的 n 声部排列 */
function voice(c, prev, lo, hi, n = 3) {
  const pcs = c.pcs.length > n ? [c.pcs[0], c.pcs[1], c.pcs[3]] : c.pcs, cand = []; for (let m = lo; m <= hi; m++) if (pcs.includes(m % 12)) cand.push(m);
  let best = null, bs = 1e9; for (let i = 0; i + n <= cand.length; i++) { const v = cand.slice(i, i + n); if (new Set(v.map((x) => x % 12)).size < Math.min(n, pcs.length)) continue; const mid = (lo + hi) / 2; let s = prev ? v.reduce((a, x, j) => a + Math.abs(x - (prev[j] ?? x)), 0) : Math.abs(v[1] - mid) * 2; s += Math.abs(v[1] - mid) * 0.25; if (s < bs) { bs = s; best = v; } }
  return best || cand.slice(0, n);
}
const near = (pc, around) => { let m = around - ((((around - pc) % 12) + 12) % 12); if (around - m > 6) m += 12; return m; };

/** 一段音乐的事件收集器。L：0 常驻层 1 交火层 2 决胜层 */
class Part {
  constructor() { this.ev = []; this.len = 0; }
  n(b, i, m, v, d, l = 0) { this.ev.push({ b, i, m, v, d, l }); }
}
/**
 * 把一首曲调按风格铺开，追加到 P。
 * o: { tune, tr 移调, lead:[{i,oct,v,l}], bass:'two|waltz|drive|soft|none', comp:'off|waltz|arp|eighth|none', pad:[inst,vel], horn:true, perc:'sleigh|march|waltz|none', harm:true }
 */
function lay(P, o) {
  const T = TUNES[o.tune], tr = o.tr || 0, B = T.bar, mel = parse(T.mel, B), ch = parseChords(T.ch, B), at = P.len, len = mel.len, key = o.v ?? 1;
  const cAt = (b) => { let r = ch.list[0]; for (const c of ch.list) if (c.b <= b + 1e-6) r = c; else break; return r; };
  // 旋律（可多件乐器叠奏）与平行和声
  for (const L of o.lead) for (const k of mel.notes) {
    const beat = k.b % B, acc = beat === 0 ? 1 : beat === B / 2 ? 0.94 : k.b % 1 ? 0.82 : 0.88, m = k.m + tr + 12 * (L.oct || 0); P.n(at + k.b, L.i, m, L.v * acc * key, Math.min(k.d * (L.leg ?? 0.92), 4), L.l || 0);
    if (L.harm) { const c = cAt(k.b).c, pcs = c.pcs.map((p) => (p + tr + 120) % 12); let h = m - 3; while (!pcs.includes(((h % 12) + 12) % 12)) h--; if (m - h <= 9) P.n(at + k.b, L.i, h, L.v * acc * key * 0.62, Math.min(k.d * 0.9, 4), L.l || 0); }
  }
  // 低音、和弦、铺底
  let pv = null, sv = null, alt = 0;
  for (let i = 0; i < ch.list.length; i++) {
    const c = ch.list[i], root = (c.c.r + tr + 120) % 12, fifth = (c.c.pcs[2] + tr + 120) % 12, C = { pcs: c.c.pcs.map((p) => (p + tr + 120) % 12) }, nx = ch.list[i + 1], r0 = near(root, 41), f0 = near(fifth, r0 - 3);
    pv = voice(C, pv, 55, 74); sv = voice(C, sv, 53, 72, 3); const b0 = at + c.b;
    if (o.pad) { for (const m of sv) P.n(b0, o.pad[0], m, o.pad[1] * key, c.d * 0.98, o.pad[2] || 0); }
    for (let q = 0; q < c.d; q++) {
      const beat = (c.b + q) % B, b = b0 + q;
      if (o.bass === 'two') { if (beat === 0) P.n(b, 'bass', r0, 0.95 * key, 0.9); else if (beat === 2) P.n(b, 'bass', c.d >= 3 ? f0 : r0, 0.82 * key, 0.9); else if (beat === 3 && nx && nx.c.r !== c.c.r && c.d >= 2) { const t = near((nx.c.r + tr + 120) % 12, 41); P.n(b, 'bass', t > r0 ? t - 2 : t + 2, 0.55 * key, 0.8, 1); } else if (q === 0 && c.d === 1) P.n(b, 'bass', r0, 0.7 * key, 0.8); } else if (o.bass === 'drive') { P.n(b, 'bass', beat % 2 ? near(fifth, r0 + 3) : r0, (beat ? 0.8 : 1) * key, 0.5); P.n(b + 0.5, 'bass', r0, 0.55 * key, 0.4, 1); } else if (o.bass === 'waltz') { if (beat === 0) P.n(b, 'bass', (alt++ & 1) && c.d >= 3 ? f0 : r0, 0.92 * key, 1.6); else if (q === 0) P.n(b, 'bass', r0, 0.6 * key, 0.9); } else if (o.bass === 'soft') { if (q === 0) P.n(b, 'bass', r0, 0.6 * key, c.d); }
      if (o.comp === 'off') { if (beat % 2 === 1) for (const m of pv) P.n(b, 'pizz', m, 0.5 * key, 0.5); P.n(b + 0.5, 'pizz', pv[1 + (q & 1)], 0.24 * key, 0.4, 1); } else if (o.comp === 'waltz') { if (beat > 0) for (const m of pv) P.n(b, 'pizz', m, (beat === 1 ? 0.48 : 0.4) * key, 0.5); } else if (o.comp === 'arp') { const a = [pv[0] - 12, pv[1], pv[2], pv[0] + 12, pv[2], pv[1]]; if (B === 3) { P.n(b, 'harp', a[(beat * 2) % 6], 0.42 * key, 1.6); P.n(b + 0.5, 'harp', a[(beat * 2 + 1) % 6], 0.3 * key, 1.4); } else for (let h = 0; h < 2; h++) P.n(b + h / 2, 'harp', [pv[0] - 12, pv[1], pv[2], pv[1]][(q * 2 + h) % 4], (h ? 0.28 : 0.4) * key, 1.2); } else if (o.comp === 'eighth') { for (let h = 0; h < 2; h++) for (const m of h ? [pv[2]] : [pv[0], pv[1]]) P.n(b + h / 2, 'pizz', m, (beat % 2 === 0 && !h ? 0.52 : 0.34) * key, 0.35); }
      // 决胜层：弦乐十六分/八分顿弓
      if (o.ost) { const st = B === 3 ? 2 : 2, pt = [sv[0], sv[1], sv[2], sv[1]]; for (let h = 0; h < st; h++) P.n(b + h / st, 'strings', pt[(q * st + h) % 4] + 0, (h ? 0.3 : 0.46) * key, 0.3, o.ost); }
    }
    // 圆号长音：取和弦三音/七音，级进连接
    if (o.horn && (c.d >= 2 || c.b % B === 0)) { const g = (c.c.pcs[3] ?? c.c.pcs[1]) + tr; P.n(b0, 'horn', near((g + 120) % 12, 60), o.horn * key, c.d * 0.95, o.hornL ?? 1); }
  }
  // 打击
  const pc = o.perc || 'none', bars = len / B;
  for (let r = 0; r < bars; r++) {
    const b = at + r * B, last = r % 8 === 7;
    if (pc === 'sleigh' || pc === 'march') {
      for (let q = 0; q < B; q++) { P.n(b + q, 'jingle', q & 1, (q % 2 ? 0.52 : 0.66) * key, 0, 0); P.n(b + q + 0.5, 'jingle', 2 + (q & 1), 0.3 * key, 0, 0); }
      P.n(b, 'kick', 0, 0.6 * key, 0, 1); P.n(b + 2, 'kick', 0, 0.5 * key, 0, 1); P.n(b + 1, 'snare', 0, 0.42 * key, 0, 1); P.n(b + 3, 'snare', 1, 0.46 * key, 0, 1); for (const h of [0.5, 1.5, 2.5, 3.5]) P.n(b + h, 'brush', 0, 0.3 * key, 0, 1);
      if (pc === 'sleigh') { P.n(b, 'blockH', 0, 0.36 * key, 0, 1); P.n(b + 0.5, 'blockL', 0, 0.26 * key, 0, 1); P.n(b + 1, 'blockL', 0, 0.32 * key, 0, 1); P.n(b + 2, 'blockH', 0, 0.36 * key, 0, 1); P.n(b + 2.5, 'blockL', 0, 0.26 * key, 0, 1); P.n(b + 3, 'blockL', 0, 0.32 * key, 0, 1); }
      for (let h = 0; h < B; h++) { P.n(b + h, 'tamb', 0, 0.3 * key, 0, 2); P.n(b + h + 0.5, 'tamb', 1, 0.22 * key, 0, 2); }
      if (last) { for (let h = 0; h < 4; h++) P.n(b + 3 + h / 4, 'snare', h % 3, (0.24 + 0.09 * h) * key, 0, 1); }
    } else if (pc === 'waltz') { P.n(b, 'jingle', 0, 0.6 * key, 0); P.n(b + 1, 'jingle', 1, 0.4 * key, 0); P.n(b + 2, 'jingle', 2, 0.44 * key, 0); P.n(b, 'kick', 0, 0.55 * key, 0, 1); P.n(b + 1, 'brush', 0, 0.42 * key, 0, 1); P.n(b + 2, 'brush', 1, 0.42 * key, 0, 1); P.n(b + 2.5, 'brush', 2, 0.24 * key, 0, 1); for (let h = 0; h < 3; h++) { P.n(b + h, 'tamb', 0, 0.3 * key, 0, 2); P.n(b + h + 0.5, 'tamb', 1, 0.2 * key, 0, 2); } if (last) for (let h = 0; h < 4; h++) P.n(b + 2 + h / 4, 'snare', h % 3, (0.2 + 0.08 * h) * key, 0, 1); }
    if (o.timp) { const c = cAt(r * B).c, m = near((c.r + tr + 120) % 12, 43); P.n(b, 'timp', m, 0.62 * key, 1, 2); if (B === 4) { P.n(b + 2, 'timp', near((c.pcs[2] + tr + 120) % 12, m - 2), 0.42 * key, 1, 2); if (last) for (let h = 0; h < 4; h++) P.n(b + 3 + h / 4, 'timp', m, (0.26 + 0.08 * h) * key, 0.3, 2); } }
  }
  P.len = at + len; return P;
}
/** 小节引子：属音踏板 + 雪橇铃 */
function vamp(P, { chords, bar, bars, tr = 0, up, upInst = 'glock', bass = true, comp = 'pizz' }) {
  let pv = null; const cs = chords.split(' ').map(chordOf); for (let r = 0; r < bars; r++) { const c = cs[r % cs.length], C = { pcs: c.pcs.map((p) => (p + tr + 120) % 12) }, b = P.len + r * bar; pv = voice(C, pv, 55, 74); if (bass) P.n(b, 'bass', near(C.pcs[0], 41), 0.85, 1);
    for (let q = 0; q < bar; q++) { if (comp && (bar === 3 ? q > 0 : q % 2)) for (const m of pv) P.n(b + q, comp, m, 0.4, 0.5); P.n(b + q, 'jingle', q & 3, q ? 0.42 : 0.6, 0); P.n(b + q + 0.5, 'jingle', (q + 1) & 3, 0.24, 0); } }
  P.len += bars * bar; if (up) { const u = parse(up, bar); for (const k of u.notes) P.n(P.len - u.len + k.b, upInst, k.m + tr + 12, 0.6, k.d * 0.9); }
  return P;
}
const add = (P, b, i, m, v, d, l = 0) => P.n(b, i, m, v, d, l);

// ---------- 曲目 ----------
/** 每首：bpm、段落构建；构建结果按拍排序并缓存 */
const SONGS = {
  jingle: { bpm: 184, make(P) {
    vamp(P, { chords: 'G D7', bar: 4, bars: 4 });
    lay(P, { tune: 'jingleVerse', lead: [{ i: 'clar', v: 0.62 }, { i: 'pizz', oct: 1, v: 0.34, l: 1 }], bass: 'two', comp: 'off', perc: 'sleigh', horn: 0.26, timp: 1 });
    lay(P, { tune: 'jingleChorus', lead: [{ i: 'glock', oct: 1, v: 0.6 }, { i: 'clar', v: 0.5, harm: true }, { i: 'horn', v: 0.34, l: 2 }], bass: 'two', comp: 'off', pad: ['strings', 0.2, 1], perc: 'sleigh', horn: 0.3, timp: 1, ost: 2 });
    lay(P, { tune: 'jingleChorus', tr: 0, lead: [{ i: 'box', oct: 1, v: 0.62 }, { i: 'pizz', v: 0.5 }, { i: 'horn', v: 0.36, l: 1, harm: true }], bass: 'two', comp: 'off', pad: ['strings', 0.24, 1], perc: 'sleigh', timp: 1, ost: 2 });
  } },
  deck: { bpm: 168, make(P) {
    vamp(P, { chords: 'F C7', bar: 4, bars: 2 });
    lay(P, { tune: 'deck', lead: [{ i: 'pizz', v: 0.62 }, { i: 'box', oct: 1, v: 0.5 }], bass: 'two', comp: 'off', perc: 'march', horn: 0.28, timp: 1 });
    lay(P, { tune: 'deck', lead: [{ i: 'horn', v: 0.52, harm: true }, { i: 'glock', oct: 1, v: 0.42 }], bass: 'two', comp: 'eighth', pad: ['strings', 0.22, 1], perc: 'march', timp: 1, ost: 2 });
    lay(P, { tune: 'deck', tr: 2, lead: [{ i: 'glock', oct: 1, v: 0.55 }, { i: 'clar', v: 0.5, harm: true }, { i: 'horn', v: 0.34, l: 1 }], bass: 'two', comp: 'eighth', pad: ['strings', 0.24, 1], perc: 'march', timp: 1, ost: 2 });
  } },
  wish: { bpm: 186, make(P) {
    vamp(P, { chords: 'G D7', bar: 3, bars: 4, up: 'D4' });
    lay(P, { tune: 'wishVerse', lead: [{ i: 'clar', v: 0.6 }, { i: 'box', oct: 1, v: 0.4 }], bass: 'waltz', comp: 'waltz', perc: 'waltz', horn: 0.26, timp: 1 });
    lay(P, { tune: 'wishRefrain', lead: [{ i: 'horn', v: 0.48 }, { i: 'pizz', oct: 1, v: 0.44 }], bass: 'waltz', comp: 'waltz', pad: ['strings', 0.22, 1], perc: 'waltz', timp: 1, ost: 2 });
    P.n(P.len - 1, 'glock', 74, 0.55, 0.9);
    lay(P, { tune: 'wishVerse', lead: [{ i: 'glock', oct: 1, v: 0.58 }, { i: 'clar', v: 0.5, harm: true }, { i: 'horn', v: 0.34, l: 1 }], bass: 'waltz', comp: 'waltz', pad: ['strings', 0.24, 1], perc: 'waltz', timp: 1, ost: 2 });
    lay(P, { tune: 'wishRefrain', lead: [{ i: 'clar', v: 0.55, harm: true }, { i: 'glock', oct: 1, v: 0.42 }], bass: 'waltz', comp: 'waltz', pad: ['strings', 0.24, 1], perc: 'waltz', timp: 1, ost: 2 });
  } },
  king: { bpm: 176, make(P) {
    vamp(P, { chords: 'G D7', bar: 4, bars: 2 });
    lay(P, { tune: 'wenceslas', lead: [{ i: 'horn', v: 0.52 }, { i: 'pizz', oct: 1, v: 0.4 }], bass: 'two', comp: 'off', perc: 'march', timp: 1 });
    lay(P, { tune: 'wenceslas', lead: [{ i: 'box', oct: 1, v: 0.55 }, { i: 'clar', v: 0.5, harm: true }], bass: 'two', comp: 'eighth', pad: ['strings', 0.22, 1], perc: 'march', horn: 0.26, timp: 1, ost: 2 });
    lay(P, { tune: 'wenceslas', tr: 3, lead: [{ i: 'glock', oct: 1, v: 0.52 }, { i: 'horn', v: 0.46, harm: true }], bass: 'two', comp: 'eighth', pad: ['strings', 0.24, 1], perc: 'march', timp: 1, ost: 2 });
  } },
  joy: { bpm: 172, make(P) {
    vamp(P, { chords: 'D A7', bar: 4, bars: 2 });
    lay(P, { tune: 'joy', lead: [{ i: 'glock', oct: 1, v: 0.5 }, { i: 'clar', v: 0.56 }], bass: 'two', comp: 'off', perc: 'sleigh', horn: 0.28, timp: 1 });
    lay(P, { tune: 'joy', tr: 2, lead: [{ i: 'horn', v: 0.5, harm: true }, { i: 'box', oct: 1, v: 0.52 }], bass: 'two', comp: 'eighth', pad: ['strings', 0.24, 1], perc: 'march', timp: 1, ost: 2 });
  } },
  rest: { bpm: 200, make(P) {
    for (let r = 0; r < 4; r++) { const b = P.len + r * 4; for (let q = 0; q < 8; q++) { P.n(b + q / 2, 'strings', [52, 59, 55, 59][q % 4], q % 4 ? 0.34 : 0.5, 0.3); P.n(b + q / 2, 'jingle', q & 3, q % 2 ? 0.3 : 0.5, 0); } P.n(b, 'timp', 40, 0.6, 1); P.n(b + 2, 'timp', 40, 0.4, 1); P.n(b + 3.5, 'timp', 47, 0.35, 0.5); } P.len += 16; P.n(P.len - 1, 'clar', 64, 0.55, 0.9); P.n(P.len - 1.3, 'roll', 0, 0.3, 0);
    lay(P, { tune: 'restYe', lead: [{ i: 'clar', v: 0.6 }, { i: 'pizz', v: 0.5 }, { i: 'horn', oct: -1, v: 0.34, l: 1 }], bass: 'drive', comp: 'eighth', perc: 'march', timp: 1, ost: 0 });
    lay(P, { tune: 'restYe', lead: [{ i: 'horn', v: 0.5, harm: true }, { i: 'glock', oct: 1, v: 0.44 }], bass: 'drive', comp: 'eighth', pad: ['strings', 0.24], perc: 'march', timp: 1, ost: 1 });
  } },
  // 圣诞特供：小调华尔兹，八音盒起头，交火时加入圆号与弦乐；最后一战提速、弦乐顿弓常驻
  bells: { bpm: 174, make(P) {
    vamp(P, { chords: 'Gm F Eb D7', bar: 3, bars: 4 });
    lay(P, { tune: 'bells', lead: [{ i: 'box', oct: 1, v: 0.6 }, { i: 'pizz', v: 0.34, l: 1 }], bass: 'waltz', comp: 'waltz', perc: 'waltz', horn: 0.22, timp: 1 });
    lay(P, { tune: 'bells', lead: [{ i: 'clar', v: 0.58 }, { i: 'glock', oct: 1, v: 0.36 }], bass: 'waltz', comp: 'waltz', pad: ['choir', 0.2], perc: 'waltz', horn: 0.28, timp: 1, ost: 2 });
    lay(P, { tune: 'bells', tr: 2, lead: [{ i: 'pizz', oct: 1, v: 0.6 }, { i: 'horn', v: 0.36, l: 1, harm: true }, { i: 'box', oct: 1, v: 0.42 }], bass: 'waltz', comp: 'waltz', pad: ['strings', 0.22, 1], perc: 'waltz', timp: 1, ost: 2 });
  } },
  bellsFast: { bpm: 226, make(P) {
    lay(P, { tune: 'bells', lead: [{ i: 'horn', v: 0.5, harm: true }, { i: 'glock', oct: 1, v: 0.5 }], bass: 'waltz', comp: 'waltz', pad: ['choir', 0.26], perc: 'waltz', timp: 1, ost: 0 });
    lay(P, { tune: 'bells', tr: 1, lead: [{ i: 'clar', v: 0.56, harm: true }, { i: 'glock', oct: 1, v: 0.5 }, { i: 'horn', v: 0.4 }], bass: 'waltz', comp: 'waltz', pad: ['strings', 0.28], perc: 'waltz', timp: 1, ost: 1 });
  } },
  menu: { bpm: 84, make(P) {
    P.n(0, 'box', 84, 0.3, 2); P.n(1, 'box', 79, 0.26, 2); P.n(2, 'box', 76, 0.24, 2); P.n(0, 'bass', 48, 0.4, 3); P.len = 3;
    lay(P, { tune: 'silent', lead: [{ i: 'box', oct: 1, v: 0.56 }], bass: 'soft', comp: 'arp' });
    lay(P, { tune: 'silent', lead: [{ i: 'box', oct: 1, v: 0.5 }, { i: 'strings', v: 0.26, leg: 1 }], bass: 'soft', comp: 'arp', pad: ['choir', 0.2] });
    P.n(P.len, 'bass', 41, 0.4, 3); for (const [q, m] of [[0, 72], [0.5, 77], [1, 81], [1.5, 84]]) P.n(P.len + q, 'harp', m, 0.34, 2); P.n(P.len + 2.5, 'box', 72, 0.45, 0.5); P.len += 3;
    lay(P, { tune: 'tannenbaum', lead: [{ i: 'box', oct: 1, v: 0.56 }], bass: 'soft', comp: 'arp', pad: ['strings', 0.16] });
    P.n(P.len - 0.5, 'box', 72, 0.45, 0.5);
    lay(P, { tune: 'tannenbaum', lead: [{ i: 'clar', v: 0.36, leg: 1 }, { i: 'box', oct: 1, v: 0.42 }], bass: 'soft', comp: 'arp', pad: ['choir', 0.18] });
    P.n(P.len, 'tri', 0, 0.12, 0); P.n(P.len, 'bass', 43, 0.35, 3); for (const [q, m] of [[0, 67], [0.5, 71], [1, 74], [1.5, 77], [2, 79]]) P.n(P.len + q, 'harp', m, 0.28, 1.5); P.len += 3;
  } },
  win: { bpm: 176, make(P) {
    P.n(0, 'timp', 38, 0.6, 1); P.n(0, 'crash', 0, 0.35, 0);
    lay(P, { tune: 'joy', lead: [{ i: 'horn', v: 0.56, harm: true }, { i: 'glock', oct: 1, v: 0.46 }, { i: 'strings', v: 0.34 }], bass: 'two', comp: 'off', pad: ['choir', 0.2], perc: 'sleigh', timp: 1 });
    vamp(P, { chords: 'G D7', bar: 3, bars: 2, up: 'D4', upInst: 'box' });
    lay(P, { tune: 'wishVerse', lead: [{ i: 'box', oct: 1, v: 0.55 }, { i: 'clar', v: 0.46, harm: true }], bass: 'waltz', comp: 'waltz', perc: 'waltz' });
    lay(P, { tune: 'wishRefrain', lead: [{ i: 'clar', v: 0.5 }, { i: 'pizz', oct: 1, v: 0.44 }], bass: 'waltz', comp: 'waltz', pad: ['strings', 0.18], perc: 'waltz' });
    vamp(P, { chords: 'D A7', bar: 4, bars: 2 });
  } },
  lose: { bpm: 88, make(P) {
    for (const [q, m] of [[0, 65], [0.5, 69], [1, 72], [1.5, 77], [2, 72]]) P.n(q, 'harp', m, 0.34, 1.8); P.n(0, 'bass', 41, 0.4, 3); P.n(3, 'box', 72, 0.42, 0.9); P.len = 4;
    lay(P, { tune: 'auld', lead: [{ i: 'box', oct: 1, v: 0.54 }], bass: 'soft', comp: 'arp', pad: ['strings', 0.16] });
    P.n(P.len - 1, 'clar', 60, 0.34, 0.9);
    lay(P, { tune: 'auld', lead: [{ i: 'clar', v: 0.38, leg: 1 }, { i: 'box', oct: 1, v: 0.4 }], bass: 'soft', comp: 'arp', pad: ['choir', 0.2] });
  } },
};
const cache = new Map();
export function song(name) {
  let s = cache.get(name); if (s) return s; const P = new Part(); SONGS[name].make(P); P.ev.sort((a, b) => a.b - b.b); s = { name, bpm: SONGS[name].bpm, ev: P.ev, len: P.len }; cache.set(name, s); return s;
}
export const LISTS = { menu: ['menu'], match: ['jingle', 'deck', 'wish', 'king', 'joy'], overtime: ['rest'], xmas: ['bells'], laststand: ['bellsFast'], win: ['win'], lose: ['lose'] };
/** 乐器音量、声像、混响送量 */
export const MIX = {
  box: [0.62, 0.16, 0.36], glock: [0.38, 0.32, 0.32], pizz: [0.54, -0.36, 0.22], harp: [0.5, -0.42, 0.32], bass: [0.68, 0, 0.06], strings: [0.38, -0.22, 0.44], choir: [0.42, 0.18, 0.55], horn: [0.44, 0.42, 0.42], clar: [0.33, -0.2, 0.28], timp: [0.58, 0.14, 0.3],
  jingle: [0.3, 0.5, 0.18], shake: [0.32, 0.4, 0.2], snare: [0.32, -0.1, 0.18], brush: [0.27, -0.3, 0.12], roll: [0.34, 0, 0.2], kick: [0.5, 0, 0.05], tamb: [0.24, -0.55, 0.16], blockH: [0.22, 0.6, 0.24], blockL: [0.22, 0.48, 0.24], tri: [0.26, 0.4, 0.4], crash: [0.34, 0.12, 0.3], swell: [0.3, 0, 0.3],
};
export const PERCS = new Set(['jingle', 'shake', 'snare', 'brush', 'roll', 'kick', 'tamb', 'blockH', 'blockL', 'tri', 'crash', 'swell']);
