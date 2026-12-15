// 검사 한 줄(Check)을 만드는 공통 함수. 형식: docs/engine-v2-accuracy.md 2절.
// - limits가 없으면 정보(info). pass 범위 안 → pass, warn 범위 안 → warn, 밖 → fail.
// - basis 'assumed'(근거 없는 임계값)는 fail을 내지 않는다(최대 warn).
export const r1 = (v) => (v == null || !Number.isFinite(v) ? v : Math.round(v * 10) / 10)
const inR = (v, r) => r && v >= r[0] - 1e-9 && v <= r[1] + 1e-9

export function mk({ id, name, value, unit = 'mm', expect, limits = null, basis = 'source', sources = [], meaning = '', fix = '', fixKind = 'engine', ...rest }) {
  let status = 'info'
  if (limits && value != null && Number.isFinite(value)) {
    status = inR(value, limits.pass) ? 'pass' : inR(value, limits.warn) ? 'warn' : 'fail'
    if (status === 'fail' && basis === 'assumed') status = 'warn'
  }
  if (!expect && limits) expect = fmtRange(limits.pass, unit)
  return { id, name, value: r1(value), unit, expect: expect || '', limits, status, basis, sources, meaning, fix, fixKind, ...rest }
}
export function fmtRange([a, b], unit = 'mm') {
  const u = unit === '°' ? '°' : unit === '%' ? '%' : unit === '' ? '' : unit
  if (a === -Infinity) return `≤ ${r1(b)}${u}`
  if (b === Infinity) return `≥ ${r1(a)}${u}`
  if (Math.abs(a + b) < 1e-9) return `±${r1(b)}${u}`
  const mid = (a + b) / 2
  if (Math.abs(b - mid - (mid - a)) < 1e-9 && unit === '°') return `${r1(mid)} ± ${r1(b - mid)}°`
  return `${r1(a)}~${r1(b)}${u}`
}
/** |값| 상한 하나로 대칭 범위 */
export const absLim = (pass, warn) => ({ pass: [-pass, pass], warn: [-warn, warn] })
