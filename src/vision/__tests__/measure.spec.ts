import { describe, expect, it } from 'vitest'
import {
    boxToMm,
    deviation,
    fromReference,
    minFeature,
    pixelDistance,
    toMm,
} from '../measure'

const SCALE = { mmPerPixel: 0.2, source: 'reference' as const }

describe('fromReference', () => {
    it('用参照物反推比例尺', () => {
        // 美国 quarter：24.26mm ↔ 122px
        const s = fromReference(24.26, 122)
        expect(s.mmPerPixel).toBeCloseTo(0.198852, 6)
        expect(s.source).toBe('reference')
    })

    it('参照物尺寸非法时抛错（比例尺错了下游全错）', () => {
        expect(() => fromReference(0, 100)).toThrow()
        expect(() => fromReference(-5, 100)).toThrow()
        expect(() => fromReference(24.26, 0)).toThrow()
        expect(() => fromReference(Number.NaN, 100)).toThrow()
    })
})

describe('toMm / boxToMm', () => {
    it('像素 → 毫米', () => {
        expect(toMm(100, SCALE)).toBeCloseTo(20, 10)
    })

    it('外接矩形 → 毫米尺寸', () => {
        expect(boxToMm({ width: 50, height: 20 }, SCALE)).toEqual({
            width: 10,
            height: 4,
        })
    })
})

describe('pixelDistance', () => {
    it('3-4-5 直角三角形', () => {
        expect(pixelDistance(0, 0, 3, 4)).toBeCloseTo(5, 12)
    })

    it('同一点为 0', () => {
        expect(pixelDistance(7, 7, 7, 7)).toBe(0)
    })
})

describe('deviation', () => {
    it('标定值比计算值小 5%', () => {
        const a = { mmPerPixel: 0.2, source: 'spec' as const }
        const b = { mmPerPixel: 0.19, source: 'reference' as const }
        expect(deviation(a, b)).toBeCloseTo(-0.05, 10)
    })

    it('相同时偏差为 0', () => {
        expect(deviation(SCALE, SCALE)).toBe(0)
    })
})

describe('minFeature', () => {
    it('可测最小尺寸约 3 像素', () => {
        expect(minFeature(SCALE)).toBeCloseTo(0.6, 10)
    })
})
