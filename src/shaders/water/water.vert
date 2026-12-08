// 水面メッシュ：頂点の高さ = 地形 + 水深（GPU テクスチャから取得）。乾いた頂点は地面の下へ沈める
out vec3 vWorld;
out float vDepth;
void main() {
  ivec2 c = cellOf(position.xz);
  float b = fetchCell(uTerrain, c).r;
  float d = fetchCell(uWater, c).r;
  vec3 p = vec3(position.x, d > 0.003 ? b + d + 0.015 : b - 0.06, position.z);
  vDepth = d;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
