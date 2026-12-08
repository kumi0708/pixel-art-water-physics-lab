uniform float uTransparency;
in vec3 vWorld;
in float vDepth;
void main() {
  clipReflection(vWorld);
  if (vDepth < 0.003) discard;
  float k = clamp((vWorld.y + 2.4) / 2.4, 0.0, 1.0);
  vec3 c = mix(vec3(0.09, 0.38, 0.38), vec3(0.2, 0.64, 0.59), k);
  if (fract(vWorld.y * 3.0 + vWorld.x * 0.2) < 0.06) c *= 1.08;
  gl_FragColor = vec4(c, mix(1.0, 0.8, uTransparency));
}
