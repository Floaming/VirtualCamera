<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { getCv } from '../vision/cv'
import { runPipeline } from '../vision/pipeline'
import { OPS, OPS_BY_ID, defaultParams } from '../vision/ops'
import type { Step } from '../vision/types'
import CanvasViewer from '../components/CanvasViewer.vue'
import OpForm from '../components/OpForm.vue'
import { useHistory } from '../composables/useHistory'

const viewer = ref<InstanceType<typeof CanvasViewer> | null>(null)
const srcCanvas = document.createElement('canvas')
const { state: steps, commit, tweak, undo, redo, reset, canUndo, canRedo } = useHistory<Step[]>([])
const logs = ref<string[]>([])
const status = ref('载入一张图开始')
const busy = ref(false)
const openIdx = ref<number | null>(null)

let queued = false

function openFile(f: File) {
    const url = URL.createObjectURL(f)
    const img = new Image()
    img.onload = () => {
        drawSource(img)
        URL.revokeObjectURL(url)
    }
    img.onerror = () => {
        URL.revokeObjectURL(url)
        status.value = '图片解码失败'
    }
    img.src = url
}

function openUrl(url: string) {
    const img = new Image()
    img.onload = () => drawSource(img)
    img.onerror = () => { status.value = '载入失败：' + url }
    img.src = url
}

function drawSource(img: HTMLImageElement) {
    srcCanvas.width = img.naturalWidth
    srcCanvas.height = img.naturalHeight
    srcCanvas.getContext('2d')!.drawImage(img, 0, 0)
    reset([])
    logs.value = []
    openIdx.value = null
    viewer.value?.show(srcCanvas)
    status.value = `已载入 ${img.naturalWidth}×${img.naturalHeight}`
}

function onPick(e: Event) {
    const input = e.target as HTMLInputElement
    const f = input.files?.[0]
    if (f) openFile(f)
    input.value = ''
}

function onDrop(e: DragEvent) {
    const f = e.dataTransfer?.files?.[0]
    if (f) openFile(f)
}

function labelOf(op: string) {
    return OPS_BY_ID.get(op)?.label ?? op
}

function fieldsOf(op: string) {
    return OPS_BY_ID.get(op)?.fields ?? []
}

function addOp(id: string) {
    commit([...steps.value, { op: id, params: defaultParams(id) }])
    openIdx.value = steps.value.length - 1
}

function removeAt(i: number) {
        commit(steps.value.filter((_, k) => k !== i))
    if (openIdx.value === i) openIdx.value = null
    else if (openIdx.value !== null && openIdx.value > i) openIdx.value--
}

function move(i: number, d: number) {
    const j = i + d
    if (j < 0 || j >= steps.value.length) return
    const next = [...steps.value]
    const t = next[i]
    next[i] = next[j]
    next[j] = t
    commit(next)
    openIdx.value = j
}

function setParams(i: number, next: Record<string, any>) {
    tweak(steps.value.map((s, k) => (k === i ? { ...s, params: next } : s)))
}

function clearSteps() {
    commit([])
    openIdx.value = null
}

function backToSource() {
    if (srcCanvas.width) viewer.value?.show(srcCanvas)
}

async function run() {
    if (!srcCanvas.width) return
    if (busy.value) { queued = true; return }
    if (!steps.value.length) {
        backToSource()
        logs.value = []
        status.value = `原图 ${srcCanvas.width}×${srcCanvas.height}`
        return
    }

    busy.value = true
    let src: any = null
    try {
        const cv = await getCv()
        src = cv.imread(srcCanvas)
        const r = runPipeline(cv, src, steps.value)
        cv.imshow(viewer.value!.el as HTMLCanvasElement, r.out)
        logs.value = r.logs
        const n = (r.data.contours as unknown[] | undefined)?.length
        status.value = `完成 ${r.ms.toFixed(1)}ms` + (n === undefined ? '' : ` · ${n} 个轮廓`)
        if (r.out !== src) r.out.delete()
    } catch (e) {
        status.value = '✗ ' + ((e as Error)?.message ?? String(e))
    } finally {
        if (src) src.delete()
        busy.value = false
        if (queued) { queued = false; void run() }
    }
}

// 算子链一改就重跑；连点时只保留最后一次
let timer: number | null = null
watch(steps, () => {
    if (timer) clearTimeout(timer)
    timer = window.setTimeout(() => { timer = null; void run() }, 200)
}, { deep: true })

// 输入框里的 Ctrl+Z 归浏览器（撤销文字），不进历史
function onKey(e: KeyboardEvent) {
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
    const t = e.target as HTMLElement | null
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
    e.preventDefault()
    if (e.shiftKey) redo()
    else undo()
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
    <div class="app">
        <header class="bar">
            <strong class="brand">VirtualCamera</strong>
            <span class="dim">图片工作台</span>
            <span class="spacer" />
            <span class="status">{{ status }}</span>
        </header>

        <div class="body">
            <aside class="panel" @dragover.prevent @drop.prevent="onDrop">
                <h3>图像</h3>
                <label class="file">
                    载入本地图片
                    <input type="file" accept="image/*" @change="onPick" />
                </label>
                <p class="hint">或把图片拖到这里</p>
                <button @click="openUrl('/img/pills.jpg')">示例 · 药片</button>
                <button @click="openUrl('/img/zidane.jpg')">示例 · 人像</button>

                <h3>
                    算子链
                    <span class="historyActs">
                        <button title="撤销 Ctrl+Z" :disabled="!canUndo" @click="undo">↶</button>
                        <button title="重做 Ctrl+Shift+Z" :disabled="!canRedo" @click="redo">↷</button>
                    </span>
                </h3>
                <button v-for="o in OPS" :key="o.id" @click="addOp(o.id)">
                    {{ o.label }}
                </button>
            </aside>

            <main class="stageWrap">
                <CanvasViewer ref="viewer" />
            </main>

            <aside class="panel">
                <h3>算子链</h3>
                <ol v-if="steps.length" class="steps">
                    <li v-for="(s, i) in steps" :key="i" class="step" :class="{ open: openIdx === i }">
                        <div class="stepHead" @click="openIdx = openIdx === i ? null : i">
                            <span class="stepName">{{ i + 1 }}. {{ labelOf(s.op) }}</span>
                            <span class="acts" @click.stop>
                                <button title="上移" @click="move(i, -1)">↑</button>
                                <button title="下移" @click="move(i, 1)">↓</button>
                                <button title="删除" @click="removeAt(i)">×</button>
                            </span>
                        </div>
                        <div v-if="openIdx === i" class="stepBody">
                            <OpForm
                                :fields="fieldsOf(s.op)"
                                :params="s.params ?? {}"
                                @update="setParams(i, $event)"
                            />
                        </div>
                    </li>
                </ol>
                <p v-else class="hint">还没有算子。点左边的按钮添加。</p>

                <div class="runRow">
                    <button class="primary" :disabled="busy || !srcCanvas.width" @click="run">运行</button>
                    <button @click="backToSource">看原图</button>
                    <button @click="clearSteps">清空</button>
                </div>

                <h3>日志</h3>
                <pre class="log">{{ logs.join('\n') || '—' }}</pre>
            </aside>
        </div>
    </div>
</template>

<style scoped>
.app {
    display: flex;
    flex-direction: column;
    height: 100%;
}

.bar {
    display: flex;
    align-items: center;
    gap: 10px;
    height: 48px;
    padding: 0 20px;
    background: rgba(255, 255, 255, 0.8);
    backdrop-filter: saturate(180%) blur(20px);
    border-bottom: 1px solid var(--border);
}

.brand {
    font-size: 14px;
    font-weight: 600;
    letter-spacing: -0.01em;
}

.dim {
    color: var(--dim);
    font-size: 12px;
}

.spacer {
    flex: 1;
}

.status {
    font-size: 12px;
    color: var(--dim);
    font-variant-numeric: tabular-nums;
}

.body {
    display: grid;
    grid-template-columns: 240px 1fr 320px;
    gap: 12px;
    flex: 1;
    min-height: 0;
    padding: 12px;
}

.panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 20px;
    overflow-y: auto;
    background: var(--panel);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
}

.panel h3 {
    margin: 14px 0 4px;
    font-size: 12px;
    font-weight: 500;
    color: var(--dim);
}

.panel h3:first-child {
    margin-top: 0;
}

.stageWrap {
    display: flex;
    min-width: 0;
    padding: 12px;
    background: var(--panel);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
}

.stageWrap > * {
    flex: 1;
    min-width: 0;
}

button {
    height: 32px;
    padding: 0 14px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: #fff;
    font-size: 13px;
    text-align: left;
    cursor: pointer;
    transition: border-color var(--t) var(--ease), background var(--t) var(--ease),
        transform var(--t) var(--ease), box-shadow var(--t) var(--ease);
}

button:hover:not(:disabled) {
    border-color: var(--border-strong);
    background: #fbfbfd;
    transform: translateY(-1px);
}

button:active:not(:disabled) {
    transform: translateY(0) scale(0.98);
}

button:disabled {
    opacity: 0.4;
    cursor: not-allowed;
}

.primary {
    flex: 1;
    background: var(--accent);
    border-color: transparent;
    color: #fff;
    text-align: center;
    font-weight: 500;
    box-shadow: var(--shadow-accent);
}

.primary:hover:not(:disabled) {
    background: var(--accent-hover);
    border-color: transparent;
    box-shadow: 0 6px 20px rgba(0, 113, 227, 0.4);
}

.file {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 32px;
    border: 1px solid var(--border);
    border-radius: 999px;
    font-size: 13px;
    cursor: pointer;
    transition: border-color var(--t) var(--ease), background var(--t) var(--ease);
}

.file:hover {
    border-color: var(--border-strong);
    background: #fbfbfd;
}

.file input {
    display: none;
}

.hint {
    margin: 0;
    font-size: 12px;
    color: var(--dim);
}

.steps {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
}

.step {
    border-radius: var(--r-input);
    background: var(--bg);
    transition: background var(--t) var(--ease);
}

.step.open {
    background: #f0f0f2;
}

.stepHead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 12px;
    font-size: 13px;
    cursor: pointer;
}

.stepBody {
    padding: 0 12px 12px;
}

.acts {
    display: flex;
    gap: 2px;
}

.acts button {
    height: 22px;
    padding: 0 8px;
    font-size: 11px;
    line-height: 1;
    text-align: center;
    border-color: transparent;
    background: transparent;
}

.acts button:hover:not(:disabled) {
    border-color: var(--border);
    background: #fff;
    transform: none;
}

.runRow {
    display: flex;
    gap: 6px;
    margin-top: 10px;
}

.runRow button:not(.primary) {
    text-align: center;
}

.log {
    flex: 1;
    min-height: 120px;
    margin: 0;
    padding: 12px;
    overflow: auto;
    border-radius: var(--r-input);
    background: var(--bg);
    font-size: 12px;
    line-height: 1.6;
    color: #3a3a3c;
    white-space: pre-wrap;
}

.historyActs {
    float: right;
    display: inline-flex;
    gap: 4px;
}

.historyActs button {
    height: 22px;
    min-width: 26px;
    padding: 0 6px;
    font-size: 12px;
    line-height: 1;
    border-color: transparent;
    background: transparent;
}

.historyActs button:hover:not(:disabled) {
    border-color: var(--border);
    background: #fff;
}
</style>
