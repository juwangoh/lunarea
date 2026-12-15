// Body JSON → 몸 단면(로프트) + 메쉬. 순수 JS라 Node와 브라우저에서 같이 쓴다.
// 좌표(mm): x 오른쪽(+), y 위(+) — 목옆점(HPS) = 0, z 앞(+). 옷 패턴 y(아래 +)는 부호만 뒤집으면 된다.
const TAU = Math.PI * 2
const lerp = (a, b, t) => a + (b - a) * t
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
// 반타원 둘레(라마누잔)와 타원 둘레
const ellP = (a, b) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)))
const halfP = (a, b) => ellP(a, b) / 2
const cr = (p0, p1, p2, p3, t) => 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t)

/** 몸 랜드마크 높이(y, 위가 +) */
export function landmarks(body) {
  const m = body.measurements
  const waistY = -m.hpsToWaistBack, seatY = waistY - m.waistToSeat
  // 샅(crotch): 바닥(waistToFloor) + inseam. 치수가 없거나 어긋나면 엉덩이선 아래 10~80mm 안으로
  const crotchY = m.waistToFloor && m.inseam ? clamp(waistY - m.waistToFloor + m.inseam, seatY - 80, seatY - 10) : seatY - 40
  return {
    top: 95, hps: 0, armpitY: waistY + m.waistToArmpit, waistY, hipsY: waistY - 120, seatY, crotchY,
    bottom: crotchY - 110,
  }
}

/** 어깨 조형 값. 몸 표면의 목옆점→견봉 경사(정면 윤곽의 현)와 승모근 목 쪽 오목 곡선.
 *  근거: 목-견봉 선과 양 견봉선 사이 각 평균 24.2°(오른쪽)·25.1°(왼쪽), 체형별 각진 어깨(いかり肩) 20.9° · 보통 25.0° · 처진 어깨 28.2°
 *  (肩関節 22(2):359, 1998, J-STAGE). 디자이너 샘플(모델 체형)은 각진 쪽 → 남 20°·여 22°. Body JSON shoulderSlope(FreeSewing 정의, 12·13°)는 패턴 쪽 값이라 쓰지 않는다. */
export const SHOULDER = {
  slope: { m: 20, f: 22 },   // 목옆점(y=0) → 견봉(x = shoulderToShoulder/2) 현의 경사(°)
  fillet: 8, filletLen: 12,   // 목 → 승모근 오목 곡선: 목옆점 근처에서 fillet mm를 더 내려간다(길이 척도 filletLen mm)
  armCap: [[-42, 0.2], [-25, 0.5], [-10, 0.82]], // 팔 시작(어깨 관절 안쪽) 반지름 [s mm, × 위팔 반지름]: 몸통 안에 묻혀 어깨 선보다 blendArm 이상 아래 → 부드러운 합이 어깨끝을 부풀리지 않는다
  deltoid: [50, 1.0],         // 팔 반지름 프로파일에 넣는 삼각근 점 [s mm, × 위팔 반지름]
  acromionRound: { m: 50, f: 45 }, // 어깨끝 둥근 호 반지름(mm). 견봉 2mm 안쪽에서 승모근 선에 닿아 팔 윗선(아래 55°)까지 돈다.
                              // 근거: ANSUR II 삼각근 너비 − 견봉 너비 = 한쪽 47(남)·43mm(여) → 4분원 45~55mm (td-fix-01 8절)
  blendArm: 12,               // 몸통–팔 부드러운 합 반경(mm): 충돌면(collide.mjs)과 아바타(avatar.js)가 같이 쓴다
  armInset: 2,                // 팔 윗선을 어깨끝 호의 끝 접선보다 이만큼(mm) 안쪽에 둔다 → 부드러운 합이 호와 팔을 매끈하게 잇고 팔이 솟지 않는다
}
/** 어깨 기하: 목옆점 x(xN), 견봉(SH, yA), 정면 윤곽 y(x) */
export function shoulderGeom(body, nb = neckBaseOf(body)) {
  // 목옆점 x(xN) = 목밑 링을 measurements.neck에 맞춘 목 반폭(neckBaseOf). 예전: 목을 원통(neckR = neck/2π)으로 보고 neckR + 4
  const m = body.measurements, neckR = m.neck / TAU, SH = m.shoulderToShoulder / 2, xN = nb.xN, len = SH - xN
  const deg = body.shape?.shoulderSurfaceSlope ?? SHOULDER.slope[body.sex === 'f' ? 'f' : 'm']
  const drop = len * Math.tan((deg * Math.PI) / 180), F = SHOULDER.fillet, lam = SHOULDER.filletLen
  const k = (drop - F * (1 - Math.exp(-len / lam))) / len // 오목 곡선을 뺀 승모근 직선 기울기
  const yOf = (x) => { const d = Math.max(0, x - xN); return -(k * d + F * (1 - Math.exp(-d / lam))) }
  // 어깨끝 호: 견봉 2mm 안쪽(T)에서 승모근 선에 닿고, 접선이 팔 윗선 방향(수평 아래 90°−ARM_ANGLE)이 되는 점(E)까지
  const rho = SHOULDER.acromionRound[body.sex === 'f' ? 'f' : 'm']
  const xT = SH - 2, yT = yOf(xT), kT = -(yOf(xT + 0.5) - yOf(xT - 0.5)), p0 = Math.atan(kT), p1 = Math.PI / 2 - ARM_ANGLE
  const C = [xT - rho * Math.sin(p0), yT - rho * Math.cos(p0)] // 호 중심(바깥 법선 (sin p, cos p)의 반대쪽)
  const at = (p) => [C[0] + rho * Math.sin(p), C[1] + rho * Math.cos(p)]
  return { neckR, SH, xN, len, yA: -drop, deg, yOf, roll: { rho, xT, p0, p1, C, at, E: at(p1) } }
}

/** 단면 키링: [y, a(반폭), bf(앞 깊이), bb(뒤 깊이), key] — 둘레가 있는 링은 치수에서 정확히 계산 */
export function keyRings(body, nbOverride = neckBaseOf(body)) {
  const m = body.measurements, L = landmarks(body), sh = body.shape || {}
  const { neckR, SH, xN, len, yA, yOf } = shoulderGeom(body, nbOverride)
  const circ = (C, r, s) => {
    const rf = r * (1 + s), rb = r * (1 - s)
    const a = C / (halfP(1, rf) + halfP(1, rb))
    return [a, a * rf, a * rb]
  }
  const asym = { // 앞(+)/뒤(−) 비대칭: 가슴은 앞, 엉덩이는 뒤가 더 나온다
    chest: 0.04 + 0.2 * (sh.bustProminence ?? 0.3), waist: 0.02 + 0.06 * (sh.bellyProjection ?? 0), seat: -(0.06 + 0.12 * (sh.seatProjection ?? 0.4)),
  }
  const ch = circ(m.chest, 0.72, asym.chest), wa = circ(m.waist, 0.76, asym.waist), hi = circ(m.hips, 0.76, (asym.waist + asym.seat) / 2), se = circ(m.seat, 0.72, asym.seat)
  const sym = (b) => [b * 1.04, b * 0.96]
  // 견봉 아래: 어깨끝이 둥글게 돌아 팔(삼각근)로 넘어간다. 몸통은 견봉 폭을 넘지 않는다
  const yLow = Math.min(-115, yA - 55)
  // 앞뒤 깊이는 높이 y의 매끈한 함수: 목(neckR+6)에서 yLow(122)까지 목 쪽이 가파르고 아래로 갈수록 완만해진다(빗장뼈 아래 가슴 윗면).
  // 예전에는 어깨 링의 가로 비율(u)로 깊이를 올려 y≈견봉 높이에서 가슴 앞면이 갑자기 꺾였다(가로 능선) → 천 삼각형이 능선을 가로질러 몸이 점처럼 비쳤다.
  // nd: 목밑 깊이에서 시작(카라 B단계 ①: 목 단면을 목둘레에 맞춰 줄인 뒤, 예전 neckR + 6에서 시작하면 뒤목 밑이 10mm 턱이 져 넥밴드가 그 오목에서 떨었다)
  const nd = nbOverride.bb / 0.96, depthAt = (y) => { const t = clamp(y / yLow, 0, 1); return nd + (122 - nd) * (1 - (1 - t) * (1 - t)) }
  // 목 → 어깨(어깨 선): 정면 윤곽이 목옆점에서 견봉까지 꺾임 없이 내려가는 승모근 경사(shoulderGeom.yOf)
  // 어깨끝 둥근 호(shoulderGeom.roll): 승모근 선 → 반지름 ρ 호 → 팔 윗선. 호 끝(E) 아래는 팔 밑으로 들어가 겨드랑이 쪽 몸통으로 돌아온다
  const RL = shoulderGeom(body, nbOverride).roll
  const shoulder = [0.04, 0.1, 0.18, 0.28, 0.4, 0.52, 0.64, 0.76, 0.87, 0.95].map((u) => xN + u * len).filter((x) => x < RL.xT - 6).map((x) => {
    const y = yOf(x)
    return [y, x, ...sym(depthAt(y))]
  })
  const roll = [0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => {
    const [x, y] = RL.at(RL.p0 + (RL.p1 - RL.p0) * f)
    return f === 0.2 ? [y, x, ...sym(depthAt(y)), 'acromion'] : [y, x, ...sym(depthAt(y))]
  })
  const yE = RL.E[1], under = Math.min(yE - 25, (yE + yLow) / 2)
  // 목(카라 B단계 ①): 목밑 링 y=0(목옆점·경추점 높이)에서 반폭 = 목옆점 xN, 앞·뒤 깊이는 neckBase()가 목밑둘레 = measurements.neck이 되게 푼 값.
  // 목 꼭대기(L.top) 둘레 = 목밑둘레 / baseToNeck(ANSUR II). 앞기울기·경정맥 패임은 makeSection이 덧입힌다.
  const nb = nbOverride, kT = 1 / NECK.baseToNeck[body.sex === 'f' ? 'f' : 'm']
  return [
    [L.top, xN * kT, nb.bf * kT, nb.bb * kT, 'neckTop'],
    ...[0.5, 0.25, 0.1].map((u) => [L.top * u, xN * (1 + (kT - 1) * u), nb.bf * (1 + (kT - 1) * u), nb.bb * (1 + (kT - 1) * u)]), // 목 기둥 중간 링(직선 보간): 링 간격이 95mm·1mm로 고르지 않으면 Catmull-Rom이 목밑에서 꺾여 넥밴드가 떨었다
    [0, xN, nb.bf, nb.bb],
    ...shoulder,
    ...roll,
    [under, (RL.E[0] + SH - 8) / 2, ...sym(depthAt(under))],
    [Math.min(yLow, under - 20), SH - 8, ...sym(122)],
    [L.armpitY, ...ch, 'chest'],
    [L.waistY, ...wa, 'waist'],
    [L.hipsY, ...hi, 'hips'],
    [L.seatY, ...se, 'seat'],
    // 골반은 샅(inseam 높이)에서 끝난다. 그 아래는 다리 윗부분을 감싸는 짧은 껍질(옷 밑단이 걸치는 곳)만 두고 바로 닫는다
    [L.crotchY, se[0] * 0.97, se[1] * 0.96, se[2] * 0.95, 'crotch'],
    [L.crotchY - 60, se[0] * 0.97, se[1] * 0.87, se[2] * 0.77],
    [L.crotchY - 95, se[0] * 0.75, se[1] * 0.62, se[2] * 0.56],
    [L.bottom, 2, 2, 2],
  ]
}

/** 몸 목 형상 근거(카라 B단계 ①, research/phys-01.md 2절).
 *  frontDrop: 경추점(cervicale) − 흉골상절흔(suprasternale) 높이차. ANSUR II 공개 CSV 신장 구간 평균(남 1880±30 n=291: 81.2±11.9 · 여 1780±30 n=60: 69.2±13.4)
 *  baseToNeck: 목밑둘레/목둘레 비. ANSUR II(남 1.101 · 여 1.141, 같은 신장 구간)
 *  inclineDeg: 경추 기울기 CIA 80.2°(Le Huec 외 2022, Neurospine 19(4):883, 무증상 성인 468명) → 목 축 앞기울기 = 90 − 80.2 = 9.8° [정의 미확인: 수평 대비로 읽음]
 *  [근거 없음: 경추점 높이 = 목옆점 높이(y=0) — ANSUR II에 목옆점 높이 없음]
 *  [근거 없음: 목 단면 반폭:앞:뒤 비(기존 (r+4):(r+3):(r+2) 유지) · 패임 폭(= 목밑 반폭 xN, 가우스) · 패임 아래 가슴으로 돌아오는 길이(= frontDrop, smoothstep) · 목밑 링을 목옆점→흉골상절흔으로 잇는 높이 곡선(sin²)]
 *  notchDepth 40mm [근거 없음: 패임 깊이(흉골상절흔이 가슴 앞면보다 들어간 양) 공개값 없음, 12/1 새벽]: 목 앞선을 흉골상절흔 높이까지 그대로 이으면 그 높이 가슴 앞면보다 남 75·여 82mm 깊은 구덩이가 되어
 *    여 앞목이 화면에서 어두운 얼룩(sim-stains 826·915px)으로 잡혔다. 모양(높이 곡선·가우스 폭)은 두고 깊이만 이 값으로 줄인다. 20·30·40·55로 재어 55에서 얼룩이 다시 나와(471px) 얼룩 없는 가장 깊은 값 40을 쓴다. 높이(frontDrop)·둘레·기울기(ANSUR II·Le Huec)는 그대로 */
export const ZC_BLEND = 20 // mm [튜닝: 목 기울기 시작을 매끈하게 잇는 길이]
export const NECK = { frontDrop: { m: 81, f: 69 }, baseToNeck: { m: 1.10, f: 1.14 }, inclineDeg: 80.2, notchDepth: 40 }
const neckCache = new WeakMap()
/** 목밑 링: 뒤 반(경추점 쪽)은 y=0, 앞 반은 목옆점(y=0)에서 흉골상절흔(y=−frontDrop)까지 sin²로 내려간다. 둘레 = measurements.neck(±0.5mm)이 되도록 목 앞·뒤 깊이를 푼다 */
export function neckBaseOf(body) {
  if (neckCache.has(body)) return neckCache.get(body)
  // 목밑 둘레 실측 위치 = 목옆점 높이(y=0) 수평 둘레. 반폭은 목옆점 xN = r + 4(r = neck/2π, 어깨 조형과 같은 값 — 예전 그대로),
  // 앞·뒤 깊이(비 (r+3):(r+2) [근거 없음: 단면비 공개값 없음])를 배율로 풀어 둘레 = measurements.neck. 예전 단면(r+3, r+2)은 둘레 397mm(목 375 + 6%)였다
  const m = body.measurements, r = m.neck / TAU, xN = r + 4
  const girth = (k) => (ellP(xN, (r + 3) * k) + ellP(xN, (r + 2) * k)) / 2
  let lo = 0.3, hi = 1.5
  for (let it = 0; it < 50; it++) { const k = (lo + hi) / 2; if (girth(k) > m.neck) hi = k; else lo = k }
  const k = (lo + hi) / 2, res = { k, xN, bf: (r + 3) * k, bb: (r + 2) * k, girth: girth(k) }
  neckCache.set(body, res)
  return res
}
/** (참고) 기운 목밑 링 둘레(몸 겉면, mm). 뒤 반 = y=0 단면의 뒤 반타원(목옆점 → 경추점 → 목옆점), 앞 반 = 목옆점(x=xN, y=0)에서 흉골상절흔(x=0, y=yN)까지
 *  x = xN·cos(πu/2), y = yN·sin²(πu/2)로 내려가며 몸 앞면 위를 지나는 곡선(z = 그 높이 단면의 앞면) */
export function neckRingLen(body, sec = makeSection(body), M = 360) {
  const yN = -NECK.frontDrop[body.sex === 'f' ? 'f' : 'm'], s0 = sec(0), xN = s0.a
  let L = 0, p0 = null
  for (let k = 0; k <= M; k++) { const th = Math.PI + (k / M) * Math.PI, p = [Math.cos(th) * s0.a, 0, Math.sin(th) * s0.bb]; if (p0) L += Math.hypot(p[0] - p0[0], p[2] - p0[2]); p0 = p }
  p0 = null
  for (let k = 0; k <= M; k++) {
    const u = (k / M) * (Math.PI / 2), x = xN * Math.cos(u), y = yN * Math.sin(u) ** 2, s = sec(y), z = frontDepth(s, x) * Math.sqrt(Math.max(0, 1 - (x / s.a) ** 2)) + s.zc
    const p = [x, y, z]; if (p0) L += 2 * Math.hypot(p[0] - p0[0], p[1] - p0[1], p[2] - p0[2]); p0 = p
  }
  return L
}

/** 높이 y에서의 단면 (a, bf, bb, zc) — 키링 사이를 Catmull-Rom으로 잇는다. zc: 단면 중심의 앞(+z) 이동(목 앞기울기, y>0만)
 *  nC·nW: 경정맥 패임(앞 깊이를 CF 근처에서 판 양 mm·가우스 폭 mm) — frontDepth() */
export function makeSection(body, nbOverride) {
  const nb = nbOverride || neckBaseOf(body), R = keyRings(body, nb)
  const tanT = Math.tan(((90 - NECK.inclineDeg) * Math.PI) / 180), yN = -NECK.frontDrop[body.sex === 'f' ? 'f' : 'm']
  const bf0 = R[1][2]
  const raw = makeSectionRaw(R), nW = nb.xN, span = -yN
  const carve0 = (y) => Math.max(0, raw(y).bf - (bf0 + y * tanT)), cN0 = carve0(yN)
  const kN = Math.min(1, NECK.notchDepth / cN0) // 패임 깊이 상한(12/1 새벽): 목 앞선을 흉골상절흔까지 그대로 이으면 가슴 앞면보다 75~82mm 깊은 구덩이(여 앞목 얼룩) → 모양은 두고 깊이만 줄인다
  const carveAt = (y) => kN * carve0(y)
  const cN = carveAt(yN)
  return (y) => {
    const s = raw(y)
    s.zc = y <= 0 ? 0 : y < ZC_BLEND ? (tanT * y * y) / (2 * ZC_BLEND) : tanT * (y - ZC_BLEND / 2) // 목 앞기울기: 목밑(y=0)에서 기울기 0 → ZC_BLEND mm 동안 2차로 이어 꺾이지 않게(꺾이면 뒤목 밑 넥밴드가 떨었다)
    // 경정맥 패임: 앞 깊이를 CF 근처(x 폭 nW, 가우스)에서만 nC만큼 판다 → 목 앞면(목밑 앞 깊이 + 앞기울기)이 흉골상절흔까지 이어지고, 그 아래는 span 동안 원래 가슴으로 돌아온다.
    // 몸통 거리 함수(collide.mjs·avatar.js)가 bf_eff(x) = bf − nC·exp(−(x/nW)²)로 쓴다
    s.nW = nW
    if (y > 0) s.nC = 0
    else if (y >= yN) s.nC = carveAt(y)
    else { const t = Math.min(1, (yN - y) / span); s.nC = cN * (1 - t * t * (3 - 2 * t)) }
    return s
  }
}
/** 앞 깊이(패임 반영): 단면 s, x에서 */
export const frontDepth = (s, x) => s.bf - (s.nC ? s.nC * Math.exp(-(x * x) / (s.nW * s.nW)) : 0)
function makeSectionRaw(R) {
  return (y) => {
    if (y >= R[0][0]) return { a: R[0][1], bf: R[0][2], bb: R[0][3] }
    for (let i = 0; i < R.length - 1; i++) {
      const y1 = R[i][0], y2 = R[i + 1][0]
      if (y <= y1 && y >= y2) {
        const t = (y1 - y) / (y1 - y2)
        const r0 = R[Math.max(i - 1, 0)], r1 = R[i], r2 = R[i + 1], r3 = R[Math.min(i + 2, R.length - 1)]
        const at = (k) => Math.max(cr(r0[k], r1[k], r2[k], r3[k], t), 0.5)
        return { a: at(1), bf: at(2), bb: at(3) }
      }
    }
    const l = R[R.length - 1]
    return { a: l[1], bf: l[2], bb: l[3] }
  }
}
/** 단면 위 한 점 (각도 th, 0 = +x, π/2 = 앞) */
export const sectionPoint = (s, th) => { const x = Math.cos(th) * s.a; return [x, (Math.sin(th) >= 0 ? Math.sin(th) * frontDepth(s, x) : Math.sin(th) * s.bb) + (s.zc || 0)] }

/** 몸통 로프트 메쉬. 단면 약 60개(+ 랜드마크 높이 정확히) × 96각 */
export function buildTorso(body, nTheta = 96, nSections = 60) {
  const R = keyRings(body), sec = makeSection(body)
  const ys = new Set()
  for (let i = 0; i < nSections; i++) ys.add(+lerp(R[0][0], R[R.length - 1][0], i / (nSections - 1)).toFixed(3))
  for (const r of R) ys.add(+r[0].toFixed(3))
  const list = [...ys].sort((a, b) => b - a)
  const pos = new Float32Array(list.length * nTheta * 3)
  const rings = []
  let k = 0
  list.forEach((y, ri) => {
    const s = sec(y)
    rings.push({ y, start: ri * nTheta })
    for (let j = 0; j < nTheta; j++) { const [x, z] = sectionPoint(s, (j / nTheta) * TAU); pos[k++] = x; pos[k++] = y; pos[k++] = z }
  })
  const idx = []
  for (let r = 0; r < list.length - 1; r++) for (let j = 0; j < nTheta; j++) {
    const a = r * nTheta + j, b = r * nTheta + ((j + 1) % nTheta), c = (r + 1) * nTheta + j, d = (r + 1) * nTheta + ((j + 1) % nTheta)
    idx.push(a, c, b, b, c, d)
  }
  return { positions: pos, indices: new Uint32Array(idx), rings, nTheta, sec }
}
/** 메쉬 링에서 둘레를 다시 잰다 (가장 가까운 링) */
export function girthFromMesh(torso, y) {
  let best = torso.rings[0]
  for (const r of torso.rings) if (Math.abs(r.y - y) < Math.abs(best.y - y)) best = r
  let L = 0
  const n = torso.nTheta, p = torso.positions
  for (let j = 0; j < n; j++) {
    const a = (best.start + j) * 3, b = (best.start + ((j + 1) % n)) * 3
    L += Math.hypot(p[a] - p[b], p[a + 2] - p[b + 2])
  }
  return L
}

// ---- 팔: A자세 튜브 ----
export const ARM_ANGLE = (35 * Math.PI) / 180
export function armSpec(body) {
  const m = body.measurements, SH = m.shoulderToShoulder / 2
  const Rb = m.biceps / TAU, Rw = m.wrist / TAU
  // 어깨 관절: 팔 윗선(반지름 Rb, s = 0)이 어깨끝 호의 끝 E에서 호에 접하게(armInset만큼 안쪽) 놓는다 → 승모근 선 → 호 → 팔 윗선이 꺾임 없이 이어진다
  const G = shoulderGeom(body), { E } = G.roll, ins = SHOULDER.armInset
  const joint = [E[0] - (Rb + ins) * Math.cos(ARM_ANGLE), E[1] - (Rb + ins) * Math.sin(ARM_ANGLE), 0]
  // 팔 축 위치 s는 관절(joint)에서 잰다. 몸 치수 shoulderToElbow·shoulderToWrist는 어깨 끝(SP = 견봉, 정면 윤곽 x = SH)에서 잰 길이라
  // SP를 팔 축에 투영한 sSP(남 −28.8·여 −24.7mm)를 더해 손목을 둔다(12/1 body-fix ②: 예전엔 관절 원점에서 재서 SP→손목이 남 +28.8·여 +24.7mm 길었다).
  // 팔꿈치(shoulderToElbow)도 같은 정의지만 결정(②) 범위 밖이라 관절 기준 그대로 둔다 — 함께 옮기면 위팔 반지름이 0.5mm 바뀌어 오버핏 여 티가 30초 안에 정착하지 못했다(겨드랑이 떨림, 12/1 C 시험)
  const sSP = (SH - joint[0]) * Math.sin(ARM_ANGLE) + (G.yOf(SH) - joint[1]) * -Math.cos(ARM_ANGLE)
  const sw = sSP + m.shoulderToWrist, se = m.shoulderToElbow
  const dl = SHOULDER.deltoid // 삼각근: 어깨 바로 아래 팔이 위팔(이두)보다 조금 굵다 → 어깨끝이 팔로 둥글게 넘어간다
  const prof = [[-48, 0], ...SHOULDER.armCap.map(([s, r]) => [s, Rb * r]), [0, Rb], [dl[0], Rb * dl[1]], [120, Rb * 0.96], [se, Rb * 0.78], [sSP + m.shoulderToWrist * 0.8, Rw * 1.25], [sw, Rw * 1.05], [sw + 12, Rw * 0.8], [sw + 18, 0]]
  const radius0 = (s) => {
    if (s <= prof[0][0]) return 0
    for (let i = 0; i < prof.length - 1; i++) if (s <= prof[i + 1][0]) return lerp(prof[i][1], prof[i + 1][1], (s - prof[i][0]) / (prof[i + 1][0] - prof[i][0]))
    return 0
  }
  // 1mm 표(충돌 검사가 substep마다 점마다 세 번씩 부른다): 꺾은선 사이 직선 보간이라 1mm 표 + 직선 보간이 원래 식과 같다(꺾이는 점 근처 1mm 안만 차이 ≤ 0.1mm)
  const s0 = prof[0][0], sN = prof[prof.length - 1][0], tab = new Float64Array(Math.ceil(sN - s0) + 2)
  for (let i = 0; i < tab.length; i++) tab[i] = radius0(s0 + i)
  const radius = (s) => { if (s <= s0 || s >= sN) return 0; const f = s - s0, i = f | 0; return tab[i] + (tab[i + 1] - tab[i]) * (f - i) }
  // pivot: 어깨끝 호 중심(G.roll.C). 관절 = pivot + pivotR·U(α)라서 팔을 이 점으로 돌리면 팔 윗선이 계속 호(반지름 ρ − armInset)에 접한다(armSpecAt)
  const pivotR = G.roll.rho - Rb - ins
  return { joint, alpha: ARM_ANGLE, radius, length: sw + 18, Rb, SH, sSP, wristS: sw, elbowS: se, hand: handSpec(body), pivot: [G.roll.C[0], G.roll.C[1]], pivotR, spPt: [SH, G.yOf(SH)] }
}
/** M 팔 내리기(12/5, 시연 캐시 전용): 팔 각도 α(rad, 수직에서 벌린 각)의 팔 스펙. 몸통(어깨끝 호 포함)은 ARM_ANGLE(35°) 그대로 두고
 *  팔만 어깨끝 호 중심(pivot)으로 강체 회전한다 → 팔 길이·반지름·손목(wristS)·손은 그대로, 팔 윗선은 호에 접한 채 내려간다.
 *  α = ARM_ANGLE이면 armSpec과 같은 값(관절 오차 < 1e-9mm). 충돌면(collide.mjs setArmAngle)·아바타(app/avatar.js armDeg)가 같이 쓴다 */
export function armSpecAt(spec, alpha) {
  if (alpha == null || alpha === spec.alpha) return spec
  const [cx, cy] = spec.pivot, k = spec.pivotR, c = Math.cos(alpha), s = Math.sin(alpha)
  // 호 중심으로만 돌리면 SP→손목(팔 축 투영)이 35°의 shoulderToWrist에서 늘어난다(20°에서 남 +9.6 · 여 +8.9mm) → 12/1 body-fix ②(SP→손목 = shoulderToWrist)가 깨진다.
  // 팔을 제 축(D) 방향으로 slide만큼 옮겨 SP 투영(sSP)을 35° 값과 같게 한다. 축 방향 이동이라 팔 윗선은 같은 직선 → 호에 접한 채 그대로
  const rx = cx + k * c, ry = cy + k * s, Dx = s, Dy = -c, [px, py] = spec.spPt
  const slide = (px - rx) * Dx + (py - ry) * Dy - spec.sSP
  return { ...spec, alpha, slide, joint: [rx + Dx * slide, ry + Dy * slide, 0] }
}
/** 팔 내리기 시간 함수: t초(내리기 시작 = 0) → 팔 각도(rad). from → to를 durSec 동안 smoothstep(시작·끝 속도 0) */
export function armAngleAt(t, { fromDeg = 35, toDeg = 20, durSec = 2 } = {}) {
  const q = clamp(t / durSec, 0, 1), e = q * q * (3 - 2 * q)
  return ((fromDeg + (toDeg - fromDeg) * e) * Math.PI) / 180
}
/** 팔 로컬 좌표계 (side = +1 오른쪽(+x), −1 왼쪽) */
export function armFrame(spec, side) {
  const [jx, jy, jz] = spec.joint, a = spec.alpha
  const O = [side * jx, jy, jz]
  const D = [side * Math.sin(a), -Math.cos(a), 0]
  const U = [side * Math.cos(a), Math.sin(a), 0]
  const V = [0, 0, 1]
  return { O, D, U, V }
}
export function armPoint(fr, s, r, ph) {
  return [0, 1, 2].map((i) => fr.O[i] + fr.D[i] * s + r * (Math.cos(ph) * fr.U[i] + Math.sin(ph) * fr.V[i]))
}
export function buildArm(body, side, cols = 36, rows = 56) {
  const spec = armSpec(body), fr = armFrame(spec, side)
  const pos = new Float32Array((cols + 1) * (rows + 1) * 3), idx = []
  let k = 0
  for (let j = 0; j <= cols; j++) for (let i = 0; i <= rows; i++) {
    const s = lerp(-48, spec.length, i / rows), ph = (j / cols) * TAU * side
    const p = armPoint(fr, s, spec.radius(s), ph)
    pos[k++] = p[0]; pos[k++] = p[1]; pos[k++] = p[2]
  }
  for (let j = 0; j < cols; j++) for (let i = 0; i < rows; i++) {
    const a = j * (rows + 1) + i, b = (j + 1) * (rows + 1) + i
    idx.push(a, b, a + 1, b, b + 1, a + 1)
  }
  return { positions: pos, indices: new Uint32Array(idx), spec, frame: fr }
}

// ---- 손: 장갑형(손가락 없음) — 충돌면(collide.mjs)·아바타(app/avatar.js)·캡처(buildBody) 공용 (12/1 body-fix ③) ----
/** 공개 인체 치수: ANSUR II(2012, 공개 CSV tools.openlab.psu.edu/publicData, 남 4,082·여 1,986명 평균, mm).
 *  길이(손 길이·손바닥 길이)는 키 비(height / 평균 키), 너비·둘레는 손목 둘레 비(wrist / 평균 손목 둘레)로 줄이고 늘린다 [비례 가정]. */
export const HAND_ANSUR = {
  m: { stature: 1756.2, wrist: 175.9, handLength: 193.3, palmLength: 116.5, handBreadth: 88.3, handCirc: 212.3 },
  f: { stature: 1628.5, wrist: 154.8, handLength: 181.1, palmLength: 108.7, handBreadth: 78.2, handCirc: 186.6 },
}
/** 손 치수(mm). 좌표는 팔 축 손목 기준 t(손 쪽 +), u(팔 단면 U, 손바닥이 몸 쪽 −u), z(V = 앞, 엄지 쪽 +) */
export function handSpec(body) {
  const m = body.measurements, A = HAND_ANSUR[body.sex === 'f' ? 'f' : 'm']
  const H = m.height ?? A.stature, c = H / 1880, kl = H / A.stature, kw = (m.wrist ?? A.wrist) / A.wrist
  const L = A.handLength * kl, P = A.palmLength * kl, B = A.handBreadth * kw, C = A.handCirc * kw
  // 손바닥 단면 = 타원(반너비 B/2, 반두께 T): 둘레(라마누잔) = 손 둘레 C가 되는 T
  let lo = 2, hi = B / 2
  for (let k = 0; k < 40; k++) { const mid = (lo + hi) / 2; if (ellP(B / 2, mid) < C) lo = mid; else hi = mid }
  const T = (lo + hi) / 2
  return {
    c, length: L, palm: P, breadth: B, circ: C, thick: T,
    // 손바닥 타원체: 손목 주름(t = 0)에서 손바닥 길이 P까지. 손목 쪽 20mm는 팔 끝과 겹친다(손목에서 둘레가 잘록해지지 않게) [튜닝: 겹침 20mm]
    palmC: [P / 2 - 10, 0, 0], palmR: [P / 2 + 10, T, B / 2],
    // 손가락(장갑형 한 덩어리): 손가락 끝 = 손 길이 L. 두께·너비·굽힘은 아바타 기존 조형값(키 비례 c) [근거 없음: 아바타 조형값]
    finger: { tip: L, semi: [59 * c, 12 * c, 35 * c], bend: 0.2, off: [3 * c, 1 * c] },
    // 엄지 밑동(무지구): 아바타 기존 조형값 [근거 없음: 아바타 조형값]. 커프가 여기서 걸린다
    thumb: { a: [26 * c, -6 * c, 34 * c], b: [88 * c, -17 * c, 58 * c], r1: 13 * c, r2: 9.5 * c },
    reach: Math.max(L, 120) + 20, // 손목에서 이 거리 밖이면 손과 무관
  }
}
/** 팔–손 부드러운 합 반경(mm): 손목(t = 0)에서 0 → 손목 + 20mm에서 18(아바타 blendHand). 손목 둘레가 부풀지 않게 손목부터 켠다 [튜닝] */
export function handBlend(t) { const q = t <= 0 ? 0 : t >= 20 ? 1 : t / 20; return 18 * q * q * (3 - 2 * q) }
/** 손 거리(mm, 밖 +). 손바닥 타원체 ∪ 손가락 타원체 ∪ 엄지 — 아바타와 같은 부드러운 합 */
export function handDist(hs, t, u, z) {
  const ellD3 = (px, py, pz, rx, ry, rz) => { const k0 = Math.hypot(px / rx, py / ry, pz / rz), k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz)); return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz) }
  const sm = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
  const { palmC, palmR, finger: F, thumb: Th, c } = hs
  let d = ellD3(t - palmC[0], u - palmC[1], z - palmC[2], palmR[0], palmR[1], palmR[2])
  const cf = Math.cos(F.bend), sf = Math.sin(F.bend), fs = t - (F.tip - F.semi[0] - 44 * c) // 손가락 축 기준점(아바타와 같은 굽힘 원점: 끝 − 반길이 − 44c)
  const fa = fs * cf - u * sf, fu = fs * sf + u * cf
  d = sm(d, ellD3(fa - 44 * c, fu + F.off[0], z - F.off[1], F.semi[0], F.semi[1], F.semi[2]), 18 * c)
  d = sm(d, roundCone(t, u, z, Th.a, Th.b, Th.r1, Th.r2), 12 * c)
  return d
}
/** 손 메쉬(캡처·검사용): 손목 −10 ~ 손끝, 팔 축 둘레 각도마다 손 면까지 이분 탐색 */
export function buildHand(body, side, cols = 36, rows = 40) {
  const spec = armSpec(body), fr = armFrame(spec, side), hs = spec.hand, sw = spec.wristS
  const pos = new Float32Array((cols + 1) * (rows + 1) * 3), idx = []
  let k = 0
  // 단면 중심(행마다 한 번): 손가락이 굽어 축에서 벗어나므로 단면(u, z)의 안쪽 범위 가운데에서 방사로 잰다
  const ctr = []
  for (let i = 0; i <= rows; i++) {
    const t = lerp(-10, hs.length + 2, i / rows)
    let uA = 1e9, uB = -1e9; for (let q = -80; q <= 80; q += 2) if (handDist(hs, t, q, 0) < 0) { uA = Math.min(uA, q); uB = Math.max(uB, q) }
    const uc = uA <= uB ? (uA + uB) / 2 : 0
    let zA = 1e9, zB = -1e9; for (let q = -80; q <= 80; q += 2) if (handDist(hs, t, uc, q) < 0) { zA = Math.min(zA, q); zB = Math.max(zB, q) }
    ctr.push([t, uc, zA <= zB ? (zA + zB) / 2 : 0])
  }
  for (let j = 0; j <= cols; j++) for (let i = 0; i <= rows; i++) {
    const [t, uc, zc] = ctr[i], ph = (j / cols) * TAU
    const cu = Math.cos(ph), cz = Math.sin(ph)
    let r = 0
    if (handDist(hs, t, uc, zc) < 0) { let lo = 0, hi = 120; for (let q = 0; q < 16; q++) { const mid = (lo + hi) / 2; if (handDist(hs, t, uc + mid * cu, zc + mid * cz) < 0) lo = mid; else hi = mid } r = lo }
    // 손바닥이 몸 쪽(−u): 팔 로컬 u는 오른쪽 U, 왼쪽은 armFrame U가 이미 거울
    const p = [0, 1, 2].map((a) => fr.O[a] + fr.D[a] * (sw + t) + (uc + r * cu) * fr.U[a] + (zc + r * cz) * fr.V[a])
    pos[k++] = p[0]; pos[k++] = p[1]; pos[k++] = p[2]
  }
  for (let j = 0; j < cols; j++) for (let i = 0; i < rows; i++) {
    const a = j * (rows + 1) + i, b = (j + 1) * (rows + 1) + i
    if (side > 0) idx.push(a, b, a + 1, b, b + 1, a + 1); else idx.push(a, a + 1, b, b, a + 1, b + 1)
  }
  return { positions: pos, indices: new Uint32Array(idx) }
}

// ---- 허벅지: 아바타(app/avatar.js)가 보이는 다리 윗부분. 충돌면(collide.mjs)도 같은 식을 써서 긴 옷 밑단이 허벅지를 뚫고 비치지 않게 한다 ----
const sstep01 = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t) }
const smin2 = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25 }
const ellD = (px, py, pz, rx, ry, rz) => { const k0 = Math.hypot(px / rx, py / ry, pz / rz), k1 = Math.hypot(px / (rx * rx), py / (ry * ry), pz / (rz * rz)); return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz) }
/** 두 끝 반지름이 다른 캡슐(round cone) 거리 */
export function roundCone(px, py, pz, a, b, r1, r2) {
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2]
  const l2 = bx * bx + by * by + bz * bz, rr = r1 - r2, a2 = l2 - rr * rr, il2 = 1 / l2
  const ax = px - a[0], ay = py - a[1], az = pz - a[2]
  const y = ax * bx + ay * by + az * bz, z = y - l2
  const xx = ax * l2 - bx * y, xy = ay * l2 - by * y, xz = az * l2 - bz * y
  const x2 = xx * xx + xy * xy + xz * xz, y2 = y * y * l2, z2 = z * z * l2
  const k = Math.sign(rr) * rr * rr * x2
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1
}
/** 허벅지 치수(아바타와 충돌면 공용). 길이는 키 1880 기준 비례(c) */
export function thighSpec(body) {
  const m = body.measurements, L = landmarks(body), sec = makeSection(body)
  const H = m.height ?? 1750, c = H / 1880
  const floorY = L.waistY - (m.waistToFloor ?? H * 0.61), inseam = m.inseam ?? H * 0.47
  const yKeep = (L.crotchY ?? L.seatY - 115) + 27
  const rT = (m.upperLeg ?? (m.seat ?? 900) * 0.57) / TAU, rK = (m.knee ?? H * 0.197) / TAU
  const sK = sec(yKeep), hx = Math.max(sK.a - rT - 2, rT * 0.8), hipZ = -2 * c
  // 허벅지 윗부분은 골반 단면 깊이를 이어받은 타원(앞뒤로 깊게)에서 시작해 아래로 갈수록 원이 된다 → 골반과 다리 사이에 턱이 없다
  const thighSZ = Math.max((0.92 * sK.bf + 0.86 * sK.bb) / 2 / rT, 1), thighZC = (0.92 * sK.bf - 0.86 * sK.bb) / 2 - hipZ, thighFade = 190 * c
  const hip = [hx, yKeep - 40 * c, hipZ]  // 다리 시작: 샅 맞춤(엔진 수정 2) 뒤 허벅지 윗면이 몸통 끝(yKeep)을 넘지 않게 10mm 내림
  const knee = [hx + 3 * c, floorY + inseam * 0.555, hipZ + 10 * c]
  const quad = [lerp(hip[0], knee[0], 0.42), lerp(hip[1], knee[1], 0.42), lerp(hip[2], knee[2], 0.42) + rT * 0.1]
  const quadR = [lerp(rT, rK, 0.42) * 0.97, (hip[1] - knee[1]) * 0.42, lerp(rT, rK, 0.42) * 1.06]
  // 정강이·종아리(긴 옷용 충돌면과 아바타 공용)
  const rA = (m.ankle ?? H * 0.122) / TAU, stance = 7
  const ank = [hx + stance * c, floorY + 82 * c, hipZ - 14 * c]
  const calf = [lerp(knee[0], ank[0], 0.3), lerp(knee[1], ank[1], 0.3), lerp(knee[2], ank[2], 0.3) - rK * 0.22]
  const calfR = [rK * 0.9, (knee[1] - ank[1]) * 0.3, rK * 0.98]
  return { c, H, floorY, inseam, yKeep, rT, rK, rA, hx, hipZ, thighSZ, thighZC, thighFade, hip, knee, quad, quadR, ank, calf, calfR }
}
/** 정강이·종아리 거리(ax = |x|) */
export function shinDist(T, ax, y, z) {
  return smin2(roundCone(ax, y, z, T.knee, T.ank, T.rK * 0.96, T.rA), ellD(ax - T.calf[0], y - T.calf[1], z - T.calf[2], T.calfR[0], T.calfR[1], T.calfR[2]), 30)
}
/** 다리 거리(허벅지 + 무릎 아래, 발 제외): 아바타와 같은 구간·같은 합 */
export function legDist(T, ax, y, z) {
  let lg = 1e9
  if (y > T.knee[1] - T.rK - 60) lg = thighDist(T, ax, y, z)
  if (y < T.knee[1] + T.rK + 60) lg = smin2(lg, shinDist(T, ax, y, z), 24)
  return lg
}
/** 허벅지까지 거리의 아래 한계(싸다): 축(엉덩이→무릎)까지 거리 − 최대 반경. 충돌 검사에서 이보다 가까운 면이 있으면 허벅지를 계산하지 않는다 */
export function thighBound(T, ax, y, z) {
  const bx = T.knee[0] - T.hip[0], by = T.knee[1] - T.hip[1], bz = T.knee[2] - T.hip[2], qx = ax - T.hip[0], qy = y - T.hip[1], qz = z - T.hip[2]
  const tt = clamp((qx * bx + qy * by + qz * bz) / (bx * bx + by * by + bz * bz), 0, 1)
  // 최대 반경: 윗부분 타원(앞뒤 thighSZ배) + 중심 이동 + 부드러운 합 부풂·대퇴 타원 여유 20mm
  return Math.hypot(qx - bx * tt, qy - by * tt, qz - bz * tt) - (T.reach ??= T.rT * Math.max(T.thighSZ, 1.2) + Math.abs(T.thighZC) + 20)
}
/** 허벅지 거리(ax = |x|, 오른·왼 대칭). 아래 한계가 10mm를 넘으면(접촉과 무관한 거리) 계산 없이 그 값을 돌려준다.
 *  0 근처에서 돌려주면 허벅지에서 떨어진 곳에 가짜 면이 생겨 밑단이 떨었다 */
export function thighDist(T, ax, y, z) {
  const far = thighBound(T, ax, y, z)
  if (far > 10) return far
  const t = sstep01((T.hip[1] - y) / T.thighFade), zq = (z - T.hipZ - T.thighZC * (1 - t)) / lerp(T.thighSZ, 1, t) + T.hipZ
  return smin2(roundCone(ax, y, zq, T.hip, T.knee, T.rT, T.rK), ellD(ax - T.quad[0], y - T.quad[1], z - T.quad[2], T.quadR[0], T.quadR[1], T.quadR[2]), 30)
}

export function buildBody(body) {
  return { torso: buildTorso(body), armR: buildArm(body, 1), armL: buildArm(body, -1), handR: buildHand(body, 1), handL: buildHand(body, -1), body, landmarks: landmarks(body) }
}
/** 둘레 검사: 입력 치수 vs 메쉬에서 다시 잰 값 */
export function girthReport(body, mesh = buildBody(body)) {
  const m = body.measurements, L = mesh.landmarks
  return ['chest', 'waist', 'hips', 'seat'].map((k) => {
    const y = { chest: L.armpitY, waist: L.waistY, hips: L.hipsY, seat: L.seatY }[k]
    const got = girthFromMesh(mesh.torso, y)
    return { key: k, input: m[k], mesh: +got.toFixed(2), errMm: +(got - m[k]).toFixed(2) }
  })
}
