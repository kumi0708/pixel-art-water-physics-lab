// 読み込み用と書き込み用の 2 枚の状態テクスチャ（同一テクスチャを同じパスで読み書きしないため）
import * as THREE from 'three';

/** 物理状態用の RenderTarget（色としては扱わない） */
export function createStateTarget(width: number, height: number, type: THREE.TextureDataType): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(width, height, {
    type,
    format: THREE.RGBAFormat,
    minFilter: THREE.NearestFilter,
    magFilter: THREE.NearestFilter,
    wrapS: THREE.ClampToEdgeWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
    generateMipmaps: false,
    depthBuffer: false,
    stencilBuffer: false,
    colorSpace: THREE.NoColorSpace,
    samples: 0,
  });
  target.texture.name = 'state';
  return target;
}

export class PingPongTarget {
  read: THREE.WebGLRenderTarget;
  write: THREE.WebGLRenderTarget;
  readonly name: string;

  constructor(name: string, width: number, height: number, type: THREE.TextureDataType) {
    this.name = name;
    this.read = createStateTarget(width, height, type);
    this.write = createStateTarget(width, height, type);
    this.read.texture.name = `${name}A`;
    this.write.texture.name = `${name}B`;
  }

  /** 書き込みが終わったら呼ぶ：新しい状態が read になる */
  swap(): void {
    const t = this.read;
    this.read = this.write;
    this.write = t;
  }

  get texture(): THREE.Texture {
    return this.read.texture;
  }

  dispose(): void {
    this.read.dispose();
    this.write.dispose();
  }
}
