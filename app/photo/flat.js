// PC1 12/13 사진 카피: Garment JSON → '펼쳐 놓은 옷' 실루엣(mm). 사진 위에 겹쳐 비교하는 윤곽이자, 합성 정답 사진(test)의 원본.
// 좌표 = 조각 좌표(중심선 x=0, 목옆점 y=0, 아래 +y). 순수 계산(브라우저·Node 공용), 품목 지식은 modelOf 하나에만 둔다.
// 소매는 소매 중심선(윗점 → 소매단 가운데)에서 반으로 접어 어깨끝에 붙인 모양: 접힌 선 길이 = 소매길이, 겨드랑이 폭 = 소매통단면, 끝 폭 = 소매단단면.
//   접힌 소매의 겨드랑이 모서리가 몸판 겨드랑이 점을 향하도록 각도를 정한다(실제로는 진동 곡선 때문에 완전히 평평하게 놓이지 않는다 — 그 차이는 소매 밑선을 겨드랑이 점에 바로 잇는 것으로 흡수).
import { sampleEdges } from '../../engine/draft/sa.mjs'

const piece = (g, id) => g.pieces.find((p) => p.id === id)
const edgePts = (g, id, step = 4) => { const p = piece(g, id.slice(0, id.indexOf('.'))); const e = p.edges.find((x) => x.id === id); return sampleEdges({ ...p, edges: [e] }, step)[0].pts.map((q) => [q[0], q[1]]) }
const byY = (pts) => (pts[0][1] <= pts.at(-1)[1] ? pts : [...pts].reverse())

/** 품목 → 펼친 모양의 재료. 오른쪽 반(x>0)만 */
export function modelOf(g) {
  const m = g.measured
  if (g.item === 'shirt') {
    const mm = g.input.mm
    const sh = edgePts(g, 'yoke.shoulderR'), N = sh[0][0] < sh.at(-1)[0] ? sh[0] : sh.at(-1)
    const slope = mm.shoulderSlope ?? 16, S = [m.shoulder / 2, (m.shoulder / 2 - N[0]) * Math.tan((slope * Math.PI) / 180)]
    const side = byY(edgePts(g, 'back.sideR')), hem = edgePts(g, 'back.hem')
    const hemR = hem.filter((p) => p[0] >= -0.01).sort((a, b) => b[0] - a[0])
    return { item: 'shirt', N: [N[0], 0], S, A: side[0], side, hem: hemR, band: 0,
      neckBack: [[0, -mm.standHeight * 0.55], [N[0] * 0.6, -mm.standHeight * 0.75], [N[0] + 12, -mm.standHeight * 0.2], [N[0] + 6, 0]], // 접힌 깃 윗선(대략): 깃은 실루엣에서 재지 않는다
      neckFront: [[0, mm.standHeight * 1.2], [N[0] * 0.7, 0]],
      sleeve: { h: m.capHeight, hw: m.bicepsHalf, SL: m.sleeveLength, o: m.cuff / 2 }, slopeDeg: slope }
  }
  const b = m.neckbandHeight, hwN = m.neckWidth / 2 + b
  const sh = edgePts(g, 'front.shoulderR'), S = sh.at(-1)
  const sb = edgePts(g, 'back.sideR')
  const side = edgePts(g, 'front.sideR').map((p, i) => [(p[0] + sb[Math.min(i, sb.length - 1)][0]) / 2, p[1]]) // 앞뒤 차가 있으면 가운데(펼친 옷의 옆선 접힘)
  const hem = edgePts(g, 'back.hem').filter((p) => p[0] >= -0.01).sort((a, c) => c[0] - a[0])
  // 넥: 완성 끝(밴드 안쪽 끝). 뒤 = 솔기 + 밴드, 앞 = 완성 끝 깊이(입력 정의), 옆 = 목옆 솔기에서 밴드만큼 안쪽
  const fin = (pts, depth) => { const seam = pts.at(-1)[0] === 0 ? [...pts].reverse() : pts; const d0 = seam[0][1]; return seam.map(([x, y]) => [x * ((hwN - b) / hwN), d0 > 0 ? (y / d0) * depth : depth * (1 - x / hwN)]) }
  return { item: 'tshirt', N: [hwN - b, 0], S, A: side[0], side, hem, band: b,
    neckBack: fin(edgePts(g, 'back.neckR'), m.backNeckDepth + b), neckFront: fin(edgePts(g, 'front.neckR'), m.frontNeckDepth),
    sleeve: { h: g.derived.capHeightMm, hw: m.bicepsHalf, SL: m.sleeveLength, o: m.sleeveOpeningHalf }, slopeDeg: g.derived.shoulderSlopeDeg }
}

/** 소매 방향(접힌 선). 겨드랑이 모서리가 몸판 겨드랑이 점을 향하는 각도. angleDeg를 주면 그 각도(수평 아래로 +) */
function sleeveDir(M, angleDeg) {
  const { S, A, sleeve: s } = M
  const a = angleDeg != null ? (angleDeg * Math.PI) / 180 : Math.atan2(A[1] - S[1], A[0] - S[0]) - Math.atan2(s.hw, s.h)
  return [Math.cos(a), Math.sin(a)]
}

/**
 * 펼친 실루엣. @returns { outline:[[x,y]] 닫힌 다각형(시계 방향, 위 가운데에서 시작), neckFront:[[x,y]] 앞목 선(안쪽 선), landmarks:{이름:[x,y]}, pom:{mm} }
 * landmarks·pom은 app/photo/cv.js measure()와 같은 정의(오른쪽 = +x). 합성 사진의 정답값.
 */
export function composeFlat(g, { sleeveAngleDeg } = {}) {
  const M = modelOf(g), s = M.sleeve
  const d = sleeveDir(M, sleeveAngleDeg), p = [-d[1], d[0]]
  const cuffTop = [M.S[0] + s.SL * d[0], M.S[1] + s.SL * d[1]]
  const cuffBot = [cuffTop[0] + s.o * p[0], cuffTop[1] + s.o * p[1]]
  const half = [...M.neckBack, M.S, cuffTop, cuffBot, ...M.side, ...M.hem.slice(1)]
  const clean = half.filter((q, i, a) => i === 0 || Math.hypot(q[0] - a[i - 1][0], q[1] - a[i - 1][1]) > 0.05)
  const left = clean.filter((q) => q[0] > 0.01).reverse().map((q) => [-q[0], q[1]])
  const outline = [...clean, ...left]
  const H = M.side.at(-1), cb = M.neckBack[0], cf = M.neckFront[0]
  const mir = (q) => [-q[0], q[1]]
  const land = { hpsR: M.N, hpsL: mir(M.N), neckBack: cb, neckFront: cf, shR: M.S, shL: mir(M.S), cuffTopR: cuffTop, cuffTopL: mir(cuffTop), cuffBotR: cuffBot, cuffBotL: mir(cuffBot),
    axR: M.A, axL: mir(M.A), hemR: H, hemL: mir(H) }
  const m = g.measured
  if (m.waistHalf != null) { const w = M.side.reduce((b, q) => (Math.abs(q[1] - (m.waistPos ?? b[1])) < Math.abs(b[1] - (m.waistPos ?? b[1])) ? q : b), M.side[0]); const W = g.item === 'shirt' ? M.side.reduce((b, q) => (q[0] < b[0] ? q : b)) : w; land.waistR = W; land.waistL = mir(W) }
  const lenY = M.hem.at(-1)[1]
  const bicepsPerp = Math.abs((M.A[0] - M.S[0]) * d[1] - (M.A[1] - M.S[1]) * d[0])
  const pom = { hemCurve: lenY - H[1], length: lenY, chestHalf: 2 * M.A[0], shoulder: 2 * M.S[0], armholeDepth: M.A[1], hemHalf: 2 * H[0], neckWidth: 2 * M.N[0], backNeckDrop: cb[1], frontNeckDepth: cf[1],
    sleeveLength: s.SL, sleeveOpeningHalf: s.o, bicepsHalf: bicepsPerp, bicepsHalfPattern: s.hw, shoulderSlopeDeg: (Math.atan2(M.S[1] - M.N[1], M.S[0] - M.N[0]) * 180) / Math.PI,
    ...(land.waistR ? { waistHalf: 2 * land.waistR[0], waistPos: land.waistR[1] } : {}) }
  return { item: M.item, outline, neckFront: [...M.neckFront.map(mir).reverse(), ...M.neckFront.slice(1)].sort((a, c) => a[0] - c[0]), landmarks: land, pom, sleeveAngleDeg: (Math.atan2(d[1], d[0]) * 180) / Math.PI }
}
