// PC1 12/13 사진 카피: 사진에서 읽은 실루엣 치수(pom, mm) → 패턴. 크기만 바꾸지 않고 '선을 고쳐서' 따라간다.
// 길: 기존 선 고치기 그대로 — 핸들 하나 = 입력값 하나, 끈 거리 역산과 한계(V1 · 제작 불가 A · 몸 기준 B)는 엔진(engine/edit solveDrag = /api/drag)이 한다.
//   여기서 하는 일은 '어느 핸들을 얼마나 끌지' 정하는 것뿐이다(AI는 제안, 모양 · 판정은 제도 엔진과 검증기). 고친 선은 하나씩 이력에 남아 되돌릴 수 있다.
// 목표 정하기(분석-합성): 패턴을 펼친 실루엣(flat.js composeFlat)의 치수가 사진 치수와 같아지는 지점까지 그 핸들을 끈다 → 정의가 같은 것끼리 비교.
// 전송 무관: io = { state, handles, preview, drag, apply, undo } — 브라우저는 fetch(/api/*), Node 시험은 엔진 직접(engine/photo/io-node.mjs). 순수 모듈.
//   io가 던진 오류에 fatal이 있으면(전송 실패) 그 선만 실패로 적지 않고 전체를 멈춘다.
import { composeFlat } from './flat.js'

// 넥 너비는 12mm 넘게 다를 때만 고친다: 목옆점은 얕은 곡선 끝이라 합성 정답에서도 +3~10mm로 읽힌다(그 안의 차이는 측정 오차와 구분되지 않음)
/** 고치는 순서: 큰 틀(기장 · 가슴 · 어깨) → 옆선 → 소매 → 목. [사진 치수 이름, 핸들 id, 이름, 그대로 두는 차이(mm · °), 처음 추정 배율(점 이동 ÷ 치수 변화)] */
const PLAN = {
  tshirt: [
    ['length', 'length', '기장', 3, 1], ['chestHalf', 'chestSide', '가슴단면', 3, 0.5], ['shoulder', 'shoulderTip', '어깨너비', 4, 0.5], ['shoulderSlopeDeg', 'shoulderSlope', '어깨 경사', 1.2, 3],
    ['armholeDepth', 'underarm', '진동 깊이', 4, 1], ['hemHalf', 'hemSide', '밑단단면', 3, 0.5], ['waistHalf', 'waistSide', '허리단면(옆선)', 4, 0.5], ['hemCurve', 'hemCurve', '밑단 곡선', 6, -1],
    ['sleeveLength', 'sleeveLength', '소매길이', 3, 1], ['bicepsHalf', '@bicepsHalfCm', '소매통단면', 4, 0.1], ['sleeveOpeningHalf', 'sleeveOpening', '소매단단면', 3, 1],
    ['neckWidth', 'neckSide', '넥 너비', 12, 0.5], ['frontNeckDepth', 'frontNeck', '앞목 깊이', 4, 1], ['backNeckDrop', 'backNeck', '뒷목 깊이', 4, 1],
  ],
  shirt: [
    ['length', 'length', '기장', 3, 1], ['chestHalf', 'chestSide', '가슴단면', 3, 0.5], ['shoulder', 'shoulderTip', '어깨너비', 4, 0.5], ['shoulderSlopeDeg', '@shoulderSlopeDeg', '어깨 경사', 1.2, 1],
    ['armholeDepth', 'underarm', '진동 깊이', 4, 1], ['waistHalf', 'waistSide', '허리단면(옆선)', 4, 0.5], ['hemHalf', 'hemSide', '밑단단면', 3, 0.5],
    ['sleeveLength', 'sleeveLength', '소매길이', 4, 1], ['cbToCuff', 'sleeveLength', '소매길이(뒷중심 → 소매 끝)', 5, 1], ['bicepsHalf', '@bicepsHalfCm', '소매통단면', 4, 0.1],
    ['cuffHeight', '@cuffHeightCm', '커프 높이', 5, 0.1], ['collarPoint', '@collarPointCm', '깃 끝 길이', 6, 0.1], // PC3: 사진에서 읽은 셔츠 디테일(추정). 엔진 입력 범위 안일 때만
  ],
}
const RANGE_MM = { cuffHeight: [40, 90], collarPoint: [35, 110] }
export const POM_NAMES = { length: '총장', chestHalf: '가슴단면', shoulder: '어깨너비', shoulderSlopeDeg: '어깨 경사', shoulderDrop: '어깨 낙차', armholeDepth: '진동 깊이', hemHalf: '밑단단면', waistHalf: '허리단면', waistPos: '허리 위치', hemCurve: '밑단 곡선',
  sleeveLength: '소매길이', cbToCuff: '뒷중심 → 소매 끝', bicepsHalf: '소매통(펼친 폭)', sleeveOpeningHalf: '소매단단면', neckWidth: '넥 너비', frontNeckDepth: '앞목 깊이', backNeckDrop: '뒷목 깊이(끝)', cuffHeight: '커프 높이', collarPoint: '깃 끝 길이' }
const isDeg = (k) => /Deg$/.test(k)
const r1 = (v) => Math.round(v * 10) / 10

/** 두 사진(앞 · 뒤)의 치수를 하나로: 둘 다 있으면 평균, 앞목은 앞 사진만, 뒷목은 뒤 사진 우선. flags는 더 나쁜 쪽, spread = 앞뒤 차 */
export function mergePom(front, back) {
  if (!back) return { pom: { ...front.pom }, flags: { ...front.flags }, spread: {}, unc: { ...(front.unc || {}) } }
  const pom = {}, flags = {}, spread = {}, rank = { worn: 3, ref: 2.5, low: 2, est: 1.5, mid: 1 }
  for (const k of new Set([...Object.keys(front.pom), ...Object.keys(back.pom)])) {
    const a = front.pom[k], b = back.pom[k]
    if (k === 'frontNeckDepth') { pom[k] = a; if (front.flags[k]) flags[k] = front.flags[k]; continue }
    if (k === 'backNeckDrop') { const useB = b != null && back.flags[k] !== 'low'; pom[k] = useB ? b : a; const f = useB ? back.flags[k] : front.flags[k]; if (f) flags[k] = f; continue }
    if (a != null && b != null) { pom[k] = (a + b) / 2; spread[k] = Math.abs(a - b); const f = (rank[front.flags[k]] || 0) >= (rank[back.flags[k]] || 0) ? front.flags[k] : back.flags[k]; if (f) flags[k] = f }
    else { pom[k] = a ?? b; const f = a != null ? front.flags[k] : back.flags[k]; if (f) flags[k] = f }
  }
  const unc = {}; for (const k of Object.keys(pom)) { const u = front.unc?.[k], v = back.unc?.[k]; if (u != null || v != null) unc[k] = u != null && v != null ? Math.max(u, v) / Math.SQRT2 : u ?? v } // P1 12/14: 앞뒤 평균이면 불확실도는 큰 쪽 ÷ √2
  return { pom, flags, spread, unc }
}

// PC1b: 화면에 검사 id(X3.armholeStep.front) 대신 읽을 수 있는 이름을 보인다
const CHECK_KO = [[/^X3\.armholeStep/, '진동 곡선 단차'], [/^X1\./, '솔기 길이 맞춤'], [/^V1\./, '제도 가능'], [/^A\d*\./, '제작 가능'], [/^B\d*\./, '몸 여유']]
const checkNames = (ids) => [...new Set(ids.map((id) => (CHECK_KO.find(([re]) => re.test(id)) || [0, id])[1]))].join(' · ')
const failIds = (g) => new Set((g.verification?.groups || []).flatMap((gr) => gr.checks.filter((c) => c.status === 'fail').map((c) => c.id)))

/**
 * 지금 패턴(io.state())에서 시작해 사진 치수를 따라 선을 고친다. 기준 패턴 만들기(/api/create)는 부르는 쪽이 먼저 한다.
 * @param q { item, pom:{mm}, flags?:{키:'low'|'mid'|'worn'}, side?:[[t, 반폭mm, 목옆점부터 mm]], hemCurveMm?, pose?:'sleevesDown', hemRoundApplied?, confirmed?:[키], onStep?(step, i, n) }
 * @returns { ok, steps[], rows[], notes[], flat, verify, edits, stopped }
 */
export async function photoCopy(io, q) {
  const item = q.item === 'shirt' ? 'shirt' : 'tshirt'
  const pomOf = (g) => { const p = composeFlat(g).pom
    if (item === 'shirt' && q.pom.cbToCuff != null && q.pom.cbCuffAngleDeg != null) { // 사진과 같은 방향으로 소매를 놓았을 때의 뒷중심 → 소매단 위 거리
      let lo = -20, hi = 89, c = null
      for (let it = 0; it < 14; it++) { const th = (lo + hi) / 2; c = composeFlat(g, { sleeveAngleDeg: th }).landmarks.cuffTopR; if ((Math.atan2(c[1], c[0]) * 180) / Math.PI < q.pom.cbCuffAngleDeg) lo = th; else hi = th }
      p.cbToCuff = Math.hypot(c[0], c[1]) }
    if (item === 'shirt') { if (g.measured?.cuffHeight != null) p.cuffHeight = g.measured.cuffHeight; if (g.measured?.collarPoint != null) p.collarPoint = g.measured.collarPoint }
    return p }
  const flags = { ...(q.flags || {}) }
  for (const k of q.confirmed || []) delete flags[k]
  const photo = { ...q.pom }, notes = [], steps = []
  if (item === 'tshirt' && q.hemCurveMm != null && q.hemCurveMm >= 12) photo.hemCurve = q.hemCurveMm // 티 둥근 밑단: 옆 끝이 가운데보다 1.2cm 넘게 올라가 있을 때만 따라간다(그보다 작으면 놓인 모양 · 측정 오차와 구분되지 않음)
  let st = await io.state()
  if (!st?.garment) return { ok: false, ask: '기준 패턴이 없습니다.' }
  let g = st.garment
  const before = pomOf(g), fails0 = failIds(g)
  // 굳힌 입력(지금 그려진 값을 전부 명시값으로): 길이 핸들 미리보기 응답에서 얻는다(서버의 freeze와 같은 값)
  const frozen = async () => { const r = await io.drag({ id: 'length', dyMm: 10 }); if (!r?.input || !r.param) throw new Error(r?.ask || '입력을 읽지 못함'); return { ...r.input, [r.param.key]: r.param.from } }
  if (item === 'tshirt') {
    if (photo.waistHalf != null && photo.waistPos != null) {
      const t = (photo.waistPos - photo.armholeDepth) / Math.max(1, photo.length - photo.armholeDepth), straight = photo.chestHalf + t * (photo.hemHalf - photo.chestHalf)
      if (Math.abs(photo.waistHalf - straight) >= 10) notes.push({ id: 'waist', text: `옆선이 직선에서 ${r1(Math.abs(photo.waistHalf - straight) / 10)}cm ${photo.waistHalf < straight ? '들어가' : '나와'} 있어 허리 점을 넣었습니다.` })
      else { delete photo.waistHalf; delete photo.waistPos }
    }
  } else if (q.side?.length && photo.waistHalf == null && before.waistPos != null) { // 셔츠: 허리 입력이 늘 있다 → 사진 옆선에서 패턴 허리 높이의 폭을 읽어 맞춘다
    const yW = before.waistPos, s = q.side; let w = null
    for (let i = 1; i < s.length; i++) if ((s[i - 1][2] - yW) * (s[i][2] - yW) <= 0) { const u = (yW - s[i - 1][2]) / ((s[i][2] - s[i - 1][2]) || 1); w = 2 * (s[i - 1][1] + u * (s[i][1] - s[i - 1][1])) }
    if (w != null) { photo.waistHalf = w; if (flags.hemHalf === 'worn') flags.waistHalf = 'worn'; else if (flags.hemHalf === 'low' || flags.chestHalf === 'low') flags.waistHalf = 'low' } // P1 12/14: 옆선 양 끝(겨드랑이 · 밑단 끝)을 믿지 못하면 옆선에서 읽은 허리 폭도 자동 반영하지 않는다 // PC2: 입힌 사진이면 옆선에서 읽은 허리 폭도 반둘레가 아니다
  }
  // PC2: 소매를 몸판 옆으로 내려 놓은 사진(pose 'sleevesDown')은 겨드랑이가 소매에 가려 가슴 · 진동 · 어깨가 low로 온다 → 아래 '건너뜀' 길 그대로.
  //   PC3: 소매 · 몸판 경계(접힘 그림자 · 솔기 · 무늬 방향)를 찾은 사진은 그 치수가 'est'(추정)로 온다 → 반영하되 표에 '추정'으로 적는다. 못 찾으면 지금처럼 low
  //   소매 아래로 보이는 옆선을 위로 이어 가슴을 추정하는 길은 시험에서 버렸다(허리가 들어간 셔츠 합성에서 −6.7cm: 보이는 구간이 허리 · 엉덩이뿐이라 가슴을 알 수 없다)
  const hidden = q.pose === 'sleevesDown' ? new Set(['chestHalf', 'armholeDepth', 'shoulder', 'shoulderSlopeDeg', 'sleeveLength', 'bicepsHalf']) : new Set()
  const plan = PLAN[item]
  let retry = null // 다시 하는 중인 단계(검증기 때문에 멈췄던 선)
  const runStep = async ([key, hid, name, tol, gain0], i) => {

    const want = photo[key], unit = isDeg(key) ? '°' : 'mm'
    const push = (s) => { steps.push(s); if (!retry || s.status === 'applied') q.onStep?.(retry ? { ...s, name: `${s.name}(이어서)` } : s, i, plan.length) }
    if (key === 'cbToCuff' && (flags.sleeveLength !== 'low' || want == null)) return // 어깨끝이 또렷하면 소매길이를 직접 맞춘다
    if (want == null) { if (key !== 'waistHalf' && key !== 'hemCurve') push({ key, name, status: 'none', text: '사진에서 읽지 못함' }); return }
    if (flags[key] === 'worn') { push({ key, name, status: 'skip', wantMm: r1(want), text: key === 'shoulderSlopeDeg' ? '입힌 사진의 어깨 경사는 몸의 경사라 반영하지 않음' : '입힌 사진의 폭은 반둘레가 아니라 반영하지 않음' }); return }
    if (RANGE_MM[key] && (want < RANGE_MM[key][0] || want > RANGE_MM[key][1])) { push({ key, name, status: 'skip', wantMm: r1(want), text: `엔진이 그릴 수 있는 범위(${RANGE_MM[key][0] / 10}~${RANGE_MM[key][1] / 10}cm) 밖이라 참고만` }); return }
    if (flags[key] === 'ref') { push({ key, name, status: 'skip', wantMm: r1(want), text: '입힌 사진의 깃은 목을 감싸 서 있어 길이가 다르게 보여 참고만' }); return }
    if (flags[key] === 'low') { push({ key, name, status: 'skip', wantMm: r1(want), text: hidden.has(key) ? '소매에 가려 보이지 않음(점을 직접 맞추면 반영)' : '자동으로 찾지 못한 자리(점을 직접 맞추면 반영)' }); return }
    try {
      if (item === 'tshirt' && (key === 'waistHalf' || key === 'shoulderSlopeDeg' || key === 'hemCurve')) { // 선택 입력(허리 점 · 어깨 경사) 넣기: 모양은 지금 그대로 두고 입력만 생긴다 → 그다음 그 핸들을 끈다
        const fz = await frozen(), m = g.measured, add = {}
        if (key === 'waistHalf' && fz.waistHalfCm == null) { const lo = m.armholeDepth + 45, hi = m.length - 45, pos = Math.max(lo, Math.min(hi, photo.waistPos)), t = (pos - m.armholeDepth) / (m.length - m.armholeDepth); add.waistPosCm = +(pos / 10).toFixed(1); add.waistHalfCm = +((m.chestHalf + t * (m.hemHalf - m.chestHalf)) / 10).toFixed(1) }
        if (key === 'shoulderSlopeDeg' && fz.shoulderSlopeDeg == null) add.shoulderSlopeDeg = g.derived.shoulderSlopeDeg
        if (key === 'hemCurve' && fz.hemCurveCm == null) add.hemCurveCm = 1
        if (Object.keys(add).length) { const a = await io.apply({ ...fz, ...add }, key === 'waistHalf' ? '사진 카피: 허리 점 넣기' : key === 'hemCurve' ? '사진 카피: 둥근 밑단 넣기' : '사진 카피: 어깨 경사 입력'); if (!a.ok) throw new Error(a.ask || (a.errors || []).join(' / ')); st = await io.state(); g = st.garment }
      }
      let cur = pomOf(g)[key]; const from = cur
      if (Math.abs(want - cur) < tol) { push({ key, name, status: 'same', wantMm: r1(want), gotMm: r1(cur), unit, text: '이미 같음' }); return }
      const done = isDeg(key) ? 0.15 : 0.6
      let stopped = null, label = null, moved = false, ask = null
      if (hid[0] === '@') {
        // 핸들이 없는 입력(소매통 · 셔츠 어깨 경사): 입력값을 직접 바꾸고(기존 '직접 조정' 길), 검증기에 새 실패가 생기면 되돌린다
        const param = hid.slice(1), fz = await frozen(), p0 = fz[param]
        if (p0 == null && RANGE_MM[key]) fz[param] = +(cur / 10).toFixed(2)
        const p0b = fz[param]; if (p0b == null) throw new Error(`${param} 입력이 없음`)
        let p = p0b, f = cur, pPrev = p0b, fPrev = cur, gN = null
        for (let it = 0; it < 4 && Math.abs(want - f) >= done; it++) {
          const pn = it === 0 ? p + (want - f) * gain0 : p + (want - f) * ((p - pPrev) / ((f - fPrev) || 1e-9))
          let gp; try { gp = await io.preview({ ...fz, [param]: +pn.toFixed(2) }) } catch (e) { ask = e.message; break }
          pPrev = p; fPrev = f; p = +pn.toFixed(2); f = pomOf(gp)[key]; gN = gp
          if (Math.abs(f - fPrev) < 1e-4) { ask = '이 값을 바꿔도 그 치수가 바뀌지 않음'; break }
        }
        if (gN && Math.abs(p - p0b) > 1e-9 && RANGE_MM[key]) {
          // PC3 셔츠 디테일(깃 끝 · 커프): 검증기에 새 실패가 생기면 절반 · 반의반만 가 보고, 그래도 안 되면 고치지 않는다(이력에 되돌린 줄을 남기지 않는다)
          ask = null
          for (let k = 0; k < 3 && !moved; k++) { const pt = +(p0b + (p - p0b) / 2 ** k).toFixed(2); if (Math.abs(pt - p0b) < 0.05) break
            const lab = `${name} ${pt - p0b > 0 ? '+' : '−'}${Math.abs(pt - p0b).toFixed(1)}cm`, a = await io.apply({ ...fz, [param]: pt }, lab)
            if (!a.ok) { ask = a.ask || (a.errors || []).join(' / '); continue }
            st = await io.state(); const nf = [...failIds(st.garment)].filter((x) => !fails0.has(x) && !/^P4\.|^X2\./.test(x))
            if (nf.length) { await io.undo(); st = await io.state(); continue }
            moved = true; label = lab; if (k > 0) stopped = { kind: 'verify', reason: '검증기에 새 실패가 생기지 않는 데까지만 고쳤어요' } }
          g = st.garment; cur = pomOf(g)[key]
          if (!moved) { push({ key, name, status: 'skip', wantMm: r1(want), gotMm: r1(cur), unit, text: key === 'collarPoint' ? '깃 높이 · 각도를 같이 바꿔야 하는 길이라 참고만(작업실에서 직접)' : '지금 패턴에서는 이 값으로 그려지지 않아 참고만' }); return }
        } else if (gN && Math.abs(p - p0b) > 1e-9) {
          const lab = `${name} ${p - p0b > 0 ? '+' : '−'}${Math.abs(p - p0b).toFixed(1)}${isDeg(key) ? '°' : 'cm'}`
          const a = await io.apply({ ...fz, [param]: p }, lab)
          if (!a.ok) ask = a.ask || (a.errors || []).join(' / ')
          else {
            st = await io.state(); const nf = [...failIds(st.garment)].filter((x) => !fails0.has(x) && !/^P4\.|^X2\./.test(x))
            if (nf.length) { await io.undo(); st = await io.state(); stopped = { kind: 'verify', check: nf[0], reason: `이 값을 사진만큼 바꾸면 검증 항목(${checkNames(nf)})이 새로 실패해 되돌렸어요` } } else { moved = true; label = lab }
            g = st.garment; cur = pomOf(g)[key]
          }
        }
      } else {
        const hs = await io.handles(), h = hs.find((x) => x.id === hid)
        if (!h) { push({ key, name, status: 'none', wantMm: r1(want), text: '이 패턴에는 그 선의 핸들이 없음' }); return }
        const ax = h.axis === 'x' ? 'dxMm' : 'dyMm'
        // 미리보기(상태 불변)로 끈 거리 ↔ 치수 변화를 재고(할선), 맞는 거리로 한 번만 확정한다
        let d = (want - cur) * gain0, r = null, f = cur, best = null
        for (let it = 0; it < 3; it++) {
          r = await io.drag({ id: hid, [ax]: d })
          if (!r.ok) { ask = r.ask; stopped = r.stopped || stopped; break }
          const gp = await io.preview(r.input); f = pomOf(gp)[key]
          best = { r, f, d, gp }
          if (r.stopped || Math.abs(want - f) < done || Math.abs(f - cur) < 1e-4) break
          d = d * ((want - cur) / (f - cur))
        }
        // 확정 → 검증기 재판정. 끌기 한계(V1 · A · B)에 없는 검사(예: 진동 단차 X3)가 새로 실패하면 되돌리고 절반 · 반의반 거리로 다시 해 본다
        const before = failIds(g), newFails = (gg) => [...failIds(gg)].filter((x) => !before.has(x) && !/^P4\.|^X2\./.test(x))
        const why = (nf) => ({ kind: 'verify', check: nf[0], reason: `이 선을 사진만큼 옮기면 검증 항목(${checkNames(nf)})이 새로 실패해 되돌렸어요` })
        for (let k = 0; best && k < 3; k++) {
          if (k > 0) { const r2 = await io.drag({ id: hid, [ax]: best.d * 0.5 }); if (!r2.ok) break; best = { r: r2, d: best.d * 0.5, gp: await io.preview(r2.input) } }
          // 미리보기에 검증 결과가 있으면 확정 전에 본다(이력에 되돌린 줄을 남기지 않는다). 없으면 확정 뒤에 보고 되돌린다
          if (best.gp?.verification) { const nf = newFails(best.gp); if (nf.length) { moved = false; stopped = why(nf); continue } }
          const a = await io.apply(best.r.input, best.r.label)
          if (!a.ok) { ask = a.ask || (a.errors || []).join(' / '); break }
          st = await io.state()
          if (!best.gp?.verification) { const nf = newFails(st.garment); if (nf.length) { await io.undo(); st = await io.state(); g = st.garment; moved = false; stopped = why(nf); continue } }
          g = st.garment; cur = pomOf(g)[key]; moved = true; label = best.r.label; if (best.r.stopped) stopped = best.r.stopped
          break
        }
        if (moved && stopped?.kind === 'verify') stopped.reason = '검증기에 새 실패가 생기지 않는 데까지만 고쳤어요'
      }
      push({ key, name, handle: hid, status: stopped ? 'stopped' : moved ? 'applied' : 'failed', fromMm: r1(from), wantMm: r1(want), gotMm: r1(cur), diffMm: r1(cur - want), unit, label,
        ...(stopped ? { stopped: { kind: stopped.kind, check: stopped.check, reason: stopped.reason } } : {}), ...(ask && !moved ? { text: ask } : {}) })
    } catch (e) { if (e?.fatal) throw e; push({ key, name, status: 'failed', wantMm: r1(want), unit, text: `계산되지 않음(${e.message})` }) } // P 12/15: 전송 실패(서버 재시작 · 연결 끊김)는 선 하나의 실패가 아니라 전체를 멈춘다(뒤 선들이 줄줄이 '계산되지 않음'이 되지 않게)
  }
  for (let i = 0; i < plan.length; i++) await runStep(plan[i], i + 1)
  // 다른 선이 따라온 뒤에는 통과할 수 있다(예: 가슴만 먼저 넓히면 진동 단차가 생기지만 어깨 · 진동을 고친 뒤에는 괜찮다) → 검증기 때문에 멈춘 선만 두 번까지 다시 한다
  for (let pass = 0; pass < 2; pass++) {
    const again = steps.filter((s) => s.status === 'stopped' && s.stopped?.kind === 'verify'); if (!again.length) break
    let progress = false
    for (const prev of again) {
      const e = plan.find((x) => x[0] === prev.key), at = steps.indexOf(prev); steps.splice(at, 1); retry = prev
      await runStep(e, plan.indexOf(e) + 1); retry = null
      const now = steps.at(-1) === prev ? null : steps.pop()
      let merged = prev
      if (now && now.key === prev.key) {
        if (now.status === 'applied' || now.status === 'stopped') { merged = { ...now, fromMm: prev.fromMm, label: [prev.label, now.label].filter(Boolean).join(' → ') }; progress = progress || now.status === 'applied' || Math.abs((now.gotMm ?? 0) - (prev.gotMm ?? 0)) > 0.5 }
        else if (now.status === 'same') { merged = { ...prev, status: 'applied', gotMm: now.gotMm, diffMm: r1(now.gotMm - prev.wantMm) }; delete merged.stopped; progress = true }
      }
      steps.splice(at, 0, merged)
    }
    if (!progress) break
  }
  // 밑단 곡선: 읽은 값과 반영 여부를 그대로 적는다(조각 나누기 · 곡선 밑단 입력은 다음 단계)
    if (item === 'shirt' && q.hemRoundApplied) notes.push({ id: 'hem', text: `밑단이 가운데가 ${r1(Math.abs(q.hemCurveMm || 0) / 10)}cm 내려온 둥근 밑단이라 라운드 밑단으로 반영했어요(곡선 깊이는 엔진 기본값이라 사진과 다를 수 있어요).` })
  else if (q.hemCurveMm != null && Math.abs(q.hemCurveMm) >= 12 && (item === 'shirt' || q.hemCurveMm < 0)) notes.push({ id: 'hem', missing: true, text: `밑단이 가운데가 ${r1(Math.abs(q.hemCurveMm) / 10)}cm ${q.hemCurveMm > 0 ? '내려온' : '올라간'} 곡선입니다. ${item === 'shirt' ? '셔츠는 작업실 옵션에서 라운드 밑단을 고를 수 있어요(깊이는 엔진 기본).' : '가운데가 올라간 밑단은 티셔츠 엔진에 입력이 없어 직선 밑단으로 두었습니다.'}` })
  st = await io.state(); g = st.garment
  const after = pomOf(g), flat = composeFlat(g, { sleeveAngleDeg: q.pom.sleeveAngleDeg ?? undefined }) // 겹쳐 보는 윤곽은 사진의 소매 각도로 놓는다(치수 정의는 같다)
  const rows = Object.keys(POM_NAMES).filter((k) => (photo[k] ?? q.pom[k]) != null && (k !== 'cbToCuff' || steps.some((x) => x.key === 'cbToCuff'))).map((k) => {
    const s = steps.find((x) => x.key === k), ph = photo[k] ?? q.pom[k], res = after[k] ?? (k === 'shoulderDrop' ? flat.landmarks.shR[1] : null)
    return { key: k, name: POM_NAMES[k], unit: isDeg(k) ? '°' : 'mm', photo: r1(ph), before: before[k] != null ? r1(before[k]) : null, result: res != null ? r1(res) : null, diff: res != null ? r1(res - ph) : null,
      flag: flags[k] || null, status: s?.status || 'info', reason: s?.stopped?.reason || s?.text || null }
  })
  const sum = g.verification?.summary || null
  const fails = (g.verification?.groups || []).flatMap((gr) => gr.checks.filter((c) => c.status === 'fail').map((c) => ({ id: c.id, name: c.name, meaning: c.meaning || null, isNew: !fails0.has(c.id) })))
  const edits = steps.filter((s) => s.status === 'applied' || s.status === 'stopped').length
  return { ok: true, item, input: st.input, steps, rows, notes, verify: { summary: sum, fails }, edits, stopped: steps.filter((s) => s.status === 'stopped').length,
    flat: { outline: flat.outline, neckFront: flat.neckFront, landmarks: flat.landmarks, sleeveAngleDeg: flat.sleeveAngleDeg } }
}
