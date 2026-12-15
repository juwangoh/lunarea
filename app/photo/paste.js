// P4 12/14 붙여넣기 중심(상세페이지 이미지): 사진을 cv.js에 넘기기 전에 다듬고, 앞 · 뒤를 가른다. 순수 계산(브라우저 · Node 공용, 네트워크 없음).
// ① prepPdp: 넓은 여백 잘라 내기 · 옷과 떨어진 작은 글자(워터마크)를 배경색으로 지우기 ② splitCollage: 한 장에 앞 + 뒤가 나란히 있는 이미지 나누기
// ③ viewCues · decideViews: 앞(앞목 선 · 앞단 단추) / 뒤 판단, 애매하면 sure = false(화면에 '앞뒤 바꾸기'를 띄운다) ④ ghostNeck: 고스트 마네킹(목 안쪽이 보이는 입체 사진) 표시
// 입력 img = { width, height, data: RGBA }. 결과 이미지도 같은 꼴. 모르는 것은 꾸미지 않고 null · sure:false로 돌려준다.

const lumOf = (d, j) => 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2]
const median = (a) => { if (!a.length) return 0; const s = Float64Array.from(a).sort(); return s[s.length >> 1] }

/** 배경색 = 가장자리 띠(폭 2%)의 중앙값, 퍼짐 = 중앙값에서 떨어진 정도의 중앙값 */
export function bgStats(img) {
  const { width: w, height: h, data } = img, bw = Math.max(2, Math.round(Math.min(w, h) * 0.02)), st = Math.max(1, Math.round(Math.max(w, h) / 400)), R = [], G = [], B = []
  for (let y = 0; y < h; y += st) for (let x = 0; x < w; x += st) if (x < bw || y < bw || x >= w - bw || y >= h - bw) { const j = (y * w + x) * 4; R.push(data[j]); G.push(data[j + 1]); B.push(data[j + 2]) }
  const c = [median(R), median(G), median(B)], dev = R.map((_, i) => Math.hypot(R[i] - c[0], G[i] - c[1], B[i] - c[2]))
  return { color: c, mad: median(dev), lum: 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] }
}

/** 낮은 해상도 전경 표(배경색에서 먼 칸). step = 원본 화소 몇 개를 한 칸으로 볼지 */
export function coarseMask(img, bg = bgStats(img), maxSide = 320) {
  const { width: w, height: h, data } = img, step = Math.max(1, Math.ceil(Math.max(w, h) / maxSide)), W = Math.ceil(w / step), H = Math.ceil(h / step), m = new Uint8Array(W * H)
  const T = Math.max(22, 4 * bg.mad + 10), [r0, g0, b0] = bg.color
  for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) { let hit = 0, n = 0
    for (let y = Y * step; y < Math.min(h, (Y + 1) * step); y += Math.max(1, step >> 1)) for (let x = X * step; x < Math.min(w, (X + 1) * step); x += Math.max(1, step >> 1)) { const j = (y * w + x) * 4; n++; if (Math.hypot(data[j] - r0, data[j + 1] - g0, data[j + 2] - b0) > T) hit++ }
    m[Y * W + X] = hit * 3 >= n ? 1 : 0 }
  return { m, W, H, step, T }
}

/** 이어진 덩어리(8방향). @returns { lab: Int32Array, parts:[{ id, area, x0, y0, x1, y1 }] } (넓은 것부터) */
export function components(m, W, H) {
  const lab = new Int32Array(W * H).fill(-1), parts = [], q = new Int32Array(W * H)
  for (let s = 0; s < W * H; s++) { if (!m[s] || lab[s] >= 0) continue
    const id = parts.length, p = { id, area: 0, x0: W, y0: H, x1: -1, y1: -1 }; let qh = 0, qt = 0; q[qt++] = s; lab[s] = id
    while (qh < qt) { const i = q[qh++], x = i % W, y = (i / W) | 0; p.area++; if (x < p.x0) p.x0 = x; if (x > p.x1) p.x1 = x; if (y < p.y0) p.y0 = y; if (y > p.y1) p.y1 = y
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const xx = x + dx, yy = y + dy; if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue; const k = yy * W + xx; if (m[k] && lab[k] < 0) { lab[k] = id; q[qt++] = k } } }
    parts.push(p) }
  return { lab, parts: parts.sort((a, b) => b.area - a.area) }
}

export function cropImg(img, x, y, w, h) {
  x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y)); w = Math.min(img.width - x, Math.round(w)); h = Math.min(img.height - y, Math.round(h))
  const out = new Uint8ClampedArray(w * h * 4)
  for (let r = 0; r < h; r++) out.set(img.data.subarray(((y + r) * img.width + x) * 4, ((y + r) * img.width + x + w) * 4), r * w * 4)
  return { width: w, height: h, data: out }
}

/**
 * 상세페이지 이미지 다듬기. 옷이 아닌 작은 덩어리(글자 · 워터마크 · 로고, 옷 넓이의 3% 미만이고 옷 테두리에서 떨어진 것)는 배경색으로 칠하고,
 * 옷이 이미지 긴 변의 62%보다 작게 들어 있으면 옷 둘레 + 여백 9%만 남기고 잘라 낸다(해상도를 옷에 쓴다). 둘 다 해당 없으면 원본 그대로(같은 객체).
 * @returns { img, crop:{x,y,w,h}|null, cleaned:지운 덩어리 수, bg }
 */
export function prepPdp(img, opts = {}) {
  const bg = bgStats(img), cm = coarseMask(img, bg), { m, W, H, step } = cm, { lab, parts } = components(m, W, H)
  if (!parts.length || parts[0].area < 0.03 * W * H) return { img, crop: null, cleaned: 0, bg } // 옷이라 할 만한 덩어리가 없으면(배경과 구분 안 되는 사진) 손대지 않는다 — cv.js가 '직접 찍기'로 보낸다
  const main = parts[0], keep = parts.filter((p) => p.area >= 0.08 * main.area), keepIds = new Set(keep.map((p) => p.id))
  let x0 = W, y0 = H, x1 = -1, y1 = -1; for (const p of keep) { x0 = Math.min(x0, p.x0); y0 = Math.min(y0, p.y0); x1 = Math.max(x1, p.x1); y1 = Math.max(y1, p.y1) }
  const near = (p) => p.x1 >= x0 - 2 && p.x0 <= x1 + 2 && p.y1 >= y0 - 2 && p.y0 <= y1 + 2 && parts.some((q) => keepIds.has(q.id) && p.x1 >= q.x0 - 1 && p.x0 <= q.x1 + 1 && p.y1 >= q.y0 - 1 && p.y0 <= q.y1 + 1)
  const junk = opts.clean === false ? [] : parts.filter((p) => !keepIds.has(p.id) && p.area < 0.03 * main.area && !near(p))
  let out = img
  if (junk.length) { // 배경색으로 칠한다(한 칸 둘레까지)
    const d = new Uint8ClampedArray(img.data), ids = new Set(junk.map((p) => p.id)), [r, g, b] = bg.color
    for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) { let hit = false; for (let dy = -1; dy <= 1 && !hit; dy++) for (let dx = -1; dx <= 1 && !hit; dx++) { const xx = X + dx, yy = Y + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && ids.has(lab[yy * W + xx])) hit = true }
      if (!hit) continue
      for (let y = Y * step; y < Math.min(img.height, (Y + 1) * step); y++) for (let x = X * step; x < Math.min(img.width, (X + 1) * step); x++) { const j = (y * img.width + x) * 4; d[j] = r; d[j + 1] = g; d[j + 2] = b } }
    out = { width: img.width, height: img.height, data: d } }
  // 여백: 옷이 긴 변의 62%보다 작으면 자른다(테두리 띠를 배경으로 읽을 수 있게 여백 9%는 남긴다)
  const bw = (x1 - x0 + 1) * step, bh = (y1 - y0 + 1) * step, fill = Math.max(bw / img.width, bh / img.height)
  let crop = null
  if (opts.crop !== false && fill < 0.62) { const pad = 0.09 * Math.max(bw, bh), cx = x0 * step - pad, cy = y0 * step - pad
    crop = { x: Math.max(0, cx), y: Math.max(0, cy), w: Math.min(img.width, bw + 2 * pad), h: Math.min(img.height, bh + 2 * pad) }
    crop.w = Math.min(crop.w, img.width - crop.x); crop.h = Math.min(crop.h, img.height - crop.y); out = cropImg(out, crop.x, crop.y, crop.w, crop.h) }
  return { img: out, crop, cleaned: junk.length, bg, fill }
}

/**
 * 콜라주 나누기: 한 이미지에 옷 두 벌(앞 + 뒤)이 나란히(또는 위아래로) 있으면 둘로 자른다.
 * 조건: 배경만 있는 띠(긴 변의 1% 이상)로 갈린 큰 덩어리 둘, 둘의 넓이 비 ≥ 0.45, 각각 이미지 짧은 쪽의 45% 이상 높이(나란히일 때).
 * @returns null 또는 { axis:'x'|'y', cut, parts:[img, img] } (왼쪽 · 위가 먼저)
 */
export function splitCollage(img) {
  const bg = bgStats(img), { m, W, H, step } = coarseMask(img, bg), { parts } = components(m, W, H)
  const big = parts.filter((p) => p.area >= 0.25 * (parts[0]?.area || 1))
  if (big.length < 2) return null
  // 같은 옷의 조각(소매 끝이 따로 떨어진 것 등)은 겹치는 덩어리로 합친다: 가로 · 세로 범위가 많이 겹치면 한 벌
  const [a, b] = big.slice(0, 2), ratio = b.area / a.area
  if (ratio < 0.45) return null
  for (const axis of ['x', 'y']) {
    const [lo, hi] = axis === 'x' ? (a.x0 < b.x0 ? [a, b] : [b, a]) : (a.y0 < b.y0 ? [a, b] : [b, a])
    const gap0 = axis === 'x' ? lo.x1 + 1 : lo.y1 + 1, gap1 = axis === 'x' ? hi.x0 - 1 : hi.y0 - 1, L = axis === 'x' ? W : H
    if (gap1 - gap0 + 1 < Math.max(1, 0.01 * L)) continue
    // 띠 안에 다른 큰 덩어리가 없어야 한다(세 번째 덩어리가 걸치면 콜라주가 아니다)
    if (parts.some((p) => p !== lo && p !== hi && p.area > 0.05 * a.area && (axis === 'x' ? p.x1 >= gap0 && p.x0 <= gap1 : p.y1 >= gap0 && p.y0 <= gap1))) continue
    const span = (p) => (axis === 'x' ? p.y1 - p.y0 : p.x1 - p.x0), other = axis === 'x' ? H : W
    if (Math.min(span(lo), span(hi)) < 0.45 * Math.max(span(lo), span(hi)) || Math.max(span(lo), span(hi)) < 0.3 * other) continue
    const cut = Math.round(((gap0 + gap1 + 1) / 2) * step)
    const P = axis === 'x' ? [cropImg(img, 0, 0, cut, img.height), cropImg(img, cut, 0, img.width - cut, img.height)] : [cropImg(img, 0, 0, img.width, cut), cropImg(img, 0, cut, img.width, img.height - cut)]
    return { axis, cut, parts: P }
  }
  return null
}

function lumArr(img) { const { width: w, height: h, data } = img, Y = new Float32Array(w * h); for (let i = 0, j = 0; i < w * h; i++, j += 4) Y[i] = lumOf(data, j); return Y }

/**
 * 앞 / 뒤 단서(분석이 끝난 사진 한 장). score > 0 이면 앞 쪽. 근거:
 *  티: 앞 사진에는 목 파임 아래에 앞목 선(가로로 밝기가 바뀌는 선)이 깊이 보인다. 뒤 사진의 목은 립 한 줄뿐이다 → 목옆점 높이에서 앞목 선까지의 깊이 ÷ 목 너비.
 *  셔츠: 앞 사진에는 가운데 세로로 앞단 · 단추가 있다 → 몸판 가운데 세로선의 세기 ÷ 몸판 다른 자리의 세기(가로 밝기 변화). 뒤는 요크 가로선만.
 * @param a cv.js analyze 결과(ok)  @returns { score, depth?, placket?, strength }
 */
export function viewCues(img, a, item = 'tshirt') {
  if (!a?.ok || !a.landmarks) return { score: 0, strength: 0 }
  const L = a.landmarks, w = img.width, h = img.height, Y = lumArr(img)
  const hpsY = (L.hpsL.y + L.hpsR.y) / 2, xc = (L.hpsL.x + L.hpsR.x) / 2, span = Math.max(6, Math.hypot(L.hpsR.x - L.hpsL.x, L.hpsR.y - L.hpsL.y)), hemY = (L.hemL.y + L.hemR.y) / 2, len = Math.max(10, hemY - hpsY)
  const at = (x, y) => Y[Math.max(0, Math.min(h - 1, Math.round(y))) * w + Math.max(0, Math.min(w - 1, Math.round(x)))]
  if (item !== 'shirt') {
    const bw = Math.max(1, Math.round(span * 0.08)), rowMean = (y) => { let s = 0; for (let x = xc - bw; x <= xc + bw; x++) s += at(x, y); return s / (2 * bw + 1) }
    const g = (y) => Math.abs(rowMean(y + 2) - rowMean(y - 2)), y0 = hpsY + 0.22 * span, y1 = Math.min(hemY, hpsY + 0.95 * span)
    const bodyG = []; for (let y = hpsY + 0.35 * len; y < hpsY + 0.6 * len; y += 2) bodyG.push(g(y)); const noise = median(bodyG) + 1.5
    // 가장 깊은 뚜렷한 가로 선(가장 센 선의 45% 이상): 고스트 마네킹은 목 구멍 위끝(안쪽 그림자)이 가장 세고 앞목 선은 그 아래에 있다
    const G = []; for (let y = Math.round(y0); y <= y1; y++) G.push([y, g(y)])
    const best = Math.max(0, ...G.map((q) => q[1])); let by = null
    for (let i = 1; i < G.length - 1; i++) if (G[i][1] >= Math.max(0.45 * best, 2.5 * noise) && G[i][1] >= G[i - 1][1] && G[i][1] >= G[i + 1][1]) by = G[i][0]
    const strength = best / noise, depth = by == null ? 0 : (by - hpsY) / span
    // 앞목 깊이는 목 너비의 30~70%(티 앞목 7~10cm · 목 너비 17~20cm). 선이 약하면(배경 잡음 수준) 판단하지 않는다
    const score = strength < 2.5 ? 0 : depth >= 0.3 ? Math.min(1, (depth - 0.22) / 0.2) * Math.min(1, (strength - 2.5) / 3) : -Math.min(1, (0.3 - depth) / 0.1) * 0.5
    return { score, depth: +depth.toFixed(3), strength: +strength.toFixed(2) }
  }
  // 셔츠: 몸판 가운데 세로 띠(겨드랑이 아래 ~ 밑단 위)의 가로 밝기 변화 세기 vs 몸판 양옆
  const axY = (L.axL.y + L.axR.y) / 2, half = Math.max(8, (L.axR.x - L.axL.x) / 2), cxb = (L.axL.x + L.axR.x) / 2
  const colE = (x) => { let s = 0, n = 0; for (let y = axY + 0.08 * len; y < hemY - 0.08 * len; y += 2) { s += Math.abs(at(x + 2, y) - at(x - 2, y)); n++ } return s / Math.max(1, n) }
  const E = []; for (let dx = -0.6 * half; dx <= 0.6 * half; dx += 1) E.push([dx, colE(cxb + dx)])
  const mid = E.filter(([dx]) => Math.abs(dx) <= 0.07 * half).map(([, v]) => v), off = E.filter(([dx]) => Math.abs(dx) > 0.15 * half).map(([, v]) => v)
  const placket = Math.max(...mid, 0) / (median(off) + 1.5)
  const score = placket >= 2.2 ? Math.min(1, (placket - 1.8) / 1.5) : placket <= 1.4 ? -0.6 : 0
  return { score, placket: +placket.toFixed(2), strength: +placket.toFixed(2) }
}

/**
 * 두 장(또는 한 장)의 단서로 앞 · 뒤를 정한다. @returns { swap: 둘을 바꿔야 하나, sure, why }
 * 한 장: 단서가 분명히 뒤(score ≤ −0.4)면 '뒤 같음'만 알린다(앞 칸에 그대로 둔다 — 뒤 사진만으로는 진행할 수 없다).
 */
export function decideViews(cf, cb) {
  if (!cb) return { swap: false, sure: cf.score >= 0.4, backOnly: cf.score <= -0.4, why: 'one' }
  const d = cf.score - cb.score
  if (Math.abs(d) < 0.35) return { swap: false, sure: false, why: 'close' }
  return { swap: d < 0, sure: Math.abs(d) >= 0.5, why: 'pair' }
}

/**
 * 고스트 마네킹(옷만 입체로 선 사진): 목 구멍 안으로 옷 안쪽(뒤판 안쪽)이 보이고, 윤곽 위쪽에 목 파임이 없다(뒷목이 목옆점보다 높거나 같다).
 * 판단: 목옆점 사이 위쪽 가운데가 목옆점 높이보다 높거나 비슷하고(파임 없음) 그 아래 가운데 띠가 몸판보다 뚜렷이 어둡다.
 * @returns { ghost, dark, dip }
 */
export function ghostNeck(img, a) {
  if (!a?.ok || !a.landmarks || !a.contour?.length) return { ghost: false }
  const L = a.landmarks, w = img.width, h = img.height, Y = lumArr(img), hpsY = (L.hpsL.y + L.hpsR.y) / 2, xc = (L.hpsL.x + L.hpsR.x) / 2, span = Math.max(6, Math.abs(L.hpsR.x - L.hpsL.x))
  let top = 1e9; for (const p of a.contour) if (Math.abs(p[0] - xc) < 0.15 * span && p[1] < top) top = p[1]
  const dip = (top - hpsY) / span // 파임이 있으면 + (뒷목이 아래)
  const mean = (x0, x1, y0, y1) => { let s = 0, n = 0; for (let y = Math.max(0, Math.round(y0)); y < Math.min(h, Math.round(y1)); y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(w, Math.round(x1)); x++) { s += Y[y * w + x]; n++ } return n ? s / n : 0 }
  const inner = mean(xc - 0.2 * span, xc + 0.2 * span, Math.max(top, hpsY - 0.1 * span) + 0.05 * span, hpsY + 0.2 * span), body = mean(xc - 0.4 * span, xc + 0.4 * span, hpsY + 1.2 * span, hpsY + 1.8 * span)
  const dark = (body - inner) / Math.max(20, body)
  return { ghost: dip > -0.15 && dip < 0.06 && dark > 0.18, dark: +dark.toFixed(3), dip: +dip.toFixed(3) } // 위로 크게 솟은 것(옷걸이 고리)은 고스트 목이 아니다
}

/**
 * 고스트 마네킹 다듬기(분석 전): 옷 위 가운데에 옷 몸판보다 뚜렷이 어두운 덩어리(목 구멍 안쪽)가 있으면, 그 덩어리와 그 위(뒷목 테두리)를 배경색으로 칠해
 * 펼친 사진처럼 목 파임을 만든다. 그다음은 cv.js의 '목 안쪽이 배경으로 빠진 사진' 길(앞목 = 파임 바닥, 뒷목 = 비율 자리 · 확인 필요)로 간다.
 * 어두운 옷(안쪽과 몸판 밝기 차가 작음)은 찾지 못하고 그대로 둔다. @returns { img, ghost:boolean, box? }
 */
export function ghostPrep(img, opts = {}) {
  const bg = bgStats(img), { m, W, H, step } = coarseMask(img, bg), { lab, parts } = components(m, W, H)
  if (!parts.length || parts[0].area < 0.03 * W * H) return { img, ghost: false }
  const P = parts[0], gw = (P.x1 - P.x0 + 1) * step, gh = (P.y1 - P.y0 + 1) * step, gx0 = P.x0 * step, gy0 = P.y0 * step, gcx = gx0 + gw / 2
  const { width: w, height: h, data } = img, T = Math.max(22, 4 * bg.mad + 10), [r0, g0, b0] = bg.color
  const isG = (x, y) => { const j = (y * w + x) * 4; return Math.hypot(data[j] - r0, data[j + 1] - g0, data[j + 2] - b0) > T }
  const body = []; for (let y = Math.round(gy0 + 0.45 * gh); y < gy0 + 0.6 * gh; y += 3) for (let x = Math.round(gcx - 0.15 * gw); x < gcx + 0.15 * gw; x += 3) if (isG(x, y)) body.push(lumOf(data, (y * w + x) * 4))
  const bl = median(body); if (!body.length || bl < 24) return { img, ghost: false }
  // 위 가운데 칸(옷 높이 30% · 폭 ±22%)의 어두운 화소 → 이어진 덩어리
  const rx0 = Math.round(gcx - 0.22 * gw), rx1 = Math.round(gcx + 0.22 * gw), ry0 = Math.max(0, Math.round(gy0 - 2)), ry1 = Math.round(gy0 + 0.3 * gh), RW = rx1 - rx0, RH = ry1 - ry0
  const dk = new Uint8Array(RW * RH); for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) { const X = rx0 + x, Y = ry0 + y; if (X < 0 || X >= w || Y >= h) continue; const j = (Y * w + X) * 4; if (isG(X, Y) && lumOf(data, j) < 0.75 * bl) dk[y * RW + x] = 1 }
  const C = components(dk, RW, RH), d = C.parts[0]
  if (!d) return { img, ghost: false }
  const dcx = rx0 + (d.x0 + d.x1) / 2, dw = d.x1 - d.x0 + 1
  if (opts.debug) opts.debug.push({ area: d.area / (gw * gh), dcx: (dcx - gcx) / gw, top: (d.y0 + ry0 - gy0) / gh, dw: dw / gw })
  if (d.area < 0.002 * gw * gh || Math.abs(dcx - gcx) > 0.08 * gw || d.y0 + ry0 > gy0 + 0.14 * gh || dw < 0.08 * gw || dw > 0.4 * gw) return { img, ghost: false }
  // 펼친 사진과 가르기: 고스트는 어두운 덩어리 위에 옷(뒷목 테두리)이 있고, 윤곽 위끝이 가운데에서 파이지 않는다
  const topAt = (X) => { for (let Y = ry0; Y < ry1; Y++) if (isG(X, Y)) return Y; return ry1 }
  let cover = 0, n = 0; for (let x = d.x0; x <= d.x1; x++) { n++; const X = rx0 + x; let top = -1; for (let y = 0; y < RH; y++) if (C.lab[y * RW + x] === d.id) { top = y; break } if (top >= 0 && topAt(X) < ry0 + top - 1) cover++ }
  const tc = topAt(Math.round(dcx)), te = Math.min(topAt(rx0 + d.x0), topAt(rx0 + d.x1))
  if (opts.debug) opts.debug.push({ cover: cover / n, dipRel: (tc - te) / gh })
  if (cover < 0.8 * n || tc - te > 0.02 * gh) return { img, ghost: false }
  // 칠하기: 덩어리의 열마다 옷 위끝 ~ 덩어리 바닥까지 배경색
  const out = new Uint8ClampedArray(data), bot = new Int32Array(RW).fill(-1)
  for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) if (C.lab[y * RW + x] === d.id) bot[x] = y
  for (let x = 0; x < RW; x++) if (bot[x] >= 0) for (let y = 0; y <= bot[x] + 1 && ry0 + y < h; y++) { const j = ((ry0 + y) * w + rx0 + x) * 4; out[j] = r0; out[j + 1] = g0; out[j + 2] = b0 }
  return { img: { width: w, height: h, data: out }, ghost: true, box: { x: rx0 + d.x0, y: ry0 + d.y0, w: dw, h: d.y1 - d.y0 + 1 } }
}
