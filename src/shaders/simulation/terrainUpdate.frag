// 7. 地形更新パス：交換量を河床に反映し、安息角を超える斜面の砂を崩す
// 崩落の式は godot-pixel-beach-water（MIT, MadManBroz）sim.gd MORPH_SHADER の slump を基に改変
uniform sampler2D uTerrain;
uniform sampler2D uExchange;
uniform sampler2D uWater;
uniform float uMorph;
uniform float uSlumpRate;

// 隣接セルとの崩落量（両セルが同じ式で逆符号の量を計算するので保存的）
float slump(ivec2 c, float b0, float r0, float w0, float sp0, ivec2 n) {
  if (!inside(n)) return 0.0;
  vec4 tn = texelFetch(uTerrain, n, 0);
  float bn = tn.r;
  float diff = bn - b0;
  float wn = step(0.003, texelFetch(uWater, n, 0).r);
  float limitH = uCell * mix(0.72, 0.52, max(w0, wn));
  float over = abs(diff) - limitH;
  if (over <= 0.0) return 0.0;
  float sandHigh = diff > 0.0 ? max(bn - tn.g, 0.0) : max(b0 - r0, 0.0);
  float m = min(min(uSlumpRate * uDt * uMorph * over, over * 0.24), sandHigh * 0.2);
  m *= 1.0 - max(sp0, spongeAt(n));
  return diff > 0.0 ? m : -m;
}

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 t = texelFetch(uTerrain, c, 0);
  vec4 ex = texelFetch(uExchange, c, 0);
  float w0 = step(0.003, texelFetch(uWater, c, 0).r);
  float sp0 = spongeAt(c);
  float bn = t.r + ex.r;
  float rn = t.g + ex.g;
  bn += slump(c, t.r, t.g, w0, sp0, c + OFF_N);
  bn += slump(c, t.r, t.g, w0, sp0, c + OFF_E);
  bn += slump(c, t.r, t.g, w0, sp0, c + OFF_S);
  bn += slump(c, t.r, t.g, w0, sp0, c + OFF_W);
  bn = max(bn, rn);
  // A = 侵食・堆積による累積変化（ブラシ編集は含まない）
  outColor = vec4(bn, rn, t.b, t.a + (bn - t.r));
}
