// 가이드가 하는 말은 전부 여기에 모은다. 캐릭터 말투로 바꿀 때 이 파일만 고치면 된다.
// 말투: 짧고 존댓말. 판단은 질문으로 대신한다.
// 받침이 있는가(조사 은/는 · 을/를). 괄호·공백으로 끝나면 그 앞 한글을 본다: '칼라(목둘레)' → 레
const batchim = (name) => { const m = String(name).match(/[가-힣](?=[^가-힣]*$)/); return !!m && (m[0].charCodeAt(0) - 0xac00) % 28 > 0 }
// 12/15 N2: 엔진 입력 키 → 화면 이름(티 · 셔츠 공용, 시작 03 · 실루엣 슬라이더와 같은 말)
const KEY_KO = { chestHalfCm: '가슴단면', lengthCm: '총장', shoulderCm: '어깨너비', hemHalfCm: '밑단단면', bicepsHalfCm: '소매통', sleeveLengthCm: '소매길이', sleeveOpeningHalfCm: '소매단',
  neckWidthCm: '넥 너비', frontNeckDepthCm: '앞목 깊이', backNeckDepthCm: '뒷목 깊이', neckbandHeightCm: '넥밴드 높이', armholeDepthCm: '진동 깊이', waistHalfCm: '허리단면', waistPosCm: '허리 위치',
  hemCurveCm: '밑단 곡선', seamAllowanceCm: '시접', collarCm: '칼라(목둘레)', cuffCm: '커프 둘레', yokeDepthCm: '요크 높이', cuffHeightCm: '커프 높이', standHeightCm: '스탠드 높이', collarHeightCm: '깃 높이',
  collarPointCm: '칼라 포인트', placketWidthCm: '앞 덧단 폭', sleevePlacketCm: '소매 트임', sleeveFromCbCm: '화장', buttonPlacketCm: '단추 덧단' }
const keyKo = (text) => String(text).replace(/(\w+Cm): ([\d.]+)~([\d.]+) 범위 밖입니다 \(([\d.-]+)\)/g, (_, k, lo, hi, v) => { const n = KEY_KO[k] || k; return `${n}${batchim(n) ? '이' : '가'} ${+(+v).toFixed(1)}cm가 돼요. ${n}${batchim(n) ? '은' : '는'} ${lo}~${hi}cm 안에서만 바꿀 수 있어요.` })
export const lines = {
  // P4c(사용자 12/11): 하단 핀 안내 줄의 평상시 안내는 모두 지운다(빈 문자열 = 가이드 줄 숨김, app/guide.js).
  // 결과(고쳤어요 · 되돌렸어요) · 되묻기 · 경고(범위 밖 · 검증 실패 · 필수 값 비어 `다음` 막힘)만 이 줄에 나온다.
  // 지운 문장(기록): 시작 '질문 하나에 답하고 Enter를 누르세요.' · 작업실 '빨간 선이 원형과 다른 곳이에요. 오른쪽 행을 누르면 그 자리로 가요.' · 실루엣 '몸을 바꿔 보거나 슬라이더를 움직여 보세요. 적용 전에는 미리보기예요.'
  //   검증 '줄을 누르면 기준과 근거가 펼쳐져요. …' · 아카이브 '표에서 버전을 골라요. 빨간 선이 바뀐 곳이에요.' · 출력 '내보낼 파일을 고르고 내보내기를 눌러요. 인쇄하면 10cm 칸을 자로 재 보세요.'(출력 화면 파일 정보 아래 인쇄 안내 한 줄로 남음)
  //   시작 단계 '티셔츠를 골랐어요. 다음으로 갈까요?' · '모르면 레귤러 저지로 두세요. …' · '필수는 가슴단면과 총장이에요. …'(시작 03 머리 설명과 중복) · '이대로 만들까요? 오른쪽 맨 위 …'
  enter: { start: '', work: '', sil: '', verify: '', archive: '', out: '' },
  // 시작 화면 단계별(지움)
  step: ['', '', '', ''],
  // r4 B2: 필수 값이 비어 `다음`이 꺼진 이유. 이름은 ' · '로 잇고 마지막 이름의 받침으로 을/를
  needRequired: (names) => `${names.join(' · ')}${batchim(names[names.length - 1]) ? '을' : '를'} 직접 넣으면 다음으로 갈 수 있어요.`,
  reqDone: '',   // P4c 지움: '필수 값을 다 넣었어요. 다음으로 갈 수 있어요.'
  // r4 B5: 성적서 실패 · 경고에서 작업실로 왔을 때
  fixFrom: (check, st, where) => `성적서 ${st}: ${check} — 관련된 곳은 ${where}${batchim(where) ? '이에요' : '예요'}.`,
  sil: { preview: '' },   // P4c 지움: '미리보기 중이에요. 마음에 들면 적용하세요.'(적용 · 취소 막대가 이미 보임)
  // 작업실 사양 행 스테퍼(r2): 누르면 미리보기, 마지막으로 누른 뒤 1초에 버전 하나로 저장
  stepPreview: '',   // P4c 지움: '미리보기예요. 손을 떼면 1초 뒤 새 버전으로 저장해요.'
  // 화면 1203-1 선 고치기(핸들): 이유 · 이력 문장은 엔진 응답 그대로 끼워 넣는다
  drag: {
    stopped: (reason) => `여기서 멈춰요. ${reason}`,
    done: (label) => `고쳤어요. ${label}`,
    doneStopped: (label, reason) => `한계에서 멈췄어요. ${label} — ${reason}`,
    cancel: '고치기를 취소했어요.',
  },
  // 검증 리포트(출력 화면). 항목을 누르면 기준·실측·출처가 펼쳐진다
  verify: { enter: '', pick: (name, st) => `${name} — ${st}`, },
  dimRange: (name, lim) => `${name}${batchim(name) ? '은' : '는'} ${lim} 안에서 넣어 주세요.`,
  dimPick: () => '',   // P4c 지움: '① 가슴단면을 재서 넣어요.'(행이 이미 골라져 보임)
  // 셔츠(엔진 준비 중일 때의 안내 포함). 기능 플래그는 app/shirt-ui.js SHIRT_ENABLED
  shirt: {
    picked: '셔츠를 골랐어요. 제도 엔진은 아직 준비하고 있어요.',
    notReady: '셔츠는 제도 엔진을 준비하고 있어요. 지금은 티셔츠로 만들 수 있어요.',
    useTee: '티셔츠로 만들기',
    noEngine: '셔츠 제도 엔진이 아직 연결되지 않았어요. 화면은 여기까지 볼 수 있어요.',
    step: ['', '', '', ''],   // P4c 지움(티셔츠 단계 안내와 같은 이유)
    sil: '',   // P4c 지움: '셔츠를 몸에 꿰매 입혀요. 칼라 깃 없이 스탠드까지 보여요.'
    opt: (label) => `${label}${/[가-힣]$/.test(label) && (label.charCodeAt(label.length - 1) - 0xac00) % 28 && (label.charCodeAt(label.length - 1) - 0xac00) % 28 !== 8 ? '으로' : '로'} 바꿨어요. 도식에서 확인해 보세요.`,
  },
  empty: '먼저 패턴을 만들어 주세요. 시작 탭이나 Claude 대화에서 만들 수 있어요.',
  thinking: { create: '패턴을 그리는 중이에요.', modify: '고치는 중이에요.', chat: '대화에서 고치는 중이에요.' },
  done: {
    create: (v) => `패턴을 만들었어요. 이제 v${v}이에요.`,
    createChat: (v) => `대화에서 패턴을 만들었어요. 이제 v${v}이에요.`,
    modify: (label) => `고쳤어요. ${label}`,
    modifyChat: (v, label) => `대화에서 고쳤어요. v${v} ${label}`.trim(),
    apply: '적용했어요. 새 버전이 생겼어요.',
    body: (name) => `모델을 바꿨어요. ${name}`,
    back: (v) => `v${v}로 되돌렸어요.`,
  },
  // 되묻기: 서버 문장을 그대로 쓰되, 한쪽/전체 버튼을 붙인다
  // 12/15 N2: 엔진 입력 범위 오류(`lengthCm: 30~110 범위 밖입니다 (171)`)는 키 이름 그대로 보였다 → 부위 이름 · cm 문장으로(엔진 문장은 그레이딩 풀이가 정규식으로 읽어 그대로 둔다)
  ask: (text) => keyKo(String(text).replace(/\s*문장에 .*$/, '')), // 버튼으로 답하므로 "문장에 ~를 넣어 주세요"는 뺀다
  askButtons: { one: '한쪽 (단면)', all: '전체 (둘레)' },
  error: {
    generic: (why) => `${keyKo(why)} 값을 바꿔서 다시 해 볼까요?`,
    validation: (why) => `${why}`,
    sil3d: '3D를 불러오지 못했어요. 작업실에서 이어서 해 주세요.',
  },
  listening: '어떻게 다듬을까요? 예) 기장 5cm 줄여줘',
  link: '연결이 끊겼어요. 새로고침하면 이어져요.',
}
