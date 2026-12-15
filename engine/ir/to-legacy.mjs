// SimGarment v1 → 엔진 내부 형식({pieces, seams, fabric}) 어댑터 (docs/master-engine-1201.md 2절, 1단계 0).
// mesh·place·solver가 읽는 조각·솔기 형식을 IR에서 만든다. 엔진은 이것만 읽고 품목·조각 id를 모른다.
// ③ 범용 배치가 끝나면 legacyPlacement를 읽는 부분과 함께 줄어든다. 입력 IR은 바꾸지 않는다(깊은 복사).
import { IR_VERSION, edgeKey } from './schema.mjs'

const clone = (o) => JSON.parse(JSON.stringify(o))
const refStr = (r) => (r.rev ? '~' : '') + edgeKey(r)
const sideStr = (s) => (Array.isArray(s) ? s.map(refStr) : refStr(s))

/** SimGarment v1이면 true (옛 Garment도 version:1이라 ops 배열로 가른다) */
export const isIR = (g) => !!g && g.version === IR_VERSION && Array.isArray(g.ops) && !!g.meta && Array.isArray(g.pieces)

/** 반으로 접어 다는 립 밴드 접힘선 (IR folds의 band-fold). 없으면 undefined */
const bandFoldOf = (p) => p.folds?.find((f) => f.kind === 'band-fold')

/** 원단 역할: 'trim'(립 · 접착 심지) | 'body'. IR이 가진 것: 심지(material.fused) · 접어 다는 밴드(band-fold = 립) */
const fabricRoleOf = (p) => (p.material?.fused || bandFoldOf(p) ? 'trim' : 'body')

/**
 * @returns {{pieces, seams, fabric, sim?: undefined, simHint?}}  mesh·place·run이 읽는 형식
 *   조각: id, outline, edges, role, fabricRole, layers, h?, simZones?, fold?{y}, anchor?, placement(옛 배치 정보)
 *   솔기: id, a, b, kind(= style), reverse, easeMm
 */
export function irToLegacy(ir) {
  const pieces = ir.pieces.filter((p) => p.role !== 'part').map((p) => { // 부품 조각(role 'part')·surface/inseam 솔기는 12/8 전에 시뮬하지 않는다(B 통합)
    const o = {
      id: p.id,
      outline: clone(p.outline),
      edges: p.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, kind: e.kind, rev: !!e.rev, lengthMm: e.lengthMm })),
      role: p.role, fabricRole: fabricRoleOf(p), layers: p.layers,
      placement: clone(p.legacyPlacement || {}),
    }
    if (p.h > 0) o.h = p.h
    if (p.zones) o.simZones = clone(p.zones)
    const bf = bandFoldOf(p)
    if (bf) o.fold = { y: bf.line.y }
    if (p.anchor) o.anchor = { ...p.anchor }
    return o
  })
  const seams = ir.seams.filter((s) => s.kind !== 'surface' && s.kind !== 'inseam').map((s) => ({ id: s.id, a: sideStr(s.a), b: sideStr(s.b), kind: s.style, reverse: !!s.reverse, easeMm: s.ease, ...(s.piecewise ? { piecewise: true } : {}) }))
  const out = { pieces, seams, fabric: ir.meta.fabricProps ? clone(ir.meta.fabricProps) : undefined, simHint: ir.meta.simHint }
  if (ir.tacks?.length) out.tacks = clone(ir.tacks) // 고정점(단추 등): 조각 안 두 점을 잇는 짝. 없으면 필드도 없음(티셔츠·셔츠 A 출력 그대로)
  return out
}
