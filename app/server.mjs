// 패턴 앱 서버: http://localhost:4317 — 정적 파일, /api/*, /events(SSE). MCP 서버와 같은 프로세스에서도, 단독으로도 돈다.
import './env.mjs' // 12/15 W: .env를 먼저 읽는다(이미 설정된 환경 변수가 우선)
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as S from '../engine/state.mjs'
import { parseSentence, parseShirtSentence } from '../engine/modify.mjs'
import { renderSvg } from '../engine/draft/svg.mjs'
import { draftTee } from '../engine/draft/index.mjs'
import { verifyWithTeagan } from '../engine/verify/index.mjs'
import { renderPrintSvg, tilePages } from '../engine/verify/print.mjs'
import { buildTechpack, techpackCsv } from '../engine/draft/techpack.mjs'
import { techpackSection, techpackSpecSections, printDocument } from '../engine/draft/techpack-html.mjs'
import { printSections } from '../engine/verify/print-sheet.mjs'
import { finalCheck } from '../engine/verify/final.mjs' // 출력 전 최종 검사(12/3 E)
import { loadSpec, solveDrag, handleList } from '../engine/edit/index.mjs' // ⑦ 편집 층(마스터 엔진 v2 갈래 2): /api/handles · /api/drag
import { repairRequest } from '../engine/repair/request.mjs' // 자동 수정(G): POST /api/repair(읽기 전용)
import { verifyAll } from '../engine/verify/all.mjs' // ⑧ 검증 엔진: /api/verify-all(읽기 전용)
import { applyParts } from '../engine/parts/index.mjs' // 부품 통합 B: /api/parts
import { partsDefs } from '../engine/parts/edit.mjs'
import { garmentToDxf } from '../engine/export/dxf.mjs' // AAMA 스타일 DXF(R12, mm): GET /api/export/dxf
import { exportGarment, svgWithParts, trimPiecesEnvOn } from '../engine/parts/pieces.mjs' // 12/14 T1: 부자재 패턴 조각 · 몸판 자리 표시를 출력에(끄기: ?trimpieces=0 · 쿠키 trimpieces=0 · LUNAREA_TRIMPIECES=0)
import { seamAllowanceOutline, sampleEdges } from '../engine/draft/sa.mjs'
import { brandOf, brandHead } from '../engine/draft/brand.mjs' // 12/14 B1: 출력 머리말 서비스 브랜드(?brand=papaya). 없으면 lunarea = 예전 바이트 · 파일 이름
import { rangeFor } from '../engine/verify/range-cache.mjs' // V0 체형 스윕 — 패턴 입력 해시로 캐시
import { gradeCalc, brandsCalc, verifyAllCalc } from '../engine/calc/api.mjs' // Q 12/15: 그레이딩 · 브랜드 비교 · 검증 보고서 = 브라우저 계산(app/calc-worker.js)과 같은 함수
import { draftRec, withParts } from '../engine/calc/view.mjs'
import crypto from 'node:crypto'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
/** 12/14 T1 스위치: 부자재 패턴 조각을 출력에 넣을지(요청 ?trimpieces=0 · 화면이 심는 쿠키 trimpieces=0 · 환경 변수 LUNAREA_TRIMPIECES=0이면 끔) */
/** 12/14 B1: 출력 요청의 서비스 브랜드(화면이 papaya 모드일 때만 ?brand=papaya를 붙인다) · 파일 이름 앞머리 */
const brandQ = (url) => brandOf(url.searchParams.get('brand'))
const stemOf = (b) => (b === 'papaya' ? 'papaya-slice' : 'lunarea')
const trimPiecesOn = (req, url) => trimPiecesEnvOn() && url.searchParams.get('trimpieces') !== '0' && !/(?:^|;\s*)trimpieces=0(?:;|$)/.test(req.headers.cookie || '')
/** 출력용 Garment: 부품이 있고 스위치가 켜졌으면 부자재 조각 + 몸판 자리 표시를 더한 사본, 아니면 그대로 */
const outGarment = (g, parts, on) => (on && parts?.length ? exportGarment(g, applyParts(g, parts)) : g)
// 12/15 W: 포트 우선순위 = 명령줄 --port N(또는 --port=N, 전시장 `npm start -- --port {port}`) → PORT → 예전 PATTERN_PORT → 4317
const argPort = (() => { const a = process.argv, i = a.findIndex((x) => x === '--port' || x.startsWith('--port=')); if (i < 0) return undefined; return a[i].includes('=') ? a[i].split('=')[1] : a[i + 1] })()
export const PORT = Number(argPort || process.env.PORT || process.env.PATTERN_PORT || 4317)
export const HOST = process.env.HOST || '127.0.0.1' // 웹 호스팅(Render 등)은 HOST=0.0.0.0
// 12/15 N2: 작업지시서 날짜는 이 기기 날짜(한국 시각). toISOString은 UTC라 00:00~09:00에 하루 전 날짜가 찍혔다(출력 표제란 날짜와 어긋남)
const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' }
const PUBLIC = ['app', 'engine/draft', 'engine/body', 'engine/sim', 'engine/ir', 'engine/verify', 'engine/parts', 'engine/color', 'engine/grade', 'engine/edit', 'engine/fabric', 'engine/modify.mjs', 'engine/calc', 'engine/sweep', 'engine/fit', 'engine/export/dxf.mjs', 'data/fit', 'engine/state.mjs', 'engine/repair', 'engine/export/sewing-pdf.mjs', 'engine/export/pdf-writer.mjs']   // L 12/16 engine/state.mjs · engine/repair · engine/export(제작 PDF 쪽 수): ?local=1 브라우저 엔진(app/local/engine-worker.js)이 이 파일(api)을 그대로 읽는다. engine/ir: 시뮬 워커가 SimGarment 어댑터(to-legacy.mjs)를 읽는다. engine/verify: 출처 이름표(sources.mjs)를 화면 각주가 읽는다(읽기 전용 정적 파일). P 12/15 engine/edit · engine/fabric · engine/modify.mjs(핸들 선언이 읽음): 사진 카피를 방문자 브라우저(Worker)에서 계산할 때 읽는다. Q 12/15 engine/calc · engine/sweep(체형 스윕 몸) · engine/fit · engine/export/dxf.mjs(그레이딩 표 다각형) · data/fit(브랜드 시드): 그레이딩 · 검증을 브라우저에서 계산할 때 읽는다
const log = (...a) => console.error('[앱 서버]', ...a)

const clients = new Set()
let lastSent = 0
const broadcast = () => {
  const st = S.readState()
  if (!st || st.updatedAt === lastSent) return
  lastSent = st.updatedAt
  const data = JSON.stringify({ event: st.event, current: st.current, bodyId: st.bodyId, updatedAt: st.updatedAt })
  for (const c of clients) c.write(`event: state\ndata: ${data}\n\n`)
}

// 12/11 D2: 그레이딩 기준 = 상태 gradeSource(티만, 'ks' 포함) → 없으면 옛 규칙(브랜드 핏을 적용한 버전이면 그 브랜드) → null(KS)
const gradeSourceOf = (st, rec, item) => (item !== 'tshirt' ? null : st?.gradeSource || (rec?.fit?.id || null))
// 12/11 D2 결정 15·17: 작업대 몸이 남 기본 몸(designer-m)이 아니면 그레이딩에 bodyBase로 넘김(검증 몸·여 깃 걸음). 남 기본이면 빈 값(예전 바이트)
const bodyBaseOf = (st) => { const b = S.getBody(st?.bodyId); return b?.measurements && b.id !== 'designer-m' ? { bodyBase: b } : {} }
const json = (res, code, obj) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)) }
const body = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { try { ok(JSON.parse(b || '{}')) } catch { ok({}) } }) })
// 보기용 그림에 '1:1 아님'을 파일 안(글자 + 속성)에 적는다
const notToScale = (svg) => { const vb = svg.match(/viewBox="([^"]+)"/)?.[1].split(/\s+/).map(Number) || [0, 0]; return svg.replace(/^<svg /, '<svg data-scale="not-1:1" ').replace(/<\/svg>\s*$/, `<text x="${vb[0] + 12}" y="${vb[1] + 30}" font-family="Pretendard,sans-serif" font-size="22" font-weight="600" fill="#111">1:1 아님 — 보기용(재단에 쓰지 마세요)</text></svg>`) }
// 출력 전 최종 검사에 걸리면 파일 대신 이유 문장을 준다(422). 경고는 막지 않는다
const blocked = (res, rel) => json(res, 422, { ok: false, blocked: true, error: rel.sentence, reasons: rel.reasons, warnings: rel.warnings, request: rel.request })
// P 12/15 사진 카피 속도: 같은 상태(current.json 내용이 같으면 같은 버전 · 몸 · 원단)의 화면 데이터는 한 번만 그린다.
//   한 번 확정(/api/apply)마다 화면이 /api/state · /api/verify · /api/parts/defs를 따로 불러 같은 패턴을 세 번 그렸고, 연 탭 수만큼 늘었다.
//   버전 파일은 쓰고 나면 바뀌지 않으므로 상태 글이 같으면 결과도 같다. 상태 문자열을 열쇠로 마지막 하나만 기억한다(메모리 늘지 않음)
let memo = { key: null }
function viewMemo(st) {
  const key = JSON.stringify(st ?? null)
  if (memo.key !== key) memo = { key }
  return memo
}
const memoView = (m, st) => { if (!m.view) { m.view = S.viewOf(st); m.stateStr = JSON.stringify(m.view) } return m.view } // 문자열을 먼저 굳혀 둔다(뒤 계산이 garment를 건드려도 /api/state 응답은 그대로)
const viewJson = () => S.viewOf()
const sendStr = (res, str, code = 200) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(str) }
// Q 12/15 무거운 읽기 계산(그레이딩 · 브랜드 비교 · 검증 보고서) 문맥: 브라우저 계산(GET /api/calc-ctx → app/calc-worker.js)과 서버가 같은 값으로 engine/calc/api.mjs를 부른다
const calcCtx = (st, v) => ({ v, rec: S.readVersion(v), fabricId: st.fabricId, bodyId: st.bodyId, gradeSource: st.gradeSource, trimPieces: trimPiecesEnvOn() })
// 같은 문맥 · 같은 질의면 다시 계산하지 않는다(버전 레코드는 쓰고 나면 바뀌지 않음 — 레코드 글 전체를 열쇠에 넣어 상태가 새로 시작돼 번호가 겹쳐도 섞이지 않게). 최근 32개
const heavy = new Map()
async function heavyMemo(kind, ctx, q, run) {
  const key = crypto.createHash('sha1').update(JSON.stringify([kind, ctx.v, ctx.rec, ctx.fabricId ?? null, ctx.bodyId ?? null, ctx.gradeSource ?? null, ctx.trimPieces, q])).digest('hex')
  if (heavy.has(key)) { const hit = heavy.get(key); heavy.delete(key); heavy.set(key, hit); return hit }
  const out = await run(), hit = { code: out.code, str: JSON.stringify(out.body) }
  heavy.set(key, hit); if (heavy.size > 32) heavy.delete(heavy.keys().next().value)
  return hit
}
// 출력용 garment(화면 viewOf와 같은 garment — 비교 카드 · 처음 패턴은 그리지 않는다). Q 12/15: print · DXF · 제작 PDF가 쓰던 S.viewOf 전체 대신(결과 바이트 동일, 계산만 줄임)
const outView = (st, v) => { const rec = S.readVersion(v), g = withParts(draftRec(rec, { svg: false, fabricId: st.fabricId, body: S.getBody(st.bodyId) }).garment, rec).garment; return { garment: g, ...(rec.parts?.length ? { parts: rec.parts } : {}) } }
// print.pdf: Chromium을 띄우는 데 무료 서버에서 20초 넘게 걸린다 → 같은 버전 · 같은 질의 · 같은 날짜면 만든 PDF를 다시 준다(최근 6개). 같은 PDF를 동시에 두 번 만들지 않고, 서로 다른 PDF도 한 번에 하나씩(메모리 512MB 안)
const pdfMemo = new Map(), pdfFlight = new Map()
let pdfQueue = Promise.resolve()
function pdfOnce(key, make) {
  if (pdfMemo.has(key)) return Promise.resolve(pdfMemo.get(key))
  if (pdfFlight.has(key)) return pdfFlight.get(key)
  const p = (pdfQueue = pdfQueue.catch(() => {}).then(make)).then((c) => { pdfMemo.set(key, c); if (pdfMemo.size > 6) pdfMemo.delete(pdfMemo.keys().next().value); return c }).finally(() => pdfFlight.delete(key))
  pdfFlight.set(key, p)
  return p
}
const LOCAL_RUN = new Set(['/api/print.pdf', '/api/export/pdf']) // L 12/16: ?local=1에서도 서버가 만드는 출력(Chromium · 큰 PDF)
// 화면이 다시 그릴 데이터: 변경 결과 + 새 상태
const done = (res, r, extra = {}) => json(res, r.ok ? 200 : 200, { ok: !!r.ok, ask: r.ask, errors: r.errors, label: r.label, validation: r.validation, ...extra })

export async function api(req, res, url) { // L 12/16: ?local=1이면 방문자 브라우저 Worker(app/local/engine-worker.js)도 이 함수를 그대로 부른다
  const p = url.pathname
  if (req.method === 'GET' && p === '/api/state') {
    // ?v=N: 그 버전 기준의 같은 형식 응답(읽기 전용, 저장된 상태는 바꾸지 않는다). v가 없으면 기존과 같다.
    const q = url.searchParams.get('v')
    if (q == null) {
      const st = S.readState(), m = viewMemo(st)
      if (url.searchParams.get('lite') === '1') { // P 12/15 사진 카피 고리: 패턴 · 입력만(비교 카드 · 처음 패턴 겹쳐 보기 생략). 전체를 이미 그렸으면 그 garment
        if (!m.liteStr) { const lv = m.view ? (m.view.empty ? m.view : { input: m.view.input, garment: m.view.garment }) : S.viewOf(st, { lite: true }); m.liteStr = JSON.stringify(lv.empty ? lv : { ...lv, ctx: photoCtx(st) }) } // ctx = 브라우저 계산용 문맥
        return sendStr(res, m.liteStr)
      }
      memoView(m, st); return sendStr(res, m.stateStr)
    }
    const st = S.readState(), n = Number(q)
    if (!st || !Number.isInteger(n) || !st.versions?.some((x) => x.v === n)) return json(res, 404, { error: `v${q} 버전이 없습니다` })
    return json(res, 200, S.viewOf({ ...st, current: n }))
  }
  if (req.method === 'GET' && p.startsWith('/api/thumb/')) {
    const v = S.viewOfVersion(Number(p.split('/').pop().replace(/\.svg$/, '')))
    if (!v) return json(res, 404, { error: 'no version' })
    res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' })
    return res.end(renderSvg(v.garment, { showGrid: false, showSA: false, showLabels: false, pad: 20, width: 320 }))
  }
  if (req.method === 'GET' && p === '/api/verify') {
    // 엔진 v2 검증 리포트(읽기 전용, 상태는 바꾸지 않는다). ?v=N 그 버전 · ?teagan=1 Teagan 교차 포함(수백 ms)
    // ?print=svg 1:1 출력 SVG(mm 단위 + 10cm 칸) · ?print=tile&page=N A4 타일 한 쪽(겹침 10mm, + 맞춤 표시)
    const st = S.readState(), q = url.searchParams.get('v')
    const v = q == null ? st?.current : Number(q)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: q == null ? '패턴이 없습니다' : `v${q} 버전이 없습니다` })
    const print = url.searchParams.get('print'), teagan = url.searchParams.get('teagan') === '1'
    const m = viewMemo(st)
    if (v === st.current && !print && !teagan && m.verifyStr) return sendStr(res, m.verifyStr)
    const view = v === st.current && !print && !teagan ? memoView(m, st) : S.viewOf({ ...st, current: v }) // 인쇄 · Teagan은 예전처럼 따로 그린다
    const g = view.garment
    if (print === 'svg' || print === 'tile') {
      let svg = null
      const check = { body: S.getBody(st.bodyId), parts: S.partsOf(st, v) }, rel = finalCheck(g, check)
      if (!rel.ok) return blocked(res, rel)
      if (print === 'svg') svg = renderPrintSvg(g, { check })
      else { const pages = tilePages(g, { check }), n = Number(url.searchParams.get('page') || 1); svg = pages[n - 1]; if (!svg) return json(res, 404, { error: `쪽 ${n}이 없습니다(1~${pages.length})` }) }
      res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'no-store' })
      return res.end(svg)
    }
    let report = g.verification
    if (teagan && g.item !== 'shirt') { // Teagan 교차는 티셔츠만
      const body = S.getBody(st.bodyId)
      report = await verifyWithTeagan(g, (i) => draftTee(i, { svg: false, verify: false }).garment, { body, validation: view.validation })
    }
    // summary: 화면 칩용 읽기 전용 요약. total = 판정 대상(통과+경고+실패, info 제외) = report.line의 "검증 N"과 같은 수
    const rs = report.summary
    const out = JSON.stringify({ v, bodyId: st.bodyId, summary: { total: rs.pass + rs.warn + rs.fail, pass: rs.pass, warn: rs.warn, fail: rs.fail }, report })
    if (v === st.current && !teagan) m.verifyStr = out
    return sendStr(res, out)
  }
  // ⑦ 편집 층(docs/master-engine-v2-1202.md 1절). 읽기(/api/handles)와 쓰기(/api/drag commit:true)를 나눈다. 기존 API는 그대로
  if (req.method === 'GET' && p === '/api/handles') {
    const ctx = await editCtx()
    if (!ctx) return json(res, 404, { error: '패턴이 없습니다' })
    return json(res, 200, { v: ctx.v, ...handleList(ctx.spec, ctx) })
  }
  if (req.method === 'GET' && p === '/api/verify-all') {
    // ⑧ 한 보고서 {make, wear, toile, range}(읽기 전용). ?v=N 그 버전. range = 체형 스윕(캐시)
    const st = S.readState(), q = url.searchParams.get('v')
    const v = q == null ? st?.current : Number(q)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: q == null ? '패턴이 없습니다' : `v${q} 버전이 없습니다` })
    const ctx = calcCtx(st, v), hit = await heavyMemo('verify-all', ctx, null, async () => ({ code: 200, body: await verifyAllCalc(ctx, null) }))
    return sendStr(res, hit.str, hit.code)
  }
  // Q 12/15 브라우저 계산 문맥(읽기 전용): ?v=N 그 버전. 그레이딩 · 브랜드 비교 · 검증 보고서를 방문자 브라우저(app/calc-worker.js)가 서버와 같은 함수(engine/calc/api.mjs)로 계산할 때 받는 값 전부
  if (req.method === 'GET' && p === '/api/calc-ctx') {
    const st = S.readState(), q = url.searchParams.get('v')
    const v = q == null ? st?.current : Number(q)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: q == null ? '패턴이 없습니다' : `v${q} 버전이 없습니다` })
    return json(res, 200, calcCtx(st, v))
  }
  if (req.method === 'GET' && p === '/api/release') {
    // 출력 전 최종 검사 결과(읽기 전용): { v, ok, sentence, reasons, warnings, request }. ?v=N 그 버전
    const st = S.readState(), q = url.searchParams.get('v'), v = q == null ? st?.current : Number(q)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: q == null ? '패턴이 없습니다' : `v${q} 버전이 없습니다` })
    return json(res, 200, { v, ...finalCheck(S.viewOf({ ...st, current: v }).garment, { body: S.getBody(st.bodyId), parts: S.partsOf(st, v) }) })
  }
  if (req.method === 'GET' && p === '/api/parts/defs') {
    // 부품 종류·기본값·지금 놓을 수 있는지 + 지금 놓인 부품(읽기 전용). ?v=N 그 버전
    const st = S.readState(), q = url.searchParams.get('v')
    const v = q == null ? st?.current : Number(q)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: q == null ? '패턴이 없습니다' : `v${q} 버전이 없습니다` })
    const m = viewMemo(st)
    if (v === st.current && m.defsStr) return sendStr(res, m.defsStr)
    const view = v === st.current ? memoView(m, st) : S.viewOf({ ...st, current: v })
    const out = JSON.stringify({ v, ...partsDefs(view.garment, S.partsOf(st, v)) })
    if (v === st.current) m.defsStr = out
    return sendStr(res, out)
  }
  if (req.method === 'GET' && p === '/api/fabrics') return json(res, 200, S.fabricList(url.searchParams.get('item') || undefined)) // ?item=shirt|tshirt 선택(없으면 전부)
  if (req.method === 'GET' && p === '/api/bodies') return json(res, 200, S.bodyList())
  if (req.method === 'GET' && p === '/api/pattern.svg') {
    const v = viewJson()
    if (v.empty) return json(res, 404, { error: '패턴이 없습니다' })
    let svg = renderSvg(v.garment, { showDims: true, pad: 40, bg: '#ffffff', width: 2000 })
    if (v.parts?.length && trimPiecesOn(req, url)) svg = svgWithParts(svg, outGarment(v.garment, v.parts, true), { seamAllowanceOutline, sampleEdges }) // 12/14 T1
    res.writeHead(200, { 'content-type': 'image/svg+xml; charset=utf-8', 'content-disposition': 'attachment; filename="pattern-v' + v.state.current + '-not-1to1.svg"', 'x-pattern-scale': 'not-1:1' })
    return res.end(notToScale(svg))
  }
  // 작업지시서·인쇄 묶음(읽기 전용, 상태는 바꾸지 않는다): /api/techpack[.csv|.html] · /api/print.html · /api/print.pdf  (?v=N 그 버전 · ?mode=bundle|pattern)
  if (req.method === 'GET' && /^\/api\/(techpack(\.csv|\.html)?|print\.(html|pdf))$/.test(p)) {
    const st = S.readState(), q = url.searchParams.get('v')
    const v = q == null ? st?.current : Number(q)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: q == null ? '패턴이 없습니다' : `v${q} 버전이 없습니다` })
    const pkey = p === '/api/print.pdf' ? JSON.stringify([v, S.readVersion(v), st.fabricId ?? null, st.bodyId ?? null, [...url.searchParams].sort(), trimPiecesOn(req, url), localDay()]) : null // Q 12/15: 같은 버전 · 질의 · 날짜(작업지시서 날짜)면 같은 PDF
    if (pkey && pdfMemo.has(pkey)) { const c = pdfMemo.get(pkey); res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': c.disp, 'cache-control': 'no-store' }); return res.end(c.buf) } // 이미 만든 PDF: 검사 · 작업지시서도 다시 만들지 않는다(같은 입력이라 결과 같음)
    const view = outView(st, v), g = view.garment
    const meta = st.versions.find((x) => x.v === v)
    const check = { body: S.getBody(st.bodyId), parts: view.parts || [] }, rel = finalCheck(g, check)
    if (!rel.ok) return blocked(res, rel)
    const labQ = (k) => { const x = String(url.searchParams.get(k) || '').split(',').map(Number); return x.length === 3 && x.every(Number.isFinite) ? x : null }  // P2 색: 화면이 고른 Lab(없으면 기본). 패턴·상태는 읽지도 바꾸지도 않는다
    const color = { fabric: { lab: labQ('fc'), name: (url.searchParams.get('fn') || '').slice(0, 20) || null }, stitch: { lab: labQ('sc'), name: (url.searchParams.get('sn') || '').slice(0, 20) || null } }
    const tp = buildTechpack(g, { color, body: S.bodyList().find((b) => b.id === st.bodyId), fabricInfo: S.fabricList(g.item).find((f) => f.id === g.fabric?.presetId), version: { v, label: meta?.label }, parts: view.parts || [], date: localDay(), trimPieces: trimPiecesOn(req, url) })
    const mode = url.searchParams.get('mode') === 'pattern' ? 'pattern' : 'bundle'
    const brand = brandQ(url), stem = stemOf(brand)
    const file = (ext) => `${stem}-${g.item}-v${v}${mode === 'pattern' ? '-pattern' : ''}.${ext}`
    if (!tp.release.ok) return blocked(res, tp.release)
    if (p === '/api/techpack') return json(res, 200, tp)
    if (p === '/api/techpack.csv') { res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${stem}-${g.item}-v${v}-techpack.csv"`, 'cache-control': 'no-store' }); return res.end(techpackCsv(tp, { brand })) }
    if (p === '/api/techpack.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(printDocument([techpackSection(tp, { brand }), ...techpackSpecSections(tp, { brand })], { title: `${brandHead(brand)} 작업지시서` })) }
    const html = printDocument([...(mode === 'bundle' ? [techpackSection(tp, { brand }), ...techpackSpecSections(tp, { brand })] : []), ...printSections(g, { check })], { title: `${brandHead(brand)} ${tp.title.itemName} v${v}` })
    if (p === '/api/print.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return res.end(html) }
    const { printHtml, htmlToPdf } = await import('../engine/verify/print-pdf.mjs') // puppeteer-core는 PDF 요청 때만 불러온다
    const disp = `attachment; filename="${file('pdf')}"`
    const pdf = (await pdfOnce(pkey, async () => ({ buf: await htmlToPdf(printHtml(g, tp, { mode, check, brand })), disp }))).buf
    res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': disp, 'cache-control': 'no-store' })
    return res.end(pdf)
  }
  // 공장·CLO·유카캐드용 DXF(읽기 전용, 상태 불변): ?v=N 그 버전 · ?size=M 글자에 적을 사이즈 · ?sa=0 시접 없는 컷선. 출력 전 최종 검사에 걸리면 422
  if (req.method === 'GET' && p === '/api/export/dxf') {
    const st = S.readState(), q = url.searchParams.get('v')
    const v = q == null ? st?.current : Number(q)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: q == null ? '패턴이 없습니다' : `v${q} 버전이 없습니다` })
    const view = outView(st, v), g = view.garment
    const rel = finalCheck(g, { body: S.getBody(st.bodyId), parts: view.parts || [] })
    if (!rel.ok) return blocked(res, rel)
    const out = garmentToDxf(outGarment(g, view.parts, trimPiecesOn(req, url)), { size: url.searchParams.get('size') || 'M', sa: url.searchParams.get('sa') !== '0', brand: brandQ(url) }) // 12/14 T1: 부자재 조각 · 자리 표시
    res.writeHead(200, { 'content-type': 'application/dxf', 'content-disposition': `attachment; filename="${stemOf(brandQ(url))}-${g.item}-v${v}.dxf"`, 'cache-control': 'no-store', 'x-dxf-pieces': String(out.pieces.length) })
    return res.end(out.dxf)
  }
  // 제작용 패턴 PDF(12/11 N2, 읽기 전용·상태 불변): ?kind=a4|letter|a0|projector · ?v=N · ?sizes=one(기본, 지금 패턴 한 사이즈)|all(그레이딩 사이즈 겹침)|S,M,L
  //  · ?base=M 지금 패턴의 사이즈 이름 · ?weight=thin|mid|thick(프로젝터 흰 선 0.5·1·1.5mm) · ?info=1 쪽 수만 JSON. 출력 전 최종 검사에 걸리면 422
  if (req.method === 'GET' && p === '/api/export/pdf') {
    const st = S.readState(), q = url.searchParams.get('v')
    const v = q == null ? st?.current : Number(q)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: q == null ? '패턴이 없습니다' : `v${q} 버전이 없습니다` })
    const view = outView(st, v), g = view.garment
    const rel = finalCheck(g, { body: S.getBody(st.bodyId), parts: view.parts || [] })
    if (!rel.ok) return blocked(res, rel)
    const rec = S.readVersion(v), P = await import('../engine/export/sewing-pdf.mjs') // L 12/16: 상태 읽기는 첫 await 전에(POST /api/local/run이 보낸 상태로 계산할 때 동기 구간에서 다 읽힘)
    const kind = url.searchParams.get('kind') || 'a4', info = url.searchParams.get('info') === '1'
    if (!info && !P.PDF_KINDS.includes(kind)) return json(res, 400, { error: `kind는 ${P.PDF_KINDS.join('·')} 중 하나입니다` })
    const Z = await import('../engine/draft/sizes.mjs') // 지금 패턴의 사이즈 이름: 시작 03에서 고른 사이즈(input.sizeLabel, N1) · 없으면 M
    const base = String(url.searchParams.get('base') || Z.sizeLabelOf(rec?.input) || 'M').replace(/[^A-Za-z0-9]/g, '').slice(0, 4) || 'M'
    const sq = url.searchParams.get('sizes') || 'one'
    let garments = { [base]: g }, sizes = [base], unavailable = null, unavailableEn = null
    if (sq !== 'one') {
      const G = await import('../engine/grade/index.mjs'), item = S.itemOf(rec.item)
      const all = G.ALL_SIZES || G.SIZES
      let want = sq === 'all' ? all : sq.split(',').map((s) => s.trim().toUpperCase()).filter((s) => all.includes(s))
      if (!want.length) return json(res, 400, { error: `sizes는 one·all 또는 ${all.join(',')} 중에서 고릅니다` })
      const source = gradeSourceOf(st, rec, item) || undefined // /api/grade와 같은 규칙(12/11 D2: 그레이딩 기준 → 옛 브랜드 적용 버전)
      const bb = bodyBaseOf(st) // 12/11 D2 결정 15·17: 여 몸이면 깃 걸음 1cm · 검증 몸 = 작업대 몸(남 기본 몸이면 빈 값 = 예전 그대로)
      const grade = (sz) => (item === 'shirt' ? G.gradeShirt(rec.input, { sizes: sz, options: rec.options, fabricId: st.fabricId, verify: false, source, ...bb }) : G.gradeTee(rec.input, { sizes: sz, fabricId: st.fabricId, verify: false, source, ...bb }))
      let set = grade(want)
      // 12/11 R4c(R4b와 같은 방식): 기준이 아닌 사이즈 몇 개만 못 만들면(예: 여 셔츠 XS 깃 범위 밖) 그 사이즈를 빼고 나머지로 만든다. 기준 사이즈를 못 만들거나 모르는 형식이면 예전처럼 400
      if (set.errors) {
        const bad = {}
        for (const e of set.errors) { const m = /^([A-Z]+): (.*)$/s.exec(e); if (m && want.includes(m[1])) bad[m[1]] = m[2] }
        const left = want.filter((s) => !bad[s])
        if (Object.keys(bad).length === set.errors.length && !bad[base] && left.length) {
          const again = grade(left)
          if (!again.errors) {
            const R = await import('../engine/grade/report.mjs')
            unavailable = Object.fromEntries(want.filter((s) => bad[s]).map((s) => [s, R.unavailableReason(bad[s], item === 'shirt')]))
            unavailableEn = Object.fromEntries(want.filter((s) => bad[s]).map((s) => [s, R.unavailableReasonEn(bad[s])]))
            set = again; want = left
          }
        }
      }
      if (set.errors) return json(res, 400, { error: set.errors.join(' / ') })
      sizes = all.filter((s) => want.includes(s) || s === base)
      garments = Object.fromEntries(sizes.map((s) => [s, s === base ? g : set.drafts[s].garment])) // 기준 사이즈는 검사를 통과한 지금 패턴 그대로
    }
    if (trimPiecesOn(req, url) && view.parts?.length) garments = Object.fromEntries(Object.entries(garments).map(([s, gg]) => [s, outGarment(gg, view.parts, true)])) // 12/14 T1: 사이즈마다 그 패턴에 부자재를 다시 놓는다(크기 고정 [가정] · 자리만 사이즈별)
    const set = P.patternSet(garments, { sizes, base }), meta = { item: g.item, v, ...(brandQ(url) === 'papaya' ? { brand: 'papaya' } : {}) }
    if (unavailableEn) set.unavailable = unavailableEn // 12/11 R4c: PDF 1쪽 범례 아래 'XS NOT DRAFTED - 이유' 한 줄(없으면 키 없음 → 바이트 동일)
    if (info) return json(res, 200, { v, sizes, base, pages: P.sewingPdfPages(set), ...(unavailable ? { unavailable } : {}) })
    const out = P.sewingPdf(kind, set, meta, { weight: url.searchParams.get('weight') || 'mid' })
    const tag = sizes.length > 1 ? sizes.join('') : sizes[0]
    res.writeHead(200, { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${stemOf(brandQ(url))}-${g.item}-v${v}-${tag}-${kind}.pdf"`, 'cache-control': 'no-store', 'x-pdf-pages': String(out.pages) })
    return res.end(out.pdf)
  }
  // 그레이딩 S~XL + 요척(12/6 묶음 C, 화면은 ?grade=1 뒤): ?v=N 그 버전 · ?size=S|M|L|XL · ?width=150(원단 폭 cm). 읽기 전용, 티·셔츠
  if (req.method === 'GET' && p === '/api/grade') {
    const st = S.readState(), q = url.searchParams.get('v')
    const v = q == null ? st?.current : Number(q)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: q == null ? '패턴이 없습니다' : `v${q} 버전이 없습니다` })
    // 계산은 engine/calc/api.mjs gradeCalc(브라우저 계산과 같은 함수): ?source=ks|<브랜드 핏 id> · ?sizes=all(XS~XXL) · ?size · ?width. 같은 문맥 · 질의면 기억한 응답(Q 12/15)
    const ctx = calcCtx(st, v), hit = await heavyMemo('grade', ctx, url.searchParams.toString(), () => gradeCalc(ctx, url.searchParams))
    return sendStr(res, hit.str, hit.code)
  }
  // 12/11 N1 같은 사이즈 브랜드별 사이즈감(읽기 전용): GET /api/grade/brands?size=L[&v=N] → KS + 브랜드 6곳을 그 사이즈로 적용한 앞판 실루엣(반폭 윤곽)·가슴·총장·어깨·꼬리표·검증 실패 수. 티만
  if (req.method === 'GET' && p === '/api/grade/brands') {
    const st = S.readState(), q = url.searchParams.get('v')
    const v = q == null ? st?.current : Number(q)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: q == null ? '패턴이 없습니다' : `v${q} 버전이 없습니다` })
    const ctx = calcCtx(st, v), hit = await heavyMemo('brands', ctx, url.searchParams.toString(), () => brandsCalc(ctx, url.searchParams)) // Q 12/15 engine/calc/api.mjs brandsCalc(브라우저 계산과 같은 함수)
    return sendStr(res, hit.str, hit.code)
  }
  // 12/11 D2 그레이딩 기준 고르기: POST {id: 'ks' | 브랜드 핏 id} → 상태 값(버전은 쌓지 않음). 내 기준 사이즈 패턴은 그대로, 다른 사이즈의 편차만 그 기준으로. 티만
  if (req.method === 'POST' && p === '/api/grade/source') {
    const b = await body(req), st = S.readState()
    if (!st?.current) return json(res, 200, { ok: false, ask: '아직 만든 패턴이 없습니다.' })
    if (S.currentItem(st) !== 'tshirt' && b.id && b.id !== 'ks') return json(res, 200, { ok: false, ask: '셔츠는 브랜드 그레이딩이 없어요(브랜드 사이즈표가 티셔츠뿐) · KS 규칙 그대로예요.' })
    const F = await import('../engine/fit/index.mjs')
    const r = S.setGradeSource(b.id, { source: 'app', valid: F.loadSeed().order })
    if (!r.ok) return json(res, 400, { ok: false, error: r.ask })
    return json(res, 200, { ok: true, id: r.state.gradeSource || 'ks', same: !!r.same })
  }
  // 브랜드 핏(12/6, 읽기 전용, 상태 불변): engine/fit · 시드 data/fit/brand-fit-seed-v1.json. 화면은 다음 단계
  //  GET /api/fit/nearest?chest_half=52&length=68&shoulder=44[&top=3]  내 옷(cm, 평평하게 놓고 잰 값·가슴은 단면) → 가장 가까운 브랜드 핏. 범위 밖이면 400 + 단위 확인 문구
  //  GET /api/fit/blend?a=<id>&b=<id>&t=0..1&body=94  또는  ?weights=id:0.5,id:0.5&body=94  [&mode=fixed|original] 슬라이더 한 칸(0 = a, 1 = b). 아이디 목록은 /api/fit/blend 오류 응답
  //  GET /api/fit/entries  화면용 목록(12/6 브랜드 핏 화면): 엔트리(상품 페이지 주소·길이 정의 포함) + 측정 중 브랜드 + 확인 날짜. 읽기 전용
  if (req.method === 'GET' && p === '/api/fit/entries') {
    const F = await import('../engine/fit/index.mjs'), seed = F.loadSeed()
    // ladder(12/6 비교 전용): 사이즈별 상품 페이지 실측(cm, 곡선에 없는 부위는 null) — 브랜드 탭·그레이딩 비교 줄이 그대로 보인다(패턴엔 안 씀)
    const entries = F.listEntries().map((x) => { const e = seed.entries[x.id]; return { ...x, url: e.url || null, reliability: e.reliability || null, ladder: { chest_half_cm: e.chest_half_cm || null, length_cm: e.length_cm || null, shoulder_cm: e.shoulder_cm || null } } })
    return json(res, 200, { ok: true, entries, measuring: seed.unresolved.map((u) => ({ brand: u.brand, reason: u.reason, how_to_fill: u.how_to_fill || null })), checked: seed.meta?.date_checked || null, seed: seed.meta?.name || null })
  }
  if (req.method === 'GET' && (p === '/api/fit/nearest' || p === '/api/fit/blend')) {
    const F = await import('../engine/fit/index.mjs')
    const q = (...ks) => { for (const k of ks) { const v = url.searchParams.get(k); if (v != null && v !== '') return v } return null }
    const num = (v) => (v == null ? null : Number(v))
    if (p === '/api/fit/nearest') {
      const r = F.nearestBrands({ chest_half: num(q('chest_half', 'chest')), length: num(q('length')), shoulder: num(q('shoulder')) }, { top: Math.min(10, Math.max(1, Number(q('top')) || 3)) })
      return json(res, r.ok ? 200 : 400, r)
    }
    try {
      const mode = q('mode') === 'original' ? 'original' : 'fixed', size = q('size') || 'M', bodyCm = num(q('body', 'body_chest'))
      let weights
      if (q('weights')) weights = Object.fromEntries(q('weights').split(',').map((kv) => { const i = kv.lastIndexOf(':'); return i < 0 ? [kv, 1] : [kv.slice(0, i), Number(kv.slice(i + 1))] }))
      else if (q('a')) { const t = q('t') == null ? 0 : Number(q('t')); if (!Number.isFinite(t) || t < 0 || t > 1) throw new Error('t는 0~1 사이 숫자입니다'); weights = q('b') ? { [q('a')]: 1 - t, [q('b')]: t } : { [q('a')]: 1 } }
      else throw new Error('a(와 b, t) 또는 weights=id:가중치,... 가 필요합니다')
      if (bodyCm == null || !(bodyCm >= 60 && bodyCm <= 150)) throw new Error('body(몸 가슴둘레 cm, 60~150)가 필요합니다. 옷 치수가 아니라 몸 치수입니다')
      if (!F.loadSeed().entries[Object.keys(weights)[0]] || Object.keys(weights).some((k) => !F.loadSeed().entries[k])) throw new Error(`모르는 브랜드 핏 id. 쓸 수 있는 id: ${F.loadSeed().order.join(', ')}`)
      return json(res, 200, { ok: true, mode, size, body_chest_cm: bodyCm, weights, result: F.fitBlend(null, weights, bodyCm, { size, mode }) })
    } catch (e) { return json(res, 400, { ok: false, error: String(e.message || e) }) }
  }
  if (req.method !== 'POST') return json(res, 404, { error: 'not found' })
  const b = await body(req)
  // L 12/16 ?local=1(브라우저 엔진): 상태가 방문자 브라우저에 있어 서버에 없다. Chromium이 필요한 print.pdf와 제작 PDF만 서버가 만든다 —
  //   {state, recs:{v: 버전 레코드}, path, search} → 그 상태로 같은 GET 처리기를 한 번 돌린다(서버 상태 파일은 읽지도 쓰지도 않음). 두 경로의 상태 읽기는 첫 await 전에 끝난다
  if (p === '/api/local/run') {
    const path0 = String(b.path || ''), st = b.state
    if (!LOCAL_RUN.has(path0)) return json(res, 400, { error: `서버에서 대신 만드는 경로가 아닙니다: ${path0}` })
    if (!st || typeof st !== 'object' || !Array.isArray(st.versions) || !b.recs || typeof b.recs !== 'object') return json(res, 400, { error: '상태가 없습니다' })
    const u = new URL(path0 + (String(b.search || '').startsWith('?') ? b.search : ''), 'http://localhost')
    return await S.withMemState({ state: st, recs: b.recs }, () => api({ method: 'GET', headers: { cookie: req.headers.cookie || '' } }, res, u))
  }
  // item·options는 선택(셔츠 v1, docs/shirt-v1.md 7-2). 없으면 티셔츠 — 기존 요청 그대로 동작
  if (p === '/api/create') return done(res, S.createPattern(b.input || {}, { source: 'app', fabricId: b.fabricId, label: b.label, item: b.item, options: b.options }))
  if (p === '/api/modify') {
    // 앱 입력창: 문장 → 규칙 파서. 이미 구조화된 변경(change)이면 그대로
    if (b.change) return done(res, S.modifyPattern(b.change, { source: b.source || 'app' }))
    const shirt = S.currentItem() === 'shirt'
    const ps = shirt ? parseShirtSentence(b.text) : parseSentence(b.text)
    if (ps.ask) return json(res, 200, { ok: false, ask: ps.ask, pending: ps.pending })
    if (ps.option) return done(res, S.setOption(ps.option, { source: 'app' }))
    return done(res, S.modifyPattern(ps.change, { source: 'app' }))
  }
  if (p === '/api/preview') {
    const st = S.readState(), body = S.getBody(st?.bodyId)
    const r = S.preview(b.input || {}, body, { item: b.item, options: b.options, fabricId: b.fabricId, lite: b.lite === true }) // lite: 비교 카드 생략(사진 카피 고리)
    return json(res, 200, r)
  }
  if (p === '/api/release') {
    // {v?, cutCsv?} → 앱이 만든 재단표 CSV 글까지 넣은 최종 검사(읽기 전용)
    const st = S.readState(), v = b.v == null ? st?.current : Number(b.v)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: b.v == null ? '패턴이 없습니다' : `v${b.v} 버전이 없습니다` })
    return json(res, 200, { v, ...finalCheck(S.viewOf({ ...st, current: v }).garment, { body: S.getBody(st.bodyId), parts: S.partsOf(st, v), artifact: typeof b.cutCsv === 'string' ? { cutCsv: b.cutCsv } : null }) })
  }
  if (p === '/api/verify-all') {
    // {v?, simResult} → 같은 보고서 + V3 toile 판정(읽기 전용, 상태 불변). simResult = worker 'done' 메시지를 engine/verify/toile.mjs simResultFromDone으로 바꾼 것. 다른 패턴의 결과면 toile은 '판정 못 함'
    const st = S.readState(), v = b.v == null ? st?.current : Number(b.v)
    if (!st || !Number.isInteger(v) || !st.versions?.some((x) => x.v === v)) return json(res, 404, { error: b.v == null ? '패턴이 없습니다' : `v${b.v} 버전이 없습니다` })
    const ctx = calcCtx(st, v), sim = b.simResult || null
    if (sim) return json(res, 200, await verifyAllCalc(ctx, sim)) // 시뮬 결과는 요청마다 달라 기억하지 않는다
    const hit = await heavyMemo('verify-all', ctx, null, async () => ({ code: 200, body: await verifyAllCalc(ctx, null) }))
    return sendStr(res, hit.str, hit.code)
  }
  if (p === '/api/drag') {
    // {id, dxMm, dyMm, commit?} → 미리보기(상태 불변) 또는 확정(commit:true → applyInput으로 새 버전, 이력 '넥 너비 +2.0cm', 멈췄으면 '… (한계에서 멈춤)')
    const ctx = await editCtx()
    if (!ctx) return json(res, 200, { ok: false, ask: '아직 만든 패턴이 없습니다.' })
    // 체형 스윕(V0)은 확정 때만 붙인다(미리보기는 끄는 동안 빨라야 해서 '대기')
    const r = solveDrag(ctx.spec, b.commit ? { ...ctx, rangeFn: rangeFor } : { ...ctx, rangeNote: '대기: 미리보기에서는 체형 스윕 생략(확정 때 계산)' }, { id: b.id, dxMm: Number(b.dxMm) || 0, dyMm: Number(b.dyMm) || 0 })
    const out = { ok: r.ok, ask: r.ask, label: r.label, input: r.input, stopped: r.stopped, moved: r.moved, param: r.param, handle: r.handle, verify: r.verify, ms: r.ms }
    if (!r.ok || !b.commit) return json(res, 200, { ...out, committed: false })
    const c = S.applyInput(r.input, { source: 'drag', label: r.label })
    return json(res, 200, { ...out, ok: !!c.ok, ask: c.ask, committed: !!c.ok, v: c.state?.current })
  }
  // {v?, drag?, pins?, adjustable?, locked?} → {pinned, candidates[≤3], unsat?, ask?}. 상태를 바꾸지 않는다(확정은 사용자가 고른 뒤 /api/apply)
  if (p === '/api/repair') return json(res, 200, await repairRequest(b))
  if (p === '/api/parts') {
    // {action:'add'|'move'|'remove', type?, id?, params?, place?, side?('좌'|'우'), cfMm?, yMm?, dxMm?, dyMm?} → 새 버전(이력 '가슴 포켓 추가 (좌, CF에서 7cm)')
    const r = S.editParts(b, { source: 'app' })
    if (!r.ok) return json(res, 200, { ok: false, ask: r.ask })
    return json(res, 200, { ok: true, label: r.label, v: r.state.current, parts: r.parts, id: r.touched, summary: r.applied.summary,
      checks: r.applied.checks.filter((c) => c.partId === r.touched || c.partId?.startsWith?.(r.touched)).map((c) => ({ id: c.id, status: c.status, reason: c.reason })), bom: r.applied.bom })
  }
  if (p === '/api/apply') return done(res, S.applyInput(b.input, { source: 'direct', label: b.label || '직접 조정', options: b.options }))
  if (p === '/api/photo/replay') {
    // P 12/15 사진 카피(브라우저 계산): {from: 기준 버전, ops:[{op:'apply', input, label} | {op:'undo'}]} → 서버 고리와 같은 순서로 /api/apply · /api/undo를 한 요청 안에서 재생(이력 · ⌘Z · 아카이브가 같게).
    //   지금 버전이 from이 아니면(다른 창 · 대화가 바꿈) 아무것도 하지 않고 거절. 중간에 실패하면 그 자리에서 멈추고 이유를 준다(지어내지 않음)
    const st = S.readState()
    if (!st?.current) return json(res, 200, { ok: false, ask: '서버가 다시 시작돼 기준 패턴이 사라졌어요. 다시 적용해 주세요.' })
    if (st.current !== Number(b.from)) return json(res, 200, { ok: false, ask: `패턴이 그사이 바뀌었어요(지금 v${st.current}, 기준 v${b.from}). 다시 적용해 주세요.` })
    const ops = Array.isArray(b.ops) ? b.ops : []
    for (let i = 0; i < ops.length; i++) {
      const o = ops[i]
      const r = o.op === 'undo' ? S.undo({ source: 'app' }) : o.op === 'apply' ? S.applyInput(o.input, { source: 'direct', label: o.label || '직접 조정' }) : { ok: false, ask: `모르는 단계 ${o.op}` }
      if (!r.ok) return json(res, 200, { ok: false, at: i, ask: r.ask || (r.errors || []).join(' / ') })
    }
    const end = S.readState()
    return json(res, 200, { ok: true, v: end.current, input: S.readVersion(end.current)?.input ?? null, n: ops.length })
  }
  // 12/11 N1 시작 03 사이즈 먼저 고르기(읽기 전용, 상태 불변): { item, input(기준 M 입력), options, size } → 그 사이즈 KS 그레이딩 입력(sizeLabel·끝 사이즈 조정 sizeAdj 포함)
  if (p === '/api/size-input') {
    const G = await import('../engine/grade/index.mjs'), size = String(b.size || 'M'), item = S.itemOf(b.item)
    if (!G.ALL_SIZES.includes(size)) return json(res, 400, { ok: false, error: `사이즈는 ${G.ALL_SIZES.join('·')} 중에서 고릅니다` })
    try {
      const base = { ...(b.input || {}), sizeLabel: 'M' }
      delete base.sizeAdj
      const bd = b.bodyId ? S.getBody(b.bodyId) : null, bb = bd?.measurements && bd.id !== 'designer-m' ? bd : undefined // 12/11 D2 결정 15: 여 몸이면 깃 걸음 1cm(남·없음 = 예전 그대로)
      const input = item === 'shirt' ? G.gradedShirtInput(base, size, b.options || base.options, undefined, undefined, undefined, bb) : G.gradedInput(base, size, undefined, undefined, undefined, bb)
      return json(res, 200, { ok: true, size, item, input, ks: G.KS_CHEST_ALL[size], adjust: input.sizeAdj || null })
    } catch (e) { return json(res, 400, { ok: false, error: String(e.message || e) }) }
  }
  // 12/10 P1 브랜드 핏 적용: {id: 'ks' | 브랜드 핏 id} → 새 버전(⌘Z로 되돌림). 티만(셔츠는 브랜드 없음). 값은 engine/fit/apply.mjs(fitBlend = /api/fit/blend와 같은 계산)
  //  KS 기준 입력 = 브랜드를 고르기 전 버전의 입력(rec.fit.base로 이어 받음). 같은 핏을 다시 고르면 새 버전 없이 { same: true }
  if (p === '/api/fit/apply') {
    const st = S.readState()
    if (!st?.current) return json(res, 200, { ok: false, ask: '아직 만든 패턴이 없습니다.' })
    const rec = S.readVersion(st.current)
    if (S.currentItem(st) !== 'tshirt') return json(res, 200, { ok: false, ask: '셔츠는 브랜드 핏이 없어요(브랜드 시드가 티셔츠뿐). KS 규칙 그대로예요.' })
    const A = await import('../engine/fit/apply.mjs'), F = await import('../engine/fit/index.mjs')
    const id = String(b.id || 'ks'), curId = rec.fit?.id || 'ks'
    if (id === curId) return json(res, 200, { ok: true, same: true, v: st.current, fit: rec.fit || null })
    const base = rec.fit ? A.ksInput(rec.input, rec.fit.base) : rec.input // KS 기준 전체 입력(브랜드가 건드린 키만 되돌림, 사용자가 고친 나머지는 그대로)
    if (!A.isBrand(id)) {
      const label = 'KS 표준 핏으로'
      const r = S.applyInput(base, { source: 'app', label, fit: null })
      if (!r.ok) return json(res, 200, { ok: false, ask: r.ask || (r.errors || []).join(' / ') })
      return json(res, 200, { ok: true, v: r.state.current, label, fit: null })
    }
    if (!F.loadSeed().entries[id]) return json(res, 400, { ok: false, error: `모르는 브랜드 핏 id. 쓸 수 있는 값: ks, ${F.loadSeed().order.join(', ')}` })
    const body0 = S.getBody(st.bodyId), lab = ['XS', 'S', 'L', 'XL', 'XXL'].includes(rec.input?.sizeLabel) ? rec.input.sizeLabel : null
    const body = lab && body0?.id === 'designer-m' ? (await import('../engine/grade/rules.mjs')).sizedBody(body0, lab) : body0 // 12/11 N1: 고른 사이즈 몸(KS 걸음)으로 브랜드 그 사이즈 여유량
    const KSA = (await import('../engine/draft/sizes.mjs')).KS_CHEST_ALL, lab2 = KSA[rec.input?.sizeLabel] ? rec.input.sizeLabel : null
    const chest = body0?.id !== 'designer-m' && lab2 ? KSA[lab2] * 10 : body?.measurements?.chest // 12/11 D2 결정 16 (a): 여 몸도 '브랜드 그 사이즈 그대로'(KS 그 사이즈 가슴 호칭) — 남 몸 경로는 예전 그대로
    let a
    try { a = A.fitApply(base, id, { bodyChestCm: chest ? chest / 10 : undefined, bodyLabel: body?.label || body?.id, fabricId: st.fabricId }) } catch (e) { return json(res, 400, { ok: false, error: String(e.message || e) }) }
    const fit = { id, label: a.label, short: a.short, base: Object.fromEntries(A.FIT_KEYS.filter((k) => k in base).map((k) => [k, base[k]])), body: a.body, rows: a.rows, adjust: a.adjust, gaveUp: a.gaveUp, notes: a.notes }
    const label = `브랜드 핏: ${a.short}`
    const r = S.applyInput(A.brandInput(rec.input, a.input), { source: 'app', label, fit })
    if (!r.ok) return json(res, 200, { ok: false, ask: r.ask || (r.errors || []).join(' / ') })
    return json(res, 200, { ok: true, v: r.state.current, label, fit, blend: a.blend, fails: a.fails })
  }
  if (p === '/api/body') return done(res, S.setBody(b.bodyId, { source: 'app' }))
  if (p === '/api/checkout') return done(res, S.checkout(Number(b.v), { source: 'app' }))
  if (p === '/api/undo') return done(res, S.undo({ source: 'app' }))
  return json(res, 404, { error: 'not found' })
}

/** P 12/15 사진 카피 브라우저 계산용 문맥: 서버가 상태에서 쓰는 값 그대로(버전 · 품목 · 레코드 옵션 · 상태 원단 · 편집 층 원단 · 몸 id · 부품 유무) */
function photoCtx(st) {
  const rec = S.readVersion(st.current), item = S.currentItem(st)
  return { v: st.current, item, options: rec.options, fabricId: st.fabricId, editFabricId: S.fabricList(item).some((f) => f.id === st.fabricId) ? st.fabricId : undefined, bodyId: st.bodyId, parts: !!rec.parts?.length }
}
/** 편집 층 문맥: 지금 버전의 품목·입력·옵션·원단·몸 + 품목 핸들 선언 */
async function editCtx() {
  const st = S.readState()
  if (!st?.current) return null
  const rec = S.readVersion(st.current), item = S.currentItem(st)
  const fabricId = S.fabricList(item).some((f) => f.id === st.fabricId) ? st.fabricId : undefined
  return { v: st.current, spec: await loadSpec(item), input: rec.input, options: rec.options, fabricId, body: S.getBody(st.bodyId) }
}

// Q 12/15 정적 파일 캐시(전에는 전부 no-store → 방문마다 JS 38개 + 영상 23MB를 다시 받았다):
//   index.html(첫 화면 '/')만 no-store. 그 밖은 ETag(크기 · 수정 시각) + Last-Modified를 붙이고, 같으면 304(본문 없음).
//   app/vendor(three · 글꼴 · freesewing 묶음) · app/media(영상 · 사진 · 시뮬 캐시) · 사진 카피 예시 = 하루 동안 다시 묻지 않음(재배포해도 하루 안에 바뀜, 그 뒤는 304).
//   나머지(app/*.js · css · engine 모듈) = no-cache(매번 ETag로 확인 → 바뀌지 않았으면 304, 재배포하면 바로 새 파일)
const LONG_CACHE = /^app[/\\](vendor|media)[/\\]|^app[/\\]photo[/\\]samples[/\\]/
function serveStatic(req, res, url) {
  let rel = decodeURIComponent(url.pathname)
  if (rel === '/') rel = '/app/index.html'
  const norm = path.normalize(rel).replace(/^[/\\]+/, '')
  const full = path.join(ROOT, norm)
  const ok = PUBLIC.some((d) => full.startsWith(path.join(ROOT, d) + path.sep) || full === path.join(ROOT, d))
  let stat = null
  try { stat = ok ? fs.statSync(full) : null } catch { stat = null }
  if (!stat || stat.isDirectory()) { res.writeHead(404, { 'cache-control': 'no-store' }); return res.end('not found') }
  const type = MIME[path.extname(full)] || (full.endsWith('.mp4') ? 'video/mp4' : full.endsWith('.jpg') || full.endsWith('.jpeg') ? 'image/jpeg' : 'application/octet-stream')
  const isIndex = norm.replace(/\\/g, '/') === 'app/index.html'
  const head = { 'content-type': type }
  if (isIndex) head['cache-control'] = 'no-store'
  else {
    const tag = `W/"${stat.size.toString(36)}-${Math.floor(stat.mtimeMs).toString(36)}"`
    Object.assign(head, { etag: tag, 'last-modified': stat.mtime.toUTCString(), 'cache-control': LONG_CACHE.test(norm) ? 'public, max-age=86400' : 'no-cache' })
    const inm = req.headers['if-none-match']
    if (inm ? inm.split(/\s*,\s*/).includes(tag) : req.headers['if-modified-since'] && Date.parse(req.headers['if-modified-since']) >= Math.floor(stat.mtimeMs / 1000) * 1000) { res.writeHead(304, head); return res.end() }
  }
  // P 12/15: 엔진 모듈의 바깥 패키지 import(@freesewing/core · 전시판 vendor 상대 경로)는 브라우저가 못 푼다(Worker는 import map도 없음) → 내줄 때만 브라우저 묶음 경로로 바꾼다. 파일은 그대로
  // L 12/16 ?local=1: 서버 처리기(app/server.mjs · engine/state.mjs …)를 브라우저 Worker가 읽을 때 node: 내장 모듈(정적 import)은 브라우저 대역(app/local/node/*.mjs)으로. Node는 디스크에서 바로 읽으므로 영향 없음
  const nodeShim = (src) => (/from\s*['"]node:/.test(src) ? src.replace(/from\s*(['"])node:(\w+)\1/g, "from '/app/local/node/$2.mjs'") : src)
  if (norm.startsWith('engine') && full.endsWith('.mjs')) { const src = fs.readFileSync(full, 'utf8'); res.writeHead(200, head); return res.end(nodeShim(src.includes('freesewing') ? src.replace(/from\s*(['"])(?:@freesewing\/core|(?:\.\.\/)+vendor\/freesewing\.mjs)\1/g, "from '/app/vendor/freesewing-core.mjs'") : src)) }
  if (/^app[/\\](server|env)\.mjs$/.test(norm)) { res.writeHead(200, head); return res.end(nodeShim(fs.readFileSync(full, 'utf8'))) }
  // 영상 등 큰 파일: 범위 요청(Range: bytes=a-b) 한 구간을 206으로(Safari는 범위 없이는 mp4를 틀지 않는다)
  const m = !isIndex && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '')
  if (m && (m[1] || m[2])) {
    let a = m[1] ? Number(m[1]) : Math.max(0, stat.size - Number(m[2])), b = m[1] && m[2] ? Math.min(Number(m[2]), stat.size - 1) : stat.size - 1
    if (!(a <= b) || a >= stat.size) { res.writeHead(416, { 'content-range': `bytes */${stat.size}` }); return res.end() }
    res.writeHead(206, { ...head, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${b}/${stat.size}`, 'content-length': b - a + 1 })
    return fs.createReadStream(full, { start: a, end: b }).pipe(res)
  }
  res.writeHead(200, { ...head, ...(isIndex ? {} : { 'accept-ranges': 'bytes' }), 'content-length': stat.size })
  fs.createReadStream(full).pipe(res)
}

/** 포트가 이미 쓰이고 있으면 띄우지 않고 null을 돌려준다 */
export function startAppServer(port = PORT) {
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      let url
      try { url = new URL(req.url, 'http://localhost') } catch { res.writeHead(400, { 'cache-control': 'no-store' }); return res.end('bad request') } // '//' 같은 경로는 URL 해석이 던져 프로세스가 내려갔다
      try {
        if (url.pathname === '/events') {
          res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' })
          res.write('retry: 1000\n\n')
          clients.add(res); req.on('close', () => clients.delete(res))
          const st = S.readState()
          if (st) res.write(`event: hello\ndata: ${JSON.stringify({ current: st.current, updatedAt: st.updatedAt })}\n\n`)
          return
        }
        if (url.pathname.startsWith('/api/')) return await api(req, res, url)
        return serveStatic(req, res, url)
      } catch (e) { if (e.name === 'ReleaseError') return blocked(res, e.release); log('오류', e); json(res, 500, { error: String(e.message || e) }) }
    })
    server.once('error', (e) => { if (e.code === 'EADDRINUSE') { log(`포트 ${port}이 이미 쓰이고 있어 앱 서버를 따로 띄우지 않습니다.`); resolve(null) } else { log('시작 실패', e); resolve(null) } })
    server.listen(port, HOST, () => {
      log(`LUNAREA: http://127.0.0.1:${port}/` + (HOST === '127.0.0.1' ? '' : ` (HOST ${HOST})`))
      // 다른 프로세스(MCP)가 상태 파일을 바꿔도 따라가도록 파일을 지켜본다
      const f = path.join(S.stateDir(), 'current.json')
      fs.watchFile(f, { interval: 120 }, broadcast)
      setInterval(() => { for (const c of clients) c.write(': keepalive\n\n') }, 15000).unref()
      resolve(server)
    })
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await startAppServer()
