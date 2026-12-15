// 부품 라이브러리 공용 기하 (순수 JS, 의존 없음). 좌표는 호스트 조각 좌표(mm, HPS y=0, CF x=0).
// 다각형은 [[x,y],…] (닫힘은 암묵). SAT 계열 함수는 볼록 다각형 전용(포켓·플랩·라벨·단추·덧단 띠는 모두 볼록).

export const r1 = (v) => (v == null || !Number.isFinite(v) ? v : Math.round(v * 10) / 10)

export function pointInPoly(p, poly) {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function segDist(a, b, c, d) {
  // 선분 ab와 cd의 최소 거리(교차하면 0)
  const cross = (o, p, q) => (p[0] - o[0]) * (q[1] - o[1]) - (p[1] - o[1]) * (q[0] - o[0])
  const d1 = cross(c, d, a), d2 = cross(c, d, b), d3 = cross(a, b, c), d4 = cross(a, b, d)
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) return 0
  const pt = (p, s, e) => {
    const dx = e[0] - s[0], dy = e[1] - s[1], L = dx * dx + dy * dy
    const t = L ? Math.max(0, Math.min(1, ((p[0] - s[0]) * dx + (p[1] - s[1]) * dy) / L)) : 0
    return Math.hypot(p[0] - (s[0] + t * dx), p[1] - (s[1] + t * dy))
  }
  return Math.min(pt(a, c, d), pt(b, c, d), pt(c, a, b), pt(d, a, b))
}

/** 다각형(닫힘)과 열린 폴리라인 pts 사이 최소 거리 */
export function polyToPolyline(poly, pts) {
  let m = Infinity
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    for (let k = 0; k < pts.length - 1; k++) m = Math.min(m, segDist(a, b, pts[k], pts[k + 1]))
  }
  return m
}
export function polyToPoly(A, B) { return polyToPolyline(A, [...B, B[0]]) }

/** 부호 있는 간격: 떨어져 있으면 +거리, 겹치면 −(침투 깊이). 볼록 다각형 전용(SAT) */
export function sepDist(A, B) {
  let minPen = Infinity
  for (const P of [A, B]) {
    for (let i = 0; i < P.length; i++) {
      const a = P[i], b = P[(i + 1) % P.length]
      let nx = b[1] - a[1], ny = a[0] - b[0]
      const l = Math.hypot(nx, ny); if (l < 1e-9) continue
      nx /= l; ny /= l
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity
      for (const p of A) { const v = p[0] * nx + p[1] * ny; a0 = Math.min(a0, v); a1 = Math.max(a1, v) }
      for (const p of B) { const v = p[0] * nx + p[1] * ny; b0 = Math.min(b0, v); b1 = Math.max(b1, v) }
      const ov = Math.min(a1, b1) - Math.max(a0, b0)
      if (ov <= 0) return polyToPoly(A, B) // 분리축 있음 → 실제 최소 거리
      minPen = Math.min(minPen, ov)
    }
  }
  return -minPen
}

export const bbox = (poly) => {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const [x, y] of poly) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }
}
export const rectPoly = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
export function circlePoly(cx, cy, r, n = 24) {
  return Array.from({ length: n }, (_, i) => [cx + r * Math.cos((2 * Math.PI * i) / n), cy + r * Math.sin((2 * Math.PI * i) / n)])
}

/** 위쪽 모서리 직각, 아래 모서리 반경 r의 사각형. 점마다 변 이름(top/right/bottom/left) 표시 → 변 길이 계산에 씀 */
export function roundedRectLocal(w, h, rBottom = 0, seg = 8) {
  const r = Math.max(0, Math.min(rBottom, w / 2, h))
  const pts = [], tag = []
  const P = (x, y, t) => { pts.push({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }); tag.push(t) }
  P(0, 0, 'top'); P(w, 0, 'top')
  if (r > 0) {
    P(w, h - r, 'right')
    for (let k = 1; k <= seg; k++) { const a = (Math.PI / 2) * (k / seg); P(w - r + r * Math.cos(a), h - r + r * Math.sin(a), 'bottom') }
    for (let k = 0; k <= seg; k++) { const a = Math.PI / 2 + (Math.PI / 2) * (k / seg); P(r + r * Math.cos(a), h - r + r * Math.sin(a), 'bottom') }
    P(0, h - r, 'left')
  } else { P(w, h, 'right'); P(0, h, 'bottom') }
  // 변 하나 = 점 i → i+1 구간. 구간 태그는 도착점 태그를 따른다(top: 0→1, right: 1→…, 마지막은 left로 되돌아감)
  return { pts, tag }
}
export const polyLen = (pts, closed = false) => {
  let s = 0
  for (let i = 0; i < pts.length - 1; i++) s += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
  if (closed) s += Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1])
  return s
}
/** 세로선 x = c가 다각형과 만나는 y 값들 */
export function yAtX(poly, c) {
  const ys = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    if ((a[0] - c) * (b[0] - c) <= 0 && a[0] !== b[0]) ys.push(a[1] + ((c - a[0]) / (b[0] - a[0])) * (b[1] - a[1]))
    else if (a[0] === c && b[0] === c) ys.push(a[1], b[1])
  }
  return ys
}
/** 가로선 y = c가 다각형과 만나는 x 값들 */
export function xAtY(poly, c) {
  const xs = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    if ((a[1] - c) * (b[1] - c) <= 0 && a[1] !== b[1]) xs.push(a[0] + ((c - a[1]) / (b[1] - a[1])) * (b[0] - a[0]))
  }
  return xs
}
