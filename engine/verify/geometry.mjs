// G 그룹: 봉제 기하(몸·원단과 무관한 디지털 오차). 닫힘·교차·꺾임은 기존 validate 결과를 읽어 합친다(중복 계산 없음).
// 모서리 각·폴리라인 거리 함수는 test/accuracy-probe.mjs에서 옮겨 왔다.
import { sampleEdges, seamAllowanceOutline } from '../draft/sa.mjs'
import { mk, absLim } from './check.mjs'
import { seamEase, refLen, tangent } from './measure.mjs'
import { specSa } from './contract.mjs'
import { saOfEdge } from '../draft/sa.mjs'

const hyp = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1])
const deg = (r) => (r * 180) / Math.PI

const edgeCache = new WeakMap()
export function edgePtsOf(pc, name, step = 1) {
  let m = edgeCache.get(pc)
  if (!m) { m = new Map(); edgeCache.set(pc, m) }
  const k = `${name}@${step}`
  if (!m.has(k)) { const s = sampleEdges(pc, step).find((x) => x.edge.id === `${pc.id}.${name}`); m.set(k, s ? s.pts : null) }
  return m.get(k)
}
/** 변 inName 끝 → 변 outName 시작 모서리의 안쪽 각(도). 두 변 모두 저장 순서(시계 방향) */
export function cornerAngle(pc, inName, outName) {
  // 12/3 E: 2mm 현 대신 제어점 접선(정확한 접선 3°를 5.9°로 읽던 것)
  const E = (n) => pc?.edges.find((e) => e.id === `${pc.id}.${n}`), a = E(inName), b = E(outName)
  if (!a || !b) return null
  const tin = tangent(pc, a, 'to'), tout = tangent(pc, b, 'from')
  if (!tin || !tout) return null
  return deg(Math.acos(Math.max(-1, Math.min(1, -tin[0] * tout[0] - tin[1] * tout[1]))))
}
export function distToPolyline(p, poly, closed = true) {
  let best = 1e9
  const n = poly.length
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = poly[i], b = poly[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2))
    const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
    if (d < best) best = d
  }
  return best
}
/** 선분 격자 색인: 점 → 가장 가까운 선분 거리. 격자 칸 c mm, 반경 안 칸만 본다 */
export function segIndex(polys, c = 8) {
  const grid = new Map(), segs = []
  for (const { pts, tag, closed } of polys) {
    const n = pts.length
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const a = pts[i], b = pts[(i + 1) % n], id = segs.length
      segs.push([a, b, tag])
      const x0 = Math.floor(Math.min(a[0], b[0]) / c), x1 = Math.floor(Math.max(a[0], b[0]) / c), y0 = Math.floor(Math.min(a[1], b[1]) / c), y1 = Math.floor(Math.max(a[1], b[1]) / c)
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x * 100003 + y; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(id) }
    }
  }
  const segD = (p, [a, b]) => { const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }
  return function nearest(p, maxR = 64) {
    const cx = Math.floor(p[0] / c), cy = Math.floor(p[1] / c)
    let best = Infinity, tag = null
    for (let r = 0; r * c <= maxR; r++) {
      for (let x = cx - r; x <= cx + r; x++) for (let y = cy - r; y <= cy + r; y++) {
        if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r) continue
        const ids = grid.get(x * 100003 + y)
        if (ids) for (const id of ids) { const d = segD(p, segs[id]); if (d < best) { best = d; tag = segs[id][2] } }
      }
      if (best <= r * c) break // 다음 고리는 r*c보다 멀다
    }
    return { d: best, tag }
  }
}
const bboxOf = (pts) => { let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const p of pts) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1] } return { x0, y0, x1, y1 } }
const boxDist = (p, b) => Math.hypot(Math.max(b.x0 - p[0], 0, p[0] - b.x1), Math.max(b.y0 - p[1], 0, p[1] - b.y1))
function densify(poly, st = 3) {
  const o = []
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], q = poly[(i + 1) % poly.length], n = Math.max(1, Math.ceil(hyp(a, q) / st))
    for (let k = 0; k < n; k++) o.push([a[0] + ((q[0] - a[0]) * k) / n, a[1] + ((q[1] - a[1]) * k) / n])
  }
  return o
}

const SEAM_NAMES = { side: '옆선', shoulder: '어깨선', sleeveSide: '소매 옆선', bandJoin: '넥밴드 이음', yoke: '요크', cuffJoin: '커프스 이음', placket: '플라켓' }
const CORNER_TXT = {
  neckShoulder: ['목옆점', '넥라인과 어깨선이 목옆점에서 각지거나 움푹 꺾인다', '목옆점에서 앞·뒤 넥 곡선의 접선을 어깨선과 같은 각으로'],
  shoulderArmhole: ['어깨끝', '어깨끝에서 어깨선과 진동이 꺾여 뾰족해진다', '진동 곡선을 어깨선에 수직으로 시작'],
  underarm: ['겨드랑이(몸판)', '앞뒤를 꿰매면 겨드랑이에서 진동 선이 꺾여 뾰족해진다', '진동 곡선을 겨드랑이에서 옆선에 직각(옆선이 곧으면 수평)으로 들어오게'],
  sideHem: ['옆선 밑단', '밑단이 옆선 솔기에서 V자로 꺾인다', '밑단 끝을 옆선에 직각으로 두고 가운데로 완만하게 이어 그리기(트루잉)'],
  sleeveUnderarm: ['소매 겨드랑이', '소매산이 겨드랑이에서 꺾여 소매 밑이 뾰족해진다', '소매산 끝 접선을 소매 옆선에 직각으로'],
  sleeveCuff: ['소매단', '소매단이 옆선 솔기에서 V자로 꺾인다', '소매단 끝을 소매 옆선에 직각으로 두고 완만한 곡선으로 잇기(트루잉)'],
}
const FOLD_TXT = { cf: '앞중심 넥', cb: '뒤중심 넥', capTop: '소매산 윗점' }

/** 12/3 E: '합 180°'는 원리(S16)지만 ±5°라는 폭은 공개 원문을 찾지 못했다 → 경고까지만 [근거 없음] */
export const ANGLE_NOTE = '[근거 없음] 합 180°는 원리(S16), ±5° 폭의 공개 근거 없음 → 경고까지만'
export const CAP_SIDE_NOTE = '[근거 없음] 앞·뒤로 나눈 이즈의 공개 한계 없음(나누는 점에 따라 바뀜) → 경고까지만. 실패 판정은 합으로'
/** 니트 합: 기존 값 그대로. 우븐 합: 소매산이 짧은 쪽 −2 = library sleeve 맞춤 ±2mm(S3), 긴 쪽 상한 = Simon sleevecapEase 옵션 0~10%(research/shirt-01.md 소매산 이즈 행, 셔츠 S17).
 *  그 안의 통과 12.7mm = 1/2″ 넘으면 달기 어려움(Missouri, research/sew-01.md 5절 2차 인용 — 자료끼리 충돌해 경고 문턱으로만) */
export const KNIT_EASE = { sources: ['S3', 'S4', 'S11'], total: { pass: [0, 10], warn: [-2, 15] }, note: '니트 소매산 이즈 0~10mm(S4). 우븐 5%(S11)는 상한 참고' }
export const WOVEN_EASE = { sources: ['S3', 'S17'], passMm: 12.7, maxPct: 10, note: '우븐: −2mm = library sleeve ±2mm(S3), 상한 = Simon sleevecapEase 10%(shirt-01). 경고 문턱 12.7mm = 1/2″(sew-01 5절, 2차 인용·자료 충돌)' }
export const capEaseLimits = (T, armMm) => ({ side: { pass: [0, 6], warn: [-2, 8] }, total: T.total || { pass: [-2, T.passMm], warn: [-2, Math.max(T.passMm, (armMm * T.maxPct) / 100)] } })
/** @param profile 품목별 조각·변 이름(index.mjs PROFILES) */
export function geometryChecks(g, validation, profile) {
  const out = []
  const P = (id) => g.pieces.find((p) => p.id === id)
  const vc = Object.fromEntries((validation?.checks || []).map((c) => [c.id, c]))
  // G1 닫힘·교차 (validate 재사용)
  const notClosed = g.pieces.filter((pc) => vc[`closed.${pc.id}`] && !vc[`closed.${pc.id}`].ok).map((pc) => pc.name)
  const crossed = g.pieces.filter((pc) => vc[`cross.${pc.id}`] && !vc[`cross.${pc.id}`].ok).map((pc) => pc.name)
  out.push(mk({ id: 'G1.closed', name: '조각 윤곽이 모두 닫혔는가', value: notClosed.length, unit: '개', expect: '열린 조각 0', limits: { pass: [0, 0], warn: [0, 0] },
    sources: ['S16'], meaning: `${notClosed.join('·') || '조각'} 윤곽이 열려 있어 자를 수 없다`, fix: '치수를 바꿔 다시 그린다', fixKind: 'engine', detail: notClosed }))
  out.push(mk({ id: 'G1.cross', name: '조각 선이 스스로 교차하지 않는가', value: crossed.length, unit: '개', expect: '교차 0', limits: { pass: [0, 0], warn: [0, 0] },
    sources: ['S16'], meaning: `${crossed.join('·') || '조각'} 선이 겹쳐 자를 수 없다`, fix: '어깨·가슴·소매통 치수가 서로 맞는지 확인(소매통을 줄이거나 소매길이를 늘린다)', fixKind: 'user', detail: crossed }))
  // G2 짝 솔기 길이
  const groups = {}
  for (const s of g.seams.filter((x) => x.kind === 'plain')) {
    const k = s.id.split('.')[0] === 'neckband' ? 'bandJoin' : s.id.split('.')[0]
    groups[k] = Math.max(groups[k] ?? 0, Math.abs(seamEase(g, s)))
  }
  for (const [k, v] of Object.entries(groups)) {
    out.push(mk({ id: `G2.seam.${k}`, name: `${SEAM_NAMES[k] || k} 짝 길이가 같은가`, value: v, unit: 'mm', expect: '≤1mm', limits: { pass: [0, 1], warn: [0, 2] },
      sources: ['S3'], meaning: `꿰매면 ${SEAM_NAMES[k] || k} 한쪽이 ${v.toFixed(1)}mm 남아 주름·밀림이 생긴다`, fix: '짝 변 길이를 맞춘다(엔진 규칙)', fixKind: 'engine' }))
  }
  // G3 소매산 이즈
  const setIn = g.seams.filter((x) => x.kind === 'set-in')
  if (setIn.length) {
    const side = (w) => { const v = setIn.filter((s) => s.id.endsWith(`.${w}`)).map((s) => seamEase(g, s)); return v.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), v[0]) } // 좌우 중 더 벗어난 쪽
    const sums = ['R', 'L'].map((h) => setIn.filter((s) => s.id.startsWith(`armhole.${h}.`)).reduce((t, s) => t + seamEase(g, s), 0)), total = sums.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m))
    const f = side('front'), b = side('back'), T = profile.capEase || KNIT_EASE, L = capEaseLimits(T, refLen(g, setIn.filter((s) => s.id.startsWith('armhole.R.')).flatMap((s) => s.b)))
    const meaning = (v) => (v < 0 ? `소매산이 진동보다 ${(-v).toFixed(1)}mm 짧아 꿰매면 당긴다` : `소매산이 ${v.toFixed(1)}mm 남아 퍼커링이 생긴다`)
    out.push(mk({ id: 'G3.capEase.front', name: '소매산 − 진동(앞)', value: f, limits: L.side, basis: 'assumed', sources: [], note: CAP_SIDE_NOTE, meaning: meaning(f), fix: '소매통단면을 조정하거나 소매산 이즈 규칙 확인', fixKind: 'user' }))
    out.push(mk({ id: 'G3.capEase.back', name: '소매산 − 진동(뒤)', value: b, limits: L.side, basis: 'assumed', sources: [], note: CAP_SIDE_NOTE, meaning: meaning(b), fix: '소매통단면을 조정하거나 소매산 이즈 규칙 확인', fixKind: 'user' }))
    out.push(mk({ id: 'G3.capEase.total', name: '소매산 − 진동(합)', value: total, limits: L.total, sources: T.sources, meaning: meaning(total), fix: '소매통단면을 줄이거나 어깨를 내린다', fixKind: 'user',
      note: T.note }))
  }
  // G4 모서리 각 (꿰맨 뒤 이어지는 두 각의 합 = 180°)
  for (const c of profile.corners) {
    const angs = c.parts.map(([pc, a, b]) => cornerAngle(P(pc), a, b))
    if (angs.some((x) => x == null)) continue
    const sum = angs.reduce((s, x) => s + x, 0)
    const [nm, mean, fix] = CORNER_TXT[c.id] || [c.id, '솔기에서 선이 꺾인다', '접선을 맞춘다']
    out.push(mk({ id: `G4.corner.${c.id}`, name: `${nm}: 꿰맨 뒤 선이 꺾이지 않는가`, value: sum, unit: '°', expect: '180 ± 5°', limits: { pass: [175, 185], warn: [170, 190] },
      sources: c.sources || ['S1', 'S16'], basis: 'assumed', note: ANGLE_NOTE, meaning: `${mean}(${Math.abs(sum - 180).toFixed(1)}° 꺾임)`, fix, fixKind: 'engine', parts: angs.map((x) => +x.toFixed(1)) }))
  }
  for (const c of profile.folds) {
    const a = cornerAngle(P(c.piece), c.a, c.b)
    if (a == null) continue
    out.push(mk({ id: `G4.fold.${c.id}`, name: `${FOLD_TXT[c.id] || c.id}: 좌우가 일직선인가`, value: a, unit: '°', expect: '180 ± 2°', limits: { pass: [178, 182], warn: [176, 184] }, basis: 'assumed', note: '[근거 없음] 일직선은 원리(S16), ±2° 폭의 공개 근거 없음 → 경고까지만',
      sources: ['S16'], meaning: '펼치면 중심에 뾰족점이나 홈이 생긴다', fix: '중심에서 곡선 접선을 골선에 수직으로', fixKind: 'engine' }))
  }
  // G5 대칭
  const asym = (pc) => { const pts = sampleEdges(pc, 2).flatMap((s) => s.pts), near = segIndex([{ pts, closed: true }]); return Math.max(...pts.map((p) => near([-p[0], p[1]]).d)) }
  for (const id of profile.symmetric) out.push(mk({ id: `G5.symmetry.${id}`, name: `${P(id).name} 좌우 대칭`, value: asym(P(id)), limits: { pass: [0, 0.5], warn: [0, 1] }, sources: ['S16'], meaning: '좌우가 다른 옷이 된다', fix: '골선 조각은 한쪽을 그려 거울 복사', fixKind: 'engine' }))
  for (const [a, b] of profile.mirrors) {
    const pa = sampleEdges(P(a), 2).flatMap((s) => s.pts), pb = sampleEdges(P(b), 2).flatMap((s) => s.pts)
    const near = segIndex([{ pts: pb, closed: true }])
    const v = Math.max(...pa.map((p) => near([-p[0], p[1]]).d))
    out.push(mk({ id: 'G5.symmetry.sleeveLR', name: `${P(a).name} ↔ ${P(b).name} 거울 대칭`, value: v, limits: { pass: [0, 0.5], warn: [0, 1] }, sources: ['S16'], meaning: '좌우 소매가 다르다', fix: '한쪽 소매를 거울 복사', fixKind: 'engine' }))
  }
  // G6 시접 폭(모서리 40mm 제외)
  for (const pc of g.pieces.filter((p) => profile.saPieces.includes(p.id))) {
    const seam = sampleEdges(pc, 3)
    const cornersPts = seam.map((s) => s.pts[0])
    const near = segIndex(seam.map((s) => ({ pts: s.pts, tag: s.edge, closed: false })))
    const cutLine = seamAllowanceOutline(pc), pts = densify(cutLine, 3).filter((p) => !cornersPts.some((c) => hyp(p, c) < 40))
    const by = {}, bySpec = specDevs(g, pc)
    for (const p of pts) {
      const { d: best, tag: kind0 } = near(p, 300), kind = kind0?.kind
      if (!kind0) continue
      bySpec.add(kind0, best)
      const want = kind === 'hem' ? pc.seamAllowance.hem : pc.seamAllowance.default
      const k = kind === 'hem' ? 'hem' : 'seam'
      by[k] = by[k] || { dev: 0, want }
      by[k].dev = Math.max(by[k].dev, Math.abs(best - want))
    }
    for (const [k, v] of Object.entries(by)) out.push(mk({ id: `G6.sa.${pc.id}.${k}`, name: `${pc.name} ${k === 'hem' ? '밑단' : '솔기'} 시접 ${v.want}mm 일정`, value: v.dev, expect: `${v.want} ± 0.5mm`, limits: { pass: [0, 0.5], warn: [0, 1] },
      sources: ['S16'], meaning: '재단·봉제 폭이 일정하지 않다', fix: '시접 외곽선 계산(sa.mjs) 확인', fixKind: 'engine' }))
    out.push(...bySpec.check(), cornerSa(pc, cutLine))
  }
  // G7 칼집: 칼집 아래(겨드랑이 쪽) 길이 차 — 이즈가 한쪽에 몰리지 않는가
  for (const s of setIn.filter((x) => /\.R\./.test(x.id) || !/\.[RL]\./.test(x.id))) {
    const E = (id) => { for (const pc of g.pieces) for (const e of pc.edges) if (e.id === id) return e }
    const cap = E(s.a), arm = E(s.b)
    if (!cap?.notches?.length || !arm?.notches?.length) continue
    const below = (e) => e.lengthMm - e.notches[0].atMm
    const d = below(cap) - below(arm), half = Math.max(0, s.easeMm / 2)
    const w = s.id.split('.').pop()
    out.push(mk({ id: `G7.notch.${w}`, name: `소매 칼집(${w === 'front' ? '앞 ●' : '뒤 ●●'}) 아래 길이가 진동과 맞는가`, value: d, expect: `0~${half.toFixed(1)}mm`, limits: { pass: [-0.3, half + 0.3], warn: [-3, 3] },
      basis: 'practice', sources: [], meaning: `칼집을 맞추면 이즈 ${d.toFixed(1)}mm가 겨드랑이 쪽에 몰린다`, fix: '소매 칼집을 이즈만큼 아래로 옮겨 이즈를 소매산 윗부분에 배분', fixKind: 'engine' }))
  }
  // G8 곡선 물결 (validate 재사용). 꺾임 수 문턱 2·1·1회는 [튜닝](출처 없음 — S16은 트루잉으로 곡선을 고르게 하라는 근거일 뿐 횟수는 없다). 판정·수치는 그대로
  for (const [k, lim, nm] of [['cap', 2, '소매산'], ['armhole', 1, '진동'], ['neck', 1, '넥라인']]) {
    const c = vc[`wiggle.${k}`]
    if (!c) continue
    out.push(mk({ id: `G8.wiggle.${k}`, name: `${nm} 곡선이 물결치지 않는가`, value: c.value, unit: '회', expect: `≤${lim}회`, limits: { pass: [0, lim], warn: [0, lim] }, basis: 'assumed', note: '[튜닝] 꺾임 수 문턱의 공개 근거 없음 → 경고까지만. 선이 겹치는 것은 V1.cross·G1.cross가 막는다',
      sources: ['S16'], meaning: `${nm}이 물결치듯 꺾인다(${c.value}회)`, fix: c.message || '소매통단면을 줄이거나 어깨를 내린다', fixKind: 'user' }))
  }
  return out
}
/** 모서리 40mm 안(G6이 빼는 곳): 봉제선에서 바깥 수직으로 재단선까지 거리. 두 변의 시접이 다르면 그 사이에서 옮겨 가므로 작은 쪽 시접을 기준으로 본다. 공차 = G6과 같은 값(S16). 12/4: 재단선이 조각을 파고든 것을 G6이 놓쳤다 */
export function cornerSa(pc, C = seamAllowanceOutline(pc)) {
  const S = sampleEdges(pc, 3), n = S.length
  let worst = 0, at = null
  for (let k = 0; k < n; k++) {
    const { edge, pts } = S[k], own = saOfEdge(pc.seamAllowance, edge); if (!(own > 0)) continue
    const nb = [S[(k - 1 + n) % n], S[(k + 1) % n]].map((x) => saOfEdge(pc.seamAllowance, x.edge)), cum = [0], box = (p) => C.map((c, j) => [c, C[(j + 1) % C.length]]).filter(([c, e]) => Math.min(c[0], e[0]) < p[0] + 110 && Math.max(c[0], e[0]) > p[0] - 110 && Math.min(c[1], e[1]) < p[1] + 110 && Math.max(c[1], e[1]) > p[1] - 110), near = [box(pts[0]), box(pts.at(-1))] // 끝 40mm + 시접·모서리 여유 안의 재단선만
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + hyp(pts[i - 1], pts[i]))
    for (let i = 1; i < pts.length; i++) {
      const L = hyp(pts[i - 1], pts[i]); if (L < 1e-6) continue
      const v = [(pts[i][0] - pts[i - 1][0]) / L, (pts[i][1] - pts[i - 1][1]) / L], steps = Math.max(1, Math.ceil(L / 3))
      for (let q = 0; q < steps; q++) {
        const f = (q + 0.5) / steps, s = cum[i - 1] + f * L, d0 = s, d1 = cum.at(-1) - s
        if (Math.min(d0, d1) > 40) continue
        const other = d0 <= d1 ? nb[0] : nb[1], want = other > 0 ? Math.min(own, other) : own
        const m = [pts[i - 1][0] + v[0] * L * f, pts[i - 1][1] + v[1] * L * f], nx = v[1], ny = -v[0]
        let t = Infinity
        for (const [c, e] of d0 <= d1 ? near[0] : near[1]) { const ex = e[0] - c[0], ey = e[1] - c[1], den = nx * ey - ny * ex; if (Math.abs(den) < 1e-12) continue; const u = ((c[0] - m[0]) * ey - (c[1] - m[1]) * ex) / den, w = ((c[0] - m[0]) * ny - (c[1] - m[1]) * nx) / den; if (u > 1e-6 && w >= 0 && w <= 1 && u < t) t = u }
        if (want - t > worst) { worst = want - t; at = edge.id }
      }
    }
  }
  return mk({ id: `G6.corner.${pc.id}`, name: `${pc.name} 모서리 시접`, value: worst, expect: '부족 ≤ 0.5mm', limits: { pass: [0, 0.5], warn: [0, 1] }, sources: ['S16'], meaning: at && worst > 0.5 ? `${at} 모서리 가까이에서 재단선이 봉제선에 ${worst.toFixed(1)}mm 더 붙어 시접이 모자란다` : '모서리에서 시접이 모자라면 꿰맬 자리가 없다', fix: '시접 외곽선 계산(sa.mjs) 확인', fixKind: 'engine' })
}
/** 설계 시접(명세 × 입력 시접) ↔ 재단선에서 잰 폭(모서리 40mm 안만 있는 짧은 변은 도면에 적힌 폭). 공차 = G6과 같은 값(S16) */
export function specDevs(g, pc) {
  const m = new Map()
  return {
    add(edge, d) { if (!m.has(edge.id)) m.set(edge.id, []); m.get(edge.id).push(d) },
    check() {
      let worst = 0, at = null, got = 0, want = 0, any = false
      for (const e of pc.edges) {
        const w = specSa(g, pc.id, e); if (w == null) continue
        any = true
        const v = m.get(e.id) || [saOfEdge(pc.seamAllowance, e)]
        for (const x of [...v, saOfEdge(pc.seamAllowance, e)]) if (Math.abs(x - w) > worst) { worst = Math.abs(x - w); at = e.id; got = x; want = w }
      }
      return any ? [mk({ id: `G6.spec.${pc.id}`, name: `${pc.name} 시접 = 설계 시접(통솔·밑단 배수)`, value: worst, expect: '±0.5mm', limits: { pass: [0, 0.5], warn: [0, 1] }, sources: ['S16'], meaning: at ? `${at} 시접이 ${got.toFixed(1)}mm로, 설계 ${want.toFixed(1)}mm와 다르다(통솔·밑단이 그 폭으로 접히지 않는다)` : '시접이 설계 폭과 다르면 통솔·밑단이 그 폭으로 접히지 않는다', fix: '시접 폭을 설계값으로', fixKind: 'engine' })] : []
    },
  }
}
export { absLim }
