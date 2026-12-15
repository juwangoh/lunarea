// 12/14 T1 부자재 패턴: applyParts 결과 → (1) 재단할 수 있는 부자재의 패턴 조각(Garment 조각 형식) (2) 몸판 위 자리 표시 (3) 3D 그리는 층 데이터.
//  - 패턴 조각: 패치 포켓 · 포켓 플랩(겉 · 안) · 심지 조각. 부품이 이미 만든 조각(applyParts.pieces, IR 조각과 같은 id)을 그대로 Garment 조각으로 옮긴다
//    → 작업지시서 재단표 · IR · 검증과 id가 같다. 사서 쓰는 것(라벨 · 넥 테이프 · 단추 · 리벳)은 조각이 아니라 부자재 표와 자리 표시로만.
//  - 시접 · 식서 · 재단 수량 · 노치: 포켓 = 윗단 접는 선 양 끝 노치(옆 시접에 5mm 칼집) · 플랩 = 다는 변 가운데 노치 · 심지 = 시접 없음(완성선으로 재단)
//  - 그레이딩: 부품 정의에 사이즈별 규칙이 없다(포켓 크기 = 사이즈와 무관한 기본값 [D01-S8][D01-S10]). → 전 사이즈 같은 크기 [가정], 자리(yMm)는 사이즈마다 그 패턴의 진동 깊이로 다시 계산.
//  - 자리 표시(placeMarks): 호스트 조각 좌표(mm) 그대로. line = 다는 자리 윤곽 · drill = 단추 · 리벳 구멍(DXF 13번 층 점)
//  - 순수 JS(Node · 브라우저 공용). 입력을 바꾸지 않는다. 스위치(끄기)는 부르는 쪽(engine/state.mjs · app/server.mjs)이 본다.
import { r1, rectPoly } from './geom.mjs'

export const GRADE_NOTE = '부자재 조각은 사이즈별 규칙이 없어 전 사이즈 같은 크기 [가정] · 자리만 사이즈 패턴에서 다시 계산'
const EXPORT_NAME = { patchPocket: 'PATCH POCKET', 'pocketFlap.outer': 'POCKET FLAP OUTER', 'pocketFlap.inner': 'POCKET FLAP INNER', fusing: 'FUSING' }
const KO = { patchPocket: '패치 포켓', pocketFlap: '포켓 플랩', fusing: '심지', label: '라벨', neckTape: '넥 테이프', button: '단추', rivet: '리벳', buttons: '덧단 단추' }

/** 스위치: 환경 변수 LUNAREA_TRIMPIECES=0 이면 서버 전체에서 끈다(요청별 ?trimpieces=0 · 쿠키는 server.mjs) */
export const trimPiecesEnvOn = () => (typeof process === 'undefined' ? true : process.env?.LUNAREA_TRIMPIECES !== '0')

/** 변 길이 */
const seg = (a, b) => Math.hypot(b.x - a.x, b.y - a.y)
function edgeLen(outline, e) { let s = 0, i = e.from; const n = outline.length; while (i !== e.to) { const j = (i + 1) % n; s += seg(outline[i], outline[j]); i = j; if (s > 1e6) break } return s }

/**
 * 재단 조각(Garment 형식)
 * @param garment 그 사이즈의 Garment · applied = applyParts(garment, parts)
 * @returns [{ id, name, exportName, outline, edges, grain, seamAllowance, cut, role:'part', partId, partType, host, fabricRole, cutNote, marks, grade }]
 */
export function partPieces(garment, applied) {
  if (!applied?.parts?.length) return []
  const typeOf = new Map(applied.parts.map((p) => [p.id, p.type])), out = []
  for (const pc of applied.pieces || []) {
    if (pc.cut?.purchased || pc.fabricRole === 'trim' || !(pc.cut?.count > 0)) continue // 사서 쓰는 라벨 등
    const type = typeOf.get(pc.partId), sub = pc.id.slice(pc.partId.length + 1) // '' | 'outer' | 'inner'
    const outline = pc.outline.map((n) => ({ x: n.x, y: n.y }))
    const edges = pc.edges.map((e) => {
      const nm = e.id.split('.').pop(), L = r1(edgeLen(outline, e))
      const notches = []
      // 포켓: 윗단 접는 선(완성선 윗변) 양 끝 = 옆 변의 윗 끝에 노치(옆 시접 칼집). right 변 시작 · left 변 끝이 윗 모서리
      if (type === 'patchPocket' && nm === 'right') notches.push({ atMm: 0, role: 'fold' })
      if (type === 'patchPocket' && nm === 'left') notches.push({ atMm: L, role: 'fold' })
      // 플랩: 다는 변(윗변) 가운데 = 몸판 자리 표시 가운데와 맞춘다
      if (type === 'pocketFlap' && nm === 'top') notches.push({ atMm: r1(L / 2), role: 'center' })
      return { id: e.id, from: e.from, to: e.to, kind: e.kind === 'fold' ? 'fold' : e.kind === 'attach' ? 'seam' : (e.kind || 'seam'), rev: false, lengthMm: L, notches }
    })
    const sa = pc.sa || {}, byEdge = sa.byEdge ? { ...sa.byEdge } : undefined
    const marks = []
    if (type === 'pocketFlap' && sub === 'outer') { // 단춧구멍(세로, 지름 + 3mm [D01-S17]) — 플랩 정의의 buttonhole 점(아래에서 14mm)
      const hole = applied.marks.find((m) => m.partId === pc.partId && m.role === 'buttonhole' && !m.piece)
      if (hole) { const [x, y] = hole.at, half = (18 * 0.635 + 3) / 2; marks.push({ kind: 'line', role: 'buttonhole', pts: [[x, y - half], [x, y + half]] }) }
    }
    const nameKo = pc.name, key = type === 'pocketFlap' ? `pocketFlap.${sub}` : type
    out.push({
      id: pc.id, name: nameKo, exportName: EXPORT_NAME[key] || String(pc.id).toUpperCase(), outline, edges, grain: { angle: pc.grain?.angle ?? 0 },
      seamAllowance: { default: sa.default ?? 10, hem: sa.default ?? 10, ...(byEdge ? { byEdge } : {}) },
      cut: { count: pc.cut?.count ?? 1, onFold: null, mirror: false }, role: 'part', partId: pc.partId, partType: type, host: pc.host?.piece || null,
      fabricRole: pc.fabricRole === 'self' ? 'self' : pc.fabricRole || 'self', layers: pc.layers || 1,
      cutNote: `${pc.cut?.count ?? 1}장 · 겉감 · ${KO[type] || type}${sub ? (sub === 'outer' ? ' 겉' : ' 안') : ''}`, marks, grade: { rule: 'fixed', basis: 'assumed', note: GRADE_NOTE },
    })
  }
  // 심지 조각(12/6 B fusing): 부품 정의에 조각이 없어 자리 사각형(w×h)을 그대로 재단 조각으로. 심지는 완성 크기로 재단(시접 0) [가정]
  for (const p of applied.parts.filter((x) => x.type === 'fusing')) {
    const w = p.params?.w ?? 30, h = p.params?.h ?? 30, outline = rectPoly(0, 0, w, h).map(([x, y]) => ({ x, y }))
    const nm = ['top', 'right', 'bottom', 'left']
    out.push({ id: p.id, name: '심지 조각', exportName: EXPORT_NAME.fusing, outline, edges: nm.map((k, i) => ({ id: `${p.id}.${k}`, from: i, to: (i + 1) % 4, kind: 'seam', rev: false, lengthMm: i % 2 ? h : w, notches: [] })),
      grain: { angle: 0 }, seamAllowance: { default: 0, hem: 0 }, cut: { count: 1, onFold: null, mirror: false }, role: 'part', partId: p.id, partType: 'fusing', host: p.host,
      fabricRole: 'interfacing', layers: 1, cutNote: `1장 · ${p.params?.kind === 'knit' ? '신축 ' : ''}접착심지 · 완성 크기 재단 [가정]`, marks: [], grade: { rule: 'fixed', basis: 'assumed', note: GRADE_NOTE } })
  }
  return out
}

/**
 * 몸판 위 자리 표시: { [호스트 조각 id]: [{ kind:'line', role, partId, pts, closed } | { kind:'drill', role, partId, at, d }] }
 * 호스트가 거울 조각(sleeveL · cuffL)이면 짝 조각에 x를 뒤집어 옮긴다(note 'mirror')
 */
export function placementMarks(garment, applied) {
  const out = {}
  if (!applied?.parts?.length) return out
  const put = (piece, m) => {
    let id = piece, mm = m
    const pc = garment.pieces.find((p) => p.id === piece)
    if (pc?.mirrorOf) { id = pc.mirrorOf; mm = m.kind === 'drill' ? { ...m, at: [-m.at[0], m.at[1]], note: 'mirror' } : { ...m, pts: m.pts.map(([x, y]) => [-x, y]), note: 'mirror' } }
    ;(out[id] ||= []).push(mm)
  }
  for (const p of applied.parts) {
    const fp = p.footprint?.[0]
    if (p.type === 'patchPocket' || p.type === 'label' || p.type === 'fusing') { if (fp) put(p.host, { kind: 'line', role: p.type, partId: p.id, pts: fp.map(([x, y]) => [r1(x), r1(y)]), closed: true }) }
    else if (p.type === 'pocketFlap') { if (fp) put(p.host, { kind: 'line', role: 'pocketFlap', partId: p.id, pts: [fp[0], fp[1]].map(([x, y]) => [r1(x), r1(y)]), closed: false }) } // 다는 선(윗변)
    else if (p.type === 'neckTape') { if (fp) put(p.host, { kind: 'line', role: 'neckTape', partId: p.id, pts: fp.map(([x, y]) => [r1(x), r1(y)]), closed: true }) }
  }
  for (const m of applied.marks || []) {
    if (!m.piece) continue
    if (m.kind === 'rivet') put(m.piece, { kind: 'drill', role: 'rivet', partId: m.partId, at: m.at.map(r1), d: m.d })
    else if (m.kind === 'trimButton' || m.kind === 'button') put(m.piece, { kind: 'drill', role: 'button', partId: m.partId, at: m.at.map(r1), d: m.d })
    else if (m.role === 'buttonhole') put(m.piece, { kind: 'drill', role: 'flapButton', partId: m.partId, at: m.at.map(r1), d: 18 * 0.635 }) // 플랩 단추 자리(플랩을 내린 상태에서 포켓 위)
  }
  return out
}

/**
 * 출력용 Garment: 몸판 조각에 자리 표시(placeMarks)를 붙이고, 부자재 조각을 뒤에 더한 얕은 사본. 입력은 바꾸지 않는다.
 * 부자재가 없으면 입력 그대로 돌려준다(출력 바이트 동일).
 */
export function exportGarment(garment, applied) {
  const pp = partPieces(garment, applied), marks = placementMarks(garment, applied)
  if (!pp.length && !Object.keys(marks).length) return garment
  const pieces = garment.pieces.map((pc) => (marks[pc.id] ? { ...pc, placeMarks: marks[pc.id] } : pc))
  return { ...garment, pieces: [...pieces, ...pp], partPieces: pp.map((p) => p.id) }
}

/** 화면 목록용 요약(작업실 '패턴' 목록 · 메모 그림). garment.partPieces로 응답에 실린다 */
export function partPieceList(garment, applied) {
  return partPieces(garment, applied).map((p) => ({ id: p.id, name: p.name, exportName: p.exportName, partId: p.partId, partType: p.partType, host: p.host, count: p.cut.count,
    fabricRole: p.fabricRole, cutNote: p.cutNote, grain: p.grain, seamAllowance: p.seamAllowance, outline: p.outline, edges: p.edges, marks: p.marks, grade: p.grade }))
}

// ---------- SVG(/api/pattern.svg, 축척 아님 미리보기): 몸판 위 자리 표시 + 부자재 조각 줄 ----------
const f1 = (v) => (Math.round(v * 10) / 10).toString()
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
/**
 * renderSvg 결과 문자열에 자리 표시와 부자재 조각을 더한다. garment = exportGarment 결과(layout은 몸판 것)
 * @param deps { seamAllowanceOutline, sampleEdges } (engine/draft/sa.mjs — 순환 import 피하려고 받는다)
 */
export function svgWithParts(svg, garment, deps) {
  const pp = garment.pieces.filter((p) => p.role === 'part'), hosts = garment.pieces.filter((p) => p.placeMarks?.length)
  if (!pp.length && !hosts.length) return svg
  const m = /viewBox="([-\d.]+) ([-\d.]+) ([-\d.]+) ([-\d.]+)"/.exec(svg); if (!m) return svg
  let [vx, vy, vw, vh] = m.slice(1).map(Number)
  const ink = '#111111', mute = '#8a8a86', red = '#D3261C', add = []
  for (const pc of hosts) {
    const l = garment.layout?.[pc.id]; if (!l) continue
    for (const k of pc.placeMarks) {
      if (k.kind === 'line') add.push(`<path d="M${k.pts.map(([x, y]) => `${f1(x + l.dx)} ${f1(y + l.dy)}`).join('L')}${k.closed ? 'Z' : ''}" fill="none" stroke="${red}" stroke-width="1.4" stroke-dasharray="7 4" data-part="${esc(k.partId)}"/>`)
      else add.push(`<circle cx="${f1(k.at[0] + l.dx)}" cy="${f1(k.at[1] + l.dy)}" r="${f1(Math.max(2.5, (k.d || 6) / 2))}" fill="none" stroke="${red}" stroke-width="1.4" data-part="${esc(k.partId)}"/>`)
    }
  }
  if (pp.length) {
    // 몸판 아래 한 줄로(조각 사이 60mm)
    const y0 = vy + vh + 40, gap = 60
    let x = vx + 40, rowH = 0
    for (const pc of pp) {
      const cut = deps.seamAllowanceOutline(pc), seam = []
      for (const { pts } of deps.sampleEdges(pc, 2)) for (const p of pts) seam.push(p)
      const xs = cut.map((p) => p[0]), ys = cut.map((p) => p[1]), bx0 = Math.min(...xs), by0 = Math.min(...ys), bw = Math.max(...xs) - bx0, bh = Math.max(...ys) - by0
      const dx = x - bx0, dy = y0 - by0 + 34
      add.push(`<path d="M${cut.map(([a, b]) => `${f1(a + dx)} ${f1(b + dy)}`).join('L')}Z" fill="none" stroke="${ink}" stroke-width="1.8" stroke-linejoin="round" data-part-piece="${esc(pc.id)}"/>`)
      if (pc.seamAllowance?.default > 0) add.push(`<path d="M${seam.map(([a, b]) => `${f1(a + dx)} ${f1(b + dy)}`).join('L')}Z" fill="none" stroke="${mute}" stroke-width="0.9" stroke-dasharray="6 5"/>`)
      const gx = bx0 + bw / 2 + dx, g0 = by0 + dy + bh * 0.22, g1 = by0 + dy + bh * 0.78
      add.push(`<path d="M${f1(gx)} ${f1(g0)}V${f1(g1)}M${f1(gx - 4)} ${f1(g0 + 8)}L${f1(gx)} ${f1(g0)}L${f1(gx + 4)} ${f1(g0 + 8)}M${f1(gx - 4)} ${f1(g1 - 8)}L${f1(gx)} ${f1(g1)}L${f1(gx + 4)} ${f1(g1 - 8)}" fill="none" stroke="${ink}" stroke-width="1"/>`)
      add.push(`<text x="${f1(x)}" y="${f1(y0 + 14)}" class="t-cap">${esc(pc.name)} · ${pc.cut.count}장</text>`)
      x += bw + gap; rowH = Math.max(rowH, bh + 34)
    }
    vh = y0 + rowH + 30 - vy; vw = Math.max(vw, x - vx)
  }
  let s = svg.replace(m[0], `viewBox="${vx} ${vy} ${vw} ${vh}"`)
  s = s.replace(/(<svg[^>]*?) height="(\d+)"/, (all, a) => { const w = /width="(\d+)"/.exec(all); return w ? `${a} height="${Math.round((+w[1] * vh) / vw)}"` : all })
  s = s.replace(/<rect x="([-\d.]+)" y="([-\d.]+)" width="([-\d.]+)" height="([-\d.]+)" fill="/, (all, a, b) => `<rect x="${a}" y="${b}" width="${vw}" height="${vh}" fill="`)
  return s.replace(/<\/svg>\s*$/, `<g class="parts">${add.join('')}</g></svg>`)
}

// ---------- 3D 그리는 층(app/sim-parts.js): 호스트 좌표 = garment.sim 조각 좌표(셔츠 frontL·frontR → 닫힌 front) ----------
/**
 * @returns { v:1, items:[{ id, partId, type, kind:'patch'|'flap'|'label', piece, outline, top:[p0,p1]|null, hemMm, z, side:'out'|'in', stitch:'3'|'4'|null, shade }], discs:[{ id, partId, type:'button'|'rivet', piece, at, d, z }], hidden:[{partId,type,why}] }
 */
export function partsTrim3d(garment, applied) {
  if (!applied?.parts?.length) return null
  const items = [], discs = [], hidden = []
  const knit = garment.fabric?.type === 'knit'
  for (const p of applied.parts) {
    const fp = p.footprint?.[0], P = (q) => [r1(q[0]), r1(q[1])]
    if (p.type === 'patchPocket' && fp) items.push({ id: p.id, partId: p.id, type: p.type, kind: 'patch', piece: p.host, outline: fp.map(P), top: [P(fp[0]), P(fp[1])], hemMm: p.params?.topSaMm ?? 13, z: 1, side: 'out', stitch: knit ? 'twin' : 'edge' })
    else if (p.type === 'pocketFlap' && fp) items.push({ id: p.id, partId: p.id, type: p.type, kind: 'flap', piece: p.host, outline: fp.map(P), top: [P(fp[0]), P(fp[1])], hemMm: 0, z: 2, side: 'out', stitch: 'edge' })
    else if (p.type === 'label' && fp) items.push({ id: p.id, partId: p.id, type: p.type, kind: 'label', piece: p.host, outline: fp.map(P), top: null, hemMm: 0, z: 1, side: 'in', stitch: null, tone: p.params?.kind === 'care' ? 'care' : 'main' })
    else if (p.type === 'fusing') hidden.push({ partId: p.id, type: p.type, why: '천 안쪽에 붙는 심지' })
    else if (p.type === 'neckTape') hidden.push({ partId: p.id, type: p.type, why: '안쪽 뒷목 솔기를 덮는 테이프' })
  }
  for (const m of applied.marks || []) {
    if (!m.piece) continue
    if (m.kind === 'rivet') discs.push({ id: `${m.partId}.${discs.length + 1}`, partId: m.partId, type: 'rivet', piece: m.piece, at: P2(m.at), d: m.d || 9, z: 1 })
    else if (m.kind === 'trimButton') { const at = P2(m.at), flap = items.find((x) => x.kind === 'flap' && x.piece === m.piece && inside(at, x.outline)); discs.push({ id: `${m.partId}.${discs.length + 1}`, partId: m.partId, type: 'button', piece: m.piece, at, d: m.d || 11.4, z: flap ? 3 : 1 }) }
    else if (m.role === 'buttonhole') discs.push({ id: `${m.partId}.btn`, partId: m.partId, type: 'button', piece: m.piece, at: P2(m.at), d: 18 * 0.635, z: 3 }) // 플랩 단추 = 플랩 겉 단춧구멍 자리
  }
  return items.length || discs.length || hidden.length ? { v: 1, items, discs, hidden } : null
}
const P2 = (q) => [r1(q[0]), r1(q[1])]
function inside(p, poly) {
  let c = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c }
  return c
}
