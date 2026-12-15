// 공개 패턴(FreeSewing Teagan·Simon 4.10.2, Node 전용) → 조각·변·솔기만 옮긴 IR. 검증기 헛경보 확인용(docs/verify-bc-1203.md B).
// 치수·윤곽은 그대로(골선 조각의 거울 복사, 소매산 윗점에서 곡선 나누기만). 시접·입력 실측·derived는 원본에 없어 만들지 않는다.
import { edgeLen } from './faults.mjs'

const lerp = (a, b, t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
/** 경로 ops → 마디 [{a,b,cp1?,cp2?}] */
function segs(path) { const out = []; let cur, st; for (const o of path.ops) { if (o.type === 'move') cur = st = o.to; else { const b = o.type === 'close' ? st : o.to; if (b && Math.hypot(b.x - cur.x, b.y - cur.y) > 0.01) out.push({ a: cur, b, cp1: o.cp1, cp2: o.cp2 }); cur = b } } return out }
function splitAt(s, p) { // 점 p에 가장 가까운 t에서 베지에를 나눈다
  const at = (t) => { const q = [lerp(s.a, s.cp1, t), lerp(s.cp1, s.cp2, t), lerp(s.cp2, s.b, t)], r = [lerp(q[0], q[1], t), lerp(q[1], q[2], t)]; return { q, r, m: lerp(r[0], r[1], t) } }
  let bt = 0, bd = 1e9; for (let k = 1; k < 2000; k++) { const m = at(k / 2000).m, d = Math.hypot(m.x - p.x, m.y - p.y); if (d < bd) { bd = d; bt = k / 2000 } }
  const h = at(bt); return [{ a: s.a, b: h.m, cp1: h.q[0], cp2: h.r[0] }, { a: h.m, b: s.b, cp1: h.r[1], cp2: h.q[2] }]
}
const flip = (p) => p && { x: -p.x, y: p.y }
const mirror = (list) => [...list].reverse().map((s) => ({ a: flip(s.b), b: flip(s.a), cp1: flip(s.cp2), cp2: flip(s.cp1) }))
const near = (p, q) => Math.hypot(p.x - q.x, p.y - q.y) < 0.02
/** 마디 + 꼭짓점 이름표 → 조각. marks: [[변 이름, 시작점, 끝점, rev]] (윤곽 진행 방향) */
function piece(id, role, sg, marks) {
  const outline = sg.map((s, i) => { const prev = sg[(i - 1 + sg.length) % sg.length]; return { x: s.a.x, y: s.a.y, ...(prev.cp1 ? { cp1: { x: prev.cp1.x, y: prev.cp1.y }, cp2: { x: prev.cp2.x, y: prev.cp2.y } } : {}) } })
  const at = (p) => { const i = outline.findIndex((n) => near(n, p)); if (i < 0) throw new Error(`${id}: 점 (${p.x.toFixed(1)}, ${p.y.toFixed(1)})을 윤곽에서 못 찾음`); return i }
  const p = { id, outline, edges: marks.map(([nm, a, b, rev]) => ({ id: `${id}.${nm}`, from: at(a), to: at(b), kind: 'seam', rev: !!rev })), role, material: { fabric: 'public' }, layers: 1, layer: 0 }
  p.edges.sort((a, b) => a.from - b.from)
  for (const e of p.edges) e.lengthMm = edgeLen(p, e)
  return p
}
const parts = (d) => Object.assign({}, ...d.parts)
const seam = (id, kind, style, a, b, pieces) => {
  const ref = (s) => { const rev = s[0] === '~', k = s.replace('~', ''), i = k.indexOf('.'); return { piece: k.slice(0, i), edge: k.slice(i + 1), ...(rev ? { rev: true } : {}) } }
  const R = (x) => (Array.isArray(x) ? x.map(ref) : ref(x)), L = (x) => [R(x)].flat().reduce((t, r) => t + pieces.find((p) => p.id === r.piece).edges.find((e) => e.id === `${r.piece}.${r.edge}`).lengthMm, 0)
  return { id, kind, style, a: R(a), b: R(b), reverse: false, ease: L(a) - L(b) }
}
const shell = (item, label, pieces, seams, ops = []) => ({ version: 1, pieces, seams, ops, meta: { item, label } })
const ease = (id, ps, note) => ({ op: 'ease', pieces: ps, seams: [id], param: { note }, src: 'Simon 커프 플리트' })

function sleevePiece(id, sp, tip, hemL, hemR, bL, bR, frontLeft, hemNames) {
  let sg = segs(sp.paths.seam)
  if (!sg.some((s) => near(s.a, tip))) { // 윗점이 노드가 아니면 그 점이 있는 마디를 나눈다
    let bi = -1, bd = 1e9
    sg.forEach((s, i) => { if (!s.cp1) return; for (let k = 0; k <= 100; k++) { const [l] = k && k < 100 ? [splitPoint(s, k / 100)] : [s.a]; const d = Math.hypot(l.x - tip.x, l.y - tip.y); if (d < bd) { bd = d; bi = i } } })
    sg.splice(bi, 1, ...splitAt(sg[bi], tip))
    const q = sg[bi].b; tip = q
  }
  const [R, Lc] = frontLeft ? ['B', 'F'] : ['F', 'B'] // 오른쪽(+x)이 뒤
  return piece(id, 'sleeve', sg, [['side' + R, hemR, bR, true], ['cap' + R, bR, tip, true], ['cap' + Lc, tip, bL, false], ['side' + Lc, bL, hemL, false], [hemNames, hemL, hemR, false]])
}
function splitPoint(s, t) { const u = 1 - t; return { x: u ** 3 * s.a.x + 3 * u * u * t * s.cp1.x + 3 * u * t * t * s.cp2.x + t ** 3 * s.b.x, y: u ** 3 * s.a.y + 3 * u * u * t * s.cp1.y + 3 * u * t * t * s.cp2.y + t ** 3 * s.b.y } }

// 소매산 앞·뒤를 나누는 점은 FreeSewing에 없다(앞·뒤 합만 맞춤). topMode 'tip' = sleeveTip(가장 높은 점), 'centre' = x 0
export async function teaganIR(measurements, topMode = 'tip') {
  const { Teagan } = await import('@freesewing/teagan')
  const P = parts(new Teagan({ measurements, sa: 0, complete: false }).draft()), pieces = []
  for (const w of ['front', 'back']) {
    const q = P[`teagan.${w}`], c = q.points, nk = w === 'front' ? c.cfNeck : c.cbNeck
    let half = segs(q.paths.seam).filter((s) => !(Math.abs(s.a.x) < 0.01 && Math.abs(s.b.x) < 0.01)) // 골선 빼기: 밑단 → … → 중심 넥
    const full = [...half, ...mirror(half)], m = flip
    pieces.push(piece(w, 'body', full, [['hemR', c.cfHem, c.hem, true], ['sideR', c.hem, c.armhole, true], ['armholeR', c.armhole, c.shoulder, true], ['shoulderR', c.shoulder, c.neck, true], ['neckR', c.neck, nk, true],
      ['neckL', nk, m(c.neck)], ['shoulderL', m(c.neck), m(c.shoulder)], ['armholeL', m(c.shoulder), m(c.armhole)], ['sideL', m(c.armhole), m(c.hem)], ['hemL', m(c.hem), c.cfHem]]))
  }
  const sp = P['teagan.sleeve'], c = sp.points, frontLeft = c.frontNotch ? c.frontNotch.x < 0 : true
  const tip = topMode === 'tip' ? c.sleeveTip : { x: 0, y: c.sleeveTip.y }
  pieces.push(sleevePiece('sleeveR', sp, tip, c.hemLeft, c.hemRight, c.bicepsLeft, c.bicepsRight, frontLeft, 'cuff'))
  const S = (...a) => seam(...a, pieces)
  const seams = [S('side.R', 'join', 'plain', 'front.sideR', 'back.sideR'), S('shoulder.R', 'join', 'plain', 'front.shoulderR', 'back.shoulderR'), S('side.L', 'join', 'plain', 'front.sideL', 'back.sideL'), S('shoulder.L', 'join', 'plain', 'front.shoulderL', 'back.shoulderL'),
    S('armhole.R.front', 'attach', 'set-in', 'sleeveR.capF', 'front.armholeR'), S('armhole.R.back', 'attach', 'set-in', 'sleeveR.capB', 'back.armholeR'), S('sleeveSide.R', 'join', 'plain', 'sleeveR.sideF', 'sleeveR.sideB')]
  return { ir: shell('tshirt', 'FreeSewing Teagan', pieces, seams), note: { tip: !!c.sleeveTip, frontLeft, notches: !!c.frontNotch } }
}

export async function simonIR(measurements, topMode = 'tip', options = { backDarts: 'never', hemStyle: 'straight' }) {
  const { Simon } = await import('@freesewing/simon')
  const P = parts(new Simon({ measurements, options, sa: 0, complete: false }).draft()), pieces = [], m = flip
  const drop = (sg) => sg.filter((s) => !(Math.abs(s.a.x) < 0.01 && Math.abs(s.b.x) < 0.01))
  const fr = P['simon.frontRight'], f = fr.points // −x 쪽 조각: 거울로 +x
  const plus = mirror(segs(fr.paths.seam)), T = { hem: m(f.hem), ah: m(f.armhole), sh: m(f.shoulder), nk: m(f.s3CollarSplit), cf: m(f.cfNeck), pt: m(f.placketTopEdge), pb: m(f.placketBottomEdge) }
  pieces.push(piece('frontR', 'body', plus, [['placket', T.pb, T.pt], ['placketTop', T.pt, T.cf], ['neck', T.cf, T.nk], ['shoulder', T.nk, T.sh], ['armhole', T.sh, T.ah], ['side', T.ah, T.hem], ['hem', T.hem, T.pb]]))
  const bk = P['simon.back'], b = bk.points, split = segs(bk.paths.seam).find((s) => Math.abs(s.b.y - b.cbYoke.y) < 0.02 && s.cp1).b
  const half = drop(segs(bk.paths.seam))
  pieces.push(piece('back', 'body', [...half, ...mirror(half)], [['hemR', b.cbHem, b.hem, true], ['sideR', b.hem, b.armhole, true], ['armholeR', b.armhole, split, true], ['topR', split, b.cbYoke], ['topL', b.cbYoke, m(split)], ['armholeL', m(split), m(b.armhole)], ['sideL', m(b.armhole), m(b.hem)], ['hemL', m(b.hem), b.cbHem]]))
  const yk = P['simon.yoke'], ys = segs(yk.paths.seam), pt = (x, y) => ys.map((s) => s.a).find((p) => Math.abs(p.x - x) < 0.05 && Math.abs(p.y - y) < 0.05)
  const y0 = pt(split.x, split.y), ySh = ys.find((s) => near(s.a, y0)).b, yN = ys.find((s) => near(s.a, ySh)).b, yC = ys.find((s) => near(s.a, yN)).b
  pieces.push(piece('yoke', 'yoke', ys, [['bottomR', b.cbYoke, y0], ['armholeR', y0, ySh, true], ['shoulderR', ySh, yN, true], ['neckR', yN, yC, true], ['neckL', yC, m(yN)], ['shoulderL', m(yN), m(ySh)], ['armholeL', m(ySh), m(y0)], ['bottomL', m(y0), b.cbYoke]]))
  const sl = P['simon.sleeve'], c = sl.points, frontLeft = c.frontNotch ? c.frontNotch.x < 0 : true
  const bR = segs(sl.paths.seam)[0].b, sg0 = segs(sl.paths.seam), hemR = sg0[0].a, bL = { x: -bR.x, y: bR.y }, hemL = c.wristLeft
  pieces.push(sleevePiece('sleeveR', sl, topMode === 'tip' ? c.sleeveTip : { x: 0, y: c.sleeveTip.y }, hemL, hemR, bL, bR, frontLeft, 'hem'))
  const cs = P['simon.collarStand'], s = cs.points
  // 스탠드·넥라인은 CF~CF로 비교(여밈 연장은 덧단 폭에 따라 달라 뺀다)
  const st = segs(cs.paths.seam)
  pieces.push(piece('collarStand', 'band', st, [['neckR', s.bottomMid, s.rightBottomCf], ['extR', s.rightBottomCf, s.rightTopCf], ['topR', s.rightTopCf, s.topMid], ['topL', s.topMid, s.leftTopCf], ['extL', s.leftTopCf, s.leftBottomCf], ['neckL', s.leftBottomCf, s.bottomMid]]))
  const co = P['simon.collar'], k = co.points
  pieces.push(piece('collar', 'collar', segs(co.paths.seam), [['attachR', k.bottomMid, k.rightBottomEdge], ['pointR', k.rightBottomEdge, k.rightTopEdge], ['outer', k.rightTopEdge, k.leftTopEdge], ['pointL', k.leftTopEdge, k.leftBottomEdge], ['attachL', k.leftBottomEdge, k.bottomMid]]))
  const cu = P['simon.cuff'], u = cu.points
  pieces.push(piece('cuff', 'cuff', segs(cu.paths.seam), [['endA', u.leftAngleBottom, u.bottomLeft], ['attach', u.bottomLeft, u.bottomRight], ['endB', u.bottomRight, u.rightAngleBottom], ['outer', u.rightAngleBottom, u.leftAngleBottom]]))
  const S = (...a) => seam(...a, pieces)
  const seams = [S('shoulder.R', 'join', 'plain', 'frontR.shoulder', 'yoke.shoulderR'), S('side.R', 'join', 'plain', 'frontR.side', 'back.sideR'),
    S('armhole.R.front', 'attach', 'set-in', 'sleeveR.capF', 'frontR.armhole'), S('armhole.R.back', 'attach', 'set-in', 'sleeveR.capB', ['yoke.armholeR', 'back.armholeR']),
    S('sleeveSide.R', 'join', 'plain', 'sleeveR.sideF', 'sleeveR.sideB'), S('yoke.back.R', 'attach', 'plain', 'yoke.bottomR', 'back.topR'),
    S('cuff.R', 'attach', 'cuff', 'cuff.attach', 'sleeveR.hem'), S('neck', 'attach', 'band', ['collarStand.neckR', 'collarStand.neckL'], ['frontR.neck', 'yoke.neckR', 'yoke.neckR', 'frontR.neck']),
    S('collar', 'attach', 'collar', ['collar.attachR', 'collar.attachL'], ['collarStand.topR', 'collarStand.topL'])]
  return { ir: shell('shirt', 'FreeSewing Simon', pieces, seams, [ease('cuff.R', ['cuff', 'sleeveR'], '플리트')]), note: { tip: !!c.sleeveTip, frontLeft, notches: !!c.frontNotch } }
}
