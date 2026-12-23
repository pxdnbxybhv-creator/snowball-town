// 服装与表情图标：彩色剪纸，48×48，深色描边保证在奶油纸和松绿底上都看得清。
const R = '#d2303a', D = '#8f161f', W = '#fffaf0', G = '#2f8f58', P = '#123a30', Y = '#e9b44c', B = '#a9d9ee', N = '#26386b', S = '#f2c6a5';
const p = (d, f, x = '') => `<path d="${d}" fill="${f}" ${x}/>`, o = (x, y, r, f, z = '') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" ${z}/>`, ln = (d, c, w = 2) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const star = (x, y, r, f, z = '') => { let d = ''; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.46 : r; d += `${i ? 'L' : 'M'}${(x + Math.cos(a) * q).toFixed(1)} ${(y + Math.sin(a) * q).toFixed(1)}`; } return p(d + 'Z', f, z); };
const COAT = 'M16 7h16l12 8-4 15-6-2v14H14V28l-6 2L4 15Z', INK = `stroke="${P}" stroke-width="2" stroke-linejoin="round"`;
const FACE = o(24, 24, 18, '#ffd479', INK), smile = ln('M15 29c4 7 14 7 18 0', P, 2.6);

const ART = {
  santa: p('M9 34C9 18 18 6 30 7c8 1 11 8 13 17l-6 1c-1-4-3-5-4-3l5 12Z', R, INK) + p('M5 32h36v9H5z', W, INK) + o(40, 26, 5, W, INK),
  tree: p('m24 6 9 11h-4l8 9h-5l8 11H8l8-11h-5l8-9h-4Z', G, INK) + p('M7 36h34v7H7z', W, INK) + o(20, 20, 2.4, R) + o(29, 25, 2.4, Y) + o(18, 30, 2.4, B) + o(30, 32, 2.4, R) + star(24, 7, 6, Y, `stroke="${P}" stroke-width="1.4"`),
  crown: p('M7 38 5 15l9 9 10-17 10 17 9-9-2 23Z', B, INK) + p('M7 32h34v8H7z', '#dff3fb', INK) + ln('M24 13v14M14 28l2-3M34 28l-2-3', W, 2.2) + o(24, 36, 2.4, N) + o(14, 36, 1.8, N) + o(34, 36, 1.8, N),
  rednose: o(24, 24, 18, S, INK) + o(16, 19, 2.4, P) + o(32, 19, 2.4, P) + o(24, 27, 7.5, R, INK) + o(21.5, 24.5, 2, '#ff9d97') + ln('M18 37c4 2 8 2 12 0', P, 2.2),
  shades: ln('M3 19h42', P, 3) + star(13, 24, 12, Y, INK) + star(35, 24, 12, Y, INK) + star(13, 24, 6.5, N) + star(35, 24, 6.5, N) + ln('M11 22l2-2M33 22l2-2', W, 1.8),
  beard: p('M6 10c4 8 9 9 18 9s14-1 18-9c4 18-4 32-18 35C10 42 2 28 6 10Z', W, INK) + p('M24 19c-4-5-11-3-13 3 5 3 10 2 13-1 3 3 8 4 13 1-2-6-9-8-13-3Z', '#d8e6ee', INK) + ln('M20 27c2 3 6 3 8 0', D, 2.6) + ln('M15 32c1 3 3 5 5 6M33 32c-1 3-3 5-5 6', '#b9cdd9', 2),
  bells: p('M5 12c10 9 28 9 38 0l2 7c-12 11-30 11-42 0Z', R, INK) + p('M24 20c7 0 9 6 9 11l3 6H12l3-6c0-5 2-11 9-11Z', Y, INK) + o(24, 39, 3.6, Y, INK) + ln('M18 32h12', P, 2) + o(8, 19, 3, Y, `stroke="${P}" stroke-width="1.6"`) + o(40, 19, 3, Y, `stroke="${P}" stroke-width="1.6"`),
  lights: ln('M4 10c6 16 14 6 20 17s14 1 20-14', P, 3) + [[8, 21, R], [18, 25, Y], [26, 34, B], [35, 30, G], [42, 20, R]].map(([x, y, c]) => `<ellipse cx="${x}" cy="${y}" rx="4" ry="5.500" fill="${c}" ${INK}/>`).join(''),
  sweater: p(COAT, R, INK) + p('M17 7c2 5 12 5 14 0Z', W, INK) + ln('M14 37h20', W, 2.6) + ln('m14 33 3-3 3 3 3-3 3 3 3-3 3 3 2-2', Y, 1.8) + p('m24 14 5 6h-2l4 6H17l4-6h-2Z', G, `stroke="${W}" stroke-width="1.200"`),
  comet: p(COAT, N, INK) + p('M24 7v35', 'none', `stroke="${B}" stroke-width="1.600"`) + star(17, 31, 4.6, Y) + ln('M31 14 21 27M35 17 25 29', '#7fa2e8', 1.8) + star(33, 14, 3.2, W) + o(12, 17, 1.5, W) + o(31, 34, 1.5, W) + o(38, 21, 1.4, Y),
  suit: p(COAT, R, INK) + p('M21 7h6v35h-6z', W) + p('M14 37h20v5H14zM5 24l7 4-3 3-6-3zM43 24l-7 4 3 3 6-3z', W, `stroke="${P}" stroke-width="1.400" stroke-linejoin="round"`) + p('M14 27h20v5H14z', P) + p('M20 25.500h8v8h-8z', Y, `stroke="${P}" stroke-width="1.400"`),
  canes: [1, -1].map((f) => `<g transform="translate(24 24) scale(${f} 1) rotate(-34)">${ln('M0 20V-10c0-9 12-9 12 0v3', P, 9)}${ln('M0 20V-10c0-9 12-9 12 0v3', W, 5.6)}<path d="M0 20V-10c0-9 12-9 12 0v3" fill="none" stroke="${R}" stroke-width="5.600" stroke-dasharray="4 5"/></g>`).join(''),
  sack: p('M15 17h9V8h-9zM26 17h10V6H26z', G, INK) + p('M18.500 8h2.500v9h-2.500zM30 6h2.500v11H30z', Y) + p('M12 18c4 3 20 3 24 0 9 10 11 20 5 26H7c-6-6-4-16 5-26Z', '#a5713c', INK) + ln('M12 19c5 4 19 4 24 0', Y, 3) + star(24, 33, 6, W),
  wings: p('M22 24C20 12 12 5 3 6c0 6 1 9 3 11-1 4 1 8 4 9-1 4 1 7 4 8 0 4 3 6 8 5Z', W, INK) + p('M26 24c2-12 10-19 19-18 0 6-1 9-3 11 1 4-1 8-4 9 1 4-1 7-4 8 0 4-3 6-8 5Z', W, INK) + ln('M8 17c5 0 8 2 10 5M12 26c3-1 5 0 7 2M40 17c-5 0-8 2-10 5M36 26c-3-1-5 0-7 2', '#a9cfe3', 2),
  bunny: p('M14 20C9 9 9 3 13 3s6 7 6 15ZM22 19c0-11 2-16 6-15s2 9-2 17Z', W, INK) + p('M14 16c-2-5-2-8-1-9s3 4 3 9ZM24 16c0-5 1-8 3-8s0 5-1 9Z', '#f3a6b4') + p('M6 34c0-11 8-17 18-15 12 1 20 8 20 15 0 7-3 8-8 8H12c-4 0-6-3-6-8Z', '#f7d3da', INK) + p('M30 21c8 2 14 7 14 13H30c-4-4-4-9 0-13Z', D, INK) + o(12, 28, 1.9, P) + o(21, 28, 1.9, P) + o(16.5, 32, 2.4, '#e8748a') + ln('M9 42h29', P, 3),
  curly: p('M22 6h16v20c4 3 5 8 4 14H12C3 40 0 30 6 25c4-3 8 0 7 3s-4 2-3 4c4 1 12-3 12-12Z', G, INK) + p('M20 4h20l-2 8-4-3-4 4-4-4-4 3Z', R, INK) + o(7, 24, 4, Y, INK) + ln('M13 40h28', P, 3),
  skates: p('M14 5h15v15l10 4c4 2 5 5 5 10H14Z', W, INK) + p('M14 5h15v6H14z', B, INK) + ln('M23 17h7M23 23h9', R, 2.4) + ln('M18 35v6M37 35v6', P, 3) + ln('M9 38c0 3 1 4 4 4h30', '#7f98a8', 4),
  // —— 表情
  face: FACE + o(17, 21, 2.6, P) + o(31, 21, 2.6, P) + smile,
  wink: FACE + o(17, 20, 3, P) + ln('M27 21c2-3 6-3 8 0', P, 2.8) + p('M14 27h20c-1 11-19 11-20 0Z', D, INK) + p('M19 34c2-3 8-3 10 0-3 2-7 2-10 0Z', '#ff8b84') + ln('m38 9 3-4M42 14l4-1', P, 2.2),
  stars: FACE + star(16, 20, 7.5, R, `stroke="${P}" stroke-width="1.400"`) + star(32, 20, 7.5, R, `stroke="${P}" stroke-width="1.400"`) + p('M15 29h18c-1 10-17 10-18 0Z', D, INK),
  tongue: FACE + ln('m13 17 6 4-6 3M35 17l-6 4 6 3', P, 2.8) + p('M14 28h20c0 5-4 8-10 8s-10-3-10-8Z', D, INK) + p('M19 31h10v8c0 6-10 6-10 0Z', '#ff8b84', INK) + ln('M24 32v7', D, 1.6),
};
export const wear = (id) => `<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false">${ART[id] || ART.face}</svg>`;
