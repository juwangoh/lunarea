// L 12/16 ?local=1 브라우저 엔진용 node:zlib 대역. 제작 PDF 본문은 서버가 만든다(POST /api/local/run) — 쪽 수(info=1)만 브라우저에서 계산하므로 압축은 부르지 않는다
const no = () => { throw new Error('브라우저 엔진에는 zlib이 없습니다(PDF는 서버가 만듭니다)') }
export const deflateSync = no, inflateSync = no
export default { deflateSync, inflateSync }
