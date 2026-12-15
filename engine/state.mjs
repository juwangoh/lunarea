// 상태·이력: 파일로 저장한다(state/current.json, state/history/vNNN.json). 지우면 초기화.
// MCP 서버와 앱 서버가 같은 파일을 보므로, 어느 쪽에서 바꿔도 앱이 따라간다.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { draftTee, draft, itemOf, DEFAULT_FABRIC, fabricPreset } from './draft/index.mjs'
import { compareToBlock, blockGarment } from './draft/compare.mjs'
import { bodies, getBody, DEFAULT_BODY } from './body/presets.mjs'
import { applyChange, measuredToInput, applyShirtChange, checkOption } from './modify.mjs'
import { applyParts } from './parts/index.mjs'
import { partsTrimData } from './parts/merge.mjs'
import { partPieceList, partsTrim3d, trimPiecesEnvOn } from './parts/pieces.mjs' // 12/14 T1: 부자재 패턴 조각 목록 · 3D 그리는 층(천에 붙는 오버레이) 데이터
import { editParts as editPartsList } from './parts/edit.mjs'

// 품목(셔츠 v1, docs/shirt-v1.md 7-2): 버전 레코드·상태에 item('tshirt' 기본)·options. 없으면 tshirt로 읽는다(옛 상태 호환).
const recItem = (rec) => itemOf(rec?.item)
import { fabricFor, fabOf } from './draft/fabric-pick.mjs' // P 12/15: 사진 카피 브라우저 계산과 같은 규칙(옮김, 내용 그대로)
const draftRec = (rec, o) => draft(recItem(rec), rec.input, { ...o, fabricId: fabOf(recItem(rec), o.fabricId), options: rec.options })

export const stateDir = () => path.resolve(process.env.PATTERN_STATE_DIR || fileURLToPath(new URL('../state/', import.meta.url))) // 12/15 W: .pathname은 Windows에서 /C:/… · 한글 %인코딩으로 깨짐
const cur = () => path.join(stateDir(), 'current.json')
const hist = (v) => path.join(stateDir(), 'history', `v${String(v).padStart(3, '0')}.json`)
const write = (f, o) => { fs.mkdirSync(path.dirname(f), { recursive: true }); const tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(o)); fs.renameSync(tmp, f) }

export function readState() {
  try { return JSON.parse(fs.readFileSync(cur(), 'utf8')) } catch { return null }
}
export function readVersion(v) {
  try { return JSON.parse(fs.readFileSync(hist(v), 'utf8')) } catch { return null }
}
const event = (type, source, extra = {}) => ({ type, source, at: Date.now(), ...extra })

function save(state, ev) { state.event = ev; state.updatedAt = Date.now(); write(cur(), state); return state }

/** 새 패턴 생성 → v(N+1). 새 세션처럼 이력을 비우지는 않는다(생성도 하나의 버전) */
export function createPattern(input, { source = 'chat', fabricId, bodyId, label, item, options } = {}) {
  const prev = readState()
  const it = itemOf(item)
  const fab = fabricFor(it, fabricId, prev?.fabricId)
  const r = draft(it, input, { svg: false, fabricId: fab, body: getBody(bodyId || prev?.bodyId), options })
  if (r.errors?.length) return { ok: false, errors: r.errors }
  const v = (prev?.versions?.length || 0) + 1
  const rec = { v, parent: prev?.current || null, ts: Date.now(), source, kind: 'create', label: label || (v === 1 ? '처음 만들기' : '새로 만들기'), input, ok: r.validation.ok }
  if (it === 'shirt') { rec.item = 'shirt'; rec.options = r.garment.options } // 티셔츠 레코드는 기존 형식 그대로(item 없음 = tshirt)
  write(hist(v), rec)
  const state = { current: v, bodyId: bodyId || prev?.bodyId || DEFAULT_BODY, fabricId: fab, versions: [...(prev?.versions || []), meta(rec)], originV: prev?.originV || v }
  if (prev?.gradeSource && it === 'tshirt') state.gradeSource = prev.gradeSource // 12/11 D5: 그레이딩 기준은 세션 상태라 새 패턴에도 유지(셔츠는 서버가 무시하니 티만 이어 받음)
  if (it === 'shirt' || prev?.item) state.item = it
  // 처음 패턴(빨간 선 겹쳐 보기용)은 마지막 '새로 만들기' 버전
  state.originV = v
  save(state, event('create', source, { v }))
  return { ok: true, state, result: r }
}
const meta = (rec) => ({ v: rec.v, parent: rec.parent, ts: rec.ts, source: rec.source, kind: rec.kind, label: rec.label, ok: rec.ok, ...(rec.item ? { item: rec.item } : {}) })
/** 부품 목록(부품 통합 B): 말 수정·당기기·옵션 변경으로 새 버전이 쌓여도 직전 버전의 parts를 이어 받는다(rec.parts가 있으면 그 값) */
function carryParts(state, rec) {
  carryFit(state, rec)
  if ('parts' in rec) return
  const prev = state.current ? readVersion(state.current) : null
  if (prev?.parts?.length && recItem(prev) === recItem(rec)) rec.parts = prev.parts
}
/** 브랜드 핏(12/10 P1, '선정 = 적용'): 브랜드를 적용한 버전 rec.fit = { id, base(KS 기준 입력), rows, adjust }. 뒤에 쌓이는 티 버전은 이어 받는다(그레이딩 편차 출처가 유지되게).
 *  rec.fitSet이 있으면(브랜드·KS를 직접 고른 버전) 이어 받지 않는다. 이전 버전에 fit이 없으면 레코드는 예전과 같다 */
function carryFit(state, rec) {
  if (rec.fitSet) { delete rec.fitSet; return }
  if ('fit' in rec) return
  const prev = state.current ? readVersion(state.current) : null
  if (prev?.fit && recItem(prev) === 'tshirt' && recItem(rec) === 'tshirt') rec.fit = prev.fit
}
/** 새 버전 쌓기(공통) */
function pushVersion(state, rec, source) {
  carryParts(state, rec)
  write(hist(rec.v), rec)
  state.versions.push(meta(rec)); state.current = rec.v
  if (rec.item || state.item) state.item = recItem(rec)
  save(state, event('modify', source, { v: rec.v }))
}

export function modifyPattern(change, { source = 'chat' } = {}) {
  const state = readState()
  if (!state) return { ok: false, ask: '아직 만든 패턴이 없습니다. 먼저 패턴을 만들어 주세요.' }
  const rec0 = readVersion(state.current)
  const item = recItem(rec0)
  if (change?.option) return setOption(change.option, { source })
  if (item === 'shirt') {
    const r0 = draftRec(rec0, { svg: false, fabricId: state.fabricId, verify: false })
    const a = applyShirtChange(rec0.input, r0.garment.input.mm, r0.measured, change)
    if (!a.ok) return a
    const r = draft('shirt', a.input, { svg: false, fabricId: state.fabricId, body: getBody(state.bodyId), options: rec0.options })
    if (r.errors?.length) return { ok: false, ask: r.errors.join(' / ') }
    const rec = { v: state.versions.length + 1, parent: state.current, ts: Date.now(), source, kind: 'modify', label: a.label, input: a.input, ok: r.validation.ok, change, item: 'shirt', options: rec0.options }
    pushVersion(state, rec, source)
    return { ok: true, state, result: r, label: a.label, validation: r.validation }
  }
  const r0 = draftTee(rec0.input, { svg: false, fabricId: fabOf('tshirt', state.fabricId) })
  const a = applyChange(rec0.input, r0.measured, change)
  if (!a.ok) return a
  const r = draftTee(a.input, { svg: false, fabricId: fabOf('tshirt', state.fabricId), body: getBody(state.bodyId) })
  if (r.errors?.length) return { ok: false, ask: r.errors.join(' / ') }
  const v = state.versions.length + 1
  const rec = { v, parent: state.current, ts: Date.now(), source, kind: 'modify', label: a.label, input: a.input, ok: r.validation.ok, change }
  carryParts(state, rec); write(hist(v), rec)
  state.versions.push(meta(rec)); state.current = v
  if (state.item) state.item = 'tshirt'
  save(state, event('modify', source, { v }))
  return { ok: true, state, result: r, label: a.label, validation: r.validation }
}
/** 셔츠 스타일 바꾸기(새 버전): { key: backStyle|cuffStyle|buttons, value } — 티셔츠면 되묻기 */
export function setOption({ key, value } = {}, { source = 'chat' } = {}) {
  const state = readState()
  if (!state?.current) return { ok: false, ask: '아직 만든 패턴이 없습니다. 먼저 패턴을 만들어 주세요.' }
  const rec0 = readVersion(state.current)
  if (recItem(rec0) !== 'shirt') return { ok: false, ask: '스타일 옵션(뒤 박스 플리트·커프 모양·단추 수)은 셔츠에만 있습니다. 지금 패턴은 티셔츠입니다. 셔츠를 새로 만들까요?' }
  const c = checkOption(key, value)
  if (!c.ok) return c
  const options = { ...(rec0.options || {}), [c.key]: c.value }
  const r = draft('shirt', rec0.input, { svg: false, fabricId: state.fabricId, body: getBody(state.bodyId), options })
  if (r.errors?.length) return { ok: false, ask: r.errors.join(' / ') }
  const rec = { v: state.versions.length + 1, parent: state.current, ts: Date.now(), source, kind: 'modify', label: c.label, input: rec0.input, ok: r.validation.ok, change: { option: { key: c.key, value: c.value } }, item: 'shirt', options: r.garment.options }
  pushVersion(state, rec, source)
  return { ok: true, state, result: r, label: c.label, validation: r.validation }
}
/** 슬라이더 '적용'처럼 입력 전체를 새 버전으로 쌓는다 */
export function applyInput(input, { source = 'direct', label = '직접 조정', options, fit } = {}) {
  const state = readState()
  if (!state?.current) return { ok: false, ask: '아직 만든 패턴이 없습니다.' }
  const rec0 = readVersion(state.current)
  if (recItem(rec0) === 'shirt') {
    const opts = { ...(rec0.options || {}), ...(options || {}) }
    const r = draft('shirt', input, { svg: false, fabricId: state.fabricId, body: getBody(state.bodyId), options: opts })
    if (r.errors?.length) return { ok: false, ask: r.errors.join(' / ') }
    const rec = { v: state.versions.length + 1, parent: state.current, ts: Date.now(), source, kind: 'modify', label, input, ok: r.validation.ok, item: 'shirt', options: r.garment.options }
    pushVersion(state, rec, source)
    return { ok: true, state, result: r, label, validation: r.validation }
  }
  const r = draftTee(input, { svg: false, fabricId: fabOf('tshirt', state.fabricId), body: getBody(state.bodyId) })
  if (r.errors?.length) return { ok: false, ask: r.errors.join(' / ') }
  const v = state.versions.length + 1
  const rec = { v, parent: state.current, ts: Date.now(), source, kind: 'modify', label, input, ok: r.validation.ok }
  if (fit !== undefined) { rec.fitSet = true; if (fit) rec.fit = fit } // 브랜드 핏 적용(fit 객체) · KS로 되돌리기(null) — 둘 다 이어 받기 없음
  carryParts(state, rec); write(hist(v), rec)
  state.versions.push(meta(rec)); state.current = v
  save(state, event('modify', source, { v }))
  return { ok: true, state, result: r, label, validation: r.validation }
}
/** 지금(또는 v) 버전의 부품 목록 [{type,id,params,place}] */
export function partsOf(state = readState(), v) { const rec = state?.current ? readVersion(v ?? state.current) : null; return rec?.parts || [] }
/** 부품 추가·이동·제거(새 버전, 이력 문장 예: '가슴 포켓 추가 (좌, CF에서 7cm)'). 단추 개수가 바뀌면 엔진 입력(options.buttons)도 함께 */
export function editParts(action, { source = 'app' } = {}) {
  const state = readState()
  if (!state?.current) return { ok: false, ask: '아직 만든 패턴이 없습니다. 먼저 패턴을 만들어 주세요.' }
  const rec0 = readVersion(state.current), item = recItem(rec0)
  const g0 = draftRec(rec0, { svg: false, fabricId: state.fabricId, verify: false, body: getBody(state.bodyId) }).garment
  const e = editPartsList(g0, rec0.parts || [], action)
  if (!e.ok) return e
  let options = rec0.options
  if (e.options) {
    if (item !== 'shirt') return { ok: false, ask: '단추 개수는 셔츠에만 있습니다.' }
    const c = checkOption('buttons', e.options.buttons)
    if (!c.ok) return c
    options = { ...(rec0.options || {}), buttons: c.value }
  }
  const r = draftRec({ ...rec0, options }, { svg: false, fabricId: state.fabricId, body: getBody(state.bodyId) })
  if (r.errors?.length) return { ok: false, ask: r.errors.join(' / ') }
  const rec = { v: state.versions.length + 1, parent: state.current, ts: Date.now(), source, kind: 'modify', label: e.label, input: rec0.input, ok: r.validation.ok, change: { parts: action }, parts: e.parts }
  if (item === 'shirt') { rec.item = 'shirt'; rec.options = r.garment.options }
  pushVersion(state, rec, source)
  const applied = applyParts(r.garment, e.parts)
  return { ok: true, state, label: e.label, validation: r.validation, parts: e.parts, applied, touched: e.touched }
}
/** 지금(또는 v) 버전 garment에 부품을 적용한 결과 */
export function appliedParts(garment, parts) { return parts?.length ? applyParts(garment, parts) : null }
/** 지금 버전의 품목('tshirt'|'shirt') */
export function currentItem(state = readState()) { return state?.current ? recItem(readVersion(state.current)) : itemOf(state?.item) }
export function checkout(v, { source = 'app' } = {}) {
  const state = readState(); if (!state) return { ok: false, ask: '아직 만든 패턴이 없습니다.' }
  if (!state.versions.some((x) => x.v === v)) return { ok: false, ask: `v${v}이 없습니다.` }
  state.current = v
  save(state, event('revert', source, { v }))
  return { ok: true, state }
}
export function undo({ source = 'chat' } = {}) {
  const state = readState(); if (!state) return { ok: false, ask: '아직 만든 패턴이 없습니다.' }
  const m = state.versions.find((x) => x.v === state.current)
  if (!m?.parent) return { ok: false, ask: '더 되돌릴 이력이 없습니다.' }
  if (m.kind === 'create') return { ok: false, ask: '이 패턴의 처음이에요. 이전 작업은 아카이브에서 열 수 있어요.' }   // 12/14: 새 패턴의 처음에서 멈춤(이전 프로젝트로 넘어가지 않게)
  state.current = m.parent
  save(state, event('undo', source, { v: m.parent }))
  return { ok: true, state }
}
export function setBody(bodyId, { source = 'chat' } = {}) {
  if (!bodies[bodyId]) return { ok: false, ask: `몸 프리셋은 ${Object.keys(bodies).join(', ')} 중에서 고릅니다.` }
  const state = readState() || { current: null, versions: [], fabricId: 'cot-sj-170' }
  state.bodyId = bodyId
  save(state, event('body', source))
  return { ok: true, state }
}
/** 12/11 D2 그레이딩 기준(편차 출처): 'ks' 또는 브랜드 핏 id. 패턴(버전)은 바꾸지 않는 설정이라 버전을 쌓지 않는다(몸 고르기와 같은 상태 값).
 *  새 패턴을 만들어도 유지된다(D5, createPattern이 이어 받음). 티만 쓰고 셔츠는 서버가 무시(브랜드 시드가 티셔츠뿐) */
export function setGradeSource(id, { source = 'chat', valid } = {}) {
  const state = readState(); if (!state?.current) return { ok: false, ask: '아직 만든 패턴이 없습니다.' }
  const v = id == null || id === '' ? 'ks' : String(id)
  if (v !== 'ks' && valid && !valid.includes(v)) return { ok: false, ask: `그레이딩 기준은 ks, ${valid.join(', ')} 중에서 고릅니다.` }
  if ((state.gradeSource || 'ks') === v) return { ok: true, same: true, state }
  if (v === 'ks') delete state.gradeSource; else state.gradeSource = v
  save(state, event('grade-source', source, { id: v }))
  return { ok: true, state }
}
export function reset() { fs.rmSync(stateDir(), { recursive: true, force: true }) }

/** 화면에 필요한 전부: 상태, Garment, 검증, 비교, 처음 패턴 */
export function viewOf(state = readState(), { svg = false, lite = false } = {}) {
  if (!state || !state.current) return { state: state || { current: null, versions: [], bodyId: DEFAULT_BODY }, empty: true, bodies: bodyList() }
  const rec = readVersion(state.current)
  const body = getBody(state.bodyId)
  const item = recItem(rec)
  const r = draftRec(rec, { svg: false, fabricId: state.fabricId, body })
  if (lite) return { input: rec.input, garment: withParts(r.garment, rec).garment } // P 12/15 사진 카피: 패턴 · 입력만(비교 카드 · 처음 패턴 겹쳐 보기 생략). garment는 아래 전체 응답과 같은 길로 만든다
  const cmp = compareToBlock(r.garment, { body })
  let origin = state.originV && state.originV !== state.current ? readVersion(state.originV) : null
  if (origin && recItem(origin) !== item) origin = null // 처음 패턴이 다른 품목이면 겹쳐 보지 않는다
  const originGarment = origin ? draftRec(origin, { svg: false, fabricId: state.fabricId, body }).garment : null
  const out = { state, version: rec, input: rec.input, garment: r.garment, validation: r.validation, ms: r.ms, cards: cmp.cards, diffs: cmp.diffs, block: cmp.block, origin: originGarment, bodies: bodyList(), bodyId: state.bodyId }
  if (item === 'shirt') { out.item = 'shirt'; out.options = r.garment.options } // 티셔츠 응답은 기존 형식 그대로
  if (rec.parts?.length) { // 부품이 있을 때만 필드가 생긴다(없으면 응답은 예전과 같다). partsTrim = 3D 그리는 층 데이터(garment.partsTrim)
    out.parts = rec.parts
    const ap = withParts(r.garment, rec).ap; out.partsSummary = ap.summary; out.partsRejected = ap.rejected
  }
  return out
}
/** 부품이 있는 버전이면 garment에 3D 그리는 층 데이터를 붙인다(viewOf 전체 · lite 공용) */
function withParts(garment, rec) {
  if (!rec.parts?.length) return { garment, ap: null }
  const ap = applyParts(garment, rec.parts)
  const t = partsTrimData(ap); if (t) garment.partsTrim = t
  const t3 = partsTrim3d(garment, ap); if (t3) garment.partsTrim3d = t3 // 12/14 T1: 끄기는 화면 ?trim3d=0(그리는 층만 안 씀)
  if (trimPiecesEnvOn()) { const pp = partPieceList(garment, ap); if (pp.length) garment.partPieces = pp } // 12/14 T1: 끄기 LUNAREA_TRIMPIECES=0 · 화면 ?trimpieces=0
  return { garment, ap }
}
/** 슬라이더 미리보기: 상태를 바꾸지 않고 그려 본다. item·options는 선택(셔츠) */
export function preview(input, body, { item, options, fabricId, lite = false } = {}) {
  const it = itemOf(item)
  const r = draft(it, input, { svg: false, body, options, fabricId: it === 'shirt' ? fabricFor('shirt', fabricId) : fabricId })
  if (r.errors?.length) return { ok: false, errors: r.errors }
  if (lite) return { ok: true, garment: r.garment, validation: r.validation } // P 12/15 사진 카피: 비교 카드 생략(garment는 같다)
  const cmp = compareToBlock(r.garment, { body })
  return { ok: true, garment: r.garment, validation: r.validation, cards: cmp.cards }
}
export function viewOfVersion(v) {
  const rec = readVersion(v); if (!rec) return null
  const state = readState()
  return { garment: draftRec(rec, { svg: false, fabricId: state?.fabricId }).garment, rec }
}
export { getBody }
import fs2 from 'node:fs'
/** 원단 목록(겉감만). item을 주면 그 품목용만(shirt = 우븐, tshirt = 니트). 셔츠 화면용 type·weave·items 필드를 더한다 */
export const fabricList = (item) => JSON.parse(fs2.readFileSync(new URL('./fabric/presets.json', import.meta.url), 'utf8')).presets.filter((p) => p.role !== 'trim')
  .filter((p) => !item || (p.items || [p.type === 'woven' ? 'shirt' : 'tshirt']).includes(itemOf(item)))
  .map((p) => ({ id: p.id, name: p.name, fiber: p.fiber, gsm: p.gsm, knit: p.knit, type: p.type || 'knit', ...(p.weave ? { weave: p.weave } : {}), items: p.items || ['tshirt'], ...(p.drapePct != null ? { drapePct: p.drapePct } : {}) }))
export const bodyList = () => Object.values(bodies).map((b) => ({ id: b.id, label: b.label, short: b.short, sex: b.sex, measurements: b.measurements, shape: b.shape, posture: b.posture }))
export { measuredToInput, blockGarment, itemOf }
