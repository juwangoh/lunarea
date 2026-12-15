// P2 스티치 색·원단 컬러: 색은 Lab으로 관리한다(팬톤 없음, 12/1 사용자 결정). 화면용 sRGB는 여기서만 만든다.
// 순수 계산(브라우저 app/color-ui.js · 서버 작업지시서 · 시험이 같이 쓴다). 기준 백색 D65, sRGB IEC 61966-2-1.
const WHITE = [0.95047, 1, 1.08883]
const f = (t) => (t > 216 / 24389 ? Math.cbrt(t) : (24389 / 27 * t + 16) / 116)
const fi = (t) => (t * t * t > 216 / 24389 ? t * t * t : (116 * t - 16) / (24389 / 27))
const lin = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const gam = (c) => (c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055)
const clamp01 = (x) => Math.min(1, Math.max(0, x))

/** [L,a,b] → [r,g,b] 0~255 (정수, 범위 밖은 자름) */
export function labToRgb([L, a, b]) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200
  const X = WHITE[0] * fi(fx), Y = WHITE[1] * fi(fy), Z = WHITE[2] * fi(fz)
  const r = 3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z, g = -0.969266 * X + 1.8760108 * Y + 0.041556 * Z, bb = 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z
  return [r, g, bb].map((c) => Math.round(clamp01(gam(clamp01(c))) * 255))
}
export const rgbToHex = (rgb) => '#' + rgb.map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()
export const labToHex = (lab) => rgbToHex(labToRgb(lab))
export function hexToRgb(hex) { const h = String(hex).replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) }
export function rgbToLab(rgb) {
  const [r, g, b] = rgb.map((v) => lin(v / 255))
  const X = 0.4124564 * r + 0.3575761 * g + 0.1804375 * b, Y = 0.2126729 * r + 0.7151522 * g + 0.072175 * b, Z = 0.0193339 * r + 0.119192 * g + 0.9503041 * b
  const fx = f(X / WHITE[0]), fy = f(Y / WHITE[1]), fz = f(Z / WHITE[2])
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)]
}
/** WCAG 상대 휘도 · 대비비 (1~21). 박음질이 원단 위에서 얼마나 보이는지의 기준 */
export function luminance(rgb) { const [r, g, b] = rgb.map((v) => lin(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export function contrastRatio(rgbA, rgbB) { const a = luminance(rgbA), b = luminance(rgbB), hi = Math.max(a, b), lo = Math.min(a, b); return (hi + 0.05) / (lo + 0.05) }
/** CIE76 색차 */
export const deltaE = (A, B) => Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2])

/**
 * 박음질 대비 판정. 기준(대비비): < 1.5 톤온톤 · < 3 은은 · 그 이상 또렷. 색만으로 말하지 않고 숫자(대비비 · ΔE)를 같이 낸다.
 * 3D에서 박음질 불투명도가 거리로 0.3까지 내려가므로(app/sim-trim.js stitchFade) 전신 컷에서는 한 단계 덜 보인다 → note에 적는다.
 */
export function contrastVerdict(fabricLab, stitchLab) {
  const fr = labToRgb(fabricLab), sr = labToRgb(stitchLab), ratio = contrastRatio(fr, sr), de = deltaE(fabricLab, stitchLab)
  const level = ratio < 1.5 ? 'tone' : ratio < 3 ? 'soft' : 'clear'
  const word = { tone: '톤온톤', soft: '은은', clear: '또렷' }[level]
  return { level, word, ratio: Math.round(ratio * 100) / 100, deltaE: Math.round(de * 10) / 10, sentence: `대비 ${ratio.toFixed(1)}:1 · ${word}` }
}

/** 톤온톤 박음질 = 원단과 같은 색조에서 명도만 옮긴 색(밝은 원단은 어둡게, 어두운 원단은 밝게). 오프화이트(L 93.6)에서 L 65.6 = 지금 3D 박음질색 #9E9E98(L 65.4)과 같다 */
export const toneOnTone = ([L, a, b]) => (L >= 50 ? [L - 28, a, b] : [L + 22, a, b])

export const fmtLab = (lab) => `L ${lab[0].toFixed(1)} a ${lab[1].toFixed(1)} b ${lab[2].toFixed(1)}`

// ---------- 프리셋 (각 8색) ----------
// 값 출처: 대표값 [가정]. 사용자 측색 파일이 아직 없어 일반 직물 색 범위(L*a*b*, D65)로 잡았다 → 측색값이 오면 이 표만 바꾸면 된다(화면·지시서는 이 표를 읽는다).
// 오프화이트 = 지금 기본 재질색 #EDEDE9(sim-view.js)에서 계산한 Lab.
export const DEFAULT_FABRIC_HEX = '#EDEDE9'
export const FABRIC_COLORS = [
  { id: 'offwhite', name: '오프화이트', lab: rgbToLab(hexToRgb(DEFAULT_FABRIC_HEX)), isDefault: true },
  { id: 'sand', name: '샌드', lab: [76, 3, 18] },
  { id: 'lightgray', name: '라이트 그레이', lab: [72, 0, 0] },
  { id: 'charcoal', name: '차콜', lab: [28, 0, -1] },
  { id: 'black', name: '블랙', lab: [14, 0, 0] },
  { id: 'navy', name: '네이비', lab: [24, 5, -28] },
  { id: 'olive', name: '올리브', lab: [44, -7, 24] },
  { id: 'burgundy', name: '버건디', lab: [27, 32, 12] },
]
export const STITCH_COLORS = [
  { id: 'tone', name: '톤온톤', lab: null, isDefault: true },   // 원단색에서 파생(toneOnTone)
  { id: 'white', name: '화이트', lab: [96, 0, 1] },
  { id: 'lightgray', name: '라이트 그레이', lab: [70, 0, 0] },
  { id: 'charcoal', name: '차콜', lab: [30, 0, 0] },
  { id: 'black', name: '블랙', lab: [10, 0, 0] },
  { id: 'navy', name: '네이비', lab: [28, 4, -30] },
  { id: 'mustard', name: '머스터드', lab: [72, 12, 68] },
  { id: 'burgundy', name: '버건디', lab: [30, 34, 14] },
]

// ---------- P2b(12/10) 직접 지정 피커용 ----------
// 피커 면·막대는 HSV(sRGB 위)로 움직이고, 고른 값은 바로 Lab으로 바꿔 저장한다(내부는 Lab). 21st 28302 color-picker(@micka_design) 구조 참고
/** h 0~360, s·v 0~1 → [r,g,b] 0~255 정수 */
export function hsvToRgb(h, s, v) {
  const hh = (((h % 360) + 360) % 360) / 60, c = v * s, x = c * (1 - Math.abs((hh % 2) - 1)), m = v - c
  const [r, g, b] = hh < 1 ? [c, x, 0] : hh < 2 ? [x, c, 0] : hh < 3 ? [0, c, x] : hh < 4 ? [0, x, c] : hh < 5 ? [x, 0, c] : [c, 0, x]
  return [r, g, b].map((t) => Math.round(Math.min(1, Math.max(0, t + m)) * 255))
}
/** [r,g,b] 0~255 → { h 0~360, s 0~1, v 0~1 } (무채색이면 h = 0) */
export function rgbToHsv([r, g, b]) {
  const R = r / 255, G = g / 255, B = b / 255, mx = Math.max(R, G, B), mn = Math.min(R, G, B), d = mx - mn
  let h = 0
  if (d) h = mx === R ? 60 * (((G - B) / d) % 6) : mx === G ? 60 * ((B - R) / d + 2) : 60 * ((R - G) / d + 4)
  return { h: (h + 360) % 360, s: mx ? d / mx : 0, v: mx }
}
/** '#abc123' · 'abc123' → '#ABC123', 6자리 16진이 아니면 null(3자리 줄임도 받지 않는다 — 지시서 '6자리') */
export function parseHex6(s) { const m = String(s ?? '').trim().match(/^#?([0-9a-f]{6})$/i); return m ? '#' + m[1].toUpperCase() : null }

// ---------- P2c(12/10) Lab 직접 입력 ----------
/** Lab이 sRGB 안에 드는지(화면에 그대로 낼 수 있는지). 자르기 전 선형 RGB가 0~1 안이면 true. 둥근오차 0.001 허용 */
export function labInGamut([L, a, b]) {
  const fy = (L + 16) / 116, fx = fy + a / 500, fz = fy - b / 200
  const X = WHITE[0] * fi(fx), Y = WHITE[1] * fi(fy), Z = WHITE[2] * fi(fz)
  const v = [3.2404542 * X - 1.5371385 * Y - 0.4985314 * Z, -0.969266 * X + 1.8760108 * Y + 0.041556 * Z, 0.0556434 * X - 0.2040259 * Y + 1.0572252 * Z]
  return v.every((c) => c >= -0.001 && c <= 1.001)
}
/** 입력 칸 글자 → 숫자. '−'(유니코드 마이너스)·쉼표 소수점도 받는다. 숫자가 아니면 null */
export function parseLabNum(s) { const t = String(s ?? '').trim().replace(/[−–]/g, '-').replace(',', '.'); return /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? +t : null }
/** 직접 입력으로 받는 Lab 범위: L 0~100, a·b −128~128 (작업지시서 colorBlock과 같은 범위) */
export const labInRange = ([L, a, b]) => [L, a, b].every(Number.isFinite) && L >= 0 && L <= 100 && Math.abs(a) <= 128 && Math.abs(b) <= 128
