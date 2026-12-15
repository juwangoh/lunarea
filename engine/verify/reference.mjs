// X 그룹: 교차 검증. X1 = Teagan(같은 치수, 옷 위 목옆점 기준), X2 = 표준 M 레퍼런스 범위(P&C·QVC·Teagan).
import { mk } from './check.mjs'
import { garmentIsM } from './neck.mjs'

const X2 = [
  { key: 'armholeStraight', name: '진동 직선', range: [222, 241], sources: ['S8', 'S9'], meaning: (v) => (v < 222 ? '진동이 얕아 팔이 낀다' : '진동이 깊어 겨드랑이 아래가 뜬다'), fix: '진동 깊이 조정' },
  { key: 'shoulderDrop', name: '어깨 낙차', range: [35, 51], sources: ['S8', 'S2'], meaning: (v) => (v < 35 ? '어깨선이 레퍼런스보다 완만하다' : '어깨선이 레퍼런스보다 가파르다'), fix: '어깨 경사 규칙(엔진, 기본 14°)', fixKind: 'engine',
    note: 'Teagan 13°~QVC 2″. QVC는 HPS(솔기 기준)에서 잰 값' },
  { key: 'backNeckSeamDepth', name: '뒷목 깊이(솔기)', range: [10, 25], sources: ['S9', 'S8'], meaning: () => '뒷목이 레퍼런스와 다르게 파였다', fix: '뒷목 깊이 입력 조정' },
  { key: 'capHeight', name: '소매산 높이', range: [100, 150], sources: ['S2', 'S5'], meaning: (v) => (v < 100 ? '소매산이 낮아 팔을 내리면 어깨 아래 주름이 크게 진다' : '소매산이 높아 어깨가 솟아 보인다'), fix: '진동 깊이·소매통 조정' },
]

export function referenceChecks(g, pm, { teagan } = {}) {
  const out = []
  if (teagan) {
    const lim = (k) => (k === 'armhole' ? { pass: [0, 8], warn: [0, 14] } : { pass: [0, 5], warn: [0, 10] })
    const T = { shoulder: '어깨선', armhole: '진동', side: '옆선', hem: '밑단' }
    for (const [k, nm] of Object.entries(T)) {
      const v = teagan.part(k)
      if (!Number.isFinite(v)) continue
      // 사용자 결정 11/26: 실물(QVC) 기준을 우선하고 Teagan 대조는 정보로만(경사 16° vs 13°, 앞 진동을 더 팜). 판정 범위는 expect에만 남긴다
      out.push(mk({ id: `X1.teagan.${k}`, name: `Teagan과 ${nm} 겹침 최대 거리(정보)`, value: v, expect: k === 'armhole' ? '참고 ≤8mm' : '참고 ≤5mm', limits: null, refLimits: lim(k), sources: ['S1', 'S2'],
        meaning: `같은 치수의 FreeSewing Teagan과 ${nm}이 ${v.toFixed(1)}mm 다르다`, fix: k === 'shoulder' ? '어깨 경사(Teagan 13°)' : k === 'armhole' ? '진동 곡선 모양(겨드랑이 접근각·볼록함)' : '옆선·밑단 규칙', fixKind: 'engine' }))
    }
    out.push(mk({ id: 'X1.teagan.neck', name: 'Teagan과 넥 겹침(정보: Teagan은 스쿱넥)', value: teagan.part('neck'), sources: ['S2'] }))
  }
  const m = garmentIsM(g)
  for (const r of X2) {
    const v = pm[r.key]
    if (v == null) continue
    const [lo, hi] = r.range
    out.push(mk({ id: `X2.ref.${r.key}`, name: `${r.name}: 표준 M 레퍼런스 범위`, value: v, expect: m ? `${lo}~${hi}mm` : `정보(M 사이즈만 판정, M ${lo}~${hi})`,
      limits: m ? { pass: [lo, hi], warn: [lo * 0.9, hi * 1.1] } : null, sources: r.sources, meaning: r.meaning(v), fix: r.fix, fixKind: r.fixKind || 'user', note: r.note }))
  }
  // X3: 진동 곡선 모양 — HPS 5″→6″ 구간 폭이 줄지 않는다(td-fix-01 A-2: 이 구간은 거의 수직이라 0~+3mm) / 뒤품 − 앞품 = 12.7mm(QVC 3종 일치)
  for (const [w, k5, k6] of [['front', 'acrossFront', 'acrossFront6'], ['back', 'acrossBack', 'acrossBack6']]) {
    if (pm[k5] == null || pm[k6] == null) continue
    const d = pm[k6] - pm[k5], nm = w === 'front' ? '앞' : '뒤'
    out.push(mk({ id: `X3.armholeStep.${w}`, name: `${nm}품 6″ − 5″ (진동 곡선이 5~6″에서 파고들지 않는가)`, value: d, expect: '0~+8mm', limits: { pass: [0, 8], warn: [-3, 11] }, sources: ['S8'], basis: 'practice',
      meaning: d < 0 ? `HPS 6″에서 5″보다 ${(-d).toFixed(1)}mm 좁다 — 진동이 이 구간에서 안쪽으로 파고들어 곡선 모양이 레퍼런스와 어긋난다` : `HPS 6″에서 5″보다 ${d.toFixed(1)}mm 넓다 — 진동이 이 구간에서 바깥으로 벌어진다`,
      fix: '진동 최소폭점(M)을 HPS 5″ 높이에 두고 위·아래 곡선 모양을 조정(엔진 규칙)', fixKind: 'engine' }))
  }
  if (pm.acrossFront != null && pm.acrossBack != null) {
    const d = pm.acrossBack - pm.acrossFront
    out.push(mk({ id: 'X3.backMinusFront', name: '뒤품 − 앞품 (HPS 5″)', value: d, expect: '12.7 ± 3mm', limits: { pass: [9.7, 15.7], warn: [6.7, 18.7] }, sources: ['S8'], basis: 'practice',
      meaning: '뒤품이 앞품보다 넓다(QVC 3종 모두 +½″). 차이가 다르면 앞뒤 진동이 한쪽으로 쏠린다', fix: '앞·뒤 진동 최소폭점 차이(엔진 규칙)', fixKind: 'engine' }))
  }
  return out
}
