// 앞판·뒤판 공통 제도. 중심선(골선) x=0, 목옆점 높이 y=0, 아래가 +y, 완성선 기준(mm).
import { frame } from './geometry.mjs'

const mir = (p) => [-p[0], p[1]]
const NAMES = {
  front: { neck: 'neck', depthKey: 'frontNeckDepth' }, back: { neck: 'neck', depthKey: 'backNeckDepth' },
}

export function makeBodyPart(which) {
  return {
    name: `pt-tee.${which}`,
    measurements: ['chestHalf', 'length', 'shoulder', 'hemHalf', 'bicepsHalf', 'sleeveLength', 'sleeveOpeningHalf',
      'neckWidth', 'frontNeckDepth', 'backNeckDepth', 'neckbandHeight', 'frontBackDiff', 'seamAllowance', 'bodyShoulder', 'armholeDepth', 'neckbandRatio'],
    optionalMeasurements: ['waistHalf', 'waistPos', 'shoulderSlope', 'hemCurve'],
    draft: ({ Point, Path, points, paths, measurements, part }) => {
      const m = measurements
      const F = frame(m)
      const sd = F.side[which]
      const neck = F.neck[which]            // C → N (중심 → 목옆점)
      const arm = F.arm[which].segs         // [[S→M],[M→A]] (어깨끝 → 5″ 높이 최소폭점 → 겨드랑이)
      const P = (a) => new Point(a[0], a[1])
      const N = [F.hwN, 0], S = [F.xs, F.ys], A = [sd.xc, F.yA], H = sd.hem.H, C0 = [0, m.length]
      points.cfNeck = P(neck.p[0]); points.neckSide = P(N); points.shoulderTip = P(S)
      points.underarm = P(A); points.hemSide = P(H); points.cfHem = P(C0)
      // 시계 방향 한 바퀴: CF목 → 오른쪽 목 → 어깨 → 진동 → 옆선 → 밑단 → 왼쪽 옆선 → 진동 → 어깨 → 목 → CF목
      const nr = neck.p
      paths.neckR = new Path().move(P(nr[0])).curve(P(nr[1]), P(nr[2]), P(nr[3]))
      paths.shoulderR = new Path().move(P(N)).line(P(S))
      paths.armholeR = new Path().move(P(arm[0][0])).curve(P(arm[0][1]), P(arm[0][2]), P(arm[0][3])).curve(P(arm[1][1]), P(arm[1][2]), P(arm[1][3]))
      const ws = sd.waist?.segs // PC1 12/13: 허리 있는 옆선(없으면 직선 그대로)
      paths.sideR = ws ? new Path().move(P(A)).curve(P(ws[0][1]), P(ws[0][2]), P(ws[0][3])).curve(P(ws[1][1]), P(ws[1][2]), P(ws[1][3])) : new Path().move(P(A)).line(P(H))
      // 밑단: 옆선이 기울면 끝을 옆선에 직각으로 두고 가운데는 수평(트루잉, geometry.mjs trueHem). 곧으면 직선
      const hc = sd.hem.curve
      paths.hem = hc
        ? new Path().move(P(H)).curve(P(hc[1]), P(hc[2]), P(hc[3])).line(P(mir(hc[3]))).curve(P(mir(hc[2])), P(mir(hc[1])), P(mir(H)))
        : new Path().move(P(H)).line(P(mir(H)))
      paths.sideL = ws ? new Path().move(P(mir(H))).curve(P(mir(ws[1][2])), P(mir(ws[1][1])), P(mir(ws[1][0]))).curve(P(mir(ws[0][2])), P(mir(ws[0][1])), P(mir(A))) : new Path().move(P(mir(H))).line(P(mir(A)))
      paths.armholeL = new Path().move(P(mir(arm[1][3]))).curve(P(mir(arm[1][2])), P(mir(arm[1][1])), P(mir(arm[1][0]))).curve(P(mir(arm[0][2])), P(mir(arm[0][1])), P(mir(arm[0][0])))
      paths.shoulderL = new Path().move(P(mir(S))).line(P(mir(N)))
      paths.neckL = new Path().move(P(mir(nr[3]))).curve(P(mir(nr[2])), P(mir(nr[1])), P(mir(nr[0])))
      return part
    },
  }
}
export const front = makeBodyPart('front')
export const back = makeBodyPart('back')
