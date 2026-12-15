// 12/6 UX: 칸 확대/축소 가드. 도면(2D) · 3D · 사이즈 그림 칸 위의 확대 제스처가 브라우저 페이지 줌으로 새지 않고 그 칸만 커서 기준으로 키우고 줄인다.
//  - 트랙패드 핀치(크롬 · 엣지 · 파이어폭스 = ctrlKey가 붙은 wheel) · ⌘/Ctrl + 휠 · 그냥 휠 → 칸 확대(커서 기준)
//  - 사파리 핀치(gesturestart · gesturechange · gestureend) → 칸 확대(커서 기준)
//  - ⌘/Ctrl + = · − · 0 → 마우스가 칸 위에 있을 때만 그 칸(0 = 맞춤). 칸 밖이면 브라우저 페이지 줌 그대로(막지 않음)
//  칸 밖(도구 줄 · 오른쪽 패널 등)의 제스처는 건드리지 않는다. 칸 안에서도 스크롤되는 상자(부자재 레일 등) 위의 그냥 휠은 스크롤로 둔다.
// 칸은 register({ el, zoom(s, x, y), fit() })로 등록한다. s > 1 = 확대. el은 요소 또는 요소를 돌려주는 함수
const panes = []
let gest = null, px = -1, py = -1
const MOUSE_STEP = 1.12   // 마우스 휠 한 칸(예전 canvas.js 값 그대로)

const elOf = (p) => (typeof p.el === 'function' ? p.el() : p.el)
function paneAt(t) {
  if (!(t instanceof Element)) return null
  for (const p of panes) { const e = elOf(p); if (e && e.isConnected && e.contains(t) && (!p.active || p.active())) return { p, e } }
  return null
}
/** 칸 안에서 실제로 스크롤되는 상자 위인가(그냥 휠은 그 상자에 맡긴다) */
function inScroller(t, root, dy) {
  for (let n = t; n && n !== root; n = n.parentElement) {
    const c = getComputedStyle(n)
    if (/(auto|scroll)/.test(c.overflowY) && n.scrollHeight > n.clientHeight + 1) {
      if ((dy < 0 && n.scrollTop > 0) || (dy > 0 && n.scrollTop + n.clientHeight < n.scrollHeight - 1)) return true
    }
  }
  return false
}
/** wheel → 배율(> 1 확대). 마우스 휠 한 칸(|Δ| ≥ 50px)은 예전처럼 1.12배, 트랙패드 · 핀치는 Δ에 비례(한 번에 0.5~2배 안) */
export function wheelScale(e) {
  const d = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 800 : 1)
  if (!d) return 1
  if (!e.ctrlKey && Math.abs(d) >= 50) return d > 0 ? 1 / MOUSE_STEP : MOUSE_STEP
  const k = e.ctrlKey ? 0.01 : 0.004
  return Math.exp(-Math.max(-70, Math.min(70, d)) * k)
}

function onWheel(e) {
  if (e.__pz) return   // 이 가드가 3D 캔버스에 다시 보낸 것
  const hit = paneAt(e.target); if (!hit) return
  const zoomish = e.ctrlKey || e.metaKey
  if (!zoomish && inScroller(e.target, hit.e, e.deltaY)) return
  e.preventDefault(); e.stopPropagation()
  if (gest) return   // 사파리 핀치 중 함께 오는 wheel은 gesture가 맡는다
  const s = wheelScale(e)
  if (s !== 1) hit.p.zoom(s, e.clientX, e.clientY, e)
}
function onGesture(e) {
  const x = e.clientX ?? px, y = e.clientY ?? py
  if (e.type === 'gesturestart') {
    const hit = paneAt(e.target) || paneAt(document.elementFromPoint(x, y))
    if (!hit) { gest = null; return }
    e.preventDefault(); gest = { p: hit.p, s: 1 }; return
  }
  if (!gest) return
  e.preventDefault()
  if (e.type === 'gestureend') { gest = null; return }
  const sc = e.scale || 1, r = sc / gest.s; gest.s = sc
  if (r > 0 && Math.abs(r - 1) > 1e-4) gest.p.zoom(r, x, y, e)
}
function onKey(e) {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return
  const k = e.key, code = e.code
  const dir = k === '=' || k === '+' || code === 'NumpadAdd' ? 1 : k === '-' || k === '_' || code === 'NumpadSubtract' ? -1 : k === '0' || code === 'Numpad0' ? 0 : null
  if (dir === null) return
  if (/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return
  const hit = px >= 0 ? paneAt(document.elementFromPoint(px, py)) : null
  if (!hit) return   // 마우스가 칸 밖 = 페이지 줌(브라우저 기본) 그대로
  e.preventDefault(); e.stopPropagation()
  if (dir === 0) hit.p.fit()
  else { const r = hit.e.getBoundingClientRect(); hit.p.zoom(dir > 0 ? 1.25 : 1 / 1.25, Math.min(r.right, Math.max(r.left, px)), Math.min(r.bottom, Math.max(r.top, py)), e) }
}

let installed = false
function install() {
  if (installed) return
  installed = true
  document.addEventListener('wheel', onWheel, { capture: true, passive: false })
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, onGesture, { capture: true, passive: false })
  document.addEventListener('keydown', onKey, true)
  document.addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY }, { capture: true, passive: true })
  document.addEventListener('pointerleave', () => { px = py = -1 })
}

/** 칸 등록. 돌려주는 함수를 부르면 해제 */
export function registerPane(p) {
  install()
  panes.push(p)
  return () => { const i = panes.indexOf(p); if (i >= 0) panes.splice(i, 1) }
}

/** OrbitControls 3D 칸: 거리를 1/s배로(커서 쪽으로, controls.zoomToCursor). three 0.160 OrbitControls는 wheel 하나에 0.95^(zoomSpeed · |Δ| / (100 · dpr))라 Δ를 거꾸로 풀어 보낸다 */
export function orbitZoom(canvas, s, x, y) {
  if (!canvas || !(s > 0) || s === 1) return
  const m = (100 * (devicePixelRatio | 0 || 1) * Math.abs(Math.log(s))) / -Math.log(0.95)
  const ev = new WheelEvent('wheel', { deltaY: s > 1 ? -m : m, clientX: x, clientY: y, bubbles: true, cancelable: true })
  ev.__pz = true
  canvas.dispatchEvent(ev)
}
window.__paneZoom = { panes, wheelScale }   // 검사용(test/ux-1206.mjs)
