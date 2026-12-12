import type { OpDef } from '../types'

export interface ContourInfo {
    x: number
    y: number
    w: number
    h: number
    area: number
    perimeter: number
}

// 抽样检查：二值图只允许 0 / 255
function assertBinary(cv: any, m: any) {
    if (m.type() !== cv.CV_8UC1) {
        throw new Error('轮廓检测需要 8 位单通道图，请先加「灰度」「二值化」算子')
    }
    const d = m.data
    const step = 37
    let bad = 0
    let n = 0
    for (let i = 0; i < d.length; i += step) {
        n++
        if (d[i] !== 0 && d[i] !== 255) bad++
    }
    if (bad / n > 0.01) throw new Error('轮廓检测需要二值图，请先加「二值化」算子')
}

export const contours: OpDef = {
    id: 'contours',
    label: '轮廓检测',
    icon: 'contour',
    fields: [
        { key: 'minArea', label: '最小面积', type: 'number', def: 500, min: 0, max: 100000 },
        {
            key: 'mode', label: '提取模式', type: 'select', def: 'external',
            options: [
                { value: 'external', label: '只看最外层' },
                { value: 'list', label: '全部（含嵌套）' },
            ],
        },
        {
            key: 'draw', label: '标注方式', type: 'select', def: 'box',
            options: [
                { value: 'box', label: '外接矩形' },
                { value: 'contour', label: '轮廓线' },
                { value: 'both', label: '两者都画' },
            ],
        },
    ],
    apply(cv, src, p, ctx) {
        assertBinary(cv, src)

        const minArea = Number(p.minArea)
        const found = new cv.MatVector()
        const hierarchy = new cv.Mat()
        let out: any = null

        try {
            const mode = p.mode === 'list' ? cv.RETR_LIST : cv.RETR_EXTERNAL
            cv.findContours(src, found, hierarchy, mode, cv.CHAIN_APPROX_SIMPLE)

            out = new cv.Mat()
            cv.cvtColor(src, out, cv.COLOR_GRAY2RGBA)

            const list: ContourInfo[] = []
            const green = new cv.Scalar(0, 255, 0, 255)
            const blue = new cv.Scalar(0, 140, 255, 255)
            const mark = p.draw === 'contour' ? green : blue

            for (let i = 0; i < found.size(); i++) {
                const c = found.get(i)
                try {
                    const area = cv.contourArea(c)
                    if (area < minArea) continue

                    const r = cv.boundingRect(c)
                    list.push({
                        x: r.x, y: r.y, w: r.width, h: r.height,
                        area: Math.round(area),
                        perimeter: Math.round(cv.arcLength(c, true)),
                    })
                    if (p.draw !== 'contour') {
                        cv.rectangle(out, new cv.Point(r.x, r.y),
                            new cv.Point(r.x + r.width, r.y + r.height), blue, 1)
                    }
                    if (p.draw !== 'box') cv.drawContours(out, found, i, green, 2)
                    cv.putText(out, `#${list.length}`, new cv.Point(r.x, Math.max(12, r.y - 6)),
                        cv.FONT_HERSHEY_SIMPLEX, 0.5, mark, 1)
                } finally {
                    c.delete()
                }
            }

            ctx.data.contours = list
            ctx.log(`检出 ${found.size()} 个轮廓，面积 ≥ ${minArea} 的保留 ${list.length} 个`)
            return out
        } catch (e) {
            if (out) out.delete()
            throw e
        } finally {
            found.delete()
            hierarchy.delete()
        }
    },
}