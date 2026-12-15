// 서비스 브랜드 전환(12/14 B1). 일반 스크립트 — index.html <head>에서 스타일 바로 뒤에 동기로 돈다(첫 그림 전에 색이 정해져 번쩍임 없음).
//  · ?brand=papaya → PAPAYA SLICE 모드, ?brand=lunarea → 되돌림. 고른 값은 sessionStorage(lunarea.brand)에 남아 화면 이동 · 해시(#/work …) · 새로고침에도 유지. 기본 = LUNAREA
//  · LUNAREA 모드에서는 아무것도 하지 않는다(문서 · 출력 바이트 그대로)
//  · PAPAYA 모드: <html data-brand="papaya"> + 색 덮어쓰기 CSS 2장(brand-papaya.gen.css 자동 생성 · brand-papaya.css 손으로) + 탭 제목 · 파비콘 · 로고 잠금 + 출력 요청에 &brand=papaya
//  · 저장 키(lunarea.*) · 엔진 식별자 · 환경 변수 이름은 안 바꾼다 — 두 버전이 같은 작업(아카이브)을 함께 본다
;(function () {
  var KEY = 'lunarea.brand', b = null
  try { var q = new URLSearchParams(location.search).get('brand'); if (q === 'papaya' || q === 'lunarea') sessionStorage.setItem(KEY, q); b = sessionStorage.getItem(KEY) } catch (e) {}
  b = b === 'papaya' ? 'papaya' : 'lunarea'
  window.__brand = b
  if (b !== 'papaya') return
  var de = document.documentElement
  de.setAttribute('data-brand', 'papaya')
  document.write('<link rel="stylesheet" href="/app/brand-papaya.gen.css"><link rel="stylesheet" href="/app/brand-papaya.css">')
  document.title = 'PAPAYA SLICE'
  var ic = document.querySelector('link[rel="icon"]'); if (ic) { ic.href = '/app/brand/papaya-favicon.svg'; ic.type = 'image/svg+xml' }

  // 심볼(추천 B안 '다트 단면', scripts/brand/papaya-logo.mjs MARKS.b와 같은 도형): 코랄 원판 + 테두리 V 노치(칼집) + 다섯 꼭지 씨방(다트 다섯이 모이는 자리)
  var MARK = '<svg class="pp-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false"><path class="pp-flesh" fill-rule="evenodd" d="M16 2A14 14 0 1 1 15.99 2ZM14.3 2L16 5.6L17.7 2Z"/><path class="pp-cav" stroke-width="1.6" stroke-linejoin="round" d="M16.00 8.40Q17.04 11.69 18.53 12.92Q20.16 13.96 23.61 13.93Q20.80 15.93 20.09 17.73Q19.60 19.60 20.70 22.87Q17.93 20.82 16.00 20.70Q14.07 20.82 11.30 22.87Q12.40 19.60 11.91 17.73Q11.20 15.93 8.39 13.93Q11.84 13.96 13.47 12.92Q14.96 11.69 16.00 8.40Z"/><circle class="pp-flesh" cx="16" cy="16.4" r="1.45"/></svg>'
  var WORD = 'PAPAYA SLICE'
  function lockups() {
    ;['#brand .lk', '#mainLogo .lk'].forEach(function (s) { var el = document.querySelector(s); if (el && !el.querySelector('.pp-mark')) el.innerHTML = MARK + '<span class="pp-word">' + WORD + '</span>' })
    var br = document.getElementById('brand'); if (br) br.setAttribute('aria-label', WORD + ' 메인 화면')
    var ml = document.getElementById('mainLogo'); if (ml) ml.setAttribute('aria-label', WORD)
    var sig = document.querySelector('.tb-sig'); if (sig) sig.textContent = '©2026 — LUNAREA engine'
    var mb = document.querySelector('.menu-brand'); if (mb) mb.textContent = WORD + ' ©2026'
    var mf = document.querySelector('.menu-foot > span'); if (mf) mf.textContent = WORD + ' · LUNAREA engine'
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', lockups); else lockups()

  // 출력 요청(작업지시서 · 인쇄 묶음 · 제작용 PDF · DXF · 패턴 SVG)에 brand=papaya를 붙인다 → 서버가 머리말을 'PAPAYA SLICE · LUNAREA engine'으로. 파일 이름 lunarea- → papaya-slice-
  var OUT = /^\/api\/(print\.(pdf|html)|techpack(\.csv|\.html)?|export\/(dxf|pdf)|pattern\.svg)(\?|$)/
  function tag(u) {
    try { var x = new URL(u, location.href); if (x.origin !== location.origin || !OUT.test(x.pathname + x.search) || x.searchParams.get('brand')) return null; x.searchParams.set('brand', 'papaya'); return x.pathname + x.search + x.hash } catch (e) { return null }
  }
  var f0 = window.fetch
  window.fetch = function (input, init) { if (typeof input === 'string' || input instanceof URL) { var t = tag(String(input)); if (t) input = t } return f0.call(this, input, init) }
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null; if (!a) return
    var href = a.getAttribute('href'), t = href && tag(href); if (t) a.setAttribute('href', t)
    var dn = a.getAttribute('download'); if (dn && /^lunarea-/.test(dn)) a.setAttribute('download', dn.replace(/^lunarea-/, 'papaya-slice-'))
  }, true)
  // 복사(사양 표 · 성적서 요약) 첫머리 'LUNAREA v3 …' → 'PAPAYA SLICE v3 …'('LUNAREA 엔진' · 'LUNAREA engine' 표기는 그대로)
  try {
    var cb = navigator.clipboard, w0 = cb && cb.writeText && cb.writeText.bind(cb)
    if (w0) cb.writeText = function (s) { return w0(String(s).replace(/^LUNAREA (?!엔진|engine)/gm, WORD + ' ')) }
  } catch (e) {}
  // 3D 강조선 색(sim-view.js · silhouette.js가 읽는다): 잉크 무대 · 종이 무대 · 흰 원단 위 모두 3:1↑ 코랄(UI 코랄보다 반 단계 진하게)
  window.__brandHL = '#D4552A'
})()
