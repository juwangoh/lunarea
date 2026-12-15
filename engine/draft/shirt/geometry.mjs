// 셔츠 제도 기하 S1~S11 (docs/shirt-v1.md 4절). 옷 실측(mm)으로 바로 그린다(역산 없음).
// 좌표: pt-tee와 같다. HPS 높이 y = 0, 아래 +y, 앞중심·뒤중심 x = 0, 몸판 조각(앞·뒤·요크)은 모두 이 공통 좌표에 둔다.
// 출처 표기: [brian base.mjs] = @freesewing/brian 4.10.2 src/base.mjs, [simon *.mjs] = @freesewing/simon 4.10.2 src/*.mjs,
//            [library sleeve] = @freesewing/library 4.10.2 src/sleeve/index.mjs (모두 MIT, Joost De Cock). 식만 옮겨 옷 실측 입력으로 다시 썼다.
// 우리 규칙(Simon과 다른 곳)은 [pt-shirt]로 표시하고 이유를 적는다.
import { FIXED } from './options.mjs'
import { rad, dist, angle, shift, rotate, towards, frac, flipX, beams, beamY, bezLen, L, C, pathLen, revSegs, flipSegs, mapSegs, segsAtY, cutSegs, segsAtLen, secant, splitBez } from './fsmath.mjs'

const IN = 25.4
const cache = new Map()
export const clearShirtCache = () => cache.clear()
/** 같은 입력이면 재사용(tee frame()과 같은 방식) */
export function frameShirt(m, opt = {}) {
  const key = JSON.stringify([m, opt])
  if (cache.has(key)) return cache.get(key)
  const f = build(m, opt)
  if (cache.size > 200) cache.clear()
  cache.set(key, f)
  return f
}

function build(m, opt) {
  const warn = []
  const C0 = m.collar, neck = m.neck
  const chestDef = m.pomDef?.chest || '1in', bicepsDef = m.pomDef?.biceps || '1in'

  // ---------- S1 넥라인 [brian base.mjs 76~207] ----------
  const N = [C0 / FIXED.collarFactor, 0]                 // points.neck = neck × (1 + collarEase) / collarFactor
  const CB = [0, FIXED.backNeckCutout * neck]            // points.cbNeck = backNeckCutout × neck
  // ---------- S2 어깨선 [brian base.mjs 88~95] ----------
  const slope = m.shoulderSlope
  const S = [m.shoulder / 2, (m.shoulder / 2 - N[0]) * Math.tan(rad(slope))] // HPS에서 shoulderSlope로 내린 선 ∩ x = 어깨너비/2
  // 뒷목: neckCp2 = 목옆점에서 어깨선에 수직인 선 ∩ y = cbNeck.y [brian base.mjs _tmp4·neckCp2]
  const tmp4 = rotate(towards(N, S, 10), -90, N)
  const neckCp2 = beamY(N, tmp4, CB[1])
  const backNeck = [C(CB, CB, neckCp2, N)]               // CB → N (Brian: neck → neckCp2 → cbNeck)
  const backNeckLen = pathLen(backNeck)
  const frontNeckOf = (cfY) => {
    const CF = [0, cfY]
    const edge = beams(N, neckCp2, CF, [20, cfY])        // frontNeckCpEdge
    return [C(CF, frac(CF, edge, 0.55), frac(N, edge, 0.65), N)] // cfNeckCp1 55% · neckCp2Front 65%
  }
  // 앞목 깊이: (앞 + 뒤) × 2 = 칼라가 되도록 [brian base.mjs 190~207 "Fit collar"]. Brian은 1mm·10회, 우리는 할선법 0.3mm
  const target = C0
  const sol = secant((y) => 2 * (pathLen(frontNeckOf(y)) + backNeckLen) - target, N[0], N[0] * 0.8, { tol: 0.3, max: 12 })
  const cfY = sol.x
  const frontNeck = frontNeckOf(cfY)
  const CF = [0, cfY]
  const neckLen = 2 * (pathLen(frontNeck) + backNeckLen)

  // ---------- S4 진동 [brian base.mjs 98~160] ----------
  const Ad = m.armholeDepth
  const s2s = m.shoulder / (1 + FIXED.shoulderEase)      // 몸 어깨너비 환산
  const pitchX = (s2s * FIXED.acrossBack) / 2 + (s2s * FIXED.shoulderEase) / 4 // armholePitch.x = s2s × 98%/2 + shoulderEase/2
  const bodyChest = (2 * m.chestHalf) / (1 + FIXED.chestEase)
  const deeper = bodyChest * FIXED.frontArmholeDeeper   // 앞 진동 피치를 몸 가슴 × 0.2% 안으로 [brian base.mjs frontArmholeDeeper]
  const armholeOf = (Ax) => {
    const A = [Ax, Ad]
    const Pt = [pitchX, S[1] + (A[1] - S[1]) / 2]
    const t1 = [Pt[0], A[1]], t2 = shift(t1, 45, 10)
    const t3 = beams(t1, t2, A, Pt)
    const H = frac(t1, t3, 0.5)                           // armholeHollow
    const aCp2 = shift(A, 180, (A[0] - t1[0]) / 4)        // armholeCp2 (겨드랑이에서 수평)
    const hCp1 = shift(H, -45, (A[1] - H[1]) / 2)
    const hCp2 = shift(H, 135, H[0] - Pt[0])
    const sCp1 = rotate(towards(S, N, (Pt[1] - S[1]) / 5), 90, S) // shoulderCp1: 어깨선에 수직
    const mk = (p) => {
      const pCp1 = shift(p, -90, (H[1] - p[1]) / 2), pCp2 = shift(p, 90, (p[1] - S[1]) / 2)
      return [C(A, aCp2, hCp1, H), C(H, hCp2, pCp1, p), C(p, pCp2, sCp1, S)] // A → S
    }
    return { A, Pt, H, back: mk(Pt), front: mk([Pt[0] - deeper, Pt[1]]), frontPt: [Pt[0] - deeper, Pt[1]] }
  }

  // 박스 플리트: 뒤판 반쪽을 CB에서 2f 넓힌다(전체 4f) [simon back.mjs 162~180]
  // [pt-shirt] 입력 POM(가슴·허리·밑단)은 완성 옷(플리트가 펴진 상태)에서 잰 값이므로 옆선 x를 f씩 줄여 앞 + 뒤 + 2f = 입력이 되게 한다
  const pleatFold = opt.backStyle === 'boxPleat' ? s2s * FIXED.boxPleatWidth * FIXED.boxPleatFold : 0 // f
  const dxB = 2 * pleatFold
  // ---------- S6 옆선 [simon front.mjs 37~60] ----------
  const hipsY = m.length / (1 + FIXED.lengthBonus)       // 엉덩이선 = 총장 / 1.25 (lengthBonus 25%)
  const waistY = hipsY - FIXED.waistToHips               // [가정] hpsToWaist = 엉덩이선 − 120
  const sideOf = (A) => {
    const hx = (m.hemHalf - dxB) / 2
    const wx = m.waistHalf != null ? (m.waistHalf - dxB) / 2 : A[0] + ((hx - A[0]) * (waistY - A[1])) / (hipsY - A[1]) // 허리 입력이 없으면 곧은 옆선
    const W = [wx, waistY], Hp = [hx, hipsY], Hm = [hx, m.length]
    const wCp1 = shift(W, -90, FIXED.waistToHips * 0.5)   // waistCp1 = 허리 아래 waistToHips × 0.5
    const wCp2 = shift(W, 90, (W[1] - A[1]) / 2)          // waistCp2 = 허리 위 (허리 − 겨드랑이)/2
    const hCp2 = shift(Hp, 90, (Hp[1] - W[1]) / 4)        // hipsCp2
    // [pt-shirt] Simon은 겨드랑이 쪽 제어점이 A 자신(curve_)이라 옆선이 겨드랑이에서 허리 쪽으로 기울어 앞·뒤 진동과 22° 꺾인다(G4).
    // 겨드랑이에서 옆선을 수직(진동 끝 수평에 직각)으로 시작하게 제어점을 A 아래에 둔다(트루잉, S16). 진동·넥·소매산은 Simon 그대로
    const aCp = [A[0], A[1] + (W[1] - A[1]) / 3]
    if (opt.hemStyle === 'curved') { // [simon front.mjs·back.mjs hemStyle baseball] 옆선 끝 = 밑단 → 엉덩이선의 hemCurve(50%) 위. Hm(직선 밑단 끝)은 총장·밑단단면 잣대로 남긴다
      const Be = [hx, Hm[1] + (Hp[1] - Hm[1]) * FIXED.hemCurve]
      return { W, Hp, Hm, Be, segs: [C(A, aCp, wCp2, W), C(W, wCp1, hCp2, Hp), L(Hp, Be)] }
    }
    return { W, Hp, Hm, segs: [C(A, aCp, wCp2, W), C(W, wCp1, hCp2, Hp), L(Hp, Hm)] } // A → 밑단
  }
  // 라운드 밑단 곡선(옆선 끝 Be → 중심 쪽 절반 지점 bStart, 그 뒤 중심까지 직선) [simon front.mjs baseball: bballStart = 중심 밑단 ↔ 옆 밑단 50%,
  //   cp1 = bballStart → 옆 밑단 50%, cp2 = (cp1.x, bballEnd.y)]. half = 중심 → 옆 밑단 x 거리. 우리는 옆에서 중심 쪽으로 그린다(Simon 경로의 거꾸로)
  const hemCurveSegs = (Be, half, y) => { const bS = [Be[0] - half / 2, y], cp1 = [Be[0] - half / 4, y], cp2 = [cp1[0], Be[1]]; return [C(Be, cp2, cp1, bS)] }
  // 가슴단면 정의: 기본 = 진동 아래 25.4mm(1″)에서 앞+뒤 반폭(shirt-v1 2-1·V2). 'underarm'이면 겨드랑이 점 = 가슴단면/2 (Simon 그대로)
  const sideXAt = (segs, y) => segsAtY(segs, y)?.p[0]
  let Ax = (m.chestHalf - dxB) / 2
  if (chestDef !== 'underarm') {
    const want = Ax
    const r = secant((x) => sideXAt(sideOf([x, Ad]).segs, Ad + IN) - want, Ax, Ax + 3, { tol: 0.02 })
    Ax = r.x
  }
  const arm = armholeOf(Ax)
  const A = arm.A
  const side = sideOf(A)

  // ---------- S5 요크 분리 [simon back.mjs 107~150] ----------
  let yY = m.yokeDepth != null ? CB[1] + m.yokeDepth : S[1] + (arm.Pt[1] - S[1]) * FIXED.yokeHeight // cbYoke = 어깨끝 + (피치 − 어깨끝) × 70%
  if (yY - CB[1] < 10) yY = CB[1] + 10                   // [simon back.mjs] neverAboveCbNeck
  const backUp = revSegs(arm.back)                       // S → A
  let cut = segsAtY(backUp, yY)
  if (!cut) { // [simon back.mjs] 교점이 없으면 진동 시작점으로 — 우리는 가까운 끝으로 옮기고 경고
    yY = Math.min(Math.max(yY, S[1] + 5), A[1] - 20); cut = segsAtY(backUp, yY)
    warn.push('요크 높이가 진동 범위를 벗어나 가까운 위치로 옮겼습니다')
  }
  const [yokeArm, backArmTop] = cutSegs(backUp, cut)     // S → 분리점, 분리점 → A
  const split = cut.p

  // ---------- S3 앞 덧단·단추 [simon frontright-classic-cuton · frontleft-seamless · shared addButtons] ----------
  const eR = m.buttonPlacket / 2, eL = m.placketWidth / 2  // 완성 연장: 단추 쪽 덧단/2, 단춧구멍 쪽 덧단/2
  // [pt-shirt 12/2] 첫 단추 = 밴드 아래 73mm, 간격 = (앞목 → 밑단 − 73 − 밑단 여유) / (n − 1)을 79~89mm로 제한 [detail-01 S9]. 맨 위 추가 단추 없음
  const buttons = buttonLayout(m.length - cfY, m.buttons)
  const buttonYs = buttons.ys.map((y) => cfY + y)
  const spacing = buttons.spacing
  if (buttons.sentence) warn.push(buttons.sentence)

  // ---------- 몸판 윤곽 (오른쪽 반 기준) ----------
  // frontR(단추 쪽, 착용자 오른쪽 = +x): 앞중심 너머 −x 쪽으로 eR 연장
  const frontArmDown = revSegs(arm.front)                // S → A
  const hemR = [side.Hm, [-eR, m.length]]
  // 라운드 밑단(hemStyle curved): 옆선 끝 Be → 곡선 → 중심 쪽 절반 지점 → 직선으로 덧단 끝까지. 직선 밑단은 예전 그대로
  const curvedHem = (e) => { const cs = hemCurveSegs(side.Be, side.Hm[0], m.length), bS = cs[0].p[3]; return [...cs, L(bS, [-e, m.length])] }
  const frontR = {
    neck: frontNeck, shoulder: [L(N, S)], armhole: frontArmDown, side: side.segs,
    hem: side.Be ? curvedHem(eR) : [L(...hemR)], placket: [L([-eR, m.length], [-eR, cfY])], placketTop: [L([-eR, cfY], CF)],
  }
  // frontL(단춧구멍 쪽): frontR 모양을 eL로 다시 그리고 거울
  const frontLHalf = { ...frontR, hem: side.Be ? curvedHem(eL) : [L(side.Hm, [-eL, m.length])], placket: [L([-eL, m.length], [-eL, cfY])], placketTop: [L([-eL, cfY], CF)] }
  const shiftX = (segs, d) => mapSegs(segs, (p) => [p[0] + d, p[1]])
  const back = { top: [L([-(split[0] + dxB), yY], [split[0] + dxB, yY])], armhole: shiftX(backArmTop, dxB), side: shiftX(side.segs, dxB) }
  if (side.Be) { // 뒤판 라운드 밑단: 오른 옆 → 곡선 → 직선(CB 지나) → 거울 곡선 → 왼 옆. 절반 지점 = CB ↔ 옆 밑단 50%(플리트 몫 dxB 포함한 뒤판 폭) [simon back.mjs baseball]
    const Bb = [side.Be[0] + dxB, side.Be[1]], cs = hemCurveSegs(Bb, side.Hm[0] + dxB, m.length), bS = cs[0].p[3]
    back.hem = [...cs, L(bS, [-bS[0], bS[1]]), ...revSegs(mapSegs(cs, (p) => [-p[0], p[1]]))]
  }
  const yoke = { neck: backNeck, shoulder: [L(N, S)], armhole: yokeArm, bottom: [L([split[0], yY], [-split[0], yY])] }

  // ---------- S7 소매산 [library sleeve 24~170] — 4분면 형태 그대로, 높이만 탐색 ----------
  const frontArmLen = pathLen(arm.front), backArmLen = pathLen(arm.back)
  const yokeArmLen = pathLen(yokeArm), backArmBodyLen = pathLen(backArmTop)
  const capTarget = (frontArmLen + backArmLen) * (1 + FIXED.sleevecapEase)
  const stw = m.sleeveLength / (1 + FIXED.sleeveLengthBonus) // 몸 어깨→손목 환산
  const SL = m.sleeveLength
  const cuffLen = m.cuff * (1 + FIXED.cuffOverlap)          // 커프 길이 = 커프 둘레 × 1.15 [simon shared.mjs draftBarrelCuff]
  const wristW = (m.cuff * (1 + FIXED.cuffEase + FIXED.cuffOverlap)) / (1 + FIXED.cuffEase) // 소매단 폭(플리트 전) = 손목 × 135% [simon sleeve.mjs]
  const drape = FIXED.cuffDrape * stw                       // 플리트 분량 = 어깨→손목 × 5%
  const pleats = drape > 0 ? (drape > 20 ? 2 : 1) : 0
  const hemY = SL - m.cuffHeight                            // 소매 조각 길이 = 소매길이 − 커프 높이
  const sim = simonSleeveHem(wristW, hemY, drape, pleats)  // 소매단은 소매산과 무관 → 먼저 그려 소매 옆선 방향을 소매산 트루잉에 쓴다
  const capOf = (Bi, Hc) => simonCap(Bi, Hc, (2 * Bi) / CAP_KAPPA, { wrFrontX: sim.wristRight[0], wrBackX: sim.wristLeft[0], hemY })
  const capLenOf = (Bi, Hc) => pathLen(capOf(Bi, Hc).segs)
  const solveCap = (Bi) => {
    const r = secant((Hc) => capLenOf(Bi, Hc) - capTarget, Bi * 0.8, Bi * 1.0, { tol: 0.05, max: 16 })
    return { Hc: r.x, err: r.err }
  }
  // 소매통 정의: 기본 = 겨드랑이 아래 25.4mm 폭(shirt-v1 2-1). 소매 옆선이 소매단으로 좁아지므로 겨드랑이 폭을 조금 넓혀 맞춘다
  let Bi = m.bicepsHalf, cap = null, capSol = null
  for (let it = 0; it < 4; it++) {
    capSol = solveCap(Bi); cap = capOf(Bi, capSol.Hc)
    if (bicepsDef === 'underarm') break
    const h = cap.height, k = IN / (hemY - h), half = (wristW + drape) / 2
    const next = (m.bicepsHalf - half * k) / (1 - k)
    if (Math.abs(next - Bi) < 0.01) break
    Bi = next
  }
  const capH = cap.height
  // 앞·뒤 소매산 나누기: [pt-shirt] 윗점 칼집을 앞·뒤 이즈가 같게 둔다(Simon은 가운데 x = 0 표시만 하고 이즈를 나누지 않음)
  const capSegs = cap.segs                                   // 앞 겨드랑이 → 윗점 → 뒤 겨드랑이 (우리 좌표: 앞 = −x)
  const capTotal = pathLen(capSegs)
  const capEaseTotal = capTotal - (frontArmLen + backArmLen)
  const capCut = segsAtLen(capSegs, frontArmLen + capEaseTotal / 2)
  const [capFdrawn, capBdrawn] = cutSegs(capSegs, capCut)  // 앞 겨드랑이 → 윗점, 윗점 → 뒤 겨드랑이
  const capTop = capCut.p
  // ---------- S8 소매 몸통·트임·플리트 [simon sleeve.mjs 75~160] (Simon 좌표에서 그린 뒤 x를 뒤집는다: Simon 앞 = +x, 우리 앞 = −x) ----------
  const toOurs = (p) => [-p[0], p[1]]
  const biR = [Bi, capH], biL = [-Bi, capH]               // 우리 좌표: biL = 앞(−x), biR = 뒤(+x)
  const wrF = toOurs(sim.wristRight), wrB = toOurs(sim.wristLeft) // Simon 오른쪽 = 앞 → 우리 −x
  const hemDrawn = mapSegs(sim.hem, toOurs)                // 뒤 모서리(+x) → 앞 모서리(−x)
  // [pt-shirt] 소매단 끝을 소매 옆선에 직각으로(트루잉, S16). Simon은 모서리 제어점이 모서리 자신이라 옆선과 약 8° 더 꺾인다
  trueHemEnds(hemDrawn, biR, wrB, biL, wrF, wristW / 10)
  const slitX = -sim.slit[0]                                 // Simon 왼쪽(뒤) 커스프 → 우리 +x
  const sleeve = {
    capF: capFdrawn, capB: capBdrawn,
    sideB: [L(biR, wrB)], hem: hemDrawn, sideF: [L(wrF, biL)],
    top: capTop, biL, biR, wrF, wrB,
    marks: {
      pleats: sim.pleatLines.map((x) => ({ at: [-x, hemY], width: drape / Math.max(1, pleats), len: 0.15 * stw })),
      slit: { from: [slitX, sim.slit[1]], to: [slitX, sim.slit[1] - m.sleevePlacket] },
    },
  }
  // 칼집: 앞 = 앞 진동 피치(겨드랑이→피치 길이), 뒤 ●● = 요크선(겨드랑이→요크 분리점 길이) [library sleeve notches · simon back.mjs backArmholeToArmholePitch]
  const frontToPitch = pathLen(arm.front.slice(0, 2))
  const notchF = pathLen(capFdrawn) - frontToPitch      // 캐노니컬(윗점 → 겨드랑이) 기준 거리
  const notchB = pathLen(capBdrawn) - backArmBodyLen

  // ---------- S9 커프·트임 덧단 [simon shared.mjs draftBarrelCuff · cuff-barrel-* · sleeveplacket-*] ----------
  const cuff = cuffGeom(cuffLen, m.cuffHeight, opt.cuffStyle || 'angled', m.cuff / (1 + FIXED.cuffEase))
  const wrist = m.cuff / (1 + FIXED.cuffEase)
  const plk = placketGeom(wrist * FIXED.sleevePlacketWidth, m.sleevePlacket)

  // ---------- S10 칼라 스탠드 [simon collarstand.mjs] — 길이 목표 = 그려진 넥라인(공식값 대신) ----------
  const stand = standGeom(neckLen, m.standHeight, m.placketWidth, m.buttonPlacket)
  // ---------- S11 칼라 깃 [simon collar.mjs] ----------
  const Lk = (neckLen * (1 + FIXED.collarEase - FIXED.collarGap)) / (1 + FIXED.collarEase)
  let flare = FIXED.collarFlare, collar = collarGeom(Lk, m.collarHeight, flare, m.collarAngle)
  if (m.collarPoint != null) {
    const r = secant((f) => collarGeom(Lk, m.collarHeight, f, m.collarAngle).point - m.collarPoint, 3.5, 4.5, { tol: 0.05, max: 16 })
    flare = r.x
    if (flare < 0 || flare > 10 || !Number.isFinite(flare)) {
      warn.push(`칼라 포인트 ${(m.collarPoint / 10).toFixed(1)}cm를 깃 벌어짐 0~10° 안에서 맞출 수 없습니다. 칼라 각도를 같이 바꿔 보세요`)
      flare = Math.max(0, Math.min(10, Number.isFinite(flare) ? flare : FIXED.collarFlare))
    }
    collar = collarGeom(Lk, m.collarHeight, flare, m.collarAngle)
  }

  return {
    warn, N, CB, CF, S, slope, neck: { front: frontNeck, back: backNeck, len: neckLen, cfY, iters: sol.iters },
    arm, A, side, hipsY, waistY, yY, split, pleatFold, dxB, eR, eL, buttonYs, buttons, spacing,
    frontR, frontL: frontLHalf, back, yoke,
    lens: { frontArm: frontArmLen, backArm: backArmLen, yokeArm: yokeArmLen, backArmBody: backArmBodyLen, capTarget, capTotal, capEase: capEaseTotal },
    sleeve, capH, capHc: capSol.Hc, capTrueHandle: cap.trueHandle ?? null, Bi, wristW, drape, pleats, hemY, notchF, notchB, cuffLen, cuff, plk, stand, collar, flare, Lk,
    dropMm: (m.shoulder - m.bodyShoulder) / 2,
  }
}

// ---- 앞 단추 배치 [detail-01 S9 · 12/2 사용자 결정] — y는 앞목(밴드 아래 끝) 기준 mm ----
// 간격이 79~89mm 밖이면 범위 끝으로 붙이고(clamp), 마지막 단추 ↔ 밑단이 여유값과 달라진다 → 맞는 단추 수를 문장으로 제안
export function buttonLayout(plkLen, n) {
  const first = FIXED.firstButtonFromBandMm, hem = FIXED.lastButtonToHemMm, [lo, hi] = FIXED.buttonSpacingMm
  const avail = plkLen - first - hem
  const raw = n > 1 ? avail / (n - 1) : 0
  const spacing = n > 1 ? Math.min(hi, Math.max(lo, raw)) : 0
  const ys = Array.from({ length: n }, (_, i) => first + spacing * i)
  const lastToHem = plkLen - ys.at(-1)
  const clamped = n > 1 && (raw < lo - 1e-6 || raw > hi + 1e-6)
  let suggest = null, sentence = null
  if (clamped) {
    // 단추 수 후보 4~12(LIMITS.buttons). 범위 안에 드는 수 중 지금과 가장 가까운 것, 없으면 간격이 범위에 가장 가까운 수
    const K = Array.from({ length: 9 }, (_, i) => i + 4), off = (k) => { const r = avail / (k - 1); return r < lo ? lo - r : r > hi ? r - hi : 0 }
    const fits = K.filter((k) => off(k) === 0)
    suggest = fits.length ? fits.reduce((a, b) => (Math.abs(b - n) < Math.abs(a - n) ? b : a)) : K.reduce((a, b) => (off(b) < off(a) ? b : a))
    const cm = (v) => (v / 10).toFixed(1)
    sentence = `단추 ${n}개는 간격이 ${cm(raw)}cm로 공개 기준 7.9~8.9cm 밖이라 ${cm(spacing)}cm로 맞췄습니다(마지막 단추 ↔ 밑단 ${cm(lastToHem)}cm).` +
      (fits.length ? ` 이 기장에는 단추 ${suggest}개가 맞습니다.` : ` 4~12개 중 맞는 수가 없습니다. 단추 ${suggest}개(간격 ${cm(avail / (suggest - 1))}cm)가 가장 가깝고, 기장을 바꾸면 맞출 수 있습니다.`)
  }
  return { first, ys, spacing, raw, lastToHem, clamped, suggest, sentence }
}
/** 단춧구멍 길이 = 지름 + 약 3mm(납작 단추, 두께 몫) [detail-01 S17·S18]. 18L = 11.4mm → 14.4mm */
export function buttonSpec(ligne = FIXED.buttonLigne) {
  const diaMm = Math.round(ligne * FIXED.ligneMm * 10) / 10
  return { ligne, diaMm, holeLenMm: Math.round((diaMm + FIXED.buttonholeEaseMm) * 10) / 10 }
}

// ---- 소매산 [library sleeve draftSleevecap] — Simon 좌표(소매통 선 y = 0, 위 = −y, 앞 = +x)에서 만들고 x를 뒤집어 돌려준다 ----
// κ: 사분면 오프셋·스프레드의 기준 길이 baseOffset = 몸 위팔 × (1 + 15%). 우리는 소매통(옷)만 알아서 baseOffset = 소매통 / κ.
//    Simon은 소매산을 맞추며 소매통을 sleeveWidthGuarantee 90% + 10% × factor로 넓힌다 → 결과 소매통 / baseOffset = 0.9 + 0.1 f.
//    FreeSewing 남성 36~44 + designer-m 실행값 1.101~1.129 [가정: Simon 결과 회귀, test/shirt.mjs T3에서 확인]
export const CAP_KAPPA = 1.11
// [튜닝] 겨드랑이 트루잉 손잡이 = 현 × k. 큰 값부터 시도해 소매산 물결(G8·V7 꺾임 수)이 트루잉 전보다 늘지 않는 가장 긴 값을 쓴다.
// 표준 M: 0.05~0.25는 물결 ≤2·V1 각 181.1~184.4°, 1/3 이상은 물결 4회. 소매통이 아주 넓거나 좁으면 짧은 손잡이만 통과(12/2 갈래 X 측정)
export const CAP_TRUE_HANDLES = [0.25, 0.2, 0.15, 0.1, 0.06, 0.03]
function simonCap(Bi, Hc, B, taper = null) {
  const O = FIXED, cc = [0, -Hc], bR = [Bi, 0], bL = [-Bi, 0]
  const backPitch = [-Bi * 0.6, -Hc * 0.33], frontPitch = [Bi * 0.55, -Hc * 0.33] // sleevecapBack/FrontFactorX·Y
  const q1b = frac(frontPitch, bR, 0.5), q2b = frac(frontPitch, cc, 0.5), q3b = frac(backPitch, cc, 0.5), q4b = frac(backPitch, bL, 0.5)
  const q1 = shift(q1b, angle(bR, frontPitch) + 90, B * 0.017)  // sleevecapQ1Offset 1.7%
  const q2 = shift(q2b, angle(cc, frontPitch) + 90, B * 0.035)  // Q2 3.5%
  const q3 = shift(q3b, angle(cc, backPitch) - 90, B * 0.025)   // Q3 2.5%
  const q4 = shift(q4b, angle(bL, backPitch) - 90, B * 0.01)    // Q4 1%
  const a1 = angle(frontPitch, bR), a2 = angle(cc, frontPitch), a3 = angle(backPitch, cc), a4 = angle(bL, backPitch)
  const q1c1 = shift(q1, a1, B * 0.10), q1c2 = shift(q1, a1, -B * 0.15) // Spread1/2 10·15%
  const q2c1 = shift(q2, a2, B * 0.15), q2c2 = shift(q2, a2, -B * 0.10)
  const q3c1 = shift(q3, a3, B * 0.10), q3c2 = shift(q3, a3, -B * 0.08)
  const q4c1 = shift(q4, a4, B * 0.07), q4c2 = shift(q4, a4, -B * 0.063)
  const segs = [C(bR, bR, q1c1, q1), C(q1, q1c2, q2c1, q2), C(q2, q2c2, q3c1, q3), C(q3, q3c2, q4c1, q4), C(q4, q4c2, bL, bL)]
  // 맨 위(y 최소) — 소매산 높이 = 소매통 선 − 맨 위 [library sleeve sleevecapHeight·sleeveTip]
  const topOf = () => { let top = 0; for (const s of segs) for (let k = 0; k <= 32; k++) { const y = bezPt(s, k / 32)[1]; if (y < top) top = y } return top }
  let height = -topOf()
  // [pt-shirt] 겨드랑이 트루잉(S16 · G4 sleeveUnderarm, 티셔츠 capSide와 같은 규칙): library 소매산은 양 끝 제어점이 끝점 자신(길이 0 손잡이)이라
  // 접선이 다음 제어점 쪽(수평에서 약 20° 위)으로 출발하고, 소매 옆선은 소매단으로 약 8° 좁아져 꿰매면 겨드랑이에서 약 24° 꺾인다(Simon 4.10.2 원본도 203.6°, build-1126-log 갈래 2 ①).
  // → 양 끝 접선을 소매 옆선에 직각으로 둔다. 손잡이 길이 = 끝점↔이웃 사분점 현 × CAP_TRUE_HANDLE. 소매산 길이(이즈)는 바깥 secant가 같은 목표로 다시 맞춘다
  if (taper) {
    const trueEnd = (b, wx, q, sx, k) => { // b: 겨드랑이(소매통 선), wx: 같은 쪽 소매단 x, q: 이웃 사분점, sx: 바깥 방향 부호(앞 +1, 뒤 −1)
      const dx = wx - b[0], dy = taper.hemY - height, l = Math.hypot(dx, dy) // 옆선 b → 소매단(아래 = +y)
      let n = [-dy / l, dx / l]; if (n[0] * sx > 0) n = [-n[0], -n[1]]       // 옆선에 직각, 소매 안쪽(중심) 방향
      const len = Math.hypot(q[0] - b[0], q[1] - b[1]) * k
      return [b[0] + n[0] * len, b[1] + n[1] * len]
    }
    const base = capWiggles(segs), c0 = segs[0].p[1], c4 = segs[4].p[2]
    let used = null
    for (const k of CAP_TRUE_HANDLES) {
      segs[0].p[1] = trueEnd(bR, taper.wrFrontX, q1, +1, k)
      segs[4].p[2] = trueEnd(bL, taper.wrBackX, q4, -1, k)
      if (capWiggles(segs) <= base) { used = k; break }
    }
    if (used == null) { segs[0].p[1] = c0; segs[4].p[2] = c4 } // 어느 길이로도 물결이 늘면 트루잉하지 않는다(G4·V1 각도 검사가 알린다)
    height = -topOf()
    return { segs: mapSegs(segs, (p) => [-p[0], p[1] + height]), height, trueHandle: used }
  }
  // 우리 좌표로: x 뒤집기(앞 = −x), y를 맨 위 = 0으로 → 소매통 선 y = height
  const ours = mapSegs(segs, (p) => [-p[0], p[1] + height])
  return { segs: ours, height }
}
const bezPt = (s, t) => { const [p0, p1, p2, p3] = s.p, u = 1 - t; return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]] }
// 소매산 꺾임 수 = validate.mjs wiggles와 같은 방식(약 3mm 간격 점, 외적 |cr| < 0.02 무시, 부호 바뀜 수)
function capWiggles(segs) {
  const pts = []
  for (const s of segs) { const [p0, p1, p2, p3] = s.p, n = Math.max(2, Math.ceil((dist(p0, p1) + dist(p1, p2) + dist(p2, p3)) / 3)); if (!(n <= 2e5)) throw new Error('소매산 곡선이 600m를 넘어 그릴 수 없습니다'); for (let k = pts.length ? 1 : 0; k <= n; k++) pts.push(bezPt(s, k / n)) }
  let last = 0, flips = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1], cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
    if (Math.abs(cr) < 0.02) continue
    const sg = Math.sign(cr); if (last && sg !== last) flips++; last = sg
  }
  return flips
}

// ---- 소매단(커스프·플리트) [simon sleeve.mjs 99~150, 200~205] — Simon 좌표(앞 = +x), y = 소매 위에서 아래로 ----
function simonSleeveHem(width, hemY, drape, pleats) {
  const P = {}
  P.wristRight = [width / 2, hemY]; P.wristLeft = [-width / 2, hemY]
  P.cuffMid = [0, hemY]
  P.cuffLeftMid = frac(P.cuffMid, P.wristLeft, 0.5); P.cuffRightMid = frac(P.cuffMid, P.wristRight, 0.5)
  P.cuffLeftCusp = shift(P.cuffLeftMid, 90, width / 50); P.cuffRightCusp = shift(P.cuffRightMid, -90, width / 50)
  P.cuffLeftCuspCp1 = shift(P.cuffLeftCusp, 180, width / 10); P.cuffLeftCuspCp2 = shift(P.cuffLeftCusp, 0, width / 10)
  P.cuffRightCuspCp1 = shift(P.cuffRightCusp, 180, width / 10); P.cuffRightCuspCp2 = shift(P.cuffRightCusp, 0, width / 10)
  const sx = (id, d) => { P[id] = [P[id][0] + d, P[id][1]] }
  const pleatLines = []
  if (drape > 0) {
    const R = ['cuffRightCuspCp1', 'cuffRightCusp', 'cuffRightCuspCp2', 'wristRight', 'cuffRightMid'], Lf = ['cuffLeftCuspCp1', 'cuffLeftCusp', 'cuffLeftCuspCp2', 'wristLeft']
    for (const id of R) sx(id, drape / (2 * pleats))
    for (const id of Lf) sx(id, -drape / (2 * pleats))
    P.cuffPleat1Fold = [drape / (2 * pleats), hemY]; P.cuffPleat1Edge = [drape / pleats, hemY]
    pleatLines.push(0, P.cuffPleat1Fold[0], P.cuffPleat1Edge[0])
    if (pleats === 2) {
      const more = ['cuffRightCuspCp2', 'wristRight']
      for (const id of [...R, ...Lf]) sx(id, more.includes(id) ? drape / 4 : -drape / 4)
      P.cuffPleat2Fold = [P.cuffRightCusp[0] + drape / 4, P.cuffRightCusp[1]]; P.cuffPleat2Edge = [P.cuffRightCusp[0] + drape / 2, P.cuffRightCusp[1]]
      pleatLines.push(P.cuffRightCusp[0], P.cuffPleat2Fold[0], P.cuffPleat2Edge[0])
    }
  }
  // 소매단 경로: 뒤(왼쪽) 모서리 → 앞(오른쪽) 모서리 [simon sleeve.mjs cuffBase]
  const hem = [C(P.wristLeft, P.wristLeft, P.cuffLeftCuspCp1, P.cuffLeftCusp), C(P.cuffLeftCusp, P.cuffLeftCuspCp2, P.cuffMid, P.cuffMid)]
  let cur = P.cuffMid
  if (pleats > 0) { hem.push(L(P.cuffMid, P.cuffPleat1Edge)); cur = P.cuffPleat1Edge }
  hem.push(C(cur, cur, P.cuffRightCuspCp1, P.cuffRightCusp)); cur = P.cuffRightCusp
  if (pleats === 2) { hem.push(L(P.cuffRightCusp, P.cuffPleat2Edge)); cur = P.cuffPleat2Edge }
  hem.push(C(cur, P.cuffRightCuspCp2, P.wristRight, P.wristRight))
  return { hem, wristLeft: P.wristLeft, wristRight: P.wristRight, slit: P.cuffLeftCusp, pleatLines }
}
/** 소매단 양 끝 제어점을 옆선에 직각 방향으로 */
function trueHemEnds(hem, bB, wB, bF, wF, len) {
  const perp = (b, w, toward) => { const d = [w[0] - b[0], w[1] - b[1]], l = Math.hypot(...d); let n = [-d[1] / l, d[0] / l]; if (n[0] * toward < 0) n = [-n[0], -n[1]]; return n }
  const first = hem[0], last = hem[hem.length - 1]
  const nB = perp(bB, wB, -1), nF = perp(bF, wF, +1)
  if (first.t === 'C') first.p[1] = [first.p[0][0] + nB[0] * len, first.p[0][1] + nB[1] * len]
  if (last.t === 'C') last.p[2] = [last.p[3][0] + nF[0] * len, last.p[3][1] + nF[1] * len]
}

// ---- 커프 [simon shared.mjs draftBarrelCuff, cuff-barrel-angled/rounded/straight] ----
// 좌표: 왼쪽 위 (0,0), 위 = 바깥 가장자리(모서리 모양), 아래 = 소매에 다는 변
const KAPPA = 0.5522847498
export function cuffGeom(Lc, Hc, style, wrist) {
  const r = Hc / 3
  const TL = [0, 0], TR = [Lc, 0], BR = [Lc, Hc], BL = [0, Hc]
  let outer, endA, endB
  if (style === 'straight') { outer = [L(TL, TR)]; endB = [L(TR, BR)]; endA = [L(BL, TL)] } else if (style === 'rounded') {
    const k = r * KAPPA
    const la = [0, r], lt = [r, 0], rt = [Lc - r, 0], rb = [Lc, r]
    outer = [C(la, [0, r - k], [r - k, 0], lt), L(lt, rt), C(rt, [Lc - r + k, 0], [Lc, r - k], rb)]
    endB = [L(rb, BR)]; endA = [L(BL, la)]
  } else { // angled: 바깥 두 모서리를 높이/3씩 잘라냄
    const la = [0, r], lt = [r, 0], rt = [Lc - r, 0], rb = [Lc, r]
    outer = [L(la, lt), L(lt, rt), L(rt, rb)]
    endB = [L(rb, BR)]; endA = [L(BL, la)]
  }
  const attach = [L(BR, BL)]
  const margin = wrist * FIXED.cuffOverlap               // [simon shared.mjs decorateBarrelCuff] 단추 여밈 = 손목 × 15%
  const marks = { buttons: [{ x: Lc - margin / 2, y: Hc / 2 }, { x: Lc - margin / 2 - margin, y: Hc / 2 }], buttonholes: [{ x: margin / 2, y: Hc / 2, len: buttonSpec().holeLenMm, angle: 0 }] }
  return { outer, endB, attach, endA, Lc, Hc, marks, margin }
}
// ---- 소매 트임 덧단 [simon sleeveplacket-overlap · underlap] — 시접 없이 그대로 재단 ----
function placketGeom(w, len) {
  const P = (x, y) => [x, y]
  // 큰 덧단(overlap): 좌표 midLeft = (0,0), 길이 방향 +x
  const topLeft = P(0, -(w / 2 + w / 2 - 1.5)), topRight = P(len + w * 1.25 + w * 0.5, topLeft[1])
  const fold2RightY = w / 2, cutRight = P(topRight[0], fold2RightY + (w / 2 - 1.5))
  const zig = P(cutRight[0] - w * 0.6, cutRight[1])
  const fold3RightY = w * 1.5, cutLeft = P(len, fold3RightY - (w * 0.1 + 1.5))
  const bottomLeftY = w / 2 + (w * 1.5 - 1.5)
  const bottomRight = P(topRight[0], bottomLeftY)
  const zag = P(bottomRight[0] - w, cutLeft[1])
  const cutBottom = P(len, bottomLeftY), bottomLeft = P(0, bottomLeftY)
  const overPts = [topLeft, topRight, cutRight, zig, zag, cutLeft, cutBottom, bottomLeft]
  // 작은 덧단(underlap): 폭 = min(w/2, 10)
  const u = Math.min(w / 2, 10)
  const underPts = [P(0, -(u * 2 - 1.5)), P(len, -(u * 2 - 1.5)), P(len, u * 2 - 1.5), P(0, u * 2 - 1.5)]
  return { w, len, over: overPts, under: underPts }
}

// ---- 칼라 스탠드 [simon collarstand.mjs draft(tweak)] ----
// target: 아래 변 CF~CF 길이(= 그려진 넥라인). ph = 단춧구멍 쪽 덧단 폭(오른쪽 연장 ph/2), bp = 단추 쪽(왼쪽 bp/2) — 비대칭
export function standGeom(target, width, ph, bp) {
  const O = FIXED
  const draft = (length) => {
    const P = {}
    const half = length / 2, bend = -O.collarStandBend, curve = O.collarStandCurve - O.collarStandBend, hinge = 90 + (bend + curve) / 2
    P.center = [0, 0]; P.hinge = shift(P.center, bend, half * 0.7); P.rightCf = shift(P.hinge, curve, half * 0.3)
    P.topMid = shift(P.center, 90, width / 2); P.bottomMid = [P.topMid[0], -P.topMid[1]]
    P.rightTopHinge = shift(P.hinge, hinge, width / 2); P.rightBottomHinge = shift(P.hinge, 180 + hinge, width / 2)
    P.rightTopCf = shift(P.rightCf, curve + 90, width / 2); P.rightBottomCf = shift(P.rightCf, curve - 90, width / 2)
    P.rightBottomEdge = shift(P.rightBottomCf, curve, ph / 2)
    P.bottomMidCp2 = shift(P.bottomMid, 0, half * 0.2)
    P.rightBottomHingeCp1 = shift(P.rightBottomHinge, 90 + hinge, half * 0.2)
    P.rightBottomHingeCp2 = shift(P.rightBottomHinge, hinge - 90, half * 0.1)
    P.rightBottomCfCp1 = shift(P.rightBottomCf, 180 + curve, half * 0.1)
    P.rightBottomEdgeCp2 = rotate(P.rightBottomCf, -90, P.rightBottomEdge)
    P.rightTopCfCp1 = shift(P.rightTopCf, curve, ph / 2)
    P.topMidCp1 = shift(P.topMid, 0, half * 0.2)
    P.rightTopHingeCp2 = shift(P.rightTopHinge, 90 + hinge, half * 0.2)
    P.rightTopHingeCp1 = shift(P.rightTopHinge, hinge - 90, half * 0.1)
    P.rightTopCfCp2 = shift(P.rightTopCf, 180 + curve, ph / 2)
    P.leftCf = flipX(P.rightCf); P.topMidCp2 = flipX(P.topMidCp1)
    P.leftTopHingeCp1 = flipX(P.rightTopHingeCp2); P.leftTopHinge = flipX(P.rightTopHinge); P.leftTopHingeCp2 = flipX(P.rightTopHingeCp1)
    P.leftTopCfCp1 = flipX(P.rightTopCfCp2); P.leftTopCf = flipX(P.rightTopCf); P.leftBottomCf = flipX(P.rightBottomCf)
    P.leftBottomEdge = shift(P.leftBottomCf, bend + 180, bp / 2)
    P.leftTopCfCp2 = shift(P.leftTopCf, bend + 180, bp / 2)
    P.leftBottomEdgeCp1 = rotate(P.leftBottomCf, 90, P.leftBottomEdge)
    P.leftBottomCfCp2 = flipX(P.rightBottomCfCp1); P.leftBottomHingeCp1 = flipX(P.rightBottomHingeCp2)
    P.leftBottomHinge = flipX(P.rightBottomHinge); P.leftBottomHingeCp2 = flipX(P.rightBottomHingeCp1); P.bottomMidCp1 = flipX(P.bottomMidCp2)
    const halfLen = pathLen([C(P.leftBottomCf, P.leftBottomCfCp2, P.leftBottomHingeCp1, P.leftBottomHinge), C(P.leftBottomHinge, P.leftBottomHingeCp2, P.bottomMidCp1, P.bottomMid)])
    return { P, cfLen: 2 * halfLen }
  }
  // 아래 변 CF~CF가 목표와 같아질 때까지 [simon collarstand.mjs tweak 반복(1mm·20회)] → 우리는 할선법 0.2mm
  const r = secant((len) => draft(len).cfLen - target, target, target * 1.01, { tol: 0.2, max: 20 })
  const { P, cfLen } = draft(r.x)
  // Simon 경로(바닥 가운데 → 오른쪽 → 위 → 왼쪽, 화면 반시계)를 뒤집어 시계 방향으로: 오른쪽 아래 끝 → 아래 변 → 왼쪽 끝 → 위 변 → 오른쪽 끝
  const neck = [L(P.rightBottomEdge, P.rightBottomCf), C(P.rightBottomCf, P.rightBottomCfCp1, P.rightBottomHingeCp2, P.rightBottomHinge), C(P.rightBottomHinge, P.rightBottomHingeCp1, P.bottomMidCp2, P.bottomMid),
    C(P.bottomMid, P.bottomMidCp1, P.leftBottomHingeCp2, P.leftBottomHinge), C(P.leftBottomHinge, P.leftBottomHingeCp1, P.leftBottomCfCp2, P.leftBottomCf), L(P.leftBottomCf, P.leftBottomEdge)]
  const endL = [C(P.leftBottomEdge, P.leftBottomEdgeCp1, P.leftTopCfCp2, P.leftTopCf)]
  const top = [C(P.leftTopCf, P.leftTopCfCp1, P.leftTopHingeCp2, P.leftTopHinge), C(P.leftTopHinge, P.leftTopHingeCp1, P.topMidCp2, P.topMid), C(P.topMid, P.topMidCp1, P.rightTopHingeCp2, P.rightTopHinge), C(P.rightTopHinge, P.rightTopHingeCp1, P.rightTopCfCp2, P.rightTopCf)]
  const endR = [C(P.rightTopCf, P.rightTopCfCp1, P.rightBottomEdgeCp2, P.rightBottomEdge)]
  return { neck, endL, top, endR, P, cfLen, length: r.x, iters: r.iters, width }
}

// ---- 칼라 깃 [simon collar.mjs draft(tweak)] ----
export function collarGeom(target, width, flare, collarAngle) {
  const O = FIXED
  const draft = (length) => {
    const P = {}
    P.topMid = [0, 0]; P.bottomMid = [0, width]
    P.bottomMidCp1 = shift(P.bottomMid, 0, length * 0.35)
    P.rightBottomEdge = [length / 2, width + length * O.collarBend]   // 아래 변 끝을 길이 × 3.5% 내림
    P.rightTopHinge = shift(P.topMid, 0, length * 0.25)
    const dirT = shift(P.rightTopHinge, flare, 10), dirB = shift(P.rightBottomEdge, collarAngle, 10)
    P.rightTopEdge = beams(P.rightTopHinge, dirT, P.rightBottomEdge, dirB) // 깃 끝 = flare 선 ∩ collarAngle 선
    P.rightTopHingeCp1 = shift(P.rightTopHinge, 0, length * 0.1)
    P.leftTopHinge = flipX(P.rightTopHinge); P.bottomMidCp2 = flipX(P.bottomMidCp1); P.leftTopHingeCp2 = flipX(P.rightTopHingeCp1)
    P.leftTopEdge = flipX(P.rightTopEdge); P.leftBottomEdge = flipX(P.rightBottomEdge)
    const halfLen = pathLen([C(P.leftBottomEdge, P.leftBottomEdge, P.bottomMidCp2, P.bottomMid)])
    return { P, len: 2 * halfLen }
  }
  const r = secant((len) => draft(len).len - target, target, target * 1.01, { tol: 0.2, max: 20 })
  const { P, len } = draft(r.x)
  // 시계 방향: 오른쪽 아래 끝 → 아래 변(붙는 변) → 왼쪽 끝 → 위 변(바깥) → 오른쪽 끝
  const attach = [C(P.rightBottomEdge, P.rightBottomEdge, P.bottomMidCp1, P.bottomMid), C(P.bottomMid, P.bottomMidCp2, P.leftBottomEdge, P.leftBottomEdge)]
  const pointL = [L(P.leftBottomEdge, P.leftTopEdge)]
  const outer = [C(P.leftTopEdge, P.leftTopEdge, P.leftTopHingeCp2, P.leftTopHinge), L(P.leftTopHinge, P.topMid), L(P.topMid, P.rightTopHinge), C(P.rightTopHinge, P.rightTopHingeCp1, P.rightTopEdge, P.rightTopEdge)]
  const pointR = [L(P.rightTopEdge, P.rightBottomEdge)]
  // 안깃 선: 위 변을 폭 × roll만큼 안쪽 [simon collar.mjs underCollar]
  const uc = width * O.collarRoll
  const dn = (p) => [p[0], p[1] + uc]
  const under = [C(P.rightTopEdge, P.rightTopEdge, dn(P.rightTopHingeCp1), dn(P.rightTopHinge)), L(dn(P.rightTopHinge), dn(P.leftTopHinge)), C(dn(P.leftTopHinge), dn(P.leftTopHingeCp2), P.leftTopEdge, P.leftTopEdge)]
  return { attach, pointL, outer, pointR, under, P, len, point: dist(P.rightBottomEdge, P.rightTopEdge), width }
}
export { splitBez, flipSegs, bezLen }
