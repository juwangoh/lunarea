// 셔츠 검증 리포트(docs/shirt-v1.md 5절 V1~V16)를 엔진 v2 검증 틀(G·D·B·N·X·P, docs/engine-v2-accuracy.md 2절)에 넣는다.
// 티셔츠 리포트와 같은 형식(verify-1)·같은 check 필드(id·value·limits·status·basis·sources·meaning·fix·fixKind). 각 check에 rule(V번호)을 붙인다.
import { guardReport, safeValidate } from './safe.mjs'
import { geometryChecks, specDevs, cornerSa, WOVEN_EASE } from './geometry.mjs'
import { measureShirtPom, SHIRT_POM } from './pom-shirt.mjs'
import { printChecks } from './print.mjs'
import { mk, absLim } from './check.mjs'
import { armGirthAt } from '../edit/limits.mjs'
import { requestLim } from './pom.mjs'
import { edgeLen, findEdge, refLen } from './measure.mjs'
import { FIXED } from '../draft/shirt/options.mjs'
import { SOURCES, sourceList } from './sources.mjs'
import { SHIRT_TOL, isShirtSizeM, shirtRefRange, SHIRT_SOURCES, simonCapShiftMm } from './ref-shirts.mjs'
import { sampleEdges, seamAllowanceOutline, saOfEdge } from '../draft/sa.mjs'
import { segIndex } from './geometry.mjs'
for (const [k, v] of Object.entries(SHIRT_SOURCES)) if (!SOURCES[k]) SOURCES[k] = v // 셔츠 출처를 레지스트리에 더한다(공용 sources.mjs는 그대로)

export const SHIRT_PROFILE = {
  corners: [
    { id: 'neckShoulder', parts: [['frontR', 'neck', 'shoulder'], ['yoke', 'neckR', 'shoulderR']] },
    { id: 'shoulderArmhole', parts: [['frontR', 'shoulder', 'armhole'], ['yoke', 'shoulderR', 'armholeR']] },
    { id: 'underarm', parts: [['frontR', 'armhole', 'side'], ['back', 'armholeR', 'sideR']] },
    { id: 'sideHem', parts: [['frontR', 'side', 'hem'], ['back', 'sideR', 'hem']] },
    { id: 'sleeveCuff', parts: [['sleeveR', 'sideB', 'hem'], ['sleeveR', 'hem', 'sideF']] },
    { id: 'sleeveUnderarm', parts: [['sleeveR', 'sideF', 'capF'], ['sleeveR', 'capB', 'sideB']] }, // 12/2 갈래 X: 소매산 끝 트루잉과 함께 추가(티셔츠 verify/index.mjs와 같은 모서리). 전에는 G가 안 보던 곳(V1만 203.6° 실패)
  ],
  folds: [{ id: 'cb', piece: 'yoke', a: 'neckL', b: 'neckR' }, { id: 'capTop', piece: 'sleeveR', a: 'capF', b: 'capB' }],
  symmetric: ['back', 'yoke', 'collarStand', 'collar'].filter(Boolean),
  mirrors: [['sleeveR', 'sleeveL']],
  capEase: WOVEN_EASE, // 12/3 E: 우븐 소매산 이즈
  saPieces: [], // 셔츠 시접(통솔 1.5배 등 변별 폭)은 shirtSeamAllowance()가 본다
}
const SA_PIECES = ['frontR', 'frontL', 'back', 'yoke', 'sleeveR', 'cuffR', 'collarStand', 'collar']
const GROUPS = [['G', '봉제 기하'], ['D', '치수'], ['B', '몸'], ['N', '넥·칼라'], ['X', '교차'], ['P', '출력·실물']]
const RULE = { G1: 'V1', G2: 'V8·V9·V10', G3: 'V6', G8: 'V7' }

export const verifyShirt = (garment, opts = {}) => guardReport(garment, opts, verifyShirt0)
function verifyShirt0(garment, opts = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0
  const validation = opts.validation || safeValidate(garment)
  const pm = measureShirtPom(garment)
  const vc = Object.fromEntries(validation.checks.map((c) => [c.id, c]))
  const G = geometryChecks(garment, validation, SHIRT_PROFILE).map((c) => {
    // 스탠드·깃은 좌우 끝 연장이 비대칭(단춧구멍 쪽 15 · 단추 쪽 9.4mm, Simon 그대로)이라 G5 대칭은 정보로
    if (/^G5\.symmetry\.(collarStand)$/.test(c.id)) return { ...c, status: 'info', limits: null, note: '스탠드 양 끝 연장은 덧단 폭에 따라 비대칭(Simon collarstand.mjs)' }
    if (c.id === 'G4.corner.sleeveCuff') return { ...c, basis: 'assumed', note: '소매단은 커프에 플리트로 모아 단다. 끝만 옆선에 직각(트루잉)' }
    return { ...c, rule: RULE[c.id.split('.')[0]] }
  })
  G.push(...shirtSeamAllowance(garment), ...shirtGeometry(garment, pm))
  const D = shirtDimensions(garment, pm)
  const B = shirtBody(garment, pm, opts.body)
  const N = shirtCollar(garment, pm)
  const X = shirtCross(garment, pm, vc)
  const P = [...printChecks(garment, opts.physical || {}), ...shirtPhysical(garment, pm, opts.physical?.measured, opts.body)]
  const checks = { G, D, B, N, X, P }
  const groups = GROUPS.map(([id, name]) => ({ id, name, checks: checks[id] }))
  const all = groups.flatMap((g) => g.checks)
  const summary = { total: all.length, pass: 0, warn: 0, fail: 0, info: 0 }
  for (const c of all) summary[c.status]++
  const failed = all.filter((c) => c.status === 'fail')
  return {
    version: 'verify-1', at: new Date().toISOString(), item: 'shirt', bodyId: opts.body?.id || garment.bodyId || null,
    summary, line: `검증 ${summary.total - summary.info} / 통과 ${summary.pass} · 경고 ${summary.warn} · 실패 ${summary.fail}${failed.length ? ` · 실패: ${failed.slice(0, 3).map((c) => c.name.split(':')[0]).join(', ')}` : ''}`,
    groups, pom: Object.fromEntries(Object.entries(pm).filter(([k]) => k[0] !== '_').map(([k, v]) => [k, v == null ? v : Math.round(v * 10) / 10])),
    sources: sourceList(all.flatMap((c) => c.sources || [])),
    ms: typeof performance !== 'undefined' ? Math.round((performance.now() - t0) * 100) / 100 : null,
  }
}

// ---- G 추가: V9 요크↔뒤판, V11 커프↔소매단, V12 뒤 노치↔요크선, V15 단추 ----
// 12/3 E: derived 선언값 대신 최종 도면(윤곽·인쇄 표시)에서 다시 잰다
export function measureMarks(g, pm) {
  const P = (id) => g.pieces.find((p) => p.id === id), E = (id) => { const q = findEdge(g, id); return q ? edgeLen(q.p, q.e) : NaN }
  const fR = P('frontR'), fL = P('frontL'), bt = fR?.marks?.buttons || [], bh = fL?.marks?.buttonholes || []
  const ys = bt.map((b) => b.y).sort((a, b) => a - b), hs = bh.map((b) => b.y).sort((a, b) => a - b), gaps = ys.slice(1).map((y, i) => y - ys[i])
  // 밑단·밴드 아래 높이는 앞판 윤곽에서(앞중심 x=0의 위·아래)
  const cfTop = pm.cfNeckY, cfBot = pm.cfHemY
  // 커프 플리트: 표시선 3줄이 플리트 하나. 폭 = 바깥 두 줄 사이 거리(적힌 width가 아니라 자리)
  const pl = [...(P('sleeveR')?.marks?.pleats || [])].map((q) => q).sort((a, b) => a.at.x - b.at.x), sets = []
  for (let i = 0; i + 2 < pl.length; i += 3) sets.push({ drawn: pl[i + 2].at.x - pl[i].at.x, said: pl[i].width })
  const holes = g.pieces.flatMap((p) => (p.marks?.buttonholes || []).map((h) => ({ piece: p.id, len: h.len })))
  const pair = bt.map((b) => { const h = bh.reduce((m, x) => (!m || Math.abs(x.y - b.y) < Math.abs(m.y - b.y) ? x : m), null); return h ? { dy: h.y - b.y, dx: h.x + b.x, len: h.len, angle: h.angle } : null })
  const st = P('collarStand')?.marks || {}, cu = P('cuffR')?.marks || {}
  return { n: bt.length, nh: bh.length, first: ys.length ? ys[0] - cfTop : null, gaps, lastToHem: ys.length ? cfBot - ys.at(-1) : null, plk: cfBot - cfTop, pair, holes, hs,
    cuffLen: pm.cuffLength, sleeveHem: E('sleeveR.hem'), pleatDrawn: sets.reduce((t, s) => t + s.drawn, 0), pleatSaid: sets.reduce((t, s) => t + s.said, 0), pleatN: pl.length,
    backPleat: (P('back')?.marks?.pleats || []).reduce((t, q) => t + q.width, 0), yokeBack: E('back.top') - E('yoke.bottom'),
    notchBack: (() => { const q = findEdge(g, 'sleeveR.capB'), k = q?.e.notches?.[0]?.atMm; return k == null ? NaN : edgeLen(q.p, q.e) - k - E('back.armholeR') })(),
    neck: 2 * (refLen(g, ['frontR.neck', 'frontL.neck', 'yoke.neckR', 'yoke.neckL']) / 2), collarAttach: E('collar.attach'), standTop: E('collarStand.top'),
    standBtn: (st.buttons || []).length, standHole: (st.buttonholes || []).length, cuffBtn: (cu.buttons || []).length, cuffHole: (cu.buttonholes || []).length }
}
function shirtGeometry(g, pm) {
  const out = [], d = g.derived || {}, M = measureMarks(g, pm), dia = Math.round(FIXED.buttonLigne * FIXED.ligneMm * 10) / 10, want = g.input.mm.buttons ?? g.options?.buttons
  out.push(mk({ id: 'G2.seam.yokeBack', rule: 'V9', name: M.backPleat ? '뒤판 윗변 − 요크 아래 변 = 박스 플리트 4f' : '요크 아래 변 ↔ 뒤판 윗변 짝 길이', value: M.yokeBack - M.backPleat, unit: 'mm',
    expect: M.backPleat ? `${M.backPleat.toFixed(1)} ± 1mm` : '±1mm', limits: absLim(1, 2), sources: ['S17'], meaning: '요크에 뒤판을 끼워 박으면 한쪽이 남는다', fix: '요크선·박스 플리트 규칙(엔진)', fixKind: 'engine' }))
  const v11 = M.cuffLen - (M.sleeveHem - M.pleatDrawn)
  out.push(mk({ id: 'G9.cuff', rule: 'V11', name: '커프 길이 − (소매단 − 플리트 분량)', value: v11, limits: { pass: [0, 10], warn: [-2, 14] }, sources: ['S17'],
    meaning: v11 < 0 ? '소매단이 커프보다 넓어 플리트로 다 모이지 않는다' : '커프가 소매단보다 길어 소매단이 당긴다', fix: v11 < 0 ? `커프 둘레를 ${((-v11 / 1.15 + 5) / 10).toFixed(1)}cm 늘리세요.` : v11 > 10 ? `커프 둘레를 ${((v11 - 5) / 11.5).toFixed(1)}cm 줄이세요.` : '커프 둘레를 조정', fixKind: 'user', note: 'Simon designer-m 5.1mm' }))
  if (M.pleatN) out.push(mk({ id: 'G9.cuffPleat', name: '소매단 플리트: 표시 자리 ↔ 적힌 폭', value: M.pleatDrawn - M.pleatSaid, limits: absLim(1, 2), sources: ['S3'], meaning: '표시선 자리와 적힌 플리트 폭이 달라 커프에 맞게 접히지 않는다', fix: '플리트 표시를 다시 놓는다', fixKind: 'engine' }))
  out.push(mk({ id: 'G7.notch.back', rule: 'V12', name: '소매 뒤 노치 ●● ↔ 요크선 위치', value: M.notchBack, limits: { pass: [-3, 3], warn: [-5, 5] }, sources: ['S17'],
    meaning: '뒤 노치를 맞추면 요크 솔기가 소매 노치와 어긋난다', fix: '소매 뒤 노치 = 겨드랑이 → 요크 분리점 길이(엔진)', fixKind: 'engine' }))
  // V15 단추(12/2 갈래 X): 첫 단추 밴드 아래 73mm ±25(옵션 범위), 간격 79~89mm [S25 = detail-01 S9]. 간격은 제한 전 계산값(raw)으로 판정해 기장에 안 맞으면 단추 수를 제안한다
  out.push(mk({ id: 'G9.buttons.first', rule: 'V15', name: '첫 덧단 단추 ↔ 칼라 밴드', value: M.first, limits: { pass: [48, 98], warn: [30, 120] }, basis: 'practice', sources: ['S25'],
    meaning: '첫 단추가 밴드에서 너무 멀거나 가까워 앞목이 벌어지거나 답답하다', fix: '첫 단추 위치(73mm 기본)', fixKind: 'engine' }))
  const sug = d.buttonSuggest ? `단추 ${d.buttonSuggest}개로` : '기장을 바꾼다'
  out.push(mk({ id: 'G9.buttons.spacing', rule: 'V15', name: '앞 단추 간격(기장 ÷ 단추 수)', value: M.n > 1 ? (M.plk - FIXED.firstButtonFromBandMm - FIXED.lastButtonToHemMm) / (M.n - 1) : null, limits: { pass: [79, 89], warn: [0, Infinity] }, basis: 'practice', sources: ['S25'],
    expect: '79~89mm', meaning: d.buttonSpacingClamped ? `이 기장·단추 수로는 간격이 ${(d.buttonSpacingRawMm / 10).toFixed(1)}cm라 ${(d.buttonSpacingMm / 10).toFixed(1)}cm로 맞췄고 마지막 단추 ↔ 밑단이 ${(d.lastButtonToHemMm / 10).toFixed(1)}cm가 된다` : '단추 간격이 공개 사례(79·83·89mm) 범위다',
    fix: d.buttonSpacingClamped ? sug : '단추 수를 바꾼다', fixKind: 'user' }))
  out.push(mk({ id: 'G9.buttons.lastToHem', rule: 'V15', name: '마지막 단추 ↔ 밑단', value: M.lastToHem, limits: { pass: [80, Infinity], warn: [dia / 2, Infinity] }, basis: M.lastToHem < dia / 2 ? 'practice' : 'assumed', sources: ['S17'], // 밑단 밖 단추는 기하 실패라 [가정](경고 상한)을 두지 않는다
    meaning: M.lastToHem < dia / 2 ? '마지막 단추가 밑단 밖으로 나간다(기하 실패: 단추 반지름보다 가깝다)' : '마지막 단추가 밑단에 너무 가까워 넣어 입을 때 걸린다', fix: '단추 수를 줄이거나 기장을 늘린다', fixKind: 'user', note: '기본 여유 83mm(detail-01 S26 Kohl\'s 사례, 발췌 확인 · 12/2 사용자 결정)' }))
  // 구멍: 도면에 표시된 모든 구멍 중 가장 벗어난 것
  const hole = M.holes.reduce((m, h) => (!m || Math.abs(h.len - dia - 3) > Math.abs(m.len - dia - 3) ? h : m), null)
  const cnt = [M.n === want && M.nh === want, M.standBtn === 1 && M.standHole === 1, M.cuffBtn >= 1 && M.cuffHole >= 1]
  out.push(mk({ id: 'G9.buttons.count', rule: 'V15', name: '단추·단춧구멍 수', value: cnt.filter((x) => !x).length, unit: '곳', expect: `앞 ${want} · 스탠드 1 · 커프 1 이상`, limits: { pass: [0, 0], warn: [0, 0] }, sources: ['S17'],
    meaning: `앞 단추 ${M.n}개 · 구멍 ${M.nh}개(요청 ${want}개), 스탠드 단추 ${M.standBtn} · 구멍 ${M.standHole}, 커프 단추 ${M.cuffBtn} · 구멍 ${M.cuffHole}`, fix: '단추와 구멍 표시를 같은 수로', fixKind: 'engine' }))
  // 자리: 단추 중심이 짝 구멍 길이 밖이면 잠글 수 없다(기하). 구멍 안의 어긋남 허용값은 공개 근거가 없어 1mm 넘으면 경고 [근거 없음]
  const off = M.pair.map((q) => (q ? (q.angle === 90 ? [Math.abs(q.dy), q.len / 2, Math.abs(q.dx)] : [Math.abs(q.dx), q.len / 2, Math.abs(q.dy)]) : [Infinity, 0, Infinity]))
  const bad = off.filter(([a, h, b]) => a > h || b > h), wst = Math.max(0, ...off.map(([a, , b]) => Math.max(a, b)))
  out.push({ ...mk({ id: 'G9.buttons.pair', rule: 'V15', name: '단추 자리 ↔ 단춧구멍 자리', value: Number.isFinite(wst) ? wst : 999, expect: '≤ 1mm', limits: { pass: [0, 1], warn: [0, Infinity] }, basis: 'assumed', sources: [], note: '[근거 없음] 1mm · 구멍 밖 = 기하',
    meaning: bad.length ? `단추 ${bad.length}개가 짝 구멍 밖에 있어 잠글 수 없다` : `단추와 구멍이 ${wst.toFixed(1)}mm 어긋나 앞단이 울거나 밑단 높이가 달라진다`, fix: '단추와 구멍을 같은 높이에', fixKind: 'engine' }), ...(bad.length ? { status: 'fail', basis: 'source' } : {}) })
  // 간격 고르기(도면에서 잰 간격의 최대 − 최소): 공개 허용값 없음
  if (M.gaps.length) out.push(mk({ id: 'G9.buttons.even', rule: 'V15', name: '단추 간격이 고른가', value: Math.max(...M.gaps) - Math.min(...M.gaps), expect: '≤ 1mm', limits: { pass: [0, 1], warn: [0, Infinity] }, basis: 'assumed', sources: [], note: '[근거 없음]', meaning: '단추 간격이 고르지 않다', fix: '간격을 같게', fixKind: 'engine' }))
  out.push(mk({ id: 'G9.buttons.hole', rule: 'V15', name: '단춧구멍 − 단추 지름', value: hole ? hole.len - dia : null, limits: { pass: [2, 4], warn: [1, 6] }, basis: 'practice', sources: ['S26'],
    expect: `${FIXED.buttonLigne}L ${dia}mm + 약 3mm`, meaning: '구멍이 짧으면 단추가 안 들어가고 길면 풀린다', fix: '단춧구멍 길이 = 지름 + 약 3mm(납작 단추)', fixKind: 'engine' }))
  return out
}

// ---- D: V2 입력 POM ↔ 독립 측정(±1mm) ----
function shirtDimensions(g, pm) {
  const inp = g.input.mm, given = new Set(g.input.given || []), def = g.input.cm?.pomDef || {}
  const out = []
  const row = (key, measured, want, extra = {}) => {
    if (want == null || measured == null) return
    const P = SHIRT_POM[key] || { name: key, def: '', sources: ['S17'] }
    const dlt = measured - want
    out.push(mk({ id: `D.${key}`, rule: 'V2', name: P.name, value: dlt, unit: 'mm', expect: '±1mm', limits: requestLim(SHIRT_TOL[key]?.pass), tolMm: SHIRT_TOL[key]?.pass ?? null, sources: P.sources, def: P.def, measured: +measured.toFixed(1), input: +want.toFixed(1),
      given: given.has(`${key}Cm`), meaning: `${P.name}이(가) 요청한 치수와 ${dlt.toFixed(1)}mm 다르다${SHIRT_TOL[key] ? `(생산 공차 ±${SHIRT_TOL[key].pass}mm)` : ''}`, fix: '엔진 제도 규칙(점 위치) 확인', fixKind: 'engine', ...extra }))
  }
  row('collar', pm.collar, inp.collar, { note: 'v1: 스탠드 가운데 선 ≈ 아래 변(Simon 위·아래 변 차 0.5mm)' })
  row('chestHalf', def.chest === 'underarm' ? pm.chestHalfUnderarm : pm.chestHalf1in, inp.chestHalf, { def: def.chest === 'underarm' ? '겨드랑이 선' : SHIRT_POM.chestHalf.def })
  if (inp.waistHalf != null) row('waistHalf', pm.waistHalf, inp.waistHalf)
  row('hemHalf', pm.hemHalf, inp.hemHalf)
  row('length', pm.length, inp.length)
  row('shoulder', pm.shoulder, inp.shoulder)
  row('sleeveLength', pm.sleeveLength, inp.sleeveLength)
  row('bicepsHalf', def.biceps === 'underarm' ? pm.bicepsHalfUnderarm : pm.bicepsHalf, inp.bicepsHalf)
  row('cuff', pm.cuff, inp.cuff)
  row('cuffHeight', pm.cuffHeight, inp.cuffHeight)
  if (inp.yokeDepth != null) row('yokeDepth', pm.yokeDepth, inp.yokeDepth)
  row('standHeight', pm.standHeight, inp.standHeight)
  row('collarHeight', pm.collarHeight, inp.collarHeight)
  if (inp.collarPoint != null) row('collarPoint', pm.collarPoint, inp.collarPoint)
  row('placketWidth', pm.placketWidth, inp.placketWidth)
  row('armholeDepth', pm.armholeDepth, inp.armholeDepth)
  for (const [k, nm] of [['yokeDepth', '요크 높이(뒷목 CB → 요크 CB)'], ['collarPoint', '칼라 포인트'], ['capHeight', '소매산 높이'], ['frontNeckDepth', '앞목 깊이(HPS → CF 넥)'], ['neckWidth', '넥 너비(목옆점 ↔ 목옆점)'], ['armholeStraight', '진동 직선(어깨끝 → 겨드랑이)'], ['shoulderDrop', '어깨 낙차']])
    if (!out.some((c) => c.id === `D.${k}`)) out.push(mk({ id: `D.${k}`, name: nm, value: pm[k], sources: ['S17'] }))
  return out
}

// ---- B: 몸 기준 ----
function shirtBody(g, pm, body) {
  const b = body?.measurements
  if (!b) return []
  const out = []
  const armpit = b.hpsToWaistBack - b.waistToArmpit, clr = pm.armholeDepth - armpit
  out.push(mk({ id: 'B1.armholeClear', name: '진동이 몸 겨드랑이보다 충분히 아래인가', value: clr, expect: '≥ +10mm(셋인)', limits: { pass: [10, Infinity], warn: [0, 10] }, sources: ['S17', 'S1'],
    meaning: clr < 0 ? `진동이 몸 겨드랑이보다 ${(-clr).toFixed(0)}mm 위라 끼인다` : `진동 여유가 ${clr.toFixed(0)}mm뿐이라 팔을 들면 당긴다`, fix: `진동 깊이를 ${((armpit + 10) / 10).toFixed(1)}cm 이상으로`, fixKind: 'user', body: { armpitDepth: armpit } }))
  const ease = 2 * pm.chestHalfUnderarm - b.chest
  out.push(mk({ id: 'B2.chestEase', name: '가슴 여유(옷 − 몸)', value: ease, expect: '레귤러 셔츠 +100~+220mm(Simon 15% = 141)', limits: { pass: [100, 220], warn: [40, 320] }, sources: ['S17', 'S21'],
    meaning: ease < 100 ? `여유 ${(ease / 10).toFixed(1)}cm — 슬림 핏` : `여유 ${(ease / 10).toFixed(1)}cm — 릴랙스·오버핏`, fix: '원하는 핏이면 그대로. 레귤러는 가슴단면 = 몸 가슴 × 1.15 / 2', fixKind: 'user' }))
  const be = (100 * (2 * pm.bicepsHalfUnderarm - b.biceps)) / b.biceps
  out.push(mk({ id: 'B3.bicepsEase', name: '소매통 여유(옷 − 몸 위팔)', unit: '%', value: be, expect: '+15~+40%(Simon 29%)', limits: { pass: [15, 40], warn: [5, 60] }, sources: ['S17'],
    meaning: be < 15 ? '팔이 끼어 들기 불편하다' : '소매가 팔에서 떠 겨드랑이 아래 분량이 남는다', fix: `소매통단면 ${(b.biceps * 1.27 / 20).toFixed(1)}cm 근처`, fixKind: 'user' }))
  const ce = pm.collar - b.neck
  out.push(mk({ id: 'B4.collarEase', name: '칼라 여유(칼라 − 몸 목둘레)', value: ce, expect: '0~+38mm(Simon collarEase 0~10%, 기본 2% = 7.5)', limits: { pass: [0, 38], warn: [-10, 50] }, sources: ['S17'],
    meaning: ce < 0 ? '칼라 단추를 잠그면 목을 조인다' : '칼라가 목에서 떠 넥타이를 매면 주름진다', fix: `칼라를 ${((b.neck * 1.02) / 10).toFixed(1)}cm 근처로`, fixKind: 'user' }))
  if (b.wrist) {
    const cw = pm.cuff - b.wrist
    out.push(mk({ id: 'B7.cuffWrist', rule: 'V14', name: '커프 둘레 − 손목', value: cw, expect: '≥ +20mm', limits: { pass: [20, Infinity], warn: [0, Infinity] }, basis: 'assumed', sources: ['S17'],
      meaning: '커프가 손목에 끼어 손이 잘 안 들어간다', fix: '커프 둘레를 손목 + 2cm 이상으로', fixKind: 'user' }))
  }
  // B8(12/4 사용자 결정): 커프 윗단이 걸리는 아래팔. 막지 않는다(basis assumed = 경고까지만). 손목보다 작으면 가드 V1.guard.cuffWrist가 멈춘다
  const arm = armGirthAt(body, pm.sleevePieceLength, pm.shoulder / 2)
  if (arm) {
    const d = pm.cuff - arm
    out.push(mk({ id: 'B8.cuffForearm', name: d < 0 ? `커프 윗단이 아래팔보다 ${(-d).toFixed(1)}mm 작음 — 실물에서도 커프·트임이 벌어질 수 있어요` : '커프 윗단 − 아래팔 둘레', value: d, expect: '≥ 0mm', limits: { pass: [0, Infinity], warn: [0, Infinity] }, basis: 'assumed', sources: [], notice: d < 0, body: { forearm: +arm.toFixed(1) },
      meaning: d < 0 ? `커프 윗단(${pm.cuff.toFixed(0)}mm)이 아래팔 둘레(${arm.toFixed(0)}mm)보다 ${(-d).toFixed(1)}mm 작아요. 실물에서도 커프·트임이 벌어질 수 있어요` : '커프 윗단이 아래팔 둘레보다 작으면 실물에서도 커프·트임이 벌어질 수 있다', fix: `커프 둘레를 ${(arm / 10).toFixed(1)}cm 이상으로`, fixKind: 'user', note: '아래팔 둘레는 몸 모델 단면 [유도]' }))
  }
  if (b.shoulderSlope != null) {
    const d = pm.shoulderSlopeDeg - b.shoulderSlope
    out.push(mk({ id: 'B6.shoulderSlope', name: '옷 어깨 경사 − 몸 어깨 경사', value: d, unit: '°', limits: { pass: [-3, 6], warn: [-8, 8] }, sources: ['S17', 'S1'],
      meaning: d < 0 ? '어깨선이 몸보다 완만해 어깨끝이 들뜬다' : '어깨선이 몸보다 가팔라 목옆이 뜬다', fix: '어깨 경사(셔츠 기본 16°, 12/1 결정 — 몸 JSON 12°보다 4° 가파름: 3D 몸 표면 경사 남 20°·여 22°에 맞춤)', fixKind: 'engine' }))
  }
  return out
}

// 12/4: ±3mm 실패 폭은 근거가 없어 경고로. 칼라 공개 공차 ±7.6mm(Proper Cloth ±0.3″, td-fix-01 A-1) 밖은 한쪽이 남아 달 수 없는 경우라 실패로 남긴다
const COLLAR_TOL_NOTE = '2~7.6mm 경고 [폭 근거 없음] · 칼라 공차 ±7.6mm(Proper Cloth) 밖 실패'
// ---- N: 넥·칼라 V3·V4·V5·V14 ----
function shirtCollar(g, pm) {
  const out = [], d = g.derived || {}, M = measureMarks(g, pm)
  out.push(mk({ id: 'N5.standNeck', rule: 'V3', name: '칼라 스탠드 아래 변(CF~CF) − 넥라인', value: pm.standBottomCf == null ? null : pm.standBottomCf - M.neck, limits: absLim(2, SHIRT_TOL.collar.pass), sources: ['S17', 'S19', 'S18'], note: COLLAR_TOL_NOTE,
    meaning: '스탠드와 넥라인 길이가 달라 칼라를 달면 남거나 당긴다', fix: '스탠드 길이 = 그려진 넥라인(엔진)', fixKind: 'engine' }))
  out.push(mk({ id: 'N6.collarStand', rule: 'V4', name: '깃 아래 변 − (스탠드 위 변 − 칼라 간격)', value: M.collarAttach - (M.standTop - g.input.mm.neck * 0.025), limits: absLim(2, SHIRT_TOL.collar.pass), sources: ['S17', 'S18'], note: COLLAR_TOL_NOTE,
    meaning: '깃이 스탠드 위 변에 맞지 않아 앞 끝이 남거나 모자란다', fix: '깃 길이 = 넥라인 × (1 + 2% − 2.5%)/1.02(엔진)', fixKind: 'engine' }))
  out.push(mk({ id: 'N7.collarCover', rule: 'V5', name: '깃 CB 폭 − 스탠드 CB 폭(깃이 솔기를 덮는가)', value: pm.collarHeight - pm.standHeight, expect: '≥ 5mm', limits: { pass: [5, Infinity], warn: [2, Infinity] }, sources: ['S17'],
    meaning: '깃이 스탠드 솔기를 덮지 못해 뒤에서 스탠드가 보인다', fix: '깃 높이를 늘리거나 스탠드를 낮춘다', fixKind: 'user', note: 'Simon 37.1 − 30 = 7.1mm' }))
  for (const [id, nm, v, r] of [['N8.standHeight', '스탠드 높이', pm.standHeight, [20, 45]], ['N9.collarHeight', '깃 CB 높이', pm.collarHeight, [25, 70]], ['N10.cuffHeight', '커프 높이', pm.cuffHeight, [40, 90]]])
    out.push(mk({ id, rule: 'V14', name: `${nm} 범위`, value: v, limits: { pass: r, warn: [r[0] * 0.8, r[1] * 1.2] }, sources: ['S17'], meaning: `${nm}이(가) Simon 옵션 범위를 벗어났다`, fix: `${nm} ${r[0] / 10}~${r[1] / 10}cm`, fixKind: 'user' }))
  out.push(mk({ id: 'N11.collarPoint', name: '칼라 포인트(깃 끝 길이)', value: pm.collarPoint, sources: ['S17'], note: `깃 벌어짐 ${d.collarFlareDeg}° · 칼라 각도 ${d.collarAngleDeg}°` }))
  out.push(mk({ id: 'N12.neckBand', name: '넥라인 둘레(CF~CF)', value: M.neck, sources: ['S17'] }))
  return out
}

// ---- X: 교차 확인 — V13(소매산 높이 / 진동 깊이), Vincent 앞목, Simon 표준 M 범위 ----
function shirtCross(g, pm, vc) {
  const out = []
  const ratio = pm.capHeight / pm.armholeDepth
  out.push(mk({ id: 'X3.capRatio', rule: 'V13', name: '소매산 높이 / 진동 깊이', value: ratio, unit: '', expect: '0.45~0.65(Simon 0.53~0.55)', limits: { pass: [0.45, 0.65], warn: [0, 1] }, basis: 'assumed', sources: ['S17', 'S20'],
    meaning: ratio < 0.45 ? '편한 작업 셔츠 쪽 소매(낮은 소매산, Vincent c.1890 2½~3½″) — 팔을 내리면 어깨 아래 주름이 크다' : '소매산이 높아 팔을 들기 불편하다', fix: '소매통·진동 깊이 조정', fixKind: 'user' }))
  out[0].value = +ratio.toFixed(3)
  const vin = pm.frontNeckDepth - g.input.mm.neck / 6
  out.push(mk({ id: 'X4.vincentFrontNeck', name: '앞목 깊이 − Vincent(c.1890) 목/6', value: vin, limits: { pass: [-6, 6], warn: [-12, 12] }, basis: 'practice', sources: ['S20', 'S17'],
    meaning: '앞목 깊이가 140년 전 재단서 비례(목/6)와 크게 다르다', fix: '칼라(목둘레) 값 확인', fixKind: 'user', note: 'designer-m: Simon 66 vs Vincent 62.5' }))
  const lab = g.input?.cm?.sizeLabel, m = ['XS', 'S', 'L', 'XL', 'XXL'].includes(lab) ? false : isShirtSizeM(g.input.mm.chestHalf) // 12/11 N1: 사이즈 표시가 있으면 그 표시로
  // 소매산 높이 범위는 Simon 기본 경사 12°의 결과다. 우리 셔츠 기본 16°(12/1 결정: 3D 몸 어깨 경사 남 20°·여 22°)처럼 경사가 다르면
  // 같은 경사로 그린 Simon 결과로 범위를 옮겨 비교한다(12/2 갈래 X: 예전에는 12° 범위에 그대로 대고 '의도된 차이' 경고로 남겼음 — 비교 조건이 달랐던 것이 원인)
  const capShift = simonCapShiftMm(pm.shoulderSlopeDeg)
  for (const [k, nm, range0] of [['capHeight', '소매산 높이', [140, 170]], ['yokeDepth', '요크 높이', [80, 115]], ['armholeStraight', '진동 직선', [230, 265]]]) {
    const range = k === 'capHeight' ? range0.map((v) => +(v + capShift).toFixed(1)) : range0
    out.push(mk({ id: `X2.ref.${k}`, name: `${nm}: Simon 표준 M 범위`, value: pm[k], expect: m ? `${range[0]}~${range[1]}mm` : '정보(M만 판정)', limits: m ? { pass: range, warn: [range[0] * 0.9, range[1] * 1.1] } : null,
      sources: ['S17'], meaning: `${nm}이(가) Simon 남성 36~40 결과 범위 밖이다`, fix: '진동 깊이·소매통·요크 높이 확인', fixKind: 'user',
      ...(k === 'capHeight' && Math.abs(capShift) > 0.05 ? { note: `범위는 어깨 경사 ${pm.shoulderSlopeDeg.toFixed(0)}°로 그린 Simon 결과로 옮김(12° 대비 ${capShift.toFixed(1)}mm, Simon 4.10.2 cisMaleAdult 36~40 실행값)` } : {}) }))
  }
  void vc
  return out
}

// ---- G6(셔츠): 시접 폭 일정 — 변별 폭(byEdge: 통솔 1.5배, 덧단 0)을 읽는다. 방식은 공용 G6과 같다(모서리 40mm 제외) ----
function shirtSeamAllowance(g) {
  const out = []
  const hyp = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])
  for (const pc of g.pieces.filter((p) => SA_PIECES.includes(p.id))) {
    const seam = sampleEdges(pc, 3), cornersPts = seam.map((s) => s.pts[0])
    const near = segIndex(seam.map((s) => ({ pts: s.pts, tag: s.edge, closed: false })))
    const poly = seamAllowanceOutline(pc), pts = []
    for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(hyp(a, b) / 3)); for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]) }
    const by = {}, bySpec = specDevs(g, pc)
    for (const p of pts.filter((q) => !cornersPts.some((c) => hyp(q, c) < 40))) {
      const { d, tag: edge } = near(p, 300)
      if (!edge) continue
      bySpec.add(edge, d)
      const want = saOfEdge(pc.seamAllowance, edge)
      if (!(want > 0)) continue
      const k = edge.kind === 'hem' && want === pc.seamAllowance.hem ? 'hem' : want === pc.seamAllowance.default ? 'seam' : 'felled'
      by[k] = by[k] || { dev: 0, want }
      by[k].dev = Math.max(by[k].dev, Math.abs(d - want))
    }
    for (const [k, v] of Object.entries(by)) out.push(mk({ id: `G6.sa.${pc.id}.${k}`, name: `${pc.name} ${k === 'hem' ? '밑단' : k === 'felled' ? '통솔' : '솔기'} 시접 ${v.want}mm 일정`, value: v.dev, expect: `${v.want} ± 0.5mm`,
      limits: { pass: [0, 0.5], warn: [0, 1] }, sources: k === 'felled' ? ['S16', 'S17'] : ['S16'], meaning: '재단·봉제 폭이 일정하지 않다', fix: '시접 외곽선 계산(sa.mjs) 확인', fixKind: 'engine' }))
    out.push(...bySpec.check(), cornerSa(pc, poly))
  }
  return out
}

// ---- P4: 실물 대조 = 가슴 비례 범위 ± 공차(사용자 결정 td-fix-v1 #1, research/td-fix-01 A-1·C-9) — 실물 셔츠 대신 공개 스펙 ----
// 기준: 한국 기성복 10개 브랜드(S23)·Simon × designer-m(S17)·Lands' End REGULAR(S21)·BB18000(S24). 공차 Proper Cloth(S18): 통과 ±공차, 경고 ±2 × 공차.
// 기준 제품이 1개뿐인 항목(커프·소매통·요크 = Simon만)은 범위가 한 점이라 정보로 내린다. 사용자가 실측을 넣으면(physical.measured) 그 값 ± 공차(V16).
// 기준 제품이 모두 남성 셔츠라 여 몸이면 근거가 없다 → 실패 대신 경고 [근거 없음](12/4). 남은 그대로
function shirtPhysical(g, pm, measured, body) {
  const out = [], noRef = body?.sex === 'f'
  const useUser = measured && Object.keys(measured).length
  const H = pm.chestHalf1in
  const MAP = { collar: 'collar', waistHalf: 'waistHalf', hemHalf: 'hemHalf', length: 'length', shoulder: 'shoulder', sleeveLength: 'sleeveLength', bicepsHalf: 'bicepsHalf', cuff: 'cuff', yokeDepth: 'yokeDepth' }
  for (const [k, pk] of Object.entries(MAP)) {
    const tol = SHIRT_TOL[k], pv = pm[pk]
    if (!tol || pv == null) continue
    const lim = { pass: [-tol.pass, tol.pass], warn: [-2 * tol.pass, 2 * tol.pass] }
    if (useUser) {
      if (measured[k] == null) continue
      const diff = pv - measured[k]
      out.push(mk({ id: `P4.physical.${k}`, rule: 'V16', name: `${tol.name}: 실물 실측과 같은가`, value: diff, expect: `실측 ${measured[k]}mm ± ${tol.pass}`, limits: lim, sources: ['S18'], pattern: +pv.toFixed(1), measured: measured[k],
        meaning: `패턴이 실물보다 ${Math.abs(diff).toFixed(1)}mm ${diff > 0 ? '크다' : '작다'}`, fix: `${tol.name}을(를) 실측 쪽으로 조정. 같은 방향 차이가 반복되면 엔진 규칙 문제`, fixKind: 'user' }))
      continue
    }
    const R = shirtRefRange(k)
    if (!R) continue
    const lo = R.rMin * H, hi = R.rMax * H, single = R.n < 2
    const diff = pv < lo ? pv - lo : pv > hi ? pv - hi : 0
    out.push(mk({ id: `P4.physical.${k}`, rule: 'V16', name: `${tol.name}: 기준 실물 범위(가슴 비례)와 같은가`, value: diff,
      expect: single ? `정보: 기준 1개(${R.items[0].id}) — ${lo.toFixed(1)}mm` : `${lo.toFixed(1)}~${hi.toFixed(1)}mm ± ${tol.pass}(기준 ${R.n}개)`,
      limits: single ? null : lim, ...(noRef ? { basis: 'assumed' } : {}), sources: [...R.sources, 'S18'], pattern: +pv.toFixed(1), ref: { min: +lo.toFixed(1), max: +hi.toFixed(1), n: R.n, rMin: +R.rMin.toFixed(4), rMax: +R.rMax.toFixed(4), items: R.items },
      meaning: diff > 0 ? `패턴이 기준 범위보다 ${diff.toFixed(1)}mm 크다` : `패턴이 기준 범위보다 ${(-diff).toFixed(1)}mm 작다`,
      fix: `${tol.name}을(를) 기준 범위 쪽으로 조정(공개 스펙 가슴 비례 ${R.rMin.toFixed(3)}~${R.rMax.toFixed(3)})`, fixKind: 'user', note: noRef ? '[근거 없음] 기준 제품이 모두 남성 셔츠 → 여 몸에는 경고까지만' : single ? '기준 제품 1개 → 판정 대신 정보(td-fix-01 A-1)' : undefined }))
  }
  return out
}
