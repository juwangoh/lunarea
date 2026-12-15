// 원단 물성 SI(td-fix-01 7절). 공개 KES-FB 측정값을 SI로 바꿔 시뮬 강성으로 쓴다. 순수 JS(Node·브라우저 공용, engine/fabric은 화면에 공개되지 않아 값을 여기 둔다).
//
// 출처: Ramaiah 외, KES-FB 편·직물 비교(무가공, 시험편 5개 × 10회 평균) https://static.fibre2fashion.com/articleresources/PdfFiles/60/5963.pdf
//   단위: B 굽힘 강성 gf·cm²/cm, G 전단 강성 gf/(cm·deg), LT 인장 선형성(–), WT 인장 에너지 gf·cm/cm², 최대 하중 Fm = 500 gf/cm(KES 표준)
// SI 바꾸기(td-fix-01 7절):
//   B[N·m] = B × 9.807e-5,  G[N/m/rad] = G × 56.2,  Fm = 500 gf/cm = 490 N/m [가정: Fm은 원문 표에 없음(KES 표준값으로 둠), research/phys-02.md]
//   최대 신장 EMT = 2·WT / (Fm·LT)  (WT = ½·Fm·EMT·LT)   → 저지 20.7%, 셔츠감 6.6% [가정: Fm에서 유도, 원문에 EMT 없음]. 원문 시료 무게 125 g/m²(프리셋 170·110과 다름)
//   인장 곡선 F = Fm·(ε/EMT)^p, LT = 2/(p+1) → p = 2/LT − 1 (곡선 아래 넓이가 LT가 되는 거듭제곱 곡선) [유도]
//   시뮬 인장 강성 E = F_REF / ε(F_REF): 참조 장력 F_REF = 5 N/m에서의 할선 강성. 티셔츠가 받는 장력은 자중(약 1 N/m)·솔기·넥 당김(수 N/m)이라
//   KES 최대 하중(490 N/m)의 할선(저지 2.4 kN/m)보다 이 범위의 값이 맞다(Clyde 2017: 실제 시뮬 핵심은 200 N/m 이하). → 저지 200 · 셔츠감 530 N/m
//   (10 N/m면 저지 291 N/m. 옛 [가정] 값(장력 100 N/m에서 위사 65%·경사 35% = 154·286 N/m)은 이 5 N/m 할선(147·273)과 거의 같았다)
export const KES = {
  jersey: { src: 'Ramaiah KES-FB 면 싱글 저지(내의용)', B: 0.0066, G: 0.47, LT: 0.632, WT: 32.78 },
  shirting: { src: 'Ramaiah KES-FB 면 평직 셔츠감', B: 0.0270, G: 0.52, LT: 0.597, WT: 9.91 },
}
export const F_REF = 5 // N/m
const FM = 490 // N/m (500 gf/cm)

/** KES 한 줄 → SI {E[N/m], B[N·m], G[N/m/rad], emt} */
export function kesToSI(k) {
  const emt = (2 * k.WT) / (500 * k.LT), p = 2 / k.LT - 1
  const eps = emt * Math.pow(F_REF / FM, 1 / p)
  return { E: F_REF / eps, B: k.B * 9.807e-5, G: k.G * 56.2, emt, p }
}
const SI = { jersey: kesToSI(KES.jersey), shirting: kesToSI(KES.shirting) }

// 프리셋 → 기준 KES 샘플. 기준 프리셋(측정 샘플과 같은 종류)은 KES 값 그대로, 같은 계열의 다른 프리셋은 기준 프리셋 대비 상대값(프리셋의 stretch·bend 비)으로 늘이고 줄인다.
// 방향(위사·경사) 비는 KES 표가 방향 평균이라 프리셋의 상대값을 쓴다(기하평균을 KES에 맞춘다). 립·심지는 공개 측정값이 없어 SI 없음(기존 상대값 경로).
const FAMILY = {
  knit: { ref: 'cot-sj-170', si: SI.jersey, refStretch: { weft: 0.65, warp: 0.35 }, refBend: { weft: 0.02, warp: 0.025 } },
  woven: { ref: 'cot-broad-110', si: SI.shirting, refStretch: { weft: 0.05, warp: 0.03 }, refBend: { weft: 0.05, warp: 0.06 } },
}
const gm = (o) => Math.sqrt(o.weft * o.warp)

/** garment.fabric(또는 같은 모양) → si {E:{weft,warp}, B:{weft,warp}, G, source} | null */
export function fabricSI(f) {
  if (!f || f.role === 'trim' || !f.stretch || !f.bend) return null
  const fam = FAMILY[f.type === 'woven' ? 'woven' : 'knit']
  if (f.type !== 'woven' && /rib|립/.test(f.presetId || f.id || '')) return null
  // 인장: 기하평균 E = KES E × (기준 늘어남 / 이 프리셋 늘어남), 방향 비는 프리셋 값의 역수 비
  const Eg = fam.si.E * (gm(fam.refStretch) / gm(f.stretch)), E = { weft: Eg * Math.sqrt(f.stretch.warp / f.stretch.weft), warp: Eg * Math.sqrt(f.stretch.weft / f.stretch.warp) }
  const Bg = fam.si.B * (gm(f.bend) / gm(fam.refBend)), B = { weft: Bg * Math.sqrt(f.bend.weft / f.bend.warp), warp: Bg * Math.sqrt(f.bend.warp / f.bend.weft) }
  const id = f.presetId || f.id
  return { E, B, G: fam.si.G, source: id === fam.ref ? `KES: ${fam === FAMILY.knit ? KES.jersey.src : KES.shirting.src}` : `KES 기준(${fam.ref}) × 프리셋 상대값` }
}

/** 굽힘 강성 B[N·m] {weft, warp} — 이면각 굽힘(solver.mjs)이 바로 쓴다(카라 B단계 ②).
 *  si(KES 기반)가 있으면 그 값. 없는 원단(립·셔츠 심지)은 같은 계열 KES 기준 × 프리셋 bend 상대값.
 *  [근거 없음: 립 1×1·접착 심지의 KES B 공개값을 아직 못 찾음 — research/phys-01.md 반영 대기] */
export function bendSI(f) {
  if (!f || !f.bend) return { weft: SI.jersey.B, warp: SI.jersey.B }
  const s = fabricSI(f)
  if (s) return s.B
  const fam = FAMILY[f.type === 'woven' ? 'woven' : 'knit']
  const Bg = fam.si.B * (gm(f.bend) / gm(fam.refBend))
  return { weft: Bg * Math.sqrt(f.bend.weft / f.bend.warp), warp: Bg * Math.sqrt(f.bend.warp / f.bend.weft) }
}

/** 접착 심지를 붙인 셔츠 부속(칼라 스탠드·깃·커프)의 복합 굽힘비(복합포 B / 겉감 1겹 B).
 *  참고 문헌: Kanayama & Niwa 1982, Sen'i Kikai Gakkaishi 35(1) T12–T22 — 복합/겉감 비 1.9~14.8(평균 경사 4.8 · 위사 5.7, n=115). 원문의 2.0~9.7은 α = Bc/(Bf+Bl)(실제 1.51~9.73)로 다른 정의(research/phys-02.md).
 *  [근거 약함: 정장감(울 수팅)+정장 앞판 심지 대상 연구, 셔츠 심지 측정 대기 — docs/measure-1201.md] 4.4는 위 평균 근처라는 것 말고는 근거가 아니다.
 *  [유도값, 실측 대기] 결과 B = 2.65e-6 × 4.4 ≈ 1.2e-5 N·m — Zhang 2018 PolyU 학위논문의 무른 심지 적층 유도값(겉감의 4.3~5배, 약 1.2e-5 N·m)과 같은 크기(research/phys-03.md) */
export const FUSED_RATIO = { lo: 1.9, hi: 14.8, use: 4.4 }
/** 셔츠 접착 부속 원단: 겉감(body) 위에 심지를 붙인 복합포. 굽힘 B = 겉감 B × FUSED_RATIO(겹 수로 곱하지 않는다: 접착 복합보는 겹 합이 아님, phys-01 1-2절),
 *  인장·질량은 겉감 × 겹 수(solver가 layers로 곱함) + 심지 무게(trimProps.gsm [근거 없음: 심지 g/m² 공개값 없음 — 프리셋 값]) */
export function fusedSI(body, trimProps, ratio = FUSED_RATIO.use) {
  const si = fabricSI(body)
  if (!si) return null
  return { E: si.E, B: { weft: si.B.weft * ratio, warp: si.B.warp * ratio }, G: si.G, source: `겉감 KES × 접착 복합비 ${ratio.toFixed(2)} [근거 약함: Kanayama & Niwa 1982 정장감 1.9~14.8]` }
}
