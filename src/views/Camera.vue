<script setup lang="ts">
import { computed, ref, toRef } from 'vue'
import { computeMetrics, mmPerPixel } from '../vision/camera'
import { camera } from '../stores/camera'
import Icon from '../components/Icon.vue'
import NumField from '../components/NumField.vue'
import Formula from '../components/Formula.vue'
import CameraModel from '../components/CameraModel.vue'
import OpticsProfile from '../components/OpticsProfile.vue'

const SENSOR_FIELDS = [
    { key: 'sensorWidth', label: '传感器宽', sym: 'w', unit: 'mm', step: 0.1 },
    { key: 'sensorHeight', label: '传感器高', sym: 'h', unit: 'mm', step: 0.1 },
    { key: 'hPixels', label: '横向像素', sym: 'W', unit: 'px', step: 64 },
    { key: 'vPixels', label: '纵向像素', sym: 'H', unit: 'px', step: 64 },
] as const

const OPTICAL_FIELDS = [
    { key: 'focalLength', label: '焦距', sym: 'f', unit: 'mm', step: 1 },
    { key: 'fNumber', label: '光圈', sym: 'N', unit: 'f/', step: 0.1 },
    { key: 'coc', label: '弥散圆', sym: 'δ', unit: 'mm', step: 0.001 },
] as const

// 只用于「是否填完整」的检查
const ALL_FIELDS = [...SENSOR_FIELDS, ...OPTICAL_FIELDS]

// 符号表：和左栏标签上的小斜体一一对应
const SYMBOLS = [
    { tex: String.raw`f`, what: '焦距', unit: 'mm' },
    { tex: String.raw`N`, what: '光圈数（F 值）', unit: '—' },
    { tex: String.raw`\delta`, what: '弥散圆直径', unit: 'mm' },
    { tex: String.raw`u`, what: '工作距离', unit: 'mm' },
    { tex: String.raw`v`, what: '像距', unit: 'mm' },
    { tex: String.raw`\Delta x,\ \Delta y`, what: '像元尺寸', unit: 'µm' },
    { tex: String.raw`w \times h`, what: '传感器尺寸', unit: 'mm' },
    { tex: String.raw`\theta`, what: '视场角（水平 / 垂直）', unit: '°' },
    { tex: String.raw`m`, what: '放大倍率', unit: '—' },
    { tex: String.raw`H`, what: '超焦距', unit: 'mm' },
]

// 公式：每条都标「用在哪」，避免变成无意义的公式墙
const FORMULAS = [
    {
        cap: '像距',
        tex: String.raw`v=\dfrac{f\,u}{u-f}`,
    },
    {
        cap: '放大倍率',
        tex: String.raw`m=\dfrac{f}{u-f}=\dfrac{v}{u}`,
    },
    {
        cap: '每像素',
        tex: String.raw`\dfrac{\text{mm}}{\text{px}}=\dfrac{\Delta x}{m}=\Delta x\cdot\dfrac{u-f}{f}`,
    },
    {
        cap: '视角',
        tex: String.raw`\theta=2\arctan\dfrac{w}{2f}`,
    },
    {
        cap: '超焦距',
        tex: String.raw`H=\dfrac{f^{2}}{N\delta}+f`,
    },
    {
        cap: '景深',
        tex: String.raw`D_{\text{near}}=\dfrac{u(H-f)}{H+u-2f},\quad D_{\text{far}}=\dfrac{u(H-f)}{H-u}`,
    },
]

const PRESETS = [
    { name: '1/2.5"', w: 5.6, h: 3.1, hp: 1280, vp: 1024 },
    { name: '1/1.8"', w: 7.2, h: 5.4, hp: 1920, vp: 1440 },
    { name: '1"', w: 12.8, h: 9.6, hp: 2592, vp: 1944 },
    { name: 'APS-C', w: 23.6, h: 15.6, hp: 6000, vp: 4000 },
    { name: '全画幅', w: 36, h: 24, hp: 6000, vp: 4000 },
]

const spec = camera.spec

// 3D 视图的两个模式开关（状态由子组件回传，用于按钮高亮）
const viewer = ref<InstanceType<typeof CameraModel> | null>(null)
const profile = ref(false) // true = 2D 剖面
const xray = ref(false)
const exploded = ref(false)

/* 拆解时模型内部会关掉光路，这里同步一下按钮状态 */
function explode() {
    viewer.value?.toggleExplode()
    if (exploded.value) rays.value = false
}

const rays = ref(true)
const distance = toRef(camera, 'distance')

// 任何一项填成空或 0，公式就会产出 NaN——先挡在门外，界面显示「—」
const ready = computed(
    () =>
        ALL_FIELDS.every((f) => {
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
            <h3><Icon name="settings" :size="13" />相机参数</h3>

            <p class="group">传感器</p>
            <label v-for="f in SENSOR_FIELDS" :key="f.key" class="field">
                <span class="label">{{ f.label }}<i class="sym">{{ f.sym }}</i></span>
                <span class="ctrl">
                    <NumField v-model="spec[f.key]" :min="0" :step="f.step" />
                    <em>{{ f.unit }}</em>
                </span>
            </label>

            <p class="group">光学与拍摄条件</p>
            <label v-for="f in OPTICAL_FIELDS" :key="f.key" class="field">
                <span class="label">{{ f.label }}<i class="sym">{{ f.sym }}</i></span>
                <span class="ctrl">
                    <NumField v-model="spec[f.key]" :min="0" :step="f.step" />
                    <em>{{ f.unit }}</em>
                </span>
            </label>

            <label class="field">
                <span class="label">工作距离<i class="sym">u</i></span>
                <span class="ctrl">
                    <NumField v-model="distance" :min="1" :step="10" />
                    <em>mm</em>
                </span>
            </label>

            <p class="hint">弥散圆缺省取 2×像元 = {{ num(autoCoc, 4) }} mm</p>

            <p class="group">常见传感器</p>
            <div class="presets">
                <button v-for="(p, i) in PRESETS" :key="p.name" @click="applyPreset(i)">
                    {{ p.name }}
                </button>
            </div>
        </aside>

        <main class="results">
            <section class="hero">
                <div class="heroMain">
                    <span class="heroLabel">每像素对应</span>
                    <b class="heroValue">
                        {{ scale === null ? '—' : num(scale, 4) }}
                        <span>mm/px</span>
                    </b>
                </div>
                <p v-if="scale !== null" class="heroNote">
                    100 px ≈ {{ num(scale * 100, 2) }} mm
                </p>
                <p v-else class="heroNote">参数填完整后显示</p>
            </section>

            <section class="card diagramCard">
                <div class="cardHead">
                    <h4>视场与成像</h4>
                    <div class="headTools">
                        <div v-if="!profile" class="modes">
                            <button :class="{ on: xray }" @click="viewer?.toggleShell()">透视</button>
                            <button :class="{ on: exploded }" @click="explode()">拆解</button>
                            <button :class="{ on: rays }" @click="(rays = !rays), viewer?.toggleRays()">光路</button>
                        </div>
                        <div class="segmented">
                            <button :class="{ on: !profile }" @click="profile = false">立体</button>
                            <button :class="{ on: profile }" @click="profile = true">剖面</button>
                        </div>
                    </div>
                </div>
                <OpticsProfile
                    v-if="profile"
                    :distance="distance"
                    :near="m?.near ?? 0"
                    :far="m?.far ?? 0"
                    :focal="spec.focalLength"
                    :aperture="spec.fNumber"
                />
                <CameraModel
                    v-else
                    ref="viewer"
                    :focal="spec.focalLength"
                    :aperture="spec.fNumber"
                    :distance="distance"
                    :near="m?.near ?? 0"
                    :far="m?.far ?? 0"
                    @toggle="(x, e) => ((xray = x), (exploded = e))"
                />

                <div class="legend">
                    <span><i>视场宽</i> <b>{{ num(pick(scale ?? undefined, spec.hPixels), 1) }}</b> mm</span>
                    <span><i>视场高</i> <b>{{ num(pick(scale ?? undefined, spec.vPixels), 1) }}</b> mm</span>
                    <span><i>横向视角</i> <b>{{ num(m?.fovX, 1) }}</b>°</span>
                    <span><i>纵向视角</i> <b>{{ num(m?.fovY, 1) }}</b>°</span>
                    <span><i>景深</i> <b>{{ inf(m?.dof, 1) }}</b> mm</span>
                    <span><i>超焦距</i> <b>{{ num(m?.hyperfocal, 0) }}</b> mm</span>
                </div>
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

            <section class="card notes">
                <h4>符号与公式</h4>

                <div class="symTable">
                    <div v-for="s in SYMBOLS" :key="s.tex" class="symRow">
                        <Formula :tex="s.tex" class="symTex" />
                        <span class="what">{{ s.what }}</span>
                        <em class="unit">{{ s.unit }}</em>
                    </div>
                </div>

                <div v-for="x in FORMULAS" :key="x.cap" class="fRow">
                    <span class="cap">{{ x.cap }}</span>
                    <Formula :tex="x.tex" />
                </div>
            </section>
        </main>
    </div>
</template>

<style scoped>
.page {
    display: grid;
    grid-template-columns: 320px 1fr;
    /* 关键：行高必须有上限，否则 .results 的 overflow 永远不会生效 */
    grid-template-rows: minmax(0, 1fr);
    gap: var(--gap);
    padding: var(--gap);
    height: 100%;
}

.panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: var(--pad-card);
    overflow-y: auto;
    background: var(--panel);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
}

h3 {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 500;
    color: var(--dim);
}

/* 标题右侧的横线：文字后一直拉到右边 */
h3::after {
    content: '';
    flex: 1;
    height: 1px;
    margin-left: 4px;
    background: var(--border);
}

h3:not(:first-child) {
    margin-top: 16px;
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

/* 参数名后面那个斜体符号：f / N / u … */
.label .sym {
    margin-left: 4px;
    font-style: italic;
    font-size: 11px;
    color: var(--dim);
}

.ctrl {
    display: flex;
    align-items: center;
    gap: 6px;
}

/* NumField 自带边框，只在这里定宽度和对齐 */
.ctrl :deep(.numf) {
    width: 92px;
    height: 32px;
}

.ctrl :deep(.numf input) {
    text-align: right;
    font-size: 13px;
    padding-right: 22px;
}

.ctrl em {
    min-width: 20px;
    font-size: 12px;
    font-style: normal;
    color: var(--dim);
}

/* 左栏弥散圆的那句说明 */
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
    height: 28px;
    padding: 0 10px;
    font-size: 12px;
}

.results {
    display: flex;
    flex-direction: column;
    gap: var(--gap);
    min-height: 0;
    overflow-y: auto;
    /* 默认滚动条会占掉右边缘，这里留出一条与卡片同宽的呼吸带 */
    padding-right: 16px;
}

.hero,
.card {
    padding: var(--pad-card);
    background: var(--panel);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
}

.hero {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    padding: 14px var(--pad-card);
}

.heroMain {
    display: flex;
    align-items: baseline;
    gap: 10px;
    min-width: 0;
}

.heroLabel {
    margin: 0;
    font-size: 12px;
    color: var(--dim);
}

.heroValue {
    margin: 0;
    font-size: 30px;
    font-weight: 600;
    letter-spacing: -0.02em;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
}

.heroValue span {
    font-size: 13px;
    font-weight: 400;
    color: var(--dim);
}

.heroNote {
    margin: 0;
    font-size: 12px;
    color: var(--dim);
    white-space: nowrap;
}

.cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
    gap: var(--gap);
}

/* 左栏分组标题 */
.group {
    margin: 2px 0 -2px;
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.04em;
    color: var(--dim);
}

/* 3D 卡片：铺满右栏并占据首屏，结果卡推到滚动区 */
.diagramCard {
    position: relative;
    flex: none;
    min-height: calc(100vh - 180px);
    display: flex;
    flex-direction: column;
}

/* 立体模式下的附加开关：各自的独立小按钮（不放进分段轨道） */
.modes {
    display: inline-flex;
    gap: 4px;
}

.modes button {
    height: 26px;
    padding: 0 11px;
    border: 1px solid transparent;
    border-radius: 999px;
    background: #f5f5f7;
    color: var(--dim);
    font-size: 12px;
    box-shadow: none;
    transition: background var(--t) var(--ease), color var(--t) var(--ease),
        border-color var(--t) var(--ease);
}

.modes button:hover:not(:disabled) {
    color: var(--text);
    box-shadow: none;
    border-color: var(--border);
}

.modes button.on {
    background: rgb(var(--accent-rgb) / 0.1);
    border-color: rgb(var(--accent-rgb) / 0.3);
    color: var(--accent);
    box-shadow: none;
}

.diagramCard :deep(.model) {
    margin: auto 0;
}

/* 结果条：改参数后不用滚下去也能确认关键值 */
.legend b {
    font-weight: 600;
    color: var(--text);
    font-variant-numeric: tabular-nums;
}

/* 符号与公式：常显（在滚动区下方，收起反而多一次点击） */
.notes {
    padding: var(--pad-card);
}

/* 符号表：三列，符号用 KaTeX 排成数学体 */
.symTable {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 2px 18px;
    margin: 4px 0 14px;
}

.symRow {
    display: flex;
    align-items: baseline;
    gap: 8px;
    padding: 5px 0;
    font-size: 14px;
}

/* 符号的字号与公式区一致，避免同一块里两种大小 */
.symRow .symTex {
    flex: none;
    min-width: 40px;
    font-size: 18px;
    color: var(--text);
}

.symRow .what {
    color: var(--text);
}

.symRow .unit {
    margin-left: auto;
    font-style: normal;
    font-size: 12px;
    color: var(--dim);
}

/* 公式行：左标签 + 右公式 */
.fRow {
    display: grid;
    grid-template-columns: 72px 1fr;
    gap: 2px 12px;
    align-items: center;
    padding: 12px 0;
    border-top: 1px solid var(--border);
}

.fRow .cap {
    font-size: 14px;
    color: var(--dim);
}

/* KaTeX 的尺寸是相对父级 font-size 的 1.02em，这里调大父级即可 */
.fRow :deep(.tex) {
    font-size: 18px;
}

h4 {
    margin: 0 0 8px;
    font-size: 12px;
    font-weight: 500;
    color: var(--dim);
}

/* 示意图卡片：标题 + 右侧视图切换 */
/* 视图切换：分段控件（灰底 + 白色滑块），放在卡片右上角 */
.headTools {
    margin-left: auto;
    display: flex;
    align-items: center;
    gap: 10px;
}
.segmented {
    display: flex;
    padding: 2px;
    border-radius: 999px;
    background: #f0f0f2;
}
.segmented button {
    height: 26px;
    padding: 0 14px;
    border: none;
    border-radius: 999px;
    background: transparent;
    color: var(--dim);
    font-size: 12.5px;
    font-weight: 500;
    cursor: pointer;
    transition: background var(--t) var(--ease), color var(--t) var(--ease), box-shadow var(--t) var(--ease);
}
.segmented button:hover:not(.on) {
    color: var(--text);
}
.segmented button.on {
    background: #fff;
    color: var(--text);
    box-shadow: 0 1px 3px rgb(0 0 0 / 0.12);
}
.cardHead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 10px;
}

.cardHead h4 {
    margin: 0;
}

.segs {
    display: inline-flex;
    padding: 2px;
    border-radius: 8px;
    background: #f1f1f3;
}

.segs button {
    height: 24px;
    padding: 0 10px;
    border: none;
    border-radius: 6px;
    background: transparent;
    box-shadow: none;
    font-size: 12px;
    color: var(--dim);
    transition: background var(--t) var(--ease), color var(--t) var(--ease);
}

.segs button:hover:not(.on) {
    border-color: transparent;
    background: transparent;
    color: var(--text);
    box-shadow: none;
    transform: none;
}

.segs button.on {
    background: #fff;
    color: var(--text);
    box-shadow: 0 1px 2px rgb(0 0 0 / 0.08);
}

/* 3D 模型下方的参数速览：图上只标"位置类"，尺寸类放这里 */
.legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin-top: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--border);
    font-size: 12px;
    color: var(--text);
    font-variant-numeric: tabular-nums;
}

.legend i {
    font-style: normal;
    color: var(--dim);
    margin-right: 4px;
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

/* ---- 手机：参数在上、结果在下 ---- */
@media (max-width: 900px) {
    .page {
        grid-template-columns: 1fr;
        grid-template-rows: auto;
        height: auto;
    }

    .panel {
        overflow: visible;
    }

    .diagramCard {
        min-height: 0;
    }
}

/* ---- 手机：KPI 卡与卡片头部不挤成单字 ---- */
@media (max-width: 900px) {
    .hero {
        flex-wrap: wrap;
        gap: 6px 12px;
    }

    .heroLabel {
        white-space: nowrap;
    }

    .heroMain {
        flex-wrap: wrap;
        gap: 4px;
    }

    .cardHead {
        flex-wrap: wrap;
        gap: 8px;
    }

    .headTools {
        flex-wrap: wrap;
        gap: 6px;
    }

    .headTools button,
    .segmented,
    .modes {
        white-space: nowrap;
    }
}

/* ---- 手机：符号表从 3 列收缩，避免中文被挤成竖排 ---- */
@media (max-width: 900px) {
    .symTable {
        grid-template-columns: repeat(2, 1fr);
        gap: 2px 14px;
    }
}

@media (max-width: 640px) {
    .symTable {
        grid-template-columns: 1fr;
    }

    .symRow .what {
        white-space: nowrap;
    }
}
</style>