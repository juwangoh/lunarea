// 제도 엔진 진입점: 옷 실측(cm) → Garment JSON + SVG. 역산 없음, 치수가 곧 점 위치.
import { PtTee } from './tee/index.mjs'
import { normalize } from './tee/options.mjs'
import { frame } from './tee/geometry.mjs'
import { toGarment } from './export.mjs'
import { validate } from './validate.mjs'
import { renderSvg } from './svg.mjs'
import { verify } from '../verify/index.mjs'
import { getBody } from '../body/presets.mjs'
import { sizedBody } from '../grade/rules.mjs'
import { sizeLabelOf } from './sizes.mjs'
// 12/11 N1: 입력에 사이즈 표시(sizeLabel, M 아님)가 있고 몸이 기준 몸(designer-m)이면 검증 몸을 그 사이즈 몸(KS 걸음)으로 — 그레이딩 화면의 같은 사이즈 판정과 같게.
//  3D·Garment의 bodyId는 그대로(검증에만). 표시가 없으면 예전 그대로
// 12/11 D2 결정 17: 여 몸(작업대 몸)도 같은 규칙 — 그 몸을 KS 걸음으로 옮긴 몸(designer-f L = 84 + 5cm, 걸음은 [가정]). 남 기본 몸 경로는 예전 그대로
const verifyBody = (input, body) => { const b = body?.measurements ? body : getBody(body?.id), s = sizeLabelOf(input); return s && s !== 'M' && (b?.id === 'designer-m' || b?.id === 'designer-f') ? sizedBody(b, s) : b }
import { readJson } from './readjson.mjs' // P 12/15: Node · 브라우저(사진 카피 Worker) 공용

const presets = await readJson(new URL('../fabric/presets.json', import.meta.url))
export const fabricPreset = (id) => presets.presets.find((p) => p.id === id) || presets.presets.find((p) => p.id === presets.default)

/** @returns {{garment, svg, measured, ms, validation, errors}} */
export function draftTee(input = {}, { body, fabricId, svg = true, svgOptions, verify: doVerify = true } = {}) {
  const t0 = performance.now()
  const { m, given, errors } = normalize(input)
  if (errors.length) return { errors, garment: null, svg: null, ms: 0 }
  const F = frame(m)
  const pattern = new PtTee({ measurements: m, sa: 0, complete: false }).draft()
  const fab = fabricPreset(fabricId || input.fabricId)
  const garment = toGarment({
    pattern, m, F, input, given, bodyId: body?.id || 'designer-m',
    fabric: { type: 'knit', presetId: fab.id, presetName: fab.name, gsm: fab.gsm, thicknessMm: fab.thicknessMm, stretch: fab.stretch, bend: fab.bend, friction: fab.friction, trim: 'rib-1x1-220' },
  })
  const validation = validate(garment)
  // 검증 리포트는 추가만 한다(docs/engine-v2-accuracy.md). 기존 반환 형식·validation은 그대로
  if (doVerify) {
    const rib = presets.presets.find((p) => p.id === 'rib-1x1-220')
    garment.verification = verify(garment, { body: verifyBody(input, body), validation, fabric: { ribMaxStretchPct: rib?.maxStretchPct } })
  }
  const out = svg ? renderSvg(garment, svgOptions) : null
  return { garment, svg: out, measured: garment.measured, validation, ms: performance.now() - t0, errors: [] }
}
export { normalize, STD } from './tee/options.mjs'

// ---------- 셔츠 (docs/shirt-v1.md) ----------
import { PtShirt } from './shirt/index.mjs'
import { normalizeShirt, STD_SHIRT } from './shirt/options.mjs'
import { frameShirt } from './shirt/geometry.mjs'
import { toGarmentShirt } from './shirt/export.mjs'
import { putFrame, dropFrame } from './shirt/parts.mjs'
import { verifyShirt } from '../verify/shirt.mjs'

export const ITEMS = ['tshirt', 'shirt']
export const DEFAULT_FABRIC = { tshirt: 'cot-sj-170', shirt: 'cot-broad-110' } // state.fabricId 기본값(shirt-v1 7-2)
/** 품목 이름 정리: 없거나 모르면 tshirt(옛 상태 호환) */
export const itemOf = (x) => (x === 'shirt' ? 'shirt' : 'tshirt')

/** @returns {{garment, svg, measured, ms, validation, errors}} — draftTee와 같은 형식 */
export function draftShirt(input = {}, { body, fabricId, options, svg = true, svgOptions, verify: doVerify = true } = {}) {
  const t0 = performance.now()
  const { m, given, errors, options: opt, notes } = normalizeShirt(input, options || input.options || {})
  if (errors.length) return { errors, garment: null, svg: null, ms: 0 }
  if (input.pomDef) m.pomDef = input.pomDef
  const F = frameShirt(m, opt)
  const id = putFrame({ F, m, opt })
  let pattern
  try { pattern = new PtShirt({ measurements: { frameId: id }, sa: 0, complete: false }).draft() } finally { dropFrame(id) }
  let fab = fabricPreset(fabricId || input.fabricId || DEFAULT_FABRIC.shirt)
  if (fab.type !== 'woven') fab = fabricPreset(DEFAULT_FABRIC.shirt) // 셔츠는 우븐만(shirt-v1 2-1)
  const trim = presets.presets.find((p) => p.id === 'fuse-shirt')
  const garment = toGarmentShirt({
    pattern, m, F, input, given, options: opt, notes, bodyId: body?.id || 'designer-m',
    fabric: { type: 'woven', presetId: fab.id, presetName: fab.name, gsm: fab.gsm, thicknessMm: fab.thicknessMm, stretch: fab.stretch, bend: fab.bend, friction: fab.friction, trim: trim?.id || 'fuse-shirt', trimProps: trim ? { gsm: trim.gsm, stretch: trim.stretch, bend: trim.bend, friction: trim.friction } : null },
  })
  const validation = validate(garment)
  if (doVerify) garment.verification = verifyShirt(garment, { body: verifyBody(input, body), validation })
  const out = svg ? renderSvg(garment, svgOptions) : null
  return { garment, svg: out, measured: garment.measured, validation, ms: performance.now() - t0, errors: [] }
}
/** 품목 디스패치: draft('shirt', input, opts) · draft('tshirt'|undefined, …) = draftTee 그대로 */
export function draft(item, input = {}, opts = {}) {
  return itemOf(item) === 'shirt' ? draftShirt(input, opts) : draftTee(input, opts)
}
export { normalizeShirt, STD_SHIRT }
