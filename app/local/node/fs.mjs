// L 12/16 ?local=1 브라우저 엔진용 node:fs 대역.
//   /state/… = 방문자 상태(메모리 Map, engine-worker.js가 IndexedDB에서 읽고 바뀐 파일만 다시 씀).
//   /engine/ · /app/ · /data/ 아래 파일(원단 프리셋 JSON 등 읽기 전용) = 서버 정적 파일을 동기 XHR로 한 번 받아 기억(전용 Worker에서는 동기 XHR이 된다).
//   그 밖(.env 등)은 없는 파일.
export const files = new Map()   // '/state/current.json' → 글
export const dirty = new Set()   // 바뀐(쓰거나 지운) 경로 — worker가 저장 뒤 비운다
const cache = new Map()
const STATE = '/state'
const enoent = (p) => Object.assign(new Error(`ENOENT: no such file '${p}'`), { code: 'ENOENT' })
function where(p) {
  if (p instanceof URL) p = p.href
  p = String(p)
  if (/^https?:/.test(p)) { const u = new URL(p); return { url: u.pathname } }
  if (p.startsWith('file://')) p = decodeURIComponent(new URL(p).pathname)
  return { path: p }
}
const inState = (p) => p === STATE || p.startsWith(STATE + '/')
function fetchSync(pathname) {
  if (!/^\/(engine|app|data)\//.test(pathname)) throw enoent(pathname)
  if (cache.has(pathname)) { const c = cache.get(pathname); if (c == null) throw enoent(pathname); return c }
  const x = new XMLHttpRequest()
  x.open('GET', pathname, false)
  x.send()
  const t = x.status === 200 ? x.responseText : null
  cache.set(pathname, t)
  if (t == null) throw enoent(pathname)
  return t
}
export function readFileSync(p, enc) {
  const w = where(p)
  if (w.url) return fetchSync(w.url)
  if (inState(w.path)) { if (!files.has(w.path)) throw enoent(w.path); return files.get(w.path) }
  return fetchSync(w.path)
}
export function writeFileSync(p, data) { const w = where(p); if (!w.path || !inState(w.path)) throw new Error(`쓰기 금지 경로 ${p}`); files.set(w.path, String(data)); dirty.add(w.path) }
export function renameSync(a, b) { const x = where(a).path, y = where(b).path; if (!files.has(x)) throw enoent(x); files.set(y, files.get(x)); files.delete(x); dirty.add(x); dirty.add(y) }
export function mkdirSync() {}
export function rmSync(p) { const x = where(p).path; for (const k of [...files.keys()]) if (k === x || k.startsWith(x.replace(/\/$/, '') + '/')) { files.delete(k); dirty.add(k) } }
export function unlinkSync(p) { const x = where(p).path; if (!files.delete(x)) throw enoent(x); dirty.add(x) }
export function existsSync(p) { try { const w = where(p); if (w.path && inState(w.path)) return files.has(w.path) || [...files.keys()].some((k) => k.startsWith(w.path.replace(/\/$/, '') + '/')); readFileSync(p); return true } catch { return false } }
export function statSync(p) { if (!existsSync(p)) throw enoent(String(p)); return { isDirectory: () => false, isFile: () => true, size: 0, mtimeMs: 0, mtime: new Date(0) } }
export function readdirSync(p) { const x = where(p).path.replace(/\/$/, '') + '/'; return [...new Set([...files.keys()].filter((k) => k.startsWith(x)).map((k) => k.slice(x.length).split('/')[0]))] }
export function watchFile() {}
export function unwatchFile() {}
const fs = { readFileSync, writeFileSync, renameSync, mkdirSync, rmSync, unlinkSync, existsSync, statSync, readdirSync, watchFile, unwatchFile, promises: {} }
export default fs
