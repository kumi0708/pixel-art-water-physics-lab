// ジオラマの側面：上端の頂点だけ地形テクスチャの高さに合わせる
in float aTop;
out vec3 vWorld;
out float vBedrock;
out float vSurface;
void main() {
  ivec2 c = cellOf(position.xz);
  vec4 t = fetchCell(uTerrain, c);
  vec3 p = position;
  if (aTop > 0.5) p.y = t.r;
  vBedrock = t.g;
  vSurface = t.r;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
