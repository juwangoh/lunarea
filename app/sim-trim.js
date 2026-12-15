// 셔츠 그리는 층(docs/shirt-3d-detail.md R1·R2·R3): 시뮬 결과는 그대로 두고, 그 위에 덧단·단추·솔기 박음질·솔기 음영과 우븐 재질을 얹는다.
//  - 모든 표시는 garment.sim 조각 좌표(2D, mm)에서 위치를 정하고, 그 점이 들어 있는 천 삼각형의 무게중심 좌표(a,b,c,wa,wb,wc)로 묶는다.
//    매 프레임 천 위치·법선(솔기 잇기·3mm 띄움까지 끝난 화면 값)에서 다시 계산하므로 천과 같이 움직인다.
//  - 2D 좌표 ↔ 메쉬 점 대응은 engine/sim/mesh.mjs buildMesh를 화면에서 한 번 더 돌린 결과(rest)를 쓴다(워커·캐시와 같은 입력 → 같은 메쉬, 다르면 그리지 않음).
//  - 순수 계산 + three 객체. 브라우저(app/sim-view.js)와 Node 검사(test/sim-trim.mjs)가 같이 쓴다.
import * as THREE from 'three'
import { createParts3D } from './sim-parts.js' // 12/14 T1: 부자재 3D(포켓 · 플랩 · 단추 · 리벳 · 라벨) — 티 · 셔츠 공용

// 그리는 값(미감 조정은 여기서). 길이 mm
export const TRIM = {
  stitchIn: 1,          // 솔기에서 박음질까지(지시서 R2: 1mm 안쪽)
  stitchOn: 2.2, stitchOff: 1.3, stitchW: 0.8, stitchLift: 0.45, stitchColor: '#9E9E98',
  stitchFade: { near: 2400, far: 6000, min: 0.3 }, // 카메라 거리(mm)별 박음질 불투명도: CLOSE(약 2.0m) 1 → FRONT 전신(약 6.7m) 0.3 — 전신에서는 은은하게
  shadeW: 4, shadeA: 0.11, shadeLift: 0.3,                      // 솔기 쪽 얕은 음영(양쪽 4mm에 걸쳐 0으로)
  placketShadeW: 3.5, placketShadeA: 0.24, placketEdgeW: 0.6, placketEdgeA: 0.32, // 덧단 단 그림자
  button: { d: 11, h: 1.6, gap: 0.15, color: '#D3D3CE' },        // 납작 원판. 지름 11mm는 가정(패턴에 단추 크기 값 없음, 셔츠 앞단추 표준 18L ≈ 11.5mm)
}

/** R2 대상 솔기(garment.sim 솔기 id → 박음질이 놓일 쪽 변). 커프 구간 경계는 솔기가 아니라 소매 안 구간(simZones cuff)이라 따로 만든다 */
export function trimTargets(garment) {
  const sim = garment.sim, has = (id) => sim.seams.some((s) => s.id === id), T = []
  const add = (id, stitch, shade) => { if (has(id)) T.push({ id, stitch, shade }) }
  add('yoke.back', ['yoke.bottom'], ['back.top'])                            // 요크: 요크 쪽
  for (const s of ['R', 'L']) {
    add(`shoulder.${s}`, [`yoke.shoulder${s}`], [`front.shoulder${s}`])      // 어깨: 요크 쪽
    add(`armhole.${s}.front`, [`front.armhole${s}`], [`sleeve${s}.capF`])    // 진동: 몸판 쪽
    add(`armhole.${s}.back`, [`yoke.armhole${s}`, `back.armhole${s}`], [`sleeve${s}.capB`])
    add(`side.${s}`, [`back.side${s}`], [`front.side${s}`])                  // 옆선: 뒤판 쪽
    add(`sleeveSide.${s}`, [`sleeve${s}.sideB`], [`sleeve${s}.sideF`])        // 소매 밑
  }
  const zone = sim.pieces.find((p) => p.id === 'sleeveR')?.simZones?.find((z) => z.name === 'cuff')
  if (zone) for (const s of ['R', 'L']) T.push({ id: `cuff.${s}`, cuffY: zone.y0, piece: `sleeve${s}` }) // A단계: 커프 구간 경계(커프 쪽)
  for (const s of ['R', 'L']) { // B단계: 커프 따로(커프 쪽). 12/1 커프 수정: 붙임 변·소매단이 구간으로 나뉘면 솔기의 변 목록을 그대로 쓴다
    const sm = sim.seams.find((x) => x.id === `cuff.${s}`)
    if (sm && Array.isArray(sm.a)) T.push({ id: `cuff.${s}`, stitch: sm.a, shade: sm.b.map((e) => e.replace('~', '')) })
    else add(`cuff.${s}`, [`cuff${s}.attach`], [`sleeve${s}.hem`])
  }
  add('collar', ['collarStand.top'], ['collar.attach']) // B단계: 깃 다는 솔기(스탠드 위 변 쪽)
  add('neck', ['collarStand.neck'], ['front.neckL', 'yoke.neckL', 'yoke.neckR', 'front.neckR']) // 스탠드: 스탠드 쪽
  return T
}

// R3(12/12) 티셔츠(니트) 솔기 박음질 — 작업지시서 봉제 사양(engine/draft/sewspec.mjs)과 같은 스티치를 겉에서 보이는 모양대로
//  - 어깨·옆·진동·소매 밑 = 504 3사 오버록(SPI 12): 겉에 윗실 박음질이 없고 솔기 골에 바늘실만 비친다 → 솔기 0.7mm 안, 가늘고 촘촘한 한 줄(시접이 넘어간 쪽)
//  - 넥밴드 달기 위 = 406 2침 커버스티치: 몸판 쪽 1.5mm·4.7mm(게이지 1/8″ = 3.2mm)
//  - 밑단·소매단 = 406 2침 커버스티치: 접음 3cm(seamAllowance.hem) 안, 시접 끝 1mm 아래 바늘 + 그 아래 게이지 1/4″(6.4mm) 바늘. 시접 끝(두 겹 → 한 겹)에 옅은 단 그림자
//  땀 길이 = 25.4/12 = 2.12mm(SPI 12) = 실 1.5 + 바늘구멍 0.62
export const TEE_STITCH = {
  overlock: { at: 0.7, on: 1.5, off: 0.62, w: 0.55 },
  cover: { on: 1.5, off: 0.62, w: 0.8 },
  neckIn: 1.5, neckGauge: 3.2, hemTop: 1, hemGauge: 6.4, ridgeW: 2.5, ridgeA: 0.07,
}
export function teeTargets(garment) {
  const S = TEE_STITCH, T = [], hemOf = (pid) => garment.pieces.find((p) => p.id === pid)?.seamAllowance?.hem ?? 30
  const ov = (id, edges) => T.push({ id, kind: 'overlock', edges, at: [S.overlock.at], st: S.overlock })
  for (const s of ['R', 'L']) {
    ov(`shoulder.${s}`, [`back.shoulder${s}`])                                  // 시접 뒤로
    ov(`side.${s}`, [`back.side${s}`])                                          // 시접 뒤로
    ov(`armhole.${s}.front`, [`front.armhole${s}`]); ov(`armhole.${s}.back`, [`back.armhole${s}`]) // 시접 몸판 쪽
    ov(`sleeveSide.${s}`, [`sleeve${s}.sideB`])
  }
  for (const p of ['front', 'back']) T.push({ id: `neck.${p}`, kind: 'cover', edges: [`${p}.neckL`, `${p}.neckR`], at: [S.neckIn, S.neckIn + S.neckGauge], st: S.cover })
  const hem = (id, edge, pid) => { const H = hemOf(pid), up = H - S.hemTop; T.push({ id, kind: 'cover', edges: [edge], at: [up - S.hemGauge, up], st: S.cover, ridge: H }) }
  hem('hem.front', 'front.hem', 'front'); hem('hem.back', 'back.hem', 'back')
  for (const s of ['R', 'L']) hem(`cuff.${s}`, `sleeve${s}.cuff`, `sleeve${s}`)
  return T
}

// ---------- 2D 점 → 천 삼각형 (조각별 격자) ----------
function locator(rest) {
  const R = rest.rest, T = rest.tris, cell = 12
  const grids = rest.pieces.map((pc) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (let v = pc.v0; v < pc.v0 + pc.nv; v++) { x0 = Math.min(x0, R[2 * v]); x1 = Math.max(x1, R[2 * v]); y0 = Math.min(y0, R[2 * v + 1]); y1 = Math.max(y1, R[2 * v + 1]) }
    const nx = Math.max(1, Math.ceil((x1 - x0) / cell)), ny = Math.max(1, Math.ceil((y1 - y0) / cell)), g = Array.from({ length: nx * ny }, () => [])
    for (let t = pc.t0; t < pc.t0 + pc.nt; t++) {
      const a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2]
      const tx0 = Math.min(R[2 * a], R[2 * b], R[2 * c]), tx1 = Math.max(R[2 * a], R[2 * b], R[2 * c]), ty0 = Math.min(R[2 * a + 1], R[2 * b + 1], R[2 * c + 1]), ty1 = Math.max(R[2 * a + 1], R[2 * b + 1], R[2 * c + 1])
      for (let i = Math.max(0, Math.floor((tx0 - x0) / cell)); i <= Math.min(nx - 1, Math.floor((tx1 - x0) / cell)); i++)
        for (let j = Math.max(0, Math.floor((ty0 - y0) / cell)); j <= Math.min(ny - 1, Math.floor((ty1 - y0) / cell)); j++) g[j * nx + i].push(t)
    }
    return { x0, y0, nx, ny, g, pc }
  })
  const bary = (t, x, y) => {
    const a = T[3 * t], b = T[3 * t + 1], c = T[3 * t + 2]
    const ax = R[2 * a], ay = R[2 * a + 1], bx = R[2 * b], by = R[2 * b + 1], cx = R[2 * c], cy = R[2 * c + 1]
    const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
    const wa = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d, wb = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
    return [a, b, c, wa, wb, 1 - wa - wb]
  }
  /** 조각 pi 안의 (x,y) → {a,b,c,wa,wb,wc, inside}. 밖이면 가장 가까운 삼각형의 경계로 당긴 좌표 */
  return (pi, x, y) => {
    const G = grids[pi], i = Math.floor((x - G.x0) / cell), j = Math.floor((y - G.y0) / cell)
    if (i >= 0 && j >= 0 && i < G.nx && j < G.ny) for (const t of G.g[j * G.nx + i]) {
      const r = bary(t, x, y)
      if (r[3] >= -1e-6 && r[4] >= -1e-6 && r[5] >= -1e-6) return { a: r[0], b: r[1], c: r[2], wa: r[3], wb: r[4], wc: r[5], inside: true }
    }
    // 밖: 조각 삼각형 중 가장 가까운 것(경계로 당김)
    let best = null, bd = Infinity
    for (let t = G.pc.t0; t < G.pc.t0 + G.pc.nt; t++) {
      const r = bary(t, x, y)
      let wa = Math.max(0, r[3]), wb = Math.max(0, r[4]), wc = Math.max(0, r[5]); const s = wa + wb + wc; wa /= s; wb /= s; wc /= s
      const px = wa * R[2 * r[0]] + wb * R[2 * r[1]] + wc * R[2 * r[2]], py = wa * R[2 * r[0] + 1] + wb * R[2 * r[1] + 1] + wc * R[2 * r[2] + 1]
      const d = (px - x) ** 2 + (py - y) ** 2
      if (d < bd) { bd = d; best = { a: r[0], b: r[1], c: r[2], wa, wb, wc, inside: false } }
    }
    return best
  }
}

// ---------- 2D 선 도구 ----------
const polyLen = (L) => { let s = 0; for (let i = 1; i < L.length; i++) s += Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]); return s }
/** 선 L을 따라 거리 s의 점과 접선 */
function walker(L) {
  const cum = [0]; for (let i = 1; i < L.length; i++) cum.push(cum[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]))
  return (s) => {
    let i = 1; while (i < L.length - 1 && cum[i] < s) i++
    const seg = cum[i] - cum[i - 1] || 1, t = Math.min(1, Math.max(0, (s - cum[i - 1]) / seg))
    const dx = (L[i][0] - L[i - 1][0]) / seg, dy = (L[i][1] - L[i - 1][1]) / seg
    return [L[i - 1][0] + (L[i][0] - L[i - 1][0]) * t, L[i - 1][1] + (L[i][1] - L[i - 1][1]) * t, dx, dy]
  }
}
/** 점마다 선의 왼쪽 법선(앞뒤 선분 평균) */
function offsetLine(L, d) {
  return L.map((p, i) => {
    const a = L[Math.max(0, i - 1)], b = L[Math.min(L.length - 1, i + 1)]
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1
    return [p[0] - (dy / l) * d, p[1] + (dx / l) * d]
  })
}

/** opts(12/14 T1): { parts3d: false면 부자재 3D 층을 안 만들고 예전 셔츠 부품 점선(partsTrim)으로 · clothMat · uvTile · knit } */
export function createTrim(garment, rest, outSign, opts = {}) {
  const tee = !garment.sim // R3(12/12): garment.sim이 없는 옷(티셔츠)은 솔기 박음질만(teeTargets). 덧단·단추·부자재는 셔츠 경로 그대로
  const loc = locator(rest), pidx = Object.fromEntries(rest.pieces.map((p, i) => [p.id, i])), R = rest.rest
  const edgeLine = (id) => { const v = rest.vtxOfEdge[id]; return v ? v.map((k) => [R[2 * k], R[2 * k + 1]]) : null }
  const chain = (ids) => { const out = []; for (const id of ids) { let L = edgeLine(id); if (!L) return null; if (out.length) { const e = out.at(-1); if (Math.hypot(L.at(-1)[0] - e[0], L.at(-1)[1] - e[1]) < Math.hypot(L[0][0] - e[0], L[0][1] - e[1])) L = L.slice().reverse(); out.push(...L.slice(1)) } else out.push(...L) } return out }
  const pieceOfEdge = (id) => pidx[id.split('.')[0]]
  const log = []
  // 묶음(점마다 a,b,c,w3,띄움)
  const B = { a: [], b: [], c: [], w: [], off: [] }
  const bind = (pi, x, y, off) => { const r = loc(pi, x, y); B.a.push(r.a); B.b.push(r.b); B.c.push(r.c); B.w.push(r.wa, r.wb, r.wc); B.off.push(off); return B.a.length - 1 }
  const insidePiece = (pi, x, y) => loc(pi, x, y).inside
  /** 안쪽(조각 쪽) 부호: 선 왼쪽 2mm 점들이 조각 안인 비율 */
  const inwardSign = (pi, L) => { const O = offsetLine(L, 2); let k = 0; O.forEach((p) => { if (insidePiece(pi, p[0], p[1])) k++ }); return k * 2 >= O.length ? 1 : -1 }

  // ---- 박음질(점선 띠): stitch 메쉬. 점선 하나 = 사각형 하나 ----
  const S = { idx: [], v: [] }, lines = []
  const dashLine = (id, kind, pi, L, st = null) => { // st = { on, off, w } (티 스티치). 없으면 TRIM 값 그대로(셔츠 출력 불변)
    const ON = st?.on ?? TRIM.stitchOn, OFF = st?.off ?? TRIM.stitchOff
    const len = polyLen(L), W = walker(L), per = ON + OFF, hw = (st?.w ?? TRIM.stitchW) / 2
    let n = 0
    for (let s = OFF / 2; s + ON <= len - OFF / 2 + 1e-6; s += per) {
      const p0 = W(s), p1 = W(s + ON)
      const q = [[p0, -hw], [p0, hw], [p1, -hw], [p1, hw]].map(([p, o]) => bind(pi, p[0] - p[3] * o, p[1] + p[2] * o, TRIM.stitchLift))
      const k = S.v.length; S.v.push(...q); S.idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); n++
    }
    lines.push({ id, kind, piece: rest.pieces[pi].id, lenMm: +len.toFixed(1), dashes: n })
  }
  // ---- 음영(투명 검정 띠, 꼭짓점 알파): shade 메쉬 ----
  const H = { idx: [], v: [], alpha: [] }
  const shadeBand = (pi, L, sign, w, a0, step = 4) => {
    const len = polyLen(L); if (len < 1) return
    const W = walker(L), n = Math.max(1, Math.round(len / step)), k0 = H.v.length
    for (let i = 0; i <= n; i++) {
      const p = W((i / n) * len), nx = -p[3] * sign, ny = p[2] * sign
      H.v.push(bind(pi, p[0], p[1], TRIM.shadeLift)); H.alpha.push(a0)
      H.v.push(bind(pi, p[0] + nx * w, p[1] + ny * w, TRIM.shadeLift)); H.alpha.push(0)
    }
    for (let i = 0; i < n; i++) { const a = k0 + 2 * i; H.idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3) }
  }

  // R2 솔기
  const targets = tee ? [] : trimTargets(garment)
  for (const tg of targets) {
    if (tg.cuffY != null) { // 커프 구간 경계: 소매 안 가로선(y = 커프 위 변), 커프 쪽(+y) 1mm
      const pi = pidx[tg.piece], pc = rest.pieces[pi]
      // 커프 위 변 높이에서 소매 조각 안에 드는 가로 구간(메쉬 점이 그 높이에 꼭 있지는 않다: 변 점은 등간격 재표본)
      let x0 = Infinity, x1 = -Infinity, bx0 = Infinity, bx1 = -Infinity
      for (let v = pc.v0; v < pc.v0 + pc.nv; v++) { bx0 = Math.min(bx0, R[2 * v]); bx1 = Math.max(bx1, R[2 * v]) }
      for (let x = bx0; x <= bx1; x += 0.5) if (insidePiece(pi, x, tg.cuffY) && insidePiece(pi, x, tg.cuffY + TRIM.stitchIn)) { x0 = Math.min(x0, x); x1 = Math.max(x1, x) }
      if (!(x1 > x0)) { log.push(`${tg.id}: 커프 경계 점 없음`); continue }
      const L = []; for (let x = x0; x <= x1 + 1e-6; x += 3) L.push([Math.min(x, x1), tg.cuffY])
      dashLine(tg.id, 'seam', pi, offsetLine(L, TRIM.stitchIn)) // 선 방향 +x → 왼쪽 법선 (0, +1) = 커프 쪽(+y)
      shadeBand(pi, L, 1, TRIM.shadeW, TRIM.shadeA); shadeBand(pi, L, -1, TRIM.shadeW, TRIM.shadeA * 0.8)
      continue
    }
    const L = chain(tg.stitch), pi = pieceOfEdge(tg.stitch[0])
    if (!L) { log.push(`${tg.id}: 변 ${tg.stitch} 없음`); continue }
    const sg = inwardSign(pi, L)
    dashLine(tg.id, 'seam', pi, offsetLine(L, sg * TRIM.stitchIn))
    shadeBand(pi, L, sg, TRIM.shadeW, TRIM.shadeA)
    for (const e of tg.shade) { const M = edgeLine(e), pj = pieceOfEdge(e); if (M) shadeBand(pj, M, inwardSign(pj, M), TRIM.shadeW, TRIM.shadeA) }
  }

  // R3 티셔츠 솔기 박음질(TEE_STITCH 주석 = 근거)
  // 넥 좌우 변은 둘 다 CF에서 시작한다 → chain(뒤 변만 뒤집음)으로는 지그재그가 된다. 첫 변도 맞닿는 쪽으로 뒤집는다
  const chainAny = (ids) => { const Ls = ids.map(edgeLine); if (Ls.some((x) => !x)) return null; let out = Ls[0].slice(); const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1])
    for (const M0 of Ls.slice(1)) { let M = M0; const e = Math.min(d(out.at(-1), M[0]), d(out.at(-1), M.at(-1))), s0 = Math.min(d(out[0], M[0]), d(out[0], M.at(-1))); if (s0 < e) out.reverse(); if (d(out.at(-1), M.at(-1)) < d(out.at(-1), M[0])) M = M.slice().reverse(); out.push(...M.slice(1)) }
    return out }
  if (tee) for (const tg of teeTargets(garment)) {
    const L = chainAny(tg.edges), pi = pieceOfEdge(tg.edges[0])
    if (!L || pi == null) { log.push(`${tg.id}: 변 ${tg.edges} 없음`); continue }
    const sg = inwardSign(pi, L)
    tg.at.forEach((d, k) => dashLine(tg.at.length > 1 ? `${tg.id}.${k + 1}` : tg.id, tg.kind, pi, offsetLine(L, sg * d), tg.st))
    if (tg.ridge) shadeBand(pi, offsetLine(L, sg * tg.ridge), sg, TEE_STITCH.ridgeW, TEE_STITCH.ridgeA) // 시접 끝 단(두 겹 → 한 겹)
  }

  // R1 덧단: 닫힌 앞판(front)의 CF(x = 0) ± 덧단 폭/2. 덧단 폭 = garment.measured.placketWidth(단춧구멍 쪽 덧단, frontL)
  const fi = pidx.front, pw = garment.measured?.placketWidth
  let shadowSide = 0
  if (fi != null && pw > 0) {
    const half = pw / 2
    // 남성 셔츠: 왼 앞판 덧단(단춧구멍 쪽)이 위로 덮고, 그 바깥 단은 착용자 오른쪽에 놓인다.
    // 몸 좌표는 z 앞(+)·y 위(+)인 three 오른손 좌표라 앞을 보는 사람(+z)의 실제 오른손은 −x다(engine 이름 R = +x와 반대, 몸이 좌우 대칭이라 다른 곳엔 드러나지 않음).
    // 대리 앞판 x = 세계 x(같은 방향, test/sim-trim.mjs 확인) → 그림자는 −x 단
    shadowSide = -1
    const vline = (x) => { // 앞판 안에 들어가는 세로 구간(위아래 끝 1mm 남김)
      const pts = []; for (let y = 0; y <= 760; y += 2) if (insidePiece(fi, x, y) && insidePiece(fi, x, y - 1.2) && insidePiece(fi, x, y + 1.2)) pts.push([x, y])
      return pts.length > 1 ? [pts[0], pts.at(-1)] : null
    }
    for (const sx of [-1, 1]) { const L = vline(sx * (half - TRIM.stitchIn)); if (L) dashLine(`placket.${sx > 0 ? 'edge' : 'fold'}`, 'placket', fi, L) }
    const E = vline(shadowSide * half)
    if (E) {
      const len = E[1][1] - E[0][1], L = []; for (let i = 0; i <= Math.round(len / 4); i++) L.push([E[0][0], E[0][1] + (len * i) / Math.round(len / 4)])
      // 선 방향 +y → 왼쪽 법선 (−1, 0)·… offsetLine 식에서 (x − dy·d) → +x 쪽은 sign −1
      shadeBand(fi, L, -shadowSide, TRIM.placketShadeW, TRIM.placketShadeA)               // 덧단 밖(덮이는 쪽)으로 그림자
      shadeBand(fi, L, -shadowSide, TRIM.placketEdgeW, TRIM.placketEdgeA, 4)               // 단 자체의 가는 어두운 선
      shadeBand(fi, L, shadowSide, TRIM.placketEdgeW * 0.6, TRIM.placketEdgeA * 0.5, 4)
      lines.push({ id: 'placket.shadow', kind: 'placketShadow', piece: 'front', lenMm: +len.toFixed(1), dashes: 1 })
    } else log.push('덧단 단 그림자: 앞판 안 구간 없음')
  } else if (!tee) log.push(`덧단: front 조각(${fi}) 또는 덧단 폭(${pw}) 없음 → 그리지 않음`)

  // R1 단추: 앞 = frontR.marks.buttons(CF, 패턴 값 그대로) · 스탠드 = collarStand.marks.buttons · 커프 = cuffR.marks.buttons[0]을 소매 커프 구간으로(1개씩)
  const get = (id) => garment.pieces.find((p) => p.id === id)
  const buttons = [], r = TRIM.button.d / 2
  const addButton = (id, pi, x, y, wrap, opt = {}) => {
    const r = opt.r ?? TRIM.button.d / 2 // 부품 통합 B: 리벳은 반지름이 다르다(기본은 단추 그대로)
    if (pi == null) { log.push(`단추 ${id}: 조각 없음`); return }
    const c = bind(pi, x, y, 0), rim = []
    for (let k = 0; k < 16; k++) { const a = (k / 16) * 2 * Math.PI; let px = x + Math.cos(a) * r, py = y + Math.sin(a) * r; if (wrap) px = wrap(px); rim.push(bind(pi, px, py, 0)) }
    // 원판 안에 든 메쉬 점(능선이 원판 아래로 솟는 것까지 막는다)
    const pc = rest.pieces[pi], inner = []
    for (let v = pc.v0; v < pc.v0 + pc.nv; v++) if (Math.hypot(R[2 * v] - x, R[2 * v + 1] - y) <= r + 1) inner.push(v)
    buttons.push({ id, piece: pc.id, at: [x, y], c, rim, inner, pose: null, r, ...(opt.kind ? { kind: opt.kind } : {}) })
  }
  if (!tee) { // 단추: 셔츠만
  const fR = get('frontR')
  if (fR?.marks?.buttons?.length) fR.marks.buttons.forEach((b, i) => addButton(`front.${i + 1}`, fi, b.x, b.y))
  else log.push('앞 단추: frontR.marks.buttons 없음 → 그리지 않음')
  const st = get('collarStand'), si = pidx.collarStand
  if (st?.marks?.buttons?.length && si != null) {
    // 대리 스탠드는 CF~CF 고리(두 CF 끝이 stand.join으로 이어짐). 단추 둘레가 CF 밖으로 나가면 반대쪽 끝으로 넘긴다
    const xs = st.marks.cf.map((p) => p.x), lo = Math.min(...xs), hi = Math.max(...xs)
    st.marks.buttons.forEach((b, i) => addButton(`stand.${i + 1}`, si, Math.min(hi, Math.max(lo, b.x)), b.y, (px) => (px < lo ? px + (hi - lo) : px > hi ? px - (hi - lo) : px)))
  } else log.push('스탠드 단추: collarStand.marks.buttons 없음')
  const cuff = get('cuffR'), zone = garment.sim.pieces.find((p) => p.id === 'sleeveR')?.simZones?.find((z) => z.name === 'cuff')
  if (cuff?.marks?.buttons?.length && pidx.cuffR != null) { // B단계: 커프가 시뮬 조각 → 패턴 좌표 그대로(왼 커프는 x 대칭)
    // 12/1 커프 수정(C1): 두 끝이 겹치면(sim.tacks) 단추는 위 겹(단춧구멍 자리)에서 보인다 — 단추 끝은 그 아래에 고정점으로 붙어 있다
    const b = garment.sim.tacks?.length && cuff.marks.buttonholes?.length ? cuff.marks.buttonholes[0] : cuff.marks.buttons[0]
    addButton('cuff.R', pidx.cuffR, b.x, b.y); addButton('cuff.L', pidx.cuffL, -b.x, b.y)
  } else if (cuff?.marks?.buttons?.length && zone) {
    // 커프 2D(x 0→Lc, y 0 = 손목 쪽 바깥 변 → Hc = 소매에 다는 변) → 대리 소매(소매단 폭 = 커프 길이, x −Lc/2…+Lc/2, 커프 구간 y0 = 커프 위 변)
    // 커프 다는 변(BR → BL, x Lc → 0)이 소매단(+x → −x)과 짝(cuff.R 솔기)이라 x는 그대로 옮긴다. 이즈(플리트)는 대리 세트에 없어 선형 대응
    const cx = cuff.outline.map((o) => o.x), cy = cuff.outline.map((o) => o.y), Lc = Math.max(...cx) - Math.min(...cx), Hc = Math.max(...cy) - Math.min(...cy)
    const b = cuff.marks.buttons[0], sx = b.x - Math.min(...cx) - Lc / 2, sy = zone.y0 + (Hc - (b.y - Math.min(...cy)))
    addButton('cuff.R', pidx.sleeveR, sx, sy); addButton('cuff.L', pidx.sleeveL, -sx, sy)
  } else log.push('커프 단추: cuffR.marks.buttons 또는 커프 구간 없음')
  }

  // 부품(12/2 통합 B, engine/parts/merge.mjs partsTrimData): garment.partsTrim = { paths:[{piece, path, closed, type}], discs:[{piece, at, d}] }. 없으면 아무것도 안 그린다(기존 출력 그대로)
  //  - 포켓·라벨·플랩 윤곽: 윤곽 안쪽 2mm 박음질 점선 + 바깥 얕은 그림자 + 윤곽선. 리벳: 작은 금속 원판(단추와 같은 방식으로 천 위에 얹음)
  const partStats = { paths: 0, discs: 0, outside: 0 }
  // 12/14 T1: garment.partsTrim3d가 있으면 부자재 3D 층(app/sim-parts.js)이 그린다(티 포함). 스위치(opts.parts3d === false · 화면 ?trim3d=0)면 예전 경로 그대로
  const p3opt = { clothMat: opts.clothMat, uvTile: opts.uvTile, knit: opts.knit ?? garment.fabric?.type === 'knit', stitchColor: TRIM.stitchColor }
  const make3d = (data) => (opts.parts3d !== false && data ? createParts3D(data, rest, outSign, loc, p3opt) : null)
  let p3d = make3d(garment.partsTrim3d)
  const pt = tee || p3d ? null : garment.partsTrim // 티 3D 부자재는 예전 경로에서는 안 그림(app/workbench.js 안내 문구와 같게)
  if (pt) {
    const pidxOf = (id) => pidx[id] ?? pidx[String(id).replace(/[LR]$/, '')] // 호스트 frontL·frontR → 대리 앞판 front
    const area = (L) => { let a = 0; for (let i = 0; i < L.length; i++) { const p = L[i], q = L[(i + 1) % L.length]; a += p[0] * q[1] - q[0] * p[1] } return a }
    for (const ph of pt.paths || []) {
      const pi = pidxOf(ph.piece); if (pi == null) { log.push(`부품 ${ph.id}: 조각 ${ph.piece} 없음`); continue }
      const base = ph.closed ? [...ph.path, ph.path[0]] : ph.path
      const L = []; for (let i = 0; i < base.length - 1; i++) { const a = base[i], b = base[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4)); for (let k = 0; k < n; k++) L.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]) }
      L.push(base.at(-1))
      const sg = ph.closed ? (area(ph.path) > 0 ? 1 : -1) : 1 // 왼쪽 법선이 안쪽을 향하는 부호
      partStats.paths++; L.forEach((p) => { if (!loc(pi, p[0], p[1]).inside) partStats.outside++ })
      dashLine(`part.${ph.id}`, 'part', pi, offsetLine(L, sg * 2))
      shadeBand(pi, L, -sg, 2.5, 0.2); shadeBand(pi, L, sg, 0.6, 0.28)
    }
    for (const d of pt.discs || []) {
      const pi = pidxOf(d.piece); if (pi == null) { log.push(`부품 ${d.id}: 조각 ${d.piece} 없음`); continue }
      addButton(`part.${d.id}`, pi, d.at[0], d.at[1], null, { r: d.d / 2, kind: d.type }); partStats.discs++
    }
  }

  // ---------- three 객체 ----------
  const nB = B.a.length
  const A = Uint32Array.from(B.a), Bb = Uint32Array.from(B.b), C = Uint32Array.from(B.c), Wt = Float32Array.from(B.w), OFF = Float32Array.from(B.off)
  const XP = new Float32Array(nB * 3), XN = new Float32Array(nB * 3) // 묶인 점의 위치(띄움 전)·바깥 법선
  const group = new THREE.Group(); group.name = 'shirt-trim'
  const mk = (list, extra) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(list.v.length * 3), 3).setUsage(THREE.DynamicDrawUsage))
    if (extra) extra(g)
    g.setIndex(list.idx); return g
  }
  const sGeo = mk(S, (g) => g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(S.v.length * 3), 3).setUsage(THREE.DynamicDrawUsage)))
  const sMat = new THREE.MeshStandardMaterial({ color: TRIM.stitchColor, roughness: 0.95, metalness: 0, side: THREE.DoubleSide, transparent: true, depthWrite: false })
  const sMesh = new THREE.Mesh(sGeo, sMat); sMesh.frustumCulled = false; sMesh.name = 'stitch'; sMesh.renderOrder = 2
  const ctr = new THREE.Vector3()
  sMesh.onBeforeRender = (_r, _s, cam) => { // 천 가운데(묶인 점 평균 근처)까지 거리로 불투명도
    const F = TRIM.stitchFade, d = cam.position.distanceTo(ctr), t = Math.min(1, Math.max(0, (d - F.near) / (F.far - F.near)))
    sMat.opacity = 1 - (1 - F.min) * t
  }
  const col = new Float32Array(H.v.length * 4); H.alpha.forEach((a, i) => { col[4 * i + 3] = a })
  const hGeo = mk(H, (g) => g.setAttribute('color', new THREE.BufferAttribute(col, 4)))
  const hMat = new THREE.MeshBasicMaterial({ color: '#000000', vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const hMesh = new THREE.Mesh(hGeo, hMat); hMesh.frustumCulled = false; hMesh.renderOrder = 1; hMesh.name = 'shade'
  const bt = TRIM.button
  const bGeo = new THREE.CylinderGeometry(r, r, bt.h, 28, 1)
  const bMat = new THREE.MeshStandardMaterial({ color: bt.color, roughness: 0.42, metalness: 0 })
  const bMesh = new THREE.InstancedMesh(bGeo, bMat, Math.max(1, buttons.length)); bMesh.count = buttons.length; bMesh.frustumCulled = false; bMesh.name = 'buttons'
  bMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  buttons.forEach((b, k) => bMesh.setColorAt(k, b.kind === 'rivet' ? new THREE.Color(0.62, 0.62, 0.62) : new THREE.Color(1, 1, 1))) // 리벳은 어두운 금속색
  if (bMesh.instanceColor) bMesh.instanceColor.needsUpdate = true
  group.add(hMesh, sMesh, bMesh)
  if (p3d) group.add(p3d.group)

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3(), pv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), sc = new THREE.Vector3(1, 1, 1)
  const stats = { points: nB, stitchQuads: S.idx.length / 6, shadeQuads: H.idx.length / 6, buttons: buttons.length, lines: lines.length, parts: partStats, updMs: 0, updMaxMs: 0, frames: 0, log }
  // phong(a,b,c,wa,wb,wc,P,N,out): 그리는 메쉬가 세분화돼 있으면(app/render-plus.js) 같은 휜 면 위에 놓는다. 없으면 평평한 삼각형(예전과 같음)
  const ph = [0, 0, 0]
  let lastPN = null
  function update(P, N, phong = null) {
    const t0 = performance.now(); lastPN = [P, N, phong]
    for (let i = 0; i < nB; i++) {
      const a = 3 * A[i], b = 3 * Bb[i], c = 3 * C[i], wa = Wt[3 * i], wb = Wt[3 * i + 1], wc = Wt[3 * i + 2], s = outSign ? outSign[A[i]] : 1
      let nx = (wa * N[a] + wb * N[b] + wc * N[c]) * s, ny = (wa * N[a + 1] + wb * N[b + 1] + wc * N[c + 1]) * s, nz = (wa * N[a + 2] + wb * N[b + 2] + wc * N[c + 2]) * s
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l
      XN[3 * i] = nx; XN[3 * i + 1] = ny; XN[3 * i + 2] = nz
      if (phong) { phong(A[i], Bb[i], C[i], wa, wb, wc, P, N, ph); XP[3 * i] = ph[0]; XP[3 * i + 1] = ph[1]; XP[3 * i + 2] = ph[2] }
      else { XP[3 * i] = wa * P[a] + wb * P[b] + wc * P[c]; XP[3 * i + 1] = wa * P[a + 1] + wb * P[b + 1] + wc * P[c + 1]; XP[3 * i + 2] = wa * P[a + 2] + wb * P[b + 2] + wc * P[c + 2] }
    }
    const put = (geo, list, withN) => {
      const p = geo.attributes.position.array, n = withN ? geo.attributes.normal.array : null
      for (let k = 0; k < list.v.length; k++) {
        const i = list.v[k], o = OFF[i]
        p[3 * k] = XP[3 * i] + XN[3 * i] * o; p[3 * k + 1] = XP[3 * i + 1] + XN[3 * i + 1] * o; p[3 * k + 2] = XP[3 * i + 2] + XN[3 * i + 2] * o
        if (n) { n[3 * k] = XN[3 * i]; n[3 * k + 1] = XN[3 * i + 1]; n[3 * k + 2] = XN[3 * i + 2] }
      }
      geo.attributes.position.needsUpdate = true; if (n) geo.attributes.normal.needsUpdate = true
    }
    put(sGeo, S, true); put(hGeo, H, false)
    if (stats.frames === 0) { ctr.set(0, 0, 0); for (let i = 0; i < nB; i++) ctr.x += XP[3 * i] / nB, ctr.y += XP[3 * i + 1] / nB, ctr.z += XP[3 * i + 2] / nB }
    // 단추: 가운데 점 법선 방향으로, 둘레 16점·원판 안 메쉬 점 중 가장 높이 솟은 천 위에 아랫면이 오게(+gap)
    buttons.forEach((bn, k) => {
      const c = bn.c, c0 = [XP[3 * c], XP[3 * c + 1], XP[3 * c + 2]]
      // 원판 기울기 = 둘레 16점이 이루는 면(오목·볼록한 곳에서도 천에 붙도록). 방향은 가운데 점 바깥 법선 쪽
      let n = [0, 0, 0]
      for (let k = 0; k < bn.rim.length; k++) {
        const i = bn.rim[k], j = bn.rim[(k + 1) % bn.rim.length]
        const ux = XP[3 * i] - c0[0], uy = XP[3 * i + 1] - c0[1], uz = XP[3 * i + 2] - c0[2], vx = XP[3 * j] - c0[0], vy = XP[3 * j + 1] - c0[1], vz = XP[3 * j + 2] - c0[2]
        n[0] += uy * vz - uz * vy; n[1] += uz * vx - ux * vz; n[2] += ux * vy - uy * vx
      }
      const nl = Math.hypot(...n), sd = n[0] * XN[3 * c] + n[1] * XN[3 * c + 1] + n[2] * XN[3 * c + 2]
      n = nl > 1e-9 ? n.map((x) => (x / nl) * (sd < 0 ? -1 : 1)) : [XN[3 * c], XN[3 * c + 1], XN[3 * c + 2]]
      let lift = 0
      for (const i of bn.rim) lift = Math.max(lift, (XP[3 * i] - c0[0]) * n[0] + (XP[3 * i + 1] - c0[1]) * n[1] + (XP[3 * i + 2] - c0[2]) * n[2])
      for (const v of bn.inner) lift = Math.max(lift, (P[3 * v] - c0[0]) * n[0] + (P[3 * v + 1] - c0[1]) * n[1] + (P[3 * v + 2] - c0[2]) * n[2])
      const h = lift + bt.gap + bt.h / 2
      pv.set(c0[0] + n[0] * h, c0[1] + n[1] * h, c0[2] + n[2] * h); nv.set(n[0], n[1], n[2]); q.setFromUnitVectors(up, nv)
      sc.set(bn.r / r, 1, bn.r / r); m4.compose(pv, q, sc); bMesh.setMatrixAt(k, m4)
      bn.pose = { c: [pv.x, pv.y, pv.z], n, r: bn.r, h: bt.h, lift }
    })
    bMesh.instanceMatrix.needsUpdate = true
    p3d?.update(P, N, phong)
    const dt = performance.now() - t0
    stats.frames++; stats.updMs = +(stats.updMs + (dt - stats.updMs) / Math.min(stats.frames, 30)).toFixed(3); stats.updMaxMs = +Math.max(stats.updMaxMs, dt).toFixed(3)
  }
  function dispose() { p3d?.dispose(); group.removeFromParent(); for (const o of [sMesh, hMesh, bMesh]) { o.geometry.dispose(); o.material.dispose() } }
  /** 12/14 T1: 부자재만 바뀌었을 때(놓기 · 옮기기 · 떼기 · ⌘Z) 시뮬 없이 부자재 3D 층만 다시 만든다. 지금 천 위치로 바로 얹는다 */
  function setParts(data) {
    p3d?.dispose(); p3d = make3d(data)
    if (p3d) { group.add(p3d.group); if (lastPN) p3d.update(...lastPN) }
    return p3d
  }
  if (log.length) console.warn(tee ? '티 박음질 층:' : '셔츠 그리는 층:', log.join(' · '))
  return { group, update, dispose, buttons, lines, stats, shadowSide, setParts, get parts3d() { return p3d } }
}

// ---------- R3 우븐(평직) 재질: 셔츠에만 ----------
// 노멀 맵 한 장(256px = 32mm 반복). 실 한 올(0.5mm)을 그대로 그리면 화면 픽셀 간격과 겹쳐 물결 무늬(모아레)가 생겼다(DPR 2 CLOSE 캡처).
// → 평직 결은 "올마다 굵기·높이가 조금씩 다른 것(슬럽)"이 2~4mm 폭 줄무늬로 보이는 것만 남긴다: 세로(경사)·가로(위사) 줄, 위치마다 매끄럽게 이어지고 주기 격자 없음.
//    올 단위 요철은 진폭을 낮게(fine) 섞고, 멀면 밉맵이 평평하게 만든다.
export const WOVEN = { tileMm: 32, px: 256, threads: 64, slub: 1, fine: 0.12, normalScale: 0.25, roughness: 0.86, sheen: 0.25, sheenRoughness: 0.85 }
let wovenTex = null
export function wovenNormalMap() {
  if (wovenTex) return wovenTex
  const { px: S, threads: T, slub, fine } = WOVEN, cellPx = S / T
  const rnd = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
  // 올마다 값 → 이웃 3~4올에 걸쳐 부드럽게(주기 T로 이어짐)
  const streak = (seed, w) => { const r = rnd(seed), raw = Array.from({ length: T }, () => r() - 0.5), out = []; for (let i = 0; i < T; i++) { let s = 0, ws = 0; for (let k = -w; k <= w; k++) { const q = Math.cos((k / (w + 1)) * Math.PI / 2); s += raw[(i + k + T) % T] * q; ws += q } out.push(s / ws) } return out }
  const warp = streak(7, 3), weft = streak(11, 3), warpF = streak(19, 0), weftF = streak(23, 0)
  const at = (arr, t) => { const f = t - 0.5, i = Math.floor(f), u = f - i, a = arr[(i % T + T) % T], b = arr[((i + 1) % T + T) % T], w = u * u * (3 - 2 * u); return a + (b - a) * w } // 올 사이 매끄럽게
  const hgt = new Float32Array(S * S)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const tx = (x + 0.5) / cellPx, ty = (y + 0.5) / cellPx
    hgt[y * S + x] = slub * (at(warp, tx) + at(weft, ty)) + fine * (at(warpF, tx) * Math.sin(Math.PI * (ty % 1)) + at(weftF, ty) * Math.sin(Math.PI * (tx % 1)))
  }
  const data = new Uint8Array(S * S * 4), k = 1.6
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const h = (xx, yy) => hgt[((yy + S) % S) * S + ((xx + S) % S)]
    let nx = -(h(x + 1, y) - h(x - 1, y)) * k, ny = -(h(x, y + 1) - h(x, y - 1)) * k, nz = 1
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l
    const o = 4 * (y * S + x); data[o] = Math.round((nx * 0.5 + 0.5) * 255); data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255); data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255); data[o + 3] = 255
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4
  tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true
  return (wovenTex = tex)
}
/** 셔츠 메쉬 uv = 조각 2D 좌표 / 반복 길이(결 = 패턴 세로) */
export function wovenUV(rest) {
  const uv = new Float32Array(rest.n * 2), s = 1 / WOVEN.tileMm
  for (let i = 0; i < rest.n; i++) { uv[2 * i] = rest.rest[2 * i] * s; uv[2 * i + 1] = rest.rest[2 * i + 1] * s }
  return uv
}
