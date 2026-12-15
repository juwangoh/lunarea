// 자동 수정 최소형(G, docs/autofix-1203.md). 결정론적 계산기: 고정값을 지키고 나머지 입력을 적게 바꿔 검사(⑧ V1·제작 불가 A·몸 기준 B)를 통과하는 후보를 찾는다.
// 상태를 바꾸지 않는다(확정은 호출하는 쪽). 합격선은 engine/verify 그대로 쓰고 여기서 정하지 않는다.
// 후보는 마지막에 처음부터 다시 그려 verifyAll + finalCheck를 다시 통과해야 하고, A 실패가 하나라도 있으면 내지 않는다.
import { verifyMake } from '../verify/make.mjs'
import { verifyAll } from '../verify/all.mjs'
import { classifyCheck } from '../verify/classify.mjs'
import { finalCheck } from '../verify/final.mjs'
import { applyParts } from '../parts/index.mjs'
import { solveDrag } from '../edit/index.mjs'
import { DERIV_STEP, NEWTON_MAX, ROUND } from '../edit/limits.mjs'
import * as W from './weights.mjs'

const AX = { x: 0, y: 1 }
const rnd = (v) => Math.round(v * ROUND) / ROUND
const cm1 = (v) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v).toFixed(Math.abs(v * 10 - Math.round(v * 10)) < 1e-6 ? 1 : 2)}cm`
/** 받침에 맞춘 조사: josa('진동 깊이','은','는') */
const josa = (w, a, b) => { const c = w.charCodeAt(w.length - 1); return w + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? a : b) }
const val = (v) => `${+v.toFixed(2)}cm`

/** 조절 가능한 입력 키 → 이름 */
export function inputLabels(spec) {
  const o = { ...W.EXTRA_LABEL }
  for (const h of spec.handles) o[h.param] ??= h.display ? '칼라 둘레' : h.label
  return o
}
export function adjustableKeys(spec) { return [...new Set([...spec.handles.map((h) => h.param), ...(W.EXTRA_ADJUSTABLE[spec.item] || [])])] }

/**
 * @param spec 품목 선언(edit/index.mjs loadSpec)
 * @param ctx { input, options?, fabricId?, body?, parts?, standard? } — standard: 품목 표준 입력(안 건드린 입력 판단)
 * @param req { drag?: {id,dxMm,dyMm}, pins?: {입력키: 값}, adjustable?: [키] | {키:[lo,hi]}, locked?: [키] }
 * @returns { ok, status: 'pass'|'repaired'|'unsat'|'ask', pinned, candidates, unsat?, ask?, partial?, stats }
 *   partial(unsat에만) = '일부만(N%)' 상태. 합격으로 세지 않는다(partialOf, docs/autofix-partial-1206.md)
 *   pass = 고칠 것이 없다(요청이 없으면 후보 0개, 있으면 고정값만 바뀐 후보 1개)
 */
export function repair(spec, ctx, req = {}) {
  const t0 = performance.now()
  const st = { evals: 0 }
  const out = (o) => ({ ok: o.status !== 'ask', status: o.status, pinned: o.pinned || [], candidates: o.candidates || [], ...(o.unsat ? { unsat: o.unsat } : {}), ...(o.ask ? { ask: o.ask } : {}), ...(o.partial ? { partial: o.partial } : {}), stats: { evals: st.evals, ms: Math.round(performance.now() - t0) } })
  const label = inputLabels(spec), name = (k) => label[k] || k
  const dopt = { options: ctx.options, fabricId: ctx.fabricId, body: ctx.body, svg: false }

  // ---- 시작 상태 ----
  let g0, base
  try { const r = spec.draft(ctx.input, { ...dopt, verify: false }); if (r.errors?.length) return out({ status: 'ask', ask: r.errors.join(' / ') }); g0 = r.garment; base = spec.freeze(g0, ctx.input) } catch (e) { return out({ status: 'ask', ask: `지금 패턴이 계산되지 않습니다(${e.message})` }) }

  // ---- 요청 읽기 ----
  const pins = {}
  for (const [k, v] of Object.entries(req.pins || {})) {
    const lim = spec.limits[k]
    if (!lim) return out({ status: 'ask', ask: `'${k}'는 고정할 수 있는 입력이 아닙니다.` })
    if (v == null || v === '' || !Number.isFinite(Number(v))) return out({ status: 'ask', ask: `${name(k)} 값이 숫자가 아닙니다. 몇 cm로 할까요?` })
    pins[k] = Number(v)
  }
  let drag = null
  if (req.drag) {
    const h = spec.handles.find((x) => x.id === req.drag.id)
    if (!h) return out({ status: 'ask', ask: `고칠 곳 '${req.drag.id}'가 없습니다. (${spec.handles.map((x) => x.id).join(', ')})` })
    const ax = AX[h.axis], d = Number((ax === 0 ? req.drag.dxMm : req.drag.dyMm) ?? 0)
    if (!Number.isFinite(d) || Math.abs(d) < 1e-6) return out({ status: 'ask', ask: `${josa(h.label, '을', '를')} 얼마나 바꿀까요? ${h.axis === 'x' ? '가로(dxMm)' : '세로(dyMm)'} 거리가 0입니다.` })
    if (pins[h.param] != null) return out({ status: 'ask', ask: `${josa(h.label, '을', '를')} 두 번 고정했습니다. 어느 값으로 할까요?` })
    drag = { h, ax, d, key: h.param, target: h.point(g0)[ax] + d, p0: base[h.param] }
    if (!Number.isFinite(drag.p0)) return out({ status: 'ask', ask: `${h.label}의 지금 값을 읽지 못했습니다.` })
  }
  const asked = !!drag || Object.keys(pins).length > 0

  // ---- 조절 범위 ----
  const restricted = req.adjustable != null
  const range = {}
  const own = Array.isArray(req.adjustable) ? req.adjustable : req.adjustable ? Object.keys(req.adjustable) : adjustableKeys(spec)
  for (const k of own) {
    const lim = spec.limits[k]
    if (!lim) return out({ status: 'ask', ask: `'${k}'는 조절할 수 있는 입력이 아닙니다.` })
    if (pins[k] != null || drag?.key === k || (req.locked || []).includes(k) || !Number.isFinite(base[k])) continue
    const u = !Array.isArray(req.adjustable) && req.adjustable?.[k]
    const lo = Math.max(lim[0], base[k] - W.MAX_CHANGE_CM, ...(u ? [Number(u[0])] : [])), hi = Math.min(lim[1], base[k] + W.MAX_CHANGE_CM, ...(u ? [Number(u[1])] : []))
    if (!(hi >= lo)) return out({ status: 'ask', ask: `${name(k)} 범위 ${val(lo)}~${val(hi)}가 비어 있습니다.` })
    range[k] = [Math.min(lo, base[k]), Math.max(hi, base[k])]
    if (u && (base[k] < Number(u[0]) || base[k] > Number(u[1]))) return out({ status: 'ask', ask: `${name(k)} 지금 값 ${val(base[k])}가 말한 범위 ${u[0]}~${u[1]}cm 밖입니다. 이 값으로 고정할까요?` })
  }
  const keys = Object.keys(range)
  const std = ctx.standard || {}
  const touched = (k) => std[k] == null || Math.abs(base[k] - std[k]) > 0.005
  const cost = (x) => Object.keys(x).reduce((t, k) => t + W.PER_CHANGE + (touched(k) ? 0 : W.PER_UNTOUCHED) + (W.WEIGHT[k] || 1) * Math.abs(x[k] - base[k]), 0)

  // ---- 검사 한 번 ----
  /** x = 바꾸는 입력 {키: 값}. 결과 { err } 또는 { g, input, p, fails:[{id, value, reason}], vals: Map(id → 값) } */
  const measure = (target, x) => {
    st.evals++
    let p = drag ? target.p : null, res = null
    try {
      let r = null, input = null
      for (let it = 0; ; it++) {
        input = { ...base, ...pins, ...x, ...(drag ? { [drag.key]: p } : {}) }
        r = spec.draft(input, { ...dopt, verify: false })
        if (r.errors?.length) return { err: r.errors.join(' / ') }
        if (!drag) break
        res = drag.h.point(r.garment)[drag.ax] - target.pos
        if (Math.abs(res) <= W.PIN_MM * 0.2 || it >= 2 || !target.gain) break // 다른 입력이 바뀌어 점이 밀리면 고정 입력을 다시 맞춘다
        const lim = spec.limits[drag.key], pn = rnd(Math.max(lim[0], Math.min(lim[1], p - res / target.gain)))
        if (Math.abs(pn - p) < 1e-9) break
        const r2 = spec.draft({ ...input, [drag.key]: pn }, { ...dopt, verify: false })
        if (r2.errors?.length || Math.abs(drag.h.point(r2.garment)[drag.ax] - target.pos) >= Math.abs(res) - 1e-6) break // 나아지지 않으면(제도 규칙이 덮음) 원래 값
        p = pn
      }
      const rr = spec.draft(input, { ...dopt, verify: true }), g = rr.garment
      if (rr.errors?.length) return { err: rr.errors.join(' / ') }
      return { g, input, p, pinRes: res, ...rowsOf(g, res, input) }
    } catch (e) { return { err: e.message } }
  }
  /** 막는 줄: V1(가드 포함) 실패 · A 실패 · 몸 기준(멈추는 B) 실패 · 그려진 값이 입력과 다름(새로 생긴 것만) · 고정값이 안 지켜짐 */
  const rowsOf = (g, res, input) => {
    const fails = [], vals = new Map()
    const add = (c, always) => { vals.set(c.id, c.value); if (c.status === 'fail' && always) fails.push({ id: c.id, value: c.value, reason: c.reason || c.meaning || c.name, cls: classifyCheck(c).cls }) }
    const parts = ctx.parts?.length ? safe(() => applyParts(g, ctx.parts)) : null
    if (parts?.threw) fails.push({ id: 'parts', value: null, reason: `부품 자리를 계산하지 못했다(${parts.threw})`, cls: 'A' })
    for (const r of parts?.rejected || []) fails.push({ id: `part.${r.id}`, value: null, reason: `부품 ${r.id}를 놓을 수 없다: ${r.reason}`, cls: 'A' })
    for (const c of verifyMake(spec.toIR(g), { garment: g, guards: spec.guards || [], body: ctx.body || null }).rows) add(c, true)
    for (const c of (g.verification?.groups || []).flatMap((q) => q.checks)) { const k = classifyCheck(c); if (k.cls === 'A' || k.cls === 'R' || (ctx.body && /^B\d/.test(c.id))) add(c, true) }
    if (res != null && Math.abs(res) > W.PIN_MM) fails.push({ id: 'PIN', value: res, reason: `${josa(drag.h.label, '이', '가')} 그 값으로 그려지지 않는다(제도 규칙, 차이 ${Math.abs(res).toFixed(1)}mm)`, cls: 'A' })
    const back = spec.freeze(g, input)
    for (const [k, v] of Object.entries(pins)) { const e = Math.abs((back[k] ?? NaN) - v) * 10; if (!(e <= W.PIN_MM)) fails.push({ id: `PIN.${k}`, value: Number.isFinite(e) ? e : null, reason: `${name(k)} ${val(v)}로 그려지지 않는다(제도 규칙)`, cls: 'A' }) }
    return { fails, vals }
  }
  const start = measure({ p: drag?.p0, pos: drag ? drag.target - drag.d : 0, gain: 0 }, {}) // 고정값 자리는 시작값
  const startPinsOnly = Object.keys(pins).length ? evalBare() : start
  function evalBare() { try { const r = spec.draft(base, { ...dopt, verify: true }); return r.errors?.length ? { err: r.errors.join(' / ') } : { g: r.garment, ...rowsOf(r.garment, null, base) } } catch (e) { return { err: e.message } } }
  if (startPinsOnly.err) return out({ status: 'ask', ask: `지금 패턴이 계산되지 않습니다(${startPinsOnly.err})` })
  // 시작부터 있던 실패: A·가드가 아닌 것(몸 기준 B·치수 다름 R)은 요청이 있을 때 그대로 둔다(안 건드린 문제를 몰래 고치지 않는다). A는 언제나 없어야 한다
  const baseSoft = new Set(asked ? startPinsOnly.fails.filter((f) => f.cls !== 'A' && !f.id.startsWith('PIN')).map((f) => f.id) : startPinsOnly.fails.filter((f) => f.cls === 'R').map((f) => f.id))
  const live = (m) => (m.err ? [{ id: 'draft', value: null, reason: `이 모양은 계산되지 않는다(${m.err})`, cls: 'A' }] : m.fails.filter((f) => !baseSoft.has(f.id)))

  // ---- 고정값(선 고치기 거리) → 입력 값 ----
  const targetOf = (d) => {
    if (!drag) return { p: null, pos: 0, gain: 0 }
    const pos = drag.target - drag.d + d, at = (p) => { try { const r = spec.draft({ ...base, ...pins, [drag.key]: p }, { ...dopt, verify: false }); return r.errors?.length ? null : drag.h.point(r.garment)[drag.ax] } catch { return null } }
    const P0 = at(drag.p0), P1 = at(drag.p0 + DERIV_STEP), Pm = at(drag.p0 - DERIV_STEP)
    const gs = [P1 != null && P0 != null ? (P1 - P0) / DERIV_STEP : 0, Pm != null && P0 != null ? (P0 - Pm) / DERIV_STEP : 0].filter((x) => Math.abs(x) > 1e-6)
    const gain = gs[0] || 0
    if (!gain) return { p: drag.p0, pos, gain: 0, stuck: true }
    let p = drag.p0 + d / gain
    for (let k = 0; k < NEWTON_MAX; k++) { const q = at(p); if (q == null) break; const f = q - pos; if (Math.abs(f) <= W.PIN_MM * 0.1) break; const pn = p - f / gain, q2 = at(pn); if (q2 == null || Math.abs(q2 - pos) >= Math.abs(f)) break; p = pn }
    return { p: rnd(p), pos, gain }
  }
  const T = targetOf(drag?.d || 0)
  const pinnedOut = [
    ...(drag ? [{ key: drag.key, label: drag.h.label, handle: drag.h.id, from: drag.p0, to: T.p, unit: drag.h.unit || 'cm', wantMm: +drag.d.toFixed(2) }] : []),
    ...Object.entries(pins).map(([k, v]) => ({ key: k, label: name(k), from: base[k] ?? null, to: v, unit: 'cm' })),
  ]
  // 입력 범위 밖이면 고칠 수 없다
  const outRange = pinnedOut.find((q) => { const l = spec.limits[q.key]; return l && (q.to < l[0] - 1e-9 || q.to > l[1] + 1e-9) })
  if (T.stuck) return out({ status: 'ask', pinned: pinnedOut, ask: `${josa(drag.h.label, '은', '는')} 움직여도 점이 따라 움직이지 않습니다. 다른 부위로 말해 주세요.` })

  /** 한 목표(T)에서 후보 찾기 */
  const search = (tg, want, budget) => {
    const end = st.evals + budget, memo = new Map()
    const ev = (x) => { const id = JSON.stringify(Object.keys(x).sort().map((k) => [k, rnd(x[k])])); if (!memo.has(id)) memo.set(id, measure(tg, x)); return memo.get(id) }
    const full = () => st.evals >= end
    const first = ev({}), found = []
    let best = { x: {}, m: first, fails: live(first) }
    if (!best.fails.length) return { found: [{ x: {}, m: first }], best, first }
    let beam = [{ x: {}, m: first, fails: best.fails }], after = null, dead = null
    { // 몸 기준(B·가드) 숫자 조건인데 조절할 입력을 하나씩 움직여도 값이 꿈쩍하지 않으면 답이 없다: 길게 찾지 않는다
      const rows = best.fails.filter((f) => /^(B\d|V1\.guard\.)/.test(f.id) && typeof f.value === 'number')
      if (rows.length) {
        const ms = keys.map((k) => ev({ [k]: base[k] + (base[k] + W.PROBE_CM <= range[k][1] ? 1 : -1) * W.PROBE_CM })).filter((m) => !m.err)
        dead = rows.find((f) => ms.every((m) => Math.abs((m.vals.get(f.id) ?? NaN) - f.value) < 1e-6))
        if (dead) return { found: [], best, first, after, dead, exhausted: false }
      }
    }
    const seen = new Set()
    for (let depth = 0; depth < W.MAX_KEYS && beam.length && !full(); depth++) {
      const next = []
      for (const node of beam) {
        if (full() || found.length >= want * 2) break
        const row = node.fails[0], v0 = row.value, vb = startPinsOnly.vals.get(row.id)
        const moves = []
        for (const k of keys) {
          if (full()) break
          if (node.x[k] != null) continue
          const set = [...Object.keys(node.x), k].sort().join()
          if (seen.has(set + '|' + row.id) || found.some((f) => f.set.split(',').every((q) => set.split(',').includes(q)))) continue
          const [lo, hi] = range[k], up = base[k] + W.PROBE_CM <= hi ? 1 : -1, q = base[k] + up * W.PROBE_CM
          if (q < lo || q > hi) continue
          const m = ev({ ...node.x, [k]: q })
          if (m.err) { if (row.id === 'draft') moves.push([k, -up, 0]); continue }
          const gone = !live(m).some((f) => f.id === row.id)
          if (gone) { moves.push([k, up, 1e9]); continue }
          const v1 = live(m).find((f) => f.id === row.id)?.value
          const num = typeof v0 === 'number' && typeof v1 === 'number'
          if (row.id === 'draft' || !num) { moves.push([k, up, 0], [k, -up, 0]); continue }
          const gain = (v1 - v0) * up
          if (Math.abs(gain) < 1e-6) continue // 이 입력은 이 조건과 상관이 없다
          if (row.id.startsWith('PIN')) moves.push([k, Math.abs(v1) < Math.abs(v0) ? up : -up, Math.abs(gain)])
          else if (typeof vb === 'number' && Math.abs(vb - v0) > 1e-9) moves.push([k, Math.sign((vb - v0) * gain), Math.abs(gain)]) // 시작 상태(통과)의 값 쪽으로
          else moves.push([k, 1, Math.abs(gain)], [k, -1, Math.abs(gain)])
        }
        for (const [k, dir] of moves.sort((a, b) => b[2] - a[2] || (a[0] < b[0] ? -1 : 1))) {
          if (full()) break
          seen.add([...Object.keys(node.x), k].sort().join() + '|' + row.id)
          const [lo, hi] = range[k], passes = (q) => { const m = ev({ ...node.x, [k]: q }); return m.err ? { err: true } : { m, ok: !live(m).some((f) => f.id === row.id) } }
          let bad = base[k], good = null, s = W.STEP0_CM
          for (;;) {
            const q = rnd(Math.max(lo, Math.min(hi, base[k] + dir * s)))
            if (q === bad || full()) break
            const r = passes(q)
            if (r.err) break
            if (r.ok) { good = q; break }
            bad = q
            if (q === lo || q === hi) break
            s *= W.STEP_MUL
          }
          if (good == null) continue
          for (let i = 0; i < 8 && Math.abs(good - bad) > W.BISECT_CM && !full(); i++) { const mid = rnd((good + bad) / 2); if (mid === good || mid === bad) break; const r = passes(mid); if (!r.err && r.ok) good = mid; else bad = mid }
          const x = { ...node.x, [k]: good }, m = ev(x), fails = live(m)
          const cand = { x, m, fails }
          if (fails.length < best.fails.length) best = cand
          if (!fails.length) found.push({ ...cand, set: Object.keys(x).sort().join() })
          else { next.push(cand); if (!after || fails.length < after.length) after = fails }
        }
      }
      if (found.length >= want) break
      next.sort((a, b) => a.fails.length - b.fails.length || cost(a.x) - cost(b.x))
      beam = next.slice(0, W.BEAM)
    }
    return { found: found.map((f) => ({ ...f, ev, root: first })), best, first, after, exhausted: full() }
  }

  /** 되돌려도 되는 만큼 되돌리고, 보기 좋은 값(0.1cm)으로 — 통과하는 것만 */
  const polish = (f) => {
    const ok = (x) => !live(f.ev(x)).length
    let x = { ...f.x }
    if (Object.keys(x).length > 1) for (const k of Object.keys(x)) { const { [k]: _, ...rest } = x; if (Object.keys(rest).length && ok(rest)) x = rest }
    if (Object.keys(x).length > 1) for (const k of Object.keys(x)) { // 뒤에서 다른 입력이 바뀌어 덜 바꿔도 되는지
      let good = x[k], bad = base[k]
      for (let i = 0; i < 4 && Math.abs(good - bad) > W.BISECT_CM; i++) { const mid = rnd((good + bad) / 2); if (ok({ ...x, [k]: mid })) good = mid; else bad = mid }
      x = { ...x, [k]: good }
    }
    for (const k of Object.keys(x)) {
      const dir = Math.sign(x[k] - base[k]), q = rnd((dir > 0 ? Math.ceil(x[k] * 10 - 1e-6) : Math.floor(x[k] * 10 + 1e-6)) / 10)
      if (q >= range[k][0] && q <= range[k][1] && ok({ ...x, [k]: q })) x = { ...x, [k]: q }
    }
    return ok(x) ? x : ok(f.x) ? f.x : null
  }
  /** 막던 조건에서 공개 공차만큼 더 떨어뜨린 값(여유). 검사를 통과하는 가장 큰 비율만. 여유를 못 주면 { x: null, note } */
  const widen = (f, x) => {
    if (!live(f.root).some((q) => !q.id.startsWith('PIN') && q.cls !== 'R' && q.id !== 'draft')) return { x: null, note: '제도 규칙에 맞춘 값이라 여유를 두지 않았다' }
    const tb = W.MARGIN_MM[spec.item] || {}, all = Object.keys(x).filter((k) => tb[k])
    if (!all.length) return { x: null, note: '바꾼 입력에 쓸 공차가 없어 여유를 두지 않았다' }
    // 몸 쪽 판정(G 후속 2, 사용자 결정): 그 입력만 여유만큼 옮겨 봤을 때 몸 기준 여유 줄(아래 easeRows)의 값이 줄고, 그 값이 요청 전 패턴보다 작아지면 그 입력에는 여유를 주지 않는다
    const m0 = f.ev(x), ease = m0.g ? easeRows(m0.g, m0.vals) : []
    const toBody = []
    const ks = all.filter((k) => {
      const d = Math.sign(x[k] - base[k]), m1 = f.ev({ ...x, [k]: rnd(Math.max(range[k][0], Math.min(range[k][1], x[k] + (d * tb[k]) / 10))) })
      // 줄어든 줄 중 시작 패턴(요청 전)의 값보다 작아지는 것만 '몸 쪽'으로 본다: 요청 전보다 몸에 가까워지게 만드는 여유는 주지 않는다
      const hit = m1.err ? null : ease.find((id) => { const v = m1.vals.get(id) ?? Infinity; return v < m0.vals.get(id) - W.EASE_EPS && v < (startPinsOnly.vals.get(id) ?? Infinity) - W.EASE_EPS })
      if (hit) toBody.push({ key: k, label: name(k), row: hit })
      return !hit
    })
    if (!ks.length) return { x: null, note: `여유를 주면 몸 쪽으로 가까워져(${toBody.map((q) => `${q.label}: ${q.row}`).join(', ')}) 여유를 두지 않았다`, toBody }
    for (const r of W.MARGIN_STEPS) {
      const y = { ...x }
      for (const k of ks) { const d = Math.sign(x[k] - base[k]), v = x[k] + (d * tb[k] * r) / 10; y[k] = rnd(d > 0 ? Math.min(range[k][1], Math.ceil(v * 10 - 1e-6) / 10) : Math.max(range[k][0], Math.floor(v * 10 + 1e-6) / 10)) }
      const got = ks.map((k) => ({ key: k, label: name(k), mm: +(Math.abs(y[k] - x[k]) * 10).toFixed(1), fullMm: +tb[k].toFixed(1), source: W.marginSource(spec.item, k) })).filter((q) => q.mm > 0)
      if (got.length && !live(f.ev(y)).length) return { x: y, items: got, toBody, full: got.length === Object.keys(x).length && got.every((q) => q.mm >= q.fullMm - 1e-6) }
    }
    return { x: null, note: '더 옮기면 다른 조건에 걸려 여유를 두지 못했다' }
  }
  const NO_MARGIN = (note, minimal = false) => ({ kind: 'none', minimal, items: [], full: false, note })
  /** 처음부터 다시 그려 verifyAll + finalCheck. 하나라도 A 실패면 null */
  const confirm = (tg, x, why, margin = NO_MARGIN('다른 입력을 바꾸지 않아 여유를 둘 곳이 없다')) => {
    const m = measure(tg, x)
    if (live(m).length) return null
    const r = safe(() => {
      const { garment: g, errors } = spec.draft(m.input, { ...dopt, verify: true })
      if (errors?.length) return null
      const parts = ctx.parts?.length ? applyParts(g, ctx.parts) : null
      const va = verifyAll(g, spec.toIR(g), { body: ctx.body, guards: spec.guards || [], handles: spec.handles, fabric: spec.fabric ? spec.fabric(g) : null, parts, rangeNote: '대기: 자동 수정 후보에서는 체형 스윕 생략' })
      const fin = finalCheck(g, { body: ctx.body || null, parts: ctx.parts || [] })
      return { g, va, fin }
    })
    if (!r || r.threw || !r.fin.ok || r.va.classes.counts.A.fail > 0 || r.va.make.status === 'fail') return null
    const pin = pinnedOut.map((q) => ({ key: q.key, value: m.input[q.key], errorMm: +(q.handle ? Math.abs(drag.h.point(r.g)[drag.ax] - tg.pos) : Math.abs((spec.freeze(r.g, m.input)[q.key] ?? NaN) - q.to) * 10).toFixed(3) }))
    if (pin.some((q) => !(q.errorMm <= W.PIN_MM))) return null
    const changes = Object.keys(x).sort((a, b) => Math.abs(x[b] - base[b]) - Math.abs(x[a] - base[a])).map((k) => ({ key: k, label: name(k), from: base[k], to: rnd(x[k]), delta: rnd(x[k] - base[k]), unit: 'cm', untouched: !touched(k) }))
    const c = r.va.classes
    return {
      changes, input: m.input, pins: pin,
      reason: why(changes), label: [...pinnedOut.map((q) => `${q.label} ${cm1(rnd(m.input[q.key] - q.from))}`), ...changes.map((q) => `${q.label} ${cm1(q.delta)}`)].join(' · '),
      cost: +cost(x).toFixed(2), margin,
      verify: { ok: true, make: r.va.make.status, A: c.counts.A, B: c.counts.B, C: c.counts.C, R: c.counts.R, newIssues: newIssues(c), final: { ok: r.fin.ok, sentence: r.fin.sentence, warnings: r.fin.warnings.length, request: r.fin.request.length }, note: '3D 시뮬레이션과 체형 스윕은 이 계산에 들어 있지 않다' },
    }
  }
  const startIssues = safe(() => new Set(Object.values(verifyAll(startPinsOnly.g, spec.toIR(startPinsOnly.g), { body: ctx.body, guards: spec.guards || [], handles: spec.handles, fabric: spec.fabric ? spec.fabric(startPinsOnly.g) : null }).classes.issues).flat().map((i) => i.id)))
  const newIssues = (c) => (startIssues instanceof Set ? Object.values(c.issues).flat().filter((i) => !startIssues.has(i.id)).map((i) => ({ id: i.id, cls: i.cls, status: i.status, sentence: i.reason || i.name })) : [])
  const pinText = pinnedOut.map((q) => `${q.label} ${val(q.to)}`).join(' · ')

  // ---- 풀기 ----
  if (!outRange) {
    const s = search(T, W.MAX_CANDIDATES, W.MAX_EVALS)
    const why0 = (changes) => {
      if (!changes.length) return pinText ? `${pinText}로 바꿔도 검사를 통과한다. 다른 입력은 그대로 둔다` : '고칠 것이 없다'
      return `${pinText ? `${pinText}를 지키려고 ` : ''}${changes.map((c) => `${c.label} ${val(c.from)}→${val(c.to)}`).join(', ')}로 맞췄다. 막던 조건: ${[...new Set(live(s.first).map((f) => f.reason))].slice(0, 2).join(' / ')}`
    }
    if (!live(s.first).length) {
      if (!asked) return out({ status: 'pass', pinned: [], candidates: [] })
      const c = confirm(T, {}, why0)
      if (c) return out({ status: 'pass', pinned: pinnedOut, candidates: [c] })
    }
    const list = []
    for (const f of s.found) {
      const x = f.ev && polish(f)
      if (!x || !Object.keys(x).length) continue
      const set = Object.keys(x).sort()
      if (list.some((q) => q.set.every((k) => set.includes(k)))) continue // 이미 나온 방법에 더 얹은 것
      const c = confirm(T, x, why0, NO_MARGIN('한계에서 가장 적게 바꾼 값이다', true))
      if (c) list.push({ set, c, f, x })
    }
    list.sort((a, b) => a.c.cost - b.c.cost)
    const keep = []
    for (const q of list) if (!keep.some((r) => r.set.every((k) => q.set.includes(k)))) keep.push(q)
    if (keep.length) {
      // 해결 여부와 방법은 위(최소 후보)에서 이미 정해졌다. 여유는 그 뒤에 얹고, 얹은 것도 처음부터 다시 검증한다. 빈 자리에는 최소 후보를 남긴다
      const main = [], spare = []
      for (const q of keep.slice(0, W.MAX_CANDIDATES)) {
        const w = widen(q.f, q.x)
        const c = w.x && confirm(T, w.x, (ch) => `${why0(ch)}. 한계에서 ${w.items.map((m) => `${m.label} ${m.mm}mm`).join(', ')}만큼 여유를 뒀다`, { kind: 'tolerance', minimal: false, items: w.items, full: w.full, ...(w.toBody.length ? { skipped: w.toBody } : {}), note: `공차만큼 더 옮김 [튜닝]${w.full ? '' : '(일부만)'}${w.toBody.length ? ` · 몸 쪽으로 가는 ${w.toBody.map((q) => q.label).join(', ')}에는 안 줌` : ''}` })
        if (c) { main.push(c); spare.push(q.c) } else main.push({ ...q.c, margin: { ...NO_MARGIN(w.note || '여유를 둔 값이 다시 검증을 통과하지 못했다', true), ...(w.toBody?.length ? { skipped: w.toBody } : {}) } })
      }
      return out({ status: 'repaired', pinned: pinnedOut, candidates: [...main, ...spare].slice(0, W.MAX_CANDIDATES) })
    }
    return out(noAnswer(s))
  }
  return out(noAnswer(null))

  // ---- 답 없음: 어디까지 · 못 지키는 조건 · 되물을 질문 ----
  function noAnswer(s) {
    const blocked = []
    const addB = (f, id) => { if (!blocked.some((b) => b.reason === f.reason)) blocked.push({ id, reason: f.reason, cls: f.cls || null }) }
    if (outRange) { const l = spec.limits[outRange.key]; addB({ reason: `${outRange.label} ${val(outRange.to)}는 입력 범위 ${l[0]}~${l[1]}cm 밖이다` }, 'LIMITS') }
    if (s?.dead) addB(s.dead, s.dead.id)
    for (const f of s ? s.best.fails : []) addB(f, f.id)
    for (const f of s?.after || []) addB(f, f.id) // 앞 조건을 풀면 그다음에 막는 조건
    for (const f of s && !blocked.length ? live(s.first) : []) addB(f, f.id)
    let far = null
    if (drag) {
      // 다른 입력을 그대로 두고 가능한 곳(선 고치기 한계) → 조절까지 하면 더 갈 수 있는지(좁히기)
      const r = safe(() => solveDrag(spec, { input: { ...base, ...pins }, options: ctx.options, fabricId: ctx.fabricId, body: ctx.body }, { id: drag.h.id, [drag.ax ? 'dyMm' : 'dxMm']: drag.d }))
      const got = r.ok ? r.moved.gotMm : 0
      const solo = got ? confirm({ ...targetOf(got) }, {}, () => '') : null
      far = { mm: solo ? got : 0, changes: [], input: solo?.input || null }
      const helps = s && !s.dead && (s.after || s.found.length)
      if (helps || outRange) {
        let lo = far.mm, hi = drag.d
        for (let k = 0; k < W.FAR_STEPS && Math.abs(hi - lo) > 2; k++) {
          const mid = (lo + hi) / 2, tg = targetOf(mid), lim = spec.limits[drag.key]
          if (tg.p < lim[0] || tg.p > lim[1]) { hi = mid; continue }
          const q = search(tg, 1, W.FAR_EVALS)
          const f = q.found[0], x = f && (f.ev ? polish(f) : {}), c = x && confirm(tg, x, () => '')
          if (c) { lo = mid; far = { mm: +mid.toFixed(2), changes: c.changes, input: c.input } } else hi = mid
        }
      }
      far.value = far.input ? far.input[drag.key] : drag.p0
    }
    const reason = blocked[0]?.reason || '조건을 모두 지키는 값을 찾지 못했다'
    const searched = s?.exhausted ? '정한 검사 횟수 안에서 찾지 못했다(답이 없다고 증명한 것은 아니다)' : '조절할 수 있는 입력 범위에서 찾지 못했다(한 번에 최대 3개 입력, 12cm까지 [튜닝])'
    const furthest = drag ? { key: drag.key, label: drag.h.label, from: drag.p0, value: far.value, movedMm: far.mm, wantMm: +drag.d.toFixed(2), changes: far.changes } : null
    let ask
    const extra = restricted ? adjustableKeys(spec).filter((k) => !range[k] && pins[k] == null && drag?.key !== k && !(req.locked || []).includes(k)) : []
    const more = extra.length ? ` ${extra.slice(0, 3).map(name).join('·')}도 바꿔도 될까요?` : ''
    if (furthest && Math.abs(furthest.movedMm) > 0.05) ask = `${josa(furthest.label, '은', '는')} ${val(furthest.value)}(${cm1(rnd(furthest.value - furthest.from))})까지 됩니다${furthest.changes.length ? `(${furthest.changes.map((c) => `${c.label} ${cm1(c.delta)}`).join(', ')} 같이)` : ''}. 여기까지만 바꿀까요, 아니면 다른 치수를 먼저 정할까요?${more}`
    else if (furthest) ask = `${josa(furthest.label, '은', '는')} 지금 값 ${val(furthest.from)}에서 그쪽으로 더 바꿀 수 없습니다(${reason}). 다른 부위를 바꿀까요?${more}`
    else if (pinnedOut.length) ask = `${pinText}는 그대로 지킬 수 없습니다(${reason}). 어느 값을 양보할까요?${more}`
    else ask = `지금 패턴은 자동으로 고칠 방법을 찾지 못했습니다(${reason}). 어느 치수를 꼭 지켜야 하나요?${more}`
    return { status: 'unsat', pinned: pinnedOut, unsat: { furthest, blocked, searched }, ask, partial: partialOf(furthest, blocked) }
  }
}
/**
 * '일부만(N%)' 상태(12/6, docs/autofix-partial-1206.md). 답 없음(unsat)에만 붙고 합격으로 세지 않는다(counted: 'unsat', 후보 0개 그대로).
 * N = floor(|검증을 통과한 이동 mm| / |원한 이동 mm| × 100), 최대 99. 이동은 기존 '어디까지 가능'(unsat.furthest, 처음부터 다시 검증한 값) 그대로 쓴다.
 * N ≥ 1 → state 'partial', 아니면 'none'(실패). 값 고정(pins) 요청은 어디까지를 계산하지 않아 basis 'pin', N = 0.
 * 남은 항목 = 원한 거리 중 못 간 mm + 막은 한계 규칙(unsat.blocked 순서 그대로, 규칙 id·종류·이유). 여유(공차)는 얹지 않는다: 몸 쪽 여유 빼기 결정과 무관하게 이 값은 '한계까지'다.
 */
export function partialOf(furthest, blocked) {
  const remaining = blocked.map((b) => ({ id: b.id, rule: b.id, kind: ruleKind(b.id, b.cls), cls: b.cls ?? null, reason: b.reason }))
  if (!furthest) return { state: 'none', pct: 0, basis: 'pin', basisText: '값 고정 요청은 어디까지 가능한지 계산하지 않는다', counted: 'unsat', verified: false, remaining }
  const want = furthest.wantMm, moved = furthest.movedMm
  const same = Math.abs(moved) > 0.05 && Math.sign(moved) === Math.sign(want)
  const raw = same ? (Math.abs(moved) / Math.abs(want)) * 100 : 0
  const pct = Math.min(99, Math.floor(raw + 1e-9))
  return {
    state: pct >= 1 ? 'partial' : 'none', pct, basis: 'drag-mm', basisText: '원한 이동 거리 대비 검증을 통과한 이동 거리',
    counted: 'unsat', verified: same, key: furthest.key, label: furthest.label, from: furthest.from, value: furthest.value,
    wantMm: want, movedMm: same ? moved : 0, remainingMm: +(want - (same ? moved : 0)).toFixed(2), changes: furthest.changes, margin: 'none', remaining,
  }
}
/** 한계 규칙 id → 종류(repair-diag-1205 분류와 같은 말) */
export function ruleKind(id, cls) {
  if (id === 'LIMITS') return '입력 범위'
  if (/^PIN/.test(id)) return '제도 규칙'
  if (/^V1\.guard\./.test(id)) return '제작 가드'
  if (/^B\d/.test(id)) return '몸 기준'
  if (id === 'draft') return '계산 불가'
  if (id === 'parts' || /^part\./.test(id)) return '부품 자리'
  if (cls === 'A') return '제작 불가'
  if (cls === 'R') return '치수 다름'
  return '기타'
}
/** 몸 기준 여유 줄: 옷 − 몸(또는 둘레·간격)의 하한이 있는 몸 기준 검사(B, 단위가 각도가 아닌 것)와 몸 가드(V1.guard.*, 값 ≥ 최소). 값이 클수록 몸에서 멀다 */
function easeRows(g, vals) {
  const B = (g.verification?.groups || []).find((q) => q.id === 'B')?.checks || []
  const ids = B.filter((c) => c.unit !== '°' && c.limits?.pass?.[0] != null && Number.isFinite(c.value)).map((c) => c.id)
  for (const [id, v] of vals) if (/^V1\.guard\./.test(id) && Number.isFinite(v)) ids.push(id)
  return ids.filter((id) => Number.isFinite(vals.get(id)))
}
const safe = (fn) => { try { return fn() } catch (e) { return { threw: e.message } } }
