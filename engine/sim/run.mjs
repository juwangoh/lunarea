// 시뮬 진행: 배치(S2) → 봉제(S3, 중력 끔) → 정착(S4, 중력 켬). 조금씩 step()으로 진행하고 지표·단계 콜백을 준다.
import { buildMesh } from './mesh.mjs'
import { placeMesh } from './place.mjs'
import { makeCollider } from './collide.mjs'
import { createCloth } from './solver.mjs'
import { garmentToIR } from '../draft/to-ir.mjs'
import { irToLegacy } from '../ir/to-legacy.mjs'
import { fabricSI, fusedSI } from './material.mjs'
import { armAngleAt, ARM_ANGLE } from '../body/build.mjs'

export const RIB = { gsm: 220, stretch: { weft: 0.95, warp: 0.3 }, bend: { weft: 0.03, warp: 0.04 }, friction: 0.55 }
const fabricOf = (f) => ({ type: f.type, gsm: f.gsm, stretch: f.stretch, bend: f.bend, friction: f.friction ?? 0.5, si: fabricSI(f) }) // si: KES 공개값 기반 SI 강성(material.mjs), 없으면 상대값 경로

export const CONFIG = {
  h: 17.8,
  frameHz: 60, sub: 10,          // 프레임당 substep (dt = 1/(60·10))
  sewMaxSec: 12, sewHoldSec: 1,  // S3: 최대 시간, 램프 뒤 유지
  sewAlpha: [10, 1e-8],        // 솔기 컴플라이언스 시작 → 끝(로그 램프)
  sewRampSec: 3,
  sewDamp: 12, settleDamp: 6,
  seamTol: 1.5,                  // mm: S3 종료 기준(통과 기준은 2mm)
  settleMaxSec: 30, settleCalmSec: 1, calmSpeed: 1.0, // mm/s
  selfInSew: true,
  // 준정적 봉제(F 1203): 솔기 짝 간격을 배치 간격 × (1 → 0, smoothstep)으로만 줄인다. 예전에는 컴플라이언스만 램프라 첫 0.1초에 천이 최고 속도(800mm/s)로 날아와
  //   겨드랑이에서 변끼리 지나가고(교차) 정착 모양이 갈렸다. 0이면 예전 방식. 2.5 = sewRampSec 안에서 끝남 [튜닝]
  sewGapSec: 2.5,
  // 중력 램프(F 1203): 정착 시작에 중력을 한 번에 켜면 겨드랑이가 0.15초에 50mm 떨어지며 교차가 새로 생겼다. 정착 판정(calm)은 램프가 끝난 뒤부터 센다 [튜닝]
  gravRampSec: 1,
  // 중력 램프 동안 몸 마찰을 끄고(입고 털어 내리듯 제자리까지 미끄러짐) 램프 뒤 fricOnSec 동안 켠다. 켜 둔 채로는 봉제 때 닿은 자리(엉덩이)에 걸려 뒤판이 접히거나 7~10초씩 흘러내렸다 [튜닝]
  rampFric: 0, fricOnSec: 0.2,
}

// 품목별 시뮬 설정(substep·신축 반복 등)은 IR의 meta.simHint가 담는다(우븐 셔츠 값은 engine/draft/shirt/to-ir.mjs SHIRT_SIM_HINT). [튜닝, ④에서 계산으로 교체]

export function createRun({ garment: g0, body, fabrics, config = {} }) {
  const ir = garmentToIR(g0) // 입력이 SimGarment v1이면 그대로, 옛 Garment(티셔츠·셔츠)면 to-ir로 컴파일
  const garment = irToLegacy(ir) // IR → mesh·place가 읽는 조각·솔기 형식(engine/ir/to-legacy.mjs)
  const hint = ir.meta.simHint || {}
  const C = { ...CONFIG, ...hint, ...config }
  if (hint.cloth && config.cloth) C.cloth = { ...hint.cloth, ...config.cloth, ...(hint.cloth.selfOpts || config.cloth.selfOpts ? { selfOpts: { ...hint.cloth.selfOpts, ...config.cloth.selfOpts } } : {}) }
  const t0 = now()
  const mesh = buildMesh(garment, { h: C.h })
  // 다리 충돌면 길이 = 옷 밑단(조각 세로 길이 최대, 목옆점 기준) − 100mm까지, 최소 무릎(td-fix-01 6절)
  // 몸통에 감기는 뿌리 조각 = IR anchor(landmark)를 가진 조각
  const rooted = new Set(garment.pieces.filter((p) => p.anchor).map((p) => p.id))
  let hemDepth = 0
  for (let i = 0; i < mesh.n; i++) if (rooted.has(mesh.pieces[mesh.pieceOf[i]].id)) hemDepth = Math.max(hemDepth, mesh.rest[2 * i + 1])
  const collider = makeCollider(body, { legTo: -hemDepth - 100 })
  const X0 = placeMesh(mesh, garment, body, { collider })
  // 셔츠 부속(스탠드·깃·커프): 겉감 + 접착 심지 복합포(material.mjs fusedSI). 티셔츠: 립(RIB)
  const fusedOf = (f, tp) => ({ ...fabricOf(f), gsm: f.gsm + tp.gsm / 2, fused: true, si: fusedSI(f, tp, C.fusedRatio) }) // gsm: 겹마다(solver가 layers 2로 곱함) 겉감 + 심지 반
  const fb = fabrics || { body: fabricOf(garment.fabric), trim: garment.fabric?.trimProps ? fusedOf(garment.fabric, garment.fabric.trimProps) : RIB }
  // 자기 충돌 전체 넓은 검사 주기: 0.1초(티 sub 10 = 60 substep 그대로, 셔츠 sub 20 = 120). 그 사이는 움직인 점만 다시 찾는다
  const clothOpts = { ...C.cloth, selfOpts: { every: 6 * C.sub, ...C.cloth?.selfOpts } }
  const cloth = createCloth({ mesh, X0, fabrics: fb, collider, opts: clothOpts })
  const dt = 1 / (C.frameHz * C.sub)
  const run = { mesh, collider, cloth, X0, phase: 'place', progress: 0, done: false, log: [], times: { build: now() - t0, sew: 0, settle: 0 }, calm: 0, simTime: 0 }
  run.dt = dt; run.mu0 = cloth.state.friction   // P4b 8 텐션 보기(engine/sim/grab.mjs)가 같은 substep · 마찰로 이어서 돌린다. 읽기 전용 — 계산은 바뀌지 않는다
  let stageT = 0
  const mu0 = cloth.state.friction, rampEnd = C.gravRampSec ? C.gravRampSec + C.fricOnSec : 0
  cloth.state.gravity = 0; cloth.state.damp = C.sewDamp; if (C.sewGapSec) cloth.state.seamGap = 1
  // 접어 내린 조각(깃)은 봉제 중 몸판(굵은 조각)과 부딪히지 않는다(F 1204): 스탠드와는 부딪혀 지나가지 않지만, 넥 솔기를 조일 때 몸판 두께(4mm)가 무중력의 깃을 밀어 올려 여 B 5벌 중 2~3벌이 위로 뒤집혔다.
  //   정착(중력)부터 다시 부딪히고 층 순서로 바깥에 얹힌다
  { const mask = mesh.pieces.map((pc) => (garment.pieces.find((p) => p.id === pc.id)?.placement?.foldDown ? 1 : 0)); if (mask.includes(1)) cloth.selfC?.setFoldMask?.(mask) }
  if (cloth.selfC?.setFine && C.fineSelfInSew === false) cloth.selfC.setFine(false) // [튜닝: 계산 비용] 봉제 중 5mm 조각 쌍 수만 개 → 넓은 검사가 프레임당 수백 ms. 접힌 배치 + 층 순서(정착에서 층으로 쪽을 정함)로 엇갈림을 되돌린다
  cloth.state.selfOn = C.selfInSew !== false // 자기 충돌은 봉제 시작부터(엔진 수정 2: 배치가 깨끗하고 쪽을 기억하므로 조각이 날아와도 엇갈리지 않는다)
  // 진행 계기(P3c 12/10, 표시 전용 — 읽기만 하고 물리·판정에 쓰지 않는다): 단계 안 실제 진행률과 판정 수치를 실제 단위로.
  //   예전 progress는 시간 비율(봉제 = 램프 3초 / 정착 = 6초)이라 봉제가 3초에 100%가 된 뒤 솔기 틈 판정을 기다리고, 정착은 6초에 100%가 되거나 판정 전에 50%에서 바로 끝났다.
  //   봉제: 솔기 최대 틈(mm)이 배치 때 틈에서 seamTol까지 줄어든 비율(로그)과 최소 시간(램프+유지) 비율 중 작은 값.
  //   정착: 중력 램프(rampEnd) → 99% 점 속도(mm/s)가 램프 끝 값에서 calmSpeed까지 줄어든 비율(로그) → 그 아래로 calm 초 유지. 판정이 나기 전에는 0.99를 넘지 않는다
  const sewMinSec = Math.max(C.sewRampSec + 0.3, C.sewRampSec + C.sewHoldSec)
  const gauge = { stage: 'sew', stageSec: 0, seamMax: null, seam0: null, seamTol: C.seamTol, sewMinSec, sewMaxSec: C.sewMaxSec, speed99: null, speed0: null, calmSpeed: C.calmSpeed, calm: 0, calmNeed: C.settleCalmSec, ramp: 0, rampSec: rampEnd, settleMaxSec: C.settleMaxSec }
  run.gauge = gauge
  const frac = (v, v0, v1) => (v == null || v0 == null || !(v0 > v1) ? 0 : Math.max(0, Math.min(1, Math.log(Math.max(v0, 1e-9) / Math.max(v, 1e-9)) / Math.log(v0 / v1))))
  const lg = (a, b) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * Math.min(1, Math.max(0, stageT / C.sewRampSec)))
  run.phase = 'sew'

  /** 한 프레임(60Hz) 진행 */
  run.frame = () => {
    if (run.done) return
    const w0 = now()
    if (run.phase === 'lower') lowerFrame(dt) // M 팔 내리기(시연 캐시 전용, config.armLower가 있을 때만)
    else for (let k = 0; k < C.sub; k++) cloth.substep(dt)
    stageT += 1 / C.frameHz; run.simTime += 1 / C.frameHz
    const phaseNow = run.phase
    if (phaseNow === 'sew') {
      cloth.state.seamAlpha = lg(C.sewAlpha[0], C.sewAlpha[1])
      if (C.sewGapSec) { const t = Math.min(1, stageT / C.sewGapSec); cloth.state.seamGap = 1 - t * t * (3 - 2 * t) }
      gauge.stageSec = stageT
      if (Math.round(stageT * C.frameHz) % 6 === 0) { gauge.seamMax = cloth.seamMaxNow(); if (gauge.seam0 == null) gauge.seam0 = gauge.seamMax }   // 표시용 읽기(0.1초마다)
      run.progress = Math.min(0.99, Math.min(stageT / sewMinSec, gauge.seamMax == null ? 0 : frac(gauge.seamMax, gauge.seam0, C.seamTol)))
      // 봉제 끝 판정(12/1 성능, 결과 같음): 유지 시간 전에는 판정이 늘 거짓이라 지표를 계산하지 않고, 그 뒤에는 솔기 틈만 먼저 본다. 끝날 때만 전체 지표(sewMetrics)
      if ((stageT >= C.sewRampSec + 0.3 && stageT >= C.sewRampSec + C.sewHoldSec) || stageT >= C.sewMaxSec) {
        if ((cloth.seamMaxNow() <= C.seamTol && stageT >= C.sewRampSec + C.sewHoldSec) || stageT >= C.sewMaxSec) {
          const m = cloth.metrics()
          run.sewMetrics = m; run.sewSec = stageT
          run.log.push(['sew', stageT, m])
          run.phase = 'settle'; stageT = 0; run.calm = 0; cloth.selfC?.setFoldMask?.(null)
          cloth.state.gravity = C.gravRampSec ? 0 : 9810; if (C.gravRampSec) cloth.state.friction = mu0 * C.rampFric; cloth.state.damp = C.settleDamp; cloth.state.selfOn = true
          cloth.selfC?.setSettle?.() // 자기 충돌 정착 설정(selfOpts.settleDeep, 기본 없음 → 아무것도 안 함)
          if (cloth.selfC?.setFine) cloth.selfC.setFine(true) // 작은 조각(깃·스탠드·커프) 자기 충돌을 정착부터(봉제 중에는 끔: 넓은 검사 비용)
          run.progress = 0
          Object.assign(gauge, { stage: 'settle', stageSec: 0, seamMax: m.seamMax, sewSec: run.sewSec })
        }
      }
      run.times.sew += now() - w0
    } else if (phaseNow === 'settle') {
      gauge.stageSec = stageT; gauge.ramp = rampEnd ? Math.min(1, stageT / rampEnd) : 1
      if (C.gravRampSec && stageT <= C.gravRampSec + C.fricOnSec + 0.05) {
        cloth.state.gravity = 9810 * Math.min(1, stageT / C.gravRampSec)
        cloth.state.friction = mu0 * Math.max(C.rampFric, Math.min(1, (stageT - C.gravRampSec) / C.fricOnSec))
      }
      if (Math.round(stageT * C.frameHz) % 6 === 0) {
        const m = cloth.metrics()
        run.calm = stageT > rampEnd && m.speed99 < C.calmSpeed ? run.calm + 0.1 : 0
        gauge.speed99 = m.speed99; gauge.calm = run.calm; if (stageT > rampEnd && gauge.speed0 == null) gauge.speed0 = Math.max(m.speed99, C.calmSpeed * 1.01)
        run.progress = Math.min(0.99, 0.15 * gauge.ramp + 0.6 * (stageT > rampEnd ? frac(m.speed99, gauge.speed0, C.calmSpeed) : 0) + 0.25 * Math.min(1, run.calm / C.settleCalmSec))
        if (!Number.isFinite(m.rmsSpeed) || m.nan) { run.done = true; run.phase = 'failed' }
        if (run.calm >= C.settleCalmSec || stageT >= C.settleMaxSec) { run.done = true; run.phase = 'done'; run.settleSec = stageT; run.settleMetrics = m; run.settled = run.calm >= C.settleCalmSec; if (run.settled) run.progress = 1 }   // 100%는 정착 판정(calm)이 난 때만. 30초 시간 끝은 진행률 그대로
        else if (C.stallStop && stalled(m.speed99)) { run.done = true; run.phase = 'done'; run.settleSec = stageT; run.settleMetrics = m; run.settled = false; run.stalled = true }   // 조기 종료(떨림 남음)는 정착 판정이 아니다 → 진행률 그대로
        if (run.done) { gauge.stage = run.phase; gauge.settled = !!run.settled; gauge.stalled = !!run.stalled; gauge.settleSec = run.settleSec }
        if (run.done && run.settled && C.armLower) lowerStart(m)
      }
      run.times.settle += now() - w0
    } else if (phaseNow === 'lower') lowerCheck(w0)
  }
  // ---- M 팔 내리기(12/5, docs/plan-1208-final.md 2절): 정착 뒤 팔 35° → toDeg를 durSec 동안 천천히(armAngleAt smoothstep) 내리고 다시 정착.
  // 실시간 기본값(config.armLower 없음)에서는 이 코드가 한 줄도 돌지 않는다. 시연 캐시(scripts/precompute-arm.mjs)만 켠다.
  // run.track: 내리기 시작부터 recordEvery(내리는 동안)·recordEveryAfter(다시 정착) 프레임마다 {t, alpha, pos} — 캐시 재생(프레임별 팔 각도)용. run.lowerLog: 0.1초마다 관통·솔기·속도
  // fric: 내리는 동안 몸 마찰 배수(정착 램프 rampFric과 같은 '입고 털어 내리기'), 내린 뒤 fricOnSec 동안 원래 값으로. 1이면 마찰 그대로 [튜닝]
  const AL_DEF = { fromDeg: 35, toDeg: 20, durSec: 2, maxSec: 15, recordEvery: 6, recordEveryAfter: 18, fric: 1, fricOnSec: 0.5 }
  let AL = C.armLower ? { ...AL_DEF, ...C.armLower, fromDeg: 35 } : null
  function lowerStart(m) {
    run.preLower = { settleSec: run.settleSec, metrics: m, pos: run.positions() }
    run.done = false; run.phase = 'lower'; stageT = 0; run.calm = 0; run.progress = 0
    run.track = [{ t: 0, alpha: ARM_ANGLE, pos: run.positions() }]; run.lowerLog = []
    cloth.state.friction = mu0 * AL.fric
  }
  // E1(12/12) AL.sub(꺼짐 기본): 팔 옮기는 단계(lower: 옮기기 + 다시 정착)에서만 프레임당 substep 수. 시간 간격은 그만큼 잘게(프레임 길이 그대로).
  //   D6a A1: 셔츠 여 벌리기는 sub 20 → 40에서 교차 22 → 0(test/out/d6a-1211). 포즈마다 통과한 설정이 다르다(경계선) → scripts/precompute-pose.mjs CALC가 포즈별로 고른다.
  //   AL.sub가 없으면 예전 식 그대로(같은 dt · 같은 반복 횟수 → 비트 동일). 처음 배치 · 봉제 · 35° 정착은 이 값을 읽지 않는다(정착 해시 불변)
  function lowerFrame(dt) {
    const S = AL.sub || C.sub, d2 = AL.sub ? (dt * C.sub) / S : dt
    for (let k = 0; k < S; k++) { run.collider.setArmAngle(armAngleAt(stageT + (k + 1) * d2, { fromDeg: AL.fromDeg, toDeg: AL.toDeg, durSec: AL.durSec })); cloth.substep(d2) }
  }
  // D1(12/11) 포즈 → 포즈: 끝난(다시 정착한) 상태에서 팔만 지금 각도 → toDeg로 옮기고 다시 정착(봉제 · 처음 정착을 다시 돌리지 않는다). 같은 lowerFrame · lowerCheck 계산.
  //   run.track · lowerLog는 이번 옮기기부터 새로 쌓는다. 이전 끝 상태는 run.moveFrom(pos)에 남긴다. 기본 경로(armLower · moveArm 없음)에서는 한 줄도 돌지 않는다
  run.moveArm = (toDeg, durSec, opts = {}) => {
    if (!run.done || run.phase !== 'done') return false
    const fromDeg = (run.collider.armAngle * 180) / Math.PI
    AL = { ...AL_DEF, ...(AL || {}), ...opts, fromDeg, toDeg, durSec }
    run.moveFrom = { deg: fromDeg, pos: run.positions(), metrics: cloth.metrics() }
    run.done = false; run.phase = 'lower'; stageT = 0; run.calm = 0; run.progress = 0; run.lowerSec = undefined; run.lowerSettled = undefined
    run.track = [{ t: 0, alpha: run.collider.armAngle, pos: run.positions() }]; run.lowerLog = []
    cloth.state.friction = mu0 * AL.fric
    return true
  }
  function lowerCheck(w0) {
    const f = Math.round(stageT * C.frameHz)
    run.progress = Math.min(1, stageT / AL.durSec)
    const fricEnd = AL.fric === 1 ? AL.durSec : AL.durSec + AL.fricOnSec
    if (AL.fric !== 1) cloth.state.friction = mu0 * Math.min(1, AL.fric + (1 - AL.fric) * Math.max(0, (stageT - AL.durSec) / AL.fricOnSec))
    const rec = stageT <= AL.durSec + 1e-9 ? AL.recordEvery : AL.recordEveryAfter // 내리는 동안 10fps, 다시 정착하는 동안 약 3fps(재생은 프레임 사이를 직선 보간)
    if (f % rec === 0) run.track.push({ t: +stageT.toFixed(4), alpha: run.collider.armAngle, pos: run.positions() })
    if (f % 6 === 0) {
      const m = cloth.metrics()
      run.lowerLog.push({ t: +stageT.toFixed(2), deg: +((run.collider.armAngle * 180) / Math.PI).toFixed(2), pen: m.penetrating, minDist: +m.minDist.toFixed(2), seamMax: +m.seamMax.toFixed(2), speed99: +m.speed99.toFixed(2), strainMax: +m.strainMax.toFixed(3) })
      run.calm = stageT > fricEnd && m.speed99 < C.calmSpeed ? run.calm + 0.1 : 0
      if (!Number.isFinite(m.rmsSpeed) || m.nan) { run.done = true; run.phase = 'failed'; run.lowerSettled = false }
      else if (run.calm >= C.settleCalmSec || stageT >= AL.durSec + AL.maxSec) {
        run.done = true; run.phase = 'done'; run.lowerSec = stageT; run.lowerSettled = run.calm >= C.settleCalmSec; run.settleMetrics = m; run.progress = 1
        if (f % rec !== 0) run.track.push({ t: +stageT.toFixed(4), alpha: run.collider.armAngle, pos: run.positions() })
      }
    }
    run.times.lower = (run.times.lower || 0) + now() - w0
  }
  run.positions = () => Float32Array.from(cloth.X)
  // 정착 전 조기 종료(재생 정책, 사용자 결정 12/1 ②: '가슴56 여는 지금은 정착 전 조기 종료 재생 정책, 근본은 막 모델'). 화면 재생(worker.mjs)만 켠다 — Node 검사는 그대로 30초까지.
  // 정착하는 경우는 speed99가 계속 줄어든다(표준 티 여 22 → 6.9 → 4.7 → 2.4 → 1.5 → 0.6, 0.5초 간격). 떨림이 남는 경우(가슴56 여 겨드랑이)는 1.5초부터 4~5mm/s에서 줄지 않는다(fix-1202b 갈래 Y 측정).
  // 그래서 정착 minSec 뒤, 최근 windowSec 동안의 최솟값이 그 전 최솟값의 ratio배보다 작아지지 않으면(더 줄지 않음) 멈추고 settled=false·stalled=true로 알린다. 값 3·5·0.9 [튜닝]
  const spHist = []
  function stalled(sp) {
    const o = C.stallStop === true ? {} : C.stallStop, minSec = o.minSec ?? 3, win = o.windowSec ?? 5, ratio = o.ratio ?? 0.9
    if (stageT <= rampEnd) return false // 중력 램프 동안은 느린 게 당연하다
    spHist.push([stageT, sp])
    if (stageT < Math.max(minSec, win) + rampEnd) return false
    let old = Infinity, recent = Infinity
    for (const [t, v] of spHist) { if (t < stageT - win) old = Math.min(old, v); else recent = Math.min(recent, v) }
    return old < Infinity && recent > ratio * old
  }
  return run
}
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())

/** S3까지만 / 끝까지 (Node 테스트용) */
export function runUntil(run, stop = 'done', maxFrames = 1e6) {
  let f = 0
  while (!run.done && f++ < maxFrames) {
    if (stop === 'sewn' && run.phase === 'settle') break
    run.frame()
  }
  return run
}
