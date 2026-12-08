// 描画シェーダー共通：GPU 状態テクスチャの参照、帯状ライティング、ブラシ表示、反射用クリップ
uniform sampler2D uTerrain;   // R 地表, G 岩盤, B 侵食しやすさ, A 累積変化
uniform sampler2D uWater;     // R 水深, G 泡, B 浮遊土砂, A 濡れ度
uniform sampler2D uVelocity;  // (vx, vz, d0, source)
uniform ivec2 uGrid;
uniform float uCell;
uniform float uTime;
uniform vec2 uClip;           // (有効, 高さ) 反射描画時に水面より下を捨てる
uniform vec3 uLightDir;
uniform float uShowGrid;
uniform vec4 uBrushCursor;    // (x, z, 半径, 表示)
uniform float uBrushHardness;
uniform float uPixelWorld;    // 低解像度 1 画素のワールド上の大きさ
uniform float uMorph;         // 表示用：Morphological Factor
uniform vec3 uSkyColor;       // 水面に映る空の色（時間帯）
uniform vec3 uSunColor;       // 太陽光の色（時間帯）

ivec2 cellOf(vec2 xz) {
  return clamp(ivec2(floor(xz / uCell)), ivec2(0), uGrid - 1);
}

vec4 fetchCell(sampler2D t, ivec2 c) {
  return texelFetch(t, clamp(c, ivec2(0), uGrid - 1), 0);
}

// セル中心を格子点とする双線形補間（状態テクスチャは Nearest なのでシェーダーで補間する）
vec4 sampleBilinear(sampler2D t, vec2 xz) {
  vec2 p = xz / uCell - 0.5;
  vec2 fl = floor(p);
  vec2 f = p - fl;
  ivec2 i = ivec2(fl);
  vec4 a = fetchCell(t, i);
  vec4 b = fetchCell(t, i + ivec2(1, 0));
  vec4 c = fetchCell(t, i + ivec2(0, 1));
  vec4 d = fetchCell(t, i + ivec2(1, 1));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x), f.y);
}

// ピクセルアート向けの 3 段階ライティング
vec3 band3(vec3 dark, vec3 mid, vec3 lit, float l) {
  return l < 0.12 ? dark : (l < 0.55 ? mid : lit);
}

#ifdef SCENE_FRAGMENT
void clipReflection(vec3 wp) {
  if (uClip.x > 0.5 && wp.y < uClip.y - 0.02) discard;
}
#endif

// ブラシの位置と影響範囲を 1 画素幅の輪で描く
vec3 brushOverlay(vec3 col, vec2 xz) {
  if (uBrushCursor.w < 0.5) return col;
  float d = distance(xz, uBrushCursor.xy);
  float w = max(uPixelWorld, 0.02);
  if (abs(d - uBrushCursor.z) < w) return mix(col, vec3(1.0, 0.97, 0.85), 0.85);
  float inner = uBrushCursor.z * uBrushHardness;
  if (uBrushHardness > 0.05 && abs(d - inner) < w * 0.7 && mod(floor(atan(xz.y - uBrushCursor.y, xz.x - uBrushCursor.x) * 12.0), 2.0) < 0.5) {
    return mix(col, vec3(1.0, 0.97, 0.85), 0.5);
  }
  if (d < w * 1.5) return vec3(1.0, 0.95, 0.7);
  return col;
}

// シミュレーショングリッドの表示（8 セルごとに濃く）
vec3 gridOverlay(vec3 col, vec2 xz) {
  if (uShowGrid < 0.5) return col;
  vec2 q = xz / uCell;
  vec2 fq = abs(fract(q + 0.5) - 0.5) * uCell;
  float w = max(uPixelWorld * 0.5, 0.004);
  if (fq.x < w || fq.y < w) {
    vec2 big = abs(fract(q / 8.0 + 0.5) - 0.5) * uCell * 8.0;
    float strong = (big.x < w || big.y < w) ? 0.45 : 0.18;
    return mix(col, vec3(0.05, 0.08, 0.1), strong);
  }
  return col;
}

// ---- デバッグ用カラーマップ
vec3 turbo(float t) {
  t = clamp(t, 0.0, 1.0);
  const vec4 kR = vec4(0.13572138, 4.61539260, -42.66032258, 132.13108234);
  const vec4 kG = vec4(0.09140261, 2.19418839, 4.84296658, -14.18503333);
  const vec4 kB = vec4(0.10667330, 12.64194608, -60.58204836, 110.36276771);
  const vec2 kR2 = vec2(-152.94239396, 59.28637943);
  const vec2 kG2 = vec2(4.27729857, 2.82956604);
  const vec2 kB2 = vec2(-89.90310912, 27.34824973);
  vec4 v4 = vec4(1.0, t, t * t, t * t * t);
  vec2 v2 = v4.zw * v4.z;
  return vec3(dot(v4, kR) + dot(v2, kR2), dot(v4, kG) + dot(v2, kG2), dot(v4, kB) + dot(v2, kB2));
}

vec3 diverging(float t) {
  // -1 青 … 0 白 … +1 赤
  t = clamp(t, -1.0, 1.0);
  return t < 0.0 ? mix(vec3(0.95), vec3(0.15, 0.35, 0.85), -t) : mix(vec3(0.95), vec3(0.85, 0.2, 0.15), t);
}

vec3 hueColor(float a) {
  vec3 k = vec3(0.0, 2.0 / 3.0, 1.0 / 3.0);
  return clamp(abs(fract(a + k) * 6.0 - 3.0) - 1.0, 0.0, 1.0);
}
