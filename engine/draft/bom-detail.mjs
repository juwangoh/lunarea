// 12/6 예비3: 작업지시서 부자재 표(상세) = applyParts().bom 합산 그대로 + 줄마다 놓인 자리(조각·mm)와 근거. 따로 세지 않는다(수량은 bom()의 qty).
import { partName, detail } from '../parts/edit.mjs'

const PIECE_KO = { front: '앞판', back: '뒤판', frontL: '왼 앞판', frontR: '오른 앞판', yoke: '요크', sleeveR: '소매', sleeveL: '왼 소매', cuffR: '커프', collar: '칼라', collarStand: '칼라 스탠드' }
const BASIS_TEXT = { source: '공개 규격', assumed: '[가정] 샘플 확인', none: '[근거 없음]' }
const r1 = (v) => Math.round(v * 10) / 10

/** @param ap applyParts 결과 @returns {{rows:[{name,spec,qty,basis,basisText,items:[{partId,label,piece,pieceName,xMm,yMm,text}]}], assumed, total}} */
export function bomDetail(ap) {
  const byId = Object.fromEntries(ap.parts.map((r) => [r.id, r]))
  const rows = ap.bom.map((b) => ({
    name: b.name, spec: b.spec, qty: b.qty, basis: b.basis, basisText: BASIS_TEXT[b.basis] || BASIS_TEXT.none,
    items: b.partIds.map((id) => {
      const rp = byId[id], pl = rp?.place || {}, piece = pl.piece || rp?.host || null
      const num = (v) => (Number.isFinite(v) ? r1(v) : null)
      return { partId: id, label: rp ? partName(rp) : id, piece, pieceName: PIECE_KO[piece] || piece, xMm: num(pl.xMm), yMm: num(pl.yMm), text: rp ? detail(rp, byId) : '' }
    }),
  }))
  return { rows, assumed: rows.filter((r) => r.basis !== 'source').length, total: rows.reduce((t, r) => t + r.qty, 0) }
}
