// 메인·케어 라벨. 작은 조각(사서 쓰는 부자재, 재단표에는 안 들어감). 위치 근거: detail-01 3-1 [D01-S21], 크기는 [근거 없음]
import { rectPoly, r1, xAtY } from './geom.mjs'
import { res, op, insideRule, overlapRule } from './common.mjs'

export const label = {
  type: 'label', label: '라벨', hosts: ['body'], render: 'trim',
  // 메인 50×20·케어 25×50mm: 크기 표 없음 [근거 없음] → 임시값. 위치: 메인 뒷목 아래 10mm, 케어 옆솔기·밑단 위 100mm [D01-S21 기본값]
  defaults(params) {
    const kind = params.kind || 'main'
    // 사이즈 라벨 20×15mm [근거 없음](12/6 B): 메인 라벨 아래에 따로 다는 작은 라벨
    return kind === 'care' ? { kind, w: 25, h: 50, ...params } : kind === 'size' ? { kind, w: 20, h: 15, ...params } : { kind, w: 50, h: 20, ...params }
  },
  defaultPlace(params, g) {
    if (params.kind === 'care') return { piece: 'back', xMm: 0, yMm: 100, anchor: 'hem', side: 'L', basis: 'assumed' } // yMm = 밑단에서 라벨 아랫변까지, xMm = 옆솔기에서 안쪽
    return { piece: g.item === 'shirt' ? 'yoke' : 'back', xMm: 0, yMm: params.kind === 'size' ? 35 : 10, anchor: 'neck', basis: 'assumed' } // yMm = 뒷목 솔기 CB에서 라벨 윗변까지, xMm = 중심 가로 오프셋
  },
  draft(params, g, id = 'label') {
    const o = rectPoly(0, 0, params.w, params.h).map(([x, y]) => ({ x, y }))
    return { pieces: [{ id, name: params.kind === 'care' ? '케어 라벨' : params.kind === 'size' ? '사이즈 라벨' : '메인 라벨', outline: o, edges: [], sa: { default: 0 }, grain: { angle: 0 }, cut: { count: 0, purchased: true }, fabricRole: 'trim', layers: 1 }], marks: [] }
  },
  attach(params, place, host) {
    let footprint, seams
    if (params.kind === 'care') {
      const yB = host.hemY - place.yMm, y0 = yB - params.h
      const xs = xAtY(host.poly, (y0 + yB) / 2), sx = place.side === 'R' ? Math.max(...xs) : Math.min(...xs)
      const inn = place.side === 'R' ? -1 : 1
      const xa = sx + inn * place.xMm, xb = sx + inn * (place.xMm + params.w)
      footprint = rectPoly(Math.min(xa, xb), y0, Math.max(xa, xb), yB)
      seams = [{ kind: 'inseam', host: host.id, edge: `${host.id}.side${place.side === 'R' ? 'R' : 'L'}`, note: '접어서 옆솔기에 물려 박음' }]
      return { footprint, fps: [footprint], seams, points: [], seamGap: place.xMm, hemGap: place.yMm, sideX: sx }
    }
    const y0 = host.neckY + place.yMm
    footprint = rectPoly(place.xMm - params.w / 2, y0, place.xMm + params.w / 2, y0 + params.h)
    return { footprint, fps: [footprint], seams: [{ kind: 'surface', host: host.id, path: footprint, note: '네 변 박음질' }], points: [], neckGap: place.yMm }
  },
  ops(rp, g) {
    return rp.params.kind === 'care' ? [op(g, 'sew', 'side', [rp.id, rp.host.id], { method: 'in-seam' }, 'D01-S21')]
      : [op(g, 'sew', 'neck', [rp.id, rp.host.id], { method: 'flat', note: '목솔기 전에 단다' }, 'D01-S27')]
  },
  bom(rp) {
    const p = rp.params, care = p.kind === 'care'
    return [{ name: care ? '케어 라벨' : p.kind === 'size' ? '사이즈 라벨' : '메인 라벨', spec: `${p.w}×${p.h}mm [근거 없음] · ${care ? `옆솔기, 밑단 위 ${rp.place.yMm}mm · 솔기에 물려 박음` : `뒷목 중심, 목솔기 아래 ${rp.place.yMm}mm · 사방 박음`} · 재질·부착 방법은 샘플 확인`, qty: 1, basis: 'assumed' }]
  },
  rules: [
    (rp) => insideRule(rp, rp.label),
    (rp, g, others) => overlapRule(rp, others, rp.label),
    // 메인: 목솔기 아래 1cm 또는 12.7mm [D01-S21 소스 갈림]
    (rp) => { if (rp.params.kind === 'care') return null
      const v = rp.place.yMm
      return res({ id: 'neckGap', name: `${rp.label}: 목솔기와 거리`, value: r1(v), unit: 'mm', limits: { pass: [10, Infinity], warn: [5, Infinity] }, basis: 'source', sources: ['D01-S21'], expect: '≥ 10mm',
        reason: v >= 10 ? `라벨이 뒷목 솔기에서 ${r1(v)}mm 아래라 넥밴드(칼라 밴드) 박음질과 부딪히지 않습니다. 공개 규격은 10mm·12.7mm로 갈립니다.` : `라벨이 뒷목 솔기에서 ${r1(v)}mm밖에 안 떨어져 있어 넥밴드 박음질과 부딪힐 수 있습니다. 10mm 이상 띄우세요.`,
        fix: v >= 10 ? '' : '뒷목 솔기에서 10mm 이상 내리세요', partId: rp.id }) },
    (rp) => { if (rp.params.kind === 'care') return null
      const v = Math.abs(rp.place.xMm)
      return res({ id: 'center', name: `${rp.label}: 뒷목 중심`, value: r1(v), unit: 'mm', limits: { pass: [0, 5], warn: [0, 15] }, basis: 'assumed', sources: ['D01-S21'], expect: '중심에서 ±5mm',
        reason: v <= 5 ? '라벨이 뒷목 중심에 있습니다.' : `라벨이 뒷목 중심에서 ${r1(v)}mm 벗어났습니다. 뒷목 중심 규격에서 벗어납니다. [가정] 허용폭`, partId: rp.id }) },
    // 케어: 밑단 위 3.5in(89mm)~10cm 이상 [D01-S21, 소스에 따라 8~10in 안내도 있음]
    (rp) => { if (rp.params.kind !== 'care') return null
      const v = rp.geom.hemGap
      return res({ id: 'hemGap', name: `${rp.label}: 밑단에서 거리`, value: r1(v), unit: 'mm', limits: { pass: [89, 254], warn: [60, 300] }, basis: 'source', sources: ['D01-S21'], expect: '89~254mm(기본 100mm)',
        reason: v >= 89 && v <= 254 ? `케어 라벨이 밑단에서 ${r1(v)}mm 위라 밑단 접는 부분(시접 30mm)과 부딪히지 않습니다.` : `케어 라벨이 밑단에서 ${r1(v)}mm입니다. 공개 규격(3.5in=89mm 이상)과 다릅니다. 밑단 접는 부분이나 겨드랑이와 가까워질 수 있습니다.`, partId: rp.id }) },
    (rp) => { if (rp.params.kind !== 'care') return null
      const v = rp.geom.seamGap
      return res({ id: 'seamTouch', name: `${rp.label}: 옆솔기에 물림`, value: r1(v), unit: 'mm', limits: { pass: [0, 2], warn: [0, 10] }, basis: 'assumed', expect: '옆솔기에 닿음(≤ 2mm)',
        reason: v <= 2 ? '케어 라벨이 옆솔기에 닿아 있어 솔기를 닫을 때 같이 물려 박힙니다.' : `케어 라벨이 옆솔기에서 ${r1(v)}mm 떨어져 솔기에 물리지 않습니다. 솔기에 박으려면 솔기 쪽으로 붙이세요.`, partId: rp.id }) },
    (rp) => res({ id: 'size', name: `${rp.label}: 크기`, value: rp.params.w * rp.params.h, unit: 'mm²', basis: 'none', expect: `${rp.params.w}×${rp.params.h}mm`,
      reason: `라벨 크기 ${rp.params.w}×${rp.params.h}mm는 공개 규격 표를 못 찾은 임시값입니다. [근거 없음] 공급처 규격으로 바꾸세요.`, partId: rp.id }),
  ],
}
