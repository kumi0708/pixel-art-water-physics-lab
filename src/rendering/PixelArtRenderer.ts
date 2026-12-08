// 低解像度 RenderTarget に 3D シーンを描き、Nearest Neighbor の整数倍で画面に拡大する
import * as THREE from 'three';
import vert from '../shaders/postprocess/pixel.vert?raw';
import frag from '../shaders/postprocess/pixel.frag?raw';
import type { TimeOfDayLook } from './TimeOfDay';

export interface PixelLayout {
  /** 低解像度の描画サイズ */
  width: number;
  height: number;
  /** 拡大倍率（整数） */
  scale: number;
  /** キャンバス上の描画領域（物理ピクセル、左下原点） */
  viewport: { x: number; y: number; w: number; h: number };
}

/**
 * 物理ピクセルのキャンバスサイズと目標の縦解像度から、整数倍で画面を満たす低解像度サイズを決める。
 * targetHeight = 0 はネイティブ解像度。画素は常に正方形（アスペクト比を維持）。
 */
export function computePixelLayout(canvasW: number, canvasH: number, targetHeight: number): PixelLayout {
  const cw = Math.max(1, Math.floor(canvasW));
  const ch = Math.max(1, Math.floor(canvasH));
  const scale = targetHeight <= 0 ? 1 : Math.max(1, Math.round(ch / targetHeight));
  const width = Math.max(1, Math.floor(cw / scale));
  const height = Math.max(1, Math.floor(ch / scale));
  const w = width * scale;
  const h = height * scale;
  return { width, height, scale, viewport: { x: Math.floor((cw - w) / 2), y: Math.floor((ch - h) / 2), w, h } };
}

export class PixelArtRenderer {
  readonly target: THREE.WebGLRenderTarget;
  layout: PixelLayout = computePixelLayout(640, 360, 360);
  /** 透明（alpha 0）で消去し、何も描かれなかった画素には最終パスで空を描く */
  readonly clearColor = new THREE.Color(0, 0, 0);
  private readonly postScene = new THREE.Scene();
  private readonly postCamera = new THREE.Camera();
  private readonly postMaterial: THREE.ShaderMaterial;
  private readonly letterbox = new THREE.Color(0.1, 0.12, 0.13);

  constructor() {
    this.target = new THREE.WebGLRenderTarget(640, 360, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
      samples: 0, // MSAA 無効
      colorSpace: THREE.NoColorSpace,
    });
    this.postMaterial = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      uniforms: {
        uScene: { value: this.target.texture },
        uLowRes: { value: new THREE.Vector2(640, 360) },
        uLevels: { value: 0 },
        uDither: { value: 0 },
        uTime: { value: 0 },
        uSkyOffset: { value: 0 },
        uSkyTop: { value: new THREE.Color() },
        uSkyHorizon: { value: new THREE.Color() },
        uCloud: { value: new THREE.Color() },
        uSunDisc: { value: new THREE.Color() },
        uSunScreen: { value: new THREE.Vector2(0.8, 0.6) },
        uStars: { value: 0 },
        uGradeLit: { value: new THREE.Color(1, 1, 1) },
        uGradeShade: { value: new THREE.Color(1, 1, 1) },
        uGradeOn: { value: 1 },
      },
      depthTest: false,
      depthWrite: false,
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const quad = new THREE.Mesh(geo, this.postMaterial);
    quad.frustumCulled = false;
    this.postScene.add(quad);
  }

  resize(canvasW: number, canvasH: number, targetHeight: number): boolean {
    const next = computePixelLayout(canvasW, canvasH, targetHeight);
    const changed = next.width !== this.layout.width || next.height !== this.layout.height || next.scale !== this.layout.scale || next.viewport.x !== this.layout.viewport.x;
    this.layout = next;
    if (this.target.width !== next.width || this.target.height !== next.height) this.target.setSize(next.width, next.height);
    (this.postMaterial.uniforms.uLowRes.value as THREE.Vector2).set(next.width, next.height);
    return changed;
  }

  setColorOptions(levels: number, dithering: boolean): void {
    this.postMaterial.uniforms.uLevels.value = levels;
    this.postMaterial.uniforms.uDither.value = dithering ? 1 : 0;
  }

  /** 時間帯の空と色調を設定する（grade = false ならデバッグ表示用に色調を掛けない） */
  setLook(look: TimeOfDayLook, time: number, cameraYaw: number, grade: boolean): void {
    const u = this.postMaterial.uniforms;
    u.uTime.value = time;
    u.uSkyOffset.value = cameraYaw / (Math.PI * 2);
    (u.uSkyTop.value as THREE.Color).copy(look.skyTop);
    (u.uSkyHorizon.value as THREE.Color).copy(look.skyHorizon);
    (u.uCloud.value as THREE.Color).copy(look.cloud);
    (u.uSunDisc.value as THREE.Color).copy(look.sunDisc);
    (u.uSunScreen.value as THREE.Vector2).copy(look.sunScreen);
    u.uStars.value = look.stars;
    (u.uGradeLit.value as THREE.Color).copy(look.gradeLit);
    (u.uGradeShade.value as THREE.Color).copy(look.gradeShade);
    u.uGradeOn.value = grade ? 1 : 0;
  }

  /** シーンを低解像度で描き、画面へ拡大する */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(this.clearColor, 0);
    renderer.clear(true, true, false);
    renderer.render(scene, camera);

    renderer.setRenderTarget(null);
    renderer.setClearColor(this.letterbox, 1);
    renderer.setViewport(0, 0, renderer.domElement.width, renderer.domElement.height);
    renderer.clear(true, true, false);
    const v = this.layout.viewport;
    renderer.setViewport(v.x, v.y, v.w, v.h);
    renderer.render(this.postScene, this.postCamera);
    renderer.setViewport(0, 0, renderer.domElement.width, renderer.domElement.height);
  }

  dispose(): void {
    this.target.dispose();
    this.postMaterial.dispose();
  }
}
