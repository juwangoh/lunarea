// 12/14 T1 부자재 3D 그리는 층: 패치 포켓 · 플랩 · 라벨(얇은 천 겹) + 단추 · 리벳(원판). 티 · 셔츠 공용.
//  - 시뮬 천이 아니라 그리는 층이다(app/sim-trim.js와 같은 방식): garment.sim(티는 garment 조각) 2D 좌표(mm)의 점을 그 점이 든 천 삼각형의
//    무게중심 좌표로 묶고, 매 프레임 천 위치 · 바깥 법선에서 다시 계산한다 → 천과 같이 움직이고, 시뮬 입력 · 물리 · 정착 해시는 그대로.
//  - 데이터: garment.partsTrim3d(engine/parts/pieces.mjs partsTrim3d). 좌표 = 호스트 조각 좌표(셔츠 frontL · frontR → 닫힌 front, 티 front 그대로)
//  - 겹: z 1 = 천 위 한 겹(포켓 · 라벨), 2 = 그 위(플랩), 3 = 플랩 위 단추. 바깥(out) = 겉, 안(in) = 안쪽 면(라벨)
//  - 색: 포켓 · 플랩 = 원단 재질 값(원단 컬러를 따라간다), 박음질 = 스티치 색. app/sim-view.js colorTargets가 fabricMats · stitchMats를 같이 칠한다
import * as THREE from 'three'

export const PARTS3D = {
  lift: [0, 1.2, 2.4, 2.4],      // 겹별 띄움(mm, 그리는 천 위). 포켓 가장자리는 시접을 접어 넣어 두 겹 ≈ 1~1.5mm
  liftIn: 0.9,                   // 안쪽 면 라벨(천 안쪽으로)
  edgeStep: 3, rings: 6,         // 윤곽 표본 간격 · 안쪽 고리 수(별 모양 다각형 → 고리 삼각형)
  wallShade: 0.62,               // 두께 벽 밝기(원단색 × 값). T2: 0.8 → 0.62(3/4에서 옆면이 한 단 어둡게)
  rollW: 2.2, rollA: 0.2,        // 윗면 가장자리 말림 음영. T2: 1.6/0.1 → 2.2/0.2
  // 바깥 그림자(천 위) · 플랩 아래 그림자(포켓 위). T2: 기본 카메라(전신 약 6.7m, 1mm ≈ 0.6px)에서 읽히게.
  //  a = 둘레 전체, down = 아래 변 쪽 더함(바깥 법선의 아래 성분 × down — 키 조명이 카메라 앞쪽 위라 그림자는 아래로 진다), edge = 윤곽 바로 밖 가는 어두운 단(두 겹 끝)
  shadow: { w: 5, a: 0.26, down: 0.2, edge: { w: 1.1, a: 0.34 } },
  flapShadow: { w: 6, a: 0.22, down: 0.4, edge: { w: 1.2, a: 0.42 } }, // 플랩 아래 변 = 포켓 위에 겹 그림자(플랩과 포켓이 따로 읽히게)
  stitch: { inset: 2, flapTop: 6, on: 2.2, off: 1.3, w: 1.0, lift: 0.35, knit: { on: 1.5, off: 0.62, w: 0.95, gauge: 3.2 } }, // T2: 땀 폭 0.8 → 1.0(니트 0.95)
  button: { h: 1.7, gap: 0.2, color: '#D3D3CE', rough: 0.42 },
  rivet: { h: 2.2, gap: 0.15, color: '#A9A69E', rough: 0.38, metal: 0.45 },
  label: { main: '#202020', care: '#F2F2EE' },
  fade: { near: 2400, far: 6000, min: 0.8 }, // T2: 전신 거리에서도 박음질이 남게 0.45 → 0.8(몸판 기본 박음질 TRIM.stitchFade는 그대로)
  // 좌우(T2): 엔진 2D는 착용자 기준(+x = 착용자 오른쪽, engine/draft/shirt/geometry.mjs frontR 주석 · parts/common.mjs placeOf L = −1).
  //  3D 몸은 z 앞(+) · y 위인 three 오른손 좌표라 착용자 오른쪽 = 세계 −x인데, 대리 조각 x = 세계 x(engine/sim/place.mjs '패턴 x+ = 몸 +x')라
  //  그대로 묶으면 부자재가 좌우 반대(엔진 frontL '좌' 포켓 → 착용자 오른 가슴)에 놓였다. 묶을 때 x를 뒤집고 R/L 조각(소매 · 커프)을 바꾼다.
  //  덧단 그림자(app/sim-trim.js shadowSide = −1)도 같은 이유로 이미 세계 −x를 착용자 오른쪽으로 쓴다. 시뮬 천 · 정착 해시는 그대로
  wearerMirror: true,
}

// ---------- 2D 도구 ----------
const area2 = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1] } return a / 2 }
function dedupe(P) { const out = []; for (const p of P) { const l = out.at(-1); if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.05) out.push(p) } if (out.length > 2 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) < 0.05) out.pop(); return out }
function resample(L, step, closed) {
  const base = closed ? [...L, L[0]] : L, out = []
  for (let i = 0; i < base.length - 1; i++) { const a = base[i], b = base[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / step)); for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]) }
  if (!closed) out.push(base.at(-1))
  return out
}
/** 볼록(또는 거의 볼록) 다각형을 d만큼 안쪽으로(모서리 마이터, CCW 기준 부호는 s) */
function inset(P, d) {
  const s = area2(P) > 0 ? 1 : -1, n = P.length, out = []
  for (let i = 0; i < n; i++) {
    const a = P[(i - 1 + n) % n], p = P[i], b = P[(i + 1) % n]
    const n1 = norm([-(p[1] - a[1]) * s, (p[0] - a[0]) * s]), n2 = norm([-(b[1] - p[1]) * s, (b[0] - p[0]) * s]) // 왼쪽 법선 × s = 안쪽
    const m = norm([n1[0] + n2[0], n1[1] + n2[1]]), c = Math.max(0.35, m[0] * n1[0] + m[1] * n1[1])
    out.push([p[0] + (m[0] * d) / c, p[1] + (m[1] * d) / c])
  }
  return out
}
const norm = (v) => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l] }
/** 선 L 위 점마다 바깥(다각형 밖) 2D 법선 */
function outward(L, sCCW) { return L.map((p, i) => { const a = L[(i - 1 + L.length) % L.length], b = L[(i + 1) % L.length]; return norm([(b[1] - a[1]) * sCCW, -(b[0] - a[0]) * sCCW]) }) }
function walker(L) {
  const cum = [0]; for (let i = 1; i < L.length; i++) cum.push(cum[i - 1] + Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]))
  return { len: cum.at(-1), at(s) { let i = 1; while (i < L.length - 1 && cum[i] < s) i++; const sg = cum[i] - cum[i - 1] || 1, t = Math.min(1, Math.max(0, (s - cum[i - 1]) / sg)); return [L[i - 1][0] + (L[i][0] - L[i - 1][0]) * t, L[i - 1][1] + (L[i][1] - L[i - 1][1]) * t, (L[i][0] - L[i - 1][0]) / sg, (L[i][1] - L[i - 1][1]) / sg] } }
}

// ---------- 단추 · 리벳 모양(돌림체, 축 = +y, 바닥 y = 0) ----------
function buttonGeo(r, h) { // 가장자리가 둥글고 가운데가 살짝 오목한 납작 단추
  const p = [[0, h * 0.62], [r * 0.55, h * 0.66], [r * 0.7, h * 0.9], [r * 0.86, h], [r * 0.97, h * 0.82], [r, h * 0.5], [r * 0.97, h * 0.15], [r * 0.85, 0], [0, 0]]
  return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 32)
}
function rivetGeo(r, h) { // 낮은 돔 머리
  const p = [[0, h]]; for (let k = 1; k <= 8; k++) { const a = (k / 8) * (Math.PI / 2); p.push([Math.sin(a) * r * 0.92, h * (0.25 + 0.75 * Math.cos(a))]) } p.push([r, h * 0.18], [r * 0.95, 0], [0, 0])
  return new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 28)
}

/**
 * @param data garment.partsTrim3d · rest = buildMesh 결과(조각 2D 좌표) · outSign = 점별 바깥 부호 · loc(pi,x,y) = app/sim-trim.js locator
 * @param o { clothMat, knit, uvTile } — clothMat = 천 재질(색 · 결 노멀 · sheen 값을 따라 만든다)
 */
export function createParts3D(data, rest, outSign, loc, o = {}) {
  const pidx = Object.fromEntries(rest.pieces.map((p, i) => [p.id, i]))
  const mir = o.mirror ?? PARTS3D.wearerMirror
  const swapLR = (id) => { const m = /^(.*)([LR])$/.exec(String(id)); return m ? m[1] + (m[2] === 'L' ? 'R' : 'L') : id }
  // 호스트 조각 → 대리 조각: 거울이면 소매R ↔ 소매L처럼 짝을 바꾸고(있을 때), 없으면 L/R을 떼서 닫힌 앞판(front)으로
  const pidxOf = (id) => (mir ? pidx[swapLR(id)] : pidx[id]) ?? pidx[id] ?? pidx[String(id).replace(/[LR]$/, '')]
  const MX = (q) => (mir ? [-q[0], q[1]] : q)
  const log = [], C = PARTS3D
  const B = { a: [], b: [], c: [], w: [], off: [], inside: 0, n: 0 }
  const bind = (pi, x, y, off) => { const r = loc(pi, x, y); B.a.push(r.a); B.b.push(r.b); B.c.push(r.c); B.w.push(r.wa, r.wb, r.wc); B.off.push(off); B.n++; if (r.inside) B.inside++; return B.a.length - 1 }
  // 메쉬 묶음: v = 묶인 점 번호, uv · col(밝기) · alpha
  const mkList = () => ({ v: [], idx: [], uv: [], col: [], alpha: [] })
  const F = mkList(), Lb = { main: mkList(), care: mkList() }, S = mkList(), H = mkList()
  const tile = o.uvTile || 32
  const items = [], discs = []
  const sideSign = (side) => (side === 'in' ? -1 : 1)

  function surfaceMesh(list, pi, P, off, shadeCol = 1) { // 별 모양 다각형 → 고리 삼각형(윗면)
    const ring0 = resample(P, C.edgeStep, true), n = ring0.length
    let cx = 0, cy = 0, a = 0
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length], cr = p[0] * q[1] - q[0] * p[1]; a += cr; cx += (p[0] + q[0]) * cr; cy += (p[1] + q[1]) * cr }
    cx /= 3 * a; cy /= 3 * a
    const K = C.rings, base = list.v.length
    for (let k = 0; k < K; k++) { const t = 1 - k / K; for (const p of ring0) { const x = cx + (p[0] - cx) * t, y = cy + (p[1] - cy) * t; list.v.push(bind(pi, x, y, off)); list.uv.push(x / tile, y / tile); list.col.push(shadeCol); list.alpha.push(1) } }
    list.v.push(bind(pi, cx, cy, off)); list.uv.push(cx / tile, cy / tile); list.col.push(shadeCol); list.alpha.push(1)
    const ctr = base + K * n
    for (let k = 0; k < K - 1; k++) for (let i = 0; i < n; i++) { const a0 = base + k * n + i, a1 = base + k * n + ((i + 1) % n), b0 = a0 + n, b1 = a1 + n; list.idx.push(a0, a1, b0, a1, b1, b0) }
    for (let i = 0; i < n; i++) list.idx.push(base + (K - 1) * n + i, base + (K - 1) * n + ((i + 1) % n), ctr)
    return ring0
  }
  function wall(pi, ring, off0, off1) { // 두께: 윤곽을 따라 천 → 윗면 띠(어둡게)
    const base = F.v.length, n = ring.length
    for (const p of ring) { F.v.push(bind(pi, p[0], p[1], off0), bind(pi, p[0], p[1], off1)); F.uv.push(p[0] / tile, p[1] / tile, p[0] / tile, p[1] / tile + 0.02); F.col.push(C.wallShade * 0.92, C.wallShade); F.alpha.push(1, 1) }
    for (let i = 0; i < n; i++) { const a0 = base + 2 * i, a1 = base + 2 * ((i + 1) % n); F.idx.push(a0, a1, a0 + 1, a1, a1 + 1, a0 + 1) }
  }
  function shade(pi, L, nrm, w, a0, off, closed) { // 투명 검정 띠(꼭짓점 알파): L에서 nrm 쪽으로 w. a0 = 수 또는 점별 배열
    const base = H.v.length, n = L.length
    L.forEach((p, i) => { H.v.push(bind(pi, p[0], p[1], off), bind(pi, p[0] + nrm[i][0] * w, p[1] + nrm[i][1] * w, off)); H.alpha.push(Array.isArray(a0) ? a0[i] : a0, 0) })
    for (let i = 0; i < (closed ? n : n - 1); i++) { const a = base + 2 * i, b = base + 2 * ((i + 1) % n); H.idx.push(a, b, a + 1, b, b + 1, a + 1) }
  }
  function dashes(id, pi, L, off, st) { // 박음질 점선(띠 사각형)
    const W = walker(L), per = st.on + st.off, hw = st.w / 2; let k = 0
    for (let s = st.off / 2; s + st.on <= W.len - st.off / 2 + 1e-6; s += per) {
      const p0 = W.at(s), p1 = W.at(s + st.on), base = S.v.length
      for (const [p, q] of [[p0, -hw], [p0, hw], [p1, -hw], [p1, hw]]) S.v.push(bind(pi, p[0] - p[3] * q, p[1] + p[2] * q, off))
      S.idx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3); k++
    }
    return k
  }

  // ---- 천 겹(포켓 · 플랩 · 라벨) ----
  for (const it of data?.items || []) {
    const pi = pidxOf(it.piece)
    if (pi == null) { log.push(`${it.id}: 3D 조각 ${it.piece} 없음`); continue }
    const P = dedupe(it.outline.map(MX))
    if (P.length < 3) { log.push(`${it.id}: 윤곽 점 부족`); continue }
    const sg = sideSign(it.side), z = it.z || 1, off = sg * (sg > 0 ? C.lift[z] : C.liftIn), b0 = B.n, in0 = B.inside
    const sCCW = area2(P) > 0 ? 1 : -1
    const rec = { id: it.id, partId: it.partId, kind: it.kind, piece: rest.pieces[pi].id, side: it.side, z, stitches: 0 }
    if (it.kind === 'label') { surfaceMesh(Lb[it.tone === 'care' ? 'care' : 'main'], pi, P, off); rec.points = B.n - b0; rec.inside = (B.inside - in0) / Math.max(1, B.n - b0); items.push(rec); continue }
    const ring = surfaceMesh(F, pi, P, off)
    wall(pi, ring, sg * (z === 2 ? C.lift[1] * 0.5 : 0.1), off)
    // 그림자: 포켓 = 둘레 바깥 천 위 · 플랩 = 아래 · 옆(포켓 윗면 높이)
    const out = outward(ring, sCCW), sh = z === 2 ? C.flapShadow : C.shadow, so = z === 2 ? C.lift[1] + 0.15 : 0.3
    // 조각 좌표 y는 아래가 + → 바깥 법선 y 성분이 +면 아래 변(그림자가 지는 쪽)
    shade(pi, ring, out, sh.w, out.map(([, y]) => sh.a + sh.down * Math.max(0, y)), so, true)
    shade(pi, ring, out, sh.edge.w, sh.edge.a, so + 0.05, true) // 윤곽 바로 밖 가는 단(겹 끝이 선으로 읽히게)
    shade(pi, ring, out.map(([x, y]) => [-x, -y]), C.rollW, C.rollA, off + 0.05, true) // 윗면 가장자리 말림
    // 박음질: 위 변(top = 윤곽 0 → 1)을 뺀 세 변 + 포켓 윗단 접어박기 · 플랩 윗변 눌러박기
    const kn = o.knit && it.kind === 'patch', st = kn ? { ...C.stitch, ...C.stitch.knit } : C.stitch
    const ins = inset(P, C.stitch.inset)
    const open = [...ins.slice(1), ins[0]] // 1 → … → 마지막 → 0 (위 변 0→1 빼고)
    rec.stitches += dashes(`${it.id}.edge`, pi, resample(open, 1.5, false), off + C.stitch.lift, st)
    if (it.top) {
      const [t0, t1] = it.top.map(MX), d = norm([t1[0] - t0[0], t1[1] - t0[1]]), nIn = [-d[1] * sCCW, d[0] * sCCW] // 위 변에서 안쪽(아래)
      const line = (depth) => { const a = [t0[0] + nIn[0] * depth + d[0] * C.stitch.inset, t0[1] + nIn[1] * depth + d[1] * C.stitch.inset], b = [t1[0] + nIn[0] * depth - d[0] * C.stitch.inset, t1[1] + nIn[1] * depth - d[1] * C.stitch.inset]; return resample([a, b], 1.5, false) }
      if (it.kind === 'patch') { const h = Math.max(6, (it.hemMm || 13) - 2); rec.stitches += dashes(`${it.id}.hem`, pi, line(h), off + C.stitch.lift, st); if (kn) rec.stitches += dashes(`${it.id}.hem2`, pi, line(h - C.stitch.knit.gauge), off + C.stitch.lift, st) }
      else rec.stitches += dashes(`${it.id}.top`, pi, line(C.stitch.flapTop), off + C.stitch.lift, st)
    }
    rec.points = B.n - b0; rec.inside = +((B.inside - in0) / Math.max(1, B.n - b0)).toFixed(3)
    items.push(rec)
  }
  // ---- 원판(단추 · 리벳) ----
  for (const d of data?.discs || []) {
    const pi = pidxOf(d.piece)
    if (pi == null) { log.push(`${d.id}: 3D 조각 ${d.piece} 없음`); continue }
    const r = (d.d || 11) / 2, [x, y] = MX(d.at), c = bind(pi, x, y, 0), rim = []
    for (let k = 0; k < 12; k++) { const a = (k / 12) * 2 * Math.PI; rim.push(bind(pi, x + Math.cos(a) * r, y + Math.sin(a) * r, 0)) }
    discs.push({ id: d.id, partId: d.partId, type: d.type, piece: rest.pieces[pi].id, at: [x, y], r, z: d.z || 1, c, rim, pose: null })
  }

  // ---------- three 객체 ----------
  const nB = B.a.length, A = Uint32Array.from(B.a), Bb = Uint32Array.from(B.b), Cc = Uint32Array.from(B.c), Wt = Float32Array.from(B.w), OFF = Float32Array.from(B.off)
  const XP = new Float32Array(nB * 3), XN = new Float32Array(nB * 3)
  const group = new THREE.Group(); group.name = 'parts-3d'; group.userData.noAO = true
  const cm = o.clothMat
  const fixFace = (m) => { m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = dot( vNormal, vViewPosition ) >= 0.0 ? 1.0 : - 1.0;')) } }
  const geoOf = (list, { uv = false, col = false, alpha = false } = {}) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(list.v.length * 3), 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(list.v.length * 3), 3).setUsage(THREE.DynamicDrawUsage))
    if (uv) g.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(list.uv), 2))
    if (col) { const c3 = new Float32Array(list.v.length * 3); list.col.forEach((v, i) => { c3[3 * i] = c3[3 * i + 1] = c3[3 * i + 2] = v }); g.setAttribute('color', new THREE.BufferAttribute(c3, 3)) }
    if (alpha) { const c4 = new Float32Array(list.v.length * 4); list.alpha.forEach((a, i) => { c4[4 * i + 3] = a }); g.setAttribute('color', new THREE.BufferAttribute(c4, 4)) }
    g.setIndex(list.idx); return g
  }
  const meshes = []
  const add = (m, name, order = 0) => { m.name = name; m.frustumCulled = false; m.renderOrder = order; m.userData.noShadow = true; group.add(m); meshes.push(m); return m }
  // 천 겹 재질: 천 재질 값 그대로(결 노멀 · sheen) + 꼭짓점 밝기(두께 벽)
  const fMat = new THREE.MeshPhysicalMaterial({ color: cm?.color?.clone?.() ?? new THREE.Color('#EDEDE9'), roughness: cm?.roughness ?? 0.9, metalness: 0, sheen: cm?.sheen ?? 0.3, sheenRoughness: cm?.sheenRoughness ?? 0.8,
    sheenColor: cm?.sheenColor?.clone?.() ?? new THREE.Color('#ffffff'), side: THREE.DoubleSide, vertexColors: true, ...(cm?.normalMap ? { normalMap: cm.normalMap, normalScale: cm.normalScale.clone() } : {}) })
  if (cm?.envMapIntensity != null) fMat.envMapIntensity = cm.envMapIntensity
  fixFace(fMat)
  const fMesh = F.idx.length ? add(new THREE.Mesh(geoOf(F, { uv: true, col: true }), fMat), 'part-cloth', 0) : null
  const lMats = [], lMeshes = []
  for (const k of ['main', 'care']) if (Lb[k].idx.length) { const m = new THREE.MeshStandardMaterial({ color: C.label[k], roughness: 0.75, metalness: 0, side: THREE.DoubleSide }); fixFace(m); lMats.push(m); lMeshes.push([add(new THREE.Mesh(geoOf(Lb[k]), m), 'part-label-' + k, 0), Lb[k]]) }
  const hMat = new THREE.MeshBasicMaterial({ color: '#000000', vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide })
  const hMesh = H.idx.length ? add(new THREE.Mesh(geoOf(H, { alpha: true }), hMat), 'part-shade', 1) : null
  const sMat = new THREE.MeshStandardMaterial({ color: o.stitchColor || '#9E9E98', roughness: 0.95, metalness: 0, side: THREE.DoubleSide, transparent: true, depthWrite: false })
  const sMesh = S.idx.length ? add(new THREE.Mesh(geoOf(S), sMat), 'part-stitch', 2) : null
  const ctr = new THREE.Vector3()
  if (sMesh) sMesh.onBeforeRender = (_r, _s, cam) => { const f = C.fade, d = cam.position.distanceTo(ctr), t = Math.min(1, Math.max(0, (d - f.near) / (f.far - f.near))); sMat.opacity = 1 - (1 - f.min) * t }
  const discMesh = {}
  for (const type of ['button', 'rivet']) {
    const list = discs.filter((d) => d.type === type); if (!list.length) continue
    const S0 = type === 'button' ? C.button : C.rivet, r0 = Math.max(...list.map((d) => d.r))
    const g = type === 'button' ? buttonGeo(r0, S0.h) : rivetGeo(r0, S0.h)
    const m = new THREE.MeshStandardMaterial({ color: S0.color, roughness: S0.rough, metalness: S0.metal || 0 })
    const im = new THREE.InstancedMesh(g, m, list.length); im.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    discMesh[type] = { mesh: add(im, 'part-' + type + 's', 0), list, r0, h: S0.h, gap: S0.gap }
  }

  // 환경맵 세기: 무대(app/studio.js mark)가 천 재질에 나중에 값을 넣는다(천 0.16) → 그릴 때마다 천 재질 값을 따른다(종이 무대에서 포켓만 하얗게 뜨지 않게)
  const envMats = [fMat, ...lMats, ...Object.values(discMesh).map((d) => d.mesh.material)]
  const syncEnv = () => { const e = cm?.envMapIntensity; if (e == null) return; for (const m of envMats) if (m.envMapIntensity !== e) m.envMapIntensity = e }
  for (const m of meshes) m.onBeforeRender = ((prev) => (...a) => { syncEnv(); prev?.(...a) })(m.onBeforeRender === THREE.Object3D.prototype.onBeforeRender ? null : m.onBeforeRender)
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), nv = new THREE.Vector3(), pv = new THREE.Vector3(), sc = new THREE.Vector3()
  const ph = [0, 0, 0]
  const stats = { items: items.length, discs: discs.length, points: nB, inside: nB ? +(B.inside / nB).toFixed(3) : 1, clothTris: F.idx.length / 3, stitchQuads: S.idx.length / 6, shadeQuads: H.idx.length / 6, frames: 0, updMs: 0, updMaxMs: 0, log }
  let last = null
  function update(P, N, phong = null) {
    const t0 = performance.now(); last = { P, N, phong }
    for (let i = 0; i < nB; i++) {
      const a = 3 * A[i], b = 3 * Bb[i], c = 3 * Cc[i], wa = Wt[3 * i], wb = Wt[3 * i + 1], wc = Wt[3 * i + 2], s = outSign ? outSign[A[i]] : 1
      let nx = (wa * N[a] + wb * N[b] + wc * N[c]) * s, ny = (wa * N[a + 1] + wb * N[b + 1] + wc * N[c + 1]) * s, nz = (wa * N[a + 2] + wb * N[b + 2] + wc * N[c + 2]) * s
      const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l
      XN[3 * i] = nx; XN[3 * i + 1] = ny; XN[3 * i + 2] = nz
      if (phong) { phong(A[i], Bb[i], Cc[i], wa, wb, wc, P, N, ph); XP[3 * i] = ph[0]; XP[3 * i + 1] = ph[1]; XP[3 * i + 2] = ph[2] }
      else { XP[3 * i] = wa * P[a] + wb * P[b] + wc * P[c]; XP[3 * i + 1] = wa * P[a + 1] + wb * P[b + 1] + wc * P[c + 1]; XP[3 * i + 2] = wa * P[a + 2] + wb * P[b + 2] + wc * P[c + 2] }
    }
    const put = (mesh, list, flipN = 1) => {
      if (!mesh) return
      const p = mesh.geometry.attributes.position.array, n = mesh.geometry.attributes.normal.array
      for (let k = 0; k < list.v.length; k++) { const i = list.v[k], o2 = OFF[i]; p[3 * k] = XP[3 * i] + XN[3 * i] * o2; p[3 * k + 1] = XP[3 * i + 1] + XN[3 * i + 1] * o2; p[3 * k + 2] = XP[3 * i + 2] + XN[3 * i + 2] * o2; n[3 * k] = XN[3 * i] * flipN; n[3 * k + 1] = XN[3 * i + 1] * flipN; n[3 * k + 2] = XN[3 * i + 2] * flipN }
      mesh.geometry.attributes.position.needsUpdate = true; mesh.geometry.attributes.normal.needsUpdate = true
    }
    put(fMesh, F); put(hMesh, H); put(sMesh, S); for (const [m, L] of lMeshes) put(m, L, -1)
    if (stats.frames === 0 && nB) { ctr.set(0, 0, 0); for (let i = 0; i < nB; i++) ctr.x += XP[3 * i] / nB, ctr.y += XP[3 * i + 1] / nB, ctr.z += XP[3 * i + 2] / nB }
    for (const type in discMesh) {
      const D = discMesh[type]
      D.list.forEach((bn, k) => {
        const c = bn.c, c0 = [XP[3 * c], XP[3 * c + 1], XP[3 * c + 2]]
        let n = [0, 0, 0]
        for (let j = 0; j < bn.rim.length; j++) { const i = bn.rim[j], i2 = bn.rim[(j + 1) % bn.rim.length]; const ux = XP[3 * i] - c0[0], uy = XP[3 * i + 1] - c0[1], uz = XP[3 * i + 2] - c0[2], vx = XP[3 * i2] - c0[0], vy = XP[3 * i2 + 1] - c0[1], vz = XP[3 * i2 + 2] - c0[2]; n[0] += uy * vz - uz * vy; n[1] += uz * vx - ux * vz; n[2] += ux * vy - uy * vx }
        const nl = Math.hypot(...n), sd = n[0] * XN[3 * c] + n[1] * XN[3 * c + 1] + n[2] * XN[3 * c + 2]
        n = nl > 1e-9 ? n.map((v) => (v / nl) * (sd < 0 ? -1 : 1)) : [XN[3 * c], XN[3 * c + 1], XN[3 * c + 2]]
        let lift = 0
        for (const i of bn.rim) lift = Math.max(lift, (XP[3 * i] - c0[0]) * n[0] + (XP[3 * i + 1] - c0[1]) * n[1] + (XP[3 * i + 2] - c0[2]) * n[2])
        const h = lift + C.lift[bn.z] + D.gap
        pv.set(c0[0] + n[0] * h, c0[1] + n[1] * h, c0[2] + n[2] * h); nv.set(n[0], n[1], n[2]); q.setFromUnitVectors(up, nv)
        const s2 = bn.r / D.r0; sc.set(s2, 1, s2); m4.compose(pv, q, sc); D.mesh.setMatrixAt(k, m4)
        bn.pose = { c: [pv.x, pv.y, pv.z], n, lift: h }
      })
      D.mesh.instanceMatrix.needsUpdate = true
    }
    const dt = performance.now() - t0
    stats.frames++; stats.updMs = +(stats.updMs + (dt - stats.updMs) / Math.min(stats.frames, 30)).toFixed(3); stats.updMaxMs = +Math.max(stats.updMaxMs, dt).toFixed(3)
  }
  function dispose() { group.removeFromParent(); for (const m of meshes) { m.geometry.dispose(); m.material.dispose() } }
  if (log.length) console.warn('부자재 3D 층:', log.join(' · '))
  return { group, update, dispose, items, discs, stats, get last() { return last }, fabricMats: fMesh ? [fMat] : [], stitchMats: sMesh ? [sMat] : [], hidden: data?.hidden || [] }
}
