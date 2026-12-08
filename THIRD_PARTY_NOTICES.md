# Third Party Notices

本プロジェクトは以下のソフトウェア・資料を参考または利用しています。

## godot-pixel-beach-water（参考実装）

- URL: https://github.com/madmanbros/godot-pixel-beach-water
- 作者: MadManBroz（https://madmanbroz.com）
- ライセンス: MIT

本プロジェクトは同リポジトリの設計（Virtual Pipes 浅水流のパイプ断面の取り方・底面摩擦・流出制限、
泡の生成条件、Morphological Factor を用いた土砂輸送、1 ステップあたりの河床変化量制限、安息角による崩落、
深さによる水の配色、ミラーカメラによる反射と反射 UV の画素量子化、正射影カメラのピクセルスナップ）を参考に、
Three.js / WebGL2 / TypeScript 向けに再設計・再実装したものです。一部のシェーダー式・定数は同リポジトリの
`sim.gd` / `shaders.gd` から移植・改変しています（該当箇所のコメントに出典を記載）。
以下は同リポジトリのライセンス全文です。

```
MIT License

Copyright (c) 2026 MadManBroz (https://madmanbroz.com)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

> Water by MadManBroz — https://madmanbroz.com

## three.js

- URL: https://github.com/mrdoob/three.js
- ライセンス: MIT（Copyright © 2010-2026 three.js authors）

## 参考文献

- X. Mei, P. Decaudin, B.-G. Hu, "Fast Hydraulic Erosion Simulation and Visualization on GPU", Pacific Graphics 2007.
- D. Roelvink, "Coastal morphodynamic evolution techniques", Coastal Engineering 53 (2006).（Morphological Factor）
