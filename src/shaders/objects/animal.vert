// 生き物（インスタンス描画）：位置・向き・アニメーション位相は CPU の簡単な行動 AI が決め、
// 高さは GPU の地形・水テクスチャから取る（侵食で地形が変わっても、波が来ても追従する）
in vec4 aPose;   // (x, z, 向き [rad], 位相)
in vec4 aInfo;   // (大きさ, 高度, 移動中 0..1, 高さモード)
in vec4 aExtra;  // (機首の上下 [rad], 置き換え色 rgb)
in float aPart;  // 0 胴体, 1 左脚, 2 右脚, 3 左翼, 4 右翼, 5 はさみ, 6 頭, 7 尾びれ（左右）, 8 傘（拍動）, 9 触手, 10 尾びれ（上下）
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
  } else if (aPart > 5.5 && aPart < 6.5) {
    p.y += sin(ph * 0.5) * 0.01;
  } else if (aPart > 6.5 && aPart < 7.5) {
    // 魚の尾：後ろほど大きく左右に振る
    p.z += sin(ph) * max(-p.x, 0.0) * 0.8;
  } else if (aPart > 7.5 && aPart < 8.5) {
    // クラゲの傘：広がる・すぼむ
    float k = 1.0 + 0.18 * sin(ph);
    p.xz *= k;
    p.y *= 2.0 - k;
  } else if (aPart > 8.5 && aPart < 9.5) {
    // 触手：下ほど揺れる
    float dn = max(-p.y, 0.0);
    p.x += sin(ph * 0.7 + dn * 8.0) * dn * 0.35;
    p.z += cos(ph * 0.6 + dn * 7.0) * dn * 0.25;
  } else if (aPart > 9.5) {
    // イルカの尾びれ：上下に打つ
    p.y += sin(ph) * max(-p.x - 0.2, 0.0) * 0.6;
  }
  p *= aInfo.x;
  // 機首の上下（ローカル Z 軸まわり）
  float ct = cos(aExtra.x);
  float st = sin(aExtra.x);
  p = vec3(p.x * ct - p.y * st, p.x * st + p.y * ct, p.z);
  n = vec3(n.x * ct - n.y * st, n.x * st + n.y * ct, n.z);
  // 向き（ローカル +X が進行方向）
  float c = cos(aPose.z);
  float s = sin(aPose.z);
  vec3 r = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c);
  vec3 rn = vec3(n.x * c - n.z * s, n.y, n.x * s + n.z * c);

  vec2 xz = aPose.xy;
  float b = sampleBilinear(uTerrain, xz).r;
  float d = max(sampleBilinear(uWater, xz).r, 0.0);
  float mode = aInfo.w;
  float y = b;
  if (mode > 0.5 && mode < 1.5) {
    if (d > 0.05) y = b + d - 0.06 * aInfo.x;   // 浮いて泳ぐ
  } else if (mode > 1.5 && mode < 2.5) {
    y = max(b + d, 0.0) + aInfo.y;                // 空を飛ぶ
  } else if (mode > 2.5 && mode < 3.5) {
    // 水中を泳ぐ：水深の割合の高さ。水面から出ないように抑える
    y = b + d * aInfo.y;
    y = min(y, b + d - 0.1 * aInfo.x);
    y = max(y, b + 0.04 * aInfo.x);
  } else if (mode > 3.5) {
    y = b + d + aInfo.y;                          // 水面基準（ジャンプ）
    y = max(y, b + 0.05);
  }
  vec3 world = vec3(xz.x, y, xz.y) + r;
  // マゼンタの頂点色は個体ごとの色に置き換える
  vColor = (color.r > 0.99 && color.g < 0.01 && color.b > 0.99) ? aExtra.yzw : color;
  vNormal = rn;
  vWorld = world;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}
