// 테크 플랫(앞·뒤 도식): 실측(mm)만으로 조립된 티셔츠 외곽을 그린다. 시작 03/04의 치수 도식과 아카이브 비교에서 쓴다.
// 엔진 제도와는 별개의 "도식"이다(소매 각도 같은 건 보기 좋게 정한 값). 치수는 입력 그대로 반영한다.
const rad = (d) => (d * Math.PI) / 180
const f1 = (n) => Math.round(n * 10) / 10
const P = (p) => `${f1(p[0])} ${f1(p[1])}`
const mir = (p) => [-p[0], p[1]]

/** m: { chestHalf, length, shoulder, hemHalf, bicepsHalf, sleeveLength, sleeveOpeningHalf, neckWidth, frontNeckDepth, backNeckDepth, armholeDepth } (mm) */
export function flatGeom(m, { back = false } = {}) {
  const W = m.chestHalf, S = m.shoulder, H = m.hemHalf, L = m.length, SL = m.sleeveLength, O = m.sleeveOpeningHalf, B = m.bicepsHalf
  const Nw = m.neckWidth, ND = back ? m.backNeckDepth : m.frontNeckDepth, AD = m.armholeDepth
  const sd = Math.max(8, (S / 2 - Nw / 2) * Math.tan(rad(13)))
  const N = [Nw / 2, 0], Ps = [S / 2, sd], A = [W / 2, AD], HR = [H / 2, L]
  const v = [A[0] - Ps[0], A[1] - Ps[1]]
  // 소매 각도: 소매통(Ps→A를 소매 축에 수직으로 잰 폭)이 입력과 맞도록 찾는다. 보기 좋은 범위(22~58°)로 제한
  let th = 30, best = 1e9
  for (let d = 22; d <= 58; d += 0.5) { const n = [-Math.sin(rad(d)), Math.cos(rad(d))]; const e = Math.abs(v[0] * n[0] + v[1] * n[1] - B); if (e < best) { best = e; th = d } }
  const d = [Math.cos(rad(th)), Math.sin(rad(th))], n = [-Math.sin(rad(th)), Math.cos(rad(th))]
  const T = [Ps[0] + SL * d[0], Ps[1] + SL * d[1]]
  const Bt = [T[0] + O * n[0], T[1] + O * n[1]]
  const neckPath = (depth, y0 = 0) => `C ${P([Nw / 2 * 0.98, y0 + depth * 0.7])} ${P([Nw * 0.2, y0 + depth])} ${P([0, y0 + depth])} C ${P([-Nw * 0.2, y0 + depth])} ${P([-Nw / 2 * 0.98, y0 + depth * 0.7])} ${P([-Nw / 2, y0])}`
  const seg = (a, b) => `M ${P(a)} L ${P(b)}`
  const groups = {
    neck: { d: `M ${P(N)} ${neckPath(ND)}` },
    shoulder: { d: seg(mir(N), mir(Ps)) + ' ' + seg(Ps, N), pts: [Ps, N] },
    sleeveTop: { d: seg(mir(Ps), mir(T)) + ' ' + seg(T, Ps), pts: [Ps, T] },
    open: { d: seg(mir(T), mir(Bt)) + ' ' + seg(Bt, T), pts: [T, Bt] },
    under: { d: seg(mir(Bt), mir(A)) + ' ' + seg(A, Bt), pts: [A, Bt] },
    side: { d: seg(mir(A), mir([H / 2, L])) + ' ' + seg(HR, A), pts: [A, HR] },
    hem: { d: seg(mir(HR), HR), pts: [mir(HR), HR] },
  }
  const outline = `M ${P(N)} ${neckPath(ND)} L ${P(mir(Ps))} L ${P(mir(T))} L ${P(mir(Bt))} L ${P(mir(A))} L ${P(mir(HR))} L ${P(HR)} L ${P(A)} L ${P(Bt)} L ${P(T)} L ${P(Ps)} Z`
  // 박음질(점선): 밑단 3cm, 소매단 2.5cm, 넥 립
  const hs = Math.min(30, L * 0.1)
  const sa = [T[0] - d[0] * 25 + n[0] * 3, T[1] - d[1] * 25 + n[1] * 3], sb = [Bt[0] - d[0] * 25 - n[0] * 3, Bt[1] - d[1] * 25 - n[1] * 3]
  const stitches = [seg([-H / 2 + 2, L - hs], [H / 2 - 2, L - hs]), seg(sa, sb), seg(mir(sa), mir(sb)), `M ${P(N)} ${neckPath(ND + 18)}`]
  const xs = [mir(T)[0], mir(Bt)[0], -W / 2, W / 2, T[0], Bt[0]], ys = [0, L, -90]
  return { groups, outline, stitches, pts: { N, Ps, A, HR, T, Bt, d, n, th }, bbox: { x0: Math.min(...xs) - 60, x1: Math.max(...xs) + 60, y0: Math.min(...ys) - 30, y1: Math.max(...ys) + 40 }, m }
}

const circ = (x, y, n, r) => `<g class="dn" data-n="${n}"><circle class="dnc" cx="${f1(x)}" cy="${f1(y)}" r="${f1(r)}"/><text x="${f1(x)}" y="${f1(y + 0.5)}" font-size="${f1(r * 1.05)}">${n}</text></g>`

/** 치수선 7개. 번호는 시작 화면 치수 블록 번호와 같다. 왼쪽 소매에 5·6·7을 둔다 */
function dimsSvg(g, sel, R) {
  const C = (x, y, n) => circ(x, y, n, R)
  const { N, Ps, A, T, Bt, d, n } = g.pts, m = g.m
  const W = m.chestHalf, S = m.shoulder, H = m.hemHalf, L = m.length
  // 치수선(v5 4절): 실선 + 양끝 짧은 틱. 점선은 스티치 전용
  const tk = R * 0.42
  const ln = (a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = -dy / l * tk, ny = dx / l * tk
    return `<path class="dl" d="M ${P(a)} L ${P(b)} M ${P([a[0] - nx, a[1] - ny])} L ${P([a[0] + nx, a[1] + ny])} M ${P([b[0] - nx, b[1] - ny])} L ${P([b[0] + nx, b[1] + ny])}"/>` }
  const wrap = (k, inner, hit) => `<g class="dim${sel === k ? ' sel' : ''}" data-n="${k}"><path class="hit" d="${hit}"/>${inner}</g>`
  const box = (a, b) => `M ${P([Math.min(a[0], b[0]) - 14, Math.min(a[1], b[1]) - 14])} h ${f1(Math.abs(a[0] - b[0]) + 28)} v ${f1(Math.abs(a[1] - b[1]) + 28)} h ${f1(-(Math.abs(a[0] - b[0]) + 28))} Z`
  const out = []
  const c1a = [-W / 2, A[1]], c1b = [W / 2, A[1]]
  out.push(wrap(1, ln(c1a, c1b) + (sel === 1 ? `<circle class="ring" cx="0" cy="${f1(A[1])}" r="${f1(R * 1.6)}"/>` : '') + C(0, A[1], 1), box(c1a, c1b)))
  const x2 = W * 0.17
  out.push(wrap(2, ln([x2, 0], [x2, L]) + C(x2, L * 0.56, 2), box([x2, 0], [x2, L])))
  const y3 = -48
  out.push(wrap(3, ln([-S / 2 - 40, y3], [S / 2 + 40, y3]) + C(0, y3, 3), box([-S / 2, y3], [S / 2, y3])))
  const y4 = L - 22
  out.push(wrap(4, ln([-H / 2, y4], [H / 2, y4]) + C(0, y4, 4), box([-H / 2, y4], [H / 2, y4])))
  // 5 소매통: 소매 윗선과 겨드랑이 사이를 소매 축에 수직으로. 왼쪽(−x)에 그린다
  const F = [Ps[0] + ((A[0] - Ps[0]) * d[0] + (A[1] - Ps[1]) * d[1]) * d[0], Ps[1] + ((A[0] - Ps[0]) * d[0] + (A[1] - Ps[1]) * d[1]) * d[1]]
  const mx = (p) => [-p[0], p[1]]
  out.push(wrap(5, ln(mx(F), mx(A)) + C(-(F[0] + A[0]) / 2, (F[1] + A[1]) / 2, 5), box(mx(F), mx(A))))
  // 6 소매길이: 윗선 바깥으로 36 띄운다
  const s6a = [Ps[0] - n[0] * 38, Ps[1] - n[1] * 38], s6b = [T[0] - n[0] * 38, T[1] - n[1] * 38]
  out.push(wrap(6, ln(mx(s6a), mx(s6b)) + C(-(s6a[0] + s6b[0]) / 2, (s6a[1] + s6b[1]) / 2, 6), box(mx(s6a), mx(s6b))))
  // 7 소매단: 소매 끝 바깥으로 34 띄운다
  const s7a = [T[0] + d[0] * 34, T[1] + d[1] * 34], s7b = [Bt[0] + d[0] * 34, Bt[1] + d[1] * 34]
  out.push(wrap(7, ln(mx(s7a), mx(s7b)) + C(-(s7a[0] + s7b[0]) / 2, (s7a[1] + s7b[1]) / 2, 7), box(mx(s7a), mx(s7b))))
  void N
  return out.join('')
}

/** 시작 03/04 도식. view: 'both' | 'front' | 'back'. 반환: SVG 문자열 */
export function flatSvg(m, { view = 'both', sel = 0, dims = true } = {}) {
  const gf = flatGeom(m, { back: false }), gb = flatGeom(m, { back: true })
  const wFront = gf.bbox.x1 - gf.bbox.x0, wBack = gb.bbox.x1 - gb.bbox.x0
  const gap = 70
  const parts = []
  let x = 0, vbW, vbX
  const vbw = view === 'front' ? wFront : view === 'back' ? wBack : wFront + gap + wBack
  const R = 20 * (vbw / 1520)
  const place = (g, dx, withDims) => `<g transform="translate(${f1(dx)} 0)"><path class="fo" d="${g.outline}"/>${g.stitches.map((s) => `<path class="fs" d="${s}"/>`).join('')}${withDims ? dimsSvg(g, sel, R) : ''}</g>`
  if (view === 'front') { parts.push(place(gf, -gf.bbox.x0, dims)); vbW = wFront }
  else if (view === 'back') { parts.push(place(gb, -gb.bbox.x0, false)); vbW = wBack }
  else { parts.push(place(gf, -gf.bbox.x0, dims)); x = wFront + gap; parts.push(place(gb, x - gb.bbox.x0, false)); vbW = wFront + gap + wBack }
  void vbX
  const y0 = Math.min(gf.bbox.y0, gb.bbox.y0), y1 = Math.max(gf.bbox.y1, gb.bbox.y1)
  return `<svg class="flat" viewBox="0 ${f1(y0)} ${f1(vbW)} ${f1(y1 - y0)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="티셔츠 앞·뒤 도식">${parts.join('')}</svg>`
}

// 아카이브 비교: 어떤 치수가 바뀌면 어떤 변을 빨강으로 칠하는가
export const CMP_KEYS = [
  ['chestHalf', '가슴단면', 'side'], ['shoulder', '어깨너비', 'shoulder'], ['length', '총장', 'hem'], ['hemHalf', '밑단단면', 'hem'],
  ['bicepsHalf', '소매통', 'under'], ['sleeveLength', '소매길이', 'sleeveTop'], ['sleeveOpeningHalf', '소매단', 'open'],
]
const OUT = { shoulder: [0, -1], side: [1, 0], hem: [0, 1], sleeveTop: [0.6, -0.8], under: [0.7, 0.7], open: [1, 0.3] }
const mid = (pts) => [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2]

/** 아카이브 버전 블록용 미니 도식(40u): 외곽선 하나 + 이전 버전과 다른 변만 빨강 */
export function miniSvg(m, prevM) {
  const g = flatGeom(m), bb = g.bbox
  const red = prevM ? [...new Set(CMP_KEYS.filter(([k]) => Math.abs(m[k] - prevM[k]) > 0.5).map((c) => c[2]))] : []
  const x0 = bb.x0 + 40, w = bb.x1 - bb.x0 - 80, y0 = -20, h = m.length + 40, s = Math.max(w, h)
  return `<svg class="mini" viewBox="${f1(x0 - (s - w) / 2)} ${f1(y0 - (s - h) / 2)} ${f1(s)} ${f1(s)}" aria-hidden="true"><path class="mo" d="${g.outline}"/>${red.map((k) => `<path class="mr" d="${g.groups[k].d}"/>`).join('')}</svg>`
}

/** prev가 없으면 변화 없음. 바뀐 치수(changes)는 [{key,label,group,no}] */
export function compareSvg(prevM, curM, changes) {
  const gc = flatGeom(curM), gp = prevM ? flatGeom(prevM) : null
  const bb = gc.bbox
  const x0 = Math.min(bb.x0, gp ? gp.bbox.x0 : bb.x0) + 30, x1 = Math.max(bb.x1, gp ? gp.bbox.x1 : bb.x1) - 30
  // 위는 어깨 번호 자리만, 아래는 밑단 번호 자리만 남긴다(도식을 캔버스 높이 80%까지 키움, v5 7절)
  const y0 = -64, y1 = Math.max(gc.m.length, gp ? gp.m.length : 0) + 64
  const red = new Set(changes.map((c) => c.group))
  const out = []
  if (gp) out.push(`<path class="po" d="${gp.outline}"/>`)
  out.push(`<path class="co" d="${gc.outline}"/>`)
  for (const k of red) out.push(`<path class="cr" d="${gc.groups[k].d}"/>`)
  const used = {}, R = (x1 - x0) * 0.0175
  for (const c of changes) {
    const g = gc.groups[c.group], o = OUT[c.group], k = (used[c.group] = (used[c.group] ?? -1) + 1)
    const p = mid(g.pts), off = 46
    out.push(circ(p[0] + o[0] * off + (o[1] === 0 || Math.abs(o[0]) < .5 ? k * 30 : 0), p[1] + o[1] * off + (Math.abs(o[0]) >= .5 && o[1] !== 0 ? k * 30 : 0), c.no, R))
  }
  return `<svg class="cmpsvg" viewBox="${f1(x0)} ${f1(y0)} ${f1(x1 - x0)} ${f1(y1 - y0)}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="이전 버전과 비교">${out.join('')}</svg>`
}

/** /api/thumb/N.svg 문자열 → 실측(mm). 썸네일은 조각 윤곽(mm 단위)이라 점 좌표에서 되짚는다 */
export function measuredFromThumb(svgText) {
  const ds = [...svgText.matchAll(/<path d="([^"]+)"[^>]*stroke="#111111"/g)].map((x) => x[1])
  const anchors = (d) => [...d.matchAll(/([MLC])([^MLCZ]*)/g)].map((x) => { const nums = x[2].trim().split(/[\s,]+/).map(Number); return [nums[nums.length - 2], nums[nums.length - 1]] })
  if (ds.length < 3) return null
  const F = anchors(ds[0]), Bk = anchors(ds[1]), S = anchors(ds[2])
  if (F.length < 9 || S.length < 5) return null
  return {
    chestHalf: F[3][0] - F[6][0], length: F[4][1] - F[1][1], shoulder: F[2][0] - F[7][0], hemHalf: F[4][0] - F[5][0], armholeDepth: F[3][1] - F[1][1],
    neckWidth: F[1][0] - F[8][0], frontNeckDepth: F[0][1] - F[1][1], backNeckDepth: Bk[0][1] - Bk[1][1],
    sleeveLength: S[2][1] - S[0][1], bicepsHalf: (S[1][0] - S[4][0]) / 2, sleeveOpeningHalf: (S[2][0] - S[3][0]) / 2,
  }
}
