// L 12/16 ?local=1 브라우저 엔진용 node:url 대역. http(s) 주소는 경로만(/engine/…), file: 주소는 그 경로
export const fileURLToPath = (u) => { const x = typeof u === 'string' ? new URL(u) : u; return decodeURIComponent(x.pathname) }
export const pathToFileURL = (p) => new URL('file://' + p)
export const URL_ = URL
export default { fileURLToPath, pathToFileURL }
