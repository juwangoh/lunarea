// 브랜드 핏 시드 읽기 + 스키마 검증(12/6). 시드 = data/fit/brand-fit-seed-v1.json (원본 research/fit-seed/ 에 길이 정의 두 칸만 더한 사본)
// 규칙: 값은 모두 옷을 평평하게 놓고 잰 cm, 가슴은 단면(flat half chest). 단면 40~75 · 총장 55~95 · 어깨 35~70 · 소매 15~70.
// null 허용: shoulder_cm · back_width_cm · sleeve_cm · body_chest_cm · (소매 정의). 필수: sizes · length_cm · chest_half_cm · length_definition · length_kind.
// length_kind: 'shoulder_point'(어깨 옆점→밑단, 비교 기준) | 'back_center'(뒷중심, COS '뒷면 길이') — 기준과 다르면 기장 비교에서 제외한다.
// Q 12/15: 브라우저(그레이딩 Worker)에서도 돈다 — Node는 예전처럼 파일, 브라우저는 같은 시드 파일(data/fit, 정적 경로)을 처음에 한 번 글로 받아 둔다(푸는 값 같음)
const isNode = typeof process !== 'undefined' && !!process.versions?.node
const fs = isNode ? (await import('node:fs')).default : null

export const SEED_PATH = new URL('../../data/fit/brand-fit-seed-v1.json', import.meta.url)
const seedText = isNode ? null : await fetch(SEED_PATH).then((r) => { if (!r.ok) throw new Error(`brand-fit-seed ${r.status}`); return r.text() })
export const RANGE = { chest_half_cm: [40, 75], length_cm: [55, 95], shoulder_cm: [35, 70], back_width_cm: [35, 65], sleeve_cm: [15, 70] }
export const LENGTH_KINDS = ['shoulder_point', 'back_center']
export const BASE_SIZE = 'M'
const NULLABLE = ['shoulder_cm', 'back_width_cm', 'sleeve_cm']

/** 시드 한 벌 검증. { ok, errors[], warnings[] } — errors가 있으면 엔진이 쓰지 않는다 */
export function validateSeed(data) {
  const errors = [], warnings = []
  const E = (m) => errors.push(m), W = (m) => warnings.push(m)
  if (!data || !Array.isArray(data.entries) || !data.entries.length) return { ok: false, errors: ['entries 배열이 없다'], warnings }
  const seen = new Set()
  for (const e of data.entries) {
    const id = e?.id
    const T = (m) => E(`${id || '(id 없음)'}: ${m}`)
    if (!id || typeof id !== 'string') { E('id가 없는 엔트리'); continue }
    if (seen.has(id)) T('id 중복'); seen.add(id)
    if (!e.brand) T('brand 없음')
    if (!Array.isArray(e.sizes) || !e.sizes.length || e.sizes.some((s) => typeof s !== 'string')) { T('sizes는 문자열 배열'); continue }
    if (new Set(e.sizes).size !== e.sizes.length) T('sizes 중복')
    if (!e.sizes.includes(BASE_SIZE)) T(`기준 사이즈 ${BASE_SIZE}가 sizes에 없다`)
    // 길이 정의 칸: 필수
    if (typeof e.length_definition !== 'string' || !e.length_definition.trim()) T('length_definition(길이 정의) 칸이 필수다')
    if (!LENGTH_KINDS.includes(e.length_kind)) T(`length_kind는 ${LENGTH_KINDS.join('|')} 중 하나`)
    // 사다리: 길이·가슴 필수, 어깨·등너비·소매 null 허용
    for (const part of ['length_cm', 'chest_half_cm', ...NULLABLE]) {
      const a = e[part]
      if (a == null) { if (!NULLABLE.includes(part)) T(`${part}는 null 불가`); continue }
      if (!Array.isArray(a) || a.length !== e.sizes.length) { T(`${part} 길이(${Array.isArray(a) ? a.length : '배열 아님'})가 sizes(${e.sizes.length})와 다르다`); continue }
      if (a.some((v) => typeof v !== 'number' || !Number.isFinite(v))) { T(`${part}에 숫자가 아닌 값(null 포함)`); continue }
      const [lo, hi] = RANGE[part]
      a.forEach((v, i) => { if (v < lo || v > hi) T(`${part}[${e.sizes[i]}]=${v}가 범위 ${lo}~${hi}cm 밖 — ${part === 'chest_half_cm' ? '둘레(한 바퀴)나 몸 치수를 넣은 것은 아닌지 확인(단면 = 둘레 ÷ 2)' : '단위·정의 확인'}`) })
    }
    const c = e.chest_half_cm
    if (Array.isArray(c) && c.length === e.sizes.length) {
      for (let i = 1; i < c.length; i++) if (!(c[i] > c[i - 1])) T(`chest_half_cm이 사이즈 순서대로 커지지 않는다(${e.sizes[i - 1]}→${e.sizes[i]})`)
      // 단면/둘레 혼동: 단면 M이 둘레처럼 크면(≥ 80) 범위 검사가 이미 잡는다. 몸 치수와 비교
    }
    if (Array.isArray(e.length_cm) && Array.isArray(c) && e.length_cm.length === c.length) {
      for (let i = 1; i < e.length_cm.length; i++) if (e.length_cm[i] < e.length_cm[i - 1]) T(`length_cm이 줄어든다(${e.sizes[i - 1]}→${e.sizes[i]})`)
    }
    // 몸 가슴 범위: null 허용. 있으면 모든 사이즈 [하한, 상한](둘레 cm)
    const b = e.body_chest_cm
    if (b != null) {
      if (typeof b !== 'object' || Array.isArray(b)) T('body_chest_cm은 {사이즈:[하한,상한]} 또는 null')
      else for (const [s, r] of Object.entries(b)) {
        if (!e.sizes.includes(s)) T(`body_chest_cm에 sizes에 없는 사이즈 ${s}`)
        else if (!Array.isArray(r) || r.length !== 2 || r.some((v) => typeof v !== 'number') || r[0] > r[1]) T(`body_chest_cm[${s}]는 [하한,상한] 숫자 쌍`)
        else if (r[0] < 60 || r[1] > 160) T(`body_chest_cm[${s}]=${r}가 몸 가슴둘레 60~160cm 밖 — 옷 치수와 섞은 것은 아닌지 확인`)
        else if (Array.isArray(c)) { const ease = 2 * c[e.sizes.indexOf(s)] - (r[0] + r[1]) / 2; if (ease < -10 || ease > 30) W(`${id}: ${s} 여유량 ${ease.toFixed(1)}cm가 -10~30 밖 — 단면/둘레 혼동 가능`) }
      }
      if (b && typeof b === 'object' && !Array.isArray(b) && !b[BASE_SIZE]) W(`${id}: body_chest_cm에 ${BASE_SIZE}가 없어 여유량을 못 낸다(몸 치수 없는 브랜드로 취급)`)
    }
    // 어깨와 등 너비 혼동: 어깨가 있는데 가슴단면보다 큰 값이면 경고(오버사이즈는 가슴 대비 1.0 안팎까지 관측)
    if (Array.isArray(e.shoulder_cm) && Array.isArray(c)) e.shoulder_cm.forEach((v, i) => { if (v / c[i] > 1.05) W(`${id}: 어깨/가슴 ${(v / c[i]).toFixed(2)} (${e.sizes[i]}) > 1.05 — 어깨와 등 너비 정의 확인`) })
  }
  for (const u of data.unresolved || []) if (!u?.brand || !u?.reason) E(`unresolved 항목에 brand·reason 필요: ${JSON.stringify(u).slice(0, 60)}`)
  return { ok: errors.length === 0, errors, warnings }
}

let cached = null
/** 시드를 읽고 검증한다. 검증 실패면 던진다(잘못된 값으로 계산하지 않는다). 같은 프로세스에서는 한 번만 읽는다 */
export function loadSeed({ path = SEED_PATH, fresh = false } = {}) {
  if (cached && !fresh && path === SEED_PATH) return cached
  const data = JSON.parse(isNode ? fs.readFileSync(path, 'utf8') : path === SEED_PATH ? seedText : (() => { throw new Error('브라우저에서는 기본 시드만 읽습니다') })())
  const v = validateSeed(data)
  if (!v.ok) throw new Error('브랜드 핏 시드 검증 실패: ' + v.errors.join(' / '))
  const out = { meta: data._meta, ownReference: data.own_reference, entries: Object.fromEntries(data.entries.map((e) => [e.id, e])), order: data.entries.map((e) => e.id), unresolved: data.unresolved || [], warnings: v.warnings }
  if (path === SEED_PATH) cached = out
  return out
}
