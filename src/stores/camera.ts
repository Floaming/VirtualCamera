import { reactive, watch } from 'vue'
import type { CameraSpec } from '../vision/camera'

const KEY = 'virtualcamera.camera.v1'

const FALLBACK: CameraSpec = {
    sensorWidth: 7.2,
    sensorHeight: 5.4,
    hPixels: 1920,
    vPixels: 1440,
    focalLength: 18,
    fNumber: 2.8,
    coc: 0.0075,
}

type Saved = { spec: CameraSpec; distance: number }

// 外部输入不可信：逐项校验，不合法就退回缺省值
function load(): Saved | null {
    try {
        const raw = localStorage.getItem(KEY)
        if (!raw) return null
        const p = JSON.parse(raw) as { spec?: Record<string, unknown>; distance?: unknown }
        if (!p || typeof p !== 'object') return null

        const spec = { ...FALLBACK }
        for (const k of Object.keys(FALLBACK) as (keyof CameraSpec)[]) {
            const v = p.spec?.[k]
            if (typeof v === 'number' && Number.isFinite(v) && v > 0) spec[k] = v
        }
        const d = p.distance
        return { spec, distance: typeof d === 'number' && Number.isFinite(d) && d > 0 ? d : 1000 }
    } catch {
        return null
    }
}

const saved = load()

// 相机参数是全局的：两个页面共用一份，刷新也不丢
export const camera = reactive<Saved>({
    spec: saved?.spec ?? { ...FALLBACK },
    distance: saved?.distance ?? 1000,
})

let timer: number | null = null
watch(
    camera,
    () => {
        if (timer) clearTimeout(timer)
        timer = window.setTimeout(() => {
            timer = null
            try {
                localStorage.setItem(KEY, JSON.stringify({ spec: camera.spec, distance: camera.distance }))
            } catch {
                // 隐私模式禁写：静默降级，不影响本次使用
            }
        }, 300)
    },
    { deep: true },
)
