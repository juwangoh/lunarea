// L 12/16 ?local=1 브라우저 엔진용 node:path 대역(POSIX만). app/server.mjs · engine/state.mjs가 쓰는 함수만
const norm = (p) => {
  const abs = p.startsWith('/'), out = []
  for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') { if (out.length && out[out.length - 1] !== '..') out.pop(); else if (!abs) out.push('..') } else out.push(s) }
  return (abs ? '/' : '') + out.join('/') || (abs ? '/' : '.')
}
export const sep = '/'
export const normalize = (p) => norm(String(p))
export const join = (...a) => norm(a.filter((x) => x !== '').join('/'))
export const resolve = (...a) => { let r = ''; for (let i = a.length - 1; i >= 0 && !r.startsWith('/'); i--) r = a[i] + (r ? '/' + r : ''); return norm(r.startsWith('/') ? r : '/' + r) }
export const dirname = (p) => { const s = norm(String(p)); const i = s.lastIndexOf('/'); return i <= 0 ? (s.startsWith('/') ? '/' : '.') : s.slice(0, i) }
export const basename = (p, ext) => { const b = String(p).split('/').filter(Boolean).pop() || ''; return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b }
export const extname = (p) => { const b = basename(p); const i = b.lastIndexOf('.'); return i <= 0 ? '' : b.slice(i) }
export const relative = (a, b) => { const x = resolve(a).split('/').filter(Boolean), y = resolve(b).split('/').filter(Boolean); let i = 0; while (i < x.length && x[i] === y[i]) i++; return [...x.slice(i).map(() => '..'), ...y.slice(i)].join('/') }
export const isAbsolute = (p) => String(p).startsWith('/')
const posix = { sep, normalize, join, resolve, dirname, basename, extname, relative, isAbsolute }
posix.posix = posix; posix.win32 = posix
export default posix
