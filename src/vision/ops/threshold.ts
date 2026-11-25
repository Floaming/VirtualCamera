import type { OpDef } from '../types'

export const threshold: OpDef = {
    id: 'threshold',
    label: '二值化',
    fields: [{ key: 'thres', label: '阈值', type: 'number', def: 125, min: 0, max: 255 }],
    apply(cv, src, p) {
        const t = Number(p.thres)
        const dst = new cv.Mat()
        
        // 如果是灰度图，直接二值化
        if (src.channels() === 1) {
            cv.threshold(src, dst, t, 255, cv.THRESH_BINARY)
            return dst
        }
        // 如果是彩色图，先转灰度图，再二值化
        const gray = new cv.Mat()
        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)
        cv.threshold(gray, dst, t, 255, cv.THRESH_BINARY)
        gray.delete()
        return dst
    }
}