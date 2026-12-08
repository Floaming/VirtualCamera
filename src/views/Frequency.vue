<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { getCv } from '../vision/cv'
import {
    disposeSpectrum,
    forward,
    inverse,
    magnitudeView,
    makeFilter,
    unshift,
    type FilterKind,
    type FilterMode,
    type FilterSpec,
    type Spectrum,
} from '../vision/freq'
import CanvasViewer from '../components/CanvasViewer.vue'
import CompareView from '../components/CompareView.vue'

const compare = ref<InstanceType<typeof CompareView> | null>(null)
const specView = ref<InstanceType<typeof CanvasViewer> | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)

const base = document.createElement('canvas')
const recon = document.createElement('canvas')
const specCanvas = document.createElement('canvas')

const hasImage = ref(false)
const busy = ref(false)
const status = ref('载入一张图开始')
const info = ref({ src: '—', pad: '—', dft: '—', inv: '—', err: '—' })

// 滤波器
const enabled = ref(false)
const kind = ref<FilterKind>('gaussian')
const mode = ref<FilterMode>('lowpass')
const d0 = ref(60)
const d1 = ref(40)
const order = ref(2)

// 手绘掩膜：画在离屏 canvas 上（白=保留，黑=挡掉），和参数化掩膜相乘后一起用
const painting = ref(false)
const tool = ref<'brush' | 'eraser'>('brush')
const brush = ref(14)
const hasMask = ref(false)
const maskCanvas = document.createElement('canvas')

const isBand = computed(() => mode.value === 'bandpass' || mode.value === 'bandstop')

const spec = computed<FilterSpec>(() => ({
    kind: kind.value,
    mode: mode.value,
    d0: d0.value,
    d1: d1.value,
    n: order.value,
}))

const KIND_LABEL: Record<FilterKind, string> = {
    gaussian: '高斯',
    butterworth: '巴特沃斯',
    ideal: '理想',
}
const MODE_LABEL: Record<FilterMode, string> = {
    lowpass: '低通',
    highpass: '高通',
    bandpass: '带通',
    bandstop: '带阻',
}

let sp: Spectrum | null = null
let cvRef: any = null
let applying = false
let pending = false
const errSelf = ref('—')

/** OpenCV 抛的是异常对象指针（number），要解出来才有可读信息 */
function msgOf(e: unknown) {
    if (typeof e === 'number' && cvRef) {
        try {
            const info = cvRef.exceptionFromPtr(e)
            const where = String(info.file ?? '').split('/').pop() ?? ''
            return `${info.msg}  @${info.func}:${info.line}${where ? ` (${where})` : ''}`
        } catch {
            return `OpenCV 异常 #${e}`
        }
    }
    return (e as Error)?.message ?? String(e)
}

function say(s: string) {
    status.value = s
}

function labelOf() {
    return `${KIND_LABEL[kind.value]}${MODE_LABEL[mode.value]}`
}

function drawInto(img: HTMLImageElement) {
    base.width = img.naturalWidth
    base.height = img.naturalHeight
    base.getContext('2d')!.drawImage(img, 0, 0)
    hasImage.value = true
    // 换图就清掉上一张的手绘
    if (maskCanvas.width) resetMask()
}

function openFile() {
    fileInput.value?.click()
}

function onPick(e: Event) {
    const input = e.target as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
        URL.revokeObjectURL(url)
        drawInto(img)
        void analyse()
    }
    img.onerror = () => say('✗ 图片载入失败')
    img.src = url
    input.value = ''
}

function openSample(url: string) {
    const img = new Image()
    img.onload = () => {
        drawInto(img)
        void analyse()
    }
    img.onerror = () => say(`✗ 载入失败：${url}`)
    img.src = url
}

async function analyse() {
    if (busy.value || !hasImage.value) return
    busy.value = true
    say('计算中…')

    let gray: any = null
    try {
        const cv = await getCv()
        cvRef = cv

        const rgba = cv.imread(base)
        gray = new cv.Mat()
        cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY)
        rgba.delete()

        if (sp) disposeSpectrum(sp)
        const t0 = performance.now()
        sp = forward(cv, gray)
        const t1 = performance.now()

        ensureMask()
        showSpectrum(null)

        // 完整性自检：不滤波时往返必须还原
        const same = inverse(cv, sp)
        const diff = new cv.Mat()
        cv.absdiff(gray, same, diff)
        const mm = cv.minMaxLoc(diff)
        diff.delete()
        same.delete()
        errSelf.value = mm.maxVal.toFixed(0)

        info.value = {
            src: `${gray.cols} × ${gray.rows}`,
            pad: `${sp.cols} × ${sp.rows}`,
            dft: `${(t1 - t0).toFixed(1)} ms`,
            inv: '—',
            err: errSelf.value,
        }

        applyFilter()
    } catch (e) {
        say('✗ ' + msgOf(e))
    } finally {
        gray?.delete()
        busy.value = false
    }
}

/** 显示频谱；传 mask 时只显示滤波通过的部分 */
function showSpectrum(mask: any) {
    const cv = cvRef
    if (!cv || !sp) return
    const view = magnitudeView(cv, sp, mask ?? undefined)
    cv.imshow(specCanvas, view)
    view.delete()
    specView.value?.show(specCanvas)
}

/* ---- 手绘掩膜 ---- */

/** 频谱尺寸可能变（换图后重新补齐），尺寸不对就重建 */
function ensureMask() {
    if (!sp) return
    if (maskCanvas.width === sp.cols && maskCanvas.height === sp.rows) return
    maskCanvas.width = sp.cols
    maskCanvas.height = sp.rows
    resetMask()
}

function resetMask() {
    const ctx = maskCanvas.getContext('2d')!
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height)
    hasMask.value = false
}

function clearMask() {
    resetMask()
    applyFilter()
}

/** 在掩膜上点一笔；橡皮就是把白画回去 */
let last: { x: number; y: number } | null = null

function paintAt(x: number, y: number) {
    const ctx = maskCanvas.getContext('2d')!
    const color = tool.value === 'eraser' ? '#fff' : '#000'
    const r = Math.max(1, brush.value / 2)

    // 拖动时两点之间补一条线，不然快速划过会变成一串断点
    if (last) {
        ctx.strokeStyle = color
        ctx.lineWidth = r * 2
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(last.x, last.y)
        ctx.lineTo(x, y)
        ctx.stroke()
    }

    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, r, 0, Math.PI * 2)
    ctx.fill()

    last = { x, y }
    hasMask.value = true
}

/** 把 canvas 上的掩膜转成 unshift 之前的 CV_32FC2（两通道同值） */
function maskFromCanvas(cv: any): any | null {
    if (!hasMask.value || !sp) return null
    const rgba = cv.imread(maskCanvas)
    const gray = new cv.Mat()
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY) // 白 255 / 黑 0

    const f = new cv.Mat()
    gray.convertTo(f, cv.CV_32F, 1 / 255) // 0–1

    const planes = new cv.MatVector()
    planes.push_back(f)
    planes.push_back(f)
    const both = new cv.Mat()
    cv.merge(planes, both)

    const shifted = unshift(cv, both) // 中心化坐标 → dft 布局

    rgba.delete()
    gray.delete()
    f.delete()
    planes.delete()
    both.delete()
    return shifted
}

/** 预览节流：拖动时不至于每个指针事件都重算一遍 */
let previewTimer: number | undefined

function schedulePreview() {
    window.clearTimeout(previewTimer)
    previewTimer = window.setTimeout(() => applyFilter(), 90)
}

function onDrag(p: { x: number; y: number }) {
    if (!painting.value || !sp) return
    paintAt(p.x, p.y)
    schedulePreview()
}

function onDragEnd() {
    if (!painting.value) return
    last = null
    window.clearTimeout(previewTimer)
    applyFilter()
}

/** 只重跑"乘掩膜 + 逆变换"，正变换结果缓存着 */
function applyFilter() {
    const cv = cvRef
    if (!cv || !sp) return
    // 上一次还没算完：记一笔，算完再补一次，免得拖动最后一下被丢掉
    if (applying) {
        pending = true
        return
    }
    applying = true
    let mask: any = null

    try {
        const t0 = performance.now()
        if (enabled.value) mask = makeFilter(cv, sp.rows, sp.cols, spec.value)

        // 手绘掩膜与参数化掩膜相乘：两条路都能表达"挡哪里"
        const manual = maskFromCanvas(cv)
        if (manual) {
            if (mask) {
                cv.multiply(mask, manual, mask)
                manual.delete()
            } else {
                mask = manual
            }
        }

        const out = inverse(cv, sp, mask)
        const t1 = performance.now()

        cv.imshow(recon, out)
        out.delete()
        compare.value?.set(base, recon)
        showSpectrum(mask)
        info.value = { ...info.value, inv: `${(t1 - t0).toFixed(1)} ms` }
        drawCutoff()

        if (!enabled.value && !hasMask.value) {
            say(`无滤波 · 往返误差 ${errSelf.value}`)
        } else {
            const parts: string[] = []
            if (enabled.value) parts.push(`${labelOf()} · 半径 ${d0.value}`)
            if (hasMask.value) parts.push('手绘掩膜')
            say(`已应用${parts.join(' × ')} · ${(t1 - t0).toFixed(1)} ms`)
        }
    } catch (e) {
        say('✗ ' + msgOf(e))
    } finally {
        mask?.delete()
        applying = false
        if (pending) {
            pending = false
            applyFilter()
        }
    }
}

/** 在频谱图上画出截止范围（标记层，不碰图像数据） */
function drawCutoff() {
    const v = specView.value
    const s = sp
    if (!v) return
    if (!s || !enabled.value) {
        v.setMarks(null)
        return
    }

    const cx = s.cols / 2
    const cy = s.rows / 2
    const ring = (ctx: CanvasRenderingContext2D, r: number) => {
        ctx.beginPath()
        ctx.arc(cx, cy, Math.max(1, r), 0, Math.PI * 2)
        ctx.stroke()
    }

    v.setMarks((ctx) => {
        ctx.save()
        ctx.strokeStyle = '#2b74d4'
        ctx.lineWidth = 1.5
        ctx.setLineDash([7, 5])
        if (isBand.value) {
            const half = d1.value / 2
            ring(ctx, d0.value - half)
            ring(ctx, d0.value + half)
        } else {
            ring(ctx, d0.value)
        }
        ctx.restore()
    })
}

let timer: number | undefined
watch([enabled, kind, mode, d0, d1, order], () => {
    window.clearTimeout(timer)
    timer = window.setTimeout(() => {
        if (busy.value || !sp) return
        applyFilter()
    }, 150)
})

onBeforeUnmount(() => {
    window.clearTimeout(timer)
    if (sp) disposeSpectrum(sp)
    sp = null
})
</script>

<template>
    <div class="freq">
        <section class="stage">
            <div class="toolbar">
                <div class="group">
                    <button class="file" @click="openFile">＋ 载入图片</button>
                    <button @click="openSample('/img/einstein.jpg')">爱因斯坦</button>
                </div>
                <div class="group">
                    <button :disabled="busy || !hasImage" @click="analyse">重新计算</button>
                </div>
            </div>

            <div class="panes">
                <CompareView ref="compare" />
                <CanvasViewer
                    ref="specView"
                    :drawing="painting"
                    @drag="onDrag"
                    @drag-end="onDragEnd"
                />
            </div>
        </section>

        <section class="bar">
            <div class="barBlock filters">
                <h3>滤波器</h3>
                <div class="ctls">
                    <label class="switch" :class="{ on: enabled }">
                        <input v-model="enabled" type="checkbox" />
                        <span class="track" aria-hidden="true"></span>
                        <span class="stxt">{{ enabled ? '开' : '关' }}</span>
                    </label>

                    <label class="ctl">
                        <span class="cap">类型</span>
                        <select v-model="kind">
                            <option value="gaussian">高斯</option>
                            <option value="butterworth">巴特沃斯</option>
                            <option value="ideal">理想</option>
                        </select>
                    </label>

                    <label class="ctl">
                        <span class="cap">模式</span>
                        <select v-model="mode">
                            <option value="lowpass">低通</option>
                            <option value="highpass">高通</option>
                            <option value="bandpass">带通</option>
                            <option value="bandstop">带阻</option>
                        </select>
                    </label>

                    <label class="ctl wide">
                        <span class="cap">半径</span>
                        <input v-model.number="d0" type="range" min="1" max="300" step="1" />
                        <input v-model.number="d0" type="number" min="1" max="300" step="1" />
                    </label>

                    <label v-if="isBand" class="ctl wide">
                        <span class="cap">带宽</span>
                        <input v-model.number="d1" type="range" min="2" max="200" step="1" />
                        <input v-model.number="d1" type="number" min="2" max="200" step="1" />
                    </label>

                    <label v-if="kind === 'butterworth'" class="ctl wide">
                        <span class="cap">阶数</span>
                        <input v-model.number="order" type="range" min="1" max="6" step="1" />
                        <input v-model.number="order" type="number" min="1" max="6" step="1" />
                    </label>
                </div>

                <div class="ctls second">
                    <label class="switch" :class="{ on: painting }">
                        <input v-model="painting" type="checkbox" :disabled="!hasImage" />
                        <span class="track" aria-hidden="true"></span>
                        <span class="stxt">手绘</span>
                    </label>

                    <label class="ctl" :class="{ off: !painting }">
                        <span class="cap">工具</span>
                        <select v-model="tool" :disabled="!painting">
                            <option value="brush">画笔</option>
                            <option value="eraser">橡皮</option>
                        </select>
                    </label>

                    <label class="ctl wide" :class="{ off: !painting }">
                        <span class="cap">粗细</span>
                        <input v-model.number="brush" type="range" min="2" max="60" step="1" :disabled="!painting" />
                        <input v-model.number="brush" type="number" min="2" max="60" step="1" :disabled="!painting" />
                    </label>

                    <button class="mini" :disabled="!hasMask" @click="clearMask">清除手绘</button>
                </div>
            </div>

            <div class="barBlock stats">
                <h3>数据</h3>
                <dl class="rows">
                    <div><dt>原图</dt><dd>{{ info.src }}</dd></div>
                    <div><dt>频谱</dt><dd>{{ info.pad }}</dd></div>
                    <div><dt>正变换</dt><dd>{{ info.dft }}</dd></div>
                    <div><dt>滤波·重建</dt><dd>{{ info.inv }}</dd></div>
                    <div><dt>往返误差</dt><dd>{{ info.err }}</dd></div>
                </dl>
                <span class="status" :class="{ err: status.startsWith('✗') }">{{ status }}</span>
            </div>
        </section>

        <input ref="fileInput" type="file" accept="image/*" hidden @change="onPick" />
    </div>
</template>

<style scoped>
.freq {
    display: flex;
    flex-direction: column;
    gap: 12px;
    height: 100%;
    padding: 16px;
    min-height: 0;
}

.stage {
    display: flex;
    flex-direction: column;
    gap: 12px;
    flex: 1;
    min-height: 0;
    min-width: 0;
}

.toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex: none;
}

.group {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 2px;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: var(--r-pill);
    box-shadow: var(--shadow-card);
}

.group button {
    height: 28px;
    padding: 0 12px;
    border: none;
    border-radius: var(--r-pill);
    background: transparent;
    box-shadow: none;
    font-size: 12px;
}

.group button:hover:not(:disabled) {
    background: rgba(0, 0, 0, 0.05);
}

.group .file {
    color: var(--accent);
    background: rgb(var(--accent-rgb) / 0.1);
}

.group .file:hover:not(:disabled) {
    background: rgb(var(--accent-rgb) / 0.16);
}

.panes {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    flex: 1;
    min-height: 0;
}

.panes > * {
    min-height: 0;
}

.bar {
    display: grid;
    grid-template-columns: 1fr auto;
    align-items: start;
    gap: 10px 32px;
    flex: none;
    padding: 12px 20px 14px;
    background: var(--panel);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
}

.barBlock {
    min-width: 0;
}

.barBlock h3 {
    margin: 0 0 6px;
    font-size: 11px;
    font-weight: 500;
    color: var(--dim);
}

.stats {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
}

.filters {
    flex: 1;
}

.ctls {
    display: flex;
    align-items: flex-end;
    flex-wrap: wrap;
    gap: 8px 14px;
}

/* 手绘那一行：和上面留一点距离，视觉上分成"参数化 / 手绘"两组 */
.ctls.second {
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--border);
}

.ctls .mini {
    height: 26px;
    padding: 0 12px;
    font-size: 12px;
}

.ctl.off {
    opacity: 0.45;
}

.ctl {
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: 11px;
    color: var(--dim);
}

.ctl.wide {
    display: grid;
    grid-template-columns: 84px 56px;
    grid-template-areas: 'cap cap' 'range num';
    align-items: center;
    column-gap: 8px;
    row-gap: 3px;
}

.ctl.wide .cap {
    grid-area: cap;
}

.ctl.wide input[type='range'] {
    grid-area: range;
}

.ctl.wide input[type='number'] {
    grid-area: num;
}

.ctl select {
    height: 26px;
    padding: 0 8px;
    font-size: 12px;
    color: var(--text);
}

.ctl input[type='number'] {
    height: 26px;
    padding: 0 6px;
    font-size: 12px;
    text-align: right;
}

.switch {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 26px;
    cursor: pointer;
    user-select: none;
}

.switch input {
    position: absolute;
    width: 0;
    height: 0;
    opacity: 0;
}

.switch .track {
    position: relative;
    width: 38px;
    height: 22px;
    border-radius: var(--r-pill);
    background: #e2e2e6;
    transition: background var(--t) var(--ease);
}

.switch .track::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.24);
    transition: transform var(--t) var(--ease);
}

.switch.on .track {
    background: var(--accent);
}

.switch.on .track::after {
    transform: translateX(16px);
}

.switch .stxt {
    font-size: 12px;
    color: var(--dim);
}

.switch.on .stxt {
    color: var(--text);
}

.switch input:focus-visible + .track {
    box-shadow: 0 0 0 3px rgb(var(--accent-rgb) / 0.25);
}

/* 滑块不要焦点外框：它会盖住轨道，看起来像个蓝框 */
.ctl input[type='range']:focus,
.ctl input[type='range']:focus-visible {
    outline: none;
    box-shadow: none;
}

.rows {
    display: flex;
    flex-wrap: wrap;
    justify-content: flex-end;
    gap: 4px 20px;
    margin: 0;
}

.rows > div {
    display: flex;
    flex-direction: column;
    gap: 2px;
}

.rows dt {
    font-size: 11px;
    color: var(--dim);
}

.rows dd {
    margin: 0;
    font-size: 13px;
    font-variant-numeric: tabular-nums;
}

.status {
    font-size: 12px;
    color: var(--dim);
}

.status.err {
    color: var(--danger);
}

@media (max-width: 1240px) {
    .bar {
        gap: 10px 20px;
    }
}

@media (max-width: 1100px) {
    .panes {
        grid-template-columns: 1fr;
    }
    .bar {
        grid-template-columns: 1fr;
    }
    .stats {
        align-items: flex-start;
    }
    .rows {
        justify-content: flex-start;
    }
}
</style>
