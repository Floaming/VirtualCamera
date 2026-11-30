import { OPS_BY_ID, defaultParams } from './ops'
import type { OpField, Step } from './types'

// 外部输入不可信：localStorage 可能被手改、来自旧版本、或残留别的分支的数据
function coerce(f: OpField, v: unknown) {
    if (f.type === 'number') {
        const n = typeof v === 'number' ? v : Number(v)
        if (!Number.isFinite(n)) return f.def
        const lo = f.min ?? -Infinity
        const hi = f.max ?? Infinity
        return Math.min(Math.max(n, lo), hi)
    }
    if (f.type === 'bool') return v === true || v === 'true'
    const opts = f.options ?? []
    return opts.some((o) => o.value === v) ? v : f.def
}

export function sanitizeSteps(raw: unknown): Step[] {
    if (!Array.isArray(raw)) return []

    const out: Step[] = []
    for (const item of raw) {
        if (!item || typeof item !== 'object') continue

        const id = (item as Step).op
        const def = typeof id === 'string' ? OPS_BY_ID.get(id) : undefined
        if (!def) {
            console.warn('[steps] 丢弃未知算子：', id)
            continue
        }

        const saved = ((item as Step).params ?? {}) as Record<string, unknown>
        const params = defaultParams(def.id)
        for (const f of def.fields) {
            if (f.key in saved) params[f.key] = coerce(f, saved[f.key])
        }
        out.push({ op: def.id, params })
    }
    return out
}

export function serializeSteps(steps: Step[]): Step[] {
    return steps.map((s) => ({ op: s.op, params: { ...s.params } }))
}
