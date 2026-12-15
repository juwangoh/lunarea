// 부품 통합 B(12/2 저녁, docs/parts-1202.md 3절 B): applyParts 결과를 IR·검증·작업지시서·3D가 읽는 형태로 바꾼다. 순수 JS(Node·브라우저 공용).
//  - mergePartsIR(ir, garment, applied): to-ir 결과에 부품 조각(role 'part')·surface/inseam 솔기·ops를 합친 새 IR (입력은 안 바꿈)
//  - irSimOnly(ir): 합친 IR에서 부품을 걷어낸 IR — 시뮬은 12/8 전에 surface 솔기를 풀지 않는다(to-legacy도 같은 규칙으로 걸러냄)
//  - partRows(applied, ir): verifyAll make 줄(부품 규칙 + 부착 솔기 길이·host 검사)
//  - partsTrimData(applied): 3D 그리는 층(app/sim-trim.js, render:'trim')이 읽는 데이터(박음질 경로·리벳 점)
//  - opText(op): 봉제 순서 한 줄 문장
import { r1, polyLen, polyToPolyline } from './geom.mjs'
import { buildHost, insideRule, seamClearRule, placketRule } from './common.mjs'
import { sideRefs } from '../ir/schema.mjs'

const clone = (o) => JSON.parse(JSON.stringify(o))
const SURFACE = new Set(['surface', 'inseam'])
const SIDES = ['top', 'right', 'bottom', 'left']

/** 호스트 조각 id(garment) → IR 조각 id. 같은 id가 있으면 그대로, 없으면 좌·우 접미사를 떼어 찾는다(frontL·frontR → front) */
export function hostInIR(ir, hostId) {
  const have = new Set(ir.pieces.map((p) => p.id))
  if (have.has(hostId)) return hostId
  const base = hostId.replace(/[LR]$/, '')
  return have.has(base) ? base : null
}

/** 부품 조각 → IR 조각. 변 노드 구간이 없는 조각(라벨)은 점 i → i+1 변으로 만든다 */
function pieceOfPart(pc, fabric) {
  const outline = pc.outline.map((n) => ({ x: n.x, y: n.y }))
  const n = outline.length
  const hasSpan = pc.edges?.length && pc.edges.every((e) => Number.isInteger(e.from) && Number.isInteger(e.to))
  const lenOf = (i, j) => Math.hypot(outline[j].x - outline[i].x, outline[j].y - outline[i].y)
  const edges = hasSpan
    ? pc.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, kind: e.kind || 'seam', rev: false, lengthMm: e.lengthMm }))
    : outline.map((_, i) => ({ id: `${pc.id}.${n === 4 ? SIDES[i] : `e${i}`}`, from: i, to: (i + 1) % n, kind: 'seam', rev: false, lengthMm: r1(lenOf(i, (i + 1) % n)) }))
  return {
    id: pc.id, outline, edges, role: 'part', material: { fabric: pc.fabricRole === 'trim' ? 'trim' : fabric }, layers: pc.layers || 1, layer: 2,
    part: pc.partId, sa: clone(pc.sa || {}), cut: clone(pc.cut || {}), host: pc.host?.piece,
  }
}

/** 부품 ops 한 줄 문장(작업지시서 봉제 순서) */
const OPK = { fuse: '심지 붙이기', press: '다림질', topstitch: '박기(탑스티치)', sew: '봉제', turn: '뒤집기', ease: '이즈 넣기', stretch: '늘려 달기' }
export function opText(o) {
  const p = o.param || {}
  const extra = [p.what, p.where, p.method === 'patch' ? '몸판 위에 달기' : p.method, p.note].filter(Boolean).join(' · ')
  return `${OPK[o.op] || o.op}${extra ? ` — ${extra}` : ''}`
}

/**
 * to-ir 결과(IR) + applyParts 결과 → 합친 IR
 * 조각: role 'part'(시뮬 제외) · 솔기: kind 'surface'|'inseam'(a = 부품 조각 변, host = IR 조각, path = 호스트 좌표 경로) · ops: step = 들어갈 자리(그 공정 전)
 */
export function mergePartsIR(ir, garment, applied) {
  const out = clone(ir)
  if (!applied || !(applied.pieces?.length || applied.seams?.length || applied.ops?.length)) return out
  const fabric = ir.meta?.fabricId || garment?.fabric?.presetId || 'self'
  const partOf = new Map(applied.parts.map((p) => [p.id, p]))
  for (const pc of applied.pieces) out.pieces.push(pieceOfPart(pc, fabric))
  const piecesOfPart = (id) => out.pieces.filter((p) => p.part === id)
  for (const s of applied.seams) {
    const host = hostInIR(out, s.host)
    if (!host) continue
    const mine = piecesOfPart(s.partId), first = mine[0]
    const attach = first?.edges.filter((e) => e.kind === 'attach') || []
    const edges = (attach.length ? attach : first?.edges || []).map((e) => ({ piece: first.id, edge: e.id.slice(first.id.length + 1) }))
    const seam = { id: s.id, kind: s.kind, style: s.kind === 'inseam' ? 'label-inseam' : 'patch', a: edges, host, hostPiece: s.host, partId: s.partId, partType: partOf.get(s.partId)?.type, note: s.note, reverse: false }
    if (s.kind === 'surface') seam.path = s.path.map(([x, y]) => [r1(x), r1(y)])
    else seam.hostEdge = s.edge
    out.seams.push(seam)
  }
  const have = new Set(out.pieces.map((p) => p.id))
  const dropped = []
  for (const o of applied.ops) {
    const pcs = [...new Set(o.pieces.map((id) => (have.has(id) ? id : hostInIR(out, id))).filter(Boolean))]
    if (!pcs.length) { dropped.push(`${o.partId} ${o.op}`); continue }
    const op = { op: o.op, pieces: pcs, param: { ...(o.op === 'press' ? { angleDeg: null } : {}), ...(o.param || {}), before: o.before, beforeLabel: o.beforeLabel }, src: `${o.src || 'D01-S27'}${o.op === 'press' ? ' [근거 없음] 다림질 각도' : ''}`, step: o.beforeStep - 0.5, part: o.partId }
    const at = out.ops.findIndex((x) => !x.part && (x.step ?? 0) >= o.beforeStep)
    if (at < 0) out.ops.push(op); else out.ops.splice(at, 0, op)
  }
  out.meta.parts = { ids: applied.parts.map((p) => p.id), pieces: applied.pieces.length, seams: applied.seams.length, ops: applied.ops.length, ...(dropped.length ? { opsDropped: dropped } : {}) }
  return out
}

/** 합친 IR에서 부품을 걷어낸 IR(시뮬 입력) */
export function irSimOnly(ir) {
  const out = clone(ir)
  out.pieces = out.pieces.filter((p) => p.role !== 'part')
  out.seams = out.seams.filter((s) => !SURFACE.has(s.kind))
  out.ops = out.ops.filter((o) => !o.part)
  if (out.meta) delete out.meta.parts
  return out
}

const basisText = (c) => (c.basis === 'none' || c.note === '[근거 없음]' ? '[근거 없음]' : `${c.basis || 'source'}${c.sources?.length ? ' ' + c.sources.join('·') : ''}`)

/** verifyAll make 줄: 부품 규칙(applyParts.checks) + 부착 솔기 검사(길이·host) */
export function partRows(applied, ir, garment = null) {
  const rows = []
  if (!applied) return rows
  for (const c of applied.checks) {
    rows.push({ id: `V1.part.${c.id}`, status: c.status, value: c.value, limit: c.limit ?? c.expect ?? null, basis: basisText(c), reason: c.reason, name: c.name, kind: 'part', partId: c.partId, ...(c.fix ? { fixText: c.fix } : {}) })
  }
  // 12/3 E: 규칙을 놓은 값(place)이 아니라 최종 박음질 경로에서 다시 판정한다
  if (garment) for (const s of applied.seams.filter((x) => x.kind === 'surface' && x.path?.length >= 2)) {
    const part = applied.parts.find((p) => p.id === s.partId), host = buildHost(garment, s.host)
    if (!part || !host) continue
    const path = s.path, gap = Math.max(...path.map((p) => Math.min(...(part.footprint || []).map((f) => polyToPolyline([p, p], [...f, f[0]])))))
    const bad = path.some((p) => !p.every(Number.isFinite)) || !(gap <= 5), st = bad ? 'fail' : gap > 1 ? 'warn' : 'pass'
    rows.push({ id: `V1.partDrawn.${s.id}`, status: st, value: r1(gap), limit: '≤ 1mm(경고 ≤ 5mm)', basis: 'D01-S14 포켓 자리 ±0.5cm', reason: st !== 'pass' ? `${part.id} 박음질 선이 놓은 자리에서 ${r1(gap)}mm 벗어났다` : '박음질 선이 놓은 자리와 같다', kind: 'partDrawn', partId: s.partId })
    const rp = { id: part.id, host, geom: { footprint: path, fps: [path] } }
    for (const rule of [insideRule, ...(part.type === 'patchPocket' ? [seamClearRule, placketRule] : [])]) {
      const c = rule(rp, `${part.id}(도면)`)
      if (c && (c.status === 'fail' || c.status === 'warn') && !applied.checks.some((x) => x.id === `${part.id}.${c.id}` && (x.status === c.status || x.status === 'fail'))) rows.push({ id: `V1.partDrawn.${s.id}.${c.id}`, status: c.status, value: c.value, limit: c.limit, basis: basisText(c), reason: c.reason, name: c.name, kind: 'partDrawn', partId: s.partId })
    }
  }
  const edgeLen = new Map(), pieceIds = new Set(ir.pieces.map((p) => p.id))
  for (const p of ir.pieces) for (const e of p.edges) edgeLen.set(e.id, e.lengthMm)
  for (const s of ir.seams.filter((x) => SURFACE.has(x.kind))) {
    const base = { kind: 'surface', seam: s.id, partId: s.partId }
    if (!pieceIds.has(s.host)) { rows.push({ id: `V1.surface.${s.id}`, status: 'fail', value: null, limit: 'host 조각 존재', basis: 'IR 형식', reason: `부착 솔기 ${s.id}의 호스트 조각 ${s.host}이(가) 없다`, ...base }); continue }
    if (s.kind === 'surface' && !sideRefs(s.a || []).length) { // 12/6 B: 조각 없이 사서 쓰는 테이프(넥 테이프) — 길이는 부품 규칙(목솔기 길이)이 본다
      rows.push({ id: `V1.surface.${s.id}`, status: 'info', value: null, limit: '조각 없음(사서 쓰는 테이프)', basis: 'IR 형식', reason: `${s.partType || '부품'}은(는) 재단 조각 없이 사서 쓰는 테이프라 조각 변과 길이를 맞추지 않는다(길이는 목솔기 길이 규칙)`, ...base })
    } else if (s.kind === 'surface') {
      const la = sideRefs(s.a).reduce((t, r) => t + (edgeLen.get(`${r.piece}.${r.edge}`) || 0), 0)
      const closed = s.path.length >= 3, lp = polyLen(s.path, closed), d = r1(la - lp), ok = Math.abs(d) <= 1
      rows.push({ id: `V1.surface.${s.id}`, status: ok ? 'pass' : 'warn', value: d, limit: '|조각 변 길이 − 박음질 경로| ≤ 1mm', basis: 'S3 (G2 짝 길이와 같은 값)',
        reason: ok ? `${s.partType || '부품'} 박음질 경로 ${r1(lp)}mm가 조각 변 ${r1(la)}mm와 맞는다` : `조각 변 ${r1(la)}mm와 박음질 경로 ${r1(lp)}mm가 ${Math.abs(d)}mm 달라 꿰매면 한쪽이 남는다`, ...base })
    } else {
      const hit = edgeLen.has(s.hostEdge)
      rows.push({ id: `V1.inseam.${s.id}`, status: hit ? 'pass' : 'info', value: hit ? 0 : null, limit: '물릴 옆솔기 변이 IR에 있음', basis: 'IR 형식',
        reason: hit ? `라벨이 ${s.hostEdge} 솔기에 물려 박힌다` : `물릴 솔기 ${s.hostEdge}가 이 IR 변 목록에 없어 위치만 기록(시뮬 대리 조각 이름이 달라서)`, ...base })
    }
  }
  return rows
}

/** 3D 그리는 층 데이터(app/sim-trim.js garment.partsTrim). 좌표 = 호스트 조각 좌표(mm) */
export function partsTrimData(applied) {
  if (!applied) return null
  const typeOf = new Map(applied.parts.map((p) => [p.id, p.type]))
  const paths = applied.seams.filter((s) => s.kind === 'surface' && s.path?.length >= 2).map((s) => ({ id: s.id, partId: s.partId, type: typeOf.get(s.partId), piece: s.host, path: s.path.map(([x, y]) => [r1(x), r1(y)]), closed: s.path.length >= 3 }))
  const discs = applied.marks.filter((m) => m.kind === 'rivet' || m.kind === 'trimButton').map((m, i) => ({ id: `${m.partId}.${i + 1}`, partId: m.partId, type: m.kind === 'trimButton' ? 'button' : 'rivet', piece: m.piece, at: m.at, d: m.d })) // trimButton = 12/6 B 단추 한 개
  return paths.length || discs.length ? { paths, discs } : null
}
