// 生き物の色：帯状ライティング。水面より下の部分は、その上にある水の厚さに応じて水の色に沈める。
// （生き物は水面の後に描くので、水面の半透明に二重に覆われず、水中でも形と色が読める）
in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
void main() {
  clipReflection(vWorld);
  float l = dot(normalize(vNormal), normalize(uLightDir));
  vec3 col = band3(vColor * 0.6, vColor * 0.85, vColor * 1.08, l);
  // 黒目（色が真っ黒のパーツ）は陰影なし
  if (dot(vColor, vec3(1.0)) < 0.05) col = vec3(0.04);
  float d = sampleBilinear(uWater, vWorld.xz).r;
  if (d > 0.01 && uClip.x < 0.5) {
    float above = sampleBilinear(uTerrain, vWorld.xz).r + d - vWorld.y;
    if (above > 0.0) {
      float k = 1.0 - exp(-above * 1.5);
      // 2 段階に量子化してピクセルアートらしく
      k = k < 0.25 ? k * 0.6 : (k < 0.6 ? 0.35 : 0.35 + (k - 0.6) * 1.2);
      vec3 water = mix(vec3(0.45, 0.88, 0.9), vec3(0.1, 0.4, 0.68), clamp(above * 0.8, 0.0, 1.0));
      col = mix(col, water, clamp(k, 0.0, 0.85));
      // 水面すぐ下ではコースティクス風に少し明るく
      col += uSunColor * 0.06 * step(above, 0.25);
    }
  }
  gl_FragColor = vec4(col, 1.0);
}
