<script setup lang="ts">
import { ref } from 'vue'

const el = ref<HTMLCanvasElement | null>(null)

// 位图尺寸 = 图像像素尺寸；显示大小交给 CSS
function show(src: HTMLCanvasElement) {
    const c = el.value!
    c.width = src.width
    c.height = src.height
    c.getContext('2d')!.drawImage(src, 0, 0)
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
        <canvas ref="el" class="stage" />
    </div>
</template>

<style scoped>
.viewer {
    display: flex;
    align-items: center;
    justify-content: center;
    min-height: 0;
    overflow: hidden;
    background: #fff;
    border-radius: var(--r-input);
}

.stage {
    display: block;
    max-width: 100%;
    max-height: 100%;
    border: 1px solid var(--border);
    border-radius: 8px;
}
</style>
