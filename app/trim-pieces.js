// 12/14 T1 작업실 '패턴' 목록의 부자재 패턴(패치 포켓 · 플랩 · 심지 조각). 값은 서버 garment.partPieces(engine/parts/pieces.mjs partPieceList) 그대로.
//  - 몸판 패턴 행 아래에 여백으로만 나눈 묶음(선 없음) · 행 = 실제 외곽 썸네일 + 이름 + 장수(몸판 행과 같은 모양)
//  - 고르면: 도면은 그 부자재가 놓인 몸판으로 맞추고(자리 표시는 app/details.js가 그린다), 행 아래 메모에 재단 조각 그림(완성선 · 재단선 · 식서 · 노치)과 재단 정보
//  - 스위치: ?trimpieces=0 · window.__trimPieces = false → 행을 안 그린다. 같은 값을 쿠키(trimpieces)로 심어 서버 출력(DXF · PDF · SVG · 작업지시서)도 같이 끈다
// 21st 참고: Editorial service list(@ibrandify) — 작은 머리말 + 이름 + 오른쪽 옅은 값 구조만(구분선은 빼고 여백으로)
import { seamAllowanceOutline, sampleEdges } from '/engine/draft/sa.mjs'

export const trimPiecesOn = () => { try { if (window.__trimPieces === false) return false; if (window.__trimPieces === true) return true; return new URLSearchParams(location.search).get('trimpieces') !== '0' } catch { return true } }
try { document.cookie = `trimpieces=${trimPiecesOn() ? '1' : '0'}; path=/; SameSite=Lax` } catch {}

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const f1 = (v) => (Math.round(v * 10) / 10).toString()
const cm = (mm) => `${Math.round(mm) / 10}`

let css = false
function injectCss() {
  if (css) return; css = true
  const st = document.createElement('style'); st.id = 'trim-pieces-css'
  st.textContent = `
#pieceGrid .tp-h { margin: 14px 0 2px; padding: 0 var(--ci, 12px); font: var(--t6-ui, 500 12px/1.4 sans-serif); letter-spacing: .02em; color: var(--c-fg2, #6b6b66); }
#pieceGrid .row.tp-row .pn { font-weight: inherit; }
.pmemo.tp-memo { gap: 6px; }
.pmemo.tp-memo svg.tp-draw { width: 100%; max-width: 150px; max-height: 120px; height: auto; display: block; color: var(--c-fg, #111); }
.pmemo.tp-memo .tp-k { display: grid; grid-template-columns: auto 1fr; column-gap: 10px; row-gap: 2px; }
.pmemo.tp-memo .tp-k dt { color: var(--c-fg2, #6b6b66); }
.pmemo.tp-memo .tp-k dd { margin: 0; color: var(--c-fg, #111); }
.pmemo.tp-memo .tp-as { color: var(--c-fg2, #6b6b66); }
`
  document.head.appendChild(st)
}

/** 썸네일(몸판 행과 같은 모양: 실제 외곽) */
function thumb(p) {
  const o = p.outline; if (!o?.length) return ''
  const xs = o.map((q) => q.x), ys = o.map((q) => q.y), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, pad = Math.max(w, h) * 0.08
  return `<svg class="ic pth" viewBox="${f1(x0 - pad)} ${f1(y0 - pad)} ${f1(w + 2 * pad)} ${f1(h + 2 * pad)}" aria-hidden="true"><path d="M${o.map((q) => `${f1(q.x)} ${f1(q.y)}`).join('L')}Z" vector-effect="non-scaling-stroke"/></svg>`
}
/** 재단 조각 그림: 재단선(실선) · 완성선(점선) · 식서 화살표 · 노치 · 단춧구멍 */
export function pieceDrawing(p) {
  const pc = { outline: p.outline, edges: p.edges, seamAllowance: p.seamAllowance }
  const cut = (p.seamAllowance?.default || 0) > 0 ? seamAllowanceOutline(pc) : p.outline.map((q) => [q.x, q.y])
  const seam = []; for (const { pts } of sampleEdges(pc, 2)) for (const q of pts) seam.push(q)
  const xs = cut.map((q) => q[0]), ys = cut.map((q) => q[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, pad = 6
  const d = (P, z) => 'M' + P.map(([x, y]) => `${f1(x)} ${f1(y)}`).join('L') + (z ? 'Z' : '')
  const cx = x0 + w / 2, g0 = y0 + h * 0.24, g1 = y0 + h * 0.76, a = Math.min(4, w * 0.06)
  const notch = []
  const seg = new Map(sampleEdges(pc, 1).map((s) => [s.edge.id, s.pts]))
  for (const e of p.edges) for (const n of e.notches || []) {
    const P = seg.get(e.id); if (!P) continue
    let acc = 0, at = null
    for (let i = 1; i < P.length && !at; i++) { const l = Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]); if (acc + l >= n.atMm - 1e-6 && l > 0) { const t = Math.max(0, (n.atMm - acc) / l), tx = (P[i][0] - P[i - 1][0]) / l, ty = (P[i][1] - P[i - 1][1]) / l; at = [P[i - 1][0] + tx * l * t, P[i - 1][1] + ty * l * t, ty, -tx] } acc += l }
    if (at) notch.push(`M${f1(at[0])} ${f1(at[1])}l${f1(at[2] * 5)} ${f1(at[3] * 5)}`)
  }
  const inner = (p.marks || []).filter((m) => m.kind === 'line').map((m) => `<path d="${d(m.pts)}" fill="none" stroke="currentColor" stroke-width="1"/>`).join('')
  return `<svg class="tp-draw" viewBox="${f1(x0 - pad)} ${f1(y0 - pad)} ${f1(w + 2 * pad)} ${f1(h + 2 * pad)}" role="img" aria-label="${esc(p.name)} 재단 조각">
<path d="${d(cut, true)}" fill="none" stroke="currentColor" stroke-width="1.4" vector-effect="non-scaling-stroke"/>
${(p.seamAllowance?.default || 0) > 0 ? `<path d="${d(seam, true)}" fill="none" stroke="currentColor" stroke-opacity=".55" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>` : ''}
<path d="M${f1(cx)} ${f1(g0)}V${f1(g1)}M${f1(cx - a)} ${f1(g0 + a * 1.6)}L${f1(cx)} ${f1(g0)}L${f1(cx + a)} ${f1(g0 + a * 1.6)}M${f1(cx - a)} ${f1(g1 - a * 1.6)}L${f1(cx)} ${f1(g1)}L${f1(cx + a)} ${f1(g1 - a * 1.6)}" fill="none" stroke="currentColor" stroke-width="1" vector-effect="non-scaling-stroke"/>
${notch.length ? `<path d="${notch.join('')}" fill="none" stroke="currentColor" stroke-width="1.4" vector-effect="non-scaling-stroke"/>` : ''}${inner}</svg>`
}
const saLine = (p) => {
  const s = p.seamAllowance || {}; if (!(s.default > 0)) return '없음(완성 크기로 재단)'
  const top = s.byEdge?.top
  return top != null && top !== s.default ? `윗단 ${cm(top)} · 나머지 ${cm(s.default)}cm` : `${cm(s.default)}cm`
}
const HOST = { front: '앞판', back: '뒤판', frontL: '왼 앞판', frontR: '오른 앞판', yoke: '요크', sleeveR: '소매', sleeveL: '소매' }

/**
 * 몸판 행 뒤에 부자재 패턴 행을 붙인다. 반환: 그린 행 수
 * @param grid #pieceGrid · g = view.garment · o = { sel, onPick(id, hostId) }
 */
export function renderPartRows(grid, g, o = {}) {
  const list = trimPiecesOn() ? g?.partPieces || [] : []
  if (!list.length) return 0
  injectCss()
  const h = document.createElement('p'); h.className = 'tp-h'; h.textContent = '부자재 패턴'; grid.appendChild(h)
  for (const p of list) {
    const sel = o.sel === p.id
    const b = document.createElement('button')
    b.type = 'button'; b.className = 'row tp-row' + (sel ? ' sel' : ''); b.setAttribute('aria-pressed', String(sel)); b.dataset.partPiece = p.id; b.title = `${p.name} · ${p.count}장`
    b.innerHTML = `${thumb(p)}<span class="pn">${esc(p.name)}</span><small class="t-data">${p.count}장</small>`
    b.onclick = () => o.onPick?.(sel ? null : p.id, p.host)
    grid.appendChild(b)
    if (sel) {
      const m = document.createElement('div'); m.className = 'pmemo tp-memo'; m.id = 'pieceMemo'
      m.innerHTML = `${pieceDrawing(p)}<dl class="tp-k"><dt>재단</dt><dd>${esc(p.cutNote)}</dd><dt>시접</dt><dd>${esc(saLine(p))}</dd><dt>식서</dt><dd>세로(몸판과 같은 결)</dd><dt>자리</dt><dd>${esc(HOST[p.host] || p.host || '—')} 위 표시선</dd></dl><span class="tp-as">사이즈마다 같은 크기 [가정]</span>`
      grid.appendChild(m)
    }
  }
  // 12/14 T2(결정 1): 셔츠 + 부자재가 많으면 '패턴' 목록 칸이 24~47px 스크롤된다(허용). 고른 행(몸판 · 부자재)과 그 메모는 늘 보이게
  //  목록 칸(#pieceGrid)만 움직인다 — scrollIntoView는 왼쪽 열 · 페이지까지 움직일 수 있어 쓰지 않는다
  requestAnimationFrame(() => revealSel(grid))
  return list.length
}
/** 고른 행 + 메모가 목록 칸 보이는 영역 안에 들도록 grid.scrollTop만 최소로 옮긴다 */
export function revealSel(grid) {
  const row = grid.querySelector('.row.sel'); if (!row || grid.scrollHeight <= grid.clientHeight) return
  const memo = row.nextElementSibling?.id === 'pieceMemo' ? row.nextElementSibling : null
  const g = grid.getBoundingClientRect(), r = row.getBoundingClientRect(), bot = (memo || row).getBoundingClientRect().bottom
  if (bot > g.bottom) grid.scrollTop += Math.min(bot - g.bottom, r.top - g.top) // 아래로 가려지면 내리되 행 머리는 위로 넘기지 않게
  else if (r.top < g.top) grid.scrollTop -= g.top - r.top
}
/** 장수 합(목록 머리 'n종 · n장'에 더할 값) */
export const partPieceCount = (g) => (trimPiecesOn() ? (g?.partPieces || []).reduce((a, p) => ({ kinds: a.kinds + 1, sheets: a.sheets + p.count }), { kinds: 0, sheets: 0 }) : { kinds: 0, sheets: 0 })
