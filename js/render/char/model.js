// 读取 assets/char/kids.bin，解码成 BufferGeometry；按皮肤把公共身体与专属部件合并成一个网格。
import * as THREE from 'three';
import { HEAD } from './rig.js';

const unzig = (v) => (v >>> 1) ^ -(v & 1);

export async function loadModel(url) {
  const r = await fetch(url); if (!r.ok) throw new Error(`角色模型载入失败（${r.status}）`);
  let buf = await r.arrayBuffer(); const h = new Uint8Array(buf, 0, 2);
  if (h[0] === 0x1f && h[1] === 0x8b) buf = await new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const d = new Uint8Array(buf), hl = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(d.subarray(4, 4 + hl))), chunks = {};
  let o = 4 + hl;
  const r16 = (n, stride) => { const out = new Int32Array(n), lo = o, hi = o + n, m = n / stride; o += n * 2; for (let c = 0, k = 0; c < stride; c++) { let p = 0; for (let i = 0; i < m; i++, k++) { p = (p + unzig(d[lo + k] | (d[hi + k] << 8))) << 16 >> 16; out[i * stride + c] = p; } } return out; };
  const r8 = (n, stride) => { const out = new Uint8Array(n), m = n / stride; let k = o; o += n; for (let c = 0; c < stride; c++) { let p = 0; for (let i = 0; i < m; i++, k++) { p = (p + d[k]) & 255; out[i * stride + c] = p; } } return out; };
  for (const { name, nv, ni } of head) {
    const p = r16(nv * 3, 3), oc = r16(nv * 2, 2), uv = r16(nv * 2, 2), info = r8(nv * 4, 4), si = r8(nv * 4, 4), sw = r8(nv * 4, 4), ix = r16(ni, 3);
    const pos = new Float32Array(nv * 3), nrm = new Int16Array(nv * 4), U = new Float32Array(nv * 2), idx = new Uint16Array(ni);
    for (let i = 0; i < nv * 3; i++) pos[i] = p[i] / 12000;
    for (let i = 0; i < nv * 2; i++) U[i] = uv[i] / 1024;
    for (let i = 0; i < nv; i++) { let x = oc[i * 2] / 511, y = oc[i * 2 + 1] / 511; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const a = x; x = (1 - Math.abs(y)) * (x < 0 ? -1 : 1); y = (1 - Math.abs(a)) * (y < 0 ? -1 : 1); } const l = 32767 / Math.hypot(x, y, z); nrm[i * 4] = x * l; nrm[i * 4 + 1] = y * l; nrm[i * 4 + 2] = z * l; }
    for (let i = 0; i < ni; i++) idx[i] = ix[i] & 0xffff;
    chunks[name] = { nv, ni, pos, nrm, uv: U, info, si, sw, idx };
  }
  return chunks;
}

const cat = (T, arrs) => { const o = new T(arrs.reduce((s, a) => s + a.length, 0)); let k = 0; for (const a of arrs) { o.set(a, k); k += a.length; } return o; };
/** 合并若干块为一个几何体 */
export function toGeometry(list, { skin = true, xf = null, info = null } = {}) {
  const g = new THREE.BufferGeometry(), idx = []; let b = 0; for (const c of list) { idx.push(b ? c.idx.map((v) => v + b) : c.idx); b += c.nv; }
  const pos = cat(Float32Array, list.map((c) => c.pos)); if (xf) xf(pos);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(cat(Int16Array, list.map((c) => c.nrm)), 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(cat(Float32Array, list.map((c) => c.uv)), 2));
  const inf = cat(Uint8Array, list.map((c) => c.info)); if (info) info(inf); g.setAttribute('aInfo', new THREE.BufferAttribute(inf, 4));
  if (skin) { g.setAttribute('skinIndex', new THREE.BufferAttribute(cat(Uint8Array, list.map((c) => c.si)), 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(cat(Uint8Array, list.map((c) => c.sw)), 4, true)); }
  g.setIndex(new THREE.BufferAttribute(cat(Uint16Array, idx), 1));
  g.computeBoundingSphere(); return g;
}
/** 只取属于某些骨骼的三角形（KO 雪人用：帽子等刚性部件） */
export function subset(c, keepBone) {
  const idx = []; for (let t = 0; t < c.ni; t += 3) { let ok = true; for (let k = 0; k < 3; k++) if (!keepBone(c.si[c.idx[t + k] * 4], c.info[c.idx[t + k] * 4], c.idx[t + k])) ok = false; if (ok) idx.push(c.idx[t], c.idx[t + 1], c.idx[t + 2]); }
  const map = new Map(), take = []; const out = new Uint16Array(idx.length); idx.forEach((v, i) => { if (!map.has(v)) { map.set(v, take.length); take.push(v); } out[i] = map.get(v); });
  const pick = (a, n) => { const o = new a.constructor(take.length * n); take.forEach((v, i) => { for (let k = 0; k < n; k++) o[i * n + k] = a[v * n + k]; }); return o; };
  return { nv: take.length, ni: out.length, pos: pick(c.pos, 3), nrm: pick(c.nrm, 4), uv: pick(c.uv, 2), info: pick(c.info, 4), si: pick(c.si, 4), sw: pick(c.sw, 4), idx: out };
}
void HEAD;
