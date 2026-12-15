// Q 12/15 그레이딩 · 사이즈별 브랜드 비교 · 검증 보고서를 방문자 브라우저에서(Worker, 화면은 멈추지 않음). 서버(Render 무료 0.1 CPU)는 문맥만 준다(GET /api/calc-ctx).
// 계산 = engine/calc/api.mjs(서버 /api/grade · /api/grade/brands · /api/verify-all과 같은 함수 · 같은 인자). 응답은 서버처럼 JSON 글로 넘긴다(undefined · NaN 처리까지 같게).
// 메시지: {id, kind:'warm'} → 엔진만 미리 읽음 / {id, kind:'grade'|'brands'|'verifyAll', ctx, qs, simResult} → {id, ok, code, text} | {id, ok:false, error}
let mod = null
const load = () => (mod ||= import('../engine/calc/api.mjs').catch((e) => { mod = null; throw e }))

self.onmessage = async (e) => {
  const m = e.data || {}
  try {
    const A = await load()
    let out
    if (m.kind === 'warm') out = { code: 200, body: null }
    else if (m.kind === 'grade') out = await A.gradeCalc(m.ctx, new URLSearchParams(m.qs || ''))
    else if (m.kind === 'brands') out = await A.brandsCalc(m.ctx, new URLSearchParams(m.qs || ''))
    else if (m.kind === 'verifyAll') out = { code: 200, body: await A.verifyAllCalc(m.ctx, m.simResult || null) }
    else throw new Error(`모르는 계산 ${m.kind}`)
    self.postMessage({ id: m.id, ok: true, code: out.code, text: JSON.stringify(out.body) })
  } catch (err) { self.postMessage({ id: m.id, ok: false, error: String(err?.message || err) }) }
}
