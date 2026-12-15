// 셔츠 Garment(draftShirt 결과) → SimGarment v1 (docs/master-engine-1201.md 2절) + 봉제 공정 ops(research/sew-01.md 8-1).
// 조각·솔기는 sim-proxy가 만드는 시뮬 대리 세트(stage 'B': 깃·커프 따로, 'A': 스탠드까지)와 같은 데이터에서 컴파일한다.
// piece.h, placement.layer, foldDown(깃 접어 내림)은 IR의 h, layer, folds로 옮긴다. 읽기 전용. 엔진은 12/1 새벽 IR 어댑터 단계부터 이 결과를 입력으로 읽는다(engine/ir/to-legacy.mjs).
import { simProxy } from './sim-proxy.mjs'
import { pieceToIR, seamsToIR, irShell } from '../../ir/compile.mjs'

const NA_PRESS = '[근거 없음] measure-1201 9-1 #6'
const NA_FOLD = '[근거 없음] phys-01 4절: 칼라 접힘각 공개값 없음(접힘 유지는 심지 굽힘 + 접힌 초기 배치)'
// 시뮬 설정 힌트. 옛 engine/sim/run.mjs SHIRT_CONFIG 값 그대로. 엔진은 meta.simHint를 품목 구분 없이 읽는다. [튜닝, ④에서 계산으로 교체]
// 우븐 셔츠(shirt-v1 8-1): 니트보다 13~20배 뻣뻣해 substep 10·반복 1회로는 덜 수렴해 늘어나 보인다. 12/2 셔츠 3D 로그: 10·1 → 앞판 최대 9.7%, 20·3 → 3.3%(솔기 제외)
// bendEvery 1: 접착 부속(B 1.2e-5, 5mm)은 굽힘을 2 substep마다 풀면 한 번에 고치는 각이 커져 커프가 터졌다(최대 속도 800mm/s)
// fineSelfInSew true(12/4 F): 봉제 중 작은 조각 자기 충돌을 꺼 두면 첫 0.1초에 깃이 스탠드를 통째로 지나가(교차 1600) 스탠드↔요크 50건이 끝까지 남았다. 켜면 0
// settleDamp 8(기본 6): 어깨 경사 16°에서 B단계 깃이 정착 중 간헐적으로 튀어(5~160mm/s) 30초 안에 정착하지 못했다. 6 미정착 · 8 2.4초 · 10 2.7초(남, 12/1 body-fix D) [튜닝]
export const SHIRT_SIM_HINT = { sub: 20, cloth: { stretchIters: 3, bendEvery: 1 }, fineSelfInSew: true, settleDamp: 8 }
const SRC = (row, refs) => `sew-01 §8-1 #${row} ${refs}`

/**
 * @param g draftShirt().garment
 * @param opts.stage 'B'(기본: 깃·커프 따로) | 'A'(깃 없이 스탠드까지, 소매+커프 합침 — 앱·캐시가 쓰는 세트)
 * @param opts.proxy 이미 만든 simProxy 결과(같은 입력을 두 번 만들지 않으려고). 없으면 g.sim(stage 일치 시) 또는 새로 만든다
 */
export function shirtToIR(g, { stage = 'B', proxy } = {}) {
  const sim = proxy || (g.sim?.stage === stage ? g.sim : simProxy(g, { stage }))
  const ir = irShell({ item: 'shirt', label: '와이셔츠', bodyId: g.bodyId, fabricId: g.fabric.presetId, simStage: sim.stage })
  const fabric = g.fabric.presetId
  for (const pc of sim.pieces) {
    const folds = []
    const fd = pc.placement?.foldDown
    if (fd) folds.push({ kind: 'foldDown', seam: fd.seam, gapMm: fd.gap, angleDeg: null, src: NA_FOLD }) // 스탠드 위 변에서 바깥 아래로 접어 내린 배치
    ir.pieces.push(pieceToIR(pc, { role: pc.role, material: pc.fabricRole === 'trim' ? { fabric, fused: true } : { fabric }, folds }))
  }
  ir.seams = seamsToIR(sim.seams)
  if (sim.tacks?.length) ir.tacks = JSON.parse(JSON.stringify(sim.tacks)) // B단계 커프 단추 고정점(12/1 커프 수정 C1): {id, piece, pts:[[[x,y](위 겹),[x,y](아래 겹)],…], src}
  ir.meta.fabricProps = JSON.parse(JSON.stringify(g.fabric)) // 엔진이 원단 강성(심지 trimProps 포함)을 만드는 값. 원단 id → 값 표를 ④에서 대체
  ir.meta.simHint = JSON.parse(JSON.stringify(SHIRT_SIM_HINT)) // [튜닝, ④에서 계산으로 교체]
  if (sim.simHint?.cloth) ir.meta.simHint.cloth = { ...ir.meta.simHint.cloth, ...JSON.parse(JSON.stringify(sim.simHint.cloth)) } // 대리 세트가 덧붙이는 설정(밤샘 ① Opus high: 다림질·박스 플리트 B의 정착 설정 SETTLE_FIX). 없으면 그대로

  // ---- ops: sew-01 8-1 와이셔츠 19단계(Simon 순서). 시뮬 대리 세트에 없는 조각의 공정은 meta.opsNotInIR에 기록 ----
  const easeOf = (id) => sim.seams.find((s) => s.id === id)?.easeMm ?? null
  const YB = sim.seams.filter((s) => s.id === 'yoke.back' || s.id.startsWith('yoke.back.')) // 박스 플리트(B)면 솔기 3개(밤샘 ① P)
  const ARM = ['armhole.R.front', 'armhole.R.back', 'armhole.L.front', 'armhole.L.back']
  const SIDE = ['side.R', 'side.L', 'sleeveSide.R', 'sleeveSide.L']
  const SLV = ['sleeveR', 'sleeveL']
  const full = [
    { step: 1, op: 'fuse', pieces: ['collar', 'collarStand', 'cuffR', 'cuffL'], param: { interfacingSmallerMm: [1, 2], tempC: 145, pressureKgCm2: [2, 3], sec: [12, 13] }, src: SRC(1, '[AR] 칼라·커프 기사; 어느 조각에 붙이는지: research/shirt-01.md Simon 표') },
    { step: 2, op: 'sew', pieces: ['collar'], edges: ['collar.pointL', 'collar.outer', 'collar.pointR'], param: { underCollarSmallerMm: 3.2, underCollarSmallerRatio: 0.03, open: 'neck side(collar.attach)' }, src: SRC(2, '[N23] 1/8", research/shirt-01.md Simon roll 3% (값 선택 근거 약함)') },
    { step: 4, op: 'turn', pieces: ['collar'], edges: ['collar.pointL', 'collar.outer', 'collar.pointR'], param: { rollToward: 'under collar', rollMm: 3.2 }, src: SRC(4, '[N23]') },
    { step: 5, op: 'press', pieces: ['collar'], edges: ['collar.pointL', 'collar.outer', 'collar.pointR'], param: { angleDeg: null }, src: NA_PRESS },
    { step: 6, op: 'topstitch', pieces: ['collar'], edges: ['collar.pointL', 'collar.outer', 'collar.pointR'], param: { inboardMm: null, bindsLayers: '두 겹 + 심지를 하나의 굽힘으로' }, src: SRC(6, '[S] 문장; 거리 [근거 없음]') },
    { step: 7, op: 'sew', pieces: ['collarStand', 'collar'], edges: ['collarStand.top', 'collar.attach'], seams: ['collar'], param: { sandwich: 'collar between 2 stands', stopBeforeEndMm: 20, stopBeforeEndNote: '시접 2배(Simon 시접 1cm 가정)' }, src: SRC(7, '[S]') },
    { step: 8, op: 'turn', pieces: ['collarStand'], edges: ['collarStand.top'], param: { foldInSeamAllowance: true }, src: SRC(8, '[S]') },
    { step: 8, op: 'press', pieces: ['collarStand'], edges: ['collarStand.top'], param: { angleDeg: null }, src: NA_PRESS },
    { step: 9, op: 'sew', pieces: ['cuffR', 'cuffL'], edges: ['cuffR.outer', 'cuffR.endA', 'cuffR.endB', 'cuffL.outer', 'cuffL.endA', 'cuffL.endB'], param: { open: 'sleeve side(attach)' }, src: SRC(9, '[S], [A] 11~17') },
    { step: 9, op: 'turn', pieces: ['cuffR', 'cuffL'], edges: ['cuffR.outer', 'cuffL.outer'], param: { rollMm: 3.2 }, src: SRC(9, '[S], [A] 11~17; 롤 폭은 칼라와 같은 값 가정') },
    { step: 9, op: 'press', pieces: ['cuffR', 'cuffL'], param: { angleDeg: null, foldInSleeveSideSeamAllowance: true }, src: NA_PRESS },
    { step: 9, op: 'topstitch', pieces: ['cuffR', 'cuffL'], edges: ['cuffR.outer', 'cuffL.outer'], param: { inboardMm: null }, src: SRC(9, '[S], [A] 11~17; 거리 [근거 없음]') },
    { step: 11, op: 'sew', pieces: ['back', 'yoke'], edges: YB.flatMap((s) => [s.a, s.b]), seams: YB.map((s) => s.id), param: { method: 'burrito(뒤판을 안/겉 요크 사이에 끼움)', edgestitch: 'outer yoke side' }, src: SRC(11, '[S] 6~7') },
    { step: 12, op: 'sew', pieces: ['front', 'yoke'], edges: ['front.shoulderR', 'yoke.shoulderR', 'front.shoulderL', 'yoke.shoulderL'], seams: ['shoulder.R', 'shoulder.L'], param: { method: 'burrito', edgestitch: 'yoke side only' }, src: SRC(12, '[S] 11~12, [A] 32~33') },
    { step: 13, op: 'ease', pieces: ['front', 'back', 'yoke', ...SLV], seams: ARM, param: { easeMm: Object.fromEntries(ARM.map((id) => [id, easeOf(id)])), capEaseLowIn: [0.5, 0.75], capEaseHighIn: 1, conflict: true }, src: SRC(13, '소매산 이즈는 소스 충돌(sew-01 §5: 1/2~3/4" 대 1"), 확정 불가 [근거 없음]') },
    { step: 13, op: 'sew', pieces: ['front', 'back', 'yoke', ...SLV], seams: ARM, param: { state: 'open side seams(옆솔기 열림)', seamClass: 'LSc 2.04.06' }, src: SRC(13, '[S] 14, [A] 36, ASG') },
    { step: 14, op: 'topstitch', pieces: ['front', 'back', 'yoke', ...SLV], seams: ARM, param: { type: 'flat-fell', stitch: 401, wideUnderNarrow: true }, src: SRC(14, '[S] 15, [A] 37') },
    { step: 15, op: 'sew', pieces: ['front', 'back', ...SLV], seams: SIDE, param: { oneTrip: '옆솔기와 소매 밑솔기를 한 번에 닫음', seamClass: 'LSc 2.04.06' }, src: SRC(15, '[S] 16~17, [A] 38, [AR]') },
    { step: 16, op: 'topstitch', pieces: ['front', 'back', ...SLV], seams: SIDE, param: { type: 'flat-fell', stitch: 401 }, src: SRC(16, '[S] 17') },
    { step: 17, op: 'ease', pieces: [...SLV, 'cuffR', 'cuffL'], seams: ['cuff.R', 'cuff.L'], param: { easeMm: { 'cuff.R': easeOf('cuff.R'), 'cuff.L': easeOf('cuff.L') }, note: '소매 단 주름/플리츠 처리, 짝 점 호 길이 비례 균등' }, src: SRC(17, '[S] 18, [A] 39~40; 주름 수치 [근거 없음](엔진 값은 2D 솔기 치수)') },
    { step: 17, op: 'sew', pieces: [...SLV, 'cuffR', 'cuffL'], seams: ['cuff.R', 'cuff.L'], param: {}, src: SRC(17, '[S] 18, [A] 39~40') },
    { step: 17, op: 'topstitch', pieces: [...SLV, 'cuffR', 'cuffL'], seams: ['cuff.R', 'cuff.L'], param: { inboardMm: null }, src: SRC(17, '[S] 18, [A] 39~40; 거리 [근거 없음]') },
    { step: 18, op: 'sew', pieces: ['collarStand', 'front', 'yoke'], edges: ['collarStand.neck', 'front.neckR', 'front.neckL', 'yoke.neckR', 'yoke.neckL'], seams: ['neck'], param: { timing: 'after sleeves/side seams/cuffs (Simon #19)' }, src: SRC(18, '[S] 19, [A] 34~35') },
    { step: 18, op: 'topstitch', pieces: ['collarStand'], edges: ['collarStand.neck'], seams: ['neck'], param: { gap: 'edgestitch seam allowance × 0.5', gapMm: null }, src: SRC(18, '[S] 19; 거리 mm [근거 없음]') },
    { step: 19, op: 'topstitch', pieces: ['front', 'back'], edges: ['front.hem', 'back.hem'], param: { kind: 'hem', fold: 'half fold, then fold once more, then sew' }, src: SRC(19, '[S] 20') },
  ]
  // 대리 세트(stage)에 없는 조각을 쓰는 op는 뺀다(stage A: 깃·커프 따로 없음). 어느 op가 빠졌는지 기록
  const have = new Set(ir.pieces.map((p) => p.id))
  const keep = (o) => o.op === 'fuse' ? o.pieces.some((p) => have.has(p)) : o.pieces.every((p) => have.has(p)) // fuse는 있는 조각만 남긴다(stage A: 스탠드만)
  ir.ops = full.filter(keep).map((o) => (o.op === 'fuse' ? { ...o, pieces: o.pieces.filter((p) => have.has(p)) } : o))
  ir.meta.opsDroppedForStage = full.filter((o) => !keep(o)).map((o) => `#${o.step} ${o.op}`)
  ir.meta.opsNotInIR = [
    { step: 3, op: 'trim', reason: 'op 집합(fuse·sew·turn·press·topstitch·stretch·ease)에 없음. 시접 정리 = 접촉 두께 감소로 모델링(수치 [근거 없음])' },
    { step: 10, op: 'sew+topstitch', reason: '소매 트임 플래킷(placketOver·placketUnder)은 시뮬 대리 세트에 조각이 없음' },
  ]
  ir.meta.simClosures = ['stand.join', 'cuff.R.join', 'cuff.L.join'].filter((id) => sim.seams.some((s) => s.id === id)) // 스탠드·커프 양 끝을 이어 고리로 만드는 시뮬 전용 솔기(실제 봉제 아님: 단추 여밈 겹침)
  ir.meta.collarAttach = {
    chosen: 'after-sleeves', chosenOps: 'step 18 (소매·옆솔기·커프 다음)', chosenSrc: 'sew-01 §8-1 기준 순서 = Simon #19. sew-01 §1 맞춤 전체 순서 ⑫',
    alternative: 'before-sleeves', alternativeOrder: [1, 2, 4, 5, 6, 7, 8, 9, 11, 12, 18, 13, 14, 15, 16, 17, 19], alternativeSrc: '[A] Arrow 공정표 34→36 (목록 순서가 시간순인지 미확인, sew-01 §1 39행)',
  }
  return ir
}
