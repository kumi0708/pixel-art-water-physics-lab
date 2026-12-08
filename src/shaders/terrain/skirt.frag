// 側面の地層：砂の層と岩盤を描き分ける
in vec3 vWorld;
in float vBedrock;
in float vSurface;
void main() {
  clipReflection(vWorld);
  float y = vWorld.y;
  vec3 col;
  if (y < vBedrock) {
    float k = clamp((y + 4.5) / 4.0, 0.0, 1.0);
    col = mix(vec3(0.2, 0.18, 0.17), vec3(0.36, 0.32, 0.3), k);
    if (hash21(floor(vWorld.xz * 6.0) + floor(y * 6.0)) > 0.93) col *= 0.82;
  } else {
    float k = clamp((y - vBedrock) / max(vSurface - vBedrock, 0.1), 0.0, 1.0);
    col = mix(vec3(0.55, 0.38, 0.24), vec3(0.74, 0.54, 0.34), k);
    if (fract(y * 2.6) < 0.12) col *= 0.9;
  }
  gl_FragColor = vec4(col, 1.0);
}
