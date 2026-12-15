// 검증기 (engine.md 4절): 닫힘·자기교차·솔기 짝 길이·곡선 꺾임·치수 오차. 실패하면 고칠 치수를 한국어로 알려 준다.
import { sampleEdges } from './sa.mjs'
import { validateShirt } from './shirt/validate.mjs'
import { preChecks } from '../verify/structure.mjs'

const cm = (mm) => (Math.round(mm) / 10).toString()

export function wiggles(pts) {
  let last = 0, flips = 0
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1]
    const cr = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])
    if (Math.abs(cr) < 0.02) continue
    const s = Math.sign(cr)
    if (last && s !== last) flips++
    last = s
  }
  return flips
}
function segX(p, q, r, s) {
  const d1x = q[0] - p[0], d1y = q[1] - p[1], d2x = s[0] - r[0], d2y = s[1] - r[1]
  const den = d1x * d2y - d1y * d2x
  if (Math.abs(den) < 1e-12) return false
  const t = ((r[0] - p[0]) * d2y - (r[1] - p[1]) * d2x) / den
  const u = ((r[0] - p[0]) * d1y - (r[1] - p[1]) * d1x) / den
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6
}
export function selfIntersectsPoly(poly) { return selfIntersects(poly) }
function selfIntersects(poly) {
  const n = poly.length
  for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) {
    if (i === 0 && j === n - 1) continue
    if (segX(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) return true
  }
  return false
}

const NAMES = { chestHalf: '가슴단면', length: '총장', shoulder: '어깨너비', hemHalf: '밑단단면', bicepsHalf: '소매통단면', sleeveLength: '소매길이',
  sleeveOpeningHalf: '소매단단면', neckWidth: '넥 너비', frontNeckDepth: '앞목 깊이', backNeckDepth: '뒷목 깊이', neckbandHeight: '넥밴드 높이' }

/** 던지지 않는다(12/4): 계산할 수 없거나 조각·변이 빠진 도면은 ok:false와 이유 문장을 돌려준다 */
export function validate(g) {
  let pre = [], r = null, err = null
  try { pre = preChecks(g).filter((x) => x.status === 'fail') } catch { pre = [] }
  try { r = validate0(g) } catch (e) { err = e }
  const list = pre.map((x) => ({ id: x.id, message: x.reason }))
  if (err && !list.length) list.push({ id: 'compute', message: `계산할 수 없는 모양입니다(${String(err.message || err).slice(0, 120)})` })
  if (r && !list.length) return r
  const add = list.map((x) => ({ id: x.id, name: '도면을 계산할 수 있는가', ok: false, value: null, limit: null, message: x.message }))
  return { ok: false, checks: [...add, ...(r?.checks || [])], messages: [...new Set([...list.map((x) => x.message), ...(r?.messages || [])])], warnings: r?.warnings || [] }
}
function validate0(g) {
  if (g.item === 'shirt') return validateShirt(g) // 셔츠는 V1~V15 규칙 세트(shirt-v1 5절). 티셔츠 규칙은 그대로
  const checks = []
  const add = (id, name, ok, value, limit, message) => checks.push({ id, name, ok, value, limit, message: ok ? null : message })
  const piece = (id) => g.pieces.find((p) => p.id === id)
  // 1 닫힘 + 자기교차
  for (const pc of g.pieces) {
    const samp = sampleEdges(pc, 6)
    const poly = []
    for (const s of samp) for (const p of s.pts.slice(0, -1)) poly.push(p)
    const last = samp[samp.length - 1].pts.at(-1), first = poly[0]
    const closed = Math.hypot(last[0] - first[0], last[1] - first[1]) < 0.05
    add(`closed.${pc.id}`, `${pc.name} 윤곽 닫힘`, closed, null, null, `${pc.name} 윤곽이 닫히지 않았습니다. 치수를 바꿔 다시 그려 보세요.`)
    const x = selfIntersects(poly)
    add(`cross.${pc.id}`, `${pc.name} 자기교차`, !x, x ? 1 : 0, 0, `${pc.name} 선이 서로 교차합니다. 어깨·가슴·소매통 치수가 서로 맞지 않는 값일 수 있습니다.`)
  }
  // 2 솔기 짝 길이
  const lenOf = (s) => g.pieces.flatMap((p) => p.edges).find((e) => e.id === s.replace('~', '')).lengthMm
  const sum = (x) => (Array.isArray(x) ? x : [x]).reduce((t, s) => t + lenOf(s), 0)
  for (const s of g.seams) {
    const a = sum(s.a), b = sum(s.b), d = a - b
    if (s.kind === 'plain') add(`seam.${s.id}`, `솔기 ${s.id} 길이 짝`, Math.abs(d) <= 2, +d.toFixed(2), '±2mm', `${s.id} 솔기 길이가 ${Math.abs(d).toFixed(1)}mm 어긋납니다.`)
    else if (s.kind === 'set-in') add(`seam.${s.id}`, `소매산↔진동 ${s.id}`, d >= -2 && d <= 10, +d.toFixed(2), '-2~10mm', `소매산이 진동과 ${d.toFixed(1)}mm 차이 납니다. 소매통·어깨 치수를 조정하세요.`)
    else if (s.kind === 'band') { const ratio = a / b; add(`seam.${s.id}`, '넥밴드↔넥라인', ratio >= 0.75 && ratio <= 0.95, +ratio.toFixed(3), '0.75~0.95', '넥밴드가 넥라인에 비해 너무 길거나 짧습니다.') }
  }
  // 소매산 − 진동둘레(한쪽): 0~10mm
  const capTot = lenOf('sleeveR.capF') + lenOf('sleeveR.capB'), armTot = lenOf('front.armholeR') + lenOf('back.armholeR')
  const capEase = capTot - armTot
  add('capEase', '소매산 − 진동둘레', capEase >= 0 && capEase <= 10, +capEase.toFixed(2), '0~10mm',
    capEase < 0 ? `소매통(${cm(2 * g.measured.bicepsHalf)}cm 둘레)이 너무 넓어 소매산이 진동보다 짧아집니다. 소매통단면을 줄이거나 어깨를 내리세요.` : '소매산이 진동보다 너무 깁니다.')
  // 3 곡선 꺾임
  const pts = (pcId, names) => { const pc = piece(pcId); const m = new Map(sampleEdges(pc, 3).map((s) => [s.edge.id, s.pts])); return names.flatMap((n) => m.get(`${pcId}.${n}`)) }
  const capW = wiggles(pts('sleeveR', ['capF', 'capB']))
  add('wiggle.cap', '소매산 꺾임', capW <= 2, capW, '≤2', `소매산이 물결치듯 꺾입니다(${capW}회). 소매통단면을 줄이거나 어깨를 내려 보세요.`)
  const armW = Math.max(wiggles(pts('front', ['armholeR'])), wiggles(pts('back', ['armholeR'])))
  add('wiggle.armhole', '진동 꺾임', armW <= 1, armW, '≤1', '진동 곡선이 꺾입니다. 가슴단면과 어깨너비 차이를 줄여 보세요.')
  const neckW = Math.max(wiggles(pts('front', ['neckR'])), wiggles(pts('back', ['neckR'])))
  add('wiggle.neck', '넥라인 꺾임', neckW <= 1, neckW, '≤1', '넥라인 곡선이 꺾입니다.')
  // 4 소매산 가능 여부와 형태
  const d = g.derived
  add('capHeight', '소매산 높이', d.capFeasible && d.capHeightMm >= 40, d.capHeightMm, '≥40mm',
    !d.capFeasible
      ? `소매통단면이 너무 넓어 소매산을 만들 수 없습니다. 소매통단면을 ${cm(Math.max(100, d.armholeFrontMm + d.armholeBackMm - 20) / 2)}cm 이하로 줄이거나 어깨를 내리세요.`
      : `소매산 높이가 ${cm(d.capHeightMm)}cm로 너무 낮습니다. 소매통단면을 줄이거나 어깨를 내리세요.`)
  add('sleeveLen', '소매길이 ≥ 소매산 높이', g.measured.sleeveLength >= d.capHeightMm + 15, g.measured.sleeveLength, `≥${cm(d.capHeightMm + 15)}cm`,
    `소매길이가 소매산 높이(${cm(d.capHeightMm)}cm)보다 짧아 소매단이 만들어지지 않습니다. 소매길이를 ${cm(d.capHeightMm + 40)}cm 이상으로 하세요.`)
  // 5 치수 오차
  const inp = g.input.mm
  let worst = 0, worstKey = ''
  for (const k of Object.keys(NAMES)) { const e = Math.abs(g.measured[k] - inp[k]); if (e > worst) { worst = e; worstKey = k } }
  add('dimError', '입력 치수 오차', worst <= 1, +worst.toFixed(2), '≤1mm', `${NAMES[worstKey]}이(가) 요청과 ${worst.toFixed(1)}mm 다릅니다.`)
  // 6 참고 경고(실패 아님)
  const warnings = []
  if (inp.shoulder / 2 > inp.chestHalf / 2 + 5) warnings.push('어깨너비가 가슴단면보다 넓어 옆선이 안쪽으로 기웁니다. 오버핏이라면 가슴단면도 함께 늘려 보세요.')
  if (inp.sleeveOpeningHalf > inp.bicepsHalf + 1) warnings.push('소매단이 소매통보다 넓은 플레어 소매입니다.')
  const failed = checks.filter((c) => !c.ok)
  return { ok: failed.length === 0, checks, messages: [...new Set(failed.map((c) => c.message))], warnings }
}
