// POM별 공차표 (docs/engine-v2-accuracy.md 6절). 단위 mm. pass/warn은 |차이| 상한.
// 반폭류(가슴·어깨·밑단·진동 직선·앞뒤품)는 Proper Cloth 공개 공차 ±0.4″ = ±10mm, 경고 ±20mm(T1, td-fix-01 A-1). 나머지는 엔진 v2 값 그대로
// 디지털(엔진 내부 역측정)은 모든 POM ≤1mm. 실물(옷·기준 실물 값 vs 패턴)은 아래 표.
export const DIGITAL = { pass: 1, warn: 2, sources: ['S16'], basis: 'source' }

export const PHYSICAL = {
  chestHalf: { name: '가슴단면', pass: 10, warn: 20, sources: ['T1', 'S12', 'S7'], basis: 'source' },
  length: { name: '총장', pass: 10, warn: 25, sources: ['S6'], basis: 'source' },
  shoulder: { name: '어깨너비', pass: 10, warn: 20, sources: ['T1', 'S12'], basis: 'source' },
  hemHalf: { name: '밑단단면', pass: 10, warn: 20, sources: ['T1', 'S12'], basis: 'source' },
  sleeveLength: { name: '소매길이', pass: 6, warn: 13, sources: ['S12'], basis: 'source' },
  bicepsHalf: { name: '소매통단면', pass: 6, warn: 13, sources: ['S12'], basis: 'source' },
  sleeveOpeningHalf: { name: '소매단단면', pass: 6, warn: 13, sources: ['S12'], basis: 'source' },
  armholeStraight: { name: '진동 직선', pass: 10, warn: 20, sources: ['T1', 'S12'], basis: 'source' },
  neckWidth: { name: '넥 너비(완성 끝)', pass: 3, warn: 6, sources: [], basis: 'practice' },
  frontNeckDepth: { name: '앞목 깊이(완성 끝)', pass: 3, warn: 6, sources: [], basis: 'practice' },
  backNeckDepth: { name: '뒷목 깊이', pass: 3, warn: 6, sources: [], basis: 'practice' },
  neckSeamWidth: { name: '넥 너비(솔기↔솔기)', pass: 3, warn: 6, sources: [], basis: 'practice' },
  neckOpeningCirc: { name: '넥 오프닝 둘레(늘리지 않음)', pass: 13, warn: 25, sources: ['S6'], basis: 'source' },
  shoulderDrop: { name: '어깨 낙차', pass: 6, warn: 13, sources: ['S12'], basis: 'source' },
  acrossFront: { name: '앞품(HPS 5″ 아래)', pass: 10, warn: 20, sources: ['T1', 'S12'], basis: 'source' },
  acrossBack: { name: '뒤품(HPS 5″ 아래)', pass: 10, warn: 20, sources: ['T1', 'S12'], basis: 'source' },
  neckbandHeight: { name: '넥밴드 높이', pass: 3, warn: 6, sources: [], basis: 'practice' },
  armholeRubOff: { name: '진동 곡선(rub-off)', pass: 5, warn: 10, sources: [], basis: 'assumed' },
}
export const PRINT_SQUARE = { pass: 0.5, warn: 1.5 } // 10cm 테스트 칸 실측 허용(mm)
