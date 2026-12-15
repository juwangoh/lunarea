// 화면 1203-1 작업대(docs/screen-1203.md 1절 · build-1208 B1): 선 고치기 핸들 · 3D 나눠 보기 · 검증 판정 · "왜" 선 움직임.
// app.js가 만든 것(캔버스 · 가이드 · 상태 읽기)을 받아 쓰고, 화면 밖 일(상태 다시 읽기 · 되돌리기 · 미리보기 그리기)은 콜백으로 돌려준다.
// 뒤 묶음이 붙는 자리: focusHandle(id)(2번 검증 fix → 핸들) · dragOnce(id, mm)(4번 1분 체험) · setVerify(report)(2번 검증 화면과 같은 보고서)
// 핸들 = 엔진 입력값 하나(engine/edit). 끈 거리 → POST /api/drag(미리보기) → 놓으면 commit. 한계 · 이유 문장 · 이력 문장은 전부 엔진 응답 그대로 쓴다(화면에서 지어내지 않는다)
import { sampleEdges } from '/engine/draft/sa.mjs'
import { calc } from '/app/calc.js' // Q 12/15: 검증 보고서(/api/verify-all)를 방문자 브라우저에서(서버와 같은 함수, 안 되면 서버 길)

const NS = 'http://www.w3.org/2000/svg'
const HANDLE = { size: 7, hit: 24, ring: 15, lock: 4, minMm: 0.5, keyMm: 1, keyBigMm: 5 }   // px(크기 · 잡는 영역 · 포커스 테 · 축 고정 거리) / mm(확정 최소 거리 · 화살표 한 번)
// N4 12/15 스마트 가이드: 끄는 점이 같은 패턴의 다른 점과 가로(x) · 세로(y)가 화면 6px 안이면 그 값에 붙는다. Alt(⌥)를 누른 동안 · 화살표 키는 붙지 않는다(Figma 관례)
const SNAP = { px: 6, same: 0.5, mark: 3 }                                                  // px(문턱 · 끝 표시 반지름) / mm(처음 자리와 같은 줄로 보는 거리 — 그 줄은 후보에서 뺀다)
const SPAN_3D = 1200                                                                       // mm: 3D 칸에 다 보일 가로 폭(팔을 벌린 소매 끝 · 커프까지)
const FOCUS_PAD = 130                                                                       // 도면 단위: 한 조각 맞춤의 둘레 여백(핸들 라벨이 선을 덮지 않을 자리)
const FOCUS_BELOW = 0.42                                                                    // px/mm: 전체 맞춤이 이보다 작으면 몸판 한 조각으로 맞춘다
const WHY = { dur: 700, pts: 48 }                                                            // N1 선 움직임(600~800ms), 곡선 표본 수
// N1 3D 솔기 강조: 차이 행(카드 key) → 시뮬 메쉬 변 id 정규식(engine/sim/mesh.mjs vtxOfEdge 키)
const SEAM_3D = {
  chestEase: [/^(front|back)\.side[RL]$/],
  shoulderDrop: [/^(front|back|yoke)\.shoulder[RL]$/],
  armholeDepth: [/^(front|back|yoke)\.armhole[RL]$/],
  length: [/^(front|back)\.hem$/],
  sleeve: [/^sleeve[RL]\.(side[BF]|cuff|hem)$/],
  collarEase: [/^(front|yoke)\.neck[RL]$/, /^collarStand\.neck$/],
}
const Q = [['make', '만들 수 있나'], ['wear', '입을 수 있나'], ['toile', '실제로 맞나']]
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const svgEl = (tag, attrs = {}) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e }
const n1 = (v) => (Math.round(v * 10) / 10).toFixed(1)
/** 엔진 이유 문장에서 코드 이름표만 뗀다: `넥 너비 입력 범위 10~26cm 끝(neckWidthCm LIMITS)` → `넥 너비 입력 범위 10~26cm 끝`. 문장 자체는 엔진 것 그대로 */
const plain = (reason) => String(reason || '').replace(/\s*\([A-Za-z]+ LIMITS\)/g, '').trim()

/** 엔진 이력 문장 → 화면용: `넥 너비 +1.7cm (칼라 38.3→42.44cm, …) (한계에서 멈춤)` → { main: '넥 너비 +1.7cm', sub: '칼라 38.3→42.44cm', short: '넥 너비 +1.7cm (한계에서 멈춤)' }. 옛 이력의 `(당기기)` · `(당기기, 한계에서 멈춤)`도 같은 글로 보인다(저장된 문장은 그대로) */
export function dragLabel(label) {
  const all = String(label || ''), stop = /\([^()]*한계에서 멈춤\)\s*$/.test(all)
  const raw = all.replace(/\s*\((?:당기기[^)]*|한계에서 멈춤)\)\s*$/, '')
  const m = raw.match(/^(.*?)\s*\((.*)\)\s*$/)
  const main = (m ? m[1] : raw).trim()
  return { main, sub: m ? m[2].split(/\s*,\s*/)[0] : '', short: `${main}${stop ? ' (한계에서 멈춤)' : ''}` }
}

import { plainText } from '/app/verify-screen.js'
import { keyLabel } from '/app/keys.js' // 12/14 T2(U2 넘김): 단축키 표시를 기기별로(맥 ⌘ · 그 밖 Ctrl)
import { registerPane, orbitZoom } from '/app/pane-zoom.js'   // 엔진 문장 속 내부 이름 · 조사를 화면에서만 읽기 좋게(화면 2 보완)
export function createWorkbench(d) {
  const { post, canvas, guide, lines, toast, getView, isShirt, bodyOf, reload, undo, setPreview, openReport, onStop = null, onSim = null, onVerify = null } = d
  const $ = (s) => document.querySelector(s)
  const box = $('#w2d'), canvasEl = $('#canvas'), layer = $('#hLayer'), chip = $('#hLabel')
  const stats = { sent: 0, applied: 0, dropped: 0, lat: [], frames: [], why: [], commitMs: 0 }   // 끌기 프레임 · 미리보기 왕복 수치(test/screen-1203-1.mjs가 읽는다)

  // ================= 핸들 =================
  let groups = [], hSeq = 0, hidden = false, drag = null, busy = false, refocus = null, unseen = true   // unseen = 작업실 밖에서 상태가 바뀌어 아직 핸들 · 검증을 다시 읽지 않았다
  const map = () => { const svg = canvasEl.querySelector('svg'), vb = svg?.viewBox?.baseVal, r = canvasEl.getBoundingClientRect(); return vb?.width && r.width ? { k: r.width / vb.width, x: vb.x, y: vb.y } : null }
  const toPx = (m, x, y) => [(x - m.x) * m.k, (y - m.y) * m.k]

  async function loadHandles() {
    const v = getView(), seq = ++hSeq
    if (!v || v.empty) { groups = []; drawHandles(); return }
    const r = await fetch('/api/handles').then((x) => (x.ok ? x.json() : null)).catch(() => null)
    if (seq !== hSeq) return
    const cur = getView()
    if (!r?.ok || !cur || cur.empty || r.v !== cur.state.current) { groups = []; drawHandles(); return }
    // 같은 점에 놓인 핸들(가슴단면 x · 진동 깊이 y)은 사각형 하나로 묶는다. 끄는 방향(또는 화살표 방향)이 핸들을 고른다
    const G = new Map()
    for (const h of r.handles) {
      const l = cur.garment.layout?.[h.piece] || h.layout; if (!l) continue
      const x = h.point[0] + l.dx, y = h.point[1] + l.dy, key = `${Math.round(x)}:${Math.round(y)}`
      if (!G.has(key)) G.set(key, { key, x, y, items: [] })
      G.get(key).items.push(h)
    }
    groups = [...G.values()]
    drawHandles()
  }
  const axisWord = (h) => (h.axis === 'x' ? '가로' : '세로')
  const valText = (h) => `${n1(h.value)}${h.unit === 'deg' ? '°' : 'cm'}`
  function drawHandles() {
    const keep = document.activeElement?.closest?.('.hd')?.dataset.key
    layer.replaceChildren()
    for (const g of groups) {
      const names = g.items.map((h) => `${h.label}(${axisWord(h)})`).join(' · ')
      const e = svgEl('g', { class: 'hd', tabindex: '0', role: 'slider', 'data-key': g.key, 'data-ids': g.items.map((h) => h.id).join(' '), 'data-axis': g.items.length > 1 ? 'xy' : g.items[0].axis,
        'aria-label': `${names} 핸들`, 'aria-valuetext': g.items.map((h) => `${h.label} ${valText(h)}`).join(', '), 'aria-valuenow': String(g.items[0].value), ...(g.items[0].limits ? { 'aria-valuemin': String(g.items[0].limits[0]), 'aria-valuemax': String(g.items[0].limits[1]) } : {}) })
      const t = svgEl('title'); t.textContent = g.items.map((h) => `${h.label} ${valText(h)} — ${axisWord(h)}로 끌기 · ${h.axis === 'x' ? '←→' : '↑↓'}`).join('\n')
      const s = HANDLE.size, r = HANDLE.ring
      e.append(t, svgEl('rect', { class: 'hit', x: -HANDLE.hit / 2, y: -HANDLE.hit / 2, width: HANDLE.hit, height: HANDLE.hit }),
        svgEl('rect', { class: 'ring', x: -r / 2, y: -r / 2, width: r, height: r }), svgEl('rect', { class: 'sq', x: -s / 2, y: -s / 2, width: s, height: s }))
      e.addEventListener('pointerdown', (ev) => downHandle(ev, g, e))
      e.addEventListener('keydown', (ev) => keyHandle(ev, g, e))
      e.addEventListener('blur', () => { if (drag?.mode === 'key' && drag.g === g && !drag.redraw) cancelDrag('blur') })
      // R6: Tab으로 온 핸들이 2D 칸 밖(3D 칸 밑 · 잘린 자리)이면 그 조각으로 맞춰 보이게 한다(포커스가 가려지지 않게, WCAG 2.4.11). 마우스로 잡은 핸들은 이미 보이는 자리라 그대로
      e.addEventListener('focus', () => { const w = layer.closest('.w2d') || layer.parentElement, a = w?.getBoundingClientRect(), b = e.getBoundingClientRect(); if (!a || drag) return; if (b.left < a.left || b.right > a.right || b.top < a.top || b.bottom > a.bottom) { canvas.focus(g.items[0].piece, FOCUS_PAD); requestAnimationFrame(sync) } })
      layer.appendChild(e)
    }
    sync()
    maybeFocus()
    if (refocus) { layer.querySelector(`.hd[data-ids~="${refocus}"]`)?.focus({ preventScroll: true }); refocus = null }
    else if (keep) layer.querySelector(`.hd[data-key="${keep}"]`)?.focus({ preventScroll: true })
  }
  /** 캔버스 확대 · 이동 · 크기 변화 뒤: 핸들을 도면 좌표 → 화면 px로 다시 놓는다(app.js cvScale이 부른다) */
  function sync() {
    const m = map()
    layer.toggleAttribute('hidden', !m || hidden)
    if (!m) return
    for (const e of layer.querySelectorAll('.hd')) {
      const g = groups.find((x) => x.key === e.dataset.key); if (!g) continue
      const on = drag && drag.g === g, [px, py] = on && drag.at ? toPx(m, drag.at[0], drag.at[1]) : toPx(m, g.x, g.y)
      e.setAttribute('transform', `translate(${px.toFixed(1)} ${py.toFixed(1)})`)
    }
    if (drag) paintDrag()
  }
  const elOf = (g) => layer.querySelector(`.hd[data-key="${g.key}"]`)

  // ---- N4 스냅 후보: 같은 패턴(조각)의 꼭짓점 + 그 조각의 다른 핸들 자리(도면 좌표 mm, 확정된 패턴 기준). 좌우 대칭 짝(조각 가운데 x=0 기준 거울 자리)은 pair로 표시해 먼저 고른다 ----
  function snapCands(g) {
    const v = getView(), piece = g.items[0].piece, l = v?.garment?.layout?.[piece], P = (v?.garment?.pieces || []).find((q) => q.id === piece)
    if (!l || !P) return []
    const px = g.x - l.dx, py = g.y - l.dy, out = [], seen = new Set()
    const add = (x, y, src) => { const k = `${Math.round(x * 10)}:${Math.round(y * 10)}`; if (seen.has(k) || (Math.abs(x - g.x) < SNAP.same && Math.abs(y - g.y) < SNAP.same)) return; seen.add(k); out.push({ x, y, src, pair: Math.abs((x - l.dx) + px) < SNAP.same && Math.abs((y - l.dy) - py) < SNAP.same && Math.abs(px) >= SNAP.same }) }
    for (const q of P.outline || []) if (Number.isFinite(q?.x) && Number.isFinite(q?.y)) add(q.x + l.dx, q.y + l.dy, 'pt')
    for (const o of groups) if (o !== g && o.items[0].piece === piece) add(o.x, o.y, 'hd')
    return out
  }
  /** 끈 거리 mm(핸들 축) → 붙을 자리. 한계를 이미 안 방향으로 한계 너머 자리는 고르지 않는다(한계가 스냅보다 먼저) */
  function findSnap(D, mm) {
    const ax = D.h.axis, o = ax === 'x' ? D.g.x : D.g.y, t = SNAP.px / D.k, L = D.limit
    let best = null
    for (const c of (D.cands ||= snapCands(D.g))) {
      const cv = ax === 'x' ? c.x : c.y, smm = cv - o
      if (Math.abs(cv - o) < SNAP.same || Math.abs(cv - (o + mm)) > t) continue
      if (L && Math.sign(smm) === L.dir && Math.abs(smm) > Math.abs(L.mm)) continue
      const d = Math.abs(cv - (o + mm))
      if (!best || (c.pair && !best.c.pair) || (c.pair === best.c.pair && d < best.d)) best = { c, d, mm: smm }
    }
    return best ? { axis: ax, mm: Math.round(best.mm * 10) / 10, x: best.c.x, y: best.c.y, pair: best.c.pair, src: best.c.src } : null
  }

  // ---- 끌기(마우스 · 손가락) ----
  function downHandle(ev, g, e) {
    if (ev.button > 0 || busy) return
    ev.stopPropagation(); ev.preventDefault()   // 캔버스 이동(pan)이 같이 시작되지 않게
    if (drag) cancelDrag()
    const m = map(); if (!m) return
    e.setPointerCapture(ev.pointerId); e.focus({ preventScroll: true })
    drag = { mode: 'pointer', g, e, h: g.items.length === 1 ? g.items[0] : null, x0: ev.clientX, y0: ev.clientY, k: m.k, d: 0, want: 0, inflight: false, last: null, limit: null, at: null, id: ev.pointerId }
    layer.classList.add('dragging'); e.classList.add('on'); box.classList.add('hdrag')
    const move = (v) => moveHandle(v), up = (v) => { off(); endPointer(v.type === 'pointercancel') }
    // N4: 끄는 중 Alt(⌥)를 누르고 떼면 마우스를 움직이지 않아도 스냅을 바로 끄고 켠다
    const alt = (v) => { if (v.key === 'Alt' && drag?.mode === 'pointer' && Number.isFinite(drag.cx)) { v.preventDefault(); moveHandle({ clientX: drag.cx, clientY: drag.cy, altKey: v.type === 'keydown' }) } }
    const key = (v) => { if (v.key === 'Escape') { v.preventDefault(); v.stopPropagation(); off(); cancelDrag('esc') } else alt(v) }
    const off = () => { e.removeEventListener('pointermove', move); e.removeEventListener('pointerup', up); e.removeEventListener('pointercancel', up); removeEventListener('keydown', key, true); removeEventListener('keyup', alt, true) }
    e.addEventListener('pointermove', move); e.addEventListener('pointerup', up); e.addEventListener('pointercancel', up); addEventListener('keydown', key, true); addEventListener('keyup', alt, true)
    drag.off = off
    meter()
    paintDrag()
  }
  function moveHandle(ev) {
    const D = drag; if (!D || D.mode !== 'pointer') return
    D.cx = ev.clientX; D.cy = ev.clientY; D.alt = !!ev.altKey
    const dx = ev.clientX - D.x0, dy = ev.clientY - D.y0
    if (!D.h) {   // 두 축이 묶인 점: 먼저 4px 움직인 쪽으로 축을 고정한다
      if (Math.hypot(dx, dy) < HANDLE.lock) return
      D.h = D.g.items.find((h) => h.axis === (Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y')) || D.g.items[0]
    }
    const raw = (D.h.axis === 'x' ? dx : dy) / D.k
    D.snap = D.alt ? null : findSnap(D, raw)   // N4: Alt를 누른 동안은 붙지 않는다
    setD(D.snap ? D.snap.mm : raw)
  }
  /** 지금 끈 거리(mm). 이미 한계를 안 방향으로 더 끌면 한계에서 멈춘 채로 둔다 */
  function setD(mm) {
    const D = drag
    D.d = mm; D.want = Math.round(mm * 10) / 10
    const L = D.limit, held = L && Math.sign(mm) === L.dir && Math.abs(mm) > Math.abs(L.mm)
    const shown = held ? L.mm : mm
    D.held = !!held
    D.at = D.h.axis === 'x' ? [D.g.x + shown, D.g.y] : [D.g.x, D.g.y + shown]
    sync()
    request()
  }
  // ---- 미리보기 요청: 한 번에 하나만 보내고, 돌아오면 그 사이 가장 최신 거리만 다시 보낸다. 끌기가 끝난 뒤 온 응답은 버린다 ----
  function request() { const D = drag; if (!D || D.inflight || D.sent === D.want) return; send() }
  async function send() {
    const D = drag, mm = D.want, h = D.h
    if (Math.abs(mm) < 0.05) { D.sent = mm; if (D.last) { D.last = null; D.limit = null; setPreview(null); showVerify(lastReport, false) } paintDrag(); return }
    D.sent = mm; D.inflight = true; stats.sent++
    const t0 = performance.now(), v = getView()
    const r = await post('/api/drag', { id: h.id, dxMm: h.axis === 'x' ? mm : 0, dyMm: h.axis === 'y' ? mm : 0 }).catch(() => null)
    if (drag !== D) { stats.dropped++; return }   // 늦게 온 응답(취소 · 확정 뒤)은 무시
    let pv = null
    if (r?.ok) {
      // /api/drag 미리보기 응답에는 조각 좌표가 없다 → 같은 입력으로 /api/preview를 한 번 더 불러 2D를 그린다(엔진 · API 불변)
      pv = await post('/api/preview', isShirt() ? { item: 'shirt', input: r.input, options: v.options } : { input: r.input }).catch(() => null)
      if (drag !== D) { stats.dropped++; return }
    }
    D.inflight = false
    stats.applied++; stats.lat.push(Math.round(performance.now() - t0))
    applyPreview(D, r, pv?.ok ? pv : null, mm)
    if (D.want !== D.sent) send()
  }
  function applyPreview(D, r, pv, mm) {
    if (!r) return
    const dir = Math.sign(mm)
    if (r.ok) {
      D.last = r
      if (r.stopped) D.limit = { dir, mm: r.moved.gotMm, stop: r.stopped }
      else if (D.limit && (D.limit.dir !== dir || Math.abs(mm) < Math.abs(D.limit.mm))) D.limit = null
      if (pv) { D.redraw = true; setPreview(pv); D.redraw = false }
      if (r.verify) showVerify(r.verify, true)
    } else if (r.stopped) { D.limit = { dir, mm: 0, stop: r.stopped }; D.last = null; setPreview(null) }
    else D.note = r.ask || ''
    if (D.limit && D.limit.dir === Math.sign(D.d) && Math.abs(D.d) > Math.abs(D.limit.mm)) { D.held = true; const s = D.limit.mm; D.at = D.h.axis === 'x' ? [D.g.x + s, D.g.y] : [D.g.x, D.g.y + s] } else D.held = false
    if (D.held && !D.said) { D.said = true; guide.say(lines.drag.stopped(plain(D.limit.stop.reason)), { state: 'asking' }) }
    if (!D.held) D.said = false
    sync()
  }
  /** 끄는 동안에만 보이는 것: 처음 자리 표시 · 거리 선(빨강 = 바뀌는 양) · 수치 라벨 · 한계 벽 */
  function paintDrag() {
    const D = drag, m = map(); if (!D || !m) return
    layer.querySelectorAll('.hx').forEach((x) => x.remove())
    const [ox, oy] = toPx(m, D.g.x, D.g.y), [px, py] = D.at ? toPx(m, D.at[0], D.at[1]) : [ox, oy]
    const s = HANDLE.size
    if (D.h && (Math.abs(px - ox) > 0.5 || Math.abs(py - oy) > 0.5)) {
      layer.prepend(svgEl('line', { class: 'hx mline', x1: ox, y1: oy, x2: px, y2: py }), svgEl('rect', { class: 'hx ghost', x: ox - s / 2, y: oy - s / 2, width: s, height: s }))
    }
    if (D.snap && D.h && !D.held) {   // N4 스마트 가이드: 붙은 점 ↔ 끄는 점을 잇는 얇은 빨간 선 + 두 끝의 × 표시(Figma 관례). 한계에서 멈춰 자리가 어긋나면 그리지 않는다
      const [sx, sy] = toPx(m, D.snap.x, D.snap.y), r = SNAP.mark, x = (a, b) => [svgEl('line', { class: 'hx snap', x1: a - r, y1: b - r, x2: a + r, y2: b + r }), svgEl('line', { class: 'hx snap', x1: a - r, y1: b + r, x2: a + r, y2: b - r })]
      layer.prepend(svgEl('line', { class: 'hx snap', 'data-axis': D.snap.axis, x1: sx, y1: sy, x2: px, y2: py }), ...x(sx, sy), ...x(px, py))
    }
    if (D.held && D.h) {   // 한계: 축에 직각인 짧은 벽
      const w = 9, o = Math.sign(D.d) * (s / 2 + 2.5)
      layer.appendChild(svgEl('line', D.h.axis === 'x' ? { class: 'hx wall', x1: px + o, y1: py - w, x2: px + o, y2: py + w } : { class: 'hx wall', x1: px - w, y1: py + o, x2: px + w, y2: py + o }))
    }
    D.e.classList.toggle('stop', !!D.held)
    // 라벨: 엔진 문장(넥 너비 +1.0cm) + 입력값(칼라 38.3 → 40.8cm). 한계면 이유 한 줄. 키보드면 확정 · 취소 키
    const h = D.h, stopOn = !!(h && D.limit && (D.held || D.limit.mm === 0))
    const build = (withReason) => {
      if (!h) return `<b>${esc(D.g.items.map((x) => x.label).join(' · '))}</b><span>가로 · 세로로 끌어요</span>`
      const r = D.last, L = r ? dragLabel(r.label) : null
      const sub = r ? (L.sub || `${n1(r.param.from)} → ${n1(r.param.to)}${r.param.unit === 'deg' ? '°' : 'cm'}`) : valText(h)
      return `<b>${esc(r ? L.main : h.label)}${stopOn && !withReason ? ' · 멈춤' : ''}</b><span>${esc(sub)}</span>`
        + (stopOn && withReason ? `<em>멈춤 — ${esc(plain(D.limit.stop.reason))}</em>` : '') + (D.mode === 'key' ? `<small>↵ 확정 · Esc 취소</small>` : '')
    }
    chip.innerHTML = build(true); chip.hidden = false
    const W = box.clientWidth, H = box.clientHeight
    // 라벨은 끄는 축의 옆(가로 핸들은 위, 세로 핸들은 오른쪽)에 둬서 움직이는 선과 거리 선을 덮지 않는다.
    // 위쪽 자리가 모자라면 칸 위(위 바의 빈 자리)로 조금 넘어간다 — 넥라인처럼 조각 맨 위의 선을 덮지 않게(화면 위 끝 4px 안쪽까지).
    // 그래도 모자라면 이유 줄을 빼고 `멈춤`만 남긴다(이유 문장은 아래 가이드 줄과 검증 판정에 그대로 있다). 그것도 안 되면 아래쪽
    const top = 4 - box.getBoundingClientRect().top, xAxis = !h || h.axis === 'x'
    if (xAxis && stopOn && py - chip.offsetHeight - 14 < top) chip.innerHTML = build(false)
    const cw = chip.offsetWidth, ch = chip.offsetHeight
    let lx, ly
    // N4: 스냅 안내선이 있으면 라벨을 선의 반대쪽에 둔다(가로 핸들 · 위쪽 점이면 아래, 세로 핸들 · 오른쪽 점이면 왼쪽) — 라벨이 선을 덮지 않게
    const sg = D.snap && h && !D.held ? toPx(m, D.snap.x, D.snap.y) : null, flipX = !!(sg && xAxis && sg[1] < py - 1), flipY = !!(sg && !xAxis && sg[0] > px + 1)
    if (xAxis) { lx = px - 10; ly = flipX ? py + 18 : py - ch - 14; if (ly < top) ly = py + 18; if (ly + ch > H - 4) ly = py - ch - 14; if (lx + cw > W - 4) lx = px - cw + 10 }
    else { lx = flipY ? px - cw - 18 : px + 18; ly = py - ch / 2; if (lx + cw > W - 4) lx = px - cw - 18; if (lx < 4) lx = px + 18 }
    chip.style.transform = `translate(${Math.max(4, Math.min(W - cw - 4, lx)).toFixed(0)}px, ${Math.max(top, Math.min(H - ch - 4, ly)).toFixed(0)}px)`
  }
  function clearDragUi() {
    layer.querySelectorAll('.hx').forEach((x) => x.remove())
    layer.classList.remove('dragging'); box.classList.remove('hdrag'); chip.hidden = true
    layer.querySelectorAll('.hd.on, .hd.stop').forEach((x) => x.classList.remove('on', 'stop'))
  }
  /** 취소(Esc · 포커스 이동 · 너무 짧게 끎): 미리보기를 지우고 확정된 패턴으로 돌아간다 */
  function cancelDrag(why) {
    const D = drag; if (!D) return
    drag = null; D.off?.()
    try { D.e.releasePointerCapture?.(D.id) } catch {}
    clearDragUi(); setPreview(null); showVerify(lastReport, false); sync()
    if (why === 'esc' || (why === 'blur' && Math.abs(D.want) >= HANDLE.minMm)) guide.say(lines.drag.cancel)
  }
  function endPointer(cancelled) {
    const D = drag; if (!D) return
    if (cancelled || !D.h || Math.abs(D.held ? D.limit.mm : D.d) < HANDLE.minMm) {
      const blocked = D.h && D.limit && D.limit.mm === 0 && Math.abs(D.d) >= HANDLE.minMm
      cancelDrag()
      if (blocked) { guide.say(lines.drag.stopped(plain(D.limit.stop.reason)), { state: 'asking' }); onStop?.({ id: D.h.id, axis: D.h.axis, label: D.h.label, wantMm: D.want, gotMm: 0, reason: plain(D.limit.stop.reason), v: getView()?.state?.current }) }
      return
    }
    commit()
  }
  /** 놓으면 확정: 같은 거리로 commit:true → 새 버전(이력 = 엔진 문장) → 되돌리기 토스트 */
  async function commit() {
    const D = drag; if (!D || !D.h) return
    drag = null; busy = true; D.off?.()
    const h = D.h, mm = D.want, t0 = performance.now()
    layer.classList.remove('dragging'); box.classList.remove('hdrag')
    const r = await post('/api/drag', { id: h.id, dxMm: h.axis === 'x' ? mm : 0, dyMm: h.axis === 'y' ? mm : 0, commit: true }).catch(() => null)
    stats.commitMs = Math.round(performance.now() - t0)
    clearDragUi()
    if (D.mode === 'key') refocus = h.id
    await reload()   // app.js가 미리보기를 지우고 새 상태로 다시 그린다(확정 전 패턴으로 잠깐 돌아가지 않게 그 사이에는 그리지 않는다)
    busy = false
    if (!r?.ok || !r.committed) { guide.say(r?.stopped ? lines.drag.stopped(plain(r.stopped.reason)) : lines.error.generic(r?.ask || '고치지 못했어요.'), { state: r?.stopped ? 'asking' : 'error' }); return r }
    const L = dragLabel(r.label)
    // 화면 2: 한계에서 멈춘 요청(원한 거리 · 간 거리)을 넘긴다 → 검증 화면의 `끝까지 가는 방법 찾기`(POST /api/repair)
    if (r.stopped && Number.isFinite(r.moved?.gotMm) && Math.abs(mm - r.moved.gotMm) > 0.05) onStop?.({ id: h.id, axis: h.axis, label: h.label, wantMm: mm, gotMm: r.moved.gotMm, reason: plain(r.stopped.reason), v: r.v })
    toast(`v${r.v} ${L.short}`, { label: '되돌리기', run: undo })
    guide.say(r.stopped ? lines.drag.doneStopped(L.main, plain(r.stopped.reason)) : lines.drag.done(L.main), { state: r.stopped ? 'asking' : 'done' })
    return r
  }
  // ---- 키보드: 핸들에 포커스 → 화살표(1mm, Shift 5mm) 미리보기 → Enter 확정 · Esc 취소 ----
  function keyHandle(ev, g, e) {
    const K = { ArrowLeft: ['x', -1], ArrowRight: ['x', 1], ArrowUp: ['y', -1], ArrowDown: ['y', 1] }[ev.key]
    if (K) {
      const h = g.items.find((x) => x.axis === K[0]); if (!h || busy) return
      ev.preventDefault(); ev.stopPropagation()
      if (drag && (drag.mode !== 'key' || drag.g !== g)) cancelDrag()
      if (!drag) { const m = map(); if (!m) return; drag = { mode: 'key', g, e, h, k: m.k, d: 0, want: 0, inflight: false, last: null, limit: null, at: null }; layer.classList.add('dragging'); e.classList.add('on'); box.classList.add('hdrag') }
      if (drag.h !== h) return   // 한 번에 한 축(다른 축은 확정 · 취소 뒤에)
      drag.snap = null   // N4: 화살표 이동은 붙지 않는다
      setD(drag.d + K[1] * (ev.shiftKey ? HANDLE.keyBigMm : HANDLE.keyMm))
      return
    }
    if (!drag || drag.mode !== 'key' || drag.g !== g) return
    if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); if (Math.abs(drag.held ? drag.limit.mm : drag.d) < HANDLE.minMm) cancelDrag(); else commit() }
    else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cancelDrag('esc') }
  }
  // 끄는 동안 화면 프레임 간격(ms)을 잰다 — 완료 조건 "끌기 프레임 수치"
  function meter() {
    let last = performance.now()
    const D = drag, tick = (t) => { if (drag !== D) return; stats.frames.push(+(t - last).toFixed(1)); last = t; requestAnimationFrame(tick) }
    requestAnimationFrame(tick)
  }
  /** 뒤 묶음(1분 체험 등)이 쓰는 한 번 고치기: 미리보기 없이 바로 확정 */
  async function dragOnce(id, mm) {
    const g = groups.find((x) => x.items.some((h) => h.id === id)), h = g?.items.find((x) => x.id === id); if (!h || busy) return null
    drag = { mode: 'script', g, e: elOf(g), h, d: mm, want: Math.round(mm * 10) / 10 }
    return commit()
  }
  function focusHandle(id) { const e = layer.querySelector(`.hd[data-ids~="${id}"]`); e?.focus({ preventScroll: true }); return !!e }

  // ================= 검증 판정(오른쪽 열): /api/verify-all의 make · wear · toile 요약. 끄는 동안은 미리보기 응답의 verify =================
  let lastReport = null, vSeq = 0
  const judged = (s) => s.pass + s.warn + s.fail
  function showVerify(rep, live) {
    const sec = $('#wVerify'), rows = $('#wVerifyRows'); if (!sec) return
    sec.hidden = !rep
    if (!rep) return
    sec.classList.toggle('live', !!live)
    $('#wVerifyN').textContent = live ? '미리보기' : ''
    rows.innerHTML = Q.map(([k, q]) => {
      const b = rep[k]; if (!b) return ''
      const s = b.summary, n = judged(s)
      const bad = (b.rows || []).find((x) => x.status === 'fail') || (b.rows || []).find((x) => x.status === 'warn')
      const val = !n ? '대기' : `<b>${s.pass}</b>/${n}${s.fail ? ` · <b class="fail">실패 ${s.fail}</b>` : s.warn ? ` · 경고 ${s.warn}` : ''}`
      return `<div class="wv-row" data-k="${k}" data-st="${n ? b.status : 'wait'}"><span class="wv-q">${q}</span><span class="wv-v">${val}</span>${bad && n ? `<p class="wv-why">${esc(plainText(bad.name ? `${bad.name} — ` : ''))}${esc(plainText(bad.reason || ''))}</p>` : ''}</div>`
    }).join('')
  }
  async function loadVerify() {
    const v = getView(), seq = ++vSeq
    if (!v || v.empty) { lastReport = null; showVerify(null); return }
    const r = await calc('verifyAll', { serverUrl: '/api/verify-all' }).then((x) => (x.status === 200 ? x.body : null)).catch(() => null)
    if (seq !== vSeq) return
    lastReport = r?.report || null
    onVerify?.(lastReport)   // 화면 3: 부품 규칙 줄
    if (!drag) showVerify(lastReport, false)
  }
  $('#wVerifyGo')?.addEventListener('click', () => openReport())

  // ================= 3D 나눠 보기(2D 60 · 3D 40, 1300px 이하는 접힌 채로 시작) =================
  const pane = $('#w3d'), center = $('#wbCenter')
  // 12/11 D3 결정 23: 3D 칸 바탕(잉크↔종이)은 data-stage로 바로 바뀌는데 글자색은 버튼 transition(120ms)으로 늦게 따라와 그 사이 글자가 바탕에 묻혔다(v6r3 대비 실패 원인). 바뀌는 순간만 칸 안 transition을 끈다(hover 반전 등 평소 모션은 그대로)
  if (pane) new MutationObserver(() => { pane.classList.add('stage-sw'); requestAnimationFrame(() => requestAnimationFrame(() => pane.classList.remove('stage-sw'))) }).observe(pane, { attributes: true, attributeFilter: ['data-stage'] })
  let s3 = null, s3fail = false, open3d = !matchMedia('(max-width: 1300px)').matches, shownV = null, wantV = null, simT0 = 0, hlKey = null, key3d = ''
  function layout3d(refit = false) {
    center.classList.toggle('no3d', !open3d)
    pane.hidden = !open3d; $('#w3dOpen').hidden = open3d
    requestAnimationFrame(() => { if (refit) { canvas.fit(); focusKey = null; maybeFocus() } s3?.resize(); sync() })
  }
  // 3D를 편 2D 칸은 세로로 길고 좁다. 전체 맞춤이 너무 작으면(1px이 2.4mm보다 크면 핸들을 끌기 어렵다) 핸들이 모인 몸판 한 조각으로 맞춘다.
  // 품목마다 한 번만(그 뒤는 사용자가 정한 확대 · 위치를 지킨다). `전체 보기`를 누르면 전체로 돌아간다
  let focusKey = null
  function maybeFocus() {
    const v = getView(); if (!v || v.empty || !open3d || !groups.length || document.body.dataset.tab !== 'work') return
    const key = v.item || v.garment.item || 'tshirt', m = map()
    if (focusKey === key || !m) return
    focusKey = key
    if (m.k < FOCUS_BELOW) canvas.focus(groups[0].items[0].piece, FOCUS_PAD)
  }
  async function ensure3d() {
    if (s3 || s3fail || !open3d) return
    const cap = $('#w3dCap'); if (cap && !cap.textContent) cap.textContent = '3D 준비 중'   // S(12/15): 3D 모듈 · 아바타를 받는 동안 빈 칸으로 두지 않는다(받으면 simUi가 '빠른 미리보기 · 계산 중 %'로 바꿈)
    try {
      const mod = await import('/app/silhouette.js')
      if (s3) return
      s3 = mod.createSilhouette($('#w3dStage'), { tab: 'work', hold: true, lazy: true, spanW: SPAN_3D })
      s3.showOrigin(false); s3.onSim(simUi)
      // 12/6 UX: 3D 칸 확대는 커서 쪽으로(zoomToCursor), 너무 가깝거나 멀어지지 않게(25cm ~ 40m — 기본 거리는 이 안이라 처음 화면은 그대로).
      // 사용자가 돌리거나 확대하면 `맞춤`이 나타나고, 누르면(또는 ⌘0) 지금 고른 방향(정면 · 옆 · 뒤)의 처음 거리로 돌아간다
      const { controls } = s3.camera
      controls.zoomToCursor = true; controls.minDistance = 250; controls.maxDistance = 40000
      controls.addEventListener('start', () => { fit3.hidden = false })
    } catch (e) { s3fail = true; console.error(e); $('#w3dCap').textContent = lines.error.sil3d }
  }
  function update3d() {
    const v = getView(); if (!s3 || !v || v.empty || !open3d) return
    wantV = v.state.current
    // 3D를 다시 계산하는 조건(app/silhouette.js keyOf)과 같은 것으로 본다: 치수 · 원단 · 몸 · 옵션이 그대로면 지금 보이는 결과가 이 버전의 결과
    const b = bodyOf(), key = JSON.stringify(v.garment.measured) + '|' + v.garment.fabric?.presetId + '|' + b?.id + '|' + JSON.stringify(v.garment.options || null)
    if (key === key3d && s3.simInfo.done) shownV = wantV
    key3d = key
    s3.update({ garment: v.garment, origin: null, body: b })
    s3.showOrigin(false)
    applyHl()
    simUi(s3.simInfo)
  }
  // 계산 중 % 막대(1초 뒤부터, controls 1-4) + 지금 보이는 3D가 어느 버전 결과인지. 2D 조작은 막지 않는다(계산은 워커)
  function simUi(ev) {
    const cap = $('#w3dCap'), prog = $('#w3dProg'), bar = $('#w3dBar'); if (!cap || !s3) return
    const running = (ev.phase === 'place' || ev.phase === 'sew' || ev.phase === 'settle') && !ev.done
    if (running && !simT0) { simT0 = performance.now(); setTimeout(() => s3 && simUi(s3.simInfo), 1020) }
    if (!running) simT0 = 0
    if (ev.finished) { shownV = wantV; onSim?.(s3.simInfo.doneMsg) }   // 화면 2: 끝난 3D 봉제 결과 → 검증 화면의 toile 판정 입력
    const quiet = pane.classList.contains('tr-replay')   // 12/6 UX: 부자재만 바뀐 캐시 재생 — 지금 3D를 그대로 두고(어둡게 · '이전 결과' 없이) 부자재 줄의 작은 대기 표시만
    const stale = running && !!ev.stale && !quiet
    if (ev.finished || ev.phase === 'failed') pane.classList.remove('tr-replay')
    pane.classList.toggle('stale', stale)
    if (ev.phase === 'failed') { cap.textContent = '시뮬레이션이 멈췄어요.'; prog.hidden = true; return }
    const ph = ev.phase === 'sew' || ev.phase === 'settle' ? ev.phase : 'place', W = [1, 2, 2], cur = ['place', 'sew', 'settle'].indexOf(ph)
    const pct = Math.round(((W.slice(0, cur).reduce((a, x) => a + x, 0) + W[cur] * (ph === 'place' ? 1 : ev.progress || 0)) / 5) * 100)
    const late = running && !quiet && performance.now() - simT0 >= 1000
    prog.hidden = !late
    if (late) { bar.firstElementChild.style.width = pct + '%'; bar.setAttribute('aria-valuenow', String(pct)); bar.setAttribute('aria-valuetext', `봉제 시뮬 ${pct}%`); $('#w3dPct').textContent = `v${wantV} 계산 중 ${pct}%` }
    cap.innerHTML = running && quiet && shownV ? `<b>v${shownV}</b>`
      : running
      ? (stale ? `<b>이전 결과${shownV ? ` v${shownV}` : ''}</b>` : `<b>v${wantV}</b> 빠른 미리보기`)   // 첫 계산: 끝날 때까지 단면 + 여유 미리보기(실루엣 화면의 `빠름`과 같은 것)
      : ev.done || ev.phase === 'done' ? `<b>v${shownV ?? wantV}</b> ${ev.settled === false ? '정착 판정 못 함' : '정착'} ${(ev.settleSec ?? ev.simTime ?? 0).toFixed(1)}초` : ''   // P3c: 판정 없이 끝난 결과를 '정착'이라 하지 않는다
  }
  function applyHl() {
    const on = hlKey && SEAM_3D[hlKey]
    s3?.highlightSeams(on ? SEAM_3D[hlKey] : null)
    const lg = $('#w3dLegend'); if (lg) lg.hidden = !on
  }
  $('#w3dFold')?.addEventListener('click', (e) => { open3d = false; layout3d(true); if (e.detail === 0) $('#w3dOpen').focus({ preventScroll: true }) })   // 키보드로 눌렀을 때만 포커스를 짝 버튼으로 옮긴다
  $('#w3dOpen')?.addEventListener('click', async (e) => { open3d = true; layout3d(true); if (e.detail === 0) $('#w3dFold').focus({ preventScroll: true }); await ensure3d(); requestAnimationFrame(() => { s3?.resize(); update3d() }) })
  // 12/6 UX: 3D 맞춤 — 처음엔 숨김(기본 화면 그대로), 돌리거나 확대하면 나타남
  const fit3 = document.createElement('button'); fit3.type = 'button'; fit3.className = 'tlink w3d-fit'; fit3.id = 'w3dFit'; fit3.hidden = true; fit3.textContent = '맞춤'; fit3.dataset.tip = keyLabel('처음 보던 거리 · 방향으로(⌘0)')
  pane.appendChild(fit3)
  const view3 = () => $('#w3dViews .sel')?.dataset.v || 'front'
  const fit3d = () => { s3?.setView(view3()); fit3.hidden = true }
  fit3.addEventListener('click', fit3d)
  registerPane({ el: pane, active: () => document.body.dataset.tab === 'work' && !!s3 && !pane.hidden, zoom: (k, x, y) => orbitZoom(s3?.canvas, k, x, y), fit: fit3d })
  $('#w3dViews')?.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; s3?.setView(b.dataset.v); fit3.hidden = true; for (const x of $('#w3dViews').children) { x.classList.toggle('sel', x === b); x.setAttribute('aria-checked', String(x === b)) } })

  // ================= N1 "왜": 원형 점선 자리에서 내 패턴 선으로 움직이는 선(700ms, blur 없음) + 3D 그 솔기 빨강 =================
  let whyRun = null
  const resample = (pts, n) => {
    const L = [0]; for (let i = 1; i < pts.length; i++) L.push(L[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]))
    const T = L[L.length - 1] || 1, out = []
    for (let k = 0, i = 1; k < n; k++) { const t = (k / (n - 1)) * T; while (i < L.length - 1 && L[i] < t) i++; const u = (t - L[i - 1]) / (L[i] - L[i - 1] || 1); out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u]) }
    return out
  }
  function stopWhy() { if (!whyRun) return; cancelAnimationFrame(whyRun.raf); whyRun.path.remove(); whyRun.hid.forEach((p) => (p.style.opacity = '')); whyRun = null }
  /** 차이 행을 골랐을 때. 돌려주는 값 = 선이 움직이는 시간(ms, 움직임이 없으면 0) */
  function why(card) {
    stopWhy()
    hlKey = card?.changed ? card.key : null
    applyHl()
    const v = getView(), svg = canvasEl.querySelector('svg')
    if (!card?.changed || !svg || !v?.block || reduced()) return 0
    const segs = [], seen = new Set()
    for (const df of v.diffs || []) {
      if (df.card !== card.id || !df.edge || seen.has(df.edge)) continue
      seen.add(df.edge)
      const cp = v.garment.pieces.find((p) => p.id === df.pieceId), bp = v.block.pieces.find((p) => p.id === df.pieceId), l = v.garment.layout?.[df.pieceId]
      if (!cp || !bp || !l) continue
      const a = sampleEdges(bp, 3).find((s) => s.edge.id === df.edge)?.pts, b = sampleEdges(cp, 3).find((s) => s.edge.id === df.edge)?.pts
      if (a?.length > 1 && b?.length > 1) segs.push({ a: resample(a, WHY.pts), b: resample(b, WHY.pts), dx: l.dx, dy: l.dy })
    }
    if (!segs.length) return 0
    const path = svgEl('path', { class: 'whyline', fill: 'none', 'stroke-width': '3.4', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
    const hid = [...svg.querySelectorAll(`path[data-card="${card.id}"]`)]
    hid.forEach((p) => (p.style.opacity = '0'))
    svg.appendChild(path)
    const t0 = performance.now(), run = (whyRun = { path, hid, raf: 0 }), ft = []
    let last = t0
    const ease = (t) => 1 - Math.pow(1 - t, 3)   // 표준 감속
    const frame = (now) => {
      if (whyRun !== run) return
      ft.push(+(now - last).toFixed(1)); last = now
      const t = Math.min(1, (now - t0) / WHY.dur), e = ease(t)
      path.setAttribute('d', segs.map((s) => 'M' + s.a.map((p, i) => `${(p[0] + (s.b[i][0] - p[0]) * e + s.dx).toFixed(1)} ${(p[1] + (s.b[i][1] - p[1]) * e + s.dy).toFixed(1)}`).join('L')).join(''))
      if (t < 1) run.raf = requestAnimationFrame(frame)
      else { stats.why.push({ frames: ft.length, ms: Math.round(now - t0), maxFrameMs: Math.max(...ft.slice(1), 0) }); stopWhy() }
    }
    frame(t0)
    return WHY.dur
  }

  layout3d()
  return {
    /** 작업실을 다시 그린 뒤(app.js renderWork). preview = 스테퍼 미리보기 중(핸들 자리가 확정 패턴과 달라 숨긴다) */
    refresh({ preview = false } = {}) {
      hidden = preview
      if (preview) { layer.toggleAttribute('hidden', true); return }
      if (document.body.dataset.tab !== 'work') { unseen = true; return }   // 다른 화면에 있을 때는 서버를 부르지 않고(검증 보고서는 체형 스윕까지 돈다) 작업실에 들어올 때 한 번에
      unseen = false
      if (!drag) loadHandles()   // 끄는 중에 다른 곳(대화 · SSE)에서 상태가 바뀌어도 잡고 있는 핸들은 그대로 둔다
      loadVerify(); update3d()
    },
    /** 작업실 탭에 들어올 때 */
    async enter() { layout3d(); if (unseen) { unseen = false; if (!hidden && !drag) loadHandles(); loadVerify() } await ensure3d(); requestAnimationFrame(() => { s3?.resize(); update3d(); sync(); maybeFocus() }) },
    sync, why, stopWhy, cancel: () => cancelDrag('esc'), dragOnce, focusHandle,
    setVerify: (rep) => { lastReport = rep; if (!drag) showVerify(rep, false) },
    get dragging() { return !!drag }, get busy() { return busy },
    get stats() { return stats }, get handles() { return groups },
    /** N4 시험용 읽기: 지금 붙어 있는 자리(한계에서 멈춰 안 보이면 null) · 핸들 묶음의 후보 */
    get snap() { const D = drag; return D?.snap && !D.held ? { ...D.snap, want: D.want } : null }, get dragInfo() { const D = drag; return D ? { mode: D.mode, axis: D.h?.axis || null, d: D.d, want: D.want, held: !!D.held, limit: D.limit ? { dir: D.limit.dir, mm: D.limit.mm } : null, at: D.at } : null }, snapCands: (key) => { const g = groups.find((x) => x.key === key); return g ? snapCands(g) : [] }, get sil() { return s3 }, get open3d() { return open3d },
    get shown3d() { return { shownV, wantV, stale: pane.classList.contains('stale') } },
  }
}

// ================= 12/6 B 부자재 끌어다 놓기(스위치 ?trims=1, 기본 꺼짐) =================
// 작업대 왼쪽 팔레트 → 2D 패턴 조각 위로 끌어 놓기(또는 누르고 → 조각을 눌러 놓기). 놓인 부자재는 끌어 옮기기 · 팔레트로 되돌려 떼기 · Delete로 떼기 · ⌘Z(앱 전역 되돌리기).
// 무엇이 어디에 어떻게 붙는지 · 놓을 수 없는 이유 · 부자재 표는 전부 엔진(engine/parts/drop.mjs · edit.mjs strict · bom()) 응답 그대로. 화면은 놓은 점(조각 좌표 mm)만 보낸다.
// 끄는 동안: 실제 크기(mm) 외곽선 + 놓일 조각 외곽 빛 선(굵은 옅은 선 위 가는 선, blur 없음). 거부 = 그 자리 외곽선 빨강 한 번.
export const TRIMS_ON = (() => { try { return new URLSearchParams(location.search).get('trims') !== '0' } catch { return true } })()
const TR = { replayMs: 1000, hitMm: 20, moveMinPx: 4, rejectMs: 900, grabPx: 12, springMs: 380, labelPadPx: 6, minShowPx: 80 }   // 조각 밖 허용(시접 구역까지 엔진에 보내 이유를 받는다) · 끌기 시작 거리 · 거부 표시
const TR_ICON = {
  button: '<circle cx="12" cy="12" r="R"/><circle cx="10.6" cy="10.6" r=".9"/><circle cx="13.4" cy="10.6" r=".9"/><circle cx="10.6" cy="13.4" r=".9"/><circle cx="13.4" cy="13.4" r=".9"/>',
  labelMain: '<rect x="3.5" y="8" width="17" height="8"/><path d="M7 12h10"/>',
  labelCare: '<rect x="8" y="3.5" width="8" height="17"/><path d="M10.5 8h3M10.5 11h3M10.5 14h3"/>',
  labelSize: '<rect x="7" y="7.5" width="10" height="9"/><path d="M10 12h4"/>',
  neckTape: '<path d="M3 7c3 6 15 6 18 0"/><path d="M3 10.5c3 6 15 6 18 0"/>',
  fusing: '<rect x="6" y="6" width="12" height="12" stroke-dasharray="2 2"/>',
  patchPocket: '<path d="M6 5h12v10.500a3.500 3.500 0 0 1-3.500 3.500h-5A3.500 3.500 0 0 1 6 15.500z"/><path d="M6 8h12"/>',
  pocketFlap: '<path d="M5 7h14v6l-7 5-7-5z"/><circle cx="12" cy="13.500" r="1"/>',
  rivet: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2.500"/>',
}
// 팔레트 묶음(여백으로 나눔 — 묶음 이름은 화면에 쓰지 않고 aria-label로만). [종류, params, 이름(레일에 그대로 — 줄임말 없음), 풀이(처음 나오는 용어 · 오른쪽 말풍선 한 줄), 아이콘]
const TR_GROUPS = [
  ['단추', [['button', { ligne: 14 }, '단추 14L', '지름 8.9mm · 커프·포켓용 (L = 단추 호수)', 'button'], ['button', { ligne: 18 }, '단추 18L', '지름 11.4mm · 덧단 위에 놓으면 단추 줄', 'button'], ['button', { ligne: 24 }, '단추 24L', '지름 15.2mm · 겉옷용', 'button']]],
  ['라벨', [['label', { kind: 'main' }, '메인 라벨', '브랜드 라벨 · 뒷목 중심 아래', 'labelMain'], ['label', { kind: 'size' }, '사이즈 라벨', '메인 라벨 아래', 'labelSize'], ['label', { kind: 'care' }, '케어 라벨', '세탁 표시 · 옆솔기에 물려 박음', 'labelCare']]],
  ['테이프', [['neckTape', {}, '넥 테이프', '뒷목 솔기를 덮는 띠 · 뒷목에 놓기', 'neckTape'], ['fusing', {}, '심지', '안쪽에 붙이는 보강 조각(접착심지)', 'fusing']]],
  ['포켓', [['patchPocket', {}, '패치 포켓', '몸판 위에 덧대는 포켓', 'patchPocket'], ['pocketFlap', {}, '포켓 플랩', '포켓 덮개 · 포켓 위에 놓기', 'pocketFlap'], ['rivet', {}, '리벳', '포켓 모서리 금속 징 · 포켓 위에 놓기', 'rivet']]],
]
// 제자리가 정해진 부자재 → 그 조각(3D를 편 좁은 2D 칸은 한 조각만 보인다 → 끌기 시작할 때 그 조각을 대신 펴 준다)
const TR_HOME = { 'label:main': ['yoke', 'back'], 'label:size': ['yoke', 'back'], neckTape: ['yoke', 'back'] }   // 케어 라벨은 앞 · 뒤 어느 옆솔기든 되므로 지금 보는 조각 그대로
const LIGNE_MM = 0.635   // [D01-S18] 미리보기 크기만(놓인 뒤 크기는 엔진 값)

export function createTrims({ post, guide, toast, getView, reload, undo, sil }) {
  const $ = (s) => document.querySelector(s)
  const box = $('#w2d'), canvasEl = $('#canvas')
  if (!box || !canvasEl) return null
  document.body.classList.add('trims')
  const pal = document.createElement('aside')
  pal.className = 'tr-pal'; pal.id = 'trPal'; pal.setAttribute('aria-label', '부자재 팔레트')
  // P4a 3: 팔레트는 작업실 아이콘 레일(#wRail)에 — 도면 칸 안 76px 띠를 비워 패턴 칸이 넓어진다. 레일이 없으면 예전처럼 2D 칸 왼쪽
  const rail = $('#wRail'); if (rail) rail.appendChild(pal); else { box.classList.add('trims-on'); box.prepend(pal) }
  const tip = document.createElement('div'); tip.className = 'tr-tip'; tip.hidden = true; box.appendChild(tip)
  // 왼쪽 열(조각 목록 아래): 이유 한 줄 · 고른 부자재 · 부자재 표. 디테일 카드 자리(스위치 켜면 숨김)
  const side = document.createElement('section'); side.className = 'tr-side'; side.id = 'trSide'; side.setAttribute('aria-label', '부자재 표')
  const det0 = $('#details'); if (det0) det0.after(side); else $('#screen-work .lp')?.appendChild(side)
  // 3D 칸 한 줄: 놓은 부자재가 3D에 보이는지(보임 · 안쪽이라 안 보임 · 다음 계산 때 · 티는 아직)
  const note3 = document.createElement('p'); note3.className = 'tr-3d'; note3.id = 'tr3d'; note3.hidden = true; note3.setAttribute('aria-live', 'polite'); $('#w3d')?.appendChild(note3)
  let defs = null, seq = 0, sel = null, armed = null, drag = null, busy = false, msg = null, flash = null
  const stats = { adds: 0, moves: 0, removes: 0, rejects: 0, clicks: 0 }
  const cur = () => { const v = getView(); return v && !v.empty ? v : null }
  const svgOf = () => canvasEl.querySelector('svg')
  const toSvg = (cx, cy) => { const s = svgOf(), m = s?.getScreenCTM(); if (!m) return null; const p = s.createSVGPoint(); p.x = cx; p.y = cy; const q = p.matrixTransform(m.inverse()); return [q.x, q.y] }

  // ---- 조각 다각형(도면 좌표 = 조각 좌표 + layout) ----
  let polyCache = { g: null, list: [] }
  function polys() {
    const g = cur()?.garment
    if (!g) return []
    if (polyCache.g === g) return polyCache.list
    const list = []
    for (const pc of g.pieces) {
      const l = g.layout?.[pc.id]; if (!l || l.hidden) continue
      const poly = []; sampleEdges(pc, 3).forEach(({ pts }) => pts.forEach((p, i) => { if (!(i === 0 && poly.length)) poly.push(p) }))
      list.push({ id: pc.id, name: pc.name || pc.id, poly, l })
    }
    polyCache = { g, list }; return list
  }
  const inPoly = (p, poly) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c } return c }
  const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }
  const edgeD = (p, poly) => { let m = Infinity; for (let i = 0; i < poly.length; i++) m = Math.min(m, segD(p, poly[i], poly[(i + 1) % poly.length])); return m }
  /** 도면 점 → { piece, name, x, y(조각 좌표 mm) } | null. 안이면 그 조각, 아니면 TR.hitMm 안의 가장 가까운 조각(시접 구역 → 엔진이 이유를 말한다) */
  function hit(sp) {
    let best = null
    for (const q of polys()) {
      const lp = [sp[0] - q.l.dx, sp[1] - q.l.dy]
      if (inPoly(lp, q.poly)) return { piece: q.id, name: q.name, x: lp[0], y: lp[1], q, inside: true }
      const d = edgeD(lp, q.poly)
      if (d <= TR.hitMm && (!best || d < best.d)) best = { piece: q.id, name: q.name, x: lp[0], y: lp[1], q, d, inside: false }
    }
    return best
  }

  // ---- 서버 ----
  async function refresh() {
    const my = ++seq
    if (!cur()) { defs = null; render(); draw(); sync3d(); return }
    const r = await fetch('/api/parts/defs').then((x) => (x.ok ? x.json() : null)).catch(() => null)
    if (my !== seq) return
    defs = r?.defs ? r : null
    if (sel && !defs?.parts.some((p) => p.id === sel)) sel = null
    render(); draw(); sync3d()
  }
  async function act(req, okWord) {
    if (busy) return null
    busy = true; pal.classList.add('busy')
    const r = await post('/api/parts', { ...req, strict: true }).catch(() => null)
    busy = false; pal.classList.remove('busy'); tW = performance.now()   // 12/6 UX: 3D 재생 1초 시계는 조작이 끝난 이 순간부터
    if (!r?.ok) {
      stats.rejects++
      msg = { bad: true, text: r?.ask || '서버에 닿지 못했어요. 패턴은 그대로예요.' }
      render(); guide.say(msg.text, { state: r ? 'asking' : 'error' })
      return r
    }
    if (req.action === 'add') { stats.adds++; sel = r.id } else if (req.action === 'move') stats.moves++; else { stats.removes++; if (sel === req.id) sel = null }
    msg = { bad: false, text: `${r.label}` }
    await reload()
    toast(`v${r.v} ${String(r.label).split(' (')[0].split(' · ')[0]}`, { label: '되돌리기', run: undo })   // 토스트는 짧게(자리 · 맞춤 설명은 이력 줄 · 안내 줄에 전체가 나온다 — 긴 글자가 이력 줄을 덮지 않게)
    const warn = (r.checks || []).find((c) => c.status === 'warn')
    guide.say(warn ? warn.reason : `${okWord || ''}${r.label}.`, { state: warn ? 'asking' : 'done' })
    return r
  }

  // ---- 팔레트 ----
  const esc2 = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
  const icon = (k, prm) => { let s = TR_ICON[k] || ''; if (k === 'button') s = s.replace('r="R"', `r="${(3 + (prm.ligne - 14) * 0.45).toFixed(1)}"`); return `<svg viewBox="0 0 24 24" aria-hidden="true">${s}</svg>` }
  const shortSpec = (b) => String(b.spec).split(/ \[|, | · | \+ |\. |\(/)[0]   // 표 한 줄에는 크기만(전체 규격 · 근거는 작업지시서 BOM · 행 title)
  let msgT = 0
  function render() {
    if (msg?.bad) { clearTimeout(msgT); msgT = setTimeout(() => { if (msg?.bad) { msg = null; render() } }, 5000) }   // 안내(놓을 수 없음)는 5초 뒤 사라진다(⌘Z·다른 조작 뒤에도 남던 것)
    const v = cur()
    pal.hidden = side.hidden = !v
    if (!v) return
    const placed = defs?.parts || [], bom = defs?.bom || []
    const nQty = bom.reduce((t, b) => t + b.qty, 0)
    const palKey = armed?.key || ''
    if (pal.dataset.k !== palKey || !pal.firstChild) { pal.dataset.k = palKey; renderPal() }   // 레일은 고른 항목이 바뀔 때만 다시 그린다(끄는 중 요소가 바뀌지 않게)
    const sp = sel && placed.find((p) => p.id === sel)
    // 한 줄 안내: 고른 것이 있으면 놓는 법, 아무것도 안 놓았으면 쓰는 법(놓은 뒤에는 표가 그 자리)
    const how = armed ? `<b>${esc2(armed.name)}</b> — 패턴에서 놓을 자리를 누르세요. Esc 취소` : !placed.length ? '가운데 왼쪽 줄에서 끌어 패턴 조각 위에 놓으세요. 눌러 고른 뒤 자리를 눌러도 돼요.' : ''
    side.innerHTML = `<h3 class="sh">부자재 표<small class="t-data" id="trN">${bom.length ? `${bom.length}종 · ${nQty}개` : '비어 있음'}</small></h3>
      ${how ? `<p class="tr-how" id="trHow">${how}</p>` : ''}
      <p class="tr-msg${msg?.bad ? ' bad' : ''}" id="trMsg" role="status" aria-live="polite">${msg?.bad ? esc2(msg.text) : ''}</p>
      ${sp && !msg?.bad ? `<p class="tr-selp" id="trSel"><span>${esc2(sp.name)}</span><button type="button" class="tlink" id="trRm">떼기 <kbd>Del</kbd></button>${sp.detail ? `<small>${esc2(sp.detail)}</small>` : ''}</p>` : ''}
      <div class="tr-bom" id="trBom">${bom.length ? `<ol>${bom.map((b) => `<li title="${esc2(b.spec)}"><span>${esc2(b.name)}</span><small>${esc2(shortSpec(b))}${b.basis === 'assumed' ? ' [가정]' : ''}</small><b class="t-data">${b.qty}</b></li>`).join('')}</ol>` : ''}</div>`
    side.querySelector('#trRm')?.addEventListener('click', () => sel && act({ action: 'remove', id: sel }))
    fitBom()
    document.querySelector('#pieceGrid .row.sel')?.scrollIntoView?.({ block: 'nearest' })   // 조각 목록이 줄어 스크롤이 생겨도 고른 조각 행은 보이게
  }
  // 크기 글자가 이름 옆 한 줄에 다 안 들어가는 행은 크기를 통째로 뺀다(말줄임 · 잘린 글자 없이). 전체 규격은 title · 작업지시서. 화면이 보일 때 · 폭이 바뀔 때 다시 잰다
  function fitBom() {
    if (!side.offsetParent) return
    side.querySelectorAll('#trBom li').forEach((li) => { const sm = li.querySelector('small'); if (!sm) return; sm.hidden = false; if (sm.offsetTop > li.firstElementChild.offsetTop + 2) sm.hidden = true })
  }
  addEventListener('resize', () => requestAnimationFrame(fitBom))
  function renderPal() {
    pal.innerHTML = `<h3 class="tr-h">부자재<small>끌어 놓기</small></h3>
      ${TR_GROUPS.map(([gname, items]) => `<div class="tr-g" role="group" aria-label="${esc2(gname)}">${items.map(([type, prm, nm, sub, ic]) => {
        const k = `${type}:${JSON.stringify(prm)}`, on = armed?.key === k
        return `<button type="button" class="tr-i${on ? ' on' : ''}" data-key="${esc2(k)}" data-type="${type}" data-params='${esc2(JSON.stringify(prm))}' data-name="${esc2(nm)}" aria-pressed="${on}" aria-label="${esc2(`${nm}: ${sub}. 끌어서 패턴 조각 위에 놓기`)}" data-tip="${esc2(sub)}">${icon(ic, prm)}<span class="tr-nm">${esc2(nm)}</span></button>`
      }).join('')}</div>`).join('')}`
    pal.querySelectorAll('.tr-i').forEach((b) => {
      b.addEventListener('pointerdown', (e) => startNew(e, b))
      b.addEventListener('click', (e) => { if (e.detail === 0) arm(itemOf(b)) })   // 키보드(Enter · Space): 고르기 → 패턴에서 자리 누르기
    })
  }
  function arm(it) { armed = armed?.key === it.key ? null : it; msg = null; render(); box.classList.toggle('tr-armed', !!armed); if (armed) showHome(armed); if (armed) guide.say(`${armed.name}: 놓을 자리를 패턴 위에서 누르세요.`, { state: 'asking' }) }
  const itemOf = (b) => ({ key: b.dataset.key, type: b.dataset.type, params: JSON.parse(b.dataset.params || '{}'), name: b.dataset.name })

  // ---- 그리기(놓인 부자재 · 끄는 중 미리보기) ----
  const el = (tag, attrs) => svgEl(tag, attrs)
  const dPath = (pts, l, close = true) => 'M' + pts.map((q) => `${(q[0] + l.dx).toFixed(1)} ${(q[1] + l.dy).toFixed(1)}`).join('L') + (close ? 'Z' : '')
  function draw() {
    const svg = svgOf(); if (!svg) return
    svg.querySelector('.tr-layer')?.remove()
    const g = cur()?.garment
    fitBom()
    if (!g || !defs || document.body.dataset.tab !== 'work') { avoidLabels(); return }
    const L = el('g', { class: 'tr-layer' }), k = svg.getScreenCTM()?.a || 1   // px/mm
    for (const p of defs.parts) {
      const l = g.layout?.[p.host]; if (!l || l.hidden || !p.fps) continue
      const grp = el('g', { class: `tr-p t-${p.type}${p.id === sel ? ' on' : ''}${drag?.id === p.id ? ' lift' : ''}`, 'data-id': p.id, tabindex: '0', role: 'button', 'aria-label': `${p.name}: ${p.detail || ''}. 끌어 옮기기, Delete로 떼기` })
      for (const f of p.fps) grp.appendChild(el('path', { d: dPath(f, l), class: 'tr-shape' }))
      // 잡는 영역: 작은 부자재(단추 1~3px)도 화면에서 지름 24px 이상으로 잡히게(보이지 않는 원)
      for (const f of p.fps) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; f.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) })
        const r = Math.max(TR.grabPx / k, Math.min(x1 - x0, y1 - y0) / 2); if (Math.max(x1 - x0, y1 - y0) * k < 2 * TR.grabPx) grp.appendChild(el('circle', { cx: ((x0 + x1) / 2 + l.dx).toFixed(1), cy: ((y0 + y1) / 2 + l.dy).toFixed(1), r: r.toFixed(1), class: 'tr-hit' })) }
      grp.addEventListener('pointerdown', (e) => startMove(e, p))
      grp.addEventListener('keydown', (e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); act({ action: 'remove', id: p.id }) } })
      grp.addEventListener('focus', () => { if (sel !== p.id) { sel = p.id; render(); markSel() } })
      L.appendChild(grp)
    }
    svg.appendChild(L)
    if (drag?.ghost) svg.appendChild(drag.ghost)
    if (flash) svg.appendChild(flash)
    avoidLabels()
  }

  // ---- 조각 이름 글자 피하기: 놓인 부자재가 조각 이름 · 재단 메모 · 결 화살표와 겹치면 그 글자 묶음을 같은 조각 안 가장 가까운 빈자리로 옮긴다(도면 엔진 출력은 그대로, 화면 transform만) ----
  function avoidLabels() {
    const svg = svgOf(); if (!svg) return
    svg.querySelectorAll('[data-tr-shift]').forEach((n) => { n.removeAttribute('transform'); n.removeAttribute('data-tr-shift') })
    const g = cur()?.garment
    if (!g || !defs?.parts.length || document.body.dataset.tab !== 'work') return
    const k = svg.getScreenCTM()?.a || 1, pad = TR.labelPadPx / k
    const rects = new Map()   // 조각 id → 부자재 사각형들(도면 좌표, 여유 포함)
    for (const p of defs.parts) {
      const l = g.layout?.[p.host]; if (!l || l.hidden || !p.fps) continue
      for (const f of p.fps) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; f.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) })
        if (!rects.has(p.host)) rects.set(p.host, []); rects.get(p.host).push([x0 + l.dx - pad, y0 + l.dy - pad, x1 + l.dx + pad, y1 + l.dy + pad]) }
    }
    if (!rects.size) return
    const bx = (n) => { try { const b = n.getBBox(); return b.width > 0 && b.height > 0 ? [b.x, b.y, b.x + b.width, b.y + b.height] : null } catch { return null } }
    const cut = (A, B) => A[0] < B[2] && B[0] < A[2] && A[1] < B[3] && B[1] < A[3]
    const uni = (A, B) => (!B ? A : [Math.min(A[0], B[0]), Math.min(A[1], B[1]), Math.max(A[2], B[2]), Math.max(A[3], B[3])])
    const off = (R, dx, dy) => [R[0] + dx, R[1] + dy, R[2] + dx, R[3] + dy]
    for (const name of svg.querySelectorAll('text.t-name')) {
      const nb = bx(name); if (!nb) continue
      const c = [(nb[0] + nb[2]) / 2, (nb[1] + nb[3]) / 2], q = polys().find((x) => inPoly([c[0] - x.l.dx, c[1] - x.l.dy], x.poly)), rs = q && rects.get(q.id)
      if (!rs) continue
      const sub = name.nextElementSibling?.classList?.contains('t-sub') ? name.nextElementSibling : null
      const an = (sub || name).nextElementSibling, arrow = an?.tagName === 'path' && /^M[-\d.]+ [-\d.]+V/.test(an.getAttribute('d') || '') ? an : null
      // 재단 메모는 확대 배율에 따라 숨는다 → 숨어 있어도 자리는 잡아 둔다(글자 수 × 글자 크기 어림)
      let sb = sub && bx(sub)
      if (sub && !sb) { const x = +sub.getAttribute('x'), y = +sub.getAttribute('y'), w = sub.textContent.length * 12; sb = [x - w / 2, y - 15, x + w / 2, y + 5] }
      const T = uni(nb, sb), ab = arrow && bx(arrow), A = ab && [ab[0] - 2, ab[1], ab[2] + 2, ab[3]]
      const Tp = [T[0] - pad / 2, T[1] - pad / 2, T[2] + pad / 2, T[3] + pad / 2]
      const hitT = (R) => rs.some((r) => cut(R, r))
      if (!hitT(Tp) && !(A && hitT(A))) continue
      const inside = (R) => { for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) if (!inPoly([R[0] + ((R[2] - R[0]) * i) / 4 - q.l.dx, R[1] + ((R[3] - R[1]) * j) / 4 - q.l.dy], q.poly)) return false; return true }
      const cand = []; for (let dx = -200; dx <= 200; dx += 10) for (let dy = -400; dy <= 400; dy += 10) if (dx || dy) cand.push([dx, dy, Math.hypot(dx * 1.5, dy)])   // 위아래 먼저
      cand.sort((a, b) => a[2] - b[2])
      let best = cand.find(([dx, dy]) => { const t = off(Tp, dx, dy); return !hitT(t) && inside(t) && (!A || (!hitT(off(A, dx, dy)) && inside(off(A, dx, dy)))) }), all = true
      if (!best && hitT(Tp)) { all = false; best = cand.find(([dx, dy]) => { const t = off(Tp, dx, dy); return !hitT(t) && inside(t) && !(A && cut(t, A)) }) }   // 화살표까지는 못 옮기면 글자만
      if (!best) continue
      for (const n of [name, sub, all ? arrow : null]) if (n) { n.setAttribute('transform', `translate(${best[0]} ${best[1]})`); n.setAttribute('data-tr-shift', '1') }
    }
    // 골선 같은 작은 도면 글자(t-cap): 선을 따라 위아래로만 비킨다
    for (const cap of svg.querySelectorAll('text.t-cap')) {
      const cb = bx(cap); if (!cb) continue
      const c = [(cb[0] + cb[2]) / 2, (cb[1] + cb[3]) / 2], q = polys().find((x) => inPoly([c[0] - x.l.dx, c[1] - x.l.dy], x.poly)), rs = q && rects.get(q.id)
      if (!rs || !rs.some((r) => cut(cb, r))) continue
      const ok = (R) => !rs.some((r) => cut(R, r)) && [[R[0], R[1]], [R[2], R[1]], [R[0], R[3]], [R[2], R[3]]].every((pt) => inPoly([pt[0] - q.l.dx, pt[1] - q.l.dy], q.poly))
      let dy = null; for (let n = 1; n <= 60 && dy == null; n++) for (const d of [n * 5, -n * 5]) if (dy == null && ok(off(cb, 0, d))) dy = d
      if (dy != null) { cap.setAttribute('transform', `translate(0 ${dy})`); cap.setAttribute('data-tr-shift', '1') }
    }
  }
  // 확대 배율이 바뀌면 잡는 영역(px 기준) · 글자 피하기를 다시 맞춘다(이동만 하면 도면 좌표가 그대로라 다시 그리지 않는다). 놓인 것을 끄는 중엔 그 요소가 포인터를 쥐고 있어 건드리지 않는다
  let vbT = 0, vbK = 0
  new MutationObserver(() => {
    const k = svgOf()?.getScreenCTM()?.a || 0
    if (!k || Math.abs(k - vbK) < vbK * 1e-4) return
    vbK = k; clearTimeout(vbT); vbT = setTimeout(() => { if (drag?.kind !== 'move') draw() }, 120)
  }).observe(canvasEl, { subtree: true, attributes: true, attributeFilter: ['viewBox'] })

  // ---- 3D 칸: 놓은 부자재를 3D에도(셔츠 = 그리는 층 app/sim-trim.js가 garment.partsTrim을 읽는다 · 3D는 치수가 바뀔 때만 다시 만들어져 부자재만 바뀌면 옛 그림이 남는다) ----
  // 미리 계산한 결과(캐시 재생, 1초 안팎)면 바로 다시 재생해 반영. 실제 계산(수십 초)이면 다시 돌리지 않고 한 줄로 알리고 `지금 계산`을 준다. 티는 그리는 층이 없어 안 보인다고 말한다
  let sig3, run3 = null, t3 = 0, sigW, tW = 0, replay3 = false
  const trim3dOn = () => { try { if (window.__trim3d === false) return false; if (window.__trim3d === true) return true; return new URLSearchParams(location.search).get('trim3d') !== '0' } catch { return true } } // 12/14 T1 스위치(app/sim-view.js와 같은 규칙)
  function sync3d() {
    clearTimeout(t3)
    const v = cur(), w3 = $('#w3d'), n = defs?.parts.length || 0
    const say = (html) => { if (note3.dataset.h !== html) { note3.dataset.h = html; note3.innerHTML = html; note3.querySelector('button')?.addEventListener('click', () => { const s = sil?.(); if (s) { sig3 = JSON.stringify(cur()?.garment.partsTrim || null); s.restartSim(); t3 = setTimeout(sync3d, 400) } }) } note3.hidden = !html }
    if (!v || !defs || !w3 || w3.hidden) { say(''); return }
    const g = v.garment, pt = g.partsTrim || null, sig = JSON.stringify(pt)
    if (trim3dOn()) { // 12/14 T1: 부자재는 시뮬을 다시 돌리지 않고 3D 층으로 바로 얹는다(app/silhouette.js syncParts · 티 포함) → 재생 · 대기 표시 없음
      if (replay3) { replay3 = false; w3.classList.remove('tr-replay') }
      const t3d = g.partsTrim3d, ids = new Set([...(t3d?.items || []).filter((x) => x.side !== 'in'), ...(t3d?.discs || [])].map((x) => x.partId)), vis = defs.parts.filter((p) => ids.has(p.id) || (p.type === 'buttons' && g.sim)).length // 라벨(안쪽 면) · 심지 · 넥 테이프는 겉에서 안 보임
      say(!n ? '' : vis ? `3D에 부자재 ${vis}개${n - vis ? ` · 안쪽 ${n - vis}개는 겉에서 안 보여요` : ''}` : `놓은 부자재 ${n}개는 옷 안쪽이라 3D 겉에서는 안 보여요`); return
    }
    if (!g.sim) { say(n ? '티 3D에는 부자재가 아직 안 보여요. 도면과 부자재 표에는 들어갔어요.' : ''); return }
    const s3 = sil?.(), inf = s3?.simInfo
    if (!s3 || !inf?.done) { if (replay3) say(`<span class="tr-wait" aria-hidden="true"></span>3D에 부자재를 반영하는 중`); if (n || sig3 !== undefined) t3 = setTimeout(sync3d, 400); return }   // 3D 준비 · 계산 중: 끝나면 다시 본다
    if (replay3) { replay3 = false; w3.classList.remove('tr-replay') }
    if (run3 !== inf.id) { // 새로 끝난 계산 = 시작할 때의 옷(부자재 포함)으로 그려졌다. 그린 개수가 지금과 다르면(계산 도중에 놓은 경우) 아직 옛 그림
      run3 = inf.id
      const st = s3.simTrim?.stats?.parts, same = st && st.paths === (pt?.paths.length || 0) && st.discs === (pt?.discs.length || 0)
      sig3 = same ? sig : 'stale'
    }
    if (sig3 !== sig) {
      // 12/6 UX(사용자 결정): 놓을 때마다 바로 다시 재생하지 않는다 — 마지막 놓기 · 옮기기 · 떼기(⌘Z 포함) 뒤 1초 동안 더 만지지 않으면 한 번만.
      // 기다리는 동안은 3D를 어둡게 하지 않고 이 줄에 작은 대기 표시만. 끄는 중 · 눌러 놓기 대기 중이면 시계를 다시 잰다
      const now = performance.now()
      if (sig !== sigW) { sigW = sig; tW = now }
      if (drag || armed || busy) tW = now
      if (inf.cached) {
        const left = TR.replayMs - (now - tW)
        if (left > 0) { say(`<span class="tr-wait" aria-hidden="true"></span>3D에 부자재를 곧 반영해요`); t3 = setTimeout(sync3d, Math.min(left + 20, 500)); return }
        sig3 = sig; replay3 = true; w3.classList.add('tr-replay'); say(`<span class="tr-wait" aria-hidden="true"></span>3D에 부자재를 반영하는 중`); s3.restartSim(); t3 = setTimeout(sync3d, 400); return
      }
      say('놓은 부자재는 다음 3D 계산 때 보여요.<button type="button" class="tlink">지금 계산</button>'); return
    }
    const ids = new Set([...(pt?.paths || []), ...(pt?.discs || [])].map((x) => x.partId)), vis = defs.parts.filter((p) => ids.has(p.id) || p.type === 'buttons').length
    say(n ? `3D에 부자재 ${vis}개${n - vis ? ` · 안쪽 ${n - vis}개는 안 보여요` : ''}` : '')
  }
  $('#w3dOpen')?.addEventListener('click', () => { t3 = setTimeout(sync3d, 600) })
  $('#w3dFold')?.addEventListener('click', () => { t3 = setTimeout(sync3d, 50) })

  // ---- 다른 조각에 놓기: 3D를 편 좁은 2D 칸은 한 조각만 보인다 ----
  // ① 제자리가 정해진 부자재(라벨 · 넥 테이프)는 끌기 시작 · 고를 때 그 조각이 안 보이면 대신 펴 준다 ② 끄는 채로 왼쪽 조각 목록의 행 위에 잠깐 멈추면 그 조각을 편다(누르지 않고)
  const rowOf = (id) => document.querySelector(`#pieceGrid .row[data-piece="${id}"]`)
  function pieceShown(id) {
    const q = polys().find((x) => x.id === id), svg = svgOf(), m = svg?.getScreenCTM(); if (!q || !m) return true
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const [x, y] of q.poly) { const X = (x + q.l.dx) * m.a + m.e, Y = (y + q.l.dy) * m.d + m.f; x0 = Math.min(x0, X); y0 = Math.min(y0, Y); x1 = Math.max(x1, X); y1 = Math.max(y1, Y) }
    const r = canvasEl.getBoundingClientRect()
    return x0 >= r.left - 1 && x1 <= r.right + 1 && y0 >= r.top - 1 && y1 <= r.bottom + 1 && x1 - x0 >= TR.minShowPx
  }
  function showHome(it) {
    const g = cur()?.garment, key = it.type === 'label' ? `label:${it.params?.kind}` : it.type
    const id = (TR_HOME[key] || []).find((p) => g?.layout?.[p] && !g.layout[p].hidden)
    if (!id || pieceShown(id)) return null
    const row = rowOf(id); if (!row || row.classList.contains('sel')) return null
    row.click(); stats.homed = (stats.homed || 0) + 1
    return id
  }
  function spring(ev, D) {
    const row = document.elementFromPoint(ev.clientX, ev.clientY)?.closest?.('#pieceGrid .row[data-piece]') || null, id = row?.dataset.piece || null
    if (id === D.rowId) { if (row && D.row !== row) { D.row = row; if (D.spT) row.classList.add('tr-spring') } return !!row }   // 목록이 다시 그려져도(요소만 바뀜) 머무른 시간은 이어 센다
    clearTimeout(D.spT); D.spT = 0; D.row?.classList.remove('tr-spring'); D.row = row; D.rowId = id
    if (row && !row.classList.contains('sel')) {
      row.classList.add('tr-spring')
      D.spT = setTimeout(() => { D.spT = 0; if (drag === D && D.rowId === id) { rowOf(id)?.click(); stats.sprung = (stats.sprung || 0) + 1 } }, TR.springMs)
    }
    return !!row
  }
  const markSel = () => svgOf()?.querySelectorAll('.tr-p').forEach((n) => n.classList.toggle('on', n.dataset.id === sel))

  /** 미리보기 모양(조각 좌표, 중심 0,0) — 놓인 뒤 모양은 엔진 값 */
  function ghostShape(it, hitInfo) {
    const P = it.params || {}, g = cur()?.garment, shirt = g?.item === 'shirt'
    const rect = (w, h) => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
    const circ = (r) => Array.from({ length: 24 }, (_, i) => [r * Math.cos((i / 24) * 2 * Math.PI), r * Math.sin((i / 24) * 2 * Math.PI)])
    switch (it.type) {
      case 'button': return [circ((P.ligne * LIGNE_MM) / 2)]
      case 'label': return [P.kind === 'care' ? rect(25, 50) : P.kind === 'size' ? rect(20, 15) : rect(50, 20)]
      case 'fusing': return [rect(30, 30)]
      case 'patchPocket': { const d = defs?.defs.find((x) => x.type === 'patchPocket')?.defaults; return [rect(d?.w || (shirt ? 121 : 75), d?.h || (shirt ? 132 : 90))] }
      case 'pocketFlap': return [rect(shirt ? 121 : 75, 50)]
      case 'rivet': return [circ(4.5)]
      case 'neckTape': return []   // 넥 테이프는 놓일 조각의 목둘레 전체(조각 빛 선으로 보인다)
      default: return [rect(20, 20)]
    }
  }
  function paintGhost(sp, h, shapes) {
    const D = drag; if (!D) return
    const svg = svgOf(); if (!svg) return
    if (!D.ghost) D.ghost = el('g', { class: 'tr-ghost' })
    const G = D.ghost; G.innerHTML = ''
    if (h) { // 놓일 조각: 빛 선(옅고 굵은 선 + 가는 선)
      G.appendChild(el('path', { d: dPath(h.q.poly, h.q.l), class: 'tr-host-glow' }))
      G.appendChild(el('path', { d: dPath(h.q.poly, h.q.l), class: 'tr-host' }))
    }
    for (const s of shapes) G.appendChild(el('path', { d: 'M' + s.map((q) => `${(q[0] + sp[0]).toFixed(1)} ${(q[1] + sp[1]).toFixed(1)}`).join('L') + 'Z', class: 'tr-gs' }))
    if (!G.parentNode) svg.appendChild(G)
  }
  function showTip(e, text) {
    if (!text) { tip.hidden = true; return }
    const r = box.getBoundingClientRect()
    tip.textContent = text; tip.hidden = false
    // 조각 이름 글자를 덮지 않는 자리(포인터 오른쪽 아래 → 오른쪽 위 → 더 아래 → 더 위)
    const w = tip.offsetWidth, h = tip.offsetHeight, x = e.clientX + 14
    const labs = [...(svgOf()?.querySelectorAll('text.t-name, text.t-sub, text.t-cap') || [])].map((n) => n.getBoundingClientRect()).filter((q) => q.width > 0)
    const y = [16, -h - 12, 44, -h - 40].map((dy) => e.clientY + dy).find((yy) => !labs.some((q) => x < q.right + 4 && q.left - 4 < x + w && yy < q.bottom + 4 && q.top - 4 < yy + h)) ?? e.clientY + 16
    tip.style.transform = `translate(${Math.round(x - r.left)}px, ${Math.round(y - r.top)}px)`
  }
  function rejectFlash(sp, shapes) {
    const svg = svgOf(); if (!svg || !sp) return
    flash?.remove()
    flash = el('g', { class: 'tr-reject' })
    for (const s of shapes) flash.appendChild(el('path', { d: 'M' + s.map((q) => `${(q[0] + sp[0]).toFixed(1)} ${(q[1] + sp[1]).toFixed(1)}`).join('L') + 'Z' }))
    svg.appendChild(flash)
    const f = flash; setTimeout(() => { f.remove(); if (flash === f) flash = null }, TR.rejectMs)
  }

  // ---- 끌기: 새 부자재 ----
  function startNew(e, b) {
    if (e.button !== 0 || busy) return
    e.preventDefault()
    const it = itemOf(b)
    drag = { kind: 'new', it, x0: e.clientX, y0: e.clientY, moved: false, src: b, pid: e.pointerId }
    b.setPointerCapture(e.pointerId)
    const mv = (ev) => moveDrag(ev), up = (ev) => { b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', cc); endDrag(ev, false) }
    const cc = (ev) => { b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', cc); endDrag(ev, true) }
    b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', cc)
  }
  // ---- 끌기: 놓인 부자재 옮기기 ----
  function startMove(e, p) {
    if (e.button !== 0 || busy) return
    e.stopPropagation(); e.preventDefault()   // 캔버스 이동(팬)으로 넘어가지 않게
    const sp = toSvg(e.clientX, e.clientY); if (!sp) return
    const g = cur()?.garment, l = g.layout[p.host]
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    p.fps.forEach((f) => f.forEach(([x, y]) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }))
    const c = [(x0 + x1) / 2 + l.dx, (y0 + y1) / 2 + l.dy]
    const shapes = p.fps.map((f) => f.map(([x, y]) => [x + l.dx - c[0], y + l.dy - c[1]]))
    drag = { kind: 'move', id: p.id, p, it: { type: p.type, name: p.name }, x0: e.clientX, y0: e.clientY, moved: false, off: [c[0] - sp[0], c[1] - sp[1]], shapes, pid: e.pointerId }
    const t = e.currentTarget; t.setPointerCapture?.(e.pointerId)
    const mv = (ev) => moveDrag(ev), up = (ev) => { t.removeEventListener('pointermove', mv); t.removeEventListener('pointerup', up); t.removeEventListener('pointercancel', cc); endDrag(ev, false) }
    const cc = (ev) => { t.removeEventListener('pointermove', mv); t.removeEventListener('pointerup', up); t.removeEventListener('pointercancel', cc); endDrag(ev, true) }
    t.addEventListener('pointermove', mv); t.addEventListener('pointerup', up); t.addEventListener('pointercancel', cc)
    if (sel !== p.id) { sel = p.id; render(); markSel() }
  }
  const overPal = (ev) => { const r = pal.getBoundingClientRect(); return ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom }
  function centerOf(ev, D = drag) { const sp = toSvg(ev.clientX, ev.clientY); if (!sp || !D) return null; return D.kind === 'move' ? [sp[0] + D.off[0], sp[1] + D.off[1]] : sp }
  function moveDrag(ev) {
    const D = drag; if (!D) return
    if (!D.moved && Math.hypot(ev.clientX - D.x0, ev.clientY - D.y0) < TR.moveMinPx) return
    if (!D.moved) { D.moved = true; box.classList.add('tr-dragging'); svgOf()?.querySelector(`.tr-p[data-id="${D.id}"]`)?.classList.add('lift'); if (D.kind === 'new') showHome(D.it) }
    const onRow = spring(ev, D)
    const sp = centerOf(ev); if (!sp) return
    const h = overPal(ev) || onRow ? null : hit(sp)
    paintGhost(sp, h, D.kind === 'move' ? D.shapes : ghostShape(D.it, h))
    D.last = { sp, h }
    showTip(ev, onRow ? (D.spT ? '잠깐 멈추면 이 조각을 펴요' : '') : overPal(ev) ? (D.kind === 'move' ? '여기 놓으면 떼기' : '') : h ? `${D.it.name} → ${h.name}` : '조각 밖 · 다른 조각은 왼쪽 목록 위에서 잠깐 멈추기')
  }
  async function endDrag(ev, cancelled) {
    const D = drag; if (!D) return
    drag = null; box.classList.remove('tr-dragging'); tip.hidden = true
    clearTimeout(D.spT); D.row?.classList.remove('tr-spring')
    D.ghost?.remove()
    svgOf()?.querySelectorAll('.tr-p.lift').forEach((n) => n.classList.remove('lift'))
    if (cancelled) return
    if (!D.moved) { // 누르기만: 새 것 = 놓을 자리 누르기 모드(직접 놓기), 놓인 것 = 고르기
      stats.clicks++
      if (D.kind === 'new') arm(D.it)
      return
    }
    const sp = centerOf(ev, D)
    if (overPal(ev)) { if (D.kind === 'move') await act({ action: 'remove', id: D.id }); return }
    const h = sp && hit(sp)
    const shapes = D.kind === 'move' ? D.shapes : ghostShape(D.it, h)
    if (!h) { stats.rejects++; msg = { bad: true, text: '패턴 조각 위에 놓아 주세요. 조각 밖에는 달 곳이 없어요.' }; render(); rejectFlash(sp, shapes); return }
    const at = { piece: h.piece, x: Math.round(h.x * 10) / 10, y: Math.round(h.y * 10) / 10 }
    const r = D.kind === 'move' ? await act({ action: 'move', id: D.id, at }) : await act({ action: 'add', type: D.it.type, params: D.it.params, at })
    if (!r?.ok) rejectFlash(sp, shapes)
  }
  // 직접 놓기(눌러서 고른 뒤 패턴을 누름): 캔버스 이동보다 먼저 받는다
  canvasEl.addEventListener('pointerdown', async (e) => {
    if (!armed || e.button !== 0 || busy) return
    e.stopPropagation(); e.preventDefault()
    const sp = toSvg(e.clientX, e.clientY), h = sp && hit(sp), it = armed
    if (!h) { stats.rejects++; msg = { bad: true, text: '패턴 조각 위를 눌러 주세요.' }; render(); rejectFlash(sp, ghostShape(it, null)); return }
    armed = null; box.classList.remove('tr-armed')
    const r = await act({ action: 'add', type: it.type, params: it.params, at: { piece: h.piece, x: Math.round(h.x * 10) / 10, y: Math.round(h.y * 10) / 10 } })
    if (!r?.ok) rejectFlash(sp, ghostShape(it, h))
  }, { capture: true })
  canvasEl.addEventListener('pointermove', (e) => {
    if (!armed) return
    const sp = toSvg(e.clientX, e.clientY); if (!sp) return
    const h = hit(sp); drag = { kind: 'arm', it: armed }; paintGhost(sp, h, ghostShape(armed, h)); const G = drag.ghost; drag = null
    G && (armGhost?.remove(), armGhost = G); showTip(e, h ? `${armed.name} → ${h.name}` : '조각 밖')
  })
  let armGhost = null
  canvasEl.addEventListener('pointerleave', () => { armGhost?.remove(); armGhost = null; if (!drag) tip.hidden = true })
  // P4c: 끄는 중 · 눌러 놓기 대기 취소(Esc · 끄는 중 ⌘Z). 놓기 전 상태 그대로 — 서버 요청 없음, 버전 안 생김. 들어 올린 표시(.lift)도 내려놓는다
  function cancel() {
    armed = null; box.classList.remove('tr-armed'); armGhost?.remove(); armGhost = null
    if (drag) { const D = drag; drag = null; clearTimeout(D.spT); D.row?.classList.remove('tr-spring'); D.ghost?.remove(); box.classList.remove('tr-dragging'); tip.hidden = true; svgOf()?.querySelectorAll('.tr-p.lift').forEach((n) => n.classList.remove('lift')) }
    msg = null; render()
  }
  // P4c: ⌘Z가 놓기 요청이 끝나기 전에 오면 그 요청이 버전이 된 뒤에 되돌린다(순서가 엇갈려 엉뚱한 버전으로 가지 않게)
  const whenIdle = async (ms = 5000) => { const t0 = performance.now(); while (busy && performance.now() - t0 < ms) await new Promise((r) => setTimeout(r, 40)) }
  addEventListener('keydown', (e) => {
    if (document.body.dataset.tab !== 'work' || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return
    if (e.key === 'Escape' && (armed || drag)) { cancel(); return }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel && !e.metaKey && !e.ctrlKey && !document.activeElement?.closest?.('.tr-p')) { e.preventDefault(); act({ action: 'remove', id: sel }) }
  })

  return {
    refresh, draw, render, sync3d, cancel, whenIdle,
    get dragging() { return !!drag || !!armed },
    get state() { return { v: defs?.v ?? null, n: defs?.parts.length ?? null, parts: defs?.parts || [], bom: defs?.bom || [], sel, armed: armed?.key || null, busy, msg, stats } },
    /** 시험용: 팔레트 항목 → 조각 좌표(mm)로 바로 놓기(끌기와 같은 요청) */
    drop: (type, params, at) => act({ action: 'add', type, params, at }),
    hit: (cx, cy) => { const sp = toSvg(cx, cy); return sp && hit(sp) },
  }
}
