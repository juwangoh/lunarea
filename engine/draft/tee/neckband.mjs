import { frame } from './geometry.mjs'

// 넥밴드(립): 넥라인 솔기 둘레 × 비율, 높이 = 완성 높이 × 2 (반으로 접어 단다). 왼쪽 위가 원점.
// 비율(엔진 v2): 0.85 고정 → 립 최대 신축으로 계산, 기본 0.80(S4 Onyx 75%·Shelly 80%, S13 립 70~85%). 많이 늘어날수록 짧게
export const NECKBAND_RATIO = 0.8
export const RIB_STRETCH_DEFAULT = 100 // % [가정] — 10cm 당겨 보기(S4 Hugo)로 덮어쓴다
export const neckbandRatio = (stretchPct = RIB_STRETCH_DEFAULT) => Math.max(0.7, Math.min(0.9, 1 - 0.2 * (stretchPct / 100)))
export const neckband = {
  name: 'pt-tee.neckband',
  measurements: ['chestHalf', 'length', 'shoulder', 'hemHalf', 'bicepsHalf', 'sleeveLength', 'sleeveOpeningHalf',
    'neckWidth', 'frontNeckDepth', 'backNeckDepth', 'neckbandHeight', 'frontBackDiff', 'seamAllowance', 'bodyShoulder', 'armholeDepth', 'neckbandRatio'],
  draft: ({ Point, Path, points, paths, measurements, part }) => {
    const m = measurements
    const F = frame(m)
    const neckLen = 2 * (F.neck.front.len + F.neck.back.len)
    const L = neckLen * (m.neckbandRatio ?? NECKBAND_RATIO), Hh = m.neckbandHeight * 2
    const P = (x, y) => new Point(x, y)
    points.a = P(0, 0); points.b = P(L, 0); points.c = P(L, Hh); points.d = P(0, Hh)
    points.fold = P(0, Hh / 2); points.foldEnd = P(L, Hh / 2)
    paths.rawTop = new Path().move(points.a).line(points.b)
    paths.joinB = new Path().move(points.b).line(points.c)
    paths.rawBottom = new Path().move(points.c).line(points.d)
    paths.joinA = new Path().move(points.d).line(points.a)
    paths.foldLine = new Path().move(points.fold).line(points.foldEnd)
    return part
  },
}
