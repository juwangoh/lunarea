// 전신 아바타: 얼굴 없는 무광 마네킹 한 덩어리 메쉬. (UI v5 15절)
// 몸통·팔은 engine/body/build.mjs의 단면·팔 데이터를 런타임에 그대로 읽어 시뮬 충돌면(engine/sim/collide.mjs)과 같은 식으로 쓴다.
// 머리·손·다리·발은 Body JSON 치수(height·waistToFloor·inseam·upperLeg·knee·ankle·head)로 붙인다.
// 방법: 부위마다 거리 함수(SDF)를 만들고 부드러운 합(smin)으로 이어 한 번에 면을 뜬다 → 이음새가 없다.
// three에 기대지 않는 순수 JS(Node에서 일치 검사: test/avatar-check.mjs). 좌표(mm): x 오른쪽, y 위(목옆점 = 0), z 앞.
import { makeSection, armSpec, armSpecAt, armFrame, landmarks, SHOULDER, roundCone, thighSpec, thighDist, shinDist, handDist, handBlend } from '../engine/body/build.mjs'

const TAU = Math.PI * 2
const lerp = (a, b, t) => a + (b - a) * t
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
const sstep = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }
// 부드러운 합·교(2차). 두 값이 같을 때 최대 k/4만큼 부푼다 → 충돌면과 겹치는 구간에서는 k를 0으로 줄인다.
const smin = (a, b, k) => { if (k < 0.01) return a < b ? a : b; const h = Math.max(k - Math.abs(a - b), 0) / k; return (a < b ? a : b) - h * h * k * 0.25 }
const smax = (a, b, k) => -smin(-a, -b, k)
const ell = (px, py, pz, rx, ry, rz) => {
  const k0 = Math.hypot(px / rx, py / ry, pz / rz), k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz))
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz)
}
/** 조형 값(미감 조정용). 길이는 키 1880 기준 mm, 다른 키는 비례. */
export const AVATAR = {
  cell: 6,            // 면을 뜨는 격자(mm)
  blendArm: SHOULDER.blendArm, // 몸통–팔: 충돌면(collide.mjs)과 같은 부드러운 합 반경 → 두 면이 일치
  blendNeck: 18, blendHand: 18, blendLeg: 14, blendHead: 40,
  headHeight: 0.116,  // 머리 길이 / 키
  footLength: 0.148,
}

/** 몸 → 거리 함수와 기준 치수 */
export function avatarField(body, { armDeg = null } = {}) {
  const m = body.measurements, L = landmarks(body), sec = makeSection(body)
  const H = m.height ?? 1750, c = H / 1880
  const floorY = L.waistY - (m.waistToFloor ?? H * 0.61), topY = floorY + H
  const inseam = m.inseam ?? H * 0.47
  const crotchY = clamp(floorY + inseam, L.seatY - 80, L.seatY - 20)

  // ---- 몸통: collide.mjs와 같은 식(1mm 표 + 앞뒤 깊이 ±30mm 섞기) ----
  // 충돌면 골반을 샅(build.mjs landmarks.crotchY, Body JSON inseam) 바로 위까지 그대로 따르고, 그 아래에서 둥글게 끊는다(그 밑은 다리).
  // 둥글게 끊는 몫(약 27mm)만큼 위에서 시작해야 보이는 샅(몸통 아래 끝)이 inseam 높이에 온다
  const yKeep = (L.crotchY ?? L.seatY - 115) + 27, yCut = yKeep - 24, yTop = L.top, yLow = yCut - 30, STEP = 1, BLEND = 30
  const N = Math.ceil((yTop - yLow) / STEP) + 2
  const A = new Float64Array(N), BF = new Float64Array(N), BB = new Float64Array(N), ZC = new Float64Array(N), NC = new Float64Array(N), NW = new Float64Array(N) // NC·NW: 경정맥 패임(build.mjs frontDepth). ZC: 단면 중심 앞 이동(목 앞기울기, build.mjs makeSection)
  function torso(x, y, z) {
    let fy = (yTop - y) / STEP
    if (fy < 0) fy = 0; else if (fy > N - 1.001) fy = N - 1.001
    const i = fy | 0, t = fy - i
    const a = A[i] + (A[i + 1] - A[i]) * t
    const zc = ZC[i] + (ZC[i + 1] - ZC[i]) * t, dzc = (ZC[i + 1] - ZC[i]) / -STEP // 목 앞기울기: z를 단면 중심 기준으로
    z -= zc
    const tz = clamp((z + BLEND) / (2 * BLEND), 0, 1), sm = tz * tz * (3 - 2 * tz), dsm = (tz > 0 && tz < 1 ? 6 * tz * (1 - tz) : 0) / (2 * BLEND)
    const nC = NC[i] + (NC[i + 1] - NC[i]) * t, nW = NW[i], ex = nC > 0 ? Math.exp(-(x * x) / (nW * nW)) : 0, cv = nC * ex
    const bf = BF[i] + (BF[i + 1] - BF[i]) * t - cv, bb = BB[i] + (BB[i + 1] - BB[i]) * t
    const dbfx = cv ? (2 * x * cv) / (nW * nW) : 0, dcy = ((NC[i + 1] - NC[i]) / -STEP) * ex // 패임: ∂bf/∂x, ∂(패임)/∂y
    const b = bb + (bf - bb) * sm
    const da = (A[i + 1] - A[i]) / -STEP
    const db = ((BB[i + 1] - BB[i]) + ((BF[i + 1] - BF[i]) - (BB[i + 1] - BB[i])) * sm) / -STEP - dcy * sm
    const dbz = (bf - bb) * dsm
    const f = (x * x) / (a * a) + (z * z) / (b * b) - 1
    const gx = (2 * x) / (a * a) - (2 * z * z * dbfx * sm) / (b * b * b), gz = (2 * z) / (b * b) - (2 * z * z * dbz) / (b * b * b)
    const gy = -2 * ((x * x * da) / (a * a * a) + (z * z * db) / (b * b * b)) - gz * dzc
    const gl = Math.hypot(gx, gy, gz), mn = a < b ? a : b
    if (gl < 1e-6) return -mn
    const d = f / gl
    return d < -mn ? -mn : d
  }

  // ---- 팔(오른쪽만, 왼쪽은 x 대칭): collide.mjs와 같은 식. 손목 뒤는 손 안으로 숨는 가는 심 ----
  // armDeg(M 팔 내리기, 12/5): 팔 각도(°). 없으면 35°(ARM_ANGLE) 그대로. 충돌면 collide.mjs setArmAngle과 같은 armSpecAt(어깨끝 호 중심 강체 회전)
  const spec0 = armSpec(body), spec = armDeg == null ? spec0 : armSpecAt(spec0, (armDeg * Math.PI) / 180), fr = armFrame(spec, 1)
  // 손목 = 팔 축 spec.wristS(어깨 끝 SP에서 shoulderToWrist, 12/1 body-fix ②). 손은 build.mjs handSpec·handDist(충돌면과 공용, ③)
  // 팔 끝은 충돌면과 같은 프로파일(spec.radius, 손목 + 18mm에서 닫힘) — 예전 '손 안 가는 심'(손목 + 46mm)은 손이 충돌면에도 생겨 뺐다(손 구간 두 면 일치)
  const sw = spec.wristS, s0 = -48, sE = spec.length, HS = spec.hand
  const R = (s) => spec.radius(s)
  const [Ox, Oy, Oz] = fr.O, [Dx, Dy] = fr.D, [Ux, Uy] = fr.U
  const cf = Math.cos(0.2), sf = Math.sin(0.2)                    // 손가락이 손바닥 쪽으로 살짝 굽음
  const thA = [26 * c, -6 * c, 34 * c], thB = [88 * c, -17 * c, 58 * c]

  // ---- 머리: 두개 + 턱 두 타원체를 크게 섞은 달걀형 ----
  const hh = H * AVATAR.headHeight, hr = (m.head ?? H * 0.305) / TAU
  const hbx = hr * 0.9, hbz = hr * 1.05, hz = 14 * c
  const crY = topY - 0.43 * hh, jawY = topY - 0.655 * hh, capY = jawY

  // ---- 다리 · 발 ----
  // 허벅지는 build.mjs thighSpec(충돌면과 공용)
  // 다리(허벅지·정강이)는 build.mjs thighSpec(충돌면과 공용). 발은 아바타만
  const TH = thighSpec(body), { rK, knee, rA, ank } = TH
  for (let i = 0; i < N; i++) { const s = sec(Math.max(yTop - i * STEP, yKeep)); A[i] = s.a; BF[i] = s.bf; BB[i] = s.bb; ZC[i] = s.zc || 0; NC[i] = s.nC || 0; NW[i] = s.nW || 1 }
  const footL = H * AVATAR.footLength, toe = 0.12                 // 발끝이 바깥으로 약 7°
  const ct = Math.cos(toe), st = Math.sin(toe)
  const heel = [ank[0] - st * footL * 0.1, floorY + 30 * c, ank[2] - footL * 0.1], heelR = 31 * c
  const ball = [ank[0] + st * footL * 0.42, floorY + 22 * c, ank[2] + ct * footL * 0.42]
  const fore = [ank[0] + st * footL * 0.5, floorY + 15 * c, ank[2] + ct * footL * 0.5], foreR = [43 * c, 20 * c, footL * 0.31]

  const sole = [heel[0], floorY + 22 * c, heel[2]]
  const info = { floorY, topY, crotchY, seatY: L.seatY, height: H, sw, armFrame: fr, armAlpha: spec.alpha, armPivot: spec0.pivot, armSpec0: spec0, armRadius: (s) => spec.radius(s),
    // 충돌면과 그대로 같아야 하는 구간(옷이 닿는 곳): 몸통 seatY−86 ≤ y ≤ 20, 팔 s ≤ 손목 − 25
    match: { yMin: yKeep + 2, yMax: 20, sMax: sw - 25 },
    bounds: null }

  function field(x, y, z) {
    const ax = x < 0 ? -x : x
    // 몸통: 샅 높이에서 둥글게 끊고(아래는 다리), 목 기둥은 머리 안에서 끊는다
    let d
    if (y > yCut - 30) { d = smax(torso(ax, y, z), yCut - y, 24); if (y > capY && y - capY > d) d = y - capY } else d = yCut - y
    // 팔
    const qx = ax - Ox, qy = y - Oy, qz = z - Oz
    const s = qx * Dx + qy * Dy, u = qx * Ux + qy * Uy
    const r = Math.hypot(u, qz)
    let da
    if (s < s0 || s > sE) { const sc = s < s0 ? s0 : sE; da = Math.hypot(r, s - sc) } else {
      const dR = (R(Math.min(s + 1, sE)) - R(Math.max(s - 1, s0))) / 2
      da = (r - R(s)) / Math.sqrt(1 + dR * dR)
    }
    d = smin(d, da, AVATAR.blendArm)
    // 손: 손바닥이 몸을 보고(−u) 엄지가 앞(+z)
    if (s > sw - 30 && da < 160) {
      const t = s - sw
      d = smin(d, handDist(HS, t, u, qz), handBlend(t))
    }
    // 머리
    if (y > 0) {
      const hd = smin(ell(ax, y - crY, z - hz, hbx, 0.43 * hh, hbz), ell(ax, y - jawY, z - hz - hbz * 0.3, hbx * 0.8, 0.345 * hh, hbz * 0.7), AVATAR.blendHead * c)
      d = smin(d, hd, AVATAR.blendNeck * sstep((y - 20) / 30))
    }
    // 다리 · 발
    if (y < L.seatY + 80) {
      let lg = 1e9
      if (y > knee[1] - rK - 60) {
        lg = thighDist(TH, ax, y, z)
      }
      if (y < knee[1] + rK + 60) {
        let sh = shinDist(TH, ax, y, z)
        if (y < floorY + 170 * c) {
          let ft = smin(roundCone(ax, y, z, ank, heel, rA * 0.92, heelR), roundCone(ax, y, z, ank, ball, rA * 0.9, 21 * c), 20 * c)
          const fx = ax - fore[0], fz = z - fore[2]
          ft = smin(ft, roundCone(ax, y, z, sole, fore, 24 * c, 17 * c), 14 * c)
          ft = smin(ft, ell(fx * ct - fz * st, y - fore[1], fx * st + fz * ct, foreR[0], foreR[1], foreR[2]), 22 * c)
          sh = smin(sh, ft, 16 * c)
        }
        lg = smin(lg, sh, 24)
      }
      d = smin(d, lg, AVATAR.blendLeg * sstep((yKeep - y) / 36))
      if (y < floorY + 40) d = smax(d, floorY - y, 5)            // 발바닥은 바닥에 평평하게
    }
    return d
  }
  const tipX = Ox + Dx * (sw + 200 * c) + 40, zBack = -Math.max(...BB) - 30
  info.foot = { x: (heel[0] + fore[0]) / 2, z: (heel[2] - heelR + fore[2] + foreR[2]) / 2, len: footL, scale: c }
  info.bounds = { min: [-tipX, floorY - 12, Math.min(zBack, heel[2] - heelR - 20)], max: [tipX, topY + 14, Math.max(fore[2] + foreR[2] + 24, Math.max(...BF) + 30, hz + hbz + 24)] }
  return { field, info }
}

/** 거리 함수 → 삼각형 메쉬(surface nets + 면 위로 투영). x 대칭이라 반만 재고 거울로 채운다. */
function polygonize(field, bounds, h) {
  const LIP = 1.6
  const cx = Math.ceil(bounds.max[0] / h) + 1, nx = 2 * cx + 1
  const y0 = bounds.min[1], z0 = bounds.min[2]
  const ny = Math.ceil((bounds.max[1] - y0) / h) + 2, nz = Math.ceil((bounds.max[2] - z0) / h) + 2
  const val = new Float32Array(nx * ny * nz), sxy = nx * ny
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
    const row = k * sxy + j * nx, y = y0 + j * h, z = z0 + k * h
    for (let i = 0; i <= cx; i++) {
      const d = field(i * h, y, z)
      val[row + cx + i] = d; val[row + cx - i] = d
      let skip = Math.floor((Math.abs(d) / LIP - 1.8 * h) / h)
      if (skip > 0) { const far = d > 0 ? 1e4 : -1e4; for (; skip > 0 && i < cx; skip--) { i++; val[row + cx + i] = far; val[row + cx - i] = far } }
    }
  }
  // 칸마다 꼭짓점 하나: 부호가 바뀌는 모서리 교점들의 평균
  const cnx = nx - 1, cny = ny - 1, cnz = nz - 1
  const vid = new Int32Array(cnx * cny * cnz).fill(-1)
  const P = []
  const CO = [0, 1, nx, nx + 1, sxy, sxy + 1, sxy + nx, sxy + nx + 1]
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]]
  const cv = new Float64Array(8)
  for (let k = 0; k < cnz; k++) for (let j = 0; j < cny; j++) for (let i = 0; i < cnx; i++) {
    const b = k * sxy + j * nx + i
    let neg = 0
    for (let q = 0; q < 8; q++) { cv[q] = val[b + CO[q]]; if (cv[q] < 0) neg++ }
    if (neg === 0 || neg === 8) continue
    let sx = 0, sy = 0, sz = 0, n = 0
    for (const [p, q] of EDGES) {
      const a = cv[p], c2 = cv[q]
      if ((a < 0) === (c2 < 0)) continue
      const t = a / (a - c2)
      sx += (p & 1) + ((q & 1) - (p & 1)) * t; sy += ((p >> 1) & 1) + (((q >> 1) & 1) - ((p >> 1) & 1)) * t; sz += ((p >> 2) & 1) + (((q >> 2) & 1) - ((p >> 2) & 1)) * t; n++
    }
    vid[k * cnx * cny + j * cnx + i] = P.length / 3
    P.push((i - cx + sx / n) * h, y0 + (j + sy / n) * h, z0 + (k + sz / n) * h)
  }
  // 부호가 바뀌는 격자 변마다 사각형 하나
  const I = []
  const cell = (i, j, k) => vid[k * cnx * cny + j * cnx + i]
  const quad = (a, b, c2, d, flip) => {
    if (a < 0 || b < 0 || c2 < 0 || d < 0) return
    if (flip) { const t = b; b = d; d = t }
    const dist = (p, q) => Math.hypot(P[p * 3] - P[q * 3], P[p * 3 + 1] - P[q * 3 + 1], P[p * 3 + 2] - P[q * 3 + 2])
    if (dist(a, c2) <= dist(b, d)) I.push(a, b, c2, a, c2, d); else I.push(a, b, d, b, c2, d)
  }
  for (let k = 1; k < cnz; k++) for (let j = 1; j < cny; j++) for (let i = 1; i < cnx; i++) {
    const b = k * sxy + j * nx + i, v0 = val[b] < 0
    if (v0 !== (val[b + 1] < 0)) quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), !v0)
    if (v0 !== (val[b + nx] < 0)) quad(cell(i - 1, j, k - 1), cell(i - 1, j, k), cell(i, j, k), cell(i, j, k - 1), !v0)
    if (v0 !== (val[b + sxy] < 0)) quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), !v0)
  }
  // 꼭짓점을 실제 면 위로(뉴턴 2회) + 법선은 거리 함수의 기울기 → 음영이 이음새 없이 이어진다
  const nV = P.length / 3, positions = new Float32Array(P), normals = new Float32Array(nV * 3), e = 0.6, en = 2
  for (let v = 0; v < nV; v++) {
    let x = positions[v * 3], y = positions[v * 3 + 1], z = positions[v * 3 + 2]
    for (let it = 0; it < 2; it++) {
      const d = field(x, y, z)
      const gx = (field(x + e, y, z) - d) / e, gy = (field(x, y + e, z) - d) / e, gz = (field(x, y, z + e) - d) / e
      const g2 = gx * gx + gy * gy + gz * gz
      if (g2 < 1e-6) break
      const gm = Math.sqrt(g2), st = clamp(d / gm, -h, h) / gm // 한 번에 격자 한 칸 넘게 움직이지 않는다
      x -= st * gx; y -= st * gy; z -= st * gz
    }
    positions[v * 3] = x; positions[v * 3 + 1] = y; positions[v * 3 + 2] = z
    const gx = field(x + en, y, z) - field(x - en, y, z), gy = field(x, y + en, z) - field(x, y - en, z), gz = field(x, y, z + en) - field(x, y, z - en)
    const gl = Math.hypot(gx, gy, gz) || 1
    normals[v * 3] = gx / gl; normals[v * 3 + 1] = gy / gl; normals[v * 3 + 2] = gz / gl
  }
  return { positions, normals, indices: new Uint32Array(I) }
}

const cache = new Map()
/** D1: 그 각도 정확 메쉬가 이미 만들어졌는가(만들지 않고 묻기만) */
export const buildAvatarReady = (body, armDeg, cell = AVATAR.cell) => cache.has(JSON.stringify(body.measurements) + JSON.stringify(body.shape || {}) + cell + (armDeg == null ? '' : '|arm' + armDeg))
/** 몸 하나의 전신 메쉬(몸 치수가 같으면 다시 만들지 않는다) */
export function buildAvatar(body, cell = AVATAR.cell, { armDeg = null } = {}) {
  const key = JSON.stringify(body.measurements) + JSON.stringify(body.shape || {}) + cell + (armDeg == null ? '' : '|arm' + armDeg)
  if (cache.has(key)) return cache.get(key)
  const { field, info } = avatarField(body, { armDeg })
  const t0 = Date.now()
  const R = realAvatarFor(body)   // E3: 사실적 아바타가 있으면 보이는 면만 그것(field · info는 엔진 몸 그대로)
  if (R) { const m = realPose(R, body, armDeg ?? 35); const out = { positions: m.positions, normals: m.normals, indices: R.indices, info, field, ms: Date.now() - t0, real: R, body }; cache.set(key, out); return out }
  const mesh = polygonize(field, info.bounds, cell)
  const out = { ...mesh, info, field, ms: Date.now() - t0 }
  cache.set(key, out)
  return out
}

/** M 팔 내리기 재생(12/5): 35° 전신 메쉬(av)의 팔 쪽 점을 팔 각도 deg(°)로 옮긴 위치·법선을 out에 쓴다(충돌면 armSpecAt과 같은 강체 변환: 호 중심 회전 + 팔 축 slide).
 *  매 프레임 다시 면을 뜨지 않고(0.4초) 옮기기만 한다(약 3ms). 무게 w: 팔 축 s가 −30 → +30mm에서 0 → 1, 팔 축에서 반지름 + 25~40mm 밖(몸통 옆면)은 0.
 *  어깨·겨드랑이 이음(−30 < s < 30)은 근사라 충돌면과 수십 mm까지 다르다 → 재생이 끝나면 buildAvatar(body, cell, { armDeg })의 정확한 메쉬로 바꾼다 */
export function poseArms(av, deg, out = { positions: new Float32Array(av.positions.length), normals: new Float32Array(av.normals.length) }, { fit = null } = {}) {
  if (av.real) return realPose(av.real, av.body, deg, out)   // E3: 사실적 아바타는 뼈(엔진 팔 강체) + 각도 보정 morph로 바로 그 각도 면
  const { positions: P, normals: N, info } = av, f0 = info.armFrame, f1 = armFrame(armSpecAt(info.armSpec0, (deg * Math.PI) / 180), 1), moved = []
  const da = (deg * Math.PI) / 180 - info.armAlpha, cr = Math.cos(da), sr = Math.sin(da)
  for (let v = 0; v < P.length; v += 3) {
    const x = P[v], y = P[v + 1], z = P[v + 2], sg = x < 0 ? -1 : 1, ax = sg * x
    const qx = ax - f0.O[0], qy = y - f0.O[1], s = qx * f0.D[0] + qy * f0.D[1], u = qx * f0.U[0] + qy * f0.U[1], r = Math.hypot(u, z - f0.O[2])
    // 팔에 붙은 점만: 팔 축에서 반지름 + 25mm 안(35°에서 s ≥ 120의 팔↔몸통 틈은 남 47·여 46mm라 몸통 옆면은 안 걸린다), 손목 너머는 손 반경 120mm 안
    const rLim = s > info.sw - 20 ? 120 : info.armRadius(Math.max(s, 0)) + 25
    const qr = clamp((rLim + 15 - r) / 15, 0, 1), q = clamp((s + 30) / 60, 0, 1), w = da === 0 ? 0 : q * q * (3 - 2 * q) * qr * qr * (3 - 2 * qr)
    if (w <= 0) { out.positions[v] = x; out.positions[v + 1] = y; out.positions[v + 2] = z; out.normals[v] = N[v]; out.normals[v + 1] = N[v + 1]; out.normals[v + 2] = N[v + 2]; continue }
    const nx1 = f1.O[0] + f1.D[0] * s + f1.U[0] * u, ny1 = f1.O[1] + f1.D[1] * s + f1.U[1] * u // 같은 팔 좌표(s, u, z)를 새 팔 틀에
    out.positions[v] = sg * (ax + (nx1 - ax) * w); out.positions[v + 1] = y + (ny1 - y) * w; out.positions[v + 2] = z
    const t = da * w, c = Math.cos(t), sn = Math.sin(t), nx = sg * N[v], ny = N[v + 1]
    out.normals[v] = sg * (nx * c - ny * sn); out.normals[v + 1] = nx * sn + ny * c; out.normals[v + 2] = N[v + 2]
    if (fit) moved.push(v)
  }
  if (fit && moved.length) fitToField(out, moved, fieldAt(fit, deg))
  return out
}
// D1(12/11) 포즈 전환 중 아바타: 위 강체 옮기기는 어깨 · 겨드랑이 이음에서 충돌면보다 최대 44mm(90°) 밖으로 나와 천을 뚫고 검게 보였다(test/out/d1-1211/probe-avatar-shirt-m.json).
//   fit = body를 주면 옮긴 점만 그 각도의 실제 몸 거리 함수(avatarField armDeg = 충돌면과 같은 식) 면 위로 뉴턴 투영 → 정확한 메쉬(buildAvatar armDeg)와 같은 면. 점 · 삼각형 수는 35° 메쉬 그대로
const fieldCache = new Map()
function fieldAt(body, deg) {
  const k = JSON.stringify(body.measurements) + JSON.stringify(body.shape || {}) + '|' + deg.toFixed(2)
  let f = fieldCache.get(k)
  if (!f) { if (fieldCache.size > 64) fieldCache.clear(); f = avatarField(body, { armDeg: deg }).field; fieldCache.set(k, f) }
  return f
}
function fitToField(out, idx, field, it = 5, maxStep = 25) {
  const P = out.positions, N = out.normals, e = 0.6, en = 2
  for (const v of idx) {
    let x = P[v], y = P[v + 1], z = P[v + 2]
    for (let k = 0; k < it; k++) {
      const d = field(x, y, z)
      if (Math.abs(d) < 0.05) break
      const gx = (field(x + e, y, z) - d) / e, gy = (field(x, y + e, z) - d) / e, gz = (field(x, y, z + e) - d) / e, g2 = gx * gx + gy * gy + gz * gz
      if (g2 < 1e-6) break
      const gm = Math.sqrt(g2), st = clamp(d / gm, -maxStep, maxStep) / gm
      x -= st * gx; y -= st * gy; z -= st * gz
    }
    P[v] = x; P[v + 1] = y; P[v + 2] = z
    const gx = field(x + en, y, z) - field(x - en, y, z), gy = field(x, y + en, z) - field(x, y - en, z), gz = field(x, y, z + en) - field(x, y, z - en), gl = Math.hypot(gx, gy, gz) || 1
    N[v] = gx / gl; N[v + 1] = gy / gl; N[v + 2] = gz / gl
  }
}

// ---- E3(12/12) 사실적 아바타: 보이는 몸만 MakeHuman(MPFB2, CC0 출력) 메쉬로 바꾼다. field · info(충돌 · 판정 · 카메라 · 바닥)는 위 엔진 몸 그대로 ----
// GLB(app/media/avatar/<id>.glb, 만드는 법 test/out/e3-1212/work): 35° bind 메쉬 + 뼈(root · arm_R(+x) · arm_L(−x), skin) + 격자 각도별 보정 morph(bind 공간).
// 팔 각도 α의 뼈 = 엔진 팔과 같은 강체(armSpecAt: 어깨끝 호 중심 회전 + 축 slide) → 팔꿈치 · 손목은 엔진 팔 축에 그대로. 어깨 · 겨드랑이 이음은 격자 각도마다
// 그 각도 엔진 면에 맞춘 메쉬(morph)를 직선 보간한다. 격자 각도에서는 맞춤 메쉬와 같고, 사이 각도 맞춤은 test/avatar-1212.mjs가 잰다.
// three에 기대지 않는다: 읽기(GLTFLoader)는 loadRealAvatars(브라우저)만, 자세 계산은 순수 JS(Node 시험과 같은 코드)
const REAL = new Map()
const measKey = (body) => JSON.stringify(body.measurements) + JSON.stringify(body.shape || {})
/** 팔 각도 deg의 뼈 변환(오른쪽 +x): p' = O1 + R(δ)(p − O0), R = z축 회전. 왼쪽은 x 거울(회전 −δ) */
export function realArmXform(body, deg) {
  const spec0 = armSpec(body), f0 = armFrame(spec0, 1), f1 = armFrame(armSpecAt(spec0, (deg * Math.PI) / 180), 1), da = (deg * Math.PI) / 180 - spec0.alpha
  return { O0: f0.O, O1: f1.O, c: Math.cos(da), s: Math.sin(da) }
}
/** GLB에서 읽은 배열 → 자세 계산용(엔진 mm). geo: position(m, glTF: 바닥 0 · Y 위 · 앞 +Z) · skinIndex · skinWeight · morph(각도마다 Float32Array, m) · index, extras: { floorY, grid, key } */
export function realAvatarFrom({ position, skinIndex, skinWeight, morph, index, extras }) {
  const n = position.length / 3, fy = extras.floorY, B = new Float32Array(n * 3), W = new Float32Array(n), S = new Int8Array(n)
  for (let v = 0; v < n; v++) {
    B[v * 3] = position[v * 3] * 1000; B[v * 3 + 1] = position[v * 3 + 1] * 1000 + fy; B[v * 3 + 2] = position[v * 3 + 2] * 1000
    let w = 0, j = 0
    for (let k = 0; k < 4; k++) { const jk = skinIndex[v * 4 + k], wk = skinWeight[v * 4 + k]; if (jk > 0 && wk > w) { w = wk; j = jk } }
    W[v] = w; S[v] = j === 1 ? 1 : j === 2 ? -1 : 0
  }
  const T = morph.map((m) => { const id = []; for (let v = 0; v < n; v++) if (m[v * 3] || m[v * 3 + 1] || m[v * 3 + 2]) id.push(v); const I = Uint32Array.from(id), D = new Float32Array(I.length * 3); I.forEach((v, k) => { D[k * 3] = m[v * 3] * 1000; D[k * 3 + 1] = m[v * 3 + 1] * 1000; D[k * 3 + 2] = m[v * 3 + 2] * 1000 }); return { I, D } })
  return { key: extras.key, id: extras.id, grid: extras.grid, B, W, S, T, indices: index instanceof Uint32Array ? index : Uint32Array.from(index), n }
}
export function registerRealAvatar(R) { REAL.set(R.key, R); cache.clear() }
export const realAvatarFor = (body) => (body ? REAL.get(measKey(body)) ?? null : null)
/** 팔 각도 deg(°)의 보이는 몸 위치 · 법선(엔진 mm). out을 주면 거기에 쓴다 */
export function realPose(R, body, deg, out = { positions: new Float32Array(R.n * 3), normals: new Float32Array(R.n * 3) }) {
  const { B, W, S, T, grid, n } = R, P = out.positions
  P.set(B)
  // 격자 morph 보간(bind 공간)
  const g = clamp(deg, grid[0], grid[grid.length - 1])
  let k = 0
  while (k < grid.length - 2 && g > grid[k + 1]) k++
  const t = grid[k + 1] === grid[k] ? 0 : (g - grid[k]) / (grid[k + 1] - grid[k])
  for (const [j, a] of [[k, 1 - t], [k + 1, t]]) {
    if (a < 1e-9) continue
    const { I, D } = T[j]
    for (let q = 0; q < I.length; q++) { const v = I[q] * 3; P[v] += a * D[q * 3]; P[v + 1] += a * D[q * 3 + 1]; P[v + 2] += a * D[q * 3 + 2] }
  }
  // 뼈(선형 혼합 스키닝: root는 그대로, 팔 뼈 = 엔진 팔 강체)
  const { O0, O1, c, s } = realArmXform(body, deg)
  for (let v = 0; v < n; v++) {
    const w = W[v]; if (!(w > 0)) continue
    const sg = S[v], i = v * 3, x = sg * P[i] - O0[0], y = P[i + 1] - O0[1]
    const nx = O1[0] + c * x - s * y, ny = O1[1] + s * x + c * y
    P[i] = sg * (sg * P[i] + (nx - sg * P[i]) * w); P[i + 1] += (ny - P[i + 1]) * w
  }
  vertexNormals(P, R.indices, out.normals)
  return out
}
function vertexNormals(P, I, N) {
  N.fill(0)
  for (let f = 0; f < I.length; f += 3) {
    const a = I[f] * 3, b = I[f + 1] * 3, c = I[f + 2] * 3
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2]
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    N[a] += nx; N[a + 1] += ny; N[a + 2] += nz; N[b] += nx; N[b + 1] += ny; N[b + 2] += nz; N[c] += nx; N[c + 1] += ny; N[c + 2] += nz
  }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l }
}

// ---- 브라우저에서 GLB 읽기(실패하면 엔진 마네킹 그대로 = 대체). 주소 ?avatar=engine 이면 읽지 않음, ?avatar=missing 은 없는 경로(대체 시험) ----
export const REAL_STATE = { status: 'off', ids: [], ms: 0, error: null }
const AVATAR_WAIT = 1500   // S(12/15) ms: 3D 칸을 만들기 전 사실적 아바타를 기다리는 최대 시간(예전 5000)
export async function loadRealAvatars(ids = ['designer-m', 'designer-f'], base = '/app/media/avatar/') {
  const t0 = performance.now()
  REAL_STATE.status = 'loading'
  try {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
    const loader = new GLTFLoader()
    const got = await Promise.all(ids.map(async (id) => {
      const r = await fetch(base + id + '.glb'); if (!r.ok) throw new Error(id + '.glb ' + r.status)
      const gltf = await loader.parseAsync(await r.arrayBuffer(), base)
      let sm = null; gltf.scene.traverse((o) => { if (o.isSkinnedMesh && !sm) sm = o })
      if (!sm) throw new Error(id + ': SkinnedMesh 없음')
      const g = sm.geometry, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, n = g.attributes.position.count
      const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4)
      for (let v = 0; v < n; v++) { skinIndex.set([si.getX(v), si.getY(v), si.getZ(v), si.getW(v)], v * 4); skinWeight.set([sw.getX(v), sw.getY(v), sw.getZ(v), sw.getW(v)], v * 4) }
      return realAvatarFrom({ position: g.attributes.position.array, skinIndex, skinWeight, morph: (g.morphAttributes.position || []).map((m) => m.array), index: g.index.array, extras: gltf.asset.extras })
    }))
    for (const R of got) registerRealAvatar(R)
    Object.assign(REAL_STATE, { status: 'ready', ids: got.map((R) => R.id), ms: Math.round(performance.now() - t0) })
  } catch (e) {
    Object.assign(REAL_STATE, { status: 'fallback', error: String(e?.message || e), ms: Math.round(performance.now() - t0) })
    console.warn('[avatar] 사실적 아바타를 읽지 못해 엔진 마네킹으로 보입니다:', REAL_STATE.error)
  }
  return REAL_STATE
}
/** S(12/15): 사실적 아바타 읽기가 끝나면(성공 · 실패) 풀린다. 브라우저 밖 · ?avatar=engine이면 바로 */
export let REAL_READY = Promise.resolve(REAL_STATE)
if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  const q = new URLSearchParams(location.search).get('avatar')
  // S(12/15): 예전에는 GLB 두 개(6.4MB)를 최대 5초 기다린 뒤에야 3D 칸이 생겼다(웹 첫 방문 = 빈 검은 칸 약 6초). 이제 짧게만(AVATAR_WAIT) 기다리고,
  //   늦으면 엔진 마네킹으로 먼저 그린 뒤 다 받으면 app/silhouette.js가 몸만 사실적 아바타로 바꾼다(REAL_READY). 미리 받기(app.js 3D 미리 준비)로 보통은 이미 받아 둔 상태
  if (q !== 'engine') { REAL_READY = loadRealAvatars(undefined, q === 'missing' ? '/app/media/avatar-missing/' : undefined); await Promise.race([REAL_READY, new Promise((ok) => setTimeout(ok, AVATAR_WAIT))]) }
}
