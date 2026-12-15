// P4b 8 텐션 보기 워커(12/11): engine/sim/grab.mjs를 돌려 잡고 끄는 동안의 천 위치와 꼭짓점 장력(app/strain-map.js vertexStrain = 검증기 strainMap과 같은 식)을 보낸다.
// in : {type:'prep', id, garment, body, config, pos, armDeg} · {type:'grab', id, v, ring} · {type:'move', id, target:[x,y,z]} · {type:'release', id} · {type:'stop'}
// out: {type:'ready', id, prepMs, n} · {type:'pos', id, pos(Float32 n×3, 원래 위치 = 솔기 잇기 전), strain(Float32 n | null), held, t} · {type:'released', id} · {type:'error', id, message}
// 놓은 뒤 RELEASE_SEC 동안 같은 solver로 더 돌려(원단 물성대로 내려앉는 움직임) 보내고 멈춘다. 그다음 정착 위치로 돌아가는 것은 화면(app/sim-view.js)이 한다.
import { createGrab } from './grab.mjs'
import { vertexStrain } from '/app/strain-map.js'

const FRAME_MS = 1000 / 60, RELEASE_SEC = 0.6, STRAIN_EVERY = 2
let G = null, id = 0, loop = 0, held = false, relT = 0, fi = 0

function tick() {
  loop = 0
  if (!G) return
  const t0 = performance.now()
  G.frame(); fi++
  const pos = G.positions()
  let strain = null
  if (fi % STRAIN_EVERY === 0 || !held) { try { strain = vertexStrain(G.mesh, pos).v } catch { strain = null } }
  if (!held) relT += 1 / 60
  self.postMessage({ type: 'pos', id, pos, strain, held, t: relT }, strain ? [pos.buffer, strain.buffer] : [pos.buffer])
  if (!held && relT >= RELEASE_SEC) { self.postMessage({ type: 'released', id }); return }
  loop = setTimeout(tick, Math.max(0, FRAME_MS - (performance.now() - t0)))
}
const run = () => { if (!loop) loop = setTimeout(tick, 0) }

self.onmessage = (e) => {
  const m = e.data
  try {
    if (m.type === 'stop') { clearTimeout(loop); loop = 0; G = null; return }
    if (m.type === 'prep') {
      clearTimeout(loop); loop = 0; id = m.id; held = false
      G = createGrab({ garment: m.garment, body: m.body, config: m.config || {}, pos: m.pos, armDeg: m.armDeg })
      self.postMessage({ type: 'ready', id, prepMs: Math.round(G.prepMs), n: G.n })
      return
    }
    if (!G || m.id !== id) return
    if (m.type === 'grab') { G.reset(); G.grab(m.v, m.ring ?? 1); held = true; relT = 0; fi = 0; run() }
    else if (m.type === 'move') G.move(m.target)
    else if (m.type === 'release') { G.release(); held = false; relT = 0; run() }
  } catch (err) { self.postMessage({ type: 'error', id: m.id ?? id, message: String(err?.message || err) }) }
}
