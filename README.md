# Pixel Art Water Physics Lab

ブラウザで動く、ピクセルアート風 3D 浅水流＋侵食シミュレーター。
Three.js + WebGL2 + TypeScript + GLSL ES 3.00 で、水・波・泡・土砂の物理を GPU 上で計算し、低解像度で描いてニアレスト拡大します。

南国の浜辺と珊瑚の海が舞台です。浜ではカニ・ウミガメ・カモメが、海では熱帯魚の群れ・イルカ・クラゲが暮らしています。波が来るとカニは陸へ逃げ、ジャンプしたイルカの着水はシミュレーションに本物の波紋を立てます。時間帯（朝・昼・夕焼け・夜）も切り替えられます。

## 特徴

- **Virtual Pipes 浅水流**（GPU Ping-Pong、Float32 テクスチャ、固定タイムステップ 240 Hz）
- **波**：海境界にだけ波を与え、内部は物理で伝播。浅瀬で減速・急勾配化して打ち上がる
- **泡**：砕波・急勾配・射流・障害物まわりの渦度から生成し、流速で移流・減衰
- **侵食・堆積・土砂輸送**：岩盤、安息角崩落、Morphological Factor（1–256、既定 12）。土砂の総量は厳密に保存
- **ピクセルパーフェクト描画**：640×360 などの低解像度 → 整数倍ニアレスト拡大、量子化＋ディザ、ピクセルスナップ
- **平面反射**、帯状ライティング、水底のコースティクス（水面の曲率から計算）、空の背景、時間帯
- **生き物**：カニ・ウミガメ・カモメ・熱帯魚・イルカ・クラゲ、海底のサンゴ・ヒトデ、ヤシの木
- **カメラ**：Isometric / Top Down / Perspective / Free Orbit
- **ブラシ**：Add/Remove Water、Raise/Lower/Smooth Terrain、Add Rock、Generate Wave
- **プリセット**：Beach、River、Dam Break、Mountain、Island、Sandbox、Erosion Canyon（シード指定可）
- **デバッグ表示 11 種**：水深・水面高・地形高・流速・流向（矢印つき）・泡・土砂・侵食・堆積・岩盤など
- 水量・土砂の収支表示、CFL 推定、品質プリセット、性能不足時の自動品質低下、WebGL コンテキスト喪失からの復帰

## 必要環境

- Node.js 22 以上（開発時。Vite 8 の要件）
- WebGL2 と `EXT_color_buffer_float` に対応したブラウザ（未対応なら HalfFloat にフォールバックし警告を表示）

## 使い方

```bash
npm install
```

```bash
npm run dev
```

http://localhost:5173/ を開きます。

```bash
npm run build
```

`dist/` に相対パスで出力されるので、GitHub Pages などの静的ホスティングにそのまま置けます。

## 操作

| 操作 | マウス | タッチ |
|---|---|---|
| ブラシ | 左ドラッグ | 1 本指ドラッグ（Touch Mode = Brush） |
| 回転 | 右ドラッグ | 1 本指ドラッグ（Touch Mode = Camera）／2 本指ひねり |
| 平行移動 | 中ドラッグ | 2 本指ドラッグ |
| ズーム | ホイール | ピンチ |

画面右の設定パネル（スマートフォンでは「設定」ボタンで開くドロワー）から、シミュレーション・水・地形・侵食・描画・デバッグの各パラメーターを変更できます。

## テスト

```bash
npm test
```

Vitest で CPU 参照実装（`src/simulation/cpu/CpuReferenceSim.ts`、GLSL と同じ式）を使った物理テストを実行します（静水安定・流下・水量保存・ダム決壊・波の打ち上げ・侵食・堆積・土砂保存・岩盤・M=256 安定性など）。

GPU 上の物理テストは、開発サーバーで http://localhost:5173/gpu-test.html を開きます。GPU と CPU 参照実装の数値比較、GPU 単独での保存則・安定性・非同期読み戻しを確認します。結果は `window.__gpuTestResults` にも入ります。

検証結果と未検証の環境は [docs/verification.md](docs/verification.md) を参照してください。

## ドキュメント

- [docs/architecture.md](docs/architecture.md) … 参考リポジトリの調査、構成、テクスチャ、パス順序、オリジナル要素
- [docs/simulation.md](docs/simulation.md) … 物理モデルの全式
- [docs/verification.md](docs/verification.md) … 検証結果

## クレジット

物理モデルと描画の考え方は次のリポジトリを参考にしています（コードの移植ではなく、WebGL2 向けに再設計しています）。

- **Water by MadManBroz — https://madmanbroz.com**
  [madmanbros/godot-pixel-beach-water](https://github.com/madmanbros/godot-pixel-beach-water)（MIT License, Copyright (c) 2026 MadManBroz）

その他：[three.js](https://threejs.org/)（MIT）。著作権表示とライセンス全文は [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) にあります。

## ライセンス

[MIT](LICENSE)
