// 小镇布局：纯数据，无 three 依赖。【临时占位，由“小镇”负责人重写】字段见 docs/CONTRACT.md
const colliders = [], spawns = [], piles = [], pickupSpots = [], lamps = [], destructibles = [];
const box = (x, z, w, d, h, yaw = 0, mat = 'wood') => colliders.push({ type: 'box', x, z, hx: w / 2, hz: d / 2, y0: -0.5, y1: h, yaw, mat });
for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; box(Math.cos(a) * 32, Math.sin(a) * 32, 9, 8, 8, -a); lamps.push({ x: Math.cos(a + 0.26) * 26, y: 3.6, z: Math.sin(a + 0.26) * 26 }); }
for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + 0.2; box(Math.cos(a) * 15, Math.sin(a) * 15, 2.4, 0.8, 1.1, a, 'stone'); }
colliders.push({ type: 'cyl', x: 0, z: 0, r: 2.4, y0: 0, y1: 14, mat: 'foliage' });
for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; const x = Math.cos(a) * 44, z = Math.sin(a) * 44; spawns.push({ x, z, yaw: Math.atan2(x, z), side: x < 0 ? 0 : 1 }); }
for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2 + 0.5; piles.push({ x: Math.cos(a) * 21, z: Math.sin(a) * 21, r: 1.3, amount: 120 }); }
for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; pickupSpots.push({ kind: i % 2 ? 'gift' : 'cocoa', x: Math.cos(a) * 10, z: Math.sin(a) * 10 }); }
for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + 0.7; destructibles.push({ kind: 'snowwall', x: Math.cos(a) * 24, z: Math.sin(a) * 24, yaw: a, hx: 1.4, hz: 0.35, h: 1.15, hp: 120 }); }

export const LAYOUT = {
  name: '圣诞小镇',
  bounds: { minX: -54, maxX: 54, minZ: -54, maxZ: 54 },
  heightAt: null,
  surfaceAt: (x, z) => (Math.hypot(x, z) < 12 ? 'road' : 'snow'),
  colliders, spawns, piles, pickupSpots, destructibles, lamps,
  fires: [{ x: 8, z: -8, r: 3.2 }],
  roads: [], props: [],
  minimap: [],
  lobby: { x: 6, z: 14, yaw: 0.3, cam: { x: 4.6, y: 1.5, z: 18.4, tx: 5.4, ty: 1.35, tz: 14 } },
  podium: { x: 0, z: 8, yaw: 0, cam: { x: 0, y: 2.0, z: 15.5, tx: 0, ty: 1.3, tz: 8 } },
};
