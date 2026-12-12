import type { OpDef } from '../types'

export const gray: OpDef = {
    id: 'gray',
    label: '灰度',
    icon: 'gray',
    fields: [],
    apply(cv, src) {
        if (src.channels() === 1) return src.clone()
        const dst = new cv.Mat()
        cv.cvtColor(src, dst, cv.COLOR_RGBA2GRAY)
        return dst
    },
}