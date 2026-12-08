// 物理パス共通ヘッダー（GLSL ES 3.00）
// texel (i, j) = セル (x 方向 i, z 方向 j)。北 N = -Z, 東 E = +X, 南 S = +Z, 西 W = -X
precision highp float;
precision highp int;
precision highp sampler2D;

uniform ivec2 uGrid;        // グリッドのセル数
uniform float uCell;        // セル幅 L [m]
uniform float uDt;          // 物理ステップ [s]
uniform float uGravity;     // 重力加速度 [m/s^2]
uniform vec4 uSeaEdges;     // 海境界（N, E, S, W）: 1 = スポンジ層で外洋に接続
uniform float uSpongeWidth; // スポンジ層の幅 [m]

out vec4 outColor;

const ivec2 OFF_N = ivec2(0, -1);
const ivec2 OFF_E = ivec2(1, 0);
const ivec2 OFF_S = ivec2(0, 1);
const ivec2 OFF_W = ivec2(-1, 0);

bool inside(ivec2 c) {
  return c.x >= 0 && c.y >= 0 && c.x < uGrid.x && c.y < uGrid.y;
}

// 領域外は端のセルの値（地形・水深の勾配計算用）
vec4 fetchClamped(sampler2D t, ivec2 c) {
  return texelFetch(t, clamp(c, ivec2(0), uGrid - 1), 0);
}

// 領域外は 0（流量など、閉鎖壁の外には何もない量）
vec4 fetchOrZero(sampler2D t, ivec2 c) {
  return inside(c) ? texelFetch(t, c, 0) : vec4(0.0);
}

vec2 cellCenter(ivec2 c) {
  return (vec2(c) + 0.5) * uCell;
}

float cellArea() {
  return uCell * uCell;
}

// 海境界スポンジの強さ（0: 内部、1: 境界）
float spongeAt(ivec2 c) {
  vec2 p = cellCenter(c);
  float w = float(uGrid.x) * uCell;
  float s = 0.0;
  s = max(s, uSeaEdges.x * clamp(1.0 - p.y / uSpongeWidth, 0.0, 1.0));
  s = max(s, uSeaEdges.y * clamp(1.0 - (w - p.x) / uSpongeWidth, 0.0, 1.0));
  s = max(s, uSeaEdges.z * clamp(1.0 - (w - p.y) / uSpongeWidth, 0.0, 1.0));
  s = max(s, uSeaEdges.w * clamp(1.0 - p.x / uSpongeWidth, 0.0, 1.0));
  return s;
}

// ブラシの重み：hardness = 1 - falloff（0..0.95）
float brushWeight(float dist, float radius, float hardness) {
  if (dist >= radius) return 0.0;
  return 1.0 - smoothstep(radius * hardness, radius, dist);
}
