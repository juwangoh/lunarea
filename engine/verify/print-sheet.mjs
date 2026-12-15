// A2 인쇄 묶음: 시험칸 첫 장 · 타일 배치도 · A4 타일(맞춤표시 +, 좌표 B3, 겹침 폭). print.mjs(tilePlan·testSquare·printFrame)를 재사용하고 바꾸지 않는다.
// 모든 SVG는 mm 단위 루트(width="210mm" height="297mm" viewBox 0 0 210 297)라 브라우저 인쇄(@page A4 여백 0)에서 1:1이다.
import { renderSvg, displayPieces } from '../draft/svg.mjs'
import { seamAllowanceOutline } from '../draft/sa.mjs'
import { testSquare, A4, TILE } from './print.mjs'
import { assertRelease, artifactFails, ReleaseError } from './final.mjs'

const f1 = (v) => (Math.round(v * 10) / 10).toString()
const inner = (svg) => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const FONT = `font-family="Pretendard,sans-serif"`

// ---- 인쇄용 촘촘한 배치: 화면 배치(layout)는 조각 사이가 넓어 A4 48장이 나온다. 줄(shelf) 배치로 조각 사이를 좁혀 쪽 수를 줄인다(조각 모양·크기는 그대로) ----
const GAP = 14, EDGE = 24
function boxOf(pc) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y) }
  for (const [x, y] of seamAllowanceOutline(pc)) add(x, y)
  for (const q of pc.outline) for (const p of [q, q.cp1, q.cp2]) if (p) add(p.x, p.y)
  return { x0, y0, w: x1 - x0, h: y1 - y0 }
}
/** 배치된 상자(좌표 x0,y0,w,h)가 걸리는 A4 쪽 수(빈 쪽 제외). 틀은 (−pad,−pad)에서 시작 */
const pagesFor = (bxs, W, H, pad = 20) => {
  const a = A4.w - 2 * TILE.margin, b = A4.h - 2 * TILE.margin, sx = a - TILE.overlap, sy = b - TILE.overlap
  const cols = Math.max(1, Math.ceil((W + 2 * pad - TILE.overlap) / sx)), rows = Math.max(1, Math.ceil((H + 2 * pad - TILE.overlap) / sy))
  let n = 0
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const ox = -pad + c * sx, oy = -pad + r * sy
    if (bxs.some((q) => q.x < ox + a && q.x + q.w > ox && q.y < oy + b && q.y + q.h > oy)) n++
  }
  return n
}
function shelfPack(boxes, W) {
  let x = EDGE, y = EDGE, rowH = 0, maxX = 0
  const pos = {}
  for (const b of boxes) {
    if (x > EDGE && x + b.w > W - EDGE) { x = EDGE; y += rowH + GAP; rowH = 0 }
    pos[b.id] = { dx: x - b.x0, dy: y - b.y0 }
    x += b.w + GAP; rowH = Math.max(rowH, b.h); maxX = Math.max(maxX, x - GAP)
  }
  return { pos, w: maxX + EDGE, h: y + rowH + EDGE }
}
/** 인쇄용 Garment: layout만 촘촘하게 바꾼 얕은 복사(원본 불변). 쪽 수가 가장 적은 폭을 고른다 */
export function printGarment(garment) {
  const ids = displayPieces(garment)
  const boxes = ids.map((id) => ({ id, ...boxOf(garment.pieces.find((p) => p.id === id)) })).sort((a, b) => b.h - a.h)
  let best = null
  for (let W = 360; W <= 1500; W += 10) {
    const r = shelfPack(boxes, W), n = pagesFor(boxes.map((b) => ({ x: r.pos[b.id].dx + b.x0, y: r.pos[b.id].dy + b.y0, w: b.w, h: b.h })), r.w + 100, r.h + 100)
    if (!best || n < best.n || (n === best.n && r.w * r.h < best.r.w * best.r.h)) best = { n, r, W }
  }
  const layout = { ...garment.layout }
  for (const id of ids) layout[id] = { ...garment.layout[id], ...best.r.pos[id] }
  for (const [id, l] of Object.entries(layout)) if (l.hidden) { const src = garment.pieces.find((p) => p.id === id)?.mirrorOf; if (src && layout[src]) layout[id] = { ...layout[src], hidden: true } }
  return { ...garment, layout }
}
/** 인쇄 타일 계획(시험칸 없음 — 시험칸은 첫 장) */
export function sheetPlan(garment, { pad = 20 } = {}) {
  const pg = printGarment(garment)
  let x1 = 0, y1 = 0
  for (const id of displayPieces(pg)) { const pc = pg.pieces.find((p) => p.id === id), l = pg.layout[id]; for (const q of pc.outline) { x1 = Math.max(x1, q.x + l.dx + 100); y1 = Math.max(y1, q.y + l.dy + 100) } }
  const { margin, overlap } = TILE
  const aw = A4.w - 2 * margin, ah = A4.h - 2 * margin, sx = aw - overlap, sy = ah - overlap
  const W = x1 + 2 * pad, H = y1 + 2 * pad, x0 = -pad, y0 = -pad
  const cols = Math.max(1, Math.ceil((W - overlap) / sx)), rows = Math.max(1, Math.ceil((H - overlap) / sy))
  const pages = []
  // 조각 상자(시접 포함, 배치 좌표)
  const bxs = displayPieces(pg).map((id) => { const b = boxOf(pg.pieces.find((p) => p.id === id)), l = pg.layout[id]; return { x0: b.x0 + l.dx, y0: b.y0 + l.dy, x1: b.x0 + l.dx + b.w, y1: b.y0 + l.dy + b.h } })
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const t = { r: r + 1, c: c + 1, ox: x0 + c * sx, oy: y0 + r * sy, w: aw, h: ah }
    t.empty = !bxs.some((b) => b.x0 < t.ox + t.w && b.x1 > t.ox && b.y0 < t.oy + t.h && b.y1 > t.oy) // 조각이 하나도 걸리지 않는 쪽은 인쇄하지 않는다
    pages.push(t)
  }
  let n = 0; for (const t of pages) t.no = t.empty ? null : ++n
  return { paper: A4, margin, overlap, cols, rows, pages, printed: pages.filter((t) => !t.empty), frame: { vb: [x0, y0, W, H] }, garment: pg }
}

/** 쪽 좌표: 행 = 문자(A, B …), 열 = 숫자(1, 2 …) → "B3" */
export const coord = (r, c) => String.fromCharCode(64 + r) + c
const cross = (x, y, s = 4) => `M${f1(x - s)} ${f1(y)}h${2 * s}M${f1(x)} ${f1(y - s)}v${2 * s}`

/** A4 타일 SVG 목록(좌표 라벨 · 맞춤 + 4개 · 겹침 띠 · 이웃 안내) */
export function tileSheets(garment, o = {}) {
  const plan = sheetPlan(garment, o)
  const { margin: m, overlap: ov, paper } = plan
  const body = inner(renderSvg(plan.garment, { showDims: true, showGrid: false, bg: null, pad: 0 }))
  return plan.printed.map((p) => {
    const id = coord(p.r, p.c)
    const marks = [cross(m, m), cross(m + p.w, m), cross(m, m + p.h), cross(m + p.w, m + p.h)].join('')
    const has = (r, c) => plan.pages.some((q) => q.r === r && q.c === c && !q.empty)
    const right = has(p.r, p.c + 1), down = has(p.r + 1, p.c)
    const band = (right ? `<rect x="${f1(m + p.w - ov)}" y="${m}" width="${ov}" height="${f1(p.h)}" fill="#000" fill-opacity="0.05"/>` : '') +
      (down ? `<rect x="${m}" y="${f1(m + p.h - ov)}" width="${f1(p.w)}" height="${ov}" fill="#000" fill-opacity="0.05"/>` : '')
    const hints = (right ? `<text x="${f1(m + p.w - ov - 2)}" y="${f1(m + 6)}" text-anchor="end" font-size="3.4" fill="#555" ${FONT}>${coord(p.r, p.c + 1)}와 겹침 ${ov}mm →</text>` : '') +
      (down ? `<text x="${m + 2}" y="${f1(m + p.h - ov - 2)}" font-size="3.4" fill="#555" ${FONT}>↓ ${coord(p.r + 1, p.c)}와 겹침 ${ov}mm</text>` : '')
    const label = `<text x="${m}" y="${f1(m - 4)}" font-size="5" font-weight="600" fill="#111" ${FONT}>${id}</text>` +
      `<text x="${f1(m + 12)}" y="${f1(m - 4)}" font-size="3.6" fill="#555" ${FONT}>${p.r}행 ${p.c}열 · ${p.no}/${plan.printed.length}쪽 · 1:1(실제 크기 100%) · + 표시를 이웃 쪽 +에 맞춰 붙이기</text>`
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${paper.w}mm" height="${paper.h}mm" viewBox="0 0 ${paper.w} ${paper.h}" data-units="mm" data-tile="${p.r}-${p.c}" data-coord="${id}">` +
      `<rect width="${paper.w}" height="${paper.h}" fill="#fff"/>` +
      `<svg x="${m}" y="${m}" width="${f1(p.w)}" height="${f1(p.h)}" viewBox="${f1(p.ox)} ${f1(p.oy)} ${f1(p.w)} ${f1(p.h)}">${body}</svg>` +
      `${band}<path d="${marks}" stroke="#111" stroke-width="0.3" fill="none" data-mark="+"/>${hints}${label}</svg>`
  })
}

/** 첫 장: 10cm 시험칸(인쇄 후 자로 확인) + 타일 배치도 + 붙이는 순서. 시험칸은 이 쪽에서 정확히 100×100mm */
export function coverSheet(garment, o = {}) {
  const plan = sheetPlan(garment, o)
  const { paper } = plan
  const [vx, vy, vw, vh] = plan.frame.vb
  // 배치도: 폭 150mm 안에 틀(vw×vh)을 줄여 넣는다(그림이라 축소 OK — 시험칸과 구분)
  const dW = 62, k = Math.min(dW / vw, 150 / vh), dh = vh * k
  const pat = inner(renderSvg(plan.garment, { showDims: false, showGrid: false, showLabels: false, bg: null, pad: 0 }))
  const grid = plan.printed.map((p) => `<rect x="${f1(p.ox)}" y="${f1(p.oy)}" width="${f1(p.w)}" height="${f1(p.h)}" fill="none" stroke="#111" stroke-width="${f1(0.25 / k)}" stroke-dasharray="${f1(1.2 / k)} ${f1(0.9 / k)}"/>` +
    `<text x="${f1(p.ox + p.w / 2)}" y="${f1(p.oy + p.h / 2)}" text-anchor="middle" font-size="${f1(3 / k)}" fill="#111" fill-opacity="0.6" font-weight="600" ${FONT}>${coord(p.r, p.c)}</text>`).join('')
  const T = (x, y, s, txt, o2 = '') => `<text x="${x}" y="${y}" font-size="${s}" ${o2} ${FONT}>${esc(txt)}</text>`
  const sq = testSquare(20, 40).replace(/<text[^>]*>[^<]*<\/text>/g, '') // 20,40 → 120,140 (mm). 칸 옆 안내문은 이 쪽 본문에 따로 적는다
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${paper.w}mm" height="${paper.h}mm" viewBox="0 0 ${paper.w} ${paper.h}" data-units="mm" data-cover="1">` +
    `<rect width="${paper.w}" height="${paper.h}" fill="#fff"/>` +
    T(20, 22, 7, '인쇄 확인', 'font-weight="600" fill="#111"') +
    T(20, 30, 3.6, '인쇄 설정: 용지 A4 · 배율 "실제 크기(100%)" · 용지에 맞춤 끄기', 'fill="#555"') +
    sq +
    T(20, 153, 4, '인쇄 후 이 칸이 10cm인지 자로 재 주세요.', 'font-weight="600" fill="#111"') +
    T(20, 159, 3.4, `가로·세로가 100 ± 0.5mm이면 맞습니다. 다르면 배율을 고쳐 다시 인쇄하세요.`, 'fill="#555"') +
    T(20, 176, 5, `타일 배치도 — ${plan.printed.length}장(${plan.cols}열 × ${plan.rows}행 중 조각이 걸린 쪽)`, 'font-weight="600" fill="#111"') +
    T(20, 184, 3.4, '위에서 아래로 A, B … 행 · 왼쪽에서 오른쪽으로 1, 2 … 열. 쪽 이름은 B3처럼 행 문자 + 열 숫자입니다.', 'fill="#555"') +
    T(20, 190, 3.4, `쪽마다 ${plan.overlap}mm 겹칩니다. 네 모서리의 + 표시를 이웃 쪽의 + 에 맞춰 풀로 붙이세요.`, 'fill="#555"') +
    T(20, 196, 3.4, '조각이 걸리지 않는 쪽은 인쇄하지 않았습니다(오른쪽 도식에서 점선 칸만 인쇄).', 'fill="#555"') +
    `<svg x="135" y="40" width="${f1(vw * k)}" height="${f1(vh * k)}" viewBox="${f1(vx)} ${f1(vy)} ${f1(vw)} ${f1(vh)}">${pat}${grid}</svg>` +
    `</svg>`
}

/** 인쇄 묶음 HTML 섹션: 시험칸 첫 장 + 타일 */
export function printSections(garment, o = {}) {
  assertRelease(garment, o.check) // 출력 전 최종 검사(12/3 E): 도면 → 출력물 순서
  const plan = sheetPlan(garment, o), sections = sectionsRaw(garment, o), bad = artifactFails(garment, { sections, layout: plan.garment.layout })
  if (bad.length) throw new ReleaseError({ ok: false, sentence: `출력을 멈췄다: ${bad.map((b) => b[1]).slice(0, 3).join(' / ')}`, reasons: bad.map(([id, sentence]) => ({ id, sentence })), warnings: [], request: [] })
  return sections
}
function sectionsRaw(garment, o = {}) {
  const page = (svg) => `<section class="page">${svg}</section>`
  return [page(coverSheet(garment, o)), ...tileSheets(garment, o).map(page)]
}
export { A4 }
