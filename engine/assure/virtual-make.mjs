// 가상 제작 C(docs/verify-bc-1203.md C절): 완성된 Garment의 조각을 공차 안에서 흔들고 finalCheck(verify 포함)로 다시 판정한다.
// 결과는 "이 모델 안의 비율"이다. 검사 기준·제도·검증 코드는 고치지 않고 부르기만 한다.
// 흔들림은 입력값이 아니라 다 그려진 조각의 점에 넣는다(다시 제도하면 짝 변이 저절로 맞아 오차가 사라진다).
import { finalCheck } from '../verify/final.mjs'
import { edgeLen, refLen } from '../verify/measure.mjs'

const clone = (o) => JSON.parse(JSON.stringify(o))
const IN = 25.4

// ---------- 오차원 표 ----------
// grade: 'source' 공개 공차·실측 분포 | 'none' [근거 없음]. 모양은 모두 [가정](몸만 정규 근사, body-02에 정규 근사 오차 약 10mm로 적힘).
// tol = 잘림 한계. 잘린 정규(σ = tol/2)를 뽑는다. common = 기본 실행에서 조각 사이 관계 · indep 실행에서는 조각마다 따로 뽑는다.
const BORROW = 'T1(셔츠 공차)을 티에 준용 [추정]'
export const SOURCES = [
  { id: 'chest', kind: '재단+봉제', grade: 'source', tol: { shirt: 0.4 * IN, tshirt: 0.4 * IN }, unit: 'mm(반폭)', src: 'T1 가슴 반폭 ±0.4″ (td-fix-01 A-1)', note: BORROW, common: '앞·뒤(요크) 공통' },
  { id: 'waist', kind: '재단+봉제', grade: 'source', tol: { shirt: 0.4 * IN }, unit: 'mm(반폭)', src: 'T1 허리 ±0.4″', common: '앞·뒤 공통' },
  { id: 'hem', kind: '재단+봉제', grade: 'source', tol: { shirt: 0.4 * IN, tshirt: 0.4 * IN }, unit: 'mm(반폭)', src: 'T1 밑단 ±0.4″', note: BORROW, common: '앞·뒤 공통' },
  { id: 'shoulder', kind: '재단+봉제', grade: 'source', tol: { shirt: 0.4 * IN, tshirt: 0.4 * IN }, unit: 'mm', src: 'T1 요크·어깨 ±0.4″', note: BORROW, common: '앞·뒤·요크 공통' },
  { id: 'length', kind: '재단+봉제', grade: 'source', tol: { shirt: 0.5 * IN, tshirt: 1 * IN }, unit: 'mm', src: '셔츠 T1 앞·뒤 중심 길이 ±0.5″ · 티 S6 A-A-50013 총장 ±1″', common: '앞·뒤(요크) 공통' },
  { id: 'sleeveWidth', kind: '재단+봉제', grade: 'source', tol: { shirt: 0.3 * IN, tshirt: 0.3 * IN }, unit: 'mm(반폭)', src: 'T1 소매 폭 ±0.3″', note: BORROW, common: '좌·우 소매 공통, 몸판과는 독립' },
  { id: 'sleeveLength', kind: '재단+봉제', grade: 'source', tol: { shirt: 0.5 * IN, tshirt: 0.5 * IN }, unit: 'mm', src: 'T1 소매 길이 ±0.5″', note: BORROW, common: '좌·우 소매 공통, 몸판과는 독립' },
  { id: 'collar', kind: '재단+봉제', grade: 'source', tol: { shirt: 0.3 * IN }, unit: 'mm(둘레)', src: 'T1 칼라 둘레 ±0.3″', common: '스탠드·깃 공통, 몸판 목선과는 독립' },
  { id: 'cuff', kind: '재단+봉제', grade: 'source', tol: { shirt: 0.3 * IN }, unit: 'mm', src: 'T1 커프 길이 ±0.3″', common: '좌·우 커프 공통, 소매단과는 독립' },
  { id: 'neckOpen', kind: '재단+봉제', grade: 'source', tol: { tshirt: 1 * IN }, unit: 'mm(밴드 길이)', src: 'S6 A-A-50013 넥 오프닝 ±1″', common: '밴드 혼자(몸판 넥라인과 독립)' },
  { id: 'body', kind: '몸', grade: 'source', tol: null, unit: 'mm', src: 'SK8 p.56·p.17 20~29세 평균·SD(body-02 5절) + ANSUR II 기울기·잔차 SE(body-02 4-2, 상관 남 0.27·여 0.26)', common: '한 벌에 한 사람. 정규(안 자름)' },
  { id: 'gsm', kind: '원단', grade: 'source', tol: { tshirt: 20 }, unit: 'g/㎡', src: 'fabric-01 1절 미들 150~190(대표 170)', common: '한 벌 공통. 2D 검사가 무게를 읽지 않아 2D 결과에는 영향이 없다(3D에서만)' },
  // ---- [근거 없음] ----
  { id: 'pieceCut', kind: '재단', grade: 'none', tol: { shirt: 1, tshirt: 1 }, unit: 'mm(조각 가로·세로 크기)', src: '[근거 없음] 조각별 재단 오차의 공개 값 없음', common: '조각마다 독립(좌우 짝도 따로)' },
  { id: 'seamShift', kind: '봉제', grade: 'none', tol: { shirt: 1, tshirt: 1 }, unit: 'mm(솔기선이 안팎으로)', src: '[근거 없음] 봉제만 따로 나눈 공개 값 없음(T1은 합산)', common: '옆선(앞·뒤 공통) · 소매 옆선(좌·우 공통) 서로 독립' },
  { id: 'notch', kind: '재단', grade: 'none', tol: { shirt: 2, tshirt: 2 }, unit: 'mm', src: '[근거 없음]', common: '칼집마다 독립' },
  { id: 'grain', kind: '재단', grade: 'none', tol: { shirt: 2, tshirt: 2 }, unit: '°', src: '[근거 없음] 식서 어긋남의 공개 공차 없음(verify GRAIN)', common: '한 번에 자른 것으로 보고 모든 조각 공통' },
  { id: 'button', kind: '봉제', grade: 'none', tol: { shirt: 2 }, unit: 'mm(단추 줄 위아래)', src: '[근거 없음]', common: '앞 단추 줄 전체 공통(단춧구멍과는 독립)' },
  { id: 'shrink', kind: '원단', grade: 'none', tol: { shirt: 2, tshirt: 2 }, unit: '%', src: '[근거 없음] 수축률 공개 값을 조사 문서에서 못 찾음', common: '겉감 조각 공통(결 방향·가로 따로), 티 넥밴드(립)는 따로' },
  { id: 'printScale', kind: '재단', grade: 'none', tol: { shirt: 1, tshirt: 1 }, unit: '%', src: '[추정] 10cm 칸 ±1mm(td-fix-01 A-4) → [근거 없음]으로 집계', common: '모든 조각·가로세로 공통' },
]
/** 흔들지 않은 것과 이유 */
export const NOT_SHAKEN = [
  '립 최대 신축: 실측이 없다. 숫자를 넣으면 검사가 실측값으로 알고 판정을 바꾸므로 넣지 않음',
  '시접 폭: 시접은 도면 값 검사(G6)라 제작 오차를 넣으면 도면이 틀린 것으로 읽힌다',
  '원단 신축·굽힘·드레이프: fabric-01 값이 모두 [가정]이고 2D 검사가 읽지 않음',
  '티 허리·넥 깊이, 덧단·트임 크기: 공개 공차 없음',
  '위 [근거 없음] 폭은 크기를 어림한 것이라 이 집계의 절대 수치는 근거가 아니다',
]
export const LENGTH_MODES = { prop: '길이 오차를 전체에 비례로 나눔 [가정](진동·소매산도 같이 변함)', hem: '길이 오차를 겨드랑이 아래에만 넣음 [가정]' }
export const PROFILES = {
  common: { name: '근거 있음 · 조각 공통', grades: ['source'], indep: false, mode: 'prop' },
  hem: { name: '근거 있음 · 조각 공통 · 길이는 겨드랑이 아래만', grades: ['source'], indep: false, mode: 'hem' },
  indep: { name: '근거 있음 · 조각 독립', grades: ['source'], indep: true, mode: 'prop' },
  all: { name: '[근거 없음] 포함 · 조각 공통', grades: ['source', 'none'], indep: false, mode: 'prop' },
}
export const sourcesFor = (item, profile, off = []) => SOURCES.filter((s) => PROFILES[profile].grades.includes(s.grade) && (s.tol === null || s.tol[item] != null) && !off.includes(s.id))

// ---------- 난수: 오차원·조각마다 줄기가 따로라 하나를 꺼도 나머지 값이 같다(민감도 비교용) ----------
function hash(str) { let h = 1779033703 ^ str.length; for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19) } h = Math.imul(h ^ (h >>> 16), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return (h ^ (h >>> 16)) >>> 0 }
function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 } }
const normal = (r) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r())
/** 표준 정규 하나 */
export const zOf = (seed, key, i, src, part = '') => normal(rng(hash(`${seed}|${key}|${i}|${src}|${part}`)))
/** 잘린 정규: |x| ≤ tol, σ = tol/2 */
export function truncated(seed, key, i, src, part, tol) {
  const r = rng(hash(`${seed}|${key}|${i}|${src}|${part}`))
  for (;;) { const z = normal(r); if (Math.abs(z) <= 2) return (z * tol) / 2 }
}

// ---------- 몸 ----------
const SK8 = { m: { chest: [1003, 64.9], height: [1743.8, 57.3], r: 0.27 }, f: { chest: [870, 65.5], height: [1612.6, 51.1], r: 0.26 } }
// body-02 4-2 [b1 키, b2 가슴, SE]
const REG = {
  m: { waist: [-0.023, 1.139, 52], seat: [0.143, 0.733, 41], neck: [-0.001, 0.226, 15], shoulderToShoulder: [0.119, 0.091, 14], biceps: [-0.012, 0.321, 21], wrist: [0.047, 0.053, 6], hpsToWaistBack: [0.176, 0.115, 21], shoulderToWrist: [0.408, 0.138, 23] },
  f: { waist: [0.023, 1.026, 54], seat: [0.235, 0.652, 48], neck: [0.037, 0.158, 13], shoulderToShoulder: [0.152, 0.036, 15], biceps: [0.027, 0.271, 20], wrist: [0.052, 0.042, 6], hpsToWaistBack: [0.176, 0.115, 21], shoulderToWrist: [0.447, 0.093, 21] },
}
/** @param p50 sweep-{m,f}-p50(8차 20대 평균 몸). 표에 없는 키: 세로 길이는 키 비례, 나머지 둘레는 가슴 비례 [가정], 머리·어깨 경사는 그대로 */
export function shakeBody(p50, { seed, key, i }) {
  const sex = p50.sex, S = SK8[sex], R = REG[sex], M = p50.measurements
  const z = (k) => zOf(seed, key, i, 'body', k), zc = z('chest'), zh = S.r * zc + Math.sqrt(1 - S.r ** 2) * z('height')
  const dc = zc * S.chest[1], dh = zh * S.height[1], m = { ...M, chest: S.chest[0] + dc, height: S.height[0] + dh }
  for (const [k, [b1, b2, se]] of Object.entries(R)) m[k] = M[k] + b1 * dh + b2 * dc + se * z(k)
  const fh = m.height / M.height, fc = m.chest / M.chest
  for (const k of ['shoulderToElbow', 'waistToArmpit', 'waistToSeat', 'waistToFloor', 'inseam', 'waistToHips', 'hpsToBust']) if (M[k] != null) m[k] = M[k] * fh
  for (const k of ['highBust', 'underbust', 'hips', 'upperLeg', 'knee', 'ankle']) if (M[k] != null) m[k] = M[k] * fc
  for (const k of Object.keys(m)) if (typeof m[k] === 'number') m[k] = Math.round(m[k] * 10) / 10
  return { ...p50, id: `virtual-${sex}-${i}`, label: '가상 몸', measurements: m }
}

// ---------- 흔들기 ----------
const P = (g, id) => g.pieces.find((p) => p.id === id)
const BODY = { tshirt: ['front', 'back'], shirt: ['frontR', 'frontL', 'back', 'yoke'] }
const SLEEVES = ['sleeveR', 'sleeveL'], CUFFS = ['cuffR', 'cuffL']
const at = (p, en, end) => p.outline[p.edges.find((e) => e.id === `${p.id}.${en}`)[end]]
/** 품목별 기준점(흔들기 전 도면에서 읽음) */
export function landmarks(g) {
  const f = P(g, g.item === 'shirt' ? 'frontR' : 'front'), sl = P(g, 'sleeveR'), n = g.item === 'shirt' ? ['neck', 'shoulder', 'armhole', 'side'] : ['neckR', 'shoulderR', 'armholeR', 'sideR']
  const ends = (en) => [at(f, en, 'from'), at(f, en, 'to')]
  const share = (a, b) => ends(a).find((p) => ends(b).some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 1e-6))
  const N = share(n[0], n[1]), S = share(n[1], n[2]), U = share(n[2], n[3]), H = ends(n[3]).find((p) => p !== U && Math.hypot(p.x - U.x, p.y - U.y) > 1)
  const ys = sl.outline.map((q) => q.y), cap = Math.max(at(sl, 'capB', 'from').y, at(sl, 'capB', 'to').y)
  const w = Math.abs(U.x), wm = Math.abs(H.x)
  const sideN = f.edges.find((e) => e.id === `${f.id}.${n[3]}`), between = []
  for (let i = sideN.from; i !== sideN.to; i = (i + 1) % f.outline.length) between.push(f.outline[i])
  const waist = between.reduce((m, q) => (Math.abs(q.x) < Math.abs(m.x) ? q : m), { x: 1e9, y: U.y + (H.y - U.y) / 2 })
  return { neckX: Math.abs(N.x), sh: { y: S.y, x: Math.abs(S.x) }, un: { y: U.y, x: w }, hem: { y: H.y, x: wm }, waistY: waist.x < 1e8 && waist.y > U.y + 1 && waist.y < H.y - 1 ? waist.y : U.y + (H.y - U.y) * 0.5,
    waistX: waist.x < 1e8 ? Math.abs(waist.x) : (w + wm) / 2, capY: cap, sleeveY: Math.max(...ys), sleeveHalf: Math.max(...sl.outline.map((q) => Math.abs(q.x))) }
}
const lerp = (pts, y) => { if (y <= pts[0][0]) return pts[0][1]; for (let i = 1; i < pts.length; i++) if (y <= pts[i][0]) { const [a, va] = pts[i - 1], [b, vb] = pts[i]; return va + ((vb - va) * (y - a)) / (b - a || 1) } return pts.at(-1)[1] }
/** 점마다 f 적용: 윤곽·제어점·표시(marks). 길이가 정해진 표시(트임·구멍·플리트 폭)는 크기를 지킨다 */
function mapPiece(p, f, keepSlit = true) {
  const set = (q) => { const r = f(q.x, q.y); q.x = r[0]; q.y = r[1] }
  for (const n of p.outline) { set(n); if (n.cp1) set(n.cp1); if (n.cp2) set(n.cp2) }
  const walk = (o) => {
    if (Array.isArray(o)) { if (o.length === 2 && o.every((v) => typeof v === 'number')) { const r = f(o[0], o[1]); o[0] = r[0]; o[1] = r[1] } else o.forEach(walk) } else if (o && typeof o === 'object') { if (typeof o.x === 'number' && typeof o.y === 'number') set(o); else for (const k of Object.keys(o)) if (k !== 'width' && k !== 'len') walk(o[k]) }
  }
  if (p.marks) {
    const sl = keepSlit && p.marks.slit && { dx: p.marks.slit.to.x - p.marks.slit.from.x, dy: p.marks.slit.to.y - p.marks.slit.from.y }
    walk(p.marks)
    if (sl) { p.marks.slit.to.x = p.marks.slit.from.x + sl.dx; p.marks.slit.to.y = p.marks.slit.from.y + sl.dy }
  }
}
/** 흔든 뒤 도면에 적힌 길이·이즈·칼집 자리를 새 윤곽에서 다시 적는다(안 적으면 '적힌 값과 다름'으로 모두 실패한다) */
export function refresh(g, base, notchShift = null) {
  for (const p of g.pieces) { const b = P(base, p.id); for (const e of p.edges) { const L = edgeLen(p, e), L0 = edgeLen(b, b.edges.find((x) => x.id === e.id)); e.lengthMm = Math.round(L * 100) / 100
    for (const [k, n] of (e.notches || []).entries()) n.atMm = n.atMm * (L / L0) + (notchShift ? notchShift(e.id, k) : 0) } }
  for (const s of g.seams) if (typeof s.easeMm === 'number') s.easeMm = Math.round((refLen(g, s.a) - refLen(g, s.b)) * 100) / 100
}

/**
 * 한 벌 흔들기. @returns { garment, body, drawn: { 오차원: 값 | {조각: 값} } }
 * @param base 다 그린 Garment · @param ctx { seed, key, i, profile, off?, p50?(몸), body(기본 몸), scale?(시험용 폭 배율) }
 */
export function shake(base, ctx) {
  const { seed, key, i, profile, off = [], p50 = null, scale = 1 } = ctx, pf = PROFILES[profile], item = base.item
  const on = new Map(sourcesFor(item, profile, off).map((s) => [s.id, s])), drawn = {}
  const g = clone(base); g.verification = null
  /** 오차원 값: 공통이면 part 무시, 독립이면 조각마다 */
  const d = (id, part, forceIndep = false) => {
    const s = on.get(id); if (!s) return 0
    const pk = pf.indep || forceIndep ? part : '', v = truncated(seed, key, i, id, pk, s.tol[item] * scale)
    if (pk) { (drawn[id] ||= {})[part] = v } else drawn[id] = v
    return v
  }
  const L = landmarks(base), hemMode = pf.mode === 'hem'
  const yScale = (y, delta, top, total) => (hemMode ? (y <= top ? y : top + (y - top) * (1 + delta / (total - top))) : y * (1 + delta / total))
  for (const id of BODY[item]) {
    const p = P(g, id), seam = on.has('seamShift') ? (drawn.seamShiftSide = truncated(seed, key, i, 'seamShift', 'side', on.get('seamShift').tol[item] * scale)) : 0
    const k = (dx, x) => dx / 2 / (x - L.neckX) // 목옆점 바깥만 늘린다: 어깨 오차가 넥라인을 바꾸지 않게
    const cols = [[L.sh.y, k(d('shoulder', id), L.sh.x)], [L.un.y, k(d('chest', id), L.un.x) + seam / (L.un.x - L.neckX)]]
    if (on.has('waist')) cols.push([L.waistY, k(d('waist', id), L.waistX) + seam / (L.waistX - L.neckX)])
    cols.push([L.hem.y, k(d('hem', id), L.hem.x) + seam / (L.hem.x - L.neckX)])
    const dl = d('length', id), total = base.item === 'shirt' ? Math.max(...P(base, 'back').outline.map((q) => q.y)) : L.hem.y
    mapPiece(p, (x, y) => { const a = Math.abs(x), kk = lerp(cols, y); return [a <= L.neckX ? x : Math.sign(x) * (L.neckX + (a - L.neckX) * (1 + kk)), yScale(y, dl, L.un.y, total)] })
  }
  for (const id of SLEEVES) {
    const p = P(g, id), w = d('sleeveWidth', id), dl = d('sleeveLength', id), seam = on.has('seamShift') ? (drawn.seamShiftSleeve = truncated(seed, key, i, 'seamShift', 'sleeve', on.get('seamShift').tol[item] * scale)) : 0
    const kw = (w + seam) / L.sleeveHalf // 반폭 공차 = 펼친 폭의 절반
    // 셔츠 소매 끝은 커프 공차가 따로라 폭 오차를 소매 끝에서 0으로 줄인다 [가정]
    const cols = item === 'shirt' ? [[L.capY, kw], [L.sleeveY, 0]] : [[0, kw]]
    mapPiece(p, (x, y) => [x * (1 + lerp(cols, y)), yScale(y, dl, L.capY, L.sleeveY)])
  }
  const scaleX = (p, f) => mapPiece(p, (x, y) => [x * f, y])
  if (item === 'shirt') {
    const neck = base.derived.standLenMm, cuffLen = edgeLen(P(base, 'cuffR'), P(base, 'cuffR').edges.find((e) => e.id === 'cuffR.attach'))
    for (const id of ['collarStand', 'collar']) scaleX(P(g, id), 1 + d('collar', id) / neck)
    for (const id of CUFFS) scaleX(P(g, id), 1 + d('cuff', id) / cuffLen)
    const b = d('button', 'frontR'); if (b) for (const q of P(g, 'frontR').marks?.buttons || []) q.y += b
  } else { const nb = P(g, 'neckband'), len = edgeLen(nb, nb.edges.find((e) => e.id === 'neckband.rawBottom')); scaleX(nb, 1 + d('neckOpen', 'neckband') / len) }
  // 조각별·전체 배율
  for (const p of g.pieces) {
    const grain = p.grain?.angle ?? 0, mul = (fx, fy, keep) => { mapPiece(p, (x, y) => [x * fx, y * fy], keep); if (p.fold?.y != null) p.fold.y *= fy }
    if (on.has('pieceCut')) { const b = P(base, p.id).outline, ext = (c) => Math.max(...b.map((q) => q[c])) - Math.min(...b.map((q) => q[c])); mul(1 + d('pieceCut', `${p.id}.x`, true) / ext('x'), 1 + d('pieceCut', `${p.id}.y`, true) / ext('y'), true) }
    // 수축·출력 배율은 천·종이 전체가 같이 변하므로 트임 길이도 같이 변한다
    if (on.has('shrink')) { const grp = item === 'tshirt' && p.id === 'neckband' ? 'rib' : 'self', w = 1 + d('shrink', `${grp}.warp`, true) / 100, f = 1 + d('shrink', `${grp}.weft`, true) / 100; mul(grain === 90 ? w : f, grain === 90 ? f : w, false) }
    if (on.has('printScale')) { const s = 1 + d('printScale', '') / 100; mul(s, s, false) }
    if (on.has('grain')) p.grain = { ...p.grain, angle: grain + d('grain', '') }
  }
  refresh(g, base, on.has('notch') ? (id, k) => d('notch', `${id}#${k}`, true) : null)
  if (on.has('gsm')) g.fabric.gsm += d('gsm', '')
  if (g.sim) g.sim = null // 셔츠 시뮬 대리 세트는 옛 도면 것이라 버린다(finalCheck는 B 세트를 새로 만든다)
  const body = on.has('body') && p50 ? shakeBody(p50, { seed, key, i }) : ctx.body
  if (on.has('body') && p50) drawn.body = { chest: body.measurements.chest, height: body.measurements.height, waist: body.measurements.waist, neck: body.measurements.neck }
  return { garment: g, body, drawn }
}

// ---------- 판정(기존 검증기만) ----------
const family = (id) => id.replace(/\.(R|L)(?=\.|$)/g, '').replace(/(front|back|sleeve|cuff)[RL]\b/g, '$1')
/** finalCheck(안에서 verify·verifyAll을 새로 부름) + 품목 가드. makeOk = 막는 실패 없음 · wearOk = 착용(B) 실패·가드 실패 없음 */
export function judge(g, body, guards = []) {
  const f = finalCheck(g, { body })
  const guard = guards.filter((q) => { const c = q.check?.(g, body); return c && !(Number.isFinite(c.value) && c.value >= c.min) }).map((q) => `V1.guard.${q.id}`)
  const wear = [...f.warnings.filter((w) => w.cls === 'B' && w.status === 'fail').map((w) => w.id), ...guard]
  return { makeOk: f.ok, reasons: f.reasons.map((r) => ({ id: r.id, sentence: r.sentence })), wearOk: !wear.length, wear, warnA: f.warnings.filter((w) => w.cls === 'A').map((w) => w.id), warnB: f.warnings.filter((w) => w.cls === 'B' && w.status === 'warn').map((w) => w.id), request: f.request.filter((r) => r.status === 'fail').map((r) => r.id) }
}
/** Wilson 95% 구간 */
export function wilson(k, n, z = 1.959963984540054) { if (!n) return [0, 1]; const p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n)); return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)].map((v) => +v.toFixed(4)) }
const rank = (lists) => { const m = new Map(); for (const l of lists) for (const id of new Set(l.map(family))) m.set(id, (m.get(id) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([id, samples]) => ({ id, samples })) }

/**
 * n번 흔들어 세기. spec = { key, name, garment, body, p50, guards }
 * 한 벌이 예외를 내면 그 벌은 '계산 불가' 실패로 센다.
 */
export function runBatch(spec, { seed, n = 100, profile = 'common', off = [], scale = 1, keep = false } = {}) {
  const rows = []
  for (let i = 0; i < n; i++) {
    const s = shake(spec.garment, { seed, key: spec.key, i, profile, off, p50: spec.p50, body: spec.body, scale })
    let j
    try { j = judge(s.garment, s.body, spec.guards) } catch (e) { j = { makeOk: false, reasons: [{ id: 'compute', sentence: String(e.message).slice(0, 120) }], wearOk: false, wear: ['compute'], warnA: [], warnB: [], request: [] } }
    rows.push({ i, drawn: s.drawn, ...j })
  }
  const pass = rows.filter((r) => r.makeOk).length, wear = rows.filter((r) => r.wearOk).length
  return { key: spec.key, profile, off, seed, n, pass, wilson95: wilson(pass, n), wearPass: wear, wearWilson95: wilson(wear, n), reqDiff: rows.filter((r) => r.request.length).length,
    failRank: rank(rows.filter((r) => !r.makeOk).map((r) => r.reasons.map((x) => x.id))), wearRank: rank(rows.filter((r) => !r.wearOk).map((r) => r.wear)), warnRank: rank(rows.map((r) => r.warnA)).slice(0, 12),
    example: rows.find((r) => !r.makeOk)?.reasons[0]?.sentence || null, ...(keep ? { rows } : {}) }
}
/** 오차원을 하나씩 껐을 때 통과 수 변화(같은 난수) */
export function sensitivity(spec, opt, full = runBatch(spec, opt)) {
  return sourcesFor(spec.garment.item, opt.profile).map((s) => { const r = runBatch(spec, { ...opt, off: [s.id] }); return { off: s.id, kind: s.kind, grade: s.grade, pass: r.pass, delta: r.pass - full.pass, wearPass: r.wearPass, wearDelta: r.wearPass - full.wearPass } }).sort((a, b) => b.delta - a.delta || b.wearDelta - a.wearDelta)
}
