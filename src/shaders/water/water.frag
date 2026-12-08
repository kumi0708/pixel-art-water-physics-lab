// 水面：深さによる色と透明度、シミュレーションの水面高から求めた法線、平面反射、泡
// 泡のレース・反射の行ずらしは godot-pixel-beach-water（MIT, MadManBroz）shaders.gd を参考に改変。
// 配色は独自の南国ラグーン（浅瀬は透き通った水色、深みは藍色）で、空の色（時間帯）を映す
uniform float uTransparency;
uniform float uBanded;
uniform sampler2D uReflTex;
uniform mat4 uReflMatrix;
uniform float uReflEnabled;
uniform float uReflHeight;
uniform vec2 uReflRes;
uniform vec3 uViewDir;        // 水面からカメラへの向き（正射影用）
uniform vec3 uCameraPos;
uniform float uPerspective;
in vec3 vWorld;
in float vDepth;

float surfaceAt(vec2 xz) {
  vec4 w = sampleBilinear(uWater, xz);
  vec4 t = sampleBilinear(uTerrain, xz);
  return t.r + w.r;
}

vec3 depthColor(float k) {
  vec3 c = mix(vec3(0.74, 0.97, 0.93), vec3(0.42, 0.9, 0.9), smoothstep(0.0, 0.25, k));
  c = mix(c, vec3(0.16, 0.74, 0.86), smoothstep(0.2, 0.55, k));
  c = mix(c, vec3(0.1, 0.48, 0.78), smoothstep(0.5, 0.85, k));
  c = mix(c, vec3(0.12, 0.27, 0.6), smoothstep(0.82, 1.0, k));
  return c;
}

void main() {
  clipReflection(vWorld);
  vec2 xz = vWorld.xz;
  vec4 W = sampleBilinear(uWater, xz);
  float d = W.r;
  if (d < 0.004 || vDepth < 0.002) discard;
  float foam = W.g;

  // 1. 深さによる色（光の吸収）。帯状モードではピクセルアート向けに段階化する
  float k = 1.0 - exp(-d * 1.1);
  if (uBanded > 0.5) k = (floor(k * 5.0) + 0.5) / 5.0;
  vec3 c = depthColor(k);
  // 透明度の高い水（浅瀬の海底や魚が透けて見える）
  float a = mix(0.08, 0.8, smoothstep(0.12, 1.0, k)) * smoothstep(0.004, 0.03, d);

  // 2. 法線：近傍の水面高（地形 + 水深）の差分
  float e = uCell;
  float hl = surfaceAt(xz - vec2(e, 0.0));
  float hr = surfaceAt(xz + vec2(e, 0.0));
  float hn = surfaceAt(xz - vec2(0.0, e));
  float hs = surfaceAt(xz + vec2(0.0, e));
  vec3 n = normalize(vec3((hl - hr) / (2.0 * e) * 4.0, 1.0, (hn - hs) / (2.0 * e) * 4.0));
  float eta = surfaceAt(xz);
  // 波の山は明るく、谷は暗く（静水面 = 海面 0 との差）
  c = mix(c, c * vec3(0.78, 0.86, 0.9), clamp(-eta * 2.2, 0.0, 0.45) * smoothstep(0.25, 0.6, d));
  c = mix(c, vec3(0.6, 0.95, 0.95), clamp(eta * 2.0, 0.0, 0.4) * smoothstep(0.25, 0.6, d));

  vec3 V = uPerspective > 0.5 ? normalize(uCameraPos - vWorld) : normalize(uViewDir);
  vec3 L = normalize(uLightDir);
  float lit = clamp(dot(n, L), 0.0, 1.0);
  c *= uBanded > 0.5 ? (lit > 0.75 ? 1.08 : (lit > 0.5 ? 0.94 : 0.8)) : 0.7 + 0.4 * lit;
  float fres = pow(1.0 - clamp(dot(n, V), 0.0, 1.0), 4.0);
  // 空の色の映り込み（低いアングルほど強いが、水の色が濁らないよう上限を抑える）
  c = mix(c, uSkyColor, clamp(fres * 1.5, 0.0, 0.38));
  a = mix(a, 0.95, clamp(fres * 1.2, 0.0, 0.45));
  vec3 R = reflect(-V, n);
  float sp = max(dot(R, L), 0.0);
  c += uSunColor * 0.3 * pow(sp, 18.0);

  vec2 px = floor(gl_FragCoord.xy);

  // 3. 平面反射：水面を基準面で鏡映した点を反射カメラで投影し、反射画像を参照する
  if (uReflEnabled > 0.5) {
    vec3 q = vWorld;
    q.y = 2.0 * uReflHeight - q.y;
    vec4 clip = uReflMatrix * vec4(q, 1.0);
    vec2 uv = clip.xy / clip.w * 0.5 + 0.5;
    // 波の法線で揺らし、行ごとにときどき 1 画素ずらす（反射の揺らぎ）
    uv += n.xz * 0.012;
    float row = floor(px.y / 2.0);
    float sway = floor(sin(row * 1.9 + floor(uTime * 2.5) * 0.9) * 1.3 + 0.5);
    uv.x += sway / uReflRes.x;
    // 反射画像の画素に量子化（ピクセルアート）
    uv = (floor(uv * uReflRes) + 0.5) / uReflRes;
    if (uv.x > 0.0 && uv.x < 1.0 && uv.y > 0.0 && uv.y < 1.0) {
      vec4 r = texture(uReflTex, uv);
      if (r.a > 0.5) {
        float lum = dot(r.rgb, vec3(0.3, 0.59, 0.11));
        vec3 rc = mix(c * vec3(0.45, 0.55, 0.58), r.rgb * 0.62 + c * 0.2, 0.55);
        if (lum < 0.22) rc *= 0.75;
        float kr = smoothstep(0.01, 0.2, d);
        c = mix(c, rc, kr);
        a = mix(a, 0.92, kr);
      }
    }
  }

  // 4. 泡：シミュレーションの泡量にレース模様の閾値を掛けて段階的な白にする
  float lace = vnoise(xz * 4.0 + vec2(0.0, uTime * 0.1)) * 0.55 + vnoise(xz * 11.0 - vec2(uTime * 0.2, 0.0)) * 0.3 + hash21(floor(xz / max(uPixelWorld, 0.01))) * 0.15;
  float fv = foam * 1.45 - 0.62 * lace;
  if (fv > 0.36) {
    c = vec3(0.975, 0.982, 0.955) * (0.93 + 0.07 * clamp(dot(n, L) * 1.3, 0.0, 1.0));
    a = 0.98;
  } else if (fv > 0.2) {
    c = mix(c, vec3(0.88, 0.96, 0.93), 0.85);
    a = max(a, 0.88);
  } else if (fv > 0.12) {
    c = mix(c, vec3(0.8, 0.93, 0.89), 0.45);
    a = max(a, 0.6);
  }
  // 太陽のきらめき
  if (pow(sp, 260.0) > 0.5 && hash21(px + floor(uTime * 6.0)) > 0.5) {
    c = mix(vec3(1.0), uSunColor, 0.4);
    a = 1.0;
  }

  a = mix(1.0, a, uTransparency);
  c = gridOverlay(c, xz);
  c = brushOverlay(c, xz);
  gl_FragColor = vec4(c, a);
}
