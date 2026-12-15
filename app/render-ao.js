// R+ 2 AO(앰비언트 오클루전): three/addons GTAOPass(app/vendor/three/addons, three 0.160 그대로 복사 — 새 패키지 아님)로 AO만 계산하고,
// 캔버스에 이미 그린 장면 위에 곱하기로 얹는다. EffectComposer를 쓰지 않는 이유:
//  - 캔버스가 투명(alpha, 배경은 CSS)이고 바닥 빛 웅덩이가 반투명이라, 선형 렌더 타깃 → sRGB 변환을 거치면 반투명 픽셀 밝기가 바뀐다(sRGB(c·a) ≠ sRGB(c)·a)
//  - 기본 캔버스의 MSAA 안티에일리어싱을 그대로 쓴다
// 로그 깊이 버퍼(silhouette.js, z-fighting 대책)를 쓰므로 GTAO·디노이즈 셰이더의 깊이 → 화면 공간 위치 식을 로그 깊이용으로 바꾼다.
import * as THREE from 'three'
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

// 길이 mm(장면 단위). [튜닝] 값은 전후 캡처로 정함
export const AO = {
  on: true,
  scale: 0.5,          // AO 해상도 = 캔버스 그리기 버퍼 × scale(DPR 2 1440 → 1440×900). 프레임 16ms 넘으면 0.35로 내리거나 끈다
  radius: 80, distanceExponent: 1.4, thickness: 60, distanceFallOff: 1, samples: 12, // 주름 골·겨드랑이·깃 아래 정도 크기
  intensity: 0.7,     // 곱하기 세기(0 = 끔)
  pd: { lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 10, samples: 16, rings: 2 },
}

const LOG_VIEWPOS = (far) => `
vec3 getViewPosition(const in vec2 screenPosition, const in float depth) {
  // 로그 깊이: depth = log2(1 + w) / log2(far + 1), w = −viewZ (three logdepthbuf_fragment)
  float vz = -(exp2(depth * log2(${far.toFixed(1)} + 1.0)) - 1.0);
  vec4 c = cameraProjectionMatrixInverse * vec4(screenPosition * 2.0 - 1.0, -1.0, 1.0);
  vec3 r = c.xyz / c.w;
  return r * (vz / r.z);
}`
const LOG_VIEWZ = (far) => `
float getViewZ(const in float depth) { return -(exp2(depth * log2(${far.toFixed(1)} + 1.0)) - 1.0); }`

function patchLog(mat, far) {
  let f = mat.fragmentShader
  f = f.replace(/vec3 getViewPosition\(const in vec2 screenPosition, const in float depth\)\s*\{[^}]*\}/, LOG_VIEWPOS(far))
  f = f.replace(/float getViewZ\(const in float depth\)\s*\{[\s\S]*?#endif\s*\}/, LOG_VIEWZ(far))
  mat.fragmentShader = f; mat.needsUpdate = true
}

export function createAO(renderer, scene, camera) {
  const size = new THREE.Vector2()
  let pass = null, w = 0, h = 0
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { tAO: { value: null }, intensity: { value: AO.intensity }, texel: { value: new THREE.Vector2(1, 1) } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        // 외톨이 점 막기: 가운데 AO를 이웃 8점(AO 텍셀 2개 거리)의 최소·최대 사이로 자른다. 반 해상도 AO가 깊이 경계(소매 ↔ 몸판)에서 1텍셀만 검게 튀던 것(sim-stains 외톨이 점)
    fragmentShader: `uniform sampler2D tAO; uniform float intensity; uniform vec2 texel; varying vec2 vUv;
      void main() {
        float c = texture2D(tAO, vUv).r;
        float lo = 1.0, hi = 0.0;
        for (int i = 0; i < 8; i++) {
          float an = float(i) * 0.7854;
          float v = texture2D(tAO, vUv + vec2(cos(an), sin(an)) * texel * 2.0).r;
          lo = min(lo, v); hi = max(hi, v);
        }
        c = clamp(c, lo, hi);
        float ao = clamp(c, 0.0, 1.0);
        gl_FragColor = vec4(vec3(mix(1.0, ao, intensity)), 1.0);
      }`,
    // 캔버스(미리 곱한 알파)에 rgb만 곱한다: rgb = dst·ao, 알파는 그대로
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
    blendEquationAlpha: THREE.AddEquation, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    depthTest: false, depthWrite: false, transparent: true,
  }))
  const stats = { on: AO.on, w: 0, h: 0 }
  // AO 노멀·깊이 그림에서 뺄 것(userData.noAO): 셔츠 그리는 층(박음질·음영 띠는 법선 속성이 없거나 0.3mm 띄운 얇은 띠라 AO가 검은 줄로 나온다)
  const hideNoAO = (o) => { if (o.userData.noAO) o.visible = false }
  function ensure() {
    renderer.getDrawingBufferSize(size)
    const W = Math.max(1, Math.round(size.x * AO.scale)), H = Math.max(1, Math.round(size.y * AO.scale))
    if (pass && W === w && H === h) return
    if (!pass) {
      // 디노이즈 잡음 텍스처(SimplexNoise)가 Math.random으로 만들어져 열 때마다 AO가 조금씩 달랐다(픽셀 비교 테스트 흔들림) → 만드는 동안만 고정 씨앗
      const rnd = Math.random; let seed = 12345; Math.random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296)
      try {
        pass = new GTAOPass(scene, camera, W, H, undefined,
          { radius: AO.radius, distanceExponent: AO.distanceExponent, thickness: AO.thickness, distanceFallOff: AO.distanceFallOff, scale: 1, samples: AO.samples },
          AO.pd)
      } finally { Math.random = rnd }
      pass.normalMaterial.side = THREE.DoubleSide // 천은 양면(조각마다 감기 방향이 다를 수 있음): 앞면만 그리면 뒤집힌 조각이 깊이에서 빠진다
      if (renderer.capabilities.logarithmicDepthBuffer) { patchLog(pass.gtaoMaterial, camera.far); patchLog(pass.pdMaterial, camera.far) }
    } else pass.setSize(W, H)
    w = W; h = H; stats.w = W; stats.h = H
  }
  /** 장면을 캔버스에 그린 직후 부른다 */
  function apply() {
    stats.on = AO.on
    if (!AO.on || AO.intensity <= 0) return
    ensure()
    const prevTarget = renderer.getRenderTarget(), auto = renderer.autoClear
    // GTAOPass.render의 앞부분(노멀·깊이 → AO → 디노이즈)만. 결과는 pass.pdRenderTarget
    pass.overrideVisibility(); scene.traverse(hideNoAO); pass.renderOverride(renderer, pass.normalMaterial, pass.normalRenderTarget, 0x7777ff, 1.0); pass.restoreVisibility()
    const g = pass.gtaoMaterial.uniforms
    g.cameraNear.value = camera.near; g.cameraFar.value = camera.far
    g.cameraProjectionMatrix.value.copy(camera.projectionMatrix); g.cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse); g.cameraWorldMatrix.value.copy(camera.matrixWorld)
    pass.renderPass(renderer, pass.gtaoMaterial, pass.gtaoRenderTarget, 0xffffff, 1.0)
    pass.pdMaterial.uniforms.cameraProjectionMatrixInverse.value.copy(camera.projectionMatrixInverse)
    pass.renderPass(renderer, pass.pdMaterial, pass.pdRenderTarget, 0xffffff, 1.0)
    renderer.setRenderTarget(null); renderer.autoClear = false
    quad.material.uniforms.tAO.value = pass.pdRenderTarget.texture; quad.material.uniforms.intensity.value = AO.intensity; quad.material.uniforms.texel.value.set(1 / w, 1 / h)
    quad.render(renderer)
    renderer.autoClear = auto; renderer.setRenderTarget(prevTarget)
  }
  return { apply, stats, get pass() { return pass }, dispose() { pass?.dispose(); quad.dispose() } }
}
