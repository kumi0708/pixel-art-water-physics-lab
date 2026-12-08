// 2. 水深パス：流量の収支で水深を更新し、外部流入を加える
uniform sampler2D uTerrain;
uniform sampler2D uWater;
uniform sampler2D uFlux;      // このステップで更新した流量
uniform vec4 uBrushWater;     // (x, z, 半径, 速度 [m/s]) 負なら除去
uniform float uBrushHardness;
uniform vec4 uImpulse;        // (x, z, 半径, 高さ [m]) 波生成ブラシ（1 ステップのみ）

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 w0 = texelFetch(uWater, c, 0);
  float d0 = w0.r;
  float b0 = texelFetch(uTerrain, c, 0).r;
  vec4 fc = texelFetch(uFlux, c, 0);

  float fin = fetchOrZero(uFlux, c + OFF_N).z + fetchOrZero(uFlux, c + OFF_E).w
            + fetchOrZero(uFlux, c + OFF_S).x + fetchOrZero(uFlux, c + OFF_W).y;
  float fout = fc.x + fc.y + fc.z + fc.w;
  float d1 = d0 + uDt * (fin - fout) / cellArea();

  vec2 p = cellCenter(c);

  // 海境界：外洋の水位へ緩和（開放境界）
  float sp = spongeAt(c);
  if (sp > 0.0) {
    float target = max(0.0, waveEta(p, uTime) - b0);
    d1 = mix(d1, target, 1.0 - pow(1.0 - 0.06 * sp * sp, 240.0 * uDt));
  }

  // 河川
  d1 += uDt * riverRate(p);

  // ブラシ（追加・除去）
  if (uBrushWater.z > 0.0) {
    d1 += uDt * uBrushWater.w * brushWeight(distance(p, uBrushWater.xy), uBrushWater.z, uBrushHardness);
  }

  // 波生成：ガウス状の盛り上がりを 1 ステップだけ加える
  if (uImpulse.z > 0.0) {
    float r = distance(p, uImpulse.xy) / uImpulse.z;
    if (r < 1.0) d1 += uImpulse.w * exp(-4.0 * r * r);
  }

  d1 = max(d1, 0.0);
  outColor = vec4(d1, w0.gba);
}
