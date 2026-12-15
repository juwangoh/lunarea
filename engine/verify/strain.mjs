// ⑧ V2 wear: 시뮬 결과의 삼각형 신장 맵(docs/master-engine-v2-1202.md 2절). 품목과 무관: 메쉬(휴지 2D 좌표·삼각형)와 정착 위치만 읽는다.
// 삼각형마다 변형 기울기 F = [x1−x0, x2−x0] · [u1−u0, u2−u0]⁻¹ (3×2). 재료축(결) 방향 단위벡터 w(경사)·f(위사)에 대해
//   경사 신장 = |F·w| − 1, 위사 신장 = |F·f| − 1, 전단 = 두 축 사이 각 − 90°(도)
// 기준: 우븐 3%(docs/build-1202.md·sim-shirt.mjs 휴지 신장 기준, 사용자 결정 12/1 ④ "우븐 3% 유지").
//       니트(사용자 결정 12/2 ③): 원단 KES-FB1 인장값에서 계산한다 — knitLimit()
//         ε_c = EMT × (T_c / Fm)^(LT / (2 − LT))
//         · EMT = 최대 하중 Fm(500 gf/cm = 490.3 N/m, KES-FB1 표준)에서의 신장률, LT = 인장 선형성 — presets si(Ramaiah 면 싱글 저지, phys-02에서 원문 대조)
//         · 하중-신장 곡선을 F = Fm(ε/EMT)^n 으로 보면 WT = Fm·EMT/(n+1), LT = WT/(Fm·EMT/2) = 2/(n+1) → 1/n = LT/(2−LT) [유도: KES 정의식]
//         · T_c = P_c × r : 입은 옷 둘레 방향 장력(라플라스 식 [유도]), r = 몸 가슴둘레/2π, P_c = 1.0 kPa = 압박복 '약한 압박(mild)' 하한
//           (MDPI IJERPH 2022 압박 등급 mild 1~1.9 kPa, https://www.mdpi.com/1660-4601/19/23/15765). 평상복 티는 압박복 하한보다 약해야 한다는 선택은 [튜닝]
//         · 판정: ε ≤ ε_c 통과 · ε_c < ε ≤ EMT 경고(압박복 수준) · ε > EMT 실패(KES 최대 하중을 넘는 당김 = 끼임)
//         · si(KES 값)가 없는 원단은 [근거 없음] → 정보만
// 솔기 짝 점에 닿은 삼각형은 뺀다(sim-shirt.mjs restStrain과 같은 이유: 솔기 구속이 국소 신장을 만든다).
import { row, pack } from './make.mjs'

export const STRAIN_LIMITS = {
  woven: { pct: 3, warnPct: 5, basis: '우븐 3%: docs/build-1202.md·test/sim-shirt.mjs 휴지 신장 기준(사용자 결정 12/1 ④ 유지). 경고 5%: sim-shirt 남 WARN 범위' },
  knit: { basis: '니트: KES EMT·LT에서 계산(ε_c = EMT·(P_c·r/Fm)^(LT/(2−LT)), P_c 1.0kPa [튜닝: 약한 압박 하한 MDPI 2022], Ramaiah KES)', none: '[근거 없음] 이 원단은 KES 값(si)이 없다' },
  areaPct: { pass: 1, basis: '[근거 없음] 기준을 넘는 면적 비율 허용(신장 맵 표시용)' },
  quantile: 0.99, // 최대값 대신 상위 1%(점 하나 튐 제외, sim-shirt p99와 같은 방식)
}
export const KES_FM_NPM = 490.3 // 500 gf/cm (KES-FB1 인장 최대 하중)
export const COMFORT_KPA = 1.0 // [튜닝] 압박복 약한 압박 하한(MDPI 2022)
export const CHEST_DEFAULT_MM = 940 // 몸이 없을 때 designer-m 가슴
/** KES si → 니트 신장 기준(%). si.lt가 없으면 si.source의 'LT 0.632' 글자에서 읽는다. 값이 없으면 null */
export function knitLimit(si, { chestMm = CHEST_DEFAULT_MM } = {}) {
  const emt = si?.emt
  const lt = si?.lt ?? Number(String(si?.source || '').match(/LT\s*([\d.]+)/)?.[1])
  if (!(emt > 0) || !(lt > 0 && lt < 2)) return null
  const r = chestMm / (2 * Math.PI) / 1000, T = COMFORT_KPA * 1000 * r
  const pct = 100 * emt * Math.pow(T / KES_FM_NPM, lt / (2 - lt))
  return { pct, emtPct: 100 * emt, lt, tensionNpm: T, radiusMm: r * 1000 }
}

/** base64 → 형식 배열(브라우저·Node 공용) */
export const decodeB64 = (b64, T) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new T(u.buffer) }

/**
 * app/media/sim-cache/*.json(scripts/precompute-sim.mjs 형식) + 같은 garment로 다시 만든 메쉬(buildMesh) → strainMap 입력.
 * @param cache 캐시 JSON  @param mesh buildMesh(simInput(garment), {h}) 결과(rest·tris·pieceOf·pieces·seams)
 * @returns {{ok, reason?, input?}} 점·삼각형이 캐시와 다르면 ok:false
 */
export function simFromCache(cache, mesh) {
  const tris = decodeB64(cache.mesh.tris, cache.trisType === 'u32' ? Uint32Array : Uint16Array)
  if (mesh.n !== cache.n || mesh.tris.length !== tris.length || !mesh.tris.every((v, i) => v === tris[i])) return { ok: false, reason: `메쉬가 캐시와 다름(점 ${mesh.n} vs ${cache.n}, 삼각형 ${mesh.tris.length / 3} vs ${tris.length / 3})` }
  return { ok: true, input: { rest: mesh.rest, tris: mesh.tris, pos: decodeB64(cache.pos, Float32Array), pieceOf: mesh.pieceOf, pieces: mesh.pieces, seams: mesh.seams, metrics: cache.metrics, settled: cache.settled } }
}

/**
 * @param sim {rest(2n), tris, pos(3n), pieceOf, pieces:[{id, fabricRole?}], seams?:[{pairs}]}
 * @param opts.grain {pieceId: 각도(도)} 결 방향(0 = 세로 y축). 없으면 0
 * @returns {{ tris:[{t, piece, warp, weft, shear, max}], per:{piece:{n, area, p99, max, overArea, at}}, total }}
 */
export function strainMap(sim, { grain = {}, limitPct = 3 } = {}) {
  const { rest: U, tris: T, pos: X, pieceOf, pieces } = sim
  const seamV = new Set()
  for (const s of sim.seams || []) for (const v of s.pairs) seamV.add(v)
  const out = [], per = {}
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t], b = T[t + 1], c = T[t + 2]
    if (seamV.has(a) || seamV.has(b) || seamV.has(c)) continue
    const pc = pieces[pieceOf[a]], ang = ((grain[pc.id] || 0) * Math.PI) / 180
    const du1 = [U[2 * b] - U[2 * a], U[2 * b + 1] - U[2 * a + 1]], du2 = [U[2 * c] - U[2 * a], U[2 * c + 1] - U[2 * a + 1]]
    const det = du1[0] * du2[1] - du2[0] * du1[1]
    if (Math.abs(det) < 1e-9) continue
    const dx1 = [X[3 * b] - X[3 * a], X[3 * b + 1] - X[3 * a + 1], X[3 * b + 2] - X[3 * a + 2]], dx2 = [X[3 * c] - X[3 * a], X[3 * c + 1] - X[3 * a + 1], X[3 * c + 2] - X[3 * a + 2]]
    // F = Dx · Du⁻¹, Du⁻¹ = [[d22, −d21], [−d12, d11]] / det (열: du1, du2)
    const i00 = du2[1] / det, i01 = -du2[0] / det, i10 = -du1[1] / det, i11 = du1[0] / det
    const Fu = [0, 1, 2].map((k) => dx1[k] * i00 + dx2[k] * i10), Fv = [0, 1, 2].map((k) => dx1[k] * i01 + dx2[k] * i11)
    const w = [Math.sin(ang), Math.cos(ang)], f = [Math.cos(ang), -Math.sin(ang)]
    const Fw = [0, 1, 2].map((k) => Fu[k] * w[0] + Fv[k] * w[1]), Ff = [0, 1, 2].map((k) => Fu[k] * f[0] + Fv[k] * f[1])
    const lw = Math.hypot(...Fw), lf = Math.hypot(...Ff)
    const cos = (Fw[0] * Ff[0] + Fw[1] * Ff[1] + Fw[2] * Ff[2]) / (lw * lf || 1)
    const warp = 100 * (lw - 1), weft = 100 * (lf - 1), shear = (Math.acos(Math.max(-1, Math.min(1, cos))) * 180) / Math.PI - 90
    const area = Math.abs(det) / 2, mx = Math.max(warp, weft)
    out.push({ t: t / 3, piece: pc.id, warp, weft, shear, max: mx })
    const e = (per[pc.id] ??= { n: 0, area: 0, overArea: 0, vals: [], max: -Infinity, at: null, trim: pc.fabricRole === 'trim' })
    e.n++; e.area += area; e.vals.push(mx)
    if (mx > limitPct) e.overArea += area
    if (mx > e.max) { e.max = mx; e.at = [Math.round((U[2 * a] + U[2 * b] + U[2 * c]) / 3), Math.round((U[2 * a + 1] + U[2 * b + 1] + U[2 * c + 1]) / 3)] }
  }
  let A = 0, O = 0
  for (const e of Object.values(per)) {
    e.vals.sort((x, y) => x - y); e.p99 = e.vals[Math.floor(e.vals.length * STRAIN_LIMITS.quantile)] ?? e.max; delete e.vals
    e.overPct = (100 * e.overArea) / (e.area || 1)
    if (!e.trim) { A += e.area; O += e.overArea }
  }
  return { tris: out, per, total: { area: A, overArea: O, overPct: (100 * O) / (A || 1) } }
}

/**
 * V2 신장 줄. sim이 없으면 '대기'.
 * @param sim strainMap 입력(simFromCache().input) · @param fabric {type:'knit'|'woven', si?:{emt}}
 */
export function strainRows(sim, fabric = {}, { body = null } = {}) {
  if (!sim) return [row('V2.strain', 'wait', null, '우븐 3% / 니트 KES 계산', STRAIN_LIMITS.woven.basis, '대기: 시뮬 정착 결과가 없다(sim 입력 필요)', { kind: 'strain' })]
  const woven = fabric.type === 'woven'
  const K = woven ? null : knitLimit(fabric.si, { chestMm: body?.measurements?.chest })
  const lim = woven ? STRAIN_LIMITS.woven.pct : K ? K.pct : 10
  const m = strainMap(sim, { grain: sim.grain || {}, limitPct: lim })
  const body3 = Object.entries(m.per).filter(([, e]) => !e.trim)
  const worst = body3.reduce((w, [id, e]) => (e.p99 > w.p99 ? { id, ...e } : w), { p99: -Infinity })
  const rows = []
  let st = 'info', limitTxt, basis
  if (woven) { const L = STRAIN_LIMITS.woven; st = worst.p99 <= L.pct ? 'pass' : worst.p99 <= L.warnPct ? 'warn' : 'fail'; limitTxt = `상위 1% ≤ ${L.pct}%`; basis = L.basis }
  else if (K) { st = worst.p99 <= K.pct ? 'pass' : worst.p99 <= K.emtPct ? 'warn' : 'fail'; limitTxt = `상위 1% ≤ ${K.pct.toFixed(1)}%(EMT ${K.emtPct.toFixed(1)}% 넘으면 실패)`; basis = `${STRAIN_LIMITS.knit.basis} · LT ${K.lt} · r ${K.radiusMm.toFixed(0)}mm · T ${K.tensionNpm.toFixed(0)}N/m` }
  else { limitTxt = STRAIN_LIMITS.knit.none; basis = STRAIN_LIMITS.knit.none }
  rows.push(row('V2.strain.max', st, worst.p99, limitTxt, basis,
    st === 'pass' || st === 'info' ? `가장 늘어난 조각 ${worst.id} 상위 1% ${worst.p99.toFixed(1)}%` : `${worst.id}가 ${worst.p99.toFixed(1)}% 늘어나 끼인다(패턴 좌표 ${worst.at})`,
    { kind: 'strain', piece: worst.id, at: worst.at, limitPct: +lim.toFixed(2), per: Object.fromEntries(Object.entries(m.per).map(([k, e]) => [k, { p99: +e.p99.toFixed(2), max: +e.max.toFixed(2), overPct: +e.overPct.toFixed(2), trim: e.trim }])) }))
  const L2 = STRAIN_LIMITS.areaPct, regions = body3.filter(([, e]) => e.overArea > 0).sort((a, b) => b[1].overArea - a[1].overArea).map(([id, e]) => `${id} ${e.overPct.toFixed(1)}%`)
  rows.push(row('V2.strain.area', m.total.overPct <= L2.pass ? 'pass' : 'warn', m.total.overPct, `기준 넘는 면적 ≤ ${L2.pass}%`, L2.basis,
    regions.length ? `기준(${lim.toFixed(1)}%)을 넘는 부위(끼임): ${regions.slice(0, 4).join(', ')}` : '기준을 넘는 면적 없음', { kind: 'strain', regions }))
  const shearMax = Math.max(...m.tris.filter((x) => !m.per[x.piece].trim).map((x) => Math.abs(x.shear)))
  rows.push(row('V2.strain.shear', 'info', shearMax, '정보', '전단 각(재료축 사이 각 − 90°)', `최대 전단 ${shearMax.toFixed(1)}°`, { kind: 'strain' }))
  return rows
}
export { pack }
