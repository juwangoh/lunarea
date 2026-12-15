// 셔츠 핏(실루엣) 변주 — 갈래 W(docs/efw-1203.md). 몸 프리셋 + 핏 id → 셔츠 입력(cm). 브라우저·Node 공용, 순수 함수.
// 뼈대는 options.mjs fromBody(Simon 기준 추정)이고, 여기서는 핏마다 달라지는 값만 정한다. 남 regular는 STD_SHIRT 그대로다(표준 M 흐름·캐시 불변).
// 근거 표시: basis 'source' = 공개 자료, 'rule' = 엔진에 이미 있던 규칙(options.mjs), 'assumed' = [가정]
import { STD_SHIRT, FIXED, fromBody } from './options.mjs'

export const FIT_SOURCES = {
  W1: { short: 'Threads T221 여유 표(블라우스·드레스, 가슴)', url: 'https://www.threadsmagazine.com/membership/pdf/260641/T221-FT-Ease-Place.pdf', note: 'fitted 3~4″ · semifitted 4~5″ · loose 5~8″ · very loose 8″+ (검색 요약으로 확인, PDF 본문은 열지 못함)' },
  W2: { short: 'SanMar · Brooks Brothers BB18001 여 셔츠 스펙', url: 'https://www.sanmar.com/p/29474/specSheetMeasurements', note: 'XS(가슴 32~34″): 가슴단면 18½″(47.0) · 뒤 기장 26½″(67.3) · 뒤 중심 소매 31½″(80.0) / S: 기장 27″(68.6) (원문 확인)' },
  W3: { short: 'MUJI 여 워시드 브로드·리넨 셔츠 XS', url: 'https://muji.ca/products/womens-washed-broad-long-sleeve-shirt-bcb3523a', note: '가슴 102~107 · 어깨 39~41 · 소매 57.5~59.5 · 기장 65~66 · 밑단 105.7(가슴 107) (검색 요약으로 확인)' },
  W4: { short: '여 셔츠 외관 여유 연구(IJCST 2020, 일본 여대생 20명)', url: 'https://emerald.com/insight/content/doi/10.1108/IJCST-03-2020-0031', note: '핏 스타일 엉덩이 여유 2~6cm · 직선 스타일 약 4cm(초록 확인)' },
  W5: { short: "Lands' End 남 셔츠 스펙(td-fix-01 C-9)", url: 'https://www.landsend.com/garment_measurements/413634_core_pdp_spec.pdf', note: 'Slim 허리 줄임 4¼″(10.8cm)' },
  W6: { short: '한국 기성 드레스셔츠 10개 브랜드(S23, td-fix-01 C-9)', url: 'https://koreascience.kr/article/JAKO201834663386906.pdf', note: '가슴 − 허리 최다 10cm · B2 6cm' },
  W7: { short: 'GANT 여 셔츠(relaxed: 조금 내린 어깨, 가슴~밑단 직선)', url: 'https://www.gant.co.uk/shirt-guide-women', note: '검색 요약으로 확인' },
  W8: { short: 'detail-01 3-1 앞 단추 간격 79~89mm · 마지막 단추 ↔ 밑단 83mm', url: '', note: '여 슬림·레귤러는 6개(7개면 75mm라 좁음), 릴랙스·오버사이즈는 7개' },
}

/** [값, 근거 등급, 출처 id들, 한 줄] */
const R = (value, basis, sources, why) => ({ value, basis, sources, why })
/**
 * 핏 표(mm). chestEase = 옷 가슴둘레 − 몸 가슴, waistDrop = 옷 가슴 − 허리(둘레), hemEase = 밑단둘레 − 몸 엉덩이(seat),
 * drop = 한쪽 어깨를 내린 양. 소매길이는 화장이 같게 drop만큼 줄인다(Nairn 1881, normalizeShirt 화장 식과 같음).
 * show: false = 검증 실패가 있어 화면에 넣지 않는 후보(reason)
 */
export const SHIRT_FITS = {
  f: {
    slim: { name: '슬림', line: '몸을 따라 가늘게', chestEase: R(100, 'source', ['W1', 'W2'], 'fitted 3~4″, BB18001 XS 94.0 − 몸 84'), waistDrop: R(108, 'source', ['W5'], '남 셔츠 값 — 여 공개 값 없음'),
      hemEase: R(20, 'source', ['W4'], '엉덩이 여유 2~6cm의 아래쪽'), drop: R(0, 'rule', [], 'fromBody 어깨 × 1.02'), length: R(673, 'source', ['W2'], 'BB18001 XS 26½″'),
      sleeveFromCb: R(800, 'source', ['W2'], 'BB18001 XS 뒤 중심 31½″'), buttons: 6 },
    regular: { name: '레귤러', line: '가장 기본', chestEase: R(126, 'rule', ['W1'], 'fromBody 15% = semifitted 4~5″'), waistDrop: R(100, 'source', ['W6'], '한국 기성복 최다 10cm'),
      hemEase: R(40, 'source', ['W4'], '엉덩이 여유 약 4cm'), drop: R(0, 'rule', [], 'fromBody 어깨 × 1.02'), length: R(null, 'rule', ['W3'], 'fromBody 66.3 · MUJI XS 65~66'), buttons: 6 },
    relaxed: { name: '릴랙스', line: '품이 넉넉하고 어깨가 조금 내려옴', chestEase: R(185, 'rule', ['W1', 'W3'], 'fromBody 22% = loose 5~8″, MUJI XS 102~103'), waistDrop: R(60, 'source', ['W6', 'W7'], 'S23 B2 6cm · 가슴~밑단 직선에 가깝게'),
      hemFromChest: R(0.988, 'source', ['W3'], 'MUJI 리넨 XS 밑단 ÷ 가슴'), drop: R(11, 'assumed', ['W7', 'W3'], '조금 내린 어깨(MUJI XS 39~41) — 양은 [가정]'), length: R(686, 'source', ['W2'], 'BB18001 S 27″(한 사이즈 위 기장)'), buttons: 7 },
    oversized: { name: '오버사이즈', line: '남성 셔츠처럼 크게', chestEase: R(230, 'source', ['W1'], 'very loose 8″(20.3cm)+ 안에서 [가정]'), waistDrop: R(70, 'assumed', [], '거의 곧은 옆선 [가정]'),
      hemFromChest: R(0.988, 'source', ['W3'], 'MUJI 리넨 XS 밑단 ÷ 가슴'), drop: R(22, 'assumed', ['W7'], '내린 어깨 — 양은 [가정]'), length: R(720, 'assumed', [], '[가정]'), collarAdd: R(20, 'source', ['W6'], '한 호칭 위 목둘레(호칭 간격 2cm)'), buttons: 7,
      show: false, reason: '3D A 천끼리 교차 2(정착 4.6초·관통 0). 교차 0이 아니라 화면에 넣지 않음(2026-12-03, F 시뮬 수정 전 엔진)' },
    crop: { name: '크롭', line: '짧은 기장', chestEase: R(126, 'rule', ['W1'], '레귤러와 같음'), waistDrop: R(60, 'assumed', [], '[가정]'), hemEase: R(40, 'source', ['W4'], '레귤러와 같음'), drop: R(0, 'rule', [], '레귤러와 같음'),
      length: R(550, 'assumed', [], '공개 크롭 50~51cm는 엔진 총장 하한 55cm 밖 → 하한값 [가정]'), buttons: 5, show: false, reason: '공개 크롭 기장 50~51cm가 LIMITS.lengthCm 하한 55 밖이라 실제 크롭을 그릴 수 없고, 하한값 55cm는 남 셔츠 비례 기준보다 104.7mm 짧음(P4 경고 — 여 기준 제품이 없어 실패로 보지 않음, 2026-12-04)' },
  },
  m: {
    slim: { name: '슬림', line: '몸을 따라 가늘게', chestEase: R(94, 'rule', [], 'fromBody 10% [가정](options.mjs)'), waistDrop: R(108, 'source', ['W5'], "Lands' End Slim 4¼″"), drop: R(0, 'rule', [], 'fromBody'), length: R(null, 'rule', [], 'fromBody'), buttons: 7 },
    regular: { name: '레귤러', line: '가장 기본', std: true, buttons: 7 },
    relaxed: { name: '릴랙스', line: '품이 넉넉하고 어깨가 조금 내려옴', chestEase: R(180, 'assumed', [], 'fromBody 22%보다 조금 작게 [가정]'), waistDrop: R(100, 'source', ['W6'], '한국 기성복 최다 10cm'), hemFromChest: R(0.96, 'assumed', [], '[가정]'),
      drop: R(6, 'assumed', [], '[가정]'), length: R(760, 'assumed', [], '[가정]'), buttons: 7 },
  },
}
export const sexOf = (body) => (body?.sex === 'f' ? 'f' : 'm')
/** 화면에 넣는 핏 id 목록(검증 실패가 있는 후보는 뺀다) */
export const fitIds = (sex) => Object.keys(SHIRT_FITS[sex] || {}).filter((id) => SHIRT_FITS[sex][id].show !== false)

const r1 = (cm) => Math.round(cm * 10) / 10
/** 몸 프리셋 + 핏 → { input(cm), options, fit, sex, basis } */
export function shirtFit(body, fit = 'regular', { womenCollar: wc = womenCollarOn(), menRegular = menRegularOn() } = {}) {
  const sex = sexOf(body), F = SHIRT_FITS[sex][fit] || SHIRT_FITS[sex].regular
  if (F.std && menRegular) return menRegularV2(body)
  if (F.std) return { input: { ...STD_SHIRT }, fit: 'regular', sex, basis: '표준 레귤러 드레스 셔츠 M' }
  const b = body.measurements || body, base = fromBody(body, 'regular').input
  const chest = b.chest + F.chestEase.value
  const waist = Math.max(b.waist * FIXED_WAIST, chest - F.waistDrop.value)
  const hem = F.hemFromChest ? chest * F.hemFromChest.value : b.seat != null && F.hemEase ? b.seat + F.hemEase.value : base.hemHalfCm * 20
  const shoulder = base.shoulderCm * 10 + 2 * F.drop.value
  const sleeve = F.sleeveFromCb ? F.sleeveFromCb.value - shoulder / 2 : base.sleeveLengthCm * 10 - F.drop.value
  const rc = chest / 2 / (base.chestHalfCm * 10)
  const input = { ...base,
    collarCm: r1(base.collarCm + (F.collarAdd?.value || 0) / 10),
    chestHalfCm: r1(chest / 20), waistHalfCm: r1(waist / 20), hemHalfCm: r1(Math.max(hem, waist) / 20), shoulderCm: r1(shoulder / 10), sleeveLengthCm: r1(sleeve / 10),
    lengthCm: F.length.value ? r1(F.length.value / 10) : base.lengthCm,
    bicepsHalfCm: r1(base.bicepsHalfCm * Math.max(1, rc)), armholeDepthCm: r1(base.armholeDepthCm * Math.sqrt(Math.max(1, rc))), // 품이 커지면 소매통·진동도 — normalizeShirt 채우기와 같은 비율 [가정]
    buttons: F.buttons }
  for (const k of ['collarHeightCm', 'collarPointCm', 'seamAllowanceCm', 'shoulderSlopeDeg']) input[k] = STD_SHIRT[k] // 깃 모양·시접·어깨 경사(12/1 결정 16°)는 표준값
  if (sex === 'f' && wc) Object.assign(input, womenCollar(input)) // 여: 깃을 스탠드에 비례(아래 주석, 스위치 WOMEN_COLLAR). 남은 표준값 그대로
  return { input, fit: SHIRT_FITS[sex][fit] ? fit : 'regular', sex, basis: 'Simon 기준 추정 + 핏 표(fits.mjs)' }
}
/** 여 셔츠 깃(12/5 밤, 여 셔츠 B 복구): 스탠드는 목에 비례(fromBody 목 × 8% = 2.6cm)인데 깃만 남 표준 3.7cm로 두면 깃 CB가 스탠드보다 11mm 길다(남 7mm).
 *  3D B에서 봉제 시작 0.1~0.6초에 깃이 위로 통째로 뒤집혔다(F 설치 sim-1204-f4, 시드 05 19벌 중 4벌 · 표준 포함). 남 깃 높이를 4.0cm(넘침 10mm)로 올린 K 시도 2도 뒤집힘 116점이었다.
 *  고침 = Simon 규칙 그대로 깃 높이 = 스탠드 × collarWidth × (1 + collarRoll)(options.mjs 121행, 남 3.0 → 3.7과 같은 식) · 깃끝은 남 표준 깃끝을 같은 비율로(벌어짐 3.9°(깃끝 0.1cm 반올림), 남 3.4° · Simon 기본 3.5°에 가까운 모양).
 *  화면 shirt-ui.js의 깃끝 채우기(깃끝 = 표준 × 깃 높이 비)와 같은 비례 [유도]
 *  스위치(기본 꺼짐, docs/night-1205.md 0절 4): 켜면 여 패턴의 깃(2D·A·B 모두)이 바뀐다. A 시뮬 입력 해시는 같지만(A 대리 세트에 깃이 없음) 캐시 index 키(garment.measured의 collarHeight·collarPoint)가 달라져
 *  여 A 캐시 5개가 적중하지 않는다 → 켤 때 index.json에 새 키(같은 파일)를 함께 넣는다(test/out/women-b-1205/index-candidate.json). Node 시험은 env SHIRT_F_COLLAR=1 또는 shirtFit(..., {womenCollar: true}) */
export const WOMEN_COLLAR = true
const womenCollarOn = () => WOMEN_COLLAR || globalThis.process?.env?.SHIRT_F_COLLAR === '1'
export function womenCollar(input) {
  const ch = input.standHeightCm * FIXED.collarWidth * (1 + FIXED.collarRoll)
  return { collarHeightCm: r1(ch), collarPointCm: r1(STD_SHIRT.collarPointCm * (ch / STD_SHIRT.collarHeightCm)) }
}
const FIXED_WAIST = 1 + FIXED.chestEase // 몸 허리 × 1.15보다 좁게 하지 않는다(fromBody와 같은 규칙)

/* ---- 남 레귤러 v2(12/6 밤 묶음 A, docs/night-1206.md 2절 A · 벤치마크 docs/bench-A-1206.md · 시험 test/men-regular-1206.mjs) ----
 * 증상(사용자 12/6): 남 셔츠 레귤러로 채우면 허리선이 너무 딱 맞고 가슴이 붕 뜬다.
 * 원인(수치 = test/men-regular-1206.mjs, 3D A단계·팔 35°, designer-m은 3번 평균. 표는 docs/bench-A-1206.md 3절):
 *  ② 줄임 규칙(주원인): 허리 = 가슴 − 10cm(Lands' End SLIM 10.8과 같은 줄임) · 밑단 = 허리 + 1cm(엉덩이 seat를 안 봄 → designer-m 밑단 여유 6cm).
 *     겨드랑이→허리 대각 당김 면적 3.38%, 밑단 띠 접촉 32%(가슴 띠 10%) = "허리선은 딱". 가슴은 Simon 15%(14cm)라 가슴 띠 틈 13.0mm = "가슴은 붕"
 *  ① 몸 무시 고정값: 몸이 커지면 여유가 무너진다(가슴 100·허리 90 몸: 가슴 8·허리 8·엉덩이 0cm, 밑단 접촉 91% · 가로 신장 p90 0.72%)
 *  ③ 앞판 형상은 아님: 위 가슴 CF 틈 3mm(닿아 있음), 들뜸은 가슴 아래부터 · ④ 3D도 아님: 몸통 가로 신장 평균 −0.15~+0.07%, 관통 0
 * 고침(스위치 MEN_REGULAR_V2, 기본 켜짐(12/6 사용자 결정, env SHIRT_M_REGULAR_V2=0으로 끔) — 켜면 표준 M 흐름·시연 캐시가 바뀐다. 후보 캐시 test/out/men-regular-1206/cache·cache-m):
 *  - 가슴·허리·밑단을 몸에서 계산: 가슴 = 몸 가슴 + chest, 허리 = min(가슴, max(몸 허리 × (1 + waistMin), 가슴 − dropMax)), 밑단 = max(허리 + 1cm, 몸 엉덩이(seat) + hemMin)
 *  - 나머지(칼라·어깨·기장·소매·커프·진동·소매통)는 STD_SHIRT + (fromBody(이 몸) − fromBody(designer-m)) = 표준 M에서 몸 차이만큼만 옮긴다 → designer-m이면 STD 그대로
 *  - 가슴이 STD보다 커지면 소매통·진동을 다른 핏과 같은 비율로(rc, 위 shirtFit)
 *  - designer-m: 54/49/50 → 53/50/52(cm 반폭). 대각 당김 3.38 → 2.29%, 밑단 접촉 32 → 23%, 가슴 틈 13.0 → 12.2mm
 *  - 남는 것: 옆에서 본 허리 앞 들뜸(앞 윤곽 여유) 55 → 60mm로 늘어난다(허리·밑단을 넓혀서). V자 몸(가슴−허리 19cm)에 줄임 6cm 옷이 앞으로 떨어지는 양 — 슬림 쪽 문제 */
export const MEN_REGULAR_V2 = true
const menRegularOn = () => globalThis.process?.env?.SHIRT_M_REGULAR_V2 === '0' ? false : MEN_REGULAR_V2 || globalThis.process?.env?.SHIRT_M_REGULAR_V2 === '1' // env '0'으로 끈다
export const MEN_REGULAR_SOURCES = {
  W9: { short: 'FreeSewing Simon/Brian 기본 여유(S17)', url: 'https://freesewing.eu/docs/designs/simon/', note: 'chestEase 15% · waistEase 15% · hipsEase 15%(research/shirt-01 1-3)' },
  W6: FIT_SOURCES.W6,
  W10: { short: "Lands' End 446 남 셔츠 REGULAR·TAILORED·SLIM 허리 줄임(S21)", url: 'https://www.landsend.com/garment_measurements/446_core_pdp_spec.pdf', note: 'REGULAR 2″(5.1cm) · TAILORED 3¾″(9.5) · SLIM 4¼″(10.8) — td-fix-01 C-9' },
}
/** v2 여유(둘레 mm). basis: 'source' 공개 자료 · 'rule' 엔진 규칙 · 'tuned' 3D 측정으로 고른 값(시험 표 근거, 공개 자료 아님) */
export const MEN_REGULAR_EASE = {
  chest: R(120, 'tuned', ['W9', 'W6'], '공개 범위 6~17cm(S23 호칭 95 가슴 101~104 = 6~9 · Simon 15% = 14.1) 안. 3D 가슴 틈·밑단 접촉 균형으로 고름(bench-A 3절)'),
  waistMin: R(0.15, 'source', ['W9'], '몸 허리 × 15%(Simon waistEase) — 허리 큰 몸에서 허리가 몸에 붙지 않게'),
  dropMax: R(60, 'source', ['W10', 'W6'], "Lands' End REGULAR 2″(5.1cm) · 한국 B2 6cm(S23). 최다 빈도 10cm(td-fix-v1 #4)는 Lands' End SLIM(10.8)과 같은 줄임이라 3D 겨드랑이→허리 대각 당김이 큼(bench-A 3절) — 사용자 판정 필요"),
  hemOverWaist: R(10, 'rule', ['W6'], 'WAIST_BASIS.hemOverWaistMm(밑단 = 허리 + 1cm)'),
  hemMin: R(100, 'tuned', [], '몸 엉덩이(seat) + 10cm — 3D 밑단 띠 접촉을 가슴 띠 수준으로(bench-A 3절) [튜닝]'),
}
export function menRegularV2(body, ease = MEN_REGULAR_EASE) {
  const v = (x) => (typeof x === 'object' ? x.value : x)
  const b = body.measurements || body, M0 = DESIGNER_M_FROMBODY, fb = fromBody(body, 'regular').input
  const chest = b.chest + v(ease.chest)
  const waist = Math.min(chest, Math.max(b.waist * (1 + v(ease.waistMin)), chest - v(ease.dropMax)))
  const hem = Math.max(waist + v(ease.hemOverWaist), (b.seat ?? b.hips) + v(ease.hemMin))
  const input = { ...STD_SHIRT }
  for (const k of ['collarCm', 'shoulderCm', 'lengthCm', 'sleeveLengthCm', 'bicepsHalfCm', 'cuffCm', 'cuffHeightCm', 'armholeDepthCm', 'sleevePlacketCm', 'standHeightCm', 'placketWidthCm', 'buttonPlacketCm'])
    if (fb[k] != null && M0[k] != null) input[k] = r1(STD_SHIRT[k] + fb[k] - M0[k])
  const rc = chest / 20 / STD_SHIRT.chestHalfCm
  Object.assign(input, { chestHalfCm: r1(chest / 20), waistHalfCm: r1(waist / 20), hemHalfCm: r1(hem / 20),
    bicepsHalfCm: r1(input.bicepsHalfCm * Math.max(1, rc)), armholeDepthCm: r1(input.armholeDepthCm * Math.sqrt(Math.max(1, rc))) })
  return { input, fit: 'regular', sex: 'm', basis: '몸에서 계산한 레귤러(v2, fits.mjs MEN_REGULAR_EASE)' }
}
// designer-m의 fromBody 값(STD_SHIRT를 만든 기준 몸). 프리셋 파일을 읽지 않으려고 같은 치수를 적어 둔다(engine/body/presets/designer-m.json, 시험이 같음을 확인)
export const DESIGNER_M_REF = { chest: 940, waist: 750, seat: 940, hips: 820, neck: 375, shoulderToShoulder: 450, shoulderToWrist: 650, hpsToWaistBack: 470, waistToHips: 120, biceps: 300, wrist: 170, waistToArmpit: 220, shoulderSlope: 12 }
const DESIGNER_M_FROMBODY = fromBody(DESIGNER_M_REF, 'regular').input

/** 이 몸에 맞춘 셔츠인가(남 M 셔츠를 여 몸에 입히는 것을 막는 데 씀): 입력이 그 성별의 핏과 얼마나 다른지로 본다.
 *  칼라가 몸 목둘레보다 45mm 넘게 크거나(남 M 38.3 − 여 32 = 63) 20mm 넘게 작으면 다른 몸의 옷 [가정: 여 M B4 한계 −10~50 안쪽] */
export function fitsBody(input, body) {
  const c = Number(input?.collarCm), n = (body?.measurements || body)?.neck
  if (!Number.isFinite(c) || !n) return true
  const d = c * 10 - n
  return d >= -20 && d <= 45
}
