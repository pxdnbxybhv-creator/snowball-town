// 角色 / 武器共用材质：调色板 + 表面类型表 + 细节贴图数组 + 表情图集。同一程序，逐角色 uniform。
import * as THREE from 'three';
import { townMaterial } from '../shading.js';
import { PAL, PAL_N, MAT } from './rig.js';
import { LAYER, detailTexture, faceAtlas } from './textures.js';

/** 表面类型表：[粗糙度, 金属感, 绒毛光, 法线强度]，[细节层, 凹陷压暗, 反光, 细节缩放] */
const T = {
  [MAT.SKIN]: [0.62, 0, 0.35, 0.10, LAYER.SOFT, 0.03, 0.10, 6], [MAT.FACE]: [0.58, 0, 0.35, 0.08, LAYER.SOFT, 0.03, 0.12, 6],
  [MAT.PUFFER]: [0.5, 0, 0.25, 0.75, LAYER.PUFFER, 0.30, 0.22, 1], [MAT.KNIT]: [0.95, 0, 0.8, 1.15, LAYER.KNIT, 0.62, 0, 1],
  [MAT.FUR]: [1, 0, 1.2, 1.0, LAYER.FUR, 0.42, 0, 1], [MAT.CANVAS]: [0.86, 0, 0.3, 0.55, LAYER.WEAVE, 0.26, 0, 1],
  [MAT.LEATHER]: [0.52, 0, 0.1, 0.35, LAYER.SOFT, 0.14, 0.2, 2], [MAT.HAIR]: [0.62, 0, 0.35, 0.6, LAYER.HAIR, 0.5, 0.1, 1],
  [MAT.METAL]: [0.28, 0.75, 0, 0.10, LAYER.SOFT, 0.06, 1, 3], [MAT.GLOSS]: [0.2, 0, 0, 0.06, LAYER.SOFT, 0.02, 0.6, 3],
  [MAT.WOOD]: [0.5, 0, 0, 0.35, LAYER.WOOD, 0.4, 0.25, 1], [MAT.SNOW]: [0.8, 0, 0.5, 0.8, LAYER.SNOW, 0.14, 0, 1],
  [MAT.CANDY]: [0.24, 0, 0, 0.05, LAYER.SOFT, 0.02, 0.6, 3], [MAT.FELT]: [0.96, 0, 0.7, 0.45, LAYER.SOFT, 0.16, 0, 4],
  [MAT.GLASS]: [0.1, 0, 0, 0.03, LAYER.SOFT, 0, 1, 2], [MAT.STRIPE]: [0.3, 0, 0, 0.05, LAYER.SOFT, 0.02, 0.5, 3],
};
const rows = Array.from({ length: 16 }, (_, i) => T[i]), f = (v) => { const s = String(v); return /[.e]/.test(s) ? s : s + '.0'; };
const TAB = (a) => `vec4[16](${rows.map((r) => `vec4(${r.slice(a, a + 4).map(f).join(',')})`).join(',')})`;

const VERT = /* glsl */`
attribute vec4 aInfo;
uniform vec3 uPal[${PAL_N}];
flat varying vec3 vCol; flat varying vec3 vCol2; flat varying vec4 vTa; flat varying vec4 vTb; flat varying vec2 vKind;
varying vec2 vDuv; varying float vAo; varying vec3 vBind; varying vec3 vBnr;
#ifdef USE_INSTANCING
attribute vec4 aState; attribute vec4 aTint; flat varying vec4 vState; uniform vec3 uPivot;
#endif
const vec4 TA[16] = ${TAB(0)}; const vec4 TB[16] = ${TAB(4)};
`;
const VMAIN = /* glsl */`
{
  int k = int(aInfo.x + 0.5), m = int(aInfo.y + 0.5);
  vCol = uPal[k]; vCol2 = uPal[min(k + 1, ${PAL_N - 1})]; vTa = TA[m]; vTb = TB[m]; vKind = vec2(aInfo.y, aInfo.w); vDuv = uv; vAo = aInfo.z / 255.0; vBind = position; vBnr = normal;
  #ifdef USE_INSTANCING
  if (k == ${PAL.TINT}) vCol = aTint.rgb; vState = vec4(aState.xyz, 0.0);
  // 弹仓里的雪球：序号超过剩余弹量就收起；弹鼓绕 X 轴转动
  if (aInfo.w > 4.5 && aInfo.w < 6.5 && uPivot.z > 0.0) { float a = aTint.w, sn = sin(a), cs = cos(a); vec2 q = transformed.yz - uPivot.xy; transformed.yz = uPivot.xy + vec2(q.x * cs - q.y * sn, q.x * sn + q.y * cs); }
  if (aInfo.w > 4.5 && aInfo.w < 5.5 && uv.x > aState.w) transformed = vec3(0.0, 0.02, 0.0);
  #endif
}
`;
const FRAG = /* glsl */`
uniform highp sampler2DArray uDetail; uniform sampler2D uAtlas;
uniform vec3 uPal[${PAL_N}]; uniform vec4 uFace; uniform float uEmblem; uniform float uGlowT; uniform vec4 uKey;
flat varying vec3 vCol; flat varying vec3 vCol2; flat varying vec4 vTa; flat varying vec4 vTb; flat varying vec2 vKind;
varying vec2 vDuv; varying float vAo; varying vec3 vBind; varying vec3 vBnr;
#ifdef USE_INSTANCING
flat varying vec4 vState;
#define uState vState
#else
uniform vec4 uState;
#endif
float kidRough, kidCover, kidEye;
vec4 kidAtlas(vec2 cell, vec2 q, vec2 dx, vec2 dy) { // q∈[-.5,.5]
  if (abs(q.x) > 0.49 || abs(q.y) > 0.49) return vec4(0.0);
  vec2 s = vec2(0.125, 0.25); return textureGrad(uAtlas, vec2(cell.x + 0.5 + q.x, 3.5 - cell.y + q.y) * s, dx * s, dy * s);
}
float kidIGN(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float kidHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float kidGrin(vec2 p, float sq) {   // 坏笑脸的有向距离（负为镂空），x 左右对称
  float ax = abs(p.x); vec2 e = vec2(ax - 0.46, p.y - 0.17);
  float D = max(max((e.y - 0.06 + sq * 0.13 - 0.62 * e.x) * 0.85, -(e.y + 0.14 - 0.5 * e.x * e.x)), (e.x - 0.2 + 0.4 * e.y) * 0.93);
  D = min(D, max(-(p.y + 0.155), (p.y - 0.005 + ax * 1.5) * 0.55));
  float yU = -0.25 + 0.36 * ax * ax, yL = -0.6 + 0.8 * ax * ax, mo = max(p.y - yU, yL - p.y) * 0.8;
  float tt = min(max(abs(ax - 0.2) - 0.08, yU - p.y - 0.13), min(max(abs(ax - 0.47) - 0.06, p.y - yL - 0.1), max(ax - 0.055, p.y - yL - 0.12)));
  return min(D, max(mo, -tt));
}
vec3 kidCandy(vec2 uv, vec3 a, vec3 b) { float x = uv.x, w = fwidth(x) * 0.8 + 1e-4, t = abs(fract(x) - 0.5); return mix(a, b, smoothstep(0.25 - w, 0.25 + w, t)); }
`;
const FCOLOR = /* glsl */`
{
  if (uState.y < 0.995 && kidIGN(gl_FragCoord.xy) > uState.y) discard;
  int m = int(vKind.x + 0.5), fl = int(vKind.y + 0.5);
  vec3 c = vCol; float rough = vTa.x; kidEye = 0.0;
  vec4 dt = texture(uDetail, vec3(vDuv * vTb.w, vTb.x));
  if (m == ${MAT.CANDY} || m == ${MAT.STRIPE}) c = kidCandy(vDuv, vCol, vCol2);
  if (fl == 1) { float q = fract(vDuv.x), w = fwidth(vDuv.x); c = mix(c, vCol2, smoothstep(0.24 + w, 0.24, abs(q - 0.5) * 1.0 + 0.09)); }
  else if (fl == 2) { float q = fract(vDuv.y * 1.0 + 0.1), w = fwidth(vDuv.y) + 0.01; c = mix(c, vCol2, smoothstep(0.62 - w, 0.62, q) * smoothstep(0.94 + w, 0.94, q)); }
  else if (fl == 3) { vec2 q = vDuv - 0.5; q.x = -q.x; float r = length(q), e = kidAtlas(vec2(uEmblem, 2.0), q * 1.32, dFdx(q) * 1.32, dFdy(q) * 1.32).a; c = mix(uPal[${PAL.JACKET}] * 0.75, c, smoothstep(0.455, 0.445, r)); vec3 em = uPal[${PAL.JACKET}]; em = mix(em, uPal[${PAL.GREEN}], step(0.55, dot(em, vec3(0.33)))); c = mix(c, em * 0.9, e * 0.97); }
  else if (fl == 4) { vec2 q = vec2(fract(vDuv.x) - 0.5, (vDuv.y - 0.33) / 0.42), d = vec2(vDuv.x, vDuv.y / 0.42); float e = kidAtlas(vec2(0.0, 3.0), q, dFdx(d), dFdy(d)).a; c = mix(c, vCol2, e); vec2 g = vec2(vDuv.x * 2.0, vDuv.y * 7.0); g = fract(g + vec2(step(1.0, mod(g.y, 2.0)) * 0.5, 0.0)) - 0.5; c = mix(c, vCol2, step(0.62, vDuv.y) * step(vDuv.y, 0.92) * smoothstep(0.2, 0.14, length(g * vec2(1.0, 1.0)))); }
  else if (fl == 7) { // 星空外套：底部渐深，散落的四角星与小亮点
    c *= mix(0.62, 1.12, smoothstep(0.42, 0.95, vBind.y)); vec2 g = vec2(vDuv.x * 0.9, vDuv.y * 1.35), id = floor(g), q = fract(g) - 0.5; float h = kidHash(id), h2 = kidHash(id + 7.3); q -= vec2(h - 0.5, h2 - 0.5) * 0.4;
    float r = mix(0.36, 0.56, h2), w = fwidth(g.x) + fwidth(g.y), sp = pow(abs(q.x) + 1e-4, 0.62) + pow(abs(q.y) + 1e-4, 0.62), st = smoothstep(r + w * 0.6, r - 0.05 - w * 0.4, sp) * step(0.3, h);
    vec2 g2 = g * 2.7 + 3.1, q2 = fract(g2) - 0.5; float h3 = kidHash(floor(g2)); st = max(st, smoothstep(0.13, 0.06, length(q2)) * step(0.62, h3) * 0.8); vec3 sc = mix(vec3(1.0, 0.93, 0.72), vec3(1.0, 0.75, 0.25), h);
    c = mix(c, sc, st); totalEmissiveRadiance += sc * st * (0.22 + 0.3 * pow(0.5 + 0.5 * sin(uGlowT * 2.2 + h * 40.0), 3.0));
  }
  else if (fl == 8) { // 丑毛衣：锯齿、树与驯鹿、圆点三条花带
    float y = vDuv.y, w = fwidth(y) + 0.01, z = abs(fract(vDuv.x * 2.0) - 0.5) * 0.2; float t = smoothstep(0.05 + w, 0.05, abs(y - 0.42 - z)) + smoothstep(0.05 + w, 0.05, abs(y - 2.0 - z)) + smoothstep(0.035 + w, 0.035, abs(y - 0.72)) + smoothstep(0.035 + w, 0.035, abs(y - 1.86));
    vec2 q = vec2(fract(vDuv.x) - 0.5, (y - 1.29) / 0.98), d = vec2(vDuv.x, y / 0.98); t += kidAtlas(vec2(4.0 + mod(floor(vDuv.x), 2.0), 3.0), q, dFdx(d), dFdy(d)).a; vec2 g = vec2(fract(vDuv.x * 2.0) - 0.5, (y - 2.45) * 2.0); t += smoothstep(0.24, 0.16, length(g)); c = mix(c, vCol2, clamp(t, 0.0, 1.0));
  }
  else if (fl == 11) { float y = fract(vDuv.y), w = fwidth(vDuv.y), z = abs(fract(vDuv.x * 2.0) - 0.5) * 0.36; c = mix(c, vCol2, max(smoothstep(0.1 + w, 0.1, abs(y - 0.4 - z)), 0.0)); }
  else if (fl == 9) { float b = 0.5 + 0.5 * sin(uGlowT * 3.4 + vDuv.x * 6.283); totalEmissiveRadiance += vCol * (0.5 + 1.45 * b * b); }
  else if (fl == 13 || fl == 14) { // 捣蛋鬼衣边的橙色滚边；披风背后绣一张坏笑脸
    float w = fwidth(vDuv.y), t = smoothstep(3.7 - w, 3.7 + w, vDuv.y); if (fl == 14) { vec2 p = vec2((vDuv.x - 2.0) * 0.95, 1.75 - vDuv.y) * 0.72; float q = fwidth(p.y) + 0.004; t = max(t, smoothstep(q, -q, kidGrin(p, 0.0))); }
    c = mix(c, vCol2, t); totalEmissiveRadiance += vCol2 * t * 0.12;
  }
  else if (fl == 12) { // 南瓜灯脸：斜眼、尖鼻、缺牙坏笑；uFace.x 亮度，uFace.y 眯眼
    vec2 p = vDuv; float w = fwidth(p.y) * 0.9 + 0.003, D = kidGrin(p, uFace.y);
    float in0 = smoothstep(w, -w, D), fk = (0.88 + 0.12 * sin(uGlowT * 11.0) * sin(uGlowT * 6.3 + 1.0)) * uFace.x; vec3 hot = mix(vec3(1.0, 0.3, 0.03), vec3(1.0, 0.72, 0.2), smoothstep(0.015, 0.1, -D));
    c = mix(c * mix(0.55, 1.0, smoothstep(0.0, 0.03, D)), hot * 0.25, in0); totalEmissiveRadiance += (in0 * hot * mix(0.7, 2.3, smoothstep(0.02, 0.11, -D)) + (1.0 - in0) * vec3(1.0, 0.33, 0.05) * exp(-max(D, 0.0) * 8.0) * 0.16) * fk;
  }
  else if (fl == 10) totalEmissiveRadiance += vCol * 0.2;
  if (m == ${MAT.FACE}) {
    vec2 p = vDuv, px = dFdx(p), py = dFdy(p); float ax = abs(p.x);
    float bl = exp(-(pow((ax - 0.142) / 0.043, 2.0) + pow((p.y + 0.072) / 0.032, 2.0))), ns = exp(-dot((p - vec2(0.0, -0.043)) / 0.024, (p - vec2(0.0, -0.043)) / 0.024));
    c = mix(c, c * vec3(1.02, 0.52, 0.46) + vec3(0.09, 0.0, 0.0), clamp(bl * 0.72 + ns * 0.35, 0.0, 1.0));
    vec2 es = vec2(0.09, 0.092), e = (vec2(ax - 0.09, p.y + 0.014)) / es, ed = vec2(sign(p.x), 1.0);
    float rt = step(0.0, p.x), ec = mix(floor(uFace.x / 16.0), mod(uFace.x, 16.0), rt), lt = mix(floor(uFace.z / 2.0), mod(uFace.z, 2.0), rt);   // 左右眼可以不同
    vec4 k = kidAtlas(ec > 7.5 ? vec2(ec - 8.0, 3.0) : vec2(ec, 0.0), e, px * ed / es, py * ed / es); c = mix(c, k.rgb, k.a); kidEye = k.a;
    vec2 h = p - vec2(sign(p.x) * 0.09, -0.014), h1 = h - vec2(0.009, 0.016), h2 = h - vec2(-0.0095, -0.015); float hw = fwidth(p.y);
    float hi = max(smoothstep(0.0098 + hw, 0.0098 - hw, length(h1)), 0.8 * smoothstep(0.0052 + hw, 0.0052 - hw, length(h2))) * k.a * step(0.5, lt); c = mix(c, vec3(1.0), hi); totalEmissiveRadiance += hi * 0.35;
    vec2 ms = vec2(0.098), mo = (p - vec2(0.0, -0.112)) / ms; vec4 mk = kidAtlas(uFace.y > 7.5 ? vec2(uFace.y - 8.0, 3.0) : vec2(uFace.y, 1.0), mo, px / ms, py / ms); c = mix(c, mk.rgb, mk.a);
    float ba = uFace.w; vec2 b = vec2(ax - 0.088, p.y - 0.056 - abs(ba) * 0.008); b = vec2(b.x * cos(ba) + b.y * sin(ba), -b.x * sin(ba) + b.y * cos(ba)); b.y += b.x * b.x * 9.0; float bd = length(vec2(max(abs(b.x) - 0.02, 0.0), b.y)) - 0.0068 * (1.0 - smoothstep(0.0, 0.034, b.x) * 0.45);
    c = mix(c, uPal[${PAL.HAIR}] * 0.75, smoothstep(hw, -hw, bd) * 0.92); rough = mix(rough, 0.16, kidEye);
  }
  float cav = mix(1.0, dt.b * 1.25 + 0.2, vTb.y); c *= clamp(cav, 0.0, 1.15);
  float a = vAo; vec3 aoC = pow(vec3(a), m <= 1 ? vec3(0.55, 0.95, 1.05) : vec3(0.95, 0.92, 0.85));
  c *= mix(vec3(1.0), aoC, 0.92);
  kidRough = rough;
  // 收一点最高通道，避免饱和色在路灯下整片过曝
  diffuseColor.rgb = c * (0.9 - 0.16 * smoothstep(0.35, 0.9, max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b))));
}
`;
const FNORMAL = /* glsl */`
{
  vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vDuv * vTb.w), s1 = dFdy(vDuv * vTb.w);
  vec3 a = cross(q1, normal), b = cross(normal, q0), Tt = a * s0.x + b * s1.x, Bb = a * s0.y + b * s1.y; float d = max(dot(Tt, Tt), dot(Bb, Bb)), sc = d > 0.0 ? inversesqrt(d) : 0.0;
  vec2 n = (texture(uDetail, vec3(vDuv * vTb.w, vTb.x)).xy * 2.0 - 1.0) * vTa.w * (1.0 - kidEye);
  normal = normalize(normal + (Tt * n.x + Bb * n.y) * sc);
  // 身上沾雪：朝上与迎击面先覆盖，按绑定姿势取噪声，不会随移动滑动
  kidCover = 0.0;
  if (uState.x > 0.004) {
    vec3 wn = (vec4(normal, 0.0) * viewMatrix).xyz, bw = vBnr * vBnr, q = vBind * 1.5; bw /= bw.x + bw.y + bw.z + 1e-4;
    vec4 sB = texture(uDetail, vec3(q.zy, 7.0)) * bw.x + texture(uDetail, vec3(q.xz + 0.37, 7.0)) * bw.y + texture(uDetail, vec3(q.xy + 0.71, 7.0)) * bw.z;
    // 满值时也只盖住朝上的面和零星雪块，衣服颜色（队伍色）始终看得见
    float cv = wn.y * 0.5 + (sB.b - 0.5) * 1.5, lim = mix(1.0, 0.2, uState.x); kidCover = smoothstep(lim, lim + 0.12, cv);
    if (vKind.x == 1.0) kidCover *= smoothstep(0.02, 0.09, length(vec2(abs(vDuv.x) - 0.087, vDuv.y + 0.01)) - 0.02);
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.91, 0.98) * mix(0.85, 1.0, sB.b), kidCover); normal = normalize(mix(normal, normalize(vNormal * faceDirection), kidCover * 0.6)); roughnessFactor = mix(roughnessFactor, 0.85, kidCover); metalnessFactor *= 1.0 - kidCover;
  }
}
`;
const FLIGHT = /* glsl */`
{
  vec3 V = normalize(vViewPosition), wn = (vec4(normal, 0.0) * viewMatrix).xyz, wr = (vec4(reflect(-V, normal), 0.0) * viewMatrix).xyz; float nv = clamp(dot(normal, V), 0.0, 1.0), fr = pow(1.0 - nv, 4.0);
  // 绒毛感：掠射角处的柔光；以及一点自身底光，避免阴影里死黑
  totalEmissiveRadiance += diffuseColor.rgb * (vTa.z * pow(1.0 - nv, 2.5) * 0.30 * vAo + 0.035) * vec3(0.85, 0.95, 1.15);
  // 跟随镜头的柔和补光：对局里很弱，只保证不死黑；大厅与领奖台作正面主光
  totalEmissiveRadiance += diffuseColor.rgb * uKey.w * mix(vec3(0.62, 0.8, 1.25), vec3(1.25, 0.98, 0.74), smoothstep(0.2, 0.5, uKey.w)) * (0.25 + 0.75 * max(dot(normal, uKey.xyz), 0.0)) * (0.3 + 0.7 * vAo) * (1.0 - kidCover * 0.4);
  // 皮肤的次表面暖色
  if (vKind.x < 1.5) totalEmissiveRadiance += diffuseColor.rgb * vec3(0.10, 0.035, 0.015) * (1.0 - kidEye);
  // 玩具光泽：廉价的假环境反射（冷天光 + 一圈暖窗光）；有环境贴图时只作点缀
  float gl = max(vTb.z, kidEye * 0.25) * (1.0 - kidCover);
  if (gl > 0.0) {
    vec3 sky = mix(vec3(0.05, 0.07, 0.13), vec3(0.34, 0.48, 0.85), smoothstep(-0.15, 0.85, wr.y)); float hz = exp(-pow((wr.y - 0.06) * 5.0, 2.0)) * (0.45 + 0.55 * smoothstep(0.0, 0.6, sin(atan(wr.x, wr.z) * 7.0 + 1.0)));
    vec3 env = sky + vec3(1.0, 0.56, 0.24) * hz * 0.85; vec3 f0 = mix(vec3(0.045), diffuseColor.rgb, step(0.5, vTa.y)); totalEmissiveRadiance += env * (f0 + (1.0 - f0) * fr * (1.0 - kidRough * 0.6)) * gl * mix(1.0, 0.5, kidRough) * (0.4 + 0.6 * vAo)
    #ifdef USE_ENVMAP
    * 0.45
    #endif
    ;
  }
  // 重生保护：霜蓝呼吸光；受击瞬间泛白
  float pr = uState.z; if (pr > 0.0) totalEmissiveRadiance += vec3(0.35, 0.72, 1.3) * pr * (0.10 + pow(1.0 - nv, 2.0) * 1.1 + 0.35 * smoothstep(0.86, 1.0, sin(vBind.y * 16.0 - uGlowT * 7.0)));
  totalEmissiveRadiance += vec3(0.75, 0.88, 1.1) * uState.w * (0.25 + fr);
}
`;

let shared = null;
export function sharedTextures() { return shared || (shared = { uDetail: { value: detailTexture() }, uAtlas: { value: faceAtlas() }, uGlowT: { value: 0 }, uKey: { value: new THREE.Vector4(-0.32, 0.47, 0.82, 0.1) } }); }

/** 建一个角色材质；返回 {mat, u}，u 为逐角色 uniform */
export function kidMaterial({ palette, emblem = 0, wrap = 0.42, rim = 0.95, pivot = null, glass = false } = {}) {
  const sh = sharedTextures();
  const u = { uPal: { value: palette }, uFace: { value: new THREE.Vector4(0, 0, 1, 0) }, uState: { value: new THREE.Vector4(0, 1, 0, 0) }, uEmblem: { value: emblem }, uPivot: { value: pivot || new THREE.Vector3() } };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, transparent: glass, depthWrite: !glass });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, sh, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + VERT).replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VMAIN);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + FRAG).replace('#include <color_fragment>', FCOLOR)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kidRough;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vTa.y;')
      .replace('#include <normal_fragment_maps>', FNORMAL).replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + FLIGHT);
    if (glass) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = clamp(0.16 + pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0) * 0.6 + dot(totalEmissiveRadiance, vec3(0.3)), 0.0, 0.92);\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => (glass ? 'kid1g' : 'kid1');
  townMaterial(mat, { snow: 0, wrap, rim, sparkle: 0, lamp: 0.74 });
  return { mat, u };
}

/** 固定色（线性） */
const FIX = { GOLD: '#e9ac3a', COAL: '#1d1a20', WHITE: '#f4f1ea', SNOW: '#eef4fb', RED: '#d3262f', GREEN: '#23744a', ICE: '#9fdcf5', WOOD: '#a5683a', COPPER: '#d2803f', CARROT: '#ee7d2b', CREAM: '#f0dfbd', TINT: '#d8343a', PINK: '#f2a3b6' };
export function makePalette(o) {
  const a = Array.from({ length: PAL_N }, () => new THREE.Color('#ffffff')); for (const k in FIX) a[PAL[k]].set(FIX[k]); for (const k in o) if (PAL[k] !== undefined) a[PAL[k]].set(o[k]); return a;
}
