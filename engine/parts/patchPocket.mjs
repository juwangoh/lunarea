// 패치 포켓(가슴, 티·셔츠). 조각 1장. 수치 근거: research/detail-01.md 3-1·3-2·3-3·3-4
import { roundedRectLocal, r1 } from './geom.mjs'
import { res, op, placeOf, insideRule, seamClearRule, placketRule, overlapRule, isKnit, sexOf } from './common.mjs'

// 손 너비 P95(mm) [D01-S19, 2차 자료] + 손 크기 포켓 여유 19~38mm(재봉 안내 글)의 하한 19
const HAND = { m: 96, f: 85 }, HAND_EASE = 19

export const patchPocket = {
  type: 'patchPocket', label: '패치 포켓', hosts: ['body'], render: 'trim',
  // 크기 기본값: 셔츠 121×132mm 둥근 포켓 [D01-S8], 티 폭 75×높이 90mm [D01-S10]. 시접: 티 윗단 13·나머지 10 [D01-S10], 우븐 5/8"=15.9 [D01-S11]
  defaults(params, g) {
    const shirt = g.item === 'shirt'
    const base = shirt
      ? { w: 121, h: 132, shape: 'round', rBottom: 25, topSaMm: 15.9, sideSaMm: 15.9, use: 'chest', reinforceTop: false } // rBottom 25 [가정]
      : { w: 75, h: 90, shape: 'square', rBottom: 0, topSaMm: 13, sideSaMm: 10, use: 'chest', reinforceTop: true }
    return { ...base, ...params }
  },
  // 위치 기본값: 안쪽 끝 CF 54mm [D01-S8 셔츠 사례, 티는 [가정]], 위쪽 = 진동 깊이 × 0.75 [가정, FreeSewing식 몸 비례 D01-S15]
  defaultPlace(params, g) {
    return { piece: g.item === 'shirt' ? 'frontL' : 'front', xMm: 54, yMm: Math.round((g.derived?.armholeDepthMm || 260) * 0.75), anchor: 'CF', mirror: false, basis: 'assumed' }
  },
  draft(params, g, id = 'pocket') {
    const r = params.shape === 'round' ? params.rBottom : 0
    const { pts, tag } = roundedRectLocal(params.w, params.h, r)
    const len = { top: 0, right: 0, bottom: 0, left: 0 }
    pts.forEach((p, i) => { const j = (i + 1) % pts.length; const t = j === 0 ? 'left' : tag[j] === 'left' ? 'bottom' : tag[j]; len[t] += Math.hypot(pts[j].x - p.x, pts[j].y - p.y) })
    const kind = { top: 'fold', right: 'seam', bottom: 'seam', left: 'seam' }
    // 변 노드 구간(B 통합, IR 조각 변): top 0→1, right 1→2, bottom 2→마지막, left 마지막→0
    const n = pts.length, span = { top: [0, 1], right: [1, 2], bottom: [2, n - 1], left: [n - 1, 0] }
    return {
      pieces: [{ id, name: '패치 포켓', outline: pts, edges: Object.keys(len).map((k) => ({ id: `${id}.${k}`, kind: kind[k], lengthMm: r1(len[k]), from: span[k][0], to: span[k][1] })),
        sa: { default: params.sideSaMm, byEdge: { top: params.topSaMm } }, grain: { angle: 0 }, cut: { count: 1, onFold: null }, fabricRole: 'self', layers: 1 }],
      marks: [{ kind: 'line', role: 'topFold', at: [[0, params.topSaMm], [params.w, params.topSaMm]] }],
    }
  },
  attach(params, place, host) {
    const sign = placeOf(host.side, place)
    const r = params.shape === 'round' ? params.rBottom : 0
    const { pts } = roundedRectLocal(params.w, params.h, r)
    const toHost = (u, v) => [sign * (place.xMm + u), place.yMm + v]
    const footprint = pts.map((p) => toHost(p.x, p.y))
    return { footprint, fps: [footprint], toHost, sign,
      seams: [{ kind: 'surface', host: host.id, path: footprint, note: '옆·아래 박음질 + 윗단 접어박기' }],
      points: [{ kind: 'line', role: 'topFold', at: [toHost(0, 0), toHost(params.w, 0)] }] }
  },
  ops(rp, g) {
    const knit = isKnit(g)
    const o = []
    if (rp.params.reinforceTop && knit) o.push(op(g, 'fuse', 'shoulder', [rp.id], { where: '윗단 접는 띠', stretch: true }, 'D01-S10'))
    o.push(op(g, 'press', 'shoulder', [rp.id], { angleDeg: null, what: '윗단·시접 접기' }, 'D01-S11'))
    o.push(op(g, 'topstitch', 'shoulder', [rp.id], { edges: ['top'], note: '윗단 접어박기 먼저' }, 'D01-S24'))
    o.push(op(g, 'sew', 'shoulder', [rp.id, rp.host.id], { method: 'patch', note: '몸판 조립 전에 단다' }, 'D01-S27'))
    return o
  },
  bom(rp, g) {
    const p = rp.params, knit = isKnit(g), out = [
      { name: '포켓 천', spec: `${p.w}×${p.h}mm + 시접(윗 ${p.topSaMm}·옆 ${p.sideSaMm}mm), 겉감과 같은 천`, qty: 1, basis: 'source' },
    ]
    if (knit && p.reinforceTop) out.push({ name: '신축 접착심지(포켓 윗단 띠)', spec: `폭 ${p.w}mm × 높이 ${p.topSaMm}mm 띠. 종류·두께 [근거 없음]`, qty: 1, basis: 'assumed' })
    if (!knit) out.push({ name: '접착심지(포켓)', spec: `완성 크기 ${p.w}×${p.h}mm, 윗단 접는 부분 제외 [D01-S11]`, qty: 1, basis: 'source' })
    return out
  },
  rules: [
    (rp) => insideRule(rp, rp.label),
    (rp) => seamClearRule(rp, rp.label),
    (rp) => placketRule(rp, rp.label),
    (rp, g, others) => overlapRule(rp, others, rp.label),
    // CF에서 안쪽 끝 거리: 공개 표준 없음. 군복 도면 40~70mm [D01-S14]는 참고 범위
    (rp) => res({ id: 'cf', name: `${rp.label}: CF에서 안쪽 끝 거리`, value: rp.place.xMm, unit: 'mm', limits: { pass: [40, 70], warn: [0, 120] }, basis: 'assumed', sources: ['D01-S8', 'D01-S14'],
      reason: rp.place.xMm >= 40 && rp.place.xMm <= 70 ? `안쪽 끝이 CF에서 ${rp.place.xMm}mm로, 셔츠 사례 54mm·군복 도면 40~70mm 범위입니다. 위치 표준은 없어 참고용입니다.`
        : `안쪽 끝이 CF에서 ${rp.place.xMm}mm입니다. 공개 사례(셔츠 54mm, 군복 40~70mm)에서 벗어납니다. 표준은 없어 의도한 위치면 그대로 둬도 됩니다.`, partId: rp.id }),
    // 손 넣는 포켓에만: 입구 폭 ≥ 손 너비 P95 + 여유 19mm. 가슴 포켓(소품)은 해당 없음 [D01-S19, detail-01 3-2]
    (rp, g) => {
      if (rp.params.use !== 'hand') return null
      const need = HAND[sexOf(g)] + HAND_EASE
      return res({ id: 'hand', name: `${rp.label}: 입구 ≥ 손 너비`, value: rp.params.w, unit: 'mm', limits: { pass: [need, Infinity], warn: [need - 10, Infinity] }, basis: 'source', sources: ['D01-S19'],
        reason: rp.params.w >= need ? `입구 ${rp.params.w}mm는 손 너비 P95 ${HAND[sexOf(g)]}mm에 여유 ${HAND_EASE}mm를 더한 ${need}mm 이상입니다.` : `입구가 ${rp.params.w}mm라 손이 들어가기 빠듯합니다. 손 너비(${HAND[sexOf(g)]}mm)에 여유 ${HAND_EASE}mm를 더한 ${need}mm 이상으로 넓히세요.`,
        fix: `포켓 폭을 ${need}mm 이상으로`, partId: rp.id })
    },
    // 니트면 윗단 보강 [D01-S10][D01-S11][D01-S24], 두께·종류 수치 [근거 없음]
    (rp, g) => {
      if (!isKnit(g)) return null
      const ok = !!rp.params.reinforceTop
      return res({ id: 'knitTop', name: `${rp.label}: 니트 윗단 보강`, value: ok ? 1 : 0, unit: '', limits: { pass: [1, 1], warn: [1, 1] }, basis: 'none', sources: ['D01-S10', 'D01-S11', 'D01-S24'], expect: '보강 있음',
        reason: ok ? '니트라 포켓 윗단이 늘어나지 않도록 신축 접착심지 띠를 넣었습니다(부자재 표에 올라갑니다). 종류·두께는 [근거 없음], 샘플로 확인하세요.' : '니트 몸판에 윗단 보강 없이 포켓을 달면 입구가 늘어나 처집니다. 윗단에 신축 접착심지나 테이프를 넣으세요.',
        fix: ok ? '' : 'reinforceTop을 켜세요', partId: rp.id })
    },
  ],
}
