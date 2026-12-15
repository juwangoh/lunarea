// 차이 카드 "왜" 한 줄 + 출처(positioning-v1 E5 "선생님의 목소리": 명령하지 않고 이유를 말한다).
// 근거가 없는 칸은 why를 비운다(지어내지 않음). 근거 문서: research/02-패턴변화와-실루엣.md · accuracy-01.md · shirt-01.md · td-fix-01.md.
// 규칙표 RULES[카드 key] = { tshirt?, shirt?, any? } 아래에 up(수치가 커짐)·down(작아짐) 규칙 목록. 위에서부터 when(card)이 참인 첫 규칙을 쓴다.
// card = compare.mjs 카드({ diff, current, extra… }, mm). 방향은 diff 부호(옷 − 원형 블록).
// 인용 출처 id는 engine/verify/sources.mjs SOURCES에 있어야 한다(test/run.mjs가 확인).

// 근거 표기: [02-3D] = research/02 3절 D(소매산·소매통), [02-4] = 4절(가슴 여유 표), [02-3E] = 3절 E(드롭 숄더), [shirt-1] = shirt-01 1절 옵션표
export const RULES = {
  chestEase: {
    any: {
      up: [
        { when: (c) => c.current >= 200, why: '가슴 여유가 20cm를 넘으면 매우 루즈한 핏이라, 몸판이 몸에서 크게 떨어져요.', sources: ['S10'], basis: '[02-4] 매우 루즈 8″(20cm) 이상, 박시 = 가슴 여유 큼(02 표)' },
        { when: (c) => c.current >= 125, why: '가슴 여유가 12.5cm를 넘으면 루즈 핏이라, 몸판이 몸에서 떨어져 박시해져요.', sources: ['S10'], basis: '[02-4] 루즈 5~8″(12.5~20cm)' },
        { when: () => true, why: '가슴 여유가 늘수록 몸판이 몸에서 떨어져요. 세미피티드는 10~12.5cm가 기준이에요.', sources: ['S10'], basis: '[02-4] 세미피티드 4~5″(10~12.5cm)' },
      ],
      down: [
        { when: (c) => c.current < 75, why: '가슴 여유가 7.5cm보다 작으면 피티드보다 더 몸에 붙어요.', sources: ['S10'], basis: '[02-4] 피티드 3~4″(7.5~10cm)' },
        { when: () => true, why: '가슴 여유가 줄수록 몸판이 몸에 붙어요. 피티드는 7.5~10cm가 기준이에요.', sources: ['S10'], basis: '[02-4] 피티드 3~4″(7.5~10cm)' },
      ],
    },
  },
  shoulderDrop: {
    any: {
      up: [
        { when: (c) => c.current >= 50, why: '어깨점이 5cm 넘게 내려오면 오버사이즈가 되고, 소매산이 낮아져 겨드랑이 주름이 생겨요.', sources: ['S10', 'S17'], basis: '[02-3E·D] 어깨점 바깥 이동 + 진동 하강 + 소매산↓ = 드롭 숄더·오버사이즈, 소매산↓·소매통↑ = 겨드랑이 주름↑ / accuracy-01 드롭 숄더 규칙(진동 깊게·소매산 낮게)' },
        { when: () => true, why: '어깨가 넓어지면 소매산이 낮아져, 팔을 내릴 때 겨드랑이 주름이 생겨요.', sources: ['S10', 'S17'], basis: '[02-3D] 소매산↓·소매통↑ → 활동성↑·겨드랑이 주름↑ / positioning-v1 E5 예문' },
      ],
      down: [
        { when: () => true, why: '어깨가 좁아지면 소매산이 높아져, 몸에는 붙지만 팔을 들기가 불편해요.', sources: ['S10', 'S17'], basis: '[02-3D] 소매산↑·소매통↓ → 슬림·테일러드, 팔 들기 제한' },
      ],
    },
  },
  armholeDepth: {
    // 방향별 효과(진동만 깊게/얕게)는 1차 출처가 없다(02 3절 [추론, 출처 없음]). 근거가 있는 "삼각 관계"만 방향 없이 쓴다.
    any: {
      up: [{ when: () => true, why: '진동을 바꾸면 소매산과 소매통도 함께 달라져요. 셋이 삼각형으로 묶여 있어요.', sources: ['S10'], basis: '[02-3D] 소매산 높이·소매통·진동둘레 삼각 관계(dresspatternmaking Sleeve Part 3). 방향성은 근거 없음' }],
      down: [{ when: () => true, why: '진동을 바꾸면 소매산과 소매통도 함께 달라져요. 셋이 삼각형으로 묶여 있어요.', sources: ['S10'], basis: '[02-3D] 같음. 방향성은 근거 없음' }],
    },
  },
  length: {
    // 티셔츠: 기장을 길게·짧게 할 때의 이유를 말하는 출처가 없다(P&C 70·QVC 71~72는 기준값일 뿐) → 비움.
    shirt: {
      up: [{ when: () => true, why: '기장이 길수록 엉덩이를 더 덮어요. 드레스 셔츠 기본은 엉덩이선까지 거리의 1.25배예요.', sources: ['S18'], basis: '[shirt-1] lengthBonus 25%: 밑단 = (HPS→엉덩이선) × 1.25' }],
      down: [{ when: () => true, why: '기장이 짧아지면 엉덩이를 덮는 분량이 줄어요. 드레스 셔츠 기본은 엉덩이선까지 거리의 1.25배예요.', sources: ['S18'], basis: '[shirt-1] 같음' }],
    },
  },
  sleeve: {
    any: {
      up: [
        { when: (c) => (c.extra?.[0]?.current ?? 0) >= 100, why: '소매통 여유가 10cm쯤 되면 뻗기는 편하지만, 소매가 팔에서 떠서 퍼져요.', sources: ['S10'], basis: '[02-3D] 소매통 여유 2″→4″: 앞으로 뻗기 좋아지지만 팔 윤곽에서 떠서 퍼짐(dresspatternmaking Part 3)' },
        { when: () => true, why: '소매통이 넓어지면 활동성은 늘지만, 겨드랑이 주름이 생겨요.', sources: ['S10', 'S17'], basis: '[02-3D] 소매산↓·소매통↑ → 활동성↑·겨드랑이 주름↑' },
      ],
      down: [
        { when: (c) => (c.extra?.[0]?.current ?? 1e9) <= 50, why: '소매통 여유가 5cm 이하로 줄면, 앞으로 팔을 뻗을 때 소매가 당겨요.', sources: ['S10'], basis: '[02-3D] 소매통 여유 2″(≈5cm)에서는 앞으로 뻗을 때 당겼다(dresspatternmaking Part 3)' },
        { when: () => true, why: '소매통이 좁아지면 팔에는 붙지만, 팔을 들기가 불편해져요.', sources: ['S10', 'S17'], basis: '[02-3D] 소매산↑·소매통↓ → 슬림·테일러드, 팔 들기 제한' },
      ],
    },
  },
  collarEase: {
    shirt: {
      up: [{ when: () => true, why: '칼라 여유가 기본보다 커지면 목이 헐렁해져요. 셔츠 칼라 기본은 목둘레의 2%예요.', sources: ['S18'], basis: '[shirt-1] collarEase 2%(넥라인 = 칼라 스탠드 = 목둘레 × 1.02)' }],
      down: [{ when: () => true, why: '칼라 여유가 기본보다 줄면 목이 조여요. 셔츠 칼라 기본은 목둘레의 2%예요.', sources: ['S18'], basis: '[shirt-1] 같음' }],
    },
  },
}

/** 카드 하나의 why·sources를 고른다. 바뀌지 않았거나 근거가 없으면 { why: '', sources: [] }. item: 'tshirt'|'shirt' */
export function pickWhy(card, item = 'tshirt') {
  const none = { why: '', sources: [] }
  if (!card.changed) return none
  const r = RULES[card.key]
  const set = r && (r[item] || r.any)
  if (!set) return none
  const hit = (set[card.diff > 0 ? 'up' : 'down'] || []).find((x) => x.when(card))
  return hit ? { why: hit.why, sources: [...hit.sources] } : none
}
/** compare.mjs 카드 배열에 why·sources를 붙인다(제자리 수정). */
export function attachWhy(cards, item) {
  for (const c of cards) Object.assign(c, pickWhy(c, item))
  return cards
}
