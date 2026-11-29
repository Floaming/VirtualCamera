<script setup lang="ts">
import { ref } from 'vue'

const el = ref<HTMLCanvasElement | null>(null)
const has = ref(false)

// 位图尺寸 = 图像像素尺寸；显示大小交给 CSS
function show(src: HTMLCanvasElement) {
    const c = el.value!
    c.width = src.width
    c.height = src.height
    c.getContext('2d')!.drawImage(src, 0, 0)
    has.value = true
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

defineExpose({ show, toPixel, el })
</script>

<template>
    <div class="viewer">
        <canvas v-show="has" ref="el" class="stage" />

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
