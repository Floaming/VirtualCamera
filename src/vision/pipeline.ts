import type { CV } from './cv'
import type { Step } from './types'
import { OPS_BY_ID, defaultParams } from './ops'

export interface RunResult {
    out: any
    ms: number
    logs: string[]
}

export function runPipeline(cv: CV, src: any, steps: Step[]): RunResult {
    const t0 = performance.now()
    const logs: string[] = []
    let cur = src
    let owned: any = null

    try {
        for (const s of steps) {
            const def = OPS_BY_ID.get(s.op)
            if (!def) throw new Error(`未知算子: ${s.op}`)

            const params = { ...defaultParams(s.op), ...s.params }
            const next = def.apply(cv, cur, params)

            if (owned) owned.delete()
            owned = next
            cur = next
            logs.push(`${def.label} → ${cur.cols}×${cur.rows} / ${cur.channels()}ch`)
        }
        return { out: cur, ms: performance.now() - t0, logs }
    } catch (e) {
        if (owned) owned.delete()
        throw e
    }
}