/**
 * 相机光学参数 → 派生量。
 *
 * 单位约定：所有长度用 mm，角度用「度」，像素数是「个数」而不是像素总量。
 * 这一层是纯函数，不碰 DOM 也不碰 opencv，方便单测。
 */

export interface CameraSpec {
    /**
     * 传感器感光面宽度（mm），**不是**对角线。
     * 常见坑：厂商标的 1/2.3"、1/1.8" 是对角线英寸代号，不是宽高值。
     * 参考：1/2.5"≈5.6×3.1，1/1.8"≈7.2×5.3，1"≈12.8×9.6，APS-C≈23.6×15.6，全画幅=36×24
     */
    sensorWidth: number
    /** 传感器感光面高度（mm） */
    sensorHeight: number
    /** 横向像素数。1920×1080 填 1920，不是 2073600 */
    hPixels: number
    /** 纵向像素数 */
    vPixels: number
    /** 镜头实际焦距（mm）。不是等效焦距，也不是变焦镜头的等效范围 */
    focalLength: number
    /** 光圈 f 值，只填数字：f/2.8 填 2.8，f/1.4 填 1.4 */
    fNumber: number
    /**
     * 弥散圆直径（mm）：允许多大的模糊仍算「清晰」。
     * 缺省取 2×像元尺寸；工业测量想更严可给 1×，人像可用 3×。
     */
    coc?: number
}

export interface CameraMetrics {
    /** 横向像元尺寸（mm/px）。像素数 × 它 = 传感器上的毫米数 */
    pixelSizeX: number
    /** 纵向像元尺寸（mm/px）。与横向不等说明像素是长方形 */
    pixelSizeY: number
    /** 横向视角（度） */
    fovX: number
    /** 纵向视角（度） */
    fovY: number
    /** 像素密度（px/inch） */
    ppi: number
    /** 超焦距（mm）。对焦在此处时，H/2 到无穷远都清晰 */
    hyperfocal: number
    /** 景深近点（mm，相对镜头的距离） */
    near: number
    /** 景深远点（mm）。工作距离超过超焦距时为 Infinity */
    far: number
    /** 景深总深（mm）= far − near；far 为 Infinity 时也是 Infinity */
    dof: number
    /** 放大倍率（像高/物高，无量纲）。0.018 表示物体被缩小约 55 倍成像 */
    magnification: number
}

const DEG = 180 / Math.PI

/**
 * @param spec 相机固定参数
 * @param distance 工作距离（mm），镜头到被测物的距离
 */
export function computeMetrics(spec: CameraSpec, distance: number): CameraMetrics {
    const { sensorWidth, sensorHeight, hPixels, vPixels, focalLength, fNumber } = spec
    const pixelSizeX = sensorWidth / hPixels
    const pixelSizeY = sensorHeight / vPixels

    // 人眼/算法能容忍的模糊约等于两个像素，故缺省 2×像元
    const coc = spec.coc ?? pixelSizeX * 2

    // atan 返回弧度，必须乘 DEG 才能在界面上显示成「度」
    const fovX = 2 * Math.atan(sensorWidth / (2 * focalLength)) * DEG
    const fovY = 2 * Math.atan(sensorHeight / (2 * focalLength)) * DEG

    // 超焦距：对焦在 H 上时，H/2 到无穷远都算清晰
    const h = (focalLength * focalLength) / (fNumber * coc) + focalLength
    const near = (distance * (h - focalLength)) / (h + distance - 2 * focalLength)

    // 工作距离达到超焦距后远点为无穷远；直接套 far 公式会除以 0 或得到负数
    const far = distance < h ? (distance * (h - focalLength)) / (h - distance) : Infinity

    return {
        pixelSizeX,
        pixelSizeY,
        fovX,
        fovY,
        ppi: hPixels / (sensorWidth / 25.4),
        hyperfocal: h,
        near,
        far,
        dof: far - near,
        magnification: focalLength / (distance - focalLength),
    }
}

/**
 * 在 distance 处，一个像素对应多少毫米（mm/px）。
 * 尺寸测量的比例尺来源：实际尺寸 = 像素数 × mmPerPixel。
 */
export function mmPerPixel(spec: CameraSpec, distance: number) {
    return (spec.sensorWidth / spec.hPixels) * (distance / spec.focalLength)
}