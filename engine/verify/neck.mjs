// N 그룹: 넥라인·넥밴드. 입력 정의 = 완성 끝(open, 업계 POM). 솔기선 = open + 2×밴드(너비), + 밴드(깊이).
import { mk } from './check.mjs'

export const isSizeM = (chestHalf) => chestHalf >= 500 && chestHalf <= 545 // 표준 M(가슴단면 50~54.5cm)일 때만 레퍼런스 범위로 판정
// 12/11 N1: 입력에 사이즈 표시(sizeLabel)가 있으면 그 표시로 M인지 본다(L 가슴 54.5가 M으로 읽혀 M 전용 실물 대조에 걸리던 문제). 표시가 없으면 예전 가슴 폭 추정 그대로
//  표시는 M 판정을 끄기만 한다(M이 아닌 사이즈 → 정보). M 표시여도 가슴 폭이 표준 M 범위 밖이면(오버사이즈 브랜드 M 등) 예전처럼 판정하지 않는다
export const garmentIsM = (g) => { const s = g?.input?.cm?.sizeLabel, m = isSizeM(g.input.mm.chestHalf); return ['XS', 'S', 'L', 'XL', 'XXL'].includes(s) ? false : m }

export function neckChecks(g, pm, { trim = 'rib' } = {}) {
  if (!pm.neckbandLength) return []
  const out = []
  const inp = g.input.mm
  const ratio = pm.neckbandLength / pm.neckSeamCirc
  const rib = trim === 'rib'
  out.push(mk({ id: 'N1.bandRatio', name: '넥밴드 길이 ÷ 넥 솔기 둘레', value: ratio, unit: '', expect: rib ? '0.70~0.85(립)' : '0.80~0.90(원단 밴드)',
    limits: rib ? { pass: [0.7, 0.85], warn: [0.65, 0.92] } : { pass: [0.8, 0.9], warn: [0.65, 0.92] }, sources: ['S4', 'S13'],
    meaning: ratio > 0.85 ? '밴드가 길어 넥라인이 들뜨고 물결친다' : '밴드가 짧아 넥라인이 오그라들고 몸판이 당긴다',
    fix: '넥밴드 비율을 립 신축에 맞춰(기본 0.80)', fixKind: 'engine' }))
  out[0].value = +ratio.toFixed(3)
  // N2(완성 끝 → 솔기선 변환)는 D.neckOpen.width·front와 같은 차이라 하나로 합쳤다(12/4). 변환식은 D가 완성 끝에서 되읽어 확인한다
  const b = pm.neckbandHeight
  // N3 완성 오프닝 둘레(늘리지 않은 밴드 길이)
  const m = garmentIsM(g)
  out.push(mk({ id: 'N3.openCirc', name: '완성 넥 오프닝 둘레(늘리지 않은 밴드)', value: pm.neckbandLength, expect: m ? 'M 400~480mm' : '정보(M 사이즈만 판정)',
    limits: m ? { pass: [400, 480], warn: [360, 500] } : null, sources: ['S6', 'S9'],
    meaning: pm.neckbandLength < 400 ? '완성 넥이 좁아 머리가 잘 안 들어간다' : '완성 넥이 넓어 크루넥이 아니라 보트넥처럼 보인다', fix: '넥 너비(완성 끝)를 조정', fixKind: 'user' }))
  out.push(mk({ id: 'N4.bandHeight', name: '넥밴드 완성 높이', value: b, expect: '12~25mm', limits: { pass: [12, 25], warn: [8, 30] }, sources: ['S9'],
    meaning: b < 12 ? '밴드가 가늘어 말리고 늘어난다' : '밴드가 높아 크루넥보다 모크넥에 가깝다', fix: '넥밴드 높이 1.5~2cm', fixKind: 'user' }))
  return out
}
