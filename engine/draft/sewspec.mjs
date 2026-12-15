// 12/6 예비3: 봉제 사양 표(솔기별 솔기 종류·스티치·땀 수·시접 폭). 작업지시서 PDF·CSV·JSON이 같은 데이터를 읽는다. 순수 JS(브라우저·Node 공용).
// 수치 출처: research/sew-01.md 6절(ISO 4916 솔기 클래스·ISO 4915 스티치, 2차 인용 — 원문은 유료라 확인 못 함), SPI 범위는 selectingspi(드레스 셔츠 14–20, 스트레치 니트 14–18).
// 시접 폭·솔기 길이는 도면(garment.pieces edges·seamAllowance)에서 읽는다 = 가정 아님. 솔기 종류·SPI는 "선택값"이라 [가정]으로 센다(공장·원단에 따라 다름).
import { saOfEdge } from './sa.mjs'

const r1 = (v) => Math.round(v * 10) / 10
const IN = 25.4
/** SPI(1인치당) → 3cm당 땀 수. 3cm = 30/25.4 인치 */
export const per3cm = (spi) => r1((spi * 30) / IN)

// 규칙표: [품목, 솔기 id(L/R 접미 제거), 이름, 솔기 클래스(ISO 4916), 스티치(ISO 4915), 스티치 이름, SPI, SPI 범위 출처, 비고]
const WOVEN_RANGE = '드레스 셔츠 14–20 (selectingspi)'
const R = {
  tshirt: [
    ['shoulder', '어깨 솔기', 'SSa 1.01', '504', '3사 오버록', 12, null, '중복 솔기, 니트 어깨는 테이프 보강 선택'],
    ['side', '옆 솔기', 'SSa 1.01', '504', '3사 오버록', 12, null, ''],
    ['armhole.front', '진동 솔기(앞)', 'SSa 1.01', '504', '3사 오버록', 12, null, '소매산 이즈 포함'],
    ['armhole.back', '진동 솔기(뒤)', 'SSa 1.01', '504', '3사 오버록', 12, null, '소매산 이즈 포함'],
    ['sleeveSide', '소매 밑솔기', 'SSa 1.01', '504', '3사 오버록', 12, null, ''],
    ['neckband.join', '넥밴드 이음', 'SSa 1.01', '301', '본봉(록스티치)', 12, null, '립 고리 만들기'],
    ['neckband', '넥밴드 달기', 'SSa 1.01', '504', '3사 오버록', 12, null, '립을 늘려 달기(밴드/목 길이 비)'],
  ],
  shirt: [
    ['shoulder', '어깨 솔기', 'SSa 1.01', '301', '본봉', 14, WOVEN_RANGE, ''],
    ['side', '옆 솔기', 'LSc 2.04.06', '401', '2침 환봉(통솔)', 14, WOVEN_RANGE, '통솔 시접 = 기본의 150%. 클래스 번호는 출처끼리 불일치 가능'],
    ['armhole.front', '진동 솔기(앞)', 'LSc 2.04.06', '401', '2침 환봉(통솔)', 14, WOVEN_RANGE, '탑스티치 진동'],
    ['armhole.back', '진동 솔기(뒤)', 'LSc 2.04.06', '401', '2침 환봉(통솔)', 14, WOVEN_RANGE, '탑스티치 진동'],
    ['sleeveSide', '소매 밑솔기', 'LSc 2.04.06', '401', '2침 환봉(통솔)', 14, WOVEN_RANGE, ''],
    ['yoke.back', '요크 달기', 'SSa 1.01', '301', '본봉', 14, WOVEN_RANGE, '탑스티치 선택'],
    ['cuff', '커프 달기', '7 (부착)', '301', '본봉', 18, WOVEN_RANGE, '겉에 보이는 솔기라 촘촘하게'],
    ['neck', '칼라 스탠드 달기', '7 (부착)', '301', '본봉', 18, WOVEN_RANGE, '겉에 보이는 솔기'],
    ['collar', '깃 달기', '7 (부착)', '301', '본봉', 18, WOVEN_RANGE, '겉에 보이는 솔기'],
  ],
}
// 솔기가 아닌 가장자리 마감: [품목, 그룹, 이름, 클래스, 스티치, 스티치 이름, SPI, 범위, 비고]
const HEMS = {
  tshirt: { body: ['밑단', '6 (가장자리 마감)', '406', '2침 커버스티치', 12, null, '밑단 접음 3cm. 406 정의는 출처마다 다름(Coats: 2본침 체인 커버)'], sleeve: ['소매단', '6 (가장자리 마감)', '406', '2침 커버스티치', 12, null, ''] },
  shirt: { body: ['밑단', '6 (가장자리 마감)', '301', '접어박기(본봉)', 18, WOVEN_RANGE, '시접 반을 접고 한 번 더 접어 봉합'] },
}

const refs = (x) => [x].flat().map((s) => String(s).replace('~', ''))
const edgeOf = (g, ref) => { for (const p of g.pieces) { const e = (p.edges || []).find((x) => x.id === ref); if (e) return { p, e } } return null }
const sum = (g, x) => refs(x).reduce((t, s) => t + (edgeOf(g, s)?.e.lengthMm || 0), 0)
const saOf = (g, x) => refs(x).map((s) => { const q = edgeOf(g, s); return q ? saOfEdge(q.p.seamAllowance, q.e) : null })
const cm = (mm) => `${r1(mm / 10)}`
const saText = (a, b) => (a === b ? `${cm(a)} cm` : `${cm(a)} / ${cm(b)} cm`)
const uniq = (arr) => [...new Set(arr)]

/**
 * @param g garment(draftTee/draftShirt 결과)
 * @returns {{rows, totals, assumed, notes}}  rows[]: { key, name, count, pieces, lengthMm, easeMm, saMm:{a,b}, saText, isoClass, stitch, stitchKo, spi, per3cm, spiRange, stitches, basis:{cls,spi}, assumed, note }
 */
export function buildSewSpec(g) {
  const item = g.item === 'shirt' ? 'shirt' : 'tshirt'
  const rows = []
  const groups = new Map()
  for (const s of g.seams || []) {
    const key = s.id.replace(/\.(R|L)(?=\.|$)/, '')
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(s)
  }
  const used = new Set()
  for (const [key, list] of groups) {
    const rule = R[item].find((r) => r[0] === key) || (key.startsWith('cuff') ? R[item].find((r) => r[0] === 'cuff') : null)
    if (!rule) continue
    const s = list[0], [, name, cls, st, stKo, spi, rng, note] = rule
    const a = Math.max(...saOf(g, s.a)), b = Math.max(...saOf(g, s.b))
    const L = sum(g, s.a)
    rows.push(mk({ key, name, count: list.length, pieces: uniq([...refs(s.a), ...refs(s.b)].map((r) => r.split('.')[0])), lengthMm: L, easeMm: s.easeMm ?? null, a, b, cls, st, stKo, spi, rng, note, basis: { cls: cls.startsWith('7') ? 'assumed' : 'source2' } }))
    for (const r of [...refs(s.a), ...refs(s.b)]) used.add(r)
  }
  // 목 탑스티치(티): 넥밴드 달기 솔기 위 커버스티치
  if (item === 'tshirt') {
    const nb = (g.seams || []).find((s) => s.id === 'neckband')
    if (nb) { const L = sum(g, nb.a), a = Math.max(...saOf(g, nb.a)), b = Math.max(...saOf(g, nb.b))
      rows.push(mk({ key: 'neckband.top', name: '목 탑스티치', count: 1, pieces: ['neckband'], lengthMm: L, easeMm: null, a, b, cls: '6 (가장자리 마감)', st: '406', stKo: '2침 커버스티치', spi: 12, rng: null, note: '넥밴드 달기 솔기 위 커버', basis: { cls: 'assumed' } })) }
  }
  // 가장자리 마감(어느 솔기에도 안 쓰인 hem 변)
  const hem = { body: [], sleeve: [] }
  for (const p of g.pieces) for (const e of p.edges || []) if (e.kind === 'hem' && !used.has(e.id)) hem[/^sleeve/.test(p.id) ? 'sleeve' : 'body'].push({ p, e })
  for (const grp of ['body', 'sleeve']) {
    const spec = HEMS[item][grp]; const arr = hem[grp]
    if (!spec || !arr.length) continue
    const [name, cls, st, stKo, spi, rng, note] = spec
    const sas = arr.map(({ p, e }) => saOfEdge(p.seamAllowance, e))
    const one = grp === 'sleeve' // 소매단은 좌우 한 쌍(길이는 하나, 수 2), 몸 밑단은 앞·뒤 길이를 합쳐 한 줄
    const L = one ? arr[0].e.lengthMm : arr.reduce((t, x) => t + x.e.lengthMm, 0)
    rows.push(mk({ key: `hem.${grp}`, name, count: one ? arr.length : 1, pieces: uniq(arr.map((x) => x.p.id)), lengthMm: L, easeMm: null, a: Math.max(...sas), b: Math.max(...sas), cls, st, stKo, spi, rng, note, basis: { cls: 'assumed' }, hem: true }))
  }
  const assumed = rows.reduce((t, r) => t + r.assumed, 0)
  const totals = { seams: rows.length, stitches: rows.reduce((t, r) => t + r.stitches * r.count, 0), lengthMm: r1(rows.reduce((t, r) => t + r.lengthMm * r.count, 0)) }
  return { rows, totals, assumed, notes: [
    '시접 폭·솔기 길이는 도면에서 읽은 값이다. 솔기 종류·스티치·SPI는 선택값이라 공장·원단에 맞춰 바꾼다 [가정].',
    'ISO 4915·4916 원문은 유료라 확인하지 못했고, 2차 자료(Coats·A&E) 인용이다. 클래스 번호는 출처끼리 다를 수 있다.',
    'SPI는 1인치당 땀 수, 3cm당 = SPI × 30 / 25.4.',
  ] }
}

function mk({ key, name, count, pieces, lengthMm, easeMm, a, b, cls, st, stKo, spi, rng, note, basis, hem }) {
  const L = r1(lengthMm), stitches = Math.round((L / IN) * spi)
  const assumed = 1 + (basis.cls === 'assumed' ? 1 : 0) // SPI 선택값 1 + (클래스 근거 없으면 1)
  return { key, name, count, pieces, lengthMm: L, easeMm: easeMm == null ? null : r1(easeMm), saMm: { a, b }, saText: saText(a, b), isoClass: cls, stitch: st, stitchKo: stKo, spi, per3cm: per3cm(spi), spiRange: rng || '[근거 없음]', stitches,
    basis: { cls: basis.cls, spi: 'assumed' }, assumed, note: note || '', hem: !!hem }
}
