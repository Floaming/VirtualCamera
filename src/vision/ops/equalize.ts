import type { OpDef } from '../types'

/**
 * 直方图均衡：把灰度分布摊平，暗部细节会被拉出来
 * 只做灰度——彩色图请先加「灰度」算子。
 */
export const equalize: OpDef = {
    id: 'equalize',
    label: '直方图均衡',
    icon: 'equalize',
    fields: [],
    apply(cv, src) {
        if (src.channels() !== 1) {
            throw new Error('直方图均衡需要 8 位单通道图，请先加「灰度」')
        }
        if (src.depth() !== cv.CV_8U) throw new Error('直方图均衡只支持 8 位图')

        const dst = new cv.Mat()
        try {
            cv.equalizeHist(src, dst)
            return dst
        } catch (e) {
            dst.delete()
            throw e
        }
    },
}
