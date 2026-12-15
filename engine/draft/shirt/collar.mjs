// 칼라 스탠드·칼라 깃. [simon collarstand.mjs · collar.mjs] 식을 옮겼고, 스탠드 길이 목표는 공식값(목 × 1.02) 대신 그려진 넥라인 길이다(shirt-v1 S10).
import { part } from './parts.mjs'
export const collarStand = part('collarStand', (F) => [['neck', F.stand.neck], ['endL', F.stand.endL], ['top', F.stand.top], ['endR', F.stand.endR]])
export const collar = part('collar', (F) => [['attach', F.collar.attach], ['pointL', F.collar.pointL], ['outer', F.collar.outer], ['pointR', F.collar.pointR]])
