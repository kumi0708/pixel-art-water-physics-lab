// WebGLRenderer の生成と WebGL2 機能検査（浮動小数点 RenderTarget の可否を実際に確かめる）
import * as THREE from 'three';
import { createStateTarget } from '../simulation/PingPongTarget';

export interface GpuCapabilities {
  webgl2: boolean;
  /** 物理状態テクスチャに使う型 */
  stateType: THREE.TextureDataType;
  stateTypeName: 'Float32' | 'HalfFloat';
  extensions: Record<string, boolean>;
  floatFramebufferComplete: boolean;
  halfFloatFramebufferComplete: boolean;
  floatPrecisionOk: boolean;
  maxTextureSize: number;
  gpuName: string;
  warnings: string[];
}

const EXTENSIONS = [
  'EXT_color_buffer_float',
  'EXT_color_buffer_half_float',
  'OES_texture_float_linear',
  'EXT_float_blend',
  'WEBGL_debug_renderer_info',
];

export function createRenderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer {
  // ピクセルアートのため MSAA は無効。色はシェーダー内で sRGB 表示値として扱うので色管理も無効化する
  THREE.ColorManagement.enabled = false;
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    depth: true,
    stencil: false,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: false,
  });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setPixelRatio(1);
  return renderer;
}

/** フレームバッファの完全性を GL に直接問い合わせる */
function isFramebufferComplete(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget): boolean {
  const gl = renderer.getContext();
  renderer.initRenderTarget(target);
  const props = renderer.properties.get(target) as { __webglFramebuffer?: WebGLFramebuffer };
  const fb = props.__webglFramebuffer;
  if (!fb) return false;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
  // three.js の状態キャッシュは null を指しているので、GL 側も null に戻す
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  return status === gl.FRAMEBUFFER_COMPLETE;
}

/** 実際に小さな値を書いて読み戻し、Float32 の精度が保たれるか確認する（初期化時に 1 回だけ） */
function testFloatPrecision(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget): boolean {
  const material = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: `in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: `precision highp float; out vec4 o; void main() { o = vec4(1.0001234, -0.0000123, 123.4567, 0.5); }`,
    depthTest: false,
    depthWrite: false,
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);
  const camera = new THREE.Camera();
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.render(scene, camera);
  const buf = new Float32Array(4 * target.width * target.height);
  let ok = false;
  try {
    renderer.readRenderTargetPixels(target, 0, 0, target.width, target.height, buf);
    ok = Math.abs(buf[0] - 1.0001234) < 1e-6 && Math.abs(buf[1] + 0.0000123) < 1e-9 && Math.abs(buf[2] - 123.4567) < 1e-4;
  } catch {
    ok = false;
  }
  renderer.setRenderTarget(prev);
  material.dispose();
  geometry.dispose();
  return ok;
}

export function detectCapabilities(renderer: THREE.WebGLRenderer): GpuCapabilities {
  const gl = renderer.getContext();
  const webgl2 = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const extensions: Record<string, boolean> = {};
  for (const name of EXTENSIONS) extensions[name] = !!gl.getExtension(name);
  const warnings: string[] = [];

  let gpuName = 'unknown';
  if (extensions.WEBGL_debug_renderer_info) {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    if (ext) gpuName = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL));
  } else {
    gpuName = String(gl.getParameter(gl.RENDERER));
  }

  const floatTarget = createStateTarget(4, 4, THREE.FloatType);
  const floatFramebufferComplete = extensions.EXT_color_buffer_float && isFramebufferComplete(renderer, floatTarget);
  const floatPrecisionOk = floatFramebufferComplete && testFloatPrecision(renderer, floatTarget);
  floatTarget.dispose();

  const halfTarget = createStateTarget(4, 4, THREE.HalfFloatType);
  const halfFloatFramebufferComplete =
    (extensions.EXT_color_buffer_float || extensions.EXT_color_buffer_half_float) && isFramebufferComplete(renderer, halfTarget);
  halfTarget.dispose();

  let stateType: THREE.TextureDataType = THREE.FloatType;
  let stateTypeName: 'Float32' | 'HalfFloat' = 'Float32';
  if (!floatPrecisionOk) {
    if (halfFloatFramebufferComplete) {
      stateType = THREE.HalfFloatType;
      stateTypeName = 'HalfFloat';
      warnings.push('Float32 の RenderTarget が使えないため HalfFloat で計算します。微小な波の消失・水量誤差が増える可能性があります。');
    } else {
      warnings.push('浮動小数点の RenderTarget に対応していません。シミュレーションは正しく動作しません。');
    }
  }
  if (!webgl2) warnings.push('WebGL2 が利用できません。');

  return {
    webgl2,
    stateType,
    stateTypeName,
    extensions,
    floatFramebufferComplete,
    halfFloatFramebufferComplete,
    floatPrecisionOk,
    maxTextureSize: gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
    gpuName,
    warnings,
  };
}
