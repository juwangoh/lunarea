// Q 12/15: 버전 레코드 → 화면과 같은 garment(engine/state.mjs viewOf가 쓰던 draftRec · withParts를 그대로 옮김). Node fs 없음 —
//   서버(state.mjs)와 방문자 브라우저 계산(app/calc-worker.js)이 같은 함수를 쓴다(그레이딩 · 검증 결과가 같게)
import { draft, itemOf } from '../draft/index.mjs'
import { fabOf } from '../draft/fabric-pick.mjs'
import { applyParts } from '../parts/index.mjs'
import { partsTrimData } from '../parts/merge.mjs'
import { partPieceList, partsTrim3d, trimPiecesEnvOn } from '../parts/pieces.mjs'

export const recItem = (rec) => itemOf(rec?.item)
export const draftRec = (rec, o) => draft(recItem(rec), rec.input, { ...o, fabricId: fabOf(recItem(rec), o.fabricId), options: rec.options })
/** 부품이 있는 버전이면 garment에 3D 그리는 층 데이터를 붙인다(viewOf 전체 · lite 공용). trimPieces: 서버 환경 스위치(LUNAREA_TRIMPIECES) — 브라우저는 서버가 문맥으로 알려 준 값 */
export function withParts(garment, rec, trimPieces = trimPiecesEnvOn()) {
  if (!rec.parts?.length) return { garment, ap: null }
  const ap = applyParts(garment, rec.parts)
  const t = partsTrimData(ap); if (t) garment.partsTrim = t
  const t3 = partsTrim3d(garment, ap); if (t3) garment.partsTrim3d = t3 // 12/14 T1: 끄기는 화면 ?trim3d=0(그리는 층만 안 씀)
  if (trimPieces) { const pp = partPieceList(garment, ap); if (pp.length) garment.partPieces = pp } // 12/14 T1: 끄기 LUNAREA_TRIMPIECES=0 · 화면 ?trimpieces=0
  return { garment, ap }
}
