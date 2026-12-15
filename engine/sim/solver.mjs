// XPBD 천 솔버(작은 시간 단계, 반복 1회). 위치 mm, 질량 kg, 시간 s. 신축(변)·굽힘(이면각, 12/1)·솔기·몸 충돌·중력·감쇠.
// 컴플라이언스 α는 SI(m/N). 위치가 mm이므로 α̃ = α/dt² 가 그대로 1/kg 단위가 된다.
import { THICK } from './place.mjs'
import { createSelfCollider } from './selfcollide.mjs'
import { bendSI } from './material.mjs'

/** 주름 파장당 요소 약 4개 기준 최적 메쉬 간격의 상한(mm). Style3D SIGGRAPH 2025 "Physics-inspired Estimation of Optimal Cloth Mesh Resolution"(DOI 10.1145/3721238.3730619), research/phys-03.md:
 *  셔츠감 4.6~7.5 · 저지 3.8~6.0 · 접착 칼라 복합포 5.1~10.9 */
export const H_OPT_MAX = { woven: 7.5, knit: 6.0, fused: 10.9 }
const HAND_STUCK_SUB = 60 // substep: 손 근처 점이 투영 뒤에도 PEN_TOL 안쪽에 이만큼 연속 머물면 걸린 점(solver handProject). 시연 남 B 최대 3 · 흔든 셔츠 A 남 2009 [튜닝]
export const PEN_TOL = 1 // mm: 이보다 몸 표면에 가까우면 관통으로 센다(옷 두께 THICK=3mm 안쪽)

export const DEFAULTS = {
  // 원단 강성: fabrics.*.si(engine/sim/material.mjs, KES 공개값 SI)가 있으면 인장 = 1/E(N/m). 굽힘은 이면각 제약, B[N·m] = material.mjs bendSI(없으면 상대값 → KES 기준 환산).
  // si가 없는 원단(립 넥밴드·셔츠 심지)의 인장만 아래 상대값 경로(tensRef)를 쓴다.
  compressMul: 0,     // 0 = 촘촘한 조각(간격 ≤ H_OPT_MAX)은 압축 힘을 변마다 오일러 좌굴 하중 N_cr·w로 묶는다(아래 ECAP, research/phys-01.md 1-4절: 면내 압축 강성 공개값 없음 · N_cr이 인장 강성보다 3~4자릿수 작음). 예전 12 [튜닝]은 없앰. 수 > 0이면 옛 방식(압축 컴플라이언스 배수, 비교용)
  trimMul: 30,         // 립(넥밴드)은 낮은 장력에서 훨씬 잘 늘어난다 [가정: 립 공개 측정값 없음, td-fix-01 7절]
  trimWeftOnly: true,  // trimMul은 밴드 길이(코스) 방향에만
  tensRef: 100,       // N/m: 상대값 경로에서 stretch 값이 이 장력에서의 늘어남이라고 본다 [튜닝, si 없는 원단만]
  seamCap: 1e9,       // mm: 솔기가 한 substep에 점을 옮기는 최대 거리(끄면 큰 값)
  seamPasses: 4,
  contactDamp: 0.6,   // 접촉한 점 속도 배수(substep마다). 0.7 → 0.6(어깨선 수정 11/26): 팔을 견봉 높이로 내린 뒤 겨드랑이 아래 소매가 몸판에 닿아 느리게 떨던 것(여 표준 정착 30초 초과)을 잡는다
  frictionPBD: 1,     // 마찰 한도 = μ·(무게 g·dt² + 몸에 눌린 깊이). 감긴 천의 장력이 누르는 힘도 마찰이 된다(PBD 마찰, Macklin 2014 Unified Particle Physics 6절). 어깨선 수정(11/26)
  frictionPBDBand: 0, // 넥밴드는 눌린 깊이 마찰을 쓰지 않는다 [가정]: 0.80로 당겨 감긴 밴드는 목을 세게 눌러 PBD 마찰로 목에 붙어 버리고, 아래로 처지는 몸판과의 사이(밴드 높이 방향)가 99%까지 늘어났다
  bendEvery: 1,       // 굽힘을 몇 substep마다 풀까. 2는 몸판 압축이 선형이 된 뒤(12/1 새벽) 티셔츠가 정착하지 못함(speed99 5~6mm/s에서 멈춤) → 1(B단계 전 옛 엔진처럼 매 substep)
  coarseComp: 'linear', // 성긴 조각(간격 > H_OPT_MAX)의 압축: 'linear' 인장과 같은 강성 · 'euler' 좌굴 하중 상한 · 'zero'(카라 B단계 직후, 몸판 수축 회귀)
  stretchIters: 2,    // substep당 신축 제약 반복 수. 티셔츠 1 → 2(12/1 새벽): 몸판 압축이 선형이 되자 반복 1회로는 덜 수렴해 오버핏 여 겨드랑이·등이 떨며 정착하지 못함(speed99 4mm/s), 2회는 2.5초에 정착 [수치: 수렴]
  maxSpeed: 800,      // mm/s: substep(1/600초)당 1.3mm 이하 → 두께 4mm 자기 충돌을 뚫고 지나가지 않는다(엔진 수정 2, 이전 4000)
}

export function createCloth({ mesh, X0, fabrics, collider, opts = {} }) {
  const o = { ...DEFAULTS, ...opts }
  const n = mesh.n, rest = mesh.rest, tris = mesh.tris
  const X = Float64Array.from(X0), prev = new Float64Array(3 * n), V = new Float64Array(3 * n), W = new Float64Array(n)
  // 원단·밴드 판단은 조각 id 대신 역할로(shirt-v1 8-2): trim = 티셔츠 립 · 셔츠 심지, band = 접어 다는 립 밴드(길이 방향 무름·마찰 제외)
  const fab = (i) => (mesh.pieces[mesh.pieceOf[i]].fabricRole === 'trim' ? fabrics.trim : fabrics.body)
  const bsiCache = new Map(), bendSIOf = (f) => { if (!bsiCache.has(f)) bsiCache.set(f, f.si ? f.si.B : bendSI(f)); return bsiCache.get(f) }
  const isBand = (i) => { const p = mesh.pieces[mesh.pieceOf[i]]; return !!p.band && p.role === 'band' }
  // 질량
  const mass = new Float64Array(n)
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2]
    const ar = Math.abs((rest[2 * b] - rest[2 * a]) * (rest[2 * c + 1] - rest[2 * a + 1]) - (rest[2 * b + 1] - rest[2 * a + 1]) * (rest[2 * c] - rest[2 * a])) / 2 * 1e-6 // m²
    const m = (fab(a).gsm / 1000) * ar / 3 * (mesh.pieces[mesh.pieceOf[a]].layers || 1) // 겹 수(셔츠 요크·스탠드 2겹, 없으면 1)
    mass[a] += m; mass[b] += m; mass[c] += m
  }
  for (let i = 0; i < n; i++) W[i] = 1 / mass[i]
  // 변(신축) + 굽힘 쌍
  const emap = new Map(), ea = [], eb = [], er = [], eal = []
  const opp = new Map() // edge key → [삼각형 맞은편 꼭짓점들]
  const key = (a, b) => (a < b ? a * 1e6 + b : b * 1e6 + a)
  for (let t = 0; t < tris.length; t += 3) {
    for (let k = 0; k < 3; k++) {
      const a = tris[t + k], b = tris[t + (k + 1) % 3], c = tris[t + (k + 2) % 3], kk = key(a, b)
      if (!emap.has(kk)) {
        emap.set(kk, ea.length); ea.push(a); eb.push(b)
        const dx = rest[2 * a] - rest[2 * b], dy = rest[2 * a + 1] - rest[2 * b + 1], L = Math.hypot(dx, dy)
        er.push(L)
        const f = fab(a), c2 = (dx * dx) / (L * L) // x(위사) 성분
        const st = f.stretch.weft * c2 + f.stretch.warp * (1 - c2)
        // 립(넥밴드)은 코스 방향(위사, 밴드 길이 방향)으로만 훨씬 잘 늘어난다. 웨일 방향(밴드 높이)은 원단 warp 값 그대로(어깨선 수정 11/26:
        // 넥밴드 높이 1.5cm 새 패턴에서 오버핏 옷이 목에 걸려 밴드가 높이 방향으로 107% 늘어나던 것)
        const tm = isBand(a) ? (o.trimWeftOnly ? 1 + (o.trimMul - 1) * c2 : o.trimMul) : 1
        const ly = f.fused ? mesh.pieces[mesh.pieceOf[a]].layers || 1 : 1 // 접착 복합포: 겉감 겹 수만큼 인장 강성(심지 인장은 공개값 없음 → 뺌, 하한)
        eal.push((f.si ? c2 / f.si.E.weft + (1 - c2) / f.si.E.warp : (st / o.tensRef) * tm) / ly) // m/N(= 1/강성). si: KES 기반
        opp.set(kk, [])
      }
      opp.get(kk).push([c, a, b])
    }
  }
  const E = ea.length, EA = Uint32Array.from(ea), EB = Uint32Array.from(eb), ER = Float64Array.from(er), EAL = Float64Array.from(eal)
  // 압축 상한(카라 B단계 ②, research/phys-01.md 1-4절): 천은 면내로 거의 줄지 않고 좌굴(휨)로 줄어든다. 변마다 압축 힘을 오일러 좌굴 하중 N_cr = π²·B/L²(폭당, N/m)
  // × 변이 맡는 폭 w = (A1+A2)/(3L)(Grinspun 2003의 변 높이 h_e)까지로 묶는다. B = 변 방향으로 굽는 굽힘 강성(위사 성분 cos²), L = 변 길이. 그 위로 누르면 힘이 더 늘지 않아(좌굴 뒤 평평) 이면각 굽힘이 휨을 맡는다.
  //   예: 셔츠감 L 17.8mm → N_cr 0.082 N/m, 접착 스탠드 L 5mm → 4.7 N/m, 저지 17.8mm → 0.020 N/m. 예전 compressMul 12 [튜닝]을 대신한다 [유도: 고전 오일러 좌굴 × 이산 폭, 근사]
  const ECAP = new Float64Array(E)
  { const areaOf = (a, b, c) => Math.abs((rest[2 * b] - rest[2 * a]) * (rest[2 * c + 1] - rest[2 * a + 1]) - (rest[2 * b + 1] - rest[2 * a + 1]) * (rest[2 * c] - rest[2 * a])) / 2
    for (const [kk, list] of opp) {
      const e = emap.get(kk), a = EA[e], b = EB[e], L = ER[e]
      let A = 0; for (const [c, u, v] of list) A += areaOf(u, v, c)
      const f = fab(a), Bs = f.si ? f.si.B : bendSI(f), dx = rest[2 * a] - rest[2 * b], c2 = (dx * dx) / (L * L)
      const p = mesh.pieces[mesh.pieceOf[a]], lyB = f.fused ? 1 : p.layers || 1
      const B = (Bs.weft * c2 + Bs.warp * (1 - c2)) * lyB, Lm = L * 1e-3, w = (A * 1e-6) / (3 * Lm)
      // 메쉬가 주름 파장을 풀 수 있는 조각만(간격 ≤ 최적 간격 상한, H_OPT_MAX) 좌굴 하중으로 버틴다(좌굴이 메쉬에 그려진다).
      // 그보다 성긴 조각(몸판 17.8mm)은 압축도 인장과 같은 선형 강성(상한 없음, 12/1 새벽 회귀 수정): 육각 격자에는 경사(세로) 방향 변이 없어
      // 세로 인장을 ±60° 변 마름모가 받는데, 가로 변이 압축을 버티지 못하면 마름모가 접히며 몸판이 가로로 줄고 세로로 늘어난다(면내 기구, 좌굴과 무관).
      // 실측: 압축 0일 때 앞판 가로 변 평균 0.82~0.87·밑단 둘레 0.90~0.92, 오일러 상한(Choi & Ko 2002 좌굴 뒤 힘과 같은 크기)도 0.91~0.92 → 둘 다 원단 인장·전단 강성을 잃는다.
      // 이 간격에서 좌굴(파장 15~24mm)은 그릴 수 없으므로 면내 선형 응답(좌굴 전 원단)을 유지하는 것이 덜 틀린 쪽이다. coarseComp: 'linear'(기본) | 'euler' | 'zero'(비교용)
      const fine = (p.h || mesh.h) <= H_OPT_MAX[f.fused ? 'fused' : f.type === 'woven' ? 'woven' : 'knit'], ncr = ((Math.PI * Math.PI * B) / (Lm * Lm)) * w
      ECAP[e] = fine ? ncr : o.coarseComp === 'zero' ? 0 : o.coarseComp === 'euler' ? ncr : Infinity // N
    } }
  // 굽힘 배수(셔츠): 겹 수 × 구간 배수(zones: 패턴 y 구간, 커프 ×3). 티셔츠 조각은 둘 다 없어 1
  const bendMulOf = (c, d) => {
    const p = mesh.pieces[mesh.pieceOf[c]]
    let k = fab(c).fused ? 1 : p.layers || 1 // 접착 복합포는 굽힘을 겹 수로 곱하지 않는다(B에 복합비가 이미 들어 있음)
    if (p.zones && mesh.pieceOf[c] === mesh.pieceOf[d]) { const y = (rest[2 * c + 1] + rest[2 * d + 1]) / 2; for (const z of p.zones) if (y >= z.y0 && y <= z.y1) k *= z.bendMul }
    return k
  }
  // ---- 굽힘: 이면각(dihedral) XPBD 제약 (카라 B단계 ②, 티셔츠·셔츠 공통) ----
  // 변 (a,b)를 공유하는 두 삼각형 (a,b,c)·(b,a,d)의 부호 있는 이면각 θ와 휴지각 θ0의 차 C = θ − θ0.
  // 에너지 ½·k·C², k = B·|e|²/(A1+A2) [N·m] (= 3|e|²/Ā·B, Ā = (A1+A2)/3: Grinspun 2003 Discrete Shells · Bergou 2006).
  //   상수 확인(scratch shells.mjs): 원통(반지름 R) 위 정삼각 격자에서 Σ|e|²/(A1+A2)·θ² = ∫κ²dA × 1.00(±1%, 격자 방향 0·30·45·90°) → ½B∫κ²dA(판 굽힘)와 같다. 환산 계수 없음.
  // B는 원단 SI(material.mjs bendSI: KES B[N·m])에서 바로. 방향: 변에 수직인 방향이 굽는 방향 → B = B위사·sin²φ + B경사·cos²φ (φ = 변과 x(위사) 사이 각)
  // 단위: 위치 mm라 C는 rad, ∇C는 1/mm. 에너지 단위 kg·mm²/s² = 1e-6 J → α' = 1e-6/k.
  // 휴지각: 기본 0(평면). piece.folds [{line:[[x,y],[x,y]], angleDeg}]: 그 선 위 변. seam.foldDeg: 솔기를 건너는 굽힘(두 조각 삼각형을 솔기 짝으로 이은 경첩)
  const ha = [], hb = [], hc = [], hd = [], hth = [], hal = [], pressH = [] // pressH: 다림질 경첩(배치 이면각을 휴지각으로)
  const triArea = (a, b, c) => Math.abs((rest[2 * b] - rest[2 * a]) * (rest[2 * c + 1] - rest[2 * a + 1]) - (rest[2 * b + 1] - rest[2 * a + 1]) * (rest[2 * c] - rest[2 * a])) / 2
  const Bdir = (f, a, b) => { const B = bendSIOf(f), dx = rest[2 * a] - rest[2 * b], dy = rest[2 * a + 1] - rest[2 * b + 1], L2 = dx * dx + dy * dy || 1; return B.weft * (dy * dy) / L2 + B.warp * (dx * dx) / L2 }
  const foldOf = (a, b) => { // 조각 내부 접힘선(piece.folds) 위 변이면 휴지각(rad)
    const p = mesh.pieces[mesh.pieceOf[a]]
    if (!p.folds) return 0
    const mx = (rest[2 * a] + rest[2 * b]) / 2, my = (rest[2 * a + 1] + rest[2 * b + 1]) / 2
    for (const fd of p.folds) {
      const [[x0, y0], [x1, y1]] = fd.line, lx = x1 - x0, ly = y1 - y0, ll = Math.hypot(lx, ly) || 1
      const dist = Math.abs((mx - x0) * ly - (my - y0) * lx) / ll, ex = rest[2 * b] - rest[2 * a], ey = rest[2 * b + 1] - rest[2 * a + 1]
      if (dist < (p.h || mesh.h) * 0.25 && Math.abs(ex * ly - ey * lx) / (ll * (Math.hypot(ex, ey) || 1)) < 0.2) return (fd.angleDeg * Math.PI) / 180
    }
    return 0
  }
  for (const [kk, list] of opp) {
    if (list.length !== 2) continue
    const c = list[0][0], a = list[0][1], b = list[0][2], d = list[1][0]
    const A12 = (triArea(a, b, c) + triArea(a, b, d)) * 1e-6, L2 = er[emap.get(kk)] ** 2 * 1e-6 // m², m²
    const k = (Bdir(fab(a), a, b) * L2 / A12) * bendMulOf(c, d) // N·m
    if (mesh.pressV && mesh.pressV[a] && mesh.pressV[b]) pressH.push(ha.length)
    ha.push(a); hb.push(b); hc.push(c); hd.push(d); hth.push(foldOf(a, b)); hal.push(1e-6 / k)
  }
  // 솔기를 건너는 경첩(seam.foldDeg, 예: 깃↔스탠드): 솔기 짝 줄 A(a0,a1…)·B(b0,b1…). 이웃한 두 짝마다 A쪽 삼각형의 맞은편 점 c, B쪽 삼각형의 맞은편 점 d.
  // 경첩 변은 A쪽 점(a_i, a_i+1) — 솔기가 b를 a에 붙여 둔다. 휴지각의 부호는 배치(접어 놓은 방향)에서 정한다(setFoldSigns).
  const oppOf = (u, v) => { const l = opp.get(key(u, v)); return l && l.length === 1 ? l[0][0] : -1 }
  const seamHinge = []
  for (const s of mesh.seams) {
    const pressed = (mesh.pressSeams || []).includes(s.id) // 다림질 솔기(place.mjs foldDown.press): 휴지각은 아래에서 배치 이면각으로
    if ((s.foldDeg == null && !pressed) || (o.skipSeams || []).includes(s.id)) continue
    for (let k = 0; k + 3 < s.pairs.length; k += 2) {
      const a0 = s.pairs[k], b0 = s.pairs[k + 1], a1 = s.pairs[k + 2], b1 = s.pairs[k + 3]
      const c = oppOf(a0, a1), d = oppOf(b0, b1)
      if (c < 0 || d < 0) continue
      const Lm = Math.hypot(rest[2 * a0] - rest[2 * a1], rest[2 * a0 + 1] - rest[2 * a1 + 1]) * 1e-3, A12 = (triArea(a0, a1, c) + triArea(b0, b1, d)) * 1e-6
      const B = (Bdir(fab(a0), a0, a1) * bendMulOf(c, c) + Bdir(fab(b0), b0, b1) * bendMulOf(d, d)) / 2 // 두 조각 평균
      if (pressed) pressH.push(ha.length); else seamHinge.push(ha.length)
      ha.push(a0); hb.push(a1); hc.push(c); hd.push(d); hth.push(((s.foldDeg ?? 0) * Math.PI) / 180); hal.push(1e-6 / (B * Lm * Lm / A12))
    }
  }
  // 메모리 순서: 경첩을 첫 꼭짓점 순으로 정렬(캐시 적중 → 프레임 비용). 솔기 경첩 번호는 새 순서로 옮긴다
  const ord = ha.map((_, k) => k).sort((p, q) => Math.min(ha[p], hb[p]) - Math.min(ha[q], hb[q])), inv = new Uint32Array(ord.length)
  ord.forEach((k, j) => { inv[k] = j })
  const BE = ha.length, HA = Uint32Array.from(ord, (k) => ha[k]), HB = Uint32Array.from(ord, (k) => hb[k]), HC = Uint32Array.from(ord, (k) => hc[k]), HD = Uint32Array.from(ord, (k) => hd[k]), HTH = Float64Array.from(ord, (k) => hth[k]), HAL = Float64Array.from(ord, (k) => hal[k])
  const SEAM_HINGE = Uint32Array.from(seamHinge, (k) => inv[k])
  const hg = new Float64Array(12) // 경첩 하나의 기울기 (a,b,c,d) × xyz
  /** 경첩 h의 부호 있는 이면각(rad)과 기울기(hg). 평평 = 0. 기울기는 Bridson 2003식: ∂θ/∂c = n̂1/h1, ∂θ/∂d = n̂2/h2, 변 끝점은 투영 비율로 나눔(합 0·회전 불변) */
  function hingeAngle(h, P, grad) {
    const a = 3 * HA[h], b = 3 * HB[h], c = 3 * HC[h], d = 3 * HD[h]
    const ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], ez = P[b + 2] - P[a + 2], el = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1e-9
    const cx = P[c] - P[a], cy = P[c + 1] - P[a + 1], cz = P[c + 2] - P[a + 2], dx = P[d] - P[a], dy = P[d + 1] - P[a + 1], dz = P[d + 2] - P[a + 2]
    const n1x = ey * cz - ez * cy, n1y = ez * cx - ex * cz, n1z = ex * cy - ey * cx // (b−a)×(c−a)
    const n2x = dy * ez - dz * ey, n2y = dz * ex - dx * ez, n2z = dx * ey - dy * ex // (d−a)×(b−a)
    const q1 = n1x * n1x + n1y * n1y + n1z * n1z, q2 = n2x * n2x + n2y * n2y + n2z * n2z
    if (q1 < 1e-12 || q2 < 1e-12) return NaN
    const sx = n1y * n2z - n1z * n2y, sy = n1z * n2x - n1x * n2z, sz = n1x * n2y - n1y * n2x
    const th = Math.atan2((sx * ex + sy * ey + sz * ez) / el, n1x * n2x + n1y * n2y + n1z * n2z)
    if (grad) {
      const k1 = -el / q1, k2 = -el / q2 // n̂/h = n·|e|/|n|²
      const tc = (cx * ex + cy * ey + cz * ez) / (el * el), td = (dx * ex + dy * ey + dz * ez) / (el * el)
      grad[6] = k1 * n1x; grad[7] = k1 * n1y; grad[8] = k1 * n1z
      grad[9] = k2 * n2x; grad[10] = k2 * n2y; grad[11] = k2 * n2z
      for (let q = 0; q < 3; q++) {
        grad[q] = -(1 - tc) * grad[6 + q] - (1 - td) * grad[9 + q]
        grad[3 + q] = -tc * grad[6 + q] - td * grad[9 + q]
      }
    }
    return th
  }
  /** 솔기 접힘 경첩의 휴지각 부호를 지금 위치(배치)의 접힌 방향으로 맞춘다 */
  function setFoldSigns(P) {
    for (const h of SEAM_HINGE) { const th = hingeAngle(h, P); if (Number.isFinite(th) && th * HTH[h] < 0) HTH[h] = -HTH[h] }
  }
  setFoldSigns(X)
  // 다림질(press, research/sew-01.md 4절 "다림질 = 그 선의 쉬는 각도 변경"): 완성품 모양으로 놓은 배치의 이면각을 휴지각으로 고정. 없으면 이 줄은 아무것도 안 함(티셔츠·셔츠 A)
  for (const k of pressH) { const h = inv[k], th = hingeAngle(h, X); if (Number.isFinite(th)) HTH[h] = th }
  // 솔기
  const seamA = [], seamB = []
  for (const s of mesh.seams) if (!s.tack && !(o.skipSeams || []).includes(s.id)) for (let k = 0; k < s.pairs.length; k += 2) { seamA.push(s.pairs[k]); seamB.push(s.pairs[k + 1]) }
  const SA = Uint32Array.from(seamA), SB = Uint32Array.from(seamB), SN = SA.length
  // 고정점(12/1 커프 단추, mesh seam tack): 솔기와 같은 컴플라이언스 램프로 당기되 거리 restMm(겹 사이 간격)을 남긴다. 없으면 이 경로는 돌지 않는다(티셔츠·셔츠 A 그대로)
  const SD0 = new Float64Array(SN)
  for (let q = 0; q < SN; q++) { const a = 3 * SA[q], b = 3 * SB[q]; SD0[q] = Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]) }
  const tA = [], tB = [], tR = []
  for (const s of mesh.seams) if (s.tack) for (let k = 0; k < s.pairs.length; k += 2) { tA.push(s.pairs[k]); tB.push(s.pairs[k + 1]); tR.push(s.restMm || 0) }
  const TN = tA.length
  const TD0 = tA.map((a, q) => Math.hypot(X[3 * a] - X[3 * tB[q]], X[3 * a + 1] - X[3 * tB[q] + 1], X[3 * a + 2] - X[3 * tB[q] + 2]))
  const PT = mesh.pleatTacks || [], PTN = PT.length // 박스 플리트 안 접힘 고정점(밤샘 ① Opus high P, 옵션: placement.underlay가 있을 때만)
  const g3 = new Float64Array(3)
  const selfC = o.selfCollide === false ? null : createSelfCollider(mesh, { collider, mu: fabrics.body.friction ?? 0.5, ...(o.selfOpts || {}) })
  const state = { selfOn: true, gravity: 0, damp: 10, seamAlpha: 1e-1, time: 0, friction: fabrics.body.friction ?? 0.5 }

  const fr0 = 9810, contact = new Uint8Array(n), bandV = new Uint8Array(n)
  // bodyVelProj(옵션, 기본 끔 · 밤샘 ① Opus high): 몸 충돌로 밀린 점의 바깥 법선 속도를 지운다(반발 0 접촉, Müller 2007 PBD 3.4절). 'fine' = 촘촘한 조각(커프·깃·스탠드) 점만 · 'arm' = 소매·커프 점만
  const bodyN = o.bodyVelProj ? new Float64Array(3 * n) : null, bodyHit = bodyN ? new Uint8Array(n) : null, bodyOn = bodyN ? new Uint8Array(n) : null
  if (bodyOn) for (let i = 0; i < n; i++) { const p = mesh.pieces[mesh.pieceOf[i]]; bodyOn[i] = o.bodyVelProj === 'fine' ? (p.h && mesh.h && p.h < mesh.h ? 1 : 0) : o.bodyVelProj === 'arm' ? (p.role === 'sleeve' || p.role === 'cuff' ? 1 : 0) : 1 }
  for (let i = 0; i < n; i++) bandV[i] = isBand(i) ? 1 : 0
  // 거리 다시 재기 생략: 거리 함수가 튀지 않는 구간(목 아래 −80mm ~ 다리·손 시작 위)에서만, 변화율 2로 잡아 여유를 둔다. 어깨(−25까지)·변화율 1.5는 놓치는 점이 나와 쓰지 않는다. 실제 실행 15벌에서 생략 2억 1천만 번마다 다시 재 본 놓침 0(test/out/sim-f/work/audit.mjs)
  const bodySl = new Float64Array(n), bodyX = new Float64Array(3 * n), BZT = collider.yLeg + 15
  let BZA = collider.yHand + 15
  // M 팔 내리기(12/5): 충돌면 팔이 움직이면(collider.armAngle이 바뀜) 거리 생략 기억을 지우고 손 높이를 다시 읽는다(움직이는 동안은 매 substep 다시 잰다). 팔을 안 움직이면 예전과 같다
  let armSeen = collider.armAngle
  function collide(dt, friction) {
    if (collider.armAngle !== armSeen) { armSeen = collider.armAngle; BZA = collider.yHand + 15; bodySl.fill(0) }
    // 충돌 + 마찰 (솔기는 그 뒤에 맞춘다: 짝 점이 같은 자리에 오게. 옷 두께 3mm 여유로 몸 안에는 들어가지 않는다)(쿨롱: 접선 이동을 μ·g·dt² 만큼 줄인다)
    const fr = friction ? state.friction * fr0 * dt * dt : 0
    for (let i = 0; i < n; i++) {
      const j = 3 * i
      const sl = bodySl[i] // 몸에서 떨어진 점은 그 여유보다 덜 움직인 동안 거리를 다시 재지 않는다(결과 같음: 아래 bodySl)
      if (sl > 0) { const ux = X[j] - bodyX[j], uy = X[j + 1] - bodyX[j + 1], uz = X[j + 2] - bodyX[j + 2]; if (ux * ux + uy * uy + uz * uz < sl * sl) { contact[i] = 0; continue } }
      const d = collider.sdf(X[j], X[j + 1], X[j + 2], g3, THICK) // g3는 d < THICK일 때만 쓴다(다리 기울기 생략, 거리 같음)
      contact[i] = d < THICK + 0.3 ? 1 : 0
      if (d > 4.5 && X[j + 1] < -80 && X[j + 1] > (X[j] < 330 && X[j] > -330 ? BZT : BZA)) { bodySl[i] = (d - THICK - 0.4) / 2; bodyX[j] = X[j]; bodyX[j + 1] = X[j + 1]; bodyX[j + 2] = X[j + 2] } else bodySl[i] = 0
      if (d < THICK) {
        const k = THICK - d
        X[j] += g3[0] * k; X[j + 1] += g3[1] * k; X[j + 2] += g3[2] * k
        if (bodyN && bodyOn[i]) { bodyN[j] = g3[0]; bodyN[j + 1] = g3[1]; bodyN[j + 2] = g3[2]; bodyHit[i] = 1 }
        const mx = X[j] - prev[j], my = X[j + 1] - prev[j + 1], mz = X[j + 2] - prev[j + 2]
        const nd = mx * g3[0] + my * g3[1] + mz * g3[2]
        const tx = mx - nd * g3[0], ty = my - nd * g3[1], tz = mz - nd * g3[2], tl = Math.sqrt(tx * tx + ty * ty + tz * tz)
        const lim = o.frictionPBD ? fr + state.friction * k * (bandV[i] ? o.frictionPBDBand : o.frictionPBD) : fr
        if (tl > 1e-12) { const r = Math.min(1, lim / tl); X[j] -= tx * r; X[j + 1] -= ty * r; X[j + 2] -= tz * r }
        if (handFix && X[j + 1] < BZA && collider.inHandBox(X[j], X[j + 1], X[j + 2])) handProject(j)
      }
    }
  }
  // 손 근처 투영 다시 확인(12/5 셔츠 A 남 흔든 1벌 관통): 손 거리(손바닥·손가락 타원체 근사 거리 + 팔과 부드러운 합)는 기울기 크기가 1보다 작은 곳이 있어
  //   한 번 투영(THICK − d만큼 법선으로)으로는 두께까지 나오지 못한다(소매가 손등을 덮은 몸에서 투영 뒤 0.59mm에 봉제 끝까지 머묾).
  //   투영 뒤에도 PEN_TOL 안쪽에 HAND_STUCK substep 연속 머문 점만 '걸린 점'으로 표시하고, 그 점은 그 뒤 투영 뒤 거리가 HAND_REFINE 아래면 두께까지 몇 번 더 민다.
  //   시연 남 B(커프가 손 위)도 투영 뒤 0.85mm까지 잠깐 들어가므로 거리 문턱만으로는 가를 수 없다 → 머문 시간으로 가른다. 걸린 점이 없으면 예전과 한 비트도 같다.
  //   state.handFixed = 다시 민 횟수 · state.handRun = 가장 길게 머문 substep 수(진단)
  const handFix = typeof collider.inHandBox === 'function', HAND_REFINE = THICK - 0.5, HAND_STUCK = HAND_STUCK_SUB
  let handRun = null, handLatch = null
  function handProject(j) {
    let d = collider.sdf(X[j], X[j + 1], X[j + 2], g3, THICK)
    const i = j / 3
    if (!handRun) { handRun = new Uint16Array(n); handLatch = new Uint8Array(n) }
    if (!handLatch[i]) {
      if (d >= PEN_TOL) { handRun[i] = 0; return }
      if (handRun[i] < 65535) handRun[i]++
      if (handRun[i] > (state.handRun || 0)) state.handRun = handRun[i]
      if (handRun[i] < HAND_STUCK) return
      handLatch[i] = 1
    }
    if (d >= HAND_REFINE) return
    state.handFixed = (state.handFixed || 0) + 1
    for (let it = 0; it < 4 && d < THICK; it++) { const k = THICK - d; X[j] += g3[0] * k; X[j + 1] += g3[1] * k; X[j + 2] += g3[2] * k; d = collider.sdf(X[j], X[j + 1], X[j + 2], g3, THICK) }
  }

  /** 굽힘 한 번 훑기(이면각 XPBD). hingeAngle과 같은 식을 줄여 펼친 것(프레임 비용: 함수 호출·기울기 배열 없이) */
  const A3 = 1 / 3, A5 = 1 / 5, A7 = 1 / 7, A9 = 1 / 9, A11 = 1 / 11, A13 = 1 / 13
  function bendPass(at2) {
    for (let h = 0; h < BE; h++) {
      const ia = HA[h], ib = HB[h], ic = HC[h], id = HD[h], a = 3 * ia, b = 3 * ib, c = 3 * ic, d = 3 * id
      const ax = X[a], ay = X[a + 1], az = X[a + 2]
      const ex = X[b] - ax, ey = X[b + 1] - ay, ez = X[b + 2] - az
      const cx = X[c] - ax, cy = X[c + 1] - ay, cz = X[c + 2] - az, dx = X[d] - ax, dy = X[d + 1] - ay, dz = X[d + 2] - az
      const n1x = ey * cz - ez * cy, n1y = ez * cx - ex * cz, n1z = ex * cy - ey * cx
      const n2x = dy * ez - dz * ey, n2y = dz * ex - dx * ez, n2z = dx * ey - dy * ex
      const q1 = n1x * n1x + n1y * n1y + n1z * n1z, q2 = n2x * n2x + n2y * n2y + n2z * n2z, e2 = ex * ex + ey * ey + ez * ez
      if (q1 < 1e-12 || q2 < 1e-12 || e2 < 1e-12) continue
      const el = Math.sqrt(e2)
      const sn = ((n1y * n2z - n1z * n2y) * ex + (n1z * n2x - n1x * n2z) * ey + (n1x * n2y - n1y * n2x) * ez) / el
      const cs = n1x * n2x + n1y * n2y + n1z * n2z
      let C
      if (cs > 0 && sn < 0.25 * cs && sn > -0.25 * cs) { const t = sn / cs, u = t * t, u2 = u * u; C = t * ((1 - u * A3) + u2 * ((A5 - u * A7) + u2 * ((A9 - u * A11) + u2 * A13))) - HTH[h] } // |θ| < 14°: 급수(오차 < 1e-10 rad). atan2 호출이 이 루프 비용의 큰 몫이었다
      else C = Math.atan2(sn, cs) - HTH[h]
      if (C > Math.PI) C -= 2 * Math.PI; else if (C < -Math.PI) C += 2 * Math.PI
      const k1 = -el / q1, k2 = -el / q2, tc = (cx * ex + cy * ey + cz * ez) / e2, td = (dx * ex + dy * ey + dz * ez) / e2
      const gcx = k1 * n1x, gcy = k1 * n1y, gcz = k1 * n1z, gdx = k2 * n2x, gdy = k2 * n2y, gdz = k2 * n2z
      const uc = 1 - tc, ud = 1 - td
      const gax = -uc * gcx - ud * gdx, gay = -uc * gcy - ud * gdy, gaz = -uc * gcz - ud * gdz
      const gbx = -tc * gcx - td * gdx, gby = -tc * gcy - td * gdy, gbz = -tc * gcz - td * gdz
      const w0 = W[ia], w1 = W[ib], w2 = W[ic], w3 = W[id]
      const den = w0 * (gax * gax + gay * gay + gaz * gaz) + w1 * (gbx * gbx + gby * gby + gbz * gbz) + w2 * (gcx * gcx + gcy * gcy + gcz * gcz) + w3 * (gdx * gdx + gdy * gdy + gdz * gdz) + HAL[h] * at2
      const lam = -C / den, l0 = w0 * lam, l1 = w1 * lam, l2 = w2 * lam, l3 = w3 * lam
      X[a] += l0 * gax; X[a + 1] += l0 * gay; X[a + 2] += l0 * gaz
      X[b] += l1 * gbx; X[b + 1] += l1 * gby; X[b + 2] += l1 * gbz
      X[c] += l2 * gcx; X[c + 1] += l2 * gcy; X[c + 2] += l2 * gcz
      X[d] += l3 * gdx; X[d + 1] += l3 * gdy; X[d + 2] += l3 * gdz
    }
  }
  let dtS = 1 / 600, bendTick = 0, edt = 0
  const EI = new Float64Array(E), EC = new Float64Array(E)
  function substep(dt) {
    dtS = dt
    const g = state.gravity, idt = 1 / dt, at2 = 1 / (dt * dt)
    for (let i = 0; i < n; i++) {
      const j = 3 * i
      prev[j] = X[j]; prev[j + 1] = X[j + 1]; prev[j + 2] = X[j + 2]
      V[j + 1] -= g * dt
      X[j] += V[j] * dt; X[j + 1] += V[j + 1] * dt; X[j + 2] += V[j + 2] * dt
    }
    const cmul = o.compressMul, capK = 1e3 * dtS * dtS
    if (dt !== edt) { edt = dt; for (let e = 0; e < E; e++) { EI[e] = 1 / (W[EA[e]] + W[EB[e]] + EAL[e] * at2); EC[e] = ECAP[e] * capK } }
    const TR = state.trace // 진단용(밤샘 ① Opus high): state.trace = {v, log} 이면 단계별 위치 기록(traceAt). 기본 없음 — 12/2 기본 경로 비용 복구로 기록 함수는 substep 밖
    if (TR) traceAt(TR, 'pred')
    if (!cmul) for (let it = 0; it < o.stretchIters; it++) for (let e = 0; e < E; e++) { // 기본 경로(compressMul 0). 아래 일반 경로와 같은 식·같은 순서(12/1 성능: 결과 비트 동일)
      const ia = EA[e], ib = EB[e], a = 3 * ia, b = 3 * ib
      const dx = X[a] - X[b], dy = X[a + 1] - X[b + 1], dz = X[a + 2] - X[b + 2]
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, C = l - ER[e]
      const wa = W[ia], wb = W[ib]
      // 1/(wa + wb + α̃)와 압축 상한 λ는 dt가 같으면 변하지 않아 미리 계산(나눗셈 하나를 곱셈으로)
      // 압축 상한을 분기 없이: C ≥ 0이면 λ ≤ 0 ≤ 상한이라 min이 λ를 그대로 둔다(NaN·−0도 같은 값). C < 0의 분기 예측 실패가 신축 반복 비용의 큰 몫이었다
      const lam = Math.min(-C * EI[e], EC[e])
      const k = lam / l
      X[a] += wa * k * dx; X[a + 1] += wa * k * dy; X[a + 2] += wa * k * dz
      X[b] -= wb * k * dx; X[b + 1] -= wb * k * dy; X[b + 2] -= wb * k * dz
    }
    else for (let it = 0; it < o.stretchIters; it++) for (let e = 0; e < E; e++) { // 신축(우븐 셔츠는 stretchIters 2: 뻣뻣한 원단이 1회 반복으로는 덜 수렴해 늘어나 보인다, shirt-v1 8-1)
      const a = 3 * EA[e], b = 3 * EB[e]
      const dx = X[a] - X[b], dy = X[a + 1] - X[b + 1], dz = X[a + 2] - X[b + 2]
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, C = l - ER[e]
      const al = (C < 0 && cmul ? EAL[e] * cmul : EAL[e]) * at2
      const wa = W[EA[e]], wb = W[EB[e]]
      let lam = -C / (wa + wb + al)
      if (C < 0 && !cmul) { const cap = ECAP[e] * capK; if (lam > cap) lam = cap } // 압축 힘 ≤ N_cr·w (λ/Δt² = 힘, kg·mm/s² = 1e-3 N). 성긴 조각은 ECAP = ∞(선형)
      const k = lam / l
      X[a] += wa * k * dx; X[a + 1] += wa * k * dy; X[a + 2] += wa * k * dz
      X[b] -= wb * k * dx; X[b + 1] -= wb * k * dy; X[b + 2] -= wb * k * dz
    }
    // 굽힘(이면각): bendEvery substep마다 한 번, 그 사이 시간(bendEvery·dt)의 컴플라이언스 α/(k·dt)²로 푼다(XPBD는 제약마다 다른 시간 간격을 써도 강성이 같다).
    // 기본 1(매 substep). 2는 프레임 비용을 3ms쯤 줄이지만 몸판 압축이 선형이면 정착하지 못한다(12/1 새벽). 그 비용은 몸 충돌 Math.hypot → sqrt로 메꿈(collide.mjs)
    if (TR) traceAt(TR, 'stretch')
    if (!o.noBend && ++bendTick >= o.bendEvery) { bendTick = 0; bendPass(at2 / (o.bendEvery * o.bendEvery)) }
    if (TR) traceAt(TR, 'bend')
    const selfLate = o.selfLate
    if (selfC && state.selfOn && !selfLate) selfC.solve(X, prev, W) // 옷 자기 충돌(모든 조각 쌍)
    if (TR) traceAt(TR, 'self')
    collide(dt, true)
    if (TR) traceAt(TR, 'body')
    { const al = state.seamAlpha * at2 // 솔기: 거리 0 (여러 번 훑어 모서리처럼 솔기가 겹치는 점도 맞춘다)
      const gf = state.seamGap || 0 // 솔기 목표 간격 비율(1 → 0): 봉제 속도를 묶는 준정적 봉제(0이면 예전과 같음)
      if (gf > 0) seamGapPass(al, gf)
      else for (let pass = 0; pass < o.seamPasses; pass++) for (let s = 0; s < SN; s++) {
        const a = 3 * SA[s], b = 3 * SB[s]
        const wa = W[SA[s]], wb = W[SB[s]], k = 1 / (wa + wb + al)
        const dx = X[a] - X[b], dy = X[a + 1] - X[b + 1], dz = X[a + 2] - X[b + 2]
        let kk = k
        const mv = Math.sqrt(dx * dx + dy * dy + dz * dz) * Math.max(wa, wb) * k // 한 단계 이동량 상한(몸을 뚫고 건너가지 않게)
        if (mv > o.seamCap) kk = (k * o.seamCap) / mv
        X[a] -= wa * kk * dx; X[a + 1] -= wa * kk * dy; X[a + 2] -= wa * kk * dz
        X[b] += wb * kk * dx; X[b + 1] += wb * kk * dy; X[b + 2] += wb * kk * dz
      }
      for (let s = 0; s < TN; s++) { // 고정점: |a − b| → restMm(0이면 솔기와 같은 식)
        const a = 3 * tA[s], b = 3 * tB[s], wa = W[tA[s]], wb = W[tB[s]]
        const dx = X[a] - X[b], dy = X[a + 1] - X[b + 1], dz = X[a + 2] - X[b + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz)
        const tr = gf > 0 ? Math.max(tR[s], TD0[s] * gf) : tR[s]
        if (d < 1e-9 || (gf > 0 && d <= tr)) continue
        let kk = (d - tr) / d / (wa + wb + al)
        const mv = Math.abs(d - tr) * Math.max(wa, wb) / (wa + wb + al)
        if (mv > o.seamCap) kk *= o.seamCap / mv
        X[a] -= wa * kk * dx; X[a + 1] -= wa * kk * dy; X[a + 2] -= wa * kk * dz
        X[b] += wb * kk * dx; X[b + 1] += wb * kk * dy; X[b + 2] += wb * kk * dz
      }
      if (PTN) pleatPass(al)
      if (gf > 0) seamBody() }
    if (TR) traceAt(TR, 'seam')
    if (selfC && state.selfOn && selfLate) { selfC.solve(X, prev, W); collide(dt, false) } // 솔기가 천을 끌고 지나가지 않게 마지막에 한 번 더
    const damp = Math.max(0, 1 - state.damp * dt), vmax = o.maxSpeed, selfMark = selfC && state.selfOn && o.selfDamp !== false ? selfC.mark : null, pushV = selfMark && selfC.pushV
    if (bodyHit || pushV) velExt(damp, vmax, selfMark, pushV, idt) // 옵션(bodyVelProj·velProj) 켬일 때만. 꺼지면 아래 예전 루프 그대로
    else for (let v = 0, i = 0; v < n; v++, i += 3) {
      const dm = contact[v] || (selfMark && selfMark[v]) ? damp * o.contactDamp : damp // 몸·천에 닿은 점은 접촉 점성으로 떨림을 죽인다
      let vx = (X[i] - prev[i]) * idt * dm, vy = (X[i + 1] - prev[i + 1]) * idt * dm, vz = (X[i + 2] - prev[i + 2]) * idt * dm
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz)
      if (sp > vmax) { const r = vmax / sp; vx *= r; vy *= r; vz *= r }
      V[i] = vx; V[i + 1] = vy; V[i + 2] = vz
    }
    state.time += dt
  }

  // ── 옵션 경로 보조(12/2 기본 경로 비용 복구: substep 함수 밖에 두어 옵션이 꺼진 기본 경로 코드를 예전과 같게) ──
  /** 진단 기록: state.trace = {v, log} 또는 {vs, log} */
  function traceAt(TR, tag) { if (TR.vs) { const a = new Float64Array(3 * TR.vs.length); TR.vs.forEach((v, k) => { a[3 * k] = X[3 * v]; a[3 * k + 1] = X[3 * v + 1]; a[3 * k + 2] = X[3 * v + 2] }); TR.log.push([tag, a]) } else { const j = 3 * TR.v; TR.log.push([tag, X[j], X[j + 1], X[j + 2]]) } }
  // 봉제 중: 솔기·고정점이 끈 점이 몸속을 지나지 않게 한 번 더 몸 밖으로(솔기가 몸 충돌보다 뒤라 마지막에 끈 거리만큼 몸속에 남는다)
  let seamV = null
  function seamBody() {
    if (!seamV) seamV = Uint32Array.from(new Set([...seamA, ...seamB, ...tA, ...tB]))
    for (let q = 0; q < seamV.length; q++) { const v = seamV[q], j = 3 * v, sl = bodySl[v]; if (sl > 0) { const ux = X[j] - bodyX[j], uy = X[j + 1] - bodyX[j + 1], uz = X[j + 2] - bodyX[j + 2]; if (ux * ux + uy * uy + uz * uz < sl * sl) continue }
      const d = collider.sdf(X[j], X[j + 1], X[j + 2], g3, THICK); if (d < THICK) { const k = THICK - d; X[j] += g3[0] * k; X[j + 1] += g3[1] * k; X[j + 2] += g3[2] * k } }
  }
  /** 봉제 중 솔기: 짝 거리를 (배치 거리 × gf) 이하로만 줄인다 */
  function seamGapPass(al, gf) {
    for (let pass = 0; pass < o.seamPasses; pass++) for (let s = 0; s < SN; s++) {
      const a = 3 * SA[s], b = 3 * SB[s], wa = W[SA[s]], wb = W[SB[s]]
      const dx = X[a] - X[b], dy = X[a + 1] - X[b + 1], dz = X[a + 2] - X[b + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz), r = SD0[s] * gf
      if (d <= r || d < 1e-9) continue
      const kk = (d - r) / d / (wa + wb + al)
      X[a] -= wa * kk * dx; X[a + 1] -= wa * kk * dy; X[a + 2] -= wa * kk * dz
      X[b] += wb * kk * dx; X[b + 1] += wb * kk * dy; X[b + 2] += wb * kk * dz
    }
  }
  /** 박스 플리트 안 접힘 고정점 */
  function pleatPass(al) {
    for (let s = 0; s < PTN; s++) { // 박스 플리트 안 접힘 고정점(place.mjs pleatTacks, 없으면 안 돎): 점 i ↔ 목표점 (1−u)·e0 + u·e1 − 몸 바깥 방향·depth, 솔기와 같은 컴플라이언스
      const p = PT[s], i = 3 * p.i, a = 3 * p.e0, b = 3 * p.e1, u = p.u, wi = W[p.i], wa = 0, wb = 0 // 목표점(옆 면 솔기선) 쪽은 움직이지 않는다: 당기면 요크 솔기가 벌어졌다(1.7mm)
      let ax = X[a] * (1 - u) + X[b] * u, ay = X[a + 1] * (1 - u) + X[b + 1] * u, az = X[a + 2] * (1 - u) + X[b + 2] * u
      collider.part(0, ax, ay, az, g3); ax -= g3[0] * p.depth; ay -= g3[1] * p.depth; az -= g3[2] * p.depth
      const dx = X[i] - ax, dy = X[i + 1] - ay, dz = X[i + 2] - az, d = Math.sqrt(dx * dx + dy * dy + dz * dz)
      if (d < 1e-9) continue
      const kk = 1 / (wi + wa * (1 - u) + wb * u + al)
      X[i] -= wi * kk * dx; X[i + 1] -= wi * kk * dy; X[i + 2] -= wi * kk * dz
      X[a] += wa * kk * dx; X[a + 1] += wa * kk * dy; X[a + 2] += wa * kk * dz
      X[b] += wb * kk * dx; X[b + 1] += wb * kk * dy; X[b + 2] += wb * kk * dz
    }
  }
  /** 속도 갱신(옵션 bodyVelProj·velProj 포함) */
  function velExt(damp, vmax, selfMark, pushV, idt) {
    for (let v = 0, i = 0; v < n; v++, i += 3) {
      const dm = contact[v] || (selfMark && selfMark[v]) ? damp * o.contactDamp : damp // 몸·천에 닿은 점은 접촉 점성으로 떨림을 죽인다
      let vx = (X[i] - prev[i]) * idt * dm, vy = (X[i + 1] - prev[i + 1]) * idt * dm, vz = (X[i + 2] - prev[i + 2]) * idt * dm
      if (bodyHit && bodyHit[v]) { const vn = vx * bodyN[i] + vy * bodyN[i + 1] + vz * bodyN[i + 2]; if (vn > 0) { vx -= vn * bodyN[i]; vy -= vn * bodyN[i + 1]; vz -= vn * bodyN[i + 2] } bodyHit[v] = 0 }
      if (pushV && selfMark[v]) { // 자기 충돌로 밀린 점: 민 방향 바깥 속도를 지운다(반발 0, 옵션 selfOpts.velProj — 기본 끔)
        const px = pushV[i], py = pushV[i + 1], pz = pushV[i + 2], pl = Math.sqrt(px * px + py * py + pz * pz)
        if (pl > 1e-12) { const vn = (vx * px + vy * py + vz * pz) / pl; if (vn > 0) { vx -= (vn * px) / pl; vy -= (vn * py) / pl; vz -= (vn * pz) / pl } }
      }
      const sp = Math.sqrt(vx * vx + vy * vy + vz * vz)
      if (sp > vmax) { const r = vmax / sp; vx *= r; vy *= r; vz *= r }
      V[i] = vx; V[i + 1] = vy; V[i + 2] = vz
  }
  }

  function metrics() {
    let seamMax = 0, seamSum = 0, nan = 0, strainMax = -1, ke = 0, pen = 0, minD = 1e9, mSum = 0
    for (let s = 0; s < SN; s++) {
      const a = 3 * SA[s], b = 3 * SB[s]
      const d = Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2])
      if (d > seamMax) seamMax = d; seamSum += d
    }
    for (let i = 0; i < 3 * n; i++) if (!Number.isFinite(X[i])) nan++
    for (let e = 0; e < E; e++) {
      const a = 3 * EA[e], b = 3 * EB[e]
      const s = Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]) / ER[e] - 1
      if (s > strainMax) strainMax = s
    }
    const sp2 = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      sp2[i] = V[3 * i] ** 2 + V[3 * i + 1] ** 2 + V[3 * i + 2] ** 2
      ke += W[i] ? (V[3 * i] ** 2 + V[3 * i + 1] ** 2 + V[3 * i + 2] ** 2) / W[i] : 0; mSum += mass[i]
      const d = collider.sdf(X[3 * i], X[3 * i + 1], X[3 * i + 2])
      if (d < minD) minD = d
      if (d < PEN_TOL) pen++
    }
    const sorted = sp2.sort(), k99 = Math.floor(n * 0.99) // sp2는 여기서만 쓰므로 복사 없이 제자리 정렬(같은 값)
    let s99 = 0; for (let i = 0; i < k99; i++) s99 += sorted[i]
    return { speed99: Math.sqrt(s99 / k99), seamMax, seamMean: seamSum / Math.max(SN, 1), nan, strainMax, rmsSpeed: Math.sqrt(ke / mSum), penetrating: pen, minDist: minD }
  }
  /** 솔기 최대 틈(metrics().seamMax와 같은 식·같은 순서). 봉제 끝 판정이 이것만 필요할 때 전체 지표 대신(12/1 성능) */
  function seamMaxNow() {
    let seamMax = 0
    for (let s = 0; s < SN; s++) {
      const a = 3 * SA[s], b = 3 * SB[s]
      const d = Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2])
      if (d > seamMax) seamMax = d
    }
    return seamMax
  }
  /** 변 신장률(꼭짓점별 최대, 0~1로 정규화한 표시용: 허용 신장 대비) */
  function strainPerVertex(out = new Float32Array(n)) {
    out.fill(0)
    for (let e = 0; e < E; e++) {
      const a = 3 * EA[e], b = 3 * EB[e]
      const s = Math.hypot(X[a] - X[b], X[a + 1] - X[b + 1], X[a + 2] - X[b + 2]) / ER[e] - 1
      const v = Math.max(0, s)
      if (v > out[EA[e]]) out[EA[e]] = v
      if (v > out[EB[e]]) out[EB[e]] = v
    }
    return out
  }
  return { X, V, state, selfC, substep, metrics, seamMaxNow, strainPerVertex, n, E, BE, SN, mass, hingeAngle, hinges: { HA, HB, HC, HD, HTH, HAL, SEAM_HINGE }, setFoldSigns }
}
