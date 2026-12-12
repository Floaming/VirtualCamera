<script setup lang="ts">
/**
 * 算子图标：走 lucide-vue-next（项目已依赖），与 components/Icon.vue 同一套线宽。
 * name 用短 key，和 OpDef.icon 对应；换图标只需改这张表。
 */
import { computed } from 'vue'
import {
    BarChart3,
    Binary,
    ChartSpline,
    Contrast,
    Expand,
    ScanLine,
    Shrink,
    Spline,
    Waves,
} from 'lucide-vue-next'

const MAP = {
    gray: Contrast,
    gamma: ChartSpline,
    equalize: BarChart3,
    blur: Waves,
    threshold: Binary,
    edge: ScanLine,
    erode: Shrink,
    dilate: Expand,
    contour: Spline,
} as const

const props = withDefaults(defineProps<{ name: string; size?: number }>(), { size: 18 })
const comp = computed(() => MAP[props.name as keyof typeof MAP] ?? Contrast)
</script>

<template>
    <component :is="comp" :size="props.size" :stroke-width="1.75" aria-hidden="true" />
</template>

<style scoped>
svg {
    display: block;
    flex: none;
}
</style>
