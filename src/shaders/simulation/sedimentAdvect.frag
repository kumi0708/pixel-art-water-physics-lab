// 5. 土砂移流パス：各セルの浮遊土砂は、そのセルの水が各パイプから出ていった割合と同じ割合で隣へ移る
// （godot-pixel-beach-water（MIT, MadManBroz）sim.gd MORPH_SHADER の "carry" を基に改変）
uniform sampler2D uWater;     // B = 浮遊土砂（河床換算 m）
uniform sampler2D uVelocity;  // Z = このステップ前の水深 d0
uniform sampler2D uFlux;
uniform float uRiverSediment;
uniform float uMorph;

vec4 share(ivec2 c) {
  vec4 f = texelFetch(uFlux, c, 0);
  float d0 = texelFetch(uVelocity, c, 0).z;
  vec4 s = f * uDt / (max(d0, 1e-6) * cellArea());
  float t = s.x + s.y + s.z + s.w;
  return t > 1.0 ? s / t : s;
}

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 w = texelFetch(uWater, c, 0);
  vec4 q = share(c);
  float s = w.b * (1.0 - (q.x + q.y + q.z + q.w));
  if (inside(c + OFF_N)) s += texelFetch(uWater, c + OFF_N, 0).b * share(c + OFF_N).z;
  if (inside(c + OFF_E)) s += texelFetch(uWater, c + OFF_E, 0).b * share(c + OFF_E).w;
  if (inside(c + OFF_S)) s += texelFetch(uWater, c + OFF_S, 0).b * share(c + OFF_S).x;
  if (inside(c + OFF_W)) s += texelFetch(uWater, c + OFF_W, 0).b * share(c + OFF_W).y;
  // 河川が運んでくる土砂（河床換算なので M 倍）
  s += uDt * riverRate(cellCenter(c)) * uRiverSediment * uMorph;
  outColor = vec4(w.r, w.g, max(s, 0.0), w.a);
}
