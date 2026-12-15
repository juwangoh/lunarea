// FreeSewing 패턴(조각 경로) → Garment JSON (docs/engine.md 4절). 2D 뷰, 3D, 검증기가 모두 이 JSON을 읽는다.
import { bezLen } from './tee/geometry.mjs'

const r2 = (v) => Math.round(v * 100) / 100
const pt = (p) => [r2(p.x), r2(p.y)]

/** FreeSewing Path → 선분 목록 [{t:'L'|'C', p:[[x,y],...]}] (저장된 방향 그대로) */
function segsOf(path) {
  const segs = []
  let cur = null
  for (const op of path.ops) {
    if (op.type === 'move') cur = pt(op.to)
    else if (op.type === 'line') { const to = pt(op.to); segs.push({ t: 'L', p: [cur, to] }); cur = to }
    else if (op.type === 'curve') { const to = pt(op.to); segs.push({ t: 'C', p: [cur, pt(op.cp1), pt(op.cp2), to] }); cur = to }
  }
  return segs
}
const flipSeg = (s) => ({ t: s.t, p: s.p.map((q) => [-q[0], q[1]]) })
const revSeg = (s) => ({ t: s.t, p: [...s.p].reverse() })
const segLen = (s) => (s.t === 'L' ? Math.hypot(s.p[1][0] - s.p[0][0], s.p[1][1] - s.p[0][1]) : bezLen(...s.p))

/** 조각 정의: 순서 있는 변 목록 → outline 노드 + edges */
function buildPiece(id, name, list, extra = {}) {
  // list: [{ name, segs, rev, kind }] 시계 방향 순서. rev = 솔기 기준 방향(캐노니컬)과 반대로 그려졌는가
  const outline = []
  const edges = []
  let first = true
  for (const e of list) {
    const from = outline.length ? outline.length - 1 : 0
    for (const s of e.segs) {
      if (first) { outline.push({ x: s.p[0][0], y: s.p[0][1] }); first = false }
      if (s.t === 'L') outline.push({ x: s.p[1][0], y: s.p[1][1] })
      else outline.push({ x: s.p[3][0], y: s.p[3][1], cp1: { x: s.p[1][0], y: s.p[1][1] }, cp2: { x: s.p[2][0], y: s.p[2][1] } })
    }
    const lengthMm = r2(e.segs.reduce((a, s) => a + segLen(s), 0))
    edges.push({ id: `${id}.${e.name}`, from, to: outline.length - 1, kind: e.kind, rev: !!e.rev, lengthMm, notches: e.notches || [] })
  }
  // 닫힘: 마지막 노드가 첫 노드와 같으면 하나로 합친다
  const a = outline[0], b = outline[outline.length - 1]
  if (Math.hypot(a.x - b.x, a.y - b.y) < 0.01) {
    const last = outline.pop() // 마지막 곡선의 제어점은 첫 노드로 옮긴다
    if (last.cp1) { outline[0].cp1 = last.cp1; outline[0].cp2 = last.cp2 }
    for (const ed of edges) { if (ed.to === outline.length) ed.to = 0 }
  }
  return { id, name, outline, edges, ...extra }
}

const mirrorList = (list) => // 왼쪽 소매: 좌우 반전 후 시계 방향을 지키려고 순서와 방향을 뒤집는다
  [...list].reverse().map((e) => ({ ...e, segs: [...e.segs].reverse().map((s) => revSeg(flipSeg(s))), rev: !e.rev }))

export function toGarment({ pattern, m, F, input, given, bodyId, fabric }) {
  const part = (n) => pattern.parts[0][`pt-tee.${n}`]
  const P = (n) => part(n).paths
  const bodyList = (which) => {
    const p = P(which)
    const N = (n, rev, kind) => ({ name: n, segs: segsOf(p[n]), rev, kind })
    return [
      N('neckR', false, 'neck'), N('shoulderR', false, 'seam'), N('armholeR', false, 'armhole'), N('sideR', false, 'seam'),
      N('hem', false, 'hem'),
      N('sideL', true, 'seam'), N('armholeL', true, 'armhole'), N('shoulderL', true, 'seam'), N('neckL', true, 'neck'),
    ]
  }
  const notchF = (e) => ({ ...e, notches: [{ atMm: r2(e.segs.reduce((a, s) => a + segLen(s), 0) * 0.6), name: '앞' }] })
  const sp = P('sleeve')
  // 소매 칼집: 몸판 칼집(진동 0.6 지점) 아래 길이와 소매 칼집 아래 길이를 같게 둔다 → 이즈는 칼집 위(소매산 윗부분)에 배분(G7, accuracy-01 2-3)
  const capNotch = (armLen, capLen) => r2(capLen - 0.4 * armLen)
  const capLenOf = (n) => segsOf(sp[n]).reduce((a, s) => a + segLen(s), 0)
  const sleeveRList = [
    { name: 'capB', segs: segsOf(sp.capB), rev: false, kind: 'cap',
      notches: [{ atMm: capNotch(F.arm.back.len, capLenOf('capB')), name: '뒤 ●●' }] },
    { name: 'sideB', segs: segsOf(sp.sideB), rev: false, kind: 'seam' },
    { name: 'cuff', segs: segsOf(sp.cuff), rev: false, kind: 'hem' },
    { name: 'sideF', segs: segsOf(sp.sideF), rev: true, kind: 'seam' },
    { name: 'capF', segs: segsOf(sp.capF), rev: true, kind: 'cap' },
  ]
  // 소매 앞쪽 칼집(앞 ●)은 캐노니컬(윗점→겨드랑이) 기준 거리
  sleeveRList[4].notches = [{ atMm: capNotch(F.arm.front.len, capLenOf('capF')), name: '앞 ●' }]
  const nb = P('neckband')
  const nbList = [
    { name: 'rawTop', segs: segsOf(nb.rawTop), rev: false, kind: 'band' },
    { name: 'joinB', segs: segsOf(nb.joinB), rev: false, kind: 'seam' },
    { name: 'rawBottom', segs: segsOf(nb.rawBottom), rev: true, kind: 'band' },
    { name: 'joinA', segs: segsOf(nb.joinA), rev: true, kind: 'seam' },
  ]
  const sa = { default: m.seamAllowance, hem: m.seamAllowance * 3 }
  const base = { grain: { angle: 0 }, seamAllowance: sa }
  const pieces = [
    buildPiece('front', '앞판', bodyList('front').map((e) => e), { ...base, cut: { count: 1, onFold: 'cf', mirror: false }, placement: { region: 'torsoFront', wrap: 'cylinder' } }),
    buildPiece('back', '뒤판', bodyList('back'), { ...base, cut: { count: 1, onFold: 'cf', mirror: false }, placement: { region: 'torsoBack', wrap: 'cylinder' } }),
    buildPiece('sleeveR', '소매', sleeveRList, { ...base, cut: { count: 1, onFold: null, mirror: false }, placement: { region: 'armR', wrap: 'cylinder' }, cutNote: '2장(좌우 대칭)' }),
    buildPiece('sleeveL', '소매(왼)', mirrorList(sleeveRList), { ...base, cut: { count: 1, onFold: null, mirror: true }, placement: { region: 'armL', wrap: 'cylinder' }, mirrorOf: 'sleeveR' }),
    buildPiece('neckband', '넥밴드', nbList, { ...base, grain: { angle: 90 }, cut: { count: 1, onFold: null, mirror: false }, placement: { region: 'neck', wrap: 'cylinder' }, fold: { y: r2(m.neckbandHeight) }, cutNote: '립 1장, 반으로 접어 달기' }),
  ]
  // 앞판 앞 칼집은 진동 변에도 표시
  for (const pc of pieces) for (const e of pc.edges) {
    if ((pc.id === 'front' || pc.id === 'back') && e.kind === 'armhole') e.notches = [{ atMm: r2(e.lengthMm * 0.6), name: pc.id === 'front' ? '앞 ●' : '뒤 ●●' }]
  }
  const E = (id) => { for (const pc of pieces) for (const e of pc.edges) if (e.id === id) return e }
  const L = (id) => E(id).lengthMm
  const seams = []
  const add = (id, a, b, kind, reverse = false) => {
    const sum = (x) => (Array.isArray(x) ? x : [x]).reduce((t, s) => t + L(s.replace('~', '')), 0)
    seams.push({ id, a, b, reverse, easeMm: r2(sum(a) - sum(b)), kind })
  }
  for (const s of ['R', 'L']) {
    add(`side.${s}`, `front.side${s}`, `back.side${s}`, 'plain')
    add(`shoulder.${s}`, `front.shoulder${s}`, `back.shoulder${s}`, 'plain')
    const sl = `sleeve${s}`
    add(`armhole.${s}.front`, `${sl}.capF`, `front.armhole${s}`, 'set-in')
    add(`armhole.${s}.back`, `${sl}.capB`, `back.armhole${s}`, 'set-in')
    add(`sleeveSide.${s}`, `${sl}.sideF`, `${sl}.sideB`, 'plain')
  }
  add('neckband.join', 'neckband.joinA', 'neckband.joinB', 'plain')
  seams.push({ id: 'neckband', a: 'neckband.rawBottom', b: ['front.neckR', '~back.neckR', 'back.neckL', '~front.neckL'], reverse: false, easeMm: 0, kind: 'band' })
  const nbs = seams[seams.length - 1]
  nbs.easeMm = r2(L('neckband.rawBottom') - nbs.b.reduce((t, s) => t + L(s.replace('~', '')), 0))

  const layout = layoutPieces(pieces)
  const meas = measuredFrom(pieces)
  // PC1 12/13 사진 카피 선택 입력: 있을 때만 실측에 적는다(없으면 키가 없어 표준 Garment 바이트 그대로). 허리 = 옆선 두 곡선이 만나는 노드
  if (m.waistHalf != null) { const wn = (id) => { const pc = pieces.find((p) => p.id === id), e = pc.edges.find((x) => x.id === `${id}.sideR`); return pc.outline[e.from + 1] }; meas.waistHalf = r2(wn('front').x + wn('back').x); meas.waistPos = r2(wn('front').y) }
  if (m.shoulderSlope != null) meas.shoulderSlope = r2(F.slope)
  if (m.hemCurve != null) meas.hemCurve = r2(m.hemCurve)
  return {
    id: 'tee-' + Date.now().toString(36), version: 1, item: 'tshirt', units: 'mm',
    input: { cm: input, given, mm: m },
    pieces, seams, layout,
    fabric,
    derived: { dropMm: r2(F.drop), shoulderSlopeDeg: r2(F.slope), armholeDepthMm: r2(F.yA), capHeightMm: r2(F.sleeve.h), capFeasible: F.sleeve.feasible,
      armholeFrontMm: L('front.armholeR'), armholeBackMm: L('back.armholeR'),
      capMm: r2(L('sleeveR.capF') + L('sleeveR.capB')), neckbandLengthMm: L('neckband.rawBottom'),
      // 엔진 v2 추가(읽기 전용 정보): 넥 솔기선 치수와 넥밴드 비율, 진동·소매단 접근각
      neckDef: 'open', neckSeamWidthMm: r2(2 * F.hwN), frontNeckSeamDepthMm: r2(F.neck.front.seamDepth), backNeckSeamDepthMm: r2(F.neck.back.seamDepth),
      neckbandRatio: r2(m.neckbandRatio ?? 0.8), armholePhiDeg: r2((F.arm.front.phi * 180) / Math.PI) },
    measured: meas,
    bodyId,
  }
}

// ---- 측정: 입력 치수를 다시 Garment 윤곽에서 읽는다 ----
export function measuredFrom(pieces) {
  const get = (id) => pieces.find((p) => p.id === id)
  const edge = (pc, name) => get(pc).edges.find((e) => e.id === `${pc}.${name}`)
  const node = (pc, i) => get(pc).outline[i]
  const f = get('front'), b = get('back'), s = get('sleeveR'), n = get('neckband')
  // 겨드랑이 = sideR 변의 시작점, 밑단 = sideR 끝점, 어깨끝 = shoulderR 끝점, 목옆 = shoulderR 시작점
  const A = (pc) => node(pc, edge(pc, 'sideR').from), H = (pc) => node(pc, edge(pc, 'sideR').to)
  const S = (pc) => node(pc, edge(pc, 'shoulderR').to), N = (pc) => node(pc, edge(pc, 'shoulderR').from)
  const cf = (pc) => node(pc, edge(pc, 'neckR').from)
  const capF = edge('sleeveR', 'capF'), capB = edge('sleeveR', 'capB'), cuff = edge('sleeveR', 'cuff')
  const top = node('sleeveR', capB.from), uaB = node('sleeveR', capB.to), uaF = node('sleeveR', capF.from)
  const oB = node('sleeveR', cuff.from), oF = node('sleeveR', cuff.to)
  // 밑단·소매단은 트루잉으로 끝만 내려갈 수 있다 → 길이는 중심에 가장 가까운 밑단 노드(가운데 수평 구간)에서 잰다
  const centreY = (pc, e) => { const p = get(pc), ed = edge(pc, e), n = p.outline.length; let i = ed.from, best = p.outline[i]; while (i !== ed.to) { i = (i + 1) % n; if (Math.abs(p.outline[i].x) < Math.abs(best.x)) best = p.outline[i] } return best.y }
  const bh = n.fold.y // 넥밴드 완성 높이: 넥 치수는 완성 끝(open) = 솔기 − 밴드로 돌려 읽는다(입력 정의와 같게)
  return {
    chestHalf: r2(A('front').x + A('back').x),
    length: r2(centreY('back', 'hem') - N('back').y),
    shoulder: r2(S('back').x * 2),
    hemHalf: r2(H('front').x + H('back').x),
    bicepsHalf: r2((uaB.x - uaF.x) / 2),
    sleeveLength: r2(centreY('sleeveR', 'cuff') - top.y),
    sleeveOpeningHalf: r2((oB.x - oF.x) / 2),
    neckWidth: r2(N('front').x * 2 - 2 * bh),
    frontNeckDepth: r2(cf('front').y - N('front').y - bh),
    backNeckDepth: r2(cf('back').y - N('back').y), // 뒷목은 솔기 기준(업계 POM)
    neckbandHeight: r2(n.fold.y),
    armholeDepth: r2(A('front').y - N('front').y),
  }
}

function bbox(pc) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  for (const q of pc.outline) {
    for (const p of [q, q.cp1, q.cp2]) if (p) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y) }
  }
  return { x0, y0, x1, y1 }
}
// 2D 배치(시접 여유 포함): 윗줄 앞판·뒤판, 아랫줄 소매·넥밴드. 값은 조각 좌표에 더하는 이동량
function layoutPieces(pieces) {
  const gap = 90, margin = 60
  const order = [['front', 'back'], ['sleeveR', 'neckband']]
  const out = {}
  let y = margin
  for (const row of order) {
    let x = margin, h = 0
    for (const id of row) {
      const pc = pieces.find((p) => p.id === id), bb = bbox(pc)
      out[id] = { dx: r2(x - bb.x0), dy: r2(y - bb.y0) }
      x += bb.x1 - bb.x0 + gap
      h = Math.max(h, bb.y1 - bb.y0)
    }
    y += h + gap
  }
  const L = pieces.find((p) => p.id === 'sleeveL')
  out.sleeveL = { ...out.sleeveR, hidden: true }
  void L
  return out
}
export { bbox, segLen, buildPiece, mirrorList, segsOf } // 셔츠 export(engine/draft/shirt/export.mjs)가 같은 조각 형식을 쓰려고 내보낸다
