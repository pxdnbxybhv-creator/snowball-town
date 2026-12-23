// 可平铺噪声贴图：R 低频 fbm、G 中频 fbm、B/A 两路细颗粒。天空、雪面、积雪边缘共用
import * as THREE from 'three';
import { mulberry } from '../core/util.js';

export function makeNoise(N = 256, seed = 7) {
  const out = new Uint8Array(N * N * 4), rnd = mulberry(seed);
  const layer = (base, oct, gain) => {
    const acc = new Float32Array(N * N); let amp = 1;
    for (let o = 0, P = base; o < oct; o++, P *= 2) {
      const lat = new Float32Array(P * P); for (let i = 0; i < lat.length; i++) lat[i] = rnd();
      const s = P / N;
      for (let y = 0; y < N; y++) {
        const v = y * s, y0 = Math.floor(v), fy = v - y0, wy = fy * fy * fy * (fy * (fy * 6 - 15) + 10), a = (y0 % P) * P, b = ((y0 + 1) % P) * P;
        for (let x = 0; x < N; x++) {
          const u = x * s, x0 = Math.floor(u), fx = u - x0, wx = fx * fx * fx * (fx * (fx * 6 - 15) + 10), x1 = (x0 + 1) % P;
          const p = lat[a + x0] + (lat[a + x1] - lat[a + x0]) * wx, q = lat[b + x0] + (lat[b + x1] - lat[b + x0]) * wx;
          acc[y * N + x] += (p + (q - p) * wy) * amp;
        }
      }
      amp *= gain;
    }
    let lo = 1e9, hi = -1e9; for (const v of acc) { if (v < lo) lo = v; if (v > hi) hi = v; }
    for (let i = 0; i < acc.length; i++) acc[i] = (acc[i] - lo) / (hi - lo); return acc;
  };
  const L = [layer(4, 5, 0.5), layer(8, 5, 0.6), layer(16, 4, 0.7), layer(16, 4, 0.7)];
  for (let i = 0; i < N * N; i++) for (let c = 0; c < 4; c++) out[i * 4 + c] = Math.round(L[c][i] * 255);
  const t = new THREE.DataTexture(out, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  /** CPU 采样（R/G 通道），坐标单位为整张贴图 */
  t.userData.at = (u, v, c = 0) => {
    u = (u - Math.floor(u)) * N; v = (v - Math.floor(v)) * N; const x = Math.floor(u), y = Math.floor(v), fx = u - x, fy = v - y, x1 = (x + 1) % N, y1 = (y + 1) % N, A = L[c];
    const p = A[y * N + x] * (1 - fx) + A[y * N + x1] * fx, q = A[y1 * N + x] * (1 - fx) + A[y1 * N + x1] * fx; return p + (q - p) * fy;
  };
  return t;
}
