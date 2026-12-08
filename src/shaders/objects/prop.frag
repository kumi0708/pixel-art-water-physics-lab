in vec3 vWorld;
in vec3 vNormal;
in vec3 vColor;
void main() {
  clipReflection(vWorld);
  float l = dot(normalize(vNormal), normalize(uLightDir));
  vec3 col = band3(vColor * 0.55, vColor * 0.8, vColor * 1.05, l);
  gl_FragColor = vec4(col, 1.0);
}
