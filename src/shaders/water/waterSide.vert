// ジオラマ側面の水：地形から水面までの縦の板
in float aTop;
out vec3 vWorld;
out float vDepth;
void main() {
  ivec2 c = cellOf(position.xz);
  float b = fetchCell(uTerrain, c).r;
  float d = fetchCell(uWater, c).r;
  vec3 p = vec3(position.x, aTop > 0.5 && d > 0.003 ? b + d : b, position.z);
  vDepth = d;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
