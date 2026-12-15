// 자동 수정(G) 상수 한 곳. 공개 근거가 있는 값이 아니라 전부 [튜닝]·[가정]이다. 검사 기준(합격선)은 여기 없다 — engine/verify가 정한다.

/** 조절해도 되는 입력(품목별 기본) [가정]: 선 고치기 핸들이 있는 입력 + 소매통. 시접·단추·칼라 세부·스타일은 사용자가 adjustable로 말할 때만 */
export const EXTRA_ADJUSTABLE = { tshirt: ['bicepsHalfCm'], shirt: ['bicepsHalfCm'] }
export const EXTRA_LABEL = { bicepsHalfCm: '소매통단면' }
/** 1cm 바꿀 때의 비용 [튜닝]: 몸에 맞춘 치수(가슴·어깨·목)는 무겁게, 길이·소매는 가볍게. 없으면 1 */
export const WEIGHT = { chestHalfCm: 2, shoulderCm: 2, neckWidthCm: 2, collarCm: 2, frontNeckDepthCm: 1.5, backNeckDepthCm: 2, armholeDepthCm: 1.5, yokeDepthCm: 1.5 }
/** 입력 하나를 더 바꿀 때 더하는 비용 [튜닝]: 적게 건드리는 쪽 우선 */
export const PER_CHANGE = 2
/** 표준값에서 안 건드린 입력을 바꿀 때 더하는 비용 [튜닝]: docs/autofix-1203.md '안 건드린 입력은 바꾸지 않는 쪽 우선' */
export const PER_UNTOUCHED = 1
/** 입력 하나를 바꾸는 최대 폭(cm) [튜닝]: 이보다 크면 같은 옷이라고 보기 어렵다고 본다 */
export const MAX_CHANGE_CM = 12
/** 한 후보에서 바꾸는 입력 수 최대 [튜닝] */
export const MAX_KEYS = 3
export const MAX_CANDIDATES = 3
/** 다음 깊이로 넘기는 상태 수 [튜닝] */
export const BEAM = 4
/** 검사 한 번 = 제도 + 검증. 요청 하나에 쓰는 최대 횟수 [튜닝]: 시계가 아니라 횟수로 끊어 같은 요청은 늘 같은 답 */
export const MAX_EVALS = 170
/** 답이 없을 때 '어디까지 가능한지' 찾는 횟수와 한 번의 검사 예산 [튜닝] */
export const FAR_STEPS = 3
export const FAR_EVALS = 40
/** 민감도 시험 폭(cm) [튜닝]·첫 걸음(cm)·걸음 배수·좁히기 폭(cm) [튜닝] */
export const PROBE_CM = 0.3
export const STEP0_CM = 0.4
export const STEP_MUL = 1.9
export const BISECT_CM = 0.06
/** 고정값 유지 허용(mm) — docs/autofix-1203.md G 판정 */
export const PIN_MM = 0.5
/**
 * 여유(G 후속 1): 막던 조건을 겨우 넘긴 값에 더하는 폭(mm, 그 입력의 공개 완성 치수 공차). 크기는 공개 공차 그대로이고, 그만큼 더 옮기는 방식은 [튜닝]이다.
 * T1 = 셔츠 공차(td-fix-01 A-1, 가상 제작 SOURCES와 같은 값) · 티에는 준용 [추정]. 티 총장만 S6 A-A-50013 ±1″.
 * 진동 깊이 = 진동 직선 ±10mm(verify/tolerance.mjs T1)를 준용 [추정] · 티 넥 너비·깊이 3mm = verify/tolerance.mjs의 practice 값 [튜닝, 공개 근거 없음]. 표에 없는 입력(요크)은 여유를 주지 않는다. 합격선이 아니다 — 판정은 engine/verify가 한다
 */
const IN = 25.4
export const MARGIN_MM = {
  shirt: { chestHalfCm: 0.4 * IN, waistHalfCm: 0.4 * IN, hemHalfCm: 0.4 * IN, shoulderCm: 0.4 * IN, lengthCm: 0.5 * IN, bicepsHalfCm: 0.3 * IN, sleeveLengthCm: 0.5 * IN, collarCm: 0.3 * IN, cuffCm: 0.3 * IN, armholeDepthCm: 10 },
  tshirt: { chestHalfCm: 0.4 * IN, hemHalfCm: 0.4 * IN, shoulderCm: 0.4 * IN, lengthCm: 1 * IN, bicepsHalfCm: 0.3 * IN, sleeveLengthCm: 0.5 * IN, armholeDepthCm: 10, neckWidthCm: 3, frontNeckDepthCm: 3, backNeckDepthCm: 3 },
}
export const marginSource = (item, k) => (/Neck|neckWidth/.test(k) ? '[튜닝]' : k === 'armholeDepthCm' ? 'T1 진동 직선 준용 [추정]' : item === 'tshirt' && k === 'lengthCm' ? 'S6 ±1″' : item === 'tshirt' ? 'T1(티에 준용 [추정])' : 'T1')
/** 여유를 다 줄 수 없을 때 시도하는 비율 [튜닝] */
export const MARGIN_STEPS = [1, 0.5, 0.25]
/** 몸 쪽 판정에서 '줄었다'로 보는 최소 변화(mm·%) [튜닝]: 반올림 잡음(0.01cm 입력)보다 크게 */
export const EASE_EPS = 0.05
