// 부품 라이브러리 ② 1차(5종): 형식·등록·검사·적용. 설계: docs/master-engine-v2-1202.md 3절, 지시서 docs/parts-1202.md
// 부품은 품목을 모른다(hosts만). 원본 하나 = 입력값 + parts:[{type,id,params,place}]. 이 폴더는 기존 엔진 파일을 고치지 않는다.
//
// PartDef { type, label, hosts, render, defaults(params,g,ctx)→params, defaultPlace(params,g,ctx)→place, requires?(part,ctx)→거부 문장|null,
//           draft(params,g,id,parent?)→{pieces,marks}, attach(params,place,host,ctx)→{footprint,fps,seams,points,…},
//           ops(rp,g)→[{op,before,…}], bom(rp,g)→[{name,spec,qty,basis}], rules:[(rp,g,others)→검사줄|null] }
// place = { piece, xMm, yMm, mirror?, anchor? }  — 호스트 조각 좌표(mm). 의미는 부품별(defaultPlace 주석).
import { patchPocket } from './patchPocket.mjs'
import { pocketFlap } from './pocketFlap.mjs'
import { buttons } from './buttons.mjs'
import { rivet } from './rivet.mjs'
import { label } from './label.mjs'
import { buildHost, res, D01 } from './common.mjs'
import { TRIMS } from './trims.mjs'

export const PARTS = { patchPocket, pocketFlap, buttons, rivet, label }
/** 12/6 B: 끌어다 놓기 팔레트의 새 부자재(단추 한 개·심지·넥 테이프)까지 합친 등록부. PARTS(기존 5종 목록·디테일 카드)는 그대로 */
export const ALL_PARTS = { ...PARTS, ...TRIMS }
export { TRIMS }
export const partDefs = () => Object.values(PARTS).map((d) => ({ type: d.type, label: d.label, hosts: d.hosts, render: d.render, rules: d.rules.length, hasPiece: d.type !== 'buttons' && d.type !== 'rivet' }))
export { D01 }

const NAMES = { patchPocket: '포켓', pocketFlap: '플랩', buttons: '단추', rivet: '리벳', label: '라벨', button: '단추', fusing: '심지', neckTape: '넥 테이프' }

/**
 * @param garment draftTee/draftShirt의 garment
 * @param parts [{type, id?, params?, place?}]
 * @returns {{pieces, marks, seams, ops, bom, checks, rejected, parts, summary, links}}
 */
export function applyParts(garment, parts = []) {
  const list = parts.map((p, i) => ({ ...p, id: p.id || `${p.type}${i + 1}` }))
  const ctx = { garment, parts: list, raw: (id) => list.find((p) => p.id === id), get: (id) => resolve(id) }
  const done = new Map(), rejected = [], checks = []
  const reject = (p, reason) => { rejected.push({ id: p.id, type: p.type, reason }); checks.push(res({ id: `${p.id}.host`, name: `${NAMES[p.type] || p.type}: 놓을 수 있는 곳`, value: 0, unit: '', basis: 'geometry', status: 'fail', expect: '놓을 수 있음', reason, partId: p.id })) ; return null }
  function resolve(id) {
    if (done.has(id)) return done.get(id)
    done.set(id, null)
    const p = ctx.raw(id); if (!p) return null
    const def = ALL_PARTS[p.type]
    if (!def) return reject(p, `모르는 부품 종류 '${p.type}'입니다.`)
    const why = def.requires?.(p, ctx)
    if (why) return reject(p, why)
    const params = def.defaults(p.params || {}, garment, ctx)
    const parent = params.pocketId ? resolve(params.pocketId) : null
    if (params.pocketId && !parent) return reject(p, `붙을 포켓(${params.pocketId})이 거부되었거나 없어 ${NAMES[p.type]}도 놓을 수 없습니다.`)
    const place = { ...def.defaultPlace(params, garment, { ...ctx, get: (i) => resolve(i) }), ...(p.place || {}) }
    const host = buildHost(garment, place.piece)
    if (!host) return reject(p, `호스트 조각 '${place.piece}'이(가) 이 옷에 없습니다.`)
    const rp = { id: p.id, type: p.type, label: `${NAMES[p.type] || p.type} ${p.id}`, params, place, host, parent, parentId: parent?.id, def }
    try { rp.geom = def.attach(params, place, host, { ...ctx, get: (i) => resolve(i) }) } catch (e) { return reject(p, `위치를 계산하지 못했습니다(${e.message}).`) }
    if (parent) rp.parentFp = parent.geom.footprint
    rp.draft = def.draft(params, garment, p.id, parent)
    done.set(id, rp)
    return rp
  }
  list.forEach((p) => resolve(p.id))
  const rps = list.map((p) => done.get(p.id)).filter(Boolean)

  const pieces = [], marks = [], seams = [], ops = [], bom = []
  for (const rp of rps) {
    rp.draft.pieces.forEach((pc) => pieces.push({ ...pc, partId: rp.id, host: { piece: rp.host.id, anchor: rp.place } }))
    rp.draft.marks.forEach((m) => marks.push({ ...m, partId: rp.id }))
    rp.geom.points.forEach((m) => marks.push({ ...m, partId: rp.id, piece: rp.host.id }))
    rp.geom.seams.forEach((s) => seams.push({ ...s, id: `${rp.id}.${s.kind}`, partId: rp.id }))
    rp.def.ops(rp, garment).forEach((o) => ops.push({ ...o, partId: rp.id }))
    rp.def.bom(rp, garment).forEach((b) => bom.push({ ...b, partId: rp.id }))
    for (const rule of rp.def.rules) {
      const r = rule(rp, garment, rps)
      for (const c of [].concat(r || [])) checks.push({ ...c, id: `${rp.id}.${c.id}`, partId: rp.id })
    }
  }
  // 같은 이름·규격 합치기
  const merged = []
  for (const b of bom) {
    const m = merged.find((x) => x.name === b.name && x.spec === b.spec)
    if (m) { m.qty += b.qty; m.partIds.push(b.partId) } else merged.push({ ...b, partIds: [b.partId] })
  }
  const summary = { pass: 0, warn: 0, fail: 0, info: 0 }
  checks.forEach((c) => { summary[c.status] = (summary[c.status] || 0) + 1 })
  // B 통합 링크: 단추 부품이 기존 옵션 buttons에 연결되는 값(개수만 엔진 입력, 간격은 엔진 계산값이라 불일치 표시)
  const bt = rps.find((r) => r.type === 'buttons')
  const links = bt ? { options: { buttons: bt.params.count }, engineSpacingMm: garment.derived?.buttonSpacingMm ?? null, partSpacingMm: bt.params.spacingMm } : {}
  return { pieces, marks, seams, ops, bom: merged, checks, rejected, parts: rps.map((r) => ({ id: r.id, type: r.type, params: r.params, place: r.place, host: r.host.id, footprint: r.geom.fps })), summary, links }
}
