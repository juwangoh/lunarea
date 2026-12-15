// 독립 측정기: 조각 윤곽(outline 노드)만 받아서 POM 정의대로 다시 잰다.
// 엔진의 점 이름·변 이름·measuredFrom을 쓰지 않는다(자기 참조 제거, accuracy-01 0절).
// 곡선 샘플링·꼭짓점 찾기·교차 계산도 여기서 따로 구현한다.
const hyp = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])
const IN = 25.4

/** outline 노드 → 1mm 간격으로 다시 고른 닫힌 폴리라인 */
export function contour(piece, step = 1) {
  const o = piece.outline, raw = []
  for (let i = 0; i < o.length; i++) {
    const a = o[i], b = o[(i + 1) % o.length]
    raw.push([a.x, a.y])
    if (b.cp1) {
      // 3차 베지어를 64조각으로 펴서 넣는다(엔진 bez()와 별개 구현: 드 카스텔조)
      for (let k = 1; k < 64; k++) raw.push(decasteljau([a.x, a.y], [b.cp1.x, b.cp1.y], [b.cp2.x, b.cp2.y], [b.x, b.y], k / 64))
    }
  }
  const nodes = o.map((n) => [n.x, n.y])
  // 같은 간격으로 다시 고르기
  const out = []
  let carry = 0
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i], b = raw[(i + 1) % raw.length], L = hyp(a, b)
    if (L < 1e-9) continue
    let t = carry
    while (t < L) { out.push([a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L]); t += step }
    carry = t - L
  }
  return { pts: out, nodes }
}
function decasteljau(p0, p1, p2, p3, t) {
  const L = (a, b) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
  const a = L(p0, p1), b = L(p1, p2), c = L(p2, p3), d = L(a, b), e = L(b, c)
  return L(d, e)
}

/** 꼭짓점: 앞뒤 k mm 방향이 thresh° 넘게 꺾이는 곳. 가까운 노드에 붙인다 */
export function corners(C, thresh = 30, k = 3) {
  const P = C.pts, n = P.length, turn = new Array(n).fill(0)
  for (let i = 0; i < n; i++) {
    const a = P[(i - k + n) % n], b = P[i], c = P[(i + k) % n]
    const u = [b[0] - a[0], b[1] - a[1]], v = [c[0] - b[0], c[1] - b[1]]
    const cr = u[0] * v[1] - u[1] * v[0], dt = u[0] * v[0] + u[1] * v[1]
    turn[i] = (Math.abs(Math.atan2(cr, dt)) * 180) / Math.PI
  }
  const out = []
  for (let i = 0; i < n; i++) {
    if (turn[i] < thresh) continue
    // 같은 꼭짓점에 몰린 샘플 중 가장 크게 꺾인 것
    let j = i, best = i
    while (j + 1 < n && turn[j + 1] >= thresh) { j++; if (turn[j] > turn[best]) best = j }
    let p = P[best]
    const nd = C.nodes.reduce((m, q) => (hyp(q, p) < hyp(m, p) ? q : m), C.nodes[0])
    if (hyp(nd, p) < 3) p = nd
    out.push({ i: best, p, turn: turn[best] })
    i = j
  }
  // 처음과 끝에 걸친 꼭짓점 합치기
  if (out.length > 1 && out[0].i < k && out[out.length - 1].i > n - k - 1) out.shift()
  return out
}

/** 꺾인 노드: 윤곽 노드의 들어오는·나가는 접선(제어점)이 thresh° 넘게 다른 곳. 윤곽만 읽는다.
 *  12/4 E 후속 6: 3mm 앞뒤로 재는 corners()는 휘어 들어오는 진동(셔츠 어깨 ≥ 55cm)에서 겨드랑이를 놓치거나(합쳐 30° 미만) 곡선 중간을 모서리로 세어, 겨드랑이·밑단 끝이 한 칸씩 밀렸다.
 *  곡선끼리 매끈하게 이어진 노드는 접선이 같고, 진짜 꼭짓점만 접선이 끊긴다 */
export function kinks(piece, C, thresh = 20) {
  const o = piece.outline, n = o.length, far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) > 1e-3, out = []
  for (let k = 0; k < n; k++) {
    const b = o[k], a = o[(k - 1 + n) % n], c = o[(k + 1) % n], i = [b.cp2, b.cp1, a].find((q) => q && far(q, b)), j = [c.cp1, c.cp2, c].find((q) => q && far(q, b))
    if (!i || !j) continue
    const u = [b.x - i.x, b.y - i.y], v = [j.x - b.x, j.y - b.y], turn = (Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * 180) / Math.PI
    if (turn >= thresh) out.push({ i: idxNear(C.pts, [b.x, b.y]), p: [b.x, b.y], turn })
  }
  return out
}

/** 수평선 y와 윤곽의 교점 x 목록 */
export function xsAtY(P, y) {
  const xs = []
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length]
    if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) xs.push(a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]))
  }
  return xs
}
export function ysAtX(P, x) {
  const ys = []
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length]
    if ((a[0] - x) * (b[0] - x) <= 0 && a[0] !== b[0]) ys.push(a[1] + ((x - a[0]) / (b[0] - a[0])) * (b[1] - a[1]))
  }
  return ys
}
const idxNear = (P, p) => { let bi = 0, bd = 1e9; for (let i = 0; i < P.length; i++) { const d = hyp(P[i], p); if (d < bd) { bd = d; bi = i } } return bi }
/** 윤곽을 따라 i → j 거리(dir +1/−1) */
function arc(P, i, j, dir) { let L = 0, k = i; const n = P.length; while (k !== j) { const q = (k + dir + n) % n; L += hyp(P[k], P[q]); k = q } return L }
/** 방향: 시작점에서 +x 쪽으로 나가는 쪽 */
const outward = (P, i) => { const n = P.length; return P[(i + 4) % n][0] > P[(i - 4 + n) % n][0] ? 1 : -1 }
/** i에서 dir 방향으로 만나는 꼭짓점 순서 */
function cornersFrom(C, cs, i0, dir, count) {
  const n = C.pts.length
  const key = (c) => ((c.i - i0) * dir + n * 2) % n
  return cs.filter((c) => key(c) > 2).sort((a, b) => key(a) - key(b)).slice(0, count)
}

/** 몸판(골선 조각, 중심 x=0): 목옆점·어깨끝·겨드랑이·밑단 끝·중심 넥점 */
export function bodyLandmarks(piece) {
  const C = contour(piece), P = C.pts
  const right = P.map((p, i) => ({ p, i })).filter((o) => o.p[0] > 1)
  const top = right.reduce((m, o) => (o.p[1] < m.p[1] - 1e-6 || (Math.abs(o.p[1] - m.p[1]) < 1e-6 && o.p[0] < m.p[0]) ? o : m))
  const cs = kinks(piece, C)
  const N = cs.reduce((m, c) => (hyp(c.p, top.p) < hyp(m.p, top.p) ? c : m), cs[0])
  const dir = outward(P, N.i)
  const [S, A, H] = cornersFrom(C, cs, N.i, dir, 3)
  if (!S || !A || !H) throw new Error(`몸판 조각 ${piece.id}의 어깨끝·겨드랑이·밑단 끝을 찾지 못했다`)
  const centre = P.map((p, i) => ({ p, i })).filter((o) => Math.abs(o.p[0]) < 0.6)
  const cfTop = centre.reduce((m, o) => (o.p[1] < m.p[1] ? o : m))
  const cfBot = centre.reduce((m, o) => (o.p[1] > m.p[1] ? o : m))
  const neckHalfArc = arc(P, idxNear(P, cfTop.p), N.i, dir) // 중심 넥점 → 목옆점 (어깨를 지나지 않는 쪽)
  return { C, P, N: N.p, S: S.p, A: A.p, H: H.p, cfTop: cfTop.p, cfBot: cfBot.p, neckHalfArc, dir }
}

/** 소매: 윗점·겨드랑이 두 점·소매단 두 점 */
export function sleeveLandmarks(piece) {
  const C = contour(piece), P = C.pts
  let ti = 0
  for (let i = 1; i < P.length; i++) if (P[i][1] < P[ti][1]) ti = i
  const cs = kinks(piece, C)
  // 소매산 높이 0(진동이 소매통에 비해 너무 짧은 제도, derived.capFeasible=false): 가장 높은 점이 겨드랑이 꼭짓점 자신이라 cornersFrom이 그 꼭짓점을 빼 버렸다(12/3 예외).
  // 이때는 윗변의 가운데(겨드랑이 두 점 x의 중간)를 윗점으로 본다 → 소매산 높이 ≤ 0으로 재고, 판정은 G1·G3·V1이 한다. 소매산이 있는 소매는 그대로
  if (cs.some((c) => hyp(c.p, P[ti]) < 3)) {
    const xs = P.map((p) => p[0]), xm = (Math.min(...xs) + Math.max(...xs)) / 2, yMid = Math.min(...ysAtX(P, xm))
    ti = idxNear(P, [xm, yMid])
  }
  const dir = outward(P, ti)
  const found = cornersFrom(C, cs, ti, dir, cs.length) // 소매단 안에도 꺾임(트루잉·커스프)이 있을 수 있어 처음 둘·마지막 둘을 쓴다
  if (found.length < 4) throw new Error(`소매 조각 ${piece.id}의 모서리를 ${found.length}개만 찾았다(겨드랑이 2·소매단 2 필요) — 소매 모양이 무너졌다`)
  const [UB, OB] = found, [OF, UF] = found.slice(-2) // +x 쪽 겨드랑이, 소매단 +x, 소매단 −x, −x 겨드랑이
  return { C, P, top: P[ti], UB: UB.p, OB: OB.p, OF: OF.p, UF: UF.p }
}

/** 한 벌의 POM 독립 측정 (mm). 몸판 'front'/'back', 소매 한 장, 넥밴드 한 장이 있는 품목용 */
export function measurePom(g, roles = { front: 'front', back: 'back', sleeve: 'sleeveR', band: 'neckband' }) {
  const get = (id) => g.pieces.find((p) => p.id === id)
  const F = bodyLandmarks(get(roles.front)), B = bodyLandmarks(get(roles.back))
  const half = (L, y) => Math.max(...xsAtY(L.P, y).filter((x) => x > 0))
  const sl = sleeveLandmarks(get(roles.sleeve))
  const bandPc = roles.band ? get(roles.band) : null
  let band = null
  if (bandPc) {
    const xs = bandPc.outline.map((n) => n.x), ys = bandPc.outline.map((n) => n.y)
    band = { length: Math.max(...xs) - Math.min(...xs), height: (Math.max(...ys) - Math.min(...ys)) / 2 }
  }
  const b = band?.height ?? 0
  const uaY = Math.max(sl.UB[1], sl.UF[1])
  const bic1 = xsAtY(sl.P, uaY + IN)
  const hemAt = (L) => Math.max(...ysAtX(L.P, L.N[0]))
  const sleeveBottom = Math.max(...ysAtX(sl.P, sl.top[0]))
  const neckSeamWidth = 2 * F.N[0]
  const frontSeamDepth = F.cfTop[1] - F.N[1], backSeamDepth = B.cfTop[1] - B.N[1]
  return {
    chestHalfUnderarm: F.A[0] + B.A[0],
    chestHalf1in: half(F, F.A[1] + IN) + half(B, B.A[1] + IN),
    length: hemAt(B) - B.N[1],
    lengthFront: hemAt(F) - F.N[1],
    shoulder: hyp(B.S, [-B.S[0], B.S[1]]),
    hemHalf: (hyp(F.H, [-F.H[0], F.H[1]]) + hyp(B.H, [-B.H[0], B.H[1]])) / 2,
    armholeStraight: hyp(F.S, F.A),
    armholeStraightBack: hyp(B.S, B.A),
    armholeDepth: F.A[1] - F.N[1],
    shoulderDrop: F.S[1] - F.N[1],
    shoulderSlopeDeg: (Math.atan2(F.S[1] - F.N[1], F.S[0] - F.N[0]) * 180) / Math.PI,
    acrossFront: 2 * half(F, F.N[1] + 127),
    acrossBack: 2 * half(B, B.N[1] + 127),
    acrossFront6: 2 * half(F, F.N[1] + 152.4),
    acrossBack6: 2 * half(B, B.N[1] + 152.4),
    bicepsHalf: (sl.UB[0] - sl.UF[0]) / 2,
    bicepsHalf1in: bic1.length >= 2 ? (Math.max(...bic1) - Math.min(...bic1)) / 2 : null,
    capHeight: uaY - sl.top[1],
    sleeveLength: sleeveBottom - sl.top[1],
    sleeveOpeningHalf: hyp(sl.OB, sl.OF) / 2,
    neckSeamWidth, frontNeckSeamDepth: frontSeamDepth, backNeckSeamDepth: backSeamDepth,
    neckWidthOpen: neckSeamWidth - 2 * b, frontNeckDepthOpen: frontSeamDepth - b, backNeckDepthEdge: backSeamDepth + b, // 뒤에서는 밴드가 아래(구멍 쪽)로 눕는다
    neckSeamCirc: 2 * (F.neckHalfArc + B.neckHalfArc),
    neckbandLength: band?.length ?? null, neckbandHeight: band ? b : null,
    _lm: { front: { N: F.N, S: F.S, A: F.A, H: F.H }, back: { N: B.N, S: B.S, A: B.A, H: B.H }, sleeve: { top: sl.top, UB: sl.UB, OB: sl.OB, OF: sl.OF, UF: sl.UF } },
  }
}

/** POM 사전: 정의(측정법)·입력 키·근거 */
export const POM = {
  chestHalf: { name: '가슴단면', def: '진동 밑 25.4mm(1″) 아래 수평, 앞+뒤 반폭', input: 'chestHalf', sources: ['S8', 'S6'] },
  length: { name: '총장', def: '목옆점(HPS) → 밑단 수직', input: 'length', sources: ['S6', 'S8'] },
  shoulder: { name: '어깨너비', def: '어깨끝 ↔ 어깨끝 직선', input: 'shoulder', sources: ['S8'] },
  hemHalf: { name: '밑단단면', def: '밑단 끝 ↔ 끝', input: 'hemHalf', sources: ['S8'] },
  armholeStraight: { name: '진동 직선', def: '어깨끝 → 겨드랑이 직선', sources: ['S8', 'S9'] },
  shoulderDrop: { name: '어깨 낙차', def: '목옆점 → 어깨끝 수직 낙차', sources: ['S8'] },
  acrossFront: { name: '앞품', def: 'HPS 127mm(5″) 아래 진동 ↔ 진동', sources: ['S8'] },
  acrossBack: { name: '뒤품', def: 'HPS 127mm(5″) 아래 진동 ↔ 진동', sources: ['S8'] },
  bicepsHalf: { name: '소매통단면', def: '소매 겨드랑이 선 폭(입력 정의) / 1″ 아래 폭(업계 정의)', input: 'bicepsHalf', sources: ['S8'] },
  sleeveLength: { name: '소매길이', def: '소매 윗점(어깨 솔기) → 소매단 중심', input: 'sleeveLength', sources: ['S9'] },
  sleeveOpeningHalf: { name: '소매단단면', def: '소매단 끝 ↔ 끝', input: 'sleeveOpeningHalf', sources: ['S8'] },
  neckWidth: { name: '넥 너비(완성 끝)', def: '넥밴드 안쪽 끝 ↔ 끝 = 솔기 너비 − 2×밴드', input: 'neckWidth', sources: ['S9', 'S8'] },
  frontNeckDepth: { name: '앞목 깊이(완성 끝)', def: 'HPS 높이 → 앞중심 넥 끝 = 솔기 깊이 − 밴드', input: 'frontNeckDepth', sources: ['S9'] },
  backNeckDepth: { name: '뒷목 깊이(솔기)', def: 'HPS 높이 → 뒤중심 넥 솔기(끝 = 솔기 + 밴드)', input: 'backNeckDepth', sources: ['S8'] },
  neckSeamWidth: { name: '넥 너비(솔기↔솔기)', def: '넥 솔기 ↔ 솔기', sources: ['S8'] },
}

// ---------- D 그룹: 입력 POM ↔ 제도 결과(독립 측정) ----------
import { mk } from './check.mjs'
import { PHYSICAL } from './tolerance.mjs'
/** 요청한 치수와 다름(12/3 E): ±1mm 통과(엔진 정밀도), 생산 공차 안(공개 공차가 있는 항목)은 경고, 밖은 '다름'(fail, 분류 R). 공개 공차가 없으면 전처럼 ±2mm */
export const requestLim = (tolMm) => ({ pass: [-1, 1], warn: [-Math.max(2, tolMm || 0), Math.max(2, tolMm || 0)] })
const TOL_KEY = { 'D.neckOpen.width': 'neckWidth', 'D.neckOpen.front': 'frontNeckDepth' }
export function dimensionChecks(g, pm) {
  const inp = g.input.mm, def = g.input.cm?.pomDef || {}
  const out = []
  const diff = (id, name, measured, want, { basis = 'source', sources, defTxt, fix, fixKind = 'engine', meaning } = {}) => {
    if (want == null || measured == null) return
    const d = measured - want, T = PHYSICAL[TOL_KEY[id] || id.slice(2)], tol = T?.basis === 'source' ? T.pass : null
    out.push(mk({ id, name, value: d, unit: 'mm', expect: '±1mm', limits: requestLim(tol), tolMm: tol, tolSources: tol ? T.sources : [], basis, sources, def: defTxt, measured: +measured.toFixed(1), input: +want.toFixed(1),
      meaning: meaning || `${name}이(가) 요청한 치수와 ${d.toFixed(1)}mm 다르다${tol ? `(생산 공차 ±${tol}mm)` : ''}`, fix: fix || '엔진 제도 규칙(점 위치) 확인', fixKind }))
  }
  // 가슴: 입력 정의가 없으면 업계 정의(1″ 아래)로 보고 [가정] 표시
  const cdef = def.chest || null
  diff('D.chestHalf', '가슴단면', cdef === 'underarm' ? pm.chestHalfUnderarm : pm.chestHalf1in, inp.chestHalf, {
    basis: cdef ? 'source' : 'assumed', sources: ['S8', 'S6'], defTxt: cdef === 'underarm' ? '겨드랑이 선(입력 정의)' : `진동 밑 1″ 아래${cdef ? '' : '(입력 정의 모름 → 업계 정의로 가정)'}`,
    meaning: '옆선이 기울어 1″ 아래 가슴이 입력과 다르다(옷을 재는 사람은 1″ 아래에서 잰다)',
    fix: '가슴을 어디서 쟀는지(겨드랑이/1″ 아래) 알려 주면 그 정의로 판정한다. 1″ 아래 값이면 가슴단면을 그만큼 늘려 넣는다', fixKind: 'user' })
  if (cdef !== 'underarm') out.push(mk({ id: 'D.chestHalfUnderarm', name: '가슴단면(겨드랑이 선)', value: pm.chestHalfUnderarm, sources: ['S6'], def: '진동 밑 끝↔끝(A-A-50013 정의)' }))
  diff('D.length', '총장', pm.length, inp.length, { sources: ['S6', 'S8'], defTxt: '목옆점(HPS) → 밑단 수직' })
  diff('D.shoulder', '어깨너비', pm.shoulder, inp.shoulder, { sources: ['S8'], defTxt: '어깨끝 ↔ 어깨끝 직선' })
  diff('D.hemHalf', '밑단단면', pm.hemHalf, inp.hemHalf, { sources: ['S8'], defTxt: '밑단 끝 ↔ 끝' })
  const bdef = def.biceps || 'underarm'
  diff('D.bicepsHalf', '소매통단면', bdef === '1in' ? pm.bicepsHalf1in : pm.bicepsHalf, inp.bicepsHalf, { sources: ['S8'], defTxt: bdef === '1in' ? '겨드랑이 1″ 아래' : '소매 겨드랑이 선(입력 정의)' })
  out.push(mk({ id: 'D.bicepsHalf1in', name: '소매통단면(1″ 아래, 업계 정의)', value: pm.bicepsHalf1in, sources: ['S8'] }))
  diff('D.sleeveLength', '소매길이', pm.sleeveLength, inp.sleeveLength, { sources: ['S9'], defTxt: '소매 윗점 → 소매단 중심' })
  diff('D.sleeveOpeningHalf', '소매단단면', pm.sleeveOpeningHalf, inp.sleeveOpeningHalf, { sources: ['S8'], defTxt: '소매단 끝 ↔ 끝' })
  diff('D.neckOpen.width', '넥 너비(완성 끝)', pm.neckWidthOpen, inp.neckWidth, { sources: ['S9', 'S8'], defTxt: '밴드 안쪽 끝↔끝 = 솔기 너비 − 2×밴드',
    fix: '넥 입력을 완성 끝 기준으로 보고 솔기선을 너비 +2×밴드로 그린다(R1)' })
  diff('D.neckOpen.front', '앞목 깊이(완성 끝)', pm.frontNeckDepthOpen, inp.frontNeckDepth, { sources: ['S9'], defTxt: '솔기 깊이 − 밴드', fix: '앞목 솔기 = 완성 깊이 + 밴드(R1)' })
  diff('D.backNeckDepth', '뒷목 깊이(솔기)', pm.backNeckSeamDepth, inp.backNeckDepth, { sources: ['S8'], defTxt: 'HPS 높이 → 뒤중심 넥 솔기(QVC To Seam)' })
  for (const [k, v, nm, src] of [['armholeStraight', pm.armholeStraight, '진동 직선(어깨끝 → 겨드랑이)', ['S8', 'S9']], ['shoulderDrop', pm.shoulderDrop, '어깨 낙차(HPS → 어깨끝)', ['S8']],
    ['acrossFront', pm.acrossFront, '앞품(HPS 5″ 아래)', ['S8']], ['acrossBack', pm.acrossBack, '뒤품(HPS 5″ 아래)', ['S8']], ['neckSeamWidth', pm.neckSeamWidth, '넥 너비(솔기↔솔기)', ['S8']],
    ['armholeDepth', pm.armholeDepth, '진동 깊이(HPS → 겨드랑이)', ['S1']], ['capHeight', pm.capHeight, '소매산 높이', ['S2']]])
    out.push(mk({ id: `D.${k}`, name: nm, value: v, sources: src }))
  return out
}
