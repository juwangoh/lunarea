// 세그먼트 컨트롤 공용(12/10 P3): P1 브랜드 핏(app/fit-ui.js)에서 쓰던 규칙을 그대로 옮긴 것. 새 스타일이 아니다.
// 구조·동작 레퍼런스: 21st @ddoemonn segmented-control(id 23552) — 바탕 글자 층 + 미끄러지는 반전 칸(안의 반전 글자 층이 반대로 움직여 칸 안에서만 보임) + 화살표 키.
// scope = 규칙 앞에 붙는 선택자(fit-ui는 '#fitPanel' → 예전과 글자 하나 다르지 않은 CSS)
export const SEGC_CSS = (scope) => `
${scope} .segc { position: relative; display: block; padding: 3px; background: var(--band); border-radius: 4px; user-select: none; -webkit-user-select: none; }
${scope} .segc + .segc { margin-top: 6px; }
${scope} .segc .sc-row, ${scope} .segc .sc-ink, ${scope} .segc .sc-hit { display: grid; grid-template-columns: repeat(var(--n), minmax(0, 1fr)); }
${scope} .segc .sc-row > span, ${scope} .segc .sc-ink > span { height: 32px; padding: 0 6px; display: flex; align-items: center; justify-content: center; font: var(--t6-ui); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${scope} .segc .sc-row > span { color: var(--c-fg2); transition: color .12s linear; }
${scope} .segc .sc-row > span.hov { color: var(--c-fg); }
${scope} .segc .sc-thumb { position: absolute; top: 3px; bottom: 3px; left: 3px; width: calc((100% - 6px) / var(--n)); overflow: hidden; border-radius: 2px; background: var(--inv-bg); transform: translateX(calc(var(--i) * 100%)); transition: transform .26s cubic-bezier(.2, .8, .2, 1); pointer-events: none; }
${scope} .segc .sc-ink { position: absolute; top: 0; left: 0; bottom: 0; width: calc(var(--n) * 100%); transform: translateX(calc(var(--i) * -100% / var(--n))); transition: transform .26s cubic-bezier(.2, .8, .2, 1); }
${scope} .segc .sc-ink > span { color: var(--inv-fg); font-weight: 600; }
${scope} .segc .sc-ink > span::before { content: attr(data-l); }   /* 반전 글자 층은 그림 글자(같은 글자가 두 번 읽히지 않게, 읽기는 단추의 aria-label) */
${scope} .segc .sc-hit { position: absolute; inset: 3px; }
${scope} .segc .sc-hit > button { background: none; border: 0; padding: 0; margin: 0; height: auto; min-width: 0; border-radius: 2px; cursor: pointer; color: transparent; font: var(--t6-ui); }
${scope} .segc .sc-hit > button:focus-visible { outline: 2px solid var(--c-fg); outline-offset: 1px; }
${scope} .segc[aria-busy="true"] .sc-hit > button { cursor: progress; }`

const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/** 한 줄(바탕 글자 · 반전 칸 · 누르는 칸). opts [{v, label, tip}] */
export function segcHtml(key, aria, opts, sel, busy = false) {
  const i = Math.max(0, opts.findIndex((o) => o.v === sel))
  return `<div class="segc" data-seg="${key}" role="radiogroup" aria-label="${esc(aria)}" style="--n:${opts.length};--i:${i}"${busy ? ' aria-busy="true"' : ''}>
      <div class="sc-row" aria-hidden="true">${opts.map((o) => `<span>${esc(o.label)}</span>`).join('')}</div>
      <div class="sc-thumb" aria-hidden="true"><div class="sc-ink">${opts.map((o) => `<span data-l="${esc(o.label)}"></span>`).join('')}</div></div>
      <div class="sc-hit">${opts.map((o, k) => `<button type="button" role="radio" data-v="${esc(o.v)}" aria-checked="${k === i}" tabindex="${k === i ? 0 : -1}" aria-label="${esc(o.label)}"${o.tip ? ` data-tip="${esc(o.tip)}"` : ''}></button>`).join('')}</div>
    </div>`
}

/** 칸만 옮긴다(반전 칸이 미끄러짐) */
export function segcMove(el, v) {
  const bs = [...el.querySelectorAll('.sc-hit > button')], i = bs.findIndex((b) => b.dataset.v === v); if (i < 0) return
  el.style.setProperty('--i', i)
  bs.forEach((b, k) => { b.setAttribute('aria-checked', String(k === i)); b.tabIndex = k === i ? 0 : -1 })
}

/** 누르기 · 화살표 키 · 올려 두기. pick(v)는 바로 부른다(보기 모드처럼 되돌리기 쉬운 선택용) */
export function segcWire(el, pick) {
  const bs = [...el.querySelectorAll('.sc-hit > button')], spans = [...el.querySelectorAll('.sc-row > span')]
  bs.forEach((b, k) => {
    b.addEventListener('click', () => { segcMove(el, b.dataset.v); pick(b.dataset.v) })
    b.addEventListener('pointerenter', () => spans.forEach((sp, j) => sp.classList.toggle('hov', j === k)))
    b.addEventListener('pointerleave', () => spans[k].classList.remove('hov'))
    b.addEventListener('keydown', (e) => {
      const n = bs.length, keys = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }
      let j = null
      if (e.key in keys) j = (k + keys[e.key] + n) % n
      else if (e.key === 'Home') j = 0
      else if (e.key === 'End') j = n - 1
      if (j == null) return
      e.preventDefault(); segcMove(el, bs[j].dataset.v); bs[j].focus(); pick(bs[j].dataset.v)
    })
  })
}
