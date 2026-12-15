// 몸판: 오른 앞판(단추 쪽)·왼 앞판(단춧구멍 쪽)·뒤판·요크. 공통 좌표(HPS y = 0, 중심 x = 0)에 그대로 둔다(shirt-v1 4절).
// 변 이름·방향은 shirt-v1 6-3. 그린 방향은 시계 방향, 캐노니컬 방향(솔기 짝)은 export.mjs의 rev로 정한다.
import { part } from './parts.mjs'
import { L, flipSegs, revSegs } from './fsmath.mjs'

const mirror = (segs) => revSegs(flipSegs(segs))
// [simon frontright-classic-cuton] 단추 쪽: 완성 연장 = 단추 덧단/2, 안단 1장(접는 패널) = 단추 덧단
export const frontR = part('frontR', (F) => [
  ['neck', F.frontR.neck], ['shoulder', F.frontR.shoulder], ['armhole', F.frontR.armhole], ['side', F.frontR.side],
  ['hem', F.frontR.hem], ['placket', F.frontR.placket], ['placketTop', F.frontR.placketTop],
])
// [simon frontleft-seamless] 단춧구멍 쪽: 완성 연장 = 단춧구멍 덧단/2, 두 번 접기(패널 2장) — 오른쪽 반 모양을 거울로
export const frontL = part('frontL', (F) => {
  const h = F.frontL
  return [['placketTop', mirror(h.placketTop)], ['placket', mirror(h.placket)], ['hem', mirror(h.hem)], ['side', mirror(h.side)],
    ['armhole', mirror(h.armhole)], ['shoulder', mirror(h.shoulder)], ['neck', mirror(h.neck)]]
})
// 뒤판: 요크선 아래. 박스 플리트면 CB에서 반쪽당 2f 넓다(geometry dxB)
export const back = part('back', (F, m) => {
  const b = F.back, H = b.side.at(-1).p.at(-1)
  return [['top', b.top], ['armholeR', b.armhole], ['sideR', b.side], ['hem', b.hem || [L(H, [-H[0], H[1]])]], ['sideL', mirror(b.side)], ['armholeL', mirror(b.armhole)]] // b.hem = 라운드 밑단(geometry)
})
// 요크: 뒷목·어깨·진동 위쪽. 2장(겉·안) 골선 [simon yoke.mjs]
export const yoke = part('yoke', (F) => {
  const y = F.yoke
  return [['neckR', y.neck], ['shoulderR', y.shoulder], ['armholeR', y.armhole], ['bottom', y.bottom],
    ['armholeL', mirror(y.armhole)], ['shoulderL', mirror(y.shoulder)], ['neckL', mirror(y.neck)]]
})
