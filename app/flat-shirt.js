// 셔츠 테크 플랫(앞·뒤 도식): 실측(mm)만으로 레귤러 드레스 셔츠 v1 기본 스타일을 그린다. 문법은 app/flat.js(티셔츠)와 같다.
// v1 기본(docs/shirt-v1.md 1절): 플레인 뒤판 · 요크 · 직선 밑단 · 앵글 1단추 커프 · 연속 덧단 · 칼라 스탠드 + 깃 · 소매 트임. 포켓 없음.
// 엔진 제도와는 별개의 "도식"이다. 몸판·길이·칼라·커프 치수는 입력 그대로 반영하고, 소매만 팔을 내린 도식 관례로 그린다(DRAW 참고).
// 엔진 연결: shirtFlatSvg(m, …)의 m은 Garment.measured(shirt-v1.md 6-5)와 같은 키(mm)다 → 엔진이 생기면 garment.measured를 그대로 넣는다.
const rad = (d) => (d * Math.PI) / 180
const f1 = (n) => Math.round(n * 10) / 10
const P = (p) => `${f1(p[0])} ${f1(p[1])}`
const mx = (p) => [-p[0], p[1]]
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s]
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1]
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
const mid = (a, b) => lerp(a, b, 0.5)
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const bez = (p0, p1, p2, p3, t) => { const q = 1 - t; return [q * q * q * p0[0] + 3 * q * q * t * p1[0] + 3 * q * t * t * p2[0] + t * t * t * p3[0], q * q * q * p0[1] + 3 * q * q * t * p1[1] + 3 * q * t * t * p2[1] + t * t * t * p3[1]] }

// 조각(segment) 목록 → path. ['M',p] ['L',p] ['Q',c,p] ['C',c1,c2,p]
const toD = (segs) => segs.map((s) => s[0] + ' ' + s.slice(1).map(P).join(' ')).join(' ')
const mirSegs = (segs) => segs.map((s) => [s[0], ...s.slice(1).map(mx)])
/** M으로 시작하는 열린 경로를 끝점에서 거꾸로 되짚는다(첫 M 없이). 좌우 대칭 외곽선을 한 번에 닫을 때 쓴다 */
function revSegs(segs) {
  const out = []
  for (let i = segs.length - 1; i >= 1; i--) {
    const s = segs[i], prev = segs[i - 1][segs[i - 1].length - 1]
    out.push(s[0] === 'C' ? ['C', s[2], s[1], prev] : s[0] === 'Q' ? ['Q', s[1], prev] : ['L', prev])
  }
  return out
}
const line = (a, b) => `M ${P(a)} L ${P(b)}`
const unit = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l] }
/** 두 직선 p + t·v, q + r·w의 교점 */
const isect = (p, v, q, w) => { const c = v[0] * w[1] - v[1] * w[0]; if (Math.abs(c) < 1e-6) return null; const t = ((q[0] - p[0]) * w[1] - (q[1] - p[1]) * w[0]) / c; return add(p, v, t) }

/** 그리는 값(치수가 아니라 보기 좋게 정한 값). 미감 조정은 여기서만 */
export const DRAW = {
  slopeDeg: 12,        // 어깨 경사(STD_SHIRT shoulderSlopeDeg)
  sleeveDeg: 60,       // 소매 축: 수평에서 아래로. 팔을 내린 도식(평평하게 펼친 실제 각도 약 25°는 앞·뒤를 나란히 두기에 너무 넓다)
  sleeveK: 0.7,        // 소매통을 그리는 비율: 내린 소매는 접혀 보여 실제 단면보다 좁게 그린다(값이 바뀌면 같은 비율로 바뀐다)
  capBlend: 0.3,       // 소매머리 시작 방향: 0 = 어깨선 그대로(드롭 숄더처럼 보임), 1 = 소매 축
  frontNeck: 0.172,    // 앞목 깊이 / 칼라(Simon designer-m 66 / 383)
  backNeck: 0.049,     // 뒷목 깊이 / 칼라(shirt-v1 S1: 0.05 × C / 1.02)
  spreadDeg: 36,       // 깃 앞 가장자리가 수직에서 벌어진 각(칼라 각도 85° 기본을 정면에서 본 값)
  button: 5.5,         // 단추 반지름(11mm 단추)
  hemStitch: 8, edgeStitch: 5,
}

/** 덧단 단추 y(앞목 기준 mm). engine/draft/shirt/geometry.mjs buttonLayout과 같은 식(브라우저 파일이라 상수를 복사: 73 · 83 · 79~89) */
export function flatButtonYs(plkLen, n) {
  const first = 73, hem = 83, lo = 79, hi = 89
  const sp = n > 1 ? Math.min(hi, Math.max(lo, (plkLen - first - hem) / (n - 1))) : 0
  return Array.from({ length: n }, (_, i) => first + sp * i)
}

/** 표준 레귤러 드레스 셔츠 M (mm) = engine/draft/shirt/options.mjs STD_SHIRT(허리 49 — 2단계에서 맞춤) */
export const STD_SHIRT_FLAT = { collar: 383, chestHalf: 540, waistHalf: 490, hemHalf: 500, length: 740, shoulder: 460, sleeveLength: 673, bicepsHalf: 194, cuff: 204, cuffHeight: 65, yokeDepth: 97, standHeight: 30, collarHeight: 37, collarPoint: 56, placketWidth: 30, armholeDepth: 271, sleevePlacket: 163, buttons: 7 }

/**
 * m (mm): { collar, chestHalf, waistHalf, hemHalf, length, shoulder, sleeveLength, bicepsHalf, cuff, cuffHeight, yokeDepth,
 *           standHeight, collarHeight, collarPoint, placketWidth, armholeDepth, sleevePlacket, buttons } — 빠진 값은 STD로 채운다.
 * opts: { back, backStyle: 'plain'|'boxPleat', cuffStyle: 'angled'|'rounded'|'straight', hemStyle: 'straight'|'curved' }
 * 반환: { outline(닫힌 외곽선 d), seams[](가는 실선 d), stitches[](점선 d), buttons[]([x,y,r]), groups{치수 → 강조할 변 d}, pts, bbox, m }
 */
export function shirtGeom(m0, { back = false, backStyle = 'plain', cuffStyle = 'angled', hemStyle = 'straight' } = {}) {
  const m = { ...STD_SHIRT_FLAT, ...Object.fromEntries(Object.entries(m0 || {}).filter(([, v]) => Number.isFinite(v))) }
  const C = m.collar, W = m.chestHalf, L = m.length, Sw = m.shoulder, SL = m.sleeveLength, H = m.hemHalf, B = m.bicepsHalf
  const Wa = Math.min(m.waistHalf, Math.max(W, H)), AD = m.armholeDepth, Sh = m.standHeight, Kh = m.collarHeight, Kp = m.collarPoint
  const Pw = m.placketWidth, Cu = m.cuff, Ch = m.cuffHeight, Yd = m.yokeDepth, Sp = m.sleevePlacket, nBtn = Math.round(m.buttons)
  const D = DRAW, tanS = Math.tan(rad(D.slopeDeg))
  // 몸판
  const Nw = C * 0.4, FND = C * D.frontNeck, BND = C * D.backNeck
  const N = [Nw / 2, 0], S = [Sw / 2, (Sw / 2 - Nw / 2) * tanS], A = [W / 2, AD]
  const yW = clamp(L / 1.25 - 120, AD + 60, L - 80), Wp = [Wa / 2, yW]
  // 라운드 밑단(S1 12/13, 엔진 geometry.mjs와 같은 식 [simon baseball]): 옆선 끝 = 밑단 → 엉덩이선(총장/1.25)의 50% 위, 곡선은 옆 → 중심 쪽 절반 지점
  const rise = hemStyle === 'curved' ? (L - L / 1.25) * 0.5 : 0, HR = [H / 2, L - rise]
  const hemCv = rise ? [['C', [H * 3 / 8, L - rise], [H * 3 / 8, L], [H / 4, L]]] : []
  // 옆선: 겨드랑이에서 허리 쪽으로 곧게 떠나 허리에서만 세로로 선다(완만한 남성 셔츠 옆선)
  const side1 = [A, lerp(A, Wp, 0.42), [Wp[0], yW - (yW - AD) * 0.3], Wp]
  const side2 = [Wp, [Wp[0], yW + (L - yW) * 0.3], lerp(HR, Wp, 0.42), HR]
  /** 옆선의 x(높이 y에서) */
  const sideX = (y) => { const c = y <= yW ? side1 : side2; let best = c[0], e = 1e9; for (let i = 0; i <= 40; i++) { const p = bez(...c, i / 40), k = Math.abs(p[1] - y); if (k < e) { e = k; best = p } } return best[0] }
  // 소매: 축 d(아래·바깥), 바깥 법선 o. 밑선은 겨드랑이 A에서, 윗선은 A에서 Bd만큼 바깥. 어깨끝 S에서 윗선으로는 소매머리 곡선으로 잇는다
  const th = rad(D.sleeveDeg), d = [Math.cos(th), Math.sin(th)], o = [Math.sin(th), -Math.cos(th)]
  const offS = dot(sub(S, A), o), tS = dot(sub(S, A), d)
  const Bd = Math.max(B * D.sleeveK, offS + 14)
  const out = (t, inset = 0) => add(add(A, o, Bd - inset), d, t)
  const dJ = clamp(-tS * 0.74, 80, 200), tJ = tS + dJ, J = out(tJ)
  const ua = rad(D.slopeDeg + (D.sleeveDeg - D.slopeDeg) * D.capBlend), u = [Math.cos(ua), Math.sin(ua)]   // 소매머리가 어깨끝에서 떠나는 방향
  const cap = [S, add(S, u, (Bd - offS) * 0.9), add(J, d, -dJ * 0.5), J]
  let capLen = 0; for (let i = 1, p = S; i <= 24; i++) { const q = bez(...cap, i / 24); capLen += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q }
  const tE = tJ + Math.max(SL - capLen, Ch + 40)
  const Cw = Cu / 2, Eo = out(tE), CtO = out(tE - Ch), Ei = add(Eo, o, -Cw), CtI = add(CtO, o, -Cw)
  const Hs = add(CtI, o, -Math.min(12, Cw * 0.12))            // 소매단이 커프보다 조금 넓다(플리트 분량)
  // 칼라: 접힌 윗선 a(옆) · topC(가운데), 깃이 어깨선과 만나는 cs, 앞 깃 b(첫 단추 옆) → Pt(깃 끝)
  const a = [Nw / 2 + 2, -Sh * 0.62], topC = [0, a[1] - 3]
  const e = 8 + Math.max(0, Kh - Sh) * 1.2, cs = [Nw / 2 + e, e * tanS]
  const phi = rad(D.spreadDeg), b = [5, FND - Sh * 0.85 + 2], Pt = add(b, [Math.sin(phi), Math.cos(phi)], Kp)
  // 외곽선(오른쪽 반 → 거울)
  const right = [['M', topC], ['Q', [a[0] * 0.6, topC[1]], a], ['L', cs], ['L', S], ['C', cap[1], cap[2], J], ['L', Eo], ['L', Ei], ['L', CtI], ['L', Hs], ['L', A],
    ['C', side1[1], side1[2], Wp], ['C', side2[1], side2[2], HR], ...hemCv, ['L', [0, L]]]
  const outline = toD(right) + ' ' + toD(mirSegs(revSegs(right))) + ' Z'
  const seams = [], stitches = [], buttons = []
  const both = (segs) => { seams.push(toD(segs), toD(mirSegs(segs))) }
  const bothS = (segs) => { stitches.push(toD(segs), toD(mirSegs(segs))) }
  // 진동 솔기
  const arm = [S, [S[0] - 12, S[1] + (AD - S[1]) * 0.5], [S[0] + (A[0] - S[0]) * 0.1, AD - 1], A]
  both([['M', S], ['C', arm[1], arm[2], A]])
  const armX = (y) => { let best = S, k = 1e9; for (let i = 0; i <= 40; i++) { const p = bez(...arm, i / 40), q = Math.abs(p[1] - y); if (q < k) { k = q; best = p } } return best[0] }
  // 커프: 소매단 솔기 + 가장자리 스티치
  both([['M', CtO], ['L', CtI]])
  { const s = D.edgeStitch, i1 = add(add(CtO, o, -s), d, s), i2 = add(add(Eo, o, -s), d, -s), i3 = add(add(Ei, o, s), d, -s), i4 = add(add(CtI, o, s), d, s)
    if (Ch > s * 3 && Cw > s * 4) bothS([['M', i1], ['L', i2], ['L', i3], ['L', i4], ['L', i1]]) }
  // 밑단 스티치
  if (rise) { const s = D.hemStitch, cv = [[H / 2 - 2, L - rise - s], [H * 3 / 8, L - rise - s], [H * 3 / 8, L - s], [H / 4, L - s]], half = [['M', cv[0]], ['C', cv[1], cv[2], cv[3]], ['L', [-H / 4, L - s]]]
    stitches.push(toD(half) + ' ' + toD([['M', [-H / 4, L - s]], ['C', [-H * 3 / 8, L - s], [-H * 3 / 8, L - rise - s], [-(H / 2 - 2), L - rise - s]]])) }
  else stitches.push(line([-sideX(L - D.hemStitch) + 2, L - D.hemStitch], [sideX(L - D.hemStitch) - 2, L - D.hemStitch]))
  const yY = BND + Yd, xY = armX(yY)
  const yF = BND + Math.max(4, Kh - Sh)                                 // 뒤에서 본 깃 아래 가장자리(스탠드 솔기를 Kh − Sh만큼 덮는다)
  let slit = null
  if (!back) {
    // 깃 두 장: 접힌 선 a → b, 앞 가장자리 b → Pt, 바깥 가장자리 Pt → cs
    const leaf = [['M', a], ['C', [a[0] - 1, a[1] + (b[1] - a[1]) * 0.55], [b[0] + (a[0] - b[0]) * 0.52, b[1] - 3], b], ['L', Pt], ['L', cs]]
    both(leaf)
    { const s = D.edgeStitch, G = [(a[0] + b[0] + Pt[0] + cs[0]) / 4, (a[1] + b[1] + Pt[1] + cs[1]) / 4]
      const inN = (p, e) => { const n = [-e[1], e[0]]; return dot(n, sub(G, p)) > 0 ? n : [e[1], -e[0]] }
      const e1 = unit(sub(Pt, b)), e2 = unit(sub(cs, Pt)), n1 = inN(b, e1), n2 = inN(Pt, e2)
      const Pi = isect(add(b, n1, s), e1, add(cs, n2, s), e2)
      if (Kp > s * 4 && Pi) bothS([['M', add(add(b, n1, s), e1, s * 1.4)], ['L', Pi], ['L', add(add(cs, n2, s), e2, -s)]]) }
    // 뒤 칼라 안쪽(목 안으로 보이는 스탠드)과 첫 단추 아래 넥라인
    seams.push(`M ${P([-(Nw / 2 - 4), a[1] + 7])} Q ${P([0, BND + 14])} ${P([Nw / 2 - 4, a[1] + 7])}`)
    const xn = b[0] + (FND - b[1]) * Math.tan(phi)
    seams.push(`M ${P([-xn, FND - 1])} Q ${P([0, FND + 3])} ${P([xn, FND - 1])}`)
    // 연속 덧단: 보이는 가장자리(입은 사람 왼쪽 앞판이 위 → 보는 쪽 왼쪽) 실선, 스티치 두 줄
    seams.push(line([-Pw / 2, FND], [-Pw / 2, L]))
    stitches.push(line([-Pw / 2 + D.edgeStitch, FND + 2], [-Pw / 2 + D.edgeStitch, L - D.hemStitch]), line([Pw / 2, FND], [Pw / 2, L - D.hemStitch]))
    // 단추: 스탠드 1 + 덧단 n개. 엔진(engine/draft/shirt/geometry.mjs buttonLayout)과 같은 규칙 [detail-01 S9·S26, 12/2 사용자 결정]:
    // 첫 단추 = 앞목(밴드 아래 끝) + 73mm, 간격 = (앞목~밑단 − 73 − 밑단 여유 83) / (n−1)을 79~89로 제한. Simon 맨 위 추가 단추 없음
    buttons.push([0, FND - Sh * 0.42, D.button * 0.9])
    for (const y of flatButtonYs(L - FND, nBtn)) buttons.push([0, FND + y, D.button])
  } else {
    // 뒤: 깃 아래 가장자리, 요크 솔기 + 스티치, 박스 플리트, 소매 트임 · 커프 여밈
    const free = (dy) => `M ${P([-cs[0], cs[1] + dy])} Q ${P([0, 2 * yF - cs[1] + dy])} ${P([cs[0], cs[1] + dy])}`
    seams.push(free(0)); stitches.push(`M ${P([-cs[0] + 6, cs[1] - 3])} Q ${P([0, 2 * yF - cs[1] - 2 * D.edgeStitch + 3])} ${P([cs[0] - 6, cs[1] - 3])}`)
    seams.push(line([-xY, yY], [xY, yY])); stitches.push(line([-armX(yY - 4) + 2, yY - 4], [armX(yY - 4) - 2, yY - 4]))
    if (backStyle === 'boxPleat') { const pw = Sw * 0.07 / 2; seams.push(line([-pw, yY], [-pw, yY + 72]), line([pw, yY], [pw, yY + 72])) }
    // 소매 트임(탑 플래킷): 소매단 폭 가운데(뒤쪽 소매단 1/4 지점), 폭 = 커프 / 1.2 × 0.13 (shirt-v1 S9)
    const pwS = Cu / 1.2 * 0.13, Mc = add(CtO, o, -Cw * 0.5), up = (p, t) => add(p, d, -t)
    const pa = add(Mc, o, pwS / 2), pb = add(Mc, o, -pwS / 2), bodyLen = Math.max(Sp - pwS * 0.9, 10)
    both([['M', pa], ['L', up(pa, bodyLen)], ['L', up(Mc, Sp)], ['L', up(pb, bodyLen)], ['L', pb]])
    both([['M', up(pa, bodyLen * 0.74)], ['L', up(pb, bodyLen * 0.74)]])
    // 커프 여밈선: 트임 안쪽 가장자리에서 내려와 바깥 모서리를 Ch/3 자른다(앵글) / 둥글린다 / 그대로(직선)
    const k = Ch / 3, top = pb, corner = add(pb, d, Ch), cutA = add(pb, d, Ch - k), cutB = add(corner, o, k)
    both(cuffStyle === 'straight' ? [['M', top], ['L', corner]] : cuffStyle === 'rounded' ? [['M', top], ['L', cutA], ['Q', corner, cutB]] : [['M', top], ['L', cutA], ['L', cutB]])
    { const bc = add(add(pb, o, 13), d, Ch / 2); buttons.push([bc[0], bc[1], D.button * 0.9], [-bc[0], bc[1], D.button * 0.9]) }
    // 커프 플리트 2개: 트임과 소매 윗선 사이
    for (const off of [pwS / 2 + 9, pwS / 2 + 21]) { const q = add(Mc, o, off); if (off < Cw / 2 - 4) both([['M', q], ['L', up(q, 30)]]) }
    slit = { base: Mc, tip: up(Mc, Sp), pwS }
  }
  const xs = [Eo[0], Ei[0], J[0], S[0], A[0], HR[0], Hs[0]].map(Math.abs), xMax = Math.max(...xs), yMax = Math.max(L, Eo[1], Ei[1])
  return { outline, seams, stitches, buttons, back, m,
    pts: { N, S, A, Wp, HR, J, Eo, Ei, CtO, CtI, Hs, a, topC, cs, b, Pt, d, o, Nw, FND, BND, yW, yY, yF, tS, tJ, tE, Bd, Cw, slit }, fn: { out, sideX, armX },
    bbox: { x0: -xMax, x1: xMax, y0: topC[1], y1: yMax } }
}

// ---------- 치수선 ----------
/** 치수 키 → 어느 쪽 도식에 그리는가. 측정법(shirt-v1 2-1): 총장·어깨너비·요크는 뒤에서 잰다 */
export const SHIRT_DIM_SIDE = {
  collarCm: 'front', chestHalfCm: 'front', waistHalfCm: 'front', hemHalfCm: 'front', sleeveLengthCm: 'front', bicepsHalfCm: 'front', cuffCm: 'front', cuffHeightCm: 'front', collarPointCm: 'front', placketWidthCm: 'front',
  lengthCm: 'back', shoulderCm: 'back', yokeDepthCm: 'back', standHeightCm: 'back', collarHeightCm: 'back', sleevePlacketCm: 'back', sleeveFromCbCm: 'back',
}

function dimsSvg(g, list, sel, R, ext) {
  const { S, A, Eo, Ei, CtO, CtI, Hs, a, topC, b, Pt, d, o, Nw, FND, BND, yW, yY, yF, tS, tJ, tE, Cw, slit } = g.pts, { out, sideX } = g.fn, m = g.m
  const side = g.back ? 'back' : 'front', tk = R * 0.42
  const grow = (p, r = 0) => { ext.x0 = Math.min(ext.x0, p[0] - r); ext.x1 = Math.max(ext.x1, p[0] + r); ext.y0 = Math.min(ext.y0, p[1] - r); ext.y1 = Math.max(ext.y1, p[1] + r) }
  const tick = (p, q) => { const dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * tk, ny = dx / l * tk; return ` M ${P([p[0] - nx, p[1] - ny])} L ${P([p[0] + nx, p[1] + ny])}` }
  /** 치수선: 점들을 잇는 선 + 양끝 틱 */
  const ln = (...ps) => { ps.forEach((p) => grow(p, tk)); return `<path class="dl" d="M ${ps.map(P).join(' L ')}${tick(ps[0], ps[1])}${tick(ps[ps.length - 1], ps[ps.length - 2])}"/>` }
  const lead = (p, c) => `<path class="dl ld" d="${line(p, c)}"/>`
  const C = (c, n) => { grow(c, R + 3); return `<g class="dn" data-n="${n}"><circle class="dnc" cx="${f1(c[0])}" cy="${f1(c[1])}" r="${f1(R)}"/><text x="${f1(c[0])}" y="${f1(c[1] + 0.5)}" font-size="${f1(R * (n > 9 ? 0.88 : 1.05))}">${n}</text></g>` }
  const box = (ps, pad = 16) => { const xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]), x = Math.min(...xs) - pad, y = Math.min(...ys) - pad; return `M ${P([x, y])} h ${f1(Math.max(...xs) - x + pad)} v ${f1(Math.max(...ys) - y + pad)} h ${f1(-(Math.max(...xs) - x + pad))} Z` }
  const beside = (p, q, dir, gap = 10) => add(mid(p, q), dir, R + gap)
  const colX = -m.chestHalf * 0.22          // 가로 치수 번호는 덧단 왼쪽 한 줄에 세운다
  const F = {
    // ① 칼라: 목을 한 바퀴 도는 고리(스탠드 가운데 선)
    collarCm: (n) => { const y0 = a[1] + 3, y1 = FND - m.standHeight * 0.45, rx = Nw / 2 - 7, ry = (y1 - y0) / 2, cy = (y0 + y1) / 2, c = [0, topC[1] - R - 12]
      return [`<path class="dl" d="M ${P([-rx, cy])} A ${f1(rx)} ${f1(ry)} 0 1 0 ${P([rx, cy])} A ${f1(rx)} ${f1(ry)} 0 1 0 ${P([-rx, cy])}"/>` + C(c, n), box([[-rx, y0], [rx, y1], c])] },
    chestHalfCm: (n) => { const y = A[1] + 25, x = sideX(y); return [ln([-x, y], [x, y]) + C([colX, y], n), box([[-x, y], [x, y]])] },
    waistHalfCm: (n) => { const x = sideX(yW); return [ln([-x, yW], [x, yW]) + C([colX, yW], n), box([[-x, yW], [x, yW]])] },
    hemHalfCm: (n) => { const y = m.length - 24, x = sideX(y); return [ln([-x, y], [x, y]) + C([colX, y], n), box([[-x, y], [x, y]])] },
    // 소매 치수는 왼쪽 소매(−x)에
    sleeveLengthCm: (n) => { const q = R + 6, p0 = mx(out(tS, -q)), p1 = mx(out(tE, -q)); return [ln(p0, p1) + C(mid(p0, p1), n), box([p0, p1])] },
    cuffCm: (n) => { const p0 = mx(add(Ei, d, R + 8)), p1 = mx(add(Eo, d, R + 8)); return [ln(p0, p1) + C(mid(p0, p1), n), box([p0, p1])] },
    bicepsHalfCm: (n) => { const r = 25 / (dot(sub(Hs, A), d) || 1), p0 = mx(lerp(A, Hs, r)), p1 = mx(out(25)); return [ln(p0, p1) + C(mid(p0, p1), n), box([p0, p1])] },
    cuffHeightCm: (n) => { const p0 = add(CtI, o, -10), p1 = add(Ei, o, -10), c = beside(p0, p1, [-o[0], -o[1]]); return [ln(p0, p1) + C(c, n), box([p0, p1, c], 6)] },
    collarPointCm: (n) => { const c = add(Pt, [0.62, 0.78], R + 12); return [ln(b, Pt) + C(c, n), box([b, Pt, c], 6)] },
    placketWidthCm: (n) => { const y = yW + (m.length - yW) * 0.42, p0 = [-m.placketWidth / 2, y], p1 = [m.placketWidth / 2, y], c = [p1[0] + R + 10, y]; return [ln(p0, p1) + C(c, n), box([p0, p1, c], 6)] },
    // 뒤
    lengthCm: (n) => { const x = -Nw / 2, p0 = [x, 0], p1 = [x, m.length]; return [ln(p0, p1) + C([x, m.length * 0.56], n), box([p0, p1])] },
    shoulderCm: (n) => { const y = topC[1] - R - 10, p0 = [-S[0], y], p1 = [S[0], y]; return [`<path class="dl ld" d="${line(p0, [-S[0], S[1] - 8])} ${line(p1, [S[0], S[1] - 8])}"/>` + ln(p0, p1) + C([0, y], n), box([p0, p1])] },
    yokeDepthCm: (n) => { const p0 = [0, BND], p1 = [0, yY], c = beside(p0, p1, [1, 0]); return [ln(p0, p1) + C(c, n), box([p0, p1, c], 6)] },
    standHeightCm: (n) => { const p0 = [-9, topC[1]], p1 = [-9, topC[1] + m.standHeight], c = [-(Nw / 2 + 30 + R), topC[1] + 6]; return [lead(mid(p0, p1), c) + ln(p0, p1) + C(c, n), box([p0, p1, c], 6)] },
    collarHeightCm: (n) => { const p0 = [9, topC[1]], p1 = [9, yF], c = [Nw / 2 + 30 + R, topC[1] + 6]; return [lead(mid(p0, p1), c) + ln(p0, p1) + C(c, n), box([p0, p1, c], 6)] },
    sleevePlacketCm: (n) => { const p0 = add(slit.base, o, -(slit.pwS / 2 + 12)), p1 = add(slit.tip, o, -(slit.pwS / 2 + 12)), c = beside(p0, p1, [-o[0], -o[1]], 6); return [ln(p0, p1) + C(c, n), box([p0, p1, c], 6)] },
    // 화장: 뒤 중심 → 어깨끝 → 커프 끝 (왼쪽 소매)
    sleeveFromCbCm: (n) => { const p0 = [0, BND], p1 = mx(add(S, [-3, 5])), p2 = mx(out(tJ, 12)), p3 = mx(out(tE, 12)); return [ln(p0, p1, p2, p3) + C(mid(p2, p3), n), box([p0, p1, p3])] },
  }
  const parts = []
  for (const { key, no } of list) {
    if (SHIRT_DIM_SIDE[key] !== side || !F[key]) continue
    const [inner, hit] = F[key](no)
    parts.push([key === sel, `<g class="dim${key === sel ? ' sel' : ''}" data-n="${no}" data-k="${key}"><path class="hit" d="${hit}"/>${inner}</g>`])
  }
  return parts.sort((p, q) => p[0] - q[0]).map((p) => p[1]).join('')    // 고른 치수를 맨 위에
}

/**
 * 시작 03/04·품목 카드 도식. view: 'both' | 'front' | 'back'
 * dims: [{ key, no }] (없으면 치수선 없음) · sel: 고른 치수 키 · backStyle · cuffStyle
 * frame: { w, h } (mm) — 한쪽 보기에서 몸판 가운데를 기준으로 그 크기만큼만 잘라 꽉 채운다(품목 카드: 소매는 카드 밖으로 잘린다)
 * 반환: SVG 문자열(svg.flat — 선 스타일은 티셔츠 도식과 같은 클래스 .fo .fs .dl .dn, 셔츠에서 더한 것은 .fi 솔기 · .fb 단추)
 */
export function shirtFlatSvg(m, { view = 'both', sel = null, dims = null, backStyle = 'plain', cuffStyle = 'angled', hemStyle = 'straight', pad = 26, frame = null } = {}) {
  const gf = shirtGeom(m, { backStyle, cuffStyle, hemStyle }), gb = shirtGeom(m, { back: true, backStyle, cuffStyle, hemStyle })
  const sides = view === 'front' ? [gf] : view === 'back' ? [gb] : [gf, gb]
  const span = gf.bbox.x1 - gf.bbox.x0
  // 번호 원 크기는 화면에서 일정하게: 대략의 전체 폭으로 먼저 정한다(티셔츠 도식과 같은 기준 20 / 1520)
  const R = 20 * ((sides.length * (span + (dims?.length ? 190 : 2 * pad)) + (sides.length - 1) * 40) / 1520)
  const drawn = sides.map((g) => {
    const ext = { ...g.bbox }
    const dimHtml = dims?.length ? dimsSvg(g, dims, sel, R, ext) : ''
    const body = `<path class="fo" d="${g.outline}"/>${g.seams.map((s) => `<path class="fi" d="${s}"/>`).join('')}${g.stitches.map((s) => `<path class="fs" d="${s}"/>`).join('')}${g.buttons.map(([x, y, r]) => `<circle class="fb" cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}"/>`).join('')}`
    return { ext, html: body + dimHtml }
  })
  const gap = dims?.length ? 34 : 60
  let x = 0; const parts = []
  for (const k of drawn) { parts.push(`<g transform="translate(${f1(x - k.ext.x0 + pad)} 0)">${k.html}</g>`); x += k.ext.x1 - k.ext.x0 + 2 * pad + gap }
  const vbW = x - gap, y0 = Math.min(...drawn.map((k) => k.ext.y0)) - pad, y1 = Math.max(...drawn.map((k) => k.ext.y1)) + pad
  const g0 = sides[0], cx = pad - drawn[0].ext.x0, cy = (g0.pts.topC[1] + g0.m.length) / 2
  const vb = frame && sides.length === 1 ? `${f1(cx - frame.w / 2)} ${f1(cy - frame.h / 2)} ${f1(frame.w)} ${f1(frame.h)}` : `0 ${f1(y0)} ${f1(vbW)} ${f1(y1 - y0)}`
  return `<svg class="flat shirt" viewBox="${vb}" preserveAspectRatio="xMidYMid ${frame ? 'slice' : 'meet'}" role="img" aria-label="드레스 셔츠 ${view === 'front' ? '앞' : view === 'back' ? '뒤' : '앞·뒤'} 도식">${parts.join('')}</svg>`
}
