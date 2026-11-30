import { mmPerPixel as mmPerPx, type CameraSpec } from './camera'

/**
 * 一像素代表多少毫米。source 记录这个数是"算"出来的还是"标"出来的：
 * 两者可信度不同（算 ±2%，标 ±0.5%），界面要能区分。
 */
export interface Scale {
    mmPerPixel: number
    source: 'spec' | 'reference' | 'manual'
}

/** 由相机参数推算 */
export function fromSpec(spec: CameraSpec, distance: number): Scale {
    return { mmPerPixel: mmPerPx(spec, distance), source: 'spec' }
}

/**
 * 由已知尺寸的参照物反推。refPx 是在图里量到的像素数。
 * 除数不合法就抛——比例尺错了下游全是错的。
 */
export function fromReference(refMm: number, refPx: number): Scale {
    if (!Number.isFinite(refMm) || refMm <= 0) throw new Error('参照物实际长度必须大于 0')
    if (!Number.isFinite(refPx) || refPx <= 0) throw new Error('参照物像素长度必须大于 0')
    return { mmPerPixel: refMm / refPx, source: 'reference' }
}

export function toMm(px: number, s: Scale): number {
    return px * s.mmPerPixel
}

export function toPx(mm: number, s: Scale): number {
    return mm / s.mmPerPixel
}

/** 两点间的像素距离（标定时点两个端点） */
export function pixelDistance(x1: number, y1: number, x2: number, y2: number): number {
    return Math.hypot(x2 - x1, y2 - y1)
}

/** b 相对 a 的偏差，如 −0.045 表示标定值比计算值小 4.5% */
export function deviation(a: Scale, b: Scale): number {
    return (b.mmPerPixel - a.mmPerPixel) / a.mmPerPixel
}

/** 这套比例尺下，还能可靠测出的最小尺寸（约 3 像素） */
export function minFeature(s: Scale): number {
    return s.mmPerPixel * 3
}

/** 轮廓外接矩形 → 实际毫米尺寸 */
export function boxToMm(box: { width: number; height: number }, s: Scale) {
    return { width: toMm(box.width, s), height: toMm(box.height, s) }
}