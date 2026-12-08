// 1. 流量パス：Virtual Pipes Model（Mei et al. 2007）
// パイプ断面・底面摩擦・流出制限の式は godot-pixel-beach-water（MIT, MadManBroz）sim.gd FLUX_SHADER を基に改変
uniform sampler2D uTerrain;
uniform sampler2D uWater;
uniform sampler2D uFlux;
uniform float uFriction;

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float b0 = texelFetch(uTerrain, c, 0).r;
  float d0 = texelFetch(uWater, c, 0).r;
  float h0 = b0 + d0;

  // 近傍（N, E, S, W）の地形と水面。領域外は端の値（流量は後で 0 にする）
  vec4 bn = vec4(
    fetchClamped(uTerrain, c + OFF_N).r,
    fetchClamped(uTerrain, c + OFF_E).r,
    fetchClamped(uTerrain, c + OFF_S).r,
    fetchClamped(uTerrain, c + OFF_W).r);
  vec4 hn = bn + vec4(
    fetchClamped(uWater, c + OFF_N).r,
    fetchClamped(uWater, c + OFF_E).r,
    fetchClamped(uWater, c + OFF_S).r,
    fetchClamped(uWater, c + OFF_W).r);

  // パイプの断面高さ＝高い方の河床より上にある水。波速が √(g d) に近づき、浅瀬で減速・急勾配化する
  vec4 hf = max(vec4(0.0), max(vec4(h0), hn) - max(vec4(b0), bn));

  vec4 f = texelFetch(uFlux, c, 0);
  f *= max(0.0, 1.0 - uDt * uFriction * (0.15 + 2.0 / (1.0 + d0 * 25.0)));
  f += uDt * uGravity * hf * (vec4(h0) - hn);
  f = max(f, vec4(0.0));

  // 閉鎖壁
  if (c.y == 0) f.x = 0.0;
  if (c.x == uGrid.x - 1) f.y = 0.0;
  if (c.y == uGrid.y - 1) f.z = 0.0;
  if (c.x == 0) f.w = 0.0;

  // 海境界スポンジ：戻ってくる波を吸収（240Hz 基準の減衰率をステップ幅に合わせて換算）
  float sp = spongeAt(c);
  f *= pow(1.0 - 0.10 * sp * sp, 240.0 * uDt);

  // セル内の水量を超えて流出させない
  float total = f.x + f.y + f.z + f.w;
  if (total > 0.0) f *= min(1.0, d0 * cellArea() / (total * uDt));

  outColor = f;
}
