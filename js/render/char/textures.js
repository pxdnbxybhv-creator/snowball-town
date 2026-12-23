// 程序化细节贴图：8 层织物/毛绒/雪等细节（法线 xy + 凹陷 + 附加遮罩），以及表情与徽章图集。加载时生成一次，全部角色共享。
import * as THREE from 'three';
import { mulberry, clamp, smooth } from '../../core/util.js';

export const LAYER = { SOFT: 0, PUFFER: 1, KNIT: 2, FUR: 3, WEAVE: 4, HAIR: 5, WOOD: 6, SNOW: 7 };
const N = 256;

/** 周期值噪声 */
function pnoise(R, px, py = px) {
  const g = Float32Array.from({ length: px * py }, () => R() * 2 - 1);
  return (u, v) => { const x = u * px, y = v * py, i = Math.floor(x), j = Math.floor(y); let a = x - i, b = y - j; a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b); const m = (n, p) => ((n % p) + p) % p, G = (i, j) => g[m(j, py) * px + m(i, px)]; return (G(i, j) * (1 - a) + G(i + 1, j) * a) * (1 - b) + (G(i, j + 1) * (1 - a) + G(i + 1, j + 1) * a) * b; };
}

function heights() {
  const R = mulberry(11), out = [], mask = [];
  const mk = (f, m) => { const h = new Float32Array(N * N), k = new Float32Array(N * N); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { h[y * N + x] = f(x / N, y / N); k[y * N + x] = m ? m(x / N, y / N) : 0; } out.push(h); mask.push(k); };
  const n4 = pnoise(R, 4), n9 = pnoise(R, 9), n20 = pnoise(R, 20), n48 = pnoise(R, 48), n96 = pnoise(R, 96);
  // 0 柔和杂点（毛毡、皮肤、涂装）
  mk((u, v) => n20(u, v) * 0.2 + n48(u, v) * 0.3 + n96(u, v) * 0.35);
  // 1 绗缝：v 方向一格一块，靠近缝线的褶皱与针脚
  const pk = pnoise(R, 16, 2), pk2 = pnoise(R, 31, 2), pk3 = pnoise(R, 7, 3);
  mk((u, v) => { const d = Math.min(v, 1 - v), e = Math.exp(-d / 0.13); return (pk(u + pk3(u, v) * 0.03, v < 0.5 ? 0.1 : 0.6) * 1.5 + pk2(u, v < 0.5 ? 0.2 : 0.7) * 0.7) * e + pk3(u, v) * 0.5 * (1 - e) - Math.exp(-((d / 0.018) ** 2)) * (0.6 + 0.4 * Math.cos(u * Math.PI * 2 * 22)); });
  // 2 平针毛线：8×10 针的 V 字
  mk((u, v) => { const cx = u * 8, cy = v * 10; let h = 0; const i = Math.floor(cx), fx = cx - i - 0.5; for (let j = -1; j <= 1; j++) { const y = cy - Math.floor(cy) - 0.5 + j; for (const s of [-1, 1]) { const px = fx - s * 0.23, py = y + Math.abs(fx) * 0.9 - 0.2, a = 0.5 * s, qx = px * Math.cos(a) + py * Math.sin(a) * 0.35, d = (qx / 0.27) ** 2 + (py / 0.62) ** 2; if (d < 1) h = Math.max(h, Math.sqrt(1 - d) * (0.9 + 0.1 * Math.cos((qx * 3 + py * 5) * 6))); } } return h * 2.2 + n96(u, v) * 0.12; });
  // 3 毛绒：随机短毛
  { const h = new Float32Array(N * N); for (let s = 0; s < 5200; s++) { let x = R() * N, y = R() * N, a = Math.PI / 2 + (R() - 0.5) * 2.2; const l = 9 + R() * 16, c = (R() - 0.5) * 0.12, z = 0.35 + 0.65 * R(); for (let i = 0; i < l; i++) { const k = (((y | 0) + N) % N) * N + (((x | 0) + N) % N), v = z * Math.sin(Math.PI * (i / l)); if (h[k] < v) h[k] = v; const k2 = k % N === N - 1 ? k - N + 1 : k + 1; if (h[k2] < v * 0.75) h[k2] = v * 0.75; x += Math.cos(a); y += Math.sin(a); a += c; } } mk((u, v) => h[(v * N | 0) * N + (u * N | 0)] * 2.1 + n9(u, v) * 0.7); }
  // 4 帆布斜纹
  mk((u, v) => { const a = Math.sin((u * 40 + v * 40) * Math.PI * 2) * 0.35 + Math.sin(u * 80 * Math.PI * 2) * 0.12; return a + n9(u, v) * 0.35 + n48(u, v) * 0.3; });
  // 5 发丝
  const s1 = pnoise(R, 40, 3), s2 = pnoise(R, 90, 4), s3 = pnoise(R, 12, 2), sw = pnoise(R, 3, 3);
  mk((u, v) => { const x = u + sw(u, v) * 0.035; return s3(x, v) * 1.5 + s1(x, v) * 0.9 + s2(x, v) * 0.45; });
  // 6 木纹
  const w1 = pnoise(R, 3, 2), w2 = pnoise(R, 60, 3);
  mk((u, v) => { const r = (u + w1(u, v) * 0.09) * 9; return Math.pow(Math.abs(Math.sin(r * Math.PI)), 0.6) * 0.9 + w2(u, v) * 0.4; });
  // 7 雪：柔软团块，alpha 为冰晶
  const sp = Float32Array.from({ length: N * N }, () => (R() > 0.985 ? R() : 0));
  mk((u, v) => n9(u, v) * 0.8 + n20(u, v) * 0.5 + n48(u, v) * 0.35, (u, v) => sp[(v * N | 0) * N + (u * N | 0)]);
  return { out, mask };
}

export function detailTexture() {
  const { out, mask } = heights(), data = new Uint8Array(N * N * 4 * out.length);
  out.forEach((h, l) => {
    let lo = 1e9, hi = -1e9; for (const v of h) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const k = 1.5; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const at = (i, j) => h[((j + N) % N) * N + ((i + N) % N)], dx = (at(x + 1, y) - at(x - 1, y)) * k, dy = (at(x, y + 1) - at(x, y - 1)) * k, s = 1 / Math.sqrt(dx * dx + dy * dy + 1), o = (l * N * N + y * N + x) * 4;
      data[o] = (-dx * s * 0.5 + 0.5) * 255; data[o + 1] = (-dy * s * 0.5 + 0.5) * 255; data[o + 2] = ((at(x, y) - lo) / (hi - lo)) * 255; data[o + 3] = mask[l][y * N + x] * 255;
    }
  });
  const t = new THREE.DataArrayTexture(data, N, N, out.length);
  t.format = THREE.RGBAFormat; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// ---------- 图集：8×4 格，每格 128px ----------
// 第 0 行：眼睛；第 1 行：嘴；第 2 行：背包徽章；第 3 行：0 提花，1 星星眼，2 吐舌嘴，3 歪嘴笑，4–5 毛衣图案（编号 ≥8 的眼睛和嘴取第 3 行）
export const EYE = { open: 0, half: 1, closed: 2, happy: 3, hurt: 4, sad: 5, wide: 6, focus: 7, star: 9 };
export const MOUTH = { smile: 0, grin: 1, effort: 2, oh: 3, sad: 4, wavy: 5, flat: 6, laugh: 7, tongue: 10, smirk: 11 };
const C = 128;

export function faceAtlas(size = 1) {
  const cv = document.createElement('canvas'); cv.width = 8 * C * size; cv.height = 4 * C * size;
  const g = /** @type {CanvasRenderingContext2D} */ (cv.getContext('2d')); g.scale(size, size); g.lineCap = g.lineJoin = 'round';
  const cell = (i, j, f) => { g.save(); g.beginPath(); g.rect(i * C, j * C, C, C); g.clip(); g.translate(i * C + C / 2, j * C + C / 2); f(); g.restore(); };
  const INK = '#2a1712', ell = (x, y, a, b, c, r = 0) => { g.fillStyle = c; g.beginPath(); g.ellipse(x, y, a, b, r, 0, 7); g.fill(); }, line = (w, c, f) => { g.lineWidth = w; g.strokeStyle = c; g.beginPath(); f(); g.stroke(); };
  // 右眼为准（+x 为外侧），左眼由着色器镜像；高光由着色器另加
  const ball = (h, dy = 0) => { const gr = g.createRadialGradient(0, dy + h * 0.45, 2, 0, dy, h * 1.05); gr.addColorStop(0, '#7a4a30'); gr.addColorStop(0.45, '#3d2118'); gr.addColorStop(1, '#170c0b'); g.fillStyle = gr; g.beginPath(); g.ellipse(0, dy, 37, h, 0, 0, 7); g.fill(); };
  const lash = (y) => line(7, INK, () => { g.moveTo(26, y - 26); g.quadraticCurveTo(40, y - 32, 46, y - 42); });
  cell(0, 0, () => { ball(52, 2); lash(-4); });
  cell(1, 0, () => { g.save(); g.beginPath(); g.rect(-60, -8, 120, 80); g.clip(); ball(50, 4); g.restore(); line(9, INK, () => { g.moveTo(-40, -4); g.quadraticCurveTo(0, -18, 42, -6); }); });
  cell(2, 0, () => { line(10, INK, () => { g.moveTo(-38, 6); g.quadraticCurveTo(0, 28, 40, 4); }); line(7, INK, () => { g.moveTo(34, 10); g.lineTo(48, 18); }); });
  cell(3, 0, () => line(11, INK, () => { g.moveTo(-38, 20); g.quadraticCurveTo(0, -36, 40, 20); }));
  cell(4, 0, () => line(11, INK, () => { g.moveTo(36, -30); g.lineTo(-26, 0); g.lineTo(36, 30); }));
  cell(5, 0, () => { g.save(); g.beginPath(); g.moveTo(-60, -34); g.lineTo(60, 0); g.lineTo(60, 64); g.lineTo(-60, 64); g.fill(); g.clip(); g.clearRect(-64, -64, 128, 128); ball(46, 10); g.restore(); line(9, INK, () => { g.moveTo(-36, -26); g.quadraticCurveTo(6, -24, 44, 0); }); });
  cell(6, 0, () => { ell(0, 0, 45, 58, '#fff'); g.save(); g.scale(0.82, 0.82); ball(48, 0); g.restore(); lash(-10); });
  cell(7, 0, () => { g.save(); g.beginPath(); g.moveTo(-60, -4); g.lineTo(60, -34); g.lineTo(60, 64); g.lineTo(-60, 64); g.clip(); ball(48, 4); g.restore(); line(10, INK, () => { g.moveTo(-40, -8); g.quadraticCurveTo(0, -26, 44, -32); }); });
  const open = (w, h, y) => { g.fillStyle = '#5b1a1c'; g.beginPath(); g.moveTo(-w, y); g.quadraticCurveTo(0, y - h * 0.12, w, y); g.quadraticCurveTo(w * 0.9, y + h, 0, y + h); g.quadraticCurveTo(-w * 0.9, y + h, -w, y); g.fill(); g.save(); g.clip(); ell(0, y + h * 0.98, w * 0.62, h * 0.42, '#e2747a'); g.fillStyle = '#fffaf0'; g.fillRect(-w * 0.7, y - 6, w * 1.4, h * 0.2 + 5); g.restore(); line(7, INK, () => { g.moveTo(-w, y); g.quadraticCurveTo(0, y - h * 0.12, w, y); }); };
  cell(0, 1, () => line(8, INK, () => { g.moveTo(-32, -8); g.quadraticCurveTo(0, 26, 32, -8); }));
  cell(1, 1, () => open(40, 44, -18));
  cell(2, 1, () => { g.fillStyle = '#fffaf0'; g.beginPath(); g.roundRect(-34, -16, 68, 32, 14); g.fill(); line(7, INK, () => g.roundRect(-34, -16, 68, 32, 14)); line(4, INK, () => { g.moveTo(-32, 0); g.lineTo(32, 0); for (const x of [-12, 12]) { g.moveTo(x, -14); g.lineTo(x, 14); } }); });
  cell(3, 1, () => { ell(0, 0, 20, 26, INK); ell(0, 6, 13, 15, '#8c2f33'); });
  cell(4, 1, () => line(8, INK, () => { g.moveTo(-28, 12); g.quadraticCurveTo(0, -20, 28, 12); }));
  cell(5, 1, () => line(8, INK, () => { g.moveTo(-36, 2); g.quadraticCurveTo(-24, -18, -12, 0); g.quadraticCurveTo(0, 18, 12, 0); g.quadraticCurveTo(24, -18, 36, 2); }));
  cell(6, 1, () => line(8, INK, () => { g.moveTo(-18, 0); g.quadraticCurveTo(4, 8, 22, -4); }));
  cell(7, 1, () => open(46, 60, -26));
  // 徽章：白色遮罩（着色器用强调色填充）
  const W = '#fff', star = (n, r0, r1, a0 = -Math.PI / 2) => { g.fillStyle = W; g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = a0 + (i * Math.PI) / n, r = i % 2 ? r1 : r0; g.lineTo(Math.cos(a) * r, Math.sin(a) * r); } g.fill(); };
  cell(0, 2, () => { line(8, W, () => { for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3, c = Math.cos(a), s = Math.sin(a), p = (r, t) => [c * r - s * t, s * r + c * t]; g.moveTo(0, 0); g.lineTo(...p(46, 0)); for (const r of [20, 34]) { g.moveTo(...p(r, 0)); g.lineTo(...p(r + 10, 11)); g.moveTo(...p(r, 0)); g.lineTo(...p(r + 10, -11)); } } }); });
  cell(1, 2, () => { ell(0, 14, 24, 28, W); line(8, W, () => { for (const s of [-1, 1]) { g.moveTo(s * 12, -10); g.quadraticCurveTo(s * 18, -34, s * 34, -46); g.moveTo(s * 18, -28); g.lineTo(s * 38, -26); } }); g.globalCompositeOperation = 'destination-out'; ell(-10, 6, 4, 5, W); ell(10, 6, 4, 5, W); ell(0, 28, 8, 6, W); });
  cell(2, 2, () => { ell(0, 22, 28, 26, W); ell(0, -16, 20, 20, W); g.fillStyle = W; g.fillRect(-14, -52, 28, 22); g.fillRect(-24, -34, 48, 6); g.globalCompositeOperation = 'destination-out'; for (const [x, y] of [[-7, -18], [7, -18], [0, 10], [0, 24]]) ell(x, y, 3.5, 3.5, W); });
  cell(3, 2, () => star(5, 50, 23));
  cell(4, 2, () => { ell(-4, 0, 36, 20, W); g.fillStyle = W; g.beginPath(); g.moveTo(24, 0); g.lineTo(50, -20); g.lineTo(50, 20); g.fill(); g.globalCompositeOperation = 'destination-out'; ell(-22, -5, 4, 4, W); });
  cell(5, 2, () => { ell(0, -28, 19, 19, W); g.fillStyle = W; g.beginPath(); g.roundRect(-42, -12, 84, 18, 9); g.fill(); g.beginPath(); g.roundRect(-18, -14, 36, 42, 12); g.fill(); line(17, W, () => { g.moveTo(-10, 22); g.lineTo(-22, 44); g.moveTo(10, 22); g.lineTo(22, 44); }); g.globalCompositeOperation = 'destination-out'; for (const [x, y] of [[-7, -31], [7, -31], [0, -2], [0, 14]]) ell(x, y, 3.5, 3.5, W); });
  cell(6, 2, () => { g.fillStyle = W; g.beginPath(); g.moveTo(0, 42); g.bezierCurveTo(-64, -2, -40, -52, 0, -22); g.bezierCurveTo(40, -52, 64, -2, 0, 42); g.fill(); });
  cell(7, 2, () => { ell(0, 16, 26, 22, W); for (const [x, y] of [[-32, -10], [-12, -28], [12, -28], [32, -10]]) ell(x, y, 10, 13, W); });
  // 提花：雪花 + 锯齿（横向一格平铺，用在帽子上）
  cell(0, 3, () => { line(9, W, () => { for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 4; g.moveTo(-Math.cos(a) * 30, -Math.sin(a) * 26 - 4); g.lineTo(Math.cos(a) * 30, Math.sin(a) * 26 - 4); } }); line(8, W, () => { g.moveTo(-64, 44); for (let i = 0; i < 4; i++) { g.lineTo(-48 + i * 32, 56); g.lineTo(-32 + i * 32, 44); } g.moveTo(-64, -46); g.lineTo(64, -46); }); });
  const st5 = (r0, r1, c, y = 0) => { g.fillStyle = c; g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + (i * Math.PI) / 5, r = i % 2 ? r1 : r0; g.lineTo(Math.cos(a) * r, y + Math.sin(a) * r); } g.closePath(); g.fill(); };
  cell(1, 3, () => { g.lineWidth = 11; g.strokeStyle = '#7a3a12'; st5(48, 25, '#ffc62e', 3); g.stroke(); st5(48, 25, '#ffc62e', 3); st5(30, 15, '#ffe487', 1); ell(-13, -9, 7, 5, '#fff', -0.6); });
  cell(2, 3, () => { const p = () => { g.beginPath(); g.moveTo(-40, -22); g.quadraticCurveTo(0, -14, 40, -22); g.quadraticCurveTo(38, 14, 0, 16); g.quadraticCurveTo(-38, 14, -40, -22); }; p(); g.fillStyle = '#5b1a1c'; g.fill(); g.fillStyle = '#ef6f7c'; g.beginPath(); g.roundRect(-19, -8, 38, 60, 19); g.fill(); line(5, '#5b1a1c', () => { g.moveTo(0, 0); g.lineTo(0, 30); }); line(5, INK, () => g.roundRect(-19, -8, 38, 60, 19)); g.save(); p(); g.clip(); g.fillStyle = '#fffaf0'; g.fillRect(-40, -28, 80, 16); g.restore(); line(7, INK, () => { g.moveTo(-46, -26); g.quadraticCurveTo(0, -12, 46, -26); }); });
  cell(3, 3, () => { line(9, INK, () => { g.moveTo(-30, 4); g.quadraticCurveTo(6, 26, 36, -18); }); line(7, INK, () => { g.moveTo(28, -26); g.quadraticCurveTo(38, -20, 45, -20); }); });
  const knit = (rows) => { const n = rows.length, q = 116 / n; g.fillStyle = W; rows.forEach((r, j) => { for (let i = 0; i < r.length; i++) if (r[i] === '#') g.fillRect(-r.length * q / 2 + i * q, -58 + j * q, q + 0.6, q + 0.6); }); };
  cell(4, 3, () => knit(['.....#.....', '....###....', '...#####...', '....###....', '..#######..', '...#####...', '..#######..', '.#########.', '....###....', '....###....']));
  cell(5, 3, () => knit(['#.#.....#.#', '#.##...##.#', '.###...###.', '...#...#...', '...#####...', '..##.#.##..', '...#####...', '....###....', '....###....', '.....#.....']));
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.flipY = true; t.premultiplyAlpha = false; return t;
}
void clamp; void smooth;
