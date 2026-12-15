// 셔츠 독립 측정기 (docs/shirt-v1.md 5절 V2·6-5). 티셔츠 측정기(pom.mjs)의 윤곽·꼭짓점 도구를 쓰고, 셔츠 조각 구조만 여기서 읽는다.
// (엔진 v2 공용 파일 pom.mjs를 다른 작업이 고치는 중이라 셔츠 부분은 이 파일로 분리 — 2026-11-26)
import { contour, corners, kinks, xsAtY, ysAtX, bodyLandmarks, sleeveLandmarks } from './pom.mjs'
const hyp = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])
const IN = 25.4
const idxNear = (P, p) => { let bi = 0, bd = 1e9; for (let i = 0; i < P.length; i++) { const d = hyp(P[i], p); if (d < bd) { bd = d; bi = i } } return bi }
function arc(P, i, j, dir) { let L = 0, k = i; const n = P.length; while (k !== j) { const q = (k + dir + n) % n; L += hyp(P[k], P[q]); k = q } return L }
const outward = (P, i) => { const n = P.length; return P[(i + 4) % n][0] > P[(i - 4 + n) % n][0] ? 1 : -1 }
function cornersFrom(C, cs, i0, dir, count) {
  const n = C.pts.length
  const key = (c) => ((c.i - i0) * dir + n * 2) % n
  return cs.filter((c) => key(c) > 2).sort((a, b) => key(a) - key(b)).slice(0, count)
}
// 조각 윤곽(outline)과 패턴에 인쇄되는 표시(marks.cf: 스탠드 앞중심 표시)만 읽는다. 엔진 measuredFromShirt·변 이름·제어점 이름을 쓰지 않는다.
// 앞판 두 장은 공통 좌표(앞중심 x = 0, HPS y = 0)에 그려져 있어 그대로 겹치면 "단추를 잠근" 상태가 된다(셔츠를 평평하게 놓고 재는 POM과 같은 자세).
const mirrorPiece = (pc) => ({ ...pc, outline: [...pc.outline].reverse().map((n, i, a) => {
  // 거울 + 방향 뒤집기: 노드 i의 제어점은 원래 노드 i+1(다음 노드로 들어오는 곡선)의 것을 뒤집어 쓴다
  const next = a[(i - 1 + a.length) % a.length]
  const out = { x: -n.x, y: n.y }
  if (next.cp1) { out.cp1 = { x: -next.cp2.x, y: next.cp2.y }; out.cp2 = { x: -next.cp1.x, y: next.cp1.y } }
  return out
}) })
/** 윤곽 위 두 점 사이 짧은 쪽 호 길이 */
function shortArc(P, a, b) {
  const i = idxNear(P, a), j = idxNear(P, b)
  return Math.min(arc(P, i, j, 1), arc(P, i, j, -1))
}
/** 뒤판(요크 아래, 골선): 분리점(위 오른쪽 모서리)·겨드랑이·밑단 끝 */
function backLandmarks(piece) {
  const C = contour(piece), P = C.pts, cs = kinks(piece, C)
  const top = cs.filter((c) => c.p[0] > 1).reduce((m, c) => (c.p[1] < m.p[1] - 0.5 || (Math.abs(c.p[1] - m.p[1]) <= 0.5 && c.p[0] > m.p[0]) ? c : m))
  const dir = P[(top.i + 4) % P.length][1] > P[(top.i - 4 + P.length) % P.length][1] ? 1 : -1 // 아래로 내려가는 쪽
  const [A, H] = cornersFrom(C, cs, top.i, dir, 2)
  return { C, P, Y: top.p, A: A.p, H: H.p, iY: top.i, iA: A.i, iH: H.i, dir }
}
/** 요크(골선): 목옆점·어깨끝·분리점 */
function yokeLandmarks(piece) {
  const C = contour(piece), P = C.pts, cs = kinks(piece, C)
  const right = P.map((p, i) => ({ p, i })).filter((o) => o.p[0] > 1)
  const top = right.reduce((m, o) => (o.p[1] < m.p[1] ? o : m))
  const N = cs.reduce((m, c) => (hyp(c.p, top.p) < hyp(m.p, top.p) ? c : m), cs[0])
  const dir = outward(P, N.i)
  const [S, Y] = cornersFrom(C, cs, N.i, dir, 2)
  const cb = ysAtX(P, 0)
  return { C, P, N: N.p, S: S.p, Y: Y.p, iN: N.i, iS: S.i, iY: Y.i, cbNeck: Math.min(...cb), cbBottom: Math.max(...cb) }
}
const bboxPts = (P) => ({ x0: Math.min(...P.map((p) => p[0])), x1: Math.max(...P.map((p) => p[0])), y0: Math.min(...P.map((p) => p[1])), y1: Math.max(...P.map((p) => p[1])) })

export const SHIRT_ROLES = { frontR: 'frontR', frontL: 'frontL', back: 'back', yoke: 'yoke', sleeve: 'sleeveR', cuff: 'cuffR', stand: 'collarStand', collar: 'collar' }
/** 셔츠 한 벌 POM 독립 측정 (mm) */
export function measureShirtPom(g, roles = SHIRT_ROLES) {
  const get = (id) => g.pieces.find((p) => p.id === id)
  const FR = bodyLandmarks(get(roles.frontR)), FL = bodyLandmarks(mirrorPiece(get(roles.frontL)))
  const B = backLandmarks(get(roles.back)), Y = yokeLandmarks(get(roles.yoke))
  const SL = sleeveLandmarks(get(roles.sleeve))
  const half = (P, y) => Math.max(...xsAtY(P, y).filter((x) => x > 0))
  const sideMin = (P, iA, iH, dir) => { let k = iA, m = Infinity; const n = P.length; while (k !== iH) { m = Math.min(m, P[k][0]); k = (k + dir + n) % n } return m }
  // 가슴: 앞(오른 앞판 옆선 + 왼 앞판 옆선)/2 + 뒤 반폭
  const yA = FR.A[1]
  const chestAt = (y) => (half(FR.P, y) + half(FL.P, y)) / 2 + half(B.P, y)
  const frontWaist = (sideMin(FR.P, idxNear(FR.P, FR.A), idxNear(FR.P, FR.H), FR.dir) + sideMin(FL.P, idxNear(FL.P, FL.A), idxNear(FL.P, FL.H), FL.dir)) / 2
  const backWaist = sideMin(B.P, B.iA, B.iH, B.dir)
  // 소매: 맨 위·겨드랑이·소매단 끝, 길이 = 맨 위 → 소매단 가운데 + 커프 높이
  const uaY = Math.max(SL.UB[1], SL.UF[1])
  const bic1 = xsAtY(SL.P, uaY + IN)
  const midX = (SL.OB[0] + SL.OF[0]) / 2
  const hemMid = Math.max(...ysAtX(SL.P, midX))
  const cuffBB = bboxPts(contour(get(roles.cuff)).pts)
  const cuffH = cuffBB.y1 - cuffBB.y0
  // 스탠드: 앞중심 표시(인쇄 표시) 사이 아래 변·위 변 호 길이의 평균 = 가운데 선(shirt-v1 2-1 칼라 정의)
  const st = get(roles.stand), stC = contour(st), stP = stC.pts
  const cfB = st.marks?.cf || [], cfT = st.marks?.cfTop || []
  const p2 = (o) => [o.x, o.y]
  const standBottom = cfB.length === 2 ? shortArc(stP, p2(cfB[0]), p2(cfB[1])) : null
  const standTop = cfT.length === 2 ? shortArc(stP, p2(cfT[0]), p2(cfT[1])) : null
  const standCb = ysAtX(stP, 0), collarCb = ysAtX(contour(get(roles.collar)).pts, 0)
  const co = contour(get(roles.collar)), cc = corners(co).sort((a, b) => b.p[0] - a.p[0]).slice(0, 2)
  const frontNeckArc = FR.neckHalfArc
  const yokeNeckArc = arc(Y.P, idxNear(Y.P, [0, Y.cbNeck]), Y.iN, outward(Y.P, idxNear(Y.P, [0, Y.cbNeck])))
  const armF = shortArc(FR.P, FR.S, FR.A), armYoke = shortArc(Y.P, Y.S, Y.Y), armBack = shortArc(B.P, B.Y, B.A)
  const capArc = Math.min(arc(SL.P, idxNear(SL.P, SL.UF), idxNear(SL.P, SL.UB), 1), arc(SL.P, idxNear(SL.P, SL.UF), idxNear(SL.P, SL.UB), -1))
  return {
    collar: standBottom != null && standTop != null ? (standBottom + standTop) / 2 : null, standBottomCf: standBottom, standTopCf: standTop,
    chestHalf1in: chestAt(yA + IN), chestHalfUnderarm: (FR.A[0] + FL.A[0]) / 2 + B.A[0],
    waistHalf: frontWaist + backWaist, hemHalf: (FR.H[0] + FL.H[0]) / 2 + B.H[0],
    length: Math.max(...ysAtX(B.P, 0)) - Y.N[1], lengthFront: FR.H[1] - FR.N[1],
    shoulder: 2 * Y.S[0], shoulderFront: 2 * FR.S[0], shoulderDrop: Y.S[1] - Y.N[1],
    shoulderSlopeDeg: (Math.atan2(Y.S[1] - Y.N[1], Y.S[0] - Y.N[0]) * 180) / Math.PI,
    armholeDepth: FR.A[1] - FR.N[1], armholeStraight: hyp(FR.S, FR.A),
    acrossFront: 2 * half(FR.P, FR.N[1] + 127),
    sleeveLength: hemMid - SL.top[1] + cuffH, sleevePieceLength: hemMid - SL.top[1],
    bicepsHalf: bic1.length >= 2 ? (Math.max(...bic1) - Math.min(...bic1)) / 2 : null, bicepsHalfUnderarm: (SL.UB[0] - SL.UF[0]) / 2,
    capHeight: uaY - SL.top[1], capLength: capArc, sleeveOpening: hyp(SL.OB, SL.OF),
    cuff: (cuffBB.x1 - cuffBB.x0) / 1.15, cuffLength: cuffBB.x1 - cuffBB.x0, cuffHeight: cuffH,
    yokeDepth: Y.cbBottom - Y.cbNeck, backNeckDepth: Y.cbNeck - Y.N[1], frontNeckDepth: FR.cfTop[1] - FR.N[1], neckWidth: 2 * FR.N[0],
    standHeight: standCb.length >= 2 ? Math.max(...standCb) - Math.min(...standCb) : null,
    collarHeight: collarCb.length >= 2 ? Math.max(...collarCb) - Math.min(...collarCb) : null,
    collarPoint: cc.length === 2 ? hyp(cc[0].p, cc[1].p) : null,
    placketWidth: 2 * Math.max(...get(roles.frontL).outline.map((o) => o.x)), buttonPlacket: -2 * Math.min(...get(roles.frontR).outline.map((o) => o.x)),
    cfNeckY: FR.cfTop[1], cfHemY: FR.cfBot[1],
    neckSeamCirc: 2 * (frontNeckArc + yokeNeckArc), armholeFront: armF, armholeBack: armYoke + armBack, armholeYoke: armYoke, armholeBackBody: armBack,
    _lm: { front: { N: FR.N, S: FR.S, A: FR.A, H: FR.H }, back: { Y: B.Y, A: B.A, H: B.H }, yoke: { N: Y.N, S: Y.S, Y: Y.Y }, sleeve: { top: SL.top, UB: SL.UB, UF: SL.UF, OB: SL.OB, OF: SL.OF } },
  }
}
/** 셔츠 POM 사전(shirt-v1 2-1): 정의 · 입력 키 · 근거 */
export const SHIRT_POM = {
  collar: { name: '칼라(목둘레)', def: '스탠드 가운데 선(아래 변·위 변 앞중심 표시 사이 평균)', input: 'collar', sources: ['S17', 'S18'] },
  chestHalf: { name: '가슴단면', def: '진동 아래 25.4mm에서 옆선 끝~끝(단추 잠금)', input: 'chestHalf', sources: ['S17', 'S18'] },
  waistHalf: { name: '허리단면', def: '옆선이 가장 좁은 곳 끝~끝', input: 'waistHalf', sources: ['S17'] },
  hemHalf: { name: '밑단단면', def: '밑단 끝~끝', input: 'hemHalf', sources: ['S17'] },
  length: { name: '총장', def: '뒤 HPS → 뒤 밑단', input: 'length', sources: ['S17', 'S18'] },
  shoulder: { name: '어깨너비', def: '요크 위 어깨끝 ↔ 어깨끝', input: 'shoulder', sources: ['S17', 'S18'] },
  sleeveLength: { name: '소매길이', def: '소매 맨 위(어깨 솔기) → 소매단 가운데 + 커프 높이', input: 'sleeveLength', sources: ['S17', 'S19'] },
  bicepsHalf: { name: '소매통단면', def: '겨드랑이 아래 25.4mm 폭', input: 'bicepsHalf', sources: ['S17'] },
  cuff: { name: '커프 둘레', def: '커프 길이 / 1.15(겹침 15% 제외)', input: 'cuff', sources: ['S17'] },
  cuffHeight: { name: '커프 높이', def: '커프 위아래', input: 'cuffHeight', sources: ['S17'] },
  yokeDepth: { name: '요크 높이', def: '뒷목 CB → 요크 솔기 CB', input: 'yokeDepth', sources: ['S17'] },
  standHeight: { name: '스탠드 높이', def: '뒤 중심 위아래', input: 'standHeight', sources: ['S17'] },
  collarHeight: { name: '깃 높이', def: '뒤 중심 위아래', input: 'collarHeight', sources: ['S17'] },
  collarPoint: { name: '칼라 포인트', def: '깃이 스탠드에 붙는 끝 → 깃 끝점', input: 'collarPoint', sources: ['S17'] },
  placketWidth: { name: '앞 덧단 폭', def: '단춧구멍 쪽 완성 덧단 = 앞중심 너머 연장 × 2', input: 'placketWidth', sources: ['S17'] },
  armholeDepth: { name: '진동 깊이', def: 'HPS 높이 → 겨드랑이', input: 'armholeDepth', sources: ['S17'] },
}
