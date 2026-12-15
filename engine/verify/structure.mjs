// 최종 도면 구조 검사(12/3 E): 명세(contract.mjs)와 최종 Garment를 대조한다. 예외를 던지지 않고 실패 문장을 돌려준다.
// 원인 종류 단위로 본다: 좌표·변 끊김 · 저장 길이 ↔ 도면 · 단위 · 조각 · 재단 수량 · 심지 · 결 · 솔기(빠짐·짝·방향·종류·겹침).
import { contractOf, pieceSpec } from './contract.mjs'
import { notchRows, identityRows, foldRows, foldLineRows } from './craft.mjs'
import { cornerAngle } from './geometry.mjs'
import { sleeveLandmarks } from './pom.mjs'
import { badNodes, openJoints, edgeLen, findEdge, seamEase } from './measure.mjs'

/** 결 허용: 어긋남의 공개 공차(°)를 찾지 못했다(12/3 웹 조사). 1°까지 통과, 그 밖은 경고 [근거 없음]. 45° 넘게 틀어지면 요구한 축이 아니라 직각 축에 더 가깝다(기하) → 실패 */
export const GRAIN = { passDeg: 1, swapDeg: 45, basis: '[근거 없음] 결 공차(°) · 45° = 축이 뒤바뀌는 경계(기하)' }
/** 저장 길이 ↔ 도면 길이: 반올림 0.01mm. 1mm = 짝 길이 통과 한계(S3) */
export const STORED = { pass: 0.15, warn: 1, basis: 'S3 (짝 길이 통과 1mm와 같은 값)' }
const arr = (x) => [].concat(x)
const same = (a, b) => JSON.stringify(arr(a)) === JSON.stringify(arr(b))
const flat = (id) => id.replace('~', '')
const R = (id, status, value, limit, basis, reason, kind) => ({ id: `V1.${id}`, status, value, limit, basis, reason, kind: kind || 'structure' })

/** 계산 전 검사: 다른 검사가 예외를 낼 만한 결함. 하나라도 fail이면 길이·각도 계산을 믿을 수 없다 */
export function preChecks(g) {
  const out = [], c = contractOf(g?.item)
  if (!Array.isArray(g?.pieces) || !Array.isArray(g?.seams)) return [R('form', 'fail', null, '조각·솔기 목록', '형식', '패턴에 조각 또는 솔기 목록이 없어 검사할 수 없다')]
  for (const p of g.pieces) {
    const bad = badNodes(p), open = openJoints(p), nm = p.name || p.id
    out.push(R(`coords.${p.id}`, bad ? 'fail' : 'pass', bad, '숫자가 아닌 좌표 0', '기하', bad ? `${nm} 윤곽에 숫자가 아닌 점이 ${bad}개 있어 그릴 수 없다` : '좌표가 모두 숫자다'))
    out.push(R(`outline.${p.id}`, open ? 'fail' : 'pass', open, '변 끊김 0', 'S16', open ? `${nm} 윤곽 변이 ${open}곳 끊겨(변이 빠졌거나 이어지지 않음) 자를 수 없다` : '변이 윤곽을 한 바퀴 돈다'))
  }
  if (c) {
    const want = Object.entries(c.pieces).flatMap(([k, v]) => [k, v.mirror].filter(Boolean)), miss = want.filter((id) => !g.pieces.some((p) => p.id === id))
    out.push(R('pieces', miss.length ? 'fail' : 'pass', miss.length, '필요한 조각이 모두 있음', '제작 명세', miss.length ? `필요한 조각이 없다: ${miss.join(', ')}` : '필요한 조각이 모두 있다'))
  }
  const dup = g.pieces.map((p) => p.id).filter((id, i, a) => a.indexOf(id) !== i)
  if (dup.length) out.push(R('pieceIds', 'fail', dup.length, '조각 이름 겹침 0', '형식', `같은 이름의 조각이 있다: ${dup.join(', ')}`))
  for (const s of g.seams) {
    const lost = [...arr(s.a), ...arr(s.b)].filter((r) => typeof r !== 'string' || !findEdge(g, r))
    if (lost.length) out.push(R(`seamRef.${s.id}`, 'fail', lost.length, '변 참조 존재', '형식', `솔기 ${s.id}가 없는 변을 가리킨다: ${lost.join(', ')}`))
  }
  return out
}

/**
 * 소매 모양(12/4 사용자 승인: draft/validate의 기존 규칙을 선 고치기 한계·최종 검사에 연결). 값은 최종 윤곽에서 잰다.
 * 소매산 ≥ 40mm, 소매길이 ≥ 소매산 + 15mm: validate.mjs 기존 값, 공개 근거 없음 [튜닝]. 소매산을 만들 수 있는가: 제도가 진동 길이에 맞는 높이를 못 찾으면(capFeasible false) 소매가 진동에 맞지 않는다.
 * 소매 겨드랑이 각(꿰맨 뒤 합 180°): 벌어지는 쪽으로 45° 넘으면 막는다 [튜닝]. 작은 어긋남(5°)은 근거가 없어 경고 그대로이고, 여기서는 모양이 무너지는 큰 값만 본다
 */
export const SLEEVE = { capMinMm: 40, belowCapMm: 15, underarmDeg: 45, basis: '[튜닝] draft/validate 기존 값(공개 근거 없음)', angleBasis: '[튜닝] 45°(모양이 무너지기 전)' }
export function sleeveRows(g) {
  const p = g.pieces.find((x) => x.id === 'sleeveR'); if (!p || !contractOf(g.item)) return []
  let S
  try { S = sleeveLandmarks(p) } catch (e) { return [R('sleeve.shape', 'fail', null, '겨드랑이 2 · 소매 끝 2', '기하', '소매 모양이 무너져 겨드랑이와 소매 끝을 찾을 수 없다', 'sleeve')] }
  const cap = Math.max(S.UB[1], S.UF[1]) - S.top[1], end = Math.max(S.OB[1], S.OF[1]) - S.top[1], fs = g.derived?.capFeasible, r1 = (v) => Math.round(v * 10) / 10
  // 소매 길이는 소매 끝 가운데에서(트루잉으로 양 끝이 내려갈 수 있다)
  const C = p.edges.find((e) => e.id === 'sleeveR.cuff' || e.id === 'sleeveR.hem'), N = p.outline.length, xm = (S.OB[0] + S.OF[0]) / 2
  let mid = null
  if (C) { let best = Infinity; for (let i = C.from, k = 0; k <= N; k++, i = (i + 1) % N) { const a = p.outline[i]; if (Math.abs(a.x - xm) < best) { best = Math.abs(a.x - xm); mid = a.y - S.top[1] } if (i === C.to) break } }
  const len = mid ?? end, out = []
  const bad = cap < SLEEVE.capMinMm || fs === false
  out.push(R('sleeve.cap', bad ? 'fail' : 'pass', r1(cap), `≥ ${SLEEVE.capMinMm}mm`, SLEEVE.basis, bad ? `소매산(소매 윗부분)이 ${cap > 0 ? `${(cap / 10).toFixed(1)}cm로` : '생기지 않아'} 진동(소매 구멍)에 맞게 그려지지 않아 소매를 달 수 없다. 소매통을 줄이거나 진동을 깊게 해 보세요` : `소매산 ${(cap / 10).toFixed(1)}cm`, 'sleeve'))
  const short = len < cap + SLEEVE.belowCapMm
  out.push(R('sleeve.length', short ? 'fail' : 'pass', r1(len - cap), `소매산 + ${SLEEVE.belowCapMm}mm`, SLEEVE.basis, short ? `소매길이 ${(len / 10).toFixed(1)}cm가 소매산 ${(cap / 10).toFixed(1)}cm보다 충분히 길지 않아 소매 끝을 만들 수 없다. 소매를 길게 하거나 소매산을 낮춰 보세요` : `소매산 아래 ${((len - cap) / 10).toFixed(1)}cm`, 'sleeve'))
  const a = cornerAngle(p, 'sideF', 'capF'), b = cornerAngle(p, 'capB', 'sideB')
  if (a != null && b != null) { const d = a + b - 180, off = d > SLEEVE.underarmDeg; // 벌어지는 쪽만(좁아지는 쪽은 sleeve.length·몸 단면이 본다)
    out.push(R('sleeve.underarm', off ? 'fail' : 'pass', r1(d), `≤ +${SLEEVE.underarmDeg}°`, SLEEVE.angleBasis, off ? `소매 옆선을 꿰매면 겨드랑이가 ${Math.abs(d).toFixed(0)}° 꺾여 소매 모양이 무너진다. 소매 끝을 좁히거나 소매를 길게 해 보세요` : `소매 겨드랑이 꺾임 ${Math.abs(d).toFixed(0)}°`, 'sleeve')) }
  return out
}
/** 명세 대조 전체(preChecks 포함) */
export function structureRows(g) {
  const out = preChecks(g)
  if (!Array.isArray(g?.pieces) || !Array.isArray(g?.seams)) return out
  // 단위: 모든 좌표·출력이 mm 전제
  out.push(R('units', g.units === 'mm' ? 'pass' : 'fail', null, 'mm', '형식', g.units === 'mm' ? '단위 mm' : `도면 단위가 mm가 아니다(${g.units ?? '없음'}). 1:1 출력 크기가 달라진다`))
  // 저장 길이 ↔ 도면
  for (const p of g.pieces) {
    let w = 0, at = null
    for (const e of p.edges || []) { const d = Math.abs(edgeLen(p, e) - e.lengthMm); if (!(d <= w)) { w = d; at = e.id } }
    const st = w <= STORED.pass ? 'pass' : w <= STORED.warn ? 'warn' : 'fail'
    out.push(R(`stored.${p.id}`, st, Number.isFinite(w) ? +w.toFixed(2) : null, `≤ ${STORED.pass}mm`, STORED.basis, st === 'pass' ? '기록된 길이 = 도면 길이' : `${at}의 기록된 길이가 도면에서 잰 길이와 ${Number.isFinite(w) ? w.toFixed(1) + 'mm ' : ''}다르다`, 'stored'))
  }
  // 적힌 이즈 ↔ 도면에서 잰 이즈
  for (const s of g.seams) { const d = Math.abs(seamEase(g, s) - s.easeMm); if (!(d <= STORED.pass)) out.push(R(`ease.${s.id}`, d <= STORED.warn ? 'warn' : 'fail', Number.isFinite(d) ? +d.toFixed(2) : null, `≤ ${STORED.pass}mm`, STORED.basis, `솔기 ${s.id}에 적힌 이즈가 도면에서 잰 값과 ${Number.isFinite(d) ? d.toFixed(1) + 'mm ' : ''}다르다`, 'stored')) }
  const c = contractOf(g.item)
  if (!c) { out.push(R('contract', 'info', null, '—', '제작 명세', `품목 ${g.item}의 제작 명세가 없어 조각·수량·솔기 구성을 대조하지 않음`)); return out }

  // 재단 수량: 조각 cut.count 합(거울 포함) · 재단표 · 도면에 적히는 글이 모두 명세와 같아야 한다
  for (const [id, sp] of Object.entries(c.pieces)) {
    const p = g.pieces.find((x) => x.id === id); if (!p) continue
    const own = g.pieces.filter((x) => x.id === id || x.id === sp.mirror), nm = p.name || id, bad = []
    const cut = own.reduce((t, x) => t + (x.cut?.count ?? NaN), 0)
    if (cut !== sp.self) bad.push(`조각 ${cut}장`)
    const rows = g.cutList?.filter((r) => r.piece === id)
    if (g.cutList) { const n = rows.filter((r) => r.fabric === 'self').reduce((t, r) => t + r.count, 0); if (n !== sp.self) bad.push(`재단표 ${n}장`) }
    const note = p.cutNote?.match(/(\d+)\s*장/)
    if (note && +note[1] !== sp.self) bad.push(`도면 글 ${note[1]}장`)
    out.push(R(`cutQty.${id}`, bad.length ? 'fail' : 'pass', bad.length, `${sp.self}장`, '제작 명세(research/shirt-01 재단표)', bad.length ? `${nm} 재단 수량이 필요한 ${sp.self}장과 다르다(${bad.join(' · ')})` : `${sp.self}장`, 'cut'))
    // 심지
    const need = sp.interfacing || 0, has = own.every((x) => !!x.interfacing === !!need), n = g.cutList ? rows.filter((r) => r.fabric === 'interfacing').reduce((t, r) => t + r.count, 0) : need
    const ni = p.cutNote?.match(/심지\s*(\d+)/), nOk = !ni || +ni[1] === need
    const okI = has && n === need && nOk
    out.push(R(`interfacing.${id}`, okI ? 'pass' : 'fail', n, `심지 ${need}장`, '제작 명세(Simon 심지 조각)', okI ? `심지 ${need}장` : `${nm} 심지가 필요한 ${need}장과 다르다(조각 표시 ${has ? '맞음' : '다름'} · 재단표 ${n}장${ni ? ` · 도면 글 ${ni[1]}장` : ''})`, 'cut'))
    // 결: 식서는 방향이 없는 축(0° = 180°)
    let dev = 0, nan = false
    for (const x of own) { const a = x.grain?.angle; if (typeof a !== 'number' || !Number.isFinite(a)) { nan = true; continue } const d = Math.abs((((a - sp.grain) % 180) + 180) % 180); dev = Math.max(dev, Math.min(d, 180 - d)) }
    const gs = nan || dev > GRAIN.swapDeg ? 'fail' : dev > GRAIN.passDeg ? 'warn' : 'pass'
    out.push(R(`grain.${id}`, gs, +dev.toFixed(2), `${sp.grain}° ± ${GRAIN.passDeg}°`, GRAIN.basis, gs === 'pass' ? `결 ${sp.grain}°` : nan ? `${nm}에 결 방향이 없다` : `${nm} 결이 설계(${sp.grain}°)에서 ${dev.toFixed(1)}° 틀어졌다${gs === 'fail' ? '. 신축·식서 축이 뒤바뀐다' : '. 옷이 돌아가거나 처질 수 있다'}`, 'grain'))
  }
  if (!out.some((r) => r.status === 'fail' && /^V1\.(coords|outline)\./.test(r.id))) {
    out.push(...sleeveRows(g))
    for (const [nm, fn] of [['칼집', notchRows], ['조각 이름·모양', identityRows], ['덧단', foldRows], ['골선', foldLineRows]]) { try { out.push(...fn(g)) } catch (e) { out.push(exceptionRow(nm, e)) } }
  }
  // 솔기 구성
  const byId = new Map()
  for (const s of g.seams) { if (byId.has(s.id)) out.push(R(`seamDup.${s.id}`, 'fail', 1, '솔기 이름 겹침 0', '형식', `솔기 ${s.id}가 두 번 있다`)); byId.set(s.id, s) }
  for (const [id, a, b, kind] of c.seams) {
    const s = byId.get(id), ab = `${arr(a).map(flat).join('+')} ↔ ${arr(b).map(flat).join('+')}`
    let why = null
    if (!s) why = `꿰매야 할 솔기 ${id}(${ab})가 없다`
    else if (!same(s.a, a) || !same(s.b, b)) {
      const set = (x) => JSON.stringify(arr(x).map(flat).sort())
      why = set(s.a) === set(a) && set(s.b) === set(b) ? `솔기 ${id}의 변 순서나 방향이 뒤집혔다(${ab})` : `솔기 ${id}가 엉뚱한 변을 잇는다(있어야 할 짝 ${ab})`
    } else if (s.reverse) why = `솔기 ${id}가 거꾸로 이어진다(시작과 끝이 바뀜)`
    else if (!kind.split('|').includes(s.kind)) why = `솔기 ${id}의 봉제 종류가 다르다(${s.kind}, 필요 ${kind})`
    out.push(R(`seam.${id}`, why ? 'fail' : 'pass', why ? 1 : 0, '제작 명세와 같은 짝·방향', '제작 명세', why || '짝·방향이 맞는다', 'seam'))
  }
  const known = new Set(c.seams.map((s) => s[0])), used = new Map()
  for (const s of g.seams) {
    if (!known.has(s.id)) out.push(R(`seam.${s.id}`, 'warn', 1, '명세에 있는 솔기', '제작 명세', `명세에 없는 솔기 ${s.id}가 있다`, 'seam'))
    for (const r of [...arr(s.a), ...arr(s.b)]) if (typeof r === 'string') { const k = flat(r); if (used.has(k) && used.get(k) !== s.id) out.push(R(`seamTwice.${k}`, 'fail', 2, '변 하나 = 솔기 하나', '기하', `${k}가 두 솔기(${used.get(k)} · ${s.id})에 쓰였다`, 'seam')); used.set(k, s.id) }
  }
  return out
}

/** 검사가 던진 예외 → 이유 있는 실패 한 줄 */
export const exceptionRow = (stage, e, pre = []) => R(`compute.${stage}`, 'fail', null, '계산 가능', '검사 실행', pre.length ? `${stage} 계산을 마치지 못했다: ${pre.map((r) => r.reason).slice(0, 3).join(' / ')}` : `${stage} 계산을 마치지 못했다(${String(e?.message || e).slice(0, 120)})`)
