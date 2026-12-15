// 부품 목록 편집(add|move|remove) + 이력 문장 + 정의 목록. 부품 통합 B(docs/parts-1202.md 3절). 순수 JS.
// 패턴 상태 = 입력값 + parts 목록. 이 함수는 목록만 바꿔 돌려주고, 버전 쌓기는 engine/state.mjs editParts가 한다.
import { applyParts, PARTS, ALL_PARTS } from './index.mjs'
import { placeFromPoint } from './drop.mjs'
import { buttonLayout } from '../draft/shirt/geometry.mjs'

const cm = (mm) => `${Math.round(mm) / 10}`
const PREFIX = { patchPocket: 'P', pocketFlap: 'F', buttons: 'B', rivet: 'R', button: 'K', fusing: 'I', neckTape: 'T' }
const PIECE_KO = { front: '앞판', back: '뒤판', frontL: '왼 앞판', frontR: '오른 앞판', yoke: '요크', sleeveR: '소매', sleeveL: '왼 소매', cuffR: '커프', collar: '칼라', collarStand: '칼라 스탠드' }

/** 화면용 이름 */
export function partName(rp) {
  if (rp.type === 'patchPocket') return rp.params.use === 'hand' ? '손 포켓' : '가슴 포켓'
  if (rp.type === 'label') return rp.params.kind === 'care' ? '케어 라벨' : rp.params.kind === 'size' ? '사이즈 라벨' : '메인 라벨'
  if (rp.type === 'button') return `단추 ${rp.params.ligne}L`
  return { pocketFlap: '포켓 플랩', buttons: '단추', rivet: '리벳', fusing: '보강 심지', neckTape: '넥 테이프' }[rp.type] || rp.type
}
const sideOf = (rp) => {
  const pl = rp.place || {}
  if (pl.piece === 'frontL') return '좌'
  if (pl.piece === 'frontR') return '우'
  return pl.side === 'R' || (pl.side == null && pl.mirror) ? '우' : '좌'
}
/** 괄호 안 설명: 가슴 포켓 → "좌, CF에서 7cm" */
export function detail(rp, byId = {}) {
  const p = rp.params, pl = rp.place
  switch (rp.type) {
    case 'patchPocket': return `${sideOf(rp)}, CF에서 ${cm(pl.xMm)}cm`
    case 'pocketFlap': { const pk = byId[p.pocketId]; return pk ? `${sideOf(pk)} 포켓 위` : '포켓 위' }
    case 'rivet': { const pk = byId[p.pocketId]; return `${pk ? sideOf(pk) + ' ' : ''}포켓 모서리 ${p.corners?.length ?? 2}개` }
    case 'buttons': return `${p.count}개, 첫 단추 밴드 아래 ${Math.round(p.firstFromBandMm)}mm, 간격 ${Math.round(p.spacingMm * 10) / 10}mm`
    case 'label': return p.kind === 'care' ? `옆솔기, 밑단 위 ${cm(pl.yMm)}cm` : `뒷목 아래 ${cm(pl.yMm)}cm`
    case 'button': case 'fusing': return `${PIECE_KO[pl.piece] || pl.piece}, 중심에서 ${cm(Math.abs(pl.xMm))}cm · 위에서 ${cm(pl.yMm)}cm`
    case 'neckTape': return `${PIECE_KO[pl.piece] || pl.piece} 뒷목 둘레`
    default: return ''
  }
}
const sentence = (verb, rp, byId, detailText) => `${partName(rp)} ${verb} (${detailText ?? detail(rp, byId)})`
const byIdOf = (ap) => Object.fromEntries(ap.parts.map((r) => [r.id, { ...r, params: r.params, place: r.place }]))

/** 간격(mm) → 엔진이 그 간격에 가장 가깝게 맞추는 단추 수 */
function countForSpacing(g, spacing) {
  const plk = g.measured.length - g.derived.frontNeckDepthMm
  let best = null
  for (let n = 4; n <= 12; n++) { const d = Math.abs(buttonLayout(plk, n).raw - spacing); if (!best || d < best.d) best = { n, d } }
  return best.n
}
/** 저장용 params: 단추의 간격·첫 단추는 엔진 계산값이라 저장하지 않는다(개수만 엔진 입력) */
function cleanParams(g, type, params = {}) {
  const o = { ...params }
  if (type === 'buttons') {
    if (o.spacingMm != null && o.count == null) o.count = countForSpacing(g, Number(o.spacingMm))
    delete o.spacingMm; delete o.firstFromBandMm
  }
  return o
}
const nextId = (parts, type, params) => {
  const pre = type === 'label' ? (params?.kind === 'care' ? 'C' : 'M') : PREFIX[type] || type
  let n = 1; while (parts.some((p) => p.id === `${pre}${n}`)) n++
  return `${pre}${n}`
}

/** 요청의 side·cfMm 같은 편의 값을 place로 */
function placeOfRequest(g, type, req) {
  const pl = { ...(req.place || {}) }
  if (req.cfMm != null) pl.xMm = Number(req.cfMm)
  if (req.yMm != null) pl.yMm = Number(req.yMm)
  if (req.side && (type === 'patchPocket' || type === 'label')) {
    const R = req.side === '우' || req.side === 'R'
    if (type === 'label') pl.side = R ? 'R' : 'L'
    else if (g.item === 'shirt') pl.piece = R ? 'frontR' : 'frontL'
    else pl.mirror = R
  }
  return pl
}

/**
 * @param g garment  @param parts 현재 목록  @param action {action:'add'|'move'|'remove', type?, id?, params?, place?, side?, cfMm?, yMm?, dxMm?, dyMm?}
 * @returns {{ok, ask?, parts, label, options?, applied}}  options = 엔진 입력으로 넘길 값(단추 개수)
 */
export function editParts(g, parts, action) {
  const list = parts.map((p) => ({ ...p }))
  const fail = (ask) => ({ ok: false, ask, parts })
  // 12/6 B 끌어다 놓기: at = {piece, x, y}(호스트 조각 좌표 mm, 부자재 중심) → 부품별 place로. strict = 규칙 실패면 놓지 않고 이유 한 줄
  let note = null
  if (action?.at && (action.action === 'add' || action.action === 'move')) {
    const cur = action.action === 'move' ? list.find((p) => p.id === action.id) : null
    if (action.action === 'move' && !cur) return fail(`부품 ${action.id ?? ''}을(를) 찾지 못했습니다.`)
    const d = placeFromPoint(g, list, { type: cur ? cur.type : action.type, params: cur ? cur.params : action.params, piece: action.at.piece, x: action.at.x, y: action.at.y, id: cur?.id })
    if (d.reject) return fail(d.reject)
    note = d.note || null
    if (d.convert) action = { ...d.convert, strict: action.strict }
    else if (cur) action = { action: 'move', id: cur.id, place: { ...d.place }, strict: action.strict, replacePlace: true }
    else { const { at, ...rest } = action; action = { ...rest, type: d.type, params: d.params, place: d.place } }
  }
  const act = action?.action
  if (!['add', 'move', 'remove'].includes(act)) return fail('action은 add·move·remove 중 하나여야 합니다.')
  let next, label, touched
  if (act === 'add') {
    const type = action.type
    if (!ALL_PARTS[type]) return fail(`부품 종류는 ${Object.keys(ALL_PARTS).join(', ')} 중에서 고릅니다.`)
    if (type === 'buttons' && list.some((p) => p.type === 'buttons')) return fail('단추 부품은 이미 있습니다. 개수·간격은 move로 고치세요(엔진 입력 단추 수로 반영됩니다).')
    const params = cleanParams(g, type, action.params)
    if ((type === 'pocketFlap' || type === 'rivet') && params.pocketId == null) {
      const pk = list.find((p) => p.type === 'patchPocket'); if (pk) params.pocketId = pk.id
    }
    const id = action.id || nextId(list, type, params)
    if (list.some((p) => p.id === id)) return fail(`부품 id ${id}가 이미 있습니다.`)
    const entry = { type, id, params }
    const place = placeOfRequest(g, type, action); if (Object.keys(place).length) entry.place = place
    next = [...list, entry]; touched = id
  } else {
    const i = list.findIndex((p) => p.id === action.id)
    if (i < 0) return fail(`부품 ${action.id ?? ''}을(를) 찾지 못했습니다.`)
    touched = list[i].id
    if (act === 'remove') next = list.filter((p) => p.id !== touched && p.params?.pocketId !== touched) // 포켓을 빼면 플랩·리벳도 함께
    else {
      const cur = applyParts(g, list), rp = cur.parts.find((r) => r.id === touched)
      if (!rp) return fail(`부품 ${touched}은(는) 지금 놓을 수 없는 상태라 옮길 수 없습니다. 제거 후 다시 추가하세요.`)
      const e = { ...list[i] }
      e.params = cleanParams(g, e.type, { ...(e.params || {}), ...(action.params || {}) })
      const pl = action.replacePlace ? { ...action.place } : { ...(e.place || {}), ...placeOfRequest(g, e.type, action) }
      if (action.dxMm != null || action.dyMm != null) { pl.xMm = (pl.xMm ?? rp.place.xMm) + (Number(action.dxMm) || 0); pl.yMm = (pl.yMm ?? rp.place.yMm) + (Number(action.dyMm) || 0) }
      if (Object.keys(pl).length) e.place = pl
      next = list.map((p, k) => (k === i ? e : p))
    }
  }
  const before = applyParts(g, parts), after = applyParts(g, next)
  const bId = byIdOf(before), aId = byIdOf(after)
  if (act !== 'remove') {
    const rej = after.rejected.find((r) => r.id === touched)
    if (rej) return fail(rej.reason)
    if (action.strict) { // 끌어 놓기: 이 부품의 규칙이 하나라도 실패면 놓지 않는다(버전 안 만듦)
      const bad = after.checks.find((c) => c.partId === touched && c.status === 'fail')
      if (bad) { // 이유 문장의 부품 id(K2·P1)를 이름으로: "단추 K2이(가)" → "단추 14L이(가)", "부품(P1)" → "부품(가슴 포켓)"
        let why = String(bad.reason)
        for (const r of after.parts) why = why.replace(new RegExp(`\\S+ ${r.id}(?![\\w])`, 'g'), partName(r)).replace(new RegExp(`\\(${r.id}\\)`, 'g'), `(${partName(r)})`)
        return fail(why)
      }
    }
  }
  if (act === 'add') label = sentence('추가', aId[touched], aId)
  else if (act === 'remove') {
    const rp = bId[touched], gone = parts.filter((p) => p.id !== touched && !next.some((n) => n.id === p.id)).length
    label = sentence('제거', rp, bId) + (gone ? ` · 딸린 부품 ${gone}개도 제거` : '')
  } else label = sentence('이동', aId[touched], aId, `${detail(bId[touched], bId)} → ${detail(aId[touched], aId)}`)
  if (act === 'move' && aId[touched].type === 'buttons') label = sentence('수정', aId[touched], aId, `${detail(bId[touched], bId)} → ${detail(aId[touched], aId)}`)
  const bt = after.parts.find((r) => r.type === 'buttons')
  const options = act !== 'remove' && bt && bt.params.count !== g.options?.buttons ? { buttons: bt.params.count } : undefined
  if (note) label += ` · ${note}`
  return { ok: true, parts: next, label, options, applied: after, touched, note }
}

/** GET /api/parts/defs: 부품 종류마다 기본값·놓을 수 있는지 */
export function partsDefs(g, parts = []) {
  const cur = applyParts(g, parts)
  const defs = Object.values(PARTS).map((d) => {
    const probe = applyParts(g, [...parts, { type: d.type, id: '__probe' }])
    const rej = probe.rejected.find((r) => r.id === '__probe')
    const rp = probe.parts.find((r) => r.id === '__probe')
    return { type: d.type, label: d.label, hosts: d.hosts, render: d.render, rules: d.rules.length, hasPiece: d.type !== 'buttons' && d.type !== 'rivet',
      available: !rej, why: rej?.reason || null, singleton: d.type === 'buttons', defaults: rp ? rp.params : d.defaults({}, g, { parts: [...parts], raw: () => null }), defaultPlace: rp?.place || null }
  })
  // fps·host·bom은 12/6 B 끌어다 놓기 팔레트용(추가 필드, 디테일 카드는 읽지 않음)
  return { item: g.item, defs, parts: cur.parts.map((r) => ({ id: r.id, type: r.type, name: partName(r), detail: detail(r, byIdOf(cur)), params: r.params, place: r.place, host: r.host, fps: r.footprint })), summary: cur.summary, rejected: cur.rejected,
    bom: cur.bom.map((b) => ({ name: b.name, spec: b.spec, qty: b.qty, basis: b.basis, partIds: b.partIds })) }
}
