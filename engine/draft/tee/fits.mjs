// 티 핏 정의(12/6 예비 1). 기본 경로는 이 파일을 읽지 않는다(스위치·새 핏 키로만 쓴다): teeFit('oversize')를 호출한 쪽만 오버사이즈 입력을 받는다.
// regular = 표준 M(test/samples/standard-crew-tee.json 과 같은 값, STD). 값은 cm, draftTee 입력과 같은 키.
// 근거 표기: user = 사용자 결정(12/5) · source = 공개 실측 · range = 공개 범위 안에서 고름 · assumed = [가정]. 근거 자료: docs/oversize-1205.md, docs/bench-OS-1206.md
import { STD } from './options.mjs'

export const TEE_FIT_IDS = ['regular', 'oversize']

export const TEE_FITS = {
  regular: { id: 'regular', name: '레귤러', line: '표준 크루넥 M', input: { ...STD, frontBackDiffMm: 0 }, basis: {} },
  oversize: {
    id: 'oversize', name: '오버사이즈', line: '가슴 58 · 소매 24 · 드롭 숄더(크게 입는 티)',
    input: {
      chestHalfCm: 58, lengthCm: 73, shoulderCm: 51, hemHalfCm: 58, sleeveLengthCm: 24, bicepsHalfCm: 20.2, sleeveOpeningHalfCm: 17.2,
      neckWidthCm: 17.5, frontNeckDepthCm: 8, backNeckDepthCm: 1.6, neckbandHeightCm: 1.5,
    },
    basis: {
      chestHalfCm: ['user', '사용자 결정 12/5: 가슴 58. Weekend Offender 오버사이즈 M 58'],
      sleeveLengthCm: ['user', '사용자 결정 12/5: 소매 24. Marin Oversized Tee 24'],
      lengthCm: ['range', '공개 71.5(WO)~74(Marin) 사이 73'],
      shoulderCm: ['assumed', '공개 54(WO)이지만 엔진은 51.5 넘으면 진동 곡선이 5~6″에서 파고들지 못함(X3 실패) → 51(한계−0.5). 드롭 (510−450)/2 = 30mm/쪽'],
      hemHalfCm: ['assumed', '일자(박스) 실루엣: 가슴단면과 같음'],
      bicepsHalfCm: ['assumed', '검증 B3(위팔 여유 15~35%) 안에 드는 최대치 20.2(22는 +46.7% 경고)'],
      sleeveOpeningHalfCm: ['assumed', '소매통 −3'],
      neckWidthCm: ['assumed', 'P&C 범위 상한 17.5(레귤러 16.5 +1)'],
      frontNeckDepthCm: ['assumed', '범위 상한 8(레귤러 7.5 +0.5)'],
    },
  },
}

/** 핏 키 → 입력(복사본). 모르는 키는 null */
export function teeFit(id) {
  const f = TEE_FITS[id]
  return f ? { ...f, input: { ...f.input } } : null
}
/** [가정] 항목 수 */
export const assumedCount = (id) => Object.values(TEE_FITS[id]?.basis || {}).filter(([k]) => k === 'assumed').length
