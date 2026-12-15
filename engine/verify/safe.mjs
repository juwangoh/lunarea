// 검사가 던지는 예외 → 이유 있는 실패(12/3 E). 결함이 있는 도면은 계산 전에 preChecks로 원인을 문장으로 내고, 남은 예외도 G1.compute 실패로 남긴다.
import { validate } from '../draft/validate.mjs'
import { mk } from './check.mjs'
import { preChecks } from './structure.mjs'

const fails = (g) => { try { return preChecks(g).filter((r) => r.status === 'fail') } catch { return [] } }
const why = (pre, e) => (pre.length ? pre.map((r) => r.reason).slice(0, 3).join(' / ') : `계산할 수 없는 모양이다(${String(e?.message || e).slice(0, 120)})`)

export const safeValidate = validate // validate가 스스로 이유를 돌려준다(12/4)
/** 리포트 함수 감싸기: 예외면 G 그룹에 실패 줄만 있는 같은 형식 리포트 */
export function guardReport(g, opts, fn) {
  const pre = fails(g)
  let err = null
  if (!pre.some((r) => /^V1\.(coords|outline|pieces|form)/.test(r.id))) { try { return fn(g, opts) } catch (e) { err = e } }
  const checks = pre.map((r) => mk({ id: `G1.${r.id.slice(3)}`, name: '도면을 계산할 수 있는가', value: r.value ?? 1, unit: '개', expect: r.limit, limits: { pass: [0, 0], warn: [0, 0] }, sources: ['S16'], meaning: r.reason, fix: '도면을 다시 그린다', fixKind: 'engine' })).map((c) => ({ ...c, status: 'fail' }))
  if (err || !checks.length) checks.push({ ...mk({ id: 'G1.compute', name: '도면을 계산할 수 있는가', value: 1, unit: '개', expect: '계산 가능', limits: { pass: [0, 0], warn: [0, 0] }, sources: ['S16'], meaning: why(pre, err), fix: '도면을 다시 그린다', fixKind: 'engine' }), status: 'fail' })
  const summary = { total: checks.length, pass: 0, warn: 0, fail: checks.length, info: 0 }
  return { version: 'verify-1', at: new Date().toISOString(), item: g?.item, bodyId: opts?.body?.id || g?.bodyId || null, incomplete: true, summary, line: `검증을 끝내지 못함 · 실패: ${checks[0].meaning}`,
    groups: ['G', 'D', 'B', 'N', 'X', 'P'].map((id) => ({ id, name: { G: '봉제 기하', D: '치수', B: '몸', N: '넥', X: '교차', P: '출력·실물' }[id], checks: id === 'G' ? checks : [] })), pom: {}, sources: [], ms: null }
}
