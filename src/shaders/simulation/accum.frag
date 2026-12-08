// 9. 収支記録パス：外部ソースによる水の出入りと河川からの土砂供給をセルごとに累積する（体積 m^3）
uniform sampler2D uAccum;
uniform sampler2D uVelocity;
uniform float uRiverSediment;
uniform float uMorph;
uniform float uSedimentOn;

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 a = texelFetch(uAccum, c, 0);
  float src = texelFetch(uVelocity, c, 0).w * cellArea();
  vec2 p = cellCenter(c);
  float river = riverRate(p);
  if (spongeAt(c) > 0.0) a.r += src;
  else if (river > 0.0) a.g += src;
  else a.b += src;
  a.a += uSedimentOn * uDt * river * uRiverSediment * uMorph * cellArea();
  outColor = a;
}
