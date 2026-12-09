<script setup lang="ts">
import type { OpField } from '../vision/types'

const props = defineProps<{
    fields: OpField[]
    params: Record<string, any>
}>()

const emit = defineEmits<{ (e: 'update', next: Record<string, any>): void }>()

// 子组件不能改 props，只能造一份新的发回去
function patch(key: string, value: unknown) {
    emit('update', { ...props.params, [key]: value })
}

// 输入框里可能是 "" 或 "abc"，先挡住再夹范围
function onNumber(f: OpField, e: Event) {
    const raw = (e.target as HTMLInputElement).value
    if (raw === '') return
    let v = Number(raw)
    if (!Number.isFinite(v)) return
    if (f.min !== undefined) v = Math.max(f.min, v)
    if (f.max !== undefined) v = Math.min(f.max, v)
    if (v !== props.params[f.key]) patch(f.key, v)
}

function onBool(f: OpField, e: Event) {
    patch(f.key, (e.target as HTMLInputElement).checked)
}

function onSelect(f: OpField, e: Event) {
    patch(f.key, (e.target as HTMLSelectElement).value)
}
</script>

<template>
    <div class="form">
        <div v-for="f in fields" :key="f.key" class="field">
            <label :for="f.key">{{ f.label }}</label>

            <div v-if="f.type === 'number' && f.slider" class="numWrap">
                <input
                    class="range"
                    type="range"
                    :min="f.min ?? 0"
                    :max="f.max ?? 100"
                    :step="f.step ?? 1"
                    :value="params[f.key]"
                    @input="onNumber(f, $event)"
                />
                <input
                    :id="f.key"
                    class="num"
                    type="number"
                    :min="f.min"
                    :max="f.max"
                    :step="f.step ?? 1"
                    :value="params[f.key]"
                    @input="onNumber(f, $event)"
                />
            </div>

            <input
                v-else-if="f.type === 'number'"
                :id="f.key"
                type="number"
                :min="f.min"
                :max="f.max"
                :step="f.step ?? 1"
                :value="params[f.key]"
                @input="onNumber(f, $event)"
            />

            <input
                v-else-if="f.type === 'bool'"
                :id="f.key"
                type="checkbox"
                :checked="!!params[f.key]"
                @change="onBool(f, $event)"
            />

            <select v-else :id="f.key" :value="params[f.key]" @change="onSelect(f, $event)">
                <option v-for="o in f.options" :key="o.value" :value="o.value">
                    {{ o.label }}
                </option>
            </select>
        </div>
    </div>
</template>

<style scoped>
.form {
    display: flex;
    flex-direction: column;
    gap: 8px;
}

.field {
    display: grid;
    grid-template-columns: 76px 1fr;
    align-items: center;
    gap: 8px;
}

label {
    font-size: 12px;
    color: var(--dim);
}

input[type='number'],
select {
    width: 100%;
    height: 28px;
    border: 1px solid var(--border);
    border-radius: 8px;
    background-color: #fff;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    transition: border-color var(--t) var(--ease), box-shadow var(--t) var(--ease);
}

input[type='number'] {
    padding: 0 8px;
}

/* 右侧留出箭头的位置：箭头由全局 style.css 的背景图提供，
   原生 ::picker-icon 会跟着文字长度跑，位置不固定 */
select {
    padding: 0 26px 0 8px;
}

/* 滑动条 + 数字框：拖动和手输改的是同一个值 */
.numWrap {
    display: grid;
    grid-template-columns: 1fr 62px;
    align-items: center;
    gap: 8px;
}

input[type='range'] {
    width: 100%;
    height: 28px;
    margin: 0;
    accent-color: var(--accent);
    cursor: pointer;
}

/* 滑块不画焦点环：滑块位置本身就是反馈，蓝框反而抢眼 */
input[type='range']:focus,
input[type='range']:focus-visible {
    outline: none;
    box-shadow: none;
}

/* 数字框去掉上下箭头，省出宽度给数值本身 */
input[type='number'].num {
    appearance: textfield;
    -moz-appearance: textfield;
}

input[type='number'].num::-webkit-outer-spin-button,
input[type='number'].num::-webkit-inner-spin-button {
    -webkit-appearance: none;
    margin: 0;
}

input[type='number']:focus,
select:focus {
    border-color: var(--accent);
    box-shadow: 0 0 0 3px rgb(var(--accent-rgb) / 0.18);
    outline: none;
}

input[type='checkbox'] {
    width: 16px;
    height: 16px;
    accent-color: var(--accent);
    cursor: pointer;
}
</style>
