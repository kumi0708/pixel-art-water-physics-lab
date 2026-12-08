// 低解像度の描画結果を Nearest で拡大し、色数の量子化と順序ディザリングを掛ける
uniform sampler2D uScene;
uniform vec2 uLowRes;
uniform float uLevels;    // 0 = 量子化なし
uniform float uDither;
in vec2 vUv;

float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[i]) + 0.5) / 16.0 - 0.5;
}

void main() {
  // 低解像度の画素中心を参照（Nearest 拡大）
  vec2 px = floor(vUv * uLowRes);
  vec3 c = texture(uScene, (px + 0.5) / uLowRes).rgb;
  if (uLevels > 0.5) {
    float steps = uLevels - 1.0;
    if (uDither > 0.5) c += bayer4(px) / steps;
    c = floor(clamp(c, 0.0, 1.0) * steps + 0.5) / steps;
  } else if (uDither > 0.5) {
    c += bayer4(px) / 64.0;
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
