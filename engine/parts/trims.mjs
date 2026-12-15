// 12/6 B 부자재 끌어다 놓기: 새 부자재 정의 3종(PartDef 형식 그대로, docs/parts-1202.md 1절).
//  - button   단추 한 개(호수별 14·16·18·20·24L). 덧단 단추 줄(buttons)과 따로, 아무 몸판 위에 점으로 단다
//  - fusing   보강 심지 조각(리벳·스냅·단추 아래, 포켓 입구 등 [가정] 크기)
//  - neckTape 넥 테이프(뒷목 솔기를 덮는 띠, 어깨~어깨)
// 기존 5종(PARTS)은 그대로 두고 TRIMS로 따로 등록한다(index.mjs ALL). 기존 디테일 카드(app/details.js)는 PARTS만 보여서 화면이 바뀌지 않는다.
// 수치 근거: 단추 지름 = ligne × 0.635mm [D01-S18], 구멍 = 지름 + 3mm [D01-S17]. 심지 크기·넥 테이프 폭은 공개 규격을 못 찾아 [가정].
import { circlePoly, rectPoly, r1, pointInPoly, polyToPolyline, polyLen } from './geom.mjs'
import { res, op, overlapRule, placketRule, outsideBy, isKnit } from './common.mjs'
import { saOfEdge } from '../draft/sa.mjs'
import { buttonSpec } from '../draft/shirt/geometry.mjs'

export const LIGNES = [14, 16, 18, 20, 24] // 셔츠 14~18L, 커프·포켓 14L, 겉옷 20~24L (ligne 호수, 1L = 0.635mm [D01-S18])
const fpsOf = (rp) => rp.geom.fps || [rp.geom.footprint]
const EDGE_KO = { side: '옆', hem: '밑단', armhole: '진동', neck: '목', shoulder: '어깨', placket: '덧단', placketTop: '덧단 위', top: '위', bottom: '아래', cuff: '소매단', cap: '소매산' }
/** 변 id → 한국어 이름: front.sideL → 옆 */
export const edgeKo = (e) => { const nm = String(e?.id || '').split('.').pop(); return EDGE_KO[nm.replace(/[LRBF]$/, '')] || EDGE_KO[nm] || nm }

/** 부자재 공용: 완성선 안인지(시접 안이면 그렇게 말한다) */
export function trimInsideRule(rp, label) {
  const out = r1(Math.max(...fpsOf(rp).map((f) => outsideBy(f, rp.host.poly))))
  let near = { d: Infinity, e: null } // 가장 가까운 변의 시접 폭(옆 15 · 밑단 30 등)
  for (const f of fpsOf(rp)) for (const { edge, pts } of rp.host.edges) { const d = polyToPolyline(f, pts); if (d < near.d) near = { d, e: edge } }
  const sa = near.e ? saOfEdge(rp.host.piece.seamAllowance, near.e) : (rp.host.piece.seamAllowance?.default ?? 10)
  const inSa = out > 0 && out <= sa + 0.5
  return res({
    id: 'inside', name: `${label}: 완성선 안`, value: out, unit: 'mm', limits: { pass: [-Infinity, 0], warn: [-Infinity, 0] }, basis: 'geometry', expect: '≤ 0mm(완성선 안)',
    reason: out <= 0 ? `${label}이(가) ${rp.host.piece.name || rp.host.id} 완성선 안에 있습니다.`
      : inSa ? `시접 안이라 놓을 수 없어요. ${label}이(가) ${edgeKo(near.e)} 완성선 밖 ${out}mm(시접 ${sa}mm 구역)에 걸려 봉제하면 안으로 접혀 들어갑니다.`
        : `${label}이(가) 조각 밖으로 ${out}mm 나가 천이 없는 곳에 걸립니다.`,
    fix: out > 0 ? '완성선 안쪽으로 옮기세요' : '', partId: rp.id,
  })
}

/** 부자재 공용: 솔기 위인지. 솔기선에서 3mm 안 = 솔기 위(실패), 시접 폭+3mm 안 = 시접 겹 위(경고, [가정] 임계값) */
export function trimSeamRule(rp, label, { skip = /placket/ } = {}) {
  let best = { d: Infinity, e: null }
  for (const f of fpsOf(rp)) for (const { edge, pts } of rp.host.edges) {
    if (skip && skip.test(edge.id)) continue
    const inside = f.every((p) => pointInPoly(p, rp.host.poly))
    const d = inside ? polyToPolyline(f, pts) : 0
    if (d < best.d) best = { d, e: edge }
  }
  if (!best.e) return null
  const sa = saOfEdge(rp.host.piece.seamAllowance, best.e), v = r1(best.d), nm = edgeKo(best.e)
  const st = best.d < 3 ? 'fail' : best.d < sa + 3 ? 'warn' : 'pass'
  return res({
    id: 'seam', name: `${label}: 솔기에서 거리`, value: v, unit: 'mm', limits: { pass: [sa + 3, Infinity], warn: [3, Infinity] }, basis: 'assumed', expect: `≥ ${r1(sa + 3)}mm`, status: st,
    reason: st === 'fail' ? `솔기 위라 놓을 수 없어요. ${label}이(가) ${nm} 솔기선과 ${v}mm라 박음질과 겹칩니다. [가정] 3mm`
      : st === 'warn' ? `${label}이(가) ${nm} 솔기선에서 ${v}mm로, 안쪽 시접(${sa}mm)이 겹친 두꺼운 곳 위입니다. ${r1(sa + 3 - best.d)}mm 더 띄우면 좋아요. [가정] 임계값`
        : `${label}은(는) 가장 가까운 ${nm} 솔기선에서 ${v}mm 떨어져 있습니다.`,
    fix: st === 'pass' ? '' : `${nm} 솔기에서 ${r1(sa + 3 - best.d)}mm 더 띄우세요`, partId: rp.id,
  })
}

// ---- 단추 한 개 ----
export const button = {
  type: 'button', label: '단추', hosts: ['body'], render: 'trim',
  defaults(params) {
    const spec = buttonSpec(params.ligne ?? 18)
    return { ligne: spec.ligne, diaMm: spec.diaMm, holeLenMm: spec.holeLenMm, ...params }
  },
  defaultPlace(params, g) { return { piece: g.item === 'shirt' ? 'frontL' : 'front', xMm: -60, yMm: 300, anchor: 'point', basis: 'assumed' } }, // 끌어 놓기가 늘 place를 준다
  draft() { return { pieces: [], marks: [] } },
  attach(params, place) {
    const fp = circlePoly(place.xMm, place.yMm, params.diaMm / 2)
    return { footprint: fp, fps: [fp], seams: [], points: [{ kind: 'trimButton', at: [r1(place.xMm), r1(place.yMm)], d: params.diaMm, ligne: params.ligne }] }
  },
  ops(rp, g) { return [op(g, 'sew', 'end', [rp.host.id], { what: `단추 달기 ${rp.params.ligne}L` }, 'D01-S27')] },
  bom(rp) { const p = rp.params; return [{ name: `단추 ${p.ligne}L`, spec: `지름 ${p.diaMm}mm, 단춧구멍 ${p.holeLenMm}mm`, qty: 1, basis: 'source' }] },
  rules: [
    (rp) => trimInsideRule(rp, rp.label),
    (rp) => trimSeamRule(rp, rp.label),
    (rp) => placketRule(rp, rp.label),
    (rp, g, others) => overlapRule(rp, others, rp.label), // 심지는 단추 아래 보강이라 겹침 검사에서 빠진다(common overlapRule)
    (rp) => res({ id: 'ligne', name: `${rp.label}: 호수`, value: rp.params.diaMm, unit: 'mm', limits: { pass: [7, 32], warn: [5, 40] }, basis: 'source', sources: ['D01-S18', 'D01-S17'], expect: `${rp.params.ligne}L × 0.635`,
      reason: `${rp.params.ligne}L = 지름 ${rp.params.diaMm}mm, 단춧구멍 ${rp.params.holeLenMm}mm(지름 + 3mm).`, partId: rp.id }),
  ],
}

// ---- 보강 심지 조각 ----
export const fusing = {
  type: 'fusing', label: '심지', hosts: ['body'], render: 'trim',
  // 30×30mm [가정]: 리벳·스냅 보강 심지 크기 공개 규격 없음 [D01-S22 판매사 자료는 크기 미기재]
  defaults(params, g) { return { w: 30, h: 30, kind: isKnit(g) ? 'knit' : 'woven', ...params } },
  defaultPlace() { return { piece: 'front', xMm: 0, yMm: 300, anchor: 'center', basis: 'assumed' } },
  draft() { return { pieces: [], marks: [] } },
  attach(params, place) {
    const fp = rectPoly(place.xMm - params.w / 2, place.yMm - params.h / 2, place.xMm + params.w / 2, place.yMm + params.h / 2)
    return { footprint: fp, fps: [fp], seams: [], points: [] }
  },
  ops(rp, g) { return [op(g, 'fuse', 'shoulder', [rp.id, rp.host.id], { where: '보강 자리 안쪽', stretch: rp.params.kind === 'knit' }, 'D01-S22')] },
  bom(rp) { const p = rp.params; return [{ name: p.kind === 'knit' ? '신축 접착심지(보강 조각)' : '접착심지(보강 조각)', spec: `${p.w}×${p.h}mm [가정] · 종류·두께 [근거 없음]`, qty: 1, basis: 'assumed' }] },
  rules: [
    (rp) => trimInsideRule(rp, rp.label),
    (rp) => res({ id: 'size', name: `${rp.label}: 크기`, value: rp.params.w * rp.params.h, unit: 'mm²', basis: 'none', expect: `${rp.params.w}×${rp.params.h}mm`,
      reason: `보강 심지 ${rp.params.w}×${rp.params.h}mm는 공개 규격을 못 찾은 임시값입니다. [근거 없음] 샘플로 확인하세요.`, partId: rp.id }),
  ],
}

// ---- 넥 테이프 ----
const NECK = /\.neck[LR]?$/
/** 호스트의 목 곡선(왼 어깨 쪽 → CB → 오른 어깨 쪽) */
function neckCurve(host) {
  const parts = host.edges.filter(({ edge }) => NECK.test(edge.id))
  if (!parts.length) return null
  // 외곽 순서상 neckL 끝 = neckR 시작(CB). neckL 먼저, 그다음 neckR
  const order = [...parts].sort((a, b) => (/neckL$/.test(a.edge.id) ? -1 : 0) - (/neckL$/.test(b.edge.id) ? -1 : 0))
  const pts = []
  order.forEach(({ pts: q }) => q.forEach((p, i) => { if (!(i === 0 && pts.length)) pts.push(p) }))
  return pts
}
function band(curve, w, poly) {
  const n = curve.length, inner = []
  for (let i = 0; i < n; i++) {
    const a = curve[Math.max(0, i - 1)], b = curve[Math.min(n - 1, i + 1)]
    let nx = -(b[1] - a[1]), ny = b[0] - a[0]; const l = Math.hypot(nx, ny) || 1; nx /= l; ny /= l
    inner.push([curve[i][0] + nx * w, curve[i][1] + ny * w])
  }
  const mid = inner[Math.floor(n / 2)]
  const flip = !pointInPoly(mid, poly)
  const inn = flip ? curve.map((p, i) => [2 * p[0] - inner[i][0], 2 * p[1] - inner[i][1]]) : inner
  return [...curve, ...inn.reverse()]
}
export const neckTape = {
  type: 'neckTape', label: '넥 테이프', hosts: ['body'], render: 'trim',
  // 폭 9.5mm(3/8in) [가정]: 시중 넥 테이프 폭 3/8~1/2in 판매 사례, 공개 규격 없음. 양끝 여유 10mm [가정](어깨 솔기에 물림)
  defaults(params) { return { widthMm: 9.5, endMm: 10, ...params } },
  requires(part, ctx) {
    const pc = ctx.garment.pieces.find((p) => p.id === (part.place?.piece || 'back'))
    if (!pc || !pc.edges.some((e) => NECK.test(e.id))) return '넥 테이프는 목둘레 솔기가 있는 뒷목 조각(뒤판·요크)에만 붙습니다. 이 조각에는 목 솔기가 없어요.'
    if (/^front/.test(pc.id)) return '넥 테이프는 뒷목 솔기를 덮는 띠예요. 앞판이 아니라 뒤판(셔츠는 요크) 목둘레에 놓으세요.'
    return null
  },
  defaultPlace(params, g) { return { piece: g.item === 'shirt' ? 'yoke' : 'back', xMm: 0, yMm: 0, anchor: 'neck', basis: 'assumed' } },
  draft() { return { pieces: [], marks: [] } },
  attach(params, place, host) {
    const curve = neckCurve(host)
    if (!curve) throw new Error('목 곡선 없음')
    const fp = band(curve, params.widthMm, host.poly), L = polyLen(curve)
    return { footprint: fp, fps: [fp], curve, lengthMm: L, seams: [{ kind: 'surface', host: host.id, path: fp, note: '뒷목 솔기 위 덮어 박음(양쪽 끝선)' }], points: [] }
  },
  ops(rp, g) { return [op(g, 'topstitch', 'side', [rp.id, rp.host.id], { what: '넥 테이프 덮어 박기', note: '어깨 솔기 뒤, 옆솔기 전' }, 'D01-S27')] },
  bom(rp) {
    const L = r1(rp.geom.lengthMm), cut = r1(rp.geom.lengthMm + 2 * rp.params.endMm)
    return [{ name: '넥 테이프', spec: `폭 ${rp.params.widthMm}mm × 길이 ${cut}mm(목솔기 ${L}mm + 양끝 ${rp.params.endMm}mm) [가정] 폭`, qty: 1, basis: 'assumed' }]
  },
  rules: [
    (rp) => res({ id: 'length', name: `${rp.label}: 길이`, value: r1(rp.geom.lengthMm), unit: 'mm', basis: 'geometry', expect: '목솔기 길이와 같음',
      reason: `넥 테이프 완성 길이 ${r1(rp.geom.lengthMm)}mm = ${rp.host.piece.name || rp.host.id} 목둘레 솔기 길이(어깨~어깨).`, partId: rp.id }),
    // 메인·사이즈 라벨을 덮으면 안 된다: 라벨 윗변이 테이프 폭보다 아래여야 함
    (rp, g, others) => {
      const ls = others.filter((o) => o.type === 'label' && o.host.id === rp.host.id && o.params.kind !== 'care')
      if (!ls.length) return null
      const worst = Math.min(...ls.map((o) => o.place.yMm)), ov = r1(Math.max(0, rp.params.widthMm - worst))
      return res({ id: 'labelClear', name: `${rp.label}: 라벨과 겹침`, value: ov, unit: 'mm', limits: { pass: [0, 0], warn: [0, 0] }, basis: 'geometry', expect: '0mm',
        reason: ov > 0 ? `넥 테이프(폭 ${rp.params.widthMm}mm)가 라벨 윗부분 ${ov}mm를 덮습니다. 라벨을 ${ov}mm 이상 내리세요.` : `라벨이 넥 테이프 아래(${r1(worst)}mm)에 있어 덮이지 않습니다.`, partId: rp.id })
    },
    (rp, g) => g.item === 'shirt' ? res({ id: 'shirt', name: `${rp.label}: 셔츠`, value: 1, unit: '', basis: 'assumed', expect: '참고', status: 'info',
      reason: '셔츠는 칼라 밴드가 뒷목 솔기를 덮어 넥 테이프를 잘 쓰지 않습니다. 의도한 디자인이면 그대로 두세요.', partId: rp.id }) : null,
  ],
}

export const TRIMS = { button, fusing, neckTape }
