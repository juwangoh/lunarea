// 포켓 플랩(셔츠). 겉·안 2장, 포켓에 종속. 크기 근거 약함: detail-01 3-2 "플랩 폭: 근거 없음", 포켓+플랩 사례 118×152mm [D01-S8]
import { rectPoly, r1 } from './geom.mjs'
import { res, op, insideRule, seamClearRule, placketRule, overlapRule } from './common.mjs'

export const pocketFlap = {
  type: 'pocketFlap', label: '포켓 플랩', hosts: ['body'], render: 'trim',
  // 높이 50·입구 위 15mm는 [가정]([근거 없음]: 플랩 깊이 값 없음). 폭 = 포켓 폭 + extraMm(0) — 플랩 폭 규칙 [근거 없음]
  defaults(params, g, ctx) {
    const pocketId = params.pocketId ?? ctx?.parts?.find((p) => p.type === 'patchPocket')?.id ?? null
    return { pocketId, heightMm: 50, extraMm: 0, aboveMm: 15, saMm: g.pieces.find((p) => p.id === 'back')?.seamAllowance?.default ?? 10, ...params, pocketId }
  },
  requires(part, ctx) {
    const pk = ctx.raw(part.params?.pocketId ?? ctx.parts.find((p) => p.type === 'patchPocket')?.id)
    if (!pk || pk.type !== 'patchPocket') return '포켓 플랩은 패치 포켓에 붙는 부품입니다. 포켓이 없어서 플랩만 놓을 수 없습니다. 먼저 포켓을 추가하세요.'
    return null
  },
  // 위치는 포켓에서 계산(사용자가 place로 덮어쓸 수 있음)
  defaultPlace(params, g, ctx) {
    const pk = ctx.get(params.pocketId)
    return { piece: pk.place.piece, xMm: pk.place.xMm - params.extraMm / 2, yMm: pk.place.yMm - params.aboveMm, anchor: 'CF', mirror: pk.place.mirror, basis: 'assumed' }
  },
  draft(params, g, id = 'flap', pocket) {
    const w = (pocket?.params.w ?? 0) + params.extraMm, h = params.heightMm
    const outline = rectPoly(0, 0, w, h).map(([x, y]) => ({ x, y }))
    const mkp = (suffix, nm, layer) => ({ id: `${id}.${suffix}`, name: nm, outline, edges: [
      { from: 0, to: 1, id: `${id}.${suffix}.top`, kind: 'attach', lengthMm: w }, { from: 1, to: 2, id: `${id}.${suffix}.right`, kind: 'seam', lengthMm: h },
      { from: 2, to: 3, id: `${id}.${suffix}.bottom`, kind: 'seam', lengthMm: w }, { from: 3, to: 0, id: `${id}.${suffix}.left`, kind: 'seam', lengthMm: h }],
    sa: { default: params.saMm }, grain: { angle: 0 }, cut: { count: 1, onFold: null }, fabricRole: 'self', layers: layer })
    return { pieces: [mkp('outer', '플랩 겉', 1), mkp('inner', '플랩 안', 1)], marks: [{ kind: 'point', role: 'buttonhole', at: [w / 2, h - 14] }] }
  },
  attach(params, place, host, ctx) {
    const pk = ctx.get(params.pocketId)
    const w = pk.params.w + params.extraMm, h = params.heightMm
    const sign = pk.geom.sign
    const toHost = (u, v) => [sign * (place.xMm + u), place.yMm + v]
    const footprint = [toHost(0, 0), toHost(w, 0), toHost(w, h), toHost(0, h)]
    return { footprint, fps: [footprint], toHost, sign, w, h, topY: place.yMm, bottomY: place.yMm + h,
      seams: [{ kind: 'surface', host: host.id, path: [toHost(0, 0), toHost(w, 0)], note: '플랩 윗변을 몸판에 박음(시접 위로 접어 탑스티치)' }],
      points: [{ kind: 'point', role: 'buttonhole', at: toHost(w / 2, h - 14) }] }
  },
  ops(rp, g) {
    return [op(g, 'sew', 'shoulder', [`${rp.id}.outer`, `${rp.id}.inner`], { open: '윗변', note: '겉·안 맞대어 3변 박기' }, 'D01-S27'),
      op(g, 'turn', 'shoulder', [`${rp.id}.outer`, `${rp.id}.inner`], {}, 'D01-S27'),
      op(g, 'press', 'shoulder', [`${rp.id}.outer`], { angleDeg: null }, 'D01-S27'),
      op(g, 'topstitch', 'shoulder', [`${rp.id}.outer`], { edges: ['right', 'bottom', 'left'] }, 'D01-S27'),
      op(g, 'sew', 'shoulder', [`${rp.id}.outer`, rp.host.id], { method: 'attach', note: '포켓 입구 위 몸판에 박은 뒤 내려 탑스티치' }, 'D01-S27')]
  },
  bom(rp) {
    return [{ name: '플랩 천(겉·안)', spec: `${r1(rp.geom.w)}×${rp.params.heightMm}mm + 시접 ${rp.params.saMm}mm, 2장`, qty: 2, basis: 'assumed' },
      { name: '단추 18L(플랩)', spec: `지름 ${r1(18 * 0.635)}mm [D01-S18], 플랩 1개`, qty: 1, basis: 'source' }]
  },
  rules: [
    (rp) => insideRule(rp, rp.label),
    (rp) => seamClearRule(rp, rp.label),
    (rp) => placketRule(rp, rp.label),
    (rp, g, others) => overlapRule(rp, others, rp.label),
    // 폭 ≥ 포켓 폭 [근거 없음]
    (rp) => { const pk = rp.parent, d = rp.geom.w - pk.params.w
      return res({ id: 'width', name: `${rp.label}: 폭 ≥ 포켓 폭`, value: r1(d), unit: 'mm', limits: { pass: [0, Infinity], warn: [-Infinity, Infinity] }, basis: 'none', expect: '≥ 0mm',
        reason: d >= 0 ? `플랩 폭 ${r1(rp.geom.w)}mm는 포켓 폭 ${pk.params.w}mm 이상이라 입구를 가립니다. 폭 규칙 자체는 [근거 없음]이라 샘플로 확인하세요.` : `플랩 폭이 포켓보다 ${r1(-d)}mm 좁아 입구 양 끝이 드러납니다. [근거 없음] 규칙이라 의도한 디자인이면 그대로 두세요.`,
        fix: d >= 0 ? '' : '플랩 폭을 포켓 폭 이상으로', partId: rp.id }) },
    // 포켓 입구 위: 윗변이 포켓 윗선보다 위, 아랫변이 윗선을 덮음 [가정]
    (rp) => { const pk = rp.parent, topY = pk.place.yMm, above = topY - rp.geom.topY, cover = rp.geom.bottomY - topY
      const aboveOk = above > 0, coverOk = cover >= 10
      const worst = !aboveOk ? 'fail' : coverOk ? 'pass' : 'warn'
      return res({ id: 'cover', name: `${rp.label}: 포켓 입구 위·덮음`, value: r1(cover), unit: 'mm', limits: { pass: [10, Infinity], warn: [0, Infinity] }, basis: 'none', expect: '입구 위에서 시작, 입구를 ≥ 10mm 덮음', status: worst === 'fail' ? 'warn' : worst,
        reason: !aboveOk ? `플랩 윗변이 포켓 입구보다 위에 있어야 합니다(지금 ${r1(above)}mm). 입구 위쪽 몸판에 박으세요. [근거 없음] 규칙입니다.` : coverOk ? `플랩이 포켓 입구보다 ${r1(above)}mm 위에서 시작해 입구를 ${r1(cover)}mm 덮습니다. 수치는 [가정]입니다.` : `플랩이 포켓 입구를 ${r1(cover)}mm밖에 덮지 못합니다. 10mm 이상 덮도록 높이를 늘리세요.`,
        fix: aboveOk && coverOk ? '' : '플랩 윗변을 입구 위로, 높이를 늘리기', partId: rp.id }) },
  ],
}
