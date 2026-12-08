import type { CV } from './cv'

export type FilterKind = 'gaussian' | 'butterworth' | 'ideal'
export type FilterMode = 'lowpass' | 'highpass' | 'bandpass' | 'bandstop'

export interface FilterSpec {
    kind: FilterKind
    mode: FilterMode
    /** 截止半径（带通/带阻时是中心半径），单位：频谱像素。取值 0..min(rows,cols)/2 */
    d0: number
    /** 带宽，仅 bandpass/bandstop 用；缺省为 d0 的一半 */
    d1?: number
    /** 巴特沃斯阶数，缺省 2。阶数越高过渡越陡，振铃越明显 */
    n?: number
    /** 陷波点，坐标用**中心化**后的频谱坐标（用户看到的那个） */
    notches?: { x: number; y: number; r: number }[]
}

/** 正变换的结果。complex 是 CV_32FC2，尺寸是 pad 过的，不是原图尺寸 */
export interface Spectrum {
    complex: any
    rows: number
    cols: number
    srcRows: number
    srcCols: number
}

/** 距离平方缓存。故意用 Float32Array 而不是 cv.Mat：往 wasm 堆里逐点写要慢一个数量级 */
const distCache = new Map<string, Float32Array>()

/**
 * 每个像素到 DC 的**环绕**距离平方。
 * dft 不移动频谱，DC 在 (0,0)，所以"离中心多远"必须按环绕算，
 * 否则按图像中心建的低通会把 DC 杀掉，输出几乎全黑。
 */
function dist2(rows: number, cols: number): Float32Array {
    const key = `${rows}x${cols}`
    const hit = distCache.get(key)
    if (hit) return hit

    const d = new Float32Array(rows * cols)
    for (let y = 0; y < rows; y++) {
        const dy = Math.min(y, rows - y)
        for (let x = 0; x < cols; x++) {
            const dx = Math.min(x, cols - x)
            d[y * cols + x] = dx * dx + dy * dy
        }
    }
    distCache.set(key, d)
    return d
}

/** 低通形状：d=0 时 1，越远越接近 0 */
function lowpassShape(d: number, kind: FilterKind, d0: number, n: number): number {
    if (kind === 'ideal') return d <= d0 ? 1 : 0
    if (kind === 'gaussian') return Math.exp(-(d * d) / (2 * d0 * d0))
    return 1 / (1 + Math.pow(d / d0, 2 * n))
}

/**
 * 带阻形状：中心处 0，两侧回到 1。
 * d→0 时 ratio 会变成 ±Infinity，但两条式子的极限都正好是 1（放行 DC），
 * 所以这里不需要特判 —— 加了特判反而会让带通把直流放过去，图像变成"低通"的样子。
 */
function bandRejectShape(d: number, kind: FilterKind, center: number, width: number, n: number): number {
    if (kind === 'ideal') return Math.abs(d - center) <= width / 2 ? 0 : 1

    const ratio = (d * d - center * center) / (d * width)
    if (kind === 'gaussian') return 1 - Math.exp(-(ratio * ratio))
    // 巴特沃斯的公式方向与 ratio 相反，取倒数
    return 1 / (1 + Math.pow(Math.abs(1 / ratio), 2 * n))
}

/**
 * 建一个 CV_32FC2 的实值掩膜。
 * 两通道必须填同一个值：cv.multiply 是逐通道相乘，只有"双通道同值"
 * 才等价于 复数 × 实数（这个构建没有 mulSpectrums）。
 */
export function makeFilter(cv: CV, rows: number, cols: number, spec: FilterSpec): any {
    const dist = dist2(rows, cols)
    const mask = new cv.Mat(rows, cols, cv.CV_32FC2)
    const dst = mask.data32F

    const n = spec.n ?? 2
    // 半径/带宽为 0 时公式会出现 0/0 = NaN，夹一个极小值兜底
    const d0 = Math.max(1e-6, spec.d0)
    const width = Math.max(1e-6, spec.d1 ?? spec.d0 / 2)
    const total = rows * cols

    for (let i = 0; i < total; i++) {
        const d = Math.sqrt(dist[i])
        let v: number

        switch (spec.mode) {
            case 'lowpass':
                v = lowpassShape(d, spec.kind, d0, n)
                break
            case 'highpass':
                v = 1 - lowpassShape(d, spec.kind, d0, n)
                break
            case 'bandpass':
                v = 1 - bandRejectShape(d, spec.kind, d0, width, n)
                break
            default:
                v = bandRejectShape(d, spec.kind, d0, width, n)
        }

        dst[i * 2] = v
        dst[i * 2 + 1] = v
    }

    // 陷波：把用户点过的小圆区域清零
    zeroNotches(dst, rows, cols, spec.notches ?? [])

    return mask
}

/**
 * 陷波专用掩膜：全通，只把标记点周围的小圆清零。
 * 和参数化滤波分开做，这样"只陷波、不低通"也能表达。
 */
export function notchMask(
    cv: CV,
    rows: number,
    cols: number,
    notches: { x: number; y: number; r: number }[],
): any {
    const mask = new cv.Mat(rows, cols, cv.CV_32FC2)
    const dst = mask.data32F
    const total = rows * cols
    for (let i = 0; i < total; i++) {
        dst[i * 2] = 1
        dst[i * 2 + 1] = 1
    }
    zeroNotches(dst, rows, cols, notches)
    return mask
}

/** 在已建好的掩膜上挖掉陷波圆。坐标是中心化的，要搬回未移位布局 */
function zeroNotches(
    dst: Float32Array,
    rows: number,
    cols: number,
    notches: { x: number; y: number; r: number }[],
): void {
    for (const nt of notches) {
        const cx = nt.x - cols / 2
        const cy = nt.y - rows / 2
        const r = Math.max(1, nt.r)
        for (let y = Math.floor(cy - r); y <= Math.ceil(cy + r); y++) {
            const wy = ((y % rows) + rows) % rows
            for (let x = Math.floor(cx - r); x <= Math.ceil(cx + r); x++) {
                const dxRaw = x - cx
                const dyRaw = y - cy
                if (dxRaw * dxRaw + dyRaw * dyRaw > r * r) continue
                const wx = ((x % cols) + cols) % cols
                const i = (wy * cols + wx) * 2
                dst[i] = 0
                dst[i + 1] = 0
            }
        }
    }
}

/**
 * 正变换。输入必须单通道 8U（灰度）。
 * 内部会 pad 到 dft 友好的尺寸，所以 cols/rows 会比原图大一点，
 * 逆变换时要按 srcRows/srcCols 裁回来。
 */
export function forward(cv: CV, gray8: any): Spectrum {
    const f32 = new cv.Mat()
    gray8.convertTo(f32, cv.CV_32F)

    const cols = cv.getOptimalDFTSize(f32.cols)
    const rows = cv.getOptimalDFTSize(f32.rows)

    const padded = new cv.Mat()
    cv.copyMakeBorder(f32, padded, 0, rows - f32.rows, 0, cols - f32.cols, cv.BORDER_CONSTANT, new cv.Scalar(0))

    const planes = new cv.MatVector()
    const imaginary = cv.Mat.zeros(rows, cols, cv.CV_32F)
    planes.push_back(padded)
    planes.push_back(imaginary)

    const complex = new cv.Mat()
    cv.merge(planes, complex)
    cv.dft(complex, complex, 0) // 就地变换，省一个 3MB 缓冲

    f32.delete()
    padded.delete()
    imaginary.delete()
    planes.delete()

    return { complex, rows, cols, srcRows: gray8.rows, srcCols: gray8.cols }
}

/**
 * 四块对角互换：中心化 ↔ 未移位，两个方向都用它（对调两次即还原）。
 * ROI 是共享数据的视图，必须 delete，否则它钉住的整块数据永远回收不掉。
 */
function swapQuadrants(cv: CV, src: any, dst: any, rows: number, cols: number) {
    const h = rows >> 1
    const w = cols >> 1
    const pairs: [number, number, number, number, number, number][] = [
        [0, 0, w, h, w, h],
        [w, 0, cols - w, h, 0, h],
        [0, h, w, rows - h, w, 0],
        [w, h, cols - w, rows - h, 0, 0],
    ]
    for (const [sx, sy, sw, sh, dx, dy] of pairs) {
        const s = src.roi(new cv.Rect(sx, sy, sw, sh))
        const d = dst.roi(new cv.Rect(dx, dy, sw, sh))
        s.copyTo(d)
        s.delete()
        d.delete()
    }
}

/**
 * 频谱可视化：幅值 → log(1+x) → 归一化 → fftshift → 8U。
 * 必须取对数：这张图的 DC 幅值比中位数大三个数量级，线性归一化后
 * 只有 0.1% 的像素可见，屏幕上就是一个白点。
 */
export function magnitudeView(cv: CV, sp: Spectrum, mask?: any): any {
    const parts = new cv.MatVector()
    cv.split(sp.complex, parts)
    const re = parts.get(0)
    const im = parts.get(1)

    const mag = new cv.Mat()
    cv.magnitude(re, im, mag)

    // 逐像素 JS 循环要 130ms 以上，走 wasm 只要 9ms
    const ones = cv.Mat.ones(sp.rows, sp.cols, cv.CV_32FC1)
    const plus1 = new cv.Mat()
    cv.add(mag, ones, plus1)

    const logged = new cv.Mat()
    cv.log(plus1, logged)

    const norm = new cv.Mat()
    cv.normalize(logged, norm, 0, 255, cv.NORM_MINMAX)

    // 传了掩膜就只显示通过的频段：乘上 H(u,v)，被挡的地方变黑
    let shown = norm
    if (mask) {
        const ch = new cv.MatVector()
        cv.split(mask, ch)
        const h0 = ch.get(0)
        shown = new cv.Mat()
        cv.multiply(norm, h0, shown)
        h0.delete()
        ch.get(1).delete()
        ch.delete()
    }

    // fftshift：四块对角互换，让 DC 落到画面中心
    const shifted = new cv.Mat(sp.rows, sp.cols, shown.type())
    swapQuadrants(cv, shown, shifted, sp.rows, sp.cols)

    const out = new cv.Mat()
    shifted.convertTo(out, cv.CV_8U) // 负值夹 0、超 255 夹 255

    re.delete()
    im.delete()
    parts.delete()
    mag.delete()
    ones.delete()
    plus1.delete()
    logged.delete()
    norm.delete()
    if (shown !== norm) shown.delete()
    shifted.delete()

    return out
}

/**
 * 逆变换，返回裁回原尺寸的 8U 灰度图。mask 传 null 就是原样还原。
 * 不会改动 sp.complex —— 缓存要留着给下一次滤波用。
 */
export function inverse(cv: CV, sp: Spectrum, mask?: any): any {
    const work = new cv.Mat()

    if (mask) {
        cv.multiply(sp.complex, mask, work)
    } else {
        sp.complex.copyTo(work)
    }

    // 1 = DFT_INVERSE，2 = DFT_SCALING（自带 1/(M·N) 归一化）
    // 这个构建没有 cv.idft，也没导出 cv.DFT_SCALING，只能用数字
    cv.dft(work, work, 1 | 2)

    const parts = new cv.MatVector()
    cv.split(work, parts)

    const re = parts.get(0)
    const im = parts.get(1)
    const crop = re.roi(new cv.Rect(0, 0, sp.srcCols, sp.srcRows))

    const out = new cv.Mat()
    crop.convertTo(out, cv.CV_8U)

    crop.delete()
    re.delete()
    im.delete()
    parts.delete()
    work.delete()

    return out
}

/** 把一份中心化坐标系的掩膜搬回 dft 的未移位布局（手绘掩膜用得上） */
export function unshift(cv: CV, mask: any): any {
    const rows = mask.rows
    const cols = mask.cols
    const out = new cv.Mat(rows, cols, mask.type())
    swapQuadrants(cv, mask, out, rows, cols)
    return out
}

/** 释放一份 Spectrum。不调用会一直占 3MB 左右的 wasm 堆 */
export function disposeSpectrum(sp: Spectrum): void {
    sp.complex.delete()
}