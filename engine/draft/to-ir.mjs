// 품목별 Garment → SimGarment v1 진입점. 엔진(sim/run.mjs)과 앱이 "IR이 아닌 입력"을 받으면 여기서 IR로 만든다.
// 품목을 아는 곳은 여기(draft 쪽)뿐이다. 엔진(engine/sim)은 모른다.
import { isIR, irToLegacy } from '../ir/to-legacy.mjs'
import { teeToIR } from './tee/to-ir.mjs'
import { shirtToIR } from './shirt/to-ir.mjs'

/** IR이면 그대로, 옛 Garment면 컴파일. 대리 세트(g.sim)가 있으면 셔츠(그 stage), 없으면 티셔츠 */
export function garmentToIR(g) {
  if (isIR(g)) return g
  return g.sim ? shirtToIR(g, { stage: g.sim.stage }) : teeToIR(g)
}

/** mesh·place가 읽는 조각·솔기. 옛 simGarment(g)와 같은 결과를 IR 어댑터로 만든다 */
export const simInput = (g) => irToLegacy(garmentToIR(g))
