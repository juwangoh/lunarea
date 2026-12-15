// Garment JSON → AAMA 스타일 DXF(R12 ASCII, 단위 mm). 순수 JS, 외부 의존 없음. 조각마다 BLOCK 하나, ENTITIES에는 INSERT로 나란히 배치.
// 레이어: 1 외곽 컷선(시접 포함) · 14 봉제선(시접 있을 때만) · 7 결방향선 · 8 노치 · 15 조각 이름·수량 글자(ASCII만; R12는 한글 글자를 못 읽는 프로그램이 많다)
// 곡선은 폴리라인으로 근사한다(봉제선 1.5mm 간격 표본, 컷선은 시접 엔진의 3mm 표본). 화면 좌표(y 아래쪽)를 DXF(y 위쪽)로 뒤집는다(y → -y).
import { brandAscii } from '../draft/brand.mjs' // 12/14 B1
/** 12/14 B1: o.brand='papaya'면 파일 맨 앞 999 주석 한 줄(ASCII 'PAPAYA SLICE - LUNAREA engine'). 없으면 빈 문자열 = 예전 바이트 */
const brandPre = (o) => (o.brand === 'papaya' ? `999\r\n${brandAscii('papaya')}\r\n` : '')
import { sampleEdges, seamAllowanceOutline } from '../draft/sa.mjs'

const f = (v) => (Math.round(v * 1000) / 1000).toString()
const clean = (s) => String(s ?? '').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim()
export const DXF_LAYERS = { cut: '1', seam: '14', grain: '7', notch: '8', text: '15', inner: '8', drill: '13' } // 12/14 T1: 부자재 자리 = 8 안쪽 선(AAMA internal line) · 13 구멍 점(AAMA drill hole)
/** 블록 안 안쪽 선 · 구멍 점(부자재 자리). 구멍은 POINT + 지름만 한 작은 십자(점을 못 그리는 뷰어용) */
function innerMarks(w, geo, T, LN = (n) => n) {
  if (!geo.inner) return
  for (const l of geo.inner.lines) w.poly(LN(DXF_LAYERS.inner), l.pts.map(T), l.closed)
  for (const d of geo.inner.drills) { const c = T(d.at), r = Math.max(1.5, (d.d || 4) / 2); w.point(LN(DXF_LAYERS.drill), c); w.line(LN(DXF_LAYERS.drill), [c[0] - r, c[1]], [c[0] + r, c[1]]); w.line(LN(DXF_LAYERS.drill), [c[0], c[1] - r], [c[0], c[1] + r]) }
}

/** 조각의 봉제선 폴리곤(닫힘, 끝점 중복 없음) */
export function seamPolygon(pc, step = 1.5) {
  const poly = []
  for (const { pts } of sampleEdges(pc, step)) for (const p of pts) { const l = poly[poly.length - 1]; if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 1e-6) poly.push(p) }
  if (poly.length > 1 && Math.hypot(poly[0][0] - poly.at(-1)[0], poly[0][1] - poly.at(-1)[1]) < 1e-6) poly.pop()
  return poly
}
export const polyArea = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1] } return a / 2 }
export const polyPerimeter = (P) => { let s = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += Math.hypot(q[0] - p[0], q[1] - p[1]) } return s }

/** 변 위 atMm 지점(캐노니컬 방향, svg.mjs pointAlong과 같은 규칙) + 접선 */
function pointAlong(pc, e, atMm, edgePtsOf) {
  const pts = [...edgePtsOf(e)]
  if (e.rev) pts.reverse()
  let acc = 0
  for (let i = 1; i < pts.length; i++) {
    const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    if (acc + d >= atMm && d > 0) { const t = (atMm - acc) / d; return { p: [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t], tan: [(pts[i][0] - pts[i - 1][0]) / d, (pts[i][1] - pts[i - 1][1]) / d] } }
    acc += d
  }
  return null
}
const inside = (P, p) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > p[1]) !== (P[j][1] > p[1]) && p[0] < ((P[j][0] - P[i][0]) * (p[1] - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c }

/** 조각 하나의 기하(엔진 좌표, mm): { seam, cut, hasSA, notches:[[a,b]...], grain:[a,b], qty } */
export function pieceGeometry(pc, g, { withSA = true } = {}) {
  const seam = seamPolygon(pc)
  const sd = pc.seamAllowance || { default: 0, hem: 0 }
  const hasSA = withSA && (sd.default > 0 || sd.hem > 0 || Object.values(sd.byEdge || {}).some((v) => v > 0))
  const cut = hasSA ? seamAllowanceOutline(pc) : seam
  const map = new Map(sampleEdges(pc, 1.5).map((s) => [s.edge.id, s.pts]))
  const notches = []
  for (const e of pc.edges) for (const n of e.notches || []) {
    const r = pointAlong(pc, e, n.atMm, (x) => map.get(x.id))
    if (!r) continue
    let nm = [r.tan[1], -r.tan[0]] // 접선의 한쪽 수직
    if (inside(seam, [r.p[0] + nm[0] * 0.5, r.p[1] + nm[1] * 0.5])) nm = [-nm[0], -nm[1]] // 바깥쪽으로
    const len = hasSA ? Math.min(5, Math.max(3, (e.kind === 'hem' ? sd.hem : sd.default) / 2)) : 5 // 5mm 칼집(시접 폭 안에 들어가게)
    notches.push([r.p, [r.p[0] + nm[0] * len, r.p[1] + nm[1] * len]])
  }
  // 결방향선: grain.angle 0 = 세로(y), 90 = 가로(x). 조각 가운데를 지나는 조각 크기 60%
  const xs = cut.map((p) => p[0]), ys = cut.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, a = ((pc.grain?.angle ?? 0) * Math.PI) / 180, half = 0.3 * Math.max(x1 - x0, y1 - y0)
  const grain = [[cx - Math.sin(a) * half, cy - Math.cos(a) * half], [cx + Math.sin(a) * half, cy + Math.cos(a) * half]]
  const partner = pc.mirrorOf ? null : g.pieces.find((q) => q.mirrorOf === pc.id)
  const qty = (pc.cut?.count || 1) + (partner ? partner.cut?.count || 1 : 0)
  // 12/14 T1: 안쪽 선(부자재 다는 자리 · 단춧구멍) · 구멍 점(단추 · 리벳). 없으면 필드도 없음(기존 출력 그대로)
  const marks = [...(pc.placeMarks || []), ...(pc.role === 'part' ? pc.marks || [] : [])]
  const inner = marks.length ? { lines: marks.filter((m) => m.kind === 'line').map((m) => ({ pts: m.pts, closed: !!m.closed, role: m.role })), drills: marks.filter((m) => m.kind === 'drill').map((m) => ({ at: m.at, d: m.d, role: m.role })) } : null
  return { seam, cut, hasSA, notches, grain, qty, bbox: { x0, y0, x1, y1 }, ...(inner ? { inner } : {}) }
}

/** DXF 글자 한 줄 생성기 */
class W {
  constructor() { this.o = [] }
  g(code, v) { this.o.push(String(code).padStart(3, ' '), typeof v === 'number' ? f(v) : String(v)) }
  poly(layer, pts, closed) {
    this.g(0, 'POLYLINE'); this.g(8, layer); this.g(66, 1); this.g(70, closed ? 1 : 0)
    for (const p of pts) { this.g(0, 'VERTEX'); this.g(8, layer); this.g(10, p[0]); this.g(20, p[1]); this.g(30, 0) }
    this.g(0, 'SEQEND'); this.g(8, layer)
  }
  line(layer, a, b) { this.g(0, 'LINE'); this.g(8, layer); this.g(10, a[0]); this.g(20, a[1]); this.g(30, 0); this.g(11, b[0]); this.g(21, b[1]); this.g(31, 0) }
  point(layer, p) { this.g(0, 'POINT'); this.g(8, layer); this.g(10, p[0]); this.g(20, p[1]); this.g(30, 0) }
  text(layer, p, h, s) { this.g(0, 'TEXT'); this.g(8, layer); this.g(10, p[0]); this.g(20, p[1]); this.g(30, 0); this.g(40, h); this.g(1, s); this.g(50, 0) }
}

/**
 * @param g Garment JSON
 * @param o { size:'M', sa:true(시접 포함 컷선), gap:60 }
 * @returns { dxf:string, pieces:[{id, name, qty, block, hasSA, cutLen, cutArea, seamLen, seamArea, notches, origin}] }
 */
export function garmentToDxf(g, o = {}) {
  if (o.sizes) return gradedGarmentsToDxf(g, o) // 12/6 예비4: 사이즈 세트 옵션(없으면 아래 기존 경로 그대로)
  const size = clean(o.size || 'M') || 'M', gap = o.gap ?? 60
  const list = g.pieces.filter((p) => !p.mirrorOf) // 거울 짝(sleeveL·cuffL)은 수량에 합친다
  const w = new W()
  // HEADER
  w.g(0, 'SECTION'); w.g(2, 'HEADER'); w.g(9, '$ACADVER'); w.g(1, 'AC1009'); w.g(9, '$MEASUREMENT'); w.g(70, 1); w.g(0, 'ENDSEC')
  // TABLES: 레이어
  const layers = [['1', 7], ['7', 3], ['8', 1], ['14', 5], ['15', 8]]
  if (list.some((p) => (p.placeMarks || []).some((m) => m.kind === 'drill'))) layers.push(['13', 2]) // 12/14 T1: 구멍 점이 있을 때만(없으면 바이트 동일)
  w.g(0, 'SECTION'); w.g(2, 'TABLES'); w.g(0, 'TABLE'); w.g(2, 'LAYER'); w.g(70, layers.length)
  for (const [n, c] of layers) { w.g(0, 'LAYER'); w.g(2, n); w.g(70, 0); w.g(62, c); w.g(6, 'CONTINUOUS') }
  w.g(0, 'ENDTAB'); w.g(0, 'ENDSEC')
  // BLOCKS: 조각마다 하나. 좌표는 컷선 bbox 왼쪽 아래를 원점으로 옮기고 y를 뒤집는다
  const info = []
  w.g(0, 'SECTION'); w.g(2, 'BLOCKS')
  let X = 0
  for (const pc of list) {
    const geo = pieceGeometry(pc, g, { withSA: o.sa !== false }), bb = geo.bbox
    const T = (p) => [p[0] - bb.x0, bb.y1 - p[1]] // 안쪽 좌표: 컷선 bbox 왼쪽 아래 = 원점, y 위쪽
    const name = clean(pc.id).toUpperCase().replace(/[^A-Z0-9_]/g, '_')
    w.g(0, 'BLOCK'); w.g(8, '0'); w.g(2, name); w.g(70, 0); w.g(10, 0); w.g(20, 0); w.g(30, 0)
    w.poly(DXF_LAYERS.cut, geo.cut.map(T), true)
    if (geo.hasSA) w.poly(DXF_LAYERS.seam, geo.seam.map(T), true)
    w.line(DXF_LAYERS.grain, T(geo.grain[0]), T(geo.grain[1]))
    for (const [a, b] of geo.notches) w.line(DXF_LAYERS.notch, T(a), T(b))
    innerMarks(w, geo, T)
    const fold = pc.cut?.onFold ? ' FOLD' : ''
    const gl = T(geo.grain[1])
    w.text(DXF_LAYERS.text, [gl[0] + 8, gl[1] - 12], 12, `${clean(pc.id)} ${size} QTY ${geo.qty}${fold}`)
    w.g(0, 'ENDBLK'); w.g(8, '0')
    const cutP = geo.cut, seamP = geo.seam
    info.push({ id: pc.id, name: name, qty: geo.qty, block: name, hasSA: geo.hasSA, onFold: pc.cut?.onFold || null, cutLen: polyPerimeter(cutP), cutArea: Math.abs(polyArea(cutP)), seamLen: polyPerimeter(seamP), seamArea: Math.abs(polyArea(seamP)), notches: geo.notches.length, ...(geo.inner ? { innerLines: geo.inner.lines.length, drills: geo.inner.drills.length } : {}), ...(pc.role === 'part' ? { part: pc.partId } : {}), origin: [X, 0], w: bb.x1 - bb.x0, h: bb.y1 - bb.y0 })
    X += bb.x1 - bb.x0 + gap
  }
  w.g(0, 'ENDSEC')
  // ENTITIES
  w.g(0, 'SECTION'); w.g(2, 'ENTITIES')
  for (const it of info) { w.g(0, 'INSERT'); w.g(8, '0'); w.g(2, it.block); w.g(10, it.origin[0]); w.g(20, it.origin[1]); w.g(30, 0) }
  w.g(0, 'ENDSEC'); w.g(0, 'EOF')
  return { dxf: brandPre(o) + w.o.join('\r\n') + '\r\n', pieces: info }
}

/**
 * 사이즈 세트 DXF(12/6 예비4). garmentToDxf(g, { sizes:['S','M','L','XL'], garments:{S:gS,...}, baseSize:'M', sizeLayers:false })
 * - 형식: ASTM D6673 관례대로 "조각 × 사이즈" 블록(이름 FRONT_S·FRONT_M…). 블록 안 레이어는 기존 번호(1·14·7·8·15) 그대로라 가져오는 쪽이 조각 하나로 읽는다.
 *   배치: 사이즈마다 한 줄(위에서 아래로 o.sizes 순서), 줄 맨 위에 사이즈 이름 글자(15번). 기준 사이즈는 글자에 BASE를 붙인다.
 * - sizeLayers:true 면 블록 안 레이어를 사이즈별로 나눈다(1_S·14_S·7_S·8_S·15_S) — 사이즈 켜고 끄기가 필요한 프로그램용. 기본은 번호 레이어 유지.
 * - 그레이드 룰 표(점별 dx·dy)는 쓰지 않는다: 사이즈마다 완성 조각을 그대로 담는다(룰 표를 못 읽는 프로그램도 열린다, td-02 2절).
 * - g는 garments[baseSize]가 없을 때 기준 사이즈로 쓴다. 모든 사이즈의 조각 id 목록이 같아야 한다.
 * @returns { dxf, pieces:[{ size, base, id, block, qty, hasSA, cutLen, cutArea, seamLen, seamArea, notches, origin, w, h }], sizes, baseSize, layers }
 */
function gradedGarmentsToDxf(g, o) {
  const sizes = o.sizes.map((s) => clean(s)).filter(Boolean), baseSize = clean(o.baseSize || 'M') || 'M', gap = o.gap ?? 60
  if (!sizes.length || new Set(sizes).size !== sizes.length) throw new Error('sizes: 비었거나 중복')
  if (/[^A-Za-z0-9]/.test(sizes.join(''))) throw new Error('sizes: 영문·숫자만(블록·레이어 이름에 들어간다)')
  const gs = { ...(o.garments || {}) }
  if (!gs[baseSize] && g) gs[baseSize] = g
  for (const s of sizes) if (!gs[s]) throw new Error(`사이즈 ${s}의 패턴(garments.${s})이 없다`)
  const ids = (x) => x.pieces.filter((p) => !p.mirrorOf).map((p) => p.id).join()
  for (const s of sizes) if (ids(gs[s]) !== ids(gs[sizes[0]])) throw new Error(`사이즈 ${s}의 조각 목록이 ${sizes[0]}와 다르다`)
  const LN = (n, s) => (o.sizeLayers ? `${n}_${s}` : n)
  const w = new W()
  w.g(0, 'SECTION'); w.g(2, 'HEADER'); w.g(9, '$ACADVER'); w.g(1, 'AC1009'); w.g(9, '$MEASUREMENT'); w.g(70, 1); w.g(0, 'ENDSEC')
  const base = [['1', 7], ['7', 3], ['8', 1], ['14', 5], ['15', 8]]
  if (sizes.some((s) => gs[s].pieces.some((p) => (p.placeMarks || []).some((m) => m.kind === 'drill')))) base.push(['13', 2]) // 12/14 T1: 구멍 점이 있을 때만
  const layers = o.sizeLayers ? sizes.flatMap((s) => base.map(([n, c]) => [LN(n, s), c])).concat([['15', 8]]) : base
  w.g(0, 'SECTION'); w.g(2, 'TABLES'); w.g(0, 'TABLE'); w.g(2, 'LAYER'); w.g(70, layers.length)
  for (const [n, c] of layers) { w.g(0, 'LAYER'); w.g(2, n); w.g(70, 0); w.g(62, c); w.g(6, 'CONTINUOUS') }
  w.g(0, 'ENDTAB'); w.g(0, 'ENDSEC')
  const info = []
  w.g(0, 'SECTION'); w.g(2, 'BLOCKS')
  for (const size of sizes) {
    const gg = gs[size], isBase = size === baseSize
    for (const pc of gg.pieces.filter((p) => !p.mirrorOf)) {
      const geo = pieceGeometry(pc, gg, { withSA: o.sa !== false }), bb = geo.bbox
      const T = (p) => [p[0] - bb.x0, bb.y1 - p[1]]
      const pid = clean(pc.id).toUpperCase().replace(/[^A-Z0-9_]/g, '_'), name = `${pid}_${size.toUpperCase()}`
      w.g(0, 'BLOCK'); w.g(8, '0'); w.g(2, name); w.g(70, 0); w.g(10, 0); w.g(20, 0); w.g(30, 0)
      w.poly(LN(DXF_LAYERS.cut, size), geo.cut.map(T), true)
      if (geo.hasSA) w.poly(LN(DXF_LAYERS.seam, size), geo.seam.map(T), true)
      w.line(LN(DXF_LAYERS.grain, size), T(geo.grain[0]), T(geo.grain[1]))
      for (const [a, b] of geo.notches) w.line(LN(DXF_LAYERS.notch, size), T(a), T(b))
      innerMarks(w, geo, T, (n) => LN(n, size))
      const gl = T(geo.grain[1])
      w.text(LN(DXF_LAYERS.text, size), [gl[0] + 8, gl[1] - 12], 12, `${clean(pc.id)} ${size} QTY ${geo.qty}${pc.cut?.onFold ? ' FOLD' : ''}${isBase ? ' BASE' : ''}`)
      w.g(0, 'ENDBLK'); w.g(8, '0')
      info.push({ size, base: isBase, id: pc.id, block: name, qty: geo.qty, hasSA: geo.hasSA, onFold: pc.cut?.onFold || null, cutLen: polyPerimeter(geo.cut), cutArea: Math.abs(polyArea(geo.cut)), seamLen: polyPerimeter(geo.seam), seamArea: Math.abs(polyArea(geo.seam)), notches: geo.notches.length, origin: null, w: bb.x1 - bb.x0, h: bb.y1 - bb.y0 })
    }
  }
  w.g(0, 'ENDSEC')
  // 배치: 줄 = 사이즈. 줄 높이는 전 사이즈 최대 조각 높이 + 글자 칸
  const maxH = Math.max(...info.map((p) => p.h)), pitch = maxH + gap + 40
  sizes.forEach((size, row) => { let X = 0; for (const it of info.filter((p) => p.size === size)) { it.origin = [X, -row * pitch]; X += it.w + gap } })
  w.g(0, 'SECTION'); w.g(2, 'ENTITIES')
  for (const it of info) { w.g(0, 'INSERT'); w.g(8, '0'); w.g(2, it.block); w.g(10, it.origin[0]); w.g(20, it.origin[1]); w.g(30, 0) }
  sizes.forEach((size, row) => w.text(LN('15', size), [0, -row * pitch + maxH + 12], 20, `SIZE ${size}${size === baseSize ? ' BASE' : ''}`))
  w.text('15', [0, maxH + 52], 14, `GRADED ${sizes.join(' ')} BASE ${baseSize}`)
  w.g(0, 'ENDSEC'); w.g(0, 'EOF')
  return { dxf: brandPre(o) + w.o.join('\r\n') + '\r\n', pieces: info, sizes, baseSize, layers: layers.map(([n]) => n) }
}
