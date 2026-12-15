// 몸 충돌: 몸통 단면 함수(타원 로프트) + 팔 튜브 2개의 부호 거리(SDF). 순수 JS.
import { makeSection, armSpec, armSpecAt, armFrame, landmarks, SHOULDER, thighSpec, legDist, thighBound, handDist, handBlend } from '../body/build.mjs'

/** @returns {{sdf(x,y,z,g?):number}} 거리 mm(밖 +, 안 −), g에 바깥 법선 */
export function makeCollider(body, { legTo } = {}) {
  const sec = makeSection(body), L = landmarks(body)
  const yTop = L.top, yBot = L.bottom, yCrotch = L.crotchY ?? L.bottom + 110, STEP = 1
  const N = Math.ceil((yTop - yBot) / STEP) + 1
  const A = new Float64Array(N), BF = new Float64Array(N), BB = new Float64Array(N), ZC = new Float64Array(N), NC = new Float64Array(N), NW = new Float64Array(N) // NC·NW: 경정맥 패임(build.mjs frontDepth). ZC: 단면 중심 앞 이동(목 앞기울기, build.mjs makeSection)
  for (let i = 0; i < N; i++) { const s = sec(yTop - i * STEP); A[i] = s.a; BF[i] = s.bf; BB[i] = s.bb; ZC[i] = s.zc || 0; NC[i] = s.nC || 0; NW[i] = s.nW || 1 }
  const spec = armSpec(body)
  const frames = [armFrame(spec, 1), armFrame(spec, -1)]
  const BLEND = 30
  const s0 = -48, s1 = spec.length

  // 몸통: f = (x/a)^2 + (z/b)^2 − 1, Sampson 거리 f/|∇f|. 기울기는 y 방향까지 넣어 어깨 윗면 같은 경사에서도 맞다.
  function torso(x, y, z, g) {
    let fy = (yTop - y) / STEP
    if (fy < 0) fy = 0; else if (fy > N - 1.001) fy = N - 1.001
    const i = fy | 0, t = fy - i
    const a = A[i] + (A[i + 1] - A[i]) * t
    const zc = ZC[i] + (ZC[i + 1] - ZC[i]) * t, dzc = (ZC[i + 1] - ZC[i]) / -STEP // 목 앞기울기: z를 단면 중심 기준으로
    z -= zc
    // 앞(bf)·뒤(bb) 깊이는 z=0 근처 ±BLEND에서 부드럽게 섞는다(경계에서 법선이 뒤집혀 떨리는 것을 막음)
    const tz = Math.min(1, Math.max(0, (z + BLEND) / (2 * BLEND))), sm = tz * tz * (3 - 2 * tz), dsm = (tz > 0 && tz < 1 ? 6 * tz * (1 - tz) : 0) / (2 * BLEND)
    const nC = NC[i] + (NC[i + 1] - NC[i]) * t, nW = NW[i], ex = nC > 0 ? Math.exp(-(x * x) / (nW * nW)) : 0, cv = nC * ex
    const bf = BF[i] + (BF[i + 1] - BF[i]) * t - cv, bb = BB[i] + (BB[i + 1] - BB[i]) * t
    const dbfx = cv ? (2 * x * cv) / (nW * nW) : 0, dcy = ((NC[i + 1] - NC[i]) / -STEP) * ex // 패임: ∂bf/∂x, ∂(패임)/∂y
    const b = bb + (bf - bb) * sm
    const da = (A[i + 1] - A[i]) / -STEP
    const db = ((BB[i + 1] - BB[i]) + ((BF[i + 1] - BF[i]) - (BB[i + 1] - BB[i])) * sm) / -STEP - dcy * sm // d/dy
    const dbz = (bf - bb) * dsm // d/dz
    const f = (x * x) / (a * a) + (z * z) / (b * b) - 1
    const gx = (2 * x) / (a * a) - (2 * z * z * dbfx * sm) / (b * b * b), gz = (2 * z) / (b * b) - (2 * z * z * dbz) / (b * b * b)
    let gy = -2 * ((x * x * da) / (a * a * a) + (z * z * db) / (b * b * b))
    gy -= gz * dzc
    // 샅 아래 닫힘(다리 윗부분 껍질이 오므라드는 곳)은 아래를 보는 면이라 Sampson 거리가 0 근처로 뭉개지고 옷을 아래로 민다
    // → 긴 옷이 통째로 미끄러져 빠졌다(엔진 수정 2에서 발견, 이전부터 있던 문제). 여기서는 아래쪽 성분을 빼고 옆으로만 민다.
    if (y < yCrotch && gy < 0) gy = 0
    const gl = Math.sqrt(gx * gx + gy * gy + gz * gz) // Math.hypot은 V8에서 느려 sqrt로(같은 값, 12/1 프레임 비용)
    if (gl < 1e-6) { if (g) { g[0] = 0; g[1] = 0; g[2] = 1 } return -Math.min(a, b) } // 축 위: 방향 불명 → 앞으로
    if (g) { g[0] = gx / gl; g[1] = gy / gl; g[2] = gz / gl }
    return f / gl
  }
  function arm(fr, x, y, z, g) {
    const qx = x - fr.O[0], qy = y - fr.O[1], qz = z - fr.O[2]
    const s = qx * fr.D[0] + qy * fr.D[1] + qz * fr.D[2]
    const px = qx - fr.D[0] * s, py = qy - fr.D[1] * s, pz = qz - fr.D[2] * s
    const r = Math.sqrt(px * px + py * py + pz * pz)
    const sc = s < s0 ? s0 : s > s1 ? s1 : s
    if (s < s0 || s > s1) {
      const d = Math.sqrt(r * r + (s - sc) * (s - sc)), l = d || 1
      if (g) { g[0] = (px + fr.D[0] * (s - sc)) / l; g[1] = (py + fr.D[1] * (s - sc)) / l; g[2] = (pz + fr.D[2] * (s - sc)) / l }
      return d
    }
    const R = spec.radius(sc)
    const dR = (spec.radius(Math.min(sc + 1, s1)) - spec.radius(Math.max(sc - 1, s0))) / 2
    const k = Math.sqrt(1 + dR * dR), rr = r || 1e-9
    if (g) { g[0] = (px / rr - dR * fr.D[0]) / k; g[1] = (py / rr - dR * fr.D[1]) / k; g[2] = (pz / rr - dR * fr.D[2]) / k }
    return (r - R) / k
  }
  const tmp = [new Float64Array(3), new Float64Array(3), new Float64Array(3)]
  // 몸통–팔은 부드러운 합(2차 smin, 반경 KB)으로 잇는다: 겨드랑이 골·어깨끝이 둥글게 이어져 거리 기울기가 두 면 사이에서 튀지 않는다
  // (겨드랑이 솔기 모서리 떨림 해결, 어깨끝은 삼각근처럼 둥글게). 아바타(app/avatar.js)도 같은 식·같은 반경이라 두 면이 일치한다.
  const KB = SHOULDER.blendArm
  // 반대쪽 팔 건너뛰기(12/1 새벽, 프레임 비용 — 결과 같음): 팔 k의 계산 거리 하한 lb = (팔 축의 가장 안쪽 x − 점 x − R최대)/k최대.
  // lb > 몸통 거리 + KB이면 그 팔은 섞임에도 최솟값에도 들어가지 않으므로 계산하지 않는다
  const lbOfFrame = (fr) => {
    const sg = Math.sign(fr.O[0]) || 1, inX = sg * Math.min(sg * (fr.O[0] + fr.D[0] * s0), sg * (fr.O[0] + fr.D[0] * s1))
    let Rm = 0, km = 1
    for (let sc = s0; sc <= s1; sc += 0.1) { const dR = (spec.radius(Math.min(sc + 1, s1)) - spec.radius(Math.max(sc - 1, s0))) / 2; Rm = Math.max(Rm, spec.radius(sc)); km = Math.max(km, Math.sqrt(1 + dR * dR)) }
    return { sg, inX, Rm: Rm + 1, km: km * 1.01 }
  }
  const armLB = frames.map(lbOfFrame)
  const lbOf = (k, x) => { const L = armLB[k], gap = L.sg * (L.inX - x) - L.Rm; return gap > 0 ? gap / L.km : -1e9 }
  // 팔 축까지 거리 하한(12/1 성능, 결과 같음): 팔 계산과 같은 식으로 축(무한 직선)까지 거리 r을 구해, 축 범위 안이면 팔 거리 (r − R)/k ≥ (r − R최대)/k최대,
  // 범위 밖이면 팔 거리 = 끝점까지 거리 ≥ r > (r − R최대)/k최대. 이 하한이 thr(= 몸통 거리 + KB)를 넘으면 그 팔은 결과에 들어가지 않으므로 나머지(반지름·기울기)를 계산하지 않는다
  function armOrSkip(k, x, y, z, g, thr) {
    if (lbOf(k, x) > thr) return 1e9
    const fr = frames[k], L = armLB[k]
    const qx = x - fr.O[0], qy = y - fr.O[1], qz = z - fr.O[2]
    const s = qx * fr.D[0] + qy * fr.D[1] + qz * fr.D[2]
    const px = qx - fr.D[0] * s, py = qy - fr.D[1] * s, pz = qz - fr.D[2] * s
    if ((Math.sqrt(px * px + py * py + pz * pz) - L.Rm) / L.km > thr) return 1e9
    return arm(fr, x, y, z, g)
  }
  function sdfTA(x, y, z, g) {
    const d0 = torso(x, y, z, tmp[0])
    const d1 = armOrSkip(0, x, y, z, tmp[1], d0 + KB), d2 = armOrSkip(1, x, y, z, tmp[2], d0 + KB)
    const k = d1 < d2 ? 1 : 2, da = k === 1 ? d1 : d2, ga = tmp[k]
    const h = Math.max(KB - Math.abs(d0 - da), 0) / KB
    if (h <= 0) {
      const t = d0 < da ? tmp[0] : ga
      if (g) { g[0] = t[0]; g[1] = t[1]; g[2] = t[2] }
      return d0 < da ? d0 : da
    }
    const w0 = d0 < da ? 1 - h / 2 : h / 2, w1 = 1 - w0 // ∂smin/∂d0, ∂smin/∂da
    if (g) {
      const gx = w0 * tmp[0][0] + w1 * ga[0], gy = w0 * tmp[0][1] + w1 * ga[1], gz = w0 * tmp[0][2] + w1 * ga[2], gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
      g[0] = gx / gl; g[1] = gy / gl; g[2] = gz / gl
    }
    return Math.min(d0, da) - h * h * KB * 0.25
  }
  // 다리(아바타와 같은 식, build.mjs legDist): 샅 아래로 내려오는 옷 밑단이 아바타 다리 안으로 들어가 몸이 비치던 것(여 표준 밑단 얼룩)을 막는다.
  // 길이(td-fix-01 6절): 최소 무릎까지(ANSUR II 샅~무릎 남 358·여 333mm), 옷 밑단이 더 내려오면 밑단 − 100mm까지(setLegTo, run.mjs가 옷 길이로 정한다)
  const TH = thighSpec(body), yLeg = L.seatY + 80 // 위 끝: 아바타와 같은 구간(허벅지 윗부분은 엉덩이선 위까지 골반 밖으로 나온다)
  const kneeY = TH.knee[1]
  let yLegLo = Math.min(kneeY, legTo ?? kneeY)
  const leg = (x, y, z) => legDist(TH, Math.abs(x), y, z)
  // gNeed(12/1 성능, 거리 값은 같음): 다리가 가장 가까운데 그 거리가 gNeed 이상이면 다리 기울기(다리 거리 4번 더)를 채우지 않는다.
  // 몸 충돌(solver collide)은 거리 < 옷 두께일 때만 기울기를 쓰므로 gNeed = 두께로 부른다. 다른 호출(기본 ∞)은 예전과 같다
  // 손(12/1 body-fix ③, build.mjs handSpec — ANSUR II 손 치수): 팔 거리와 아바타와 같은 부드러운 합(handBlend). 손목 −25mm ~ 손끝 구간에서만 계산
  const HS = spec.hand, WR = spec.wristS, hReach = HS.reach, hR = Math.max(HS.breadth, 2 * HS.thick) / 2 + 60
  const handW = (fr, x, y, z) => { const qx = x - fr.O[0], qy = y - fr.O[1], qz = z - fr.O[2]; const s = qx * fr.D[0] + qy * fr.D[1] + qz * fr.D[2]; return handDist(HS, s - WR, qx * fr.U[0] + qy * fr.U[1] + qz * fr.U[2], qz) }
  // 손 상자(월드 좌표 AABB, 손목 −25 ~ 손끝, 반경 hR): 상자 밖 점은 투영 없이 건너뛴다(프레임 비용)
  const hBoxOf = (fr) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (const t of [-25, hReach]) for (let a = 0; a < 3; a++) { const c = fr.O[a] + fr.D[a] * (WR + t); lo[a] = Math.min(lo[a], c - hR); hi[a] = Math.max(hi[a], c + hR) } return [lo, hi] }
  const hBox = frames.map(hBoxOf)
  let yHand = Math.max(hBox[0][1][1], hBox[1][1][1])
  function withHand(x, y, z, d, g) {
    if (y > yHand) return d
    for (let k = 0; k < 2; k++) {
      const B = hBox[k]; if (x < B[0][0] || x > B[1][0] || y < B[0][1] || z < B[0][2] || z > B[1][2]) continue
      const fr = frames[k], qx = x - fr.O[0], qy = y - fr.O[1], qz = z - fr.O[2]
      const s = qx * fr.D[0] + qy * fr.D[1] + qz * fr.D[2], t = s - WR
      if (t < -25 || t > hReach) continue
      const px = qx - fr.D[0] * s, py = qy - fr.D[1] * s, pz = qz - fr.D[2] * s
      if (px * px + py * py + pz * pz > hR * hR) continue
      const dh = handW(fr, x, y, z), kb = handBlend(t)
      const h = kb > 0.01 ? Math.max(kb - Math.abs(d - dh), 0) / kb : 0
      if (h <= 0 && dh >= d) continue
      const nd = h > 0 ? Math.min(d, dh) - h * h * kb * 0.25 : dh
      if (g) {
        const e = 0.5, a = handW(fr, x + e, y - e, z - e), b = handW(fr, x - e, y - e, z + e), c = handW(fr, x - e, y + e, z - e), d4 = handW(fr, x + e, y + e, z + e)
        let hx = a - b - c + d4, hy = -a - b + c + d4, hz = -a + b - c + d4; const hl = Math.sqrt(hx * hx + hy * hy + hz * hz) || 1; hx /= hl; hy /= hl; hz /= hl
        const w1 = h > 0 ? (dh < d ? 1 - h / 2 : h / 2) : 1, w0 = 1 - w1
        const gx = w0 * g[0] + w1 * hx, gy = w0 * g[1] + w1 * hy, gz = w0 * g[2] + w1 * hz, gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
        g[0] = gx / gl; g[1] = gy / gl; g[2] = gz / gl
      }
      d = nd
    }
    return d
  }
  function sdfAll(x, y, z, g, gNeed = Infinity) {
    const d = withHand(x, y, z, sdfTA(x, y, z, g), g)
    if (y > yLeg || y < yLegLo || (y > kneeY + TH.rK && thighBound(TH, Math.abs(x), y, z) >= d)) return d
    const dl = leg(x, y, z)
    if (dl >= d) return d
    if (g && dl < gNeed) { // 기울기: 사면체 네 점 차분(여섯 점보다 싸다)
      const e = 0.5, a = leg(x + e, y - e, z - e), b = leg(x - e, y - e, z + e), c = leg(x - e, y + e, z - e), d4 = leg(x + e, y + e, z + e)
      const gx = a - b - c + d4, gy = -a - b + c + d4, gz = -a + b - c + d4, gl = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1
      g[0] = gx / gl; g[1] = gy / gl; g[2] = gz / gl
    }
    return dl
  }
  /** 부위별 거리(k: 0 몸통, 1 오른팔, 2 왼팔). 배치(place.mjs)가 소매를 몸판 천 바깥 층에 놓을 때 몸통만의 거리를 쓴다 */
  function part(k, x, y, z, g) { return k === 0 ? torso(x, y, z, g) : arm(frames[k - 1], x, y, z, g) }
  /** 다리 충돌면 아래 끝(y). 무릎보다 위로는 올리지 않는다 */
  function setLegTo(y) { yLegLo = Math.min(kneeY, y) }
  /** M 팔 내리기(12/5, 시연 캐시 전용): 팔 각도(rad)를 바꾼다. 몸통·다리는 그대로, 팔·손만 build.mjs armSpecAt(어깨끝 호 중심으로 강체 회전).
   *  부르지 않으면(실시간 기본) 예전과 한 비트도 같다 */
  let armAlpha = spec.alpha
  function setArmAngle(alpha) {
    if (alpha === armAlpha) return
    armAlpha = alpha
    const sp = armSpecAt(spec, alpha)
    for (let k = 0; k < 2; k++) { Object.assign(frames[k], armFrame(sp, k === 0 ? 1 : -1)); armLB[k] = lbOfFrame(frames[k]); hBox[k] = hBoxOf(frames[k]) }
    yHand = Math.max(hBox[0][1][1], hBox[1][1][1]); api.yHand = yHand
  }
  /** 점이 손 상자(withHand가 손 거리를 섞는 범위의 AABB) 안인가. solver collide가 손 근처에서만 투영을 다시 확인할 때 쓴다(12/5 셔츠 A 남 관통) */
  function inHandBox(x, y, z) { if (y > yHand) return false; for (let k = 0; k < 2; k++) { const B = hBox[k]; if (x >= B[0][0] && x <= B[1][0] && y >= B[0][1] && y <= B[1][1] && z >= B[0][2] && z <= B[1][2]) return true } return false }
  const api = { sdf: sdfAll, part, inHandBox, spec, frames, landmarks: L, yLeg, yHand, setLegTo, get legTo() { return yLegLo }, setArmAngle, get armAngle() { return armAlpha } }
  return api
}
