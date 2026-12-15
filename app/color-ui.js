// P2 원단 컬러 · 스티치 색 칩 (실루엣 왼쪽 열). 상태·적용은 app/color-state.js, 재질은 app/sim-view.js setColors.
// 레퍼런스(구조·움직임만, 코드 안 가져옴): 21st 33373 color-selector(@starc007) = 라디오 그룹 + 하나의 선택 링이 칩 사이를 미끄러짐 + 눌림 0.94,
//   21st 28302 color-picker(@micka_design) = 프리셋 칩 줄 + 값 형식·값 줄. 여기서는 값 줄에 Lab과 스티치·원단 대비 판정을 같이 보인다.
// P2b(12/10) 직접 지정: 줄 끝 '직접' 칩 → 그 줄 아래 인라인 피커(모달 없음). 28302의 SaturationSquare(채도·밝기 면, 포인터 캡처, 화살표 0.01 · Shift 0.1)
//   + HueSlider(색상 막대) + hex 입력 구조만 가져오고, 모양은 style-v6.css 토큰으로 새로 만든다(React 코드 없음). 드래그 중에는 ms 0으로 바로 반영(Style3D식)
import { FABRIC_COLORS, STITCH_COLORS, colorNow, setColor, setCustomColor, customLab, CUSTOM_ID, CUSTOM_NAME } from '/app/color-state.js'
import { labToHex, labToRgb, rgbToLab, toneOnTone, fmtLab, hsvToRgb, rgbToHsv, rgbToHex, hexToRgb, parseHex6, labInGamut, parseLabNum, labInRange } from '/engine/color/lab.mjs'
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const minus = (s) => s.replace(/-(\d)/g, '−$1')
const clamp01 = (x) => Math.min(1, Math.max(0, x))

export function mountColorUi(after) {
  if (!after || document.getElementById('colorBox')) return
  const box = document.createElement('section'); box.className = 'colorbox'; box.id = 'colorBox'; box.setAttribute('aria-label', '원단 컬러 · 스티치 색')
  after.after(box)
  const rows = [
    { kind: 'fabric', title: '원단 컬러', list: FABRIC_COLORS },
    { kind: 'stitch', title: '스티치 색', list: STITCH_COLORS },
  ]
  const dotHtml = (kind, c) => {
    if (kind === 'stitch' && !c.lab) { const f = colorNow(); return `<i class="clr-dot half" data-tone style="--a:${f.fabricHex};--b:${labToHex(toneOnTone(f.fabricLab))}"></i>` }
    return `<i class="clr-dot" style="background:${labToHex(c.lab)}"></i>`
  }
  const pickHtml = (k, title) => `<div class="clr-pick" id="clrPick-${k}" role="group" aria-label="${title} 직접 지정" hidden>
      <div class="clr-sv" role="slider" tabindex="0" aria-label="채도 · 밝기" aria-valuemin="0" aria-valuemax="100"><i class="clr-sv-th"></i></div>
      <div class="clr-hue" role="slider" tabindex="0" aria-label="색상" aria-valuemin="0" aria-valuemax="360"><i class="clr-hue-th"></i></div>
      <div class="clr-hexrow"><label><span>HEX</span><input class="clr-hex" type="text" inputmode="text" maxlength="7" spellcheck="false" autocomplete="off" aria-label="${title} hex 6자리"></label><button type="button" class="clr-close" data-tip="Esc">닫기</button></div>
      <div class="clr-labrow" role="group" aria-label="${title} Lab 직접 입력">${['L', 'a', 'b'].map((n, i) => `<label><span>${n}</span><input class="clr-lab" data-i="${i}" type="text" inputmode="decimal" maxlength="7" spellcheck="false" autocomplete="off" aria-label="${title} ${n}"></label>`).join('')}</div>
      <p class="clr-gamut" hidden>화면 표시 범위 밖</p>
    </div>`
  box.innerHTML = rows.map((r) => `<div class="clr-grp" data-kind="${r.kind}">
    <h3 class="clr-h"><span>${r.title}</span><span class="clr-name"><b data-name></b><span class="t-data" data-hex></span></span></h3>
    <div class="clr-chips" role="radiogroup" aria-label="${r.title}"><i class="clr-ring first"></i>${r.list.map((c) => `<button type="button" class="clr-chip" role="radio" data-id="${c.id}" aria-label="${esc(c.name)}" data-tip="${esc(c.name)}">${dotHtml(r.kind, c)}</button>`).join('')}<button type="button" class="clr-chip clr-own" role="radio" data-id="${CUSTOM_ID}" aria-label="${CUSTOM_NAME}" aria-expanded="false" aria-controls="clrPick-${r.kind}" data-tip="직접 지정"><i class="clr-dot own"></i></button></div>
    ${pickHtml(r.kind, r.title)}
    <p class="clr-val" data-val></p><p class="clr-verdict" data-verdict></p></div>`).join('')
  const grp = (k) => box.querySelector(`.clr-grp[data-kind="${k}"]`)
  const place = (g, anim) => {
    const chips = g.querySelector('.clr-chips'), ring = g.querySelector('.clr-ring'), sel = chips.querySelector('[aria-checked="true"]'); if (!sel || !sel.offsetWidth) return
    if (!anim) ring.classList.add('first')
    ring.style.width = sel.offsetWidth + 'px'; ring.style.height = sel.offsetHeight + 'px'
    ring.style.setProperty('--rx', sel.offsetLeft + 'px'); ring.style.setProperty('--ry', sel.offsetTop + 'px')
    if (!anim) { void ring.offsetWidth; ring.classList.remove('first') }
  }
  // ---------- 피커 상태(줄마다 HSV 하나. 무채색에서도 색상 값이 사라지지 않게 피커가 h를 쥔다) ----------
  const hsv = { fabric: null, stitch: null }
  let openKind = null
  const syncHsv = (k) => { const c = colorNow(), lab = customLab(k) || (k === 'fabric' ? c.fabricLab : c.stitchLab), p = rgbToHsv(labToRgb(lab)); const prev = hsv[k]; hsv[k] = { h: p.s && p.v ? p.h : prev?.h ?? 0, s: p.s, v: p.v } }
  const paintPick = (k) => {
    const g = grp(k), p = hsv[k]; if (!p) return
    const pk = g.querySelector('.clr-pick'), hex = rgbToHex(hsvToRgb(p.h, p.s, p.v))
    pk.style.setProperty('--h', p.h.toFixed(1)); pk.style.setProperty('--s', p.s.toFixed(4)); pk.style.setProperty('--v', p.v.toFixed(4))
    const sv = pk.querySelector('.clr-sv'), hu = pk.querySelector('.clr-hue')
    sv.setAttribute('aria-valuenow', String(Math.round(p.s * 100))); sv.setAttribute('aria-valuetext', `채도 ${Math.round(p.s * 100)}% · 밝기 ${Math.round(p.v * 100)}%`)
    hu.setAttribute('aria-valuenow', String(Math.round(p.h))); hu.setAttribute('aria-valuetext', `${Math.round(p.h)}°`)
    const inp = pk.querySelector('.clr-hex'); if (document.activeElement !== inp) inp.value = hex
    // P2c: Lab 칸(저장된 Lab 그대로, 소수 1자리) · sRGB 밖이면 짧은 안내(빨강 아님)
    const c = colorNow(), lab = k === 'fabric' ? c.fabricLab : c.stitchLab
    pk.querySelectorAll('.clr-lab').forEach((e, i) => { if (document.activeElement !== e) e.value = minus(lab[i].toFixed(1)) })
    pk.querySelector('.clr-gamut').hidden = labInGamut(lab)
  }
  // 드래그 중 포인터 이동은 한 프레임에 한 번만 적용(rAF로 모음)
  let rafId = 0, pend = null
  const applyHsv = (k, ms = 0) => {
    pend = { k, ms }; if (rafId) return
    rafId = requestAnimationFrame(() => { rafId = 0; const { k: kk, ms: m } = pend; pend = null; const p = hsv[kk]; setCustomColor(kk, rgbToLab(hsvToRgb(p.h, p.s, p.v)), m); render(true); paintPick(kk) })
  }
  const keepVisible = (g) => {
    const sp = box.closest('.sil-l'); if (!sp) return
    const sr = sp.getBoundingClientRect(), gr = g.getBoundingClientRect(), fade = 36   // 아래 32px 페이드 마스크(style-v6.css .sil-l[data-more]) 위로 올린다
    if (gr.bottom > sr.bottom - fade) sp.scrollTop += Math.min(gr.bottom - (sr.bottom - fade), gr.top - sr.top)
  }
  // P2c: 피커가 열린 동안 열이 스크롤되지 않게 단계로 접는다. 1단 .clr-picking(CSS: 원단 비교 설명 · 다른 줄 값 · 피커 압축) → 그래도 넘치면 2단 .clr-tight(원단 비교 전체 · 셔츠 단계 설명)
  const fit = () => {
    const sp = box.closest('.sil-l'); if (!sp) return
    sp.classList.remove('clr-tight'); if (!openKind) return
    if (sp.scrollHeight > sp.clientHeight + 1) sp.classList.add('clr-tight')
  }
  new ResizeObserver(() => { if (openKind) fit() }).observe(box)
  addEventListener('resize', () => { if (openKind) fit() })
  function openPick(k, on) {
    for (const r of rows) {
      const g = grp(r.kind), want = on && r.kind === k, pk = g.querySelector('.clr-pick')
      pk.hidden = !want; g.querySelector('.clr-own').setAttribute('aria-expanded', String(want)); g.classList.toggle('picking', want)
    }
    openKind = on ? k : null
    box.closest('.sil-l')?.classList.toggle('clr-picking', !!on)   // P2c: 피커가 열리면 열 안 다른 묶음의 설명 줄을 접어 열이 스크롤되지 않게(style-v6.css)
    if (on) { syncHsv(k); paintPick(k) }
    fit()
    if (on) keepVisible(grp(k))
  }
  function render(anim = true) {
    const c = colorNow()
    for (const r of rows) {
      const g = grp(r.kind), cur = r.kind === 'fabric' ? c.fabricId : c.stitchId
      g.querySelectorAll('.clr-chip').forEach((b) => { const on = b.dataset.id === cur; b.setAttribute('aria-checked', String(on)); b.tabIndex = on ? 0 : -1 })
      const tone = g.querySelector('[data-tone]'); if (tone) tone.style.cssText = `--a:${c.fabricHex};--b:${c.stitchId === 'tone' ? c.stitchHex : labToHex(toneOnTone(c.fabricLab))}`
      const own = g.querySelector('.clr-dot.own'), ol = customLab(r.kind); own.classList.toggle('set', !!ol); own.style.background = ol ? labToHex(ol) : ''   // 마지막 직접 색(없으면 색상환 점)
      const name = r.kind === 'fabric' ? c.fabricName : c.stitchName, lab = r.kind === 'fabric' ? c.fabricLab : c.stitchLab, hex = r.kind === 'fabric' ? c.fabricHex : c.stitchHex
      g.querySelector('[data-name]').textContent = name; g.querySelector('[data-hex]').textContent = hex
      g.querySelector('[data-val]').innerHTML = `<span class="t-data">${minus(fmtLab(lab))}</span>`
      g.querySelector('[data-verdict]').innerHTML = `${r.kind === 'fabric' ? '스티치와' : '원단과'} <b>${c.verdict.sentence}</b>`
      place(g, anim)
    }
  }
  for (const r of rows) {
    const k = r.kind, g = grp(k), bs = [...g.querySelectorAll('.clr-chip')], own = g.querySelector('.clr-own')
    bs.forEach((b, i) => {
      b.onclick = () => {
        if (b === own) { const was = openKind === k && colorNow()[k + 'Id'] === CUSTOM_ID; setColor(k, CUSTOM_ID); render(true); openPick(k, !was); return }
        setColor(k, b.dataset.id); render(true); if (openKind === k) openPick(k, false)
      }
      // 화살표로 칩 사이를 옮기면 고르기만 하고 피커는 열지 않는다(열기 = 클릭 · Enter · Space)
      b.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]; if (!d) { if (e.key === 'Escape' && openKind === k) { e.preventDefault(); openPick(k, false) } return }; e.preventDefault(); const n = bs[(i + d + bs.length) % bs.length]; setColor(k, n.dataset.id); render(true); if (n !== own && openKind === k) openPick(k, false); n.focus() }
    })
    new ResizeObserver(() => place(g, false)).observe(g.querySelector('.clr-chips'))
    // 채도·밝기 면 / 색상 막대: 포인터 캡처 드래그 + 화살표
    const pk = g.querySelector('.clr-pick'), sv = pk.querySelector('.clr-sv'), hu = pk.querySelector('.clr-hue'), inp = pk.querySelector('.clr-hex')
    const drag = (el, fn) => {
      el.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button !== 0) return; e.preventDefault(); el.setPointerCapture(e.pointerId); el.dataset.ptr = '1'; el.focus({ preventScroll: true }); el.classList.add('drag'); fn(e) })
      el.addEventListener('pointermove', (e) => { if (el.hasPointerCapture(e.pointerId)) fn(e) })
      const up = (e) => { if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId); el.classList.remove('drag') }
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
    }
    drag(sv, (e) => { const rc = sv.getBoundingClientRect(); hsv[k].s = clamp01((e.clientX - rc.left) / rc.width); hsv[k].v = 1 - clamp01((e.clientY - rc.top) / rc.height); paintPick(k); applyHsv(k, 0) })
    drag(hu, (e) => { const rc = hu.getBoundingClientRect(); hsv[k].h = clamp01((e.clientX - rc.left) / rc.width) * 360; paintPick(k); applyHsv(k, 0) })
    const close = (e) => { if (e.key === 'Escape') { e.preventDefault(); openPick(k, false); own.focus() } }
    sv.addEventListener('keydown', (e) => {
      delete sv.dataset.ptr
      const st = e.shiftKey ? 0.1 : 0.01, p = hsv[k], m = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, st], ArrowDown: [0, -st] }[e.key]
      if (!m) return close(e)
      e.preventDefault(); p.s = clamp01(p.s + m[0]); p.v = clamp01(p.v + m[1]); paintPick(k); applyHsv(k, 0)
    })
    hu.addEventListener('keydown', (e) => {
      delete hu.dataset.ptr
      const st = e.shiftKey ? 10 : 1, d = { ArrowLeft: -st, ArrowDown: -st, ArrowRight: st, ArrowUp: st }[e.key]
      if (!d) return close(e)
      e.preventDefault(); const p = hsv[k]; p.h = Math.min(360, Math.max(0, p.h + d)); paintPick(k); applyHsv(k, 0)
    })
    // hex: 6자리가 맞으면 바로 반영, 아니면 Enter·포커스 아웃 때 지금 값으로 되돌림(빨강 경고 없음)
    const curHex = () => (k === 'fabric' ? colorNow().fabricHex : colorNow().stitchHex)
    inp.addEventListener('input', () => { const h = parseHex6(inp.value); if (!h || h === curHex()) return; setCustomColor(k, rgbToLab(hexToRgb(h)), 120); syncHsv(k); render(true); paintPick(k) })
    const revert = () => { if (!parseHex6(inp.value)) inp.value = curHex(); else inp.value = parseHex6(inp.value) }
    inp.addEventListener('blur', revert)
    inp.addEventListener('focus', () => requestAnimationFrame(() => inp.select()))   // 누르면 전체 선택 → 바로 새 값 입력
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); revert(); inp.select() } else if (e.key === 'Escape') { revert(); close(e) } })
    // P2c Lab 직접 입력: Enter · 포커스 아웃 때 확정(타이핑 중간값 '1' → '14' → '140'이 그대로 저장되지 않게). 범위(L 0~100 · a,b ±128) 안의 숫자면 바꾼 칸만 새 값, 나머지는 저장된 Lab 그대로.
    //   sRGB 밖이어도 입력 Lab을 그대로 저장(화면은 잘라낸 sRGB + 안내). 틀리면 지금 값으로 되돌림(빨강 경고 없음). ↑↓ = ±1(Shift ±10)은 바로 반영
    const curLab = () => (k === 'fabric' ? colorNow().fabricLab : colorNow().stitchLab).slice()
    pk.querySelectorAll('.clr-lab').forEach((e) => {
      const i = +e.dataset.i, show = (v) => { e.value = minus(v.toFixed(1)) }
      const set = (v) => { const lab = curLab(); lab[i] = v; if (!labInRange(lab)) return false; if (lab[i] !== curLab()[i]) { setCustomColor(k, lab, 120); syncHsv(k); render(true); paintPick(k) } return true }
      const commit = () => { if (e.value === minus(curLab()[i].toFixed(1))) return   // 보이는 값 그대로면 저장값(소수 더 긴 Lab)을 건드리지 않는다
        const v = parseLabNum(e.value); if (v === null || !set(v)) return show(curLab()[i]); show(v) }
      e.addEventListener('blur', commit)
      e.addEventListener('focus', () => requestAnimationFrame(() => e.select()))
      e.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') { ev.preventDefault(); commit(); e.select() }
        else if (ev.key === 'Escape') { show(curLab()[i]); close(ev) }
        else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') { ev.preventDefault(); const v = (parseLabNum(e.value) ?? curLab()[i]) + (ev.key === 'ArrowUp' ? 1 : -1) * (ev.shiftKey ? 10 : 1); if (set(v)) show(v) }
      })
    })
    pk.querySelector('.clr-close').onclick = () => { openPick(k, false); own.focus() }
    pk.querySelector('.clr-close').onkeydown = close   // R6: '닫기'(data-tip Esc)에 포커스가 있을 때도 Esc로 닫고 직접 칩으로 돌아간다(전에는 이 칸에서만 Esc가 안 먹었다)
  }
  const sp = after.closest('.sil-l'); if (sp) { const more = () => { sp.dataset.more = sp.scrollTop + sp.clientHeight < sp.scrollHeight - 2 ? '1' : '0'; sp.dataset.less = sp.scrollTop > 2 ? '1' : '0' }; sp.addEventListener('scroll', more, { passive: true }); new ResizeObserver(more).observe(sp); new ResizeObserver(more).observe(box); more() }
  render(false)
  return { render, openPick }
}
