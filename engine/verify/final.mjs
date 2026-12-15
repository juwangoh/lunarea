// 출력 전 최종 검사(12/3 E): PDF·CSV·작업지시서·1:1 SVG가 나가기 직전에, 설정값·저장된 판정이 아니라 최종 도면을 다시 재서 판정한다.
// 막는 것 = 제작 불가(A) 실패 + 계산 불가 + 출력물이 도면과 다름. 경고·착용·핏·표준 차이·요청한 치수와 다름은 막지 않고 같이 알려 준다.
// garment.verification(제도 때의 판정)은 읽지 않는다. 순수 JS(브라우저·Node).
import { verify } from './index.mjs'
import { verifyShirt } from './shirt.mjs'
import { verifyAll } from './all.mjs'
import { structureRows } from './structure.mjs'
import { measurePom } from './pom.mjs'
import { measureShirtPom } from './pom-shirt.mjs'
import { applyParts } from '../parts/index.mjs'
import { teeToIR } from '../draft/tee/to-ir.mjs'
import { shirtToIR } from '../draft/shirt/to-ir.mjs'
import { saTextFail } from '../draft/sa-text.mjs'
import { displayPieces } from '../draft/svg.mjs'

const IRS = { tshirt: (g) => teeToIR(g), shirt: (g) => shirtToIR(g, { stage: 'B' }) }
export class ReleaseError extends Error { constructor(release) { super(release.sentence); this.name = 'ReleaseError'; this.release = release } }

/**
 * @param g 최종 Garment · opts.body 몸(없으면 몸 검사만 빠짐) · opts.fabric { ribMaxStretchPct }(알면 제도 때와 같은 머리 통과 기준) · opts.parts 부품 목록 [{type,…}] · opts.artifact { svg?, sections?, csv?, techpack?, layout? }
 * @returns { ok, sentence, reasons:[{id, sentence}], warnings:[{id, cls, sentence}], request:[{id, sentence}] }
 */
export function finalCheck(g, { body = null, parts = [], fabric = null, artifact = null } = {}) {
  const reasons = [], warnings = [], request = [], add = (id, sentence) => { if (!reasons.some((r) => r.id === id || r.sentence === sentence)) reasons.push({ id, sentence }) }
  let rows = []
  try { rows = structureRows(g) } catch (e) { add('final.structure', `도면 구조를 읽지 못했다(${e.message})`) }
  for (const r of rows) if (r.status === 'fail') add(r.id, r.reason)
  const G = { ...g, verification: null }
  let ir = null, applied = null
  try { G.verification = (g.item === 'shirt' ? verifyShirt : verify)(G, { body, ...(fabric ? { fabric } : {}) }) } catch (e) { add('final.verify', `도면 검사를 마치지 못했다(${e.message})`) }
  try { if (parts.length) applied = applyParts(G, parts) } catch (e) { add('final.parts', `부품 자리를 계산하지 못했다(${e.message})`) }
  try { ir = IRS[g.item] ? IRS[g.item](G) : null; if (!ir) add('final.item', `품목 ${g.item}의 봉제 데이터를 만들 수 없다`) } catch (e) { if (!reasons.length) add('final.ir', `봉제 데이터를 만들지 못했다(${e.message})`) }
  if (ir) {
    try {
      const v = verifyAll(G, ir, { body, parts: applied })
      for (const c of v.classes.issues.A) c.status === 'fail' ? add(c.id, c.reason || c.name) : warnings.push({ id: c.id, cls: 'A', sentence: c.reason || c.name })
      for (const k of ['B', 'C']) for (const c of v.classes.issues[k]) warnings.push({ id: c.id, cls: k, status: c.status, sentence: c.reason || c.name })
      for (const c of v.classes.issues.R) request.push({ id: c.id, status: c.status, sentence: c.reason || c.name })
    } catch (e) { add('final.verifyAll', `봉제 검사를 마치지 못했다(${e.message})`) }
  }
  if (applied?.rejected?.length) for (const r of applied.rejected) add(`final.part.${r.id}`, `부품 ${r.id}를 놓을 수 없다: ${r.reason}`)
  if (artifact) for (const [id, s] of artifactFails(g, artifact)) add(id, s)
  const ok = !reasons.length, wear = warnings.filter((w) => w.cls === 'B' && w.status === 'fail').length // 꿰맬 수는 있지만 입기 어려운 실패(머리 통과 등): 막지 않고 따로 센다
  return { version: 'final-1', ok, sentence: ok ? `출력할 수 있다${warnings.length ? ` · 경고 ${warnings.length}` : ''}${wear ? ` · 입기 어려움 ${wear}` : ''}${request.length ? ` · 요청한 치수와 다름 ${request.length}` : ''}` : `출력을 멈췄다: ${reasons.slice(0, 3).map((r) => r.sentence).join(' / ')}${reasons.length > 3 ? ` 외 ${reasons.length - 3}건` : ''}`, reasons, warnings, request }
}
/** 통과하지 않으면 던진다(모듈 안 출력 함수용) */
export function assertRelease(g, o) { const r = finalCheck(g, o); if (!r.ok) throw new ReleaseError(r); return r }

// ---------- 출력물 ↔ 도면 ----------
const nums = (d) => (d.match(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g) || []).map(Number)
/** 조각 윤곽(배치 이동 포함)의 기대 숫자열: M x y, (C cp1 cp2 p | L p)… Z — svg.mjs와 별개로 만든다 */
function wantNums(pc, l) { const o = pc.outline, out = [o[0].x + l.dx, o[0].y + l.dy]; for (let i = 1; i <= o.length; i++) { const n = o[i % o.length]; for (const q of n.cp1 ? [n.cp1, n.cp2, n] : [n]) out.push(q.x + l.dx, q.y + l.dy) } return out }
export function drawnFails(g, svg, layout = g.layout) {
  const out = [], paths = [...svg.matchAll(/<path [^>]*?\bd="([^"]+)"/g)].map((m) => nums(m[1]))
  for (const id of displayPieces(g)) {
    const pc = g.pieces.find((p) => p.id === id), l = layout?.[id]
    if (!pc || !l) { out.push([`final.draw.${id}`, `출력에 조각 ${pc?.name || id}의 자리가 없다`]); continue }
    const w = wantNums(pc, l)
    if (!paths.some((p) => p.length === w.length && p.every((v, i) => Math.abs(v - w[i]) <= 0.06))) out.push([`final.draw.${id}`, `출력된 ${pc.name} 선이 도면과 다르다(빠졌거나 크기·모양이 바뀜)`])
  }
  return out
}
function rootFails(svg, what) {
  const m = svg.match(/^<svg[^>]*\bwidth="([\d.]+)mm"[^>]*\bheight="([\d.]+)mm"[^>]*\bviewBox="([^"]+)"/)
  const v = m?.[3].split(/\s+/).map(Number)
  return m && Math.abs(v[2] - m[1]) < 0.2 && Math.abs(v[3] - m[2]) < 0.2 ? [] : [['final.scale', `${what}의 크기가 mm 1:1이 아니다`]]
}
function nestedFails(svg) { // 타일 안쪽 svg: 폭·높이 = viewBox(축척 1)
  const bad = [...svg.matchAll(/<svg x="[^"]*" y="[^"]*" width="([\d.]+)" height="([\d.]+)" viewBox="([^"]+)"/g)].filter((m) => { const v = m[3].split(/\s+/).map(Number); return Math.abs(v[2] - m[1]) > 0.2 || Math.abs(v[3] - m[2]) > 0.2 })
  return bad.length ? [['final.scale', '타일 안 그림의 축척이 1:1이 아니다']] : []
}
export function artifactFails(g, a) {
  const out = []
  if (a.svg) out.push(...rootFails(a.svg, '1:1 SVG'), ...drawnFails(g, a.svg, a.layout), ...(a.tile || /data-test-square="100"/.test(a.svg) ? [] : [['final.square', '10cm 시험칸이 없다']]))
  if (a.sections) { const t = a.sections.filter((s) => /data-tile=/.test(s)); const all = t.map((s) => s.replace(/^<section[^>]*>/, '')); if (!all.length) out.push(['final.tiles', '인쇄할 쪽이 없다']); for (const s of all) out.push(...rootFails(s, 'A4 쪽'), ...nestedFails(s)); if (all[0]) out.push(...drawnFails(g, all[0], a.layout)); if (!a.sections.some((s) => /data-cover=/.test(s) && /data-test-square="100"/.test(s))) out.push(['final.square', '10cm 시험칸이 없다']) }
  if (a.techpack) out.push(...techpackFails(g, a.techpack))
  if (a.csv != null) out.push(...csvFails(g, a.csv))
  if (a.cutCsv != null) out.push(...cutCsvFails(g, a.cutCsv))
  return out
}
/** 작업지시서 데이터 ↔ 도면: 조각 수량·결과 POM 값 */
export function techpackFails(g, tp) {
  const out = []
  for (const p of g.pieces) {
    const t = tp.pieces?.find((x) => x.id === p.id)
    if (!t) out.push([`final.tp.${p.id}`, `작업지시서에 조각 ${p.name}이(가) 없다`])
    else if (t.qty !== (p.cut?.count ?? 1) || t.grainDeg !== (p.grain?.angle ?? 0)) out.push([`final.tp.${p.id}`, `작업지시서의 ${p.name} 수량·결이 도면과 다르다`])
    else { const w = saTextFail(t.sa, g, p); if (w) out.push([`final.tp.sa.${p.id}`, `작업지시서: ${w}`]) }
  }
  let pm = null
  try { pm = g.item === 'shirt' ? measureShirtPom(g) : measurePom(g) } catch (e) { out.push(['final.tp.pom', `치수를 다시 재지 못했다(${e.message})`]) }
  if (pm) for (const r of tp.pom || []) if (pm[r.key] == null || Math.abs(pm[r.key] - r.valueMm) > 0.06) out.push([`final.tp.${r.key}`, `작업지시서의 ${r.name} ${r.valueMm}mm가 도면에서 잰 ${pm[r.key] == null ? '없음' : pm[r.key].toFixed(1) + 'mm'}와 다르다`])
  return out
}
/** CSV 글 → 줄마다 칸 목록(따옴표 처리) */
function parseCsv(text) {
  const rows = [[]]; let cell = '', q = false
  const t = String(text).replace(/^﻿/, '')
  for (let i = 0; i < t.length; i++) {
    const c = t[i]
    if (q) { if (c === '"' && t[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c }
    else if (c === '"') q = true
    else if (c === ',') { rows.at(-1).push(cell); cell = '' }
    else if (c === '\n') { rows.at(-1).push(cell.replace(/\r$/, '')); cell = ''; rows.push([]) }
    else cell += c
  }
  rows.at(-1).push(cell.replace(/\r$/, ''))
  return rows
}
/** 작업지시서 CSV ↔ 도면: '조각 목록' 표의 이름·수량·결·변별 시접 */
export function csvFails(g, csv) {
  const R = parseCsv(csv), i = R.findIndex((r) => r[0] === '조각' && r[1] === '수량'), out = []
  if (i < 0) return [['final.csv', 'CSV에 조각 목록이 없다']]
  const list = []; for (let k = i + 1; k < R.length && R[k][0]; k++) list.push(R[k])
  for (const p of g.pieces) {
    const r = list.find((x) => x[0] === p.name)
    if (!r || +r[1] !== (p.cut?.count ?? 1)) { out.push([`final.csv.${p.id}`, `CSV의 ${p.name} 줄이 도면과 다르다`]); continue }
    if (/^가로/.test(r[3]) !== ((p.grain?.angle ?? 0) === 90)) out.push([`final.csv.grain.${p.id}`, `CSV의 ${p.name} 결 방향이 도면과 다르다`])
    const w = saTextFail(r[4], g, p); if (w) out.push([`final.csv.sa.${p.id}`, `CSV: ${w}`])
  }
  return out
}
/** 앱 재단표 CSV(조각,장수,원단,골선,시접 cm,메모) ↔ 재단표·도면: 줄 수·이름·장수·심지·골선·변별 시접 */
export function cutCsvFails(g, csv) {
  const R = parseCsv(csv).filter((r) => r.length > 1 || r[0]), out = []
  if (R[0]?.[0] !== '조각' || R[0]?.[1] !== '장수') return [['final.cut', '재단표 CSV의 형식이 다르다']]
  const P = (id) => g.pieces.find((p) => p.id === id)
  const want = g.cutList ? g.cutList.map((r) => ({ name: r.name, n: r.count, inter: r.fabric === 'interfacing', fold: !!r.onFold, p: P(r.piece) })) : g.pieces.filter((p) => !p.mirrorOf).map((p) => ({ name: p.name, n: g.pieces.filter((x) => x.id === p.id || x.mirrorOf === p.id).reduce((t, x) => t + (x.cut?.count ?? 1), 0), inter: false, fold: !!p.cut?.onFold, p }))
  if (R.length - 1 !== want.length) out.push(['final.cut.rows', `재단표 CSV가 ${R.length - 1}줄로, 도면의 ${want.length}줄과 다르다`])
  for (const w of want) {
    const r = R.slice(1).find((x) => x[0] === w.name)
    if (!r) { out.push([`final.cut.${w.name}`, `재단표 CSV에 ${w.name} 줄이 없다`]); continue }
    if (+r[1] !== w.n) out.push([`final.cut.n.${w.name}`, `재단표 CSV의 ${w.name} 장수 ${r[1]}이 도면 ${w.n}장과 다르다`])
    if ((r[2] === '심지') !== w.inter || (r[3] === '골선') !== w.fold) out.push([`final.cut.kind.${w.name}`, `재단표 CSV의 ${w.name} 원단·골선이 도면과 다르다`])
    const s = w.inter ? (r[4] === '—' ? null : '심지 줄에 시접이 있다') : w.p ? saTextFail(r[4], g, w.p) : null
    if (s) out.push([`final.cut.sa.${w.name}`, `재단표 CSV: ${s}`])
  }
  return out
}
