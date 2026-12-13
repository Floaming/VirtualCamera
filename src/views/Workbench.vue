<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { getCv } from '../vision/cv'
import { runPipeline } from '../vision/pipeline'
import { OPS, OPS_BY_ID, defaultParams } from '../vision/ops'
import type { Step } from '../vision/types'
import CanvasViewer from '../components/CanvasViewer.vue'
import Icon from '../components/Icon.vue'
import OpIcon from '../components/OpIcon.vue'
import OpForm from '../components/OpForm.vue'
import NumField from '../components/NumField.vue'
import { useHistory } from '../composables/useHistory'
import { boxToMm, deviation, fromReference, minFeature, pixelDistance } from '../vision/measure'
import type { ContourInfo } from '../vision/ops/contours'
import { camera } from '../stores/camera'
import { workbenchSession } from '../stores/workbench'
import { mmPerPixel } from '../vision/camera'
import { sanitizeSteps, serializeSteps } from '../vision/steps'

const viewer = ref<InstanceType<typeof CanvasViewer> | null>(null)
// 新建的 canvas 默认就是 300×150，不能用 width 判断"有没有图"
const srcCanvas = document.createElement('canvas')
const outCanvas = document.createElement('canvas')
const showingResult = ref(false)
const hasImage = ref(false)
const { state: steps, commit, tweak, undo, redo, reset, canUndo, canRedo } = useHistory<Step[]>([])
const logs = ref<string[]>([])
const status = ref('载入一张图开始')
const busy = ref(false)
const openIdx = ref<number | null>(null)

const contours = ref<ContourInfo[]>([])

// 比例尺三个来源：相机参数算出来的、两点标定得到的、手填的
const manualMm = ref(0.2083)
const calibMm = ref(0)
const scaleSrc = ref<'spec' | 'calib' | 'manual'>('spec')

const specMm = computed(() => {
    const s = camera.spec
    const ok =
        Object.values(s).every((v) => typeof v === 'number' && Number.isFinite(v) && v > 0) &&
        camera.distance > 0
    return ok ? mmPerPixel(s, camera.distance) : 0
})

const mmPerPx = computed(() => {
    if (scaleSrc.value === 'spec') return specMm.value
    if (scaleSrc.value === 'calib') return calibMm.value
    return manualMm.value
})

const scaleNote = computed(() => {
    if (scaleSrc.value === 'spec') {
        return `来自相机参数页：f=${camera.spec.focalLength}mm，距离 ${camera.distance}mm`
    }
    if (scaleSrc.value === 'calib') return '来自两点标定'
    return '手动填写'
})

// 测量面板只在链里有轮廓检测时才有意义
const hasContours = computed(() => steps.value.some((s) => s.op === 'contours'))

// 状态栏的小圆点：出错红、忙蓝、有图绿、其余灰
const isErr = computed(() => status.value.startsWith('✗'))
const dotClass = computed(() => (isErr.value ? 'err' : busy.value ? 'busy' : hasImage.value ? 'ok' : ''))

const minMm = computed(() => (mmPerPx.value > 0 ? minFeature({ mmPerPixel: mmPerPx.value, source: 'manual' }) : 0))

const rows = computed(() => {
    if (!contours.value.length || !(mmPerPx.value > 0)) return []
    const s = { mmPerPixel: mmPerPx.value, source: 'manual' as const }
    return contours.value.map((c, i) => {
        const m = boxToMm({ width: c.w, height: c.h }, s)
        return { n: i + 1, w: m.width.toFixed(2), h: m.height.toFixed(2) }
    })
})

// ---- 标定：图上两点 + 已知长度，反推 mm/px ----
const picking = ref(false)
const pickA = ref<{ x: number; y: number } | null>(null)
const pickB = ref<{ x: number; y: number } | null>(null)
const realMm = ref(24.26)

const pickLen = computed(() =>
    pickA.value && pickB.value
        ? pixelDistance(pickA.value.x, pickA.value.y, pickB.value.x, pickB.value.y)
        : 0,
)

const picked = computed(() => {
    if (pickLen.value < 3) return null
    try {
        return fromReference(realMm.value, pickLen.value)
    } catch {
        return null
    }
})

// 标定值相对当前值的偏差，负数表示标定值更小
const pickDev = computed(() =>
    picked.value ? deviation({ mmPerPixel: mmPerPx.value, source: 'manual' }, picked.value) : 0,
)

function startPick() {
    picking.value = true
    pickA.value = null
    pickB.value = null
}

function cancelPick() {
    picking.value = false
    pickA.value = null
    pickB.value = null
}

function onPoint(p: { x: number; y: number }) {
    if (!picking.value) return
    if (!pickA.value) { pickA.value = p; return }
    if (!pickB.value) { pickB.value = p; return }
    pickA.value = p
    pickB.value = null
}

function applyPick() {
    if (!picked.value) return
    calibMm.value = picked.value.mmPerPixel
    scaleSrc.value = 'calib'
    cancelPick()
    status.value = `比例尺已标定：${calibMm.value.toFixed(4)} mm/px`
}

// 覆盖层：帧一换就要重画，交给 CanvasViewer 在每次 show 后调用
function drawMarks(ctx: CanvasRenderingContext2D) {
    if (!picking.value) return
    const a = pickA.value
    const b = pickB.value
    const w = Math.max(2, ctx.canvas.width / 500)
    ctx.save()
    ctx.lineWidth = w
    ctx.strokeStyle = '#ff3b30'
    ctx.fillStyle = '#ff3b30'
    for (const p of [a, b]) {
        if (!p) continue
        ctx.beginPath()
        ctx.arc(p.x, p.y, w * 2, 0, Math.PI * 2)
        ctx.fill()
    }
    if (a && b) {
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.stroke()
        ctx.font = `600 ${Math.round(w * 7)}px ui-sans-serif, system-ui, sans-serif`
        ctx.fillText(`${Math.round(pickLen.value)} px`, (a.x + b.x) / 2 + w * 4, (a.y + b.y) / 2 - w * 4)
    }
    ctx.restore()
}

let queued = false

// ---- 会话状态：只放内存，切页保留、刷新即失 ----
// 恢复过程中不要回写，否则空状态会把会话覆盖掉
let storing = false

function saveChain() {
    if (!storing) return
    workbenchSession.steps = serializeSteps(steps.value)
    workbenchSession.scaleSrc = scaleSrc.value
    workbenchSession.manualMm = manualMm.value
    workbenchSession.calibMm = calibMm.value
}

// 原图只存一份 dataURL 在内存里，换图时覆盖
function saveImage() {
    if (!storing) return
    try {
        workbenchSession.image = srcCanvas.toDataURL('image/png')
    } catch {
        workbenchSession.image = ''
    }
}

function restoreSession() {
    try {
        const p = workbenchSession
        const saved = sanitizeSteps(p.steps)
        if (p.scaleSrc === 'spec' || p.scaleSrc === 'calib' || p.scaleSrc === 'manual') {
            scaleSrc.value = p.scaleSrc
        }
        if (Number.isFinite(p.manualMm) && p.manualMm > 0) manualMm.value = p.manualMm
        if (Number.isFinite(p.calibMm) && p.calibMm > 0) calibMm.value = p.calibMm
        if (saved.length) reset(saved)
    } finally {
        storing = true
    }

    const img = workbenchSession.image
    if (img) {
        const el = new Image()
        el.onload = () => {
            drawSource(el, true)
            status.value = '已恢复上次操作'
        }
        el.onerror = () => {
            workbenchSession.image = ''
        }
        el.src = img
    }
}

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

function drawSource(img: HTMLImageElement, keepChain = false) {
    srcCanvas.width = img.naturalWidth
    srcCanvas.height = img.naturalHeight
    srcCanvas.getContext('2d')!.drawImage(img, 0, 0)
    hasImage.value = true
    if (!keepChain) {
        reset([])
        logs.value = []
        contours.value = []
        openIdx.value = null
    }
    viewer.value?.show(srcCanvas)
    showingResult.value = false
    status.value = `已载入 ${img.naturalWidth}×${img.naturalHeight}`
    saveImage()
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
    if (!hasImage.value) return
    viewer.value?.show(srcCanvas)
    showingResult.value = false
}

// 存的是"当前看到的这一帧"：跑完流水线就是结果图，点了看原图就是原图
function downloadImage() {
    const url = viewer.value?.snapshot()
    if (!url) {
        status.value = '没有可保存的图片'
        return
    }
    const d = new Date()
    const p = (n: number) => String(n).padStart(2, '0')
    const stamp = `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`

    const a = document.createElement('a')
    a.href = url
    a.download = `virtualcamera-${stamp}.png`
    a.click()

    const kb = Math.round(url.length / 1365) // base64 4 字符 3 字节，再换算成 KB
    const what = showingResult.value ? '结果图' : '原图'
    status.value = `已保存${what} PNG（约 ${kb} KB）`
}

async function run() {
    if (!hasImage.value) return
    if (busy.value) { queued = true; return }
    if (!steps.value.length) {
        backToSource()
        logs.value = []
        contours.value = []
        status.value = `原图 ${srcCanvas.width}×${srcCanvas.height}`
        return
    }

    busy.value = true
    let src: any = null
    try {
        const cv = await getCv()
        src = cv.imread(srcCanvas)
        const r = runPipeline(cv, src, steps.value)
        cv.imshow(outCanvas, r.out)
        viewer.value!.show(outCanvas)
        showingResult.value = true
        logs.value = r.logs
        const cs = r.data.contours as ContourInfo[] | undefined
        contours.value = cs ?? []
        const n = cs?.length
        status.value = `完成 ${r.ms.toFixed(1)}ms` + (n === undefined ? '' : ` · ${n} 个轮廓`)
        if (r.out !== src) r.out.delete()
    } catch (e) {
        contours.value = []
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

// 标定点一变就重画覆盖层
watch([pickA, pickB, picking], () => viewer.value?.setMarks(drawMarks), { deep: true })

// 链或比例尺一改就存；400ms 防抖，避开连续输入
let saveTimer: number | null = null
function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => {
        saveTimer = null
        saveChain()
    }, 400)
}
watch([steps, scaleSrc, manualMm, calibMm], scheduleSave, { deep: true })

// 输入框里的 Ctrl+Z 归浏览器（撤销文字），不进历史
function onKey(e: KeyboardEvent) {
    if (e.key === 'Escape' && picking.value) { cancelPick(); return }
    if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return
    const t = e.target as HTMLElement | null
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return
    e.preventDefault()
    if (e.shiftKey) redo()
    else undo()
}

onMounted(() => {
    window.addEventListener('keydown', onKey)
    viewer.value?.setMarks(drawMarks)
    restoreSession()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
    <div class="app">
        <div class="body">
            <section class="stage">
                <div class="toolbar">
                    <div class="group">
                        <label class="file">
                            <Icon name="upload" :size="14" />
                            载入图片
                            <input type="file" accept="image/*" @change="onPick" />
                        </label>
                        <button @click="openUrl('img/pills.jpg')">药片</button>
                        <button @click="openUrl('img/frostmoon.png')">霜月</button>
                    </div>

                    <div class="group">
                        <button :disabled="!hasImage" @click="downloadImage">
                            <Icon name="download" :size="14" />
                            保存图片
                        </button>
                        <button :disabled="!hasImage" @click="backToSource">
                            <Icon name="eye" :size="14" />
                            原图
                        </button>
                        <button title="撤销 Ctrl+Z" :disabled="!canUndo" @click="undo">
                            <Icon name="undo" :size="14" />
                        </button>
                        <button title="重做 Ctrl+Shift+Z" :disabled="!canRedo" @click="redo">
                            <Icon name="redo" :size="14" />
                        </button>
                        <button title="清除算子链" @click="clearSteps">
                            <Icon name="trash" :size="14" />
                        </button>
                    </div>
                </div>

                <div class="canvasBox" @dragover.prevent @drop.prevent="onDrop">
                    <CanvasViewer ref="viewer" :picking="picking" @point="onPoint" />
                </div>
            </section>

            <aside class="panel">
                <h3 class="fixedHead"><Icon name="plus" :size="13" />添加算子</h3>
                <div class="opGrid">
                    <button v-for="o in OPS" :key="o.id" :title="o.label" @click="addOp(o.id)">
                        <OpIcon :name="o.icon ?? 'gray'" :size="22" />
                        <span>{{ o.label }}</span>
                    </button>
                </div>

                <div class="panelScroll">
                    <h3><Icon name="list" :size="13" />算子链</h3>

                    <ol v-if="steps.length" class="steps">
                        <li v-for="(s, i) in steps" :key="i" class="step" :class="{ open: openIdx === i }">
                            <div class="stepHead" @click="openIdx = openIdx === i ? null : i">
                                <span class="stepName">{{ i + 1 }}. {{ labelOf(s.op) }}</span>
                                <span class="acts" @click.stop>
                                    <button title="上移" :disabled="i === 0" @click="move(i, -1)">
                                        <Icon name="arrow-up" :size="14" />
                                    </button>
                                    <button title="下移" :disabled="i === steps.length - 1" @click="move(i, 1)">
                                        <Icon name="arrow-down" :size="14" />
                                    </button>
                                    <button title="删除" @click="removeAt(i)">
                                        <Icon name="x" :size="14" />
                                    </button>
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
                    <p v-else class="hint">还没有算子。从上面挑一个添加。</p>

                    <div v-if="hasContours" class="measure">
                        <h3><Icon name="ruler" :size="13" />测量</h3>

                        <div class="scaleRow">
                            <span>比例尺</span>
                            <b class="mmVal">{{ mmPerPx > 0 ? mmPerPx.toFixed(4) : '—' }}</b>
                            <em>mm/px</em>
                        </div>

                        <div class="scaleRow">
                            <button
                                class="chip"
                                :class="{ on: scaleSrc === 'spec' }"
                                :disabled="!specMm"
                                title="由相机参数页的镜头与距离算出"
                                @click="scaleSrc = 'spec'"
                            >
                                计算
                            </button>
                            <button
                                class="chip"
                                :class="{ on: scaleSrc === 'calib' }"
                                :disabled="!calibMm"
                                title="两点标定得到"
                                @click="scaleSrc = 'calib'"
                            >
                                标定
                            </button>
                            <button class="chip" :class="{ on: scaleSrc === 'manual' }" @click="scaleSrc = 'manual'">
                                手动
                            </button>
                            <button class="mini" :class="{ on: picking }" @click="picking ? cancelPick() : startPick()">
                                {{ picking ? '取消' : '两点标定' }}
                            </button>
                        </div>

                        <div v-if="scaleSrc === 'manual'" class="scale">
                            <NumField v-model="manualMm" :min="0" :step="0.0001" class="num" />
                            <em>mm/px</em>
                        </div>

                        <p class="hint">{{ scaleNote }}</p>

                        <div v-if="picking" class="pick">
                            <p class="hint">
                                {{ !pickA ? '在图上点两个点，框住一个已知长度的物体' : !pickB ? '再点第二个点' : '两点已选好' }}
                            </p>
                            <div class="scale">
                                <span>实际长度</span>
                                <NumField v-model="realMm" :min="0" :step="0.01" class="num" />
                                <em>mm</em>
                            </div>
                            <p v-if="pickLen" class="hint">
                                像素长 {{ pickLen.toFixed(0) }} px
                                <template v-if="picked">
                                    <br />
                                    → {{ picked.mmPerPixel.toFixed(4) }} mm/px，与当前值差 {{ (pickDev * 100).toFixed(1) }}%
                                </template>
                            </p>
                            <p v-else-if="pickB" class="hint danger">两点太近，请重新点</p>
                            <button class="primary" :disabled="!picked" @click="applyPick">应用这个比例尺</button>
                        </div>

                        <table v-if="rows.length" class="meas">
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>宽 mm</th>
                                    <th>高 mm</th>
                                </tr>
                            </thead>
                            <tbody>
                                <tr v-for="r in rows" :key="r.n">
                                    <td>{{ r.n }}</td>
                                    <td>{{ r.w }}</td>
                                    <td>{{ r.h }}</td>
                                </tr>
                            </tbody>
                        </table>
                        <p v-else class="hint">加「二值化」跑出轮廓后，这里按上面的比例尺换算尺寸。</p>
                        <p v-if="minMm" class="hint">这套比例尺下最小可测 ≈ {{ minMm.toFixed(2) }} mm</p>
                    </div>
                </div>

                <div class="logBlock">
                    <h3><Icon name="terminal" :size="13" />日志</h3>
                    <p class="log" :class="{ error: isErr }" :title="status">
                        <i class="dot" :class="dotClass"></i>
                        <span class="txt">{{ status }}</span>
                    </p>
                </div>

                <div class="footer">
                    <div class="runRow">
                        <button class="primary" :disabled="busy || !hasImage" @click="run">
                            <Icon name="play" :size="14" />
                            运行
                        </button>
                    </div>
                </div>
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

.stage {
    display: flex;
    flex-direction: column;
    gap: var(--gap);
    min-width: 0;
    min-height: 0;
}

.canvasBox {
    display: flex;
    flex: 1;
    min-height: 0;
}

.canvasBox > * {
    flex: 1;
    min-width: 0;
}

.body {
    display: grid;
    grid-template-columns: 1fr 340px;
    gap: var(--gap);
    flex: 1;
    min-height: 0;
    padding: var(--gap);
}

.panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: var(--pad-card);
    overflow: hidden;              /* 改成 hidden，滚动交给内层 */
    background: var(--panel);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
}

.panelScroll {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    overflow-y: auto;
    margin-top: 10px;
    padding-top: 4px;
}

.panel h3 {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 16px 0 8px;
    font-size: 12px;
    font-weight: 500;
    color: var(--dim);
}

/* 标题右侧的横线：从文字末尾拉到容器右边，比整条上边框更轻 */
.panel h3::after {
    content: '';
    flex: 1;
    height: 1px;
    margin-left: 4px;
    background: var(--border);
}

.panel h3:first-child {
    margin-top: 0;
}

/* 按钮的外观交给全局 style.css，这里不再重复定义 */

.primary {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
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
    box-shadow: 0 6px 20px rgb(var(--accent-rgb) / 0.32);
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
    width: 22px;
    padding: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    color: var(--dim);
    border-color: transparent;
    background: transparent;
}

.acts button:hover:not(:disabled) {
    border-color: var(--border);
    background: #fff;
    transform: none;
    color: var(--text);
}

/* 第一个不能再上移、最后一个不能再下移 */
.acts button:disabled {
    opacity: 0.3;
    cursor: default;
}

.runRow {
    display: flex;
    gap: 8px;
}

.runRow button {
    flex: 1;
    min-width: 96px;
    text-align: center;
}

/* 日志并入底部：只保留最近几行，超出滚动 */
.log {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    padding: 0 0 0 2px;
    font-size: 12px;
    line-height: 1.5;
    color: #3a3a3c;
}

/* 文字截断要靠这一层：flex 容器里的裸文本不吃 text-overflow */
.log .txt {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
}

.log.error {
    color: var(--danger, #c0392b);
}

/* 日志常驻右栏底部，只有上部内容滚动 */
.logBlock {
    flex: none;
    margin-top: 10px;
}

/* ---- 画布上方工具条：左右两组 ---- */
.toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex: none;
}

.group {
    display: flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    border: 1px solid var(--border);
    border-radius: var(--r-pill);
    background: var(--panel);
    box-shadow: var(--shadow-card);
}

.toolbar button,
.toolbar .file {
    height: 28px;
    padding: 0 12px;
    border: none;
    border-radius: 999px;
    background: transparent;
    color: var(--text);
    font-size: 12.5px;
    font-weight: 500;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    cursor: pointer;
    transition: background var(--t) var(--ease);
}

.toolbar button:hover,
.toolbar .file:hover {
    background: rgba(0, 0, 0, 0.05);
    border-color: transparent;
    box-shadow: none;
    transform: none;
}

/* 载入图片：浅蓝底，和两个示例按钮区分开 */
.toolbar .file {
    background: rgb(var(--accent-rgb) / 0.1);
    color: var(--accent);
}

.toolbar .file:hover {
    background: rgb(var(--accent-rgb) / 0.16);
}

/* 右列底部：运行按钮独占一行 */
.footer {
    display: flex;
    flex-direction: column;
    gap: 8px;
    flex: none;
    margin-top: 10px;
    padding-top: 12px;
    border-top: 1px solid var(--border);
}

/* ---- 右栏：算子按钮两列 ---- */
/* 顶部算子区固定，不参与滚动 */
.fixedHead {
    margin-top: 0;
    flex: none;
}

.opGrid {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
    flex: none;
}

.opGrid button {
    width: 100%;
    height: 60px;
    align-self: start;
    border-radius: 10px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    padding: 0 4px;
    font-size: 10.5px;
    line-height: 1.25;
    text-align: center;
    background: #f0f0f2;
    border-color: transparent;
    box-shadow: none;
}

/* 图标比文字浅一档：纯黑 (#1d1d1f) 太重，--dim (#6e6e73) 又偏淡 */
.opGrid button > svg {
    color: #5a5a60;
    transition: color var(--t) var(--ease);
}

.opGrid button:hover > svg {
    color: var(--text);
}
.opGrid button:hover:not(:disabled) {
    background: #e6e6e9;
    border-color: transparent;
    box-shadow: none;
}

/* ---- 测量结果 ---- */
.scaleRow {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
}

.mmVal {
    font-variant-numeric: tabular-nums;
    font-size: 15px;
}

.chip {
    height: 24px;
    padding: 0 10px;
    font-size: 12px;
    border-radius: var(--r-pill);
    background: #f0f0f2;
    border-color: transparent;
    box-shadow: none;
}

/* hover 只加深一点点灰，不浮现白边和阴影 */
.chip:hover:not(:disabled) {
    background: #e4e4e7;
    border-color: transparent;
    box-shadow: none;
}

.chip:active:not(:disabled) {
    transform: none;
}

.chip.on {
    background: var(--accent);
    color: #fff;
}

.chip.on:hover:not(:disabled) {
    background: var(--accent-hover);
}

.chip:disabled {
    opacity: 0.35;
}

.scale {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
}

.scale :deep(.numf) {
    width: 92px;
    height: 28px;
}

.scale :deep(.numf input) {
    text-align: right;
    padding-right: 22px;
}

.scale em {
    font-style: normal;
    font-size: 12px;
    color: var(--dim);
}

.meas {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
    font-variant-numeric: tabular-nums;
}

.meas th {
    padding: 6px 8px;
    font-weight: 500;
    color: var(--dim);
    text-align: right;
}

.meas th:first-child,
.meas td:first-child {
    text-align: left;
}

.meas td {
    padding: 6px 8px;
    text-align: right;
    border-top: 1px solid var(--border);
}

.meas tbody tr:nth-child(even) {
    background: rgba(0, 0, 0, 0.015);
}

.meas tbody tr:hover {
    background: rgb(var(--accent-rgb) / 0.06);
}

.meas td:first-child {
    color: var(--dim);
}

.meas td:nth-child(2),
.meas td:nth-child(3) {
    font-weight: 500;
}

/* ---- 手机：画布在上、面板在下，整页滚动 ---- */
@media (max-width: 900px) {
    .app {
        height: auto;
    }

    .body {
        grid-template-columns: 1fr;
        padding: 10px;
        gap: 10px;
    }

    .canvasBox {
        flex: none;
        aspect-ratio: 4 / 3;
        min-height: 220px;
    }

    .panel {
        overflow: visible;
    }

    .panelScroll {
        overflow: visible;
        max-height: none;
    }

    .footer {
        position: sticky;
        bottom: 0;
        z-index: 2;
        padding-top: 8px;
        background: var(--panel);
    }
}

/* ---- 手机：工具栏换行、按钮不拆字 ---- */
@media (max-width: 900px) {
    .toolbar {
        flex-wrap: wrap;
        gap: 8px;
    }

    .toolbar .group {
        flex-wrap: wrap;
        gap: 6px;
    }

    .toolbar button,
    .toolbar .file {
        white-space: nowrap;
    }
}
</style>
