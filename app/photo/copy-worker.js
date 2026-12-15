// P 12/15 사진 카피 계산을 방문자 브라우저에서(Worker, 화면은 멈추지 않음). 서버(Render 무료 0.1 CPU)는 마지막에 결과 순서만 한 번 받는다(/api/photo/replay).
// io = 서버 경로(app/server.mjs /api/state · handles · drag · preview · apply · undo → engine/state.mjs)와 같은 엔진 함수 · 같은 인자. 응답은 서버처럼 JSON을 한 번 거쳐 넘긴다(undefined · NaN 처리까지 같게).
// 상태는 메모리 안 이력(engine/photo/io-node.mjs와 같은 방식). 확정 · 되돌리기는 ops에 적어 두었다가 부르는 쪽이 서버에 그대로 재생한다.
// 메시지: {type:'warm'} → 엔진만 미리 읽음 / {type:'run', snap, q, previewItem, previewOptions, previewFabricId} → step · done · error
let mods = null
const load = () => (mods ||= Promise.all([import('./chain.js'), import('../../engine/draft/index.mjs'), import('../../engine/edit/index.mjs'), import('../../engine/body/presets.mjs'), import('../../engine/draft/fabric-pick.mjs')])
  .then(([chain, draft, edit, body, fab]) => ({ photoCopy: chain.photoCopy, draft: draft.draft, draftTee: draft.draftTee, itemOf: draft.itemOf, ...edit, getBody: body.getBody, ...fab })))
const wire = (o) => (o === undefined ? undefined : JSON.parse(JSON.stringify(o))) // 서버 응답과 같은 모양(json())

self.onmessage = async (e) => {
  const m = e.data || {}
  if (m.type === 'warm') { try { await load(); self.postMessage({ type: 'warm', ok: true }) } catch (err) { mods = null; self.postMessage({ type: 'warm', ok: false, error: String(err?.message || err) }) } return }
  if (m.type !== 'run') return
  try {
    const M = await load(), t0 = performance.now()
    const { snap } = m, item = M.itemOf(snap.item), body = M.getBody(snap.bodyId)
    const spec = await M.loadSpec(item)
    // 이력(서버 버전 레코드와 같은 필드만): input · options(셔츠는 그린 garment.options로 굳힌 값)
    const hist = [{ input: snap.input, options: snap.options }], ops = []
    const cur = () => hist.at(-1)
    // viewOf(state.mjs) = draftRec(rec, {svg:false, fabricId: state.fabricId, body}) → draft(item, input, {fabricId: fabOf(item, ·), options: rec.options})
    let stCache = null
    const state = async () => {
      if (stCache?.rec !== cur()) { const rec = cur(), r = M.draft(item, rec.input, { svg: false, fabricId: M.fabOf(item, snap.fabricId), body, options: rec.options }); stCache = { rec, out: wire({ input: rec.input, garment: r.garment }) } }
      return stCache.out
    }
    // editCtx(server.mjs) = { v, spec, input, options, fabricId(그 품목 원단일 때만), body }
    const ctx = () => ({ v: snap.v + hist.length - 1, spec, input: cur().input, options: cur().options, fabricId: snap.editFabricId, body })
    const io = {
      state,
      handles: async () => wire({ v: 0, ...M.handleList(spec, ctx()) }).handles || [],
      drag: async (d) => { const r = M.solveDrag(spec, { ...ctx(), rangeNote: '대기: 미리보기에서는 체형 스윕 생략(확정 때 계산)' }, { id: d.id, dxMm: Number(d.dxMm) || 0, dyMm: Number(d.dyMm) || 0 })
        return wire({ ok: r.ok, ask: r.ask, label: r.label, input: r.input, stopped: r.stopped, moved: r.moved, param: r.param, handle: r.handle, verify: r.verify, ms: r.ms, committed: false }) },
      // S.preview(input, body, {item, options, fabricId, lite}) — 셔츠면 fabricFor('shirt', 요청 원단)
      preview: async (input) => { const it = M.itemOf(m.previewItem), r = M.draft(it, input, { svg: false, body, options: m.previewOptions, fabricId: it === 'shirt' ? M.fabricFor('shirt', m.previewFabricId) : m.previewFabricId })
        if (r.errors?.length) throw new Error(r.errors.join(' / ')); return wire(r.garment) },
      // S.applyInput(input, {source:'direct', label}) — 셔츠: opts = 이전 옵션, 원단 = 상태 원단 그대로 / 티: draftTee(input, {fabricId: fabOf('tshirt', ·)})
      apply: async (input, label) => {
        const lab = /^사진 카피/.test(label || '') ? label : `사진 카피: ${label}`
        if (item === 'shirt') {
          const r = M.draft('shirt', input, { svg: false, fabricId: snap.fabricId, body, options: { ...(cur().options || {}) } })
          if (r.errors?.length) return { ok: false, ask: r.errors.join(' / ') }
          hist.push({ input, options: r.garment.options })
        } else {
          const r = M.draftTee(input, { svg: false, fabricId: M.fabOf('tshirt', snap.fabricId), body })
          if (r.errors?.length) return { ok: false, ask: r.errors.join(' / ') }
          hist.push({ input })
        }
        ops.push({ op: 'apply', input, label: lab })
        return { ok: true, label: lab }
      },
      undo: async () => { if (hist.length > 1) { hist.pop(); ops.push({ op: 'undo' }) } else return { ok: false, ask: '이 패턴의 처음이에요. 이전 작업은 아카이브에서 열 수 있어요.' }; return { ok: true } },
    }
    const r = await M.photoCopy(io, { ...m.q, onStep: (s, i, n) => self.postMessage({ type: 'step', s: wire(s), i, n }) })
    self.postMessage({ type: 'done', r: wire(r), ops, ms: Math.round(performance.now() - t0) })
  } catch (err) { self.postMessage({ type: 'error', error: String(err?.message || err), stack: String(err?.stack || '') }) }
}
