// 烘焙角色与武器几何 → assets/char/kids.bin。用法：node js/render/char/bake/build.mjs [--fast]
// 格式：gzip( u32 头长 | JSON 头 | 各块 SoA 数据 )，整数量化 + 差分，浏览器端用 DecompressionStream 解开（见 ../model.js）。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Mesh, bakeAO, stat } from './geo.mjs';
import { buildParts } from './kid.mjs';
import { SKIN_BUILD, SKIN_PARTS } from './hats.mjs';
import { OUTFITS } from './outfits.mjs';
import { pumpkin, robe } from './ghoul.mjs';

const fast = process.argv.includes('--fast'), OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../assets/char/kids.bin');
const chunks = [], add = (name, m) => { chunks.push([name, m]); console.log(name.padEnd(10), stat(m)); };
const ao = (m, occ, o) => bakeAO(m, occ, { rays: fast ? 14 : 56, dist: 0.2, power: 1.15, floor: 0.2, ...o });

const body = [buildParts(true), buildParts(false)], all = (o, skip = []) => Object.keys(o).filter((k) => !skip.includes(k) && k !== 'hairB' && o[k].nv).map((k) => o[k]);
const skins = SKIN_BUILD.map((f) => [0, 1].map((l) => { const P = Object.fromEntries(SKIN_PARTS.map((k) => [k, new Mesh()])); f(P, l === 0); return P; }));
for (const l of [0, 1]) for (const [k, m] of Object.entries(body[l])) { ao(m, [...all(body[l]), ...all(skins[0][l])]); add(`${k}_${l}`, m); }
skins.forEach((s, i) => { for (const l of [0, 1]) for (const [k, m] of Object.entries(s[l])) if (m.nv) { ao(m, [...all(body[l]), ...all(s[l], k === 'hairB' ? ['hair', 'hat'] : [])]); add(`${k}${i}_${l}`, m); } });
for (const [id, [f, drop]] of Object.entries(OUTFITS)) for (const l of [0, 1]) { const m = new Mesh(); f(m, l === 0); ao(m, [...all(body[l], drop), ...all(skins[0][l], drop), m]); add(`${id}_${l}`, m); }
for (const l of [0, 1]) { const a = new Mesh(), b = new Mesh(), rest = all(body[l], ['head', 'coat', 'scarf', 'straps', 'bag']); pumpkin(a, l === 0); robe(b, l === 0); ao(a, [a, b, ...rest]); ao(b, [a, b, ...rest]); add(`pumpkin_${l}`, a); add(`robe_${l}`, b); }
let W = null; try { W = await import('./weapons.mjs'); } catch (e) { if (e.code !== 'ERR_MODULE_NOT_FOUND') throw e; }
if (W) for (const [name, parts] of Object.entries(W.buildWeapons())) for (const [k, m] of Object.entries(parts)) { if (!k.startsWith('glass')) ao(m, [m], { dist: 0.1 }); add(`${name}_${k}`, m); }

const zig = (v) => (v << 1) ^ (v >> 31), bufs = [], head = [];
const push16 = (a, stride) => { const o = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) o[i] = zig((a[i] - (i >= stride ? a[i - stride] : 0)) << 16 >> 16) & 0xffff; const lo = Buffer.alloc(a.length), hi = Buffer.alloc(a.length); for (let c = 0, k = 0; c < stride; c++) for (let i = c; i < a.length; i += stride, k++) { lo[k] = o[i] & 255; hi[k] = o[i] >> 8; } bufs.push(lo, hi); };
const push8 = (a, stride) => { const o = Buffer.alloc(a.length); let k = 0; for (let c = 0; c < stride; c++) for (let i = c; i < a.length; i += stride) o[k++] = (a[i] - (i >= stride ? a[i - stride] : 0)) & 255; bufs.push(o); };
for (const [name, m] of chunks) {
  const n = m.nv, pos = [], oct = [], uv = [], info = [], si = [], sw = [];
  if (n > 65535) throw new Error('顶点过多');
  // 按首次使用顺序重排顶点，利于压缩和缓存
  const order = new Int32Array(n).fill(-1), seq = []; for (const i of m.idx) if (order[i] < 0) { order[i] = seq.length; seq.push(i); }
  for (const i of seq) {
    pos.push(...[0, 1, 2].map((k) => Math.round(m.pos[i * 3 + k] * 12000)));
    let [x, y, z] = [m.nrm[i * 3], m.nrm[i * 3 + 1], m.nrm[i * 3 + 2]]; const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= s; y /= s; z /= s; if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
    oct.push(Math.round(x * 511), Math.round(y * 511)); uv.push(Math.round(m.uv[i * 2] * 1024), Math.round(m.uv[i * 2 + 1] * 1024));
    info.push(m.pal[i], m.mat[i], Math.round(m.ao[i] * 255), m.f[i]);
    const w = m.skin[i], q = w.map((v) => Math.round(v[1] * 255)); q[0] += 255 - q.reduce((a, b) => a + b, 0); for (let k = 0; k < 4; k++) { si.push(w[k] ? w[k][0] : 0); sw.push(q[k] || 0); }
  }
  const idx = m.idx.map((i) => order[i]);
  push16(pos, 3); push16(oct, 2); push16(uv, 2); push8(info, 4); push8(si, 4); push8(sw, 4); push16(idx, 3);
  head.push({ name, nv: seq.length, ni: idx.length });
}
const H = Buffer.from(JSON.stringify(head)), L = Buffer.alloc(4); L.writeUInt32LE(H.length);
const raw = Buffer.concat([L, H, ...bufs]), gz = zlib.gzipSync(raw, { level: 9 });
fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, gz);
console.log(`→ ${OUT} ${(raw.length / 1024) | 0}KB → ${(gz.length / 1024) | 0}KB`);
