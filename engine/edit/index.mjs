// ⑦ 편집 층 엔진(품목 무관, docs/master-engine-v2-1202.md 1절): 핸들 = 입력값 하나.
// 끈 거리(mm) → 수치 미분 + 뉴턴(최대 4회, 잔차 ≤ 0.5mm)으로 입력값 역산 → 재제도.
// 한계: 품목 LIMITS → ⑧ V1 + 제작 불가(A, verify/classify.mjs) 검사(+ 몸이 있으면 V2 B 검사)가 처음 실패하는 지점을 이분 탐색해 그 앞에서 멈추고 stopped:{reason}을 돌려준다.
// 제도·검사가 던지는 예외는 밖으로 나가지 않는다: 그 입력은 '계산되지 않는 모양'으로 보고 같은 방식으로 그 앞에서 멈춘다(kind 'error').
// 결과는 modify.applyChange와 같은 형식 { ok, input, label } + { verify, stopped?, moved, param } — state.applyInput(input, {label})로 이력·되돌리기가 그대로 붙는다.
// 품목이 내는 것(draft/<품목>/handles.mjs의 spec): { item, draft, freeze, limits, toIR, guards, handles }. 엔진은 품목 이름으로 분기하지 않는다.
import { verifyMake } from '../verify/make.mjs'
import { verifyAll, fromCheck } from '../verify/all.mjs'
import { makeFails } from '../verify/classify.mjs'
import { BACKOFF_MAX, DERIV_STEP, NEWTON_MAX, RESIDUAL_MM, BISECT_MM, BISECT_MAX, ROUND, SCAN_MM, SCAN_CACHE } from './limits.mjs'

const DIR = { tshirt: 'tee' } // 품목 id → draft 폴더 이름(다르면만)
const cache = new Map()
/** 품목 handles.mjs 불러오기: engine/draft/<폴더>/handles.mjs의 export spec */
export async function loadSpec(item = 'tshirt') {
  const dir = DIR[item] || item
  if (!cache.has(dir)) cache.set(dir, (await import(new URL(`../draft/${dir}/handles.mjs`, import.meta.url))).spec)
  return cache.get(dir)
}

const rnd = (v) => Math.round(v * ROUND) / ROUND
const AX = { x: 0, y: 1 }
const fmt = (v, unit = 'cm') => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(1)}${unit === 'deg' ? '°' : unit}`

// 순차 점검 기억: 품목 선언 객체마다, 같은 시작 입력·옵션·원단·몸·핸들의 격자 결과(실패 줄 하나 또는 null). 검사는 순수 함수라 같은 입력이면 같다
const scans = new WeakMap()
function scanStore(spec, key) {
  if (!scans.has(spec)) scans.set(spec, new Map())
  const m = scans.get(spec)
  let v = m.get(key)
  if (v) m.delete(key); else v = new Map()
  m.set(key, v)
  while (m.size > SCAN_CACHE) m.delete(m.keys().next().value)
  return v
}
/** 지금 패턴의 핸들 위치(mm, 조각 좌표)·라벨·현재값·한계 */
export function handleList(spec, ctx) {
  const r = spec.draft(ctx.input, { ...ctx, verify: false })
  if (r.errors?.length) return { ok: false, errors: r.errors }
  const g = r.garment, base = spec.freeze(g, ctx.input)
  return {
    ok: true, item: spec.item,
    handles: spec.handles.filter((h) => !h.when || h.when(g)).map((h) => { // when: 그 입력이 있는 패턴에서만 보이는 핸들(PC1 12/13 티 허리·어깨 경사)
      const p = h.point(g)
      return { id: h.id, label: h.label, piece: h.piece, axis: h.axis, param: h.param, unit: h.unit || 'cm', group: h.group || null,
        point: [+p[0].toFixed(2), +p[1].toFixed(2)], value: base[h.param], limits: spec.limits[h.param] || null, layout: g.layout?.[h.piece] || null, note: h.note || null }
    }),
  }
}

/**
 * 선 고치기 한 번. 상태는 바꾸지 않는다(확정은 호출하는 쪽이 state.applyInput).
 * @param ctx { input, options?, fabricId?, body?, rangeFn?, rangeNote? }  @param drag { id, dxMm, dyMm }
 *   body가 있으면 한계에 몸 기준(어깨 걸침 가드·B 검사)이 들어간다. rangeFn = verify/range-cache.mjs rangeFor(Node)
 */
export function solveDrag(spec, ctx, { id, dxMm = 0, dyMm = 0 } = {}) {
  const t0 = performance.now()
  const h = spec.handles.find((x) => x.id === id)
  if (!h) return { ok: false, ask: `핸들 '${id}'가 없습니다. (${spec.handles.map((x) => x.id).join(', ')})` }
  const ax = AX[h.axis], d = Number(ax === 0 ? dxMm : dyMm)
  if (!Number.isFinite(d) || Math.abs(d) < 1e-6) return { ok: false, ask: `${h.label} 핸들은 ${h.axis === 'x' ? '가로' : '세로'}로만 움직입니다. 움직인 거리가 0입니다.` }
  const dopt = { options: ctx.options, fabricId: ctx.fabricId, body: ctx.body, svg: false, verify: false }
  const safe = (fn) => { try { return fn() } catch (e) { return { err: [`이 모양은 제도·검사가 계산되지 않습니다(${e.message})`], threw: e.message } } }
  const why = (c) => ({ id: c.threw ? 'exception' : 'draft', reason: c.err.join(' / ') })
  const s0 = safe(() => { const r = spec.draft(ctx.input, dopt); return r.errors?.length ? { err: r.errors } : { g: r.garment, P: h.point(r.garment), base: spec.freeze(r.garment, ctx.input) } })
  if (s0.err) return { ok: false, ask: s0.err.join(' / ') }
  const g0 = s0.g, P0 = s0.P, base = s0.base, p0 = base[h.param]
  const [lo, hi] = spec.limits[h.param] || [-Infinity, Infinity]
  const target = P0[ax] + d
  const at = (p) => safe(() => { const r = spec.draft({ ...base, [h.param]: p }, dopt); return r.errors?.length ? { err: r.errors } : { g: r.garment, P: h.point(r.garment) } })
  // 한계 = 새 실패: V1(봉제 가능, 몸 기준 가드 포함) + 제작 불가(A) 기존 검사(12/3 엔진 보강 A: G8 등 V1이 안 보는 것) + 몸이 있으면 V2 wear의 B 검사(사용자 결정 12/2 ④).
  // 처음 상태에서 이미 실패하던 줄은 한계로 보지 않는다
  const withB = !!ctx.body
  const memo = new Map()
  const atV = (p) => { if (!memo.has(p)) memo.set(p, atV0(p)); return memo.get(p) }
  const atV0 = (p) => safe(() => { const r = spec.draft({ ...base, [h.param]: p }, { ...dopt, verify: true }); return r.errors?.length ? { err: r.errors } : { g: r.garment, fails: failsOf(r.garment) } })
  const failsOf = (g) => {
    const v1 = verifyMake(spec.toIR(g), { garment: g, guards: spec.guards || [], body: ctx.body || null }).rows.filter((x) => x.status === 'fail')
    const A = makeFails(g).map((c) => fromCheck(c))
    const B = withB ? (g.verification?.groups?.find((x) => x.id === 'B')?.checks || []).filter((c) => c.status === 'fail').map((c) => fromCheck(c)) : []
    return [...v1, ...A, ...B]
  }
  const v0 = atV(p0)
  if (v0.err) return { ok: false, ask: v0.err.join(' / ') }
  const baseFail = new Set(v0.fails.map((x) => x.id))
  const newFail = (p) => { const c = atV(p); if (c.err) return { row: why(c) }; const f = c.fails.find((x) => !baseFail.has(x.id)); return f ? { row: f } : null }
  const stopOf = (w) => ({ kind: w.id === 'exception' || /\.compute/.test(w.id) ? 'error' : /^B\d/.test(w.id) ? 'wear' : 'v1', check: w.id, reason: w.reason, value: w.value ?? null, limit: w.limit ?? null, basis: w.basis ?? null })

  /** 제도 규칙이 입력을 막은 곳(예: 셔츠 밑단 ≥ 허리): 점이 아직 움직이는 마지막 값을 p0 ↔ pBad 사이에서 이분 탐색 */
  const ruleStop = (pBad, cBad) => {
    let ok = p0, ng = pBad
    const Pend = cBad.P[ax], gain = Math.abs(deriv || 1)
    for (let k = 0; k < BISECT_MAX && Math.abs(ng - ok) * gain > BISECT_MM; k++) { const mid = (ok + ng) / 2, c = at(mid); if (!c.err && Math.abs(c.P[ax] - Pend) > 0.05) ok = mid; else ng = mid }
    const warn = cBad.g?.derived?.warnings?.[0]
    return { p: ok, cur: at(ok), stop: { kind: 'rule', check: 'draft-rule', reason: `제도 규칙에서 멈춤${warn ? `: ${warn}` : ''}` } }
  }
  // 1) 뉴턴(수치 미분 Δ = DERIV_STEP)
  let p = p0, cur = at(p0), deriv = null, deriv0 = null, it = 0, rangeStop = null
  if (cur.err) return { ok: false, ask: cur.err.join(' / ') }
  let derivErr = null
  for (; it < NEWTON_MAX; it++) {
    const f = cur.P[ax] - target
    if (Math.abs(f) <= RESIDUAL_MM * 0.2) break
    let step = p + DERIV_STEP <= hi ? DERIV_STEP : -DERIV_STEP, q = at(p + step)
    if (q.err && p - step >= lo && p - step <= hi) { step = -step; q = at(p + step) } // 한쪽이 안 그려지면 반대쪽으로 미분
    if (q.err) { derivErr = q; break }
    const dq = (q.P[ax] - cur.P[ax]) / step
    if (Math.abs(dq) < 1e-6) {
      if (it === 0) return { ok: false, ask: `${h.label} 핸들을 ${h.axis === 'x' ? '가로' : '세로'}로 움직여도 점이 따라 움직이지 않습니다.` }
      ;({ p, cur, stop: rangeStop } = ruleStop(p, cur))
      break
    }
    deriv = dq
    if (deriv0 == null) deriv0 = dq
    let pn = p - f / deriv
    if (pn > hi || pn < lo) { pn = Math.max(lo, Math.min(hi, pn)); rangeStop = { kind: 'range', check: 'LIMITS', reason: `${h.label} 입력 범위 ${lo}~${hi}${h.unit === 'deg' ? '°' : 'cm'} 끝(${h.param} LIMITS)` } }
    const c = at(pn)
    if (c.err) { p = pn; cur = c; break }
    p = pn; cur = c
    if (rangeStop) break
  }
  // 입력 범위 끝에서 멈췄는데 그 앞에서 이미 점이 멈춰 있으면(제도 규칙이 입력을 덮음) 규칙 멈춤으로 바꾼다
  if (rangeStop?.kind === 'range' && !cur.err) {
    const q = at(p - Math.sign(p - p0) * DERIV_STEP)
    if (!q.err && Math.abs(q.P[ax] - cur.P[ax]) < 1e-6) ({ p, cur, stop: rangeStop } = ruleStop(p, cur))
  }
  // 2) 한계: V1 첫 실패를 p0 ↔ p 사이 이분 탐색
  let stopped = rangeStop
  let okP = p0, ngP = p, bad = null
  { // 0 → 목표 순차 점검: 격자는 시작값 기준이라 같은 끌기의 다음 미리보기가 그대로 쓴다
    const dir = Math.sign(p - p0), gainMm = Math.abs(deriv0 || deriv || 1), stepP = Math.max(1 / ROUND, rnd(SCAN_MM / gainMm))
    const store = scanStore(spec, JSON.stringify([base, h.id, dir, stepP, ctx.options ?? null, ctx.fabricId ?? null, ctx.body ?? null]))
    for (let k = 1; dir && k * stepP < Math.abs(p - p0) - 1e-9; k++) {
      const q = p0 + dir * k * stepP
      if (!store.has(k)) store.set(k, newFail(q))
      const b = store.get(k)
      if (b) { bad = b; ngP = q; break }
      okP = q
    }
    if (!bad) bad = cur.err ? { row: why(cur) } : newFail(p)
  }
  if (bad) {
    let ok = okP, ng = ngP, worst = bad.row
    const gain = Math.abs(deriv || 1)
    for (let k = 0; k < BISECT_MAX && Math.abs(ng - ok) * gain > BISECT_MM; k++) {
      const mid = (ok + ng) / 2, b = newFail(mid)
      if (b) { ng = mid; worst = b.row } else ok = mid
    }
    p = ok
    stopped = stopOf(worst)
  } else if (!stopped && derivErr && Math.abs(cur.P[ax] - target) > RESIDUAL_MM) stopped = stopOf(why(derivErr)) // 미분 이웃이 안 그려져 더 못 감
  // 3) 반올림(멈췄으면 처음 쪽으로). 반올림·범위·규칙 멈춤까지 끝난 값을 다시 검사해, 새 실패가 남으면 통과할 때까지 물러난다(통과하지 않은 값은 내보내지 않는다)
  let pf = rnd(p)
  if (stopped && Math.abs(pf - p0) > Math.abs(p - p0)) pf = rnd(p - Math.sign(p - p0) / ROUND)
  for (let k = 0; Math.abs(pf - p0) > 1e-9; k++) {
    const b = newFail(pf)
    if (!b) break
    if (!stopped || stopped.kind === 'range' || stopped.kind === 'rule') stopped = stopOf(b.row)
    const step = 1 / ROUND
    pf = k >= BACKOFF_MAX || Math.abs(pf - p0) <= step + 1e-9 ? p0 : k < 2 ? rnd(pf - Math.sign(pf - p0) * step) : rnd((pf + p0) / 2)
  }
  const input = { ...base, [h.param]: pf }
  const rf = atV(pf) // 위에서 다시 검사한 것과 같은 제도 결과(한 번만 그린다)
  if (rf.err) return { ok: false, ask: rf.err.join(' / ') }
  const gf = rf.g, Pf = h.point(gf)
  const got = Pf[ax] - P0[ax], residual = got - d
  const ir = safe(() => spec.toIR(gf))
  if (ir.err) return { ok: false, ask: ir.err.join(' / ') }
  // V0 range: 호출하는 쪽(서버·MCP, Node)이 ctx.rangeFn(garment, {sex})을 주면 붙인다. 없으면 '대기'
  let range = null, rangeNote = null
  if (ctx.rangeFn) { try { range = ctx.rangeFn(gf, { sex: ctx.body?.sex === 'f' ? 'f' : 'm' }) } catch (e) { rangeNote = `대기: 체형 스윕 실패(${e.message})` } } else rangeNote = ctx.rangeNote || null
  const verify = safe(() => verifyAll(gf, ir, { body: ctx.body, guards: spec.guards || [], handles: spec.handles, fabric: spec.fabric ? spec.fabric(gf) : null, range, rangeNote }))
  if (verify.err) return { ok: false, ask: verify.err.join(' / ') }
  const change = h.display ? h.display(g0, gf, base, input) : `${h.label} ${fmt(pf - p0, h.unit)}`
  const label = `${change}${stopped ? ' (한계에서 멈춤)' : ''}`
  if (Math.abs(pf - p0) < 1e-9) return { ok: false, ask: stopped ? `더 움직일 수 없습니다: ${stopped.reason}` : '움직인 거리가 너무 작습니다.', stopped, verify }
  return {
    ok: true, input, label, verify, ...(stopped ? { stopped } : {}),
    handle: h.id, param: { key: h.param, from: p0, to: pf, unit: h.unit || 'cm' },
    moved: { wantMm: +d.toFixed(2), gotMm: +got.toFixed(2), residualMm: +residual.toFixed(2), offAxisMm: +(Pf[1 - ax] - P0[1 - ax]).toFixed(2), point: [+Pf[0].toFixed(2), +Pf[1].toFixed(2)] },
    iterations: it, ms: Math.round(performance.now() - t0),
  }
}
