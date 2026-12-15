// P 그룹 + 1:1 출력. 엔진 좌표가 mm이므로 viewBox 단위 = mm, 루트 width/height를 "…mm"로 주면 100% 인쇄가 실제 크기가 된다.
// - renderPrintSvg: 한 장(큰 용지·플로터용) + 10cm 테스트 칸
// - tilePages: A4 타일(겹침 10mm, + 맞춤 표시, 행·열 번호, 1쪽에 10cm 칸)
// 기존 renderSvg(앱 캔버스·대화창 PNG)는 바꾸지 않는다. 그 결과의 안쪽만 가져와 mm 루트로 감싼다.
import { renderSvg, layoutBounds } from '../draft/svg.mjs'
import { mk } from './check.mjs'
import { PRINT_SQUARE } from './tolerance.mjs'
import { assertRelease, artifactFails, ReleaseError } from './final.mjs'

export const A4 = { w: 210, h: 297 }
export const TILE = { margin: 10, overlap: 10 }
const SQ = 100

/** 출력 틀: 패턴 영역 + 아래 테스트 칸 자리 */
export function printFrame(garment, { pad = 20 } = {}) {
  const { w, h } = layoutBounds(garment)
  const sq = { x: 0, y: h + 30, size: SQ }
  const W = w + 2 * pad, H = h + 30 + SQ + 40 + 2 * pad
  return { vb: [-pad, -pad, W, H], width: W, height: H, square: sq, units: 'mm' }
}
const f1 = (v) => (Math.round(v * 10) / 10).toString()
const inner = (svg) => svg.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '')

export function testSquare(x, y) {
  let t = ''
  for (let k = 0; k <= 10; k++) {
    const L = k % 5 === 0 ? 6 : 3
    t += `M${f1(x + k * 10)} ${f1(y)}v${-L}M${f1(x)} ${f1(y + k * 10)}h${-L}`
  }
  return `<g data-test-square="${SQ}"><rect x="${f1(x)}" y="${f1(y)}" width="${SQ}" height="${SQ}" fill="none" stroke="#111" stroke-width="0.5"/>` +
    `<path d="${t}" stroke="#111" stroke-width="0.3" fill="none"/>` +
    `<text x="${f1(x + SQ + 6)}" y="${f1(y + 12)}" font-family="sans-serif" font-size="5" fill="#111">10cm 테스트 칸</text>` +
    `<text x="${f1(x + SQ + 6)}" y="${f1(y + 20)}" font-family="sans-serif" font-size="3.5" fill="#555">"실제 크기(100%)"로 인쇄 → 가로·세로 100 ± 0.5mm면 축척 맞음</text></g>`
}

/** 한 장짜리 1:1 SVG (mm 단위) */
export function renderPrintSvg(garment, o = {}) {
  assertRelease(garment, o.check) // 출력 전 최종 검사(12/3 E)
  return checked(garment, printSvgRaw(garment, o))
}
function checked(garment, svg, extra = {}) { const bad = artifactFails(garment, { svg, ...extra }); if (bad.length) throw new ReleaseError({ ok: false, sentence: `출력을 멈췄다: ${bad.map((b) => b[1]).slice(0, 3).join(' / ')}`, reasons: bad.map(([id, sentence]) => ({ id, sentence })), warnings: [], request: [] }); return svg }
function printSvgRaw(garment, o = {}) {
  const fr = printFrame(garment, o)
  const body = inner(renderSvg(garment, { showDims: o.showDims ?? true, showGrid: false, bg: null, pad: 0 }))
  const [x, y, W, H] = fr.vb
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${f1(W)}mm" height="${f1(H)}mm" viewBox="${f1(x)} ${f1(y)} ${f1(W)} ${f1(H)}" data-units="mm">` +
    `<rect x="${f1(x)}" y="${f1(y)}" width="${f1(W)}" height="${f1(H)}" fill="#fff"/>${body}${testSquare(fr.square.x, fr.square.y)}</svg>`
}

/** A4 타일 계획: 인쇄 가능 영역(여백 10) 안에서 이웃 쪽과 10mm 겹친다 */
export function tilePlan(garment, { paper = A4, margin = TILE.margin, overlap = TILE.overlap, pad = 20 } = {}) {
  const fr = printFrame(garment, { pad })
  const aw = paper.w - 2 * margin, ah = paper.h - 2 * margin, sx = aw - overlap, sy = ah - overlap
  const [x0, y0, W, H] = fr.vb
  const cols = Math.max(1, Math.ceil((W - overlap) / sx)), rows = Math.max(1, Math.ceil((H - overlap) / sy))
  const pages = []
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) pages.push({ r: r + 1, c: c + 1, no: pages.length + 1, ox: x0 + c * sx, oy: y0 + r * sy, w: aw, h: ah })
  return { paper, margin, overlap, cols, rows, pages, frame: fr, marksPerPage: 4 }
}
const cross = (x, y, s = 4) => `M${f1(x - s)} ${f1(y)}h${2 * s}M${f1(x)} ${f1(y - s)}v${2 * s}`

/** A4 타일 SVG 목록 */
export function tilePages(garment, o = {}) {
  assertRelease(garment, o.check)
  return tilePagesRaw(garment, o).map((s, i) => (i ? s : checked(garment, s, { tile: true })))
}
function tilePagesRaw(garment, o = {}) {
  const plan = tilePlan(garment, o)
  const body = inner(renderSvg(garment, { showDims: true, showGrid: false, bg: null, pad: 0 })) + testSquare(plan.frame.square.x, plan.frame.square.y)
  const { margin: m, overlap: ov, paper } = plan
  return plan.pages.map((p) => {
    const marks = [cross(m, m), cross(m + p.w, m), cross(m, m + p.h), cross(m + p.w, m + p.h)].join('')
    // 겹침 띠: 다음 쪽과 겹치는 10mm 구간 표시(오른쪽·아래)
    const band = (p.c < plan.cols ? `<rect x="${f1(m + p.w - ov)}" y="${m}" width="${ov}" height="${f1(p.h)}" fill="#000" fill-opacity="0.04"/>` : '') +
      (p.r < plan.rows ? `<rect x="${m}" y="${f1(m + p.h - ov)}" width="${f1(p.w)}" height="${ov}" fill="#000" fill-opacity="0.04"/>` : '')
    const label = `<text x="${m}" y="${f1(m - 3)}" font-family="sans-serif" font-size="4" fill="#111">${p.r}행 ${p.c}열 · ${p.no}/${plan.pages.length}  (겹침 ${ov}mm, + 표시를 맞춰 붙이기)</text>`
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${paper.w}mm" height="${paper.h}mm" viewBox="0 0 ${paper.w} ${paper.h}" data-units="mm" data-tile="${p.r}-${p.c}">` +
      `<rect width="${paper.w}" height="${paper.h}" fill="#fff"/>` +
      `<svg x="${m}" y="${m}" width="${f1(p.w)}" height="${f1(p.h)}" viewBox="${f1(p.ox)} ${f1(p.oy)} ${f1(p.w)} ${f1(p.h)}">${body}</svg>` +
      `${band}<path d="${marks}" stroke="#111" stroke-width="0.3" fill="none" data-mark="+"/>${label}</svg>`
  })
}

/** SVG 문자열 루트가 mm 단위이고 viewBox 크기와 같은가 */
export function svgRootIsMm(svg) {
  const head = svg.slice(0, svg.indexOf('>') + 1)
  const w = head.match(/width="([\d.]+)mm"/), h = head.match(/height="([\d.]+)mm"/), vb = head.match(/viewBox="([^"]+)"/)
  if (!w || !h || !vb) return false
  const v = vb[1].split(/\s+/).map(Number)
  return Math.abs(v[2] - Number(w[1])) < 0.2 && Math.abs(v[3] - Number(h[1])) < 0.2
}

export function printChecks(garment, { testSquareMm } = {}) {
  const fr = printFrame(garment), plan = tilePlan(garment)
  const out = []
  out.push(mk({ id: 'P1.svgUnits', name: '출력 SVG가 mm 단위(1:1)인가', value: fr.units === 'mm' && fr.width > 0 ? 1 : 0, unit: '', expect: 'width·height = "…mm", viewBox = mm',
    limits: { pass: [1, 1], warn: [1, 1] }, basis: 'practice', sources: [], meaning: '인쇄 축척이 보장되지 않아 실제 크기와 다르게 나온다(ux-01 인쇄 축척 문제)',
    fix: '출력은 renderPrintSvg(…mm 루트) 또는 /api/verify?print=svg를 쓴다', fixKind: 'engine', size: { w: +fr.width.toFixed(1), h: +fr.height.toFixed(1) } }))
  out.push(mk({ id: 'P2.testSquare', name: '10cm 테스트 칸이 들어 있는가', value: fr.square.size, unit: 'mm', expect: '100×100mm 칸 + 눈금', limits: { pass: [100, 100], warn: [100, 100] },
    basis: 'practice', sources: [], meaning: '인쇄 후 축척을 확인할 방법이 없다', fix: '출력물에 10cm 칸을 넣는다', fixKind: 'engine' }))
  if (testSquareMm != null) out.push(mk({ id: 'P2.measured', name: '인쇄한 10cm 칸 실측', value: testSquareMm - 100, expect: '100 ± 0.5mm',
    limits: { pass: [-PRINT_SQUARE.pass, PRINT_SQUARE.pass], warn: [-PRINT_SQUARE.warn, PRINT_SQUARE.warn] }, basis: 'practice', sources: [],
    meaning: '프린터가 배율을 바꿔 인쇄했다', fix: '인쇄 설정을 "실제 크기(100%)"로, 배율 맞춤 끄기', fixKind: 'user' }))
  out.push(mk({ id: 'P3.tiles', name: 'A4 타일: 겹침 10mm·+ 맞춤 표시·행열 번호', value: plan.overlap, unit: 'mm', expect: `겹침 10mm · ${plan.cols}×${plan.rows}쪽`,
    limits: { pass: [10, 10], warn: [5, 20] }, basis: 'practice', sources: [], meaning: '타일을 붙일 때 기준이 없어 어긋난다', fix: 'tilePages()로 출력', fixKind: 'engine', pages: plan.pages.length }))
  return out
}
