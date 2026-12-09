<script setup lang="ts">
import { computed } from 'vue'
import katex from 'katex'
import 'katex/dist/katex.min.css'

const props = withDefaults(defineProps<{
    tex: string
    display?: boolean
}>(), { display: false })

// throwOnError:false —— 公式写错时显示红字，而不是整页白屏
const html = computed(() =>
    katex.renderToString(props.tex, { throwOnError: false, displayMode: props.display })
)
</script>

<template>
    <span class="tex" :class="{ block: display }" v-html="html" />
</template>

<style scoped>
.tex {
    color: inherit;
    line-height: 1;
}

.tex.block {
    display: block;
    margin: 8px 0;
    text-align: center;
}

.tex :deep(.katex) {
    font-size: 1.02em;
}
</style>
