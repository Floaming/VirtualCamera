import type { CV } from '../cv'

// 确保是单通道灰度图，如果不是，则转灰度图
export function ensureGray(cv: CV, src: any): { mat: any; owned: boolean } {
    if (src.channels() === 1) return { mat: src, owned: false }
    const gray = new cv.Mat()
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)
    return { mat: gray, owned: true }
}