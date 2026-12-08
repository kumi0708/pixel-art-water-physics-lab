// 低解像度の描画結果を Nearest で拡大する最終パス。
// ・シーンが描かれていない画素（alpha = 0）には空（グラデーション・太陽・雲・星）を描く
// ・時間帯の色調（明部 / 暗部で別の色を掛けるスプリットトーン）
// ・色数の量子化と順序ディザリング
uniform sampler2D uScene;
uniform vec2 uLowRes;
uniform float uLevels;    // 0 = 量子化なし
uniform float uDither;
uniform float uTime;
uniform float uSkyOffset; // カメラの向き（雲を回転に合わせて流す）
uniform vec3 uSkyTop;
uniform vec3 uSkyHorizon;
uniform vec3 uCloud;
uniform vec3 uSunDisc;
uniform vec2 uSunScreen;
uniform float uStars;
uniform vec3 uGradeLit;
uniform vec3 uGradeShade;
uniform float uGradeOn;   // デバッグ表示中は色調を掛けない
in vec2 vUv;

float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  int m[16] = int[16](0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5);
  return (float(m[i]) + 0.5) / 16.0 - 0.5;
}

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

float vn(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

vec3 sky(vec2 px) {
  vec2 uv = px / uLowRes;
  float aspect = uLowRes.x / uLowRes.y;
  // 縦のグラデーションを 6 段の帯にする（ピクセルアート風）
  float t = clamp(uv.y, 0.0, 1.0);
  float band = floor(pow(t, 0.8) * 6.0) / 5.0;
  vec3 col = mix(uSkyHorizon, uSkyTop, band);
  // 星（低解像度の画素単位）
  if (uStars > 0.0 && hash(px) > 1.0 - 0.006 * uStars * t && t > 0.3) {
    float tw = step(0.4, hash(px + floor(uTime * 1.5)));
    col = mix(col, vec3(1.0, 0.98, 0.9), 0.6 + 0.4 * tw);
  }
  // 太陽（夜は月）：同心円の段で光輪を描く
  vec2 d = (uv - uSunScreen) * vec2(aspect, 1.0);
  float r = length(d);
  if (r < 0.055) col = uSunDisc;
  else if (r < 0.085) col = mix(col, uSunDisc, 0.45);
  else if (r < 0.13) col = mix(col, uSunDisc, 0.18);
  // 雲：横長のノイズを 2 段のしきい値で塗る。カメラの回転と時間で流れる
  vec2 cp = vec2(uv.x * aspect * 3.0 + uSkyOffset * 6.0 + uTime * 0.02, uv.y * 9.0);
  float cl = vn(cp) * 0.6 + vn(cp * 2.3 + 7.0) * 0.4;
  cl *= smoothstep(0.25, 0.55, t) * (1.0 - smoothstep(0.85, 1.0, t));
  if (cl > 0.62) col = mix(col, uCloud, 0.85);
  else if (cl > 0.55) col = mix(col, uCloud, 0.4);
  return col;
}

void main() {
  // 低解像度の画素中心を参照（Nearest 拡大）
  vec2 px = floor(vUv * uLowRes);
  vec4 s = texture(uScene, (px + 0.5) / uLowRes);
  vec3 c;
  if (s.a < 0.5) {
    c = sky(px);
  } else {
    c = s.rgb;
    if (uGradeOn > 0.5) {
      float lum = dot(c, vec3(0.3, 0.59, 0.11));
      c *= mix(uGradeShade, uGradeLit, smoothstep(0.25, 0.75, lum));
    }
  }
  if (uLevels > 0.5) {
    float steps = uLevels - 1.0;
    if (uDither > 0.5) c += bayer4(px) / steps;
    c = floor(clamp(c, 0.0, 1.0) * steps + 0.5) / steps;
  } else if (uDither > 0.5) {
    c += bayer4(px) / 64.0;
  }
  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
