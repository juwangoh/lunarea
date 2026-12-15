// 최종 도면 재측정(12/3 E): 저장된 길이(lengthMm)·derived 선언값이 아니라 윤곽 노드에서 다시 잰다. 순수 JS.
// 길이 = 3차 베지어 5점 Gauss × 4구간. 접선 = 제어점(없으면 이웃 노드)에서 정확히 — 현으로 재면 휘어진 끝에서 각이 커진다.
const GX = [-0.9061798459, -0.5384693101, 0, 0.5384693101, 0.9061798459], GW = [0.2369268851, 0.4786286705, 0.5688888889, 0.4786286705, 0.2369268851]
const hyp = Math.hypot
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
function segLen(a, b) {
  if (!b.cp1) return hyp(b.x - a.x, b.y - a.y)
  let L = 0
  for (let s = 0; s < 4; s++) for (let k = 0; k < 5; k++) {
    const t = (s + (GX[k] + 1) / 2) / 4, u = 1 - t, d = (c) => 3 * u * u * (b.cp1[c] - a[c]) + 6 * u * t * (b.cp2[c] - b.cp1[c]) + 3 * t * t * (b[c] - b.cp2[c])
    L += (GW[k] / 8) * hyp(d('x'), d('y'))
  }
  return L
}
/** 변 길이(mm). 노드가 없거나 숫자가 아니면 NaN */
export function edgeLen(p, e) {
  const O = p?.outline, N = O?.length || 0
  if (!e || !(e.from >= 0 && e.from < N && e.to >= 0 && e.to < N)) return NaN
  let L = 0
  for (let i = e.from, g = 0; i !== e.to && g++ <= N; i = (i + 1) % N) L += segLen(O[i], O[(i + 1) % N])
  return L
}
export const findEdge = (g, ref) => { const id = ref.replace('~', ''), p = g.pieces.find((x) => x.id === id.slice(0, id.indexOf('.'))), e = p?.edges.find((x) => x.id === id); return e ? { p, e } : null }
/** Garment 변 참조('piece.edge' 하나 또는 목록) 길이 합 */
export const refLen = (g, refs) => [].concat(refs).reduce((t, r) => { const q = findEdge(g, r); return t + (q ? edgeLen(q.p, q.e) : NaN) }, 0)
/** 솔기 이즈(a − b)를 윤곽에서 다시 잰 값 */
export const r01 = (v) => Math.round(v * 10) / 10 + 0 // 도면 좌표가 0.01mm 반올림이라 길이 차 0.0x는 잡음: 판정은 0.1mm 단위
export const seamEase = (g, s) => r01(refLen(g, s.a) - refLen(g, s.b))

const far = (a, b) => hyp(a.x - b.x, a.y - b.y) > 1e-4
/** 변 끝의 나가는 방향 단위 벡터(변 방향 기준). end 'from' | 'to' */
export function tangent(p, e, end) {
  const O = p.outline, N = O.length
  let c
  if (end === 'from') { const a = O[e.from], b = O[(e.from + 1) % N]; c = [a, [b.cp1, b.cp2, b].find((q) => q && far(q, a))] } else { const b = O[e.to], a = O[(e.to - 1 + N) % N]; c = [[b.cp2, b.cp1, a].find((q) => q && far(q, b)), b] }
  if (!c[0] || !c[1]) return null
  const l = hyp(c[1].x - c[0].x, c[1].y - c[0].y)
  return l > 0 ? [(c[1].x - c[0].x) / l, (c[1].y - c[0].y) / l] : null
}
/** 노드마다 숫자가 아닌 좌표 수 */
export const badNodes = (p) => (p.outline || []).filter((n) => ![n, ...(n.cp1 || n.cp2 ? [n.cp1, n.cp2] : [])].every((q) => q && isNum(q.x) && isNum(q.y))).length
/** 변 목록이 윤곽을 빈틈없이 한 바퀴 도는가 → 끊긴 곳 수 */
export function openJoints(p) { const E = p.edges || [], n = E.length; if (!n) return 1; let k = 0; for (let i = 0; i < n; i++) if (E[i].to !== E[(i + 1) % n].from) k++; return k }
