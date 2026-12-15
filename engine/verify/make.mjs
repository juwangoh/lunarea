// ⑧ V1 make(봉제 가능): IR 솔기마다 품목과 무관하게 계산한다(docs/master-engine-v2-1202.md 2절).
// 읽는 것: SimGarment v1(IR)의 조각·변·솔기·ops·meta.simClosures. 품목 이름·조각 id를 모른다.
// 시접 폭은 IR에 없어서, 같은 id 조각이 원본 Garment에 있으면 거기서 읽는다(없으면 info).
// 기존 G·N 검사(geometry.mjs·neck.mjs)는 그대로 둔다. 둘의 판정 비교는 verify/all.mjs compareWithG.
// 줄 형식: { id, status:'pass'|'warn'|'fail'|'info'|'wait', value, limit, basis, reason, fix? }
import { sideRefs, validateIR } from '../ir/schema.mjs'
import { sampleEdges, saOfEdge } from '../draft/sa.mjs'
import { selfIntersectsPoly } from '../draft/validate.mjs'
import { cornerAngle, KNIT_EASE, WOVEN_EASE, capEaseLimits, CAP_SIDE_NOTE } from './geometry.mjs'
import { edgeLen, badNodes, openJoints, r01 } from './measure.mjs'
import { structureRows, STORED } from './structure.mjs'

/** 임계값 한 곳. basis에 근거(출처 id 또는 [근거 없음]) */
export const MAKE_LIMITS = {
  joinMm: { pass: 1, warn: 2, basis: 'S3 (G2 짝 길이와 같은 값)' },
  setInEaseMm: { basis: '[근거 없음] 앞·뒤로 나눈 이즈 한계(G3 앞·뒤와 같은 값)', knit: 'S3·S4 (G3 합과 같은 값)', woven: 'S3 ±2mm · Simon sleevecapEase 0~10% (shirt-01)' },
  angleDeg: { pass: [175, 185], warn: [170, 190], basis: '[근거 없음] 합 180°는 원리(S1·S16), ±5° 폭의 공개 근거 없음' }, // 12/3 E
  stretchRatio: { warnPad: 0.05, basis: 'IR ops stretch.param.ratioRange(없으면 sew-01 §3 0.70~0.85)', fallback: [0.7, 0.85] },
  gatherPct: { max: 25, basis: '[근거 없음] 주름·턱으로 모으는 분량 상한(긴 쪽 대비 %)' },
  partialPct: { max: 3, basis: '[근거 없음] 짧은 쪽이 긴 쪽 안에 달리는 부착(깃↔스탠드 등) 차 상한(%)' },
  minSaMm: { min: 5, basis: '[근거 없음] 봉제 가능한 최소 시접 폭' },
}

const r1 = (v) => (v == null || !Number.isFinite(v) ? v : Math.round(v * 10) / 10)
const inR = (v, [a, b]) => v >= a - 1e-9 && v <= b + 1e-9
export const row = (id, status, value, limit, basis, reason, extra = {}) => ({ id, status, value: r1(value), limit, basis, reason, ...extra })
const ASSUMED = (b) => /\[근거 없음\]|\[튜닝\]/.test(b)
/** 범위 판정. basis가 [근거 없음]이면 fail 대신 warn(검사 틀 check.mjs mk와 같은 규칙) */
function judge(v, pass, warn, basis) {
  const s = inR(v, pass) ? 'pass' : warn && inR(v, warn) ? 'warn' : 'fail'
  return s === 'fail' && ASSUMED(basis) ? 'warn' : s
}

function edgeMaps(ir) {
  const piece = new Map(), edge = new Map()
  for (const p of ir.pieces) { piece.set(p.id, p); for (const e of p.edges) edge.set(e.id, { p, e, len: edgeLen(p, e) }) } // len = 윤곽에서 다시 잰 길이(12/3 E)
  return { piece, edge }
}
const keyOf = (r) => `${r.piece}.${r.edge}`

/** 변 참조의 솔기 방향 시작·끝 모서리 각(도). e.rev(그린 방향 ≠ 정규 방향) XOR r.rev(솔기에서 뒤집음) */
function endCorners(p, e, r) {
  const i = p.edges.indexOf(e), n = p.edges.length
  const prev = p.edges[(i - 1 + n) % n], next = p.edges[(i + 1) % n]
  const nm = (x) => x.id.slice(p.id.length + 1)
  const atFrom = () => cornerAngle(p, nm(prev), nm(e)), atTo = () => cornerAngle(p, nm(e), nm(next))
  const fwd = !!e.rev === !!r.rev
  return fwd ? { start: atFrom(), end: atTo() } : { start: atTo(), end: atFrom() }
}

/**
 * @param ir SimGarment v1
 * @param opts.garment 원본 Garment(시접 폭·가드) · opts.guards 품목 handles.mjs의 가드 목록 · opts.body 몸(가드가 몸 기준일 때)
 * @returns {{ rows, summary, status }}
 */
export function verifyMake(ir, { garment = null, guards = [], body = null } = {}) {
  const rows = []
  const { edge } = edgeMaps(ir)
  if (garment?.pieces && garment.seams) rows.push(...structureRows(garment)) // 최종 도면 ↔ 제작 명세(12/3 E)
  let irErr; try { irErr = validateIR(ir).filter((m) => !/길이 차 /.test(m)) } catch (e) { irErr = [e.message] }
  rows.push(row('V1.irForm', irErr.length ? 'fail' : 'pass', irErr.length, 'IR 형식 오류 0', 'engine/ir/schema.mjs', irErr.length ? `봉제 데이터가 맞지 않는다: ${irErr.slice(0, 3).join(' / ')}` : '조각·솔기·공정이 서로 맞는다', { kind: 'ir' }))
  const closures = new Set(ir.meta?.simClosures || [])
  const opsOf = (sid, op) => (ir.ops || []).filter((o) => o.op === op && o.seams?.includes(sid))

  // ---- 닫힘·교차(조각마다) ----
  for (const p of ir.pieces) {
    const n = p.edges.length
    const gaps = openJoints(p), bad = badNodes(p)
    if (bad || !n) { rows.push(row(`V1.closed.${p.id}`, 'fail', gaps, '변 끊김 0', 'S16', `${p.id} 윤곽에 숫자가 아닌 점이 ${bad}개 있거나 변이 없다`, { kind: 'closed', piece: p.id })); continue }
    rows.push(row(`V1.closed.${p.id}`, gaps ? 'fail' : 'pass', gaps, '변 끊김 0', 'S16', gaps ? `${p.id} 윤곽 변이 ${gaps}곳 끊겨 자를 수 없다` : '윤곽이 닫혀 있다', { kind: 'closed', piece: p.id }))
    const poly = sampleEdges(p, 6).flatMap((s) => s.pts.slice(0, -1))
    const x = poly.length > 3 && selfIntersectsPoly(poly)
    rows.push(row(`V1.cross.${p.id}`, x ? 'fail' : 'pass', x ? 1 : 0, '자기 교차 0', 'S16', x ? `${p.id} 선이 스스로 교차해 자를 수 없다` : '선이 교차하지 않는다', { kind: 'cross', piece: p.id }))
  }

  // IR 저장 길이 ↔ 윤곽(시뮬·재단이 같은 길이를 읽는가). Garment가 있으면 structureRows가 이미 본다
  if (!garment) for (const p of ir.pieces) { const w = Math.max(0, ...p.edges.map((e) => Math.abs(edge.get(e.id).len - e.lengthMm))), st = w <= STORED.pass ? 'pass' : w <= STORED.warn ? 'warn' : 'fail'; rows.push(row(`V1.stored.${p.id}`, st, w, `≤ ${STORED.pass}mm`, STORED.basis, st === 'pass' ? '기록된 길이 = 윤곽 길이' : `${p.id}의 기록된 길이가 윤곽과 ${w.toFixed(1)}mm 다르다`, { kind: 'stored', piece: p.id })) }

  // 소매산 이즈 합: 소매 한 장의 set-in 솔기를 묶는다(앞·뒤 나누는 점은 패턴마다 다름). 원단이 우븐이면 우븐 한계
  const woven = (garment?.fabric?.type || ir.meta?.fabricProps?.type) === 'woven' || (!garment && ir.meta?.item === 'shirt'), T = woven ? WOVEN_EASE : KNIT_EASE, sets = new Map()
  for (const s of ir.seams) if (s.style === 'set-in') { const k = sideRefs(s.a)[0].piece; if (!sets.has(k)) sets.set(k, { la: 0, lb: 0, ids: [] }); const q = sets.get(k), sum = (x) => sideRefs(x).reduce((t, r) => t + (edge.get(keyOf(r))?.len ?? NaN), 0); q.la += sum(s.a); q.lb += sum(s.b); q.ids.push(s.id) }
  for (const [pid, q] of sets) {
    const L = capEaseLimits(T, q.lb).total, d = r01(q.la - q.lb), basis = woven ? MAKE_LIMITS.setInEaseMm.woven : MAKE_LIMITS.setInEaseMm.knit, st = Number.isFinite(d) ? judge(d, L.pass, L.warn, basis) : 'fail'
    rows.push(row(`V1.capEase.${pid}`, st, d, `이즈 합 ${L.pass[0]}~${r1(L.pass[1])}mm`, basis, d < 0 ? `소매산이 진동보다 ${(-d).toFixed(1)}mm 짧다${st === 'fail' ? ' — 달면 몸판이 오그라든다' : ''}` : `소매산 이즈 합 ${d.toFixed(1)}mm${st === 'pass' ? '' : ' — 주름이 생긴다'}`, { kind: 'capEase', seam: q.ids.join(','), la: r1(q.la), lb: r1(q.lb), mode: 'set-in-total' }))
  }

  // ---- 솔기마다 ----
  for (const s of ir.seams) {
    if (s.kind === 'surface' || s.kind === 'inseam') continue // 부품 부착 솔기(12/2 B): 짝 변이 없다. 줄은 engine/parts/merge.mjs partRows가 낸다
    const A = sideRefs(s.a), B = sideRefs(s.b)
    const ok = [...A, ...B].every((r) => edge.has(keyOf(r)))
    if (!ok) { rows.push(row(`V1.len.${s.id}`, 'fail', null, '변 참조 존재', 'IR 형식', `솔기 ${s.id}가 없는 변을 가리킨다`, { kind: 'len', seam: s.id })); continue }
    if (closures.has(s.id)) { rows.push(row(`V1.len.${s.id}`, 'info', 0, '—', 'IR meta.simClosures', '시뮬 전용 이음(실제 봉제 아님: 여밈 겹침)', { kind: 'len', seam: s.id })); continue }
    const la = A.reduce((t, r) => t + edge.get(keyOf(r)).len, 0), lb = B.reduce((t, r) => t + edge.get(keyOf(r)).len, 0)
    // 판정은 윤곽에서 잰 차. 저장 길이로 본 차가 더 크면(시뮬·지시가 읽는 값이 어긋남) 그 차로 판정한다
    const sl = (R) => R.reduce((t, r) => t + edge.get(keyOf(r)).e.lengthMm, 0), dm = r01(la - lb), ds = r01(sl(A) - sl(B))
    const diff = Number.isFinite(dm) && Math.abs(ds - dm) > STORED.warn && Math.abs(ds) > Math.abs(dm) ? ds : dm, longer = Math.max(la, lb)
    const stretch = opsOf(s.id, 'stretch')[0], ease = opsOf(s.id, 'ease')[0]
    // 1) 짝 변 길이
    if (stretch) {
      const L = MAKE_LIMITS.stretchRatio, range = stretch.param?.ratioRange || L.fallback, ratio = Math.min(la, lb) / longer
      const st = judge(ratio, range, [range[0] - L.warnPad, range[1] + L.warnPad], stretch.src || L.basis)
      rows.push(row(`V1.len.${s.id}`, st, +ratio.toFixed(3), `${range[0]}~${range[1]}(늘려 달기 비)`, stretch.src || L.basis,
        st === 'pass' ? `늘려 다는 비 ${ratio.toFixed(3)}` : ratio > range[1] ? '밴드가 길어 넥라인이 들뜨고 물결친다' : '밴드가 짧아 몸판이 당기고 오그라든다', { kind: 'len', seam: s.id, la: r1(la), lb: r1(lb), mode: 'stretch' }))
    } else if (s.style === 'set-in') {
      const L = { ...capEaseLimits(T, lb).side, basis: MAKE_LIMITS.setInEaseMm.basis }, st = judge(diff, L.pass, L.warn, L.basis)
      rows.push(row(`V1.len.${s.id}`, st, diff, `이즈 ${L.pass[0]}~${L.pass[1]}mm`, L.basis,
        diff < 0 ? `소매산이 진동보다 ${(-diff).toFixed(1)}mm 짧다` : `이즈 ${diff.toFixed(1)}mm${st === 'pass' ? '' : ' — 퍼커링이 생긴다'}`, { kind: 'len', seam: s.id, la: r1(la), lb: r1(lb), mode: 'set-in', note: CAP_SIDE_NOTE }))
    } else if (ease) {
      const L = MAKE_LIMITS.gatherPct, pct = (100 * Math.abs(diff)) / longer, st = judge(pct, [0, L.max], null, L.basis)
      rows.push(row(`V1.len.${s.id}`, st, pct, `모으는 분량 ≤ ${L.max}%`, L.basis, `${Math.abs(diff).toFixed(1)}mm(${pct.toFixed(1)}%)를 주름·턱으로 모아 단다`, { kind: 'len', seam: s.id, la: r1(la), lb: r1(lb), mode: 'gather' }))
    } else if (s.kind === 'join' || Math.abs(diff) <= MAKE_LIMITS.joinMm.warn) {
      const L = MAKE_LIMITS.joinMm, st = judge(Math.abs(diff), [0, L.pass], [0, L.warn], L.basis)
      rows.push(row(`V1.len.${s.id}`, st, diff, `|차| ≤ ${L.pass}mm`, L.basis, st === 'pass' ? '짝 변 길이가 맞는다' : `${s.id}를 꿰매면 한쪽이 ${Math.abs(diff).toFixed(1)}mm 남아 주름·밀림이 생긴다`, { kind: 'len', seam: s.id, la: r1(la), lb: r1(lb), mode: 'join' }))
    } else {
      const L = MAKE_LIMITS.partialPct, pct = (100 * Math.abs(diff)) / longer, st = judge(pct, [0, L.max], null, L.basis)
      rows.push(row(`V1.len.${s.id}`, st, pct, `짧은 쪽 차 ≤ ${L.max}%`, L.basis, `짧은 쪽(${r1(Math.min(la, lb))}mm)이 긴 쪽 안에 ${Math.abs(diff).toFixed(1)}mm 남기고 달린다`, { kind: 'len', seam: s.id, la: r1(la), lb: r1(lb), mode: 'partial' }))
    }
    // 2) 솔기 끝 각도 합(평면으로 이어지는 join 솔기만)
    if (s.kind === 'join') {
      const a0 = endCorners(edge.get(keyOf(A[0])).p, edge.get(keyOf(A[0])).e, A[0]), a1 = endCorners(edge.get(keyOf(A.at(-1))).p, edge.get(keyOf(A.at(-1))).e, A.at(-1))
      let b0 = endCorners(edge.get(keyOf(B[0])).p, edge.get(keyOf(B[0])).e, B[0]), b1 = endCorners(edge.get(keyOf(B.at(-1))).p, edge.get(keyOf(B.at(-1))).e, B.at(-1))
      let bs = b0.start, be = b1.end
      if (s.reverse) { bs = b1.end; be = b0.start }
      const L = MAKE_LIMITS.angleDeg
      // 맞닿는 끝의 이웃 변 종류(진동↔진동, 밑단↔밑단)가 서로 다르고 뒤집으면 맞으면 거꾸로 박는 솔기다(기하: 꿰맨 뒤 그 이웃끼리 이어져야 한다)
      const nk = (r, end) => { const { p, e } = edge.get(keyOf(r)), i = p.edges.indexOf(e), n = p.edges.length, fwd = !!e.rev === !!r.rev, prev = p.edges[(i - 1 + n) % n].kind, next = p.edges[(i + 1) % n].kind; return (end === 'start') === fwd ? prev : next }
      const ka = [nk(A[0], 'start'), nk(A.at(-1), 'end')], kb0 = [nk(B[0], 'start'), nk(B.at(-1), 'end')], kb = s.reverse ? [...kb0].reverse() : kb0
      if (ka[0] !== ka[1] && kb[0] === ka[1] && kb[1] === ka[0]) rows.push(row(`V1.dir.${s.id}`, 'fail', 1, '솔기 방향', '기하', `솔기 ${s.id}가 거꾸로 이어진다(한쪽 시작이 다른 쪽 끝과 만난다)`, { kind: 'dir', seam: s.id }))
      for (const [end, a, b] of [['start', a0.start, bs], ['end', a1.end, be]]) {
        if (a == null || b == null) continue
        if (Math.abs(a - 180) <= 5 && Math.abs(b - 180) <= 5) { rows.push(row(`V1.angle.${s.id}.${end}`, 'pass', 180, '변 가운데', '기하', '양쪽 모두 변이 곧게 이어지는 자리(플리트 나눔점)라 솔기 끝이 아니다', { kind: 'angle', seam: s.id, parts: [r1(a), r1(b)] })); continue }
        const sum = a + b, st = judge(sum, L.pass, L.warn, L.basis)
        rows.push(row(`V1.angle.${s.id}.${end}`, st, sum, '180 ± 5°', L.basis, st === 'pass' ? '꿰맨 뒤 선이 이어진다' : `꿰맨 뒤 솔기 ${s.id} ${end === 'start' ? '시작' : '끝'}에서 선이 ${Math.abs(sum - 180).toFixed(1)}° 꺾인다`, { kind: 'angle', seam: s.id, parts: [r1(a), r1(b)] }))
      }
    }
    // 3) 시접 폭(IR에 없음 → 같은 id 원본 조각에서)
    const sas = []
    let missing = 0
    for (const r of [...A, ...B]) {
      const gp = garment?.pieces?.find((p) => p.id === r.piece), ge = gp?.edges.find((e) => e.id === keyOf(r))
      if (!gp?.seamAllowance || !ge) { missing++; continue }
      sas.push(saOfEdge(gp.seamAllowance, ge))
    }
    const L = MAKE_LIMITS.minSaMm
    if (!sas.length) rows.push(row(`V1.sa.${s.id}`, 'info', null, `≥ ${L.min}mm`, L.basis, 'IR에 시접 폭이 없고 같은 id 원본 조각도 없어 읽지 못함', { kind: 'sa', seam: s.id }))
    else {
      const min = Math.min(...sas), st = judge(min, [L.min, Infinity], null, L.basis)
      rows.push(row(`V1.sa.${s.id}`, st, min, `≥ ${L.min}mm`, L.basis, st === 'pass' ? `시접 ${[...new Set(sas)].join('·')}mm` : `시접 ${min}mm로 꿰맬 자리가 모자란다`, { kind: 'sa', seam: s.id, widths: sas, unread: missing }))
    }
  }

  // ---- 품목 가드(handles.mjs 선언). check(g, body) → {value, min, detail}. 몸이 없으면 info. 한계 멈춤에 쓰려고 fail을 낸다(basis에 근거·[튜닝] 표시) ----
  for (const g of guards) {
    const c = garment && g.check ? g.check(garment, body) : null
    if (!c) { rows.push(row(`V1.guard.${g.id}`, 'info', null, '—', g.basis, `${g.name}: 몸이 없어 판정하지 않음`, { kind: 'guard' })); continue }
    const st = Number.isFinite(c.value) && c.value >= c.min ? 'pass' : 'fail'
    rows.push(row(`V1.guard.${g.id}`, st, c.value, `≥ ${c.min.toFixed(1)}mm`, g.basis, st === 'pass' ? `${g.name} ${c.value.toFixed(0)}mm` : g.say ? g.say(c) : `${g.name} ${c.value.toFixed(0)}mm(필요 ${c.min.toFixed(0)}mm), ${g.reason}`,
      { kind: 'guard', detail: c.detail, ...(g.fix ? { fix: g.fix } : {}) }))
  }
  return pack(rows)
}

export function pack(rows) {
  const summary = { total: rows.length, pass: 0, warn: 0, fail: 0, info: 0, wait: 0 }
  for (const r of rows) summary[r.status]++
  const status = summary.fail ? 'fail' : summary.warn ? 'warn' : summary.pass ? 'pass' : summary.wait ? 'wait' : 'info'
  return { status, summary, rows }
}
