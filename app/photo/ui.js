// PC1 12/13 사진 카피 화면(시작 03 실측의 '사진으로 카피'). 구조 참고(21st, 구조만): File Dropzone(@joyco 19201) · Image Comparison Slider(@wensity 31523) · Focal Point Picker(@kokonutd 39919).
// 흐름: 01 사진(앞 · 뒤, 펼침/걸림, 숫자 하나) → 02 기준점(끌어서 고치기, [사진 추정] 치수) → 03 겹쳐 보기(선 고치기 진행 · 사진 위 패턴 윤곽 · 차이 표 · 검증 요약).
// 계산은 전부 브라우저 안(app/photo/cv.js), 패턴 고치기는 기존 API(/api/create · drag · preview · apply · undo)만 쓴다. 네트워크 · AI 호출 없음.
//   P 12/15: 선 고치기도 브라우저 Worker(copy-worker.js, 같은 엔진)에서 돌리고 서버에는 결과 순서만 한 번(/api/photo/replay). 안 되면 위 API 길(?photocalc=server로 강제).
// PC2 12/13: 붙여넣기(⌘V/Ctrl+V: 클립보드 이미지 · Finder에서 복사한 파일) · 끌어 놓기 정리 · 앞면만/입힌 사진/소매 내린 자세 표시 · 셔츠 감지(라운드 밑단 반영, 깃 · 커프 건너뜀).
//   구조 참고(21st, 구조만): UploadThing Paste(@elements- 18849, 빈 칸 안 한 줄 붙여넣기 안내) · KBD in Button(@shadcnspace 24911, 글자 옆 키 표시).
// PC3 12/13: 입힌 사진의 03은 패턴 윤곽 대신 길이 선(총장 · 소매 끝 · 밑단)만 · 소매 내린 사진의 추정 치수('추정' 표시) · 깃 끝/커프 높이 감지 · 윤곽을 못 찾으면 기준점 직접 찍기 · 옆 칸은 표만 스크롤(안내는 늘 보임).
//   구조 참고(21st, 구조만): MarkerLabel(@mapcn 13983, 선 끝 옆 작은 이름표) · Alert with action(@coss.com 11327, 안내 한 줄 + 바로 옆 행동 하나).
// 디자인 규칙: 흑백 + 빨강 하나(패턴 윤곽선), 구분선 없음(여백 · 옅은 채움), blur 없음, 12px 이상, Esc 닫기 · 초점 가두기 · 점은 화살표 키로 옮김.
import { analyze, measure, toPhoto, NAMES, manualLandmarks, contourFromLandmarks } from './cv.js'
import { photoCopy, mergePom, POM_NAMES } from './chain.js'
import { prepPdp, ghostPrep, splitCollage, viewCues, decideViews, bgStats } from './paste.js'
import { parseSizeChart, chartFill, SC_NAMES } from './sizechart.js'

const MAX_SIDE = 960
const SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL']
// 예시 사진(전시에서 사진 없이 해 보기). 출처 · 라이선스: app/photo/samples/CREDITS.md
// P4 12/14: 티 = 상세페이지형 합성 예시(Blender, test/photo/p4-tee-samples.mjs), 셔츠 = 실물 사진만(N1 12/15 합성 셔츠 카드 뺌, 파일은 시험용으로 남김). 프린트 티(실물)는 뺐다.
//   chart = '예시 치수표'(실측 아님): M 행이 그 사진을 만든 엔진 패턴의 치수와 같다. 다른 사이즈 행은 그럴듯한 편차로 적은 예시
const SAMPLES = [
  { id: 'tee-basic', item: 'tshirt', name: '베이직 크루넥 반팔 티셔츠', sub: '합성 예시 · 앞뒤', front: '/app/photo/samples/tee-basic-front.jpg', back: '/app/photo/samples/tee-basic-back.jpg', mode: 'flat', lengthCm: 71,
    chart: '사이즈\t총장\t가슴단면\t어깨너비\t소매길이\nS\t69\t49.5\t45\t19\nM\t71\t52\t47\t20\nL\t73\t54.5\t49\t21\nXL\t75\t57\t51\t22' },
  { id: 'tee-waist', item: 'tshirt', name: '슬림핏 크루넥 반팔 티셔츠', sub: '합성 예시 · 앞뒤', front: '/app/photo/samples/tee-slim-front.jpg', back: '/app/photo/samples/tee-slim-back.jpg', mode: 'flat', lengthCm: 64,
    chart: '사이즈 | 어깨너비 | 가슴단면 | 총장 | 소매길이\nS | 40.5 | 45 | 62 | 16.5\nM | 42 | 47 | 64 | 17\nL | 43.5 | 49 | 66 | 17.5' },
  { id: 'tee-boxy', item: 'tshirt', name: '오버핏 박시 반팔 티셔츠', sub: '합성 예시 · 앞뒤', front: '/app/photo/samples/tee-boxy-front.jpg', back: '/app/photo/samples/tee-boxy-back.jpg', mode: 'flat', lengthCm: 73,
    chart: 'Size (cm)  Length  Chest  Shoulder  Sleeve\nM  73  58  51  24\nL  75  60.5  53  25' },
  // P5 12/14 실물 셔츠(걸림, 앞면만): Wikimedia Commons CC BY-SA 3.0(app/photo/samples/CREDITS.md). 출처에 치수가 없어 '예시 치수표'(실측 아님) — M 행 = 총장 76 기준으로 사진에서 읽은 가슴단면(54.6 → 55)
  { id: 'shirt-real', item: 'shirt', name: '레귤러핏 블루 드레스 셔츠', sub: '실물 · 걸림', front: '/app/photo/samples/shirt-real-hung-front.jpg', mode: 'hung', lengthCm: 76,
    chart: '사이즈\t총장\t가슴단면\t소매길이\nM\t76\t55\t63\nL\t78\t57.5\t64' },
  // N1 12/15 실물 셔츠(펼침, 앞면만): 박물관 소장품 사진(CC BY-SA 4.0 · CC0, app/photo/samples/CREDITS.md). 상표 라벨·소장 번호 꼬리표는 주변 원단으로 덮음.
  //   chart = '예시 치수표'(실측 아님, 한 벌이라 M 한 줄): 박물관 기록 치수(총장·가슴단면·소매) + 기록에 없는 칸은 사진에서 읽은 값
  { id: 'shirt-black', item: 'shirt', name: '블랙 롱 포인트 칼라 셔츠', sub: '실물 · 펼침', front: '/app/photo/samples/shirt-real-black-front.jpg', mode: 'flat', lengthCm: 71,
    chart: '사이즈\t총장\t가슴단면\t소매길이\nM\t71\t48\t59' },
  { id: 'shirt-stripe', item: 'shirt', name: '스트라이프 반소매 셔츠', sub: '실물 · 펼침', front: '/app/photo/samples/shirt-real-stripe-front.jpg', mode: 'flat', lengthCm: 78,
    chart: '사이즈\t총장\t가슴단면\t소매길이\nM\t78\t58\t25' },
  { id: 'shirt-red', item: 'shirt', name: '레드 레귤러핏 셔츠', sub: '실물 · 펼침', front: '/app/photo/samples/shirt-real-red-front.jpg', mode: 'flat', lengthCm: 67,
    chart: '사이즈\t총장\t가슴단면\nM\t67\t53' },
]
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))
const cm = (mm) => (mm / 10).toFixed(1)
const PASTE_KEY = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent || '') ? '⌘V' : 'Ctrl+V'
// N3 12/15 숫자 칸 읽기(총장 · 치수 하나 더): 단위 cm는 붙여도 받고 쉼표 소수(67,5)도 받는다. inch · 숫자 아닌 글자는 받지 않고 이유를 돌려준다
function numIn(raw) {
  const t = String(raw ?? '').normalize('NFKC').trim()
  if (!t) return { v: null, why: '' }
  const s = t.replace(/\s*(cm|센티(미터)?)\.?$/i, '').replace(/^(\d+),(\d+)$/, '$1.$2')
  const inch = /^(\d+(?:\.\d+)?)\s*("|”|″|''|inch(?:es)?|in|인치)$/i.exec(s)
  if (inch) return { v: null, why: `inch로 보여요. cm로 넣어 주세요(${inch[1]}inch ≈ ${(Number(inch[1]) * 2.54).toFixed(1)}cm).` }
  if (!/^[-+]?\d+(\.\d+)?$/.test(s)) return { v: null, why: '숫자로 넣어 주세요(예: 67).' }
  return { v: Number(s), why: '' }
}
const isImg = (f) => !!f && (/^image\//.test(f.type || '') || (!f.type && /\.(png|jpe?g|webp|gif|bmp|avif)$/i.test(f.name || '')))
const HEM_ROUND_MM = 25 // 셔츠: 밑단 가운데가 옆 끝보다 2.5cm 넘게 내려와 있으면 라운드 밑단으로 본다(직선 밑단 합성 사진의 읽기 오차는 ±1cm 안)
let cssOnce = false, open = null

/** @param ctx { item, size, baseInput(), options, fabricId, bodyId, post, onDone, opener } */
export function openPhotoCopy(ctx) {
  if (open) return open
  if (!cssOnce) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/app/photo/photo.css'; document.head.appendChild(l); cssOnce = true }
  const item = ctx.item === 'shirt' ? 'shirt' : 'tshirt'
  const S = { undo: {}, step: 1, mode: 'flat', scaleKind: 'length', lengthCm: '', ref2: { chestHalf: '', shoulder: '' }, size: SIZES.includes(ctx.size) ? ctx.size : 'M', sizeLen: null, shots: { front: null, back: null }, chartText: '', chart: null, chartSize: null, fromChart: {}, chartDemo: false, swapAsk: false, view: 'front', seam: false, busy: false, result: null, err: '', note: '', run: [], cmp: 50 }
  const root = document.createElement('div')
  root.className = 'pc'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-labelledby', 'pcTitle')
  root.style.cssText = 'position:fixed;inset:0;z-index:70;background:var(--c-bg)'   // PC1b: photo.css가 늦게 와도 처음부터 화면을 덮는다(style.css body > * 보다 우선)
  document.body.appendChild(root)
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)]
  const post = ctx.post, opener = ctx.opener || document.activeElement
  // P 12/15: 선 고치기 계산은 방문자 브라우저 Worker(app/photo/copy-worker.js)에서. 창을 열 때 엔진을 미리 읽어 둔다(사진 고르는 동안). ?photocalc=server = 예전 서버 길만
  const calcMode = new URLSearchParams(location.search).get('photocalc') === 'server' ? 'server' : 'browser'
  let worker = null, warm = null
  const killWorker = () => { try { worker?.terminate() } catch {} worker = null; warm = null }
  const startWorker = () => {
    if (calcMode === 'server' || typeof Worker === 'undefined') return null
    if (!worker) { try { worker = new Worker(new URL('./copy-worker.js', import.meta.url), { type: 'module' }) } catch { worker = null; return null }
      warm = new Promise((ok) => { const f = (e) => { if (e.data?.type === 'warm') { worker?.removeEventListener('message', f); ok(!!e.data.ok) } }; worker.addEventListener('message', f); worker.addEventListener('error', () => ok(false), { once: true }); worker.postMessage({ type: 'warm' }) }) }
    return worker
  }
  startWorker()

  // ---------- 사진 읽기 ----------
  // P4 12/14: 이미 읽은 화소(콜라주 조각 · 다듬은 사진)를 칸에 넣기. 긴 변이 MAX_SIDE보다 크면 줄인다
  function setShot(which, img, name, extra = {}) {
    const c0 = document.createElement('canvas'); c0.width = img.width; c0.height = img.height; c0.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(img.data), img.width, img.height), 0, 0)
    const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k)
    const cv = k === 1 ? c0 : document.createElement('canvas'); if (k < 1) { cv.width = w; cv.height = h; const g = cv.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c0, 0, 0, w, h) }
    const d = cv.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h)
    S.undo[which] = null; S.shots[which] = { name, canvas: cv, img: { width: w, height: h, data: d.data }, a: null, m: null, ...extra }
    S.err = ''; S.canManual = false
  }
  async function readPixels(src, maxSide) { // 파일 → 화소(콜라주를 나누기 전이라 MAX_SIDE의 2배까지 읽는다)
    const bmp = await createImageBitmap(src).catch(() => { throw new Error('이 파일은 사진으로 읽지 못했어요. JPG · PNG로 다시 넣어 주세요.') })
    const k = Math.min(1, maxSide / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * k), h = Math.round(bmp.height * k)
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h)
    return { width: w, height: h, data: g.getImageData(0, 0, w, h).data, w0: bmp.width, h0: bmp.height }
  }
  // N3 12/15 읽을 수 없는 꼴은 받지 않는다(전에는 40px 사진 · 상세페이지 전체 긴 이미지를 그대로 읽어 엉뚱한 치수를 냈다).
  //   작은 사진: 긴 변 240px 미만이면 점 하나가 1cm 넘게 흔들린다(예시 티를 줄여 읽은 시험: 150px 어깨 +2.4cm · 200px +0.8cm). 긴 이미지: 세로가 가로의 2.4배 넘고 앞 · 뒤 두 칸으로도 안 나뉘면 옷 여러 장 · 글이 섞인 상세페이지 전체다
  const MIN_SIDE = 240, TALL = 2.4
  function badShape(raw) {
    if (Math.max(raw.w0, raw.h0) < MIN_SIDE) return `사진이 너무 작아요(${raw.w0}×${raw.h0}px). 긴 변이 ${MIN_SIDE}px 넘는 더 큰 사진을 넣어 주세요.`
    if (raw.h0 > TALL * raw.w0) return '세로로 아주 긴 이미지예요(상세페이지 전체). 옷 한 벌이 보이는 부분만 잘라서 넣어 주세요.'
    return ''
  }
  // 상세페이지 이미지 다듬기(고른 · 끌어 놓은 · 붙여 넣은 사진만, 예시는 그대로): 배경이 고른 이미지일 때 여백 자르기 · 떨어진 글자 지우기, 티는 고스트 마네킹 목
  function pdp(img) {
    const bg = bgStats(img); if (bg.mad > 14) return { img, info: {} }
    const r = prepPdp(img), g = item === 'tshirt' ? ghostPrep(r.img) : { img: r.img, ghost: false }
    return { img: g.img, info: { crop: !!r.crop, cleaned: r.cleaned, ghost: g.ghost } }
  }
  async function loadShot(which, src, name) {
    const bmp = src instanceof Blob ? await createImageBitmap(src).catch(() => { throw new Error('이 파일은 사진으로 읽지 못했어요. JPG · PNG로 다시 넣어 주세요.') }) : await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('사진을 불러오지 못했어요')); im.src = src })
    const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight, k = Math.min(1, MAX_SIDE / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k)
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h
    const c2 = cv.getContext('2d', { willReadFrequently: true }); c2.drawImage(bmp, 0, 0, w, h)
    const d = c2.getImageData(0, 0, w, h)
    S.undo[which] = null; S.shots[which] = { name, canvas: cv, img: { width: w, height: h, data: d.data }, a: null, m: null }
    S.err = ''; S.canManual = false
  }
  // PC2: 사진 한 장 받기(고르기 · 끌어 놓기 · 붙여넣기 공용). 앞을 채운 뒤 뒤가 비어 있으면 초점을 뒤 칸으로 옮겨 다음 붙여넣기가 이어서 들어가게 한다
  // P4 12/14: 한 장이 앞 + 뒤 콜라주면 둘로 나눠 앞 · 뒤 칸에 넣는다. 상세페이지형이면 다듬는다(pdp)
  async function takeFile(which, file, how = '') {
    if (!isImg(file)) { S.err = '사진 파일(JPG · PNG)을 넣어 주세요.'; S.note = ''; render(); return false }
    const pasted = how === 'paste', nm = pasted && (!file.name || /^image\.\w+$/.test(file.name)) ? '붙여넣은 사진' : file.name || '사진'
    try {
      const raw = await readPixels(file, MAX_SIDE * 2), sp = Math.max(raw.w0, raw.h0) < MIN_SIDE ? null : splitCollage(raw)
      if (!sp) { const why = badShape(raw); if (why) throw new Error(why) }
      if (sp) { const a = pdp(sp.parts[0]), b = pdp(sp.parts[1]); setShot('front', a.img, nm + ' (왼쪽)', { prep: a.info }); setShot('back', b.img, nm + ' (오른쪽)', { prep: b.info }); if (sp.axis === 'y') { S.shots.front.name = nm + ' (위)'; S.shots.back.name = nm + ' (아래)' }
        S.note = `한 장에 앞 · 뒤가 함께 있어 둘로 나눠 넣었어요.${checkViews()}` }
      else { const a = pdp(raw), other = S.shots[which === 'front' ? 'back' : 'front'], prev = S.shots[which]
        setShot(which, a.img, nm, { prep: a.info }); const sh = S.shots[which]
        if (other && sameImg(other.img, sh.img)) { S.shots[which] = prev; throw new Error(`${which === 'front' ? '뒤' : '앞'} 칸과 같은 사진이에요. 뒤 사진이 없으면 뒤 칸은 비워 두세요 — 앞면만으로 추정합니다.`) } // 칸에 넣는 크기(긴 변 960)로 줄인 뒤 견준다
        S.note = how ? `${which === 'front' ? '앞' : '뒤'} 사진을 ${pasted ? '붙여 넣었어요' : '넣었어요'} (${sh.img.width}×${sh.img.height}px).${prepNote(a.info)}${which === 'front' && !S.shots.back ? ' 뒤 사진은 없어도 돼요 — 앞면만으로 추정합니다.' : checkViews()}` : '' }
    } catch (e) { S.err = e.message; S.note = '' }
    render()
    const next = how && which === 'front' && S.shots.front && !S.shots.back ? 'back' : which
    root.querySelector(`.pc-drop[data-which="${next}"] .pc-dropb`)?.focus()
    return !S.err
  }
  async function takeFiles(files, how) { // 여러 장을 한 번에(클립보드 · 끌어 놓기): 앞 → 뒤 순서
    try { for (const [i, f] of files.slice(0, 2).entries()) { const raw = await readPixels(f, MAX_SIDE), why = badShape(raw); if (why) throw new Error(`${i + 1}번째 사진: ${why}`); const a = pdp(raw); setShot(i ? 'back' : 'front', a.img, `${how === 'paste' ? '붙여넣은 사진' : f.name || '사진'} ${i + 1}`, { prep: a.info }) }
      S.note = `사진 ${Math.min(2, files.length)}장을 앞 · 뒤에 넣었어요.${files.length > 2 ? ' 세 번째부터는 넣지 않았어요.' : ''}${checkViews()}` } catch (e) { S.err = e.message; S.note = '' }
    render(); $('#pcNext:not(:disabled)')?.focus() || root.querySelector('.pc-drop[data-which="back"] .pc-dropb')?.focus()
  }
  // N3 12/15 같은 사진을 앞 · 뒤에 두 번 넣으면(뒤 칸에 앞 사진) 뒤판 치수 · 뒷목을 앞 사진에서 읽게 된다 → 받지 않는다.
  //   같은 크기에서 7px마다 견줘 RGB 차 합이 30 넘는 점이 0.05% 이하일 때만 같은 사진(합성 티 앞 · 뒤는 목둘레만 달라도 0.3% 안팎이라 걸리지 않음)
  function sameImg(p, q) { if (!p || !q || p.width !== q.width || p.height !== q.height) return false; let bad = 0, n = 0; for (let i = 0; i < p.data.length; i += 4 * 7) { n++; if (Math.abs(p.data[i] - q.data[i]) + Math.abs(p.data[i + 1] - q.data[i + 1]) + Math.abs(p.data[i + 2] - q.data[i + 2]) > 30) bad++ } return n > 0 && bad / n <= 0.0005 }
  const prepNote = (i) => (i.ghost ? ' 마네킹 목 안쪽을 지우고 읽어요.' : i.crop ? ' 여백을 잘라 냈어요.' : '')
  // 앞 · 뒤 판단(두 칸 다 찼을 때): 분명하면 바꿔 넣고 알린다, 애매하면 '앞뒤 바꾸기'를 띄운다
  function checkViews() {
    S.swapAsk = false; S.autoSwap = false
    const f = S.shots.front, b = S.shots.back; if (!f || !b) return ''
    const cue = (sh) => { const a = analyze(sh.img, { item, view: 'front', mode: S.mode }); return a.ok ? viewCues(sh.img, a, item) : { score: 0 } }
    const d = decideViews(cue(f), cue(b))
    if (d.swap && d.sure) { S.shots.front = b; S.shots.back = f; S.undo = {}; S.autoSwap = true; return ' 앞 · 뒤가 바뀌어 보여 바꿔 넣었어요.' }
    if (!d.sure) { S.swapAsk = true; return ' 어느 쪽이 앞인지 확실하지 않아요. 다르면 앞뒤를 바꿔 주세요.' }
    return ''
  }
  const slotFor = (el) => el?.closest?.('.pc-drop')?.dataset.which || (!S.shots.front ? 'front' : !S.shots.back ? 'back' : 'front') // 초점(또는 놓은 자리)이 있는 칸, 없으면 빈 칸 순서대로
  // 클립보드 · 끌어 놓은 것에서 이미지 파일 찾기. 없으면 왜 없는지(주소 글자만 · 다른 파일 · 빈 것)
  function pickImage(dt) {
    if (!dt) return { why: 'none' }
    const fs = []; for (const it of dt.items || []) if (it.kind === 'file' && /^image\//.test(it.type)) { const f = it.getAsFile(); if (f) fs.push(f) }
    if (!fs.length) for (const f of dt.files || []) if (isImg(f)) fs.push(f)
    if (fs.length) return { file: fs[0], files: fs }
    if ((dt.files || []).length) return { why: 'file' }
    let txt = '', html = ''; try { txt = dt.getData('text/uri-list') || dt.getData('text/plain') || ''; html = dt.getData('text/html') || '' } catch { /* 일부 브라우저는 dragover에서 못 읽는다 */ }
    return { why: /^\s*(https?:|data:image|blob:|file:)/i.test(txt) || /<img\b/i.test(html) ? 'url' : txt.trim() ? 'text' : 'none', txt }
  }
  const WHY = { url: "사진 주소(글자)만 들어왔어요. 사진 위에서 오른쪽 클릭 → '이미지 복사'로 복사해 주세요. 이 화면은 바깥 주소에서 사진을 받아 오지 않아요.", file: '사진 파일(JPG · PNG)만 넣을 수 있어요.', text: '글자가 들어왔어요. 사진을 이미지로 복사해 주세요.', none: '클립보드에 사진이 없어요. 사진을 이미지로 복사한 뒤 다시 붙여 넣어 주세요.' }
  const fail = (msg) => { const w = document.activeElement?.closest?.('.pc-drop')?.dataset.which; S.err = msg; S.note = ''; render(); if (w) root.querySelector(`.pc-drop[data-which="${w}"] .pc-dropb`)?.focus() } // 안내만 띄우고 초점은 있던 칸에 둔다
  function onPaste(e) {
    if (S.step !== 1 || S.busy) return
    const got = pickImage(e.clipboardData), inField = e.target?.id === 'pcLen' || !!e.target?.dataset?.ref2 || e.target?.id === 'pcChart'
    if (!got.file && inField && got.why !== 'url') return // 총장 · 치수표 칸에 글자를 붙여 넣는 것은 그대로 둔다
    if (!got.file && got.why === 'text') { const c = parseSizeChart(got.txt); if (c.ok) { e.preventDefault(); e.stopPropagation(); setChart(got.txt); render(); $('#pcChart')?.focus(); return } } // P4: 어디서든 치수표 글자를 붙여 넣으면 치수표 칸으로
    e.preventDefault(); e.stopPropagation()
    if (!got.file) { fail(WHY[got.why]); return }
    if (got.files.length > 1) { takeFiles(got.files, 'paste'); return }
    takeFile(slotFor(inField ? null : document.activeElement), got.file, 'paste')
  }
  function onDrop(e) {
    e.preventDefault(); for (const d of $$('.pc-drop')) d.classList.remove('over')
    if (S.step !== 1 || S.busy) return
    const got = pickImage(e.dataTransfer)
    if (!got.file) { fail(WHY[got.why === 'none' ? 'file' : got.why]); return }
    if (got.files.length > 1) { takeFiles(got.files, 'drop'); return }
    takeFile(slotFor(e.target), got.file, 'drop')
  }
  function analyzeAll() {
    const errs = []
    for (const which of ['front', 'back']) { const sh = S.shots[which]; if (!sh) continue
      sh.a = analyze(sh.img, { item, view: which, mode: S.mode })
      if (!sh.a.ok) errs.push(`${which === 'front' ? '앞' : '뒤'} 사진: ${sh.a.error}`) }
    return errs
  }
  const lengthMm = () => (S.scaleKind === 'length' ? (numIn(S.lengthCm).v ?? 0) * 10 : (S.sizeLen || 0) * 10)
  // N3 12/15 총장 칸이 왜 안 받는지 칸 아래에 적는다(전에는 '윤곽 찾기'만 말없이 꺼졌다). 받는 범위는 그대로(30 초과 120 미만 cm)
  function lenWhy() {
    if (S.scaleKind !== 'length' || String(S.lengthCm).trim() === '') return ''
    const { v, why } = numIn(S.lengthCm); if (why) return why
    if (v <= 0) return '0보다 큰 길이를 넣어 주세요.'
    if (v <= 30) return `총장 ${v}cm는 너무 짧아요. 목옆점에서 밑단까지를 cm로 넣어 주세요(inch라면 cm로 바꿔서).`
    if (v >= 300 && v < 1200) return `mm로 적은 값 같아요. cm로 넣어 주세요(${+(v / 10).toFixed(1)}cm).`
    if (v >= 120) return `총장 ${v}cm는 너무 길어요. 목옆점에서 밑단까지를 cm로 넣어 주세요.`
    return ''
  }
  // P2 12/14 치수 하나 더(선택): 가슴단면 · 어깨너비 가운데 상세페이지에 적힌 것. 둘 다 넣어도 된다. 폰 숙임(원근)과 총장 읽기 오차를 함께 푼다(cv.js measure의 ref2)
  const REF2 = [['chestHalf', '가슴단면', 25, 95, '예) 54'], ['shoulder', '어깨너비', 25, 80, '예) 46']]
  const ref2List = () => REF2.flatMap(([key, , lo, hi]) => { const v = numIn(S.ref2[key]).v; return v != null && v >= lo && v <= hi ? [{ key, mm: v * 10 }] : [] })
  // N3 12/15 넣었는데 쓰지 않는 값(범위 밖 · 숫자 아님)은 조용히 버리지 않고 칸 아래에 알린다
  const ref2Why = () => REF2.flatMap(([key, n, lo, hi]) => { const raw = String(S.ref2[key] ?? '').trim(); if (!raw) return []; const { v, why } = numIn(raw)
    if (why) return [`${n}: ${why}`]; if (v >= lo && v <= hi) return []
    return [`${n} ${v}cm는 쓰지 않아요(${lo}~${hi}cm만).${key === 'chestHalf' && v > hi && v / 2 >= lo && v / 2 <= hi ? ` 가슴둘레라면 반으로 나눠 ${+(v / 2).toFixed(1)}cm로 넣어 주세요.` : v >= 10 * lo && v <= 10 * hi ? ` mm라면 ${+(v / 10).toFixed(1)}cm로 넣어 주세요.` : ''}`] })
  function remeasure() { for (const which of ['front', 'back']) { const sh = S.shots[which]; if (!sh?.a?.ok) continue
      if (sh.a.manual) { const L = sh.a.landmarks; sh.a.contour = contourFromLandmarks(L); sh.m = measure(L, sh.a.contour, { lengthMm: lengthMm(), ref2: ref2List() }); if (L.hemR.conf === 'low' || L.hemL.conf === 'low') sh.m.flags.hemHalf = 'low'; continue } // 직접 찍기: 옮기거나 확인한 점으로 만든 치수만 쓴다
      sh.m = measure(sh.a.landmarks, sh.a.contour, { lengthMm: lengthMm(), tiltDeg: sh.a.tiltDeg, worn: sh.a.worn, sideTop: sh.a.sideTop, detail: sh.a.detail, size: { w: sh.img.width, h: sh.img.height }, ref2: ref2List() }) } } // P1 12/14: size = 치수별 불확실도(±)의 원근 몫 계산에 쓴다
  // PC3: 윤곽을 자동으로 못 찾은 사진(옷이 배경과 구분 안 됨) → 기준점을 직접 찍는 길. 점은 전부 '확인 필요'로 시작한다
  function startManual() { const sh = S.shots.front; if (!sh) return
    sh.a = { ok: true, manual: true, landmarks: manualLandmarks(sh.img.width, sh.img.height, item, 'front'), contour: [], tiltDeg: 0, worn: false, pose: null, warnings: [{ id: 'manual', text: '윤곽을 자동으로 찾지 못해 기준점을 직접 찍는 사진이에요. 점을 옷의 제자리로 옮겨 주세요. 옮긴 점으로 잰 치수만 패턴에 반영해요.' }] }
    S.shots.back = null; S.undo = {}; S.canManual = false; S.err = ''; remeasure(); S.view = 'front'; S.step = 2; render() }
  const hemCurve = () => { const f = S.shots.front, b = S.shots.back; return b?.a?.ok && b.m ? (f.m.hemCurveMm + b.m.hemCurveMm) / 2 : f.m.hemCurveMm }
  const merged = () => { const f = S.shots.front, b = S.shots.back, M = mergePom(f.m, b?.a?.ok ? b.m : null); const hc = hemCurve(); if (item === 'tshirt' && hc >= 12) M.pom.hemCurve = hc; return M }
  const frontOnly = () => !S.shots.back?.a?.ok
  const roundHem = () => item === 'shirt' && !!S.shots.front?.m && hemCurve() >= HEM_ROUND_MM
  const foTag = () => (frontOnly() ? ' <span class="pc-tag" id="pcFrontOnly" title="뒤 사진이 없어 뒤판은 앞 사진의 치수를 그대로 따릅니다">앞면만으로 추정</span>' : '')
  // P4 12/14 치수표 붙여넣기: 고른 사이즈의 총장 · 가슴단면 · 어깨너비를 기존 칸(총장 · 치수 하나 더)에 넣는다. 칸은 그대로 고칠 수 있다.
  //   모르는 이름은 목록으로만 알리고 쓰지 않는다. 단면/둘레가 애매한 값은 넣지 않는다(sizechart.js). 구조 참고(21st, 구조만): Smart Paste Input(@ruixen.ui 19824, 붙여 넣은 긴 글을 읽은 결과 한 줄로)
  function setChart(text, demo = false) {
    S.chartText = text; S.chartDemo = demo
    const c = text.trim() ? parseSizeChart(text) : null; S.chart = c
    if (!c?.ok) { S.chartSize = null; for (const k of Object.keys(S.fromChart)) if (k === 'length') S.lengthCm = ''; else S.ref2[k] = ''; S.fromChart = {}; return } // N3 12/15: 표를 지우거나 못 읽는 표로 바꾸면 앞 표에서 넣은 값도 뺀다(남은 값이 새 표 것처럼 보이지 않게, 손으로 고친 값은 그대로)
    const labels = c.sizes.map((x) => x.label)
    S.chartSize = labels.includes(S.chartSize) ? S.chartSize : S.scaleKind === 'size' && labels.includes(S.size) ? S.size : labels.includes('M') ? 'M' : labels[(labels.length - 1) >> 1]
    applyChart()
  }
  function applyChart() {
    const f = chartFill(S.chart, S.chartSize), prev = S.fromChart; S.fromChart = {}
    if (f.used.length != null) { S.scaleKind = 'length'; S.lengthCm = String(f.used.length); S.fromChart.length = f.used.length } else if (prev.length != null) S.lengthCm = ''
    for (const k of ['chestHalf', 'shoulder']) if (f.used[k] != null) { S.ref2[k] = String(f.used[k]); S.fromChart[k] = f.used[k] } else if (prev[k] != null) S.ref2[k] = ''
  }
  function chartOut() {
    const c = S.chart; if (!c) return ''
    if (!c.ok) return `<p class="pc-note err" id="pcChartOut">${esc(c.error)}</p>`
    const used = Object.entries(S.fromChart).map(([k, v]) => `${SC_NAMES[k]} ${v}`), notes = [...c.notes]
    if (c.unknown.length) notes.push(`모르는 항목은 쓰지 않았어요: ${c.unknown.join(', ')}`)
    return `${c.sizes.length > 1 ? `<div class="seg pc-csizes" role="group" aria-label="치수표 사이즈">${c.sizes.map((z) => `<button type="button" data-csize="${esc(z.label)}" class="${S.chartSize === z.label ? 'on' : ''}" aria-pressed="${S.chartSize === z.label}">${esc(z.label)}</button>`).join('')}</div>` : ''}
      <p class="pc-note" id="pcChartOut">${used.length ? `<b>${esc(S.chartSize)}</b> ${esc(used.join(' · '))} 넣음` : `${esc(S.chartSize)} 사이즈에 쓸 수 있는 값이 없어요`}${notes.length ? `<br>${notes.map(esc).join(' ')}` : ''}</p>`
  }
  async function sizeLength() { // 라벨 사이즈 → 그 사이즈의 표준 총장(기존 /api/size-input, 읽기 전용)
    try { const base = ctx.baseInput(); const r = await post('/api/size-input', { item, input: { ...base, sizeLabel: undefined }, options: ctx.options, size: S.size }); S.sizeLen = r?.ok ? Number(r.input.lengthCm) : null } catch { S.sizeLen = null }
  }

  // ---------- 그리기 ----------
  const STEPS = ['사진', '기준점', '겹쳐 보기']
  function render() {
    const sh = S.shots[S.view] || S.shots.front
    root.innerHTML = `<div class="pc-in">
      <header class="pc-h"><h2 id="pcTitle">사진으로 카피</h2>
        <ol class="pc-steps" aria-label="단계">${STEPS.map((n, i) => `<li class="${i + 1 === S.step ? 'on' : i + 1 < S.step ? 'done' : ''}"${i + 1 === S.step ? ' aria-current="step"' : ''}><em class="t-data">0${i + 1}</em>${n}</li>`).join('')}</ol>
        <button type="button" class="tlink" id="pcClose" aria-label="사진으로 카피 닫기">닫기<kbd>Esc</kbd></button></header>
      <div class="pc-b">${S.step === 1 ? step1() : S.step === 2 ? step2(sh) : step3(sh)}</div>
      <footer class="pc-f"><p class="pc-msg${S.err ? ' err' : ''}" id="pcMsg" role="status" aria-live="polite">${esc(S.err || (S.step === 1 && S.note) || hint())}</p>
        <div class="pc-act">${S.step === 1 && S.shots.front && S.shots.back && (S.swapAsk || S.autoSwap) && !S.busy ? '<button type="button" class="tlink" id="pcSwap">앞뒤 바꾸기</button>' : ''}${S.step === 1 && S.canManual && S.err && !S.busy ? '<button type="button" class="tlink" id="pcManual">기준점 직접 찍기</button>' : ''}${S.step > 1 && !S.busy ? `<button type="button" class="tlink" id="pcBack">${S.step === 3 && S.result ? '기준점 다시 맞추기' : '이전'}</button>` : ''}${primary()}</div></footer></div>`
    wire()
    if (!root.contains(document.activeElement)) (root.querySelector('#pcNext:not(:disabled)') || $('#pcClose'))?.focus() // 다시 그린 뒤 초점이 화면 밖으로 떨어지지 않게
  }
  const hint = () => (S.step === 1 ? '옷과 다른 색 바닥에 펴 놓고 옷 전체가 보이게 찍은 사진이 가장 잘 읽혀요.' : S.step === 2 ? '점이 어긋나 있으면 끌어서 맞춰 주세요. 화살표 키로도 옮길 수 있어요.' : S.busy ? '선을 하나씩 고치고 검증하는 중이에요.' : S.result ? wornNow() ? `입힌 사진이라 빨간 선은 길이만 보여요(총장 · 소매 끝 · 밑단 모양). 폭은 펼쳐 놓고 찍은 사진에서 읽어요. 고친 선 ${S.result.edits}곳은 이력에 한 줄씩 남습니다.` : `빨간 선이 사진을 따라 고친 패턴이에요. 가운데 손잡이를 옮겨 비교해 보세요. 고친 선 ${S.result.edits}곳은 이력에 한 줄씩 남고, 입혔을 때 판정(3D)은 작업실에서 이어집니다.` : '')
  function primary() {
    if (S.step === 1) { const ok = !!S.shots.front && lengthMm() > 300 && lengthMm() < 1200; return `<button type="button" class="solid" id="pcNext"${ok && !S.busy ? '' : ' disabled'}><span>윤곽 찾기</span><kbd>↵</kbd></button>` }
    if (S.step === 2) return `<button type="button" class="solid" id="pcNext"${S.busy ? ' disabled' : ''}><span>패턴에 적용</span><kbd>↵</kbd></button>`
    return `<button type="button" class="solid" id="pcNext"${S.busy || !S.result ? ' disabled' : ''}><span>작업실에서 보기</span><kbd>↵</kbd></button>`
  }
  function dropHtml(which, label, need) {
    const sh = S.shots[which]
    return `<div class="pc-drop${sh ? ' has' : ''}" data-which="${which}"><button type="button" class="pc-dropb" aria-label="${label} 사진 ${sh ? '바꾸기' : '고르기'}">
      <span class="pc-dl"><b>${label}</b><em>${need}</em></span>
      ${sh ? `<span class="pc-thumb"><img alt="${label} 사진 미리보기" src="${sh.canvas.toDataURL('image/jpeg', 0.8)}"></span><span class="pc-fn">${esc(sh.name)}<i>바꾸기</i></span>` : `<span class="pc-empty"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5M7.5 9.5 12 5l4.500 4.500M5 19h14"/></svg><b>사진을 끌어 놓거나 눌러서 고르기</b><span class="pc-paste"><kbd>${PASTE_KEY}</kbd>로 붙여넣기</span><small>JPG · PNG, 이 컴퓨터 안에서만 읽어요</small></span>`}
      </button><input type="file" accept="image/*" hidden tabindex="-1"></div>`
  }
  function step1() {
    const samples = SAMPLES.filter((s) => s.item === item)
    return `<section class="pc-s1"><div class="pc-shots"><div class="pc-drops">${dropHtml('front', '앞', '필수')}${dropHtml('back', '뒤', '선택 · 없으면 앞면만으로 추정')}</div><p class="pc-guide" id="pcGuide">폰을 옷과 수평으로, 조금 멀리서 줌으로 찍어 주세요.</p>
        ${samples.length ? `<div class="pc-g pc-samples"><h3>예시 사진으로 해 보기</h3><div class="pc-sr">${samples.map((s) => `<button type="button" class="pc-sample" data-sample="${s.id}"><img src="${s.front}" alt="" loading="lazy"><span><b>${s.name}</b><small>${s.sub}</small></span></button>`).join('')}</div></div>` : ''}</div>
      <div class="pc-opts">
        ${shirtNote()}
        <div class="pc-g"><h3>놓인 모양</h3><div class="seg" role="group" aria-label="놓인 모양">${[['flat', '펼침'], ['hung', '걸림']].map(([k, n]) => `<button type="button" data-mode="${k}" class="${S.mode === k ? 'on' : ''}" aria-pressed="${S.mode === k}">${n}</button>`).join('')}</div>
          <p class="pc-note">${S.mode === 'flat' ? '바닥에 평평하게 펴 놓은 옷' : '옷걸이에 건 옷 — 폭은 덜 정확해요'}</p></div>
        <div class="pc-g"><h3>크기 기준 <small>숫자 하나</small></h3><div class="seg" role="group" aria-label="크기 기준">${[['length', '총장'], ['size', '라벨 사이즈']].map(([k, n]) => `<button type="button" data-scale="${k}" class="${S.scaleKind === k ? 'on' : ''}" aria-pressed="${S.scaleKind === k}">${n}</button>`).join('')}</div>
          ${S.scaleKind === 'length' ? `<label class="pc-num${S.fromChart.length != null ? ' fc' : ''}"><input id="pcLen" inputmode="decimal" autocomplete="off" value="${esc(S.lengthCm)}" aria-label="총장(cm)" aria-describedby="pcLenNote" placeholder="예) 67"><span>cm</span></label>${lenNote()}`
    : `<div class="seg pc-sizes" role="group" aria-label="라벨 사이즈">${SIZES.map((z) => `<button type="button" data-size="${z}" class="${S.size === z ? 'on' : ''}" aria-pressed="${S.size === z}">${z}</button>`).join('')}</div><p class="pc-note">${S.sizeLen ? `표준 ${S.size} 총장 ${S.sizeLen.toFixed(1)}cm로 봅니다 <span class="pc-tag">표준 치수 가정</span>` : '표준 치수를 읽는 중…'}</p>`}</div>
        <div class="pc-g pc-chart" id="pcChartG"><h3>치수표 <small>선택</small>${S.chartDemo ? ' <span class="pc-tag">예시 치수표</span>' : ''}</h3>
          <textarea id="pcChart" rows="1" spellcheck="false" autocomplete="off" aria-label="치수표 붙여넣기(선택)" placeholder="상세페이지 치수표를 복사해 붙여 넣기">${esc(S.chartText)}</textarea>${chartOut()}</div>
        <div class="pc-g pc-ref2" id="pcRef2"><h3>치수 하나 더 <small>선택 · 넣으면 더 정확해요</small></h3>
          <div class="pc-r2">${REF2.map(([k, n, , , ph]) => `<label class="pc-r2f${S.fromChart[k] != null ? ' fc' : ''}"><span>${n}</span><input data-ref2="${k}" inputmode="decimal" autocomplete="off" value="${esc(S.ref2[k])}" aria-label="${n}(cm, 선택)" placeholder="${ph}"><i>cm</i></label>`).join('')}</div>
          ${ref2Note()}</div>
      </div></section>`
  }
  // N3 12/15 칸 아래 한 줄: 평소에는 원래 설명, 못 받는 값이면 그 이유(.err). 글자를 칠 때마다 이 줄만 바꾼다(초점 유지)
  const lenNote = () => { const w = lenWhy(); return `<p class="pc-note${w ? ' err' : ''}" id="pcLenNote">${esc(w || '목옆점(목과 어깨가 만나는 곳)에서 밑단까지')}</p>` }
  const ref2Note = () => { const w = ref2Why(); return `<p class="pc-note${w.length ? ' err' : ''}" id="pcRef2Note">${esc(w.length ? w.join(' ') : '상세페이지에 적힌 것 하나면 돼요. 어깨너비가 있으면 어깨너비를 넣어 주세요.')}</p>` }
  const swapNote = (id, html) => { const el = $(id); if (el) el.outerHTML = html }
  // PC1b: 셔츠는 깃이 목옆점을 가리고 긴소매는 어깨끝이 흐려 어깨 · 깃을 사진에서 자동으로 옮기지 않는다 → 어느 단계에서나 보이게 알린다
  // PC2: 입힌 사진(마네킹)으로 읽히면 그 안내가 가장 중요하다 → 셔츠 안내 자리에 대신 보인다(안내 목록에서는 뺀다)
  const wornNow = () => S.step > 1 && !!S.shots.front?.a?.worn
  function shirtNote() { if (wornNow()) return '<p class="pc-flag" id="pcWornNote"><b>입힌 사진으로 보여요 — 폭은 반영 안 함</b>입힌 옷의 폭은 반둘레가 아니라 몸통 너비라서, 기장 · 소매 · 밑단 모양만 반영해요. 폭은 펼쳐 놓고 찍은 사진이 필요해요.</p>'
    if (item !== 'shirt') return ''
    const f = S.step > 1 ? S.shots.front : null, estSh = (f?.a?.estimated || []).includes('shoulder'), det = !!(f?.a?.detail?.collar || f?.a?.detail?.cuff) // PC3: 추정으로 읽은 것이 있으면 문구를 그에 맞춘다
    return estSh || det ? `<p class="pc-flag" id="pcShirtNote"><b>셔츠의 ${[estSh && '어깨', det && '깃 · 커프'].filter(Boolean).join(' · ')}는 추정으로만 반영</b>몸판 폭 · 허리 · 밑단 · 기장 · 소매길이는 사진을 따라 고치고, [추정]으로 적힌 값은 작업실에서 한 번 더 확인해 주세요.</p>`
      : '<p class="pc-flag" id="pcShirtNote"><b>셔츠는 어깨 · 깃을 작업실에서 직접 고쳐요</b></p>' }
  function viewTabs() { return S.shots.back?.a?.ok ? `<div class="seg pc-vt" role="group" aria-label="사진">${[['front', '앞'], ['back', '뒤']].map(([k, n]) => `<button type="button" data-view="${k}" class="${S.view === k ? 'on' : ''}" aria-pressed="${S.view === k}">${n}</button>`).join('')}</div>` : '' }
  function pomRows() {
    const M = merged(), order = ['length', 'chestHalf', 'shoulder', 'shoulderSlopeDeg', 'shoulderDrop', 'armholeDepth', 'waistHalf', 'waistPos', 'hemHalf', 'hemCurve', 'sleeveLength', 'cbToCuff', 'bicepsHalf', 'sleeveOpeningHalf', 'neckWidth', 'frontNeckDepth', 'backNeckDrop', 'cuffHeight', 'collarPoint']
    return order.filter((k) => M.pom[k] != null && !(item === 'shirt' && /neck|shoulderDrop/i.test(k))).map((k) => { const deg = /Deg$/.test(k), f = M.flags[k], sp = M.spread[k]
      return `<tr class="${f === 'low' ? 'low' : ''}"><th scope="row">${POM_NAMES[k]}</th><td class="t-data">${k === 'length' ? cm(M.pom[k]) : deg ? M.pom[k].toFixed(1) : cm(M.pom[k])}<small>${deg ? '°' : 'cm'}</small></td><td>${k === 'length' || f === 'given' ? '<span class="pc-tag">넣은 값</span>' : f === 'worn' ? '<span class="pc-tag">입힌 사진 · 반영 안 함</span>' : f === 'low' && S.shots.front.a.pose === 'sleevesDown' && /^(chestHalf|armholeDepth|bicepsHalf|shoulder|shoulderSlopeDeg|shoulderDrop|sleeveLength)$/.test(k) ? '<span class="pc-tag">소매에 가림</span>' : f === 'low' && ['front', 'back'].some((w) => S.shots[w]?.m?.shake?.low?.includes(k)) ? '<span class="pc-tag warn" title="목옆점이 사진에서 흔들려(폰을 숙여 찍은 사진에서 잘 생겨요) 넥 너비를 패턴에 자동으로 넣지 않았어요. 목옆점을 직접 맞추면 반영돼요.">확인 필요</span>' : f === 'low' && ['front', 'back'].some((w) => S.shots[w]?.m?.implaus?.low?.includes(k)) ? '<span class="pc-tag warn" title="어깨너비가 가슴단면보다 너무 넓게 읽혀(어깨끝을 소매 위에서 잡은 것으로 보여요) 어깨에 매인 치수를 패턴에 자동으로 넣지 않았어요. 어깨끝 점 둘을 소매 솔기 위로 옮기면 반영돼요.">확인 필요</span>' : f === 'low' ? '<span class="pc-tag warn">점 확인</span>' : f === 'est' ? '<span class="pc-tag" title="소매와 몸판의 경계(접힘 · 솔기 · 무늬 방향)에서 추정한 값">추정</span>' : sp != null && sp > 15 ? `<span class="pc-tag">앞뒤 ${cm(sp)}cm 차</span>` : !deg && M.unc?.[k] ? `<span class="pc-tag pc-unc" title="사진 한 장에서 생기는 오차 범위예요(정답 사진 10장 중 9장이 이 안). 폰을 숙여 찍은 각도와 윤곽 읽기에서 생깁니다. 옷에서 멀리, 바로 위에서 찍을수록 줄어요.">±${cm(2 * M.unc[k])}</span>` : ''}</td></tr>` }).join('')
  }
  function warnHtml() {
    const ws = []; for (const which of ['front', 'back']) for (const w of S.shots[which]?.a?.warnings || []) if (!ws.some((x) => x.id === w.id) && !(w.id === 'worn' && wornNow())) ws.push(w)
    if (!ws.some((w) => w.id === 'shoulder') && ['front', 'back'].some((w) => S.shots[w]?.m?.implaus)) ws.push({ id: 'shoulder', text: '어깨끝(소매 솔기)이 윤곽에서 보이지 않아요. 어깨끝 점을 솔기 위로 옮겨 주세요.' }) // N3 12/15: 어깨너비 그럴듯함 검사(cv.js)에 걸리면 기존 어깨끝 안내를 같이 띄운다
    { const off = (S.shots.front?.m?.ref2 || []).filter((q) => q.off) // P2: 넣은 숫자끼리 안 맞음(숙임 · 읽기 오차로 설명되는 범위 밖)
      if (off.length) ws.unshift({ id: 'ref2off', text: `넣은 숫자가 서로 안 맞아요. 총장 기준으로 읽으면 ${off.map((q) => { const mm = ref2List().find((r) => r.key === q.key)?.mm ?? 0; return `${POM_NAMES[q.key]} ${cm(mm + q.diffMm)}cm(넣은 값 ${cm(mm)})` }).join(' · ')}예요. 숫자와 잰 자리를 한 번 더 봐 주세요.` }) }
    return ws.length ? `<ul class="pc-warn" aria-label="사진 안내">${ws.map((w) => `<li>${esc(w.text)}</li>`).join('')}</ul>` : ''
  }
  // PC2: 셔츠 디테일 감지 — 읽은 것만 반영하고 못 읽는 것은 '건너뜀'으로 적는다(꾸미지 않음)
  function detHtml() {
    if (item !== 'shirt' || !S.shots.front?.m) return ''
    const hc = hemCurve(), rows = [['밑단', roundHem() ? `라운드 감지 · 가운데가 ${cm(hc)}cm 내려옴` : '직선으로 읽음', roundHem() ? '반영' : '그대로'], ...(() => { const d = S.shots.front.a.detail, k = S.shots.front.m.frame?.k || 0, P = S.shots.front.m.pom, inR = (v, lo, hi) => v >= lo && v <= hi
      const co = d?.collar && P.collarPoint != null ? ['깃', `깃 끝 길이 ${cm(P.collarPoint)}cm · 끝 모양은 읽지 않음`, inR(P.collarPoint, 35, 110) && S.shots.front.m.flags.collarPoint === 'est' ? '추정 반영' : '참고'] : ['깃', '깃 끝을 읽지 못함', '건너뜀']
      const cu = d?.cuff && P.cuffHeight != null ? ['커프', `높이 ${cm(P.cuffHeight)}cm · 모서리 모양은 읽지 않음`, inR(P.cuffHeight, 40, 90) ? '추정 반영' : '참고'] : ['커프', '커프 솔기를 읽지 못함', '건너뜀']
      return [co, cu] })()]
    return `<dl class="pc-det" id="pcDet" aria-label="셔츠 디테일 감지">${rows.map(([k, v, st]) => `<div><dt>${k}</dt><dd>${v}</dd><dd class="st${/반영/.test(st) ? ' on' : ''}">${st}</dd></div>`).join('')}</dl>`
  }
  function step2(sh) {
    return `<section class="pc-s2"><div class="pc-stage"><div class="pc-photo" id="pcPhoto"><canvas id="pcCv" aria-label="${S.view === 'front' ? '앞' : '뒤'} 사진과 찾은 윤곽"></canvas><div class="pc-pts" id="pcPts"></div></div>
        <div class="pc-under">${viewTabs()}<p class="pc-leg"><i class="dot"></i>찾은 점 <i class="dot low"></i>확인이 필요한 점 <i class="ln"></i>옷 윤곽${sh?.a?.boundary?.length ? ' <i class="ln dash"></i>소매 · 몸판 경계(추정)' : ''}</p></div></div>
      <aside class="pc-side pc-fit">${wornNow() ? shirtNote() : ''}<h3>사진에서 읽은 치수 <span class="pc-tag">사진 추정</span>${foTag()}</h3>
        <div class="pc-scroll" tabindex="0" role="group" aria-label="사진에서 읽은 치수 표"><table class="pc-tb"><tbody id="pcPom">${pomRows()}</tbody></table></div>
        ${sh?.a?.manual ? '<button type="button" class="tlink pc-asis" id="pcAsIs">지금 점 자리 그대로 쓰기</button>' : ''}
        <div class="pc-seam"><button type="button" class="pc-check" id="pcSeam" role="switch" aria-checked="${S.seam}"><i aria-hidden="true"></i>절개선 · 패널이 있는 옷이에요</button>
          ${S.seam ? '<p class="pc-note" id="pcSeamNote">절개선을 따라 조각을 나누는 기능은 다음 단계예요. 지금은 바깥 실루엣(옆선 · 밑단 · 어깨 · 소매)만 따라갑니다.</p>' : ''}</div>
        ${detHtml()}${wornNow() ? '' : shirtNote()}${warnHtml()}
      </aside></section>`
  }
  const ST = { applied: '고침', stopped: '한계에서 멈춤', same: '같음', skip: '건너뜀', none: '—', failed: '안 됨', info: '참고' }
  function step3() {
    const r = S.result
    const runList = `<ol class="pc-run" aria-label="선 고치기 진행">${S.run.map((s) => `<li class="${s.status}"><b>${esc(s.name)}</b><span>${esc(s.label || s.text || ST[s.status] || '')}</span>${s.stopped ? `<small>${esc(s.stopped.reason || '')}</small>` : ''}</li>`).join('')}${S.busy ? '<li class="wait"><b>…</b><span>다음 선 계산 중</span></li>' : ''}</ol>`
    if (!r) return `<section class="pc-s3"><div class="pc-stage"><div class="pc-photo" id="pcPhoto"><canvas id="pcCv"></canvas></div></div><aside class="pc-side"><h3>선 고치기</h3>${runList}</aside></section>`
    const v = r.verify.summary, vf = r.verify.fails || []
    return `<section class="pc-s3"><div class="pc-stage"><div class="pc-photo pc-cmp" id="pcPhoto"><canvas id="pcCv" aria-label="사진"></canvas><canvas id="pcOv" aria-label="사진 위에 겹친 패턴 윤곽"></canvas><i class="pc-bar" id="pcBar" aria-hidden="true"></i>
          <input type="range" id="pcRange" min="0" max="100" value="${S.cmp}" aria-label="사진과 패턴 비교 위치"></div>
        <div class="pc-under">${viewTabs()}<p class="pc-leg" id="pcLeg3">${wornNow() ? '<i class="ln red"></i>패턴의 길이 선(총장 · 소매 끝 · 밑단) <i class="ln"></i>사진 윤곽 <b class="pc-tag" id="pcWidthNote">폭은 펼친 사진에서</b>' : '<i class="ln red"></i>고친 패턴(펼친 모양) <i class="ln"></i>사진 윤곽'}</p></div></div>
      <aside class="pc-side pc-fit"><div class="pc-ver"><h3>검증기 판정</h3>${v ? `<dl class="pc-score"><div><dt>통과</dt><dd class="t-data">${v.pass}</dd></div><div><dt>경고</dt><dd class="t-data">${v.warn}</dd></div><div class="${v.fail ? 'bad' : ''}"><dt>실패</dt><dd class="t-data">${v.fail}</dd></div></dl><p class="pc-sr-only">통과 ${v.pass} · 경고 ${v.warn} · 실패 ${v.fail}</p>` : '<p class="t-data">판정 없음</p>'}
          ${vf.length ? `<p class="pc-note">${vf.every((f) => /^P4\.|^X2\./.test(f.id)) ? `실패 ${vf.length}건은 모두 표준 M 기준값과의 대조예요. 표준과 다른 옷을 카피하면 벗어나는 항목입니다(제작 가능 판정 실패는 0).` : vf.filter((f) => !/^P4\.|^X2\./.test(f.id)).slice(0, 3).map((f) => esc(f.name)).join(' / ')}</p>` : ''}</div>
        ${shirtNote()}
        <h3>사진과 패턴의 차이 <span class="pc-tag">사진 추정</span>${foTag()}</h3>
        <div class="pc-scroll" tabindex="0" role="group" aria-label="사진과 패턴의 차이 표"><table class="pc-tb pc-diff"><thead><tr><th scope="col">치수</th><th scope="col">사진</th><th scope="col">패턴</th><th scope="col">차이</th><th scope="col">선</th></tr></thead><tbody>${r.rows.filter((x) => !(item === 'shirt' && /neck/i.test(x.key))).map((x) => { const deg = x.unit === '°', f = (n) => (n == null ? '—' : deg ? n.toFixed(1) : cm(n)), d = x.diff
      return `<tr class="${x.status}"${x.reason ? ` title="${esc(x.reason)}"` : ''}><th scope="row">${x.name}</th><td class="t-data">${f(x.photo)}</td><td class="t-data">${f(x.result)}</td><td class="t-data">${d == null ? '—' : ((t) => (+t === 0 ? '' : d > 0 ? '+' : '−') + t)(deg ? Math.abs(d).toFixed(1) : cm(Math.abs(d)))}</td><td>${ST[x.status] || ''}${x.flag === 'est' && /applied|stopped|same/.test(x.status) ? ' · 추정' : ''}</td></tr>` }).join('')}</tbody></table></div>
        ${r.stopped ? `<ul class="pc-warn">${r.steps.filter((s) => s.status === 'stopped').map((s) => `<li><b>${esc(s.name)}</b> ${esc(s.stopped.reason || '검증 한계에서 멈춤')}</li>`).join('')}</ul>` : ''}
        ${r.notes.length ? `<ul class="pc-warn">${r.notes.map((n) => `<li>${esc(n.text)}</li>`).join('')}</ul>` : ''}
      </aside></section>`
  }

  // ---------- 사진 판 ----------
  function fitCanvas(cv, sh) {
    const box = $('#pcPhoto'), bw = box.clientWidth, bh = box.clientHeight, k = Math.min(bw / sh.img.width, bh / sh.img.height), w = Math.round(sh.img.width * k), h = Math.round(sh.img.height * k), dpr = Math.min(2, window.devicePixelRatio || 1)
    for (const c of [cv, $('#pcOv')].filter(Boolean)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = w + 'px'; c.style.height = h + 'px'; c.style.left = Math.round((bw - w) / 2) + 'px'; c.style.top = Math.round((bh - h) / 2) + 'px' }
    return { k, w, h, dpr, ox: Math.round((bw - w) / 2), oy: Math.round((bh - h) / 2) }
  }
  function strokePoly(g, pts, k, color, lw, close = true) { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0] * k, p[1] * k) : g.moveTo(p[0] * k, p[1] * k))); if (close) g.closePath(); g.lineWidth = lw; g.strokeStyle = color; g.lineJoin = 'round'; g.stroke() }
  let geo = null
  function drawPhoto() {
    const sh = S.shots[S.view] || S.shots.front, cv = $('#pcCv'); if (!cv || !sh) return
    geo = fitCanvas(cv, sh)
    const g = cv.getContext('2d'); g.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0); g.clearRect(0, 0, geo.w, geo.h); g.drawImage(sh.canvas, 0, 0, geo.w, geo.h)
    if (sh.a?.contour?.length) { strokePoly(g, sh.a.contour, geo.k, 'rgba(0,0,0,.55)', 3); strokePoly(g, sh.a.contour, geo.k, '#fff', 1.2) }
    if (S.step === 2) for (const b of sh.a?.boundary || []) { g.save(); g.setLineDash([5, 4]); strokePoly(g, b, geo.k, 'rgba(0,0,0,.6)', 3, false); strokePoly(g, b, geo.k, '#fff', 1.2, false); g.restore() } // PC3: 추정한 소매 · 몸판 경계
    if (S.step === 2) placePoints(sh)
    if (S.step === 3 && S.result) drawOverlay(sh)
  }
  // P3 12/14 기준점 되돌리기: 사진 한 장(앞 · 뒤)마다 따로. 끌기 한 번 = 한 칸(놓을 때), 화살표 연타 = 500ms 묶어 한 칸. 앱 패턴 이력(⌘Z)과는 따로 돈다
  const sideKey = () => (S.shots[S.view] ? S.view : 'front')
  const stk = (w) => (S.undo[w] ||= { u: [], r: [] })
  const snapL = (sh) => JSON.stringify(sh.a.landmarks)
  let burst = null
  const beginEdit = (hold) => { const w = sideKey(), sh = S.shots[w]; if (!sh?.a?.landmarks) return; if (burst && burst.which !== w) commitEdit(); if (!burst) burst = { which: w, before: snapL(sh), timer: 0 }; clearTimeout(burst.timer); if (hold) burst.timer = setTimeout(commitEdit, 500) }
  function commitEdit() { if (!burst) return; clearTimeout(burst.timer); const { which, before } = burst; burst = null; const sh = S.shots[which]; if (sh?.a?.landmarks && snapL(sh) !== before) { const s = stk(which); s.u.push(before); s.r = [] } }
  function stepUndo(redo) {
    commitEdit(); const w = sideKey(), sh = S.shots[w]; if (!sh?.a?.landmarks) return false
    const s = stk(w), from = redo ? s.r : s.u, to = redo ? s.u : s.r; if (!from.length) return false
    to.push(snapL(sh)); const saved = JSON.parse(from.pop()), L = sh.a.landmarks, fk = document.activeElement?.dataset?.k
    for (const k of Object.keys(L)) if (saved[k]) Object.assign(L[k], saved[k])
    remeasure(); drawPhoto(); const t = $('#pcPom'); if (t) t.innerHTML = pomRows()
    if (fk) root.querySelector(`.pc-pt[data-k="${fk}"]`)?.focus()
    return true }
  // N4 12/15 스마트 가이드: 끄는 점이 같은 사진의 다른 기준점과 가로 · 세로가 화면 6px 안이면 그 값에 붙고 두 점을 잇는 빨간 선이 보인다. 좌우 짝(…L ↔ …R)을 먼저.
  // Alt(⌥)를 누른 동안 · 화살표 키는 붙지 않는다. 사진 밖으로 못 나가는 한계(clamp)가 먼저: 한계에 걸려 값이 바뀌면 그 축은 붙지 않은 것으로 본다
  const SNAP_PX = 6, pairOf = (k) => (/L$/.test(k) ? k.slice(0, -1) + 'R' : /R$/.test(k) ? k.slice(0, -1) + 'L' : null)
  function snapPt(L, k, x, y) {
    const t = SNAP_PX / geo.k, pk = pairOf(k); let bx = null, by = null
    const better = (b, d, pr) => !b || (pr && !b.pr) || (pr === b.pr && d < b.d)
    for (const [o, p] of Object.entries(L)) {
      if (o === k || !Number.isFinite(p?.x) || !Number.isFinite(p?.y)) continue
      const pr = o === pk, dx = Math.abs(p.x - x), dy = Math.abs(p.y - y)
      if (dx <= t && better(bx, dx, pr)) bx = { k: o, v: p.x, d: dx, pr }
      if (dy <= t && better(by, dy, pr)) by = { k: o, v: p.y, d: dy, pr }
    }
    return { x: bx ? bx.v : x, y: by ? by.v : y, gx: bx, gy: by }
  }
  function drawGuides(box, L, k, s) {
    box.querySelector('.pc-snap')?.remove()
    const p = L[k]; if (!s || !p) return
    const gx = s.gx && p.x === s.gx.v ? s.gx : null, gy = s.gy && p.y === s.gy.v ? s.gy : null   // 사진 끝 한계에 걸려 값이 바뀐 축은 버린다
    if (!gx && !gy) return
    const K = geo.k, f = (n) => (n * K).toFixed(1), r = 3, X = (a, b) => `<line x1="${(a - r).toFixed(1)}" y1="${(b - r).toFixed(1)}" x2="${(a + r).toFixed(1)}" y2="${(b + r).toFixed(1)}"/><line x1="${(a - r).toFixed(1)}" y1="${(b + r).toFixed(1)}" x2="${(a + r).toFixed(1)}" y2="${(b - r).toFixed(1)}"/>`
    const seg = (g, ax) => { const q = L[g.k]; return `<line data-axis="${ax}" data-to="${g.k}"${g.pr ? ' data-pair=""' : ''} x1="${f(q.x)}" y1="${f(q.y)}" x2="${f(p.x)}" y2="${f(p.y)}"/>${X(q.x * K, q.y * K)}` }
    box.insertAdjacentHTML('afterbegin', `<svg class="pc-snap" aria-hidden="true" width="${geo.w}" height="${geo.h}">${gx ? seg(gx, 'x') : ''}${gy ? seg(gy, 'y') : ''}${X(p.x * K, p.y * K)}</svg>`)
  }
  function placePoints(sh) {
    const box = $('#pcPts'); if (!box) return
    box.style.left = geo.ox + 'px'; box.style.top = geo.oy + 'px'; box.style.width = geo.w + 'px'; box.style.height = geo.h + 'px'
    const L = sh.a.landmarks
    const shaky = (k) => (/^hps[LR]$/.test(k) && !!sh.m?.shake?.low?.includes('neckWidth')) || (/^sh[LR]$/.test(k) && L[k].conf !== 'user' && !!sh.m?.implaus) // P5: 넥 너비가 흔들려 확인 필요면 목옆점 둘을 '확인이 필요한 점'으로 보인다(점 자체의 conf는 그대로) · N3: 어깨너비가 가슴보다 너무 넓게 읽히면 어깨끝 둘도
    box.innerHTML = Object.entries(L).map(([k, p]) => `<button type="button" class="pc-pt ${shaky(k) ? 'low' : p.conf}" data-k="${k}" style="left:${(p.x * geo.k).toFixed(1)}px;top:${(p.y * geo.k).toFixed(1)}px" aria-label="${NAMES[k] || k}${p.conf === 'low' || shaky(k) ? ' — 확인 필요' : ''}. 화살표 키로 옮기기"><span>${NAMES[k] || k}</span></button>`).join('')
    for (const b of box.querySelectorAll('.pc-pt')) {
      const k = b.dataset.k
      const move = (x, y) => { const p = L[k]; p.x = Math.max(0, Math.min(sh.img.width, x)); p.y = Math.max(0, Math.min(sh.img.height, y)); p.conf = 'user'; b.style.left = (p.x * geo.k).toFixed(1) + 'px'; b.style.top = (p.y * geo.k).toFixed(1) + 'px'; b.className = 'pc-pt user'; remeasure(); const t = $('#pcPom'); if (t) t.innerHTML = pomRows(); for (const o of box.querySelectorAll('.pc-pt[data-k^="hps"], .pc-pt[data-k^="sh"]')) if (o !== b) o.className = `pc-pt ${shaky(o.dataset.k) ? 'low' : L[o.dataset.k].conf}` }
      b.onpointerdown = (e) => { e.preventDefault(); commitEdit(); beginEdit(false); b.setPointerCapture(e.pointerId); b.focus(); const r = box.getBoundingClientRect(); b.classList.add('drag')
        let last = null
        const go = (cx, cy, alt) => { last = { cx, cy }; const x = (cx - r.left) / geo.k, y = (cy - r.top) / geo.k, s = alt ? null : snapPt(L, k, x, y); move(s ? s.x : x, s ? s.y : y); drawGuides(box, L, k, s) }
        const altKey = (ev) => { if (ev.key === 'Alt' && last) { ev.preventDefault(); go(last.cx, last.cy, ev.type === 'keydown') } } // N4: 끄는 중 Alt를 누르고 떼면 바로 스냅 끄기 · 켜기
        document.addEventListener('keydown', altKey, true); document.addEventListener('keyup', altKey, true)
        b.onpointermove = (ev) => go(ev.clientX, ev.clientY, ev.altKey)
        b.onpointerup = b.onpointercancel = () => { b.onpointermove = null; document.removeEventListener('keydown', altKey, true); document.removeEventListener('keyup', altKey, true); b.classList.remove('drag'); drawGuides(box, L, k, null); commitEdit() } }
      b.onkeydown = (e) => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); beginEdit(true); const st = (e.shiftKey ? 6 : 1) / geo.k; move(L[k].x + d[0] * st, L[k].y + d[1] * st) }
    }
  }
  function drawOverlay(sh) {
    const ov = $('#pcOv'); if (!ov || !sh.m?.frame) return
    const g = ov.getContext('2d'); g.setTransform(geo.dpr, 0, 0, geo.dpr, 0, 0); g.clearRect(0, 0, geo.w, geo.h)
    const F = S.result.flat, map = (p) => toPhoto(sh.m.frame, p), out = F.outline.map(map)
    if (wornNow()) { // PC3: 입힌 사진은 폭이 몸통 너비라 패턴 윤곽을 겹치면 어긋나 보인다 → 길이 선(총장 · 소매 끝 · 밑단 모양)만 그린다
      const red = getComputedStyle(root).getPropertyValue('--c-red').trim() || '#e10600', La = F.landmarks, fr = sh.m.frame, P = sh.a.landmarks
      const inv = (p) => { const u = p.x * fr.ca + p.y * fr.sa, v = -p.x * fr.sa + p.y * fr.ca; return [(u - fr.ox) * fr.k, (v - fr.oy) * fr.k] } // 사진 픽셀 → 옷 좌표(mm)
      const hx = Math.max(Math.abs(La.hemR[0]), Math.abs(La.hemL[0])) + 1, hy = Math.min(La.hemR[1], La.hemL[1]) - 0.5, pR = inv(P.hemR), pL = inv(P.hemL), sx = (pR[0] - pL[0]) / (La.hemR[0] - La.hemL[0]), mx = (pR[0] + pL[0]) / 2
      // 밑단: 패턴 밑단의 높이와 곡선 모양을 사진 속 밑단 폭에 맞춰 놓는다(가로는 사진, 세로는 패턴) · 소매 끝: 사진 소매 방향으로 패턴의 '뒷중심 → 소매 끝' 거리만큼 간 자리
      const hem = F.outline.filter((p) => p[1] >= hy && Math.abs(p[0]) <= hx).sort((a, b) => a[0] - b[0]).map((p) => [mx + p[0] * sx, p[1]]), yB = Math.max(...hem.map((p) => p[1]))
      const line = (pts) => { const q = pts.map(map); strokePoly(g, q, geo.k, 'rgba(0,0,0,.5)', 4.5, false); strokePoly(g, q, geo.k, red, 2.2, false); return q }
      const tag = (q, text, dx = 8, dy = -8) => { g.font = '12px ' + (getComputedStyle(root).getPropertyValue('--sans').trim() || 'sans-serif'); const x = Math.max(8, Math.min(geo.w - g.measureText(text).width - 8, q[0] * geo.k + dx)), y = Math.max(16, Math.min(geo.h - 8, q[1] * geo.k + dy)), tw = g.measureText(text).width; g.fillStyle = '#0b0b0b'; g.fillRect(x - 6, y - 13, tw + 12, 18); g.fillStyle = '#f2f2ef'; g.fillText(text, x, y) }
      const top = line([[mx - 22, 0], [mx + 22, 0]]); line([[mx, 0], [mx, yB]]); const hq = line(hem)
      const cuffs = [['cuffTopR', 'cuffBotR'], ['cuffTopL', 'cuffBotL']].filter(([a, b]) => La[a] && P[a] && P[b]).map(([a, b]) => { const t = inv(P[a]), bo = inv(P[b]), r = Math.hypot(La[a][0], La[a][1]), l = Math.hypot(t[0], t[1]) || 1, c = [(t[0] / l) * r, (t[1] / l) * r], d = [bo[0] - t[0], bo[1] - t[1]]; return line([[c[0] - 0.25 * d[0], c[1] - 0.25 * d[1]], [c[0] + 1.25 * d[0], c[1] + 1.25 * d[1]]]) })
      tag(top[1], `총장 ${cm(yB)}cm`); tag(hq[hq.length - 1], '밑단', 8, 4); if (cuffs[0]) tag(cuffs[0][0], '소매 끝', 10, -6)
      setCmp(S.cmp); return }
    g.beginPath(); out.forEach((p, i) => (i ? g.lineTo(p[0] * geo.k, p[1] * geo.k) : g.moveTo(p[0] * geo.k, p[1] * geo.k))); g.closePath(); g.fillStyle = 'rgba(255,255,255,.16)'; g.fill()
    strokePoly(g, out, geo.k, 'rgba(0,0,0,.5)', 4); strokePoly(g, out, geo.k, getComputedStyle(root).getPropertyValue('--c-red').trim() || '#e10600', 2)
    if (S.view === 'front' && F.neckFront?.length > 1) strokePoly(g, F.neckFront.map(map), geo.k, getComputedStyle(root).getPropertyValue('--c-red').trim() || '#e10600', 1.4, false)
    setCmp(S.cmp)
  }
  function setCmp(v) { S.cmp = v; const ov = $('#pcOv'), bar = $('#pcBar'); if (!ov) return; ov.style.clipPath = `inset(0 0 0 ${v}%)`; if (bar) bar.style.left = `calc(${ov.style.left} + ${(geo.w * v) / 100}px)` }

  // ---------- 진행 ----------
  async function goAnalyze() {
    S.busy = true; S.err = ''; S.backErr = null; render() // N3 12/15: 앞서 실패한 뒤 사진 안내가 사진을 바꾼 뒤에도 남지 않게
    await new Promise((r) => setTimeout(r, 30)) // 버튼 상태를 먼저 그리고 계산
    if (S.scaleKind === 'size' && !S.sizeLen) await sizeLength()
    const errs = analyzeAll()
    S.busy = false
    if (!S.shots.front.a.ok) { S.err = errs[0]; S.canManual = !!S.shots.front.a.noObject; render(); if (S.canManual) $('#pcManual')?.focus(); return }
    S.canManual = false
    if (S.shots.back && !S.shots.back.a.ok) S.backErr = errs.find((e) => e.startsWith('뒤'))
    remeasure(); S.view = 'front'; S.step = 2; render()
    if (S.backErr) { $('#pcMsg').textContent = `${S.backErr} 앞 사진만으로 진행합니다.` }
  }
  async function goApply() {
    S.busy = true; S.err = ''; S.result = null; S.run = []; S.step = 3; render(); drawPhoto()
    ctx.live?.(false) // P 12/15: 고치는 동안 뒤 화면이 버전마다 상태 · 검증 · 부품을 다시 받지 않게(끝나면 한 번)
    try {
      const M = merged(), f = S.shots.front, base = ctx.baseInput()
      const hemApplied = roundHem(), opts = hemApplied ? { ...(ctx.options || {}), hemStyle: 'curved' } : ctx.options // PC2: 라운드 밑단이 읽히면 셔츠 옵션(S1 hemStyle)으로 반영
      if (ctx.bodyId) await post('/api/body', { bodyId: ctx.bodyId })
      const c = await post('/api/create', item === 'shirt' ? { item: 'shirt', input: base, options: opts, fabricId: ctx.fabricId, label: hemApplied ? '사진 카피 기준(표준 패턴 · 라운드 밑단)' : '사진 카피 기준(표준 패턴)' } : { input: base, fabricId: ctx.fabricId, label: '사진 카피 기준(표준 패턴)' })
      if (!c.ok) throw new Error((c.errors || [c.ask]).join(' / '))
      S.created = true // 기준 패턴이 만들어졌다(뒤에서 멈춰도 닫을 때 작업실이 그 패턴을 읽게)
      // P 12/15 속도: 버전이 바뀌지 않는 동안 같은 읽기(상태 · 핸들 · 끌기 미리보기)는 한 번만 묻는다(확정 · 되돌리기 때 비움). 상태는 패턴 · 입력만(?lite=1).
      //   서버가 잠깐 502 · 연결 끊김이면 읽기만 두 번 더 묻고, 그래도 안 되면 그 선을 '계산되지 않음'으로 적지 않고 전체를 멈춘다(fatal → 아래 catch가 이유를 보인다)
      const memo = new Map(), clear = () => memo.clear()
      const fatal = (m) => Object.assign(new Error(m), { fatal: true })
      const call = async (u, body, retry) => {
        for (let a = 0; ; a++) {
          let r = null, why = ''
          try { r = await fetch(u, body === undefined ? undefined : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }) } catch (e) { why = '서버에 닿지 못했어요' }
          if (r && r.status < 500) { try { return await r.json() } catch { why = '서버 응답을 읽지 못했어요' } } else if (r) why = `서버 응답 ${r.status}`
          if (a >= retry) throw fatal(`${why} — 잠시 뒤 다시 적용해 주세요`)
          await new Promise((ok) => setTimeout(ok, 1000 * (a + 1)))
        }
      }
      const once = (k, f) => { if (!memo.has(k)) memo.set(k, f().catch((e) => { memo.delete(k); throw e })); return memo.get(k) }
      const io = {
        state: () => once('state', async () => { const s = await call('/api/state?lite=1', undefined, 2); if (!s?.garment) throw fatal('서버의 패턴이 사라졌어요(서버가 다시 시작됨)'); return s }),
        handles: () => once('handles', async () => (await call('/api/handles', undefined, 2)).handles || []),
        preview: async (input) => { const r = await call('/api/preview', { input, item, options: opts, fabricId: ctx.fabricId, lite: true }, 2); if (!r.ok) throw new Error((r.errors || ['그려지지 않음']).join(' / ')); return r.garment },
        drag: (d) => (d.commit ? call('/api/drag', d, 0) : once('drag ' + JSON.stringify(d), () => call('/api/drag', d, 2))),
        apply: (input, label) => { clear(); return call('/api/apply', { input, label: /^사진 카피/.test(label || '') ? label : `사진 카피: ${label}` }, 0).finally(clear) },
        undo: () => { clear(); return call('/api/undo', {}, 0).finally(clear) },
      }
      const q = { item, pom: M.pom, flags: M.flags, side: f.m.side, hemCurveMm: hemCurve(), pose: f.a.pose, hemRoundApplied: hemApplied }
      const onStep = (s) => { if (s.status !== 'none') { S.run.push(s); const ol = $('.pc-run'); if (ol) { const li = document.createElement('li'); li.className = s.status; li.innerHTML = `<b>${esc(s.name)}</b><span>${esc(s.label || s.text || ST[s.status] || '')}</span>${s.stopped ? `<small>${esc(s.stopped.reason || '')}</small>` : ''}`; ol.insertBefore(li, ol.lastElementChild) } } }
      // 1) 브라우저 Worker: 같은 엔진 · 같은 인자로 고리를 돌리고, 확정 · 되돌리기 순서를 한 요청(/api/photo/replay)으로 서버에 재생한다.
      //    Worker를 못 쓰거나(구형 브라우저 · 모듈 읽기 실패) 계산 중 예외면 아직 서버에 아무것도 쓰지 않았으므로 2) 예전 서버 길로 다시 한다. 재생 실패는 숨기지 않고 오류로 보인다
      let r = null
      const snap = startWorker() && (await warm) ? await call('/api/state?lite=1', undefined, 2) : null
      if (snap?.ctx && !snap.ctx.parts && snap.ctx.item === item) {
        const w = await new Promise((ok) => {
          const h = (e) => { const d = e.data || {}; if (d.type === 'step') onStep(d.s); else if (d.type === 'done' || d.type === 'error') { worker.removeEventListener('message', h); ok(d) } }
          worker.addEventListener('message', h); worker.addEventListener('error', (e) => ok({ type: 'error', error: e.message || 'Worker 오류' }), { once: true })
          worker.postMessage({ type: 'run', snap: { ...snap.ctx, input: snap.input }, q, previewItem: item, previewOptions: opts, previewFabricId: ctx.fabricId })
        })
        if (w.type === 'done' && w.r?.ok) {
          const rp = await call('/api/photo/replay', { from: snap.ctx.v, ops: w.ops }, 0)
          if (!rp.ok) throw new Error(rp.ask || '서버에 결과를 쓰지 못했어요')
          if (JSON.stringify(rp.input) !== JSON.stringify(w.r.input)) throw new Error('브라우저 계산과 서버에 쓴 패턴이 달라요') // 지어내지 않음: 다르면 멈춘다
          r = w.r; S.calc = { where: 'browser', ms: w.ms, ops: w.ops.length }
        } else if (w.type === 'done') r = w.r
        else { console.warn('[photo] 브라우저 계산 실패 → 서버 길', w.error); killWorker(); S.run = []; render(); drawPhoto() }
      }
      if (!r) { r = await photoCopy(io, { ...q, onStep }); S.calc = { where: 'server' } }
      if (!r.ok) throw new Error(r.ask || '사진 카피를 끝내지 못했어요')
      S.result = r; S.created = true
    } catch (e) { S.err = `패턴에 적용하지 못했어요(${e.message}).`; S.step = 2 }
    ctx.live?.(true)
    S.busy = false; render()
  }
  function close(done) {
    if (S.busy) return
    killWorker()
    document.removeEventListener('keydown', onDocKey, true); document.removeEventListener('paste', onPaste, true); window.removeEventListener('resize', onResize); window.removeEventListener('popstate', onPop)
    root.remove(); open = null
    if (done || S.created) ctx.onDone?.({ created: !!S.created, goWork: !!done })
    else opener?.focus?.()
  }
  function onKey(e) {
    // P3 12/14: 사진 안에서 ⌘Z / Ctrl+Z 되돌리기 · ⇧⌘Z / Ctrl+Shift+Z / Ctrl+Y 다시 하기. 앱 패턴 이력으로 새지 않게 항상 여기서 막는다. 숫자 칸(글자 입력)은 브라우저 기본 되돌리기를 그대로 둔다
    if ((e.metaKey || e.ctrlKey) && !e.altKey && (e.key.toLowerCase() === 'z' || (e.ctrlKey && !e.metaKey && e.key.toLowerCase() === 'y'))) {
      e.stopPropagation(); if (/^(INPUT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable) return
      e.preventDefault(); if (S.step === 2) stepUndo(e.shiftKey || e.key.toLowerCase() === 'y'); return }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(false); return }
    if (e.key === 'Enter' && !e.isComposing && !/^(BUTTON|A|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'range') { const b = $('#pcNext'); if (b && !b.disabled) { e.preventDefault(); b.click() } return }
    if (e.key === 'Tab') { // 초점 가두기
      const f = $$('button:not([disabled]), input:not([hidden]):not([disabled]), [tabindex]:not([tabindex="-1"])').filter((x) => x.offsetParent !== null)
      if (!f.length) return
      const a = document.activeElement, first = f[0], last = f.at(-1)
      if (!root.contains(a)) { e.preventDefault(); first.focus() } else if (e.shiftKey && a === first) { e.preventDefault(); last.focus() } else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus() }
    }
    e.stopPropagation() // 뒤 화면의 단축키(숫자 · 화살표 · 스페이스)가 반응하지 않게
  }
  // 초점이 화면 밖(body)에 있을 때도 Esc · Tab이 먹게: 문서 캡처 단계에서 받아 안으로 넘긴다. 안에 있을 때는 요소 자신의 키 처리(점 옮기기 등)가 먼저 돈 뒤 root에서 받는다
  const onDocKey = (e) => { if (!root.contains(e.target)) onKey(e) }
  // N3 12/15 뒤로가기: 앱은 뒤 화면(시작 단계)만 옮기고 이 창은 그 위에 떠 있었다 → 뒤로가기도 닫기로 본다(계산 중이면 그대로 둔다)
  const onPop = () => { if (!S.busy) close(false) }
  let rz = 0
  const onResize = () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (S.step > 1) drawPhoto() }) }

  function wire() {
    $('#pcClose').onclick = () => close(false)
    const back = $('#pcBack'); if (back) back.onclick = () => { S.err = ''; S.step = S.step === 3 ? 2 : 1; if (S.step < 3) { S.result = null } render() }
    const man = $('#pcManual'); if (man) man.onclick = () => startManual()
    const asis = $('#pcAsIs'); if (asis) asis.onclick = () => { const sh = S.shots.front; for (const p of Object.values(sh.a.landmarks)) p.conf = 'user'; remeasure(); render(); $('#pcNext')?.focus() }
    const next = $('#pcNext'); if (next) next.onclick = () => (S.step === 1 ? goAnalyze() : S.step === 2 ? goApply() : close(true))
    if (S.step === 1) {
      for (const d of $$('.pc-drop')) { const which = d.dataset.which, inp = d.querySelector('input'), btn = d.querySelector('.pc-dropb')
        btn.onclick = () => inp.click(); inp.onchange = () => { if (inp.files[0]) takeFile(which, inp.files[0], 'pick') } }
      for (const b of $$('[data-mode]')) b.onclick = () => { S.mode = b.dataset.mode; render(); root.querySelector(`[data-mode="${S.mode}"]`).focus() }
      for (const b of $$('[data-scale]')) b.onclick = async () => { S.scaleKind = b.dataset.scale; if (S.scaleKind === 'size') delete S.fromChart.length; render(); root.querySelector(`[data-scale="${S.scaleKind}"]`).focus(); if (S.scaleKind === 'size' && !S.sizeLen) { await sizeLength(); if (S.step === 1) { render(); root.querySelector('[data-scale="size"]')?.focus() } } } // N3 12/15: 라벨 사이즈로 바꾸면 총장은 표준 치수로 본다 → 치수표 줄에서 '총장 넣음'을 뺀다
      for (const b of $$('[data-size]')) b.onclick = async () => { if (S.chart?.ok && S.chart.sizes.some((z) => z.label === b.dataset.size)) { S.size = S.chartSize = b.dataset.size; applyChart(); render(); $('#pcLen')?.focus(); return } S.size = b.dataset.size; S.sizeLen = null; render(); await sizeLength(); if (S.step === 1) { render(); root.querySelector(`[data-size="${S.size}"]`)?.focus() } }
      for (const inp of $$('[data-ref2]')) inp.oninput = () => { S.ref2[inp.dataset.ref2] = inp.value.trim(); delete S.fromChart[inp.dataset.ref2]; inp.closest('label')?.classList.remove('fc'); swapNote('#pcRef2Note', ref2Note()) }
      const ch = $('#pcChart'); if (ch) { let t = 0; ch.oninput = () => { clearTimeout(t); t = setTimeout(() => { if (S.step !== 1) return; setChart(ch.value); render(); const c2 = $('#pcChart'); if (c2) { c2.focus(); c2.setSelectionRange(c2.value.length, c2.value.length) } }, 300) } }
      for (const b of $$('[data-csize]')) b.onclick = () => { S.chartSize = b.dataset.csize; if (SIZES.includes(S.chartSize)) S.size = S.chartSize; applyChart(); render(); root.querySelector(`[data-csize="${CSS.escape(S.chartSize)}"]`)?.focus() }
      const sw = $('#pcSwap'); if (sw) sw.onclick = () => { const f = S.shots.front; S.shots.front = S.shots.back; S.shots.back = f; S.undo = {}; S.swapAsk = false; S.autoSwap = false; S.note = '앞 · 뒤를 바꿨어요.'; render(); $('#pcNext:not(:disabled)')?.focus() }
      const len = $('#pcLen'); if (len) len.oninput = () => { S.lengthCm = len.value; delete S.fromChart.length; len.closest('label')?.classList.remove('fc'); const n = $('#pcNext'), ok = !!S.shots.front && lengthMm() > 300 && lengthMm() < 1200; if (n) n.disabled = !ok; swapNote('#pcLenNote', lenNote()) }
      for (const b of $$('[data-sample]')) b.onclick = async () => { if (S.busy) return; const s = SAMPLES.find((x) => x.id === b.dataset.sample); S.busy = true; S.note = ''; try { S.shots.back = null; await loadShot('front', s.front, `${s.name} 앞(예시)`); if (s.back) await loadShot('back', s.back, `${s.name} 뒤(예시)`); S.mode = s.mode; S.scaleKind = 'length'; S.lengthCm = String(s.lengthCm); S.ref2 = { chestHalf: '', shoulder: '' }; S.fromChart = {}; S.chartSize = null; S.swapAsk = false; S.autoSwap = false; if (s.chart) setChart(s.chart, true); else { S.chartText = ''; S.chart = null; S.chartDemo = false } } catch (e) { S.err = e.message } S.busy = false; render(); $('#pcNext')?.focus() }
    } else {
      for (const b of $$('[data-view]')) b.onclick = () => { S.view = b.dataset.view; render(); root.querySelector(`[data-view="${S.view}"]`)?.focus() }
      const seam = $('#pcSeam'); if (seam) seam.onclick = () => { S.seam = !S.seam; render(); $('#pcSeam').focus() }
      const rg = $('#pcRange'); if (rg) rg.oninput = () => setCmp(+rg.value)
      drawPhoto()
    }
  }
  root.addEventListener('keydown', onKey); document.addEventListener('keydown', onDocKey, true); document.addEventListener('paste', onPaste, true); window.addEventListener('resize', onResize); window.addEventListener('popstate', onPop)
  root.addEventListener('dragover', (e) => { e.preventDefault(); const d = e.target.closest?.('.pc-drop'); for (const x of $$('.pc-drop')) x.classList.toggle('over', x === d) }) // 칸 밖에 놓아도 브라우저가 그 파일로 넘어가지 않게
  root.addEventListener('dragleave', (e) => { if (!root.contains(e.relatedTarget)) for (const x of $$('.pc-drop')) x.classList.remove('over') })
  root.addEventListener('drop', onDrop)
  render()
  if (S.scaleKind === 'size') sizeLength().then(() => S.step === 1 && render())
  $('.pc-drop[data-which="front"] .pc-dropb')?.focus()
  open = { close: () => close(false), root, state: S }
  return open
}
