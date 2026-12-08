// 地形の色：砂・濡れた砂・海底・露出した岩盤・草地・泡の跡（配色は godot-pixel-beach-water（MIT）shaders.gd を参考）
uniform int uDebugMode;
uniform vec4 uDebugRange;   // (min, max, scale, 0)
in vec3 vWorld;
in vec3 vNormal;
in vec4 vTerrainState;
in vec4 vWaterState;

vec3 debugColor(int m, vec4 t, vec4 w, vec2 xz) {
  float lo = uDebugRange.x;
  float hi = uDebugRange.y;
  if (m == 1) return w.r > 0.003 ? turbo(w.r / hi) : vec3(0.25);
  if (m == 2) return w.r > 0.003 ? turbo((t.r + w.r - lo) / (hi - lo)) : vec3(0.25);
  if (m == 3) return turbo((t.r - lo) / (hi - lo));
  vec4 v = fetchCell(uVelocity, cellOf(xz));
  if (m == 4) return w.r > 0.003 ? turbo(length(v.xy) / hi) : vec3(0.25);
  if (m == 5) {
    float sp = length(v.xy);
    vec3 hc = hueColor(atan(v.y, v.x) / 6.2831853 + 0.5);
    return w.r > 0.003 ? mix(vec3(0.3), hc, clamp(sp / hi, 0.0, 1.0)) : vec3(0.22);
  }
  if (m == 6) return mix(vec3(0.05, 0.12, 0.25), vec3(1.0), clamp(w.g, 0.0, 1.0));
  if (m == 7) return w.r > 0.003 || w.b > 0.0 ? turbo(w.b / max(uMorph, 1.0) / hi) : vec3(0.25);
  if (m == 8) return t.a < 0.0 ? diverging(t.a / hi) : vec3(0.92);
  if (m == 9) return t.a > 0.0 ? diverging(t.a / hi) : vec3(0.92);
  if (m == 10) {
    float thick = t.r - t.g;
    return thick < 0.01 ? vec3(0.35, 0.3, 0.28) : turbo(1.0 - thick / hi);
  }
  return vec3(1.0, 0.0, 1.0);
}

void main() {
  clipReflection(vWorld);
  vec2 xz = vWorld.xz;
  vec4 t = vTerrainState;
  vec4 w = sampleBilinear(uWater, xz);
  vec3 n = normalize(vNormal);
  float l = dot(n, normalize(uLightDir));
  vec3 col;

  if (uDebugMode > 0) {
    col = debugColor(uDebugMode, fetchCell(uTerrain, cellOf(xz)), fetchCell(uWater, cellOf(xz)), xz);
    col *= 0.78 + 0.22 * step(0.3, l);
  } else {
    float b = vWorld.y;
    vec2 px = floor(xz / max(uPixelWorld, 0.01));
    // 乾いた砂：3 段階の明るさ
    col = band3(vec3(0.78, 0.54, 0.34), vec3(0.93, 0.70, 0.45), vec3(0.99, 0.83, 0.56), l);
    // 小さな砂紋と小石
    if (b > -0.1 && b < 0.45) col *= 1.0 - 0.05 * step(0.8, sin((xz.x * 0.8 + xz.y * 0.35) * 20.0 + vnoise(xz * 0.9) * 10.0));
    if (b > -0.2 && hash21(px) > 0.99) col = vec3(0.4, 0.28, 0.18);
    // 高い所のなだらかな面は草地
    float grassy = step(1.35, b) * step(0.86, n.y) * step(0.45, vnoise(xz * 0.7) + (b - 1.35) * 0.3);
    if (grassy > 0.5) col = band3(vec3(0.42, 0.46, 0.24), vec3(0.56, 0.6, 0.3), vec3(0.68, 0.7, 0.36), l);
    // 濡れた砂（水が引いてもしばらく暗い）
    col = mix(col, vec3(0.76, 0.59, 0.4) * (0.85 + 0.2 * l), clamp(w.a, 0.0, 1.0) * 0.72);
    // 海底：くすんだ砂と海藻
    if (b < -0.4) {
      col = mix(col, vec3(0.76, 0.62, 0.42), 0.6);
      float wd = vnoise(xz * 0.55 + 3.0) * 0.7 + vnoise(xz * 1.9) * 0.3;
      if (wd > 0.62) col = wd > 0.68 ? vec3(0.15, 0.33, 0.25) : vec3(0.21, 0.41, 0.3);
    }
    // 露出した岩盤（砂が削られた場所・岩）
    float thick = t.r - t.g;
    if (thick < 0.06) {
      float cr = vnoise(xz * 3.1) * 0.6 + vnoise(xz * 9.0) * 0.4;
      vec3 rc = band3(vec3(0.34, 0.29, 0.25), vec3(0.47, 0.41, 0.35), vec3(0.58, 0.5, 0.42), l);
      if (cr > 0.66) rc *= 0.8;
      rc = mix(rc, rc * vec3(0.8, 0.86, 0.88), clamp(w.a, 0.0, 1.0) * 0.6);
      col = mix(rc, col, smoothstep(0.015, 0.06, thick));
    }
    // 打ち寄せた波が残した泡の跡
    float lace = vnoise(xz * 6.0) * 0.6 + hash21(px) * 0.4;
    if (w.r < 0.004 && w.g > 0.12 + 0.55 * lace) col = w.g > 0.3 + 0.5 * lace ? vec3(0.965, 0.975, 0.945) : vec3(0.86, 0.89, 0.83);
  }
  col = gridOverlay(col, xz);
  col = brushOverlay(col, xz);
  gl_FragColor = vec4(col, 1.0);
}
