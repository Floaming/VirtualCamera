<script setup lang="ts">
/**
 * 统一图标入口。
 *
 * 为什么不直接 `import { Upload } from 'lucide-vue-next'`：
 * 1. 尺寸/线宽集中定义，避免每个按钮各写一遍 :size
 * 2. 名字用短 key（"upload"），换图标库时只改这一张表
 * 3. 显式列出，tree-shaking 只打进用到的十几个
 */
import { computed } from 'vue'
import {
    ArrowDown,
    ArrowUp,
    Box,
    ChevronDown,
    Download,
    Eye,
    ImageDown,
    List,
    Layers,
    PenLine,
    Play,
    Plus,
    Redo2,
    RefreshCw,
    RotateCcw,
    Ruler,
    Settings2,
    SlidersHorizontal,
    Target,
    Terminal,
    Trash2,
    Undo2,
    Upload,
    X,
} from 'lucide-vue-next'

const MAP = {
    upload: Upload,
    download: Download,
    'image-down': ImageDown,
    'arrow-up': ArrowUp,
    'arrow-down': ArrowDown,
    chevron: ChevronDown,
    x: X,
    refresh: RefreshCw,
    reset: RotateCcw,
    play: Play,
    undo: Undo2,
    redo: Redo2,
    trash: Trash2,
    eye: Eye,
    plus: Plus,
    list: List,
    ruler: Ruler,
    terminal: Terminal,
    pen: PenLine,
    layers: Layers,
    box: Box,
    target: Target,
    sliders: SlidersHorizontal,
    settings: Settings2,
} as const

export type IconName = keyof typeof MAP

/**
 * 尺寸只开放六档，避免出现 15/17 这种"看着差不多但不一致"的值：
 * 12–13 行内（分组标题）、14 胶囊按钮、16 普通按钮、18–20 主按钮
 */
export type IconSize = 12 | 13 | 14 | 16 | 18 | 20

const props = withDefaults(
    defineProps<{
        name: IconName
        size?: IconSize
    }>(),
    { size: 16 },
)

const comp = computed(() => MAP[props.name])
</script>

<template>
    <component :is="comp" :size="size" :stroke-width="1.75" aria-hidden="true" />
</template>

<style scoped>
/* 图标是行内元素，垂直居中对齐文字 */
svg {
    display: inline-block;
    vertical-align: -0.125em;
    flex: none;
}
</style>
