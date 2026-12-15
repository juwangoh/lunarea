// V0 체형 스윕 호출 + 캐시(Node 전용: engine/sweep/range.mjs가 fs로 몸 프리셋을 읽는다). 서버·MCP 경로에서만 쓴다.
// 키 = 품목 + 패턴 입력(mm, 정리된 값) + 옵션 + 원단 + 성별. 같은 패턴을 다시 판정하지 않는다(1회 약 150~250ms).
import { rangeCheck } from '../sweep/range.mjs'

const MAX = 64
const cache = new Map()
export const rangeKey = (g, sex) => JSON.stringify([g.item, g.input?.mm, g.options || null, g.fabric?.presetId || null, sex])
/** @returns rangeCheck 결과({fit, sentence, lines, ...}) */
export function rangeFor(garment, { sex = 'm' } = {}) {
  const k = rangeKey(garment, sex)
  if (cache.has(k)) { const v = cache.get(k); cache.delete(k); cache.set(k, v); return v }
  const v = rangeCheck(garment, { sex })
  cache.set(k, v)
  if (cache.size > MAX) cache.delete(cache.keys().next().value)
  return v
}
export const rangeCacheSize = () => cache.size
