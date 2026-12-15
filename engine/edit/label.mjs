/** 옛 이력 문장 표시(12/3 사용자 교정): 저장된 글은 그대로 두고 보일 때만 '당기기'를 뺀다. `… (당기기, 한계에서 멈춤)` → `… (한계에서 멈춤)` */
export const showLabel = (s) => (typeof s === 'string' ? s.replace(/\s*\(당기기\)/g, '').replace(/\(당기기,\s*/g, '(') : s)
