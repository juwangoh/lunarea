// L1 3D 장력 맵(12/9, docs/confirm-1209.md): 정착된 천 메쉬의 변 신장률을 꼭짓점 색으로 칠한다(칠하기만, 시뮬·캐시 값은 그대로).
// 신장 계산 = 검증기 V2.strain과 같은 함수(engine/verify/strain.mjs strainMap: 삼각형 변형 기울기 → 결 방향 신장 max(경사, 위사), 솔기 짝 점 삼각형 제외).
// 기준(맵의 오른쪽 끝) = 같은 검증기 문턱: 우븐 STRAIN_LIMITS.woven.pct(3%), 니트 knitLimit(원단 KES si, 몸 가슴)
// 벤치마크: CLO Fit Map·Browzwear 장력 맵 — 천은 무채색 그대로, 색은 맵에서만. 여기선 빨강 하나의 단계만 쓴다.
import { strainMap, knitLimit, STRAIN_LIMITS } from '/engine/verify/strain.mjs'
import { SEGC_CSS, segcHtml, segcMove, segcWire } from '/app/segc.js'

// 색 단계(기준 대비 비율 → sRGB). 0~0.25 = 무채색(천 그대로, 곱하기 1), 기준 이상 = 가장 진한 빨강 [튜닝]
export const STRAIN_RAMP = [
  [0.25, '#FFFFFF'],
  [0.5, '#F4C7C2'],
  [0.75, '#F28B80'],
  [1.0, '#FF4A3D'],
  [Infinity, '#B3261C'],
]

// 원단 KES 값(si): engine/fabric/presets.json은 화면에 공개되지 않고 /api/fabrics도 si를 빼서 돌려준다 → 검증기가 쓰는 두 값(emt·LT)만 여기 옮겨 둔다.
// 바뀌면 test/strain-map-1209.mjs가 presets.json과 대조해 실패한다. si가 없는 니트는 검증기와 같이 10%([근거 없음], 정보만)
export const FABRIC_SI = { 'cot-sj-170': { emt: 0.207, lt: 0.632 } }
export const KNIT_NO_SI_PCT = 10

/** 검증기(strainRows)와 같은 문턱(%): 우븐 3% · 니트 knitLimit(si, 몸 가슴) · si 없는 니트 10% */
export async function strainLimit(gar, body) {
  if (!gar?.fabric) return null
  if (gar.fabric.type === 'woven') return { pct: STRAIN_LIMITS.woven.pct, basis: '우븐 3%' }
  const K = knitLimit(FABRIC_SI[gar.fabric.presetId], { chestMm: body?.measurements?.chest })
  return K ? { pct: K.pct, basis: 'KES 니트 기준' } : { pct: KNIT_NO_SI_PCT, basis: '[근거 없음] KES 값 없는 원단 — 검증기와 같은 10%' }
}

/**
 * rest = buildMesh 결과(rest·tris·pieceOf·pieces·seams·vtxOfEdge), pos = 시뮬 원래 위치(솔기 잇기·띄우기 전)
 * @returns {{ v: Float32Array(n) 꼭짓점 신장 %, top: 상위 5% 꼭짓점 요약 }}
 */
export function vertexStrain(rest, pos) {
  const m = strainMap({ rest: rest.rest, tris: rest.tris, pos, pieceOf: rest.pieceOf, pieces: rest.pieces, seams: rest.seams }, { grain: {} })
  const n = rest.n, T = rest.tris
  // 꼭짓점 값 = 닿은 삼각형 값의 평균. v = max(0, max(경사, 위사)) — 맵 색. P3 마우스 숫자용으로 경사(세로)·위사(가로)도 같은 식으로(부호 그대로: − = 줄어듦)
  const avg = (get) => {
    const sum = new Float32Array(n), cnt = new Uint16Array(n)
    for (const r of m.tris) { const t = r.t * 3, x = get(r); for (let k = 0; k < 3; k++) { const v = T[t + k]; sum[v] += x; cnt[v]++ } }
    const v = new Float32Array(n)
    for (let i = 0; i < n; i++) v[i] = cnt[i] ? sum[i] / cnt[i] : NaN
    // 솔기 짝 점(검증기가 뺀 삼각형에만 닿는 점) = 이웃 값 평균 두 번(솔기 줄이 무채색 띠로 남지 않게)
    for (let pass = 0; pass < 2; pass++) {
      const s2 = new Float32Array(n), c2 = new Uint16Array(n)
      for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k]; if (!Number.isNaN(v[a])) continue; for (let j = 0; j < 3; j++) { const b = T[t + j]; if (!Number.isNaN(v[b])) { s2[a] += v[b]; c2[a]++ } } }
      for (let i = 0; i < n; i++) if (Number.isNaN(v[i]) && c2[i]) v[i] = s2[i] / c2[i]
    }
    for (let i = 0; i < n; i++) if (Number.isNaN(v[i])) v[i] = 0
    // 부자재 원단 조각(fabricRole 'trim', 예: 넥 립)은 검증기도 판정에서 뺀다(다른 원단·일부러 늘려 다는 조각) → 무채색
    for (let i = 0; i < n; i++) if (rest.pieces[rest.pieceOf[i]].fabricRole === 'trim') v[i] = 0
    return v
  }
  return { v: avg((r) => Math.max(0, r.max)), warp: avg((r) => r.warp), weft: avg((r) => r.weft), per: m.per }
}

/** 상위 frac 꼭짓점이 어느 조각·어느 변 가까이에 있는지(검사용: 겨드랑이·어깨가 칠해지는지) */
export function topRegions(rest, v, frac = 0.05) {
  const n = rest.n, idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => v[b] - v[a]).slice(0, Math.max(1, Math.round(n * frac)))
  const edges = Object.entries(rest.vtxOfEdge || {})
  const byPiece = {}, byEdge = {}
  for (const i of idx) {
    const pid = rest.pieces[rest.pieceOf[i]].id
    byPiece[pid] = (byPiece[pid] || 0) + 1
    let best = null, bd = Infinity
    for (const [id, vs] of edges) {
      if (rest.pieceOf[vs[0]] !== rest.pieceOf[i]) continue
      for (const u of vs) { const d = Math.hypot(rest.rest[2 * u] - rest.rest[2 * i], rest.rest[2 * u + 1] - rest.rest[2 * i + 1]); if (d < bd) { bd = d; best = id } }
    }
    if (best) byEdge[best] = (byEdge[best] || 0) + 1
  }
  const sortE = (o) => Object.fromEntries(Object.entries(o).sort((a, b) => b[1] - a[1]))
  return { count: idx.length, minPct: +v[idx[idx.length - 1]].toFixed(2), maxPct: +v[idx[0]].toFixed(2), byPiece: sortE(byPiece), byEdge: sortE(byEdge) }
}

/** 꼭짓점 신장 % → 꼭짓점 색(선형 RGB, three 색 관리와 같은 변환) */
export function strainColors(v, limit, THREE) {
  const steps = STRAIN_RAMP.map(([k, hex]) => [k, new THREE.Color(hex)])
  const out = new Float32Array(v.length * 3), c = new THREE.Color()
  for (let i = 0; i < v.length; i++) {
    const r = v[i] / limit
    let j = 0; while (r >= steps[j][0]) j++
    // 단계 안에서만 살짝 이어 준다(앞 단계 색 → 이 단계 색, 단계 폭의 마지막 30%만) — 단계 경계의 계단 노이즈 방지
    const lo = j ? steps[j - 1][0] : 0, hi = steps[j][0], f = Number.isFinite(hi) ? (r - lo) / (hi - lo) : 1
    c.copy(steps[j][1]); if (j && f < 0.3) c.lerp(steps[j - 1][1], 1 - f / 0.3)
    out[3 * i] = c.r; out[3 * i + 1] = c.g; out[3 * i + 2] = c.b
  }
  return out
}

// ---- P3 보기 모드(12/10): 질감 / 단색 / 장력 — CLO-SET 렌더 스타일 목록 + P1 세그먼트 컨트롤(app/segc.js, 같은 규칙) ----
// 장력 = L1 장력 맵 그대로. 장력일 때만 범례(0% ~ 검증 기준)와 마우스 숫자(VStitcher: 그 점의 가로·세로 신장 %와 기준 대비)
// 규칙: 글자 12px 이상(캡션 13), 구분선 없음(묶음은 여백), blur 없음, 빨강은 맵 색에만
const CSS = `
.strain-ui { position: absolute; z-index: 2; display: flex; flex-direction: column; gap: 8px; font: var(--t6-cap, 500 13px/1.4 sans-serif); color: var(--c-fg2, #A8A8A2); font-variant-numeric: tabular-nums; pointer-events: none;
  --band: color-mix(in srgb, var(--c-fg) 9%, transparent); }
.strain-ui .segc { pointer-events: auto; width: 228px; }
.strain-ui.at-sil { left: 50%; top: calc(var(--tb, 44px) + 12px); transform: translateX(-50%); align-items: center; }
.strain-ui.at-work { right: 12px; top: 34px; align-items: flex-end; }
.w3d:has(.tr-3d:not([hidden])) .strain-ui.at-work { top: 76px; }
.strain-ui .sl { display: none; align-items: center; gap: 6px; white-space: nowrap; }
.strain-ui.on .sl { display: inline-flex; }
.strain-ui .sb { display: inline-block; width: 96px; height: 3px; }
.strain-ui.at-sil .sl { position: absolute; right: calc(100% + 16px); top: 0; height: 38px; }   /* 실루엣: 범례는 컨트롤 왼쪽(아래는 머리 · 오른쪽은 치수 열) */
.strain-ui .sn { color: var(--c-fg2, #A8A8A2); }
.vm-read { position: absolute; z-index: 3; left: 0; top: 0; pointer-events: none; display: grid; gap: 2px; padding: 6px 8px; border-radius: 2px; background: color-mix(in srgb, var(--c-bg, #0B0B0B) 88%, transparent); color: var(--c-fg, #F2F2EF); font: var(--t6-cap, 500 13px/1.4 sans-serif); font-variant-numeric: tabular-nums; white-space: nowrap; opacity: 0; transition: opacity .12s linear; }
.vm-read.show { opacity: 1; }
.vm-read b { font-weight: 600; }
.vm-read span { color: var(--c-fg2, #A8A8A2); }
${SEGC_CSS('.strain-ui')}
@media (prefers-reduced-motion: reduce) { .strain-ui .segc .sc-thumb, .strain-ui .segc .sc-ink, .strain-ui .segc .sc-row > span, .vm-read { transition: none; } }
`
function injectCss() {
  if (document.getElementById('strain-ui-css')) return
  const s = document.createElement('style'); s.id = 'strain-ui-css'; s.textContent = CSS; document.head.appendChild(s)
}
const rampCss = () => {
  const st = STRAIN_RAMP.slice(0, -1), w = 100 / (st.length + 1)
  // 무채색 첫 칸은 화면 배경과 구분되게 옅은 회색으로(맵에서는 천 그대로)
  const cols = ['#5A5A56', ...st.slice(1).map(([, h]) => h), STRAIN_RAMP[STRAIN_RAMP.length - 1][1]]
  return `linear-gradient(90deg, ${cols.map((c, i) => `${c} ${(i * w).toFixed(1)}% ${((i + 1) * w).toFixed(1)}%`).join(', ')})`
}
export const VIEW_MODES = [
  { v: 'texture', label: '질감', tip: '원단 결 · 광택까지(기본)' },
  { v: 'flat', label: '단색', tip: '결 · 광택 없이 색과 형태만' },
  { v: 'strain', label: '장력', tip: '천이 늘어난 정도(검증기와 같은 기준) — 마우스를 대면 그 점의 숫자' },
]
const sgn = (x) => (x > 0.05 ? '+' : x < -0.05 ? '−' : '') + Math.abs(x).toFixed(1)
/** 마우스 숫자 글(검사에서도 씀): r = sim.pickStrain 결과 */
export function readoutText(r) {
  const ratio = r.limit ? Math.round((100 * r.v) / r.limit) : null
  return { main: `장력 ${r.v.toFixed(1)}%`, ref: r.limit ? `기준 ${r.limit.toFixed(1)}%의 ${ratio}%${r.v >= r.limit ? ' · 넘음' : ''}` : '기준 없음', dir: `가로 ${sgn(r.weft ?? 0)}% · 세로 ${sgn(r.warp ?? 0)}%` }
}

/**
 * el(3D 칸)에 보기 모드(질감 · 단색 · 장력)를 붙인다. sim = createSimView 결과, redraw = 다시 그리기 요청, bodyOf = 지금 몸(문턱 계산용)
 * opts.pick(clientX, clientY) → sim.pickStrain 결과 | null (마우스 숫자). opts.canvas = 마우스를 받을 캔버스
 * 주소 ?strain=1 이면 장력으로 시작. 질감 = 예전 재질 그대로(픽셀 차 0)
 */
export function mountStrain(el, sim, redraw, bodyOf = () => null, at = 'sil', { pick = null, canvas = null } = {}) {
  injectCss()
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative'
  const box = document.createElement('div'); box.className = `strain-ui at-${at === 'work' ? 'work' : 'sil'}`
  box.innerHTML = `${segcHtml('vmode', '3D 보기', VIEW_MODES, 'texture')}<span class="sl" aria-label="장력 범례"><span class="sn">0%</span><i class="sb" aria-hidden="true"></i><span class="sn sx">—</span></span>`
  box.querySelector('.sb').style.background = rampCss()
  el.appendChild(box)
  const seg = box.querySelector('.segc'), sx = box.querySelector('.sx')
  const read = document.createElement('div'); read.className = 'vm-read'; read.setAttribute('role', 'status'); read.setAttribute('aria-live', 'off'); el.appendChild(read)
  let mode = 'texture'
  const setMode = (m) => {
    m = VIEW_MODES.some((x) => x.v === m) ? m : 'texture'
    mode = m; segcMove(seg, m); box.classList.toggle('on', m === 'strain')
    sim.setFlat(m === 'flat')
    sim.setStrain(m === 'strain', bodyOf)
    if (m !== 'strain') hide()
    redraw()
  }
  segcWire(seg, setMode)
  sim.onStrain((s) => { sx.textContent = s?.limit ? `기준 ${s.limit.toFixed(1)}%` : '—'; redraw() })
  // ---- 마우스 숫자 ----
  let last = null, raf = 0, shown = null
  function hide() { read.classList.remove('show'); shown = null }
  function show(r, x, y) {
    const t = readoutText(r)
    read.innerHTML = `<b>${t.main}</b><span>${t.ref}</span><span>${t.dir}</span>`
    const R = el.getBoundingClientRect(), w = read.offsetWidth || 160, h = read.offsetHeight || 60
    let lx = x - R.left + 16, ly = y - R.top + 16
    if (lx + w > R.width - 8) lx = x - R.left - w - 16
    if (ly + h > R.height - 8) ly = y - R.top - h - 16
    read.style.transform = `translate(${Math.round(lx)}px, ${Math.round(ly)}px)`
    read.classList.add('show'); shown = { ...r, text: t }
  }
  if (pick && canvas) {
    canvas.addEventListener('pointermove', (e) => {
      if (mode !== 'strain' || e.buttons) { if (shown) hide(); return }
      last = [e.clientX, e.clientY]
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; const r = last && pick(last[0], last[1]); if (r) show(r, last[0], last[1]); else hide() })
    }, { passive: true })
    canvas.addEventListener('pointerleave', hide)
    canvas.addEventListener('pointerdown', hide)
  }
  try { if (new URLSearchParams(location.search).get('strain') === '1') setMode('strain') } catch {}
  return {
    set: (on) => setMode(on ? 'strain' : 'texture'), // 예전 API(L1): 켬 = 장력, 끔 = 질감
    setMode, get mode() { return mode }, el: box,
    /** 검사용: 화면 좌표에서 숫자를 띄우고 그 값을 돌려준다 */
    probe(x, y) { const r = pick?.(x, y); if (r) show(r, x, y); else hide(); return shown },
    get readout() { return shown && { ...shown, html: read.innerHTML, visible: read.classList.contains('show') } },
  }
}
