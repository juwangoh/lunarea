import { frame } from './geometry.mjs'

// 소매(오른팔 기준 한 장, 왼팔은 거울). 윗점 T=(xT,0), 아래가 +y. 앞쪽 = −x, 뒤쪽 = +x.
export const sleeve = {
  name: 'pt-tee.sleeve',
  measurements: ['chestHalf', 'length', 'shoulder', 'hemHalf', 'bicepsHalf', 'sleeveLength', 'sleeveOpeningHalf',
    'neckWidth', 'frontNeckDepth', 'backNeckDepth', 'neckbandHeight', 'frontBackDiff', 'seamAllowance', 'bodyShoulder', 'armholeDepth', 'neckbandRatio'],
  draft: ({ Point, Path, points, paths, measurements, part }) => {
    const m = measurements
    const F = frame(m)
    const sl = F.sleeve
    const P = (a) => new Point(a[0], a[1])
    const hw = sl.W / 2
    const Cl = [-hw, sl.h], Cr = [hw, sl.h]
    const cg = sl.cuff                       // 소매단 트루잉(옆선에 직각인 끝, 가운데 수평)
    const Or = cg.H, Ol = [-cg.H[0], cg.H[1]]
    const mx = (q) => [-q[0], q[1]]
    const { L, R } = sl.curves // L: T→Cl (앞), R: T→Cr (뒤)
    points.top = P(L[0]); points.underarmFront = P(Cl); points.underarmBack = P(Cr)
    points.cuffFront = P(Ol); points.cuffBack = P(Or)
    // 시계 방향: T → 뒤쪽 소매산 → 뒤 옆선 → 소매단 → 앞 옆선(위로) → 앞쪽 소매산(위로)
    paths.capB = new Path().move(P(R[0])).curve(P(R[1]), P(R[2]), P(R[3]))
    paths.sideB = new Path().move(P(Cr)).line(P(Or))
    const cc = cg.curve
    paths.cuff = cc
      ? new Path().move(P(Or)).curve(P(cc[1]), P(cc[2]), P(cc[3])).line(P(mx(cc[3]))).curve(P(mx(cc[2])), P(mx(cc[1])), P(Ol))
      : new Path().move(P(Or)).line(P(Ol))
    paths.sideF = new Path().move(P(Ol)).line(P(Cl)) // 시계 방향으로 저장(소매단 → 겨드랑이)
    paths.capF = new Path().move(P(L[3])).curve(P(L[2]), P(L[1]), P(L[0])) // 겨드랑이 → 윗점
    return part
  },
}
