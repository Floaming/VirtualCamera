<script setup lang="ts">
import { computed } from 'vue'

const props = defineProps<{
    /** 工作距离 u（mm），镜头中心到被测物 */
    u: number
    /** 焦距 f（mm） */
    f: number
    /** 传感器宽 w（mm） */
    sensorW: number
    /** 传感器高 h（mm） */
    sensorH: number
    /** 横向视场宽（mm），物体平面上能拍到的宽度 */
    fovW: number
}>()

// 像距 v = f·u / (u − f)。u ≤ f 时不成实像
const v = computed(() => {
    const d = props.u - props.f
    return d > 0 ? (props.f * props.u) / d : NaN
})

const fmt = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '—')

// 画布几何：物体面 x=70、镜头 x=330、传感器 x=470
const OBJ_X = 70
const LENS_X = 330
const SENS_X = 470
const HALF = 60 // 物体在图上的一半高度
const IMG_HALF = (HALF * (SENS_X - LENS_X)) / (LENS_X - OBJ_X) // 像的一半高度（按比例）
const OBJ_TOP = 120 - HALF
const OBJ_BOT = 120 + HALF
const IMG_TOP = 120 - IMG_HALF
const IMG_BOT = 120 + IMG_HALF
</script>

<template>
    <div class="diagram">
        <svg viewBox="0 0 660 250" role="img" aria-label="相机成像示意图">
            <!-- 光轴 -->
            <line x1="30" y1="120" x2="520" y2="120" class="axis" />

            <!-- 物体平面 -->
            <line :x1="OBJ_X" :y1="OBJ_TOP" :x2="OBJ_X" :y2="OBJ_BOT" class="solid" />
            <text :x="OBJ_X" y="50" class="cap" text-anchor="middle">物体平面</text>

            <!-- 视场宽（物体平面上的可见范围） -->
            <line x1="52" :y1="OBJ_TOP" x2="52" :y2="OBJ_BOT" class="dim" />
            <line :x1="OBJ_X - 6" :y1="OBJ_TOP" x2="52" :y2="OBJ_TOP" class="dim" />
            <line :x1="OBJ_X - 6" :y1="OBJ_BOT" x2="52" :y2="OBJ_BOT" class="dim" />
            <text x="46" y="120" class="dimText" text-anchor="middle"
                  transform="rotate(-90 46 120)">视场宽 {{ fmt(fovW, 0) }} mm</text>

            <!-- 镜头（薄透镜符号） -->
            <line :x1="LENS_X" y1="60" :x2="LENS_X" y2="180" class="solid" />
            <path d="M326 68 L330 60 L334 68" class="solid2" />
            <path d="M326 172 L330 180 L334 172" class="solid2" />
            <text :x="LENS_X" y="50" class="cap" text-anchor="middle">镜头</text>

            <!-- 传感器 -->
            <rect :x="SENS_X - 3" :y="IMG_TOP" width="6" :height="IMG_BOT - IMG_TOP" class="sensor" />
            <text :x="SENS_X" y="50" class="cap" text-anchor="middle">传感器</text>

            <!-- 视场边缘光线：从物平面两端经镜头中心到传感器（形成倒像） -->
            <line :x1="OBJ_X" :y1="OBJ_TOP" :x2="SENS_X" :y2="IMG_BOT" class="ray" />
            <line :x1="OBJ_X" :y1="OBJ_BOT" :x2="SENS_X" :y2="IMG_TOP" class="ray" />

            <!-- 焦距 f（示意，未按比例） -->
            <line :x1="LENS_X" y1="84" x2="374" y2="84" class="dim" />
            <line :x1="LENS_X" y1="78" :x2="LENS_X" y2="90" class="dim" />
            <line x1="374" y1="78" x2="374" y2="90" class="dim" />
            <text x="380" y="88" class="dimText">f = {{ fmt(f, 0) }} mm</text>
            <circle cx="374" cy="120" r="2.2" class="focus" />
            <text x="381" y="116" class="dimText">F</text>

            <!-- 尺寸线：u / v -->
            <line :x1="OBJ_X" y1="210" :x2="LENS_X" y2="210" class="dim" />
            <line :x1="OBJ_X" :y1="204" :x2="OBJ_X" :y2="216" class="dim" />
            <line :x1="LENS_X" :y1="204" :x2="LENS_X" :y2="216" class="dim" />
            <text :x="(OBJ_X + LENS_X) / 2" y="204" class="dimText" text-anchor="middle">
                u = {{ fmt(u, 0) }} mm
            </text>

            <line :x1="LENS_X" y1="210" :x2="SENS_X" y2="210" class="dim" />
            <line :x1="SENS_X" :y1="204" :x2="SENS_X" :y2="216" class="dim" />
            <text :x="(LENS_X + SENS_X) / 2" y="230" class="dimText" text-anchor="middle">
                v = {{ fmt(v, 2) }} mm
            </text>

            <!-- 传感器尺寸标注 -->
            <line x1="486" :y1="IMG_TOP" x2="486" :y2="IMG_BOT" class="dim" />
            <line :x1="SENS_X + 3" :y1="IMG_TOP" x2="492" :y2="IMG_TOP" class="dim" />
            <line :x1="SENS_X + 3" :y1="IMG_BOT" x2="492" :y2="IMG_BOT" class="dim" />
            <text x="498" :y="(IMG_TOP + IMG_BOT) / 2 + 4" class="dimText">
                {{ fmt(sensorW, 1) }} × {{ fmt(sensorH, 1) }} mm
            </text>
        </svg>

        <p class="note">
            蓝线是视场边缘光线（穿过镜头中心），在传感器上汇成<b>倒立的像</b>。
            示意图未按比例：实际 f ≈ {{ fmt(f, 0) }} mm、u ≈ {{ fmt(u, 0) }} mm、v ≈ {{ fmt(v, 2) }} mm，
            f 与 v 几乎重合；传感器只有 {{ fmt(sensorW, 1) }} mm 宽。
        </p>
    </div>
</template>

<style scoped>
.diagram {
    display: flex;
    flex-direction: column;
    gap: 6px;
}

svg {
    width: 100%;
    max-width: 660px;
    height: auto;
}

.axis {
    stroke: #d2d2d7;
    stroke-width: 1;
    stroke-dasharray: 4 4;
}

.solid {
    stroke: #1d1d1f;
    stroke-width: 2;
}

.solid2 {
    stroke: #1d1d1f;
    stroke-width: 1.6;
    fill: none;
    stroke-linecap: round;
    stroke-linejoin: round;
}

.sensor {
    fill: #1d1d1f;
}

.ray {
    stroke: rgb(43 116 212 / 0.55);
    stroke-width: 1.4;
}

.dim {
    stroke: #b8b8bf;
    stroke-width: 1;
}

.focus {
    fill: #86868b;
}

.cap {
    fill: #6e6e73;
    font-size: 11px;
}

.dimText {
    fill: #86868b;
    font-size: 10px;
    font-variant-numeric: tabular-nums;
}

.note {
    margin: 0;
    font-size: 11px;
    line-height: 1.6;
    color: var(--dim);
}

.note b {
    font-weight: 500;
    color: var(--text);
}
</style>
