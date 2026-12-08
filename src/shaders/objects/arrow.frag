in float vSpeed;
void main() {
  if (vSpeed <= 0.0) discard;
  gl_FragColor = vec4(mix(vec3(1.0), turbo(vSpeed), 0.6), 1.0);
}
