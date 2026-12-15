// 12/6 B 부자재 끌어다 놓기: 놓은 점(호스트 조각 좌표 mm, 부자재 중심) → 부품마다 다른 place 규약으로 바꾼다.
// 화면은 "어디에 놓았나"만 보내고, 무엇이 붙는지·어떻게 맞추는지(덧단 위 단추 = 단추 줄, 라벨 중심 맞춤, 케어 라벨 옆솔기 물림)는 여기서 정한다.
// 돌려주는 것: { type, params, place, note? } 또는 { convert:{action…} } 또는 { reject: 한 줄 이유 }
import { ALL_PARTS, applyParts } from './index.mjs'
import { buildHost } from './common.mjs'
import { pointInPoly, polyToPolyline, xAtY, r1 } from './geom.mjs'

const SNAP_CENTER_MM = 25   // 메인·사이즈 라벨: 뒷목 중심에서 이 안이면 중심에 맞춘다 [화면 규칙]
const SNAP_SEAM_MM = 15     // 케어 라벨: 옆솔기에서 이 안이면 솔기에 물린다 [화면 규칙]
const NEAR_POCKET_MM = 15   // 플랩·리벳: 포켓 윤곽에서 이 안이면 그 포켓에 붙는다 [화면 규칙]
const PLACKET_GRAB_MM = 4   // 단추: 덧단 띠 + 이만큼 안이면 단추 줄로 [화면 규칙]

const NAME = { button: '단추', fusing: '심지', neckTape: '넥 테이프', label: '라벨', patchPocket: '포켓', pocketFlap: '플랩', rivet: '리벳', buttons: '단추 줄' }

/**
 * @param g garment  @param parts 지금 부품 목록  @param req {type, params?, piece, x, y, id?(옮기기)}
 */
export function placeFromPoint(g, parts, req) {
  const { type, piece } = req, x = Number(req.x), y = Number(req.y)
  const def = ALL_PARTS[type]
  if (!def) return { reject: `모르는 부자재 '${type}'예요.` }
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { reject: '놓은 위치를 읽지 못했어요.' }
  const host = buildHost(g, piece)
  if (!host) return { reject: '패턴 조각 위에 놓아 주세요.' }
  const others = parts.filter((p) => p.id !== req.id)
  const params = { ...(req.params || {}) }
  const ctx = { garment: g, parts: others, raw: (i) => others.find((p) => p.id === i) }
  const P = def.defaults({ ...params }, g, ctx)
  const at = [x, y]
  switch (type) {
    case 'button': {
      const z = host.placket
      if (z && Math.abs(x) <= z.halfMm + PLACKET_GRAB_MM && y >= z.y0 && y <= z.y1) {
        if (req.id) return { reject: '덧단 위는 단추 줄 자리예요. 단추 한 개는 덧단 밖으로 옮기세요.' }
        const row = parts.find((p) => p.type === 'buttons')
        const prm = { ligne: P.ligne }
        return row ? { convert: { action: 'move', id: row.id, params: prm }, note: `덧단 위라 단추 줄을 ${P.ligne}L로 바꿨어요` }
          : { type: 'buttons', params: prm, place: { piece: 'frontR' }, note: piece === 'frontR' ? '덧단 위라 단추 줄로 붙였어요' : '덧단 위라 단추 줄로 붙였어요(단추는 오른 앞판, 구멍은 왼 앞판)' }
      }
      return { type, params, place: { piece, xMm: r1(x), yMm: r1(y), anchor: 'point' } }
    }
    case 'fusing': return { type, params, place: { piece, xMm: r1(x), yMm: r1(y), anchor: 'center' } }
    case 'neckTape': {
      if (others.some((p) => p.type === 'neckTape' && (p.place?.piece || 'back') === piece)) return { reject: '이 조각에는 넥 테이프가 이미 있어요. 하나만 붙어요.' }
      return { type, params, place: { piece, xMm: 0, yMm: 0, anchor: 'neck' } }
    }
    case 'label': {
      if (P.kind === 'care') {
        const xs = xAtY(host.poly, y)
        if (xs.length < 2) return { reject: '케어 라벨은 옆솔기에 물려 다는데, 이 높이에는 옆솔기가 없어요.' }
        const lo = Math.min(...xs), hi = Math.max(...xs), side = Math.abs(x - lo) <= Math.abs(hi - x) ? 'L' : 'R'
        const sx = side === 'L' ? lo : hi
        let gap = Math.max(0, Math.abs(x - sx) - P.w / 2)
        const snapped = gap <= SNAP_SEAM_MM
        const yB = host.hemY - Math.round(host.hemY - (y + P.h / 2)) // 엔진과 같은 반올림 높이
        if (snapped) { // 옆선이 기울어 있으면 라벨 높이 전체에서 가장 안쪽 옆선에 맞춘다(모서리가 완성선 밖으로 안 나가게)
          const mid = xAtY(host.poly, yB - P.h / 2), m0 = side === 'L' ? Math.min(...mid) : Math.max(...mid)
          let inner = m0
          for (let k = 0; k <= 8; k++) { const xs2 = xAtY(host.poly, yB - (P.h * k) / 8); if (xs2.length < 2) continue; inner = side === 'L' ? Math.max(inner, Math.min(...xs2)) : Math.min(inner, Math.max(...xs2)) }
          gap = Math.ceil(Math.abs(inner - m0) * 10) / 10
        }
        return { type, params, place: { piece, xMm: r1(gap), yMm: Math.round(host.hemY - (y + P.h / 2)), anchor: 'hem', side }, note: snapped ? '옆솔기에 물렸어요' : null }
      }
      if (host.neckY == null) return { reject: '메인·사이즈 라벨은 뒷목 중심 아래에 다는데, 이 조각에는 목 중심이 없어요.' }
      const snapped = Math.abs(x) <= SNAP_CENTER_MM
      return { type, params, place: { piece, xMm: snapped ? 0 : r1(x), yMm: r1(y - P.h / 2 - host.neckY), anchor: 'neck' }, note: snapped && Math.abs(x) > 0.5 ? '뒷목 중심에 맞췄어요' : null }
    }
    case 'patchPocket': {
      const sign = host.side === 'L' ? -1 : host.side === 'R' ? 1 : x > 0 ? 1 : -1
      const pl = { piece, xMm: r1(sign * x - P.w / 2), yMm: r1(y - P.h / 2), anchor: 'CF' }
      if (!host.side) pl.mirror = x > 0
      return { type, params, place: pl }
    }
    case 'pocketFlap': case 'rivet': {
      if (req.id) return { reject: `${NAME[type]}은(는) 포켓을 따라 움직여요. 포켓을 옮기세요.` }
      const ap = applyParts(g, others)
      let best = null
      for (const r of ap.parts) {
        if (r.type !== 'patchPocket' || r.host !== piece) continue
        const fp = r.footprint[0], d = pointInPoly(at, fp) ? 0 : polyToPolyline([at, at], [...fp, fp[0]])
        if (d <= NEAR_POCKET_MM && (!best || d < best.d)) best = { d, id: r.id }
      }
      if (!best) return { reject: `${NAME[type]}은(는) 포켓에 붙는 부자재예요. 포켓 위에 놓으세요.` }
      if (type === 'pocketFlap' && others.some((p) => p.type === 'pocketFlap' && p.params?.pocketId === best.id)) return { reject: '이 포켓에는 플랩이 이미 있어요.' }
      if (type === 'rivet' && others.some((p) => p.type === 'rivet' && p.params?.pocketId === best.id)) return { reject: '이 포켓에는 리벳이 이미 있어요(위 두 모서리).' }
      return { type, params: { ...params, pocketId: best.id } }
    }
    case 'buttons': return { reject: '단추 줄은 엔진 단추 규칙(간격·첫 단추 위치)대로 놓여요. 개수는 디테일에서 바꾸세요.' }
    default: return { reject: `${NAME[type] || type}은(는) 끌어 놓을 수 없어요.` }
  }
}
