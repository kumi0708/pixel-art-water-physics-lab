// 初期状態のアップロード用コピー
uniform sampler2D uSource;
void main() {
  outColor = texelFetch(uSource, ivec2(gl_FragCoord.xy), 0);
}
