// PC1 12/13 사진 카피 — Node용 io(app/photo/chain.js photoCopy의 전송 층). 서버(app/server.mjs)의 /api/state · handles · preview · drag · apply · undo와 같은 엔진 함수를 직접 부른다.
// 시험(test/photo-copy-1213.mjs)과 MCP가 서버 없이 같은 사진 카피 순서를 돌릴 때 쓴다. 상태는 메모리 안(이력 배열).
import { loadSpec, solveDrag, handleList } from '../edit/index.mjs'
import { draft } from '../draft/index.mjs'

export async function nodeIO({ item = 'tshirt', input, options, body, fabricId } = {}) {
  const spec = await loadSpec(item === 'shirt' ? 'shirt' : 'tshirt')
  const hist = [{ input: { ...input }, label: '사진 카피 기준' }]
  const cur = () => hist.at(-1).input
  const dr = (inp, verify = true) => draft(item, inp, { svg: false, body, options, fabricId, verify })
  const ctx = () => ({ input: cur(), options, fabricId, body: body || null, rangeNote: '대기' })
  return {
    hist,
    state: async () => { const r = dr(cur()); if (r.errors?.length) throw new Error(r.errors.join(' / ')); return { garment: r.garment, input: cur() } },
    handles: async () => handleList(spec, ctx()).handles || [],
    preview: async (inp) => { const r = dr(inp, true); // 서버 /api/preview처럼 검증 결과를 싣는다
      if (r.errors?.length) throw new Error(r.errors.join(' / ')); return r.garment },
    drag: async (d) => solveDrag(spec, ctx(), d),
    apply: async (inp, label) => { const r = dr(inp, false); if (r.errors?.length) return { ok: false, ask: r.errors.join(' / ') }; hist.push({ input: inp, label }); return { ok: true, label } },
    undo: async () => { if (hist.length > 1) hist.pop(); return { ok: true } },
  }
}
