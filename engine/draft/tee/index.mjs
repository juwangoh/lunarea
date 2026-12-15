import { Design } from '../../../vendor/freesewing.mjs'
import { front, back } from './body.mjs'
import { sleeve } from './sleeve.mjs'
import { neckband } from './neckband.mjs'
export const PtTee = new Design({ data: { name: 'pt-tee', version: '0.1.0' }, parts: [front, back, sleeve, neckband] })
export { front, back, sleeve, neckband }
