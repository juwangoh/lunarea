// 브랜드 핏 적용(12/10 P1, 12/9 사용자 결정 '선정 = 적용'): 브랜드를 고르면 티 M 패턴 입력이 그 핏으로 바뀐다.
// 12/6 '비교 전용' 결정을 대체한다. 값은 fitBlend(/api/fit/blend와 같은 엔진)로 가슴단면을 정하고, 총장·어깨는 '같은 가슴단면'에서 보간한다.
//  1) 가슴단면 = (몸 가슴둘레 + 브랜드 여유량) / 2. 여유량 = 브랜드 M 가슴둘레 − 브랜드 공개 몸 가슴(가운데 값).
//     몸 치수 없는 브랜드는 KS K 0050 남 호칭 M 몸 가슴 95cm로 여유량을 [가정](docs/fit-engine-1206.md 2장 1)
//  2) 총장·어깨 = 그 가슴단면에서 브랜드 곡선을 사이즈 사이 선형 보간한 비율 × 가슴단면(라벨 M끼리가 아니라 같은 가슴단면, 2장 2).
//     곡선 밖이면 외삽하지 않고 라벨 M 비율로 [가정]. 브랜드 값이 없는 부위(자라·COS 어깨)는 KS 값 유지
//  3) 길이 정의가 다른 브랜드(COS 뒷면 길이)는 총장 비교·적용에서 뺀다(2장 3) → KS 총장 유지 + '정의 다름' 표시
//  4) 브랜드가 주지 않는 [가정] 부위(밑단·소매통·소매단·넥)는 그레이딩 출처와 같은 종속 규칙(engine/grade/source.mjs ①)으로 가슴 변화를 KS 비율대로 따라간다.
//     진동 깊이는 몸(KS) 기준(12/6 결정), 소매길이는 팔 길이라 그대로
//  5) 검증기(M 사이즈 판정)로 다시 보고, 실패가 남으면 ENGINE_FIX로 실패 부위만 1mm씩 옮긴 가장 작은 조정을 쓰고 '조정'으로 남긴다(기준은 그대로)
// 셔츠는 브랜드 없음(시드가 티셔츠뿐) → 던진다.
import { loadSeed, fitBlend, ratios, ratiosAtChest, lengthComparable, KS_BODY } from './index.mjs'
import { normalize } from '../draft/tee/options.mjs'
import { TEE_GRADE, draftTeeSize } from '../grade/index.mjs'
import { verifySummary } from '../grade/report.mjs'
import { engineAdjust, brandLadder, TAGS, EXT_ENGINE_FIX } from '../grade/source.mjs'
import { SIZE_ORDER, sizeLabelOf, KS_CHEST_ALL } from '../draft/sizes.mjs'

/** 브랜드 적용이 건드리는 입력 키(이 키들만 KS 기준 값 ↔ 브랜드 값으로 바뀐다. 나머지 입력·부품은 그대로) */
export const FIT_KEYS = ['chestHalfCm', 'lengthCm', 'shoulderCm', 'hemHalfCm', 'bicepsHalfCm', 'sleeveOpeningHalfCm', 'neckWidthCm', 'frontNeckDepthCm']
const FOLLOW = FIT_KEYS.slice(3) // 종속 규칙 [가정] 부위
const NAME = { chestHalfCm: '가슴단면', lengthCm: '총장', shoulderCm: '어깨너비', hemHalfCm: '밑단단면', bicepsHalfCm: '소매통단면', sleeveOpeningHalfCm: '소매단단면', neckWidthCm: '넥 너비', frontNeckDepthCm: '앞목 깊이' }
const r1 = (v) => Math.round(v * 10) / 10
const r2 = (v) => Math.round(v * 100) / 100
export const isBrand = (id) => id != null && id !== '' && id !== 'ks'
// 화면·이력 문구용 짧은 이름(app/fit-ui.js와 같은 표)
export const BRAND_KO = { Uniqlo: '유니클로', Zara: '자라', 'Musinsa Standard': '무신사 스탠다드', COS: 'COS' }
export const FIT_KO = { 'uniqlo-airism-cotton-crew': '크루넥', 'uniqlo-airism-cotton-oversized': '오버사이즈', 'zara-basic-training-cotton': '레귤러', 'musinsa-standard-regular-crew': '레귤러', 'musinsa-standard-oversized-crew': '오버사이즈', 'cos-interlock-cotton-crew': '릴랙스드' }
export const shortName = (id, brand) => `${BRAND_KO[brand] || brand} ${FIT_KO[id] || ''}`.trim()

/** 입력의 FIT_KEYS 값(cm). 입력에 없는 키는 정규화 기본값 */
export function baseValues(input) {
  const { m, errors } = normalize(input)
  if (errors.length) throw new Error(errors.join(', '))
  const mm = { chestHalfCm: m.chestHalf, lengthCm: m.length, shoulderCm: m.shoulder, hemHalfCm: m.hemHalf, bicepsHalfCm: m.bicepsHalf, sleeveOpeningHalfCm: m.sleeveOpeningHalf, neckWidthCm: m.neckWidth, frontNeckDepthCm: m.frontNeckDepth }
  return Object.fromEntries(FIT_KEYS.map((k) => [k, k in input ? input[k] : r2(mm[k] / 10)]))
}

/**
 * KS 기준 입력(base) + 브랜드 id → 적용할 M 입력과 부위별 출처.
 * @param base KS 기준 입력(cm, draftTee 입력) · opts.bodyChestCm 입는 사람 몸 가슴둘레(없으면 KS M 95 [가정]) · opts.fabricId
 * @returns { id, label, input, rows:[{key,name,base,brand,cm,tag,adjustMm?,why?}], blend, adjust, reasons, gaveUp, fails, notes }
 */
/** 12/11 N1: 브랜드 엔트리를 XS~XXL 사다리로 넓힌 사본(없는 사이즈 = [브랜드 역산], engine/grade/source.mjs brandLadder). 사이즈별 꼬리표는 tags */
export function extendEntry(e) {
  const L = brandLadder(e), out = { ...e, sizes: [...SIZE_ORDER], tags: {} }
  for (const part of ['chest_half_cm', 'length_cm', 'shoulder_cm']) {
    if (!L[part]) { out[part] = null; continue }
    out[part] = SIZE_ORDER.map((s) => L[part][s]?.v ?? null)
    out.tags[part] = Object.fromEntries(SIZE_ORDER.map((s) => [s, L[part][s]?.tag || null]))
  }
  out.body_chest_cm = null // 공개 몸 치수는 사이즈 라벨이 바뀌면(2XL→XXL) 맞지 않을 수 있어 사이즈 경로에서는 KS 몸 [가정]으로(아래 bodyNote)
  if (e.body_chest_cm) out.bodyPublished = e.body_chest_cm
  return out
}

export function fitApply(base, id, { bodyChestCm, bodyLabel, fabricId, maxMm = 80, size } = {}) {
  const seed = loadSeed(), e0 = seed.entries[id]
  if (!e0) throw new Error(`모르는 브랜드 핏 id: ${id} (쓸 수 있는 값: ks, ${seed.order.join(', ')})`)
  // 12/11 N1 사이즈 경로: 작업대가 고른 사이즈(입력 sizeLabel 또는 opts.size, M 아님)면 그 사이즈의 브랜드 값으로(같은 L이라도 브랜드마다 다른 사이즈감).
  //  표에 없는 사이즈는 브랜드 편차 역산 [브랜드 역산]. 사이즈 표시가 없거나 M이면 예전 계산 그대로
  const sz = size || sizeLabelOf(base) || 'M', sized = sz !== 'M'
  const e = sized ? extendEntry(e0) : e0
  const tagAt = (part) => (sized && e.tags[part]?.[sz] === TAGS.backcalc ? TAGS.backcalc : '[출처 브랜드]')
  const bodyAssumed = !(Number.isFinite(bodyChestCm) && bodyChestCm >= 60 && bodyChestCm <= 150)
  const body = bodyAssumed ? (sized ? KS_CHEST_ALL[sz] : KS_BODY.chest_cm) : bodyChestCm   // 12/11 N1: 사이즈 경로에서 몸을 모르면 그 사이즈 KS 가슴 호칭(M 경로는 예전 그대로)
  const blend = sized ? fitBlend({ [id]: e }, { [id]: 1 }, body, { size: sz }) : fitBlend(null, { [id]: 1 }, body, {}) // /api/fit/blend?a=<id>&body=<몸>과 같은 계산(사이즈 경로는 그 사이즈 비율)
  const bv = baseValues(base), c = blend.chest_half_cm
  const at = ratiosAtChest(e, c), mR = ratios(e, sz)
  const notes = []
  const rows = {}
  const easeAssumed = blend.coverage.ease_assumed > 0
  rows.chestHalfCm = sized
    ? { cm: c, tag: tagAt('chest_half_cm') === TAGS.backcalc ? TAGS.backcalc : '[가정]', note: `여유량 = 브랜드 ${sz} 가슴${tagAt('chest_half_cm') === TAGS.backcalc ? '(브랜드 편차 역산)' : ''} − KS ${sz} 몸 가슴 [가정] · 몸 = 작업대 몸의 ${sz} 사이즈` }
    : { cm: c, tag: easeAssumed ? '[가정]' : '[출처 브랜드]', note: easeAssumed ? `여유량 = 브랜드 M 가슴 − ${KS_BODY.label} ${KS_BODY.chest_cm}cm(브랜드 몸 치수 없음)` : '여유량 = 브랜드 M 가슴 − 공개 몸 가슴(가운데 값)' }
  if (bodyAssumed) notes.push(`몸 가슴둘레가 없어 ${KS_BODY.label} ${KS_BODY.chest_cm}cm로 계산 [가정]`)
  // 총장
  if (!lengthComparable(e)) rows.lengthCm = { cm: bv.lengthCm, tag: '정의 다름', note: `총장 정의가 달라(${e.length_definition}) 적용하지 않고 KS 값 유지` }
  else if (e.length_cm == null) rows.lengthCm = { cm: bv.lengthCm, tag: '값 없음', note: '상품 페이지에 총장 없음 → KS 값 유지' }
  else if (at.in_range && at.length_to_chest != null) rows.lengthCm = { cm: r1(at.length_to_chest * c), tag: sized ? tagAt('length_cm') : '[출처 브랜드]', note: `가슴단면 ${c}cm에서 사이즈 사이 보간` }
  else rows.lengthCm = { cm: r1(mR.length_to_chest * c), tag: '[가정]', note: `가슴단면 ${c}cm가 브랜드 곡선 밖 → 라벨 ${sz} 비율(외삽 없음)` }
  // 어깨
  if (e.shoulder_cm == null) rows.shoulderCm = { cm: bv.shoulderCm, tag: '값 없음', note: '상품 페이지에 어깨너비 없음 → KS 값 유지' }
  else if (at.in_range && at.shoulder_to_chest != null) rows.shoulderCm = { cm: r1(at.shoulder_to_chest * c), tag: sized ? tagAt('shoulder_cm') : '[출처 브랜드]', note: `가슴단면 ${c}cm에서 사이즈 사이 보간` }
  else rows.shoulderCm = { cm: r1(mR.shoulder_to_chest * c), tag: '[가정]', note: `가슴단면 ${c}cm가 브랜드 곡선 밖 → 라벨 ${sz} 비율(외삽 없음)` }
  // 종속 [가정]
  const dc = c - bv.chestHalfCm
  for (const k of FOLLOW) { const ratio = TEE_GRADE[k].d / TEE_GRADE.chestHalfCm.d; rows[k] = { cm: r2(bv[k] + ratio * dc), tag: '[가정]', note: `가슴 변화 × ${ratio}(KS 그레이딩 비율)` } }

  const input0 = { ...base }
  for (const k of FIT_KEYS) input0[k] = rows[k].cm
  // 검증기(M 판정)로 다시 보고 실패가 남으면 최소 조정
  const withAdj = (adj) => { const x = { ...input0 }; for (const [k, mm] of Object.entries(adj)) x[k] = r2(x[k] + mm / 10); return x }
  const tryFails = (adj) => {
    const d = draftTeeSize(withAdj(adj), sz, { fabricId }) // 사이즈 경로: 입력이 곧 그 사이즈(k = 0), 검증 몸 = 그 사이즈 몸
    if (!d.garment) return [{ id: 'draft', value: 0 }]
    return verifySummary(d.garment.verification, sz, 'tshirt').issues.filter((i) => i.status === 'fail')
  }
  const fix = engineAdjust(tryFails, { maxMm, table: TEE_GRADE, ...(sized ? { extra: EXT_ENGINE_FIX } : {}) })
  const input = withAdj(fix.adj)
  const out = FIT_KEYS.map((k) => ({ key: k, name: NAME[k], base: bv[k], brand: rows[k].cm, cm: input[k], tag: rows[k].tag, note: rows[k].note, ...(fix.adj[k] ? { adjustMm: fix.adj[k], why: fix.reasons[k] } : {}) }))
  return {
    id, brand: e.brand, item: e.item, fit_label: e.fit_label, label: `${e.brand} ${e.item} (${e.fit_label})`, short: shortName(id, e.brand), ...(sized ? { size: sz } : {}),
    body: { chest_cm: body, label: bodyAssumed ? `${KS_BODY.label} [가정]` : bodyLabel || null, assumed: bodyAssumed },
    input, rows: out, blend, adjust: fix.adj, reasons: fix.reasons, gaveUp: fix.gaveUp, fails: fix.fails, notes,
  }
}

/** KS로 되돌린 입력: FIT_KEYS만 KS 기준 입력의 값으로(기준에 없던 키는 지움). 나머지(사용자가 고친 넥 등)는 그대로 */
export function ksInput(cur, base) {
  const x = { ...cur }
  for (const k of FIT_KEYS) { if (k in base) x[k] = base[k]; else delete x[k] }
  return x
}
/** 브랜드 입력: 지금 입력 위에 FIT_KEYS만 브랜드 값으로 */
export function brandInput(cur, applied) {
  const x = { ...cur }
  for (const k of FIT_KEYS) x[k] = applied[k]
  return x
}
