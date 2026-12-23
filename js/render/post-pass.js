// 全屏三角形小工具：后期、烘焙、脚印贴图共用
import * as THREE from 'three';

const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const cam = new THREE.Camera();
const mesh = new THREE.Mesh(geo); mesh.frustumCulled = false;
const scene = new THREE.Scene(); scene.add(mesh); scene.matrixWorldAutoUpdate = false;

export const FSQ_VERT = 'out vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** 建一个全屏着色材质（GLSL3，输出变量自己声明） */
export function fsMaterial(name, fragmentShader, uniforms = {}, extra = {}) {
  return new THREE.ShaderMaterial({ name, glslVersion: THREE.GLSL3, vertexShader: FSQ_VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, ...extra });
}
/** 画到 target（null 为画布）；layer 用于 3D 贴图分层 */
export function drawPass(renderer, material, target, layer = 0) {
  const shadow = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(target, layer); mesh.material = material; renderer.render(scene, cam);
  renderer.shadowMap.autoUpdate = shadow;
}
export function halfTarget(w, h, extra = {}) {
  return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, ...extra });
}
