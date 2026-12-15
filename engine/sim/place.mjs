// S2 배치: 평면 조각을 몸 둘레 원통에 감아 놓는다(길이 보존). 몸통 앞·뒤는 단면 + 여유, 소매는 팔 축 둘레, 넥밴드는 넥라인 위.
import { makeSection, armSpec, armFrame, handDist } from '../body/build.mjs'
import { makeCollider } from './collide.mjs'

export const THICK = 3 // 옷 두께 mm (충돌 거리)

/** 높이 y에서 CF(또는 CB)부터 둘레를 따라 호 길이 s만큼 간 점 */
function makeWrap(sec, off) {
  const cache = new Map()
  const table = (y) => {
    const key = Math.round(y)
    if (cache.has(key)) return cache.get(key)
    const s = sec(key), M = 120
    // 앞 반타원(th: π/2 → 0 → −π/2는 뒤)을 한 줄로: 앞 1/4 (CF→옆), 뒤 1/4 (옆→CB)
    const pts = [], cum = [0]
    const P = (th) => { const b = (Math.sin(th) >= 0 ? s.bf : s.bb) + off; return [Math.cos(th) * (s.a + off), Math.sin(th) * b] }
    for (let k = 0; k <= 2 * M; k++) {
      const th = Math.PI / 2 - (k / (2 * M)) * Math.PI // π/2 → −π/2
      pts.push(P(th))
      if (k) cum.push(cum[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]))
    }
    const t = { pts, cum }
    cache.set(key, t)
    return t
  }
  return (y, arc, fromBack) => {
    const { pts, cum } = table(y), L = cum[cum.length - 1]
    // 뒤판은 CB에서 시작: 같은 표를 거꾸로 읽는다
    let d = Math.min(Math.max(arc, 0), L * 0.999)
    if (fromBack) d = L - d
    let k = 0
    while (k < cum.length - 2 && cum[k + 1] < d) k++
    const u = (d - cum[k]) / (cum[k + 1] - cum[k] || 1)
    return [pts[k][0] + (pts[k + 1][0] - pts[k][0]) * u, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * u]
  }
}

/** 몸통 한쪽 반(CF→옆→CB)에 높이(10mm 칸)마다 필요한 호 길이 = 앞판 최대 호 + 뒤판 최대 호 */
function torsoArcNeed(mesh, garment) {
  const per = { torsoFront: new Map(), torsoBack: new Map() }
  for (const pc of mesh.pieces) {
    const region = garment.pieces.find((p) => p.id === pc.id).placement.region
    if (!per[region]) continue
    const m = per[region]
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) {
      const y = Math.round(-mesh.rest[2 * i + 1] / 10) * 10, ax = Math.abs(mesh.rest[2 * i])
      if (!(m.get(y) >= ax)) m.set(y, ax)
    }
  }
  const need = new Map()
  for (const y of new Set([...per.torsoFront.keys(), ...per.torsoBack.keys()])) need.set(y, (per.torsoFront.get(y) || 0) + (per.torsoBack.get(y) || 0))
  return need
}
/** makeWrap과 같지만 높이마다 여유(off)를 키워 둘레 반 ≥ 필요한 호 길이 + gap 이 되게 한다. 여유는 위아래로 매끄럽게 */
function makeOffsetWrap(sec, off0, need, gap) {
  const halfLen = (y, off) => { const s = sec(y); const a = s.a + off, bf = s.bf + off, bb = s.bb + off; const P = (b) => Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))) / 2; return (P(bf) + P(bb)) / 2 }
  const ys = [...need.keys()].sort((a, b) => a - b), offAt = new Map()
  for (const y of ys) {
    let off = off0
    for (let it = 0; it < 4; it++) { const short = need.get(y) + gap - halfLen(y, off); if (short <= 0) break; off += short / Math.PI + 0.5 }
    offAt.set(y, off)
  }
  // 부드럽게: 위아래 80mm 안 최댓값
  const smooth = new Map()
  for (const y of ys) { let m = off0; for (const y2 of ys) if (Math.abs(y2 - y) <= 80) m = Math.max(m, offAt.get(y2)); smooth.set(y, m) }
  const offOf = (y) => {
    const k = Math.round(y / 10) * 10
    if (smooth.has(k)) return smooth.get(k)
    let best = off0, bd = 1e9
    for (const y2 of ys) if (Math.abs(y2 - y) < bd) { bd = Math.abs(y2 - y); best = smooth.get(y2) }
    return best
  }
  const wraps = new Map()
  const f = (y, arc, fromBack) => {
    const o = +offOf(y).toFixed(1)
    if (!wraps.has(o)) wraps.set(o, makeWrap(sec, o))
    return wraps.get(o)(y, arc, fromBack)
  }
  f.offOf = offOf
  return f
}

/**
 * @returns {Float64Array(3n)} 초기 3D 위치(mm, 몸 좌표). 모든 점이 몸에서 THICK+1 이상 떨어지도록 밀어낸다.
 */
export function placeMesh(mesh, garment, body, { torsoOff = 40, armOff = 30, sleeveS0 = -6, sideGap = 10, sleeveGap = 16, sleeveOut = 0, sleeveClear = 4, bandLift = 8, cuffGap = 6, collarFlareDeg = 60, collider } = {}) {
  // cuffGap·collarFlareDeg [튜닝: 배치 초기값 — 봉제·정착이 최종 모양을 정한다]
  const sec = makeSection(body), spec = armSpec(body)
  const col = collider || makeCollider(body)
  const n = mesh.n, X = new Float64Array(3 * n), rest = mesh.rest
  // 엔진 수정 2 — 처음부터 천끼리 엇갈리지 않게 놓는다(자기 충돌을 봉제 단계부터 켜려면 시작이 깨끗해야 한다)
  // ① 몸통: 높이마다 앞·뒤판이 CF/CB에서 감기는 호 길이(최대)보다 둘레 반이 sideGap 이상 길도록 여유를 늘린다 → 옆선에서 앞·뒤판이 겹쳐 감기지 않는다
  const wrap = makeOffsetWrap(sec, torsoOff, torsoArcNeed(mesh, garment) , sideGap)
  // ② 소매: 원통 둘레가 소매 폭보다 sleeveGap 이상 길게 → 소매가 제 몸에 겹쳐 감기지 않는다
  const sleeveR0 = {}
  for (const pc of mesh.pieces) {
    if (pc.role !== 'sleeve') continue
    let lo = 1e9, hi = -1e9
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) { lo = Math.min(lo, rest[2 * i]); hi = Math.max(hi, rest[2 * i]) }
    sleeveR0[pc.id] = (hi - lo + sleeveGap) / (2 * Math.PI)
  }
  // ③ 소매: 팔을 따라 손 쪽으로 out만큼 내려 놓아 몸판 천 바깥 층에서 시작한다. 봉제가 소매산을 진동둘레로 끌어올린다.
  //    out은 소매의 어느 점도 근처(near mm) 몸판 천 점보다 몸통에서 가깝지 않을 때까지(자기 충돌의 층 순서와 같은 기준) 10mm씩 늘린다.
  for (const pc of mesh.pieces) {
    const region = garment.pieces.find((p) => p.id === pc.id).placement.region
    if (region !== 'torsoFront' && region !== 'torsoBack') continue
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) {
      const px = rest[2 * i], y = -rest[2 * i + 1]
      // 앞판: 패턴 x+ = 몸 +x. CF에서 +x 쪽으로 호 길이 |x|. 뒤판은 CB 기준
      const w = wrap(y, Math.abs(px), region === 'torsoBack')
      X[3 * i] = (px < 0 ? -1 : 1) * w[0]; X[3 * i + 1] = y; X[3 * i + 2] = w[1]
    }
  }
  const near = 30, grid = new Map(), key = (x, y, z) => `${Math.floor(x / near)},${Math.floor(y / near)},${Math.floor(z / near)}`
  for (const pc of mesh.pieces) {
    if (!['body', 'yoke'].includes(pc.role)) continue // 몸판 천(티셔츠 앞·뒤판, 셔츠 앞판·뒤판·요크)
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) {
      const k = key(X[3 * i], X[3 * i + 1], X[3 * i + 2])
      if (!grid.has(k)) grid.set(k, [])
      grid.get(k).push(i)
    }
  }
  const tD = new Map()
  const torsoD = (i) => { if (!tD.has(i)) tD.set(i, col.part(0, X[3 * i], X[3 * i + 1], X[3 * i + 2])); return tD.get(i) }
  // ④ 소매 겨드랑이 아래 줄을 폭에 맞춰 놓는다(시뮬 D 12/3). 봉제는 줄마다 솔기 두 끝을 직선(지름길)으로 잇는다. 소매를 가장 넓은 폭의 반지름으로만 감으면 좁은 소매단은
  //    고리가 덜 감겨 그 지름길이 팔 속을 지나고, 봉제 첫 프레임에 팔을 뚫은 채 남는다(셔츠 A 커프 20cm −7.5mm, 정착 뒤 4점).
  //    팔 축에서 지름길까지 솔기 쪽 거리 c(R) = −R·cos(w/2R). c + dU ≥ 팔·손(솔기 쪽) + 옷 두께가 되도록 ⓐ 고리 중심을 솔기 쪽(−U)으로 dU 옮기고(반대쪽 천이 팔에서 옷 두께 + 1 이상)
  //    ⓑ 모자라면 반지름을 줄인다(소매가 겹쳐 감기는 폭·손 너비보다 작게는 안 줄임). 이미 떨어져 있는 줄은 그대로다(표준 티는 비트 동일).
  //    F 1203부터 커프 조각이 달린 소매(셔츠 B)에도 쓴다(시뮬 D에서 미정착이던 것은 자기 충돌 떨림 탓 — selfcollide fade·mu로 풀림). 커프 17cm 봉제 중 −9.6 → +1.1mm(솔기 몸 밖 밀기와 함께)
  const wTab = {}
  const rowsOf = (pc) => { // 겨드랑이 아래 솔기 짝(같은 조각끼리)에서 줄 폭: [패턴 y, 폭] y 순. 없으면 null(그대로)
    if (pc.id in wTab) return wTab[pc.id]
    const pi = mesh.pieces.indexOf(pc), sm = mesh.seams.find((q) => !q.tack && q.pairs.length > 2 && mesh.pieceOf[q.pairs[0]] === pi && mesh.pieceOf[q.pairs[1]] === pi)
    if (!sm) return (wTab[pc.id] = null)
    const t = []
    for (let k = 0; k < sm.pairs.length; k += 2) { const a = sm.pairs[k], b = sm.pairs[k + 1]; t.push([(rest[2 * a + 1] + rest[2 * b + 1]) / 2, Math.abs(rest[2 * a] - rest[2 * b])]) }
    return (wTab[pc.id] = t.sort((p, q) => p[0] - q[0]))
  }
  const widthAt = (t, py) => { // 줄 폭(직선 보간, 끝은 끝 값)
    if (py >= t[t.length - 1][0]) return t[t.length - 1][1]
    let k = 1; while (t[k][0] < py) k++
    const [y0, w0] = t[k - 1], [y1, w1] = t[k]
    return w0 + (w1 - w0) * ((py - y0) / (y1 - y0 || 1))
  }
  const flapW = {} // 커프가 달린 소매: 단추로 겹치는 커프 두 끝(겹침 날개) 길이 합. 배치에서 두 날개가 서로 겹치지 않게 고리를 그만큼 더 연다
  for (const pc of mesh.pieces) {
    const of = garment.pieces.find((p) => p.id === pc.id).placement.cuffOf, tk = of && mesh.seams.find((q) => q.tack && mesh.pieces[mesh.pieceOf[q.pairs[0]]] === pc)
    if (!tk) continue
    let lo = 1e9, hi = -1e9
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) { lo = Math.min(lo, rest[2 * i]); hi = Math.max(hi, rest[2 * i]) }
    flapW[of] = Math.max(0, hi - lo - Math.abs(rest[2 * tk.pairs[0]] - rest[2 * tk.pairs[1]]))
  }
  const limbTab = new Map()
  const limb = (s) => { // 팔 축 s에서 팔·손 단면이 축에서 나온 거리: rS 솔기 쪽(−U) · rU 반대쪽 · rZ 앞뒤
    const k = Math.round(s / 5), hit = limbTab.get(k)
    if (hit) return hit
    const sk = k * 5, r = spec.radius(Math.max(sk, -40)), e = { rS: r, rU: r, rZ: r }, t = sk - spec.wristS
    if (t > -25 && t < spec.hand.reach) for (let u = -70; u <= 70; u += 2) for (let z = -90; z <= 90; z += 2) if (handDist(spec.hand, t, u, z) < 0) { e.rS = Math.max(e.rS, -u); e.rU = Math.max(e.rU, u); e.rZ = Math.max(e.rZ, Math.abs(z)) }
    limbTab.set(k, e)
    return e
  }
  const ring = (pc, py, s, R0) => { // → [감는 반지름, 중심을 솔기 쪽으로 옮기는 거리]
    const t = rowsOf(pc)
    if (!t || py <= t[0][0]) return [R0, 0]
    const w = widthAt(t, py), e = limb(s), need = e.rS + THICK, far = e.rU + THICK + 1
    const shift = (R) => { const d = Math.max(0, need + R * Math.cos(w / (2 * R))); return d <= R - far ? d : -1 }
    const Rmin = Math.min(R0, Math.max((w + sleeveGap + (flapW[pc.id] || 0)) / (2 * Math.PI), e.rZ + THICK + 1))
    for (let R = R0; R >= Rmin; R -= 0.5) { const d = shift(R); if (d >= 0) return [R, d] }
    return [Rmin, Math.max(0, Rmin - far)]
  }
  const armPos = (pc, out, i, side, fr) => {
    const px = rest[2 * i], py = rest[2 * i + 1]
    const s = sleeveS0 + out + py
    const [R, dU] = ring(pc, py, s, Math.max(spec.radius(Math.max(s - out, -40)) + armOff, sleeveR0[pc.id]))
    const ph = (side === 1 ? -px : px) / R
    for (let k = 0; k < 3; k++) X[3 * i + k] = fr.O[k] + fr.D[k] * s + R * (Math.cos(ph) * fr.U[k] + Math.sin(ph) * fr.V[k]) - (dU && dU * fr.U[k])
  }
  const outside = (i) => {
    const x = X[3 * i], y = X[3 * i + 1], z = X[3 * i + 2], cx = Math.floor(x / near), cy = Math.floor(y / near), cz = Math.floor(z / near)
    const dp = col.part(0, x, y, z)
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (let c = -1; c <= 1; c++) for (const j of grid.get(`${cx + a},${cy + b},${cz + c}`) || []) {
      if (Math.hypot(X[3 * j] - x, X[3 * j + 1] - y, X[3 * j + 2] - z) < near && dp < torsoD(j) + sleeveClear) return false
    }
    return true
  }
  for (const pc of mesh.pieces) {
    const region = garment.pieces.find((p) => p.id === pc.id).placement.region
    if (region !== 'armR' && region !== 'armL') continue
    if (garment.pieces.find((p) => p.id === pc.id).placement.cuffOf) continue // 커프는 아래(소매단에 이어 놓기)
    const side = region === 'armR' ? 1 : -1, fr = armFrame(spec, side)
    let out = sleeveOut
    for (; out < 300; out += 10) {
      let clear = true
      for (let i = pc.v0; i < pc.v0 + pc.nv && clear; i++) { armPos(pc, out, i, side, fr); clear = outside(i) }
      if (clear) break
    }
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) armPos(pc, out, i, side, fr)
    pc.placeOut = out
  }
  // 넥밴드: 넥라인 짝 점 위에 올린다(밑줄 = 짝 점, 위로 갈수록 +y)
  // 접어 다는 밴드(role band + 격자, 티셔츠 넥밴드)만. 셔츠 스탠드는 대리 세트(garment.sim) 배치에서 따로(A단계)
  const nbp = mesh.pieces.find((p) => p.band && p.role === 'band')
  const nbSeam = nbp && mesh.seams.find((s) => s.kind === 'band')
  const band = nbp, partner = new Map()
  if (nbSeam) for (let k = 0; k < nbSeam.pairs.length; k += 2) partner.set(nbSeam.pairs[k], nbSeam.pairs[k + 1])
  const info = nbp && garment.pieces.find((p) => p.id === nbp.id), yb = info ? info.outline.reduce((m, o) => Math.max(m, o.y), 0) : 0, yt = info?.fold?.y
  if (band && nbSeam) for (let i = band.v0; i < band.v0 + band.nv; i++) {
    const j = (i - band.v0) % (band.cols + 1), r = Math.floor((i - band.v0) / (band.cols + 1))
    const bottom = band.v0 + band.rows * (band.cols + 1) + j
    const q = partner.get(bottom)
    const up = yb - mesh.rest[2 * i + 1] + bandLift // bandLift: 목옆점에서 앞·뒤 넥라인 사이를 건너는 띠가 어깨 천을 가로지르지 않게 조금 띄운다
    X[3 * i] = X[3 * q]; X[3 * i + 1] = X[3 * q + 1] + up; X[3 * i + 2] = X[3 * q + 2]
    void r; void yt
  }
  // 접지 않는 band(셔츠 칼라 스탠드, shirt-v1 8-3 A): 일반 격자라 행·열이 없다. 점마다 스탠드 아래 변(넥 솔기 a 쪽 점 줄)에서 가장 가까운 자리(매개 t)와
  // 그 변까지의 평면 거리 d를 구하고, 짝 넥라인 점 사이 t 자리에서 위로 d + bandLift 만큼 올린다(티셔츠 넥밴드와 같은 "넥라인 위에 세우기")
  mesh.pieces.forEach((pc, pi) => {
    if (pc.role !== 'band' || pc.band) return
    const sm = mesh.seams.find((s) => s.kind === 'band' && mesh.pieceOf[s.pairs[0]] === pi)
    if (!sm) return
    const A = [], Bq = []
    for (let k = 0; k < sm.pairs.length; k += 2) { A.push(sm.pairs[k]); Bq.push(sm.pairs[k + 1]) }
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) {
      const x = rest[2 * i], y = rest[2 * i + 1]
      let best = 1e18, bj = 0, bt = 0
      for (let j = 0; j < A.length - 1; j++) {
        const ax = rest[2 * A[j]], ay = rest[2 * A[j] + 1], dx = rest[2 * A[j + 1]] - ax, dy = rest[2 * A[j + 1] + 1] - ay
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
        const dd = Math.hypot(x - ax - dx * t, y - ay - dy * t)
        if (dd < best) { best = dd; bj = j; bt = t }
      }
      const q0 = 3 * Bq[bj], q1 = 3 * Bq[bj + 1]
      for (let k = 0; k < 3; k++) X[3 * i + k] = X[q0 + k] + (X[q1 + k] - X[q0 + k]) * bt
      X[3 * i + 1] += best + bandLift
    }
  })
  // 붙임 변 짝 점 줄을 따라 조각을 세우는 공용 계산: 점마다 붙임 변(솔기 a 쪽 점 줄)에서 가장 가까운 자리(짝 j, 매개 t)와 평면 거리 d
  const alongSeam = (pc, sm) => {
    const A = [], Bq = []
    for (let k = 0; k < sm.pairs.length; k += 2) { A.push(sm.pairs[k]); Bq.push(sm.pairs[k + 1]) }
    const out = []
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) {
      const x = rest[2 * i], y = rest[2 * i + 1]
      let best = 1e18, bj = 0, bt = 0
      for (let j = 0; j < A.length - 1; j++) {
        const ax = rest[2 * A[j]], ay = rest[2 * A[j] + 1], dx = rest[2 * A[j + 1]] - ax, dy = rest[2 * A[j + 1] + 1] - ay
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
        const dd = Math.hypot(x - ax - dx * t, y - ay - dy * t)
        if (dd < best) { best = dd; bj = j; bt = t }
      }
      const q0 = 3 * Bq[bj], q1 = 3 * Bq[bj + 1], Q = [0, 1, 2].map((k) => X[q0 + k] + (X[q1 + k] - X[q0 + k]) * bt)
      out.push({ i, d: best, Q, u: bj + bt }) // u: 붙임 변 짝 줄 위 자리(짝 번호 + 매개)
    }
    return out
  }
  // 커프(B2): 소매단(짝 점, 이미 놓임)에서 팔 축 방향(손 쪽)으로 d만큼, 팔 축에서 바깥으로 cuffGap 띄워 둘러 놓는다
  for (const pc of mesh.pieces) {
    const info = garment.pieces.find((p) => p.id === pc.id)
    if (!info.placement.cuffOf) continue
    const sm = mesh.seams.find((s) => mesh.pieceOf[s.pairs[0]] === mesh.pieces.indexOf(pc) && mesh.pieces[mesh.pieceOf[s.pairs[1]]].id === info.placement.cuffOf)
    if (!sm) continue
    const fr = armFrame(spec, info.placement.region === 'armR' ? 1 : -1)
    // 겹치는 커프(12/1 커프 수정 C1, placement.overlapTop): 붙임 변 중 소매에 단 구간(짝 줄)만 소매단을 따라 두르고, 짝 줄 밖 두 끝(겹침 날개)은
    // 짝 줄 끝에서 둘레 방향으로 이어 놓는다. 짝 줄 끝(u → 1, 위 겹) 쪽 날개와 그 앞 1/10은 층 간격만큼 더 바깥 → 단추 고정점이 두 날개를 당겨 겹칠 때
    // 위 겹이 아래 겹 바깥으로 지나간다(자기 충돌은 처음 가까워질 때의 쪽을 기억)
    const npair = sm.pairs.length / 2, top = !!info.placement.overlapTop
    const A = [], Bq = []; for (let k = 0; k < sm.pairs.length; k += 2) { A.push(sm.pairs[k]); Bq.push(sm.pairs[k + 1]) }
    const radial = (P) => { const qx = P[0] - fr.O[0], qy = P[1] - fr.O[1], qz = P[2] - fr.O[2], s0 = qx * fr.D[0] + qy * fr.D[1] + qz * fr.D[2]; const r = [qx - fr.D[0] * s0, qy - fr.D[1] * s0, qz - fr.D[2] * s0]; const rl = Math.hypot(...r) || 1; return { s0, rl, n: r.map((v) => v / rl) } }
    const P3 = (v) => [X[3 * v], X[3 * v + 1], X[3 * v + 2]]
    for (const { i, d, Q, u } of alongSeam(pc, sm)) {
      const uu = u / Math.max(1, npair - 1)
      let gap = cuffGap + (top ? LAYER_GAP * Math.min(1, Math.max(0, (uu - 0.9) / 0.1)) : 0), P = Q, dd = d
      const atEnd = top && (u <= 1e-9 || u >= npair - 1 - 1e-9)
      if (atEnd) { // 날개: 짝 줄 끝 접선(패턴) 방향으로 넘친 만큼(tt)은 둘레 방향(3D 접선)으로, 나머지(dd)는 팔 축 방향으로
        const e0 = u <= 1e-9 ? 0 : npair - 1, e1 = u <= 1e-9 ? 1 : npair - 2
        const tx = rest[2 * A[e0]] - rest[2 * A[e1]], ty = rest[2 * A[e0] + 1] - rest[2 * A[e1] + 1], tl = Math.hypot(tx, ty) || 1
        const px = rest[2 * i] - rest[2 * A[e0]], py = rest[2 * i + 1] - rest[2 * A[e0] + 1], tt = (px * tx + py * ty) / tl
        if (tt > 0) {
          dd = Math.abs(px * ty - py * tx) / tl
          const q0 = P3(Bq[e0]), q1 = P3(Bq[e1]), rq = radial(q0)
          let T = [q0[0] - q1[0], q0[1] - q1[1], q0[2] - q1[2]]; const ta = T[0] * fr.D[0] + T[1] * fr.D[1] + T[2] * fr.D[2], tn = T[0] * rq.n[0] + T[1] * rq.n[1] + T[2] * rq.n[2]
          T = T.map((v, k) => v - fr.D[k] * ta - rq.n[k] * tn); const Tl = Math.hypot(...T) || 1
          const an = tt / rq.rl // 팔 축 둘레로 감아 잇는다(접선으로 곧게 뻗으면 아래 날개가 바깥으로 떠 위 겹을 가른다)
          P = [0, 1, 2].map((k) => q0[k] - rq.n[k] * rq.rl + rq.rl * (Math.cos(an) * rq.n[k] + Math.sin(an) * (T[k] / Tl)))
          if (e0 > 0) gap = cuffGap + LAYER_GAP
        }
      }
      const rr = radial(P)
      for (let k = 0; k < 3; k++) X[3 * i + k] = P[k] + fr.D[k] * dd + rr.n[k] * gap
    }
  }
  // 깃(B1, 카라 B단계 ④): 스탠드 바깥면을 따라 접어 내린 상태로 놓는다(CLO도 접어 배치 [CLO 참고 — 연구 근거 대기]).
  //   깃 점(붙임 변에서 패턴 거리 d, 붙임 변 짝 = 스탠드 위 변 점 Q)마다 스탠드 패턴에서 Q의 자리로부터 같은 쪽(+y, 붙임 변 → 반대 변)으로 d만큼 간 점을 찾아
  //   그 점의 3D 위치(스탠드 삼각형 무게중심 좌표) + 바깥(몸 거리 기울기, 수평) gap mm. 스탠드 아래 변을 넘는 부분은 스탠드 아래 끝에서 바깥 아래로 collarFlareDeg 기울여 잇는다.
  for (const pc of mesh.pieces) {
    const info = garment.pieces.find((p) => p.id === pc.id), fd = info.placement.foldDown
    if (!fd) continue
    const sm = mesh.seams.find((s) => s.id === fd.seam)
    if (!sm) continue
    const spi = mesh.pieceOf[sm.pairs[1]], sp = mesh.pieces[spi]
    const A = [], Bq = []
    for (let k = 0; k < sm.pairs.length; k += 2) { A.push(sm.pairs[k]); Bq.push(sm.pairs[k + 1]) }
    const loc = (x, y) => { // 스탠드 패턴 점 → 3D(안이면 무게중심 좌표, 밖이면 null)
      for (let t = sp.t0; t < sp.t0 + sp.nt; t++) {
        const a = mesh.tris[3 * t], b = mesh.tris[3 * t + 1], c = mesh.tris[3 * t + 2]
        const ax = rest[2 * a], ay = rest[2 * a + 1], v0x = rest[2 * b] - ax, v0y = rest[2 * b + 1] - ay, v1x = rest[2 * c] - ax, v1y = rest[2 * c + 1] - ay, px = x - ax, py = y - ay
        const den = v0x * v1y - v1x * v0y; if (Math.abs(den) < 1e-12) continue
        const u = (px * v1y - v1x * py) / den, v = (v0x * py - px * v0y) / den
        if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) return [0, 1, 2].map((k) => X[3 * a + k] * (1 - u - v) + X[3 * b + k] * u + X[3 * c + k] * v)
      }
      return null
    }
    const gq = new Float64Array(3), fl = (collarFlareDeg * Math.PI) / 180
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) {
      const x = rest[2 * i], y = rest[2 * i + 1]
      let best = 1e18, bj = 0, bt = 0
      for (let j = 0; j < A.length - 1; j++) {
        const ax = rest[2 * A[j]], ay = rest[2 * A[j] + 1], dx = rest[2 * A[j + 1]] - ax, dy = rest[2 * A[j + 1] + 1] - ay
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
        const dd = Math.hypot(x - ax - dx * t, y - ay - dy * t)
        if (dd < best) { best = dd; bj = j; bt = t }
      }
      const q0 = Bq[bj], q1 = Bq[bj + 1], qx = rest[2 * q0] + (rest[2 * q1] - rest[2 * q0]) * bt, qy = rest[2 * q0 + 1] + (rest[2 * q1 + 1] - rest[2 * q0 + 1]) * bt
      // 스탠드 위에서 아래로(+y) 내려가며 마지막으로 스탠드 안인 자리
      let P = null, dIn = 0
      for (let dd = Math.min(best, 80); dd >= 0; dd -= 1) { const r = loc(qx, qy + Math.max(dd, 0.3)); if (r) { P = r; dIn = dd; break } }
      if (!P) P = [0, 1, 2].map((k) => X[3 * q0 + k] + (X[3 * q1 + k] - X[3 * q0 + k]) * bt)
      col.sdf(P[0], P[1], P[2], gq)
      const nl = Math.hypot(gq[0], gq[2]) || 1, nx = gq[0] / nl, nz = gq[2] / nl // 바깥(수평)
      if (!fd.press) {
        const d2 = Math.max(0, best - dIn), out = fd.gap + d2 * Math.sin(fl), down = d2 * Math.cos(fl)
        X[3 * i] = P[0] + nx * out; X[3 * i + 1] = P[1] - down; X[3 * i + 2] = P[2] + nz * out
        continue
      }
      // 다림질 배치(밤샘 ① K, docs/shirt-look-1203.md 2절 K①, research/sew-01.md 8-1 #4·5·8 turn·press): 깃+스탠드를 완성품 모양으로 놓는다.
      //   붙임 변에서 r(롤 위치)까지는 스탠드를 위로 잇고, 롤에서 반지름 ρ로 뒤집어(반원) 스탠드 바깥면을 2ρ 띄워 덮으며 내려온다.
      //   이 모양이 '다린 상태' — solver가 롤 띠(pressMm 안)의 굽힘 휴지각을 이 배치의 이면각으로 정한다(mesh.press).
      const pr = fd.press, r = pr.rollMm, rho = pr.gapMm / 2, d = best
      const S0 = loc(qx, qy + 0.3) || P, S1 = loc(qx, qy + 2.3)
      let ux = 0, uy = 1, uz = 0
      if (S0 && S1) { ux = S0[0] - S1[0]; uy = S0[1] - S1[1]; uz = S0[2] - S1[2]; const ul = Math.hypot(ux, uy, uz) || 1; ux /= ul; uy /= ul; uz /= ul }
      const put = (Q, k) => { X[3 * i] = Q[0]; X[3 * i + 1] = Q[1]; X[3 * i + 2] = Q[2] }
      if (d <= r) { put([S0[0] + ux * d, S0[1] + uy * d, S0[2] + uz * d]); continue }
      if (d <= r + Math.PI * rho) {
        const ph = (d - r) / rho, C = [S0[0] + ux * r + nx * rho, S0[1] + uy * r, S0[2] + uz * r + nz * rho]
        put([C[0] - nx * rho * Math.cos(ph) + ux * rho * Math.sin(ph), C[1] + uy * rho * Math.sin(ph), C[2] - nz * rho * Math.cos(ph) + uz * rho * Math.sin(ph)])
        continue
      }
      const sDown = d - 2 * r - Math.PI * rho // 스탠드 위 변에서 아래로 내려간 거리(음수면 아직 위 변 위)
      if (sDown <= 0) { put([S0[0] - ux * sDown + nx * 2 * rho, S0[1] - uy * sDown, S0[2] - uz * sDown + nz * 2 * rho]); continue }
      let Sd = null, sIn = 0
      for (let dd = Math.min(sDown, 80); dd >= 0; dd -= 1) { const q = loc(qx, qy + Math.max(dd, 0.3)); if (q) { Sd = q; sIn = dd; break } }
      if (!Sd) Sd = S0
      const rem = Math.max(0, sDown - sIn), out = 2 * rho + rem * Math.sin(fl), down = rem * Math.cos(fl)
      put([Sd[0] + nx * out, Sd[1] - down, Sd[2] + nz * out])
    }
    if (fd.press?.angles) { // 다림질 띠: 붙임 변에서 pressMm 안의 깃 점 + 깃 솔기 경첩 → solver가 배치 이면각을 휴지각으로
      const pv = mesh.pressV || (mesh.pressV = new Uint8Array(n))
      for (let i = pc.v0; i < pc.v0 + pc.nv; i++) {
        const x = rest[2 * i], y = rest[2 * i + 1]
        let best = 1e18
        for (let j = 0; j < A.length - 1; j++) {
          const ax = rest[2 * A[j]], ay = rest[2 * A[j] + 1], dx = rest[2 * A[j + 1]] - ax, dy = rest[2 * A[j + 1] + 1] - ay
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
          best = Math.min(best, Math.hypot(x - ax - dx * t, y - ay - dy * t))
        }
        if (best <= fd.press.pressMm) pv[i] = 1
      }
      ;(mesh.pressSeams ||= []).push(fd.seam)
    }
  }
  // 몸 안에 들어간 점은 밖으로 밀어낸다(여러 번)
  const g = new Float64Array(3)
  for (let pass = 0; pass < 12; pass++) {
    let moved = 0
    for (let i = 0; i < n; i++) {
      const d = col.sdf(X[3 * i], X[3 * i + 1], X[3 * i + 2], g)
      if (d < THICK + 1) { const k = THICK + 1 - d; X[3 * i] += g[0] * k; X[3 * i + 1] += g[1] * k; X[3 * i + 2] += g[2] * k; moved++ }
    }
    if (!moved) break
  }
  separatePieces(mesh, X, col)
  // 층(td-fix-01 5절, CLO 레이어·Browzwear 3D 레이어의 대응물): 조각마다 층 L(placement.layer, 없으면 0. 넥밴드는 1)을 두고
  // L ≥ 1 조각은 몸 바깥 방향으로 L × LAYER_GAP 더 띄운다(넥밴드는 bandLift로 이미 띄움). 그다음 점마다 배치 시점의 층 열쇠를 기록한다:
  //   mesh.layerOf[i] = L, mesh.layerDist[i] = 배치 위치에서 몸통까지 거리(같은 층이면 몸에서 먼 쪽이 바깥).
  // 자기 충돌은 새 쌍의 쪽을 이 열쇠로 정한다(selfcollide.mjs) → 봉제 중에 한 번 엇갈려도 배치 때의 바깥/안쪽으로 되돌린다.
  const layerOf = new Int8Array(n), layerDist = new Float32Array(n), gg = new Float64Array(3)
  for (const pc of mesh.pieces) {
    const info = garment.pieces.find((p) => p.id === pc.id), L = info.placement.layer ?? (info.placement.region === 'neck' ? 1 : 0)
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) {
      layerOf[i] = L
      if (L > 0 && info.placement.region !== 'neck' && !info.placement.foldDown && !info.placement.cuffOf) { col.sdf(X[3 * i], X[3 * i + 1], X[3 * i + 2], gg); for (let k = 0; k < 3; k++) X[3 * i + k] += gg[k] * L * LAYER_GAP }
    }
  }
  // 겹치는 커프(placement.overlapTop): 위 겹 구간 = 위 끝에서 (두 날개 길이의 합) 안. 같은 조각 안에서도 겹 순서가 있으므로 층을 하나 올린다(자기 충돌이 쪽을 층으로 정한다)
  mesh.pieces.forEach((pc, pi) => {
    const info = garment.pieces.find((p) => p.id === pc.id)
    if (!info.placement.overlapTop) return
    const tk = mesh.seams.find((s) => s.tack && mesh.pieceOf[s.pairs[0]] === pi)
    if (!tk) return
    let lo = 1e9, hi = -1e9
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) { lo = Math.min(lo, rest[2 * i]); hi = Math.max(hi, rest[2 * i]) }
    const xa = rest[2 * tk.pairs[0]], xb = rest[2 * tk.pairs[1]], endA = Math.abs(xa - lo) < Math.abs(xa - hi) ? lo : hi, endB = endA === lo ? hi : lo
    const w = Math.abs(endA - xa) + Math.abs(endB - xb)
    // 아래 날개(단추 쪽, 소매에 달지 않은 끝)는 위 겹 안쪽이자 소매 안쪽이다. 커프 층(1)을 그대로 두면 소매(0)보다 바깥으로 밀려 위 겹 붙임선 사이로 모서리가 삐져나왔다
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) if (Math.abs(rest[2 * i] - endB) < Math.abs(endB - xb) - 1e-6) layerOf[i] = -1
    for (let i = pc.v0; i < pc.v0 + pc.nv; i++) if (Math.abs(rest[2 * i] - endA) <= w) {
      layerOf[i] += 1
      const d = col.sdf(X[3 * i], X[3 * i + 1], X[3 * i + 2], gg) // 몸 밀어내기가 두 겹을 같은 거리로 눌렀으면 위 겹을 다시 한 층 밖으로
      if (d < THICK + 1 + LAYER_GAP) for (let k = 0; k < 3; k++) X[3 * i + k] += gg[k] * (THICK + 1 + LAYER_GAP - d)
    }
  })
  for (let i = 0; i < n; i++) layerDist[i] = col.part(0, X[3 * i], X[3 * i + 1], X[3 * i + 2])
  mesh.layerOf = layerOf; mesh.layerDist = layerDist
  // 박스 플리트 안 접힘(밤샘 ① Opus high P, 옵션 placement.underlay — 없으면 아무것도 안 함). 박스 플리트 = 박스 면 양 끝(±w/2)이 접힌 선이고, 플리트 분량(2f)은
  //   박스 끝에서 바깥(옆 면 쪽)으로 f 들어갔다 되접혀 옆 면 아래(몸 쪽)에 깔린다(가운데 점 = 안 접힘, Simon boxPleatMid). 실물은 요크 솔기가 겉 면·안 접힘 겹을 한 번에 박아
  //   안 접힘이 '요크 솔기선 위, 박스 끝에서 옆 면 쪽으로 f, 옆 면 한 겹 아래'에 고정된다 → 그 자리를 고정점(mesh.pleatTacks)으로 넘긴다:
  //   목표점 = 옆 면 윗변(솔기선)의 첫 두 점 e0(박스 끝)·e1 사이 패턴 거리 f 자리 − 몸 바깥 방향 × depthMm(겹 두께). solver가 솔기처럼 당긴다.
  //   (17.8mm 메쉬에서는 가운데 점과 옆 면이 이웃이라 자기 충돌로는 겹 순서를 못 잡는다 — 강제 쌍 시험은 옆 면 기울기가 갈려 실패, 로그 참고)
  //   ul = { edges: [플리트 변 id…], under: { 플리트 변 id: 옆 면 변 id }, foldMm: f, depthMm }
  for (const pc of mesh.pieces) {
    const info = garment.pieces.find((p) => p.id === pc.id), ul = info?.placement?.underlay
    if (!ul) continue
    const pt = mesh.pleatTacks || (mesh.pleatTacks = [])
    for (const eid of ul.edges) {
      const v = mesh.vtxOfEdge[eid] || [], face = mesh.vtxOfEdge[ul.under[eid]] || []
      if (v.length < 3 || face.length < 2) continue
      const near = (u) => Math.min(...[v[0], v.at(-1)].map((w) => Math.hypot(rest[2 * u] - rest[2 * w], rest[2 * u + 1] - rest[2 * w + 1])))
      const fo = near(face[0]) < near(face.at(-1)) ? face : face.slice().reverse()
      const e0 = fo[0], e1 = fo[1], u = Math.min(1, ul.foldMm / (Math.hypot(rest[2 * e1] - rest[2 * e0], rest[2 * e1 + 1] - rest[2 * e0 + 1]) || 1))
      for (const i of v.slice(1, -1)) {
        pt.push({ i, e0, e1, u, depth: ul.depthMm })
        const Q = [0, 1, 2].map((q) => X[3 * e0 + q] * (1 - u) + X[3 * e1 + q] * u) // 배치: 목표점(몸 쪽 depth)
        col.sdf(Q[0], Q[1], Q[2], gg); for (let q = 0; q < 3; q++) X[3 * i + q] = Q[q] - gg[q] * ul.depthMm
      }
    }
  }
  return X
}
/** 층 사이 간격(mm): 옷 두께 3mm 기준 1~1.5배(td-fix-01 5절) */
export const LAYER_GAP = 4

/** 서로 다른 조각의 (솔기 아닌) 점이 MIN_GAP보다 가까우면 벌린다. 같은 자리면 몸 바깥 방향으로 한쪽만 올린다. */
export const MIN_GAP = 2.5
export function separatePieces(mesh, X, col, passes = 8) {
  const seamV = new Set()
  for (const s of mesh.seams) for (const v of s.pairs) seamV.add(v)
  const g = new Float64Array(3), cell = MIN_GAP * 2
  for (let p = 0; p < passes; p++) {
    const grid = new Map()
    for (let i = 0; i < mesh.n; i++) {
      const key = `${Math.floor(X[3 * i] / cell)},${Math.floor(X[3 * i + 1] / cell)},${Math.floor(X[3 * i + 2] / cell)}`
      if (!grid.has(key)) grid.set(key, []); grid.get(key).push(i)
    }
    let moved = 0
    for (let i = 0; i < mesh.n; i++) {
      if (seamV.has(i)) continue
      const cx = Math.floor(X[3 * i] / cell), cy = Math.floor(X[3 * i + 1] / cell), cz = Math.floor(X[3 * i + 2] / cell)
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++) for (const j of grid.get(`${cx + dx},${cy + dy},${cz + dz}`) || []) {
        if (j <= i || seamV.has(j) || mesh.pieceOf[i] === mesh.pieceOf[j]) continue
        let vx = X[3 * i] - X[3 * j], vy = X[3 * i + 1] - X[3 * j + 1], vz = X[3 * i + 2] - X[3 * j + 2]
        const d = Math.hypot(vx, vy, vz)
        if (d >= MIN_GAP) continue
        if (d < 1e-6) { col.sdf(X[3 * i], X[3 * i + 1], X[3 * i + 2], g); vx = g[0]; vy = g[1]; vz = g[2] } else { vx /= d; vy /= d; vz /= d }
        const k = (MIN_GAP - d) / 2 + 0.2
        X[3 * i] += vx * k; X[3 * i + 1] += vy * k; X[3 * i + 2] += vz * k
        X[3 * j] -= vx * k; X[3 * j + 1] -= vy * k; X[3 * j + 2] -= vz * k
        moved++
      }
    }
    if (!moved) break
  }
  // 벌리다가 몸 안으로 들어간 점은 다시 밖으로
  for (let i = 0; i < mesh.n; i++) {
    const d = col.sdf(X[3 * i], X[3 * i + 1], X[3 * i + 2], g)
    if (d < THICK + 1) { const k = THICK + 1 - d; X[3 * i] += g[0] * k; X[3 * i + 1] += g[1] * k; X[3 * i + 2] += g[2] * k }
  }
}

/** 몸 침투 점 수(거리 < THICK − 0.5)와 최소 거리 */
export function penetration(X, collider, n = X.length / 3, thick = THICK) {
  let bad = 0, min = 1e9
  for (let i = 0; i < n; i++) {
    const d = collider.sdf(X[3 * i], X[3 * i + 1], X[3 * i + 2])
    if (d < min) min = d
    if (d < thick - 0.5) bad++
  }
  return { count: bad, minDist: min }
}
