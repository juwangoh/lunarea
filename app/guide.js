// 가이드 슬롯: 모든 화면 왼쪽 아래의 알약. 아바타(28×28)는 data-state 하나로만 바뀐다.
// 시스템 말(토스트·배너·되묻기)은 전부 guide.say()로 보낸다.
const SVG_PIN = `<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">
  <circle class="pin-head" cx="14" cy="9" r="5" fill="currentColor"/>
  <circle class="pin-ring" cx="14" cy="9" r="8" fill="none" stroke="currentColor" stroke-width="1"/>
  <path class="pin-needle" d="M14 14 L14 26" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
  <g class="pin-dots" fill="currentColor"><circle cx="8" cy="22" r="1.6"/><circle cx="14" cy="22" r="1.6"/><circle cx="20" cy="22" r="1.6"/></g>
  <path class="pin-check" d="M9 15 l4 4 l7 -9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <circle class="pin-red" cx="22" cy="6" r="3.2" fill="var(--c-red)"/>
</svg>`

let root, avatarBox, textEl, actionsEl, timer = 0
export const guide = {
  mount(el) {
    root = el
    root.innerHTML = '<span class="g-avatar"></span><span class="g-text" role="status" aria-live="polite"></span><span class="g-actions"></span>'
    avatarBox = root.querySelector('.g-avatar'); textEl = root.querySelector('.g-text'); actionsEl = root.querySelector('.g-actions')
    avatarBox.innerHTML = SVG_PIN
    root.dataset.state = 'idle'; root.setAttribute('data-empty', '')
  },
  /** 캐릭터 교체: 28×28 안에서 그리는 노드. 상태는 root의 data-state를 보면 된다 */
  setAvatar(node) { avatarBox.replaceChildren(node) },
  get state() { return root?.dataset.state },
  setState(s) { if (root) root.dataset.state = s },
  /** guide.say(text, {state, actions:[{label, onClick}]}) */
  say(text, { state = 'idle', actions = [] } = {}) {
    if (!root) return
    clearTimeout(timer)
    textEl.textContent = text
    root.dataset.state = state
    actionsEl.innerHTML = ''
    for (const a of actions) {
      const b = document.createElement('button')
      b.type = 'button'; b.dataset.act = a.id || ''; b.textContent = a.label
      b.onclick = a.onClick
      actionsEl.appendChild(b)
    }
    // P4c: 할 말이 없으면(평상시 안내를 지운 자리) 핀까지 줄 전체를 숨긴다 — 자리는 그대로(아래 줄이 흔들리지 않게)
    root.toggleAttribute('data-empty', !String(text || '').trim() && !actions.length && state !== 'thinking')
    if (state === 'done') timer = setTimeout(() => { root.dataset.state = 'idle' }, 3000)
  },
}
