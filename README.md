# Pixel Art Water Physics Lab

**日本語** | [English](README.en.md)

[![Deploy to GitHub Pages](https://github.com/kumi0708/pixel-art-water-physics-lab/actions/workflows/deploy.yml/badge.svg)](https://github.com/kumi0708/pixel-art-water-physics-lab/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
![WebGL2](https://img.shields.io/badge/WebGL-2.0-990000)
![Three.js](https://img.shields.io/badge/three.js-0.187-black)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)

ブラウザで動く、ピクセルアート風の 3D 浅水流＋地形侵食シミュレーターです。
水・波・泡・土砂の物理をすべて GPU 上で計算し、低解像度で描いてから整数倍に拡大して、ドット絵の質感で見せます。

南国の浜辺と珊瑚の海が舞台です。浜にはカニ・ウミガメ・カモメが、海には熱帯魚の群れ・イルカ・クラゲが暮らしていて、シミュレーションされた水に反応して動きます。

### ▶ [デモを開く（GitHub Pages）](https://kumi0708.github.io/pixel-art-water-physics-lab/)

インストール不要で、WebGL2 に対応したブラウザならそのまま動きます。

![夕焼けの浜辺（Beach プリセット）](docs/images/hero-sunset.jpg)

---

## 目次

- [見どころ](#見どころ)
- [スクリーンショット](#スクリーンショット)
- [遊び方](#遊び方)
- [機能一覧](#機能一覧)
- [物理モデルのしくみ](#物理モデルのしくみ)
- [開発](#開発)
- [テストと検証](#テストと検証)
- [プロジェクト構成](#プロジェクト構成)
- [動作環境](#動作環境)
- [クレジット](#クレジット)
- [ライセンス](#ライセンス)

## 見どころ

- 🌊 **本物の浅水流**：波は海の端から入るだけで、浜に打ち寄せる・浅瀬で減速して切り立つ・打ち上がる、はすべて物理計算の結果です。海全体を sin 波で揺らすような「見た目だけの波」は使っていません。
- 🫧 **泡と侵食も物理から**：泡は砕波・急な水面・速い流れ・障害物の渦から生まれて流れに運ばれます。川は砂を削って運び、流れが弱まる場所に積もらせます。土砂の総量は厳密に保存されます。
- 🦀 **水に反応する生き物**：波が来るとカニは陸へ逃げ、ウミガメは海に入ると浮いて泳ぎます。イルカがジャンプして着水すると、シミュレーションに本物の波紋と泡が立ちます。
- 🎨 **ドット絵の画づくり**：640×360 などの低解像度で描き、整数倍のニアレスト拡大で表示します。帯状の陰影、水面の反射、水底の光の網目模様、空と時間帯（朝・昼・夕焼け・夜）があります。
- 🔬 **検証できる**：11 種類のデバッグ表示、水量・土砂の収支、CFL 数の表示があります。CPU 参照実装と GPU 結果の数値比較テストもついています。

## スクリーンショット

| 昼の浅瀬：魚の群れ・イルカ・クラゲ・サンゴ | 夜の島 |
|---|---|
| ![昼の浅瀬](docs/images/sea-life-noon.jpg) | ![夜の島](docs/images/island-night.jpg) |
| **朝の島** | **デバッグ表示：流向（色相）と流速の矢印** |
| ![朝の島](docs/images/island-morning.jpg) | ![流向のデバッグ表示](docs/images/debug-flow-direction.jpg) |

## 遊び方

### 操作

| 操作 | マウス | タッチ |
|---|---|---|
| ブラシで編集 | 左ドラッグ | 1 本指ドラッグ（「1 本指 = ブラシ」のとき） |
| 回転 | 右ドラッグ | 1 本指ドラッグ（「1 本指 = 回転」のとき）／2 本指でひねる |
| 平行移動 | 中ボタンドラッグ | 2 本指ドラッグ |
| ズーム | ホイール | ピンチ |

画面右の設定パネルで、シミュレーション・水・地形・侵食・描画・デバッグの各パラメーターを変えられます。スマートフォンでは右上の「設定」ボタンでパネルが開きます。右上の「English」ボタンで表示を英語に切り替えられます（もう一度押すと日本語に戻ります）。

### ブラシ

| ブラシ | 内容 |
|---|---|
| 水を足す／水を抜く | 水深は負になりません |
| 地形を盛る／地形を掘る | 地形の高さを変える |
| 地形をならす | 凸凹を平らにする |
| 岩を置く | 侵食されにくい岩を置く |
| 波を起こす | その場所に水の盛り上がりを作り、波を起こす |

### 地形プリセット

すべてシード値を指定でき、「新しいシード」で別の地形を作れます。

| プリセット | 内容 |
|---|---|
| 浜辺（Beach） | 砂丘・砂州・波打ち際・岩。東の海から波が寄せ、西から川が流れ込む |
| 川（River） | 高低差のある蛇行河川が海へ注ぐ |
| ダム決壊（Dam Break） | 岩のダムがせき止めた貯水池。「ダムを撤去」で決壊させる |
| 山地（Mountain） | 急な山地。山頂付近の湧き水が谷を流れ下る |
| 島（Island） | 四方を海に囲まれた島。全周から波が届く |
| 砂場（Sandbox） | 平らな砂地。ブラシで自由に作る |
| 侵食峡谷（Erosion Canyon） | 柔らかい砂の台地に強い流れを当て、谷が刻まれる様子を見る |

### おすすめの遊び方

1. **ダム決壊** で「ダムを撤去」を押し、段波が谷を走る様子を見る
2. **侵食峡谷** で Morphological Factor を 64 以上にし、デバッグ表示「侵食」で谷が刻まれる様子を早送りで見る
3. **浜辺** で波高を上げ、カニが逃げ回る様子と、打ち寄せた泡の跡を見る
4. **島** の時間帯を「夜」にして、月明かりの島を眺める

## 機能一覧

| 分類 | 内容 |
|---|---|
| シミュレーション | Virtual Pipes 浅水流（GPU Ping-Pong、Float32 テクスチャ）、固定タイムステップ（既定 240 Hz）、一時停止・コマ送り・速度変更 |
| 水 | 波高・周期・波向き、重力、摩擦、河川の流量、泡の強さと消える速さ |
| 地形・侵食 | 侵食・運搬・堆積、岩盤、安息角による崩落、Morphological Factor（1〜256、既定 12） |
| 描画 | ピクセル解像度（320×180〜1280×720・ネイティブ）、平面反射、水の透明度、段階／なめらかな水の色、色数の量子化とディザ、ワイヤーフレーム、グリッド表示 |
| カメラ | 等角（Isometric）／真上（Top Down）／透視（Perspective）／自由回転（Free Orbit）、ピクセルスナップ |
| 時間帯 | 朝・昼・夕焼け・夜（光の向き、空、水面に映る色、色調） |
| 生き物 | カニ・ウミガメ・カモメ・熱帯魚・イルカ・クラゲ、サンゴ・ヒトデ・巻き貝、ヤシの木・ハイビスカス |
| デバッグ表示 | 水深・水面高・地形高・流速・流向（矢印つき）・泡・浮遊土砂・侵食・堆積・岩盤 |
| 統計 | FPS、物理の実効周波数、水量・土砂の収支と誤差、最大水深・流速、推定 CFL 数 |
| 安定性 | 品質プリセット、性能不足時の自動品質低下、WebGL コンテキスト喪失からの復帰、Float32 が使えない環境での HalfFloat フォールバック |
| 表示言語 | 設定パネル・ステータスバーを日本語／英語で切り替え（選択はブラウザに保存） |

## 物理モデルのしくみ

1 回の物理ステップは、GPU 上で次のパスを順に実行します。すべての状態は GPU テクスチャに置かれ、毎フレーム CPU へ読み戻すことはしません。

```
Flux → Depth → Velocity → Foam → SedimentAdvect → Erosion → TerrainUpdate → SedimentApply → Accum
```

| パス | 役割 |
|---|---|
| Flux | 隣のセルとの水面差から、4 方向のパイプの流量を更新（摩擦・流出の上限・海境界の減衰） |
| Depth | 流入出から水深を更新。海の境界で波を与え、河川・ブラシの水を足す |
| Velocity | 流量から流速を計算 |
| Foam | 砕波・急な水面・射流・渦から泡を作り、流れで運んで減衰させる |
| Sediment / Erosion | 流速と運搬能力から侵食・堆積を決め、浮遊土砂を運ぶ。崩落で斜面を安定させる |
| Accum | 海・河川・その他の出入りを累積し、収支の検証に使う |

式の詳細は [docs/simulation.md](docs/simulation.md)、全体の設計は [docs/architecture.md](docs/architecture.md) にあります。

## 開発

Node.js 22 以上が必要です（Vite 8 の要件）。

```bash
npm install
```

```bash
npm run dev
```

http://localhost:5173/ が開きます。

```bash
npm run build
```

型チェックのあと、`dist/` に相対パスで出力します。`main` に push すると、GitHub Actions がテスト・ビルドをして GitHub Pages に公開します（[deploy.yml](.github/workflows/deploy.yml)）。

## テストと検証

```bash
npm test
```

Vitest で、GLSL と同じ式を TypeScript で書いた CPU 参照実装（[CpuReferenceSim.ts](src/simulation/cpu/CpuReferenceSim.ts)）を動かし、物理テスト 15 件を実行します。静水が安定するか、水量・土砂が保存されるか、ダム決壊の伝わる速さ、浅瀬で波が遅くなるか、侵食と堆積、岩盤の制限、M=256 での安定性などを確かめます。

GPU 側のテストは、開発サーバーで http://localhost:5173/gpu-test.html を開くと実行されます（[公開版](https://kumi0708.github.io/pixel-art-water-physics-lab/gpu-test.html)でも動きます）。CPU 参照実装との数値比較（差は 1e-6 m 程度）と、GPU 単独での保存則・安定性・非同期読み戻しを確かめます。結果は `window.__gpuTestResults` にも入ります。

検証結果と、まだ確かめていない環境の一覧は [docs/verification.md](docs/verification.md) にあります。

## プロジェクト構成

```
src/
  app/          全体の組み立て・ループ、定数、設定値
  core/         WebGL2 の能力検査、固定ステップの時計、リソース管理、非同期読み戻し
  simulation/   GPU パス群と CPU 参照実装
  shaders/      simulation/（物理）と water/ terrain/ objects/ postprocess/（描画）を分けて配置
  terrain/      プロシージャル地形とプリセット
  water/        水面メッシュ・マテリアル・平面反射
  objects/      岩・植物・生き物
  rendering/    低解像度描画と拡大、カメラ、時間帯
  interaction/  入力・ブラシ・ピッキング
  debug/        デバッグ表示・性能計測
  ui/           設定パネル・ステータスバー
  i18n/         表示文言（日本語・英語）と言語切り替え
tests/          Vitest（CPU 参照実装）
docs/           設計・物理式・検証結果
```

## 動作環境

- WebGL2 と `EXT_color_buffer_float` に対応したブラウザ。Float32 の描画先が使えない場合は HalfFloat に切り替えて警告を出します。
- 動作を確認したのは macOS（Apple M2）の Chromium 系ブラウザです。Chrome・Edge・Safari・Firefox の単体版や、Android・iOS の実機ではまだ確かめていません（[docs/verification.md](docs/verification.md)）。

## クレジット

物理モデルと描画の考え方は、次のリポジトリを参考にしています。コードを移植したものではなく、WebGL2 向けに設計し直しています。

- **Water by MadManBroz — https://madmanbroz.com**
  [madmanbros/godot-pixel-beach-water](https://github.com/madmanbros/godot-pixel-beach-water)（MIT License, Copyright (c) 2026 MadManBroz）

そのほか [three.js](https://threejs.org/)（MIT）を使っています。著作権表示とライセンス全文は [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) にあります。

## ライセンス

[MIT](LICENSE)
