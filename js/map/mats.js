// 小镇材质：一张“图层贴图阵列”供全部静态几何共用（所以每个区块只有一次绘制），外加松枝镂空材质。
import * as THREE from 'three';
import { townMaterial, TOWN } from '../render/shading.js';

const BASE = new URL('../../assets/town/', import.meta.url);
const image = (n) => new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => ok(i); i.onerror = () => no(new Error('小镇贴图载入失败：' + n)); i.src = new URL(n, BASE).href; });
const pause = () => new Promise((r) => setTimeout(r, 0));

/** 从拼图里逐格取像素（上下翻转成 v 向上） */
function tiles(img, cols, S) {
  const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }), W = img.naturalWidth / cols; g.imageSmoothingQuality = 'high';
  return (i) => { g.setTransform(1, 0, 0, -1, 0, S); g.drawImage(img, (i % cols) * W, Math.floor(i / cols) * W, W, W, 0, 0, S, S); return g.getImageData(0, 0, S, S).data; };
}
function arrayTex(data, S, n, srgb, aniso) {
  const t = new THREE.DataArrayTexture(data, S, S, n); t.format = THREE.RGBAFormat; t.type = THREE.UnsignedByteType; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = aniso; t.needsUpdate = true; return t;
}

export const ALB = 24, NRM = 16;
export async function loadTextures(quality, progress) {
  const S = quality === 'low' ? 256 : 512, an = quality === 'high' ? 8 : quality === 'medium' ? 4 : 2;
  const [a, x, y, r, f, fa] = await Promise.all(['albedo.webp', 'nx.webp', 'ny.webp', 'rough.webp', 'frond.webp', 'frond_a.webp'].map(image)); progress(0.3);
  const L = S * S * 4, A = new Uint8Array(L * ALB), N = new Uint8Array(L * NRM); let get = tiles(a, 4, S);
  for (let i = 0; i < ALB; i++) { A.set(get(i), i * L); if (i % 8 === 7) await pause(); } progress(0.6);
  const gs = [tiles(x, 4, S), tiles(y, 4, S), tiles(r, 4, S)];
  for (let i = 0; i < NRM; i++) { for (let k = 0; k < 3; k++) { const d = gs[k](i), o = i * L; for (let p = 0; p < L; p += 4) N[o + p + k] = d[p]; } if (i % 6 === 5) await pause(); } progress(1);
  const tex = (im, srgb) => { const t = new THREE.Texture(im); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = an; t.needsUpdate = true; return t; };
  return { alb: arrayTex(A, S, ALB, true, an), nrm: arrayTex(N, S, NRM, false, Math.min(an, 4)), frond: tex(f, true), frondA: tex(fa, false) };
}

const VERT_PARS = '#include <common>\nattribute vec4 aCol; attribute vec4 aMat; varying vec2 vTUv; varying vec4 vTC; varying vec3 vTE; flat varying float vTL;\n';
const VERT = '#include <begin_vertex>\n vTUv = uv; vTC = aCol; vTL = aMat.x; vTE = vec3(aMat.y / 32.0, aMat.z / 255.0, aMat.w / 255.0);\n';
const FRAG_PARS = '#include <common>\nvarying vec2 vTUv; varying vec4 vTC; varying vec3 vTE; flat varying float vTL;\n';
/** 让积雪量变成逐顶点：在 townMaterial 注入之后再改写它的雪量门限 */
function perVertexSnow(mat) {
  const prev = mat.onBeforeCompile; mat.onBeforeCompile = function (s, r) { prev.call(this, s, r); s.fragmentShader = s.fragmentShader.replace('mix(1.08, 0.3, uTownP.x)', '(vTE.y < 0.01 ? 9.0 : mix(1.08, 0.3, uTownP.x * vTE.y))'); };
}

/** 全镇静态几何共用的材质 */
export function makeTownMat(T) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 1 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uAlb = { value: T.alb }; s.uniforms.uNrm = { value: T.nrm }; s.uniforms.uTime2 = TOWN.uTownTime;
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_PARS).replace('#include <begin_vertex>', VERT);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_PARS + 'uniform mediump sampler2DArray uAlb; uniform mediump sampler2DArray uNrm; uniform float uTime2;\n')
      .replace('#include <map_fragment>', `
        float tBase = step(vTL, 15.5); vec3 tCol = vTC.rgb * vTC.rgb; vec4 tAlb0 = texture(uAlb, vec3(vTUv, vTL)); vec3 tNr = tBase > 0.5 ? texture(uNrm, vec3(vTUv, vTL)).xyz : vec3(0.5, 0.5, 0.42);
        vec3 tSurf = tAlb0.rgb * tCol * mix(1.0, 1.613, tBase); diffuseColor.rgb = tSurf * vTC.a;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(tNr.z, 0.08, 1.0);')
      .replace('#include <normal_fragment_maps>', `
        if (tBase > 0.5) {
          vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 st0 = dFdx(vTUv), st1 = dFdy(vTUv);
          vec3 q1p = cross(q1, normal), q0p = cross(normal, q0), tT = q1p * st0.x + q0p * st1.x, tB = q1p * st0.y + q0p * st1.y; float tD = max(dot(tT, tT), dot(tB, tB)), tK = tD == 0.0 ? 0.0 : inversesqrt(tD);
          vec2 tXY = (tNr.xy * 2.0 - 1.0) * 1.15; normal = normalize(tT * tK * tXY.x + tB * tK * tXY.y + normal);
        }`)
      .replace('#include <emissivemap_fragment>', 'if (vTE.x > 0.0) totalEmissiveRadiance += tSurf * vTE.x * (vTE.z > 0.0 ? 0.70 + 0.30 * sin(uTime2 * (1.1 + 2.6 * vTE.z) + vTE.z * 190.0) : 1.0);\n#include <emissivemap_fragment>');
  };
  m.customProgramCacheKey = () => 'townmega1';
  townMaterial(m, { snow: 1, sparkle: 1 }); perVertexSnow(m); return m;
}

/** 松枝：镂空双面卡片 */
export function makeFrondMat(T) {
  const m = new THREE.MeshStandardMaterial({ map: T.frond, alphaMap: T.frondA, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.82, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_PARS).replace('#include <begin_vertex>', VERT);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', FRAG_PARS)
      .replace('#include <alphamap_fragment>', '#include <alphamap_fragment>\n vec2 tTx = vTUv * 512.0; vec2 tDx = dFdx(tTx), tDy = dFdy(tTx); diffuseColor.a *= 1.0 + 0.28 * max(0.0, 0.5 * log2(max(dot(tDx, tDx), dot(tDy, tDy)) + 1e-4)); diffuseColor.rgb *= vTC.rgb * vTC.rgb * vTC.a * 2.4;');
  };
  m.customProgramCacheKey = () => 'townfrond1';
  townMaterial(m, { snow: 1, wrap: 0.5, sparkle: 0.7 }); perVertexSnow(m); return m;
}
