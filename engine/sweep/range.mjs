// V0 체형 스윕: 같은 패턴을 작은 몸~큰 몸에 대고 "가슴 ○○~○○cm 몸까지 입을 수 있다"는 적합 범위를 낸다.
// 몸 프리셋 = engine/body/sweep/*.json (scripts/build-sweep-bodies.mjs가 만든다, 값은 [가정]·[유도], research/body-02).
// 판정 = 기존 B 검사(engine/verify/body.mjs·shirt.mjs). 몸과 무관한 검사(G·D·N·X·P, B5 머리 통과)는 제외한다.
// Q 12/15: 브라우저(검증 Worker)에서도 돈다 — Node는 예전처럼 부를 때마다 파일을 읽고, 브라우저는 같은 파일(engine/body/sweep, 정적 경로)을 처음에 한 번 받아 글 그대로 두고 부를 때마다 새로 푼다(값 · 새 객체인 점 같음).
const isNode = typeof process !== 'undefined' && !!process.versions?.node
const fs = isNode ? (await import('node:fs')).default : null
import { verify } from '../verify/index.mjs'
import { verifyShirt } from '../verify/shirt.mjs'
import { validate } from '../draft/validate.mjs'
import { draftShirt, draftTee } from '../draft/index.mjs'

const dir = new URL('../body/sweep/', import.meta.url)
const pre = isNode ? null : await (async () => {
  const get = async (f) => { const r = await fetch(new URL(f, dir)); if (!r.ok) throw new Error(`${f} ${r.status}`); return r.text() }
  const out = { '_index.json': await get('_index.json') }, idx = JSON.parse(out['_index.json'])
  const ids = [...new Set([...Object.values(idx.steps || {}).flat(), ...Object.values(idx.tall || {})])]
  await Promise.all(ids.map(async (id) => { out[`${id}.json`] = await get(`${id}.json`) }))
  return out
})()
const readJson = (f) => JSON.parse(isNode ? fs.readFileSync(new URL(f, dir), 'utf8') : pre[f])
export const sweepIndex = () => readJson('_index.json')
export const sweepBody = (id) => readJson(`${id}.json`)
export const BASIS = 'assumed'
// 몸 치수와 무관해 스윕에서 뺄 B 검사. B5 = 머리가 넥밴드를 통과하는가(성별 상수만 쓴다)
export const EXCLUDE = ['B5.headPass']

/** 몸 하나에 B 검사를 돌려 { status, fails:[], checks:[] } */
export function bodyJudge(garment, body, validation = validate(garment)) {
  const rep = garment.item === 'shirt' ? verifyShirt(garment, { body, validation }) : verify(garment, { body, validation, fabric: {} })
  const B = rep.groups.find((g) => g.id === 'B').checks.filter((c) => !EXCLUDE.includes(c.id))
  const bad = (s) => B.filter((c) => c.status === s).map((c) => ({ id: c.id, value: c.value, unit: c.unit, limit: c.expect || '', reason: c.meaning, fix: c.fix }))
  const fails = bad('fail'), warns = bad('warn')
  return { status: fails.length ? 'fail' : warns.length ? 'warn' : 'pass', fails, warns }
}

// ---- 사이즈 세트(12/2 갈래 X): 한 사이즈로 P5~P95를 다 덮을 수는 없다 → 단계마다 가장 맞는 사이즈로 B 검사 ----
// 셔츠 그레이딩 폭 = Simon 4.10.2를 FreeSewing cisMaleAdult 36·38·40·42·44(한 단계 = 몸 가슴 약 5.3cm)로 그린 입력의 평균 단계 차
// [유도: test/fixtures/simon-golden.json, research/shirt-01 2절]. 한 단계 = 한 사이즈인 근거: 한국 기성 셔츠 호칭 95·100·105·110 = 몸 가슴 5cm 간격(S23 안동주·이정임 2018).
// FreeSewing은 그레이딩 대신 치수 세트마다 다시 그린다(research/td-02 1절 [확인]) → 우리도 사이즈마다 다시 제도한다. 키·어깨 경사·단추 수·시접은 사이즈와 무관하게 둔다.
// 티셔츠(12/2 사용자 결정): 같은 방식으로 Teagan(FreeSewing, MIT) × cisMaleAdult 36·38·40·42·44 기본 옵션 실행값의 단계 평균 [유도]
//   (가슴단면 29.5·총장 23.1·어깨 15.3·밑단단면 26.1·소매통단면 10.9mm). Teagan 소매는 긴소매라 반소매 길이는 고정 [가정], 소매단단면은 소매통 단계 × (16.5/19.5)로 비율 유지 [가정],
//   넥(너비·깊이·밴드)은 Teagan 점 정의가 우리 완성 끝 기준과 달라 고정 [가정]. 진동 깊이는 입력이 없으면 엔진이 가슴·어깨로 다시 계산한다.
export const SIZE_GRADE = {
  shirt: {
    labels: ['S', 'M', 'L', 'XL'], offsets: [-1, 0, 1, 2], basis: 'Simon × cisMaleAdult 36~44 단계 평균 [유도] · 호칭 5cm 간격(S23)',
    stepCm: { collarCm: 2.04, chestHalfCm: 3.03, waistHalfCm: 2.08, hemHalfCm: 2.54, lengthCm: 2.53, shoulderCm: 1.56, sleeveLengthCm: 1.04, bicepsHalfCm: 1.18, cuffCm: 0.57,
      cuffHeightCm: 0.1, yokeDepthCm: 0.29, standHeightCm: 0.16, collarHeightCm: 0.2, collarPointCm: 0.3, placketWidthCm: 0.16, buttonPlacketCm: 0.1, armholeDepthCm: 0.94, sleevePlacketCm: 0.25 },
  },
  tshirt: {
    labels: ['S', 'M', 'L', 'XL'], offsets: [-1, 0, 1, 2], basis: 'Teagan × cisMaleAdult 36~44 단계 평균 [유도] · 호칭 5cm 간격(S23)',
    stepCm: { chestHalfCm: 2.95, lengthCm: 2.31, shoulderCm: 1.53, hemHalfCm: 2.61, bicepsHalfCm: 1.09, sleeveOpeningHalfCm: 0.92 },
  },
}
const DRAFT = { shirt: draftShirt, tshirt: draftTee }
/** 패턴(= M 기준)에서 사이즈 세트를 다시 제도한다. 그레이딩 표가 없는 품목은 null */
export function sizeSetOf(garment) {
  const G = SIZE_GRADE[garment.item]
  if (!G || !garment.input?.cm) return null
  return G.labels.map((label, i) => {
    const k = G.offsets[i], cm = { ...garment.input.cm }
    for (const [key, d] of Object.entries(G.stepCm)) if (cm[key] != null) cm[key] = Math.round((cm[key] + k * d) * 100) / 100
    const g = k === 0 ? garment : DRAFT[garment.item](cm, { svg: false, verify: false, options: garment.options, fabricId: garment.fabric?.presetId }).garment
    return { label, offset: k, garment: g, chestHalf: g?.input?.mm?.chestHalf ?? null }
  }).filter((x) => x.garment)
}
const RANK = { pass: 0, warn: 1, fail: 2 }

const lerpBody = (a, b, t) => ({ ...a, id: 'sweep-interp', measurements: Object.fromEntries(Object.entries(a.measurements).map(([k, v]) => [k, v + (b.measurements[k] - v) * t])) })

/** 두 단계 사이(한쪽 통과·한쪽 실패)에서 통과가 끝나는 가슴을 이분 탐색 */
function edge(a, b, pass) { // pass(body)=true 쪽이 a
  let lo = 0, hi = 1
  for (let i = 0; i < 14; i++) { const mid = (lo + hi) / 2; pass(lerpBody(a, b, mid)) ? (lo = mid) : (hi = mid) }
  const body = lerpBody(a, b, lo)
  return { chest: body.measurements.chest, body }
}

const cm = (mm) => Math.round(mm / 10)
const ok = (r) => r.status !== 'fail'

/**
 * @param garment draftTee / draftShirt 결과 garment
 * @param {{sex:'m'|'f'}} opts
 * @returns {{item, sex, basis, steps, tall, fit, sentence, reps, lines}}
 */
export function rangeCheck(garment, { sex = 'm' } = {}) {
  const idx = sweepIndex(), validation = validate(garment)
  const bodies = idx.steps[sex].map(sweepBody)
  const judged = bodies.map((b) => ({ b, r: bodyJudge(garment, b, validation) }))
  const steps = judged.map(({ b, r }) => ({ id: b.id, percentile: b.sweep.percentile, chest: b.measurements.chest, height: b.measurements.height, status: r.status, fails: r.fails, warns: r.warns }))
  const tb = sweepBody(idx.tall[sex]), tr = bodyJudge(garment, tb, validation)
  const tall = { id: tb.id, chest: tb.measurements.chest, height: tb.measurements.height, status: tr.status, fails: tr.fails, warns: tr.warns }

  // 적합 범위 = P50을 지나는(없으면 가장 긴) 연속 구간에서 실패가 없는 몸. 경계는 이분 탐색으로 단계 사이를 메운다
  let runs = [], cur = null
  steps.forEach((s, i) => { if (s.status !== 'fail') { cur ? (cur.hi = i) : (cur = { lo: i, hi: i }) } else if (cur) { runs.push(cur); cur = null } })
  if (cur) runs.push(cur)
  const mid = steps.findIndex((s) => s.percentile === 50)
  const run = runs.find((r) => r.lo <= mid && mid <= r.hi) || runs.sort((x, y) => (y.hi - y.lo) - (x.hi - x.lo))[0] || null
  const pass = (body) => ok(bodyJudge(garment, body, validation))
  let fit = null
  if (run) {
    let chestMin = steps[run.lo].chest, chestMax = steps[run.hi].chest, lowLimit = null, highLimit = null
    const openLow = run.lo === 0, openHigh = run.hi === steps.length - 1
    if (!openLow) { const e = edge(bodies[run.lo], bodies[run.lo - 1], pass); chestMin = e.chest; lowLimit = steps[run.lo - 1].fails.map((f) => f.id) }
    if (!openHigh) { const e = edge(bodies[run.hi], bodies[run.hi + 1], pass); chestMax = e.chest; highLimit = steps[run.hi + 1].fails.map((f) => f.id) }
    // 전부 통과(경고 없음) 구간도 따로
    const pr = []; let c2 = null
    steps.forEach((s, i) => { if (s.status === 'pass') { c2 ? (c2.hi = i) : (c2 = { lo: i, hi: i }) } else if (c2) { pr.push(c2); c2 = null } })
    if (c2) pr.push(c2)
    const prun = pr.find((r) => r.lo <= mid && mid <= r.hi) || null
    fit = { chestMin: Math.round(chestMin), chestMax: Math.round(chestMax), openLow, openHigh, lowLimit, highLimit, from: steps[run.lo].id, to: steps[run.hi].id,
      allPass: prun ? { chestMin: steps[prun.lo].chest, chestMax: steps[prun.hi].chest } : null }
  }
  const reps = idx.reps[sex]
  const name = garment.item === 'shirt' ? '셔츠' : '티셔츠', sx = sex === 'f' ? '여' : '남'
  const sentence = fit
    ? `이 ${name} 패턴은 ${sx} 가슴 ${cm(fit.chestMin)}~${cm(fit.chestMax)}cm 몸까지 입을 수 있다(체형 스윕 P5~P95 중, 몸 기준 B 검사 실패 없음)${fit.openLow ? ` · 작은 쪽은 스윕 끝(${cm(steps[0].chest)}cm)까지 통과` : ''}${fit.openHigh ? ` · 큰 쪽은 스윕 끝(${cm(steps.at(-1).chest)}cm)까지 통과` : ''}. 분포·치수는 [가정]이라 사이즈코리아 원자료로 바꾸면 달라진다`
    : `이 ${name} 패턴은 ${sx} 체형 스윕 P5~P95 어느 몸에도 B 검사를 통과하지 못했다`
  // 사이즈 세트 판정: 단계마다 실패 없는 사이즈 중 경고가 적고, 가슴 여유가 'M × P50 몸' 여유에 가장 가까운 것 [가정: 고르는 규칙]
  let sizes = null
  const set = sizeSetOf(garment)
  if (set) {
    const vals = set.map((z) => ({ ...z, validation: z.offset === 0 ? validation : validate(z.garment) }))
    const target = 2 * garment.input.mm.chestHalf - steps[mid].chest
    const pick = bodies.map((b, i) => {
      const opts = vals.map((z) => { const r = z.offset === 0 ? judged[i].r : bodyJudge(z.garment, b, z.validation); return { size: z.label, status: r.status, fails: r.fails, warns: r.warns, ease: 2 * z.chestHalf - b.measurements.chest } })
      opts.sort((x, y) => RANK[x.status] - RANK[y.status] || x.warns.length - y.warns.length || Math.abs(x.ease - target) - Math.abs(y.ease - target))
      return { id: steps[i].id, percentile: steps[i].percentile, chest: steps[i].chest, best: opts[0], all: opts.map((o) => ({ size: o.size, status: o.status })) }
    })
    const failed = pick.filter((p) => p.best.status === 'fail')
    const used = [...new Set(pick.filter((p) => p.best.status !== 'fail').map((p) => p.best.size))]
    const labels = set.map((z) => z.label), ordered = labels.filter((l) => used.includes(l))
    const span = `P${steps[0].percentile}~P${steps.at(-1).percentile}`, setName = `${labels[0]}~${labels.at(-1)}`
    const short = `M 사이즈 ${fit ? `${cm(fit.chestMin)}~${cm(fit.chestMax)}cm` : '맞는 몸 없음'}, 사이즈 세트 ${setName}로 ${failed.length === 0 ? `${span} 전부` : `${span} 중 ${failed.map((p) => `P${p.percentile}`).join('·')} 제외`}`
    const sentence2 = failed.length === 0
      ? `사이즈 세트 ${setName}로는 ${span} 전부 맞는 사이즈가 있다(${pick.map((p) => `P${p.percentile} ${p.best.size}`).join(' · ')}).`
      : `사이즈 세트 ${setName}로도 ${failed.map((p) => `P${p.percentile}`).join('·')}는 맞는 사이즈가 없다(${failed.map((p) => `P${p.percentile} ${p.best.fails.map((f) => f.id).join(',')}`).join(' / ')}).`
    sizes = { labels, basis: SIZE_GRADE[garment.item].basis, steps: pick, failed: failed.map((p) => p.id), used: ordered, allCovered: failed.length === 0, sentence: sentence2, short,
      single: fit ? { size: 'M', chestMin: fit.chestMin, chestMax: fit.chestMax } : null }
  }
  const lim = (ids) => (ids || []).map((id) => steps.flatMap((s) => s.fails).find((f) => f.id === id)).filter(Boolean)
  const lines = []
  const p50 = steps[mid]
  // 판정(12/2 갈래 X): 사이즈 세트가 있으면 '어느 사이즈로도 안 맞는 단계'만 실패. 값은 지금 패턴(M) 한 사이즈의 범위 그대로 남긴다
  const singleStatus = !fit || p50.status === 'fail' ? 'fail' : p50.status
  const setStatus = sizes ? (sizes.allCovered ? (sizes.steps.some((p) => p.best.status === 'warn') ? 'warn' : 'pass') : 'fail') : null
  lines.push({ id: 'V0.fit', status: setStatus ?? singleStatus,
    value: fit ? `${cm(fit.chestMin)}~${cm(fit.chestMax)}cm` : null, limit: sizes ? `사이즈 세트 ${sizes.labels.join('·')} 중 하나로 단계마다 몸 기준 B 검사 실패 없음` : '체형 스윕 P5~P95에서 몸 기준 B 검사 실패 없음',
    basis: `${BASIS} body-02(SD·기울기 가정)${sizes ? ` · 그레이딩 ${sizes.basis}` : ''}`, reason: sizes ? `${sentence}. ${sizes.sentence}` : sentence, ...(sizes ? { single: { status: singleStatus } } : {}) })
  if (sizes) for (const p of sizes.steps) lines.push({ id: `V0.size.${p.id}`, status: p.best.status, value: `가슴 ${cm(p.chest)}cm(P${p.percentile}) → ${p.best.size}`, limit: '세트 중 한 사이즈라도 B 실패 없음', basis: `${BASIS} · ${sizes.basis}`,
    reason: `${p.all.map((a) => `${a.size} ${a.status}`).join(' · ')}${p.best.fails.length ? ` / ${p.best.fails.map((f) => `${f.id}: ${f.reason}`).join(' / ')}` : ''}` })
  // 사이즈 세트가 있으면 단계 줄(지금 패턴 한 사이즈 결과)은 정보로 남기고 판정은 V0.size.*가 한다(singleStatus에 원래 판정)
  for (const s of steps) lines.push({ id: `V0.step.${s.id}`, status: sizes ? 'info' : s.status, ...(sizes ? { singleStatus: s.status } : {}), value: `가슴 ${cm(s.chest)}cm(P${s.percentile})`, limit: 'B 검사 실패 없음', basis: BASIS,
    reason: s.fails.length ? s.fails.map((f) => `${f.id} ${f.value}${f.unit || ''} (${f.limit}): ${f.reason}`).join(' / ') : s.warns.length ? `경고: ${s.warns.map((w) => w.id).join(', ')}` : '모든 몸 기준 통과' })
  for (const [tag, ids, which] of [['low', fit?.lowLimit, '작은'], ['high', fit?.highLimit, '큰']]) {
    for (const f of lim(ids)) lines.push({ id: `V0.edge.${tag}.${f.id}`, status: 'info', value: f.value, limit: f.limit, basis: BASIS, reason: `${which} 쪽 한계: ${f.reason}`, fix: f.fix })
  }
  lines.push({ id: 'V0.tall', status: tall.status, value: `키 ${cm(tall.height)}cm · 가슴 ${cm(tall.chest)}cm`, limit: 'B 검사 실패 없음', basis: BASIS, reason: tall.fails.length ? tall.fails.map((f) => `${f.id}: ${f.reason}`).join(' / ') : '키가 큰 몸도 통과' })
  return { item: garment.item, sex, basis: BASIS, steps, tall, fit, sentence: sizes ? `${sentence}. ${sizes.sentence}` : sentence, singleSentence: sentence, sizes, reps, lines }
}
