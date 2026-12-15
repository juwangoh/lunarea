// V3 천끼리 교차(12/3 E): 마지막 위치와 삼각형만으로 독립 계산. 기준 = test/sim.mjs pieceCross ②·test/sim-shirt.mjs crossCount:
// 변이 다른 삼각형을 실제로 꿰뚫는 수, 메쉬·솔기 짝으로 이어진 이웃 링 2 제외. 0 초과 = 실패. 순수 JS(브라우저·워커·Node).
// 시험 코드와 다른 점: 변이 지나는 격자 칸을 세 점(끝·가운데)이 아니라 상자 전체로 찾는다(긴 변에서 후보를 놓치지 않게 — 같거나 더 많이 센다).
/** @param mesh { n, tris, seams:[{pairs}] | weld:[a,b,…] } @param X 위치 3n (mm) @returns { count, pairs?: 조각 쌍별 수, ms } */
export function countCrossings(mesh, X, { ring = 2, cell = 16 } = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0, n = mesh.n, T = mesh.tris
  if (!X || X.length !== 3 * n || !T?.length) return null
  for (let i = 0; i < X.length; i++) if (!Number.isFinite(X[i])) return null
  const nb = Array.from({ length: n }, () => []), link = (a, b) => { nb[a].push(b); nb[b].push(a) }
  for (let t = 0; t < T.length; t += 3) { link(T[t], T[t + 1]); link(T[t + 1], T[t + 2]); link(T[t + 2], T[t]) }
  if (mesh.seams) { for (const s of mesh.seams) for (let k = 0; k < s.pairs.length; k += 2) link(s.pairs[k], s.pairs[k + 1]) } else for (let k = 0; k < (mesh.weld || []).length; k += 2) link(mesh.weld[k], mesh.weld[k + 1])
  const near = new Array(n)
  const nearOf = (i) => { if (near[i]) return near[i]; const r = new Set([i]); let fr = [i]; for (let k = 0; k < ring; k++) { const nx = []; for (const a of fr) for (const b of nb[a]) if (!r.has(b)) { r.add(b); nx.push(b) } fr = nx } return (near[i] = r) }
  const grid = new Map(), key = (x, y, z) => ((x + 1024) * 2048 + (y + 1024)) * 2048 + (z + 1024), F = (v) => Math.floor(v / cell)
  const nt = T.length / 3
  for (let t = 0; t < nt; t++) {
    const a = 3 * T[3 * t], b = 3 * T[3 * t + 1], c = 3 * T[3 * t + 2], r = [0, 1, 2].map((d) => [F(Math.min(X[a + d], X[b + d], X[c + d]) - 1), F(Math.max(X[a + d], X[b + d], X[c + d]) + 1)])
    for (let x = r[0][0]; x <= r[0][1]; x++) for (let y = r[1][0]; y <= r[1][1]; y++) for (let z = r[2][0]; z <= r[2][1]; z++) { const k = key(x, y, z), q = grid.get(k); if (q) q.push(t); else grid.set(k, [t]) }
  }
  const seen = new Set(), mark = new Int32Array(nt).fill(-1), pairs = new Map()
  let count = 0, id = 0
  for (let t0i = 0; t0i < T.length; t0i += 3) for (let k = 0; k < 3; k++) {
    const i = Math.min(T[t0i + k], T[t0i + (k + 1) % 3]), j = Math.max(T[t0i + k], T[t0i + (k + 1) % 3]), ek = i * n + j
    if (seen.has(ek)) continue
    seen.add(ek); id++
    const p = 3 * i, q = 3 * j, NI = nearOf(i), NJ = nearOf(j)
    const px = X[p], py = X[p + 1], pz = X[p + 2], dx = X[q] - px, dy = X[q + 1] - py, dz = X[q + 2] - pz
    const x0 = F(Math.min(px, px + dx)), x1 = F(Math.max(px, px + dx)), y0 = F(Math.min(py, py + dy)), y1 = F(Math.max(py, py + dy)), z0 = F(Math.min(pz, pz + dz)), z1 = F(Math.max(pz, pz + dz))
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (const t of grid.get(key(x, y, z)) || []) {
      if (mark[t] === id) continue
      mark[t] = id
      const ia = T[3 * t], ib = T[3 * t + 1], ic = T[3 * t + 2]
      if (NI.has(ia) || NI.has(ib) || NI.has(ic) || NJ.has(ia) || NJ.has(ib) || NJ.has(ic)) continue
      const a = 3 * ia, b = 3 * ib, c = 3 * ic, ux = X[b] - X[a], uy = X[b + 1] - X[a + 1], uz = X[b + 2] - X[a + 2], vx = X[c] - X[a], vy = X[c + 1] - X[a + 1], vz = X[c + 2] - X[a + 2]
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
      const dp = (px - X[a]) * nx + (py - X[a + 1]) * ny + (pz - X[a + 2]) * nz, dq = dp + dx * nx + dy * ny + dz * nz
      if ((dp > 0) === (dq > 0) || dp === dq) continue
      const s = dp / (dp - dq), h = [px + dx * s, py + dy * s, pz + dz * s]
      const side = (m, o) => { const ex = X[o] - X[m], ey = X[o + 1] - X[m + 1], ez = X[o + 2] - X[m + 2], wx = h[0] - X[m], wy = h[1] - X[m + 1], wz = h[2] - X[m + 2]; return (ey * wz - ez * wy) * nx + (ez * wx - ex * wz) * ny + (ex * wy - ey * wx) * nz >= 0 }
      if (side(a, b) && side(b, c) && side(c, a)) {
        count++
        if (mesh.pieceOf) { const nm = (v) => mesh.pieces?.[mesh.pieceOf[v]]?.id ?? mesh.pieceOf[v], pk = [nm(i), nm(ia)].sort().join('↔'); pairs.set(pk, (pairs.get(pk) || 0) + 1) }
      }
    }
  }
  return { count, pairs: Object.fromEntries([...pairs].sort((x, y) => y[1] - x[1])), ms: typeof performance !== 'undefined' ? Math.round((performance.now() - t0) * 10) / 10 : null }
}
