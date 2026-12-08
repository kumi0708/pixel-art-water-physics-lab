// 地形の色：白い珊瑚砂・濡れた砂・海底・露出した岩盤・草地・泡の跡・水底のコースティクス（配色は独自の南国風）
uniform int uDebugMode;
uniform vec4 uDebugRange;   // (min, max, scale, 0)
in vec3 vWorld;
in vec3 vNormal;
in vec4 vTerrainState;
in vec4 vWaterState;

float surfaceH(vec2 xz) {
  return sampleBilinear(uTerrain, xz).r + sampleBilinear(uWater, xz).r;
}

// 水底のコースティクス：シミュレーションの水面の曲率（波の山がレンズになって光を集める）と、
// 水面高で位相がずれる網目模様。静水では模様が止まり、波が通ると揺れる
float caustics(vec2 xz, float d) {
  if (d < 0.02) return 0.0;
  float e = uCell * 1.5;
  float h0 = surfaceH(xz);
  float lap = (surfaceH(xz + vec2(e, 0.0)) + surfaceH(xz - vec2(e, 0.0)) + surfaceH(xz + vec2(0.0, e)) + surfaceH(xz - vec2(0.0, e)) - 4.0 * h0) / (e * e);
  float focus = clamp(-lap * 0.6, 0.0, 1.0);
  float n1 = vnoise(xz * 1.7 + vec2(h0 * 7.0, -h0 * 5.0));
  float n2 = vnoise(xz * 2.9 - vec2(h0 * 4.0, h0 * 6.0) + 11.0);
  float web = max(1.0 - abs(n1 - 0.5) * 9.0, 1.0 - abs(n2 - 0.5) * 9.0);
  float atten = exp(-d * 0.9) * smoothstep(0.02, 0.12, d);
  return clamp(web * 0.55 + focus, 0.0, 1.0) * atten;
}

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
    col = band3(vec3(0.8, 0.66, 0.6), vec3(0.95, 0.86, 0.74), vec3(1.0, 0.95, 0.85), l);
    // 小さな砂紋と小石
    if (b > -0.1 && b < 0.45) col *= 1.0 - 0.05 * step(0.8, sin((xz.x * 0.8 + xz.y * 0.35) * 20.0 + vnoise(xz * 0.9) * 10.0));
    // 貝殻のかけら（白・ピンク）
    float hp = hash21(px);
    if (b > -0.2 && hp > 0.992) col = hp > 0.996 ? vec3(1.0, 0.78, 0.8) : vec3(0.99, 0.98, 0.95);
    // 高い所のなだらかな面は草地
    float grassy = step(1.35, b) * step(0.86, n.y) * step(0.45, vnoise(xz * 0.7) + (b - 1.35) * 0.3);
    if (grassy > 0.5) col = band3(vec3(0.2, 0.44, 0.28), vec3(0.3, 0.6, 0.32), vec3(0.45, 0.74, 0.36), l);
    // 濡れた砂（水が引いてもしばらく暗い）
    col = mix(col, vec3(0.78, 0.68, 0.6) * (0.85 + 0.2 * l), clamp(w.a, 0.0, 1.0) * 0.72);
    // 海底：くすんだ砂と海藻
    if (b < -0.4) {
      col = mix(col, vec3(0.86, 0.82, 0.72), 0.6);
      // 海草の茂み
      float wd = vnoise(xz * 0.55 + 3.0) * 0.7 + vnoise(xz * 1.9) * 0.3;
      if (wd > 0.64) col = wd > 0.7 ? vec3(0.18, 0.45, 0.36) : vec3(0.3, 0.58, 0.42);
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
    // 水底のコースティクス（太陽光の色で段階的に明るくする）
    float ca = caustics(xz, w.r);
    if (ca > 0.55) col = mix(col, uSunColor, 0.42);
    else if (ca > 0.3) col = mix(col, uSunColor, 0.18);
    // 打ち寄せた波が残した泡の跡
    float lace = vnoise(xz * 6.0) * 0.6 + hash21(px) * 0.4;
    if (w.r < 0.004 && w.g > 0.12 + 0.55 * lace) col = w.g > 0.3 + 0.5 * lace ? vec3(0.965, 0.975, 0.945) : vec3(0.86, 0.89, 0.83);
  }
  col = gridOverlay(col, xz);
  col = brushOverlay(col, xz);
  gl_FragColor = vec4(col, 1.0);
}
