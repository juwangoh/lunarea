// 옷 자기 충돌: 점-삼각형(두께 thick) 공간 해시. 순수 JS, 새 의존성 없음.
// 제외는 이웃(링 rings, 솔기 짝을 이웃으로 본 그래프)뿐: 앞↔뒤판·같은 조각을 포함한 모든 조각 쌍을 검사한다(엔진 수정 2).
//
// 쪽(점이 삼각형의 앞/뒤 어느 쪽에 있어야 하나)은 "기억"으로 정한다:
//   쌍이 처음 생길 때(서로 thick + margin 안으로 들어올 때, 아직 두께 밖에 떨어져 있을 때)의 기하 쪽을 쓰고,
//   쌍이 이어지는 동안(넓은 검사를 다시 해도) 그 쪽을 그대로 물려준다. 그래서 한 번 넘어간 점도 원래 쪽으로 되돌린다.
//   (엔진 수정 1은 넓은 검사 때마다 쪽을 새로 재서, 넘어간 순간의 잘못된 쪽이 굳었다.)
// 넓은 검사는 마지막 검사 뒤 어떤 점이든 margin/2 이상 움직이면 바로 다시 한다(빠른 봉제 중에도 쌍을 놓치지 않는다).
// 넘어간 점은 deep mm까지 되돌리고, 한 substep 보정량은 maxPush로 묶어 갑자기 튀지 않게 한다.
export const SELF_THICK = 4 // mm

export function createSelfCollider(mesh, { thick = SELF_THICK, cell = 16, every = 60, margin = 6, rings = 2, softRings = 2, softThick = 2, deep: deep0 = 8, settleDeep = null, settleDelay = 0, maxPush = 1.5, collider = null, layerTie = 6, layerCos = 0.3, fineThick = 1.5, velProj = false, fineExclMm = null, fade = 1, omega = 0.5, mu = 0.5, overlapThick = 2.5, edgeThick = 2 } = {}) {
  // fineThick [튜닝: 수치 두께]: 5mm 조각끼리 두께. 4mm(17.8mm 메쉬용)면 깃이 스탠드에서 4mm씩 떠 깃 바깥 변이 둘레가 모자라 늘어났다(최대 63%). substep당 최대 이동 0.67mm(800mm/s ÷ 1200)의 2배 이상
  // 접촉을 이어지게(F 1203, test/out/sim-f): 예전 투영은 점을 삼각형 평면에 내린 자리가 가장자리(무게중심 −0.15)를 넘는 순간 미는 양이 최대 → 0으로 뚝 끊기고,
  //   마찰도 닿기만 하면(눌린 깊이 0이어도) 접선 이동의 절반을 지웠다 → 신축이 끌고 접촉이 되미는 2~3 substep 주기 떨림이 speed99 기준(1mm/s) 언저리에 남아 정착 판정이 1e-9mm 차이로도 뒤집혔다.
  //   fade: 삼각형 밖으로 나간 거리 t에 따라 미는 양을 (1 − t/(fade·두께))로 줄인다(안쪽 1 → 두께만큼 밖에서 0, 연속) [수치: 두께 하나]
  //   mu: 접선 이동은 μ × 이번에 민 깊이까지만 지운다(쿨롱 한도, 누르지 않으면 0). 몸 마찰(solver collide)과 같은 식. 원단 마찰값
  //   omega: 쌍 하나가 한 substep에 고치는 비율(완화) [튜닝 0.5: 0.25·0.5·1 모두 정착, 교차는 0.5가 가장 적음]
  //   overlapThick: 같은 작은 조각끼리(커프 두 날개) 두께 [튜닝: 1.5 → 2.5에서 커프 모서리 교차 6벌 29 → 5건]
  const n = mesh.n, tris = mesh.tris, T = tris.length / 3
  let deep = deep0, deepWait = -1 // settleDelay: 정착 시작 뒤 이만큼 substep은 deep 그대로(봉제 중 꺼 둔 깃·스탠드 쌍이 정착 시작에 남긴 겹침을 먼저 푼다), 그다음 settleDeep.
  // settleDeep(옵션, 기본 null = 그대로): 정착(중력 켬)부터 이 깊이까지만 되돌린다 — run.mjs가 setSettle() 호출
  // 이웃 그래프(변 + 솔기 짝) → 링 rings (평평한 배열)
  const nb = Array.from({ length: n }, () => new Set())
  const link = (a, b) => { nb[a].add(b); nb[b].add(a) }
  for (let t = 0; t < tris.length; t += 3) { link(tris[t], tris[t + 1]); link(tris[t + 1], tris[t + 2]); link(tris[t + 2], tris[t]) }
  for (const s of mesh.seams) if (!s.tack) for (let k = 0; k < s.pairs.length; k += 2) link(s.pairs[k], s.pairs[k + 1])
  // 고정점(tack)은 이웃으로 보지 않는다: 이웃이면 커프 겹침 전체(35mm)가 접촉에서 빠져 두 날개가 서로 뚫고 지나갔다(표준 B 51건)
  // 링 rings 이내는 제외, 그 바깥 softRings 링(솔기 모서리·겨드랑이처럼 천이 접혀 맞물리는 곳)은 얇은 두께 softThick만 지킨다
  const RR = rings + softRings
  const rs = new Uint32Array(n + 1), rl = [], rd = [], rdx = []
  // 이웃 거리(링): 변 한 칸 = 그 조각 간격 / 기본 간격(티셔츠는 모두 1 → 예전 링 수와 같다), 솔기 짝 = 두 조각 중 작은 간격 / 기본 간격.
  // 작은 간격 조각(깃·스탠드·커프 5mm)은 1칸이 0.28링이라 같은 거리(기본 간격 rings링)까지 이웃으로 빼고, 솔기 짝을 건너는 이웃(커프·스탠드 고리 이음, 넥 솔기)도 거리로 뺀다
  const Hb = mesh.h || 17.8, hOfV = (v) => mesh.pieces[mesh.pieceOf[v]].h || Hb
  const cost = (a, b) => Math.min(hOfV(a), hOfV(b)) / Hb
  for (let i = 0; i < n; i++) {
    const dist = new Map([[i, 0]]), q = [i]
    for (let qi = 0; qi < q.length; qi++) {
      const a = q[qi], da = dist.get(a)
      for (const b of nb[a]) { const d = da + cost(a, b); if (d <= RR + 1e-9 && !(dist.get(b) <= d)) { dist.set(b, d); q.push(b) } }
    }
    rs[i] = rl.length; for (const [v, d] of dist) { rl.push(v); rd.push(Math.ceil(d - 1e-6)); if (fineExclMm != null) rdx.push(d) }
  }
  rs[n] = rl.length
  const RL = Uint32Array.from(rl), RD = Uint8Array.from(rd)
  // fineExclMm(옵션, 기본 null = 그대로): 점·삼각형이 서로 다른 촘촘한 조각(깃·스탠드 5mm)인 쌍은 이웃 제외를 링(기본 간격 17.8mm × rings = 35.6mm) 대신 이 거리(mm, 패턴 위 그래프 거리)로,
  //   두께는 fineThick 하나(얇은 두께 구간 없음). 35.6mm면 깃이 롤에서 접혀 스탠드를 덮는 띠(붙임 변에서 ~18mm 안)의 깃↔스탠드 쌍이 모두 빠져 스탠드가 깃을 뚫고 나왔다
  const RDX = fineExclMm != null ? Float32Array.from(rdx) : null, sdepx = RDX ? new Float32Array(n) : null
  // 조각별 메쉬 간격(카라 B단계 ③): 기본 h보다 촘촘한 조각의 점 표시와 같은 조각 안 제외 거리(rings × 기본 h)
  const fineP = new Uint8Array(n), fineExcl = rings * (mesh.h || 17.8)
  // 팔 조각(소매·커프): 둘 다 팔 조각인 쌍은 층 쪽을 몸통 기울기가 아니라 팔까지 넣은 몸 거리 기울기로 정한다(손목의 커프↔소매: 몸통 바깥 방향은 팔 축을 따라 가 쪽이 틀렸고 커프가 떨었다)
  const armV = new Uint8Array(n)
  for (let i = 0; i < n; i++) { const r = mesh.pieces[mesh.pieceOf[i]].role; armV[i] = r === 'cuff' ? 2 : r === 'sleeve' ? 1 : 0 } // 2 = 커프(커프가 낀 쌍만 바꾼다: 티셔츠 소매끼리는 그대로)
  const triOnArm = new Float32Array(T), onStampArm = new Int32Array(T).fill(-1)
  for (let i = 0; i < n; i++) { const pc = mesh.pieces[mesh.pieceOf[i]]; fineP[i] = pc.h && mesh.h && pc.h < mesh.h ? 1 : 0 }
  const sdep = new Uint8Array(n)
  const stamp = new Int32Array(n).fill(-1)
  const mark = new Uint8Array(n) // 이번 substep에 자기 충돌로 밀린 점
  // velProj(밤샘 ① Opus high, 옵션 · 기본 끔): 점마다 이번 substep에 자기 충돌이 민 변위 합. solver가 그 방향 바깥 속도를 지운다(반발 0 접촉 — Müller 2007 PBD 3.4절 속도 갱신)
  const pushV = velProj ? new Float64Array(3 * n) : null
  // 해시
  const TS = 1 << 18, MASK = TS - 1 // 해시 칸 수: 1<<15에서는 칸 충돌로 먼 삼각형 목록이 섞여(점마다 후보 수배) 깃·스탠드 5mm 메쉬에서 넓은 검사가 느렸다
  // 칸별 삼각형 목록: 이번 검사에 닿은 칸만 bCnt(개수)·bOff(시작)를 쓴다(12/1 성능: 칸 26만 개 전체 누적합·복사 대신. 칸 안 순서는 그대로 삼각형 번호 순)
  const bCnt = new Int32Array(TS), bOff = new Int32Array(TS)
  let touched = new Int32Array(1 << 14), nTouched = 0
  let items = new Int32Array(T * 8)
  const hash = (x, y, z) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & MASK
  let age = 1e9, npair = 0, PI = new Int32Array(8192), PT = new Int32Array(8192), PS = new Int8Array(8192), PH = new Float32Array(8192)
  let dbgOn = false
  const dbgPush = new Map() // 진단용: (점·삼각형) → [누른 깊이 합, 횟수, 넘어간 상태로 누른 횟수]
  const dbgSrc = new Map() // 진단용(밤샘 ①): (점·삼각형) → 쪽을 정한 방법 0 기억·1 새 기하·2 층. 동작에는 안 쓴다
  const inv = 1 / cell
  const stats = { rebuilds: 0, kept: 0, fresh: 0, layer: 0, requery: 0 }
  let foldMask = null // 봉제 중: 접어 내린 조각(깃) ↔ 굵은 조각 쌍을 찾지 않는다(run.mjs)
  let fineOn = true // false = 작은 간격 조각(깃·스탠드·커프)끼리·그 조각과의 쌍을 찾지 않는다(봉제 중, run.mjs)
  // 배치 시점 층 열쇠(있으면): 점마다 층 L과 몸통 거리. 몸 바깥 방향은 충돌면 몸통 기울기
  const LO = collider && mesh.layerOf ? mesh.layerOf : null, LD = mesh.layerDist, gq = new Float64Array(3)
  const Xr = new Float64Array(3 * n) // 점마다 마지막으로 쌍을 다시 찾은(또는 삼각형 꼭짓점으로 다시 본) 때 위치
  // 부분 넓은 검사(카라 B단계 ③: 5mm 조각이 촘촘해 넓은 검사 한 번이 ~17ms): 많이 움직인 점(margin/4 초과)과 그 점이 꼭짓점인 삼각형이 닿는 칸의 점만 쌍을 다시 찾고,
  // 나머지 점은 이전 쌍을 그대로 쓴다. 상대 이동 ≤ margin/4(점) + margin/2(꼭짓점) < margin이라 두께 안으로 새로 들어오는 쌍을 놓치지 않는다. every substep마다 전체 검사
  const dirtyV = new Uint8Array(n), bStamp = new Int32Array(TS), PSI = new Int32Array(n + 1), OSI = new Int32Array(n + 1)
  let full = true, OPI = new Int32Array(8192), OPT = new Int32Array(8192), OPS = new Int8Array(8192), OPH = new Float32Array(8192)
  let memo = new Map() // (점, 삼각형) → 쪽: 이어지는 쌍은 쪽을 물려받는다

  const boxBuf = new Int32Array(6 * T), tbBuf = new Float64Array(6 * T), triOn = new Float32Array(T), onStamp = new Int32Array(T).fill(-1)
  // 12/1 성능(결과 같음): 첫 훑기에서 칸 해시를 cellH에 적어 두고 두 번째 훑기는 그대로 읽는다(같은 순서). fill은 매번 새로 만들지 않는다
  let cellH = new Int32Array(T * 32)
  const fillBuf = new Int32Array(TS), cellEnd = new Int32Array(T)
  function rebuild(X) {
    stats.rebuilds++
    const isFull = full || age >= every
    full = false
    const m4 = (margin * margin) / 16
    for (let v = 0; v < n; v++) { const q = 3 * v, dx = X[q] - Xr[q], dy = X[q + 1] - Xr[q + 1], dz = X[q + 2] - Xr[q + 2]; dirtyV[v] = isFull || dx * dx + dy * dy + dz * dz > m4 ? 1 : 0 }
    // 이전 쌍을 옆 버퍼로(깨끗한 점은 그대로 옮긴다)
    { let t1 = OPI; OPI = PI; PI = t1; t1 = OPT; OPT = PT; PT = t1; const t2 = OPS; OPS = PS; PS = t2; const t3 = OPH; OPH = PH; PH = t3; OSI.set(PSI) }
    if (PI.length < OPI.length) { PI = new Int32Array(OPI.length); PT = new Int32Array(OPI.length); PS = new Int8Array(OPI.length); PH = new Float32Array(OPI.length) }
    const oldN = npair
    const memoNext = new Map()
    for (let k = 0; k < nTouched; k++) bCnt[touched[k]] = 0
    nTouched = 0
    const lo = margin + thick
    // 삼각형을 상자(+lo)가 닿는 칸에 넣는다: 두 번 훑기(개수 → 채우기). 클로저 없이 직접 돈다(이 부분이 넓은 검사 비용의 대부분)
    const box = boxBuf, tb = tbBuf
    let nh = 0
    for (let t = 0; t < T; t++) {
      const a = 3 * tris[3 * t], b = 3 * tris[3 * t + 1], c = 3 * tris[3 * t + 2], o = 6 * t
      if (!fineOn && fineP[tris[3 * t]]) { box[o] = 1; box[o + 1] = 0; cellEnd[t] = nh; continue } // 빈 상자
      const x0 = Math.min(X[a], X[b], X[c]), x1 = Math.max(X[a], X[b], X[c]), y0 = Math.min(X[a + 1], X[b + 1], X[c + 1]), y1 = Math.max(X[a + 1], X[b + 1], X[c + 1]), z0 = Math.min(X[a + 2], X[b + 2], X[c + 2]), z1 = Math.max(X[a + 2], X[b + 2], X[c + 2])
      tb[o] = x0; tb[o + 1] = x1; tb[o + 2] = y0; tb[o + 3] = y1; tb[o + 4] = z0; tb[o + 5] = z1 // 삼각형 상자(아래 넓은 검사가 다시 계산하지 않게)
      box[o] = Math.floor((x0 - lo) * inv); box[o + 1] = Math.floor((x1 + lo) * inv)
      box[o + 2] = Math.floor((y0 - lo) * inv); box[o + 3] = Math.floor((y1 + lo) * inv)
      box[o + 4] = Math.floor((z0 - lo) * inv); box[o + 5] = Math.floor((z1 + lo) * inv)
      const nc = (box[o + 1] - box[o] + 1) * (box[o + 3] - box[o + 2] + 1) * (box[o + 5] - box[o + 4] + 1)
      if (nh + nc > cellH.length) { const c2 = new Int32Array(Math.max(2 * cellH.length, nh + nc)); c2.set(cellH.subarray(0, nh)); cellH = c2 }
      for (let x = box[o]; x <= box[o + 1]; x++) for (let y = box[o + 2]; y <= box[o + 3]; y++) for (let z = box[o + 4]; z <= box[o + 5]; z++) { const hh = hash(x, y, z); cellH[nh++] = hh; if (bCnt[hh]++ === 0) { if (nTouched >= touched.length) { const t2 = new Int32Array(2 * touched.length); t2.set(touched); touched = t2 } touched[nTouched++] = hh } }
      cellEnd[t] = nh
    }
    let acc = 0
    for (let k = 0; k < nTouched; k++) { const hh = touched[k]; bOff[hh] = acc; fillBuf[hh] = acc; acc += bCnt[hh] }
    if (items.length < acc) items = new Int32Array(acc * 1.5)
    const fill = fillBuf
    const st = stats.rebuilds
    for (let t = 0, q = 0; t < T; t++) {
      const qe = cellEnd[t]
      if (dirtyV[tris[3 * t]] | dirtyV[tris[3 * t + 1]] | dirtyV[tris[3 * t + 2]]) for (; q < qe; q++) { const hh = cellH[q]; items[fill[hh]++] = t; bStamp[hh] = st }
      else for (; q < qe; q++) items[fill[cellH[q]]++] = t
    }
    age = 0
    // 넓은 검사: 이웃이 아니고 가까운 (점, 삼각형) 쌍만 모은다 → 매 substep에는 이 쌍만 정밀 검사
    npair = 0
    const R = thick + margin // 이 거리 안의 쌍만 모은다. 다음 검사까지 점이 margin/2 넘게 움직이지 않으므로 그 사이 두께 안으로 새로 들어오는 쌍은 없다
    for (let i = 0; i < n; i++) {
      PSI[i] = npair
      if (!fineOn && fineP[i]) continue
      const pi = 3 * i, px = X[pi], py = X[pi + 1], pz = X[pi + 2]
      const h = hash(Math.floor(px * inv), Math.floor(py * inv), Math.floor(pz * inv))
      if (!dirtyV[i] && bStamp[h] !== st && oldN) { // 깨끗한 점: 이전 쌍 그대로
        for (let k = OSI[i]; k < OSI[i + 1]; k++) {
          if (npair >= PI.length) grow()
          PI[npair] = OPI[k]; PT[npair] = OPT[k]; PS[npair] = OPS[k]; PH[npair] = OPH[k]
          const key = i * T + OPT[k], sg = memo.get(key); if (sg !== undefined) memoNext.set(key, sg)
          npair++
        }
        continue
      }
      Xr[pi] = px; Xr[pi + 1] = py; Xr[pi + 2] = pz; stats.requery++
      const e = bOff[h] + bCnt[h]
      let stamped = false
      for (let q = bOff[h]; q < e; q++) {
        const t = items[q], o6 = 6 * t
        if (px < tb[o6] - R || px > tb[o6 + 1] + R || py < tb[o6 + 2] - R || py > tb[o6 + 3] + R || pz < tb[o6 + 4] - R || pz > tb[o6 + 5] + R) continue
        const ia = tris[3 * t], ib = tris[3 * t + 1], ic = tris[3 * t + 2]
        if (foldMask && foldMask[mesh.pieceOf[i]] !== foldMask[mesh.pieceOf[ia]] && !(fineP[i] && fineP[ia])) continue
        const a = 3 * ia, b = 3 * ib, c = 3 * ic
        if (!stamped) { for (let k = rs[i]; k < rs[i + 1]; k++) { stamp[RL[k]] = i; sdep[RL[k]] = RD[k] } if (sdepx) stampX(i); stamped = true }
        let near = RR + 1
        if (stamp[ia] === i) near = Math.min(near, sdep[ia])
        if (stamp[ib] === i) near = Math.min(near, sdep[ib])
        if (stamp[ic] === i) near = Math.min(near, sdep[ic])
        let ph = 0
        if (sdepx && (ph = fineXThick(i, ia, ib, ic)) !== 0) { if (ph < 0) continue } else { // fineExclMm(옵션) 쌍이 아니면 예전 그대로
          if (near <= rings) continue
          ph = near <= RR ? softThick : fineP[i] && fineP[ia] ? (mesh.pieceOf[i] === mesh.pieceOf[ia] ? overlapThick : fineThick) : thick // 작은 조각끼리(깃↔스탠드): fineThick
        }
        if (ph < thick) { // 얇은 쌍(작은 조각·이웃): 평면 거리가 두께 + margin을 넘으면 다음 검사까지 닿을 수 없다(작은 조각 메쉬에서 쌍 수를 줄인다)
          const e1x = X[b] - X[a], e1y = X[b + 1] - X[a + 1], e1z = X[b + 2] - X[a + 2], e2x = X[c] - X[a], e2y = X[c + 1] - X[a + 1], e2z = X[c + 2] - X[a + 2]
          const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, pd = (px - X[a]) * nx + (py - X[a + 1]) * ny + (pz - X[a + 2]) * nz, lim = ph + margin
          if (pd * pd > lim * lim * (nx * nx + ny * ny + nz * nz)) continue
          const gx = e1x + e2x, gy = e1y + e2y, gz = e1z + e2z, wx = px - X[a] - gx / 3, wy = py - X[a + 1] - gy / 3, wz = pz - X[a + 2] - gz / 3
          const rr = Math.sqrt(Math.max(gx * gx + gy * gy + gz * gz, (2 * e1x - e2x) ** 2 + (2 * e1y - e2y) ** 2 + (2 * e1z - e2z) ** 2, (2 * e2x - e1x) ** 2 + (2 * e2y - e1y) ** 2 + (2 * e2z - e1z) ** 2)) / 3 + Math.max(lim, deep + 2) // 삼각형 반지름 + 범위: 상자로 남은 옆 점을 더 거른다
          if (wx * wx + wy * wy + wz * wz > rr * rr) continue
        }
        if (npair >= PI.length) grow()
        PH[npair] = ph
        const key = i * T + t
        let sg
        // 배치 시점 층 열쇠(place.mjs)가 정해 주면 그 쪽을 매번 쓴다(새 쌍·이어진 쌍 모두): 층이 높거나(같은 층이면 몸통에서 layerTie mm 넘게 멀었던) 점은
        // 삼각형의 몸 바깥쪽에 있어야 한다. 이어진 쌍의 기억(memo)이 한 번 틀리게 굳으면 겨드랑이 모서리에서 엇갈림이 남았다(어깨선 후속 11/26)
        let ls = 0
        if (LO) {
          const tl = Math.max(LO[ia], LO[ib], LO[ic]), td = (LD[ia] + LD[ib] + LD[ic]) / 3
          const rel = LO[i] !== tl ? (LO[i] > tl ? 1 : -1) : LD[i] > td + layerTie ? 1 : LD[i] < td - layerTie ? -1 : 0
          if (rel) {
            const arm = armV[i] && armV[ia] && armV[ib] && armV[ic] && (armV[i] === 2 || armV[ia] === 2), OS = arm ? onStampArm : onStamp, TO = arm ? triOnArm : triOn
            if (OS[t] !== stats.rebuilds) { // 삼각형마다 한 번(넓은 검사당): 삼각형 법선 · 몸 바깥 방향
              const e1x = X[b] - X[a], e1y = X[b + 1] - X[a + 1], e1z = X[b + 2] - X[a + 2], e2x = X[c] - X[a], e2y = X[c + 1] - X[a + 1], e2z = X[c + 2] - X[a + 2]
              const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, mx = (X[a] + X[b] + X[c]) / 3, my = (X[a + 1] + X[b + 1] + X[c + 1]) / 3, mz = (X[a + 2] + X[b + 2] + X[c + 2]) / 3
              if (arm) collider.sdf(mx, my, mz, gq); else collider.part(0, mx, my, mz, gq)
              TO[t] = (nx * gq[0] + ny * gq[1] + nz * gq[2]) / (Math.hypot(nx, ny, nz) || 1); OS[t] = stats.rebuilds
            }
            const on = TO[t]
            if (Math.abs(on) > layerCos) ls = rel * (on > 0 ? 1 : -1)
          }
        }
        if (!ls) sg = memo.get(key) // 층으로 정하지 못한 쌍만 기억을 쓴다(층 쌍은 매번 층으로: 기억 Map 비용을 줄인다 — 깃·스탠드 5mm 메쉬에서 쌍 7만)
        if (dbgOn) dbgSet(i * T + t, ls ? 2 : sg === undefined ? 1 : 0)
        if (ls) { sg = ls; stats.layer++ } else if (sg === undefined) { // 새 쌍, 층으로 못 정함: 지금(아직 떨어져 있을 때)의 기하 쪽
          const e1x = X[b] - X[a], e1y = X[b + 1] - X[a + 1], e1z = X[b + 2] - X[a + 2], e2x = X[c] - X[a], e2y = X[c + 1] - X[a + 1], e2z = X[c + 2] - X[a + 2]
          const sd = (px - X[a]) * (e1y * e2z - e1z * e2y) + (py - X[a + 1]) * (e1z * e2x - e1x * e2z) + (pz - X[a + 2]) * (e1x * e2y - e1y * e2x)
          sg = sd >= 0 ? 1 : -1
          stats.fresh++
        } else stats.kept++
        if (!ls) memoNext.set(key, sg)
        PS[npair] = sg
        PI[npair] = i; PT[npair++] = t
      }
    }
    PSI[n] = npair
    for (let v = 0; v < n; v++) if (dirtyV[v]) { const q = 3 * v; Xr[q] = X[q]; Xr[q + 1] = X[q + 1]; Xr[q + 2] = X[q + 2] } // 다시 본 꼭짓점
    memo = memoNext
    if (edgeThick > 0) rebuildEdges(X, isFull)
  }
  // ---- 변-변 접촉(F 1203): 꼭짓점-삼각형만으로는 17.8mm 메쉬의 접힌 천(겨드랑이)이 변끼리 지나갔다(교차 2~11). Bridson 2002처럼 변-변도 본다.
  //   쪽은 '두 변이 서로를 실제로 가로지르는 동안'만 기억한다: 가장 가까운 점이 두 변 안쪽에 있게 된 순간(아직 떨어져 있다)의 쪽을 쓰고, 안쪽을 벗어나면 지운다 → 한 substep 안에 넘어가도 되돌린다.
  //   거의 나란한 변은 법선이 불안정하므로 sin²로 서서히 줄인다. 굵은 조각끼리와 같은 작은 조각(커프 겹침)만(깃↔스탠드는 다림질 접힘이라 뺀다)
  let EV = null, EO = null, EN = 0, TE = null, eSI, eOSI, eI = new Int32Array(8192), eS = new Int8Array(8192), eT = new Float32Array(8192), oI = new Int32Array(8192), oS = new Int8Array(8192), oT = new Float32Array(8192), eN = 0, eStamp
  function initEdges() {
    const em = new Map(); TE = new Int32Array(3 * T)
    const ev = []
    for (let t = 0; t < T; t++) for (let k = 0; k < 3; k++) { const a = tris[3 * t + k], b = tris[3 * t + (k + 1) % 3], key = a < b ? a * 1e6 + b : b * 1e6 + a; let e = em.get(key); if (e === undefined) { e = em.size; em.set(key, e); ev.push(Math.min(a, b), Math.max(a, b)) } TE[3 * t + k] = e }
    EV = Int32Array.from(ev); EN = EV.length / 2; eSI = new Int32Array(EN + 1); eOSI = new Int32Array(EN + 1); eStamp = new Int32Array(EN).fill(-1)
  }
  let nearV = null, edgeFine = null // nearV: 점-삼각형 쌍이 있는 점·그 삼각형 꼭짓점. 변-변은 그 둘레 변만 본다(전체 변을 훑으면 넓은 검사가 두 배)
  function rebuildEdges(X, isFull) {
    if (!EV) { initEdges(); nearV = new Uint8Array(n); edgeFine = mesh.pieces.map((_, k) => (mesh.seams.some((q) => q.tack && mesh.pieceOf[q.pairs[0]] === k) ? 1 : 0)) }
    nearV.fill(0)
    for (let k = 0; k < npair; k++) { nearV[PI[k]] = 1; const t = 3 * PT[k]; nearV[tris[t]] = 1; nearV[tris[t + 1]] = 1; nearV[tris[t + 2]] = 1 }
    let t1 = oI; oI = eI; eI = t1; let t2 = oS; oS = eS; eS = t2; let t3 = oT; oT = eT; eT = t3; t1 = eOSI; eOSI = eSI; eSI = t1
    if (eI.length < oI.length) { eI = new Int32Array(oI.length); eS = new Int8Array(oI.length); eT = new Float32Array(oI.length) }
    const oldN = eN, st = stats.rebuilds, R = edgeThick + margin
    eN = 0
    for (let e = 0; e < EN; e++) {
      eSI[e] = eN
      const p = EV[2 * e], q = EV[2 * e + 1]
      if ((!nearV[p] && !nearV[q]) || (fineP[p] && (!fineOn || !edgeFine[mesh.pieceOf[p]]))) continue
      const P = 3 * p, Q = 3 * q, px = X[P], py = X[P + 1], pz = X[P + 2], dx = X[Q] - px, dy = X[Q + 1] - py, dz = X[Q + 2] - pz
      const m = Math.max(1, Math.ceil(Math.sqrt(dx * dx + dy * dy + dz * dz) / 8))
      let dirty = isFull || dirtyV[p] || dirtyV[q]
      if (!dirty) for (let k = 0; k < m && !dirty; k++) { const u = (k + 0.5) / m; if (bStamp[hash(Math.floor((px + dx * u) * inv), Math.floor((py + dy * u) * inv), Math.floor((pz + dz * u) * inv))] === st) dirty = true }
      if (!dirty && oldN) { for (let k = eOSI[e]; k < eOSI[e + 1]; k++) { if (eN >= eI.length) growE(); eI[eN] = oI[k]; eS[eN] = oS[k]; eT[eN++] = oT[k] } continue }
      const x0 = Math.min(px, X[Q]) - R, x1 = Math.max(px, X[Q]) + R, y0 = Math.min(py, X[Q + 1]) - R, y1 = Math.max(py, X[Q + 1]) + R, z0 = Math.min(pz, X[Q + 2]) - R, z1 = Math.max(pz, X[Q + 2]) + R
      let stamped = false, h0 = -1
      for (let k = 0; k < m; k++) {
        const u = (k + 0.5) / m, h = hash(Math.floor((px + dx * u) * inv), Math.floor((py + dy * u) * inv), Math.floor((pz + dz * u) * inv))
        if (h === h0) continue
        h0 = h
        for (let qq = bOff[h], qe = bOff[h] + bCnt[h]; qq < qe; qq++) {
          const t = items[qq], o6 = 6 * t
          if (x0 > tbBuf[o6 + 1] || x1 < tbBuf[o6] || y0 > tbBuf[o6 + 3] || y1 < tbBuf[o6 + 2] || z0 > tbBuf[o6 + 5] || z1 < tbBuf[o6 + 4]) continue
          const fine = fineP[p] | fineP[q], ft = fineP[tris[3 * t]]
          if ((fine || ft) && !(fine && ft && mesh.pieceOf[p] === mesh.pieceOf[tris[3 * t]])) continue
          for (let w = 0; w < 3; w++) {
            const f = TE[3 * t + w]
            if (f === e || eStamp[f] === e) continue
            eStamp[f] = e
            const a = EV[2 * f], b = EV[2 * f + 1], A = 3 * a, B = 3 * b
            if (f < e && (nearV[a] || nearV[b])) continue // 그 변에서 이미 이 쌍을 만들었다
            if (x0 > Math.max(X[A], X[B]) || x1 < Math.min(X[A], X[B]) || y0 > Math.max(X[A + 1], X[B + 1]) || y1 < Math.min(X[A + 1], X[B + 1]) || z0 > Math.max(X[A + 2], X[B + 2]) || z1 < Math.min(X[A + 2], X[B + 2])) continue
            if (!stamped) { for (let c = rs[p]; c < rs[p + 1]; c++) { stamp[RL[c]] = n + e; sdep[RL[c]] = RD[c] } for (let c = rs[q]; c < rs[q + 1]; c++) { if (stamp[RL[c]] !== n + e || RD[c] < sdep[RL[c]]) { stamp[RL[c]] = n + e; sdep[RL[c]] = RD[c] } } stamped = true }
            if ((stamp[a] === n + e && sdep[a] <= rings) || (stamp[b] === n + e && sdep[b] <= rings)) continue
            if (eN >= eI.length) growE()
            let sg = 0; for (let c = eOSI[e]; c < eOSI[e + 1]; c++) if (oI[c] === f) { sg = oS[c]; break }
            eI[eN] = f; eS[eN] = sg; eT[eN++] = fine ? Math.min(fineThick, edgeThick) : edgeThick
          }
        }
      }
    }
    eSI[EN] = eN
  }
  function growE() { const L2 = eI.length * 2, a = new Int32Array(L2), b = new Int8Array(L2), c = new Float32Array(L2); a.set(eI); b.set(eS); c.set(eT); eI = a; eS = b; eT = c }
  function projectEdges(X, prev, W) {
    let hits = 0
    const act = npair > ACT_MIN
    if (act) for (let w = 0; w < nEA; w++) hits += edgePair(EAe[w], EAk[w], X, W)
    else for (let e = 0; e < EN; e++) for (let k = eSI[e]; k < eSI[e + 1]; k++) hits += edgePair(e, k, X, W)
    return hits
  }
  function edgePair(e, k, X, W) {
    let hits = 0
    {
      const ip = EV[2 * e], iq = EV[2 * e + 1], p = 3 * ip, q = 3 * iq
      do {
        const f = eI[k], ia = EV[2 * f], ib = EV[2 * f + 1], a = 3 * ia, b = 3 * ib
        const d1x = X[q] - X[p], d1y = X[q + 1] - X[p + 1], d1z = X[q + 2] - X[p + 2], d2x = X[b] - X[a], d2y = X[b + 1] - X[a + 1], d2z = X[b + 2] - X[a + 2], rx = X[p] - X[a], ry = X[p + 1] - X[a + 1], rz = X[p + 2] - X[a + 2]
        let nx = d1y * d2z - d1z * d2y, ny = d1z * d2x - d1x * d2z, nz = d1x * d2y - d1y * d2x
        const n2 = nx * nx + ny * ny + nz * nz, A = d1x * d1x + d1y * d1y + d1z * d1z, E = d2x * d2x + d2y * d2y + d2z * d2z
        if (n2 < 1e-4 * A * E) { eS[k] = 0; return 0 } // 거의 나란함(sin < 0.01)
        const B = d1x * d2x + d1y * d2y + d1z * d2z, C = d1x * rx + d1y * ry + d1z * rz, F = d2x * rx + d2y * ry + d2z * rz
        const s = (B * F - C * E) / n2, t = (A * F - B * C) / n2 // 두 직선의 가장 가까운 점
        if (s <= 0 || s >= 1 || t <= 0 || t >= 1) { eS[k] = 0; return 0 }
        const nl = Math.sqrt(n2); nx /= nl; ny /= nl; nz /= nl
        const d = nx * rx + ny * ry + nz * rz
        if (eS[k] === 0) eS[k] = d >= 0 ? 1 : -1
        const sg = eS[k], sd = sg * d, th = eT[k]
        if (sd >= th) return 0
        if (sd < -deep) { eS[k] = 0; return 0 }
        const sin2 = n2 / (A * E)
        let depth = (th - sd) * omega * Math.min(1, sin2 * 4) * Math.min(1, 8 * Math.min(s, 1 - s, t, 1 - t)) // 나란할 때(sin < 0.5)·변 끝(1/8 안)에서 서서히
        if (depth > maxPush) depth = maxPush
        const wp = W[ip] * (1 - s), wq = W[iq] * s, wa = W[ia] * (1 - t), wb = W[ib] * t, den = wp * (1 - s) + wq * s + wa * (1 - t) + wb * t
        const kk = (sg * depth) / den, kx = nx * kk, ky = ny * kk, kz = nz * kk
        X[p] += wp * kx; X[p + 1] += wp * ky; X[p + 2] += wp * kz; X[q] += wq * kx; X[q + 1] += wq * ky; X[q + 2] += wq * kz
        X[a] -= wa * kx; X[a + 1] -= wa * ky; X[a + 2] -= wa * kz; X[b] -= wb * kx; X[b + 1] -= wb * ky; X[b + 2] -= wb * kz
        if (pushV) { pushV[p] += wp * kx; pushV[p + 1] += wp * ky; pushV[p + 2] += wp * kz; pushV[q] += wq * kx; pushV[q + 1] += wq * ky; pushV[q + 2] += wq * kz; pushV[a] -= wa * kx; pushV[a + 1] -= wa * ky; pushV[a + 2] -= wa * kz; pushV[b] -= wb * kx; pushV[b + 1] -= wb * ky; pushV[b + 2] -= wb * kz }
        hits++; mark[ip] = mark[iq] = mark[ia] = mark[ib] = 1
      } while (false)
    }
    return hits
  }
  // fineExclMm(옵션) 보조: 넓은 검사 핫 루프 밖에 둔다(12/2 기본 경로 비용 복구 — 루프 안에 두면 옵션이 꺼져도 rebuild가 느려졌다)
  function stampX(i) { for (let k = rs[i]; k < rs[i + 1]; k++) sdepx[RL[k]] = RDX[k] }
  /** 다른 촘촘한 조각끼리(깃↔스탠드) 쌍: mm 거리로 제외(−1), 아니면 두께 fineThick. 그런 쌍이 아니면 0(링 규칙 그대로). 같은 조각(커프 겹침은 단추 고정점으로 이웃)은 링 그대로 */
  function fineXThick(i, ia, ib, ic) {
    if (!(fineP[i] && fineP[ia] && fineP[ib] && fineP[ic] && mesh.pieceOf[i] !== mesh.pieceOf[ia])) return 0
    let nx = 1e9
    if (stamp[ia] === i) nx = Math.min(nx, sdepx[ia])
    if (stamp[ib] === i) nx = Math.min(nx, sdepx[ib])
    if (stamp[ic] === i) nx = Math.min(nx, sdepx[ic])
    return nx * Hb <= fineExclMm ? -1 : fineThick
  }
  function dbgHit(kk, depth, crossed) { const e = dbgPush.get(kk); if (e) { e[0] += depth; e[1]++; if (crossed) e[2]++ } else dbgPush.set(kk, [depth, 1, crossed ? 1 : 0]) }
  function dbgSet(k, v) { dbgSrc.set(k, v) }
  function grow() { const L2 = PI.length * 2, a2 = new Int32Array(L2), b2 = new Int32Array(L2), c2 = new Int8Array(L2), d2 = new Float32Array(L2); a2.set(PI); b2.set(PT); c2.set(PS); d2.set(PH); PI = a2; PT = b2; PS = c2; PH = d2 }
  /** 마지막 넓은 검사 뒤 가장 많이 움직인 거리² */
  function moved2(X) {
    let m = 0
    for (let q = 0; q < 3 * n; q += 3) { const dx = X[q] - Xr[q], dy = X[q + 1] - Xr[q + 1], dz = X[q + 2] - Xr[q + 2], d = dx * dx + dy * dy + dz * dz; if (d > m) m = d }
    return m
  }

  /** 한 substep의 자기 충돌 투영. 반환: 보정한 쌍 수 */
  function solve(X, prev, W) {
    if (age >= every || moved2(X) > (margin * margin) / 4) rebuild(X) // 어떤 점이든 margin/2 넘게 움직이면(그때 margin/4 넘게 움직인 점만 다시 찾음)
    age++
    if (deepWait >= 0 && deepWait-- === 0) deep = settleDeep
    mark.fill(0)
    if (pushV) pushV.fill(0)
    if (npair > ACT_MIN) refreshActive(X)
    return project(X, prev, W) + (edgeThick > 0 ? projectEdges(X, prev, W) : 0)
  }
  // 쌍이 많을 때(셔츠 B 깃·스탠드·커프 5mm, 6만 쌍) 두께 + 1.2mm 안의 쌍만 돈다. 쌍에 든 점 하나라도 0.5mm 움직이면 다시 고른다(상대 이동 ≤ 1.0 < 1.2mm라 빠뜨리지 않는다)
  const ACT_MIN = 4000, ACT_GAP = 1.2, ACT_MOVE2 = 0.5 * 0.5
  let AL = new Int32Array(0), nAct = 0, actBuild = -1
  const Xa = new Float64Array(3 * n), invF = new Uint8Array(n), invV = new Int32Array(n)
  let nInv = 0, EAe = new Int32Array(0), EAk = new Int32Array(0), nEA = 0
  function refreshActive(X) {
    if (actBuild === stats.rebuilds) { let m = 0; for (let w = 0; w < nInv; w++) { const q = invV[w], dx = X[q] - Xa[q], dy = X[q + 1] - Xa[q + 1], dz = X[q + 2] - Xa[q + 2], d = dx * dx + dy * dy + dz * dz; if (d > m) m = d } if (m <= ACT_MOVE2) return }
    if (actBuild !== stats.rebuilds) { // 쌍에 든 점 목록(이번 넓은 검사)
      invF.fill(0); nInv = 0
      const add = (v) => { if (!invF[v]) { invF[v] = 1; invV[nInv++] = 3 * v } }
      for (let pp = 0; pp < npair; pp++) { const t = 3 * PT[pp]; add(PI[pp]); add(tris[t]); add(tris[t + 1]); add(tris[t + 2]) }
      for (let e = 0; e < EN; e++) for (let k = eSI[e]; k < eSI[e + 1]; k++) { const f = eI[k]; add(EV[2 * e]); add(EV[2 * e + 1]); add(EV[2 * f]); add(EV[2 * f + 1]) }
    }
    actBuild = stats.rebuilds; Xa.set(X); nAct = 0
    nEA = 0 // 변-변: 상자가 두께 + 1.2mm 안으로 겹치는 쌍만. 목록에서 빠진 쌍은 떨어져 있으므로 쪽(eS)을 지운다(다시 들어올 때 새로 정함)
    if (EAe.length < eN) { EAe = new Int32Array(Math.ceil(eN * 1.3)); EAk = new Int32Array(EAe.length) }
    for (let e = 0; e < EN; e++) for (let k = eSI[e]; k < eSI[e + 1]; k++) {
      const f = eI[k], p = 3 * EV[2 * e], q = 3 * EV[2 * e + 1], a = 3 * EV[2 * f], b = 3 * EV[2 * f + 1], r = eT[k] + ACT_GAP
      let keep = eS[k] !== 0 // 쪽을 쥔 쌍(서로 가로지르는 중)은 넘어가 있을 수 있으니 늘 본다
      if (!keep) { keep = true; for (let c = 0; c < 3 && keep; c++) if (Math.min(X[p + c], X[q + c]) > Math.max(X[a + c], X[b + c]) + r || Math.max(X[p + c], X[q + c]) < Math.min(X[a + c], X[b + c]) - r) keep = false }
      if (keep) { EAe[nEA] = e; EAk[nEA++] = k }
    }
    if (AL.length < npair) AL = new Int32Array(Math.ceil(npair * 1.3))
    for (let pp = 0; pp < npair; pp++) {
      const t = PT[pp], pi = 3 * PI[pp], a = 3 * tris[3 * t], b = 3 * tris[3 * t + 1], c = 3 * tris[3 * t + 2]
      const e1x = X[b] - X[a], e1y = X[b + 1] - X[a + 1], e1z = X[b + 2] - X[a + 2], e2x = X[c] - X[a], e2y = X[c + 1] - X[a + 1], e2z = X[c + 2] - X[a + 2]
      const nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x, pd = PS[pp] * ((X[pi] - X[a]) * nx + (X[pi + 1] - X[a + 1]) * ny + (X[pi + 2] - X[a + 2]) * nz), l2 = nx * nx + ny * ny + nz * nz, hi = PH[pp] + ACT_GAP, lo = deep + ACT_GAP
      if (pd > 0 ? pd * pd >= hi * hi * l2 : pd * pd >= lo * lo * l2) continue
      const gx = e1x + e2x, gy = e1y + e2y, gz = e1z + e2z, wx = X[pi] - X[a] - gx / 3, wy = X[pi + 1] - X[a + 1] - gy / 3, wz = X[pi + 2] - X[a + 2] - gz / 3 // 무게중심까지 거리: 삼각형 반지름(꼭짓점까지 최대) + 범위 밖이면 접힌 이웃의 옆 점
      const r2 = Math.max(gx * gx + gy * gy + gz * gz, (2 * e1x - e2x) ** 2 + (2 * e1y - e2y) ** 2 + (2 * e1z - e2z) ** 2, (2 * e2x - e1x) ** 2 + (2 * e2y - e1y) ** 2 + (2 * e2z - e1z) ** 2) / 9, lim = Math.sqrt(r2) + (pd > 0 ? hi : lo)
      if (wx * wx + wy * wy + wz * wz < lim * lim) AL[nAct++] = pp
    }
  }
  /** 점-삼각형 투영: 연속 접촉(fade) · 쿨롱 마찰(mu) · 완화(omega). velProj면 민 변위를 pushV에 */
  function project(X, prev, W) {
    let hits = 0
    const act = npair > ACT_MIN, N = act ? nAct : npair
    for (let kk = 0; kk < N; kk++) {
      const pp = act ? AL[kk] : kk, i = PI[pp], t = PT[pp], pi = 3 * i, px = X[pi], py = X[pi + 1], pz = X[pi + 2]
      const ia = tris[3 * t], ib = tris[3 * t + 1], ic = tris[3 * t + 2]
      const a = 3 * ia, b = 3 * ib, c = 3 * ic
      const e1x = X[b] - X[a], e1y = X[b + 1] - X[a + 1], e1z = X[b + 2] - X[a + 2]
      const e2x = X[c] - X[a], e2y = X[c + 1] - X[a + 1], e2z = X[c + 2] - X[a + 2]
      let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x
      const n2 = nx * nx + ny * ny + nz * nz
      if (n2 < 1e-18) continue
      const dx = px - X[a], dy = py - X[a + 1], dz = pz - X[a + 2]
      const s = PS[pp], th = PH[pp], q = s * (dx * nx + dy * ny + dz * nz) // 정규화 전: 범위 밖 쌍(대부분)은 제곱 비교로 먼저 거른다
      if (q > 0 ? q * q >= th * th * n2 : q * q >= deep * deep * n2) continue
      const nl = Math.sqrt(n2)
      nx /= nl; ny /= nl; nz /= nl
      const sp = s * (dx * nx + dy * ny + dz * nz)
      if (sp >= th || sp <= -deep) continue
      const d11 = e1x * e1x + e1y * e1y + e1z * e1z, d12 = e1x * e2x + e1y * e2y + e1z * e2z, d22 = e2x * e2x + e2y * e2y + e2z * e2z
      const d1 = dx * e1x + dy * e1y + dz * e1z, d2 = dx * e2x + dy * e2y + dz * e2z
      const den = d11 * d22 - d12 * d12
      if (den < 1e-12) continue
      let v = (d22 * d1 - d12 * d2) / den, w = (d11 * d2 - d12 * d1) / den, u = 1 - v - w
      let wt = 1
      if (u < 0 || v < 0 || w < 0) {
        {
          // 평면 안에서 삼각형까지 가장 가까운 점(변 세 개)
          const qx = v * e1x + w * e2x, qy = v * e1y + w * e2y, qz = v * e1z + w * e2z // a 기준 내린 점
          let best = 1e18, bu = 0, bv = 0, bw = 0
          // ab
          { let tt = (qx * e1x + qy * e1y + qz * e1z) / d11; tt = tt < 0 ? 0 : tt > 1 ? 1 : tt; const x = qx - tt * e1x, y = qy - tt * e1y, z = qz - tt * e1z, q2 = x * x + y * y + z * z; if (q2 < best) { best = q2; bu = 1 - tt; bv = tt; bw = 0 } }
          { let tt = (qx * e2x + qy * e2y + qz * e2z) / d22; tt = tt < 0 ? 0 : tt > 1 ? 1 : tt; const x = qx - tt * e2x, y = qy - tt * e2y, z = qz - tt * e2z, q2 = x * x + y * y + z * z; if (q2 < best) { best = q2; bu = 1 - tt; bv = 0; bw = tt } }
          { const fx = e2x - e1x, fy = e2y - e1y, fz = e2z - e1z; let tt = ((qx - e1x) * fx + (qy - e1y) * fy + (qz - e1z) * fz) / (fx * fx + fy * fy + fz * fz); tt = tt < 0 ? 0 : tt > 1 ? 1 : tt; const x = qx - e1x - tt * fx, y = qy - e1y - tt * fy, z = qz - e1z - tt * fz, q2 = x * x + y * y + z * z; if (q2 < best) { best = q2; bu = 0; bv = 1 - tt; bw = tt } }
          const R = fade * th
          if (best >= R * R) continue
          wt = 1 - Math.sqrt(best) / R; u = bu; v = bv; w = bw
        }
      }
      let depth = (th - sp) * wt * omega
      if (depth > maxPush) depth = maxPush
      if (dbgOn) dbgHit(i * T + t, depth, sp < 0)
      const wp = W[i], wa = W[ia], wb = W[ib], wc = W[ic]
      const den2 = wp + wa * u * u + wb * v * v + wc * w * w
      const k = depth / den2, kx = s * nx * k, ky = s * ny * k, kz = s * nz * k
      X[pi] += wp * kx; X[pi + 1] += wp * ky; X[pi + 2] += wp * kz
      const ca = wa * u, cb = wb * v, cc = wc * w
      X[a] -= ca * kx; X[a + 1] -= ca * ky; X[a + 2] -= ca * kz
      X[b] -= cb * kx; X[b + 1] -= cb * ky; X[b + 2] -= cb * kz
      X[c] -= cc * kx; X[c + 1] -= cc * ky; X[c + 2] -= cc * kz
      if (pushV) { pushV[pi] += wp * kx; pushV[pi + 1] += wp * ky; pushV[pi + 2] += wp * kz; pushV[a] -= ca * kx; pushV[a + 1] -= ca * ky; pushV[a + 2] -= ca * kz; pushV[b] -= cb * kx; pushV[b + 1] -= cb * ky; pushV[b + 2] -= cb * kz; pushV[c] -= cc * kx; pushV[c + 1] -= cc * ky; pushV[c + 2] -= cc * kz }
      {
        const rx = (X[pi] - prev[pi]) - (u * (X[a] - prev[a]) + v * (X[b] - prev[b]) + w * (X[c] - prev[c]))
        const ry = (X[pi + 1] - prev[pi + 1]) - (u * (X[a + 1] - prev[a + 1]) + v * (X[b + 1] - prev[b + 1]) + w * (X[c + 1] - prev[c + 1]))
        const rz = (X[pi + 2] - prev[pi + 2]) - (u * (X[a + 2] - prev[a + 2]) + v * (X[b + 2] - prev[b + 2]) + w * (X[c + 2] - prev[c + 2]))
        const rn = rx * nx + ry * ny + rz * nz
        let tx = rx - rn * nx, ty = ry - rn * ny, tz = rz - rn * nz
        const tl = Math.sqrt(tx * tx + ty * ty + tz * tz), f = tl > 1e-12 ? Math.min(1, (mu * depth) / tl) : 0
        tx *= f; ty *= f; tz *= f
        const kf = 1 / den2
        X[pi] -= wp * tx * kf; X[pi + 1] -= wp * ty * kf; X[pi + 2] -= wp * tz * kf
        X[a] += ca * tx * kf; X[a + 1] += ca * ty * kf; X[a + 2] += ca * tz * kf
        X[b] += cb * tx * kf; X[b + 1] += cb * ty * kf; X[b + 2] += cb * tz * kf
        X[c] += cc * tx * kf; X[c + 1] += cc * ty * kf; X[c + 2] += cc * tz * kf
      }
      hits++
      mark[i] = 1; mark[ia] = 1; mark[ib] = 1; mark[ic] = 1
    }
    return hits
  }
  const debugPairs = () => { const o = []; for (let k = 0; k < npair; k++) o.push([PI[k], PT[k], PS[k], PH[k], dbgSrc.get(PI[k] * T + PT[k]) ?? -1]); return o }
  return { setSettle: () => { if (settleDeep != null) deepWait = settleDelay }, pushV, dbgPush, setDebug: (on) => { dbgOn = on; dbgSrc.clear(); dbgPush.clear() }, solve, rebuild, mark, pairs: () => npair, edgePairs: () => eN, debugPairs, stats, reset: () => { memo = new Map(); age = 1e9; full = true }, setFoldMask: (m) => { foldMask = m; full = true; age = 1e9 }, setFine: (on) => { if (on !== fineOn) { fineOn = on; full = true; age = 1e9 } } }
}
