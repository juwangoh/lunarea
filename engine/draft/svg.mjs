// Garment JSON → SVG. 브라우저와 Node에서 같이 쓴다(앱 캔버스, 대화창 PNG).
import { seamAllowanceOutline } from './sa.mjs'

const f1 = (v) => (Math.round(v * 10) / 10).toString()
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export function outlinePath(piece, dx = 0, dy = 0) {
  const o = piece.outline
  let d = `M${f1(o[0].x + dx)} ${f1(o[0].y + dy)}`
  for (let i = 1; i <= o.length; i++) {
    const n = o[i % o.length]
    if (n.cp1) d += `C${f1(n.cp1.x + dx)} ${f1(n.cp1.y + dy)} ${f1(n.cp2.x + dx)} ${f1(n.cp2.y + dy)} ${f1(n.x + dx)} ${f1(n.y + dy)}`
    else d += `L${f1(n.x + dx)} ${f1(n.y + dy)}`
  }
  return d + 'Z'
}
const polyD = (pts, dx, dy, close) => 'M' + pts.map((p) => `${f1(p[0] + dx)} ${f1(p[1] + dy)}`).join('L') + (close ? 'Z' : '')

export const DISPLAY_PIECES = ['front', 'back', 'sleeveR', 'neckband']
/** 보여 줄 조각: garment.display.order(셔츠 등)가 있으면 그것, 없으면 티셔츠 목록(기존과 같음) */
export const displayPieces = (g) => g.display?.order || DISPLAY_PIECES

/** 조각 하나의 화면 영역(시접 여유 포함) */
export function pieceBox(garment, id, pad = 50) {
  const pc = garment.pieces.find((p) => p.id === id), l = garment.layout[id]
  const bb = bounds(pc)
  return { x: bb.x0 + l.dx - pad, y: bb.y0 + l.dy - pad, w: bb.x1 - bb.x0 + pad * 2, h: bb.y1 - bb.y0 + pad * 2 }
}
export function layoutBounds(garment) {
  let x1 = 0, y1 = 0
  for (const id of displayPieces(garment)) {
    const pc = garment.pieces.find((p) => p.id === id), l = garment.layout[id]
    for (const q of pc.outline) { x1 = Math.max(x1, q.x + l.dx + 100); y1 = Math.max(y1, q.y + l.dy + 100) }
  }
  return { w: x1, h: y1 }
}

/**
 * 옵션: block(원형 Garment, 회색 점선), diffs(차이 구간 [{pieceId, pts, no}]), showSA, showDims, showGrid, showLabels,
 *       theme('light'|'dark'), pad
 */
export function renderSvg(garment, o = {}) {
  const { w, h } = layoutBounds(garment)
  const ink = '#111111', mute = '#8a8a86', red = '#D3261C'
  const parts = []
  const grid = o.showGrid !== false
  if (grid) {
    let g = ''
    for (let x = 0; x <= w; x += 50) g += `M${x} 0V${h}`
    for (let y = 0; y <= h; y += 50) g += `M0 ${y}H${w}`
    parts.push(`<path d="${g}" fill="none" stroke="#CFCFCB" stroke-width="0.6" ${o.gridOpacity ? `opacity="${o.gridOpacity}"` : 'opacity="0.55"'}/>`)
  }
  if (garment.display) parts.push(...shirtBody(garment, o, { ink, mute, red }))
  for (const id of garment.display ? [] : DISPLAY_PIECES) {
    const pc = garment.pieces.find((p) => p.id === id), l = garment.layout[id]
    if (o.showSA !== false) {
      const sa = seamAllowanceOutline(pc)
      parts.push(`<path d="${polyD(sa, l.dx, l.dy, true)}" fill="none" stroke="${mute}" stroke-width="0.9" stroke-dasharray="6 5"/>`)
    }
    if (o.block) {
      const bp = o.block.pieces.find((p) => p.id === id), bl = o.block.layout[id] || l
      if (bp) parts.push(`<path d="${outlinePath(bp, l.dx, l.dy)}" fill="none" stroke="${mute}" stroke-width="1.3" stroke-dasharray="3 5"/>`)
      void bl
    }
    parts.push(`<path d="${outlinePath(pc, l.dx, l.dy)}" fill="${o.fill || 'none'}" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>`)
    // 칼집
    for (const e of pc.edges) for (const n of e.notches || []) {
      const pt = pointAlong(pc, e, n.atMm)
      if (pt) parts.push(`<circle cx="${f1(pt[0] + l.dx)}" cy="${f1(pt[1] + l.dy)}" r="3.2" fill="${ink}"/>`)
    }
    // 이름·재단 지시
    const bb = bounds(pc)
    const cx = (bb.x0 + bb.x1) / 2 + l.dx
    const cy = pc.id === 'sleeveR' && o.showDims ? bb.y1 + l.dy + 72 : pc.id === 'sleeveR' ? bb.y0 + l.dy + 100 : pc.id === 'neckband' ? bb.y1 + l.dy + 50 : bb.y0 + (bb.y1 - bb.y0) * 0.62 + l.dy
    if (o.showLabels !== false) {
      const sub = pc.id === 'front' || pc.id === 'back' ? '1장 · 골선' : pc.id === 'sleeveR' ? '2장 · 좌우 대칭' : '립 1장 · 반 접어'
      parts.push(`<text x="${f1(cx)}" y="${f1(cy - 8)}" text-anchor="middle" class="t-name">${esc(pc.name)}</text>`)
      parts.push(`<text x="${f1(cx)}" y="${f1(cy + 22)}" text-anchor="middle" class="t-sub">${esc(sub)}</text>`)
      // 결 방향(식서)
      const gx = cx + (pc.id === 'sleeveR' ? 0 : 0), gy0 = cy + 50, gy1 = Math.min(bb.y1 + l.dy - 24, cy + 150)
      if (pc.id !== 'neckband' && pc.id !== 'sleeveR' && gy1 > gy0 + 20) parts.push(`<path d="M${f1(gx)} ${f1(gy0)}V${f1(gy1)}M${f1(gx - 5)} ${f1(gy0 + 10)}L${f1(gx)} ${f1(gy0)}L${f1(gx + 5)} ${f1(gy0 + 10)}M${f1(gx - 5)} ${f1(gy1 - 10)}L${f1(gx)} ${f1(gy1)}L${f1(gx + 5)} ${f1(gy1 - 10)}" fill="none" stroke="${ink}" stroke-width="1"/>`)
      if (pc.fold) parts.push(`<path d="M${f1(bb.x0 + l.dx)} ${f1(pc.fold.y + l.dy)}H${f1(bb.x1 + l.dx)}" stroke="${ink}" stroke-width="1" stroke-dasharray="14 4 2 4"/>`)
      if (pc.cut.onFold === 'cf') parts.push(`<text x="${f1(l.dx + 6)}" y="${f1(bb.y1 + l.dy - 8)}" class="t-cap" >골선(중심)</text><path d="M${f1(l.dx)} ${f1(bb.y0 + l.dy)}V${f1(bb.y1 + l.dy)}" stroke="${ink}" stroke-width="0.8" stroke-dasharray="14 4 2 4"/>`)
    }
  }
  if (o.showDims) parts.push(garment.display ? shirtDims(garment, ink) : dims(garment, ink))
  for (const d of o.diffs || []) {
    const l = garment.layout[d.pieceId]
    if (!l) continue
    parts.push(`<path d="${polyD(d.pts, l.dx, l.dy, false)}" fill="none" stroke="${red}" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" data-card="${d.card}"/>`)
    if (d.no == null) continue
    const m = d.pts[Math.floor(d.pts.length / 2)]
    const nx = m[0] + l.dx, ny = m[1] + l.dy
    parts.push(`<circle cx="${f1(nx + (d.lx || 0))}" cy="${f1(ny + (d.ly || 0))}" r="13" fill="${red}" data-card="${d.card}"/><text x="${f1(nx + (d.lx || 0))}" y="${f1(ny + (d.ly || 0) + 5)}" text-anchor="middle" class="t-no" data-card="${d.card}">${d.no}</text>`)
  }
  const pad = o.pad ?? 0
  const fs = o.fs || 1
  const style = `.t-name{font-family:'Pretendard','Pretendard Variable','Apple SD Gothic Neo',sans-serif;font-weight:600;font-size:${26 * fs}px;fill:${ink}}
.t-sub{font-family:'Pretendard','Pretendard Variable','Apple SD Gothic Neo',sans-serif;font-weight:400;font-size:${15 * fs}px;fill:${mute}}
.t-cap{font-family:'Pretendard','Pretendard Variable','Apple SD Gothic Neo',sans-serif;font-weight:400;font-size:${13 * fs}px;fill:${mute}}
.t-dim{font-family:'Pretendard','Pretendard Variable','Apple SD Gothic Neo',sans-serif;font-weight:500;font-size:${17 * fs}px;fill:${ink}}
.t-no{font-family:'Pretendard','Pretendard Variable','Apple SD Gothic Neo',sans-serif;font-weight:700;font-size:${15 * Math.min(fs, 1.2)}px;fill:#fff}`
  const vb = `${-pad} ${-pad} ${w + pad * 2} ${h + pad * 2}`
  const size = o.width ? `width="${o.width}" height="${Math.round((o.width * (h + pad * 2)) / (w + pad * 2))}"` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" ${size}${o.bg ? '' : ''}><style>${style}</style>${o.bg ? `<rect x="${-pad}" y="${-pad}" width="${w + pad * 2}" height="${h + pad * 2}" fill="${o.bg}"/>` : ''}${parts.join('')}</svg>`
}

function bounds(pc) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  for (const q of pc.outline) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y) }
  return { x0, y0, x1, y1 }
}
function pointAlong(pc, e, atMm) {
  // 변 위 atMm 위치(캐노니컬 방향 기준). 샘플 점으로 근사
  const pts = edgePts(pc, e)
  if (e.rev) pts.reverse()
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    if (acc + d >= atMm) { const t = (atMm - acc) / (d || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t] }
    acc += d
  }
  return null
}
import { sampleEdges } from './sa.mjs'
const edgeCache = new WeakMap()
export function edgePts(pc, e) {
  let m = edgeCache.get(pc)
  if (!m) { m = new Map(sampleEdges(pc, 2).map((s) => [s.edge.id, s.pts])); edgeCache.set(pc, m) }
  return [...m.get(e.id)]
}

function dims(g, ink) {
  const out = []
  const get = (id) => g.pieces.find((p) => p.id === id)
  const lay = (id) => g.layout[id]
  const node = (pc, name, end) => { const p = get(pc); const e = p.edges.find((x) => x.id === `${pc}.${name}`); return p.outline[e[end]] }
  const line = (x1, y1, x2, y2, label, off = 0, t = 0.5) => {
    const mx = x1 + (x2 - x1) * t, my = y1 + (y2 - y1) * t
    out.push(`<path d="M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}" stroke="${ink}" stroke-width="0.9"/>`)
    const vertical = Math.abs(x1 - x2) < 1
    out.push(vertical
      ? `<text x="${f1(mx + off)}" y="${f1(my)}" class="t-dim" transform="rotate(-90 ${f1(mx + off)} ${f1(my)})" text-anchor="middle">${esc(label)}</text>`
      : `<text x="${f1(mx)}" y="${f1(my + off)}" class="t-dim" text-anchor="middle">${esc(label)}</text>`)
  }
  const fl = lay('front'), bl = lay('back'), sl = lay('sleeveR')
  const m = g.measured
  // 가슴단면: 앞판 겨드랑이 높이 좌우
  const A = node('front', 'sideR', 'from'), Al = { x: -A.x, y: A.y }
  line(Al.x + fl.dx, A.y + fl.dy + 16, A.x + fl.dx, A.y + fl.dy + 16, `가슴단면 ${f1(m.chestHalf / 10)}`, -6)
  const H = node('back', 'sideR', 'to'), N = node('back', 'shoulderR', 'from')
  const bx = bl.dx - H.x + 36
  line(bx, N.y + bl.dy, bx, H.y + bl.dy, `총장 ${f1(m.length / 10)}`, -8)
  const S = node('front', 'shoulderR', 'to')
  line(-S.x + fl.dx, S.y + fl.dy - 12, S.x + fl.dx, S.y + fl.dy - 12, `어깨 ${f1(m.shoulder / 10)}`, -6)
  const top = get('sleeveR').outline[0]
  const uaB = node('sleeveR', 'capB', 'to')
  const ox = -uaB.x
  line(ox + sl.dx, uaB.y + sl.dy + 14, uaB.x + sl.dx, uaB.y + sl.dy + 14, `소매통 ${f1(m.bicepsHalf / 10)}`, -6, 0.27)
  line(sl.dx + top.x + 40, top.y + sl.dy, sl.dx + top.x + 40, top.y + sl.dy + m.sleeveLength, `소매길이 ${f1(m.sleeveLength / 10)}`, -8, 0.4)
  return out.join('')
}

// ---------- 셔츠(garment.display가 있는 품목): 조각·시접·칼집·표시(단추·단춧구멍·플리트·트임·안깃)·접는 패널 ----------
const segD = (segs, dx, dy) => { let d = `M${f1(segs[0].p[0][0] + dx)} ${f1(segs[0].p[0][1] + dy)}`; for (const s of segs) d += s.t === 'L' ? `L${f1(s.p[1][0] + dx)} ${f1(s.p[1][1] + dy)}` : `C${s.p.slice(1).map((q) => `${f1(q[0] + dx)} ${f1(q[1] + dy)}`).join(' ')}`; return d }
function shirtBody(g, o, { ink, mute }) {
  const out = []
  for (const id of g.display.order) {
    const pc = g.pieces.find((p) => p.id === id), l = g.layout[id]
    if (!pc || !l) continue
    const bb = bounds(pc)
    if (o.showSA !== false && (pc.seamAllowance.default > 0 || pc.seamAllowance.hem > 0)) {
      const sa = seamAllowanceOutline(pc)
      out.push(`<path d="${polyD(sa, l.dx, l.dy, true)}" fill="none" stroke="${mute}" stroke-width="0.9" stroke-dasharray="6 5"/>`)
    }
    if (o.block) { const bp = o.block.pieces.find((p) => p.id === id); if (bp) out.push(`<path d="${outlinePath(bp, l.dx, l.dy)}" fill="none" stroke="${mute}" stroke-width="1.3" stroke-dasharray="3 5"/>`) }
    // 접는 패널(덧단): 완성 윤곽 바깥으로 펼친 모양을 점선, 접는 선은 1점 쇄선
    for (const f of pc.foldOut || []) {
      const e = pc.edges.find((x) => x.id === f.edge); if (!e) continue
      const a = pc.outline[e.from], b = pc.outline[e.to], sgn = a.x < 0 || b.x < 0 ? -1 : 1
      let x = a.x
      for (const w of f.panels) {
        const nx = x + sgn * w
        out.push(`<path d="M${f1(x + l.dx)} ${f1(Math.min(a.y, b.y) + l.dy)}V${f1(Math.max(a.y, b.y) + l.dy)}" stroke="${ink}" stroke-width="0.8" stroke-dasharray="14 4 2 4"/>`)
        out.push(`<path d="M${f1(x + l.dx)} ${f1(Math.min(a.y, b.y) + l.dy)}H${f1(nx + l.dx)}V${f1(Math.max(a.y, b.y) + l.dy)}H${f1(x + l.dx)}" fill="none" stroke="${mute}" stroke-width="1.1" stroke-dasharray="5 4"/>`)
        x = nx
      }
    }
    out.push(`<path d="${outlinePath(pc, l.dx, l.dy)}" fill="${o.fill || 'none'}" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round"/>`)
    for (const e of pc.edges) for (const n of e.notches || []) { const pt = pointAlong(pc, e, n.atMm); if (pt) out.push(`<circle cx="${f1(pt[0] + l.dx)}" cy="${f1(pt[1] + l.dy)}" r="3.2" fill="${ink}"/>`) }
    const mk = pc.marks || {}
    if (mk.cf && !Array.isArray(mk.cf)) out.push(`<path d="M${f1(mk.cf.x + l.dx)} ${f1(bb.y0 + l.dy + 40)}V${f1(bb.y1 + l.dy)}" stroke="${mute}" stroke-width="0.8" stroke-dasharray="14 4 2 4"/>`)
    for (const b of mk.buttons || []) out.push(`<circle cx="${f1(b.x + l.dx)}" cy="${f1(b.y + l.dy)}" r="5.5" fill="none" stroke="${ink}" stroke-width="1"/><path d="M${f1(b.x + l.dx - 2)} ${f1(b.y + l.dy)}h4M${f1(b.x + l.dx)} ${f1(b.y + l.dy - 2)}v4" stroke="${ink}" stroke-width="0.8"/>`)
    for (const b of mk.buttonholes || []) { const h = (b.len || 15) / 2, v = (b.angle || 0) === 90; out.push(`<path d="M${f1(b.x + l.dx - (v ? 0 : h))} ${f1(b.y + l.dy - (v ? h : 0))}L${f1(b.x + l.dx + (v ? 0 : h))} ${f1(b.y + l.dy + (v ? h : 0))}" stroke="${ink}" stroke-width="2.2" stroke-linecap="round"/>`) }
    for (const q of mk.pleats || []) { const L = q.len || 60; out.push(`<path d="M${f1(q.at.x + l.dx)} ${f1(q.at.y + l.dy)}v${f1(q.len ? -L : L)}" stroke="${ink}" stroke-width="0.9" stroke-dasharray="3 3"/>`) }
    if (mk.slit) out.push(`<path d="M${f1(mk.slit.from.x + l.dx)} ${f1(mk.slit.from.y + l.dy)}L${f1(mk.slit.to.x + l.dx)} ${f1(mk.slit.to.y + l.dy)}" stroke="${ink}" stroke-width="1.4"/>`)
    if (mk.undercollar) out.push(`<path d="${segD(mk.undercollar, l.dx, l.dy)}" fill="none" stroke="${ink}" stroke-width="0.9" stroke-dasharray="6 4"/>`)
    if (o.showLabels !== false) {
      const small = bb.y1 - bb.y0 < 160
      const cx = (bb.x0 + bb.x1) / 2 + l.dx, cy = small ? bb.y1 + l.dy + 40 : pc.role === 'sleeve' ? bb.y0 + l.dy + (bb.y1 - bb.y0) * 0.45 : bb.y0 + (bb.y1 - bb.y0) * 0.55 + l.dy
      out.push(`<text x="${f1(cx)}" y="${f1(cy - 8)}" text-anchor="middle" class="t-name">${esc(pc.name)}</text>`)
      if (pc.cutNote) out.push(`<text x="${f1(cx)}" y="${f1(cy + 20)}" text-anchor="middle" class="t-sub">${esc(pc.cutNote)}</text>`)
      // 식서(결 방향): grain 0 = 세로, 90 = 가로(칼라·커프는 가로 식서)
      if (!small && pc.role !== 'placket') {
        const gy0 = cy + 46, gy1 = Math.min(bb.y1 + l.dy - 30, cy + 170)
        if (gy1 > gy0 + 20) out.push(`<path d="M${f1(cx)} ${f1(gy0)}V${f1(gy1)}M${f1(cx - 5)} ${f1(gy0 + 10)}L${f1(cx)} ${f1(gy0)}L${f1(cx + 5)} ${f1(gy0 + 10)}M${f1(cx - 5)} ${f1(gy1 - 10)}L${f1(cx)} ${f1(gy1)}L${f1(cx + 5)} ${f1(gy1 - 10)}" fill="none" stroke="${ink}" stroke-width="1"/>`)
      }
      if (pc.cut?.onFold === 'cb') out.push(`<text x="${f1(l.dx + 6)}" y="${f1(bb.y1 + l.dy - 8)}" class="t-cap">골선(뒤 중심)</text><path d="M${f1(l.dx)} ${f1(bb.y0 + l.dy)}V${f1(bb.y1 + l.dy)}" stroke="${ink}" stroke-width="0.8" stroke-dasharray="14 4 2 4"/>`)
    }
  }
  return out
}
function shirtDims(g, ink) {
  const out = [], m = g.measured, get = (id) => g.pieces.find((p) => p.id === id)
  const line = (x1, y1, x2, y2, label, off) => {
    out.push(`<path d="M${f1(x1)} ${f1(y1)}L${f1(x2)} ${f1(y2)}" stroke="${ink}" stroke-width="0.9"/>`)
    const v = Math.abs(x1 - x2) < 1, mx = (x1 + x2) / 2, my = (y1 + y2) / 2
    out.push(v ? `<text x="${f1(mx + off)}" y="${f1(my)}" class="t-dim" transform="rotate(-90 ${f1(mx + off)} ${f1(my)})" text-anchor="middle">${esc(label)}</text>`
      : `<text x="${f1(mx)}" y="${f1(my + off)}" class="t-dim" text-anchor="middle">${esc(label)}</text>`)
  }
  const fl = g.layout.frontR, bl = g.layout.back, yl = g.layout.yoke, sl = g.layout.sleeveR
  const A = g.derived.armholeDepthMm, fr = get('frontR'), bk = get('back')
  const fx = Math.max(...fr.outline.map((q) => q.x))
  line(fl.dx, A + fl.dy + 26, fx + fl.dx, A + fl.dy + 26, `가슴단면/2 ${f1(m.chestHalf / 20)}`, -6)
  const by1 = Math.max(...bk.outline.map((q) => q.y)), bx0 = Math.min(...bk.outline.map((q) => q.x))
  line(bx0 + bl.dx - 30, g.derived.yokeYMm + bl.dy, bx0 + bl.dx - 30, by1 + bl.dy, `총장 ${f1(m.length / 10)}`, -8)
  const yk = get('yoke'), yx = Math.max(...yk.outline.map((q) => q.x))
  line(-yx + yl.dx, yl.dy - 14, yx + yl.dx, yl.dy - 14, `어깨 ${f1(m.shoulder / 10)}`, -6)
  const sp = get('sleeveR'), sx = Math.max(...sp.outline.map((q) => q.x)), sy1 = Math.max(...sp.outline.map((q) => q.y))
  line(sx + sl.dx + 34, sl.dy, sx + sl.dx + 34, sy1 + sl.dy, `소매길이 ${f1(m.sleeveLength / 10)}(커프 포함)`, -8)
  const st = g.layout.collarStand, sb = bounds(get('collarStand'))
  line(sb.x0 + st.dx, sb.y0 + st.dy - 16, sb.x1 + st.dx, sb.y0 + st.dy - 16, `칼라 ${f1(m.collar / 10)}`, -6)
  return out.join('')
}
