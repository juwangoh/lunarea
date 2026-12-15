// 셔츠 핸들 선언(⑦ 편집 층, docs/master-engine-v2-1202.md 1절). 티셔츠와 같은 위치에 셔츠 입력을 잇는다. 데이터만.
// 넥 너비 = 칼라 둘레(collarCm)로 환산: 셔츠 넥라인은 Simon 규칙대로 칼라에서 나온다(options.mjs neckOf: 칼라 → 몸 목둘레, 목옆점 x = 목/collarFactor).
//   끈 거리 → collarCm 역산은 엔진(수치 미분)이 하고, 스탠드(넥라인 길이 기준)·깃(스탠드 위 변 기준)은 재제도에서 따라온다.
// 셔츠에 입력이 없는 위치: 앞목 깊이·뒷목 깊이(칼라에서 나옴) → 핸들 없음. 대신 요크 높이·허리를 둔다.
// 점 좌표 = Garment 조각 좌표. 앞판은 오른 앞판(frontR, 단추 쪽).
import { draftShirt, fabricPreset } from '../index.mjs'
import { LIMITS, neckOf } from './options.mjs'
import { shirtToIR } from './to-ir.mjs'
import { shirtToInput } from '../../modify.mjs'
import { edgeFrom, edgeTo, edgeMid, edgeNode } from '../../edit/points.mjs'
import { shoulderRestGuard, cuffWristGuard, hemBodyGuard } from '../../edit/limits.mjs'
import { safeIR } from '../../ir/safe.mjs'
import { bodyLandmarks } from '../../verify/pom.mjs'
import { refLen } from '../../verify/measure.mjs'

/** 잠근 커프 둘레: 최종 도면 커프 조각의 가로 ÷ 1.15(겹침 15%). 입력값이 아니라 그려진 값(12/3 E) */
const cuffDrawn = (g) => { const xs = g.pieces.find((p) => p.id === 'cuffR').outline.map((n) => n.x); return (Math.max(...xs) - Math.min(...xs)) / 1.15 }
const cm1 = (v) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(1)}cm`
const neckSide = edgeFrom('frontR.shoulder')
/** 넥 너비 이력 문장: 목옆점↔목옆점 너비 변화 + 칼라 둘레(입력) 변화 */
const neckDisplay = (g0, g1, a, b) => {
  const w0 = 2 * Math.abs(neckSide(g0)[0]), w1 = 2 * Math.abs(neckSide(g1)[0])
  return `넥 너비 ${cm1((w1 - w0) / 10)} (칼라 ${a.collarCm}→${b.collarCm}cm, 목둘레 환산 ${(neckOf(a.collarCm * 10) / 10).toFixed(1)}→${(neckOf(b.collarCm * 10) / 10).toFixed(1)}cm)`
}

export const handles = [
  { id: 'neckSide', label: '넥 너비', piece: 'frontR', point: neckSide, axis: 'x', param: 'collarCm', group: 'neck', display: neckDisplay,
    note: '셔츠 넥 너비 = 칼라 둘레(collarCm) 환산. 스탠드·깃 길이가 따라온다', fixFor: ['B4.collarEase'] },
  { id: 'yoke', label: '요크 높이', piece: 'yoke', point: edgeMid('yoke.bottom'), axis: 'y', param: 'yokeDepthCm', group: 'neck' },
  { id: 'shoulderTip', label: '어깨너비', piece: 'frontR', point: edgeTo('frontR.shoulder'), axis: 'x', param: 'shoulderCm', group: 'shoulder' },
  { id: 'underarm', label: '진동 깊이', piece: 'frontR', point: edgeFrom('frontR.side'), axis: 'y', param: 'armholeDepthCm', group: 'armhole', fixFor: ['B1'] },
  { id: 'chestSide', label: '가슴단면', piece: 'frontR', point: edgeFrom('frontR.side'), axis: 'x', param: 'chestHalfCm', group: 'side', fixFor: ['B2'] },
  { id: 'waistSide', label: '허리단면', piece: 'frontR', point: edgeNode('frontR.side', 1), axis: 'x', param: 'waistHalfCm', group: 'side', note: '옆선 첫 안쪽 노드 = 허리선(geometry waistY)' },
  { id: 'hemSide', label: '밑단단면', piece: 'frontR', point: edgeTo('frontR.side'), axis: 'x', param: 'hemHalfCm', group: 'side' },
  { id: 'length', label: '기장', piece: 'back', point: edgeMid('back.hem'), axis: 'y', param: 'lengthCm', group: 'length' },
  { id: 'cuff', label: '커프 둘레', piece: 'cuffR', point: edgeFrom('cuffR.endB'), axis: 'x', param: 'cuffCm', group: 'sleeve' },
  { id: 'sleeveLength', label: '소매길이', piece: 'sleeveR', point: edgeMid('sleeveR.hem'), axis: 'y', param: 'sleeveLengthCm', group: 'sleeve' },
]

const piece = (g, id) => g.pieces.find((p) => p.id === id)
// 커프 위쪽 끝 ↔ 아래팔은 막지 않고 경고(verify/shirt.mjs B8.cuffForearm, 12/4 사용자 결정). 손목은 cuffWrist가 계속 막는다
/** 잠근 밑단: 앞중심에서 옆선까지(좌·우) + 뒤판 밑단 */
const hemEnd = (g) => { const F = bodyLandmarks(piece(g, 'frontR')), q = piece(g, 'frontL'), e = q.edges.find((x) => x.id === 'frontL.side'), lx = Math.abs(q.outline[[e.from, e.to].sort((a, b) => q.outline[b].y - q.outline[a].y)[0]].x); return { circ: F.H[0] + lx + refLen(g, 'back.hem'), down: F.H[1] - F.N[1] } }
export const guards = [
  hemBodyGuard(hemEnd, { handle: 'hemSide', input: 'hemHalfCm' }),
  shoulderRestGuard(neckSide, { handle: 'neckSide', input: 'collarCm' }), // 몸 기준 어깨 걸침(engine/edit/limits.mjs)
  cuffWristGuard(cuffDrawn, { handle: 'cuff', input: 'cuffCm' }), // 잠근 커프 ≥ 손목(12/3 엔진 보강 A)
]

export const spec = {
  item: 'shirt',
  handles, guards, limits: LIMITS,
  draft: (input, o = {}) => draftShirt(input, o),
  freeze: (g, input) => shirtToInput(g.input.mm, g.measured, input),
  // V1은 깃·커프가 따로 있는 B 세트로 본다(A 세트는 깃 없이 스탠드까지라 칼라 솔기를 못 본다)
  fabric: (g) => fabricPreset(g.fabric.presetId), // 원단 물성(신장 기준 KES) — verify/strain.mjs
  toIR: (g) => safeIR((x) => shirtToIR(x, { stage: 'B' }), g),
}
