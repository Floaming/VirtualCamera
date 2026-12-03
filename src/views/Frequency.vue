<script setup lang="ts">
import { onBeforeUnmount, ref } from 'vue'
import { getCv } from '../vision/cv'
import { disposeSpectrum, forward, inverse, magnitudeView, type Spectrum } from '../vision/freq'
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

let sp: Spectrum | null = null

function say(s: string) {
    status.value = s
}

function drawInto(img: HTMLImageElement) {
    base.width = img.naturalWidth
    base.height = img.naturalHeight
    base.getContext('2d')!.drawImage(img, 0, 0)
    hasImage.value = true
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

        const rgba = cv.imread(base)
        gray = new cv.Mat()
        cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY)
        rgba.delete()

        if (sp) disposeSpectrum(sp)
        const t0 = performance.now()
        sp = forward(cv, gray)
        const t1 = performance.now()

        const view = magnitudeView(cv, sp)
        cv.imshow(specCanvas, view)
        view.delete()
        specView.value?.show(specCanvas)

        const t2 = performance.now()
        const out = inverse(cv, sp)
        const t3 = performance.now()

        const diff = new cv.Mat()
        cv.absdiff(gray, out, diff)
        const mm = cv.minMaxLoc(diff)
        diff.delete()

        cv.imshow(recon, out)
        out.delete()
        compare.value?.set(base, recon)

        info.value = {
            src: `${gray.cols} × ${gray.rows}`,
            pad: `${sp.cols} × ${sp.rows}`,
            dft: `${(t1 - t0).toFixed(1)} ms`,
            inv: `${(t3 - t2).toFixed(1)} ms`,
            err: mm.maxVal.toFixed(0),
        }
        say(`重建完成 · 最大误差 ${mm.maxVal.toFixed(0)}（0 表示完全还原）`)
    } catch (e) {
        say('✗ ' + ((e as Error)?.message ?? String(e)))
    } finally {
        gray?.delete()
        busy.value = false
    }
}

onBeforeUnmount(() => {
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
                    <button @click="openSample('/img/pills.jpg')">药片</button>
                    <button @click="openSample('/img/zidane.jpg')">人像</button>
                </div>
                <div class="group">
                    <button :disabled="busy || !hasImage" @click="analyse">重新计算</button>
                </div>
            </div>

            <div class="panes">
                <CompareView ref="compare" />
                <CanvasViewer ref="specView" />
            </div>
        </section>

        <section class="bar">
            <div class="barBlock">
                <h3>频谱</h3>
                <p class="hint">右图是对数幅值谱，中心是低频（直流），四周是高频。拖动左图的竖线可以对比原图与重建结果。</p>
            </div>

            <div class="barBlock stats">
                <h3>数据</h3>
                <dl class="rows">
                    <div><dt>原图</dt><dd>{{ info.src }}</dd></div>
                    <div><dt>频谱（补齐后）</dt><dd>{{ info.pad }}</dd></div>
                    <div><dt>正变换</dt><dd>{{ info.dft }}</dd></div>
                    <div><dt>重建</dt><dd>{{ info.inv }}</dd></div>
                    <div><dt>最大误差</dt><dd>{{ info.err }}</dd></div>
                </dl>
            </div>

            <div class="barBlock state">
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
    background: rgba(0, 113, 227, 0.1);
}

.group .file:hover:not(:disabled) {
    background: rgba(0, 113, 227, 0.16);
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
    display: flex;
    align-items: flex-start;
    gap: 32px;
    flex: none;
    padding: 14px 20px;
    background: var(--panel);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
}

.barBlock {
    min-width: 0;
}

.barBlock.stats {
    flex: 1;
}

.barBlock h3 {
    margin: 0 0 6px;
    font-size: 11px;
    font-weight: 500;
    color: var(--dim);
}

.hint {
    margin: 0;
    max-width: 340px;
    font-size: 12px;
    line-height: 1.6;
    color: var(--dim);
}

.rows {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 24px;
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

.state {
    margin-left: auto;
    align-self: center;
}

.status {
    font-size: 12px;
    color: var(--dim);
}

.status.err {
    color: var(--danger);
}

@media (max-width: 1100px) {
    .panes {
        grid-template-columns: 1fr;
    }
    .bar {
        flex-direction: column;
        gap: 12px;
    }
    .state {
        margin-left: 0;
        align-self: flex-start;
    }
}
</style>
