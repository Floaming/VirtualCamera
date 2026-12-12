import type { OpDef } from '../types'
import { gray } from './gray'
import { gamma } from './gamma'
import { equalize } from './equalize'
import { blur } from './blur'
import { threshold } from './threshold'
import { canny } from './canny'
import { dilate, erode } from './morph'
import { contours } from './contours'

export const OPS: OpDef[] = [gray, gamma, equalize, blur, threshold, canny, erode, dilate, contours]

export const OPS_BY_ID = new Map(OPS.map(o => [o.id, o]))

export function defaultParams(opId: string): Record<string, any> {
    const def = OPS_BY_ID.get(opId)
    if (!def) throw new Error(`未知算子: ${opId}`)
    const p: Record<string, any> = {}
    for (const f of def.fields) p[f.key] = f.def
    return p
}
