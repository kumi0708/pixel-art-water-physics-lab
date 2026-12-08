// 固定タイムステップ用の Accumulator。描画フレームレートと物理ステップを切り離す。

export class SimulationClock {
  /** 物理ステップ幅 [s] */
  dt: number;
  /** 1 フレームで実行する最大ステップ数 */
  maxStepsPerFrame: number;
  /** シミュレーション速度倍率 */
  speed = 1;
  /** 処理しきれず破棄した時間の累計 [s] */
  droppedTime = 0;
  /** 直近フレームでステップ数が上限に達したか */
  saturated = false;
  private accumulator = 0;
  /** 1 フレームの経過時間の上限（タブ復帰時などの巨大な dt を無視する） */
  static readonly MAX_FRAME_DT = 0.1;

  constructor(dt: number, maxStepsPerFrame: number) {
    this.dt = dt;
    this.maxStepsPerFrame = maxStepsPerFrame;
  }

  /** 経過時間を加え、このフレームで実行すべき物理ステップ数を返す */
  advance(frameDt: number): number {
    const clamped = Math.min(Math.max(frameDt, 0), SimulationClock.MAX_FRAME_DT);
    this.accumulator += clamped * this.speed;
    let steps = Math.floor(this.accumulator / this.dt);
    this.saturated = false;
    if (steps > this.maxStepsPerFrame) {
      // 上限を超えた分は破棄し、Accumulator を 1 ステップ未満に切り詰める（無制限に溜めない）
      const excess = this.accumulator - this.maxStepsPerFrame * this.dt;
      steps = this.maxStepsPerFrame;
      this.accumulator = Math.min(excess, this.dt * 0.999);
      this.droppedTime += excess - this.accumulator;
      this.saturated = true;
    } else {
      this.accumulator -= steps * this.dt;
    }
    return steps;
  }

  /** 補間用：次のステップまでの割合 */
  get alpha(): number {
    return this.accumulator / this.dt;
  }

  reset(): void {
    this.accumulator = 0;
    this.droppedTime = 0;
    this.saturated = false;
  }
}

/** 描画フレームの時間計測 */
export class FrameTimer {
  private last = -1;

  tick(nowMs: number): number {
    if (this.last < 0) {
      this.last = nowMs;
      return 0;
    }
    const dt = (nowMs - this.last) / 1000;
    this.last = nowMs;
    return dt;
  }

  reset(): void {
    this.last = -1;
  }
}
