// 3D 실루엣: Garment JSON + 고른 몸(Body JSON 단면)으로 옷 표면을 만든다. 시뮬레이션이 아니라 몸 단면 + 여유분 오프셋이다.
import { subscribeColor } from '/app/color-state.js'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createSimView } from '/app/sim-view.js'
import { mountStrain } from '/app/strain-map.js' // L1 장력 맵(12/9): 3D 칸 왼쪽 아래 '장력' 한 줄
import { simProxy } from '/engine/draft/shirt/sim-proxy.mjs'
import { createAO, AO } from '/app/render-ao.js'
import { P3_ON, createStudio, savedLight } from '/app/studio.js' // P3 스튜디오 무대 · 환경맵(12/10). ?p3=0이면 예전 그대로
import { buildAvatar, buildAvatarReady, poseArms, AVATAR, REAL_READY, realAvatarFor } from '/app/avatar.js'
import { makeSection, sectionPoint, armSpec, armFrame, armPoint, landmarks, clamp } from '/engine/body/build.mjs'

const TAU = Math.PI * 2
const lerp = (a, b, t) => a + (b - a) * t
const sstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }
const ellP = (a, b) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
const perim = (s) => (ellP(s.a, s.bf) + ellP(s.a, s.bb)) / 2

/** 셔츠 시뮬 단계 캡션(garment.sim.note, 예: '셔츠 시뮬 A단계: 칼라 깃 없이 스탠드까지'). 티셔츠는 null */
export const simStageNote = (garment) => garment?.sim?.note ?? null

export const dims = (garment) => {
  const m = garment.measured
  // 셔츠(12/2 셔츠 3D): 시뮬이 도는 동안 보이는 빠른 실루엣. 넥·소매단 치수 이름이 티셔츠와 달라 derived에서 읽는다(소매단 = 커프 길이)
  if (garment.item === 'shirt') {
    const d = garment.derived
    return { chestHalf: m.chestHalf, hemHalf: m.hemHalf, length: m.length, armholeDepth: m.armholeDepth, shoulder: m.shoulder, neckHalf: d.neckWidthMm / 2,
      frontNeckDepth: d.frontNeckDepthMm, backNeckDepth: d.backNeckDepthMm, sleeveLength: m.sleeveLength, bicepsCirc: 2 * m.bicepsHalf, hemCirc: d.cuffLenMm }
  }
  return { chestHalf: m.chestHalf, hemHalf: m.hemHalf, length: m.length, armholeDepth: m.armholeDepth, shoulder: m.shoulder, neckHalf: m.neckWidth / 2,
    frontNeckDepth: m.frontNeckDepth, backNeckDepth: m.backNeckDepth, sleeveLength: m.sleeveLength, bicepsCirc: 2 * m.bicepsHalf, hemCirc: 2 * m.sleeveOpeningHalf }
}

function gridGeometry(cols, rows, fn) {
  const pos = new Float32Array((cols + 1) * (rows + 1) * 3), idx = []
  let k = 0
  for (let j = 0; j <= cols; j++) for (let i = 0; i <= rows; i++) { const p = fn(j / cols, i / rows); pos[k++] = p[0]; pos[k++] = p[1]; pos[k++] = p[2] }
  for (let j = 0; j < cols; j++) for (let i = 0; i < rows; i++) {
    const a = j * (rows + 1) + i, b = (j + 1) * (rows + 1) + i
    idx.push(a, b, a + 1, b, b + 1, a + 1)
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals()
  // 이음새(첫 열 = 마지막 열)는 꼭짓점이 겹쳐 있어서 법선이 따로 계산되면 검은 줄이 생긴다. 양쪽 법선을 합쳐서 맞춘다.
  const nrm = geo.attributes.normal
  for (let i = 0; i <= rows; i++) {
    const a = i, b = cols * (rows + 1) + i
    const x = nrm.getX(a) + nrm.getX(b), y = nrm.getY(a) + nrm.getY(b), z = nrm.getZ(a) + nrm.getZ(b), l = Math.hypot(x, y, z) || 1
    nrm.setXYZ(a, x / l, y / l, z / l); nrm.setXYZ(b, x / l, y / l, z / l)
  }
  return geo
}

/** 옷 표면 계산기 (몸 하나에 묶임) */
function surface(body) {
  const sec = makeSection(body), L = landmarks(body), spec = armSpec(body)
  const bodyY = (y) => Math.max(y, L.seatY - 85)
  const offsetAt = (y, g) => {
    const yc = -g.armholeDepth, yh = -g.length
    const dChest = Math.max((2 * g.chestHalf - perim(sec(yc))) / TAU, 4)
    if (y > yc) return lerp(5, dChest, sstep(y / yc))
    const Cg = lerp(2 * g.chestHalf, 2 * g.hemHalf, (y - yc) / (yh - yc))
    return Math.max((Cg - perim(sec(bodyY(y)))) / TAU, 4)
  }
  const point = (th, y, g) => {
    const s = sec(bodyY(y)), [x, z] = sectionPoint(s, th)
    const b = z >= 0 ? s.bf : s.bb
    let nx = x / (s.a * s.a), nz = z / (b * b)
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l
    const d = offsetAt(y, g)
    return [x + nx * d, y, z + nz * d]
  }
  const necklineY = (th, g) => {
    const c = Math.abs(Math.cos(th)), sn = Math.sin(th)
    const depth = sn >= 0 ? g.frontNeckDepth : g.backNeckDepth
    for (let y = 0; y >= -depth; y -= 1) {
      const x = c * (sec(bodyY(y)).a + offsetAt(y, g))
      if ((x / g.neckHalf) ** 2 + (y / depth) ** 2 >= 1) return y
    }
    return -depth
  }
  const torso = (g, cols = 112, rows = 96) => {
    const yh = -g.length, tops = []
    for (let j = 0; j <= cols; j++) tops.push(necklineY((j / cols) * TAU, g))
    return gridGeometry(cols, rows, (u, v) => {
      const th = u * TAU, y0 = tops[Math.round(u * cols)]
      return point(th, y0 + (yh - y0) * Math.pow(v, 1.4), g)
    })
  }
  const sleeveSpan = (g) => { const s0 = clamp(g.shoulder / 2 - spec.SH, -30, 200); return { s0, s1: s0 + g.sleeveLength } }
  const sleeveR = (g) => {
    const { s0, s1 } = sleeveSpan(g), rb = g.bicepsCirc / TAU, rh = g.hemCirc / TAU
    return (s) => {
      const base = s <= s0 + 40 ? rb : lerp(rb, rh, (s - s0 - 40) / Math.max(s1 - s0 - 40, 1))
      const top = Math.max(s0, 0) + 30, k = sstep((s + 48) / (top + 48))
      return Math.max(lerp(spec.radius(s) + 5, base, k), spec.radius(s) + 4)
    }
  }
  const tube = (side, g, cols = 40, rows = 48) => {
    const fr = armFrame(spec, side), { s1 } = sleeveSpan(g), r = sleeveR(g)
    return gridGeometry(cols, rows, (u, v) => armPoint(fr, lerp(-48, s1, v), r(lerp(-48, s1, v)), u * TAU * side))
  }
  const ring = (pts, color, opacity) => {
    const o = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts.map((p) => new THREE.Vector3(...p))), new THREE.LineBasicMaterial({ color, transparent: true, opacity }))
    return o
  }
  const edgeLines = (g, color, opacity) => {
    const grp = new THREE.Group(), n = 160, neck = [], hem = []
    for (let j = 0; j < n; j++) {
      const th = (j / n) * TAU
      neck.push(point(th, necklineY(th, g), g)); hem.push(point(th, -g.length, g))
    }
    grp.add(ring(neck, color, opacity), ring(hem, color, opacity))
    const { s0, s1 } = sleeveSpan(g), r = sleeveR(g)
    for (const side of [1, -1]) {
      const fr = armFrame(spec, side)
      for (const s of s0 > 8 ? [s0, s1] : [s1]) {
        const pts = []
        for (let j = 0; j < 64; j++) pts.push(armPoint(fr, s, r(s), (j / 64) * TAU))
        grp.add(ring(pts, color, opacity))
      }
    }
    return grp
  }
  return { garment: (g) => {
    const grp = new THREE.Group()
    const mat = new THREE.MeshStandardMaterial({ color: '#EAEAE6', roughness: 0.86, side: THREE.DoubleSide, transparent: true, opacity: 1 })
    grp.add(new THREE.Mesh(torso(g), mat))
    for (const side of [1, -1]) grp.add(new THREE.Mesh(tube(side, g), mat))
    grp.add(edgeLines(g, '#B9B9B3', 1)) // 옷 색(#EAEAE6) 바로 아래 톤
    return grp
  }, edges: edgeLines }
}

// 무대 값(UI v5 6-1): 몸은 잉크보다 한 단 밝은 무광, 옷만 빛을 받는다. 미감 조정은 여기서.
export const STAGE = {
  body: '#2A2A28', bodyRough: 1, bodyReal: '#8E8E8A', // bodyReal: 사실적 아바타(E3, app/avatar.js GLB)의 밝은 회색 무광 피부
  hemi: 0.6, key: 2.2, rim: 1.2,
  fov: 20, fill: 0.80, footAt: 0.91,   // fill: 키 1880이 화면 높이에서 차지하는 비율, footAt: 발바닥의 화면 높이 위치
  shadow: 0.35, pool: 0.11,            // 접지 그림자 · 발밑 빛 웅덩이
}
function bodyGroup(body) {
  const av = buildAvatar(body)
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(av.positions, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(av.normals, 3)); geo.setIndex(new THREE.BufferAttribute(av.indices, 1))
  const grp = new THREE.Group()
  grp.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: av.real ? STAGE.bodyReal : STAGE.body, roughness: STAGE.bodyRough, metalness: 0, transparent: true, opacity: 1 })))
  grp.userData.info = av.info; grp.userData.real = !!av.real
  return grp
}
// 바닥: 텍스처 없는 방사형 그라디언트 평면 한 장. 발밑 빛 웅덩이 위에 접지 그림자(두 발 + 몸)를 얹는다.
function floorMesh() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uFoot: { value: new THREE.Vector4(80, 60, 280, 1) }, uShadow: { value: STAGE.shadow }, uPool: { value: STAGE.pool } },
    vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP; uniform vec4 uFoot; uniform float uShadow; uniform float uPool;
      float blob(vec2 p, vec2 c, vec2 r, float a, float b) { return 1.0 - smoothstep(a, b, length((p - c) / r)); }
      void main() {
        vec2 p = vec2(vP.x, -vP.y); float c = uFoot.w;
        float pool = uPool * pow(1.0 - smoothstep(0.0, 1.0, length((p - vec2(-60.0, 80.0)) / vec2(1250.0, 1250.0))), 1.8);
        float feet = max(blob(p, vec2(uFoot.x, uFoot.y), vec2(62.0 * c, uFoot.z * 0.6), 0.5, 1.35), blob(p, vec2(-uFoot.x, uFoot.y), vec2(62.0 * c, uFoot.z * 0.6), 0.5, 1.35));
        float bodyS = blob(p, vec2(70.0, uFoot.y - 90.0), vec2(430.0, 260.0), 0.0, 1.0);
        float sh = clamp(uShadow * (1.9 * feet + bodyS), 0.0, 0.9);
        float a = pool + sh - pool * sh;
        gl_FragColor = vec4(vec3(a > 0.0 ? pool * (1.0 - sh) / a : 0.0), a);
      }`,
  })
  const mesh = new THREE.Mesh(new THREE.CircleGeometry(1500, 64), mat)
  mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = -1
  return mesh
}

const setOpacity = (grp, o) => grp.traverse((n) => { if (n.material) { n.material.transparent = true; n.material.opacity = o } })
const dispose = (grp) => grp.traverse((n) => { n.geometry?.dispose(); n.material?.dispose?.() })

// 화면 1203-1: opts.tab = 이 3D가 그려지는 화면(기본 실루엣 'sil', 작업대는 'work'), opts.hold = 새 계산이 끝날 때까지 이전 결과 유지(app/sim-view.js)
// opts.lazy = 바뀐 것이 있을 때만 그린다(작업대: 3D가 가만히 있을 때 화면 스레드를 2D 끌기에 남긴다). 기본은 예전처럼 매 프레임
// opts.spanW(mm) = 좁고 긴 칸(작업대 3D)에서 이 가로 폭이 다 보이게 카메라를 물린다(소매 끝 · 커프가 칸 밖으로 잘리지 않게). 없으면 예전처럼 키 기준 전신 맞춤
// opts.theme(P3) = 무대 테마 'ink'(어두운 무한 배경 + 위 조명) | 'paper'(회색 무한 배경). 기본은 그 화면 테마를 따른다(실루엣 = 잉크, 작업실 = 종이). 주소 ?stage=ink|paper로 둘 다 바꿈
export function createSilhouette(el, { tab: liveTab = 'sil', hold = false, lazy = false, spanW = 0, theme = null } = {}) {
  // 로그 깊이 버퍼: 전신 컷(카메라 약 6.6m)에서 천(몸 위 3mm)과 몸의 깊이가 같은 값으로 뭉쳐 몸이 점처럼 비쳤다(z-fighting, 어깨선 후속 11/26).
  // 근평면만 100 → 600으로 올려서는 3/4 전신 컷에 16점이 남았다
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true, logarithmicDepthBuffer: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  el.appendChild(renderer.domElement)
  const scene = new THREE.Scene()
  renderer.setClearColor(0x000000, 0) // 배경은 CSS(달 지평선 빛 + 그레인)
  const camera = new THREE.PerspectiveCamera(STAGE.fov, 1, 100, 40000)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.target.set(0, -330, 0); controls.enableDamping = true
  const hemi = new THREE.HemisphereLight(0xffffff, 0x111111, STAGE.hemi); scene.add(hemi)
  const key = new THREE.DirectionalLight(0xffffff, STAGE.key); key.position.set(-1100, 1500, 1700); scene.add(key)   // 왼쪽 위 앞
  const rim = new THREE.DirectionalLight(0xffffff, STAGE.rim); rim.position.set(1500, 500, -1100); scene.add(rim)    // 오른쪽 뒤: 옷 외곽에 흰 테
  const floor = floorMesh(); floor.visible = false; scene.add(floor)
  // P3 무대: 메인 조명 하나 + 채움 · 림(P3c) · 환경맵 · 그림자만 받는 바닥 · 바닥 빛 웅덩이(app/studio.js 3D 면). 예전 바닥(floorMesh)은 발밑 접지 AO로만 남긴다
  const urlTheme = (() => { try { return new URLSearchParams(location.search).get('stage') } catch { return null } })()
  // P3b: 실루엣 화면은 화면 버튼(app.js #stageSeg)으로 고른 값을 기억한다(localStorage lunarea.silStage). 우선순위 = 주소 ?stage= > opts.theme > 저장값(실루엣만) > 기본(실루엣 잉크 · 작업실 종이)
  const savedTheme = (() => { if (liveTab !== 'sil' || spanW) return null; try { const v = localStorage.getItem('lunarea.silStage'); return v === 'paper' || v === 'ink' ? v : null } catch { return null } })()
  const theme0 = urlTheme === 'paper' || urlTheme === 'ink' ? urlTheme : theme || savedTheme || (liveTab === 'work' ? 'paper' : 'ink')
  // P3c 조명(프리셋 · 메인 조명 방향): 실루엣 화면만 저장값(localStorage lunarea.silLight)을 읽는다. 작업실 3D는 기본(초점) — 작업실은 패턴을 고치는 칸이라 무대 조절을 두지 않음
  const light0 = liveTab === 'sil' && !spanW ? savedLight() : null
  const studio = P3_ON ? createStudio(renderer, scene, { hemi, key, rim }, { theme: theme0, light: light0 }) : null
  // 테마 글자 색: 실루엣 화면은 body(위 막대·양옆 열까지), 작업실은 3D 칸(.w3d)만. 배경 그림은 el(.p3stage)
  const setThemeAttr = (t) => { el.dataset.stage = t; if (liveTab === 'sil' && !spanW) document.body.dataset.silStage = t; else (el.closest('.w3d') || el).dataset.stage = t }
  const contact = () => (studio ? studio.contact() : STAGE.shadow)
  if (studio) { floor.material.uniforms.uPool.value = 0; floor.material.uniforms.uShadow.value = contact(); el.classList.add('p3stage'); setThemeAttr(theme0) }

  // 전신 프레이밍: 키 1880 기준으로 거리를 정하고(남·여 같은 축척), 발바닥을 화면의 같은 높이에 둔다
  const SPAN = 1880 / STAGE.fill, DIST = SPAN / 2 / Math.tan((STAGE.fov * Math.PI) / 360)
  const VIEWS = { front: [0, 0.03, 1], side: [1, 0.03, 0], back: [0, 0.03, -1], quarter: [0.64, 0.07, 0.77], close: [0.6, 0.04, 0.8] }
  // CLOSE(ui-v6 2-7 재질 클로즈업): 어깨·소매산 높이(키의 80%)를 3/4 방향에서 가까이(전신 거리의 30%)
  const CLOSE = { at: 0.8, dist: 0.3 }
  let viewName = 'front', floorY = -1620, fitK = 1   // fitK: 치수 열을 비우려고 카메라를 물린 배율(clearColumn, 기본 1)
  const setView = (v) => {
    viewName = v
    const [dx, dy, dz] = VIEWS[v] || VIEWS.front, close = v === 'close'
    // spanW: 가로 폭 기준 거리(세로 시야각 × 화면비)가 전신 거리보다 멀면 그만큼 물리고, 몸을 칸 가운데(조금 위)에 둔다
    const wide = !close && spanW ? spanW / 2 / (Math.tan((STAGE.fov * Math.PI) / 360) * (camera.aspect || 1)) : 0
    const ty = close ? floorY + 1880 * CLOSE.at : wide > DIST ? floorY + 940 - SPAN * (wide / DIST) * 0.02 : floorY + SPAN * (STAGE.footAt - 0.5), d = close ? DIST * CLOSE.dist : Math.max(DIST, wide) * fitK
    controls.target.set(0, ty, 0); camera.position.set(dx * d, ty + dy * d, dz * d); controls.update(); dirty = 3
    stageVars()
  }
  // P3 CSS 무대(.p3stage): 발이 놓인 화면 자리(가로 %, 세로 %)를 넘겨 빛 웅덩이 · 빛줄기를 몸 아래 · 위에 맞춘다. 카메라를 돌려도 무대는 그대로(정면 기준)
  function stageVars() {
    if (!P3_ON) return
    camera.updateMatrixWorld(); const p = new THREE.Vector3(0, floorY, 0).project(camera)
    if (!Number.isFinite(p.x)) return
    el.style.setProperty('--p3-x', ((p.x + 1) * 50).toFixed(2) + '%'); el.style.setProperty('--p3-foot', ((1 - p.y) * 50).toFixed(2) + '%')
  }
  // 화면 2 이월 ③(12/4): 실루엣 화면에서 팔을 벌린 옷(소매 끝 · 손)이 오른쪽 치수 열(2/3선)에 들어가면 그만큼만 몸을 왼쪽으로 옮기고, 그래도 좁으면 카메라를 물린다.
  // 들어가지 않는 폭(1920×1080 · 1440×900 · 1280×800)에서는 아무것도 바꾸지 않는다. 화면이 세로로 길수록(예: 1280×1024) 몸이 커져 겹쳤다
  const REACH = 610, HAND = 690   // mm: 몸 중심에서 소매 끝(커프)까지 · 손끝까지 [튜닝] (팔 35°, 남 188 표준 셔츠 정면 캡처에서 잰 값 약 600 · 680). 소매 끝이 열에 닿을 때만 옮기고, 옮길 때는 손끝까지 비운다
  // N3 포즈: 팔을 35° 위로 벌리면(벌리기 90° · 들기) 소매 끝 · 손끝이 더 멀다 → 같은 식으로 그 각도의 손끝 x(관절 x + 팔 축 길이 × sin α)를 써서 칸에 맞춘다. 35° 이하는 예전 값 그대로
  let frameDeg = 35
  function reachOf(deg) {
    if (!(deg > 35 + 1e-6) || !cur.body) return [REACH, HAND]
    const sp = armSpec(cur.body), jx = sp.joint[0], k = Math.sin((deg * Math.PI) / 180) / Math.sin((35 * Math.PI) / 180)
    return [jx + (REACH - jx) * k, jx + (HAND - jx) * k]
  }
  function reframe(deg) { if (deg === frameDeg) return; frameDeg = deg; clearColumn(); camera.updateProjectionMatrix(); setView(viewName) }
  function clearColumn() {
    if (liveTab !== 'sil' || spanW) return
    const w = el.clientWidth, h = el.clientHeight; if (!w || !h) return
    const gm = w <= 1300 ? 12 : 16, gg = 6, col = (w - 2 * gm - 11 * gg) / 12   // style-v6.css :root 격자와 같은 식(--gm · --gg · --col)
    const right = gm + 8 * (col + gg), left = gm + 2 * col + gg + 8             // 치수 열의 왼쪽 끝(2/3선) · 왼쪽 열의 오른쪽 끝
    const [RE, HA] = reachOf(frameDeg)
    const hit = w / 2 + RE * (h / SPAN) > right, half0 = (hit ? HA : 0) * (h / SPAN)
    fitK = Math.max(1, (2 * half0) / Math.max(1, right - left))
    const half = half0 / fitK, shift = Math.max(0, Math.round(w / 2 + half - right))
    if (shift > 0) camera.setViewOffset(w, h, shift, 0, w, h); else if (camera.view) camera.clearViewOffset()
  }
  let cur = { bodyId: null, body: null, bodyG: null, garG: null, originG: null, surf: null }
  const headTop = new WeakMap() // Q 12/15: 몸 메쉬 → 머리 꼭대기(월드), headTopPx
  let showBody = true, showOrigin = true, last = null, fades = []
  // 봉제 시뮬레이션(S3·S4): 기본 보기. 패턴이 바뀌면 다시 계산하고, 그동안 빠른 실루엣이 보인다.
  let mode = 'sim', simCb = null, simKey = '', simTimer = 0
  let dirty = 3
  const touch = () => { dirty = 3; studio?.dirty() }   // P3: 천·몸이 바뀌면 그림자도 다시
  // hold(작업대): 계산 중 프레임은 화면을 바꾸지 않는다(숨은 메쉬) → 시작 · 끝에서만 다시 그린다
  // P3c(12/10): L3 봉제 순간 연출(app/sew-reveal.js 잔상 층 + 위 단계 글자)을 뺐다. 잔상은 움직인 천 뒤에 흰 꼬리를 남겼고, 단계 표시는 왼쪽 아래 진행 표시(app.js simUi, Run check 구조)가 맡는다
  const sim = createSimView(scene, (ev) => { studio?.dirty(); applyMode(); if (!hold || ev.finished || ev.phase === 'failed' || !sim.hasFrames) simArm = ev.arm ?? null; armSync(); if (!hold || ev.started || ev.finished || ev.phase === 'failed') touch(); simCb?.(ev); bgHook(ev) }, { hold, p3: studio })
  subscribeColor((a, ms) => sim.setColors(a, ms, touch), true) // P2 원단 컬러 · 스티치 색: 고른 색을 재질 uniform으로만(시뮬 입력 불변). 고른 게 없으면 아무것도 안 한다
  // P3 장력 맵 마우스 숫자: 화면 좌표 → 광선 → 정착 천의 가장 가까운 꼭짓점. 몸(팔)이 천보다 앞에 있으면 숫자 없음
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2()
  function pickAt(x, y) {
    const R = renderer.domElement.getBoundingClientRect(); if (!R.width) return null
    ndc.set(((x - R.left) / R.width) * 2 - 1, -((y - R.top) / R.height) * 2 + 1)
    camera.updateMatrixWorld(); ray.setFromCamera(ndc, camera)
    const r = sim.pickStrain(ray); if (!r) return null
    const bm = cur.bodyG?.children[0]
    if (showBody && bm) { const b = ray.intersectObject(bm, false)[0]; if (b && b.distance < r.distance - 2) return null }
    return r
  }
  const strainUi = mountStrain(el, sim, touch, () => last?.body, liveTab, { pick: pickAt, canvas: renderer.domElement })
  // P4b 8 텐션 보기(12/11, 21st Behind the curtain 35249의 '잡아 끄는' 조작만): 켜면 3D 보기 = 장력(L1 맵과 같은 색 · 기준), 커서 = 손(grab), 천을 잡고 끄는 동안 grabbing.
  //   천에 맞으면 잡고(궤도 돌리기 대신), 천 밖을 누르면 예전처럼 궤도 돌리기. 몸(팔)이 천보다 앞이면 잡지 않는다. 놓으면 천이 돌아가고 패턴 · 버전은 그대로
  let tenOn = false, tenPrev = null, tenCb = null, tenPtr = null
  const camDir = new THREE.Vector3()
  sim.onTension((t) => { touch(); el.classList.toggle('tension-grabbing', !!t.grabbing); tenCb?.(t) })
  const rayAt = (x, y) => { const R = renderer.domElement.getBoundingClientRect(); ndc.set(((x - R.left) / R.width) * 2 - 1, -((y - R.top) / R.height) * 2 + 1); camera.updateMatrixWorld(); ray.setFromCamera(ndc, camera) }
  const bodyFirst = (dist) => { const bm = cur.bodyG?.children[0]; if (!showBody || !bm) return false; const b = ray.intersectObject(bm, false)[0]; return !!b && b.distance < dist - 2 }
  function tenDown(x, y) {
    if (!tenOn || mode !== 'sim') return null
    rayAt(x, y); camera.getWorldDirection(camDir)
    return sim.tensionGrab(ray, camDir, bodyFirst)
  }
  function tenMove(x, y) { if (!sim.tension.grabbing) return null; rayAt(x, y); const r = sim.tensionDrag(ray); touch(); return r }
  function tenUp() { if (!sim.tension.grabbing) return; sim.tensionRelease(); controls.enabled = true; tenPtr = null }
  el.addEventListener('pointerdown', (e) => {
    if (!tenOn || e.button !== 0 || e.target !== renderer.domElement) return
    const g = tenDown(e.clientX, e.clientY); if (!g) return
    e.stopPropagation(); e.preventDefault(); controls.enabled = false; tenPtr = e.pointerId
    try { renderer.domElement.setPointerCapture(e.pointerId) } catch {}
  }, true)
  renderer.domElement.addEventListener('pointermove', (e) => { if (tenPtr === e.pointerId) tenMove(e.clientX, e.clientY) })
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) renderer.domElement.addEventListener(ev, (e) => { if (tenPtr === e.pointerId) tenUp() })
  function setTension(on) {
    on = !!on && !hold
    if (on === tenOn) return tenOn
    tenOn = on; el.classList.toggle('tension', on)
    if (on) { tenPrev = strainUi.mode; if (strainUi.mode !== 'strain') strainUi.setMode('strain') }
    else { tenUp(); if (tenPrev && tenPrev !== 'strain') strainUi.setMode(tenPrev); tenPrev = null }
    sim.setTension(on, last?.body); touch()
    return tenOn
  }
  const keyOf = (garment, body) => JSON.stringify(garment.measured) + '|' + garment.fabric?.presetId + '|' + body.id + (garment.options ? '|' + JSON.stringify(garment.options) : '') // 셔츠: 옵션(박스 플리트 등)만 바뀌어도 다시 계산
  function applyMode() {
    const on = mode === 'sim' && sim.hasFrames
    sim.setVisible(mode === 'sim')
    if (cur.garG) cur.garG.visible = !on
  }
  // 미리 계산한 정착 결과: 패턴·원단·몸·옵션이 표준과 똑같을 때(keyOf 일치)만 쓴다. 없거나 실패하면 실제 계산
  const cacheIdx = fetch('/app/media/sim-cache/index.json').then((r) => (r.ok ? r.json() : null)).then((j) => j?.keys || {}).catch(() => ({}))
  // M 팔 내리기(12/5): 스위치(app.js armLowOn, ?armlow=1 · window.__armLow)가 켜졌을 때만 sim-cache-m(팔 35° → 25° track 포함). 꺼지면 아래 예전 경로 그대로
  const armLowOn = () => !!window.__armLowOn?.()
  let cacheIdxM = null
  const idxM = () => (cacheIdxM ??= fetch('/app/media/sim-cache-m/index.json').then((r) => (r.ok ? r.json() : null)).then((j) => j?.keys || {}).catch(() => ({})))
  // F 원단 비교(12/5 판정 9 (a)): sim-cache-f(표준 티 × 니트 4종 × 남·여, 팔 35°, scripts/precompute-fabric.mjs)를 칩으로 골라 재생만 한다(계산 없음).
  // 키는 keyOf와 같은 식(패턴|원단 id|몸) → 표준 티 · 남여 표준 몸일 때만 4종이 다 있다. 셔츠 · 다른 치수 · 다른 몸 = null(칩 숨김)
  let cacheIdxF = null, fab = null, fabN = 0, armC = null   // fab = 재생 중인 비교 원단 id(null = 기본 재생) · armC = 기본 재생의 sim-cache-m 결과(되감기용)
  const idxF = () => (cacheIdxF ??= fetch('/app/media/sim-cache-f/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null))
  const fKey = (g, b, id) => JSON.stringify(g.measured) + '|' + id + '|' + b.id
  async function fabricChoices() {
    const L = last
    if (!L || mode !== 'sim' || L.garment.item === 'shirt' || L.garment.sim || L.garment.options) return null
    const j = await idxF(); if (!j?.keys || !j.fabrics || last !== L) return null
    const list = Object.entries(j.fabrics).map(([id, f]) => ({ id, name: f.name, gsm: f.gsm, file: j.keys[fKey(L.garment, L.body, id)] })).sort((a, b) => a.gsm - b.gsm)
    const cur = L.garment.fabric?.presetId
    if (list.length < 2 || list.some((f) => !f.file) || !list.some((f) => f.id === cur)) return null
    return { list, cur, sel: fab ?? cur, cmp: fab != null, body: L.body.id }
  }
  async function setFabric(id) {
    const L = last, ch = await fabricChoices(), f = ch?.list.find((x) => x.id === id)
    if (!f || last !== L) return false
    if (fab === id) return true
    const key = simKey, n = ++fabN
    fab = id
    const [c, d] = await Promise.all([fetch('/app/media/sim-cache-f/' + f.file).then((r) => r.json()).catch(() => null), dressFor(fKey(L.garment, L.body, id))])
    if (!c || simKey !== key || fabN !== n) { if (fabN === n && !c) fab = null; return false }
    const play = () => { if (simKey === key && fabN === n) { sim.setLookFabric(id); sim.startCached(c, L.garment, d ? { dress: d } : null); touch() } }   // P4b 7: 원단을 바꾸면 그 원단의 실제 궤적으로 다시 입힌다(레이온 · 슈퍼 헤비 움직임 차이)
    // 팔: 비교 캐시는 35°. 기본 재생이 25°로 내려가 있으면 같은 표준 천 track을 거꾸로(25° → 35°) 되감은 뒤 바꾼다(되감기 끝 = preLower.pos = sim-cache-f 표준 170과 같은 위치)
    const curC = poseC || armC
    if (pose !== 'base') { pose = 'base'; poseN++; poseC = null; poseCb?.() }   // N3: 원단 비교 캐시는 팔 35°(기본 포즈) → 포즈를 기본으로
    if (simArm && Math.abs(simArm.deg - 35) > 1e-6 && curC?.arm && curC.preLower) sim.rewindArm(curC, play)
    else play()
    return true
  }
  // 기장(드레이프 길이) = 캐시 메타 drape.hangLen(mm). 파일마다 한 번만 읽는다
  const drapeMemo = new Map()
  const fabricDrape = (file) => { if (!drapeMemo.has(file)) drapeMemo.set(file, fetch('/app/media/sim-cache-f/' + file).then((r) => r.json()).then((c) => c.drape || null).catch(() => null)); return drapeMemo.get(file) }
  // P4b 7 입히기 재생(12/11): 2D → 3D로 넘어올 때 실제 시뮬 궤적(app/media/sim-dress, scripts/precompute-dress.mjs)을 재생한다.
  //   켜는 조건: 실루엣 화면(작업대 hold 아님) · 지금 이 화면이 보임 · 움직임 줄이기 아님 · window.__dressOn()이 false가 아님(app.js: 1분 체험 중 끔 → 체험 시간 그대로, ?dress=0 끔).
  //   궤적이 없는 키(다른 치수 · 셔츠 B 등)는 예전 그대로. 불러오기 실패도 예전 그대로
  let dressIdx = null
  const dressIndex = () => (dressIdx ??= fetch('/app/media/sim-dress/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null))
  const liveNow = () => !hold && document.body.dataset.tab === liveTab && !document.body.classList.contains('tx') && el.clientWidth > 0
  const dressWanted = () => { try { return liveNow() && !matchMedia('(prefers-reduced-motion: reduce)').matches && window.__dressOn?.() !== false } catch { return false } }
  let noDressKey = null   // N3: 포즈를 바꿔 같은 패턴을 다시 재생할 때는 입히기 재생을 다시 하지 않는다(그 키는 이미 입혔음)
  async function dressFor(key) {
    if (key === noDressKey || !dressWanted()) return null
    const j = await dressIndex(), name = j?.keys?.[key], meta = name && j.files?.[name]
    if (!meta) return null
    try {
      const r = await fetch('/app/media/sim-dress/' + meta.file); if (!r.ok) return null
      const raw = new Int16Array(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
      const n3 = meta.n * 3, data = new Int16Array(raw.length)
      for (let i = 0; i < raw.length; i++) data[i] = i < n3 ? raw[i] : data[i - n3] + raw[i]   // 차분 → 절대(Int16 · q mm)
      return dressWanted() ? { meta, data, live: liveNow } : null
    } catch { return null }
  }
  function startSim(garment, body, key) {
    simSrc = { key, garment, body }
    fab = null; fabN++; armC = null; poseC = null; sim.setLookFabric(null)
    if (poseNow() !== 'base') return startPose(garment, body, key, poseNow())
    reframe(35)
    if (armLowOn()) return startSimArm(garment, body, key)
    cacheIdx.then((idx) => {
      if (simKey !== key) return
      const f = idx[key]
      if (!f) return sim.start(garment, body)
      return Promise.all([fetch('/app/media/sim-cache/' + f).then((r) => r.json()), dressFor(key)]).then(([c, d]) => { if (simKey === key) sim.startCached(c, garment, d ? { dress: d } : null) })
    }).catch(() => { if (simKey === key) sim.start(garment, body) })
  }
  function startSimArm(garment, body, key) {
    idxM().then((idx) => {
      if (simKey !== key) return
      const f = idx[key]
      if (!f) return sim.start(garment, body)
      return Promise.all([fetch('/app/media/sim-cache-m/' + f).then((r) => r.json()), dressFor(key)]).then(([c, d]) => {
        if (simKey !== key) return
        sim.startCached(c, garment, d ? { arm: true, dress: d } : { arm: true }); armC = c; poseMemo.set(key + '|base', Promise.resolve(c)); setTimeout(() => { if (simKey === key) preloadPoses(key, body) }, 1500)
        // 끝 프레임용 정확 메쉬(면 뜨기 약 0.4~0.5초)를 35° 정착을 보이는 동안(sim-view ARM.holdMs) 미리 만든다
        if (c.arm) setTimeout(() => { if (simKey === key) buildAvatar(body, AVATAR.cell, { armDeg: c.arm.toDeg }) }, 30)
      })
    }).catch(() => { if (simKey === key) sim.start(garment, body) })
  }
  // ---- N3 시뮬 포즈(12/11): 기본(지금 경로 그대로 · 해시 불변) · 손 내리기 · 양팔 벌리기 (· 손 들기). 팔 각도는 build.mjs armSpecAt · collide setArmAngle · avatar armDeg 같은 경로.
  //   표준 티 · 표준 셔츠(A) × 남 · 여 = 미리 계산한 실제 시뮬(app/media/sim-pose, scripts/precompute-pose.mjs: 35° 정착 → 팔 옮기기 → 다시 정착, 관통 0 · 정착 판정 통과한 포즈만).
  //   그 밖의 패턴 · 몸 · 셔츠 B = 워커가 처음부터 실제로 계산(config.armLower). 바꿀 때: 지금 보이는 팔 궤적을 거꾸로 35°까지 되감은 뒤(기록 프레임) 새 포즈 궤적을 재생
  const POSE_LIST = ['down', 'base', 'open', 'raise']
  let pose = 'base', poseIdx = null, poseN = 0, poseC = null, poseCb = null, poseJ = null
  const poseIndex = () => (poseIdx ??= fetch('/app/media/sim-pose/index.json').then((r) => (r.ok ? r.json() : null)).catch(() => null).then((j) => { poseJ = j; return j }))
  poseIndex()
  /** 지금 패턴 · 몸에서 고를 수 있는 포즈: 표준 키에서 판정을 못 넘은 포즈(index.fail)는 이유와 함께 끈다. 다른 키는 실제 계산이라 모두 켬 */
  function poseAvail() {
    const out = { base: { ok: true, deg: null } }, j = poseJ
    const S = bgKeyNow() ? bgState(simKey) : null   // E2: 비표준 패턴 = 배경 계산 상태(끈 포즈 · 판정 못 넘은 포즈는 이유와 함께)
    if (S && j) bgOffs(S, j, simSrc.garment, simSrc.body)
    for (const p of ['down', 'open', 'raise']) { const deg = j?.poses?.[p]?.deg, P = S?.poses[p], bad = P && ['off', 'failed'].includes(P.state) ? P.why || '판정 못 넘음' : null, why = j?.fail?.[simKey]?.[p] || bad; out[p] = { ok: Number.isFinite(deg) && !why && mode === 'sim' && !hold, deg: deg ?? null, why: !Number.isFinite(deg) ? '없음' : why || (mode !== 'sim' ? '시뮬 계산에서만' : null), ...(P ? { bg: P.state } : {}) } }
    return out
  }
  const poseOn = () => window.__poseOn?.() !== false   // app.js: 1분 체험 중 false → 기본만(체험 시간 불변)
  const poseNow = () => (poseOn() ? pose : 'base')
  const poseDur = (deg) => Math.max(2, +(Math.abs(deg - 35) / 12).toFixed(2))   // scripts/precompute-pose.mjs durOf와 같은 값
  const gunzipJson = async (url) => { const r = await fetch(url); if (!r.ok) return null; return JSON.parse(await new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).text()) }
  async function poseCache(key, p) {
    const j = await poseIndex(), file = j?.keys?.[key]?.[p]
    if (!file) return null
    try { return await gunzipJson('/app/media/sim-pose/' + file) } catch { return null }
  }
  // D1(12/11) 빠른 전환: 같은 패턴 · 몸의 포즈 캐시(+ 기본 팔 캐시 sim-cache-m)를 첫 재생 뒤 미리 받아 두고(gzip 0.3~1.3MB), 끝 자세 정확 아바타(면 뜨기 0.4초)도 미리 만든다.
  //   포즈를 누르면 sim-view switchArm이 메쉬를 다시 만들지 않고 기록 프레임만 이어 재생한다(봉제 · 정착 다시 안 함)
  const poseMemo = new Map()   // 'key|포즈' → Promise<캐시 | null>
  function poseTarget(key, p) {
    const k = key + '|' + p
    if (!poseMemo.has(k)) {
      if (poseMemo.size > 24) poseMemo.clear()
      poseMemo.set(k, p === 'base'
        ? (armLowOn() ? idxM().then((idx) => (idx[key] ? fetch('/app/media/sim-cache-m/' + idx[key]).then((r) => r.json()) : null)).catch(() => null) : Promise.resolve(null))
        : poseCache(key, p))
    }
    return poseMemo.get(k)
  }
  function preloadPoses(key, body) {
    poseIndex().then((j) => {
      let k = 0
      for (const p of ['base', 'down', 'open', 'raise']) {
        if (p !== 'base' && (!j?.keys?.[key]?.[p] || j?.fail?.[key]?.[p])) continue
        poseTarget(key, p).then((c) => { if (c?.arm) setTimeout(() => { if (simKey !== key) return; sim.prepArm(c); buildAvatar(body, AVATAR.cell, { armDeg: c.arm.toDeg }); for (let d = Math.min(c.arm.fromDeg, c.arm.toDeg); d <= Math.max(c.arm.fromDeg, c.arm.toDeg) + POSE_FIT_STEP; d += POSE_FIT_STEP * 4) poseFitWarm(d) }, 400 * ++k) })
      }
    })
  }
  // ---- E2(12/12, D6b C · 사용자 결정 12/12) 비표준 패턴(캐시 없는 실시간 계산) 세 포즈 배경 미리 계산 ----
  //   기본 35° 정착이 끝난 직후 워커(engine/sim/worker.mjs 'pose')를 코어 수만큼(hardwareConcurrency − 1, 최대 3) 띄워 내리기 → 벌리기 → 들기 순으로
  //   scripts/precompute-pose.mjs와 같은 정식 경로(35° 경유 · 같은 config · 포즈별 설정 E1 CALC = 표준 캐시 arm에 적힌 값)로 계산하고 같은 판정을 한다.
  //   통과한 결과는 메모리에(키 = keyOf, 표준 캐시와 같은 형식) → 포즈 전환 = 표준과 같은 기록 재생(switchArm). 판정 못 넘은 포즈는 이유와 함께 끈다.
  //   준비 전에 누르면 진행 표시(Run check 4번째 줄)를 보이며 기다렸다가 준비되면 바꾼다. 같은 계산은 두 번 돌리지 않는다(돌고 있는 것을 기다림 · 끝난 것은 메모리).
  //   패턴(키)이 바뀌면 돌던 워커를 끄고(terminate) 새 패턴으로 다시. 끈 스위치: window.__poseBg = false 또는 ?posebg=0 → 예전 D1 실시간 경로(moveLive)
  const bgOn = () => { if (hold || typeof Worker === 'undefined' || window.__poseBg === false) return false; try { return new URLSearchParams(location.search).get('posebg') !== '0' } catch { return true } }
  const BG_POSES = ['down', 'open', 'raise']
  const bgMemo = new Map()   // keyOf → S { key, poses: { p → P }, c35, workers, live, ... } (최근 4개 키)
  const bgLog = { starts: {}, done: {}, cancels: 0, switches: [] }   // 검사용: 'key|포즈' → 시작 · 끝 횟수(같은 계산 두 번 = 끝 횟수 2 이상)
  let bgCur = null, bgSeq = 0, bgWait = null
  const bgK = () => Math.max(1, Math.min(3, Number.isFinite(window.__poseBgK) ? window.__poseBgK : (navigator.hardwareConcurrency || 2) - 1))
  const defer = () => { let resolve; const promise = new Promise((r) => { resolve = r }); return { promise, resolve } }
  function bgState(key) {
    let S = bgMemo.get(key)
    if (!S) {
      S = { key, poses: {}, workers: new Map(), live: false, base: defer(), c35: null }
      for (const p of BG_POSES) S.poses[p] = { state: 'idle', ...defer() }
      bgMemo.set(key, S)
      for (const k of [...bgMemo.keys()]) if (bgMemo.size > 4 && k !== key && bgMemo.get(k) !== bgCur) bgMemo.delete(k)
    }
    return S
  }
  /** 표준 캐시(sim-pose index)에서 같은 품목 · 성별의 포즈 상태: 판정 못 넘어 끈 포즈(fail)는 비표준에서도 끈다. 파일이 있으면 그 계산 설정(arm.sub 등)을 쓴다 */
  function stdPose(j, item, sex, p) {
    const tag = `${item}-${sex}`, file = `${p}-${tag}.json.gz`
    const tagOf = (k) => { for (const f of Object.values(j?.keys?.[k] || {})) { const m = /^\w+-(\w+-[mf])\.json\.gz$/.exec(f); if (m) return m[1] } const s = k.split('|'); return `${s.length > 3 ? 'shirt' : 'tee'}-${(s[2] || '').slice(-1)}` }
    for (const v of Object.values(j?.keys || {})) if (v[p] === file) return { file }
    for (const [k, v] of Object.entries(j?.fail || {})) if (v[p] && tagOf(k) === tag) return { why: v[p] }
    return {}
  }
  const calcMemo = new Map()
  const calcOf = (file) => { if (!calcMemo.has(file)) calcMemo.set(file, gunzipJson('/app/media/sim-pose/' + file).then((c) => { if (!c?.arm) return {}; const { fromDeg, toDeg, durSec, fric, lowerSec, q, frames, track, basis, ...calc } = c.arm; return calc }).catch(() => ({}))); return calcMemo.get(file) }
  const b64of = (ta) => { const u = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s) }
  /** 기본(35°) 궤적: 배경 결과의 35° 정착(preLower) 한 자세. 포즈 → 기본 전환은 이 끝(= 화면 실시간 정착과 같은 계산 위치)으로 되감는다 */
  function bgBase(c, S) {
    const X = new Float32Array(Uint8Array.from(atob(c.preLower.pos), (ch) => ch.charCodeAt(0)).buffer), q = c.arm.q, n3 = c.n * 3, tr = new Int16Array(2 * n3)
    for (let i = 0; i < n3; i++) tr[i] = tr[i + n3] = Math.round(X[i] / q)
    return { v: 1, key: S.key, n: c.n, trisType: c.trisType, mesh: c.mesh, pose: null, bg: true, pos: c.preLower.pos, sewSec: c.sewSec, settleSec: c.preLower.settleSec, settled: true, metrics: c.preLower.metrics, sew: c.sew, inputHash: S.mainHash ?? null,
      arm: { fromDeg: 35, toDeg: 35, durSec: 0, fric: 1, q, frames: [{ t: 0, deg: 35 }, { t: 0.001, deg: 35 }], track: b64of(tr) }, preLower: c.preLower }
  }
  function bgCancel(S) {
    if (!S) return
    let k = 0
    for (const [p, w] of S.workers) { w.terminate(); k++; const P = S.poses[p]; P.state = 'idle'; P.prog = null }
    for (const p of BG_POSES) if (S.poses[p].state === 'queued') S.poses[p].state = 'idle'
    S.workers.clear(); S.live = false; S.queue = []
    if (k) bgLog.cancels += k
    if (bgCur === S) bgCur = null
  }
  /** 이 품목 · 성별에서 끈 포즈(표준 판정 못 넘음 · 각도 없음)를 정한다(계산 전에 칸을 끌 수 있게) */
  function bgOffs(S, j, garment, body) {
    if (!j) return
    const item = garment?.item === 'shirt' ? 'shirt' : 'tee', sex = body?.sex === 'f' ? 'f' : 'm'
    for (const p of BG_POSES) {
      const P = S.poses[p]
      if (P.state !== 'idle') continue
      const deg = j.poses?.[p]?.deg; P.deg = deg ?? null
      if (!Number.isFinite(deg)) { P.state = 'off'; P.why = '없음'; P.resolve(null); continue }
      const sp = stdPose(j, item, sex, p)
      if (sp.why) { P.state = 'off'; P.why = sp.why; P.resolve(null); continue }   // 같은 품목 · 성별 표준에서 판정 못 넘어 끈 포즈(사용자 결정 12/12: 셔츠 남 · 여 들기 끔 등)
      P.std = sp.file || null
      if (P.std) calcOf(P.std)   // 계산 설정을 기본 정착이 도는 동안 미리 읽어 둔다(정착 직후 바로 시작)
    }
  }
  /** 기본 실시간 정착이 끝나면(sim 이벤트) 배경 계산 시작. 정착 판정을 못 넘으면 포즈 계산 안 함(시작 상태가 판정 전) */
  let simSrc = null   // 지금 키의 계산 입력(startSim이 받은 garment · body, 셔츠 B 포함)
  function bgHook(ev) {
    if (!ev.finished || hold || !bgOn() || sim.info.cached || sim.info.arm || !simSrc || simSrc.key !== simKey || !sim.liveReady) return
    const S = bgState(simKey); S.garment = simSrc.garment; S.body = simSrc.body; S.tMain = performance.now(); S.mainHash = sim.info.doneMsg?.inputHash ?? null
    if (S.c35) S.c35.inputHash = S.mainHash
    if (sim.info.settled !== true) { for (const p of BG_POSES) { const P = S.poses[p]; if (P.state === 'idle') { P.state = 'off'; P.why = '기본 정착 판정 못 함'; P.resolve(null) } } poseCb?.(); return }
    setTimeout(() => { if (simKey === S.key) bgStart(S, S.garment, S.body).then(bgEmit) }, 0)
  }
  const bgKeyNow = () => bgOn() && simSrc?.key === simKey && !poseJ?.keys?.[simKey] && !poseJ?.fail?.[simKey] && (bgMemo.has(simKey) || !sim.info.cached)
  /** 기본 정착이 끝난 직후(실시간 · 판정 통과) 부른다. 이미 끝난 포즈는 메모리 그대로, 도는 중이면 그대로 둔다 */
  async function bgStart(S, garment, body) {
    if (!bgOn() || !poseOn() || S.live) return
    if (bgCur && bgCur !== S) bgCancel(bgCur)
    bgCur = S; S.live = true; S.garment = garment; S.body = body
    const j = await poseIndex()
    if (bgCur !== S) return
    bgOffs(S, j, garment, body)
    for (const p of BG_POSES) {
      const P = S.poses[p]
      if (P.state !== 'idle') continue
      P.calc = P.std ? await calcOf(P.std) : {}
      if (bgCur !== S) return
      if (P.state === 'idle') P.state = 'queued'
    }
    S.queue = BG_POSES.filter((p) => S.poses[p].state === 'queued')   // 순서: 내리기 → 벌리기 → 들기
    S.tStart = performance.now()
    poseCb?.(); bgPump(S)
  }
  function bgPump(S) {
    if (bgCur !== S) return
    while (S.workers.size < bgK() && S.queue.length) bgRun(S, S.queue.shift())
    if (!S.workers.size && !S.queue.length) S.live = false
  }
  function bgRun(S, p) {
    const P = S.poses[p], id = ++bgSeq, k = S.key + '|' + p, body = S.body
    const w = new Worker('/engine/sim/worker.mjs', { type: 'module' })
    bgLog.starts[k] = (bgLog.starts[k] || 0) + 1
    P.state = 'running'; P.t0 = performance.now(); P.prog = null; S.workers.set(p, w)
    const config = { armLower: { toDeg: P.deg, durSec: poseDur(P.deg), fric: 1, ...(P.calc || {}) } }
    const end = (pass, data, why, r, wallMs) => {
      w.terminate(); S.workers.delete(p)
      bgLog.done[k] = (bgLog.done[k] || 0) + 1
      Object.assign(P, { tReady: performance.now(), wallMs: Math.round(wallMs ?? performance.now() - P.t0), readyMs: Math.round(performance.now() - (S.tMain ?? P.t0)), r: r || null, prog: null })
      if (pass) {
        P.state = 'ready'; P.c = data; P.check = data.check
        if (!S.c35) { S.c35 = bgBase(data, S); S.base.resolve(S.c35) }
        setTimeout(() => { if (simKey !== S.key) return; sim.prepArm(data); buildAvatar(body, AVATAR.cell, { armDeg: P.deg }); for (let d = Math.min(35, P.deg); d <= Math.max(35, P.deg) + POSE_FIT_STEP; d += POSE_FIT_STEP * 4) poseFitWarm(d) }, 0)   // 표준 미리 받기(preloadPoses)와 같은 준비
      } else { P.state = 'failed'; P.why = why || '판정 못 넘음' }
      P.resolve(pass ? data : null)
      poseCb?.(); bgEmit(); bgPump(S)
    }
    w.onmessage = (e) => { const m = e.data; if (m.id !== id) return; if (m.type === 'pose-prog') { P.prog = m; if (bgWait?.p === p) bgEmit() } else if (m.type === 'pose-done') end(m.pass, m.data, m.fail, m.r, m.wallMs) }
    w.onerror = (e) => end(false, null, '계산 오류 · ' + (e.message || ''))
    w.postMessage({ type: 'pose', id, pose: p, key: S.key, garment: S.garment, body, config })
  }
  // 진행 표시(app.js simUi 4번째 줄 '포즈'): 기다리는 포즈의 배경 계산 단계 · 엔진 진행률(실제 값). 보이는 천 · 아바타는 35° 정착 그대로(ev.arm 안 보냄)
  const BG_PH = { place: '배치', sew: '봉제', settle: '35° 정착', lower: '팔 옮기기 · 다시 정착' }
  function bgEmit() {
    const W = bgWait, S = W && bgMemo.get(W.key)
    if (!W || !S || simKey !== W.key || !sim.info.done || sim.info.cached) return
    const P = S.poses[W.p], g = P.prog, deg = P.deg
    const st = P.state === 'queued' ? '대기' : g ? BG_PH[g.phase] || g.phase : '시작'
    const pct = g && g.phase !== 'lower' ? Math.round(Math.min(0.99, g.progress || 0) * 100) : null
    const order = BG_POSES.filter((p) => ['queued', 'running'].includes(S.poses[p].state)).length
    simCb?.({ ...sim.info, done: false, phase: 'lower', started: false, finished: false, arm: null, pose: null,
      bgWait: { pose: W.p, deg, state: P.state, stage: st, phase: g?.phase ?? null, pct, armDeg: g?.armDeg ?? null, simTime: g?.simTime ?? null, sec: +((performance.now() - W.t0) / 1000).toFixed(1), left: order } })
  }
  /** 배경 계산 키에서 포즈 바꾸기: 준비됐으면 바로 기록 재생, 아니면 진행 표시하며 기다렸다가 */
  async function bgSet(p, n) {
    const key = simKey, S = bgState(key)
    if (p === 'base') {
      bgWait = null
      if (!sim.armNow) { simCb?.(sim.info); return pose }   // 지금 보이는 것이 실시간 35° 정착 = 기본
      const c35 = S.c35
      if (c35 && sim.switchArm(c35)) { poseC = null; reframe(35); noDressKey = simKey; return pose }
      return pose
    }
    const P = S.poses[p], W = { p, n, key, t0: performance.now() }
    bgWait = W
    if (sim.info.done && !sim.info.cached && !sim.armNow && !S.live && P.state === 'idle' && S.garment) bgStart(S, S.garment, S.body)   // 1분 체험 뒤 등 시작 안 된 경우
    bgEmit()
    const c = await P.promise
    if (poseN !== n || simKey !== key) return pose
    // 기본 실시간 정착이 아직이면(같은 키로 돌아와 메모리 결과가 이미 있을 때) 끝날 때까지
    while (!(sim.armNow || sim.liveReady)) { await new Promise((r) => setTimeout(r, 50)); if (poseN !== n || simKey !== key) return pose }
    bgWait = null
    if (!c) { pose = 'base'; poseCb?.(); simCb?.(sim.info); return pose }   // 판정 못 넘음 → 기본 그대로(칸은 이유와 함께 꺼짐)
    if (!sim.armNow) { S.match = sim.adoptLive(S.c35) }
    const t0 = performance.now()
    if (sim.switchArm(c)) {
      poseC = c; reframe(Math.max(35, c.arm.toDeg)); noDressKey = simKey
      if (!buildAvatarReady(last.body, c.arm.toDeg)) setTimeout(() => { if (simKey === key) buildAvatar(last.body, AVATAR.cell, { armDeg: c.arm.toDeg }) }, 0)
      bgLog.switches.push({ key: key.slice(-40), p, waitedMs: Math.round(t0 - W.t0), readyBeforeClick: P.tReady != null && P.tReady <= W.t0, sw: sim.info.switch })
    } else { console.warn('배경 포즈 전환 못 함', p); pose = 'base'; poseCb?.() }
    return pose
  }
  function startPose(garment, body, key, p) {
    const n = poseN
    poseIndex().then(async (j) => {
      if (simKey !== key || poseN !== n) return
      const deg = j?.poses?.[p]?.deg
      if (!Number.isFinite(deg) || j?.fail?.[key]?.[p]) { pose = 'base'; poseCb?.(); return startSim(garment, body, key) }   // 이 포즈가 없거나 이 옷 · 몸에서 판정을 못 넘음 → 기본(같은 계산을 다시 돌려도 같은 결과)
      const c = await poseCache(key, p)
      if (simKey !== key || poseN !== n) return
      reframe(Math.max(35, deg))
      if (c) { poseC = c; sim.startCached(c, garment, { arm: true }); setTimeout(() => { if (simKey === key) buildAvatar(body, AVATAR.cell, { armDeg: deg }) }, 30); setTimeout(() => { if (simKey === key) preloadPoses(key, body) }, 1500); return }
      if (bgOn()) { sim.start(garment, body); return bgSet(p, n) }   // E2: 기본 35°를 실시간으로 → 정착 직후 배경 계산 → 준비되면 이 포즈로(같은 계산 한 번)
      sim.start(garment, body, { armLower: { toDeg: deg, durSec: poseDur(deg), fric: 1 } })   // 캐시 없는 패턴: 실제 계산(배치 → 봉제 → 35° 정착 → 팔 옮기기 → 다시 정착)
    }).catch(() => { if (simKey === key) sim.start(garment, body) })
  }
  /** 포즈 바꾸기. 같은 패턴 · 몸이면 지금 팔 궤적을 35°로 되감고 새 포즈를 재생(실제 시뮬 기록 · 또는 실제 계산) */
  async function setPose(p) {
    if (!POSE_LIST.includes(p) || hold) return pose
    if (p === pose) return pose
    const j = await poseIndex()
    if (p !== 'base' && (!Number.isFinite(j?.poses?.[p]?.deg) || j?.fail?.[simKey]?.[p])) return pose
    if (bgKeyNow()) bgOffs(bgState(simKey), j, simSrc.garment, simSrc.body)
    if (p !== 'base' && bgKeyNow() && ['off', 'failed'].includes(bgMemo.get(simKey)?.poses[p]?.state)) return pose   // E2: 배경 판정 못 넘은 포즈
    pose = p; const n = ++poseN; poseCb?.()
    if (mode !== 'sim' || !last) return pose
    if (bgKeyNow()) return bgSet(p, n)   // E2: 비표준 패턴 = 배경 미리 계산 결과로(준비 전이면 진행 표시하며 대기)
    // D1 빠른 전환: 지금 보이는 팔 궤적 → 35° → 새 포즈 궤적(기록 프레임 이어 재생, 메쉬 · 봉제 · 정착 다시 안 함). 못 하면(다른 메쉬 · 캐시 없음 · 실시간 계산 중) 아래 예전 길
    if (sim.armNow && !sim.info.dress?.playing) {
      const key = simKey, next = await poseTarget(key, p)
      if (poseN !== n || simKey !== key) return pose
      if (next?.arm && sim.switchArm(next)) {
        if (p === 'base') { poseC = null; armC = next } else poseC = next
        reframe(Math.max(35, next.arm.toDeg)); noDressKey = simKey
        if (!buildAvatarReady(last.body, next.arm.toDeg)) setTimeout(() => { if (simKey === key) buildAvatar(last.body, AVATAR.cell, { armDeg: next.arm.toDeg }) }, 0)
        preloadPoses(key, last.body)
        return pose
      }
    }
    // D1 실시간(표준 아닌 패턴 · 셔츠 B): 워커의 끝난 run에서 팔만 지금 각도 → 새 각도로 옮겨 다시 정착(배치 · 봉제 · 처음 정착 다시 안 함). 실시간 기본 = 35°
    if (!sim.info.cached && sim.liveReady) {
      const key = simKey, toDeg = p === 'base' ? 35 : j.poses[p].deg, fromDeg = sim.info.arm?.deg ?? 35
      const again = () => { if (poseN === n && simKey === key && last) { simKey = ''; simSync(last.garment, last.body, true) } }
      if (sim.moveLive(toDeg, Math.max(2, +(Math.abs(toDeg - fromDeg) / 12).toFixed(2)), again)) {
        poseC = null; reframe(Math.max(35, toDeg)); noDressKey = simKey
        setTimeout(() => { if (simKey === key && last) buildAvatar(last.body, AVATAR.cell, { armDeg: toDeg }) }, 30)
        return pose
      }
    }
    const curC = sim.info.done || sim.info.arm ? (poseC || armC) : null
    noDressKey = simKey
    const go = () => { if (poseN !== n || !last) return; simKey = ''; simSync(last.garment, last.body, true) }
    if (curC?.arm && curC.preLower && simArm && Math.abs(simArm.deg - 35) > 1e-6) sim.rewindArm(curC, go)
    else go()
    return pose
  }
  // 아바타 팔: 보이는 천의 팔 각도(simArm = sim info.arm)에 맞춘다. 중간 = poseArms(35° 메쉬 옮기기) + 그 각도 몸 거리 함수 면 위로 투영(D1), 끝 각도 = buildAvatar({armDeg}) 정확 메쉬. 천이 안 보이거나 arm 없으면 35° 원래 메쉬
  let simArm = null
  // D1(12/11): 옮기는 동안 아바타가 어깨 · 겨드랑이에서 충돌면보다 최대 44mm 밖(옛 강체 근사) → 천 밑에서 검게 비쳐 진동 솔기가 뜯긴 것처럼 보였다.
  //   투영(poseArms fit, 약 25ms)을 POSE_FIT_STEP°마다 한 번만 계산해 두고 그 사이는 직선 보간(같은 점 · 삼각형, 현 처짐 2.5°·팔 700mm에서 0.2mm 안쪽 = 천 밑으로 숨음)
  const POSE_FIT_STEP = 2.5
  function poseFitWarm(deg) {   // 미리 받기 때 몇 각도만 미리 투영(첫 전환 첫 프레임 끊김 줄이기)
    const bg = cur.bodyG; if (!bg) return
    const ud = bg.userData, fits = (ud.poseFits ??= new Map()), d0 = +(Math.floor(deg / POSE_FIT_STEP) * POSE_FIT_STEP).toFixed(2)
    if (!fits.has(d0)) fits.set(d0, poseArms(buildAvatar(cur.body), d0, undefined, { fit: cur.body }))
  }
  function poseFit(av, deg, ud, P, N) {
    const fits = (ud.poseFits ??= new Map()), at = (d) => { let f = fits.get(d); if (!f) { f = poseArms(av, d, undefined, { fit: cur.body }); fits.set(d, f) } return f }
    const d0 = Math.floor(deg / POSE_FIT_STEP) * POSE_FIT_STEP, d1 = d0 + POSE_FIT_STEP, t = (deg - d0) / POSE_FIT_STEP
    const A = at(+d0.toFixed(2)), B = t > 1e-6 ? at(+d1.toFixed(2)) : A
    for (let i = 0; i < P.length; i++) { P[i] = A.positions[i] + (B.positions[i] - A.positions[i]) * t; N[i] = A.normals[i] + (B.normals[i] - A.normals[i]) * t }
  }
  function armSync() {
    const a = mode === 'sim' && sim.hasFrames ? simArm : null, bg = cur.bodyG
    if (!bg) return
    const m = bg.children[0], ud = bg.userData
    const want = !a || Math.abs(a.deg - 35) < 1e-6 ? null : a.exact ? 'x' + a.to : 'p' + a.deg.toFixed(2)   // N3: 35° 위(벌리기 · 들기)도 같은 길
    if ((ud.armKey ?? null) === want) return
    ud.geo35 ??= m.geometry
    if (want == null) { if (m.geometry !== ud.geo35) m.geometry = ud.geo35 }
    else if (a.exact) {
      const k = 'x' + a.to
      if (!ud[k]) { const av = buildAvatar(cur.body, AVATAR.cell, { armDeg: a.to }), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(av.positions, 3)); g.setAttribute('normal', new THREE.BufferAttribute(av.normals, 3)); g.setIndex(new THREE.BufferAttribute(av.indices, 1)); ud[k] = g }
      m.geometry = ud[k]
    } else {
      const av = buildAvatar(cur.body)
      if (!ud.poseGeo) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(av.positions.length), 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(av.normals.length), 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(new THREE.BufferAttribute(av.indices, 1)); ud.poseGeo = g }
      const g = ud.poseGeo
      poseFit(av, a.deg, ud, g.attributes.position.array, g.attributes.normal.array)
      g.attributes.position.needsUpdate = true; g.attributes.normal.needsUpdate = true
      m.geometry = g
    }
    ud.armKey = want; ud.armDeg = a ? a.deg : 35; touch()
  }
  // 셔츠 시뮬 단계(12/2): 'A' 스탠드까지(기본·캐시) | 'B' 깃·커프 + settleFix(실시간 계산, 캐시 없음)
  let simStage = 'A'
  const stageGarment = (g) => (simStage === 'B' && g?.sim?.stage === 'A' ? { ...g, sim: simProxy({ ...g, sim: undefined }, { stage: 'B', settleFix: true }) } : g)
  // 12/14 T1: 같은 패턴 · 몸에서 부자재만 바뀌면(놓기 · 옮기기 · 떼기 · ⌘Z) 시뮬은 그대로 두고 부자재 3D 층만 바꾼다(물리 · 정착 해시 불변)
  let partsSig = null
  function syncParts(garment) {
    const sig = JSON.stringify(garment?.partsTrim3d || null)
    if (sig === partsSig) return
    partsSig = sig
    if (sim.setPartsTrim(garment?.partsTrim3d || null)) touch()
  }
  function simSync(garment, body, animate) {
    if (mode !== 'sim') return
    garment = stageGarment(garment)
    const key = keyOf(garment, body) + (garment?.sim?.stage === 'B' ? '|B' : '')
    if (bgCur && bgCur.key !== key) bgCancel(bgCur)   // E2: 패턴(키)이 바뀌면 배경 계산을 끈다(끝난 결과는 메모리에 남김)
    clearTimeout(simTimer)
    if (key === simKey && sim.info.phase !== 'idle') { syncParts(garment); applyMode(); return }
    const go = () => { simKey = key; partsSig = JSON.stringify(garment?.partsTrim3d || null); startSim(garment, body, key) }
    if (animate) go() // 확정된 변경: 바로 다시 계산
    else { sim.stop(); simKey = ''; fab = null; fabN++; applyMode(); simTimer = setTimeout(go, 700) } // 슬라이더 미리보기: 멈추면 계산
  }

  const fadeTo = (grp, from, to, ms, done) => { setOpacity(grp, from); fades.push({ grp, from, to, t0: performance.now(), ms, done }) }
  function update({ garment, origin, body }, { animate = true } = {}) {
    touch()
    last = { garment, origin, body }
    const bodyChanged = cur.bodyId !== body.id
    if (bodyChanged) {
      const oldB = cur.bodyG, oldG = cur.garG, oldO = cur.originG
      cur.body = body; cur.bodyId = body.id; cur.surf = surface(body)
      cur.bodyG = bodyGroup(body); cur.bodyG.visible = showBody; scene.add(cur.bodyG)
      const inf = cur.bodyG.userData.info
      floor.position.y = inf.floorY; floor.visible = true; floor.material.uniforms.uFoot.value.set(inf.foot.x, inf.foot.z, inf.foot.len, inf.foot.scale)
      if (studio) { studio.mark(cur.bodyG, 'body'); studio.setFloor(inf.floorY) }
      if (floorY !== inf.floorY) { floorY = inf.floorY; setView(viewName) }
      cur.garG = cur.surf.garment(dims(garment)); scene.add(cur.garG); studio?.mark(cur.garG, 'cloth')
      const ms = oldB && animate ? 300 : 0
      for (const g of [oldB, oldG, oldO]) if (g) fadeTo(g, 1, 0, ms || 1, () => { scene.remove(g); dispose(g) })
      if (ms) { fadeTo(cur.bodyG, 0, 1, ms); fadeTo(cur.garG, 0, 1, ms) }
      cur.originG = null
    } else {
      const old = cur.garG
      cur.garG = cur.surf.garment(dims(garment)); scene.add(cur.garG); studio?.mark(cur.garG, 'cloth')
      if (old) { scene.remove(old); dispose(old) }
      if (cur.originG) { scene.remove(cur.originG); dispose(cur.originG); cur.originG = null }
    }
    if (origin) {
      const o = cur.surf.edges(dims(origin), window.__brandHL || '#FF4A3D', 0.95) // 12/14 B1: PAPAYA 모드면 코랄
      o.visible = showOrigin; scene.add(o); cur.originG = o
    }
    simSync(garment, body, animate)
    applyMode()
  }
  function tick() {
    const now = performance.now()
    fades = fades.filter((f) => {
      const t = Math.min(1, (now - f.t0) / f.ms)
      setOpacity(f.grp, f.from + (f.to - f.from) * t)
      if (t >= 1) { f.done?.(); return false }
      return true
    })
  }
  function resize() {
    const w = el.clientWidth, h = el.clientHeight
    if (!w || !h) return
    renderer.setSize(w, h); camera.aspect = w / h; const k0 = fitK; clearColumn(); camera.updateProjectionMatrix(); touch()
    if (spanW || fitK !== k0) setView(viewName)   // 칸 폭이 바뀌면 가로 맞춤 거리도 다시
    else stageVars()
  }
  new ResizeObserver(resize).observe(el)
  // 로고 → 메인 전환 중(body.tx)에는 3D 렌더를 멈춰 나가는 프레임을 가볍게(5차)
  // R+ 2 AO(app/render-ao.js): 장면을 그린 뒤 AO를 곱한다. 끄기: 주소 ?ao=0 (프레임 16ms 넘는 기기용)
  try { if (new URLSearchParams(location.search).get('ao') === '0') AO.on = false } catch {}
  const ao = createAO(renderer, scene, camera)
  const draw = () => { renderer.render(scene, camera); ao.apply() }
  renderer.setAnimationLoop(() => { if (document.body.dataset.tab !== liveTab || document.body.classList.contains('tx') || !el.clientWidth) return; const fading = fades.length > 0; tick(); let moved = controls.update(); if (studio?.follow(camera.position, controls.target)) moved = true; if (lazy && !moved && !fading && dirty <= 0) return; dirty--; draw() })
  setView('front')
  // S(12/15): 사실적 아바타가 3D 칸을 만든 뒤에 도착하면(웹 첫 방문) 엔진 마네킹으로 그려 둔 몸만 바꾼다(같은 몸 · 시뮬 그대로, 300ms 크로스페이드)
  REAL_READY.then(() => { if (cur.bodyG && !cur.bodyG.userData.real && last && realAvatarFor(last.body)) { cur.bodyId = null; update(last) } }).catch(() => {})
  return {
    update, setView, resize,
    prewarm(body) { buildAvatar(body) }, // 다른 몸의 전신 메쉬를 미리 만들어 둔다(약 0.4초, 한 번만)
    setMode(m) { mode = m; if (m === 'sim' && last) { simKey = ''; simSync(last.garment, last.body, true) } applyMode(); armSync() },
    get mode() { return mode },
    onSim(cb) { simCb = cb },
    get simInfo() { return sim.info },
    get colorInfo() { return sim.colorInfo }, // 검사용(test/color-1210.mjs)
    get simTrim() { return sim.trim }, // 셔츠 그리는 층(검사용)
    get simParts() { return sim.partsTrimInfo }, // 12/14 T1 부자재 3D 층(검사용)
    highlightSeams(rules) { sim.highlight(rules); touch() }, // N1: 3D 솔기 빨강(변 id 정규식 목록, null = 끔)
    get seamHl() { return sim.hlInfo },
    get dress() { return sim.info.dress ?? null },
    setTension, get tensionOn() { return tenOn }, get tension() { return sim.tension }, onTension(cb) { tenCb = cb }, // P4b 8 텐션 보기(스페이스 바 · 왼쪽 열 버튼, app.js)
    tensionAt: { down: tenDown, move: tenMove, up: tenUp }, // 검사용: 화면 좌표로 잡기 · 끌기 · 놓기 // P4b 7 입히기 재생 상태(검사용): { playing, t, ph, fall, total, tSet, tEnd, fabric }
    get sewReveal() { return null }, // P3c: 봉제 연출(잔상) 뺌. 검사(test/sew-reveal-1209.mjs)가 '없음'을 확인한다
    setStrain(v) { strainUi.set(!!v) }, get strainInfo() { return sim.strainInfo }, // L1 장력 맵(검사용·데모)
    // P3 보기 모드 · 무대 테마 · 마우스 숫자(검사용·데모)
    setViewMode(m) { strainUi.setMode(m) }, get viewMode() { return strainUi.mode },
    setStageTheme(t) { if (!studio) return; studio.setTheme(t); setThemeAttr(studio.theme); floor.material.uniforms.uShadow.value = showBody ? contact() : 0; touch() },
    get stageTheme() { return studio?.theme ?? null },
    setLight(v) { if (!studio) return; studio.setLight(v); touch(); document.dispatchEvent(new CustomEvent('lunarea:light')) }, get light() { return studio?.light ?? null }, // P3c 조명 프리셋 · 메인 조명 방향(°, 카메라 기준)
    get keyFacing() { return studio ? studio.keyFacing(camera.position, controls.target) : null }, // 검사용: 키 조명 · 카메라 방향 내적(> 0 = 카메라 쪽 반구)
    get stageInfo() { return studio ? studio.info : { env: !!scene.environment, floor: false, shadow: false, theme: null } },
    get look() { return sim.look },
    probeStrain(x, y) { return strainUi.probe(x, y) }, get readout() { return strainUi.readout }, pickStrain: pickAt,
    restartSim() { if (last) { simKey = ''; simSync(last.garment, last.body, true) } },
    setSimStage(st) { simStage = st === 'B' ? 'B' : 'A'; if (last) { simKey = ''; simSync(last.garment, last.body, true) } },
    get simStage() { return simStage },
    get poseBg() { const S = bgMemo.get(simKey); return { on: bgOn(), k: bgK(), key: S ? S.key.slice(-48) : null, live: !!S?.live, match: S?.match ?? null, wait: bgWait ? { p: bgWait.p, ms: Math.round(performance.now() - bgWait.t0) } : null, tStart: S?.tStart ?? null, tMain: S?.tMain ?? null,
      poses: S ? Object.fromEntries(BG_POSES.map((p) => { const P = S.poses[p]; return [p, { state: P.state, deg: P.deg, why: P.why ?? null, calc: P.calc ?? null, t0: P.t0 ?? null, tReady: P.tReady ?? null, readyMs: P.readyMs ?? null, wallMs: P.wallMs ?? null, check: P.check ?? P.r ?? null, prog: P.prog ? { phase: P.prog.phase, progress: P.prog.progress } : null }] })) : null,
      starts: { ...bgLog.starts }, done: { ...bgLog.done }, cancels: bgLog.cancels, switches: bgLog.switches.slice(-8), keys: bgMemo.size } },   // 검사용(test/pose-bg-1212.mjs)
    poseBgResult(p) { const P = bgMemo.get(simKey)?.poses[p]; return P?.c ? { pos: P.c.pos, preLower: P.c.preLower.pos, inputHash: P.c.inputHash, arm: { toDeg: P.c.arm.toDeg, durSec: P.c.arm.durSec, sub: P.c.arm.sub ?? null }, check: P.c.check, garment: bgMemo.get(simKey).garment, body: bgMemo.get(simKey).body } : null },   // 검사용: 직접 계산과 비트 비교
    setPose, get pose() { return poseNow() }, onPose(cb) { poseCb = cb }, poseIndex, get poseAvail() { return poseAvail() }, // N3 시뮬 포즈(app.js 왼쪽 열 포즈 줄)
    fabricChoices, setFabric, fabricDrape, // F 원단 비교 칩(app.js renderFab): 4종 · 지금 고른 것, 고르면 sim-cache-f 재생
    get fabricCmp() { return fab }, // 비교 재생 중인 원단 id(null = 기본 재생). 비교 결과는 검증 화면 toile 입력으로 넘기지 않는다(app.js simUi)
    showBody(v) { touch(); showBody = v; if (cur.bodyG) cur.bodyG.visible = v; floor.material.uniforms.uShadow.value = v ? contact() : 0 },
    showOrigin(v) { touch(); showOrigin = v; if (cur.originG) cur.originG.visible = v },
    get canvas() { return renderer.domElement },
    // Q 12/15: 머리 꼭대기의 화면 좌표(px, 뷰포트 기준). 무대 위 안내 줄(app.js 텐션 안내)이 머리와 겹치면 숨기는 데 쓴다. 몸 메쉬 상자 꼭대기 가운데를 지금 카메라로 투영
    get headTopPx() {
      const g = cur.bodyG; if (!g || !el.clientWidth) return null
      if (!headTop.has(g)) { const b = new THREE.Box3().setFromObject(g); headTop.set(g, new THREE.Vector3((b.min.x + b.max.x) / 2, b.max.y, (b.min.z + b.max.z) / 2)) }
      camera.updateMatrixWorld(); const q = headTop.get(g).clone().project(camera); if (!Number.isFinite(q.y)) return null
      const r = el.getBoundingClientRect(); return { x: r.left + (q.x + 1) * 0.5 * r.width, y: r.top + (1 - q.y) * 0.5 * r.height }
    },
    get camera() { return { camera, controls } }, // 검사용(test/shoulder-shots.mjs 어깨 확대 컷)
    get three() { return { scene, renderer, camera, controls } }, // 검사용(얼룩 진단)
    renderFrame: draw, // 검사용(test/render-plus.mjs 프레임 시간)
    get armView() { const ud = cur.bodyG?.userData; return { deg: ud?.armDeg ?? 35, key: ud?.armKey ?? null, sim: sim.info.arm ?? null, positions: cur.bodyG?.children[0].geometry.attributes.position.array ?? null, cloth: sim.clothPos, clothN: sim.clothNrm } }, // 검사용(test/arm-low-view.mjs)
    get renderInfo() { return { ao: { ...ao.stats, scale: AO.scale }, mesh: sim.renderMesh } },
    setAO(v) { AO.on = !!v }, // 검사용·전시 기기 대응
    get aoView() { return ao }, // 검사용(AO 값 읽기)
  }
}
