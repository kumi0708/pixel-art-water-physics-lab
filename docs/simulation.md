# シミュレーションモデル

GLSL（`src/shaders/simulation/*.glsl`）と CPU 参照実装（`src/simulation/cpu/CpuReferenceSim.ts`）は同じ式を実装している。どちらかを変えたら必ず両方を直すこと。

## 記号・グリッド

- グリッド `N×N`、ワールド `W = 38.4 m`、セル幅 `L = W/N`（192 なら 0.2 m）、セル面積 `A = L²`
- セル `(i, j)` の中心は `x = (i+0.5)L`, `z = (j+0.5)L`。テクスチャの texel `(i, j)` に対応
- 方向：北 N = −Z（j−1）、東 E = +X（i+1）、南 S = +Z（j+1）、西 W = −X（i−1）
- `b` 地表高、`r` 岩盤高、`d` 水深、`h = b + d` 水面高、`f = (fN, fE, fS, fW)` 流出流量 [m³/s]
- 物理ステップ `Δt = 1 / (60 × substeps)`（既定 substeps=4 → 1/240 s）

## 1. 流量（Virtual Pipes, Mei et al. 2007 を基に修正）

```
hf_k  = max(0, max(h0, h_k) − max(b0, b_k))          パイプ断面の高さ（高い方の河床の上の水）
f_k  ← f_k · max(0, 1 − Δt · friction · (0.15 + 2/(1 + 25 d0)))   底面摩擦（薄い水ほど強い）
f_k  ← f_k + Δt · g · hf_k · (h0 − h_k)               g·(断面積 hf·L)·(Δh/L)
f_k  ← max(f_k, 0)；領域外の方向は 0（閉鎖壁）
f_k  ← f_k · (1 − c_sp)，c_sp = 1 − (1 − 0.10 sp²)^(240Δt)    海境界スポンジでの減衰
K    = min(1, d0 · A / (Σf · Δt))；f ← K f                 セル内の水量を超えて流出させない
```

`hf` を使うことで、パイプは実際に存在する水の厚さだけ流れ、波速は `√(g·d)` に近づく（浅瀬で減速・急勾配化）。

## 2. 水深

```
fin  = fS(N側セル) + fW(E側セル) + fN(S側セル) + fE(W側セル)
d1   = d0 + Δt · (fin − Σf) / A
```

続いて外部ソース：

- 海境界（スポンジ幅 3.2 m）：`d1 ← mix(d1, max(0, η(x,z,t) − b), 1 − (1 − 0.06 sp²)^(240Δt))`
  - `η = H·env(t)·[0.7 sin(k x·e₁ − ωt) + 0.3 sin(1.3k x·e₂ − 1.3ωt + 1.3)]`
  - `ω = 2πf`、`k = ω / √(g·2 m)`、`e₁` は波向き、`e₂` は e₁ を 25° 回した向き、`env` は群包絡
- 河川：円形ソースで `d1 += Δt · rate · riverFlow`
- ブラシ（水追加/削除）：`d1 += Δt · rate · w(r)`、削除は 0 で打ち切り
- 波生成ブラシ：1 ステップだけガウス状の水の盛り上がり `d1 += amp · exp(−4 (r/R)²)`
- 最後に `d1 = max(d1, 0)`

## 3. 速度

```
dm = max(½(d0 + d1), 0.002)
vx = ½[(fE(W側) − fW) + (fE − fW(E側))] / (L·dm)
vz = ½[(fS(N側) − fN) + (fS − fN(S側))] / (L·dm)
|v| ≤ 6 m/s
source = d1 − d0 − Δt·(fin − Σf)/A        ← 外部ソース由来の水深変化（収支記録用）
```

## 4. 泡

生成項（Δt あたり、`foamStrength` 倍）：

| 条件 | 式 |
|---|---|
| 流れの収束による急激な水位上昇（砕波） | `18 · clamp((rise − 0.25 − 0.9 d1)·1.8, 0, 1)`（d1 < 0.9, d0 > 0.03） |
| 波面の急勾配 | `8 · clamp((|∇h| − 0.35)·3, 0, 1)` |
| 浅瀬の射流（フルード数 > 1.6） | `2.5 · clamp((|v|/√(g d) − 1.6)·1.2, 0, 1)`（0.06 < d < 0.5、薄い層の流れは除く） |
| 障害物付近の渦度 | `2 · clamp((|ω_y| − 6)·0.3, 0, 1)`（d > 0.08） |

`rise = (fin − Σf)/A`（外部ソースを除いた流れの収束）。移流はセミラグランジュ（`x − vΔt` を双線形補間）、減衰は `exp(−Δt/foamDecay)`。乾いたセルでは `exp(−Δt/4.5)` で泡の跡が残る。

## 5. 土砂（Morphological Factor 対応）

浮遊土砂 `S` は「河床換算量」（そのセルの水中にある砂を河床に戻したときの厚さ × M）で保持する。M は Morphological Factor。

**質量の不変量：`Σ b + Σ S` は（ブラシ編集・河川からの土砂供給を除き）厳密に保存される。** M を途中で変えても保存は破綻しない。

### 5.1 移流

```
share_k(c) = f_k(c) · Δt / (max(d0(c), 1e-6) · A)，Σshare > 1 なら正規化
S' = S·(1 − Σshare) + Σ_近傍 S_n · share_{n→c}
```

水が出ていく割合と同じ割合で土砂も出ていくため、水と土砂の輸送が整合する。

### 5.2 侵食・堆積（真の濃度 `s = S/M` で判定）

```
u   = |v|，uc = threshold / erodibility
down = −(v/u)·∇b                         下り坂では運びやすい
cap = 0 (d1 < 0.002) | min(Kc · max(u − uc, 0)² · clamp(1 + 3·down, 0.25, 3), 0.08) · min(dm, 0.5)
avail = max(b − r, 0)
cap > s:  want = Ke·Δt·(cap − s)，er_s = min(want, 0.2·avail/M)，avail < 0.002 なら er_r = (want − er_s)·Krock
cap ≤ s:  dp = s (d1 < 0.002) | Kd·Δt·(s − cap)
er_s, er_r, dp ≤ BMAX / M（BMAX = 0.0015 m/step × 240Δt）
全体に (1 − sp) を掛ける（海境界スポンジでは侵食しない）
Δb = M(dp − er_s − er_r)，Δr = −M·er_r，ΔS = −Δb
```

### 5.3 安息角による崩落

隣接セルとの高低差が `T = L·mix(0.72, 0.52, wet)` を超えると、高い側の砂から `m = min(Kt·Δt·M·over, 0.24·over, 0.2·sand_high)` を移す。両セルが同じ式で逆符号の量を計算するため保存的。

### 5.4 制限

- 砂は岩盤より下に侵食されない（`avail` で制限、最後に `b = max(b, r)`）
- 岩盤は `Krock = 1/BedrockResistance`（既定 1/2000）倍でしか削れない
- 1 ステップの河床変化は `BMAX` 以下（M = 256 でも発散しない）

## 6. 固定タイムステップと CFL

- `SimulationClock`：`acc += min(frameDt, 0.1) × speed`、`Δt` ごとに 1 ステップ、1 フレーム最大 `maxStepsPerFrame`（既定 16）
- 上限を超えた分は破棄して `droppedTime` に記録（UI に「実時間より遅い」と表示）。Accumulator は `Δt` 未満に切り詰め、無制限に溜めない
- CFL 数 `C = Δt·(|v|max + √(g·dmax)) / L`。最悪ケース（d=3 m, |v|=6 m/s）でも 192 グリッド・240 Hz で約 0.24、256 グリッドで約 0.32。UI に推定値を表示する
