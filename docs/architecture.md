# アーキテクチャと実装計画

## 1. 参考リポジトリの調査結果

参考：[madmanbros/godot-pixel-beach-water](https://github.com/madmanbros/godot-pixel-beach-water)（MIT, © 2026 MadManBroz）

| ファイル | 内容 | 本プロジェクトでの扱い |
|---|---|---|
| `sim.gd` | Virtual Pipes 浅水流（Flux / Depth の 2 パス）、泡、土砂（MORPH パス）。SubViewport を 1 ステップ 1 枚ずつ用意し、4 サブステップを配線 | 物理モデルの考え方（パイプ断面＝高い方の河床の上の水深、底面摩擦、流出制限、Morphological Factor、BMAX 制限、安息角崩落）を参考に、WebGL2 の Ping-Pong RenderTarget で再設計 |
| `shaders.gd` | 地形・水・小物の描画シェーダー。深さによる色、帯状ライティング、泡のレース模様、ミラーカメラ反射 | 色設計・帯状ライティング・反射 UV の画素量子化の発想を参考に、Three.js の ShaderMaterial として新規実装 |
| `beach.gd` | 砂丘・平地・砂州・汀線・海底・川筋のプロシージャル地形、岩盤 | Beach プリセットの地形構成の参考。ノイズは独自のシード付き実装 |
| `main.gd` | 640×360 SubViewport → 整数倍拡大、正射影カメラのピクセルスナップ、反射カメラ | 同じ発想を `PixelArtRenderer` / `PixelPerfectCamera` / `ReflectionRenderer` で実装 |
| `simtest.gd` | GPU 上での 28 の数値チェック（静水・ダム決壊・保存・土砂） | テスト項目の参考。本プロジェクトでは CPU 参照実装（Vitest）＋ブラウザ GPU テストの 2 段構成 |

### Godot 版との主な違い（移植方針）

| 項目 | Godot 版 | 本プロジェクト |
|---|---|---|
| GPU 計算 | canvas_item シェーダー＋SubViewport（UPDATE_ONCE） | Three.js `WebGLRenderTarget` + `RawShaderMaterial`（GLSL ES 3.00）のフルスクリーン三角形 |
| 精度 | Half float を hi/lo 2 枚に分割（約 20bit） | Float32 を基本（`EXT_color_buffer_float` と FBO 完全性を起動時に検査）。不可なら HalfFloat にフォールバックし UI に警告 |
| 状態の持ち方 | 地形は「初期高さ＋移動量」、土砂は mm 単位 | 地形テクスチャに現在高さ・岩盤・侵食耐性・累積変化量を直接保持。浮遊土砂は「河床換算量（m）」で保持し、Morphological Factor を変えても質量が保存される |
| 境界 | z 方向ラップ、x 方向閉鎖 | 全境界は閉鎖壁。プリセットごとに「海境界（東西南北の組合せ）」を指定し、スポンジ層で外洋の水位へ緩和（開放境界）。出入りは累積テクスチャで記録 |
| 波 | 2 つの sin 波列を海境界に与える | 波高・周期・方向を UI から指定する平面波（＋副波列、群包絡）を海境界にだけ与え、内部は物理で伝播 |
| 泡 | 深さ・上昇率・流速から生成 | 同様の物理量（上昇率・流束収束・浅瀬流速・水面勾配・障害物付近の速度勾配）から生成し、速度で移流・指数減衰 |
| 入力 | WASD・マウス | ブラシ 7 種（水追加/削除、地形上げ/下げ/平滑化、岩追加、波生成）、マウス/タッチ |

## 2. システム構成

```
User Input (InputController / BrushController / ControlPanel)
    ↓
Application（固定タイムステップ Accumulator：SimulationClock）
    ↓
WaterSimulation（GPU パス列）
    Flux → WaterDepth → Velocity → Foam → SedimentAdvect → Erosion → TerrainUpdate → SedimentApply → Accum
    ↓
GPU State Textures（PingPongTarget）
    terrain / water / flux / velocity / exchange / accum
    ↓
描画（同じテクスチャを頂点・フラグメントで参照。CPU 頂点更新なし）
    TerrainMesh / WaterMesh / PropMeshes / FlowArrows / ReflectionRenderer
    ↓
PixelArtRenderer（低解像度 RT → 量子化・ディザ → Nearest 整数倍拡大）
    ↓
Canvas
```

## 3. GPU 状態テクスチャ

すべて RGBA Float32（フォールバック時 HalfFloat）、`NearestFilter` / `ClampToEdgeWrapping` / mipmap なし / depth・stencil なし / `NoColorSpace`。

| Texture | R | G | B | A | 更新 |
|---|---|---|---|---|---|
| terrain | 地表（砂）高さ [m] | 岩盤高さ [m] | 侵食しやすさ係数（0.8–1.2、低いほど硬い） | 累積の侵食(−)/堆積(+) [m] | ping-pong |
| water | 水深 [m] | 泡 [0–1] | 浮遊土砂（河床換算 m） | 濡れ度 [0–1] | ping-pong |
| flux | 北(−Z) 流出 [m³/s] | 東(+X) | 南(+Z) | 西(−X) | ping-pong |
| velocity | vx [m/s] | vz [m/s] | 前ステップ水深 d0 | 外部ソースによる水深変化 | 単一（毎ステップ上書き） |
| exchange | 河床の変化量 | 岩盤の変化量 | 浮遊土砂の変化量 | 未使用 | 単一 |
| accum | 海境界の累積体積 [m³] | 河川流入 | ブラシ等その他 | 未使用 | ping-pong |

## 4. 1 ステップの処理順（依存関係）

| # | パス | 読み | 書き |
|---|---|---|---|
| 1 | Flux | water(r), terrain(r), flux(r) | flux(w) → swap |
| 2 | WaterDepth（外部流入・波境界・ブラシを含む） | water(r), flux(r=新), terrain(r) | water(w): R=d1, GBA=旧値 |
| 3 | Velocity | water(r=旧), water(w=新), flux(r) | velocity → water swap |
| 4 | Foam（泡生成・移流・減衰、濡れ度） | water(r), velocity, flux, terrain | water(w) → swap |
| 5 | SedimentAdvect（流量の分配率で輸送） | water(r), velocity(d0), flux | water(w) → swap |
| 6 | Erosion（運搬能力と比較し侵食量/堆積量を決定） | terrain(r), water(r), velocity | exchange |
| 7 | TerrainUpdate（交換量＋安息角崩落） | terrain(r), exchange, water(r) | terrain(w) → swap |
| 8 | SedimentApply | water(r), exchange | water(w) → swap |
| 9 | Accum（境界・ソース収支の記録） | accum(r), velocity | accum(w) → swap |

侵食 OFF のときは 6–8 を停止する。ブラシによる地形編集（`TerrainBrushPass`）はフレーム単位で 1 回だけ実行する。

## 5. ディレクトリ

```
src/
  app/        Application（全体の組み立て・ループ）, Config（品質・定数）, Settings（UI で変える値）
  core/       Renderer（WebGL2 能力検査）, Clock（固定ステップ）, ResourceManager（dispose 管理）, GpuReadback
  simulation/ WaterSimulation, SimulationState, SimulationPass, PingPongTarget, 各 Pass, cpu/CpuReferenceSim
  shaders/    simulation/ water/ terrain/ postprocess/ common/
  terrain/    TerrainGenerator（ノイズ等）, TerrainPresets, TerrainMesh, TerrainBrushPass
  water/      WaterMesh, WaterMaterial, ReflectionRenderer
  rendering/  PixelArtRenderer（空・色調も描く）, CameraController, PixelPerfectCamera, TimeOfDay
  interaction/ InputController, BrushController, WorldPicking
  objects/    RockGenerator, PlantGenerator, PropMesh, AnimalGeometry, AnimalGroup, AnimalSystem（浜の生き物）, SeaLifeGeometry, SeaLifeSystem（海の生き物）
  debug/      DebugRenderer（カラーマップ・流向矢印）, PerformanceMonitor
  ui/         ControlPanel, StatusBar
  i18n/       表示文言（messages.ja.ts が既定・キーの正、messages.en.ts）、t()・言語切り替え（localStorage に保存）
tests/        Vitest（CPU 参照実装）
gpu-test.html + src/gpu-test.ts  ブラウザ上の GPU 物理テスト（CPU 参照との数値比較を含む）
```

## 5.1 オリジナル要素：生き物と南国の見た目

参考リポジトリ（砂漠寄りの浜辺、灰色の背景、緑がかった水、高めの等角視点）と見た目が被らないよう、次の独自要素を入れている。

### 生き物

| 生き物 | 見た目 | 行動 |
|---|---|---|
| カニ | 赤い甲羅・目玉・はさみ。横向きに歩く | 波打ち際をうろうろ。足元に水が来ると地形の高い方（陸側）へ逃げる。ブラシカーソルからも逃げる |
| ウミガメ | ドーム型の甲羅と模様、ひれ | 砂浜をのんびり歩き、時々海へ。水に入ると水面に浮いて泳ぐ |
| カモメ | 白い胴体・灰色の翼 | 浜の上空を旋回して羽ばたく。水面に映る |
| 熱帯魚の群れ | 個体ごとの色（オレンジ・青・黄・ピンク）に白い帯、尾を振る | 群れで水中を回遊。前方の水深が足りなければ向きを変える。ブラシから逃げる |
| イルカ | 流線形、白いお腹、背びれ | 深い所を背びれを出して泳ぎ、ときどきジャンプ。**踏み切りと着水でシミュレーションに水の盛り上がり（Generate Wave と同じ impulse）を加えるので、波紋と泡は物理から生まれる** |
| クラゲ | ピンクの傘（拍動）と揺れる触手 | 傘が縮むときにゆっくり進む |
| サンゴ・ヒトデ・巻き貝 | 個体ごとの色 | 海底・浅瀬・浜に置かれた飾り（動かない）。侵食で海底が変わっても接地する |

- 種類ごとに 1 つの `InstancedBufferGeometry`（`AnimalGroup`）。インスタンス属性は `aPose`（位置・向き・位相）、`aInfo`（大きさ・高度・移動中・高さモード）、`aExtra`（機首の上下・個体色）。頂点色がマゼンタの部分を個体色に置き換える。
- 高さは頂点シェーダーで `uTerrain` / `uWater` から決める（地面 / 水深があれば浮く / 飛ぶ / 水中で水深の割合 / 水面基準のジャンプ）。
- 生き物は水面（深度を書かない半透明）の**後**に描き、フラグメントシェーダーで「その画素の上にある水の厚さ」に応じて水の色に沈める。水面の半透明に二重に覆われないので、水中の魚やサンゴの形と色が読める。
- イルカの impulse は水を加えるので、収支表示では「その他」のソースとして記録される（1 回あたり 0.1 m³ 程度）。
- 一時停止中は止まる。デバッグ表示中は非表示。

### 南国の見た目と時間帯

- 配色：白い珊瑚砂、濃い緑の草地、ヤシの木・ハイビスカス、浅瀬は透き通った水色から深みの藍色へ。
- **水底のコースティクス**：シミュレーションの水面の曲率（波の山がレンズになって光を集める）と、水面高で位相がずれる網目模様。静水では止まり、波が通ると揺れる。
- **時間帯**（朝・昼・夕焼け・夜、既定は夕焼け）：太陽の向き、水面に映る空の色、最終パスのスプリットトーン（明部と暗部に別の色を掛ける）を切り替える。物理には影響しない。
- **空の背景**：シーンが描かれていない画素（alpha = 0）に、最終パスで 6 段のグラデーション・太陽（夜は月）・雲・星を描く。雲はカメラの回転に合わせて流れる。
- **既定の視点**：海境界の方向から陸を見る、低め（俯角 24°）で寄りの構図。注視点を海側へずらして、手前に浅瀬の生き物が見えるようにしている。

## 6. 実装計画（フェーズ）

1. 3D 基盤：Vite + TS、Three.js、地形メッシュ、正射影カメラ、PixelArtRenderer、カメラ操作、基本 UI
2. GPU 物理：PingPongTarget、Flux / Depth、固定ステップ、CPU 参照実装と水量保存テスト
3. 水面描画：水面メッシュ（頂点シェーダーで高さ）、法線、深さ色、透明感
4. 波と泡：海境界の波、浅瀬での減速、泡の生成・移流・減衰
5. インタラクション：ブラシ 7 種、ピッキング、タッチ
6. 地形侵食：侵食・運搬・堆積・岩盤・崩落・Morphological Factor、土砂保存テスト
7. 描画強化：平面反射、岩・植物、帯状ライティング、プリセット 7 種
8. 技術検証：デバッグ表示 11 種、流向矢印、水量表示、品質設定、性能計測・自動品質低下
9. 公開準備：README、GitHub Pages ワークフロー、ライセンス表示、ビルド確認

## 7. 既知の近似・制約

- Height Field（2.5D）のため、覆いかぶさる砕波は再現できない。急勾配＋泡で視覚的に表現する。
- 平面反射は基準水面（海面 y=0）を使った近似。高い位置の池では反射位置がずれる。
- 動物（カニ・ウミガメ・カモメ）の行動判断は読み戻しキャッシュ（最大約 1 秒遅れ）の水深を使う。描画時の接地・浮上は頂点シェーダーが GPU テクスチャから毎フレーム取るので、見た目のずれはない。
- ピッキングは「低頻度の非同期読み戻しでキャッシュした地形＋水面」に対するレイマーチ。読み戻し間隔の間に GPU 側で起きた侵食はブラシ位置に反映されない（最大約 1 秒の遅れ）。
