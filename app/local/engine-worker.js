// L 12/16 ?local=1 브라우저 엔진(Figma처럼 무거운 계산을 방문자 브라우저에서). app/server.mjs의 api(req, res, url)를 그대로 부른다 — 서버와 같은 처리기 · 같은 엔진 · 같은 JSON.
//   상태(state/current.json · state/history/vNNN.json)는 이 방문자 브라우저의 IndexedDB(lunarea-local/files)에. 서버 상태와 섞이지 않고, 서버가 다시 시작돼도 남는다.
//   node: 내장 모듈은 서버가 내줄 때 app/local/node/*.mjs로 바꿔 준다(app/server.mjs serveStatic). 같은 방문자의 다른 탭과는 BroadcastChannel로 바뀐 파일을 나눈다.
// 메시지(페이지 → Worker): {id, kind:'req', method, url, body, cookie} → {id, ok, status, headers, body(글) | bin(ArrayBuffer)}
//   {id, kind:'hello'} → {id, ok, data: {current, updatedAt} | null}  ·  {id, kind:'dump', v} → {id, ok, state, recs}(서버가 대신 만드는 PDF용)  ·  {id, kind:'reset'} → 상태 비움
// Worker → 페이지: {kind:'ready'} · {kind:'fail', error} · {kind:'event', data}(서버 /events의 state 이벤트와 같은 글)
self.process = { env: {}, argv: [], pid: 1, platform: 'browser', cwd: () => '/' } // versions가 없어 엔진은 브라우저로 안다(isNode = false)

const DB = 'lunarea-local', STORE = 'files'
const idb = () => new Promise((ok, no) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
let dbp = null
const tx = (mode, f) => (dbp ||= idb()).then((db) => new Promise((ok, no) => { const t = db.transaction(STORE, mode); const out = f(t.objectStore(STORE)); t.oncomplete = () => ok(out); t.onerror = () => no(t.error); t.onabort = () => no(t.error) }))

let F = null, api = null, S = null
const bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('lunarea-local') : null
let lastSent = 0

async function boot() {
  F = await import('./node/fs.mjs')
  // 저장된 상태 파일 읽기
  const rows = await tx('readonly', (s) => { const keys = s.getAllKeys(), vals = s.getAll(); return { keys, vals } })
  rows.keys.result.forEach((k, i) => F.files.set(k, rows.vals.result[i]))
  F.dirty.clear()
  const m = await import('../server.mjs')
  api = m.api
  S = await import('../../engine/state.mjs')
  lastSent = S.readState()?.updatedAt || 0
}
const ready = boot()
ready.then(() => self.postMessage({ kind: 'ready' }), (e) => self.postMessage({ kind: 'fail', error: String(e?.stack || e?.message || e) }))

/** 바뀐 파일을 IndexedDB에 쓰고 다른 탭에 알린다 */
async function flush() {
  if (!F.dirty.size) return
  const ch = [...F.dirty].map((k) => [k, F.files.has(k) ? F.files.get(k) : null]); F.dirty.clear()
  await tx('readwrite', (s) => { for (const [k, v] of ch) v == null ? s.delete(k) : s.put(v, k) })
  bc?.postMessage({ ch })
}
/** 서버 broadcast()와 같은 글: 상태 updatedAt이 바뀌었을 때만 */
function emit() {
  const st = S.readState()
  if (!st || st.updatedAt === lastSent) return
  lastSent = st.updatedAt
  const data = JSON.stringify({ event: st.event, current: st.current, bodyId: st.bodyId, updatedAt: st.updatedAt })
  setTimeout(() => self.postMessage({ kind: 'event', data }), 30) // 서버는 파일 지켜보기(120ms 간격)로 응답 뒤에 보낸다 — 응답이 먼저 닿게
}
if (bc) bc.onmessage = async (e) => { await ready; for (const [k, v] of e.data?.ch || []) v == null ? F.files.delete(k) : F.files.set(k, v); emit() }

// 서버 http 서버의 바깥 처리(app/server.mjs startAppServer)와 같게: ReleaseError → 422, 그 밖 예외 → 500
async function handle(m) {
  const url = new URL(m.url, 'http://localhost')
  let status = 200, headers = {}, ended = false
  const chunks = []
  let fin
  const finished = new Promise((ok) => (fin = ok))
  const res = {
    writeHead(c, h) { status = c; if (h) Object.assign(headers, h); return res },
    setHeader(k, v) { headers[k] = v },
    write(c) { if (c != null) chunks.push(c); return true },
    end(c) { if (c != null) chunks.push(c); ended = true; fin() },
  }
  const req = { method: m.method || 'GET', headers: { cookie: m.cookie || '' }, on(ev, f) { if (ev === 'data' && m.body) f(m.body); if (ev === 'end') f() } }
  try { await api(req, res, url) } catch (e) {
    if (e?.name === 'ReleaseError') { const r = e.release; res.writeHead(422, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify({ ok: false, blocked: true, error: r.sentence, reasons: r.reasons, warnings: r.warnings, request: r.request })) }
    else { console.error('[브라우저 엔진] 오류', e); res.writeHead(500, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify({ error: String(e?.message || e) })) }
  }
  if (!ended) await finished
  return { status, headers, chunks }
}

self.onmessage = async (e) => {
  const m = e.data || {}
  try {
    await ready
    if (m.kind === 'hello') { const st = S.readState(); return self.postMessage({ id: m.id, ok: true, data: st ? JSON.stringify({ current: st.current, updatedAt: st.updatedAt }) : null }) }
    if (m.kind === 'dump') { const st = S.readState(); const v = m.v == null ? st?.current : Number(m.v); const rec = st && Number.isInteger(v) ? S.readVersion(v) : null; return self.postMessage({ id: m.id, ok: true, state: st, recs: rec ? { [v]: rec } : {} }) }
    if (m.kind === 'reset') { S.reset(); await flush(); lastSent = 0; return self.postMessage({ id: m.id, ok: true }) }
    if (m.kind !== 'req') throw new Error(`모르는 요청 ${m.kind}`)
    const t0 = performance.now()
    const r = await handle(m)
    await flush()
    const bin = r.chunks.some((c) => typeof c !== 'string')
    const out = { id: m.id, ok: true, status: r.status, headers: r.headers, ms: Math.round(performance.now() - t0) }
    if (!bin) { out.body = r.chunks.join(''); self.postMessage(out) } else {
      const parts = r.chunks.map((c) => (typeof c === 'string' ? new TextEncoder().encode(c) : new Uint8Array(c.buffer ? c.buffer.slice(c.byteOffset, c.byteOffset + c.byteLength) : c)))
      const n = parts.reduce((a, p) => a + p.length, 0), all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length }
      out.bin = all.buffer; self.postMessage(out, [all.buffer])
    }
    emit()
  } catch (err) { self.postMessage({ id: m.id, ok: false, error: String(err?.message || err) }) }
}
