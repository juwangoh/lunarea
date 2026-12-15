// 최소 벡터 PDF 작성기(12/11 N2). 외부 의존 없음(node:zlib만). PDF 1.5, 글꼴은 기본 14종(Helvetica·Helvetica-Bold, WinAnsi).
// - 단위: 호출은 전부 mm, 위쪽 원점(y 아래로). 쓰기 직전에 pt(1mm = 72/25.4pt)로 바꾸고 y를 뒤집는다 → 좌표가 그대로 쪽 좌표라 시험이 PDF 숫자를 mm로 되읽을 수 있다.
// - 레이어: Optional Content Group(OCG). Acrobat·Chrome에서 켜고 끌 수 있다(사이즈별·격자).
// - 같은 입력이면 같은 바이트(날짜·난수를 넣지 않는다).
import zlib from 'node:zlib'

export const PT = 72 / 25.4
const n3 = (v) => { const r = Math.round(v * 1000) / 1000; return (Object.is(r, -0) ? 0 : r).toString() }

// Helvetica 글자 폭(1/1000 em, AFM). 가운데·오른쪽 정렬용
const HW = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584]
/** 글자 폭(mm). sizePt = 글자 크기(pt) */
export function textWidthMm(s, sizePt, bold = false) {
  let w = 0
  for (const ch of String(s)) { const c = ch.charCodeAt(0); w += c >= 32 && c <= 126 ? HW[c - 32] : 556 }
  return (w / 1000) * sizePt * (bold ? 1.06 : 1) / PT
}
// WinAnsi로 옮길 수 있는 글자만. 가운뎃점·곱하기는 WinAnsi 코드로, 나머지 비ASCII는 지운다
const pdfStr = (s) => '(' + String(s).replace(/·/g, '·').replace(/×/g, '×').replace(/[^\x20-\x7e·×]/g, '').replace(/[\\()]/g, (m) => '\\' + m).replace(/·/g, '\\267').replace(/×/g, '\\327') + ')'

/** 한 쪽의 내용 스트림을 mm로 그린다 */
export class Pen {
  constructor(wMm, hMm) { this.w = wMm; this.h = hMm; this.o = [] }
  X(x) { return n3(x * PT) }
  Y(y) { return n3((this.h - y) * PT) }
  raw(s) { this.o.push(s); return this }
  save() { return this.raw('q') }
  restore() { return this.raw('Q') }
  stroke(gray = 0) { return this.raw(`${n3(gray)} G`) }
  strokeRGB(r, g, b) { return this.raw(`${n3(r)} ${n3(g)} ${n3(b)} RG`) }
  fill(gray = 0) { return this.raw(`${n3(gray)} g`) }
  width(mm) { return this.raw(`${n3(mm * PT)} w`) }
  dash(arr = [], phase = 0) { return this.raw(`[${arr.map((d) => n3(d * PT)).join(' ')}] ${n3(phase * PT)} d`) }
  cap(n) { return this.raw(`${n} J`) }
  join(n) { return this.raw(`${n} j`) }
  /** 열린 선 또는 닫힌 선(closed) */
  poly(pts, { closed = false, op = 'S' } = {}) {
    if (!pts.length) return this
    const s = [`${this.X(pts[0][0])} ${this.Y(pts[0][1])} m`]
    for (let i = 1; i < pts.length; i++) s.push(`${this.X(pts[i][0])} ${this.Y(pts[i][1])} l`)
    if (closed) s.push('h')
    s.push(op)
    return this.raw(s.join('\n'))
  }
  line(a, b) { return this.raw(`${this.X(a[0])} ${this.Y(a[1])} m ${this.X(b[0])} ${this.Y(b[1])} l S`) }
  /** 직사각형(x,y = 왼쪽 위, mm). op: S 선 · f 채움 · B 둘 다 */
  rect(x, y, w, h, op = 'S') { return this.raw(`${this.X(x)} ${this.Y(y + h)} ${n3(w * PT)} ${n3(h * PT)} re ${op}`) }
  clipRect(x, y, w, h) { return this.raw(`${this.X(x)} ${this.Y(y + h)} ${n3(w * PT)} ${n3(h * PT)} re W n`) }
  /** 글자: (x, y) = 글자 기준선 왼쪽(정렬 left) · sizePt pt · rot 도(반시계) */
  text(x, y, str, { size = 8, bold = false, align = 'left', gray = 0, rot = 0 } = {}) {
    const w = align === 'left' ? 0 : textWidthMm(str, size, bold) * (align === 'center' ? 0.5 : 1)
    const a = (rot * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
    const px = x - w * c, py = y + w * s // y 아래로: 반시계 회전이면 기준선 방향 = (c, -s)
    return this.raw(`BT ${n3(gray)} g /${bold ? 'F2' : 'F1'} ${n3(size)} Tf ${n3(c)} ${n3(s)} ${n3(-s)} ${n3(c)} ${this.X(px)} ${this.Y(py)} Tm ${pdfStr(str)} Tj ET`)
  }
  /** 표시 내용(시험이 되읽는 꼬리표): /Tag <<…>> BDC … EMC */
  begin(tag, props = {}) { const p = Object.entries(props).map(([k, v]) => `/${k} ${typeof v === 'number' ? n3(v) : pdfStr(v)}`).join(' '); return this.raw(`/${tag} <<${p}>> BDC`) }
  end() { return this.raw('EMC') }
  /** 레이어(OCG) 구간 */
  layer(key) { return this.raw(`/OC /${key} BDC`) }
  toString() { return this.o.join('\n') + '\n' }
}

/** 문서: 쪽·레이어를 모아 PDF 바이트로 */
export class PdfDoc {
  constructor({ title = 'LUNAREA', compress = true, creator = 'LUNAREA' } = {}) { this.title = title; this.creator = creator; this.compress = compress; this.pages = []; this.ocgs = [] }
  /** 레이어 하나 → 키(OC0…) */
  addLayer(name, on = true) { const key = `OC${this.ocgs.length}`; this.ocgs.push({ key, name, on }); return key }
  addPage(wMm, hMm, pen) { this.pages.push({ w: wMm, h: hMm, content: pen.toString() }); return this.pages.length }
  toBuffer() {
    const objs = [] // 1부터
    const add = (s) => { objs.push(s); return objs.length }
    const catalog = add(null), pagesId = add(null)
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>')
    const info = add(`<< /Title ${pdfStr(this.title)} /Producer (LUNAREA pattern engine) /Creator ${pdfStr(this.creator)} >>`)
    const ocIds = this.ocgs.map((o) => add(`<< /Type /OCG /Name ${pdfStr(o.name)} >>`))
    const props = this.ocgs.length ? ` /Properties << ${this.ocgs.map((o, i) => `/${o.key} ${ocIds[i]} 0 R`).join(' ')} >>` : ''
    const kids = []
    const bin = []
    for (const p of this.pages) {
      const raw = Buffer.from(p.content, 'latin1')
      const data = this.compress ? zlib.deflateSync(raw, { level: 9 }) : raw
      const cid = add({ dict: `<< /Length ${data.length}${this.compress ? ' /Filter /FlateDecode' : ''} >>`, data })
      kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${n3(p.w * PT)} ${n3(p.h * PT)}] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >>${props} >> /Contents ${cid} 0 R >>`))
    }
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`
    const ocp = this.ocgs.length ? ` /OCProperties << /OCGs [${ocIds.map((i) => `${i} 0 R`).join(' ')}] /D << /Order [${ocIds.map((i) => `${i} 0 R`).join(' ')}] /ON [${ocIds.filter((_, i) => this.ocgs[i].on).map((i) => `${i} 0 R`).join(' ')}] /OFF [${ocIds.filter((_, i) => !this.ocgs[i].on).map((i) => `${i} 0 R`).join(' ')}] >> >>` : ''
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R /ViewerPreferences << /PrintScaling /None >>${ocp} >>`
    // 직렬화
    const head = Buffer.from('%PDF-1.5\n%\xe2\xe3\xcf\xd3\n', 'latin1')
    bin.push(head)
    let off = head.length
    const xref = []
    objs.forEach((o, i) => {
      xref.push(off)
      let b
      if (typeof o === 'string') b = Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1')
      else b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n${o.dict}\nstream\n`, 'latin1'), o.data, Buffer.from('\nendstream\nendobj\n', 'latin1')])
      bin.push(b); off += b.length
    })
    const xr = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${xref.map((x) => `${String(x).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R >>\nstartxref\n${off}\n%%EOF\n`
    bin.push(Buffer.from(xr, 'latin1'))
    return Buffer.concat(bin)
  }
}

/** 시험·검사용 되읽기: PDF 바이트 → 쪽마다 { w, h (mm), content(글자) } */
export function readPdfPages(buf) {
  const s = buf.toString('latin1'), out = []
  const objAt = (n) => { const m = new RegExp(`(?:^|\\n)${n} 0 obj\\n`).exec(s); return m ? m.index + m[0].length : -1 }
  const re = /\/Type \/Page \/Parent \d+ 0 R \/MediaBox \[0 0 ([\d.]+) ([\d.]+)\][^\n]*?\/Contents (\d+) 0 R/g
  let m
  while ((m = re.exec(s))) {
    const at = objAt(Number(m[3])), dict = s.slice(at, s.indexOf('stream\n', at))
    const len = Number(/\/Length (\d+)/.exec(dict)[1]), st = s.indexOf('stream\n', at) + 7
    let data = Buffer.from(s.slice(st, st + len), 'latin1')
    if (/FlateDecode/.test(dict)) data = zlib.inflateSync(data)
    out.push({ w: Number(m[1]) / PT, h: Number(m[2]) / PT, content: data.toString('latin1') })
  }
  return out
}
