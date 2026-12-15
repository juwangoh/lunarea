// 커프(배럴 1단추, 앵글·라운드·직선)와 소매 트임 덧단 2종. [simon shared.mjs draftBarrelCuff · cuff-barrel-* · sleeveplacket-*]
import { part, polySegs } from './parts.mjs'
export const cuff = part('cuff', (F) => [['outer', F.cuff.outer], ['endB', F.cuff.endB], ['attach', F.cuff.attach], ['endA', F.cuff.endA]])
// 트임 덧단은 시접 없이 그대로 재단(Simon) — 변은 모두 'trim'
export const placketOver = part('placketOver', (F) => polySegs(F.plk.over).map((s, i) => [`e${i + 1}`, [s]]))
export const placketUnder = part('placketUnder', (F) => polySegs(F.plk.under).map((s, i) => [`e${i + 1}`, [s]]))
