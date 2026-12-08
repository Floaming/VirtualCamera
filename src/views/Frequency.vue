<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { getCv } from '../vision/cv'
import {
    disposeSpectrum,
    forward,
    inverse,
    magnitudeView,
    makeFilter,
    notchMask,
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

// 陷波：在频谱上点几下，把那几个频点挖掉（去周期性条纹）
const notchOn = ref(false)
const notchR = ref(8)
const notches = ref<{ x: number; y: number }[]>([])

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
    notches.value = []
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

    try {
        const t0 = performance.now()
        const holes = notches.value.map((n) => ({ ...n, r: notchR.value }))
        if (enabled.value) {
            mask = makeFilter(cv, sp.rows, sp.cols, { ...spec.value, notches: holes })
        } else if (holes.length) {
            mask = notchMask(cv, sp.rows, sp.cols, holes)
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
        mask?.delete()
        applying = false
    }
}

/** 状态栏文案：把"参数化滤波"和"陷波"两种来源分开说 */
function describe() {
    const parts: string[] = []
    if (enabled.value) parts.push(`${labelOf()} · 半径 ${d0.value}`)
    if (notches.value.length) parts.push(`陷波 ${notches.value.length} 处`)
    try {
        return parts.length ? `已应用${parts.join(' + ')}` : `无滤波 · 往返误差 ${errSelf.value}`
    } catch {
        return '完成'
    }
}

/** 在频谱图上画截止范围与陷波点（标记层，不碰图像数据） */
function drawMarks() {
    const v = specView.value
    const s = sp
    if (!v) return
    if (!s || (!enabled.value && !notches.value.length)) {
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
        if (enabled.value) {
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
        }
        // 陷波点：实线小圆，红一点以区别于截止圈
        ctx.strokeStyle = '#e5484d'
        ctx.lineWidth = 1.5
        ctx.setLineDash([])
        for (const n of notches.value) {
            ctx.beginPath()
            ctx.arc(n.x, n.y, Math.max(2, notchR.value), 0, Math.PI * 2)
            ctx.stroke()
        }
        ctx.restore()
    })
}

/** 频谱上点一下：附近有点就删掉，没有就加一个（点两次即可撤销） */
function onSpectrumPoint(p: { x: number; y: number }) {
    if (!notchOn.value || !sp) return
    const hit = notches.value.findIndex(
        (n) => Math.hypot(n.x - p.x, n.y - p.y) <= Math.max(4, notchR.value),
    )
    if (hit >= 0) notches.value.splice(hit, 1)
    else notches.value.push({ x: Math.round(p.x), y: Math.round(p.y) })
    applyFilter()
}

function clearNotches() {
    if (!notches.value.length) return
    notches.value = []
    applyFilter()
}

let timer: number | undefined
watch([enabled, kind, mode, d0, d1, order, notchR], () => {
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
                    :picking="notchOn"
                    @point="onSpectrumPoint"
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
            </div>

            <div class="barBlock notch">
                <h3>陷波 <span class="cap muted">点频谱添加 / 点已有点删除</span></h3>
                <div class="ctls">
                    <label class="switch" :class="{ on: notchOn }">
                        <input v-model="notchOn" type="checkbox" />
                        <span class="track" aria-hidden="true"></span>
                        <span class="stxt">{{ notchOn ? '开' : '关' }}</span>
                    </label>

                    <label class="ctl wide">
                        <span class="cap">半径</span>
                        <input v-model.number="notchR" type="range" min="2" max="40" step="1" />
                        <input v-model.number="notchR" type="number" min="2" max="40" step="1" />
                    </label>

                    <span class="cap muted">{{ notches.length }} 处</span>
                    <button class="mini" :disabled="!notches.length" @click="clearNotches">
                        清除
                    </button>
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
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: start;
    gap: 10px 28px;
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
