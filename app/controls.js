// UI v6 공통 컨트롤(docs/ui-v6-controls.md 3절 모양 · 4절 토큰). 컨트롤 종류마다 앱 전체에서 한 가지 모양만 쓴다.
// 모양은 style-v6.css의 .sw(토글) · .cb(체크박스) · .rd(라디오) · .seg(세그먼트) · [role=tablist](탭) · .stp(스테퍼) · .dots(점 로딩) · .ck(성공 체크) · #toast(토스트) · [data-tip](툴팁).
// 움직임 값은 app/motion.js MOTION.dur 한 곳(switch · slide · check · shake · count · dots · toast · indicatorDelay/Min …). 빨강 없음, blur 없음.
import { MOTION } from '/app/motion.js'

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const D = MOTION.dur

/** 점 로딩 `···`(스피너 대신 하나로 통일) */
export const dotsHtml = () => '<i class="dots" aria-hidden="true"><b></b><b></b><b></b></i>'
/** 선이 그려지는 체크(check 240ms) */
export const checkHtml = () => '<svg class="ck" viewBox="0 0 12 12" aria-hidden="true"><path d="M2 6.4l2.6 2.6L10 3.4" pathLength="1"/></svg>'

/**
 * 로딩 표시 규칙(1-4 · G7): 1초 안에 끝나면 아무것도 띄우지 않고, 띄웠으면 최소 400ms는 보인다.
 * show()·hide()는 표시를 켜고 끄는 함수. 반환값은 원래 promise의 결과.
 */
export async function withIndicator(promise, show, hide) {
  let shownAt = 0
  const t = setTimeout(() => { shownAt = performance.now(); show() }, window.__indicatorDelay ?? D.indicatorDelay)
  try { return await promise } finally {
    clearTimeout(t)
    if (shownAt) { const left = D.indicatorMin - (performance.now() - shownAt); if (left > 0) await new Promise((r) => setTimeout(r, left)); hide() }
  }
}
/** 버튼 로딩(1-3 로딩 버튼): 글자는 남기고 오른쪽 `↵` 자리만 점 로딩, 그동안 두 번 누르기 막음 */
export function busyButton(btn, promise, keySel = 'kbd') {
  const k = btn.querySelector(keySel), keep = k?.innerHTML
  btn.setAttribute('aria-busy', 'true'); btn.dataset.busy = '1'
  const p = withIndicator(promise, () => { if (k) k.innerHTML = dotsHtml() }, () => { if (k) k.innerHTML = keep })
  return p.finally(() => { btn.removeAttribute('aria-busy'); delete btn.dataset.busy; if (k && k.innerHTML !== keep) k.innerHTML = keep })
}
/** 전송 → 점 → ✓ 800ms → ↵ (1-3). ok=false면 체크 없이 원래 글자로 */
export async function sendFeedback(btn, promise) {
  const keep = btn.innerHTML
  btn.setAttribute('aria-busy', 'true')
  let ok = false
  try { const r = await withIndicator(promise, () => { btn.innerHTML = dotsHtml() }, () => {}); ok = !!r?.ok; return r }
  finally {
    btn.removeAttribute('aria-busy')
    if (ok) { btn.innerHTML = checkHtml(); setTimeout(() => { btn.innerHTML = keep }, D.sent) } else btn.innerHTML = keep
  }
}
/** 복사 버튼(1-3): `복사` → `✓ 복사됨` 1.2초 */
export async function copyText(btn, text) {
  try { await navigator.clipboard.writeText(text) } catch {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select()
    try { document.execCommand('copy') } catch {} ta.remove()
  }
  const keep = btn.innerHTML
  btn.innerHTML = `${checkHtml()}복사됨`; btn.classList.add('done')
  setTimeout(() => { btn.innerHTML = keep; btn.classList.remove('done') }, D.copied)
}
/** 프로그레스 버튼(1-3): 막대 바탕이 왼쪽→오른쪽 차오름 → `✓ 저장됨` */
export async function progressButton(btn, work) {
  if (btn.dataset.busy) return
  const label = btn.querySelector('span'), keep = label?.textContent
  btn.dataset.busy = '1'; btn.classList.add('prog'); btn.style.setProperty('--p', '0')
  const set = (p) => btn.style.setProperty('--p', String(Math.max(0, Math.min(1, p))))
  try { await work(set); set(1); if (label) label.innerHTML = `${checkHtml()}저장됨` }
  catch { if (label) label.textContent = '다시 시도' }
  setTimeout(() => { btn.classList.remove('prog'); btn.style.removeProperty('--p'); if (label) label.textContent = keep; delete btn.dataset.busy }, 1400)
}
/** 입력 오류 흔들기(1-2): ±6 → ±4 → ±2px. 줄인 움직임 설정이면 테두리 굵기만 */
export function shake(el) {
  if (!el) return
  if (reduced()) { el.classList.add('shook'); setTimeout(() => el.classList.remove('shook'), 600); return }
  el.animate([0, -6, 6, -4, 4, -2, 2, 0].map((x) => ({ transform: `translateX(${x}px)` })), { duration: D.shake, easing: 'ease-out' })
}
/** 숫자 카운트업(1-6): from → to 400ms. fmt(n)으로 글자를 만든다 */
export function countUp(el, from, to, fmt = (n) => n.toFixed(1)) {
  if (!el) return
  if (reduced() || from === to || !Number.isFinite(from)) { el.textContent = fmt(to); return }
  const t0 = performance.now(), ease = (t) => 1 - Math.pow(1 - t, 3)
  const step = (now) => { const t = Math.min(1, (now - t0) / ((window.__motionScale ?? 1) * D.count)); el.textContent = fmt(from + (to - from) * ease(t)); if (t < 1) requestAnimationFrame(step) }
  requestAnimationFrame(step)
}
// ---------- 토스트(되돌리기, G8): 가이드 슬롯 자리, 5초, hover면 멈춤 ----------
let toastT = 0
export function toast(text, action) {
  const box = document.getElementById('toast'); if (!box) return
  clearTimeout(toastT)
  box.innerHTML = `<span>${text}</span>`
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.className = 'tlink'; b.textContent = action.label; b.onclick = () => { hideToast(); action.run() }; box.appendChild(b) }
  box.hidden = false
  if (!reduced()) box.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: D.toastIn, easing: MOTION.ease.out })
  const arm = () => { clearTimeout(toastT); toastT = setTimeout(hideToast, D.toastHold) }
  box.onmouseenter = () => clearTimeout(toastT); box.onmouseleave = arm; box.onfocusin = () => clearTimeout(toastT); box.onfocusout = arm
  arm()
}
export function hideToast() {
  const box = document.getElementById('toast'); if (!box || box.hidden) return
  clearTimeout(toastT)
  if (reduced()) { box.hidden = true; return }
  box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: D.toastOut, easing: MOTION.ease.exit }).finished.then(() => { box.hidden = true })
}
// ---------- 마크업(같은 모양 한 가지) ----------
/** 토글 행: 키(왼쪽) … 스위치(오른쪽). role=switch */
export const switchHtml = (id, label, on) => `<button type="button" class="row sw" id="${id}" role="switch" aria-checked="${on}"><span>${label}</span><i class="sw-t" aria-hidden="true"><b></b></i></button>`
export function setSwitch(btn, on) { btn.setAttribute('aria-checked', String(on)) }
/** 세그먼트: 글자 나열 + 반전 막대(role=radiogroup/radio). 화살표 키로 이동 */
export function segHtml(name, items, cur) {
  return `<div class="seg" role="radiogroup" aria-label="${name}">${items.map(([v, label, tip]) => `<button type="button" role="radio" data-v="${v}" class="${v === cur ? 'on' : ''}" aria-checked="${v === cur}" tabindex="${v === cur ? 0 : -1}"${tip ? ` data-tip="${tip}"` : ''}>${label}</button>`).join('')}</div>`
}
export function setSeg(root, v) { root.querySelectorAll('[role="radio"],[role="tab"]').forEach((b) => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute(b.getAttribute('role') === 'tab' ? 'aria-selected' : 'aria-checked', String(on)); b.tabIndex = on ? 0 : -1 }) }
/** 체크박스: 12×12 + 선 그리기 체크 */
export const cbHtml = (v, label, on, extra = '') => `<button type="button" class="row cb" role="checkbox" data-v="${v}" aria-checked="${on}"><i class="cb-b" aria-hidden="true">${checkHtml()}</i><span>${label}</span>${extra}</button>`
/** 라디오 점(12×12 정사각형 안 6×6 사각점) */
export const rdHtml = () => '<i class="rd" aria-hidden="true"></i>'
/** 라디오 그룹·세그먼트·탭 키보드: ←→↑↓로 이동하고 바로 고른다(APG radiogroup / tabs) */
export function arrowNav(root, selector = '[role="radio"],[role="tab"]') {
  if (!root || root.dataset.arrows) return
  root.dataset.arrows = '1'
  root.addEventListener('keydown', (e) => {
    const keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }; if (!(e.key in keys)) return
    const items = [...root.querySelectorAll(selector)].filter((b) => !b.disabled); const i = items.indexOf(document.activeElement); if (i < 0) return
    e.preventDefault(); e.stopPropagation()
    const n = items[(i + keys[e.key] + items.length) % items.length]; n.focus(); n.click()
  })
}
