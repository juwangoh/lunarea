// 솔기 잇기(화면용): 꿰맨 짝 점을 무리로 묶어 그리는 위치·법선을 하나로 맞춘다. 순수 JS(워커·화면·테스트 공용). 시뮬 상태는 바꾸지 않는다.
//  - 위치: 무리 평균 → 0.2mm 안팎 솔기 실틈으로 어두운 몸이 점처럼 비치던 것 제거
//  - 법선: 무리 평균 → 조각마다 따로 계산돼 어깨선·진동에 생기던 음영 줄 제거
//  조각마다 삼각형 감기 방향이 다를 수 있어(양면 재질) 조각 방향(바깥 +1 / 안 −1)으로 부호를 맞춘다.
//  (두 법선의 내적 부호로 정하면 날카로운 주름에서 거꾸로 뒤집혀 솔기를 따라 점 얼룩이 생겼다 — 어깨선 수정 11/26)

/** 솔기 짝 점 목록과 짝마다 두 조각의 방향 곱(+1 같음, −1 반대). X0 = 배치 위치, collider = 몸 거리 함수 */
export function weldInfo(mesh, X0, collider) {
  const weld = new Uint32Array(mesh.seams.reduce((a, s) => a + s.pairs.length, 0))
  { let o = 0; for (const s of mesh.seams) { weld.set(s.pairs, o); o += s.pairs.length } }
  // 조각 방향: 배치 위치에서 면 법선 · 몸 거리 기울기(바깥)의 합 부호
  const T = mesh.tris, g = new Float64Array(3), acc = new Float64Array(mesh.pieces.length)
  for (let t = 0; t < T.length; t += 3) {
    const a = 3 * T[t], b = 3 * T[t + 1], c = 3 * T[t + 2]
    const ux = X0[b] - X0[a], uy = X0[b + 1] - X0[a + 1], uz = X0[b + 2] - X0[a + 2], vx = X0[c] - X0[a], vy = X0[c + 1] - X0[a + 1], vz = X0[c + 2] - X0[a + 2]
    collider.sdf((X0[a] + X0[b] + X0[c]) / 3, (X0[a + 1] + X0[b + 1] + X0[c + 1]) / 3, (X0[a + 2] + X0[b + 2] + X0[c + 2]) / 3, g)
    acc[mesh.pieceOf[T[t]]] += (uy * vz - uz * vy) * g[0] + (uz * vx - ux * vz) * g[1] + (ux * vy - uy * vx) * g[2]
  }
  const side = Array.from(acc, (v) => (v < 0 ? -1 : 1))
  const weldSign = new Int8Array(weld.length / 2)
  for (let k = 0; k < weldSign.length; k++) weldSign[k] = side[mesh.pieceOf[weld[2 * k]]] * side[mesh.pieceOf[weld[2 * k + 1]]]
  return { weld, weldSign, side }
}

/** 짝 목록 → 무리(연결 요소)와 무리 안 부호 */
export function weldGroups(weld, weldSign, n) {
  const adj = new Map(), add = (a, b, w) => { if (!adj.has(a)) adj.set(a, []); adj.get(a).push([b, w]) }
  for (let k = 0; k < weld.length; k += 2) { const w = weldSign ? weldSign[k / 2] : 1; add(weld[k], weld[k + 1], w); add(weld[k + 1], weld[k], w) }
  const sign = new Int8Array(n), idx = [], sg = [], start = [0]
  for (const r of adj.keys()) {
    if (sign[r]) continue
    sign[r] = 1; const st = [r]
    while (st.length) { const a = st.pop(); idx.push(a); sg.push(sign[a]); for (const [b, w] of adj.get(a)) if (!sign[b]) { sign[b] = sign[a] * w; st.push(b) } }
    start.push(idx.length)
  }
  return { idx: Int32Array.from(idx), sg: Int8Array.from(sg), start: Int32Array.from(start) }
}
/** 위치 P(xyz 평평한 배열)를 무리 평균으로 */
export function weldPositions(P, G) {
  const { idx, start } = G
  for (let g = 0; g + 1 < start.length; g++) {
    let x = 0, y = 0, z = 0; const n = start[g + 1] - start[g]
    for (let q = start[g]; q < start[g + 1]; q++) { const a = 3 * idx[q]; x += P[a]; y += P[a + 1]; z += P[a + 2] }
    x /= n; y /= n; z /= n
    for (let q = start[g]; q < start[g + 1]; q++) { const a = 3 * idx[q]; P[a] = x; P[a + 1] = y; P[a + 2] = z }
  }
}
/** 법선 N(단위, 평평한 배열)을 무리 평균으로(부호 맞춤) */
export function weldNormals(N, G) {
  const { idx, sg, start } = G
  for (let g = 0; g + 1 < start.length; g++) {
    let x = 0, y = 0, z = 0
    for (let q = start[g]; q < start[g + 1]; q++) { const a = 3 * idx[q], s = sg[q]; x += s * N[a]; y += s * N[a + 1]; z += s * N[a + 2] }
    const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l
    for (let q = start[g]; q < start[g + 1]; q++) { const a = 3 * idx[q], s = sg[q]; N[a] = s * x; N[a + 1] = s * y; N[a + 2] = s * z }
  }
}

/** 그릴 때만 천을 바깥(몸에서 먼 쪽)으로 lift mm 띄운다(3mm: 어깨끝 호→팔 이음처럼 두 방향으로 굽은 곳에서 삼각형 면이 몸에 0.2mm까지 붙고, 아바타 메쉬 면은 오목한 곳(목옆 오목 곡선·샅)에서 거리 함수보다 최대 1.1mm 밖에 있어 여유를 둔다). outSign = 점마다 조각 방향(weldInfo().side[pieceOf]) */
export const RENDER_LIFT = 3
export function liftPositions(P, N, outSign, lift = RENDER_LIFT) {
  for (let i = 0; i < outSign.length; i++) { const k = lift * outSign[i], a = 3 * i; P[a] += N[a] * k; P[a + 1] += N[a + 1] * k; P[a + 2] += N[a + 2] * k }
}
