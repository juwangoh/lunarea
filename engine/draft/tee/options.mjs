// 입력(cm) → 엔진 내부 치수(mm). 모르는 칸은 표준 레귤러 크루넥 M(test/samples/standard-crew-tee.json)을 기준으로 채운다.
// 가슴·어깨·소매통을 키우면 진동 깊이가 바뀌므로, 안 넣은 소매통·소매단·어깨는 같은 비율로 따라간다(M에서는 샘플 값과 같다).
import { sizeLabelOf, SIZE_STEP, BODY_SHOULDER_STEP_MM } from '../sizes.mjs' // 12/11 N1: 사이즈 표시가 있으면 기준 몸 어깨가 그 사이즈를 따라감
export const BODY_SHOULDER_MM = 450 // 드롭량 계산의 기준 몸 = designer-m shoulderToShoulder (build-1126.md B1)

export const REQUIRED = ['chestHalfCm', 'lengthCm']
export const LIMITS = {
  chestHalfCm: [36, 90], lengthCm: [30, 110], shoulderCm: [28, 70], hemHalfCm: [30, 90],
  bicepsHalfCm: [10, 34], sleeveLengthCm: [4, 80], sleeveOpeningHalfCm: [6, 34],
  neckWidthCm: [10, 26], frontNeckDepthCm: [3, 16], backNeckDepthCm: [0.5, 8], neckbandHeightCm: [0.8, 6],
  frontBackDiffMm: [0, 20], seamAllowanceCm: [0, 2], armholeDepthCm: [14, 40],
  waistHalfCm: [30, 90], waistPosCm: [25, 70], shoulderSlopeDeg: [5, 25], hemCurveCm: [0.5, 12], // PC1 12/13 사진 카피: 선택 입력(없으면 옛 제도 그대로)
}
// PC1 12/13 사진 카피(선택 입력, 없으면 m에 키 자체가 없다 → 표준 경로 바이트 동일):
//  waistHalfCm = 허리단면(옆선이 가장 들어가거나 나온 곳의 폭), waistPosCm = 목옆점에서 그 높이까지(없으면 진동과 밑단 사이 45% 지점), shoulderSlopeDeg = 어깨선 경사(없으면 16° 규칙)
export const OPTIONAL = ['waistHalfCm', 'waistPosCm', 'shoulderSlopeDeg', 'hemCurveCm'] // hemCurveCm = 둥근 밑단: 옆선 끝이 밑단 가운데보다 올라간 높이

// 기준 M
export const STD = {
  chestHalfCm: 52, lengthCm: 71, shoulderCm: 47, hemHalfCm: 52, sleeveLengthCm: 20, bicepsHalfCm: 19.5,
  sleeveOpeningHalfCm: 16.5, neckWidthCm: 16.5, frontNeckDepthCm: 7.5, backNeckDepthCm: 1.6, neckbandHeightCm: 1.5, // 넥밴드 1.5 = P&C Collar Height(S9, 사용자 결정 11/26). 뒷목 2([가정]) → 1.6(솔기, P&C 1·QVC 1.9 사이): 완성 끝 31mm가 QVC 끝 25.4 ± 6 안, 1.5 이하는 시뮬 오버핏 여 넥밴드 신장 107%로 허용 초과
  frontBackDiffMm: 0, seamAllowanceCm: 1,
}

// 넥 입력 정의(엔진 v2, 2026-11-26): 넥 너비·앞목 깊이는 **완성 끝(open, 밴드 안쪽 끝↔끝)** 기준 = 업계 POM(S9 'width/depth open', S8 'Edge-Edge').
// 솔기선은 거기서 역산한다: 솔기 너비 = open + 2×밴드, 앞목 솔기 깊이 = open + 밴드(geometry.mjs).
// 뒷목 깊이는 업계 POM이 솔기 기준(S8 'Back Neck Drop from HPS To Seam')이라 그대로 솔기로 쓴다(밴드가 뒤에서는 구멍 쪽 = 아래로 눕기 때문에 끝 = 솔기 + 밴드). 상태에 저장된 옛 값도 open으로 읽는다(docs/build-1126-log.md 엔진 v2 절).
export const NECK_DEF = 'open'

// 진동 깊이(목옆점 솔기 높이 → 겨드랑이). 기준 M 260mm = designer-m 겨드랑이 250 + 10(Teagan S2 +10, Brian S1 +21).
// 가슴이 넓을수록 조금 깊고, 드롭 숄더(기준 몸 어깨 + 10mm 초과분)만큼 깊어진다. 몸이 바뀌어도 패턴은 그대로(검증 B1이 몸 기준을 따로 본다)
export const ARMHOLE_BASE_MM = 260
export function armholeDepth(chestHalf, shoulder) {
  const drop = Math.max(0, (shoulder - BODY_SHOULDER_MM) / 2 - 10)
  return ARMHOLE_BASE_MM + 0.1 * (chestHalf - 520) + 0.5 * drop
}

/** 입력(cm) → { m: mm 치수, given: 입력한 키 목록, errors } */
export function normalize(input = {}) {
  const errors = []
  const given = []
  const v = {}
  for (const k of [...Object.keys(STD), 'armholeDepthCm', ...OPTIONAL]) {
    if (input[k] != null && input[k] !== '') {
      const n = Number(input[k])
      if (!Number.isFinite(n)) { errors.push(`${k}: 숫자가 아닙니다`); continue }
      v[k] = n; given.push(k)
    }
  }
  for (const k of REQUIRED) if (v[k] == null) errors.push(`${k === 'chestHalfCm' ? '가슴단면' : '총장'}은 꼭 필요합니다`)
  for (const [k, [lo, hi]] of Object.entries(LIMITS)) if (v[k] != null && (v[k] < lo || v[k] > hi)) errors.push(`${k}: ${lo}~${hi} 범위 밖입니다 (${v[k]})`)
  const mm = (k, fb) => Math.round((v[k] ?? fb) * 10 * 100) / 100
  const chestHalf = mm('chestHalfCm', STD.chestHalfCm)
  const shoulder = v.shoulderCm != null ? v.shoulderCm * 10 : 470 + 0.5 * (chestHalf - 520)
  const yA = v.armholeDepthCm != null ? v.armholeDepthCm * 10 : armholeDepth(chestHalf, shoulder)
  const biceps = v.bicepsHalfCm != null ? v.bicepsHalfCm * 10 : 195 + 0.8 * (yA - ARMHOLE_BASE_MM)
  const m = {
    chestHalf, length: mm('lengthCm', STD.lengthCm), shoulder,
    hemHalf: v.hemHalfCm != null ? v.hemHalfCm * 10 : chestHalf,
    bicepsHalf: biceps,
    sleeveLength: mm('sleeveLengthCm', STD.sleeveLengthCm),
    sleeveOpeningHalf: v.sleeveOpeningHalfCm != null ? v.sleeveOpeningHalfCm * 10 : biceps * (165 / 195),
    neckWidth: mm('neckWidthCm', STD.neckWidthCm), frontNeckDepth: mm('frontNeckDepthCm', STD.frontNeckDepthCm),
    backNeckDepth: mm('backNeckDepthCm', STD.backNeckDepthCm), neckbandHeight: mm('neckbandHeightCm', STD.neckbandHeightCm),
    frontBackDiff: v.frontBackDiffMm ?? STD.frontBackDiffMm,
    seamAllowance: mm('seamAllowanceCm', STD.seamAllowanceCm),
    bodyShoulder: BODY_SHOULDER_MM + (sizeLabelOf(input) ? SIZE_STEP[input.sizeLabel] * BODY_SHOULDER_STEP_MM : 0), armholeDepth: yA, // 사이즈 표시 없으면 예전 값 그대로
    // 립 최대 신축(%)을 알면(ribStretchPct, 실물 10cm 시험) 넥밴드 비율을 계산, 모르면 0.80
    neckbandRatio: Math.max(0.7, Math.min(0.9, 1 - 0.2 * ((Number(input.ribStretchPct) || 100) / 100))),
  }
  if (v.waistHalfCm != null) {
    m.waistHalf = v.waistHalfCm * 10
    m.waistPos = v.waistPosCm != null ? v.waistPosCm * 10 : Math.round((yA + 0.45 * (m.length - yA)) * 100) / 100
    if (m.waistPos < yA + 40 || m.waistPos > m.length - 40) errors.push(`waistPosCm: 허리 위치는 겨드랑이 4cm 아래 ~ 밑단 4cm 위 사이여야 합니다 (${(m.waistPos / 10).toFixed(1)})`)
  }
  if (v.shoulderSlopeDeg != null) m.shoulderSlope = v.shoulderSlopeDeg
  if (v.hemCurveCm != null) m.hemCurve = v.hemCurveCm * 10
  return { m, given, errors }
}
