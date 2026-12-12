import type { OpDef } from '../types'
import { ensureGray } from './ensure'

export const threshold: OpDef = {
    id: 'threshold',
    label: '二值化',
    icon: 'threshold',
    fields: [
        { key: 'auto', label: '自动阈值(Otsu)', type: 'bool', def: true },
        { key: 'thres', label: '阈值', type: 'number', def: 125, min: 0, max: 255, slider: true },
    ],
    apply(cv, src, p) {
        const dst = new cv.Mat()
        const g = ensureGray(cv, src)
        const flags = p.auto ? cv.THRESH_BINARY | cv.THRESH_OTSU : cv.THRESH_BINARY
        try {
            cv.threshold(g.mat, dst, p.auto ? 0 : Number(p.thres), 255, flags)
            return dst
        } catch (e) {
            dst.delete()
            throw e
        } finally {
            if (g.owned) g.mat.delete()
        }
    },
}