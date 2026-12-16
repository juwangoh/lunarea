// L 12/16 ?local=1 → 브라우저 엔진 모드(Figma처럼 계산을 방문자 브라우저에서). ?local=0 → 끔. 고른 값은 sessionStorage(lunarea.local)에 남아 화면 이동 · 새로고침에도 유지.
//   끄면(기본) 이 파일은 아무것도 하지 않는다(서버 길 그대로).
//   켜면: 같은 주소의 /api/* 요청(fetch · <a href download>)과 /events(EventSource)를 app/local/engine-worker.js(app/server.mjs의 api를 그대로 부름)로 돌린다.
//   상태는 이 브라우저의 IndexedDB(방문자마다 따로 · 서버 재시작과 무관). 서버에 남는 것: 정적 파일, Chromium PDF(/api/print.pdf) · 제작 PDF(/api/export/pdf, info=1 쪽 수는 브라우저) — 상태를 실어 POST /api/local/run.
//   Worker를 못 띄우면(구형 브라우저 · 엔진 읽기 실패) 서버 길로 돌아간다.
(function () {
  var KEY = 'lunarea.local'
  try {
    var q = new URLSearchParams(location.search).get('local')
    if (q === '1') sessionStorage.setItem(KEY, '1'); else if (q === '0') sessionStorage.setItem(KEY, '0')
    var v = sessionStorage.getItem(KEY)
    if (v !== '1' && !(v === null && /\.onrender\.com$/.test(location.hostname))) return   // 웹 주소에서만 기본 켬
  } catch (e) { return }
  if (typeof Worker === 'undefined' || !window.indexedDB || !window.fetch) return
  var origFetch = window.fetch.bind(window), OrigES = window.EventSource
  var worker = null, broken = false, readyP, readyOk, seq = 0, pending = new Map(), sources = new Set()
  var stats = window.__localStats = { mode: 'local', req: 0, server: 0, fail: 0, last: null, ready: false, error: null }
  readyP = new Promise(function (ok) { readyOk = ok })
  try { worker = new Worker('/app/local/engine-worker.js', { type: 'module' }) } catch (e) { broken = true; stats.error = String(e); readyOk(false) }
  if (worker) {
    worker.onmessage = function (e) {
      var m = e.data || {}
      if (m.kind === 'ready') { stats.ready = true; stats.readyMs = Math.round(performance.now()); return readyOk(true) } // readyMs = 페이지 시작부터 엔진 준비까지
      if (m.kind === 'fail') { broken = true; stats.error = m.error; console.warn('[브라우저 엔진] 읽기 실패 → 서버 길', m.error); return readyOk(false) }
      if (m.kind === 'event') { sources.forEach(function (s) { s._emit('state', m.data) }); return }
      var done = pending.get(m.id); if (done) { pending.delete(m.id); done(m) }
    }
    worker.onerror = function (e) { e.preventDefault && e.preventDefault(); if (!stats.ready) { broken = true; stats.error = 'Worker 오류'; readyOk(false) } pending.forEach(function (d) { d({ ok: false, error: 'Worker 오류' }) }); pending.clear() }
  }
  function ask(msg, transfer) {
    return readyP.then(function (ok) {
      if (!ok) throw new Error('브라우저 엔진 없음')
      var id = ++seq
      return new Promise(function (res, rej) { pending.set(id, function (m) { m.ok ? res(m) : rej(new Error(m.error)) }); msg.id = id; worker.postMessage(msg, transfer || []) })
    })
  }
  window.__localEngine = { ask: ask, reset: function () { return ask({ kind: 'reset' }) } } // 시험 · 비교용

  var SERVER_ONLY = /^\/api\/(print\.pdf|export\/pdf)$/
  function local(u) { return u.origin === location.origin && u.pathname.indexOf('/api/') === 0 }

  async function bodyText(init, req) {
    if (init && init.body != null) return typeof init.body === 'string' ? init.body : await new Response(init.body).text()
    if (req) { try { return await req.clone().text() } catch (e) { return '' } }
    return ''
  }
  window.fetch = async function (input, init) {
    var req = typeof Request !== 'undefined' && input instanceof Request ? input : null
    var u; try { u = new URL(req ? req.url : String(input), location.href) } catch (e) { return origFetch(input, init) }
    if (!local(u) || broken) return origFetch(input, init)
    var method = String((init && init.method) || (req && req.method) || 'GET').toUpperCase()
    // Chromium · 큰 PDF: 상태를 실어 서버가 대신 만든다(쪽 수 info=1은 브라우저)
    if (SERVER_ONLY.test(u.pathname) && u.searchParams.get('info') !== '1') {
      var d = await ask({ kind: 'dump', v: u.searchParams.get('v') }).catch(function () { return null })
      if (!d) return origFetch(input, init)
      stats.server++
      return origFetch('/api/local/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ state: d.state, recs: d.recs, path: u.pathname, search: u.search }) })
    }
    if (window.__localReqHook) try { window.__localReqHook(method, u.pathname) } catch (e) {} // 시험용: 네트워크 요청이 없으니 시험이 여기서 센다
    var body = method === 'GET' || method === 'HEAD' ? null : await bodyText(init, req)
    var t0 = performance.now(), r
    try { r = await ask({ kind: 'req', method: method, url: u.pathname + u.search, body: body, cookie: document.cookie }) } catch (e) {
      if (!broken) throw new TypeError('브라우저 엔진 응답 없음: ' + e.message)
      return origFetch(input, init)
    }
    stats.req++; stats.last = { path: u.pathname, ms: Math.round(performance.now() - t0), engineMs: r.ms }
    var h = new Headers(); Object.keys(r.headers || {}).forEach(function (k) { h.set(k, String(r.headers[k])) })
    return new Response(r.bin != null ? r.bin : r.body, { status: r.status, headers: h })
  }

  // <a href="/api/…" download>(작업지시서 CSV · PDF · 1:1 SVG · 패턴 SVG): 눌림을 가로채 같은 길(fetch)로 받아 내려받기
  window.addEventListener('click', function (e) { // 버블 끝(window): 앱이 먼저 막았으면(defaultPrevented) 건드리지 않음
    if (broken || e.defaultPrevented || e.button) return
    var a = e.target && e.target.closest ? e.target.closest('a[href]') : null
    if (!a) return
    var u; try { u = new URL(a.getAttribute('href'), location.href) } catch (x) { return }
    if (!local(u)) return
    e.preventDefault()
    var want = a.getAttribute('download')
    window.fetch(u.href).then(function (r) {
      var cd = r.headers.get('content-disposition') || '', m = /filename="?([^";]+)"?/.exec(cd)
      return r.blob().then(function (b) {
        var url = URL.createObjectURL(b), t = document.createElement('a')
        t.href = url; t.download = want || (m && m[1]) || u.pathname.split('/').pop(); document.body.appendChild(t); t.click(); t.remove()
        setTimeout(function () { URL.revokeObjectURL(url) }, 60000)
      })
    }).catch(function (x) { console.warn('[브라우저 엔진] 내려받기 실패', x) })
  })

  // /events(EventSource) → Worker 이벤트. 서버처럼 열리면 hello(지금 상태)
  function LocalES(url) {
    var t = new EventTarget(); t.url = url; t.readyState = 0; t.onopen = t.onmessage = t.onerror = null
    t._emit = function (type, data) { var ev = new MessageEvent(type, { data: data }); t.dispatchEvent(ev); if (type === 'message' && t.onmessage) t.onmessage(ev) }
    t.close = function () { t.readyState = 2; sources.delete(t) }
    t.CONNECTING = 0; t.OPEN = 1; t.CLOSED = 2
    readyP.then(function (ok) {
      if (t.readyState === 2) return
      if (!ok) { // 엔진이 없으면 서버 길(EventSource)로
        var es = new OrigES(url); es.onopen = function (e) { t.readyState = 1; t.onopen && t.onopen(e) }; es.onerror = function (e) { t.onerror && t.onerror(e) }
        es.addEventListener('state', function (e) { t.dispatchEvent(new MessageEvent('state', { data: e.data })) }); es.addEventListener('hello', function (e) { t.dispatchEvent(new MessageEvent('hello', { data: e.data })) }); return
      }
      t.readyState = 1; sources.add(t)
      var ev = new Event('open'); t.dispatchEvent(ev); t.onopen && t.onopen(ev)
      ask({ kind: 'hello' }).then(function (m) { if (m.data) t._emit('hello', m.data) }).catch(function () {})
    })
    return t
  }
  window.EventSource = function (url, opts) {
    var u; try { u = new URL(String(url), location.href) } catch (e) { return new OrigES(url, opts) }
    if (u.origin === location.origin && u.pathname === '/events' && !broken) return LocalES(String(url))
    return new OrigES(url, opts)
  }
  window.EventSource.prototype = OrigES.prototype
})()
