// 작업지시서 첫 장 → 인쇄용 HTML 한 장(A4) · docs/build-1208.md A1·A2. 브라우저 인쇄(@page A4, 여백 0) 경로, 새 의존성 없음.
// 조판 규칙: 흑백 에디토리얼, 구분선 0(묶음은 여백), 도장·배지 없음(E1 증명서의 무게), 빨강은 "실패" 단어 하나뿐.
// 순수 문자열 함수(브라우저·Node 공용). fontBase = Pretendard 폴더 URL(끝에 /).
import { ReleaseError } from '../verify/final.mjs'
import { brandHead } from './brand.mjs' // 12/14 B1 서비스 브랜드 표기
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

export const printCss = (fontBase = '/app/vendor/fonts/') => `
@font-face{font-family:Pretendard;font-weight:400;src:url("${fontBase}Pretendard-Regular.otf")}
@font-face{font-family:Pretendard;font-weight:600;src:url("${fontBase}Pretendard-SemiBold.otf")}
@page{size:A4;margin:0}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:#fff;color:#111;font-family:Pretendard,'Apple SD Gothic Neo',sans-serif}
.page{width:210mm;height:297mm;position:relative;overflow:hidden;page-break-after:always;break-after:page;background:#fff}
.page:last-child{page-break-after:auto;break-after:auto}
.page>svg{display:block}
.tp{padding:13mm 14mm 10mm}
.tp h1{font-size:22pt;font-weight:600;margin:0;letter-spacing:-.01em}
.tp .brand{font-size:8pt;color:#555;letter-spacing:.14em;margin-bottom:2mm}
.tp .head{display:flex;justify-content:space-between;align-items:flex-end;margin-bottom:6mm}
.tp .meta{display:grid;grid-template-columns:auto auto;gap:1mm 6mm;font-size:8pt;text-align:left}
.tp .meta dt{color:#555;margin:0}.tp .meta dd{margin:0;font-weight:600}
.tp .cols{display:grid;grid-template-columns:78mm 1fr;gap:0 9mm}
.tp h2{font-size:9.5pt;font-weight:600;margin:0 0 2mm;padding-top:0}
.tp section{margin-bottom:5.5mm}
.tp table{border-collapse:collapse;width:100%;font-size:7.6pt}
.tp th{font-weight:400;color:#555;text-align:left;padding:0 2.4mm 1.2mm 0}
.tp td{padding:.9mm 2.4mm .9mm 0;vertical-align:top}
.tp td.n,.tp th.n{text-align:right;font-variant-numeric:tabular-nums}
.tp .mut{color:#555}
.tp .red{color:#D3261C;font-weight:600}
.tp .verdict{font-size:12pt;font-weight:600;margin-bottom:1.6mm}
.tp .issue{font-size:7.4pt;margin:0 0 1.2mm}
.tp .foot{font-size:6.8pt;color:#555;line-height:1.5}
.tp .yield{font-size:15pt;font-weight:600}
.tp .yield small{font-size:7.6pt;font-weight:400;color:#555;margin-left:2mm}
.tp .kv{display:grid;grid-template-columns:auto 1fr;gap:.8mm 4mm;font-size:7.6pt}
.tp .kv dt{color:#555}.tp .kv dd{margin:0}
.sheet{padding:16mm 16mm}
.sheet h1{font-size:20pt;font-weight:600;margin:0 0 5mm}
.sheet p{font-size:10pt;line-height:1.6;margin:0 0 2.5mm}
.sheet .mut{color:#555}
`

const fmtTol = (p) => (p.tolCm == null ? '—' : `±${p.tolCm}${p.tolEstimate ? '*' : ''}`)

/** 작업지시서 첫 장 한 쪽(<section class="page tp">) */
export function techpackSection(tp, { brand } = {}) { // 12/14 B1: brand 기본 lunarea = 예전 바이트
  if (tp.release && !tp.release.ok) throw new ReleaseError(tp.release) // 출력 전 최종 검사(12/3 E)
  const t = tp.title, f = tp.fabric, v = tp.verdict
  const pieces = tp.pieces.map((p) => `<tr><td>${esc(p.name)}</td><td class="n">${p.qty}</td><td>${p.onFold ? '골선 ' : ''}${esc(p.grain.replace(/\(.*\)/, ''))}</td><td>${esc(p.sa)}</td></tr>`).join('')
  const pom = tp.pom.map((p) => `<tr><td>${esc(p.name)}</td><td class="n">${p.valueCm}</td><td class="n">${fmtTol(p)}</td><td class="mut">${esc(p.method)}</td></tr>`).join('')
  const issues = v.issues.slice(0, 7).map((i) => `<p class="issue"><span class="${i.status === 'fail' ? 'red' : 'mut'}">${i.status === 'fail' ? '실패' : '경고'}</span>  ${esc(i.name)} · ${esc(i.value)}${esc(i.unit || '')}${i.expect ? ` (기준 ${esc(i.expect)})` : ''}</p>`).join('')
  const more = v.issues.length > 7 ? `<p class="issue mut">외 ${v.issues.length - 7}건 — 검증 리포트 참고</p>` : ''
  const bom = tp.bom?.length ? `<section><h2>부자재 표 <span class="mut" style="font-weight:400">BOM</span></h2><table><tr><th>품목</th><th class="n">수량</th><th>규격</th></tr>${tp.bom.map((b) => `<tr><td>${esc(b.name)}</td><td class="n">${b.qty}</td><td class="mut">${esc(b.spec)}${b.basis === 'assumed' ? ' [가정] 샘플 확인' : ''}</td></tr>`).join('')}</table></section>` : ''
  const sew = tp.sewing?.length ? `<section><h2>봉제 순서 <span class="mut" style="font-weight:400">부품 공정</span></h2><table>${tp.sewing.map((st) => `<tr><td class="mut">공정 ${st.beforeStep} 전<br>${esc(st.beforeLabel)}</td><td>${st.items.map((i) => `${esc(i.partId)} ${esc(i.text)}`).join('<br>')}</td></tr>`).join('')}</table></section>` : ''
  const cl = tp.color, colorSec = cl ? `<section><h2>색 <span class="mut" style="font-weight:400">Lab 기준</span></h2><dl class="kv"><dt>원단 컬러</dt><dd>${esc(cl.fabric.name || '—')} · L ${cl.fabric.lab[0]} a ${cl.fabric.lab[1]} b ${cl.fabric.lab[2]} · ${cl.fabric.hex}</dd><dt>스티치 색</dt><dd>${esc(cl.stitch.name || '—')} · L ${cl.stitch.lab[0]} a ${cl.stitch.lab[1]} b ${cl.stitch.lab[2]} · ${cl.stitch.hex}</dd><dt>대비</dt><dd>${cl.contrast.ratio}:1 · ${esc(cl.contrast.word)}</dd></dl></section>\n` : ''
  const srcs = tp.sources.map((s) => `${esc(s.id)} ${esc(s.short)}`).join(' · ')
  return `<section class="page tp">
<div class="head"><div><div class="brand">${esc(brandHead(brand))}  작업지시서</div><h1>${esc(t.styleName)}</h1></div>
<dl class="meta"><dt>품목</dt><dd>${esc(t.itemName)} ${esc(t.size)}</dd><dt>버전</dt><dd>${esc(t.version)}</dd><dt>날짜</dt><dd>${esc(t.date)}</dd><dt>기준 몸</dt><dd>${esc(t.body.label)}</dd><dt>원단</dt><dd>${esc(t.fabric)}</dd></dl></div>
<div class="cols"><div>
<section><h2>조각 목록</h2><table><tr><th>조각</th><th class="n">수량</th><th>결</th><th>시접</th></tr>${pieces}</table></section>
${bom}<section><h2>원단</h2><dl class="kv"><dt>이름</dt><dd>${esc(f.name)}</dd>${f.fiber ? `<dt>섬유</dt><dd>${esc(f.fiber)}</dd>` : ''}<dt>중량</dt><dd>${f.gsm ?? '—'} g/㎡</dd><dt>처짐</dt><dd>${f.drapePct != null ? f.drapePct + ' %' : '—'}</dd><dt>결</dt><dd>${esc(f.grain)}</dd></dl></section>
${colorSec}<section><h2>요척 <span class="mut" style="font-weight:400">추정</span></h2><div class="yield">${tp.yield.lengthM.toFixed(2)} m<small>폭 ${tp.yield.widthCm}cm 기준 · ${esc(tp.yield.excludes)}</small></div><p class="foot">조각 외곽 상자(시접 포함)를 식서 고정으로 줄 배치한 추정값. 실제 마커(네스팅)가 아니다.</p></section>
</div><div>
<section><h2>POM 표 <span class="mut" style="font-weight:400">cm · 완성 치수</span></h2><table><tr><th>측정 부위</th><th class="n">값</th><th class="n">공차</th><th>측정법</th></tr>${pom}</table></section>
${sew}<section><h2>판정</h2><div class="verdict">${esc(v.line)}</div>${issues}${more}</section>
</div></div>
<p class="foot">공차는 공개된 값만 적었다. 근거가 없는 측정 부위는 —로 비웠다.${t.item === 'tshirt' ? ' * 티셔츠 공차는 셔츠 공개 공차의 준용값 [추정].' : ''}<br>근거: ${srcs}</p>
</section>`
}

/** 문서 한 벌: sections = 이미 만든 <section class="page …"> 문자열 목록 */
export function printDocument(sections, { title = 'LUNAREA', fontBase } = {}) {
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${printCss(fontBase)}</style></head><body>${sections.join('\n')}</body></html>`
}

/** 12/6 예비3: 부자재 상세 + 봉제 사양 쪽(부자재·봉제 사양이 데이터에 없으면 빈 문자열 = 기존 출력과 바이트 동일) */
export function techpackSpecSections(tp, { brand } = {}) {
  const out = []
  const css = '<style>.tp table.wide{font-size:9pt}.tp table.wide td{padding:1.5mm 3mm 1.5mm 0;border-bottom:.2mm solid #ddd}.tp table.wide th{padding-bottom:2mm;white-space:nowrap}.tp table.wide td.n{white-space:nowrap}</style>'
  const head = (sub) => `<div class="head"><div><div class="brand">${esc(brandHead(brand))}  작업지시서</div><h1>${esc(tp.title.styleName)}</h1></div><dl class="meta"><dt>품목</dt><dd>${esc(tp.title.itemName)} ${esc(tp.title.size)}</dd><dt>버전</dt><dd>${esc(tp.title.version)}</dd><dt>쪽</dt><dd>${sub}</dd></dl></div>`
  if (tp.bomDetail?.rows.length) {
    const d = tp.bomDetail
    const rows = d.rows.map((b) => `<tr><td>${esc(b.name)}</td><td class="mut">${esc(b.spec)}</td><td class="n">${b.qty}</td><td>${b.items.map((i) => `<span class="mut">${esc(i.partId)}</span> ${i.text.startsWith(i.pieceName || '\u0000') || /^[^,]*(앞판|뒤판|요크|소매)/.test(i.text) ? '' : esc(i.pieceName || '') + ' '}${esc(i.text)}`).join('<br>')}</td><td class="${b.basis === 'source' ? '' : 'mut'}">${esc(b.basisText)}</td></tr>`).join('')
    out.push(`${css}<section class="page tp">${head('부자재 표')}
<section><h2>부자재 표 <span class="mut" style="font-weight:400">BOM · 합계 ${d.total}개 · 근거 확인 필요 ${d.assumed}줄</span></h2>
<table class="wide"><tr><th>품목</th><th>규격</th><th class="n">수량</th><th>놓인 자리 (조각 · 위치)</th><th>근거</th></tr>${rows}</table></section>
<p class="foot">수량은 부품 목록을 합산한 값(같은 이름·규격은 한 줄). 위치는 호스트 조각 기준 mm, 단추 줄은 개수·간격. [가정]은 공개 규격을 못 찾은 임시값이라 샘플로 확인한다.</p></section>`)
  }
  if (tp.sewSpec?.rows.length) {
    const s = tp.sewSpec
    const rows = s.rows.map((r) => `<tr><td>${esc(r.name)}${r.note ? `<br><span class="mut">${esc(r.note)}</span>` : ''}</td><td class="n">${r.count}</td><td class="n">${r.lengthMm}</td><td class="n">${esc(r.saText)}</td><td>${esc(r.isoClass)}${r.basis.cls === 'assumed' ? ' <span class="mut">[가정]</span>' : ''}</td><td>${esc(r.stitch)} <span class="mut">${esc(r.stitchKo)}</span></td><td class="n">${r.spi} <span class="mut">[가정]</span></td><td class="n">${r.per3cm}</td></tr>`).join('')
    out.push(`${css}<section class="page tp">${head('봉제 사양')}
<section><h2>봉제 사양 <span class="mut" style="font-weight:400">솔기별 종류 · 땀 수 · 시접 · [가정] ${s.assumed}곳</span></h2>
<table class="wide"><tr><th>솔기</th><th class="n">수</th><th class="n">길이 mm</th><th class="n">시접</th><th>솔기 종류 ISO 4916</th><th>스티치 ISO 4915</th><th class="n">SPI 1인치당</th><th class="n">3cm당 땀</th></tr>${rows}</table></section>
<p class="foot">${s.notes.map(esc).join('<br>')}<br>전체 땀 수 약 ${s.totals.stitches}땀 · 봉제 길이 ${s.totals.lengthMm}mm(좌우 포함, 솔기 한 쪽 길이 기준).</p></section>`)
  }
  return out
}
