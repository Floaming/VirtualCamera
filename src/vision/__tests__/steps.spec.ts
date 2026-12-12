import { describe, expect, it } from 'vitest'
import { sanitizeSteps, serializeSteps } from '../steps'

describe('sanitizeSteps：外部输入不可信', () => {
    it('不是数组就返回空', () => {
        expect(sanitizeSteps(null)).toEqual([])
        expect(sanitizeSteps('gray')).toEqual([])
        expect(sanitizeSteps({ op: 'gray' })).toEqual([])
    })

    it('丢弃未知算子', () => {
        expect(sanitizeSteps([{ op: 'not-an-op' }])).toEqual([])
    })

    it('已知算子补全默认参数', () => {
        const out = sanitizeSteps([{ op: 'gray' }])
        expect(out).toHaveLength(1)
        expect(out[0].op).toBe('gray')
        expect(out[0].params).toBeTypeOf('object')
    })

    it('跳过非对象元素', () => {
        expect(sanitizeSteps([null, 42, 'gray', { op: 'gray' }])).toHaveLength(1)
    })
})

describe('serializeSteps', () => {
    it('只保留 op 与 params，且不共享引用', () => {
        const steps = [{ op: 'gray', params: { a: 1 } }]
        const out = serializeSteps(steps)
        expect(out).toEqual(steps)
        expect(out[0]).not.toBe(steps[0])
        expect(out[0].params).not.toBe(steps[0].params)
    })
})
