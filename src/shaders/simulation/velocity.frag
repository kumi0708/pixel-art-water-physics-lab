// 3. 速度パス：セルを通過した流量から流速を求め、外部ソースによる水深変化を記録する
uniform sampler2D uWaterOld;
uniform sampler2D uWaterNew;
uniform sampler2D uFlux;
uniform float uMaxSpeed;

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  float d0 = texelFetch(uWaterOld, c, 0).r;
  float d1 = texelFetch(uWaterNew, c, 0).r;
  vec4 fc = texelFetch(uFlux, c, 0);
  vec4 fN = fetchOrZero(uFlux, c + OFF_N);
  vec4 fE = fetchOrZero(uFlux, c + OFF_E);
  vec4 fS = fetchOrZero(uFlux, c + OFF_S);
  vec4 fW = fetchOrZero(uFlux, c + OFF_W);

  float fin = fN.z + fE.w + fS.x + fW.y;
  float fout = fc.x + fc.y + fc.z + fc.w;

  float dm = max(0.5 * (d0 + d1), 0.002);
  vec2 v = vec2((fW.y - fc.w) + (fc.y - fE.w), (fN.z - fc.x) + (fc.z - fS.x)) * 0.5 / (uCell * dm);
  float sv = length(v);
  if (sv > uMaxSpeed) v *= uMaxSpeed / sv;

  // 流れ以外（海境界・河川・ブラシ・負水深の切り捨て）による水深変化
  float source = d1 - d0 - uDt * (fin - fout) / cellArea();
  outColor = vec4(v, d0, source);
}
