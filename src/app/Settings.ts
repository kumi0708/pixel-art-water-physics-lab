// UI から変更できる設定値。各モジュールはこのオブジェクトを参照して毎フレーム値を読む。
import type { QualityName } from './Config';

export type BrushMode =
  | 'addWater'
  | 'removeWater'
  | 'raiseTerrain'
  | 'lowerTerrain'
  | 'smoothTerrain'
  | 'addRock'
  | 'generateWave';

export type CameraMode = 'isometric' | 'topDown' | 'perspective' | 'freeOrbit';

export type DebugView =
  | 'final'
  | 'waterDepth'
  | 'surfaceHeight'
  | 'terrainHeight'
  | 'flowVelocity'
  | 'flowDirection'
  | 'foam'
  | 'sediment'
  | 'erosion'
  | 'deposition'
  | 'bedrock';

export type PresetName = 'beach' | 'river' | 'damBreak' | 'mountain' | 'island' | 'sandbox' | 'erosionCanyon';

export type WaterStyle = 'banded' | 'smooth';
export type TimeOfDay = 'morning' | 'noon' | 'sunset' | 'night';

export type TouchMode = 'brush' | 'camera';

/** 物理シミュレーションに渡すパラメーター（GPU と CPU 参照実装で共通） */
export interface SimParams {
  gravity: number;
  friction: number;
  waveHeight: number; // 振幅 [m]
  waveFrequency: number; // [Hz]
  waveDirectionOffset: number; // プリセットの基準方向からのずれ [deg]
  riverFlow: number; // 河川流入の倍率
  riverSediment: number; // 河川水の土砂濃度（水量比）
  foamStrength: number;
  foamDecay: number; // [s]
  erosionEnabled: boolean;
  erosionStrength: number; // 取り込み速度 Ke [1/s]
  depositionStrength: number; // 沈降速度 Kd [1/s]
  sedimentCapacity: number; // Kc
  erosionThreshold: number; // 移動限界流速 [m/s]
  bedrockResistance: number; // 岩盤は砂の何倍削れにくいか
  slumpRate: number; // 崩落速度 [1/s]
  morphFactor: number;
}

export interface Settings {
  simulation: {
    playing: boolean;
    speed: number;
    grid: number;
    substeps: number;
    maxStepsPerFrame: number;
    quality: QualityName;
    autoQuality: boolean;
  };
  sim: SimParams;
  water: {
    waterSourceStrength: number; // ブラシで注ぐ水の最大速度 [m/s]
  };
  terrain: {
    preset: PresetName;
    seed: number;
    beachSlope: number;
    roughness: number;
  };
  brush: {
    mode: BrushMode;
    radius: number; // [m]
    strength: number; // 0..1
    falloff: number; // 0..1（0: 硬い縁、1: なだらか）
  };
  rendering: {
    resolutionHeight: number; // 0 = native
    cameraMode: CameraMode;
    timeOfDay: TimeOfDay;
    reflection: boolean;
    transparency: number; // 0..1
    quantization: number; // 0 = off、それ以外はチャンネルあたりの階調数
    dithering: boolean;
    showGrid: boolean;
    wireframe: boolean;
    waterStyle: WaterStyle;
    touchMode: TouchMode;
  };
  debug: {
    view: DebugView;
    stats: boolean;
    readbackInterval: number; // [s]
  };
}

export function createDefaultSimParams(): SimParams {
  return {
    gravity: 9.81,
    friction: 0.5,
    waveHeight: 0.35,
    waveFrequency: 1 / 4.2,
    waveDirectionOffset: 0,
    riverFlow: 1.0,
    riverSediment: 0.0025,
    foamStrength: 1.0,
    foamDecay: 2.6,
    erosionEnabled: true,
    erosionStrength: 1.6,
    depositionStrength: 1.1,
    sedimentCapacity: 0.02,
    erosionThreshold: 0.3,
    bedrockResistance: 2000,
    slumpRate: 0.8,
    morphFactor: 12,
  };
}

export function createDefaultSettings(): Settings {
  return {
    simulation: {
      playing: true,
      speed: 1,
      grid: 192,
      substeps: 4,
      maxStepsPerFrame: 16,
      quality: 'high',
      autoQuality: true,
    },
    sim: createDefaultSimParams(),
    water: { waterSourceStrength: 2.0 },
    terrain: { preset: 'beach', seed: 7, beachSlope: 1.0, roughness: 1.0 },
    brush: { mode: 'addWater', radius: 1.6, strength: 0.6, falloff: 0.5 },
    rendering: {
      resolutionHeight: 360,
      cameraMode: 'isometric',
      timeOfDay: 'sunset',
      reflection: true,
      transparency: 0.85,
      quantization: 0,
      dithering: false,
      showGrid: false,
      wireframe: false,
      waterStyle: 'banded',
      touchMode: 'brush',
    },
    debug: { view: 'final', stats: true, readbackInterval: 1.0 },
  };
}
