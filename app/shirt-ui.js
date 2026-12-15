// 셔츠 v1 화면 쪽 데이터(docs/shirt-v1.md 2-1·3·7-5·7-6).
// 셔츠 화면 2단계(2026-11-26): 엔진(engine/draft/shirt)이 생겨 화면 임시값을 엔진 값으로 바꿨다.
//  - SHIRT_STD = STD_SHIRT · SHIRT_LIMITS = LIMITS(화면에 칸이 있는 키만) · shirtFill = normalizeShirt 결과를 cm로
//  - 원단: /api/fabrics의 items: ['shirt'](엔진 presets.json) 그대로
//  - 만들기: app.js wizNext → /api/preview { item: 'shirt' } 로 엔진을 확인한 뒤 /api/create { item: 'shirt', input, options, fabricId }
import { STD_SHIRT, LIMITS, normalizeShirt } from '/engine/draft/shirt/options.mjs'
import { SHIRT_FITS, FIT_SOURCES, shirtFit, fitIds, fitsBody, sexOf } from '/engine/draft/shirt/fits.mjs'
import { shirtFlatSvg } from '/app/flat-shirt.js'
export { SHIRT_FITS, shirtFit, fitIds, fitsBody, sexOf }

/** 기능 플래그. 엔진 연결(2단계)로 켰다. 끄면 셔츠 카드는 고를 수 있지만 "엔진 준비 중" 안내 후 01에 머문다 */
export const SHIRT_ENABLED = true
/** 테스트에서 window.__shirtEnabled = false로 꺼 볼 수 있다(꺼진 상태 안내 검사). ?shirt=1은 예전처럼 켬 */
export const shirtOn = () => (window.__shirtEnabled === false ? false : SHIRT_ENABLED || window.__shirtEnabled === true || new URLSearchParams(location.search).get('shirt') === '1')

/** 표준 레귤러 드레스 셔츠 M = 엔진 STD_SHIRT(cm). 허리 49 · 밑단 50(한국 기성복 가슴 − 허리 10cm, td-fix-v1 #4) */
export const SHIRT_STD = STD_SHIRT
/** 입력 범위(cm) = 엔진 LIMITS(normalizeShirt가 막는 범위와 같다) */
const UI_KEYS = ['collarCm', 'chestHalfCm', 'lengthCm', 'sleeveLengthCm', 'sleeveFromCbCm', 'shoulderCm', 'waistHalfCm', 'hemHalfCm', 'bicepsHalfCm', 'cuffCm', 'cuffHeightCm', 'yokeDepthCm',
  'standHeightCm', 'collarHeightCm', 'collarPointCm', 'placketWidthCm', 'sleevePlacketCm']
export const SHIRT_LIMITS = Object.fromEntries(UI_KEYS.map((k) => [k, LIMITS[k]]))
export const SHIRT_REQUIRED = ['collarCm', 'chestHalfCm', 'lengthCm', 'sleeveLengthCm']

// [키, 이름, 필수, 재는 법 한 줄] — 재는 법은 shirt-v1.md 2-1 표와 research/shirt-01.md 6절(단추 잠그고 평평하게, 완성선 기준)
export const SHIRT_FIELDS = [
  ['collarCm', '칼라(목둘레)', true, '단추를 풀어 칼라를 펴고, 스탠드 가운데를 따라 단추 중심에서 단춧구멍 바깥 끝까지 잽니다.'],
  ['chestHalfCm', '가슴단면', true, '단추를 잠그고 평평하게 펼쳐, 겨드랑이 아래 2.5cm에서 옆선 끝~끝을 잽니다.'],
  ['lengthCm', '총장', true, '뒤에서 칼라 솔기와 어깨 솔기가 만나는 점부터 뒤 밑단까지 잽니다.'],
  ['sleeveLengthCm', '소매길이', true, '어깨 솔기 끝에서 커프 끝까지 잽니다.'],
  ['shoulderCm', '어깨너비', false, '뒤에서 요크 위로, 어깨 솔기 끝에서 반대편 끝까지 잽니다.'],
  ['hemHalfCm', '밑단단면', false, '밑단을 평평하게 펴고 끝~끝을 잽니다.'],
  ['cuffCm', '커프 둘레', false, '커프를 펴고 단추 중심에서 단춧구멍 바깥 끝까지 잽니다.'],
  ['yokeDepthCm', '요크 높이', false, '뒤 중심에서 칼라 솔기부터 요크 솔기까지 잽니다.'],
]
/** "자세히"를 열면 더 보이는 칸(칼라 · 커프 · 덧단 세부) */
export const SHIRT_FIELDS_MORE = [
  ['waistHalfCm', '허리단면', false, '옆선이 가장 좁은 곳의 끝~끝을 잽니다. 비우면 옆선을 곧게 둡니다.'],
  ['bicepsHalfCm', '소매통', false, '겨드랑이 아래 2.5cm에서 소매 길이 방향에 수직으로 잽니다.'],
  ['cuffHeightCm', '커프 높이', false, '커프의 위아래 폭을 잽니다.'],
  ['standHeightCm', '스탠드 높이', false, '뒤 중심에서 칼라 스탠드의 위아래 폭을 잽니다.'],
  ['collarHeightCm', '깃 높이', false, '뒤 중심에서 깃이 접힌 선부터 깃 끝 가장자리까지 잽니다.'],
  ['collarPointCm', '칼라 포인트', false, '깃이 스탠드에 붙는 끝에서 깃 끝점까지 잽니다.'],
  ['placketWidthCm', '앞 덧단 폭', false, '단춧구멍 쪽 앞 덧단의 완성 폭을 잽니다.'],
  ['sleevePlacketCm', '소매 트임', false, '커프 위에서 소매 트임 끝까지 잽니다.'],
]
/** 화장으로 잴 때 ④ 칸을 바꿔 끼운다. 엔진에는 소매길이 = 화장 − 어깨너비 / 2 로 넘긴다(shirt-v1 2-1, Nairn 1881과 같은 식) */
export const SHIRT_FIELD_CB = ['sleeveFromCbCm', '화장', true, '뒤 중심 칼라 솔기에서 어깨 솔기 끝을 지나 커프 끝까지 잽니다.']
/** 치수가 작은 칸은 ↑↓ · ± 한 번에 0.1cm(나머지는 티셔츠와 같은 0.5cm) */
export const shirtStep = (k) => { const l = SHIRT_LIMITS[k]; return l && l[1] - l[0] <= 6 ? 0.1 : 0.5 }

const r1 = (n) => Math.round(n * 10) / 10
/**
 * 비운 칸 채우기(cm) = 엔진 normalizeShirt가 실제로 쓰는 값. 넣은 값은 그대로.
 * 엔진이 비워 두는 값(허리 = 곧은 옆선, 요크 = 진동 피치 70%, 칼라 포인트 = 깃 벌어짐 3.5°)은 그 규칙을 화면에서 근사한다(표시용).
 */
export function shirtFill(v = {}) {
  const has = (k) => Number.isFinite(v[k]) && v[k] > 0
  const inp = {}; for (const k of UI_KEYS) if (has(k)) inp[k] = v[k]
  for (const k of SHIRT_REQUIRED) if (!has(k) && !(k === 'sleeveLengthCm' && has('sleeveFromCbCm'))) inp[k] = STD_SHIRT[k]
  // 범위 밖 값은 화면이 따로 막는다. 채우기는 범위 안으로 잘라서 계산(엔진 오류로 비지 않게)
  for (const k of Object.keys(inp)) { const l = LIMITS[k]; if (l) inp[k] = Math.max(l[0], Math.min(l[1], inp[k])) }
  const { m } = normalizeShirt(inp)
  const c = (mm) => mm / 10
  // 엔진 S6: 허리 입력이 없으면 곧은 옆선 → 독립 측정기가 재는 허리(옆선의 가장 좁은 곳) = 가슴·밑단 중 좁은 쪽
  const straightWaist = Math.min(m.chestHalf, m.hemHalf)
  const o = {
    collarCm: c(m.collar), chestHalfCm: c(m.chestHalf), lengthCm: c(m.length), sleeveLengthCm: c(m.sleeveLength), shoulderCm: c(m.shoulder),
    waistHalfCm: c(m.waistHalf ?? straightWaist), hemHalfCm: c(m.hemHalf), bicepsHalfCm: c(m.bicepsHalf), cuffCm: c(m.cuff), cuffHeightCm: c(m.cuffHeight),
    yokeDepthCm: c(m.yokeDepth ?? STD_SHIRT.yokeDepthCm * 10 * Math.sqrt(m.chestHalf / (STD_SHIRT.chestHalfCm * 10))), standHeightCm: c(m.standHeight), collarHeightCm: c(m.collarHeight),
    collarPointCm: c(m.collarPoint ?? STD_SHIRT.collarPointCm * 10 * (m.collarHeight / (STD_SHIRT.collarHeightCm * 10))), placketWidthCm: c(m.placketWidth),
    armholeDepthCm: c(m.armholeDepth), sleevePlacketCm: c(m.sleevePlacket),
  }
  for (const k of Object.keys(o)) if (has(k)) o[k] = v[k]
  o.sleeveFromCbCm = has('sleeveFromCbCm') && !has('sleeveLengthCm') ? v.sleeveFromCbCm : o.sleeveLengthCm + o.shoulderCm / 2
  for (const k of Object.keys(o)) o[k] = r1(o[k])
  return o
}
/** cm 입력 → 플랫이 받는 mm (Garment.measured와 같은 키) */
export function shirtFlatM(cmVals, buttons = SHIRT_STD.buttons, base = null) {
  const f = { ...shirtFill(cmVals), ...(base?.armholeDepthCm ? { armholeDepthCm: base.armholeDepthCm } : {}) }, m = { buttons }
  for (const [k, v] of Object.entries(f)) if (k.endsWith('Cm') && k !== 'sleeveFromCbCm') m[k.slice(0, -2)] = v * 10
  return m
}

// ---------- 옵션(shirt-v1 1절 "v1에서 켜고 끌 수 있는 것") ----------
const g = (d) => `<svg class="og" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
export const SHIRT_OPTS_DEFAULT = { backStyle: 'plain', cuffStyle: 'angled', hemStyle: 'straight', buttons: 7 }
export const SHIRT_BUTTONS = [4, 12]
export const SHIRT_OPTIONS = [
  { key: 'backStyle', name: '뒤판', choices: [
    ['plain', '플레인', g('M4 5h16v15H4zM4 9.500h16')],
    ['boxPleat', '박스 플리트', g('M4 5h16v15H4zM4 9.500h16M10.500 9.500v6M13.500 9.500v6')] ] },
  { key: 'cuffStyle', name: '커프', choices: [
    ['angled', '앵글', g('M5 6h14v8l-4 4H5z')],
    ['rounded', '라운드', g('M5 6h14v8a4 4 0 0 1-4 4H5z')],
    ['straight', '직선', g('M5 6h14v12H5z')] ] },
  // 밑단: 직선(기본) · 라운드(셔츠 테일, S1 12/13 엔진 연결 — engine/draft/shirt geometry hemStyle 'curved' = Simon baseball)
  { key: 'hemStyle', name: '밑단', choices: [
    ['straight', '직선', g('M5 5v13h14V5')],
    ['curved', '라운드', g('M5 5v10c2 4 5 4 7 4s5 0 7-4V5')] ] },
]
export const optLabel = (key, value) => SHIRT_OPTIONS.find((o) => o.key === key)?.choices.find((c) => c[0] === value)?.[1] ?? ''

// ---------- 원단(shirt-v1 7-6): 우븐 프리셋 ----------
export const SHIRT_FAB_IDS = ['cot-broad-110', 'cot-oxford-140']
export const SHIRT_FAB_DEFAULT = 'cot-broad-110'
/** /api/fabrics 한 줄이 셔츠용인가. 엔진이 넣을 형식(items · type · weave)을 읽고, 필드가 빠져도 id로 알아본다 */
export const isShirtFabric = (f) => !!f && (f.items?.includes('shirt') || f.type === 'woven' || !!f.weave || SHIRT_FAB_IDS.includes(f.id))
export const isOxford = (f) => f.weave === 'oxford' || /oxford/.test(f.id)
export const wovenThick = (gsm) => (gsm < 95 ? 1 : gsm < 125 ? 2 : gsm < 155 ? 3 : 4)
/** 스와치 도판(r3 2-3): 조용한 우븐 결 — 평직(한 올씩 엇갈림) / 옥스포드(두 올씩 바스켓)를 낮은 대비의 회색 올로. 무거울수록 올이 굵고 진하다.
 *  무늬는 화면 px 기준(viewBox 없음)이라 타일이 커져도 올 크기는 그대로다. 니트 스와치(app.js knitSvg)와 같은 문법 */
export function wovenSvg(f, i) {
  const ox = isOxford(f), t = Math.max(0, Math.min(1, (f.gsm - 100) / 60))
  const u = ox ? 14 : 9, sw = +(1.1 + 0.5 * t).toFixed(2), op = +(0.16 + 0.2 * t).toFixed(2), bg = +(0.03 + 0.05 * t).toFixed(3), q = u / 4
  // 한 칸(u × u)을 네 칸으로: 왼쪽 위 · 오른쪽 아래 = 가로 올(위사가 위), 나머지 = 세로 올(경사가 위)
  const h = (x, y) => (ox ? `M${x + 1.4} ${y + q * 0.6}h${u / 2 - 2.8}M${x + 1.4} ${y + q * 1.4}h${u / 2 - 2.8}` : `M${x + 1.2} ${y + q}h${u / 2 - 2.4}`)
  const v = (x, y) => (ox ? `M${x + q * 0.6} ${y + 1.4}v${u / 2 - 2.8}M${x + q * 1.4} ${y + 1.4}v${u / 2 - 2.8}` : `M${x + q} ${y + 1.2}v${u / 2 - 2.4}`)
  const d = h(0, 0) + h(u / 2, u / 2) + v(u / 2, 0) + v(0, u / 2)
  return `<svg width="100%" height="100%" aria-hidden="true"><defs><pattern id="wp${i}" width="${u}" height="${u}" patternUnits="userSpaceOnUse"><path d="${d}" fill="none" stroke="#0E0E0E" stroke-width="${sw}" stroke-opacity="${op}" stroke-linecap="round"/></pattern></defs><rect width="100%" height="100%" fill="#0E0E0E" fill-opacity="${bg}"/><rect width="100%" height="100%" fill="url(#wp${i})"/></svg>`
}


// ---------- 핏(갈래 W, engine/draft/shirt/fits.mjs) ----------
const vb = (svg) => svg.match(/viewBox="([^"]+)"/)?.[1].split(/[ ,]+/).map(Number)
/** 01 셔츠 카드의 플랫: 같은 몸의 핏들을 같은 축척으로(가장 큰 핏의 틀에 맞춤) 그린다 */
export function fitCard(body, fit, opts = {}) {
  const flat = (id) => { const i = shirtFit(body, id).input; return shirtFlatSvg(shirtFlatM(i, i.buttons, i), { view: 'front', ...opts }) }
  const boxes = fitIds(sexOf(body)).map((id) => vb(flat(id))).filter(Boolean)
  const x0 = Math.min(...boxes.map((b) => b[0])), y0 = Math.min(...boxes.map((b) => b[1])), x1 = Math.max(...boxes.map((b) => b[0] + b[2])), y1 = Math.max(...boxes.map((b) => b[1] + b[3]))
  return flat(fit).replace(/viewBox="[^"]+"/, `viewBox="${x0} ${y0} ${x1 - x0} ${y1 - y0}"`)
}
const bodyName = (b) => String(b?.short || '').split(' · ')[0]
/** 버전 이름: '여 178 레귤러 셔츠' */
export const fitLabel = (body, fit) => `${bodyName(body)} ${SHIRT_FITS[sexOf(body)][fit].name} 셔츠`
const PART = { chestEase: '가슴 여유', waistDrop: '허리 줄임', hemEase: '밑단 여유', hemFromChest: '밑단', drop: '어깨 내림', length: '기장', sleeveFromCb: '소매', collarAdd: '칼라' }
/** 고른 핏의 근거 한 줄: 공개 자료 이름 + 가정값 */
export function fitNote(sex, fit) {
  const F = SHIRT_FITS[sex][fit]; if (F.std) return '기준: 표준 레귤러 드레스 셔츠 M'
  const rows = Object.entries(F).filter(([k, v]) => PART[k] && v?.basis)
  const src = [...new Set(rows.filter(([, v]) => v.basis === 'source').flatMap(([, v]) => v.sources))].map((id) => ({ W1: 'Threads', W2: 'SanMar BB18001', W3: 'MUJI', W4: 'IJCST 2020', W5: "Lands' End", W6: '한국 기성복 10개', W7: 'GANT' })[id] || FIT_SOURCES[id]?.short).filter(Boolean)
  const as = rows.filter(([k, v]) => v.basis === 'assumed' && v.value).map(([k]) => PART[k])
  return [src.length ? `공개 자료: ${src.slice(0, 3).join(' · ')}` : 'Simon 기준 추정', as.length ? `[가정] ${as.join(' · ')}` : ''].filter(Boolean).join(' — ')
}
/** 가이드 문장(guide-lines.js는 다른 갈래 소유라 여기 둔다) */
export const fitLines = {
  body: (b, shirt) => shirt ? `${bodyName(b)} 몸 크기의 셔츠로 시작해요. 핏을 골라 보세요.` : `${bodyName(b)} 몸에 입혀 볼게요.`,
  fit: (F) => `${F.name} 핏으로 시작해요. 다음으로 갈까요?`,
  own: '가진 옷을 재서 넣어요. 다음에서 치수를 알려 주세요.',
  ownNote: '가진 옷을 재서 03에서 치수를 넣어요.',
  askBody: (from, to, fit) => `이 셔츠는 ${from ? bodyName(from) : '다른'} 몸 크기예요. ${bodyName(to)} ${fit} 셔츠로 새로 시작할까요?`,
  restart: (to) => `${bodyName(to)}로 새로 시작`,
  keep: '그대로 두기',
  kept: (from) => `${from ? bodyName(from) + ' ' : ''}셔츠를 그대로 두었어요.`,
  restarted: (to, fit) => `${bodyName(to)} ${fit} 셔츠로 새로 시작했어요`,
}
