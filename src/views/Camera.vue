<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import { computeMetrics, mmPerPixel, type CameraSpec } from '../vision/camera'

const FIELDS = [
    { key: 'sensorWidth', label: '传感器宽', unit: 'mm', step: 0.1 },
    { key: 'sensorHeight', label: '传感器高', unit: 'mm', step: 0.1 },
    { key: 'hPixels', label: '横向像素', unit: 'px', step: 64 },
    { key: 'vPixels', label: '纵向像素', unit: 'px', step: 64 },
    { key: 'focalLength', label: '焦距', unit: 'mm', step: 1 },
    { key: 'fNumber', label: '光圈', unit: 'f/', step: 0.1 },
    { key: 'coc', label: '弥散圆', unit: 'mm', step: 0.001 },
] as const

const PRESETS = [
    { name: '1/2.5"', w: 5.6, h: 3.1, hp: 1280, vp: 1024 },
    { name: '1/1.8"', w: 7.2, h: 5.3, hp: 1920, vp: 1440 },
    { name: '1"', w: 12.8, h: 9.6, hp: 2592, vp: 1944 },
    { name: 'APS-C', w: 23.6, h: 15.6, hp: 6000, vp: 4000 },
    { name: '全画幅', w: 36, h: 24, hp: 6000, vp: 4000 },
]

const spec = reactive<CameraSpec>({
    sensorWidth: 7.2,
    sensorHeight: 5.3,
    hPixels: 1920,
    vPixels: 1440,
    focalLength: 18,
    fNumber: 2.8,
    coc: 0.0075,
})

const distance = ref(1000)

// 任何一项填成空或 0，公式就会产出 NaN——先挡在门外，界面显示「—」
const ready = computed(
    () =>
        FIELDS.every((f) => {
            const v = spec[f.key]
            return typeof v === 'number' && Number.isFinite(v) && v > 0
        }) &&
        Number.isFinite(distance.value) &&
        distance.value > 0,
)

const m = computed(() => (ready.value ? computeMetrics(spec, distance.value) : null))
const scale = computed(() => (ready.value ? mmPerPixel(spec, distance.value) : null))
const autoCoc = computed(() => (spec.sensorWidth / spec.hPixels) * 2)

function num(v: number | undefined, digits = 2, suffix = '') {
    if (v === undefined || !Number.isFinite(v)) return '—'
    return v.toFixed(digits) + suffix
}

// 景深远点在工作距离超过超焦距时是 Infinity，单独放行
function inf(v: number | undefined, digits = 2) {
    if (v === undefined) return '—'
    if (!Number.isFinite(v)) return '∞'
    return v.toFixed(digits)
}

// 先乘系数再格式化：undefined 直接透传，避免 undefined * 1000 变成 NaN
function pick(v: number | undefined, k = 1) {
    return v === undefined ? undefined : v * k
}

function applyPreset(i: number) {
    const p = PRESETS[i]
    spec.sensorWidth = p.w
    spec.sensorHeight = p.h
    spec.hPixels = p.hp
    spec.vPixels = p.vp
    spec.coc = Number(((p.w / p.hp) * 2).toFixed(4))
}
</script>

<template>
    <div class="page">
        <aside class="panel">
            <h3>相机参数</h3>

            <label v-for="f in FIELDS" :key="f.key" class="field">
                <span class="label">{{ f.label }}</span>
                <span class="ctrl">
                    <input v-model.number="spec[f.key]" type="number" min="0" :step="f.step" />
                    <em>{{ f.unit }}</em>
                </span>
            </label>

            <label class="field">
                <span class="label">工作距离</span>
                <span class="ctrl">
                    <input v-model.number="distance" type="number" min="1" step="10" />
                    <em>mm</em>
                </span>
            </label>

            <p class="hint">弥散圆缺省取 2×像元 = {{ num(autoCoc, 4) }} mm</p>

            <h3>常见传感器</h3>
            <div class="presets">
                <button v-for="(p, i) in PRESETS" :key="p.name" @click="applyPreset(i)">
                    {{ p.name }}
                </button>
            </div>
        </aside>

        <main class="results">
            <section class="hero">
                <p class="heroLabel">每像素对应</p>
                <p class="heroValue">
                    {{ scale === null ? '—' : num(scale, 4) }}
                    <span>mm/px</span>
                </p>
                <p v-if="scale !== null" class="heroNote">
                    宽 100 px ≈ {{ num(scale * 100, 2) }} mm · 高 100 px ≈ {{ num(scale * 100, 2) }} mm
                </p>
                <p v-else class="heroNote">参数填完整后显示</p>
            </section>

            <div class="cards">
                <section class="card">
                    <h4>传感器</h4>
                    <div class="row">
                        <span>横向像元</span><b>{{ num(pick(m?.pixelSizeX, 1000), 2, ' µm') }}</b>
                    </div>
                    <div class="row">
                        <span>纵向像元</span><b>{{ num(pick(m?.pixelSizeY, 1000), 2, ' µm') }}</b>
                    </div>
                    <div class="row">
                        <span>像素密度</span><b>{{ num(m?.ppi, 0, ' ppi') }}</b>
                    </div>
                </section>

                <section class="card">
                    <h4>光学</h4>
                    <div class="row">
                        <span>横向视角</span><b>{{ num(m?.fovX, 2, '°') }}</b>
                    </div>
                    <div class="row">
                        <span>纵向视角</span><b>{{ num(m?.fovY, 2, '°') }}</b>
                    </div>
                    <div class="row">
                        <span>放大倍率</span><b>{{ num(m?.magnification, 4, '×') }}</b>
                    </div>
                    <div class="row">
                        <span>视场宽</span><b>{{ num(pick(scale ?? undefined, spec.hPixels), 1, ' mm') }}</b>
                    </div>
                </section>

                <section class="card">
                    <h4>景深</h4>
                    <div class="row">
                        <span>超焦距</span><b>{{ num(m?.hyperfocal, 1, ' mm') }}</b>
                    </div>
                    <div class="row">
                        <span>近点</span><b>{{ inf(m?.near, 1) }} mm</b>
                    </div>
                    <div class="row">
                        <span>远点</span><b>{{ inf(m?.far, 1) }} mm</b>
                    </div>
                    <div class="row">
                        <span>总深</span><b>{{ inf(m?.dof, 1) }} mm</b>
                    </div>
                </section>
            </div>
        </main>
    </div>
</template>

<style scoped>
.page {
    display: grid;
    grid-template-columns: 320px 1fr;
    gap: 16px;
    padding: 16px;
    height: 100%;
}

.panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 20px;
    overflow-y: auto;
    background: var(--panel);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
}

h3 {
    margin: 0;
    font-size: 12px;
    font-weight: 500;
    color: var(--dim);
}

h3:not(:first-child) {
    margin-top: 10px;
}

.field {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
}

.label {
    font-size: 13px;
}

.ctrl {
    display: flex;
    align-items: center;
    gap: 6px;
}

.ctrl input {
    width: 92px;
    text-align: right;
    font-variant-numeric: tabular-nums;
}

.ctrl em {
    min-width: 20px;
    font-size: 12px;
    font-style: normal;
    color: var(--dim);
}

.hint {
    margin: 0;
    font-size: 12px;
    color: var(--dim);
}

.presets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
}

.presets button {
    height: 26px;
    padding: 0 10px;
    font-size: 12px;
}

.results {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-height: 0;
    overflow-y: auto;
}

.hero,
.card {
    padding: 20px;
    background: var(--panel);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
}

.hero {
    padding: 24px;
}

.heroLabel {
    margin: 0;
    font-size: 12px;
    color: var(--dim);
}

.heroValue {
    margin: 4px 0 0;
    font-size: 40px;
    font-weight: 600;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
}

.heroValue span {
    font-size: 14px;
    font-weight: 400;
    color: var(--dim);
}

.heroNote {
    margin: 8px 0 0;
    font-size: 13px;
    color: var(--dim);
}

.cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: 16px;
}

h4 {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 500;
    color: var(--dim);
}

.row {
    display: flex;
    justify-content: space-between;
    padding: 6px 0;
    font-size: 13px;
    border-bottom: 1px solid var(--border);
}

.row:last-child {
    border-bottom: none;
}

.row span {
    color: var(--dim);
}

.row b {
    font-weight: 500;
    font-variant-numeric: tabular-nums;
}
</style>