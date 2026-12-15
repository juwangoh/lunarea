// 지금 상태에서 자동 수정 요청(읽기 전용). 앱 서버 POST /api/repair와 MCP repair_pattern이 같은 함수를 부른다. 상태·버전을 쓰지 않는다.
import * as S from '../state.mjs'
import { loadSpec } from '../edit/index.mjs'
import { STD, STD_SHIRT } from '../draft/index.mjs'
import { repair } from './index.mjs'

const STANDARD = { tshirt: STD, shirt: STD_SHIRT }
/** req = { v?, drag?, pins?, adjustable?, locked? } */
export async function repairRequest(req = {}) {
  const none = (ask) => ({ ok: false, status: 'ask', pinned: [], candidates: [], ask })
  const st = S.readState()
  if (!st?.current) return none('아직 만든 패턴이 없습니다.')
  const v = req.v == null ? st.current : Number(req.v)
  if (!Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return none(`v${req.v} 버전이 없습니다.`)
  const view = { ...st, current: v }, rec = S.readVersion(v), item = S.currentItem(view)
  const fabricId = S.fabricList(item).some((f) => f.id === st.fabricId) ? st.fabricId : undefined
  return { v, ...repair(await loadSpec(item), { input: rec.input, options: rec.options, fabricId, body: S.getBody(st.bodyId), parts: S.partsOf(st, v), standard: STANDARD[item] }, req) }
}
