// 브랜드 핏 화면 — 12/11 D2 다시 정의(사용자 12/11): "사용자가 치수를 다 기입하는 게 아니라 내가 만든 패턴에 맞게 나오고, 브랜드들의 같은 사이즈와 핏을 비교할 수 있는 것과,
// 그레이딩할 때도 브랜드 그레이딩 기법으로". 12/9 '선정 = 적용'(브랜드를 고르면 패턴이 그 브랜드 수치로 바뀜)을 대체한다 — 패턴은 늘 내 것.
// 자리: 작업실 오른쪽 칸 제목 "원형과 차이"를 두 탭(원형과 차이 · 브랜드 핏)으로 바꾸고, 브랜드 핏을 고르면 같은 칸 안에서 사양 표 대신 이 패널을 보인다(떠 있는 창 없음).
// 1) 같은 사이즈 비교(입력칸 없음): 작업대 패턴(고른 사이즈) = 기준. GET /api/grade/brands?size= → 내 패턴 · KS 표준 · 브랜드 6곳의 그 사이즈 가슴단면·총장·어깨와 차이(브랜드 − 내 패턴),
//    앞판 윤곽 겹침(내 패턴 검정 · 고른 브랜드 빨강 하나 · 그 밖 회색 점선). 처음 빨강 = 가장 비슷한 브랜드(비교 부위 |차이| 평균이 가장 작은 곳). 줄을 누르면 빨강이 그 브랜드로.
//    구조 레퍼런스(21st, 구조만): Spec Sheet @isaiahbjork(39793) — 한 표에 여러 모델, 다른 칸 표시 · Comparison Table @aadixc0de chatcn(46378) — 줄마다 가장 나은 값 표시 + 추천 열 띠.
//    가져온 것: 기준 줄(내 패턴)을 맨 위에 두고 다른 줄은 값 아래 차이(±cm) · 가장 비슷한 줄 표시. 버린 것: 카드 상자·그림자·구분선·초록 체크·가운데 열 띠 색
// 2) 그레이딩 기준: 세그먼트 컨트롤(KS 표준 · 브랜드 4곳, 브랜드 안 핏 2종이면 아래 한 줄 더). 고르면 POST /api/grade/source → 상태 값(버전은 쌓지 않음).
//    내 기준 사이즈 패턴은 그대로, 다른 사이즈(XS~XXL)는 그 브랜드 사이즈표의 사이즈 간 편차(그레이드 룰)를 내 패턴에 적용(표에 없는 구간 [브랜드 역산]). 작업실 사이즈 보기·PDF가 같은 값을 쓴다.
//    구조·동작 레퍼런스: 21st @ddoemonn segmented-control(id 23552) — app/segc.js(12/10 P1부터 쓰던 규칙 그대로)
// 원칙: 값은 API 응답 그대로(계산하지 않음). 없는 값은 숫자로 만들지 않고 '값 없음' · 정의가 다른 총장은 '정의 다름'. 빨강은 고른 브랜드 하나.
import { SEGC_CSS, segcHtml, segcMove, segcWire } from '/app/segc.js'
import { calc } from '/app/calc.js' // Q 12/15: 사이즈별 브랜드 비교를 방문자 브라우저에서(서버와 같은 함수, 안 되면 서버 길)
const $ = (s, r = document) => r.querySelector(s)
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const BRAND_KO = { Uniqlo: '유니클로', Zara: '자라', 'Musinsa Standard': '무신사 스탠다드', COS: 'COS' }
const FIT_KO = { 'uniqlo-airism-cotton-crew': '크루넥', 'uniqlo-airism-cotton-oversized': '오버사이즈', 'zara-basic-training-cotton': '레귤러', 'musinsa-standard-regular-crew': '레귤러', 'musinsa-standard-oversized-crew': '오버사이즈', 'cos-interlock-cotton-crew': '릴랙스드' }
const ko = (b) => BRAND_KO[b] || b
const short = (id, brand) => `${ko(brand)} ${FIT_KO[id] || ''}`.trim()
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
const f1 = (v) => (v == null ? '—' : Number(v).toFixed(1).replace(/\.0$/, ''))
const sgn = (d) => (d == null ? '' : Math.abs(d) < 0.05 ? '±0' : (d > 0 ? '+' : '−') + f1(Math.abs(d)))
const TAG = { '[출처 브랜드]': '브랜드 사이즈표 값', '[브랜드 역산]': '[브랜드 역산] 표에 없는 사이즈 — 그 브랜드의 가까운 구간 편차로 채움', '[KS]': 'KS 걸음으로 그레이딩한 표준 레귤러 크루넥', '정의 다름': '총장 정의가 달라(뒷면 길이) 비교하지 않음', '값 없음': '상품 페이지에 이 부위가 없음' }

// 글자는 토큰만(13 cap · 15 ui · 20 sub · 32 title). 묶음은 여백으로(선 없음), 줄 표시는 옅은 채움(--band)
const CSS = `
#screen-work .rp .sh.fit-h { justify-content: space-between; }
.fit-tabs { display: inline-flex; align-items: baseline; gap: 16px; }
.fit-tabs > button { background: none; border: 0; padding: 0; height: auto; min-width: 0; font: var(--t6-sub); color: var(--c-fg2); cursor: pointer; white-space: nowrap; }
.fit-tabs > button:hover { color: var(--c-fg); }
.fit-tabs > button[aria-selected="true"] { color: var(--c-fg); }
#screen-work .rp.fit-on > #cards, #screen-work .rp.fit-on > #fnotes, #screen-work .rp.fit-on > #wVerify, #screen-work .rp.fit-on > #parts, #screen-work .rp.fit-on .fit-h .sh-r { display: none !important; }
#fitPanel { padding: 0 var(--ci); color: var(--c-fg); }
#fitPanel [hidden] { display: none !important; }
#fitPanel[hidden] { display: none; }
#fitPanel .fp-l { margin: 0 0 8px; font: var(--t6-ui); font-weight: 600; display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
#fitPanel .fp-l small { font: var(--t6-cap); color: var(--c-fg2); font-weight: 500; }
#fitPanel .fp-k { margin: 0; font: var(--t6-cap); color: var(--c-fg2); word-break: keep-all; }
#fitPanel .fp-near { margin: 12px 0 0; display: grid; gap: 2px; }
#fitPanel .fp-near b { font: var(--t6-sub); color: var(--c-fg); word-break: keep-all; }
#fitPanel .fp-fig { margin: 12px 0 0; display: flex; justify-content: center; }
#fitPanel .fp-fig svg { display: block; width: 100%; height: 188px; }
#fitPanel .fp-cap { margin: 6px 0 0; display: flex; flex-wrap: wrap; gap: 4px 14px; font: var(--t6-cap); color: var(--c-fg); }
#fitPanel .fp-cap span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
#fitPanel .fp-cap i { display: inline-block; width: 18px; height: 0; border-top: 2px solid var(--c-fg); }
#fitPanel .fp-cap i.r { border-color: var(--c-red, #c8102e); }
#fitPanel .fp-cap i.d { border-top: 1px dashed var(--c-fg2); }
#fitPanel table { margin-top: 12px; border-collapse: collapse; width: 100%; font: var(--t6-cap); font-variant-numeric: tabular-nums; }
#fitPanel th, #fitPanel td { padding: 3px 0 3px 8px; text-align: right; font-weight: 500; color: var(--c-fg2); white-space: nowrap; vertical-align: top; }
#fitPanel th { height: 24px; }
#fitPanel th:first-child, #fitPanel td:first-child { text-align: left; padding-left: 8px; color: var(--c-fg); white-space: normal; word-break: keep-all; }
#fitPanel td small { display: block; font: var(--t6-cap); font-size: 12px; line-height: 14px; color: var(--c-fg2); }
#fitPanel td small.fp-tagx { color: var(--c-fg2); }
#fitPanel tr.fp-mine td { color: var(--c-fg); font-weight: 600; }
#fitPanel tbody tr[data-id]:not(.fp-mine) { cursor: pointer; }
#fitPanel tbody tr[data-id]:not(.fp-mine):hover td { color: var(--c-fg); }
#fitPanel tbody tr.hot td { background: var(--band); color: var(--c-fg); }
#fitPanel tbody tr.hot td:first-child { box-shadow: inset 3px 0 0 var(--c-red, #c8102e); }
#fitPanel tbody tr:focus-visible { outline: 2px solid var(--c-fg); outline-offset: -2px; }
#fitPanel td .fp-best { display: block; font: var(--t6-cap); font-size: 12px; line-height: 14px; color: var(--c-fg); font-weight: 600; }
#fitPanel .fp-src { margin: 10px 0 0; display: grid; gap: 4px; font: var(--t6-cap); color: var(--c-fg2); word-break: keep-all; overflow-wrap: anywhere; }
#fitPanel .fp-gr { margin: 36px 0 0; }
#fitPanel .fp-say { margin: 10px 0 0; min-height: 21px; font: var(--t6-cap); color: var(--c-fg); word-break: keep-all; }
#fitPanel .fp-say b { font-weight: 600; }
#fitPanel .fp-open { margin: 6px 0 0; height: 28px; padding: 0 6px 0 0; font: var(--t6-cap); }
#fitPanel .fp-sz { margin: 0 0 4px; }
${SEGC_CSS('#fitPanel')}
#fitPanel .fp-sz .segc .sc-row > span, #fitPanel .fp-sz .segc .sc-ink > span { height: 28px; padding: 0 2px; }
@media (prefers-reduced-motion: reduce) { #fitPanel .segc .sc-thumb, #fitPanel .segc .sc-ink, #fitPanel .segc .sc-row > span { transition: none; } }
`

export function createFitUi({ post, toast, getView, isShirt }) {
  const rp = $('#screen-work .rp'), cards = $('#cards'), h = cards?.previousElementSibling
  if (!rp || !cards || !h) return { refresh() {} }
  const st = document.createElement('style'); st.id = 'fitCss'; st.textContent = CSS; document.head.appendChild(st)

  // 제목 → 두 탭(같은 크기·같은 자리, 글자 색으로만 선택 표시)
  const titleText = [...h.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim())
  const tabs = document.createElement('span')
  tabs.className = 'fit-tabs'; tabs.setAttribute('role', 'tablist'); tabs.setAttribute('aria-label', '오른쪽 칸 보기')
  tabs.innerHTML = '<button type="button" role="tab" id="fitTabSpec" aria-selected="true">원형과 차이</button><button type="button" role="tab" id="fitTabBrand" aria-selected="false" aria-controls="fitPanel" data-tip="내 패턴과 브랜드 6곳의 같은 사이즈 비교 · 그레이딩 기준(KS 또는 브랜드 사이즈표 편차)">브랜드 핏</button>'
  if (titleText) titleText.replaceWith(tabs); else h.prepend(tabs)
  h.classList.add('fit-h')
  const panel = document.createElement('section')
  panel.id = 'fitPanel'; panel.hidden = true; panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', 'fitTabBrand')
  h.after(panel)

  const S = { open: false, entries: null, checked: null, size: null, sizePicked: false, cmp: null, cmpKey: '', seq: 0, hot: null, busy: false, err: '', v: null }
  const setTab = (brand) => {
    S.open = brand
    $('#fitTabSpec').setAttribute('aria-selected', String(!brand)); $('#fitTabBrand').setAttribute('aria-selected', String(brand))
    rp.classList.toggle('fit-on', brand); panel.hidden = !brand
    if (brand) { draw(); if (!S.entries) loadEntries(); loadCmp() }
    rp.dispatchEvent(new Event('scroll'))
  }
  tabs.addEventListener('click', (e) => { const b = e.target.closest('[role=tab]'); if (b) setTab(b.id === 'fitTabBrand') })
  tabs.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const to = !S.open; setTab(to); $(to ? '#fitTabBrand' : '#fitTabSpec').focus() } })

  const baseSize = () => { const s = getView()?.input?.sizeLabel; return SIZES.includes(s) ? s : 'M' }
  const curSize = () => (S.sizePicked && SIZES.includes(S.size) ? S.size : baseSize())
  const gradeSrc = () => { const v = getView(); return v?.state?.gradeSource || v?.version?.fit?.id || 'ks' }
  const entry = (id) => S.entries?.find((e) => e.id === id)
  const unisex = () => getView()?.bodies?.find((b) => b.id === (getView()?.bodyId || 'designer-m'))?.sex === 'f'

  async function loadEntries() {
    try { const r = await (await fetch('/api/fit/entries')).json(); S.entries = r.entries || []; S.checked = r.checked } catch { S.entries = [] }
    draw()
  }
  // ---------- 1. 같은 사이즈 비교 ----------
  async function loadCmp(force) {
    const v = getView(); if (!v || v.empty || isShirt()) return
    const size = curSize(), key = `${v.state?.current}|${size}|${gradeSrc()}`
    if (!force && key === S.cmpKey && S.cmp) return
    S.cmpKey = key
    const my = ++S.seq
    let r
    try { r = (await calc('brands', { qs: `size=${size}`, serverUrl: `/api/grade/brands?size=${size}` })).body } catch { r = { error: '서버에 닿지 않았어요. 잠시 뒤 다시 열어 주세요.' } }
    if (my !== S.seq) return
    S.cmp = r
    if (r.items && !r.items.some((i) => i.id === S.hot && i.id !== 'ks')) S.hot = r.nearest || r.items[1]?.id || null
    drawCmp()
  }
  function figHtml(r) {
    const items = r.items || [], bx = r.box, p = 6
    if (!bx || !r.mine?.poly) return ''
    const path = (poly, m) => poly.map(([x, y], i) => `${i ? 'L' : 'M'}${(m ? -x : x).toFixed(1)} ${y.toFixed(1)}`).join('') + 'Z'
    const g = (poly, st) => poly ? `<path d="${path(poly, false)}" fill="none" ${st}/><path d="${path(poly, true)}" fill="none" ${st}/>` : ''
    const others = items.filter((i) => i.id !== S.hot).map((i) => `<g data-p="${esc(i.id)}">${g(i.poly, 'stroke="#8a8a8a" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"')}</g>`).join('')
    const hot = items.find((i) => i.id === S.hot)
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-bx.x1 - p} ${bx.y0 - p} ${2 * (bx.x1 + p)} ${bx.y1 - bx.y0 + 2 * p}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="같은 ${esc(r.size)} 앞판 윤곽 겹쳐 보기" style="color: var(--c-fg)">
      ${others}<g data-p="mine">${g(r.mine.poly, 'stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"')}</g>${hot ? `<g data-p="${esc(hot.id)}">${g(hot.poly, 'style="stroke: var(--c-red, #c8102e)" stroke-width="2" vector-effect="non-scaling-stroke"')}</g>` : ''}</svg>`
  }
  function cmpHtml() {
    const r = S.cmp, size = curSize(), base = baseSize()
    if (!r) return '<p class="fp-k" role="status">같은 사이즈 브랜드를 불러오는 중…</p>'
    if (r.error || !r.items) return `<p class="fp-k" role="alert">${esc(r.error || '비교를 받지 못했어요.')}</p>`
    const near = r.items.find((i) => i.id === r.nearest), hot = r.items.find((i) => i.id === S.hot)
    const cell = (it, k) => {
      const t = it.tags?.[k]
      if (it[k] == null) return `<td data-k="${k}" data-tag="${esc(t)}" data-tip="${esc(TAG[t] || t || '')}">${esc(t || '—')}</td>`
      return `<td data-k="${k}" data-tag="${esc(t)}" data-tip="${esc(TAG[t] || t || '')}">${f1(it[k])}${t === '[브랜드 역산]' ? '<small class="fp-tagx">역산</small>' : ''}<small>${sgn(it.diff?.[k])}</small></td>`
    }
    const mine = r.mine
    const rows = `<tr class="fp-mine" data-id="mine"><td>내 패턴 ${esc(size)}${mine.graded ? `<small>${esc(base)}에서 그레이딩</small>` : ''}</td><td data-k="chest">${f1(mine.chest)}</td><td data-k="length">${f1(mine.length)}</td><td data-k="shoulder">${f1(mine.shoulder)}</td></tr>`
      + r.items.map((it) => `<tr data-id="${esc(it.id)}" class="${it.id === S.hot ? 'hot' : ''}" tabindex="0" aria-selected="${it.id === S.hot}"><td>${esc(it.name)}${it.id === r.nearest ? '<span class="fp-best">가장 비슷</span>' : ''}</td>${cell(it, 'chest')}${cell(it, 'length')}${cell(it, 'shoulder')}</tr>`).join('')
    const sizeSeg = segcHtml('size', '비교할 사이즈', SIZES.map((s) => ({ v: s, label: s, tip: s === base ? `${s} · 내 패턴(작업대) 사이즈` : `${s} · 내 패턴을 지금 그레이딩 기준으로 ${s}로` })), size)
    return `<div class="fp-sz">${sizeSeg}</div>
      <div class="fp-near" id="fpNear"><span class="fp-k">같은 ${esc(size)}에서 내 패턴과 가장 비슷한 핏</span><b id="fpTop" data-id="${esc(near?.id || '')}">${esc(near?.name || '—')}</b>${near ? `<span class="fp-k">비교한 ${near.parts}부위 차이 평균 ${f1(near.score)}cm</span>` : ''}</div>
      <figure class="fp-fig" id="fpFig">${figHtml(r)}</figure>
      <p class="fp-cap"><span><i></i>내 패턴 ${esc(size)}</span>${hot ? `<span><i class="r"></i>${esc(hot.name)} ${esc(size)}</span>` : ''}<span><i class="d"></i>그 밖</span></p>
      <table id="fpCmpTable" aria-label="같은 ${esc(size)} 내 패턴과 브랜드 비교"><thead><tr><th scope="col">cm · 차이 = 브랜드 − 내 패턴</th><th scope="col">가슴단면</th><th scope="col">총장</th><th scope="col">어깨</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="fp-src" id="fpCmpSrc"><span>브랜드 = 상품 페이지 사이즈표의 ${esc(size)} 값 그대로${unisex() ? ' · 여 몸도 같은 값(브랜드 표가 남성·공용)' : ''} · 확인 ${esc(S.checked || '날짜 없음')}</span><span>윤곽 = 내 패턴에 그 브랜드 가슴·총장·어깨를 넣어 같은 엔진으로 그린 앞판(비교용)</span></div>`
  }
  const drawCmp = () => { const b = $('#fpCmp', panel); if (!b) return; const foc = document.activeElement?.closest?.('#fpCmp tr[data-id]')?.dataset.id; b.innerHTML = cmpHtml(); wireCmp(); if (foc) $(`#fpCmp tr[data-id="${foc}"]`, panel)?.focus({ preventScroll: true }) }
  function wireCmp() {
    const seg = $('#fpCmp .segc', panel); if (seg) segcWire(seg, (s) => { S.size = s; S.sizePicked = s !== baseSize(); loadCmp() })
    for (const tr of panel.querySelectorAll('#fpCmpTable tbody tr[data-id]:not(.fp-mine)')) {
      const go = () => { S.hot = tr.dataset.id; drawCmp() }
      tr.addEventListener('click', go)
      tr.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); $(`#fpCmpTable tr[data-id="${S.hot}"]`, panel)?.focus() } })
    }
  }

  // ---------- 2. 그레이딩 기준 ----------
  function groups() {
    const out = [{ v: 'ks', label: 'KS 표준', ids: ['ks'] }]
    for (const e of S.entries || []) { let g = out.find((x) => x.v === e.brand); if (!g) out.push(g = { v: e.brand, label: e.brand === 'Musinsa Standard' ? '무신사' : ko(e.brand), ids: [] }); g.ids.push(e.id) }
    return out
  }
  const groupOf = (id) => groups().find((g) => g.ids.includes(id)) || groups()[0]
  function gradeHtml() {
    const id = S.pending || gradeSrc(), g = groupOf(id), base = baseSize(), e = entry(id)
    const top = groups().map((x) => ({ v: x.v, label: x.label, tip: x.v === 'ks' ? 'KS 규칙(가슴 5cm 간격)으로 그레이딩' : `${x.label} 사이즈표 편차로 그레이딩` }))
    const sub = g.ids.length > 1 ? g.ids.map((x) => ({ v: x, label: FIT_KO[x] || x, tip: `${short(x, entry(x)?.brand)} 사이즈표 편차` })) : null
    let say
    if (S.busy) say = '바꾸는 중…'
    else if (S.err) say = esc(S.err)
    else if (id === 'ks') say = `XS~XXL = 내 ${esc(base)} 패턴에 <b>KS 걸음</b>(가슴 5cm 간격) · ${esc(base)} 패턴은 그대로`
    else say = `XS~XXL = 내 ${esc(base)} 패턴에 <b>${esc(e ? short(e.id, e.brand) : id)}</b> 사이즈표의 사이즈 간 편차 · ${esc(base)} 패턴은 그대로 · 표에 없는 사이즈는 [브랜드 역산]`
    return `<div class="fp-gr" id="fpGrade"><p class="fp-l">그레이딩 기준<small>고르면 사이즈 보기·PDF에 바로</small></p>
      ${segcHtml('grade', '그레이딩 기준', top, g.v, S.busy)}
      ${sub ? segcHtml('gradefit', `${g.label} 핏 종류`, sub, id, S.busy) : ''}
      <p class="fp-say" id="fpGradeSay" role="status" aria-live="polite">${say}</p>
      <button type="button" class="tlink fp-open" id="fpOpenGrade" data-tip="작업실 사이즈 보기(XS~XXL 표)를 엽니다">사이즈 표 보기 →</button></div>`
  }
  const targetOf = (seg, v) => (seg === 'gradefit' ? v : v === 'ks' ? 'ks' : (groupOf(gradeSrc()).v === v ? gradeSrc() : groups().find((g) => g.v === v)?.ids[0]))
  async function setSource(id) {
    if (!id || id === gradeSrc() || S.busy) { if (id === gradeSrc()) { S.pending = null; drawGrade() } return }
    S.busy = true; S.pending = id; S.err = ''; drawGrade()
    let r
    try { r = await post('/api/grade/source', { id }).catch(() => ({ ok: false, error: '서버에 닿지 않았어요. 잠시 뒤 다시 골라 주세요.' })) } finally { S.busy = false }
    if (!r.ok) { S.pending = null; S.err = r.ask || r.error || '그레이딩 기준을 바꾸지 못했어요.'; drawGrade(); return }
    // 상태 이벤트(SSE)가 화면을 다시 읽는다 — 그 전에도 고른 값이 보이게 pending 유지, refresh에서 비움
    const gv = getView(); if (gv?.state) { if (r.id === 'ks') delete gv.state.gradeSource; else gv.state.gradeSource = r.id }
    S.pending = null
    toast(r.id === 'ks' ? '그레이딩 기준: KS 표준' : `그레이딩 기준: ${short(r.id, entry(r.id)?.brand)}`)
    drawGrade(); loadCmp(true)
    const gs = window.__grade?.state?.(); if (gs?.open) window.__grade.pick(gs.size, true); else window.__grade?.reset?.()
  }
  const drawGrade = () => { const b = $('#fpGrade', panel); if (!b) return; const foc = document.activeElement?.closest?.('#fpGrade .segc')?.dataset.seg; b.outerHTML = gradeHtml(); wireGrade(); if (foc) $(`#fpGrade .segc[data-seg="${foc}"] [aria-checked="true"]`, panel)?.focus({ preventScroll: true }) }
  let keyTimer = 0
  function wireGrade() {
    for (const el of panel.querySelectorAll('#fpGrade .segc')) {
      const seg = el.dataset.seg
      // 칸은 바로 미끄러지고, 적용은 멈춘 뒤 0.3초에 한 번(화살표 키로 훑는 동안 요청이 쌓이지 않게)
      segcWire(el, (v) => { clearTimeout(keyTimer); keyTimer = setTimeout(() => setSource(targetOf(seg, v)), 300) })
    }
    $('#fpOpenGrade', panel)?.addEventListener('click', () => window.__grade?.pick?.(baseSize(), true))
  }

  // ---------- 그리기 ----------
  function draw() {
    if (!S.open) return
    panel.innerHTML = `<p class="fp-l">같은 사이즈 비교<small>내 패턴 기준 · 입력 없이</small></p>
      <div id="fpCmp">${cmpHtml()}</div>
      ${gradeHtml()}`
    wireCmp(); wireGrade()
  }

  function refresh() {
    const view = getView()
    const ok = view && !view.empty && !isShirt()
    $('#fitTabBrand').hidden = !ok   // 셔츠·빈 상태: 브랜드 사이즈표가 티셔츠뿐이라 탭을 숨기고 제목만 남긴다
    if (!ok) { if (S.open) setTab(false); return }
    const v = view.state?.current
    if (S.v !== v) { S.v = v; S.sizePicked = false; S.err = '' }
    if (S.open) { drawGrade(); loadCmp() }
  }

  window.__fit = { state: () => S, setTab, refresh, setSource, loadCmp }
  return { refresh }
}
