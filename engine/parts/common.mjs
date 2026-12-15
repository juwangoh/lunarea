// 부품 라이브러리 공용: 호스트 조각 해석, 검사 줄 만들기, 여러 부품이 같이 쓰는 규칙, 근거 출처.
// 출처 id는 research/detail-01.md의 S번호이고, 엔진 출처표(verify/sources.mjs)의 S17·S18과 겹치지 않게 'D01-S번호'로 쓴다.
import { sampleEdges, saOfEdge } from '../draft/sa.mjs'
import { mk } from '../verify/check.mjs'
import { r1, pointInPoly, polyToPolyline, sepDist, bbox, rectPoly, yAtX } from './geom.mjs'

export const D01 = {
  'D01-S8': 'Proper Cloth 포켓 종류와 크기(셔츠 포켓 121×132mm, 안쪽 끝 CF 54mm)',
  'D01-S9': 'Proper Cloth 첫 단추 위치(밴드 아래 73mm)·간격(79/83/89mm)',
  'D01-S10': 'Helen\'s Closet 티 포켓(9×7.5cm, 시접 윗단 1.3cm·나머지 1cm)',
  'D01-S11': 'NMSU 패치 포켓(우븐 시접 5/8", 윗 모서리 보강, 심지는 윗단 제외)',
  'D01-S12': 'smartPATTERN 리벳(옆솔기에서 약 10mm)',
  'D01-S14': '캐나다 군복 도면(포켓 CF 4~7cm, ±0.5cm)',
  'D01-S16': 'Buckleguy 리벳 길이=눌린 두께+여유(가죽 기준)',
  'D01-S17': '단춧구멍 길이=지름+두께+약 3mm(NMSU 외)',
  'D01-S18': 'ligne 환산 1 ligne=0.635mm',
  'D01-S19': 'ANSUR II 손 너비(남 P95 96mm·여 P95 85mm, 2차 자료)',
  'D01-S21': '라벨 위치(메인 뒷목 아래 1cm·12.7mm, 케어 밑단 위 89mm~10cm 이상, 소스마다 다름)',
  'D01-S22': 'Wazoodle 니트 리벳·스냅·덧단 보강(판매사 자료)',
  'D01-S24': 'Seamwork 니트 패치 포켓(몸판 조립 전에 단다)',
  'D01-S26': 'Kohl\'s 핏 교육 자료(마지막 단추 ≈ 덧단 끝에서 83mm)',
  'D01-S27': 'Arrow 셔츠 공정표 41공정(포켓·라벨·패치가 요크·어깨보다 앞)',
}

/** 검사 한 줄. mk 형식 + limit(문자열)·reason(사용자 문장)·partId. basis: 'source'|'assumed'|'geometry'|'none'([근거 없음]) */
export function res(o) {
  const { status: forced, ...rest } = o
  const r = mk({ ...rest, basis: o.basis === 'none' ? 'assumed' : o.basis, meaning: '' })
  if (forced) r.status = forced
  r.basis = o.basis
  if (o.basis === 'none' && r.status === 'fail') r.status = 'warn'
  if (o.basis === 'none') r.note = '[근거 없음]'
  r.limit = r.expect
  r.reason = o.reason
  return r
}

/** 호스트 조각: 다각형·가장자리 샘플·CB/CF 목 점·밑단·덧단 띠 */
export function buildHost(garment, pieceId) {
  const pc = garment.pieces.find((p) => p.id === pieceId)
  if (!pc) return null
  const edges = sampleEdges(pc, 3)
  const poly = []
  edges.forEach(({ pts }) => pts.forEach((p, i) => { if (!(i === 0 && poly.length)) poly.push(p) }))
  const side = pieceId === 'frontL' ? 'L' : pieceId === 'frontR' ? 'R' : null
  const ys = yAtX(poly, 0)
  const neckY = ys.length ? Math.min(...ys) : null
  const bb = bbox(poly)
  const m = garment.measured || {}
  let placket = null
  if (garment.item === 'shirt' && side && neckY != null) {
    const w = side === 'L' ? m.placketWidth : m.buttonPlacket
    if (w) placket = { widthMm: w, halfMm: w / 2, y0: neckY, y1: bb.y1, poly: rectPoly(-w / 2, neckY, w / 2, bb.y1) }
  }
  return { id: pieceId, piece: pc, side, poly, edges, neckY, hemY: bb.y1, bbox: bb, placket }
}

/** 봉제 순서 위치: 부품 공정이 들어갈 자리(공정 번호는 to-ir ops 번호). sew-01·detail-01 4절 */
const STEPS = {
  tshirt: { shoulder: [1, '어깨 솔기 전'], neck: [3, '넥밴드 달기 전'], side: [8, '옆솔기 전'], end: [11, '몸판 완성 뒤'] },
  shirt: { shoulder: [11, '요크·어깨 전'], neck: [11, '요크·칼라 전'], side: [15, '옆솔기 전'], end: [20, '몸판 완성 뒤'] },
}
export function op(garment, kind, before, pieces, param = {}, src = 'D01-S27') {
  const [step, label] = (STEPS[garment.item] || STEPS.tshirt)[before]
  return { op: kind, pieces, param, before, beforeStep: step, beforeLabel: label, src }
}

export const placeOf = (side, place) => (side === 'L' ? -1 : side === 'R' ? 1 : place.mirror ? 1 : -1)

// ---- 여러 부품이 같이 쓰는 규칙 ----
export function outsideBy(fp, hostPoly) {
  let worst = 0
  for (const p of fp) if (!pointInPoly(p, hostPoly)) worst = Math.max(worst, polyToPolyline([p, p], [...hostPoly, hostPoly[0]]))
  return worst
}
const fpsOf = (rp) => rp.geom.fps || [rp.geom.footprint]

export function insideRule(rp, label) {
  const out = Math.max(...fpsOf(rp).map((f) => outsideBy(f, rp.host.poly)))
  const o = r1(out)
  return res({
    id: 'inside', name: `${label}: 몸판 윤곽 안`, value: o, unit: 'mm', limits: { pass: [-Infinity, 0], warn: [-Infinity, 0] }, basis: 'geometry',
    expect: '≤ 0mm(윤곽 안)',
    reason: o > 0 ? `${label}이(가) 몸판 윤곽 밖으로 ${o}mm 나갑니다. 천이 없는 곳에는 달 수 없으니 안쪽으로 옮기세요.` : `${label} 전체가 ${rp.host.piece.name || rp.host.id} 윤곽 안에 있습니다.`,
    fix: o > 0 ? '위치를 몸판 안쪽으로 옮기세요' : '', partId: rp.id,
  })
}

export function seamClearRule(rp, label, extraMm = 5) {
  let best = { d: Infinity, e: null }
  for (const f of fpsOf(rp)) for (const { edge, pts } of rp.host.edges) {
    if (/placket/.test(edge.id)) continue // 덧단은 따로 검사
    const d = polyToPolyline(f, pts)
    if (d < best.d) best = { d, e: edge }
  }
  const sa = saOfEdge(rp.host.piece.seamAllowance, best.e)
  const lim = sa + extraMm
  const nm = best.e.id.split('.').pop()
  const v = r1(best.d)
  return res({
    id: 'seamClear', name: `${label}: 솔기에서 거리`, value: v, unit: 'mm', limits: { pass: [lim, Infinity], warn: [0, Infinity] }, basis: 'assumed',
    sources: ['D01-S11'], expect: `≥ ${r1(lim)}mm`,
    reason: best.d >= lim ? `${label}은(는) 가장 가까운 ${nm} 솔기선에서 ${v}mm 떨어져 시접 ${sa}mm와 탑스티치 여유 ${extraMm}mm를 모두 피합니다. [가정] 임계값`
      : `${label}이(가) ${nm} 솔기선과 ${v}mm밖에 안 떨어져 있습니다. 시접 ${sa}mm와 탑스티치 여유 ${extraMm}mm를 합친 ${r1(lim)}mm 이상 띄워야 꿰맬 때 솔기와 부딪히지 않습니다. [가정] 임계값`,
    fix: best.d >= lim ? '' : `${nm} 솔기에서 ${r1(lim - best.d)}mm 더 띄우세요`, partId: rp.id,
  })
}

export function placketRule(rp, label) {
  const z = rp.host.placket
  if (!z) return null
  const sd = Math.min(...fpsOf(rp).map((f) => sepDist(f, z.poly)))
  const ov = sd < 0 ? -sd : 0
  return res({
    id: 'placket', name: `${label}: 덧단·단추 줄과 겹침`, value: r1(ov), unit: 'mm', limits: { pass: [0, 0], warn: [0, 0] }, basis: 'geometry', expect: '0mm(겹침 없음)',
    reason: ov > 0 ? `${label}이(가) 덧단과 ${r1(ov)}mm 겹칩니다. 꿰맬 때 덧단 박음질과 부딪힙니다.` : `${label}은(는) 덧단(폭 ${r1(z.widthMm)}mm)과 ${r1(sd)}mm 떨어져 있습니다.`,
    fix: ov > 0 ? `CF에서 ${r1(ov)}mm 이상 더 바깥으로 옮기세요` : '', partId: rp.id,
  })
}

export function overlapRule(rp, others, label, skipTypes = []) {
  let worst = { pen: 0, o: null }, near = Infinity
  for (const o of others) {
    if (o.host.id !== rp.host.id || o.id === rp.id || skipTypes.includes(o.type)) continue
    if (o.parentId === rp.id || rp.parentId === o.id || (o.parentId && o.parentId === rp.parentId)) continue // 포켓↔플랩·리벳은 겹치는 게 정상
    if (o.type === 'buttons' && rp.host.placket) continue // 덧단 규칙이 이미 덮음
    if (o.type === 'neckTape' || o.type === 'fusing' || rp.type === 'fusing') continue // 12/6 B: 넥 테이프는 굽은 띠(SAT 불가, 라벨 겹침은 테이프 규칙이 봄), 심지는 다른 부자재 아래에 붙는 것
    for (const a of fpsOf(rp)) for (const b of fpsOf(o)) {
      const s = sepDist(a, b)
      if (s < 0 && -s > worst.pen) worst = { pen: -s, o }
      if (s >= 0) near = Math.min(near, s)
    }
  }
  const v = r1(worst.pen)
  return res({
    id: 'overlap', name: `${label}: 다른 부품과 겹침`, value: v, unit: 'mm', limits: { pass: [0, 0], warn: [0, 0] }, basis: 'geometry', expect: '0mm(겹침 없음)',
    reason: worst.pen > 0 ? `${label}이(가) 다른 부품(${worst.o.id})과 ${v}mm 겹칩니다. 둘 중 하나를 옮기세요.` : '같은 몸판 위의 다른 부품과 겹치지 않습니다.',
    fix: worst.pen > 0 ? `${worst.o.id} 또는 ${rp.id}의 위치를 ${v}mm 이상 옮기세요` : '', partId: rp.id,
  })
}

export const isKnit = (g) => g.fabric?.type === 'knit'
export const sexOf = (g) => (String(g.bodyId || '').endsWith('-f') ? 'f' : 'm')
