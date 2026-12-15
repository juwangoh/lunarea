// PC1 12/13 사진 카피: 옷 사진 한 장 → 윤곽 → 기준점(landmark) → 실루엣 치수. 순수 계산(브라우저·Node 공용, 네트워크 · 학습 모델 없음).
// 방법(research/photo-01.md 4절): 가장자리 배경색 평면 맞춤 → 색 거리 → Otsu 문턱 → 열림 · 닫힘 → 가장 큰 덩어리 · 구멍 메움 → 윤곽 따라가기
//   → 볼록 껍질 결손(목 · 겨드랑이) + 윤곽 단순화 꼭짓점의 꺾임 각(소매단 · 밑단 끝 · 어깨끝) → 옆선 · 밑단 곡률.
// 입력 img = { width, height, data: RGBA(Uint8) }. 좌표는 이 이미지의 픽셀(아래 +y). 오른쪽/왼쪽 = 사진에서 보이는 쪽(R = +x).
// 값은 전부 [사진 추정]: 옷이 평평하게 놓이지 않은 만큼, 렌즈가 기운 만큼 틀린다(정확도는 photo-01.md 5절 · test/photo-copy-1213.mjs 합성 정답 표).

export const NAMES = { hpsL: '목옆점(왼)', hpsR: '목옆점(오)', neckBack: '뒷목 중심', neckFront: '앞목 중심', shL: '어깨끝(왼)', shR: '어깨끝(오)',
  cuffTopL: '소매단 위(왼)', cuffBotL: '소매단 아래(왼)', cuffTopR: '소매단 위(오)', cuffBotR: '소매단 아래(오)', axL: '겨드랑이(왼)', axR: '겨드랑이(오)',
  waistL: '허리(왼)', waistR: '허리(오)', hemL: '밑단 끝(왼)', hemR: '밑단 끝(오)' }

// ---------- 1. 분리 ----------
const erode = (m, w, h, r) => box(m, w, h, r, true), dilate = (m, w, h, r) => box(m, w, h, r, false)
function box(m, w, h, r, er) { // 정사각 구조 요소(가로 · 세로 따로, 창 합). 사진 밖은 배경으로 본다
  if (r < 1) return m
  const t = new Uint8Array(w * h), o = new Uint8Array(w * h), need = er ? 2 * r + 1 : 1
  for (let y = 0; y < h; y++) { const row = y * w; let c = 0
    for (let x = 0; x <= Math.min(r, w - 1); x++) c += m[row + x]
    for (let x = 0; x < w; x++) { t[row + x] = c >= need ? 1 : 0; if (x + r + 1 < w) c += m[row + x + r + 1]; if (x - r >= 0) c -= m[row + x - r] } }
  for (let x = 0; x < w; x++) { let c = 0
    for (let y = 0; y <= Math.min(r, h - 1); y++) c += t[y * w + x]
    for (let y = 0; y < h; y++) { o[y * w + x] = c >= need ? 1 : 0; if (y + r + 1 < h) c += t[(y + r + 1) * w + x]; if (y - r >= 0) c -= t[(y - r) * w + x] } }
  return o
}
function largest(m, w, h) {
  const lab = new Int32Array(w * h), st = new Int32Array(w * h); let best = 0, bestN = 0, id = 0
  for (let i = 0; i < w * h; i++) { if (!m[i] || lab[i]) continue; id++; let n = 0, sp = 0; st[sp++] = i; lab[i] = id
    while (sp) { const k = st[--sp], x = k % w, y = (k / w) | 0; n++
      if (x > 0 && m[k - 1] && !lab[k - 1]) { lab[k - 1] = id; st[sp++] = k - 1 } if (x < w - 1 && m[k + 1] && !lab[k + 1]) { lab[k + 1] = id; st[sp++] = k + 1 }
      if (y > 0 && m[k - w] && !lab[k - w]) { lab[k - w] = id; st[sp++] = k - w } if (y < h - 1 && m[k + w] && !lab[k + w]) { lab[k + w] = id; st[sp++] = k + w } }
    if (n > bestN) { bestN = n; best = id } }
  const o = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) o[i] = lab[i] === best && best ? 1 : 0
  return { mask: o, area: bestN, parts: id }
}
function fillHoles(m, w, h) {
  const out = new Uint8Array(w * h).fill(1), st = new Int32Array(w * h); let sp = 0
  const push = (i) => { if (!m[i] && out[i]) { out[i] = 0; st[sp++] = i } }
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x) } for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1) }
  while (sp) { const k = st[--sp], x = k % w, y = (k / w) | 0; if (x > 0) push(k - 1); if (x < w - 1) push(k + 1); if (y > 0) push(k - w); if (y < h - 1) push(k + w) }
  return out
}

// ---------- PC3: 큰 프린트 · 약한 대비 ----------
function labelAll(m, w, h) {
  const lab = new Int32Array(w * h), st = new Int32Array(w * h), areas = [0]; let id = 0
  for (let i = 0; i < w * h; i++) { if (!m[i] || lab[i]) continue; id++; let n = 0, sp = 0; st[sp++] = i; lab[i] = id
    while (sp) { const k = st[--sp], x = k % w, y = (k / w) | 0; n++
      if (x > 0 && m[k - 1] && !lab[k - 1]) { lab[k - 1] = id; st[sp++] = k - 1 } if (x < w - 1 && m[k + 1] && !lab[k + 1]) { lab[k + 1] = id; st[sp++] = k + 1 }
      if (y > 0 && m[k - w] && !lab[k - w]) { lab[k - w] = id; st[sp++] = k - w } if (y < h - 1 && m[k + w] && !lab[k + w]) { lab[k + w] = id; st[sp++] = k + w } }
    areas.push(n) }
  return { lab, areas }
}
/** 큰 프린트(배경과 같은 색)가 옷을 가로질러 덩어리가 끊겼을 때: 큰 덩어리(가장 큰 것의 6% 이상)끼리 세로 · 가로로 마주 보는 사이(배경 run)를 메운다.
 *  소매와 몸판 사이처럼 '같은 덩어리 안의 틈'은 메우지 않는다(다른 덩어리 사이만). 끊긴 것이 없으면 null → 예전 길 그대로 */
function bridgeParts(m, L, w, h) {
  if (!m || L.parts < 2) return null
  const { lab, areas } = labelAll(m, w, h), big = Math.max(...areas), sig = areas.map((a) => a >= 0.06 * big && a >= 0.004 * w * h)
  if (sig.filter(Boolean).length < 2) return null
  const o = Uint8Array.from(m); let filled = 0
  const run = (len, lines, idx, cap) => { for (let a = 0; a < lines; a++) { let last = 0, lastB = -1
    for (let b = 0; b < len; b++) { const l = lab[idx(a, b)]; if (!l || !sig[l]) continue
      if (last && l !== last && b - lastB > 1 && b - lastB <= cap) for (let q = lastB + 1; q < b; q++) { const i = idx(a, q); if (!o[i]) { o[i] = 1; filled++ } }
      last = l; lastB = b } } }
  run(h, w, (x, y) => y * w + x, Math.round(0.3 * h)); run(w, h, (y, x) => y * w + x, Math.round(0.3 * w))
  return filled ? { mask: o, filled } : null
}
/** 프린트가 옆선에 닿아 윤곽이 한쪽만 파였을 때: 좌우 대칭이라는 옷의 성질로, 파인 쪽을 반대쪽 옆선 자리까지 메운다(짧은 구간에서만 · 추정). 전체가 비대칭이면(기울어진 사진) 손대지 않는다 */
function symRepair(m, w, h) {
  let x0 = w, x1 = 0, y0 = h, y1 = 0; const xl = new Int32Array(h).fill(-1), xr = new Int32Array(h).fill(-1)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (m[y * w + x]) { if (xl[y] < 0) xl[y] = x; xr[y] = x; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
  const ax = (x0 + x1) / 2, tol = Math.max(4, 0.015 * (x1 - x0)), bad = []
  for (let y = y0; y <= y1; y++) if (xl[y] >= 0) { const d = (ax - xl[y]) - (xr[y] - ax); if (Math.abs(d) > tol) bad.push([y, d]) }
  if (!bad.length || bad.length > 0.35 * (y1 - y0)) return null
  const o = Uint8Array.from(m); let filled = 0
  for (const [y, d] of bad) { const a = d > 0 ? xr[y] + 1 : Math.round(2 * ax - xr[y]), b = d > 0 ? Math.round(2 * ax - xl[y]) : xl[y] - 1; for (let x = Math.max(0, a); x <= Math.min(w - 1, b); x++) if (!o[y * w + x]) { o[y * w + x] = 1; filled++ } }
  return filled ? { mask: fillHoles(o, w, h), filled } : null
}
/** 흰 옷 + 흰 배경(대비가 아주 약한 사진). ① 배경 균일성: 가장자리 띠의 잔차(잡음) 수준을 재고 그보다 조금이라도 다른 화소를 옷 후보로(낮은 문턱)
 *  ② 그림자 벗기기: 옷 끝은 또렷한 선(밝기 기울기 큼), 그림자는 완만하다 → 사진 가장자리에서 '또렷한 선이 아닌 곳'으로 번져 들어가 닿는 후보는 그림자로 보고 뺀다.
 *     가장자리 선이 끊겨 옷 안까지 번지면(후보의 40% 넘게 잃으면) 벗기지 않는다. 후보가 없거나 사진 전체면 null */
function lowContrast(D, Y, w, h, S, madRaw, r, debug) {
  const n = w * h, Tl = Math.max(2.5, 3 * madRaw + 1.5)
  let m = new Uint8Array(n); for (let i = 0; i < n; i++) m[i] = D[i] > Tl ? 1 : 0
  m = dilate(erode(m, w, h, r), w, h, r); m = erode(dilate(m, w, h, 2 * r), w, h, 2 * r)
  let L = largest(m, w, h); m = fillHoles(L.mask, w, h)
  let a1 = 0, edge = 0; for (let i = 0; i < n; i++) a1 += m[i]
  for (let x = 0; x < w; x++) edge += m[x] + m[(h - 1) * w + x]; for (let y = 0; y < h; y++) edge += m[y * w] + m[y * w + w - 1]
  debug?.('6-low', m, 1, { Tl: +Tl.toFixed(1), frac: +(a1 / n).toFixed(3) })
  if (a1 < 0.04 * n || a1 > 0.75 * n || edge > 0.05 * 2 * (w + h)) return null
  // 밝기 기울기(3×3 평균 뒤 중앙 차분)
  const Ys = new Float32Array(n), G = new Float32Array(n)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; Ys[i] = (Y[i - w - 1] + Y[i - w] + Y[i - w + 1] + Y[i - 1] + Y[i] + Y[i + 1] + Y[i + w - 1] + Y[i + w] + Y[i + w + 1]) / 9 }
  for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; G[i] = Math.hypot(Ys[i + 1] - Ys[i - 1], Ys[i + w] - Ys[i - w]) / 2 }
  const gs = Float32Array.from(S.filter((i) => G[i] > 0 || true).map((i) => G[i])).sort(), gN = gs[(gs.length * 0.9) | 0] || 0, Gt = Math.max(2.2, 3 * gN + 1)
  const near = dilate(m, w, h, 2), sharp = new Uint8Array(n); for (let i = 0; i < n; i++) sharp[i] = G[i] > Gt && near[i] ? 1 : 0
  const wall = dilate(sharp, w, h, 1), reach = fillHoles(wall, w, h) // reach = 가장자리에서 벽(또렷한 선)을 넘지 않고는 닿지 못하는 곳 + 벽
  let keep = 0; const p = new Uint8Array(n); for (let i = 0; i < n; i++) { p[i] = m[i] && reach[i] ? 1 : 0; keep += p[i] }
  debug?.('6b-peel', p, 1, { Gt: +Gt.toFixed(1), keep: +(keep / a1).toFixed(3) })
  let peeled = false
  if (keep >= 0.6 * a1) { let q = erode(p, w, h, 2); q = dilate(erode(q, w, h, r), w, h, r); // 벽(또렷한 선 ± 2~3px)의 바깥 절반을 깎아 윤곽을 선 가운데에 둔다
    const L2 = largest(q, w, h); q = fillHoles(L2.mask, w, h); let a2 = 0; for (let i = 0; i < n; i++) a2 += q[i]; if (a2 >= 0.6 * a1) { m = q; a1 = a2; L = L2; peeled = true } }
  return { mask: m, area: a1, parts: L.parts, peeled }
}

const FLAT_MIN = 0.008 // 평면 잔차(로그 밝기)가 이보다 작으면 조명이 이미 고르다
const TEXTURE_SURVIVE = 0.6
/** 줄 · 무늬 사이 틈 너비(px): 가로 · 세로로 훑어 앞뒤가 옷인 짧은 배경 run 길이의 90%점. 긴 run(소매와 몸판 사이 · 목 파임)은 세지 않는다 */
function stripeGap(m, w, h) {
  const cap = Math.max(6, Math.round(Math.min(w, h) * 0.03)), hist = new Int32Array(cap + 1); let tot = 0
  const scan = (len, lines, at) => { for (let a = 0; a < lines; a++) { let run = 0, seen = false; for (let b = 0; b < len; b++) { if (at(a, b)) { if (seen && run > 0 && run <= cap) { hist[run]++; tot++ } run = 0; seen = true } else run++ } } }
  scan(w, h, (y, x) => m[y * w + x]); scan(h, w, (x, y) => m[y * w + x])
  if (!tot) return 2
  let c = 0; for (let g = 1; g <= cap; g++) { c += hist[g]; if (c >= 0.9 * tot) return g }
  return cap
}

/** 배경 분리. @returns { mask(Uint8, 1=옷), w, h, contrast, texture(무늬 길로 잡았는가), warnings[] } */
export function segment(img, opts = {}) {
  const { mode = 'flat', debug = null } = opts
  const { width: w, height: h, data } = img, n = w * h, warnings = []
  const Y = new Float32Array(n), U = new Float32Array(n), V = new Float32Array(n)
  for (let i = 0, j = 0; i < n; i++, j += 4) { const r = data[j], g = data[j + 1], b = data[j + 2]; Y[i] = 0.299 * r + 0.587 * g + 0.114 * b; U[i] = b - Y[i]; V[i] = r - Y[i] }
  // 가장자리 띠(폭 3%) = 배경 표본. 중앙값에서 먼 표본(옷이 가장자리에 닿은 곳)은 버리고, 채널마다 평면(a + bx + cy)을 맞춘다 → 조명 기울기 흡수
  const bw = Math.max(2, Math.round(Math.min(w, h) * 0.03)), S = []
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (x < bw || y < bw || x >= w - bw || y >= h - bw) S.push(y * w + x)
  const med = (a) => { const s = Float32Array.from(a).sort(); return s[s.length >> 1] }
  const my = med(S.map((i) => Y[i])), mu = med(S.map((i) => U[i])), mv = med(S.map((i) => V[i]))
  const d0 = S.map((i) => Math.hypot(Y[i] - my, 1.4 * (U[i] - mu), 1.4 * (V[i] - mv))), madRaw = med(d0), mad = Math.max(4, madRaw)
  const keep = S.filter((_, k) => d0[k] < 3.5 * mad + 6)
  if (keep.length < 0.75 * S.length) warnings.push({ id: 'border', text: '옷이나 다른 물건이 사진 가장자리에 닿아 있어요. 옷 전체가 여백과 함께 들어오게 찍으면 더 정확해요.' })
  const plane = (C) => { // 최소제곱 평면
    let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sz = 0, sxz = 0, syz = 0; const N = keep.length
    for (const i of keep) { const x = i % w, y = (i / w) | 0, z = C[i]; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sz += z; sxz += x * z; syz += y * z }
    const A = [[N, sx, sy], [sx, sxx, sxy], [sy, sxy, syy]], B = [sz, sxz, syz]
    for (let c = 0; c < 3; c++) { let p = c; for (let r = c + 1; r < 3; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; [B[c], B[p]] = [B[p], B[c]]
      if (Math.abs(A[c][c]) < 1e-9) return [sz / N, 0, 0]
      for (let r = c + 1; r < 3; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k < 3; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c] } }
    const X = [0, 0, 0]; for (let c = 2; c >= 0; c--) { let s = B[c]; for (let k = c + 1; k < 3; k++) s -= A[c][k] * X[k]; X[c] = s / A[c][c] }
    return X
  }
  // P1 12/14 조명 고르기(flat-field): 스탠드 · 창가 빛처럼 바닥 밝기가 둥글게 변하면 평면(a + bx + cy)으로는 못 따라가 빛 웅덩이가 옷에 붙는다(정답 사진: 검은 셔츠 + 어두운 바닥에서 밑단 −10cm, 흰 셔츠에서 둥근 덩어리).
  //   빛은 로그 밝기에서 2차 곡면에 가깝다(점광원의 감쇠) → 가장자리 띠의 ln(밝기)에 2차 곡면을 맞추고, 평면보다 뚜렷이 잘 맞을 때만(잔차 0.6배 미만 · 평면 잔차 2% 이상) 그 곡면으로 사진 전체를 나눠 고른다. 아니면 예전 길 그대로
  let flat = null
  if (opts.flatField !== false && keep.length > 200) {
    const nx = (x) => (2 * x) / w - 1, ny = (y) => (2 * y) / h - 1, fitQ = (deg2) => { const m = deg2 ? 6 : 3, A = Array.from({ length: m }, () => new Float64Array(m)), B = new Float64Array(m)
      for (const i of keep) { const x = nx(i % w), y = ny((i / w) | 0), f = deg2 ? [1, x, y, x * x, x * y, y * y] : [1, x, y], z = Math.log(Y[i] + 4); for (let r = 0; r < m; r++) { B[r] += f[r] * z; for (let c = 0; c < m; c++) A[r][c] += f[r] * f[c] } }
      for (let c = 0; c < m; c++) { let pv = c; for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[pv][c])) pv = r; [A[c], A[pv]] = [A[pv], A[c]]; [B[c], B[pv]] = [B[pv], B[c]]; if (Math.abs(A[c][c]) < 1e-9) return null
        for (let r = c + 1; r < m; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k < m; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c] } }
      const X = new Float64Array(6); for (let c = m - 1; c >= 0; c--) { let t = B[c]; for (let k = c + 1; k < m; k++) t -= A[c][k] * X[k]; X[c] = t / A[c][c] }
      let ss = 0; for (const i of keep) { const x = nx(i % w), y = ny((i / w) | 0), e = Math.log(Y[i] + 4) - (X[0] + X[1] * x + X[2] * y + X[3] * x * x + X[4] * x * y + X[5] * y * y); ss += e * e }
      return { X, rms: Math.sqrt(ss / keep.length) } }
    const q1 = fitQ(false), q2 = fitQ(true)
    if (q1 && q2 && q1.rms > FLAT_MIN && q2.rms < 0.6 * q1.rms) { const X = q2.X; let gmin = 1e9, gmax = 0
      for (let y = 0, i = 0; y < h; y++) { const v = ny(y); for (let x = 0; x < w; x++, i++) { const u = nx(x), g = Math.max(0.4, Math.min(2.5, Math.exp(X[0] - (X[0] + X[1] * u + X[2] * v + X[3] * u * u + X[4] * u * v + X[5] * v * v))))
        Y[i] = (Y[i] + 4) * g - 4; U[i] *= g; V[i] *= g; if (g < gmin) gmin = g; if (g > gmax) gmax = g } }
      flat = { rms1: +q1.rms.toFixed(3), rms2: +q2.rms.toFixed(3), gain: [+gmin.toFixed(2), +gmax.toFixed(2)] }; debug?.('0-flat', Y, 255, flat) } }
  const pY = plane(Y), pU = plane(U), pV = plane(V)
  const D = new Float32Array(n); let dmax = 0
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
    const dy = Y[i] - (pY[0] + pY[1] * x + pY[2] * y), du = U[i] - (pU[0] + pU[1] * x + pU[2] * y), dv = V[i] - (pV[0] + pV[1] * x + pV[2] * y)
    // 그림자 = 배경보다 조금 어둡고 색은 같다 → 어두운 쪽 밝기 차는 덜 센다
    const d = Math.hypot(dy < 0 ? 0.75 * dy : dy, 1.4 * du, 1.4 * dv); D[i] = d; if (d > dmax) dmax = d
  }
  // P1 12/14: 배경 잡음은 평면(· 조명 고르기)을 뺀 뒤의 잔차로 잰다. 가장자리 표본의 날값 퍼짐(madRaw)은 조명 기울기까지 잡음으로 세어 흰 옷 + 흰 바닥의 낮은 문턱이 옷 색 차(5~8)보다 높아졌다(16.5)
  const madRes = Math.min(madRaw, med(keep.map((i) => D[i])))
  // Otsu(256칸)
  const hist = new Float64Array(256), sc = 255 / Math.max(dmax, 1e-6)
  for (let i = 0; i < n; i++) hist[Math.min(255, (D[i] * sc) | 0)]++
  let sum = 0; for (let t = 0; t < 256; t++) sum += t * hist[t]
  let wB = 0, sB = 0, bestV = -1, thr = 0
  for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > bestV) { bestV = v; thr = t } }
  const T = Math.max((thr + 0.5) / sc, 10)
  let m = new Uint8Array(n); let fg = 0, sF = 0, sBk = 0
  for (let i = 0; i < n; i++) { if (D[i] > T) { m[i] = 1; fg++; sF += D[i] } else sBk += D[i] }
  debug?.('1-dist', D, dmax); debug?.('2-otsu', m, 1, { T, dmax })
  const contrast = fg ? (sF / fg) / Math.max(1, sBk / Math.max(1, n - fg) + mad) : 0
  const r = Math.max(1, Math.round(Math.min(w, h) / 320))
  // PC2: 무늬 옷(줄무늬 · 체크)인가 = 열림에서 살아남는 비율. 단색 옷은 덩어리라 거의 다 남고(≥ 0.9), 가는 줄무늬는 줄 하나하나가 열림 창보다 가늘어 대부분 사라진다
  //   (흰 배경 + 흑백 줄무늬 상세페이지 사진: Otsu가 검은 줄만 고르고 열림이 그 줄을 다 지워 깃만 남던 원인, docs/day-1213.md PC2)
  const opened = dilate(erode(m, w, h, r), w, h, r)
  let aOpen = 0; for (let i = 0; i < n; i++) aOpen += opened[i]
  const survive = fg ? aOpen / fg : 1; let texture = survive < TEXTURE_SURVIVE
  debug?.('3-open', opened, 1, { r, survive: +survive.toFixed(3), texture })
  let L, m0c = null
  if (!texture) {
    m = erode(dilate(opened, w, h, 2 * r), w, h, 2 * r)    // 닫힘: 옷 안의 밝은 무늬 · 틈
    debug?.('4-close', m, 1, { r: 2 * r })
    m0c = m
    L = largest(m, w, h); m = fillHoles(L.mask, w, h)
  } else {
    // 무늬 길: 열림을 먼저 하지 않는다. ① 줄 사이 틈 너비를 재서(짧은 배경 run의 90%점) 그 틈을 메우는 닫힘 ② 가장 큰 덩어리 + 가장자리에서 이어지지 않은 배경(구멍) 메움
    //   ③ 히스테리시스: 배경과 조금이라도 다른 화소(약한 문턱)는 덩어리에서 틈 너비 안에 있을 때만 붙인다(맨 바깥 밝은 줄 · 옅은 끝선. 그림자는 틈 너비보다 멀리 못 번진다) ④ 열림으로 잔가시 정리
    const gap = stripeGap(m, w, h), rc = Math.max(2 * r, Math.min(8 * r, Math.ceil(gap / 2) + r))
    m = erode(dilate(m, w, h, rc), w, h, rc)
    debug?.('4-close', m, 1, { r: rc, gap })
    L = largest(m, w, h); m = fillHoles(L.mask, w, h)
    debug?.('4b-largest-fill', m, 1, { parts: L.parts })
    const Tw = Math.min(T, Math.max(8, 2.5 * mad + 4)), near = dilate(m, w, h, Math.max(2, Math.ceil(gap))), weak = new Uint8Array(n)
    for (let i = 0; i < n; i++) weak[i] = m[i] || (near[i] && D[i] > Tw) ? 1 : 0
    debug?.('4c-weak', weak, 1, { Tw: +Tw.toFixed(1) })
    m = erode(dilate(weak, w, h, r), w, h, r); m = dilate(erode(m, w, h, r), w, h, r)
    L = largest(m, w, h); m = fillHoles(L.mask, w, h)
  }
  debug?.('5-largest-fill', m, 1, { parts: L.parts })
  // PC3: ① 큰 프린트가 배경색이라 옷이 두 덩어리로 끊긴 사진 → 덩어리 사이를 잇는다 ② 흰 옷 + 흰 배경처럼 대비가 아주 약한 사진 → 배경 잡음 수준의 낮은 문턱 + 또렷한 가장자리로 다시 나눈다
  let lowC = false, printFix = null
  if (!texture) {
    const br = bridgeParts(m0c, L, w, h)
    if (br) { let mm2 = erode(dilate(br.mask, w, h, 2 * r), w, h, 2 * r); const L2 = largest(mm2, w, h); mm2 = fillHoles(L2.mask, w, h); const sy = symRepair(mm2, w, h)
      m = sy ? sy.mask : mm2; L = L2; printFix = { bridged: br.filled, sym: sy ? sy.filled : 0 }; debug?.('5b-print', m, 1, printFix) }
    let a0 = 0; for (let i = 0; i < n; i++) a0 += m[i]
    let cl = 0; const Tl0 = Math.max(2.5, 3 * madRes + 1.5); for (let i = 0; i < n; i += 3) if (D[i] > Tl0) cl += 3
    const lo = a0 < 0.04 * n || cl > 1.6 * a0 ? lowContrast(D, Y, w, h, S, madRes, r, debug) : null
    if (lo && (a0 < 0.04 * n || lo.area > 1.8 * a0)) { m = lo.mask; lowC = true; L = { parts: lo.parts } }
  } else if (fg && sF / fg < 45) { // 무늬 길로 왔지만 '무늬'가 아니라 옅은 가장자리 선뿐인 사진(흰 옷 + 흰 배경): 약한 대비 길이 되면 그쪽을 쓴다
    const lo = lowContrast(D, Y, w, h, S, madRes, r, debug)
    if (lo) { m = lo.mask; lowC = true; texture = false; L = { parts: lo.parts } }
  }
  if (mode === 'hung') { // 옷걸이 고리: 옷 폭의 3%보다 가는 것은 위쪽 22%에서 지운다
    let x0 = w, x1 = 0, y0 = h, y1 = 0; for (let i = 0; i < n; i++) if (m[i]) { const x = i % w, y = (i / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y }
    const rr = Math.max(2, Math.round((x1 - x0) * 0.03)), op = dilate(erode(m, w, h, rr), w, h, rr), yc = y0 + 0.22 * (y1 - y0)
    for (let i = 0; i < n; i++) if (((i / w) | 0) < yc) m[i] = op[i]
    L = largest(m, w, h); m = L.mask
  }
  let area = 0; for (let i = 0; i < n; i++) area += m[i]
  { let blown = 0; for (let i = 0, j = 0; i < n; i += 4, j += 16) if (data[j] >= 252 && data[j + 1] >= 252 && data[j + 2] >= 252) blown += 4 // P1 12/14: 하얗게 날아간 곳에서는 옷과 바닥이 같은 값(255)이라 윤곽이 끊긴다(크림색 셔츠 + 창가 빛: 소매 끝이 사라짐). 순백 배경(상세페이지)은 날아간 것이 아니다 → 가장자리 중앙값이 흰색이면 안내하지 않는다
    if (blown > 0.12 * n && blown < 0.6 * n && my < 246) warnings.push({ id: 'blown', text: '사진의 밝은 쪽이 하얗게 날아가 옷 끝이 바닥과 구분되지 않을 수 있어요. 노출을 낮추거나 빛이 고른 곳에서 다시 찍으면 더 정확해요.' }) }
  if (lowC) warnings.push({ id: 'lowContrast', text: '옷과 배경이 거의 같은 색이에요. 옅은 그림자와 가장자리 선으로 윤곽을 잡았으니 점 자리를 확인해 주세요. 옷과 다른 색 바닥에서 찍으면 더 정확해요.' })
  else if (contrast < 2.2) warnings.push({ id: 'contrast', text: '옷과 배경의 색 차이가 작아 윤곽이 흔들릴 수 있어요. 옷과 다른 색의 단색 바닥에서 찍으면 좋아요.' })
  const frac = area / n
  if (frac < 0.04 || frac > 0.9) return { ok: false, mask: m, w, h, contrast, warnings, lum: Y, noObject: frac < 0.04, error: frac < 0.04 ? '옷이 배경과 구분되지 않아요. 옷과 다른 색 바닥에서 다시 찍거나, 기준점을 직접 찍어 진행할 수 있어요.' : '배경과 옷을 나누지 못했어요. 옷 둘레에 배경 여백이 보이게 찍어 주세요.' }
  if (printFix) warnings.push({ id: 'print', text: `배경과 같은 색의 큰 프린트 때문에 옷이 끊겨 보여 덩어리 사이를 이었어요${printFix.sym ? '. 옆선이 프린트에 파인 곳은 반대쪽 옆선을 따라 메웠습니다(추정)' : ''}. 프린트가 옷 끝에 닿은 곳은 점 자리를 확인해 주세요.` })
  if (texture) warnings.push({ id: 'texture', text: '줄무늬 · 무늬가 있는 옷이라 무늬 사이를 메워 윤곽을 잡았어요. 옷 끝이 배경과 같은 색이면 윤곽이 1~3mm 안쪽으로 잡힐 수 있어요.' })
  return { ok: true, mask: m, w, h, contrast, warnings, areaFrac: frac, lum: Y, texture, survive, lowContrast: lowC, printFix, flat, col: { Y, U, V, pY, pU, pV } }
}

// ---------- 2. 윤곽 ----------
/** 바깥 윤곽 따라가기(Moore). @returns [[x,y]] 시계 방향(화면 기준), 0.5px 바깥으로 민 값 */
export function traceContour(m, w, h) {
  let s = -1; for (let i = 0; i < w * h; i++) if (m[i]) { s = i; break }
  if (s < 0) return []
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x]
  const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1] // 시계 방향(아래 +y)
  const sx = s % w, sy = (s / w) | 0, pts = [[sx, sy]]
  let x = sx, y = sy, dir = 6
  for (let guard = 0; guard < 8 * (w + h) * 4; guard++) {
    let k = 0, nd = (dir + 6) % 8
    for (; k < 8; k++, nd = (nd + 1) % 8) if (at(x + DX[nd], y + DY[nd])) break
    if (k === 8) break
    x += DX[nd]; y += DY[nd]; dir = nd
    if (x === sx && y === sy) break
    pts.push([x, y])
  }
  // 살짝 다듬기(창 5) + 0.5px 바깥: 문턱 경계는 픽셀 중심이라 실제 끝보다 반 픽셀 안쪽
  const n = pts.length, sm = pts.map((_, i) => { let ax = 0, ay = 0; for (let k = -2; k <= 2; k++) { const q = pts[(i + k + n) % n]; ax += q[0]; ay += q[1] } return [ax / 5, ay / 5] })
  return sm.map((p, i) => { const a = sm[(i - 3 + n) % n], b = sm[(i + 3) % n], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1; return [p[0] + (ty / l) * 0.5 + 0.5, p[1] - (tx / l) * 0.5 + 0.5] })
}

/**
 * P1 12/14 가장자리 다듬기(그림자 벗기기 + 부화소). 문턱 윤곽은 옷 가장자리의 그림자를 옷으로 먹어 폭이 넓게 나온다(옆에서 드는 빛: 가슴단면 +1.4cm 실측, docs/day-1214.md P1).
 *   윤곽 점마다 바깥 법선을 따라 색을 훑어 '옷 색'과 '배경 색 × 어둡기(그림자 = 배경과 같은 색, 밝기만 낮음)' 가운데 어느 쪽에 가까운지 보고, 둘이 뒤바뀌는 자리(부화소)로 점을 옮긴다.
 *   옷 색이 '어두워진 배경'과 구분되지 않는 곳(회색 옷 + 흰 바닥 · 흰 옷 + 흰 바닥)은 건드리지 않는다(가짜 이동 금지).
 * @returns { contour 새 윤곽(같은 길이 · 같은 순서), disp 점마다 법선 방향 이동량(px), normals } 또는 null(건드리지 않음)
 */
export function refineEdges(C, col, mask, w, h, R = 6) {
  const { Y, U, V, pY, pU, pV } = col, n = C.length, disp = new Float32Array(n), okv = new Uint8Array(n)
  const bil = (A, x, y) => { x -= 0.5; y -= 0.5; if (x < 0) x = 0; if (y < 0) y = 0; if (x > w - 1.001) x = w - 1.001; if (y > h - 1.001) y = h - 1.001; const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * w + i
    return (1 - v) * ((1 - u) * A[k] + u * A[k + 1]) + v * ((1 - u) * A[k + w] + u * A[k + w + 1]) }
  const smp = (x, y) => [bil(Y, x, y), 1.4 * bil(U, x, y), 1.4 * bil(V, x, y)]
  const bgAt = (x, y) => [pY[0] + pY[1] * x + pY[2] * y, 1.4 * (pU[0] + pU[1] * x + pU[2] * y), 1.4 * (pV[0] + pV[1] * x + pV[2] * y)]
  let scLast = 1, nonUni = 0
  const dBg = (c, b) => { const bb = b[0] * b[0] + b[1] * b[1] + b[2] * b[2] || 1, sc = Math.max(0.3, Math.min(1.05, (c[0] * b[0] + c[1] * b[1] + c[2] * b[2]) / bb)); scLast = sc; return Math.hypot(c[0] - sc * b[0], c[1] - sc * b[1], c[2] - sc * b[2]) }
  const N = []
  for (let i = 0; i < n; i++) { const a = C[(i - 3 + n) % n], b = C[(i + 3) % n], tx = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tx, ty) || 1; N.push([ty / l, -tx / l]) }
  for (let i = 0; i < n; i++) {
    const p = C[i], [nx, ny] = N[i]; let cg = [0, 0, 0], inside = true; const ins = []
    for (const t of [-R - 1, -R - 2.5, -R - 4]) { const x = p[0] + t * nx, y = p[1] + t * ny, xi = x | 0, yi = y | 0; if (xi < 0 || yi < 0 || xi >= w || yi >= h || !mask[yi * w + xi]) { inside = false; break } const c = smp(x, y); ins.push(c); cg[0] += c[0] / 3; cg[1] += c[1] / 3; cg[2] += c[2] / 3 }
    if (!inside) continue
    if (Math.max(...ins.map((c) => Math.hypot(c[0] - cg[0], c[1] - cg[1], c[2] - cg[2]))) > 10) { nonUni++; continue } // 안쪽 색이 고르지 않다(줄무늬 · 프린트 · 솔기): 무늬 경계를 옷 끝으로 잘못 짚지 않게 건드리지 않는다
    const bg0 = bgAt(p[0], p[1]); if (dBg(cg, bg0) < 14) continue // 옷 색이 '어두워진 배경'과 같다 → 그림자와 옷을 가를 수 없다
    let prev = null, tc = null, tEnd = 0
    for (let t = -R; t <= R + 1e-6; t += 0.5) { const x = p[0] + t * nx, y = p[1] + t * ny; if (x < 0.5 || y < 0.5 || x > w - 0.5 || y > h - 0.5) break
      const c = smp(x, y), g = Math.hypot(c[0] - cg[0], c[1] - cg[1], c[2] - cg[2]) - dBg(c, bgAt(x, y))
      if (prev != null && prev < 0 && g >= 0) { tc = t - 0.5 + (0.5 * -prev) / (g - prev); tEnd = t; break }
      if (prev == null && g >= 0) break // 안쪽 끝부터 배경 쪽이면 믿지 않는다
      prev = g }
    if (tc == null) continue
    if (tc < -0.75) { // 안쪽으로 크게 옮기는 것은 건너뛴 띠가 '그림자'(배경보다 뚜렷이 어두움)일 때만. 배경과 같은 밝기의 띠(밝은 줄 · 배경색 프린트)는 옷이다
      let ssum = 0, cnt = 0; for (let t = tEnd; t <= 0.01; t += 0.5) { const x = p[0] + t * nx, y = p[1] + t * ny; dBg(smp(x, y), bgAt(x, y)); ssum += scLast; cnt++ }
      if (!cnt || ssum / cnt > 0.9) tc = -0.75 }
    disp[i] = tc; okv[i] = 1
  }
  // 못 잰 점은 이웃 값으로 잇고(없으면 0), 창 9의 중앙값 → 평균으로 고른다(모서리에 가짜 꺾임이 생기지 않게)
  let any = 0; for (let i = 0; i < n; i++) any += okv[i]
  if (any < 0.3 * n || nonUni > 0.12 * n) return null // 무늬 옷(가장자리 안쪽 색이 고르지 않은 곳이 12% 넘음)은 통째로 건드리지 않는다
  let last = 0; for (let i = n - 1; i >= 0; i--) if (okv[i]) { last = disp[i]; break }
  const f = new Float32Array(n); for (let i = 0; i < n; i++) { if (okv[i]) last = disp[i]; f[i] = last }
  const med = new Float32Array(n), buf = new Float32Array(9)
  for (let i = 0; i < n; i++) { for (let k = -4; k <= 4; k++) buf[k + 4] = f[(i + k + n) % n]; med[i] = Float32Array.from(buf).sort()[4] }
  const d = new Float32Array(n); for (let i = 0; i < n; i++) { let a = 0; for (let k = -3; k <= 3; k++) a += med[(i + k + n) % n]; d[i] = a / 7 }
  return { contour: C.map((p, i) => [p[0] + d[i] * N[i][0], p[1] + d[i] * N[i][1]]), disp: d, normals: N }
}

// ---------- 3. 기하 도우미 ----------
const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1])
const lineDist = (p, a, b) => { const l = dist(a, b) || 1; return cross(a, b, p) / l } // 부호 있음
function hullIdx(P) {
  const idx = P.map((_, i) => i).sort((i, j) => P[i][0] - P[j][0] || P[i][1] - P[j][1]), H = []
  for (const pass of [idx, [...idx].reverse()]) { const s = H.length; for (const i of pass) { while (H.length - s >= 2 && cross(P[H[H.length - 2]], P[H[H.length - 1]], P[i]) <= 0) H.pop(); H.push(i) } H.pop() }
  return H
}
/** 열린 꺾은선 단순화(Douglas–Peucker). idx 목록을 돌려준다 */
function dp(P, i0, i1, eps, n) {
  const at = (k) => P[((k % n) + n) % n], out = [i0]
  const rec = (a, b) => { let md = 0, mi = -1; for (let k = a + 1; k < b; k++) { const d = Math.abs(lineDist(at(k), at(a), at(b))); if (d > md) { md = d; mi = k } } if (mi >= 0 && md > eps) { rec(a, mi); out.push(mi); rec(mi, b) } }
  rec(i0, i1); out.push(i1)
  return out
}
/** 꼭짓점의 꺾임 각(도). + = 볼록(시계 방향 윤곽에서 오른쪽으로 꺾임) */
const turn = (a, b, c) => { const v1 = [b[0] - a[0], b[1] - a[1]], v2 = [c[0] - b[0], c[1] - b[1]]; return (Math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1]) * 180) / Math.PI }

// ---------- PC3: 옷 안쪽 선(소매와 몸판의 경계 · 깃 · 커프) ----------
function integral(src, w, h) { const I = new Float64Array((w + 1) * (h + 1)); for (let y = 0; y < h; y++) { let a = 0; const r0 = y * (w + 1), r1 = r0 + w + 1; for (let x = 0; x < w; x++) { a += src[y * w + x]; I[r1 + x + 1] = I[r0 + x + 1] + a } } return I }
const boxSum = (I, w, x0, y0, x1, y1) => I[(y1 + 1) * (w + 1) + x1 + 1] - I[y0 * (w + 1) + x1 + 1] - I[(y1 + 1) * (w + 1) + x0] + I[y0 * (w + 1) + x0] // 양 끝 포함
const medMad = (arr) => { if (!arr.length) return [0, 0]; const a = Float32Array.from(arr).sort(), md = a[a.length >> 1], d = a.map((v) => Math.abs(v - md)).sort(); return [md, d[d.length >> 1]] }
/**
 * 세로에 가까운 경계의 증거(옷 안쪽만). 한 화소의 왼쪽 창과 오른쪽 창(폭 ww · 높이 2wh+1)을 견준다:
 *  ① 평균 밝기 차(그림자 · 색이 다른 천) ② 가운데 가는 줄과 양쪽 평균의 차(접힘 그림자 선 · 솔기) ③ 무늬 방향 차(구조 텐서의 주방향: 줄무늬 셔츠는 소매 줄이 몸판 줄과 다르게 눕는다).
 *  채널마다 옷 안쪽 전체의 중앙값 · MAD로 표준화해(무늬 때문에 늘 큰 채널은 저절로 약해진다) 가장 큰 값을 쓴다. 두 창이 옷 밖에 걸치면 증거 없음(valid 0).
 */
function sideEvidence(lum, mask, w, h, ww, wh, orientOnly = false) {
  // 창은 옷 안쪽(가장자리에서 2px 들어간 곳)의 화소만 센다: 소매가 좁아 창이 윤곽에 걸쳐도 경계 바로 위에서 잴 수 있고, 배경이 섞인 가장자리 화소는 빠진다. 창의 40%도 안 남으면 증거 없음
  const n = w * h, Mi = erode(mask, w, h, 2), ly = new Float32Array(n), gxx = new Float32Array(n), gyy = new Float32Array(n), gxy = new Float32Array(n)
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; if (!Mi[i]) continue; const gx = (lum[i + 1] - lum[i - 1]) / 2, gy = (lum[i + w] - lum[i - w]) / 2; ly[i] = lum[i]; gxx[i] = gx * gx; gyy[i] = gy * gy; gxy[i] = gx * gy }
  const IY = integral(ly, w, h), IM = integral(Mi, w, h), Ixx = integral(gxx, w, h), Iyy = integral(gyy, w, h), Ixy = integral(gxy, w, h)
  const g = 2, hh = 2 * wh + 1, area = ww * hh, eM = new Float32Array(n), eL = new Float32Array(n), eO = new Float32Array(n), valid = new Uint8Array(n), both = new Uint8Array(n)
  for (let y = wh; y < h - wh; y++) for (let x = ww + g; x < w - ww - g; x++) { const i = y * w + x; if (!Mi[i]) continue
    const a0 = x - g - ww, a1 = x - g - 1, b0 = x + g + 1, b1 = x + g + ww, y0 = y - wh, y1 = y + wh
    const cL = boxSum(IM, w, a0, y0, a1, y1), cR = boxSum(IM, w, b0, y0, b1, y1), cC = boxSum(IM, w, x - 1, y0, x + 1, y1), okL = cL >= 0.4 * area, okR = cR >= 0.4 * area
    if ((!okL && !okR) || cC < 1.8 * hh) continue
    const mL = okL ? boxSum(IY, w, a0, y0, a1, y1) / cL : null, mR = okR ? boxSum(IY, w, b0, y0, b1, y1) / cR : null, mC = boxSum(IY, w, x - 1, y0, x + 1, y1) / cC
    // 가는 선(접힘 그림자 · 솔기): 가운데 줄과 옆 창 평균의 차. 소매가 좁아 한쪽 창이 윤곽 밖이면 남은 한쪽만으로 잰다
    eL[i] = okL && okR ? Math.min(Math.abs(mC - mL), Math.abs(mC - mR)) : Math.abs(mC - (okL ? mL : mR)); valid[i] = 1 // 양쪽 모두와 달라야 선이다(선이 옆 창에 들어온 자리는 0)
    if (!okL || !okR) continue
    both[i] = 1
    const lx = boxSum(Ixx, w, a0, y0, a1, y1), lyy = boxSum(Iyy, w, a0, y0, a1, y1), lq = boxSum(Ixy, w, a0, y0, a1, y1), rx = boxSum(Ixx, w, b0, y0, b1, y1), ry = boxSum(Iyy, w, b0, y0, b1, y1), rq = boxSum(Ixy, w, b0, y0, b1, y1), eA = 6 * cL, eB = 6 * cR
    // 평균 차는 '양쪽이 서로 다른 면'일 때만 센다: 가는 선이 한쪽 창 안에 들어와 생긴 차이(선에서 비켜난 자리)는 그 창의 안쪽 절반과 바깥 절반이 달라지므로 그만큼 뺀다
    const hf = ww >> 1, half = (p0, p1) => { const c = boxSum(IM, w, p0, y0, p1, y1); return c > 0 ? boxSum(IY, w, p0, y0, p1, y1) / c : null }
    const lF = half(a0, a0 + hf - 1), lN = half(a1 - hf + 1, a1), rN = half(b0, b0 + hf - 1), rF = half(b1 - hf + 1, b1)
    eM[i] = Math.max(0, Math.abs(mL - mR) - (lF != null && lN != null ? Math.abs(lF - lN) : 0) - (rF != null && rN != null ? Math.abs(rF - rN) : 0))
    // 무늬 방향 차는 양쪽 창 모두에 무늬(기울기 에너지)가 있을 때만 센다: 민무늬 옷에서 선 하나가 한쪽 창에 들어온 것은 '방향이 다른 무늬'가 아니다
    eO[i] = Math.hypot((lx - lyy) / (lx + lyy + eA) - (rx - ry) / (rx + ry + eB), (2 * lq) / (lx + lyy + eA) - (2 * rq) / (rx + ry + eB)) * Math.min((lx + lyy) / (lx + lyy + 4 * eA), (rx + ry) / (rx + ry + 4 * eB)) }
  const sm = [], sl = [], so = []; for (let i = 0; i < n; i += 5) if (both[i]) { sm.push(eM[i]); sl.push(eL[i]); so.push(eO[i]) }
  const [m1, d1] = medMad(sm), [m2, d2] = medMad(sl), [m3, d3] = medMad(so), E = new Float32Array(n)
  // 줄무늬 옷은 창 폭이 줄 간격의 배수가 아니어서 평균 · 가는 줄 채널이 세로 줄마다 주기적으로 커진다(가짜 세로 경계) → 무늬 방향 채널만 쓴다
  for (let i = 0; i < n; i++) { if (!valid[i]) continue; const zL = (eL[i] - m2) / (1.4826 * d2 + 1.2)
    E[i] = Math.max(0, orientOnly ? (both[i] ? (eO[i] - m3) / (1.4826 * d3 + 0.06) : 0) : both[i] ? Math.max((eM[i] - m1) / (1.4826 * d1 + 1.2), zL, (eO[i] - m3) / (1.4826 * d3 + 0.06)) : zL) }
  return { E, valid }
}
/** 증거가 가장 센 길을 위로 따라간다(동적 계획법, 한 줄에 좌우 2px까지). 한 줄의 점수 = 증거 − 문턱: 증거가 끊기면 더 올라가지 않는다(누적 점수가 가장 큰 곳에서 끝). */
function traceUp(ev, mask, w, h, sx, sy, yEnd, xLo, xHi, startHalf) {
  const TAU = 2.4, LAM = 0.5, bw = xHi - xLo + 1, rows = sy - yEnd + 1; if (rows < 8 || bw < 3) return null
  const sc = new Float32Array(bw * rows).fill(-1e9), bk = new Int8Array(bw * rows); let best = -1e9, bi = -1
  for (let x = Math.max(xLo, sx - startHalf); x <= Math.min(xHi, sx + startHalf); x++) if (mask[sy * w + x]) sc[x - xLo] = 0
  for (let r = 1; r < rows; r++) { const y = sy - r
    for (let xi = 0; xi < bw; xi++) { const i = y * w + xLo + xi; if (!mask[i]) continue
      let b = -1e9, bd = 0; for (let dx = -2; dx <= 2; dx++) { const xj = xi + dx; if (xj < 0 || xj >= bw) continue; const v = sc[(r - 1) * bw + xj] - LAM * Math.abs(dx); if (v > b) { b = v; bd = dx } }
      if (b < -1e8) continue
      const v = b + (ev.valid[i] ? Math.min(8, ev.E[i]) : 0) - TAU; sc[r * bw + xi] = v; bk[r * bw + xi] = bd
      if (v > best) { best = v; bi = r * bw + xi } } }
  if (bi < 0) return null
  const pts = [], es = []; let r = (bi / bw) | 0, xi = bi % bw, sumE = 0, strong = 0
  for (; r >= 0; r--) { const y = sy - r, x = xLo + xi, i = y * w + x, e = ev.valid[i] ? ev.E[i] : 0; pts.push([x, y]); es.push(Math.min(8, e)); sumE += Math.min(8, e); if (e > TAU) strong++; xi += bk[r * bw + xi] }
  pts.reverse(); es.reverse() // 아래(갈라지는 곳) → 위
  const nt = Math.max(4, Math.round(0.3 * pts.length)); let topE = 0; for (let i = pts.length - nt; i < pts.length; i++) topE += es[i]
  return { pts, score: best, meanE: sumE / pts.length, frac: strong / pts.length, topE: topE / nt }
}

// ---------- 4. 기준점 ----------
/**
 * 윤곽 → 기준점. @param C 시계 방향 윤곽, lum(선택) 밝기 배열(앞목 안쪽 선 찾기)
 * @returns { ok, landmarks:{이름:{x,y,conf,idx?}}, tiltDeg, warnings[], seamHint? }
 * conf: 'high' 윤곽의 뚜렷한 모서리 · 'mid' 완만한 꺾임 · 'low' 윤곽에서 안 보여 비율로 둔 자리(사용자가 옮겨야 함)
 */
export function findLandmarks(C, { lum, w, h, item = 'tshirt', view = 'front', mask = null, texture = false } = {}) {
  const n = C.length, warnings = []
  if (n < 60) return { ok: false, error: '윤곽이 너무 작아요.' }
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9
  for (const p of C) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < y0) y0 = p[1]; if (p[1] > y1) y1 = p[1] }
  const W = x1 - x0, Hh = y1 - y0, cx = (x0 + x1) / 2
  const at = (k) => C[((k % n) + n) % n]
  const H = hullIdx(C).sort((a, b) => a - b)
  // 껍질 결손: 이웃한 껍질 꼭짓점 사이 윤곽에서 현과 가장 먼 점
  const defects = []
  for (let k = 0; k < H.length; k++) { const a = H[k], b = H[(k + 1) % H.length], end = b > a ? b : b + n; let md = 0, mi = -1
    for (let i = a + 1; i < end; i++) { const d = Math.abs(lineDist(at(i), C[a], C[b])); if (d > md) { md = d; mi = i } }
    if (mi >= 0 && md > 0.012 * Hh) defects.push({ a, b: end, deep: mi, depth: md }) }
  // 목: 위쪽 가운데의 가장 깊은 결손
  const neckD = defects.filter((d) => Math.abs(at(d.deep)[0] - cx) < 0.16 * W && at(d.deep)[1] < y0 + 0.3 * Hh && at(d.a)[1] < y0 + 0.3 * Hh).sort((p, q) => q.depth - p.depth)[0]
  // 겨드랑이: 좌 · 우 옆의 큰 결손 안에서 가장 오목하게 꺾인 꼭짓점
  const side = (sgn) => {
    const c = defects.filter((d) => d !== neckD && sgn * (at(d.deep)[0] - cx) > 0.05 * W && d.depth > 0.03 * Hh && at(d.deep)[1] > y0 + 0.08 * Hh).sort((p, q) => q.depth - p.depth)[0]
    if (!c) return null
    const v = dp(C, c.a, c.b, 0.008 * Hh, n); let best = null
    for (let k = 1; k < v.length - 1; k++) { const t = turn(at(v[k - 1]), at(v[k]), at(v[k + 1])), dd = Math.abs(lineDist(at(v[k]), at(c.a), at(c.b))); if (t < -20 && dd > 0.45 * c.depth && (!best || t < best.t)) best = { i: v[k], t } }
    return { d: c, i: best ? best.i : c.deep }
  }
  // 모서리 다듬기: 윤곽 다듬기 · 둥근 모서리 때문에 꼭짓점이 안쪽으로 밀린다 → 양쪽 변에 직선을 맞춰 만나는 점(가상 모서리)을 쓴다
  const fit = (i0, i1) => { let sx = 0, sy = 0, c = 0; for (let i = i0; i <= i1; i++) { sx += at(i)[0]; sy += at(i)[1]; c++ } const mx = sx / c, my = sy / c; let xx = 0, xy = 0, yy = 0
    for (let i = i0; i <= i1; i++) { const dx = at(i)[0] - mx, dy = at(i)[1] - my; xx += dx * dx; xy += dx * dy; yy += dy * dy } const th = 0.5 * Math.atan2(2 * xy, xx - yy); return { p: [mx, my], d: [Math.cos(th), Math.sin(th)] } }
  const sC = Math.max(3, Math.round(0.012 * Hh))
  const refine = (i) => {
    const A = fit(i - 4 * sC, i - sC), B = fit(i + sC, i + 4 * sC), den = A.d[0] * B.d[1] - A.d[1] * B.d[0]
    if (Math.abs(den) < 0.25) return null // 두 변이 거의 나란하면(완만한 꺾임) 다듬지 않는다
    const t = ((B.p[0] - A.p[0]) * B.d[1] - (B.p[1] - A.p[1]) * B.d[0]) / den, q = [A.p[0] + t * A.d[0], A.p[1] + t * A.d[1]]
    return dist(q, at(i)) < 2.5 * sC ? q : null
  }
  const R = side(+1), Lf = side(-1)
  if (!R || !Lf) return { ok: false, error: '겨드랑이 자리를 찾지 못했어요. 소매를 몸판에서 조금 벌려 놓고 찍어 주세요.', warnings }
  const mk = (i, conf = 'high', sharp = false) => { const q = (sharp && refine(i)) || at(i); return { x: q[0], y: q[1], conf, idx: ((i % n) + n) % n } }
  const L = {}
  L.axR = mk(R.i, 'high', true); L.axL = mk(Lf.i, 'high', true)
  // 시계 방향: hpsR → (어깨끝) → 소매단 위 → 소매단 아래 → 겨드랑이R → 밑단R → 밑단L → 겨드랑이L → 소매단 아래L → 소매단 위L → hpsL
  const fwd = (a, b) => { a = ((a % n) + n) % n; b = ((b % n) + n) % n; return b > a ? [a, b] : [a, b + n] }
  const corners2 = (a, b, eps) => { // 구간 안에서 가장 날카로운 볼록 꼭짓점 둘(순서대로)
    const [s, e] = fwd(a, b), v = dp(C, s, e, eps, n), c = []
    for (let k = 1; k < v.length - 1; k++) { const t = turn(at(v[k - 1]), at(v[k]), at(v[k + 1])); if (t > 22) c.push({ i: v[k], t }) }
    // 둥근 모서리는 꼭짓점 둘로 쪼개진다 → 가까운 것끼리 합쳐 각을 더한다
    const g = []; for (const q of c) { const p = g.at(-1); if (p && dist(at(p.i), at(q.i)) < 0.035 * Hh) { if (q.t > p.t0) { p.i = q.i; p.t0 = q.t } p.t += q.t } else g.push({ ...q, t0: q.t }) }
    return g.sort((p, q) => q.t - p.t).slice(0, 2).sort((p, q) => p.i - q.i)
  }
  // 목 파임(결손)을 믿을 수 있나: 양 끝이 가운데 양옆에 있어야 한다. 셔츠(깃)는 쓰지 않는다
  const neckOK = !!neckD && item !== 'shirt' && Math.abs(at(neckD.a)[0] - cx) < 0.26 * W && Math.abs(at(neckD.b)[0] - cx) < 0.26 * W && (at(neckD.a)[0] - cx) * (at(neckD.b)[0] - cx) < 0
  let iTop = -1; for (let i = 0; i < n; i++) if (Math.abs(C[i][0] - cx) < 0.04 * W && (iTop < 0 || C[i][1] < C[iTop][1])) iTop = i
  let iHpsL, iHpsR
  if (neckOK) { const a = neckD.a, b = neckD.b; if (at(a)[0] < at(b)[0]) { iHpsL = a; iHpsR = b } else { iHpsL = b; iHpsR = a } L.neckBack = mk(neckD.deep) }
  // 소매단: 위 가운데(또는 목옆점) ↔ 겨드랑이 사이에서 가장 날카로운 볼록 모서리 둘
  const cR = corners2(neckOK ? iHpsR : iTop, R.i, 0.01 * Hh), cL = corners2(Lf.i, neckOK ? iHpsL : iTop, 0.01 * Hh)
  if (cR.length < 2 || cL.length < 2) return { ok: false, error: '소매 끝을 찾지 못했어요. 소매를 펴서 끝이 보이게 놓아 주세요.', warnings }
  const topR = cR[0].i, botR = cR[1].i, topL = cL[1].i, botL = cL[0].i
  let hpsConf = 'high'
  if (!neckOK) {
    // 목 파임이 없다(뒤 사진의 곧은 목 · 깃 있는 셔츠): 위 가운데에서 바깥으로 가며 처음 꺾이는 곳. 티 = 볼록(목 립 끝 → 어깨선), 셔츠 = 오목(깃 옆 → 어깨선)
    const find = (right) => {
      const [s0, e0] = right ? fwd(iTop, topR) : fwd(topL, iTop), v = dp(C, s0, e0, 0.004 * Hh, n), seq = right ? v : [...v].reverse()
      for (let k = 1; k < seq.length - 1; k++) { const p = at(seq[k]), off = Math.abs(p[0] - cx); if (off < 0.03 * W || off > 0.3 * W) continue
        const t = turn(at(seq[k - 1]), p, at(seq[k + 1])) * (right ? 1 : -1); if (item === 'shirt' ? t < -12 : t > 9) return { i: seq[k], conf: 'mid' } }
      let bi = s0, bd = 1e9; for (let i = s0; i <= e0; i++) { const d = Math.abs(Math.abs(at(i)[0] - cx) - 0.085 * W); if (d < bd) { bd = d; bi = i } }
      return { i: bi, conf: 'low' }
    }
    const hr = find(true), hl = find(false); iHpsR = hr.i; iHpsL = hl.i; hpsConf = hr.conf === 'low' || hl.conf === 'low' ? 'low' : 'mid'
    const [s1, e1] = fwd(iHpsL, iHpsR); let bi = s1; for (let i = s1; i <= e1; i++) if (at(i)[1] > at(bi)[1]) bi = i
    const dip = at(bi)[1] - (at(iHpsL)[1] + at(iHpsR)[1]) / 2
    L.neckBack = mk(dip > 0.004 * Hh ? bi : iTop, item === 'shirt' ? 'low' : dip > 0.004 * Hh ? 'mid' : 'low')
    if (hpsConf === 'low') warnings.push({ id: 'neck', text: '목옆점이 윤곽에서 보이지 않아요. 목옆점(목과 어깨선이 만나는 곳)을 직접 옮겨 맞춰 주세요.' })
  }
  L.hpsL = mk(iHpsL, hpsConf); L.hpsR = mk(iHpsR, hpsConf)
  // 어깨끝: 목옆점 ↔ 소매단 위 사이에서 현 바깥으로 가장 나온 점(어깨선과 소매 윗선의 꺾임)
  const tip = (hpsI, top, right) => {
    const [s, e] = right ? fwd(hpsI, top) : fwd(top, hpsI); let md = 0, mi = -1
    const lo = s + Math.round(0.12 * (e - s)), hi = e - Math.round(0.12 * (e - s))
    for (let i = lo; i <= hi; i++) { const d = -lineDist(at(i), at(s), at(e)); if (d > md) { md = d; mi = i } }
    const chord = dist(at(s), at(e))
    if (mi >= 0 && md > 0.012 * chord + 0.8) return mk(mi, md > 0.03 * chord ? 'high' : 'mid')
    return mk(Math.round(s + (right ? 0.42 : 0.58) * (e - s)), 'low')
  }
  // P1 12/14 캡 소매(소매 밑선이 2~3cm뿐인 짧은 소매): 소매단 아래 모서리가 겨드랑이 파임과 한 점으로 붙어 '볼록 모서리 둘'이 어깨끝 · 소매단 위로 잡힌다(여성 S 티 정답 사진: 소매길이 −9cm · 뒷중심→소매 끝 −14cm)
  //   표시: '소매단 위 → 아래'가 바깥쪽을 향한다(제대로 잡히면 안쪽 아래를 향한다). 좌우 모두 그럴 때만 어깨끝 = 첫 모서리, 소매단 위 = 둘째 모서리, 소매단 아래 = 겨드랑이 파임으로 다시 붙인다
  const outward = (iT, iB, sg) => sg * (at(iB)[0] - at(iT)[0]) > 0.3 * dist(at(iT), at(iB))
  const capSleeve = outward(topR, botR, 1) && outward(topL, botL, -1)
  if (capSleeve) { L.axR.conf = 'est'; L.axL.conf = 'est'; warnings.push({ id: 'capSleeve', text: '소매 밑선이 아주 짧은 캡 소매로 보여요. 겨드랑이 점은 소매단 아래 모서리와 붙어 있어 진동 깊이가 2~3cm 얕게 읽힐 수 있어요([추정]). 겨드랑이 점을 솔기 자리로 옮기면 더 정확해요.' }) }
  const sR = capSleeve ? { top: mk(botR, 'high', true), bot: mk(R.i, 'mid', true), sh: mk(topR, 'mid', true) } : { top: mk(topR, 'high', true), bot: mk(botR, 'high', true), sh: tip(iHpsR, topR, true) }
  const sL = capSleeve ? { top: mk(botL, 'high', true), bot: mk(Lf.i, 'mid', true), sh: mk(topL, 'mid', true) } : { top: mk(topL, 'high', true), bot: mk(botL, 'high', true), sh: tip(iHpsL, topL, false) }
  L.cuffTopR = sR.top; L.cuffBotR = sR.bot; L.shR = sR.sh; L.cuffTopL = sL.top; L.cuffBotL = sL.bot; L.shL = sL.sh
  // 목옆점 다듬기: 어깨선에 맞춘 직선을 목 쪽으로 따라가다 윤곽이 직선에서 벗어나기 시작하는 곳(껍질 꼭짓점은 얕은 목 곡선에서 바깥으로 밀린다)
  if (neckOK) for (const [key, shKey, dirn] of [['hpsR', 'shR', -1], ['hpsL', 'shL', 1]]) {
    const i0 = L[key].idx, i1 = L[shKey].idx, len = dirn < 0 ? (((i1 - i0) % n) + n) % n : (((i0 - i1) % n) + n) % n
    if (len < 12) continue
    const a0 = dirn < 0 ? i0 + Math.round(0.25 * len) : i0 - Math.round(0.75 * len), ln = fit(a0, a0 + Math.round(0.5 * len))
    const off = (i) => Math.abs((at(i)[0] - ln.p[0]) * ln.d[1] - (at(i)[1] - ln.p[1]) * ln.d[0])
    let i = dirn < 0 ? i0 + Math.round(0.25 * len) : i0 - Math.round(0.25 * len), last = i
    const start = i
    for (let k = 0; k < len; k++) { i += dirn; if (off(i) > 0.9) break; last = i }
    const q = at(last); if (dist(q, [L[key].x, L[key].y]) < 0.04 * Hh) { L[key].x = q[0]; L[key].y = q[1]; L[key].idx = ((last % n) + n) % n }
    // P5 12/14 흔들림 검사: 직선에서 벗어났다고 보는 문턱을 0.9 → 2.5px(화소 계단 · 잡음 크기)로 풀어 한 번 더 걷는다. 숙여 찍은 사진은 어깨선이 계단져 0.9px 문턱이 일찍 끊기고
    //   목옆점이 어깨선 쪽(넥 너비 +3~5cm)에 남는다. 두 점이 크게 다르면 measureCore가 넥 너비를 '확인 필요'로 내린다(점은 그대로 둔다)
    let j = start, l2 = start; for (let k = 0; k < len; k++) { j += dirn; if (off(j) > 2.5) break; l2 = j }
    L[key].alt = at(l2)
  }
  if (item === 'shirt') for (const q of [sR.sh, sL.sh]) if (q.conf === 'mid') q.conf = 'low' // 긴소매 셔츠는 어깨선과 소매 윗선이 거의 한 줄이라 어깨끝이 흐리다 → 직접 맞춘 점만 쓴다
  if (sR.sh.conf === 'low' || sL.sh.conf === 'low') warnings.push({ id: 'shoulder', text: '어깨끝(소매 솔기)이 윤곽에서 보이지 않아요. 어깨끝 점을 솔기 위로 옮겨 주세요.' })
  const hem = corners2(R.i, Lf.i, 0.01 * Hh)
  if (hem.length < 2) return { ok: false, error: '밑단 끝을 찾지 못했어요. 밑단을 펴서 놓아 주세요.', warnings }
  // PC2: 둥근 밑단(셔츠 테일). 모서리가 긴 호에 걸쳐 돌면(접선이 20% → 80% 도는 구간이 길면) '가장 날카로운 꼭짓점'은 곡선 중간의 아무 점이다
  //   → 밑단 끝 = 옆선이 휘기 시작하는 곳(접선이 12% 돈 자리). 각진 모서리(호 길이 < 4%)는 건드리지 않는다
  const tanAt = (i) => { const a = at(i - sC), b = at(i + sC); return Math.atan2(b[1] - a[1], b[0] - a[0]) }
  const roundEnd = (ci, dirn) => { // dirn = 옆선 → 밑단으로 가는 윤곽 방향(오른쪽 +1, 왼쪽 −1)
    const span = Math.round(0.15 * Hh), wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x)), t0 = tanAt(ci - dirn * span), tot = wrap(tanAt(ci + dirn * span) - t0)
    if (Math.abs(tot) < 0.6) return null
    let i20 = null, i80 = null, i12 = null
    for (let k = -span; k <= span; k++) { const f = wrap(tanAt(ci + dirn * k) - t0) / tot; if (i12 == null && f >= 0.12) i12 = ci + dirn * k; if (i20 == null && f >= 0.2) i20 = ci + dirn * k; if (i80 == null && f >= 0.8) { i80 = ci + dirn * k; break } }
    if (i12 == null || i20 == null || i80 == null) return null
    let arc = 0; for (let i = Math.min(i20, i80); i < Math.max(i20, i80); i++) arc += dist(at(i), at(i + 1))
    return arc > 0.04 * Hh ? { i: i12, arc } : null
  }
  const rR = roundEnd(hem[0].i, 1), rL = roundEnd(hem[1].i, -1), hemRound = !!(rR && rL)
  if (hemRound) { hem[0] = { ...hem[0], i: rR.i }; hem[1] = { ...hem[1], i: rL.i } }
  L.hemR = mk(hem[0].i, hemRound ? 'mid' : 'high', !hemRound); L.hemL = mk(hem[1].i, hemRound ? 'mid' : 'high', !hemRound)
  // 기울기: 목옆점 가운데(흐리면 겨드랑이 가운데) ↔ 밑단 끝 가운데를 잇는 선이 세로에서 벗어난 각
  const mid = (a, b) => [(a.x + b.x) / 2, (a.y + b.y) / 2], top = hpsConf === 'high' ? mid(L.hpsL, L.hpsR) : mid(L.axL, L.axR), bot = mid(L.hemL, L.hemR) // 목옆점이 흐리면 몸판 축(겨드랑이 가운데 ↔ 밑단 가운데)으로
  const tiltDeg = (Math.atan2(bot[0] - top[0], bot[1] - top[1]) * 180) / Math.PI
  if (Math.abs(tiltDeg) > 4) warnings.push({ id: 'tilt', text: `옷이 ${Math.abs(tiltDeg).toFixed(0)}° 기울어 있어요. 계산에서 바로 세웠지만, 똑바로 놓고 찍으면 더 정확해요.` })
  // 허리: 겨드랑이 → 밑단 끝 현에서 옆선이 가장 벗어난 곳(좌우 평균). 1.2% 넘으면 점을 둔다
  const sideDev = (a, b, sgn) => { const [s, e] = fwd(a, b), out = []; for (let i = s + Math.round(0.1 * (e - s)); i <= e - Math.round(0.1 * (e - s)); i++) out.push({ i, t: (i - s) / (e - s), d: sgn * lineDist(at(i), at(s), at(e)) }); return out }
  const dR = sideDev(R.i, hem[0].i, 1), dL = sideDev(hem[1].i, Lf.i, 1)
  const pick = (arr) => arr.reduce((b, q) => (Math.abs(q.d) > Math.abs(b.d) ? q : b), arr[0] || { d: 0 })
  const wR = pick(dR), wL = pick(dL)
  if (wR && wL && Math.sign(wR.d) === Math.sign(wL.d) && (Math.abs(wR.d) + Math.abs(wL.d)) / 2 > 0.012 * Hh) { L.waistR = mk(wR.i, 'mid'); L.waistL = mk(wL.i, 'mid') }
  // 목 파임이 너비의 32%보다 깊으면 윤곽의 파임은 뒷목이 아니라 앞목이다(목 안쪽이 배경으로 빠진 사진 · 뒷목이 안 보이는 사진): 뒷목은 비율 자리(low)
  let dipIsFront = false
  if (view === 'front' && item !== 'shirt' && neckOK) {
    const span = dist([L.hpsL.x, L.hpsL.y], [L.hpsR.x, L.hpsR.y]), dip = L.neckBack.y - (L.hpsL.y + L.hpsR.y) / 2
    if (dip > 0.32 * span) { dipIsFront = true; L.neckFront = { ...L.neckBack, conf: 'high' }; L.neckBack = { x: L.neckFront.x, y: (L.hpsL.y + L.hpsR.y) / 2 + 0.17 * span, conf: 'low' }
      warnings.push({ id: 'backNeck', text: '뒷목 선이 사진에서 보이지 않아요. 뒷목 중심 점은 표준 비율 자리에 두었어요(뒤 사진이 있으면 거기서 읽어요).' }) }
  }
  // 앞목(앞 사진): 뒷목 중심 아래로 가운데 세로줄에서 밝기가 가장 크게 바뀌는 가로 선. 약하면 비율 자리(low)
  if (view === 'front' && item !== 'shirt' && !dipIsFront) {
    const nb = L.neckBack, span = Math.max(4, dist([L.hpsL.x, L.hpsL.y], [L.hpsR.x, L.hpsR.y]))
    let found = null
    if (lum && w) {
      const bw = Math.max(1, Math.round(span * 0.06)), ya = Math.round(nb.y + 0.12 * span), yb = Math.min(h - 3, Math.round(nb.y + 0.8 * span)), xc = Math.round((L.hpsL.x + L.hpsR.x) / 2)
      const rowMean = (y) => { let s = 0, c = 0; for (let x = xc - bw; x <= xc + bw; x++) if (x >= 0 && x < w) { s += lum[y * w + x]; c++ } return s / Math.max(1, c) }
      const g = []; for (let y = ya; y <= yb; y++) g.push(Math.abs(rowMean(Math.min(h - 1, y + 2)) - rowMean(Math.max(0, y - 2))))
      const sorted = [...g].sort((a, b) => a - b), noise = sorted[sorted.length >> 1] || 0
      // 위에서부터 처음 만나는 뚜렷한 가로 선(그 아래의 프린트 · 글자보다 목 립이 먼저 나온다)
      const th = Math.max(6, 4 * noise + 3); let bi = -1
      for (let k = 1; k < g.length - 1; k++) if (g[k] > th && g[k] >= g[k - 1] && g[k] >= g[k + 1]) { bi = k; break }
      if (bi >= 0) found = { x: xc, y: ya + bi, conf: 'mid' }
    }
    L.neckFront = found || { x: (L.hpsL.x + L.hpsR.x) / 2, y: (L.hpsL.y + L.hpsR.y) / 2 + 0.45 * span, conf: 'low' }
    if (!found) warnings.push({ id: 'frontNeck', text: '앞목 선은 옷 안쪽에 있어 자동으로 찾지 못했어요. 앞목 중심 점을 앞목 선 위로 옮겨 주세요.' })
  }
  let pose = null, worn = false, boundary = null, estimated = null, sideTop = null, wedge = null
  /** PC3: 소매 내린 자세에서 소매와 몸판의 경계선을 따라 올라가 ① 어깨끝(경계가 윤곽과 만나는 곳 = 소매 솔기 위 끝) ② 겨드랑이(경계가 꺾이는 곳: 진동 솔기 → 소매 밑선)를 추정한다.
   *  좌우 모두 찾고 높이가 맞을 때만 쓴다. 증거가 약하거나(평균 z < 3.2 · 이어진 비율 < 60%) 짧으면 버린다(가짜 기하 금지) */
  const sleeveBoundary = () => {
    const ww = Math.max(5, Math.round((texture ? 0.014 : 0.011) * Hh)), wh = Math.max(4, Math.round(0.01 * Hh)), ev = sideEvidence(lum, mask, w, h, ww, wh, texture)
    const yEnd = Math.max(wh + 1, Math.round(Math.min(L.hpsL.y, L.hpsR.y))), pad = Math.round(0.08 * W), out = {}
    for (const [key, axK, shK] of [['R', 'axR', 'shR'], ['L', 'axL', 'shL']]) {
      const W0 = L[axK], sy = Math.min(h - 2, Math.round(W0.y) - wh - 2), sx = Math.round(W0.x)
      const xa = Math.max(1, Math.round(Math.min(W0.x, L[shK].x) - pad)), xb = Math.min(w - 2, Math.round(Math.max(W0.x, L[shK].x) + pad))
      const tr = traceUp(ev, mask, w, h, sx, sy, yEnd, xa, xb, Math.round(0.035 * W))
      if (!tr || tr.pts.length < 0.08 * Hh || tr.frac < 0.6 || tr.meanE < 3.2) continue
      const P = tr.pts, m = P.length, sm = P.map((_, i) => { let ax = 0, ay = 0, c = 0; for (let k = -3; k <= 3; k++) { const q = P[i + k]; if (q) { ax += q[0]; ay += q[1]; c++ } } return [ax / c, ay / c] })
      // 위 끝을 윤곽까지 잇는다(창이 옷 밖에 걸치는 가장자리 띠에서는 증거를 못 재므로 마지막 방향 그대로)
      const iB = Math.max(1, m - 1 - wh), a = sm[Math.max(0, iB - Math.max(8, 2 * wh))], b = sm[iB], dl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, ux = (b[0] - a[0]) / dl, uy = (b[1] - a[1]) / dl
      let tip = null; for (let t = 1; t <= Math.round(0.035 * Hh) + wh; t++) { /* 경계가 윤곽 가까이(기장의 3.5% 안)까지 올라왔을 때만 어깨끝으로 잇는다. 중간에 끊겼으면 잇지 않는다 */ const x = Math.round(b[0] + ux * t), y = Math.round(b[1] + uy * t); if (x < 0 || y < 0 || x >= w || y >= h || !mask[y * w + x]) { tip = [b[0] + ux * t, b[1] + uy * t]; break } }
      let ci = -1; if (tip) { let bd = 1e18; for (let i = 0; i < n; i++) { const d2 = (C[i][0] - tip[0]) ** 2 + (C[i][1] - tip[1]) ** 2; if (d2 < bd) { bd = d2; ci = i } } }
      // 꺾이는 곳: 길을 직선 둘로 맞췄을 때 가장 잘 맞는 이음점(직선 하나보다 뚜렷이 나을 때만)
      // 소매 밑선(소매단 아래 → 갈라지는 곳, 윤곽에 보이는 곧은 변)을 위로 이은 직선 위를 경계가 따라가다가 벗어나는 곳 = 겨드랑이(소매 밑선이 끝나고 진동 솔기가 시작)
      //   처음부터 벗어나면(입힌 사진: 몸판 옆선이 소매를 가린다) · 끝까지 안 벗어나면(솔기가 한 줄) 추정하지 않는다
      const [e0, e1] = key === 'R' ? fwd(L.cuffBotR.idx, wedge.R) : fwd(wedge.L, L.cuffBotL.idx), el = e1 - e0, ln = el > 12 ? fit(e0 + Math.round(0.15 * el), e1 - Math.round(0.15 * el)) : null
      let kink = null
      if (ln) { const off = sm.map((q) => (q[0] - ln.p[0]) * ln.d[1] - (q[1] - ln.p[1]) * ln.d[0]), nb = Math.max(8, Math.round(0.04 * Hh)), dl2 = Math.max(3, 0.006 * Hh)
        if (m > 3 * nb) { const base = off.slice(0, nb).sort((p1, p2) => p1 - p2), b0 = base[nb >> 1]
          if (base[nb - 1] - base[0] <= 1.5 * dl2) { let j = -1; for (let i = nb; i < m - 6 && j < 0; i++) { let all = true; for (let q = 0; q < 6; q++) if (Math.abs(off[i + q] - b0) <= dl2) { all = false; break } if (all) j = i }
            if (j > 0 && j < m - nb) { // 벗어난 뒤의 길(진동 솔기 쪽)에 직선을 맞춰 소매 밑선과 만나는 점 = 꺾이는 모서리
              const i1 = Math.min(m - 1, j + nb); let sx2 = 0, sy2 = 0; for (let i = j; i <= i1; i++) { sx2 += sm[i][0]; sy2 += sm[i][1] } const c = i1 - j + 1, mx = sx2 / c, my = sy2 / c; let xx = 0, xy = 0, yy = 0
              for (let i = j; i <= i1; i++) { const dx = sm[i][0] - mx, dy = sm[i][1] - my; xx += dx * dx; xy += dx * dy; yy += dy * dy } const th = 0.5 * Math.atan2(2 * xy, xx - yy), d2 = [Math.cos(th), Math.sin(th)]
              // 소매 밑선(경계가 실제로 지나간 자리로 b0만큼 옮긴 직선)과의 교점
              const p0 = [ln.p[0] + b0 * ln.d[1], ln.p[1] - b0 * ln.d[0]], den = ln.d[0] * d2[1] - ln.d[1] * d2[0]
              let pt = sm[j - 1]; if (Math.abs(den) > 0.12) { const t = ((mx - p0[0]) * d2[1] - (my - p0[1]) * d2[0]) / den, q = [p0[0] + t * ln.d[0], p0[1] + t * ln.d[1]]; if (Math.hypot(q[0] - sm[j][0], q[1] - sm[j][1]) < 0.04 * Hh) pt = q }
              kink = { i: j, pt, t: Math.abs(Math.asin(Math.max(-1, Math.min(1, den)))) * 180 / Math.PI } } } } }
      // 경계가 윤곽과 비스듬히(25° 미만) 만나면 만나는 자리가 윤곽을 따라 크게 흔들린다(거의 나란한 두 선의 교점) → 그때는 경계 위 끝을 믿지 않는다
      let cross2 = 90; if (ci >= 0) for (const [i0, i1] of [[ci - 2 * sC, ci], [ci, ci + 2 * sC]]) { const t0 = at(i0), t1 = at(i1), tl = Math.hypot(t1[0] - t0[0], t1[1] - t0[1]) || 1; cross2 = Math.min(cross2, Math.asin(Math.min(1, Math.abs(ux * (t1[1] - t0[1]) - uy * (t1[0] - t0[0])) / tl)) * 180 / Math.PI) }
      out[key] = { tr, sm, ci, kink, cross: cross2 }
    }
    if (!out.R || !out.L) return null
    const done = [], paths = [out.R.sm, out.L.sm]
    if (out.R.ci >= 0 && out.L.ci >= 0 && Math.abs(C[out.R.ci][1] - C[out.L.ci][1]) < 0.05 * Hh) {
      // 윤곽의 꺾임(어깨선 → 소매 윗선)이 경계 위 끝에서 3% 안이면 두 증거가 같은 곳을 가리킨다 → 더 또렷한 윤곽 꺾임을 쓴다. 멀면 경계 위 끝(솔기)을 쓴다
      //   경계 위쪽 30%의 증거가 약하거나(옅은 솔기) 윤곽과 비스듬히 만나면 경계 위 끝은 믿지 않는다: 윤곽 꺾임이 6% 안에 있을 때만 그 꺾임을 쓰고, 아니면 어깨끝은 그대로 '가려짐'
      const strong = Math.min(out.R.tr.topE, out.L.tr.topE) >= 3.2 && Math.min(out.R.cross, out.L.cross) >= 25, near = (k, o, f) => Math.hypot(L[k].x - C[o.ci][0], L[k].y - C[o.ci][1]) < f * Hh
      if (strong || (near('shR', out.R, 0.06) && near('shL', out.L, 0.06))) { for (const [k, o] of [['shR', out.R], ['shL', out.L]]) { if (near(k, o, strong ? 0.03 : 0.06)) L[k].conf = 'est'; else L[k] = mk(o.ci, 'est') }
        done.push('shoulder') } }
    if (out.R.kink && out.L.kink) { const aR = out.R.kink.pt, aL = out.L.kink.pt
      if (Math.abs(aR[1] - aL[1]) < 0.04 * Hh && Math.abs((aR[0] - cx) - (cx - aL[0])) < 0.05 * W && aR[1] < L.axR.y - 0.03 * Hh) { L.axR = { x: aR[0], y: aR[1], conf: 'est' }; L.axL = { x: aL[0], y: aL[1], conf: 'est' }; done.push('armpit') } }
    return { paths, done, stats: { R: [+out.R.tr.meanE.toFixed(1), +out.R.tr.frac.toFixed(2), out.R.kink?.t.toFixed(0)], L: [+out.L.tr.meanE.toFixed(1), +out.L.tr.frac.toFixed(2), out.L.kink?.t.toFixed(0)] } }
  }
  // 자세 점검: 소매가 몸판에 겹치거나 접힌 사진은 겨드랑이 · 소매 끝이 엉뚱한 곳에 잡힌다 → 비율이 옷답지 않으면 그 점들을 '직접 맞추기(low)'로 내린다
  { const len = (L.hemL.y + L.hemR.y) / 2 - (L.hpsL.y + L.hpsR.y) / 2, arm = (L.axL.y + L.axR.y) / 2 - (L.hpsL.y + L.hpsR.y) / 2, chest = Math.abs(L.axR.x - L.axL.x), hemW = Math.abs(L.hemR.x - L.hemL.x)
    const shW = Math.abs(L.shR.x - L.shL.x), open = (dist([L.cuffTopR.x, L.cuffTopR.y], [L.cuffBotR.x, L.cuffBotR.y]) + dist([L.cuffTopL.x, L.cuffTopL.y], [L.cuffBotL.x, L.cuffBotL.y])) / 2
    const bad = len <= 0 || arm / len < 0.2 || arm / len > 0.52 || chest / len < 0.45 || chest / len > 1.25 || chest / Math.max(1, hemW) < 0.7 || chest / Math.max(1, hemW) > 1.4 || shW / Math.max(1, chest) < 0.6 || shW / Math.max(1, chest) > 1.35 || open / Math.max(1, len) > 0.42
    // PC2: 소매를 몸판 옆으로 내려 놓은 사진(쇼핑몰 상세페이지의 흔한 자세). 소매가 옆선 위쪽을 덮어 윤곽의 '겨드랑이'는 소매가 몸판에서 갈라지는 곳일 뿐이다
    //   → 겨드랑이 · 어깨끝은 가려진 것으로(low), 소매단 · 밑단 · 소매 아래로 보이는 옆선은 그대로 믿는다
    const cuffY = (L.cuffTopR.y + L.cuffTopL.y + L.cuffBotR.y + L.cuffBotL.y) / 4, axY = (L.axL.y + L.axR.y) / 2
    const down = len > 0 && arm / len > 0.52 && cuffY > axY && chest / len >= 0.45 && chest / len <= 1.25 && chest / Math.max(1, hemW) >= 0.7 && chest / Math.max(1, hemW) <= 1.4 && open / Math.max(1, len) <= 0.42
    // PC2: 몸통 폭이 기장의 58%보다 좁으면 펼친 옷이 아니다(펼친 티 · 셔츠의 가슴단면 ÷ 총장은 0.64~0.8). 마네킹 · 사람에 입힌 사진은 폭이 반둘레가 아니라 몸통 너비로 찍힌다
    //   → 사진 한 장으로는 둘레를 알 수 없다. 폭 치수는 읽은 값만 보여 주고 패턴에는 반영하지 않는다(꾸미지 않음)
    if (len > 0 && Math.max(chest, hemW) / len < 0.58) { worn = true
      warnings.push({ id: 'worn', text: `몸통 폭이 기장의 ${Math.round((100 * Math.max(chest, hemW)) / len)}%로 좁아요. 펼쳐 놓은 옷이 아니라 마네킹(사람)에 입힌 사진으로 보여요. 입힌 사진의 폭은 반둘레가 아니라 몸통 너비라서 가슴 · 허리 · 밑단 · 소매통 폭은 패턴에 반영하지 않아요(길이 · 소매 · 밑단 모양만 반영).` }) }
    if (down) { pose = 'sleevesDown'; for (const k of ['axL', 'axR', 'shL', 'shR']) L[k].conf = 'low'
      const k = warnings.findIndex((x) => x.id === 'shoulder'); if (k >= 0) warnings.splice(k, 1)
      // PC3: 소매와 몸판이 맞닿은 선을 사진 안쪽에서 찾아(그림자 · 솔기 · 줄무늬 방향) 어깨끝 · 겨드랑이를 추정한다. 못 찾으면 예전처럼 '가려짐'
      sideTop = { R: [L.axR.x, L.axR.y], L: [L.axL.x, L.axL.y] }; wedge = { R: R.i, L: Lf.i }
      const got = lum && mask && w ? sleeveBoundary() : null
      if (got) { boundary = got.paths; estimated = got.done }
      const sh = estimated?.includes('shoulder'), ax = estimated?.includes('armpit')
      warnings.push({ id: 'sleevesDown', text: sh || ax ? `소매를 몸판 옆으로 내려 놓은 사진이에요. 소매와 몸판이 맞닿은 선(그림자 · 솔기 · 무늬 방향)을 따라 ${[sh ? '어깨끝' : '', ax ? '겨드랑이' : ''].filter(Boolean).join(' · ')}${ax ? '를' : '을'} 추정했어요${ax ? '' : '. 겨드랑이는 그 선에서 꺾이는 곳이 보이지 않아 건너뜁니다'}. 추정값은 [추정]으로 표시하니 점 자리를 확인해 주세요${ax ? '(소매가 몸판을 덮고 있으면 가슴 폭이 좁게 읽힐 수 있어요)' : ''}.` : '소매를 몸판 옆으로 내려 놓은 사진이에요. 겨드랑이 · 가슴 폭 · 어깨끝은 소매에 가려 보이지 않아 패턴에 반영하지 않아요(점을 직접 맞추면 반영). 기장 · 밑단 · 소매 끝은 그대로 읽습니다.' }) }
    else if (bad) { for (const k of ['axL', 'axR', 'cuffTopL', 'cuffBotL', 'cuffTopR', 'cuffBotR', 'shL', 'shR']) L[k].conf = 'low'
      warnings.push({ id: 'pose', text: '소매가 몸판에 겹쳐 있거나 접혀 있어 겨드랑이와 소매 자리를 믿기 어려워요. 소매를 벌려 다시 찍거나 점을 직접 맞춰 주세요.' }) } }
  // 좌우 비대칭(원근 · 옷이 한쪽으로 쏠림)
  const sl = (s) => dist([s.sh.x, s.sh.y], [s.top.x, s.top.y]), asym = Math.abs(sl(sR) - sl(sL)) / Math.max(1, (sl(sR) + sl(sL)) / 2)
  const sideLen = (a, b) => dist([a.x, a.y], [b.x, b.y]), sAsym = Math.abs(sideLen(L.axR, L.hemR) - sideLen(L.axL, L.hemL)) / Math.max(1, sideLen(L.axR, L.hemR))
  // P1 12/14: 좌우가 15% 넘게 다르면 원근(5° 기울여도 8%)이 아니라 한쪽 윤곽이 잘렸거나 덩어리가 붙은 것이다(날아간 소매 끝: 뒷중심→소매 끝 −15cm가 그대로 반영되던 것) → 그 점들은 '점 확인'으로 내려 자동 반영하지 않는다
  { // 몸판 축 = 겨드랑이 가운데 ↔ 밑단 가운데(돌아간 사진에서도 같은 기준: 가로 좌표가 아니라 축에서 잰다). 목옆점은 깃 셔츠에서 한쪽으로 밀릴 수 있어 쓰지 않는다
    const aT = mid(L.axL, L.axR), aB = mid(L.hemL, L.hemR), al = dist(aT, aB) || 1, ux = (aB[0] - aT[0]) / al, uy = (aB[1] - aT[1]) / al, hm = mid(L.hpsL, L.hpsR), tt = (hm[0] - aT[0]) * ux + (hm[1] - aT[1]) * uy, cT = [aT[0] + tt * ux, aT[1] + tt * uy]
    const cb = (q) => dist(cT, [q.x, q.y]), cAsym = Math.abs(cb(L.cuffTopR) - cb(L.cuffTopL)) / Math.max(1, (cb(L.cuffTopR) + cb(L.cuffTopL)) / 2)
    if (cAsym > 0.15) { for (const k of ['cuffTopL', 'cuffBotL', 'cuffTopR', 'cuffBotR']) L[k].conf = 'low'; if (!warnings.some((x) => x.id === 'pose')) warnings.push({ id: 'cuffAsym', text: '왼쪽과 오른쪽 소매 끝이 많이 다르게 읽혔어요. 한쪽 소매 끝이 잘렸거나 배경과 섞였을 수 있어 소매 치수는 자동으로 반영하지 않아요. 소매 끝 점을 확인해 주세요.' }) }
    // 겨드랑이: 몸판 축에서 좌우 반폭이 15% 넘게 다르면 한쪽이 소매 밑 틈 · 그림자에 걸린 것이다
    const hC = mid(L.hpsL, L.hpsR), off = (q) => Math.abs((q.x - aB[0]) * (hC[1] - aB[1]) - (q.y - aB[1]) * (hC[0] - aB[0])) / (dist(hC, aB) || 1), hr = off(L.axR), hl = off(L.axL) // 축 = 밑단 가운데 ↔ 목옆점 가운데
    if (!pose && Math.abs(hr - hl) / Math.max(1, (hr + hl) / 2) > 0.15) { for (const k of ['axL', 'axR']) if (L[k].conf !== 'low') L[k].conf = 'low'; warnings.push({ id: 'axAsym', text: '왼쪽과 오른쪽 겨드랑이 자리가 몸판 가운데에서 다르게 읽혔어요. 겨드랑이 점을 확인해 주세요(가슴단면 · 진동 깊이는 자동 반영하지 않음).' }) }
    if (sAsym > 0.15) { for (const k of ['hemL', 'hemR', 'axL', 'axR']) L[k].conf = 'low'; warnings.push({ id: 'sideAsym', text: '왼쪽과 오른쪽 옆선 길이가 많이 다르게 읽혔어요. 밑단 끝 · 겨드랑이 점을 확인해 주세요(자동 반영하지 않음).' }) } }
  if (asym > 0.12 || sAsym > 0.06) warnings.push({ id: 'asym', text: '좌우가 다르게 찍혔어요(비스듬한 각도이거나 옷이 한쪽으로 쏠림). 옷 바로 위에서 수직으로 찍어 주세요.' })
  return { ok: true, landmarks: L, tiltDeg, warnings, bbox: { x0, y0, x1, y1 }, pose, hemRound, worn, boundary, estimated, sideTop }
}

// ---------- 5. 치수 ----------
/**
 * 기준점(+윤곽) → 실루엣 비율과 치수. 기준점은 사용자가 옮긴 뒤의 값이어도 된다(윤곽 번호 idx 대신 좌표로 다시 찾는다).
 * @param scale { lengthMm } 총장(목옆점 높이 → 밑단 가운데) 하나. 없으면 비율만(px)
 * @returns { mmPerPx, pom:{mm}, ratio:{총장 대비}, side:[[t, 반폭mm]], hemCurveMm, tiltDeg, flags:{키:'low'|'mid'|'worn'} }
 */
export function measure(L, C, opts = {}) {
  // P1 12/14 원근(키스톤) 보정: 폰을 살짝 숙여 찍으면 사진 위쪽과 아래쪽의 축척이 달라진다(5° · 1m에서 밑단단면 ±1.7cm, docs/day-1214.md P1). 옷 윤곽만으로는 '숙임'과 '옷이 아래로 좁아짐'을 가를 수 없다
  //   → 숫자를 더(ref2) 받으면 그 치수로 세로 기울기 b를 푼다(세운 좌표에서 (u, v) → (u, v) / (1 − b·v)). 없으면 예전 그대로 + 치수마다 원근 불확실도(unc)를 낸다.
  // P2 12/14: ref2 = { key, mm } 또는 그 배열(가슴단면 · 어깨너비 둘 다 가능). 푸는 법 = 가중 최소제곱(MAP).
  //   미지수 둘: 숙임 hb(기장만큼 떨어진 두 줄의 축척 차) · 축척 보정 s(총장 읽기 오차). 관측: 넣은 치수마다 ln(사진에서 읽은 값 ÷ 넣은 값) = −s − g·hb + 읽기 오차(σ_key), 사전: hb ~ N(0, 숙임 3°) · s ~ N(0, σ_L).
  //   P1의 '그 치수가 정확히 맞도록 b를 푼다'는 가슴 · 어깨처럼 지렛대(g)가 짧은 줄에서 점 읽기 오차를 숙임으로 잘못 돌려 밑단이 10cm까지 틀렸다. MAP은 지렛대가 짧으면 스스로 덜 고친다.
  const { lengthMm } = opts, P2 = { ...REF2_P, ...(opts.p2 || {}) }
  const refs = (Array.isArray(opts.ref2) ? opts.ref2 : opts.ref2 ? [opts.ref2] : []).filter((r) => r && r.mm > 0 && REF2_SIG[r.key])
  if ((!refs.length && !P2.fam) || !lengthMm) return measureCore(L, C, opts)
  const base = measureCore(L, C, opts), use = refs.filter((r) => base.pom[r.key] != null && base.flags[r.key] !== 'worn')
  if (!use.length && !P2.fam) return base
  if (P2.exact) return measureExact(L, C, opts, use[0], base)
  const Hpx = lengthMm / base.mmPerPx, size = opts.size, fpx = size ? (Math.max(size.w, size.h) * 26) / 36 : 1.3 * Hpx
  const sb = (Hpx * Math.sin((P2.pitchDeg * Math.PI) / 180)) / fpx, sL = P2.sigL, EPS = 0.01
  const sig = (r) => (P2.sig?.[r.key] ?? REF2_SIG[r.key]) * (P2.sigK ?? 1) * (base.flags[r.key] === 'low' ? P2.lowK : base.flags[r.key] === 'est' || base.flags[r.key] === 'mid' ? P2.midK : 1)
  // 넣은 숫자끼리 안 맞는 정도: 총장만으로 읽은 값과 넣은 값의 차. 숙임(3°) · 읽기 오차로 설명되는 범위(offK σ)를 넘으면 그 숫자로는 풀지 않고(크게 틀린 숫자 하나가 나머지 치수를 끌고 가지 않게) 화면이 다시 보라고 알린다
  const chk = use.map((r) => { const y = Math.log(base.pom[r.key] / r.mm), tol = Math.hypot(sig(r), sL, 0.45 * sb); return { key: r.key, diffMm: +(base.pom[r.key] - r.mm).toFixed(1), diffPct: +(100 * (Math.exp(y) - 1)).toFixed(1), off: Math.abs(y) > P2.offK * tol } })
  const fit = use.filter((r) => !chk.find((q) => q.key === r.key).off)
  let hb = 0, s = 0, shrink = 1
  for (let it = 0; it < 3 && (fit.length || P2.fam); it++) {
    const m0 = it ? measureCore(L, C, { ...opts, perspB: hb / Hpx }) : base, m1 = measureCore(L, C, { ...opts, perspB: (hb + EPS) / Hpx })
    // Σ w (y + g·dh + s)² + (hb + dh)² / sb² + s² / sL² → 2×2 정규방정식
    let A11 = 1 / sb ** 2, A12 = 0, A22 = 1 / sL ** 2, B1 = -hb / sb ** 2, B2 = 0
    for (const r of fit) { const y = Math.log(m0.pom[r.key] / r.mm), g = (Math.log(m1.pom[r.key] / r.mm) - y) / EPS, w = 1 / sig(r) ** 2
      A11 += w * g * g; A12 += w * g; A22 += w; B1 -= w * g * y; B2 -= w * y }
    if (P2.fam && m0.flags.hemHalf == null && m0.flags.chestHalf == null) { const r0 = Math.log(P2.famR ?? 1), y = Math.log(m0.pom.hemHalf / m0.pom.chestHalf) - r0, g = (Math.log(m1.pom.hemHalf / m1.pom.chestHalf) - r0 - y) / EPS, w = 1 / P2.fam ** 2; A11 += w * g * g; B1 -= w * g * y } // 시험: 옷 가족의 밑단 ÷ 가슴 비를 약한 사전으로
    const det = A11 * A22 - A12 * A12, dh = (B1 * A22 - B2 * A12) / det; s = (A11 * B2 - A12 * B1) / det
    shrink = Math.min(1, 1 / (sb * Math.sqrt(Math.max(1e-9, A11 - (A12 * A12) / A22)))) // 숙임의 사후 표준편차 ÷ 사전(축척 보정 s를 함께 풀어 생기는 몫 포함)
    hb = Math.max(-0.25, Math.min(0.25, hb + (P2.noTilt ? 0 : dh))); if (Math.abs(dh) < 1e-4) break
  }
  if (P2.noScale) s = 0
  const out = measureCore(L, C, { ...opts, perspB: hb / Hpx }), ks = Math.exp(s)
  for (const k of Object.keys(out.pom)) if (k !== 'length' && out.pom[k] != null && !/Deg$/.test(k)) out.pom[k] *= ks // 총장은 넣은 값 그대로, 나머지는 축척 보정
  out.side = out.side.map(([t, hw, y]) => [t, hw * ks, y * ks]); out.hemCurveMm *= ks; out.frame.k /= ks; out.mmPerPx = out.frame.k
  for (const r of refs) if (out.pom[r.key] != null && out.flags[r.key] !== 'worn') { out.pom[r.key] = r.mm; out.flags[r.key] = 'given'; if (out.unc) out.unc[r.key] = 0 } // 넣은 치수는 넣은 값 그대로(사진보다 줄자가 정확하다)
  out.ratio = Object.fromEntries(Object.entries(out.pom).filter(([kk, v]) => v != null && !/Deg$/.test(kk)).map(([kk, v]) => [kk, v / out.pom.length]))
  out.ref2 = chk
  out.persp = { key: fit.map((r) => r.key).join('+'), topBottomPct: +(100 * hb).toFixed(2), scalePct: +(100 * (ks - 1)).toFixed(2) } // 기장만큼 떨어진 두 줄의 축척 차(%) · 축척 보정(%)
  // 불확실도: 원근 몫이 사후 분산만큼 준다(넣은 치수의 지렛대가 길수록 많이)
  for (const k of Object.keys(out.unc || {})) if (out.flags[k] !== 'given') out.unc[k] = Math.hypot(BASE_UNC[k] ?? 4, shrink * Math.sqrt(Math.max(0, out.unc[k] ** 2 - (BASE_UNC[k] ?? 4) ** 2 - (out.shake?.[k] ?? 0) ** 2)), out.shake?.[k] ?? 0)
  return out
}
// 넣은 치수가 사진과 어긋나는 정도(상대, 1σ) = 읽기 오차(숙임 2° 미만 정답 사진: 가슴 0.9% · 어깨 1.4% · 밑단 1.2%) ⊕ 넣은 숫자 자체의 공차 약 ±0.65cm(상세페이지 표기 · 재는 자리 차이).
//   공차를 빼면(가슴 0.009) 숫자가 정확할 때 +1점 더 좋지만 1cm 틀린 가슴단면이 나머지를 77%까지 끌어내린다(총장만 85%). 넣으면 틀려도 총장만보다 나빠지지 않는다(test/out/p2-1214/ref2-final.md). 밑단단면은 시험용(화면에서는 받지 않는다)
const REF2_SIG = { chestHalf: 0.015, shoulder: 0.02, hemHalf: 0.012 }
const REF2_P = { pitchDeg: 3, sigL: 0.006, lowK: 6, midK: 2, offK: 3 }
function measureExact(L, C, opts, ref2, base) { // P1의 풀이(그 치수가 정확히 맞는 b). 견주기용
  const { lengthMm } = opts
  const Hpx = lengthMm / base.mmPerPx, f = (hb) => measureCore(L, C, { ...opts, perspB: hb / Hpx }).pom[ref2.key] - ref2.mm
  let lo = -0.3, hi = 0.3, flo = f(lo), fhi = f(hi)
  if (!(flo * fhi < 0)) return { ...base, perspFail: true } // 기울기로 설명되지 않는 차이(숫자를 잘못 넣었거나 점이 틀림) → 보정하지 않는다
  for (let it = 0; it < 32; it++) { const mid = (lo + hi) / 2, fm = f(mid); if (flo * fm <= 0) { hi = mid; fhi = fm } else { lo = mid; flo = fm } }
  const hb = (lo + hi) / 2, out = measureCore(L, C, { ...opts, perspB: hb / Hpx })
  out.persp = { key: ref2.key, topBottomPct: +(100 * hb).toFixed(2) } // 기장만큼 떨어진 두 줄의 축척 차(%)
  for (const k of Object.keys(out.unc || {})) out.unc[k] = Math.hypot(BASE_UNC[k] ?? 4, 0.25 * Math.sqrt(Math.max(0, out.unc[k] ** 2 - (BASE_UNC[k] ?? 4) ** 2 - (out.shake?.[k] ?? 0) ** 2)), out.shake?.[k] ?? 0) // 숫자 둘로 기울기를 풀었으면 원근 몫이 1/4로 준다(검증 반 실측)
  return out
}
// 치수별 바닥 오차(mm, 1σ에 해당): 숙임이 2° 미만인 정답 사진에서 잰 값(docs/day-1214.md P1 표). 원근 몫은 measureCore가 더한다
// P5 12/14 넥 너비 흔들림의 1σ(mm): 숙임 없는 합성 PDP 사진에서 두 문턱 넥 너비 차의 제곱평균(test/out/p5-1214/neck-shake.md). 3σ를 넘으면 확인 필요
const NECK_SHAKE = { sigMm: 6.7, k: 3 }
const SHOULDER_RATIO_MAX = 1.15 // N3 12/15 어깨너비 ÷ 가슴단면 상한(measureCore 아래 설명)
const BASE_UNC = { chestHalf: 5, waistHalf: 5, hemHalf: 4, shoulder: 6, armholeDepth: 4, sleeveLength: 4, cbToCuff: 4, sleeveOpeningHalf: 3, bicepsHalf: 5, neckWidth: 8, frontNeckDepth: 4, backNeckDrop: 4, cuffHeight: 4, collarPoint: 6 }
function measureCore(L, C, { lengthMm, tiltDeg = 0, worn = false, sideTop = null, detail = null, perspB = 0, size = null } = {}) {
  const a = (-tiltDeg * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a) // 기운 만큼 되돌려 세운다(회전 중심은 상관없음: 거리 · 차이만 쓴다)
  const rot0 = (p) => [p[0] * ca + p[1] * sa, -p[0] * sa + p[1] * ca]      // 화면 좌표(아래 +y)에서 tilt(시계 반대 +)를 되돌림
  // 원근 보정의 중심 = 세운 윤곽의 가운데(주점을 모르는 잘린 사진에서도 같은 식: 중심을 옮기면 전체 축척만 바뀌고 그것은 총장이 잡는다)
  let po = [0, 0]; if (perspB) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; const src = C.length ? C : Object.values(L).filter(Boolean).map((v) => [v.x, v.y]); for (const q of src) { const r = rot0(q); if (r[0] < x0) x0 = r[0]; if (r[0] > x1) x1 = r[0]; if (r[1] < y0) y0 = r[1]; if (r[1] > y1) y1 = r[1] } po = [(x0 + x1) / 2, (y0 + y1) / 2] }
  const rot = perspB ? (p) => { const r = rot0(p), s = 1 / (1 - perspB * (r[1] - po[1])); return [po[0] + (r[0] - po[0]) * s, po[1] + (r[1] - po[1]) * s] } : rot0
  const P = Object.fromEntries(Object.entries(L).filter(([, v]) => v).map(([k, v]) => [k, rot([v.x, v.y])]))
  const Cr = C.map(rot), n = Cr.length
  const near = (p) => { let bi = 0, bd = 1e18; for (let i = 0; i < n; i++) { const d = (Cr[i][0] - p[0]) ** 2 + (Cr[i][1] - p[1]) ** 2; if (d < bd) { bd = d; bi = i } } return bi }
  const hpsY = (P.hpsL[1] + P.hpsR[1]) / 2, cxm = (P.hpsL[0] + P.hpsR[0] + P.axL[0] + P.axR[0] + P.hemL[0] + P.hemR[0]) / 6
  // 밑단 가운데 y: 밑단 구간 윤곽에서 중심선에 가장 가까운 점
  const iR = near(P.hemR), iL = near(P.hemL), e = iL > iR ? iL : iL + n
  let hemC = null; for (let i = iR; i <= e; i++) { const q = Cr[i % n]; if (!hemC || Math.abs(q[0] - cxm) < Math.abs(hemC[0] - cxm)) hemC = q }
  const lengthPx = hemC[1] - hpsY
  const k = lengthMm ? lengthMm / lengthPx : 1
  const d = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) * k
  const perp = (p, s, t) => Math.abs(cross(s, t, p)) / (Math.hypot(t[0] - s[0], t[1] - s[1]) || 1) * k
  const avg = (x, y) => (x + y) / 2
  const pom = {
    length: lengthPx * k,
    chestHalf: Math.abs(P.axR[0] - P.axL[0]) * k,
    shoulder: Math.abs(P.shR[0] - P.shL[0]) * k,
    armholeDepth: (avg(P.axL[1], P.axR[1]) - hpsY) * k,
    hemHalf: Math.abs(P.hemR[0] - P.hemL[0]) * k,
    neckWidth: Math.abs(P.hpsR[0] - P.hpsL[0]) * k,
    backNeckDrop: P.neckBack ? (P.neckBack[1] - hpsY) * k : null,
    frontNeckDepth: P.neckFront ? (P.neckFront[1] - hpsY) * k : null,
    sleeveLength: avg(d(P.shR, P.cuffTopR), d(P.shL, P.cuffTopL)),
    // 뒷중심(목옆점 높이) → 소매단 위: 어깨끝이 흐린 긴소매 셔츠에서 소매길이를 대신 맞추는 치수(어깨끝 점과 무관)
    cbToCuff: avg(d([cxm, hpsY], P.cuffTopR), d([cxm, hpsY], P.cuffTopL)), cbCuffAngleDeg: avg((Math.atan2(P.cuffTopR[1] - hpsY, P.cuffTopR[0] - cxm) * 180) / Math.PI, (Math.atan2(P.cuffTopL[1] - hpsY, cxm - P.cuffTopL[0]) * 180) / Math.PI),
    sleeveOpeningHalf: avg(d(P.cuffTopR, P.cuffBotR), d(P.cuffTopL, P.cuffBotL)),
    bicepsHalf: avg(perp(P.axR, P.shR, P.cuffTopR), perp(P.axL, P.shL, P.cuffTopL)),
    shoulderDrop: (avg(P.shL[1], P.shR[1]) - hpsY) * k,
    shoulderSlopeDeg: avg((Math.atan2(P.shR[1] - P.hpsR[1], P.shR[0] - P.hpsR[0]) * 180) / Math.PI, (Math.atan2(P.shL[1] - P.hpsL[1], P.hpsL[0] - P.shL[0]) * 180) / Math.PI),
    sleeveAngleDeg: avg((Math.atan2(P.cuffTopR[1] - P.shR[1], P.cuffTopR[0] - P.shR[0]) * 180) / Math.PI, (Math.atan2(P.cuffTopL[1] - P.shL[1], P.shL[0] - P.cuffTopL[0]) * 180) / Math.PI),
  }
  // 옆선: 겨드랑이 → 밑단 끝, 좌우 반폭 평균(중심선 기준)
  const prof = (ia, ib) => { const [s, t] = ib > ia ? [ia, ib] : [ia, ib + n], out = []; for (let i = s; i <= t; i++) out.push(Cr[i % n]); return out }
  const tR = sideTop ? rot(sideTop.R) : P.axR, tL = sideTop ? rot(sideTop.L) : P.axL // PC3: 겨드랑이를 옷 안쪽 선에서 추정했으면 옆선은 소매가 갈라지는 곳부터 읽는다
  const pr = prof(near(tR), iR), pl = prof(iL, near(tL)).reverse()
  const xAt = (arr, y) => { for (let i = 1; i < arr.length; i++) { const p = arr[i - 1], q = arr[i]; if ((p[1] - y) * (q[1] - y) <= 0 && p[1] !== q[1]) return p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0]) } return null }
  const yTop = Math.max(tR[1], tL[1]), yBot = Math.min(P.hemR[1], P.hemL[1]), side = []
  for (let s = 0; s <= 20; s++) { const y = yTop + (s / 20) * (yBot - yTop), xr = xAt(pr, y), xl = xAt(pl, y); if (xr != null && xl != null) side.push([s / 20, ((xr - xl) / 2) * k, (y - hpsY) * k]) }
  if (P.waistL && P.waistR) { pom.waistHalf = Math.abs(P.waistR[0] - P.waistL[0]) * k; pom.waistPos = (avg(P.waistL[1], P.waistR[1]) - hpsY) * k }
  // 밑단 곡선: 밑단 끝을 잇는 선에서 가운데가 내려온(+) · 올라간(−) 양
  const hemCurveMm = (hemC[1] - avg(P.hemL[1], P.hemR[1])) * k
  const flags = {}
  const low = (keys, names) => { const cs = names.map((nm) => L[nm]?.conf), c = cs.includes('low') ? 'low' : cs.includes('est') ? 'est' : cs.includes('mid') ? 'mid' : null; if (c) for (const kk of keys) flags[kk] = c } // est(PC3) = 옷 안쪽 선에서 추정한 점: 반영하되 [추정]으로 표시
  low(['chestHalf', 'armholeDepth', 'bicepsHalf'], ['axL', 'axR']); low(['sleeveLength', 'sleeveOpeningHalf', 'cbToCuff'], ['cuffTopL', 'cuffTopR', 'cuffBotL', 'cuffBotR'])
  { const c = flags.bicepsHalf, c2 = flags.sleeveLength; low(['shoulder', 'sleeveLength', 'shoulderSlopeDeg', 'shoulderDrop', 'bicepsHalf'], ['shL', 'shR']); if (c === 'low') flags.bicepsHalf = 'low'; if (c2 === 'low') flags.sleeveLength = 'low' }
  if (L.hemL?.conf === 'low' || L.hemR?.conf === 'low') flags.hemHalf = 'low' // P1 12/14: 밑단 끝을 믿지 못하면(좌우 옆선이 크게 다름) 밑단단면도 자동 반영하지 않는다
  low(['length'], ['hpsL', 'hpsR']); low(['frontNeckDepth'], ['neckFront']); low(['neckWidth', 'backNeckDrop'], ['hpsL', 'hpsR', 'neckBack']); low(['waistHalf', 'waistPos'], ['waistL', 'waistR'])
  // P5 12/14 넥 너비 흔들림: 목옆점을 문턱 2.5px로 다시 찾은 자리(findLandmarks alt)와 넥 너비 차가 3σ(NECK_SHAKE)를 넘으면 자동 반영하지 않는다(확인 필요).
  //   점을 직접 옮기면(conf 'user') 검사하지 않는다. 차이는 불확실도(±)에도 더한다
  let shake = null
  if (L.hpsL?.alt && L.hpsR?.alt && L.hpsL.conf !== 'user' && L.hpsR.conf !== 'user') { const aL = rot(L.hpsL.alt), aR = rot(L.hpsR.alt); shake = { neckWidth: Math.abs(pom.neckWidth - Math.abs(aR[0] - aL[0]) * k) }
    if (shake.neckWidth > NECK_SHAKE.k * NECK_SHAKE.sigMm && flags.neckWidth !== 'low') { flags.neckWidth = 'low'; shake.low = ['neckWidth'] } }
  // N3 12/15 어깨너비 그럴듯함: 어깨끝을 잘못 잡으면(걸린 긴소매 셔츠에서 소매 위로 잡음) 어깨너비가 가슴단면보다 훨씬 넓게 읽히고, 그 값이 패턴에 들어가 어깨 60cm · 소매 47cm가 됐다.
  //   평평한 옷의 어깨너비 ÷ 가슴단면은 0.8~1.1(드롭 숄더 포함, 예시 · 정답 세트 77장 중 확인 필요가 아닌 사진 최대 1.08) + 읽기 3σ(약 5%) → 1.15를 넘으면 어깨끝 점에 매인 치수를 확인 필요로 내린다(자동 반영 안 함).
  //   두 어깨끝을 직접 옮겼으면(conf user) 검사하지 않는다. 겨드랑이를 못 믿거나(low) 입힌 사진이면 비율이 의미 없어 건너뛴다
  let implaus = null
  if (!worn && flags.chestHalf !== 'low' && flags.shoulder !== 'low' && !(L.shL?.conf === 'user' && L.shR?.conf === 'user') && pom.chestHalf > 0) {
    const r = pom.shoulder / pom.chestHalf
    if (r > SHOULDER_RATIO_MAX) { implaus = { shoulderRatio: +r.toFixed(3), low: ['shoulder', 'sleeveLength', 'shoulderSlopeDeg', 'shoulderDrop', 'bicepsHalf'] }; for (const kk of implaus.low) flags[kk] = 'low' } }
  if (detail?.cuff) { pom.cuffHeight = detail.cuff.heightPx * k; flags.cuffHeight = 'est' }
  if (worn && flags.shoulderSlopeDeg === 'est') flags.shoulderSlopeDeg = 'worn' // 입힌 사진의 어깨 경사는 옷이 아니라 몸(마네킹)의 경사다 → 추정해도 반영하지 않는다
  if (detail?.collar) { pom.collarPoint = detail.collar.pointPx * k; flags.collarPoint = worn ? 'ref' : 'est' } // 입힌 사진의 깃은 목을 감싸 서 있어 길이가 다르게 보인다 → 참고만(ref)
  if (worn) for (const kk of ['chestHalf', 'waistHalf', 'hemHalf', 'bicepsHalf', 'sleeveOpeningHalf', 'shoulder']) if (pom[kk] != null) flags[kk] = 'worn' // PC2: 입힌 사진의 폭 = 몸통 너비(반둘레 아님) → 반영 안 함
  const ratio = Object.fromEntries(Object.entries(pom).filter(([kk, v]) => v != null && !/Deg$/.test(kk)).map(([kk, v]) => [kk, v / pom.length]))
  // frame: 옷 좌표(mm, 목옆점 높이 y=0 · 중심선 x=0) → 사진 픽셀. 패턴 윤곽을 사진 위에 겹칠 때 쓴다
  // P1 12/14 치수별 불확실도(mm): 바닥 오차 ⊕ 원근 몫. 원근 몫 = 값 × (그 치수가 놓인 높이 − 총장 가운데 높이) × sin(3°) ÷ 찍은 거리 — 손으로 든 폰의 숙임을 3°(1σ)로 본다.
  //   찍은 거리(px) ≈ 초점거리(px) = 사진 긴 변 × 26 ÷ 36(폰 기본 렌즈). 사진 크기를 모르면 옷 기장의 1.3배로 본다. 세로 길이는 축척이 두 번 걸려 2배, 비스듬한 소매는 1.5배
  let unc = null
  if (lengthMm) { const fpx = size ? (Math.max(size.w, size.h) * 26) / 36 : 1.3 * lengthPx, ap = Math.sin((3 * Math.PI) / 180) / fpx, yc = hpsY + lengthPx / 2, ym = (...ks) => ks.reduce((s2, kk) => s2 + P[kk][1], 0) / ks.length
    const at = { chestHalf: [ym('axL', 'axR'), 1], hemHalf: [ym('hemL', 'hemR'), 1], shoulder: [ym('shL', 'shR'), 1], neckWidth: [hpsY, 1], armholeDepth: [(hpsY + ym('axL', 'axR')) / 2, 2], sleeveLength: [ym('shL', 'shR', 'cuffTopL', 'cuffTopR'), 1.5], cbToCuff: [(hpsY + ym('cuffTopL', 'cuffTopR')) / 2, 1],
      sleeveOpeningHalf: [ym('cuffTopL', 'cuffTopR', 'cuffBotL', 'cuffBotR'), 1.5], bicepsHalf: [ym('axL', 'axR', 'shL', 'shR'), 1.5], ...(pom.waistHalf != null ? { waistHalf: [ym('waistL', 'waistR'), 1] } : {}), ...(pom.frontNeckDepth != null ? { frontNeckDepth: [hpsY, 2] } : {}) }
    unc = {}; for (const [kk, [y, mlt]] of Object.entries(at)) if (pom[kk] != null) unc[kk] = Math.hypot(BASE_UNC[kk] ?? 4, Math.abs(pom[kk]) * mlt * Math.abs(y - yc) * ap, shake?.[kk] ?? 0) }
  return { mmPerPx: lengthMm ? k : null, pom, ratio, side, hemCurveMm, tiltDeg, flags, unc, shake, implaus, frame: { ca, sa, ox: cxm, oy: hpsY, k, ...(perspB ? { pb: perspB, pox: po[0], poy: po[1] } : {}) } }
}
/** 옷 좌표(mm) → 사진 픽셀(measure가 돌려준 frame) */
export function toPhoto(frame, [x, y]) {
  let u = frame.ox + x / frame.k, v = frame.oy + y / frame.k
  if (frame.pb) { const s = 1 / (1 + frame.pb * (v - frame.poy)); u = frame.pox + (u - frame.pox) * s; v = frame.poy + (v - frame.poy) * s } // P1: 원근 보정을 되돌려 사진 자리로
  return [u * frame.ca - v * frame.sa, u * frame.sa + v * frame.ca]
}

/** 한 번에: 사진 → 분리 → 윤곽 → 기준점. measure는 따로(숫자 하나를 받은 뒤 · 점을 옮긴 뒤 다시) */
export function analyze(img, opts = {}) {
  const seg = segment(img, opts)
  if (!seg.ok) return { ok: false, error: seg.error, warnings: seg.warnings, stage: 'segment', noObject: !!seg.noObject }
  let C = traceContour(seg.mask, seg.w, seg.h)
  const lm = findLandmarks(C, { lum: seg.lum, w: seg.w, h: seg.h, item: opts.item, view: opts.view, mask: seg.mask, texture: !!seg.texture })
  if (!lm.ok) return { ok: false, error: lm.error, warnings: [...seg.warnings, ...(lm.warnings || [])], contour: C, stage: 'landmarks' }
  // [채택 안 함 · 시험용 옵션 edge: true] 정답 56장 A/B에서 가슴단면은 좋아졌지만(그림자 사진 1.5 → 1.1cm) 넥 너비 · 어깨가 나빠져 분리 · 기준점 몫 평균이 3.40 → 3.41mm로 그대로였다(좋아짐 44 · 나빠짐 47). 기본은 끈다.
  // P1 12/14 가장자리 다듬기: 기준점은 문턱 윤곽에서 예전 그대로 찾고(모서리 판정이 흔들리지 않게), 찾은 뒤에 윤곽과 기준점을 함께 옮긴다.
  //   모서리 점은 양쪽 변이 각각 옮겨진 만큼(법선 이동량 δ1 · δ2)을 풀어 옮긴다: d·n1 = δ1, d·n2 = δ2
  let edgeFix = null
  if (opts.edge === true && !seg.texture && !seg.lowContrast && C.length >= 60) { const rf = refineEdges(C, seg.col, seg.mask, seg.w, seg.h, Math.max(4, Math.round(Math.min(seg.w, seg.h) / 150)))
    if (rf) { const n = C.length, sC = Math.max(3, Math.round(0.012 * (lm.bbox.y1 - lm.bbox.y0))), avg = (i0, i1) => { let d = 0, nx = 0, ny = 0, c = 0; for (let i = i0; i <= i1; i++) { const k = ((i % n) + n) % n; d += rf.disp[k]; nx += rf.normals[k][0]; ny += rf.normals[k][1]; c++ } const l = Math.hypot(nx, ny) || 1; return { d: d / c, n: [nx / l, ny / l] } }
      let moved = 0, sum = 0
      for (const v of Object.values(lm.landmarks)) { if (v.idx == null || Math.hypot(v.x - C[v.idx][0], v.y - C[v.idx][1]) > 3 * sC) continue
        const A = avg(v.idx - 4 * sC, v.idx - sC), B = avg(v.idx + sC, v.idx + 4 * sC), den = A.n[0] * B.n[1] - A.n[1] * B.n[0]; let dx, dy
        if (Math.abs(den) > 0.3) { dx = (A.d * B.n[1] - B.d * A.n[1]) / den; dy = (A.n[0] * B.d - B.n[0] * A.d) / den } else { const k = rf.disp[v.idx]; dx = k * rf.normals[v.idx][0]; dy = k * rf.normals[v.idx][1] }
        const l = Math.hypot(dx, dy), cap = Math.max(4, Math.round(Math.min(seg.w, seg.h) / 150)) * 1.5; if (l > cap) { dx *= cap / l; dy *= cap / l }
        v.x += dx; v.y += dy; moved++; sum += Math.hypot(dx, dy) }
      if (lm.sideTop) for (const k of ['R', 'L']) { let bi = 0, bd = 1e18; for (let i = 0; i < n; i++) { const d2 = (C[i][0] - lm.sideTop[k][0]) ** 2 + (C[i][1] - lm.sideTop[k][1]) ** 2; if (d2 < bd) { bd = d2; bi = i } } if (bd < 9 * sC * sC) lm.sideTop[k] = [lm.sideTop[k][0] + rf.disp[bi] * rf.normals[bi][0], lm.sideTop[k][1] + rf.disp[bi] * rf.normals[bi][1]] }
      C = rf.contour; edgeFix = { points: moved, meanPx: moved ? +(sum / moved).toFixed(2) : 0 } } }
  if (opts.mode === 'hung') lm.warnings.push({ id: 'hung', text: '걸어 놓은 옷은 천이 늘어져 폭이 실제보다 좁게 나와요. 폭 치수는 펼친 사진보다 덜 정확해요.' })
  return { ok: true, contour: C, landmarks: lm.landmarks, tiltDeg: lm.tiltDeg, warnings: [...seg.warnings, ...lm.warnings], contrast: seg.contrast, areaFrac: seg.areaFrac, size: { w: seg.w, h: seg.h }, pose: lm.pose, hemRound: lm.hemRound, worn: lm.worn, texture: !!seg.texture,
    boundary: lm.boundary, estimated: lm.estimated, sideTop: lm.sideTop, edgeFix, lowContrast: !!seg.lowContrast, printFix: seg.printFix || null,
    detail: opts.item === 'shirt' && (opts.view || 'front') === 'front' ? detectDetails(seg.lum, seg.mask, seg.w, seg.h, lm.landmarks, lm.bbox, !!seg.texture) : null }
}

// ---------- 6. 셔츠 디테일(PC3): 깃 끝 길이 · 깃 끝 모양 · 커프 높이 ----------
/**
 * 깃: 앞 중심의 꼭짓점 V에서 좌우 깃 끝으로 내려가는 두 변(깃 앞 끝선)과 깃 끝에서 목옆으로 올라가는 두 변(깃 바깥선)을 좌우 대칭인 'W' 모양으로 놓고, 네 변 위의 경계 증거가 가장 큰 자리를 찾는다(격자 탐색).
 *   증거 = 변의 양쪽 면 평균 밝기 차(배색 깃 · 그림자) 또는 변 위 가는 선(같은 천 깃의 끝선 그림자). 옷 안쪽 무작위 자리의 값으로 표준화.
 * 커프: 소매 끝에서 소매 축을 따라 올라가며 소매를 가로지르는 선(커프 솔기)을 찾는다 — 밝기 선 · 단차, 줄무늬는 줄 방향이 바뀌는 곳(커프는 줄이 가로로 눕는다).
 * 못 찾으면 null(꾸미지 않음). 단위는 픽셀, mm 환산은 measure()가 한다.
 */
function detectDetails(lum, mask, w, h, L, bbox, texture) {
  const out = { collar: null, cuff: null }, Hh = bbox.y1 - bbox.y0
  try { out.cuff = cuffSeam(lum, mask, w, h, L, Hh) } catch { /* 못 읽으면 건너뜀 */ }
  try { out.collar = collarTips(lum, mask, w, h, L, bbox, texture) } catch { /* 못 읽으면 건너뜀 */ }
  return out.collar || out.cuff ? out : null
}
function cuffSeam(lum, mask, w, h, L, Hh) {
  const len = (L.hemL.y + L.hemR.y) / 2 - (L.hpsL.y + L.hpsR.y) / 2, tMin = Math.round(0.035 * len), tMax = Math.round(0.15 * len), res = []
  const px = (x, y) => { const xi = Math.round(x), yi = Math.round(y); return xi < 1 || yi < 1 || xi >= w - 1 || yi >= h - 1 || !mask[yi * w + xi] ? null : lum[yi * w + xi] }
  for (const [tk, bk, sk] of [['cuffTopR', 'cuffBotR', 'shR'], ['cuffTopL', 'cuffBotL', 'shL']]) {
    const T = L[tk], B = L[bk], S = L[sk]; if (T.conf === 'low' || B.conf === 'low') continue
    const vx = B.x - T.x, vy = B.y - T.y, cw = Math.hypot(vx, vy); if (cw < 10) continue
    const nx = vx / cw, ny = vy / cw; let ux = -ny, uy = nx; if (ux * (S.x - T.x) + uy * (S.y - T.y) < 0) { ux = -ux; uy = -uy }
    const m = [], an = []
    for (let t = 0; t <= tMax + 8; t++) { let a = 0, c = 0, gu = 0, gv = 0, cg = 0
      for (let q = 0.22 * cw; q <= 0.78 * cw; q += 1) { const x = T.x + q * nx + t * ux, y = T.y + q * ny + t * uy, v0 = px(x, y); if (v0 == null) continue; a += v0; c++
        const u1 = px(x + 2 * ux, y + 2 * uy), u0 = px(x - 2 * ux, y - 2 * uy), v1 = px(x + 2 * nx, y + 2 * ny), v2 = px(x - 2 * nx, y - 2 * ny); if (u1 != null && u0 != null && v1 != null && v2 != null) { gu += Math.abs(u1 - u0); gv += Math.abs(v1 - v2); cg++ } }
      m.push(c > 0.3 * cw ? a / c : null); an.push(cg > 0.2 * cw ? (gu - gv) / (gu + gv + 3 * cg) : null) }
    const avg = (arr, i0, i1) => { let a = 0, c = 0; for (let i = i0; i <= i1; i++) if (arr[i] != null) { a += arr[i]; c++ } return c ? a / c : null }
    const eS = [], eL = [], eA = []
    for (let t = 5; t <= tMax; t++) { const lo = avg(m, t - 5, t - 2), hi = avg(m, t + 2, t + 5), c0 = avg(m, t - 1, t + 1), a0 = avg(an, t - 6, t - 2), a1 = avg(an, t + 2, t + 6)
      eS.push(lo != null && hi != null ? Math.abs(hi - lo) : 0); eL.push(lo != null && hi != null && c0 != null ? Math.min(Math.abs(c0 - lo), Math.abs(c0 - hi)) : 0); eA.push(a0 != null && a1 != null ? Math.abs(a1 - a0) : 0) }
    const [s1, d1] = medMad(eS), [s2, d2] = medMad(eL); let best = null
    for (let t = Math.max(5, tMin); t <= tMax; t++) { const k = t - 5, zA = eA[k] >= 0.5 ? 6 + eA[k] : 0, z = Math.max(zA, (eS[k] - s1) / (1.4826 * d1 + 1), (eL[k] - s2) / (1.4826 * d2 + 1)); if (!best || z > best.z) best = { t, z, byStripe: zA > 0 && zA >= z } }
    if (best && best.z >= 4.5) res.push({ ...best, line: [[T.x + best.t * ux, T.y + best.t * uy], [B.x + best.t * ux, B.y + best.t * uy]] })
  }
  if (res.length < 2 || Math.abs(res[0].t - res[1].t) > 0.18 * Math.max(res[0].t, res[1].t) + 2) return null // 좌우 소매에서 같은 높이로 읽힐 때만
  return { heightPx: (res[0].t + res[1].t) / 2, z: +Math.min(res[0].z, res[1].z).toFixed(1), lines: res.map((r) => r.line), byStripe: res.every((r) => r.byStripe) }
}
function collarTips(lum, mask, w, h, L, bbox, texture) {
  const Hh = bbox.y1 - bbox.y0, cx = (L.hpsL.x + L.hpsR.x) / 2, ns = Math.abs(L.hpsR.x - L.hpsL.x), hy = (L.hpsL.y + L.hpsR.y) / 2; if (ns < 24) return null
  const rho = Math.max(2, Math.round((texture ? 0.011 : 0.006) * Hh)), del = rho + 2, I = integral(lum, w, h), IM = integral(mask, w, h), bs = (2 * rho + 1) ** 2
  const mean = (x, y) => { const xi = Math.round(x), yi = Math.round(y); if (xi - rho < 0 || yi - rho < 0 || xi + rho >= w || yi + rho >= h) return null; if (boxSum(IM, w, xi - rho, yi - rho, xi + rho, yi + rho) < 0.9 * bs) return null; return boxSum(I, w, xi - rho, yi - rho, xi + rho, yi + rho) / bs }
  const fine = (x, y) => { const xi = Math.round(x), yi = Math.round(y); return xi < 1 || yi < 1 || xi >= w - 1 || yi >= h - 1 ? null : boxSum(I, w, xi - 1, yi - 1, xi + 1, yi + 1) / 9 }
  const raw = (x, y, nx, ny) => { const a = mean(x + nx * del, y + ny * del), b = mean(x - nx * del, y - ny * del), c = fine(x, y); if (a == null || b == null || c == null) return null; return [Math.abs(a - b), texture ? 0 : Math.min(Math.abs(c - a), Math.abs(c - b))] }
  // 표준화 기준: 깃 아래 몸판(가슴)의 무작위 자리
  const sS = [], sL = []; for (let k = 0; k < 400; k++) { const x = cx + (((k * 37) % 100) / 100 - 0.5) * 1.6 * ns, y = hy + (0.2 + (((k * 53) % 100) / 100) * 1.4) * ns, th = (k * 29 % 180) * Math.PI / 180, r = raw(x, y, Math.cos(th), Math.sin(th)); if (r) { sS.push(r[0]); sL.push(r[1]) } }
  if (sS.length < 60) return null
  const [m1, d1] = medMad(sS), [m2, d2] = medMad(sL), z = (r) => Math.min(6, Math.max(0, (r[0] - m1) / (1.4826 * d1 + 1.5), (r[1] - m2) / (1.4826 * d2 + 1.5)))
  const seg = (ax, ay, bx, by, keep) => { const l = Math.hypot(bx - ax, by - ay), nx = -(by - ay) / l, ny = (bx - ax) / l, st = Math.max(2, l / 12); let sum = 0, c = 0; const zs = []
    for (let t = st / 2; t < l; t += st) { const r = raw(ax + (bx - ax) * t / l, ay + (by - ay) * t / l, nx, ny), v = r ? z(r) : 0; sum += v; c++; if (keep) zs.push([t, v]) }
    return keep ? { mean: c ? sum / c : 0, zs, l } : [c ? sum / c : 0, (sum - 3.5 * c) * st] }
  const y0 = Math.max(bbox.y0 + rho, hy - 0.25 * ns), score = (yv, dx, dy) => { const f1 = seg(cx, yv, cx + dx, yv + dy), f2 = seg(cx, yv, cx - dx, yv + dy), o1 = seg(cx + dx, yv + dy, L.hpsR.x, L.hpsR.y), o2 = seg(cx - dx, yv + dy, L.hpsL.x, L.hpsL.y)
    // 점수 = 변 위에서 (증거 − 3.5)를 길이로 더한 값: 증거가 이어지는 데까지 길게 뻗은 변이 이긴다(짧게 잘라 평균만 높인 자리가 이기지 않게). 좌우 중 약한 쪽으로 센다
    return { f: Math.min(f1[0], f2[0]), o: Math.min(o1[0], o2[0]), s: (2 * Math.min(f1[1], f2[1]) + Math.min(o1[1], o2[1])) / ns } }
  let best = null; const st = Math.max(3, Math.round(ns / 40))
  for (let yv = y0; yv <= hy + 0.6 * ns; yv += st) for (let dx = 0.12 * ns; dx <= 0.75 * ns; dx += st) for (let dy = 0.15 * ns; dy <= 1.1 * ns; dy += st) { const r = score(yv, dx, dy); if (!best || r.s > best.s) best = { ...r, yv, dx, dy } }
  if (!best) return null
  for (let it = 0; it < 2; it++) { const b0 = best; for (let a = -st; a <= st; a++) for (let b = -st; b <= st; b++) for (let c = -st; c <= st; c++) { const r = score(b0.yv + a, b0.dx + b, b0.dy + c); if (r.s > best.s) best = { ...r, yv: b0.yv + a, dx: b0.dx + b, dy: b0.dy + c } } }
  if (best.f < 3 || best.o < 1.8) return null
  // 깃 끝 모양: 끝에서 두 변을 따라 증거가 비는 길이(둥근 끝은 모서리 근처에 선이 없다)
  const miss = (sg) => { const t = seg(cx + sg * best.dx, best.yv + best.dy, cx, best.yv, true), o = seg(cx + sg * best.dx, best.yv + best.dy, sg > 0 ? L.hpsR.x : L.hpsL.x, sg > 0 ? L.hpsR.y : L.hpsL.y, true), gap = (q) => { let g = 0; for (const [tt, v] of q.zs) { if (v >= 1.5) break; g = tt } return g }; return Math.min(gap(t), gap(o)) }
  const pointPx = Math.hypot(best.dx, best.dy)
  return { apex: [cx, best.yv], tipR: [cx + best.dx, best.yv + best.dy], tipL: [cx - best.dx, best.yv + best.dy], pointPx, roundPx: Math.min(miss(1), miss(-1)), zFront: +best.f.toFixed(1), zOuter: +best.o.toFixed(1), halfSpreadDeg: +(Math.atan2(best.dx, best.dy) * 180 / Math.PI).toFixed(0) }
}

/** PC3: 윤곽을 자동으로 못 찾았을 때(옷이 배경과 구분 안 됨) 사용자가 직접 찍는 기준점의 처음 자리. 전부 '확인 필요(low)' — 옮기거나 확인한 점만 치수에 쓴다 */
export function manualLandmarks(w, h, item = 'tshirt', view = 'front') {
  const sh = item === 'shirt', P = (fx, fy) => ({ x: w * (0.5 + fx), y: h * fy, conf: 'low' }), L = {}
  for (const [sg, s] of [[1, 'R'], [-1, 'L']]) { L['hps' + s] = P(sg * 0.07, 0.16); L['sh' + s] = P(sg * 0.24, 0.2); L['cuffTop' + s] = sh ? P(sg * 0.41, 0.62) : P(sg * 0.4, 0.34); L['cuffBot' + s] = sh ? P(sg * 0.35, 0.66) : P(sg * 0.34, 0.42); L['ax' + s] = P(sg * 0.25, 0.42); L['hem' + s] = P(sg * 0.24, 0.86) }
  L.neckBack = P(0, 0.17); if (!sh && view === 'front') L.neckFront = P(0, 0.25)
  return L
}
/** 기준점을 차례로 이은 윤곽(직접 찍기 길에서 measure에 넘긴다) */
export function contourFromLandmarks(L) {
  const order = ['neckBack', 'hpsR', 'shR', 'cuffTopR', 'cuffBotR', 'axR', 'waistR', 'hemR', 'hemL', 'waistL', 'axL', 'cuffBotL', 'cuffTopL', 'shL', 'hpsL'].filter((k) => L[k]).map((k) => [L[k].x, L[k].y]), C = []
  for (let i = 0; i < order.length; i++) { const a = order[i], b = order[(i + 1) % order.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nn = Math.max(1, Math.round(l / 2)); for (let k = 0; k < nn; k++) C.push([a[0] + ((b[0] - a[0]) * k) / nn, a[1] + ((b[1] - a[1]) * k) / nn]) }
  return C
}
