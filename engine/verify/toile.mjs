// ⑧ V3 toile(가상 토일): 시뮬 결과 → 정착·몸 관통·솔기 틈 판정(12/3 엔진 보강 A). 순수 함수(브라우저 import 가능, Node 모듈 없음).
// 기준 = 기존 test/sim.mjs·test/sim-shirt.mjs: 정착(하위 99% 속도 < CONFIG.calmSpeed가 1초) · 몸 관통 0(몸 표면까지 거리 < PEN_TOL 1mm인 점 0 — solver metrics().penetrating과 같은 기준, 봉제 끝·정착 끝 둘 다) · 솔기 짝 거리 최대 ≤ 2mm(둘 다).
// 미정착·발산·값 빠짐·다른 패턴의 결과는 통과도 실패도 아니고 '판정 못 함'(status 'wait', verdict 'undecided'|'stale').
// 천끼리 교차(12/3 E): 시뮬이 준 숫자가 아니라 마지막 위치·삼각형에서 cross.mjs로 센다(simResult.cloth = {positions, mesh?}). 교차가 있으면 실패, 위치가 없으면 '판정 못 함'.
// 판정하지 않는 것: 휴지 신장(V2가 봄), SP·옆선 오프셋, 동작, 가상 실측 — 대기로 남긴다.
import { row, pack } from './make.mjs'
import { CONFIG } from '../sim/run.mjs'
import { PEN_TOL } from '../sim/solver.mjs'
import { countCrossings } from './cross.mjs'
import { buildMesh } from '../sim/mesh.mjs'
import { simInput } from '../draft/to-ir.mjs'
import { simInputHash } from '../sim/input-hash.mjs'

export const TOILE_LIMITS = { seamMm: 2, penMm: PEN_TOL, speed: CONFIG.calmSpeed, basis: 'test/sim.mjs·sim-shirt.mjs S3·S4(같은 기준)' }

/** 끝난 run(createRun) → 판정 입력. 해시는 시뮬이 받은 garment·body·config로 만든다 */
export function simResultOf(run, { garment, body, config = {}, fabrics = null }) {
  return { inputHash: simInputHash({ garment, body, config, fabrics }), phase: run.phase, settled: !!run.settled, stalled: !!run.stalled, settleSec: run.settleSec ?? null, sew: run.sewMetrics || null, metrics: run.cloth.metrics(),
    cloth: { positions: run.positions(), mesh: run.mesh } }
}
/**
 * worker.mjs 'done' 메시지 → 판정 입력. cloth.positions = 마지막 frame 메시지의 pos(Float32Array 또는 배열, 3n, mm), cloth.mesh = 'mesh' 메시지(브라우저에서 바로 판정할 때만; tris·n·weld).
 * 서버로 보낼 때는 positions만 배열로: simResultForServer(). 서버는 메쉬를 패턴에서 다시 만들어 센다
 */
export const simResultFromDone = (m, cloth = m.cloth || null) => ({ ...(cloth ? { cloth } : {}), inputHash: m.inputHash, phase: m.phase, settled: !!m.settled, stalled: !!m.stalled, settleSec: m.settleSec ?? null, sew: m.sew || null, metrics: m.metrics || null })

export const simResultForServer = (sim) => ({ ...sim, ...(sim?.cloth?.positions ? { cloth: { positions: Array.from(sim.cloth.positions) } } : {}) })
/** 메쉬: 넘어온 것 → 없으면 패턴에서 다시 만든다(해시가 같은 입력이면 같은 메쉬) */
export function clothCross(cloth, garment) {
  if (!cloth?.positions) return null
  let mesh = cloth.mesh || null
  if (!mesh && garment) { try { mesh = buildMesh(simInput(garment), { h: CONFIG.h }) } catch { mesh = null } }
  return mesh && cloth.positions.length === 3 * mesh.n ? countCrossings(mesh, cloth.positions) : null
}
const num = Number.isFinite, f2 = (v) => (+v).toFixed(2)
const IDS = [
  ['V3.settle', `30초 안 정착(속도 < ${TOILE_LIMITS.speed}mm/s 1초)`],
  ['V3.penetration', `몸 관통 0점(표면 거리 ≥ ${PEN_TOL}mm)`],
  ['V3.seamGap', `솔기 틈 ≤ ${TOILE_LIMITS.seamMm}mm`],
  ['V3.cross', '천끼리 교차 0건(변-삼각형, 이웃 링 2 제외)'],
]
const PENDING = [
  row('V3.offset', 'wait', null, 'SP·옆선 오프셋', 'feedback-1202 3절', '대기: 어깨점·옆선 오프셋 판정은 아직 없다'),
  row('V3.motion', 'wait', null, '팔 들기 → 등·겨드랑이 신장, 밑단 들림', 'feedback-1202 3절', '대기: 갈래 1의 M(팔 각도 시간 함수)이 끝난 뒤'),
  row('V3.measure', 'wait', null, '입힌 옷 둘레·기장 ↔ 패턴 POM', 'feedback-1202 3절', '대기: 가상 실측은 V3 단계에서'),
]

/**
 * @param sim simResultOf()·simResultFromDone() 결과(없으면 대기)
 * @param patternHash 지금 패턴의 simInputHash. 없거나 sim.inputHash와 다르면 판정하지 않는다
 * @returns pack 형식 + { verdict: 'pass'|'fail'|'undecided'|'stale'|'waiting', judged, pending, sentence, hash }
 */
export function verifyToile(sim, patternHash, garment = null) {
  const all = (why, verdict, value = null) => done(IDS.map(([id, lim]) => row(id, 'wait', value, lim, TOILE_LIMITS.basis, why, { kind: 'toile', verdict })), verdict, why)
  const done = (rows, verdict, sentence) => {
    const p = pack([...rows, ...PENDING.map((r) => ({ ...r }))])
    p.status = verdict === 'pass' ? 'pass' : verdict === 'fail' ? 'fail' : 'wait' // 미정착이 다른 줄의 통과에 가려지지 않게 직접 정한다
    return { ...p, verdict, judged: rows.filter((r) => r.status !== 'wait').map((r) => r.id), pending: PENDING.map((r) => r.id), sentence, hash: { sim: sim?.inputHash || null, pattern: patternHash || null } }
  }
  if (!sim) return all('대기: 시뮬 결과가 없다', 'waiting')
  if (!sim.inputHash || !patternHash) return all('판정 못 함: 시뮬 입력 해시가 없어 이 패턴의 결과인지 알 수 없다', 'stale')
  if (sim.inputHash !== patternHash) return all('판정 못 함: 다른 패턴·몸·설정으로 돌린 옛 시뮬 결과다(다시 시뮬 필요)', 'stale')
  const m = sim.metrics, s = sim.sew
  if (sim.phase === 'failed' || m?.nan) return all('판정 못 함: 시뮬이 발산했다', 'undecided')
  if (!m || !s || ![m.speed99, m.penetrating, m.minDist, m.seamMax, s.penetrating, s.minDist, s.seamMax].every(num)) return all('판정 못 함: 시뮬 지표가 빠졌다(정착·봉제 지표 필요)', 'undecided')
  if (sim.phase !== 'done') return all('판정 못 함: 시뮬이 끝나지 않았다', 'undecided')
  const note = `남은 속도 ${f2(m.speed99)}mm/s · 관통 ${m.penetrating}점(최소 거리 ${f2(m.minDist)}mm) · 솔기 틈 ${f2(m.seamMax)}mm`
  const settled = sim.settled === true && m.speed99 < TOILE_LIMITS.speed
  if (!settled) return all(`판정 못 함: 정착하지 않았다${sim.stalled ? '(떨림이 줄지 않아 조기 종료)' : ''} — ${note}`, 'undecided')
  const X = clothCross(sim.cloth, garment)
  const L = TOILE_LIMITS, crossOk = X ? X.count === 0 : null, pen = Math.max(m.penetrating, s.penetrating), minD = Math.min(m.minDist, s.minDist), gap = Math.max(m.seamMax, s.seamMax)
  const penOk = pen === 0 && minD >= L.penMm, gapOk = gap <= L.seamMm, at = (a, b) => (a >= b ? '정착 끝' : '봉제 끝')
  const R = (id, ok, v, why, extra) => row(id, ok ? 'pass' : 'fail', v, IDS.find((x) => x[0] === id)[1], L.basis, why, { kind: 'toile', verdict: ok ? 'pass' : 'fail', ...extra })
  const rows = [
    R('V3.settle', true, sim.settleSec, `정착 ${num(sim.settleSec) ? sim.settleSec.toFixed(1) + '초' : ''}`),
    R('V3.penetration', penOk, pen, penOk ? `몸 관통 없음(최소 거리 ${f2(minD)}mm)` : `천이 몸을 ${pen}점 뚫었다(최소 거리 ${f2(minD)}mm). 패턴이 몸보다 작거나 시뮬 시작 배치가 원인일 수 있다`, { minDistMm: +f2(minD), sew: s.penetrating, settle: m.penetrating }),
    R('V3.seamGap', gapOk, gap, gapOk ? `솔기 틈 최대 ${f2(gap)}mm` : `솔기가 ${f2(gap)}mm 벌어졌다(${at(m.seamMax, s.seamMax)})`, { sewMm: +f2(s.seamMax), settleMm: +f2(m.seamMax) }),
    crossOk === null ? row('V3.cross', 'wait', null, IDS[3][1], L.basis, '판정 못 함: 마지막 천 위치가 없어 천끼리 교차를 세지 못했다', { kind: 'toile', verdict: 'undecided' }) : R('V3.cross', crossOk, X.count, crossOk ? '천끼리 교차 없음' : `천끼리 ${X.count}곳이 서로 뚫고 지나간다(${Object.entries(X.pairs).slice(0, 3).map(([k, v]) => `${k} ${v}`).join(' · ')})`, { ms: X.ms, pairs: X.pairs }),
  ]
  const verdict = !penOk || !gapOk || crossOk === false ? 'fail' : crossOk === null ? 'undecided' : 'pass'
  if (verdict === 'undecided') return done(rows, verdict, `판정 못 함: 마지막 천 위치가 없어 천끼리 교차를 세지 못했다 — ${note}`)
  return done(rows, verdict, verdict === 'pass' ? '정착·관통·솔기 틈·천끼리 교차 통과(동작·가상 실측·오프셋은 대기)' : rows.filter((r) => r.status === 'fail').map((r) => r.reason).join(' / '))
}
