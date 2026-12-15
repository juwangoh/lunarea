// 사이즈 고르기 최소 화면(12/6 묶음 C). 스위치 ?grade=1(또는 window.__gradeEnabled = true)일 때만 불린다 — 꺼짐이면 아무것도 만들지 않는다.
// 작업대 2D 칸 왼쪽 위, 판 제목(PLATE 04) 바로 아래 줄에 S·M·L·XL(제목과 같은 왼쪽 선 — B 부자재 팔레트(?trims=1)가 켜지면 제목과 함께 밀린다).
// M이 아닌 사이즈를 누르면 가운데 칸(2D·3D·도구 줄)을 통째로 '사이즈 보기'로 바꾼다(12/6 C2): 왼쪽 = 그 사이즈 패턴, 오른쪽 = 3D 칸 자리의 표 패널(POM·요척). 덮지 않고 교체 — 작업대는 숨기고(visibility) 표는 패턴·3D와 겹치지 않는다. 보기 전용: 선 고치기·3D는 M.
// 값은 GET /api/grade 응답 그대로(engine/grade/report.mjs). 흑백 + 반전 선택, 빨강은 M과 달라진 선(겹쳐 보기의 고른 사이즈)만.
import { registerPane } from '/app/pane-zoom.js'
import { keyLabel } from '/app/keys.js' // 12/14 U2: ⌘ / Ctrl 표시
import { calc } from '/app/calc.js' // Q 12/15: 그레이딩 · 브랜드 비교를 방문자 브라우저에서(서버와 같은 함수, 안 되면 서버 길)
const $ = (s, r = document) => r.querySelector(s)
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
// 12/11 N1: XS~XXL. 기준 사이즈 = 지금 작업대 패턴의 사이즈(시작 03에서 고른 사이즈, 입력 sizeLabel · 없으면 M). 작업실은 그 사이즈가 고른 채로 열리고 나머지는 거기서 그레이딩
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
const KS = { XS: 85, S: 90, M: 95, L: 100, XL: 105, XXL: 110 }
const baseSize = () => { const s = window.__app?.view?.input?.sizeLabel; return SIZES.includes(s) ? s : 'M' }
// 표에 쓰는 짧은 이름(정의는 마우스를 올리면 나온다)
const SHORT = { chestHalfUnderarm: '가슴단면', length: '총장', shoulder: '어깨너비', hemHalf: '밑단단면', armholeDepth: '진동 깊이', bicepsHalf: '소매통', sleeveLength: '소매길이', sleeveOpeningHalf: '소매단', neckWidthOpen: '넥 너비', frontNeckDepthOpen: '앞목 깊이', backNeckSeamDepth: '뒷목 깊이', neckbandHeight: '넥밴드 높이', collar: '칼라', chestHalf1in: '가슴단면', waistHalf: '허리단면', cuff: '커프 둘레', yokeDepth: '요크 깊이', standHeight: '스탠드', collarHeight: '깃 높이', collarPoint: '깃 끝', placketWidth: '덧단 폭', cuffHeight: '커프 높이' }
let size = 'M', view = 'pattern', open = false, last = null, seq = 0, ro = null
// 12/11 R4b: 못 만드는 사이즈 {XS: 이유}(서버 /api/grade unavailable). 작업대 패턴이 바뀌면 비움
let na = null
const naTip = (s) => `${s} · 만들 수 없음 — ${na[s]}`
function markNa() {
  for (const b of document.querySelectorAll('#grBar [data-size]')) {
    const s = b.dataset.size, off = !!na?.[s]
    b.classList.toggle('na', off)
    if (off) { b.setAttribute('aria-disabled', 'true'); b.dataset.tip = naTip(s); b.setAttribute('aria-label', naTip(s)) }
    else if (b.hasAttribute('aria-disabled')) { b.removeAttribute('aria-disabled'); b.removeAttribute('aria-label'); b.dataset.tip = `${s} · KS 가슴둘레 ${KS[s]}cm${s === baseSize() ? ' · 기준(작업대)' : ''}` }
  }
}
let gz = 1, pan = null
// 12/6 브랜드 핏 '비교 전용'(사용자 결정): ?fit=1(그리고 ?grade=1)이면 '비교: 브랜드 고르기'로 그 브랜드의 사이즈별 실측(곡선에 있는 부위만)을
// KS 표의 해당 행 바로 아래에 비교 줄(브랜드 값 · 차이 = 브랜드 − KS 패턴)로 보인다. 그레이딩 표·패턴·요척·검증은 늘 KS(/api/grade에 source를 보내지 않음).
// 셔츠는 비교를 숨긴다(브랜드 시드가 티셔츠뿐). 꺼짐이면 요청·화면 그대로
// 12/10 P1 '선정 = 적용': 작업실에서 브랜드 핏을 적용한 버전이면 서버가 그 브랜드를 편차 출처로 쓴다(요청은 그대로, 응답에 source).
// 그때 표 위에 '편차 출처' 줄, 행 이름 뒤 [출처]/[가정] 꼬리표, 엔진이 옮긴 칸에 '조정' 위첨자를 붙인다. source가 없으면(KS) 화면은 예전 그대로
const FIT = (() => { try { return new URLSearchParams(location.search).get('fit') !== '0' } catch { return true } })()
let cmp = '', srcList = null
const CMP_PART = { chestHalfUnderarm: 'chest_half_cm', length: 'length_cm', shoulder: 'shoulder_cm' }
const BRAND_KO = { Uniqlo: '유니클로', Zara: '자라', 'Musinsa Standard': '무신사 스탠다드', COS: 'COS' }
const FIT_KO = { 'uniqlo-airism-cotton-crew': '크루넥', 'uniqlo-airism-cotton-oversized': '오버사이즈', 'zara-basic-training-cotton': '레귤러', 'musinsa-standard-regular-crew': '레귤러', 'musinsa-standard-oversized-crew': '오버사이즈', 'cos-interlock-cotton-crew': '릴랙스드' }
let srcChecked = null
const srcName = (e) => `${BRAND_KO[e.brand] || e.brand} ${FIT_KO[e.id] || ''}`.trim()
// 12/6 UX: 사이즈 그림 확대 배율(1 = 칸에 통째로 맞춤) · 끌어 옮기기

// 글자 13(cap)·15(ui)·20(sub)·32(title)만 쓴다. 묶음은 여백으로(선 없음), 표 패널만 반경 4·옅은 채움.
const CSS = `
#grBar { position: absolute; left: calc(var(--trw, -8px) + 16px); top: 36px; z-index: 30; display: flex; align-items: center; gap: 8px; font: var(--t6-ui); color: var(--c-fg); transition: left .16s var(--ease-std, ease); }
#grBar .gr-l, #grView .gr-l { flex: none; width: 44px; font: var(--t6-cap); color: var(--c-fg2); }
#grBar .seg > button, #grView .gr-vw .seg > button { height: 26px; min-width: 32px; justify-content: center; }
#grBar #grTable { height: 26px; margin-left: 8px; }
/* 교체(덮지 않음): 사이즈 보기 동안 작업대(2D·3D·도구 줄)는 자리만 두고 숨긴다 → 표·그림이 패턴·3D와 겹칠 일이 없고, 숨은 것은 누르기·탭 이동도 안 된다. 사이즈 줄만 남긴다 */
#wbCenter.gr-open > .w2d, #wbCenter.gr-open > .w3d, #wbCenter.gr-open > .tbar { visibility: hidden; }
#wbCenter.gr-open #grBar { visibility: visible; }
#wbCenter.gr-open #grBar { left: 8px; }   /* 사이즈 보기에서는 부자재 팔레트도 숨으니 왼쪽 선(8, 판 제목과 같은 선)으로 — 돌아가기·보기·캡션과 한 선 */
/* 12/6 UX: 부자재(?trims=1)와 함께면 사이즈 줄은 제자리(누른 버튼이 손 아래에서 84px 달아나지 않게), 대신 돌아가기·보기·캡션·근거 글을 그 선(레일 76 + 8)으로 옮긴다. 그림은 칸 폭 그대로 */
body.trims #wbCenter.gr-open #grBar { left: calc(var(--trw, -8px) + 16px); }
body.trims #grView { --gro: 84px; }
#wbCenter.gr-open #grTable { visibility: hidden; }
#wbCenter.gr-open #grBar [data-size]::before { display: none; }   /* 켠 뒤엔 사이즈 풀이가 '돌아가기'를 가리지 않게(KS 호칭은 표 패널 제목에 있다) */
#grView { position: absolute; inset: 0; z-index: 25; display: grid; grid-template-columns: minmax(0, 1fr) clamp(392px, 44%, 480px); column-gap: 24px; }   /* 12/11 N1: 사이즈 6칸(XS~XXL) 표가 1440에서 잘리지 않게 352 → 392 */
#grView > * { opacity: 0; transition: opacity .16s linear; }   /* 작업대는 바로 숨고(비치는 순간 없음) 내용만 옅게 들어온다 */
#grView.on > * { opacity: 1; }
#grView[hidden] { display: none; }
#grView .gr-main { position: relative; min-width: 0; min-height: 0; display: flex; flex-direction: column; padding-top: 66px; }
#grView #grBack { position: absolute; left: calc(var(--gro, 0px) + 2px); top: 4px; height: 24px; padding: 0 6px; gap: 6px; }
#grView .gr-vw { flex: none; display: flex; align-items: center; gap: 8px; height: 26px; margin-left: calc(var(--gro, 0px) + 8px); }
#grView .gr-fig { flex: none; margin: 20px 0 0; display: flex; justify-content: center; }
#grView .gr-fig svg { flex: none; display: block; }
#grView .gr-fig svg path, #grView .gr-fig svg rect { vector-effect: non-scaling-stroke; }
#grView .gr-fig svg text { paint-order: stroke; stroke: var(--c-bg); stroke-linejoin: round; }   /* 이름표가 선 위에 놓여도 읽히게 종이색 테 */
#grView .gr-cap { flex: none; margin: 0; padding: 12px 0 0 calc(var(--gro, 0px) + 8px); font: var(--t6-cap); color: var(--c-fg); display: flex; flex-wrap: wrap; align-content: flex-start; gap: 4px 16px; }
#grView .gr-cap span { display: inline-flex; align-items: center; gap: 8px; }
#grView .gr-cap i { flex: none; }
#grView .gr-cap i { display: inline-block; width: 20px; height: 0; border-top: 2px solid var(--c-fg); }
#grView .gr-cap i.r { border-color: #c8102e; }
#grView .gr-cap i.d { border-top: 1px dashed var(--c-fg2); }
#grView .gr-wait { margin: 20px 0 0 calc(var(--gro, 0px) + 8px); font: var(--t6-ui); color: var(--c-fg); }
#grView .gr-side { min-width: 0; min-height: 0; margin-bottom: var(--grb, 16px); padding: 20px 20px 16px; overflow-y: auto; scrollbar-width: thin; background: var(--fill6); border-radius: 4px; }
#grView .gr-t { margin: 0; font: var(--t6-ui); color: var(--c-fg2); display: flex; align-items: baseline; gap: 12px; }
#grView .gr-t b { font: var(--t6-title); letter-spacing: -.01em; color: var(--c-fg); }
#grView .gr-t i { display: none; }
#grView .gr-n { margin: 4px 0 0; font: var(--t6-cap); color: var(--c-fg2); }
#grView .gr-kpi { display: flex; gap: 28px; margin: 20px 0 0; }
#grView .gr-kpi > div { display: grid; gap: 2px; font: var(--t6-cap); color: var(--c-fg2); white-space: nowrap; }
#grView .gr-kpi b { font: var(--t6-sub); font-variant-numeric: tabular-nums; color: var(--c-fg); }
#grView .gr-kpi b small { font: var(--t6-cap); color: var(--c-fg2); margin-left: 3px; }
#grView .gr-sh { display: flex; align-items: baseline; gap: 8px; margin: 28px 0 8px; font: var(--t6-ui); font-weight: 600; color: var(--c-fg); }
#grView .gr-sh small { font: var(--t6-cap); color: var(--c-fg2); }
#grView table { border-collapse: collapse; width: 100%; font: var(--t6-cap); font-variant-numeric: tabular-nums; }
#grView th, #grView td { white-space: nowrap; height: 24px; padding: 0 8px; text-align: right; font-weight: 500; color: var(--c-fg2); }
#grView th:first-child, #grView td:first-child { text-align: left; padding-left: 0; color: var(--c-fg); }
#grView th:last-child, #grView td:last-child { padding-right: 0; }
#grView th.sel, #grView td.sel { background: var(--band); color: var(--c-fg); font-weight: 600; }
#grView thead th.sel { background: var(--inv-bg); color: var(--inv-fg); }
#grView .gr-notes { flex: none; margin: 0 0 var(--grb, 16px) calc(var(--gro, 0px) + 8px); padding-top: 16px; display: grid; gap: 6px; }
#grView .gr-foot { font: var(--t6-cap); color: var(--c-fg2); margin: 0; word-break: keep-all; }
#grView #grFit { margin-left: 8px; }
#grView #grFit[hidden] { display: none; }
#grView .gr-fig.zoomed { cursor: grab; touch-action: none; }
#grView .gr-fig.zoomed.panning { cursor: grabbing; }
#grView .gr-src { display: flex; align-items: center; gap: 8px; margin: 20px 0 0; font: var(--t6-cap); color: var(--c-fg2); }
#grView .gr-src select { flex: 1 1 auto; min-width: 0; height: 32px; padding: 0 8px; border: 0; border-radius: 0; background: var(--band); font: var(--t6-ui); color: var(--c-fg); }
#grView .gr-src select:focus-visible { outline: 2px solid var(--c-fg); outline-offset: 0; }
#grView .gr-src-n { margin: 6px 0 0; font: var(--t6-cap); color: var(--c-fg2); word-break: keep-all; }
#grView tr.gr-cb td:first-child, #grView tr.gr-cd td:first-child { padding-left: 12px; color: var(--c-fg2); }
#grView tr.gr-cd td { color: var(--c-fg); }
#grView table.gr-cmp th, #grView table.gr-cmp td { padding: 0 6px; }
#grView table.gr-cmp th, #grView table.gr-cmp td { height: 21px; }   /* 12/9 L2: 비교 줄이 늘어도 넥밴드 높이 행이 1440 첫 화면 안에 들어오게 */
#grView .gr-kpi:has(~ .gr-src) { margin-top: 14px; }
#grView .gr-src { margin-top: 14px; }
#grView table.gr-cmp th:first-child, #grView table.gr-cmp td:first-child { padding-left: 0; }
#grView table.gr-cmp tr.gr-cb td:first-child, #grView table.gr-cmp tr.gr-cd td:first-child { padding-left: 12px; }
#grView table.gr-cmp th:last-child, #grView table.gr-cmp td:last-child { padding-right: 0; }
#grView .gr-srcl { margin: 14px 0 0; font: var(--t6-cap); color: var(--c-fg2); word-break: keep-all; }
#grView .gr-srcl b { color: var(--c-fg); font-weight: 600; }
#grView td small.gr-tg { font: var(--t6-cap); font-size: 12px; color: var(--c-fg2); }
#grView td sup.gr-adj { font: 600 13px/1 var(--sans); color: var(--c-fg); margin-left: 2px; vertical-align: super; }
#grView table.gr-bt tbody tr { cursor: pointer; }
#grView table.gr-bt td { white-space: nowrap; vertical-align: top; height: auto; padding-top: 3px; padding-bottom: 3px; }
#grView table.gr-bt td:first-child { white-space: normal; word-break: keep-all; max-width: 104px; }
#grView table.gr-bt small.gr-d { display: block; margin: 0; line-height: 14px; }   /* KS 대비 차는 값 아래 줄(좁은 칸) */
#grView .gr-side { overflow-x: auto; }
#grView table.gr-six th, #grView table.gr-six td { padding: 0 3px; }
#grView table.gr-six td sup.gr-adj { margin-left: 1px; font-size: 12px; }   /* 12/11 D2: 6사이즈 표는 칸이 좁아 '조정' 대신 * (아래 풀이 줄에 '* 조정') */
#grView table.gr-six th:first-child, #grView table.gr-six td:first-child { padding-left: 0; }
#grView table.gr-six th:last-child, #grView table.gr-six td:last-child { padding-right: 0; }
#grView .gr-vw { height: auto; min-height: 26px; align-items: flex-start; }   /* 12/11 N1: 보기 탭 4개가 좁은 칸(1440)에서 두 줄이 될 때 위로 넘치지 않게 */
#grView .gr-vw .seg { flex-wrap: wrap; row-gap: 4px; }
@media (max-width: 1599px) { #grBar .gr-l, #grView .gr-vw .gr-l { display: none; } #grBar .seg > button { min-width: 26px; padding: 0 5px; } #grBar #grTable { margin-left: 4px; } }   /* 12/11 N1: 1440에서 사이즈 6칸이 가운데 칸 안에 들어가게 글자 머리('사이즈'·'보기')는 숨김 — 묶음 이름은 aria-label·풀이에 남음 */
#grView table.gr-bt tbody tr:hover td { color: var(--c-fg); }
#grView table.gr-bt tbody tr.hot td { background: var(--band); color: var(--c-fg); font-weight: 600; }
#grView table.gr-bt tbody tr.gr-mine { cursor: default; }
#grView table.gr-bt tbody tr.gr-mine td { color: var(--c-fg); font-weight: 600; }
#grView table.gr-bt tbody tr.hot td:first-child { box-shadow: inset 3px 0 0 var(--c-red, #c8102e); padding-left: 8px; }
#grView table.gr-bt tbody tr:focus-visible { outline: 2px solid var(--c-fg); outline-offset: -2px; }
#grView small.gr-d { font: var(--t6-cap); font-size: 12px; color: var(--c-fg2); margin-left: 3px; }
#grView .gr-err { margin: 20px 0 0 calc(var(--gro, 0px) + 8px); font: var(--t6-ui); color: var(--c-fg); }
/* 12/11 R4b: 못 만드는 사이즈(예: 여 셔츠 XS 깃이 입력 범위 밖) — 칸은 남기고 흐리게 + 취소선, 이유는 풀이(data-tip)·표 아래 한 줄 */
#grBar .seg > button.na { color: var(--c-fg3); text-decoration: line-through; cursor: not-allowed; }
#grView th.gr-na, #grView td.gr-na { color: var(--c-fg3); cursor: help; }
#grView .gr-foot.gr-na-n { color: var(--c-fg); }
@media (prefers-reduced-motion: reduce) { #grView > *, #grBar { transition: none; } }
`

function bar() {
  const b = document.createElement('div')
  b.id = 'grBar'
  const B = baseSize()
  b.innerHTML = `<span class="gr-l" data-tip="같은 패턴을 XS~XXL로 키우고 줄인 것(그레이딩). 기준은 지금 작업대 패턴의 사이즈">사이즈</span>
    <div class="seg" role="radiogroup" aria-label="사이즈">${SIZES.map((s) => `<button type="button" role="radio" data-size="${s}" aria-checked="${s === B}" class="${s === B ? 'sel' : ''}" data-tip="${s} · KS 가슴둘레 ${KS[s]}cm${s === B ? ' · 기준(작업대)' : ''}">${s}</button>`).join('')}</div>
    <button type="button" class="tlink" id="grTable" data-tip="사이즈별 치수 표와 원단 소요량(요척)">표</button>`
  b.addEventListener('click', (e) => {
    const s = e.target.closest('[data-size]')?.dataset.size
    if (s) return pick(s, s !== baseSize()) // 기준 사이즈 = 작업대 그대로(기준 표는 '표')
    if (e.target.closest('#grTable')) return pick(baseSize(), true)
  })
  return b
}

function overlay() {
  const v = document.createElement('section')
  v.id = 'grView'; v.hidden = true; v.setAttribute('aria-label', '사이즈 보기')
  v.addEventListener('click', (e) => {
    const t = e.target.closest('[data-view]')?.dataset.view
    if (t) { view = t; render(); if (t === 'brands') loadBrands() }
    if (e.target.closest('#grBack')) pick(baseSize(), false)
    const bi = e.target.closest('[data-brand]')?.dataset.brand; if (bi != null) { hot = bi; render() }
    if (e.target.closest('#grFit')) fitFig()
  })
  v.addEventListener('change', (e) => { if (e.target.id === 'grCmp') { cmp = e.target.value; render(); $('#grCmp')?.focus() } })   // 비교만 다시 그림(요청 없음, 표 값 그대로)
  // 확대한 그림은 끌어서 옮긴다(맞춤 상태에서는 아무 일 없음)
  v.addEventListener('pointerdown', (e) => {
    const svg = e.target.closest?.('.gr-fig svg'); if (!svg || gz <= 1.001 || e.button !== 0) return
    const vb = svg.viewBox.baseVal, r = svg.getBoundingClientRect()
    pan = { x: e.clientX, y: e.clientY, vx: vb.x, vy: vb.y, w: vb.width, h: vb.height, k: vb.width / r.width, svg }
    svg.setPointerCapture(e.pointerId); svg.parentElement.classList.add('panning')
  })
  v.addEventListener('pointermove', (e) => { if (!pan) return; setVb(pan.svg, pan.vx - (e.clientX - pan.x) * pan.k, pan.vy - (e.clientY - pan.y) * pan.k, pan.w, pan.h) })
  const end = () => { if (!pan) return; pan.svg.parentElement?.classList.remove('panning'); pan = null }
  v.addEventListener('pointerup', end); v.addEventListener('pointercancel', end)
  return v
}

const backBtn = () => `<button type="button" class="tlink" id="grBack" data-tip="사이즈 보기를 닫고 ${baseSize()} 작업대로(Esc)"><span aria-hidden="true">←</span>${size === baseSize() ? '작업대로 돌아가기' : `${baseSize()}으로 돌아가기`}</button>`

async function pick(s, show) {
  size = s; open = show
  for (const b of document.querySelectorAll('#grBar [data-size]')) { const on = b.dataset.size === s; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)) }
  const v = $('#grView'), host = $('#wbCenter')
  host.classList.toggle('gr-open', open)
  if (!open) { v.classList.remove('on'); v.hidden = true; view = 'pattern'; return }   // 다시 열면 패턴부터
  v.hidden = false; requestAnimationFrame(() => v.classList.add('on'))
  if (!last || last.size !== s) v.innerHTML = `<div class="gr-main">${backBtn()}<p class="gr-wait" role="status">${esc(s)} 사이즈를 그리는 중…</p></div>`
  await load()
  if (view === 'brands') loadBrands()
}

async function load() {
  const my = ++seq
  let r
  if (FIT && !srcList) srcList = await fetch('/api/fit/entries').then((x) => x.json()).then((j) => { srcChecked = j.checked; return j.entries || [] }).catch(() => [])
  if (na?.[size]) r = { ok: false, error: `${size}는 만들 수 없어요 — ${na[size]}`, unavailable: na }   // 12/11 R4b: 이미 아는 못 만드는 사이즈는 다시 묻지 않는다(이유만)
  else try { const qs = `size=${size}&width=150&sizes=all`; r = (await calc('grade', { qs, serverUrl: `/api/grade?${qs}` })).body } catch (e) { r = { error: '서버에 닿지 않았어요. 잠시 뒤 다시 눌러 주세요.' } }
  if (my !== seq) return
  if (r?.unavailable) { na = r.unavailable; markNa() }
  last = r
  render()
}

// 그림 크기·글자 맞춤. 그림은 칸 폭과 남은 높이(조작 줄 아래 ~ 근거 글 위) 안에 통째로 들어가게 줄이고(잘림 0), 위쪽·가운데에 붙인다.
// 그림 안 글자는 viewBox 축소로 같이 줄어드니 조각 이름만 남기고 화면에서 13px이 되게 키운다(치수·범례 글자는 표·캡션(HTML)이 맡는다).
function fitText() {
  const v = $('#grView'), svg = $('.gr-fig svg', v), fig = $('.gr-fig', v), main = $('.gr-main', v); if (!svg || !main.clientWidth) return
  const texts = [...svg.querySelectorAll('text')]
  if (!svg.__geo) { // 선만의 바깥 사각형(한 번)
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9
    for (const e of svg.querySelectorAll('path, rect, circle')) { const b = e.getBBox(); if (!b.width && !b.height) continue; x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.width); y1 = Math.max(y1, b.y + b.height) }
    if (x1 < x0) return   // 12/11 N1: 그릴 선이 아직 없음(실루엣 비교 계산 중)
    svg.__geo = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 }
    for (const t of texts) { t.dataset.y = t.getAttribute('y'); t.dataset.fs = parseFloat(getComputedStyle(t).fontSize) }
  }
  const W = fig.clientWidth, H = Math.max(120, main.clientHeight - fig.offsetTop - $('.gr-cap', v).offsetHeight - $('.gr-notes', v).offsetHeight)
  let box = svg.__geo, k = 1
  for (let i = 0; i < 3; i++) {
    k = Math.min((W - 4) / box.width, (H - 4) / box.height)
    const pad = 2 / k
    svg.setAttribute('viewBox', `${(box.x - pad).toFixed(1)} ${(box.y - pad).toFixed(1)} ${(box.width + 2 * pad).toFixed(1)} ${(box.height + 2 * pad).toFixed(1)}`)
    svg.style.width = Math.floor((box.width + 2 * pad) * k) + 'px'; svg.style.height = Math.floor((box.height + 2 * pad) * k) + 'px'
    // 키운 글자는 원래 윗선을 지킨다(아래로 자람 — 이름표가 조각 선을 덮지 않게)
    const put = []
    for (const t of texts) { const fs = 13 / k; t.style.display = ''; t.style.fontSize = fs.toFixed(2) + 'px'; t.style.strokeWidth = (5 / k).toFixed(2) + 'px'; t.setAttribute('y', (+t.dataset.y + Math.max(0, fs - t.dataset.fs) * 0.72).toFixed(1)); if (t.hasAttribute('transform')) t.removeAttribute('transform')
      // 이름표끼리 겹치면 한 줄씩 아래로(두 번까지), 그래도 겹치면 그 이름표는 뺀다(조각 이름은 왼쪽 '조각' 목록에도 있다)
      const hit = () => { const b = t.getBBox(); return put.some((q) => b.x < q.x + q.width && q.x < b.x + b.width && b.y < q.y + q.height && q.y < b.y + b.height) }
      for (let n = 0; n < 2 && hit(); n++) t.setAttribute('y', (+t.getAttribute('y') + fs * 1.3).toFixed(1))
      if (hit()) t.style.display = 'none'; else put.push(t.getBBox()) }
    box = svg.getBBox()
  }
  svg.__vb0 = svg.getAttribute('viewBox').split(' ').map(Number)   // 맞춤 viewBox(확대의 기준)
  gz = 1; showFit()
}

// ---- 12/6 UX: 사이즈 그림 확대/축소(핀치 · ⌘휠 · ⌘± · 맞춤) — 그림 칸만 키운다(페이지 줌으로 새지 않게 app/pane-zoom.js). 1~12배, 맞춤보다 작게는 안 줄인다 ----
const figSvg = () => $('#grView .gr-fig svg')
function showFit() { const b = $('#grFit'), f = $('#grView .gr-fig'); if (b) b.hidden = gz <= 1.001; f?.classList.toggle('zoomed', gz > 1.001) }
function setVb(svg, x, y, w, h) {
  const [bx, by, bw, bh] = svg.__vb0
  x = Math.max(bx, Math.min(bx + bw - w, x)); y = Math.max(by, Math.min(by + bh - h, y))   // 맞춤 상자 밖으로 끌려 나가지 않게
  svg.setAttribute('viewBox', `${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)}`)
}
function zoomFig(k, cx, cy) {
  const svg = figSvg(); if (!svg?.__vb0) return
  const g1 = Math.max(1, Math.min(12, gz * k)); if (Math.abs(g1 - gz) < 1e-6) return
  const vb = svg.viewBox.baseVal, r = svg.getBoundingClientRect(), [, , bw, bh] = svg.__vb0
  const fx = Math.max(0, Math.min(1, (cx - r.left) / r.width)), fy = Math.max(0, Math.min(1, (cy - r.top) / r.height))
  const w = bw / g1, h = bh / g1
  gz = g1
  if (gz <= 1.001) { gz = 1; svg.setAttribute('viewBox', svg.__vb0.map((v) => v.toFixed(1)).join(' ')) }
  else setVb(svg, vb.x + (vb.width - w) * fx, vb.y + (vb.height - h) * fy, w, h)
  showFit()
}
function fitFig() { const svg = figSvg(); if (!svg?.__vb0) return; gz = 1; svg.setAttribute('viewBox', svg.__vb0.map((v) => v.toFixed(1)).join(' ')); showFit() }

// ---- 12/11 N1 실루엣 비교: 같은 사이즈를 브랜드마다 적용한 앞판 실루엣을 겹친다(GET /api/grade/brands, 작업실 브랜드 핏 적용과 같은 계산 · 그린 패턴 윤곽) ----
// 위계(Lectra 겹쳐 보기와 같은 규칙): KS 검정 굵게 · 고른 브랜드 빨강 하나 · 나머지 회색 점선. 표의 줄을 누르면 빨강이 그 브랜드로
let brands = null, brandsKey = '', hot = ''
async function loadBrands() {
  const k = `${size}|${last?.v ?? ''}`
  if (brandsKey === k && brands) return
  brandsKey = k; brands = null
  let r
  try { r = (await calc('brands', { qs: `size=${size}`, serverUrl: `/api/grade/brands?size=${size}` })).body } catch { r = { error: '서버에 닿지 않았어요. 잠시 뒤 다시 눌러 주세요.' } }
  if (brandsKey !== k) return
  brands = r
  if (r.items && !r.items.some((i) => i.id === hot && i.id !== 'ks')) hot = r.nearest || r.items[1]?.id || ''   // 12/11 D2: 처음 빨강 = 내 패턴과 가장 비슷한 브랜드
  if (view === 'brands') render()
}
const BTAG = { '[출처 브랜드]': '[출처]', '[브랜드 역산]': '[브랜드 역산]', '[가정]': '[가정]', '[KS]': '[KS]', '정의 다름': '정의 다름', '값 없음': '값 없음' }
function brandFigure() {
  const b = brands
  if (!b || b.error || !b.items) return { svg: '<svg xmlns="http://www.w3.org/2000/svg"/>', cap: `<span>${esc(b?.error || `${size} 브랜드별 실루엣을 그리는 중…`)}</span>` }
  const vb = (bx) => { const p = 20; return `${-bx.x1 - p} ${bx.y0 - p} ${2 * (bx.x1 + p)} ${bx.y1 - bx.y0 + 2 * p}` }
  const k = 1, path = (poly, mirror) => poly.map(([x, y], i) => `${i ? 'L' : 'M'}${((mirror ? -x : x) * k).toFixed(1)} ${(y * k).toFixed(1)}`).join('') + 'Z'
  // 12/11 D2: 기준 = 내 패턴(검정 굵게) · 고른 브랜드 빨강 하나 · KS 표준과 그 밖 브랜드 회색 점선
  const order = [...b.items.filter((i) => i.id !== hot), { ...b.mine, id: 'mine' }, ...b.items.filter((i) => i.id === hot)].filter((it) => it.poly)
  const paths = order.map((it) => {
    const isHot = it.id === hot, isMine = it.id === 'mine'
    const st = isHot ? 'style="stroke: var(--c-red, #c8102e)" stroke-width="2" vector-effect="non-scaling-stroke"' : isMine ? 'stroke="currentColor" stroke-width="1.6" vector-effect="non-scaling-stroke"' : 'stroke="#8a8a8a" stroke-width="1" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"'
    return `<g data-brand-path="${esc(it.id)}"><path d="${path(it.poly, false)}" fill="none" ${st}/><path d="${path(it.poly, true)}" fill="none" ${st}/></g>`
  }).join('')
  const h = b.items.find((i) => i.id === hot)
  const cap = `<span><i></i>내 패턴 ${esc(size)}</span>${h ? `<span><i class="r"></i>${esc(h.name)} ${esc(size)}</span>` : ''}<span><i class="d"></i>KS 표준·그 밖 브랜드 ${esc(size)}</span>`
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb(b.box)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(size)} 브랜드별 앞판 실루엣 겹쳐 보기" style="color: var(--c-fg)">${paths}</svg>`, cap }
}
function brandTable() {
  const b = brands
  if (!b?.items) return `<h4 class="gr-sh">같은 ${esc(size)} · 브랜드별<small>${esc(b?.error || '계산 중…')}</small></h4>`
  // 12/11 D2: 차이 = 브랜드 − 내 패턴(같은 사이즈). 브랜드 값은 사이즈표 그대로, 없는 값은 '값 없음'·'정의 다름'(숫자를 만들지 않음)
  const d = (x) => (x == null || Math.abs(x) < 0.05 ? '' : `<small class="gr-d">${x > 0 ? '+' : '−'}${Math.abs(x)}</small>`)
  const cell = (it, k) => { const t = it.tags?.[k] || '', back = t === '[브랜드 역산]'; if (it[k] == null) return `<td data-tag="${esc(t)}" data-tip="${esc(BTAG[t] || t)}">${esc(BTAG[t] || '—')}</td>`; return `<td data-tag="${esc(t)}" data-tip="${esc(BTAG[t] || t)}${back ? ' · 표에 없는 사이즈 — 그 브랜드의 가까운 구간 편차로 역산' : ''}">${it[k]}${back ? '<sup class="gr-adj">역산</sup>' : ''}${d(it.diff?.[k])}</td>` }
  const m = b.mine
  const rows = `<tr class="gr-mine" data-brand-mine="1"><td>내 패턴</td><td>${m.chest}</td><td>${m.length}</td><td>${m.shoulder}</td></tr>` + b.items.map((it) => `<tr data-brand="${esc(it.id)}" class="${it.id === hot ? 'hot' : ''}" tabindex="0" aria-selected="${it.id === hot}"><td>${esc(it.name)}${it.id === b.nearest ? ' <small class="gr-d" data-near="1">가장 비슷</small>' : ''}</td>${cell(it, 'chest')}${cell(it, 'length')}${cell(it, 'shoulder')}</tr>`).join('')
  const nBack = b.items.filter((i) => Object.values(i.tags || {}).includes('[브랜드 역산]')).length
  return `<h4 class="gr-sh" id="grBrandH">같은 ${esc(size)} · 내 패턴과 브랜드<small>cm · 차이 = 브랜드 − 내 패턴${nBack ? ` · [브랜드 역산] ${nBack}곳` : ''}</small></h4>
    <table class="gr-bt" id="grBrands"><thead><tr><th scope="col">핏</th><th scope="col">가슴단면</th><th scope="col">총장</th><th scope="col">어깨</th></tr></thead><tbody>${rows}</tbody></table>`
}

function figure(r) {
  if (view === 'brands') return brandFigure()
  const raw = view === 'nest' ? r.nestSvg : view === 'marker' ? r.markerSvg : r.svg
  const doc = new DOMParser().parseFromString(raw || '<svg xmlns="http://www.w3.org/2000/svg"/>', 'image/svg+xml'), svg = doc.documentElement
  svg.removeAttribute('width'); svg.removeAttribute('height')
  let cap
  if (view === 'pattern') {
    for (const t of svg.querySelectorAll('.t-sub, .t-cap, .t-dim')) t.remove()
    cap = `<span>${size === baseSize() ? `${esc(size)} 패턴(기준) · 고치기는 작업대에서` : `${esc(size)} 패턴 · 보기 전용 — 선 고치기와 3D는 ${esc(baseSize())}에서`}</span>`
  } else if (view === 'nest') {
    svg.querySelector('text[text-anchor="end"]')?.remove()
    cap = `<span><i></i>${esc(baseSize())}(기준)</span>${size === baseSize() ? '' : `<span><i class="r"></i>${esc(size)}</span>`}<span><i class="d"></i>그 밖 사이즈</span>`
  } else {
    const t = svg.querySelector('text'); cap = `<span>${esc(t?.textContent || '원단 배치')}</span>`; t?.remove()
    if (size !== baseSize()) cap += `<span><i class="r"></i>${esc(size)} 조각</span>`
  }
  return { svg: svg.outerHTML, cap }
}

function render() {
  const v = $('#grView'), r = last
  if (r?.item === 'shirt' && view === 'brands') view = 'pattern'   // 12/11 N1: 실루엣 비교는 티만
  if (!r || r.error) {
    v.innerHTML = `<div class="gr-main">${backBtn()}<p class="gr-err" role="alert">${esc(r?.error || '사이즈를 그리지 못했어요.')}</p></div>`
    return
  }
  const yd = r.yardage, ys = yd.bySize[size]
  // 12/11 R4b: 못 만든 사이즈도 열은 남긴다(값 '—', 이유는 풀이) — 6칸 줄과 표의 열이 같은 순서·같은 수
  const NA = r.unavailable || {}, COLS = SIZES.filter((s) => r.sizes.includes(s) || NA[s])
  const naTd = (s) => `<td class="gr-na" data-na="${s}" data-tip="${esc(`${s} 만들 수 없음 — ${NA[s]}`)}">—</td>`
  const cols = COLS.map((s) => (NA[s] ? `<th scope="col" class="gr-na" data-na="${s}" data-tip="${esc(`${s} 만들 수 없음 — ${NA[s]}`)}">${s}</th>` : `<th scope="col" class="${s === size ? 'sel' : ''}">${s}</th>`)).join('')
  // 비교 줄(?fit=1, 티만): 고른 브랜드의 사이즈별 상품 페이지 실측을 KS 행 바로 아래에. 곡선에 없는 부위·사이즈는 줄·칸을 비우고(외삽 없음), 정의가 다른 총장은 뺀다
  const ce = null   // 12/11 D2: 표 안 '비교: 브랜드 고르기' 줄은 뺌 — 같은 사이즈 브랜드 비교는 작업실 '브랜드 핏' 탭과 '실루엣 비교'(내 패턴 기준)로 옮김
  const bval = (x, s) => { const part = CMP_PART[x.key], lad = ce?.ladder?.[part], i = ce ? (ce.sizes.indexOf(s) >= 0 ? ce.sizes.indexOf(s) : s === 'XXL' ? ce.sizes.indexOf('2XL') : -1) : -1;   /* 12/11 N1: 2XL = XXL */ return lad && i >= 0 && lad[i] != null ? lad[i] : null }
  const cmpOk = (x) => ce && CMP_PART[x.key] && ce.ladder?.[CMP_PART[x.key]] && !(CMP_PART[x.key] === 'length_cm' && !ce.length_comparable)
  const sgn1 = (d) => (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d).toFixed(1)
  const cmpRows = (x) => {
    if (!cmpOk(x)) return ''
    const b = (s) => bval(x, s), ks = (s) => x.cells[s].mm / 10
    return `<tr class="gr-cb" data-cmp="${esc(x.key)}"><td data-tip="${esc(srcName(ce))} 상품 페이지 실측(참고 비교, 표 값에 안 씀)">${esc(ce.brand === 'Musinsa Standard' ? '무신사' : BRAND_KO[ce.brand] || ce.brand)}</td>${COLS.map((s) => NA[s] ? naTd(s) : `<td class="${s === size ? 'sel' : ''}" data-v="${b(s) ?? ''}">${b(s) == null ? '—' : Number(b(s).toFixed(1))}</td>`).join('')}<td></td></tr>
      <tr class="gr-cd" data-cmpd="${esc(x.key)}"><td data-tip="브랜드 − ${SRC ? '표 값' : 'KS 패턴'}(cm)">차이</td>${COLS.map((s) => NA[s] ? naTd(s) : `<td class="${s === size ? 'sel' : ''}">${b(s) == null ? '—' : sgn1(Math.round((b(s) - ks(s)) * 10) / 10)}</td>`).join('')}<td></td></tr>`
  }
  // 브랜드 출처(적용한 핏): 행 꼬리표 = 고른 사이즈의 출처, 칸 '조정' = 검증기 통과를 위해 엔진이 옮긴 양(engine/grade/source.mjs ENGINE_FIX)
  const SRC = r.source || null, TG = { '[출처 브랜드]': '[출처]', '[가정]': '[가정]', '[KS]': '[KS]', '[브랜드 역산]': '[브랜드 역산]' }
  const tagOf = (x) => (SRC && x.src ? `<small class="gr-tg" data-tag="${esc(x.src[size])}" data-tip="${esc(x.src[size] === '[출처 브랜드]' ? '브랜드 상품 페이지 사이즈 곡선' : x.src[size] === '[브랜드 역산]' ? '브랜드 표에 없는 사이즈 — 그 브랜드의 가까운 구간 편차로 역산' : x.src[size] === '[가정]' ? '브랜드 가슴 변화를 KS 비율로 따라감(가정)' : 'KS 규칙')}">${esc(TG[x.src[size]] || x.src[size] || '')}</small>` : '')
  // 조정 = 검증기 통과를 위해 엔진이 옮긴 양(브랜드 출처 · 12/11 N1 KS 끝 사이즈 XS·XXL). 검증 기준은 그대로
  const cellOf = (x, s) => { const a = x.adjust?.[s]; const v = Number((x.cells[s].mm / 10).toFixed(2)); return a ? `<td class="${s === size ? 'sel' : ''}" data-adj="${a.mm}" data-tip="${esc(a.why || '')} · ${SRC ? '브랜드 값' : 'KS 걸음'}에서 ${a.mm > 0 ? '+' : '−'}${Math.abs(a.mm)}mm 조정">${v}<sup class="gr-adj" aria-label="조정">${COLS.length > 4 ? '*' : '조정'}</sup></td>` : `<td class="${s === size ? 'sel' : ''}">${v}</td>` }
  // 브랜드 출처면 마지막 칸 '편차'(KS 걸음) 대신 '근거' 꼬리표(같은 폭 — 1440에서 표가 칸을 넘지 않게)
  const stepOf = (x) => (SRC && x.src ? `<td class="gr-tgc">${tagOf(x)}</td>` : `<td>${x.gradeCm ? '±' + x.gradeCm : '0'}</td>`)
  const rows = r.pom.rows.filter((x) => x.graded).map((x) => `<tr data-key="${esc(x.key)}"><td data-tip="${esc(x.name)}">${esc(SHORT[x.key] || x.name)}</td>${COLS.map((s) => (NA[s] ? naTd(s) : cellOf(x, s))).join('')}${stepOf(x)}</tr>${cmpRows(x)}`).join('')
  const srcEntry = SRC ? (srcList || []).find((e) => e.id === SRC.id) : null
  const nBack = SRC ? Object.values(SRC.steps || {}).reduce((t, row) => t + Object.values(row).filter((c) => c.tag === '[브랜드 역산]').length, 0) : 0
  const nAdj = SRC ? (SRC.adjustments || []).length : 0
  const srcLine = SRC ? `<p class="gr-srcl" id="grSrc">그레이딩 기준 <b>${esc(srcEntry ? srcName(srcEntry) : SRC.label)}</b> 사이즈표 편차 · ${esc(r.base)} 패턴은 그대로(브랜드 핏 탭에서 고름) · [출처] 브랜드 사이즈 곡선${nBack ? ' · [브랜드 역산] 표에 없는 사이즈를 브랜드 편차로 채움' : ''} · [가정] 가슴 변화를 KS 비율로 따라감${nAdj ? ` · <b>${COLS.length > 4 ? '* ' : ''}조정</b> ${nAdj}칸(검증기 통과)` : ''}${SRC.unresolved?.length ? ` · 검증 실패 남음 ${SRC.unresolved.length}` : ''}</p>` : ''
  const assumedLen = ce && ce.length_comparable && /\[가정/.test(ce.length_definition || '')
  const cmpSel = false ? `<label class="gr-src"><span>비교</span><select id="grCmp" aria-label="비교: 브랜드 고르기"><option value="">브랜드 고르기 · 비교 안 함</option>${(srcList || []).map((e) => `<option value="${esc(e.id)}"${e.id === cmp ? ' selected' : ''}>${esc(srcName(e))}</option>`).join('')}</select></label>
      <p class="gr-src-n" id="grCmpN">${ce ? `${esc(srcName(ce))}(${esc(ce.item)}) 상품 페이지 실측 · 확인 ${esc(srcChecked || '날짜 없음')} · 차이 = 브랜드 − ${SRC ? '표 값' : 'KS 패턴'} · 곡선에 있는 부위만${assumedLen ? ' · <b>[가정]</b> 총장 = 어깨 옆점 기준' : ''}${!ce.length_comparable ? ' · 총장은 정의가 달라 뺌' : ''}` : SRC ? '비교만 · 표·패턴·요척은 적용한 핏 곡선' : '비교만 · 표·패턴·요척은 KS 규칙(작업실 브랜드 핏에서 바꿈)'}</p>` : ''
  const yrows = `<tr><td>1벌당 cm</td>${COLS.map((s) => NA[s] ? naTd(s) : `<td class="${s === size ? 'sel' : ''}">${yd.bySize[s].perGarmentCm}</td>`).join('')}</tr>
    <tr><td data-tip="조각 넓이 ÷ 쓴 원단 넓이">배치 효율 %</td>${COLS.map((s) => NA[s] ? naTd(s) : `<td class="${s === size ? 'sel' : ''}">${yd.bySize[s].efficiency}</td>`).join('')}</tr>
    ${r.item === 'shirt' ? '' : `<tr><td>립 넥밴드 cm</td>${COLS.map((s) => NA[s] ? naTd(s) : `<td class="${s === size ? 'sel' : ''}">${yd.bySize[s].ribCm}</td>`).join('')}</tr>`}`
  const vs = r.verify[size]?.adjusted
  const fig = figure(r)
  gz = 1; pan = null
  v.innerHTML = `<div class="gr-main">
      ${backBtn()}
      <div class="gr-vw"><span class="gr-l">보기</span><div class="seg" role="tablist" aria-label="보기">${[['pattern', '패턴', '이 사이즈 패턴'], ['nest', '겹쳐 보기', '여섯 사이즈를 한 자리에 겹친 그림'], ['marker', '배치', '원단 위에 조각을 놓은 그림(마커)'], ...(r.item === 'shirt' ? [] : [['brands', '실루엣 비교', `같은 ${size}라도 브랜드마다 다른 사이즈감 — 앞판 실루엣을 겹쳐 봄`]])].map(([k, n, tip]) => `<button type="button" role="tab" data-view="${k}" aria-selected="${view === k}" class="${view === k ? 'on' : ''}" data-tip="${tip}">${n}</button>`).join('')}</div><button type="button" class="tlink" id="grFit" hidden data-tip="${keyLabel('그림을 칸에 통째로 맞춤(⌘0)')}">맞춤</button></div>
      <figure class="gr-fig" aria-label="${view === 'nest' ? '사이즈 겹쳐 보기' : view === 'marker' ? '원단 배치' : size + ' 패턴'}">${fig.svg}</figure>
      <p class="gr-cap">${fig.cap}</p>
      <div class="gr-notes">
        ${Object.keys(NA).map((s) => `<p class="gr-foot gr-na-n" data-na-note="${s}">${s} 만들 수 없음 — ${esc(NA[s])}</p>`).join('')}
        <p class="gr-foot">${esc(yd.mixLabel)} 한 마커 ${yd.mix.markerCm}cm(1벌당 ${yd.mix.perGarmentCm}) · 효율 ${yd.mix.efficiency}%. 시접 포함 윤곽을 결 방향 고정(0°·180°)으로 놓은 근사, 귀 ${yd.selvageCm}cm씩 뺌 — 실제 마커와 다를 수 있어요.</p>
        <p class="gr-foot">${SRC ? `편차 출처 ${esc(srcEntry ? srcName(srcEntry) : SRC.label)} 상품 페이지 곡선(가슴·총장·어깨) + KS 규칙(나머지)${nBack ? ` · [브랜드 역산] ${nBack}칸(표에 없는 사이즈)` : ''}` : '편차 근거 KS K 0050(가슴 5cm 간격)·공개 스펙'}. [가정] ${r.assumed}개${r.ksAdjust?.length ? ` · 끝 사이즈 ${COLS.length > 4 ? '* ' : ''}조정 ${r.ksAdjust.length}칸(검증기 통과)` : ''}. 그린 패턴에서 다시 잰 값, 표와의 차 최대 ${r.pom.maxErrMm}mm.</p>
      </div>
    </div>
    <aside class="gr-side" aria-label="${esc(size)} 치수와 요척">
      <h3 class="gr-t"><b>${esc(size)}</b><i> · </i><span>${r.verifyBody?.sex === 'f' ? '공용 KS' : 'KS'} 가슴 ${r.ks[size]}</span></h3>
      <p class="gr-n">${size === r.base ? '기준 사이즈 · 지금 작업대의 패턴' : `${esc(r.base)}에서 ${Math.abs(SIZES.indexOf(size) - SIZES.indexOf(r.base))}단계 ${SIZES.indexOf(size) > SIZES.indexOf(r.base) ? '키운' : '줄인'} 패턴`}</p>
      <div class="gr-kpi">
        <div class="gr-yd" data-tip="요척 = 옷 1벌에 드는 원단 길이. 원단 폭 ${yd.widthCm}cm 기준"><span>요척 ${yd.widthCm}폭</span><b>${ys.perGarmentCm}<small>cm/벌</small></b></div>
        <div data-tip="조각 넓이 ÷ 쓴 원단 넓이"><span>배치 효율</span><b>${ys.efficiency}<small>%</small></b></div>
        ${vs ? `<div data-tip="이 사이즈 패턴을 검증기로 다시 본 결과"><span>검증</span><b>실패 ${vs.fail}<small>경고 ${vs.warn}</small></b></div>` : ''}
      </div>
      ${srcLine}${cmpSel}
      ${view === 'brands' ? brandTable() : ''}
      <h4 class="gr-sh">치수<small>${SRC ? 'cm · 근거 = 고른 사이즈 값의 출처' : 'cm · 편차 = 사이즈당 늘고 주는 양'}</small></h4>
      <table class="${[ce ? 'gr-cmp' : '', COLS.length > 4 ? 'gr-six' : ''].join(' ').trim()}"><thead><tr><th scope="col">재는 자리</th>${cols}<th scope="col">${SRC ? '근거' : '편차'}</th></tr></thead><tbody>${rows}</tbody></table>
      <h4 class="gr-sh">요척<small>원단 소요량 · 폭 ${yd.widthCm}cm</small></h4>
      <table class="${COLS.length > 4 ? 'gr-six' : ''}"><thead><tr><th scope="col"></th>${cols}</tr></thead><tbody>${yrows}</tbody></table>
    </aside>`
  fitText()
}

function init() {
  const host = $('#wbCenter'), w2d = $('#w2d')
  if (!host || !w2d || $('#grBar')) return
  const st = document.createElement('style'); st.id = 'grCss'; st.textContent = CSS; document.head.appendChild(st)
  const v = overlay(); host.appendChild(v); w2d.appendChild(bar())
  ro = new ResizeObserver(() => { if (open) fitText() }); ro.observe(v)
  document.addEventListener('keydown', (e) => { if (open && e.key === 'Escape' && !e.defaultPrevented) { e.stopPropagation(); pick(baseSize(), false) } }, true)
  // 12/11 N1: 표의 브랜드 줄 키보드(Enter · Space)로 빨강 옮기기
  v.addEventListener('keydown', (e) => { const tr = e.target.closest?.('tr[data-brand]'); if (tr && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); hot = tr.dataset.brand; render(); $(`#grView tr[data-brand="${hot}"]`)?.focus() } })
  // 12/11 N1: 작업대 패턴이 바뀌면(시작에서 고른 사이즈로 새로 만들기 · 되돌리기) 사이즈 줄의 기준을 다시 맞춘다. 보기가 열려 있지 않을 때만(열려 있으면 닫을 때 맞춤)
  window.addEventListener('lunarea:view', () => {
    brands = null; brandsKey = ''; na = null; markNa()   // 12/11 R4b: 새 패턴이면 못 만드는 사이즈를 다시 받는다
    if (open) return
    size = baseSize(); last = null
    for (const b of document.querySelectorAll('#grBar [data-size]')) { const on = b.dataset.size === size; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); b.dataset.tip = `${b.dataset.size} · KS 가슴둘레 ${KS[b.dataset.size]}cm${on ? ' · 기준(작업대)' : ''}` }
  })
  // 12/6 UX: 사이즈 보기 중 작업대를 바꾸는 단축키 — 되돌리기(⌘Z · ⌘⇧Z · ⌘Y) · 몸 바꾸기(F · M)는 보기를 닫고 작업대에 그대로 적용(바뀌는 것이 눈에 보이게),
  // 안 보이는 부자재를 떼는 Delete · Backspace는 보기 동안 막는다
  document.addEventListener('keydown', (e) => {
    if (!open || e.defaultPrevented || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')) return
    const k = e.key.toLowerCase(), mod = e.metaKey || e.ctrlKey
    if ((mod && (k === 'z' || k === 'y')) || (!mod && !e.altKey && (k === 'f' || k === 'm'))) { pick(baseSize(), false); return }
    if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); e.stopPropagation() }
  }, true)
  registerPane({ el: () => $('#grView .gr-fig'), active: () => open, zoom: (k, x, y) => zoomFig(k, x, y), fit: fitFig })
  window.__grade = { reset: () => { if (!open) { last = null } brands = null; brandsKey = '' }, pick, state: () => ({ size, open, view, last, zoom: gz, cmp, base: baseSize(), brands, hot }), setCmp: (id) => { cmp = id || ''; render() }, setHot: (id) => { hot = id; render() }, loadBrands }
}

const on = () => window.__gradeEnabled === true || new URLSearchParams(location.search).get('grade') !== '0'
if (on()) (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', init) : init())
