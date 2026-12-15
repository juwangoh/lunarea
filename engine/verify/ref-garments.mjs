// 기준 실물 값: 실물 티셔츠 대신 공개 스펙으로 만든 "M 사이즈 레귤러 크루넥" 대조표 (사용자 결정 2026-11-26).
// 값은 mm(평평하게 놓고 잰 완성 치수). 인치는 ×25.4, 둘레는 ÷2로 단면. 각 값에 출처 id(sources.mjs)와 원래 표기를 붙인다.
// QVC 3종은 2026-11-26 공개 페이지에서 직접 확인(A590715·A487649·A574225, 'MENS TEE', M 열).
// A-A-50013은 언더셔츠(쿼터 소매, 넣어 입는 긴 기장)라 총장은 비교에서 뺀다(note).
const IN = 25.4
const i = (v) => +(v * IN).toFixed(1)
const ih = (v) => +((v * IN) / 2).toFixed(1) // 둘레(인치) → 단면

export const REF_SPECS = [
  { id: 'pc-m', source: 'S9', name: 'P&C 레귤러 티 M', values: {
    chestHalf: { v: 520, raw: 'Half Chest 52' }, length: { v: 700, raw: 'Total Length 70' }, shoulder: { v: 450, raw: 'Shoulder Point 45' },
    hemHalf: { v: 515, raw: 'Half Bottom 51.5' }, armholeStraight: { v: 230, raw: 'Armhole Straight 23' }, bicepsHalf1in: { v: 180, raw: 'Muscle 18 (재는 위치 표기 없음 → 업계 관행 1″ 아래로 봄)' },
    sleeveOpeningHalf: { v: 160, raw: 'Sleeve opening 16' }, sleeveLength: { v: 190, raw: 'Sleeve Length 19' }, backNeckDepth: { v: 10, raw: 'Back Neck drop 1 (솔기 기준으로 봄)' },
    neckWidth: { v: 165, raw: 'Round neck width open 16.5' }, frontNeckDepth: { v: 75, raw: 'Round neck depth open 7.5' }, neckbandHeight: { v: 15, raw: 'Collar Height 1.5' },
  } },
  { id: 'qvc-a590715', source: 'S8', name: 'QVC A590715 MENS TEE M', values: {
    chestHalf: { v: ih(42), raw: 'Chest Circumference 1" Below Armhole 42"' }, length: { v: i(28.5), raw: 'Body Length from HPS to Hem 28.5"' },
    shoulder: { v: i(18.5), raw: 'Across Shoulder 18.5"' }, hemHalf: { v: ih(43), raw: 'Bottom Opening Circumference Relaxed 43"' },
    armholeStraight: { v: i(9.5), raw: 'Armhole Straight 9.5"' }, shoulderDrop: { v: i(2), raw: 'Shoulder Slope 2"' },
    sleeveOpeningHalf: { v: ih(13.5), raw: 'Short Sleeve Opening Circumference 13.5"' }, backNeckDepth: { v: i(1), raw: 'Back Neck Drop from HPS 1" (표기 없음 → 솔기로 봄)' },
    neckSeamWidth: { v: i(8), raw: 'Neck Width 8" (정의 표기 없음 — 같은 계열 A487649가 솔기↔솔기)' },
    acrossFront6: { v: i(17), raw: 'Across Front 6" Below HPS 17"' }, acrossBack6: { v: i(17.5), raw: 'Across Back 6" Below HPS 17.5"' },
  } },
  { id: 'qvc-a487649', source: 'S8', name: 'QVC A487649 MENS TEE M', values: {
    chestHalf: { v: ih(43), raw: 'Chest Circumference 1" Below Armhole 43"' }, length: { v: i(28), raw: 'Body Length from HPS to Hem 28"' },
    shoulder: { v: i(18), raw: 'Across Shoulder Seam-Seam 18"' }, hemHalf: { v: ih(43), raw: 'Bottom Opening Circumference Relaxed 43"' },
    armholeStraight: { v: i(9.5), raw: 'Armhole Straight 9.5"' }, shoulderDrop: { v: i(1.5), raw: 'Shoulder Slope 1.5"' },
    sleeveOpeningHalf: { v: ih(14.5), raw: 'Sleeve Opening Circumference Relaxed 14.5"' }, backNeckDepth: { v: i(0.75), raw: 'Back Neck Drop from HPS To Seam 0.75"' },
    neckSeamWidth: { v: i(8.5), raw: 'Neck Width Seam-Seam 8.5"' },
    acrossFront: { v: i(16.5), raw: 'Across Front 5" Below HPS 16.5"' }, acrossBack: { v: i(17), raw: 'Across Back 5" Below HPS 17"' },
  } },
  { id: 'qvc-a574225', source: 'S8', name: 'QVC A574225 MENS TEE M', values: {
    chestHalf: { v: ih(41), raw: 'Chest Circumference 1" Below Armhole 41"' }, length: { v: i(27.5), raw: 'Front Body Length from HPS 27.5"' },
    shoulder: { v: i(18.5), raw: 'Across Shoulder Seam-Seam 18.5"' }, hemHalf: { v: ih(41), raw: 'Bottom Opening Circumference At Top of Slit 41"' },
    armholeStraight: { v: i(8.75), raw: 'Armhole Straight 8.75"' }, shoulderDrop: { v: i(2), raw: 'Shoulder Slope 2"' },
    bicepsHalf1in: { v: ih(14.75), raw: 'Bicep Circumference 1" Below Armhole 14.75"' }, sleeveOpeningHalf: { v: ih(14.25), raw: 'Sleeve Opening Circumference At Edge 14.25"' },
    backNeckDepthEdge: { v: i(1), raw: 'Back Neck Drop from HPS To Edge 1"' }, neckWidth: { v: i(6), raw: 'Neck Width Edge-Edge 6"' },
    acrossFront: { v: i(16.5), raw: 'Across Front 5" From HPS 16.5"' }, acrossBack: { v: i(17), raw: 'Across Back 5" From HPS 17"' },
  } },
  { id: 'aa50013-m', source: 'S6', name: 'A-A-50013 Type I 크루넥 Medium(38-40)', values: {
    chestHalf: { v: i(20), raw: '½ Width 20" (진동 밑 접힌 끝↔끝, ±½")' }, neckOpeningCirc: { v: i(18.5), raw: 'Neck Opening Type I 18½" (늘리지 않음, ±1")' },
  }, note: '언더셔츠(넣어 입는 기장 31″)라 총장은 비교하지 않음. 원문 OCR의 "i"는 ½로 읽음(같은 표 다른 칸의 ½·¼ 증가 패턴과 일치)' },
  { id: 'std-crew-m', source: 'S15', name: '표준 레귤러 크루넥 M(fabric-01)', values: {
    chestHalf: { v: 520, raw: '가슴단면 52' }, length: { v: 710, raw: '총장 71' }, shoulder: { v: 470, raw: '어깨너비 47' }, hemHalf: { v: 520, raw: '밑단단면 52' },
    sleeveLength: { v: 200, raw: '소매길이 20' },
  }, note: '소매통·소매단·뒷목·밴드 높이는 [가정]이라 기준 실물 값에서 뺌' },
]

/** 가슴 반폭에 비례해 정규화하는 POM(td-fix-01 A-1): 제품마다 가슴이 달라 절대값으로는 서로 충돌한다. 가슴·총장·소매길이 같은 사이즈 의존 항목과 넥 깊이·밴드 높이는 절대 범위 그대로 */
export const NORMALIZED = new Set(['shoulder', 'armholeStraight', 'bicepsHalf1in', 'neckSeamWidth', 'acrossFront', 'acrossBack', 'acrossFront6', 'acrossBack6'])

/**
 * POM별 합의 범위: 여러 출처 값의 최소~최대와 가운데. 같은 정의만 묶는다.
 * H(패턴의 가슴 반폭, 진동 아래 1″)를 주면 NORMALIZED 항목은 각 출처의 값 ÷ 그 출처의 가슴 반폭 = 비율 r_i를 H에 곱해 범위를 만든다.
 * 출처가 1개뿐이면 범위가 한 점이라 판정하지 않는다(single = true → 정보).
 */
export function consensus(H) {
  const by = {}
  for (const s of REF_SPECS) for (const [k, o] of Object.entries(s.values)) {
    const ch = s.values.chestHalf?.v
    const norm = H != null && NORMALIZED.has(k) && ch
    const ratio = norm ? o.v / ch : null
    ;(by[k] = by[k] || []).push({ v: o.v, raw: o.raw, spec: s.id, source: s.source, specChestHalf: ch, ratio: ratio == null ? null : +ratio.toFixed(4), scaled: norm ? +(ratio * H).toFixed(1) : o.v })
  }
  const out = {}
  for (const [k, arr] of Object.entries(by)) {
    const vs = arr.map((a) => a.scaled).sort((a, b) => a - b)
    const mid = vs.length % 2 ? vs[(vs.length - 1) / 2] : (vs[vs.length / 2 - 1] + vs[vs.length / 2]) / 2
    const normalized = arr.every((a) => a.ratio != null)
    out[k] = { min: vs[0], max: vs[vs.length - 1], median: +mid.toFixed(1), n: vs.length, single: vs.length < 2, normalized, H: normalized ? H : null,
      ratioMin: normalized ? Math.min(...arr.map((a) => a.ratio)) : null, ratioMax: normalized ? Math.max(...arr.map((a) => a.ratio)) : null,
      items: arr, sources: [...new Set(arr.map((a) => a.source))] }
  }
  return out
}
