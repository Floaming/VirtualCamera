import type { OpDef } from '../types'

export const blur: OpDef = {
    id: 'blur',
    label: '高斯模糊',
    icon: 'blur',
    fields: [{ key: 'k', label: '核大小', type: 'number', def: 5, min: 1, max: 31, step: 2, slider: true }],
    apply(cv, src, p) {
        const k = Number(p.k)
        if (k < 1 || k % 2 === 0) throw new Error('高斯模糊核必须是正奇数')
        const dst = new cv.Mat()
        cv.GaussianBlur(src, dst, new cv.Size(k, k), 0)
        return dst
    },
}
