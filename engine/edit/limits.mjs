// ⑦ 편집 층 상수 한 곳(docs/master-engine-v2-1202.md 1절). 근거 없는 값은 [근거 없음]·[튜닝]으로 표시한다.
import { armSpec, makeSection, sectionPoint, landmarks } from '../body/build.mjs'

/** 수치 미분 간격(입력 단위). cm 입력 0.05 = 0.5mm (사양서 1절 Δ = 0.5mm) */
export const DERIV_STEP = 0.05
/** 뉴턴 반복 최대 횟수·허용 잔차(mm) — 사양서 1절 */
export const NEWTON_MAX = 4
export const RESIDUAL_MM = 0.5
/** 한계 이분 탐색: 점 이동 기준 이 거리 안으로 좁히면 멈춘다(mm) [튜닝] */
export const BISECT_MM = 0.25
export const BISECT_MAX = 14
/** 순차 점검 간격(점 이동 mm) [튜닝]: 0에서 목표까지 이 간격으로 검사해 중간 실패 구간을 건너뛰지 않는다. 이보다 좁은 구간은 놓칠 수 있다 */
export const SCAN_MM = 5
export const SCAN_CACHE = 6 // 같은 시작 상태·핸들의 점검 결과를 기억하는 수(끌기 미리보기가 같은 격자를 다시 쓴다)
/** 한계 확정 뒤 다시 확인해서 걸리면 처음 쪽으로 더 물러나는 최대 횟수(한 번에 남은 거리의 반) [튜닝] */
export const BACKOFF_MAX = 16
/** 입력 반올림(cm 소수 둘째 자리 = modify.applyChange와 같은 0.1mm) */
export const ROUND = 100

/**
 * 어깨에서 흘러내림 한계(사용자 결정 12/2 ②: 고정 40mm 상수를 버리고 몸 기준으로).
 * 공개 절차: 몸 어깨 반폭과 패턴의 중심→어깨 위치를 비교한다(Mellysews "slipping necklines": half shoulder measurement vs pattern CF-to-shoulder-point,
 *   https://mellysews.com/?p=19665 · Seamwork 넥라인 수정 수업 https://www.seamwork.com/classes/how-to-raise-lower-or-change-the-neckline-on-a-pattern/lessons/6 ·
 *   Twig and Tale https://www.twigandtale.com/blogs/twig-and-tale-blog/how-to-adjust-a-neckline-for-narrow-shoulders). 고정 수치는 공개 문헌에 없음(12/2 검색).
 * 계산:
 *   몸 어깨선 길이 L = 몸 어깨 반폭(shoulderToShoulder/2) − 몸 목밑 반폭
 *   목밑 반폭 = 목밑둘레를 가로/앞뒤 비 1.21 타원으로 본 가로 반지름 [유도: Ramanujan 둘레식, 비 1.21±0.058 = Huang 2016 n=500, research/phys-03.md]
 *   옷이 몸 어깨 위에 남기는 폭 = 몸 어깨 반폭 − 옷 넥 솔기 반폭(목옆점 x) ≥ SHOULDER_REST_RATIO × L 이어야 한다
 *   SHOULDER_REST_RATIO 0.3 [튜닝]: 교차 확인 — designer-m L 160mm × 0.3 = 48mm, designer-f 137 × 0.3 = 41mm ≈ 어깨 끝 둥근 호 반경 남 50·여 45mm
 *   (research/td-fix-01 어깨 끝 반경 45~55mm, 몸 모델이 쓰는 값). 어깨 끝 호 위는 평평하지 않아 옷 넥이 거기까지 나가면 걸칠 자리가 없다는 뜻.
 *   옷 넥 반폭은 평면 패턴 x를 몸 위 가로 위치로 본다 [유도: 목옆점은 어깨 경사 위에 놓여 수평 투영 차가 작음]
 */
export const NECK_BASE_RATIO = 1.21
export const SHOULDER_REST_RATIO = 0.3
export const SHOULDER_REST_BASIS = '몸 기준(어깨 반폭 − 목밑 반폭, Mellysews·Seamwork 비교 절차) · 목밑 비 1.21 Huang 2016 · 비율 0.3 [튜닝](≈ 어깨 끝 호 45~55mm, td-fix-01)'
/** 목밑둘레(mm) → 가로 반지름(mm): 타원 a/b = ratio, Ramanujan P ≈ π[3(a+b) − √((3a+b)(a+3b))] */
export function neckBaseHalfWidth(neckCirc, ratio = NECK_BASE_RATIO) {
  const k = 1 / ratio
  return neckCirc / (Math.PI * (3 * (1 + k) - Math.sqrt((3 + k) * (1 + 3 * k))))
}
/** 몸 → 어깨 걸침 한계. body.measurements.shoulderToShoulder·neck(mm) */
export function shoulderRestLimit(body) {
  const b = body?.measurements
  if (!b?.shoulderToShoulder || !b?.neck) return null
  const shoulderHalf = b.shoulderToShoulder / 2, neckHalf = neckBaseHalfWidth(b.neck), line = shoulderHalf - neckHalf
  const minRest = SHOULDER_REST_RATIO * line
  return { shoulderHalf, neckHalf, line, minRest, maxNeckHalf: shoulderHalf - minRest }
}
/**
 * 품목 handles.mjs가 쓰는 가드: 목옆점 점 함수(point(g) → [x,y]) 하나만 넘기면 된다.
 * check(g, body) → { value: 남는 폭, min, detail } | null(몸 없음)
 */
export function shoulderRestGuard(point, fix) {
  return {
    id: 'shoulderRest', name: '몸 어깨 위에 남는 옷 폭', basis: SHOULDER_REST_BASIS, reason: '어깨에서 흘러내림', fix,
    check(g, body) {
      const L = shoulderRestLimit(body)
      if (!L) return null
      const x = Math.abs(point(g)[0])
      return { value: L.shoulderHalf - x, min: L.minRest, detail: { neckSeamHalfMm: +x.toFixed(1), bodyShoulderHalfMm: L.shoulderHalf, bodyNeckHalfMm: +L.neckHalf.toFixed(1), bodyShoulderLineMm: +L.line.toFixed(1), maxNeckHalfMm: +L.maxNeckHalf.toFixed(1) } }
    },
  }
}

/**
 * 커프 ↔ 손목 가드(12/3 엔진 보강 A): 단추를 잠근 커프 둘레가 몸 손목 둘레보다 작으면 우븐 커프는 잠기지 않는다.
 * 근거: 기하(늘어나지 않는 고리는 지나는 단면 둘레보다 작을 수 없다). 여유 +20mm(B7, S17 [가정])는 여기서 쓰지 않는다 — 최소 0만.
 * 손목 값은 몸 프리셋(body-01 [유도])이라 몸이 바뀌면 한계도 바뀐다. 3D 확인: 12/3 배치 원인을 없앤 실험에서 17cm(= 손목)는 관통 0, 15cm는 관통이 남는다(build-1126-log '엔진 보강 A 1203').
 */
export function cuffWristGuard(cuffMm, fix) {
  return {
    id: 'cuffWrist', name: '커프 둘레 − 몸 손목 둘레', basis: '기하: 늘어나지 않는 닫힌 커프 ≥ 손목 둘레(몸 프리셋 wrist, body-01 [유도])', reason: '커프 단추가 잠기지 않음', fix,
    check(g, body) {
      const w = body?.measurements?.wrist, c = cuffMm(g)
      if (!w || !(c > 0)) return null
      return { value: c - w, min: 0, detail: { cuffMm: c, wristMm: w } }
    },
  }
}

// ---- 소매 끝·밑단 ↔ 몸 단면(12/4 사용자 승인) ----
// 근거: 기하 — 옷 구멍 둘레가 그 높이 몸 단면 둘레보다 작으면 늘어나야만 놓인다(사용자 결정: 작아지지 않게).
// 동작 여유 0: 공개 최소값이 없어 더하지 않는다. 원단 신축은 빼 주지 않는다(입은 뒤 늘어난 상태는 V2 신장이 봄).
// 몸 단면 = 몸 모델(body/build.mjs: 위팔·손목 둘레 사이 팔 형상, 가슴·허리·엉덩이 사이 몸통 형상) [유도]. 팔 자리 = 어깨끝에서 소매 길이만큼 + 드롭(옷 어깨 반폭 − 몸 어깨 반폭) [유도].
const shapeCache = new WeakMap()
function shapeOf(body) {
  if (!body?.measurements?.biceps || !body.measurements.wrist || !body.measurements.seat) return null
  if (!shapeCache.has(body)) {
    let S = null
    try { const arm = armSpec(body), sec = makeSection(body), L = landmarks(body), memo = new Map()
      const girth = (y0) => { const y = Math.max(L.crotchY, Math.min(L.armpitY, Math.round(y0))); if (!memo.has(y)) { const s = sec(y); let P = 0, p = sectionPoint(s, 0); for (let k = 1; k <= 180; k++) { const q = sectionPoint(s, (k / 180) * 2 * Math.PI); P += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q } memo.set(y, P) } return memo.get(y) }
      S = { arm, girth } } catch { S = null }
    shapeCache.set(body, S)
  }
  return shapeCache.get(body)
}
/** 어깨끝(옷)에서 along mm 내려간 자리의 팔 둘레 */
export function armGirthAt(body, along, shoulderHalf) {
  const S = shapeOf(body)
  if (!S) return null
  const s = S.arm.sSP + along + (shoulderHalf - S.arm.SH)
  return 2 * Math.PI * S.arm.radius(Math.max(0, Math.min(S.arm.wristS, s)))
}
/** 목옆점에서 down mm 아래 몸통 둘레(샅보다 아래는 샅 높이 단면) */
export const torsoGirthAt = (body, down) => shapeOf(body)?.girth(-down) ?? null
export function sleeveEndGuard(end, fix) {
  return { id: 'sleeveEnd', name: '소매 끝 둘레 − 그 자리 팔 둘레', basis: '기하 · 몸 팔 단면(body/build armSpec [유도]) · 동작 여유 0', reason: '소매 끝이 그 자리 팔보다 작아짐', say: (c) => `소매 끝 둘레 ${(c.detail.circMm / 10).toFixed(1)}cm가 그 자리 팔 둘레 ${(c.detail.armMm / 10).toFixed(1)}cm보다 작아져요`, fix,
    check(g, body) { const e = end(g), a = armGirthAt(body, e.along, e.shoulderHalf); return a == null ? null : { value: e.circ - a, min: 0, detail: { circMm: +e.circ.toFixed(1), armMm: +a.toFixed(1), alongMm: +e.along.toFixed(1) } } } }
}
export function hemBodyGuard(end, fix) {
  return { id: 'hemBody', name: '밑단 둘레 − 그 높이 몸 둘레', basis: '기하 · 몸통 단면(body/build makeSection [유도]) · 동작 여유 0', reason: '밑단이 그 높이 몸보다 작아짐', say: (c) => `밑단 둘레 ${(c.detail.circMm / 10).toFixed(1)}cm가 그 높이 몸 둘레 ${(c.detail.bodyMm / 10).toFixed(1)}cm보다 작아져요`, fix,
    check(g, body) { const e = end(g), b = torsoGirthAt(body, e.down); return b == null ? null : { value: e.circ - b, min: 0, detail: { circMm: +e.circ.toFixed(1), bodyMm: +b.toFixed(1), downMm: +e.down.toFixed(1) } } } }
}
