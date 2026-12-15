// 제도 공통 기하: 점 위치는 치수에서 바로 정한다(역산 없음). 곡선은 기준점 + 3차 베지어.
import { armholeDepth } from './options.mjs'

export const rad = (d) => (d * Math.PI) / 180
export const bez = (p0, p1, p2, p3, t) => {
  const u = 1 - t
  return [u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
    u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]
}
export const bezLen = (p0, p1, p2, p3, n = 40) => {
  let L = 0, prev = p0
  for (let i = 1; i <= n; i++) { const q = bez(p0, p1, p2, p3, i / n); L += Math.hypot(q[0] - prev[0], q[1] - prev[1]); prev = q }
  return L
}
const cache = new Map()
export const clearFrameCache = () => cache.clear()

/** 한 번의 제도에 필요한 기준점·곡선 제어점. 측정값 객체가 같으면 재사용한다 */
export function frame(m) {
  const key = JSON.stringify(m)
  if (cache.has(key)) return cache.get(key)
  const f = build(m)
  if (cache.size > 200) cache.clear()
  cache.set(key, f)
  return f
}

// 어깨 경사 기본(엔진 v2): 11° → 14° → 16°(사용자 결정 11/26: 낙차가 QVC 1.5~2″ = 38~51mm 하한 안. Teagan 13°보다 가파름). 드롭이 클수록 완만하게(02 리서치)
export const SLOPE_BASE_DEG = 16
// 진동 곡선 겨드랑이 쪽 손잡이 배율(1 = 엔진 v1). 짧을수록 진동 아래가 덜 파인다
// top: 어깨끝 쪽 손잡이(진동 깊이 대비, 앞·뒤), underScale: 겨드랑이 쪽 손잡이 배율(앞·뒤).
// 사용자 결정 11/26: 앞품(HPS 5″ 아래)을 실물 QVC(16.5″ = 419mm ± 6)에 맞춘다 → 앞 진동 위쪽을 더 판다(앞 0.42 → 0.8, 아래 ×1.5).
// 뒤는 0.378 → 0.45, 아래 ×0.8(진동 둘레를 줄여 소매산을 Teagan 근처로). Teagan 진동 대조는 정보로만 남김(로그 참고)
export const ARM_SHAPE = { under: 0.8, across: 0.787, backMinusFront: 12.7, tipMin: 2, tipMax: { front: 4, back: 0.5 }, tipExtra: 0.5, c1: 0.45, c2: 0.2, lowK: 0.55, lowH: 0.69 }
// 이번 작업 직전(TD 근거 수정 전)의 한 곡선 값. 드롭 숄더·오버핏은 이 값 그대로라 기존 시뮬·저장 버전 모양이 변하지 않는다
const LEGACY_TOP = { front: 0.8, back: 0.45 }, LEGACY_UNDER = { front: 1.5, back: 0.8 }
/** 3차 베지어를 t에서 둘로 나눈다(드 카스텔조) */
function splitCubic([a, b, c, d], t) {
  const L = (p, q) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
  const ab = L(a, b), bc = L(b, c), cd = L(c, d), abc = L(ab, bc), bcd = L(bc, cd), m = L(abc, bcd)
  return [[a, ab, abc, m], [m, bcd, cd, d]]
}
const clampDeg = (v, lo, hi) => Math.max(rad(lo), Math.min(rad(hi), v))

/**
 * 트루잉: 옆선 끝 모서리 H(중심 쪽 밑단 높이 yc)에서 밑단을 옆선에 직각으로 시작해 r 안에서 수평으로 눕힌다.
 * 꿰맨 뒤 앞+뒤(또는 소매 앞+뒤) 모서리 각 합이 180°가 되게 한다(G4). 옆선이 곧으면(φ≈0) 직선 그대로.
 * @param top 옆선 위 끝 [x,y], xh 모서리 x(>0), yc 중심 쪽 밑단 y, r 곡선 구간 폭
 * @returns { phi, H:[x,y] 모서리, curve:[H,P1,P2,Q] | null }
 */
export function trueHem(top, xh, yc, r) {
  const phi0 = Math.atan2(top[0] - xh, Math.max(5, yc - top[1]))   // 옆선이 안으로 기운 각(+: 좁아짐)
  if (Math.abs(phi0) < rad(0.3)) return { phi: 0, H: [xh, yc], curve: null }
  const delta = r * Math.tan(phi0 / 2)
  const H = [xh, yc + delta]
  const dx = H[0] - top[0], dy = H[1] - top[1], l = Math.hypot(dx, dy) || 1
  const t = [-dy / l, dx / l]                                      // 옆선에 직각, 중심 쪽
  const phi = Math.atan2(-t[1], -t[0])
  const h1 = Math.min(0.55 * r, Math.abs(delta) / Math.max(Math.abs(Math.sin(phi)), 1e-6))
  const Q = [xh - r, yc]
  return { phi, H, curve: [H, [H[0] + t[0] * h1, H[1] + t[1] * h1], [Q[0] + 0.45 * r, yc], Q] }
}

function build(m) {
  const b = m.neckbandHeight
  const hwN = m.neckWidth / 2 + b                 // 목옆점 x = 넥 솔기(완성 끝 너비/2 + 밴드)
  const xs = m.shoulder / 2                      // 어깨끝점 x
  const drop = (m.shoulder - m.bodyShoulder) / 2 // 기준 몸(designer-m) 대비 드롭량
  const slope = m.shoulderSlope != null ? m.shoulderSlope // PC1 12/13: 어깨 경사를 직접 준 경우(사진 카피)
    : Math.max(4, Math.min(SLOPE_BASE_DEG, SLOPE_BASE_DEG - 0.08 * Math.max(0, drop - 10))) // 드롭이 클수록 어깨선이 완만
  const ys = Math.max(8, (xs - hwN) * Math.tan(rad(slope)))                    // 어깨끝점 y (목옆점 0)
  const yA = m.armholeDepth ?? armholeDepth(m.chestHalf, m.shoulder)  // 겨드랑이 y
  const diff = m.frontBackDiff
  const side = {
    front: { xc: m.chestHalf / 2 - diff / 2, xh: m.hemHalf / 2 - diff / 2 },
    back: { xc: m.chestHalf / 2 + diff / 2, xh: m.hemHalf / 2 + diff / 2 },
  }
  for (const w of ['front', 'back']) side[w].hem = trueHem([side[w].xc, yA], side[w].xh, m.length, Math.min(80, 0.4 * side[w].xh))
  // PC1 12/13 허리 있는 옆선(선택 입력 waistHalf): 겨드랑이 A → 허리 W → 밑단 H 두 곡선. A·W·H에서 접선이 세로라 꺾임이 없고(G4 겨드랑이·밑단 모서리 90°),
  // 밑단은 트루잉 없이 수평 직선(옆선 끝이 세로 = 이미 직각). 허리 입력이 없으면 이 블록은 돌지 않는다
  if (m.waistHalf != null) for (const w of ['front', 'back']) {
    const sd = side[w], xw = m.waistHalf / 2 + (w === 'front' ? -diff / 2 : diff / 2), yW = m.waistPos
    const A = [sd.xc, yA], W = [xw, yW], H = [sd.xh, m.length], k = 0.5
    sd.hem = { phi: 0, H, curve: null }
    sd.phiA = 0
    sd.waist = { W, segs: [[A, [A[0], yA + k * (yW - yA)], [xw, yW - k * (yW - yA)], W], [W, [xw, yW + k * (m.length - yW)], [H[0], m.length - k * (m.length - yW)], H]] }
  }
  // PC1 12/13 둥근 밑단(선택 입력 hemCurve): 옆선 끝을 c만큼 올리고, 끝에서는 옆선에 직각으로 나가(모서리 90° 유지) 가운데 수평 구간으로 내려오는 곡선. 없으면 이 블록은 돌지 않는다
  if (m.hemCurve != null) for (const w of ['front', 'back']) {
    const sd = side[w], H = [sd.xh, m.length - m.hemCurve], r = 0.7 * sd.xh, Q = [sd.xh - r, m.length]
    const top = sd.waist ? [sd.xh, H[1] - 10] : [sd.xc, yA], dx = H[0] - top[0], dy = H[1] - top[1], l = Math.hypot(dx, dy) || 1, t = [-dy / l, dx / l]
    sd.hem = { phi: Math.atan2(-t[1], -t[0]), H, curve: [H, [H[0] + t[0] * 0.4 * r, H[1] + t[1] * 0.4 * r], [Q[0] + 0.45 * r, m.length], Q] }
    if (sd.waist) { const W = sd.waist.W, k = 0.5; sd.waist.segs[1] = [W, [W[0], W[1] + k * (H[1] - W[1])], [H[0], H[1] - k * (H[1] - W[1])], H] }
  }
  const th = rad(slope)
  const armOf = (under) => {
    const arm = {}
    const hf0 = ARM_SHAPE.across * m.chestHalf / 2 - diff / 2 // 앞품(HPS 5″ 아래) 목표의 반폭: 가슴단면 비례(QVC 3종 0.767~0.805의 가운데 0.787 → M에서 409mm)
    // 앞·뒤 모두 5″ 목표폭에 닿을 수 있을 때만 새 두 곡선: 어깨끝 접선 예산에 막히거나(큰 가슴·드롭 숄더) 가슴선 안쪽 최소폭점이 없으면 옛 한 곡선으로 둘 다 그린다
    const legacyAll = ['front', 'back'].some((w) => {
      const ym0 = Math.min(127, ys + 0.62 * (yA - ys)), A0 = side[w].xc
      const want = Math.max(0.55 * A0, Math.min(xs - 8, w === 'front' ? hf0 : hf0 + ARM_SHAPE.backMinusFront / 2 + diff))
      return xs - (ym0 - ys) * Math.tan(th + rad(ARM_SHAPE.tipMax[w] - ARM_SHAPE.tipExtra)) > want + 3 || want > A0 - 12
    })
    for (const w of ['front', 'back']) {
      const S = [xs, ys], A = [side[w].xc, yA]
      // 진동 곡선 = 두 개: S → M(HPS 5″ 높이, 수직 접선 = 가장 안쪽) → A. 폭(앞품)은 M 한 점으로 정하고 뒤품 = 앞품 + 12.7mm(QVC 3종 일치)
      const ym = Math.min(127, ys + 0.62 * (yA - ys))
      let xM = Math.max(0.55 * A[0], Math.min(xs - 8, w === 'front' ? hf0 : hf0 + ARM_SHAPE.backMinusFront / 2 + diff))
      // 어깨끝 접선 예산(앞+뒤 합 ±5° 안): 접선을 th + tipMax까지만 더 눕히므로, 그보다 더 안쪽 M은 허용하지 않는다(큰 가슴·드롭 숄더에서는 앞품이 비례보다 넓어진다)
      xM = Math.max(xM, xs - (ym - ys) * Math.tan(th + rad(ARM_SHAPE.tipMax[w] - ARM_SHAPE.tipExtra)))
      if (legacyAll) { // 어깨끝이 가슴선 밖으로 크게 나온 드롭 숄더: 안쪽으로 파인 부분(5″ 최소폭점)이 없다 → 옛 한 곡선(어깨선 수직 접선)
        const Dv = yA - ys, k = w === 'front' ? 1 : 0.9, t1 = LEGACY_TOP[w] * Dv
        const H0 = side[w].hem.H, ph = side[w].phiA ?? clampDeg(Math.atan2(A[0] - H0[0], H0[1] - A[1]), -6, 30)
        const L2 = ((0.2 * Dv + 0.5 * Math.abs(A[0] - S[0])) * k + 6) * under * LEGACY_UNDER[w]
        const P1 = [S[0] - Math.sin(th) * t1, S[1] + Math.cos(th) * t1], P2 = [A[0] - Math.cos(ph) * L2, A[1] - Math.sin(ph) * L2]
        arm[w] = { p: [S, P1, P2, A], segs: splitCubic([S, P1, P2, A], 0.5), M: null, tipDeg: slope, len: bezLen(S, P1, P2, A), phi: ph, under, legacy: true }
        continue
      }
      const M = [xM, ym]
      // 어깨끝 접선: 어깨선에 직각(= th)이 기본. M까지의 현보다 더 눕혀야 도달하므로 현 각 + 여유로 정하되 G4 어깨끝 꺾임 예산(앞+뒤 합 ±5°)을 쓴다
      const chord = Math.atan2(xs - xM, ym - ys)
      const tau = Math.max(th - rad(ARM_SHAPE.tipMin), Math.min(th + rad(ARM_SHAPE.tipMax[w]), chord + rad(ARM_SHAPE.tipExtra)))
      const SM = Math.hypot(xs - xM, ym - ys)
      const t1 = Math.min(ARM_SHAPE.c1 * SM, Math.max(1, (xs - xM - 0.3) / Math.max(Math.sin(tau), 1e-6)))
      const P1 = [S[0] - Math.sin(tau) * t1, S[1] + Math.cos(tau) * t1]
      const P2 = [xM, ym - ARM_SHAPE.c2 * SM]
      // 겨드랑이 접근각 φ: 옆선에 직각(옆선이 곧으면 수평 = Brian armholeCp2, S1). 엔진 v1은 10° 고정이라 꿰맨 뒤 21° 꺾였다
      const H = side[w].hem.H
      const phi = side[w].phiA ?? clampDeg(Math.atan2(A[0] - H[0], H[1] - A[1]), -6, 30)
      const Q1 = [xM, ym + ARM_SHAPE.lowK * (yA - ym)]
      const L2 = ARM_SHAPE.lowH * (A[0] - xM) * (under / ARM_SHAPE.under) / Math.max(Math.cos(phi), 0.5)
      const Q2 = [A[0] - Math.cos(phi) * L2, A[1] - Math.sin(phi) * L2]
      const segs = [[S, P1, P2, M], [M, Q1, Q2, A]]
      arm[w] = { p: [S, P1, Q2, A], segs, M, tipDeg: (tau * 180) / Math.PI, len: bezLen(...segs[0]) + bezLen(...segs[1]), phi, under }
    }
    return arm
  }
  let arm = armOf(ARM_SHAPE.under)
  const neck = {}
  // 앞목은 완성 끝 + 밴드(밴드가 구멍 쪽 = 위로 눕는다), 뒷목은 업계 POM이 솔기 기준(QVC 'Back Neck Drop from HPS To Seam')이라 입력 그대로
  for (const [w, depth] of [['front', m.frontNeckDepth + b], ['back', m.backNeckDepth]]) {
    const N = [hwN, 0], C = [0, depth]
    // 목옆점에서 넥 곡선은 어깨선에 직각으로 내려온다 → 앞+뒤 각 합 180°(G4.neckShoulder). 엔진 v1은 거의 수직이라 경사 14°에서 18° 꺾였다
    const kN = (depth * (w === 'front' ? 0.62 : 0.55)) / Math.cos(th)
    const P1 = [hwN - kN * Math.sin(th), kN * Math.cos(th)]
    const P2 = [hwN * (w === 'front' ? 0.46 : 0.5), depth]
    // 중심(CF/CB)에서 목옆점 방향으로 그린다: C → N
    neck[w] = { p: [C, [P2[0], P2[1]], [P1[0], P1[1]], N], len: bezLen(C, P2, P1, N), seamDepth: depth }
  }
  let sleeve = sleeveFrame(m, arm)
  // 소매통이 진동에 비해 너무 넓어 소매산을 못 만들면 진동 아래 손잡이를 v1 값(1.0)으로 되돌려 진동을 길게 한다(옛 저장 버전 호환)
  if ((!sleeve.feasible || sleeve.h < 40) && ARM_SHAPE.under < 1) { const a1 = armOf(1), s1 = sleeveFrame(m, a1); if (s1.feasible && s1.h > sleeve.h) { arm = a1; sleeve = s1 } }
  return { hwN, xs, ys, yA, drop, slope, side, arm, neck, sleeve, neckbandHeight: b }
}

// 소매산: 윗점 T에서 양쪽 겨드랑이 모서리까지 S자 곡선 두 개. 전체 길이 = 진동둘레(앞+뒤) + 이즈
export const CAP_EASE = 5
// 소매산 곡선 손잡이(반폭 대비). 길수록 곡선이 불룩해져 같은 길이에서 소매산이 낮아진다
export const CAP_SHAPE = { top: 0.7, under: 0.55 } // 엔진 v2: 0.5·0.42 → 0.7·0.55. 높이÷현(chord) 0.89 = Teagan 0.894(S2), ARM_SHAPE와 함께 표준 M 소매산 131mm(Teagan 135.5, 진동깊이−낙차 대비 0.58 vs Teagan 0.56)
/** 소매단 트루잉: 소매 옆선(겨드랑이 → 소매단 끝)에 직각인 소매단. r = 곡선 구간 폭 */
export function cuffGeom(hw, h, o, SL) {
  return trueHem([hw, h], o, SL, Math.min(60, 0.45 * o))
}
function capSide(hw, h, sign, xT, cuff) {
  // T(윗점) → 겨드랑이 모서리 C. sign: +1 오른쪽(+x), -1 왼쪽
  const T = [xT, 0], C = [sign * hw + xT * 0, h]
  const run = Math.abs(C[0] - T[0])
  // 겨드랑이 접선: 소매 옆선에 직각(앞+뒤 합 180°, G4.sleeveUnderarm). 소매단 정보가 없으면 엔진 v1 규칙
  const chord = Math.atan2(h, run)
  let beta = Math.min(rad(28), 0.7 * chord)
  // 단, 소매산이 아주 낮으면(넓은 소매통) v1 상한(0.7×현 각)을 넘지 않게 해서 소매산을 만들 수 있게 둔다(그때는 G4 경고로 보인다)
  if (cuff) { const g = cuffGeom(hw, h, cuff.o, cuff.SL); beta = Math.min(beta + rad(6), clampDeg(Math.atan2(hw - g.H[0], Math.max(5, g.H[1] - h)), 0, 35)) }
  const P1 = [T[0] + sign * CAP_SHAPE.top * run, 0]
  const L2 = CAP_SHAPE.under * run
  const P2 = [C[0] - sign * Math.cos(beta) * L2, C[1] - Math.sin(beta) * L2]
  return [T, P1, P2, C]
}
export function capCurvesC(W, h, xT, cuff) {
  const hw = W / 2
  return { R: capSide(hw, h, +1, xT, cuff), L: capSide(hw, h, -1, xT, cuff) }
}
const capLenC = (W, h, xT, cuff) => { const c = capCurves(W, h, xT, cuff); return bezLen(...c.R) + bezLen(...c.L) }

function sleeveFrame(m, arm) {
  const W = 2 * m.bicepsHalf
  const cuff = { o: m.sleeveOpeningHalf, SL: m.sleeveLength }
  const capLen = (W_, h_, x_) => capLenC(W_, h_, x_, cuff)
  const capCurves = (W_, h_, x_) => capCurvesC(W_, h_, x_, cuff)
  const target = arm.front.len + arm.back.len + CAP_EASE
  // 앞·뒤 진동 길이가 다르면 소매산 윗점을 그쪽으로 옮겨 두 쪽 길이를 맞춘다
  let shift = 0
  // 소매산 높이 h: 곡선 길이가 목표가 되는 h를 고정 횟수 할선법으로 찾는다 (소매산 곡선 1개만 다루는 작은 계산)
  let h0 = Math.max(10, W * 0.1), h1 = Math.max(60, W * 0.3)
  let f0 = capLen(W, h0, shift) - target, f1 = capLen(W, h1, shift) - target
  for (let i = 0; i < 8 && Math.abs(f1) > 0.05; i++) {
    const h2 = h1 - f1 * (h1 - h0) / (f1 - f0 || 1)
    h0 = h1; f0 = f1; h1 = Math.max(1, Math.min(h2, W * 2)); f1 = capLen(W, h1, shift) - target
  }
  const feasible = Math.abs(f1) < 1
  let h = h1
  // 앞뒤 길이 차: 윗점을 옮겨 각 쪽 길이를 진동 길이 + 이즈/2에 맞춘다 (한 번 보정)
  if (Math.abs(arm.front.len - arm.back.len) > 1.5) {
    for (let it = 0; it < 3; it++) {
      const c = capCurves(W, h, shift)
      const lenL = bezLen(...c.L) // L = 앞쪽(−x), R = 뒤쪽(+x)
      const err = lenL - (arm.front.len + CAP_EASE / 2)
      shift -= err * 0.9
      // 총길이를 다시 맞춘다
      let a = h * 0.9, b = h * 1.1, fa = capLen(W, a, shift) - target, fb = capLen(W, b, shift) - target
      for (let i = 0; i < 6 && Math.abs(fb) > 0.05; i++) { const c2 = b - fb * (b - a) / (fb - fa || 1); a = b; fa = fb; b = Math.max(1, c2); fb = capLen(W, b, shift) - target }
      h = b
    }
  }
  return { W, h, xT: shift, target, feasible, curves: capCurves(W, h, shift), cuff: cuffGeom(W / 2, h, cuff.o, cuff.SL) }
}

export const capCurves = capCurvesC
