// 地形メッシュ：頂点の高さと法線を GPU の地形テクスチャから取得する（CPU で頂点を更新しない）
uniform int uDebugMode;
out vec3 vWorld;
out vec3 vNormal;
out vec4 vTerrainState;
out vec4 vWaterState;

bool liftToSurface(int m) {
  return m == 1 || m == 2 || m == 4 || m == 6 || m == 7;
}

void main() {
  ivec2 c = cellOf(position.xz);
  vec4 t = fetchCell(uTerrain, c);
  vec4 w = fetchCell(uWater, c);
  float bW = fetchCell(uTerrain, c + ivec2(-1, 0)).r;
  float bE = fetchCell(uTerrain, c + ivec2(1, 0)).r;
  float bN = fetchCell(uTerrain, c + ivec2(0, -1)).r;
  float bS = fetchCell(uTerrain, c + ivec2(0, 1)).r;
  vNormal = normalize(vec3(bW - bE, 2.0 * uCell, bN - bS));
  vec3 p = vec3(position.x, t.r, position.z);
  if (liftToSurface(uDebugMode) && w.r > 0.003) p.y += w.r;
  vTerrainState = t;
  vWaterState = w;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
