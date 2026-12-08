// フレーム時間・物理ステップ数の計測と、性能不足時の自動品質低下の判定

export class PerformanceMonitor {
  fps = 0;
  frameMs = 0;
  /** 直近 1 秒の物理ステップ数（= 実効の物理更新レート Hz） */
  physicsHz = 0;
  stepsLastFrame = 0;
  private frames = 0;
  private steps = 0;
  private acc = 0;
  private slowTime = 0;
  /** 自動品質低下を判定してから次の判定までの猶予 */
  private cooldown = 4;

  /** フレームごとに呼ぶ */
  frame(dt: number, steps: number): void {
    this.frames++;
    this.steps += steps;
    this.stepsLastFrame = steps;
    this.acc += dt;
    this.frameMs = this.frameMs * 0.9 + dt * 1000 * 0.1;
    if (this.acc >= 0.5) {
      this.fps = this.frames / this.acc;
      this.physicsHz = this.steps / this.acc;
      this.frames = 0;
      this.steps = 0;
      this.acc = 0;
    }
  }

  /**
   * 性能不足が続いたら true（1 回だけ返す）。
   * simulationSaturated：1 フレームの最大ステップ数に達して時間を捨てている
   */
  shouldDegrade(dt: number, simulationSaturated: boolean): boolean {
    this.cooldown -= dt;
    // 1 フレームが 0.25 秒を超えるのは GPU 負荷ではなく、タブ非表示やウィンドウが隠れたことによる
    // ブラウザの rAF 間引きとみなし、品質低下の判定に数えない
    if (dt > 0.25 || (typeof document !== 'undefined' && document.hidden)) {
      this.slowTime = 0;
      return false;
    }
    const slow = this.fps > 0 && (this.fps < 28 || simulationSaturated);
    this.slowTime = slow ? this.slowTime + dt : Math.max(0, this.slowTime - dt * 2);
    if (this.cooldown <= 0 && this.slowTime > 3) {
      this.slowTime = 0;
      this.cooldown = 6;
      return true;
    }
    return false;
  }

  resetDegradeTimer(): void {
    this.slowTime = 0;
    this.cooldown = 4;
  }
}
