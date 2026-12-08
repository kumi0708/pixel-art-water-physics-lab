// 4. 泡パス：シミュレーション結果（水位上昇・水面勾配・フルード数・渦度）から泡を生成し、流れで移流・減衰させる
// 砕波の判定式は godot-pixel-beach-water（MIT, MadManBroz）sim.gd DEPTH_SHADER を基に一般化
uniform sampler2D uTerrain;
uniform sampler2D uWater;     // R = 新しい水深、G = 前ステップの泡
uniform sampler2D uVelocity;  // (vx, vz, d0, source)
uniform float uFoamStrength;
uniform float uFoamDecay;

// 泡の双線形サンプリング（セル単位の連続座標）
float foamAt(vec2 q) {
  vec2 p = q - 0.5;
  vec2 i = floor(p);
  vec2 f = p - i;
  ivec2 c = ivec2(i);
  float a = fetchClamped(uWater, c).g;
  float b = fetchClamped(uWater, c + ivec2(1, 0)).g;
  float d = fetchClamped(uWater, c + ivec2(0, 1)).g;
  float e = fetchClamped(uWater, c + ivec2(1, 1)).g;
  return mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
}

// 濡れている近傍の水面高（乾いた近傍は自セルの水面で代用し、汀線で誤った勾配を作らない）
float wetSurface(ivec2 n, float hSelf) {
  if (!inside(n)) return hSelf;
  float d = texelFetch(uWater, n, 0).r;
  return d > 0.003 ? texelFetch(uTerrain, n, 0).r + d : hSelf;
}

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 w = texelFetch(uWater, c, 0);
  float d1 = w.r;
  vec4 vel = texelFetch(uVelocity, c, 0);
  vec2 v = vel.xy;
  float d0 = vel.z;
  float b0 = texelFetch(uTerrain, c, 0).r;
  // 流れの収束による水位上昇速度（外部ソースは除く）
  float rise = (d1 - d0 - vel.w) / uDt;
  float sp = spongeAt(c);

  float foam;
  if (d1 > 0.003) {
    // セミラグランジュ移流＋指数減衰
    vec2 back = vec2(c) + 0.5 - v * uDt / uCell;
    foam = foamAt(back) * exp(-uDt / uFoamDecay);

    float h0 = b0 + d1;
    vec2 grad = vec2(wetSurface(c + OFF_E, h0) - wetSurface(c + OFF_W, h0),
                     wetSurface(c + OFF_S, h0) - wetSurface(c + OFF_N, h0)) / (2.0 * uCell);

    // 砕波：浅瀬で水位が急上昇する波の前面
    float breaking = clamp((rise - 0.25 - 0.9 * d1) * 1.8, 0.0, 1.0) * step(d1, 0.9) * step(0.03, d0);
    // 波面の急勾配
    float steep = clamp((length(grad) - 0.35) * 3.0, 0.0, 1.0) * step(0.02, d1);
    // 浅瀬の射流（遡上・引き波・早瀬）
    float froude = length(v) / sqrt(uGravity * max(d1, 1e-4));
    float rapid = clamp((froude - 1.6) * 1.2, 0.0, 1.0) * step(d1, 0.5) * step(0.06, d1);
    // 障害物まわりの渦度
    vec2 vN = fetchClamped(uVelocity, c + OFF_N).xy;
    vec2 vE = fetchClamped(uVelocity, c + OFF_E).xy;
    vec2 vS = fetchClamped(uVelocity, c + OFF_S).xy;
    vec2 vW = fetchClamped(uVelocity, c + OFF_W).xy;
    float curl = ((vE.y - vW.y) - (vS.x - vN.x)) / (2.0 * uCell);
    float obstacle = clamp((abs(curl) - 6.0) * 0.3, 0.0, 1.0) * step(0.08, d1);

    foam += uDt * uFoamStrength * (18.0 * breaking + 8.0 * steep + 2.5 * rapid + 2.0 * obstacle) * (1.0 - sp);
  } else {
    // 水が引いた砂の上に泡の跡が残る
    foam = w.g * exp(-uDt / 4.5);
  }
  foam = clamp(foam, 0.0, 1.0);
  float wet = d1 > 0.004 ? 1.0 : max(0.0, w.a - uDt / 12.0);
  outColor = vec4(d1, foam, w.b, wet);
}
