// 검사 분류(12/3 엔진 보강 A): 모든 검사 id를 셋으로 나눈다. 순수 데이터 + 함수(브라우저 import 가능).
//   A 제작 불가(자르거나 꿰맬 수 없다) → 선 고치기 한계
//   B 착용·핏 경고(만들 수는 있다) → 경고
//   R 요청한 치수와 다름(입력과 그려진 치수의 차이, 12/3 E) → 만들 수 있는지와 따로 표시
//   C 표준·공개 스펙에서 벗어남(의도일 수 있다) → 정보
// 분류 근거를 못 찾은 검사는 B로 두고 supported:false(화면에서 '분류 근거 없음').
// stops = 선 고치기를 멈추는가. A 전부 + 사용자 결정(12/2 ②·④)으로 이미 멈추던 몸 기준 가드·B 검사. 분류와 멈춤은 따로 읽는다.
// 검사 자체의 판정(status)은 바꾸지 않는다. garment.verification(/api/verify)도 건드리지 않는다.

export const CLASS_LABEL = { A: '제작 불가', B: '착용·핏 경고', C: '표준에서 벗어남', R: '요청한 치수와 다름' }

// [id 패턴, 분류, 이유, 추가{ stops?, supported? }] — 위에서부터 처음 맞는 줄
export const CLASS_RULES = [
  [/^V1\.guard\./, 'B', '몸 기준 가드: 꿰맬 수는 있지만 입은 상태가 성립하지 않는다(흘러내림·커프 잠김)', { stops: true }],
  [/^V1\.partDrawn\.[^.]+\.surface$/, 'A', '도면의 박음질 자리가 부품을 놓은 자리와 다르다(D01-S14 ±0.5cm)'],
  [/^V1\.partDrawn\./, 'B', '부품 규칙을 최종 박음질 선에서 다시 판정한 것', { supported: false }],
  [/^V1\.part\./, 'B', '부품 규칙(손 너비·가장자리 거리 등)은 성격이 섞여 있어 하나로 나눌 근거가 없다', { supported: false }],
  [/^V1\./, 'A', 'IR 솔기: 윤곽이 닫히지 않거나 짝 길이·각·시접이 안 맞으면 자르거나 꿰맬 수 없다(S3·S4·S16)'],
  [/^G1\./, 'A', '윤곽이 열리거나 교차하면 자를 수 없다(S16)'],
  [/^G2\./, 'A', '짝 변 길이가 다르면 한쪽이 남는다(S3)'],
  [/^G3\./, 'A', '소매산이 진동보다 짧거나 이즈를 넘으면 달 수 없다(S3·S4)'],
  [/^G4\./, 'A', '꿰맨 선이 이어지지 않는다(S16)'],
  [/^G5\./, 'A', '골선에 대고 자르는 조각이 좌우 다르면 재단할 수 없다(S16)'],
  [/^G6\./, 'A', '시접 폭이 일정하지 않거나 설계 폭(통솔·밑단)과 다르면 재단·봉제선이 어긋난다(S16)'],
  [/^G7\./, 'B', '칼집 어긋남: 꿰맬 수는 있고 이즈가 몰린다. 앞 칼집 검사는 practice라 출처가 없다', { supported: false }],
  [/^G8\./, 'B', '재단선이 물결친다. 자르고 꿰맬 수는 있다. 꺾임 수 문턱은 [튜닝](출처 없음)', { supported: false }],
  [/^G9\.cuff(Pleat)?$/, 'A', '소매단이 커프에 플리트로 다 모이지 않으면 달 수 없다(S17)'],
  [/^G9\.buttons\.(hole|pair|count)$/, 'A', '구멍이 단추보다 작거나 단추와 구멍의 수·자리가 안 맞으면 잠글 수 없다(S26·기하)'],
  [/^G9\.buttons\.lastToHem$/, 'A', '마지막 단추가 밑단 밖이면 달 자리가 없다(기하)'],
  [/^G9\.buttons\.spacing$/, 'C', '공개 사례 간격(S25)과의 차이'],
  [/^G9\.buttons\.even$/, 'B', '간격이 고르지 않아도 꿰맬 수 있다. 허용값의 공개 근거 없음', { supported: false }],
  [/^G9\.buttons\.first$/, 'C', '공개 사례 첫 단추 위치(S25)와의 차이'],
  [/^D\./, 'R', '입력과 그려진 치수가 다르다. 꿰맬 수는 있어 만들 수 있는지와 따로 본다'],
  [/^N1\./, 'A', '밴드 비가 범위 밖이면 늘려 달 수 없다(S4·S13, V1 늘려 달기와 같은 기준)'],
  [/^N3\./, 'C', 'M 사이즈 공개 스펙(S6·S9) 범위 — 넓은 쪽은 스타일(보트넥)', { low: ['B', '좁은 쪽은 머리 통과 문제다. 몸으로 보는 B5(머리 통과)와 함께 읽는다'], lowLimit: 400 }],
  [/^N4\./, 'C', '밴드 높이 공개 스펙(S9) 범위'],
  [/^N5\.|^N6\./, 'A', '스탠드·깃 붙임 길이가 다르면 남거나 당겨 달 수 없다(S17·S19)'],
  [/^N7\./, 'B', '깃이 스탠드 솔기를 덮지 못함: 만들 수는 있고 겉모양 문제(S17)'],
  [/^N8\.|^N9\.|^N10\.|^N11\.|^N12\./, 'C', 'Simon 옵션 범위(S17)와의 차이(N11·N12는 판정 없는 정보)'],
  [/^B\d/, 'B', '몸 기준 여유·핏', { stops: true }],
  [/^X[1234]\./, 'C', '공개 패턴·스펙(Teagan·QVC·P&C·Simon·Vincent)과의 차이. X3은 QVC 3종(S8, practice)에서만 나온 모양 비교라 제작 가능 여부를 말하지 않는다'],
  [/^P4\./, 'C', '공개 스펙 기준 실물 범위와의 차이', { measured: ['B', '사용자 실측과의 차이(카피 정확도): 제작 불가로 볼 근거도, 의도로 볼 근거도 없다'] }],
  [/^P[123]\./, 'B', '출력 축척·타일: 패턴이 아니라 인쇄 문제, 출처 없음(practice)', { supported: false }],
  [/^V2\./, 'B', '입은 상태의 신장(끼임)'],
  [/^V3\./, 'B', '가상 토일: 입은 상태의 판정'],
  [/^V0\./, 'B', '체형 범위'],
]

/** 검사 하나 → { cls, label, why, supported, stops }. c = {id, value?, measured?} (Check 또는 verifyAll 줄) */
export function classifyCheck(c) {
  for (const [re, cls0, why0, ex = {}] of CLASS_RULES) {
    if (!re.test(c.id)) continue
    let cls = cls0, why = why0, supported = ex.supported !== false
    if (ex.low && Number.isFinite(c.value) && c.value < ex.lowLimit) [cls, why] = ex.low
    if (ex.measured && c.measured != null) { [cls, why] = ex.measured; supported = false }
    return { cls, label: CLASS_LABEL[cls], why, supported, stops: cls === 'A' || !!ex.stops }
  }
  return { cls: 'B', label: CLASS_LABEL.B, why: '분류 표에 없는 검사', supported: false, stops: false }
}

/** 기존 검사(garment.verification) 중 제작 불가(A) 실패 */
export const makeFails = (garment) => (garment?.verification?.groups || []).flatMap((g) => g.checks).filter((c) => c.status === 'fail' && classifyCheck(c).cls === 'A')

/**
 * 모든 검사를 분류한 요약. @param garment verification 포함 · @param rows verifyAll 단별 줄 {make, wear, toile, range}
 * wear의 B 줄은 garment.verification B와 같은 검사라 한 번만 센다.
 */
export function classifyAll(garment, sections = {}) {
  const out = [], seen = new Set()
  const add = (c, from) => {
    if (seen.has(c.id)) return
    seen.add(c.id)
    const k = classifyCheck(c)
    out.push({ id: c.id, from, status: c.status, cls: k.cls, label: k.label, why: k.why, supported: k.supported, stops: k.stops, value: c.value ?? null, name: c.name || null, reason: c.reason || c.meaning || c.name || null })
  }
  for (const k of ['make', 'wear', 'toile', 'range']) for (const r of sections[k]?.rows || []) add(r, k)
  for (const g of garment?.verification?.groups || []) for (const c of g.checks) add(c, 'verification')
  const counts = {}
  for (const k of ['A', 'B', 'C', 'R']) { counts[k] = { pass: 0, warn: 0, fail: 0, info: 0, wait: 0 }; for (const r of out) if (r.cls === k) counts[k][r.status]++ }
  const pick = (k) => out.filter((r) => r.cls === k && (r.status === 'fail' || r.status === 'warn'))
  return { version: 'classify-2', labels: CLASS_LABEL, verified: !!garment?.verification && !garment.verification.incomplete, counts, makeable: !garment?.verification ? null : counts.A.fail === 0, issues: { A: pick('A'), B: pick('B'), C: pick('C'), R: pick('R') },
    request: { label: CLASS_LABEL.R, different: counts.R.fail > 0, note: '만들 수 있는지(makeable)와 별개. 생산 공차 밖이면 다름(fail), 공차 안이면 경고' } }
}
