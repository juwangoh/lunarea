// 그레이딩 '편차 출처'(12/6 브랜드 핏 엔진): source 'ks'(기본, 기존 규칙 rules.mjs) | 브랜드 엔트리 id(data/fit 시드의 사이즈 곡선).
// 브랜드 출처면 가슴단면·총장·어깨너비는 그 브랜드 곡선의 M 대비 증가량(cm)을 쓴다. 곡선에 없는 사이즈·부위는 기존 규칙으로 채우고 부위마다 출처를 표시한다.
//   [출처 브랜드] 브랜드 곡선 값 · [KS] 기존 규칙 중 근거가 있는 값(assumed:false: KS K 0050 가슴 간격·G3 소매 1cm·고정 0) · [가정] 그 밖
// 12/6 비교 전용 결정: 화면은 더 이상 source를 보내지 않는다(그레이딩 표·패턴은 늘 KS). API·엔진 옵션은 비교·시험용으로 남김.
// 'ks'와 옵션 없음은 이 파일을 거치지 않는다(호출 쪽에서 source가 브랜드일 때만 resolveStep을 쓴다) → 기존 결과 바이트 동일.
//
// 12/6 출처 검증 수정: 브랜드 곡선은 가슴·총장·어깨만 준다. 나머지 [가정] 부위가 KS 걸음(가슴 2.5 기준)으로 따로 움직이면
// 부위 사이 비례가 깨진다(예: 유니클로 S 가슴 −3·어깨 −1.5 → 앞품 5″ 최소폭점이 어깨끝 접선 예산 밖 → 엔진이 드롭 숄더 한 곡선으로 그림 → X3 실패 2).
//  ① 종속 규칙 [가정]: 브랜드 곡선에 없는 [가정] 부위는 'KS 규칙에서 그 부위 편차 ÷ 가슴 편차' 비율 × 브랜드 가슴 편차로 따라간다
//     (밑단·허리 1.0 = 옆선 평행 G4, 진동 깊이·소매통 0.4, 소매단 0.3, 어깨 0.6, 총장 0.8, 넥 0.2, 칼라 0.6, 커프 0.2 …). 근거 있는 [KS] 부위(소매길이 G3·고정 0)는 그대로.
//  ② 엔진 한계 조정: ①로도 검증 실패가 남으면 그 실패를 만든 부위만 1mm씩 옮겨 실패가 사라지는 가장 작은 값을 쓴다(ENGINE_FIX).
//     검증 기준은 그대로이고, 옮긴 양은 꼬리표와 별도로 adjustMm('브랜드 값에서 N mm 조정')으로 보고·화면에 남긴다.
import { STEP } from './rules.mjs'
import { loadSeed, gradeDeltas, PARTS } from '../fit/index.mjs'
import { SIZE_ORDER } from '../draft/sizes.mjs'

const PART = { chestHalfCm: 'chest_half_cm', lengthCm: 'length_cm', shoulderCm: 'shoulder_cm' }
const NO_FOLLOW = new Set(['sleeveLengthCm']) // 소매길이는 팔 길이를 따라가는 값이라 가슴 비례가 아니다 → 기존 규칙 그대로
// 12/6 사용자 결정 "진동 깊이는 몸(KS) 기준": 진동 깊이는 겨드랑이(몸) 여유라 브랜드 가슴을 따라가지 않고 KS 걸음 그대로(꼬리표도 KS 규칙의 것)
const BODY_KS = new Set(['armholeDepthCm'])
export const TAGS = { brand: '[출처 브랜드]', ks: '[KS]', assumed: '[가정]', backcalc: '[브랜드 역산]' }
const isBrandTag = (t) => t === TAGS.brand || t === TAGS.backcalc

// ---------- 12/11 N1 브랜드 역산(사용자 결정): 브랜드 표에 없는 사이즈는 그 브랜드의 편차를 역산해 채운다 ----------
// 표기 별칭: 무신사 '2XL' = XXL(같은 사이즈를 다르게 적은 것이라 [출처 브랜드] 그대로, alias로 남김)
export const SIZE_ALIAS = { '2XL': 'XXL' }
const rr2 = (v) => Math.round(v * 100) / 100
/**
 * 브랜드 엔트리 → XS~XXL 사다리 { part: { size: { v, tag, from?, alias? } } }.
 * 공개 사이즈는 [출처 브랜드]. 없는 사이즈는 가장 가까운 공개 구간의 사이즈당 차이로 외삽(양 끝 밖) 또는 그 구간 안 선형(사이 빈칸) → [브랜드 역산], from = 쓴 구간.
 * 공개 사이즈가 둘 미만인 부위는 역산하지 않는다(구간이 없음). 값이 없는 부위(null 사다리)는 넣지 않는다.
 */
export function brandLadder(e) {
  const out = {}
  for (const part of PARTS) {
    const lad = e[part]
    if (lad == null) continue
    const pub = []
    e.sizes.forEach((lab, i) => { const s = SIZE_ALIAS[lab] || lab, at = SIZE_ORDER.indexOf(s); if (at >= 0) pub.push({ s, at, v: lad[i], alias: SIZE_ALIAS[lab] ? lab : null }) })
    pub.sort((a, b) => a.at - b.at)
    const row = {}
    for (const p of pub) row[p.s] = { v: p.v, tag: TAGS.brand, ...(p.alias ? { alias: p.alias } : {}) }
    if (pub.length >= 2) SIZE_ORDER.forEach((s, at) => {
      if (row[s]) return
      let a, b
      if (at < pub[0].at) { a = pub[0]; b = pub[1] } else if (at > pub[pub.length - 1].at) { a = pub[pub.length - 2]; b = pub[pub.length - 1] } else { b = pub.find((p) => p.at > at); a = pub[pub.indexOf(b) - 1] }
      const per = (b.v - a.v) / (b.at - a.at)
      row[s] = { v: rr2(a.v + per * (at - a.at)), tag: TAGS.backcalc, from: `${a.alias || a.s}→${b.alias || b.s} 사이즈당 ${rr2(per)}cm` }
    })
    out[part] = row
  }
  return out
}
/** brandLadder의 M 대비 증가량 { part: { size: cm } }과 꼬리표 { part: { size: tag } }. 공개 사이즈 값은 gradeDeltas와 같은 식(r2(값 − M)) */
function ladderDeltas(e) {
  const L = brandLadder(e), deltas = {}, tags = {}, from = {}
  for (const [part, row] of Object.entries(L)) {
    if (!row.M) continue
    deltas[part] = {}; tags[part] = {}; from[part] = {}
    for (const [s, x] of Object.entries(row)) { deltas[part][s] = rr2(x.v - row.M.v); tags[part][s] = x.tag; if (x.from) from[part][s] = x.from }
  }
  return { deltas, tags, from, ladder: L }
}
export const isBrandSource = (s) => s != null && s !== '' && s !== 'ks'
// 12/6 사용자 결정: 브랜드 시드는 티셔츠뿐 → 셔츠에 브랜드 출처를 주면 던진다(/api/grade는 400). 'ks'·없음은 그대로
export function assertShirtSource(source) {
  if (isBrandSource(source)) throw new Error(`셔츠는 브랜드 출처를 쓰지 않아요(브랜드 시드가 티셔츠뿐 · KS 규칙만): ${source}`)
}

/** source id → { id, brand, item, fit_label, deltas }. 모르는 id면 던진다 */
export function gradeSource(source) {
  if (!isBrandSource(source)) return null
  const e = loadSeed().entries[source]
  if (!e) throw new Error(`모르는 그레이딩 출처: ${source} (쓸 수 있는 값: ks, ${loadSeed().order.join(', ')})`)
  // 12/11 N1: 공개 사이즈(gradeDeltas와 같은 값) + 없는 사이즈 [브랜드 역산]. 사이즈별 꼬리표는 tags
  const g = gradeDeltas(e), x = ladderDeltas(e)
  for (const part of Object.keys(x.deltas)) for (const s of Object.keys(x.deltas[part])) if (x.tags[part][s] === TAGS.brand && g[part] && s in g[part]) x.deltas[part][s] = g[part][s]
  return { id: e.id, brand: e.brand, item: e.item, fit_label: e.fit_label, sizes: e.sizes, deltas: x.deltas, tags: x.tags, from: x.from, ladder: x.ladder }
}

/** 브랜드 곡선 값(조정 전) { cm, tag, follow? } */
function brandStep(table, key, size, src) {
  const r = table[key], k = STEP[size]
  const own = () => ({ cm: r.d * k, tag: r.assumed ? TAGS.assumed : TAGS.ks })
  if (!src || BODY_KS.has(key)) return own()
  const part = PART[key]
  if (part && src.deltas[part] && size in src.deltas[part]) { const tag = src.tags?.[part]?.[size] || TAGS.brand; return { cm: src.deltas[part][size], tag, ...(tag === TAGS.backcalc ? { from: src.from[part][size] } : {}) } }
  // ① 종속 규칙: [가정] 부위는 브랜드 가슴 편차를 KS 비율대로 따라간다
  if (r.assumed && r.d !== 0 && !NO_FOLLOW.has(key) && key !== 'chestHalfCm' && table.chestHalfCm?.d) {
    const c = brandStep(table, 'chestHalfCm', size, src)
    if (isBrandTag(c.tag)) { const ratio = r.d / table.chestHalfCm.d; return { cm: Math.round(ratio * c.cm * 1000) / 1000, tag: TAGS.assumed, follow: ratio } }
  }
  return own()
}

/** 한 부위·한 사이즈의 M 대비 증가량 { cm, tag, brandCm?, adjustMm? }. table = TEE_GRADE | SHIRT_GRADE(규칙표), src = gradeSource() 결과,
 *  adj = 이 사이즈의 엔진 한계 조정 { key: mm }(engineAdjust 결과, 없으면 조정 없음) */
export function resolveStep(table, key, size, src, adj) {
  const b = brandStep(table, key, size, src)
  const a = adj?.[key]
  if (!a) return b
  return { ...b, cm: Math.round((b.cm + a / 10) * 1000) / 1000, brandCm: b.cm, adjustMm: a }
}

/** 보고용: 브랜드 출처의 부위·사이즈별 출처 표 { key: { S: {cm, tag, adjustMm?}, ... } }. adjBySize = { S: {key: mm} } */
export function sourceTable(table, sizes, src, adjBySize) {
  return Object.fromEntries(Object.keys(table).map((key) => [key, Object.fromEntries(sizes.map((s) => [s, resolveStep(table, key, s, src, adjBySize?.[s])]))]))
}
export const sourceLabel = (src) => (src ? `${src.brand} ${src.item} (${src.fit_label})` : 'KS 규칙(기본)')

// ② 엔진 한계 조정 규칙: 실패 검사 id → 옮길 부위와 방향. 실패 값(value)이 음수면 키우고 양수면 줄인다(P4 가슴 비례 범위)
export const ENGINE_FIX = [
  { re: /^X3\.(armholeStep\.(front|back)|backMinusFront)$/, key: () => 'shoulderCm', dir: () => -1,
    why: '어깨끝이 앞품 5″ 최소폭점보다 넓어 진동 곡선이 드롭 숄더 한 곡선으로 바뀜(엔진 진동 규칙 한계) → 어깨너비를 줄임' },
  { re: /^B1\.armholeClear$/, key: () => 'armholeDepthCm', dir: () => 1,
    why: '진동이 몸 겨드랑이(KS 걸음으로 그레이딩한 검증 몸)에 너무 가까움 → 진동 깊이를 내림' },
  { re: /^P4\.physical\.(length|shoulder|collar|hemHalf|waistHalf|bicepsHalf|cuff)$/, key: (id) => `${id.split('.')[2]}Cm`, dir: (v) => (v < 0 ? 1 : -1),
    why: '셔츠 기준 실물 범위(가슴 비례) 밖 → 범위 경고선 안쪽까지 옮김' },
  // 12/10 P1 브랜드 핏 적용(M 판정): 티 넥 솔기 너비가 기준 실물 범위(가슴 비례) 밖 → 넥 너비만 옮김. 그레이딩 S·L·XL에서는 P4가 M 전용 정보라 걸리지 않는다(기존 결과 불변)
  //  넥 너비(완성 끝)와 넥 솔기 너비가 같은 양으로 움직여 둘의 허용 창이 1mm보다 좁을 수 있다(자라 54.2: 1.1~1.6mm) → 이 규칙만 0.5mm씩
  { re: /^P4\.physical\.neckSeamWidth$/, key: () => 'neckWidthCm', dir: (v) => (v < 0 ? 1 : -1), stepMm: 0.5,
    why: '넥 솔기 너비가 기준 실물 범위(가슴 비례) 밖 → 넥 너비를 범위 안까지 옮김' },
]
/**
 * 검증 실패가 사라질 때까지 실패 부위를 1mm씩 옮긴다. tryFails(adj) → [{ id, value }](이 사이즈의 실패 목록, M 전용 검사 제외).
 * 기준을 바꾸지 않는다. maxMm 안에 못 풀면 조정하지 않고(브랜드 값 그대로) 남은 실패를 돌려준다.
 * @returns { adj: {key: mm}, fails, reasons: {key: why}, gaveUp }
 */
// 12/11 N1 끝 사이즈(XS·XXL)에서만 더 쓰는 규칙: 셔츠 소매길이가 가슴 비례 실물 범위 밖(P4) → 범위 안쪽까지. 기존 경로(S~XL·브랜드)는 이 규칙을 쓰지 않는다(결과 불변)
export const EXT_ENGINE_FIX = [
  { re: /^P4\.physical\.sleeveLength$/, key: () => 'sleeveLengthCm', dir: (v) => (v < 0 ? 1 : -1),
    why: '소매길이가 기준 실물 범위(가슴 비례) 밖 → 범위 경고선 안쪽까지 옮김(끝 사이즈)' },
  // 뒤품 − 앞품(QVC 12.7mm)이 기준보다 작으면(어깨가 좁아 앞·뒤품이 같이 잘림) 어깨를 넓히고, 크면 좁힌다. 기존 규칙(늘 좁힘)은 브랜드 M·S~XL에서 그대로 쓴다
  { re: /^X3\.backMinusFront$/, key: () => 'shoulderCm', dir: (v) => (v < 12.7 ? 1 : -1),
    why: '뒤품 − 앞품이 기준(12.7mm)에서 벗어남 — 어깨끝이 앞품 5″ 최소폭점과 맞지 않음(엔진 진동 규칙 한계) → 어깨너비를 기준 쪽으로 옮김' },
]
// 12/11 N1에서 넣는 규칙(EXT_ENGINE_FIX)은 기존 규칙보다 먼저 본다(사이즈 경로에서만 넘겨 줌)
export function engineAdjust(tryFails, { maxMm = 30, table, extra } = {}) {
  const RULES = extra ? [...extra, ...ENGINE_FIX] : ENGINE_FIX
  const first = tryFails({})
  let fails = first, adj = {}
  const reasons = {}
  for (let i = 0; fails.length && i < 200; i++) {
    let hit = null
    for (const f of fails) { const rule = RULES.find((r) => r.re.test(f.id)); if (rule && (!table || table[rule.key(f.id)])) { hit = { f, rule }; break } }
    if (!hit) break
    const key = hit.rule.key(hit.f.id)
    adj = { ...adj, [key]: Math.round(((adj[key] || 0) + hit.rule.dir(Number(hit.f.value)) * (hit.rule.stepMm || 1)) * 10) / 10 } // stepMm 없으면 1mm(기존 규칙 결과 그대로)
    reasons[key] = hit.rule.why
    if (Math.abs(adj[key]) > maxMm) return { adj: {}, fails: first, reasons: {}, gaveUp: true }
    fails = tryFails(adj)
  }
  if (fails.length && Object.keys(adj).length) return { adj: {}, fails: first, reasons: {}, gaveUp: true }
  return { adj, fails, reasons, gaveUp: false }
}
