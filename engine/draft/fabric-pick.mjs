// 품목에 맞는 원단 고르기(engine/state.mjs에서 옮김, P 12/15): 서버 상태와 사진 카피 브라우저 계산(app/photo/copy-worker.js)이 같은 규칙을 쓰게 한 곳에 둔다
import { fabricPreset, DEFAULT_FABRIC } from './index.mjs'
const isWoven = (id) => fabricPreset(id)?.type === 'woven'
/** 품목에 맞는 원단: 요청 → 이전 상태(같은 종류일 때) → 품목 기본값 */
export function fabricFor(item, requested, prevId) {
  const ok = (id) => id && (item === 'shirt' ? isWoven(id) : !isWoven(id))
  if (ok(requested)) return requested
  if (ok(prevId)) return prevId
  return DEFAULT_FABRIC[item]
}
export const fabOf = (item, id) => (item === 'tshirt' && isWoven(id) ? DEFAULT_FABRIC.tshirt : id) // 티셔츠 버전을 셔츠 원단 상태에서 다시 그릴 때
