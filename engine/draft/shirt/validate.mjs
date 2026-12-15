// 셔츠 검증기 V1·V3~V15 (docs/shirt-v1.md 5절) — 기존 validate()와 같은 형식 {ok, checks, messages, warnings}.
// V2(입력 POM ↔ 독립 측정)와 V16(실물 공차)은 검증 모듈(engine/verify/shirt.mjs) D·P 그룹이 판정한다.
// 실패 메시지는 "무엇을 몇 cm 바꾸라"로 쓴다.
import { sampleEdges } from '../sa.mjs'
import { wiggles, selfIntersectsPoly } from '../validate.mjs'

const cm = (mm, d = 1) => (Math.round(mm) / 10).toFixed(d)
export const V_LIMITS = {
  V3: 2, V4: 2, V5: 5, V6: [-2, 8], V8: 1, V9: 1, V10: 1, V11: [0, 10], V12: 3, V13: [0.45, 0.65],
  V14: { stand: [20, 45], collar: [25, 70], cuffH: [40, 90] }, V15: { spacing: [79, 89], lastToHem: 80 }, // 간격 [detail-01 S9], 마지막 단추 ≥80 [가정]
}

export function validateShirt(g) {
  const checks = [], warnings = []
  const add = (id, name, ok, value, limit, message, extra = {}) => checks.push({ id, name, ok, value: value == null ? value : +(+value).toFixed(2), limit, message: ok ? null : message, ...extra })
  const warnIf = (cond, msg) => { if (cond) warnings.push(msg) }
  const P = (id) => g.pieces.find((p) => p.id === id)
  const E = (id) => { for (const pc of g.pieces) for (const e of pc.edges) if (e.id === id.replace('~', '')) return e }
  const Lm = (x) => (Array.isArray(x) ? x : [x]).reduce((t, s) => t + E(s).lengthMm, 0)
  const S = (id) => g.seams.find((s) => s.id === id)
  const d = g.derived, inp = g.input.mm
  // V1 닫힘·자기교차
  for (const pc of g.pieces) {
    const samp = sampleEdges(pc, 6), poly = []
    for (const s of samp) for (const p of s.pts.slice(0, -1)) poly.push(p)
    const last = samp[samp.length - 1].pts.at(-1), first = poly[0]
    const closed = Math.hypot(last[0] - first[0], last[1] - first[1]) < 0.05
    add(`closed.${pc.id}`, `${pc.name} 윤곽 닫힘`, closed, null, null, `${pc.name} 윤곽이 닫히지 않았습니다. 치수를 바꿔 다시 그려 보세요.`, { rule: 'V1' })
    const x = selfIntersectsPoly(poly)
    add(`cross.${pc.id}`, `${pc.name} 자기교차`, !x, x ? 1 : 0, 0, `${pc.name} 선이 서로 교차합니다. 어깨·가슴·소매통 치수가 서로 맞는지 확인하세요.`, { rule: 'V1' })
  }
  // V3 스탠드 아래 변(CF~CF) − 넥라인
  const v3 = d.standLenMm - d.neckLenMm
  add('V3.standNeck', '칼라 스탠드 아래 변(CF~CF) − 넥라인', Math.abs(v3) <= V_LIMITS.V3, v3, '±2mm', `스탠드가 넥라인과 ${cm(Math.abs(v3) * 10, 2)}mm 다릅니다. 엔진 규칙(스탠드 반복) 확인이 필요합니다.`, { rule: 'V3' })
  // V4 깃 아래 변 = 스탠드 위 변 − collarGap
  const v4 = d.collarLenMm - (d.standTopMm - d.collarGapMm)
  add('V4.collarStand', '깃 아래 변 − (스탠드 위 변 − 칼라 간격)', Math.abs(v4) <= V_LIMITS.V4, v4, '±2mm', `깃이 스탠드 위 변보다 ${v4 > 0 ? '깁' : '짧습'}니다(${Math.abs(v4).toFixed(1)}mm). 칼라 각도·스탠드 높이를 확인하세요.`, { rule: 'V4' })
  // V5 깃 CB 폭 − 스탠드 CB 폭
  const v5 = inp.collarHeight - inp.standHeight
  add('V5.collarCover', '깃 CB 폭 − 스탠드 CB 폭', v5 >= V_LIMITS.V5, v5, '≥5mm', `깃이 스탠드 솔기를 덮지 못합니다. 깃 높이를 ${cm(V_LIMITS.V5 - v5 + 10 * 0)}cm 이상 늘리거나 스탠드를 낮추세요. (지금 차이 ${cm(v5)}cm)`, { rule: 'V5' })
  // V6 소매산 − 진동둘레(앞 + 요크 + 뒤)
  const v6 = d.capEaseMm
  add('capEase', '소매산 − 진동둘레(앞 + 요크 + 뒤)', v6 >= V_LIMITS.V6[0] && v6 <= V_LIMITS.V6[1], v6, '−2~+8mm',
    v6 > V_LIMITS.V6[1] ? `소매통이 넓어 소매산이 진동보다 ${v6.toFixed(0)}mm 깁니다. 소매통단면을 0.5cm 줄이거나 진동 깊이를 1cm 늘리세요.` : `소매산이 진동보다 ${(-v6).toFixed(0)}mm 짧습니다. 소매통단면을 0.5cm 늘리거나 진동 깊이를 줄이세요.`, { rule: 'V6' })
  add('capHeight', '소매산을 만들 수 있는가', d.capFeasible && d.capHeightMm >= 40, d.capHeightMm, '≥40mm', '소매통에 비해 진동이 짧아 소매산을 만들 수 없습니다. 소매통단면을 줄이거나 진동 깊이를 늘리세요.', { rule: 'V6' })
  // V7 꺾임: 소매산 ≤2, 진동·넥 ≤1, 스탠드·깃 아래 변 ≤1
  const pts = (pcId, names) => { const pc = P(pcId); const mp = new Map(sampleEdges(pc, 3).map((s) => [s.edge.id, s.pts])); return names.flatMap((n) => mp.get(`${pcId}.${n}`)) }
  const capW = wiggles(pts('sleeveR', ['capF', 'capB']))
  add('wiggle.cap', '소매산 꺾임', capW <= 2, capW, '≤2', `소매산이 물결치듯 꺾입니다(${capW}회). 소매통단면을 줄이거나 진동 깊이를 늘리세요.`, { rule: 'V7' })
  const armW = Math.max(wiggles(pts('frontR', ['armhole'])), wiggles(pts('yoke', ['armholeR'])), wiggles(pts('back', ['armholeR']))) // 요크·뒤판 따로(박스 플리트면 뒤판이 2f 옮겨져 이어 붙이면 꺾여 보인다)
  add('wiggle.armhole', '진동 꺾임', armW <= 1, armW, '≤1', '진동 곡선이 꺾입니다. 가슴단면과 어깨너비 차이를 줄여 보세요.', { rule: 'V7' })
  const neckW = Math.max(wiggles(pts('frontR', ['neck'])), wiggles(pts('yoke', ['neckR'])))
  add('wiggle.neck', '넥라인 꺾임', neckW <= 1, neckW, '≤1', '넥라인 곡선이 꺾입니다. 칼라(목둘레) 값을 확인하세요.', { rule: 'V7' })
  const bandW = Math.max(wiggles(pts('collarStand', ['neck'])), wiggles(pts('collar', ['attach'])))
  add('wiggle.band', '스탠드·깃 아래 변 꺾임', bandW <= 1, bandW, '≤1', '칼라 스탠드·깃 아래 변이 꺾입니다.', { rule: 'V7' })
  // V8 요크 어깨 ↔ 앞판 어깨, V10 옆선·소매 옆선
  for (const s of ['R', 'L']) {
    const sh = S(`shoulder.${s}`).easeMm
    add(`seam.shoulder.${s}`, `요크 어깨 ↔ 앞판 어깨(${s})`, Math.abs(sh) <= V_LIMITS.V8, sh, '±1mm', `어깨 솔기 짝이 ${Math.abs(sh).toFixed(1)}mm 어긋납니다(엔진 규칙).`, { rule: 'V8' })
    for (const k of ['side', 'sleeveSide']) {
      const e = S(`${k}.${s}`).easeMm
      add(`seam.${k}.${s}`, `${k === 'side' ? '옆선' : '소매 옆선'} 앞↔뒤(${s})`, Math.abs(e) <= V_LIMITS.V10, e, '±1mm', `${k === 'side' ? '옆선' : '소매 옆선'} 짝이 ${Math.abs(e).toFixed(1)}mm 어긋납니다(엔진 규칙).`, { rule: 'V10' })
    }
  }
  // V9 요크 아래 변 ↔ 뒤판 윗변: plain ±1, boxPleat = 4f ±1
  const v9 = Lm('back.top') - Lm('yoke.bottom'), want9 = d.pleatMm
  add('V9.yokeBack', '뒤판 윗변 − 요크 아래 변', Math.abs(v9 - want9) <= V_LIMITS.V9, v9, want9 ? `${want9.toFixed(1)} ± 1mm(박스 플리트 4f)` : '±1mm', `요크와 뒤판 솔기가 ${Math.abs(v9 - want9).toFixed(1)}mm 어긋납니다(엔진 규칙).`, { rule: 'V9' })
  // V11 커프 길이 − (소매단 − 플리트)
  const v11 = d.cuffLenMm - d.sleeveHemNoPleatMm
  add('V11.cuff', '커프 길이 − (소매단 − 플리트)', v11 >= V_LIMITS.V11[0] && v11 <= V_LIMITS.V11[1], v11, '0~+10mm',
    v11 < 0 ? `소매단이 커프보다 ${(-v11).toFixed(0)}mm 넓습니다. 커프 둘레를 ${cm(-v11 / 1.15 + 5)}cm 늘리세요.` : `커프가 소매단보다 ${v11.toFixed(0)}mm 깁니다. 커프 둘레를 ${cm((v11 - 5) / 1.15)}cm 줄이세요.`, { rule: 'V11' })
  // V12 소매 뒤 노치 ↔ 요크선 위치(뒤 진동 겨드랑이 → 요크 분리점 길이와 소매 겨드랑이 → 뒤 노치 길이)
  const capB = E('sleeveR.capB'), v12 = (capB.lengthMm - capB.notches[0].atMm) - d.armholeBackBodyMm
  add('V12.backNotch', '소매 뒤 노치 ↔ 요크선', Math.abs(v12) <= V_LIMITS.V12, v12, '≤3mm', `소매 뒤 노치가 요크선과 ${Math.abs(v12).toFixed(1)}mm 어긋납니다(엔진 규칙).`, { rule: 'V12' })
  // V13 소매산 높이 / 진동 깊이 — 경고만
  const v13 = d.capHeightMm / d.armholeDepthMm
  warnIf(v13 < V_LIMITS.V13[0], `소매산이 진동 깊이의 ${(v13 * 100).toFixed(0)}%로 낮습니다. 편한 작업 셔츠 쪽 소매(낮은 소매산 — Vincent c.1890 소매산 2½~3½″)에 가깝고, 팔을 내리면 어깨 아래 주름이 생깁니다.`)
  warnIf(v13 > V_LIMITS.V13[1], `소매산이 진동 깊이의 ${(v13 * 100).toFixed(0)}%로 높습니다. 팔을 들기 불편할 수 있습니다(Simon 0.53~0.55).`)
  checks.push({ id: 'V13.capRatio', name: '소매산 높이 / 진동 깊이', ok: true, value: +v13.toFixed(3), limit: '0.45~0.65(경고만)', message: null, rule: 'V13', warn: v13 < V_LIMITS.V13[0] || v13 > V_LIMITS.V13[1] })
  // V14 범위
  const L14 = V_LIMITS.V14
  const inR = (v, [a, b]) => v >= a && v <= b
  add('V14.stand', '스탠드 높이 20~45mm', inR(inp.standHeight, L14.stand), inp.standHeight, '20~45mm', `스탠드 높이 ${cm(inp.standHeight)}cm는 범위(2~4.5cm) 밖입니다.`, { rule: 'V14' })
  add('V14.collar', '깃 CB 25~70mm', inR(inp.collarHeight, L14.collar), inp.collarHeight, '25~70mm', `깃 높이 ${cm(inp.collarHeight)}cm는 범위(2.5~7cm) 밖입니다.`, { rule: 'V14' })
  add('V14.cuffH', '커프 높이 40~90mm', inR(inp.cuffHeight, L14.cuffH), inp.cuffHeight, '40~90mm', `커프 높이 ${cm(inp.cuffHeight)}cm는 범위(4~9cm) 밖입니다.`, { rule: 'V14' })
  // V15 단추(12/2): 첫 단추 밴드 아래 73mm, 간격 79~89mm [detail-01 S9]. 기장에 안 맞으면 제도(geometry buttonLayout)가 간격을 범위 끝으로 붙이고
  // 단추 수 제안 문장을 d.warnings에 넣는다(아래에서 그대로 경고로 옮김) — 여기서 같은 말을 또 하지 않는다. 경고만 [가정 아님: 범위는 공개 사례]
  warnIf(d.lastButtonToHemMm < V_LIMITS.V15.lastToHem && !d.buttonSpacingClamped, `마지막 단추가 밑단에서 ${cm(d.lastButtonToHemMm)}cm라 너무 가깝습니다(8cm 이상).`)
  checks.push({ id: 'V15.buttons', name: '단추 간격 · 마지막 단추 ↔ 밑단', ok: true, value: d.buttonSpacingRawMm ?? d.buttonSpacingMm, limit: '79~89mm · ≥80mm(경고만)', message: null, rule: 'V15' })
  for (const w of d.warnings || []) warnings.push(w)
  if (d.dropMm > 30) warnings.push('드레스 셔츠보다 드롭 숄더에 가깝습니다(어깨너비가 몸 어깨보다 6cm 넘게 넓음).')
  const failed = checks.filter((c) => !c.ok)
  return { ok: failed.length === 0, checks, messages: [...new Set(failed.map((c) => c.message))], warnings }
}
