in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
void main() {
  clipReflection(vWorld);
  float l = dot(normalize(vNormal), normalize(uLightDir));
  vec3 col = band3(vColor * 0.6, vColor * 0.85, vColor * 1.08, l);
  // 黒目（色が真っ黒のパーツ）は陰影なし
  if (dot(vColor, vec3(1.0)) < 0.05) col = vec3(0.04);
  gl_FragColor = vec4(col, 1.0);
}
