<script setup lang="ts">
/**
 * 算子图标：手绘线条图形（24 视口，stroke 1.7，currentColor）
 * 用 tag + attrs 描述，模板里用 <component> 渲染，不走 v-html。
 */
interface Shape {
    tag: 'path' | 'circle' | 'rect'
    attrs: Record<string, string | number>
}

const ICONS: Record<string, Shape[]> = {
    // 灰度：左半空心、右半实心的圆
    gray: [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 7.4 } },
        { tag: 'path', attrs: { d: 'M12 4.6a7.4 7.4 0 0 0 0 14.8Z', fill: 'currentColor', stroke: 'none' } },
    ],
    // 伽马：坐标轴 + 一条上凸的亮度曲线
    gamma: [
        { tag: 'path', attrs: { d: 'M4 19C8.4 19 9.8 14.2 12 9.6S15.2 4.6 20 4.6' } },
    ],
    // 直方图均衡：高低不齐的柱子 + 基线
    equalize: [
        { tag: 'path', attrs: { d: 'M4 19.5h16' } },
        { tag: 'path', attrs: { d: 'M7 19.5v-5.5M10.4 19.5V9M13.8 19.5v-8M17.2 19.5v-3.5' } },
    ],
    // 高斯模糊：三层同心圆，外淡内实
    blur: [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 8.6, opacity: 0.25 } },
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 5.4, opacity: 0.55 } },
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 2.4, fill: 'currentColor', stroke: 'none' } },
    ],
    // 二值化：圆角方框，左半实心
    threshold: [
        { tag: 'rect', attrs: { x: 4.5, y: 4.5, width: 15, height: 15, rx: 2.6 } },
        { tag: 'path', attrs: { d: 'M6.2 5.4h4.2v13.2H6.2a1.6 1.6 0 0 1-1.6-1.6V7a1.6 1.6 0 0 1 1.6-1.6Z', fill: 'currentColor', stroke: 'none' } },
    ],
    // 边缘检测：基线 + 一条折线
    edge: [
        { tag: 'path', attrs: { d: 'M3.5 19.5h17' } },
        { tag: 'path', attrs: { d: 'M4.5 16l3.4-5.2 3 3.6 3.2-5 4 6.6' } },
    ],
    // 腐蚀：四个箭头指向中心
    erode: [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 1.9, fill: 'currentColor', stroke: 'none' } },
        { tag: 'path', attrs: { d: 'M4.6 4.6L7.4 7.4M7.4 7.4L5.4 7.4M7.4 7.4L7.4 5.4' } },
        { tag: 'path', attrs: { d: 'M19.4 4.6L16.6 7.4M16.6 7.4L18.6 7.4M16.6 7.4L16.6 5.4' } },
        { tag: 'path', attrs: { d: 'M4.6 19.4L7.4 16.6M7.4 16.6L5.4 16.6M7.4 16.6L7.4 18.6' } },
        { tag: 'path', attrs: { d: 'M19.4 19.4L16.6 16.6M16.6 16.6L18.6 16.6M16.6 16.6L16.6 18.6' } },
    ],
    // 膨胀：四个箭头背离中心
    dilate: [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 1.9, fill: 'currentColor', stroke: 'none' } },
        { tag: 'path', attrs: { d: 'M7.4 7.4L4.6 4.6M4.6 4.6L6.6 4.6M4.6 4.6L4.6 6.6' } },
        { tag: 'path', attrs: { d: 'M16.6 7.4L19.4 4.6M19.4 4.6L17.4 4.6M19.4 4.6L19.4 6.6' } },
        { tag: 'path', attrs: { d: 'M7.4 16.6L4.6 19.4M4.6 19.4L6.6 19.4M4.6 19.4L4.6 17.4' } },
        { tag: 'path', attrs: { d: 'M16.6 16.6L19.4 19.4M19.4 19.4L17.4 19.4M19.4 19.4L19.4 17.4' } },
    ],
    // 轮廓检测：虚线围出的形状 + 一个顶点
    contour: [
        { tag: 'path', attrs: { d: 'M7 5.5h9l4 6.5-4 6.5H7L3 12Z', 'stroke-dasharray': '2.6 2.2' } },
        { tag: 'circle', attrs: { cx: 7, cy: 5.5, r: 1.7, fill: 'currentColor', stroke: 'none' } },
    ],
}

const props = withDefaults(defineProps<{ name: string; size?: number }>(), { size: 20 })
const shapes = () => ICONS[props.name] ?? ICONS.gray
</script>

<template>
    <svg
        :width="props.size"
        :height="props.size"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.7"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
    >
        <component :is="s.tag" v-for="(s, i) in shapes()" :key="i" v-bind="s.attrs" />
    </svg>
</template>

<style scoped>
svg {
    display: block;
    flex: none;
}
</style>
