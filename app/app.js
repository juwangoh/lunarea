import { createCanvas } from '/app/canvas.js'
import { keyLabel } from '/app/keys.js' // 12/14 U2: ⌘ / Ctrl 표시 하나로
import { registerPane, orbitZoom } from '/app/pane-zoom.js'
import { guide } from '/app/guide.js'
import { lines } from '/app/guide-lines.js'
import { flatSvg, compareSvg, measuredFromThumb, CMP_KEYS } from '/app/flat.js'
import { swapScreens, logoToMain, logoPulse, installMorph, rollChanged, installGlowRings, MOTION } from '/app/motion.js'
import { createWorkbench, dragLabel, createTrims, TRIMS_ON } from '/app/workbench.js'
import { createVerifyScreen } from '/app/verify-screen.js'
import { createDetails } from '/app/details.js'
import { createDemo } from '/app/demo.js'
import { renderTechpack } from '/app/techpack-view.js'
import { renderPartRows, partPieceCount } from '/app/trim-pieces.js' // 12/14 T1 부자재 패턴 행(포켓 · 플랩 · 심지) · ?trimpieces=0 끔
import { sizePickHtml, wireSizePick, saySize, SIZE_ORDER } from '/app/size-pick.js' // 12/11 N1 시작 03 제작 사이즈 먼저 고르기
import { postJson, getJson, setBusyNotice, importRetry } from '/app/net.js' // Q 12/15: 서버가 바쁠 때(502 · 503 · 504 · 연결 끊김) 다시 묻기 · 안내
// 12/11 D2 결정 9: 작업실 3D 몸 = 고른 사이즈 체형. 12/12: 정적 import였을 때 옛 서버(PUBLIC에 engine/grade 없음)가 404를 내면 앱 전체가 안 떴다 → 늦게 불러오고, 실패하면 기본 몸 그대로
let sizedBody = null
importRetry('/engine/grade/rules.mjs').then((m) => { sizedBody = m.sizedBody }).catch(() => {})
// 출처 이름표(engine/verify/sources.mjs, 읽기만). 정적 import로 두면 옛 서버(경로 미공개)에서 앱 전체가 멈추므로 동적으로, 실패하면 리포트의 출처만 쓴다
let SOURCES = {}
importRetry('/engine/verify/sources.mjs').then((m) => { SOURCES = m.SOURCES || {}; if (view && !view.empty && tab === 'work') renderSpec() }).catch(() => {})
import { withIndicator, busyButton, sendFeedback, copyText, progressButton, shake, countUp, toast, hideToast, setSwitch, segHtml, setSeg, cbHtml, rdHtml, arrowNav, checkHtml } from '/app/controls.js'
import { normalize, STD, LIMITS } from '/engine/draft/tee/options.mjs'
import { sampleEdges, saOfEdge } from '/engine/draft/sa.mjs'
import { shirtFlatSvg, STD_SHIRT_FLAT, SHIRT_DIM_SIDE } from '/app/flat-shirt.js'
import { shirtOn, SHIRT_STD, SHIRT_LIMITS, SHIRT_REQUIRED, SHIRT_FIELDS, SHIRT_FIELDS_MORE, SHIRT_FIELD_CB, shirtStep, shirtFill, shirtFlatM, SHIRT_OPTS_DEFAULT, SHIRT_BUTTONS, SHIRT_OPTIONS, optLabel,
  SHIRT_FAB_IDS, SHIRT_FAB_DEFAULT, isShirtFabric, wovenThick, wovenSvg, SHIRT_FITS, shirtFit, fitIds, fitsBody, sexOf, fitCard, fitLabel, fitNote, fitLines } from '/app/shirt-ui.js'

const $ = (s) => document.querySelector(s)
const $$ = (s) => [...document.querySelectorAll(s)]
const el = (tag, attrs = {}, html = '') => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.innerHTML = html; return e }
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const cm = (mm, d = 1) => (mm / 10).toFixed(d)
// 크레딧 줄(v5 3-2): ' — '로 한 줄. 넘치면 뒤 항목부터 뺀다(두 줄로 꺾이거나 잘리지 않게)
function fitLine(box, parts) {
  if (!box) return
  const p = parts.filter(Boolean)
  box.textContent = p.join(' — ')
  while (p.length > 1 && box.scrollWidth > box.clientWidth + 1) { p.length -= 1; box.textContent = p.join(' — ') }
}
const cmS = (mm) => (mm / 10).toFixed(1).replace(/\.0$/, '')
const sg = (mm) => (mm > 0.05 ? '+' : mm < -0.05 ? '−' : '') + cm(Math.abs(mm))
// Q 12/15: 상태 · 형식을 확인하고 읽는다(전에는 502 HTML을 JSON으로 읽다 'Unexpected token <'로 멈춤). 바쁘면 안전한 요청만 한 번 더, 나머지는 { ok:false, ask: '서버가 잠시 바빠요…' } + 안내(app/net.js)
const post = (p, body) => postJson(p, body)
let bodiesCache = [], bodiesAsk = null   // Q 12/15 몸 목록 예비(wizBody · ensureBodies)
let sizeSeq = 0   // Q 12/15 사이즈 고르기 번호(pickSize) — sizeReset이 처음 화면을 그릴 때도 부르므로 맨 위에
const withTimeout = (pr, ms) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(new Error(`${ms / 1000}초 초과`)), ms))])
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const VSRC = { chat: '대화', direct: '직접', app: '앱 입력' }

let view = null          // /api/state 응답
let tab = 'main'
let lastTab = 'start'    // 메인으로 가기 전 화면(루프 다이어그램의 "지금 노드")
let idleFrom = null      // 30초 무입력으로 메인에 온 경우 돌아갈 화면
let fabrics = []
const ui = { block: true, sa: true, dims: false, grid: true, origin: true, body: true }
guide.mount($('#guide'))
setBusyNotice((m) => toast(m))   // Q 12/15: 서버가 바빠 요청이 막히면 아래 알림 한 줄(app/net.js, 3초에 한 번)
const canvas = createCanvas($('#canvas'), { onPick: (n) => pickCard(n) })
// r3 1-1: 도면 안 글자(조각 이름 · 재단 메모)가 맞춤 배율에서 12px 아래로 내려가지 않게, 캔버스의 화면 배율(도면 단위 / px)을 CSS 변수 --cu로 넘긴다(style-v6.css가 글자 크기에 곱한다)
// r4 A5: 셔츠 도면의 재단 메모(.t-sub, 도면 단위 15)는 화면에서 12px 이상일 때만 보인다(맞춤 배율에서는 숨김, 확대하면 다시) — .memo-on
const MEMO_UNITS = 15
const cvScale = () => { const svg = $('#canvas svg'); if (!svg) return; const w = svg.viewBox.baseVal?.width, r = svg.getBoundingClientRect().width; if (w && r) { const cu = w / r; $('#canvas').style.setProperty('--cu', cu.toFixed(4)); $('#canvas').classList.toggle('memo-on', MEMO_UNITS / cu >= 12); $('#canvas').classList.toggle('zout', canvas.scale < 0.95) } wb?.sync() }
// 12/6 UX: 도판 캡션(PLATE 04 …)은 꾸밈 글자 — 확대 · 조각 맞춤(요크 등)으로 조각 선 · 이름이 그 자리에 오면 숨긴다(겹쳐 읽히지 않게). 비면 다시 보인다
let plateRaf = 0
function plateClear() {
  plateRaf = 0
  const pl = $('#workPlate'), svg = $('#canvas svg'); if (!pl || !svg || tab !== 'work') return
  pl.classList.remove('pl-off')
  const a = pl.getBoundingClientRect(); if (!a.width) return
  const hit = (b) => b.width + b.height > 0 && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom
  let over = false
  for (const e of svg.querySelectorAll('text, path, circle, rect, line, polyline, polygon')) { if (e.closest('defs, pattern')) continue; if (hit(e.getBoundingClientRect())) { over = true; break } }
  pl.classList.toggle('pl-off', over)
}
const plateSoon = () => { if (!plateRaf) plateRaf = requestAnimationFrame(plateClear) }
new MutationObserver(() => { cvScale(); plateSoon() }).observe($('#canvas'), { childList: true, subtree: true, attributes: true, attributeFilter: ['viewBox'] })
addEventListener('resize', () => requestAnimationFrame(cvScale))
// 같은 방식으로 플랫 도식 · 아카이브 비교 도식의 번호 글자도 화면 px 기준으로 맞춘다(도식이 작아져도 12px 아래로 내려가지 않게)
function fitCu(svg) { const vb = svg?.viewBox?.baseVal, r = svg?.getBoundingClientRect(); if (!vb?.width || !r?.width || !r.height) return; svg.style.setProperty('--cu', Math.max(vb.width / r.width, vb.height / r.height).toFixed(4)) }
const fitCuAll = () => $$('#flatHost svg, #arCenter svg.cmpsvg').forEach(fitCu)
addEventListener('resize', () => requestAnimationFrame(fitCuAll))
let selPiece = null, arSel = null, lastValid = true, partSel = null
// 화면 1203-1 작업대(app/workbench.js): 선 고치기 핸들 · 3D 나눠 보기 · 검증 판정 · "왜" 선 움직임. dragPv = 끄는 동안의 미리보기(/api/preview 응답, 상태는 그대로)
let dragPv = null, dragSel = undefined   // dragSel = 끌기 전에 고른 차이 행(취소하면 되돌린다)
// 화면 2(app/verify-screen.js): 마지막으로 끝난 3D 봉제 결과(toile 판정 입력)와 한계에서 멈춘 선 고치기 요청(고치는 방법 입력). 둘 다 화면 기억일 뿐 저장하지 않는다
let vs = null, lastSim = null, lastStop = null
function simDone(m) { if (!m) return; lastSim = { ...m, at: Date.now() }; vs?.simDone() }
const wb = createWorkbench({
  post, canvas, guide, lines, toast, getView: () => view, isShirt: () => isShirtView(), bodyOf: () => bodyOf(), undo: () => undo(),
  reload: async () => { dragPv = null; dragSel = undefined; await load() },   // 확정: 미리보기에서 고른 행(바뀐 행)을 그대로 둔다
  setPreview: (pv) => {
    if (pv && dragSel === undefined) dragSel = cardSel
    if (!pv && dragSel !== undefined) { cardSel = dragSel; dragSel = undefined }   // 취소: 미리보기가 골라 준 행을 풀고 끌기 전 선택으로
    dragPv = pv; if (view && !view.empty) { drawCanvas(); renderSpec() }
  },
  openReport: () => { outKind = 'verify'; idleFrom = null; setTab('out'); if (tab === 'out') renderOut() },
  onStop: (s) => { lastStop = s }, onSim: (m) => simDone(m), onVerify: (rep) => det?.setReport(rep),
})
// 화면 3(app/details.js): 디테일 카드. 놓기 · 옮기기 · 떼기는 서버가 버전 1개로 만든다
const det = createDetails({ post, guide, toast, getView: () => view, showPiece: (pc) => { if (wb.open3d && view?.garment?.layout?.[pc] && !view.garment.layout[pc].hidden) canvas.focus(pc, 48) }, undo: () => undo(), reload: async () => { await load(); await alignBody() } })
// 12/6 B 부자재 끌어다 놓기(app/workbench.js createTrims): 스위치 ?trims=1일 때만 만든다(꺼짐 = 기존 화면 그대로)
const trims = TRIMS_ON ? createTrims({ post, guide, toast, getView: () => view, undo: () => undo(), reload: async () => { await load(); await alignBody() }, sil: () => wb.sil }) : null
// 12/6 브랜드 핏 화면(app/fit-ui.js): 스위치 ?fit=1일 때만 불러온다(꺼짐 = 파일 요청 · API 요청 0, 화면 그대로). 치수 적용은 스테퍼와 같은 길(/api/apply)
const FIT_ON = (() => { try { return new URLSearchParams(location.search).get('fit') !== '0' } catch { return true } })()
let fitUi = null
if (FIT_ON) import('/app/fit-ui.js').then((m) => {
  fitUi = m.createFitUi({ post, toast, guide, getView: () => view, isShirt: () => isShirtView(), workInput: () => workInput(), bodyOf: () => bodyOf(),
    flush: () => (stepPend ? commitStep() : Promise.resolve()), undo: () => undo(), reload: async () => { await load(); await alignBody() } })
  fitUi.refresh()
}).catch((e) => console.error(e))
vs = createVerifyScreen({
  post, guide, toast, getView: () => view, bodyOf: () => bodyOf(), undo: () => undo(),
  reload: async () => { await load(); await alignBody() },
  // 줄의 `작업실에서 고치기 →`: 성적서와 같은 길(goFix)로 가고, 엔진이 고칠 핸들을 알려 준 줄이면 그 핸들에 포커스
  goFix: (row) => { goFix({ id: row.id, name: row.name || row.reason || row.id, status: row.status || 'warn' }); if (row.fix?.handle) setTimeout(() => { if (tab === 'work') wb.focusHandle(row.fix.handle) }, 700) },
  goSil: () => { idleFrom = null; setTab('sil') },
  getSim: () => lastSim, getStop: () => (lastStop && view && !view.empty && lastStop.v === view.state.current ? lastStop : null), clearStop: () => { lastStop = null },
  onChange: () => { if (tab === 'verify') updateNext() },
})
$('#wVerifyOpen')?.addEventListener('click', () => { idleFrom = null; setTab('verify') })
const seen = new Set()
let sil = null, silFail = false
import('/app/color-ui.js').then((m) => m.mountColorUi($('#silTile')))   // P2 원단 컬러 · 스티치 색 칩(실루엣 왼쪽 열). 자세한 것은 app/color-ui.js

// 아이콘(SVG 직접). 24×24, 선 1.3
const IC = {
  tee: '<svg class="ic" viewBox="0 0 24 24"><path d="M9 4L3.5 7 5.5 11 7.5 10v10h9V10l2 1 2-4L15 4c-.5 2-2 3-3 3S9.5 6 9 4z"/></svg>',
  front: '<svg class="ic" viewBox="0 0 24 24"><path d="M6 4.5h4c.3 2 1.3 3.2 2 3.2s1.7-1.2 2-3.2h4v15H6z"/></svg>',
  back: '<svg class="ic" viewBox="0 0 24 24"><path d="M6 4.5h4.5c.4 1.1.9 1.6 1.5 1.6s1.1-.5 1.5-1.6H18v15H6z"/></svg>',
  sleeve: '<svg class="ic" viewBox="0 0 24 24"><path d="M3.5 17c.8-5.2 4.3-8.5 8.5-8.5s7.700 3.300 8.500 8.500z"/></svg>',
  band: '<svg class="ic" viewBox="0 0 24 24"><path d="M3 10h18v4H3z"/></svg>',
  layers: '<svg viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5zM3 13l9 5 9-5M3 17.500l9 5 9-5" /></svg>',
  teeS: '<svg viewBox="0 0 24 24"><path d="M9 4L3.5 7 5.5 11 7.5 10v10h9V10l2 1 2-4L15 4c-.5 2-2 3-3 3S9.5 6 9 4z"/></svg>',
  shirtS: '<svg viewBox="0 0 24 24"><path d="M9 4l3 2.500 3-2.500 5.500 3-2 4-2-1v10h-9V10l-2 1-2-4zM12 6.500V20"/></svg>',
  scale: '<svg viewBox="0 0 24 24"><path d="M12 4v16M6 20h12M5 7h14M5 7l-2.500 6a2.800 2.800 0 0 0 5 0zM19 7l-2.500 6a2.800 2.800 0 0 0 5 0z"/></svg>',
  shirt: '<svg viewBox="0 0 200 200"><path d="M70 62l30 22 30-22 22 8 22 50-18 8-8-20v68H52v-68l-8 20-18-8 22-50z"/><path d="M100 84v90"/><circle cx="100" cy="112" r="2"/><circle cx="100" cy="134" r="2"/><circle cx="100" cy="156" r="2"/></svg>',
}

// ---------- 탭 ----------
const TAB_NODE = { start: 'start', work: 'work', sil: 'sil', out: 'out' }
// v6 위 바(2-2): 가운데 = 지금 화면 이름, 오른쪽 = 흐름의 이전 · 다음 글자 링크(메뉴의 5개 화면 순서)
const FLOW = ['start', 'work', 'verify', 'sil', 'archive', 'out']   // 화면 2(12/4): 작업실 다음에 검증(final-ui-film U의 새 흐름 순서)
const TAB_NAME = { main: '메인', start: '시작', work: '작업실', verify: '검증', sil: '실루엣', archive: '아카이브', out: '출력' }
function topBar() {
  $('#tbName').textContent = TAB_NAME[tab] || ''
  const i = FLOW.indexOf(tab), pv = FLOW[i - 1], nx = FLOW[i + 1]
  const pl = $('#prevLink'), nl = $('#nextLink')
  pl.hidden = !pv; nl.hidden = !nx
  if (pv) { pl.textContent = `← ${TAB_NAME[pv]}`; pl.onclick = () => { idleFrom = null; setTab(pv) } }
  if (nx) { nl.textContent = `${TAB_NAME[nx]} →`; nl.onclick = () => { idleFrom = null; setTab(nx) } }
  renderChip()
}
const entryLine = (t) => (t === 'start' ? (isShirt() ? lines.shirt.step : lines.step)[wiz.step] : t === 'sil' && isShirtView() ? lines.shirt.sil : lines.enter[t])
// S(12/15) 3D 미리 준비: 웹(Render)은 모듈마다 왕복 약 0.2초 + 아바타 GLB 6.4MB라 작업실 3D 칸이 처음 그려지기까지 약 9초 비어 있었다.
//   시작 화면 · 다른 화면에 들어오면(메인은 첫 화면이 다 뜬 뒤 쉴 때) silhouette.js(three · 아바타)를 import하고 시뮬 워커 하나를 미리 띄워 모듈을 받아 둔다. 실패해도 조용히(쓸 때 다시)
let warm3d = null
function prewarm3d() {
  if (warm3d) return
  warm3d = Promise.all([import('/app/silhouette.js'), import('/app/sim-store.js').then((m) => m.warmWorker())]).catch((e) => { warm3d = null; console.warn('[3D 미리 준비]', e?.message || e) })
}
{ const later = () => setTimeout(() => (window.requestIdleCallback || setTimeout)(() => prewarm3d()), 4000); if (document.readyState === 'complete') later(); else addEventListener('load', later, { once: true }) }
function setTab(t, { quiet = false, instant = false } = {}) {
  if (stepPend && t !== 'work') commitStep()   // 스테퍼 미리보기가 남아 있으면 화면을 떠나기 전에 확정
  if (wb.dragging && t !== 'work') wb.cancel()   // 끌던 핸들은 놓지 않았으면 취소
  if (vs?.previewing && t !== 'verify') vs.cancel()   // 미리보던 고치는 방법은 확정하지 않았으면 닫는다
  const apply = () => {
    if (tab !== 'main') lastTab = tab
    tab = t
    document.body.dataset.tab = t
    $$('#tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t))
    menuFade()
    closeMenu()
    topBar()
    navSync()   // 12/14 U1: 브라우저 뒤로 · 앞으로 · 새로고침이 화면 단위로 따라오게
    if (t !== 'main') prewarm3d()   // S(12/15): 3D(작업실 칸 · 실루엣)에 필요한 모듈 · 아바타 · 시뮬 워커를 미리
    if (t === 'main') { const cur = TAB_NODE[lastTab]; $$('.node').forEach((n) => n.classList.toggle('on', n.dataset.node === cur)); return }
    if (t !== 'sil' && sil?.tensionOn) tenSet(false)   // P4b 8: 실루엣을 떠나면 텐션 보기 끔(커서 · 끌기 상태가 남지 않게)
    if (t === 'sil') ensureSil().then(() => { renderSil(); sil?.resize() })   // 셔츠도 3D(시뮬 A단계, garment.sim)
    if (t === 'work') { requestAnimationFrame(() => { canvas.fitIfPending(); if (view && !view.empty) renderHistory() }); wb.enter(); det.enter(); trims?.draw() }
    if (t === 'verify') vs.enter()
    if (t === 'archive') renderArchive()
    if (t === 'out') renderOut()
    if (t === 'start') renderStart()
    // 화면 안내 문장: 처음 들어올 때, 그리고 다른 화면의 안내가 남아 있을 때(두 번째부터) 이 화면 것으로 바꾼다. 되묻기 · 진행 · 결과 문장은 건드리지 않는다
    const said = $('#guide .g-text')?.textContent || '', stale = said && said !== entryLine(t) && [...Object.keys(lines.enter).map(entryLine), lines.enter.sil, lines.shirt.sil, lines.sil.preview].includes(said)
    if (((!quiet && !seen.has(t)) || stale) && guide.state !== 'asking' && guide.state !== 'thinking' && (t !== 'start' || stale)) { if (t !== 'start') seen.add(t); guide.say(view?.empty && t !== 'start' ? lines.empty : entryLine(t)) }
    updateNext()
    requestAnimationFrame(fitCuAll)
  }
  if (t === tab || instant) { apply(); return }
  swapScreens($('#screen-' + tab), $('#screen-' + t), apply)   // 크로스페이드 + 아주 작은 이동만(app/motion.js)
}
// ---------- 12/14 U1 브라우저 이력(History API): 화면 · 시작 단계마다 한 칸. 뒤로 = 한 단계 전, 새로고침 = 같은 화면 ----------
// 주소는 해시만 쓴다(#/start/2 · #/work …, 메인은 해시 없음) — 서버 경로 · ?p3=0 같은 쿼리는 그대로. history.state = { tab, step, wiz(시작 단계 입력 사본) }
// 시작 단계는 입력 사본을 같이 넣어 둬서 작업실에서 뒤로 가면 04 확인이 만들 때 값 그대로 다시 열린다(다시 만들면 새 프로젝트)
const NAV_NEED = new Set(['work', 'verify', 'sil', 'archive', 'out'])   // 패턴이 있어야 열리는 화면(없으면 시작 01로)
const WIZ_KEYS = ['step', 'size', 'sizeFill', 'sizeM', 'sizeChest', 'item', 'bodyId', 'fit', 'base', 'own', 'sel', 'view', 'more', 'sleeveMode', 'opts', '_vals', '_fab', '_picked', 'fresh']
let navReplace = false
const navKey = (st) => (st?.tab === 'start' ? `start/${(st.step | 0) + 1}` : st?.tab || 'main')
const navUrl = (st) => location.pathname + location.search + (navKey(st) === 'main' ? '' : '#/' + navKey(st))
function navSnap() {
  const st = { tab, step: tab === 'start' ? wiz.step : undefined }
  if (tab === 'start') { try { st.wiz = JSON.parse(JSON.stringify(Object.fromEntries(WIZ_KEYS.map((k) => [k, wiz[k]])))) } catch {} }
  return st
}
function navSync() {
  const st = navSnap(), same = navKey(history.state) === navKey(st)
  try { if (navReplace || same) history.replaceState(st, '', navUrl(st)); else history.pushState(st, '', navUrl(st)) } catch {}
  navReplace = false
}
function navParse(h = location.hash) {
  const m = /^#\/(start)\/([1-4])$|^#\/(work|verify|sil|archive|out)$/.exec(h || '')
  return !m ? { tab: 'main' } : m[1] ? { tab: 'start', step: +m[2] - 1 } : { tab: m[3] }
}
function navApply(st) {
  st = st && st.tab ? st : navParse()
  let t = TAB_NAME[st.tab] ? st.tab : 'main'
  if (NAV_NEED.has(t) && (!view || view.empty)) t = 'start'
  idleFrom = null
  navReplace = true   // 이 이동은 이력에 새 칸을 쌓지 않는다(돌아온 칸을 그대로 쓴다)
  if (t === 'start') {
    if (st.wiz) for (const k of WIZ_KEYS) if (k in st.wiz) wiz[k] = st.wiz[k]
    if (Number.isInteger(st.step)) wiz.step = Math.max(0, Math.min(3, st.step))
    lastStepShown = -1; sumKey = ''
    if (tab === 'start') { renderStart(); updateNext(); return }
  }
  setTab(t)
}
addEventListener('popstate', (e) => {
  if (wb.dragging) wb.cancel()
  navApply(e.state)
  // 포커스가 떠난 화면(숨은 칸)에 남거나 body로 빠지면 새 화면 자체로 옮긴다(Tab이 새 화면 처음부터 시작)
  requestAnimationFrame(() => { const a = document.activeElement, scr = $('#screen-' + tab); if (scr && (!a || a === document.body || !a.offsetParent || (a.closest('.screen') && !scr.contains(a)))) { scr.tabIndex = -1; scr.focus({ preventScroll: true }) } })
})
// 새로고침 · 탭을 닫기 직전: 지금 시작 단계 입력을 이력 칸에 다시 적어 둔다(새로고침 뒤 같은 값으로 열림)
// (unload 중 replaceState는 브라우저가 버릴 수 있어 sessionStorage에도 같은 사본을 둔다 — 같은 탭 · 같은 주소일 때만 읽는다)
addEventListener('pagehide', () => { const st = navSnap(); try { history.replaceState(st, '', navUrl(st)) } catch {} try { sessionStorage.setItem('lunarea.nav', JSON.stringify({ url: navUrl(st), st })) } catch {} })
function navStored() { try { const o = JSON.parse(sessionStorage.getItem('lunarea.nav') || 'null'); sessionStorage.removeItem('lunarea.nav'); return o && o.url === location.pathname + location.search + location.hash ? o.st : null } catch { return null } }
$('#tabs').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { idleFrom = null; closeMenu(); setTab(b.dataset.tab) } })
// ---------- 메뉴(v6 2-6): 잉크 70% + 2/3선 목록(흐려지는 목록) + 살아 있는 상태 줄(초 단위) ----------
let menuClock = 0
// 흐려지는 목록(메뉴): 먼 칸일수록 옅게. r3 1-2 — 가장 옅은 칸도 잉크 바탕에서 3:1 이상(큰 글자 기준)이라 0.4 아래로는 내리지 않는다
const FADE = [1, 0.62, 0.48, 0.4]
function menuFade() {
  const items = $$('#tabs button'), cur = Math.max(0, FLOW.indexOf(tab === 'main' ? lastTab : tab))
  items.forEach((b, k) => b.style.setProperty('--fade', FADE[Math.abs(k - cur)] ?? FADE[3]))
}
function menuLive() {
  const box = $('#menuLive'); if (!box) return
  const d = new Date(), p = (n) => String(n).padStart(2, '0')
  const f = view && !view.empty ? view.garment?.fabric : null
  const gsm = f?.gsm ?? fabrics.find((x) => x.id === f?.presetId)?.gsm
  box.textContent = [view?.bodyId || (view && !view.empty ? 'designer-m' : ''), gsm ? `${gsm} g/㎡` : '', view && !view.empty ? `v${view.state.current}` : '', `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`].filter(Boolean).join(' — ')
}
const MENU_BG = ['#top', '.screens', '#dock']
function openMenu() {
  const m = $('#menu'); if (!m.hidden) return closeMenu()
  menuFade(); menuLive(); m.hidden = false
  for (const s of MENU_BG) $(s)?.setAttribute('inert', '')   // R6: 메뉴는 화면 전체를 덮는 칸 — 열려 있는 동안 뒤 화면을 Tab · 읽기에서 뺀다(전에는 목록 끝에서 Tab이 잉크 아래 가려진 버튼으로 갔다)
  $$('.menu-btn').forEach((b) => b.setAttribute('aria-expanded', 'true'))
  clearInterval(menuClock); menuClock = setInterval(menuLive, 1000)
  if (!reduced()) {
    m.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.dur.wheel, easing: MOTION.ease.out })
    $$('#tabs button').forEach((b, k) => b.animate([{ opacity: 0, translate: '0 8px' }, { opacity: getComputedStyle(b).opacity, translate: '0 0' }], { duration: MOTION.dur.wheel, delay: k * MOTION.dur.wheelGap, easing: MOTION.ease.out, fill: 'backwards' }))
  }
  ;($('#tabs button.on') || $('#tabs button'))?.focus({ preventScroll: true })
}
function closeMenu() {
  const m = $('#menu'); if (!m || m.hidden) return
  const had = m.contains(document.activeElement)
  m.hidden = true; clearInterval(menuClock)
  for (const s of MENU_BG) $(s)?.removeAttribute('inert')
  $$('.menu-btn').forEach((b) => b.setAttribute('aria-expanded', 'false'))
  if (had) [...$$('.menu-btn')].find((b) => b.offsetParent)?.focus({ preventScroll: true })   // R6: 포커스가 메뉴 안에 있었으면 연 단추로 되돌린다(숨은 칸에 남아 body로 빠지던 것)
}
$$('.menu-btn').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); openMenu() }))
$('#menu').addEventListener('click', (e) => { if (!e.target.closest('button')) closeMenu() })
$('#menuClose').onclick = () => closeMenu()
// ---------- 위 바 검증 칩(v6 2-2 · B2 U1): /api/verify summary의 실제 값. 실패가 있으면 실패 수만 굵게(빨강 금지) ----------
let vsum = null, vsumKey = ''
async function loadChip() {
  if (!view || view.empty) { vsum = null; renderChip(); return }
  const key = `${view.state.current}:${view.state.versions.find((x) => x.v === view.state.current)?.ts}:${view.bodyId}`
  if (key === vsumKey && vsum) return renderChip()
  vsumKey = key
  const r = await fetch('/api/verify').then((x) => (x.ok ? x.json() : null)).catch(() => null)
  vsum = r?.summary || null
  renderChip()
}
function renderChip() {
  const c = $('#vchip'); if (!c) return
  c.hidden = !vsum || tab === 'main'
  if (!vsum) return
  const s = vsum, all = !s.warn && !s.fail
  // 전부 통과면 칩 앞에 선이 그려지는 ✓(E1 "맞다"를 증명하는 순간). 첫 표시 때 숫자 카운트업
  // r4 B1: 모든 화면에서 한 형식 — `검증 {통과}/{판정}` + 실패가 있으면 ` · 실패 n`(굵게), 경고만 있으면 ` · 경고 n`. 전체 내용은 aria-label
  const first = !renderChip.shown
  c.innerHTML = chipText(s, all)
  c.setAttribute('aria-label', `검증 ${s.total}항목, 통과 ${s.pass}, 경고 ${s.warn}, 실패 ${s.fail}. 리포트 보기`)
  if (first && !c.hidden) { renderChip.shown = true; c.querySelectorAll('.cu').forEach((b) => countUp(b, 0, +b.textContent, (n) => String(Math.round(n)))) }
}
/** r4 B1: 검증 표기 한 형식(위 바 칩 · 테스트가 같은 함수를 쓴다) */
function chipText(s, all = !s.warn && !s.fail) {
  return `${all ? checkHtml() : ''}검증 <b class="cu">${s.pass}</b>/<b class="cu">${s.total}</b>${s.fail ? ` · <b class="fail">실패 ${s.fail}</b>` : s.warn ? ` · 경고 ${s.warn}` : ''}`
}
$('#vchip').onclick = () => { outKind = 'verify'; idleFrom = null; setTab('out'); if (tab === 'out') renderOut() }
// 로고 클릭: 글로우 라인 + 위 바 테두리 빔 + 메인 전환(편집점은 app/motion.js TIMELINE). 이미 메인이면 라인만.
$('#brand').onclick = () => {
  idleFrom = null
  if (tab === 'main') { logoPulse($('#mainLogo')); return }
  logoToMain({ btn: $('#brand'), bar: $('#top'), dock: $('#dock'), from: $('#screen-' + tab), to: $('#screen-main'), dark: tab === 'sil', swap: () => setTab('main', { instant: true }) })
}
$('#mainLogo').onclick = () => { idleFrom = null; logoPulse($('#mainLogo')) }
// ---------- 메인(12/5 사용자 결정): 바탕은 반복 영상만(app/film.js), 오른쪽 열은 슬로건 → `시작하기`(문장 · 증명 줄은 12/11 R7, `1분 체험 보기`는 12/14 U1로 뺌). 3D 컷 · 핏 목록 · 컷 넘김 없음 ----------
// `시작하기`는 표준 M 티로 시작 흐름 01에 간다. 값 = 표준 레귤러 크루넥 M(engine/draft/tee/options.mjs STD, 옛 main-cuts.json REGULAR 컷의 input과 같은 값)
const MAIN_KEYS = ['chestHalfCm', 'lengthCm', 'shoulderCm', 'hemHalfCm', 'sleeveLengthCm', 'bicepsHalfCm', 'sleeveOpeningHalfCm', 'neckWidthCm', 'frontNeckDepthCm', 'backNeckDepthCm', 'neckbandHeightCm']
const MAIN_START = Object.fromEntries(MAIN_KEYS.map((k) => [k, STD[k]]))
// 재작업 R7(12/11): 문장 · 증명 줄은 메인에서 뺌. 12/14 U1(사용자 지시): `1분 체험 보기` 버튼도 뺌(슬로건 → 시작하기)
function startMain() {
  wiz.item = 'tee'; wiz.step = 0; wiz.sel = 0; wiz.err = ''
  const ks = allKeys(); wiz.vals = Object.fromEntries(Object.entries(MAIN_START).filter(([k]) => ks.includes(k)).map(([k, v]) => [k, String(v)]))
  sumKey = ''; lastStepShown = -1; wiz.fit = null; wiz.base = null; wiz.own = false
  sizeReset()   // 12/11 N1: 시작은 늘 M(표준)
  // 12/6 사용자 결정: 시작하기를 누를 때마다 품목의 표준 몸으로 시작한다(지난 작업의 몸 = 상태 파일 bodyId는 지우지 않고 시작 흐름에서만 안 씀).
  // 고른 몸이 없던 걸로 되돌리고 fresh 표시만 켠다 → wizBody()가 지금 몸 대신 표준 몸을 돌려준다. 작업실에서 바꾼 몸은 그 작업 동안 그대로(이 함수는 시작하기에서만)
  wiz.bodyId = null; wiz.fresh = true
  setTab('start')
}
$('#startBtn').onclick = startMain
$$('.node').forEach((n) => (n.onclick = () => {
  const k = n.dataset.node
  setTab(k === 'chat' ? 'work' : k)
  if (k === 'chat') setTimeout(() => $('#modInput')?.focus(), 60)
}))

// 화면 4(app/demo.js): 1분 체험. 12/14 U1: 메인 진입 버튼(#demoBtn)을 지워 진입점이 없다(잠든 모듈). demo.running · __poseOn 등 체험 중 분기는 늘 false라 그대로 둔다
const demo = createDemo({ post, guide, getView: () => view, load: async () => { await load(); await alignBody() }, setTab: (t) => setTab(t), wb, simDone: () => !!sil?.simInfo?.done })
// ---------- 30초 무입력 → 메인 (아무 입력이면 원래 화면으로, 상태는 그대로) ----------
// 12/4 사용자 결정: 무입력으로 화면을 옮기거나 체험을 시작하는 길을 전부 없앴다(열어 둔 탭에서 자동 체험이 반복돼 실제 상태에 버전이 쌓였다). 타이머가 없다.
// bump · goIdle은 옛 시험 · 호출 자리가 부르는 이름이라 빈 함수로만 남긴다. idleFrom은 항상 null. 12/5: 메인 핏 목록 자동 넘김도 없앴다(메인은 영상 반복만)
const idleMs = () => window.__idleMs ?? 30000
function bump() {}
function goIdle() {}
function onAnyInput(e) {
  if (tab === 'main' && idleFrom && (e.type === 'keydown' || e.type === 'pointerdown' || e.type === 'wheel' || e.type === 'click')) {
    const t = idleFrom; idleFrom = null
    if (e.type === 'keydown') { e.stopPropagation(); e.preventDefault() }
    setTab(t, { quiet: true })
  }
  bump()
}
for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'click']) addEventListener(ev, onAnyInput, { capture: true, passive: false })

// ---------- 아래 바: 화면마다 주요 버튼 하나 ----------
const numOf = (v) => (v === undefined || v === '' ? NaN : Number(String(v).replace(',', '.')))
const badKeys = () => Object.keys(wiz.vals).filter((k) => { const v = wiz.vals[k]; if (v === undefined || v === '') return false; const n = numOf(v), lim = limitsOf()[k]; return !Number.isFinite(n) || (lim && (n < lim[0] || n > lim[1])) })
const wizValid = () => requiredOf().every((k) => numOf(wiz.vals[k]) > 0) && !badKeys().length
function nextSpec() {
  if (tab === 'start') return { label: wiz.step === 3 ? '패턴 만들기' : '다음', key: '↵', disabled: wiz.step === 2 && !wizValid(), run: wizNext, back: wiz.step > 0 }
  if (!view || view.empty) return { label: '시작으로 가기', key: '', run: () => setTab('start') }
  if (tab === 'verify') return vs.next()
  if (tab === 'work') return { label: '실루엣에서 보기', key: '↵', run: () => setTab('sil') }
  if (tab === 'sil') return sl.dirty ? { label: '적용', key: '↵', run: applySliders, cancel: true } : { label: '출력으로', key: '↵', run: () => setTab('out') }
  if (tab === 'archive') return { label: '이 버전으로 작업하기', key: '↵', run: openArchiveSel }
  return { label: `내보내기${outPick.size ? ` ${outPick.size}` : ''}`, key: '↵', run: exportPicked }
}
let nextRun = null
// r3 1-4: 고치는 화면(시작 01~04 · 작업실 · 출력)과 아카이브의 주 행동은 아래 끝 줄의 고정 자리(#nextBar = 2/3선 열 폭 막대, 화면 아래 여백 위)에 둔다.
// 단계가 바뀌어도 같은 x · y다(r2 L2 "마지막 결정 바로 뒤"를 대체). 실루엣만 치수 열 아래 자리(.next-slot)를 쓴다(아래 끝 줄은 도구 줄 자리). 버튼은 하나뿐이라 한 화면에 주 행동도 하나다
// r4 C2(B8): 실루엣도 다른 화면과 같은 아래 끝 자리(#nextBar)를 쓴다. 도구 줄은 2/3선 왼쪽 무대 아래 가운데로, 크레딧은 막대 위로 옮겼다(style-v6.css r4)
const NEXT_SLOT = {}
function placeNext() {
  const host = document.getElementById(NEXT_SLOT[tab] || '') || $('#nextBar'), btn = $('#nextBtn')
  if (btn.parentElement !== host) host.append($('#backBtn'), $('#cancelBtn'), btn)
}
function updateNext() {
  placeNext()
  const n = nextSpec()
  $('#nextLabel').textContent = n.label; $('#nextKey').textContent = n.key; $('#nextKey').hidden = !n.key
  $('#nextBtn').disabled = !!n.disabled; nextRun = n.run
  $('#backBtn').hidden = !n.back
  $('#cancelBtn').hidden = !n.cancel
}
// r3 1-4: 내용이 길면 열만 스크롤한다. 아래에 더 있으면 열의 아래 끝을 옅게 지워(.more) 글자가 줄 중간에서 잘려 보이지 않게 한다
const SCROLLERS = ['#startLeft', '#screen-work > .rp', '#screen-work > .lp']
// 12/8 트랙 0-5: 작업실 열이 넘치면(.ovf) 스크롤 끝에 주 행동 막대 높이 + 16 여백을 둔다 — 마지막 행이 아래 끝 지움에 걸리지 않게. 넘치지 않으면 여백 없음(빈 채움 없음)
function markMore() {
  for (const sel of SCROLLERS) {
    const e = $(sel); if (!e) continue
    // .ovf의 아래 여백(막대 높이 + 16)이 원래 여백(16)보다 늘어난 만큼(= 막대 높이)은 넘침 판정에서 뺀다 — 여백 때문에 넘친다고 보지 않게
    if (sel.startsWith('#screen-work')) { const extra = e.classList.contains('ovf') ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--act-h')) || 48 : 0; e.classList.toggle('ovf', e.scrollHeight - extra > e.clientHeight + 1) }
    e.classList.toggle('more', e.scrollHeight - e.clientHeight - e.scrollTop > 4)
  }
}
for (const sel of SCROLLERS) $(sel)?.addEventListener('scroll', markMore, { passive: true })
new MutationObserver(() => requestAnimationFrame(markMore)).observe($('.screens'), { childList: true, subtree: true })
addEventListener('resize', () => requestAnimationFrame(markMore))
// 12/14 U1: 두 번 누르기 막음 — 주 행동이 끝나기 전(패턴 만들기 · 적용 · 내보내기 요청 중)에는 다시 누르거나 Enter를 눌러도 한 번만 돈다
let nextBusy = null
$('#nextBtn').onclick = () => { if (nextBusy) return; const r = nextRun?.(); if (r && typeof r.then === 'function') { nextBusy = r; const done = () => { if (nextBusy === r) nextBusy = null }; r.then(done, done) } }
// r4 B2: 꺼진 `다음`을 누르면(꺼진 버튼은 클릭을 받지 않아 CSS로 통과시켜 막대 자리가 받는다) 이유를 말하고 첫 빈 필수 행으로 포커스를 옮긴다
// P4c: 누르기 '전'에 꺼져 있었을 때만 막힌 이유를 말한다(02 → 03으로 넘어간 바로 그 클릭이 03의 꺼진 `다음`으로 읽혀 들어오자마자 경고가 뜨던 것)
let nextWasOff = false
$('#nextBar').addEventListener('click', () => { nextWasOff = $('#nextBtn').disabled }, true)
$('#nextBar').addEventListener('click', (e) => { if ((e.target === $('#nextBar') || e.target.closest('#nextBtn')) && $('#nextBtn').disabled && nextWasOff) nudgeNext() })
function missingReq() { return tab === 'start' && wiz.step === 2 ? requiredOf().filter((k) => !(numOf(wiz.vals[k]) > 0)) : [] }
function needLine() { const F = fieldsOf(), miss = missingReq(); return miss.length ? lines.needRequired(miss.map((k) => F.find((f) => f[0] === k)?.[1] || k)) : '' }
function nudgeNext() {
  const miss = missingReq(); if (!miss.length) { if (badKeys().length) { const i = fieldsOf().findIndex((f) => f[0] === badKeys()[0]); $(`#startLeft .dimb[data-i="${i}"] input`)?.focus(); guide.say(badLine(), { state: 'asking' }); shake($(`#startLeft .dimb[data-i="${i}"]`)) } return }   // 12/11 R4b: 범위 밖 칸으로 막히면 이유를 말한다(예: 여 셔츠 XS 칼라 29.6cm)
  const i = fieldsOf().findIndex((f) => f[0] === miss[0]), row = $(`#startLeft .dimb[data-i="${i}"]`)
  row?.querySelector('input')?.focus({ preventScroll: false }); row?.scrollIntoView({ block: 'nearest' })
  guide.say(needLine(), { state: 'asking' }); shake(row)
}
$('#backBtn').onclick = () => { if (wiz.step > 0) { wiz.step--; renderStart() } }
$('#cancelBtn').onclick = () => (tab === 'verify' ? vs.cancel() : cancelSliders())

// ---------- 상태 ----------
// 12/15 N2: 서버 이벤트(/events)마다 load()가 겹쳐 돈다. 응답이 늦게 온 옛 상태가 새 상태를 덮어 ⌘Z/⌘⇧Z 연타 뒤 화면 v4 · 서버 v5로 어긋났다 → 마지막에 부른 load만 화면에 쓰고, 앞의 것은 그 결과를 기다린다
let loadSeq = 0, loadLast = null, loadFails = 0
function load() { const my = ++loadSeq; const p = loadOnce(my); loadLast = p; return p }
async function loadOnce(my) {
  if (!fabrics.length) fabrics = await getJson('/api/fabrics').catch(() => [])
  let v
  try { v = await getJson('/api/state'); loadFails = 0 } catch (e) {
    // Q 12/15: 서버가 바빠 상태를 못 받으면(세 번 물은 뒤) 잠시 뒤 다시 불러온다(그동안 빈 몸 목록으로 '여유 NaNcm'를 그리지 않게). 연속 6번까지
    if (view && my === loadSeq && ++loadFails <= 6) setTimeout(() => { if (my === loadSeq) load().catch(() => {}) }, 3000 * loadFails)   // 처음 불러오기는 아래 시작 고리가 다시 묻는다
    throw e
  }
  if (my !== loadSeq) return loadLast
  if (v?.bodies?.length) bodiesCache = v.bodies
  view = v
  dropStep()
  renderAll()
  loadChip()
  fitUi?.refresh()
  window.dispatchEvent(new Event('lunarea:view'))   // 12/11 N1: 작업실 사이즈 줄(app/grade.js)이 지금 패턴의 사이즈(input.sizeLabel)를 다시 읽는다
}
function renderAll() {
  const v = view
  const ver = $('#ver'); if (ver) ver.textContent = v.empty ? '' : `v${v.state.current}`   // R6: 메뉴를 한 번 열면 menuLive()가 #menuLive 글자를 덮어 #ver가 사라진다 — 없으면 건너뜀(load()가 여기서 멈춰 패턴 만들기 → 작업실이 안 넘어갔다)
  updateNext()
  renderBodyBtns()
  vs?.refresh()   // 화면 2: 상태가 바뀌면 검증을 다시 받는다(보고 있지 않으면 들어올 때)
  if (v.empty) {
    // 패턴이 없을 때 빈 칸 대신 안내(작업실 오른쪽·실루엣 오른쪽)
    const note = '<p class="emptynote">아직 패턴이 없어요.</p>'
    $('#cards').innerHTML = note; $('#sliders').innerHTML = note
    return
  }
  renderWork()
  if (tab === 'sil') renderSil()
  if (tab === 'archive') renderArchive()
  if (tab === 'out') renderOut()
}

// 메인 크레딧 줄(#mainCredit)은 12/5에 뺐다: 영상 속 팬츠 · 원피스 · 자켓은 AI 생성 장면이라 컷 값처럼 설명하지 않는다

// ---------- 남·여 선택 ----------
function renderBodyBtns() {
  const bodies = (view?.bodies || []).slice().sort((a) => (a.sex === 'f' ? -1 : 1))
  // 몸 = 세그먼트(여 178 / 남 188): 같은 대상의 상태를 바꾸는 둘 중 하나(controls G2)
  const make = (root) => {
    const cur = view.bodyId || 'designer-m'
    root.innerHTML = segHtml('몸', bodies.map((b) => [b.id, String(b.short).split(' · ')[0], b.label]), cur).replace(/^<div[^>]*>|<\/div>$/g, '')
    root.querySelectorAll('button').forEach((btn) => (btn.onclick = () => askBody(btn.dataset.v)))
    arrowNav(root)
  }
  make($('#bodyBtnWork'), false); make($('#bodyBtnSil'), true)
}
async function setBody(id) {
  if (!view || (view.bodyId || 'designer-m') === id) return
  view.bodyId = id; renderBodyBtns()
  await post('/api/body', { bodyId: id })
  await load()
}
// 갈래 W(efw-1203): 셔츠는 그 몸 크기로 만든 옷이다. 다른 몸을 고르면 억지로 입히지 않고 그 몸 크기로 새로 시작할지 먼저 묻는다(티셔츠는 예전 그대로 바로 바꾼다)
function askBody(id) {
  const to = view?.bodies?.find((b) => b.id === id)
  if (!to || view.empty || !isShirtView() || fitsBody(view.input, to)) return setBody(id)
  if ((view.bodyId || 'designer-m') === id && fitsBody(view.input, to)) return
  const from = view.bodies.find((b) => fitsBody(view.input, b)), fit = fitOfView(sexOf(to)), askedV = view.state.current, stale = () => view.empty || view.state.current !== askedV   // 묻는 사이 다른 버전이 열리면 답을 버린다
  guide.say(fitLines.askBody(from, to, SHIRT_FITS[sexOf(to)][fit].name), { state: 'asking', actions: [
    { id: 'restart', label: fitLines.restart(to), onClick: () => (stale() ? guide.say(lines.listening) : restartForBody(id, fit)) },
    { id: 'keep', label: fitLines.keep, onClick: () => { if (stale()) { guide.say(lines.listening); return } guide.say(fitLines.kept(from)); if (from && (view.bodyId || 'designer-m') !== from.id) setBody(from.id) } }] })
}
/** 지금 셔츠의 핏(처음 만든 버전 이름에 적혀 있으면 그 핏, 없으면 레귤러) */
function fitOfView(sex) {
  const l = view.state.versions.find((v) => v.v === view.state.originV)?.label || ''
  return fitIds(sex).find((f) => l.includes(SHIRT_FITS[sex][f].name)) || 'regular'
}
async function restartForBody(id, fit) {
  const to = view.bodies.find((b) => b.id === id), oldBody = view.bodyId || 'designer-m', oldV = view.state.current, f = shirtFit(to, fit)
  guide.say(lines.thinking.create, { state: 'thinking' })
  await post('/api/body', { bodyId: id })
  const r = await post('/api/create', { item: 'shirt', input: f.input, options: { ...view.options, buttons: f.input.buttons }, fabricId: view.state.fabricId, label: fitLabel(to, f.fit) })
  if (!r.ok) { await post('/api/body', { bodyId: oldBody }); await load(); guide.say(lines.error.generic((r.errors || [r.ask]).join(' / ')), { state: 'error' }); return }
  await load(); guide.say(fitLines.restarted(to, SHIRT_FITS[f.sex][f.fit].name), { state: 'done' })
  toast(fitLines.restarted(to, SHIRT_FITS[f.sex][f.fit].name), { label: '되돌리기', run: async () => { await post('/api/checkout', { v: oldV }); await post('/api/body', { bodyId: oldBody }); await load() } })
}
/** 되돌리기 · 버전 바꾸기로 다른 몸의 셔츠가 나오면 그 옷을 만든 몸으로 함께 돌아간다 */
async function alignBody() {
  if (!view || view.empty || !isShirtView()) return
  const cur = view.bodies.find((b) => b.id === (view.bodyId || 'designer-m')), own = view.bodies.find((b) => fitsBody(view.input, b))
  if (cur && own && !fitsBody(view.input, cur)) await setBody(own.id)
}
addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA/.test(document.activeElement?.tagName) || e.metaKey || e.ctrlKey) return
  if (e.key === 'f' || e.key === 'F') askBody('designer-f')
  if (e.key === 'm' || e.key === 'M') askBody('designer-m')
})

// ---------- 작업실 ----------
// 품목 독립: 조각 목록은 garment(display.order · 조각 id · cutList)에서, 부위는 카드 key에서 만든다(티셔츠 결과는 예전과 같다)
const isShirtView = () => view?.item === 'shirt' || view?.garment?.item === 'shirt'
const PIECE_SHORT = { frontR: '오른 앞판', frontL: '왼 앞판', collarStand: '스탠드', collar: '깃', placketOver: '큰 덧단', placketUnder: '작은 덧단', cuffR: '커프', sleeveR: '소매' }
/** 재단 장수: 셔츠 = cutList 겉감 합(같은 조각의 심지는 따로), 티셔츠 = 조각 + 대칭 조각 */
function cutCount(g, p) {
  if (g.cutList) return g.cutList.filter((r) => r.piece === p.id && r.fabric !== 'interfacing').reduce((a, r) => a + r.count, 0)
  return (p.cut?.count || 1) + g.pieces.filter((q) => q.mirrorOf === p.id).length
}
function pieceList(g) {
  const ids = g.display?.order || g.pieces.filter((p) => !p.mirrorOf).map((p) => p.id)
  return ids.map((id) => g.pieces.find((p) => p.id === id)).filter(Boolean).map((p) => ({ id: p.id, name: PIECE_SHORT[p.id] || p.name, full: p.name, count: cutCount(g, p), note: p.cutNote || '' }))
}
/** 조각 썸네일: 실제 외곽선(곡선 그대로)을 칸에 맞춰 그린다 — 아이콘 대신 그 옷의 진짜 모양 */
function pieceThumb(p) {
  const o = p?.outline; if (!o?.length) return ''
  let d = `M${o[0].x.toFixed(1)} ${o[0].y.toFixed(1)}`, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (let i = 1; i <= o.length; i++) {
    const q = o[i % o.length]
    d += q.cp1 && q.cp2 ? `C${q.cp1.x.toFixed(1)} ${q.cp1.y.toFixed(1)} ${q.cp2.x.toFixed(1)} ${q.cp2.y.toFixed(1)} ${q.x.toFixed(1)} ${q.y.toFixed(1)}` : `L${q.x.toFixed(1)} ${q.y.toFixed(1)}`
  }
  for (const q of o) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y) }
  const pad = Math.max(x1 - x0, y1 - y0) * 0.06
  return `<svg class="ic pth" viewBox="${(x0 - pad).toFixed(1)} ${(y0 - pad).toFixed(1)} ${(x1 - x0 + 2 * pad).toFixed(1)} ${(y1 - y0 + 2 * pad).toFixed(1)}" aria-hidden="true"><path d="${d}Z" vector-effect="non-scaling-stroke"/></svg>`
}
// 카드 → 부위. 셔츠 부위: 몸판·요크 / 소매·커프 / 칼라(shirt-v1 7-5)
const PART_OF_ITEM = {
  tee: { chestEase: 'body', shoulderDrop: 'body', armholeDepth: 'body', length: 'body', sleeve: 'sleeve' },
  shirt: { chestEase: 'body', shoulderDrop: 'body', armholeDepth: 'body', length: 'body', sleeve: 'sleeve', collarEase: 'collar' },
}
const PARTS_ITEM = {
  tee: [['body', '몸판', 'front'], ['sleeve', '소매', 'sleeveR'], ['neck', '넥', 'neckband']],
  shirt: [['body', '몸판 · 요크', 'frontR'], ['sleeve', '소매 · 커프', 'sleeveR'], ['collar', '칼라', 'collarStand']],
}
const itemKey = () => (isShirtView() ? 'shirt' : 'tee')
const partOf = (c) => PART_OF_ITEM[itemKey()][c.key] || (itemKey() === 'shirt' ? 'collar' : 'neck')
function renderWork() {
  const v = view, g = v.garment
  document.body.dataset.item = itemKey()
  renderPieces()
  drawCanvas()
  $('#workPlate').textContent = `PLATE 04 — ${isShirtView() ? 'DRESS SHIRT ' : ''}PATTERN V${v.state.current}`
  if (!v.validation.ok) { guide.say(lines.error.validation(v.validation.messages[0]), { state: 'error' }); lastValid = false }
  else if (!lastValid) { lastValid = true; guide.say(lines.enter.work) }
  renderSpec()
  renderParts()
  renderChips()
  renderHistory()
  det.refresh()
  trims?.refresh()   // 12/6 B(?trims=1)
  wb.refresh({ preview: !!stepPend?.pv })
}
// 스테퍼 · 핸들 미리보기 중이면 그 옷을 그린다. 미리보기 응답에는 차이 구간이 없어 빨간 선은 확정 때 다시 나온다
function drawCanvas() {
  const v = view, pv = dragPv || stepPend?.pv
  wb.stopWhy()
  canvas.draw(pv ? pv.garment : v.garment, { block: ui.block ? v.block : null, diffs: ui.block ? (pv ? [] : v.diffs) : [], showSA: ui.sa, showDims: ui.dims, showGrid: ui.grid })
  if (zeroMark) drawZeroMark()   // 다시 그려도 3초 강조는 남는다
  det.draw()   // 화면 3: 놓인 디테일(확정 패턴일 때만 좌표가 있다)
  if (trims && !pv) trims.draw()   // 12/6 B(?trims=1): 놓인 부자재(미리보기 중엔 확정 좌표와 달라 숨김)
}
// 차이 사양 표(v6 3-3 · B2 U2): 번호 · 키(meta) … 값(22px, 오른쪽). 고른 행에만 원형 → 지금 + "왜" 한 줄(body) + 위첨자 각주.
// 바뀌지 않은 행은 40% 밝기, "왜" 숨김. 각주 번호는 이 표에 나온 출처 순서대로, 아래 출처 줄(크레딧 형식)과 같은 번호
let cardSel = null, whyTimer = 0
const SUP = '¹²³⁴⁵⁶⁷⁸⁹'
// 출처 이름: 엔진 출처 표(engine/verify/sources.mjs, 읽기만). 리포트에 없는 why 출처(S17 등)도 이름이 나오게
function srcList() { return [...Object.values(SOURCES), ...(view?.garment?.verification?.sources || [])] }
const workCards = () => dragPv?.cards || stepPend?.pv?.cards || view.cards
function renderSpec() {
  const v = view, box = $('#cards'), cards = workCards()
  if (cardSel != null && !cards.some((c) => c.id === cardSel)) cardSel = null
  if (cardSel == null) cardSel = cards.find((c) => c.changed && c.why)?.id ?? null
  const order = []
  for (const c of cards) if (c.changed && c.why) for (const id of c.sources || []) if (!order.includes(id)) order.push(id)
  box.innerHTML = ''
  const maxD = Math.max(10, ...cards.map((c) => Math.abs(c.diff || 0)))
  let wi = {}; try { wi = stepPend ? { ...stepPend.base, ...stepPend.over } : workInput() } catch {}   // P4a 2: 행 채움 = 그 행이 바꾸는 입력 치수가 범위 안 어디쯤인지
  for (const c of cards) box.appendChild(cardEl(c, order, maxD, wi))
  // 숫자 카운트업(controls 1-6): 다듬기 뒤 이전 값 → 새 값 400ms. 첫 그리기는 그대로
  for (const c of cards) {
    const prev = specPrev.get(c.id), node = box.querySelector(`.card[data-n="${c.id}"] .big b`)
    if (prev != null && Math.abs(prev - c.diff) > 0.05 && c.changed) countUp(node, prev, c.diff, (mm) => sg(mm))
    specPrev.set(c.id, c.diff)
  }
  $('#cardsN').textContent = `${cards.filter((c) => c.changed).length} / ${cards.length}`
  const SM = Object.fromEntries(srcList().map((x) => [x.id, x]))
  // 각주(r2 Q3): 항목 하나가 한 묶음. 구분자 ` —`는 앞 항목 끝에 붙여 줄 머리에 오지 않게 하고, 번호와 이름이 갈라지지 않게 한다
  $('#fnotes').innerHTML = order.map((id, i) => `<span class="fn">${SUP[i] || i + 1} ${esc(SM[id]?.short || id)}${i < order.length - 1 ? ' —' : ''}</span>`).join(' ')
}
const specPrev = new Map()
// 사양 행 스테퍼(r2 1-3 · 질문 2 결정): 행이 바꾸는 입력 치수 [키, 한 번에 cm, 이름]. 가슴 여유 ±1.0 = 가슴단면 ±0.5, 어깨 드롭 ±0.5 = 어깨너비 ±1.0, 소매(둘레) ±1.0 = 소매통단면 ±0.5
const STEP_MAP = { chestEase: ['chestHalfCm', 0.5, '가슴단면'], shoulderDrop: ['shoulderCm', 1, '어깨너비'], armholeDepth: ['armholeDepthCm', 0.5, '진동 깊이'], length: ['lengthCm', 0.5, '총장'], sleeve: ['bicepsHalfCm', 0.5, '소매통단면'], collarEase: ['collarCm', 0.5, '칼라'] }
/** 지금 버전의 입력(cm). 셔츠는 넣지 않은 칸을 완성 치수로 채운다(스테퍼가 그 칸에서 출발하게) */
function workInput() {
  if (!isShirtView()) return fullInput(view.garment.measured)
  const i = shirtFullInput(), m = view.garment.measured
  for (const [key] of Object.values(STEP_MAP)) { const k = key.replace(/Cm$/, ''); if (i[key] == null && m[k] != null && SHIRT_LIMITS[key]) i[key] = +(m[k] / 10).toFixed(1) }
  return i
}
const stepOf = (c) => { const sm = STEP_MAP[c.key]; if (!sm) return null; const lim = (isShirtView() ? SHIRT_LIMITS : LIMITS)[sm[0]]; return lim ? { key: sm[0], st: sm[1], name: sm[2], lim } : null }
function cardEl(c, order = [], maxD = 10, wi = {}) {
  const sel = c.id === cardSel, sp0 = stepOf(c), iv = sp0 ? wi[sp0.key] : null
  const fn = (c.sources || []).map((id) => SUP[order.indexOf(id)] || '').join('')
  const wrap = el('div', { class: 'srow-w' + (sel ? ' sel' : '') + (c.changed ? '' : ' same') })
  const d = el('button', { type: 'button', class: 'card srow' + (c.changed ? '' : ' same') + (sel ? ' sel' : ''), 'data-n': c.id, 'aria-pressed': String(sel), title: c.sentence })
  // 가운데 기준 양방향 막대(1px, 검정/흰): 원형 0에서 지금까지. 길이 = 차이 / 표 안 최대 차이
  const w = Math.min(50, (Math.abs(c.diff || 0) / maxD) * 50)
  d.innerHTML = (sp0 && iv != null ? `<i class="rfill" aria-hidden="true" style="--p:${Math.max(0, Math.min(1, (iv - sp0.lim[0]) / (sp0.lim[1] - sp0.lim[0]))).toFixed(4)}"></i>` : '') + `<span class="sno t-data">${String(c.id).padStart(2, '0')}</span><span class="sk">${esc(c.title)}</span><span class="big"><b>${c.changed ? sg(c.diff) : '±0.0'}</b><small>cm</small></span>`
    + `<i class="sbar" aria-hidden="true"><b style="${c.diff >= 0 ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%`}"></b></i>`
  const on = () => canvas.highlight(c.id), off = () => canvas.highlight(cardSel || 0)
  d.onmouseenter = on; d.onmouseleave = off; d.onfocus = on; d.onblur = off
  d.onclick = () => { if (performance.now() - dragEndAt < 300) return; pickRow(c) }
  if (sp0) {
    // P4a 2(Outline Inspector 45936): 행 전체가 슬라이더 — 좌우로 끌면 그 행이 바꾸는 입력 치수가 칸 단위로 바뀐다(행 폭 = 범위 전체). ←→ · ↑↓ = 한 칸(스테퍼와 같은 미리보기 → 1초 뒤 버전 하나)
    d.classList.add('sl'); d.setAttribute('aria-keyshortcuts', 'ArrowLeft ArrowRight')
    d.addEventListener('pointerdown', (e) => cardDrag(e, c, d))
    d.addEventListener('keydown', (e) => { const k = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (!k) return; e.preventDefault(); if (cardSel !== c.id) pickRow(c); stepCard(c, k, { focus: 'row' }) })
  }
  wrap.appendChild(d)
  if (sel) {
    // 고른 행: 원형 → [− 지금 +](값 바로 옆 스테퍼) + "왜" 한 줄. 스테퍼는 버튼 밖(버튼 안에 버튼을 넣지 않는다)
    const sp = stepOf(c), det = el('div', { class: 'sdet' })
    det.innerHTML = `<span class="sv t-data">원형 ${fmtVal(c, c.block)} →</span>`
      + `<span class="stp sstep" role="group" aria-label="${esc(c.title)} 조정">${sp ? `<button type="button" data-d="-1" aria-label="${esc(c.title)} 줄이기" data-tip="${sp.name} −${sp.st}cm">−</button>` : ''}<output class="t-data${sp ? ' sedit' : ''}"${sp ? ` tabindex="0" role="button" aria-label="${esc(sp.name)} 직접 입력" data-tip="눌러서 ${esc(sp.name)} 직접 입력"` : ''}>${fmtVal(c, c.current)}</output><small class="t-meta">cm</small>${sp ? `<button type="button" data-d="1" aria-label="${esc(c.title)} 늘리기" data-tip="${sp.name} +${sp.st}cm">+</button>` : ''}</span>`
      + (c.changed && c.why ? `<p class="swhy">${esc(c.why)}<sup>${fn}</sup></p>` : '')
    det.querySelectorAll('.sstep button').forEach((b) => (b.onclick = () => stepCard(c, +b.dataset.d)))
    const oe = det.querySelector('.sedit'); if (oe) { oe.onclick = () => cardEdit(c, oe); oe.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); cardEdit(c, oe) } } }
    wrap.appendChild(det)
  }
  return wrap
}
// 스테퍼: 누르면 바로 미리보기(/api/preview, 상태는 그대로) → 마지막으로 누른 뒤 1000ms에 버전 하나로 확정(/api/apply) → 되돌리기 토스트.
// 그 사이 여러 번 눌러도(다른 행을 눌러도) 버전은 하나만 생긴다
let stepPend = null, stepSeq = 0, stepBusy = null
const STEP_COMMIT_MS = 1000
function dropStep() { if (stepPend) { clearTimeout(stepPend.timer); stepPend = null } }
async function stepCard(c, dir, o = {}) {
  const sp = stepOf(c); if (!sp || !view || view.empty) return
  if (stepBusy) await stepBusy
  const P = (stepPend ||= { base: workInput(), over: {}, names: {}, pv: null, timer: 0 })
  const cur = P.over[sp.key] ?? P.base[sp.key]
  if (cur == null) return
  return setCard(c, cur + dir * sp.st, { ...o, dir })
}
/** 행이 바꾸는 입력 치수를 v로(스테퍼 · 행 끌기 · 직접 입력이 같이 쓴다). hold = 끄는 중(놓을 때까지 버전 확정 시계를 걸지 않는다) */
async function setCard(c, want, { dir = 0, hold = false, focus = 'step' } = {}) {
  const sp = stepOf(c); if (!sp || !view || view.empty) return
  if (stepBusy) await stepBusy
  const P = (stepPend ||= { base: workInput(), over: {}, names: {}, pv: null, timer: 0 })
  const cur = P.over[sp.key] ?? P.base[sp.key]
  const grp = () => $('#cards .srow-w.sel .sstep')
  if (cur == null) return
  const v = Math.max(sp.lim[0], Math.min(sp.lim[1], Math.round(want * 10) / 10))
  if (v === cur) { if (dir) { shake(grp()); guide.say(lines.dimRange(sp.name, `${sp.lim[0]}~${sp.lim[1]}cm`), { state: 'asking' }) } if (!Object.keys(P.over).length) dropStep(); return }
  const before = { ...P.over }
  P.over[sp.key] = v; P.names[sp.key] = sp.name
  clearTimeout(P.timer); if (!hold) P.timer = setTimeout(commitStep, window.__stepCommitMs ?? STEP_COMMIT_MS)
  const seq = ++stepSeq, shirt = isShirtView(), input = { ...P.base, ...P.over }
  const r = await post('/api/preview', shirt ? { item: 'shirt', input, options: view.options } : { input }).catch(() => null)
  if (seq !== stepSeq || stepPend !== P) return
  if (!r?.ok) { P.over = before; shake(grp()); guide.say(lines.error.generic((r?.errors || ['그 값으로는 그릴 수 없어요.']).join(' / ')), { state: 'error' }); if (!Object.keys(P.over).length) dropStep(); return }
  const first = !P.pv
  P.pv = r
  renderWork()
  canvas.highlight(c.id)
  if (first) guide.say(lines.stepPreview)
  if (focus === 'step' && dir) $(`#cards .srow-w.sel .sstep button[data-d="${dir}"]`)?.focus({ preventScroll: true })
  else if (focus === 'row') $(`#cards .card[data-n="${c.id}"]`)?.focus({ preventScroll: true })
}
// P4a 2: 행 끌기. 행은 미리보기마다 다시 그려지므로(요소가 바뀜) 포인터는 창에서 받는다. 4px 안의 누르기는 예전처럼 행 고르기
let dragEndAt = -1e9
function cardDrag(e, c, d) {
  if (e.button !== 0) return
  const sp = stepOf(c); if (!sp) return
  const x0 = e.clientX, w = d.getBoundingClientRect().width
  let moved = false, v0 = null
  const mv = (ev) => {
    if (!moved && Math.abs(ev.clientX - x0) < 4) return
    if (!moved) { moved = true; document.body.classList.add('row-drag'); if (cardSel !== c.id) pickRow(c); const wi = stepPend ? { ...stepPend.base, ...stepPend.over } : workInput(); v0 = wi[sp.key] }
    if (v0 == null) return
    const v = v0 + Math.round((((ev.clientX - x0) / w) * (sp.lim[1] - sp.lim[0])) / sp.st) * sp.st
    if (Math.abs(v - (stepPend?.over[sp.key] ?? v0)) > 0.04) setCard(c, v, { hold: true, focus: 'none' })
  }
  const up = () => {
    removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up)
    if (!moved) return
    dragEndAt = performance.now(); document.body.classList.remove('row-drag')
    const P = stepPend; if (P) { clearTimeout(P.timer); P.timer = setTimeout(commitStep, window.__stepCommitMs ?? STEP_COMMIT_MS) }
    $(`#cards .card[data-n="${c.id}"]`)?.focus({ preventScroll: true })
  }
  addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up)
}
// P4a 2: 고른 행의 숫자를 누르면 그 행이 바꾸는 입력 치수(이름을 밝혀서)를 직접 넣는다. Enter = 미리보기 → 1초 뒤 버전, Esc · 빈 값 = 그대로
function cardEdit(c, oe) {
  const sp = stepOf(c); if (!sp || !view || view.empty) return
  const wi = stepPend ? { ...stepPend.base, ...stepPend.over } : workInput(), cur = wi[sp.key]; if (cur == null) return
  const wrap = oe.parentElement
  wrap.classList.add('editing')
  oe.outerHTML = `<label class="sin"><span class="t-meta">${esc(sp.name)}</span><input class="t-data" inputmode="decimal" autocomplete="off" value="${cur.toFixed(1)}" aria-label="${esc(sp.name)}(cm) 직접 입력, ${sp.lim[0]}~${sp.lim[1]}"></label>`
  const inp = wrap.querySelector('.sin input'); inp.focus(); inp.select()
  let done = false
  const fin = (ok) => {
    if (done) return; done = true
    const n = numOf(inp.value)
    if (ok && Number.isFinite(n)) {
      if (n < sp.lim[0] || n > sp.lim[1]) { guide.say(lines.dimRange(sp.name, `${sp.lim[0]}~${sp.lim[1]}cm`), { state: 'asking' }); renderSpec(); return }
      if (Math.abs(n - cur) > 0.04) { setCard(c, n, { focus: 'row' }); return }
    }
    renderSpec(); $(`#cards .card[data-n="${c.id}"]`)?.focus({ preventScroll: true })
  }
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); fin(true) } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fin(false) } })
  inp.addEventListener('blur', () => fin(true))
}
function commitStep() {
  const P = stepPend; if (!P) return Promise.resolve()
  clearTimeout(P.timer); stepPend = null
  const parts = Object.keys(P.over).map((k) => [k, Math.round((P.over[k] - P.base[k]) * 10) / 10]).filter(([, d]) => Math.abs(d) > 0.04).map(([k, d]) => `${P.names[k]} ${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}`)
  if (!parts.length) { renderWork(); return Promise.resolve() }   // 올렸다 내려 제자리면 버전을 만들지 않는다
  const hadFocus = document.activeElement?.closest?.('.sstep') ? document.activeElement.dataset.d : null
  stepBusy = (async () => {
    const r = await post('/api/apply', { input: { ...P.base, ...P.over }, label: '직접 조정: ' + parts.join(', ') }).catch(() => ({ ok: false }))
    await load()
    if (!r.ok) { askBack(r); return }
    toast(`v${view.state.current} ${parts.join(', ')}`, { label: '되돌리기', run: undo })
    if (hadFocus) $(`#cards .srow-w.sel .sstep button[data-d="${hadFocus}"]`)?.focus({ preventScroll: true })
  })().finally(() => { stepBusy = null })
  return stepBusy
}
$('#copySpec').onclick = (e) => { if (!view || view.empty) return; copyText(e.currentTarget, [`LUNAREA v${view.state.current} — 원형과 차이`, ...view.cards.map((c) => `${c.title}\t${c.changed ? sg(c.diff) : '±0.0'} cm\t${fmtVal(c, c.block)} → ${fmtVal(c, c.current)}`)].join('\n')) }
// 행을 누르면: 캔버스 해당 부위 포커스 + 가이드가 sentence → why 순으로 말한다(E5)
function pickRow(c) {
  clearZeroMark()
  cardSel = c.id   // r2: 안 바뀐 행도 고를 수 있다(스테퍼로 그 치수를 바꾸려면)
  partSel = partOf(c)
  // 화면 1203-1 N1: 바뀐 행은 빨간 선이 실제로 있는 조각으로 간다(칼라 여유의 바뀐 선은 스탠드가 아니라 앞판 · 요크의 넥라인). 없으면 예전처럼 부위의 대표 조각
  const piece = (c.changed && !dragPv && !stepPend?.pv && view.diffs?.find((d) => d.card === c.id)?.pieceId) || PARTS_ITEM[itemKey()].find((x) => x[0] === partSel)?.[2]
  renderSpec()
  if (piece && view.garment.pieces.some((p) => p.id === piece)) { selPiece = piece; renderPieces(); canvas.focus(piece) }
  canvas.highlight(c.id)
  clearTimeout(whyTimer)
  guide.say(c.sentence)
  // N1 "왜": 원형 점선 자리 → 내 패턴 선으로 선이 움직이고(700ms) 3D 그 솔기가 빨강, 움직임이 끝나면 가이드가 why 한 줄을 말한다. 움직임이 없으면(차이 0 · 동작 줄이기) 예전처럼 2.4초 뒤
  const moved = wb.why(c)
  if (c.why) whyTimer = setTimeout(() => { if (cardSel === c.id) guide.say(c.why) }, moved ? moved + 200 : 2400)
  $(`#cards .card[data-n="${c.id}"]`)?.focus({ preventScroll: true })
}
function renderPieces() {
  const g = $('#pieceGrid'); g.innerHTML = ''; g.classList.add('pieces')
  const list = view?.garment ? pieceList(view.garment) : []
  if (selPiece && !list.some((x) => x.id === selPiece) && !(view?.garment?.partPieces || []).some((x) => x.id === selPiece)) selPiece = null   // 품목이 바뀌면 고른 조각을 푼다(12/14 T1: 부자재 패턴 행도 고를 수 있다)
  if (partSel && !PARTS_ITEM[itemKey()].some((x) => x[0] === partSel)) partSel = null
  const pp = partPieceCount(view?.garment)   // 12/14 T1: 부자재 패턴(포켓 · 플랩 · 심지)도 장수에
  const pn = $('#pieceN'); if (pn) pn.textContent = `${list.length + pp.kinds}종 · ${list.reduce((a, x) => a + x.count, 0) + pp.sheets}장`
  for (const pc of list) {
    const id = pc.id, src = view.garment.pieces.find((p) => p.id === id)
    const b = el('button', { type: 'button', class: 'row' + (selPiece === id ? ' sel' : ''), 'aria-pressed': String(selPiece === id), title: `${pc.full} · ${pc.count}장`, 'data-piece': id },
      `${pieceThumb(src)}<span class="pn">${esc(pc.name)}</span><small class="t-data">${pc.count}장</small>`)
    b.onclick = () => { if (selPiece === id) { selPiece = null; renderPieces(); canvas.fit() } else { selPiece = id; renderPieces(); canvas.focus(id) } }
    g.appendChild(b)
    // r4 A5: 고른 조각의 재단 메모(장수 · 골선 · 심지)는 목록의 그 행 바로 아래에 펼친다(ui 15). 셔츠 도면은 맞춤 배율에서 메모를 숨긴다
    if (selPiece === id) g.appendChild(el('p', { class: 'pmemo', id: 'pieceMemo' }, `${pc.full !== pc.name ? `<b>${esc(pc.full)}</b>` : ''}<span>${esc(pc.note || `${pc.count}장`)}</span>`))
  }
  // 12/14 T1: 부자재 패턴 행(몸판 행 아래, 여백으로 묶음). 고르면 도면은 그 부자재가 놓인 몸판으로 · 메모에 재단 조각 그림
  renderPartRows(g, view?.garment, { sel: selPiece, onPick: (id, host) => { selPiece = id; renderPieces(); if (id && host && view.garment.layout?.[host]) canvas.focus(host); else if (!id) canvas.fit() } })
  const info = $('#pieceInfo'); if (info) { info.hidden = true; info.innerHTML = '' }
}
function fmtVal(c, mm) { return c.key === 'chestEase' || c.key === 'shoulderDrop' || c.key === 'collarEase' ? `${mm >= 0 ? '+' : '−'}${cm(Math.abs(mm))}` : cm(mm) }
// 부위별 차이 블록: 펼치면 그 부위 카드의 원형 → 지금 값을 한 줄씩
function renderParts() {
  const box = $('#parts'); box.innerHTML = ''
  for (const [id, name, piece] of PARTS_ITEM[itemKey()]) {
    const cs = workCards().filter((c) => partOf(c) === id)
    const n = cs.filter((c) => c.changed).length
    const open = partSel === id
    const b = el('button', { type: 'button', class: 'block part' + (open ? ' sel' : ''), 'aria-expanded': String(open), 'data-part': id }, `${name}<span>${n ? n + '곳' : '변화 없음'}</span>`)
    b.onclick = () => {
      clearZeroMark()
      partSel = partSel === id ? null : id; renderParts()
      if (partSel) { selPiece = piece; renderPieces(); canvas.focus(piece); const first = cs.find((c) => c.changed); if (first) { guide.say(first.sentence); $$('#cards .card').forEach((t) => t.classList.toggle('flash', +t.dataset.n === first.id)); setTimeout(() => $$('#cards .card').forEach((t) => t.classList.remove('flash')), 1200) } }
    }
    box.appendChild(b)
    if (open && cs.length) {
      const rows = cs.map((c) => `<div class="pr${c.changed ? ' ch' : ''}"><span class="pk">${esc(c.title)}</span><span class="pv">${fmtVal(c, c.block)} → ${fmtVal(c, c.current)}</span><b>${c.changed ? sg(c.diff) : '±0.0'}</b></div>`).join('')
      box.appendChild(el('div', { class: 'block partd' }, rows))
    }
  }
}
function pickCard(n) {
  const c = view && !view.empty ? workCards().find((x) => x.id === n) : null; if (!c) return
  pickRow(c)
  $(`#cards .card[data-n="${n}"]`)?.scrollIntoView({ block: 'nearest', behavior: reduced() ? 'auto' : 'smooth' })
}
// 추천 칩: 가장 크게 다른 카드에서 만든다. 셔츠는 스타일 말(박스 플리트 · 커프 모양)도 칩이 된다
function renderChips() {
  const box = $('#chips'); box.innerHTML = ''
  const shirt = isShirtView()
  const mk = (c) => {
    const up = c.diff > 0
    if (c.key === 'chestEase') return { label: `가슴 ${up ? '−' : '+'}4cm`, text: `가슴 전체 4cm ${up ? '줄여줘' : '늘려줘'}`, w: Math.abs(c.diff) }
    if (c.key === 'shoulderDrop') return { label: `어깨 ${up ? '−' : '+'}2cm`, text: `어깨 4cm ${up ? '줄여줘' : '늘려줘'}`, w: Math.abs(c.diff) * 2 }
    if (c.key === 'length') return { label: `기장 ${up ? '−' : '+'}5cm`, text: `기장 5cm ${up ? '줄여줘' : '늘려줘'}`, w: Math.abs(c.diff) }
    if (c.key === 'sleeve') return { label: `소매 ${up ? '−' : '+'}2cm`, text: `소매 2cm ${up ? '줄여줘' : '늘려줘'}`, w: Math.abs(c.diff) }
    if (c.key === 'collarEase') return { label: `칼라 ${up ? '−' : '+'}1cm`, text: `칼라 1cm ${up ? '줄여줘' : '늘려줘'}`, w: Math.abs(c.diff) * 4 }
    return null
  }
  const chips = view.cards.filter((c) => c.changed).map(mk).filter(Boolean).sort((a, b) => b.w - a.w).slice(0, 3)
  const o = view.options || view.garment?.options || {}
  const defs = shirt ? [{ label: '칼라 +1cm', text: '칼라 1cm 늘려줘' }, o.backStyle === 'boxPleat' ? { label: '플레인 뒤판', text: '플레인 뒤판으로 바꿔줘' } : { label: '박스 플리트', text: '박스 플리트로 바꿔줘' }, o.cuffStyle === 'rounded' ? { label: '앵글 커프', text: '앵글 커프로 바꿔줘' } : { label: '라운드 커프', text: '라운드 커프로 바꿔줘' }]
    : [{ label: '기장 −5cm', text: '기장 5cm 줄여줘' }, { label: '소매 +2cm', text: '소매 2cm 늘려줘' }]
  for (const d of defs) if (chips.length < (shirt ? 3 : 2) && !chips.some((x) => x.text === d.text)) chips.push(d)
  for (const c of chips.slice(0, 3)) { const b = el('button', { class: 'chip tlink', type: 'button', title: c.text }, esc(c.label)); b.onclick = () => submitText(c.text); box.appendChild(b) }
  $('#modInput').placeholder = shirt ? '어떻게 다듬을까요? 예) 칼라 1cm 늘려줘 · 박스 플리트로' : '어떻게 다듬을까요? 예) 기장 5cm 늘려줘'
}
// 검증 요약(작업실 왼쪽 아래): 한눈 숫자 + 누르면 출력 화면의 검증 리포트로
function verifySummaryHtml(rep, { go = true } = {}) {
  if (!rep?.summary) return ''
  const s = rep.summary, judged = s.pass + s.warn + s.fail
  return `<span class="vs-n"><b>${judged}</b><small>검증</small></span><span class="vs-n"><b>${s.pass}</b><small>통과</small></span><span class="vs-n${s.warn ? ' w' : ''}"><b>${s.warn}</b><small>경고</small></span><span class="vs-n${s.fail ? ' f' : ''}"><b>${s.fail}</b><small>실패</small></span>${go ? '<i class="vs-go" aria-hidden="true">›</i>' : ''}`
}
// r4 C1: 이력 줄의 짧은 버전 이름 — `직접 조정: 가슴단면 −3.0, 소매길이 +2.0` → `가슴 −3 · 소매 +2`. 두 항목까지, 더 있으면 ` 외 n`. 전체 이름은 title 툴팁
const SHORT_NAME = { 가슴단면: '가슴', 밑단단면: '밑단', 허리단면: '허리', 소매길이: '소매', 소매통단면: '소매통', 소매통: '소매통', 소매단단면: '소매단', 소매단: '소매단', 어깨너비: '어깨', 총장: '기장', '진동 깊이': '진동', '칼라(목둘레)': '칼라', 커프둘레: '커프', 커프: '커프', '요크 높이': '요크' }
function shortLabel(label) {
  if (/\((당기기[^)]*|한계에서 멈춤)\)\s*$|\([^()]*→[^()]*\)\s*$/.test(String(label || ''))) return dragLabel(label).short   // 선 고치기: 엔진 문장의 짧은 꼴(옛 이력의 표기도 읽는다, 전체 문장은 title 툴팁)
  const raw = String(label || '').replace(/^[^:：]{1,8}[:：]\s*/, '').trim()
  const parts = raw.split(/\s*[,，·]\s*/).filter(Boolean).map((p) => {
    const m = p.match(/^(.+?)\s*([+\-−])\s*([\d.]+)\s*(cm|mm|°|개)?(.*)$/)
    if (!m) return p
    const name = SHORT_NAME[m[1].trim()] || m[1].trim(), n = String(+m[3]).replace(/^0\./, '0.')
    return `${name} ${m[2] === '+' ? '+' : '−'}${n}${m[4] && m[4] !== 'cm' ? m[4] : ''}`
  })
  if (!parts.length) return raw || String(label || '')
  return parts.slice(0, 2).join(' · ') + (parts.length > 2 ? ` 외 ${parts.length - 2}` : '')
}
function renderHistory() {
  const h = $('#history'); h.innerHTML = '<div class="ruler" id="ruler" aria-label="이력"></div>'
  const cur = view.state.current, ruler = h.querySelector('#ruler')
  // r4 C1: 최신 버전부터 넣고(CSS row-reverse로 오른쪽 끝이 최신), 한 줄에 다 들어가지 않는 오래된 버전은 다음 줄로 넘겨 숨긴다 — 반쯤 잘린 이름이 남지 않게. 전체는 아카이브에서
  for (const x of view.state.versions.slice().reverse()) {
    const b = el('button', { class: 'ver' + (x.v === cur ? ' cur' : ''), type: 'button', title: x.v === cur ? `지금 보고 있는 버전 · ${x.label}` : `v${x.v}로 되돌아가기 · ${x.label}` },
      `<span class="id">v${x.v}</span><span class="lab2">${esc(shortLabel(x.label))}</span>`)
    b.onclick = async () => { if (x.v !== cur) { await post('/api/checkout', { v: x.v }); await load(); await alignBody(); toast(`v${x.v}로 되돌렸어요`, { label: '다시 실행', run: async () => { await post('/api/checkout', { v: cur }); await load(); await alignBody() } }) } }
    ruler.appendChild(b)
  }
  const canUndo = !isProjectStart(cur)   // 12/14 U1: 새 패턴의 처음이면 되돌리기 없음(이전 프로젝트로 넘어가지 않게)
  const u = el('button', { class: 'tlink hundo', type: 'button', title: canUndo ? '한 단계 되돌리기' : '처음 버전이에요' }, `되돌리기 <kbd>${keyLabel('⌘Z')}</kbd>`); u.disabled = !canUndo; u.onclick = undo
  h.appendChild(u)
  requestAnimationFrame(() => hideWrapped(ruler))
}
function hideWrapped(ruler) {
  if (!ruler.parentElement) return   // 다음 프레임 전에 이력을 다시 그리면 이 줄은 이미 떨어져 있다
  ruler.querySelector('.ver-more')?.remove(); ruler.parentElement.style.minWidth = ''
  const bs = [...ruler.querySelectorAll('.ver')]; if (!bs.length) return
  const cur = ruler.querySelector('.ver.cur') || bs[0]
  ruler.style.minWidth = cur.offsetWidth + 'px'   // 좁은 화면에서도 지금 버전 하나는 온전히(가이드 칸이 그만큼 줄어든다)
  const top = cur.offsetTop
  const mark = () => { for (const b of bs) { const off = b.offsetTop > top + 2; b.tabIndex = off ? -1 : 0; b.setAttribute('aria-hidden', String(off)) } }
  mark()
  // 12/8 트랙 0-4: 숨긴 오래된 버전은 `+n`(caption 13 · 보조 색)으로 보인 줄의 왼쪽 끝에 남긴다. 누르면 아카이브
  // DOM은 최신 → 오래된 순(row-reverse). `+n`을 마지막으로 보인 버전 바로 뒤에 넣고, `+n` 때문에 그 버전이 밀려나면 한 칸씩 앞으로 옮긴다
  let shown = bs.filter((b) => b.offsetTop <= top + 2).length
  if (shown >= bs.length) return
  const more = el('button', { class: 'ver-more', type: 'button' })
  more.onclick = () => setTab('archive')
  more.textContent = `+${bs.length - 1}`; ruler.appendChild(more)
  // 가장 좁을 때도 지금 버전 + `+n`은 한 줄에. 이력 칸(#history)도 그만큼 최소 폭을 가져 되돌리기가 주 행동 막대 밑으로 밀리지 않게(가이드 칸이 줄어든다)
  const need = Math.ceil(cur.getBoundingClientRect().width + more.getBoundingClientRect().width) + 4 + 2   // 간격 4 + 소수점 반올림 여유 2
  ruler.style.minWidth = need + 'px'
  const hist = ruler.parentElement, und = hist.querySelector('.hundo')
  hist.style.minWidth = need + (und ? und.offsetWidth + parseFloat(getComputedStyle(hist).columnGap || 0) : 0) + 'px'
  for (; shown >= 1; shown--) {
    const n = bs.length - shown
    more.textContent = `+${n}`; more.title = `오래된 버전 ${n}개 — 아카이브에서 보기`; more.setAttribute('aria-label', more.title)
    bs[shown - 1].after(more)
    if (more.offsetTop <= top + 2 && bs[shown - 1].offsetTop <= top + 2 && cur.offsetTop <= top + 2) break
    if (bs[shown - 1] === cur) break   // 지금 버전은 밀어내지 않는다
  }
  mark()
}
addEventListener('resize', () => requestAnimationFrame(() => { const r = $('#ruler'); if (r) hideWrapped(r) }))
// 되돌리기(G8): 확인 창 없이 실행 + 토스트 "다시 실행"
const textField = (a) => !!a && (a.isContentEditable || a.tagName === 'TEXTAREA' || (a.tagName === 'INPUT' && /^(|text|search|number|email|url|tel|password)$/i.test(a.type || '')))   // 12/14 U2
const wbIdle = async () => { for (let i = 0; i < 300 && wb.busy; i++) await new Promise((r) => setTimeout(r, 20)) }   // 선 핸들 확정 요청이 버전이 된 뒤에 되돌린다
const UNDO_TABS = new Set(['work', 'verify', 'sil'])   // 12/14 U1: ⌘Z · ⌘⇧Z가 듣는 화면(지금 패턴을 고치는 화면)
const redoStack = []   // ⌘⇧Z 다시: {to: 되돌아간 버전, from: 되돌리기 전 버전}
let histQ = Promise.resolve()   // P4c: ⌘Z · 다시 하기 키 줄(앞 동작의 load가 끝난 뒤 다음 동작)
// 12/14 U2: 버전이 되기 전 화면 안 조작(실루엣 치수 슬라이더 미리보기 · 시작 03 치수 행)의 되돌리기. 끌기 한 번 = 한 칸(놓을 때), 화살표 · 스테퍼 연타 = 500ms 묶어 한 칸.
// ctx마다 따로 돌고 서버 이력(undo · redo)과 섞이지 않는다: 그 화면에 칸이 남아 있으면 ⌘Z가 먼저 이것을 되돌린다
const loc = { past: [], future: [], open: null, timer: 0 }
const LOC_MS = 500
function locBegin(ctx, snap, restore, valid = () => true) { if (loc.open?.ctx === ctx) return; locEnd(); loc.open = { ctx, snap, restore, valid, before: snap() } }
function locEnd() {
  clearTimeout(loc.timer); const o = loc.open; if (!o) return; loc.open = null
  const after = o.snap(); if (JSON.stringify(after) === JSON.stringify(o.before)) return
  loc.past.push({ ctx: o.ctx, before: o.before, after, restore: o.restore, valid: o.valid }); loc.future = loc.future.filter((x) => x.ctx !== o.ctx)
  if (o.ctx === 'sil') redoStack.length = 0   // 새 조작 = 다시 하기 목록 끝
}
function locSoon(ms = LOC_MS) { clearTimeout(loc.timer); loc.timer = setTimeout(locEnd, ms) }
function locClear(ctx) { if (loc.open?.ctx === ctx) { clearTimeout(loc.timer); loc.open = null } loc.past = loc.past.filter((x) => x.ctx !== ctx); loc.future = loc.future.filter((x) => x.ctx !== ctx) }
function locStep(ctx, again) {
  if (loc.open?.ctx === ctx) locEnd()
  const from = again ? loc.future : loc.past, to = again ? loc.past : loc.future
  let i = -1; for (let j = from.length - 1; j >= 0; j--) if (from[j].ctx === ctx) { i = j; break }
  if (i < 0) return false
  const e = from[i]; if (!e.valid()) { locClear(ctx); return false }   // 그 사이 값 묶음이 통째로 바뀜(사이즈 · 핏 · 품목) → 지난 칸은 버린다
  from.splice(i, 1); to.push(e); e.restore(again ? e.after : e.before); return true
}
async function redo() {
  const t = redoStack.at(-1); if (!t || view?.state?.current !== t.to) { redoStack.length = 0; guide.say('다시 실행할 것이 없어요.', { state: 'idle' }); return }
  redoStack.pop(); hideToast()   // 12/15 N2: ⌘⇧Z 뒤에도 앞의 'vN로 되돌렸어요 · 다시 실행' 알림이 남아 지금 버전과 다른 번호를 보였다
  await post('/api/checkout', { v: t.from }); await load(); await alignBody()
}
// 12/14 U1: 되돌리기는 지금 프로젝트 안에서만. 새 패턴(kind 'create')이 프로젝트의 처음이다 — 서버 이력은 '새로 만들기'의 parent를 직전 프로젝트 버전으로 이어 두므로(엔진은 그대로),
// 앱이 그 경계를 넘지 않는다. 다른 프로젝트 버전은 아카이브 · 이력 띠에서 직접 고를 때만 연다
const isProjectStart = (v = view?.state?.current) => { const m = view?.state?.versions?.find((x) => x.v === v); return !m?.parent || m.kind === 'create' }
async function undo() {
  const from = view?.state?.current
  if (isProjectStart(from)) { guide.say('이 패턴의 처음이에요. 이전 작업은 아카이브에서 열 수 있어요.', { state: 'idle' }); return }
  const r = await post('/api/undo'); if (!r.ok) { guide.say(r.ask || '더 되돌릴 버전이 없어요.', { state: 'idle' }); return }
  await load(); await alignBody()
  redoStack.push({ to: view.state.current, from })
  const to = view.state.current
  toast(`v${to}로 되돌렸어요`, { label: '다시 실행', run: async () => { const t = redoStack.at(-1); if (t && t.to === to && t.from === from) redoStack.pop(); await post('/api/checkout', { v: from }); await load(); await alignBody() } })   // 12/15 N2: 알림의 '다시 실행'도 ⌘⇧Z와 같은 칸을 쓴다
}
// 보기 토글(블록)
for (const [id, key] of [['tgBlock', 'block'], ['tgSA', 'sa'], ['tgDims', 'dims']]) {
  $('#' + id).addEventListener('click', (e) => { const b = e.currentTarget; ui[key] = !ui[key]; setSwitch(b, ui[key]); if (view && !view.empty) renderWork() })
}
$('#cvFit').onclick = () => canvas.fit(); $('#cvPlus').onclick = () => canvas.zoom(1 / 1.25); $('#cvMinus').onclick = () => canvas.zoom(1.25)
// 12/6 UX: 도면 칸(2D) 위 핀치 · ⌘휠 · ⌘± 는 페이지가 아니라 도면만(커서 기준). 핸들 · 이름표 · 부자재 레일 위에서도 같다(app/pane-zoom.js)
registerPane({ el: () => $('#w2d'), active: () => tab === 'work', zoom: (s, x, y) => canvas.zoom(1 / s, x, y), fit: () => canvas.fit() })
// 실루엣 무대(3D 전체 화면)도 같은 가드: 사파리 핀치 · 돌리는 중의 핀치가 페이지로 새지 않게. 맞춤 = 지금 고른 카메라 방향
registerPane({ el: () => $('#stage'), active: () => tab === 'sil' && !!sil, zoom: (s, x, y) => orbitZoom(sil?.canvas, s, x, y), fit: () => sil?.setView(silView || 'front') })

// 수정 입력창 (되묻기는 가이드가 한다)
// 다듬기 전송(controls 1-3): ↵ → (1초 넘으면) 점 로딩 → ✓ 800ms → ↵. 못 알아들으면 입력칸을 흔들고 가이드가 이유를 말한다
async function submitText(text) {
  if (!view || view.empty) { guide.say(lines.empty, { state: 'asking' }); shake($('#modForm')); return }
  if (stepPend) await commitStep()
  const req = post('/api/modify', { text })
  withIndicator(req, () => guide.say(lines.thinking.modify, { state: 'thinking' }), () => {})
  const r = await sendFeedback($('#modForm .send'), req)
  if (r.ok) { $('#modInput').value = ''; $('#modInput').blur() /* ⌘Z가 입력칸 글자 되돌리기로 먹히지 않게 */; guide.say(lines.done.modify(r.label), { state: 'done' }); return }
  if (!r.pending) shake($('#modForm'))
  askBack(r)
}
function askBack(r) {
  if (r.pending) {
    const answer = async (scope) => {
      guide.say(lines.thinking.modify, { state: 'thinking' })
      const rr = await post('/api/modify', { change: { ...r.pending, scope } })
      if (rr.ok) { $('#modInput').value = ''; guide.say(lines.done.modify(rr.label), { state: 'done' }) } else askBack(rr)
    }
    guide.say(lines.ask(r.ask), { state: 'asking', actions: [{ id: 'one', label: lines.askButtons.one, onClick: () => answer('one') }, { id: 'all', label: lines.askButtons.all, onClick: () => answer('all') }] })
  } else if (r.ask) { guide.say(lines.ask(r.ask), { state: 'asking' }); $('#modInput').focus() }
  else guide.say(lines.error.generic((r.errors || ['고치지 못했어요.']).join(' / ')), { state: 'error' })
}
$('#modForm').addEventListener('submit', (e) => { e.preventDefault(); const text = $('#modInput').value.trim(); if (text) submitText(text) })
$('#modInput').addEventListener('focus', () => { if (guide.state === 'idle') { guide.setState('listening') } })
$('#modInput').addEventListener('blur', () => { if (guide.state === 'listening') guide.setState('idle') })

// ---------- 실루엣 ----------
const SLIDERS = [['chestHalf', '가슴단면', 40, 80], ['hemHalf', '밑단단면', 40, 80], ['length', '총장', 40, 100], ['shoulder', '어깨너비', 36, 66], ['sleeveLength', '소매길이', 10, 65], ['bicepsHalf', '소매통단면', 14, 32]]
const KEYMAP = { chestHalf: 'chestHalfCm', hemHalf: 'hemHalfCm', length: 'lengthCm', shoulder: 'shoulderCm', sleeveLength: 'sleeveLengthCm', bicepsHalf: 'bicepsHalfCm' }
// 셔츠 슬라이더: 범위는 엔진 LIMITS(app/shirt-ui.js SHIRT_LIMITS) 그대로, 키는 이름 + Cm
const SHIRT_SLIDERS = [['collar', '칼라', 'collarCm'], ['chestHalf', '가슴단면', 'chestHalfCm'], ['waistHalf', '허리단면', 'waistHalfCm'], ['hemHalf', '밑단단면', 'hemHalfCm'], ['length', '총장', 'lengthCm'], ['shoulder', '어깨너비', 'shoulderCm'], ['sleeveLength', '소매길이', 'sleeveLengthCm'], ['bicepsHalf', '소매통단면', 'bicepsHalfCm']]
  .map(([k, n, key]) => [k, n, SHIRT_LIMITS[key][0], SHIRT_LIMITS[key][1]])
const SL = () => (isShirtView() ? SHIRT_SLIDERS : SLIDERS)
const KM = (k) => (isShirtView() ? k + 'Cm' : KEYMAP[k])
let sl = { vals: {}, base: {}, dirty: false, built: false }
// 12/14 U1: 실루엣을 빨리 두 번 열면(새로고침 복원 직후 탭 키 · 뒤로/앞으로 연타) import가 끝나기 전 두 번 들어와 3D 무대를 두 개 만들고 빈 캔버스가 위에 덮였다 → 한 번만 만든다
let silMaking = null
function ensureSil() { return silMaking || (silMaking = makeSil()) }
async function makeSil() {
  if (sil || silFail) return
  try { sil = (await import('/app/silhouette.js')).createSilhouette($('#stage')) } catch (e) {
    silFail = true; console.error(e)
    $('#note3d').textContent = lines.error.sil3d; guide.say(lines.error.sil3d, { state: 'error' })
  }
  sil?.onSim(simUi)
  tenMount()
  poseMount()
  lightSync()
  if (sil) $('#note3d').textContent = NOTE[sil.mode]
  stageSegSync()
}
// ---------- N3 시뮬 포즈(12/11): 왼쪽 열 '몸' 바로 아래 세그먼트(21st Segmented Control 34763 @halaska-studio 구조: radiogroup · 고른 칸만 tabindex 0 · 화살표 이동).
// 고르면 silhouette.setPose → 표준 옷 · 몸은 미리 계산한 실제 시뮬(app/media/sim-pose), 다른 패턴은 워커가 처음부터 실제 계산. 이 옷 · 몸에서 판정을 못 넘은 포즈는 끄고 이유를 data-tip에.
const POSES = [['down', '내리기', '손 내리기'], ['base', '기본', '기본 자세'], ['open', '벌리기', '양팔 벌리기'], ['raise', '들기', '손 들기']]
const POSE_NAME = Object.fromEntries(POSES.map(([v, , n]) => [v, n]))
function poseMount() {
  if (!sil || $('#poseBox') || !$('#bodyBtnSil')) return
  const box = el('section', { class: 'posebox', id: 'poseBox', 'aria-label': '포즈' })
  box.innerHTML = `<h3 id="poseH">포즈</h3><div class="seg bodyseg poseseg" id="poseSeg" role="radiogroup" aria-labelledby="poseH">${POSES.map(([v, n]) => `<button type="button" role="radio" data-v="${v}" aria-checked="${v === 'base'}" tabindex="${v === 'base' ? 0 : -1}" class="${v === 'base' ? 'on' : ''}">${n}</button>`).join('')}</div>`
  $('#bodyBtnSil').after(box)
  $('#poseSeg').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.disabled || !sil) return; sil.setPose(b.dataset.v).then(poseSync); poseSync(b.dataset.v) })
  arrowNav($('#poseSeg'))
  sil.onPose(() => poseSync())
  sil.poseIndex?.().then(() => poseSync())
}
function poseSync(want = null) {
  const g = $('#poseSeg'); if (!g || !sil) return
  const cur = want || sil.pose || 'base', av = sil.poseAvail || {}
  for (const b of g.querySelectorAll('button')) {
    const a = av[b.dataset.v] || { ok: b.dataset.v === 'base' }
    b.disabled = !a.ok && b.dataset.v !== cur
    const deg = b.dataset.v === 'base' ? null : a.deg
    const off = !a.ok && b.dataset.v !== 'base', why = off ? (a.why === '시뮬 계산에서만' ? '시뮬 계산에서만' : a.why === '없음' ? '준비 안 됨' : `판정 못 넘음 · ${a.why}`) : ''
    b.dataset.tip = off ? why : `${POSE_NAME[b.dataset.v]}${deg != null ? ` · 팔 ${deg}°` : ''}`
    b.setAttribute('aria-label', `${POSE_NAME[b.dataset.v]}${deg != null ? ` 팔 ${deg}°` : ''}${off ? ` — ${why === '시뮬 계산에서만' ? '시뮬 계산에서만 쓸 수 있어요' : `이 옷 · 몸에서는 물리 판정을 못 넘어 뺐어요(${a.why})`}` : ''}`)
  }
  setSeg(g, cur)
}
// ---------- P4b 8 텐션 보기(12/11): 스페이스 바 한 번 = 켜기, 한 번 더 = 끄기(e.repeat 무시, 입력칸 · 버튼에 포커스가 있으면 가로채지 않음).
// 왼쪽 열 '스티치 색' 아래 버튼(같은 상태, aria-pressed, 켜지면 반전 막대) + 무대 위 가운데 한 줄(모드 표시 · 안내 · 잡은 곳 실제 장력 수치). 패턴 · 버전은 바뀌지 않는다
function tenMount() {
  if (!sil || $('#tenBox')) return
  const box = el('section', { class: 'tenbox', id: 'tenBox', 'aria-label': '텐션 보기' })
  box.innerHTML = `<button type="button" class="row ten-btn" id="tenBtn" aria-pressed="false" aria-keyshortcuts="Space" data-tip="옷을 잡고 끌어 원단 장력 보기"><span>텐션 보기</span><small>스페이스 바</small></button>`
  $('#screen-sil .sil-l')?.appendChild(box)
  const line = el('p', { class: 'ten-line', id: 'tenLine', role: 'status', 'aria-live': 'polite' })
  ;($('#stage .strain-ui.at-sil') || $('#stage'))?.appendChild(line)
  $('#tenBtn').addEventListener('click', () => tenSet(!sil?.tensionOn))
  sil.onTension(() => tenSync())
  tenSync()
  const col = $('#screen-sil .sil-l')
  if (col) { const ro = new ResizeObserver(() => { cancelAnimationFrame(tenFitRaf); tenFitRaf = requestAnimationFrame(tenFit) }); ro.observe(col); for (const k of col.children) ro.observe(k); addEventListener('resize', tenFit) }
}
let tenFitRaf = 0
// P4b: 버튼까지 열이 스크롤 없이 보이게. 피커가 열렸을 때는 color-ui의 접기가 맡는다
function tenFit() {
  const col = $('#screen-sil .sil-l'); if (!col) return
  col.classList.remove('ten-tight', 'ten-tight2')
  if (!col.classList.contains('clr-picking') && col.scrollHeight > col.clientHeight + 1) col.classList.add('ten-tight')
  if (col.classList.contains('ten-tight') && col.scrollHeight > col.clientHeight + 1) col.classList.add('ten-tight2')   // N3: 포즈 줄이 들어가 1280×800에서 더 넘치면 원단 · 스티치 색의 Lab · 대비 줄도 접는다(피커 열림 때 접는 것과 같은 줄)
}
function tenSet(on) {
  if (!sil) return
  if (on && sil.mode !== 'sim') { tenSync('텐션 보기는 ‘시뮬’ 계산에서만 돼요'); return }
  sil.setTension(!!on); tenSync()
}
const pctTxt = (v) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(1)}%`)
function tenSync(msg = null) {
  const b = $('#tenBtn'), line = $('#tenLine'); if (!b || !line || !sil) return
  const on = !!sil.tensionOn, t = sil.tension || {}
  b.setAttribute('aria-pressed', String(on)); b.classList.toggle('on', on)
  const lim = sil.strainInfo?.limit ?? null
  let state = ''
  if (msg) state = msg
  else if (!on) state = ''
  else if (t.err) state = '텐션 보기를 준비하지 못했어요'
  else if (!t.ready) state = sil.simInfo?.done ? '텐션 보기 준비 중' : '정착이 끝나면 잡을 수 있어요'
  else if (t.grabbing && t.val != null) state = `잡은 곳 장력 ${pctTxt(t.val)} · 가장 센 곳 ${pctTxt(t.max)}${lim ? ` · 기준 ${pctTxt(lim)}` : ''}${t.capped ? ` · <b class="ten-cap">끈 거리 ${(t.maxPull / 10).toFixed(0)}cm 최대</b>` : ''}`   // D1 결정 7: 12cm 넘게 끌면 더 늘지 않고 알림
  else if (t.releasing) state = '놓았어요 · 원단 물성대로 돌아가는 중'
  else state = '옷을 잡고 끌어 보세요'
  line.innerHTML = `${on || state ? `<span class="ten-row">${on ? '<b class="ten-on">텐션 보기 켜짐</b>' : ''}${state ? `<span class="ten-st">${state}</span>` : ''}</span>` : ''}<span class="ten-hint">스페이스 바: 텐션 보기 켜기/끄기</span>`
  line.classList.toggle('on', on)
  tenHintFit()
}
// Q 12/15(12/15 아침 결정 5): 무대 위 '스페이스 바: 텐션 보기 켜기/끄기' 안내가 아바타 머리와 겹치면(1280 · 큰 몸, 1440×900에서도) 그때만 숨긴다.
//   같은 단축키가 왼쪽 열 '텐션 보기 · 스페이스 바' 버튼에 있어 정보는 남는다. 자리는 그대로(visibility) — 숨겨도 위 줄이 움직이지 않게. 카메라를 돌리면 다시 잰다(0.5초마다, 실루엣 화면에서만)
function tenHintFit() {
  const h = $('#tenLine .ten-hint'); if (!h || tab !== 'sil' || !sil) return
  const r = h.getBoundingClientRect(), top = sil.headTopPx
  if (!r.width || !top) { h.classList.remove('ten-hide'); return }
  h.classList.toggle('ten-hide', r.bottom + 8 > top.y && r.left < top.x + 80 && r.right > top.x - 80)
}
setInterval(() => { if (tab === 'sil') tenHintFit() }, 500)
const tenKeyIgnore = (t) => !!t?.closest?.('input, textarea, select, button, a[href], [contenteditable=""], [contenteditable="true"], [role="slider"], [role="radio"], [role="switch"], [role="button"], [role="tab"], [role="menuitem"], [role="option"]')
document.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' && e.key !== ' ') return
  if (tab !== 'sil' || !sil || e.ctrlKey || e.metaKey || e.altKey || tenKeyIgnore(e.target) || demo.running) return
  e.preventDefault()   // 화면 스크롤 막기(반복 키도)
  if (e.repeat) return
  tenSet(!sil.tensionOn)
})
// P3b 무대 테마 버튼(잉크/종이): 실루엣 화면만. 고르면 저장(localStorage lunarea.silStage) → 새로고침 뒤에도 유지. 처음 값은 silhouette.js가 정한다(주소 ?stage= > 저장값 > 잉크)
function stageSegSync() { const g = $('#stageSeg'), t = sil?.stageTheme; if (!g) return; g.hidden = !t; if (t) { $$('#stageSeg button').forEach((x) => x.classList.toggle('sel', x.dataset.v === t)); setSeg(g, t) } }
$('#stageSeg')?.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !sil?.stageTheme) return
  sil.setStageTheme(b.dataset.v); try { localStorage.setItem('lunarea.silStage', sil.stageTheme) } catch {}
  stageSegSync()
})
// P3c 조명(12/10): 도구 줄 '조명 초점' → 바로 위 작은 칸(프리셋 4개 + 메인 조명 방향). 고르면 3D에 바로, localStorage(lunarea.silLight)에 저장 → 새로고침 뒤에도 유지
// 작업실 3D에는 두지 않는다(실루엣만, silhouette.js가 저장값을 실루엣에서만 읽음). 값 · 이름은 app/studio.js STUDIO.presets 한 곳
let lightMod = null
import('/app/studio.js').then((m) => { lightMod = m; lightSync() }).catch(() => {})
const azText = (a) => (a === 0 ? '정면 0°' : `${a < 0 ? '왼쪽' : '오른쪽'} ${Math.abs(a)}°`)
function lightSync() {
  const g = $('#lightG'), L = sil?.light, S = lightMod?.STUDIO; if (!g) return
  g.hidden = !L || !S; if (!L || !S) { lightOpen(false); return }
  const list = $('#lightSeg')
  if (!list.children.length) list.innerHTML = S.order.map((k) => `<button type="button" class="row" role="radio" data-p="${k}"><span>${S.presets[k].label}</span><small>${S.presets[k].tip.split(' — ')[1]}</small></button>`).join('')
  $$('#lightSeg button').forEach((b) => { const on = b.dataset.p === L.preset; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1 })
  $('#lightName').textContent = S.presets[L.preset].label
  const r = $('#lightAz'); if (+r.value !== L.az) r.value = L.az
  $('#lightAzV').textContent = azText(L.az)
  const span = S.azRange[1] - S.azRange[0]
  $('#lightPop .lp-az .fill').style.width = ((L.az - S.azRange[0]) / span) * 100 + '%'
  $('#lightPop .lp-az .tick').style.left = `calc(${((S.presets[L.preset].az - S.azRange[0]) / span) * 100}% - 2px)`   // 눈금 = 그 프리셋의 기본 방향
}
function lightSave() { try { localStorage.setItem('lunarea.silLight', JSON.stringify(sil.light)) } catch {} }
function lightOpen(v) {
  const p = $('#lightPop'), b = $('#lightBtn'); if (!p || !b) return
  v = !!v && !$('#lightG').hidden; p.hidden = !v; b.setAttribute('aria-expanded', String(v)); b.classList.toggle('on', v)
  if (v) { lightSync(); const r = b.getBoundingClientRect(), w = p.offsetWidth; p.style.left = Math.round(Math.max(8, Math.min(innerWidth - w - 8, r.right - w))) + 'px'; p.style.bottom = Math.round(innerHeight - r.top + 8) + 'px' }
}
$('#lightBtn')?.addEventListener('click', () => lightOpen($('#lightPop').hidden))
$('#lightSeg')?.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || !sil?.light) return; sil.setLight({ preset: b.dataset.p }); lightSave(); lightSync() })
$('#lightSeg')?.addEventListener('keydown', (e) => {
  const k = { ArrowDown: 1, ArrowUp: -1, ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!k || !sil?.light || !lightMod) return
  e.preventDefault(); const o = lightMod.STUDIO.order, i = (o.indexOf(sil.light.preset) + k + o.length) % o.length
  sil.setLight({ preset: o[i] }); lightSave(); lightSync(); $(`#lightSeg [data-p="${o[i]}"]`)?.focus()
})
$('#lightAz')?.addEventListener('input', (e) => { if (!sil?.light) return; sil.setLight({ az: +e.target.value }); lightSync() })
$('#lightAz')?.addEventListener('change', () => { if (sil?.light) lightSave() })
document.addEventListener('lunarea:light', () => lightSync())   // API(검사 · 데모)로 바꿔도 도구 줄 이름 · 칸이 따라온다
document.addEventListener('pointerdown', (e) => { if (!$('#lightPop')?.hidden && !e.target.closest('#lightPop, #lightBtn')) lightOpen(false) })
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !$('#lightPop')?.hidden) { lightOpen(false); $('#lightBtn')?.focus() } })
// 봉제 시뮬레이션 진행률(유리 패널) + 보기 방식 토글
const NOTE = { fast: '단면에 여유만 더한 미리보기예요.', sim: '꿰매서 정착한 결과예요.' }
// P3c(12/10) 진행 표시 = 21st Run check(49008, @aadixc0de) 구조만: 머리 줄(상태 표시 + 'n단계 중 k단계') + 단계 줄(끝 = 체크 · 진행 중 = 도는 원 · 대기 = 점선 원).
// 값은 엔진이 보낸 실제 수치만(engine/sim/run.mjs gauge: 솔기 틈 mm · 99% 점 속도 mm/s · 시뮬 초). 100%·정착 표시는 엔진이 정착 판정(settled)을 낸 뒤에만.
// 판정 없이 끝난 경우(떨림이 남아 조기 종료 · 30초 시간 끝)는 '정착 판정 못 함'으로 따로 보인다(예전에는 '정착 n초 100%'로 보였다). 색은 글자색 단계만(빨강 안 씀)
const RC = { queued: '<circle cx="12" cy="12" r="9" stroke-dasharray="1.6 3.1"/>', running: '<circle class="rc-arc" cx="12" cy="12" r="9" stroke-dasharray="17 57"/>',
  done: '<path d="M4.5 12.6L9.6 17.4L19.5 6.8"/>', stalled: '<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>' }
const rcMark = (el, s) => { if (el.dataset.s === s) return; el.dataset.s = s; el.innerHTML = RC[s] }
const n1 = (v) => (v == null || !Number.isFinite(v) ? '—' : v >= 10 ? v.toFixed(1) : v.toFixed(2).replace(/0$/, ''))
const sec1 = (v) => (v == null || !Number.isFinite(v) ? '—' : `${v.toFixed(1)}초`)
function simProgBuild(box) {
  if (box.dataset.rc) return
  box.dataset.rc = '1'
  box.innerHTML = `<div class="rc-head"><svg class="rc rc-lg" viewBox="0 0 24 24" aria-hidden="true"></svg><span class="rc-ttl" id="simProgT"></span><span class="rc-cnt"></span></div>`
    + `<ol class="rc-steps" id="simProgBar" role="progressbar" aria-label="봉제·정착 진행" aria-valuemin="0" aria-valuemax="100">${[['place', '배치'], ['sew', '봉제'], ['settle', '정착'], ['pose', '포즈']].map(([k, n]) => `<li data-k="${k}"${k === 'pose' ? ' hidden' : ''}><svg class="rc" viewBox="0 0 24 24" aria-hidden="true"></svg><span class="rc-n">${n}</span><span class="rc-m"></span><span class="rc-v"></span></li>`).join('')}</ol>`
}
function simUi(ev) {
  const box = $('#simProg'); if (!box) return
  simProgBuild(box)
  // 로딩 규칙(controls 1-4 · G7): 시작 뒤 1초가 지나야 띄운다(빨리 끝나면 깜빡임 없음). 끝난 결과는 그대로 남긴다
  if (!simUi.t0 && (ev.phase === 'place' || ev.phase === 'sew' || ev.phase === 'settle') && !ev.done) { simUi.t0 = performance.now(); setTimeout(() => sil && simUi(sil.simInfo), (window.__indicatorDelay ?? MOTION.dur.indicatorDelay) + 20) }
  if (ev.done || ev.phase === 'done' || ev.phase === 'idle' || ev.phase === 'failed') simUi.t0 = 0
  const early = simUi.t0 && performance.now() - simUi.t0 < (window.__indicatorDelay ?? MOTION.dur.indicatorDelay)
  box.hidden = sil?.mode !== 'sim' || ev.phase === 'idle' || !!early
  const t = $('#simProgT'), bar = $('#simProgBar'), head = box.querySelector('.rc-head .rc'), cnt = box.querySelector('.rc-cnt'), rows = [...bar.children]
  const g = ev.gauge || {}, done = !!ev.done || ev.phase === 'done', failed = ev.phase === 'failed'
  const lowering = ev.phase === 'lower', poseOn = !!(sil?.pose && sil.pose !== 'base')   // N3: 포즈 = 35° 정착 뒤 팔 옮기기 · 다시 정착(워커 phase 'lower' · 캐시 재생 arm)
  const settled = done && (ev.settled ?? g.settled) === true
  box.classList.toggle('done', done); box.dataset.state = failed ? 'failed' : settled ? 'settled' : done ? 'stalled' : g.cached ? 'cached' : 'running'
  const ph = done || failed || lowering ? 'settle' : ev.phase === 'sew' || ev.phase === 'settle' ? ev.phase : 'place', cur = ['place', 'sew', 'settle'].indexOf(ph)
  const pct = Math.round(Math.min(settled ? 1 : 0.99, ev.progress || 0) * 100)   // 단계 안 진행률(엔진 run.progress). 100은 정착 판정 뒤에만
  const row = (i, s, v, m) => { const r = rows[i]; rcMark(r.firstChild, s); r.dataset.s = s; r.querySelector('.rc-v').textContent = v; r.querySelector('.rc-m').textContent = m }
  const pts = ev.stats?.points
  const placeM = pts ? `점 ${pts.toLocaleString('en-US')}개` : ''
  const sewSec = g.sewSec ?? ev.sewSec, setSec = ev.settleSec ?? g.settleSec
  if (g.cached && g.replay && !done) {   // P4b 7 입히기 재생: 미리 기록한 실제 궤적을 재생 중. 시간은 기록의 시뮬 초(실제 값), 단계는 기록의 단계
    const st = g.stage, falling = st === 'settle' && (g.ramp ?? 1) < 1
    row(0, 'done', '', placeM)
    row(1, st === 'sew' ? 'running' : st === 'settle' ? 'done' : 'queued', st === 'sew' ? `${sec1(g.simT)} / ${sec1(g.sewEnd)}` : st === 'settle' ? sec1(g.sewEnd) : '', st === 'sew' ? '솔기를 꿰매는 중' : '')
    row(2, st === 'settle' ? 'running' : 'queued', st === 'settle' ? `${sec1(g.stageSec)}` : '', falling ? `떨어지는 중 · 중력 ${Math.round((g.ramp ?? 0) * 100)}%` : st === 'settle' ? '흔들림이 잦아드는 중' : '')
    t.textContent = '입히기 재생 · 실제 시뮬 궤적'
    cnt.textContent = `시뮬 ${sec1(g.simT)} / ${sec1(g.simEnd)} · ${st === 'place' ? '배치' : st === 'sew' ? '봉제' : falling ? '떨어짐' : '정착'}`
  } else if (g.cached) {   // 미리 계산한 결과: 다시 계산하지 않는다 → 저장된 실제 값만, 진행률 없음
    row(0, 'done', '', placeM)
    row(1, 'done', sec1(sewSec), g.seamMax != null ? `솔기 틈 ${n1(g.seamMax)}mm` : '')
    row(2, done ? (settled ? 'done' : 'stalled') : 'running', done ? sec1(setSec) : '', g.speed99 != null ? `속도 ${n1(g.speed99)}mm/s` : '')
    t.textContent = done ? (settled ? '정착 판정 통과' : '정착 판정 못 함') : '저장된 결과 재생'
    cnt.textContent = done ? `봉제 ${sec1(sewSec)} · 정착 ${sec1(setSec)} · 저장값` : '다시 계산하지 않음'
  } else {
    row(0, cur > 0 || done ? 'done' : 'running', '', cur > 0 || done ? placeM : '메쉬 만드는 중')
    if (cur < 1) row(1, 'queued', '', `솔기 틈 ${n1(g.seamTol ?? 1.5)}mm 이하까지`)
    else if (cur === 1) row(1, 'running', `${pct}%`, g.seamMax != null && g.seamMax <= g.seamTol ? `솔기 틈 ${n1(g.seamMax)}mm · 유지 ${n1(g.stageSec)}/${n1(g.sewMinSec)}초` : `솔기 틈 ${n1(g.seamMax)} → ${n1(g.seamTol)}mm · ${sec1(g.stageSec)}`)   // 틈이 기준 아래면 최소 봉제 시간(램프 + 유지)을 기다리는 중
    else row(1, 'done', sec1(sewSec), g.seamMax != null ? `솔기 틈 ${n1(g.seamMax)}mm` : '')   // 봉제가 끝난 순간의 솔기 최대 틈
    const sp = g.speed99
    if (cur < 2) row(2, 'queued', '', `속도 ${n1(g.calmSpeed ?? 1)}mm/s 아래 ${n1(g.calmNeed ?? 1)}초`)
    else if (failed) row(2, 'stalled', '', '계산이 멈췄어요')
    else if (lowering) row(2, g.settled ? 'done' : 'stalled', sec1(g.settleSec), `팔 35° · 판정 통과`)
    else if (!done) row(2, 'running', `${pct}%`, (g.ramp ?? 0) < 1 ? `중력 켜는 중 · ${sec1(g.stageSec)}` : sp != null && sp < (g.calmSpeed ?? 1) ? `속도 ${n1(sp)}mm/s · 유지 ${n1(g.calm ?? 0)}/${n1(g.calmNeed ?? 1)}초` : `속도 ${n1(sp)} → ${n1(g.calmSpeed ?? 1)}mm/s 아래로`)
    else row(2, settled ? 'done' : 'stalled', sec1(setSec), settled ? `속도 ${n1(sp)}mm/s · 판정 통과` : `속도 ${n1(sp)}mm/s · ${ev.stalled || g.stalled ? '더 줄지 않아 멈춤' : '30초 안에 못 멈춤'}`)
    t.textContent = failed ? '시뮬레이션이 멈췄어요' : done ? (settled ? '정착 판정 통과' : '정착 판정 못 함') : '봉제 시뮬레이션'
    cnt.textContent = failed ? '빠른 실루엣으로 보여드려요' : done ? `봉제 ${sec1(sewSec)} · 정착 ${sec1(setSec)} · ${n1(g.speed99)}mm/s${settled ? '' : ev.stalled || g.stalled ? ' 떨림 남음' : ' 30초 끝'}` : `3단계 중 ${cur + 1}단계 · ${['배치', '봉제', '정착'][cur]}`   // 정착 뒤 한 줄로 접힐 때의 요약(단계 목록은 CSS .done에서 숨김)
  }
  // N3 포즈 줄: 기본이 아닐 때만. 값 = 실제 판정(워커가 끝에 잰 값 · 캐시에 저장된 값): 다시 정착 초 · 관통 점 · 천 교차(35° 정착 대비)
  const prow = rows[3]; prow.hidden = !poseOn
  let poseBad = false
  if (poseOn) {
    const pj = ev.rewind ? null : ev.pose || g.pose, a = ev.arm, deg = ev.rewind ? sil?.poseAvail?.[sil.pose]?.deg : pj?.deg ?? a?.to ?? sil?.poseAvail?.[sil.pose]?.deg
    if (ev.bgWait) { const w = ev.bgWait, k = ['place', 'sew', 'settle', 'lower'].indexOf(w.phase) + 1; row(3, 'running', w.pct != null ? `${w.pct}%` : w.armDeg != null ? `${Math.round(w.armDeg)}°` : '', w.state === 'queued' ? '앞 포즈 계산 뒤 시작' : `${w.stage} · 배경 계산`); t.textContent = `${POSE_NAME[sil.pose]} · 미리 계산 중`; cnt.textContent = `${k > 0 ? `4단계 중 ${k}단계 · ` : ''}${sec1(w.sec)} · 준비되면 바로 바뀜` }   // E2(12/12): 비표준 패턴 배경 계산을 기다리는 중(21st Background Run 45527 구조: 상태 · k/n단계 · 경과 초). 보이는 천은 35° 정착 그대로
    else if (ev.rewind) { row(3, 'running', a ? `${Math.round(a.deg)}°` : '', '팔을 35°로 되돌리는 중 · 저장된 궤적'); t.textContent = `${POSE_NAME[sil.pose]} · 자세 바꾸는 중`; cnt.textContent = `팔 ${a ? Math.round(a.deg) : '—'}° → 35° → ${deg}°` }
    else if (done && pj) { poseBad = !(pj.settled && !pj.pen && !(pj.cross > (pj.cross35 ?? 0))); row(3, poseBad ? 'stalled' : 'done', sec1(pj.lowerSec), `팔 ${deg}° · 관통 ${pj.pen ?? '—'} · 천 교차 ${pj.cross ?? '—'}${poseBad ? ' · 판정 못 넘음' : ''}`) }
    else if (lowering || (a && !done)) row(3, 'running', a ? `${Math.round(a.deg)}°` : '', `팔 35° → ${deg}° · 다시 정착`)
    else row(3, done ? 'stalled' : 'queued', '', `팔 35° → ${deg}°`)
    if (ev.rewind || ev.bgWait) {}
    else if (lowering || (g.cached && a && !done)) { t.textContent = `${POSE_NAME[sil.pose]} · 팔 옮기는 중`; cnt.textContent = `팔 ${a ? Math.round(a.deg) : '—'}° → ${deg}°${g.cached ? ' · 저장된 실제 시뮬' : ''}` }
    else if (done) { t.textContent = settled && !poseBad ? `${POSE_NAME[sil.pose]} · 판정 통과` : `${POSE_NAME[sil.pose]} · 판정 못 넘음`; cnt.textContent = pj ? `팔 ${deg}° · 다시 정착 ${sec1(pj.lowerSec)} · 관통 ${pj.pen ?? '—'} · 교차 ${pj.cross ?? '—'}${g.bg ? ' · 계산값' : g.cached ? ' · 저장값' : ''}` : cnt.textContent }
    else if (!g.cached) cnt.textContent = `4단계 중 ${cur + 1}단계 · ${['배치', '봉제', '정착'][cur]}`
  }
  rcMark(head, failed || (done && (!settled || poseBad)) ? 'stalled' : done ? 'done' : 'running')
  if (ev.started || ev.finished) poseSync()   // N3: 몸 · 패턴이 바뀌면 그 옷 · 몸에서 고를 수 있는 포즈가 달라진다
  const all = settled ? 100 : g.cached ? null : Math.min(99, Math.round(((cur + (cur === 0 ? 0 : (ev.progress || 0))) / 3) * 100))
  if (all == null) bar.removeAttribute('aria-valuenow'); else bar.setAttribute('aria-valuenow', String(all))
  bar.setAttribute('aria-valuetext', `${t.textContent}, ${cnt.textContent}`)
  bar.dataset.phase = failed ? 'failed' : done ? 'done' : ph
  silCredit()
  if (ev.started && !sil?.fabricCmp && $('#fabCmp [data-fab].sel') && $('#fabCmp [data-fab].sel').dataset.fab !== view?.garment?.fabric?.presetId) renderFab()   // 새 기본 재생(치수·몸·모드 바뀜) → 칩을 지금 원단으로
  if (ev.finished && !sil?.fabricCmp) simDone(sil?.simInfo?.doneMsg && { ...sil.simInfo.doneMsg, pose: sil.simInfo.pose ?? null })   // E1(12/12): 포즈 판정(팔만 옮김 · 포즈별 계산 설정)도 성적서로 · 화면 2: 끝난 3D 봉제 결과 → 검증 화면의 toile 판정 입력
  if (ev.finished) setTimeout(() => view?.bodies?.forEach((b) => sil?.prewarm(b)), 300) // 정착이 끝난 뒤 남·여 전환이 바로 되게
}
// 실루엣 크레딧 줄(v5 3-2): CUT 01 FRONT — M 188 — 170 G/M² — SETTLED 2.5 S. 모르는 값은 그 칸을 뺀다
const CUTS = { front: '정면', side: '옆', back: '뒤', quarter: '3/4', close: '가까이' }   // r4 A3: 카메라 세그먼트와 같은 한국어
let silView = 'front'
function silCredit() {
  const box = $('#silCredit'); if (!box || !view || view.empty) return
  const b = bodyOf(), f = view.garment?.fabric, fc = sil?.fabricCmp, gsm = (fc && fabrics.find((x) => x.id === fc)?.gsm) || (f?.gsm ?? fabrics.find((x) => x.id === f?.presetId)?.gsm), i = sil?.simInfo   // 원단 비교 재생 중이면 그 원단 무게
  // r3 1-5: 화면의 캡션은 이 한 줄(PLATE 05 …). 정착 상태는 진행 막대 옆(#simProg)에만 한국어로
  fitLine(box, [`PLATE 05 — ${isShirtView() ? 'DRESS SHIRT' : 'KNIT T-SHIRT'}, ${CUTS[silView]}`, b ? String(b.short).split(' · ')[0] : '', gsm ? `${gsm} g/㎡` : ''])
}
$('#modes')?.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b || !sil) return
  if (b.dataset.m !== 'sim' && sil.tensionOn) tenSet(false)   // P4b 8: 빠른 실루엣에는 잡을 천(시뮬)이 없다
  sil.setMode(b.dataset.m)
  $$('#modes button').forEach((x) => x.classList.toggle('sel', x === b)); setSeg($('#modes'), b.dataset.m)
  $('#note3d').textContent = NOTE[b.dataset.m]
  simUi(sil.simInfo); renderFab()
})
function fullInput(m, over = {}) {
  const c = (mm) => +(mm / 10).toFixed(2)
  return { chestHalfCm: c(m.chestHalf), lengthCm: c(m.length), shoulderCm: c(m.shoulder), hemHalfCm: c(m.hemHalf), bicepsHalfCm: c(m.bicepsHalf), sleeveLengthCm: c(m.sleeveLength),
    sleeveOpeningHalfCm: c(m.sleeveOpeningHalf), neckWidthCm: c(m.neckWidth), frontNeckDepthCm: c(m.frontNeckDepth), backNeckDepthCm: c(m.backNeckDepth), neckbandHeightCm: c(m.neckbandHeight), armholeDepthCm: c(m.armholeDepth),
    ...(m.waistHalf != null ? { waistHalfCm: c(m.waistHalf), waistPosCm: c(m.waistPos) } : {}), ...(m.shoulderSlope != null ? { shoulderSlopeDeg: m.shoulderSlope } : {}), ...(m.hemCurve != null ? { hemCurveCm: c(m.hemCurve) } : {}),   // PC1 12/13 사진 카피로 생긴 선택 입력(허리 점 · 어깨 경사 · 둥근 밑단)을 직접 조정에서도 지킨다(없으면 키 없음 = 예전 그대로)
    ...over }
}
// 셔츠: 지금 버전의 입력(cm) 위에 슬라이더 값만 덮는다(말한 부위만 바뀌게 — 엔진 shirtToInput과 같은 원칙)
function shirtFullInput(over = {}) { const i = { ...(view.input || {}) }; delete i.sleeveFromCbCm; return { ...i, ...over } }
const silSnap = () => ({ ...sl.vals }), silRestore = (v) => { sl.vals = { ...v }; labels(); schedulePreview() }
function buildSliders() {
  const box = $('#sliders'); box.innerHTML = ''
  const m = view.garment.measured, oldBase = JSON.stringify(sl.base)
  sl.base = {}; sl.vals = {}
  for (const [k, name, lo, hi] of SL()) {
    sl.base[k] = +(m[k] / 10).toFixed(1); sl.vals[k] = sl.base[k]
    const row = el('div', { class: 'gs', 'data-k': k }, `<i class="fill"></i><i class="tick"></i><i class="dif"></i><label class="nm" for="ss-${k}">${name}</label><span class="val"><em id="sd-${k}"></em><span id="sv-${k}"></span></span><input type="range" id="ss-${k}" min="${lo}" max="${hi}" step="0.5" aria-label="${name}">`)
    box.appendChild(row)
    const inp = row.querySelector('input'); inp.value = sl.vals[k]
    // 12/14 U2: 끌기 한 번(놓을 때) · 화살표 연타(500ms 묶음) = 되돌리기 한 칸
    inp.addEventListener('pointerdown', () => { silPtr = true; locBegin('sil', silSnap, silRestore) })
    inp.oninput = () => { locBegin('sil', silSnap, silRestore); sl.vals[k] = +inp.value; sl.dirty = true; labels(); schedulePreview(); if (!silPtr) locSoon() }
  }
  if (JSON.stringify(sl.base) !== oldBase) locClear('sil')   // 기준(지금 버전 치수)이 바뀌면 지난 미리보기 칸은 의미가 없다
  sl.dirty = false; labels()
}
let silPtr = false
addEventListener('pointerup', () => { if (silPtr) { silPtr = false; if (loc.open?.ctx === 'sil') locEnd() } }, true)
addEventListener('pointercancel', () => { if (silPtr) { silPtr = false; if (loc.open?.ctx === 'sil') locEnd() } }, true)
function labels() {
  let any = false
  const blk = view?.block?.measured
  for (const [k, , lo, hi] of SL()) {
    const d = sl.vals[k] - sl.base[k]
    const row = $(`.gs[data-k="${k}"]`)
    $('#sv-' + k).textContent = sl.vals[k].toFixed(1)
    $('#sd-' + k).textContent = Math.abs(d) > 0.04 ? `${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}` : ''
    if (Math.abs(d) > 0.04) any = true
    const r = $('#ss-' + k); if (+r.value !== sl.vals[k]) r.value = sl.vals[k]
    const pct = (x) => Math.max(0, Math.min(100, ((x - lo) / (hi - lo)) * 100))
    const cur = pct(sl.vals[k])
    row.querySelector('.fill').style.width = cur + '%'
    const t = row.querySelector('.tick'), df = row.querySelector('.dif')
    if (blk) {
      const o = pct(blk[k] / 10); t.style.left = `calc(${o}% - 1px)`; t.hidden = false
      const differs = Math.abs(sl.vals[k] - blk[k] / 10) > 0.04
      df.hidden = !differs
      df.style.left = Math.min(o, cur) + '%'; df.style.width = Math.abs(cur - o) + '%'
    } else { t.hidden = true; df.hidden = true }
  }
  const was = sl.dirty
  sl.dirty = any
  if (any && !was) guide.say(lines.sil.preview)
  updateNext()
}
let pvTimer = 0, pvSeq = 0
function schedulePreview() {
  clearTimeout(pvTimer)
  pvTimer = setTimeout(async () => {
    const seq = ++pvSeq
    const over = {}; for (const [k] of SL()) over[KM(k)] = +sl.vals[k].toFixed(2)
    const shirt = isShirtView()
    const r = await post('/api/preview', shirt ? { item: 'shirt', input: shirtFullInput(over), options: view.options } : { input: fullInput(view.garment.measured, over) })
    if (seq !== pvSeq || !r.ok) return
    sil?.update({ garment: r.garment, origin: view.origin || view.garment, body: bodyOf() }, { animate: false })
    silCards(r.cards)
  }, 50)
}
// 12/11 D2 결정 9: 작업대 패턴이 고른 사이즈(input.sizeLabel, M 아님)면 몸도 그 사이즈 체형(KS 걸음, 검증 몸과 같은 규칙 — engine/draft/index.mjs verifyBody). M·표시 없음은 예전 몸 그대로(같은 객체)
const sizedBodies = new Map()
const bodyOf = () => { const b = view.bodies.find((x) => x.id === (view.bodyId || 'designer-m')), s = view.input?.sizeLabel; if (!b || !s || s === 'M' || !SIZE_ORDER.includes(s) || !sizedBody) return b; const k = b.id + '|' + s; if (!sizedBodies.has(k)) sizedBodies.set(k, { ...sizedBody(b, s), short: b.short }); return sizedBodies.get(k) }
// 실루엣 왼쪽의 숫자 타일 1개: 가슴 여유(원형과 가장 먼저 비교되는 값)
function silCards(cards) {
  const c = cards.find((x) => x.key === 'chestEase') || cards[0]
  if (!c) { $('#silTile').innerHTML = ''; return }
  const b = bodyOf()
  $('#silTile').innerHTML = `<div class="ntile wide card"><div class="no"><span class="dot ${c.changed ? '' : 'same'}">${c.id}</span><span>${esc(c.title)}</span></div><div class="big">${c.key === 'chestEase' ? sg(c.current) : cm(c.current)}<small>cm</small></div><div class="v">${esc(b ? String(b.short).split(' · ')[0] : '')} 기준</div></div>`
}
// 셔츠 실루엣(3D 준비 중): 무대 대신 테크 플랫 도판 + 왼쪽 상태 블록. 3D A단계(docs/shirt-v1.md 8-3)가 들어오면 이 분기를 지운다
function drawSilFlat(m) {
  const host = $('#silFlat'); if (!host) return
  const o = view.options || {}
  host.innerHTML = shirtFlatSvg(m, { view: 'both', backStyle: o.backStyle, cuffStyle: o.cuffStyle, hemStyle: o.hemStyle, pad: 40 })
}
function renderSilShirt() {
  // 12/5 판정 7: 여 셔츠 B(깃 3.2cm, fits.mjs WOMEN_COLLAR 켜짐)가 다시 보인다. 12/4에는 여 몸에서 B 줄을 숨기고 A로 돌렸다
  const st = sil?.simStage || 'A'
  // 셔츠 3D A단계(12/2): 3D가 무대에 뜨므로 왼쪽은 단계 목록만(몸·시점·보기 방식 블록이 아래에 이어진다). 단계 문구는 PLATE 05 캡션에도
  $('#silShirt').innerHTML = `<h3>3D 시뮬레이션</h3>
    <ol class="sstages">
      <li class="${st === 'A' ? 'now' : ''}" data-stage="A" role="button" tabindex="0" aria-pressed="${st === 'A'}"><em class="t-meta">A</em><span><b>스탠드까지</b><small>앞판 한 장 · 요크 · 뒤판 · ${view?.garment?.sim?.cuffSeparate ? '소매 + 커프(따로)' : '소매(커프 합침)'} + 스탠드</small></span></li>
      <li class="${st === 'B' ? 'now' : ''}" data-stage="B" role="button" tabindex="0" aria-pressed="${st === 'B'}"><em class="t-meta">B</em><span><b>깃 · 커프</b><small>깃을 스탠드 위에 접어 정착</small></span></li>
    </ol>`
  $('#silShirt').querySelectorAll('[data-stage]').forEach((li) => {
    const go = () => { if (!sil || sil.simStage === li.dataset.stage) return; sil.setSimStage(li.dataset.stage); renderSilShirt() }
    const cap = document.querySelector('.sw-cap'); if (cap) cap.textContent = st === 'B' ? '셔츠 시뮬 B단계: 깃·커프까지' : view?.garment?.sim?.note || '셔츠 시뮬 A단계: 칼라 깃 없이 스탠드까지'
    li.onclick = go; li.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go() } }
  })
}
function renderSil() {
  if (!view || view.empty) return
  if (sl.item !== itemKey()) { sl.built = false; sl.dirty = false; sl.item = itemKey() }
  if (!sl.built || !sl.dirty) { buildSliders(); sl.built = true }
  silCards(view.cards)
  silCredit()
  if (isShirtView()) renderSilShirt()
  if (!sil) return
  sil.update({ garment: view.garment, origin: view.origin, body: bodyOf() })
  sil.showBody(ui.body); sil.showOrigin(ui.origin)
  renderFab()
}
// F 원단 비교 칩(12/5 판정 9 (a) "그대로 + 원단 이름·수치 표시"): 표준 티 · 남여 표준 몸일 때만(sim-cache-f에 4종이 다 있을 때, app/silhouette.js fabricChoices). 누르면 미리 계산한 정착 결과를 재생만 한다(계산 없음).
// 기본 선택 = 지금 원단. 1분 체험은 칩을 누르지 않는다. 비교 결과는 팔 35°(캐시 그대로) — 25°로 내려가 있던 팔은 sim-view rewindArm이 35°로 되감은 뒤 바꾼다
const FAB_SHORT = { 'ray-sj-160': '레이온', 'cot-sj-170': '표준 면', 'cot-sj-220': '헤비 면', 'cot-sj-270': '슈퍼 헤비 면' }   // 칩 글자. 전체 이름은 sim-cache-f/index.json fabrics.name(툴팁)
const FAB_STD = 'cot-sj-170'   // 비교 기준(표준 레귤러 크루넥 M 원단, memory 11/20)
// 표준 대비 형상 차 RMS(mm): 캐시·index.json에 없는 값이라 상수. 출처 test/out/fabric-f-1205/table.json rmsVsStdMm(docs/build-1126-log.md "F 원단 비교 캐시 (12/5 밤)")
const FAB_RMS = { 'designer-m': { 'ray-sj-160': 5.12, 'cot-sj-220': 3.07, 'cot-sj-270': 2.73 }, 'designer-f': { 'ray-sj-160': 4.95, 'cot-sj-220': 2.55, 'cot-sj-270': 7.9 } }
const FAB_NOTE = '몸에 맞는 티라 원단을 바꿔도 기장 차이는 3mm 안쪽이에요.'   // 로그: 기장 차 ≤2.5mm · 밑단 퍼짐 차 ≤1mm
const sgnMm = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(1)
let fabSeq = 0
async function renderFab() {
  const box = (() => { let b = $('#fabCmp'); if (!b) { b = el('section', { class: 'fabcmp', id: 'fabCmp', 'aria-label': '원단 비교', hidden: '' }); $('#silTile')?.after(b) } return b })()
  const n = ++fabSeq, ch = tab === 'sil' && view && !view.empty && !isShirtView() ? await sil?.fabricChoices?.() : null
  if (n !== fabSeq) return
  if (!ch) { box.hidden = true; box.innerHTML = ''; return }
  const std = ch.list.find((f) => f.id === FAB_STD), sel = ch.list.find((f) => f.id === ch.sel)
  let num = '이 원단이 비교 기준이에요.'
  if (sel.id !== FAB_STD && std) {
    const [a, b] = await Promise.all([sil.fabricDrape(sel.file), sil.fabricDrape(std.file)]); if (n !== fabSeq) return
    const len = a?.hangLen != null && b?.hangLen != null ? `기장 ${sgnMm(a.hangLen - b.hangLen)}mm` : '', rms = FAB_RMS[ch.body]?.[sel.id]
    num = [len && `<span style="white-space:nowrap">표준 대비 ${len}</span>`, rms != null ? `<span style="white-space:nowrap">형상 차 RMS ${rms.toFixed(1)}mm</span>` : ''].filter(Boolean).join(' · ') || '표준 대비'   // 1440에서 "형상 차 / RMS" 끊김 방지(12/5 메인 판정)
  }
  box.hidden = false
  box.innerHTML = `<h3>원단 비교<small>비교는 팔 35°</small></h3>
    <div class="fabseg" role="radiogroup" aria-label="원단">${ch.list.map((f) => `<button type="button" role="radio" class="${f.id === sel.id ? 'sel' : ''}" aria-checked="${f.id === sel.id}" tabindex="${f.id === sel.id ? 0 : -1}" data-fab="${f.id}" data-tip="${esc(f.name)}"><span>${esc(FAB_SHORT[f.id] || f.name)}</span><small class="t-data">${f.gsm} g/㎡</small></button>`).join('')}</div>
    <p class="fab-num t-data">${num}</p>
    <p class="fab-note">${FAB_NOTE}</p>
    <button type="button" class="tlink fab-near" id="fabNear" data-tip="원단 결 · 광택은 가까이에서 잘 보여요(카메라 가까이 ↔ 정면)">${silView === 'close' ? '← 전신으로' : '결 가까이 보기 →'}</button>`
  box.querySelector('#fabNear').onclick = () => $(`#views button[data-v="${silView === 'close' ? 'front' : 'close'}"]`)?.click()   // P3b: 칩별 결 차이는 전신 거리에서 광택 · 명암으로만 보인다 → 가까이 보기를 칩 바로 아래에서 한 번에
  const bs = [...box.querySelectorAll('[data-fab]')]
  bs.forEach((b, k) => {
    b.onclick = async () => { if (!sil || b.classList.contains('sel')) return; bs.forEach((x) => { const on = x === b; x.classList.toggle('sel', on); x.setAttribute('aria-checked', String(on)); x.tabIndex = on ? 0 : -1 }); await sil.setFabric(b.dataset.fab); await renderFab(); silCredit(); box.querySelector(`[data-fab="${b.dataset.fab}"]`)?.focus() }
    b.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); bs[(k + d + bs.length) % bs.length].click() }
  })
}
for (const [id, key, fn] of [['tgOrigin', 'origin', 'showOrigin'], ['tgBody', 'body', 'showBody']]) {
  $('#' + id).addEventListener('click', (e) => { const b = e.currentTarget; ui[key] = !ui[key]; setSwitch(b, ui[key]); sil?.[fn](ui[key]) })
}
$('#views').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; sil?.setView(b.dataset.v); silView = b.dataset.v; $('#screen-sil').dataset.cam = silView; silCredit(); $$('#views button').forEach((x) => x.classList.toggle('sel', x === b)); setSeg($('#views'), b.dataset.v); const fn = $('#fabNear'); if (fn) fn.textContent = silView === 'close' ? '← 전신으로' : '결 가까이 보기 →' })
setSeg($('#views'), 'front'); setSeg($('#modes'), 'sim'); arrowNav($('#views')); arrowNav($('#modes')); arrowNav($('#stageSeg'))
async function applySliders() {
  const over = {}, parts = []
  for (const [k, name] of SL()) { const d = sl.vals[k] - sl.base[k]; if (Math.abs(d) > 0.04) { over[KM(k)] = +sl.vals[k].toFixed(2); parts.push(`${name} ${d > 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}`) } }
  guide.say(lines.thinking.modify, { state: 'thinking' })
  const r = await post('/api/apply', { input: isShirtView() ? shirtFullInput(over) : fullInput(view.garment.measured, over), label: '직접 조정: ' + parts.join(', ') })
  if (!r.ok) { askBack(r); return }
  sl.dirty = false; sl.built = false; locClear('sil')   // 12/14 U2: 적용 = 버전 하나 → 이제 ⌘Z는 서버 이력
  await load(); guide.say(lines.done.apply, { state: 'done' })
}
function cancelSliders() { locClear('sil'); sl.built = false; sl.dirty = false; renderSil(); guide.say(isShirtView() ? lines.shirt.sil : lines.enter.sil); updateNext() }

// ---------- 아카이브 ----------
const when = (ts) => { const d = new Date(ts), p = (n) => String(n).padStart(2, '0'); return `${d.getMonth() + 1}.${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}` }
const verCache = new Map()
// 버전별 실측 + 검증 요약: 읽기 전용 /api/state?v=N에서 받는다. 실패하면 썸네일 좌표에서 되짚는 옛 방식(measuredFromThumb)으로 폴백(검증 없음)
function verOf(x) {
  const key = `${x.v}:${x.ts}`
  if (!verCache.has(key)) {
    verCache.set(key, fetch(`/api/state?v=${x.v}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))).then((j) => ({ m: j.garment.measured, sum: j.garment.verification?.summary || null }))
      .catch(() => fetch(`/api/thumb/${x.v}.svg?${x.ts}`).then((r) => r.text()).then((t) => ({ m: measuredFromThumb(t), sum: null }))))
  }
  return verCache.get(key)
}
const measuredOf = (x) => verOf(x).then((r) => r.m)
let arSeq = 0, arCur = null
// 셔츠 버전(measured에 칼라가 있음): 비교 도식은 셔츠 플랫, 바뀐 치수는 셔츠 키로
const isShirtM = (m) => m?.collar != null
const SHIRT_CMP = [['collar', '칼라'], ['chestHalf', '가슴단면'], ['waistHalf', '허리단면'], ['hemHalf', '밑단단면'], ['length', '총장'], ['shoulder', '어깨너비'], ['sleeveLength', '소매길이'], ['bicepsHalf', '소매통'], ['cuff', '커프'], ['yokeDepth', '요크']]
/** 두 버전 사이 바뀐 치수(같은 품목일 때만) */
function changesOf(cmM, pvM) {
  const ch = []
  if (!cmM || !pvM || isShirtM(cmM) !== isShirtM(pvM)) return ch
  if (isShirtM(cmM)) SHIRT_CMP.forEach(([key, label]) => { if (cmM[key] != null && pvM[key] != null && Math.abs(cmM[key] - pvM[key]) > 0.5) ch.push({ key, label, from: pvM[key], to: cmM[key], d: cmM[key] - pvM[key] }) })
  else CMP_KEYS.forEach(([key, label, group]) => { if (Math.abs(cmM[key] - pvM[key]) > 0.5) ch.push({ key, label, group, from: pvM[key], to: cmM[key], d: cmM[key] - pvM[key] }) })
  ch.forEach((c, i) => (c.no = i + 1))
  return ch
}
// 아카이브(v6 3-5): 0NN ARCHIVE + 표(버전 이름 | 변경 | 검증 | 시각). hover = 왼쪽에서 그어지는 밑줄 + 화면 가운데 떠오르는 미니 도식, 클릭 = 반전 선택 → 아래 비교 도식
function renderArchive() {
  const T = $('#arTable'), C = $('#arCenter')
  if (!view || view.empty) { $('#arTitle .ar-no').textContent = '000'; T.innerHTML = ''; C.innerHTML = '<p class="emptynote">아직 만든 버전이 없어요.</p>'; return }
  const vs = view.state.versions
  // r4 B6: 비교는 `지금 버전 ↔ 고른 버전` 한 쌍. 새 버전이 생겼거나 처음 열면 지금 버전의 바로 앞(부모)을 골라 열자마자 비교가 보이게 한다(부모가 없으면 지금 버전)
  if (arSel == null || arSel >= vs.length || arCur !== view.state.current) {
    arCur = view.state.current
    const cx = vs.find((x) => x.v === arCur), pk = cx?.parent ? vs.findIndex((x) => x.v === cx.parent) : -1
    arSel = pk >= 0 ? pk : Math.max(0, vs.findIndex((x) => x.v === arCur))
  }
  setArSel(arSel)
}
async function setArSel(n) {
  arSel = n
  const seq = ++arSeq
  const vs = view.state.versions, x = vs[n], cur = view.state.current
  // r4 B6: 비교 쌍 = 고른 버전(점선) → 지금 버전(실선). 지금 버전을 고르면 비교 없이 지금 버전만
  const now = vs.find((v) => v.v === cur) || x, pair = x.v !== now.v
  $('#arTitle .ar-no').textContent = String(vs.length).padStart(3, '0')
  const T = $('#arTable')
  T.innerHTML = `<div class="ar-row ar-h" role="row"><span>버전</span><span>변경</span><span class="r">검증</span><span class="r">시각</span></div>`
  // 최신 버전이 위로
  vs.map((y, k) => [y, k]).reverse().forEach(([y, k]) => {
    const tag = y.v === cur ? '지금' : ''
    const b = el('button', { type: 'button', class: 'ar-row' + (k === n ? ' sel' : ''), role: 'row', 'aria-pressed': String(k === n), 'data-k': k },
      `<span class="ar-n"><b class="t-data">V${y.v}</b>${esc(y.label)}${tag ? `<em class="t-meta meta-ko">${tag}</em>` : ''}</span><span class="ar-c"></span><span class="ar-v r t-data"></span><span class="r t-data">${when(y.ts)}</span>`)
    b.onclick = () => setArSel(k)   // r4 B6: 마우스 올림은 글자 밝기만(CSS). 떠오르는 썸네일은 비교 도식을 가려 없앴다
    T.appendChild(b)
  })
  // 스켈레톤(controls 1-4): 1초 안에 못 채운 칸만 옅게 흐르는 막대(shimmer)로
  setTimeout(() => { if (seq === arSeq) T.querySelectorAll('.ar-c:empty, .ar-v:empty').forEach((e) => e.classList.add('skel')) }, window.__indicatorDelay ?? MOTION.dur.indicatorDelay)
  // 변경(카테고리 두 칸 띄움)과 검증(통과/전체)은 각 버전의 실제 값으로 채운다
  Promise.all(vs.map((y) => verOf(y).catch(() => null))).then((rs) => {
    if (seq !== arSeq) return
    T.querySelectorAll('.ar-row[data-k]').forEach((b) => {
      const k = +b.dataset.k, y = vs[k], r = rs[k]; if (!r) return
      const pi = y.parent ? vs.findIndex((v) => v.v === y.parent) : -1
      const ch = pi >= 0 && rs[pi] ? changesOf(r.m, rs[pi].m) : []
      b.querySelector('.ar-c').textContent = pi < 0 ? '처음 만들기' : ch.length ? ch.map((c) => c.label).join('  ') : '치수 변화 없음'
      if (r.sum) { const t = r.sum.pass + r.sum.warn + r.sum.fail; b.querySelector('.ar-v').textContent = `${r.sum.pass}/${t}` }
    })
  })
  const [cr, pr] = await Promise.all([verOf(now), pair ? verOf(x) : null])
  if (seq !== arSeq) return
  const cmM = cr?.m, pvM = pr?.m
  const shirtV = isShirtM(cmM), same = pvM && isShirtM(pvM) === shirtV
  const ch = changesOf(cmM, pvM)
  // 아래: 비교 도식 풀폭(고른 버전 점선 · 지금 버전 실선 · 빨간 변경). 범례와 PLATE 캡션에 두 이름을 같은 말로 쓴다
  const C = $('#arCenter')
  const legend = pair ? `<span><i class="d"></i>V${x.v} 고른 버전</span><span><i></i>V${now.v} 지금</span>${ch.length ? '<span><i class="r"></i>바뀐 곳</span>' : ''}` : `<span><i></i>V${now.v} 지금</span><span>다른 행을 고르면 지금 버전과 비교해요</span>`
  const rows = ch.map((c) => `<div class="krow"><span class="t-data">${String(c.no).padStart(2, '0')}</span><span>${esc(c.label)}</span><span class="t-data">${cmS(c.from)} → ${cmS(c.to)}</span><b>${sg(c.d)}<small>cm</small></b></div>`).join('')
  C.innerHTML = `<div class="legend">${legend}</div><div class="cmpbox">${!cmM ? '' : shirtV ? shirtFlatSvg(cmM, { view: 'both', pad: 30 }) : compareSvg(same ? pvM : null, cmM, ch)}</div>
    <div class="ar-diff">${rows || `<p class="emptynote">${pair ? (same || !pvM ? '두 버전의 치수가 같아요.' : '품목이 달라 치수를 비교하지 않아요.') : '비교할 버전을 표에서 골라요.'}</p>`}</div>
    <p class="plate t-meta" aria-hidden="true">PLATE 06 — ${pair ? `V${x.v} 고른 버전 ⟶ V${now.v} 지금` : `V${now.v} 지금`} — ${esc(VSRC[now.source] || now.source)}</p>`
  fitCuAll()
  updateNext()
}
async function openArchiveSel() {
  const x = view.state.versions[arSel]
  if (x.v !== view.state.current) { await post('/api/checkout', { v: x.v }); await load(); await alignBody() }
  setTab('work')
}

// ---------- 출력(v6 3-6): 첫 화면 = 패턴 성적서(제목 · 2/3선 표제란 · 검증 표 + 출처 각주). 그다음 1:1 · A4 타일 · 재단표 ----------
// 내려받기는 엔진 v2가 만든 읽기 전용 경로(/api/verify?print=svg · ?print=tile&page=N)만 쓴다. PDF 생성기는 없어서 주 행동은 1:1 SVG(지어내지 않음)
const OUT_KINDS = [
  { id: 'tp', name: '작업지시서', title: 'TECH PACK' },   // 화면 5: 첫 장(app/techpack-view.js, 값은 /api/techpack 그대로)
  { id: 'verify', name: '성적서', title: 'PATTERN REPORT' },
  { id: 'print', name: '1:1 출력', title: 'PRINT 1:1' },
  { id: 'tile', name: 'A4 타일', title: 'A4 TILE' },
  { id: 'cut', name: '재단표', title: 'CUTTING LIST' },
]
let outKind = 'verify', outSeq = 0, tilePage = 1, vOpen = null, vGroupOpen = new Set()
const outPick = new Set(['svg'])
// 제작용 PDF(12/11 N2): 집 인쇄 A4·Letter 타일 · 복사집 A0 · 프로젝터. 서버 /api/export/pdf(엔진 sewing-pdf.mjs)가 만들고 쪽 수는 ?info=1
// 구조 레퍼런스: 21st Checkbox Group(@edwinvakayil, 25106) — 묶음 제목 + 행마다 이름 · 아래 한 줄 설명(여기선 파일 이름). blur·스프링은 빼고 style-v6 토큰
const PDF_KINDS = [['a4pdf', 'a4'], ['a0pdf', 'a0'], ['projpdf', 'projector']]
const pdfOpt = { sizes: 'one', paper: 'a4', weight: 'mid' }
// N2b(12/11): 옆 열의 파일 정보 · 재단 요약이 PDF 묶음에 밀려 잘리면 묶음을 접고 '내보낼 파일' 제목 줄 오른쪽에 펼치기를 둔다(21st Collapsible 847 @shadcn 구조: 제목 줄 + 개수 + 토글, aria-expanded).
// pdfFold: null = 자리 따라, true/false = 사용자가 고름(세션 동안 유지). 접혀도 고른 PDF는 그대로 내보내고 개수를 토글 글자에 보인다
let pdfFold = null
// 12/11 D3: 성적서 · 작업지시서(파일 정보 없음)도 짧은 화면(1150 × 640 안팎)에서 '검증 요약 복사' 줄이 내보낼 파일 묶음에 밀려 가려졌다 → 파일 정보 여부와 상관없이 칸이 넘치면 접는다
function pdfFit() {
  const box = $('#outPdfBox'), tg = $('#outPdfTg'), A = $('#outAfter'); if (!box || !tg || !A) return
  box.hidden = false
  const tight = A.scrollHeight > A.clientHeight + 1, fold = pdfFold ?? tight
  const n = PDF_KINDS.filter(([k]) => outPick.has(k)).length
  box.hidden = fold; tg.hidden = !fold && !tight
  tg.textContent = fold ? `제작용 PDF 3종${n ? ` · ${n}개 고름` : ''} 펼치기` : '제작용 PDF 접기'
  tg.setAttribute('aria-expanded', String(!fold))
}
const pdfInfoCache = new Map()
const pdfQuery = (v, kind) => `/api/export/pdf?v=${v}&kind=${kind === 'a4' ? pdfOpt.paper : kind}&sizes=${pdfOpt.sizes}${kind === 'projector' ? `&weight=${pdfOpt.weight}` : ''}`
const FILE_STEM = window.__brand === 'papaya' ? 'papaya-slice' : 'lunarea'   // 12/14 B1: PAPAYA 모드 파일 이름(app/brand.js). LUNAREA는 예전 그대로
const pdfName = (g, v, info, kind) => `${FILE_STEM}-${g.item}-v${v}-${info ? (info.sizes.length > 1 ? info.sizes.join('') : info.base) : 'M'}-${kind === 'a4' ? pdfOpt.paper : kind}.pdf`
function pdfInfo(v, stamp) {
  const key = `${v}:${stamp}:${pdfOpt.sizes}`
  if (!pdfInfoCache.has(key)) pdfInfoCache.set(key, fetch(`/api/export/pdf?v=${v}&info=1&sizes=${pdfOpt.sizes}`).then((r) => (r.ok ? r.json() : null)).catch(() => null))
  return pdfInfoCache.get(key)
}
async function pdfDownload(g, v, kind) {
  const r = await fetch(pdfQuery(v, kind)).catch(() => null)
  if (!r?.ok) { const j = await r?.json().catch(() => null); guide.say(j?.sentence || j?.error || '출력 검사를 하지 못했어요.', { state: 'error' }); throw new Error('blocked') }
  const name = /filename="([^"]+)"/.exec(r.headers.get('content-disposition') || '')?.[1] || pdfName(g, v, null, kind)
  saveFile(URL.createObjectURL(await r.blob()), name)
}
const MEAS_NAME = { collar: '칼라', chestHalf: '가슴단면', waistHalf: '허리단면', hemHalf: '밑단단면', length: '총장', shoulder: '어깨너비', sleeveLength: '소매길이', bicepsHalf: '소매통단면', sleeveOpeningHalf: '소매단단면', cuff: '커프', neckWidth: '넥 너비', frontNeckDepth: '앞목 깊이', backNeckDepth: '뒷목 깊이' }
// 내보내기(프로그레스 버튼): 고른 파일을 차례로 내려받으며 막대가 왼쪽→오른쪽으로 찬다 → ✓ 저장됨
// 출력 전 최종 검사(E): 막히면 파일 대신 이유 문장을 말한다
async function releaseOk(v, cutCsv) { const r = await (cutCsv == null ? fetch(`/api/release?v=${v}`).then((x) => x.json()) : post('/api/release', { v, cutCsv })).catch(() => null); if (!r?.ok) { guide.say(r?.sentence || r?.error || '출력 검사를 하지 못했어요.', { state: 'error' }); throw new Error('blocked') } }
const saveFile = (href, name) => { const a = $('#dl'); a.href = href; a.download = name; a.click() }
// DXF 받기(12/5 밤, 2단계 기능): 기능 스위치 뒤, 기본 꺼짐(12/9 전시 경로 불변). 켜기 = 주소 ?dxf=1 또는 window.__dxfEnabled = true (끄기 우선: __dxfEnabled = false)
const DXF_ENABLED = false, DXF_SIZE = 'M'   // 사이즈 그레이딩 없음: 표준 M 하나
const dxfOn = () => (window.__dxfEnabled === false ? false : DXF_ENABLED || window.__dxfEnabled === true || new URLSearchParams(location.search).get('dxf') === '1')
// M 팔 내리기 재생(12/5 채택, 기본 켜짐): 3D가 sim-cache-m을 쓰고 팔 35° → 25°를 재생(app/silhouette.js). 끄기 = ?armlow=0 · ?armlow=false · window.__armLow = false (끄기 우선). sim-cache-m에 25° 결과가 없거나(남 릴랙스 등 35° 유지 키) 실패한 키는 35° 그대로 재생
// P4b 7 입히기 재생(실제 시뮬 궤적, app/silhouette.js dressFor): 1분 체험 중에는 끈다(체험 시간 그대로). 끄기 = ?dress=0 · window.__dress = false
window.__poseOn = () => !demo?.running   // N3: 1분 체험 중에는 기본 포즈만(체험 경로 · 시간 불변)
window.__dressOn = () => { if (window.__dress === false) return false; if (demo?.running) return false; const q = new URLSearchParams(location.search).get('dress'); return !(q === '0' || q === 'false') }
const armLowOn = () => { if (window.__armLow === false) return false; if (window.__armLow === true) return true; const q = new URLSearchParams(location.search).get('armlow'); return !(q === '0' || q === 'false') }; window.__armLowOn = armLowOn
async function dxfDownload() {
  const { v } = outVer(), name = `${FILE_STEM}-${view.garment.item === 'shirt' ? 'shirt' : 'tee'}-v${v}-${DXF_SIZE}.dxf`
  const r = await fetch(`/api/export/dxf?v=${v}&size=${DXF_SIZE}&sa=1`).catch(() => null)
  if (!r?.ok) { const j = await r?.json().catch(() => null); guide.say(j?.sentence || j?.error || '출력 검사를 하지 못했어요.', { state: 'error' }); return }   // 422(최종 검사 실패)는 releaseOk와 같은 방식으로 이유 문장
  saveFile(URL.createObjectURL(await r.blob()), name)
}
function exportPicked() {
  const g = view.garment, { v } = outVer(), pages = tileCount(g), jobs = []
  const save = async (href, name) => { await releaseOk(v); saveFile(href, name) }
  if (outPick.has('svg')) jobs.push(() => save(`/api/verify?v=${v}&print=svg`, `pattern-v${v}-1to1.svg`))
  if (outPick.has('tile')) for (let p = 1; p <= pages; p++) jobs.push(() => save(`/api/verify?v=${v}&print=tile&page=${p}`, `pattern-v${v}-a4-${String(p).padStart(2, '0')}.svg`))
  if (outPick.has('csv')) jobs.push(async () => { const rows = cutRows(g), q = (x) => `"${String(x ?? '').replace(/"/g, '""')}"`; const csv = ['조각,장수,원단,골선,시접 cm,메모', ...rows.map((r) => [r.name, r.count, r.fabric, r.fold ? '골선' : '', r.sa, r.note || ''].map(q).join(','))].join('\n'); await releaseOk(v, csv); saveFile(URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })), `cutting-v${v}.csv`) })
  for (const [k, kind] of PDF_KINDS) if (outPick.has(k)) jobs.push(() => pdfDownload(g, v, kind))
  if (!jobs.length) { shake($('#outExp')); guide.say('내보낼 파일을 하나 이상 골라 주세요.', { state: 'asking' }); return }
  progressButton($('#nextBtn'), async (set) => { for (let i = 0; i < jobs.length; i++) { await jobs[i](); set((i + 1) / jobs.length); await new Promise((r) => setTimeout(r, 180)) } })
}
const BASIS = { source: '출처', practice: '실무', assumed: '가정' }
const STATUS = { pass: '통과', warn: '경고', fail: '실패', info: '정보' }
const outVer = () => { const v = view.state.current, stamp = view.state.versions.find((x) => x.v === v)?.ts; return { v, stamp } }
function tileCount(g) { const p = g.verification?.groups?.find((x) => x.id === 'P')?.checks.find((c) => c.id === 'P3.tiles'); return p?.pages || 1 }
// 아래 바 주요 버튼(출력 화면): 지금 종류의 파일을 내려받는다(성적서·재단표는 1:1 SVG)
async function outDownload() {
  const { v } = outVer(), a = $('#dl')
  try { await releaseOk(v) } catch { return }
  if (outKind === 'tile') { a.href = `/api/verify?v=${v}&print=tile&page=${tilePage}`; a.download = `pattern-v${v}-a4-${String(tilePage).padStart(2, '0')}.svg` }
  else { a.href = `/api/verify?v=${v}&print=svg`; a.download = `pattern-v${v}-1to1.svg` }
  a.click()
}
// 1:1 미리보기 썸네일(r2 1-5 · L5): 지금 버전의 1:1 출력 SVG(조각 배치 + 10cm 칸)를 그대로 줄여 보여 준다
const thumbCache = new Map()
async function outThumb(v, stamp, seq) {
  const key = `${v}:${stamp}`
  if (!thumbCache.has(key)) thumbCache.set(key, fetch(`/api/verify?v=${v}&print=svg&t=${stamp}`).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status)))).then((text) => { const m = text.match(/width="([\d.]+)mm"\s+height="([\d.]+)mm"/); return { url: URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' })), mm: m ? `${(+m[1] / 10).toFixed(1)} × ${(+m[2] / 10).toFixed(1)} cm` : '' } }).catch(() => null))
  const t = await thumbCache.get(key), box = $('#outThumbSheet')
  if (seq !== outSeq || !box) return
  if (!t) { thumbCache.delete(key); $('#outThumb').hidden = true; return }
  box.innerHTML = `<img alt="1:1 출력 미리보기 v${v}" src="${t.url}">`
  $('#outThumbMm').textContent = t.mm
}
const kvRows = (rows) => rows.map(([k, x]) => `<div class="kv6"><dt>${k}</dt><dd>${x}</dd></div>`).join('')
async function renderOut() {
  const K = $('#outLeft'), C = $('#outCenter'), R = $('#outSpec'), X = $('#outExp')
  if (!view || view.empty) { $('#outTitle').textContent = 'PATTERN REPORT'; K.innerHTML = ''; C.innerHTML = '<p class="emptynote">패턴이 아직 없어요.</p>'; R.innerHTML = ''; X.innerHTML = ''; $('#outAfter').innerHTML = ''; return }
  const g = view.garment, shirt = isShirtView()
  const seq = ++outSeq, { v, stamp } = outVer()
  const sas = saSummary(g), d = new Date(stamp || Date.now()), p2 = (n) => String(n).padStart(2, '0'), date = `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())}`
  const ITEM = shirt ? 'DRESS SHIRT' : 'KNIT T-SHIRT'
  const pages = tileCount(g); if (tilePage > pages) tilePage = 1
  const kind = OUT_KINDS.find((k) => k.id === outKind) || OUT_KINDS[0]
  $('#outTitle').textContent = `${kind.title}${outKind === 'tile' ? ` ${p2(tilePage)}/${p2(pages)}` : ''} — V${v}`
  // 종류: 글자 탭(지금 것 반전)
  // 탭(controls G3): 같은 패턴의 다른 문서. role=tablist, 선택 막대가 미끄러져 이동(motion GROUPS), 화살표 키
  K.setAttribute('role', 'tablist')
  { const tb = $('#tpOpen'); tb.classList.toggle('on', outKind === 'tp'); tb.setAttribute('aria-pressed', String(outKind === 'tp')); tb.onclick = () => { if (outKind === 'tp') return; outKind = 'tp'; renderOut(); updateNext() } }   // 화면 5: 탭 4개는 그대로 두고 앞에 따로 선 단추
  K.innerHTML = OUT_KINDS.filter((k) => k.id !== 'tp').map((k) => `<button type="button" role="tab" class="kind${k.id === outKind ? ' on' : ''}" data-v="${k.id}" data-kind="${k.id}" aria-selected="${k.id === outKind}" tabindex="${k.id === outKind ? 0 : -1}">${k.name}${k.id === 'tile' ? `<small class="t-data">${pages}쪽</small>` : ''}</button>`).join('')
  K.querySelectorAll('button').forEach((b) => (b.onclick = () => { if (outKind === b.dataset.kind) return; outKind = b.dataset.kind; renderOut(); updateNext(); requestAnimationFrame(() => $(`#outLeft [data-kind="${outKind}"]`)?.focus()) }))
  arrowNav(K)
  // 표제란(2/3선): 품목 · 원단 · 몸 · 버전 · 날짜 · 검증 판정
  const s = g.verification?.summary, judged = s ? s.pass + s.warn + s.fail : 0
  const bd = bodyOf()
  R.innerHTML = kvRows([['품목', shirt ? '드레스 셔츠' : '니트 티셔츠'], ['원단', esc(g.fabric.presetName || '—') + (g.fabric.gsm ? ` <small class="t-data">${g.fabric.gsm} g/㎡</small>` : '')], ['몸', esc(bd ? String(bd.short).split(' · ')[0] : '—')],
    ['버전', `v${v} <small class="t-meta meta-ko">${esc(view.version?.label || '')}</small>`], ['날짜', date], ['검증 판정', s ? `통과 ${s.pass} / ${judged}${s.warn ? ` — 경고 ${s.warn}` : ''} — ${s.fail ? `<b>실패 ${s.fail}</b>` : '실패 0'}` : '—']])
    // 12/11 D3 결정 2: 기존 A4 타일 SVG(48쪽)는 파일 목록에서 숨김(PDF 13쪽과 헷갈림). 타일 탭 · /api/verify?print=tile 경로와 outPick 'tile' 처리는 그대로 둔다
    // 내보낼 파일: 체크박스로 고른 뒤 주 행동 `내보내기`(G1). 형식은 실제로 만들 수 있는 것만(1:1 SVG · A4 타일 SVG · 재단표 CSV)
  X.innerHTML = `<p class="sh"><span>내보낼 파일</span><button type="button" class="tlink out-pdf-tg" id="outPdfTg" aria-controls="outPdfBox" aria-expanded="true" hidden></button></p>${[['svg', '1:1 SVG', `<small class="t-data">mm</small>`], ['csv', '재단표 CSV', `<small class="t-data">${cutRows(g).length}줄</small>`]].map(([k, n, x]) => cbHtml(k, n, outPick.has(k), x)).join('')}`
    + `<div class="out-pdf" id="outPdfBox"><p class="sh out-pdf-sh">제작용 PDF</p>${[['a4pdf', pdfOpt.paper === 'letter' ? 'Letter PDF' : 'A4 PDF', 'a4'], ['a0pdf', 'A0 PDF', 'a0'], ['projpdf', '프로젝터 PDF', 'projector']].map(([k, n, kind]) => cbHtml(k, `${n}<small class="out-fn" data-fn="${kind}">${pdfName(g, v, null, kind)}</small>`, outPick.has(k), `<small class="t-data" data-pg="${kind}">—</small>`)).join('')}`
    + `<div class="out-pdfopt" id="outPdfOpt"></div></div>`
  $('#outPdfTg').onclick = () => { pdfFold = !$('#outPdfBox').hidden; pdfFit() }
  // 옵션은 고른 PDF에 맞는 것만(사이즈 = PDF 하나라도 · 용지 = A4 PDF · 선 굵기 = 프로젝터 PDF). 바꾸면 그 자리에서 이름·쪽 수만 다시
  const pdfOptRows = () => {
    const any = PDF_KINDS.some(([k]) => outPick.has(k)), rows = [any && ['sizes', '사이즈', [['one', '이 사이즈'], ['all', '전 사이즈 겹침']]], outPick.has('a4pdf') && ['paper', '용지', [['a4', 'A4'], ['letter', 'Letter']]], outPick.has('projpdf') && ['weight', '프로젝터 선', [['thin', '0.5'], ['mid', '1'], ['thick', '1.5 mm']]]].filter(Boolean)
    const box = $('#outPdfOpt'); if (!box) return
    box.innerHTML = rows.map(([o, n, xs]) => `<div class="opt-row"><span class="opt-k">${n}</span><div class="seg" role="group" aria-label="${n}">${xs.map(([val, t]) => `<button type="button" class="${pdfOpt[o] === val ? 'on' : ''}" data-o="${o}" data-val="${val}" aria-pressed="${pdfOpt[o] === val}">${t}</button>`).join('')}</div>${o === 'sizes' ? '<small class="out-na" id="outPdfNa" tabindex="0" hidden></small>' : ''}</div>`).join('')
    box.querySelectorAll('button').forEach((b) => (b.onclick = () => { if (pdfOpt[b.dataset.o] === b.dataset.val) return; pdfOpt[b.dataset.o] = b.dataset.val; pdfRefresh() }))
    naPaint()
    thumbFit()
  }
  // 12/11 R4c: 전 사이즈 겹침에서 못 만든 사이즈(서버 ?info=1 unavailable, R4b와 같은 이유)를 사이즈 줄 끝에 'XS 제외'로 짧게, 이유는 풀이(data-tip)
  let naNow = null
  const naPaint = () => { const el = $('#outPdfNa'); if (!el) return; const ks = pdfOpt.sizes === 'all' && naNow ? Object.keys(naNow) : []; el.hidden = !ks.length; el.textContent = ks.length ? `${ks.join('·')} 제외` : ''; if (ks.length) { el.dataset.tip = ks.map((k) => `${ks.length > 1 ? k + ' ' : ''}${String(naNow[k]).replace(/가 입력 범위\(.*\) 밖$/, ' 범위 밖')}`).join(' · '); el.setAttribute('aria-label', ks.map((k) => `${k} 만들 수 없음 — ${naNow[k]}`).join(' / ')) } else { delete el.dataset.tip; el.removeAttribute('aria-label') } }
  // 1:1 썸네일이 목록에 밀려 너무 낮아지면(110px 미만) 감춘다 — 찌그러진 미리보기 대신 1:1 출력 탭
  const thumbFit = () => requestAnimationFrame(() => { const t = $('#outThumb'), sh = $('#outThumbSheet'); if (!t || !sh) return; t.hidden = false; if (sh.getBoundingClientRect().height < 110) t.hidden = true })
  const pdfRefresh = () => {
    pdfOptRows()
    const lbl = X.querySelector('.cb[data-v="a4pdf"] > span'); if (lbl?.firstChild) lbl.firstChild.textContent = pdfOpt.paper === 'letter' ? 'Letter PDF' : 'A4 PDF'
    pdfInfo(v, stamp).then((info) => {
      if (seq !== outSeq) return
      const P = info?.pages, n = P && { a4: pdfOpt.paper === 'letter' ? P.letter : P.a4, a0: P.a0, projector: P.projector }
      X.querySelectorAll('[data-pg]').forEach((el) => { const k = el.dataset.pg; el.textContent = !n ? '—' : k === 'a0' ? `${n.a0}장` : `${n[k]}쪽` })
      X.querySelectorAll('[data-fn]').forEach((el) => { el.textContent = pdfName(g, v, info, el.dataset.fn) })
      naNow = info?.unavailable || null; naPaint()
    })
  }
  X.querySelectorAll('.cb').forEach((b) => { if (/pdf$/.test(b.dataset.v)) b.addEventListener('click', () => setTimeout(pdfOptRows, 0)) })
  pdfRefresh()
  // r3 1-4: 옆 열 = 표제란 → 복사 → 1:1 미리보기 썸네일(성적서 · 재단표일 때. 1:1 · A4 탭은 본문이 미리보기라 파일 정보) → 열의 아래 끝에 내보낼 파일 체크박스, 그 바로 아래가 고정 자리의 주 행동 `내보내기 n`
  const A = $('#outAfter'), thumb = outKind === 'verify'   // r3: 재단표 탭은 옆 열에 재단 요약이 들어가 썸네일을 두지 않는다(열이 화면 높이를 넘지 않게)
  A.innerHTML = `<div class="out-copy"><button type="button" class="tlink copyb" id="copyVer" data-tip="검증 판정과 그룹별 통과 수를 글자로 복사">검증 요약 복사</button><button type="button" class="tlink copyb" id="copyMeas" data-tip="완성 치수(cm)를 표로 복사">실측표 복사</button>${dxfOn() ? `<button type="button" class="tlink copyb" id="outDxf" data-tip="재단 CAD용 DXF(R12 · mm · 시접 포함)">DXF 받기</button>` : ''}</div>`
    + (thumb ? `<button type="button" class="out-thumb" id="outThumb" aria-label="1:1 출력 미리보기 열기"><span class="ot-sheet" id="outThumbSheet"></span><span class="ot-cap t-meta"><span>PLATE 07 — PRINT 1:1 V${v}</span><span id="outThumbMm"></span></span></button>` : '')
  if ($('#outDxf')) $('#outDxf').onclick = dxfDownload
  if (thumb) { $('#outThumb').onclick = () => { outKind = 'print'; renderOut(); updateNext() }; outThumb(v, stamp, seq) }
  X.querySelectorAll('.cb').forEach((b) => (b.onclick = () => { const k = b.dataset.v; outPick.has(k) ? outPick.delete(k) : outPick.add(k); b.setAttribute('aria-checked', String(outPick.has(k))); updateNext() }))
  $('#copyVer').onclick = (e) => copyText(e.currentTarget, [`LUNAREA ${ITEM} v${v} — 검증 ${judged} — 통과 ${s?.pass ?? '—'} — 경고 ${s?.warn ?? '—'} — 실패 ${s?.fail ?? '—'}`, ...(g.verification?.groups || []).map((gr) => { const n = (st) => gr.checks.filter((c) => c.status === st).length; return `${gr.id} ${gr.name}\t통과 ${n('pass')}/${n('pass') + n('warn') + n('fail')}${n('warn') ? `\t경고 ${n('warn')}` : ''}${n('fail') ? `\t실패 ${n('fail')}` : ''}` })].join('\n'))
  $('#copyMeas').onclick = (e) => copyText(e.currentTarget, [`LUNAREA ${ITEM} v${v} — 완성 치수(cm)`, ...Object.entries(MEAS_NAME).filter(([k]) => g.measured[k] != null).map(([k, n]) => `${n}\t${cm(g.measured[k])}`)].join('\n'))
  requestAnimationFrame(() => { if (seq === outSeq) pdfFit() })   // 재단표 · 1:1 · 타일 탭의 파일 정보가 옆 열에 붙은 뒤 잰다
  if (outKind === 'tp') return renderTechpack(C, { v, goFix, stillHere: () => tab === 'out' && outKind === 'tp' })
  if (outKind === 'verify') return renderVerify(C, g)
  if (outKind === 'cut') return renderCut(C, g, { v, date, ITEM })
  const tile = outKind === 'tile'
  C.style.maxHeight = ''
  C.innerHTML = `<div class="out-split"><div class="out-prev">${tile ? `<nav class="tilenav" aria-label="쪽 넘기기"><button type="button" class="tlink" data-d="-1" aria-label="이전 쪽">←</button><span class="t-data">${tilePage} / ${pages}</span><button type="button" class="tlink" data-d="1" aria-label="다음 쪽">→</button></nav>` : ''}<div class="preview"><div class="sheet empty${tile ? ' a4' : ''}" id="outSheet">미리보기를 만드는 중이에요.</div></div><p class="credit t-meta" id="outCredit" aria-hidden="true"></p></div><dl class="out-info" id="outInfo"></dl></div>`
  C.querySelectorAll('.tilenav button').forEach((b) => (b.onclick = () => { tilePage = Math.max(1, Math.min(pages, tilePage + +b.dataset.d)); renderOut() }))
  A.appendChild(C.querySelector('.out-info'))   // 파일 정보는 2/3선 열(주 행동 · 복사 아래)로
  fitLine($('#outCredit'), [`${ITEM} V${v}`, 'SCALE 1:1 MM', `SA ${sas.seam.replaceAll(' · ', ' / ')} / HEM ${sas.hem} CM`, date])
  const url = tile ? `/api/verify?v=${v}&print=tile&page=${tilePage}` : `/api/verify?v=${v}&print=svg`
  let size = '', mm = ''
  try {
    const text = await fetch(`${url}&t=${stamp}`).then(async (r) => { if (r.ok) return r.text(); const j = await r.json().catch(() => null); throw Object.assign(new Error(String(r.status)), { why: j?.error }) })
    if (seq !== outSeq) return
    size = text.length > 1024 ? `${(text.length / 1024).toFixed(0)} KB` : `${text.length} B`
    const m = text.match(/width="([\d.]+)mm"\s+height="([\d.]+)mm"/); if (m) mm = `${(+m[1] / 10).toFixed(1)} × ${(+m[2] / 10).toFixed(1)} cm`
    const blobUrl = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
    const sheet = $('#outSheet'); sheet.classList.remove('empty'); sheet.innerHTML = `<img alt="${tile ? `A4 타일 ${tilePage}쪽` : '1:1 출력'} 미리보기 v${v}" src="${blobUrl}">`
  } catch (e) { const sh = $('#outSheet'); if (seq === outSeq && sh) sh.textContent = e.why || '미리보기를 불러오지 못했어요.' }
  if (seq !== outSeq) return
  const m = g.measured
  const dims = shirt ? [['칼라', cm(m.collar)], ['가슴단면', cm(m.chestHalf)], ['총장', cm(m.length)], ['소매길이', cm(m.sleeveLength)]]
    : [['가슴단면', cm(m.chestHalf)], ['총장', cm(m.length)], ['어깨너비', cm(m.shoulder)], ['소매길이', cm(m.sleeveLength)]]
  $('#outInfo').innerHTML = kvRows([['파일', tile ? `pattern-v${v}-a4-${p2(tilePage)}.svg` : `pattern-v${v}-1to1.svg`], ['크기', [mm, size].filter(Boolean).join(' · ') || '—'], ['축척', tile ? 'A4 · 겹침 10mm' : '1:1 · mm 단위'],
    ...dims.map(([k, x]) => [k, `${x} <small class="t-data">cm</small>`]), ['시접', `${sas.seam} · 밑단 ${sas.hem} <small class="t-data">cm</small>`]])
    + `<p class="out-note">배율 100%(맞춤 끔)로 인쇄한 뒤, 10cm 칸이 정확히 10cm인지 자로 재요.</p>`
  pdfFit()   // N2b: 파일 정보는 미리보기를 받은 뒤 채워지므로 여기서 다시 잰다
}
// 재단표: 셔츠는 엔진 cutList, 티셔츠는 조각(대칭 조각을 합쳐 장수)에서. 시접은 조각의 seamAllowance(기본 · 밑단 · 변별)
// 시접 글은 엔진이 변마다 정한 값(saOfEdge)만 쓴다: 앞의 이름 없는 값 = 나머지 변, 뒤 = 이름 붙은 변. 다른 조각에 꿰매는 끝(소매 → 커프)은 밑단이 아니다
const SA_EDGE = [[/^side/, '옆선'], [/^cap/, '소매산'], [/^armhole/, '진동'], [/^shoulder/, '어깨'], [/^neck/, '넥'], [/^placketTop$/, '덧단 위'], [/^placket$/, '덧단'], [/^top$/, '위'], [/^bottom$/, '아래'], [/^join/, '이음'], [/^attach$/, '붙임'], [/^outer$/, '바깥'], [/^end/, '끝'], [/^point/, '깃끝'], [/^raw/, '둘레'], [/^cuff$/, '소매단']]
const saCm = (v) => (Math.abs(v - Math.round(v)) < 1e-6 ? cm(v) : (v / 10).toFixed(2))   // 10.5mm는 1.05(반올림해 1.1로 쓰지 않는다)
function edgeSa(g, p) {
  const sewn = (id) => (g.seams || []).find((x) => [x.a, x.b].flat().some((e) => String(e).replace('~', '') === id))
  return (p?.edges || []).map((e) => {
    const nm = e.id.split('.').pop(), seam = sewn(e.id), other = seam && [seam.a, seam.b].flat().map((x) => String(x).replace('~', '').split('.')[0]).find((x) => x !== p.id)
    const hem = e.kind === 'hem' && !seam
    return { v: saOfEdge(p.seamAllowance, e), hem, name: hem ? '밑단' : e.kind === 'hem' ? `${g.pieces.find((x) => x.id === other)?.name || ''} 쪽`.trim() : SA_EDGE.find(([re]) => re.test(nm))?.[1] || nm }
  })
}
function saText(g, p) {
  const es = edgeSa(g, p); if (!es.length) return '—'
  if (es.every((e) => e.v === 0)) return '없음'
  const cnt = new Map(); for (const e of es) if (!e.hem) cnt.set(e.v, (cnt.get(e.v) || 0) + 1)
  const base = [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0] ?? es[0].v   // 가장 많은 변의 값
  const rest = []; for (const e of es) if (e.hem || e.v !== base) { const r = rest.find((x) => x.v === e.v && x.hem === e.hem); if (r) { if (!r.names.includes(e.name)) r.names.push(e.name) } else rest.push({ v: e.v, hem: e.hem, names: [e.name] }) }
  rest.sort((x, y) => (x.v === 0) - (y.v === 0) || x.v - y.v)
  return [saCm(base), ...rest.filter((r) => !(r.hem && r.v === base)).map((r) => `${r.names.join('·')} ${saCm(r.v)}`)].join(' · ')
}
/** 옷 전체 요약(출력 화면 옆 열 · 캡션): 변에 실제로 쓰인 값 — 밑단이 아닌 값들 / 밑단 값 */
function saSummary(g) {
  const all = g.pieces.flatMap((p) => edgeSa(g, p)), u = (l) => [...new Set(l.map((e) => e.v))].filter((v) => v > 0).sort((a, b) => a - b).map(saCm).join(' · ')
  return { seam: u(all.filter((e) => !e.hem)), hem: u(all.filter((e) => e.hem)) }
}
function cutRows(g) {
  if (g.cutList) return g.cutList.map((r) => { const p = g.pieces.find((x) => x.id === r.piece); return { id: r.piece, name: r.name, count: r.count, fabric: r.fabric === 'interfacing' ? '심지' : p?.fabricRole === 'trim' ? '겉감(칼라·커프)' : '겉감', fold: r.onFold, sa: r.fabric === 'interfacing' ? '—' : saText(g, p), note: r.note, inter: r.fabric === 'interfacing' } })
  return g.pieces.filter((p) => !p.mirrorOf).map((p) => ({ id: p.id, name: p.name, count: cutCount(g, p), fabric: p.id === 'neckband' ? '립' : '겉감', fold: !!p.cut?.onFold, sa: saText(g, p), note: p.cutNote || (p.cut?.onFold ? '골선' : '') }))
}
const TRIM_NAME = { 'fuse-shirt': '셔츠 접착 심지(칼라·커프)', 'rib-1x1-220': '1x1 립' }   // /api/fabrics는 겉감만 돌려줘서 부자재 이름은 여기서(engine/fabric/presets.json과 같은 이름)
function renderCut(C, g, { v, date, ITEM }) {
  const rows = cutRows(g), self = rows.filter((r) => !r.inter && r.fabric !== '립'), inter = rows.filter((r) => r.inter)
  const total = (l) => l.reduce((a, r) => a + r.count, 0)
  const sum = [['겉감', total(self), '장'], ...(inter.length ? [['심지', total(inter), '장']] : []), ...(rows.some((r) => r.fabric === '립') ? [['립', total(rows.filter((r) => r.fabric === '립')), '장']] : []), ['패턴 종류', new Set(rows.map((r) => r.id)).size, '종']]
  const f = g.fabric
  C.innerHTML = `<div class="out-split"><div class="cuttable" role="table" aria-label="재단표"><div class="ct-h" role="row"><span>패턴</span><span class="r">장수</span><span>원단</span><span>골선</span><span>시접 cm</span><span>메모</span></div>
    ${rows.map((r) => `<button type="button" class="ct-r${r.inter ? ' inter' : ''}" role="row" data-piece="${r.id}"><span class="ct-n">${pieceThumb(g.pieces.find((p) => p.id === r.id))}<b>${esc(r.name)}</b></span><span class="ct-c r t-data">${r.count}</span><span>${r.fabric}</span><span>${r.fold ? '골선' : '—'}</span><span class="ct-sa">${r.sa.split(' · ').map((x) => esc(x).replaceAll(' ', '&nbsp;')).join(' · ')}</span><span class="ct-m">${esc(r.note || '')}</span></button>`).join('')}
    </div>
    <dl class="out-info">${kvRows([...sum.map(([k, n, u]) => [k, `${n} <small class="t-data">${u}</small>`]), ['겉감 원단', esc(f.presetName) + (f.gsm ? ` <small class="t-data">${f.gsm} g/㎡</small>` : '')], ...(f.trim ? [[isShirtView() ? '심지' : '립', esc(TRIM_NAME[f.trim] || fabrics.find((x) => x.id === f.trim)?.name || f.trim)]] : []), ['결', '조각의 결 방향 화살표대로'], ['시접', `${saSummary(g).seam} · 밑단 ${saSummary(g).hem} <small class="t-data">cm</small>`]])}<p class="out-note">줄을 누르면 작업실에서 그 조각을 보여 줘요.</p></dl></div>`
  $('#outAfter').appendChild(C.querySelector('.out-info'))   // (r2) 예전 코드는 여기서 없는 변수 R을 불러 재단표 탭이 멈췄다
  C.querySelectorAll('.ct-r').forEach((b) => (b.onclick = () => { selPiece = b.dataset.piece; setTab('work'); requestAnimationFrame(() => { renderPieces(); canvas.focus(selPiece) }) }))
  snapFold()
}

// ---------- 검증 리포트(성적서 본문, 티셔츠 · 셔츠 공통, engine/verify 리포트 형식) ----------
let golden = null
const goldenData = () => golden || (golden = fetch('/app/media/shirt-golden.json').then((r) => (r.ok ? r.json() : null)).catch(() => null))
const fmtNum = (v) => (v == null || !Number.isFinite(v) ? '—' : Math.abs(v) >= 100 ? (Math.round(v * 10) / 10).toString() : (Math.round(v * 10) / 10).toFixed(1))
function checkValue(c) {
  if (c.id?.startsWith('P4.')) return c.pattern != null ? `${fmtNum(c.pattern)}${c.unit}` : `${fmtNum(c.value)}${c.unit}`   // 실물 대조: 값 = 차이, 패턴 값을 보인다
  // 반올림 전 값이 0보다 아주 조금 작아 경고인 경우(예: 소매산 이즈 −0.04mm): 0.0 대신 −0.0으로 보여 판정과 숫자가 어긋나 보이지 않게
  if (c.value === 0 && c.status !== 'pass' && c.status !== 'info' && c.limits?.pass?.[0] === 0) return `−0.0${c.unit}`
  return `${fmtNum(c.value)}${c.unit === '' ? '' : c.unit}`
}
// r4 B5: 검증 항목 → 작업실 부위 매핑(이 상수 한 곳). [항목 id 정규식, 차이 행(카드 key, 없으면 null), 부위(작업실 부위 펼침 id)]. 위에서부터 처음 맞는 줄.
// 카드가 없는 항목(넥 · 시접 · 출력)은 가장 가까운 카드로, 그것도 없으면 부위만 연다. 로그(build-1126-log ## UI v6 r4)에 같은 표
const VERIFY_TO_PART = [
  [/^(D\.collar|B4\.collarEase|N[5-9]\.|N1[0-2]\.|D\.standHeight|D\.collarHeight|D\.collarPoint|G5\.symmetry\.collar|G6\.sa\.collar|P4\.physical\.collar$)/, 'collarEase', 'collar'],
  [/^(N[1-4]\.|B4\.neckBase|B5\.|D\.neck|D\.frontNeckDepth|D\.backNeckDepth|G2\.seam\.bandJoin|G4\.fold\.c[fb]|G8\.wiggle\.neck|G6\.sa\.neckband|X2\.ref\.backNeck|X4\.|P4\.physical\.(neck|frontNeck|backNeck))/, null, 'neck'],
  [/^(D\.bicepsHalf|D\.sleeve|D\.capHeight|D\.cuff|B3\.|B7\.|G2\.seam\.sleeveSide|G3\.|G4\.corner\.sleeve|G4\.fold\.capTop|G5\.symmetry\.sleeve|G6\.sa\.(sleeve|cuff)|G7\.|G8\.wiggle\.cap|G9\.cuff|X3\.capRatio|X2\.ref\.capHeight|N10\.|P4\.physical\.(bicepsHalf|sleeve|cuff))/, 'sleeve', 'sleeve'],
  [/^(D\.armhole|D\.across|B1\.|G4\.corner\.underarm|G8\.wiggle\.armhole|X3\.armholeStep|X3\.backMinusFront|X2\.ref\.armhole|P4\.physical\.(armhole|across))/, 'armholeDepth', 'body'],
  [/^(D\.shoulder|B6\.|G2\.seam\.shoulder|G4\.corner\.(neckShoulder|shoulderArmhole)|X2\.ref\.shoulderDrop|P4\.physical\.shoulder)/, 'shoulderDrop', 'body'],
  [/^(D\.length|D\.yokeDepth|G2\.seam\.yoke|G4\.corner\.sideHem|G6\.sa\.\w+\.hem|G9\.buttons|X2\.ref\.yokeDepth|P4\.physical\.(length|yokeDepth))/, 'length', 'body'],
  [/^(D\.chestHalf|D\.hemHalf|D\.waistHalf|D\.placketWidth|B2\.|G2\.seam\.side|P4\.physical\.(chestHalf|hemHalf|waistHalf))/, 'chestEase', 'body'],
  [/^G/, null, 'body'],
]
function fixTarget(id) { for (const [re, card, part] of VERIFY_TO_PART) if (re.test(id)) return { card, part }; return { card: null, part: 'body' } }
// 12/8 트랙 0-2: 차이 0 카드(또는 카드 없는 부위)의 곡선 = 카드 key/부위 → [조각 id 정규식, 변 이름 정규식]. 빨간 차이 구간(engine/draft/compare.mjs cardOf)과 같은 변을 고른다
const ZERO_MARK_EDGES = {
  chestEase: [[/^(front|frontR|back)$/, /^side/]],
  shoulderDrop: [[/^(front|frontR|back|yoke)$/, /^shoulder/]],
  armholeDepth: [[/^(front|frontR|back|yoke)$/, /^armhole/]],
  length: [[/^(front|frontR|back)$/, /^hem$/]],
  sleeve: [[/^sleeveR$/, /./]],
  collarEase: [[/^(frontR|yoke)$/, /^neck/], [/^collarStand$/, /./]],
  neck: [[/^(front|back)$/, /^neck/], [/^neckband$/, /./]],
  collar: [[/^(frontR|yoke)$/, /^neck/], [/^collarStand$/, /./]],
}
let zeroMark = null
function drawZeroMark() {
  const svg = $('#canvas svg'), g = view?.garment; if (!svg || !g || !zeroMark) return
  svg.querySelector('.zmark')?.remove()
  const rules = ZERO_MARK_EDGES[zeroMark.key]; if (!rules) return
  let d = ''
  for (const pc of g.pieces) {
    const l = g.layout?.[pc.id]; if (!l) continue
    const r = rules.find(([pr]) => pr.test(pc.id)); if (!r) continue
    for (const s of sampleEdges(pc, 3)) if (r[1].test(s.edge.id.split('.')[1])) d += 'M' + s.pts.map((p) => `${(p[0] + l.dx).toFixed(1)} ${(p[1] + l.dy).toFixed(1)}`).join('L')
  }
  if (!d) return
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  p.setAttribute('class', 'zmark'); p.setAttribute('d', d); p.setAttribute('fill', 'none'); p.setAttribute('stroke-width', '3.6'); p.setAttribute('stroke-linecap', 'round'); p.setAttribute('stroke-linejoin', 'round')
  svg.appendChild(p)
}
function setZeroMark(key) {
  clearZeroMark()
  zeroMark = { key, timer: setTimeout(clearZeroMark, window.__zeroMarkMs ?? 3000) }
  drawZeroMark()
}
function clearZeroMark() { if (!zeroMark) return; clearTimeout(zeroMark.timer); zeroMark = null; $('#canvas svg .zmark')?.remove() }
// 12/8 트랙 0-5: 행(from~to)이 스크롤 열의 아래 끝 지움(40px) · 위 끝에 걸리면 그만큼만 스크롤
function revealIn(from, to = from) {
  if (!from) return
  const sc = from.closest('.lp, .rp'); if (!sc) return
  const box = sc.getBoundingClientRect(), a = from.getBoundingClientRect(), b = to.getBoundingClientRect()
  const top = box.top + 8, bottom = box.bottom - 48
  if (b.bottom > bottom) sc.scrollTop += Math.min(b.bottom - bottom, a.top - top)
  else if (a.top < top) sc.scrollTop -= top - a.top
}
// 성적서 실패 · 경고 행의 `작업실에서 보기 →`: 작업실로 가서 관련 차이 행(카드)을 고르고 부위 펼침을 열고, 캔버스에서 그 조각으로 가서 곡선을 강조한다
function goFix(chk) {
  if (!view || view.empty) return
  const t = fixTarget(chk.id), item = itemKey()
  const part = item === 'shirt' && t.part === 'neck' ? 'collar' : item === 'tee' && t.part === 'collar' ? 'neck' : t.part
  const c = t.card && workCards().find((x) => x.key === t.card)
  const piece = PARTS_ITEM[item].find((x) => x[0] === part)?.[2]
  idleFrom = null
  cardSel = c ? c.id : null   // 12/8 트랙 0: 카드가 없는 항목(넥 등)으로 오면 전에 고른 카드 행을 풀어 강조가 하나만 남게
  partSel = part
  if (piece && view.garment.pieces.some((p) => p.id === piece)) selPiece = piece
  renderSpec(); renderParts(); renderPieces()
  setTab('work')
  // 화면 전환이 끝나 캔버스 크기가 잡힌 뒤에 조각으로 간다(크기 0이면 맞춤이 미뤄진다)
  let n = 0
  const go = () => {
    if (tab !== 'work' || $('#canvas').getBoundingClientRect().width < 20) { if (++n < 90) requestAnimationFrame(go); return }
    if (selPiece) canvas.focus(selPiece)
    canvas.highlight(c ? c.id : 0)
    // 12/8 트랙 0-2: 카드가 안 바뀌어(차이 0) 빨간 곡선이 없으면 그 곡선을 검정 굵은 선(본문 색 · 외곽선 2배)으로 3초 강조. 빨강은 여전히 바뀐 선만
    if (!(c && $(`#canvas svg [data-card="${c.id}"]`))) setZeroMark(c ? c.key : part)
    // 12/8 트랙 0-5: 강조 행(카드 행, 카드가 없으면 부위 행 + 펼친 줄)이 패널 아래 끝(옅게 지워지는 곳)에 걸리면 보이도록 그만큼만 스크롤
    const row = c ? $(`#cards .card[data-n="${c.id}"]`) : $(`#parts .part[data-part="${part}"]`)
    const body = !c && row?.nextElementSibling?.classList.contains('partd') ? row.nextElementSibling : row
    revealIn(row, body)
    row?.focus({ preventScroll: true })
    guide.say(lines.fixFrom(chk.name, STATUS[chk.status], c ? c.title : PARTS_ITEM[item].find((x) => x[0] === part)?.[1] || ''), { state: 'asking' })
  }
  requestAnimationFrame(go)
}
const supN = (n) => String(n).split('').map((d) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[+d]).join('')
function rowHtml(c, srcMap, gid, fnOf) {
  const tag = c.ref?.single ? '<em class="vtag">출처 1개 · 참고</em>' : ''
  const open = vOpen === c.id
  const srcs = (c.sources || []).map((id) => srcMap[id]).filter(Boolean)
  const fn = (c.sources || []).map(fnOf).filter(Boolean).map(supN).join('˒')
  const extra = []
  if (c.needCircMm) extra.push(['머리 통과', `늘린 넥 둘레 ≥ ${c.needCircMm}mm${c.bodyHeadMm ? ` (몸 머리 ${c.bodyHeadMm}mm)` : ''} · 밴드 ${fmtNum(c.bandMm)}mm → 필요 신축 ${fmtNum(c.value)}%`])
  if (c.ref) extra.push(['기준 범위', `${fmtNum(c.ref.min)}~${fmtNum(c.ref.max)}mm · 스펙 ${c.ref.n}개${c.ref.normalized ? ` · 가슴 비례 ${c.ref.ratioMin?.toFixed(3)}~${c.ref.ratioMax?.toFixed(3)}` : ''}`])
  if (c.id?.startsWith('P4.') && c.value != null) extra.push(['범위와 차이', `${c.value > 0 ? '+' : ''}${fmtNum(c.value)}mm`])
  if (c.note) extra.push(['메모', esc(c.note)])
  const detail = open ? `<div class="vdet"><dl>${[['기준', esc(c.expect || '판정 없음(정보)')], ['실측', checkValue(c)], ['판정', `${STATUS[c.status]}${c.basis === 'assumed' ? ' · 가정 근거라 실패 대신 경고까지' : ''}`], ['근거 등급', `${BASIS[c.basis] || c.basis}${srcs.length ? ' · ' + srcs.map((s) => `${s.id} ${esc(s.short)}${s.grade ? ` (${s.grade})` : ''}`).join(' / ') : ''}`], ...extra, c.meaning ? ['틀리면', esc(c.meaning)] : null, c.fix && c.status !== 'pass' ? ['고칠 것', esc(c.fix)] : c.fix ? ['고칠 때', esc(c.fix)] : null].filter(Boolean).map(([k, x]) => `<dt class="t-meta meta-ko">${k}</dt><dd>${x}</dd>`).join('')}</dl></div>` : ''
  // r4 B5: 실패 · 경고 행 끝에 `작업실에서 보기 →`(글자 링크). 행 버튼 안에 버튼을 넣지 않게 행 밖 같은 줄의 마지막 칸에 둔다
  const go = c.status === 'fail' || c.status === 'warn' ? `<button type="button" class="tlink vgo" data-fix="${esc(c.id)}">작업실에서 보기 →</button>` : '<span class="vgo-x" aria-hidden="true"></span>'
  return `<div class="vrow-w"><button type="button" class="vrow ${c.status}${open ? ' open' : ''}" data-id="${esc(c.id)}" data-g="${gid}" aria-expanded="${open}"><i class="vst">${STATUS[c.status]}</i><span class="vnm">${esc(c.name)}${fn ? `<sup>${fn}</sup>` : ''}${tag}</span><span class="vexp">${esc(c.expect || '')}</span><span class="vval t-data">${checkValue(c)}</span></button>${go}</div>${detail}`
}
let vOnlyDiff = false
async function renderVerify(C, g) {
  const rep = g.verification, shirt = isShirtView()
  if (!rep) { C.innerHTML = '<p class="emptynote">이 버전에는 검증 리포트가 없어요.</p>'; return }
  const srcMap = Object.fromEntries((rep.sources || []).map((s) => [s.id, s]))
  const s = rep.summary
  // 각주: 이 리포트에 나온 출처 순서대로 번호
  const used = []; for (const gr of rep.groups) for (const c of gr.checks) for (const id of c.sources || []) if (srcMap[id] && !used.includes(id)) used.push(id)
  const fnOf = (id) => used.indexOf(id) + 1
  // 그룹: 경고·실패를 위로, 통과는 접어 둔다(그룹 머리를 누르면 전부)
  const order = { fail: 0, warn: 1, info: 2, pass: 3 }
  const groups = rep.groups.map((gr) => { const n = (st) => gr.checks.filter((c) => c.status === st).length; return { ...gr, n: { pass: n('pass'), warn: n('warn'), fail: n('fail'), info: n('info') }, sorted: gr.checks.slice().sort((a, b) => order[a.status] - order[b.status]) } })
  const head = (gr) => `<button type="button" class="vgh" data-g="${gr.id}" aria-expanded="${vGroupOpen.has(gr.id)}"><b class="t-data">${gr.id}</b><span class="vgn">${esc(gr.name)}</span>${(() => { const t = gr.n.pass + gr.n.warn + gr.n.fail || 1; return `<i class="gbar" aria-hidden="true"><b class="p" style="width:${(gr.n.pass / t) * 100}%"></b><b class="w" style="width:${(gr.n.warn / t) * 100}%"></b><b class="f" style="width:${(gr.n.fail / t) * 100}%"></b></i>` })()}<span class="vgc t-data">${gr.n.pass}/${gr.n.pass + gr.n.warn + gr.n.fail}${gr.n.warn ? ` — 경고 ${gr.n.warn}` : ''}${gr.n.fail ? ` — 실패 ${gr.n.fail}` : ''}${gr.n.info ? ` — 정보 ${gr.n.info}` : ''}</span><i aria-hidden="true">${vGroupOpen.has(gr.id) ? '−' : '+'}</i></button>`
  // P4a 4(Spec Sheet 39793): 기준과 다른 값(경고 · 실패) 행 = 왼쪽 잉크 막대. '다른 값만 보기'를 켜면 그 행만, 그런 행이 없는 묶음은 숨긴다
  const nDiff = s.warn + s.fail, only = vOnlyDiff && nDiff > 0
  const body = (gr) => { if (only) return gr.sorted.filter((c) => c.status === 'warn' || c.status === 'fail').map((c) => rowHtml(c, srcMap, gr.id, fnOf)).join(''); const all = vGroupOpen.has(gr.id), list = all ? gr.sorted : gr.sorted.filter((c) => c.status === 'warn' || c.status === 'fail' || c.ref?.single || c.needCircMm || c.id === vOpen); return list.map((c) => rowHtml(c, srcMap, gr.id, fnOf)).join('') + (!all && list.length < gr.checks.length ? `<button type="button" class="vmore t-meta meta-ko" data-g="${gr.id}">나머지 ${gr.checks.length - list.length}개 보기</button>` : '') }
  const b5 = rep.groups.find((x) => x.id === 'B')?.checks.find((c) => c.needCircMm)
  const gold = shirt ? await goldenData() : null
  if (outKind !== 'verify') return
  C.innerHTML = `<div class="vwrap">
      <div class="vtop t-meta meta-ko"><span>정보 ${s.info}개는 판정 없이 참고 — 근거 출처 ${used.length}개 — 줄을 누르면 기준 · 실측 · 출처가 펼쳐져요</span>${b5 ? `<span>머리 통과: 늘린 넥 둘레 ≥ ${b5.needCircMm}mm → 립 신축 ${fmtNum(b5.value)}% (기준 ${esc(b5.expect)})</span>` : ''}</div>
      <p class="dfbar"><span class="t-meta meta-ko">${nDiff ? `기준과 다른 값 ${nDiff}개 — 왼쪽 막대` : '기준과 다른 값 없음'}</span>${nDiff ? `<button type="button" class="tlink dfonly${only ? ' on' : ''}" aria-pressed="${only}">다른 값만 보기</button>` : ''}</p>
      ${gold && !only ? goldenHtml(gold) : ''}
      ${groups.filter((gr) => !only || gr.n.warn + gr.n.fail).map((gr) => `<section class="vgroup${vGroupOpen.has(gr.id) ? ' all' : ''}" data-g="${gr.id}">${head(gr)}<div class="vrows">${body(gr)}</div></section>`).join('')}
      <p class="vfoot t-meta meta-ko">${used.map((id, i) => `<span class="fn">${supN(i + 1)} ${esc(srcMap[id].short)}${i < used.length - 1 ? ' —' : ''}</span>`).join(' ')}</p>
    </div>`
  { const tb = C.querySelector('.dfonly'); if (tb) tb.onclick = () => { vOnlyDiff = !vOnlyDiff; keepScroll(() => renderVerify(C, g)); requestAnimationFrame(() => setTimeout(() => C.querySelector('.dfonly')?.focus({ preventScroll: true }), 60)) } }
  C.querySelectorAll('.vgh, .vmore').forEach((b) => (b.onclick = () => { const id = b.dataset.g; if (vGroupOpen.has(id)) vGroupOpen.delete(id); else vGroupOpen.add(id); keepScroll(() => renderVerify(C, g)) }))
  C.querySelectorAll('.vrow').forEach((b) => (b.onclick = () => { vOpen = vOpen === b.dataset.id ? null : b.dataset.id; keepScroll(() => renderVerify(C, g)) }))
  const allChecks = rep.groups.flatMap((gr) => gr.checks)
  C.querySelectorAll('.vgo').forEach((b) => (b.onclick = () => { const chk = allChecks.find((x) => x.id === b.dataset.fix); if (chk) goFix(chk) }))
  snapFold()
}
// 성적서 · 재단표 본문의 아래 끝(r2 1-5 · Q3): 스크롤 영역이 줄 중간에서 잘리지 않게, 영역 높이를 마지막으로 온전히 들어가는 줄의 아래에 맞춘다
function snapFold() {
  const C = $('#outCenter'); if (!C) return
  C.style.maxHeight = ''
  if (tab !== 'out' || (outKind !== 'verify' && outKind !== 'cut') || C.scrollHeight <= C.clientHeight + 1) return
  const top = C.getBoundingClientRect().top, avail = C.clientHeight
  let best = 0
  for (const e of C.querySelectorAll('.vtop, .vgh, .vrow-w, .vmore, .vdet, .fn, .ct-h, .ct-r, .ggrid, .glegend, .gpom')) { const b = e.getBoundingClientRect().bottom - top + C.scrollTop; if (b <= avail - 2 && b > best) best = b }
  if (best > avail * 0.6) C.style.maxHeight = Math.ceil(best + 1) + 'px'
}
addEventListener('resize', () => requestAnimationFrame(() => { snapFold(); renderChip(); if (tab === 'sil') silCredit() }))
function keepScroll(fn) { const w = $('#outCenter'), y = w?.scrollTop || 0; Promise.resolve(fn()).then(() => { const w2 = $('#outCenter'); if (w2) w2.scrollTop = y }) }   // r2: 스크롤은 성적서 본문(#outCenter)이 한다
// Simon 대조(셔츠): test/shirt.mjs 골든 비교를 앱 스타일로 다시 그린다. 회색 굵은 선 = FreeSewing Simon, 검정 가는 선 = 우리 엔진
function goldenHtml(G) {
  const cell = (c) => {
    const pts = [...c.simon, ...c.ours], xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), pad = Math.max(x1 - x0, y1 - y0, 40) * 0.12
    const d = (l) => 'M' + l.map((p) => p.join(' ')).join('L')
    return `<figure class="gcell"><svg viewBox="${x0 - pad} ${y0 - pad} ${x1 - x0 + 2 * pad} ${y1 - y0 + 2 * pad}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><path class="gs" d="${d(c.simon)}"/><path class="go" d="${d(c.ours)}"/></svg><figcaption><span>${esc(c.name)}</span><b>${c.maxMm.toFixed(1)}<small>mm</small></b></figcaption></figure>`
  }
  const worst = Math.max(...G.bodies.map((b) => b.curveMax))
  const pom = Object.keys(G.tol).map((k) => { const vals = G.bodies.map((b) => b.diffs[k]); const mx = vals.reduce((a, x) => (Math.abs(x) > Math.abs(a) ? x : a), 0); return [G.names[k], mx, G.tol[k]] })
  return `<section class="vgold"><div class="vgh static"><b>S</b><span class="vgn">Simon 대조</span><span class="vgc t-meta meta-ko">FreeSewing Simon(MIT)과 같은 몸으로 그린 곡선 · ${G.bodies.length}벌 최대 ${worst.toFixed(1)}mm (기준 ≤ ${G.curveTolMm}mm)${G.note ? ` · ${esc(G.note)}` : ''}</span></div>
    <div class="ggrid">${G.curves.map(cell).join('')}</div>
    <div class="glegend t-meta meta-ko"><span><i class="gs"></i>Simon 4.10.2</span><span><i class="go"></i>LUNAREA 엔진</span><span>designer-m · 곡선 사이 최대 거리</span></div>
    <div class="gpom">${pom.map(([n, mx, t]) => `<div class="block"><span>${esc(n)}</span><b>${mx > 0 ? '+' : mx < 0 ? '−' : ''}${Math.abs(mx).toFixed(1)}</b><small>± ${t}</small></div>`).join('')}</div></section>`
}

// ---------- 시작: 01 품목 · 02 원단 · 03 실측 · 04 확인 ----------
// 품목(tee · shirt)마다 치수(vals)·원단(fabricId)을 따로 둔다. wiz.vals · wiz.fabricId · wiz.fabricPicked는 지금 품목의 것
const wiz = { step: 0, size: 'M', sizeFill: '', sizeM: null, sizeChest: null, item: 'tee', bodyId: null, fit: null, base: null, own: false, err: '', sel: 0, view: 'both', more: false, sleeveMode: 'shoulder', opts: { ...SHIRT_OPTS_DEFAULT },
  _vals: { tee: {}, shirt: {} }, _fab: { tee: 'cot-sj-170', shirt: SHIRT_FAB_DEFAULT }, _picked: { tee: false, shirt: false },
  get vals() { return this._vals[this.item] }, set vals(v) { this._vals[this.item] = v },
  get fabricId() { return this._fab[this.item] }, set fabricId(v) { this._fab[this.item] = v },
  get fabricPicked() { return this._picked[this.item] }, set fabricPicked(v) { this._picked[this.item] = v } }
const FIELDS = [
  ['chestHalfCm', '가슴단면', true, '옷을 평평하게 펼치고, 겨드랑이 높이에서 한쪽 끝~끝 폭을 잽니다.'],
  ['lengthCm', '총장', true, '뒤쪽 목과 어깨가 만나는 점(목옆점)에서 밑단까지 길이입니다.'],
  ['shoulderCm', '어깨너비', false, '어깨 봉제선 끝에서 반대편 끝까지. 넓을수록 드롭 숄더(오버핏)가 됩니다.'],
  ['hemHalfCm', '밑단단면', false, '밑단 끝~끝 폭. 가슴단면과 같으면 일자, 작으면 아래가 좁아집니다.'],
  ['bicepsHalfCm', '소매통', false, '겨드랑이 바로 아래에서 소매를 가로로 잰 폭입니다.'],
  ['sleeveLengthCm', '소매길이', false, '소매 맨 윗점에서 소매 끝까지 길이입니다.'],
  ['sleeveOpeningHalfCm', '소매단', false, '소매 끝 폭. 소매통보다 넓어도 됩니다(플레어).'],
]
// 품목에 따라 달라지는 것은 아래 네 함수로만 읽는다(티셔츠는 예전과 같은 값)
const isShirt = () => wiz.item === 'shirt'
/** 지금 화면에 보이는 치수 칸 [키, 이름, 필수, 재는 법]. 셔츠는 기본 8칸 + "자세히" 8칸, ④는 소매길이/화장 전환 */
function fieldsOf() {
  if (!isShirt()) return FIELDS
  const base = SHIRT_FIELDS.map((f) => (f[0] === 'sleeveLengthCm' && wiz.sleeveMode === 'cb' ? SHIRT_FIELD_CB : f))
  return wiz.more ? [...base, ...SHIRT_FIELDS_MORE] : base
}
const allKeys = () => (isShirt() ? [...SHIRT_FIELDS, ...SHIRT_FIELDS_MORE, SHIRT_FIELD_CB] : FIELDS).map((f) => f[0])
function limitsOf() { return isShirt() ? SHIRT_LIMITS : LIMITS }
function requiredOf() { return isShirt() ? SHIRT_REQUIRED.map((k) => (k === 'sleeveLengthCm' && wiz.sleeveMode === 'cb' ? 'sleeveFromCbCm' : k)) : ['chestHalfCm', 'lengthCm'] }
const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥', '⑦', '⑧', '⑨', '⑩', '⑪', '⑫', '⑬', '⑭', '⑮', '⑯']
const ITEM_NAME = { tee: '티셔츠', shirt: '셔츠' }
const TITLES = ['누구의 옷을 만들까요?', '어떤 원단인가요?', '치수를 알려 주세요.', '이대로 만들까요?']
const HINTS = [
  '',
  '원단 무게(g/㎡)가 클수록 두껍고 처짐이 적어요.',   // P4c: 뒷문장 '모르면 레귤러 저지로 두세요.' 지움
  '옷을 평평하게 펼쳐 완성선 기준으로 재요(cm). 필수는 가슴단면과 총장이에요.',
  '입력한 값은 그대로, 비운 값은 추천값으로 만들어요. 만든 뒤에는 작업실에서 원형과 비교하며 다듬을 수 있어요.',
]
const hintOf = (i) => (i === 0 ? (shirtOn() ? '몸과 품목을 골라요. 셔츠는 고른 몸의 크기로 시작해요.' : '니트 티셔츠를 만들 수 있어요. 드레스 셔츠는 제도 엔진을 준비하고 있어요.')
  : i === 1 && isShirt() ? '셔츠는 늘어나지 않는 우븐 원단으로 만들어요. 얇고 매끈하면 브로드클로스, 도톰하면 옥스포드예요.' : HINTS[i])
const STEP_NAMES = ['품목', '원단', '실측', '확인']
const FAB_IDS = ['cot-sj-140', 'cot-sj-170', 'cot-sj-220', 'cot-sj-270']
let lastStepShown = -1
// 갈래 W: 몸(남·여)과 셔츠 핏. wiz.bodyId = 시작에서 고른 몸(null이면 지금 몸), wiz.fit = 고른 핏(null = 직접 잰 치수), wiz.base = 핏의 전체 입력(화면 칸에 없는 진동·스탠드 등 포함)
// 품목 표준 몸: 티·셔츠 모두 designer-m(engine/body/presets.mjs DEFAULT_BODY, 표준 레귤러 M의 기준 몸). 여 몸은 시작에서 직접 고를 때만
const stdBodyOf = () => 'designer-m'
// Q 12/15: 몸 목록은 /api/state(view.bodies)에서 온다. 상태를 못 받았으면 /api/bodies를 따로 받아 둔 것을 쓰고, 그것도 없으면 받으러 간다(받으면 시작 화면을 다시 그림).
//   전에는 빈 측정값 {}으로 대신해 '여유 NaNcm'가 보이고 '다음'이 꺼졌다
function ensureBodies() {
  if (bodiesAsk || (view?.bodies?.length) || bodiesCache.length) return
  bodiesAsk = getJson('/api/bodies').then((bs) => { if (Array.isArray(bs) && bs.length) { bodiesCache = bs; if (tab === 'start') renderStart(false) } }).catch(() => {}).finally(() => { bodiesAsk = null; if (!bodiesCache.length && !view?.bodies?.length) setTimeout(ensureBodies, 4000) })
}
const wizBody = () => { const bs = view?.bodies?.length ? view.bodies : bodiesCache, id = wiz.bodyId || (wiz.fresh ? stdBodyOf(wiz.item) : view?.bodyId) || 'designer-m'; if (!bs.length) ensureBodies(); return bs.find((b) => b.id === id) || bs[0] || { id: 'designer-m', sex: 'm', measurements: {} } }
// ---------- 12/11 N1 사이즈 먼저 고르기(03 실측 맨 위): 고르면 칸이 그 사이즈의 KS 그레이딩 값으로(POST /api/size-input, 상태 불변). M = 예전 흐름 그대로(사이즈 표시 없음) ----------
// wiz.size 고른 사이즈 · wiz.sizeM M일 때의 칸·기준(다른 사이즈를 고를 때 그레이딩 출발점, M으로 돌아오면 되돌림) · wiz.sizeFill 채운 직후 칸(고쳤는지 판정) · wiz.sizeChest 사이즈별 가슴단면(칩)
const sizeSnap = () => JSON.stringify(allKeys().filter((k) => wiz.vals[k] !== undefined && wiz.vals[k] !== '').map((k) => [k, String(wiz.vals[k])]))
const sizeEdited = () => wiz.size !== 'M' && wiz.sizeFill !== sizeSnap()
function sizeReset() { sizeSeq++; wiz.size = 'M'; wiz.sizeM = null; wiz.sizeChest = null; wiz.sizeFill = sizeSnap() }   // Q 12/15: 오는 중인 사이즈 응답도 버린다
/** M 상태의 전체 입력(그레이딩 출발점): 티 = 표준 M 전체 키 + 칸 값, 셔츠 = 핏 입력(+칸 값) */
const sizeBaseM = () => {
  if (wiz.sizeM) return wiz.sizeM.input
  const i = isShirt() ? shirtInput() : { ...MAIN_START, ...wizInput() }
  return Number(i.chestHalfCm) > 0 ? i : isShirt() ? shirtFit(wizBody(), 'regular').input : { ...MAIN_START }   // 빈 칸(직접 재기)에서 고르면 표준의 그 사이즈
}
const SIZE_KEYS = (inp) => Object.fromEntries(Object.entries(inp).filter(([k]) => allKeys().includes(k)).map(([k, v]) => [k, String(v)]))
// Q 12/15 사이즈 고르기 경쟁: 응답 순서를 보지 않아 XXL → XS → L을 0.7초 간격으로 누르면 늦게 온 XXL이 마지막 고른 값을 덮었다(M은 요청 없이 바로 적용돼 그 뒤 XXL 응답이 이김, Render에서 2/2 재현).
//   누를 때마다 번호(M · 같은 사이즈 다시 누름 포함)를 올리고, 응답이 왔을 때 마지막 번호가 아니면 버린다
async function pickSize(s, { focus } = {}) {
  if (!SIZE_ORDER.includes(s)) return
  const my = ++sizeSeq   // 지금 누른 것이 마지막 — 아직 오는 중인 앞 사이즈 응답은 버린다(아래에서 바로 돌아가도)
  if (s === wiz.size && !sizeEdited()) return
  const shirt = isShirt()
  if (wiz.size === 'M' && !wiz.sizeM) wiz.sizeM = { vals: { ...wiz.vals }, base: wiz.base, input: sizeBaseM() }
  if (s === 'M') { wiz.vals = { ...wiz.sizeM.vals }; wiz.base = wiz.sizeM.base; wiz.size = 'M'; wiz.sizeM = null }
  else {
    const r = await post('/api/size-input', { item: shirt ? 'shirt' : 'tee', input: wiz.sizeM.input, options: shirt ? shirtOptions() : undefined, size: s, bodyId: wizBody().id }).catch(() => null)   // 12/11 D2 결정 15: 여 몸이면 깃 걸음 1cm
    if (my !== sizeSeq) return   // Q 12/15: 그 사이 다른 사이즈를 골랐다 — 늦게 온 응답
    if (!r?.ok) { guide.say(lines.error.generic(r?.error || '사이즈 값을 받지 못했어요'), { state: 'error' }); return }
    wiz.base = r.input   // 티도 칸에 없는 키(넥·진동·sizeLabel·sizeAdj)를 base에 둔다(만들기에서 합침)
    wiz.vals = SIZE_KEYS(r.input); wiz.size = s
    if (shirt && wiz.sleeveMode === 'cb' && r.input.sleeveLengthCm != null) { wiz.vals.sleeveFromCbCm = String(+(r.input.sleeveLengthCm + shirtFill(r.input).shoulderCm / 2).toFixed(1)); delete wiz.vals.sleeveLengthCm }   // 화장으로 재는 중이면 화장 칸으로
  }
  wiz.sizeFill = sizeSnap(); wiz.err = ''; sumKey = ''
  renderLeft(); drawFlat(); updateNext(); syncProg()
  saySize($('#startLeft'), `${s} 사이즈 값으로 채웠어요. 가슴단면 ${wiz.vals.chestHalfCm ?? '—'}cm`)
  syncSizeState(); if (badKeys().length) guide.say(badLine(), { state: 'asking' })   // 12/11 R4b: 그 사이즈를 못 만들면 바로 이유(경고)
  else if (guide.state === 'asking') guide.say(needLine() || '', needLine() ? { state: 'asking' } : undefined)   // 12/15 N2: 범위 밖 값(예: 999)을 넣은 채 사이즈를 고르면 값은 사이즈 값으로 바뀌는데 '36~90cm 안에서' 경고가 남았다
  if (focus) $(`#sizePick [data-size="${s}"]`)?.focus({ preventScroll: true })
}
/** 사이즈별 가슴단면(칩: 고른 사이즈와의 차이). M 기준 입력이 같으면 다시 받지 않는다 */
let sizeChestKey = ''
async function loadSizeChest() {
  const shirt = isShirt(), input = sizeBaseM(), key = JSON.stringify([shirt, input])
  if (key === sizeChestKey && wiz.sizeChest) return
  sizeChestKey = key
  const rs = await Promise.all(SIZE_ORDER.map((s) => post('/api/size-input', { item: shirt ? 'shirt' : 'tee', input, options: shirt ? shirtOptions() : undefined, size: s, bodyId: wizBody().id }).catch(() => null)))
  if (key !== sizeChestKey) return
  wiz.sizeChest = Object.fromEntries(SIZE_ORDER.map((s, i) => [s, rs[i]?.ok ? rs[i].input.chestHalfCm : null]))
  const el = $('#sizePick'); if (!el || tab !== 'start' || wiz.step < 2) return
  el.outerHTML = sizePickHtml({ sel: wiz.size, chest: wiz.sizeChest, edited: sizeEdited(), ro: wiz.step === 3, unisex: wizBody().sex === 'f' })
  if (wiz.step === 2) wireSizePick($('#startLeft'), pickSize)
}
// 12/11 R4b: 고른 사이즈의 그레이딩 값이 입력 범위 밖이면(예: 여 셔츠 XS 칼라 29.6 < 30) '다음'이 막힌 이유를 한 줄로
const fieldName = (k) => ((isShirt() ? [...SHIRT_FIELDS, ...SHIRT_FIELDS_MORE, SHIRT_FIELD_CB] : FIELDS).find((f) => f[0] === k)?.[1] || k)
function badLine() {
  const k = badKeys()[0]; if (!k) return ''
  return wiz.size !== 'M' && !sizeEdited() ? `${wiz.size}는 만들 수 없어요 — ${fieldName(k)} ${wiz.vals[k]}cm가 입력 범위(${limText(k)}) 밖이에요. 다른 사이즈를 고르거나 값을 고쳐 주세요.` : lines.dimRange(fieldName(k), limText(k))
}
function syncSizeState() { const st = $('#szpState'); if (!st) return; const ed = sizeEdited(), k = !ed && wiz.size !== 'M' ? badKeys()[0] : null; if (k) { st.innerHTML = `<b>${wiz.size} 만들 수 없음</b> · ${fieldName(k)} ${wiz.vals[k]}cm 범위 밖`; return } st.innerHTML = ed ?'<b>직접 입력</b> · 고른 사이즈 표시만 남김' : `<b>KS ${wiz.size} 값</b> · 가슴 호칭 ${{ XS: 85, S: 90, M: 95, L: 100, XL: 105, XXL: 110 }[wiz.size]}` }
function setFit(fit) {
  sizeSeq++   // Q 12/15: 핏 · 몸을 바꾸면 오는 중인 사이즈 응답은 버린다
  if (wiz.size !== 'M' && wiz.sizeM) { wiz.size = 'M'; wiz.sizeM = null; wiz.sizeChest = null }   // 12/11 N1: 핏·몸을 바꾸면 M부터 다시
  if (!fit) { wiz.fit = null; wiz.base = null; wiz.vals = {}; wiz.opts.buttons = SHIRT_OPTS_DEFAULT.buttons; sumKey = ''; return }
  const f = shirtFit(wizBody(), fit), ks = allKeys()
  wiz.sleeveMode = 'shoulder'; wiz.fit = f.fit; wiz.base = f.input; wiz.opts.buttons = f.input.buttons; wiz.err = ''; sumKey = ''
  wiz.vals = Object.fromEntries(Object.entries(f.input).filter(([k]) => ks.includes(k)).map(([k, v]) => [k, String(v)]))
}
/** 셔츠인데 핏도 치수도 없으면 지금 몸의 레귤러로 채운다(몸을 누르지 않아도, 사용자 결정 12/4). 직접 재기를 골랐거나 메인 컷 치수가 있으면 그대로 */
function fillFit() {
  if (!isShirt() || !shirtOn() || wiz.fit || wiz.own || Object.keys(wiz.vals).length || !(view?.bodies?.length || bodiesCache.length)) return false
  setFit('regular'); return true
}
function pickBody(id) {
  wiz.bodyId = id
  if (isShirt()) setFit(wiz.fit && fitIds(sexOf(wizBody())).includes(wiz.fit) ? wiz.fit : 'regular')
  renderLeft(); drawShirtCard(); updateNext(); $(`#bodyPick [data-v="${id}"]`)?.focus({ preventScroll: true })
  guide.say(fitLines.body(wizBody(), isShirt()))
}
function pickFit(fit) { wiz.own = !fit; setFit(fit || null); renderLeft(); drawShirtCard(); updateNext(); $(`#fitPick [data-v="${fit || ''}"]`)?.focus({ preventScroll: true }); guide.say(fit ? fitLines.fit(SHIRT_FITS[sexOf(wizBody())][fit]) : fitLines.own) }
/** 01 셔츠 카드 = 고른 몸 · 핏의 플랫(같은 축척이라 핏마다 크기 차이가 그대로 보인다) */
function drawShirtCard() { const t = $('#q .pick[data-pick="shirt"] .thumb:not(.g3d)'); if (t) t.innerHTML = shirtCardSvg() }   // 재작업 R1: 셔츠 카드가 3D 그림(.g3d)이면 그대로 둔다
const shirtCardSvg = () => (wiz.fit ? fitCard(wizBody(), wiz.fit, { pad: 120 }) : shirtFlatSvg(STD_SHIRT_FLAT, { view: 'front', pad: 120 }))
function bodyPickHtml() {
  const cur = wizBody().id, bs = (view?.bodies?.length ? view.bodies : bodiesCache).slice().sort((a) => (a.sex === 'f' ? -1 : 1))
  return `<div class="bpick" id="bodyPick" role="radiogroup" aria-label="몸">${bs.map((b) => { const on = b.id === cur, [h, m] = String(b.short).split(' · '); return `<button type="button" role="radio" data-v="${b.id}" class="${on ? 'on' : ''}" aria-checked="${on}" tabindex="${on ? 0 : -1}"><b>${b.sex === 'f' ? '여' : '남'}</b><small>${esc(h.replace(/^[여남] /, ''))} · ${esc(m || '')}</small></button>` }).join('')}</div>`
}
function fitPickHtml() {
  if (!isShirt() || !shirtOn()) return ''
  const sex = sexOf(wizBody()), T = SHIRT_FITS[sex]
  const row = (v, name, line, r) => { const on = (wiz.fit || '') === v; return `<button type="button" role="radio" data-v="${v}" class="${on ? 'on' : ''}" aria-checked="${on}" tabindex="${on ? 0 : -1}"><b>${name}</b><span>${line}</span><small class="t-data">${r}</small></button>` }
  return `<div class="fitp"><div class="fitpick" id="fitPick" role="radiogroup" aria-label="핏">${fitIds(sex).map((id) => { const i = shirtFit(wizBody(), id).input; const ez = i.chestHalfCm * 2 - wizBody().measurements.chest / 10; return row(id, T[id].name, T[id].line, Number.isFinite(ez) ? `여유 ${ez.toFixed(1)}cm` : '몸 치수 받는 중') }).join('')}${row('', '직접 재기', '가진 옷의 치수로', '')}</div><p class="fitnote">${esc(wiz.fit ? fitNote(sex, wiz.fit) : fitLines.ownNote)}</p></div>`
}
function recommended() {
  if (isShirt()) return shirtFill({ ...(wiz.base || {}), ...wizInput() })
  const v = wizInput(), c = v.chestHalfCm, l = v.lengthCm
  const { m } = normalize({ chestHalfCm: c > 0 ? c : STD.chestHalfCm, lengthCm: l > 0 ? l : STD.lengthCm, shoulderCm: v.shoulderCm, bicepsHalfCm: v.bicepsHalfCm })
  const r = (mm) => +(mm / 10).toFixed(1)
  return { chestHalfCm: r(m.chestHalf), lengthCm: r(m.length), shoulderCm: r(m.shoulder), hemHalfCm: r(m.hemHalf), bicepsHalfCm: r(m.bicepsHalf), sleeveLengthCm: r(m.sleeveLength), sleeveOpeningHalfCm: r(m.sleeveOpeningHalf) }
}
function wizInput() { const input = {}, bad = badKeys(); for (const k of allKeys()) { const n = numOf(wiz.vals[k]); if (Number.isFinite(n) && !bad.includes(k)) input[k] = n } return input }
// 셔츠 → 엔진에 넘길 입력·옵션(shirt-v1 2-1·7-2). 화장으로 쟀으면 소매길이 = 화장 − 어깨너비 / 2
function shirtInput() { const v = { ...(wiz.base || {}), ...wizInput() }; if (v.sleeveFromCbCm != null) { v.sleeveLengthCm = +(v.sleeveFromCbCm - shirtFill(v).shoulderCm / 2).toFixed(1); delete v.sleeveFromCbCm } return v }
const shirtOptions = () => ({ backStyle: wiz.opts.backStyle, cuffStyle: wiz.opts.cuffStyle, ...(wiz.opts.hemStyle === 'curved' ? { hemStyle: 'curved' } : {}), buttons: wiz.opts.buttons })   // 직선 밑단(기본)은 보내지 않는다(엔진도 기본은 options에 안 적음)
// 셔츠 엔진이 연결됐는지: 읽기 전용 미리보기에 item을 붙여 보내 셔츠 Garment가 돌아오는지만 본다(상태는 바뀌지 않는다). null 모름 · true 연결 · false 아직 없음
let shirtEngine = null
// 12/15: 서버가 바쁘거나 늦으면(웹 무료 서버) '엔진 없음'으로 굳히지 않는다 — 된 것만 기억하고, 바쁨·끊김은 쉬었다 3번까지 다시 묻는다
async function shirtEngineReady() {
  if (shirtEngine) return true
  const S = SHIRT_STD
  for (let i = 0; i < 3; i++) {
    const r = await post('/api/preview', { item: 'shirt', input: { collarCm: S.collarCm, chestHalfCm: S.chestHalfCm, lengthCm: S.lengthCm, sleeveLengthCm: S.sleeveLengthCm } }).catch(() => null)
    if (r?.garment?.item === 'shirt') return (shirtEngine = true)
    if (r && r.ok === false && !r.busy) return false   // 서버가 분명히 '셔츠 못 그림'이라고 답한 경우만 엔진 없음
    await new Promise((res) => setTimeout(res, 1500 * (i + 1)))
  }
  return null   // 끝내 답이 없음 = 서버가 바쁨(엔진 없음과 구분)
}
const shirtNotReadySay = (ok) => guide.say(ok === null ? '서버가 잠시 바빠요. 몇 초 뒤 다시 눌러 주세요.' : lines.shirt.noEngine, { state: 'asking' })
const fabOf = () => fabrics.find((x) => x.id === wiz.fabricId)
const fabShort = (f) => f.name.replace(/^면 /, '')
// 니트 스와치(r3 2-3): 조용한 저지 겉면 — 세로 골(wale)을 이루는 V 코가 낮은 대비의 회색으로 놓인다. 정보는 무게 하나:
// 무거울수록 코가 촘촘하고(간격 11 → 6.5px) 진하다(선 16 → 40%, 바탕 3 → 11%). 예전 지그재그(가로로 이어진 고대비 선)는 무아레처럼 보여 버렸다.
// 무늬는 화면 px 기준(viewBox 없음)이라 타일이 커져도 코 크기는 그대로다
function knitSvg(f, i) {
  const t = Math.max(0, Math.min(1, (f.gsm - 140) / 130))
  const w = +(11 - 4.5 * t).toFixed(2), h = +(w * 0.82).toFixed(2), sw = +(1.1 + 0.5 * t).toFixed(2), op = +(0.16 + 0.24 * t).toFixed(2), bg = +(0.03 + 0.08 * t).toFixed(3)
  const d = `M${(w * 0.2).toFixed(2)} ${(h * 0.14).toFixed(2)}L${(w * 0.5).toFixed(2)} ${(h * 0.9).toFixed(2)}L${(w * 0.8).toFixed(2)} ${(h * 0.14).toFixed(2)}`
  return `<svg width="100%" height="100%" aria-hidden="true"><defs><pattern id="kp${i}" width="${w}" height="${h}" patternUnits="userSpaceOnUse"><path d="${d}" fill="none" stroke="#0E0E0E" stroke-width="${sw}" stroke-opacity="${op}" stroke-linejoin="round" stroke-linecap="round"/></pattern></defs><rect width="100%" height="100%" fill="#0E0E0E" fill-opacity="${bg}"/><rect width="100%" height="100%" fill="url(#kp${i})"/></svg>`
}
// 재작업 R3: 02 원단 질감 판 = 원단 종류에 맞는 실사(무료 라이선스, 출처 app/media/fabric/CREDITS.md). 목록에 없거나 못 불러오면 SVG 결 무늬
const FAB_PHOTO = new Set(['cot-sj-140', 'cot-sj-170', 'cot-sj-220', 'cot-sj-270', 'cot-broad-110', 'cot-oxford-140'])
const thick = (gsm) => (gsm < 150 ? 1 : gsm < 190 ? 2 : gsm < 240 ? 3 : 4)
/** 02에 보일 원단: 티셔츠 = 니트 4단계, 셔츠 = 우븐 프리셋(엔진이 presets.json에 넣으면 나온다. 없으면 빈 목록) */
function fabricChoices() {
  const byIds = (ids) => ids.map((id) => fabrics.find((f) => f.id === id)).filter(Boolean)
  if (isShirt()) return fabrics.filter(isShirtFabric).sort((a, b) => a.gsm - b.gsm)   // 엔진 presets.json의 우븐(items: ['shirt'])을 그대로. 심지(trim)는 서버가 뺀다
  const l = byIds(FAB_IDS); return l.length ? l : fabrics.filter((f) => !isShirtFabric(f)).slice(0, 4)
}
function areaOf(g) {
  let a = 0
  for (const p of g.pieces) {
    const o = p.outline, pts = []
    for (let i = 0; i < o.length; i++) {
      const p0 = o[(i + o.length - 1) % o.length], p1 = o[i]
      if (p1.cp1 && p1.cp2) { for (let t = 1; t <= 12; t++) { const s = t / 12, q = 1 - s; pts.push([q * q * q * p0.x + 3 * q * q * s * p1.cp1.x + 3 * q * s * s * p1.cp2.x + s * s * s * p1.x, q * q * q * p0.y + 3 * q * q * s * p1.cp1.y + 3 * q * s * s * p1.cp2.y + s * s * s * p1.y]) } }
      else pts.push([p1.x, p1.y])
    }
    let s = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; s += x1 * y2 - x2 * y1 }
    a += Math.abs(s) / 2
  }
  return a / 1e6 // mm² → m²
}
let sumKey = '', sumSeq = 0, sumHtml = ''
async function updateFabSum() {
  const box = $('#fabsum'); if (!box) return
  const f = fabOf(); if (!f) return
  const shirt = isShirt()
  const input = shirt ? shirtInput() : { ...recommended(), ...wizInput() }
  const key = wiz.item + JSON.stringify(input) + f.id + (shirt ? JSON.stringify(wiz.opts) : '')
  if (key === sumKey) { box.innerHTML = sumHtml; return }
  sumKey = key
  const seq = ++sumSeq
  const r = await post('/api/preview', shirt ? { item: 'shirt', input, options: shirtOptions() } : { input }).catch(() => null)
  const b2 = $('#fabsum'); if (!b2 || seq !== sumSeq || !r?.ok) return
  if (shirt && r.garment?.item !== 'shirt') return
  const a = areaOf(r.garment)
  sumHtml = `<span>${IC.scale}원단 ${a.toFixed(2)}㎡</span><span>약 ${Math.round(a * f.gsm)}g</span>`
  b2.innerHTML = sumHtml
}
function pastBlocks() {
  const f = fabOf(), fabOk = f && (wiz.step > 1 || wiz.fabricPicked)
  let h = ''
  if (wiz.step > 0) h += `<button type="button" class="block" data-go="0"><small>${isShirt() ? IC.shirtS : IC.teeS}품목</small>${ITEM_NAME[wiz.item]}</button>`
  if (wiz.step > 1) h += `<button type="button" class="block" data-go="1"><small>${IC.layers}원단</small>${fabOk ? esc(fabShort(f)) : '—'}</button>`
  return h ? `<div class="past">${h}</div>` : ''
}
// 시작 01·02 오른쪽 열(r2 1-1): 고른 품목의 요약을 키 … 값 행으로 — 조각 수 · 원단 종류 · 예상 원단 면적 · 기준 샘플.
// 조각 수와 면적은 기준 샘플(표준 M)을 엔진 미리보기(/api/preview, 읽기 전용)로 그려서 센다. 엔진이 없으면 그 칸은 —
function specSheet() {
  const f = fabOf(), shirt = isShirt()
  const kind = shirt ? '우븐' : '니트'
  const rows = [['품목', shirt ? '드레스 셔츠' : '니트 티셔츠'], ['패턴', '<span id="sumPieces">—</span>'],
    ['원단', wiz.step === 1 && f ? `${kind} — ${esc(fabShort(f))} <small class="t-data">${f.gsm} g/㎡</small>` : kind],
    ['예상 원단 면적', '<span id="sumArea">—</span>'], ['기준 샘플', shirt ? (wiz.fit ? esc(fitLabel(wizBody(), wiz.fit)) : '표준 레귤러 드레스 셔츠 M') : '표준 레귤러 크루넥 M'],
    // r3 2-3: 02에서는 몸 · 출력 행과 조각 아이콘을 빼고(01에서 이미 본 것) 그 자리에 고른 원단 사양을 둔다 — 열이 화면 높이를 넘지 않게
    ...(wiz.step === 0 && !shirt ? [['출력', shirt ? '1:1 패턴 · 재단표 · 검증 · 3D' : '1:1 패턴 · 검증 · 3D']] : [])]
  return `<dl class="spec6">${kvRows(rows)}</dl>${wiz.step === 0 ? shirt && shirtOn() ? '' : '<div class="sumpieces" id="sumThumbs" aria-hidden="true"></div>' : '<section class="fabspec" id="fabSpec" aria-live="polite"></section>'}`
}
// 고른 원단 사양(r3 2-3): 무게 · 두께 · 신축 · 굽힘 강성(처짐). 값은 엔진이 돌려준 것만 쓴다 —
// 무게 · 두께 · 신축 = engine/fabric/presets.json(읽기 전용 /api/preview의 garment.fabric), 굽힘 강성 = engine/sim/material.mjs fabricSI(시뮬이 실제로 쓰는 SI 값). 못 읽으면 블록을 비운다(지어내지 않음)
const fabSpecCache = new Map()
let fabSI = null
let fabOnlyDiff = false
async function fillFabSpec() {
  const f = fabOf(), item = wiz.item; if (!f || wiz.step !== 1) return
  const S = SHIRT_STD
  const load = (f) => { const key = item + ':' + f.id; if (!fabSpecCache.has(key)) fabSpecCache.set(key, (async () => {
    fabSI ||= import('/engine/sim/material.mjs').then((m) => m.fabricSI).catch(() => null)
    const r = await post('/api/preview', item === 'shirt' ? { item: 'shirt', fabricId: f.id, input: { collarCm: S.collarCm, chestHalfCm: S.chestHalfCm, lengthCm: S.lengthCm, sleeveLengthCm: S.sleeveLengthCm } } : { fabricId: f.id, input: { chestHalfCm: STD.chestHalfCm, lengthCm: STD.lengthCm } }).catch(() => null)
    const gf = r?.ok && r.garment?.fabric?.presetId === f.id ? r.garment.fabric : null; if (!gf) return null
    const si = await fabSI
    return { gf, si: si ? si(gf) : null }
  })()); return fabSpecCache.get(key).then((d) => { if (!d) fabSpecCache.delete(key); return d }) }
  // P4a 4(Spec Sheet 39793 위계): 품목 기본 원단과 값이 다른 행 = 왼쪽 잉크 막대(빨강 아님). '다른 값만 보기'로 다른 행만 남긴다
  const sf = fabrics.find((x) => x.id === (item === 'shirt' ? SHIRT_FAB_DEFAULT : FAB_STD)) || null
  const [d, d0] = await Promise.all([load(f), sf && sf.id !== f.id ? load(sf) : null]), box = $('#fabSpec')
  if (!d) return
  if (!box || wiz.step !== 1 || wiz.item !== item || fabOf()?.id !== f.id) return
  const rowsOf = (f, { gf, si }) => {
    const n2 = (v) => (+v).toFixed(2), u = (t) => ` <small class="t-data">${t}</small>`
    const micro = (v) => { const x = v * 1e6; return x >= 10 ? x.toFixed(1) : x.toFixed(2) }   // N·m → μN·m
    const rows = [['섬유', esc(f.fiber || '—')], ['무게', `${gf.gsm}${u('g/㎡')}`], gf.thicknessMm != null ? ['두께', `${n2(gf.thicknessMm)}${u('mm')}`] : null,
      gf.stretch ? ['신축', `가로 ${n2(gf.stretch.weft)} · 세로 ${n2(gf.stretch.warp)}${u('0~1')}`] : null].filter(Boolean)
    // r4 A2: 처짐 = 드레이프 계수(presets.json drapePct, 읽기 전용 /api/fabrics). 주 값은 처짐 %, 시뮬이 쓰는 굽힘 강성(μN·m)은 그 아래 보조 줄(caption)
    const bend = si?.B ? `굽힘 강성 가로 ${micro(si.B.weft)} · 세로 ${micro(si.B.warp)} μN·m` : ''
    if (f.drapePct != null) rows.push(['처짐', `${f.drapePct}${u('%')}${bend ? `<span class="sub t-meta meta-ko">${bend}</span>` : ''}`])
    else if (bend) rows.push(['굽힘 강성', `가로 ${micro(si.B.weft)} · 세로 ${micro(si.B.warp)}${u('μN·m')}`])
    return rows
  }
  const rows = rowsOf(f, d), base = d0 ? Object.fromEntries(rowsOf(sf, d0)) : null
  const dif = rows.map(([k, x]) => !!base && base[k] !== x), nd = dif.filter(Boolean).length
  const only = fabOnlyDiff && nd > 0
  box.innerHTML = `<h3 class="sh">${esc(fabShort(f))}<small class="t-meta meta-ko">고른 원단</small></h3>`
    + (nd ? `<p class="dfbar"><span class="t-meta meta-ko">기본 ${esc(fabShort(sf))}와 다른 값 ${nd}개</span><button type="button" class="tlink dfonly${only ? ' on' : ''}" aria-pressed="${only}">다른 값만 보기</button></p>` : '')   // P4c: 다른 값이 있을 때만('같은 값' · '품목 기본 원단 — 다른 값 없음' 줄 지움)
    + `<dl class="spec6">${rows.map(([k, x], i) => only && !dif[i] ? '' : `<div class="kv6${dif[i] ? ' dif' : ''}"><dt>${k}</dt><dd>${x}</dd></div>`).join('')}</dl>`
    // P4c(사용자 12/11): 표 아래 설명 줄('신축은 클수록 …') · 근거 줄('굽힘 강성 근거 — KES …') 지움. 근거 출처는 작업지시서 · 성적서에 그대로
  const tb = box.querySelector('.dfonly'); if (tb) tb.onclick = () => { fabOnlyDiff = !fabOnlyDiff; fillFabSpec().then(() => $('#fabSpec .dfonly')?.focus()) }
}
const sumG = new Map()
async function fillSummary() {
  if (wiz.step > 1) return
  const item = wiz.item, shirt = item === 'shirt', S = SHIRT_STD
  const key = shirt && wiz.fit ? `shirt:${wizBody().id}:${wiz.fit}` : item
  if (!sumG.has(key)) sumG.set(key, post('/api/preview', shirt && wiz.fit ? { item: 'shirt', input: wiz.base } : shirt ? { item: 'shirt', input: { collarCm: S.collarCm, chestHalfCm: S.chestHalfCm, lengthCm: S.lengthCm, sleeveLengthCm: S.sleeveLengthCm } } : { input: { chestHalfCm: STD.chestHalfCm, lengthCm: STD.lengthCm } })
    .then((r) => (r?.ok && (r.garment?.item === 'shirt') === shirt ? r.garment : null)).catch(() => null))
  const g = await sumG.get(key)
  const pc = $('#sumPieces'), ar = $('#sumArea'), th = $('#sumThumbs')
  if (!g) { sumG.delete(key); return }
  if (wiz.item !== item || (shirt && key !== (wiz.fit ? `shirt:${wizBody().id}:${wiz.fit}` : item)) || wiz.step > 1 || !pc) return
  const list = pieceList(g), a = areaOf(g), f = fabOf()
  pc.textContent = `${list.length}종 · ${list.reduce((n, x) => n + x.count, 0)}장`
  ar.innerHTML = `${a.toFixed(2)} ㎡${wiz.step === 1 && f ? ` · 약 ${Math.round(a * f.gsm)} g` : ''} <small class="t-meta meta-ko">${shirt && wiz.fit ? SHIRT_FITS[sexOf(wizBody())][wiz.fit].name : '표준 M'}</small>`
  if (th) th.innerHTML = list.map((x) => `<span class="spc">${pieceThumb(g.pieces.find((p) => p.id === x.id))}<small class="t-meta meta-ko">${esc(x.name)}</small></span>`).join('')
}
/** P4a: 만들기 준비 단계 수(0~4) = 지나온 단계 + 지금 단계가 요건을 채웠으면 1(45221의 step × 25%와 같은 셈). 01 품목 · 02 원단 · 04 확인은 늘 채워진 상태, 03 실측은 필수 값이 다 맞을 때 */
function readySteps() { return wiz.step + (wiz.step === 2 ? (wizValid() ? 1 : 0) : 1) }
function syncProg() { const p = $('#startProg'); if (!p) return; const rd = readySteps(), pct = Math.round((rd / 4) * 100); p.setAttribute('aria-valuenow', String(pct)); p.querySelectorAll('.sp-bar i').forEach((x, i) => x.classList.toggle('f', i < rd)); p.querySelector('.sp-t b').textContent = pct + '%' }
function renderLeft() {
  const L = $('#startLeft'), rec = recommended(), ro = wiz.step === 3, F = fieldsOf(), shirt = isShirt()
  // v6 3-2: 단계 표시 = 2/3선 열 `01 품목  02 원단  03 실측  04 확인`(지금 단계 반전). 지난 단계는 눌러서 돌아간다
  // P4a 5(Stepper 763 구조): 끝난 단계는 번호 자리에 체크(잉크), 지금 단계는 반전 막대, 남은 단계는 흐림. 지난 단계는 눌러서 돌아간다(그대로)
  // P4a 1(Shop Onboarding 45221 구조): 단계 아래 4칸 진행 막대 + 'n% 준비'. n = 요건을 채운 단계 수 / 4(품목 · 원단은 기본값이 있어 채워진 상태, 실측은 필수 값, 확인은 지금 단계일 때)
  const rd = readySteps(), pct = Math.round((rd / 4) * 100)
  let h = `<nav class="steps" aria-label="단계">${STEP_NAMES.map((n, i) => { const done = i < wiz.step; return `<button type="button" class="${i === wiz.step ? 'on' : ''}${done ? ' done' : ''}" ${done ? `data-go="${i}"` : 'disabled'} aria-current="${i === wiz.step ? 'step' : 'false'}"><em class="t-data">${done ? `<svg class="sck" viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 8.4l3 3 6-6.8"/></svg><span class="vh">0${i + 1} 끝남</span>` : `0${i + 1}`}</em>${n}</button>` }).join('')}</nav>`
    + `<div class="sprog" id="startProg" role="progressbar" aria-label="만들기 준비" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span class="sp-bar" aria-hidden="true">${STEP_NAMES.map((_, i) => `<i class="${i < rd ? 'f' : ''}"></i>`).join('')}</span><span class="sp-t t-data"><b>${pct}%</b> 준비</span></div>`
  if (wiz.step < 2) h += `<div class="ask"><b>${TITLES[wiz.step]}</b><p>${hintOf(wiz.step)}</p></div>`
  if (wiz.step === 0) h += bodyPickHtml() + fitPickHtml()
  if (wiz.step < 2) h += specSheet()
  if (wiz.step === 3) {
    // r4 F5: 확인 화면 오른쪽 열 맨 위 = 품목 · 원단 두 행(누르면 그 단계로). 가이드 문장이 이 행을 가리킨다
    const f = fabOf()
    h += `<div class="cfm" role="group" aria-label="고른 품목과 원단">${[[0, '품목', `${shirt ? (wiz.fit ? esc(SHIRT_FITS[sexOf(wizBody())][wiz.fit].name) + ' 드레스 셔츠' : '드레스 셔츠') : '니트 티셔츠'}${wiz.bodyId ? ` <small>${esc(String(wizBody().short).split(' · ')[0])}</small>` : ''}`], [1, '원단', f ? `${esc(f.name)} <small class="t-data">${f.gsm} g/㎡</small>` : '—']]
      .map(([go, k, v]) => `<button type="button" class="kgo" data-go="${go}" title="${k} 단계로 돌아가기"><span class="k">${k}</span><span class="v">${v}</span><i aria-hidden="true">←</i></button>`).join('')}</div>`
  }
  if (wiz.step >= 2) {
    h += sizePickHtml({ sel: wiz.size, chest: wiz.sizeChest || {}, edited: sizeEdited(), ro, unisex: wizBody().sex === 'f' })   // 12/11 N1 제작 사이즈 먼저 고르기
    h += '<div class="dimlist">'
    F.forEach(([k, name, req, help], i) => {
      const given = wiz.vals[k] !== undefined && wiz.vals[k] !== ''
      // 값은 실제 value로 채운다(안 건드린 칸은 추천값을 흐리게). placeholder로 두면 값처럼 보이는데 지워지지 않아 수정이 안 되는 것처럼 느껴졌다
      // 12/8 트랙 0-3: 필수 행은 비어 있으면 값칸도 비운다(추천값 · placeholder 없음, `필수`만). `추천`은 선택 행에만
      const reqEmpty = req && !given && !ro
      const shown = given ? esc(wiz.vals[k]) : reqEmpty ? '' : (+rec[k]).toFixed(1)
      const cls = given ? '' : reqEmpty ? ' class="req-empty"' : ' class="rec"'
      // 셔츠 ④: 소매길이(어깨끝부터) ↔ 화장(뒤 중심부터) 전환
      const alt = shirt && !ro && (k === 'sleeveLengthCm' || k === 'sleeveFromCbCm') ? `<span class="alt" role="group" aria-label="재는 기준">${[['shoulder', '소매길이'], ['cb', '화장']].map(([mode, n]) => `<button type="button" data-mode="${mode}" class="${wiz.sleeveMode === mode ? 'on' : ''}" aria-pressed="${wiz.sleeveMode === mode}">${n}</button>`).join('')}</span>` : ''
      // r2 1-2: 스테퍼는 값 바로 옆(− 52.0 cm +). 따로 떨어진 ± 줄은 없다. 재는 법은 열 아래 측정법 블록(#measCtx)이 맡고, 행 안의 한 줄은 범위 오류 때만 보인다
      const st = isShirt() ? shirtStep(k) : 0.5
      h += `<div class="block dimb stp${wiz.sel === i && !ro ? ' sel' : ''}${ro ? ' ro' : ''}" data-i="${i}" role="group" aria-label="${name}">${ro ? '' : `<i class="rfill" aria-hidden="true" style="--p:${dimPos(k, shown)}"></i>`}<i class="no t-data">${String(i + 1).padStart(2, '0')}</i><span class="nm">${name}${req && !ro ? '<em>필수</em>' : ''}${!given && !req ? '<em class="rect">추천</em>' : ''}</span>${ro ? '' : `<button type="button" class="stb" data-d="-1" aria-label="${name} 줄이기" data-tip="−${st}cm">−</button>`}<input id="f-${k}" inputmode="decimal" autocomplete="off" aria-label="${name}(cm)" value="${shown}"${cls}${ro ? ' disabled' : ''}><span class="u">cm</span>${ro ? '' : `<button type="button" class="stb" data-d="1" aria-label="${name} 늘리기" data-tip="+${st}cm">+</button>`}<span class="help">${esc(help)}</span>${alt}</div>`
    })
    if (shirt && !ro) h += `<button type="button" class="block morebtn" id="moreBtn" aria-expanded="${wiz.more}"><span>${wiz.more ? '기본 치수만' : '자세히'}</span><small class="t-meta meta-ko">칼라 · 커프 · 덧단 ${SHIRT_FIELDS_MORE.length}칸</small><i aria-hidden="true">${wiz.more ? '−' : '+'}</i></button>`
    h += '</div>'
    if (!shirt || shirtEngine === true) h += '<div class="fabsum" id="fabsum"></div>'   // 셔츠 원단 소요량은 엔진 미리보기가 있어야 계산한다(가짜 값 금지)
    if (!ro) h += '<figure class="meas" id="measCtx"></figure>'   // r2 1-2(L5): 고른 치수의 측정법 — 작은 도판 1장 + 문장 1줄
  }
  L.innerHTML = h
  if (wiz.step < 2) fillSummary()
  if (wiz.step === 1) fillFabSpec()
  L.querySelectorAll('#bodyPick button').forEach((b) => (b.onclick = () => pickBody(b.dataset.v)))
  L.querySelectorAll('#fitPick button').forEach((b) => (b.onclick = () => pickFit(b.dataset.v)))
  for (const id of ['#bodyPick', '#fitPick']) arrowNav($(id))
  L.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => { wiz.step = +b.dataset.go; renderStart() }))
  if (wiz.step >= 2) {
    if (!ro) wireSizePick(L, pickSize)
    loadSizeChest()
    if (!ro) L.querySelectorAll('.dimb').forEach((b) => wireDim(b))
    L.querySelectorAll('.alt button').forEach((b) => (b.onclick = (e) => { e.stopPropagation(); setSleeveMode(b.dataset.mode) }))
    const mb = $('#moreBtn'); if (mb) mb.onclick = () => { wiz.more = !wiz.more; if (wiz.sel >= fieldsOf().length) wiz.sel = 0; renderLeft(); drawFlat(); if (wiz.more) L.querySelector(`.dimb[data-i="${SHIRT_FIELDS.length}"]`)?.scrollIntoView({ block: 'nearest' }) }
    updateFabSum()
    drawMeas()
  }
}
// 소매길이 ↔ 화장: 넣어 둔 값은 같은 옷 치수가 되게 옮긴다(화장 = 소매길이 + 어깨너비 / 2)
function setSleeveMode(mode) {
  if (wiz.sleeveMode === mode) return
  const f = shirtFill(wizInput()), from = mode === 'cb' ? 'sleeveLengthCm' : 'sleeveFromCbCm', to = mode === 'cb' ? 'sleeveFromCbCm' : 'sleeveLengthCm'
  const had = wiz.vals[from] !== undefined && wiz.vals[from] !== ''
  delete wiz.vals[from]; if (had) wiz.vals[to] = String(f[to])
  wiz.sleeveMode = mode
  renderLeft(); drawFlat(); updateNext()
  const i = fieldsOf().findIndex((x) => x[0] === to); guide.say(lines.dimPick(CIRCLED[i], fieldsOf()[i][1]))
  $(`#f-${to}`)?.focus({ preventScroll: true })
}
// 칸 하나의 입력 연결: 입력 → 상태(wiz.vals) → 도식·원단 합계·다음 버튼, 키보드 ↑↓(±0.5, Shift ±5), 범위 검사
function limText(k) { const l = limitsOf()[k]; return l ? `${l[0]}~${l[1]}cm` : '' }
function refreshDims() {
  const rec = recommended(), bad = badKeys(), F = fieldsOf()
  $$('#startLeft .dimb').forEach((b) => {
    const i = +b.dataset.i, k = F[i][0], inp = b.querySelector('input'), req = !!F[i][2]
    const given = wiz.vals[k] !== undefined && wiz.vals[k] !== ''
    // 12/8 트랙 0-3: 빈 필수 행은 값칸을 비워 둔다(추천값을 보이지 않음). 선택 행만 추천값을 흐리게
    if (!given && document.activeElement !== inp) inp.value = req ? '' : (+rec[k]).toFixed(1)
    inp.classList.toggle('rec', !given && !req)
    inp.classList.toggle('req-empty', !given && req)
    // r4 B2: 추천값(흐린 값 + `추천`)과 직접 넣은 값(진한 값)이 한눈에 갈리게 — 넣으면 `추천` 표시가 빠진다. 필수 행에는 `추천`이 없다
    const nm = b.querySelector('.nm'), rt = nm.querySelector('.rect')
    if (!given && !req && !rt) nm.insertAdjacentHTML('beforeend', '<em class="rect">추천</em>'); else if ((given || req) && rt) rt.remove()
    const isBad = bad.includes(k)
    b.classList.toggle('bad', isBad)
    const help = b.querySelector('.help'); help.textContent = isBad ? lines.dimRange(F[i][1], limText(k)) : F[i][3]
    b.querySelector('.rfill')?.style.setProperty('--p', dimPos(k, given ? wiz.vals[k] : req ? '' : rec[k]))
  })
}
// P4a 2(Outline Inspector 45936 구조): 행 배경 = 슬라이더. 채움 폭 = 값이 범위(limitsOf) 안 어디쯤인지. 빈 필수 행은 채움 없음
function dimPos(k, shown) { const l = limitsOf()[k], n = numOf(shown); if (!l || !Number.isFinite(n)) return 0; return Math.max(0, Math.min(1, (n - l[0]) / (l[1] - l[0]))).toFixed(4) }
function setDim(i, text, inp) {
  const F = fieldsOf(), k = F[i][0]
  text = String(text).replace(',', '.').replace(/[^0-9.]/g, '').replace(/^(\d*\.\d*)\..*$/, '$1')
  if (inp && inp.value !== text) inp.value = text
  if (text === '') delete wiz.vals[k]; else wiz.vals[k] = text
  wiz.err = ''
  refreshDims(); drawFlat(); updateNext(); updateFabSum(); syncProg(); syncSizeState()
  const bad = badKeys()
  const wasValid = setDim.valid
  setDim.valid = wizValid()
  if (bad.includes(k)) { guide.say(lines.dimRange(F[i][1], limText(k)), { state: 'asking' }); if (!refreshDims.bad?.has(k)) shake($(`#startLeft .dimb[data-i="${i}"]`)) }
  else if (setDim.valid && wasValid === false && wiz.step === 2) guide.say(lines.reqDone)
  else if (guide.state === 'asking') guide.say(needLine() || lines.dimPick(CIRCLED[i], F[i][1]), needLine() ? { state: 'asking' } : undefined)
  refreshDims.bad = new Set(bad)
}
// 12/14 U2: 시작 03 치수 행 되돌리기(버전 전). 같은 값 묶음(wiz.vals 객체)일 때만 — 사이즈 · 핏 · 품목을 바꿔 묶음이 새로 생기면 지난 칸은 버린다
function startBegin() {
  const obj = wiz.vals
  locBegin('start', () => ({ ...wiz.vals }), (v) => {
    for (const k of Object.keys(wiz.vals)) delete wiz.vals[k]
    Object.assign(wiz.vals, v)
    const F = fieldsOf(); F.forEach(([k], i) => { const inp = $(`#startLeft .dimb[data-i="${i}"] input`); if (inp) inp.value = wiz.vals[k] ?? '' })
    wiz.err = ''; refreshDims(); drawFlat(); updateNext(); updateFabSum(); syncProg(); syncSizeState(); setDim.valid = wizValid()
  }, () => wiz.vals === obj)
}
function stepDim(i, dir, big) {
  startBegin(); locSoon()
  const k = fieldsOf()[i][0], inp = $(`#startLeft .dimb[data-i="${i}"] input`)
  const cur = numOf(wiz.vals[k]), base = Number.isFinite(cur) ? cur : +recommended()[k]
  const lim = limitsOf()[k] || [0, 999]
  const st = isShirt() ? shirtStep(k) : 0.5, amount = big ? (st < 0.5 ? 1 : 5) : st     // 셔츠의 작은 치수(스탠드·깃·덧단)는 0.1cm씩
  const v = Math.max(lim[0], Math.min(lim[1], Math.round((base + dir * amount) * 10) / 10))
  setDim(i, String(v), inp)
}
function wireDim(b) {
  const i = +b.dataset.i, inp = b.querySelector('input')
  b.onclick = (e) => { if (e.target.closest('.stb, .alt') || performance.now() - (+b.dataset.dragEnd || -1e9) < 300) return; if (e.target !== inp) inp.focus(); selectDim(i) }
  // 포커스 때 전체 선택 → 마우스를 놓을 때 캐럿이 선택을 풀어 버리므로(값 앞에 끼어들어 "6152.0"이 됨) 그 mouseup은 막는다
  let keepSel = false
  inp.onfocus = () => { selectDim(i); inp.select(); keepSel = true }
  inp.onmouseup = (e) => { if (keepSel) { e.preventDefault(); keepSel = false } }
  inp.oninput = () => { startBegin(); setDim(i, inp.value, inp); locSoon(800) }   // 글자 입력: 칸 안 ⌘Z는 브라우저 기본, 칸 밖 ⌘Z는 이 묶음
  inp.onblur = () => { const k = fieldsOf()[i][0]; if (wiz.vals[k] === undefined) { refreshDims() } }
  inp.onkeydown = (e) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); stepDim(i, e.key === 'ArrowUp' ? 1 : -1, e.shiftKey) } }
  b.querySelectorAll('.stb').forEach((s) => (s.onclick = (e) => { selectDim(i); stepDim(i, +s.dataset.d, e.shiftKey) }))   // 포커스는 누른 스테퍼에 둔다(연달아 누르기 · 키보드 Space)
  // P4a 2: 행 바탕을 좌우로 끌면 값이 바뀐다(행 폭 = 범위 전체, 칸 단위로 맞춤). 4px 안의 누르기는 예전처럼 행 고르기 + 숫자 칸 포커스. 숫자 · −/+ · 재는 기준 버튼 위는 끌기 아님
  b.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target === inp || e.target.closest('.stb, .alt')) return
    const k = fieldsOf()[i][0], lim = limitsOf()[k]; if (!lim) return
    const st = isShirt() ? shirtStep(k) : 0.5, cur = numOf(wiz.vals[k]), v0 = Number.isFinite(cur) ? cur : +recommended()[k], x0 = e.clientX, w = b.getBoundingClientRect().width
    let moved = false
    const mv = (ev) => {
      if (!moved && Math.abs(ev.clientX - x0) < 4) return
      if (!moved) { moved = true; b.setPointerCapture?.(ev.pointerId); b.classList.add('drag'); selectDim(i); startBegin() }
      const v = Math.max(lim[0], Math.min(lim[1], Math.round((v0 + ((ev.clientX - x0) / w) * (lim[1] - lim[0])) / st) * st))
      const t = String(Math.round(v * 10) / 10); if (t !== String(wiz.vals[k] ?? '')) setDim(i, t, inp)
    }
    const up = () => { b.removeEventListener('pointermove', mv); b.removeEventListener('pointerup', up); b.removeEventListener('pointercancel', up); b.classList.remove('drag'); if (moved) { b.dataset.dragEnd = String(performance.now()); if (loc.open?.ctx === 'start') locEnd() } }
    b.addEventListener('pointermove', mv); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up)
  })
}
function selectDim(i) {
  if (wiz.sel === i && $('#startLeft .dimb.sel')) return
  wiz.sel = i
  $$('#startLeft .dimb').forEach((b) => b.classList.toggle('sel', +b.dataset.i === i))
  // 셔츠: 고른 치수가 지금 보기(앞만 · 뒤만)에 없으면 앞·뒤로 돌린다(총장·어깨너비·요크는 뒤에서 잰다)
  if (isShirt() && wiz.view !== 'both') { const side = SHIRT_DIM_SIDE[fieldsOf()[i][0]]; if (side && side !== wiz.view) { wiz.view = 'both'; $$('#q .vt button').forEach((x) => x.classList.toggle('on', x.dataset.v === 'both')) } }
  drawFlat()
  // r4 B2: 필수 값이 비어 `다음`이 꺼져 있는 동안, 빈 필수 행이 아닌 행을 고르면 가이드는 꺼진 이유를 그대로 말한다
  const miss = missingReq()
  // P4c(사용자 12/11): 평상시 안내('① … 재서 넣어요' · '… 직접 넣으면 다음으로 갈 수 있어요')는 지운다. `다음`을 눌러 막힌 뒤(asking)에만 꺼진 이유를 이어서 말한다
  const warnOn = guide.state === 'asking' && miss.length && !miss.includes(fieldsOf()[i][0])
  guide.say(warnOn ? needLine() : lines.dimPick(CIRCLED[i], fieldsOf()[i][1]), warnOn ? { state: 'asking' } : undefined)
}
function flatM() {
  const v = wizInput()
  return normalize({ chestHalfCm: v.chestHalfCm ?? STD.chestHalfCm, lengthCm: v.lengthCm ?? STD.lengthCm, shoulderCm: v.shoulderCm, hemHalfCm: v.hemHalfCm, bicepsHalfCm: v.bicepsHalfCm, sleeveLengthCm: v.sleeveLengthCm, sleeveOpeningHalfCm: v.sleeveOpeningHalfCm }).m
}
function drawFlat() {
  const host = $('#flatHost'); if (!host) return
  if (isShirt()) {
    // 셔츠 플랫(app/flat-shirt.js): 입력 치수 + 옵션(뒤판·커프·단추 수)을 그대로 반영. 엔진이 생기면 shirtFlatM 대신 garment.measured를 넣어도 된다
    const F = fieldsOf()
    host.innerHTML = shirtFlatSvg(shirtFlatM(wizInput(), wiz.opts.buttons, wiz.base), { view: wiz.view, sel: wiz.step === 2 ? F[wiz.sel]?.[0] : null, dims: F.map((f, i) => ({ key: f[0], no: i + 1 })), backStyle: wiz.opts.backStyle, cuffStyle: wiz.opts.cuffStyle, hemStyle: wiz.opts.hemStyle })
  } else host.innerHTML = flatSvg(flatM(), { view: wiz.view, sel: wiz.step === 2 ? wiz.sel + 1 : 0, dims: true })
  fitCu(host.querySelector('svg'))
  host.querySelectorAll('.dim').forEach((g) => (g.onclick = () => { if (wiz.step !== 2) return; const i = +g.dataset.n - 1; $(`#startLeft .dimb[data-i="${i}"] input`)?.focus(); selectDim(i) }))
  drawMeas()
}
// 측정법 블록(r2 1-2 · L5): 플랫에서 고른 치수 선만 남긴 작은 도판 + 재는 법 한 줄. 같은 플랫 함수에 지금 입력을 넣어 그린다(바텀시트 P1을 대신한다)
function drawMeas() {
  const box = $('#measCtx'); if (!box) return
  const F = fieldsOf(), f = F[wiz.sel]; if (!f) { box.innerHTML = ''; return }
  const svg = isShirt() ? shirtFlatSvg(shirtFlatM(wizInput(), wiz.opts.buttons, wiz.base), { view: SHIRT_DIM_SIDE[f[0]] === 'back' ? 'back' : 'front', sel: f[0], dims: F.map((x, i) => ({ key: x[0], no: i + 1 })), backStyle: wiz.opts.backStyle, cuffStyle: wiz.opts.cuffStyle, hemStyle: wiz.opts.hemStyle })
    : flatSvg(flatM(), { view: 'front', sel: wiz.sel + 1, dims: true })
  box.innerHTML = `<div class="meas-fig" aria-hidden="true">${svg}</div><figcaption><b class="t-meta meta-ko">${CIRCLED[wiz.sel]} ${esc(f[1])} — 재는 법</b><p>${esc(f[3])}</p></figcaption>`
}
// 01 품목 고르기. 셔츠는 고를 수 있고, 넘어가는 것은 기능 플래그(app/shirt-ui.js SHIRT_ENABLED)가 정한다
function pickItem(item) {
  if (wiz.item === item) return
  wiz.item = item; wiz.sel = 0; wiz.err = ''; sumKey = ''
  if (fillFit()) drawShirtCard()
  $$('#q .pick[data-pick]').forEach((b) => { const on = b.dataset.pick === item; b.classList.toggle('sel', on); b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1 })
  renderLeft(); updateNext()
  guide.say(item === 'shirt' ? (shirtOn() ? lines.shirt.step[0] : lines.shirt.picked) : lines.step[0])
}
function shirtNotReady() { guide.say(lines.shirt.notReady, { state: 'asking', actions: [{ id: 'tee', label: lines.shirt.useTee, onClick: () => pickItem('tee') }] }) }
async function wizNext() {
  if (wiz.step === 0 && isShirt() && !shirtOn()) { shirtNotReady(); return }   // 플래그가 꺼져 있으면 안내하고 01에 머문다
  if (wiz.step < 3) { if (wiz.step === 2 && !wizValid()) return; wiz.step++; renderStart(); return }
  const shirt = isShirt(), input = shirt ? shirtInput() : wiz.size !== 'M' && wiz.base ? { ...wiz.base, ...wizInput(), sizeLabel: wiz.size } : wizInput()   // 12/11 N1: M이 아닌 사이즈 = 그 사이즈 전체 입력 + 칸 값 + 사이즈 표시
  guide.say(lines.thinking.create, { state: 'thinking' })
  // 셔츠: 엔진이 연결돼 있을 때만 만든다(없으면 티셔츠 엔진이 같은 키를 읽어 티셔츠를 만들어 버린다)
  if (shirt) { const ok = await shirtEngineReady(); if (!ok) { shirtNotReadySay(ok); return } }
  // 로딩 버튼(controls 1-3): 1초 넘게 걸릴 때만 ↵ 자리에 점 로딩, 그동안 두 번 누르기 막음
  const body = wizBody(), prevBody = view?.bodyId || 'designer-m', pickId = wiz.bodyId || (wiz.fresh ? body.id : null), moveBody = pickId && pickId !== prevBody   // 시작에서 고른 몸(시작하기로 들어왔으면 표준 몸, 그 밖은 지금 몸 그대로)
  const label = shirt && wiz.fit ? { label: fitLabel(body, wiz.fit) } : {}
  // 생성 멈춤 가드(12/5): "그리는 중"에서 멈추지 않게 30초 제한 + 오류를 화면 안내로 돌린다
  let r
  try {
    if (moveBody) await withTimeout(post('/api/body', { bodyId: pickId }), 15000)
    r = await busyButton($('#nextBtn'), withTimeout(post('/api/create', shirt ? { item: 'shirt', input, options: shirtOptions(), fabricId: wiz.fabricId, ...label } : { input, fabricId: wiz.fabricId }), 30000), '#nextKey')
  } catch (e) { console.error('[create]', e); r = { ok: false, errors: [`패턴을 만들지 못했어요(${e.message}). 다시 눌러 주세요.`] } }
  if (!r.ok && moveBody) await withTimeout(post('/api/body', { bodyId: prevBody }), 15000).catch((e) => console.error('[create→body]', e))
  if (!r.ok) { wiz.err = (r.errors || [r.ask]).join(' / '); guide.say(lines.error.generic(wiz.err), { state: 'error' }); renderStart(false); return }
  wiz.step = 0; wiz.vals = {}; wiz.bodyId = null; wiz.fresh = false; wiz.fit = null; wiz.base = null; wiz.own = false; lastStepShown = -1; sumKey = ''; sizeReset()
  redoStack.length = 0   // 12/14 U1: 새 프로젝트 — 다시 하기도 비운다
  try { await withTimeout(load(), 30000) } catch (e) { console.error('[create→load]', e) }
  setTab('work'); guide.say(lines.done.create(view?.state?.current), { state: 'done' })
}
// ── PC1 12/13 사진 카피(시작 03의 '사진으로 카피'): 화면 · 계산은 app/photo/*(누를 때 불러온다). 표준 패턴을 만든 뒤 사진을 따라 선을 고치고 작업실로 넘어간다 ──
async function openPhoto(btn) {
  const shirt = isShirt()
  if (shirt) { const ok = await shirtEngineReady(); if (!ok) { shirtNotReadySay(ok); return } }
  let m; try { m = await import('/app/photo/ui.js') } catch (e) { console.error('[photo]', e); toast('사진 카피 화면을 불러오지 못했어요'); return }
  const body = wizBody(), prevBody = view?.bodyId || 'designer-m', pickId = wiz.bodyId || (wiz.fresh ? body.id : null)
  m.openPhotoCopy({ item: shirt ? 'shirt' : 'tshirt', size: wiz.size, opener: btn, post, fabricId: wiz.fabricId, live: liveSet, options: shirt ? shirtOptions() : undefined, bodyId: pickId && pickId !== prevBody ? pickId : null,
    baseInput: () => (shirt ? { ...(wiz.base || SHIRT_STD) } : { ...STD }),
    onDone: async ({ created }) => { if (!created) return
      wiz.step = 0; wiz.vals = {}; wiz.bodyId = null; wiz.fresh = false; wiz.fit = null; wiz.base = null; wiz.own = false; lastStepShown = -1; sumKey = ''; sizeReset()
      redoStack.length = 0   // 12/14 U1: 사진 카피도 새 프로젝트
      try { await withTimeout(load(), 30000) } catch (e) { console.error('[photo→load]', e) }
      setTab('work') } })
}
// 셔츠 옵션 블록(03: 고르기 · 04: 읽기 전용 요약). 플랫 아래 한 줄 — 고르면 도식이 바로 바뀐다
function optRowHtml(ro) {
  const o = wiz.opts
  if (ro) {
    const rows = [['뒤판', optLabel('backStyle', o.backStyle)], ['커프', `${optLabel('cuffStyle', o.cuffStyle)} · 1단추`], ['밑단', optLabel('hemStyle', o.hemStyle || 'straight')], ['단추', `${o.buttons}개`]]
    return `<div class="optrow ro pbox glass" id="optRow">${rows.map(([k, v]) => `<div class="block"><small class="t-meta meta-ko">${k}</small><b>${v}</b></div>`).join('')}</div>`
  }
  const groups = SHIRT_OPTIONS.map((g) => `<div class="optg" style="--n:${g.choices.length}"><h3>${g.name}</h3><div class="optc" data-opt="${g.key}" role="radiogroup" aria-label="${g.name}">${g.choices.map(([v, n, icon, soon]) => {
    const on = (g.fixed ?? o[g.key]) === v
    return `<button type="button" role="radio" class="block opt${on ? ' sel' : ''}" data-v="${v}" aria-checked="${on}" tabindex="${on ? 0 : -1}"${soon ? ' disabled' : ''}>${rdHtml()}${icon}<span>${n}</span>${soon ? `<small class="t-meta">${soon}</small>` : ''}</button>`
  }).join('')}</div></div>`).join('')
  return `<div class="optrow pbox glass" id="optRow">${groups}<div class="optg" style="--n:1"><h3>단추</h3><div class="block btnstep stp" role="group" aria-label="앞 단추 개수"><button type="button" data-d="-1" aria-label="단추 줄이기">−</button><b id="btnCount">${o.buttons}</b><small class="t-meta meta-ko">개</small><button type="button" data-d="1" aria-label="단추 늘리기">+</button></div></div></div>`
}
function wireOptRow() {
  const row = $('#optRow'); if (!row || row.classList.contains('ro')) return
  row.querySelectorAll('.optc').forEach((box) => arrowNav(box))
  row.querySelectorAll('.optc').forEach((box) => box.querySelectorAll('button:not(:disabled)').forEach((b) => (b.onclick = () => {
    const key = box.dataset.opt; if (!(key in wiz.opts) || wiz.opts[key] === b.dataset.v) return
    wiz.opts[key] = b.dataset.v
    box.querySelectorAll('button').forEach((x) => { const on = x === b; x.classList.toggle('sel', on); x.setAttribute('aria-checked', String(on)); x.tabIndex = on ? 0 : -1 })
    if (key === 'backStyle' && wiz.view === 'front') { wiz.view = 'both'; $$('#q .vt button').forEach((x) => x.classList.toggle('on', x.dataset.v === 'both')) }   // 뒤판 옵션은 뒤 도식에서 보인다
    drawFlat(); updateFabSum(); guide.say(lines.shirt.opt(optLabel(key, b.dataset.v)))
  })))
  row.querySelectorAll('.btnstep button').forEach((b) => (b.onclick = () => {
    const n = Math.max(SHIRT_BUTTONS[0], Math.min(SHIRT_BUTTONS[1], wiz.opts.buttons + +b.dataset.d)); if (n === wiz.opts.buttons) return
    wiz.opts.buttons = n; $('#btnCount').textContent = n; drawFlat(); updateFabSum()
  }))
}
async function renderStart(say = true) {
  if (!fabrics.length) fabrics = await getJson('/api/fabrics').catch(() => [])
  const sm = $('#startMain'), q = $('#q'), shirt = isShirt()
  if (wiz.step === 0) fillFit()
  if (wiz.sel >= fieldsOf().length) wiz.sel = 0
  sm.classList.toggle('media', wiz.step >= 2 && !shirt)
  q.className = 'q' + (wiz.step >= 2 ? (shirt ? ' withopts' : '') : ' cardsview')
  renderLeft()
  if (wiz.step === 0) {
    // 셔츠 카드: 표준 셔츠 테크 플랫(앞)을 잉크 판 위에. 선택·hover는 티셔츠 카드와 같다. 플래그가 꺼져 있으면 캡션에 "엔진 준비 중"
    // P4a 1(Hover Expand 28111 · 27010 구조): 펼쳐지는 갤러리 — 고른 품목이 넓게, 나머지는 세로 띠(이름 세로쓰기). 재작업 R8: 후디(준비 중) 칸을 빼 티셔츠 · 셔츠 두 칸(3 : 1). 고르기는 클릭 · 화살표(그대로), 띠에 올리면 조금 넓어져 미리 보인다(고르지는 않음)
    // 재작업 R1: 티셔츠 · 셔츠 도판 = 옷만 3D 정면(실제 정착 메쉬를 몸 없이 찍은 그림, test/p4r-card-render.mjs → app/media/{tee,shirt}-garment.jpg). 옷 전체가 칸 안(contain)
    const g3dImg = (k) => `<img src="/app/media/${k}-garment.jpg" alt="" draggable="false" decoding="async">`
    const vl = (t, sub) => `<span class="vlab" aria-hidden="true"><b>${t}</b>${sub ? `<small>${sub}</small>` : ''}</span>`
    q.innerHTML = `<div class="cards3 xgal" role="radiogroup" aria-label="품목">
      <button class="pick${shirt ? '' : ' sel'}" type="button" role="radio" data-pick="tee" aria-label="티셔츠" aria-checked="${!shirt}" tabindex="${shirt ? -1 : 0}"><span class="thumb dark g3d">${g3dImg('tee')}</span>${vl('티셔츠', '니트')}<span class="cap">${rdHtml()}티셔츠</span></button>
      <button class="pick${shirt ? ' sel' : ''}" type="button" role="radio" data-pick="shirt" aria-label="셔츠" aria-checked="${shirt}" tabindex="${shirt ? 0 : -1}"><span class="thumb dark g3d">${g3dImg('shirt')}</span>${vl('셔츠', shirtOn() ? '우븐' : '엔진 준비 중')}<span class="cap">${rdHtml()}셔츠${shirtOn() ? '' : '<em class="t-meta meta-ko">엔진 준비 중</em>'}</span></button></div>`
    q.querySelectorAll('.pick[data-pick]').forEach((b) => (b.onclick = () => pickItem(b.dataset.pick)))
    arrowNav(q.querySelector('.cards3'), '.pick')
  } else if (wiz.step === 1) {
    const use = fabricChoices()
    if (!use.length) {
      // 셔츠 우븐 프리셋이 아직 없으면(엔진 쪽 presets.json) 스와치를 숨기고 그 사실만 적는다
      q.innerHTML = `<div class="block fabempty"><b>우븐 원단 프리셋을 준비하고 있어요.</b><p>브로드클로스와 옥스포드가 셔츠 엔진과 함께 들어옵니다. 지금은 원단 없이 다음으로 넘어가도 돼요.</p></div>`
    } else {
      q.innerHTML = `<div class="cards4 xgal${use.length < 4 ? ' n' + Math.max(2, use.length) : ''}" role="radiogroup" aria-label="원단"></div>`
      const box = q.firstChild
      use.forEach((f, i) => {
        const woven = shirt || isShirtFabric(f)
        const b = el('button', { class: 'swatch' + (f.id === wiz.fabricId ? ' sel' : ''), type: 'button', role: 'radio', 'aria-checked': String(f.id === wiz.fabricId), tabindex: f.id === wiz.fabricId ? '0' : '-1', 'data-fab': f.id },
          // 오브제 타일(r3 2-3): 01 타일과 같은 높이의 질감 판(장식 · 영문 라벨 없음) + 아래 라벨 막대 = 라디오 · 이름(ui 15 · 600) … 무게(caption). 고른 타일은 라벨 막대 반전
          `<span class="knit">${woven ? wovenSvg(f, i) : knitSvg(f, i)}${FAB_PHOTO.has(f.id) ? `<img class="fphoto" src="/app/media/fabric/${f.id}.jpg" alt="" draggable="false" decoding="async">` : ''}</span>
         <span class="vlab" aria-hidden="true"><b>${esc(fabShort(f))}</b><small>${f.gsm} g/㎡</small></span>
         <span class="cap">${rdHtml()}<span class="nm">${esc(fabShort(f))}</span><small class="t-data">${f.gsm} g/㎡</small></span>`)
        // 재작업 R5: 고를 때 갤러리를 다시 그리지 않는다(DOM 유지) — 칸 폭(flex-grow)이 전환으로 부드럽게 바뀌게. 오른쪽 사양 · 다음 단추만 갱신
        b.onclick = () => {
          if (wiz.fabricId === f.id && wiz.fabricPicked) return
          wiz.fabricId = f.id; wiz.fabricPicked = true
          for (const x of box.children) { const on = x === b; x.classList.toggle('sel', on); x.setAttribute('aria-checked', String(on)); x.tabIndex = on ? 0 : -1 }
          renderLeft(); updateNext(); b.focus({ preventScroll: true })
        }
        b.setAttribute('aria-label', `${fabShort(f)} ${f.gsm} g/㎡`)
        const ph = b.querySelector('.fphoto'); if (ph) ph.onerror = () => ph.remove()   // 사진을 못 불러오면 아래 SVG 결 무늬가 그대로 보인다
        box.appendChild(b)
      })
      box.addEventListener('keydown', (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) return; e.preventDefault(); const k = use.findIndex((f) => f.id === wiz.fabricId); box.children[(k + d + use.length) % use.length]?.click() })
    }
  } else {
    const ro = wiz.step === 3
    const quick = shirt && wiz.fit ? `<button type="button" class="tlink" id="exBtn">슬림</button><button type="button" class="tlink" id="stdBtn">레귤러로 다시 채우기</button>` : shirt ? '<button type="button" class="tlink" id="exBtn">예시: 슬림핏</button><button type="button" class="tlink" id="stdBtn">표준 셔츠로 채우기</button>'
      : '<button type="button" class="tlink" id="exBtn">예시: 오버핏</button><button type="button" class="tlink" id="stdBtn">표준 티셔츠로 채우기</button>'
    // r2 1-2(L1): 보기 세그먼트와 예시 · 표준 채우기는 플랫 아래 가운데 도구 줄. 플랫은 위아래 여백을 줄여 키운다
    const flatbox = `<div class="flatbox"><div class="flatsvg" id="flatHost"></div><p class="plate t-meta plate-top" aria-hidden="true">${shirt ? 'PLATE 03 — DRESS SHIRT, FRONT / BACK FLAT' : 'PLATE 03 — FRONT / BACK FLAT'}</p><div class="err">${esc(wiz.err)}</div>
      <div class="tbar" role="toolbar" aria-label="도식 보기"><div class="vt segg tb-g" role="group" aria-label="보기">${[['both', '앞 · 뒤'], ['front', '앞'], ['back', '뒤']].map(([k, n]) => `<button type="button" data-v="${k}" class="${wiz.view === k ? 'on' : ''}" aria-pressed="${wiz.view === k}">${n}</button>`).join('')}</div>${ro ? '' : `<div class="qk tb-g">${quick}<button type="button" class="tlink" id="photoBtn">사진으로 카피</button></div>`}</div></div>`
    q.innerHTML = shirt ? `<div class="flatwrap media">${flatbox}</div>${optRowHtml(ro)}` : flatbox
    q.querySelectorAll('.vt button').forEach((b) => (b.onclick = () => { wiz.view = b.dataset.v; q.querySelectorAll('.vt button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)) }); drawFlat() }))
    if (!ro) {
      { const pb = $('#photoBtn'); if (pb) pb.onclick = () => openPhoto(pb) }   // PC1 12/13 사진 카피
      $('#exBtn').onclick = () => { wiz.size = 'M'; wiz.sizeM = null; wiz.sizeChest = null; if (shirt && wiz.fit) { setFit('slim'); renderStart(false); return } wiz.base = shirt ? wiz.base : null; wiz.vals = shirt ? { collarCm: '38', chestHalfCm: '50', lengthCm: '72', [wiz.sleeveMode === 'cb' ? 'sleeveFromCbCm' : 'sleeveLengthCm']: wiz.sleeveMode === 'cb' ? '86' : '64', shoulderCm: '44' } : { chestHalfCm: '60', lengthCm: '70', shoulderCm: '56' }; renderStart(false) }
      $('#stdBtn').onclick = () => { wiz.size = 'M'; wiz.sizeM = null; wiz.sizeChest = null; if (shirt && (wiz.fit || sexOf(wizBody()) === 'f')) { setFit('regular'); renderStart(false); return } if (!shirt) wiz.base = null; const S = SHIRT_STD; wiz.vals = shirt ? { collarCm: String(S.collarCm), chestHalfCm: String(S.chestHalfCm), lengthCm: String(S.lengthCm), [wiz.sleeveMode === 'cb' ? 'sleeveFromCbCm' : 'sleeveLengthCm']: String(wiz.sleeveMode === 'cb' ? +(S.sleeveLengthCm + S.shoulderCm / 2).toFixed(1) : S.sleeveLengthCm), shoulderCm: String(S.shoulderCm), hemHalfCm: String(S.hemHalfCm), waistHalfCm: String(S.waistHalfCm), cuffCm: String(S.cuffCm), yokeDepthCm: String(S.yokeDepthCm) } : { chestHalfCm: '52', lengthCm: '71' }; renderStart(false) }
    }
    if (shirt) { wireOptRow(); if (shirtEngine === null) shirtEngineReady().then((ok) => { if (ok && isShirt() && wiz.step >= 2 && tab === 'start') renderLeft() }) }
    drawFlat()
  }
  const stepLines = shirt ? lines.shirt.step : lines.step
  if (say && lastStepShown !== wiz.step) { lastStepShown = wiz.step; guide.say(wiz.step === 2 ? lines.dimPick(CIRCLED[wiz.sel], fieldsOf()[wiz.sel][1]) : stepLines[wiz.step]) }   // P4c: 단계 안내는 비어 있음(가이드 줄 숨김), 꺼진 이유는 `다음`을 누를 때만
  if (wiz.step === 2) setDim.valid = wizValid()
  if (tab === 'start') navSync()   // 12/14 U1: 시작 단계가 바뀌면 이력 한 칸(같은 단계면 입력 사본만 갈음)
  if (say && wiz.step === 2) $(`#startLeft .dimb[data-i="${wiz.sel}"] input`)?.focus({ preventScroll: true })
  updateNext()
}

// ---------- 실시간: SSE ----------
let es
// P 12/15: 사진 카피가 선을 고치는 동안(버전이 수십 개 쌓임)은 이벤트마다 load()(상태 · 검증 · 부품 요청)를 돌리지 않고 미뤘다가 끝나면 한 번만
let livePaused = false, livePending = false
function liveSet(on) { livePaused = !on; if (on && livePending) { livePending = false; load().catch(() => {}) } }
function connect() {
  es = new EventSource('/events')
  es.onopen = () => { $('#dot').classList.add('live'); $('#linkText').textContent = '대화 연결됨' }
  es.onerror = () => { $('#dot').classList.remove('live'); $('#linkText').textContent = '연결 끊김' }
  es.addEventListener('state', async (e) => {
    const d = JSON.parse(e.data)
    if (livePaused) { livePending = true; return }
    try { await load() } catch { return }   // Q 12/15: 서버가 바빠 못 받으면 load가 잠시 뒤 다시 부른다(예외를 밖으로 내지 않음)
    const t = d.event?.type
    // 앱에서 만든 것(시작하기·1분 체험·핏 변경)은 부른 쪽이 화면을 정한다. 늦게 온 이벤트가 이미 3D로 간 사용자를 작업실로 끌어오지 않게(12/5 리허설)
    if (t === 'create') redoStack.length = 0   // 12/14 U1: 대화에서 새로 만들어도 다시 하기는 새 프로젝트부터
    if (t === 'create') { if (tab === 'main') { if (idleFrom) idleFrom = 'work' } else if (d.event.source !== 'app') setTab('work'); if (d.event.source === 'chat') guide.say(lines.done.createChat(d.current), { state: 'done' }) }
    else if (t === 'modify' && d.event.source === 'chat') guide.say(lines.done.modifyChat(d.current, view.version?.label || ''), { state: 'done' })
    else if (t === 'body' && d.event.source !== 'app' && view && !view.empty && isShirtView() && !fitsBody(view.input, bodyOf())) askBody(view.bodyId)
    else if (t === 'body' && guide.state !== 'asking' && guide.state !== 'thinking') guide.say(lines.done.body(bodyOf()?.short), { state: 'done' })
    else if ((t === 'undo' || t === 'revert') && !(Date.now() - (window.__demoRestoredAt || 0) < 3000)) guide.say(  // 1분 체험이 되돌린 직후엔 체험 끝 안내를 덮지 않음
      lines.done.back(d.current), { state: 'done' })
  })
}
// 키보드: 탭 1~5, 0 = 메인, Enter = 주요 버튼, Esc = 취소, / = 다듬기 입력, ⌘Z = 되돌리기
addEventListener('keydown', (e) => {
  const inField = /INPUT|TEXTAREA/.test(document.activeElement?.tagName)
  // P4c: ⌘Z / Ctrl+Z 되돌리기 · ⇧⌘Z / Ctrl+Shift+Z / Ctrl+Y 다시 하기. 패턴 고치기 · 부자재 놓기 · 옮기기 · 떼기는 모두 서버 버전 하나씩이라 한 이력(가장 최근 동작부터).
  // 입력칸(글자 되돌리기) · 편집 가능한 칸이면 가로채지 않는다. 부자재를 끄는 중이면 되돌리지 않고 끌기만 취소(놓기 전 상태), 놓기 요청 중이면 끝난 뒤 되돌린다
  const isUndo = (e.metaKey || e.ctrlKey) && !e.altKey && (e.key.toLowerCase() === 'z' || (e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'y'))
  // 12/14 U2: 글자 칸(text · number · textarea · 편집 가능한 칸)만 브라우저 기본 되돌리기. 슬라이더(range) · 체크 · 단추에 포커스가 있어도 앱 되돌리기
  if (isUndo && !textField(document.activeElement)) {
    e.preventDefault(); if (e.repeat && trims?.state.busy) return
    if (tab === 'work' && trims?.dragging) { trims.cancel(); return }
    if (tab === 'work' && wb.dragging) { wb.cancel(); return }   // 12/14 U2: 선 핸들을 끄는 중 · 화살표로 옮기는 중(Enter 전) = 놓기 전 자리로
    if (document.body.classList.contains('row-drag')) return   // 차이 행을 끄는 중: 놓은 뒤에 한 칸
    const again = e.shiftKey || e.key.toLowerCase() === 'y'
    if (tab === 'start') { if (wiz.step === 2) histQ = histQ.then(() => { locStep('start', again) }).catch(() => {}); return }   // 시작 03 치수 행(패턴 이력은 건드리지 않음)
    if (!UNDO_TABS.has(tab)) return   // 12/14 U1: 메인 · 아카이브 · 출력에서는 되돌리지 않는다(화면을 넘어 지난 작업을 건드리지 않게)
    if (view && !view.empty) histQ = histQ.then(() => trims?.whenIdle()).then(() => wbIdle()).then(async () => {
      if (tab === 'sil' && locStep('sil', again)) return   // 12/14 U2: 실루엣 슬라이더 미리보기(적용 전)가 먼저
      if (tab === 'sil' && sl.dirty) return   // 미리보기 중에는 서버 버전을 넘기지 않는다(슬라이더 기준이 어긋나지 않게)
      if (stepBusy) await stepBusy   // 확정 요청이 이미 가는 중이면 그것이 버전이 된 뒤에
      if (stepPend) await commitStep()   // 12/14 U2: 차이 행 끌기 · 스테퍼(1초 확정 전)는 먼저 버전으로 → 그 한 칸을 되돌린다
      if (!again) { loc.future = loc.future.filter((x) => x.ctx !== 'sil') }
      return again ? redo() : undo()
    }).catch(() => {})   // 연타해도 한 번에 하나씩 차례로
    return
  }
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (e.key === 'Enter' && tab === 'main' && !/^(BUTTON|A|SUMMARY|SELECT|INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '')) { e.preventDefault(); startMain(); return }   // R6: 메인에서 메뉴 · 1분 체험 · 로고에 포커스가 있으면 Enter는 그 단추(전에는 어디서든 시작하기가 돼 메뉴를 키보드로 못 열었다)
  if (e.key === 'Enter' && !/^(BUTTON|SUMMARY|SELECT)$/.test(document.activeElement?.tagName || '') && (tab === 'start' || !inField)) { e.preventDefault(); if ($('#nextBtn').disabled) nudgeNext(); else $('#nextBtn').click(); return }
  if (e.key === 'Escape' && !$('#menu').hidden) { closeMenu(); return }
  if (e.key === 'Escape' && tab === 'sil' && sl.dirty && !textField(document.activeElement)) { document.activeElement?.blur?.(); cancelSliders(); return }   // 12/15 N2: 슬라이더(range도 INPUT)를 누른 직후 Esc 한 번은 포커스만 빼고 미리보기가 남았다 → 바로 취소
  if (e.key === 'Escape' && inField) { document.activeElement.blur(); return }
  if (e.key === 'Escape' && tab === 'sil' && sl.dirty) { cancelSliders(); return }
  if (e.key === 'Escape' && tab === 'verify' && vs.previewing) { vs.cancel(); return }
  if (inField) return
  if (e.key === '/') { e.preventDefault(); setTab('work'); $('#modInput').focus(); return }
  if (e.key === '0') { idleFrom = null; setTab('main'); return }
  if (/^[1-6]$/.test(e.key)) { setTab(FLOW[+e.key - 1]); return }   // 메뉴 번호와 같은 순서(화면 2: 03 검증이 들어와 실루엣 4 · 아카이브 5 · 출력 6)
  if (tab === 'archive' && view && !view.empty && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) setArSel(Math.max(0, Math.min(view.state.versions.length - 1, arSel + (e.key === 'ArrowRight' ? 1 : -1))))
})
// P4a 3: 작업실 레일의 '패턴' 단추(R6: 라벨 조각 → 패턴) = 조각 · 부자재 표 패널 접기/펴기(반전 막대 = 펴짐). 기본은 펴짐(첫 사용 흐름 그대로), 기억하지 않는다
{ const b = $('#wrPieces'); if (b) b.onclick = () => { const off = document.body.classList.toggle('lp-off'); b.classList.toggle('on', !off); b.setAttribute('aria-expanded', String(!off)); b.dataset.tip = off ? '패턴 패널 펴기' : '패턴 패널 접기'; requestAnimationFrame(() => dispatchEvent(new Event('resize'))) } }
window.__app = { bodyOf: () => bodyOf(), wb, det, trims, demo, canvas, get stepPend() { return !!stepPend }, get stepBusy() { return !!stepBusy }, get loc() { return { past: loc.past.length, future: loc.future.length, open: loc.open?.ctx || null } }, get redoN() { return redoStack.length }, get vs() { return vs }, get lastSim() { return lastSim }, simDone, get lastStop() { return lastStop }, get dragPv() { return dragPv }, get wiz() { return wiz }, get view() { return view }, setTab, setBody, askBody, get tab() { return tab }, get sil() { return sil }, bump, goIdle, get idleFrom() { return idleFrom }, chipText, shortLabel, fixTarget }

// Q 12/15: 첫 상태를 못 받으면(서버가 바빠 502 · 재시작 중) 앱 전체가 멈추던 것 → 잠깐씩 쉬며 다시 묻는다(안내는 app/net.js 알림 한 줄)
for (let i = 0; ; i++) { try { await load(); break } catch (e) { if (i >= 5) { console.error('[load]', e); toast('서버에 닿지 않아요. 잠시 뒤 새로고침해 주세요.'); break } await new Promise((ok) => setTimeout(ok, 1500 * (i + 1))) } }
connect()
installMorph()   // 선택 표시 이동(app/motion.js GROUPS)
installGlowRings('#screen-main .node, #startBtn')   // 메인 버튼 테두리 빛
$('.main-plate img')?.decode?.().catch(() => {})   // 메인 이미지 미리 디코드(로고 → 메인 교체 때 디코드 없게)
// 12/14 U1: 새로고침이면 이력 칸(history.state) 또는 주소(#/work …)의 화면으로 돌아간다. 메인으로 열었으면 메인 그대로
{ const st0 = navStored() || (history.state?.tab ? history.state : navParse())
  navReplace = true   // 12/15 N2: 첫 setTab('main')이 이력에 메인 칸을 새로 쌓아(pushState) 새로고침마다 칸이 하나씩 늘었다 → 뒤로를 그만큼 더 눌러야 움직였다. 지금 칸을 갈음한다
  setTab('main'); if (st0.tab && st0.tab !== 'main') navApply(st0) }
bump()
