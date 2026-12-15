// 검증 모듈 진입점: verify(garment, { body, fabric, refs, validation, physical }) → Report (docs/engine-v2-accuracy.md 2절).
// 품목 독립: 검사 틀(G·D·B·N·X·P)은 같고, 품목별로 조각·변 이름만 PROFILES에 둔다(셔츠는 PROFILES.shirt를 더하면 같은 틀을 쓴다).
// 브라우저에서도 import 가능(node: 모듈 없음). Teagan 교차 비교만 Node 전용이라 verifyWithTeagan()에서 동적으로 불러온다.
import { geometryChecks } from './geometry.mjs'
import { measurePom, dimensionChecks } from './pom.mjs'
import { bodyChecks } from './body.mjs'
import { neckChecks, garmentIsM } from './neck.mjs'
import { referenceChecks } from './reference.mjs'
import { printChecks } from './print.mjs'
import { physicalChecks } from './physical.mjs'
import { sourceList } from './sources.mjs'
import { guardReport, safeValidate } from './safe.mjs'

export const PROFILES = {
  tshirt: {
    roles: { front: 'front', back: 'back', sleeve: 'sleeveR', band: 'neckband' },
    corners: [
      { id: 'neckShoulder', parts: [['front', 'neckR', 'shoulderR'], ['back', 'neckR', 'shoulderR']] },
      { id: 'shoulderArmhole', parts: [['front', 'shoulderR', 'armholeR'], ['back', 'shoulderR', 'armholeR']] },
      { id: 'underarm', parts: [['front', 'armholeR', 'sideR'], ['back', 'armholeR', 'sideR']] },
      { id: 'sideHem', parts: [['front', 'sideR', 'hem'], ['back', 'sideR', 'hem']] },
      { id: 'sleeveUnderarm', parts: [['sleeveR', 'sideF', 'capF'], ['sleeveR', 'capB', 'sideB']] },
      { id: 'sleeveCuff', parts: [['sleeveR', 'sideB', 'cuff'], ['sleeveR', 'cuff', 'sideF']] },
    ],
    folds: [{ id: 'cf', piece: 'front', a: 'neckL', b: 'neckR' }, { id: 'cb', piece: 'back', a: 'neckL', b: 'neckR' }, { id: 'capTop', piece: 'sleeveR', a: 'capF', b: 'capB' }],
    symmetric: ['front', 'back'],
    mirrors: [['sleeveR', 'sleeveL']],
    saPieces: ['front', 'back', 'sleeveR', 'neckband'],
    trim: 'rib',
  },
}
const GROUPS = [['G', '봉제 기하'], ['D', '치수'], ['B', '몸'], ['N', '넥'], ['X', '교차'], ['P', '출력·실물']]

/**
 * @param garment draftTee 결과 Garment
 * @param opts.body 몸 프리셋(measurements·source) · opts.validation 기존 validate 결과(없으면 계산)
 * @param opts.fabric { ribMaxStretchPct } · opts.refs { teagan: teaganCompare 결과 } · opts.physical { measured:{pom:mm}, testSquareMm }
 */
export const verify = (garment, opts = {}) => guardReport(garment, opts, verify0)
function verify0(garment, opts = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0
  const profile = PROFILES[garment.item] || PROFILES.tshirt
  const validation = opts.validation || safeValidate(garment)
  const pm = measurePom(garment, profile.roles)
  const checks = {
    G: geometryChecks(garment, validation, profile),
    D: dimensionChecks(garment, pm),
    B: bodyChecks(garment, pm, opts.body, opts.fabric || {}),
    N: neckChecks(garment, pm, { trim: profile.trim }),
    X: referenceChecks(garment, pm, { teagan: opts.refs?.teagan }),
    P: [...printChecks(garment, opts.physical || {}), ...physicalChecks(pm, { measured: opts.physical?.measured, sizeM: garmentIsM(garment) })],
  }
  const groups = GROUPS.map(([id, name]) => ({ id, name, checks: checks[id] }))
  const all = groups.flatMap((g) => g.checks)
  const summary = { total: all.length, pass: 0, warn: 0, fail: 0, info: 0 }
  for (const c of all) summary[c.status]++
  const failed = all.filter((c) => c.status === 'fail')
  return {
    version: 'verify-1', at: new Date().toISOString(), item: garment.item, bodyId: opts.body?.id || garment.bodyId || null,
    summary, line: `검증 ${summary.total - summary.info} / 통과 ${summary.pass} · 경고 ${summary.warn} · 실패 ${summary.fail}${failed.length ? ` · 실패: ${failed.slice(0, 3).map((c) => c.name.split(':')[0]).join(', ')}` : ''}`,
    groups, pom: Object.fromEntries(Object.entries(pm).filter(([k]) => k[0] !== '_').map(([k, v]) => [k, v == null ? v : Math.round(v * 10) / 10])),
    sources: sourceList(all.flatMap((c) => c.sources || [])),
    ms: typeof performance !== 'undefined' ? Math.round((performance.now() - t0) * 100) / 100 : null,
  }
}

/** Teagan 교차 비교까지(Node 전용, 수백 ms). draftFn(input) → garment */
export async function verifyWithTeagan(garment, draftFn, opts = {}) {
  const { teaganCompare } = await import('./teagan.mjs')
  const mm = garment.input.mm, c = (v) => Math.round(v) / 10
  const input = { chestHalfCm: c(mm.chestHalf), lengthCm: c(mm.length), shoulderCm: c(mm.shoulder), hemHalfCm: c(mm.hemHalf), bicepsHalfCm: c(mm.bicepsHalf),
    sleeveLengthCm: c(mm.sleeveLength), sleeveOpeningHalfCm: c(mm.sleeveOpeningHalf), neckbandHeightCm: c(mm.neckbandHeight) }
  const teagan = teaganCompare(input, draftFn)
  return verify(garment, { ...opts, refs: { ...(opts.refs || {}), teagan } })
}
/** 검사 하나 찾기 */
export const findCheck = (report, id) => report.groups.flatMap((g) => g.checks).find((c) => c.id === id)
