// B 그룹: 몸 기준. 같은 패턴도 몸이 바뀌면 판정이 바뀐다. 패턴은 몸에 따라 바뀌지 않는다(engine.md E5).
// 몸 치수가 [유도](body-01: FreeSewing 비율로 늘린 값)이면 check.bodyAssumed = true로 표시한다.
import { mk } from './check.mjs'

// body-01 2절 표에서 [유도]가 아닌 키(디자이너 샘플 공개 치수)
const MEASURED_KEYS = { 'designer-sample': ['height', 'chest', 'waist', 'seat', 'shoulderSlope'] }
export const RIB_MAX_STRETCH_DEFAULT = 100 // % [가정] — 실물 10cm 당겨 보기(S4 Hugo)로 덮어쓴다
export const HEAD_PASS_MM = { m: 610, f: 585 } // 늘린 넥 개구부 최소 둘레(mm): QVC 풀오버 스펙 24″·23″, ANSUR II 머리둘레 p95 남 601·여 597(T2)
const FIT_BANDS = [[-Infinity, 0, '몸보다 작음'], [0, 80, '슬림'], [80, 160, '레귤러'], [160, 240, '루즈'], [240, Infinity, '오버사이즈']]

export function bodyChecks(g, pm, body, fabric = {}) {
  const b = body?.measurements
  if (!b) return []
  const known = MEASURED_KEYS[body.source] || null
  const assumed = (keys) => (known ? keys.some((k) => !known.includes(k)) : false)
  const tag = (keys) => ({ bodyAssumed: assumed(keys), bodyKeys: keys })
  const out = []
  // B1 진동 깊이 − 몸 겨드랑이
  const armpit = b.hpsToWaistBack - b.waistToArmpit
  const clr = pm.armholeDepth - armpit
  out.push(mk({ id: 'B1.armholeClear', name: '진동이 몸 겨드랑이보다 충분히 아래인가', value: clr, expect: '≥ +10mm(셋인)', limits: { pass: [10, Infinity], warn: [0, 10] },
    sources: ['S1', 'S2'], meaning: clr < 0 ? `진동이 몸 겨드랑이보다 ${(-clr).toFixed(0)}mm 위에 있어 팔을 내리면 끼인다` : `진동 여유가 ${clr.toFixed(0)}mm뿐이라 팔을 들면 겨드랑이가 당긴다`,
    fix: `진동 깊이를 ${(armpit + 10) / 10}cm 이상으로(예: "진동 ${Math.max(1, Math.ceil((armpit + 10 - pm.armholeDepth) / 10))}cm 깊게")`, fixKind: 'user',
    body: { armpitDepth: armpit }, ...tag(['hpsToWaistBack', 'waistToArmpit']) }))
  // B2 가슴 여유
  const ease = 2 * pm.chestHalfUnderarm - b.chest
  const band = FIT_BANDS.find(([lo, hi]) => ease >= lo && ease < hi)[2]
  out.push(mk({ id: 'B2.chestEase', name: '가슴 여유(옷 − 몸)', value: ease, expect: '레귤러 +80~+160mm', limits: { pass: [80, 300], warn: [0, Infinity] },
    sources: ['S2', 'S5', 'S10'], meaning: ease < 0 ? '옷 가슴이 몸보다 작아 원단이 늘어나야 입힌다' : ease < 80 ? `여유 ${(ease / 10).toFixed(1)}cm — 슬림 핏(몸에 붙는다)` : `여유 ${(ease / 10).toFixed(1)}cm — 오버사이즈 범위`,
    fix: '원하는 핏이면 그대로 둔다. 레귤러를 원하면 가슴단면을 몸 가슴/2 + 4~8cm로', fixKind: 'user', fitBand: band, ...tag(['chest']) }))
  // B3 소매통 여유
  const be = (100 * (2 * pm.bicepsHalf - b.biceps)) / b.biceps
  out.push(mk({ id: 'B3.bicepsEase', name: '소매통 여유(옷 − 몸 위팔)', value: be, unit: '%', expect: '+15~+35%', limits: { pass: [15, 35], warn: [5, Infinity] },
    sources: ['S2', 'S8', 'S9'], meaning: be < 15 ? '팔이 끼어 들기 불편하다' : '소매가 팔에서 떠 겨드랑이 아래 분량이 남는다',
    fix: `소매통단면을 ${(b.biceps * 1.25 / 20).toFixed(1)}cm 근처로(위팔 +25%)`, fixKind: 'user', ...tag(['biceps']) }))
  // B4 넥 솔기 − 목밑둘레
  const nb = pm.neckSeamCirc - b.neck
  out.push(mk({ id: 'B4.neckBase', name: '넥 솔기 둘레가 목밑둘레보다 큰가', value: nb, expect: '≥ +30mm', limits: { pass: [30, Infinity], warn: [0, 30] },
    sources: ['S5'], meaning: '넥라인이 목을 조른다', fix: '넥 너비(완성 끝)를 1cm 넓힌다', fixKind: 'user', ...tag(['neck']) }))
  // B5 머리 통과(td-fix-01 A-3): 늘린 넥 개구부 둘레의 절대값. 남 ≥610mm(ANSUR II 남 머리둘레 p95 601 + 여유 ≈ QVC 최소 넥 신축 24″), 여 ≥585mm(QVC 23″).
  // 필요 신축 = 필요 둘레 ÷ 밴드 재단 길이 − 1. 통과선 = 립 최대 신축의 60%(지금까지와 같은 선 [추정]), 경고선 80%.
  // 립 최대 신축이 입력되지 않으면 100% [가정](ribMaxStretchPct 10cm 당겨 보기 시험값으로 덮어쓴다) → basis assumed라 fail 없이 경고까지만.
  if (pm.neckbandLength) {
    const sex = fabric.headSex || body?.sex || 'm', needCirc = HEAD_PASS_MM[sex] ?? HEAD_PASS_MM.m
    const need = 100 * (needCirc / pm.neckbandLength - 1)
    const max = fabric.ribMaxStretchPct ?? RIB_MAX_STRETCH_DEFAULT, maxAssumed = fabric.ribMaxStretchPct == null
    const usable = pm.neckbandLength * (1 + (max * 0.6) / 100)
    out.push(mk({ id: 'B5.headPass', name: `머리가 넥밴드를 통과하는가(늘린 개구부 ≥ ${needCirc}mm, ${sex === 'f' ? '여' : '남'})`, value: need, unit: '%',
      expect: `필요 신축 ≤ ${Math.round(max * 0.6)}%(립 최대 ${max}%${maxAssumed ? ' [가정]' : ''}의 60%)`,
      limits: { pass: [-Infinity, max * 0.6], warn: [-Infinity, max * 0.8] }, basis: maxAssumed ? 'assumed' : 'source', sources: ['T2', 'S4', 'S6'],
      meaning: `늘린 넥 개구부가 ${needCirc}mm가 되려면 밴드(${pm.neckbandLength.toFixed(0)}mm)가 ${need.toFixed(0)}% 늘어나야 해 안 들어가거나 늘어나 우글거린다`,
      fix: '넥밴드 비율을 0.85로 올리거나 넥 너비를 5mm 키운다(립 신축 시험값 입력)', fixKind: 'user',
      ribMaxStretchPct: max, ribStretchAssumed: maxAssumed, needCircMm: needCirc, bandMm: +pm.neckbandLength.toFixed(1), stretchedAtLimitMm: +usable.toFixed(1),
      bodyHeadMm: b.head, ...tag(['head']) }))
  }
  // B6 어깨 경사
  if (b.shoulderSlope != null) {
    const d = pm.shoulderSlopeDeg - b.shoulderSlope
    out.push(mk({ id: 'B6.shoulderSlope', name: '옷 어깨 경사 − 몸 어깨 경사', value: d, unit: '°', expect: '−3°~+6°(셋인)', limits: { pass: [-3, 6], warn: [-8, 8] },
      sources: ['S1', 'S2', 'S8'], meaning: d < 0 ? '어깨선이 몸보다 완만해 어깨끝이 들뜨고 목옆에서 사선 주름이 생긴다' : '어깨선이 몸보다 가팔라 목옆이 뜬다',
      fix: '어깨 경사 규칙(엔진, 기본 14°) 확인. 드롭 숄더는 완만한 게 정상', fixKind: 'engine', ...tag(['shoulderSlope']) }))
  }
  return out
}
