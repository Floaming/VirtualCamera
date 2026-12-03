<script setup lang="ts">
import { ref } from 'vue'

const el = ref<HTMLCanvasElement | null>(null)
const has = ref(false)
const hasAfter = ref(false)
const ratio = ref(0.5)

const before = document.createElement('canvas')
const after = document.createElement('canvas')

function paint() {
    const c = el.value
    if (!c || !before.width) return
    const w = c.width
    const h = c.height
    const ctx = c.getContext('2d')!
    const split = Math.round(w * ratio.value)

    ctx.clearRect(0, 0, w, h)

    if (!hasAfter.value) {
        ctx.drawImage(before, 0, 0)
        return
    }

    // 先铺满"之后"，再在左侧裁一块画"之前"
    ctx.drawImage(after, 0, 0)
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, split, h)
    ctx.clip()
    ctx.drawImage(before, 0, 0)
    ctx.restore()

    // 分割线：白线做底，深线压一侧，深浅图上都能看清
    ctx.save()
    ctx.strokeStyle = '#ffffff'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.moveTo(split, 0)
    ctx.lineTo(split, h)
    ctx.stroke()
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.35)'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(split + 1.5, 0)
    ctx.lineTo(split + 1.5, h)
    ctx.stroke()
    ctx.restore()
}

/** b 传 null 就是只显示 a */
function set(a: HTMLCanvasElement, b: HTMLCanvasElement | null) {
    before.width = a.width
    before.height = a.height
    before.getContext('2d')!.drawImage(a, 0, 0)

    if (b) {
        after.width = b.width
        after.height = b.height
        after.getContext('2d')!.drawImage(b, 0, 0)
    }
    hasAfter.value = !!b

    const c = el.value!
    c.width = a.width
    c.height = a.height
    has.value = true
    paint()
}

let dragging = false

function moveTo(e: PointerEvent) {
    const c = el.value
    if (!c) return
    const r = c.getBoundingClientRect()
    ratio.value = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width))
    paint()
}

function onDown(e: PointerEvent) {
    if (!hasAfter.value) return
    dragging = true
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    moveTo(e)
}

function onMove(e: PointerEvent) {
    if (!dragging) return
    moveTo(e)
}

function onUp(e: PointerEvent) {
    if (!dragging) return
    dragging = false
    ;(e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId)
}

defineExpose({ set })
</script>

<template>
    <div class="viewer" :class="{ split: hasAfter }">
        <div class="frame">
            <canvas
                v-show="has"
                ref="el"
                class="stage"
                @pointerdown="onDown"
                @pointermove="onMove"
                @pointerup="onUp"
                @pointercancel="onUp"
            />
            <span v-if="hasAfter" class="tag left">原图</span>
            <span v-if="hasAfter" class="tag right">重建</span>
        </div>

        <div v-if="!has" class="empty">
            <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5" />
                <path d="M12 4.5v15" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3 2" />
            </svg>
            <span>还没有图像</span>
        </div>
    </div>
</template>

<style scoped>
.viewer {
    position: relative;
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

.frame {
    position: relative;
    display: inline-flex;
    max-width: 100%;
    max-height: 100%;
    min-height: 0;
}

.stage {
    display: block;
    max-width: 100%;
    max-height: 100%;
    border-radius: 8px;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06), 0 8px 24px rgba(0, 0, 0, 0.06);
}

.split .stage {
    cursor: ew-resize;
    touch-action: none;
}

.tag {
    position: absolute;
    top: 8px;
    padding: 3px 8px;
    border-radius: var(--r-pill);
    background: rgba(255, 255, 255, 0.86);
    backdrop-filter: blur(10px);
    font-size: 11px;
    color: var(--text);
    pointer-events: none;
}

.tag.left {
    left: 8px;
}

.tag.right {
    right: 8px;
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
</style>
