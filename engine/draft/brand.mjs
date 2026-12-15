// 서비스 브랜드 표기(12/14 B1). 엔진 이름은 LUNAREA 그대로, 서비스 브랜드 PAPAYA SLICE 버전은 출력물 머리말만 바꾼다.
// brand 인자 기본값 = 'lunarea' → 표기 · 바이트가 예전과 완전히 같다. 저장 키 · 엔진 식별자 · 환경 변수 이름은 여기서 다루지 않는다(안 바꿈)
export const brandOf = (b) => (b === 'papaya' ? 'papaya' : 'lunarea')
/** 머리말 표기: LUNAREA → 'LUNAREA', PAPAYA → 'PAPAYA SLICE · LUNAREA engine' */
export const brandHead = (b) => (brandOf(b) === 'papaya' ? 'PAPAYA SLICE · LUNAREA engine' : 'LUNAREA')
/** 짧은 표기(조각 안 작은 글자처럼 자리가 좁은 곳): 'LUNAREA' | 'PAPAYA SLICE' */
export const brandShort = (b) => (brandOf(b) === 'papaya' ? 'PAPAYA SLICE' : 'LUNAREA')
/** ASCII 전용 표기(DXF R12 — 이 파일은 ASCII만 쓴다): 'PAPAYA SLICE - LUNAREA engine' */
export const brandAscii = (b) => brandHead(b).replace(' · ', ' - ')
