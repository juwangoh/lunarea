// 핸들 점 찾기 도우미(품목 무관): Garment 조각의 변 이름으로 점을 고른다. 품목 handles.mjs가 이 함수들로 point(g)를 선언한다.
// 점 이름 대신 변 끝점·변 가운데를 쓰는 이유: 변 id('front.shoulderR')는 export·IR·검증이 함께 쓰는 안정된 이름이고, 노드 번호는 곡선 분할에 따라 바뀐다.
import { sampleEdges } from '../draft/sa.mjs'

const pieceOfEdge = (g, edgeId) => g.pieces.find((p) => p.id === edgeId.slice(0, edgeId.indexOf('.')))
const edgeOf = (g, edgeId) => { const p = pieceOfEdge(g, edgeId); return p && { p, e: p.edges.find((e) => e.id === edgeId) } }

/** 변 시작점(그린 방향 from) */
export const edgeFrom = (edgeId) => (g) => { const { p, e } = edgeOf(g, edgeId); const n = p.outline[e.from]; return [n.x, n.y] }
/** 변 끝점(그린 방향 to) */
export const edgeTo = (edgeId) => (g) => { const { p, e } = edgeOf(g, edgeId); const n = p.outline[e.to]; return [n.x, n.y] }
/** 변 길이 절반 지점(밑단 중심·소매단 중심·요크 CB처럼 좌우 대칭 변의 가운데) */
export const edgeMid = (edgeId) => (g) => {
  const { p, e } = edgeOf(g, edgeId)
  const pts = sampleEdges({ ...p, edges: [e] }, 1)[0].pts
  let L = 0
  const seg = []
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); seg.push(l); L += l }
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    if (acc + seg[i - 1] >= L / 2) { const t = (L / 2 - acc) / (seg[i - 1] || 1); return [pts[i - 1][0] + t * (pts[i][0] - pts[i - 1][0]), pts[i - 1][1] + t * (pts[i][1] - pts[i - 1][1])] }
    acc += seg[i - 1]
  }
  return pts.at(-1)
}
/** 변 위에서 중심선(x=0)에 가장 가까운 점(허리처럼 가장 들어간 곳) */
export const edgeInnermost = (edgeId) => (g) => {
  const { p, e } = edgeOf(g, edgeId)
  const pts = sampleEdges({ ...p, edges: [e] }, 1)[0].pts
  return pts.reduce((b, q) => (Math.abs(q[0]) < Math.abs(b[0]) ? q : b))
}
/** 변 길이(mm) */
export const edgeLength = (g, edgeId) => edgeOf(g, edgeId)?.e.lengthMm ?? null
/** 변의 k번째 안쪽 노드(그린 방향, from 다음 = 1). 허리처럼 제도가 노드로 두는 점 */
export const edgeNode = (edgeId, k) => (g) => { const { p, e } = edgeOf(g, edgeId); const n = p.outline[(e.from + k) % p.outline.length]; return [n.x, n.y] }
