// Web Worker: 시뮬을 돌려 프레임마다 위치(Float32Array)를 보낸다. 화면은 60fps 실시간 재생(계산이 빠르면 기다린다).
// 메시지  in: {type:'start', id, garment, body, config?} | {type:'stop'}
//        out: {type:'mesh', id, tris, pieceOf, pieces, n, stats, weld(솔기 짝 점 쌍), weldSign(짝 조각 감기 방향 같음 +1 / 반대 −1), side(조각 감기 방향 바깥 +1)} · {type:'frame', id, phase, progress, simTime, gauge, pos} · {type:'done', id, phase, metrics, sew, settleSec, inputHash}
import { createRun } from './run.mjs'
import { weldInfo } from './weld.mjs'
import { simInputHash } from './input-hash.mjs'
import { countCrossings } from '../verify/cross.mjs'

let cur = null
/** 실제로 받은 입력의 해시(V3 toile이 옛 결과를 가린다). 실패해도 재생은 막지 않는다 */
const hashOf = (m) => { try { return simInputHash({ garment: m.garment, body: m.body, config: m.config }) } catch { return null } }
const FRAME_MS = 1000 / 60

let last = null   // D1: 끝난 run(같은 옷 · 몸에서 팔만 다시 옮길 때 이어서 쓴다)
self.onmessage = (e) => {
  const m = e.data
  if (m.type === 'stop') { cur = null; return }
  if (m.type === 'arm') return armMove(m)
  if (m.type === 'pose') return poseBg(m)
  if (m.type !== 'start') return
  last = null
  const token = {}
  cur = token
  const t0 = performance.now()
  const run = createRun({ garment: m.garment, body: m.body, config: { stallStop: true, ...(m.config || {}) } }) // 화면 재생: 정착 전 조기 종료 켬(run.mjs stalled, 사용자 결정 12/1 ②)
  const mesh = run.mesh
  // weld: 솔기 짝 점과 조각 방향 → 화면이 솔기 너머 위치·법선을 잇는다(engine/sim/weld.mjs)
  const { weld, weldSign, side } = weldInfo(mesh, run.X0, run.collider)
  self.postMessage({ type: 'mesh', id: m.id, tris: mesh.tris, pieceOf: mesh.pieceOf, pieces: mesh.pieces.map((p) => ({ id: p.id, v0: p.v0, nv: p.nv })), n: mesh.n, stats: mesh.stats, buildMs: performance.now() - t0, weld, weldSign, side: Int8Array.from(side) })
  const first = run.positions()
  self.postMessage({ type: 'frame', id: m.id, phase: 'place', progress: 0, simTime: 0, pos: first }, [first.buffer])
  if (m.fast) return fastLoop(m, run, token)
  let next = performance.now() + FRAME_MS
  const tick = () => {
    if (cur !== token) return
    run.frame()
    const pos = run.positions()
    self.postMessage({ type: 'frame', id: m.id, phase: run.phase, progress: run.progress, simTime: run.simTime, gauge: { ...run.gauge }, pos, ...(m.config?.armLower ? { armDeg: (run.collider.armAngle * 180) / Math.PI, armTo: m.config.armLower.toDeg } : {}) }, [pos.buffer])   // gauge: 진행 계기(표시 전용, run.mjs) · N3 포즈(config.armLower)일 때만 지금 팔 각도(화면 아바타가 같은 각도로)
    if (run.done) {
      // N3 포즈(config.armLower): 끝난 뒤 판정 수치 — scripts/precompute-pose.mjs와 같은 기준(관통 · 천 교차가 35° 정착보다 늘지 않음 · 다시 정착)
      let pose
      if (m.config?.armLower) { try { const cx = (P) => countCrossings(run.mesh, P)?.count ?? null, me = run.cloth.metrics(); pose = { deg: m.config.armLower.toDeg, lowerSec: run.lowerSec ?? null, settled: !!run.lowerSettled, pen: me.penetrating, cross: cx(Float32Array.from(run.cloth.X)), cross35: run.preLower ? cx(run.preLower.pos) : null } } catch { pose = { deg: m.config.armLower.toDeg, settled: !!run.lowerSettled } } }
      self.postMessage({ type: 'done', id: m.id, phase: run.phase, settled: m.config?.armLower ? !!(run.settled && run.lowerSettled) : run.settled, pose, stalled: !!run.stalled, inputHash: hashOf(m), settleSec: run.settleSec, sewSec: run.sewSec, gauge: { ...run.gauge }, sew: run.sewMetrics, metrics: run.cloth.metrics(), times: run.times })
      if (run.phase === 'done' && !run.stalled) last = { run, m, hash: hashOf(m) }
      return
    }
    const now = performance.now()
    next += FRAME_MS
    if (next < now - 100) next = now // 너무 밀리면 따라잡지 않는다
    setTimeout(tick, Math.max(0, next - performance.now()))
  }
  setTimeout(tick, FRAME_MS)
}

// S(12/15) 빠른 계산: 60fps 맞춤(계산이 빠르면 기다림) 없이 run.frame()을 쉬지 않고 부른다. frame() 순서가 같아 결과는 맞춤 경로와 비트 동일(E2 poseBg와 같은 원리).
//   화면에 보내는 위치는 m.fast(ms)마다 그때의 마지막 한 장만(작업실 hold는 어차피 숨김 · 실루엣은 그리는 비용만큼만) + 끝 프레임은 반드시 보낸 뒤 'done'.
//   한 묶음 계산 뒤 setTimeout(0)으로 쉬어 'stop'(다른 패턴 · 화면 이동) 메시지를 받는다.
function fastLoop(m, run, token) {
  const every = Math.max(8, +m.fast || 33), slice = Math.min(every, 50)
  let lastPost = performance.now()
  const post = () => {
    const pos = run.positions()
    self.postMessage({ type: 'frame', id: m.id, phase: run.phase, progress: run.progress, simTime: run.simTime, gauge: { ...run.gauge }, pos, ...(m.config?.armLower ? { armDeg: (run.collider.armAngle * 180) / Math.PI, armTo: m.config.armLower.toDeg } : {}) }, [pos.buffer])
  }
  const chunk = () => {
    if (cur !== token) return
    const t0 = performance.now()
    while (!run.done && performance.now() - t0 < slice) run.frame()
    const now = performance.now()
    if (run.done || now - lastPost >= every) { post(); lastPost = now }
    if (run.done) return finish(m, run)
    setTimeout(chunk, 0)
  }
  setTimeout(chunk, 0)
}
function finish(m, run) {
  let pose
  if (m.config?.armLower) { try { const cx = (P) => countCrossings(run.mesh, P)?.count ?? null, me = run.cloth.metrics(); pose = { deg: m.config.armLower.toDeg, lowerSec: run.lowerSec ?? null, settled: !!run.lowerSettled, pen: me.penetrating, cross: cx(Float32Array.from(run.cloth.X)), cross35: run.preLower ? cx(run.preLower.pos) : null } } catch { pose = { deg: m.config.armLower.toDeg, settled: !!run.lowerSettled } } }
  self.postMessage({ type: 'done', id: m.id, phase: run.phase, settled: m.config?.armLower ? !!(run.settled && run.lowerSettled) : run.settled, pose, stalled: !!run.stalled, inputHash: hashOf(m), settleSec: run.settleSec, sewSec: run.sewSec, gauge: { ...run.gauge }, sew: run.sewMetrics, metrics: run.cloth.metrics(), times: run.times, fast: true })
  if (run.phase === 'done' && !run.stalled) last = { run, m, hash: hashOf(m) }
}

// D1(12/11) 실시간 포즈 → 포즈(표준 아닌 패턴): 끝난 run에서 팔만 지금 각도 → toDeg로 옮기고 다시 정착(run.mjs moveArm). 배치 · 봉제 · 처음 정착은 다시 돌리지 않는다.
//   in: {type:'arm', id, toDeg, durSec} → out: 'frame'(armDeg · armTo) … 'done'(pose 판정: 옮기는 동안 관통 · 솔기 최대 · 끝 교차 ≤ 옮기기 전). 끝난 run이 없으면 {type:'arm-miss'}
function armMove(m) {
  const L = last
  if (!L || !L.run.moveArm(m.toDeg, m.durSec, { fric: 1 })) { self.postMessage({ type: 'arm-miss', id: m.id }); return }
  const run = L.run, token = {}; cur = token
  const fromDeg = run.moveFrom.deg, cx = (P) => countCrossings(run.mesh, P)?.count ?? null, crossFrom = cx(run.moveFrom.pos)
  let next = performance.now() + FRAME_MS
  const tick = () => {
    if (cur !== token) { last = null; return }   // 옮기는 중에 멈춤 → 이 run은 중간 상태라 다시 쓰지 않는다
    run.frame()
    const pos = run.positions()
    self.postMessage({ type: 'frame', id: m.id, phase: run.phase, progress: run.progress, simTime: run.simTime, gauge: { ...run.gauge }, pos, armDeg: (run.collider.armAngle * 180) / Math.PI, armTo: m.toDeg }, [pos.buffer])
    if (run.done) {
      const me = run.cloth.metrics(), LL = run.lowerLog
      const pose = { deg: m.toDeg, from: +fromDeg.toFixed(2), lowerSec: run.lowerSec ?? null, settled: !!run.lowerSettled, pen: me.penetrating, penDuring: Math.max(0, ...LL.map((l) => l.pen)), seamMaxDuring: +Math.max(0, ...LL.map((l) => l.seamMax)).toFixed(2), cross: cx(Float32Array.from(run.cloth.X)), cross35: crossFrom, live: 'move' }
      let inputHash = null; try { inputHash = simInputHash({ garment: L.m.garment, body: L.m.body, config: { ...(L.m.config || {}), armMoves: [...(L.m.config?.armMoves || []), { from: +fromDeg.toFixed(4), to: m.toDeg, durSec: m.durSec }] } }) } catch {}
      L.m = { ...L.m, config: { ...(L.m.config || {}), armMoves: [...(L.m.config?.armMoves || []), { from: +fromDeg.toFixed(4), to: m.toDeg, durSec: m.durSec }] } }
      self.postMessage({ type: 'done', id: m.id, phase: run.phase, settled: !!(run.settled && run.lowerSettled), pose, stalled: false, inputHash, settleSec: run.settleSec, sewSec: run.sewSec, gauge: { ...run.gauge }, sew: run.sewMetrics, metrics: me, times: run.times })
      if (run.phase !== 'done') last = null
      return
    }
    const now = performance.now()
    next += FRAME_MS
    if (next < now - 100) next = now
    setTimeout(tick, Math.max(0, next - performance.now()))
  }
  setTimeout(tick, FRAME_MS)
}

// E2(12/12, D6b C · 사용자 결정 12/12) 비표준 패턴 포즈 배경 미리 계산. 워커 하나 = 포즈 하나(app/silhouette.js가 코어 수만큼 띄우고 패턴이 바뀌면 terminate).
//   계산 = scripts/precompute-pose.mjs poseRun과 같다: createRun({ config: { armLower: { toDeg, durSec, fric: 1, ...포즈별 설정(E1 CALC) } } }) → 배치 → 봉제 → 35° 정착 → 팔 35° → toDeg → 다시 정착.
//   60fps 맞춤 없음(D6b B1): run.frame()을 쉬지 않고 부른다. 계산은 같은 frame() 순서라 맞춤이 있는 경로와 결과가 비트 동일(맞춤은 기다리기만 한다).
//   판정 = precompute-pose와 같은 기준(다시 정착 · 옮기는 동안과 끝 관통 0 · 솔기 틈 ≤ 2mm · 천 교차가 35° 정착보다 늘지 않음). 통과한 포즈만 data(= sim-pose 파일과 같은 형식)를 돌려준다.
//   in: {type:'pose', id, pose, garment, body, config} → out: {type:'pose-prog', id, pose, phase, progress, simTime, gauge, armDeg}(0.1초마다) · {type:'pose-done', id, pose, pass, fail, r, data|null, wallMs}
const b64 = (ta) => { const u = new Uint8Array(ta.buffer, ta.byteOffset, ta.byteLength); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s) }
function poseBg(m) {
  const T0 = performance.now(), A = m.config.armLower, deg = A.toDeg, durSec = A.durSec, { toDeg: _t, durSec: _d, fric: _f, ...calc } = A
  const prog = (run) => self.postMessage({ type: 'pose-prog', id: m.id, pose: m.pose, phase: run.phase, progress: run.progress, simTime: run.simTime, gauge: { ...run.gauge }, armDeg: run.phase === 'lower' ? (run.collider.armAngle * 180) / Math.PI : null, ms: performance.now() - T0 })
  let run
  try {
    run = createRun({ garment: m.garment, body: m.body, config: m.config })
    let tp = 0
    while (!run.done) { run.frame(); const t = performance.now(); if (t - tp > 100) { tp = t; prog(run) } }   // 맞춤 없이(B1). 진행만 0.1초마다
  } catch (e) { self.postMessage({ type: 'pose-done', id: m.id, pose: m.pose, pass: false, fail: '계산 오류 · ' + (e?.message || e), data: null, wallMs: performance.now() - T0 }); return }
  prog(run)
  const mesh = run.mesh, subBase = run.dt ? Math.round(1 / (run.dt * 60)) : null
  const r = { pose: m.pose, deg, durSec, ...(calc.sub ? { calc: { sub: calc.sub, subBase } } : {}), phase: run.phase, settled35: run.settled }
  if (!run.preLower) { r.pass = false; r.fail = '35° 정착 못 함(팔 옮기기 안 함)'; self.postMessage({ type: 'pose-done', id: m.id, pose: m.pose, pass: false, fail: r.fail, r, data: null, wallMs: performance.now() - T0 }); return }
  const X35 = run.preLower.pos, X = Float32Array.from(run.cloth.X), LL = run.lowerLog, m35 = run.preLower.metrics, mEnd = run.settleMetrics
  const cx = (Pz) => { const x = countCrossings(mesh, Pz); return x?.count ?? x }
  const during = { penMax: Math.max(...LL.map((l) => l.pen)), minDist: +Math.min(...LL.map((l) => l.minDist)).toFixed(2), seamMax: +Math.max(...LL.map((l) => l.seamMax)).toFixed(2), strainMax: +Math.max(...LL.map((l) => l.strainMax)).toFixed(3) }
  Object.assign(r, { settleSec35: +run.preLower.settleSec.toFixed(2), lowerSec: +(run.lowerSec ?? -1).toFixed(2), lowerSettled: !!run.lowerSettled,
    before: { pen: m35.penetrating, seamMax: +m35.seamMax.toFixed(2), cross: cx(X35) }, after: { pen: mEnd.penetrating, minDist: +mEnd.minDist.toFixed(2), seamMax: +mEnd.seamMax.toFixed(2), strainMax: +mEnd.strainMax.toFixed(3), speed99: +mEnd.speed99.toFixed(2), cross: cx(X) }, during, frames: run.track.length })
  r.pass = run.phase === 'done' && r.lowerSettled && during.penMax === 0 && r.after.pen === 0 && during.seamMax <= 2 && r.after.seamMax <= 2 && !(r.after.cross > r.before.cross)
  if (!r.pass) r.fail = [run.phase !== 'done' && `phase ${run.phase}`, !r.lowerSettled && `다시 정착 못 함(${r.lowerSec}초)`, during.penMax > 0 && `옮기는 중 관통 최대 ${during.penMax}점`, r.after.pen > 0 && `끝 관통 ${r.after.pen}점`, during.seamMax > 2 && `솔기 틈 ${during.seamMax}mm`, r.after.cross > r.before.cross && `천 교차 ${r.before.cross} → ${r.after.cross}`].filter(Boolean).join(' · ')
  if (!r.pass) { self.postMessage({ type: 'pose-done', id: m.id, pose: m.pose, pass: false, fail: r.fail, r, data: null, wallMs: performance.now() - T0 }); return }
  const { weld, weldSign, side } = weldInfo(mesh, run.X0, run.collider)
  const tris = mesh.n < 65536 ? Uint16Array.from(mesh.tris) : Uint32Array.from(mesh.tris), Q = 0.05, n3 = mesh.n * 3
  const track = new Int16Array(run.track.length * n3); run.track.forEach((f, i) => { const o = i * n3; for (let k = 0; k < n3; k++) track[o + k] = Math.round(f.pos[k] / Q) })
  const data = {   // scripts/precompute-pose.mjs data와 같은 형식(화면 재생 · 전환이 그대로 읽는다). key = app/silhouette.js keyOf
    v: 1, key: m.key ?? null, item: m.garment?.item === 'shirt' ? 'shirt' : 'tee', bodyId: m.body?.id, n: mesh.n, trisType: tris instanceof Uint16Array ? 'u16' : 'u32', pose: m.pose, bg: true,
    mesh: { tris: b64(tris), pieceOf: b64(Uint16Array.from(mesh.pieceOf)), pieces: mesh.pieces.map((p) => ({ id: p.id, v0: p.v0, nv: p.nv })), stats: mesh.stats, weld: weld ? b64(Uint32Array.from(weld)) : null, weldType: 'u32', weldSign: weldSign ? b64(Int8Array.from(weldSign)) : null, side: b64(Int8Array.from(side)) },
    pos: b64(X), sewSec: run.sewSec, settleSec: run.preLower.settleSec, settled: true, metrics: mEnd, sew: run.sewMetrics, wallSec: +((performance.now() - T0) / 1000).toFixed(2), inputHash: hashOf(m),
    arm: { fromDeg: 35, toDeg: deg, durSec, fric: 1, ...calc, lowerSec: run.lowerSec, q: Q, frames: run.track.map((f) => ({ t: f.t, deg: +((f.alpha * 180) / Math.PI).toFixed(4) })), track: b64(track), basis: '[튜닝] 포즈 각도: N3(12/11) 사용자 지정 자세(손 내리기 · 양팔 벌리기 · 손 들기), 공개 표준 각도 아님' },
    preLower: { pos: b64(Float32Array.from(X35)), settleSec: run.preLower.settleSec, metrics: m35 },
    check: { pass: true, deg, settled: r.lowerSettled, lowerSec: r.lowerSec, pen: r.after.pen, penDuring: during.penMax, minDist: r.after.minDist, seamMax: r.after.seamMax, cross: r.after.cross, cross35: r.before.cross, bg: true, ...(calc.sub ? { calc: { sub: calc.sub, subBase, label: `substep ×${+(calc.sub / subBase).toFixed(2)}` } } : {}) },
  }
  self.postMessage({ type: 'pose-done', id: m.id, pose: m.pose, pass: true, r, data, wallMs: performance.now() - T0 })
}
