// 外部からの水の流入（海境界の波・河川・ブラシ）
uniform float uTime;
uniform float uSeaLevel;
uniform float uWaveHeight;   // 振幅 [m]
uniform float uWaveOmega;    // 角周波数 [rad/s]
uniform float uWaveK;        // 波数 [rad/m]
uniform vec2 uWaveDir;       // 主波列の進行方向
uniform vec2 uWaveDir2;      // 副波列の進行方向
uniform vec4 uRivers[4];     // (x, z, 半径, 流入速度 [m/s])
uniform float uRiverFlow;    // 河川流入の倍率

// 外洋の水位。海境界のスポンジ層でだけ使い、内部の波は物理で伝播する
float waveEta(vec2 p, float t) {
  float env = 0.8 + 0.3 * sin(t * 0.19) + 0.1 * sin(t * 0.71 + 1.0);
  float a1 = sin(uWaveK * dot(p, uWaveDir) - uWaveOmega * t);
  float a2 = sin(1.3 * uWaveK * dot(p, uWaveDir2) - 1.3 * uWaveOmega * t + 1.3);
  return uSeaLevel + uWaveHeight * env * (0.7 * a1 + 0.3 * a2);
}

// このセルへの河川流入速度 [m/s]
float riverRate(vec2 p) {
  float rate = 0.0;
  for (int k = 0; k < 4; k++) {
    vec4 r = uRivers[k];
    if (r.z > 0.0 && distance(p, r.xy) < r.z) rate += r.w * uRiverFlow;
  }
  return rate;
}
