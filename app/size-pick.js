// 12/11 N1 시작 03 '제작 사이즈 먼저 고르기'(XS~XXL). 실측 칸 맨 위 한 줄 — 고르면 7칸이 그 사이즈의 KS 그레이딩 값으로 채워진다(POST /api/size-input, 상태 불변).
// 구조·동작 레퍼런스: 21st @dhxwhy Comparing Radio Cards(id 44854, https://21st.dev/@dhxwhy/components/comparing-radio-cards)
//   — 고른 칸이 기준이 되고 나머지 칸은 '고른 것과의 차이' 칩(가슴단면 ±cm)을 보인다. 표 없이 "이걸 고르면 뭐가 바뀌나"에 답하는 구조, 진짜 라디오 + 화살표 키 + 바뀐 뒤 한 줄 읽어 주기(aria-live).
//   가져온 것은 구조·동작만: 카드 들림·그림자·고리 미끄러짐·초록 칩 색은 버리고 style-v6 토큰(반전 칸 · 글자 13/15 · 선 없음 · blur 없음 · 빨강 없음)으로 다시 짬.
// 상태 표시: 고른 사이즈 값 그대로면 'KS L 값', 한 칸이라도 고치면 '직접 입력'(값은 그대로 두고 사이즈 표시만 남김).
export const SIZE_ORDER = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
export const KS_CHEST = { XS: 85, S: 90, M: 95, L: 100, XL: 105, XXL: 110 }
const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const sgn = (d) => (Math.abs(d) < 0.05 ? '±0' : (d > 0 ? '+' : '−') + Math.abs(d).toFixed(1).replace(/\.0$/, ''))

const CSS = `
.szp { margin: 0 0 20px; padding: 0 var(--ci, 0px); }
.szp-h { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin: 0 0 8px; }
.szp-h b { font: var(--t6-ui); font-weight: 600; color: var(--c-fg); }
.szp-h span { font: var(--t6-cap); color: var(--c-fg2); white-space: nowrap; }
.szp-h span b { font: var(--t6-cap); font-weight: 600; color: var(--c-fg); }
.szp-row { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 4px; }
.szp-row > button { display: grid; justify-items: start; align-content: start; gap: 2px; min-width: 0; min-height: 64px; padding: 8px 8px 6px; border: 0; border-radius: 0; background: var(--fill6); color: var(--c-fg); text-align: left; cursor: pointer;
  transition: background var(--m-invert, 120ms) var(--ease-std, ease), color var(--m-invert, 120ms) var(--ease-std, ease); }
.szp-row > button b { font: var(--t6-ui); font-weight: 600; letter-spacing: .01em; }
.szp-row > button small { font: var(--t6-cap); color: var(--c-fg2); font-variant-numeric: tabular-nums; white-space: nowrap; }
.szp-row > button i { font: var(--t6-cap); font-style: normal; color: var(--c-fg2); font-variant-numeric: tabular-nums; white-space: nowrap; min-height: 18px; }
.szp-row > button:hover:not([aria-checked="true"]):not(:disabled) { background: var(--band, var(--fill6)); }
.szp-row > button[aria-checked="true"] { background: var(--inv-bg); color: var(--inv-fg); }
.szp-row > button[aria-checked="true"] small, .szp-row > button[aria-checked="true"] i { color: var(--inv-fg); opacity: .78; }
.szp-row > button:focus-visible { outline: 2px solid var(--c-fg); outline-offset: 2px; }
.szp-row > button:disabled { cursor: default; }
.szp-row > button:disabled:not([aria-checked="true"]) { background: none; }
.szp.ro .szp-row > button:not([aria-checked="true"]) i { visibility: hidden; }
.szp-say { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
@media (prefers-reduced-motion: reduce) { .szp-row > button { transition: none; } }
`
let cssOn = false
function css() { if (cssOn || typeof document === 'undefined') return; cssOn = true; const st = document.createElement('style'); st.id = 'szpCss'; st.textContent = CSS; document.head.appendChild(st) }

/**
 * @param sel 고른 사이즈 · chest {size: 가슴단면 cm}(없으면 칩 없음) · edited 고친 뒤인지 · ro 읽기 전용(04 확인)
 */
export function sizePickHtml({ sel = 'M', chest = {}, edited = false, ro = false, unisex = false } = {}) {
  css()
  const c0 = chest[sel]
  // 12/11 D2 결정 14: 여 몸도 지금은 남·공용 KS 가슴 호칭(85~110) → '공용 KS'로 표시(여성 KS 호칭은 전시 뒤)
  const state = edited ? '<b>직접 입력</b> · 고른 사이즈 표시만 남김' : `<b>KS ${esc(sel)} 값</b> · ${unisex ? '<span data-ks="unisex">공용 KS</span> ' : ''}가슴 호칭 ${KS_CHEST[sel]}`
  return `<div class="szp${ro ? ' ro' : ''}" id="sizePick"><div class="szp-h"><b id="szpL">제작 사이즈</b><span id="szpState">${state}</span></div>
    <div class="szp-row" role="radiogroup" aria-labelledby="szpL">${SIZE_ORDER.map((s) => {
      const on = s === sel, d = c0 != null && chest[s] != null ? chest[s] - c0 : null
      return `<button type="button" role="radio" data-size="${s}" aria-checked="${on}" tabindex="${on ? 0 : -1}"${ro ? ' disabled' : ''} aria-label="${s} · KS 가슴둘레 ${KS_CHEST[s]}cm${d != null && !on ? ` · 가슴단면 ${sgn(d)}cm` : ''}"><b>${s}</b><small>가슴 ${KS_CHEST[s]}</small><i aria-hidden="true">${on ? (chest[s] != null ? `단면 ${chest[s]}` : '') : d != null ? `${sgn(d)}cm` : ''}</i></button>`
    }).join('')}</div><p class="szp-say" role="status" aria-live="polite" id="szpSay"></p></div>`
}

/** 줄 연결: 누르기 · 화살표 키(좌우 = 이웃 사이즈, Home/End). onPick(size) */
export function wireSizePick(root, onPick) {
  const row = root?.querySelector('#sizePick .szp-row'); if (!row) return
  row.addEventListener('click', (e) => { const b = e.target.closest('[data-size]'); if (b && !b.disabled) onPick(b.dataset.size) })
  row.addEventListener('keydown', (e) => {
    const cur = row.querySelector('[aria-checked="true"]')?.dataset.size, i = SIZE_ORDER.indexOf(cur)
    const j = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: SIZE_ORDER.length - 1 }[e.key]
    if (j == null || i < 0) return
    e.preventDefault(); const s = SIZE_ORDER[Math.max(0, Math.min(SIZE_ORDER.length - 1, j))]
    if (s !== cur) onPick(s, { focus: true })
  })
}
/** 바뀐 뒤 읽어 주기(Comparing Radio Cards의 live summary와 같은 역할) */
export function saySize(root, text) { const p = root?.querySelector('#szpSay'); if (p) p.textContent = text }
