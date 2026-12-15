// 티셔츠 핸들 선언(⑦ 편집 층, docs/master-engine-v2-1202.md 1절). 데이터만: 점은 변 이름으로 찾고, 역산·한계·검증은 engine/edit가 한다.
// 점 좌표 = Garment 조각 좌표(mm, 중심선 x=0, 목옆점 y=0, 아래 +y). 앞판 오른쪽 반(x>0)을 기준으로 둔다(앞뒤·좌우는 같은 입력이라 같이 따라온다).
import { draftTee, fabricPreset } from '../index.mjs'
import { LIMITS } from './options.mjs'
import { teeToIR } from './to-ir.mjs'
import { measuredToInput } from '../../modify.mjs'
import { edgeFrom, edgeTo, edgeMid, edgeNode } from '../../edit/points.mjs'
import { shoulderRestGuard, sleeveEndGuard, hemBodyGuard } from '../../edit/limits.mjs'
import { safeIR } from '../../ir/safe.mjs'
import { bodyLandmarks, sleeveLandmarks } from '../../verify/pom.mjs'
import { refLen } from '../../verify/measure.mjs'

export const handles = [
  { id: 'neckSide', label: '넥 너비', piece: 'front', point: edgeFrom('front.shoulderR'), axis: 'x', param: 'neckWidthCm', group: 'neck', fixFor: ['B4.neckBase', 'B5.headPass', 'N3.openCirc'] },
  { id: 'frontNeck', label: '앞목 깊이', piece: 'front', point: edgeFrom('front.neckR'), axis: 'y', param: 'frontNeckDepthCm', group: 'neck' },
  { id: 'backNeck', label: '뒷목 깊이', piece: 'back', point: edgeFrom('back.neckR'), axis: 'y', param: 'backNeckDepthCm', group: 'neck' },
  { id: 'shoulderTip', label: '어깨너비', piece: 'front', point: edgeTo('front.shoulderR'), axis: 'x', param: 'shoulderCm', group: 'shoulder', fixFor: ['B6.shoulderSlope'] },
  { id: 'underarm', label: '진동 깊이', piece: 'front', point: edgeFrom('front.sideR'), axis: 'y', param: 'armholeDepthCm', group: 'armhole', fixFor: ['B1.armholeClear'] },
  { id: 'chestSide', label: '가슴단면', piece: 'front', point: edgeFrom('front.sideR'), axis: 'x', param: 'chestHalfCm', group: 'side', fixFor: ['B2.chestEase'] },
  { id: 'hemSide', label: '밑단단면', piece: 'front', point: edgeTo('front.sideR'), axis: 'x', param: 'hemHalfCm', group: 'side' },
  { id: 'length', label: '기장', piece: 'back', point: edgeMid('back.hem'), axis: 'y', param: 'lengthCm', group: 'length' },
  { id: 'sleeveOpening', label: '소매단단면', piece: 'sleeveR', point: edgeFrom('sleeveR.cuff'), axis: 'x', param: 'sleeveOpeningHalfCm', group: 'sleeve' },
  { id: 'sleeveLength', label: '소매길이', piece: 'sleeveR', point: edgeMid('sleeveR.cuff'), axis: 'y', param: 'sleeveLengthCm', group: 'sleeve' },
  // PC1 12/13 사진 카피: 선택 입력이 있는 패턴에서만 보인다(when). 표준 티의 핸들 목록은 그대로 10개
  { id: 'waistSide', label: '허리단면', piece: 'front', point: edgeNode('front.sideR', 1), axis: 'x', param: 'waistHalfCm', group: 'side', when: (g) => g.measured.waistHalf != null, note: '옆선 두 곡선이 만나는 점 = 허리(geometry side.waist)' },
  { id: 'shoulderSlope', label: '어깨 경사', piece: 'front', point: edgeTo('front.shoulderR'), axis: 'y', param: 'shoulderSlopeDeg', unit: 'deg', group: 'shoulder', when: (g) => g.measured.shoulderSlope != null },
  { id: 'hemCurve', label: '밑단 곡선', piece: 'front', point: edgeTo('front.sideR'), axis: 'y', param: 'hemCurveCm', group: 'length', when: (g) => g.measured.hemCurve != null, note: '옆선 끝이 밑단 가운데보다 올라간 높이' },
]

/** 품목 가드: V1 행으로 들어가 한계 멈춤 이유가 된다 */
const piece = (g, id) => g.pieces.find((p) => p.id === id)
/** 소매 끝·밑단을 최종 윤곽에서 잰다(12/4 E 후속) */
const sleeveEnd = (g) => { const S = sleeveLandmarks(piece(g, 'sleeveR')); return { circ: refLen(g, 'sleeveR.cuff'), along: (S.OB[1] + S.OF[1]) / 2 - S.top[1], shoulderHalf: bodyLandmarks(piece(g, 'front')).S[0] } }
const hemEnd = (g) => { const F = bodyLandmarks(piece(g, 'front')), B = bodyLandmarks(piece(g, 'back')); return { circ: refLen(g, ['front.hem', 'back.hem']), down: Math.min(F.H[1] - F.N[1], B.H[1] - B.N[1]) } }
export const guards = [
  sleeveEndGuard(sleeveEnd, { handle: 'sleeveOpening', input: 'sleeveOpeningHalfCm' }),
  hemBodyGuard(hemEnd, { handle: 'hemSide', input: 'hemHalfCm' }),
  shoulderRestGuard(edgeFrom('front.shoulderR'), { handle: 'neckSide', input: 'neckWidthCm' })] // 몸 기준 어깨 걸침(engine/edit/limits.mjs)

export const spec = {
  item: 'tshirt',
  handles, guards, limits: LIMITS,
  draft: (input, o = {}) => draftTee(input, o),
  /** 지금 그려진 값을 전부 명시값으로 굳힌다(modify.applyChange와 같은 규칙: 끈 입력만 바뀌게) */
  freeze: (g, input) => measuredToInput(g.measured, input),
  fabric: (g) => fabricPreset(g.fabric.presetId), // 원단 물성(신장 기준 KES) — verify/strain.mjs
  toIR: (g) => safeIR(teeToIR, g),
}
