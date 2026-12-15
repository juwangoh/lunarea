// 옛 엔진 형식(Garment 조각·솔기) → SimGarment v1 변환 공통 함수. 품목별 to-ir.mjs가 쓴다.
// 읽기 전용: 입력 객체를 바꾸지 않는다(깊은 복사).
import { IR_VERSION } from './schema.mjs'

const clone = (o) => JSON.parse(JSON.stringify(o))
const TORSO_REGIONS = new Set(['torsoFront', 'torsoBack'])

/** 'piece.edge' / '~piece.edge' → {piece, edge, rev?} */
export function refOf(s) {
  const rev = s.startsWith('~'), id = rev ? s.slice(1) : s
  const k = id.indexOf('.')
  return rev ? { piece: id.slice(0, k), edge: id.slice(k + 1), rev: true } : { piece: id.slice(0, k), edge: id.slice(k + 1) }
}
const sideOf = (x) => (Array.isArray(x) ? x.map(refOf) : refOf(x))

const KIND = { plain: 'join', pleat: 'join', 'set-in': 'attach', band: 'attach', cuff: 'attach', collar: 'attach' }

/** 옛 솔기 목록 → IR 솔기 */
export function seamsToIR(seams) {
  return seams.map((s) => {
    if (!(s.kind in KIND)) throw new Error(`솔기 ${s.id}: 모르는 kind '${s.kind}'`)
    return { id: s.id, a: sideOf(s.a), b: sideOf(s.b), kind: KIND[s.kind], style: s.kind, reverse: !!s.reverse, ease: s.easeMm, ...(s.piecewise ? { piecewise: true } : {}) } // piecewise: a·b 변 목록을 k번째끼리 짝(12/1 커프 턱)
  })
}

/**
 * 옛 조각 → IR 조각.
 * @param opts.role 역할  @param opts.material {fabric, fused?}  @param opts.folds 접힘 목록(없으면 생략)
 */
export function pieceToIR(pc, { role, material, folds }) {
  const pl = pc.placement || {}
  const layer = Number.isInteger(pl.layer) ? pl.layer : pl.region === 'neck' ? 1 : 0 // place.mjs 283행과 같은 규칙
  const out = {
    id: pc.id,
    outline: clone(pc.outline),
    edges: pc.edges.map((e) => ({ id: e.id, from: e.from, to: e.to, kind: e.kind, rev: !!e.rev, lengthMm: e.lengthMm })),
    role, material, layers: pc.layers || 1, layer,
  }
  if (pc.h > 0) out.h = pc.h
  if (folds?.length) out.folds = folds
  if (pc.simZones) out.zones = clone(pc.simZones)
  if (TORSO_REGIONS.has(pl.region)) out.anchor = { landmark: pl.region }
  out.legacyPlacement = clone(pl) // 엔진이 아직 읽는 옛 배치 정보(③ 범용 배치 뒤 삭제)
  return out
}

export const irShell = (meta) => ({ version: IR_VERSION, pieces: [], seams: [], ops: [], meta })
