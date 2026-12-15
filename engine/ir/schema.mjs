// SimGarment v1 — 공통 옷 표현(Sim IR) 정의와 검증. docs/master-engine-1201.md 2절이 사양.
// 12/1 새벽 1단계: 형식·컴파일러·린트만 만든다. 엔진(sim/*)은 아직 이 파일을 읽지 않는다.
// 순수 JS(Node·브라우저 공용).
//
// SimGarment v1 {
//   version: 1,
//   pieces: [{
//     id, outline,            // 2D mm, 시접 제외 완성선. 노드 [{x,y,cp1?,cp2?}] (cp = 3차 베지에 제어점, 직전 노드 → 이 노드)
//     edges,                  // [{id, from, to, kind, rev, lengthMm}] 노드 번호 구간. 솔기가 가리키는 변 (id = 'piece.edge')
//     role,                   // 렌더·원단 기본값용. 엔진 분기 금지
//     material: { fabric, fused? },
//     layers,                 // 겹 수(질량·굽힘 배수)
//     layer,                  // 겹 순서 정수(selfcollide)
//     h?, folds?, anchor?,    // 메쉬 간격 / 접힘 / 뿌리 조각만 몸 기준점
//     zones?,                 // 구간 굽힘 배수(옛 simZones)
//     legacyPlacement?        // 옛 placement(region·wrap·cuffOf·foldDown). ③ 범용 배치가 솔기 그래프로 대체하면 삭제
//   }],
//   seams: [{ id, a, b, kind:'join'|'attach'|'fold', style, reverse?, foldDeg?, ease? }],
//        // a·b = 변 참조 {piece, edge, rev?} 하나, 또는 이어 붙인 변 목록 [{piece, edge, rev?}, ...] (넥라인처럼 여러 변이 한 솔기)
//        // style = 옛 엔진 솔기 종류(plain·set-in·band·cuff·collar·pleat). ease = a 길이 − b 길이(mm)
//   tacks?: [{ id, piece, pts:[[[x,y],[x,y]], …], restMm?, src }],  // restMm = 두 겹 사이 남길 거리  // 고정점(12/1 커프 단추): 같은 조각 안 두 점(위 겹, 아래 겹)을 잇는 짝. 패턴 좌표 mm
//        // seams piecewise?: true = a·b 변 목록의 k번째끼리 짝(구간마다 이즈를 따로, 예: 커프 턱)
//   ops: [{ op, pieces, edges?, seams?, param?, src, step? }],
//   meta: { item, label, ... }
// }

export const IR_VERSION = 1
export const OPS = ['fuse', 'sew', 'turn', 'press', 'topstitch', 'stretch', 'ease']
// 12/2 부품 통합 B: 'surface'(몸판 안쪽 경로에 박는 솔기, 패치 포켓·라벨·플랩) · 'inseam'(옆솔기에 물려 박는 라벨). 엔진은 12/8 전에 시뮬하지 않는다 — engine/parts/merge.mjs irSimOnly가 걷어낸 IR을 시뮬에 넘긴다
export const SEAM_KINDS = ['join', 'attach', 'fold', 'surface', 'inseam']
export const SURFACE_KINDS = ['surface', 'inseam']
export const ROLES = ['body', 'yoke', 'sleeve', 'band', 'collar', 'cuff', 'placket', 'part'] // 'part' = 부품 조각(포켓·플랩·라벨, engine/parts/merge.mjs)
export const EASE_TOL_MM = 0.05 // |(a 길이 − b 길이) − ease| 허용(반올림 오차)

const isNum = (v) => typeof v === 'number' && Number.isFinite(v)
const isStr = (v) => typeof v === 'string' && v.length > 0

/** 솔기 한쪽 → 변 참조 배열 */
export const sideRefs = (s) => (Array.isArray(s) ? s : [s])
export const edgeKey = (r) => `${r.piece}.${r.edge}`

/**
 * @returns {string[]} 오류 목록(비어 있으면 통과)
 */
export function validateIR(ir) {
  const err = []
  const E = (m) => err.push(m)
  if (!ir || typeof ir !== 'object') return ['IR이 객체가 아님']
  if (ir.meta?.compileError) E(ir.meta.compileError)
  if (ir.version !== IR_VERSION) E(`version ${ir.version} ≠ ${IR_VERSION}`)
  for (const k of ['pieces', 'seams', 'ops']) if (!Array.isArray(ir[k])) E(`${k}가 배열이 아님`)
  if (!ir.meta || !isStr(ir.meta.item) || !isStr(ir.meta.label)) E('meta.item·meta.label 필요')
  if (err.length) return err

  // ---- 조각 ----
  const pieceById = new Map(), edgeLen = new Map(), foldSeams = []
  for (const p of ir.pieces) {
    const w = `조각 ${p?.id}`
    if (!isStr(p.id)) { E('조각 id 없음'); continue }
    if (pieceById.has(p.id)) E(`${w}: id 중복`)
    pieceById.set(p.id, p)
    if (!Array.isArray(p.outline) || p.outline.length < 3) E(`${w}: outline(노드 3개 이상) 필요`)
    else {
      p.outline.forEach((n, i) => {
        if (!isNum(n.x) || !isNum(n.y)) E(`${w}: outline[${i}] x·y가 숫자 아님`)
        if ((n.cp1 || n.cp2) && !(n.cp1 && n.cp2 && isNum(n.cp1.x) && isNum(n.cp1.y) && isNum(n.cp2.x) && isNum(n.cp2.y))) E(`${w}: outline[${i}] cp1·cp2 불완전`)
      })
    }
    if (!ROLES.includes(p.role)) E(`${w}: role '${p.role}' 모름`)
    if (!p.material || !isStr(p.material.fabric)) E(`${w}: material.fabric 필요`)
    else if (p.material.fused !== undefined && typeof p.material.fused !== 'boolean') E(`${w}: material.fused는 boolean`)
    if (!Number.isInteger(p.layers) || p.layers < 1) E(`${w}: layers는 1 이상 정수`)
    if (!Number.isInteger(p.layer) || p.layer < 0) E(`${w}: layer는 0 이상 정수`)
    if (p.h !== undefined && !(isNum(p.h) && p.h > 0)) E(`${w}: h는 양수`)
    if (p.folds !== undefined) {
      if (!Array.isArray(p.folds)) E(`${w}: folds는 배열`)
      else p.folds.forEach((f, i) => {
        if (!f.line && !f.seam) E(`${w}: folds[${i}] line 또는 seam 필요`)
        if (!('angleDeg' in f) || !(f.angleDeg === null || isNum(f.angleDeg))) E(`${w}: folds[${i}] angleDeg(숫자 또는 null) 필요`)
        if (f.angleDeg === null && !isStr(f.src)) E(`${w}: folds[${i}] angleDeg가 null이면 src 필요`)
        if (f.seam) foldSeams.push([`${w}: folds[${i}]`, f.seam])
      })
    }
    if (p.anchor !== undefined && !isStr(p.anchor?.landmark)) E(`${w}: anchor.landmark 필요`)
    if (!Array.isArray(p.edges) || !p.edges.length) E(`${w}: edges 필요`)
    else {
      const seen = new Set()
      for (const e of p.edges) {
        if (!isStr(e.id) || !e.id.startsWith(p.id + '.')) E(`${w}: 변 id '${e.id}'는 '${p.id}.'로 시작해야 함`)
        if (seen.has(e.id)) E(`${w}: 변 id '${e.id}' 중복`)
        seen.add(e.id)
        if (!isNum(e.lengthMm) || e.lengthMm <= 0) E(`${w}: 변 ${e.id} lengthMm 필요`)
        for (const k of ['from', 'to']) if (!Number.isInteger(e[k]) || e[k] < 0 || e[k] >= (p.outline?.length ?? 0)) E(`${w}: 변 ${e.id} ${k} 노드 범위 밖`)
        edgeLen.set(e.id, e.lengthMm)
      }
    }
  }

  // ---- 솔기 ----
  const seamIds = new Set()
  const refOk = (r, w) => {
    if (!r || !isStr(r.piece) || !isStr(r.edge)) { E(`${w}: 변 참조 {piece, edge} 필요`); return null }
    if (!pieceById.has(r.piece)) { E(`${w}: 조각 '${r.piece}' 없음`); return null }
    const k = edgeKey(r)
    if (!edgeLen.has(k)) { E(`${w}: 변 '${k}' 없음`); return null }
    return edgeLen.get(k)
  }
  for (const s of ir.seams) {
    const w = `솔기 ${s?.id}`
    if (!isStr(s.id)) { E('솔기 id 없음'); continue }
    if (seamIds.has(s.id)) E(`${w}: id 중복`)
    seamIds.add(s.id)
    if (!SEAM_KINDS.includes(s.kind)) E(`${w}: kind '${s.kind}' 모름`)
    if (SURFACE_KINDS.includes(s.kind)) { // 부품 부착 솔기: 짝 변 길이 차 검사 없음. host(IR 조각) 필요, a = 부품 조각 변(선택)
      if (!pieceById.has(s.host)) E(`${w}: host 조각 '${s.host}' 없음`)
      if (s.kind === 'surface' && s.path !== undefined && !(Array.isArray(s.path) && s.path.length >= 2)) E(`${w}: surface 솔기 path는 점 2개 이상`)
      if (s.a !== undefined) sideRefs(s.a).forEach((r) => refOk(r, w))
      continue
    }
    if (s.kind === 'fold' && !isNum(s.foldDeg)) E(`${w}: fold 솔기는 foldDeg 필요`)
    if (s.ease !== undefined && !isNum(s.ease)) E(`${w}: ease는 숫자`)
    const sum = (side) => sideRefs(side).reduce((t, r) => { const L = refOk(r, w); return L == null || t == null ? null : t + L }, 0)
    const la = sum(s.a), lb = sum(s.b)
    if (la != null && lb != null) {
      const diff = la - lb, ease = s.ease ?? 0
      if (Math.abs(diff - ease) > EASE_TOL_MM) E(`${w}: 길이 차 ${diff.toFixed(2)}mm ≠ ease ${ease}mm (a ${la.toFixed(2)} / b ${lb.toFixed(2)})`)
    }
  }

  for (const [w, id] of foldSeams) if (!seamIds.has(id)) E(`${w}: 솔기 '${id}' 없음`)
  // ---- 고정점(선택) ----
  if (ir.tacks !== undefined) {
    if (!Array.isArray(ir.tacks)) E('tacks가 배열이 아님')
    else for (const t of ir.tacks) {
      const w = `고정점 ${t?.id}`
      if (!isStr(t.id) || !pieceById.has(t.piece)) E(`${w}: id·조각 필요`)
      if (!Array.isArray(t.pts) || !t.pts.length || !t.pts.every((q) => Array.isArray(q) && q.length === 2 && q.every((v) => Array.isArray(v) && isNum(v[0]) && isNum(v[1])))) E(`${w}: pts = [[[x,y],[x,y]], …]`)
      if (seamIds.has(t.id)) E(`${w}: 솔기 id와 겹침`)
    }
  }
  for (const s of ir.seams) if (s.piecewise && !(Array.isArray(s.a) && Array.isArray(s.b) && s.a.length === s.b.length)) E(`솔기 ${s.id}: piecewise는 a·b 변 목록 길이가 같아야 함`)

  // ---- ops ----
  ir.ops.forEach((o, i) => {
    const w = `ops[${i}] ${o?.op}`
    if (!OPS.includes(o.op)) E(`${w}: 모르는 op`)
    if (!Array.isArray(o.pieces) || !o.pieces.length) E(`${w}: pieces 필요`)
    else for (const id of o.pieces) if (!pieceById.has(id)) E(`${w}: 조각 '${id}' 없음`)
    if (o.edges !== undefined) {
      if (!Array.isArray(o.edges)) E(`${w}: edges는 배열`)
      else for (const id of o.edges) if (!edgeLen.has(id)) E(`${w}: 변 '${id}' 없음`)
    }
    if (o.seams !== undefined) {
      if (!Array.isArray(o.seams)) E(`${w}: seams는 배열`)
      else for (const id of o.seams) if (!seamIds.has(id)) E(`${w}: 솔기 '${id}' 없음`)
    }
    if (o.param !== undefined && (typeof o.param !== 'object' || o.param === null)) E(`${w}: param은 객체`)
    if (!isStr(o.src)) E(`${w}: src 필요(출처 또는 '[근거 없음]')`)
    if (o.op === 'stretch' && !(isNum(o.param?.ratio) && o.param.ratio > 0 && o.param.ratio <= 1.5)) E(`${w}: stretch는 param.ratio(0~1.5) 필요`)
    if (o.op === 'press' && !(o.param && 'angleDeg' in o.param)) E(`${w}: press는 param.angleDeg(숫자 또는 null) 필요`)
    if (o.param && 'angleDeg' in o.param && o.param.angleDeg === null && !/\[근거 없음\]/.test(o.src)) E(`${w}: angleDeg가 null이면 src에 [근거 없음] 표시 필요`)
  })
  return err
}
