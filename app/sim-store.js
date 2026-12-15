// S(12/15) 시뮬 결과 저장소: 같은 시뮬 입력(engine/sim/input-hash.mjs simInputHash = IR · 몸 · 물리 설정)의 정착 결과를 한 번만 계산한다.
//   - 메모리(이 탭, 최근 MEM_MAX개) + IndexedDB(이 브라우저, 최근 IDB_MAX개) — 작업실 ↔ 실루엣 · 새로고침 · 같은 패턴 다시 열기에서 다시 계산하지 않는다.
//   - 계산 중인 것(inflight): 다른 3D 칸(작업실 · 실루엣)이 같은 입력을 원하면 두 번째 워커를 띄우지 않고 그 계산의 진행을 받아 보다가 끝 결과를 받는다.
//   - 결과는 워커가 보낸 그대로(메쉬 · 마지막 위치 · 끝 판정 메시지). 계산 경로가 같아 결과도 같다(정착 해시 검사: test/sim-store-1215.mjs).
//   - 끄기: ?simstore=0 · window.__simStore = false → 예전처럼 화면마다 새로 계산. IndexedDB가 막힌 브라우저(사생활 보호 등)는 메모리만.
//   - 워커 미리 띄우기(warmWorker): 워커 모듈(약 30개)을 받는 시간을 작업실에 들어가기 전에 쓴다(웹은 모듈마다 왕복 약 0.2초).
import { simInputHash } from '/engine/sim/input-hash.mjs'

const REV = 'ss1'   // 저장 형식이 바뀌면 올린다(옛 IndexedDB 값은 읽지 않음)
const MEM_MAX = 6, IDB_MAX = 12
export const storeOn = () => { try { if (window.__simStore === false) return false; if (window.__simStore === true) return true; return new URLSearchParams(location.search).get('simstore') !== '0' } catch { return true } }

/** 시뮬 입력 키(없으면 null = 저장소를 쓰지 않음). config는 기본 정착(armLower 없음)만 */
export function storeKey(garment, body, config) {
  if (!storeOn() || !garment || !body || config?.armLower || config?.armMoves) return null
  try { return REV + ':' + simInputHash({ garment, body, config: config || {} }) } catch { return null }
}

const mem = new Map()          // key → result
const inflight = new Map()     // key → { owner, subs:Set(fn), last, promise, resolve }
const stats = { memHit: 0, idbHit: 0, joined: 0, put: 0, aborted: 0, idbErr: 0 }
const touchMem = (k, r) => { mem.delete(k); mem.set(k, r); while (mem.size > MEM_MAX) mem.delete(mem.keys().next().value) }

// ---- IndexedDB(실패해도 조용히 메모리만) ----
let dbP = null
function db() {
  if (dbP) return dbP
  dbP = new Promise((ok) => {
    try {
      if (typeof indexedDB === 'undefined') return ok(null)
      const rq = indexedDB.open('lunarea-sim', 1)
      rq.onupgradeneeded = () => { const d = rq.result; if (!d.objectStoreNames.contains('r')) d.createObjectStore('r') }
      rq.onsuccess = () => ok(rq.result)
      rq.onerror = () => { stats.idbErr++; ok(null) }
      rq.onblocked = () => ok(null)
    } catch { stats.idbErr++; ok(null) }
  })
  return dbP
}
const idb = async (mode, fn) => {
  const d = await db(); if (!d) return null
  return new Promise((ok) => {
    try {
      const tx = d.transaction('r', mode), st = tx.objectStore('r'), rq = fn(st)
      tx.oncomplete = () => ok(rq?.result ?? null); tx.onerror = () => { stats.idbErr++; ok(null) }; tx.onabort = () => ok(null)
    } catch { stats.idbErr++; ok(null) }
  })
}
const LRU = 'lunarea-sim-lru'
const lru = () => { try { return JSON.parse(localStorage.getItem(LRU) || '[]') } catch { return [] } }
const setLru = (a) => { try { localStorage.setItem(LRU, JSON.stringify(a)) } catch {} }

/** 저장된 결과(메모리 → IndexedDB). 없으면 null */
export async function getStored(key) {
  if (!key) return null
  const m = mem.get(key); if (m) { stats.memHit++; touchMem(key, m); return m }
  const r = await idb('readonly', (st) => st.get(key))
  if (r && r.rev === REV && r.key === key) { stats.idbHit++; touchMem(key, r); return r }
  return null
}
export const getMem = (key) => (key ? mem.get(key) || null : null)

/** 끝난 결과 저장 + 기다리던 칸들에 알림 */
export function putStored(key, r) {
  if (!key || !r) return
  r.rev = REV; r.key = key; r.at = Date.now()
  touchMem(key, r); stats.put++
  const f = inflight.get(key); if (f) { inflight.delete(key); f.resolve(r) }
  idb('readwrite', (st) => st.put(r, key)).then(() => {
    const a = [key, ...lru().filter((k) => k !== key)], drop = a.splice(IDB_MAX)
    setLru(a)
    if (drop.length) idb('readwrite', (st) => { for (const k of drop) st.delete(k) })
  })
}

/** 이 칸(owner)이 계산을 맡는다. 반환 { progress(ev), abort() } */
export function lead(key, owner) {
  if (!key) return null
  let f = inflight.get(key)
  if (f && f.owner !== owner) return null
  if (!f) { let resolve; const promise = new Promise((r) => { resolve = r }); f = { owner, subs: new Set(), last: null, promise, resolve }; inflight.set(key, f) }
  return {
    progress(ev) { f.last = ev; for (const s of f.subs) { try { s(ev) } catch {} } },
    abort() { if (inflight.get(key) === f) { inflight.delete(key); stats.aborted++; f.resolve(null) } },
  }
}
/** 다른 칸이 같은 입력을 계산 중이면 { promise(결과 | null = 그 칸이 멈춤), off() }. onProg(ev) = 그 계산의 진행 */
export function join(key, owner, onProg) {
  const f = key && inflight.get(key)
  if (!f || f.owner === owner) return null
  stats.joined++
  f.subs.add(onProg); if (f.last) onProg(f.last)
  return { promise: f.promise, off: () => f.subs.delete(onProg) }
}

// ---- 워커 미리 띄우기 ----
let warm = null
export function warmWorker() { try { if (!warm && typeof Worker !== 'undefined') warm = new Worker('/engine/sim/worker.mjs', { type: 'module' }) } catch {} return !!warm }
export function takeWorker() { const w = warm; warm = null; return w || new Worker('/engine/sim/worker.mjs', { type: 'module' }) }

export const storeInfo = () => ({ on: storeOn(), mem: mem.size, inflight: inflight.size, ...stats })   // 검사용
export async function clearStore() { mem.clear(); setLru([]); await idb('readwrite', (st) => st.clear()) }   // 검사용
