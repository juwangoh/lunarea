// Teagan 교차 비교(Node 전용, @freesewing/teagan 필요). test/accuracy-probe.mjs teagan(true)에서 옮김.
// 기준점: Teagan 옷 위의 실제 목옆점(points.neck). Brian hps 선은 그보다 약 10.5mm 위라서 기준으로 쓰면 전체가 어긋난다(accuracy-01 3-3).
// 비용: 가슴 역산(이분 탐색 30회 × 제도) 때문에 수십~수백 ms. 기본 꺼짐, verify(g, { refs: { teagan: await teaganCompare(...) } })로 넘긴다.
import { Teagan } from '../../vendor/freesewing.mjs'
import { cisMaleAdult } from '../../vendor/freesewing.mjs'
import { sampleEdges } from '../draft/sa.mjs'
import { distToPolyline } from './geometry.mjs'

const base = cisMaleAdult['40']
const r1 = (v) => Math.round(v * 10) / 10
const tdraft = (options, meas = {}) => new Teagan({ measurements: { ...base, ...meas }, options, sa: 0, complete: false }).draft()
const tpart = (p, n) => { for (const s of p.parts) if (s[n]) return s[n] }
const bis = (fn, lo, hi, t) => { for (let i = 0; i < 30; i++) { const mm = (lo + hi) / 2; if (fn(mm) < t) lo = mm; else hi = mm } return (lo + hi) / 2 }
const bz = (a, b, c, d, t) => { const u = 1 - t; return [u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x, u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y] }
function tsample(path, n = 40) {
  const out = []; let cur
  for (const op of path.ops) {
    if (op.type === 'move' || op.type === 'line') { cur = op.to; out.push([cur.x, cur.y]) }
    else if (op.type === 'curve') { for (let i = 1; i <= n; i++) out.push(bz(cur, op.cp1, op.cp2, op.to, i / n)); cur = op.to }
  }
  return out
}
const solved = new Map()
/** 같은 가슴단면·총장·어깨로 Teagan을 그린다(가슴은 몸 치수 역산). 결과는 치수별 캐시 */
export function teaganPattern({ chestHalf = 520, length = 710, shoulder = 470 } = {}) {
  const key = `${chestHalf}|${length}|${shoulder}`
  if (solved.has(key)) return solved.get(key)
  const chestOf = (c) => { const p = tdraft({}, { chest: c }); const f = tpart(p, 'teagan.front').points, b = tpart(p, 'teagan.back').points; return Math.abs(f.armhole.x - f.cbChest.x) + Math.abs(b.armhole.x - b.cbChest.x) }
  const chest = bis(chestOf, 600, 1600, chestHalf)
  const meas = { chest, shoulderToShoulder: shoulder }
  // 총장은 옷 위 목옆점에서 밑단까지로 맞춘다(기존 비교는 Brian hps 선 기준이었다)
  const lenOf = (x) => { const p = tdraft({ lengthBonus: x }, meas); const b = tpart(p, 'teagan.back').points, f = tpart(p, 'teagan.front').points; return b.cbHem.y - f.neck.y }
  const opts = { lengthBonus: bis(lenOf, -0.5, 1.5, length) }
  const pat = new Teagan({ measurements: { ...base, ...meas }, options: opts, sa: 0, complete: false }).draft()
  const res = { pat, meas, opts }
  solved.set(key, res)
  return res
}

/**
 * pt-tee 조각과 Teagan을 옷 위 목옆점 기준으로 겹친 최대 거리(mm).
 * @param draftFn (input) => garment  — 같은 치수(진동 깊이·넥은 Teagan 값)로 pt-tee를 다시 그리는 함수
 */
export function teaganCompare(input, draftFn) {
  const m = input
  const { pat } = teaganPattern({ chestHalf: m.chestHalfCm * 10, length: m.lengthCm * 10, shoulder: (m.shoulderCm ?? 47) * 10 })
  const tf = tpart(pat, 'teagan.front').points, tb = tpart(pat, 'teagan.back').points
  const oy = tf.neck.y
  // Teagan 넥은 스쿱이라 넥 치수는 Teagan 값을 그대로 넣고(비교는 정보만), 진동 깊이도 Teagan 값으로 맞춘 뒤 곡선 모양만 비교한다
  const b = (m.neckbandHeightCm ?? 2) * 10 // pt-tee 넥 입력은 완성 끝 → 솔기 = 입력 + 밴드. Teagan 솔기와 같게 역산해서 넣는다
  const aligned = { ...m, lengthCm: (tb.cbHem.y - oy) / 10, armholeDepthCm: (tb.armhole.y - oy) / 10,
    neckWidthCm: (2 * tf.neck.x - 2 * b) / 10, frontNeckDepthCm: (tf.cfNeck.y - oy - b) / 10, backNeckDepthCm: Math.max(0.5, (tb.cbNeck.y - oy) / 10) }
  const mine = draftFn(aligned)
  const res = {}
  for (const w of ['front', 'back']) {
    const T = tpart(pat, `teagan.${w}`)
    const tp = tsample(T.paths.seam).map((q) => [Math.abs(q[0] - T.points.cbHps.x), q[1] - oy])
    const pc = mine.pieces.find((p) => p.id === w)
    for (const s of sampleEdges(pc, 2)) {
      const nm = s.edge.id.split('.')[1]
      if (!/R$/.test(nm) && nm !== 'hem') continue
      const ds = s.pts.filter((p) => p[0] >= 0).map((p) => distToPolyline(p, tp))
      if (ds.length) res[`${w}.${nm}`] = { max: r1(Math.max(...ds)), mean: r1(ds.reduce((a, b) => a + b, 0) / ds.length) }
    }
  }
  const slopeT = (Math.atan2(tf.shoulder.y - tf.neck.y, tf.shoulder.x - tf.neck.x) * 180) / Math.PI
  const sl = tpart(pat, 'teagan.sleeve').points
  return {
    datum: 'neck(옷 위 목옆점)', datumOffsetMm: r1(tf.neck.y - tf.hps.y),
    teagan: { shoulderSlopeDeg: r1(slopeT), armholeDepthFromNeckMm: r1(tb.armhole.y - oy), lengthFromNeckMm: r1(tb.cbHem.y - oy), neckWidthMm: r1(2 * tf.neck.x),
      frontNeckDepthMm: r1(tf.cfNeck.y - oy), capHeightMm: r1(-sl.sleeveTip.y), sleeveWidthMm: r1(2 * sl.bicepsRight.x), shoulderDropMm: r1(tf.shoulder.y - tf.neck.y) },
    mine: { shoulderSlopeDeg: r1(mine.derived.shoulderSlopeDeg), capHeightMm: r1(mine.derived.capHeightMm), armholeDepthMm: r1(mine.derived.armholeDepthMm) },
    dist: res,
    part: (k) => Math.max(...Object.entries(res).filter(([n]) => n.split('.')[1].startsWith(k)).map(([, v]) => v.max)),
  }
}
