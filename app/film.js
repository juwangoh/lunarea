// 메인 반복 영상(12/5 사용자 결정: 메인은 영상만). 메인에 있을 때만 재생하고, 스크롤·클릭·시간이 지나도 영상을 멈추거나 다른 그림으로 바꾸지 않는다.
// 바탕 그림(#mainPlate img)은 이 영상의 POSTER_T 프레임(app/media/main-poster.jpg)이다. 영상도 같은 프레임에서 시작해 불러오는 순간 그림이 튀지 않는다.
// 움직임 줄이기 · 불러오기 실패면 영상을 만들지 않아 그 정지 프레임 하나만 보인다. 통째로 받아 재생(서버가 구간 요청을 지원하지 않음).
const SRC = '/app/media/main-film.mp4', POSTER_T = 12.7   // main-poster.jpg를 뽑은 시각(초). 포스터를 바꾸면 같이 바꾼다
const mq = matchMedia('(prefers-reduced-motion: reduce)')
const plate = document.querySelector('#mainPlate')
let v = null, loading = null
const onMain = () => document.body.dataset.tab === 'main'
async function load() {
  const r = await fetch(SRC); if (!r.ok) throw new Error('film ' + r.status)
  const url = URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: 'video/mp4' }))
  const el = Object.assign(document.createElement('video'), { muted: true, loop: true, playsInline: true, className: 'film', src: url })
  el.setAttribute('aria-hidden', 'true'); el.tabIndex = -1
  await new Promise((ok, no) => { el.oncanplay = ok; el.onerror = () => no(new Error('film decode')) })
  await new Promise((ok) => { el.onseeked = ok; el.currentTime = POSTER_T; setTimeout(ok, 1500) })   // 포스터와 같은 프레임에서 시작
  plate.appendChild(el); v = el
}
function sync() {
  const want = onMain() && !mq.matches && !document.hidden
  if (want && !v && !loading) { loading = load().then(sync, () => { /* 실패: 정지 프레임 유지 */ }); return }
  if (!v) return
  if (want) v.play().then(show, () => document.body.classList.remove('film-on')); else { v.pause(); show() }
}
function show() { document.body.classList.toggle('film-on', !!v && !v.paused && onMain()) }
new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-tab'] })
document.addEventListener('visibilitychange', sync); mq.addEventListener('change', sync)
sync()
