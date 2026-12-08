// 8. 浮遊土砂の更新：侵食パスの交換量を水テクスチャに反映
uniform sampler2D uWater;
uniform sampler2D uExchange;

void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 w = texelFetch(uWater, c, 0);
  float ds = texelFetch(uExchange, c, 0).b;
  outColor = vec4(w.r, w.g, max(w.b + ds, 0.0), w.a);
}
