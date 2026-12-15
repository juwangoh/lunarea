// Q 12/15 서버가 바쁠 때(Render 무료 0.1 CPU: 무거운 계산 동안 프록시가 502 · 503 · 504 HTML을 준다 · 재시작 중 연결 끊김) 요청을 잃지 않게.
//   전에는 post()가 상태를 보지 않고 r.json() → 'Unexpected token <' 예외로 멈췄고 버전도 생기지 않은 채 아무 말이 없었다.
//   읽기(GET)와 상태를 바꾸지 않는 POST(미리보기 · 사이즈 값 · 검사)는 잠깐 쉬고 다시 묻는다. 상태를 바꾸는 POST(만들기 · 적용 · 되돌리기 …)는 다시 보내지 않는다 —
//   서버가 늦게라도 처리했을 수 있어 두 번 적용될 수 있으니, 짧은 안내만 내고 실패로 돌려준다(처리됐으면 /events가 화면을 맞춘다).
export const BUSY_MSG = '서버가 잠시 바빠요. 잠깐 뒤 다시 눌러 주세요.'
const GATEWAY = new Set([502, 503, 504])
// 다시 보내도 결과가 같은 POST(상태를 바꾸지 않거나, 같은 값으로 다시 정함)
const SAFE_POST = /^\/api\/(preview|size-input|release|verify-all|repair|body|checkout|grade\/source)(\?|$)/
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms))
let onBusy = null
/** 바쁨 안내를 띄울 함수(app.js가 정한다). 같은 안내가 연달아 뜨지 않게 3초에 한 번 */
let lastBusy = 0
export function setBusyNotice(fn) { onBusy = fn }
function notice() { const t = Date.now(); if (t - lastBusy < 3000) return; lastBusy = t; try { onBusy?.(BUSY_MSG) } catch {} }
export class BusyError extends Error { constructor(why) { super(`${BUSY_MSG} (${why})`); this.busy = true } }

/** 응답 하나를 JSON으로. 바쁨(게이트웨이 오류 · JSON이 아닌 본문)이면 BusyError */
async function readJson(r) {
  const ct = r.headers.get('content-type') || ''
  if (GATEWAY.has(r.status)) throw new BusyError(`서버 응답 ${r.status}`)
  if (!ct.includes('json')) throw new BusyError(`서버 응답 ${r.status} · JSON 아님`)
  try { return await r.json() } catch { throw new BusyError('응답을 읽지 못함') }
}
/** 한 번 보내고 JSON. tries번까지(사이 0.8초 · 2초 쉼) */
async function send(url, init, tries) {
  let last = null
  for (let a = 0; a < tries; a++) {
    if (a) await sleep(a === 1 ? 800 : 2000)
    let r
    try { r = await fetch(url, init) } catch (e) { last = new BusyError('서버에 닿지 못함'); continue }
    try { return { status: r.status, body: await readJson(r) } } catch (e) { last = e; if (!e.busy) throw e }
  }
  throw last
}
/** GET → JSON 본문. 바쁘면 세 번까지 묻고, 그래도 안 되면 안내 + BusyError */
export async function getJson(url, { tries = 3 } = {}) {
  try { return (await send(url, undefined, tries)).body } catch (e) { if (e.busy) notice(); throw e }
}
/** GET(또는 읽기 전용 POST init) → { status, body } (404 같은 상태도 알아야 하는 곳) */
export async function getJsonStatus(url, { tries = 3, init } = {}) {
  try { return await send(url, init, tries) } catch (e) { if (e.busy) notice(); throw e }
}
/** POST → JSON 본문. 바쁘면: 안전한 요청은 한 번 더, 상태를 바꾸는 요청은 다시 보내지 않고 { ok:false, busy:true, ask } 를 돌려준다(부르는 쪽이 늘 하던 대로 이유를 보인다) */
export async function postJson(url, body, { safe = SAFE_POST.test(url) } = {}) {
  const init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) }
  try { return (await send(url, init, safe ? 2 : 1)).body } catch (e) {
    if (!e.busy) throw e
    notice()
    return { ok: false, busy: true, ask: BUSY_MSG, error: BUSY_MSG, errors: [BUSY_MSG] }
  }
}
/** 동적 import가 실패하면(502 등) 한 번 더(주소 끝을 바꿔 새로 받음) */
export const importRetry = (u) => import(u).catch(() => sleep(1200).then(() => import(u + (u.includes('?') ? '&' : '?') + 'retry=1')))
