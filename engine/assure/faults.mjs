// 검증기 성적 B(docs/verify-bc-1203.md): 고정된 고장 목록(test/fixtures/assure/faults.json)을 Garment 결과에 주입한다.
// 검사 코드(engine/verify)를 import하지 않는다. 길이·각도·교차는 여기서 따로 잰다(주입 확인용).
// JSON 복사: 제도 결과는 조각끼리 seamAllowance·grain 객체를 공유한다(structuredClone은 공유를 유지해 한 조각만 바꿔도 전부 바뀜)
const clone = (o) => JSON.parse(JSON.stringify(o))
const P = (g, id) => g.pieces.find((p) => p.id === id)
const E = (g, pid, en) => P(g, pid).edges.find((e) => e.id === `${pid}.${en}`)
const N = (p) => p.outline.length

// ---------- 독립 측정 ----------
const GX = [-0.9324695142, -0.6612093865, -0.2386191861, 0.2386191861, 0.6612093865, 0.9324695142], GW = [0.1713244924, 0.3607615730, 0.4679139346, 0.4679139346, 0.3607615730, 0.1713244924]
function segLen(a, b) {
  if (!b.cp1) return Math.hypot(b.x - a.x, b.y - a.y)
  let L = 0; const M = 8
  for (let s = 0; s < M; s++) for (let k = 0; k < 6; k++) {
    const t = (s + (GX[k] + 1) / 2) / M, u = 1 - t
    const d = (c) => 3 * u * u * (b.cp1[c] - a[c]) + 6 * u * t * (b.cp2[c] - b.cp1[c]) + 3 * t * t * (b[c] - b.cp2[c])
    L += (GW[k] / 2 / M) * Math.hypot(d('x'), d('y'))
  }
  return L
}
export function edgeLen(p, e) { let L = 0; for (let i = e.from; i !== e.to; i = (i + 1) % N(p)) L += segLen(p.outline[i], p.outline[(i + 1) % N(p)]); return L }
const side = (s) => (Array.isArray(s) ? s : [s])
const refLen = (g, s) => side(s).reduce((t, r) => { const id = r.replace('~', ''), k = id.indexOf('.'), pid = id.slice(0, k); return t + edgeLen(P(g, pid), P(g, pid).edges.find((e) => e.id === id)) }, 0)
const seamDiff = (g, id) => { const s = g.seams.find((x) => x.id === id); return refLen(g, s.a) - refLen(g, s.b) }
/** 노드 i에서 들어오는 쪽·나가는 쪽 단위 접선 → 안쪽 각(도) */
function interior(p, i) {
  const n = N(p), a = p.outline[(i - 1 + n) % n], b = p.outline[i], c = p.outline[(i + 1) % n]
  const inn = b.cp2 && Math.hypot(b.cp2.x - b.x, b.cp2.y - b.y) > 1e-6 ? b.cp2 : b.cp1 && Math.hypot(b.cp1.x - b.x, b.cp1.y - b.y) > 1e-6 ? b.cp1 : a
  const out = c.cp1 && Math.hypot(c.cp1.x - b.x, c.cp1.y - b.y) > 1e-6 ? c.cp1 : c.cp2 && Math.hypot(c.cp2.x - b.x, c.cp2.y - b.y) > 1e-6 ? c.cp2 : c
  const u = [b.x - inn.x, b.y - inn.y], v = [out.x - b.x, out.y - b.y] // 들어오는 방향 · 나가는 방향
  const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])
  return 180 - (turn * 180) / Math.PI * areaSign(p)
}
function areaSign(p) { let A = 0; const n = N(p); for (let i = 0; i < n; i++) { const a = p.outline[i], b = p.outline[(i + 1) % n]; A += a.x * b.y - b.x * a.y } return Math.sign(A) || 1 }
function shared(g, pid, ea, eb) { const p = P(g, pid), a = E(g, pid, ea), b = E(g, pid, eb); for (const i of [a.from, a.to]) if (i === b.from || i === b.to) return i; throw new Error(`${pid} ${ea}·${eb} 공유점 없음 ${p.id}`) }
const ang = (g, pid, a, b) => interior(P(g, pid), shared(g, pid, a, b))
const JOIN = {
  underarm: (g) => ang(g, 'front', 'armholeR', 'sideR') + ang(g, 'back', 'armholeR', 'sideR') - 180,
  neckpoint: (g) => ang(g, 'front', 'neckR', 'shoulderR') + ang(g, 'back', 'neckR', 'shoulderR') - 180,
  sleeveHem: (g) => ang(g, 'sleeveR', 'sideB', 'cuff') + ang(g, 'sleeveR', 'sideF', 'cuff') - 180,
}
function poly(p) {
  const out = [], n = N(p)
  for (let i = 0; i < n; i++) { const a = p.outline[i], b = p.outline[(i + 1) % n], M = b.cp1 ? 16 : 1
    for (let k = 0; k < M; k++) { const t = k / M, u = 1 - t; out.push(b.cp1 ? [u ** 3 * a.x + 3 * u * u * t * b.cp1.x + 3 * u * t * t * b.cp2.x + t ** 3 * b.x, u ** 3 * a.y + 3 * u * u * t * b.cp1.y + 3 * u * t * t * b.cp2.y + t ** 3 * b.y] : [a.x, a.y]) } }
  return out
}
function crossing(p) {
  const q = poly(p), n = q.length, o = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (!i && j === n - 1) continue
    const [a, b, c, d] = [q[i], q[(i + 1) % n], q[j], q[(j + 1) % n]]; if (o(a, b, c) * o(a, b, d) < -1e-9 && o(c, d, a) * o(c, d, b) < -1e-9) return 1 }
  return 0
}
const mirErr = (A, B) => Math.max(...A.map((n) => Math.min(...B.map((m) => Math.hypot(-n.x - m.x, n.y - m.y)))))
const pleatSum = (g) => { const w = P(g, 'sleeveR').marks?.pleats || []; return w.reduce((t, x) => t + x.width, 0) / 3 } // 플리트 1개 = 표시선 3줄
const Q = {
  seamDiff: (g, q) => seamDiff(g, q.seam),
  capEase: (g) => seamDiff(g, 'armhole.R.front') + seamDiff(g, 'armhole.R.back'),
  bandRatio: (g) => { const s = g.seams.find((x) => x.id === 'neckband'); return refLen(g, s.a) / refLen(g, s.b) },
  joinAngle: (g, q) => JOIN[q.join](g),
  foldAngle: (g, q) => ang(g, q.piece, 'neckL', 'neckR') - 180,
  edgeCount: (g, q) => P(g, q.piece).edges.length,
  selfIntersect: (g, q) => crossing(P(g, q.piece)),
  nan: (g, q) => P(g, q.piece).outline.filter((n) => Number.isNaN(n.x)).length,
  lengthStoreError: (g, q) => { const e = E(g, q.piece, q.edge); return e.lengthMm - edgeLen(P(g, q.piece), e) },
  sa: (g, q) => { const sd = P(g, q.piece).seamAllowance; return sd.byEdge?.[q.edge] ?? sd.default },
  saHem: (g, q) => P(g, q.piece).seamAllowance.hem,
  grain: (g, q) => P(g, q.piece).grain.angle,
  mirrorError: (g, q) => mirErr(P(g, q.b).outline, P(g, q.a).outline),
  selfMirrorError: (g, q) => mirErr(P(g, q.piece).outline, P(g, q.piece).outline),
  hand: (g) => +(mirErr(P(g, 'sleeveL').outline, P(g, 'sleeveR').outline) < 0.5 ? 1 : 0),
  seamRefs: (g, q) => g.seams.find((s) => s.id === q.seam).a,
  seamCount: (g) => g.seams.length, pieceCount: (g) => g.pieces.length,
  cutCount: (g, q) => g.cutList.find((r) => r.piece === q.piece && r.fabric === 'self').count,
  interfacing: (g, q) => `${P(g, q.piece).interfacing}/${g.cutList.filter((r) => r.piece === q.piece && r.fabric === 'interfacing').length}`,
  seamReverse: (g, q) => g.seams.find((s) => s.id === q.seam).reverse,
  edgeLenDelta: (g, q, b) => edgeLen(P(g, q.piece), E(g, q.piece, q.edge)) - edgeLen(P(b, q.piece), E(b, q.piece, q.edge)),
  pleatWidthDelta: (g, q, b) => pleatSum(g) - pleatSum(b),
  chestHalfDelta: (g, q, b) => { const w = (x) => { const p = P(x, 'front'); return p.outline[shared(x, 'front', 'armholeR', 'sideR')].x - p.outline[shared(x, 'front', 'armholeL', 'sideL')].x }; return w(g) - w(b) },
  lengthDelta: (g, q, b) => P(g, 'front').outline[E(g, 'front', 'hem').from].y - P(b, 'front').outline[E(b, 'front', 'hem').from].y,
  sleeveLengthDelta: (g, q, b) => P(g, 'sleeveR').outline[E(g, 'sleeveR', 'hem').from].y - P(b, 'sleeveR').outline[E(b, 'sleeveR', 'hem').from].y,
  scale: (g, q, b) => edgeLen(P(g, 'back'), E(g, 'back', 'hem')) / edgeLen(P(b, 'back'), E(b, 'back', 'hem')),
  units: (g) => g.units,
  pocketShift: (g, q, b, x) => Math.abs(x.parts.seams[0].path[0][0] - x.baseParts.seams[0].path[0][0]),
  buttonholeLen: (g) => P(g, 'frontL').marks.buttonholes[0].len,
  buttonholeShift: (g, q, b) => P(g, 'frontL').marks.buttonholes[0].y - P(b, 'frontL').marks.buttonholes[0].y,
  buttonCount: (g) => P(g, 'frontR').marks.buttons.length,
  displacement: (g, q, b, x) => x.moved,
}

// ---------- 주입 ----------
function moveNode(p, i, dx, dy) {
  const n = p.outline[i], nx = p.outline[(i + 1) % N(p)]
  n.x += dx; n.y += dy
  if (n.cp2) { n.cp2.x += dx; n.cp2.y += dy }
  if (nx.cp1) { nx.cp1.x += dx; nx.cp1.y += dy }
}
function edgeNodes(p, e) { const out = [e.from]; for (let i = e.from; i !== e.to;) { i = (i + 1) % N(p); out.push(i) } return out }
function moveEdge(p, e, dx, dy) { // 변 전체 평행이동(안쪽 제어점도 정확히 한 번)
  const ids = edgeNodes(p, e); ids.forEach((i) => moveNode(p, i, dx, dy))
}
function cornerOf(g, pid, en, end) {
  const p = P(g, pid), e = E(g, pid, en)
  const cands = end === 'hem' ? ['hem', 'cuff'] : end === 'tip' ? ['armhole', 'armholeR', 'armholeL'] : []
  for (const c of cands) { const o = E(g, pid, c); if (o) for (const i of [e.from, e.to]) if (i === o.from || i === o.to) return i }
  throw new Error(`${pid}.${en} ${end} 모서리 없음 ${p.id}`)
}
function rotHandle(p, i, en, g, deg) { // 변 en 쪽 제어점을 노드 i 둘레로 돌린다
  const e = E(g, p.id, en), n = p.outline[i], cp = e.to === i ? n.cp2 : p.outline[(i + 1) % N(p)].cp1
  if (!cp) throw new Error(`${p.id}.${en} 제어점 없음`)
  const t = (deg * Math.PI) / 180, dx = cp.x - n.x, dy = cp.y - n.y
  cp.x = n.x + dx * Math.cos(t) - dy * Math.sin(t); cp.y = n.y + dx * Math.sin(t) + dy * Math.cos(t)
}
const scaleMarks = (m, sx, sy) => { if (Array.isArray(m)) { if (m.length === 2 && m.every((v) => typeof v === 'number')) { m[0] *= sx; m[1] *= sy } else m.forEach((v) => scaleMarks(v, sx, sy)) } else if (m && typeof m === 'object') { if (typeof m.x === 'number') m.x *= sx; if (typeof m.y === 'number') m.y *= sy; for (const v of Object.values(m)) if (v && typeof v === 'object') scaleMarks(v, sx, sy) } }
const scaleP = (p, sx, sy) => { scaleMarks(p.marks, sx, sy);  for (const n of p.outline) for (const q of [n, n.cp1, n.cp2]) if (q) { q.x *= sx; q.y *= sy } }
const shiftMarks = (m, dy) => { if (m && typeof m === 'object') { if (typeof m.x === 'number' && typeof m.y === 'number') m.y += dy; for (const v of Object.values(m)) shiftMarks(v, dy) } } // 소매단에 달린 표시(플리트·트임)는 소매단과 같이 움직인다
const list = (op) => op.pieces || [op.piece]
/** 매개변수 x로 고장을 준 새 Garment. 반환 {g, touched, extra} */
const OPS = {
  translateEdge: (g, op, x) => { for (const id of list(op)) { const p = P(g, id); moveEdge(p, E(g, id, op.edge), 0, x); if (/^sleeve/.test(id)) shiftMarks(p.marks, x) } },
  slideEdgeEnd: (g, op, x) => { for (const id of list(op)) { const p = P(g, id), e = E(g, id, op.edge), i = cornerOf(g, id, op.edge, op.end), j = e.from === i ? e.to : e.from, a = p.outline[i], b = p.outline[j], L = Math.hypot(a.x - b.x, a.y - b.y); moveNode(p, i, ((a.x - b.x) / L) * x, ((a.y - b.y) / L) * x) } },
  widenEdgeEnds: (g, op, x) => { for (const id of list(op)) { const p = P(g, id), e = E(g, id, op.edge), m = (p.outline[e.from].x + p.outline[e.to].x) / 2; for (const i of [e.from, e.to]) moveNode(p, i, Math.sign(p.outline[i].x - m) * x, 0) } },
  moveCorner: (g, op, x) => { for (const id of list(op)) moveNode(P(g, id), cornerOf(g, id, op.edge, op.end), op.axis === 'x' ? x : 0, op.axis === 'y' ? x : 0) },
  capApex: (g, op, x) => { for (const id of list(op)) moveNode(P(g, id), shared(g, id, 'capF', 'capB'), 0, -x) },
  capScale: (g, op, x) => { for (const id of list(op)) { const p = P(g, id), y0 = p.outline[shared(g, id, 'capB', 'sideB')].y, f = (q) => { if (q && q.y < y0) q.y = y0 + (q.y - y0) * x }; for (const n of p.outline) { f(n); f(n.cp1); f(n.cp2) } } },
  scalePiece: (g, op, x) => { for (const id of list(op)) scaleP(P(g, id), x, op.axis === 'xy' ? x : 1) },
  rotateHandle: (g, op, x) => { const p = P(g, op.piece), k = { underarm: 'side', shoulder: 'shoulder' }[op.at]
    op.edges.forEach((en, j) => { const s = en.at(-1), i = op.at === 'cf' ? shared(g, p.id, 'neckR', 'neckL') : shared(g, p.id, en, k + s); rotHandle(p, i, en, g, s === 'R' ? x : -x) }) },
  bumpNode: (g, op, x) => { for (const id of list(op)) { const p = P(g, id), e = E(g, id, op.edge), ids = edgeNodes(p, e), i = e.rev ? ids[ids.length - 1 - op.which] : ids[op.which]; moveNode(p, i, Math.sign(p.outline[i].x) * x, 0) } return { moved: x } },
  dropEdge: (g, op) => { const p = P(g, op.piece); p.edges = p.edges.filter((e) => e.id !== `${p.id}.${op.edge}`) },
  crossNode: (g, op) => { for (const id of list(op)) { const p = P(g, id), i = cornerOf(g, id, 'sideB', 'hem'), j = cornerOf(g, id, 'sideF', 'hem'); moveNode(p, i, p.outline[j].x + Math.sign(p.outline[j].x) * 60 - p.outline[i].x, 0) } },
  nanNode: (g, op) => { P(g, op.piece).outline[op.node].x = NaN },
  staleLength: (g, op, x) => { E(g, op.piece, op.edge).lengthMm += x; return { keep: true } },
  sa: (g, op, x) => { for (const id of list(op)) { const p = P(g, id); for (const en of op.edges) if (E(g, id, en)) (p.seamAllowance.byEdge ||= {})[en] = x } },
  saHem: (g, op, x) => { for (const id of list(op)) P(g, id).seamAllowance.hem = x },
  grain: (g, op, x) => { for (const id of list(op)) P(g, id).grain.angle = x },
  sameHand: (g) => { const r = P(g, 'sleeveR'), l = P(g, 'sleeveL'); l.outline = clone(r.outline); l.edges = clone(r.edges).map((e) => ({ ...e, id: e.id.replace('sleeveR', 'sleeveL') })) },
  swapCapSeams: (g) => { for (const s of ['R', 'L']) { const f = g.seams.find((q) => q.id === `armhole.${s}.front`), b = g.seams.find((q) => q.id === `armhole.${s}.back`), t = f.a; f.a = b.a; b.a = t } },
  dropSeam: (g, op) => { g.seams = g.seams.filter((s) => s.id !== op.seam) },
  dropPiece: (g, op) => { g.pieces = g.pieces.filter((p) => p.id !== op.piece); g.seams = g.seams.filter((s) => !op.seams.includes(s.id)) },
  cutCount: (g, op) => { g.cutList.find((r) => r.piece === op.piece && r.fabric === 'self').count = op.to },
  dropInterfacing: (g, op) => { P(g, op.piece).interfacing = false; g.cutList = g.cutList.filter((r) => !(r.piece === op.piece && r.fabric === 'interfacing')) },
  reverseSeam: (g, op) => { const s = g.seams.find((q) => q.id === op.seam); s.reverse = !s.reverse },
  pleatWidth: (g, op, x) => { for (const id of list(op)) { const m = P(g, id).marks?.pleats; if (!m) continue; const n = m.length / 3; for (const q of m) q.width += x / n } },
  chest: (g, op, x) => { for (const id of ['front', 'back']) for (const s of ['R', 'L']) { const p = P(g, id), e = E(g, id, 'side' + s); for (const i of [e.from, e.to]) moveNode(p, i, (s === 'R' ? 1 : -1) * x / 2, 0) } },
  scaleAll: (g, op, x) => { for (const p of g.pieces) scaleP(p, x, x) },
  units: (g, op) => { g.units = op.to },
  pocketShift: (g, op, x, parts) => { for (const s of parts.seams) if (s.path) s.path = s.path.map(([a, b]) => [a + x * Math.sign(s.path[0][0] || 1), b]) },
  buttonholeLen: (g, op, x) => { for (const h of P(g, 'frontL').marks.buttonholes) h.len = x },
  buttonholeShift: (g, op, x) => { for (const h of P(g, 'frontL').marks.buttonholes) h.y += x },
  dropButton: (g) => { P(g, 'frontR').marks.buttons.pop() },
}
function refresh(g, base) { // 윤곽이 바뀐 조각의 길이·이즈를 새 윤곽에서 다시 계산(제도 코드가 낸 것처럼)
  let geo = false
  for (const p of g.pieces) { const b = P(base, p.id); if (!b || JSON.stringify(p.outline) === JSON.stringify(b.outline)) continue; geo = true; for (const e of p.edges) e.lengthMm = Math.round(edgeLen(p, e) * 100) / 100 }
  if (!geo && JSON.stringify(g.seams) === JSON.stringify(base.seams)) return
  const len = new Map(g.pieces.flatMap((p) => p.edges.map((e) => [e.id, e.lengthMm])))
  for (const s of g.seams) { const f = (r) => side(r).reduce((t, q) => t + len.get(q.replace('~', '')), 0), d = f(s.a) - f(s.b); if (Number.isFinite(d)) s.easeMm = Math.round(d * 100) / 100 }
}
// 매개변수 범위: 여기서 목표값을 이분법으로 찾는다(직접 값을 쓰는 op는 없음)
const RANGE = { translateEdge: [-150, 150], slideEdgeEnd: [-60, 60], widenEdgeEnds: [-60, 60], moveCorner: [-40, 40], capApex: [-60, 90], scalePiece: [0.3, 1.6], capScale: [0.2, 1.8], rotateHandle: [-40, 40], chest: [-200, 200], pleatWidth: [-30, 30] }
const DIRECT = new Set(['bumpNode', 'staleLength', 'sa', 'saHem', 'grain', 'scaleAll', 'buttonholeLen', 'buttonholeShift', 'pocketShift'])
const SCALE_DIRECT = (f) => f.quantity.kind === 'scale'

/** @returns {{garment, parts, injected:{before, after, target, param, changed, onTarget}}} */
export function inject(fault, level, base, baseParts = null) {
  const op = fault.op, target = fault.levels[level]
  const apply = (x) => { const g = clone(base), parts = baseParts ? clone(baseParts) : null, ex = OPS[op.kind](g, op, x, parts) || {}; if (!ex.keep) refresh(g, base); return { g, parts, ex } }
  const q = (r) => Q[fault.quantity.kind](r.g, fault.quantity, base, { parts: r.parts, baseParts, moved: r.ex?.moved ?? 0 })
  const before = q({ g: base, parts: baseParts, ex: {} })
  let x = target
  if (RANGE[op.kind] && !SCALE_DIRECT(fault) && typeof target === 'number') {
    const [lo, hi] = RANGE[op.kind], none = op.kind === 'scalePiece' || op.kind === 'capScale' ? 1 : 0
    const f = (v, t) => q(apply(v)) - t
    const solve = (t) => { // 기준에서 가장 가까운 해: 바깥으로 나가며 부호가 바뀌는 구간
      const M = 400; let best = null
      for (const dir of [1, -1]) { let a = none, fa = f(a, t)
        for (let k = 1; k <= M; k++) { const b = none + dir * (dir > 0 ? hi - none : none - lo) * (k / M), fb = f(b, t)
          if (fa * fb <= 0) { let u = a, v = b, fu = fa; for (let i = 0; i < 50; i++) { const m = (u + v) / 2, fm = f(m, t); if (fu * fm <= 0) v = m; else { u = m; fu = fm } }
            const r = (u + v) / 2; if (best == null || Math.abs(r - none) < Math.abs(best - none)) best = r; break }
          a = b; fa = fb } }
      return best
    }
    x = solve(target)
    if (x == null && ['joinAngle', 'foldAngle'].includes(fault.quantity.kind)) { x = solve(-target) } // 꺾임 크기만 정했으므로 반대 부호 허용
    if (x == null) return { garment: null, injected: { before, after: null, target, param: null, changed: false, onTarget: false, note: '목표값에 닿는 해가 없음' } }
  }
  const r = apply(x), after = q(r)
  const num = typeof target === 'number' && typeof after === 'number'
  const tol = /Angle/.test(fault.quantity.kind) ? 0.2 : fault.quantity.kind === 'bandRatio' || fault.quantity.kind === 'scale' ? 0.002 : 0.05
  const deltaQ = fault.quantity.kind === 'lengthStoreError' ? Math.abs(after - before - target) < 0.02 : null
  const named = new Set([...(op.pieces || []), op.piece].filter(Boolean)), all = ['scaleAll', 'sameHand', 'chest', 'buttonholeLen', 'buttonholeShift', 'dropButton'].includes(op.kind)
  const stray = all || !named.size ? [] : r.g.pieces.filter((p) => !named.has(p.id) && JSON.stringify(p) !== JSON.stringify(P(base, p.id))).map((p) => p.id) // 목록에 없는 조각이 같이 바뀌면 주입 오류
  return { garment: r.g, parts: r.parts, injected: { stray, before, after, target, param: typeof x === 'number' ? +x.toFixed(4) : x, changed: JSON.stringify(before) !== JSON.stringify(after) && !(num && Math.abs(after - before) < 1e-6), onTarget: !num || deltaQ || Math.min(Math.abs(after - target), /Angle/.test(fault.quantity.kind) ? Math.abs(after + target) : Infinity) <= tol } }
}
export const readFaults = (text) => JSON.parse(text)
