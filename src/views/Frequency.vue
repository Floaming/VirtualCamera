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
import Icon from '../components/Icon.vue'
import NumField from '../components/NumField.vue'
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

// 掩膜：在频谱上画圆 / 线 / 矩形，画到的地方挡掉；
// 勾「反相」则反过来——只保留画到的地方（等于手工做一个带通）
type Shape = {
    tool: 'circle' | 'line' | 'rect'
    x0: number
    y0: number
    x1: number
    y1: number
    thick: number
}
const shapes = ref<Shape[]>([])
const draft = ref<Shape | null>(null)
const tool = ref<Shape['tool']>('circle')
const thick = ref(8)
const invert = ref(false)
const maskCanvas = document.createElement('canvas')

const isBand = computed(() => mode.value === 'bandpass' || mode.value === 'bandstop')

// 状态栏小圆点：出错红、忙蓝、有图绿、其余灰
const isErr = computed(() => status.value.startsWith('✗'))
const dotClass = computed(() => (isErr.value ? 'err' : busy.value ? 'busy' : sp ? 'ok' : ''))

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
    shapes.value = []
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

/** 只重跑"乘掩膜 + 逆变换"，正变换结果缓存着 */
function applyFilter() {
    const cv = cvRef
    if (!cv || !sp || applying) return
    applying = true
    let mask: any = null
    let drawn: any = null

    try {
        const t0 = performance.now()
        if (shapes.value.length) drawn = shapeMask(cv)
        if (enabled.value) {
            const base = makeFilter(cv, sp.rows, sp.cols, spec.value)
            if (drawn) {
                mask = new cv.Mat()
                cv.multiply(base, drawn, mask)
                base.delete()
                drawn.delete()
                drawn = null
            } else {
                mask = base
            }
        } else {
            mask = drawn
            drawn = null
        }

        const out = inverse(cv, sp, mask)
        const t1 = performance.now()

        cv.imshow(recon, out)
        out.delete()
        compare.value?.set(base, recon)
        showSpectrum(mask)
        info.value = { ...info.value, inv: `${(t1 - t0).toFixed(1)} ms` }
        drawMarks()

        say(describe())
    } catch (e) {
        say('✗ ' + msgOf(e))
    } finally {
        drawn?.delete()
        mask?.delete()
        applying = false
    }
}

/** 把画出来的形状烘成一张 0/1 掩膜；反相时黑白对调 */
function shapeMask(cv: any) {
    const s = sp!
    maskCanvas.width = s.cols
    maskCanvas.height = s.rows
    const ctx = maskCanvas.getContext('2d')!
    // 不反相：白底黑图（画到的地方被挡掉）
    // 反相：黑底白图（只保留画到的地方）
    ctx.fillStyle = invert.value ? '#000' : '#fff'
    ctx.fillRect(0, 0, s.cols, s.rows)
    ctx.fillStyle = ctx.strokeStyle = invert.value ? '#fff' : '#000'
    for (const sh of shapes.value) paintShape(ctx, sh)

    const rgba = cv.imread(maskCanvas)
    const gray = new cv.Mat()
    cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY)
    const f32 = new cv.Mat()
    gray.convertTo(f32, cv.CV_32F, 1 / 255)

    const parts = new cv.MatVector()
    const copy = f32.clone()
    parts.push_back(f32)
    parts.push_back(copy)
    const centered = new cv.Mat()
    cv.merge(parts, centered)

    // 画布是中心化的（DC 在中间），乘法和逆变换要未移位布局
    const out = unshift(cv, centered)

    rgba.delete()
    gray.delete()
    f32.delete()
    copy.delete()
    parts.delete()
    centered.delete()
    return out
}

/** 在掩膜画布上画一个图形 */
function paintShape(ctx: CanvasRenderingContext2D, sh: Shape) {
    const { x0, y0, x1, y1 } = sh
    const t = Math.max(1, sh.thick)
    if (sh.tool === 'rect') {
        ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0))
        return
    }
    if (sh.tool === 'line') {
        ctx.lineWidth = t
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x1, y1)
        ctx.stroke()
        return
    }
    // 圆：拖动距离是半径，单击（没拖）就是一个笔刷大小的圆点
    const r = Math.max(1, Math.hypot(x1 - x0, y1 - y0), t / 2)
    ctx.beginPath()
    ctx.arc(x0, y0, r, 0, Math.PI * 2)
    ctx.fill()
}

/** 状态栏文案：把"参数化滤波"和"手绘掩膜"两种来源分开说 */
function describe() {
    const parts: string[] = []
    if (enabled.value) parts.push(`${labelOf()} · 半径 ${d0.value}`)
    if (shapes.value.length) {
        parts.push(`掩膜 ${shapes.value.length} 处${invert.value ? '（反相）' : ''}`)
    }
    return parts.length ? `已应用${parts.join(' + ')}` : `无滤波 · 往返误差 ${errSelf.value}`
}

/** 在频谱图上画截止圈与手绘图形的轮廓（标记层，不碰图像数据） */
function drawMarks() {
    const v = specView.value
    if (!v) return
    if (!sp || (!enabled.value && !shapes.value.length && !draft.value)) {
        v.setMarks(null)
        return
    }
    v.setMarks(paintMarks)
}

/** 标记层的实际绘制；导出频谱图时也用同一个函数，保证所见即所得 */
function paintMarks(ctx: CanvasRenderingContext2D) {
    const s = sp
    if (!s) return
    const cx = s.cols / 2
    const cy = s.rows / 2
    const all = draft.value ? [...shapes.value, draft.value] : shapes.value
    const color = invert.value ? '#2b74d4' : '#e5484d'

    ctx.save()
    if (enabled.value) {
        ctx.strokeStyle = '#2b74d4'
        ctx.lineWidth = 1.5
        ctx.setLineDash([7, 5])
        const ring = (r: number) => {
            ctx.beginPath()
            ctx.arc(cx, cy, Math.max(1, r), 0, Math.PI * 2)
            ctx.stroke()
        }
        if (isBand.value) {
            const half = d1.value / 2
            ring(d0.value - half)
            ring(d0.value + half)
        } else {
            ring(d0.value)
        }
    }

    // 手绘图形：红色=挡掉，蓝色=保留（反相）
    ctx.strokeStyle = color
    ctx.lineWidth = 1.5
    ctx.setLineDash([4, 3])
    for (const sh of all) outlineShape(ctx, sh)
    ctx.restore()
}

function outlineShape(ctx: CanvasRenderingContext2D, sh: Shape) {
    const { x0, y0, x1, y1 } = sh
    const t = Math.max(1, sh.thick)
    if (sh.tool === 'rect') {
        ctx.strokeRect(
            Math.min(x0, x1),
            Math.min(y0, y1),
            Math.abs(x1 - x0),
            Math.abs(y1 - y0),
        )
        return
    }
    if (sh.tool === 'line') {
        ctx.beginPath()
        ctx.moveTo(x0, y0)
        ctx.lineTo(x1, y1)
        ctx.stroke()
        return
    }
    const r = Math.max(1, Math.hypot(x1 - x0, y1 - y0), t / 2)
    ctx.beginPath()
    ctx.arc(x0, y0, r, 0, Math.PI * 2)
    ctx.stroke()
}

/** 频谱上拖出一个图形；拖动中只画轮廓，抬手才算数 */
function onDraw(g: { start: { x: number; y: number }; end: { x: number; y: number }; done: boolean }) {
    if (!sp) return
    const sh: Shape = {
        tool: tool.value,
        x0: g.start.x,
        y0: g.start.y,
        x1: g.end.x,
        y1: g.end.y,
        thick: thick.value,
    }

    if (!g.done) {
        draft.value = sh
        drawMarks()
        return
    }

    draft.value = null
    // 圆允许单击（画个点），线/矩形拖得太短就当误触
    if (sh.tool !== 'circle' && Math.hypot(sh.x1 - sh.x0, sh.y1 - sh.y0) < 3) {
        drawMarks()
        return
    }
    shapes.value = [...shapes.value, sh]
    applyFilter()
}

function clearShapes() {
    if (!shapes.value.length) return
    shapes.value = []
    applyFilter()
}

/** 文件名用的本地时间戳，和 workbench 保持一致 */
function stamp() {
    const d = new Date()
    const p = (n: number) => String(n).padStart(2, '0')
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

function download(canvas: HTMLCanvasElement, tag: string, what: string) {
    const url = canvas.toDataURL('image/png')
    const a = document.createElement('a')
    a.href = url
    a.download = `${tag}-${stamp()}.png`
    a.click()
    say(`已保存${what} PNG（${canvas.width}×${canvas.height}）`)
}

/** 重建结果：取 recon 画布的原始像素，不带任何标记 */
function saveRecon() {
    if (!hasImage.value) return
    download(recon, 'freq-recon', '重建图')
}

/** 频谱图：带上截止圈和手绘轮廓，方便贴到文档里说明做了什么 */
function saveSpectrum() {
    if (!sp) return
    const tmp = document.createElement('canvas')
    tmp.width = specCanvas.width
    tmp.height = specCanvas.height
    const ctx = tmp.getContext('2d')!
    ctx.drawImage(specCanvas, 0, 0)
    paintMarks(ctx)
    download(tmp, 'freq-spectrum', '频谱图')
}

let timer: number | undefined
watch([enabled, kind, mode, d0, d1, order, invert], () => {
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
                    <button class="file" @click="openFile">
                        <Icon name="upload" :size="14" />
                        载入图片
                    </button>
                    <button @click="openSample('img/einstein.jpg')">爱因斯坦</button>
                    <button @click="openSample('img/striped.jpg')">条纹噪声</button>
                </div>
                <div class="group">
                    <button :disabled="!hasImage" @click="saveRecon">
                        <Icon name="download" :size="14" />
                        保存图片
                    </button>
                    <button :disabled="!sp" @click="saveSpectrum">
                        <Icon name="image-down" :size="14" />
                        保存频谱
                    </button>
                    <button :disabled="busy || !hasImage" @click="analyse">
                        <Icon name="refresh" :size="14" />
                        重新计算
                    </button>
                </div>
            </div>

            <div class="panes">
                <CompareView ref="compare" />
                <CanvasViewer
                    ref="specView"
                    :picking="true"
                    @draw="onDraw"
                />
            </div>
        </section>

        <section class="bar">
            <div class="barBlock filters">
                <h3><Icon name="sliders" :size="13" />滤波器</h3>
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
                        <NumField v-model="d0" :min="1" :max="300" :step="1" class="num" />
                    </label>

                    <label v-if="isBand" class="ctl wide">
                        <span class="cap">带宽</span>
                        <input v-model.number="d1" type="range" min="2" max="200" step="1" />
                        <NumField v-model="d1" :min="2" :max="200" :step="1" class="num" />
                    </label>

                    <label v-if="kind === 'butterworth'" class="ctl wide">
                        <span class="cap">阶数</span>
                        <input v-model.number="order" type="range" min="1" max="6" step="1" />
                        <NumField v-model="order" :min="1" :max="6" :step="1" class="num" />
                    </label>
                </div>
            </div>

            <div class="barBlock draw">
                <h3>
                    <Icon name="pen" :size="13" />
                    <span>手绘掩膜</span>
                    <span class="fill"></span>
                    <label class="check">
                        <input v-model="invert" type="checkbox" />
                        <span>反相</span>
                    </label>
                    <button class="mini" :disabled="!shapes.length" @click="clearShapes">
                        清除
                    </button>
                </h3>
                <div class="ctls">
                    <div class="segs" role="radiogroup" aria-label="绘制工具">
                        <button
                            :class="{ on: tool === 'circle' }"
                            @click="tool = 'circle'"
                        >圆</button>
                        <button :class="{ on: tool === 'line' }" @click="tool = 'line'">线</button>
                        <button :class="{ on: tool === 'rect' }" @click="tool = 'rect'">矩形</button>
                    </div>

                    <label class="ctl wide">
                        <span class="cap">{{ tool === 'line' ? '线宽' : '笔刷' }}</span>
                        <input v-model.number="thick" type="range" min="2" max="60" step="1" />
                        <NumField v-model="thick" :min="2" :max="60" :step="1" class="num thin" />
                    </label>
                </div>
            </div>

            <div class="barBlock stats">
                <dl class="rows">
                    <div><dt>原图</dt><dd>{{ info.src }}</dd></div>
                    <div><dt>频谱</dt><dd>{{ info.pad }}</dd></div>
                    <div><dt>正变换</dt><dd>{{ info.dft }}</dd></div>
                    <div><dt>滤波·重建</dt><dd>{{ info.inv }}</dd></div>
                    <div><dt>往返误差</dt><dd>{{ info.err }}</dd></div>
                </dl>
                <span class="status" :class="{ err: isErr }">
                    <i class="dot" :class="dotClass"></i>{{ status }}
                </span>
            </div>
        </section>

        <input ref="fileInput" type="file" accept="image/*" hidden @change="onPick" />
    </div>
</template>

<style scoped>
.freq {
    display: flex;
    flex-direction: column;
    gap: var(--gap);
    height: 100%;
    padding: var(--gap);
    min-height: 0;
}

.stage {
    display: flex;
    flex-direction: column;
    gap: var(--gap);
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
    padding: 3px;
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
    font-size: 12.5px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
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
    gap: var(--gap);
    flex: 1;
    min-height: 0;
}

.panes > * {
    min-height: 0;
}

.bar {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: start;
    gap: 10px 28px;
    flex: none;
    padding: 16px var(--pad-card) 18px;
    background: var(--panel);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
}

.barBlock {
    min-width: 0;
}

.barBlock h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 500;
    color: var(--dim);
}

.barBlock h3 .fill {
    flex: 1;
}

.stats {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 6px;
    justify-self: end;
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

.ctl.wide :deep(.numf) {
    grid-area: num;
}

.ctl select {
    height: 28px;
    padding: 0 26px 0 8px;
    font-size: 12px;
    color: var(--text);
}

.ctl :deep(.numf) {
    width: 58px;
    height: 28px;
}

.ctl :deep(.numf input) {
    text-align: right;
    padding: 0 20px 0 6px;
}

.switch {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    height: 28px;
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

/* 工具切换：三段胶囊（圆 / 线 / 矩形） */
.segs {
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    background: #f0f0f2;
    border-radius: var(--r-input);
}

.segs button {
    height: 28px;
    padding: 0 10px;
    border: none;
    border-radius: 8px;
    background: transparent;
    box-shadow: none;
    font-size: 12px;
    color: var(--dim);
}

.segs button:hover:not(.on) {
    color: var(--text);
}

.segs button.on {
    background: #fff;
    color: var(--text);
    font-weight: 500;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
}

.check {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    color: var(--dim);
    cursor: pointer;
}

.check input {
    width: 14px;
    height: 14px;
    accent-color: var(--accent);
    cursor: pointer;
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

/* ---- 手机：顶部操作条换行、按钮不拆字 ---- */
@media (max-width: 640px) {
    .top {
        flex-wrap: wrap;
        gap: 8px;
    }

    .group {
        flex-wrap: wrap;
        gap: 6px;
    }

    button,
    .file {
        white-space: nowrap;
    }
}

/* ---- 手机：工具栏两组各占一行，图像区保持足够高度 ---- */
@media (max-width: 900px) {
    .toolbar {
        flex-direction: column;
        align-items: stretch;
        gap: 8px;
    }

    .toolbar .group {
        /* 各自占一行，但不拉满 —— 右侧留白 */
        align-self: flex-start;
        justify-content: flex-start;
        flex-wrap: wrap;
        border-radius: 18px;
    }

    .panes {
        grid-template-columns: 1fr;
        flex: none;
    }

    /* 不再把两张图压成扁条：每块至少接近方图的高度 */
    .panes > * {
        /* 和工作台的画布差不多高：4:3 略扁一点 */
        min-height: min(68vw, 320px);
    }
}
</style>
