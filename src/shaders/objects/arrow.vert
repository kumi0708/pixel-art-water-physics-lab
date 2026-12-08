// 流向矢印（インスタンス描画）：セルの流速を GPU テクスチャから読み、向きと長さを決める
in vec2 aCell;
uniform float uArrowScale;
uniform float uSpeedMax;
out float vSpeed;
void main() {
  ivec2 c = ivec2(aCell);
  vec4 v = fetchCell(uVelocity, c);
  float d = fetchCell(uWater, c).r;
  float b = fetchCell(uTerrain, c).r;
  float sp = length(v.xy);
  float len = d > 0.01 ? clamp(sp / uSpeedMax, 0.0, 1.0) : 0.0;
  float ang = atan(v.y, v.x);
  vec2 local = position.xz * vec2(len * uArrowScale, uArrowScale * (0.4 + 0.6 * len));
  float ca = cos(ang);
  float sa = sin(ang);
  vec2 rot = vec2(local.x * ca - local.y * sa, local.x * sa + local.y * ca);
  vec2 center = (aCell + 0.5) * uCell;
  vec3 p = vec3(center.x + rot.x, b + d + 0.06, center.y + rot.y);
  vSpeed = len;
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
