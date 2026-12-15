// 그레이딩 엔진(12/6 묶음 C): 기준 M 티 입력 → S·M·L·XL 사이즈 세트, 사이즈별 POM 표, 점 그레이드 룰, 원단 소요량(요척).
// 방식: POM 편차(rules.mjs) × 걸음을 제도 입력에 더해 같은 제도 엔진으로 다시 그린다(측정 기반 그레이딩, CLO·Seamly2D 다중 사이즈 방식).
// 점 위치는 치수에서 바로 정해지므로(engine/draft/tee/geometry.mjs) 편차는 다음처럼 점에 나뉜다(분배 근거, docs/bench-C-1206.md 3절):
//   가슴단면 Δ → 앞·뒤 겨드랑이점 x에 Δ/2씩(앞·뒤 조각이 반폭 대칭이므로 조각 한쪽 옆선은 Δ/4… 전체 폭 Δ) · 총장 Δ → 밑단 y · 어깨 Δ → 어깨끝 x에 Δ/2
//   진동 깊이 Δ → 겨드랑이점 y · 넥 너비 Δ → 목옆점 x에 Δ/2 · 소매통·소매단 Δ → 소매 겨드랑이·소매단 끝 x
// 그 사이 곡선(진동·소매산·넥)은 엔진이 다시 맞춘다(소매산 길이 = 진동 길이 규칙 유지). 결과 점 편차는 gradeRuleTable()로 뽑는다(사후 그레이드 룰, td-02 4절).
// 기준 몸 어깨(드롭 판정 기준)도 사이즈와 함께 움직인다: 큰 사이즈가 드롭 숄더로 잘못 읽히지 않게.
import { PtTee } from '../draft/tee/index.mjs'
import { normalize } from '../draft/tee/options.mjs'
import { frame } from '../draft/tee/geometry.mjs'
import { toGarment } from '../draft/export.mjs'
import { validate } from '../draft/validate.mjs'
import { renderSvg } from '../draft/svg.mjs'
import { verify } from '../verify/index.mjs'
import { measurePom } from '../verify/pom.mjs'
import { getBody } from '../body/presets.mjs'
import { fabricPreset } from '../draft/index.mjs'
import { readJson } from '../draft/readjson.mjs' // Q 12/15: Node · 브라우저(그레이딩 Worker) 공용(값 동일)
import { gradeSource, resolveStep, sourceTable, isBrandSource, sourceLabel, TAGS, engineAdjust, assertShirtSource, EXT_ENGINE_FIX } from './source.mjs'
import { verifySummary } from './report.mjs' // 실행 시점에만 씀(순환 import 안전)
import { SIZES, BASE, STEP, KS_CHEST, TEE_GRADE, SHIRT_GRADE, SHIRT_GRADE_F, shirtGradeFor, BODY_GRADE, TOL, assumedCount, shirtAssumedCount, ALL_SIZES, KS_CHEST_ALL, EXT_ASSUMED, EXT_FIX, ksStep, EXT_SIZES } from './rules.mjs'
export { SIZES, BASE, STEP, KS_CHEST, TEE_GRADE, SHIRT_GRADE, SHIRT_GRADE_F, shirtGradeFor, BODY_GRADE, TOL, assumedCount, shirtAssumedCount, ALL_SIZES, KS_CHEST_ALL, EXT_ASSUMED, EXT_FIX, ksStep }
import { sizeLabelOf } from '../draft/sizes.mjs'
// 12/11 N1 기준 사이즈: 작업대 패턴이 고른 사이즈(입력 sizeLabel, 시작 03에서 고름)면 그 사이즈가 기준이고 나머지는 거기서 그레이딩한다.
// 표시가 없으면 기준 = M(예전 그대로, 출력 바이트 동일). sized = 사이즈 표시를 쓰는 경로(결과 입력에 sizeLabel을 적는다)
const baseOf = (input, base) => base || sizeLabelOf(input) || BASE
const isSized = (input, base) => !!sizeLabelOf(input) || (!!base && base !== BASE)
/** 기준 사이즈 b에서 본 사이즈 s의 편차(cm). KS = 편차 × (걸음 차). 브랜드 = 곡선 값(조정 포함) − 기준 사이즈 곡선 값(기준 입력이 곧 그 사이즈라 조정 없음) */
const itemOfTable = (table) => (table === SHIRT_GRADE || table === SHIRT_GRADE_F ? 'shirt' : 'tshirt')
// 12/11 D2 결정 17: bodyBase = 작업대 몸(그 사이즈 검증 몸은 이 몸을 KS 걸음으로 옮긴 것). 없으면 designer-m(예전 그대로). 남 기본 몸이면 호출 쪽이 넘기지 않는다(키·바이트 그대로)
const bo2 = (bodyBase) => (bodyBase ? { bodyBase } : {})
const adjCm = (a, key) => (a?.[key] || 0) / 10
// KS: 끝 사이즈 조정(adj, mm)은 그 사이즈에만 붙는다. 기준 사이즈가 끝 사이즈(예: XS를 골라 시작)면 기준 입력에 붙은 조정(input.sizeAdj)을 빼고 걸음을 더한다
const relCm = (table, key, s, b, src, adj, bAdj) => (src ? resolveStep(table, key, s, src, adj).cm - (b === BASE ? 0 : resolveStep(table, key, b, src).cm) : ksStep(itemOfTable(table), table, key, s) - ksStep(itemOfTable(table), table, key, b) + adjCm(adj, key) - adjCm(bAdj, key))
/** 응답에 싣는 KS 호칭 표: 그 세트의 사이즈만(기본 S~XL이면 예전 KS_CHEST와 같은 키·순서) */
export const ksOf = (sizes) => Object.fromEntries(sizes.map((s) => [s, KS_CHEST_ALL[s]]))
import { draftShirt, normalizeShirt } from '../draft/index.mjs'
import { measureShirtPom } from '../verify/pom-shirt.mjs'

const presets = await readJson(new URL('../fabric/presets.json', import.meta.url))
const r1 = (v) => Math.round(v * 10) / 10
const r2 = (v) => Math.round(v * 100) / 100

/** 사이즈 s의 제도 입력(cm). M은 입력 그대로(같은 해시). 그 밖은 M의 정규화 값 + 편차 × 걸음을 모두 적는다.
 *  adj = 브랜드 출처의 엔진 한계 조정 { key: mm }(없으면 brandAdjust로 구함, KS·없음은 늘 조정 없음) */
export function gradedInput(baseInput, size, source, adj, base, bodyBase) {
  const b = baseOf(baseInput, base), sized = isSized(baseInput, base)
  if (STEP[size] == null) throw new Error(`모르는 사이즈: ${size}`)
  if (STEP[b] == null) throw new Error(`모르는 기준 사이즈: ${b}`)
  const k = STEP[size] - STEP[b]
  const src = gradeSource(source) // 'ks'·없음이면 null → 아래 식은 예전과 같다
  if (k === 0) return sized ? { ...baseInput, sizeLabel: size } : { ...baseInput }
  const { m, errors } = normalize(baseInput)
  if (errors.length) throw new Error(errors.join(', '))
  const baseCm = {
    chestHalfCm: m.chestHalf / 10, hemHalfCm: m.hemHalf / 10, lengthCm: m.length / 10, shoulderCm: m.shoulder / 10,
    armholeDepthCm: m.armholeDepth / 10, bicepsHalfCm: m.bicepsHalf / 10, sleeveLengthCm: m.sleeveLength / 10,
    sleeveOpeningHalfCm: m.sleeveOpeningHalf / 10, neckWidthCm: m.neckWidth / 10, frontNeckDepthCm: m.frontNeckDepth / 10,
    backNeckDepthCm: m.backNeckDepth / 10, neckbandHeightCm: m.neckbandHeight / 10,
  }
  const out = { ...baseInput }
  const a = adj ?? sizeAdjust('tshirt', baseInput, size, source, { base, ...bo2(bodyBase) }).adj
  if (!sized) for (const key of Object.keys(TEE_GRADE)) out[key] = r2(baseCm[key] + (src ? resolveStep(TEE_GRADE, key, size, src, a).cm : ksStep('tshirt', TEE_GRADE, key, size) + adjCm(a, key)))
  else { for (const key of Object.keys(TEE_GRADE)) out[key] = r2(baseCm[key] + relCm(TEE_GRADE, key, size, b, src, a, src ? null : baseInput.sizeAdj)); markSized(out, size, src ? null : a) }
  return out
}

/** 사이즈 표시 경로의 결과 입력: sizeLabel + (KS 끝 사이즈 조정이 있으면) sizeAdj { key: mm } — 이 입력을 기준으로 다시 그레이딩할 때 빼려고 남긴다 */
function markSized(out, size, a) { out.sizeLabel = size; if (a && Object.keys(a).length) out.sizeAdj = { ...a }; else delete out.sizeAdj }
/** 사이즈 s의 검증용 몸: designer-m(또는 주어진 몸) + 몸 편차 × 걸음 */
export function gradedBody(size, base = getBody('designer-m')) {
  const k = STEP[size]
  if (!k) return base
  const mm = { ...base.measurements }
  for (const [key, r] of Object.entries(BODY_GRADE)) if (mm[key] != null) mm[key] = mm[key] + r.d * k
  return { ...base, id: `${base.id}-${size}`, label: `${base.label} ${size}(KS 가슴 ${KS_CHEST_ALL[size]})`, measurements: mm, source: 'graded' }
}

/** 한 사이즈 제도. draftTee와 같은 단계, 다른 점은 기준 몸 어깨(m.bodyShoulder)가 사이즈를 따라가는 것뿐(M은 0 차이) */
export function draftTeeSize(baseInput, size, { fabricId, svg = false, svgOptions, verify: doVerify = true, body, source, adj, base, bodyBase } = {}) {
  const t0 = performance.now()
  const input = gradedInput(baseInput, size, source, adj ?? sizeAdjust('tshirt', baseInput, size, source, { fabricId, base, ...bo2(bodyBase) }).adj, base, bodyBase)
  const { m, given, errors } = normalize(input)
  if (errors.length) return { size, errors, garment: null }
  const k = STEP[size]
  if (isSized(baseInput, base)) { /* 사이즈 표시 경로: 기준 몸 어깨는 normalize가 sizeLabel로 이미 맞춤(KS 걸음, 작업대와 같은 값) */ }
  else if (k) m.bodyShoulder = isBrandSource(source) ? m.bodyShoulder + resolveStep(TEE_GRADE, 'shoulderCm', size, gradeSource(source)).cm * 10 : m.bodyShoulder + TEE_GRADE.shoulderCm.d * 10 * k
  const F = frame(m)
  const pattern = new PtTee({ measurements: m, sa: 0, complete: false }).draft()
  let fab = fabricPreset(fabricId || input.fabricId)
  if (fab.type === 'woven') fab = fabricPreset('cot-sj-170') // 셔츠 원단 상태에서 티를 그릴 때(state.mjs fabOf와 같은 규칙)
  const b = body || gradedBody(size, bodyBase)
  const garment = toGarment({
    pattern, m, F, input, given, bodyId: k ? 'designer-m' : (body?.id || 'designer-m'),
    fabric: { type: 'knit', presetId: fab.id, presetName: fab.name, gsm: fab.gsm, thicknessMm: fab.thicknessMm, stretch: fab.stretch, bend: fab.bend, friction: fab.friction, trim: 'rib-1x1-220' },
  })
  const validation = validate(garment)
  if (doVerify) {
    const rib = presets.presets.find((p) => p.id === 'rib-1x1-220')
    garment.verification = verify(garment, { body: b, validation, fabric: { ribMaxStretchPct: rib?.maxStretchPct } })
  }
  return { size, input, garment, validation, svg: svg ? renderSvg(garment, svgOptions) : null, ms: performance.now() - t0, errors: [] }
}

// POM 표에 싣는 항목: [측정 키(measurePom), 편차 키(TEE_GRADE) | null(따라 바뀌는 값), 이름]
export const POM_ROWS = [
  ['chestHalfUnderarm', 'chestHalfCm', '가슴단면(진동 밑)'],
  ['length', 'lengthCm', '총장(HPS→밑단)'],
  ['shoulder', 'shoulderCm', '어깨너비'],
  ['hemHalf', 'hemHalfCm', '밑단단면'],
  ['armholeDepth', 'armholeDepthCm', '진동 깊이(HPS→겨드랑이)'],
  ['bicepsHalf', 'bicepsHalfCm', '소매통단면'],
  ['sleeveLength', 'sleeveLengthCm', '소매길이'],
  ['sleeveOpeningHalf', 'sleeveOpeningHalfCm', '소매단단면'],
  ['neckWidthOpen', 'neckWidthCm', '넥 너비(완성 끝)'],
  ['frontNeckDepthOpen', 'frontNeckDepthCm', '앞목 깊이(완성 끝)'],
  ['backNeckSeamDepth', 'backNeckDepthCm', '뒷목 깊이(솔기)'],
  ['neckbandHeight', 'neckbandHeightCm', '넥밴드 높이'],
  ['chestHalf1in', null, '가슴단면(진동 밑 1″)'],
  ['acrossFront', null, '앞품(HPS 5″ 아래)'],
  ['acrossBack', null, '뒤품(HPS 5″ 아래)'],
  ['armholeStraight', null, '진동 직선(앞)'],
  ['capHeight', null, '소매산 높이'],
  ['neckSeamCirc', null, '넥 솔기 둘레'],
  ['neckbandLength', null, '넥밴드 길이'],
]

/** 사이즈 세트 전체: 각 사이즈 제도 + 독립 측정 POM + 편차 대조(±TOL.pomMm) + 검증 요약 */
export function gradeTee(baseInput, { sizes = SIZES, fabricId, svg = false, verify: doVerify = true, source, base: baseSize, bodyBase } = {}) {
  const t0 = performance.now()
  const b = baseOf(baseInput, baseSize), bo = isSized(baseInput, baseSize) ? { base: b } : {}
  if (!sizes.includes(b)) sizes = ALL_SIZES.filter((s) => sizes.includes(s) || s === b) // 기준 사이즈는 늘 세트에
  const src = gradeSource(source) // 편차 출처: 'ks'(기본)·없음 = 기존 규칙, 브랜드 id = 그 곡선(engine/grade/source.mjs)
  const fix = Object.fromEntries(sizes.map((s) => [s, sizeAdjust('tshirt', baseInput, s, source, { fabricId, ...bo, ...bo2(bodyBase) })])) // KS S~XL·기준 사이즈 = 조정 없음(그리지 않고 바로 돌아옴)
  const drafts = Object.fromEntries(sizes.map((s) => [s, draftTeeSize(baseInput, s, { fabricId, svg, verify: doVerify, source, ...bo, ...bo2(bodyBase), adj: fix[s].adj })]))
  const bad = sizes.filter((s) => drafts[s].errors?.length)
  if (bad.length) return { ok: false, errors: bad.map((s) => `${s}: ${drafts[s].errors.join(', ')}`) }
  const pom = Object.fromEntries(sizes.map((s) => [s, measurePom(drafts[s].garment)]))
  const base = pom[b] || measurePom(draftTeeSize(baseInput, b, { verify: false, ...bo }).garment)
  const rows = POM_ROWS.map(([key, gk, name]) => {
    const r = gk ? TEE_GRADE[gk] : null
    const cells = Object.fromEntries(sizes.map((s) => {
      const v = pom[s][key]
      const expect = r ? base[key] + (b !== BASE ? relCm(TEE_GRADE, gk, s, b, src, fix[s].adj, src ? null : baseInput.sizeAdj) * 10 : src ? resolveStep(TEE_GRADE, gk, s, src, fix[s].adj).cm * 10 : r.d * 10 * STEP[s] + (fix[s].adj[gk] || 0)) : null
      const err = expect == null || v == null ? null : v - expect
      return [s, { mm: v == null ? null : r1(v), expect: expect == null ? null : r1(expect), errMm: err == null ? null : r2(err), ok: err == null ? null : Math.abs(err) <= TOL.pomMm }]
    }))
    return { key, name, gradeCm: r ? r.d : null, graded: !!r, assumed: r ? r.assumed : null, basis: r?.basis || '따라 바뀜(정보)', cells, ...(src && r ? srcCols(TEE_GRADE, gk, sizes, src, fix) : !src && r ? ksAdjCols(gk, sizes, fix) : {}) }
  })
  const checked = rows.filter((r) => r.graded).flatMap((r) => sizes.map((s) => r.cells[s]))
  const pomFail = checked.filter((c) => !c.ok).length
  const verifyBySize = Object.fromEntries(sizes.map((s) => [s, drafts[s].garment.verification?.summary || null]))
  return {
    ok: pomFail === 0, item: 'tshirt', base: b, sizes, ks: ksOf(sizes), tolMm: TOL.pomMm,
    pom: { rows, checked: checked.length, fail: pomFail, maxErrMm: r2(Math.max(0, ...checked.map((c) => Math.abs(c.errMm)))) },
    verify: verifyBySize, drafts, assumed: assumedCount(sizes), ms: Math.round(performance.now() - t0),
    ...(src ? { source: sourceInfo(TEE_GRADE, sizes, src, fix) } : ksAdjInfo(TEE_GRADE, sizes, fix)),
  }
}

// ---------- 브랜드 출처 엔진 한계 조정(12/6 출처 검증) ----------
const adjCache = new Map()
/** 브랜드 출처 한 사이즈: 종속 규칙만으로 검증 실패가 남으면 실패 부위를 1mm씩 옮겨 실패 0이 되는 가장 작은 조정(source.mjs engineAdjust). KS·M은 조정 없음 */
export function brandAdjust(item, baseInput, size, source, { fabricId, options, base, bodyBase } = {}) {
  if (!isBrandSource(source) || STEP[size] == null || size === baseOf(baseInput, base)) return { adj: {}, fails: [], reasons: {}, gaveUp: false }
  const key = JSON.stringify([item, baseInput, size, source, fabricId || null, options || null, ...(base ? [base] : []), ...(bodyBase ? [bodyBase.id, bodyBase.measurements] : [])])
  if (adjCache.has(key)) return adjCache.get(key)
  const tryFails = (adj) => {
    const d = item === 'shirt' ? draftShirtSize(baseInput, size, { options, fabricId, source, adj, base, ...bo2(bodyBase) }) : draftTeeSize(baseInput, size, { fabricId, source, adj, base, ...bo2(bodyBase) })
    const v = d.garment ? verifySummary(d.garment.verification, size, item) : null
    return v ? v.issues.filter((i) => i.status === 'fail') : [{ id: 'draft', value: 0 }]
  }
  const r = engineAdjust(tryFails, { table: item === 'shirt' ? shirtGradeFor(bodyBase) : TEE_GRADE, ...(base || EXT_SIZES.includes(size) ? { extra: EXT_ENGINE_FIX, maxMm: 60 } : {}) }) // 12/11 N1: 사이즈 경로·끝 사이즈만 새 규칙(S~XL M 기준 경로는 예전 규칙 그대로)
  if (adjCache.size > 200) adjCache.clear()
  adjCache.set(key, r)
  return r
}
/** 12/11 N1 KS 끝 사이즈(XS·XXL) 엔진 한계 조정: 같은 걸음으로 그린 그 사이즈에 검증 실패가 있으면 실패 부위만 1mm씩 옮긴 가장 작은 조정. 그 밖 사이즈·기준 사이즈는 조정 없음 */
export function ksExtAdjust(item, baseInput, size, { fabricId, options, base, bodyBase } = {}) {
  const none = { adj: {}, fails: [], reasons: {}, gaveUp: false }
  if (!EXT_SIZES.includes(size) || size === baseOf(baseInput, base)) return none
  const key = JSON.stringify(['ks-ext', item, baseInput, size, fabricId || null, options || null, base || null, ...(bodyBase ? [bodyBase.id, bodyBase.measurements] : [])])
  if (adjCache.has(key)) return adjCache.get(key)
  const tryFails = (adj) => {
    const d = item === 'shirt' ? draftShirtSize(baseInput, size, { options, fabricId, adj, base, ...bo2(bodyBase) }) : draftTeeSize(baseInput, size, { fabricId, adj, base, ...bo2(bodyBase) })
    const v = d.garment ? verifySummary(d.garment.verification, size, item) : null
    return v ? v.issues.filter((i) => i.status === 'fail') : [{ id: 'draft', value: 0 }]
  }
  const r = engineAdjust(tryFails, { table: item === 'shirt' ? shirtGradeFor(bodyBase) : TEE_GRADE, extra: EXT_ENGINE_FIX })
  if (adjCache.size > 200) adjCache.clear()
  adjCache.set(key, r)
  return r
}
/** 출처에 맞는 조정: 브랜드 → brandAdjust, KS → 끝 사이즈만 ksExtAdjust */
export const sizeAdjust = (item, baseInput, size, source, o = {}) => (isBrandSource(source) ? brandAdjust(item, baseInput, size, source, o) : ksExtAdjust(item, baseInput, size, o))
// KS 끝 사이즈 조정이 있을 때만 붙는 칸(없으면 응답이 예전과 같다)
const ksAdjCols = (gk, sizes, fix) => { const a = Object.fromEntries(sizes.filter((s) => fix[s].adj[gk]).map((s) => [s, { mm: fix[s].adj[gk], why: fix[s].reasons[gk] }])); return Object.keys(a).length ? { adjust: a } : {} }
const ksAdjInfo = (table, sizes, fix) => {
  const list = sizes.flatMap((s) => Object.entries(fix[s].adj).map(([key, mm]) => ({ size: s, key, name: table[key].name, mm, why: fix[s].reasons[key] })))
  const unresolved = sizes.flatMap((s) => (fix[s].gaveUp ? fix[s].fails.map((f) => ({ size: s, id: f.id, value: f.value })) : []))
  return { ...(list.length ? { ksAdjust: list } : {}), ...(unresolved.length ? { ksUnresolved: unresolved } : {}) }
}
const srcCols = (table, gk, sizes, src, fix) => {
  const st = Object.fromEntries(sizes.map((s) => [s, resolveStep(table, gk, s, src, fix[s].adj)]))
  const adjust = Object.fromEntries(sizes.filter((s) => st[s].adjustMm).map((s) => [s, { mm: st[s].adjustMm, brandCm: st[s].brandCm, cm: st[s].cm, why: fix[s].reasons[gk] }]))
  return { src: Object.fromEntries(sizes.map((s) => [s, st[s].tag])), ...(Object.keys(adjust).length ? { adjust } : {}) }
}
const sourceInfo = (table, sizes, src, fix) => {
  const adjustments = sizes.flatMap((s) => Object.entries(fix[s].adj).map(([key, mm]) => { const st = resolveStep(table, key, s, src, fix[s].adj); return { size: s, key, name: table[key].name, mm, brandCm: st.brandCm, cm: st.cm, tag: st.tag, why: fix[s].reasons[key] } }))
  const unresolved = sizes.flatMap((s) => (fix[s].gaveUp ? fix[s].fails.map((f) => ({ size: s, id: f.id, value: f.value })) : []))
  return { id: src.id, label: sourceLabel(src), tags: TAGS, steps: sourceTable(table, sizes, src, Object.fromEntries(sizes.map((s) => [s, fix[s].adj]))), adjustments, ...(unresolved.length ? { unresolved } : {}) }
}

/** 점 그레이드 룰(사후): 사이즈별 주요 점의 M 대비 이동(dx, dy mm). 조각 좌표(앞·뒤: x 0 = 중심선, y 0 = 목옆점 높이) */
export function gradeRuleTable(set) {
  const LM = (g) => measurePom(g)._lm
  const base = LM(set.drafts[set.base || BASE].garment)
  const NAMES = { N: '목옆점', S: '어깨끝', A: '겨드랑이', H: '밑단 옆', top: '소매산 꼭대기', UB: '소매 겨드랑이(뒤)', UF: '소매 겨드랑이(앞)', OB: '소매단 끝(뒤)', OF: '소매단 끝(앞)' }
  const rows = []
  for (const piece of ['front', 'back', 'sleeve']) for (const pt of Object.keys(base[piece])) {
    const cells = {}
    for (const s of set.sizes) { const p = LM(set.drafts[s].garment)[piece][pt], q = base[piece][pt]; cells[s] = { dx: r1(p[0] - q[0]), dy: r1(p[1] - q[1]) } }
    rows.push({ piece, point: pt, name: NAMES[pt] || pt, cells })
  }
  return rows
}

// ---------- 셔츠(12/6 C 후반, 같은 방식) ----------
const SHIRT_M = { collarCm: 'collar', chestHalfCm: 'chestHalf', waistHalfCm: 'waistHalf', hemHalfCm: 'hemHalf', lengthCm: 'length', shoulderCm: 'shoulder', armholeDepthCm: 'armholeDepth', sleeveLengthCm: 'sleeveLength', bicepsHalfCm: 'bicepsHalf', cuffCm: 'cuff' }
/** 셔츠 사이즈 입력: M은 그대로, 그 밖은 정규화 값 + 편차 × 걸음. 허리를 안 넣은 셔츠(옆선 곧게)는 허리를 넣지 않는다 */
export function gradedShirtInput(baseInput, size, options, source, adj, base, bodyBase) {
  const SG = shirtGradeFor(bodyBase) // 12/11 D2 결정 15: 여 몸이면 깃 걸음 1cm
  const b = baseOf(baseInput, base), sized = isSized(baseInput, base)
  if (STEP[size] == null) throw new Error(`모르는 사이즈: ${size}`)
  const k = STEP[size] - STEP[b]
  assertShirtSource(source)
  const src = gradeSource(source)
  if (k === 0) return sized ? { ...baseInput, sizeLabel: size } : { ...baseInput }
  const { m, errors } = normalizeShirt(baseInput, options || baseInput.options || {})
  if (errors.length) throw new Error(errors.join(', '))
  const out = { ...baseInput }
  delete out.sleeveFromCbCm // 화장 입력은 소매길이로 풀어 그레이딩
  const a = adj ?? sizeAdjust('shirt', baseInput, size, source, { options, base, ...bo2(bodyBase) }).adj
  for (const key of Object.keys(SG)) { const v = m[SHIRT_M[key]]; if (v != null) out[key] = r2(v / 10 + (src ? resolveStep(SG, key, size, src, a).cm : relCm(SG, key, size, b, null, a, sized ? baseInput.sizeAdj : null))) }
  if (sized) markSized(out, size, src ? null : a)
  return out
}
export function draftShirtSize(baseInput, size, { options, fabricId, svg = false, verify: doVerify = true, body, source, adj, base, bodyBase } = {}) {
  const t0 = performance.now()
  const input = gradedShirtInput(baseInput, size, options, source, adj ?? sizeAdjust('shirt', baseInput, size, source, { fabricId, options, base, ...bo2(bodyBase) }).adj, base, bodyBase)
  const r = draftShirt(input, { options, fabricId, svg, verify: doVerify, body: body || (STEP[size] ? gradedBody(size, bodyBase) : bodyBase) })
  return { size, input, garment: r.garment, validation: r.validation, svg: r.svg, errors: r.errors || [], ms: performance.now() - t0 }
}
export const SHIRT_POM_ROWS = [
  ['collar', 'collarCm', '칼라(목둘레)'], ['chestHalf1in', 'chestHalfCm', '가슴단면(진동 밑 1″)'], ['waistHalf', 'waistHalfCm', '허리단면'], ['hemHalf', 'hemHalfCm', '밑단단면'],
  ['length', 'lengthCm', '총장'], ['shoulder', 'shoulderCm', '어깨너비'], ['armholeDepth', 'armholeDepthCm', '진동 깊이'], ['sleeveLength', 'sleeveLengthCm', '소매길이'],
  ['bicepsHalf', 'bicepsHalfCm', '소매통단면'], ['cuff', 'cuffCm', '커프 둘레'],
  ['yokeDepth', 0, '요크 깊이'], ['standHeight', 0, '스탠드 높이'], ['collarHeight', 0, '깃 높이'], ['collarPoint', 0, '깃 끝'], ['placketWidth', 0, '덧단 폭'], ['cuffHeight', 0, '커프 높이'],
  ['capHeight', null, '소매산 높이'], ['acrossFront', null, '앞품'], ['neckSeamCirc', null, '넥 솔기 둘레'],
]
export function gradeShirt(baseInput, { sizes = SIZES, options, fabricId, verify: doVerify = true, source, base: baseSize, bodyBase } = {}) {
  const SG = shirtGradeFor(bodyBase)
  const t0 = performance.now()
  assertShirtSource(source) // 셔츠 + 브랜드 출처 → 던짐(/api/grade 400)
  const b = baseOf(baseInput, baseSize), bo = isSized(baseInput, baseSize) ? { base: b } : {}
  if (!sizes.includes(b)) sizes = ALL_SIZES.filter((s) => sizes.includes(s) || s === b)
  const src = gradeSource(source)
  const fix = Object.fromEntries(sizes.map((s) => [s, sizeAdjust('shirt', baseInput, s, source, { fabricId, options, ...bo, ...bo2(bodyBase) })]))
  const drafts = Object.fromEntries(sizes.map((s) => [s, draftShirtSize(baseInput, s, { options, fabricId, verify: doVerify, source, ...bo, ...bo2(bodyBase), adj: fix[s].adj })]))
  const bad = sizes.filter((s) => drafts[s].errors?.length)
  if (bad.length) return { ok: false, errors: bad.map((s) => `${s}: ${drafts[s].errors.join(', ')}`) }
  const pom = Object.fromEntries(sizes.map((s) => [s, measureShirtPom(drafts[s].garment)]))
  const base = pom[b]
  const rows = SHIRT_POM_ROWS.filter(([key]) => base[key] != null).map(([key, gk, name]) => {
    const r = gk ? SG[gk] : null, fixed = gk === 0
    const cells = Object.fromEntries(sizes.map((s) => {
      const v = pom[s][key]
      const expect = r ? base[key] + (src ? resolveStep(SG, gk, s, src, fix[s].adj).cm * 10 : b === BASE ? r.d * 10 * STEP[s] + (fix[s].adj[gk] || 0) : relCm(SG, gk, s, b, null, fix[s].adj, baseInput.sizeAdj) * 10) : fixed ? base[key] : null
      const err = expect == null || v == null ? null : v - expect
      return [s, { mm: v == null ? null : r1(v), expect: expect == null ? null : r1(expect), errMm: err == null ? null : r2(err), ok: err == null ? null : Math.abs(err) <= TOL.pomMm }]
    }))
    return { key, name, gradeCm: r ? r.d : fixed ? 0 : null, graded: !!r || fixed, assumed: r ? r.assumed : null, basis: r?.basis || (fixed ? '고정(부품 폭)' : '따라 바뀜(정보)'), cells, ...(src && r ? srcCols(SG, gk, sizes, src, fix) : !src && r ? ksAdjCols(gk, sizes, fix) : {}) }
  })
  const checked = rows.filter((r) => r.graded).flatMap((r) => sizes.map((s) => r.cells[s]))
  const pomFail = checked.filter((c) => !c.ok).length
  return {
    ok: pomFail === 0, item: 'shirt', base: b, sizes, ks: ksOf(sizes), tolMm: TOL.pomMm,
    pom: { rows, checked: checked.length, fail: pomFail, maxErrMm: r2(Math.max(0, ...checked.map((c) => Math.abs(c.errMm)))) },
    verify: Object.fromEntries(sizes.map((s) => [s, drafts[s].garment.verification?.summary || null])), drafts,
    assumed: shirtAssumedCount() + Object.values(BODY_GRADE).filter((r) => r.assumed).length + 3 + (sizes.some((x) => x === 'XS' || x === 'XXL') ? EXT_ASSUMED.length : 0), ms: Math.round(performance.now() - t0),
    ...(src ? { source: sourceInfo(SG, sizes, src, fix) } : ksAdjInfo(SG, sizes, fix)),
  }
}
