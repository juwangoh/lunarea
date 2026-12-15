// P2 원단 컬러 · 스티치 색: 상태(화면 어디서나 하나) + 구독. DOM 없음.
// 색은 재질 uniform·CSS 변수·작업지시서 값으로만 간다 → 패턴·시뮬 입력은 건드리지 않는다(해시 불변).
// 아무것도 고르지 않은 기본 상태 = 예전 렌더 그대로(subscribe 콜백이 { fabric: null, stitch: null }을 받는다).
import { FABRIC_COLORS, STITCH_COLORS, labToRgb, labToHex, toneOnTone, contrastVerdict, rgbToLab, hexToRgb } from '/engine/color/lab.mjs'
export { FABRIC_COLORS, STITCH_COLORS }

const st = { fabric: 'offwhite', stitch: 'tone' }
// P2b(12/10): 직접 지정 색. id 'custom' + 줄마다 마지막으로 고른 Lab(내부는 Lab, 화면 hex는 labToHex가 sRGB 범위로 잘라 만든다). 고른 적 없으면 null
export const CUSTOM_ID = 'custom', CUSTOM_NAME = '직접 지정'
const custom = { fabric: null, stitch: null }
const subs = new Set()
// P2c(12/10): 직접 색 + 선택 상태를 localStorage에 저장(새로고침 뒤 복원). 불러온 값이 이상하면 통째로 버리고 기본으로 시작
const KEY = 'lunarea.color.v1'
const okLab = (l) => Array.isArray(l) && l.length === 3 && l.every((v) => typeof v === 'number' && Number.isFinite(v)) && l[0] >= 0 && l[0] <= 100 && Math.abs(l[1]) <= 128 && Math.abs(l[2]) <= 128
function restore() {
  try {
    const j = JSON.parse(globalThis.localStorage?.getItem(KEY) || 'null'); if (!j || typeof j !== 'object') return
    for (const k of ['fabric', 'stitch']) if (okLab(j.custom?.[k])) custom[k] = j.custom[k].slice()
    const list = { fabric: FABRIC_COLORS, stitch: STITCH_COLORS }
    for (const k of ['fabric', 'stitch']) { const id = j.st?.[k]; if (id === CUSTOM_ID ? !!custom[k] : list[k].some((c) => c.id === id)) st[k] = id }
  } catch { /* 저장소를 못 읽으면 기본 */ }
}
function save() { try { globalThis.localStorage?.setItem(KEY, JSON.stringify({ st: { ...st }, custom: { fabric: custom.fabric, stitch: custom.stitch } })) } catch { /* 저장소가 막혀도 화면은 그대로 */ } }
const customOf = (kind) => ({ id: CUSTOM_ID, name: CUSTOM_NAME, lab: custom[kind] })
const fabricOf = (id = st.fabric) => (id === CUSTOM_ID && custom.fabric ? customOf('fabric') : FABRIC_COLORS.find((c) => c.id === id) || FABRIC_COLORS[0])
const stitchOf = (id = st.stitch) => (id === CUSTOM_ID && custom.stitch ? customOf('stitch') : STITCH_COLORS.find((c) => c.id === id) || STITCH_COLORS[0])

/** 지금 색 한 벌(표시·작업지시서용). 기본 = 오프화이트 + 톤온톤(원단에서 파생) */
export function colorNow() {
  const f = fabricOf(), s = stitchOf()
  const fabricLab = f.lab, stitchLab = s.lab || toneOnTone(f.lab)
  const fabricRgb = labToRgb(fabricLab), stitchRgb = labToRgb(stitchLab)
  return { fabricId: f.id, stitchId: s.id, fabricName: f.name, stitchName: s.name, fabricLab, stitchLab, fabricRgb, stitchRgb, fabricHex: labToHex(fabricLab), stitchHex: labToHex(stitchLab),
    verdict: contrastVerdict(fabricLab, stitchLab), custom: st.fabric !== 'offwhite' || st.stitch !== 'tone' }
}
/** 재질에 줄 값: 기본이면 { fabric: null, stitch: null }(= 원래 재질 그대로), 고른 게 있으면 hex */
export function colorApply() {
  const c = colorNow()
  if (!c.custom) return { fabric: null, stitch: null }
  return { fabric: c.fabricId === 'offwhite' ? null : c.fabricHex, stitch: c.stitchId === 'tone' && c.fabricId === 'offwhite' ? null : c.stitchHex }
}
export function setColor(kind, id) {
  if (id === CUSTOM_ID) { if (!custom[kind]) custom[kind] = (kind === 'fabric' ? colorNow().fabricLab : colorNow().stitchLab).slice(); st[kind] = id; fire(300); return true }   // 처음 누르면 지금 색에서 시작(튀지 않게)
  if (kind === 'fabric' ? !FABRIC_COLORS.some((c) => c.id === id) : !STITCH_COLORS.some((c) => c.id === id)) return false
  st[kind] = id; fire(300); return true
}
/** P2b 직접 지정: lab = [L,a,b]. ms = 0이면 크로스페이드 없이 바로(피커 드래그 중 — Style3D식 즉시 반영). 재질 uniform만 바뀐다(시뮬 입력 불변) */
export function setCustomColor(kind, lab, ms = 0) {
  if (!(kind in custom) || !Array.isArray(lab) || lab.length !== 3 || !lab.every(Number.isFinite)) return false
  const cl = (v) => Math.min(128, Math.max(-128, v)); custom[kind] = [Math.min(100, Math.max(0, lab[0])), cl(lab[1]), cl(lab[2])]; st[kind] = CUSTOM_ID; fire(ms); return true
}
/** 마지막으로 고른 직접 색(Lab) — '직접' 칩 점 표시용. 없으면 null */
export const customLab = (kind) => (custom[kind] ? custom[kind].slice() : null)
export const colorIds = () => ({ ...st })
export function resetColor() { st.fabric = 'offwhite'; st.stitch = 'tone'; fire(300) }   // 직접 색 Lab은 남겨 둔다(칩 점이 마지막 직접 색을 보이게)
function fire(ms) {
  paintFlat(); save()
  const a = colorApply(); for (const f of subs) f(a, ms)
}
restore()
/** cb(apply, ms). immediate = true면 등록하자마자 지금 값을 한 번 준다(새 3D가 만들어질 때 고른 색을 이어받게) */
export function subscribeColor(cb, immediate = false) { subs.add(cb); if (immediate) cb(colorApply(), 0); return () => subs.delete(cb) }

// 평면 패턴(.fs 스티치 선): 고른 스티치 색을 CSS 변수로. 기본이면 변수를 지워 예전 규칙(var 폴백)이 그대로 나온다.
// 흰 종이 위에서 밝은 실이 안 보이는 것은 그대로 보인다(시각 확인용 — 판정은 작업지시서 대비 줄)
function paintFlat() {
  const a = colorApply(), r = document.documentElement.style
  if (a.stitch) r.setProperty('--lun-stitch', a.stitch); else r.removeProperty('--lun-stitch')
}

if (typeof document !== 'undefined') paintFlat()   // 복원한 스티치 색을 평면 선에도(재질은 subscribeColor immediate가 이어받는다)

/** 작업지시서 요청에 붙일 쿼리(서버가 Lab으로 sRGB를 만든다). 항상 보낸다(기본도 값이 채워진다) */
export function colorQuery() {
  const c = colorNow(), q = (l) => l.map((v) => +v.toFixed(2)).join(',')
  return `&fc=${q(c.fabricLab)}&sc=${q(c.stitchLab)}&fn=${encodeURIComponent(c.fabricName)}&sn=${encodeURIComponent(c.stitchName)}`
}
export { rgbToLab, hexToRgb, labToRgb, labToHex }
