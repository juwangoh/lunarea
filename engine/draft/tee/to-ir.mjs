// 티셔츠 Garment(draftTee 결과) → SimGarment v1 (docs/master-engine-1201.md 2절) + 봉제 공정 ops(research/sew-01.md 8-2).
// 읽기 전용. 엔진은 12/1 새벽 IR 어댑터 단계부터 이 결과를 입력으로 읽는다(engine/ir/to-legacy.mjs).
import { pieceToIR, seamsToIR, irShell } from '../../ir/compile.mjs'

// 조각 id → role. (옛 engine/sim/roles.mjs TEE_ROLES는 삭제 — 이 지식은 품목 쪽 컴파일러에만 둔다)
const TEE_ROLE = { front: 'body', back: 'body', sleeveR: 'sleeve', sleeveL: 'sleeve', neckband: 'band' }
const NA_PRESS = '[근거 없음] measure-1201 9-1 #6'
const SRC = (row, refs) => `sew-01 §8-2 #${row} ${refs}`

/** @param g draftTee().garment  @returns SimGarment v1 */
export function teeToIR(g) {
  const ir = irShell({ item: 'tshirt', label: '티셔츠', bodyId: g.bodyId, fabricId: g.fabric.presetId })
  const bodyFabric = g.fabric.presetId, ribFabric = g.fabric.trim
  for (const pc of g.pieces) {
    const folds = pc.fold ? [{ kind: 'band-fold', line: { y: pc.fold.y }, angleDeg: 180 }] : undefined // 립을 반으로 접어 단다(접힌 반쪽만 격자)
    ir.pieces.push(pieceToIR(pc, { role: TEE_ROLE[pc.id], material: pc.id === 'neckband' ? { fabric: ribFabric } : { fabric: bodyFabric }, folds }))
  }
  ir.seams = seamsToIR(g.seams)
  ir.meta.fabricProps = JSON.parse(JSON.stringify(g.fabric)) // 엔진이 원단 강성을 만드는 값(type·gsm·stretch·bend·friction). 원단 id → 값 표를 ④에서 대체

  // ---- ops: sew-01 8-2 티셔츠 10단계 ----
  const E = (...ids) => ids
  const easeOf = (id) => g.seams.find((s) => s.id === id).easeMm
  const neckEdges = ['front.neckR', 'back.neckR', 'back.neckL', 'front.neckL']
  const neckLen = neckEdges.reduce((t, id) => t + g.pieces.find((p) => p.id === id.split('.')[0]).edges.find((e) => e.id === id).lengthMm, 0)
  const bandLen = g.pieces.find((p) => p.id === 'neckband').edges.find((e) => e.id === 'neckband.rawBottom').lengthMm
  const ARM = ['armhole.R.front', 'armhole.R.back', 'armhole.L.front', 'armhole.L.back']
  const ops = [
    { step: 1, op: 'sew', pieces: ['front', 'back'], edges: E('front.shoulderR', 'back.shoulderR', 'front.shoulderL', 'back.shoulderL'), seams: ['shoulder.R', 'shoulder.L'],
      param: { seamClass: 'SSa 1.01', stitch: 504, tape: 'twill/poly tape sewn in (신축 제한)', pressToward: 'back' }, src: SRC(1, '[OB] 5·7, [N10], [AEI]') },
    { step: 2, op: 'sew', pieces: ['neckband'], edges: E('neckband.joinA', 'neckband.joinB'), seams: ['neckband.join'],
      param: { stitch: 301, note: '립 양 끝을 록스티치로 이어 고리' }, src: SRC(2, '[OCS]') },
    { step: 3, op: 'stretch', pieces: ['neckband', 'front', 'back'], edges: E('neckband.rawBottom', ...neckEdges), seams: ['neckband'],
      param: { ratio: 0.80, ratioRange: [0.7, 0.85], selfFabricRange: [0.8, 0.9], quarterMarks: 4 },
      src: '사용자 결정 11/26, sew-01 §3 실무 범위 0.70~0.85 안' },
    { step: 4, op: 'sew', pieces: ['neckband', 'front', 'back'], edges: E('neckband.rawBottom', ...neckEdges), seams: ['neckband'],
      param: { seamClass: 'overlock', stitch: 504, evenStretch: true }, src: SRC(4, '[OCS], [OB]') },
    { step: 5, op: 'topstitch', pieces: ['neckband'], edges: E('neckband.rawBottom'), param: { stitch: 406, kind: 'cover' }, src: SRC(5, '[OCS], [OB]') },
    { step: 6, op: 'topstitch', pieces: ['sleeveR', 'sleeveL'], edges: E('sleeveR.cuff', 'sleeveL.cuff'),
      param: { kind: 'hem', optional: true, variant: '소매 접합 전에 소매 단 헴', foldMm: null }, src: SRC(6, '[OB]; 접는 폭 [근거 없음]') },
    { step: 7, op: 'ease', pieces: ['front', 'back', 'sleeveR', 'sleeveL'], seams: ARM,
      param: { easeMm: Object.fromEntries(ARM.map((id) => [id, easeOf(id)])), ratioPct: null, note: '몸판 암홀을 소매에 맞춰 늘림(니트 이즈)' }, src: SRC(7, '[OCS], [N10]; 이즈·신축 수치 [근거 없음]') },
    { step: 7, op: 'sew', pieces: ['front', 'back', 'sleeveR', 'sleeveL'], seams: ARM,
      param: { stitch: 504, state: 'open-armhole(옆솔기 열림)', seamAllowanceToward: 'sleeve' }, src: SRC(7, '[OCS], [N10]') },
    { step: 8, op: 'sew', pieces: ['front', 'back', 'sleeveR', 'sleeveL'], edges: E('front.sideR', 'back.sideR', 'front.sideL', 'back.sideL', 'sleeveR.sideF', 'sleeveR.sideB', 'sleeveL.sideF', 'sleeveL.sideB'),
      seams: ['side.R', 'side.L', 'sleeveSide.R', 'sleeveSide.L'], param: { stitch: 504, oneTrip: true, armholeSeamAllowance: '한쪽 위·한쪽 아래로 접어 부피 감소' }, src: SRC(8, '[OCS], [N10]') },
    { step: 9, op: 'topstitch', pieces: ['front', 'back'], edges: E('front.hem', 'back.hem'), param: { kind: 'cover', stitch: '406 | 503 | 2침 flatlock', foldMm: null }, src: SRC(9, '[OCS], [OB], [AEI] EFc; 접는 폭 [근거 없음]') },
    { step: 10, op: 'press', pieces: ['front', 'back', 'sleeveR', 'sleeveL', 'neckband'], param: { angleDeg: null, steamTunnel: 'premium only' }, src: NA_PRESS },
  ]
  ir.ops = ops
  ir.meta.engineValues = { neckbandRatio: g.derived.neckbandRatio, neckbandRatioMeasured: Math.round((bandLen / neckLen) * 1000) / 1000, neckbandLenMm: bandLen, neckLenMm: neckLen,
    note: 'ops의 stretch.ratio 0.80 = 엔진 현재값(2026-11-26 사용자 결정). sew-01 §3 실무 범위 0.70~0.85 안(FreeSewing Onyx 75%, craftingfashion 75~80%)' }
  ir.meta.simClosures = []
  ir.meta.opsNotInIR = []
  return ir
}
