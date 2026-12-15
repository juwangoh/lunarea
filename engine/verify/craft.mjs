// 최종 도면의 봉제 표시·조각 정체성·접는 부분 검사(12/4 E 후속 4). 명세는 contract.mjs, 위치·길이는 윤곽에서 잰다.
import { contractOf } from './contract.mjs'
import { edgeLen, findEdge, refLen, seamEase } from './measure.mjs'
import { bodyLandmarks } from './pom.mjs'
import { sampleEdges } from '../draft/sa.mjs'
import { segIndex } from './geometry.mjs'
import { SHIRT_TOL } from './ref-shirts.mjs'

const R = (id, status, value, limit, basis, reason, kind) => ({ id: `V1.${id}`, status, value: Number.isFinite(value) ? Math.round(value * 10) / 10 : null, limit, basis, reason, kind })
/** 소매 칼집: 통과 −3 ~ 이즈 절반 + 3mm(Simon 디자이너 노트 ≤3mm, G7·V12와 같은 값), 실패 = 소매가 남는 쪽 구간에서 남는 양이 그 구간 길이의 10% 초과(Simon sleevecapEase 0~10%를 구간에 적용 [유도]).
 *  스탠드 칼집: 통과 ≤ 1mm(S3 짝 길이), 실패 > 칼라 공차 7.6mm(Proper Cloth) */
export const NOTCH = { padMm: 3, segPct: 10, standPass: 1, standFail: SHIRT_TOL.collar.pass }
const key = (n) => `${/앞/.test(n) ? '앞' : /뒤/.test(n) ? '뒤' : n.trim()}${(n.match(/●/g) || []).length || ''}`
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

export function notchRows(g) {
  const c = contractOf(g.item), out = []
  if (!c?.notches) return out
  const at = {} // 변 → [{atMm, key}] (변 길이 안, 순서대로)
  for (const [id, want] of Object.entries(c.notches)) {
    const q = findEdge(g, id); if (!q) continue
    const L = edgeLen(q.p, q.e), list = [...(q.e.notches || [])].sort((a, b) => a.atMm - b.atMm), got = list.map((n) => key(n.name || '')), nm = `${q.p.name} ${id.split('.')[1]}`
    const off = list.filter((n) => !(n.atMm > 0.5 && n.atMm < L - 0.5))
    let why = null
    if (off.length) why = `${nm}의 칼집이 변 밖에 있다`
    else if (!same(got, want)) {
      const rest = [...got], miss = want.filter((w) => { const i = rest.indexOf(w); if (i < 0) return true; rest.splice(i, 1); return false })
      why = miss.length ? (rest.length && /^[앞뒤]/.test(miss[0]) && /^[앞뒤]/.test(rest[0]) ? `${nm}의 앞·뒤 칼집 표시가 다르다(필요 ${miss.join('·')}, 도면 ${rest.join('·')})` : `${nm}에 필요한 칼집이 빠졌다(${miss.join('·')})`) : rest.length ? `${nm}에 필요 없는 칼집이 있다(${rest.join('·')})` : `${nm}의 칼집 순서가 다르다`
    }
    out.push(R(`notch.${id}`, why ? 'fail' : 'pass', got.length, want.join('·'), '제작 명세', why || '필요한 칼집이 있다', 'notch'))
    if (!why) at[id] = { L, at: list.map((n) => n.atMm) }
  }
  // 소매 ↔ 몸판: 칼집에서 겨드랑이까지 길이. 몸판 쪽은 칼집, 없으면 변 이음점(요크선)
  for (const s of g.seams.filter((x) => x.kind === 'set-in')) {
    const cap = at[s.a], B = [].concat(s.b), last = B.at(-1), arm = at[last]
    if (!cap || cap.at.length !== 1) continue
    const under = arm?.at.length === 1 ? arm.L - arm.at[0] : B.length > 1 ? refLen(g, last) : null
    if (under == null) continue
    const d = cap.L - cap.at[0] - under, half = Math.max(0, seamEase(g, s) / 2), capBelow = cap.L - cap.at[0], arm0 = refLen(g, s.b), lim = ((d > 0 ? under : Math.max(0, arm0 - under)) * NOTCH.segPct) / 100 // 남는 쪽 구간(칼집 아래 또는 위)의 길이 기준
    const ok = d >= -NOTCH.padMm && d <= half + NOTCH.padMm, bad = d < -Math.max(lim, NOTCH.padMm) || d > Math.max(lim, half + NOTCH.padMm)
    out.push(R(`notchPair.${s.id}`, ok ? 'pass' : bad ? 'fail' : 'warn', d, `−${NOTCH.padMm}~${(half + NOTCH.padMm).toFixed(1)}mm`, 'Simon 디자이너 노트 ≤3mm · 실패 = 구간 10%(sleevecapEase [유도])', ok ? '칼집이 맞는다' : `소매 칼집을 맞추면 칼집에서 겨드랑이까지 소매 ${capBelow.toFixed(0)}mm · 몸판 ${under.toFixed(0)}mm로 ${Math.abs(d).toFixed(1)}mm 어긋난다`, 'notch'))
  }
  // 띠 조각(스탠드) ↔ 몸판: 짝 솔기의 이음점마다 칼집
  for (const [sid, spec] of Object.entries(c.bandNotches || {})) {
    const s = g.seams.find((x) => x.id === sid), A = s && at[s.a]
    if (!A || A.at.length !== spec.length) continue
    const B = [].concat(s.b); let acc = 0
    const joints = B.slice(0, -1).map((r) => (acc += refLen(g, r)))
    const d = A.at.map((x, i) => x - joints[i]), w = d.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0), i = d.indexOf(w), st = Math.abs(w) <= NOTCH.standPass ? 'pass' : Math.abs(w) <= NOTCH.standFail ? 'warn' : 'fail'
    out.push(R(`notchPair.${sid}`, st, w, `≤ ${NOTCH.standPass}mm`, 'S3 · 실패 > 7.6mm(Proper Cloth 칼라 공차)', st === 'pass' ? '칼집이 몸판 이음점과 맞는다' : `${s.a.split('.')[0]}의 ${spec[i]} 칼집이 몸판 자리와 ${Math.abs(w).toFixed(1)}mm 어긋난다`, 'notch'))
  }
  return out
}

/** 조각 정체성: 이름(도면·재단표) · 좌우 · 앞뒤(목 깊이가 요청한 앞·뒤 중 어느 쪽에 맞는가) · 여밈 표시 */
export function identityRows(g) {
  const c = contractOf(g.item), out = []
  if (!c?.names) return out
  const P = (id) => g.pieces.find((p) => p.id === id), bad = []
  for (const [id, nm] of Object.entries(c.names)) { const p = P(id); if (p && p.name !== nm) bad.push(`${nm} 자리에 '${p.name ?? '이름 없음'}'`) }
  for (const r of g.cutList || []) { const p = P(r.piece), nm = c.names[r.piece]; if (p && nm && !(r.name || '').startsWith(nm)) bad.push(`재단표 ${nm} 줄에 '${r.name}'`) }
  out.push(R('names', bad.length ? 'fail' : 'pass', bad.length, '조각 이름', '제작 명세', bad.length ? `조각 이름이 바뀌었다: ${bad.slice(0, 3).join(', ')}` : '조각 이름이 맞는다', 'identity'))
  const side = []
  for (const [id, edge, sign] of c.sides || []) {
    const p = P(id), e = p?.edges.find((x) => x.id === `${id}.${edge}`); if (!e) continue
    const O = p.outline, xs = [O[e.from].x, O[e.to].x], far = xs.reduce((m, x) => (Math.abs(x) > Math.abs(m) ? x : m), 0)
    if (Math.sign(far) !== sign) side.push(p.name)
  }
  out.push(R('handed', side.length ? 'fail' : 'pass', side.length, '좌우', '제작 명세', side.length ? `좌우가 뒤집혔다: ${side.join(', ')}` : '좌우가 맞는다', 'identity'))
  for (const [id, mark, what] of c.closures || []) { const p = P(id); if (p && !p.marks?.[mark]?.length) out.push(R(`closure.${id}`, 'fail', 0, what, '제작 명세', `${c.names[id]}에 ${what} 표시가 없다(좌우 앞판이 바뀌었을 수 있다)`, 'identity')) }
  if (c.neckSwap) {
    const f = c.neckSwap(g.input?.mm || {}), F = P('front'), B = P('back')
    if (F && B && f && Math.abs(f.front - f.back) >= 10) { // 요청한 앞·뒤 목 깊이가 10mm 안이면 목 깊이로는 앞뒤를 가릴 수 없다(뒤집힘이 공차 안)
      const dp = (p) => { const l = bodyLandmarks(p); return l.cfTop[1] - l.N[1] }, fd = dp(F), bd = dp(B), right = Math.abs(fd - f.front) + Math.abs(bd - f.back), swap = Math.abs(fd - f.back) + Math.abs(bd - f.front)
      out.push(R('frontBack', swap < right ? 'fail' : 'pass', fd - bd, `앞목 ${f.front.toFixed(0)} · 뒷목 ${f.back.toFixed(0)}mm`, '요청한 목 깊이', swap < right ? `앞판과 뒤판의 모양이 바뀌었다(앞판 목 깊이 ${fd.toFixed(0)}mm, 뒤판 ${bd.toFixed(0)}mm)` : '앞·뒤 모양이 이름과 맞는다', 'identity'))
    }
  }
  return out
}

/**
 * 골선(12/4 E 후속 5): 골선이라고 적힌 조각은 중심선 x = 0에 대칭이어야 접어서 자를 수 있다. 적힌 곳 = 조각 cut.onFold · 재단표(겉감 줄) · 도면 글(cutNote, 글이 svg에 고정된 조각은 contract.foldLabel).
 * 대칭 한계는 G5와 같은 값(0.5 통과 · 1mm 넘으면 실패, S16). 적힌 곳끼리 다르면 어느 쪽으로 잘라야 할지 알 수 없다(형식)
 */
export function foldLineRows(g) {
  const c = contractOf(g.item), out = []
  for (const p of g.pieces) {
    const said = [['조각', !!p.cut?.onFold]]
    for (const r of g.cutList || []) if (r.piece === p.id && r.fabric === 'self') said.push(['재단표', !!r.onFold])
    if (p.cutNote) said.push(['도면 글', /골선/.test(p.cutNote)])
    else if (c?.foldLabel?.includes(p.id)) said.push(['도면 글', true])
    const yes = said.filter((x) => x[1]), no = said.filter((x) => !x[1])
    if (!yes.length) continue
    if (no.length) out.push(R(`foldSame.${p.id}`, 'fail', no.length, '골선 표시가 모두 같음', '형식', `${p.name}이(가) ${yes.map((x) => x[0]).join('·')}에는 골선, ${no.map((x) => x[0]).join('·')}에는 낱장으로 적혀 있다`, 'fold'))
    else out.push(R(`foldSame.${p.id}`, 'pass', 0, '골선 표시가 모두 같음', '형식', '골선 표시가 같다', 'fold'))
    const pts = sampleEdges(p, 2).flatMap((s) => s.pts), near = segIndex([{ pts, closed: true }]), d = Math.max(...pts.map((q) => near([-q[0], q[1]], 4000).d)), st = d <= 0.5 ? 'pass' : d <= 1 ? 'warn' : 'fail'
    out.push(R(`foldSym.${p.id}`, st, d, '≤ 0.5mm', 'S16 (G5 대칭과 같은 값)', st === 'pass' ? '골선 양쪽이 같다' : `${p.name}은(는) 골선으로 적혀 있지만 중심선 양쪽이 ${d.toFixed(1)}mm 달라 접어서 자를 수 없다`, 'fold'))
  }
  return out
}

/** 접는 덧단·트임(셔츠). 근거: 기하 + 짝 길이 2mm(S3) */
export function foldRows(g) {
  const c = contractOf(g.item), out = []
  for (const [id, n] of Object.entries(c?.folds || {})) {
    const p = g.pieces.find((x) => x.id === id), base = g.input?.mm?.seamAllowance ?? 10
    if (!p) continue
    const f = (p.foldOut || [])[0], w = f?.panels || [], e = p.edges.find((x) => x.id === f?.edge), half = e ? Math.max(Math.abs(p.outline[e.from].x), Math.abs(p.outline[e.to].x)) : NaN, finished = 2 * half
    let why = null, v = null
    if (!e || w.length !== n || !w.every((x) => Number.isFinite(x) && x > 0)) why = `${p.name} 덧단의 접는 폭이 ${n}번 있어야 하는데 도면에는 ${w.length}번이다`
    else if (Math.abs((v = w[0] - finished)) > 2) why = `${p.name} 덧단의 첫 접는 폭 ${w[0].toFixed(1)}mm가 완성 덧단 폭 ${finished.toFixed(1)}mm와 ${Math.abs(v).toFixed(1)}mm 달라 덮이지 않거나 튀어나온다`
    else if (w.some((x, i) => i && x > w[i - 1] + 2)) why = `${p.name} 덧단의 안쪽 접는 폭이 바깥보다 넓어 접어 넣을 수 없다`
    else if (w.at(-1) < base - 1e-6) why = `${p.name} 덧단의 마지막 접는 폭 ${w.at(-1).toFixed(1)}mm가 시접 ${base}mm보다 좁아 시접을 감쌀 수 없다`
    out.push(R(`fold.${id}`, why ? 'fail' : 'pass', v, '첫 폭 = 덧단 폭 ± 2 · 안쪽 ≤ 바깥 · 마지막 ≥ 시접', '기하 · S3(2mm)', why || `접는 폭 ${w.join(' · ')}mm`, 'fold'))
  }
  if (c?.slit) {
    const sl = g.pieces.find((x) => x.id === c.slit.piece)?.marks?.slit, L = sl ? Math.hypot(sl.to.x - sl.from.x, sl.to.y - sl.from.y) : NaN
    for (const id of c.slit.binders) {
      const p = g.pieces.find((x) => x.id === id); if (!p) continue
      const len = p.edges.map((e) => edgeLen(p, e)), near = len.reduce((m, x) => (Math.abs(x - L) < Math.abs(m - L) ? x : m), Infinity), d = near - L, st = !(Math.abs(d) <= 2) ? 'fail' : Math.abs(d) <= 1 ? 'pass' : 'warn'
      out.push(R(`slit.${id}`, st, d, '≤ 1mm', 'S3 (짝 길이 1·2mm)', st === 'pass' ? '트임과 덧단 길이가 맞는다' : Number.isFinite(L) ? `${p.name}의 트임 쪽 길이가 소매 트임 ${L.toFixed(0)}mm와 ${Math.abs(d).toFixed(1)}mm 다르다` : '소매 트임 표시가 없다', 'fold'))
    }
  }
  return out
}
