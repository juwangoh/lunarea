// 화면 2(docs/screen-1203.md 2절 · verify-bc-1203 · autofix-1203 G): 검증 화면 + 고치는 방법.
// 값은 전부 서버가 준 것 그대로다: GET·POST /api/verify-all(make · wear · toile · range) · GET /api/release(최종 검사) · POST /api/repair(후보) · /app/media/assure-1204.json(검증기 성적 · 가상 제작 측정값 사본).
// 이 파일이 정하는 것은 두 가지뿐이다: ① 줄의 구분(증명 · 예측 · 가정 · 모름, certOf) ② 무엇을 먼저 보일지(firstList). 둘 다 [화면 규칙]이고 판정을 바꾸지 않는다.
import { sampleEdges } from '/engine/draft/sa.mjs'
import { calc } from '/app/calc.js' // Q 12/15: 검증 보고서(/api/verify-all)를 방문자 브라우저에서(서버와 같은 함수, 안 되면 서버 길)

const $ = (s) => document.querySelector(s)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const ST = { pass: '통과', warn: '경고', fail: '실패', info: '참고', wait: '모름' }
// 엔진 문장 속 내부 이름(솔기 id)을 화면에서만 우리말로 읽는다. 엔진 문장 · 저장된 글은 그대로다 [화면 규칙]
const SEAM_KO = { sleeveSide: '소매 밑솔기', shoulder: '어깨 솔기', side: '옆선', armhole: '진동 솔기', cuff: '커프 솔기', yoke: '요크 솔기', neck: '목둘레 솔기', collar: '칼라 솔기', hem: '밑단' }
export const plainText = (t) => String(t ?? '').replace(/(솔기\s+)?\b(sleeveSide|shoulder|side|armhole|cuff|yoke|neck|collar|hem)([LR](?![a-z]))?((?:\.(?:R|L|front|back))*)(?![A-Za-z])(\s+솔기선)?/g, (m, pre, id, lr1, tail, post) => {
  const p = [...tail.split('.'), lr1].filter(Boolean), lr = p.includes('R') ? '오른쪽 ' : p.includes('L') ? '왼쪽 ' : '', fb = p.includes('front') ? '(앞)' : p.includes('back') ? '(뒤)' : ''
  return `${lr}${SEAM_KO[id]}${fb}${post ? '선' : ''}`.replace('옆선선', '옆선')
}).replace(/([가-힣A-Za-z0-9])(이\(가\)|은\(는\)|을\(를\)|와\(과\)|과\(와\))/g, (m, ch, j) => ch + JOSA[j][hasBatchim(ch) ? 0 : 1])
// 엔진 문장의 `이(가)` · `은(는)` · `을(를)` · `와(과)`를 앞 글자 받침에 맞춰 하나로(숫자는 읽는 소리, 로마자는 받침 없음으로 본다) [화면 규칙]
const JOSA = { '이(가)': ['이', '가'], '은(는)': ['은', '는'], '을(를)': ['을', '를'], '와(과)': ['과', '와'], '과(와)': ['과', '와'] }
function hasBatchim(ch) { if (/[0-9]/.test(ch)) return '013678'.includes(ch); if (/[A-Za-z]/.test(ch)) return /[lmnLMN]/.test(ch); return (ch.charCodeAt(0) - 0xac00) % 28 > 0 }
// 구분 4종: 글 + 모양(채운 네모 · 빈 네모 · 점선 네모 · 줄). 색으로 가르지 않는다
export const CERT = {
  proved: ['증명', '도면 위에서 계산으로 확인했어요. 실물을 만든 것은 아니에요.'],
  predicted: ['예측', '몸 치수나 3D 모델에 견줘 추정했어요.'],
  assumed: ['가정', '기준 값이 가정이나 튜닝 값이에요. 공개 근거가 없어요.'],
  unknown: ['모름', '판정하지 못했어요.'],
}
const QS = [
  ['make', '만들 수 있나', '재단하고 꿰맬 수 있는 도면인가'],
  ['wear', '입을 수 있나', '몸 치수에 견줘 들어가고 움직일 수 있나'],
  ['toile', '실제로 맞나', '3D 가상 봉제 뒤 정착 · 몸 관통 · 솔기 틈 · 천끼리 교차'],
  ['range', '어떤 몸까지', '체형을 바꿔 가며 같은 착용 검사'],
  ['ref', '표준과 다른 곳', '공개 패턴 · 스펙 · 요청한 치수와의 차이예요. 만들 수 있는지와는 별개예요.'],
]
const REF_WORD = { pass: '표준 안', warn: '경고', fail: '벗어남' }
const TOILE_WORD = { pass: '통과', fail: '실패', undecided: '판정 못 함', stale: '판정 못 함', waiting: '미실행' }
const ASSUMED = /assumed|\[가정\]|\[튜닝\]|\[근거 없음\]|\[유도\]|\[추정\]|근거 없음/
/** [화면 규칙] 줄의 구분. 모름 = 판정이 없는 줄(대기 · 미실행 · 판정 못 함) / 가정 = 근거 표기가 가정 · 튜닝 · 유도 · 근거 없음 / 증명 = 도면 계산(make)과 도면 값을 공개 범위에 댄 것(ref) / 예측 = 몸 · 3D · 체형 모델(wear · toile · range) */
export function certOf(row, k) {
  if (row.status === 'wait') return 'unknown'
  if (row.supported === false || ASSUMED.test(String(row.basis || ''))) return 'assumed'
  return k === 'make' || k === 'ref' ? 'proved' : 'predicted'
}
const num = (v) => (v == null || v === '' ? '—' : typeof v === 'number' ? (Number.isFinite(v) ? String(Math.round(v * 10) / 10) : '—') : String(v))
const n2 = (v) => (typeof v === 'number' && Number.isFinite(v) ? String(Math.round(v * 100) / 100) : num(v))   // 치수(cm): 엔진이 0.05 단위로 맞추기도 해서 둘째 자리까지
const sgn = (v) => `${v > 0.004 ? '+' : v < -0.004 ? '−' : ''}${String(Math.round(Math.abs(v) * 100) / 100)}`
const unitOf = (u) => (u === 'deg' ? '°' : u || 'cm')
const josa = (w) => { const m = String(w).match(/[가-힣](?=[^가-힣]*$)/); return m && (m[0].charCodeAt(0) - 0xac00) % 28 > 0 ? '은' : '는' }

export function createVerifyScreen({ post, guide, toast, getView, bodyOf, reload, undo, goFix, goSil, getSim, getStop, clearStop, onChange }) {
  const main = $('#vsMain'), side = $('#vsSide')
  let rep = null, rel = null, handles = [], assure = null, loadErr = null, seq = 0, loadedKey = '', busy = false
  const open = new Set(), openQ = new Set()   // 펼친 줄 · 펼친 질문(다시 그려도 그대로)
  let rp = { state: 'idle' }   // 고치는 방법: idle | loading | done | error (+ sel = 미리보는 후보, pv = 미리보기 도면)
  let rpSeq = 0
  const cur = () => { const v = getView(); return v && !v.empty ? v : null }
  const onTab = () => document.body.dataset.tab === 'verify'

  // ---------- 불러오기 ----------
  /** 워커 done 메시지 → 서버로 보낼 simResult(engine/verify/toile.mjs simResultFromDone · simResultForServer와 같은 칸). 천 위치는 숫자 배열로 */
  function simPayload() {
    const m = getSim?.(); if (!m) return null
    const pos = m.cloth?.positions
    return { inputHash: m.inputHash || null, phase: m.phase, settled: !!m.settled, stalled: !!m.stalled, settleSec: m.settleSec ?? null, sew: m.sew || null, metrics: m.metrics || null, ...(pos ? { cloth: { positions: Array.from(pos) } } : {}) }
  }
  async function load({ force = false } = {}) {
    const v = cur(), my = ++seq
    if (!v) { rep = rel = null; loadErr = null; loadedKey = ''; render(); return }
    const sim = simPayload()
    const key = `${v.state.current}:${v.state.versions.find((x) => x.v === v.state.current)?.ts}:${v.bodyId}:${sim?.inputHash || ''}:${sim?.cloth ? 1 : 0}:${getSim?.()?.at || ''}`
    if (!force && key === loadedKey && rep) { if (!main.firstChild) renderMain(); if (!side.contains(document.activeElement) || !side.firstChild) renderSide(); return }   // 같은 상태: 다시 받지 않는다(입력 중인 칸을 지우지 않게 옆 열은 포커스가 없을 때만 다시 그림)
    busy = true; if (!rep) render()
    const j = (r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`)))
    const pRep = calc('verifyAll', sim ? { v: v.state.current, simResult: sim, serverUrl: '/api/verify-all', serverInit: { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ v: v.state.current, simResult: sim }) } } : { serverUrl: '/api/verify-all' })
      .then((x) => (x.status === 200 ? x.body : Promise.reject(new Error(`HTTP ${x.status}`))))
    const [a, b, c] = await Promise.allSettled([pRep, fetch(`/api/release?v=${v.state.current}`).then(j), fetch('/api/handles').then(j)])
    if (!assure) assure = await fetch('/app/media/assure-1204.json').then(j).catch(() => null)
    if (my !== seq) return
    busy = false
    if (a.status === 'fulfilled' && a.value?.report) { rep = a.value.report; rep.ref = refBlock(rep); loadErr = null; loadedKey = key } else { rep = null; loadErr = String(a.reason?.message || '응답 없음'); loadedKey = '' }
    rel = b.status === 'fulfilled' && b.value?.version ? b.value : null
    handles = c.status === 'fulfilled' ? (c.value.handles || []) : []
    render()
  }

  /** 표준 · 요청과 다른 곳(분류 C · R): 서버 보고서의 classes.issues · counts를 한 묶음으로 모은다(값은 그대로) */
  function refBlock(r) {
    const I = r.classes?.issues || {}, C = r.classes?.counts || {}
    const rows = [...(I.C || []), ...(I.R || [])].map((i) => ({ id: i.id, status: i.status, name: i.name, reason: i.reason, value: i.value, basis: i.why, supported: i.supported, label: i.label }))
    const summary = Object.fromEntries(['pass', 'warn', 'fail', 'info', 'wait'].map((k) => [k, (C.C?.[k] || 0) + (C.R?.[k] || 0)]))
    return { status: summary.fail ? 'fail' : summary.warn ? 'warn' : 'pass', summary, rows }
  }
  /** 위 바 칩(/api/verify 성적서)의 실패 수가 어느 분류인지: 같은 항목을 분류별로 센다 */
  function chipSplit() {
    const f = Object.values(rep.classes?.issues || {}).flat().filter((i) => i.from === 'verification' && i.status === 'fail'), n = (c) => f.filter((i) => i.cls === c).length
    return f.length ? `<p class="vs-sub" id="vsChipSplit"><b>성적서 실패 ${f.length}</b> ${[['A', '제작 불가'], ['B', '입기 어려움'], ['C', '표준에서 벗어남'], ['R', '요청한 치수와 다름']].filter(([c]) => n(c)).map(([c, w]) => `${w} ${n(c)}`).join(' · ')} — 위 바의 숫자와 같은 항목이에요.</p>` : ''
  }
  // ---------- 왼쪽: 판정 한 줄 → 먼저 볼 것 → 질문 넷 → 이 판정을 얼마나 믿어도 되나 ----------
  const judged = (s) => s.pass + s.warn + s.fail
  function verdict() {
    const blocked = rel ? !rel.ok : rep.classes?.makeable === false
    const hard = rel ? rel.warnings.filter((w) => w.cls === 'B' && w.status === 'fail').length : (rep.classes?.issues?.B || []).filter((x) => x.status === 'fail').length
    const warn = rel ? rel.warnings.length - hard : 0
    if (blocked) return { t: '지금 도면으로는 만들 수 없어요', hard, blocked }
    if (hard) return { t: `만들 수는 있지만 입기 어려운 곳이 ${hard}곳 있어요`, hard, blocked }
    return { t: warn ? `만들 수 있어요. 확인할 경고가 ${warn}개 있어요` : '만들 수 있어요', hard, blocked }
  }
  const rowOf = (id) => { for (const [k] of QS) { const r = rep[k]?.rows?.find((x) => x.id === id); if (r) return { ...r, k } } const i = Object.values(rep.classes?.issues || {}).flat().find((x) => x.id === id); return i ? { ...i, k: i.from === 'make' ? 'make' : 'wear' } : null }
  /** [화면 규칙] 먼저 볼 것: 막는 이유 → 입기 어려움 → 커프 알림 → 요청한 치수와 다름. 첫 줄 하나만 빨강 */
  function firstList() {
    const out = []
    if (rel) for (const r of rel.reasons) out.push({ tag: '막는 이유', id: r.id, text: r.sentence })
    const hard = rel ? rel.warnings.filter((w) => w.cls === 'B' && w.status === 'fail') : []
    hard.forEach((w, i) => out.push({ tag: i ? '' : `입기 어려움 ${hard.length}`, id: w.id, text: w.sentence }))
    for (const w of rel?.warnings || []) if (w.id === 'B5.headPass' && !hard.some((h) => h.id === w.id)) out.push({ tag: '머리 통과', id: w.id, text: w.sentence })
    const cuff = rowOf('B8.cuffForearm')
    if (cuff && cuff.status !== 'pass' && cuff.status !== 'info') out.push({ tag: '커프', id: cuff.id, text: rel?.warnings.find((w) => w.id === cuff.id)?.sentence || cuff.reason || cuff.name })
    const rq = rel?.request || []
    if (rq.length) out.push({ tag: `요청한 치수와 다름 ${rq.length}`, id: rq[0].id, text: rq.map((r) => r.sentence).slice(0, 2).join(' / ') + (rq.length > 2 ? ` 외 ${rq.length - 2}` : '') })
    return out
  }
  /** 줄의 한 줄 이름. 엔진이 이름을 준 줄은 그 이름. 이름이 없는 줄: 3D 줄은 무엇을 보는지(기준 문장), 체형 줄은 그 몸(값) + 결과, 나머지는 이유 문장 */
  const ko = (t) => String(t).replace(/\bpass\b/g, '통과').replace(/\bwarn\b/g, '경고').replace(/\bfail\b/g, '실패')
  function titleOf(r, k) {
    if (r.name) return plainText(r.name)
    if (k === 'toile' && r.limit) return r.limit
    if (r.id === 'V2.strain') return '입었을 때 원단이 늘어나는 정도(3D 정착 결과가 있어야 판정)'
    if (r.id === 'V0.fit') return `입을 수 있는 몸의 가슴둘레 ${r.value}`
    if (k === 'range' && r.value) return `${r.value} — ${ko(r.reason || '')}`
    return plainText(r.reason || r.id)
  }
  function rowHtml(r, k) {
    const armOnly = k === 'toile' && getSim?.()?.pose?.live === 'move'   // 12/11 D5: 표준 아닌 패턴에서 포즈만 바꿔 팔만 옮긴 상태(봉제·정착 안 돌림) → 처음 정착과 구분 표시
    const calc = k === 'toile' ? getSim?.()?.pose?.calc : null   // 12/12 E1: 포즈별 계산 설정(scripts/precompute-pose.mjs CALC, 예: 셔츠 여 벌리기 substep ×2) → 정착 줄 옆에 같은 꼬리표로
    const calcTag = calc?.sub && r.id === 'V3.settle' ? `<span class="vs-tag" title="${esc(`팔을 옮기는 동안 한 프레임을 ${calc.sub}번으로 나눠 계산했어요(기본 ${calc.subBase ?? '–'}번). 포즈마다 판정을 통과한 계산 설정이 달라 함께 적어요`)}">${esc(calc.label || `substep ${calc.sub}`)}</span>` : ''
    const c = certOf(r, k), nm = titleOf(r, k)
    const st = r.status === 'wait' ? (k === 'toile' ? TOILE_WORD[r.verdict] || '아직 없는 검사' : '모름') : k === 'ref' ? REF_WORD[r.status] || ST[r.status] : ST[r.status]
    const det = [
      r.reason && r.reason !== nm ? ['이유', esc(plainText(k === 'range' ? ko(r.reason) : r.reason))] : null,
      r.value != null && r.value !== '' ? ['잰 값', esc(num(r.value))] : null,
      r.limit && r.limit !== nm ? ['기준', esc(r.limit)] : null,
      r.basis ? ['근거', esc(r.basis)] : null,
      r.label ? ['분류', esc(r.label)] : null,
      ['구분', `${CERT[c][0]} — ${CERT[c][1]}`],
    ].filter(Boolean)
    const fix = (r.status === 'fail' || r.status === 'warn') && k !== 'toile' && k !== 'range' ? `<button type="button" class="tlink vs-fix" data-fix="${esc(r.id)}">작업실에서 고치기 →</button>` : ''
    return `<details class="vs-row" data-id="${esc(r.id)}" data-c="${c}" data-st="${r.status}"${open.has(r.id) ? ' open' : ''}><summary><span class="vs-cert"><i class="vs-mark ${c}" aria-hidden="true"></i><span class="vs-cw">${CERT[c][0]}</span></span><span class="vs-nm">${esc(nm)}${armOnly && r.id === 'V3.settle' ? '<span class="vs-tag" title="처음부터 봉제·정착을 다시 돌리지 않고, 정착한 옷에서 팔만 옮긴 결과예요">팔만 옮긴 상태</span>' : ''}${calcTag}</span><span class="vs-rs">${st}</span></summary><dl class="vs-det">${det.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('')}</dl>${fix}</details>`
  }
  function qHtml([k, q, sub]) {
    const b = rep[k]; if (!b) return ''
    const s = b.summary, n = judged(s), rows = b.rows || []
    const word = k === 'toile' ? TOILE_WORD[b.verdict] || '모름' : !n ? '모름' : k === 'ref' ? REF_WORD[b.status] : ST[b.status] || b.status
    const st = k === 'toile' ? ({ pass: 'pass', fail: 'fail' }[b.verdict] || (b.verdict === 'waiting' ? 'none' : 'undecided')) : !n ? 'wait' : k === 'ref' && b.status === 'fail' ? 'off' : b.status
    const cnt = [n ? `통과 ${s.pass} / 판정 ${n}` : '', s.fail ? `${k === 'ref' ? '벗어남' : '실패'} ${s.fail}` : '', s.warn ? `경고 ${s.warn}` : '', s.wait ? `모름 ${s.wait}` : ''].filter(Boolean).join(' · ')
    // 실제로 맞나(toile)는 줄이 적고 통과 줄(정착 · 관통 · 솔기 틈 · 천끼리 교차)도 바로 보여야 해서 접지 않는다
    const bad = k === 'toile' ? rows.slice() : rows.filter((r) => r.status === 'fail' || r.status === 'warn' || r.status === 'wait'), good = rows.filter((r) => !bad.includes(r))
    const order = { fail: 0, warn: 1, pass: 2, info: 2, wait: 3 }; bad.sort((a, b2) => order[a.status] - order[b2.status])
    const say = k === 'toile' ? b.sentence : k === 'range' ? b.sentence : ''
    const act = k === 'toile' && (b.verdict === 'waiting' || b.verdict === 'stale' || b.verdict === 'undecided') ? `<button type="button" class="tlink vs-sim" id="vsSim">실루엣에서 3D 봉제 돌리기 →</button>` : ''
    return `<details class="vs-q" data-k="${k}" data-st="${st}"${openQ.has(k) ? ' open' : ''}><summary><span class="vs-qn">${q}</span><span class="vs-qw">${word}</span><span class="vs-qc">${esc(cnt)}</span><i class="vs-tw" aria-hidden="true"></i></summary>
      <div class="vs-qb"><p class="vs-qsub">${esc(sub)}</p>${say ? `<p class="vs-say">${esc(say)}</p>` : ''}${act}
      ${bad.map((r) => rowHtml(r, k)).join('')}
      ${good.length ? `<details class="vs-rest" data-rest="${k}"${open.has('rest:' + k) ? ' open' : ''}><summary>${bad.length ? '나머지 ' : ''}통과 · 참고 ${good.length}줄 보기</summary>${open.has('rest:' + k) ? good.map((r) => rowHtml(r, k)).join('') : ''}</details>` : ''}</div></details>`
  }
  function trustHtml() {
    const A = assure; if (!A) return '<details class="vs-trust" id="vsTrust"><summary><span class="vs-qn">이 판정을 얼마나 믿어도 되나</span><span class="vs-qc">측정값을 불러오지 못했어요</span></summary></details>'
    const f = A.faults.first, t = A.faults.third, v = cur(), sex = bodyOf()?.sex === 'f' ? 'f' : 'm'
    const key = `${(v?.item || v?.garment?.item) === 'shirt' ? 'shirt' : 'tee'}-${sex}`, it = A.virtual.items[key]
    return `<details class="vs-trust" id="vsTrust"${open.has('trust') ? ' open' : ''}><summary><span class="vs-qn">이 판정을 얼마나 믿어도 되나</span><span class="vs-qc">검증기 성적 — 막아야 할 고장 ${f.reject}개 중 ${f.blocked}개를 막음(첫 측정)</span><i class="vs-tw" aria-hidden="true"></i></summary>
      <div class="vs-qb">
        <h4 class="vs-h4">검증기 성적 <small>일부러 망가뜨린 도면을 몇 개 막는가</small></h4>
        <dl class="vs-det wide">
          <dt>${esc(f.list)} · 첫 측정</dt><dd>막아야 할 고장 ${f.reject}개 중 ${f.blocked}개 막음 · 경고만 ${f.warnOnly}개 · 놓침 ${f.missed}개. 공개 근거가 있는 ${f.sourced.n}개 중에서는 ${f.sourced.blocked}개 막음. 정상 도면 ${f.normal.n}개 중 잘못 막은 것 ${f.normal.blocked}개.</dd>
          <dt>놓친 종류</dt><dd>${f.missedKinds.map(esc).join(' · ')}</dd>
          <dt>${esc(t.list)} · 첫 측정<sup>1</sup></dt><dd>막아야 할 고장 ${t.reject}개 중 ${t.blocked}개 막음(공개 근거가 있는 ${t.sourced.n}개 중 ${t.sourced.blocked}개). 경고여야 할 ${t.warn.n}개 중 놓침 ${t.warn.missed}개. 정상 도면 ${t.normal.n}개 중 잘못 막은 것 ${t.normal.blocked}개.</dd>
        </dl>
        <p class="vs-note"><sup>1</sup> ${esc(t.footnote)}</p>
        <p class="vs-note">${esc(A.faults.limit)}</p>
        <h4 class="vs-h4">가상 제작 <small>이 모델 안의 비율 — 실물 통과 비율이 아니에요</small></h4>
        <dl class="vs-det wide">
          ${it ? `<dt>${esc(it.name)} · 2D ${A.virtual.n}벌</dt><dd>공개 공차 안에서 도면을 흔든 ${A.virtual.n}벌 중 ${it.pass}벌이 같은 검사를 통과(95% 신뢰구간 ${it.ci[0]}~${it.ci[1]}벌). 지금 패턴이 아니라 표준 패턴으로 잰 값이에요.</dd>` : ''}
          <dt>가장 많은 실패 원인</dt><dd>${esc(A.virtual.topCause)}</dd>
          <dt>가정 하나의 영향</dt><dd>${esc(A.virtual.sensitivity)}</dd>
          <dt>3D ${A.virtual.sim3d.n}벌</dt><dd>${A.virtual.sim3d.n}벌 중 ${A.virtual.sim3d.pass}벌 통과. ${esc(A.virtual.sim3d.fail)}. ${esc(A.virtual.sim3d.note)} 통과 여부는 정착 · 몸 관통 · 솔기 틈 · 천끼리 교차 네 가지예요.</dd>
        </dl>
        <p class="vs-note">${esc(A.virtual.limit)}</p>
      </div></details>`
  }
  function legendHtml() {
    return `<p class="vs-legend" id="vsLegend"><span class="vs-lt">줄마다 구분</span>${Object.entries(CERT).map(([c, [w, d]]) => `<span class="vs-lg" title="${esc(d)}"><i class="vs-mark ${c}" aria-hidden="true"></i><b>${w}</b> ${esc(d.split('.')[0].replace(/했어요|이에요/, ''))}</span>`).join('')}</p>`
  }
  const bodyText = (b) => (b?.measurements?.height ? `${b.sex === 'f' ? '여' : '남'} 표준 몸(키 ${Math.round(b.measurements.height / 10)}cm · 가슴둘레 ${Math.round(b.measurements.chest / 10)}cm)` : b?.short || b?.label || '')
  function renderMain() {
    const v = cur()
    if (!v) { main.innerHTML = '<p class="vs-empty">아직 만든 패턴이 없어요. 시작에서 패턴을 만들면 여기서 검증해요.</p>'; return }
    if (!rep) { main.innerHTML = loadErr ? `<div class="vs-empty" id="vsLoadErr"><p>검증 결과를 불러오지 못했어요. (${esc(loadErr)})</p><button type="button" class="tlink" id="vsReload">다시 불러오기</button></div>` : '<p class="vs-empty vs-wait" aria-live="polite">검증하는 중이에요.</p>'; $('#vsReload')?.addEventListener('click', () => load({ force: true })); return }
    const V = verdict(), first = firstList(), b = bodyOf(), T = rep.toile
    const sc = main.querySelector('.vs-scroll')?.scrollTop || 0
    main.innerHTML = `<div class="vs-scroll" tabindex="-1">
      <header class="vs-head">
        <h2 class="vs-verdict" id="vsVerdict" data-blocked="${V.blocked}" data-hard="${V.hard}">${esc(V.t)}</h2>
        <p class="vs-sub">v${v.state.current} · ${esc(bodyText(b) || rep.bodyId || '')} 기준 · 도면을 계산으로 검사한 결과예요. 실물을 만들어 본 것이 아니에요.</p>
        ${rel ? `<p class="vs-sub" id="vsRelease"><b>출력 전 최종 검사</b> ${esc(rel.ok ? rel.sentence : `${rel.sentence.split(':')[0]} — 막는 이유 ${rel.reasons.length}개는 아래에`)}</p>` : ''}
        <p class="vs-sub" id="vsToileLine"><b>3D 가상 봉제</b> ${T?.sentence?.startsWith(TOILE_WORD[T.verdict]) ? esc(T.sentence) : `${TOILE_WORD[T?.verdict] || '모름'}${T?.sentence ? ` — ${esc(T.sentence)}` : ''}`}</p>
        ${chipSplit()}
      </header>
      ${first.length ? `<ul class="vs-first" id="vsFirst" aria-label="먼저 볼 것">${first.map((f, i) => `<li${i === 0 ? ' class="key"' : ''} data-id="${esc(f.id)}"><i class="vs-key" aria-hidden="true"></i><span class="vs-ft">${esc(f.tag)}</span><span class="vs-fx">${esc(plainText(f.text))}</span><button type="button" class="tlink vs-fix" data-fix="${esc(f.id)}">작업실에서 고치기 →</button></li>`).join('')}</ul>` : ''}
      ${legendHtml()}
      <div class="vs-qs" id="vsQs">${QS.map(qHtml).join('')}</div>
      ${trustHtml()}
    </div>`
    const S = main.querySelector('.vs-scroll'); S.scrollTop = sc
    main.querySelectorAll('.vs-fix').forEach((x) => (x.onclick = () => { const r = rowOf(x.dataset.fix) || { id: x.dataset.fix }; goFix(r) }))
    $('#vsSim')?.addEventListener('click', () => goSil())
    fade()
  }
  // 펼침 기억: details의 toggle은 번지지 않아 캡처로 듣는다. '나머지 줄'은 펼칠 때 채운다(통과 줄 100개를 미리 그리지 않게)
  main.addEventListener('toggle', (e) => {
    const d = e.target; if (!(d instanceof HTMLDetailsElement)) return
    const set = d.classList.contains('vs-q') ? openQ : open
    const id = d.classList.contains('vs-q') ? d.dataset.k : d.classList.contains('vs-row') ? d.dataset.id : d.classList.contains('vs-rest') ? 'rest:' + d.dataset.rest : d.id === 'vsTrust' ? 'trust' : null
    if (!id) return
    if (d.open) set.add(id); else set.delete(id)
    if (d.classList.contains('vs-rest') && d.open && d.children.length === 1 && rep) { const k = d.dataset.rest; d.insertAdjacentHTML('beforeend', (rep[k].rows || []).filter((r) => !['fail', 'warn', 'wait'].includes(r.status)).map((r) => rowHtml(r, k)).join('')) }
    requestAnimationFrame(fade)
  }, true)
  /** 아래에 더 있으면 아래 끝을 옅게 지운다(줄 중간에서 잘려 보이지 않게, r3 1-4) */
  function fade() { for (const [box, sel] of [[main, '.vs-scroll'], [side, '.vs-sscroll']]) { const S = box.querySelector(sel); if (S) box.classList.toggle('more', S.scrollHeight - S.clientHeight - S.scrollTop > 4) } }
  main.addEventListener('scroll', fade, { passive: true, capture: true }); side.addEventListener('scroll', fade, { passive: true, capture: true })
  addEventListener('resize', () => { if (onTab()) requestAnimationFrame(fade) })

  // ---------- 오른쪽: 고치는 방법 ----------
  const changeText = (c) => `${c.label} ${n2(c.from)} → ${n2(c.to)}${unitOf(c.unit)} (${sgn(c.delta ?? c.to - c.from)}${unitOf(c.unit)})`
  const pinText = (p) => `${p.label} ${n2(p.from)} → ${n2(p.to)}${unitOf(p.unit)}`
  function verifyLine(vf) {
    const now = rep?.classes?.counts || {}
    const part = (name, c, n) => `${name} 항목: 통과 ${c.pass} · 실패 ${c.fail} · 경고 ${c.warn}${n ? ` (지금 패턴: 통과 ${n.pass} · 실패 ${n.fail} · 경고 ${n.warn})` : ''}`
    return [part('제작', vf.A, now.A), part('착용', vf.B, now.B)]
  }
  /** 엔진 margin(kind · minimal · items · full · note) 그대로: 여유 있음 / 없음 한 줄 */
  const marginLine = (m) => (m.items?.length ? `여유 있음 — ${m.items.map((x) => `${esc(x.label)} ${n2(x.mm)}mm 더(공차 ${n2(x.fullMm)}mm${x.source ? `, ${esc(x.source)}` : ''})`).join(' · ')}${m.full ? '' : ' · 공차만큼은 못 채움'}. ${esc(m.note || '')}` : `여유 없음 — ${esc(m.note || '')}`)
  function candHtml(c, i, sel) {
    const vf = c.verify, ni = vf.newIssues || []
    const what = c.changes.length ? c.changes.map((x) => `<li>${esc(changeText(x))}</li>`).join('') : '<li>다른 치수는 바꾸지 않아도 돼요</li>'
    return `<article class="vs-cand${sel ? ' sel' : ''}" data-i="${i}">
      <h4 class="vs-ch"><span class="vs-cn">방법 ${i + 1}${c.margin ? ` · ${c.margin.minimal ? '최소로 바꾸기' : '여유 두기'}` : ''}</span></h4>
      <dl class="vs-det">
        <dt>무엇을 얼마나</dt><dd><ul class="vs-chg">${what}</ul></dd>
        <dt>이유</dt><dd>${esc(plainText(c.reason))}</dd>
        ${c.margin ? `<dt>여유</dt><dd class="vs-margin" data-minimal="${!!c.margin.minimal}">${marginLine(c.margin)}</dd>` : ''}
        <dt>다시 검증</dt><dd>${verifyLine(vf).map(esc).join('<br>')}<br>${esc(vf.final?.sentence || '')}<br><span class="vs-dim">성적서 항목까지 합쳐 분류별로 센 수예요. 왼쪽 ‘만들 수 있나’는 그중 봉제 검사 줄만 세어 수가 달라요.${vf.note ? ` ${esc(vf.note)}` : ''}</span></dd>
        ${ni.length ? `<dt>새로 생기는 것 ${ni.length}</dt><dd><ul class="vs-chg">${ni.slice(0, 4).map((x) => `<li>${x.cls === 'C' ? '표준에서 벗어남' : x.cls === 'R' ? '요청한 치수와 다름' : ST[x.status] || x.status}: ${esc(plainText(x.sentence))}</li>`).join('')}${ni.length > 4 ? `<li>외 ${ni.length - 4}개</li>` : ''}</ul></dd>` : ''}
      </dl>
      ${sel ? `<figure class="vs-pv" id="vsPv">${rp.pv ? pvSvg(rp.pv) : rp.pvErr ? `<p class="vs-dim">미리보기 도면을 만들지 못했어요. (${esc(rp.pvErr)})</p>` : '<p class="vs-dim">미리보기 도면을 그리는 중이에요.</p>'}</figure>` : `<button type="button" class="tlink vs-pvb" data-i="${i}" aria-label="방법 ${i + 1} 미리보기">미리보기</button>`}
    </article>`
  }
  /** 미리보기 도면: 지금(점선) 위에 이 방법(실선). 모양이 달라진 조각만 빨강 — 미리보는 동안 화면의 빨강은 이것 하나 */
  function pvSvg(g2) {
    const g1 = cur()?.garment; if (!g1) return ''
    const path = (g, lay) => { const out = {}; for (const pc of g.pieces) { const l = lay[pc.id]; if (!l || l.hidden) continue; let d = '', sig = ''; for (const s of sampleEdges(pc, 6)) { d += 'M' + s.pts.map((p) => `${(p[0] + l.dx).toFixed(1)} ${(p[1] + l.dy).toFixed(1)}`).join('L'); sig += s.pts.map((p) => `${p[0].toFixed(0)},${p[1].toFixed(0)}`).join(' ') } out[pc.id] = { d, sig, pts: sampleEdges(pc, 24).flatMap((s) => s.pts.map((p) => [p[0] + l.dx, p[1] + l.dy])) } } return out }
    const A = path(g1, g1.layout || {}), B = path(g2, g1.layout || {})   // 같은 자리에 겹쳐야 차이가 보인다(지금 버전의 배치)
    const all = [...Object.values(A), ...Object.values(B)].flatMap((x) => x.pts); if (!all.length) return ''
    const x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0])), y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1])), m = 16
    const changed = Object.keys(B).filter((id) => !A[id] || A[id].sig !== B[id].sig)
    return `<svg viewBox="${(x0 - m).toFixed(0)} ${(y0 - m).toFixed(0)} ${(x1 - x0 + 2 * m).toFixed(0)} ${(y1 - y0 + 2 * m).toFixed(0)}" role="img" aria-label="지금 도면 위에 이 방법의 도면을 겹친 그림. 달라지는 조각 ${changed.length}개">
      ${Object.values(A).map((x) => `<path class="pv-old" d="${x.d}"/>`).join('')}${Object.entries(B).map(([id, x]) => `<path class="${changed.includes(id) ? 'pv-new' : 'pv-same'}" d="${x.d}"/>`).join('')}</svg>
      <figcaption><span><i class="pv-k old" aria-hidden="true"></i>지금</span><span><i class="pv-k new" aria-hidden="true"></i>이 방법으로 달라지는 조각 ${changed.length}개</span></figcaption>`
  }
  function resultHtml() {
    const r = rp.res, P = (r.pinned || []).map(pinText).join(' · ')
    const head = `<p class="vs-rq" id="vsReq"><b>${esc(rp.title)}</b>${P ? `<br>지킬 값: ${esc(P)}` : ''}</p>`
    if (r.status === 'ask') return `${head}<div class="vs-none" id="vsAsk"><p class="vs-ask">${esc(plainText(r.ask || ''))}</p></div>`
    if (r.status === 'unsat') {
      const u = r.unsat || {}, f = u.furthest
      const far = f ? (Math.abs(f.movedMm) > 0.05 ? `${f.label} ${n2(f.value)}${unitOf('cm')}(${sgn(f.value - f.from)}cm)까지는 돼요${f.changes?.length ? ` — ${f.changes.map(changeText).join(', ')}` : ''}. 원한 거리 ${sgn(f.wantMm / 10)}cm 중 ${sgn(f.movedMm / 10)}cm` : `${f.label}${josa(f.label)} 지금 값 ${n2(f.from)}cm에서 그쪽으로 더 갈 수 없어요`) : '이 값으로는 통과하는 조합을 찾지 못했어요. 어디까지 되는지는 선을 고치다 멈춘 요청에서만 계산해요'
      return `${head}<div class="vs-none" id="vsUnsat"><h4 class="vs-ch">조건을 모두 지키는 방법이 없어요</h4>
        <dl class="vs-det"><dt>어디까지</dt><dd id="vsFar">${esc(far)}</dd>
        <dt>못 지키는 조건</dt><dd><ul class="vs-chg" id="vsBlocked">${(u.blocked || []).map((b) => `<li>${esc(plainText(b.reason))}</li>`).join('') || '<li>이유를 받지 못했어요</li>'}</ul></dd>
        <dt>찾아본 범위</dt><dd>${esc(u.searched || '')}</dd></dl>
        <p class="vs-ask" id="vsAskLine">${esc(plainText(r.ask || ''))}</p>
        <button type="button" class="tlink" id="vsAnswer">지킬 값을 바꿔 다시 찾기</button></div>`
    }
    if (!r.candidates?.length) return `${head}<div class="vs-none" id="vsNoNeed"><h4 class="vs-ch">고칠 것이 없어요</h4><p>지금 패턴은 막는 조건을 모두 통과해요. 후보를 만들지 않았어요.</p></div>`
    return `${head}<p class="vs-cnt" id="vsCnt">방법 ${r.candidates.length}개 · 바꾸는 양이 적은 순서</p>${r.candidates.map((c, i) => candHtml(c, i, rp.sel === i)).join('')}`
  }
  function sideHtml() {
    const v = cur(); if (!v) return ''
    const stop = getStop?.(), A = assure?.repair
    const blocked = rel && !rel.ok, hard = rel ? rel.warnings.filter((w) => w.cls === 'B' && w.status === 'fail').length : 0
    let body
    if (rp.state === 'loading') body = `<p class="vs-rq"><b>${esc(rp.title)}</b></p><p class="vs-wait" id="vsFinding" aria-live="polite">방법을 계산하는 중이에요.</p>`
    else if (rp.state === 'error') body = `<p class="vs-rq"><b>${esc(rp.title)}</b></p><div class="vs-none" id="vsErr" role="alert"><h4 class="vs-ch">고치는 방법을 받아오지 못했어요</h4><p>${esc(rp.err)} 패턴은 바뀌지 않았어요.</p><button type="button" class="tlink" id="vsRetry">다시 시도</button></div>`
    else if (rp.state === 'done') body = resultHtml()
    else body = ''
    const hs = handles.filter((h) => h.param && h.limits)
    const form = hs.length ? `<details class="vs-pin" id="vsPin"${rp.pinOpen ? ' open' : ''}><summary>치수 하나를 정해 놓고 찾기</summary>
        <form id="vsPinForm"><label for="vsPinKey">지킬 치수</label><select id="vsPinKey">${hs.map((h) => `<option value="${esc(h.param)}"${rp.pinKey === h.param ? ' selected' : ''}>${esc(h.label)} — 지금 ${n2(h.value)}${unitOf(h.unit)}</option>`).join('')}</select>
        <label for="vsPinVal">지킬 값</label><span class="vs-inp"><input id="vsPinVal" type="number" step="0.1" inputmode="decimal" value="${esc(rp.pinVal ?? '')}" required><span id="vsPinUnit">cm</span></span>
        <p class="vs-dim" id="vsPinLim"></p><button type="submit" class="tlink">이 값을 지키는 방법 찾기</button></form></details>` : ''
    const starts = rp.state === 'idle' || rp.state === 'done' || rp.state === 'error' ? `<div class="vs-starts${rp.state === 'idle' ? '' : ' after'}">
        ${stop ? `<div class="vs-start" id="vsStop"><p><b>방금 멈춘 고치기</b><br>${esc(stop.label)} ${sgn(stop.wantMm / 10)}cm를 원했고 ${Math.abs(stop.gotMm) > 0.05 ? `${sgn(stop.gotMm / 10)}cm에서` : '시작한 자리에서'} 멈췄어요.${stop.reason ? ` ${esc(stop.reason)}` : ''}</p><button type="button" class="tlink" id="vsFindStop">끝까지 가는 방법 찾기</button></div>` : ''}
        <div class="vs-start" id="vsNow"><p>${blocked ? '지금 패턴은 최종 검사에서 멈춰요.' : hard ? `지금 패턴은 입기 어려운 곳이 ${hard}곳 있어요.` : '지금 패턴은 막는 조건이 없어요.'}</p><button type="button" class="tlink" id="vsFindNow">지금 패턴 그대로 고칠 방법 찾기</button></div>
        ${form}</div>` : ''
    return `<div class="vs-sscroll"><h3 class="sh">고치는 방법</h3>
      <p class="vs-how">지킬 값은 그대로 두고, 나머지 치수를 가장 적게 바꿔 검증을 통과하는 방법을 계산해요. 최대 3개. 고르기 전에는 패턴이 바뀌지 않아요.</p>
      ${body}${starts}
      ${A ? `<p class="vs-note" id="vsRepairScore">자동 수정 성적: 한계에서 멈춘 요청 ${A.n}건 중 ${A.solved}건에서 방법을 찾음 · 답 없음 ${A.unsat}건 · 검증을 통과하지 못하는 후보를 낸 경우 ${A.falsePass}건. ${esc(A.limit)}</p>` : ''}</div>`
  }
  function renderSide() {
    const sc = side.querySelector('.vs-sscroll')?.scrollTop || 0
    side.innerHTML = sideHtml()
    const S = side.querySelector('.vs-sscroll'); if (S) S.scrollTop = sc
    document.getElementById('screen-verify').classList.toggle('previewing', rp.sel != null)
    $('#vsFindNow')?.addEventListener('click', () => find({}, '지금 패턴 그대로'))
    $('#vsFindStop')?.addEventListener('click', () => { const s = getStop(); if (!s) return; const rest = s.wantMm - s.gotMm; find({ drag: { id: s.id, dxMm: s.axis === 'x' ? rest : 0, dyMm: s.axis === 'y' ? rest : 0 } }, `${s.label} ${sgn(s.wantMm / 10)}cm까지`) })
    $('#vsRetry')?.addEventListener('click', () => find(rp.req, rp.title))
    $('#vsAnswer')?.addEventListener('click', () => { rp.pinOpen = true; renderSide(); $('#vsPinVal')?.focus() })
    side.querySelectorAll('.vs-pvb').forEach((b) => (b.onclick = () => preview(+b.dataset.i)))
    const key = $('#vsPinKey'), val = $('#vsPinVal')
    if (key) {
      const sync = () => { const h = handles.find((x) => x.param === key.value); if (!h) return; val.min = h.limits[0]; val.max = h.limits[1]; $('#vsPinUnit').textContent = unitOf(h.unit); $('#vsPinLim').textContent = `넣을 수 있는 범위 ${h.limits[0]}~${h.limits[1]}${unitOf(h.unit)}`; rp.pinKey = key.value }
      key.onchange = () => { sync(); if (!rp.pinVal) val.value = '' }; sync()
      val.oninput = () => { rp.pinVal = val.value }
      $('#vsPin').addEventListener('toggle', (e) => { rp.pinOpen = e.target.open })
      $('#vsPinForm').onsubmit = (e) => { e.preventDefault(); const h = handles.find((x) => x.param === key.value), n = Number(val.value); if (!h || !Number.isFinite(n) || val.value === '') { val.focus(); return } find({ pins: { [h.param]: n } }, `${h.label} ${n2(n)}${unitOf(h.unit)}로 지키기`) }
    }
    onChange?.(); fade()
  }
  async function find(req, title) {
    const my = ++rpSeq, keep = { pinOpen: rp.pinOpen, pinKey: rp.pinKey, pinVal: rp.pinVal }
    rp = { state: 'loading', req, title, ...keep }; renderSide()
    let r = null, err = null
    try {
      const x = await fetch('/api/repair', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(req) })
      if (!x.ok) err = `서버가 요청을 받지 못했어요(HTTP ${x.status}).`; else r = await x.json()
      if (r && !r.status) { err = '서버 답의 형식이 달라요.'; r = null }
    } catch (e) { err = '서버에 닿지 못했어요.' }
    if (my !== rpSeq) return
    rp = r ? { state: 'done', req, title, res: r, sel: null, ...keep } : { state: 'error', req, title, err, ...keep }
    renderSide()
    if (!r) guide.say('고치는 방법을 받아오지 못했어요. 패턴은 그대로예요.', { state: 'error' })
    if (r) guide.say(r.status === 'unsat' || r.status === 'ask' ? (r.ask || '방법을 찾지 못했어요.') : r.candidates?.length ? `방법 ${r.candidates.length}개를 찾았어요. 미리보기를 눌러 보세요.` : '고칠 것이 없어요.', { state: r.status === 'unsat' || r.status === 'ask' ? 'asking' : 'done' })
  }
  async function preview(i) {
    const c = rp.res?.candidates?.[i], v = cur(); if (!c || !v) return
    rp.sel = i; rp.pv = null; rp.pvErr = null; renderSide()
    const my = rpSeq
    const r = await post('/api/preview', { input: c.input, item: v.item || v.garment.item, options: v.garment.options }).catch((e) => ({ ok: false, errors: [String(e.message || e)] }))
    if (my !== rpSeq || rp.sel !== i) return
    if (r?.ok && r.garment) rp.pv = r.garment; else rp.pvErr = (r?.errors || ['응답 없음']).join(' / ')
    renderSide()
    side.querySelector('.vs-cand.sel')?.scrollIntoView({ block: 'nearest' })
    guide.say(`방법 ${i + 1} 미리보기예요. 확정하면 새 버전 하나로 저장하고, 되돌릴 수 있어요.`, { state: 'asking' })
  }
  function cancelPreview() { if (rp.sel == null) return false; rp.sel = null; rp.pv = null; renderSide(); guide.say('미리보기를 닫았어요. 패턴은 그대로예요.'); return true }
  async function confirm() {
    const c = rp.res?.candidates?.[rp.sel]; if (!c) return
    const r = await post('/api/apply', { input: c.input, label: `자동 수정: ${c.label}` }).catch(() => null)
    if (!r?.ok) { guide.say(`확정하지 못했어요. ${r?.ask || '서버에 닿지 못했어요.'} 패턴은 그대로예요.`, { state: 'error' }); return }
    rpSeq++; rp = { state: 'idle' }; clearStop?.()
    await reload()
    const nv = cur()?.state.current
    toast(`v${nv} 자동 수정 확정`, { label: '되돌리기', run: undo })
    guide.say(`확정했어요. ${c.label} — 아래에서 다시 검증한 결과를 보세요.`, { state: 'done' })
  }
  function render() { renderMain(); renderSide() }

  return {
    /** 화면에 들어올 때 · 상태가 바뀐 뒤(app.js renderAll) */
    enter() { return load() },
    refresh() { if (rp.state !== 'idle' && rp.res && cur()?.state.current !== rp.res.v) { rpSeq++; rp = { state: 'idle' } } if (onTab()) return load(); loadedKey = '' },
    /** 3D 봉제가 끝났다(작업실 3D · 실루엣): 보고 있으면 toile까지 다시 판정 */
    simDone() { if (onTab()) load(); else loadedKey = '' },
    next() { return rp.sel != null ? { label: '이 방법으로 확정', key: '↵', run: confirm, cancel: true } : { label: '실루엣에서 보기', key: '↵', run: () => goSil() } },
    cancel: cancelPreview,
    get previewing() { return rp.sel != null },
    get state() { return { repair: rp.state, status: rp.res?.status || null, n: rp.res?.candidates?.length ?? null, sel: rp.sel ?? null, busy, hasReport: !!rep, toile: rep?.toile?.verdict || null, err: loadErr } },
    find, preview, confirm,
  }
}
