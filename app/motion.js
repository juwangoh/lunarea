// 모션(5차): 로고 → 메인 순차 전환(공유 로고 + 잉크 위 재단선 빛, 메인은 미리 렌더), 탭 순차 전환, 선택 표시 이동(모핑), 숫자 롤, 메인 버튼 테두리 빛.
// 쓰는 속성: transform·translate·opacity·stroke-dashoffset 뿐. blur·backdrop-filter·drop-shadow 애니메이션 없음. 그레인(.bgfx::after)은 건드리지 않는다.
// 근거: research/motion-01.md. 편집점은 아래 두 상수 — MOTION(공통 토큰, CSS 변수 --m-*로도 내보냄)과 TIMELINE(로고 → 메인 장면).

// ── 공통 모션 토큰: 표처럼 고치면 CSS(누름·hover)와 JS(선택 이동·롤·탭 전환)가 같이 바뀐다 ──
export const MOTION = {
  dur:  { press: 90, release: 240, hover: 160, select: 280, roll: 320, tabOut: 140, tabIn: 260, reduced: 200,
          glowIn: 420, glowOut: 360, glowPulse: 560,   // glow*: 메인 버튼 테두리 빛(hover·포커스 켜짐 / 꺼짐 / 누를 때 한 바퀴 펄스)
          // v6(docs/ui-v6.md 4절): 반전 막대 · 바퀴 목록/메뉴 순차 등장 · 메인 컷 교체 · 아카이브 밑줄 · 떠오르는 미리보기
          invert: 120, wheel: 320, wheelGap: 40, swap: 320, underline: 240, float: 160, wheelAuto: 4000,
          // v6 컨트롤(docs/ui-v6-controls.md 4절)
          switch: 160, slide: 240, check: 240, shake: 320, count: 400, dots: 1000, dotsGap: 160, shimmer: 1200,
          toastIn: 200, toastOut: 160, toastHold: 5000, morph: 240, flip: 320, sheet: 280,
          indicatorDelay: 1000, indicatorMin: 400, tip: 500, copied: 1200, sent: 800 },
  ease: {
    out:   'cubic-bezier(0.23,1,0.32,1)',   // 들어옴·놓음·롤
    exit:  'cubic-bezier(0.4,0,1,1)',       // 나감: 빨리 사라짐
    move:  'cubic-bezier(0.32,0.72,0,1)',   // 화면 위 이동: 선택 표시, 로고 이어받기
    light: 'cubic-bezier(0.65,0,0.35,1)',   // 빛 선 진행
  },
  dist: { press: 0.97, nudge: 4, tabIn: 6, enter: 10, roll: 0.45, stagger: 50, tabGap: 90 },  // tabGap: 탭 전환에서 나감 시작 → 들어옴 시작 간격(ms)
}

// ── 로고 → 메인 장면(총 ~820ms). at = 시작 시각, dur = 길이(ms). 순서: 나감 → 잉크 + 로고 이동 + 재단선(빈 구간 없이 무언가 움직임) → 메인 ──
export const TIMELINE = {
  //            시작(at)  길이(dur)  이징                값
  logoPress:  { at: 0,   dur: 140, ease: MOTION.ease.out,   scale: 0.97 },   // 로고 1 → 0.97 → 1
  screenOut:  { at: 0,   dur: 180, ease: MOTION.ease.exit,  dy: -4 },        // 지금 화면·위 바·아래 바: opacity 1→0, 0→-4px (로고만 남김, 종이 위에서 먼저 비움)
  inkIn:      { at: 100, dur: 200, ease: MOTION.ease.out },                  // 빈 종이 위로 잉크 바탕 opacity 0→1 (밝은 화면에서 올 때만)
  logoTint:   { at: 100, dur: 200, ease: MOTION.ease.out },                  // 남은 로고 글자: 검정 → 흰색 (두 겹 opacity)
  logoMove:   { at: 160, dur: 460, ease: MOTION.ease.move },                 // 로고가 메인 로고 자리로 이동(공유 요소). 잉크 구간에도 계속 움직여 멈칫이 없게
  beam:       { at: 200, dur: 520, ease: MOTION.ease.light, len: 0.3, reach: 0.3 },  // 재단선 빛: 메인 로고 아래에서 출발해 오른쪽으로(reach = 화면 폭 비율, len = 빛 머리 길이 비율)
  glow:       { at: 200, dur: 620, peak: 0.35 },                             // 로고 뒤 넓은 빛(그라디언트) opacity 0→1→0, peak = 최고점 위치
  swap:       { at: 300 },                                                   // 이 시각에 화면 교체(메인은 미리 렌더돼 있어 보이기만 함)
  mainIn:     { at: 300, dur: 460, ease: MOTION.ease.out,   dy: 10, stagger: 50 },  // 메인: 제목 → 루프 → 안내 순서로 opacity 0→1, 10px→0
  total: 820,
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
const scale = () => window.__motionScale ?? 1        // 테스트용 슬로모션(중간 프레임 캡처)
const kids = (el) => (el ? [...el.children] : [])
const NS = 'http://www.w3.org/2000/svg'
const px = () => parseFloat(getComputedStyle(document.documentElement).fontSize) / 14

// CSS 변수로 내보내기: style.css의 누름·hover·선택 transition이 이 값을 쓴다
;(function exportCss() {
  const r = document.documentElement.style, M = MOTION
  for (const [k, v] of Object.entries(M.dur)) r.setProperty('--m-' + k, v + 'ms')
  for (const [k, v] of Object.entries(M.ease)) r.setProperty('--m-ease-' + k, v)
  r.setProperty('--m-press-scale', M.dist.press)
})()

function fadeKids(list, from, to, opt) {
  return list.map((k, i) => k.animate(
    opt.opacityOnly ? [{ opacity: from }, { opacity: to }]
      : [{ opacity: from, translate: `0 ${opt.fromY || 0}px` }, { opacity: to, translate: `0 ${opt.toY || 0}px` }],
    { duration: opt.dur, delay: (opt.delay || 0) + i * (opt.stagger || 0), easing: opt.ease, fill: opt.fill || 'both' }))
}
const clearKids = (el) => kids(el).forEach((k) => k.getAnimations().forEach((a) => a.cancel()))

/** 일반 화면 전환(순차): 나가는 화면이 140ms에 빠지고, 90ms 뒤부터 들어오는 화면이 6px 아래에서 올라온다. 겹침은 나가는 화면이 거의 사라진 50ms뿐 */
export function swapScreens(fromEl, toEl, swap) {
  const S = scale(), M = MOTION
  clearKids(toEl)
  if (fromEl && fromEl !== toEl && !reduced()) {
    clearKids(fromEl)
    fromEl.classList.add('leaving')
    const outs = fadeKids(kids(fromEl), 1, 0, { dur: M.dur.tabOut * S, ease: M.ease.exit, toY: -M.dist.nudge, fill: 'forwards' })
    const done = () => { clearKids(fromEl); fromEl.classList.remove('leaving') }
    if (outs[0]) outs[0].finished.then(done, done); else done()
  }
  swap()
  if (reduced()) fadeKids(kids(toEl), 0, 1, { dur: M.dur.reduced, ease: 'linear', opacityOnly: true })
  else fadeKids(kids(toEl), 0, 1, { dur: M.dur.tabIn * S, ease: M.ease.out, fromY: M.dist.tabIn, delay: fromEl && fromEl !== toEl ? M.dist.tabGap * S : 0 })
}

// ---------- 로고 → 메인 ----------
let run = null

/** 로고 잠금(사각 블록)을 화면 위에 한 장만 띄운다(공유 요소). 잉크 블록(종이 화면)·흰 블록(다크 화면) 두 겹을 opacity로 바꿔 색을 넘긴다 */
function ghostLogo(fromSpan, dark) {
  const r = fromSpan.getBoundingClientRect()
  const g = document.createElement('div'); g.className = 'mo-ghost'; g.setAttribute('aria-hidden', 'true')
  Object.assign(g.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' })
  g.style.setProperty('--lk', r.height + 'px')   // --lk = 블록 높이(가로 워드마크 잠금)
  const layer = (cls) => { const k = fromSpan.cloneNode(true); k.classList.add(cls); return k.outerHTML }
  g.innerHTML = `<i class="mo-glow"></i>${layer('ink')}${layer('lit')}`
  if (dark) g.querySelector('.ink').style.opacity = 0
  else g.querySelector('.lit').style.opacity = 0
  document.body.appendChild(g)
  return { g, r }
}

/** 잉크 위 재단선 빛: 흰 1.5px 코어 + 넓은 옅은 선 2겹 + 빛 머리를 따라가는 그라디언트 점. 필터 없음 */
function cutLight(x0, x1, y, T, S, u, track) {
  const w = innerWidth, h = innerHeight
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'mo-beam'); svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.setAttribute('aria-hidden', 'true')
  for (const [sw, op] of [[10 * u, 0.07], [4 * u, 0.18], [1.5 * u, 1]]) {
    const l = document.createElementNS(NS, 'line')
    l.setAttribute('x1', x0); l.setAttribute('x2', x1); l.setAttribute('y1', y); l.setAttribute('y2', y); l.setAttribute('pathLength', '1')
    l.setAttribute('stroke', '#fff'); l.setAttribute('stroke-width', sw); l.setAttribute('stroke-linecap', 'round')
    // 빛 머리(len)가 왼쪽에서 들어와 오른쪽 끝으로 빠져나간다
    l.setAttribute('stroke-dasharray', `${T.beam.len} 2`); l.style.opacity = 0
    svg.appendChild(l)
    track(l.animate([{ strokeDashoffset: T.beam.len, opacity: 0 }, { opacity: op, offset: 0.12 }, { opacity: op, offset: 0.8 }, { strokeDashoffset: -1, opacity: 0 }],
      { duration: T.beam.dur * S, delay: T.beam.at * S, easing: T.beam.ease, fill: 'both' }))
  }
  document.body.appendChild(svg)
  const head = document.createElement('i'); head.className = 'mo-head'; head.style.top = y + 'px'; head.style.left = '0px'
  document.body.appendChild(head)
  const hw = 160 * u, span = x1 - x0
  // 빛 머리 = 선 dash의 앞 끝. 같은 이징·같은 선형 대응이라 선과 같이 움직인다
  track(head.animate([
    { transform: `translate(${x0 - hw / 2}px, -50%)`, opacity: 0 },
    { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.8 },
    { transform: `translate(${x0 + span * (1 + T.beam.len) - hw / 2}px, -50%)`, opacity: 0 }],
    { duration: T.beam.dur * S, delay: T.beam.at * S, easing: T.beam.ease, fill: 'both' }))
  return [svg, head]
}

/**
 * btn: 누른 위 바 로고, bar/dock: 위·아래 바, from/to: 화면, swap(): 실제 화면 전환, dark: 떠나는 화면이 다크인지
 * 순서: 나감(0~180) → 잉크 + 로고 이동 + 재단선 빛(100~300) → 메인 등장(300~). 진행 중 다시 누르면 새로 만들지 않는다.
 */
export function logoToMain({ btn, bar = null, dock = null, from = null, to = null, swap = null, dark = false }) {
  const T = TIMELINE, S = scale()
  if (reduced()) { if (swap) { swap(); fadeKids(kids(to), 0, 1, { dur: MOTION.dur.reduced, ease: 'linear', opacityOnly: true }) } return }
  if (run) { pressLogo(btn, S); return run }
  const u = px(), anims = [], nodes = [], timers = []
  const track = (a) => { anims.push(a); return a }
  const tm = (c, o = {}) => ({ duration: c.dur * S, delay: c.at * S, easing: c.ease, fill: 'both', ...o })
  pressLogo(btn, S)

  // 1) 로고 한 장만 남긴다: 위 바 로고 자리에 고스트를 띄우고 원래 로고는 숨긴다
  const span = btn.querySelector('span') || btn
  const { g, r } = ghostLogo(span, dark); nodes.push(g)
  btn.style.visibility = 'hidden'
  const ink = g.querySelector('.ink'), lit = g.querySelector('.lit'), glow = g.querySelector('.mo-glow')
  if (!dark) { track(ink.animate([{ opacity: 1 }, { opacity: 0 }], tm({ ...T.logoTint, ease: 'linear' }))); track(lit.animate([{ opacity: 0 }, { opacity: 1 }], tm(T.logoTint))) }
  track(glow.animate([{ opacity: 0 }, { opacity: 1, offset: T.glow.peak }, { opacity: 0 }], { duration: T.glow.dur * S, delay: T.glow.at * S, easing: 'linear', fill: 'both' }))
  // 로고 누름 압축을 고스트에도 같이 준다
  g.animate([{ transform: 'scale(1)' }, { transform: `scale(${T.logoPress.scale})`, offset: 0.4 }, { transform: 'scale(1)' }], { duration: T.logoPress.dur * S, easing: T.logoPress.ease })

  // 2) 나감: 지금 화면·위 바·아래 바가 같이 빠진다(로고만 남음)
  document.body.classList.add('tx', dark ? 'tx-dark' : 'tx-light')
  if (from) { from.classList.add('leaving'); clearKids(from); fadeKids(kids(from), 1, 0, { dur: T.screenOut.dur * S, delay: T.screenOut.at * S, ease: T.screenOut.ease, toY: T.screenOut.dy }) }
  ;[bar, dock].forEach((el) => el && track(el.animate([{ opacity: 1 }, { opacity: 0 }], tm(T.screenOut, { fill: 'forwards' }))))
  // 3) 잉크가 종이를 덮는다(바탕 레이어 opacity만, 그레인은 그대로)
  const inkBg = document.querySelector('.bg-ink')
  if (!dark && inkBg) track(inkBg.animate([{ opacity: 0 }, { opacity: 1 }], tm(T.inkIn, { fill: 'forwards' })))
  // 4) 메인은 미리 렌더돼 있다(visibility만 숨김) → 지금 메인 로고 자리를 바로 잰다(교체 때 레이아웃 계산 없음)
  const mainLogo = to && to.querySelector('.logo'), rest = kids(to).filter((k) => k !== mainLogo)
  const tr = mainLogo ? (mainLogo.querySelector('span') || mainLogo).getBoundingClientRect() : r
  if (mainLogo) {
    mainLogo.style.opacity = 0
    track(g.animate([{ transform: 'none' }, { transform: `translate(${tr.left - r.left}px, ${tr.top - r.top}px) scale(${tr.width / r.width})` }], tm(T.logoMove, { fill: 'forwards' })))
  }
  // 5) 잉크 위 재단선 빛: 메인 로고 바로 아래에서 출발해 오른쪽으로(메인에는 위 바가 없으므로 로고에 붙여 둔다)
  nodes.push(...cutLight(tr.left, tr.left + innerWidth * T.beam.reach, tr.bottom + 12 * u, T, S, u, track))

  // 6) 교체: 메인을 보이게만 하고(이미 그려져 있음) 제목 → 루프 → 안내 순서로 올라온다
  if (to) clearKids(to)
  fadeKids(rest, 0, 1, { dur: T.mainIn.dur * S, delay: T.mainIn.at * S, ease: T.mainIn.ease, fromY: T.mainIn.dy, stagger: T.mainIn.stagger * S })
  timers.push(setTimeout(() => { if (swap) swap() }, T.swap.at * S))

  const cleanup = () => {
    timers.forEach(clearTimeout)
    nodes.forEach((n) => n.remove())
    btn.style.visibility = ''
    const ml = to && to.querySelector('.logo'); if (ml) ml.style.opacity = ''
    if (from) { clearKids(from); from.classList.remove('leaving') }
    anims.forEach((a) => a.cancel())
    document.body.classList.remove('tx', 'tx-light', 'tx-dark')
    run = null
  }
  run = { anims, cleanup, timer: setTimeout(cleanup, T.total * S + 40) }
  return run
}

/** 이미 메인일 때 로고: 눌림 + 로고 뒤 빛 한 번. 연타는 새로 만들지 않고 최고점으로 되감아 이어서 */
let pulse = null
export function logoPulse(btn) {
  const S = scale(), T = TIMELINE
  pressLogo(btn, S)
  if (reduced()) return
  if (pulse && pulse.playState === 'running') { const peak = T.glow.dur * T.glow.peak * S; if (pulse.currentTime > peak) pulse.currentTime = peak; return pulse }
  const h = document.createElement('i'); h.className = 'mo-glow mo-halo'; btn.prepend(h)
  pulse = h.animate([{ opacity: 0 }, { opacity: 1, offset: T.glow.peak }, { opacity: 0 }], { duration: T.glow.dur * S, easing: 'linear', fill: 'both' })
  const done = () => { h.remove(); pulse = null }
  pulse.finished.then(done, done)
  return pulse
}

function pressLogo(btn, S) {
  const k = TIMELINE.logoPress
  btn.animate([{ transform: 'scale(1)' }, { transform: `scale(${k.scale})`, offset: 0.4 }, { transform: 'scale(1)' }], { duration: k.dur * S, delay: k.at * S, easing: k.ease })
}

// ---------- 선택 표시 이동(모핑) ----------
// 그룹 안에서 선택이 바뀌면, 선택 모양(흰 채움 + 테두리 / 검정 알약)이 이전 자리에서 새 자리로 미끄러진다(FLIP, transform만).
// 사용자 입력(누름·키) 직후 1초 안의 변화만 움직인다. class 토글이든 innerHTML 다시 그리기든 같은 방식으로 잡는다.
const GROUPS = [
  { host: '#tabs', sel: 'button.on', kind: 'tab' },
  { host: '#views', sel: '.block.sel', kind: 'blk' },
  { host: '.bodybtn', sel: 'button.on', kind: 'blk' },
  { host: '#pieceGrid', sel: '.block.sel', kind: 'blk' },
  { host: '#parts', sel: '.block.sel', kind: 'blk' },
  { host: '.vt', sel: 'button.on', kind: 'seg' },
  { host: '#arLeft', sel: '.verb.sel', kind: 'blk' },
  { host: '#outLeft', sel: '.kind.sel', kind: 'blk' },
  { host: '.optc', sel: '.block.sel', kind: 'blk' },   // 시작 03 셔츠 옵션 블록(뒤판 · 커프)
  { host: '.seg', sel: '.on', kind: 'inv' },            // v6 세그먼트 · 탭: 반전 막대가 미끄러져 이동(slide)
  { host: '[role="tablist"]', sel: '.on', kind: 'inv' },
]
const last = new Map()     // host 요소 → { el, rect, t }
const strip = (c) => String(c || '').split(/\s+/).filter((x) => x && !x.startsWith('mo-')).join(' ')
const snap = () => {
  const now = performance.now()
  for (const gdef of GROUPS) for (const host of document.querySelectorAll(gdef.host)) {
    const el = host.querySelector(gdef.sel); if (!el) { last.delete(host); continue }
    const rect = el.getBoundingClientRect(); if (!rect.width) continue
    last.set(host, { el, rect, t: now })
  }
}
function morph(host, gdef, prev) {
  const el = host.querySelector(gdef.sel); if (!el || el === prev.el && el.isConnected) return
  const nr = el.getBoundingClientRect(), hr = host.getBoundingClientRect(); if (!nr.width) return
  if (Math.abs(nr.left - prev.rect.left) < 1 && Math.abs(nr.top - prev.rect.top) < 1) return     // 같은 자리(다시 그리기만 함)
  if (getComputedStyle(host).position === 'static') host.style.position = 'relative'
  host.classList.add('mo-host')
  host.querySelectorAll(':scope > .mo-sel').forEach((n) => n.remove())
  const ind = document.createElement('i'); ind.className = 'mo-sel mo-' + gdef.kind; ind.setAttribute('aria-hidden', 'true')
  const x = nr.left - hr.left - host.clientLeft + host.scrollLeft, y = nr.top - hr.top - host.clientTop + host.scrollTop
  Object.assign(ind.style, { left: x + 'px', top: y + 'px', width: nr.width + 'px', height: nr.height + 'px', borderRadius: getComputedStyle(el).borderRadius })
  host.prepend(ind)
  el.classList.add('mo-hold')
  if (prev.el.isConnected) prev.el.classList.add('mo-off')
  const S = scale(), sx = prev.rect.width / nr.width, sy = prev.rect.height / nr.height
  const a = ind.animate([{ transform: `translate(${prev.rect.left - nr.left}px, ${prev.rect.top - nr.top}px) scale(${sx}, ${sy})` }, { transform: 'none' }],
    { duration: (gdef.kind === 'inv' ? MOTION.dur.slide : MOTION.dur.select) * S, easing: MOTION.ease.move })
  const done = () => { el.classList.remove('mo-hold'); prev.el.classList.remove('mo-off'); ind.remove() }
  a.finished.then(done, done)
}
export function installMorph(root = document.body) {
  addEventListener('pointerdown', snap, { capture: true })
  addEventListener('keydown', snap, { capture: true })
  new MutationObserver((recs) => {
    if (reduced()) return
    const hosts = new Set()
    for (const r of recs) {
      if (r.type === 'childList' && [...r.addedNodes, ...r.removedNodes].every((n) => n.classList?.contains('mo-sel'))) continue
      if (r.type === 'attributes' && strip(r.target.getAttribute('class')) === strip(r.oldValue)) continue   // 우리 표시용 mo-* 클래스만 바뀐 것
      for (const [host, prev] of last) if (host.contains(r.target) || host === r.target) hosts.add(host)
    }
    const now = performance.now()
    for (const host of hosts) {
      const prev = last.get(host); if (!prev || now - prev.t > 1000) continue
      const gdef = GROUPS.find((d) => host.matches(d.host)); if (!gdef) continue
      morph(host, gdef, prev)
      const el = host.querySelector(gdef.sel); if (el) last.set(host, { el, rect: el.getBoundingClientRect(), t: prev.t })
    }
  }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true })
}

// ---------- 숫자 롤 ----------
// 다시 그린 숫자 타일 중 값이 바뀐 것만 아래에서 굴러 올라온다. 첫 그리기·같은 값은 그대로.
const rolled = new WeakMap()
export function rollChanged(box, { item = '[data-n]', key = 'n', value = '.big' } = {}) {
  if (!box) return
  const prev = rolled.get(box) || null, next = new Map()
  let i = 0
  for (const it of box.querySelectorAll(item)) {
    const v = it.querySelector(value); if (!v) continue
    const txt = v.textContent; next.set(it.dataset[key], txt)
    if (!prev || reduced() || !prev.has(it.dataset[key]) || prev.get(it.dataset[key]) === txt) continue
    const S = scale()
    v.animate([{ transform: `translateY(${MOTION.dist.roll}em)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
      { duration: MOTION.dur.roll * S, delay: i++ * 40 * S, easing: MOTION.ease.out, fill: 'backwards' })
  }
  rolled.set(box, next)
}

// ---------- 메인 버튼 테두리 빛 ----------
// 메인 화면 버튼(루프 노드, 시작하기)은 누를 때 움직이지 않는다. 대신 로고 빛과 같은 언어로 테두리 둘레에 빛이 들어온다:
// hover·키보드 포커스 = 흰 1.5px 선이 둘레를 따라 그려지고(+ 옅은 선 2겹, 뒤에 넓은 그라디언트 빛) 유지, 떠나면 부드럽게 꺼짐(CSS transition, 토큰 glowIn/glowOut),
// 누름 = 밝은 빛 한 조각이 둘레를 한 바퀴 돈다(WAAPI, 토큰 glowPulse). 반경은 버튼의 border-radius를 그대로 써서 알약 둘레를 정확히 따른다.
export function installGlowRings(sel) {
  const u = px()
  if (!installGlowRings.bound) { installGlowRings.bound = true; addEventListener('resize', () => { document.querySelectorAll(sel).forEach((b) => b.querySelector(':scope > .mring')?.remove()); document.querySelectorAll(sel).forEach((b) => b.querySelector(':scope > .mring-halo')?.remove()); installGlowRings(sel) }) }
  for (const b of document.querySelectorAll(sel)) {
    if (b.querySelector(':scope > .mring')) continue
    // rx·ry를 같게(버튼 높이의 절반 이하로) 둬야 타원이 아니라 알약 둘레가 된다. 링은 테두리 바깥 1px까지 덮으므로 +1
    const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('class', 'mring'); svg.setAttribute('aria-hidden', 'true')
    for (const [sw, op, cls] of [[8 * u, 0.05, ''], [3.5 * u, 0.24, ''], [1.5 * u, 0.95, ''], [2 * u, 1, 'pulse']]) {
      const r = document.createElementNS(NS, 'rect')
      for (const [k, v] of Object.entries({ x: 0, y: 0, width: '100%', height: '100%', pathLength: 1, 'stroke-width': sw })) r.setAttribute(k, v)
      r.style.setProperty('--o', op); if (cls) r.setAttribute('class', cls)
      svg.appendChild(r)
    }
    const halo = document.createElement('i'); halo.className = 'mring-halo'; halo.setAttribute('aria-hidden', 'true')
    b.prepend(halo); b.appendChild(svg)
    // rx = ry = 버튼 반경 + 링이 테두리 바깥으로 나간 거리(CSS left, 보통 1px, 시작하기는 3px)여야 타원이 아니라 알약 둘레를 따른다
    const off = -parseFloat(getComputedStyle(svg).left) || 0
    const rx = Math.min(parseFloat(getComputedStyle(b).borderTopLeftRadius) || 0, b.offsetHeight / 2) + off
    svg.querySelectorAll('rect').forEach((r) => { r.setAttribute('rx', rx); r.setAttribute('ry', rx) })
    if (b.dataset.glow) continue      // 다시 만들 때(창 크기 변경)는 리스너를 또 달지 않는다
    b.dataset.glow = '1'
    const pulse = () => {
      if (reduced()) return
      const S = scale(), d = MOTION.dur.glowPulse * S, svg = b.querySelector(':scope > .mring'), halo = b.querySelector(':scope > .mring-halo')
      if (!svg || !halo) return
      svg.querySelector('.pulse').animate([{ strokeDashoffset: 0.25, opacity: 0 }, { opacity: 1, offset: 0.15 }, { opacity: 0.9, offset: 0.75 }, { strokeDashoffset: -1, opacity: 0 }], { duration: d, easing: MOTION.ease.light })
      halo.animate([{ opacity: 1, offset: 0.25 }], { duration: d, easing: 'ease-out' })
    }
    b.addEventListener('pointerdown', pulse)
    b.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') pulse() })
  }
}
