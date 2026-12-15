// Q 12/15 무거운 읽기 계산(그레이딩 · 사이즈별 브랜드 비교 · 검증 보고서)을 서버와 방문자 브라우저가 같은 함수로 계산한다.
//   서버(app/server.mjs /api/grade · /api/grade/brands · /api/verify-all)는 상태 파일에서 문맥을 만들어 부르고,
//   브라우저(app/calc-worker.js)는 GET /api/calc-ctx로 같은 문맥을 받아 부른다 → 같은 입력 · 같은 코드 · 같은 응답(JSON 바이트).
//   Render 무료(0.1 CPU)에서 /api/grade 30~41초 · verify-all 17~29초 동안 서버 하나가 막혀 정적 JS까지 502가 나던 것(12/15 R 점검)을 없애려고.
// 문맥 ctx = { v, rec(버전 레코드), fabricId(상태 원단), bodyId(상태 몸), gradeSource(상태 그레이딩 기준), trimPieces(서버 부자재 조각 스위치) }
// 질의 sp = URLSearchParams(서버 요청 주소의 것과 같은 글자 — 값의 타입까지 같게 문자열 그대로 넘긴다)
import { itemOf } from '../draft/index.mjs'
import { getBody } from '../body/presets.mjs'
import { applyParts } from '../parts/index.mjs'
import { loadSpec } from '../edit/index.mjs'
import { verifyAll } from '../verify/all.mjs'
import { rangeFor } from '../verify/range-cache.mjs'
import { draftRec, withParts } from './view.mjs'

// 12/11 D2: 그레이딩 기준 = 상태 gradeSource(티만, 'ks' 포함) → 없으면 옛 규칙(브랜드 핏을 적용한 버전이면 그 브랜드) → null(KS)
export const gradeSourceOf = (gradeSource, rec, item) => (item !== 'tshirt' ? null : gradeSource || (rec?.fit?.id || null))

/** GET /api/grade 한 벌 → { code, body } (서버 응답과 같은 상태 코드 · 본문) */
export async function gradeCalc(ctx, sp) {
  const { v, rec } = ctx
  const { gradeReport } = await import('../grade/report.mjs')
  const item = itemOf(rec.item)
  // 12/6 브랜드 핏 화면: ?source=ks|<브랜드 핏 id>. 없으면 상태 그레이딩 기준 → 옛 규칙(브랜드를 적용한 옛 버전이면 그 브랜드)
  const srcQ = sp.get('source') ?? gradeSourceOf(ctx.gradeSource, rec, item)
  const bodyQ = { body: getBody(ctx.bodyId) } // 12/11 D2 결정 17: 검증 몸 = 작업대 몸(남 기본 몸이면 gradeReport가 무시 → 예전 바이트)
  const szQ = sp.get('sizes') === 'all' ? { sizes: 'all' } : {} // 12/11 N1: XS~XXL
  const common = { item, options: rec.options, size: sp.get('size') || (rec.input?.sizeLabel ? undefined : 'M'), widthCm: sp.get('width') || 150, fabricId: ctx.fabricId }
  let r
  if (srcQ == null || srcQ === '' || srcQ === 'ks') r = gradeReport(rec.input, { ...common, ...szQ, ...bodyQ, ...(srcQ === 'ks' ? { source: 'ks' } : {}) })
  else { try { r = gradeReport(rec.input, { ...common, source: srcQ, ...szQ, ...bodyQ }) } catch (e) { return { code: 400, body: { error: String(e.message || e) } } } }
  return { code: r.error ? 400 : 200, body: { ...r, v, ...(ctx.gradeSource ? { gradeSource: ctx.gradeSource } : {}) } }
}

/** GET /api/grade/brands → { code, body }. 티만 */
export async function brandsCalc(ctx, sp) {
  const { v, rec } = ctx
  if (itemOf(rec.item) !== 'tshirt') return { code: 400, body: { error: '셔츠는 브랜드 비교가 없어요(KS 규칙만).' } }
  const { brandSizeCompare } = await import('../grade/brands.mjs')
  try { return { code: 200, body: { ...brandSizeCompare(rec, { size: sp.get('size') || rec.input?.sizeLabel || 'M', source: gradeSourceOf(ctx.gradeSource, rec, 'tshirt') || 'ks', body: getBody(ctx.bodyId), fabricId: ctx.fabricId }), v } } } catch (e) { return { code: 400, body: { error: String(e.message || e) } } }
}

/** GET · POST /api/verify-all → 본문 { v, bodyId, report }. simResult가 있으면 V3 toile까지 */
export async function verifyAllCalc(ctx, simResult = null) {
  const { v, rec } = ctx
  const body = getBody(ctx.bodyId), item = itemOf(rec.item)
  const g = withParts(draftRec(rec, { svg: false, fabricId: ctx.fabricId, body }).garment, rec, ctx.trimPieces !== false).garment // = viewOf(그 버전).garment
  const spec = await loadSpec(item)
  let range = null, rangeNote = null
  try { range = rangeFor(g, { sex: body?.sex === 'f' ? 'f' : 'm' }) } catch (e) { rangeNote = `대기: 체형 스윕 실패(${e.message})` }
  const parts = rec.parts || [], applied = parts.length ? applyParts(g, parts) : null // 부품 규칙 · 부착 솔기가 make 줄에 들어간다
  return { v, bodyId: ctx.bodyId, report: verifyAll(g, spec.toIR(g), { body, simResult, guards: spec.guards, handles: spec.handles, fabric: spec.fabric(g), range, rangeNote, parts: applied }) }
}
