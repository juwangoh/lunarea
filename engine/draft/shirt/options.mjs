// 셔츠 입력(cm) → 엔진 내부 치수(mm). docs/shirt-v1.md 2·3절. 근거 research/shirt-01.md.
// 모르는 칸은 STD_SHIRT(Simon × designer-m, 3절)를 가슴·칼라 비율로 따라가게 채운다(티셔츠 normalize와 같은 방식).
// [simon options.mjs] = @freesewing/simon 4.10.2 src/options.mjs (MIT, Joost De Cock) — 식만 옮기고 우리 좌표(옷 실측)로 다시 썼다.

/**
 * 표준 레귤러 드레스 셔츠 M (shirt-v1 3절 = Simon × designer-m 반올림). 허리·밑단만 한국 기성복 레귤러로 조정(WAIST_BASIS).
 * 허리 49 · 밑단 50 (사용자 결정 2026-11-26, docs/td-fix-v1.md #4, research/td-fix-01.md C-9):
 *  - 한국 기성 드레스셔츠 10개 브랜드(안동주·이정임 2018) 최다 빈도 가슴 − 허리 = 둘레 10cm(102/92·103/93·104/94 …) → 반폭 5cm: 54 − 5 = 49
 *  - 밑단 = 허리 + 1cm(엉덩이에 끼지 않게, td-fix-01 C-9 "허리 + 약 1~2cm"). Simon 규칙(밑단 ≥ 허리)도 만족
 *  - 참고(기록): Simon designer-m 다트 없음 43.1(둘레 21.9cm 감소) · Simon 기본(다트 몫 옆선) 46 · Lands' End REGULAR 2″(51.5) · TAILORED 3¾″(49.2)
 */
export const WAIST_BASIS = { regularCircMm: 100, source: '안동주·이정임 2018 한국 기성복 10개 브랜드 최다 빈도(S23)', hemOverWaistMm: 10,
  record: { simonNoDart: 431.3, simonDartShare: 460, landsEndRegular: 515.1, landsEndTailored: 492 } }
export const STD_SHIRT = {
  collarCm: 38.3, chestHalfCm: 54, waistHalfCm: 49, hemHalfCm: 50, lengthCm: 74, shoulderCm: 46,
  sleeveLengthCm: 67.3, bicepsHalfCm: 19.4, cuffCm: 20.4, cuffHeightCm: 6.5, yokeDepthCm: 9.7,
  standHeightCm: 3.0, collarHeightCm: 3.7, collarPointCm: 5.6, placketWidthCm: 3.0, buttonPlacketCm: 1.9,
  armholeDepthCm: 27.1, sleevePlacketCm: 16.3, buttons: 7, shoulderSlopeDeg: 16, seamAllowanceCm: 1,
}
// 어깨 경사 12 → 16°(사용자 결정 12/1, docs/body-fix-1203.md ①): 티셔츠와 같은 값(11/26 결정). 12°(Simon = body JSON FreeSewing 정의)는 몸 모델 표면 경사(남 20°·여 22°)보다 8° 완만해
// 3D에서 SP가 11.9mm 들떴다(build-1126-log '셔츠 어깨·커프 1201'). Simon 골든 비교·fromBody는 몸 JSON 값을 그대로 쓴다(의도된 차이)
export const STD_COLLAR_ANGLE = 85 // [simon options.mjs] collarAngle 85°

/** 고정 상수(Simon 기본값, 옵션으로 노출하지 않음) — shirt-v1 3절 */
export const FIXED = {
  collarEase: 0.02,        // [simon options.mjs] collarEase 2% (Brian 5%를 덮어씀)
  collarFactor: 5,         // [simon options.mjs] collarFactor 5 → 목옆점 x = 칼라/5
  backNeckCutout: 0.05,    // [brian base.mjs] backNeckCutout 5% (목둘레 기준)
  shoulderEase: 0.02,      // [simon options.mjs] shoulderEase 2%
  acrossBack: 0.98,        // [brian base.mjs] acrossBackFactor 98%
  frontArmholeDeeper: 0.002, // [brian base.mjs] frontArmholeDeeper 0.2% (몸 가슴 기준)
  chestEase: 0.15,         // [brian base.mjs] chestEase 15% (몸 가슴 환산에만 씀)
  lengthBonus: 0.25,       // [simon options.mjs] lengthBonus 25% → 엉덩이선 = 총장 / 1.25
  waistToHips: 120,        // [가정] designer-m 허리 → 윗엉덩이(body-01 2절 hips 정의 '허리 아래 12cm')
  yokeHeight: 0.7,         // [simon options.mjs] yokeHeight 70%
  boxPleatWidth: 0.07, boxPleatFold: 0.15, // [simon options.mjs] 폭 = 어깨너비 7%, 접힘 = 폭 × 15%
  // 앞 단추(12/2 사용자 결정, research/detail-01 3-1·3-3). Simon buttonFreeLength 2%·extraTopButton(간격/2)은 쓰지 않는다(스탠드 1 + 덧단 n)
  firstButtonFromBandMm: 73,   // 칼라 밴드 아래 끝 → 첫 덧단 단추 중심 2⅞″ [detail-01 S9 Proper Cloth]
  buttonSpacingMm: [79, 89],   // 첫 단추 제외 중심~중심 3⅛·3¼·3½″ [detail-01 S9]
  lastButtonToHemMm: 83,       // 마지막 단추 ↔ 밑단 여유 3¼″ [detail-01 S26 Kohl's 핏 교육 자료 사례, 발췌 확인(원문 열람 전)] — 12/2 사용자 결정(처음 '약 100mm' [가정]에서 바꿈)
  buttonLigne: 18,             // 셔츠 앞단추 18L [detail-01 3-3: 18L ≈ 11.4mm] — 스탠드·커프도 같은 단추 [가정]
  ligneMm: 0.635,              // 1 ligne = 1/40″ [detail-01 S18]
  buttonholeEaseMm: 3,         // 납작 단추 단춧구멍 = 지름 + 약 ⅛″(3mm, 두께 몫) [detail-01 S17 NMSU·Kentucky·Idaho 원문 문장] — 12/2 사용자 결정. 볼록·공 단추는 가장 두꺼운 곳을 재야 함(v1 범위 밖)
  collarStandBend: 3, collarStandCurve: 2, // [simon options.mjs] 도
  collarBend: 0.035, collarFlare: 3.5, collarGap: 0.025, collarRoll: 0.03, collarWidth: 1.2, // [simon options.mjs]
  hemCurve: 0.5,           // [simon options.mjs] hemCurve 50%: 라운드 밑단 옆선 끝 = 밑단 → 엉덩이선의 50% 위 (hemStyle 'baseball')
  cuffOverlap: 0.15, cuffEase: 0.2, cuffDrape: 0.05, cuffLength: 0.1, // [simon options.mjs]
  sleeveLengthBonus: 0.035, sleevePlacketLength: 0.25, sleevePlacketWidth: 0.13, // [simon options.mjs]
  sleevecapEase: 0,        // [library sleeve] sleevecapEase 0%(코드 기본. 문서 0.5cm와 다름 — research 1-3)
  sleeveWidthGuarantee: 0.9,
  ffsa: 1.5,               // [simon options.mjs] 통솔 시접 = 시접 × 150%
  buttonPlacketWidth: 0.05, buttonholePlacketWidth: 0.08, collarStandWidth: 0.08, // 목둘레 %
}
export const neckOf = (collarMm) => collarMm / (1 + FIXED.collarEase) // 칼라(넥라인) → 몸 목둘레 환산(Simon %-of-neck 규칙용)

export const REQUIRED = ['collarCm', 'chestHalfCm', 'lengthCm', 'sleeveLengthCm']
const REQ_NAME = { collarCm: '칼라(목둘레)', chestHalfCm: '가슴단면', lengthCm: '총장', sleeveLengthCm: '소매길이(또는 화장)' }
/** 입력 범위(cm·도·개). 범위 근거: 스탠드·깃·커프 높이는 shirt-v1 V14(Simon 옵션 범위 환산), 나머지는 FreeSewing 남성 사이즈 34~44 Simon 결과를 넉넉히 감싼 값 [가정] */
export const LIMITS = {
  collarCm: [30, 50], chestHalfCm: [40, 80], waistHalfCm: [34, 80], hemHalfCm: [36, 82], lengthCm: [55, 100], shoulderCm: [36, 60],
  sleeveLengthCm: [45, 80], sleeveFromCbCm: [65, 110], bicepsHalfCm: [13, 30], cuffCm: [15, 30], cuffHeightCm: [4, 9], yokeDepthCm: [4, 16],
  standHeightCm: [2, 4.5], collarHeightCm: [2.5, 7], collarPointCm: [3.5, 11], placketWidthCm: [1.5, 5], buttonPlacketCm: [1, 4],
  armholeDepthCm: [19, 36], sleevePlacketCm: [8, 24], buttons: [4, 12], shoulderSlopeDeg: [5, 25], seamAllowanceCm: [0, 2], collarAngleDeg: [60, 130],
}
export const INPUT_KEYS = [...Object.keys(STD_SHIRT), 'collarAngleDeg', 'sleeveFromCbCm']
export const OPTIONS_DEFAULT = { backStyle: 'plain', cuffStyle: 'angled', buttons: 7 }
export const OPTION_VALUES = { backStyle: ['plain', 'boxPleat'], cuffStyle: ['angled', 'rounded', 'straight'], hemStyle: ['straight', 'curved'] }
// 밑단 모양(S1 12/13, shirt-v1 1절 v1.1 1순위): 'straight'(기본) | 'curved' = 라운드(셔츠 테일) [simon front.mjs·back.mjs hemStyle 'baseball']
//   기본(직선)은 options에 hemStyle을 적지 않는다 → 표준 셔츠 garment.options · 3D 캐시 키(silhouette keyOf) · 출력 바이트가 예전 그대로

/** 옵션 정리: 알 수 없는 값은 기본값 */
export function normalizeOptions(o = {}, input = {}) {
  const out = { ...OPTIONS_DEFAULT }
  if (OPTION_VALUES.backStyle.includes(o.backStyle)) out.backStyle = o.backStyle
  if (OPTION_VALUES.cuffStyle.includes(o.cuffStyle)) out.cuffStyle = o.cuffStyle
  if (o.hemStyle === 'curved') out.hemStyle = 'curved'
  const b = Number(o.buttons ?? input.buttons)
  if (Number.isFinite(b)) out.buttons = Math.round(Math.max(4, Math.min(12, b)))
  return out
}

/**
 * 입력(cm) → { m: mm 치수, given, errors, options, notes }
 * 채우기 식은 전부 [가정]이고 STD에서는 STD 값 그대로가 나온다.
 */
export function normalizeShirt(input = {}, options = {}) {
  const errors = [], given = [], notes = []
  const v = {}
  for (const k of INPUT_KEYS) {
    if (input[k] != null && input[k] !== '') {
      const n = Number(input[k])
      if (!Number.isFinite(n)) { errors.push(`${k}: 숫자가 아닙니다`); continue }
      v[k] = n; given.push(k)
    }
  }
  // 화장(뒤 중심 → 커프 끝)을 주면 소매길이 = 화장 − 어깨너비/2 (Nairn 1881과 같은 식, research 4절)
  for (const k of REQUIRED) if (v[k] == null && !(k === 'sleeveLengthCm' && v.sleeveFromCbCm != null)) errors.push(`${REQ_NAME[k]}은(는) 꼭 필요합니다`)
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) if (v[k] != null && (v[k] < lo || v[k] > hi)) errors.push(`${k}: ${lo}~${hi} 범위 밖입니다 (${v[k]})`)
  const opt = normalizeOptions(options, input)
  const S = STD_SHIRT
  const mm = (k) => (v[k] != null ? v[k] * 10 : null)
  const C = mm('collarCm') ?? S.collarCm * 10
  const chestHalf = mm('chestHalfCm') ?? S.chestHalfCm * 10
  const rc = chestHalf / (S.chestHalfCm * 10), rk = C / (S.collarCm * 10)
  const neck = neckOf(C)
  const shoulder = mm('shoulderCm') ?? S.shoulderCm * 10 + 0.5 * (chestHalf - S.chestHalfCm * 10)
  let sleeveLength = mm('sleeveLengthCm')
  if (sleeveLength == null && v.sleeveFromCbCm != null) { sleeveLength = v.sleeveFromCbCm * 10 - shoulder / 2; notes.push(`화장 ${v.sleeveFromCbCm}cm → 소매길이 ${(sleeveLength / 10).toFixed(1)}cm (화장 − 어깨너비/2)`) }
  sleeveLength = sleeveLength ?? S.sleeveLengthCm * 10
  const stw = sleeveLength / (1 + FIXED.sleeveLengthBonus) // 몸 어깨→손목 환산 [simon options.mjs sleeveLengthBonus]
  const standHeight = mm('standHeightCm') ?? neck * FIXED.collarStandWidth
  const hemHalf0 = mm('hemHalfCm') ?? chestHalf * (S.hemHalfCm / S.chestHalfCm)
  const m = {
    collar: C, neck, chestHalf,
    waistHalf: mm('waistHalfCm'), // 없으면 옆선은 곧게(가슴 → 밑단 사이 값, geometry)
    hemHalf: hemHalf0,
    length: mm('lengthCm') ?? S.lengthCm * 10,
    shoulder,
    sleeveLength,
    bicepsHalf: mm('bicepsHalfCm') ?? S.bicepsHalfCm * 10 * rc,
    cuff: mm('cuffCm') ?? S.cuffCm * 10 * rk,
    cuffHeight: mm('cuffHeightCm') ?? stw * FIXED.cuffLength,
    yokeDepth: mm('yokeDepthCm'), // 없으면 진동 피치 높이의 70%(geometry S5)
    standHeight,
    collarHeight: mm('collarHeightCm') ?? standHeight * FIXED.collarWidth * (1 + FIXED.collarRoll),
    collarPoint: mm('collarPointCm'), // 없으면 flare 3.5° 고정에서 나온 값
    collarAngle: v.collarAngleDeg ?? STD_COLLAR_ANGLE,
    placketWidth: mm('placketWidthCm') ?? neck * FIXED.buttonholePlacketWidth,
    buttonPlacket: mm('buttonPlacketCm') ?? neck * FIXED.buttonPlacketWidth,
    armholeDepth: mm('armholeDepthCm') ?? S.armholeDepthCm * 10 * Math.sqrt(rc), // [가정] 비례 지수 0.5(shirt-v1 S4)
    sleevePlacket: mm('sleevePlacketCm') ?? FIXED.sleevePlacketLength * stw,
    shoulderSlope: v.shoulderSlopeDeg ?? S.shoulderSlopeDeg,
    seamAllowance: mm('seamAllowanceCm') ?? S.seamAllowanceCm * 10,
    buttons: opt.buttons,
    bodyShoulder: 450, // 드롭 카드 기준 몸(designer-m shoulderToShoulder)
  }
  // 밑단이 허리보다 좁으면 허리값으로 올린다 [simon front.mjs "Never make the hips more narrow than the waist"]
  if (m.waistHalf != null && m.hemHalf < m.waistHalf) { notes.push(`밑단단면이 허리단면보다 좁아 허리값(${(m.waistHalf / 10).toFixed(1)}cm)으로 올렸습니다(Simon 규칙)`); m.hemHalf = m.waistHalf }
  if (m.waistHalf != null && m.waistHalf > m.chestHalf) { notes.push('허리단면이 가슴단면보다 넓어 가슴값으로 내렸습니다'); m.waistHalf = m.chestHalf }
  return { m, given, errors, options: opt, notes }
}

/**
 * 몸 치수 흐름(shirt-v1 2-2): 몸 + 핏 → 셔츠 POM(cm). 결과에 "Simon 기준 추정" 표시.
 * waistToHips·hpsToBust가 프리셋에 없으면 [가정] 120·270(designer-m, 출처는 body 프리셋 sources 참고).
 */
export const FIT_EASE = { slim: 0.10, regular: 0.15, relaxed: 0.22, simon: 0.15 } // regular = [brian base.mjs] chestEase 15%, slim·relaxed [가정](범위 −4~35% 안)
// 허리 줄임(가슴 − 허리, 둘레 mm): regular = 한국 기성복 10cm(S23, 사용자 결정), slim = Lands' End Slim 4¼″(108), relaxed = Lands' End Traditional 2″(50.8), simon = Simon 식(아래)
export const FIT_WAIST = { slim: 108, regular: 100, relaxed: 50.8 }
export function fromBody(body, fit = 'regular') {
  const b = body.measurements || body
  const e = FIT_EASE[fit] ?? FIT_EASE.regular
  const w2h = b.waistToHips ?? FIXED.waistToHips
  const chest = b.chest * (1 + e), waist = b.waist * 1.15, hips = b.hips * 1.15
  // 허리: fit 'simon' = v1 플레인 뒤판에서 Simon 허리 줄임 중 다트 몫(backDartShaping 25%)을 옆선에 남긴다 [simon shared.mjs calculateReduction, back.mjs]
  //       나머지 핏 = 공개 레귤러핏 스펙의 줄임량(FIT_WAIST). 단 몸 허리 × 1.15보다 좁게 하지 않는다
  let waistHalf = fit === 'simon' ? (waist + 0.25 * (chest - waist)) / 2 : Math.max(waist, chest - (FIT_WAIST[fit] ?? FIT_WAIST.regular)) / 2
  if (waistHalf > chest / 2) waistHalf = chest / 2
  const r1 = (x) => Math.round(x * 10) / 10
  const cm = (mm) => r1(mm / 10)
  const stw = b.shoulderToWrist
  const neck = b.neck
  const input = {
    collarCm: cm(neck * 1.02),
    chestHalfCm: cm(chest / 2),
    waistHalfCm: cm(waistHalf),
    hemHalfCm: cm(Math.max(hips, waist) / 2), // [simon shared.mjs] 엉덩이가 허리보다 좁아지지 않게
    lengthCm: cm((b.hpsToWaistBack + w2h) * 1.25),
    shoulderCm: cm(b.shoulderToShoulder * 1.02),
    sleeveLengthCm: cm(stw * 1.035),
    bicepsHalfCm: cm((b.biceps * 1.15 * 1.1) / 2), // [가정] Simon 결과 회귀(5사이즈 1.101~1.104)
    cuffCm: cm(b.wrist * 1.2),
    cuffHeightCm: cm(stw * 0.1),
    armholeDepthCm: cm(b.hpsToWaistBack - b.waistToArmpit * (1 - 0.02 - 0.075)), // [brian base.mjs] armholeDepth 2% · bicepsEase/2
    standHeightCm: cm(neck * 0.08), placketWidthCm: cm(neck * 0.08), buttonPlacketCm: cm(neck * 0.05),
    sleevePlacketCm: cm(0.25 * stw),
    shoulderSlopeDeg: b.shoulderSlope ?? 12,
  }
  return { input, fit, basis: 'Simon 기준 추정', assumed: { waistToHips: b.waistToHips == null, hpsToBust: b.hpsToBust == null } }
}
