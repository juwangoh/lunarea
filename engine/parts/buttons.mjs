// 단추 추가·간격(덧단). 조각 없음(점). 기존 셔츠 단추(options.buttons)를 편집하는 창구. 근거 가장 단단함: detail-01 3-1·3-3
import { circlePoly, r1 } from './geom.mjs'
import { res, op } from './common.mjs'
import { buttonSpec, buttonLayout } from '../draft/shirt/geometry.mjs' // 엔진과 같은 식·상수(12/2 갈래 X 사용자 결정): 중복 상수 없음

export const HOLE_EASE_MM = 3 // 구멍 = 지름 + 약 3mm [D01-S17] (엔진 FIXED.buttonholeEaseMm과 같은 값, 두께 상수 없음)

export const buttons = {
  type: 'buttons', label: '단추', hosts: ['body'], render: 'trim',
  // 값은 엔진 계산값이 기본(편집 창구): 개수 = options.buttons, 첫 단추 밴드 아래 73mm [D01-S9], 간격 = (앞목~밑단 − 73 − 밑단 여유 83mm [D01-S26]) / (n−1)을 79~89로 clamp, 18L [D01-S18], 구멍 = 지름 + 3mm [D01-S17]
  // 개수만 엔진 입력(options.buttons)이다. 간격(spacingMm)을 주면 가장 가까운 간격이 되는 개수로 바꿔 엔진에 넘긴다(engine/parts/edit.mjs).
  defaults(params, g) {
    const d = g.derived || {}, spec = buttonSpec(params.ligne ?? d.buttonLigne)
    const o = { count: g.options?.buttons ?? 7, firstFromBandMm: d.firstButtonFromBandMm ?? 73, spacingMm: d.buttonSpacingMm ?? 83, ligne: spec.ligne, ...params }
    if (params.count != null && params.spacingMm == null && g.measured?.length && d.frontNeckDepthMm != null) { // 개수를 바꾸면 엔진과 같은 식으로 간격을 다시 계산
      const L = buttonLayout(g.measured.length - d.frontNeckDepthMm, params.count); o.spacingMm = L.spacing; o.firstFromBandMm = L.first
    }
    o.diaMm = params.diaMm ?? spec.diaMm
    o.holeLenMm = params.holeLenMm ?? r1(o.diaMm + HOLE_EASE_MM)
    return o
  },
  requires(part, ctx) {
    const f = ctx.garment.pieces.find((p) => p.id === (part.place?.piece || 'frontR'))
    if (ctx.garment.item !== 'shirt' || !f || !f.edges.some((e) => /placket/.test(e.id))) return '이 옷 앞판에는 단추를 달 덧단이 없습니다. 티셔츠에는 먼저 덧단(폴로형)이 있어야 단추를 놓을 수 있습니다.'
    return null
  },
  defaultPlace() { return { piece: 'frontR', xMm: 0, yMm: 73, anchor: 'band' } },
  draft() { return { pieces: [], marks: [] } },
  attach(params, place, host) {
    const y0 = host.neckY + params.firstFromBandMm
    const ys = Array.from({ length: params.count }, (_, i) => y0 + i * params.spacingMm)
    const fps = ys.map((y) => circlePoly(0, y, params.diaMm / 2))
    const holeSide = host.side === 'R' ? '단춧구멍은 반대쪽 앞판(frontL) 같은 높이' : ''
    return { footprint: fps[0], fps, ys, y0, lastY: ys.at(-1),
      points: ys.map((y, i) => ({ kind: 'button', at: [0, r1(y)], d: params.diaMm, index: i + 1, hole: { len: params.holeLenMm, angle: 90 } })), seams: [], holeSide }
  },
  ops(rp, g) { return [op(g, 'sew', 'end', [rp.host.id], { what: '단춧구멍·단추 달기', holeLenMm: rp.params.holeLenMm }, 'D01-S27')] },
  bom(rp) {
    const p = rp.params
    return [{ name: `단추 ${p.ligne}L`, spec: `지름 ${p.diaMm}mm, 단춧구멍 ${p.holeLenMm}mm`, qty: p.count, basis: 'source' }]
  },
  rules: [
    (rp) => { const p = rp.params, hw = rp.host.placket.halfMm, m = r1(hw - p.diaMm / 2)
      return res({ id: 'inPlacket', name: '단추: 덧단 폭 안', value: m, unit: 'mm', limits: { pass: [3, Infinity], warn: [0, Infinity] }, basis: 'geometry', expect: '덧단 가장자리와 ≥ 3mm',
        reason: m >= 3 ? `단추 지름 ${p.diaMm}mm가 덧단 폭 ${r1(rp.host.placket.widthMm)}mm 안에 들어가고 양쪽에 ${m}mm 남습니다.` : m >= 0 ? `단추가 덧단 가장자리에 ${m}mm밖에 안 남아 빠듯합니다. 3mm 이상 남기려면 더 작은 단추나 넓은 덧단이 필요합니다.` : `단추 지름 ${p.diaMm}mm가 덧단 폭 ${r1(rp.host.placket.widthMm)}mm보다 커서 ${r1(-m)}mm 튀어나옵니다. 더 작은 단추를 쓰거나 덧단을 넓히세요.`,
        fix: m >= 3 ? '' : '단추를 줄이거나 덧단 폭을 늘리세요', partId: rp.id }) },
    // 구멍 길이 = 지름+두께+약 3mm [D01-S17]; 지름+두께보다 짧으면 단추가 안 통과(기하 사실)
    (rp) => { const p = rp.params, f = p.diaMm + HOLE_EASE_MM, d = r1(p.holeLenMm - f), min = p.diaMm
      return res({ id: 'holeLen', name: '단추: 구멍 길이 공식', value: d, unit: 'mm', limits: { pass: [-1, 1], warn: [-3, 3] }, basis: 'source', sources: ['D01-S17', 'D01-S18'], expect: `공식 ${r1(f)}mm ±1`, status: p.holeLenMm < min ? 'fail' : undefined,
        reason: p.holeLenMm < min ? `단춧구멍 ${p.holeLenMm}mm는 단추 지름+두께 ${r1(min)}mm보다 짧아 단추가 통과하지 못합니다. ${r1(f)}mm 안팎으로 늘리세요.` : Math.abs(d) <= 1 ? `구멍 ${p.holeLenMm}mm는 지름+3mm 공식(${r1(f)}mm)과 맞습니다.` : `구멍 ${p.holeLenMm}mm가 공식 ${r1(f)}mm와 ${r1(Math.abs(d))}mm 다릅니다. 너무 짧으면 빡빡하고 길면 단추가 풀립니다.`,
        fix: Math.abs(d) <= 1 ? '' : `구멍 길이를 ${r1(f)}mm로`, partId: rp.id }) },
    // 간격 79~89 [D01-S9]; 구멍끼리 겹치면 기하 실패
    (rp) => { const p = rp.params, s = p.spacingMm, over = s < Math.max(p.holeLenMm, p.diaMm) + 2
      return res({ id: 'spacing', name: '단추: 간격', value: s, unit: 'mm', limits: { pass: [79, 89], warn: [30, 150] }, basis: 'source', sources: ['D01-S9'], expect: '79~89mm', status: over ? 'fail' : undefined,
        reason: over ? `단추 간격 ${s}mm가 구멍 길이 ${p.holeLenMm}mm에 너무 가까워 구멍이 서로 닿습니다. 간격을 넓히세요.` : s >= 79 && s <= 89 ? `간격 ${s}mm는 공개 사례(79·83·89mm) 범위 안입니다.` : `간격 ${s}mm가 공개 사례 범위 79~89mm 밖입니다. 의도한 디자인이면 유지해도 되지만 단추 사이 벌어짐이 달라집니다.`,
        fix: s >= 79 && s <= 89 ? '' : '간격을 79~89mm로', partId: rp.id }) },
    // 첫 단추: 밴드 아래 73mm, 올림·내림 ±25mm [D01-S9]
    (rp) => { const v = rp.params.firstFromBandMm
      return res({ id: 'first', name: '단추: 첫 단추 위치', value: v, unit: 'mm', limits: { pass: [48, 98], warn: [30, 120] }, basis: 'source', sources: ['D01-S9'], expect: '밴드 아래 73mm ±25',
        reason: v >= 48 && v <= 98 ? `첫 단추가 밴드 아래 ${v}mm로 기준 73mm(±25mm 옵션) 안입니다.` : `첫 단추가 밴드 아래 ${v}mm로 공개 옵션 범위 48~98mm 밖입니다. 넥 모양이 달라질 수 있습니다.`, fix: '', partId: rp.id }) },
    // 마지막 단추 ~ 밑단: 덧단 끝에서 약 83mm [D01-S26], 허용폭 ±20은 [가정]
    (rp) => { const d = rp.host.hemY - rp.geom.lastY, p = rp.params, bad = d < p.diaMm / 2 + 5
      return res({ id: 'hem', name: '단추: 마지막 단추~밑단', value: r1(d), unit: 'mm', limits: { pass: [63, 103], warn: [30, 160] }, basis: 'assumed', sources: ['D01-S26'], expect: '약 83mm ±20 [가정]', status: bad ? 'fail' : undefined,
        reason: bad ? `마지막 단추가 밑단에서 ${r1(d)}mm밖에 안 떨어져 밑단 접는 부분과 겹칩니다. 개수나 간격을 줄이세요.` : d >= 63 && d <= 103 ? `마지막 단추가 밑단에서 ${r1(d)}mm 위로, 사례(약 83mm) 범위입니다.` : `마지막 단추~밑단이 ${r1(d)}mm입니다. 사례(약 83mm)와 차이가 큽니다. 허용폭은 [가정]입니다.`,
        fix: bad ? '단추 개수나 간격을 줄이세요' : '', partId: rp.id }) },
    (rp) => res({ id: 'count', name: '단추: 개수', value: rp.params.count, unit: '개', limits: { pass: [4, 12], warn: [1, 14] }, basis: 'source', sources: ['엔진 LIMITS.buttons 4~12'], expect: '4~12개',
      reason: rp.params.count >= 4 && rp.params.count <= 12 ? `단추 ${rp.params.count}개는 엔진 허용 범위(4~12) 안입니다.` : `단추 ${rp.params.count}개는 엔진 허용 범위 4~12 밖이라 기존 패턴(옵션 buttons)에 연결되지 않습니다.`, partId: rp.id }),
    // 엔진 계산값과 비교(정보): 간격·구멍은 엔진 buttonLayout·buttonSpec이 정한다. 부품 값이 다르면 엔진 그림(패턴 조각 단추 점)과 어긋난다
    (rp, g) => { const eng = g.derived?.buttonSpacingMm; if (!eng) return null
      const same = Math.abs(eng - rp.params.spacingMm) <= 0.5 && rp.params.count === g.options?.buttons
      return res({ id: 'engine', name: '단추: 엔진 계산값과 비교', value: r1(eng), unit: 'mm', basis: 'source', sources: ['엔진 derived.buttonSpacingMm'], expect: `부품 ${r1(rp.params.spacingMm)}mm`,
        reason: same ? `엔진 계산값(첫 단추 밴드 아래 ${g.derived.firstButtonFromBandMm}mm, 간격 ${r1(eng)}mm, 마지막 단추~밑단 ${g.derived.lastButtonToHemMm}mm)과 같습니다.`
          : `엔진 계산값은 개수 ${g.options?.buttons}개·간격 ${r1(eng)}mm인데 부품은 ${rp.params.count}개·${r1(rp.params.spacingMm)}mm입니다. 개수를 바꾸면 엔진 입력(options.buttons)으로 반영됩니다.`, partId: rp.id }) },
  ],
}
