LUNAREA — 옷 실측으로 패턴을 만들고, 고치고, 검증하는 패턴 툴

[필요한 것]
- Node.js 20 이상(22 LTS 권장). 확인: node -v
- 브라우저: Chrome 또는 Edge(3D는 WebGL 사용)

[설치]  이 폴더(package.json이 있는 곳)에서
  npm install
  * 인터넷 없이 됩니다. 필요한 라이브러리는 vendor/ 폴더(서버)와 app/vendor/ 폴더(화면 three.js)에
    미리 들어 있어 내려받을 것이 없습니다(dependencies 비어 있음, node_modules가 생기지 않아도 정상).
    묶인 라이브러리 목록·라이선스: vendor/licenses/

[실행]
  npm start -- --port 6964        (포트를 직접 지정)
  npm start                       (지정하지 않으면 PORT 환경 변수 → 없으면 4317)
  포트 우선순위: --port N  >  PORT  >  PATTERN_PORT  >  4317
  .env 파일(.env.example 복사)에 PORT=, HOST=를 적어도 됩니다. 이미 설정된 환경 변수가 우선합니다.

[확인]
  1. 창에 "LUNAREA: http://127.0.0.1:6964/" 줄이 뜨면 준비 완료
  2. 브라우저에서 http://127.0.0.1:6964/ → 메인 영상과 '시작하기'
  3. 시작하기 → 품목 → 원단 → 실측 → 작업실(패턴·3D) → 출력(PDF·DXF 내려받기)
  끄기: 실행 창에서 Ctrl+C

[Windows 메모]
- cmd·PowerShell 모두 npm start -- --port 6964 그대로 쓰면 됩니다. "--" 뒤의 인자는
  npm이 그대로 node app/server.mjs에 넘깁니다(npm 표준 동작).
- PowerShell에서 환경 변수로 줄 때: $env:PORT=6964; npm start
  cmd에서: set PORT=6964 && npm start
- 방화벽 창이 뜨면 '취소'해도 됩니다(기본은 이 컴퓨터 127.0.0.1에서만 열림).
- 단축키는 Windows에서 Ctrl(되돌리기 Ctrl+Z, 다시 하기 Ctrl+Shift+Z / Ctrl+Y).
- '인쇄 묶음 PDF'(작업지시서+시험칸)는 Chrome 또는 Edge를 찾아 씁니다. 다른 위치에 있으면
  CHROME_PATH에 실행 파일 경로를 적어 주세요. 못 찾아도 앱과 DXF·패턴 PDF는 그대로 됩니다.
- 3D가 느리면 그래픽 드라이버/브라우저 하드웨어 가속을 켜 주세요.
- 저장 기록은 state 폴더에 쌓입니다. 지우면 처음 상태로 돌아갑니다.

[웹 호스팅(Render 등)]
  render.yaml + Dockerfile 포함: Node 22 + Chromium(인쇄 묶음 PDF용), npm ci --omit=dev(받을 패키지 없음), npm start,
  HOST=0.0.0.0. 호스팅이 정해 주는 PORT를 자동으로 받습니다.
  웹 버전은 모든 방문자가 저장 기록(state) 하나를 함께 쓰고, 재시작하면 비워집니다.
