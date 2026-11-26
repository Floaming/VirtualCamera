import type { OpDef } from '../types'
import { ensureGray } from './ensure'

export const threshold: OpDef = {
    id: 'threshold',
    label: '二值化',
    fields: [{ key: 'thres', label: '阈值', type: 'number', def: 125, min: 0, max: 255 }],
    apply(cv, src, p) {
        const dst = new cv.Mat()
        const g = ensureGray(cv, src)
        try {
            cv.threshold(g.mat, dst, Number(p.thres), 255, cv.THRESH_BINARY)
            return dst
        } catch (e) {
            dst.delete()
            throw e
        } finally {
            if (g.owned) g.mat.delete()
        }
    },
}