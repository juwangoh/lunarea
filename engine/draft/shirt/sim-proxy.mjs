// 셔츠 시뮬 대리 세트(docs/shirt-v1.md 8-3): garment.sim = { stage, pieces, seams }. B단계(12/1, docs/collar-b-1201.md ⑥): A + 깃(collar) + 커프 따로(B2)
// 닫힌 앞판 1장(덧단 겹침 없음, CF에서 자른 오른 앞판을 좌우 대칭으로 이음) + 요크 + 뒤판 + 소매(커프 합침) + 스탠드(role band, 심지). 칼라 깃 없음.
// 2D 조각(garment.pieces)은 그대로 두고, 시뮬만 이 세트를 쓴다(IR 어댑터: engine/draft/to-ir.mjs simInput).
import { buildPiece, mirrorList } from '../export.mjs'
import { FIXED } from './options.mjs'

const r2 = (v) => Math.round(v * 100) / 100
const P = (x, y) => [r2(x), r2(y)]
const line = (a, b) => ({ t: 'L', p: [a, b] })

/** 조각 outline에서 변(e.from → e.to, 그린 방향)의 선분 목록 */
function edgeSegs(pc, id) {
  const e = pc.edges.find((x) => x.id === id), O = pc.outline, N = O.length, out = []
  for (let i = e.from, g = 0; i !== e.to && g++ <= N; i = (i + 1) % N) {
    const a = O[i], b = O[(i + 1) % N]
    out.push(b.cp1 ? { t: 'C', p: [P(a.x, a.y), P(b.cp1.x, b.cp1.y), P(b.cp2.x, b.cp2.y), P(b.x, b.y)] } : line(P(a.x, a.y), P(b.x, b.y)))
  }
  return out
}
/** outline 노드 i → j(그린 방향) 선분 */
function nodeSegs(pc, i0, i1) {
  const O = pc.outline, N = O.length, out = []
  for (let i = i0, g = 0; i !== i1 && g++ <= N; i = (i + 1) % N) {
    const a = O[i], b = O[(i + 1) % N]
    out.push(b.cp1 ? { t: 'C', p: [P(a.x, a.y), P(b.cp1.x, b.cp1.y), P(b.cp2.x, b.cp2.y), P(b.x, b.y)] } : line(P(a.x, a.y), P(b.x, b.y)))
  }
  return out
}
const nearestNode = (pc, q) => { let best = 0, bd = 1e18; pc.outline.forEach((o, i) => { const d = Math.hypot(o.x - q.x, o.y - q.y); if (d < bd) { bd = d; best = i } }); return best }
const end = (segs) => segs.at(-1).p.at(-1)

/** 시뮬 조각: 2D 표시용 필드는 빼고 시뮬이 읽는 것만(role·fabricRole·layers·placement, 층 문자열 'over'/'under'는 시뮬 층 번호가 아니라 뺀다) */
const simPiece = (pc, extra = {}) => ({ id: pc.id, name: pc.name, outline: pc.outline, edges: pc.edges, role: pc.role, fabricRole: pc.fabricRole, layers: pc.layers || 1,
  placement: { region: pc.placement.region, wrap: pc.placement.wrap }, ...extra })

// 조각별 메쉬 간격(카라 B단계 ③): 깃·스탠드·커프 5mm. 근거: Style3D, SIGGRAPH 2025 "Physics-inspired Estimation of Optimal Cloth Mesh Resolution"(DOI 10.1145/3721238.3730619) —
// 주름 파장당 요소 약 4개 → 최적 간격 셔츠감 4.6~7.5mm · 저지 3.8~6.0mm · 접착 칼라 복합포 5.1~10.9mm(research/phys-03.md). 5mm는 이 범위 안(하한 쪽). 조각별 계산으로 바꾸려면 smallPieceH()만.
export const SMALL_PIECE_H = 5
export const smallPieceH = (/* piece, fabric */) => SMALL_PIECE_H

// ---- 커프 겹침·트임·턱(12/1 셔츠 커프 수정, docs/shirt-fix-1201.md C1·C2) ----
// 실물: 소매 트임(검단, Simon sleevePlacketLength)이 소매단을 둘로 나누고, 커프는 트임 한쪽 끝에서 소매단을 한 바퀴 돌아 다른 쪽 끝까지 붙는다.
// 커프 두 끝은 단추로 겹친다(단춧구멍 끝 = 위, 단추 끝 = 아래). 소매단 턱(Simon 플리트 2개)은 커프에 접혀 들어가 커프 위 소매가 부푼다.
export const CUFF_B = {
  slitNotchMm: 4,   // [튜닝: 메쉬용] 트임을 열린 홈으로 나누는 폭. 실물 트임은 칼집(폭 0) — 메쉬가 두 변을 따로 갖게 하는 최소 폭
  pleatOnCuffMm: 5, // [튜닝: 메쉬 1칸] 턱 하나(소매단 위 폭 = Simon drape/pleats)가 커프 붙임 변에서 차지하는 길이. 실물은 접혀 거의 0
  slitOpenMm: 60,   // [튜닝] 트임 중 메쉬에서 실제로 여는 길이(소매단에서 위로). 실물 트임(Simon 163mm)의 윗부분은 덧단 박음질·상자 박음질로 닫혀 있어
                    //   자르지 않은 천과 같게 둔다. 163mm를 다 열면 홈 두 변(4mm 간격)이 같은 조각 자기 충돌로 떨어 정착하지 못했다(소매 94mm/s, 12/1 측정)
  tackGapMm: 1.5,     // 12/4 F: 0 → 1.5(= 작은 조각 두께 fineThick, 겹친 두 조각이 충돌 거리에서 쉬게). 고정점 두 겹 사이 남길 거리. 2~5mm(+ 고정점 이웃 제외·작은 조각 충돌 상시) 시험은 커프 교차를 0으로 못 줄이고(0~70건으로 흔들림) 여 정착이 프레임당 1.2초로 무너져 되돌림(로그 표)
  tackDyMm: [-10, 0, 10], // [튜닝: 정착 안정] 단추 고정점: 단추 중심(패턴 표시) 위아래. ±5(단추 지름 11mm 안)는 위 겹 날개 모서리가 떨어(37mm/s) 남 30초 안에 정착 못 함 → ±10에서 2.2초 정착(12/1 측정).
                        //   심지 붙은 날개가 아래 겹 위에 납작하게 얹힌 상태를 대신한다
}
const segLenOf = (s) => {
  if (s.t === 'L') return Math.hypot(s.p[1][0] - s.p[0][0], s.p[1][1] - s.p[0][1])
  let L = 0, q = s.p[0]
  for (let k = 1; k <= 32; k++) { const t = k / 32, u = 1 - t, p = [0, 1].map((d) => u * u * u * s.p[0][d] + 3 * u * u * t * s.p[1][d] + 3 * u * t * t * s.p[2][d] + t * t * t * s.p[3][d]); L += Math.hypot(p[0] - q[0], p[1] - q[1]); q = p }
  return L
}
const shiftX = (pt, dx) => P(pt[0] + dx, pt[1])
/**
 * B단계 소매(트임 홈 + 소매단 나눔) · 커프(붙임 변 나눔) · 커프 솔기(구간 짝) · 단추 고정점. 오른쪽 기준으로 만들고 왼쪽은 mirrorList.
 * 소매단 경로(Simon sleeve.mjs cuffBase): 뒤 모서리(wristLeft) → 트임 칼집(cuffLeftCusp) → 가운데 → 턱1(직선) → 앞 칼집 → 턱2(직선) → 앞 모서리(wristRight)
 */
function cuffSleeveB(g) {
  const sR = g.pieces.find((p) => p.id === 'sleeveR'), cR = g.pieces.find((p) => p.id === 'cuffR')
  const hemSegs = edgeSegs(sR, 'sleeveR.hem'), slit = sR.marks.slit, w = CUFF_B.slitNotchMm
  // 칼집 = 트임 시작점(slit.from)과 만나는 노드
  const k0 = hemSegs.findIndex((s) => Math.hypot(end([s])[0] - slit.from.x, end([s])[1] - slit.from.y) < 0.5)
  if (k0 < 0 || hemSegs.length < k0 + 2) throw new Error('소매단에서 트임 칼집을 찾지 못함')
  const sgn = Math.sign(hemSegs[k0].p[0][0] - slit.from.x) || 1 // 뒤 모서리 쪽 x 부호
  const toCusp = { ...hemSegs[k0], p: hemSegs[k0].p.map((q, i) => (i >= hemSegs[k0].p.length - 2 ? shiftX(q, sgn * w / 2) : q)) }
  const fromCusp = { ...hemSegs[k0 + 1], p: hemSegs[k0 + 1].p.map((q, i) => (i <= 1 ? shiftX(q, -sgn * w / 2) : q)) }
  const sl = Math.hypot(slit.to.x - slit.from.x, slit.to.y - slit.from.y), fo = Math.min(1, CUFF_B.slitOpenMm / sl)
  const apex = P(slit.from.x + (slit.to.x - slit.from.x) * fo, slit.from.y + (slit.to.y - slit.from.y) * fo)
  // 트임 뒤(B) 쪽: 뒤 모서리 → 칼집. 앞(F) 쪽: 칼집 → 앞 모서리를 직선(턱)마다 나눔
  const rest = [fromCusp, ...hemSegs.slice(k0 + 2)]
  const fParts = [] // [{name, segs, pleat}]
  for (const s of rest) {
    const isPleat = s.t === 'L'
    if (isPleat || !fParts.length || fParts.at(-1).pleat) fParts.push({ name: isPleat ? `pleat${fParts.filter((x) => x.pleat).length + 1}` : `hemF${fParts.filter((x) => !x.pleat).length + 1}`, segs: [s], pleat: isPleat })
    else fParts.at(-1).segs.push(s)
  }
  const sleeveList = [
    { name: 'capB', segs: edgeSegs(sR, 'sleeveR.capB'), rev: false, kind: 'cap' },
    { name: 'sideB', segs: edgeSegs(sR, 'sleeveR.sideB'), rev: false, kind: 'seam' },
    { name: 'hemB', segs: [...hemSegs.slice(0, k0), toCusp], rev: false, kind: 'hem' },
    { name: 'slitB', segs: [line(end([toCusp]), apex)], rev: false, kind: 'edge' },
    { name: 'slitF', segs: [line(apex, fromCusp.p[0])], rev: false, kind: 'edge' },
    ...fParts.map((f) => ({ name: f.name, segs: f.segs, rev: false, kind: 'hem' })),
    { name: 'sideF', segs: edgeSegs(sR, 'sleeveR.sideF'), rev: true, kind: 'seam' },
    { name: 'capF', segs: edgeSegs(sR, 'sleeveR.capF'), rev: true, kind: 'cap' },
  ]
  // 커프 붙임 변: 단추 끝(endB, x 최대) → 단춧구멍 끝(endA, x 0)을 소매단 구간과 같은 순서로 나눈다.
  // 짝 순서(단추 끝부터): 트임 뒤쪽 끝(hemB 거꾸로) → 앞 모서리 쪽부터 칼집까지(F 구간 거꾸로). 단춧구멍 끝(위 겹)은 트임 앞(큰 덧단) 쪽
  const hemChain = [{ name: 'hemB', len: segLenOf(toCusp) + hemSegs.slice(0, k0).reduce((t, s) => t + segLenOf(s), 0), pleat: false },
    ...fParts.slice().reverse().map((f) => ({ name: f.name, len: f.segs.reduce((t, s) => t + segLenOf(s), 0), pleat: f.pleat }))]
  // 소매단을 다는 구간 = 단추 자리 ↔ 단춧구멍 자리 사이(= 채운 커프 둘레). 그 바깥 두 끝(겹침 날개)은 소매에 달지 않고 서로 겹친다.
  // (실물은 트임 덧단이 날개 밑을 채우지만 대리 세트에는 덧단 조각이 없다 → 소매단 트임 두 끝이 단추 자리에서 만난다. opsNotInIR #10)
  const bh = cR.marks.buttonholes[0], bt = cR.marks.buttons[0]
  const eAt = cR.edges.find((e) => e.id === 'cuffR.attach'), O = cR.outline, yA = O[eAt.from].y, xS = O[eAt.from].x, xE = O[eAt.to].x
  const nP = hemChain.filter((h) => h.pleat).length, ring = Math.abs(bt.x - bh.x)
  const plain = hemChain.filter((h) => !h.pleat).reduce((t, h) => t + h.len, 0), k = (ring - nP * CUFF_B.pleatOnCuffMm) / plain
  let x = bt.x
  const attachParts = hemChain.map((h, i) => {
    const len = h.pleat ? CUFF_B.pleatOnCuffMm : h.len * k
    const x1 = i === hemChain.length - 1 ? bh.x : x - len
    const seg = { name: `attach${i + 1}`, segs: [line(P(x, yA), P(x1, yA))], rev: false, kind: 'cuff' }
    x = x1
    return seg
  })
  const flapB = { name: 'flapB', segs: [line(P(xS, yA), P(bt.x, yA))], rev: false, kind: 'edge' }, flapA = { name: 'flapA', segs: [line(P(bh.x, yA), P(xE, yA))], rev: false, kind: 'edge' }
  const cuffList = [
    { name: 'outer', segs: edgeSegs(cR, 'cuffR.outer'), rev: false, kind: 'edge' },
    { name: 'endB', segs: edgeSegs(cR, 'cuffR.endB'), rev: false, kind: 'seam' },
    flapB, ...attachParts, flapA,
    { name: 'endA', segs: edgeSegs(cR, 'cuffR.endA'), rev: false, kind: 'seam' },
  ]
  // 솔기 짝(구간별): 커프 attach1.. ↔ 소매단 구간(커프 순서 = 단추 끝부터). 소매단 구간은 그린 방향의 반대로 읽는다(~)
  const seamA = (s) => attachParts.map((p) => `cuff${s}.${p.name}`), seamB = (s) => hemChain.map((h) => `~sleeve${s}.${h.name}`)
  // 단추 고정점(패턴 좌표): 단춧구멍(endA 쪽, 위 겹) ↔ 단추 1(endB 쪽, 커프 둘레 = 두 점 거리). Simon 단추 2개 중 바깥(느슨한) 쪽
  const tackPts = (sx) => CUFF_B.tackDyMm.map((dy) => [[sx * bh.x, bh.y + dy], [sx * bt.x, bt.y + dy]])
  return { sleeveList, cuffList, seamA, seamB, tackPts, ringMm: r2(Math.abs(bt.x - bh.x)), slitMm: r2(sl), slitOpenMm: r2(sl * fo) }
}
/** 뒤 박스 플리트(B단계): 뒤판 윗변을 5구간(top1 · 플리트 L top2 · 박스 면 top3 · 플리트 R top4 · top5), 요크 아래 변을 3구간(L · C · R)으로 나눈 대리 조각.
 *  Simon back.mjs: boxPleatLeft = cbTop + w/2, Mid = +f, Right = +2f(w = 어깨너비 × boxPleatWidth, f = w × boxPleatFold = derived.pleatFoldMm) */
export const PLEAT_B = { segMin: 2, underlay: true, depthMm: 1.5 } // 플리트 변 최소 칸 수: 2 = 가운데 접힘 점 하나(Simon boxPleatMid) [수치: 메쉬 — 뒤판 17.8mm 간격으로는 2f(9.5mm)가 한 칸뿐]
// underlay(밤샘 ① Opus high P): 안 접힘(가운데 점)을 요크 솔기선 위 옆 면 한 겹 아래에 고정점으로(place.mjs pleatTacks). depthMm = 겹 두께 [튜닝: 셔츠감 두께 실측 대기, fineThick 1.5와 같게]
function backPleatB(g) {
  const bk = g.pieces.find((p) => p.id === 'back'), yk = g.pieces.find((p) => p.id === 'yoke'), f = g.derived.pleatFoldMm, w = f / FIXED.boxPleatFold
  const top = edgeSegs(bk, 'back.top'), a = top[0].p[0], b = end(top) // 왼 → 오른(그린 방향)
  const y = a[1], xs = [a[0], -(w / 2 + 2 * f), -w / 2, w / 2, w / 2 + 2 * f, b[0]]
  const topList = xs.slice(0, -1).map((x0, k) => ({ name: `top${k + 1}`, segs: [line(P(x0, y), P(xs[k + 1], y))], rev: false, kind: k === 1 || k === 3 ? 'edge' : 'seam' }))
  const rest = (pc, ids) => ids.map((id) => { const e = pc.edges.find((x) => x.id === id); return { name: id.split('.')[1], segs: edgeSegs(pc, id), rev: !!e.rev, kind: e.kind || 'seam' } })
  const back = buildPiece('back', '뒤판(박스 플리트, 대리)', [...topList, ...rest(bk, ['back.armholeR', 'back.sideR', 'back.hem', 'back.sideL', 'back.armholeL'])],
    { role: bk.role, fabricRole: bk.fabricRole, layers: bk.layers || 1, placement: { region: bk.placement.region, wrap: bk.placement.wrap, segMin: { 'back.top2': PLEAT_B.segMin, 'back.top4': PLEAT_B.segMin },
      ...(PLEAT_B.underlay ? { underlay: { edges: ['back.top2', 'back.top4'], under: { 'back.top2': 'back.top1', 'back.top4': 'back.top5' }, foldMm: r2(f), depthMm: PLEAT_B.depthMm } } : {}) } })
  const yb = edgeSegs(yk, 'yoke.bottom'), ya = yb[0].p[0], yz = end(yb) // 그린 방향: 오른 → 왼
  const yxs = [ya[0], w / 2, -w / 2, yz[0]], yy = ya[1]
  const ybList = ['bottomR', 'bottomC', 'bottomL'].map((nm, k) => ({ name: nm, segs: [line(P(yxs[k], yy), P(yxs[k + 1], yy))], rev: true, kind: 'seam' }))
  const yoke = buildPiece('yoke', '요크(대리)', [...rest(yk, ['yoke.neckR', 'yoke.shoulderR', 'yoke.armholeR']), ...ybList, ...rest(yk, ['yoke.armholeL', 'yoke.shoulderL', 'yoke.neckL'])],
    { role: yk.role, fabricRole: yk.fabricRole, layers: yk.layers || 1, placement: { region: yk.placement.region, wrap: yk.placement.wrap } })
  return { back, yoke, info: { pleatFoldMm: r2(f), boxWidthMm: r2(w), foldXs: [-w / 2, w / 2].map(r2), src: 'Simon back.mjs boxPleatLeft/Mid/Right' } }
}
/** @param g 셔츠 Garment(toGarmentShirt 결과, sim 없음) · stage 'B'(깃·커프 조각) | 'A'(칼라 깃 없이 스탠드까지, 소매+커프 합침) */
// 깃 다림질(밤샘 ① K, docs/shirt-look-1203.md 2절 K①): 깃+스탠드를 완성품 모양(롤에서 뒤집어 스탠드를 덮음)으로 놓고 롤 띠의 굽힘 휴지각을 그 모양으로 고정(place.mjs foldDown.press · solver mesh.press).
//   rollMm = (깃 CB 폭 − 스탠드 CB 높이)/2 [유도: 깃 바깥 끝이 스탠드 아래 솔기(넥라인)에 닿는 롤 위치 — 깃 폭 W = r + (H + r)]
//   gapMm = 깃 안면 ↔ 스탠드 바깥면 간격 = 롤 지름(아래 COLLAR_PRESS 주석). 실제 칼라 롤은 실측 대기(measure-1201)
//   pressMm = 롤 + 반원 + 메쉬 한 칸(5mm) [수치: 롤을 낀 삼각형 줄까지 다림]
export const COLLAR_PRESS = { gapMm: 1.5, roll: 'cover', angles: true } // simProxy(g, {collarPress:true})일 때만. 기본(false)은 카라 B 그대로
// 상태(12/2 밤샘 ①): 모양은 좋아짐(뒤에서 스탠드 보임 5866 → 590px) · **정착 실패**(30초, 깃 바깥 변 65mm/s) → Opus high 인계(docs/night-1202-a.md K)
// gapMm 1.5 = 작은 조각끼리 자기 충돌 두께(selfcollide fineThick) [수치: 겹친 두 조각이 충돌 거리에서 쉬게. 실제 칼라 두께 실측 대기(measure-1201)]
// roll 'cover' = (W−H)/2(깃 끝이 넥라인 솔기에 딱 닿는 롤 위치, 유도) · 'wrap' = 겹 두께 반(스탠드 위 변을 감싸 넘는 최소 롤)
// angles: 롤 띠 굽힘 휴지각을 배치 이면각으로 고정(다림질). false = 완성 모양 배치만(깃이 다시 스탠드에 붙어 내려와 스탠드 노출 그대로 5287px, 정착도 실패)
//   gapMm 'mesh' = 2ρ, ρ = 3줄 × 줄 간격(h√3/2) / π(롤 반원을 삼각형 줄 3개 이상으로) — 시험했으나 정착 실패
const cbSpan = (pc) => { const ys = []; const O = pc.outline; for (let k = 0; k < O.length; k++) { const a = O[k], b = O[(k + 1) % O.length]; if ((a.x <= 0 && b.x >= 0) || (a.x >= 0 && b.x <= 0)) { const t = a.x === b.x ? 0 : (0 - a.x) / (b.x - a.x); ys.push(a.y + (b.y - a.y) * t) } } return Math.max(...ys) - Math.min(...ys) }
export function collarPressOf(g, over = {}) { // over: simProxy(g, {collarPress: {...}})로 COLLAR_PRESS 일부를 바꿔 시험(밤샘 ① Opus high). true면 {}
  const CP = { ...COLLAR_PRESS, ...over }
  const W = cbSpan(g.pieces.find((p) => p.id === 'collar')), H = cbSpan(g.pieces.find((p) => p.id === 'collarStand'))
  const gapMm = CP.gapMm === 'mesh' ? r2((2 * 3 * SMALL_PIECE_H * Math.sqrt(3) / 2) / Math.PI) : CP.gapMm, rollMm = CP.roll === 'cover' ? r2(Math.max(0, (W - H) / 2)) : typeof CP.roll === 'number' ? CP.roll : r2(gapMm / 2)
  return { rollMm, gapMm, angles: !!CP.angles, pressMm: r2(rollMm + (Math.PI * gapMm) / 2 + SMALL_PIECE_H), collarCbMm: r2(W), standCbMm: r2(H) }
}
/** 정착 설정(밤샘 ① Opus high, docs/night-1202-a.md 'Opus high 이어받기'): 셔츠 B 깃·커프(5mm 조각) 자기 충돌 떨림의 원인 = 정착 중 (1) 자기 충돌이 민 변위가 그대로 바깥 속도가 되어
 *  튀고(반발), (2) 솔기·심지 굽힘에 붙들려 풀 수 없는 깊은 겹침(2mm 넘게 넘어간 쌍)을 매 substep 최대 1.5mm씩 되돌리려 다툼. 고침:
 *  velProj = 자기 충돌로 밀린 점의 민 방향 바깥 속도를 지움(반발 0 접촉, Müller 2007 PBD 3.4절 속도 갱신) · settleDeep 2 = 정착부터 2mm까지만 되돌림
 *  (substep당 최대 이동 = maxSpeed 800mm/s ÷ 1200 = 0.67mm라 정착 중 새로 생기는 겹침은 2mm 안. 그보다 깊은 쌍은 봉제 때 남은 엉킴이거나 평면 근사 밖의 가짜 쌍) [수치: 2 = 0.67mm의 3배]
 *  · fineMargin 0 = 5mm 점 ↔ 17.8mm 삼각형(또는 반대) 쌍은 삼각형 안에 내린 점만 민다(기본 0.15 = 변 밖 15%까지). 굵은 삼각형 평면을 변 밖으로 늘이면 굽은 몸판(어깨·넥 둘레)에서
 *    이웃 삼각형 평면끼리 쪽이 엇갈려 깃 붙임 변 점이 양쪽에서 번갈아 밀렸다(진단: 깃 붙임 변 점 ↔ 앞판 넥 근처 삼각형, 신축과 자기 충돌이 substep마다 3.5mm씩 맞섬)
 *  · fineExclMm 10 = 깃↔스탠드(서로 다른 5mm 조각) 쌍의 이웃 제외를 링(17.8mm × 2 = 35.6mm) 대신 패턴 그래프 거리 10mm(= 5mm 메쉬 2링)로. 35.6mm면 깃이 접혀 스탠드를 덮는 띠
 *    (붙임 변에서 ~18mm 안)의 쌍이 모두 빠져 깃이 스탠드에 0.1mm로 붙고(겹침 깜빡임) 스탠드가 깃을 뚫고 나왔다 = 뒤에서 보이던 '스탠드 톱니'(K1)의 원인
 *  시험(남, 박스 플리트·다림질): 앞 셋 → 2.4~2.6초 정착 · fineMargin만 미정착 · fineMargin+velProj 4.3초 · velProj+settleDeep 1.9초(박스 플리트)/떨림 남음(gap 3)
 *  켜는 곳: B단계 기본(12/2 갈래 1 결정 5 — sim-shirt 새 FAIL 0, 37/11 → 38/10). 끄기 simProxy(g, {settleFix: false}). A단계·티셔츠는 해당 없음(그대로). */
export const SETTLE_FIX = { velProj: true, settleDeep: 2, fineExclMm: 10 } // 12/4 F: fineMargin·triMargin은 selfcollide가 가장자리를 연속(fade)으로 바꿔 없앰
// triMargin(fix-1202b 갈래 Y, 12/2 저녁): 점-삼각형 접촉이 삼각형 가장자리 바깥 몇 %까지 미는가(기본 0.15). 갈래 X 새 제도(소매 옆선 +0.26mm·소매산 −0.27mm)에서 남 B가 30초 미정착 —
//   깃 뒤(점 6373)가 스탠드 위에서 2 substep 주기로 1.2mm씩 밀렸다 풀렸다(점이 삼각형 가장자리 0.15 경계를 넘나들어 접촉이 켜졌다 꺼짐 · 변-변 접촉 없음), speed99가 1.0mm/s 언저리에 머묾.
//   0.25·0.3·0.35 → 남 B 정착 2.5·2.4·2.5초, 0.15·0.5 → 미정착(test/out/fixY). 가운데 0.3 [튜닝]. B(settleFix)에만 — A·티셔츠는 0.15 그대로
/** 몸 충돌도 반발 0(solver bodyVelProj): 소매·커프 점만. 여 몸 × 남 M 셔츠(소매가 팔보다 73mm 김)에서 소매·커프가 손·손목에 밀린 변위가 바깥 속도가 되어 150~300mm/s로 떨었다
 *  (자기 충돌을 꺼도 같음 · 정착 감쇠 30도 그대로 → 감쇠 부족이 아니라 매 substep 밀림이 속도로 바뀌는 것). 범위 시험: 전체 → 남 10.2초(느려짐) · 5mm 조각만 → 여 커프 떨림 그대로 · 소매·커프 → 남 2.4 · 여 5.1초 [튜닝: 적용 범위] */
export const SETTLE_FIX_BODY = 'arm'
/** A단계에서 커프를 따로 만드는가(S1 12/13): 커프 모양이 기본(앵글)이 아닐 때 */
export const cuffSeparateInA = (g) => (g.options?.cuffStyle || 'angled') !== 'angled'
export function simProxy(g, { stage = 'B', collarPress = false, settleFix } = {}) {
  const get = (id) => g.pieces.find((p) => p.id === id)
  const fR = get('frontR'), sR = get('sleeveR'), stand = get('collarStand')
  const d = g.derived
  // ① 닫힌 앞판: 오른 앞판의 넥(CF→N)·어깨·진동·옆선을 쓰고, 밑단은 CF까지 자른 뒤 좌우 대칭으로 한 장(티셔츠 front와 같은 변 이름)
  const right = [
    { name: 'neckR', segs: edgeSegs(fR, 'frontR.neck'), rev: false, kind: 'neck' },
    { name: 'shoulderR', segs: edgeSegs(fR, 'frontR.shoulder'), rev: false, kind: 'seam' },
    { name: 'armholeR', segs: edgeSegs(fR, 'frontR.armhole'), rev: false, kind: 'armhole' },
    { name: 'sideR', segs: edgeSegs(fR, 'frontR.side'), rev: false, kind: 'seam' },
  ]
  const hemR = end(right[3].segs)
  const left = mirrorList(right).map((e) => ({ ...e, name: e.name.replace(/R$/, 'L') }))
  // 밑단: 직선 = 옆 끝 ↔ 옆 끝 한 줄. 라운드(hemStyle curved, S1 12/13) = 오른 앞판 밑단 곡선(옆 → 절반 지점) + 직선(CF 지나) + 거울 곡선(2D 패턴 그대로)
  const hemSegs = g.options?.hemStyle === 'curved' ? (() => {
    const hs = edgeSegs(fR, 'frontR.hem'), cv = hs.filter((x) => x.t === 'C'), bS = end(cv)
    const mir = (sg) => ({ ...sg, p: sg.p.map((q) => P(-q[0], q[1])).reverse() })
    return [...cv, line(bS, P(-bS[0], bS[1])), ...cv.map(mir).reverse()]
  })() : [line(hemR, [-hemR[0], hemR[1]])]
  const front = buildPiece('front', '앞판(닫힌 대리)', [...right, { name: 'hem', segs: hemSegs, rev: false, kind: 'hem' }, ...left],
    { role: 'body', fabricRole: 'body', layers: 1, placement: { region: 'torsoFront', wrap: 'cylinder' } })
  // ② 소매. A: 커프 합침(길이 = 소매 + 커프 높이, 소매단 폭 = 커프 길이, 커프 구간 굽힘 ×3). B: 2D 소매 그대로 + 커프 따로(B2, 소매단 이즈는 솔기 짝을 호 길이로 균등 분배)
  let sleeveR, sleeveL, cuffs = [], cb = null
  // S1(12/13): A단계의 커프 합침(소매 끝을 커프 높이만큼 늘인 닫힌 통)은 커프 모양(앵글·라운드·직선)을 담을 수 없어, 커프를 바꿔도 3D 입력이 한 바이트도 안 바뀌었다.
  //   기본(앵글)이 아닌 커프는 A단계에서도 B단계와 같은 커프 따로(겹침·트임·턱·단추 고정점, 2D 커프 outline 그대로)로 만든다. 칼라는 A 그대로(스탠드까지).
  //   기본(앵글) A는 예전 그대로(표준 정착 해시 · 캐시 불변). 앵글도 따로 만들지는 열린 결정(표준 해시 · 캐시 전부 다시 계산)
  const cuffSep = stage === 'B' || (stage === 'A' && cuffSeparateInA(g))
  if (!cuffSep) {
    const capB = edgeSegs(sR, 'sleeveR.capB'), capF = edgeSegs(sR, 'sleeveR.capF') // capF는 그린 방향(겨드랑이 → 윗점)
    const uB = end(capB), uF = capF[0].p[0], hemY = sR.outline[sR.edges.find((e) => e.id === 'sleeveR.sideB').to].y
    const cuffY = hemY + d.cuffHeightMm, half = d.cuffLenMm / 2
    const sleeveList = [
      { name: 'capB', segs: capB, rev: false, kind: 'cap' },
      { name: 'sideB', segs: [line(uB, P(half, hemY)), line(P(half, hemY), P(half, cuffY))], rev: false, kind: 'seam' },
      { name: 'hem', segs: [line(P(half, cuffY), P(-half, cuffY))], rev: false, kind: 'hem' },
      { name: 'sideF', segs: [line(P(-half, cuffY), P(-half, hemY)), line(P(-half, hemY), uF)], rev: true, kind: 'seam' },
      { name: 'capF', segs: capF, rev: true, kind: 'cap' },
    ]
    const zones = [{ y0: r2(hemY), y1: r2(cuffY + 1), bendMul: 3, name: 'cuff' }]
    sleeveR = buildPiece('sleeveR', '소매+커프(대리)', sleeveList, { role: 'sleeve', fabricRole: 'body', layers: 1, placement: { region: 'armR', wrap: 'cylinder' }, simZones: zones })
    sleeveL = buildPiece('sleeveL', '소매+커프(왼, 대리)', mirrorList(sleeveList), { role: 'sleeve', fabricRole: 'body', layers: 1, placement: { region: 'armL', wrap: 'cylinder' }, simZones: zones })
  } else {
    // B2(12/1 커프 수정): 소매는 트임 홈을 낸 대리 조각, 커프는 붙임 변을 소매단 구간에 맞춰 나눈 대리 조각. 두 끝은 잇지 않고 단추 고정점(tacks)으로 겹친다
    cb = cuffSleeveB(g)
    const sl = (s2, list) => buildPiece(`sleeve${s2}`, s2 === 'R' ? '소매(트임, 대리)' : '소매(트임, 왼, 대리)', list, { role: 'sleeve', fabricRole: 'body', layers: 1, placement: { region: `arm${s2}`, wrap: 'cylinder' } })
    sleeveR = sl('R', cb.sleeveList); sleeveL = sl('L', mirrorList(cb.sleeveList))
    // 커프: 접착 복합포(심지) 2겹. 겹 순서 층 1(소매 바깥)
    const cf = (s2, list) => buildPiece(`cuff${s2}`, s2 === 'R' ? '커프(대리)' : '커프(왼, 대리)', list, { role: get(`cuff${s2}`).role, fabricRole: get(`cuff${s2}`).fabricRole, layers: get(`cuff${s2}`).layers || 2, h: smallPieceH(),
      placement: { region: `arm${s2}`, wrap: 'cylinder', layer: 1, cuffOf: `sleeve${s2}`, overlapTop: 'endA' } })
    cuffs = [cf('R', cb.cuffList), cf('L', mirrorList(cb.cuffList))]
  }
  // ③ 스탠드: CF~CF만(양 끝 덧단 연장은 닫힌 앞판에 없으므로 자른다). 두 CF 끝을 이어 고리로(stand.join). role band(접지 않음) + 심지(trim)
  const iCfA = nearestNode(stand, stand.marks.cf[0]), iCfB = nearestNode(stand, stand.marks.cf[1])
  const iTopB = nearestNode(stand, stand.marks.cfTop[1]), iTopA = nearestNode(stand, stand.marks.cfTop[0])
  const O = stand.outline, pt = (i) => P(O[i].x, O[i].y)
  const standPc = buildPiece('collarStand', '칼라 스탠드(CF~CF)', [
    { name: 'neck', segs: nodeSegs(stand, iCfA, iCfB), rev: false, kind: 'band' },
    { name: 'endA', segs: [line(pt(iCfB), pt(iTopB))], rev: false, kind: 'seam' },
    { name: 'top', segs: nodeSegs(stand, iTopB, iTopA), rev: false, kind: 'edge' },
    { name: 'endB', segs: [line(pt(iTopA), pt(iCfA))], rev: true, kind: 'seam' },
  ], { role: 'band', fabricRole: 'trim', layers: 2, interfacing: true, h: stage === 'B' ? smallPieceH() : undefined, placement: { region: 'neck', wrap: 'cylinder', layer: 1 } })
  // ④ 깃(B1): 겉깃·안깃 2겹 + 심지, 스탠드 위 변에 봉제. 배치는 스탠드 위 변에서 바깥 아래로 접어 내린 상태(place.mjs foldDown), 겹 순서 층 2(스탠드 1 바깥).
  //    깃끝 두 점(pointL·pointR 끝)은 잇지 않는다 → CF에서 벌어진 칼라 포인트 그대로. 접힘 유지는 휴지각 없이 심지 굽힘 + 접힌 초기 배치(phys-01 4절: 칼라 접힘각 공개값 없음)
  const collarPc = stage === 'B' ? simPiece(get('collar'), { h: smallPieceH(), placement: { region: 'collar', wrap: 'cylinder', layer: 2, foldDown: { seam: 'collar', gap: 8, ...(collarPress ? { press: collarPressOf(g, collarPress === true ? {} : collarPress) } : {}) } } }) : null
  // ⑤ 뒤 박스 플리트(밤샘 ① P, docs/shirt-look-1203.md 2절 P): B단계 + backStyle boxPleat일 때만. 요크↔뒤판을 균등 이즈 대신
  //    플리트 자리(Simon back.mjs boxPleatLeft = CB ± w/2, 접힘 분량 2f씩)에서 뒤판 변을 비워(솔기 3개) 분량을 두 점에 몰아 접는다.
  //    뒤판 플리트 변(2f)의 두 끝이 요크의 같은 점(± w/2)에 봉제 = 요크 솔기에서 고정(tack). 가운데 점이 접혀 들어가 깊이 f
  const pb = stage === 'B' && d.pleatFoldMm > 0 ? backPleatB(g) : null
  const pieces = [front, pb ? pb.back : simPiece(get('back')), pb ? pb.yoke : simPiece(get('yoke')), sleeveR, sleeveL, standPc, ...cuffs, ...(collarPc ? [collarPc] : [])]
  // ---- 솔기(6-4를 대리 세트에 맞게: 앞판 R/L → front, 커프 솔기는 소매에 합쳐 없음, 칼라 깃 없음) ----
  const len = (id) => { const [pid] = id.replace('~', '').split('.'); return pieces.find((p) => p.id === pid).edges.find((e) => e.id === id.replace('~', '')).lengthMm }
  const sum = (x) => (Array.isArray(x) ? x : [x]).reduce((t, s) => t + len(s), 0)
  const seams = []
  const add = (id, a, b, kind) => seams.push({ id, a, b, reverse: false, easeMm: r2(sum(a) - sum(b)), kind })
  for (const s of ['R', 'L']) {
    add(`shoulder.${s}`, `front.shoulder${s}`, `yoke.shoulder${s}`, 'plain')
    add(`side.${s}`, `front.side${s}`, `back.side${s}`, 'plain')
    add(`armhole.${s}.front`, `sleeve${s}.capF`, `front.armhole${s}`, 'set-in')
    add(`armhole.${s}.back`, `sleeve${s}.capB`, [`yoke.armhole${s}`, `back.armhole${s}`], 'set-in')
    add(`sleeveSide.${s}`, `sleeve${s}.sideF`, `sleeve${s}.sideB`, 'plain')
  }
  if (pb) { // 솔기 3개: 가운데(박스 면) · 양옆. 플리트 변(top2·top4)은 솔기 없음(두 끝이 요크 같은 점에 달림)
    add('yoke.back', 'yoke.bottomC', 'back.top3', 'plain')
    add('yoke.back.L', 'yoke.bottomL', 'back.top1', 'plain')
    add('yoke.back.R', 'yoke.bottomR', 'back.top5', 'plain')
  } else add('yoke.back', 'yoke.bottom', 'back.top', g.seams.find((x) => x.id === 'yoke.back')?.kind || 'plain')
  // 원래 neck 솔기: 스탠드 시작 쪽 = 왼 앞판(frontL) → 같은 순서로 front.neckL(CF→N) · 요크 · front.neckR(N→CF)
  add('neck', 'collarStand.neck', ['front.neckL', '~yoke.neckL', 'yoke.neckR', '~front.neckR'], 'band')
  add('stand.join', 'collarStand.endA', 'collarStand.endB', 'plain')
  const tacks = []
  if (cuffSep) for (const s2 of ['R', 'L']) {
    // 커프 붙임 변 ↔ 소매단: 구간마다 짝(piecewise). 턱 구간(소매단 Simon drape/pleats)은 커프 pleatOnCuffMm에 몰아 붙인다 → 소매단 이즈가 턱 자리에 모임(C2)
    add(`cuff.${s2}`, cb.seamA(s2), cb.seamB(s2), 'cuff')
    seams.at(-1).piecewise = true
    // 커프 두 끝은 잇지 않는다(C1): 단춧구멍 ↔ 단추 자리 고정점만. 두 점 거리 = 커프 둘레(cb.ringMm)
    tacks.push({ id: `cuff.${s2}.button`, piece: `cuff${s2}`, pts: cb.tackPts(s2 === 'R' ? 1 : -1), restMm: CUFF_B.tackGapMm, src: 'Simon 커프 표시(단춧구멍 endA 쪽 · 단추 endB 쪽) — 단추 1개 고정. 고정점 간격 [튜닝] CUFF_B.tackDyMm' })
  }
  if (stage === 'B') {
    const c0 = g.seams.find((x) => x.id === 'collar')
    add('collar', c0.a, c0.b, 'collar') // 깃 붙임 변 ↔ 스탠드 위 변
    const fix = settleFix ?? true // 12/2 갈래 1 결정 5: B 기본에 settleFix 켬(앱 B 버튼과 같은 설정). 끄려면 simProxy(g, {settleFix: false})
    return { stage: 'B', note: '셔츠 시뮬 B단계: 깃·커프까지(커프 겹침·트임·턱)', pieces, seams, tacks, cuffInfo: { ringMm: cb.ringMm, slitMm: cb.slitMm, ...CUFF_B }, ...(pb ? { pleatInfo: pb.info } : {}), ...(fix ? { simHint: { cloth: { selfOpts: { ...SETTLE_FIX, ...(typeof fix === 'object' ? fix : {}) }, bodyVelProj: SETTLE_FIX_BODY } } } : {}) }
  }
  if (cuffSep) { // A단계 + 커프 따로(S1 12/13): 커프 쪽 정착 설정은 B와 같은 값(5mm 커프 자기 충돌 · 소매·커프 몸 충돌 반발 0)
    return { stage: 'A', cuffSeparate: true, note: '셔츠 시뮬 A단계: 칼라 깃 없이 스탠드까지 · 커프 따로', pieces, seams, tacks, cuffInfo: { ringMm: cb.ringMm, slitMm: cb.slitMm, ...CUFF_B },
      simHint: { cloth: { selfOpts: { ...SETTLE_FIX }, bodyVelProj: SETTLE_FIX_BODY } } }
  }
  return { stage: 'A', note: '셔츠 시뮬 A단계: 칼라 깃 없이 스탠드까지', pieces, seams }
}
