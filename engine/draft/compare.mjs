// 원형(비교 기준) = 표준 레귤러 크루넥 M을 같은 pt-tee로 그린 것. 차이 카드 5종 + 캔버스에 칠할 차이 구간.
import { draftTee, STD, draftShirt, STD_SHIRT } from './index.mjs'
import { sampleEdges } from './sa.mjs'
import { shirtFit } from './shirt/fits.mjs'
import { attachWhy } from './why.mjs'
import { gradedInput, gradedShirtInput } from '../grade/index.mjs'
import { sizedBody } from '../grade/rules.mjs'
import { sizeLabelOf } from './sizes.mjs'

// 12/11 D2 결정 10 · 9: 작업대 패턴이 고른 사이즈(입력 sizeLabel, M 아님)면 '원형과 차이'의 원형 = 표준 M 원형을 그 사이즈로 그레이딩(KS 걸음)한 것,
// 몸 = 작업대 몸을 그 사이즈로 옮긴 몸(검증 몸과 같은 규칙, engine/draft/index.mjs verifyBody). 사이즈 차가 '원형과 차이'로 보이지 않게(L이면 가슴 여유 +5 같은 착시 제거).
// 사이즈 표시가 없거나 M이면 예전 원형·몸 그대로(바이트 동일)
const labelOf = (g) => { const s = sizeLabelOf(g?.input?.cm); return s && s !== 'M' ? s : null }
const sizedBodyOf = (body, s) => (s && (body?.id === 'designer-m' || body?.id === 'designer-f') ? sizedBody(body, s) : body)
const sizedBlocks = new Map()
export function sizedBlockGarment(item, size) {
  const key = item + '|' + size
  if (!sizedBlocks.has(key)) {
    const g = item === 'shirt'
      ? draftShirt(gradedShirtInput({ ...STD_SHIRT, sizeLabel: 'M' }, size), { svg: false, body: { id: 'designer-m' } }).garment
      : draftTee(gradedInput({ ...STD, sizeLabel: 'M' }, size), { svg: false, body: { id: 'designer-m' } }).garment
    sizedBlocks.set(key, g)
  }
  return sizedBlocks.get(key)
}

let blockCache = null, shirtBlockCache = null
/** 원형(비교 기준): 티셔츠 = 표준 레귤러 크루넥 M, 셔츠 = STD_SHIRT(표준 레귤러 드레스 셔츠 M) */
export function blockGarment(item = 'tshirt') {
  if (item === 'shirt') {
    if (!shirtBlockCache) shirtBlockCache = draftShirt({ ...STD_SHIRT }, { svg: false, body: { id: 'designer-m' } }).garment
    return shirtBlockCache
  }
  if (!blockCache) blockCache = draftTee({ ...STD }, { svg: false, body: { id: 'designer-m' } }).garment
  return blockCache
}

const cm = (mm, d = 1) => (Math.round(mm) / 10).toFixed(d)
const sgn = (mm) => (mm > 0 ? '+' : mm < 0 ? '−' : '') + cm(Math.abs(mm))

function chestSentence(ease) {
  const c = ease / 10
  if (c < 0) return `가슴둘레가 몸보다 ${cm(-ease)}cm 작다. 원단이 늘어나야 입을 수 있고, 가슴 굴곡이 그대로 드러난다.`
  if (c < 6) return `가슴 여유 ${cm(ease)}cm. 분량이 거의 없어 원단이 몸에 붙고, 몸 선을 따라간다.`
  if (c <= 12) return `가슴 여유 ${cm(ease)}cm. 옆선이 몸에서 살짝 떨어지는 정핏으로, 몸 선이 은은하게 보인다.`
  if (c <= 24) return `가슴 여유 ${cm(ease)}cm가 몸판 전체로 퍼진다. 박스형 몸판이 되고, 옆구리에 세로 분량이 남는다.`
  return `가슴 여유 ${cm(ease)}cm. 분량이 몸판에 넘쳐 오버사이즈 실루엣이 되고, 옆구리와 등 아래로 크게 처진다.`
}
function dropSentence(d) {
  const c = d / 10
  if (c < -2) return `어깨점이 몸 어깨보다 ${cm(-d)}cm 안쪽이다. 진동이 어깨를 당겨 올려 몸에 꼭 맞는 소매가 된다.`
  if (c <= 2) return '어깨점이 몸 어깨 끝에 맞는다. 일반 셋인 소매로, 소매가 어깨에서 바로 시작한다.'
  if (c <= 5) return `어깨점이 몸 어깨 끝에서 ${cm(d)}cm 내려온다. 소매산이 조금 낮아지고 어깨선이 부드러워진다.`
  return `어깨점이 팔 위로 ${cm(d)}cm 내려온다. 진동이 깊어지고 소매산이 낮아져, 소매가 팔 중간에서 시작하는 드롭 숄더가 된다.`
}
function armholeSentence(d, abs) {
  if (Math.abs(d) < 3) return `진동 깊이 ${cm(abs)}cm. 원형과 같아 소매산 높이도 거의 그대로다.`
  if (d > 0) return `진동이 원형보다 ${cm(d)}cm 깊어졌다. 소매산이 낮고 소매통이 넓어져, 겨드랑이 아래 분량이 아래로 모인다.`
  return `진동이 원형보다 ${cm(-d)}cm 얕아졌다. 소매산이 높아져 팔이 몸에 붙는 대신 들기가 불편해질 수 있다.`
}
function lengthSentence(len, seatDepth) {
  const rel = len - seatDepth
  if (rel < -150) return `총장 ${cm(len)}cm. 엉덩이선보다 ${cm(-rel)}cm 짧은 크롭 기장으로, 허리 근처에서 끝나 하체가 길어 보인다.`
  if (rel < -30) return `총장 ${cm(len)}cm. 엉덩이선 위에서 끝나는 짧은 기장이다.`
  if (rel <= 80) return `총장 ${cm(len)}cm. 엉덩이선 근처에서 끝나는 표준 기장이다.`
  return `총장 ${cm(len)}cm. 엉덩이를 ${cm(rel)}cm 덮는 롱 기장으로, 세로 분량이 길게 떨어진다.`
}
function sleeveSentence(biceps, len, dBiceps, dLen) {
  const bits = []
  if (Math.abs(dBiceps) >= 3) bits.push(dBiceps > 0 ? `소매통이 ${cm(dBiceps)}cm 넓어져 활동성은 늘고 겨드랑이 주름이 생긴다` : `소매통이 ${cm(-dBiceps)}cm 좁아져 팔에 붙는 소매가 된다`)
  else bits.push('소매통은 원형과 같다')
  if (Math.abs(dLen) >= 3) bits.push(dLen > 0 ? `소매가 ${cm(dLen)}cm 길어 팔꿈치 쪽으로 내려온다` : `소매가 ${cm(-dLen)}cm 짧아 팔이 더 드러난다`)
  else bits.push('소매 길이는 원형과 같다')
  return bits.join('. ') + '.'
}

export function compareToBlock(garment, { body } = {}) {
  if (garment.item === 'shirt') return compareShirt(garment, { body })
  const lab = labelOf(garment)
  if (lab) body = sizedBodyOf(body, lab)
  const block = lab ? sizedBlockGarment('tshirt', lab) : blockGarment()
  const bm = (body || { measurements: { chest: 940, shoulderToShoulder: 450, hpsToWaistBack: 470, waistToSeat: 230, biceps: 300 } }).measurements
  const cur = garment.measured, blk = block.measured
  const seatDepth = bm.hpsToWaistBack + bm.waistToSeat
  const circ = (g) => 2 * g.chestHalf
  const easeC = circ(cur) - bm.chest, easeB = circ(blk) - bm.chest
  const dropC = (cur.shoulder - bm.shoulderToShoulder) / 2, dropB = (blk.shoulder - bm.shoulderToShoulder) / 2
  const bicepsEaseC = 2 * cur.bicepsHalf - bm.biceps
  const cards = [
    { id: 1, key: 'chestEase', title: '가슴 여유', sub: '옷 가슴둘레 − 몸 가슴둘레', block: easeB, current: easeC, diff: easeC - easeB,
      sentence: chestSentence(easeC), extra: [{ label: '옷 가슴둘레', block: circ(blk), current: circ(cur) }, { label: '몸 가슴둘레', block: bm.chest, current: bm.chest }] },
    { id: 2, key: 'shoulderDrop', title: '어깨 드롭', sub: '한쪽 · 옷 어깨점 − 몸 어깨 끝', block: dropB, current: dropC, diff: dropC - dropB, sentence: dropSentence(dropC) },
    { id: 3, key: 'armholeDepth', title: '진동 깊이', sub: '목옆점 → 겨드랑이', block: blk.armholeDepth, current: cur.armholeDepth, diff: cur.armholeDepth - blk.armholeDepth,
      sentence: armholeSentence(cur.armholeDepth - blk.armholeDepth, cur.armholeDepth) },
    { id: 4, key: 'length', title: '기장', sub: '총장', block: blk.length, current: cur.length, diff: cur.length - blk.length, sentence: lengthSentence(cur.length, seatDepth) },
    { id: 5, key: 'sleeve', title: '소매', sub: '소매통 · 길이', block: 2 * blk.bicepsHalf, current: 2 * cur.bicepsHalf, diff: 2 * (cur.bicepsHalf - blk.bicepsHalf),
      extra: [{ label: '소매통 여유(둘레−몸 위팔)', block: 2 * blk.bicepsHalf - bm.biceps, current: bicepsEaseC }, { label: '소매길이', block: blk.sleeveLength, current: cur.sleeveLength }],
      sentence: sleeveSentence(2 * cur.bicepsHalf, cur.sleeveLength, 2 * (cur.bicepsHalf - blk.bicepsHalf), cur.sleeveLength - blk.sleeveLength) },
  ]
  for (const c of cards) { c.changed = Math.abs(c.diff) >= 3; c.text = {} }
  attachWhy(cards, 'tshirt')
  return { cards, diffs: diffSegments(garment, block, cards), block }
}

// ---- 차이 구간: 현재 외곽 중 원형 외곽과 2mm 넘게 떨어진 곳 ----
const THRESH = 2
function distToPoly(p, poly) {
  let best = 1e9
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length]
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2))
    const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
    if (d < best) best = d
  }
  return best
}
function densify(pts, step) {
  const out = [pts[0]]
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
    for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n])
  }
  return out
}
function diffSegments(g, block, cards, ids = ['front', 'back', 'sleeveR'], cardOfFn = null) {
  const by = Object.fromEntries(cards.map((c) => [c.id, c]))
  const dChest = Math.abs(by[1].diff) > 2 || Math.abs(g.measured.hemHalf - block.measured.hemHalf) > 2
  const dLen = Math.abs(by[4].diff) > 2
  const cardOf = (pieceId, edgeName) => {
    if (pieceId === 'sleeveR') return 5
    if (/^shoulder/.test(edgeName)) return 2
    if (/^armhole/.test(edgeName)) return 3
    if (edgeName === 'hem') return dLen ? 4 : 1
    if (/^side/.test(edgeName)) return dChest ? 1 : 4
    return null
  }
  const out = []
  for (const id of ids) {
    const pc = g.pieces.find((p) => p.id === id), bp = block.pieces.find((p) => p.id === id)
    const bpoly = densify(sampleEdges(bp, 3).flatMap((s) => s.pts), 4)
    const seenNo = new Set()
    for (const s of sampleEdges(pc, 3)) {
      const name = s.edge.id.split('.')[1]
      const card = (cardOfFn || cardOf)(id, name)
      if (!card) continue
      let run = []
      const flush = () => {
        if (run.length >= 2) {
          const key = card
          const mx = run.reduce((a, p) => a + p[0], 0) / run.length
          const no = seenNo.has(key) ? null : key
          if (no) seenNo.add(key)
          out.push({ pieceId: id, edge: s.edge.id, card, no, pts: run.map((p) => [+p[0].toFixed(1), +p[1].toFixed(1)]), lx: mx >= 0 ? 24 : -24, ly: 0 })
        }
        run = []
      }
      for (const p of densify(s.pts, 4)) { if (distToPoly(p, bpoly) > THRESH) run.push(p); else flush() }
      flush()
    }
  }
  return out
}

// ---------- 셔츠 차이 카드: 가슴 여유·어깨·진동·기장·소매 + 칼라 여유(칼라 − 몸 목둘레) (shirt-v1 7-1) ----------
function collarSentence(ease) {
  const c = ease / 10
  if (c < 0) return `칼라가 목보다 ${cm(-ease)}cm 작다. 단추를 잠그면 목을 조인다.`
  if (c < 0.5) return `칼라 여유 ${cm(ease)}cm. 목에 꼭 맞아 넥타이를 매기에는 답답하다.`
  if (c <= 2) return `칼라 여유 ${cm(ease)}cm. 손가락 하나가 들어가는 드레스 셔츠 기본 여유다(Simon 2%).`
  return `칼라 여유 ${cm(ease)}cm. 칼라가 목에서 떠서 단추를 잠가도 넥라인이 벌어진다.`
}
/** 여 몸의 셔츠 원형 = 그 몸의 여 레귤러(fits.mjs). 남은 표준 M 그대로(12/4) */
const womenBlocks = new Map()
function womenShirtBlock(body) {
  const key = JSON.stringify(body.measurements)
  if (!womenBlocks.has(key)) { const { buttons, ...input } = shirtFit(body, 'regular').input; womenBlocks.set(key, draftShirt(input, { svg: false, verify: false, body, options: buttons ? { buttons } : undefined }).garment) }
  return womenBlocks.get(key)
}
export function compareShirt(garment, { body } = {}) {
  const lab = labelOf(garment)
  if (lab) body = sizedBodyOf(body, lab)
  const block = body?.sex === 'f' ? womenShirtBlock(body) : lab ? sizedBlockGarment('shirt', lab) : blockGarment('shirt')
  const bm = (body || { measurements: { chest: 940, shoulderToShoulder: 450, hpsToWaistBack: 470, waistToSeat: 230, biceps: 300, neck: 375 } }).measurements
  const cur = garment.measured, blk = block.measured
  const seatDepth = bm.hpsToWaistBack + bm.waistToSeat
  const circ = (g) => 2 * g.chestHalf
  const easeC = circ(cur) - bm.chest, easeB = circ(blk) - bm.chest
  const dropC = (cur.shoulder - bm.shoulderToShoulder) / 2, dropB = (blk.shoulder - bm.shoulderToShoulder) / 2
  const colC = cur.collar - bm.neck, colB = blk.collar - bm.neck
  const cards = [
    { id: 1, key: 'chestEase', title: '가슴 여유', sub: '옷 가슴둘레 − 몸 가슴둘레', block: easeB, current: easeC, diff: easeC - easeB, sentence: chestSentence(easeC),
      extra: [{ label: '옷 가슴둘레', block: circ(blk), current: circ(cur) }, { label: '몸 가슴둘레', block: bm.chest, current: bm.chest }] },
    { id: 2, key: 'shoulderDrop', title: '어깨 드롭', sub: '한쪽 · 옷 어깨점 − 몸 어깨 끝', block: dropB, current: dropC, diff: dropC - dropB, sentence: dropSentence(dropC) },
    { id: 3, key: 'armholeDepth', title: '진동 깊이', sub: '목옆점 → 겨드랑이', block: blk.armholeDepth, current: cur.armholeDepth, diff: cur.armholeDepth - blk.armholeDepth, sentence: armholeSentence(cur.armholeDepth - blk.armholeDepth, cur.armholeDepth) },
    { id: 4, key: 'length', title: '기장', sub: '총장', block: blk.length, current: cur.length, diff: cur.length - blk.length, sentence: lengthSentence(cur.length, seatDepth) },
    { id: 5, key: 'sleeve', title: '소매', sub: '소매통 · 길이(커프 포함)', block: 2 * blk.bicepsHalf, current: 2 * cur.bicepsHalf, diff: 2 * (cur.bicepsHalf - blk.bicepsHalf),
      extra: [{ label: '소매통 여유(둘레−몸 위팔)', block: 2 * blk.bicepsHalf - bm.biceps, current: 2 * cur.bicepsHalf - bm.biceps }, { label: '소매길이', block: blk.sleeveLength, current: cur.sleeveLength }],
      sentence: sleeveSentence(2 * cur.bicepsHalf, cur.sleeveLength, 2 * (cur.bicepsHalf - blk.bicepsHalf), cur.sleeveLength - blk.sleeveLength) },
    { id: 6, key: 'collarEase', title: '칼라 여유', sub: '칼라 − 몸 목둘레', block: colB, current: colC, diff: colC - colB, sentence: collarSentence(colC) },
  ]
  for (const c of cards) { c.changed = Math.abs(c.diff) >= 3; c.text = {} }
  attachWhy(cards, 'shirt')
  const cardOfShirt = (pieceId, edgeName) => {
    if (pieceId === 'sleeveR') return 5
    if (/^neck/.test(edgeName)) return 6
    if (/^shoulder/.test(edgeName)) return 2
    if (/^armhole/.test(edgeName)) return 3
    if (edgeName === 'hem') return Math.abs(cards[3].diff) > 2 ? 4 : 1
    if (/^side/.test(edgeName)) return Math.abs(cards[0].diff) > 2 ? 1 : 4
    return null
  }
  return { cards, diffs: diffSegments(garment, block, cards, ['frontR', 'back', 'yoke', 'sleeveR'], cardOfShirt), block }
}
