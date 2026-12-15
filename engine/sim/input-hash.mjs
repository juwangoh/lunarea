// 시뮬 입력 해시(12/3 엔진 보강 A): 시뮬 결과가 '지금 이 패턴·몸·설정'의 것인지 확인한다. 순수 JS(워커·화면·Node 공용).
// 시뮬이 실제로 읽는 것만 넣는다: IR(조각·솔기·ops·원단·힌트) + 몸(성별·치수·모양) + 물리 설정(CONFIG + 실행 때 덮어쓴 값).
// stallStop(정착 전 조기 종료)은 물리가 아니라 재생 정책이라 뺀다. 시뮬 엔진 코드가 바뀌면 SIM_REV를 올린다(옛 결과가 새 엔진 판정에 쓰이지 않게).
import { garmentToIR } from '../draft/to-ir.mjs'
import { CONFIG } from './run.mjs'

export const SIM_REV = 'sim-1204-f4' // 12/4 F: 연속 접촉·쿨롱 마찰(selfcollide) · 준정적 봉제·중력 램프(run) · 소매 배치 ④를 B에도(place)

/** 키 순서와 무관한 JSON(−0 → 0, undefined 제거 = JSON과 같음) */
export function canonical(v) {
  if (v && typeof v.toJSON === 'function') v = v.toJSON()
  if (ArrayBuffer.isView(v)) v = Array.from(v)
  if (Array.isArray(v)) return `[${v.map((x) => canonical(x === undefined ? null : x)).join(',')}]`
  if (v && typeof v === 'object') return `{${Object.keys(v).filter((k) => v[k] !== undefined && typeof v[k] !== 'function').sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`
  return JSON.stringify(v) ?? 'null'
}
/** cyrb53 두 씨앗(106비트): 실수로 섞인 결과를 가리는 용도(보안용 아님) */
function cyrb53(str, seed) {
  let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677) }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}
/** @param garment Garment 또는 IR · @param body 몸 프리셋 · @param config createRun에 준 config · @param fabrics createRun에 준 fabrics(덮어쓴 경우만) */
export function simInputHash({ garment, body, config = {}, fabrics = null }) {
  const { stallStop, ...phys } = config || {}
  void stallStop
  const s = canonical({ rev: SIM_REV, ir: garmentToIR(garment), body: { sex: body?.sex ?? null, measurements: body?.measurements ?? null, shape: body?.shape ?? null }, config: { ...CONFIG, ...phys }, fabrics })
  return `${SIM_REV}:${cyrb53(s, 0)}${cyrb53(s, 1)}`
}
