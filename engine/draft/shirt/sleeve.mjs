// 소매(오른팔 한 장, 왼팔은 export에서 거울). 윗점 y = 0, 아래 +y. 앞 = −x, 뒤 = +x(pt-tee와 같은 규칙).
// 소매산 = [library sleeve] 4분면 곡선, 소매단 = [simon sleeve.mjs] 커스프 + 플리트. 계산은 geometry.mjs
import { part } from './parts.mjs'
export const sleeve = part('sleeve', (F) => {
  const s = F.sleeve
  return [['capB', s.capB], ['sideB', s.sideB], ['hem', s.hem], ['sideF', s.sideF], ['capF', s.capF]]
})
