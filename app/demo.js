// 화면 4(docs/screen-1203.md 4절 · build-1208 B2): 1분 체험. 메인의 `1분 체험 보기` 버튼을 눌렀을 때만 시작한다(12/4 사용자 결정: 무입력 자동 시작 없음 — 이 파일에 타이머로 시작하는 길이 없다). 손을 대면(키 · 누름 · 휠) 그 자리에서 멈춘다.
// 연출이 아니라 앱의 실제 길을 그대로 탄다: POST /api/create(표준 M 티) → 작업실 선 고치기 한 번(/api/drag → /api/apply) → 왜(차이 행) → 실루엣에서 고친 버전을 실제로 꿰매 입힘(캐시 없는 새 계산 = 배치 · 봉제 · 정착 장면, 진행 표시 = app.js simUi) → 검증 화면(/api/verify-all).
// 12/9 L4(사용자 결정): 시연 순서 = 선 고치기 → 봉제 재생. 전에는 3D가 선 고치기 앞이라 미리 계산한 정착만 보였다.
// 체험이 만든 버전 2개는 이름에 `1분 체험`이 붙어 이력에 남는다(지우는 API가 없다). 끝까지 가면 바로 체험 전 버전으로 되돌리고(POST /api/checkout), 중간에 멈추면 그 자리에서 쓸 수 있게 두되 `체험 전으로`를 보인다. 걸음 시간 · 고치는 양은 [튜닝]
const $ = (s) => document.querySelector(s)
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
export const DEMO = {
  input: { chestHalfCm: 52, lengthCm: 71 },   // 표준 레귤러 크루넥 M(memory 11/20). 미리 계산한 3D(tee-m · tee-f)가 있는 치수
  handle: 'underarm', axis: 'y', mm: 10,                 // 진동을 10mm 내림 = 진동 깊이 +1.0cm [튜닝]. 12/4 표준 M 티에서 핸들 10개 × 5값을 실제로 재서 고름: 성적서 실패 0(81 → 82/84) · 체형 범위 그대로(경고) · 차이 행 1개가 바뀌는 유일한 방향(다른 핸들은 체형 범위가 실패로 바뀜)
  hold: { pattern: 6500, edit: 12000, sil: 9000, settled: 1600, verify: 9000 },   // ms [튜닝]. sil = 3D 단계 최소 머묾, settled = 정착 뒤 SETTLED가 걷힐 때까지 머묾. 3D 기다림 상한 simWait
  simWait: 16000,
}
const STEPS = ['실측 → 패턴', '선 고치기 · 왜', '꿰매 입혀 보기', '검증', '끝']

export function createDemo({ post, guide, getView, load, setTab, wb, simDone }) {
  const bar = $('#demoBar')
  let run = null   // { step, auto, origV, t0, marks:{}, timers }
  let last = null  // 끝났거나 멈춘 체험: { origV, v, state: 'done' | 'stopped' }
  const sleep = (ms, R) => new Promise((ok) => { const t = setTimeout(ok, ms * (window.__demoScale ?? 1)); R.timers.push(t) })   // __demoScale: 시험에서만 머무는 시간을 줄인다(길 자체는 같다)
  const alive = (R) => run === R
  const waitFor = async (fn, ms, R) => { const t0 = performance.now(); await sleep(400, R); while (performance.now() - t0 < ms) { if (!alive(R)) return false; if (fn()) return true; await sleep(120, R) } return false }
  function paint() {
    if (!bar) return
    const R = run, L = last
    document.body.classList.toggle('demo-on', !!R || !!L)
    bar.hidden = !R && !L
    if (R) bar.innerHTML = `<b class="demo-t">1분 체험</b><span class="demo-n">${R.step + 1} / ${STEPS.length} · ${STEPS[R.step]}</span><span class="demo-dots" role="img" aria-label="${STEPS.length}단계 중 ${R.step + 1}단계">${STEPS.map((_, i) => `<i class="${i <= R.step ? 'on' : ''}"></i>`).join('')}</span><span class="demo-h">손대면 멈춰요</span>`
    else if (L) {
      bar.innerHTML = `<b class="demo-t">${L.state === 'done' ? '1분 체험 끝' : '체험을 멈췄어요'}</b>${L.state === 'done' ? `<a class="tlink demo-a" id="demoPdf" href="/api/print.pdf?v=${L.v}" download="lunarea-v${L.v}.pdf">결과 PDF 받기</a>` : '<span class="demo-h">여기서 바로 써도 돼요</span>'}<button type="button" class="tlink demo-a" id="demoFresh">처음부터 직접 해 보기</button>${L.origV && !L.restored ? `<button type="button" class="tlink demo-a" id="demoBack">체험 전으로(v${L.origV})</button>` : ''}<button type="button" class="tlink demo-a" id="demoClose" aria-label="체험 줄 닫기">닫기</button>`
      $('#demoFresh').onclick = async () => { await restore(); setTab('start') }
      const b = $('#demoBack'); if (b) b.onclick = () => restore()
      $('#demoClose').onclick = () => { last = null; paint() }
    }
  }
  /** 체험 전 버전으로(체험이 만든 버전은 이력에 남는다) */
  async function restore() {
    const L = last; last = null; paint()
    if (!L?.origV) return false
    const v = getView(); if (!v || v.empty || v.state.current === L.origV) return false
    const r = await post('/api/checkout', { v: L.origV }).catch(() => null)
    if (r?.ok === false) { guide.say(r.ask || '체험 전 버전으로 돌아가지 못했어요.', { state: 'error' }); return false }
    await load(); guide.say(`체험 전 버전(v${L.origV})으로 돌아왔어요.`, { state: 'done' }); return true
  }
  function stop(why = 'input') {
    const R = run; if (!R) return
    run = null; R.timers.forEach(clearTimeout)
    last = { origV: R.origV, v: getView()?.state?.current, state: why === 'done' ? 'done' : 'stopped', marks: R.marks, totalMs: Math.round(performance.now() - R.t0) }
    paint()
    if (why !== 'done') guide.say('체험을 멈췄어요. 여기서 바로 이어서 쓸 수 있어요.', { state: 'asking' })
  }
  const mark = (R, k) => { R.marks[k] = Math.round(performance.now() - R.t0) }
  async function start({ auto = false } = {}) {
    if (run) return
    if (last) await restore()
    const v0 = getView(), R = { step: 0, auto, origV: v0 && !v0.empty ? v0.state.current : null, t0: performance.now(), marks: {}, timers: [] }
    run = R; last = null; paint()
    try {
      // 1 실측 → 패턴
      const c = await post('/api/create', { input: DEMO.input, label: '1분 체험: 표준 M 티' })
      if (!alive(R)) return
      if (!c?.ok) throw new Error(c?.ask || '패턴을 만들지 못했어요.')
      await load(); if (!alive(R)) return
      setTab('work'); mark(R, 'pattern')
      guide.say(`표준 M 실측(가슴단면 ${DEMO.input.chestHalfCm}cm · 총장 ${DEMO.input.lengthCm}cm)을 넣어 패턴을 만들었어요.`, { state: 'done' })
      await sleep(DEMO.hold.pattern, R); if (!alive(R)) return
      // 2 선 고치기 한 번 → 왜
      R.step = 1; paint()
      const ready = await waitFor(() => wb.handles?.some((g) => g.items.some((h) => h.id === DEMO.handle)) && !wb.busy, 6000, R); if (!alive(R)) return
      await sleep(1200, R); if (!alive(R)) return
      // 작업실 핸들과 같은 엔진 길(/api/drag: 한계 · 검사 포함)로 값을 구한 뒤, 이름에 `1분 체험`을 붙여 버전 하나로 확정한다(/api/apply). 한계에서 멈추는 값이면 확정하지 않는다
      const mv = { id: DEMO.handle, dxMm: DEMO.axis === 'x' ? DEMO.mm : 0, dyMm: DEMO.axis === 'y' ? DEMO.mm : 0 }
      const pv = ready ? await post('/api/drag', mv).catch(() => null) : null; if (!alive(R)) return
      const d = pv?.ok && !pv.stopped && pv.input ? await post('/api/apply', { input: pv.input, label: `1분 체험: ${pv.label}` }).catch(() => null) : null; if (!alive(R)) return
      if (d?.ok) { await load(); if (!alive(R)) return; guide.say(`선을 고쳤어요. ${pv.label}`, { state: 'done' }) }
      mark(R, 'edit'); R.marks.edited = !!d?.ok
      if (!d?.ok) guide.say('선 고치기를 건너뛰었어요.', { state: 'asking' })
      await sleep(2600, R); if (!alive(R)) return
      const row = document.querySelector('#cards .card:not(.same)'); if (row) { row.click(); R.marks.why = true }   // 바뀐 차이 행 = 왜 한 줄 + 선 움직임(화면 1의 N1)
      await sleep(DEMO.hold.edit - 3800, R); if (!alive(R)) return
      // 3 고친 버전을 실루엣에서 실제로 꿰매 입힌다(배치 → 봉제 → 정착). 새 계산이 시작된 걸 본 뒤 정착을 기다린다(이전 버전의 '끝남'을 잘못 읽지 않게)
      R.step = 2; paint(); const tSil = performance.now(); setTab('sil')
      guide.say(d?.ok ? '고친 패턴을 꿰매 몸에 입혀요. 배치 · 봉제 · 정착을 지금 계산해요.' : '같은 패턴을 꿰매 몸에 입혔어요.', { state: 'done' })
      let ran = false
      const got = await waitFor(() => { const dn = simDone(); if (!dn) ran = true; return dn && (ran || performance.now() - tSil > 3000) }, DEMO.simWait, R); if (!alive(R)) return
      R.marks.simMs = got ? Math.round(performance.now() - tSil) : null; mark(R, 'sil')
      if (got) guide.say('꿰매서 정착한 결과예요.', { state: 'done' })
      else guide.say('3D는 아직 계산하고 있어요. 다음으로 넘어가요.', { state: 'asking' })
      await sleep(Math.max(DEMO.hold.settled, DEMO.hold.sil - (performance.now() - tSil)), R); if (!alive(R)) return
      // 4 검증
      R.step = 3; paint(); setTab('verify'); mark(R, 'verify')
      guide.say('고친 패턴을 다시 검사했어요. 줄마다 증명 · 예측 · 가정 · 모름을 나눠 보여 줘요.', { state: 'done' })
      await sleep(DEMO.hold.verify, R); if (!alive(R)) return
      // 5 끝
      R.step = 4; paint(); mark(R, 'end')
      stop('done')
      // 끝까지 갔으면 체험 전 버전으로 바로 되돌린다(체험 결과는 이력의 `1분 체험` 버전과 PDF로 남는다). 되돌릴 버전이 없으면(패턴이 없던 상태) 그대로 둔다
      const L = last, back = L?.origV && getView()?.state?.current !== L.origV ? await post('/api/checkout', { v: L.origV }).catch(() => null) : null
      if (back && back.ok !== false) { window.__demoRestoredAt = Date.now(); await load(); if (last === L) { L.restored = true; paint() } }
      guide.say(L?.restored ? `여기까지가 1분 체험이에요. 체험 전 버전(v${L.origV})으로 돌려놨어요.` : '여기까지가 1분 체험이에요. PDF로 받거나 처음부터 직접 해 보세요.', { state: 'done' })
    } catch (e) { if (alive(R)) { stop('error'); guide.say(`체험을 이어 가지 못했어요. ${e.message || e}`, { state: 'error' }) } }
  }
  // 손대면 멈춤: 사람이 낸 입력만(체험이 스스로 누르는 것은 isTrusted가 아니다). 체험 줄 안의 버튼은 제외
  for (const t of ['keydown', 'pointerdown', 'wheel']) addEventListener(t, (e) => { if (run && e.isTrusted && !(e.target instanceof Element && e.target.closest('#demoBar'))) stop('input') }, { capture: true, passive: true })
  $('#demoBtn')?.addEventListener('click', (e) => { e.stopPropagation(); if (e.isTrusted) start() })   // 시작은 사람이 누른 이 버튼 하나뿐
  paint()
  return {
    start, stop, restore,
    get running() { return !!run }, get state() { return { running: !!run, step: run?.step ?? null, auto: run?.auto ?? null, last: last && { ...last }, marks: run?.marks || last?.marks || null } },
  }
}
