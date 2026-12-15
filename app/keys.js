// 12/14 U2: 단축키 표시 하나로. 맥(⌘) · 윈도우 · 리눅스(Ctrl) 판별과 화면 글자(kbd · 툴팁) 바꾸기를 여기 한 곳에서 한다.
// 판별 = navigator.userAgentData?.platform || navigator.platform (맥 · 아이폰 · 아이패드 = ⌘)
const plat = () => { try { return String(navigator.userAgentData?.platform || navigator.platform || '') } catch { return '' } }
export const IS_MAC = /mac|iphone|ipad|ipod/i.test(plat())
/** 화면 글자 속 ⌘ 표기를 이 기기 표기로: 맥은 그대로, 그 밖은 ⌘Z → Ctrl+Z · ⌘⇧Z / ⇧⌘Z → Ctrl+Shift+Z · ⌘휠 → Ctrl+휠 */
export function keyLabel(s) {
  if (IS_MAC || s == null) return s
  return String(s).replace(/⇧⌘|⌘⇧/g, 'Ctrl+Shift+').replace(/⌘/g, 'Ctrl+')
}
if (typeof window !== 'undefined') window.__keys = { IS_MAC, keyLabel }
