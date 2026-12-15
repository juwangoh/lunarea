// ⑧ 검증 엔진 하나의 보고서: verifyAll(garment, ir, {body, sim?}) → { make, wear, toile, range } (docs/master-engine-v2-1202.md 2절)
// 각 단 = { status, summary, rows }. 줄 = { id, status, value, limit, basis, reason, fix? }. fix = { handle?, input? }(고칠 핸들·입력값).
// make(V1) = IR 솔기 검사(make.mjs). 기존 G 검사와 판정 비교표 = make.compare
// wear(V2) = 기존 B 검사(garment.verification) + 신장 맵(strain.mjs)
// toile(V3) = toile.mjs: 시뮬 결과(opts.simResult)가 이 패턴의 것일 때만 정착·관통·솔기 틈 판정. 동작·가상 실측은 '대기'
// classes = classify.mjs: 모든 검사를 A 제작 불가 · B 착용·핏 경고 · C 표준에서 벗어남으로 나눈 요약(12/3). 각 줄에도 cls·stops를 단다
// range(V0) = engine/sweep/range.mjs rangeCheck 결과(opts.range)를 받는다. range.mjs는 Node fs를 써서 여기서 부르지 않는다 — 서버·MCP가 verify/range-cache.mjs rangeFor로 만들어 넘긴다
import { verifyMake, pack, row } from './make.mjs'
import { exceptionRow, preChecks } from './structure.mjs'
import { strainRows } from './strain.mjs'
import { verifyToile } from './toile.mjs'
import { classifyAll, classifyCheck } from './classify.mjs'
import { simInputHash } from '../sim/input-hash.mjs'
import { mergePartsIR, partRows } from '../parts/merge.mjs' // 부품 통합 B(12/2): 부품 조각·부착 솔기·규칙을 make 줄에 합친다

/** 기존 검사 → 줄 형식 */
export const fromCheck = (c, fix) => ({ id: c.id, status: c.status, value: c.value, limit: c.expect || null, basis: `${c.basis || 'source'}${c.sources?.length ? ' ' + c.sources.join('·') : ''}`, reason: c.meaning || c.name, name: c.name, ...(fix ? { fix } : {}) })

/** 핸들 선언의 fixFor(검사 id 목록) → 그 검사를 고칠 핸들·입력 */
export function fixOf(id, handles = []) {
  const h = handles.find((x) => (x.fixFor || []).some((p) => id === p || id.startsWith(p + '.')))
  return h ? { handle: h.id, input: h.param } : undefined
}

const ORDER = { fail: 0, warn: 1, pass: 2, info: 3, wait: 4 }
const worst = (list) => list.reduce((w, s) => (ORDER[s] < ORDER[w] ? s : w), 'info')

/** 기존 G 검사와 V1을 같은 범주로 묶어 판정 비교. 다르면 same:false */
export function compareWithG(gChecks, v1Rows) {
  const CATS = [
    ['닫힘·교차', /^G1\./, /^V1\.(closed|cross)\./],
    ['짝 변 길이·이즈', /^G[23]\./, /^V1\.len\./],
    ['솔기 끝 각도', /^G4\.corner\./, /^V1\.angle\./],
    ['시접 폭', /^G6\./, /^V1\.sa\./],
  ]
  return CATS.map(([cat, gre, vre]) => {
    const g = gChecks.filter((c) => gre.test(c.id) && c.status !== 'info'), v = v1Rows.filter((r) => vre.test(r.id) && r.status !== 'info')
    const gs = g.length ? worst(g.map((c) => c.status)) : '없음', vs = v.length ? worst(v.map((r) => r.status)) : '없음'
    const gBad = g.filter((c) => c.status !== 'pass').map((c) => `${c.id} ${c.status} ${c.value}`)
    const vBad = v.filter((r) => r.status !== 'pass').map((r) => `${r.id} ${r.status} ${r.value}`)
    return { category: cat, G: gs, V1: vs, same: gs === vs, gCount: g.length, v1Count: v.length, gBad, v1Bad: vBad }
  })
}

/**
 * @param garment draft 결과 Garment(verification 포함이면 B 검사를 그대로 가져온다)
 * @param ir SimGarment v1
 * @param opts.body 몸 프리셋 · opts.sim strainMap 입력(simFromCache().input) · opts.guards 품목 가드 · opts.handles 품목 핸들(fix 연결)
 * @param opts.parts applyParts 결과(없으면 부품 없음): IR에 부품 조각·surface 솔기를 합쳐 V1을 돌리고 부품 규칙 줄(V1.part.*)·부착 솔기 줄(V1.surface.*)을 make에 더한다
 * @param opts.simResult 시뮬 판정 입력(toile.mjs simResultOf·simResultFromDone). 없으면 toile '대기'. garment·body로 만든 해시와 다르면 판정하지 않는다
 * @param opts.fabric 원단 프리셋(si: KES 값, 니트 신장 기준) · opts.range rangeCheck 결과(없으면 '대기') · opts.rangeNote 대기 이유
 */
export function verifyAll(garment, ir, { body = null, sim = null, simResult = null, guards = [], handles = [], fabric = null, range: rc = null, rangeNote = null, parts = null } = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0
  // V1
  const hasParts = !!(parts && (parts.parts?.length || parts.rejected?.length))
  let irM = ir, make
  try { irM = hasParts ? mergePartsIR(ir, garment, parts) : ir; make = verifyMake(irM, { garment, guards, body }) } catch (e) { const pre = preChecks(garment); make = pack([...pre, exceptionRow('봉제 검사', e, pre.filter((r) => r.status === 'fail'))]) }
  if (!irM) irM = { pieces: [], seams: [] }
  const partPieces = new Set(irM.pieces.filter((p) => p.role === 'part').map((p) => p.id))
  if (hasParts && irM.pieces.length) { make.rows.push(...partRows(parts, irM, garment)); Object.assign(make, pack(make.rows)) }
  for (const r of make.rows) if (!r.fix) { const f = fixOf(r.id, handles); if (f) r.fix = f }
  const groups = garment.verification?.groups || []
  const G = groups.find((g) => g.id === 'G')?.checks || []
  make.compare = compareWithG(G, make.rows.filter((r) => !partPieces.has(r.piece))) // G 검사는 부품 조각을 안 본다 → 비교에서 제외
  make.agree = make.compare.every((c) => c.same)
  if (hasParts) make.parts = { ids: parts.parts.map((p) => p.id), rejected: parts.rejected, summary: parts.summary }
  // V2
  const B = groups.find((g) => g.id === 'B')?.checks
  const wearRows = B ? B.map((c) => fromCheck(c, fixOf(c.id, handles)))
    : [row('V2.body', 'wait', null, null, '—', '대기: 몸 검사(B)가 없다(draft verify 켜기 또는 몸 입력 필요)')]
  const fab = garment.fabric || {}
  wearRows.push(...strainRows(sim, { type: fab.type, si: fabric?.si || fab.si || null }, { body }))
  const wear = pack(wearRows)
  // V3: 시뮬 결과가 있을 때만 해시를 계산한다(없으면 비용 0)
  let patternHash = null
  if (simResult) { try { patternHash = simInputHash({ garment, body }) } catch { patternHash = null } }
  const toile = verifyToile(simResult, patternHash, garment)
  let range
  if (rc?.lines) {
    // 줄의 fix는 글자(기존 검사 fix 문장) → 핸들·입력으로 바꾸고 글자는 fixText로 둔다
    const lines = rc.lines.map((l) => { const id = l.id.replace(/^V0\.edge\.(low|high)\./, ''); const f = fixOf(id, handles); return { ...l, ...(l.fix != null ? { fixText: l.fix } : {}), ...(f ? { fix: f } : { fix: undefined }) } })
    for (const l of lines) if (l.fix === undefined) delete l.fix
    range = { ...pack(lines), fit: rc.fit, sentence: rc.sentence, sex: rc.sex, basis: rc.basis,
      sizes: rc.sizes ? { short: rc.sizes.short, labels: rc.sizes.labels, allCovered: rc.sizes.allCovered, failed: rc.sizes.failed, basis: rc.sizes.basis } : null } // 12/2 갈래 X: 사이즈 세트 판정(V0.fit 상태는 세트 기준, 값은 한 사이즈 범위)
  } else range = pack([row('V0.sweep', 'wait', null, '체형 P5~P95 단계마다 몸 기준 B', 'engine/sweep/range.mjs', rangeNote || '대기: 체형 스윕 결과가 없다(서버·MCP에서 rangeFor로 계산해 넘긴다)')])
  const out = { version: 'verify-all-1', item: ir?.meta?.item || garment.item, bodyId: body?.id || garment.bodyId || null, make, wear, toile, range }
  for (const k of ['make', 'wear', 'toile', 'range']) for (const r of out[k].rows) { const c = classifyCheck(r); r.cls = c.cls; r.stops = c.stops }
  out.classes = classifyAll(garment, out)
  out.line = ['make', 'wear', 'toile', 'range'].map((k) => `${k} ${out[k].status}`).join(' · ')
  out.ms = typeof performance !== 'undefined' ? Math.round((performance.now() - t0) * 100) / 100 : null
  return out
}
