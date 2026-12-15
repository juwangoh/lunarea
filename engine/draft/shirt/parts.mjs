// FreeSewing Design 부품 공통: frameShirt 결과(변 목록)를 경로(paths)로 옮긴다. 경로 이름 = 변 이름, 그린 방향 그대로.
// 제도 계산은 geometry.mjs 한 곳에만 있고, 부품은 그것을 FreeSewing Part에 담는 일만 한다(pt-tee와 같은 구조).
export const FRAMES = new Map() // draft() 동안만: measurements.frameId → { F, m, opt }
let nextId = 1
export const putFrame = (o) => { const id = nextId++; FRAMES.set(id, o); return id }
export const takeFrame = (id) => FRAMES.get(id)
export const dropFrame = (id) => FRAMES.delete(id)

/** [[이름, segs], ...] → paths[이름] */
export function drawEdges({ Point, Path, paths }, list) {
  const P = (a) => new Point(a[0], a[1])
  for (const [name, segs] of list) {
    const p = new Path().move(P(segs[0].p[0]))
    for (const s of segs) s.t === 'L' ? p.line(P(s.p[1])) : p.curve(P(s.p[1]), P(s.p[2]), P(s.p[3]))
    paths[name] = p
  }
}
export const polySegs = (pts) => pts.map((a, i) => ({ t: 'L', p: [a, pts[(i + 1) % pts.length]] }))
/** 부품 정의 만들기 */
export const part = (name, fn) => ({
  name: `pt-shirt.${name}`, measurements: ['frameId'],
  draft: (sh) => { const fr = takeFrame(sh.measurements.frameId); drawEdges(sh, fn(fr.F, fr.m, fr.opt)); return sh.part },
})
