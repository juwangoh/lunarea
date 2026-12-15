// 브랜드 핏 엔진(12/6): research/fit-seed/lunarea_fit_engine.py 이식 + 반영안(docs/fit-engine-1206.md 2장) 고친 점.
// 이식 함수: ratios · fitBlend · fitDistance · gradeDeltas · gradeFromBrand (mode:'original' 이면 파이썬과 같은 숫자 — 시험에서 먼저 대조)
// 고친 점(mode:'fixed', 기본): ① 몸 치수 없는 브랜드는 KS M 남 몸 가슴 95cm로 여유량을 [가정] 계산하고 coverage에 따로 표시
//   ② 브랜드끼리 비교는 라벨 M이 아니라 같은 가슴단면에서 사이즈 사이를 선형 보간(곡선 밖은 외삽하지 않고 null) ③ 길이 정의가 다른 브랜드(COS 뒷면 길이)는 기장 비교에서 제외
//   ⑤ 비율 범위는 '참고 범위' 안내(info)만 — 경고·차단 없음
// 원칙: 없는 값은 숫자로 만들지 않는다(null). 외삽 없음. 공통 항목이 2개 미만이면 거리를 계산하지 않는다.
import { KS_CHEST } from '../grade/rules.mjs'
import { KS_CHEST_ALL } from '../draft/sizes.mjs' // 12/11 N1: XS·XXL 여유량 [가정]도 같은 KS 몸 가슴 호칭으로(S~XL 값은 KS_CHEST와 같음)
import { loadSeed, BASE_SIZE, RANGE } from './seed.mjs'
export { loadSeed, validateSeed, BASE_SIZE, RANGE } from './seed.mjs'

export const PARTS = ['length_cm', 'chest_half_cm', 'shoulder_cm']
/** 몸 치수가 없는 브랜드의 여유량 계산에 쓰는 몸 가슴둘레(KS K 0050 남 호칭 M 95cm, engine/grade/rules.mjs G1). 호칭 M ↔ 95 대응은 [가정] */
export const KS_BODY = { chest_cm: KS_CHEST[BASE_SIZE], label: `KS K 0050 남 가슴둘레 호칭 ${BASE_SIZE}`, tag: '[가정]' }
export const DIST_SCALE = { length_to_chest: 0.05, shoulder_to_chest: 0.05, ease_cm: 5.0, chest_abs_cm: 3.0 } // 앞 셋 = 파이썬 원본, chest_abs_cm = [가정] 사이즈 한 칸(≈2.5~3cm)

// 반올림: 파이썬 round와 같게(이진 값의 정확한 십진 전개 기준, 정확히 절반이면 짝수 쪽. 54.25 → 54.2, 48.45000000000001 → 48.5). 시험에서 원본 숫자와 대조하려고 맞춘다
const rd = (v, n) => {
  const full = Math.abs(v).toFixed(60), dot = full.indexOf('.'), tail = full.slice(dot + 1 + n)
  if (/^50*$/.test(tail)) { const k = 10 ** n, f = Math.floor(Math.abs(v) * k + 1e-9); return (Math.sign(v) * (f % 2 === 0 ? f : f + 1)) / k }
  return Number(v.toFixed(n))
}
const r1 = (v) => rd(v, 1), r2 = (v) => rd(v, 2), r3 = (v) => rd(v, 3)
const E = (id) => { const e = loadSeed().entries[id]; if (!e) throw new Error(`모르는 브랜드 핏 id: ${id} (쓸 수 있는 id: ${loadSeed().order.join(', ')})`); return e }
const asEntry = (x) => (typeof x === 'string' ? E(x) : x)

/** 사이즈의 부위 값. 없으면 null */
export function at(entry, part, size) {
  const ladder = entry[part], i = entry.sizes.indexOf(size)
  return ladder == null || i < 0 ? null : ladder[i]
}
const bodyMid = (entry, size) => { const b = (entry.body_chest_cm || {})[size]; return b ? (b[0] + b[1]) / 2 : null }
export const lengthComparable = (entry) => entry.length_kind === 'shoulder_point'

/** 한 사이즈의 핏 비율. mode 'original' = 파이썬 그대로(몸 치수 없으면 ease null, 길이 정의 무시). 'fixed' = 몸 치수 없으면 KS 몸으로 여유량 [가정], 길이 정의가 다르면 기장 비율 null */
export function ratios(entry, size = BASE_SIZE, { mode = 'fixed' } = {}) {
  entry = asEntry(entry)
  const c = at(entry, 'chest_half_cm', size), length = at(entry, 'length_cm', size), sh = at(entry, 'shoulder_cm', size)
  const mid = bodyMid(entry, size)
  let ease = mid != null ? 2 * c - mid : null, easeSource = mid != null ? 'brand' : null
  if (ease == null && mode !== 'original' && KS_CHEST_ALL[size] != null && c != null) { ease = 2 * c - KS_CHEST_ALL[size]; easeSource = 'assumed-ks' }
  const lenOk = mode === 'original' || lengthComparable(entry)
  return {
    length_to_chest: length != null && lenOk ? length / c : null,
    shoulder_to_chest: sh != null ? sh / c : null,
    ease_cm: ease, ease_source: easeSource, chest_half_cm: c,
  }
}

// ---------------------------------------------------------------- 그레이딩 곡선(브랜드)
/** base 사이즈 대비 사이즈별 부위 증가량(cm). 부위마다 곡선이 다르다 */
export function gradeDeltas(entry, base = BASE_SIZE) {
  entry = asEntry(entry)
  const out = {}
  for (const part of PARTS) {
    const ladder = entry[part]
    if (ladder == null) continue
    const b = at(entry, part, base)
    out[part] = Object.fromEntries(entry.sizes.map((s, i) => [s, r2(ladder[i] - b)]))
  }
  return out
}
/** base_measure(M 치수 {chest_half_cm,length_cm,shoulder_cm})에 이 브랜드 곡선의 증가량을 얹는다. 곡선에 없는 사이즈·부위는 null(외삽 없음) */
export function gradeFromBrand(entry, baseMeasure, size, base = BASE_SIZE) {
  const deltas = gradeDeltas(entry, base), out = {}
  for (const [part, v] of Object.entries(baseMeasure)) out[part] = deltas[part] && size in deltas[part] ? r2(v + deltas[part][size]) : null
  return out
}

// ---------------------------------------------------------------- 브랜드 핏 변환
function normWeights(entries, weights) {
  const ids = Object.keys(weights)
  if (!ids.length) throw new Error('가중치가 비었다')
  for (const id of ids) { if (!entries[id]) throw new Error(`모르는 브랜드 핏 id: ${id}`); if (!Number.isFinite(weights[id]) || weights[id] < 0) throw new Error(`가중치는 0 이상 숫자: ${id}`) }
  const total = ids.reduce((t, k) => t + weights[k], 0)
  if (!(total > 0)) throw new Error('가중치 합이 0이다')
  return Object.fromEntries(ids.map((k) => [k, weights[k] / total]))
}
/**
 * 브랜드 핏을 점으로 놓고 가중 평균으로 중간 핏을 만든다.
 * weights {id: 가중치}(합 1로 정규화) · bodyChestCm 입는 사람 몸 가슴둘레(cm) · 값이 없는 항목은 그 값을 가진 브랜드끼리 다시 정규화하고 coverage로 알린다.
 * fixed: 몸 치수 없는 브랜드의 여유량은 KS M 남 몸 가슴 95cm 기준 [가정] — coverage.ease_assumed(가정으로 채운 비중)로 표시. original: 파이썬과 같음(여유량 줄 브랜드가 없으면 던짐)
 */
export function fitBlend(entries, weights, bodyChestCm, { size = BASE_SIZE, mode = 'fixed' } = {}) {
  entries = entries || loadSeed().entries
  if (!Number.isFinite(bodyChestCm)) throw new Error('몸 가슴둘레(cm)를 숫자로 넣어 주세요')
  const w = normWeights(entries, weights)
  const R = Object.fromEntries(Object.keys(w).map((i) => [i, ratios(entries[i], size, { mode })]))
  const wavg = (key, only) => {
    const pairs = Object.keys(w).filter((i) => R[i][key] != null && (!only || only(R[i]))).map((i) => [w[i], R[i][key]])
    if (!pairs.length) return [null, 0]
    const s = pairs.reduce((t, [a]) => t + a, 0)
    return [pairs.reduce((t, [a, b]) => t + a * b, 0) / s, s]
  }
  const [lc, lcCov] = wavg('length_to_chest'), [sc, scCov] = wavg('shoulder_to_chest'), [ease, easeCov] = wavg('ease_cm')
  if (ease == null) throw new Error('여유량을 줄 수 있는 브랜드가 없다. 몸 치수가 공개된 브랜드를 섞어야 한다.')
  const chest = (bodyChestCm + ease) / 2
  const out = { chest_half_cm: r1(chest), length_cm: lc != null ? r1(lc * chest) : null, shoulder_cm: sc != null ? r1(sc * chest) : null }
  if (mode === 'original') { out.coverage = { shoulder: r2(scCov), ease: r2(easeCov) }; return out }
  const easeAssumed = Object.keys(w).filter((i) => R[i].ease_source === 'assumed-ks').reduce((t, i) => t + w[i], 0)
  out.coverage = { length: r2(lcCov), shoulder: r2(scCov), ease: r2(easeCov), ease_assumed: r2(easeAssumed) }
  out.sources = {
    ease: easeAssumed > 0 ? `[가정] ${r2(easeAssumed)} 비중은 ${KS_BODY.label} ${KS_BODY.chest_cm}cm 기준(브랜드 몸 치수 없음)` : '[출처 브랜드] 공개 몸 치수',
    length: lc == null ? '값 없음(길이 정의가 다르거나 기장 없음)' : lcCov < 1 ? `일부만(${r2(lcCov)}): 길이 정의가 다른 브랜드 제외` : '[출처 브랜드]',
    shoulder: sc == null ? '값 없음(어깨너비 미공개)' : scCov < 1 ? `일부만(${r2(scCov)})` : '[출처 브랜드]',
  }
  out.excluded = Object.keys(w).filter((i) => !lengthComparable(entries[i])).map((i) => ({ id: i, reason: `기장 제외: 길이 정의가 다름(${entries[i].length_definition})` }))
  return out
}

// ---------------------------------------------------------------- 같은 가슴단면 보간(고친 점 ②)
function interpPoints(pts, x) {
  if (pts.length < 2 || x < pts[0].x - 1e-9 || x > pts[pts.length - 1].x + 1e-9) return null // 곡선 밖: 외삽 금지
  for (let i = 1; i < pts.length; i++) if (x <= pts[i].x + 1e-9) { const a = pts[i - 1], b = pts[i]; return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x) }
  return pts[pts.length - 1].y
}
/** 가슴단면 c(cm)에서 부위 값을 사이즈 사이 선형 보간. 곡선 밖이면 null */
export function interpAtChest(entry, part, c) {
  entry = asEntry(entry)
  const ladder = entry[part]; if (ladder == null) return null
  return interpPoints(entry.chest_half_cm.map((x, i) => ({ x, y: ladder[i] })), c)
}
/** 가슴단면 c에서 브랜드가 공개한 몸 가슴 범위 가운데 값(보간). 몸 치수 없으면 null */
export function bodyMidAtChest(entry, c) {
  entry = asEntry(entry)
  if (!entry.body_chest_cm) return null
  const pts = entry.sizes.map((s, i) => ({ x: entry.chest_half_cm[i], y: bodyMid(entry, s) })).filter((p) => p.y != null)
  return interpPoints(pts, c)
}
export const chestRange = (entry) => { entry = asEntry(entry); return [entry.chest_half_cm[0], entry.chest_half_cm[entry.chest_half_cm.length - 1]] }
/** 같은 가슴단면에서 본 핏 비율 */
export function ratiosAtChest(entry, c) {
  entry = asEntry(entry)
  const L = lengthComparable(entry) ? interpAtChest(entry, 'length_cm', c) : null, S = interpAtChest(entry, 'shoulder_cm', c), B = bodyMidAtChest(entry, c)
  return { chest_half_cm: c, length_to_chest: L != null ? L / c : null, shoulder_to_chest: S != null ? S / c : null, ease_cm: B != null ? 2 * c - B : null, in_range: interpAtChest(entry, 'chest_half_cm', c) != null }
}

/**
 * 두 브랜드 핏의 거리(작을수록 비슷). 둘 다 가진 항목만, 공통 항목 2개 미만이면 null.
 * original: 라벨 M 비교(파이썬 그대로). fixed: 같은 가슴단면(기본 = 두 곡선이 겹치는 구간의 가운데, opts.chest로 지정)에서 보간해 비교.
 * 여유량 항목은 둘 다 브랜드가 몸 치수를 공개한 경우만(가정값은 거리에 섞지 않는다).
 */
export function fitDistanceDetail(a, b, { size = BASE_SIZE, mode = 'fixed', chest } = {}) {
  a = asEntry(a); b = asEntry(b)
  let ra, rb, c = null
  if (mode === 'original') { ra = ratios(a, size, { mode }); rb = ratios(b, size, { mode }) } else {
    const [alo, ahi] = chestRange(a), [blo, bhi] = chestRange(b)
    const lo = Math.max(alo, blo), hi = Math.min(ahi, bhi)
    c = chest ?? (lo <= hi ? (lo + hi) / 2 : null)
    if (c == null) return { distance: null, chest: null, items: [], reason: `가슴단면 곡선이 겹치지 않는다(${alo}~${ahi} / ${blo}~${bhi}cm) — 외삽하지 않음` }
    ra = ratiosAtChest(a, c); rb = ratiosAtChest(b, c)
    if (!ra.in_range || !rb.in_range) return { distance: null, chest: c, items: [], reason: `가슴단면 ${c}cm가 한쪽 곡선 밖 — 외삽하지 않음` }
  }
  const items = []
  for (const [k, s] of Object.entries({ length_to_chest: DIST_SCALE.length_to_chest, shoulder_to_chest: DIST_SCALE.shoulder_to_chest, ease_cm: DIST_SCALE.ease_cm })) {
    if (ra[k] != null && rb[k] != null) items.push({ key: k, a: ra[k], b: rb[k], diff: ra[k] - rb[k], z: (ra[k] - rb[k]) / s })
  }
  if (items.length < 2) return { distance: null, chest: c, items, reason: `공통 항목 ${items.length}개 — 2개 미만이면 계산하지 않음` }
  return { distance: Math.sqrt(items.reduce((t, i) => t + i.z ** 2, 0) / items.length), chest: c, items, reason: null }
}
export const fitDistance = (a, b, opts) => fitDistanceDetail(a, b, opts).distance

// ---------------------------------------------------------------- 참고 범위(고친 점 ⑤: 안내만)
/** 시드에서 관측한 비율 범위. M 사이즈 · 전체 사이즈. 기장은 길이 정의가 같은 브랜드만. 경고·차단에 쓰지 않는다 */
export function observedRanges() {
  const seed = loadSeed(), out = {}
  for (const key of ['length_to_chest', 'shoulder_to_chest']) {
    const part = key === 'length_to_chest' ? 'length_cm' : 'shoulder_cm', mVals = [], allVals = [], brands = new Set()
    for (const e of Object.values(seed.entries)) {
      if (e[part] == null || (part === 'length_cm' && !lengthComparable(e))) continue
      brands.add(e.brand)
      e.sizes.forEach((s, i) => { const v = e[part][i] / e.chest_half_cm[i]; allVals.push(v); if (s === BASE_SIZE) mVals.push(v) })
    }
    out[key] = { m: [r2(Math.min(...mVals)), r2(Math.max(...mVals))], all: [r2(Math.min(...allVals)), r2(Math.max(...allVals))], brands: brands.size, entries: mVals.length }
  }
  return out
}
/** 내 옷 비율을 참고 범위와 나란히 보여 주는 안내 줄(level은 항상 'info') */
export function referenceInfo({ chest_half, length, shoulder }) {
  const rg = observedRanges(), out = []
  const row = (key, label, v) => {
    if (v == null) return
    const R = rg[key], val = r3(v), inM = val >= R.m[0] && val <= R.m[1]
    out.push({ key, label, value: val, level: 'info', range_m: R.m, range_all: R.all, inside_m: inM,
      text: `${label} ${val.toFixed(3)} — 참고 범위: 시드 ${R.brands}개 브랜드 ${BASE_SIZE}사이즈에서 ${R.m[0]}~${R.m[1]}, 전체 사이즈 ${R.all[0]}~${R.all[1]}. 하드 한계도 경고도 아닙니다(티셔츠 한 종류에서 나온 값).` })
  }
  row('length_to_chest', '기장/가슴', length != null ? length / chest_half : null)
  row('shoulder_to_chest', '어깨/가슴', shoulder != null ? shoulder / chest_half : null)
  return out
}

// ---------------------------------------------------------------- 내 옷 → 가장 가까운 브랜드
export const GARMENT_RANGE = { chest_half: RANGE.chest_half_cm, length: RANGE.length_cm, shoulder: RANGE.shoulder_cm }
const FIELD_KO = { chest_half: '가슴단면', length: '총장', shoulder: '어깨너비' }
/** 입력 검증. 값이 범위를 벗어나면 단위(둘레↔단면, 몸 치수↔옷 치수) 확인 문구를 돌려준다. 가슴단면 필수, 총장·어깨는 선택(null) */
export function validateGarment(g) {
  const errors = [], clean = {}
  for (const k of ['chest_half', 'length', 'shoulder']) {
    const v = g?.[k]
    if (v == null || v === '') { if (k === 'chest_half') errors.push({ field: k, message: '가슴단면(cm)이 필요합니다. 옷을 평평하게 놓고 겨드랑이 밑 폭을 재세요.' }); clean[k] = null; continue }
    const n = typeof v === 'number' ? v : Number(v)
    if (!Number.isFinite(n)) { errors.push({ field: k, message: `${FIELD_KO[k]}은 숫자(cm)로 넣어 주세요.` }); continue }
    const [lo, hi] = GARMENT_RANGE[k]
    if (n < lo || n > hi) {
      let msg = `${FIELD_KO[k]} ${n}cm가 ${lo}~${hi}cm 범위 밖입니다. 단위를 확인하세요: cm인지, 옷 치수(평평하게 놓고 잰 값)인지 몸 치수인지.`
      if (k === 'chest_half') msg += n >= 80 && n <= 150 ? ` 둘레(한 바퀴)를 넣은 것 같습니다. 단면은 둘레의 절반이라 ${r1(n / 2)}cm가 됩니다.` : ' 가슴단면 = 옷을 평평하게 놓고 겨드랑이 밑에서 잰 폭(둘레의 절반)입니다.'
      errors.push({ field: k, message: msg })
    } else clean[k] = n
  }
  return { ok: errors.length === 0, errors, garment: clean }
}

const closestSize = (e, c) => { let best = 0; e.chest_half_cm.forEach((x, i) => { if (Math.abs(x - c) < Math.abs(e.chest_half_cm[best] - c)) best = i }); return { size: e.sizes[best], chest_half_cm: e.chest_half_cm[best] } }

/** 한 브랜드 엔트리와 내 옷의 거리. 같은 가슴단면에서 보간한 기장/가슴·어깨/가슴(+ 비율이 2개 미만일 때만 가슴단면 절대값 보조) */
function garmentVsEntry(g, e) {
  const c = g.chest_half, items = [], notes = []
  const rE = ratiosAtChest(e, c)
  const add = (key, label, mine, theirs, scale) => items.push({ key, label, garment: r3(mine), entry: r3(theirs), diff: r3(mine - theirs), z: (mine - theirs) / scale })
  if (!rE.in_range) notes.push(`가슴단면 ${c}cm가 이 브랜드 사이즈 곡선(${chestRange(e).join('~')}cm) 밖이라 비율을 비교하지 않음(외삽 없음)`)
  else {
    if (g.length != null) { if (rE.length_to_chest != null) add('length_to_chest', '기장/가슴', g.length / c, rE.length_to_chest, DIST_SCALE.length_to_chest); else notes.push(lengthComparable(e) ? '기장 값 없음' : `기장 제외: 길이 정의가 다름(${e.length_definition})`) }
    if (g.shoulder != null) { if (rE.shoulder_to_chest != null) add('shoulder_to_chest', '어깨/가슴', g.shoulder / c, rE.shoulder_to_chest, DIST_SCALE.shoulder_to_chest); else notes.push('어깨너비 미공개라 어깨 항목 제외') }
  }
  // 가슴단면 절대값(원본 계획 7장)은 라벨 M에 기대는 항목이라(고친 점 ②가 막으려던 편향) 비율 항목이 2개 미만일 때만 보조로 쓴다(어깨 미공개 브랜드 등). 표시: fallback
  if (items.length < 2) {
    const mC = at(e, 'chest_half_cm', BASE_SIZE)
    add('chest_abs_cm', `가슴단면(브랜드 ${BASE_SIZE} ${mC}cm 대비, cm)`, c, mC, DIST_SCALE.chest_abs_cm)
    items[items.length - 1].fallback = true
    notes.push('비율 항목이 2개 미만이라 가슴단면 절대값(브랜드 M 라벨 기준)을 보조로 썼다')
  }
  const base = { id: e.id, brand: e.brand, item: e.item, fit_label: e.fit_label, items, notes, closest_size: closestSize(e, c) }
  if (items.length < 2) return { ...base, status: 'not-computed', distance: null, reason: `공통 항목 ${items.length}개(2개 미만)라 계산하지 않음` + (notes.length ? ` — ${notes.join('; ')}` : '') }
  return { ...base, status: 'ok', distance: r2(Math.sqrt(items.reduce((t, i) => t + i.z ** 2, 0) / items.length)), interpolated: { length_cm: lengthComparable(e) && rE.in_range ? r1(interpAtChest(e, 'length_cm', c)) : null, shoulder_cm: rE.in_range && rE.shoulder_to_chest != null ? r1(interpAtChest(e, 'shoulder_cm', c)) : null } }
}

/**
 * 내 옷 {chest_half, length, shoulder}(cm, 평평하게 놓고 잰 값) → 가장 가까운 브랜드 핏 상위 top개.
 * 반환: { ok, errors } 입력이 범위 밖 · 또는 { ok:true, top, computed, notComputed, measuring, list, info }. list = 계산된 순서 → 계산 못 함 → 측정 중(H&M·에잇세컨즈·랄프 로렌 등 시드 unresolved)
 */
export function nearestBrands(garment, { top = 3 } = {}) {
  const v = validateGarment(garment)
  if (!v.ok) return { ok: false, errors: v.errors }
  const g = v.garment, seed = loadSeed()
  const rows = seed.order.map((id) => garmentVsEntry(g, seed.entries[id]))
  const computed = rows.filter((r) => r.status === 'ok').sort((a, b) => a.distance - b.distance).map((r, i) => ({ ...r, rank: i + 1 }))
  const notComputed = rows.filter((r) => r.status !== 'ok')
  const measuring = seed.unresolved.map((u) => ({ id: null, brand: u.brand, status: 'measuring', label: '측정 중', distance: null, reason: u.reason, how_to_fill: u.how_to_fill || null }))
  return {
    ok: true, input: g, unit: 'cm · 옷을 평평하게 놓고 잰 값 · 가슴은 단면(둘레의 절반)',
    top: computed.slice(0, top), computed, notComputed, measuring, list: [...computed, ...notComputed, ...measuring],
    info: referenceInfo(g),
    method: '같은 가슴단면에서 사이즈 사이를 선형 보간해 비교(외삽 없음) · 기장은 길이 정의가 같은 브랜드만 · 공통 항목 2개 미만이면 계산 안 함',
    source: { seed: seed.meta?.name, checked: seed.meta?.date_checked },
  }
}

export function listEntries() {
  const s = loadSeed()
  return s.order.map((id) => { const e = s.entries[id]; return { id, brand: e.brand, item: e.item, fit_label: e.fit_label, sizes: e.sizes, chest_range: chestRange(e), body_published: !!e.body_chest_cm, length_comparable: lengthComparable(e), length_definition: e.length_definition } })
}
