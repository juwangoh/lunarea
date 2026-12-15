// 사이즈 사다리(12/11 N1 사이즈 먼저 고르기). 브라우저(시작 03)와 엔진이 같이 읽는 잎 모듈(가져오는 것 없음).
// 걸음 = M에서 몇 칸(KS K 0050 가슴둘레 호칭 5cm 간격). S~XL ↔ 90~105는 12/6부터 쓰던 [가정] 대응, XS 85 · XXL 110은 같은 간격을 양 끝으로 한 칸씩 늘린 [가정].
export const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
export const SIZE_STEP = { XS: -2, S: -1, M: 0, L: 1, XL: 2, XXL: 3 }
export const KS_CHEST_ALL = { XS: 85, S: 90, M: 95, L: 100, XL: 105, XXL: 110 }
// 기준 몸 어깨(드롭 판정 기준)가 사이즈를 따라 움직이는 양(mm/사이즈) = 티 그레이딩 어깨너비 편차 1.5cm(engine/grade/rules.mjs TEE_GRADE.shoulderCm)
export const BODY_SHOULDER_STEP_MM = 15
/** 입력의 사이즈 표시(sizeLabel). 없거나 모르는 값이면 null → 예전 경로(가슴 폭으로 M 추정) 그대로 */
export const sizeLabelOf = (input) => (input && Object.prototype.hasOwnProperty.call(SIZE_STEP, input.sizeLabel) ? input.sizeLabel : null)
