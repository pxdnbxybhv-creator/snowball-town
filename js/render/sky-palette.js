// 圣诞前夜蓝调时刻的统一色板（线性空间）与共享 GLSL：天穹、雾、环境光、雪面都从这里取色，保证互相衔接。
import * as THREE from 'three';

/** 余晖方向（水平）、主光方向（指向光源）、天上看得见的月亮方向 */
export const GLOW_DIR = new THREE.Vector3(-0.40, 0, -0.917).normalize();
export const MOON_LIGHT_DIR = new THREE.Vector3(0.62, 0.72, -0.46).normalize();
export const MOON_SKY_DIR = new THREE.Vector3(0.40, 0.40, -0.825).normalize();

export const SKY = {
  zenith: [0.0125, 0.027, 0.095],
  mid: [0.030, 0.068, 0.205],
  horizon: [0.098, 0.165, 0.330],
  peach: [0.66, 0.375, 0.200],
  gold: [0.300, 0.290, 0.255],
  ember: [1.75, 0.58, 0.145],
  bounce: [0.060, 0.098, 0.190],
  moon: [0.62, 0.78, 1.0],
};
const v3 = (a) => `vec3(${a.map((x) => x.toFixed(5)).join(',')})`;
const d3 = (d) => v3([d.x, d.y, d.z]);

/** townSky(dir)：低频天空颜色（不含星月云），dir 需已归一化；雾也用它，因此远景会自然融进天际线 */
export const SKY_GLSL = /* glsl */`
#ifndef TOWN_SKY_FN
#define TOWN_SKY_FN
vec3 townSky(vec3 d) {
  float h = d.y, up = max(h, 0.0);
  float g = dot(d.xz, ${`vec2(${GLOW_DIR.x.toFixed(5)},${GLOW_DIR.z.toFixed(5)})`}) / max(length(d.xz), 1e-3);
  float a = clamp(g * 0.5 + 0.5, 0.0, 1.0), a2 = a * a, a5 = a2 * a2 * a;
  vec3 c = mix(${v3(SKY.horizon)} * (0.62 + 0.5 * a2), ${v3(SKY.mid)}, 1.0 - exp(-up * 5.2));
  c = mix(c, ${v3(SKY.zenith)}, 1.0 - exp(-up * up * 3.4));
  c = mix(c, ${v3(SKY.gold)}, a5 * exp(-up * 5.6) * 0.72);
  c = mix(c, ${v3(SKY.peach)}, a5 * a2 * exp(-up * 10.0) * 0.86);
  c += ${v3(SKY.ember)} * a5 * a5 * exp(-abs(h - 0.012) * 24.0) * 0.70;
  return h < 0.0 ? mix(c, ${v3(SKY.bounce)}, clamp(-h * 3.0, 0.0, 1.0)) : c;
}
#endif
`;

/** townFog(color, offset)：offset 为 世界坐标 - 相机坐标。高度雾 + 距离雾，靠近暖光天际的一侧微微发暖 */
export const FOG_GLSL = /* glsl */`
${SKY_GLSL}
#ifndef TOWN_FOG_FN
#define TOWN_FOG_FN
float townFogAmount(vec3 o, float density) {
  float dist = length(o);
  float y0 = clamp(cameraPosition.y, -2.0, 60.0), dy = clamp(o.y, -60.0, 120.0);
  float k = 0.085, t = k * dy;
  float line = abs(t) < 1e-3 ? 1.0 - 0.5 * t : (1.0 - exp(-t)) / t;
  float od = density * max(dist - 7.0, 0.0) * (0.42 + 1.15 * exp(-k * max(y0, 0.0)) * line);
  return clamp(1.0 - exp(-od), 0.0, 0.97);
}
vec3 townFogColor(vec3 o) {
  vec3 d = o / max(length(o), 1e-3);
  return townSky(normalize(vec3(d.x, clamp(d.y, 0.0, 1.0) * 0.6 + 0.035, d.z)));
}
#endif
`;

export const MOON_DIR_GLSL = d3(MOON_LIGHT_DIR);
export const MOON_SKY_GLSL = d3(MOON_SKY_DIR);
export const MOON_COLOR = new THREE.Color().setRGB(...SKY.moon, THREE.LinearSRGBColorSpace);
