// pt-shirt: 레귤러핏 남성 드레스 셔츠 v1 (docs/shirt-v1.md). FreeSewing core(MIT) Design 위에 우리 제도(geometry.mjs)를 담는다.
import { Design } from '../../../vendor/freesewing.mjs'
import { frontR, frontL, back, yoke } from './body.mjs'
import { sleeve } from './sleeve.mjs'
import { cuff, placketOver, placketUnder } from './cuff.mjs'
import { collarStand, collar } from './collar.mjs'
export const PtShirt = new Design({ data: { name: 'pt-shirt', version: '1.0.0' }, parts: [frontR, frontL, back, yoke, sleeve, cuff, placketOver, placketUnder, collarStand, collar] })
