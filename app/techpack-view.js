// 화면 5(docs/screen-1203.md 5절 · build-1208 B3): 작업지시서 화면. 값은 전부 GET /api/techpack(engine/draft/techpack.mjs)이 만든 것 그대로이고, 화면은 조판만 한다.
// 출력이 막힌 패턴(422)은 표를 그리지 않고 막는 이유만 보인다. CSV · PDF 받기는 기존 경로(/api/techpack.csv · /api/print.pdf)
import { plainText } from '/app/verify-screen.js'
import { colorQuery } from '/app/color-state.js'
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const ST = { pass: '통과', warn: '경고', fail: '실패', info: '참고' }
const n1 = (v) => (v == null || !Number.isFinite(+v) ? '—' : String(Math.round(+v * 10) / 10))
let seq = 0
export async function renderTechpack(C, { v, goFix, stillHere }) {
  const my = ++seq
  C.innerHTML = '<p class="emptynote tp-wait" aria-live="polite">작업지시서를 만드는 중이에요.</p>'
  let r = null, status = 0
  try { const x = await fetch(`/api/techpack?v=${v}${colorQuery()}`); status = x.status; r = await x.json() } catch { r = null }
  if (my !== seq || !stillHere()) return
  if (!r) { C.innerHTML = `<div class="tp" id="tpErr"><p class="emptynote">작업지시서를 받아오지 못했어요.${status ? ` (HTTP ${status})` : ''}</p><button type="button" class="tlink tp-link" id="tpRetry">다시 불러오기</button></div>`; C.querySelector('#tpRetry').onclick = () => renderTechpack(C, { v, goFix, stillHere }); return }
  if (status === 422 || r.blocked) {
    C.innerHTML = `<div class="tp" id="tpBlocked"><h3 class="tp-h">출력을 멈췄어요</h3><p class="tp-p">최종 검사를 통과하지 못해 작업지시서를 만들지 않았어요. 막는 이유를 고치면 다시 만들어요.</p><ul class="tp-list">${(r.reasons || []).map((x) => `<li><span>${esc(plainText(x.sentence))}</span><button type="button" class="tlink tp-link" data-fix="${esc(x.id)}">작업실에서 보기 →</button></li>`).join('') || `<li><span>${esc(r.error || '')}</span></li>`}</ul></div>`
    C.querySelectorAll('[data-fix]').forEach((b) => (b.onclick = () => goFix({ id: b.dataset.fix, name: (r.reasons || []).find((x) => x.id === b.dataset.fix)?.sentence || '', status: 'fail' }))); return
  }
  if (!r.title || !r.pieces) { C.innerHTML = `<div class="tp" id="tpErr"><p class="emptynote">작업지시서 형식이 달라 보여 줄 수 없어요.${status ? ` (HTTP ${status})` : ''}</p></div>`; return }
  const T = r.title, V = r.verdict || {}, F = r.fabric || {}, Y = r.yield || {}, issues = (V.issues || []).filter((i) => i.status === 'fail' || i.status === 'warn')
  const kv = (rows) => `<dl class="tp-kv">${rows.filter((x) => x && x[1] != null && x[1] !== '').map(([k, val]) => `<dt>${k}</dt><dd>${val}</dd>`).join('')}</dl>`
  C.innerHTML = `<div class="tp" id="tp" data-v="${esc(T.version)}">
    <section class="tp-sec" id="tpTop">
      ${kv([['품목', esc(T.itemName)], ['이름', esc(T.styleName)], ['버전 · 날짜', `${esc(T.version)} · ${esc(T.date)}`], ['기준 몸', esc(T.body?.label)], ['사이즈', esc(T.size)], ['원단', esc(T.fabric)],
        ['검증', `<span id="tpVerdict">${esc(V.line || '')}</span>`], ['출력 전 최종 검사', `<span id="tpRelease">${esc(r.release?.sentence || '')}</span>`]])}
      <p class="tp-get"><a class="tlink tp-link" id="tpCsv" href="/api/techpack.csv?v=${v}${colorQuery()}" download>CSV 받기</a><a class="tlink tp-link" id="tpPdf" href="/api/print.pdf?v=${v}${colorQuery()}" download="lunarea-v${v}.pdf">PDF 받기</a></p>
    </section>
    ${issues.length ? `<section class="tp-sec" id="tpIssues"><h3 class="tp-h">만들기 전에 볼 것 <small>${issues.length}</small></h3><ul class="tp-list">${issues.map((i) => `<li data-id="${esc(i.id)}"><b>${ST[i.status]}</b><span>${esc(plainText(i.notice ? i.name : i.meaning || i.name))}${i.fix ? ` <em>${esc(plainText(i.fix))}</em>` : ''}</span><button type="button" class="tlink tp-link" data-fix="${esc(i.id)}">작업실에서 보기 →</button></li>`).join('')}</ul></section>` : ''}
    <section class="tp-sec" id="tpPieces"><h3 class="tp-h">패턴 <small>${r.pieces.length}종 · ${r.pieces.reduce((n, p) => n + (p.qty || 0), 0)}장</small></h3>
      <div class="tp-t pieces" role="table"><div class="tp-r head" role="row"><span>패턴</span><span>장수</span><span>골선</span><span>결</span><span>시접</span><span>메모</span></div>
      ${r.pieces.map((p) => `<div class="tp-r" role="row"><span>${esc(p.name)}</span><span class="num">${esc(p.qty)}</span><span>${p.onFold ? '골선' : '—'}</span><span>${esc(p.grain || '')}</span><span class="tp-sa">${esc(p.sa || '—')}</span><span class="dim">${esc(p.note || '')}</span></div>`).join('')}</div></section>
    <section class="tp-sec" id="tpPom"><h3 class="tp-h">치수표 <small>${r.pom.length}곳 · cm</small></h3>
      <div class="tp-t pom" role="table"><div class="tp-r head" role="row"><span>재는 곳</span><span>값</span><span>공차 ±</span><span>재는 법</span></div>
      ${r.pom.map((p) => `<div class="tp-r" role="row" data-k="${esc(p.key)}"><span>${esc(p.name)}</span><span class="num">${n1(p.valueCm)}</span><span class="num">${p.tolCm == null ? '—' : n1(p.tolCm)}${p.tolEstimate ? ' [추정]' : ''}</span><span class="dim">${esc(p.method || '')}</span></div>`).join('')}</div></section>
    ${(r.bom || []).length ? `<section class="tp-sec" id="tpBom"><h3 class="tp-h">부자재 <small>${r.bom.length}</small></h3><div class="tp-t bom" role="table"><div class="tp-r head" role="row"><span>이름</span><span>수량</span><span>사양</span></div>${r.bom.map((b) => `<div class="tp-r" role="row"><span>${esc(b.name)}</span><span class="num">${esc(b.qty)}</span><span class="dim">${esc(b.spec || '')}${b.basis === 'assumed' ? ' [가정]' : ''}</span></div>`).join('')}</div>
      ${(r.sewing || []).map((s) => `<p class="tp-p"><b>${esc(s.beforeLabel)}</b> ${s.items.map((i) => esc(i.text)).join(' → ')}</p>`).join('')}</section>` : ''}
    <section class="tp-sec" id="tpFabric"><h3 class="tp-h">원단 · 요척</h3>
      ${kv([['원단', `${esc(F.name)}${F.fiber ? ` · ${esc(F.fiber)}` : ''}`], ['무게', F.gsm ? `${esc(F.gsm)} g/㎡` : null], ['처짐', F.drapePct != null ? `${esc(F.drapePct)}%` : null], ['결', esc(F.grain)],
        ['요척', Y.lengthM != null ? `<span id="tpYield">${esc(Y.lengthM)} m · 원단 폭 ${esc(Y.widthCm)}cm${Y.estimate ? ` · ${esc(Y.label || '추정')}` : ''}</span>` : null], ['요척 계산', Y.method ? `${esc(Y.method)}${Y.excludes ? ` · ${esc(Y.excludes)}` : ''}` : null]])}</section>
    ${r.color ? `<section class="tp-sec" id="tpColor"><h3 class="tp-h">색 <small>Lab 기준</small></h3>${kv([['원단 컬러', `<span id="tpFabLab">${esc(r.color.fabric.name || '—')} · L ${r.color.fabric.lab.join(' / ')} · ${esc(r.color.fabric.hex)}</span>`], ['스티치 색', `<span id="tpStLab">${esc(r.color.stitch.name || '—')} · L ${r.color.stitch.lab.join(' / ')} · ${esc(r.color.stitch.hex)}</span>`], ['원단·스티치 대비', `<span id="tpContrast">${esc(r.color.contrast.ratio)}:1 · ${esc(r.color.contrast.word)}</span>`]])}</section>` : ''}
    <p class="tp-note" id="tpNotes">${(r.notes || []).map(esc).join(' ')} 도면을 계산으로 검사한 결과이고, 실물로 만들어 확인한 것은 아니에요.</p>
  </div>`
  C.querySelectorAll('[data-fix]').forEach((b) => (b.onclick = () => { const i = issues.find((x) => x.id === b.dataset.fix); if (i) goFix({ id: i.id, name: i.name, status: i.status }) }))
}
