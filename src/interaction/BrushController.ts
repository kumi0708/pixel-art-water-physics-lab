// ブラシ操作：画面座標 → ワールド座標（WorldPicking）→ GPU シミュレーションへの入力
import type * as THREE from 'three';
import type { Settings } from '../app/Settings';
import type { WaterSimulation } from '../simulation/WaterSimulation';
import { TERRAIN_BRUSH_MODE } from '../terrain/TerrainBrushPass';
import type { PointerTarget } from './InputController';

export class BrushController implements PointerTarget {
  /** キャンバス上の CSS 座標 → ワールド座標（null は地形の外） */
  private readonly toWorld: (x: number, y: number) => THREE.Vector3 | null;
  private readonly settings: Settings;
  active = false;
  private pointer: { x: number; y: number } | null = null;
  private hoverPointer: { x: number; y: number } | null = null;
  /** 現在のブラシ位置（表示用） */
  position: THREE.Vector3 | null = null;
  private justPressed = false;
  private waveTimer = 0;

  constructor(settings: Settings, toWorld: (x: number, y: number) => THREE.Vector3 | null) {
    this.settings = settings;
    this.toWorld = toWorld;
  }

  brushStart(x: number, y: number): void {
    this.active = true;
    this.justPressed = true;
    this.pointer = { x, y };
  }

  brushMove(x: number, y: number): void {
    this.pointer = { x, y };
    this.hoverPointer = { x, y };
  }

  brushEnd(): void {
    this.active = false;
    this.pointer = null;
  }

  hover(x: number, y: number | null): void {
    this.hoverPointer = y === null ? null : { x, y };
  }

  get hardness(): number {
    return Math.min(0.95, Math.max(0, 1 - this.settings.brush.falloff));
  }

  /** フレームごとに呼ぶ。カメラ更新後に実行すること */
  update(sim: WaterSimulation, frameDt: number, simulating: boolean): void {
    const b = this.settings.brush;
    const p = this.pointer ?? this.hoverPointer;
    this.position = p ? this.toWorld(p.x, p.y) : null;
    sim.clearBrushWater();
    if (!this.active || !this.position) {
      this.justPressed = false;
      return;
    }
    const { x, z } = this.position;
    const strength = Math.max(0, Math.min(1, b.strength));
    const dt = Math.min(frameDt, 0.05);
    switch (b.mode) {
      case 'addWater':
        sim.setBrushWater(x, z, b.radius, this.settings.water.waterSourceStrength * strength, this.hardness);
        break;
      case 'removeWater':
        sim.setBrushWater(x, z, b.radius, -this.settings.water.waterSourceStrength * strength * 2, this.hardness);
        break;
      case 'raiseTerrain':
        sim.applyTerrainBrush(TERRAIN_BRUSH_MODE.raise, x, z, b.radius, strength * 0.8 * dt, this.hardness);
        break;
      case 'lowerTerrain':
        sim.applyTerrainBrush(TERRAIN_BRUSH_MODE.lower, x, z, b.radius, strength * 0.8 * dt, this.hardness);
        break;
      case 'smoothTerrain':
        sim.applyTerrainBrush(TERRAIN_BRUSH_MODE.smooth, x, z, b.radius, strength * dt, this.hardness);
        break;
      case 'addRock':
        sim.applyTerrainBrush(TERRAIN_BRUSH_MODE.rock, x, z, b.radius, strength * 0.6 * dt, this.hardness);
        break;
      case 'generateWave':
        // 押した瞬間と、押し続けている間は 0.6 秒ごとに水の盛り上がりを加える
        this.waveTimer -= frameDt;
        if ((this.justPressed || this.waveTimer <= 0) && simulating) {
          sim.addImpulse(x, z, b.radius, 0.15 + 0.6 * strength);
          this.waveTimer = 0.6;
        }
        break;
    }
    this.justPressed = false;
  }
}
