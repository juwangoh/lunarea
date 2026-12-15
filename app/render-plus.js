// R+ 렌더 고급화(docs/plan-1208-final.md 2절 R+, 로그 docs/night-1202-render.md). 그리는 층만: 시뮬 점 위치는 그대로 두고 그 위에 그린다.
//  1. 렌더 전용 세분화: 천 삼각형 하나를 L×L 작은 삼각형으로 나누고, 새 점은 Phong 테셀레이션(Boubekeur & Alexa 2008, α = 3/4)으로
//     꼭짓점 법선 평면 쪽으로 휘게 놓는다. 원래 시뮬 점은 그대로(위치·법선 불변). 변 위의 점은 그 변 두 끝만으로 정해져 이웃 삼각형·솔기 건너편과 틈이 없다.
//     날카로운 접힘(두 끝 법선 각이 큼)은 α를 0으로 내려 휘지 않게 한다(접힘선 유지).
//  3. 원단 결 노멀맵: 니트(싱글 저지) 절차 생성. 우븐(평직)은 app/sim-trim.js wovenNormalMap
//  4. 솔기 퍼커링: 조각 2D 좌표에서 솔기까지 거리 d·솔기 방향 길이 s를 점 속성으로 → 셰이더에서 높이 h(d, s)의 기울기로 법선을 흔든다(범프)
//  5. 천 끝 두께: 열린 변(밑단·소매단·넥밴드 위 변처럼 솔기가 아닌 변)에 원단 두께만큼 안쪽으로 띠를 붙인다
import * as THREE from 'three'

// 미감·성능 값(근거 없는 값은 [튜닝])
export const RPLUS = {
  L: 3,                          // 세분화 단계: 삼각형 하나 → 9개. 몸판 메쉬 17.8mm → 약 6mm [튜닝: 4는 점 1.8배, 화면 차이 작음]
  alpha: 0.75,                   // Phong 테셀레이션 모양 계수(원 논문 권장 3/4)
  crease: [0.5, 0.8],            // 두 끝 법선 내적이 0.5(60°) 이하면 휘지 않음, 0.8(37°) 이상이면 α 그대로 [튜닝]
  pucker: { woven: 0.32, knit: 0.12, width: 5, wave: 9, fadePx: 0.5, reach: 40 }, // 높이 mm · 솔기에서 퍼지는 폭 mm · 물결 길이 mm [튜닝]
  seamShade: { woven: 0.0, knit: 0.07, width: 3.5 },                               // 솔기 쪽 옅은 음영(셔츠는 sim-trim 음영 띠가 이미 있어 0)
  edge: { layers: 2, tilt: 20 },                                                 // 천 끝 두께 = 원단 두께 × 겹(밑단 접어 박기 2겹)[가정]
}

// ---------- 1. 세분화 ----------
/**
 * 천 메쉬(tris, 점 n개) → 그리는 메쉬. 점 i < n은 원래 점 그대로, 그 뒤는 변 위·삼각형 안 새 점.
 * 반환 { geo, update(P, N), phong(a,b,c,wa,wb,wc,P,N,out), lerpAttr(src, k) , openEdges }
 */
export function smoothSurface(tris, n, { L = RPLUS.L, welded = null } = {}) {
  const edgeId = new Map(), edges = [] // 변(작은 번호, 큰 번호) → 변 번호, 변 위 새 점 시작 번호
  const key = (a, b) => (a < b ? a * 1048576 + b : b * 1048576 + a)
  let nv = n
  const triCount = tris.length / 3
  const edgeUse = []
  for (let t = 0; t < triCount; t++) for (let k = 0; k < 3; k++) {
    const a = tris[3 * t + k], b = tris[3 * t + ((k + 1) % 3)], kk = key(a, b)
    let e = edgeId.get(kk)
    if (e === undefined) { e = edges.length; edgeId.set(kk, e); edges.push([Math.min(a, b), Math.max(a, b), nv, t]); edgeUse.push(0); nv += L - 1 }
    edgeUse[e]++
  }
  const inner = ((L - 1) * (L - 2)) / 2
  const faceStart = nv; nv += triCount * inner
  // 점마다 (a, b, c, u, v, w): 위치 = 무게중심 + Phong 보정
  const VA = new Uint32Array(nv), VB = new Uint32Array(nv), VC = new Uint32Array(nv), VW = new Float32Array(nv * 3)
  for (let i = 0; i < n; i++) { VA[i] = VB[i] = VC[i] = i; VW[3 * i] = 1 }
  for (const [x, y, s] of edges) for (let k = 1; k < L; k++) { const i = s + k - 1; VA[i] = x; VB[i] = y; VC[i] = x; VW[3 * i] = 1 - k / L; VW[3 * i + 1] = k / L }
  const out = []
  const idOf = (t, a, b, c, i, j) => { // 삼각형 t 안 격자 (i: b쪽, j: c쪽)
    const l = L - i - j
    if (i === 0 && j === 0) return a
    if (i === L) return b
    if (j === L) return c
    const onEdge = (p, q, k) => { const e = edges[edgeId.get(key(p, q))]; return p === e[0] ? e[2] + k - 1 : e[2] + (L - k) - 1 } // p→q로 k/L
    if (j === 0) return onEdge(a, b, i)
    if (i === 0) return onEdge(a, c, j)
    if (l === 0) return onEdge(b, c, j)
    // 안쪽 점: i ≥ 1, j ≥ 1, l ≥ 1
    let o = 0; for (let ii = 1; ii < i; ii++) o += L - ii - 1
    const id = faceStart + t * inner + o + (j - 1)
    VA[id] = a; VB[id] = b; VC[id] = c; VW[3 * id] = l / L; VW[3 * id + 1] = i / L; VW[3 * id + 2] = j / L
    return id
  }
  for (let t = 0; t < triCount; t++) {
    const a = tris[3 * t], b = tris[3 * t + 1], c = tris[3 * t + 2]
    for (let i = 0; i < L; i++) for (let j = 0; j < L - i; j++) {
      const p0 = idOf(t, a, b, c, i, j), p1 = idOf(t, a, b, c, i + 1, j), p2 = idOf(t, a, b, c, i, j + 1)
      out.push(p0, p1, p2)
      if (i + j < L - 1) out.push(p1, idOf(t, a, b, c, i + 1, j + 1), p2)
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage))
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage))
  geo.setIndex(new THREE.BufferAttribute(nv > 65535 ? Uint32Array.from(out) : Uint16Array.from(out), 1))
  const [cLo, cHi] = RPLUS.crease
  const edgeAlpha = (P, N, a, b) => { // 접힘이면 0
    const d = N[3 * a] * N[3 * b] + N[3 * a + 1] * N[3 * b + 1] + N[3 * a + 2] * N[3 * b + 2]
    const t = Math.min(1, Math.max(0, (d - cLo) / (cHi - cLo)))
    return RPLUS.alpha * t * t * (3 - 2 * t)
  }
  // 변 (a,b)의 Phong 보정 벡터 D = (d·nb)nb − (d·na)na, d = Pb − Pa (법선 부호와 무관)
  const D = new Float64Array(3)
  const edgeD = (P, N, a, b) => {
    const dx = P[3 * b] - P[3 * a], dy = P[3 * b + 1] - P[3 * a + 1], dz = P[3 * b + 2] - P[3 * a + 2]
    const sb = dx * N[3 * b] + dy * N[3 * b + 1] + dz * N[3 * b + 2], sa = dx * N[3 * a] + dy * N[3 * a + 1] + dz * N[3 * a + 2]
    const al = edgeAlpha(P, N, a, b)
    D[0] = al * (sb * N[3 * b] - sa * N[3 * a]); D[1] = al * (sb * N[3 * b + 1] - sa * N[3 * a + 1]); D[2] = al * (sb * N[3 * b + 2] - sa * N[3 * a + 2])
  }
  /** 무게중심 좌표 점의 Phong 위치(그리는 층 sim-trim이 세분화된 면 위에 놓이도록 같은 식을 쓴다) */
  function phong(a, b, c, u, v, w, P, N, o) {
    o[0] = u * P[3 * a] + v * P[3 * b] + w * P[3 * c]; o[1] = u * P[3 * a + 1] + v * P[3 * b + 1] + w * P[3 * c + 1]; o[2] = u * P[3 * a + 2] + v * P[3 * b + 2] + w * P[3 * c + 2]
    if (u * v > 0 && a !== b) { edgeD(P, N, a, b); const k = u * v; o[0] += k * D[0]; o[1] += k * D[1]; o[2] += k * D[2] }
    if (v * w > 0 && b !== c) { edgeD(P, N, b, c); const k = v * w; o[0] += k * D[0]; o[1] += k * D[1]; o[2] += k * D[2] }
    if (w * u > 0 && c !== a) { edgeD(P, N, c, a); const k = w * u; o[0] += k * D[0]; o[1] += k * D[1]; o[2] += k * D[2] }
    return o
  }
  const tmp = [0, 0, 0]
  function update(P, N) {
    const RP = geo.attributes.position.array, RN = geo.attributes.normal.array
    RP.set(P.subarray ? P.subarray(0, 3 * n) : P.slice(0, 3 * n)); RN.set(N.subarray ? N.subarray(0, 3 * n) : N.slice(0, 3 * n))
    for (let i = n; i < nv; i++) {
      const a = VA[i], b = VB[i], c = VC[i], u = VW[3 * i], v = VW[3 * i + 1], w = VW[3 * i + 2]
      phong(a, b, c, u, v, w, P, N, tmp)
      RP[3 * i] = tmp[0]; RP[3 * i + 1] = tmp[1]; RP[3 * i + 2] = tmp[2]
      let x = u * N[3 * a] + v * N[3 * b] + w * N[3 * c], y = u * N[3 * a + 1] + v * N[3 * b + 1] + w * N[3 * c + 1], z = u * N[3 * a + 2] + v * N[3 * b + 2] + w * N[3 * c + 2]
      const l = Math.hypot(x, y, z) || 1; RN[3 * i] = x / l; RN[3 * i + 1] = y / l; RN[3 * i + 2] = z / l
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true
  }
  /** 원래 점 속성(점마다 k개) → 세분화 점 속성(무게중심 보간) */
  function lerpAttr(src, k) {
    const o = new Float32Array(nv * k)
    for (let i = 0; i < nv; i++) for (let q = 0; q < k; q++) o[k * i + q] = VW[3 * i] * src[k * VA[i] + q] + VW[3 * i + 1] * src[k * VB[i] + q] + VW[3 * i + 2] * src[k * VC[i] + q]
    return o
  }
  // 열린 변: 삼각형 하나에만 속하고, 두 끝이 모두 솔기(잇기 무리)인 변은 뺀다(솔기 변)
  const openEdges = []
  edges.forEach((e, k) => {
    if (edgeUse[k] !== 1) return
    if (welded && welded[e[0]] && welded[e[1]]) return
    const t = e[3], tri = [tris[3 * t], tris[3 * t + 1], tris[3 * t + 2]], c = tri.find((x) => x !== e[0] && x !== e[1])
    const pts = [e[0]]; for (let q = 1; q < L; q++) pts.push(e[2] + q - 1); pts.push(e[1])
    openEdges.push({ a: e[0], b: e[1], c, pts })
  })
  return { geo, update, phong, lerpAttr, openEdges, nv, n }
}

// ---------- 5. 천 끝 두께 띠 ----------
/** 열린 변을 따라 원단 두께만큼 안쪽(몸 쪽)으로 내린 띠. surf = smoothSurface 결과, outSign = 점마다 바깥 부호 */
export function edgeBand(surf, outSign, thick, attrs = {}) {
  const segs = surf.openEdges, list = []
  for (const s of segs) for (let q = 0; q + 1 < s.pts.length; q++) list.push([s.pts[q], s.pts[q + 1], s.c, s.a])
  const nq = list.length
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nq * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage))
  geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nq * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage))
  const idx = []; for (let k = 0; k < nq; k++) { const o = 4 * k; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2) }
  geo.setIndex(idx)
  for (const [name, [src, k]] of Object.entries(attrs)) { // uv·솔기 속성: 띠의 위 점 값을 그대로
    const a = new Float32Array(nq * 4 * k)
    list.forEach(([p, q], j) => { for (let r = 0; r < k; r++) { a[(4 * j) * k + r] = a[(4 * j + 2) * k + r] = src[k * p + r]; a[(4 * j + 1) * k + r] = a[(4 * j + 3) * k + r] = src[k * q + r] } })
    geo.setAttribute(name, new THREE.BufferAttribute(a, k))
  }
  function update(RP, RN, P) {
    const pos = geo.attributes.position.array, nrm = geo.attributes.normal.array
    list.forEach(([p, q, c, a], j) => {
      const s = outSign ? outSign[a] : 1
      const tx = RP[3 * q] - RP[3 * p], ty = RP[3 * q + 1] - RP[3 * p + 1], tz = RP[3 * q + 2] - RP[3 * p + 2], tl = Math.hypot(tx, ty, tz) || 1
      for (const [r, v] of [[0, p], [1, q]]) {
        const nx = RN[3 * v] * s, ny = RN[3 * v + 1] * s, nz = RN[3 * v + 2] * s
        // 띠 법선 = 변 바깥(삼각형 맞은편 점에서 멀어지는 쪽), 변 방향·천 법선 성분은 뺀다
        let ox = RP[3 * v] - P[3 * c], oy = RP[3 * v + 1] - P[3 * c + 1], oz = RP[3 * v + 2] - P[3 * c + 2]
        const dt = (ox * tx + oy * ty + oz * tz) / (tl * tl); ox -= tx * dt; oy -= ty * dt; oz -= tz * dt
        const dn = ox * nx + oy * ny + oz * nz; ox -= nx * dn; oy -= ny * dn; oz -= nz * dn
        let ol = Math.hypot(ox, oy, oz) || 1
        // 띠 법선 ≈ 천 겉 법선(tilt 20: 변 바깥 성분은 5%만). 띠가 바깥을 보면 1mm 띠가 옆으로 서는 곳(소매단 안쪽)에서 검은 점선·외곽선처럼 보였다(sim-stains 외톨이 점 2회) → 두께는 실루엣으로만 보이고 음영은 옆 천과 같게
        const kt = RPLUS.edge.tilt; ox = ox / ol + nx * kt; oy = oy / ol + ny * kt; oz = oz / ol + nz * kt; ol = Math.hypot(ox, oy, oz) || 1
        const top = 4 * j + r, bot = 4 * j + 2 + r
        pos[3 * top] = RP[3 * v]; pos[3 * top + 1] = RP[3 * v + 1]; pos[3 * top + 2] = RP[3 * v + 2]
        pos[3 * bot] = RP[3 * v] - nx * thick; pos[3 * bot + 1] = RP[3 * v + 1] - ny * thick; pos[3 * bot + 2] = RP[3 * v + 2] - nz * thick
        for (const o of [top, bot]) { nrm[3 * o] = ox / ol; nrm[3 * o + 1] = oy / ol; nrm[3 * o + 2] = oz / ol }
      }
    })
    geo.attributes.position.needsUpdate = true; geo.attributes.normal.needsUpdate = true
  }
  return { geo, update, quads: nq }
}

// ---------- 4. 솔기 거리 속성 ----------
/** rest(buildMesh 결과) → 점마다 [솔기까지 거리 d(mm), 솔기 방향 길이 s(mm)]. 솔기에서 reach 넘게 먼 점은 d = reach */
export function seamField(rest, reach = RPLUS.pucker.reach) {
  const R = rest.rest, n = rest.n, onSeam = new Uint8Array(n)
  for (const s of rest.seams) for (const v of s.pairs) onSeam[v] = 1
  // 솔기 변: 변 점 대부분이 솔기 짝에 든 변. 변을 따라 길이 s와 방향(2D)
  const sv = [] // [x, y, s, tx, ty, piece]
  for (const [id, vs] of Object.entries(rest.vtxOfEdge)) {
    if (!vs || vs.length < 2) continue
    let k = 0; for (const v of vs) k += onSeam[v]
    if (k < vs.length * 0.6) continue
    let acc = 0
    for (let q = 0; q < vs.length; q++) {
      const v = vs[q], p = vs[Math.max(0, q - 1)], nx = vs[Math.min(vs.length - 1, q + 1)]
      if (q) acc += Math.hypot(R[2 * v] - R[2 * p], R[2 * v + 1] - R[2 * p + 1])
      let tx = R[2 * nx] - R[2 * p], ty = R[2 * nx + 1] - R[2 * p + 1]; const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l
      sv.push([R[2 * v], R[2 * v + 1], acc, tx, ty, rest.pieceOf[v]])
    }
  }
  const out = new Float32Array(n * 2)
  const cell = reach, grid = new Map(), gk = (pc, i, j) => pc * 1e8 + (i + 5000) * 1e4 + (j + 5000)
  for (const q of sv) { const k = gk(q[5], Math.floor(q[0] / cell), Math.floor(q[1] / cell)); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(q) }
  for (let v = 0; v < n; v++) {
    const x = R[2 * v], y = R[2 * v + 1], pc = rest.pieceOf[v], i0 = Math.floor(x / cell), j0 = Math.floor(y / cell)
    let best = null, bd = reach * reach
    for (let i = i0 - 1; i <= i0 + 1; i++) for (let j = j0 - 1; j <= j0 + 1; j++) for (const q of grid.get(gk(pc, i, j)) || []) {
      const d = (q[0] - x) ** 2 + (q[1] - y) ** 2; if (d < bd) { bd = d; best = q }
    }
    if (best) {
      // 거리 = 솔기 접선에 수직인 성분(점 사이 등간격 재표본 때문에 생기는 물결을 줄임)
      const dx = x - best[0], dy = y - best[1], along = dx * best[3] + dy * best[4]
      out[2 * v] = Math.min(reach, Math.abs(-dx * best[4] + dy * best[3])); out[2 * v + 1] = best[2] + along
    } else { out[2 * v] = reach; out[2 * v + 1] = 0 }
  }
  return out
}

// ---------- 3. 니트(싱글 저지) 노멀 맵 ----------
// 저지 겉면 = 세로 웨일(V자 고리가 세로로 이어진 줄). 게이지 약 1mm(웨일 28/in 안팎, 면 싱글 저지 170g)[근거: research/fabric-01 프리셋 무게대, 정확한 게이지 미측정 → 튜닝]
// 한 올 단위는 전신에서 모아레가 되므로(우븐 1차 실패와 같은 이유) 웨일 줄 + 코스 방향 약한 고리 굴곡 + 실 굵기 흔들림(슬럽)만, 진폭 낮게
export const KNIT = { tileMm: 24, px: 256, wales: 24, normalScale: 0.32, roughness: 0.94, sheen: 0.7, sheenRoughness: 0.75 }
let knitTex = null
export function knitNormalMap() {
  if (knitTex) return knitTex
  const { px: S, wales: W } = KNIT, cw = S / W, courses = Math.round(W * 1.35) // 코스가 웨일보다 촘촘(저지 코스/웨일 비 약 1.3)
  const rnd = (seed) => { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296) }
  const r = rnd(5), slub = Array.from({ length: W }, () => r() - 0.5), rowJ = Array.from({ length: courses }, () => r() - 0.5)
  const hgt = new Float32Array(S * S)
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const u = x / cw, w = Math.floor(u), fu = u - w           // 웨일 안 위치 0..1
    const vq = (y / S) * courses, c = Math.floor(vq), fv = vq - c
    // V자 고리: 웨일 가운데가 들어가고(두 다리 사이) 양옆 다리가 솟음. 코스마다 다리 높이가 조금씩 다름
    const leg = Math.sin(Math.PI * fu * 2) ** 2                // 웨일당 두 다리
    const loop = 0.35 * Math.sin(Math.PI * fv) * Math.sign(fu - 0.5) * (fu - 0.5)
    hgt[y * S + x] = leg * (0.8 + 0.25 * slub[w % W] + 0.12 * rowJ[c % courses]) + loop
  }
  const data = new Uint8Array(S * S * 4), k = 1.1
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const h = (xx, yy) => hgt[((yy + S) % S) * S + ((xx + S) % S)]
    let nx = -(h(x + 1, y) - h(x - 1, y)) * k, ny = -(h(x, y + 1) - h(x, y - 1)) * k, nz = 1
    const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l
    const o = 4 * (y * S + x); data[o] = Math.round((nx * 0.5 + 0.5) * 255); data[o + 1] = Math.round((ny * 0.5 + 0.5) * 255); data[o + 2] = Math.round((nz * 0.5 + 0.5) * 255); data[o + 3] = 255
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 4
  tex.colorSpace = THREE.NoColorSpace; tex.needsUpdate = true
  return (knitTex = tex)
}
export function knitUV(rest) {
  const uv = new Float32Array(rest.n * 2), s = 1 / KNIT.tileMm
  for (let i = 0; i < rest.n; i++) { uv[2 * i] = rest.rest[2 * i] * s; uv[2 * i + 1] = rest.rest[2 * i + 1] * s }
  return uv
}

// ---------- 4. 셰이더: 솔기 퍼커링(범프) + 솔기 음영 ----------
/** MeshPhysicalMaterial.onBeforeCompile 안에서 부른다. kind = 'woven' | 'knit' */
export function patchSeamShader(sh, kind) {
  const P = RPLUS.pucker, A = P[kind] ?? 0, shade = RPLUS.seamShade[kind] ?? 0
  sh.uniforms.uPucker = { value: new THREE.Vector4(A, P.width, P.wave, shade) }
  sh.uniforms.uShadeW = { value: RPLUS.seamShade.width }
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nattribute vec2 seam;\nvarying vec2 vSeam;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSeam = seam;')
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
varying vec2 vSeam; uniform vec4 uPucker; uniform float uShadeW;
// 솔기 퍼커링 높이(mm): 솔기에서 멀어질수록 가우시안으로 줄고, 솔기 방향으로 길이가 조금씩 다른 물결 두 개를 섞는다
float seamH(vec2 sd) {
  float d = sd.x, s = sd.y, w = uPucker.z;
  float fall = exp(-(d * d) / (uPucker.y * uPucker.y));
  float wave = sin(6.2832 * s / w) + 0.45 * sin(6.2832 * s / (w * 0.57) + 1.9) + 0.25 * sin(6.2832 * s / (w * 2.3) + 0.6);
  return uPucker.x * fall * (0.55 + 0.45 * wave);
}
// Mikkelsen(2010) 화면 미분 범프 — three bumpmap_pars_fragment perturbNormalArb와 같은 식
vec3 seamBump(vec3 surf_pos, vec3 surf_norm, vec2 dHdxy, float fd) {
  vec3 vSigmaX = dFdx(surf_pos.xyz); vec3 vSigmaY = dFdy(surf_pos.xyz); vec3 vN = surf_norm;
  vec3 R1 = cross(vSigmaY, vN); vec3 R2 = cross(vN, vSigmaX);
  float fDet = dot(vSigmaX, R1) * fd;
  vec3 vGrad = sign(fDet) * (dHdxy.x * R1 + dHdxy.y * R2);
  return normalize(abs(fDet) * surf_norm - vGrad);
}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{
  // 물결 한 주기가 화면 2픽셀보다 작아지면(전신 먼 거리) 퍼커링을 끈다: 모아레 방지
  float fw = fwidth(vSeam.y) + 1e-4;
  float vis = 1.0 - smoothstep(uPucker.z * 0.18, uPucker.z * 0.45, fw);
  if (uPucker.x > 0.0 && vSeam.x < 3.0 * uPucker.y && vis > 0.0) {
    float h = seamH(vSeam) * vis;
    normal = seamBump(-vViewPosition, normal, vec2(dFdx(h), dFdy(h)), faceDirection);
  }
}`)
    .replace('#include <aomap_fragment>', `#include <aomap_fragment>
{ float sh = uPucker.w * exp(-(vSeam.x * vSeam.x) / (uShadeW * uShadeW)); reflectedLight.indirectDiffuse *= 1.0 - sh; reflectedLight.directDiffuse *= 1.0 - 0.6 * sh; }`)
}
