// 봉제 시뮬레이션 보기: engine/sim/worker.mjs가 보내는 위치를 three 메쉬에 그린다. 조각이 몸 둘레에서 당겨져 붙는 과정이 그대로 보인다.
import * as THREE from 'three'
import { weldGroups, weldPositions, weldNormals, liftPositions } from '/engine/sim/weld.mjs'
import { buildMesh } from '/engine/sim/mesh.mjs'
import { simInput } from '/engine/draft/to-ir.mjs'
import { CONFIG } from '/engine/sim/run.mjs'
import { createTrim, wovenNormalMap, wovenUV, WOVEN, TRIM } from '/app/sim-trim.js'
import { vertexStrain, topRegions, strainColors, strainLimit } from '/app/strain-map.js'
import { smoothSurface, edgeBand, seamField, knitNormalMap, knitUV, KNIT, patchSeamShader, RPLUS } from '/app/render-plus.js'
import { storeKey, getMem, getStored, putStored, lead as storeLead, join as storeJoin, takeWorker } from '/app/sim-store.js'   // S(12/15): 같은 시뮬 입력은 한 번만 계산(작업실 ↔ 실루엣 · 새로고침)
// S(12/15) 빠른 계산(engine/sim/worker.mjs fastLoop): 60fps에 맞춰 기다리지 않고 쉬지 않고 계산(결과 비트 동일). 화면에 보내는 간격(ms): 실루엣 33 · 작업실(hold, 계산 중 숨김) 150.
//   끄기: ?simfast=0 · window.__simFast = false → 예전 60fps 실시간 재생
const fastOn = () => { try { if (window.__simFast === false) return false; return new URLSearchParams(location.search).get('simfast') !== '0' } catch { return true } }

// 화면 1203-1(작업대 3D): opts.hold = 새 계산이 끝날 때까지 이전 정착 결과를 그대로 보인다(info.stale = 지금 보이는 것이 옛 결과). 기본(실루엣 화면)은 예전과 같다
// P3(12/10) 원단 칩(F)별 표현 → P3b 재작업: 노멀·거칠기만 바꾼 1차 값은 전신 거리에서 차이가 안 보였다(웨일 1mm = 전신에서 0.4px, 실제 옷도 그 거리에서 결은 안 보인다).
// 전신에서 실제로 달라 보이는 것은 광택과 표면의 마름이라 그쪽을 칩마다 나눈다: 레이온 = 매끈하고 윤이 흐름(거칠기 낮음 · 환경 반사 · 좁은 sheen), 무거운 면일수록 = 마르고 보송(거칠기 1 · 넓고 센 sheen · 반사 없음).
// 결(웨일) 굵기는 무게 순으로 조금씩만(repeat: 표준 1mm → 슈퍼 헤비 약 1.5mm, 실 굵기 범위 안) — '가까이'에서 보인다. 값은 전부 [튜닝: test/out/p3b-1210 칩 4종 전신 · 가까이 캡처]. 표준 면 = 예전 KNIT 값 그대로
export const FABRIC_LOOK = {
  'ray-sj-160': { normalScale: 0.16, roughness: 0.55, sheen: 0.25, sheenRoughness: 0.4, env: 0.2, repeat: 1.3 },
  'cot-sj-170': { normalScale: KNIT.normalScale, roughness: KNIT.roughness, sheen: KNIT.sheen, sheenRoughness: KNIT.sheenRoughness, env: null, repeat: 1 },
  'cot-sj-220': { normalScale: 0.5, roughness: 0.98, sheen: 0.9, sheenRoughness: 0.88, env: 0.1, repeat: 0.8 },
  'cot-sj-270': { normalScale: 0.75, roughness: 1, sheen: 1, sheenRoughness: 1, env: 0.05, repeat: 0.66 },
}
// 단색 보기(CLO-SET '단색'): 같은 재질에서 결 노멀 · sheen만 0으로(색은 그대로 → P2 색 바꾸기가 모든 보기에서 같은 재질로 간다)
const FLAT = { normalScale: 0, sheen: 0.0001, roughness: 0.92 }

// opts.p3 = P3 무대(app/studio.js)가 켜져 있으면 { mark(mesh, kind) } — 새 천 메쉬에 그림자·환경맵 세기를 단다. 없으면 예전 그대로
/** 12/14 T1 스위치: 부자재 3D 층(천에 붙는 오버레이). ?trim3d=0 · window.__trim3d = false면 끔(예전 셔츠 점선 · 티 없음) */
export const trim3dOn = () => { try { if (window.__trim3d === false) return false; if (window.__trim3d === true) return true; return new URLSearchParams(location.search).get('trim3d') !== '0' } catch { return true } }
export function createSimView(scene, onEvent, { hold = false, p3 = null } = {}) {
  let worker = null, seq = 0, mesh = null, geo = null, mat = null
  let heldPos = null, applying = false
  let rawPos = null               // 지금 실행(seq)의 마지막 원래 위치: 솔기 잇기·띄우기(lift) 전. 끝날 때 doneMsg.cloth로 넘긴다(toile 천끼리 교차)
  const newRun = () => { if (ten.on) { tw?.postMessage({ type: 'stop' }); cancelAnimationFrame(tenBack); Object.assign(ten, { ready: false, grabbing: false, releasing: false, v: null, val: null, id: null }); tenFrom = null; tenEmit() } rawPos = null; info.doneMsg = null; info.gauge = null; info.pose = null; info.rewind = false; info.stalled = false; info.sewSec = null; info.settled = undefined; info.settleSec = undefined }
  let prev = null                 // hold: 이전 결과 한 벌 { mesh, geo, mat, surf, band, trim, hl }
  let restCur = null, hl = null, hlRules = null   // N1: 솔기 강조(빨간 띠). hlRules = 변 id 정규식 목록
  // R+ 렌더(app/render-plus.js): geo = 시뮬 점(계산용, 그리지 않음) → surf.geo = 세분화한 그리는 메쉬, band = 천 끝 두께 띠
  let surf = null, band = null
  const rstat = { frames: 0, ms: 0, maxMs: 0 } // 그리는 메쉬 갱신(세분화 + 띠 + 그리는 층) 시간
  // 셔츠 그리는 층(app/sim-trim.js, docs/shirt-3d-detail.md R): garment.sim이 있을 때만. 티셔츠는 아래 경로가 예전과 한 글자도 같다
  let gar = null, meshH = CONFIG.h, trim = null
  let lookFabric = null, flatOn = false   // P3: F 원단 비교로 재생 중인 칩 id(null = garment 원단) · 단색 보기
  const info = { id: 0, phase: 'idle', progress: 0, simTime: 0, hasFrames: false, done: false, metrics: null, stats: null }
  const emit = (extra) => onEvent?.({ ...info, ...extra })

  function ensureWorker() {
    if (worker) return worker
    worker = takeWorker()   // S: 미리 띄워 둔 워커(모듈을 이미 받음)가 있으면 그것
    // S(12/15): 실루엣(hold 아님)은 워커 프레임을 받은 즉시 그리지 않고 다음 화면 프레임(rAF)에 마지막 한 장만 그린다.
    //   그리는 비용(세분화 · 띠 · 박음질 층)이 프레임 간격보다 길면 메시지가 밀려 화면이 계산보다 점점 늦어졌다(느린 PC). 끝('done') 전에는 남은 한 장을 먼저 그린다(마지막 위치 그대로)
    worker.onmessage = (e) => {
      const m = e.data
      if (m.type === 'frame' && !hold && m.id === seq && m.phase !== 'place') { const had = pendFrame; pendFrame = m; if (!had) pendRaf = requestAnimationFrame(flushFrame); return }
      flushFrame(); handle(m)
    }
    worker.onerror = (e) => { console.error('시뮬 워커 오류', e.message); info.phase = 'failed'; emit({ error: e.message }) }
    return worker
  }
  let pendFrame = null, pendRaf = 0
  function flushFrame() { cancelAnimationFrame(pendRaf); const m = pendFrame; pendFrame = null; if (m) handle(m) }
  // 워커 메시지와 미리 계산한 결과(startCached)가 같은 길로 들어온다
  function handle(m) {
      if (m.id !== seq) return // 이전 계산의 늦은 메시지
      if (m.type === 'arm-miss') { const f = liveSrc?.miss; liveSrc = null; f?.(); return }   // D1: 워커에 이어 쓸 run이 없음 → 부른 쪽이 처음부터 계산
      if (m.type === 'mesh') {
        if (lead && lead.id === m.id) lead.mesh = { n: m.n, tris: m.tris, pieceOf: m.pieceOf, pieces: m.pieces, stats: m.stats, weld: m.weld, weldSign: m.weldSign, side: m.side }
        disposeMesh(); armPos = null
        geo = new THREE.BufferGeometry()
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(m.n * 3), 3).setUsage(THREE.DynamicDrawUsage))
        geo.setIndex(new THREE.BufferAttribute(m.tris, 1))
        // 같은 garment로 메쉬를 화면에서 한 번 더 만들어 조각 2D 좌표(rest)를 얻는다. 워커·캐시 메쉬와 점·삼각형이 같을 때만 쓴다
        // (R+: 티셔츠도 니트 결 uv·솔기 퍼커링에 rest가 필요해 셔츠만이 아니라 모든 옷에서 만든다. 그리는 층 trim은 셔츠만)
        let rest = null
        if (gar) {
          try {
            const r = buildMesh(simInput(gar), { h: meshH })
            if (r.n === m.n && r.tris.length === m.tris.length && r.tris.every((v, i) => v === m.tris[i])) rest = r
            else console.warn('셔츠 그리는 층: 메쉬가 달라 그리지 않음', r.n, m.n)
          } catch (e) { console.warn('셔츠 그리는 층 실패', e) }
        }
        restCur = rest
        const woven = !!gar?.sim || gar?.fabric?.type === 'woven', kind = woven ? 'woven' : 'knit'
        // R+ 1: 그리는 메쉬 = 세분화(Phong 테셀레이션). 열린 변 판정에 솔기 잇기 점 표시가 필요
        const welded = new Uint8Array(m.n); if (m.weld) for (const v of (m.weld.length ? m.weld : [])) welded[v] = 1
        surf = smoothSurface(m.tris, m.n, { welded })
        const rgeo = surf.geo
        let uvC = null, seamC = null
        if (rest) {
          uvC = woven ? wovenUV(rest) : knitUV(rest)
          try { seamC = seamField(rest) } catch (e) { console.warn('솔기 거리 실패', e) }
        }
        if (!seamC) { seamC = new Float32Array(m.n * 2).fill(RPLUS.pucker.reach) }
        rgeo.setAttribute('seam', new THREE.BufferAttribute(surf.lerpAttr(seamC, 2), 2))
        if (uvC) rgeo.setAttribute('uv', new THREE.BufferAttribute(surf.lerpAttr(uvC, 2), 2))
        if (rest && woven) {
          // R3 우븐(평직): 미세 노멀 + 낮은 sheen. uv = 조각 2D 좌표 / 반복 길이
          mat = new THREE.MeshPhysicalMaterial({ color: '#EDEDE9', roughness: WOVEN.roughness, metalness: 0, sheen: WOVEN.sheen, sheenRoughness: WOVEN.sheenRoughness, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide,
            normalMap: wovenNormalMap(), normalScale: new THREE.Vector2(WOVEN.normalScale, WOVEN.normalScale) })
        } else if (rest) {
          // R+ 3 니트(싱글 저지): 세로 웨일 결 + 부드러운 sheen
          const lk = (p3 && FABRIC_LOOK[lookFabric || gar?.fabric?.presetId]) || KNIT
          let nm = knitNormalMap()
          if (lk.repeat && lk.repeat !== 1) { nm = nm.clone(); nm.repeat.set(lk.repeat, lk.repeat); nm.needsUpdate = true; nm.userData.own = true }   // 칩별 결 굵기(같은 그림, 반복만). 재질과 함께 버린다
          mat = new THREE.MeshPhysicalMaterial({ color: '#EDEDE9', roughness: lk.roughness, metalness: 0, sheen: lk.sheen ?? KNIT.sheen, sheenRoughness: lk.sheenRoughness ?? KNIT.sheenRoughness, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide,
            normalMap: nm, normalScale: new THREE.Vector2(lk.normalScale, lk.normalScale) })
          if (lk.env != null) mat.userData.env = lk.env
        } else
        // 흑백 무광: 옷 흰색 + 천 느낌의 sheen
        mat = new THREE.MeshPhysicalMaterial({ color: '#EDEDE9', roughness: 0.92, metalness: 0, sheen: 1, sheenRoughness: 0.55, sheenColor: new THREE.Color('#ffffff'), side: THREE.DoubleSide })
        // 양면 재질은 화면에서 뒤를 보는 삼각형(gl_FrontFacing = false)의 법선을 뒤집는다. 어깨끝·진동처럼 천이 둥글게 돌아 나가는 곳에서
        // 아주 작은 삼각형이 살짝 뒤를 보면 그 픽셀만 법선이 뒤집혀 솔기를 따라 어두운 점이 줄지어 생겼다(점 노이즈).
        // → 면 방향이 아니라 보간된 법선이 카메라 쪽인지로 앞뒤를 정한다(열린 곳으로 보이는 안쪽 면도 카메라를 보는 쪽으로 밝힌다).
        mat.onBeforeCompile = (sh) => {
          sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>',
            THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = dot( vNormal, vViewPosition ) >= 0.0 ? 1.0 : - 1.0;'))
          patchSeamShader(sh, kind) // R+ 4: 솔기 퍼커링·솔기 음영
        }
        mesh = new THREE.Mesh(rgeo, mat); mesh.frustumCulled = false; mesh.visible = false
        mat.userData.look = { normalScale: mat.normalScale?.x ?? 0, sheen: mat.sheen, roughness: mat.roughness }   // 단색 보기에서 되돌릴 값
        scene.add(mesh)
        info.stats = m.stats
        groups = m.weld ? weldGroups(m.weld, m.weldSign, m.n) : null
        outSign = m.side ? Int8Array.from(m.pieceOf, (p) => m.side[p]) : null
        // R+ 5: 천 끝 두께 = 원단 두께 × 겹(RPLUS.edge.layers). 원단 두께는 garment.fabric.thicknessMm(T 묶음 값이 오면 그 값)
        const thick = (gar?.fabric?.thicknessMm ?? 0.5) * RPLUS.edge.layers
        band = edgeBand(surf, outSign, thick, { seam: [rgeo.attributes.seam.array, 2], ...(rgeo.attributes.uv ? { uv: [rgeo.attributes.uv.array, 2] } : {}) })
        if (band.quads) { const bm = new THREE.Mesh(band.geo, mat); bm.frustumCulled = false; bm.name = 'edge-band'; mesh.add(bm) }
        if (rest && (gar?.sim || gar?.item === 'tshirt')) { trim = createTrim(gar, rest, outSign, { clothMat: mat, parts3d: trim3dOn(), uvTile: woven ? WOVEN.tileMm : KNIT.tileMm, knit: !woven }); // R3(12/12): 티셔츠도 솔기 박음질(표시 전용, 시뮬 입력 불변) · 12/14 T1 부자재 3D 층
          trim.group.userData.noAO = true; mesh.add(trim.group) } // 메쉬 자식: 보이기·숨기기를 같이 따른다
        if (p3) { p3.mark(mesh, 'cloth'); if (mat.userData.env != null) mat.envMapIntensity = mat.userData.env }
        applyLook(mat)
        paintColors() // P2: 이미 고른 원단·스티치 색을 새 천에도 바로(페이드 없이) 입힌다. 고른 게 없으면 아무것도 안 한다
        buildHl()
      } else if (m.type === 'frame' && geo) {
        rawPos = m.pos
        if (lead && lead.id === m.id) lead.h.progress({ phase: m.phase, progress: m.progress, simTime: m.simTime, gauge: m.gauge })
        if (m.armDeg != null) info.arm = { deg: m.armDeg, to: m.armTo, exact: Math.abs(m.armDeg - m.armTo) < 1e-6 }   // N3 포즈 실시간 계산(워커 config.armLower): 지금 팔 각도 → 아바타가 같은 각도로
        // hold: 계산 중인 메쉬는 숨긴 채 그리는 메쉬를 매 프레임 갱신하지 않는다(화면 스레드를 2D 조작에 남긴다). 마지막 위치만 들고 있다가 끝날 때 한 번 반영.
        // 그동안 보이는 것 = 이전 결과(있으면) 또는 빠른 실루엣(app/silhouette.js, hasFrames가 false인 동안)
        if (hold && !applying) { heldPos = m.pos; info.phase = m.phase; info.progress = m.progress; info.simTime = m.simTime; if (m.gauge) info.gauge = m.gauge; emit(); return }
        drawPos(m.pos)
        info.phase = m.phase; info.progress = m.progress; info.simTime = m.simTime; if (m.gauge) info.gauge = m.gauge   // P3c 진행 계기(엔진 실제 수치). 캐시 재생은 저장값으로 채운 gauge(cached)
        if (!info.hasFrames) { info.hasFrames = true }
        mesh.visible = visible && !prev   // hold: 이전 결과가 보이는 동안 새 메쉬는 숨긴다
        updateHl()
        emit()
      } else if (m.type === 'done') {
        if (hold) { const old = prev, hp = heldPos; prev = null; heldPos = null; if (old) disposeSet(old); if (hp && geo) { applying = true; try { handle({ type: 'frame', id: seq, phase: info.phase, progress: info.progress, simTime: info.simTime, pos: hp }) } finally { applying = false } } else if (mesh) mesh.visible = visible && info.hasFrames }
        info.stale = false
        info.pose = m.pose ?? m.gauge?.pose ?? null   // N3 포즈 판정(실시간 = 워커 계산 · 캐시 = 저장값)
        if (liveSrc && liveSrc.id === m.id) liveSrc.ok = m.phase === 'done' && !m.stalled   // D1: 실시간 결과 — 팔만 다시 옮길 수 있음
        info.done = true; info.phase = m.phase; info.metrics = m.metrics; info.settleSec = m.settleSec; info.settled = m.settled; info.stalled = !!m.stalled; info.sewSec = m.sewSec ?? info.gauge?.sewSec ?? null; if (m.gauge) info.gauge = m.gauge
        if (lead && lead.id === m.id) {   // S: 끝난 계산을 저장소에(기다리던 다른 칸도 이 결과로)
          const L = lead; lead = null
          if (m.phase === 'done' && L.mesh && rawPos) { const { type: _t, id: _i, ...done } = m; putStored(L.key, { mesh: L.mesh, pos: Float32Array.from(rawPos), done }) } else L.h.abort()
        }
        info.doneMsg = { inputHash: m.inputHash || null, phase: m.phase, settled: m.settled, stalled: m.stalled, settleSec: m.settleSec, sew: m.sew || null, metrics: m.metrics, cloth: rawPos ? { positions: rawPos } : null } // toile 입력(engine/verify/toile.mjs simResultFromDone). 캐시에 해시가 없으면(옛 엔진 결과) null → '판정 못 함'
        emit({ finished: true })
        applyStrain()
        if (ten.on) { ten.id = null; tensionPrep(strainBody()) }   // P4b 8: 새 정착 결과 → 텐션 보기 워커를 그 결과로 다시 준비
      }
  }
  // 그리는 메쉬 갱신(시뮬 원래 위치 → 솔기 잇기 · 법선 · 띄우기 · 세분화 · 띠 · 셔츠 그리는 층). 프레임 · P4b 텐션 보기가 같이 쓴다
  function drawPos(pos) {
    geo.attributes.position.array.set(pos); weldPos(); geo.attributes.position.needsUpdate = true
    geo.computeVertexNormals(); weldNrm(); lift()
    const P = geo.attributes.position.array, N = geo.attributes.normal.array
    const t0 = performance.now()
    surf.update(P, N); band?.update(surf.geo.attributes.position.array, surf.geo.attributes.normal.array, P)
    trim?.update(P, N, surf.phong)
    const dt = performance.now() - t0; rstat.frames++; rstat.ms += (dt - rstat.ms) / Math.min(rstat.frames, 30); rstat.maxMs = Math.max(rstat.maxMs, dt)
  }
  let visible = true
  // 솔기 잇기(화면만, engine/sim/weld.mjs): 짝 점 위치·법선을 무리 평균으로 → 솔기 실틈 점·음영 줄 제거
  let groups = null
  const weldPos = () => { if (groups) weldPositions(geo.attributes.position.array, groups) }
  const weldNrm = () => { if (groups) { weldNormals(geo.attributes.normal.array, groups); geo.attributes.normal.needsUpdate = true } }
  // 그릴 때만 천을 바깥(몸에서 먼 쪽)으로 RENDER_LIFT(3mm, weld.mjs) 띄운다: 겨드랑이·어깨끝처럼 천이 몸에 붙는 곳에서 삼각형 면 사이로 몸이 한 픽셀씩 비치던 것 제거
  let outSign = null
  const lift = () => { if (outSign) liftPositions(geo.attributes.position.array, geo.attributes.normal.array, outSign) }
  // ---- hold: 이전 결과 보관 · 버리기 ----
  function disposeSet(s) { s.mesh?.userData.smat?.dispose(); s.trim?.dispose(); if (s.hl) { s.hl.geometry.dispose(); s.hl.material.dispose() } if (s.mesh) { scene.remove(s.mesh); s.geo.dispose(); s.surf?.geo.dispose(); s.band?.geo.dispose(); if (s.mat.normalMap?.userData.own) s.mat.normalMap.dispose(); s.mat.dispose() } }
  function holdPrev() {
    if (!hold) return
    if (mesh && info.done && info.hasFrames) {   // 끝난 결과만 남긴다. 계산 중이던 메쉬는 다음 'mesh'에서 버려진다
      if (prev) disposeSet(prev)
      prev = { mesh, geo, mat, surf, band, trim, hl }
      mesh = geo = mat = surf = band = trim = hl = null
      prev.mesh.visible = visible
    }
    heldPos = null
    info.stale = !!prev
  }
  // ---- N1 솔기 강조: 변 id가 규칙에 맞는 솔기를 따라 빨간 띠(폭 HL.w mm). 시뮬 점을 그대로 따라간다 ----
  const HL = { w: 9, lift: 2.5, color: window.__brandHL || '#FF4A3D' }   // 12/14 B1: PAPAYA 모드면 코랄(app/brand.js)   // lift(mm): 천 바깥으로 띄움 — 로그 깊이 버퍼에서는 polygonOffset이 듣지 않아 실제로 띄운다
  let hlChains = []
  function buildHl() {
    if (hl) { mesh?.remove(hl); hl.geometry.dispose(); hl.material.dispose(); hl = null }
    hlChains = []
    if (!mesh || !restCur?.vtxOfEdge || !hlRules?.length) return
    for (const [id, vs] of Object.entries(restCur.vtxOfEdge)) if (vs.length > 1 && hlRules.some((re) => re.test(id))) hlChains.push(vs)
    if (!hlChains.length) return
    const nv = hlChains.reduce((a, c) => a + c.length * 2, 0), idx = []
    let b = 0
    for (const c of hlChains) { for (let i = 0; i < c.length - 1; i++) { const a = b + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) } b += c.length * 2 }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx)
    hl = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: HL.color, side: THREE.DoubleSide, toneMapped: false }))
    hl.frustumCulled = false; hl.name = 'seam-hl'; hl.renderOrder = 3; hl.userData.noAO = true
    mesh.add(hl)
    if (info.hasFrames) updateHl()
  }
  function updateHl() {
    if (!hl || !geo || !geo.attributes.normal) return   // hold 중인 숨은 메쉬는 아직 위치 · 법선이 없다(끝날 때 한 번 반영)
    const P = geo.attributes.position.array, N = geo.attributes.normal.array, out = hl.geometry.attributes.position.array
    let o = 0
    for (const c of hlChains) for (let i = 0; i < c.length; i++) {
      const v = c[i] * 3, a = c[Math.max(0, i - 1)] * 3, z = c[Math.min(c.length - 1, i + 1)] * 3
      const tx = P[z] - P[a], ty = P[z + 1] - P[a + 1], tz = P[z + 2] - P[a + 2]
      let sx = N[v + 1] * tz - N[v + 2] * ty, sy = N[v + 2] * tx - N[v] * tz, sz = N[v] * ty - N[v + 1] * tx
      const l = Math.hypot(sx, sy, sz) || 1, k = HL.w / 2 / l
      sx *= k; sy *= k; sz *= k
      const u = HL.lift * (outSign ? outSign[c[i]] || 1 : 1), ux = P[v] + N[v] * u, uy = P[v + 1] + N[v + 1] * u, uz = P[v + 2] + N[v + 2] * u
      out[o++] = ux - sx; out[o++] = uy - sy; out[o++] = uz - sz
      out[o++] = ux + sx; out[o++] = uy + sy; out[o++] = uz + sz
    }
    hl.geometry.attributes.position.needsUpdate = true
  }
  // P3c 저장된 결과의 진행 계기: 캐시 파일에 든 실제 값만(없는 값은 null → 화면에서 그 칸을 뺀다)
  const cachedGauge = (c) => ({ cached: true, stage: 'settle', sewSec: c.sewSec ?? null, settleSec: c.settleSec ?? null, settled: !!c.settled, seamMax: c.sew?.seamMax ?? null, seamTol: CONFIG.seamTol,
    speed99: c.metrics?.speed99 ?? null, calmSpeed: CONFIG.calmSpeed, calmNeed: CONFIG.settleCalmSec, arm: c.arm ? { from: c.arm.fromDeg, to: c.arm.toDeg } : null, ...(c.pose && c.check ? { pose: { ...c.check, name: c.pose } } : {}), ...(c.bg ? { bg: true } : {}) })   // E2: bg = 이 패턴에서 배경으로 미리 계산한 실제 시뮬(메모리)   // N3: 포즈 캐시(sim-pose)는 저장된 판정 값(관통 · 교차 · 다시 정착)
  // ---- P4b 7 입히기 재생(12/11): 실제 시뮬 궤적(scripts/precompute-dress.mjs가 run.mjs를 처음부터 끝까지 돌려 기록한 프레임)만 재생한다. 가짜 키프레임 없음.
  //   기록 끝 = 시연 캐시 정착 위치(endDiffMm 0) → 재생이 끝나면 캐시 pos(정확한 Float32)로 그대로 이어진다.
  //   시간 곡선(재생 초 → 시뮬 초): 배치 보이기 → 봉제(준정적, 빠르게) → 중력 램프 · 떨어짐 구간은 실제 속도 1배(원단 물성 = 시뮬 결과가 움직임을 정한다) → 남은 정착은 짧게.
  //   남은 정착 재생 길이는 그 원단의 실제 정착 시간에 비례(무거운 면이 더 오래 흔들리면 더 길게). 값 [튜닝: test/out/p4b-1210 낙하 프레임]
  const DRESS = { placeMs: 260, sewMs: 900, fallSim: 1.6, fallSpeed: 1, tailK: 0.12, tailMin: 0.25, tailMax: 0.9 }
  /** d = { meta, data(Int16 절대 프레임, 프레임마다 n×3) }. live() = 지금 화면에 보이는가(안 보이면 끝으로 건너뜀). then = 재생 뒤 원래 경로 */
  function playDress(id, d, g, live, then) {
    const M = d.meta, F = M.frames, n3 = M.n * 3, q = M.q, A = d.data, buf = new Float32Array(n3)
    if (!F?.length || A.length !== F.length * n3 || !geo || geo.attributes.position.array.length !== n3) return then()
    const sewEnd = F.findIndex((f) => f.ph === 'settle'), tSet = sewEnd > 0 ? F[sewEnd].t - F[sewEnd].st : M.sewSec, tEnd = F[F.length - 1].t
    const fallEnd = Math.min(tEnd, tSet + DRESS.fallSim)
    const tail = Math.min(DRESS.tailMax, Math.max(DRESS.tailMin, DRESS.tailK * (tEnd - fallEnd)))
    // 재생 초 τ → 시뮬 초 t. 구간마다 smoothstep(봉제 · 남은 정착)과 직선(떨어짐, 실제 속도)
    const P0 = DRESS.placeMs / 1000, P1 = P0 + DRESS.sewMs / 1000, P2 = P1 + (fallEnd - tSet) / DRESS.fallSpeed, P3 = P2 + tail
    const ss = (x) => x * x * (3 - 2 * x)
    const simAt = (tau) => tau <= P0 ? 0 : tau <= P1 ? tSet * ss((tau - P0) / (P1 - P0)) : tau <= P2 ? tSet + (tau - P1) * DRESS.fallSpeed : tau <= P3 ? fallEnd + (tEnd - fallEnd) * (1 - (1 - (tau - P2) / tail) ** 2) : tEnd
    info.dress = { playing: true, t: 0, ph: 'place', fall: 0, total: +P3.toFixed(3), tSet: +tSet.toFixed(3), tEnd: +tEnd.toFixed(3), fabric: M.fabric?.id ?? null }
    const frameAt = (t) => {
      let i = 0; while (i < F.length - 2 && F[i + 1].t <= t) i++
      const f = Math.min(1, Math.max(0, (t - F[i].t) / ((F[i + 1]?.t ?? F[i].t) - F[i].t || 1))), a = i * n3, b = Math.min(F.length - 1, i + 1) * n3
      for (let k = 0; k < n3; k++) { const x = A[a + k]; buf[k] = (x + (A[b + k] - x) * f) * q }
      const fi = f < 0.5 ? F[i] : F[Math.min(F.length - 1, i + 1)]
      return { ph: t <= 0 ? 'place' : t < tSet ? 'sew' : 'settle', st: t < tSet ? t : t - tSet, g: t < tSet ? 0 : Math.min(1, (t - tSet) / 1), src: fi }
    }
    const show = (t) => {
      const r = frameAt(t)
      Object.assign(info.dress, { t: +t.toFixed(3), ph: r.ph, fall: r.g })
      handle({ type: 'frame', id, phase: r.ph, progress: r.ph === 'sew' ? Math.min(0.99, t / tSet) : r.ph === 'settle' ? Math.min(0.99, (t - tSet) / Math.max(1e-6, tEnd - tSet)) : 0, simTime: t,
        gauge: { ...g, replay: true, stage: r.ph, stageSec: r.st, ramp: r.g, simT: t, simEnd: tEnd, sewEnd: tSet }, pos: buf })
    }
    show(0)
    let t1 = 0
    const step = (now) => {
      if (seq !== id) return
      if (!t1) t1 = now
      const tau = Number.isFinite(globalThis.__dressTau) ? globalThis.__dressTau : (now - t1) / 1000   // 검사용: window.__dressTau(초)로 재생 시점을 고정해 프레임 캡처
      if (tau >= P3 || !live()) { info.dress.playing = false; info.dress.t = +tEnd.toFixed(3); return then() }
      show(simAt(tau)); requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  // ---- M 팔 내리기 재생: 프레임 사이 직선 보간(캐시 track = Int16 × q, 프레임마다 n×3) ----
  const ARM = { holdMs: 700, speed: 1 }   // 35° 정착을 보이는 시간 · 재생 속도(1 = 계산 시간 그대로) [튜닝]
  function startArm(c, garment, dress = null) {
    worker?.postMessage({ type: 'stop' })
    holdPrev()
    gar = garment; meshH = CONFIG.h
    seq++; const id = seq, A = c.arm, F = A.frames, T = F[F.length - 1].t
    info.id = id; info.phase = 'settle'; info.progress = 0; info.simTime = 0; info.hasFrames = false; info.done = false; info.metrics = null; info.cached = true; newRun()
    info.arm = { deg: A.fromDeg, to: A.toDeg, exact: false }; info.dress = null
    emit({ started: true, cached: true })
    const dec = (b64, Ty) => new Ty(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)).buffer)
    const mm = c.mesh, n3 = c.n * 3
    handle({ type: 'mesh', id, n: c.n, tris: dec(mm.tris, c.trisType === 'u32' ? Uint32Array : Uint16Array), pieceOf: dec(mm.pieceOf, Uint16Array), pieces: mm.pieces, stats: mm.stats,
      weld: mm.weld ? dec(mm.weld, Uint32Array) : null, weldSign: mm.weldSign ? dec(mm.weldSign, Int8Array) : null, side: dec(mm.side, Int8Array) })
    const t0Sim = c.sewSec + (c.preLower.settleSec ?? 0), fin = dec(c.pos, Float32Array)
    const g = cachedGauge(c)
    if (dress && !hold) return playDress(id, dress, g, dress.live, () => armGo(c, id, A, F, T, t0Sim, fin, g))
    armGo(c, id, A, F, T, t0Sim, fin, g)
  }
  function armGo(c, id, A, F, T, t0Sim, fin, g) {
    const dec = (b64, Ty) => new Ty(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)).buffer), n3 = c.n * 3
    handle({ type: 'frame', id, phase: 'settle', progress: 0.9, simTime: t0Sim, gauge: g, pos: dec(c.preLower.pos, Float32Array) }); armPos = { c, t: 0 }
    const finish = () => {
      if (seq !== id) return
      info.arm = { deg: A.toDeg, to: A.toDeg, exact: true }; armPos = { c, t: T }
      handle({ type: 'frame', id, phase: 'settle', progress: 1, simTime: t0Sim + T, pos: fin })
      handle({ type: 'done', id, phase: 'done', settled: c.settled, settleSec: c.settleSec, sewSec: c.sewSec, gauge: { ...g, stage: 'done' }, metrics: c.metrics, sew: c.sew, inputHash: c.inputHash })
    }
    if (hold) { setTimeout(finish, 600); return }   // 작업대(hold): 계산 중 프레임은 어차피 숨기므로 재생 없이 끝 위치만
    const tr = dec(A.track, Int16Array), q = A.q, buf = new Float32Array(n3)
    let t1 = 0
    const step = (now) => {
      if (seq !== id) return
      if (!t1) t1 = now
      const t = ((now - t1) / 1000) * ARM.speed
      if (t >= T) return finish()
      let i = 0; while (i < F.length - 2 && F[i + 1].t <= t) i++
      const f = Math.min(1, Math.max(0, (t - F[i].t) / (F[i + 1].t - F[i].t))), a = i * n3, b = a + n3
      for (let k = 0; k < n3; k++) { const x = tr[a + k]; buf[k] = (x + (tr[b + k] - x) * f) * q }
      const deg = F[i].deg + (F[i + 1].deg - F[i].deg) * f
      info.arm = { deg, to: A.toDeg, exact: A.toDeg <= A.fromDeg ? deg <= A.toDeg + 1e-6 : deg >= A.toDeg - 1e-6 }; armPos = { c, t }   // N3: 올리는 궤적(벌리기 · 들기)은 위쪽에서 끝
      handle({ type: 'frame', id, phase: 'settle', progress: 0.9 + 0.1 * (t / T), simTime: t0Sim + t, gauge: g, pos: buf })
      requestAnimationFrame(step)
    }
    setTimeout(() => { if (seq === id) requestAnimationFrame(step) }, ARM.holdMs)
  }
  // F 원단 비교(12/5): 지금 보이는 팔 내리기 천(같은 메쉬)을 track 그대로 거꾸로 재생해 팔을 지금 각도 → 35°로 되돌린 뒤 then(). 새 계산 없음 · 정착 표시(phase)는 그대로
  const REWIND = { speed: 2.5 }   // 되감기 속도(계산 시간의 2.5배, 3.1초 track → 약 1.2초) [튜닝]
  function rewindArm(c, then) {
    const A = c.arm, F = A?.frames, n3 = c.n * 3
    if (!F || !c.preLower || !geo || hold || !info.arm || geo.attributes.position.array.length !== n3) return then()
    worker?.postMessage({ type: 'stop' })
    seq++; const id = seq; info.id = id; info.rewind = true; info.pose = null   // N3: 포즈를 바꾸는 동안(지금 팔 → 35° 되감기) 진행 표시가 앞 포즈 판정을 보이지 않게
    const T = F[F.length - 1].t, d0 = info.arm.deg
    let t0 = T
    for (let i = 0; i < F.length - 1; i++) { const a = F[i], b = F[i + 1]; if ((d0 - a.deg) * (d0 - b.deg) <= 0 && a.deg !== b.deg) { t0 = a.t + (b.t - a.t) * ((a.deg - d0) / (a.deg - b.deg || 1)); break } }   // N3: 올리는 궤적(벌리기 · 들기)도
    const dec = (b64, Ty) => new Ty(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)).buffer)
    const tr = dec(A.track, Int16Array), q = A.q, buf = new Float32Array(n3), pre = dec(c.preLower.pos, Float32Array)
    const fr = (pos) => handle({ type: 'frame', id, phase: info.phase, progress: info.progress, simTime: info.simTime, pos })
    let t1 = 0
    const step = (now) => {
      if (seq !== id) return
      if (!t1) t1 = now
      const t = t0 - ((now - t1) / 1000) * REWIND.speed
      if (t <= 0) { info.arm = { deg: A.fromDeg, to: A.fromDeg, exact: false }; info.rewind = false; armPos = { c, t: 0 }; fr(pre); return then() }
      let i = 0; while (i < F.length - 2 && F[i + 1].t <= t) i++
      const f = Math.min(1, Math.max(0, (t - F[i].t) / (F[i + 1].t - F[i].t))), a = i * n3, b = a + n3
      for (let k = 0; k < n3; k++) { const x = tr[a + k]; buf[k] = (x + (tr[b + k] - x) * f) * q }
      info.arm = { deg: F[i].deg + (F[i + 1].deg - F[i].deg) * f, to: A.fromDeg, exact: false }; armPos = { c, t }
      fr(buf); requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }
  // ---- D1(12/11) 포즈 → 포즈 빠른 전환: 처음 봉제 · 정착을 다시 돌리지 않고, 메쉬도 다시 만들지 않고(같은 옷 = 같은 점 · 삼각형) 기록 프레임만 이어 재생한다.
  //   길: 지금 보이는 궤적(armPos = 캐시 · 기록 시각)을 거꾸로 35° 정착(모든 포즈 캐시의 preLower = 기본 캐시 preLower, 비트 동일)까지 → 새 포즈 궤적을 앞으로 끝(= 새 캐시 정착 위치)까지.
  //   형상은 기록값(Int16 × q, 프레임 사이 직선 보간)만. 바뀌는 것은 표시 시간뿐: 팔 옮기기 구간은 각속도 SWITCH.minW°/초 이상(전체 SWITCH.maxSec 안), 다시 정착 꼬리는 SWITCH.tailIn초.
  //   35°를 지나는 이유: 포즈 쌍 직접 궤적은 끝 상태가 지나온 길에 따라 달라(티 남 90° → 110° 끝 vs 35° → 110° 끝: 최대 14.6mm · RMS 1.2mm, test/out/d1-1211/probe-chain-tee-m-90-110.json) 다음 전환 때 천이 튄다
  const SWITCH = { maxSec: 1.0, minW: 140, tailOut: 0.06, tailIn: 0.25 }   // [튜닝: test/out/d1-1211 전환 캡처]
  let liveSrc = null  // D1: 워커 실시간 결과 { id, ok(끝남 · 이어 쓸 수 있음), miss }
  let armPos = null   // 지금 화면에 보이는 팔 궤적: { c: 캐시(arm · preLower), t: 기록 시각(초) }
  const sameMesh = (a, b) => !!a && !!b && a.n === b.n && a.trisType === b.trisType && a.mesh?.tris === b.mesh?.tris && a.mesh?.weld === b.mesh?.weld && a.mesh?.side === b.mesh?.side
  const b64u8 = (b64) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u }
  const armTrack = (c) => (c._d1 ??= { tr: new Int16Array(b64u8(c.arm.track).buffer), fin: new Float32Array(b64u8(c.pos).buffer) })   // 한 번만 풀어 둔다(미리 받기 때 app/silhouette.js preloadPoses → prepArm)
  function trackAt(c, t, buf) {   // 기록 시각 t의 천 위치(buf) · 팔 각도
    const A = c.arm, F = A.frames, n3 = c.n * 3, tr = armTrack(c).tr, q = A.q
    let i = 0; while (i < F.length - 2 && F[i + 1].t <= t) i++
    const f = Math.min(1, Math.max(0, (t - F[i].t) / (F[i + 1].t - F[i].t))), a = i * n3, b = a + n3
    for (let k = 0; k < n3; k++) { const x = tr[a + k]; buf[k] = (x + (tr[b + k] - x) * f) * q }
    return F[i].deg + (F[i + 1].deg - F[i].deg) * f
  }
  /** 지금 보이는 팔 궤적에서 cTo(포즈 캐시 · 기본 팔 캐시)로. 같은 메쉬가 아니거나 재생 중인 팔 궤적이 없으면 false(호출한 쪽이 예전 길로) */
  function switchArm(cTo) {
    const ap = armPos, cF = ap?.c
    if (!geo || hold || !cTo?.arm || !cTo.preLower || !cF?.arm || !sameMesh(cF, cTo) || geo.attributes.position.array.length !== cTo.n * 3) return false
    worker?.postMessage({ type: 'stop' })
    seq++; const id = seq; info.id = id; info.rewind = true; info.pose = null; info.done = false; info.cached = true; info.phase = 'settle'
    const t0 = performance.now(), dF = cF.arm.durSec, tF = Math.min(ap.t, cF.arm.frames.at(-1).t), FT = cTo.arm.frames, TT = FT.at(-1).t, dT = cTo.arm.durSec
    const buf = new Float32Array(cTo.n * 3), rStart = Math.min(tF, dF), degR = trackAt(cF, rStart, buf)
    const dR = Math.abs(degR - cF.arm.fromDeg), dW = Math.abs(cTo.arm.toDeg - cTo.arm.fromDeg), tailOut = tF > dF + 1e-6 ? SWITCH.tailOut : 0
    const w = Math.max(SWITCH.minW, (dR + dW) / Math.max(0.2, SWITCH.maxSec - SWITCH.tailIn - tailOut))
    const segs = []   // { c, a(기록 시작), b(기록 끝), sec(표시 초) }
    if (tailOut) segs.push({ c: cF, a: tF, b: dF, sec: tailOut })
    if (rStart > 1e-6) segs.push({ c: cF, a: rStart, b: 0, sec: dR / w })
    segs.push({ c: cTo, a: 0, b: dT, sec: dW / w }, { c: cTo, a: dT, b: TT, sec: SWITCH.tailIn })
    const total = segs.reduce((x, s) => x + s.sec, 0), g = cachedGauge(cTo)
    info.switch = { from: cF.arm.toDeg, to: cTo.arm.toDeg, playSec: +total.toFixed(3), recSec: +segs.reduce((x, s) => x + Math.abs(s.b - s.a), 0).toFixed(3), w: +w.toFixed(1), t0, playing: true }
    const finish = () => {
      if (seq !== id) return
      info.rewind = false; info.arm = { deg: cTo.arm.toDeg, to: cTo.arm.toDeg, exact: true }; armPos = { c: cTo, t: TT }
      info.switch.playing = false; info.switch.ms = Math.round(performance.now() - t0); info.switch.tEnd = performance.now()
      handle({ type: 'frame', id, phase: 'settle', progress: 1, simTime: cTo.sewSec + (cTo.preLower.settleSec ?? 0) + TT, gauge: g, pos: armTrack(cTo).fin })
      handle({ type: 'done', id, phase: 'done', settled: cTo.settled, settleSec: cTo.settleSec, sewSec: cTo.sewSec, gauge: { ...g, stage: 'done' }, metrics: cTo.metrics, sew: cTo.sew, inputHash: cTo.inputHash })
    }
    let t1 = 0, tPrev = 0
    const step = (now) => {
      if (seq !== id) return
      if (!t1) { t1 = now; info.switch.firstMs = Math.round(now - t0) }
      const sw = info.switch; sw.frames = (sw.frames || 0) + 1; if (tPrev) sw.maxGapMs = Math.max(sw.maxGapMs || 0, Math.round(now - tPrev)); tPrev = now   // 검사용: 재생 프레임 수 · 가장 긴 프레임 간격(그리는 비용)
      let tau = Number.isFinite(globalThis.__switchTau) ? Math.min(globalThis.__switchTau, total - 1e-3) : (now - t1) / 1000, k = 0   // 검사용: window.__switchTau(초)로 전환 재생 시점을 고정해 프레임 캡처
      if (tau >= total) return finish()
      while (k < segs.length - 1 && tau > segs[k].sec) { tau -= segs[k].sec; k++ }
      const S = segs[k], t = S.a + (S.b - S.a) * Math.min(1, tau / S.sec), deg = trackAt(S.c, t, buf)
      if (S.c === cTo) info.rewind = false
      info.arm = { deg, to: cTo.arm.toDeg, exact: false }; armPos = { c: S.c, t }
      handle({ type: 'frame', id, phase: 'settle', progress: 0.9 + 0.1 * Math.min(1, (now - t1) / 1000 / total), simTime: info.simTime, gauge: g, pos: buf })
      requestAnimationFrame(step)
    }
    emit({ started: true, cached: true })
    requestAnimationFrame(step)
    return true
  }
  // ---- L1 장력 맵(app/strain-map.js): 끝난(정착) 결과만 칠한다. 끈 상태 = 원래 재질(mat) 그대로 → 픽셀 차 0 ----
  let strainOn = false, strainBody = () => null, strainCb = null, strainSeq = 0
  const strain = { limit: null, top: null, ms: 0, id: 0 }
  function strainMat(m0) { const s = m0.clone(); s.vertexColors = true; s.color.set('#FFFFFF'); s.onBeforeCompile = m0.onBeforeCompile; return s }
  async function applyStrain() {
    if (!mesh || !surf) return
    if (!strainOn) { if (mesh.material !== mat) mesh.material = mat; strainCb?.(null); return }
    if (!info.done || !restCur || !rawPos || rawPos.length !== restCur.n * 3) { if (mesh.material !== mat) mesh.material = mat; return }
    const id = ++strainSeq, m0 = mesh, pos = rawPos, rest = restCur, g = gar
    if (m0.userData.strainId === info.id && m0.userData.smat) { m0.material = m0.userData.smat; strainCb?.(strain); return }
    const L = await strainLimit(g, strainBody())
    if (id !== strainSeq || m0 !== mesh || !strainOn) return
    if (!L) { strain.limit = null; strainCb?.(strain); return }
    const t0 = performance.now()
    const r = vertexStrain(rest, pos)
    surf.geo.setAttribute('color', new THREE.BufferAttribute(surf.lerpAttr(strainColors(r.v, L.pct, THREE), 3), 3))
    m0.userData.smat?.dispose(); m0.userData.smat = strainMat(mat); m0.userData.strainId = info.id
    m0.material = m0.userData.smat
    Object.assign(strain, { limit: L.pct, basis: L.basis, top: topRegions(rest, r.v, 0.05), ms: +(performance.now() - t0).toFixed(1), id: info.id, values: r.v })
    Object.defineProperty(strain, 'dir', { value: { warp: r.warp, weft: r.weft }, enumerable: false, configurable: true, writable: true }) // P3 마우스 숫자(가로 · 세로). 보고서 JSON에는 안 들어감
    strainCb?.(strain)
  }
  // ---- P3 단색 보기: 결 노멀 · sheen만 끄고 켠다(색 uniform은 그대로) ----
  function applyLook(m) {
    const lk = m?.userData.look; if (!lk) return
    const v = flatOn ? FLAT : lk
    if (m.normalScale) m.normalScale.set(v.normalScale, v.normalScale)
    m.sheen = flatOn ? FLAT.sheen : lk.sheen; m.roughness = flatOn ? FLAT.roughness : lk.roughness
  }
  // ---- P3 장력 맵 마우스 숫자(VStitcher): 정착 천(시뮬 점 메쉬, 솔기 잇기·띄우기 뒤 = 보이는 자리)에 광선을 쏴 맞은 삼각형에서 가장 가까운 꼭짓점의 값 ----
  let pickMesh = null
  function pickStrain(raycaster) {
    if (!strainOn || !info.done || !mesh?.visible || !geo || !strain.values || strain.id !== info.id) return null
    if (!pickMesh || pickMesh.geometry !== geo) pickMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    geo.computeBoundingSphere()
    const hit = raycaster.intersectObject(pickMesh, false)[0]
    if (!hit?.face) return null
    const P = geo.attributes.position.array, f = hit.face, p = hit.point
    let best = f.a, bd = Infinity
    for (const v of [f.a, f.b, f.c]) { const d = (P[3 * v] - p.x) ** 2 + (P[3 * v + 1] - p.y) ** 2 + (P[3 * v + 2] - p.z) ** 2; if (d < bd) { bd = d; best = v } }
    const dir = strain.dir || {}
    return { vertex: best, distance: hit.distance, point: [p.x, p.y, p.z], v: strain.values[best], warp: dir.warp ? dir.warp[best] : null, weft: dir.weft ? dir.weft[best] : null, limit: strain.limit, basis: strain.basis, piece: restCur?.pieces[restCur.pieceOf[best]]?.id ?? null }
  }
  // ---- P4b 8 텐션 보기(12/11): 정착한 천을 잡고 끌면 워커(engine/sim/grab-worker.mjs)가 같은 solver로 반응을 계산하고, 그 위치 · 꼭짓점 장력을 칠한다.
  //   색 = L1 장력 맵과 같은 함수 · 같은 기준(검증기 문턱, 니트 약 12%). 패턴 · 시뮬 입력 · 캐시 · rawPos는 건드리지 않는다. 놓으면 0.6초 실제 반응 뒤 정착 위치로 돌아간다(두 실제 상태 사이 보간 350ms)
  const TEN = { ring: 1, backMs: 350, maxPull: 120 }   // maxPull(mm): 결정 7(12/11) 끄는 거리 12cm 제한 — 넘게 끌어도 목표점은 12cm에서 멈추고 ten.capped로 알린다
  let tw = null, tId = 0, tenCb = null, tenPlane = null, tenFrom = null, tenBack = 0
  const ten = { on: false, ready: false, prepMs: null, grabbing: false, releasing: false, v: null, val: null, max: null, limit: null, frames: 0, err: null }
  const tenEmit = () => tenCb?.(ten)
  const paintStrain = (vals) => {
    const c = surf?.geo.attributes.color; if (!c || !vals || !strain.limit) return
    c.array.set(surf.lerpAttr(strainColors(vals, strain.limit, THREE), 3)); c.needsUpdate = true
    if (mesh.userData.smat && mesh.material !== mesh.userData.smat) mesh.material = mesh.userData.smat
  }
  function tenWorker() {
    if (tw) return tw
    tw = new Worker('/engine/sim/grab-worker.mjs', { type: 'module' })
    tw.onerror = (e) => { ten.err = e.message || 'worker'; ten.ready = false; tenEmit() }
    tw.onmessage = (e) => {
      const m = e.data; if (m.id !== tId || !ten.on) return
      if (m.type === 'ready') { ten.ready = true; ten.prepMs = m.prepMs; tenEmit() }
      else if (m.type === 'error') { ten.err = m.message; tenEmit() }
      else if (m.type === 'pos' && geo && geo.attributes.position.array.length === m.pos.length) {
        tenFrom = m.pos; drawPos(m.pos); ten.frames++
        if (m.strain) { paintStrain(m.strain); ten.val = ten.v != null ? +m.strain[ten.v].toFixed(2) : null; let mx = 0; for (let i = 0; i < m.strain.length; i++) if (m.strain[i] > mx) mx = m.strain[i]; ten.max = +mx.toFixed(2) }
        tenEmit()
      } else if (m.type === 'released') tenReturn()
    }
    return tw
  }
  // 놓은 뒤: 워커가 보낸 마지막 실제 위치 → 정착 위치(rawPos)로 보간해 돌아간다. 끝나면 정착 장력 맵 그대로
  function tenReturn() {
    const from = tenFrom, to = rawPos; cancelAnimationFrame(tenBack)
    const end = () => { if (to && geo) { drawPos(to); if (strain.values && strain.id === info.id) paintStrain(strain.values) } ten.releasing = false; ten.v = null; ten.val = null; tenFrom = null; tenEmit() }
    if (!from || !to || from.length !== to.length) return end()
    const buf = new Float32Array(to.length), t0 = performance.now()
    const step = (now) => {
      if (!ten.releasing) return
      const k = Math.min(1, (now - t0) / TEN.backMs), e = 1 - (1 - k) ** 3
      for (let i = 0; i < buf.length; i++) buf[i] = from[i] + (to[i] - from[i]) * e
      drawPos(buf); tenEmit()
      if (k < 1) tenBack = requestAnimationFrame(step); else end()
    }
    tenBack = requestAnimationFrame(step)
  }
  /** 텐션 보기 켜기 · 끄기. body = 지금 몸(워커 충돌면 · 기준). 끝난(정착) 결과가 있어야 준비한다 */
  function setTension(on, body) {
    on = !!on && !hold
    if (!on) {
      if (ten.on) { tw?.postMessage({ type: 'stop' }); cancelAnimationFrame(tenBack); if ((ten.grabbing || ten.releasing) && rawPos && geo) { drawPos(rawPos); if (strain.values) paintStrain(strain.values) } }
      Object.assign(ten, { on: false, ready: false, grabbing: false, releasing: false, v: null, val: null, max: null, err: null }); tenEmit(); return ten
    }
    if (ten.on && ten.ready && ten.id === info.id) return ten
    Object.assign(ten, { on: true, ready: false, grabbing: false, releasing: false, v: null, val: null, max: null, err: null, id: info.id, frames: 0 })
    tenEmit()
    tensionPrep(body)
    return ten
  }
  function tensionPrep(body) {
    if (!ten.on || !info.done || !rawPos || !gar || !body) return false
    tId++; ten.id = info.id; ten.ready = false
    const armDeg = info.arm?.exact ? info.arm.to : null
    tenWorker().postMessage({ type: 'prep', id: tId, garment: gar, body, config: {}, pos: Float32Array.from(rawPos), armDeg })
    return true
  }
  /** 잡기: 광선이 천에 맞으면 가장 가까운 꼭짓점을 잡는다. camDir = 카메라가 보는 방향(끄는 평면의 법선) */
  function tensionGrab(raycaster, camDir, reject = null) {
    if (!ten.on || !ten.ready || !info.done || ten.releasing || !geo || !mesh?.visible) return null
    if (!pickMesh || pickMesh.geometry !== geo) pickMesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    geo.computeBoundingSphere()
    const hit = raycaster.intersectObject(pickMesh, false)[0]; if (!hit?.face || reject?.(hit.distance)) return null
    const P = geo.attributes.position.array, f = hit.face, p = hit.point
    let best = f.a, bd = Infinity
    for (const v of [f.a, f.b, f.c]) { const d = (P[3 * v] - p.x) ** 2 + (P[3 * v + 1] - p.y) ** 2 + (P[3 * v + 2] - p.z) ** 2; if (d < bd) { bd = d; best = v } }
    tenPlane = { n: camDir.clone().normalize(), p: p.clone(), raw: [rawPos[3 * best], rawPos[3 * best + 1], rawPos[3 * best + 2]] }
    ten.grabbing = true; ten.v = best; ten.val = strain.values ? +strain.values[best].toFixed(2) : null
    tw.postMessage({ type: 'grab', id: tId, v: best, ring: TEN.ring })
    tenEmit()
    return { v: best, distance: hit.distance, point: [p.x, p.y, p.z], piece: restCur?.pieces[restCur.pieceOf[best]]?.id ?? null }
  }
  const plane = new THREE.Plane(), hitV = new THREE.Vector3()
  function tensionDrag(raycaster) {
    if (!ten.grabbing || !tenPlane) return null
    plane.setFromNormalAndCoplanarPoint(tenPlane.n, tenPlane.p)
    if (!raycaster.ray.intersectPlane(plane, hitV)) return null
    const d = hitV.clone().sub(tenPlane.p), raw = d.length()
    if (raw > TEN.maxPull) d.multiplyScalar(TEN.maxPull / raw)
    const target = [tenPlane.raw[0] + d.x, tenPlane.raw[1] + d.y, tenPlane.raw[2] + d.z], capped = raw > TEN.maxPull
    tw.postMessage({ type: 'move', id: tId, target })
    const was = ten.capped; ten.pull = +d.length().toFixed(1); ten.pullRaw = +raw.toFixed(1); ten.capped = capped; ten.maxPull = TEN.maxPull
    if (was !== capped) tenEmit()
    return { target, pull: ten.pull, capped }
  }
  function tensionRelease() {
    if (!ten.grabbing) return
    ten.grabbing = false; ten.releasing = true; tenPlane = null; ten.capped = false
    tw.postMessage({ type: 'release', id: tId }); tenEmit()
  }
  function disposeMesh() { mesh?.userData.smat?.dispose(); if (hl) { hl.geometry.dispose(); hl.material.dispose(); hl = null } if (trim) { trim.dispose(); trim = null } if (mesh) { scene.remove(mesh); geo.dispose(); surf?.geo.dispose(); band?.geo.dispose(); if (mat.normalMap?.userData.own) mat.normalMap.dispose(); mat.dispose(); mesh = geo = mat = surf = band = null } }
  // ---- P2 원단 컬러 · 스티치 색: 재질 uniform(color · sheenColor · 박음질 띠 color)만 바꾼다. 점·삼각형·시뮬 입력은 건드리지 않는다(재시뮬 없음) ----
  // colorWant = null(고른 것 없음 = 예전 재질 그대로) | { fabric: Color, sheen: Color, stitch: Color } (three 선형 색)
  // sheenColor = 원단색을 흰색 쪽으로 10%만(선형) → 색 원단에서 흰 테두리가 우윳빛으로 뜨지 않게(research/viewer3d-1209.md 3절 3번)
  const C0 = { fabric: new THREE.Color('#EDEDE9'), sheen: new THREE.Color('#ffffff'), stitch: new THREE.Color(TRIM.stitchColor) }
  let colorWant = null, colorAnim = 0
  const colorTargets = () => {
    const sets = [{ mat, trim }, prev && { mat: prev.mat, trim: prev.trim }].filter(Boolean), out = []
    for (const x of sets) { if (x.mat) out.push({ k: 'mat', m: x.mat }); const sm = x.trim?.group.getObjectByName('stitch')?.material; if (sm) out.push({ k: 'stitch', m: sm })
      const p = x.trim?.parts3d; if (p) { for (const m of p.fabricMats) out.push({ k: 'mat', m }); for (const m of p.stitchMats) out.push({ k: 'stitch', m }) } } // 12/14 T1: 포켓 · 플랩 = 원단 컬러, 박음질 = 스티치 색
    return out
  }
  const colorGoal = () => colorWant || C0
  function paintColors() {
    if (!colorWant) return
    for (const t of colorTargets()) { if (t.k === 'mat') { t.m.color.copy(colorWant.fabric); t.m.sheenColor.copy(colorWant.sheen) } else t.m.color.copy(colorWant.stitch) }
  }
  /** apply = { fabric: hex|null, stitch: hex|null } (app/color-state.js colorApply). ms = 크로스페이드(최대 300). redraw = 한 프레임 다시 그리기 요청 */
  function setColors(apply, ms = 300, redraw = null) {
    const wasWant = colorWant
    const fab = apply?.fabric ? new THREE.Color(apply.fabric) : null, stc = apply?.stitch ? new THREE.Color(apply.stitch) : null
    colorWant = fab || stc ? { fabric: fab || C0.fabric.clone(), sheen: fab ? fab.clone().lerp(C0.sheen, 0.1) : C0.sheen.clone(), stitch: stc || C0.stitch.clone() } : null
    const goal = colorGoal(), tg = colorTargets()
    cancelAnimationFrame(colorAnim)
    const dur = Math.min(300, Math.max(0, ms)), from = tg.map((t) => (t.k === 'mat' ? { c: t.m.color.clone(), s: t.m.sheenColor.clone() } : { c: t.m.color.clone() }))
    const put = (k) => tg.forEach((t, i) => { const f = from[i]
      if (t.k === 'mat') { t.m.color.copy(f.c).lerp(goal.fabric, k); t.m.sheenColor.copy(f.s).lerp(goal.sheen, k) } else t.m.color.copy(f.c).lerp(goal.stitch, k) })
    if (!dur || (!wasWant && !colorWant)) { put(1); redraw?.(); return }
    const t0 = performance.now()
    const step = (now) => { const k = Math.min(1, (now - t0) / dur); put(k < 1 ? 1 - (1 - k) ** 2 : 1); redraw?.(); if (k < 1) colorAnim = requestAnimationFrame(step) }
    colorAnim = requestAnimationFrame(step)
  }
  // ---- S(12/15) 결과 저장소(app/sim-store.js) ----
  //   lead = 이 칸이 계산을 맡은 저장소 항목 { id, key, h, mesh } · follow = 다른 칸이 계산 중인 같은 입력을 기다리는 중
  let lead = null, follow = null
  const me = {}
  function dropStore() {   // 새 계산 · 캐시 재생 · 멈춤: 맡은 계산이 아직이면 저장소에서 내려놓는다(기다리던 칸은 스스로 계산)
    if (lead) { lead.h.abort(); lead = null }
    if (follow) { follow.off(); follow = null }
  }
  function runWorker(id, garment, body, config, key) {
    if (seq !== id) return
    const w = ensureWorker()
    const h = key ? storeLead(key, me) : null
    lead = h ? { id, key, h, mesh: null } : null
    const fast = fastOn() ? (hold ? 150 : 33) : 0
    w.postMessage({ type: 'start', id, garment, body, config, ...(fast ? { fast } : {}) })
  }
  /** 저장된 결과 재생: 워커 메시지와 같은 순서(메쉬 → 마지막 위치 → 끝)로 넣는다. 계산 없음 */
  function playStored(id, r) {
    if (seq !== id) return
    const mm = r.mesh, d = r.done
    info.stored = true
    liveSrc = { id, ok: false, stored: true }
    handle({ type: 'mesh', id, n: mm.n, tris: mm.tris, pieceOf: mm.pieceOf, pieces: mm.pieces, stats: mm.stats, weld: mm.weld, weldSign: mm.weldSign, side: mm.side })
    handle({ type: 'frame', id, phase: d.phase === 'done' ? 'settle' : d.phase, progress: d.gauge?.settled ? 1 : 0.99, simTime: (d.sewSec || 0) + (d.settleSec || 0), gauge: { ...(d.gauge || {}), stored: true }, pos: Float32Array.from(r.pos) })
    handle({ ...d, type: 'done', id, gauge: { ...(d.gauge || {}), stored: true } })
  }
  function followProg(id, ev) {
    if (seq !== id || info.done) return
    info.phase = ev.phase; info.progress = ev.progress; info.simTime = ev.simTime; if (ev.gauge) info.gauge = { ...ev.gauge, joined: true }
    emit()
  }
  return {
    info,
    start(garment, body, config) {
      worker?.postMessage({ type: 'stop' })
      dropStore()
      holdPrev()
      gar = garment; meshH = config?.h ?? CONFIG.h
      seq++; const id = seq; info.id = id; info.phase = 'place'; info.progress = 0; info.simTime = 0; info.hasFrames = false; info.done = false; info.metrics = null; info.cached = false; info.stored = false; info.arm = null; newRun()
      liveSrc = { id, ok: false }; armPos = null
      emit({ started: true })
      // S: 같은 입력의 결과가 있으면 재생, 다른 칸이 계산 중이면 그 결과를 기다림, 없으면 워커로 계산(맡음)
      const key = storeKey(garment, body, config)
      if (!key) return runWorker(id, garment, body, config, null)
      const m = getMem(key); if (m) return playStored(id, m)
      getStored(key).then((r) => {
        if (seq !== id) return
        if (r) return playStored(id, r)
        const j = storeJoin(key, me, (ev) => followProg(id, ev))
        if (!j) return runWorker(id, garment, body, config, key)
        follow = j
        j.promise.then((r2) => { j.off(); if (follow === j) follow = null; if (seq !== id) return; if (r2) playStored(id, r2); else runWorker(id, garment, body, config, key) })
      }, () => { if (seq === id) runWorker(id, garment, body, config, key) })
    },
    /** D1 실시간 포즈 → 포즈(표준 아닌 패턴): 워커의 끝난 run에서 팔만 지금 각도 → toDeg(봉제 · 처음 정착 다시 안 함). 못 하면 false. 워커에 run이 없으면 onMiss() */
    moveLive(toDeg, durSec, onMiss) {
      if (!worker || hold || !liveSrc?.ok || liveSrc.stored || liveSrc.id !== info.id || !info.done || !geo) return false   // S: 저장 결과 재생은 워커에 이어 쓸 run이 없다
      seq++; const id = seq; liveSrc = { id, ok: false, miss: onMiss }
      info.id = id; info.done = false; info.phase = 'lower'; info.progress = 0; info.cached = false; info.rewind = false; info.pose = null; info.doneMsg = null; info.stale = false
      info.arm = { deg: info.arm?.deg ?? 35, to: toDeg, exact: false }
      worker.postMessage({ type: 'arm', id, toDeg, durSec }); emit({ started: true })
      return true
    },
    get liveReady() { return !!(liveSrc?.ok && liveSrc.id === info.id && info.done) },
    /** E2(12/12) 배경 포즈: 지금 보이는 실시간 35° 정착을 c(배경 계산의 35° 정착 = preLower로 만든 기본 궤적)의 시작으로 삼는다 → 다음 switchArm이 여기서 이어 재생.
     *  메쉬는 다시 만들지 않는다. 반환 { maxDiff: 화면 정착 위치와 배경 preLower의 최대 차(mm, 같은 계산이면 0) } · 못 하면 null */
    adoptLive(c) {
      if (hold || !geo || !info.done || info.cached || !liveSrc?.ok || liveSrc.id !== info.id || !c?.arm || !c.preLower || geo.attributes.position.array.length !== c.n * 3) return null
      const P = new Float32Array(b64u8(c.preLower.pos).buffer)
      let d = null; if (rawPos && rawPos.length === P.length) { d = 0; for (let i = 0; i < P.length; i++) d = Math.max(d, Math.abs(rawPos[i] - P[i])) }
      armPos = { c, t: 0 }
      return { maxDiff: d }
    },
    // 미리 계산한 정착 결과(app/media/sim-cache, scripts/precompute-sim.mjs). 시간 값은 저장된 실제 sewSec·settleSec만 쓴다
    // M 팔 내리기(12/5, 스위치 ?armlow=1 · 기본 꺼짐): opts.arm이고 캐시에 arm·preLower가 있으면 35° 정착(preLower.pos)을 먼저 보이고 track을 시간에 맞춰 보간 재생한다.
    // info.arm = { deg, to, exact } — 지금 그린 천의 팔 각도(app/silhouette.js가 아바타 팔을 같은 각도로). opts 없거나 arm 없는 캐시는 아래 예전 경로 그대로
    // P4b 7: opts.dress = { meta, data, live } 입히기 재생(실제 궤적). 있으면 먼저 재생하고 끝 위치(= 캐시 정착 위치)에서 예전 경로로 이어진다. 없으면 예전과 한 글자도 같은 경로
    startCached(c, garment = null, opts = null) {
      dropStore(); info.stored = false
      if (opts?.arm && c.arm && c.preLower) return startArm(c, garment, opts.dress || null)
      worker?.postMessage({ type: 'stop' })
      holdPrev()
      gar = garment; meshH = CONFIG.h
      seq++; const id = seq
      info.id = id; info.phase = 'settle'; info.progress = 0; info.simTime = 0; info.hasFrames = false; info.done = false; info.metrics = null; info.cached = true; info.arm = null; info.dress = null; newRun()
      emit({ started: true, cached: true })
      const dec = (b64, T) => new T(Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0)).buffer)
      const mm = c.mesh
      handle({ type: 'mesh', id, n: c.n, tris: dec(mm.tris, c.trisType === 'u32' ? Uint32Array : Uint16Array), pieceOf: dec(mm.pieceOf, Uint16Array), pieces: mm.pieces, stats: mm.stats,
        weld: mm.weld ? dec(mm.weld, Uint32Array) : null, weldSign: mm.weldSign ? dec(mm.weldSign, Int8Array) : null, side: dec(mm.side, Int8Array) })
      const g = cachedGauge(c)   // P3c: 미리 계산한 결과는 다시 계산하지 않는다 → 진행 계기는 저장된 실제 값(봉제 초·정착 초·솔기 틈·속도)만
      const fin = () => {
        if (seq !== id) return
        handle({ type: 'frame', id, phase: 'settle', progress: 0.9, simTime: c.sewSec + c.settleSec, gauge: g, pos: dec(c.pos, Float32Array) })
        setTimeout(() => handle({ type: 'done', id, phase: 'done', settled: c.settled, settleSec: c.settleSec, sewSec: c.sewSec, gauge: { ...g, stage: 'done' }, metrics: c.metrics, sew: c.sew, inputHash: c.inputHash }), opts?.dress ? 0 : 600)
      }
      if (opts?.dress && !hold) return playDress(id, opts.dress, g, opts.dress.live, fin)
      fin()
    },
    /** L1 장력 맵 켜기·끄기. bodyOf = 지금 몸(니트 문턱의 가슴둘레) */
    setStrain(on, bodyOf) { strainOn = !!on; if (bodyOf) strainBody = bodyOf; if (prev?.mesh) prev.mesh.material = strainOn && prev.mesh.userData.smat ? prev.mesh.userData.smat : prev.mat; applyStrain() },
    get strainOn() { return strainOn },
    /** P3 보기 모드 단색(결 노멀 · sheen 끔). 장력 맵 재질에도 같은 값(색만 다름) */
    setFlat(on) { flatOn = !!on; for (const m of [mat, prev?.mat, mesh?.userData.smat]) applyLook(m) },
    get flatOn() { return flatOn },
    /** P3 F 원단 칩별 표현: 다음에 만드는 천 재질에 쓸 칩 id(null = garment 원단) */
    setLookFabric(id) { lookFabric = id || null },
    get look() { return mat ? { normalScale: +(mat.normalScale?.x ?? 0).toFixed(3), roughness: +mat.roughness.toFixed(3), sheen: +mat.sheen.toFixed(4), sheenRoughness: mat.sheenRoughness, envMapIntensity: mat.envMapIntensity, repeat: +(mat.normalMap?.repeat.x ?? 1).toFixed(3), fabric: lookFabric || gar?.fabric?.presetId || null, flat: flatOn } : null }, // 검사용
    pickStrain,
    setTension, tensionGrab, tensionDrag, tensionRelease, onTension(cb) { tenCb = cb }, get tension() { return { ...ten } }, // P4b 8 텐션 보기
    onStrain(cb) { strainCb = cb },
    get strainInfo() { return strainOn ? strain : null }, // 검사용(test/strain-map-1209.mjs)
    rewindArm, // F 원단 비교(app/silhouette.js setFabric)
    switchArm, prepArm(c) { if (c?.arm?.track) armTrack(c) }, get armNow() { return armPos ? { deg: armPos.c.arm?.toDeg ?? null, t: armPos.t, pose: armPos.c.pose ?? 'base' } : null }, // D1 포즈 → 포즈 빠른 전환(app/silhouette.js setPose) · 검사용
    setColors, // P2 원단 컬러 · 스티치 색(app/silhouette.js ← app/color-state.js)
    get colorInfo() { const t = colorTargets(); return { want: !!colorWant, mat: mat ? { color: '#' + mat.color.getHexString(), sheen: '#' + mat.sheenColor.getHexString() } : null, stitch: t.find((x) => x.k === 'stitch') ? '#' + t.find((x) => x.k === 'stitch').m.color.getHexString() : null } }, // 검사용
    stop() { seq++; dropStore(); worker?.postMessage({ type: 'stop' }); info.hasFrames = false; info.arm = null; info.phase = 'idle'; if (mesh) mesh.visible = false; emit() },
    setVisible(v) { visible = v; if (prev) prev.mesh.visible = v; if (mesh) mesh.visible = v && info.hasFrames && !prev },
    get hasFrames() { return info.hasFrames || !!prev },
    /** N1: 변 id 정규식 목록(null = 끔). 지금 계산 중인(또는 끝난) 메쉬에 그린다 */
    highlight(rules) { hlRules = rules?.length ? rules : null; if (prev?.hl) { prev.mesh.remove(prev.hl); prev.hl.geometry.dispose(); prev.hl.material.dispose(); prev.hl = null } buildHl() },
    get hlInfo() { return { chains: hlChains.length, on: !!hl } },
    get trim() { return trim }, // 검사용(test/sim-trim.mjs)
    /** 12/14 T1: 부자재만 바뀜(같은 치수 · 원단 · 몸) → 시뮬을 다시 돌리지 않고 부자재 3D 층만 바꾼다. 원단 · 스티치 색은 지금 고른 값으로. 바꿨으면 true */
    setPartsTrim(data) {
      if (!trim3dOn()) return false
      let did = false
      for (const t of [trim, prev?.trim]) if (t?.setParts) { t.setParts(data || null); did = true }
      if (gar) gar = { ...gar, partsTrim3d: data || undefined }
      if (did) paintColors() // 고른 색이 없으면 아무것도 안 한다(새 층은 천 재질 · 기본 스티치 색으로 만들어짐)
      return did
    },
    get partsTrimInfo() { const p = trim?.parts3d; return p ? { items: p.items.map((x) => ({ ...x })), discs: p.discs.map((d) => ({ id: d.id, partId: d.partId, type: d.type, piece: d.piece, z: d.z, pose: d.pose })), stats: { ...p.stats, log: [...p.stats.log] }, hidden: p.hidden } : null }, // 검사용(test/trims-3d-1214.mjs)
    get clothPos() { return geo?.attributes.position.array ?? null }, // 검사용(test/arm-low-view.mjs: 그린 천 위치, 솔기 잇기·띄우기 뒤)
    get clothNrm() { return geo?.attributes.normal && outSign ? { n: geo.attributes.normal.array, outSign } : null }, // 검사용: 천 법선 · 바깥 부호
    get renderMesh() { return surf && { n: surf.n, nv: surf.nv, tris: surf.geo.index.count / 3, band: band?.quads ?? 0, frames: rstat.frames, updMs: +rstat.ms.toFixed(2), updMaxMs: +rstat.maxMs.toFixed(2) } }, // 검사용(test/render-plus.mjs)
    dispose() { dropStore(); tw?.terminate(); tw = null; worker?.terminate(); worker = null; disposeMesh(); if (prev) { disposeSet(prev); prev = null } },
  }
}
