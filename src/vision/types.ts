import type { CV } from './cv'

export interface OpField {
    key: string
    label: string
    type: 'number' | 'bool' | 'select'
    def: number | boolean | string
    min?: number
    max?: number
    step?: number
    options?: { value: string; label: string }[]
}

export interface OpDef {
    id: string
    label: string
    fields: OpField[]
    apply: (cv: CV, src: any, p: Record<string, any>, ctx: Ctx) => any
}

export interface Step {
    op: string
    params?: Record<string, any>
}

export interface Ctx {
    data: Record<string, unknown>
    log(msg: string): void
}
