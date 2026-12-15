// 패턴 캔버스: Garment JSON → SVG(engine/draft/svg.mjs와 같은 코드) + 확대·이동
import { renderSvg, layoutBounds, pieceBox } from '/engine/draft/svg.mjs'
import { wheelScale } from '/app/pane-zoom.js'

export function createCanvas(el, { onPick } = {}) {
  let vb = { x: 0, y: 0, w: 1000, h: 800 }, full = { ...vb }, svg = null, garment = null
  const apply = () => svg && svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`)
  let pending = false
  const fit = (box) => {
    const r = el.getBoundingClientRect()
    if (r.width < 20 || r.height < 20) { pending = true; return }
    pending = false
    // 12/11 N5: 한 조각 맞춤은 칸 위에 떠 있는 사이즈 줄(#grBar) 아래 자리에만 맞춘다 — 긴 조각 위 끝(셔츠 앞판 목옆점 핸들)이 사이즈 버튼에 덮여 잡히지 않던 것. 전체 보기 · 사이즈 줄 없음(?grade=0)은 그대로
    const gb = box && document.getElementById('grBar'), gr = gb && gb.offsetParent ? gb.getBoundingClientRect() : null
    const T = gr && gr.bottom > r.top && gr.top < r.bottom && gr.left < r.right && gr.right > r.left ? Math.min(r.height * 0.3, gr.bottom - r.top + 8) : 0
    const H = r.height - T, ar = r.width / H
    const b = box || full
    let w = b.w, h = b.h
    if (w / h < ar) w = h * ar; else h = w / ar
    const vh = (h * r.height) / H
    vb = { x: b.x - (w - b.w) / 2, y: b.y - (h - b.h) / 2 - (T * vh) / r.height, w, h: vh }
    apply()
  }
  // 12/6 UX: 확대 한계 = 전체 맞춤 폭의 1/20(20배) ~ 3배(⅓로 줄임). 넘으면 그 끝에서 멈춘다(핀치를 계속해도 도면이 점이 되거나 사라지지 않게)
  const fullW = () => { const r = el.getBoundingClientRect(); return r.width && r.height ? Math.max(full.w, full.h * (r.width / r.height)) : full.w }
  const zoom = (k, cx, cy) => {
    const r = el.getBoundingClientRect()
    const fx = cx == null ? 0.5 : (cx - r.left) / r.width, fy = cy == null ? 0.5 : (cy - r.top) / r.height
    const fw = fullW(), w1 = Math.max(fw / 20, Math.min(fw * 3, vb.w * k)); k = w1 / vb.w
    if (Math.abs(k - 1) < 1e-6) return
    const w = vb.w * k, h = vb.h * k
    vb = { x: vb.x + (vb.w - w) * fx, y: vb.y + (vb.h - h) * fy, w, h }
    apply()
  }
  // 칸 위 휠 · 핀치는 보통 app/pane-zoom.js 가드가 먼저 받는다(칸 위 글자 · 핸들 위에서도). 이건 가드가 없을 때의 예비(같은 배율)
  el.addEventListener('wheel', (e) => { e.preventDefault(); const s = wheelScale(e); if (s !== 1) zoom(1 / s, e.clientX, e.clientY) }, { passive: false })
  let drag = null
  el.addEventListener('pointerdown', (e) => { const hit = e.target.closest?.('[data-card]'); drag = { card: hit ? hit.dataset.card : null, moved: false, x: e.clientX, y: e.clientY, vb: { ...vb } }; el.classList.add('drag'); el.setPointerCapture(e.pointerId) })
  el.addEventListener('pointermove', (e) => {
    if (!drag) return
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 4) drag.moved = true
    if (drag.card && !drag.moved) return
    const r = el.getBoundingClientRect()
    vb = { ...drag.vb, x: drag.vb.x - ((e.clientX - drag.x) * drag.vb.w) / r.width, y: drag.vb.y - ((e.clientY - drag.y) * drag.vb.h) / r.height }
    apply()
  })
  const up = () => { if (drag?.card && !drag.moved && onPick) onPick(Number(drag.card)); drag = null; el.classList.remove('drag') }
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  addEventListener('resize', () => svg && fit(null))

  return {
    /** opts: { block, diffs, showSA, showDims, showGrid } — 보고 있던 확대·위치는 유지한다 */
    draw(g, opts, { keepView = true } = {}) {
      const first = !garment
      garment = g
      const b = layoutBounds(g)
      full = { x: -50, y: -50, w: b.w + 120, h: b.h + 110 }
      el.innerHTML = renderSvg(g, { ...opts, pad: 0 })
      svg = el.querySelector('svg')
      svg.removeAttribute('width'); svg.removeAttribute('height')
      if (first || !keepView) fit(null); else apply()
    },
    fit: () => fit(null),
    fitIfPending: () => { if (pending) fit(null) },
    focus: (id, pad) => { // 12/14 T1: 부자재 패턴 id(목록에서 고름)면 그 부자재가 놓인 몸판으로. 도면에 없는 id는 무시
      if (!garment) return
      if (!garment.layout?.[id]) id = garment.partPieces?.find((p) => p.id === id)?.host
      if (!id || !garment.layout?.[id] || !garment.pieces.some((p) => p.id === id)) return
      fit(pad == null ? pieceBox(garment, id) : pieceBox(garment, id, pad))
    },   // pad(도면 단위): 조각 둘레 여백. 작업대는 핸들 라벨 자리만큼 넓게 준다
    zoom: (k, cx, cy) => zoom(k, cx, cy),   // k > 1 = 축소(보이는 폭 k배). cx, cy = 화면 좌표(그 점이 제자리에 남는다), 없으면 가운데
    /** 전체 맞춤 대비 배율(1 = 전체 보기 폭, 2 = 두 배 확대) — 검사용 · 맞춤 표시 */
    get scale() { return +(fullW() / vb.w).toFixed(4) },
    highlight(n) { el.className = el.className.replace(/\bhl(-\d)?\b/g, '').trim(); if (n) el.classList.add('hl', 'hl-' + n) },
    reset() { garment = null },
  }
}
