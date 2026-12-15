// /api/grade 응답 한 벌(12/6 묶음 C): 사이즈 세트 + POM 표 + 점 그레이드 룰 + 검증 요약 + 요척 + 그림(패턴·겹쳐 보기·배치).
// 같은 입력·폭이면 다시 계산하지 않는다(사이즈만 바꿔 고를 때 즉시 응답).
import { gradeTee, gradeShirt, gradeRuleTable, SIZES, BASE, TEE_GRADE, SHIRT_GRADE, shirtGradeFor, KS_CHEST, TOL, assumedCount, ALL_SIZES, EXT_ASSUMED } from './index.mjs'
import { yardage, sizeYardage, markerSvg, MARKER } from './marker.mjs'
import { renderSvg } from '../draft/svg.mjs'
import { seamPolygon } from '../export/dxf.mjs'

// M 표준 실물·레퍼런스 대조(기준이 M 한 벌뿐인 검사). 다른 사이즈에서는 판정이 아니라 정보로 본다 — 원래 판정 수도 함께 낸다
// 셔츠의 P4는 '가슴 비례' 범위(사이즈를 따라감)라 그대로 판정, X2(Simon 표준 M 범위)만 M 전용
export const M_ONLY = /^(P4\.physical\.|X2\.ref\.|N3\.openCirc$)/
export const M_ONLY_SHIRT = /^X2\.ref\./
export function verifySummary(rep, size, item = 'tshirt') {
  const only = item === 'shirt' ? M_ONLY_SHIRT : M_ONLY
  if (!rep?.groups) return null
  const raw = { pass: 0, warn: 0, fail: 0, info: 0 }, adj = { pass: 0, warn: 0, fail: 0, info: 0 }
  const issues = []
  for (const g of rep.groups) for (const c of g.checks) {
    const st = ['pass', 'warn', 'fail'].includes(c.status) ? c.status : 'info'
    raw[st]++
    const mOnly = size !== BASE && only.test(c.id)
    adj[mOnly ? 'info' : st]++
    if (!mOnly && (st === 'warn' || st === 'fail')) issues.push({ id: c.id, status: st, name: c.name, value: c.value })
  }
  return { total: rep.groups.reduce((t, g) => t + g.checks.length, 0), raw, adjusted: adj, issues }
}

/** 다각형을 x ≥ 0 쪽만 남긴다(Sutherland–Hodgman, 세로선 하나) */
export const halfRight = (P) => {
  const out = []
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], ina = a[0] >= 0, inb = b[0] >= 0
    if (ina) out.push(a)
    if (ina !== inb) { const t = (0 - a[0]) / (b[0] - a[0]); out.push([0, a[1] + (b[1] - a[1]) * t]) }
  }
  return out
}
/** 겹쳐 보기(그레이드 네스트): 앞판·뒤판은 중심선 오른쪽 반, 목옆점 높이·중심선 기준으로 겹친다(업계 네스트 표기). 소매는 소매산 꼭대기 기준 아래 줄.
 *  M 검정, 다른 사이즈 회색 점선, 고른 사이즈 빨강(M과 달라진 선) */
export function nestSvg(drafts, { sel = BASE, width = 420, item = 'tshirt', base: BASE = 'M' } = {}) { // 12/11 N1: base = 기준 사이즈(검정 굵게), 기본 M
  const ids = item === 'shirt' ? ['frontR', 'back', 'sleeveR'] : ['front', 'back', 'sleeveR'], gap = 50
  const polys = Object.fromEntries(Object.entries(drafts).map(([s, d]) => [s, Object.fromEntries(ids.map((id) => { const P = seamPolygon(d.garment.pieces.find((p) => p.id === id), 3); return [id, id === 'sleeveR' ? P : halfRight(P)] }))]))
  const all = Object.values(polys)
  const bb = (id) => { const pts = all.flatMap((p) => p[id]); const xs = pts.map((q) => q[0]), ys = pts.map((q) => q[1]); return { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) } }
  const box = Object.fromEntries(ids.map((id) => [id, bb(id)]))
  const head = 18
  // 1줄: 앞 반 · 뒤 반, 2줄: 소매
  const F = ids[0]
  const off = { [F]: [-box[F].x0, head - box[F].y0] }
  off.back = [box[F].x1 - box[F].x0 + gap - box.back.x0, head - box.back.y0]
  const row1H = Math.max(box[F].y1 - box[F].y0, box.back.y1 - box.back.y0)
  off.sleeveR = [-box.sleeveR.x0, head + row1H + gap + head - box.sleeveR.y0]
  const W = Math.max(off.back[0] + box.back.x1, box.sleeveR.x1 - box.sleeveR.x0), H = off.sleeveR[1] + box.sleeveR.y1 + 4
  const s = width / W
  const order = Object.keys(drafts).filter((k) => k !== sel && k !== BASE).concat(sel === BASE ? [BASE] : [BASE, sel])
  const paths = order.map((sz) => ids.map((id) => {
    const d = polys[sz][id].map(([x, y], i) => `${i ? 'L' : 'M'}${((x + off[id][0]) * s).toFixed(1)} ${((y + off[id][1]) * s + 22).toFixed(1)}`).join('') + 'Z'
    const hot = sz === sel && sel !== BASE, base = sz === BASE
    return `<path d="${d}" fill="none" stroke="${hot ? '#c8102e' : base ? '#111' : '#8a8a8a'}" stroke-width="${hot ? 1.6 : base ? 1.2 : 0.8}"${!hot && !base ? ' stroke-dasharray="4 3"' : ''} data-size="${sz}" data-piece="${id}"/>`
  }).join('')).join('')
  const names = { front: '앞판(반)', frontR: '앞판(반)', back: '뒤판(반)', sleeveR: '소매' }
  const labels = ids.map((id) => `<text x="${((box[id].x0 + off[id][0]) * s).toFixed(1)}" y="${((box[id].y0 + off[id][1]) * s + 16).toFixed(1)}" font-family="Pretendard,sans-serif" font-size="12" fill="#111">${names[id]}</text>`).join('')
  const key = `<text x="${width - 4}" y="12" text-anchor="end" font-family="Pretendard,sans-serif" font-size="12" fill="#55554f">${Object.keys(drafts).join(' · ')} — 검정 M${sel !== BASE ? ` · 빨강 ${sel}` : ''} · 점선 그 밖</text>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${(H * s + 22).toFixed(0)}" data-scale="not-1:1" role="img" aria-label="사이즈 겹쳐 보기">${key}${labels}${paths}</svg>`
}


// 12/11 R4b: 그 사이즈를 못 만든 이유(입력 범위 오류)를 사람 말로. 모르는 형식이면 원문 그대로
const NA_NAME = { collarCm: '칼라(목둘레)', chestHalfCm: '가슴단면', lengthCm: '총장', shoulderCm: '어깨너비', sleeveLengthCm: '소매길이', bicepsHalfCm: '소매통', cuffCm: '커프 둘레', waistHalfCm: '허리단면', hemHalfCm: '밑단단면', yokeDepthCm: '요크 높이', armholeDepthCm: '진동 깊이', sleeveOpeningHalfCm: '소매단' }
export function unavailableReason(err, shirt) {
  const m = /(\w+Cm): ([\d.]+)~([\d.]+) 범위 밖입니다 \(([\d.-]+)\)/.exec(String(err))
  if (!m) return String(err)
  return `${NA_NAME[m[1]] || m[1]} ${m[4]}cm가 입력 범위(${m[2]}~${m[3]}cm) 밖`
}

// 12/11 R4c: 같은 이유를 PDF용 영문 한 줄로(PDF 글자는 영문·ASCII). 첫 항목만 — 화면 unavailableReason과 같은 규칙
const NA_NAME_EN = { collarCm: 'COLLAR', chestHalfCm: 'HALF CHEST', lengthCm: 'LENGTH', shoulderCm: 'SHOULDER', sleeveLengthCm: 'SLEEVE LENGTH', bicepsHalfCm: 'HALF BICEPS', cuffCm: 'CUFF', waistHalfCm: 'HALF WAIST', hemHalfCm: 'HALF HEM', yokeDepthCm: 'YOKE DEPTH', armholeDepthCm: 'ARMHOLE DEPTH', sleeveOpeningHalfCm: 'HALF SLEEVE OPENING' }
export function unavailableReasonEn(err) {
  const m = /(\w+Cm): ([\d.]+)~([\d.]+) 범위 밖입니다 \(([\d.-]+)\)/.exec(String(err))
  if (!m) return 'OUTSIDE THE DRAFTING INPUT RANGE'
  return `${NA_NAME_EN[m[1]] || m[1].replace(/Cm$/, '').toUpperCase()} ${m[4]} CM OUTSIDE INPUT RANGE ${m[2]}-${m[3]} CM`
}

const cache = new Map()
/**
 * @param input 기준(M) 입력(cm) · opts.item 'tshirt'|'shirt' · opts.options 셔츠 옵션 · opts.fabricId · opts.widthCm 원단 폭. 검증 몸은 designer-m + KS 남 가슴 간격(rules.mjs BODY_GRADE)
 */
export function gradeReport(input, { item = 'tshirt', options, size, widthCm = MARKER.widthCm, fabricId, source, sizes: SZ0, body } = {}) {
  // 12/11 D2 결정 17: body = 작업대 몸(사이즈별 검증 몸은 이 몸을 KS 걸음으로 옮긴 것). 남 기본 몸(designer-m)·없음이면 예전 그대로(키·바이트 동일)
  const bodyBase = body?.measurements && body.id !== 'designer-m' ? body : null
  const shirt = item === 'shirt'
  // 12/11 N1: sizes = 'all'이면 XS~XXL, 입력에 사이즈 표시(sizeLabel)가 있으면 그 사이즈가 기준(없으면 M — 예전 응답 그대로)
  const B = ALL_SIZES.includes(input?.sizeLabel) ? input.sizeLabel : BASE
  const SZ = SZ0 === 'all' || Array.isArray(SZ0) ? (Array.isArray(SZ0) ? ALL_SIZES.filter((s) => SZ0.includes(s)) : ALL_SIZES) : SIZES.includes(B) ? SIZES : ALL_SIZES
  if (!SZ.includes(B)) return { ok: false, error: `기준 사이즈 ${B}가 세트에 없습니다(sizes=all로 요청)` }
  size = size || B
  if (!SZ.includes(size)) return { ok: false, error: `사이즈는 ${SZ.join('·')} 중에서 고릅니다` }
  const w = Number(widthCm)
  if (!Number.isFinite(w) || w < 90 || w > 300) return { ok: false, error: '원단 폭은 90~300cm 사이로 넣어 주세요' }
  const brand = source && source !== 'ks' ? source : null // 'ks'·없음 = 기존 규칙(키·결과 그대로)
  const key = JSON.stringify([...(brand ? [item, input, options || null, w, fabricId || null, brand] : [item, input, options || null, w, fabricId || null]), ...(SZ !== SIZES ? [SZ] : []), ...(bodyBase ? [bodyBase.id, bodyBase.measurements] : [])])
  let base = cache.get(key)
  if (!base) {
    const t0 = performance.now()
    const bb = bodyBase ? { bodyBase } : {}
    const run = (sizes) => (shirt ? gradeShirt(input, { options, fabricId, source: brand, sizes, ...bb }) : gradeTee(input, { fabricId, source: brand, sizes, ...bb }))
    let set = run(SZ), sz = SZ, unavailable = null
    // 12/11 R4b: 넓힌 세트(XS~XXL)에서 몇 사이즈만 못 만들면(예: 여 셔츠 XS 깃 29.6cm < 입력 하한 30) 줄 전체를 막지 않고 그 사이즈만 '만들 수 없음'(이유)으로 뺀다.
    // 기본 S~XL 세트(SZ === SIZES)·기준 사이즈를 못 만드는 경우는 예전 그대로 오류
    if (set.errors && SZ !== SIZES) {
      const bad = {}
      for (const e of set.errors) { const m = /^([A-Z]+): (.*)$/s.exec(e); if (m && SZ.includes(m[1])) bad[m[1]] = m[2] }
      const left = SZ.filter((s) => !bad[s])
      if (Object.keys(bad).length === set.errors.length && left.includes(B)) {
        const again = run(left)
        if (!again.errors) { set = again; sz = left; unavailable = Object.fromEntries(SZ.filter((s) => bad[s]).map((s) => [s, unavailableReason(bad[s], shirt)])) }
      }
    }
    if (set.errors) return { ok: false, error: set.errors.join(' / ') }
    const rules = shirt ? null : gradeRuleTable(set) // 셔츠 점 룰 표는 다음 단계(측정기 랜드마크가 티 전용)
    const bySize = Object.fromEntries(sz.map((s) => [s, sizeYardage(set.drafts[s].garment, s, { widthCm: w, counts: shirt ? [1, 2] : [1, 2, 4] })]))
    const mix = yardage(sz.map((s) => ({ size: s, garment: set.drafts[s].garment })), { widthCm: w })
    base = { set, rules, bySize, mix, ms: Math.round(performance.now() - t0), sz, unavailable }
    if (cache.size > 20) cache.clear()
    cache.set(key, base)
  }
  const { set, rules, bySize, mix, unavailable } = base
  if (unavailable?.[size]) return { ok: false, error: `${size}는 만들 수 없어요 — ${unavailable[size]}`, unavailable, sizes: base.sz }
  const SZx = base.sz // 실제로 만든 사이즈(못 만든 사이즈를 뺀 세트 · 보통 SZ 그대로)
  const strip = (y) => y.ok ? { perGarmentCm: y.best.perGarmentCm, markerCm: y.best.lengthCm, garments: y.garments, efficiency: y.best.efficiency, how: y.best.how, overlap: y.best.overlap, rectPerGarmentCm: y.rect.perGarmentCm, lowerPerGarmentCm: Math.round((10 * y.lowerCm) / y.garments) / 10, ribCm: y.rib.lengthPerGarmentCm, areaM2PerGarment: Math.round((100 * y.areaM2) / y.garments) / 100, runs: y.runs || null } : { error: y.error }
  const g = set.drafts[size].garment
  return {
    ok: set.ok, item, base: set.base, size, sizes: SZx, ks: set.ks, tolMm: TOL.pomMm, assumed: shirt ? set.assumed : assumedCount(SZx),
    grade: Object.entries(shirt ? shirtGradeFor(bodyBase) : TEE_GRADE).map(([k, r]) => ({ key: k, name: r.name, dCm: r.d, basis: r.basis, assumed: r.assumed })),
    pom: set.pom, rules,
    verify: Object.fromEntries(SZx.map((s) => [s, verifySummary(set.drafts[s].garment.verification, s, item)])),
    yardage: { widthCm: w, usableCm: mix.usableCm, selvageCm: MARKER.selvageCm, bySize: Object.fromEntries(SZx.map((s) => [s, strip(bySize[s])])), mix: strip(mix), mixLabel: SZx.join('·') + ' 1벌씩' },
    svg: renderSvg(g, { showGrid: false, showDims: true, pad: 30, width: 1200 }),
    nestSvg: nestSvg(set.drafts, { sel: size, item, ...(set.base !== BASE ? { base: set.base } : {}) }),
    markerSvg: mix.ok ? markerSvg(mix, { label: `${SZx.join('·')} 1벌씩`, highlight: size }) : null,
    ms: base.ms,
    ...(set.source ? { source: set.source } : {}),
    ...(SZ !== SIZES ? { extAssumed: EXT_ASSUMED.map((x) => x.text) } : {}),
    ...(unavailable ? { unavailable } : {}),   // 12/11 R4b 못 만든 사이즈 {XS: 이유} — 없으면 키 없음(바이트 동일)
    ...(bodyBase ? { verifyBody: { id: bodyBase.id, sex: bodyBase.sex || null } } : {}),   // 12/11 D2: 검증 몸이 작업대 몸(남 기본 몸이 아님)일 때만 키
    ...(set.ksAdjust ? { ksAdjust: set.ksAdjust } : {}), ...(set.ksUnresolved ? { ksUnresolved: set.ksUnresolved } : {}),   // 12/11 N1 KS 끝 사이즈(XS·XXL) 조정 — 기본 S~XL에는 없음(바이트 동일)
  }
}
