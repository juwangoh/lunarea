// 12/15 W: 프로젝트 맨 위 .env를 읽어 process.env에 넣는다(의존성 없음). 이미 설정된 환경 변수가 우선한다.
// 형식: KEY=값 (# 주석, 빈 줄, 따옴표 허용). 값이 비어 있으면 넣지 않는다(.env.example을 그대로 복사해도 기본값이 쓰인다).
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const file = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.env')
try {
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const m = line.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/)
    if (!m) continue
    let v = m[2].trim()
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1)
    else v = v.replace(/\s+#.*$/, '')
    if (v !== '' && process.env[m[1]] === undefined) process.env[m[1]] = v
  }
} catch { /* .env가 없으면 그냥 넘어간다 */ }
