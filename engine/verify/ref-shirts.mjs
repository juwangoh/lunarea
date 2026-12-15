// 셔츠 기준 실물 값(실물 셔츠 대신, 사용자 결정 Q6): 공개 스펙 여러 제품을 가슴 비례 범위로 대조한다(td-fix-v1 #1).
// 기준 제품: 한국 기성 드레스셔츠 10개 브랜드(S23) · FreeSewing Simon × designer-m(S17, 우리 POM 정의로 잰 값 — test/fixtures/simon-golden.json을 pt-shirt로 그려 측정, 골든 곡선 차 ≤1mm)
//          · Lands' End 446 REGULAR(S21) · Brooks Brothers BB18000(S24). 공차 Proper Cloth 공개표(S18).
/** Proper Cloth 공차(S18, mm): 통과 = 공차, 경고 = 2 × 공차(사용자 결정 td-fix-v1 #1 — 반폭류 ±10/20) */
export const SHIRT_TOL = {
  collar: { name: '칼라', pass: 7.6 }, cuff: { name: '커프 둘레', pass: 7.6 }, bicepsHalf: { name: '소매통단면', pass: 7.6 },
  chestHalf: { name: '가슴단면', pass: 10 }, waistHalf: { name: '허리단면', pass: 10 }, hemHalf: { name: '밑단단면', pass: 10 },
  shoulder: { name: '어깨너비', pass: 10 }, yokeDepth: { name: '요크 높이', pass: 10 }, length: { name: '총장', pass: 12.7 }, sleeveLength: { name: '소매길이', pass: 12.7 },
}
/** 표준 M(가슴단면 51~57cm) — 사이즈 표시용 */
// Simon 4.10.2 소매산 높이 ↔ 어깨 경사(12/2 갈래 X 실행: FreeSewing cisMaleAdult 36·38·40, backDarts never, hemStyle straight, shoulderSlope만 바꿈).
// X2.ref.capHeight 범위(140~170mm)는 Simon 기본 경사(12°)로 그린 결과라, 경사가 다른 패턴은 같은 경사의 Simon 결과와 비교해야 한다.
// 경사 s의 범위 = [140,170] + (평균(s) − 평균(12°)) [유도: 아래 실행값 선형 보간]. 실행 스크립트는 build-1126-log '셔츠 제도 수정 (갈래 X)' 절.
export const SIMON_CAP_BY_SLOPE = { slopes: [10, 12, 14, 16, 18, 20], cis36: [153.5, 146.6, 140.6, 136.2, 128.5, 124], cis38: [159.4, 153.3, 147, 142.6, 134.6, 129.9], cis40: [166.8, 159, 153.5, 147.9, 141.5, 135.9] }
export function simonCapShiftMm(slopeDeg) {
  const T = SIMON_CAP_BY_SLOPE, mean = T.slopes.map((_, i) => (T.cis36[i] + T.cis38[i] + T.cis40[i]) / 3)
  const at = (s) => { const x = Math.min(T.slopes.at(-1), Math.max(T.slopes[0], s)); let i = 0; while (i < T.slopes.length - 2 && x > T.slopes[i + 1]) i++
    const t = (x - T.slopes[i]) / (T.slopes[i + 1] - T.slopes[i]); return mean[i] + t * (mean[i + 1] - mean[i]) }
  return at(slopeDeg) - at(12)
}
export const isShirtSizeM = (chestHalf) => chestHalf >= 510 && chestHalf <= 570

/**
 * 가슴 비례 범위 대조(사용자 결정 td-fix-v1 #1, research/td-fix-01 A-1): 기준 제품마다 r = 값 ÷ 가슴 반폭,
 * 지금 가슴 반폭 H에서 범위 [min r · H, max r · H] ± 공차. 기준 제품이 1개뿐인 항목은 범위가 한 점이라 정보로 내린다.
 * 값은 mm(완성 치수, 인치 × 25.4, 둘레 ÷ 2). 한국 기성복은 논문 표의 브랜드 간 범위(최소·최대)를 두 점으로 넣었다.
 */
const IN = 25.4, h = (inch) => +(inch * IN / 2).toFixed(1), L = (inch) => +(inch * IN).toFixed(1)
export const SHIRT_REF_PRODUCTS = [
  // 한국 기성 드레스셔츠 10개 브랜드(S23, Table 5~10) — 호칭 95·100, 브랜드 간 최소·최대
  { id: 'kr95-min', source: 'S23', chestHalf: 512.5, values: { collar: 385, shoulder: 440, sleeveLength: 590 }, raw: '호칭 95: 가슴 101~104 · 목 38.5 · 어깨 44 · 소매 59' },
  { id: 'kr95-max', source: 'S23', chestHalf: 512.5, values: { collar: 390, shoulder: 460, sleeveLength: 620 }, raw: '호칭 95: 목 39 · 어깨 46 · 소매 62' },
  { id: 'kr100-min', source: 'S23', chestHalf: 537.5, values: { collar: 405, shoulder: 455, sleeveLength: 600 }, raw: '호칭 100: 가슴 105~110 · 목 40.5 · 어깨 45.5 · 소매 60' },
  { id: 'kr100-max', source: 'S23', chestHalf: 537.5, values: { collar: 410, shoulder: 480, sleeveLength: 630 }, raw: '호칭 100: 목 41 · 어깨 48 · 소매 63' },
  // 한국 기성복 브랜드별 최다 빈도 가슴/허리(둘레 cm) — 허리 감소 10cm가 지배적(사용자 결정 td-fix-v1 #4)
  ...[['B1', 102, 92], ['B3', 103, 93], ['B4', 103, 92], ['B5', 104, 94], ['B7', 103, 93], ['B8', 104, 94], ['B10', 104, 94]].map(([b, c, w]) => ({ id: `kr-${b}`, source: 'S23', chestHalf: c * 5, values: { waistHalf: w * 5 }, raw: `${b} 가슴 ${c} · 허리 ${w}` })),
  // Lands' End 446 REGULAR 15½(S21) 가슴 47″ · 허리 45″ = 줄임 2″(5.1cm) — 남 레귤러 v2 줄임 6cm 근거(bench-A-1206 1절). 없으면 v2가 P4.physical.waistHalf 실패
  { id: 'le-15.5-waist', source: 'S21', chestHalf: h(47), values: { waistHalf: h(45) }, raw: 'REGULAR 15½: 가슴 47″ · 허리 45″' },
  // FreeSewing Simon × designer-m(S17) — 우리 POM 정의로 잰 값(가슴 1″ 아래 535)
  { id: 'simon-m', source: 'S17', chestHalf: 535, values: { collar: 382.5, shoulder: 459, length: 737.5, sleeveLength: 672.7, cuff: 204, bicepsHalf: 190.8, yokeDepth: 97.2 }, raw: 'Simon 4.10.2 기본 × designer-m' },
  // Lands' End 446 REGULAR(S21) — 칼라 사이즈별 가슴·뒤 기장
  ...[[14.5, 43, 32.5], [15, 45, 32.75], [15.5, 47, 33], [16, 49, 33.25]].map(([n, c, len]) => ({ id: `le-${n}`, source: 'S21', chestHalf: h(c), values: { collar: L(n), length: L(len) }, raw: `REGULAR ${n}: 가슴 ${c}″ · 뒤 기장 ${len}″` })),
  // Brooks Brothers BB18000 M(S24)
  { id: 'bb18000-m', source: 'S24', chestHalf: L(22.5), values: { collar: L(16.75), length: L(30.5) }, raw: 'M: 가슴 반폭 22½″ · 목 16¾″ · 뒷중심 길이 30½″' },
]
/** 항목별 비율 범위 */
export function shirtRefRange(key) {
  const items = SHIRT_REF_PRODUCTS.filter((p) => p.values[key] != null)
  if (!items.length) return null
  const rs = items.map((p) => p.values[key] / p.chestHalf)
  return { rMin: Math.min(...rs), rMax: Math.max(...rs), n: items.length, sources: [...new Set(items.map((p) => p.source))], items: items.map((p) => ({ id: p.id, raw: p.raw, r: +(p.values[key] / p.chestHalf).toFixed(4) })) }
}

// 셔츠 출처(S17~S24). 공용 sources.mjs(다른 작업이 고치는 중)를 건드리지 않으려고 여기 두고, verify/shirt.mjs가 SOURCES에 합친다.
export const SHIRT_SOURCES = {
  S17: { id: 'S17', short: 'FreeSewing Simon 4.10.2(셔츠)', url: 'https://freesewing.eu/docs/designs/simon/', license: 'MIT', grade: 'A',
    principle: '넥라인·스탠드·깃이 같은 칼라 값에서 출발(넥 = 목 × 1.02), 소매산 길이 = 진동(앞 + 요크 + 뒤) + 이즈 0, 요크 = 어깨끝 → 진동 피치 70%, 커프 = 손목 × 1.2 × 1.15, 뒤 노치 = 요크선' },
  S18: { id: 'S18', short: 'Proper Cloth 봉제 공차(공개표)', url: 'https://propercloth.com/reference/accepted-sewing-tolerances-for-proper-cloth-garments/', license: '사실 수치(인용)', grade: 'B',
    principle: '칼라·커프·소매폭 ±0.3″(±8mm), 가슴·허리·밑단·요크·어깨 ±0.4″(±10mm), 길이·소매 ±0.5″(±13mm). 세탁 전 기준' },
  S19: { id: 'S19', short: 'Nairn 1881 셔츠 재단서', url: 'https://archive.org/details/cihm_34564', license: 'Public Domain', grade: 'A',
    principle: '소매 길이 = (뒤 중심 → 손목) − (뒤 중심 → 어깨점), 밴드를 칼라 사이즈에 먼저 맞추고 넥라인을 밴드에 맞춘다' },
  S20: { id: 'S20', short: 'Vincent c.1890 셔츠 장(Yoked shirts)', url: 'https://archive.org/details/vincentmakingshirts18xx', license: 'Public Domain Mark 1.0', grade: 'A',
    principle: '앞목 너비·깊이 = 목/6, 요크 2겹, 소매산 2½~3½″(낮을수록 편한 소매), 커프·밴드 = 둘레/2 + 여유' },
  S21: { id: 'S21', short: "Lands' End 446 드레스 셔츠 완성 치수", url: 'https://www.landsend.com/garment_measurements/446_core_pdp_spec.pdf', license: '사실 수치(인용)', grade: 'B',
    principle: 'REGULAR: 가슴 − 허리 = 2″(전 사이즈), TAILORED 3¾″. 15½: 가슴 47″·허리 45″·뒤 기장 33″' },
  S22: { id: 'S22', short: 'FreeSewing models cisMaleAdult(몸 치수)', url: 'https://github.com/freesewing/freesewing/tree/develop/packages/models', license: 'MIT', grade: 'B',
    principle: '남성 34~44 사이즈 몸 치수. 36(가슴 947): waistToHips 126 · hpsToBust 270, 34(가슴 895): 121 · 261. waistToHips ≈ 0.48 × waistToSeat' },
  S23: { id: 'S23', short: '안동주·이정임 2018 한국 기성 드레스셔츠 10개 브랜드', url: 'https://koreascience.kr/article/JAKO201834663386906.pdf', license: '논문(수치 인용)', grade: 'A',
    principle: '호칭 95·100·105·110(가슴), 목둘레 2cm 간격. 브랜드 최다 빈도 가슴 − 허리 = 둘레 10cm(102/92·103/93·104/94 …). 95: 목 38.5~39·어깨 44~46·가슴 101~104·소매 59~62' },
  S25: { id: 'S25', short: 'Proper Cloth 첫 단추 위치·간격(research/detail-01 S9)', url: 'https://propercloth.com/reference/top-button-placement/', license: '사실 수치(인용)', grade: 'B',
    principle: '칼라 밴드 아래 끝 → 첫 단추 중심 2⅞″(73mm), 올림·내림 ±1″. 첫 단추 제외 간격 3⅛·3¼·3½″(79·83·89mm)' },
  S26: { id: 'S26', short: '단춧구멍 길이 규칙 NMSU·Kentucky·Idaho + ligne 환산(research/detail-01 S17·S18)', url: 'https://pubs.nmsu.edu/_c/C231/', license: '원리만 요약', grade: 'B',
    principle: '단춧구멍 = 단추 지름 + 두께. 납작 단추는 지름 + 약 ⅛″(3mm). 1 ligne = 1/40″ = 0.635mm, 18L ≈ 11.4mm → 구멍 14.4mm' },
  S24: { id: 'S24', short: 'SanMar Brooks Brothers BB18000 M 스펙', url: 'https://www.sanmar.com/p/29473/specSheetMeasurements', license: '사실 수치(인용)', grade: 'B',
    principle: 'M: 뒷중심 길이 30½″, 가슴 반폭 22½″, 목둘레 16¾″' },
}
