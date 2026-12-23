// 全镇统一着色：灯光辐照图、天空遮蔽、积雪、轮廓光、点闪光、高度雾。
//
// 用法：
//   townMaterial(mat, { snow, lamp, wrap, rim, sparkle, ao, flash })   // 返回同一个材质
//   townUniforms(mat).snow = 0.3                                        // 运行时改参数，不会重编译
// 约定：
//   · 支持 Standard / Physical / Lambert / Phong / Toon；Basic 只会得到统一的雾（自动，无需调用）。
//   · 需要自己的 onBeforeCompile 时，先赋值再调用 townMaterial，会自动串联；mat.clone() 之后要重新调用一次。
//   · 参数是逐材质 uniform，着色器变体只取决于“某项是否 > 0”，所以同类材质共用一个程序。
//   · 支持 InstancedMesh、BatchedMesh、SkinnedMesh、变形、顶点色、贴图、双面材质。
import * as THREE from 'three';
import { FOG_GLSL, MOON_DIR_GLSL, SKY } from './sky-palette.js';

const halfOne = 0x3c00;
function solid3D(r, g, b, a) {
  const t = new THREE.Data3DTexture(new Uint16Array([r, g, b, a]), 1, 1, 1);
  t.format = THREE.RGBAFormat; t.type = THREE.HalfFloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
function solid2D(r, g, b, a) { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; }

export const MAX_FLASH = 4;
/** 体积灯光图的分层高度：y = Y0 + A·k + B·k²（相对地面） */
export const VOL = { layers: 6, y0: 0.35, a: 0.62, b: 0.36 };

/** 全部材质共享的 uniform 对象（同一引用，改一次全局生效） */
export const TOWN = {
  uTownVolC: { value: solid3D(0, 0, 0, halfOne) },
  uTownVolD: { value: solid3D(0, 0, 0, 0) },
  uTownHgt: { value: solid2D(0, 0, 0, 255) },        // 地形高度（仅起伏地图使用）
  uTownNoise: { value: solid2D(128, 128, 128, 128) },
  uTownRect: { value: new THREE.Vector4(-64, -64, 1 / 128, 1 / 128) },
  uTownHgtR: { value: new THREE.Vector2(0, 1) },      // 高度编码：min, range
  uTownTime: { value: 0 },
  uTownFire: { value: 1 },                            // 篝火闪烁倍率
  uTownFlashN: { value: 0 },
  uTownFlashP: { value: Array.from({ length: MAX_FLASH }, () => new THREE.Vector4(0, -99, 0, 0)) },  // xyz, 1/半径²
  uTownFlashC: { value: Array.from({ length: MAX_FLASH }, () => new THREE.Vector3()) },
};

const state = { low: false, hills: false };

// ---------- 统一的雾：直接替换 three 的雾代码块，任何开着 fog 的材质（含特效、精灵、点）都会一致 ----------
{
  const C = THREE.ShaderChunk;
  C.fog_pars_vertex = '#ifdef USE_FOG\n varying vec3 vTownFog;\n#endif\n';
  C.fog_vertex = '#ifdef USE_FOG\n vTownFog = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz;\n#endif\n';
  C.fog_pars_fragment = `#ifdef USE_FOG
 uniform vec3 fogColor;
 varying vec3 vTownFog;
 #ifdef FOG_EXP2
  uniform float fogDensity;
 #else
  uniform float fogNear; uniform float fogFar;
 #endif
 ${FOG_GLSL}
#endif\n`;
  C.fog_fragment = `#ifdef USE_FOG
 #ifdef FOG_EXP2
  float fogFactor = townFogAmount(vTownFog, fogDensity);
 #else
  float fogFactor = townFogAmount(vTownFog, 0.0075);
 #endif
 gl_FragColor.rgb = mix(min(max(gl_FragColor.rgb, vec3(0.0)), vec3(60.0)), townFogColor(vTownFog), fogFactor);
#endif\n`;
  // 阴影贴图边缘淡出，避免跟随阴影的边界“切一刀”
  // （地面在范围外改用烘焙的月影 townFarShadow）
  const s0 = C.shadowmap_pars_fragment;
  C.shadowmap_pars_fragment = 'float townFarShadow = 1.0;\n' + s0.replace(/return mix\( 1\.0, shadow, shadowIntensity \);/g,
    'vec2 tE = abs(shadowCoord.xy * 2.0 - 1.0); return mix(townFarShadow, mix(1.0, shadow, shadowIntensity), 1.0 - smoothstep(0.8, 0.98, max(tE.x, tE.y)));');
}

/** 供 ShaderMaterial 手动套用的雾 GLSL（townFogAmount / townFogColor / townSky） */
export { FOG_GLSL } from './sky-palette.js';

// ---------- 灯光图采样：任何着色器都能用（降雪、特效、地面），顶点或片元阶段均可 ----------
export const LAMP_PARS = /* glsl */`
uniform highp sampler3D uTownVolC;
uniform highp sampler3D uTownVolD;
uniform vec4 uTownRect;
uniform float uTownFire;
#ifdef TOWN_HILLS
uniform sampler2D uTownHgt; uniform vec2 uTownHgtR;
float townGroundY(vec2 uv) { return uTownHgtR.x + uTownHgtR.y * texture(uTownHgt, uv).r; }
#else
float townGroundY(vec2 uv) { return 0.0; }
#endif
vec3 townVolUV(vec3 p) {
  vec2 uv = (p.xz - uTownRect.xy) * uTownRect.zw;
  float y = max(p.y - townGroundY(uv) - ${VOL.y0.toFixed(3)}, 0.0);
  float k = (-${VOL.a.toFixed(3)} + sqrt(${(VOL.a * VOL.a).toFixed(5)} + ${(4 * VOL.b).toFixed(4)} * y)) / ${(2 * VOL.b).toFixed(4)};
  return vec3(uv, (k + 0.5) / ${VOL.layers.toFixed(1)});
}
/** rgb = 暖灯总照度（未乘法线），a = 天空可见度 */
vec4 townLampAt(vec3 p) { return texture(uTownVolC, townVolUV(p)); }
`;

const PARS = /* glsl */`
varying vec3 vTownPos;
uniform vec4 uTownP;   // snow, lamp, wrap, rim
uniform vec4 uTownP2;  // sparkle, ao, flash, 未用
uniform sampler2D uTownNoise;
uniform float uTownTime;
uniform int uTownFlashN;
uniform vec4 uTownFlashP[${MAX_FLASH}];
uniform vec3 uTownFlashC[${MAX_FLASH}];
${LAMP_PARS}
const vec3 TOWN_MOON_D = ${MOON_DIR_GLSL};
const vec3 TOWN_MOON_C = vec3(${SKY.moon.map((x) => x.toFixed(4)).join(',')});
vec3 townToWorld(vec3 v) { return (vec4(v, 0.0) * viewMatrix).xyz; }
vec3 townToView(vec3 v) { return (viewMatrix * vec4(v, 0.0)).xyz; }
float townSparkle(vec3 p, vec3 n, vec3 v, float dist) {
  // 随视角跳动的细小冰晶：每个微格一片朝向随机的镜面
  float keep = 1.0 - smoothstep(6.0, 17.0, dist);
  if (keep <= 0.0) return 0.0;
  vec2 q = (abs(n.y) > 0.5 ? p.xz : (abs(n.x) > abs(n.z) ? p.zy : p.xy)) * 46.0;
  vec2 c = floor(q), f = fract(q) - 0.5; vec2 k = mod(c, 511.0);
  vec3 h = fract(vec3(k.xyx) * vec3(0.1031, 0.1030, 0.0973)); h += dot(h, h.yzx + 33.33); h = fract((h.xxy + h.yzz) * h.zyx);
  float ph = fract(h.x * 13.0 + dot(v, vec3(h.y, h.z, h.x) * 2.0 - 1.0) * 3.2);           // 随视线变化的“翻转”相位
  float on = smoothstep(0.955, 0.985, ph) * smoothstep(0.55, 0.95, h.z);
  return on * (1.0 - smoothstep(0.10, 0.34, length(f - (h.yz - 0.5) * 0.4))) * keep;
}
`;

const SNOW = /* glsl */`
{
  vec3 tG = townToWorld(nonPerturbedNormal);
  vec4 tA = texture2D(uTownNoise, vTownPos.xz * 0.21 + vTownPos.y * 0.13);
  vec4 tB = texture2D(uTownNoise, vTownPos.xz * 1.35 + vTownPos.y * 0.7);
  float tUp = mix(tG.y, townN.y, 0.35) + (tA.r - 0.5) * 0.34 + (tB.g - 0.5) * 0.26;
  float tLim = mix(1.08, 0.3, uTownP.x);
  townSnow = smoothstep(tLim, tLim + 0.13, tUp) * smoothstep(0.02, 0.2, tG.y);
  vec3 tAlb = mix(vec3(0.80, 0.86, 0.95), vec3(0.93, 0.955, 0.99), smoothstep(tLim, tLim + 0.45, tUp));
  diffuseColor.rgb = mix(diffuseColor.rgb, tAlb, townSnow);
  #ifdef STANDARD
  roughnessFactor = mix(roughnessFactor, 0.72, townSnow);
  metalnessFactor *= 1.0 - townSnow;
  #endif
  totalEmissiveRadiance *= 1.0 - townSnow * 0.85;
  // 积雪自带柔和起伏，盖掉底材的法线细节；边缘微微鼓起
  vec3 tW = tG + vec3(tB.b - 0.5, 0.0, tB.a - 0.5) * 0.5 + vec3(tA.b - 0.5, 0.0, tA.a - 0.5) * 0.45;
  normal = normalize(mix(normal, townToView(tW), townSnow * 0.85) + vec3(0.0, 0.0, 1e-5));
  townN = townToWorld(normal);
}
`;

const LIGHT_MID = /* glsl */`
#ifdef RE_IndirectDiffuse
{
  float tDist = length(vViewPosition);
  #ifdef TOWN_GROUND
  vec4 tC = gC, tD = gD;
  #else
  vec3 tUV = townVolUV(vTownPos + townN * 0.42);
  vec4 tC = texture(uTownVolC, tUV);
  #endif
  float tAO = mix(1.0, tC.a, uTownP2.y);
  irradiance *= tAO;
  #ifdef RE_IndirectSpecular
  radiance *= tAO * tAO;
  #endif
  // 月光包裹：雪与角色暗面透出冷蓝的次表面感
  float tM = dot(townN, TOWN_MOON_D), tW = max(uTownP.z, townSnow * 0.45);
  irradiance += TOWN_MOON_C * tW * 0.55 * max((tM + tW) / (1.0 + tW) - max(tM, 0.0), 0.0) * (0.35 + 0.65 * tAO);

  vec3 tL = min(max(tC.rgb, vec3(0.0)), vec3(24.0)) * uTownP.y;
  #ifdef TOWN_LOW
  irradiance += tL * (0.36 + 0.16 * townN.y);
  #else
  #ifndef TOWN_GROUND
  vec4 tD = texture(uTownVolD, tUV);
  #endif
  float tSum = max(dot(tC.rgb, vec3(0.2126, 0.7152, 0.0722)), 1e-4);
  tL *= 1.0 + clamp(tD.w / tSum, 0.0, 1.0) * (uTownFire - 1.0);
  vec3 tDir = tD.xyz / tSum; float tLen = length(tDir);
  tDir = tLen > 1e-3 ? tDir / tLen : vec3(0.0, 1.0, 0.0); tLen = clamp(tLen, 0.0, 1.0);
  float tNL = dot(townN, tDir);
  irradiance += tL * ((1.0 - tLen) * 0.34 + tLen * (0.09 + 0.05 * townN.y) + tLen * tW * 0.5 * max((tNL + tW) / (1.0 + tW) - max(tNL, 0.0), 0.0));
  IncidentLight tLamp; tLamp.color = tL * tLen; tLamp.direction = normalize(townToView(tDir)); tLamp.visible = true;
  RE_Direct(tLamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
  #endif

  // 枪口与爆炸的短促点光：没有闪光时整段跳过
  for (int i = 0; i < uTownFlashN; i++) {
    vec3 tQ = uTownFlashP[i].xyz - vTownPos; float tR = dot(tQ, tQ);
    float tF = max(1.0 - tR * uTownFlashP[i].w, 0.0); tF *= tF;
    if (tF > 0.0) irradiance += uTownFlashC[i] * uTownP2.z * tF / (0.35 + tR) * max(dot(townN, tQ / sqrt(tR + 1e-3)) * 0.7 + 0.3, 0.0);
  }

  #ifdef TOWN_RIM
  // 轮廓光：上方与背光侧的冷色天光，保证角色在任何背景前都能一眼看清
  float tNV = clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0);
  float tRim = (1.0 - tNV); tRim = tRim * tRim * tRim * uTownP.w;
  vec3 tRC = mix(vec3(0.36, 0.55, 0.95), vec3(0.75, 0.86, 1.0), clamp(townN.y * 0.5 + 0.5, 0.0, 1.0)) * (0.3 + 0.7 * clamp(tM * 0.6 + 0.5, 0.0, 1.0));
  totalEmissiveRadiance += tRim * (tRC * 0.75 + min(tL, vec3(1.6)) * 0.09) * (0.35 + 0.65 * diffuseColor.rgb);
  #endif
  #ifdef TOWN_GLINT
  float tSp = townSparkle(vTownPos, townN, townToWorld(geometryViewDir), tDist) * uTownP2.x * TOWN_GLINT_MASK;
  totalEmissiveRadiance += tSp * (vec3(0.55, 0.72, 1.0) * tAO + tL * 0.9);
  #endif
}
#endif
`;

const DEF = { snow: 0, lamp: 1, wrap: 0, rim: 0, sparkle: 1, ao: 1, flash: 1 };
/** @type {WeakMap<any, any>} */
const REG = new WeakMap();
/** @type {Set<WeakRef<any>>} */
const LIVE = new Set();
const NOOP = THREE.Material.prototype.onBeforeCompile;

/**
 * 给任意受光材质加上小镇统一着色；返回同一个材质。
 * @param {any} mat
 * @param {{snow?:number,lamp?:number,wrap?:number,rim?:number,sparkle?:number,ao?:number,flash?:number}} opt
 *   snow 0–1  朝上的面积雪量（0 不要雪；0.35 薄霜，0.6 屋檐木箱，1 连缓坡都盖住）
 *   lamp 0–2  吃暖灯的倍率（默认 1）
 *   wrap 0–1  柔化明暗交界、暗面透光（布料/角色 0.4–0.6，植物 0.5，硬表面 0）
 *   rim  0–2  冷色轮廓光（角色 0.8–1.2，场景 0）
 *   sparkle   积雪冰晶闪烁倍率；ao 天空遮蔽强度 0–1；flash 对枪口/爆炸点光的响应
 */
export function townMaterial(mat, opt = {}) {
  let r = REG.get(mat);
  if (r) { Object.assign(r.opt, opt); r.sync(); mat.needsUpdate = true; return mat; }
  const o = { ...DEF, ...opt };
  const p = new THREE.Vector4(), p2 = new THREE.Vector4();
  r = { opt: o, uniforms: { uTownP: { value: p }, uTownP2: { value: p2 } }, sync() { p.set(o.snow, o.lamp, o.wrap, o.rim); p2.set(o.sparkle, o.ao, o.flash, 0); } };
  r.sync(); REG.set(mat, r); LIVE.add(new WeakRef(mat));
  const prev = Object.prototype.hasOwnProperty.call(mat, 'onBeforeCompile') && mat.onBeforeCompile !== NOOP ? mat.onBeforeCompile : null;
  const prevKey = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey') ? mat.customProgramCacheKey : null;
  const prevStr = prev ? prev.toString() : '';
  mat.onBeforeCompile = function (shader, renderer) { if (prev) prev.call(this, shader, renderer); inject(shader, r); };
  mat.customProgramCacheKey = function () { return `${prevKey ? prevKey.call(this) : prevStr}|town${flags(o)}`; };
  return mat;
}

/** 取材质的可变参数：townUniforms(mat).snow = 0.4；从 0 改到非 0（或反之）需要 mat.needsUpdate = true */
export function townUniforms(mat) {
  const r = REG.get(mat); if (!r) return null;
  return r.proxy || (r.proxy = new Proxy(r.opt, { set(t, k, v) { t[k] = v; r.sync(); return true; } }));
}

function flags(o) { return `${o.surface ? 'G' : ''}${o.snow > 0 ? 's' : ''}${o.rim > 0 ? 'r' : ''}${o.glint || (o.snow > 0 && o.sparkle > 0) ? 'g' : ''}${state.low ? 'L' : ''}${state.hills ? 'H' : ''}`; }

function inject(shader, r) {
  const f = flags(r.opt);
  Object.assign(shader.uniforms, TOWN, r.uniforms);
  let v = shader.vertexShader, g = shader.fragmentShader;
  if (!v.includes('#include <project_vertex>') || !/RE_Direct|lights_fragment_begin/.test(g)) return;
  v = v.replace('#include <common>', '#include <common>\nvarying vec3 vTownPos;')
    .replace('#include <project_vertex>', '#include <project_vertex>\n vTownPos = (vec4(mvPosition.xyz, 0.0) * viewMatrix).xyz + cameraPosition;');
  const S = r.opt.surface; if (S) Object.assign(shader.uniforms, S.uniforms);
  const defs = `${S ? '#define TOWN_GROUND\n' : ''}${f.includes('r') ? '#define TOWN_RIM\n' : ''}${f.includes('g') ? `#define TOWN_GLINT\n#define TOWN_GLINT_MASK ${r.opt.glint ? '1.0' : 'townSnow'}\n` : ''}${state.low ? '#define TOWN_LOW\n' : ''}${state.hills ? '#define TOWN_HILLS\n' : ''}`;
  g = g.replace('#include <common>', `#include <common>\n${defs}${PARS}${S ? S.pars : ''}`);
  g = g.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\nvec3 townN = townToWorld(normal); float townSnow = 0.0;\n${f.includes('s') ? SNOW : ''}\n${S ? S.code : ''}\n`);
  g = g.replace('#include <lights_fragment_maps>', `#include <lights_fragment_maps>\n${LIGHT_MID}`);
  shader.vertexShader = v; shader.fragmentShader = g;
}

/** 【stage 内部使用】切换低画质变体 / 起伏地形变体；会让全部材质重新编译 */
export function setTownVariant({ low = state.low, hills = state.hills } = {}) {
  if (low === state.low && hills === state.hills) return;
  state.low = low; state.hills = hills;
  for (const w of LIVE) { const m = w.deref(); if (m) m.needsUpdate = true; else LIVE.delete(w); }
}
export const townState = state;
