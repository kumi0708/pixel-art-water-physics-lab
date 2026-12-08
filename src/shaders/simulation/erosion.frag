// 6. 侵食パス：運搬能力と浮遊土砂量を比べ、河床と浮遊土砂の交換量を決める（交換量テクスチャに出力）
// 運搬能力・取り込み・沈降・岩盤・BMAX の式は godot-pixel-beach-water（MIT, MadManBroz）sim.gd MORPH_SHADER を基に改変
uniform sampler2D uTerrain;   // R = 地表, G = 岩盤, B = 侵食しやすさ
uniform sampler2D uWater;     // R = 水深, B = 浮遊土砂（河床換算）
uniform sampler2D uVelocity;  // (vx, vz, d0, source)
uniform float uMorph;
uniform float uErosionRate;   // Ke [1/s]
uniform float uDepositionRate;// Kd [1/s]
uniform float uCapacity;      // Kc
uniform float uThreshold;     // 移動限界流速 [m/s]
uniform float uRockFactor;    // 岩盤の削れやすさ（1 / BedrockResistance）
uniform float uBedMax;        // 1 ステップの河床変化の上限 [m]

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 t = texelFetch(uTerrain, c, 0);
  float b0 = t.r;
  float r0 = t.g;
  vec4 w = texelFetch(uWater, c, 0);
  float d1 = w.r;
  vec4 vel = texelFetch(uVelocity, c, 0);
  vec2 v = vel.xy;
  float d0 = vel.z;

  float M = max(uMorph, 1.0);
  float s = w.b / M;                // 真の浮遊土砂量
  float u = length(v);

  // 河床勾配（閉鎖壁の外は自セル）
  float bE = inside(c + OFF_E) ? texelFetch(uTerrain, c + OFF_E, 0).r : b0;
  float bW = inside(c + OFF_W) ? texelFetch(uTerrain, c + OFF_W, 0).r : b0;
  float bN = inside(c + OFF_N) ? texelFetch(uTerrain, c + OFF_N, 0).r : b0;
  float bS = inside(c + OFF_S) ? texelFetch(uTerrain, c + OFF_S, 0).r : b0;
  vec2 gb = vec2(bE - bW, bS - bN) / (2.0 * uCell);
  float down = u > 1e-4 ? -dot(v / u, gb) : 0.0;   // 正：下り坂を流れている

  float uc = uThreshold / max(t.b, 0.05);
  float dm = max(0.5 * (d0 + d1), 0.002);
  float excess = max(u - uc, 0.0);
  float ce = min(uCapacity * excess * excess * clamp(1.0 + 3.0 * down, 0.25, 3.0), 0.08);
  float cap = d1 < 0.002 ? 0.0 : ce * min(dm, 0.5);   // 深い水は河床付近の層だけが土砂を巻き上げる

  float avail = max(b0 - r0, 0.0);   // 岩盤より上の砂
  float erS = 0.0;
  float erR = 0.0;
  float dp = 0.0;
  if (cap > s) {
    float want = uErosionRate * uDt * (cap - s);
    erS = min(want, 0.2 * avail / M);
    if (avail < 0.002) erR = (want - erS) * uRockFactor;
  } else {
    dp = d1 < 0.002 ? s : uDepositionRate * uDt * (s - cap);
  }
  // 1 ステップの河床変化を制限（取り込み・沈降量そのものを制限するので質量は保存される）
  float lim = uBedMax / M;
  erS = min(erS, lim);
  erR = min(erR, lim);
  dp = min(dp, lim);
  // 海境界スポンジは人工的な境界なので侵食・堆積させない
  float k = 1.0 - spongeAt(c);
  erS *= k;
  erR *= k;
  dp *= k;

  float dBed = M * (dp - erS - erR);
  outColor = vec4(dBed, -M * erR, -dBed, 0.0);
}
