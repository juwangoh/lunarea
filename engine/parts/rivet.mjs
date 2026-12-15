// 리벳(포켓 위쪽 두 모서리). 점. 근거 약함: detail-01 3-3 — 가장자리 거리·캡 지름은 [가정], 샘플 확인 표시 필수
import { circlePoly, r1, polyToPolyline, pointInPoly } from './geom.mjs'
import { res, op, isKnit } from './common.mjs'

export const rivet = {
  type: 'rivet', label: '리벳', hosts: ['body'], render: 'trim',
  // 캡 9mm·가장자리 10mm: [가정] (옆솔기에서 약 10mm 사례 1건 D01-S12), 캡 규격표 [근거 없음]
  defaults(params, g, ctx) {
    const pocketId = params.pocketId ?? ctx?.parts?.find((p) => p.type === 'patchPocket')?.id ?? null
    return { capDiaMm: 9, edgeMm: 10, corners: ['inner', 'outer'], backing: isKnit(g), ...params, pocketId }
  },
  requires(part, ctx) {
    const pk = ctx.raw(part.params?.pocketId ?? ctx.parts.find((p) => p.type === 'patchPocket')?.id)
    return pk && pk.type === 'patchPocket' ? null : '리벳은 포켓 모서리에 다는 부품입니다. 달 포켓이 없습니다. 먼저 포켓을 추가하세요.'
  },
  defaultPlace(params, g, ctx) { const pk = ctx.get(params.pocketId); return { piece: pk.place.piece, xMm: pk.place.xMm, yMm: pk.place.yMm, anchor: 'pocket', basis: 'assumed' } },
  draft() { return { pieces: [], marks: [] } },
  attach(params, place, host, ctx) {
    const pk = ctx.get(params.pocketId), e = params.edgeMm, w = pk.params.w
    const uv = params.corners.map((c) => (c === 'inner' ? [e, e] : [w - e, e]))
    const pts = uv.map(([u, v]) => pk.geom.toHost(u, v))
    return { uv, pts, footprint: circlePoly(pts[0][0], pts[0][1], params.capDiaMm / 2), fps: pts.map(([x, y]) => circlePoly(x, y, params.capDiaMm / 2)), seams: [],
      points: pts.map((p, i) => ({ kind: 'rivet', at: p.map(r1), d: params.capDiaMm, corner: params.corners[i] })) }
  },
  ops(rp, g) { return [op(g, 'sew', 'shoulder', [rp.parent.id], { method: 'rivet-set', note: '포켓 박은 뒤 모서리에 리벳. 옆솔기 닫기 전이면 시접을 더함 [D01-S12]' }, 'D01-S12')] },
  bom(rp, g) {
    const p = rp.params, n = rp.geom.pts.length, layers = 3, T = g.fabric?.thicknessMm ?? 0.5
    const post = r1(layers * T + 2.5) // 눌린 두께 + 2~3mm 여유 [D01-S16, 가죽 기준 → 의류는 [가정]]
    const out = [{ name: '리벳', spec: `캡 ${p.capDiaMm}mm [가정], 포스트 약 ${post}mm(겹 ${layers}×천 두께 ${T}mm+2.5mm) [가정] 샘플로 확인`, qty: n, basis: 'assumed' }]
    if (p.backing) out.push({ name: '리벳 보강 접착심지(니트)', spec: '신축 되는 심지 작은 조각. 크기·종류 [근거 없음]', qty: n, basis: 'assumed' })
    return out
  },
  rules: [
    (rp) => { const pk = rp.parent, inner = rp.geom.pts.every((p) => pointInPoly(p, rp.parentFp))
      return res({ id: 'inPocket', name: '리벳: 포켓 위', value: inner ? 0 : 1, unit: '', limits: { pass: [0, 0], warn: [0, 0] }, basis: 'geometry', expect: '포켓 안',
        reason: inner ? '리벳이 포켓 위에 있어 포켓+몸판을 함께 관통합니다.' : '리벳이 포켓 밖에 있어 몸판 한 겹만 뚫게 됩니다. 포켓 모서리 안쪽으로 옮기세요.', partId: rp.id }) },
    // 겹 수 ≥ 2: 몸판 1 + 포켓 1(+ 윗단 접힌 폭 안이면 +1)
    (rp) => { const pk = rp.parent, tf = pk.params.topSaMm
      const layers = rp.geom.uv.map(([u, v]) => (u >= 0 && u <= pk.params.w && v >= 0 && v <= pk.params.h ? 2 + (v <= tf ? 1 : 0) : 1))
      const m = Math.min(...layers)
      return res({ id: 'layers', name: '리벳: 겹 수', value: m, unit: '겹', limits: { pass: [2, Infinity], warn: [2, Infinity] }, basis: 'assumed', sources: ['D01-S16'], expect: '≥ 2겹',
        reason: m >= 2 ? `리벳 위치의 겹 수는 ${layers.join('·')}겹입니다(몸판+포켓${layers.some((l) => l === 3) ? '+윗단 접힘' : ''}). 포스트 길이는 이 두께로 고릅니다.` : '리벳 자리에 천이 한 겹뿐이라 힘을 받지 못합니다. 포켓과 겹치는 자리로 옮기세요.', partId: rp.id }) },
    // 가장자리 거리: 캡 지름 이상 [가정]. 캡이 포켓 가장자리를 넘으면 기하 실패
    (rp) => { const p = rp.params, pk = rp.parent
      const d = Math.min(...rp.geom.pts.map((pt) => polyToPolyline([pt, pt], [...rp.parentFp, rp.parentFp[0]])))
      const over = d < p.capDiaMm / 2
      return res({ id: 'edge', name: '리벳: 가장자리 거리', value: r1(d), unit: 'mm', limits: { pass: [p.capDiaMm, Infinity], warn: [p.capDiaMm / 2, Infinity] }, basis: 'assumed', sources: ['D01-S12'], expect: `≥ 캡 지름 ${p.capDiaMm}mm [가정]`, status: over ? 'fail' : undefined,
        reason: over ? `리벳 캡(지름 ${p.capDiaMm}mm)이 포켓 가장자리를 ${r1(p.capDiaMm / 2 - d)}mm 넘습니다. 안쪽으로 옮기세요.` : d >= p.capDiaMm ? `리벳 중심이 포켓 가장자리에서 ${r1(d)}mm로 캡 지름 이상입니다. [가정] 임시값이니 샘플로 확인하세요.` : `리벳 중심이 가장자리에서 ${r1(d)}mm라 캡 지름 ${p.capDiaMm}mm보다 가깝습니다. 천이 찢어질 수 있습니다. [가정] 임시값.`,
        fix: d >= p.capDiaMm ? '' : `가장자리에서 ${p.capDiaMm}mm 이상 띄우세요`, partId: rp.id }) },
    (rp) => { const pts = rp.geom.pts; if (pts.length < 2) return null
      const d = Math.hypot(pts[0][0] - pts[1][0], pts[0][1] - pts[1][1]), c = rp.params.capDiaMm
      return res({ id: 'pair', name: '리벳: 두 캡 사이', value: r1(d), unit: 'mm', limits: { pass: [c * 2, Infinity], warn: [c, Infinity] }, basis: 'geometry', expect: `≥ ${c * 2}mm`, status: d < c ? 'fail' : undefined,
        reason: d < c ? `리벳 두 개가 ${r1(d)}mm 간격이라 캡(${c}mm)이 서로 겹칩니다.` : `두 리벳 사이 ${r1(d)}mm로 캡이 겹치지 않습니다.`, partId: rp.id }) },
    (rp, g) => { if (!isKnit(g)) return null
      const ok = rp.params.backing
      return res({ id: 'knitBacking', name: '리벳: 니트 보강', value: ok ? 1 : 0, unit: '', limits: { pass: [1, 1], warn: [1, 1] }, basis: 'none', sources: ['D01-S22'], expect: '보강 있음',
        reason: ok ? '니트라 리벳 자리에 신축 접착심지를 덧댔습니다(부자재 표에 올라감). 종류·두께는 [근거 없음], 샘플로 확인하세요.' : '니트에 리벳을 보강 없이 달면 천이 늘어나 빠지거나 찢어집니다. 신축 되는 심지를 덧대세요.', fix: ok ? '' : 'backing을 켜세요', partId: rp.id }) },
  ],
}
