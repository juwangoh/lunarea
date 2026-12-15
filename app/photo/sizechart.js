// P4 12/14 치수표 글자 읽기(상세페이지에서 복사한 사이즈표 → 사이즈별 치수). 브라우저 · Node 공용, 네트워크 없음.
// 받는 꼴: ① 한 줄에 이름 · 숫자 쌍(`M 총장 71 가슴단면 52`) ② 머리줄 + 사이즈 줄(탭 · 여러 칸 · | · 쉼표) ③ 뒤집힌 표(머리줄 = 사이즈, 줄 = 치수)
//   ④ 칸마다 줄이 바뀐 표 ⑤ `총장: 71cm`처럼 사이즈 없는 한 벌 ⑥ inch(″ · in · 인치, 28 1/2) ⑦ 둘레(가슴둘레 · chest circumference) → 단면으로 반 나눔.
// 원칙: 모르는 이름은 버리지 않고 unknown에 적는다. 가슴이 단면인지 둘레인지 이름으로 못 가르면 값으로 가르고(가정 표시), 그 사이(72~80cm)는 '확인 필요'로 두고 자동으로 쓰지 않는다.

export const SC_NAMES = { length: '총장', chestHalf: '가슴단면', shoulder: '어깨너비', sleeveLength: '소매길이', hemHalf: '밑단단면', waistHalf: '허리단면', cbToCuff: '화장', bicepsHalf: '소매통', sleeveOpeningHalf: '소매단', armhole: '암홀', neckWidth: '목너비', collar: '목둘레' }
export const SC_USED = ['length', 'chestHalf', 'shoulder'] // 사진 축척 · 원근 풀이에 쓰는 치수(cv.js measure의 lengthMm · ref2)
const RANGE = { length: [40, 125], chestHalf: [28, 95], shoulder: [22, 80], sleeveLength: [8, 95], hemHalf: [28, 100], waistHalf: [25, 95], cbToCuff: [30, 100], bicepsHalf: [10, 40], sleeveOpeningHalf: [5, 35], armhole: [12, 45], neckWidth: [10, 30], collar: [30, 52] }

// 이름 사전: [키, 종류(half · circ · any · len), 정규식]. 위에서부터 먼저 맞는 것을 쓴다(긴 이름 먼저)
const LABELS = [
  ['chestHalf', 'circ', /^(가슴둘레|가슴\s*전체\s*둘레|흉위|chest\s*(circumference|girth|around)|bust(\s*(circumference|girth))?|胸囲)$/],
  ['chestHalf', 'half', /^(가슴\s*단면|가슴\s*너비|가슴\s*폭|가슴\s*넓이|품|단면|몸통\s*너비|(1\/2|half|½)\s*chest|chest\s*(width|half|flat)|pit\s*(to|2|-)\s*pit|p2p|ptp|body\s*width|width|身幅)$/],
  ['chestHalf', 'any', /^(가슴|chest)$/],
  ['hemHalf', 'circ', /^(밑단\s*둘레|hem\s*(circumference|girth)|sweep)$/],
  ['hemHalf', 'half', /^(밑단\s*단면|밑단\s*너비|밑단\s*폭|밑단|hem(\s*width)?|bottom(\s*width)?|裾幅)$/],
  ['waistHalf', 'circ', /^(허리\s*둘레|waist\s*(circumference|girth))$/],
  ['waistHalf', 'half', /^(허리\s*단면|허리\s*너비|허리|waist(\s*width)?)$/],
  ['sleeveOpeningHalf', 'half', /^(소매\s*단|소매\s*밑단|소매\s*부리|소매\s*끝|cuff(\s*(width|opening))?|sleeve\s*opening|袖口)$/],
  ['bicepsHalf', 'half', /^(소매\s*통|소매\s*단면|소매\s*너비|팔\s*통|biceps?|upper\s*arm|sleeve\s*width)$/],
  ['cbToCuff', 'len', /^(화장|center\s*back\s*(to\s*)?(sleeve|cuff)|cb\s*sleeve|裄丈)$/],
  ['sleeveLength', 'len', /^(소매\s*길이|소매\s*기장|소매\s*장|소매|팔\s*길이|팔\s*기장|sleeve(\s*length)?|袖丈)$/],
  ['shoulder', 'len', /^(어깨\s*너비|어깨\s*단면|어깨\s*넓이|어깨\s*폭|어깨|shoulders?(\s*(width|to\s*shoulder))?|across\s*shoulders?|肩幅)$/],
  ['armhole', 'len', /^(암홀|진동|arm\s*hole|armhole)$/],
  ['collar', 'len', /^(목\s*둘레|깃\s*둘레|칼라|collar(\s*size)?|neck(\s*(size|circumference|girth))?|首回り)$/],
  ['neckWidth', 'len', /^(목\s*너비|넥\s*너비|넥|neck\s*width|neck\s*opening)$/],
  ['length', 'len', /^(총\s*장|총\s*기장|기장|전체\s*길이|옷\s*길이|길이|상의\s*총장|(body|total|back|full|center\s*back|front)?\s*length|着丈)$/],
]
const SIZE_WORD = /^(사이즈|size|sizes|치수|호칭|구분|항목|サイズ)$/i
const SIZE_RE = /^((x{0,4}s|x{0,4}l|m|[2-6]xl|[2-4]xs|free|f|os|one\s*size|원\s*사이즈|프리)(\s*[(/]\s*\d{2,3}\s*\)?)?|\d{2,3}\s*\(\s*(x{0,4}s|x{0,4}l|m|[2-6]xl)\s*\))$/i
const JUNK = /(모델|model|착용|kg|키\s*\d|신장|오차|측정|방법|참고|다를\s*수|상이|단위|unit|measured|may\s*(differ|vary)|tolerance|배송|교환|세탁)/i
const NUM = /^[-+]?(\d+(?:[.,]\d+)?)(?:\s+(\d+)\s*\/\s*(\d+))?\s*(?:[~\-–]\s*(\d+(?:[.,]\d+)?))?\s*(cm|㎝|센티|mm|inch(?:es)?|in|인치|″|”|")?\.?(?:\s*\(?\s*±?\s*\d+(?:[.,]\d+)?\s*(?:cm|inch|in|″|")?\s*\)?)?$/i

const norm = (s) => String(s ?? '').normalize('NFKC').replace(/[  -​　]/g, ' ').replace(/[“”″]/g, '"').replace(/[（]/g, '(').replace(/[）]/g, ')')
const clean = (s) => s.replace(/\(\s*(cm|㎝|inch(es)?|in|인치|단위[^)]*)\s*\)/gi, ' ').replace(/[*:：·•]+$/g, '').replace(/^[*·•\-–]+\s*/g, '').replace(/\s+/g, ' ').trim()
function label(cell) { const t0 = clean(cell).toLowerCase(); if (!t0) return null; const t1 = t0.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim() // 'Chest (circumference)' → 'chest circumference'
  for (const t of t1 === t0 ? [t0] : [t0, t1]) for (const [key, kind, re] of LABELS) if (re.test(t)) return { key, kind, raw: clean(cell) }; return null }
function number(cell) { const t = cell.trim().replace(/^\(|\)$/g, ''); const m = NUM.exec(t); if (!m) return null
  let v = parseFloat(m[1].replace(',', '.')); if (m[2]) v += Number(m[2]) / Number(m[3]); if (m[4]) v = (v + parseFloat(m[4].replace(',', '.'))) / 2
  const u = (m[5] || '').toLowerCase(); return { v, unit: !u ? null : /^(cm|㎝|센티)$/.test(u) ? 'cm' : u === 'mm' ? 'mm' : 'inch' } }
const isSize = (cell) => SIZE_RE.test(cell.trim())
const sizeName = (cell) => { const t = cell.trim().toUpperCase().replace(/\s+/g, ''); const m = /^(\d{2,3})\(([A-Z0-9]+)\)$/.exec(t); return m ? `${m[2]}(${m[1]})` : t.replace(/^(FREE|OS|ONESIZE|원사이즈|프리)$/, 'F') }

// 한 줄 → 칸. 탭 · | 가 있으면 그것으로, 없으면 빈칸으로 자른 뒤 여러 낱말 이름(pit to pit · 28 1/2 · 71 cm)을 다시 붙인다
function cells(line) {
  let ln = line.replace(/\s*[:：=]\s*/g, ' ').trim()
  if (/[\t|]/.test(line)) return line.split(/\t|\|/).map((c) => c.replace(/\s*[:：=]\s*$/, '').trim()).filter((c, i, a) => c || (i > 0 && i < a.length - 1)).map((c) => c || '')
  if (/ {2,}/.test(ln) && ln.split(/ {2,}/).length >= 3) return ln.split(/ {2,}/).map((c) => c.trim())
  ln = ln.replace(/\s*[,;/]\s*(?=\D)/g, ' ').replace(/(\d)\s*[,;]\s+/g, '$1 ')
  const w = ln.split(/\s+/).filter(Boolean), out = []
  for (let i = 0; i < w.length;) { let hit = 0
    for (let n = Math.min(4, w.length - i); n >= 2 && !hit; n--) { const j = w.slice(i, i + n).join(' '); if (label(j) || (number(j) && !isSize(w[i + 1] || '') && (/\//.test(j) || /^(cm|㎝|mm|inch(es)?|in|인치)\.?$/i.test(w[i + n - 1])))) { out.push(j); hit = n } }
    if (!hit) { out.push(w[i]); hit = 1 } i += hit }
  return out
}
const kindOf = (c) => (c === '' ? 'empty' : SIZE_WORD.test(clean(c)) ? 'sizeword' : label(c) ? 'label' : number(c) ? 'num' : isSize(c) ? 'size' : 'text')

/** @returns { ok, sizes:[{ label, v:{key:cm}, raw:{key:원래 숫자} }], unit:'cm'|'inch', unitAssumed, chest:'half'|'circ'|'circ?'|'half?'|'ambiguous'|null, columns:[{raw,key}], unknown:[이름], dropped:[{size,key,value}], notes:[글], error } */
export function parseSizeChart(text) {
  const T = norm(text), lines = T.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (!lines.length) return { ok: false, error: '치수표 글자가 비어 있어요.', sizes: [], unknown: [], notes: [] }
  // 쉼표로 나눈 표(CSV): 탭 · | 가 없고 쉼표가 둘 이상인 줄이 절반을 넘으면 모든 줄을 쉼표로 자른다(이때 소수점 쉼표는 없다고 본다)
  const csv = !/[\t|]/.test(T) && lines.filter((l) => (l.match(/,/g) || []).length >= 2).length >= Math.max(2, lines.length / 2)
  const split = csv ? (l) => l.split(',').map((c) => c.replace(/^\s*"|"\s*$/g, '').trim()) : cells
  let rows = lines.filter((l) => !JUNK.test(l) || /\t/.test(l) || (l.match(/\d+/g) || []).length >= 4 && !/(모델|model|kg)/i.test(l)).map(split).filter((r) => r.length)
  // 칸마다 줄이 바뀐 표: 한 칸짜리 줄이 대부분이면 한 줄로 이어 붙인 뒤 '이름 뒤에 숫자가 오는 곳'에서 줄을 다시 나눈다
  if (rows.length >= 6 && rows.filter((r) => r.length === 1).length >= 0.7 * rows.length) { const flat = rows.flat(), K = flat.map(kindOf), re = []; let cur = []
    for (let i = 0; i < flat.length; i++) { const nonNum = K[i] !== 'num', nextNum = K[i + 1] === 'num'
      if (nonNum && cur.some((_, j) => kindOf(cur[j]) === 'num')) { re.push(cur); cur = [] }
      if (nonNum && nextNum && cur.length) { re.push(cur); cur = [] }
      cur.push(flat[i]) }
    if (cur.length) re.push(cur); rows = re }
  const unknown = new Set(), notes = [], acc = new Map(), kinds = {}, colRaw = {}
  const put = (size, lab, n) => { if (!acc.has(size)) acc.set(size, {}); const o = acc.get(size); if (o[lab.key] == null) { o[lab.key] = n; kinds[lab.key] = kinds[lab.key] === 'circ' || lab.kind === 'circ' ? 'circ' : kinds[lab.key] === 'half' || lab.kind === 'half' ? 'half' : lab.kind; colRaw[lab.key] ||= lab.raw } }
  let head = null, sizesHead = null, auto = 0
  for (const r of rows) { const K = r.map(kindOf), nNum = K.filter((k) => k === 'num').length, nLab = K.filter((k) => k === 'label').length, nSize = K.filter((k) => k === 'size').length, lead = K[0]
    // 머리줄(치수 이름들)
    if (!nNum && nLab >= 2 || (!nNum && nLab === 1 && lead === 'sizeword')) { head = r.slice(lead === 'sizeword' || lead === 'empty' || (lead === 'text' && r.length > nLab + 0 && !label(r[0]) && K.slice(1).every((k) => k === 'label' || k === 'text')) ? 1 : 0).map((c) => label(c) || { key: null, raw: clean(c) }); if (lead === 'text' && label(r[0]) == null && head.length === r.length) head = head.slice(0); for (const h of head) if (!h.key && h.raw) unknown.add(h.raw); sizesHead = null; continue }
    // 머리줄(사이즈들): 뒤집힌 표
    if ((nSize >= 2 && !nLab && nNum === 0) || (lead === 'sizeword' && r.length >= 3 && K.slice(1).every((k) => k === 'size' || k === 'num'))) { sizesHead = r.slice(lead === 'sizeword' || lead === 'empty' ? 1 : 0).map(sizeName); head = null; continue }
    if (!nNum) { if (nLab === 0 && r.length <= 3 && K.every((k) => k === 'text')) continue; if (nLab === 1 && r.length === 1) { head = null } continue }
    // 뒤집힌 표의 줄: 이름 + 사이즈 수만큼 숫자
    if (sizesHead && (lead === 'label' || lead === 'text') && nNum >= 1 && nLab <= 1) { const lab = label(r[0]), nums = r.slice(1).filter((c) => number(c)).map(number)
      if (!lab) { unknown.add(clean(r[0])); continue }
      nums.slice(0, sizesHead.length).forEach((n, i) => put(sizesHead[i], lab, n)); continue }
    // 머리줄 아래 사이즈 줄: 사이즈 + 숫자들(사이즈 이름이 숫자일 수도 있다: 95 · 100 · 105)
    if (head && nLab === 0) { const nums = r.map((c, i) => ({ c, i, n: number(c) })), first = r[0]; let size, vals
      if (lead === 'size' || lead === 'text') { size = lead === 'size' ? sizeName(first) : clean(first).toUpperCase(); vals = nums.slice(1).filter((x) => x.n || x.c === '').map((x) => x.n) }
      else if (nNum === head.length + 1) { size = String(number(first).v); vals = nums.slice(1).map((x) => x.n) }
      else { size = `#${++auto}`; vals = nums.map((x) => x.n) }
      head.forEach((h, i) => { if (h.key && vals[i]) put(size, h, vals[i]) }); continue }
    // 한 줄에 이름 · 숫자 쌍
    if (nLab >= 1) { let size = null, lab = null, any = false; const multi = nLab === 1 && nNum >= 2 && !sizesHead
      if (multi && (lead === 'label')) { const l0 = label(r[0]); r.slice(1).filter((c) => number(c)).forEach((c, i) => put(`#${i + 1}`, l0, number(c))); auto = Math.max(auto, nNum); continue } // 사이즈 머리줄 없는 뒤집힌 표
      for (let i = 0; i < r.length; i++) { const k = K[i]
        if (k === 'size' && !lab && size == null && !any) size = sizeName(r[i])
        else if (k === 'label') lab = label(r[i])
        else if (k === 'num' && lab) { put(size ?? '·', lab, number(r[i])); lab = null; any = true }
        else if (k === 'text' && K[i + 1] === 'num' && !lab) { unknown.add(clean(r[i])); i++ } }
      continue }
    if (nNum >= 2 && lead === 'text' && sizesHead == null && head == null) continue
  }
  // '·'(사이즈 없이 적힌 한 벌)는 다른 사이즈가 없을 때만 한 벌로 본다
  if (acc.has('·') && acc.size > 1) { const lone = acc.get('·'); acc.delete('·'); for (const [, o] of acc) for (const k of Object.keys(lone)) o[k] ??= lone[k] }
  if (!acc.size) return { ok: false, error: '치수표로 읽지 못했어요. 사이즈와 숫자가 있는 표를 그대로 복사해 붙여 주세요.', sizes: [], unknown: [...unknown], notes }
  // 단위: 적힌 단위 → 없으면 값으로(총장이 45 미만이면 inch로 본다)
  const all = [...acc.values()], lens = all.map((o) => o.length?.v).filter((v) => v != null), units = all.flatMap((o) => Object.values(o).map((n) => n.unit)).filter(Boolean)
  const txtInch = /(inch|인치|\bin\b|")/i.test(T), txtCm = /(cm|㎝|센티)/i.test(T)
  let unit = units.includes('inch') && !units.includes('cm') ? 'inch' : units.includes('cm') ? 'cm' : txtInch && !txtCm ? 'inch' : 'cm', unitAssumed = false
  const med = (a) => [...a].sort((x, y) => x - y)[a.length >> 1]
  if (lens.length && !units.length) { const m = med(lens); if (m < 45 && unit === 'cm') { unit = 'inch'; unitAssumed = !txtInch } else if (m >= 45 && unit === 'inch') { unit = 'cm'; unitAssumed = true } }
  else if (!lens.length && !units.length && !txtInch && !txtCm) { const ch = all.map((o) => o.chestHalf?.v).filter((v) => v != null); if (ch.length && med(ch) < 27) { unit = 'inch'; unitAssumed = true } }
  const toCm = (n) => (n.unit === 'mm' ? n.v / 10 : (n.unit ? n.unit === 'inch' : unit === 'inch') ? n.v * 2.54 : n.v)
  // 단면 / 둘레: 이름 → 값
  const halfKind = {}; let chest = null
  for (const key of ['chestHalf', 'hemHalf', 'waistHalf']) { const vs = all.map((o) => (o[key] ? toCm(o[key]) : null)).filter((v) => v != null); if (!vs.length) continue
    // 이름과 값이 엇갈리면(가슴둘레 52 · 가슴단면 104) 어느 쪽인지 가를 수 없다 → 'ambiguous'로 두고 자동으로 쓰지 않는다
    const m = med(vs), k = kinds[key]; halfKind[key] = k === 'circ' ? (m <= 72 ? 'ambiguous' : 'circ') : k === 'half' ? (m > 84 ? 'ambiguous' : 'half') : m >= 80 ? 'circ?' : m <= 72 ? 'half?' : 'ambiguous' }
  chest = halfKind.chestHalf ?? null
  { const sl = all.map((o) => (o.sleeveLength ? toCm(o.sleeveLength) : null)).filter((v) => v != null) // 셔츠 표의 'Sleeve 34(inch)'는 소매길이가 아니라 뒷중심 → 소매 끝(화장)이다
    if (sl.length && med(sl) >= 72 && !all.some((o) => o.cbToCuff)) { for (const o of all) if (o.sleeveLength) { o.cbToCuff = o.sleeveLength; delete o.sleeveLength } colRaw.cbToCuff = colRaw.sleeveLength; notes.push(`'${colRaw.sleeveLength}' 값이 길어 소매길이가 아니라 화장(뒷중심 → 소매 끝)으로 봤어요.`) } }
  const dropped = [], sizes = []
  for (const [lab, o] of acc) { const v = {}, raw = {}
    for (const [key, n] of Object.entries(o)) { let c = toCm(n); const hk = halfKind[key]; if (hk === 'circ' || hk === 'circ?') c /= 2
      raw[key] = n.v; const [lo, hi] = RANGE[key] || [0, 1e9]
      if (!(c >= lo && c <= hi)) { dropped.push({ size: lab, key, value: n.v }); continue }
      v[key] = Math.round(c * 10) / 10 }
    if (Object.keys(v).length) sizes.push({ label: lab === '·' ? '단일' : lab, v, raw }) }
  if (!sizes.length) return { ok: false, error: '숫자가 옷 치수 범위를 벗어나 읽지 못했어요. 단위(cm · inch)를 확인해 주세요.', sizes: [], unknown: [...unknown], notes, dropped }
  if (unit === 'inch') notes.push(unitAssumed ? '단위가 적혀 있지 않아 값 크기로 inch로 봤어요. cm로 바꿔 넣었습니다.' : 'inch를 cm로 바꿔 넣었어요.')
  if (chest === 'circ') notes.push('가슴둘레를 반으로 나눠 가슴단면으로 넣었어요.')
  if (chest === 'circ?') notes.push('가슴 값이 둘레 크기라 반으로 나눠 가슴단면으로 넣었어요. 단면이 맞다면 고쳐 주세요.')
  if (chest === 'ambiguous') notes.push(kinds.chestHalf === 'circ' || kinds.chestHalf === 'half' ? `'${colRaw.chestHalf}' 이름과 값의 크기가 맞지 않아(단면인지 둘레인지 모름) 넣지 않았어요. 단면 값을 직접 넣어 주세요.` : '가슴 값이 단면인지 둘레인지 가를 수 없어 넣지 않았어요. 단면 값을 직접 넣어 주세요.')
  if (dropped.length) notes.push(`범위를 벗어난 값 ${dropped.length}개는 뺐어요.`)
  const keys = [...new Set(sizes.flatMap((s) => Object.keys(s.v)))]
  return { ok: true, sizes, unit, unitAssumed, chest, halfKind, columns: keys.map((key) => ({ key, raw: colRaw[key] })), unknown: [...unknown], dropped, notes }
}

/** 고른 사이즈의 치수에서 화면에 채울 값(총장 · 가슴단면 · 어깨너비)과 쓰지 않는 값을 가른다 */
export function chartFill(chart, sizeLabel) {
  if (!chart?.ok) return null
  const want = String(sizeLabel || '').toUpperCase(), s = chart.sizes.find((x) => x.label === want) || chart.sizes.find((x) => x.label.replace(/\(.*\)/, '') === want) || chart.sizes.find((x) => x.label.includes(`(${want})`)) || (chart.sizes.length === 1 ? chart.sizes[0] : null)
  if (!s) return null
  const used = {}, unused = {}
  for (const [k, v] of Object.entries(s.v)) { if (SC_USED.includes(k) && chart.halfKind?.[k] !== 'ambiguous') used[k] = v; else unused[k] = v }
  return { size: s.label, used, unused }
}
