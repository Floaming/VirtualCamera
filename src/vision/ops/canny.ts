import type { OpDef } from '../types'
import { ensureGray } from './ensure'

export const canny: OpDef = {
    id: 'canny',
    label: '边缘检测',
    icon: 'edge',
    fields: [
        { key: 'low', label: '低阈值', type: 'number', def: 50, min: 0, max: 255, slider: true },
        { key: 'high', label: '高阈值', type: 'number', def: 200, min: 0, max: 255, slider: true },
    ],
    apply(cv, src, p) {
        const low = Number(p.low)
        const high = Number(p.high)
        if (low >= high) throw new Error('Canny 低阈值必须小于高阈值')

        const dst = new cv.Mat()
        const g = ensureGray(cv, src)
        try {
            cv.Canny(g.mat, dst, low, high)
            return dst
        } catch (e) {
            dst.delete()
            throw e
        } finally {
            if (g.owned) g.mat.delete()
        }
    },
}