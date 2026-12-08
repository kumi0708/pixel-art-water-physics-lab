// 岩・植物：根元のセルの地形変化（侵食・堆積）に合わせて上下し、植物は風で揺れる
in vec3 aBase;    // (x, z, 配置時のセル高さ)
in float aSway;
in vec3 color;
uniform float uWind;
out vec3 vWorld;
out vec3 vNormal;
out vec3 vColor;
void main() {
  float now = fetchCell(uTerrain, cellOf(aBase.xy)).r;
  vec3 p = position;
  p.y += now - aBase.z;
  float sw = aSway * uWind;
  p.x += sin(uTime * 1.7 + aBase.x * 0.7 + aBase.y * 0.4) * sw;
  p.z += cos(uTime * 1.3 + aBase.y * 0.6) * sw * 0.6;
  vNormal = normalize(mat3(modelMatrix) * normal);
  vColor = color;
  vec4 world = modelMatrix * vec4(p, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
