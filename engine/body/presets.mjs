// 몸 프리셋 읽기. Node는 파일, 브라우저(사진 카피 Worker, P 12/15)는 같은 파일을 정적 경로로(engine/draft/readjson.mjs). 화면은 예전처럼 /api/bodies로 받는다
import { readJson } from '../draft/readjson.mjs'
const dir = new URL('./presets/', import.meta.url)
export const bodies = Object.fromEntries(await Promise.all(['designer-f', 'designer-m'].map(async (id) => [id, await readJson(new URL(`${id}.json`, dir))])))
export const DEFAULT_BODY = 'designer-m'
export const getBody = (id) => bodies[id] || bodies[DEFAULT_BODY]
