<script setup lang="ts">
/**
 * 数字输入 + 右侧加减箭头。
 *
 * 为什么不用 <input type="number"> 自带的上下箭头：
 * 它只在悬停/聚焦时出现、位置和大小不可控，且各系统外观不同。
 * 这里自己画两个箭头，点一下按 step 增减，并夹在 min/max 内。
 */
import { ref } from 'vue'
import { ChevronDown, ChevronUp } from 'lucide-vue-next'

const props = withDefaults(
    defineProps<{
        // 允许 undefined：调用方常常是 spec[key] 这种索引访问，
        // 在 noUncheckedIndexedAccess 下类型是 number | undefined
        modelValue?: number
        step?: number
        min?: number
        max?: number
        id?: string
    }>(),
    { modelValue: 0, step: 1 },
)

const emit = defineEmits<{ (e: 'update:modelValue', v: number): void }>()

const input = ref<HTMLInputElement | null>(null)

function clamp(v: number) {
    if (Number.isNaN(v)) return props.modelValue
    let out = v
    if (props.min !== undefined) out = Math.max(props.min, out)
    if (props.max !== undefined) out = Math.min(props.max, out)
    // 避开 0.1 + 0.2 这类浮点尾巴
    return Math.round(out * 1e6) / 1e6
}

function onInput(e: Event) {
    const v = Number((e.target as HTMLInputElement).value)
    emit('update:modelValue', clamp(v))
}

function bump(dir: number) {
    const next = clamp(props.modelValue + dir * props.step)
    emit('update:modelValue', next)
    // 同步一下输入框里显示的文本（用户可能停在半截输入状态）
    if (input.value) input.value.value = String(next)
}
</script>

<template>
    <div class="numf">
        <input
            :id="id"
            ref="input"
            type="number"
            :value="modelValue"
            :min="min"
            :max="max"
            :step="step"
            @input="onInput"
        />
        <div class="spins" aria-hidden="true">
            <button type="button" tabindex="-1" @click="bump(1)">
                <ChevronUp :size="9" :stroke-width="2.4" />
            </button>
            <button type="button" tabindex="-1" @click="bump(-1)">
                <ChevronDown :size="9" :stroke-width="2.4" />
            </button>
        </div>
    </div>
</template>

<style scoped>
.numf {
    position: relative;
    display: flex;
    min-width: 0;
    height: 28px;
}

/* 藏掉原生箭头，位置和大小都不受控 */
.numf input::-webkit-outer-spin-button,
.numf input::-webkit-inner-spin-button {
    appearance: none;
    margin: 0;
}

.numf input {
    width: 100%;
    height: 100%;
    padding: 0 21px 0 8px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background-color: #fff;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    transition: border-color var(--t) var(--ease), box-shadow var(--t) var(--ease);
}

.numf input:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px rgb(var(--accent-rgb) / 0.18);
    outline: none;
}

.spins {
    position: absolute;
    top: 2px;
    right: 2px;
    bottom: 2px;
    display: flex;
    flex-direction: column;
    width: 16px;
    border-radius: 6px;
    overflow: hidden;
}

.spins button {
    flex: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    height: auto;
    min-height: 0;
    padding: 0;
    border: none;
    border-radius: 0;
    background: transparent;
    color: var(--dim);
    box-shadow: none;
}

.spins button:hover:not(:disabled) {
    background: rgba(0, 0, 0, 0.06);
    color: var(--text);
    box-shadow: none;
}

.spins button:active:not(:disabled) {
    transform: none;
    background: rgba(0, 0, 0, 0.1);
}
</style>
