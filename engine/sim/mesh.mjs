// S1 메쉬: Garment JSON 조각 → 평면 삼각분할 + 솔기 짝 점. 순수 JS(Node·브라우저 공용).
// 완성선 기준(시접 제외). 외곽 변은 호 길이로 다시 나누고, 안쪽은 육각 격자 + Delaunay(Bowyer-Watson)로 채운다.
// 넥밴드는 v0에서 접은 상태(fold.y 아래 절반, 1겹)만 격자로 만든다.


const hyp = Math.hypot
// 셔츠(shirt-v1 8-1·8-3 A): 겹 수(layers: 요크·스탠드 2 → 질량·굽힘 배수)와 구간 굽힘 배수(simZones: 소매에 합친 커프 구간 ×3). 없으면(티셔츠) 아무것도 싣지 않는다
const simExtra = (piece) => ({ ...(piece.layers > 1 ? { layers: piece.layers } : {}), ...(piece.simZones ? { zones: piece.simZones } : {}) })

/** outline의 변(from→to)을 촘촘한 폴리라인으로. outline 방향 그대로 */
function edgeDense(piece, e) {
  const O = piece.outline, N = O.length, pts = []
  let i = e.from
  pts.push([O[i].x, O[i].y])
  let guard = 0
  while (i !== e.to && guard++ < N + 1) {
    const j = (i + 1) % N, a = O[i], b = O[j]
    if (b.cp1) {
      for (let k = 1; k <= 48; k++) {
        const t = k / 48, u = 1 - t
        pts.push([u * u * u * a.x + 3 * u * u * t * b.cp1.x + 3 * u * t * t * b.cp2.x + t * t * t * b.x,
          u * u * u * a.y + 3 * u * u * t * b.cp1.y + 3 * u * t * t * b.cp2.y + t * t * t * b.y])
      }
    } else pts.push([b.x, b.y])
    i = j
  }
  return pts
}
const polyLen = (p) => { let L = 0; for (let i = 1; i < p.length; i++) L += hyp(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]); return L }
/** 호 길이 기준으로 n등분한 n+1개 점 */
function resample(p, n) {
  const cum = [0]
  for (let i = 1; i < p.length; i++) cum.push(cum[i - 1] + hyp(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]))
  const L = cum[cum.length - 1], out = []
  let k = 0
  for (let s = 0; s <= n; s++) {
    const d = (s / n) * L
    while (k < cum.length - 2 && cum[k + 1] < d) k++
    const seg = cum[k + 1] - cum[k] || 1, t = Math.min(1, Math.max(0, (d - cum[k]) / seg))
    out.push([p[k][0] + (p[k + 1][0] - p[k][0]) * t, p[k][1] + (p[k + 1][1] - p[k][1]) * t])
  }
  out[0] = p[0].slice(); out[n] = p[p.length - 1].slice()
  return out
}
/** 큰 나머지 방식으로 total을 길이 비율대로 나눈다(각 ≥1) */
function split(total, lens) {
  const k = lens.length, sum = lens.reduce((a, b) => a + b, 0)
  total = Math.max(total, k)
  const raw = lens.map((l) => (total * l) / sum), out = raw.map((r) => Math.max(1, Math.floor(r)))
  let rest = total - out.reduce((a, b) => a + b, 0)
  const order = raw.map((r, i) => [r - Math.floor(r), i]).sort((a, b) => b[0] - a[0])
  for (let q = 0; rest > 0; q = (q + 1) % k, rest--) out[order[q][1]]++
  for (let q = k - 1; rest < 0; q = (q - 1 + k) % k) if (out[q] > 1) { out[q]--; rest++ }
  return out
}

function pip(poly, x, y) { // 점이 다각형 안인가
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j]
    if ((a[1] > y) !== (b[1] > y) && x < ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]) + a[0]) c = !c
  }
  return c
}
function distToPoly(poly, x, y) {
  let best = 1e18
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], dx = b[0] - a[0], dy = b[1] - a[1]
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)))
    best = Math.min(best, hyp(x - a[0] - dx * t, y - a[1] - dy * t))
  }
  return best
}

/** Bowyer-Watson Delaunay. pts: [[x,y]...] → 삼각형 [[i,j,k]...] */
function delaunay(pts) {
  const n = pts.length
  let minx = 1e18, miny = 1e18, maxx = -1e18, maxy = -1e18
  for (const p of pts) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]) }
  const d = Math.max(maxx - minx, maxy - miny) * 20 + 100, cx = (minx + maxx) / 2, cy = (miny + maxy) / 2
  const P = pts.concat([[cx - d, cy - d], [cx + d, cy - d], [cx, cy + d]])
  const mk = (a, b, c) => {
    const ax = P[a][0], ay = P[a][1], bx = P[b][0], by = P[b][1], cx2 = P[c][0], cy2 = P[c][1]
    const D = 2 * (ax * (by - cy2) + bx * (cy2 - ay) + cx2 * (ay - by))
    const ux = ((ax * ax + ay * ay) * (by - cy2) + (bx * bx + by * by) * (cy2 - ay) + (cx2 * cx2 + cy2 * cy2) * (ay - by)) / D
    const uy = ((ax * ax + ay * ay) * (cx2 - bx) + (bx * bx + by * by) * (ax - cx2) + (cx2 * cx2 + cy2 * cy2) * (bx - ax)) / D
    return { a, b, c, ux, uy, r2: (ax - ux) ** 2 + (ay - uy) ** 2, dead: false }
  }
  let tris = [mk(n, n + 1, n + 2)]
  for (let i = 0; i < n; i++) {
    const x = P[i][0], y = P[i][1], bad = []
    for (const t of tris) if ((x - t.ux) ** 2 + (y - t.uy) ** 2 < t.r2 * (1 - 1e-12)) bad.push(t)
    const edges = new Map()
    for (const t of bad) for (const [u, v] of [[t.a, t.b], [t.b, t.c], [t.c, t.a]]) {
      const key = u < v ? u * 1e6 + v : v * 1e6 + u
      edges.set(key, edges.has(key) ? null : [u, v])
    }
    for (const t of bad) t.dead = true
    tris = tris.filter((t) => !t.dead)
    for (const e of edges.values()) if (e) tris.push(mk(e[0], e[1], i))
  }
  return tris.filter((t) => t.a < n && t.b < n && t.c < n).map((t) => [t.a, t.b, t.c])
}

const area2 = (P, a, b, c) => (P[b][0] - P[a][0]) * (P[c][1] - P[a][1]) - (P[b][1] - P[a][1]) * (P[c][0] - P[a][0])
export function minAngleDeg(P, t) {
  let m = 180
  for (let k = 0; k < 3; k++) {
    const a = t[k], b = t[(k + 1) % 3], c = t[(k + 2) % 3]
    const ux = P[b][0] - P[a][0], uy = P[b][1] - P[a][1], vx = P[c][0] - P[a][0], vy = P[c][1] - P[a][1]
    m = Math.min(m, (Math.acos(Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (hyp(ux, uy) * hyp(vx, vy) || 1)))) * 180) / Math.PI)
  }
  return m
}

/** 닫힌 외곽(경계점 루프) + 내부 격자 → 삼각형. 경계점이 앞 nb개 */
function fillPolygon(loop, h) {
  const nb = loop.length, pts = loop.map((p) => p.slice())
  let minx = 1e18, miny = 1e18, maxx = -1e18, maxy = -1e18
  for (const p of loop) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); miny = Math.min(miny, p[1]); maxy = Math.max(maxy, p[1]) }
  const dy = (h * Math.sqrt(3)) / 2
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5)
  for (let r = 0, y = miny + dy * 0.5; y < maxy; y += dy, r++) {
    for (let x = minx + (r % 2 ? h / 2 : 0) + h * 0.3; x < maxx; x += h) {
      const px = x + rnd() * h * 0.02, py = y + rnd() * h * 0.02
      if (pip(loop, px, py) && distToPoly(loop, px, py) > h * 0.72) pts.push([px, py])
    }
  }
  const tris = delaunay(pts).filter((t) => {
    const cx = (pts[t[0]][0] + pts[t[1]][0] + pts[t[2]][0]) / 3, cy = (pts[t[0]][1] + pts[t[1]][1] + pts[t[2]][1]) / 3
    return pip(loop, cx, cy)
  })
  // 내부점 라플라시안 평활(위상 유지): 최소 각을 올린다
  const nbr = pts.map(() => new Set())
  for (const t of tris) for (let k = 0; k < 3; k++) { nbr[t[k]].add(t[(k + 1) % 3]); nbr[t[k]].add(t[(k + 2) % 3]) }
  for (let it = 0; it < 6; it++) for (let i = nb; i < pts.length; i++) {
    if (!nbr[i].size) continue
    let sx = 0, sy = 0
    for (const j of nbr[i]) { sx += pts[j][0]; sy += pts[j][1] }
    const nx = sx / nbr[i].size, ny = sy / nbr[i].size, ox = pts[i][0], oy = pts[i][1]
    pts[i][0] = ox + (nx - ox) * 0.5; pts[i][1] = oy + (ny - oy) * 0.5
  }
  // 납작한 삼각형 손보기(어깨선 수정 11/26, 새 패턴 앞목 CF에서 24.7°): 최소 각 25.5° 미만 삼각형에 붙은 안쪽 점만
  // 주변 후보 자리(반경 0.1~0.3h) 중 붙은 삼각형 최소 각이 가장 큰 곳으로 옮긴다(경계에서 0.55h 안·뒤집힘 금지). 위상은 그대로라 다른 곳은 바뀌지 않는다.
  for (let it = 0; it < 3; it++) {
    const inc = pts.map(() => [])
    tris.forEach((t, k) => { for (const v of t) inc[v].push(k) })
    const worstAt = (v) => inc[v].reduce((m, k) => Math.min(m, minAngleDeg(pts, tris[k])), 180)
    let moved = 0
    for (let i = nb; i < pts.length; i++) {
      if (!inc[i].length || worstAt(i) >= 25.5) continue
      const o = pts[i].slice(), best = [o[0], o[1], worstAt(i)]
      for (const r of [0.1, 0.2, 0.3]) for (let a = 0; a < 16; a++) {
        const c = [o[0] + Math.cos((a * Math.PI) / 8) * r * h, o[1] + Math.sin((a * Math.PI) / 8) * r * h]
        if (!pip(loop, c[0], c[1]) || distToPoly(loop, c[0], c[1]) < h * 0.55) continue
        const sg = inc[i].map((k) => Math.sign(area2(pts, ...tris[k])))
        pts[i] = c
        if (inc[i].every((k, q) => Math.sign(area2(pts, ...tris[k])) === sg[q])) { const w = worstAt(i); if (w > best[2]) { best[0] = c[0]; best[1] = c[1]; best[2] = w } } // 뒤집히지 않는 자리만
        pts[i] = o
      }
      if (best[0] !== o[0] || best[1] !== o[1]) { pts[i] = [best[0], best[1]]; moved++ }
    }
    if (!moved) break
  }
  // 경계 변이 모두 있는가
  const missingOf = (tr) => {
    const have = new Set()
    for (const t of tr) for (let k = 0; k < 3; k++) { const a = t[k], b = t[(k + 1) % 3]; have.add(a < b ? a * 1e6 + b : b * 1e6 + a) }
    let miss = 0
    for (let i = 0; i < nb; i++) { const a = i, b = (i + 1) % nb; if (!have.has(a < b ? a * 1e6 + b : b * 1e6 + a)) miss++ }
    return miss
  }
  return { pts, tris, missing: missingOf(tris) }
}

/**
 * @param garment Garment JSON
 * @param opts {h: 간격 mm}
 * @returns {n, rest(Float32 2n), pieceOf(Uint16), pieces[{id,v0,nv,t0,nt}], tris(Uint32 3m), seams[{id,kind,pairs:Uint32}], stats}
 */
export function buildMesh(garment, { h = 16 } = {}) {
  // 조각별 메쉬 간격(카라 B단계 ③): piece.h(mm)가 있으면 그 조각만 그 간격(깃·스탠드·커프 등 작은 조각), 없으면 전체 h.
  // 솔기는 양쪽 조각 중 더 촘촘한 간격으로 나눠(짝 점 수 동일 → 짝 맞추기 그대로), 굵은 조각은 그 변에만 점이 촘촘해진다.
  const hOf = (piece) => (piece && piece.h > 0 ? piece.h : h)
  const pieceById = (pid) => garment.pieces.find((p) => p.id === pid)
  const edgeOf = (id) => {
    const [pid] = id.split('.')
    const piece = garment.pieces.find((p) => p.id === pid)
    return { piece, e: piece.edges.find((x) => x.id === id) }
  }
  const dense = {}
  const getDense = (id) => {
    if (dense[id]) return dense[id]
    const { piece, e } = edgeOf(id)
    const d = edgeDense(piece, e)
    return (dense[id] = e.rev ? d.slice().reverse() : d) // 정규 방향
  }
  const count = {}
  const sideEdges = (s) => (Array.isArray(s) ? s : [s]).map((t) => ({ id: t.replace('~', ''), rv: t.startsWith('~') }))
  for (const sm of garment.seams) {
    const A = sideEdges(sm.a), B = sideEdges(sm.b)
    const la = A.map((x) => polyLen(getDense(x.id))), lb = B.map((x) => polyLen(getDense(x.id)))
    const sumA = la.reduce((a, b) => a + b, 0), sumB = lb.reduce((a, b) => a + b, 0)
    const hs = Math.min(...[...A, ...B].map((x) => hOf(pieceById(x.id.split('.')[0]))))
    if (sm.piecewise && A.length === B.length) { // 구간 짝(12/1 커프 턱): k번째 변끼리 같은 점 수 → 이즈가 구간마다 따로(턱 구간에 몰림)
      // 점 수는 촘촘한 조각 쪽 길이로(F 1204): 턱 구간은 소매 12mm ↔ 커프 5mm라 긴 쪽으로 세면 커프 변이 2.5mm까지 잘게 쪼개져, 뻣뻣한 심지의 신축과 굽힘이 다투며 떨었다
      A.forEach((x, k) => {
        const ha = hOf(pieceById(x.id.split('.')[0])), hb = hOf(pieceById(B[k].id.split('.')[0])), len = ha < hb ? la[k] : hb < ha ? lb[k] : Math.max(la[k], lb[k])
        count[x.id] = count[B[k].id] = Math.max(1, Math.round(len / hs))
      })
      continue
    }
    const ntot = Math.max(1, Math.round(Math.max(sumA, sumB) / hs))
    split(ntot, la).forEach((c, i) => (count[A[i].id] = c))
    split(ntot, lb).forEach((c, i) => (count[B[i].id] = c))
  }
  const ptsOf = (id) => resample(getDense(id), count[id])
  const out = { P: [], pieceOf: [], tris: [], pieces: [], seamsRaw: [], vtxOfEdge: {} }
  const addPiece = (id, P2, tris, vtxOfEdge, extra = {}) => {
    const v0 = out.P.length
    P2.forEach((p) => { out.P.push(p); out.pieceOf.push(out.pieces.length) })
    const t0 = out.tris.length / 3
    for (const t of tris) out.tris.push(t[0] + v0, t[1] + v0, t[2] + v0)
    for (const k of Object.keys(vtxOfEdge)) out.vtxOfEdge[k] = vtxOfEdge[k].map((i) => i + v0)
    out.pieces.push({ id, v0, nv: P2.length, t0, nt: tris.length, ...extra })
  }
  let missingTotal = 0
  for (const piece of garment.pieces) {
    if (piece.fold) continue // 접어 다는 립 밴드(티셔츠 넥밴드)는 아래 따로
    // 외곽 루프(outline 방향). 변마다 점을 만들고 끝점은 다음 변과 공유
    const loop = []
    for (const e of piece.edges) {
      if (count[e.id] == null) count[e.id] = Math.max(piece.placement?.segMin?.[e.id] || 1, Math.round(polyLen(getDense(e.id)) / hOf(piece))) // segMin: 솔기 아닌 변의 최소 칸 수(밤샘 ① P 뒤 플리트 접힘 변 — 가운데 점이 접혀 들어갈 자리). 없으면 예전 그대로
      const canon = ptsOf(e.id), seq = e.rev ? canon.slice().reverse() : canon
      for (let k = 0; k < seq.length - 1; k++) loop.push(seq[k])
    }
    const outIdx = {} // edge id → outline 방향 점 인덱스 목록(끝점 포함)
    piece.edges.forEach((e, i) => {
      const arr = []
      const len = count[e.id]
      // outline 방향으로 시작 인덱스 찾기
      let start = 0
      for (let q = 0; q < i; q++) start += count[piece.edges[q].id]
      for (let k = 0; k <= len; k++) arr.push((start + k) % loop.length)
      outIdx[e.id] = arr
    })
    const { pts, tris, missing } = fillPolygon(loop, hOf(piece))
    missingTotal += missing
    // 삼각형 방향 통일(pattern 좌표에서 시계/반시계 하나로)
    const fixedTris = tris.map((t) => (area2(pts, t[0], t[1], t[2]) < 0 ? [t[0], t[2], t[1]] : t))
    const vEdge = {}
    for (const e of piece.edges) vEdge[e.id] = e.rev ? outIdx[e.id].slice().reverse() : outIdx[e.id]
    addPiece(piece.id, pts, fixedTris, vEdge, { boundary: loop.length, role: piece.role, fabricRole: piece.fabricRole, h: hOf(piece), ...simExtra(piece) })
  }
  // 넥밴드(role band + fold): 접은 반쪽(y: fold.y~끝) 격자
  for (const piece of garment.pieces.filter((p) => p.fold)) {
    const pid = piece.id
    const bottom = ptsOf(`${pid}.rawBottom`) // 정규 방향 x: 0→L, y=끝
    const N = bottom.length - 1, yb = bottom[0][1], yt = piece.fold.y
    const rows = Math.max(2, Math.round((yb - yt) / (hOf(piece) * 0.6)))
    const P2 = [], T = [], vTop = [], vBot = [], vA = [], vB = []
    for (let r = 0; r <= rows; r++) for (let j = 0; j <= N; j++) {
      const t = r / rows
      P2.push([bottom[j][0], yt + (yb - yt) * t])
    }
    const id = (r, j) => r * (N + 1) + j
    for (let r = 0; r < rows; r++) for (let j = 0; j < N; j++) {
      const a = id(r, j), b = id(r, j + 1), c = id(r + 1, j), d = id(r + 1, j + 1)
      if ((r + j) % 2) T.push([a, b, d], [a, d, c]); else T.push([a, b, c], [b, d, c])
    }
    for (let j = 0; j <= N; j++) { vTop.push(id(0, j)); vBot.push(id(rows, j)) }
    for (let r = 0; r <= rows; r++) { vA.push(id(r, 0)); vB.push(id(r, N)) }
    // 정규 방향: rawBottom 0→L, joinA/joinB 위→아래(fold → raw)
    addPiece(pid, P2, T, { [`${pid}.rawBottom`]: vBot, [`${pid}.joinA`]: vA, [`${pid}.joinB`]: vB, [`${pid}.fold`]: vTop }, { band: true, rows, cols: N, role: 'band', fabricRole: piece.fabricRole, h: hOf(piece), ...simExtra(piece) })
  }
  // 솔기 짝
  const seams = []
  for (const sm of garment.seams) {
    const chain = (s) => {
      const arr = []
      for (const { id, rv } of sideEdges(s)) {
        let v = out.vtxOfEdge[id]
        if (rv) v = v.slice().reverse()
        arr.push(...(arr.length ? v.slice(1) : v))
      }
      return arr
    }
    const a = chain(sm.a), b = chain(sm.b)
    const pairs = new Uint32Array(a.length * 2)
    a.forEach((v, i) => { pairs[2 * i] = v; pairs[2 * i + 1] = b[i] })
    seams.push({ id: sm.id, kind: sm.kind, easeMm: sm.easeMm, pairs, lenMismatch: a.length !== b.length })
  }
  // 고정점(12/1 커프 단추): 조각 안 두 패턴 점에 가장 가까운 메쉬 점끼리 짝. 솔기와 같은 짝 구속(kind 'tack')으로 푼다
  for (const tk of garment.tacks || []) {
    const pc = out.pieces.find((p) => p.id === tk.piece)
    if (!pc) continue
    const near = (q) => { let best = pc.v0, bd = Infinity; for (let v = pc.v0; v < pc.v0 + pc.nv; v++) { const d = (out.P[v][0] - q[0]) ** 2 + (out.P[v][1] - q[1]) ** 2; if (d < bd) { bd = d; best = v } } return best }
    const pairs = new Uint32Array(tk.pts.length * 2)
    tk.pts.forEach(([a, b], k) => { pairs[2 * k] = near(a); pairs[2 * k + 1] = near(b) })
    seams.push({ id: tk.id, kind: 'tack', easeMm: 0, pairs, lenMismatch: false, tack: true, restMm: tk.restMm || 0 })
  }
  const n = out.P.length
  const rest = new Float32Array(2 * n)
  out.P.forEach((p, i) => { rest[2 * i] = p[0]; rest[2 * i + 1] = p[1] })
  // 통계: 최소 각, 뒤집힘
  let minAng = 180, flips = 0
  const P = out.P
  for (let t = 0; t < out.tris.length; t += 3) {
    const tri = [out.tris[t], out.tris[t + 1], out.tris[t + 2]]
    minAng = Math.min(minAng, minAngleDeg(P, tri))
    if (area2(P, tri[0], tri[1], tri[2]) <= 0) flips++
  }
  return { n, rest, pieceOf: Uint16Array.from(out.pieceOf), pieces: out.pieces, tris: Uint32Array.from(out.tris), seams, vtxOfEdge: out.vtxOfEdge, h,
    stats: { points: n, triangles: out.tris.length / 3, minAngleDeg: +minAng.toFixed(1), flipped: flips, missingBoundaryEdges: missingTotal, seamCountMismatch: seams.filter((s) => s.lenMismatch).length } }
}
