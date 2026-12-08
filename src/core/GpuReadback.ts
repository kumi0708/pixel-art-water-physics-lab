// GPU → CPU の非同期読み戻し（PBO + fenceSync）。毎フレームではなく低頻度でのみ使う。
import type * as THREE from 'three';

export class GpuReadback {
  private renderer: THREE.WebGLRenderer;
  private buffers = new Map<string, Float32Array>();
  private pending = false;
  private failed = false;
  lastError = '';

  constructor(renderer: THREE.WebGLRenderer) {
    this.renderer = renderer;
  }

  get busy(): boolean {
    return this.pending;
  }

  get available(): boolean {
    return !this.failed;
  }

  /** バッファはキーごとに再利用する（毎回 TypedArray を生成しない） */
  private buffer(key: string, size: number): Float32Array {
    let b = this.buffers.get(key);
    if (!b || b.length !== size) {
      b = new Float32Array(size);
      this.buffers.set(key, b);
    }
    return b;
  }

  /**
   * 複数の RenderTarget を同じ時点で読み戻す。読み戻し中に呼ばれた場合は null を返す。
   * 返す配列は内部バッファなので、次の読み戻しまでに使い終えること。
   */
  async read(targets: { key: string; target: THREE.WebGLRenderTarget }[]): Promise<Map<string, Float32Array> | null> {
    if (this.pending || this.failed) return null;
    this.pending = true;
    try {
      const jobs = targets.map(({ key, target }) => {
        const buf = this.buffer(key, target.width * target.height * 4);
        return this.renderer
          .readRenderTargetPixelsAsync(target, 0, 0, target.width, target.height, buf)
          .then(() => [key, buf] as const);
      });
      const results = await Promise.all(jobs);
      return new Map(results);
    } catch (e) {
      this.failed = true;
      this.lastError = e instanceof Error ? e.message : String(e);
      console.warn('GPU 読み戻しに失敗しました', e);
      return null;
    } finally {
      this.pending = false;
    }
  }

  dispose(): void {
    this.buffers.clear();
  }
}
