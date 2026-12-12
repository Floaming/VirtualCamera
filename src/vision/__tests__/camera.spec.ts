import { describe, expect, it } from 'vitest'
import { computeMetrics, mmPerPixel, type CameraSpec } from '../camera'

/** 1/2.5" 传感器 + 18mm 定焦，是最常用来对照的一组 */
const BASE: CameraSpec = {
    sensorWidth: 7.3,
    sensorHeight: 5.4,
    hPixels: 1920,
    vPixels: 1440,
    focalLength: 18,
    fNumber: 4.5,
    coc: 0.0075,
}

describe('pixelSize / ppi', () => {
    it('像元尺寸 = 传感器尺寸 / 像素数', () => {
        const m = computeMetrics(BASE, 1000)
        expect(m.pixelSizeX).toBeCloseTo(7.3 / 1920, 10)
        expect(m.pixelSizeY).toBeCloseTo(5.4 / 1440, 10)
    })

    it('ppi 与像元尺寸互为倒数关系', () => {
        const m = computeMetrics(BASE, 1000)
        expect(m.ppi).toBeCloseTo(25.4 / m.pixelSizeX, 6)
        expect(m.ppi).toBeCloseTo(6680.55, 1)
    })
})

describe('视场角', () => {
    it('横向视场角 = 2·atan(w/2f)', () => {
        const m = computeMetrics(BASE, 1000)
        const expectFov = (2 * Math.atan(7.3 / (2 * 18)) * 180) / Math.PI
        expect(m.fovX).toBeCloseTo(expectFov, 10)
        expect(m.fovX).toBeCloseTo(22.93, 1)
    })

    it('纵向视场角小于横向（传感器更矮）', () => {
        const m = computeMetrics(BASE, 1000)
        expect(m.fovY).toBeLessThan(m.fovX)
    })
})

describe('超焦距与景深', () => {
    it('超焦距 H = f²/(N·c) + f', () => {
        const m = computeMetrics(BASE, 1000)
        expect(m.hyperfocal).toBeCloseTo((18 * 18) / (4.5 * 0.0075) + 18, 6)
        expect(m.hyperfocal).toBeCloseTo(9618, 0)
    })

    it('u=1000mm 时景深约 907–1114mm', () => {
        const m = computeMetrics(BASE, 1000)
        expect(m.near).toBeCloseTo(907.2, 1)
        expect(m.far).toBeCloseTo(1113.9, 1)
        expect(m.dof).toBeCloseTo(m.far - m.near, 10)
    })

    it('工作距离超过超焦距时远点为无穷', () => {
        const m = computeMetrics(BASE, 20000)
        expect(m.far).toBe(Infinity)
        expect(m.dof).toBe(Infinity)
    })

    it('光圈收小（N 变大）景深变深', () => {
        const wide = computeMetrics({ ...BASE, fNumber: 2.8 }, 1000)
        const small = computeMetrics({ ...BASE, fNumber: 16 }, 1000)
        expect(small.dof).toBeGreaterThan(wide.dof)
    })

    it('近点恒小于工作距离，远点恒大于工作距离', () => {
        const m = computeMetrics(BASE, 1000)
        expect(m.near).toBeLessThan(1000)
        expect(m.far).toBeGreaterThan(1000)
    })
})

describe('弥散圆缺省值', () => {
    it('不传 coc 时取 2×像元尺寸', () => {
        const { coc, ...noCoc } = BASE
        const withDefault = computeMetrics(noCoc as CameraSpec, 1000)
        const explicit = computeMetrics({ ...BASE, coc: (7.3 / 1920) * 2 }, 1000)
        expect(withDefault.hyperfocal).toBeCloseTo(explicit.hyperfocal, 8)
    })
})

describe('mmPerPixel', () => {
    it('= 像元尺寸 × 物距 / 焦距', () => {
        expect(mmPerPixel(BASE, 1000)).toBeCloseTo((7.3 / 1920) * (1000 / 18), 10)
        expect(mmPerPixel(BASE, 1000)).toBeCloseTo(0.2112, 4)
    })

    it('物距加倍，比例尺加倍', () => {
        const a = mmPerPixel(BASE, 1000)
        const b = mmPerPixel(BASE, 2000)
        expect(b / a).toBeCloseTo(2, 10)
    })
})
