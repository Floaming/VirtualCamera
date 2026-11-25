import type { OpDef } from '../types'

export const canny: OpDef = {
    id: 'canny',
    label: '边缘检测',
    fields: [
        { key: 'low', label: '低阈值', type: 'number', def: 50, min: 0, max: 255 },
        { key: 'high', label: '高阈值', type: 'number', def: 200, min: 0, max: 255 },
    ],
    apply(cv, src, p) {
        const low = Number(p.low)
        const high = Number(p.high)
        const dst = new cv.Mat()

        // 如果是灰度图，直接二值化
        if (src.channels() === 1) {
            cv.Canny(src, dst, low, high)
            return dst
        }
        // 如果是彩色图，先转灰度图，再二值化
        const gray = new cv.Mat()
        cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)
        cv.Canny(gray, dst, low, high)
        gray.delete()
        return dst
    },
}