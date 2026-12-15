// pt-shirt 패턴 → Garment JSON (docs/shirt-v1.md 6절). 티셔츠 Garment 형식(engine.md 4절)을 유지하고 필드만 더한다.
// 새 필드: options, display, cutList, role·layers·interfacing·foldOut·marks(조각), derived(셔츠). sim(시뮬 대리 세트)은 simProxy()가 따로 만든다.
import { buildPiece, mirrorList, segsOf } from '../export.mjs'
import { pathLen, bezLen, dist } from './fsmath.mjs'
import { simProxy } from './sim-proxy.mjs'
import { buttonSpec } from './geometry.mjs'
/** 앱에 싣는 시뮬 대리 세트 단계. 'B'(깃·커프)는 docs/build-1126-log.md 카라 B단계 기준을 다 넘으면 바꾼다 */
export const SIM_STAGE = 'A'

const r2 = (v) => Math.round(v * 100) / 100
const rp = (p) => ({ x: r2(p[0]), y: r2(p[1]) })

export const DISPLAY = {
  order: ['frontR', 'frontL', 'back', 'yoke', 'sleeveR', 'cuffR', 'collarStand', 'collar', 'placketOver', 'placketUnder'],
  hidden: ['sleeveL', 'cuffL'],
}
// 2D 배치 줄(시접 여유 포함). 큰 조각 위 줄, 작은 조각(커프·스탠드·깃·덧단)은 아래 줄에 모은다(shirt-v1 7-1 svg)
const ROWS = [['frontR', 'frontL', 'back'], ['yoke', 'sleeveR', 'placketOver', 'placketUnder'], ['cuffR', 'collarStand', 'collar']]

export function toGarmentShirt({ pattern, m, F, input, given, options, bodyId, fabric, notes = [] }) {
  const P = (n) => pattern.parts[0][`pt-shirt.${n}`].paths
  const E = (pc, name, rev, kind, extra = {}) => ({ name, segs: segsOf(P(pc)[name]), rev, kind, ...extra })
  const sa = m.seamAllowance, ff = sa * 1.5 // [simon options.mjs] ffsa: 통솔 시접 = 시접 × 150%
  const SA = (byEdge = {}, hem = sa * 3) => ({ default: sa, hem, byEdge })
  const frontList = (pc) => [
    E(pc, 'neck', false, 'neck'), E(pc, 'shoulder', false, 'seam'), E(pc, 'armhole', false, 'armhole'), E(pc, 'side', false, 'seam'),
    E(pc, 'hem', false, 'hem'), E(pc, 'placket', false, 'fold'), E(pc, 'placketTop', true, 'neck'),
  ]
  // frontL은 그린 순서가 frontR의 거울(placketTop부터). rev는 거울 후 캐노니컬 방향이 frontR과 같게
  const frontLList = [
    E('frontL', 'placketTop', false, 'neck'), E('frontL', 'placket', true, 'fold'), E('frontL', 'hem', true, 'hem'), E('frontL', 'side', true, 'seam'),
    E('frontL', 'armhole', true, 'armhole'), E('frontL', 'shoulder', true, 'seam'), E('frontL', 'neck', true, 'neck'),
  ]
  const backList = [E('back', 'top', false, 'seam'), E('back', 'armholeR', false, 'armhole'), E('back', 'sideR', false, 'seam'), E('back', 'hem', false, 'hem'), E('back', 'sideL', true, 'seam'), E('back', 'armholeL', true, 'armhole')]
  const yokeList = [E('yoke', 'neckR', false, 'neck'), E('yoke', 'shoulderR', false, 'seam'), E('yoke', 'armholeR', false, 'armhole'), E('yoke', 'bottom', true, 'seam'),
    E('yoke', 'armholeL', true, 'armhole'), E('yoke', 'shoulderL', true, 'seam'), E('yoke', 'neckL', true, 'neck')]
  // 소매 칼집: 앞 ● = 앞 진동 피치, 뒤 ●● = 요크선 [library sleeve notches · simon 디자이너 노트]. 캐노니컬(윗점 → 겨드랑이) 거리
  const sleeveList = [
    E('sleeve', 'capB', false, 'cap', { notches: [{ atMm: r2(F.notchB), name: '뒤 ●● 요크선' }] }), E('sleeve', 'sideB', false, 'seam'), E('sleeve', 'hem', false, 'hem'),
    E('sleeve', 'sideF', true, 'seam'), E('sleeve', 'capF', true, 'cap', { notches: [{ atMm: r2(F.notchF), name: '앞 ●' }] }),
  ]
  const cuffList = [E('cuff', 'outer', false, 'edge'), E('cuff', 'endB', false, 'seam'), E('cuff', 'attach', false, 'cuff'), E('cuff', 'endA', false, 'seam')]
  const standList = [E('collarStand', 'neck', false, 'band'), E('collarStand', 'endL', false, 'edge'), E('collarStand', 'top', false, 'seam'), E('collarStand', 'endR', false, 'edge')]
  const collarList = [E('collar', 'attach', true, 'collar'), E('collar', 'pointL', false, 'edge'), E('collar', 'outer', false, 'edge'), E('collar', 'pointR', false, 'edge')]
  const plkList = (pc, k) => Array.from({ length: k }, (_, i) => E(pc, `e${i + 1}`, false, 'trim'))
  // 스탠드 칼집: CB·어깨 솔기(넥라인의 HPS까지 길이를 아래 변에 옮겨 찍음) — 캐노니컬(오른쪽 = 단춧구멍 쪽 끝 → 왼쪽)
  const frontNeckLen = pathLen(F.neck.front), backNeckLen = pathLen(F.neck.back)
  const standStartToCf = F.eL // 오른쪽 연장 = 단춧구멍 덧단/2
  standList[0].notches = [
    { atMm: r2(standStartToCf), name: 'CF' }, { atMm: r2(standStartToCf + frontNeckLen), name: '어깨' },
    { atMm: r2(standStartToCf + frontNeckLen + backNeckLen), name: 'CB' }, { atMm: r2(standStartToCf + frontNeckLen + 2 * backNeckLen), name: '어깨' },
    { atMm: r2(standStartToCf + F.neck.len), name: 'CF' },
  ]
  const grain = { angle: 0 }
  const base = (role, extra) => ({ grain, role, layers: 1, interfacing: false, ...extra })
  const byFelled = { side: ff, sideR: ff, sideL: ff } // 옆선 통솔
  const yokeSA = SA({})
  const BTN = buttonSpec() // 단춧구멍 = 지름 + 약 3mm(납작 단추) [detail-01 S17·S18] (12/2: 하드코딩 15mm 제거)
  const bodyMarksR = { cf: { x: 0 }, buttons: F.buttonYs.map((y) => rp([0, y])) } // 덧단 n개(맨 위 추가 단추 없음 — 스탠드 단추가 맨 위)
  const bodyMarksL = { cf: { x: 0 }, buttonholes: F.buttonYs.map((y) => ({ ...rp([0, y]), len: BTN.holeLenMm, angle: 90 })) }
  const pieces = [
    buildPiece('frontR', '오른 앞판', frontList('frontR'), { ...base('body'), seamAllowance: SA({ ...byFelled, placket: 0 }), cut: { count: 1, onFold: null, mirror: false },
      placement: { region: 'torsoFront', wrap: 'cylinder', side: 'R', layer: 'under' }, foldOut: [{ edge: 'frontR.placket', panels: [r2(m.buttonPlacket)] }], marks: bodyMarksR, cutNote: '1장 · 단추 쪽(안단 1번 접기)' }),
    buildPiece('frontL', '왼 앞판', frontLList, { ...base('body'), seamAllowance: SA({ ...byFelled, placket: 0 }), cut: { count: 1, onFold: null, mirror: false },
      placement: { region: 'torsoFront', wrap: 'cylinder', side: 'L', layer: 'over' }, foldOut: [{ edge: 'frontL.placket', panels: [r2(m.placketWidth), r2(m.placketWidth)] }], marks: bodyMarksL, cutNote: '1장 · 단춧구멍 쪽(덧단 두 번 접기)' }),
    buildPiece('back', '뒤판', backList, { ...base('body'), seamAllowance: SA(byFelled), cut: { count: 1, onFold: 'cb', mirror: false }, placement: { region: 'torsoBack', wrap: 'cylinder' },
      marks: F.pleatFold ? { pleats: [{ at: rp([F.dxB / 2, F.yY]), width: r2(2 * F.pleatFold) }, { at: rp([-F.dxB / 2, F.yY]), width: r2(2 * F.pleatFold) }] } : {}, cutNote: F.pleatFold ? '1장 · 골선 · 박스 플리트' : '1장 · 골선' }),
    buildPiece('yoke', '요크', yokeList, { ...base('yoke', { layers: 2 }), seamAllowance: yokeSA, cut: { count: 2, onFold: 'cb', mirror: false }, placement: { region: 'torsoBack', wrap: 'cylinder' }, cutNote: '2장(겉·안) · 골선' }),
    buildPiece('sleeveR', '소매', sleeveList, { ...base('sleeve'), seamAllowance: SA({ sideF: ff, sideB: ff, capF: ff, capB: ff, hem: sa }), cut: { count: 1, onFold: null, mirror: false },
      placement: { region: 'armR', wrap: 'cylinder' }, cutNote: '2장(좌우 대칭)', marks: { pleats: F.sleeve.marks.pleats.map((q) => ({ at: rp(q.at), width: r2(q.width), len: r2(q.len) })), slit: { from: rp(F.sleeve.marks.slit.from), to: rp(F.sleeve.marks.slit.to) } } }),
    buildPiece('sleeveL', '소매(왼)', mirrorList(sleeveList), { ...base('sleeve'), seamAllowance: SA({ sideF: ff, sideB: ff, capF: ff, capB: ff, hem: sa }), cut: { count: 1, onFold: null, mirror: true },
      placement: { region: 'armL', wrap: 'cylinder' }, mirrorOf: 'sleeveR' }),
    buildPiece('cuffR', '커프', cuffList, { ...base('cuff', { layers: 2, interfacing: true }), grain: { angle: 90 }, seamAllowance: SA({}, sa), cut: { count: 2, onFold: null, mirror: false },
      placement: { region: 'cuffR', wrap: 'cylinder' }, marks: { buttons: F.cuff.marks.buttons.map((b) => rp([b.x, b.y])), buttonholes: F.cuff.marks.buttonholes.map((b) => ({ ...rp([b.x, b.y]), len: b.len, angle: b.angle })) }, cutNote: '4장(겉·안 × 2) · 심지 2', style: options.cuffStyle }),
    buildPiece('cuffL', '커프(왼)', mirrorList(cuffList), { ...base('cuff', { layers: 2, interfacing: true }), grain: { angle: 90 }, seamAllowance: SA({}, sa), cut: { count: 2, onFold: null, mirror: true },
      placement: { region: 'cuffL', wrap: 'cylinder' }, mirrorOf: 'cuffR' }),
    buildPiece('collarStand', '칼라 스탠드', standList, { ...base('band', { layers: 2, interfacing: true }), grain: { angle: 90 }, seamAllowance: SA({}, sa), cut: { count: 2, onFold: null, mirror: false },
      placement: { region: 'neck', wrap: 'cylinder' }, marks: { cf: [rp(F.stand.P.rightBottomCf), rp(F.stand.P.leftBottomCf)], cfTop: [rp(F.stand.P.rightTopCf), rp(F.stand.P.leftTopCf)],
        buttonholes: [{ ...rp(F.stand.P.rightCf), len: BTN.holeLenMm, angle: 0 }], buttons: [rp(F.stand.P.leftCf)] }, cutNote: '2장 · 심지 2' }),
    buildPiece('collar', '칼라 깃', collarList, { ...base('collar', { layers: 2, interfacing: true }), grain: { angle: 90 }, seamAllowance: SA({}, sa), cut: { count: 2, onFold: null, mirror: false },
      placement: { region: 'collar', wrap: 'cylinder' }, marks: { undercollar: F.collar.under.map((s) => ({ t: s.t, p: s.p.map((q) => [r2(q[0]), r2(q[1])]) })) }, cutNote: '2장(겉깃·안깃) · 심지 2 · 안깃은 점선까지' }),
    buildPiece('placketOver', '소매 트임 큰 덧단', plkList('placketOver', 8), { ...base('placket'), seamAllowance: { default: 0, hem: 0 }, cut: { count: 2, onFold: null, mirror: false }, placement: { region: 'none' }, cutNote: '2장 · 시접 없이' }),
    buildPiece('placketUnder', '소매 트임 작은 덧단', plkList('placketUnder', 4), { ...base('placket'), seamAllowance: { default: 0, hem: 0 }, cut: { count: 2, onFold: null, mirror: false }, placement: { region: 'none' }, cutNote: '2장 · 시접 없이' }),
  ]
  for (const pc of pieces) { pc.fabricRole = pc.interfacing ? 'trim' : 'body' }
  // 진동 칼집(몸판): 앞 ● = 피치점
  const edge = (id) => { for (const pc of pieces) for (const e of pc.edges) if (e.id === id) return e }
  const frontToPitch = pathLen(F.arm.front.slice(0, 2))
  for (const id of ['frontR.armhole', 'frontL.armhole']) { const e = edge(id); e.notches = [{ atMm: r2(e.lengthMm - frontToPitch), name: '앞 ●' }] }

  // ---- 솔기 (shirt-v1 6-4) ----
  const Lm = (id) => edge(id.replace('~', '')).lengthMm
  const sum = (x) => (Array.isArray(x) ? x : [x]).reduce((t, s) => t + Lm(s), 0)
  const seams = []
  const add = (id, a, b, kind) => seams.push({ id, a, b, reverse: false, easeMm: r2(sum(a) - sum(b)), kind })
  for (const s of ['R', 'L']) {
    add(`shoulder.${s}`, `front${s}.shoulder`, `yoke.shoulder${s}`, 'plain')
    add(`side.${s}`, `front${s}.side`, `back.side${s}`, 'plain')
    add(`armhole.${s}.front`, `sleeve${s}.capF`, `front${s}.armhole`, 'set-in')
    add(`armhole.${s}.back`, `sleeve${s}.capB`, [`yoke.armhole${s}`, `back.armhole${s}`], 'set-in')
    add(`sleeveSide.${s}`, `sleeve${s}.sideF`, `sleeve${s}.sideB`, 'plain')
    add(`cuff.${s}`, `cuff${s}.attach`, `sleeve${s}.hem`, 'cuff')
  }
  add('yoke.back', 'yoke.bottom', 'back.top', F.pleatFold ? 'pleat' : 'plain')
  add('neck', 'collarStand.neck', ['~frontL.placketTop', 'frontL.neck', '~yoke.neckL', 'yoke.neckR', '~frontR.neck', 'frontR.placketTop'], 'band')
  add('collar', 'collar.attach', 'collarStand.top', 'collar')

  const layout = layoutShirt(pieces)
  const cutList = [
    { piece: 'frontR', name: '오른 앞판', count: 1, fabric: 'self', onFold: false, note: '단추 쪽 · 안단 1번 접기' },
    { piece: 'frontL', name: '왼 앞판', count: 1, fabric: 'self', onFold: false, note: '단춧구멍 쪽 · 덧단 두 번 접기' },
    { piece: 'back', name: '뒤판', count: 1, fabric: 'self', onFold: true, note: F.pleatFold ? '박스 플리트' : '' },
    { piece: 'yoke', name: '요크', count: 2, fabric: 'self', onFold: true, note: '겉·안' },
    { piece: 'sleeveR', name: '소매', count: 2, fabric: 'self', onFold: false, note: '좌우 대칭' },
    { piece: 'placketOver', name: '소매 트임 큰 덧단', count: 2, fabric: 'self', onFold: false, note: '시접 없이' },
    { piece: 'placketUnder', name: '소매 트임 작은 덧단', count: 2, fabric: 'self', onFold: false, note: '시접 없이' },
    { piece: 'cuffR', name: '커프', count: 4, fabric: 'self', onFold: false, note: '겉·안 × 2' },
    { piece: 'cuffR', name: '커프 심지', count: 2, fabric: 'interfacing', onFold: false, note: '' },
    { piece: 'collarStand', name: '칼라 스탠드', count: 2, fabric: 'self', onFold: false, note: '' },
    { piece: 'collarStand', name: '칼라 스탠드 심지', count: 2, fabric: 'interfacing', onFold: false, note: '' },
    { piece: 'collar', name: '칼라 깃', count: 2, fabric: 'self', onFold: false, note: '겉깃·안깃' },
    { piece: 'collar', name: '칼라 깃 심지', count: 2, fabric: 'interfacing', onFold: false, note: '' },
  ]
  const standTop = Lm('collarStand.top'), collarAttach = Lm('collar.attach')
  const garment = {
    id: 'shirt-' + Date.now().toString(36), version: 1, item: 'shirt', units: 'mm',
    input: { cm: input, given, mm: m, options },
    options, display: DISPLAY, cutList,
    pieces, seams, layout, fabric,
    derived: {
      capHeightMm: r2(F.capH), capFeasible: Math.abs(F.lens.capTotal - F.lens.capTarget) < 1, capEaseMm: r2(F.lens.capEase), capMm: r2(F.lens.capTotal),
      armholeFrontMm: r2(F.lens.frontArm), armholeBackMm: r2(F.lens.backArm), armholeYokeMm: r2(F.lens.yokeArm), armholeBackBodyMm: r2(F.lens.backArmBody),
      armholeDepthMm: r2(F.A[1]), shoulderSlopeDeg: r2(F.slope), dropMm: r2(F.dropMm),
      neckLenMm: r2(F.neck.len), frontNeckDepthMm: r2(F.CF[1]), backNeckDepthMm: r2(F.CB[1]), neckWidthMm: r2(2 * F.N[0]),
      standLenMm: r2(F.stand.cfLen), standTopMm: r2(standTop), collarLenMm: r2(collarAttach), collarPointMm: r2(F.collar.point), collarFlareDeg: r2(F.flare),
      collarAngleDeg: r2(m.collarAngle), collarGapMm: r2(m.neck * 0.025),
      yokeYMm: r2(F.yY), yokeDepthMm: r2(F.yY - F.CB[1]), pleatMm: r2(4 * F.pleatFold), pleatFoldMm: r2(F.pleatFold),
      buttonYs: F.buttonYs.map(r2), firstButtonFromBandMm: r2(F.buttons.first), buttonSpacingMm: r2(F.spacing), buttonSpacingRawMm: r2(F.buttons.raw), buttonSpacingClamped: F.buttons.clamped, buttonSuggest: F.buttons.suggest, lastButtonToHemMm: r2(m.length - F.buttonYs.at(-1)),
      buttonDiaMm: BTN.diaMm, buttonholeLenMm: BTN.holeLenMm, buttonLigne: BTN.ligne,
      cuffLenMm: r2(F.cuffLen), cuffHeightMm: r2(m.cuffHeight), sleeveHemMm: r2(Lm('sleeveR.hem')), sleeveHemNoPleatMm: r2(Lm('sleeveR.hem') - F.drape), drapeMm: r2(F.drape), pleats: F.pleats,
      bicepsWidthMm: r2(2 * F.Bi), capTrueHandle: F.capTrueHandle, notchBackMm: r2(F.notchB), notchFrontMm: r2(F.notchF),
      // 교차 확인: 앞목 깊이 ↔ Vincent(c.1890) neck/6 (research 4-2)
      vincentFrontNeckMm: r2(m.neck / 6), hipsYMm: r2(F.hipsY), waistYMm: r2(F.waistY), warnings: [...notes, ...F.warn],
    },
    bodyId,
  }
  garment.measured = measuredFromShirt(garment, F)
  garment.sim = simProxy(garment, { stage: SIM_STAGE }) // 시뮬 대리 세트(sim-proxy.mjs). 앱·캐시는 A단계 그대로(카라 B단계는 test/sim-shirt.mjs에서 따로 검증 — 지시서 4절: 깃이 기준을 못 넘으면 A단계 캐시·캡션 유지)
  return garment
}

// ---- 엔진 측정(디버그·차이 카드용): 입력 POM을 조각·기하에서 다시 읽는다. 검증 V2는 독립 측정기(verify/pom.mjs measureShirtPom)를 쓴다 ----
export function measuredFromShirt(g, F) {
  const get = (id) => g.pieces.find((p) => p.id === id)
  const ys = (pc) => get(pc).outline.map((o) => o.y), xs = (pc) => get(pc).outline.map((o) => o.x)
  const sideAt = (y) => { const segs = F.side.segs; for (const s of segs) { const pts = s.t === 'L' ? [s.p[0], s.p[1]] : sample(s); for (let i = 1; i < pts.length; i++) if ((pts[i - 1][1] - y) * (pts[i][1] - y) <= 0 && pts[i][1] !== pts[i - 1][1]) return pts[i - 1][0] + ((y - pts[i - 1][1]) / (pts[i][1] - pts[i - 1][1])) * (pts[i][0] - pts[i - 1][0]) } return null }
  const m = g.input.mm
  const cuffPc = get('cuffR'), cy = cuffPc.outline.map((o) => o.y)
  const sleeveTopY = Math.min(...ys('sleeveR'))
  return {
    collar: r2(F.stand.cfLen),
    chestHalf: r2(2 * sideAt(F.A[1] + 25.4) + F.dxB),
    chestHalfUnderarm: r2(2 * F.A[0] + F.dxB),
    waistHalf: r2(2 * Math.min(...sample(F.side.segs[0]).concat(sample(F.side.segs[1])).map((p) => p[0])) + F.dxB),
    hemHalf: r2(2 * F.side.Hm[0] + F.dxB),
    length: r2(F.side.Hm[1]),
    shoulder: r2(2 * F.S[0]),
    sleeveLength: r2(F.hemY - sleeveTopY + (Math.max(...cy) - Math.min(...cy))),
    bicepsHalf: r2(F.Bi - (F.Bi - (F.wristW + F.drape) / 2) * (25.4 / (F.hemY - F.capH))),
    cuff: r2(F.cuffLen / 1.15), cuffHeight: r2(m.cuffHeight),
    yokeDepth: r2(F.yY - F.CB[1]), standHeight: r2(m.standHeight), collarHeight: r2(m.collarHeight), collarPoint: r2(F.collar.point),
    placketWidth: r2(2 * F.eL), buttonPlacket: r2(2 * F.eR), armholeDepth: r2(F.A[1]), sleevePlacket: r2(m.sleevePlacket),
    capHeight: r2(F.capH), neckLen: r2(F.neck.len), buttons: m.buttons,
  }
  function sample(s) { if (s.t === 'L') return [s.p[0], s.p[1]]; const out = []; for (let k = 0; k <= 48; k++) { const t = k / 48, u = 1 - t, [a, b, c, d] = s.p; out.push([u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0], u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]]) } return out }
  void xs; void dist; void bezLen
}

function bbox(pc) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
  for (const q of pc.outline) for (const p of [q, q.cp1, q.cp2]) if (p) { x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y); x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y) }
  return { x0, y0, x1, y1 }
}
function layoutShirt(pieces) {
  const gap = 90, margin = 60, out = {}
  let y = margin
  for (const row of ROWS) {
    let x = margin, h = 0
    for (const id of row) {
      const pc = pieces.find((p) => p.id === id), bb = bbox(pc)
      // 접는 패널(foldOut)은 출력 때 펼쳐 그리므로 자리를 비워 둔다
      const extra = (pc.foldOut || []).reduce((a, f) => a + f.panels.reduce((s, v) => s + v, 0), 0)
      const left = pc.id === 'frontR' ? extra : 0, right = pc.id === 'frontL' ? extra : 0
      out[id] = { dx: r2(x + left - bb.x0), dy: r2(y - bb.y0) }
      x += bb.x1 - bb.x0 + left + right + gap
      h = Math.max(h, bb.y1 - bb.y0)
    }
    y += h + gap
  }
  out.sleeveL = { ...out.sleeveR, hidden: true }
  out.cuffL = { ...out.cuffR, hidden: true }
  return out
}
export { bbox as bboxShirt }
