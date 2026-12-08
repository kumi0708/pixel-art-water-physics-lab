// 平面反射：メインカメラを基準水面で鏡映した反射カメラで、水面以外を反射用 RenderTarget に描く
import * as THREE from 'three';
import type { SceneUniforms } from '../rendering/SceneUniforms';
import type { WaterUniforms } from './WaterMaterial';

export class ReflectionRenderer {
  readonly target: THREE.WebGLRenderTarget;
  private orthoCam = new THREE.OrthographicCamera();
  private perspCam = new THREE.PerspectiveCamera();
  /** 基準水面の高さ（海面）。高い位置の池では近似になる */
  planeHeight = 0;
  private tmpPos = new THREE.Vector3();
  private tmpTarget = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private tmpUp = new THREE.Vector3();
  private clearColor = new THREE.Color();

  constructor(width: number, height: number) {
    this.target = new THREE.WebGLRenderTarget(width, height, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      generateMipmaps: false,
      depthBuffer: true,
      samples: 0,
      colorSpace: THREE.NoColorSpace,
    });
  }

  setSize(width: number, height: number): void {
    this.target.setSize(width, height);
  }

  /** 鏡映カメラを用意し、隠すべきもの（水面・デバッグ表示）を外して描画する */
  render(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    hidden: THREE.Object3D[],
    shared: SceneUniforms,
    water: WaterUniforms,
  ): void {
    const h = this.planeHeight;
    let refl: THREE.Camera;
    camera.updateMatrixWorld();
    camera.getWorldPosition(this.tmpPos);
    camera.getWorldDirection(this.tmpDir);
    this.tmpUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
    // 位置・注視点・上方向を水面で鏡映
    const pos = this.tmpPos.clone();
    pos.y = 2 * h - pos.y;
    this.tmpTarget.copy(this.tmpPos).add(this.tmpDir);
    this.tmpTarget.y = 2 * h - this.tmpTarget.y;
    const up = this.tmpUp.clone();
    up.y = -up.y;
    if ((camera as THREE.OrthographicCamera).isOrthographicCamera) {
      const src = camera as THREE.OrthographicCamera;
      const c = this.orthoCam;
      c.left = src.left;
      c.right = src.right;
      c.top = src.top;
      c.bottom = src.bottom;
      c.near = src.near;
      c.far = src.far;
      c.zoom = src.zoom;
      c.updateProjectionMatrix();
      refl = c;
    } else {
      const src = camera as THREE.PerspectiveCamera;
      const c = this.perspCam;
      c.fov = src.fov;
      c.aspect = src.aspect;
      c.near = src.near;
      c.far = src.far;
      c.updateProjectionMatrix();
      refl = c;
    }
    refl.position.copy(pos);
    refl.up.copy(up);
    refl.lookAt(this.tmpTarget);
    refl.updateMatrixWorld();

    const prevVisible = hidden.map((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    const prevTarget = renderer.getRenderTarget();
    renderer.getClearColor(this.clearColor);
    const prevAlpha = renderer.getClearAlpha();
    shared.uClip.value.set(1, h);
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, true, false);
    renderer.render(scene, refl);
    shared.uClip.value.set(0, h);
    renderer.setClearColor(this.clearColor, prevAlpha);
    renderer.setRenderTarget(prevTarget);
    hidden.forEach((o, i) => (o.visible = prevVisible[i]));

    water.uReflTex.value = this.target.texture;
    water.uReflMatrix.value.multiplyMatrices(refl.projectionMatrix, refl.matrixWorldInverse);
    water.uReflHeight.value = h;
    water.uReflRes.value.set(this.target.width, this.target.height);
  }

  dispose(): void {
    this.target.dispose();
  }
}
