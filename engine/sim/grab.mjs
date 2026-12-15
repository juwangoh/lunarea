// P4b 8 텐션 보기(12/11): 정착한 천의 한 곳을 잡고 끌면 실제 시뮬(engine/sim/solver.mjs 같은 substep)이 반응한다. 놓으면 원단 물성대로 되돌아간다.
// 패턴 · 시뮬 입력 · 캐시는 바꾸지 않는다(이 객체 안의 복사본만 움직인다). 화면 쪽(app/sim-view.js)은 놓은 뒤 정착 위치(캐시 pos)로 돌아간다.
// 준비: createRun으로 같은 메쉬 · 몸 충돌 · 원단 물성을 만들고 정착 끝 상태(중력 · 감쇠 · 마찰 · 솔기 · 자기 충돌 정착 설정)로 맞춘 뒤 위치를 보이는 천(pos)으로 둔다.
//   mode 'replay' = 실제로 처음부터 정착까지 다시 돌려(자기 충돌 '쪽 기억'까지 같게) 시작 — 느리지만 가장 같다. 'quick' = 배치에서 바로 정착 위치로(기본, 시험에서 1초 표류 측정).
// 잡기: 잡은 점 + 이웃 고리(ring 개)를 매 substep 끝에 목표 위치로 되돌린다(운동학 고정, 원래 상대 위치 유지). 나머지는 같은 solver가 푼다 — 모양을 직접 만들지 않는다.
import { createRun } from './run.mjs'
import { CONFIG } from './run.mjs'

export function createGrab({ garment, body, config = {}, pos, armDeg = null, mode = 'quick' }) {
  const t0 = performance.now()
  const run = createRun({ garment, body, config })
  const { cloth, mesh, collider } = run
  if (mode === 'replay') while (!run.done) run.frame()
  const n = mesh.n, X = cloth.X, V = cloth.V, dt = run.dt
  const sub = Math.round(1 / (dt * CONFIG.frameHz))
  // 정착 끝 상태(run.mjs 정착 단계와 같은 값)
  const st = cloth.state
  st.gravity = 9810; st.damp = config.settleDamp ?? CONFIG.settleDamp; st.friction = run.mu0; st.selfOn = true
  if ('seamGap' in st) st.seamGap = 0
  st.seamAlpha = CONFIG.sewAlpha[1]
  if (mode !== 'replay') { cloth.selfC?.setFoldMask?.(null); cloth.selfC?.setFine?.(true); cloth.selfC?.setSettle?.() }
  if (Number.isFinite(armDeg) && Math.abs(armDeg - 35) > 1e-6) collider.setArmAngle((armDeg * Math.PI) / 180)   // N3(12/11): 포즈(벌리기 90° · 들기 등 35° 위)도 같은 충돌면. 35° 아래(기본 25° · 내리기)는 예전과 같은 경로
  const home = Float64Array.from(pos)
  const reset = () => { X.set(home); V.fill(0); cloth.selfC?.reset?.() }
  reset()
  // 이웃(변) 그래프 → 잡은 점 고리
  const nb = Array.from({ length: n }, () => [])
  for (let t = 0; t < mesh.tris.length; t += 3) for (let k = 0; k < 3; k++) { const a = mesh.tris[t + k], b = mesh.tris[t + (k + 1) % 3]; nb[a].push(b); nb[b].push(a) }
  let pin = null   // { vs: Int32Array, off: Float64Array(상대 위치), target: [x,y,z] }
  const prepMs = performance.now() - t0
  function grab(v, ring = 1) {
    const set = new Set([v]); let front = [v]
    for (let r = 0; r < ring; r++) { const nx = []; for (const a of front) for (const b of nb[a]) if (!set.has(b)) { set.add(b); nx.push(b) } front = nx }
    const vs = Int32Array.from(set), off = new Float64Array(vs.length * 3)
    for (let k = 0; k < vs.length; k++) for (let c = 0; c < 3; c++) off[3 * k + c] = X[3 * vs[k] + c] - X[3 * v + c]
    pin = { v, vs, off, target: [X[3 * v], X[3 * v + 1], X[3 * v + 2]], start: [X[3 * v], X[3 * v + 1], X[3 * v + 2]] }
    return { v, ring: vs.length }
  }
  const move = (p) => { if (pin) pin.target = [p[0], p[1], p[2]] }
  const release = () => { pin = null }
  const holdPin = () => {
    if (!pin) return
    const { vs, off, target } = pin
    for (let k = 0; k < vs.length; k++) { const j = 3 * vs[k]; X[j] = target[0] + off[3 * k]; X[j + 1] = target[1] + off[3 * k + 1]; X[j + 2] = target[2] + off[3 * k + 2]; V[j] = V[j + 1] = V[j + 2] = 0 }
  }
  /** 한 화면 프레임(1/60초) — run.mjs와 같은 substep 수 */
  function frame() {
    for (let k = 0; k < sub; k++) { holdPin(); cloth.substep(dt) }
    holdPin()
    return X
  }
  return { mesh, n, dt, sub, prepMs, grab, move, release, frame, reset, metrics: () => cloth.metrics(), get pinned() { return pin && { v: pin.v, n: pin.vs.length, target: pin.target, start: pin.start } }, positions: () => Float32Array.from(X) }
}
