// 요척(원단 소요량) 근사(12/6 묶음 C). 네스팅 라이브러리 없이 두 가지를 낸다.
//  1) 직사각 배치(기준선): 조각 컷선(시접 포함)의 바깥 상자를 선반(shelf) 방식으로 폭 안에 쌓는다 — 위쪽 한계(가장 낭비가 큰 근사)
//  2) 윤곽 배치(스카이라인): 조각을 열(5mm)마다 [위, 아래] 구간으로 바꿔 아래-왼쪽 우선으로 내려 놓는다. 조각끼리 위·아래 윤곽이 맞물리는 만큼 줄어든다
//  + 면적 하한: 조각 면적 합 ÷ 사용 폭(효율 100%일 때) — 어떤 배치도 이보다 짧을 수 없다
// 제약: 결방향 고정(조각의 grain 0° = 원단 길이 방향), 회전은 0°·180°만(니트 티 한 방향 배치가 아닌 양방향 [가정]). 뒤집기(좌우 반전) 없음.
// 원단: 폭 150cm 오픈 폭 [가정: 싱글 저지는 원통 편직도 흔함], 양쪽 귀 1cm 제외 [가정], 마커 끝 여유 0. 넥밴드 립은 다른 원단이라 따로 적는다.
import { pieceGeometry, polyArea } from '../export/dxf.mjs'

export const MARKER = { widthCm: 150, selvageCm: 1, cellMm: 5, gapMm: 0 }
const r1 = (v) => Math.round(v * 10) / 10

/** 한 벌에서 본 원단에 놓을 조각들(컷선, 개수). 반대쪽 짝(mirrorOf)은 qty에 이미 들어 있다 */
export function markerPieces(g, { trim = false } = {}) {
  const out = []
  for (const pc of g.pieces) {
    if (pc.mirrorOf) continue
    const isTrim = pc.id === 'neckband' || /rib|립/.test(pc.cutNote || '')
    if (isTrim !== trim) continue
    const G = pieceGeometry(pc, g)
    // 결방향: angle 90이면 원단 길이 방향이 조각 x → 90° 돌려 둔다(y = 원단 길이)
    const rot = (pc.grain?.angle ?? 0) === 90
    const poly = G.cut.map(([x, y]) => (rot ? [y, -x] : [x, y]))
    for (let i = 0; i < G.qty; i++) out.push({ id: pc.id, copy: i, poly, mirror: i % 2 === 1 && (pc.cut?.count || 1) === 1 && G.qty === 2 })
  }
  return out.map((p) => {
    const P = p.mirror ? p.poly.map(([x, y]) => [-x, y]) : p.poly
    const xs = P.map((q) => q[0]), ys = P.map((q) => q[1])
    const x0 = Math.min(...xs), y0 = Math.min(...ys)
    const Q = P.map(([x, y]) => [x - x0, y - y0])
    return { id: p.id, copy: p.copy, poly: Q, w: Math.max(...xs) - x0, h: Math.max(...ys) - y0, area: Math.abs(polyArea(Q)) }
  })
}

/** 선반 배치(바깥 상자). 높이 내림차순, 첫 번째로 맞는 선반 */
export function shelfPack(pieces, usableMm) {
  const items = [...pieces].sort((a, b) => b.h - a.h || b.w - a.w)
  const shelves = [], placed = []
  for (const it of items) {
    if (it.w > usableMm) return { ok: false, error: `${it.id} 폭 ${r1(it.w)}mm가 사용 폭 ${usableMm}mm보다 넓습니다` }
    let s = shelves.find((q) => q.used + it.w <= usableMm && it.h <= q.h)
    if (!s) { s = { y: shelves.reduce((t, q) => t + q.h, 0), h: it.h, used: 0 }; shelves.push(s) }
    placed.push({ id: it.id, copy: it.copy, x: s.used, y: s.y, rot: 0, poly: it.poly.map(([x, y]) => [x + s.used, y + s.y]) }); s.used += it.w
  }
  return { ok: true, lengthMm: shelves.reduce((t, q) => t + q.h, 0), placed }
}

/** 조각 → 열별 [위, 아래] 구간(셀 단위). 한 열에 구간이 여럿이면 바깥 끝을 쓴다(안쪽 빈 곳은 쓰지 않는 쪽 = 안전) */
function columns(poly, cell, rot180) {
  const P = rot180 ? (() => { const xs = poly.map((q) => q[0]), ys = poly.map((q) => q[1]); const W = Math.max(...xs), H = Math.max(...ys); return poly.map(([x, y]) => [W - x, H - y]) })() : poly
  const W = Math.max(...P.map((q) => q[0])), n = Math.max(1, Math.ceil(W / cell))
  const top = new Array(n).fill(Infinity), bot = new Array(n).fill(-Infinity)
  // 각 변을 촘촘히 표본해 열마다 최소·최대 y. 열 경계 양쪽을 다 덮도록 변 위의 점과 열 경계 교차점을 함께 쓴다
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length]
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (cell / 4)))
    for (let s = 0; s <= steps; s++) {
      const x = a[0] + (b[0] - a[0]) * (s / steps), y = a[1] + (b[1] - a[1]) * (s / steps)
      const c0 = Math.min(n - 1, Math.max(0, Math.floor(x / cell - 1e-9))), c1 = Math.min(n - 1, Math.max(0, Math.floor(x / cell + 1e-9)))
      for (const c of [c0, c1]) { if (y < top[c]) top[c] = y; if (y > bot[c]) bot[c] = y }
    }
    // 열 경계에서의 정확한 교차점(가파른 변에서 표본 사이로 빠지는 끝을 막는다)
    const lo = Math.min(a[0], b[0]), hi = Math.max(a[0], b[0])
    for (let k = Math.ceil(lo / cell); k * cell <= hi && hi > lo; k++) {
      const y = a[1] + ((b[1] - a[1]) * (k * cell - a[0])) / (b[0] - a[0])
      for (const c of [k - 1, k]) if (c >= 0 && c < n) { if (y < top[c]) top[c] = y; if (y > bot[c]) bot[c] = y }
    }
  }
  for (let c = 0; c < n; c++) if (!Number.isFinite(top[c])) { top[c] = top[c - 1] ?? 0; bot[c] = bot[c - 1] ?? 0 } // 빈 열(아주 가는 조각) 메움
  return { n, top, bot, P }
}

/** 스카이라인 배치: 조각마다 0°·180°와 모든 x 위치 중 아래 끝이 가장 얕은 곳(같으면 왼쪽) */
export const ORDERS = {
  area: (a, b) => b.area - a.area, height: (a, b) => b.h - a.h || b.w - a.w, width: (a, b) => b.w - a.w || b.h - a.h,
}
/** 여러 순서·기준으로 돌려 가장 짧은 배치(결정적: 같은 입력 → 같은 결과) */
export function skylineBest(pieces, usableMm, cell = MARKER.cellMm, gap = MARKER.gapMm) {
  let best = null
  for (const order of Object.keys(ORDERS)) for (const rule of ['end', 'top']) {
    const r = skylinePack(pieces, usableMm, cell, gap, { order, rule })
    if (r.ok && (!best || r.lengthMm < best.lengthMm - 1e-6)) best = { ...r, order, rule }
  }
  for (const order of Object.keys(ORDERS)) {
    const r = fillPack(pieces, usableMm, 10, { order })
    if (r.ok && (!best || r.lengthMm < best.lengthMm - 1e-6)) best = { ...r, order, rule: 'fill' }
  }
  return best || { ok: false, error: '배치 실패' }
}
export function skylinePack(pieces, usableMm, cell = MARKER.cellMm, gap = MARKER.gapMm, { order = 'area', rule = 'end' } = {}) {
  const N = Math.floor(usableMm / cell)
  const sky = new Array(N).fill(0)
  const items = [...pieces].sort(ORDERS[order])
  const placed = []
  for (const it of items) {
    let best = null
    for (const rot of [false, true]) {
      const C = columns(it.poly, cell, rot)
      if (C.n > N) continue
      for (let X = 0; X + C.n <= N; X++) {
        let Y = 0
        for (let c = 0; c < C.n; c++) { const need = sky[X + c] + gap - C.top[c]; if (need > Y) Y = need }
        let end = 0
        for (let c = 0; c < C.n; c++) if (Y + C.bot[c] > end) end = Y + C.bot[c]
        const better = rule === 'end'
          ? (!best || end < best.end - 1e-6 || (Math.abs(end - best.end) < 1e-6 && Y < best.Y))
          : (!best || Y < best.Y - 1e-6 || (Math.abs(Y - best.Y) < 1e-6 && end < best.end - 1e-6))
        if (better) best = { X, Y, end, rot, C }
      }
    }
    if (!best) return { ok: false, error: `${it.id}이(가) 사용 폭 ${usableMm}mm에 들어가지 않습니다` }
    for (let c = 0; c < best.C.n; c++) sky[best.X + c] = Math.max(sky[best.X + c], best.Y + best.C.bot[c])
    placed.push({ id: it.id, copy: it.copy, x: best.X * cell, y: best.Y, rot: best.rot ? 180 : 0, poly: best.C.P.map(([x, y]) => [x + best.X * cell, y + best.Y]) })
  }
  return { ok: true, lengthMm: Math.max(0, ...sky), placed }
}

/** 빈틈 채우기 배치(BL-fill): 열마다 차지한 구간 목록을 두고, 조각 아래 빈 곳에도 들어갈 수 있게 가장 위(같으면 왼쪽) 자리를 찾는다 */
export function fillPack(pieces, usableMm, cell = 10, { order = 'area' } = {}) {
  const N = Math.floor(usableMm / cell)
  const occ = Array.from({ length: N }, () => []) // 열마다 [y0, y1] 정렬 목록
  const free = (c, a, b) => { for (const [y0, y1] of occ[c]) { if (y0 >= b) return true; if (y1 > a) return false } return true }
  const items = [...pieces].sort(ORDERS[order])
  const placed = []
  for (const it of items) {
    let best = null
    for (const rot of [false, true]) {
      const C = columns(it.poly, cell, rot)
      if (C.n > N) continue
      for (let X = 0; X + C.n <= N; X++) {
        const cand = new Set([0])
        for (let c = 0; c < C.n; c++) for (const [, y1] of occ[X + c]) { const y = y1 - C.top[c]; if (y > 0) cand.add(y) }
        const ys = [...cand].sort((a, b) => a - b)
        for (const Y of ys) {
          if (best && Y > best.Y + 1e-6) break
          let ok = true
          for (let c = 0; c < C.n && ok; c++) ok = free(X + c, Y + C.top[c] + 1e-6, Y + C.bot[c] - 1e-6)
          if (ok) { if (!best || Y < best.Y - 1e-6) best = { X, Y, rot, C }; break }
        }
      }
    }
    if (!best) return { ok: false, error: `${it.id}이(가) 사용 폭 ${usableMm}mm에 들어가지 않습니다` }
    for (let c = 0; c < best.C.n; c++) { const L = occ[best.X + c]; L.push([best.Y + best.C.top[c], best.Y + best.C.bot[c]]); L.sort((a, b) => a[0] - b[0]) }
    placed.push({ id: it.id, copy: it.copy, x: best.X * cell, y: best.Y, rot: best.rot ? 180 : 0, poly: best.C.P.map(([x, y]) => [x + best.X * cell, y + best.Y]) })
  }
  return { ok: true, lengthMm: Math.max(0, ...placed.map((p) => Math.max(...p.poly.map((q) => q[1])))), placed }
}

/** 겹침 검사(조각 쌍마다 다각형 교차 면적을 격자로 어림): 1mm 격자에서 두 조각 안에 동시에 드는 점 수 */
export function overlapCount(placed, step = 2) {
  const inside = (P, x, y) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if ((P[i][1] > y) !== (P[j][1] > y) && x < ((P[j][0] - P[i][0]) * (y - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) c = !c; return c }
  let hits = 0
  for (let i = 0; i < placed.length; i++) for (let j = i + 1; j < placed.length; j++) {
    const A = placed[i].poly, B = placed[j].poly
    const bx = (P) => [Math.min(...P.map((q) => q[0])), Math.max(...P.map((q) => q[0])), Math.min(...P.map((q) => q[1])), Math.max(...P.map((q) => q[1]))]
    const a = bx(A), b = bx(B), x0 = Math.max(a[0], b[0]), x1 = Math.min(a[1], b[1]), y0 = Math.max(a[2], b[2]), y1 = Math.min(a[3], b[3])
    if (x0 >= x1 || y0 >= y1) continue
    for (let x = x0 + step / 2; x < x1; x += step) for (let y = y0 + step / 2; y < y1; y += step) if (inside(A, x, y) && inside(B, x, y)) hits++
  }
  return hits
}

/**
 * 요척 한 건: garments = [{ size, garment, count }]. 결과 길이는 cm, 1벌당 = 전체 ÷ 벌 수
 * @returns { widthCm, usableCm, garments, rect:{lengthCm, efficiency}, contour:{lengthCm, efficiency, placed}, lowerCm, perGarmentCm, rib:{…} }
 */
export function yardage(garments, { widthCm = MARKER.widthCm, selvageCm = MARKER.selvageCm } = {}) {
  const usable = (widthCm - 2 * selvageCm) * 10
  const pieces = garments.flatMap(({ size, garment, count = 1 }) => Array.from({ length: count }, (_, k) => markerPieces(garment).map((p) => ({ ...p, id: `${size}.${p.id}`, copy: `${k}.${p.copy}` }))).flat())
  const n = garments.reduce((t, x) => t + (x.count || 1), 0)
  const area = pieces.reduce((t, p) => t + p.area, 0)
  const rect = shelfPack(pieces, usable), cont = skylineBest(pieces, usable)
  if (!rect.ok || !cont.ok) return { ok: false, error: rect.error || cont.error }
  const eff = (L) => r1((100 * area) / (usable * L))
  const ribPieces = garments.flatMap(({ garment, count = 1 }) => Array.from({ length: count }, () => markerPieces(garment, { trim: true })).flat())
  const ribArea = ribPieces.reduce((t, p) => t + p.area, 0)
  return {
    ok: true, widthCm, usableCm: usable / 10, garments: n, pieces: pieces.length, areaM2: Math.round(area / 1e4) / 100,
    lowerCm: r1(area / usable / 10),
    rect: { lengthCm: r1(rect.lengthMm / 10), efficiency: eff(rect.lengthMm), perGarmentCm: r1(rect.lengthMm / 10 / n) },
    contour: { lengthCm: r1(cont.lengthMm / 10), efficiency: eff(cont.lengthMm), perGarmentCm: r1(cont.lengthMm / 10 / n), placed: cont.placed, overlap: overlapCount(cont.placed), how: `${cont.order}·${cont.rule}` },
    // 채택 = 두 배치 중 짧은 쪽(둘 다 겹침 0인 실제 배치)
    best: (() => { const b = cont.lengthMm <= rect.lengthMm ? { ...cont, how: `윤곽(${cont.order}·${cont.rule})` } : { ...rect, how: '직사각' }; return { lengthCm: r1(b.lengthMm / 10), efficiency: eff(b.lengthMm), perGarmentCm: r1(b.lengthMm / 10 / n), placed: b.placed, overlap: overlapCount(b.placed), how: b.how } })(),
    rib: { pieces: ribPieces.length, areaCm2: r1(ribArea / 100), lengthPerGarmentCm: r1(Math.max(0, ...ribPieces.map((p) => p.h)) / 10), note: '립 1×1(220g) 따로 재단. 길이 = 결방향(원단 길이) 기준 조각 길이' },
  }
}

/** 배치 그림(흑백 + 빨강 하나). 조각 윤곽만, 1:1 아님 */
export function markerSvg(y, { label = '', highlight = null, width = 900 } = {}) {
  const W = y.usableCm * 10, H = y.best.lengthCm * 10, s = width / W, pad = 24
  const esc = (t) => String(t).replace(/[<&>]/g, '')
  const polys = y.best.placed.map((p) => {
    const d = p.poly.map(([x, yy], i) => `${i ? 'L' : 'M'}${(x * s).toFixed(1)} ${(yy * s + pad).toFixed(1)}`).join('') + 'Z'
    const hot = highlight && p.id.startsWith(highlight + '.')
    return `<path d="${d}" fill="${hot ? 'rgba(200,16,46,0.08)' : 'rgba(0,0,0,0.04)'}" stroke="${hot ? '#c8102e' : '#111'}" stroke-width="${hot ? 1.4 : 0.8}"/>`
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${(H * s + pad + 8).toFixed(0)}" data-scale="not-1:1"><rect x="0" y="${pad}" width="${width}" height="${(H * s).toFixed(1)}" fill="none" stroke="#999" stroke-dasharray="4 4" stroke-width="0.8"/><text x="0" y="15" font-family="Pretendard,sans-serif" font-size="12" fill="#111">${esc(label)} — 폭 ${y.widthCm}cm(사용 ${y.usableCm}) × ${y.best.lengthCm}cm · 효율 ${y.best.efficiency}% · ${y.best.how}</text>${polys}</svg>`
}

/** 한 사이즈의 요척(1벌당): 같은 사이즈 1·2·4벌 마커 중 1벌당 가장 짧은 값. 단일 1벌 마커는 폭 맞춤에 따라 들쭉날쭉해서 여러 벌 마커를 같이 본다 */
export function sizeYardage(garment, size, opts = {}) {
  let best = null
  const runs = []
  for (const count of opts.counts || [1, 2, 4]) {
    const y = yardage([{ size, garment, count }], opts)
    if (!y.ok) return y
    runs.push({ count, perGarmentCm: y.best.perGarmentCm, efficiency: y.best.efficiency, how: y.best.how, overlap: y.best.overlap })
    if (!best || y.best.perGarmentCm < best.best.perGarmentCm) best = { ...y, count }
  }
  return { ...best, runs }
}
