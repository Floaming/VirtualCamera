import type { OpDef } from '../types'
import { ensureGray } from './ensure'

const SHAPES = [
    { value: 'rect', label: '矩形' },
    { value: 'cross', label: '十字' },
    { value: 'ellipse', label: '椭圆' },
]

const SHAPE_CONST: Record<string, string> = {
    rect: 'MORPH_RECT',
    cross: 'MORPH_CROSS',
    ellipse: 'MORPH_ELLIPSE',
}

// 腐蚀与膨胀只差一个 cv 函数名，其余参数、校验、释放完全一样
function make(id: 'erode' | 'dilate', label: string, icon: string): OpDef {
    return {
        id,
        label,
        icon,
        fields: [
            { key: 'k', label: '核大小', type: 'number', def: 3, min: 1, max: 31, step: 2, slider: true },
            { key: 'shape', label: '核形状', type: 'select', def: 'rect', options: SHAPES },
        ],
        apply(cv, src, p) {
            const k = Math.floor(Number(p.k))
            if (!(k >= 1) || k % 2 === 0) throw new Error('形态学核必须是正奇数')

            const g = ensureGray(cv, src)
            const kernel = cv.getStructuringElement(
                cv[SHAPE_CONST[String(p.shape)] ?? 'MORPH_RECT'],
                new cv.Size(k, k),
            )
            const dst = new cv.Mat()
            try {
                // anchor(-1,-1) = 核中心；二值图上只产出 0 / 255
                cv[id](g.mat, dst, kernel, new cv.Point(-1, -1))
                return dst
            } catch (e) {
                dst.delete()
                throw e
            } finally {
                kernel.delete()
                if (g.owned) g.mat.delete()
            }
        },
    }
}

export const erode = make('erode', '腐蚀', 'erode')
export const dilate = make('dilate', '膨胀', 'dilate')
