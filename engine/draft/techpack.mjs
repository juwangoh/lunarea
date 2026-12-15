// LUNAREA 작업지시서 첫 장 — 데이터 (docs/build-1208.md 트랙 A1, strategy-v2 M5: 패턴에서 자동 생성, 손 입력 아님)
// 입력: Garment(draftTee/draftShirt 결과, verification 포함) → 표제란 · 조각 목록 · POM 표 · 판정 · 원단 · 요척.
// 브라우저에서도 import 가능(node: 모듈 없음). 원단 정보·몸·버전 이름은 호출하는 쪽이 opts로 준다(상태·파일을 여기서 읽지 않는다).
// 근거 없는 값은 지어내지 않는다: 공차 근거가 없으면 tol = null(표시 `—`), 추정은 `estimate: true`로 표시한다.
import { brandHead } from './brand.mjs' // 12/14 B1 서비스 브랜드 표기
import { seamAllowanceOutline } from './sa.mjs'
import { SOURCES } from '../verify/sources.mjs'
import { PHYSICAL } from '../verify/tolerance.mjs'
import { SHIRT_TOL, SHIRT_SOURCES } from '../verify/ref-shirts.mjs'
import { POM } from '../verify/pom.mjs'
import { SHIRT_POM } from '../verify/pom-shirt.mjs'

import { labToRgb, rgbToHex, contrastVerdict, toneOnTone, rgbToLab, hexToRgb } from '../color/lab.mjs' // P2 원단·스티치 색(Lab → sRGB)
import { applyParts } from '../parts/index.mjs' // 부품 통합 B: BOM·재단표·봉제 순서
import { saText } from './sa-text.mjs'
import { showLabel } from '../edit/label.mjs'
import { opText } from '../parts/merge.mjs'
import { partPieces, GRADE_NOTE } from '../parts/pieces.mjs' // 12/14 T1: 부자재 패턴 조각(심지 조각 · 그레이딩 [가정] · 요척)
import { buildSewSpec } from './sewspec.mjs' // 12/6 예비3
import { bomDetail } from './bom-detail.mjs'
import { finalCheck, csvFails, ReleaseError } from '../verify/final.mjs'
export const FABRIC_WIDTH_CM = 150 // 사용자 결정 Q1(2026-11-30): 원단 폭 150cm 기준 추정
const ITEM_NAME = { tshirt: '티셔츠', shirt: '셔츠' }
const r1 = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10) / 10)
const cm = (mm) => (mm == null ? null : r1(mm / 10))

// ---- POM 목록: [verify.pom 키, 사전 키, 공차 키, 표시 이름(사전에 없을 때), 측정법(사전에 없을 때)] ----
const TEE_POM = [
  ['chestHalf1in', 'chestHalf', 'chestHalf'], ['length', 'length', 'length'], ['shoulder', 'shoulder', 'shoulder'], ['hemHalf', 'hemHalf', 'hemHalf'],
  ['armholeStraight', 'armholeStraight', 'armholeStraight'], ['shoulderDrop', 'shoulderDrop', 'shoulderDrop'], ['acrossFront', 'acrossFront', 'acrossFront'], ['acrossBack', 'acrossBack', 'acrossBack'],
  ['bicepsHalf', 'bicepsHalf', 'bicepsHalf'], ['sleeveLength', 'sleeveLength', 'sleeveLength'], ['sleeveOpeningHalf', 'sleeveOpeningHalf', 'sleeveOpeningHalf'],
  ['neckWidthOpen', 'neckWidth', 'neckWidth'], ['frontNeckDepthOpen', 'frontNeckDepth', 'frontNeckDepth'], ['backNeckSeamDepth', 'backNeckDepth', 'backNeckDepth'],
  ['neckbandHeight', null, 'neckbandHeight', '넥밴드 높이', '넥밴드 완성 높이(접은 폭)'],
]
const SHIRT_POM_LIST = [
  ['collar', 'collar', 'collar'], ['chestHalf1in', 'chestHalf', 'chestHalf'], ['waistHalf', 'waistHalf', 'waistHalf'], ['hemHalf', 'hemHalf', 'hemHalf'], ['length', 'length', 'length'],
  ['shoulder', 'shoulder', 'shoulder'], ['sleeveLength', 'sleeveLength', 'sleeveLength'], ['bicepsHalf', 'bicepsHalf', 'bicepsHalf'], ['cuff', 'cuff', 'cuff'], ['cuffHeight', 'cuffHeight', 'cuffHeight'],
  ['yokeDepth', 'yokeDepth', 'yokeDepth'], ['standHeight', 'standHeight', 'standHeight'], ['collarHeight', 'collarHeight', 'collarHeight'], ['collarPoint', 'collarPoint', 'collarPoint'],
  ['placketWidth', 'placketWidth', 'placketWidth'], ['armholeDepth', 'armholeDepth', 'armholeDepth'],
]

/** 공차: { mm, srcId, registry, estimate, note } 또는 null(근거 없음 → 표시 `—`) */
function tolOf(item, tk) {
  if (item === 'shirt') {
    const t = SHIRT_TOL[tk]
    return t ? { mm: t.pass, srcId: 'S18', registry: 'shirt', estimate: false, note: 'Proper Cloth 공개 공차(세탁 전)' } : null
  }
  const t = PHYSICAL[tk]
  if (!t || !t.sources?.length || t.basis !== 'source') return null // 근거 없는 값은 지어내지 않는다
  const own = t.sources.includes('T1')
  return { mm: t.pass, srcId: own ? 'T1' : t.sources[0], registry: 'tee', estimate: own, note: own ? 'Proper Cloth 셔츠 공차를 티셔츠에 준용 [추정]' : '공개 규격 공차' }
}
const srcOf = (registry, id) => (registry === 'shirt' ? SHIRT_SOURCES[id] || SOURCES[id] : SOURCES[id])

const saCell = (t) => (/^\d/.test(t) ? `${t} cm` : t)
const grainText = (a) => (a === 90 ? '가로(식서 직각)' : '세로(식서 방향)')

function bboxSA(pc) {
  const pts = seamAllowanceOutline(pc)
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  for (const [x, y] of pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  for (const q of pc.outline) for (const p of [q, q.cp1, q.cp2]) if (p) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y) }
  return { w: x1 - x0, h: y1 - y0 }
}

/**
 * 요척(추정): 조각 외곽 상자(시접 포함)를 원단 폭에 줄(shelf) 배치한 필요 길이. 실제 마커(네스팅)가 아니다(P2 M3).
 * 식서 고정: grain 0이면 조각 세로가 원단 길이 방향, 90이면 가로가 길이 방향.
 * 길이 방향 치수가 큰 상자부터 놓고 폭이 남는 줄에 채운다. 줄 길이 = 그 줄에서 가장 긴 상자.
 */
export function estimateYield(boxes, widthCm = FABRIC_WIDTH_CM) {
  const W = widthCm * 10
  const items = []
  for (const b of boxes) for (let i = 0; i < b.count; i++) {
    const across = b.grain === 90 ? b.h : b.w, along = b.grain === 90 ? b.w : b.h
    items.push({ id: b.id, across, along })
  }
  items.sort((a, b) => b.along - a.along)
  const shelves = [], tooWide = []
  for (const it of items) {
    if (it.across > W) { tooWide.push(it.id); continue }
    const s = shelves.find((x) => x.used + it.across <= W + 1e-9)
    if (s) { s.used += it.across; s.along = Math.max(s.along, it.along) } else shelves.push({ used: it.across, along: it.along })
  }
  const lengthMm = shelves.reduce((t, s) => t + s.along, 0)
  const areaMm2 = items.reduce((t, it) => t + it.across * it.along, 0)
  return { widthCm, lengthM: Math.round(lengthMm / 10) / 100, pieces: items.length, shelves: shelves.length, utilization: lengthMm > 0 ? Math.round((areaMm2 / (lengthMm * W)) * 1000) / 10 : null, tooWide }
}

/** P2 색 칸: Lab이 기준, sRGB는 화면 표시용 환산. o.color = { fabric: {lab,name}, stitch: {lab,name} } 없으면 기본(오프화이트 · 톤온톤) */
export function colorBlock(c = {}) {
  const ok = (l) => Array.isArray(l) && l.length === 3 && l.every((v) => Number.isFinite(+v)) && +l[0] >= 0 && +l[0] <= 100 && l.slice(1).every((v) => Math.abs(+v) <= 128)
  const fLab = ok(c.fabric?.lab) ? c.fabric.lab.map(Number) : rgbToLab(hexToRgb('#EDEDE9'))
  const sLab = ok(c.stitch?.lab) ? c.stitch.lab.map(Number) : toneOnTone(fLab)
  const one = (lab, name) => { const rgb = labToRgb(lab); return { name: name || null, lab: lab.map((v) => Math.round(v * 10) / 10), srgb: rgb, hex: rgbToHex(rgb) } }
  const v = contrastVerdict(fLab, sLab)
  return { fabric: one(fLab, c.fabric?.name), stitch: one(sLab, c.stitch?.name), contrast: { ratio: v.ratio, deltaE: v.deltaE, level: v.level, word: v.word }, basis: 'Lab(D65) 기준 · sRGB는 화면 표시용 환산 · 프리셋 값은 대표값 [가정]' }
}

/**
 * 작업지시서 첫 장 데이터.
 * @param g Garment (verification 포함)
 * @param o { color: colorBlock 입력({ fabric:{lab,name}, stitch:{lab,name} }, 없으면 기본), fabricInfo: fabricList 한 항목, body: { id,label,short,sex }, version: { v, label }, styleName, date, widthCm }
 */
export function buildTechpack(g, o = {}) {
  const item = g.item === 'shirt' ? 'shirt' : 'tshirt'
  const rep = g.verification
  if (!rep) throw new Error('verification이 없는 Garment — verify를 켠 draft 결과를 넣어 주세요')
  const ver = o.version || {}
  const fab = g.fabric || {}
  const fi = o.fabricInfo || {}
  const body = o.body || { id: g.bodyId }
  const date = o.date || new Date().toISOString().slice(0, 10)
  const bodyId = body.id || g.bodyId || null

  const title = {
    item, itemName: ITEM_NAME[item],
    styleName: o.styleName || showLabel(ver.label) || `${ITEM_NAME[item]} 기본`,
    version: ver.v != null ? `v${ver.v}` : '—',
    date,
    body: { id: bodyId, label: body.short || body.label || bodyId || '—', sex: body.sex || (String(bodyId).endsWith('-f') ? 'f' : 'm') },
    size: 'M(표준)',
    fabric: fab.presetName || fi.name || '—',
  }

  const pieces = g.pieces.map((p) => ({
    id: p.id, name: p.name, qty: p.cut?.count ?? 1, onFold: p.cut?.onFold || null, mirror: !!p.cut?.mirror, mirrorOf: p.mirrorOf || null,
    grainDeg: p.grain?.angle ?? 0, grain: grainText(p.grain?.angle ?? 0), sa: saCell(saText(g, p)), note: p.cutNote || '',
    fabricRole: p.id === 'neckband' ? 'trim' : 'self',
  }))

  // 부품(o.parts = 패턴 상태의 부품 목록): 부자재 표(BOM)·재단표의 부품 조각·봉제 순서의 부품 공정. 없으면 필드도 없음(기존 출력 그대로)
  let partsBlock = null, partPcs = []
  if (o.parts?.length) {
    const ap = applyParts(g, o.parts), saT = (sa) => (sa?.default == null ? '' : `${sa.default / 10}${sa.byEdge ? ` · 일부 변 ${[...new Set(Object.values(sa.byEdge))].map((x) => x / 10).join('/')}` : ''} cm`)
    for (const pc of ap.pieces) pieces.push({ id: pc.id, name: pc.name, qty: pc.cut?.count ?? 1, onFold: null, mirror: false, mirrorOf: null, grainDeg: pc.grain?.angle ?? 0, grain: grainText(pc.grain?.angle ?? 0), sa: saT(pc.sa) || '—',
      note: pc.cut?.purchased ? '사서 쓰는 부자재(재단 안 함)' : `부품 ${pc.partId} · ${pc.host.piece} 위${o.trimPieces !== false ? ' · 사이즈 고정 [가정]' : ''}`, fabricRole: pc.fabricRole === 'trim' ? 'trim' : 'self', partId: pc.partId })
    // 12/14 T1: 재단 조각이 된 부자재(포켓 · 플랩 · 심지). 심지 조각은 부품 조각 목록에 없어 여기서 더한다. o.trimPieces === false(스위치 끔)면 예전 그대로
    partPcs = o.trimPieces === false ? [] : partPieces(g, ap)
    for (const pc of partPcs.filter((x) => x.partType === 'fusing')) pieces.push({ id: pc.id, name: pc.name, qty: pc.cut.count, onFold: null, mirror: false, mirrorOf: null, grainDeg: 0, grain: grainText(0), sa: '없음(완성 크기 재단)',
      note: `부품 ${pc.partId} · ${pc.host} 안쪽 · 사이즈 고정 [가정]`, fabricRole: 'interfacing', partId: pc.partId })
    const steps = new Map()
    for (const o2 of ap.ops) { const k = o2.beforeStep; if (!steps.has(k)) steps.set(k, { beforeStep: k, beforeLabel: o2.beforeLabel, items: [] }); steps.get(k).items.push({ partId: o2.partId, op: o2.op, text: opText(o2), src: o2.src }) }
    partsBlock = { bom: ap.bom.map((b) => ({ name: b.name, spec: b.spec, qty: b.qty, basis: b.basis, partIds: b.partIds })), sewing: [...steps.values()].sort((a, b) => a.beforeStep - b.beforeStep),
      rejected: ap.rejected, summary: ap.summary, estimate: ap.bom.some((b) => b.basis === 'assumed'), detail: bomDetail(ap), ...(partPcs.length ? { gradeNote: GRADE_NOTE } : {}) }
  }

  const list = item === 'shirt' ? SHIRT_POM_LIST : TEE_POM
  const dict = item === 'shirt' ? SHIRT_POM : POM
  const pom = []
  for (const [vk, dk, tk, nameOverride, defOverride] of list) {
    const v = rep.pom?.[vk]
    if (v == null) continue
    const d = dk ? dict[dk] : null
    const tol = tolOf(item, tk)
    const sr = tol ? srcOf(tol.registry, tol.srcId) : null
    pom.push({ key: vk, name: nameOverride || d?.name || vk, valueMm: v, valueCm: cm(v), tolMm: tol?.mm ?? null, tolCm: tol ? cm(tol.mm) : null,
      tolSrc: tol ? { id: tol.srcId, registry: tol.registry, short: sr?.short || tol.srcId } : null, tolEstimate: !!tol?.estimate, tolNote: tol?.note || '',
      method: defOverride || d?.def || '' })
  }

  const all = rep.groups.flatMap((x) => x.checks)
  const judged = rep.summary.pass + rep.summary.warn + rep.summary.fail
  const issues = all.filter((c) => c.status === 'fail' || c.status === 'warn').map((c) => ({ id: c.id, status: c.status, name: c.name, value: c.value, unit: c.unit, expect: c.expect, meaning: c.meaning || '', fix: c.fix || '', notice: !!c.notice }))
  issues.sort((a, b) => (a.status === b.status ? b.notice - a.notice : a.status === 'fail' ? -1 : 1))
  const verdict = { line: `통과 ${rep.summary.pass}/${judged} · 경고 ${rep.summary.warn} · 실패 ${rep.summary.fail}`, judged, pass: rep.summary.pass, warn: rep.summary.warn, fail: rep.summary.fail, issues }

  const fabric = {
    name: fab.presetName || fi.name || '—', fiber: fi.fiber || null, type: fab.type || fi.type || null,
    gsm: fab.gsm ?? fi.gsm ?? null, drapePct: fi.drapePct ?? null,
    stretch: fab.stretch ? { weft: fab.stretch.weft, warp: fab.stretch.warp } : null, trim: fab.trim || null,
    grain: item === 'shirt' ? '우븐: 식서(경사) 방향이 조각 세로' : '니트: 웨일(세로) 방향이 조각 세로, 넥밴드는 가로(신축 방향)',
  }

  // 요척(추정): 겉감 본체만. 넥밴드(립 별도 원단)·심지는 제외 — 폭·소요 근거가 없다 [근거 없음]
  const boxes = g.pieces.filter((p) => !(item === 'tshirt' && p.id === 'neckband')).map((p) => ({ id: p.id, count: p.cut?.count ?? 1, grain: p.grain?.angle ?? 0, ...bboxSA(p) }))
  if (g.cutList) { // 셔츠: 재단표(겉감 수량)가 있으면 그 수량을 따르고, 반전 조각(sleeveL·cuffL)은 재단표에 이미 합쳐져 있어 0으로 둔다
    for (const b of boxes) {
      const p = g.pieces.find((x) => x.id === b.id)
      if (p?.mirrorOf && g.cutList.some((c) => c.piece === p.mirrorOf && c.fabric === 'self')) { b.count = 0; continue }
      const rows = g.cutList.filter((c) => c.piece === b.id && c.fabric === 'self')
      if (rows.length) b.count = rows.reduce((t, c) => t + c.count, 0)
    }
  }
  for (const pc of partPcs.filter((x) => x.fabricRole === 'self')) boxes.push({ id: pc.id, count: pc.cut.count, grain: 0, ...bboxSA(pc) }) // 12/14 T1: 겉감 부자재 조각(포켓 · 플랩)도 요척에
  const y = estimateYield(boxes, o.widthCm || FABRIC_WIDTH_CM)
  const yieldBlock = { ...y, label: '추정', estimate: true, method: `조각 외곽 상자(시접 포함)를 원단 폭 ${y.widthCm}cm에 식서 고정으로 줄 배치. 실제 마커(네스팅)가 아니다`,
    excludes: item === 'tshirt' ? '넥밴드(립 별도 원단) 제외' : '심지 제외' }

  const used = new Map()
  for (const p of pom) if (p.tolSrc) { const s = srcOf(p.tolSrc.registry, p.tolSrc.id); if (s) used.set(`${p.tolSrc.registry}:${s.id}`, { ...s, registry: p.tolSrc.registry }) }
  for (const s of rep.sources || []) used.set(`${item}:${s.id}`, { ...s, registry: item })
  const sources = [...used.values()].sort((a, b) => Number(String(a.id).slice(1)) - Number(String(b.id).slice(1))).map((s) => ({ id: s.id, short: s.short, grade: s.grade, license: s.license }))

  const tp = { version: 'techpack-1', title, pieces, ...(partsBlock ? { bom: partsBlock.bom, sewing: partsBlock.sewing, partsInfo: { rejected: partsBlock.rejected, summary: partsBlock.summary, ...(partsBlock.gradeNote ? { gradeNote: partsBlock.gradeNote } : {}) }, bomDetail: partsBlock.detail } : {}), ...(partsBlock || o.sewSpec === true ? { sewSpec: buildSewSpec(g) } : {}), pom, verdict, fabric, color: colorBlock(o.color), yield: yieldBlock, sources,
    notes: ['공차는 공개된 값만 적었다. 근거가 없는 측정 부위는 `—`로 비웠다.', '요척은 추정값이다(조각 외곽 상자 줄 배치).', ...(item === 'tshirt' ? ['티셔츠 공차는 셔츠 공개 공차의 준용값이다 [추정].'] : [])] }
  // 출력 전 최종 검사(12/3 E): 도면을 다시 재서 판정 + 이 표가 도면과 같은가. 통과하지 못하면 CSV·지시서 출력이 막힌다
  tp.release = finalCheck(g, { body: o.body?.measurements ? o.body : null, parts: o.parts || [], artifact: { techpack: tp } })
  Object.defineProperty(tp, '_garment', { value: g, enumerable: false })
  return tp
}
/** 최종 검사를 통과하지 못한 지시서는 내보내지 않는다 */
export function assertTechpack(tp) { if (tp.release && !tp.release.ok) throw new ReleaseError(tp.release) }

// ---- CSV (UTF-8 BOM, 엑셀 한글 깨짐 방지) ----
const q = (v) => { const s = v == null ? '' : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s }
const row = (...a) => a.map(q).join(',')
export function techpackCsv(tp, { brand } = {}) { // 12/14 B1: brand='papaya'면 첫 줄 표기만 'PAPAYA SLICE · LUNAREA engine 작업지시서'(기본 lunarea = 예전 바이트)
  assertTechpack(tp)
  const csv = csvRaw(tp, brand), bad = tp._garment ? csvFails(tp._garment, csv) : []
  if (bad.length) throw new ReleaseError({ ok: false, sentence: `출력을 멈췄다: ${bad.map((b) => b[1]).slice(0, 3).join(' / ')}`, reasons: bad.map(([id, sentence]) => ({ id, sentence })), warnings: [], request: [] })
  return csv
}
function csvRaw(tp, brand) {
  const t = tp.title, f = tp.fabric
  const L = [row(`${brandHead(brand)} 작업지시서`), row('품목', t.itemName), row('스타일', t.styleName), row('버전', t.version), row('날짜', t.date), row('기준 몸', t.body.label), row('사이즈', t.size), row('원단', t.fabric), '']
  L.push(row('조각 목록'), row('조각', '수량', '골선', '결 방향', '시접', '비고'))
  for (const p of tp.pieces) L.push(row(p.name, p.qty, p.onFold ? '골선' : '', p.grain, p.sa, p.note))
  if (tp.bom?.length) L.push('', row('부자재(BOM)'), row('품목', '규격', '수량', '근거'), ...tp.bom.map((b) => row(b.name, b.spec, b.qty, b.basis === 'assumed' ? '[가정] 샘플 확인' : b.basis === 'source' ? '출처 있음' : b.basis)))
  if (tp.bomDetail?.rows.length) L.push('', row('부자재 상세(조각·위치)'), row('품목', '규격', '수량', '놓인 자리', '근거'), ...tp.bomDetail.rows.map((b) => row(b.name, b.spec, b.qty, b.items.map((i) => `${i.partId} ${/^[^,]*(앞판|뒤판|요크|소매)/.test(i.text) ? '' : (i.pieceName || '') + ' '}${i.text}`.trim()).join(' / '), b.basisText)))
  if (tp.sewSpec?.rows.length) L.push('', row('봉제 사양'), row('솔기', '수', '길이(mm)', '시접', '솔기 종류(ISO 4916)', '스티치(ISO 4915)', 'SPI(1인치당)', '3cm당 땀 수', '근거'), ...tp.sewSpec.rows.map((r) => row(r.name, r.count, r.lengthMm, r.saText, r.isoClass, `${r.stitch} ${r.stitchKo}`, r.spi, r.per3cm, `SPI [가정]${r.basis.cls === 'assumed' ? ' · 종류 [가정]' : ''}`)))
  if (tp.sewing?.length) L.push('', row('봉제 순서(부품 공정)'), row('끼워 넣는 자리', '공정'), ...tp.sewing.flatMap((st) => st.items.map((i) => row(`공정 ${st.beforeStep} 전(${st.beforeLabel})`, `${i.partId} ${i.text}`))))
  L.push('', row('POM'), row('측정 부위', '값(cm)', '공차 ±(cm)', '공차 근거', '측정법'))
  for (const p of tp.pom) L.push(row(p.name, p.valueCm, p.tolCm == null ? '—' : p.tolCm, p.tolSrc ? `${p.tolSrc.id}${p.tolEstimate ? ' [추정]' : ''}` : '—', p.method))
  L.push('', row('판정'), row(tp.verdict.line))
  for (const i of tp.verdict.issues) L.push(row(i.status === 'fail' ? '실패' : '경고', i.name, `${i.value}${i.unit || ''}`, i.expect, ...(i.notice ? [i.meaning] : [])))
  L.push('', row('원단'), row('이름', f.name), row('섬유', f.fiber || '—'), row('중량(g/㎡)', f.gsm ?? '—'), row('처짐(드레이프 %)', f.drapePct ?? '—'), row('결', f.grain))
  if (tp.color) { const c = tp.color; L.push('', row('색(Lab 기준)'), row('구분', '이름', 'L*', 'a*', 'b*', 'sRGB', 'HEX'), row('원단 컬러', c.fabric.name || '—', ...c.fabric.lab, c.fabric.srgb.join(' '), c.fabric.hex), row('스티치 색', c.stitch.name || '—', ...c.stitch.lab, c.stitch.srgb.join(' '), c.stitch.hex), row('원단·스티치 대비', `${c.contrast.ratio}:1`, `ΔE ${c.contrast.deltaE}`, c.contrast.word), row('기준', c.basis)) }
  L.push('', row('요척(추정)'), row('원단 폭(cm)', tp.yield.widthCm), row('필요 길이(m)', tp.yield.lengthM, '추정'), row('방법', tp.yield.method), row('제외', tp.yield.excludes))
  L.push('', row('근거'), ...tp.sources.map((s) => row(s.id, s.short, s.grade)))
  return '﻿' + L.join('\r\n') + '\r\n'
}
