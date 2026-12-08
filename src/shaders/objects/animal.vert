// 動物（インスタンス描画）：位置・向き・歩行位相は CPU の簡単な行動 AI が決め、
// 足元の高さは GPU の地形・水テクスチャから取る（侵食で地形が変わっても接地する）
in vec4 aPose;   // (x, z, 向き [rad], 歩行位相)
in vec4 aInfo;   // (大きさ, 高度, 移動中 0..1, 浮く 0/1)
in float aPart;  // 0 胴体, 1 左脚, 2 右脚, 3 左翼, 4 右翼, 5 はさみ, 6 頭
in vec3 color;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
void main() {
  vec3 p = position;
  vec3 n = normal;
  float ph = aPose.w;
  float moving = aInfo.z;
  // パーツごとのアニメーション
  if (aPart > 0.5 && aPart < 2.5) {
    float side = aPart < 1.5 ? 0.0 : 3.14159;
    p.y += max(0.0, sin(ph * 2.0 + side + p.x * 6.0)) * 0.025 * moving;
    p.x += sin(ph * 2.0 + side) * 0.015 * moving;
  } else if (aPart > 2.5 && aPart < 4.5) {
    // 羽ばたき：胴体からの距離に比例して上下
    p.y += sin(ph) * abs(p.z) * 0.9;
  } else if (aPart > 4.5 && aPart < 5.5) {
    p.y += max(0.0, sin(ph * 0.7)) * 0.02;
  } else if (aPart > 5.5) {
    p.y += sin(ph * 0.5) * 0.01;
  }
  p *= aInfo.x;
  float c = cos(aPose.z);
  float s = sin(aPose.z);
  // ローカル +X が進行方向
  vec3 r = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
  vec3 rn = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);
  vec2 xz = aPose.xy;
  float b = sampleBilinear(uTerrain, xz).r;
  float d = sampleBilinear(uWater, xz).r;
  float y = b;
  if (aInfo.w > 0.5 && d > 0.05) y = b + d - 0.06 * aInfo.x;   // 浮いて泳ぐ
  y = max(y, b) + aInfo.y;
  if (aInfo.y > 0.0) y = max(b + d, 0.0) + aInfo.y;               // 空を飛ぶ
  vec3 world = vec3(xz.x, y, xz.y) + r;
  vNormal = rn;
  vColor = color;
  vWorld = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
