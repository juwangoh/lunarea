// 시접 글(작업지시서): 변마다 saOfEdge 값. 앱 재단표(app.js saText)와 같은 문법 — 이름 없는 값 = 나머지 변, '이름 값' = 그 변, '밑단' = 다른 조각에 꿰매지 않는 hem 변.
import { saOfEdge } from './sa.mjs'
const NAMES = [[/^side/, '옆선'], [/^cap/, '소매산'], [/^armhole/, '진동'], [/^shoulder/, '어깨'], [/^neck/, '넥'], [/^placketTop$/, '덧단 위'], [/^placket$/, '덧단'], [/^top$/, '위'], [/^bottom$/, '아래'], [/^join/, '이음'], [/^attach$/, '붙임'], [/^outer$/, '바깥'], [/^end/, '끝'], [/^point/, '깃끝'], [/^raw/, '둘레'], [/^cuff$/, '소매단']]
const cm = (v) => { const s = v / 10; return String(+s.toFixed(Math.abs(v - Math.round(v)) < 1e-6 ? 1 : 2)) }
const flat = (s) => [s.a, s.b].flat().map((r) => String(r).replace('~', ''))
/** 변마다 { e, name, hem } */
export function edgeNames(g, p) {
  return (p.edges || []).map((e) => {
    const s = (g.seams || []).find((x) => flat(x).includes(e.id)), other = s && flat(s).map((r) => r.split('.')[0]).find((x) => x !== p.id), nm = e.id.split('.').pop(), hem = e.kind === 'hem' && !s
    return { e, hem, name: hem ? '밑단' : e.kind === 'hem' ? `${g.pieces.find((x) => x.id === other)?.name || ''} 쪽`.trim() : NAMES.find(([re]) => re.test(nm))?.[1] || nm }
  })
}
export function saText(g, p) {
  if (!p.seamAllowance || !p.edges?.length) return '—'
  const es = edgeNames(g, p).map((x) => ({ ...x, v: saOfEdge(p.seamAllowance, x.e) }))
  if (es.every((x) => x.v === 0)) return '없음'
  const cnt = new Map(); for (const x of es) if (!x.hem) cnt.set(x.v, (cnt.get(x.v) || 0) + 1)
  const base = [...cnt].sort((a, b) => b[1] - a[1])[0]?.[0] ?? es[0].v, rest = []
  for (const x of es) if (x.v !== base) { const r = rest.find((q) => q.v === x.v && q.hem === x.hem); if (r) { if (!r.names.includes(x.name)) r.names.push(x.name) } else rest.push({ v: x.v, hem: x.hem, names: [x.name] }) }
  rest.sort((x, y) => (x.v === 0) - (y.v === 0) || x.v - y.v)
  return [cm(base), ...rest.map((r) => `${r.names.join('·')} ${cm(r.v)}`)].join(' · ')
}
/** 글 → 변마다의 값(mm)으로 되읽어 도면과 다른 곳을 문장으로. 같으면 null */
export function saTextFail(text, g, p) {
  const t = String(text ?? '').replaceAll(' ', ' ').replace(/\s*cm$/, '').trim(), es = edgeNames(g, p), want = es.map((x) => saOfEdge(p.seamAllowance, x.e))
  let got
  if (t === '없음') got = es.map(() => 0)
  else {
    const parts = t.split(' · ').map((x) => x.match(/^(?:(.+) )?(\d+(?:\.\d+)?)$/)), bare = parts.filter((m) => m && !m[1])
    if (parts.some((m) => !m) || bare.length !== 1) return `시접 글 '${t}'을 읽을 수 없다`
    got = es.map(() => +bare[0][2] * 10)
    for (const m of parts.filter((x) => x[1])) for (const nm of m[1].split('·')) { const hit = es.map((x, i) => (x.name === nm ? i : -1)).filter((i) => i >= 0); if (!hit.length) return `시접 글의 '${nm}'에 맞는 변이 없다`; for (const i of hit) got[i] = +m[2] * 10 }
  }
  const i = got.findIndex((v, k) => !(Math.abs(v - want[k]) <= 0.06))
  return i < 0 ? null : `${p.name} ${es[i].name} 시접이 글에는 ${got[i] / 10}cm, 도면에는 ${want[i] / 10}cm`
}
