# CLAUDE.md — pixel-art-water-physics-lab

Three.js + WebGL2 で動く、ピクセルアート風 3D 浅水流（Virtual Pipes）＋侵食シミュレーター。
参考：madmanbros/godot-pixel-beach-water（MIT）。Godot 版の移植ではなく、WebGL2 向けに再設計している。

## 言語・規約

- 返答・ドキュメント・コミットメッセージ・コードコメントは日本語。識別子は英語。
- TypeScript strict。巨大な単一ファイルを作らない（1 ファイル 1 責務）。
- ライブラリのバージョンは package.json / package-lock.json で固定（`--save-exact`）。

## コマンド

- `npm run dev` … 開発サーバー（http://localhost:5173/）
- `npm run build` … 型チェック＋本番ビルド（`dist/`、GitHub Pages 用に相対パス `base: './'`）
- `npm test` … Vitest（CPU 参照実装による物理テスト）
- GPU 物理テスト … 開発サーバーで `gpu-test.html` を開く（WebGL2 必須。結果は `window.__gpuTestResults`）

## 守るべき設計ルール

- 物理状態は GPU テクスチャ（Float32 RGBA、NearestFilter、色空間なし）に置き、GPU 上だけで更新する。
- 毎フレームの GPU→CPU 読み戻し禁止。読み戻しは `GpuReadback`（非同期 PBO、低頻度）経由のみ。
- 同一パスで同じテクスチャを読み書きしない。更新は `PingPongTarget` の read→write→swap。
- 物理は固定タイムステップ（Accumulator、1 フレームの最大ステップ数あり）。描画と分離。
- 物理シェーダー（`src/shaders/simulation/`）と描画シェーダー（`water/ terrain/ postprocess/`）を混ぜない。
- GLSL の物理式を変えたら `src/simulation/cpu/CpuReferenceSim.ts` も同じ式に合わせ、`npm test` と `gpu-test.html` の両方で確認する。
- 波・泡・侵食はシミュレーション結果からのみ生成する（sin 波で海全体の頂点を動かさない）。

## 主要ディレクトリ

- `src/simulation/` … パス群（Flux→Depth→Velocity→Foam→Sediment→Erosion→Terrain/SedimentApply→Accum）
- `src/terrain/` … プロシージャル地形プリセット（シード付き）
- `src/water/` … 水面メッシュ・マテリアル・平面反射
- `src/rendering/` … 低解像度 RT → Nearest 拡大、カメラ、ピクセルスナップ
- `docs/` … architecture / simulation / verification
