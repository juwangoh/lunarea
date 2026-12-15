// 화면 3(docs/screen-1203.md 3절, verify-bc-1203 '카드 + 기본 위치로 축소'): 디테일 카드 5종 → 기본 위치에 놓기 → 옮기기(1cm) · 떼기 · 되돌리기.
// 값은 전부 서버 것: GET /api/parts/defs(종류 · 놓을 수 있는지 · 이유 · 놓인 부품) · POST /api/parts(add · move · remove → 버전 1개, 이력 문장) · /api/verify-all의 부품 줄(V1.part.<id>.<규칙>) · garment.partsTrim(도면 좌표).
// 끌어 놓기 · 스냅은 만들지 않았다(축소 결정). 이 파일이 정하는 것은 그림 아이콘과 옮기기 걸음(10mm [화면 규칙])뿐이다
import { plainText } from '/app/verify-screen.js'

const $ = (s) => document.querySelector(s)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const STEP_MM = 10
// 그림 카드(24×24 선 그림). 실제 모양은 놓은 뒤 도면에 엔진 좌표로 그려진다
const ICON = {
  patchPocket: '<path d="M6 5h12v10.500a3.500 3.500 0 0 1-3.500 3.500h-5A3.500 3.500 0 0 1 6 15.500z"/><path d="M6 8h12"/>',
  pocketFlap: '<path d="M5 7h14v6l-7 5-7-5z"/><circle cx="12" cy="13.500" r="1"/>',
  buttons: '<circle cx="12" cy="6" r="2.500"/><circle cx="12" cy="12" r="2.500"/><circle cx="12" cy="18" r="2.500"/>',
  rivet: '<circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2.500"/>',
  label: '<rect x="4" y="8" width="16" height="8"/><path d="M7 12h10"/>',
}
// 옮길 수 있는 방향(엔진 place의 xMm = 앞중심에서 거리, yMm = 위에서 아래로). 포켓에 붙는 플랩 · 리벳과 단추 줄은 따로 옮기지 않는다(포켓 · 단추 규칙을 따라간다)
const MOVES = {
  patchPocket: [['앞중심 쪽', -STEP_MM, 0], ['옆선 쪽', STEP_MM, 0], ['위', 0, -STEP_MM], ['아래', 0, STEP_MM]],
  label: [['위', 0, -STEP_MM], ['아래', 0, STEP_MM]],
}
const ST = { pass: '통과', warn: '경고', fail: '실패', info: '참고' }

export function createDetails({ post, guide, toast, getView, reload, undo, showPiece = null }) {
  const box = $('#details'); if (!box) return { refresh() {}, draw() {}, setReport() {} }
  let defs = null, err = null, seq = 0, busy = false, sel = null, why = null, rows = [], stale = true
  const cur = () => { const v = getView(); return v && !v.empty ? v : null }
  const onTab = () => document.body.dataset.tab === 'work'
  const key = () => { const v = cur(); return v ? `${v.state.current}:${v.state.versions.find((x) => x.v === v.state.current)?.ts}` : '' }
  let loaded = '', pendingShow = null

  async function refresh() {
    if (!onTab()) { stale = true; return }
    stale = false
    const v = cur(), my = ++seq
    if (!v) { defs = null; err = null; loaded = ''; render(); return }
    if (key() === loaded && defs) { render(); return }
    const r = await fetch('/api/parts/defs').then((x) => (x.ok ? x.json() : Promise.reject(new Error(`HTTP ${x.status}`)))).catch((e) => ({ error: String(e.message || e) }))
    if (my !== seq) return
    if (r.defs) { defs = r; err = null; loaded = key() } else { defs = null; err = r.error || '응답 없음'; loaded = '' }
    if (sel && !defs?.parts.some((p) => p.id === sel)) sel = null
    render()
    if (pendingShow) { const id = pendingShow; pendingShow = null; show(id) }
  }
  /** 작업대가 받은 검증 보고서에서 부품 줄만 쓴다 */
  function setReport(rep) { rows = (rep?.make?.rows || []).filter((r) => r.kind === 'part' && r.partId); if (onTab() && defs) { render(); draw() } }
  const rowsOf = (id) => rows.filter((r) => r.partId === id)
  /** 빨강 한 곳: 실패 줄이 있는 첫 부품 */
  const badPart = () => defs?.parts.find((p) => rowsOf(p.id).some((r) => r.status === 'fail'))?.id || null

  function render() {
    const v = cur()
    if (!v) { box.hidden = true; return }
    box.hidden = false
    if (err) { box.innerHTML = `<h3 class="sh">디테일</h3><p class="det-note" id="detErr">디테일 목록을 받아오지 못했어요. (${esc(err)})</p><button type="button" class="tlink det-act" id="detRetry">다시 불러오기</button>`; $('#detRetry').onclick = () => { loaded = ''; refresh() }; return }
    if (!defs) { box.innerHTML = '<h3 class="sh">디테일</h3>'; return }
    const bad = badPart(), placed = defs.parts, rej = defs.rejected || []
    // 다시 그려도 포커스가 남게(옮기기를 이어서 누를 수 있게): 지금 포커스의 자리(부품 id + 버튼 종류)를 적어 두었다가 되찾는다
    const A = document.activeElement, keep = box.contains(A) ? { id: A.closest('.det-p')?.dataset.id, type: A.dataset.type, dx: A.dataset.dx, dy: A.dataset.dy, rm: A.classList.contains('det-rm') } : null
    box.innerHTML = `<h3 class="sh">디테일<small class="t-data" id="detN">${placed.length ? `놓은 것 ${placed.length}` : ''}</small></h3>
      <p class="det-note">누르면 기본 위치에 놓여요. 놓은 뒤 1cm씩 옮길 수 있어요.</p>
      <div class="det-cards" id="detCards" role="group" aria-label="디테일 종류">${defs.defs.map((d) => `<button type="button" class="det-card${d.available ? '' : ' off'}" data-type="${esc(d.type)}" aria-disabled="${!d.available}"${d.available ? '' : ` aria-describedby="detWhy"`}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[d.type] || ''}</svg><span>${esc(d.label)}</span><em>${d.available ? '놓기' : '놓을 수 없음'}</em></button>`).join('')}</div>
      ${why ? `<p class="det-why" id="detWhy" role="status">${esc(plainText(why))}</p>` : ''}
      ${placed.length ? `<ul class="det-list" id="detList" aria-label="놓은 디테일">${placed.map((p) => {
        const rs = rowsOf(p.id), f = rs.filter((r) => r.status === 'fail'), w = rs.filter((r) => r.status === 'warn'), on = sel === p.id
        const word = !rs.length ? '' : f.length ? `실패 ${f.length}` : w.length ? `경고 ${w.length}` : `통과 ${rs.length}`
        const first = f[0] || w[0]
        return `<li class="det-p${on ? ' on' : ''}${p.id === bad ? ' bad' : ''}" data-id="${esc(p.id)}" data-st="${f.length ? 'fail' : w.length ? 'warn' : rs.length ? 'pass' : ''}">
          <button type="button" class="det-ph" aria-expanded="${on}"><i class="det-mark" aria-hidden="true"></i><span class="det-nm">${esc(p.name)}</span><span class="det-st">${word}</span><small>${esc(p.detail || '')}</small></button>
          ${first ? `<p class="det-why">${esc(plainText(first.reason))}${first.fixText ? ` ${esc(plainText(first.fixText))}.` : ''}</p>` : ''}
          ${on ? `<div class="det-ops">${(MOVES[p.type] || []).map(([name, dx, dy]) => `<button type="button" class="tlink det-act" data-dx="${dx}" data-dy="${dy}">${name} 1cm</button>`).join('')}${MOVES[p.type] ? '' : `<span class="det-note">${p.type === 'buttons' ? '단추 줄은 엔진 단추 규칙대로 놓여요.' : '포켓을 옮기면 같이 움직여요.'}</span>`}<button type="button" class="tlink det-act det-rm">떼기</button></div>` : ''}
        </li>` }).join('')}</ul>` : ''}
      ${rej.length ? `<p class="det-why" id="detRej">${rej.map((r) => esc(plainText(r.reason))).join(' ')}</p>` : ''}`
    box.querySelectorAll('.det-card').forEach((b) => (b.onclick = () => add(b.dataset.type)))
    box.querySelectorAll('.det-p').forEach((li) => {
      const id = li.dataset.id
      li.querySelector('.det-ph').onclick = () => { sel = sel === id ? null : id; render(); draw(); if (sel) show(sel); box.querySelector(`.det-p[data-id="${id}"] .det-ph`)?.focus() }
      li.querySelectorAll('[data-dx]').forEach((b) => (b.onclick = () => act({ action: 'move', id, dxMm: +b.dataset.dx, dyMm: +b.dataset.dy }, `[data-dx="${b.dataset.dx}"][data-dy="${b.dataset.dy}"]`)))
      const rm = li.querySelector('.det-rm'); if (rm) rm.onclick = () => act({ action: 'remove', id })
    })
    if (keep) { const li = keep.id ? box.querySelector(`.det-p[data-id="${keep.id}"]`) : null; (keep.type ? box.querySelector(`.det-card[data-type="${keep.type}"]`) : !li ? null : keep.dx != null ? li.querySelector(`[data-dx="${keep.dx}"][data-dy="${keep.dy}"]`) : keep.rm ? li.querySelector('.det-rm') : li.querySelector('.det-ph'))?.focus({ preventScroll: true }) }
  }
  /** 고른 · 방금 놓은 디테일이 있는 조각이 도면 칸에 보이게(3D를 편 좁은 칸에서는 한 조각만 보인다) */
  const show = (id) => { const pc = defs?.parts.find((p) => p.id === id)?.place?.piece; if (pc) showPiece?.(pc) }
  async function add(type) {
    const d = defs?.defs.find((x) => x.type === type); if (!d || busy) return
    if (!d.available) { why = d.why || '지금은 놓을 수 없어요.'; render(); guide.say(plainText(why), { state: 'asking' }); box.querySelector(`.det-card[data-type="${type}"]`)?.focus(); return }
    why = null
    await act({ action: 'add', type })
  }
  /** 서버가 새 버전을 만든다 → 다시 받고 → 되돌리기 토스트. 실패는 이유를 말하고 패턴은 그대로 */
  async function act(req, refocus) {
    if (busy) return; busy = true
    const r = await post('/api/parts', req).catch(() => null)
    if (!r?.ok) { busy = false; why = r?.ask || '서버에 닿지 못했어요. 패턴은 그대로예요.'; render(); guide.say(plainText(why), { state: r ? 'asking' : 'error' }); return r }
    why = null
    if (req.action === 'add') sel = r.id; if (req.action === 'remove' && sel === req.id) sel = null
    loaded = ''
    await reload()
    busy = false
    toast(`v${r.v} ${r.label}`, { label: '되돌리기', run: undo })
    if (req.action === 'add') pendingShow = r.id
    const bad = (r.checks || []).find((c) => c.status === 'fail')
    guide.say(bad ? plainText(bad.reason) : `${r.label}.`, { state: bad ? 'asking' : 'done' })
    if (refocus && sel) requestAnimationFrame(() => box.querySelector(`.det-p[data-id="${sel}"] ${refocus}`)?.focus())
    return r
  }
  /** 도면 위에 놓인 디테일(엔진 partsTrim 좌표 그대로). 고른 것 = 굵은 선, 규칙을 어긴 한 곳 = 빨강 */
  function draw() {
    const svg = $('#canvas svg'), g = cur()?.garment; if (!svg) return
    svg.querySelector('.det-layer')?.remove()
    // 빨강 하나: 규칙을 어긴 디테일이 있으면 그쪽만 빨강이고 `원형과 차이` 선은 회색 굵은 선으로 보인다(화면 표시만)
    $('#canvas').classList.toggle('det-bad', !!badPart() && !!g?.partsTrim && document.body.dataset.tab === 'work')
    const t = g?.partsTrim; if (!t || document.body.dataset.tab !== 'work') return
    const bad = badPart(), NS = 'http://www.w3.org/2000/svg', L = document.createElementNS(NS, 'g')
    L.setAttribute('class', 'det-layer')
    const cls = (id) => `det-d${id === bad ? ' bad' : ''}${id === sel ? ' on' : ''}`
    for (const p of t.paths || []) { const l = g.layout?.[p.piece]; if (!l || l.hidden) continue; const e = document.createElementNS(NS, 'path'); e.setAttribute('d', 'M' + p.path.map((q) => `${(q[0] + l.dx).toFixed(1)} ${(q[1] + l.dy).toFixed(1)}`).join('L') + (p.closed ? 'Z' : '')); e.setAttribute('class', cls(p.partId)); e.dataset.part = p.partId; L.appendChild(e) }
    for (const d of t.discs || []) { const l = g.layout?.[d.piece]; if (!l || l.hidden) continue; const e = document.createElementNS(NS, 'circle'); e.setAttribute('cx', (d.at[0] + l.dx).toFixed(1)); e.setAttribute('cy', (d.at[1] + l.dy).toFixed(1)); e.setAttribute('r', (d.d / 2).toFixed(1)); e.setAttribute('class', cls(d.partId)); e.dataset.part = d.partId; L.appendChild(e) }
    svg.appendChild(L)
  }
  // 낮은 화면에서 디테일 카드가 왼쪽 열 아래로 밀려 있으면 조각 제목 줄에 `디테일 ↓`(누르면 그 자리로)
  const jump = $('#detJump'), lp = box.closest('.lp')
  function mark() { if (!jump) return; const b = box.getBoundingClientRect(), l = lp.getBoundingClientRect(), c = box.querySelector('.det-cards')?.getBoundingClientRect(); jump.hidden = box.hidden || !c || c.bottom <= l.bottom - 8 || document.body.dataset.tab !== 'work' }   // 카드 다섯 장이 다 보이지 않을 때만
  if (jump) { jump.onclick = () => { box.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); box.querySelector('.det-card')?.focus({ preventScroll: true }) }; lp.addEventListener('scroll', mark, { passive: true }); addEventListener('resize', () => requestAnimationFrame(mark)); new MutationObserver(() => requestAnimationFrame(mark)).observe(lp, { childList: true, subtree: true }) }
  return { refresh, draw, setReport, mark, enter() { if (stale) refresh() }, get state() { return { n: defs?.parts.length ?? null, v: defs?.v ?? null, sel, bad: badPart(), busy, err, rows: rows.length } } }
}
