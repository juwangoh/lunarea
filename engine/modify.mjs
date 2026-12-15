// 수정 문법: 부위 + 변경량 + 한쪽/전체. 구조화된 변경(Claude가 보냄)과 간단한 문장 규칙 파서(앱 입력창)를 모두 처리한다.
export const PARTS = {
  chest: { key: 'chestHalfCm', name: '가슴', width: true }, hem: { key: 'hemHalfCm', name: '밑단', width: true },
  shoulder: { key: 'shoulderCm', name: '어깨너비' }, length: { key: 'lengthCm', name: '기장' },
  biceps: { key: 'bicepsHalfCm', name: '소매통', width: true }, sleeveOpening: { key: 'sleeveOpeningHalfCm', name: '소매단', width: true },
  sleeveLength: { key: 'sleeveLengthCm', name: '소매길이' }, neckWidth: { key: 'neckWidthCm', name: '넥 너비' },
  frontNeckDepth: { key: 'frontNeckDepthCm', name: '앞목 깊이' }, armholeDepth: { key: 'armholeDepthCm', name: '진동 깊이' },
}
export const PART_IDS = Object.keys(PARTS)
const WORDS = [ // [정규식, part] — 긴 말을 먼저
  [/소매\s*길이|소매\s*장|팔\s*길이/, 'sleeveLength'], [/소매\s*통|소매\s*폭|팔뚝|소매\s*둘레/, 'biceps'], [/소매\s*단|소매\s*끝|커프/, 'sleeveOpening'],
  [/앞\s*목\s*깊이|앞\s*목/, 'frontNeckDepth'], [/넥\s*너비|목\s*너비|목\s*폭|넥\s*폭/, 'neckWidth'], [/진동\s*깊이|진동/, 'armholeDepth'],
  [/어깨/, 'shoulder'], [/가슴|품/, 'chest'], [/밑단\s*(단면|폭|너비)?/, 'hem'], [/기장|총장|길이/, 'length'], [/소매/, 'sleeveLength'],
]
export const FULL = /전체|둘레|양쪽|통째/, ONE = /한쪽|한\s*줄|단면|한\s*면|옆선\s*한/

/**
 * 구조화된 변경 → 새 입력(cm). input은 그때까지의 입력, measured는 현재 Garment의 실측(mm).
 * @returns {{ok, input?, label?, ask?}}
 */
export function applyChange(input, measured, { part, deltaCm, scope }) {
  const p = PARTS[part]
  if (!p) return { ok: false, ask: `어느 부위인지 모르겠습니다. (${PART_IDS.map((k) => PARTS[k].name).join(', ')})` }
  if (!Number.isFinite(deltaCm)) return { ok: false, ask: '얼마나 바꿀지 숫자(cm)로 알려 주세요.' }
  if (p.width && !scope) return { ok: false, ask: `${p.name}을(를) 한쪽(단면 기준)으로 바꿀까요, 전체(둘레 기준)로 바꿀까요? 둘레 기준이면 단면은 절반만 바뀝니다.` }
  // 지금 값을 전부 명시값으로 굳힌다: 말한 부위만 바뀌게 한다
  const cur = measuredToInput(measured, input)
  const d = p.width && scope === 'all' ? deltaCm / 2 : deltaCm
  const next = { ...cur, [p.key]: +(cur[p.key] + d).toFixed(2) }
  const sc = p.width ? (scope === 'all' ? ' (전체)' : ' (한쪽)') : ''
  return { ok: true, input: next, label: `${p.name} ${deltaCm > 0 ? '+' : ''}${deltaCm}cm${sc}` }
}
export function measuredToInput(m, base = {}) {
  const cm = (mm) => +(mm / 10).toFixed(2)
  return { ...base, chestHalfCm: cm(m.chestHalf), lengthCm: cm(m.length), shoulderCm: cm(m.shoulder), hemHalfCm: cm(m.hemHalf), bicepsHalfCm: cm(m.bicepsHalf),
    sleeveLengthCm: cm(m.sleeveLength), sleeveOpeningHalfCm: cm(m.sleeveOpeningHalf), neckWidthCm: cm(m.neckWidth), frontNeckDepthCm: cm(m.frontNeckDepth),
    backNeckDepthCm: cm(m.backNeckDepth), neckbandHeightCm: cm(m.neckbandHeight), armholeDepthCm: cm(m.armholeDepth) }
}

/** 앱 입력창 문장 → 구조화된 변경. 애매하면 {ask} */
export function parseSentence(text) {
  const t = String(text || '').trim()
  if (!t) return { ask: '고칠 내용을 입력하세요. 예) 기장 5cm 줄여줘' }
  const part = WORDS.find(([re]) => re.test(t))?.[1]
  if (!part) return { ask: `어느 부위인지 못 찾았습니다. 부위 이름을 넣어 주세요. (${PART_IDS.map((k) => PARTS[k].name).join(', ')})` }
  const m = t.match(/([+\-−]?)\s*(\d+(?:\.\d+)?)\s*(cm|센치|센티|mm|밀리)?/i)
  if (!m) return { ask: `${PARTS[part].name}을(를) 얼마나 바꿀까요? 숫자와 cm를 넣어 주세요. 예) ${PARTS[part].name} 2cm 늘려줘` }
  let n = parseFloat(m[2])
  if (/mm|밀리/i.test(m[3] || '')) n /= 10
  const dir = /줄|좁|짧|작게|내려|낮|빼|감소|−|-/.test(t) ? -1 : /늘|넓|길|크게|올려|높|키워|더|추가|\+/.test(t) ? 1 : m[1] === '-' || m[1] === '−' ? -1 : m[1] === '+' ? 1 : 0
  if (!dir) return { ask: `${PARTS[part].name}을(를) ${n}cm 늘릴까요, 줄일까요?` }
  const out = { part, deltaCm: +(dir * n).toFixed(2) }
  if (PARTS[part].width) {
    if (FULL.test(t)) out.scope = 'all'
    else if (ONE.test(t)) out.scope = 'one'
    else return { ask: `${PARTS[part].name} ${out.deltaCm > 0 ? '+' : ''}${out.deltaCm}cm를 한쪽(단면 기준)으로 바꿀까요, 전체(둘레 기준)로 바꿀까요? 문장에 "한쪽" 또는 "전체"를 넣어 주세요.`, pending: out }
  }
  return { change: out }
}

// ================= 셔츠 수정 문법 (docs/shirt-v1.md 7-3) =================
// 티셔츠 PARTS·WORDS·applyChange·parseSentence는 그대로 두고, 품목별 사전을 더한다. item이 없으면 티셔츠.
export const SHIRT_PARTS = {
  chest: { key: 'chestHalfCm', name: '가슴', width: true }, waist: { key: 'waistHalfCm', name: '허리', width: true }, hem: { key: 'hemHalfCm', name: '밑단', width: true },
  biceps: { key: 'bicepsHalfCm', name: '소매통', width: true },
  length: { key: 'lengthCm', name: '기장' }, sleeveLength: { key: 'sleeveLengthCm', name: '소매길이' }, shoulder: { key: 'shoulderCm', name: '어깨너비' },
  cuff: { key: 'cuffCm', name: '커프 둘레' }, cuffHeight: { key: 'cuffHeightCm', name: '커프 높이' },
  collar: { key: 'collarCm', name: '칼라(목둘레)' }, standHeight: { key: 'standHeightCm', name: '스탠드 높이' }, collarHeight: { key: 'collarHeightCm', name: '깃 높이' },
  collarPoint: { key: 'collarPointCm', name: '칼라 포인트' }, collarAngle: { key: 'collarAngleDeg', name: '칼라 각도', unit: 'deg' },
  yoke: { key: 'yokeDepthCm', name: '요크 높이' }, placket: { key: 'placketWidthCm', name: '앞 덧단' }, armholeDepth: { key: 'armholeDepthCm', name: '진동 깊이' },
}
export const PARTS_BY_ITEM = { tshirt: PARTS, shirt: SHIRT_PARTS }
export const ALL_PART_IDS = [...new Set([...PART_IDS, ...Object.keys(SHIRT_PARTS)])]
const SHIRT_WORDS = [ // 긴 말 먼저(칼라 각도 → 칼라 포인트 → 칼라)
  [/칼라\s*(각도|벌어짐|벌려|넓혀|좁혀)|깃\s*각도/, 'collarAngle'], [/칼라\s*포인트|깃\s*끝/, 'collarPoint'], [/스탠드|밴드\s*높이/, 'standHeight'],
  [/깃\s*(높이|폭)|칼라\s*(높이|폭)/, 'collarHeight'], [/커프\s*(높이|폭)/, 'cuffHeight'], [/소매\s*길이|소매\s*장|팔\s*길이|화장/, 'sleeveLength'],
  [/소매\s*통|소매\s*폭|팔뚝/, 'biceps'], [/커프|소매\s*끝\s*둘레|소매단/, 'cuff'], [/목\s*둘레|칼라(\s*사이즈)?/, 'collar'],
  [/요크/, 'yoke'], [/덧단|플래킷|플라켓/, 'placket'], [/진동\s*깊이|진동/, 'armholeDepth'], [/허리/, 'waist'],
  [/어깨/, 'shoulder'], [/가슴|품/, 'chest'], [/밑단\s*(단면|폭|너비)?/, 'hem'], [/기장|총장|길이/, 'length'], [/소매/, 'sleeveLength'],
]
// 셔츠에 없는 티셔츠 부위 말(되묻기용)
const TEE_ONLY = [[/넥\s*밴드|넥밴드|립/, '넥밴드'], [/넥\s*너비|목\s*너비|넥\s*폭/, '넥 너비'], [/앞\s*목\s*깊이|앞\s*목/, '앞목 깊이'], [/소매\s*단\s*단면|소매단단면/, '소매단단면']]
const DEG_RANGE = [60, 130]

/** 셔츠 입력 굳히기: 지금 그려진 값(mm)을 전부 명시값(cm)으로 — 말한 부위만 바뀌게 */
export function shirtToInput(mm, measured = {}, base = {}) {
  const cm = (v) => (v == null ? undefined : +(v / 10).toFixed(2))
  const out = { ...base,
    collarCm: cm(mm.collar), chestHalfCm: cm(mm.chestHalf), waistHalfCm: cm(mm.waistHalf ?? measured.waistHalf), hemHalfCm: cm(mm.hemHalf), lengthCm: cm(mm.length),
    shoulderCm: cm(mm.shoulder), sleeveLengthCm: cm(mm.sleeveLength), bicepsHalfCm: cm(mm.bicepsHalf), cuffCm: cm(mm.cuff), cuffHeightCm: cm(mm.cuffHeight),
    yokeDepthCm: cm(mm.yokeDepth ?? measured.yokeDepth), standHeightCm: cm(mm.standHeight), collarHeightCm: cm(mm.collarHeight), collarPointCm: cm(mm.collarPoint ?? measured.collarPoint),
    placketWidthCm: cm(mm.placketWidth), buttonPlacketCm: cm(mm.buttonPlacket), armholeDepthCm: cm(mm.armholeDepth), sleevePlacketCm: cm(mm.sleevePlacket),
    shoulderSlopeDeg: mm.shoulderSlope, collarAngleDeg: mm.collarAngle, seamAllowanceCm: cm(mm.seamAllowance) }
  delete out.sleeveFromCbCm
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k]
  return out
}

/**
 * 셔츠 변경 → 새 입력. change: { part, deltaCm | deltaDeg, scope }
 * @param mm 지금 Garment의 input.mm(정리된 mm), measured 엔진 측정
 */
export function applyShirtChange(input, mm, measured, { part, deltaCm, deltaDeg, scope }) {
  const p = SHIRT_PARTS[part]
  if (!p) {
    const tee = PARTS[part]
    return { ok: false, ask: tee ? `셔츠에는 '${tee.name}' 부위가 없습니다. 셔츠 부위: ${Object.values(SHIRT_PARTS).map((x) => x.name).join(', ')}` : `어느 부위인지 모르겠습니다. (${Object.values(SHIRT_PARTS).map((x) => x.name).join(', ')})` }
  }
  const delta = p.unit === 'deg' ? (deltaDeg ?? deltaCm) : deltaCm
  if (!Number.isFinite(delta)) return { ok: false, ask: p.unit === 'deg' ? `${p.name}를 몇 도 바꿀까요? 지금 ${mm.collarAngle}°, 범위 ${DEG_RANGE[0]}~${DEG_RANGE[1]}°. 예) 10도 벌리기` : `${p.name}을(를) 얼마나 바꿀지 숫자(cm)로 알려 주세요.` }
  if (p.width && !scope) return { ok: false, ask: `${p.name}을(를) 한쪽(단면 기준)으로 바꿀까요, 전체(둘레 기준)로 바꿀까요? 둘레 기준이면 단면은 절반만 바뀝니다.` }
  const cur = shirtToInput(mm, measured, input)
  const d = p.width && scope === 'all' ? delta / 2 : delta
  const now = cur[p.key] ?? (p.unit === 'deg' ? 85 : 0)
  const next = +(now + d).toFixed(2)
  if (p.unit === 'deg' && (next < DEG_RANGE[0] || next > DEG_RANGE[1])) return { ok: false, ask: `${p.name}는 ${DEG_RANGE[0]}~${DEG_RANGE[1]}° 안에서만 바꿀 수 있습니다(지금 ${now}° → ${next}°). 얼마나 바꿀까요?` }
  const sc = p.width ? (scope === 'all' ? ' (전체)' : ' (한쪽)') : ''
  const u = p.unit === 'deg' ? '°' : 'cm'
  return { ok: true, input: { ...cur, [p.key]: next }, label: `${p.name} ${delta > 0 ? '+' : ''}${delta}${u}${sc}` }
}

// 스타일 바꾸기(셔츠): setOption({ key, value }) — 새 버전
export const SHIRT_OPTION_KEYS = { backStyle: ['plain', 'boxPleat'], cuffStyle: ['angled', 'rounded', 'straight'], hemStyle: ['straight', 'curved'], buttons: [4, 12] }
export const OPTION_NAMES = { backStyle: { plain: '뒤판 플레인', boxPleat: '박스 플리트' }, cuffStyle: { angled: '앵글 커프', rounded: '라운드 커프', straight: '직선 커프' }, hemStyle: { straight: '직선 밑단', curved: '라운드 밑단' } }
export function checkOption(key, value) {
  if (!SHIRT_OPTION_KEYS[key]) return { ok: false, ask: `바꿀 수 있는 스타일은 뒤판(backStyle: plain·boxPleat), 커프(cuffStyle: angled·rounded·straight), 밑단(hemStyle: straight·curved), 단추 수(buttons: 4~12)입니다.` }
  if (key === 'buttons') {
    const n = Math.round(Number(value))
    if (!Number.isFinite(n) || n < 4 || n > 12) return { ok: false, ask: '앞 단추는 4~12개 사이로 정할 수 있습니다. 몇 개로 할까요?' }
    return { ok: true, key, value: n, label: `단추 ${n}개` }
  }
  if (!SHIRT_OPTION_KEYS[key].includes(value)) return { ok: false, ask: `${key}는 ${SHIRT_OPTION_KEYS[key].join('·')} 중에서 고릅니다.` }
  return { ok: true, key, value, label: OPTION_NAMES[key][value] }
}

/** 문장 → 셔츠 변경 또는 스타일. 애매하면 {ask} */
export function parseShirtSentence(text) {
  const t = String(text || '').trim()
  if (!t) return { ask: '고칠 내용을 입력하세요. 예) 소매 2cm 길게' }
  // 스타일
  if (/박스\s*플리트|뒤\s*주름|뒤\s*플리트/.test(t)) return /빼|없|플레인|지워/.test(t) ? { option: { key: 'backStyle', value: 'plain' } } : { option: { key: 'backStyle', value: 'boxPleat' } }
  if (/플레인/.test(t) && /뒤/.test(t)) return { option: { key: 'backStyle', value: 'plain' } }
  if (/커프/.test(t) && /둥글|라운드/.test(t)) return { option: { key: 'cuffStyle', value: 'rounded' } }
  if (/커프/.test(t) && /각지|앵글|사선|모서리\s*자르/.test(t)) return { option: { key: 'cuffStyle', value: 'angled' } }
  if (/커프/.test(t) && /직선|네모|사각|스트레이트/.test(t)) return { option: { key: 'cuffStyle', value: 'straight' } }
  // 밑단 모양(S1 12/13): 숫자(cm)가 없을 때만 — '밑단 2cm 넓혀줘'는 그대로 치수 고치기
  if (/밑단|테일/.test(t) && !/\d/.test(t) && /둥글|라운드|곡선|셔츠\s*테일|테일/.test(t)) return { option: { key: 'hemStyle', value: 'curved' } }
  if (/밑단/.test(t) && !/\d/.test(t) && /직선|일자|곧게|평평|스트레이트/.test(t)) return { option: { key: 'hemStyle', value: 'straight' } }
  const btn = t.match(/단추\s*(\d+)\s*개/)
  if (btn) return { option: { key: 'buttons', value: Number(btn[1]) } }
  if (/단추/.test(t) && /(늘|줄|하나|더)/.test(t) && !/cm|센/.test(t)) return { ask: '앞 단추를 몇 개로 할까요? 4~12개. 예) 단추 6개로' }
  const tee = TEE_ONLY.find(([re]) => re.test(t))
  if (tee && !/칼라|스탠드|깃/.test(t)) return { ask: `셔츠에는 '${tee[1]}'가 없습니다. 칼라는 "칼라(목둘레)·스탠드 높이·깃 높이·칼라 각도·칼라 포인트"로 고칩니다. 예) 스탠드 0.5cm 높게` }
  const part = SHIRT_WORDS.find(([re]) => re.test(t))?.[1]
  if (!part) return { ask: `어느 부위인지 못 찾았습니다. 셔츠 부위: ${Object.values(SHIRT_PARTS).map((x) => x.name).join(', ')}` }
  const P = SHIRT_PARTS[part]
  const isDeg = P.unit === 'deg'
  const m = t.match(isDeg ? /([+\-−]?)\s*(\d+(?:\.\d+)?)\s*(도|°)?/ : /([+\-−]?)\s*(\d+(?:\.\d+)?)\s*(cm|센치|센티|mm|밀리)?/i)
  if (!m) return { ask: isDeg ? '칼라 각도를 몇 도 바꿀까요? 지금 85°, 범위 60~130°. 예) 10도 벌리기' : `${P.name}을(를) 얼마나 바꿀까요? 숫자와 cm를 넣어 주세요. 예) ${P.name} 2cm 늘려줘` }
  let n = parseFloat(m[2])
  if (!isDeg && /mm|밀리/i.test(m[3] || '')) n /= 10
  const dir = isDeg
    ? (/좁|모아|줄|작게|−|-/.test(t) ? -1 : /벌|넓|크게|늘|키워|\+/.test(t) ? 1 : 0)
    : (/줄|좁|짧|작게|내려|낮|빼|감소|−|-/.test(t) ? -1 : /늘|넓|길|크게|올려|높|키워|더|추가|\+/.test(t) ? 1 : m[1] === '-' || m[1] === '−' ? -1 : m[1] === '+' ? 1 : 0)
  if (!dir) return { ask: isDeg ? `칼라 각도를 ${n}도 벌릴까요, 좁힐까요?` : `${P.name}을(를) ${n}cm 늘릴까요, 줄일까요?` }
  const out = isDeg ? { part, deltaDeg: dir * n } : { part, deltaCm: +(dir * n).toFixed(2) }
  if (P.width) {
    if (FULL.test(t)) out.scope = 'all'
    else if (ONE.test(t)) out.scope = 'one'
    else return { ask: `${P.name} ${out.deltaCm > 0 ? '+' : ''}${out.deltaCm}cm를 한쪽(단면 기준)으로 바꿀까요, 전체(둘레 기준)로 바꿀까요? 문장에 "한쪽" 또는 "전체"를 넣어 주세요.`, pending: out }
  }
  return { change: out }
}
