// Q 12/15 무거운 읽기 계산을 방문자 브라우저에서: 그레이딩(/api/grade) · 사이즈별 브랜드 비교(/api/grade/brands) · 검증 보고서(/api/verify-all).
//   서버에서는 Render 무료(0.1 CPU) 기준 30~41초 · 17~29초 동안 Node 한 스레드가 막혀 정적 JS까지 502가 나고 재시작(상태 사라짐)까지 갔다(12/15 R 점검).
//   길: GET /api/calc-ctx(문맥: 버전 레코드 · 원단 · 몸 · 그레이딩 기준, 가벼움) → app/calc-worker.js가 engine/calc/api.mjs(서버와 같은 함수)로 계산 → 서버와 같은 JSON.
//   Worker를 못 쓰거나(구형 브라우저 · 모듈 읽기 실패) 계산이 예외면 예전 서버 길로. ?calc=server = 서버 길만(비교 · 시험용).
//   같은 문맥 · 같은 질의는 한 번만 계산(최근 24개) → 같은 버전을 다시 열면 바로.
import { getJsonStatus } from '/app/net.js'

const MODE = (() => { try { return new URLSearchParams(location.search).get('calc') === 'server' ? 'server' : 'browser' } catch { return 'browser' } })()
let worker = null, fails = 0, idSeq = 0
const pending = new Map()
const memo = new Map()
export const calcStats = { browser: 0, server: 0, memo: 0, fallback: 0, last: null } // 검사용

function getWorker() {
  if (MODE === 'server' || fails >= 2 || typeof Worker === 'undefined') return null
  if (worker) return worker
  try { worker = new Worker('/app/calc-worker.js', { type: 'module' }) } catch { fails = 2; return null }
  worker.onmessage = (e) => { const done = pending.get(e.data?.id); if (done) { pending.delete(e.data.id); done(e.data) } }
  worker.onerror = (e) => { e.preventDefault?.(); fails++; const w = worker; worker = null; try { w.terminate() } catch {} for (const [, done] of pending) done({ ok: false, error: 'Worker 오류' }); pending.clear() }
  return worker
}
function run(msg, ms = 90000) {
  const w = getWorker(); if (!w) return Promise.reject(new Error('Worker 없음'))
  const id = ++idSeq
  return new Promise((ok, no) => {
    const t = setTimeout(() => { pending.delete(id); no(new Error(`${ms / 1000}초 초과`)) }, ms)
    pending.set(id, (d) => { clearTimeout(t); if (d.ok) ok(d); else no(new Error(d.error)) })
    w.postMessage({ ...msg, id })
  })
}
/** 엔진을 미리 읽어 둔다(처음 계산을 기다리지 않게). 실패해도 조용히 — 계산 때 서버 길로 */
export function warmCalc() { if (MODE === 'browser') run({ kind: 'warm' }, 60000).catch(() => {}) }

/**
 * kind: 'grade' | 'brands' | 'verifyAll'. qs = 서버 주소의 질의 글('size=L&width=150&sizes=all'). v = 버전(없으면 지금). simResult = 검증 화면 시뮬 결과(POST verify-all과 같음).
 * serverUrl · serverInit = 예비 서버 길(fetch 인자). 돌려줌: { status, body, via: 'browser' | 'server' | 'memo' }
 */
export async function calc(kind, { qs = '', v = null, simResult = null, serverUrl, serverInit } = {}) {
  if (MODE === 'browser' && getWorker()) {
    try {
      const c = await getJsonStatus(`/api/calc-ctx${v != null ? `?v=${v}` : ''}`)
      if (c.status !== 200) return { status: c.status, body: c.body, via: 'browser' } // 패턴 · 버전이 없으면 서버와 같은 404
      const sim = simResult ? JSON.parse(JSON.stringify(simResult)) : null // 서버가 받는 것과 같게(JSON 한 번)
      const key = sim ? null : JSON.stringify([kind, c.body, qs])
      if (key && memo.has(key)) { const hit = memo.get(key); memo.delete(key); memo.set(key, hit); calcStats.memo++; calcStats.last = 'memo'; return { status: hit.code, body: JSON.parse(hit.text), via: 'memo' } }
      const t0 = performance.now()
      const r = await run({ kind, ctx: c.body, qs, simResult: sim })
      if (key) { memo.set(key, r); if (memo.size > 24) memo.delete(memo.keys().next().value) }
      calcStats.browser++; calcStats.last = { via: 'browser', kind, ms: Math.round(performance.now() - t0) }
      return { status: r.code, body: JSON.parse(r.text), via: 'browser' }
    } catch (e) { calcStats.fallback++; console.warn('[calc] 브라우저 계산 실패 → 서버 길', kind, e?.message || e) }
  }
  const r = await getJsonStatus(serverUrl, { init: serverInit })
  calcStats.server++; calcStats.last = { via: 'server', kind }
  return { status: r.status, body: r.body, via: 'server' }
}

if (MODE === 'browser') (window.requestIdleCallback || ((f) => setTimeout(f, 2500)))(() => warmCalc(), { timeout: 4000 })
