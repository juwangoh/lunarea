// 실물 대비표: (실물 실측 또는 기준 실물 값) − 패턴 측정 → 공차(tolerance.mjs PHYSICAL)로 판정.
// 실물 티셔츠가 없을 때는 ref-garments.mjs의 공개 스펙 합의 범위를 "기준 실물 값"으로 쓴다(사용자 결정 2026-11-26).
import { PHYSICAL } from './tolerance.mjs'
import { consensus, REF_SPECS } from './ref-garments.mjs'
import { mk } from './check.mjs'

// 기준 값 키 → 패턴 측정(pom.mjs measurePom) 키, 공차 키
const MAP = {
  chestHalf: ['chestHalf1in', 'chestHalf'], length: ['length', 'length'], shoulder: ['shoulder', 'shoulder'], hemHalf: ['hemHalf', 'hemHalf'],
  armholeStraight: ['armholeStraight', 'armholeStraight'], bicepsHalf: ['bicepsHalf', 'bicepsHalf'], bicepsHalf1in: ['bicepsHalf1in', 'bicepsHalf'],
  sleeveOpeningHalf: ['sleeveOpeningHalf', 'sleeveOpeningHalf'], sleeveLength: ['sleeveLength', 'sleeveLength'],
  backNeckDepth: ['backNeckSeamDepth', 'backNeckDepth'], backNeckDepthEdge: ['backNeckDepthEdge', 'backNeckDepth'],
  neckWidth: ['neckWidthOpen', 'neckWidth'], frontNeckDepth: ['frontNeckDepthOpen', 'frontNeckDepth'], neckSeamWidth: ['neckSeamWidth', 'neckSeamWidth'],
  neckbandHeight: ['neckbandHeight', 'neckbandHeight'], neckOpeningCirc: ['neckbandLength', 'neckOpeningCirc'], shoulderDrop: ['shoulderDrop', 'shoulderDrop'],
  acrossFront: ['acrossFront', 'acrossFront'], acrossBack: ['acrossBack', 'acrossBack'], acrossFront6: ['acrossFront6', 'acrossFront'], acrossBack6: ['acrossBack6', 'acrossBack'],
}
const NAMES = { bicepsHalf1in: '소매통단면(1″ 아래)', backNeckDepth: '뒷목 깊이(솔기)', backNeckDepthEdge: '뒷목 깊이(완성 끝)', acrossFront6: '앞품(HPS 6″ 아래)', acrossBack6: '뒤품(HPS 6″ 아래)' }

// 비교 모델이 가정인 줄: 늘리지 않은 넥밴드 길이 ≈ 완성 칼라를 놓아 둔 둘레(실제는 몸판이 덜 오그라들어 더 길다 → 하한)
const ASSUMED = { neckOpeningCirc: '패턴의 넥밴드 재단 길이(하한)와 완성 칼라 실측(몸판이 다 오그라들지 않아 더 김)을 같다고 본 비교' }
/** 범위 대조: 패턴 값이 [min, max] 안이면 차이 0, 밖이면 가까운 끝까지의 거리(부호 포함) */
function rangeRow(key, pmv, ref) {
  const [, tk] = MAP[key], tol = PHYSICAL[tk], basis = ASSUMED[key] ? 'assumed' : tol.basis
  let d = pmv < ref.min ? pmv - ref.min : pmv > ref.max ? pmv - ref.max : 0
  if (Math.abs(d) < 0.05) d = 0 // -0 표시 방지
  // 출처 1개뿐이면 범위가 한 점 → 판정하지 않고 정보로 내린다(td-fix-01 A-1)
  const status = ref.single ? 'info' : Math.abs(d) <= tol.pass + 1e-9 ? 'pass' : Math.abs(d) <= tol.warn + 1e-9 ? 'warn' : basis === 'assumed' ? 'warn' : 'fail'
  const srcs = [...ref.sources, ...tol.sources]
  return { key, name: NAMES[key] || tol.name, pattern: +pmv.toFixed(1), ref: { min: ref.min, max: ref.max, median: ref.median, n: ref.n, single: ref.single, normalized: ref.normalized, H: ref.H, ratioMin: ref.ratioMin, ratioMax: ref.ratioMax }, diff: +d.toFixed(1),
    tol: { pass: tol.pass, warn: tol.warn }, basis, note: ASSUMED[key], sources: [...new Set(srcs)], status, items: ref.items }
}

/** 기준 실물 값(공개 스펙 합의 범위) 대비표 */
export function referenceTable(pm) {
  const C = consensus(pm.chestHalf1in), rows = []
  for (const [k, ref] of Object.entries(C)) {
    const pk = MAP[k]?.[0]
    if (!pk || pm[pk] == null) continue
    rows.push(rangeRow(k, pm[pk], ref))
  }
  return { rows, specs: REF_SPECS.map((s) => ({ id: s.id, name: s.name, source: s.source, note: s.note || '' })) }
}

/** 사용자 실측(mm, POM 키) 대비표: 실측 − 패턴 */
export function physicalTable(pm, measured = {}) {
  const rows = []
  for (const [k, v] of Object.entries(measured)) {
    const m = MAP[k]
    if (!m || pm[m[0]] == null || !Number.isFinite(v)) continue
    const tol = PHYSICAL[m[1]], d = v - pm[m[0]]
    rows.push({ key: k, name: NAMES[k] || tol.name, measured: v, pattern: +pm[m[0]].toFixed(1), diff: +d.toFixed(1), tol: { pass: tol.pass, warn: tol.warn }, basis: tol.basis, sources: tol.sources,
      status: Math.abs(d) <= tol.pass ? 'pass' : Math.abs(d) <= tol.warn ? 'warn' : tol.basis === 'assumed' ? 'warn' : 'fail' })
  }
  return { rows }
}

/** P4 검사 줄: 실측이 있으면 실측, 없으면 기준 실물 값(M 사이즈일 때만 판정) */
export function physicalChecks(pm, { measured, sizeM } = {}) {
  const useUser = measured && Object.keys(measured).length
  const tbl = useUser ? physicalTable(pm, measured) : referenceTable(pm)
  return tbl.rows.map((r) => {
    const lim = { pass: [-r.tol.pass, r.tol.pass], warn: [-r.tol.warn, r.tol.warn] }
    const rng = r.ref.min === r.ref.max ? `${r.ref.min}` : `${r.ref.min}~${r.ref.max}`
    const expect = useUser ? `실측 ${r.measured}mm ± ${r.tol.pass}`
      : r.ref.single ? `기준 ${rng}mm(출처 1개 — 참고, 판정 안 함)`
        : `기준 ${r.ref.normalized ? `가슴 비례 ${r.ref.ratioMin.toFixed(3)}~${r.ref.ratioMax.toFixed(3)} → ` : ''}${rng}mm(${r.ref.n}개 스펙) ± ${r.tol.pass}`
    return mk({ id: `P4.physical.${r.key}`, name: `${r.name}: ${useUser ? '실물 실측' : '기준 실물 값'}과 같은가`, value: r.diff, expect,
      limits: (useUser || sizeM) && !r.ref?.single ? lim : null, basis: r.basis, note: r.note, sources: r.sources, pattern: r.pattern, ref: r.ref, measured: r.measured,
      meaning: r.diff > 0 ? `패턴이 ${useUser ? '실물' : '기준 범위'}보다 ${r.diff}mm 크다` : `패턴이 ${useUser ? '실물' : '기준 범위'}보다 ${-r.diff}mm 작다`,
      fix: `${r.name}을(를) ${useUser ? '실측' : '기준 범위'} 쪽으로 조정. 같은 방향 차이가 반복되면 엔진 규칙 문제(S12)`, fixKind: 'user' })
  })
}
