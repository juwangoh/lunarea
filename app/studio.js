// P3 3D 품질 1단계(12/10, research/viewer3d-1209.md 3절 1·2): 스튜디오 무대 + 환경맵. 그리는 층만 — 시뮬 점·캐시·수치는 건드리지 않는다.
// 레퍼런스: 21st Volumetric Studio(id 16314) 구조만 — 어두운 방 + 위 조명 + 바닥 빛 웅덩이 + 비네트 + 그레인. React·drei 코드는 가져오지 않았다.
//   P3c: 메인 조명 하나(키 스포트, 그림자) + 약한 채움 · 림, 바닥 웅덩이 하나 · 빛줄기 하나(3D 면, 아래 셰이더, blur 없음). 무한 배경만 CSS(app/style-v6.css .p3stage).
// CLO-SET 뷰어: 회색 무한 배경(종이 테마) · 바닥 그림자(ShadowMaterial, 그림자만 받는 면).
// 끄기: 주소 ?p3=0 → 예전 렌더 글자 그대로(조명·바닥·재질·배경, 픽셀 동일 시험용 · 전시 기기 대응)
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

export const P3_ON = (() => { try { return new URLSearchParams(location.search).get('p3') !== '0' && window.__p3 !== false } catch { return true } })()

// 미감 값(근거 없는 값은 [튜닝]).
// P3c(12/10 사용자 결정): 위 조명 3개(키 + 뒤 림 2개 + 빛줄기 3개) → 메인 조명 하나가 옷에 초점을 주는 무대. 키 스포트 하나 + 약한 채움 하나 + 림 하나, 바닥 빛 웅덩이 하나, 빛줄기 하나.
//   조명 프리셋 4개(초점 · 확산 · 측면 · 평광)와 메인 조명 방향(가로 각도, 0° = 정면, − = 왼쪽)을 고를 수 있다. 실루엣 화면만 저장(localStorage lunarea.silLight)
export const STUDIO = {
  env: { cloth: 0.16, body: 0.1 },       // 환경맵 세기(재질 envMapIntensity). 1이면 RoomEnvironment가 흰 방이라 천이 뜬다 [튜닝]
  target: 1000,                           // 키가 겨누는 곳(바닥 위 mm, 허리). 위치 mm, 감쇠 없음(decay 0)
  azRange: [-90, 90],                     // 방향 조절 범위(°). ±90 = 옆
  // 조명 리그는 카메라를 따라 돈다(P3c 사용자 지적 2: 월드에 고정돼 옆 · 뒤 보기에서 몸 뒤에서 비추고 그림자가 카메라 쪽으로 떨어졌다).
  //   az = 카메라 기준 키 가로 각도(°, 0 = 카메라 쪽 정면, − = 화면 왼쪽) · el = 키 높이 각(°, 허리 기준) · R = 허리에서 키까지 거리(mm) · i = 세기 · angle · penumbra = 스포트 원뿔
  //   fill = 키 반대쪽 앞 약한 채움(그림자 없음) · rim = 키 반대쪽 뒤 가슴 높이 림(어깨 윗면에 안 닿게, P3b 어깨 255 원인) · hemi = 반구광
  //   shadow · pool · beam = 테마 값(아래 theme)에 곱하는 배수 · poolR = 웅덩이 반지름(mm). beam 0 = 빛줄기 없음
  presets: {
    studio: { label: '스튜디오', tip: '스튜디오 촬영 — 앞 위 45° 키 + 약한 채움 · 림', az: -35, el: 45, R: 3600, i: 1.55, angle: 0.62, penumbra: 0.9, fill: 0.34, rim: 0.32, hemi: 0.2, shadow: 1, pool: 1, beam: 0, poolR: 1350 },
    focus: { label: '초점', tip: '초점 스포트 — 좁은 키 하나 + 발밑 웅덩이', az: -30, el: 58, R: 3800, i: 1.75, angle: 0.3, penumbra: 0.55, fill: 0.2, rim: 0.7, hemi: 0.12, shadow: 1, pool: 1, beam: 0, poolR: 1100 },
    side: { label: '측면', tip: '측면 드라마 — 옆에서 낮게, 주름 명암을 깊게', az: -78, el: 36, R: 3400, i: 1.9, angle: 0.4, penumbra: 0.5, fill: 0.08, rim: 0.9, hemi: 0.08, shadow: 1, pool: 0.8, beam: 0, poolR: 1250 },
    flat: { label: '평광', tip: '평광 검수용 — 카메라 쪽에서 고르게, 그림자 최소', az: 0, el: 18, R: 4200, i: 0.95, angle: 0.9, penumbra: 1, fill: 0.4, rim: 0, hemi: 0.6, shadow: 0.3, pool: 0.6, beam: 0, poolR: 1800 },
  },
  order: ['studio', 'focus', 'side', 'flat'],
  rim: { y: 1320, d: 2600 },               // 림 높이(바닥 위 mm, 가슴) · 거리
  fillAt: { y: 1500, d: 3000 },            // 채움 높이(바닥 위) · 거리
  // P4b(12/10 사용자 결정): 초점 프리셋 빛줄기(원뿔) 제거 — 초점 느낌은 좁은 키 + 발밑 웅덩이로만. beam 값은 0으로 남겨 둔다(호환)
  theme: {
    // shadow = 바닥 그림자 진하기 · contact = 발밑 접지 진하기 · pool = 바닥 빛 웅덩이(그림자가 보이려면 바닥이 밝아야 한다) · beam = 빛줄기 진하기
    ink: { shadow: 0.82, contact: 0.62, pool: 0.36, beam: 0.4 },
    paper: { shadow: 0.36, contact: 0.3, pool: 0.3, beam: 0.1 },
  },
}
export const LIGHT_KEY = 'lunarea.silLight'
/** 저장된 조명 { preset, az } (실루엣 화면만). 없거나 이상하면 null */
export function savedLight() {
  try { const v = JSON.parse(localStorage.getItem(LIGHT_KEY) || 'null'); if (!v || !STUDIO.presets[v.preset]) return null; const az = Number.isFinite(+v.az) ? Math.max(STUDIO.azRange[0], Math.min(STUDIO.azRange[1], Math.round(+v.az))) : STUDIO.presets[v.preset].az; return { preset: v.preset, az } } catch { return null }
}

// 환경맵: RoomEnvironment → PMREM 한 번(렌더러마다). 배경에는 쓰지 않는다(scene.environment만)
const envCache = new WeakMap()
export function studioEnv(renderer) {
  if (envCache.has(renderer)) return envCache.get(renderer)
  const pm = new THREE.PMREMGenerator(renderer)
  const room = new RoomEnvironment(renderer)
  const tex = pm.fromScene(room, 0.04).texture
  room.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.() })
  pm.dispose()
  envCache.set(renderer, tex)
  return tex
}

// 바닥 웅덩이 셰이더: 로그 깊이 버퍼와 같은 깊이를 쓰게 three 조각을 넣는다(몸 앞뒤가 맞게). 색 = 흰 막(알파만) → 배경(CSS) 위에 빛이 얹힌다. blur 없음
const VS = `#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vN; varying vec3 vV; varying vec3 vP;
void main() { vP = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv;
#include <logdepthbuf_vertex>
}`
const FS_POOL = `#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 vP; uniform float uA; uniform vec4 uP;
void main() {
#include <logdepthbuf_fragment>
  vec2 p = vec2(vP.x, -vP.y);
  float d = length(p - uP.xy) / uP.z;
  float a = pow(1.0 - smoothstep(0.0, 1.0, d), 1.7);                                   // 메인 조명이 바닥에 만든 웅덩이 하나(몸 아래)
  gl_FragColor = vec4(vec3(0.93, 0.95, 1.0), uA * a);
}`

/**
 * scene에 무대를 깐다. old = 예전 조명({ hemi, key, rim }) — P3에서는 끄고(지우지 않음) 메인 조명 하나 + 채움 + 림으로 바꾼다.
 * opts.light = { preset, az } 처음 조명(없으면 초점 · 프리셋 기본 각도)
 * 반환: { setTheme, setLight, setFloor(y), mark(mesh, kind), theme, light, info }
 */
export function createStudio(renderer, scene, old, { theme = 'ink', light = null } = {}) {
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap   // PCF + radius = 부드러운 가장자리(PCFSoft는 radius를 무시)
  renderer.shadowMap.autoUpdate = false   // 그림자는 천·몸·조명이 바뀔 때만 다시 그린다(카메라 돌리기는 그림자 그대로) → 프레임 비용 거의 0
  scene.environment = studioEnv(renderer)
  old.key.visible = false; old.rim.visible = false
  const st = { theme, y: -1620, preset: STUDIO.presets[light?.preset] ? light.preset : 'studio', az: 0, cam: 0 }
  st.az = Number.isFinite(light?.az) ? light.az : STUDIO.presets[st.preset].az
  const T = () => STUDIO.theme[st.theme], P = () => STUDIO.presets[st.preset]
  const spot = (cast) => {
    const s = new THREE.SpotLight(0xffffff, 1, 0, 0.4, 0.7, 0)
    scene.add(s, s.target)
    if (cast) {
      s.castShadow = true
      s.shadow.mapSize.set(2048, 2048); s.shadow.bias = -0.002; s.shadow.normalBias = 14; s.shadow.radius = 4
      s.shadow.camera.near = 1200; s.shadow.camera.far = 9000
    }
    return s
  }
  const key = spot(true), fill = spot(false), rim = spot(false)
  // 바닥 ①: 빛 웅덩이(흰 막). ②: 그 위에 그림자만 받는 면(ShadowMaterial) → 밝은 바닥 위라 몸 그림자가 보인다. 둘 다 깊이를 쓰지 않는다(AO·천 깊이에 끼지 않게)
  const pool = new THREE.Mesh(new THREE.CircleGeometry(2600, 72), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: VS, fragmentShader: FS_POOL,
    uniforms: { uA: { value: 0 }, uP: { value: new THREE.Vector4(0, 0, 1200, 1) } } }))
  pool.rotation.x = -Math.PI / 2; pool.renderOrder = -4; pool.userData.noAO = true; pool.name = 'p3-pool'; pool.visible = false
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.ShadowMaterial({ opacity: T().shadow, depthWrite: false, transparent: true }))
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.renderOrder = -3; floor.userData.noAO = true; floor.name = 'p3-floor'; floor.visible = false
  scene.add(pool, floor)
  const rad = (deg) => (deg * Math.PI) / 180
  // 조명 자리(카메라 기준): 카메라 가로 각도 st.cam + 키 각도 st.az. 키 = 카메라 쪽 앞 위, 채움 = 키 반대쪽 앞, 림 = 키 반대쪽 뒤. 높이는 바닥 기준(몸이 바뀌어도 그림자 모양이 같다)
  function place() {
    const p = P(), fy = st.y, ty = fy + STUDIO.target, a = rad(st.cam + st.az)
    const kd = p.R * Math.cos(rad(p.el))
    key.position.set(Math.sin(a) * kd, ty + p.R * Math.sin(rad(p.el)), Math.cos(a) * kd); key.target.position.set(0, ty, 0)
    const af = rad(st.cam + Math.max(-60, Math.min(60, st.az === 0 ? 35 : -Math.sign(st.az) * 50)))   // 채움: 키 반대쪽 앞
    fill.position.set(Math.sin(af) * STUDIO.fillAt.d, fy + STUDIO.fillAt.y, Math.cos(af) * STUDIO.fillAt.d); fill.target.position.set(0, ty, 0)
    const ar = rad(st.cam + 180 + (st.az <= 0 ? -40 : 40))   // 림: 키 반대쪽 뒤(카메라 반대편)
    rim.position.set(Math.sin(ar) * STUDIO.rim.d, fy + STUDIO.rim.y, Math.cos(ar) * STUDIO.rim.d); rim.target.position.set(0, ty, 0)
    for (const l of [key, fill, rim]) l.target.updateMatrixWorld()
    // 웅덩이: 몸 아래, 키 반대쪽으로 조금(빛이 비스듬히 닿는 쪽). pool 면은 x축으로 눕혀 셰이더 y = −z
    pool.material.uniforms.uP.value.set(-Math.sin(a) * 160, -Math.cos(a) * 160, p.poolR, 1)
  }
  function apply() {
    const p = P(), t = T()
    key.intensity = p.i; key.angle = p.angle; key.penumbra = p.penumbra
    fill.intensity = p.fill; fill.angle = 0.9; fill.penumbra = 1
    rim.intensity = p.rim; rim.angle = 0.5; rim.penumbra = 0.8; rim.visible = p.rim > 0
    old.hemi.intensity = p.hemi
    floor.material.opacity = t.shadow * p.shadow; pool.material.uniforms.uA.value = t.pool * p.pool
    place(); renderer.shadowMap.needsUpdate = true
  }
  apply()
  return {
    get theme() { return st.theme },
    setTheme(t) { st.theme = t === 'paper' ? 'paper' : 'ink'; apply() },
    /** 조명 프리셋 · 메인 조명 가로 각도(°). preset만 바꾸면 그 프리셋 기본 각도로 */
    setLight({ preset, az } = {}) {
      if (preset && STUDIO.presets[preset] && preset !== st.preset) { st.preset = preset; if (!Number.isFinite(az)) st.az = STUDIO.presets[preset].az }
      if (Number.isFinite(az)) st.az = Math.max(STUDIO.azRange[0], Math.min(STUDIO.azRange[1], Math.round(az)))
      apply()
    },
    get light() { return { preset: st.preset, az: st.az } },
    /** 카메라를 따라 리그를 돌린다(매 화면 프레임). 카메라 가로 각도가 0.25° 넘게 바뀔 때만 다시 놓고 그림자를 다시 그린다 */
    follow(cam, target) {
      const deg = (Math.atan2(cam.x - target.x, cam.z - target.z) * 180) / Math.PI
      if (Math.abs(((deg - st.cam + 540) % 360) - 180) < 0.25) return false
      st.cam = deg; place(); renderer.shadowMap.needsUpdate = true; return true
    },
    /** 검사용: 키 조명이 카메라 쪽 반구에 있는가(키 방향 · 카메라 방향 내적 > 0). 그림자가 카메라 쪽으로 오지 않는 조건 */
    keyFacing(cam, target) { const kx = key.position.x - target.x, kz = key.position.z - target.z, cx = cam.x - target.x, cz = cam.z - target.z; return +((kx * cx + kz * cz) / (Math.hypot(kx, kz) * Math.hypot(cx, cz) || 1)).toFixed(3) },
    contact() { return T().contact },
    /** 바닥 높이(발바닥 y). 조명 높이는 바닥 기준이라 몸이 바뀌어도 그림자 모양이 같다 */
    setFloor(y) {
      st.y = y; floor.position.y = y + 0.5; pool.position.y = y + 0.3; floor.visible = pool.visible = true
      place(); renderer.shadowMap.needsUpdate = true
    },
    dirty() { renderer.shadowMap.needsUpdate = true },
    /** 그림자를 드리울 메쉬 · 환경맵 세기. 몸만 그림자도 받는다(소매가 팔에, 밑단이 다리에 드리움). 천은 받지 않는다: 2048 그림자 맵으로는 천 위에 줄무늬(그림자 여드름)가 생겼다(P3b 1차 캡처) */
    mark(obj, kind) { obj.traverse((o) => { if (!o.isMesh || o.userData.noShadow) return; o.castShadow = true; o.receiveShadow = kind === 'body'; if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = STUDIO.env[kind] ?? STUDIO.env.cloth }) },
    get info() { return { env: !!scene.environment, envSize: scene.environment?.image?.height ?? null, floor: floor.visible && floor.receiveShadow && floor.material.isShadowMaterial, shadow: renderer.shadowMap.enabled && key.castShadow, lights: [key, fill, rim].map((l) => +l.intensity.toFixed(3)), shadowLights: [key, fill, rim].filter((l) => l.castShadow).length, theme: st.theme, light: { preset: st.preset, az: st.az }, cam: +st.cam.toFixed(1), key: key.position.toArray().map((v) => Math.round(v)), floorOpacity: floor.material.opacity, pool: pool.visible ? pool.material.uniforms.uA.value : 0, pools: 1, beams: 0, beamA: 0 } },
    floor, pool, beams: [], key, fills: [fill, rim],
  }
}
