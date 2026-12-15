// 컴파일 실패를 던지지 않고 이유가 든 IR로 돌려준다(12/4 E 후속). validateIR가 meta.compileError를 오류 한 줄로 낸다.
import { irShell } from './compile.mjs'
export function safeIR(compile, garment) {
  try { return compile(garment) } catch (e) {
    const ir = irShell({ item: garment?.item || 'unknown', label: '컴파일 실패' })
    ir.meta.compileError = `봉제 데이터를 만들지 못했다(필요한 조각·변이 없거나 모양이 무너짐: ${String(e?.message || e).slice(0, 100)})`
    return ir
  }
}
