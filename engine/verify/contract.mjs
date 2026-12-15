// 제작 명세(12/3 E): 이 품목이 봉제되려면 최종 도면에 반드시 있어야 하는 것 — 조각·재단 수량·심지·결 방향·솔기 짝·변별 시접.
// 제도 코드(draft/)를 읽지 않고 여기 따로 적는다(같은 코드로 같은 잘못을 확인하지 않으려고). 검사는 structure.mjs.
// 근거: 셔츠 조각·재단 수량·심지·통솔 1.5배 = research/shirt-01.md(Simon 표·options.mjs ffsa 150%, 허용 100~200%), 넥밴드 결 90° = S13(밴드 길이 방향 = 가장 많이 늘어나는 방향).
const tee = {
  foldLabel: ['front', 'back'], // svg.mjs가 티 앞·뒤판에 '1장 · 골선'을 고정으로 적는다
  names: { front: '앞판', back: '뒤판', sleeveR: '소매', sleeveL: '소매(왼)', neckband: '넥밴드' },
  sides: [['sleeveR', 'sideB', 1], ['sleeveL', 'sideB', -1]],
  notches: Object.fromEntries(['R', 'L'].flatMap((s) => [[`front.armhole${s}`, ['앞1']], [`back.armhole${s}`, ['뒤2']], [`sleeve${s}.capF`, ['앞1']], [`sleeve${s}.capB`, ['뒤2']]])),
  neckSwap: (m) => (m.frontNeckDepth == null ? null : { front: m.frontNeckDepth + (m.neckbandHeight || 0), back: m.backNeckDepth }), // 솔기 기준
  pieces: { front: { self: 1, grain: 0 }, back: { self: 1, grain: 0 }, sleeveR: { self: 2, grain: 0, mirror: 'sleeveL' }, neckband: { self: 1, grain: 90 } },
  seams: [
    ...['R', 'L'].flatMap((s) => [
      [`side.${s}`, `front.side${s}`, `back.side${s}`, 'plain'], [`shoulder.${s}`, `front.shoulder${s}`, `back.shoulder${s}`, 'plain'],
      [`armhole.${s}.front`, `sleeve${s}.capF`, `front.armhole${s}`, 'set-in'], [`armhole.${s}.back`, `sleeve${s}.capB`, `back.armhole${s}`, 'set-in'],
      [`sleeveSide.${s}`, `sleeve${s}.sideF`, `sleeve${s}.sideB`, 'plain']]),
    ['neckband.join', 'neckband.joinA', 'neckband.joinB', 'plain'],
    ['neckband', 'neckband.rawBottom', ['front.neckR', '~back.neckR', 'back.neckL', '~front.neckL'], 'band'],
  ],
  /** 변 시접 배수(× 입력 시접) */
  sa: (pid, nm, kind) => (kind === 'hem' ? 3 : 1),
}
const FF = /^(side|sideR|sideL|sideF|sideB|capF|capB)$/ // 통솔 변
const shirt = {
  names: { frontR: '오른 앞판', frontL: '왼 앞판', back: '뒤판', yoke: '요크', sleeveR: '소매', sleeveL: '소매(왼)', cuffR: '커프', cuffL: '커프(왼)', collarStand: '칼라 스탠드', collar: '칼라 깃', placketOver: '소매 트임 큰 덧단', placketUnder: '소매 트임 작은 덧단' },
  sides: [['frontR', 'side', 1], ['frontL', 'side', -1], ['sleeveR', 'sideB', 1], ['sleeveL', 'sideB', -1]],
  closures: [['frontR', 'buttons', '단추'], ['frontL', 'buttonholes', '단춧구멍']],
  notches: { ...Object.fromEntries(['R', 'L'].flatMap((s) => [[`front${s}.armhole`, ['앞1']], [`sleeve${s}.capF`, ['앞1']], [`sleeve${s}.capB`, ['뒤2']]])), 'collarStand.neck': ['CF', '어깨', 'CB', '어깨', 'CF'] },
  bandNotches: { neck: ['CF', '어깨', 'CB', '어깨', 'CF'] },
  folds: { frontR: 1, frontL: 2 }, // 안단 1번 접기 · 덧단 두 번 접기(cutNote와 같은 제작 방식, Simon 덧단)
  slit: { piece: 'sleeveR', binders: ['placketOver', 'placketUnder'] },
  pieces: {
    frontR: { self: 1, grain: 0 }, frontL: { self: 1, grain: 0 }, back: { self: 1, grain: 0 }, yoke: { self: 2, grain: 0 }, sleeveR: { self: 2, grain: 0, mirror: 'sleeveL' },
    cuffR: { self: 4, interfacing: 2, grain: 90, mirror: 'cuffL' }, collarStand: { self: 2, interfacing: 2, grain: 90 }, collar: { self: 2, interfacing: 2, grain: 90 },
    placketOver: { self: 2, grain: 0 }, placketUnder: { self: 2, grain: 0 },
  },
  seams: [
    ...['R', 'L'].flatMap((s) => [
      [`shoulder.${s}`, `front${s}.shoulder`, `yoke.shoulder${s}`, 'plain'], [`side.${s}`, `front${s}.side`, `back.side${s}`, 'plain'],
      [`armhole.${s}.front`, `sleeve${s}.capF`, `front${s}.armhole`, 'set-in'], [`armhole.${s}.back`, `sleeve${s}.capB`, [`yoke.armhole${s}`, `back.armhole${s}`], 'set-in'],
      [`sleeveSide.${s}`, `sleeve${s}.sideF`, `sleeve${s}.sideB`, 'plain'], [`cuff.${s}`, `cuff${s}.attach`, `sleeve${s}.hem`, 'cuff']]),
    ['yoke.back', 'yoke.bottom', 'back.top', 'plain|pleat'],
    ['neck', 'collarStand.neck', ['~frontL.placketTop', 'frontL.neck', '~yoke.neckL', 'yoke.neckR', '~frontR.neck', 'frontR.placketTop'], 'band'],
    ['collar', 'collar.attach', 'collarStand.top', 'collar'],
  ],
  sa: (pid, nm, kind) => (/^placket(Over|Under)$/.test(pid) || nm === 'placket' ? 0 : /^(front|back|sleeve)/.test(pid) && FF.test(nm) ? 1.5 : kind === 'hem' && /^(front|back)/.test(pid) ? 3 : 1),
}
export const CONTRACTS = { tshirt: tee, shirt }
export const contractOf = (item) => CONTRACTS[item] || null
/** 조각에 해당하는 명세(거울 조각은 원본 것) */
export function pieceSpec(c, pid) { for (const [k, v] of Object.entries(c?.pieces || {})) if (k === pid || v.mirror === pid) return { id: k, ...v }; return null }
/** 변의 설계 시접(mm). 명세가 없으면 null */
export function specSa(g, pid, edge) {
  const c = contractOf(g.item), base = g.input?.mm?.seamAllowance
  return c && base != null && pieceSpec(c, pid) ? c.sa(pid, edge.id.slice(pid.length + 1), edge.kind) * base : null
}
