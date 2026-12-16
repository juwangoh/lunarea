// L 12/16 ?local=1 브라우저 엔진용 node:crypto 대역. app/server.mjs는 sha1을 기억 열쇠로만 쓴다 → 글 전체를 열쇠로(충돌 없음, 기억은 최근 32개뿐)
export function createHash() { let s = ''; const h = { update(x) { s += String(x); return h }, digest() { return 'k:' + s } }; return h }
export default { createHash }
