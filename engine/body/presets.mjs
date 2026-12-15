// Node 전용: 몸 프리셋 읽기. (브라우저는 /api/bodies로 받는다)
import fs from 'node:fs'
const dir = new URL('./presets/', import.meta.url)
export const bodies = Object.fromEntries(['designer-f', 'designer-m'].map((id) => [id, JSON.parse(fs.readFileSync(new URL(`${id}.json`, dir), 'utf8'))]))
export const DEFAULT_BODY = 'designer-m'
export const getBody = (id) => bodies[id] || bodies[DEFAULT_BODY]
