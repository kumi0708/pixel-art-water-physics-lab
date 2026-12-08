// フルスクリーン三角形（物理パス用）
in vec3 position;
void main() {
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
