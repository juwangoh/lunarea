// 그레이딩 규칙(12/6 묶음 C). 기준 사이즈 M에서 한 사이즈마다 더하고 빼는 값(POM 편차, cm). 근거는 docs/bench-C-1206.md 2절.
// 표기: [근거] 공개 자료 수치와 같은 값 · [가정] 공개 자료 범위 안에서 고른 값(실물·공장 표 대조 전). 보고에 [가정] 개수를 적는다.
//
// 근거(출처 코드):
//  G1 KS K 0050 「성인 남성복의 치수」(2025-09-17 개정, standard.go.kr): 호칭은 신체 치수(가슴둘레)를 직접 적는다. 가슴둘레 호칭 간격 5cm(90·95·100·105).
//     S/M/L/XL ↔ 90/95/100/105 대응은 국내 판매 표기 관례 [가정: KS 본문 표 미열람]
//  G2 Gildan Softstyle 64000 티 스펙(SanMar spec sheet): 가슴단면 18/20/22/24″(사이즈당 2″ = 5.08cm), 총장 28/29/30/31″(1″ = 2.54cm) — 미국 유니섹스, 국내보다 큰 편차
//  G3 국내 판매 반팔 티 실측(29CM, 무신사 판매 제품): 총장 69/72/75/78(3), 어깨 46/48.5/51/53.5(2.5), 가슴단면 52/55/58/61(3), 소매 24/25/26/27(1)
//  G4 Size.ly 그레이딩 글: 니트 상의 가슴 2.5cm(핵심 사이즈)·총장 1.3cm, "넥은 가슴보다 훨씬 덜, 소매단은 거의 안 움직인다", 가슴 편차는 앞·뒤·옆선에 나눠 준다
//
// 우리 값(사이즈당, cm): 가슴단면 2.5 = 몸 가슴둘레 5cm(G1)의 절반 → 몸 대비 여유가 사이즈마다 같다(핏 유지). G2(5.08)·G3(3)보다 작고 G4(2.5)와 같다.
export const SIZES = ['S', 'M', 'L', 'XL'] // 기본 세트(예전 응답 바이트 그대로). XS~XXL은 ALL_SIZES(12/11 N1, 요청할 때만)
export const BASE = 'M'
export const STEP = { S: -1, M: 0, L: 1, XL: 2, XS: -2, XXL: 3 } // XS·XXL은 12/11 N1(키 순서: 예전 넷 먼저)
// KS 호칭(가슴둘레 cm, G1) · 키는 바꾸지 않는다(총장 편차만, 키 호칭은 [가정]으로 표시만)
export const KS_CHEST = { S: 90, M: 95, L: 100, XL: 105 }
// 12/11 N1 XS~XXL: 같은 걸음(사이즈당 편차 그대로)을 양 끝으로 한 칸씩. 근거 = KS K 0050 가슴 호칭 5cm 간격(G1)이 85·110까지 이어짐 [가정: 본문 표 미열람],
// 끝 사이즈 편차를 S~XL과 같게 둔 것은 [가정](G2 Gildan은 XS~3XL 가슴 2″ 일정 · 유니클로는 XL부터 3→4cm로 커짐 — 둘 사이에서 일정 쪽을 고름)
export { SIZE_ORDER as ALL_SIZES, KS_CHEST_ALL } from '../draft/sizes.mjs'
// 12/11 N1 끝 사이즈(XS·XXL) 엔진 한계 조정: 같은 걸음으로 줄이고 늘리면 검증 실패가 나는 곳이 있다(예: 티 XS 진동이 KS XS 몸 겨드랑이에 닿음 B1 −10mm,
// 어깨끝이 앞품 5″ 최소폭점보다 넓어 드롭 숄더 곡선 X3 · 셔츠 XS 소매길이가 가슴 비례 실물 범위 밖 P4). 기준은 그대로 두고, 브랜드 출처와 같은 방식(source.mjs engineAdjust)으로
// 실패 부위만 1mm씩 옮긴 가장 작은 조정을 그 사이즈에만 쓴다(grade/index.mjs sizeAdjust). S~XL은 조정하지 않는다(예전 값 그대로). 아래 표는 규칙으로 고정한 몫(지금은 없음)
export const EXT_FIX = { tshirt: {}, shirt: {} }
export const EXT_SIZES = ['XS', 'XXL']
/** KS 규칙 한 부위·한 사이즈의 M 대비 편차(cm) = 편차 × 걸음 + 끝 사이즈 조정(S~XL은 0을 더함 → 예전 값과 같은 수) */
export const ksStep = (item, table, key, size) => table[key].d * STEP[size] + (EXT_FIX[item]?.[size]?.[key]?.cm || 0)
export const EXT_ASSUMED = [
  { key: 'ks-xs-xxl', text: 'KS 가슴 호칭 85(XS)·110(XXL) ↔ 알파 사이즈 대응 [가정]' },
  { key: 'end-step', text: 'XS·XXL 편차 = S~XL과 같은 사이즈당 편차(끝에서 커지지 않음) [가정]' },
]

// 티 POM 편차(사이즈당 cm). key = draftTee 입력 키
export const TEE_GRADE = {
  chestHalfCm: { d: 2.5, name: '가슴단면', basis: 'G1·G4', assumed: false },
  hemHalfCm: { d: 2.5, name: '밑단단면', basis: '가슴과 같게(옆선 평행, G4 "옆선에 나눠 줌")', assumed: true },
  lengthCm: { d: 2.0, name: '총장', basis: 'G4 1.3 ~ G2 2.54 사이', assumed: true },
  shoulderCm: { d: 1.5, name: '어깨너비', basis: 'G3 2.5보다 작게(가슴 5의 0.3)', assumed: true },
  armholeDepthCm: { d: 1.0, name: '진동 깊이', basis: '가슴 편차의 0.4 [가정]', assumed: true },
  bicepsHalfCm: { d: 1.0, name: '소매통단면', basis: '[가정] 가슴단면 편차의 0.4', assumed: true },
  sleeveLengthCm: { d: 1.0, name: '소매길이', basis: 'G3 1', assumed: false },
  sleeveOpeningHalfCm: { d: 0.75, name: '소매단단면', basis: '[가정] 소매통 편차의 0.75(G4 "소매단은 덜")', assumed: true },
  neckWidthCm: { d: 0.5, name: '넥 너비(완성 끝)', basis: '[가정] G4 "넥은 가슴보다 훨씬 덜"', assumed: true },
  frontNeckDepthCm: { d: 0.3, name: '앞목 깊이(완성 끝)', basis: '[가정]', assumed: true },
  backNeckDepthCm: { d: 0, name: '뒷목 깊이', basis: '고정(밴드 폭과 같이 안 바뀜)', assumed: false },
  neckbandHeightCm: { d: 0, name: '넥밴드 높이', basis: '고정(부자재 폭)', assumed: false },
}

// 검증용 몸 편차(designer-m에서 사이즈당 mm). 가슴만 KS 간격(G1), 나머지는 [가정]
export const BODY_GRADE = {
  chest: { d: 50, assumed: false }, highBust: { d: 50, assumed: true }, underbust: { d: 50, assumed: true },
  waist: { d: 50, assumed: true }, seat: { d: 40, assumed: true }, hips: { d: 40, assumed: true },
  neck: { d: 10, assumed: true }, shoulderToShoulder: { d: 15, assumed: true }, biceps: { d: 15, assumed: true },
  wrist: { d: 5, assumed: true },
}

// 허용 오차(묶음 C 합격선, 시험 전에 정함)
export const TOL = {
  pomMm: 0.5,        // 사이즈별 POM − (M + 편차 × 걸음) 차이
  markerMm: 0,       // 배치 조각 겹침 0, 폭 넘침 0
}
export const assumedCount = (sizes) => (sizes && sizes.some((x) => x === 'XS' || x === 'XXL') ? EXT_ASSUMED.length : 0) + Object.values(TEE_GRADE).filter((r) => r.assumed).length + Object.values(BODY_GRADE).filter((r) => r.assumed).length + 1 /* KS 호칭↔S~XL 대응 */ + 2 /* 원단 귀 여백·마커 여유 */

// 셔츠 POM 편차(사이즈당 cm). 가슴은 티와 같은 근거(G1), 나머지는 셔츠 공개 근거가 약해 대부분 [가정].
//  G5 KS K 0050은 정장용 드레스셔츠 치수를 포함(목둘레 호칭) [확인: 적용 범위 문장]. 목둘레 간격은 본문 미열람 → 1.5cm [가정](1cm 호칭 간격과 알파 사이즈 1″ 사이)
export const SHIRT_GRADE = {
  collarCm: { d: 1.5, name: '칼라(목둘레)', basis: 'G5 [가정] 1~2.54 사이', assumed: true },
  chestHalfCm: { d: 2.5, name: '가슴단면', basis: 'G1(몸 가슴 5cm ÷ 2)', assumed: false },
  waistHalfCm: { d: 2.5, name: '허리단면', basis: '가슴과 같게(허리 줄임 유지) [가정]', assumed: true },
  hemHalfCm: { d: 2.5, name: '밑단단면', basis: '가슴과 같게 [가정]', assumed: true },
  lengthCm: { d: 2.0, name: '총장', basis: '[가정] 티와 같게(G4 1.3~G2 2.54 사이). 1.5로 두면 XL이 검증 P4 총장(가슴 비례 실물 범위)에서 −29.8mm 실패(12/6 시험)', assumed: true },
  shoulderCm: { d: 1.5, name: '어깨너비', basis: '티와 같게 [가정]', assumed: true },
  armholeDepthCm: { d: 1.0, name: '진동 깊이', basis: '티와 같게 [가정]', assumed: true },
  sleeveLengthCm: { d: 1.0, name: '소매길이', basis: 'G3 1(티)과 같게 [가정]', assumed: true },
  bicepsHalfCm: { d: 1.0, name: '소매통단면', basis: '티와 같게 [가정]', assumed: true },
  cuffCm: { d: 0.5, name: '커프 둘레', basis: '[가정] G4 "소매단은 거의 안 움직인다"', assumed: true },
  // 고정(0): 요크 깊이·스탠드·깃 높이·깃 끝·덧단·커프 높이 — 부품 폭은 사이즈와 무관(G4)
}
// 12/11 D2 결정 15: 여 셔츠 깃(목둘레) 걸음은 약 1cm 따로. 남 1.5cm 걸음이면 여 M 깃 32.6 → XS 29.6cm로 입력 하한(30) 밖이라 XS를 못 만들었다(R4).
//  근거: KS K 0051 「성인 여성복의 치수」 목둘레 호칭 간격이 남성(G5)보다 좁음 [가정: 본문 표 미열람] — 1cm(여 XS 30.6 → 범위 안). 나머지 부위는 남 표와 같음(여성 KS 편차표는 전시 뒤)
export const SHIRT_GRADE_F = { ...SHIRT_GRADE, collarCm: { d: 1.0, name: '칼라(목둘레)', basis: '여: KS K 0051 목둘레 간격 [가정] 1cm(남 1.5보다 좁음)', assumed: true } }
/** 셔츠 편차 표: 작업대 몸이 여 몸이면 여 표(깃 걸음 1cm), 그 밖(몸 없음 · 남)은 예전 표 그대로 */
export const shirtGradeFor = (body) => (body?.sex === 'f' ? SHIRT_GRADE_F : SHIRT_GRADE)
export const shirtAssumedCount = () => Object.values(SHIRT_GRADE).filter((r) => r.assumed).length

/** 12/11 N1: 몸을 사이즈에 맞춰(designer-m 기준 KS 걸음, BODY_GRADE). M·모르는 사이즈는 그대로. grade/index.mjs gradedBody와 같은 식(이름표만 KS_CHEST_ALL) */
import { KS_CHEST_ALL as _KS_ALL } from '../draft/sizes.mjs'
export function sizedBody(base, size) {
  const k = STEP[size]
  if (!k || !base?.measurements) return base
  const mm = { ...base.measurements }
  for (const [key, r] of Object.entries(BODY_GRADE)) if (mm[key] != null) mm[key] = mm[key] + r.d * k
  return { ...base, id: `${base.id}-${size}`, label: `${base.label} ${size}(KS 가슴 ${_KS_ALL[size]})`, measurements: mm, source: 'graded' }
}
