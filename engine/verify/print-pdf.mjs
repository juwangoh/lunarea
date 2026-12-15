// 인쇄 묶음 → PDF(브라우저 인쇄 경로: @page A4 여백 0). Node 전용. puppeteer-core는 dependencies, Chrome은 로컬 설치를 쓴다.
// 사용: const pdf = await htmlToPdf(html)  /  await bundlePdf(garment, techpack)
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { printDocument, techpackSection, techpackSpecSections } from '../draft/techpack-html.mjs'
import { printSections } from './print-sheet.mjs'
import { brandHead } from '../draft/brand.mjs' // 12/14 B1

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
// 12/15 W: 맥·Windows(Chrome·Edge)·리눅스에서 처음 있는 브라우저를 쓴다. CHROME_PATH가 있으면 그것을 우선. 없으면 PDF만 안내 오류(앱은 계속)
const PF = process.env.PROGRAMFILES || 'C:\\Program Files', PF86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)'
export const CHROME_CANDIDATES = [
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  path.win32.join(PF, 'Google\\Chrome\\Application\\chrome.exe'),
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  path.win32.join(PF86, 'Google\\Chrome\\Application\\chrome.exe'),
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  process.env.LOCALAPPDATA ? path.win32.join(process.env.LOCALAPPDATA, 'Google\\Chrome\\Application\\chrome.exe') : null,
  path.win32.join(PF86, 'Microsoft\\Edge\\Application\\msedge.exe'),
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/snap/bin/chromium',
].filter(Boolean)
export const CHROME = process.env.CHROME_PATH || CHROME_CANDIDATES.find((p) => { try { return fs.existsSync(p) } catch { return false } }) || ''
export const FONT_BASE = pathToFileURL(path.join(ROOT, 'app', 'vendor', 'fonts')).href + '/'

/** 묶음 HTML: mode 'bundle' = 작업지시서 첫 장 + 시험칸 + 타일, 'pattern' = 시험칸 + 타일 */
export function printHtml(garment, tp, { mode = 'bundle', fontBase = FONT_BASE, check = {}, brand } = {}) { // 12/14 B1: brand 기본 lunarea = 예전 바이트
  const sections = [...(mode === 'bundle' ? [techpackSection(tp, { brand }), ...techpackSpecSections(tp, { brand })] : []), ...printSections(garment, { check })]
  return printDocument(sections, { title: `${brandHead(brand)} ${tp.title.itemName} ${tp.title.version}`, fontBase })
}

export async function htmlToPdf(html) {
  if (!CHROME || !fs.existsSync(CHROME)) throw new Error('PDF를 만들 Chrome 또는 Edge를 찾지 못했습니다. Chrome·Edge를 설치하거나 환경 변수 CHROME_PATH에 브라우저 실행 파일 경로를 적어 주세요. (DXF·SVG 출력과 나머지 기능은 그대로 쓸 수 있습니다)')
  const puppeteer = (await import('../../vendor/puppeteer-core.mjs')).default
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--no-sandbox', '--allow-file-access-from-files', '--disable-dev-shm-usage', '--disable-gpu'] }) // 12/15 W: dev-shm·gpu 끔 = 컨테이너(/dev/shm 작음·GPU 없음)에서도 뜨게. 맥 결과 동일
  try {
    const page = await browser.newPage()
    const tmp = path.join(os.tmpdir(), `lunarea-print-${process.pid}-${Date.now()}.html`) // 임시 파일은 OS 임시 폴더에 둔다(지우지 않음)
    fs.writeFileSync(tmp, html)
    await page.goto(pathToFileURL(tmp).href, { waitUntil: 'networkidle0' })
    await page.evaluateHandle('document.fonts.ready')
    return Buffer.from(await page.pdf({ preferCSSPageSize: true, printBackground: true, margin: { top: 0, right: 0, bottom: 0, left: 0 } }))
  } finally { await browser.close() }
}
export const bundlePdf = (garment, tp, o = {}) => htmlToPdf(printHtml(garment, tp, o))
