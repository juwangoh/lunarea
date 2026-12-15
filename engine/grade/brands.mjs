// 12/11 D2 브랜드 핏 비교(GET /api/grade/brands): 기준은 '내 패턴'. 같은 사이즈(예: L)에서 브랜드 6곳의 사이즈표 값과 내 패턴을 나란히 본다.
// 사용자 12/11: "사용자가 치수를 다 기입하는 게 아니라 내가 만든 패턴에 맞게, 브랜드들의 같은 사이즈와 핏을 비교" — 입력칸 없이 지금 작업대 패턴이 기준.
//  · 내 패턴: 작업대 패턴(입력 sizeLabel = 기준 사이즈). 다른 사이즈를 보면 지금 그레이딩 기준(KS 또는 고른 브랜드의 편차)으로 내 패턴을 그 사이즈로 그레이딩한 것
//  · 브랜드: 그 브랜드 사이즈표의 그 사이즈 값 그대로(결정 16 (a) '브랜드 L 그대로' — 몸 치수로 보간하지 않음, 남·여 몸 같은 값).
//    표에 없는 사이즈는 [브랜드 역산](engine/grade/source.mjs brandLadder), 총장 정의가 다른 브랜드(COS 뒷면 길이)는 '정의 다름', 상품 페이지에 없는 부위는 '값 없음'(숫자를 만들지 않음)
//  · KS 표준: 표준 레귤러 크루넥 M을 KS 걸음으로 그 사이즈로 그레이딩한 것(참고 줄)
//  · 차이 = 브랜드 − 내 패턴(cm). 가장 비슷한 브랜드 = 비교한 부위의 |차이| 평균이 가장 작은 곳(부위 수도 함께 냄)
//  · 윤곽: 내 패턴의 그 사이즈 입력에서 가슴단면·총장·어깨만 브랜드 값으로 바꾸고(없는 부위는 내 값), 밑단·소매통·소매단·넥은 가슴 변화를 KS 그레이딩 비율로 따라가게 해
//    같은 제도 엔진으로 그린 앞판 반폭 윤곽(가짜 형상 없음 — 이 윤곽은 비교용 그림이라 검증 판정을 붙이지 않는다)
// 읽기 전용(상태 불변). 같은 입력이면 다시 계산하지 않는다.
import { draftTee, STD } from '../draft/index.mjs'
import { sizeLabelOf, SIZE_ORDER } from '../draft/sizes.mjs'
import { gradedInput, TEE_GRADE } from './index.mjs'
import { halfRight } from './report.mjs'
import { seamPolygon } from '../export/dxf.mjs'
import { extendEntry, shortName } from '../fit/apply.mjs'
import { loadSeed, lengthComparable } from '../fit/index.mjs'
import { isBrandSource } from './source.mjs'

const cache = new Map()
const r1 = (v) => Math.round(v * 10) / 10
const FOLLOW = ['hemHalfCm', 'bicepsHalfCm', 'sleeveOpeningHalfCm', 'neckWidthCm', 'frontNeckDepthCm']
const PART = { chest: 'chest_half_cm', length: 'length_cm', shoulder: 'shoulder_cm' }

function outline(input, fabricId) {
  try {
    const d = draftTee(input, { svg: false, verify: false, fabricId })
    if (d.errors?.length || !d.garment) return { poly: null, g: null }
    const front = d.garment.pieces.find((p) => p.id === 'front')
    return { poly: halfRight(seamPolygon(front, 3)).map(([x, y]) => [r1(x), r1(y)]), g: d.garment }
  } catch { return { poly: null, g: null } }
}
const vals = (g, input) => ({ chest: r1((g?.input?.mm?.chestHalf ?? input.chestHalfCm * 10) / 10), length: r1((g?.input?.mm?.length ?? input.lengthCm * 10) / 10), shoulder: r1((g?.input?.mm?.shoulder ?? input.shoulderCm * 10) / 10) })

/**
 * @param rec 버전 레코드(티) · opts.size 비교할 사이즈 · opts.source 그레이딩 기준('ks' | 브랜드 id) · opts.body 작업대 몸 · opts.fabricId
 * @returns { size, base, source, mine, items: [KS, 브랜드 6], nearest, box, method }
 */
export function brandSizeCompare(rec, { size, source, body, fabricId } = {}) {
  const lab = sizeLabelOf(rec.input) || 'M'
  size = size || lab
  if (!SIZE_ORDER.includes(size)) throw new Error(`모르는 사이즈: ${size}`)
  const src = isBrandSource(source) ? source : null
  const bodyBase = body?.measurements && body.id !== 'designer-m' ? body : undefined
  const key = JSON.stringify([rec.input, size, src, bodyBase?.id || null, fabricId || null])
  if (cache.has(key)) return cache.get(key)
  // 내 패턴의 그 사이즈: 기준 사이즈면 작업대 입력 그대로, 아니면 지금 그레이딩 기준으로 그레이딩(작업실 사이즈 보기와 같은 값)
  const mineIn = size === lab ? { ...rec.input } : gradedInput({ ...rec.input, sizeLabel: lab }, size, src || undefined, undefined, undefined, bodyBase)
  const m = outline(mineIn, fabricId)
  const mine = { id: 'mine', name: '내 패턴', ...vals(m.g, mineIn), poly: m.poly, graded: size !== lab, via: size === lab ? null : src || 'ks' }
  const diffOf = (v) => Object.fromEntries(Object.keys(PART).map((k) => [k, v[k] == null ? null : r1(v[k] - mine[k])]))
  const score = (d) => { const xs = Object.values(d).filter((x) => x != null); return xs.length ? { score: Math.round((xs.reduce((t, x) => t + Math.abs(x), 0) / xs.length) * 100) / 100, parts: xs.length } : { score: null, parts: 0 } }
  // KS 표준 그 사이즈(참고)
  const ksIn = size === 'M' ? { ...STD } : gradedInput({ ...STD, sizeLabel: 'M' }, size)
  const k = outline(ksIn, fabricId), kv = vals(k.g, ksIn), kd = diffOf(kv)
  const items = [{ id: 'ks', name: 'KS 표준', ...kv, tags: { chest: '[KS]', length: '[KS]', shoulder: '[KS]' }, diff: kd, ...score(kd), poly: k.poly }]
  const seed = loadSeed()
  for (const id of seed.order) {
    const e0 = seed.entries[id], e = extendEntry(e0), i = SIZE_ORDER.indexOf(size)
    const v = {}, tags = {}
    for (const [kk, part] of Object.entries(PART)) {
      const val = e[part]?.[i]
      if (kk === 'length' && !lengthComparable(e0)) { v[kk] = null; tags[kk] = '정의 다름' }
      else if (val == null) { v[kk] = null; tags[kk] = '값 없음' }
      else { v[kk] = r1(val); tags[kk] = e.tags[part]?.[size] || '[출처 브랜드]' }
    }
    // 윤곽: 내 패턴 그 사이즈 + 브랜드 가슴·총장·어깨(없는 부위는 내 값), 종속 부위는 KS 비율로 가슴 변화를 따라감 [가정]
    const bIn = { ...mineIn }
    const dc = v.chest != null ? v.chest - mineIn.chestHalfCm : 0
    if (v.chest != null) bIn.chestHalfCm = v.chest
    if (v.length != null) bIn.lengthCm = v.length
    if (v.shoulder != null) bIn.shoulderCm = v.shoulder
    for (const f of FOLLOW) if (mineIn[f] != null) bIn[f] = Math.round((mineIn[f] + (TEE_GRADE[f].d / TEE_GRADE.chestHalfCm.d) * dc) * 100) / 100
    const o = outline(bIn, fabricId), d = diffOf(v)
    items.push({ id, name: shortName(id, e0.brand), brand: e0.brand, fit: e0.fit_label, ...v, tags, diff: d, ...score(d), poly: o.poly, url: e0.url || null })
  }
  const ranked = items.slice(1).filter((x) => x.score != null).sort((a, b) => a.score - b.score || b.parts - a.parts)
  let x1 = 0, y0 = 1e9, y1 = -1e9
  for (const it of [mine, ...items]) for (const [x, y] of it.poly || []) { x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y) }
  const out = {
    size, base: lab, source: src || 'ks', mine, items, nearest: ranked[0]?.id || null, rank: ranked.map((x) => x.id), box: { x0: 0, x1: r1(x1), y0: r1(y0), y1: r1(y1) },
    method: '내 패턴(작업대, 다른 사이즈는 지금 그레이딩 기준으로) vs 브랜드 사이즈표의 같은 사이즈 값 그대로 · 차이 = 브랜드 − 내 패턴 · 윤곽 = 내 패턴에 브랜드 가슴·총장·어깨를 넣어 같은 엔진으로 그린 앞판 반폭(시접 제외)',
  }
  if (cache.size > 30) cache.clear()
  cache.set(key, out)
  return out
}
