import type { OpDef } from '../types'

/**
 * 伽马校正（教材约定：γ < 1 变亮，γ > 1 变暗）
 *   out = 255 · (in / 255) ^ γ
 * 不是逐像素算 pow，而是先造一张 256 项查找表，再用 cv.LUT 一次映射完。
 */
export const gamma: OpDef = {
    id: 'gamma',
    label: '伽马校正',
    icon: 'gamma',
    fields: [
        {
            key: 'g',
            label: 'γ（<1 变亮）',
            type: 'number',
            def: 1,
            min: 0.1,
            max: 4,
            step: 0.05,
            slider: true,
        },
    ],
    apply(cv, src, p) {
        if (src.depth() !== cv.CV_8U) throw new Error('伽马校正只支持 8 位图')
        const g = Math.min(4, Math.max(0.1, Number(p.g) || 1))

        const table: number[] = []
        for (let i = 0; i < 256; i++) table.push(Math.round(255 * Math.pow(i / 255, g)))
        // 单通道 LUT 会作用于每一个通道（三通道图也适用）
        const lut = cv.matFromArray(256, 1, cv.CV_8UC1, table)
        const dst = new cv.Mat()
        try {
            cv.LUT(src, lut, dst)
            return dst
        } catch (e) {
            dst.delete()
            throw e
        } finally {
            lut.delete()
        }
    },
}
