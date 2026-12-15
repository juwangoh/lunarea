// 셔츠 제도용 점 계산. FreeSewing core(MIT) Point의 각도 규칙을 같은 뜻으로 다시 쓴 것이다(코드 복사 아님).
// 좌표: x 오른쪽, y 아래(+). 각도(도)는 FreeSewing과 같다: 0 = 오른쪽, 90 = 위(−y), −90 = 아래(+y).
// Simon/Brian 식을 옮길 때 shift(p, 90, d)가 "위로 d"가 되도록 맞춰 두어, 원문 줄과 한 줄씩 대조할 수 있다.
export const rad = (d) => (d * Math.PI) / 180
export const deg = (r) => (r * 180) / Math.PI
export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])
/** a → b 각도(도, 0~360) — [core point.mjs angle] */
export const angle = (a, b) => { let r = Math.atan2(-(b[1] - a[1]), b[0] - a[0]); while (r < 0) r += 2 * Math.PI; return deg(r) }
/** p를 각도 d°로 len만큼 — [core point.mjs shift] */
export const shift = (p, d, len) => [p[0] + len * Math.cos(rad(d)), p[1] - len * Math.sin(rad(d))]
/** p를 c 둘레로 d° 회전(화면에서 반시계) — [core point.mjs rotate] */
export const rotate = (p, d, c) => { const r = dist(p, c), a = angle(p, c); return [c[0] - r * Math.cos(rad(a + d)), c[1] + r * Math.sin(rad(a + d))] }
export const towards = (a, b, len) => shift(a, angle(a, b), len)
export const frac = (a, b, f) => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
export const flipX = (p) => [-p[0], p[1]]
/** 두 직선(a1a2, b1b2)의 교점 — [core utils beamsIntersect] */
export function beams(a1, a2, b1, b2) {
  const d = (a2[0] - a1[0]) * (b2[1] - b1[1]) - (a2[1] - a1[1]) * (b2[0] - b1[0])
  if (Math.abs(d) < 1e-12) return null
  const t = ((b1[0] - a1[0]) * (b2[1] - b1[1]) - (b1[1] - a1[1]) * (b2[0] - b1[0])) / d
  return [a1[0] + t * (a2[0] - a1[0]), a1[1] + t * (a2[1] - a1[1])]
}
/** 직선 ab가 y와 만나는 점 — [core utils beamIntersectsY] */
export const beamY = (a, b, y) => [a[0] + ((y - a[1]) / (b[1] - a[1])) * (b[0] - a[0]), y]

// ---- 3차 베지어 ----
export const bez = (p0, p1, p2, p3, t) => {
  const u = 1 - t
  return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]
}
export const bezLen = (p0, p1, p2, p3, n = 64) => {
  let L = 0, prev = p0
  for (let i = 1; i <= n; i++) { const q = bez(p0, p1, p2, p3, i / n); L += dist(prev, q); prev = q }
  return L
}
/** t에서 둘로 나누기(드 카스텔조) */
export function splitBez(p0, p1, p2, p3, t) {
  const a = frac(p0, p1, t), b = frac(p1, p2, t), c = frac(p2, p3, t), d = frac(a, b, t), e = frac(b, c, t), f = frac(d, e, t)
  return [[p0, a, d, f], [f, e, c, p3]]
}
/** 선분 목록 [{t:'L'|'C', p:[...]}] */
export const L = (a, b) => ({ t: 'L', p: [a, b] })
export const C = (a, b, c, d) => ({ t: 'C', p: [a, b, c, d] })
export const segLen = (s) => (s.t === 'L' ? dist(s.p[0], s.p[1]) : bezLen(...s.p))
export const pathLen = (segs) => segs.reduce((a, s) => a + segLen(s), 0)
export const revSegs = (segs) => [...segs].reverse().map((s) => ({ t: s.t, p: [...s.p].reverse() }))
export const mapSegs = (segs, f) => segs.map((s) => ({ t: s.t, p: s.p.map(f) }))
export const flipSegs = (segs) => mapSegs(segs, flipX)
/** 경로가 수평선 y와 만나는 첫 점: { i(선분), t, p } */
export function segsAtY(segs, y) {
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i]
    if (s.t === 'L') {
      const [a, b] = s.p
      if ((a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) { const t = (y - a[1]) / (b[1] - a[1]); return { i, t, p: frac(a, b, t) } }
      continue
    }
    const N = 96
    let prev = s.p[0]
    for (let k = 1; k <= N; k++) {
      const q = bez(...s.p, k / N)
      if ((prev[1] - y) * (q[1] - y) <= 0 && prev[1] !== q[1]) {
        // 구간 안에서 이분법
        let lo = (k - 1) / N, hi = k / N
        for (let it = 0; it < 30; it++) { const m = (lo + hi) / 2, pm = bez(...s.p, m); if ((bez(...s.p, lo)[1] - y) * (pm[1] - y) <= 0) hi = m; else lo = m }
        const t = (lo + hi) / 2
        return { i, t, p: bez(...s.p, t) }
      }
      prev = q
    }
  }
  return null
}
/** 경로를 (i,t)에서 둘로 자른다 */
export function cutSegs(segs, at) {
  const s = segs[at.i]
  let a, b
  if (s.t === 'L') { const m = frac(s.p[0], s.p[1], at.t); a = L(s.p[0], m); b = L(m, s.p[1]) } else { const [x, y] = splitBez(...s.p, at.t); a = C(...x); b = C(...y) }
  return [[...segs.slice(0, at.i), a], [b, ...segs.slice(at.i + 1)]]
}
/** 경로 시작에서 길이 len 위치: { i, t, p } */
export function segsAtLen(segs, len) {
  let acc = 0
  for (let i = 0; i < segs.length; i++) {
    const s = segs[i], l = segLen(s)
    if (acc + l >= len || i === segs.length - 1) {
      const want = Math.max(0, Math.min(l, len - acc))
      if (s.t === 'L') { const t = l ? want / l : 0; return { i, t, p: frac(s.p[0], s.p[1], t) } }
      let lo = 0, hi = 1
      for (let it = 0; it < 40; it++) { const m = (lo + hi) / 2; if (bezLen(...splitBez(...s.p, m)[0], 32) < want) lo = m; else hi = m }
      const t = (lo + hi) / 2
      return { i, t, p: bez(...s.p, t) }
    }
    acc += l
  }
  return null
}
/** 1차원 할선법: f(x) = 0. 실패하면 마지막 값 */
export function secant(f, x0, x1, { tol = 0.05, max = 12 } = {}) {
  let f0 = f(x0), f1 = f(x1), it = 0
  while (Math.abs(f1) > tol && it++ < max) {
    const x2 = x1 - (f1 * (x1 - x0)) / (f1 - f0 || 1e-9)
    x0 = x1; f0 = f1; x1 = x2; f1 = f(x1)
  }
  return { x: x1, err: f1, iters: it }
}
