// 시접 외곽선: 변마다 시접 폭이 달라서(밑단 3배) 변별로 안쪽→바깥쪽으로 옮긴 뒤 모서리에서 교차시킨다.
import { bez } from './tee/geometry.mjs'

/** 조각 outline(노드) → 변별 샘플 점 목록 [{edge, pts:[[x,y]..]}] */
export function sampleEdges(piece, step = 3) {
  const N = piece.outline.length
  const out = []
  for (const e of piece.edges) {
    const pts = []
    let i = e.from
    pts.push([piece.outline[i].x, piece.outline[i].y])
    while (i !== e.to) {
      const j = (i + 1) % N
      const a = piece.outline[i], b = piece.outline[j]
      if (b.cp1) {
        const p0 = [a.x, a.y], p1 = [b.cp1.x, b.cp1.y], p2 = [b.cp2.x, b.cp2.y], p3 = [b.x, b.y]
        const approx = Math.hypot(p3[0] - p0[0], p3[1] - p0[1]) + Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
        const n = Math.max(6, Math.ceil(approx / step))
        for (let k = 1; k <= n; k++) pts.push(bez(p0, p1, p2, p3, k / n))
      } else pts.push([b.x, b.y])
      i = j
      if (pts.length > 4000) break
    }
    out.push({ edge: e, pts })
  }
  return out
}

function lineX(a1, a2, b1, b2) {
  const d = (a2[0] - a1[0]) * (b2[1] - b1[1]) - (a2[1] - a1[1]) * (b2[0] - b1[0])
  if (Math.abs(d) < 1e-9) return null
  const t = ((b1[0] - a1[0]) * (b2[1] - b1[1]) - (b1[1] - a1[1]) * (b2[0] - b1[0])) / d
  return [a1[0] + t * (a2[0] - a1[0]), a1[1] + t * (a2[1] - a1[1])]
}

/** 변 하나의 시접 폭: byEdge(변 이름별, 셔츠 통솔 1.5배 등)가 있으면 그 값, 없으면 밑단 = hem, 나머지 = default(티셔츠는 byEdge 없음 → 기존과 같음) */
export function saOfEdge(sd, edge) {
  const nm = edge.id.split('.').pop()
  if (sd.byEdge && sd.byEdge[nm] != null) return sd.byEdge[nm]
  return edge.kind === 'hem' ? sd.hem : sd.default
}
export function seamAllowanceOutline(piece) {
  const sd = piece.seamAllowance
  const edges = sampleEdges(piece)
  const off = edges.map(({ edge, pts }) => {
    const d = saOfEdge(sd, edge)
    const res = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)]
      let dx = b[0] - a[0], dy = b[1] - a[1]
      const l = Math.hypot(dx, dy) || 1
      // 한 변 안의 꺾인 모서리(앵글 커프 등, 10° 넘게 꺾임): 앞뒤 선을 각각 d만큼 옮긴 교점. 앞뒤 점을 잇는 방향으로 옮기면 모서리에서 시접이 모자란다(앵글 커프 1.1mm, 12/4 실측)
      if (i && i < pts.length - 1) {
        const p = pts[i], l1 = Math.hypot(p[0] - a[0], p[1] - a[1]), l2 = Math.hypot(b[0] - p[0], b[1] - p[1])
        if (l1 > 1e-6 && l2 > 1e-6) {
          const n1 = [(p[1] - a[1]) / l1, -(p[0] - a[0]) / l1], n2 = [(b[1] - p[1]) / l2, -(b[0] - p[0]) / l2], c = n1[0] * n2[0] + n1[1] * n2[1]
          if (c < 0.985 && c > -0.5 && n1[0] * n2[1] - n1[1] * n2[0] > 0) { res.push([p[0] + ((n1[0] + n2[0]) * d) / (1 + c), p[1] + ((n1[1] + n2[1]) * d) / (1 + c)]); continue }
        }
      }
      res.push([pts[i][0] + (dy / l) * d, pts[i][1] - (dx / l) * d])
    }
    return res
  })
  // 12/4 E 후속 6: 변 끝이 조금 되말린 곳(셔츠 어깨가 가슴보다 넓을 때 진동 끝 0.4mm)에서는 옮긴 끝 점이 조각 안쪽이나 다른 변의 시접 안으로 들어가 재단선이 조각을 파고들었다(시접 최대 14.9mm 부족).
  // 봉제선까지 거리가 자기 시접(가까운 변의 시접이 더 작으면 그 값)보다 짧은 끝 점은 진짜 재단선 위의 점이 아니다 → 끝에서부터 걷어낸다. 그런 점이 없는 끝은 예전과 같다
  const want = edges.map(({ edge }) => saOfEdge(sd, edge)), cut = edges.map(() => [0, 0])
  const bad = (p, d) => {
    let inside = false
    for (let k = 0; k < edges.length; k++) {
      const P = edges[k].pts, lim = Math.min(d, want[k]) - 0.25
      for (let j = 1; j < P.length; j++) {
        const a = P[j - 1], b = P[j], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
        if (lim > 0 && (p[0] - a[0] - t * dx) ** 2 + (p[1] - a[1] - t * dy) ** 2 < lim * lim) return true
        if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (dx * (p[1] - a[1])) / dy + a[0]) inside = !inside
      }
    }
    return inside
  }
  off.forEach((A, k) => {
    if (!(want[k] > 0)) return
    while (A.length > 2 && bad(A[0], want[k])) { A.shift(); cut[k][0]++ }
    while (A.length > 2 && bad(A[A.length - 1], want[k])) { A.pop(); cut[k][1]++ }
  })
  // 변 끝 모서리를 교차점으로 정리
  for (let i = 0; i < off.length; i++) {
    const A = off[i], B = off[(i + 1) % off.length]
    if (A.length < 2 || B.length < 2) continue
    const j = (i + 1) % off.length
    if (cut[i][1] || cut[j][0]) { // 걷어낸 끝: ① 예전처럼 봉제선 끝 방향의 교점 ② 남은 선을 이어 만난 점 — 진짜 재단선 위일 때만. ③ 아니면 곧게 잇는다
      const ends = (k, e) => { const P = edges[k].pts, w = want[k], a = e ? P.at(-2) : P[0], b = e ? P.at(-1) : P[1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [((b[1] - a[1]) / l) * w, (-(b[0] - a[0]) / l) * w]; return [[a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]]] }
      const m = lineX(...ends(i, 1), ...ends(j, 0)), far = (x) => Math.max(Math.hypot(x[0] - A[A.length - 1][0], x[1] - A[A.length - 1][1]), Math.hypot(x[0] - B[0][0], x[1] - B[0][1])), lo = Math.max(want[i], want[j])
      if (m && far(m) < 80 && !bad(m, lo)) { A.push(m); continue }
      const x = lineX(A[A.length - 2], A[A.length - 1], B[0], B[1]), d = Math.max(want[i], want[j])
      if (x && far(x) < 2 * d && !bad(x, lo)) { A[A.length - 1] = x; B[0] = x }
      continue
    }
    // 12/4 실측: 오목하고 급한 곡선 끝에서는 옮긴 점들이 한곳에 뭉치거나 거꾸로 접혀(마지막 선분 0.02mm, 봉제선과 최대 180° 다른 방향) 그 방향의 교점이 20~70mm 튀었다.
    // 옮긴 선은 봉제선과 나란하다 → 교점은 옮긴 끝점을 지나는 봉제선 끝 방향의 두 직선으로 잡는다. 봉제선과 반대로 가는 끝 점은 걷어낸다
    const P = edges[i].pts, Q = edges[(i + 1) % off.length].pts, m = A.length, u = [P.at(-1)[0] - P.at(-2)[0], P.at(-1)[1] - P.at(-2)[1]], v = [Q[1][0] - Q[0][0], Q[1][1] - Q[0][1]]
    const back = (a, b, w) => (b[0] - a[0]) * w[0] + (b[1] - a[1]) * w[1] < 0
    const folded = (pts, w) => pts.some((p, k) => k && back(pts[k - 1], p, w))
    const a1 = A[m - 1], b0 = B[0], fa = folded(A.slice(-6), u), fb = folded(B.slice(0, 6), v)
    const x = lineX([a1[0] - u[0], a1[1] - u[1]], a1, b0, [b0[0] + v[0], b0[1] + v[1]])
    if (x && fa) while (A.length > 2 && back(A[A.length - 2], A[A.length - 1], u)) A.pop()
    if (x && fb) while (B.length > 2 && back(B[0], B[1], v)) B.shift()
    if (x && Math.hypot(x[0] - A[A.length - 1][0], x[1] - A[A.length - 1][1]) < 80) { A[A.length - 1] = x; B[0] = x }
  }
  const poly = []
  for (const A of off) for (const p of A) { const l = poly[poly.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 0.05) poly.push(p) }
  return cutLoops(poly)
}

/** 작은 고리를 걷어낼 때 보는 고리 길이 한계(mm) [튜닝]: 표본에서 잰 작은 고리 최대 82mm. 더 긴 교차는 조각 모양 자체의 문제라 건드리지 않는다(검사가 본다) */
const LOOP_MAX = 90
const segX = (a, b, c, d) => {
  if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) || Math.max(c[1], d[1]) < Math.min(a[1], b[1])) return null
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
  return o(a, b, c) * o(a, b, d) < -1e-12 && o(c, d, a) * o(c, d, b) < -1e-12 ? lineX(a, b, c, d) : null
}
/** 12/4 G 보완: 오목 곡선에서 옮긴 선이 되접혀 생긴 작은 고리를 교점에서 잘라낸다. 교차가 없는 윤곽은 같은 배열 그대로 돌려준다(점 하나도 안 바뀜) */
function cutLoops(poly) {
  let P = poly
  for (let i = 0, left = 400; i < P.length && left > 0; i++) {
    const n = P.length, at = (k) => P[k % n]
    let len = 0, hit = null
    for (let k = i + 2; k < i + n - 1; k++) {
      len += Math.hypot(at(k)[0] - at(k - 1)[0], at(k)[1] - at(k - 1)[1])
      if (len > LOOP_MAX) break
      const x = segX(at(i), at(i + 1), at(k), at(k + 1))
      if (x) hit = { k, x }
    }
    if (!hit) continue
    const keep = []
    for (let k = hit.k + 1; k <= i + n; k++) keep.push(at(k)) // 고리 뒤 점 … i번 점
    P = [...keep, hit.x]
    left--; i = -1 // 잘린 뒤 다시 처음부터(점 순서는 고리 뒤에서 시작하지만 닫힌 윤곽이라 모양은 같다)
    if (P.length < 4) return poly
  }
  return P
}
