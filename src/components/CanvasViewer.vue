<script setup lang="ts">
import { ref } from 'vue'

const props = defineProps<{ picking?: boolean; drawing?: boolean }>()
const emit = defineEmits<{
    (e: 'point', p: { x: number; y: number }): void
    (e: 'drag', p: { x: number; y: number }): void
    (e: 'dragEnd'): void
}>()

const el = ref<HTMLCanvasElement | null>(null)
const has = ref(false)

// 标记画在可见画布上，换一帧就得重画，所以把帧存在这里
const base = document.createElement('canvas')
let marks: ((ctx: CanvasRenderingContext2D) => void) | null = null

function paint() {
    const c = el.value
    if (!c) return
    const ctx = c.getContext('2d')!
    ctx.clearRect(0, 0, c.width, c.height)
    if (base.width) ctx.drawImage(base, 0, 0)
    marks?.(ctx)
}

function show(src: HTMLCanvasElement) {
    base.width = src.width
    base.height = src.height
    base.getContext('2d')!.drawImage(src, 0, 0)
    const c = el.value!
    c.width = src.width
    c.height = src.height
    has.value = true
    paint()
}

// 传 null 清掉标记
function setMarks(fn: ((ctx: CanvasRenderingContext2D) => void) | null) {
    marks = fn
    paint()
}

// 屏幕坐标 → 图像像素坐标（CSS 缩放过就要换算）
function toPixel(e: MouseEvent): { x: number; y: number } {
    const c = el.value!
    const r = c.getBoundingClientRect()
    return {
        x: Math.round((e.clientX - r.left) * (c.width / r.width)),
        y: Math.round((e.clientY - r.top) * (c.height / r.height)),
    }
}

function onClick(e: MouseEvent) {
    if (!has.value || props.drawing) return
    emit('point', toPixel(e))
}

// 拖动：按住就连续上报像素坐标，用来在频谱上画掩膜
let dragging = false

function onDown(e: PointerEvent) {
    if (!has.value || !props.drawing) return
    dragging = true
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    emit('drag', toPixel(e))
    e.preventDefault()
}

function onMove(e: PointerEvent) {
    if (!dragging) return
    emit('drag', toPixel(e))
}

function onUp(e: PointerEvent) {
    if (!dragging) return
    dragging = false
    try {
        ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
    } catch {
        /* 指针已经丢了就无所谓 */
    }
    emit('dragEnd')
}

// 导出当前这一帧：用 PNG，无损，测量结果不会因为再压缩而偏移
// 注意导出的是 base 而不是可见画布——标定线属于临时标记，不想被存进图片
function snapshot(): string | null {
    if (!has.value || !base.width) return null
    return base.toDataURL('image/png')
}

defineExpose({ show, toPixel, setMarks, snapshot, el })

</script>

<template>
    <div class="viewer">
        <canvas
            v-show="has"
            ref="el"
            class="stage"
            :class="{ picking, draw: drawing }"
            @click="onClick"
            @pointerdown="onDown"
            @pointermove="onMove"
            @pointerup="onUp"
            @pointercancel="onUp"
        />

        <div v-if="!has" class="empty">
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5" />
                <circle cx="9" cy="10" r="1.6" fill="currentColor" />
                <path d="M5 17l4.2-4.2 3.3 3.3 2.5-2.5L19 17.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
            </svg>
            <span>拖入图片，或点上方「载入图片」</span>
        </div>
    </div>
</template>

<style scoped>
.viewer {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 0;
    overflow: hidden;
    padding: 20px;
    background: var(--panel);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
}

.stage {
    display: block;
    max-width: 100%;
    max-height: 100%;
    border-radius: 8px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06), 0 8px 24px rgba(0, 0, 0, 0.06);
}

.stage.picking {
    cursor: crosshair;
}

.stage.draw {
    cursor: crosshair;
    touch-action: none;
}

.empty {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    width: 100%;
    height: 100%;
    border: 1.5px dashed var(--border-strong);
    border-radius: 12px;
    color: var(--dim);
    font-size: 13px;
}

.empty svg {
    width: 32px;
    height: 32px;
    opacity: 0.5;
}

/* ---- 标定 ---- */
.pick {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--r-input);
    background: #f5f5f7;
}

.mini {
    height: 24px;
    padding: 0 10px;
    font-size: 12px;
}

.mini.on {
    color: var(--accent);
    border-color: rgb(var(--accent-rgb) / 0.35);
    background: rgb(var(--accent-rgb) / 0.08);
}

.danger {
    color: var(--danger);
}
</style>