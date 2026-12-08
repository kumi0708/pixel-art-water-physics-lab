// 地形ブラシ（フレームごとに 1 回）：1 上げる 2 下げる 3 平滑化 4 岩を足す 5 矩形を指定高さまで下げる（ダム撤去）
uniform sampler2D uTerrain;
uniform int uMode;
uniform vec4 uBrush;        // (x, z, 半径, 量 [m])
uniform float uHardness;
uniform vec4 uRect;         // (x0, z0, x1, z1)
uniform float uRectHeight;

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 t = texelFetch(uTerrain, c, 0);
  float b = t.r;
  float r = t.g;
  vec2 p = cellCenter(c);
  if (uMode == 5) {
    if (p.x >= uRect.x && p.x <= uRect.z && p.y >= uRect.y && p.y <= uRect.w) {
      b = min(b, uRectHeight);
      r = min(r, b - 0.3);
    }
  } else {
    float a = uBrush.w * brushWeight(distance(p, uBrush.xy), uBrush.z, uHardness);
    if (uMode == 1) {
      b += a;
    } else if (uMode == 2) {
      b = max(b - a, r);
    } else if (uMode == 3) {
      float avg = 0.25 * (fetchClamped(uTerrain, c + OFF_N).r + fetchClamped(uTerrain, c + OFF_E).r
                        + fetchClamped(uTerrain, c + OFF_S).r + fetchClamped(uTerrain, c + OFF_W).r);
      b = max(mix(b, avg, clamp(a * 20.0, 0.0, 1.0)), r);
    } else if (uMode == 4) {
      if (a > 0.0) {
        r = max(r, b) + a;
        b = max(b, r);
      }
    }
  }
  outColor = vec4(b, r, t.b, t.a);
}
