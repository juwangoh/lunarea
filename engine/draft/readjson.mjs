// P 12/15: 엔진 JSON(원단 · 몸 프리셋)을 Node(fs)와 브라우저(fetch) 어디서든 같은 값으로 읽는다. 사진 카피 계산을 방문자 브라우저(Worker)로 옮기면서 생김.
//   Node는 예전과 같은 파일 읽기, 브라우저는 같은 파일을 서버 정적 경로(engine/fabric · engine/body)로 받는다
const isNode = typeof process !== 'undefined' && !!process.versions?.node
export async function readJson(url) {
  if (isNode) { const fs = await import('node:fs'); return JSON.parse(fs.readFileSync(url, 'utf8')) }
  const r = await fetch(url); if (!r.ok) throw new Error(`${url} ${r.status}`)
  return r.json()
}
