// 제작용 패턴 PDF(12/11 N2): 집 인쇄 A4·US Letter 타일 / 복사집 A0 / 프로젝터. 엔진 조각 기하(export/dxf.mjs pieceGeometry)를 그대로 쓴다 — 1:1, mm.
// 관례(docs/night-1211.md N2 벤치마크): 쪽 격자 번호(행 글자 + 열 숫자, A1·A2…), 회색 자를 선(맞대기), 이웃 쪽과 반쪽 마름모 맞춤 표시,
// 1쪽 = 쪽 지도 + 10cm·4in 테스트 칸 + 선 범례 + 조각 목록, 빈 쪽은 건너뜀(지도에 표시), 사이즈는 한 사이즈 또는 여러 사이즈 겹침(선 종류 + 레이어).
// 골선 조각(onFold, 좌우 대칭)은 반쪽만 싣고 골선 표시(종이 절약, 상용 관례). 대칭이 1mm 넘게 어긋나면 통째로 싣는다.
// 기존 1:1 SVG·타일 SVG·DXF 경로는 건드리지 않는다(읽기만).
import { brandHead, brandShort } from '../draft/brand.mjs' // 12/14 B1 서비스 브랜드 표기
import { pieceGeometry, polyArea } from './dxf.mjs'
import { PdfDoc, Pen, textWidthMm } from './pdf-writer.mjs'

export const PAPERS = {
  a4: { id: 'a4', name: 'A4', w: 210, h: 297, margin: 10 },
  letter: { id: 'letter', name: 'US LETTER', w: 215.9, h: 279.4, margin: 10 },
  a0: { id: 'a0', name: 'A0', w: 841, h: 1189, margin: 15 },
}
export const INCH = 25.4
export const PROJECTOR_WEIGHTS = { thin: 0.5, mid: 1.0, thick: 1.5 } // 흰 선 굵기(mm)
// 사이즈별 선 종류(mm 대시). 기준 사이즈는 실선. 흑백 인쇄에서도 구분되게 대시 길이·점을 바꾼다
const DASHES = [[], [6, 2], [1.2, 1.6], [6, 1.6, 1.2, 1.6], [10, 2.5], [3, 3], [6, 1.6, 1.2, 1.6, 1.2, 1.6], [2, 1]]
const NAMES = { front: 'FRONT', back: 'BACK', sleeveR: 'SLEEVE', neckband: 'NECKBAND', frontR: 'RIGHT FRONT', frontL: 'LEFT FRONT', yoke: 'YOKE', cuffR: 'CUFF', collarStand: 'COLLAR STAND', collar: 'COLLAR', placketOver: 'SLEEVE PLACKET (OVER)', placketUnder: 'SLEEVE PLACKET (UNDER)', pocket: 'POCKET', flap: 'POCKET FLAP' }
const FOLD_NAME = { cf: 'CF', cb: 'CB' }
const ITEM_NAME = { tshirt: 'T-SHIRT', shirt: 'DRESS SHIRT' }
const GAP = 12 // 조각 사이 여백(mm)

const clean = (s) => String(s ?? '').replace(/[^\x20-\x7e]/g, '').trim()
export const pieceName = (pc) => pc.exportName || NAMES[pc.id] || clean(pc.id).replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase()
const bboxOf = (P) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of P) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y } return { x0, y0, x1, y1 } }

/** 반평면 x ≥ cx 로 다각형 자르기(Sutherland–Hodgman, 오목해도 반평면은 맞다) */
function clipRight(P, cx) {
  const out = []
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], ain = a[0] >= cx - 1e-9, bin = b[0] >= cx - 1e-9
    if (ain) out.push(a)
    if (ain !== bin) { const t = (cx - a[0]) / (b[0] - a[0]); out.push([cx, a[1] + (b[1] - a[1]) * t]) }
  }
  return out
}
/** 좌우 대칭인가: x = cx 기준으로 거울 비춘 점이 반대편 선 위에 있나(면적 반반 + 최대 거리) */
function symmetricAbout(P, cx) {
  const R = clipRight(P, cx), L = clipRight(P.map(([x, y]) => [2 * cx - x, y]), cx)
  const aR = Math.abs(polyArea(R)), aL = Math.abs(polyArea(L)), aT = Math.abs(polyArea(P))
  return Math.abs(aR - aL) / aT < 0.002
}
/** 골선 위의 y 범위(다각형과 x = cx의 교차) */
function foldSpan(P, cx) {
  const ys = []
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if (Math.abs(a[0] - cx) < 1e-6) ys.push(a[1]); if ((a[0] - cx) * (b[0] - cx) < 0) ys.push(a[1] + ((b[1] - a[1]) * (cx - a[0])) / (b[0] - a[0])) }
  return ys.length ? [Math.min(...ys), Math.max(...ys)] : null
}

/** 결방향선 길이를 조각 안쪽으로: 결 방향으로 잰 봉제선 길이의 70%를 넘지 않게(가운데·방향 그대로) */
function fitGrain([a, b], seam) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!L) return [a, b]
  const ux = (b[0] - a[0]) / L, uy = (b[1] - a[1]) / L, cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2
  // 가운데를 지나는 결 방향 직선이 봉제선과 만나는 구간(가운데에서 가장 가까운 양쪽)
  let lo = -Infinity, hi = Infinity
  for (let i = 0; i < seam.length; i++) {
    const p = seam[i], q = seam[(i + 1) % seam.length], ex = q[0] - p[0], ey = q[1] - p[1], den = ux * ey - uy * ex
    if (Math.abs(den) < 1e-12) continue
    const t = ((p[0] - cx) * ey - (p[1] - cy) * ex) / den, u = ((p[0] - cx) * uy - (p[1] - cy) * ux) / den
    if (u < -1e-9 || u > 1 + 1e-9) continue
    if (t > 0 && t < hi) hi = t; if (t < 0 && t > lo) lo = t
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) return [a, b]
  const half = Math.min(L / 2, 0.7 * hi, 0.7 * -lo)
  return [[cx - ux * half, cy - uy * half], [cx + ux * half, cy + uy * half]]
}

/**
 * 조각 세트: 사이즈마다 같은 조각을 겹쳐(골선 조각은 골선, 나머지는 가운데 맞춤) 하나의 상자로.
 * @param garments { [size]: garment } · sizes 순서 · base 기준(실선) 사이즈
 * @returns { item, pieces:[{ id, name, qty, fold, onFold, hasSA, sa, w, h, grainAngle, sizes:[{ size, cut, seam, notches, grain, foldX, span }] }] }
 */
export function patternSet(garments, { sizes, base, half = true } = {}) {
  sizes = sizes || Object.keys(garments)
  base = base && garments[base] ? base : sizes[0]
  const g0 = garments[base]
  const list = g0.pieces.filter((p) => !p.mirrorOf)
  const pieces = []
  for (const pc0 of list) {
    const per = []
    for (const s of sizes) {
      const g = garments[s], pc = g.pieces.find((p) => p.id === pc0.id)
      if (!pc) continue
      const geo = pieceGeometry(pc, g, { withSA: true }), sb = bboxOf(geo.seam), cx = (sb.x0 + sb.x1) / 2
      per.push({ size: s, pc, geo, cx, cy: (sb.y0 + sb.y1) / 2, sym: !!pc.cut?.onFold && symmetricAbout(geo.seam, cx) && symmetricAbout(geo.cut, cx) })
    }
    const fold = half && per.every((p) => p.sym) ? pc0.cut.onFold : null
    const ref = per.find((p) => p.size === base) || per[0]
    const out = per.map((p) => {
      // 맞춤: 골선 조각은 골선 x를, 나머지는 봉제선 상자 가운데를 기준 사이즈에 맞춘다(세로는 둘 다 가운데)
      const dx = ref.cx - p.cx, dy = ref.cy - p.cy, T = ([x, y]) => [x + dx, y + dy]
      let cut = p.geo.cut.map(T), seam = p.geo.seam.map(T), notches = p.geo.notches.map(([a, b]) => [T(a), T(b)]), grain = p.geo.grain.map(T)
      // 12/14 T1: 부자재 자리(안쪽 선 · 구멍). 없으면 null(기존 출력 그대로)
      let inner = p.geo.inner ? { lines: p.geo.inner.lines.map((l) => ({ ...l, pts: l.pts.map(T) })), drills: p.geo.inner.drills.map((d) => ({ ...d, at: T(d.at) })) } : null
      const fx = ref.cx
      if (fold) {
        cut = clipRight(cut, fx); seam = clipRight(seam, fx)
        notches = notches.filter(([a]) => a[0] >= fx - 0.5)
        // 골선 반쪽만 인쇄: 왼쪽 반에 있는 자리는 골선에 거울로 옮겨 그리고 '한쪽만' 표시(실제 옷에서는 한쪽에만 단다)
        if (inner) { const M = ([x, y]) => [2 * fx - x, y], left = (P) => P.every(([x]) => x < fx + 0.5)
          inner = { lines: inner.lines.map((l) => (left(l.pts) ? { ...l, pts: l.pts.map(M), mirrored: true } : l)), drills: inner.drills.map((d) => (d.at[0] < fx ? { ...d, at: M(d.at), mirrored: true } : d)) } }
        const gb = bboxOf(cut), gx = fx + (gb.x1 - fx) * 0.45, half2 = (grain[1][1] - grain[0][1]) / 2, gcy = (grain[0][1] + grain[1][1]) / 2
        grain = [[gx, gcy - half2], [gx, gcy + half2]]
      }
      grain = fitGrain(grain, seam)
      return { size: p.size, cut, seam, notches, grain, foldX: fold ? fx : null, span: fold ? foldSpan(cut, fx) : null, ...(inner ? { inner } : {}) }
    })
    // 상자를 (0,0)으로
    const bb = bboxOf(out.flatMap((o) => o.cut)), sh = ([x, y]) => [x - bb.x0, y - bb.y0]
    for (const o of out) { o.cut = o.cut.map(sh); o.seam = o.seam.map(sh); o.notches = o.notches.map(([a, b]) => [sh(a), sh(b)]); o.grain = o.grain.map(sh); if (o.inner) o.inner = { lines: o.inner.lines.map((l) => ({ ...l, pts: l.pts.map(sh) })), drills: o.inner.drills.map((d) => ({ ...d, at: sh(d.at) })) }; if (o.foldX != null) o.foldX -= bb.x0; if (o.span) o.span = o.span.map((y) => y - bb.y0) }
    const sd = pc0.seamAllowance || {}, partner = g0.pieces.find((q) => q.mirrorOf === pc0.id)
    pieces.push({
      id: pc0.id, name: pieceName(pc0), qty: ref.geo.qty, mirrorPair: !!partner, fold, onFold: pc0.cut?.onFold || null, hasSA: ref.geo.hasSA,
      sa: { seam: sd.default || 0, hem: sd.hem || 0 }, grainAngle: pc0.grain?.angle ?? 0,
      w: bb.x1 - bb.x0, h: bb.y1 - bb.y0, sizes: out,
    })
  }
  return { item: g0.item, base, sizes: per0(sizes, garments), pieces }
}
const per0 = (sizes, garments) => sizes.filter((s) => garments[s])

/** 조각 90° 돌리기(시계 방향, y 아래). 골선 조각은 돌리지 않는다(골선을 세로로 둔다) */
function rot90(p) {
  const R = ([x, y]) => [p.h - y, x]
  return { ...p, w: p.h, h: p.w, rotated: true, sizes: p.sizes.map((s) => ({ ...s, cut: s.cut.map(R), seam: s.seam.map(R), notches: s.notches.map(([a, b]) => [R(a), R(b)]), grain: s.grain.map(R), ...(s.inner ? { inner: { lines: s.inner.lines.map((l) => ({ ...l, pts: l.pts.map(R) })), drills: s.inner.drills.map((d) => ({ ...d, at: R(d.at) })) } } : {}) })) }
}
/**
 * 스카이라인 채우기(아래-왼쪽 우선): 폭 W 안에서 조각마다 가장 낮게 놓이는 자리. 골선 없는 조각은 90° 돌려 보기도 한다.
 * H가 있으면 넘칠 때 새 장. top = 장마다 시작 높이(첫 장 머리 띠).
 * @returns { place:[{ x, y, rot, sheet }], w, h, sheets }
 */
export function skylinePack(pieces, W, o = {}) {
  // 두 방식(돌리기 허용 / 안 함)을 다 해 보고 장 수 → 전체 높이가 작은 쪽
  if (o.rotate === false || o.single) return skylineOnce(pieces, W, o)
  const a = skylineOnce(pieces, W, { ...o, rotate: true }), b = skylineOnce(pieces, W, { ...o, rotate: false })
  return b.sheets < a.sheets || (b.sheets === a.sheets && b.h <= a.h) ? b : a
}
function skylineOnce(pieces, W, { gap = GAP, H = Infinity, top = [0], rotate = true } = {}) {
  const order = pieces.map((p, i) => i).sort((a, b) => Math.max(pieces[b].w, pieces[b].h) - Math.max(pieces[a].w, pieces[a].h) || pieces[b].w * pieces[b].h - pieces[a].w * pieces[a].h || a - b)
  const place = new Array(pieces.length)
  const fresh = (k) => [{ x: 0, w: W + gap, y: top[k] ?? 0 }]
  const skies = [fresh(0)]
  const fit = (sk, w, h) => { // 가장 낮은 자리
    let best = null
    for (let i = 0; i < sk.length; i++) {
      const x = sk[i].x; if (x + w > W + 1e-6) break
      let y = 0, j = i, span = 0
      while (span < w + gap - 1e-6 && j < sk.length) { y = Math.max(y, sk[j].y); span += sk[j].w; j++ }
      if (span < w + gap - 1e-6) continue
      if (!best || y + h < best.y + best.h - 1e-6 || (Math.abs(y + h - best.y - best.h) < 1e-6 && x < best.x)) best = { x, y, h }
    }
    return best
  }
  const put = (sk, x, y, w, h) => {
    const nx = x + w + gap, out = []
    for (const s of sk) {
      const s0 = s.x, s1 = s.x + s.w
      if (s1 <= x || s0 >= nx) { out.push(s); continue }
      if (s0 < x) out.push({ x: s0, w: x - s0, y: s.y })
      if (s1 > nx) out.push({ x: nx, w: s1 - nx, y: s.y })
    }
    out.push({ x, w: nx - x, y: y + h + gap }); out.sort((a, b) => a.x - b.x)
    const m = []; for (const s of out) { const l = m[m.length - 1]; if (l && Math.abs(l.y - s.y) < 1e-9 && Math.abs(l.x + l.w - s.x) < 1e-9) l.w += s.w; else m.push({ ...s }) }
    return m
  }
  const bestIn = (sk, opts) => { let pick = null; for (const o of opts) { if (o.w > W + 1e-6) continue; const f = fit(sk, o.w, o.h); if (f && (!pick || f.y + o.h < pick.y + pick.o.h - 1e-6)) pick = { ...f, o } } return pick }
  for (const i of order) {
    const p = pieces[i], opts = [{ rot: false, w: p.w, h: p.h }]
    if (rotate && !p.fold && Math.abs(p.w - p.h) > 1) opts.push({ rot: true, w: p.h, h: p.w })
    // 앞 장부터 들어가는 첫 장(H 안)에. 어디에도 안 들어가면 새 장
    let pick = null, sheet = -1
    for (let k = 0; k < skies.length && !pick; k++) { const f = bestIn(skies[k], opts); if (f && f.y + f.o.h <= H + 1e-6) { pick = f; sheet = k } }
    if (!pick) {
      if (H === Infinity) { sheet = 0; pick = bestIn(skies[0], opts) || { x: 0, y: skies[0].reduce((m, s) => Math.max(m, s.y), 0), o: opts[0] } }
      else { skies.push(fresh(skies.length)); sheet = skies.length - 1; pick = bestIn(skies[sheet], opts) || { x: 0, y: top[sheet] ?? 0, o: opts[0] } } // 장보다 큰 조각: 그대로(잘려도 표시)
    }
    place[i] = { x: pick.x, y: pick.y, rot: pick.o.rot, sheet }
    skies[sheet] = put(skies[sheet], pick.x, pick.y, pick.o.w, pick.o.h)
  }
  const h = Math.max(0, ...place.map((q, i) => q.y + (q.rot ? pieces[i].w : pieces[i].h)))
  return { place, w: W, h, sheets: skies.length }
}
/** 예전 이름(선반) — 스카이라인으로 */
export const shelfPack = (pieces, W, o = {}) => skylinePack(pieces, W, o)

// 선분 ↔ 직사각형 교차(Liang–Barsky)
function segHitsRect(a, b, r) {
  let t0 = 0, t1 = 1; const dx = b[0] - a[0], dy = b[1] - a[1]
  const p = [-dx, dx, -dy, dy], q = [a[0] - r.x0, r.x1 - a[0], a[1] - r.y0, r.y1 - a[1]]
  for (let k = 0; k < 4; k++) { if (p[k] === 0) { if (q[k] < 0) return false } else { const t = q[k] / p[k]; if (p[k] < 0) { if (t > t1) return false; if (t > t0) t0 = t } else { if (t < t0) return false; if (t < t1) t1 = t } } }
  return true
}
const ptIn = (P, p) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > p[1]) !== (P[j][1] > p[1]) && p[0] < ((P[j][0] - P[i][0]) * (p[1] - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c }
/** 조각(캔버스 좌표 다각형)이 직사각형 r에 걸치나 */
function polyTouchesRect(P, r) {
  for (let i = 0; i < P.length; i++) if (segHitsRect(P[i], P[(i + 1) % P.length], r)) return true
  return ptIn(P, [(r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2])
}

/** 캔버스 배치: 조각마다 { x, y } + 캔버스 좌표 다각형 */
function placed(set, pack, ox = 0, oy = 0) {
  return set.pieces.map((p, i) => ({ p: pack.place[i].rot ? rot90(p) : p, x: pack.place[i].x + ox, y: pack.place[i].y + oy, sheet: pack.place[i].sheet }))
}
const mv = (P, x, y) => P.map(([a, b]) => [a + x, b + y])

/** A4·Letter 타일 계획: 열 수를 바꿔 보며 인쇄할 쪽(빈 쪽 제외)이 가장 적은 배치 */
export function tileLayout(set, paper = PAPERS.a4) {
  const cw = paper.w - 2 * paper.margin, ch = paper.h - 2 * paper.margin, pad = 6
  const maxW = Math.max(...set.pieces.map((p) => p.w))
  let best = null
  for (let cols = Math.max(1, Math.ceil((maxW + 2 * pad) / cw)); cols <= 10; cols++) for (const rotate of [false, true]) {
    const pack = skylinePack(set.pieces, cols * cw - 2 * pad, { rotate, single: true })
    const rows = Math.max(1, Math.ceil((pack.h + 2 * pad) / ch))
    const items = placed(set, pack, pad, pad)
    const tiles = []
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const rc = { x0: c * cw, y0: r * ch, x1: (c + 1) * cw, y1: (r + 1) * ch }
      const used = items.some((it) => it.p.sizes.some((s) => polyTouchesRect(mv(s.cut, it.x, it.y), rc)))
      tiles.push({ r, c, id: `${String.fromCharCode(65 + r)}${c + 1}`, ox: rc.x0, oy: rc.y0, used })
    }
    const used = tiles.filter((t) => t.used).length
    if (!best || used < best.used || (used === best.used && tiles.length < best.tiles.length)) best = { cols, rows, cw, ch, tiles, items, used, pack }
  }
  let no = 2 // 1쪽 = 지도·테스트 칸
  for (const t of best.tiles) t.page = t.used ? no++ : null
  return { paper, ...best, pages: best.used + 1 }
}

// ---------- 그리기 ----------
const fmtSA = (p) => (p.hasSA ? `SA ${p.sa.seam} MM${p.sa.hem && p.sa.hem !== p.sa.seam ? ` / HEM ${p.sa.hem} MM` : ''} INCLUDED` : 'NO SA (CUT ON LINE)')
const cutText = (p) => (p.fold ? `CUT ${p.qty} ON FOLD` : `CUT ${p.qty}${p.mirrorPair ? ` (${p.qty / 2} MIRROR PAIR${p.qty > 2 ? 'S' : ''})` : ''}`)

/**
 * 조각 하나를 펜에 그린다(캔버스 → 쪽: tx, ty 더하기).
 * st: { ink 선 회색(0 검정 · 1 흰), cutW, seamW, label pt, layers:{size:key}, base, styles:{size:dash} }
 */
function drawPiece(pen, it, tx, ty, st, meta) {
  const { p } = it, X = it.x + tx, Y = it.y + ty, T = (P) => mv(P, X, Y)
  const multi = p.sizes.length > 1
  pen.save().cap(0).join(1)
  // 사이즈마다 컷선(+ 한 사이즈면 봉제선)
  for (const s of p.sizes) {
    if (st.layers) pen.layer(st.layers[s.size])
    const isBase = s.size === st.base, dash = multi ? st.styles[s.size] : []
    pen.begin('Cut', { P: p.id, S: s.size })
    pen.stroke(st.ink).width(st.cutW * (multi && !isBase ? 0.8 : 1)).dash(dash)
    drawOpenAtFold(pen, T(s.cut), s.foldX == null ? null : s.foldX + X)
    pen.end()
    if (!multi && p.hasSA) { pen.begin('Seam', { P: p.id, S: s.size }); pen.stroke(st.ink2).width(st.seamW).dash([2.5, 1.5]); drawOpenAtFold(pen, T(s.seam), s.foldX == null ? null : s.foldX + X); pen.end() }
    // 노치: 기준 사이즈 굵게, 다른 사이즈는 같은 굵기 짧은 선
    pen.stroke(st.ink).width(st.cutW).dash([])
    for (const [a, b] of s.notches) { pen.begin('Notch', { P: p.id, S: s.size }); pen.line(T([a])[0], T([b])[0]); pen.end() }
    if (s.inner && (isBase || !multi)) { // 12/14 T1: 부자재 자리(기준 사이즈만): 점선 + 구멍 십자 · 거울로 옮긴 자리는 'ONE SIDE'
      pen.begin('Place', { P: p.id, S: s.size }).stroke(st.ink).width(st.seamW * 1.3).dash([3, 1.6])
      for (const l of s.inner.lines) pen.poly(T(l.pts), { closed: l.closed })
      pen.dash([])
      for (const d of s.inner.drills) { const [c] = T([d.at]), r = Math.max(1.5, (d.d || 4) / 2); pen.line([c[0] - r, c[1]], [c[0] + r, c[1]]); pen.line([c[0], c[1] - r], [c[0], c[1] + r]) }
      pen.end()
      const lab = s.inner.lines.find((l) => l.closed && l.pts.length > 2)
      if (lab) { const xs = T(lab.pts).map((q) => q[0]), ys = T(lab.pts).map((q) => q[1]); pen.text(Math.min(...xs), Math.min(...ys) - 1.5, `${String(lab.role || '').replace(/([a-z])([A-Z])/g, '$1 $2').toUpperCase()} PLACEMENT${lab.mirrored ? ' (ONE SIDE)' : ''}`, { size: 5.5, gray: st.ink }) }
    }
    if (multi) { // 사이즈 이름을 컷선 가까이(조각 아래 끝 근처)에
      const bb = bboxOf(s.cut), lowest = s.cut.reduce((m, q) => (q[1] > m[1] ? q : m), s.cut[0])
      pen.text(lowest[0] + X + 2, Math.min(bb.y1 + Y - 1.2, lowest[1] + Y - 1.2), s.size, { size: 6, bold: isBase, gray: st.ink })
    }
    if (st.layers) pen.end()
  }
  // 골선(기준 사이즈 기준): 점선 + 괄호 화살표 + 글자
  const b = p.sizes.find((s) => s.size === st.base) || p.sizes[0]
  if (b.foldX != null && b.span) {
    const spans = p.sizes.filter((s) => s.span), fx = b.foldX + X, ya = Math.min(...spans.map((s) => s.span[0])) + Y, yb = Math.max(...spans.map((s) => s.span[1])) + Y // 모든 사이즈를 덮는 골선
    pen.begin('Fold', { P: p.id }).stroke(st.ink).width(st.cutW * 1.4).dash([8, 2, 1.5, 2]).line([fx, ya], [fx, yb]).end()
    const h = yb - ya, a1 = ya + h * 0.25, a2 = yb - h * 0.25, ar = 10
    pen.stroke(st.ink).width(st.seamW * 1.2).dash([]).poly([[fx, a1], [fx + ar, a1], [fx + ar, a2], [fx, a2]])
    pen.poly([[fx + 2.5, a1 - 1.6], [fx, a1], [fx + 2.5, a1 + 1.6]]).poly([[fx + 2.5, a2 - 1.6], [fx, a2], [fx + 2.5, a2 + 1.6]])
    pen.text(fx + ar + 3, (a1 + a2) / 2, `PLACE ON FOLD (${FOLD_NAME[p.fold] || 'FOLD'})`, { size: 7, bold: true, rot: 90, align: 'center', gray: st.ink })
  }
  // 결방향선: 양 끝 화살
  const [g1, g2] = T(b.grain), L = Math.hypot(g2[0] - g1[0], g2[1] - g1[1]), ux = (g2[0] - g1[0]) / L, uy = (g2[1] - g1[1]) / L, ah = 4, aw = 1.8
  pen.begin('Grain', { P: p.id }).stroke(st.ink).width(st.seamW * 1.5).dash([]).line(g1, g2)
  pen.poly([[g1[0] + ux * ah - uy * aw, g1[1] + uy * ah + ux * aw], g1, [g1[0] + ux * ah + uy * aw, g1[1] + uy * ah - ux * aw]])
  pen.poly([[g2[0] - ux * ah - uy * aw, g2[1] - uy * ah + ux * aw], g2, [g2[0] - ux * ah + uy * aw, g2[1] - uy * ah - ux * aw]]).end()
  // 이름 글자: 결선 옆
  const lines = [[p.name, 10, true], [multi ? `SIZE ${p.sizes.map((s) => s.size).join(' ')}` : `SIZE ${b.size}`, 7.5, false], [cutText(p), 7.5, true], [fmtSA(p), 6.5, false], [meta, 6, false], ['GRAINLINE', 5.5, false]]
  const cx = (g1[0] + g2[0]) / 2, cy = (g1[1] + g2[1]) / 2, vertical = Math.abs(uy) > Math.abs(ux)
  const lh = (pt) => (pt / 72) * INCH * 1.35, H = lines.reduce((s, l) => s + lh(l[1]), 0)
  let x = vertical ? cx + 4 : cx - Math.min(60, p.w * 0.3), y = vertical ? cy - H / 2 : cy + 3
  if (!vertical && p.h < 70) y = cy + 2.5 // 납작한 조각: 결선 바로 아래
  pen.begin('Label', { P: p.id })
  for (const [s, pt, bold] of lines) { y += lh(pt); pen.text(x, y - lh(pt) * 0.25, s, { size: pt, bold, gray: st.ink }) }
  pen.end().restore()
}
/** 다각형을 그리되 골선 위 변(x = fx)은 빼고 열린 선으로 */
function drawOpenAtFold(pen, P, fx) {
  if (fx == null) return pen.poly(P, { closed: true })
  const on = (q) => Math.abs(q[0] - fx) < 1e-6
  const n = P.length
  let start = 0
  for (let i = 0; i < n; i++) if (on(P[i]) && on(P[(i + 1) % n])) { start = (i + 1) % n; break }
  let cur = [P[start]]
  for (let k = 1; k <= n; k++) {
    const a = P[(start + k - 1) % n], b = P[(start + k) % n]
    if (on(a) && on(b)) { if (cur.length > 1) pen.poly(cur); cur = [b] } else cur.push(b)
  }
  if (cur.length > 1) pen.poly(cur)
}

function styleFor(set, { ink = 0, ink2 = 0.25, cutW = 0.3, seamW = 0.18, layers = null } = {}) {
  const styles = Object.fromEntries(set.sizes.map((s) => [s, s === set.base ? [] : DASHES[1 + ((set.sizes.filter((x) => x !== set.base).indexOf(s)) % (DASHES.length - 1))]]))
  return { ink, ink2, cutW, seamW, layers, base: set.base, styles }
}

/** 테스트 칸: (x, y) 왼쪽 위, side mm. 1cm(또는 1/2in) 눈금 */
function testSquare(pen, x, y, side, label, { ink = 0, step = 10 } = {}) {
  pen.begin('TestSquare', { MM: side, L: label }).stroke(ink).width(0.3).dash([]).rect(x, y, side, side).end()
  pen.stroke(ink).width(0.15)
  for (let k = step; k < side - 1e-6; k += step) { pen.line([x + k, y], [x + k, y + 3]); pen.line([x, y + k], [x + 3, y + k]) }
  pen.text(x + side / 2, y + side / 2 - 1, label, { size: 14, bold: true, align: 'center', gray: ink })
  pen.text(x + side / 2, y + side / 2 + 5, side === 100 ? '100 x 100 MM' : '4 x 4 IN', { size: 7, align: 'center', gray: ink })
}

function legend(pen, x, y, set, st, { ink = 0, maxW = 78 } = {}) {
  const row = (yy, draw, label) => { draw(yy); pen.text(x + 22, yy + 1.2, label, { size: 7, gray: ink }) }
  let yy = y
  pen.text(x, yy, 'LINES', { size: 8, bold: true, gray: ink }); yy += 6
  const multi = set.sizes.length > 1
  if (multi) for (const s of set.sizes) { row(yy, (q) => pen.stroke(ink).width(st.cutW).dash(st.styles[s]).line([x, q], [x + 18, q]).dash([]), `SIZE ${s}${s === set.base ? ' (BASE)' : ''} CUTTING LINE`); yy += 5 }
  else { row(yy, (q) => pen.stroke(ink).width(st.cutW).dash([]).line([x, q], [x + 18, q]), 'CUTTING LINE'); yy += 5; row(yy, (q) => pen.stroke(ink).width(st.seamW).dash([2.5, 1.5]).line([x, q], [x + 18, q]).dash([]), 'SEAM LINE (STITCH)'); yy += 5 }
  row(yy, (q) => pen.stroke(ink).width(st.cutW * 1.4).dash([8, 2, 1.5, 2]).line([x, q], [x + 18, q]).dash([]), 'FOLD LINE'); yy += 5
  row(yy, (q) => { pen.stroke(ink).width(st.seamW * 1.5).dash([]).line([x, q], [x + 18, q]).poly([[x + 4, q - 1.8], [x, q], [x + 4, q + 1.8]]).poly([[x + 14, q - 1.8], [x + 18, q], [x + 14, q + 1.8]]) }, 'GRAINLINE'); yy += 5
  row(yy, (q) => pen.stroke(ink).width(st.cutW).dash([]).line([x + 9, q - 2.5], [x + 9, q + 1]), 'NOTCH (SNIP 3-5 MM)'); yy += 5
  yy = naLines(pen, x, yy, set, { ink, maxW })
  return yy
}

// 12/11 R4c: 그레이딩에서 못 만든 사이즈(set.unavailable = { XS: 'COLLAR 28.1 CM OUTSIDE INPUT RANGE 30-50 CM' })를 사이즈마다 영문 한 줄로. 없으면 아무것도 그리지 않음(바이트 동일)
function naLines(pen, x, y, set, { ink = 0, maxW = 78, size = 6.5 } = {}) {
  let yy = y
  for (const [s, why] of Object.entries(set.unavailable || {})) {
    const t = `${clean(s)} NOT DRAFTED - ${clean(why)}`, w = textWidthMm(t, size, true)
    pen.begin('NotDrafted', { S: clean(s) })
    pen.text(x, yy + 1.2, t, { size: w > maxW ? Math.max(5, size * maxW / w) : size, bold: true, gray: ink })
    pen.end()
    yy += 5
  }
  return yy
}

function pieceList(pen, x, y, set, { ink = 0 } = {}) {
  pen.text(x, y, 'PIECES', { size: 8, bold: true, gray: ink })
  let yy = y + 5.5
  for (const p of set.pieces) { pen.text(x, yy, p.name, { size: 6.5, bold: true, gray: ink }); pen.text(x + 38, yy, cutText(p), { size: 6.5, gray: ink }); yy += 4 }
  return yy
}

// 12/14 B1: meta.brand='papaya'면 머리말 'PAPAYA SLICE · LUNAREA engine …', 조각 안 작은 글자는 짧게 'PAPAYA SLICE …'. brand 없으면 예전 바이트
const metaLine = (meta) => `${brandHead(meta.brand)} ${ITEM_NAME[meta.item] || clean(meta.item).toUpperCase()} V${meta.v}`
const pieceLine = (meta) => `${brandShort(meta.brand)} ${ITEM_NAME[meta.item] || clean(meta.item).toUpperCase()} V${meta.v}`
const docOpt = (meta) => (meta.brand === 'papaya' ? { creator: 'PAPAYA SLICE' } : {})
const sizeLabel = (set) => (set.sizes.length > 1 ? `SIZES ${set.sizes.join(' ')}` : `SIZE ${set.sizes[0]}`)

/**
 * A4 / US Letter 타일 PDF 한 파일. 1쪽 = 쪽 지도 + 테스트 칸(10cm·4in) + 범례 + 조각 목록, 2쪽부터 패턴(빈 쪽 건너뜀).
 * @returns { pdf: Buffer, pages, layout }
 */
export function tiledPdf(set, meta, { paper = PAPERS.a4 } = {}) {
  const L = tileLayout(set, paper), { w: PW, h: PH, margin: m } = paper, { cw, ch } = L
  const doc = new PdfDoc({ title: `${metaLine(meta)} ${sizeLabel(set)} ${paper.name} TILED`, ...docOpt(meta) })
  const layers = set.sizes.length > 1 ? Object.fromEntries(set.sizes.map((s) => [s, doc.addLayer(`SIZE ${s}`)])) : null
  const st = styleFor(set, { layers })
  const pageTotal = L.pages
  // ---- 1쪽: 지도·테스트 칸 ----
  {
    const pen = new Pen(PW, PH), x0 = 12
    pen.text(x0, 18, metaLine(meta), { size: 14, bold: true })
    pen.text(x0, 24.5, `${sizeLabel(set)} · ${paper.name} · ${pageTotal} PAGES (1 + ${L.used} PATTERN) · ${L.rows} ROWS × ${L.cols} COLS`, { size: 8 })
    pen.text(x0, 30, 'PRINT AT 100% / ACTUAL SIZE. CHECK BOTH SQUARES BEFORE PRINTING THE REST.', { size: 7.5, bold: true })
    testSquare(pen, x0, 38, 100, '10 CM')
    testSquare(pen, x0, 38 + 100 + 10, 4 * INCH, '4 IN', { step: INCH / 2 })
    // 지도(오른쪽 열)
    const mx = x0 + 4 * INCH + 8, mw = PW - mx - 10, mh = 95, sc = Math.min(mw / (L.cols * cw), mh / (L.rows * ch))
    pen.text(mx, 40, 'PAGE MAP', { size: 8, bold: true })
    const my = 44
    // 조각 윤곽(회색)
    pen.save().stroke(0.6).width(0.12).dash([])
    for (const it of L.items) { const b = it.p.sizes.find((s) => s.size === set.base) || it.p.sizes[0]; pen.poly(b.cut.map(([x, y]) => [mx + (x + it.x) * sc, my + (y + it.y) * sc]), { closed: true }) }
    pen.restore()
    for (const t of L.tiles) {
      const tx = mx + t.c * cw * sc, ty = my + t.r * ch * sc
      pen.begin('MapTile', { T: t.id, N: t.page || 0 })
      if (t.used) { pen.stroke(0).width(0.25).dash([]).rect(tx, ty, cw * sc, ch * sc); pen.text(tx + 1.2, ty + 4, t.id, { size: 7, bold: true }); pen.text(tx + 1.2, ty + 7.5, `P${t.page}`, { size: 5.5, gray: 0.35 }) }
      else { pen.stroke(0.7).width(0.15).dash([1, 1]).rect(tx, ty, cw * sc, ch * sc).dash([]); pen.text(tx + 1.2, ty + 4, `${t.id} SKIP`, { size: 5.5, gray: 0.6 }) }
      pen.end()
    }
    let ly = my + L.rows * ch * sc + 10
    pen.text(mx, ly, 'ASSEMBLY', { size: 8, bold: true }); ly += 5
    for (const s of ['TRIM ON THE GREY BORDER, BUTT EDGES.', 'MATCH HALF DIAMONDS (A1|A2).', 'ROWS A, B, C... / COLUMNS 1, 2, 3...', 'SKIP pages are blank: not printed.']) { pen.text(mx, ly, s, { size: 6.5 }); ly += 4 }
    ly += 3
    ly = legend(pen, mx, ly, set, st, { maxW: PW - mx - 10 })
    pieceList(pen, mx, ly + 4, set)
    pen.text(PW / 2, PH - 6, `PAGE 1 / ${pageTotal}`, { size: 7, align: 'center', gray: 0.3 })
    doc.addPage(PW, PH, pen)
  }
  // ---- 패턴 쪽 ----
  const at = (r, c) => L.tiles.find((t) => t.r === r && t.c === c)
  for (const t of L.tiles.filter((x) => x.used)) {
    const pen = new Pen(PW, PH)
    pen.begin('Tile', { T: t.id, OX: t.ox, OY: t.oy, M: m })
    // 가운데 큰 쪽 번호(옅은 회색, 패턴 아래)
    pen.text(m + cw / 2, m + ch / 2 + 12, t.id, { size: 90, bold: true, align: 'center', gray: 0.9 })
    pen.save().clipRect(m, m, cw, ch)
    for (const it of L.items) {
      const bx = { x0: it.x - 30, y0: it.y - 30, x1: it.x + it.p.w + 30, y1: it.y + it.p.h + 30 }
      if (bx.x1 < t.ox || bx.x0 > t.ox + cw || bx.y1 < t.oy || bx.y0 > t.oy + ch) continue
      drawPiece(pen, it, m - t.ox, m - t.oy, st, pieceLine(meta))
    }
    pen.restore().end()
    // 자를 선(회색 테두리)
    pen.begin('Trim').stroke(0.55).width(0.2).dash([]).rect(m, m, cw, ch).end()
    // 맞춤 표시: 이웃 쪽이 있는 변 가운데에 반쪽 마름모(맞대면 온 마름모) + 이웃 번호
    const half = (pts) => pen.fill(0.25).stroke(0).width(0.15).poly(pts, { closed: true, op: 'B' })
    const nb = [[t.r, t.c + 1, 'R'], [t.r, t.c - 1, 'L'], [t.r + 1, t.c, 'B'], [t.r - 1, t.c, 'T']]
    for (const [r, c, side] of nb) {
      const n = at(r, c); if (!n || !n.used) continue
      const s = 6, d = 5
      pen.begin('Match', { S: side, N: n.id })
      if (side === 'R') { const x = m + cw, y = m + ch / 2; half([[x, y - s], [x - d, y], [x, y + s]]); pen.text(x - d - 1.5, y + 1.2, `${t.id}|${n.id}`, { size: 6.5, bold: true, align: 'right' }) }
      if (side === 'L') { const x = m, y = m + ch / 2; half([[x, y - s], [x + d, y], [x, y + s]]); pen.text(x + d + 1.5, y + 1.2, `${n.id}|${t.id}`, { size: 6.5, bold: true }) }
      if (side === 'B') { const x = m + cw / 2, y = m + ch; half([[x - s, y], [x, y - d], [x + s, y]]); pen.text(x, y - d - 1.5, `${t.id}|${n.id}`, { size: 6.5, bold: true, align: 'center' }) }
      if (side === 'T') { const x = m + cw / 2, y = m; half([[x - s, y], [x, y + d], [x + s, y]]); pen.text(x, y + d + 3.5, `${n.id}|${t.id}`, { size: 6.5, bold: true, align: 'center' }) }
      pen.end()
    }
    // 바깥 여백 머리말
    pen.text(m, m - 3, `${t.id}`, { size: 9, bold: true })
    pen.text(m + 9, m - 3, `ROW ${String.fromCharCode(65 + t.r)} · COL ${t.c + 1} · PAGE ${t.page} / ${pageTotal}`, { size: 6.5, gray: 0.25 })
    pen.text(m + cw, m - 3, `${metaLine(meta)} · ${sizeLabel(set)} · 100%`, { size: 6.5, align: 'right', gray: 0.25 })
    doc.addPage(PW, PH, pen)
  }
  return { pdf: doc.toBuffer(), pages: pageTotal, layout: L }
}

/** 큰 장(A0 등)에 조각을 자르지 않고 채운다. 첫 장 위쪽은 머리 띠(제목·테스트 칸·범례) */
function sheetPack(set, W, H, headH) {
  const pack = skylinePack(set.pieces, W, { H, top: [headH] })
  const items = placed(set, pack)
  return Array.from({ length: pack.sheets }, (_, k) => ({ items: items.filter((it) => it.sheet === k) }))
}

/** A0 복사집 PDF: A0 세로 한 장(넘치면 여러 장). 조각은 자르지 않는다 */
export function a0Pdf(set, meta, { paper = PAPERS.a0 } = {}) {
  const { w: PW, h: PH, margin: m } = paper, W = PW - 2 * m, H = PH - 2 * m, headH = 140
  const doc = new PdfDoc({ title: `${metaLine(meta)} ${sizeLabel(set)} A0`, ...docOpt(meta) })
  const layers = set.sizes.length > 1 ? Object.fromEntries(set.sizes.map((s) => [s, doc.addLayer(`SIZE ${s}`)])) : null
  const st = styleFor(set, { layers })
  const sheets = sheetPack(set, W, H, headH)
  sheets.forEach((sh, k) => {
    const pen = new Pen(PW, PH)
    if (k === 0) {
      pen.text(m, m + 8, metaLine(meta), { size: 22, bold: true })
      pen.text(m, m + 16, `${sizeLabel(set)} · A0 COPY SHOP FILE · ${sheets.length} SHEET${sheets.length > 1 ? 'S' : ''} · PRINT AT 100% (NO SCALING)`, { size: 11 })
      testSquare(pen, m, m + 24, 100, '10 CM')
      testSquare(pen, m + 112, m + 24, 4 * INCH, '4 IN', { step: INCH / 2 })
      const ly = legend(pen, m + 230, m + 28, set, st, { maxW: 96 })
      pieceList(pen, m + 330, m + 28, set)
      void ly
    }
    pen.save().clipRect(m, m, W, H)
    for (const it of sh.items) drawPiece(pen, it, m, m, st, pieceLine(meta))
    pen.restore()
    pen.text(PW - m, PH - m / 2, `SHEET ${k + 1} / ${sheets.length} · ${metaLine(meta)} · ${sizeLabel(set)} · 100%`, { size: 9, align: 'right', gray: 0.3 })
    doc.addPage(PW, PH, pen)
  })
  return { pdf: doc.toBuffer(), pages: sheets.length, sheets }
}

/**
 * 프로젝터 PDF: 검은 바탕 + 굵은 흰 선(굵기 선택) + 10cm 격자 + 10cm 보정 칸. 한 쪽(원단 폭 150cm 안에 채움).
 * 레이어: GRID 10CM · 사이즈(여럿이면 사이즈마다, 하나면 PATTERN). 바탕은 레이어 밖(항상 검정).
 */
export function projectorPdf(set, meta, { weight = 'mid', widthMm = 1400 } = {}) {
  const lw = PROJECTOR_WEIGHTS[weight] ?? (Number(weight) > 0 ? Number(weight) : PROJECTOR_WEIGHTS.mid)
  const m = 20, headH = 200
  const pack = shelfPack(set.pieces, widthMm)
  const W = Math.ceil((Math.max(pack.w, 4 * INCH + 240) + 2 * m) / 100) * 100, H = Math.ceil((pack.h + headH + 2 * m) / 100) * 100 // 10cm 격자가 쪽 가장자리에 맞게
  const doc = new PdfDoc({ title: `${metaLine(meta)} ${sizeLabel(set)} PROJECTOR`, ...docOpt(meta) })
  const grid = doc.addLayer('GRID 10 CM')
  const layers = Object.fromEntries(set.sizes.map((s) => [s, doc.addLayer(set.sizes.length > 1 ? `SIZE ${s}` : 'PATTERN')]))
  const st = styleFor(set, { ink: 1, ink2: 0.8, cutW: lw, seamW: Math.max(0.25, lw * 0.45), layers })
  const pen = new Pen(W, H)
  pen.fill(0).rect(0, 0, W, H, 'f')
  pen.layer(grid).stroke(0.38).width(0.3).dash([])
  for (let x = 0; x <= W + 1e-6; x += 100) pen.line([x, 0], [x, H])
  for (let y = 0; y <= H + 1e-6; y += 100) pen.line([0, y], [W, y])
  pen.end()
  // 보정 칸: 격자 첫 칸과 같은 자리(100,100)~(200,200)에 굵은 흰 칸
  pen.begin('TestSquare', { MM: 100, L: '10 CM' }).stroke(1).width(Math.max(0.5, lw)).rect(100, 100, 100, 100).end()
  pen.text(150, 152, '10 CM', { size: 18, bold: true, align: 'center', gray: 1 })
  pen.text(150, 160, 'CALIBRATE TO THIS SQUARE', { size: 7, align: 'center', gray: 0.85 })
  pen.text(220, 110, metaLine(meta), { size: 20, bold: true, gray: 1 })
  pen.text(220, 119, `${sizeLabel(set)} · PROJECTOR · LINE ${lw} MM · GRID 10 CM`, { size: 10, gray: 0.85 })
  naLines(pen, 220, 125, set, { ink: 1, maxW: W - 240, size: 9 })
  const items = placed(set, pack, m, headH + m)
  for (const it of items) drawPiece(pen, it, 0, 0, st, pieceLine(meta))
  doc.addPage(W, H, pen)
  return { pdf: doc.toBuffer(), pages: 1, size: { w: W, h: H }, lineMm: lw }
}

export const PDF_KINDS = ['a4', 'letter', 'a0', 'projector']
/** 한 진입점: kind = a4 | letter | a0 | projector */
export function sewingPdf(kind, set, meta, o = {}) {
  if (kind === 'a4' || kind === 'letter') return tiledPdf(set, meta, { paper: PAPERS[kind] })
  if (kind === 'a0') return a0Pdf(set, meta)
  if (kind === 'projector') return projectorPdf(set, meta, o)
  throw new Error(`kind: ${PDF_KINDS.join('|')}`)
}
/** 쪽 수만(화면 목록용) */
export function sewingPdfPages(set) {
  const a4 = tileLayout(set, PAPERS.a4), letter = tileLayout(set, PAPERS.letter)
  const a0 = sheetPack(set, PAPERS.a0.w - 2 * PAPERS.a0.margin, PAPERS.a0.h - 2 * PAPERS.a0.margin, 140)
  return { a4: a4.pages, letter: letter.pages, a0: a0.length, projector: 1, a4Grid: `${a4.rows}x${a4.cols}`, letterGrid: `${letter.rows}x${letter.cols}` }
}
export { textWidthMm }
