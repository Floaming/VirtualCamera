<script setup lang="ts">
import { computed } from 'vue'

/**
 * 2D 光学剖面，按教科书/视频的画法：
 * 左：物方（后景深 ΔL2 / 前景深 ΔL1 + 景深总括号）
 * 中：镜头 + 光阑 + 相机轮廓
 * 右：像方（焦深、前焦深/后焦深）
 * 底部：物距 / 像距 / 对焦距离
 * 所有几何随参数实时重算，数值来自 measure.ts 的真实公式。
 */
const props = defineProps<{
    distance: number
    near: number
    far: number
    focal: number
    aperture: number
}>()

const W = 1000
const H = 700
const AXIS = 380
const X_OBJ = 200
const X_LENS = 640
const X_AP = 700
const X_SENS = 930

// 景深括号宽度：真值 (far-near)/u 映射到 40–220px
const dofHalf = computed(() => {
    const d = props.far - props.near
    if (!(d > 0) || !(props.distance > 0)) return 40
    const ratio = Math.min(d / props.distance, 0.6)
    return 30 + ratio * 300
})
const xFar = computed(() => X_OBJ - dofHalf.value)
const xNear = computed(() => X_OBJ + dofHalf.value)

// 光阑开口：与 f/N 成反比（视觉压缩）
const apR = computed(() => Math.min(120, 110 * Math.pow(2.8 / Math.max(props.aperture, 1), 0.6)))

// 焦深边界处光锥的半高（真值很小，乘以 3 便于阅读）
const deltaHalf = computed(() => {
    const r = (apR.value * 14) / (X_SENS - X_AP)
    return r
})

// 像距 v（薄透镜公式），再把焦距 f 换算成像素，用来标焦点 F
const imageDist = computed(() => {
    const f = props.focal
    const u = props.distance
    if (!(u > f) || !(f > 0)) return 0
    return (f * u) / (u - f)
})
const X_F = computed(() => {
    const v = imageDist.value
    if (!(v > 0)) return X_SENS
    return X_LENS + (props.focal / v) * (X_SENS - X_LENS)
})

// 光锥必须穿过光阑开口
const cone = computed(() => {
    const r = apR.value
    return `M ${X_OBJ} ${AXIS} L ${X_AP} ${AXIS - r} L ${X_SENS} ${AXIS} L ${X_AP} ${AXIS + r} Z`
})

</script>

<template>
    <div class="wrap">
        <svg :viewBox="`0 0 ${W} ${H}`" class="optics" role="img" aria-label="光学剖面示意">
            <!-- 光轴 -->
            <line class="axis" :x1="30" :y1="AXIS" :x2="W - 30" :y2="AXIS" />

            <!-- 相机轮廓 -->
            <g class="body">
                <!-- 镜筒：前环 + 两道对焦环 -->
                <rect x="548" y="300" width="120" height="172" rx="10" />
                <line x1="562" y1="300" x2="562" y2="472" />
                <line x1="596" y1="300" x2="596" y2="472" />
                <line x1="628" y1="300" x2="628" y2="472" />
                <!-- 卡口环 -->
                <rect x="668" y="316" width="14" height="140" rx="3" />
                <!-- 机身：斜肩 + 五棱镜 + 后背斜削 + 手柄圆角 -->
                <path
                    d="M 668 268 L 722 268 L 750 212 L 812 212 L 840 268 L 930 268
                       L 962 292 L 962 470 L 938 486 L 938 500 L 716 500
                       L 700 518 Q 686 526 674 516 L 668 498 Z"
                />
                <!-- 五棱镜窗 -->
                <rect x="744" y="224" width="62" height="24" rx="3" />

            </g>

            <!-- 光锥 -->
            <path class="beam" :d="cone" />

            <!-- 镜头 -->
            <path class="lens" :d="`M ${X_LENS - 8} ${AXIS - 78} Q ${X_LENS + 30} ${AXIS} ${X_LENS - 8} ${AXIS + 78} Q ${X_LENS - 46} ${AXIS} ${X_LENS - 8} ${AXIS - 78} Z`" />

            <!-- 光阑 -->
            <g class="stop">
                <rect :x="X_AP - 13" :y="AXIS - apR - 9" width="26" height="9" rx="2" />
                <rect :x="X_AP - 13" :y="AXIS + apR" width="26" height="9" rx="2" />
                <text :x="X_AP + 24" :y="AXIS - apR - 12">光圈</text>
            </g>

            <!-- 传感器 -->
            <line class="sensor" :x1="X_SENS" :y1="AXIS - 62" :x2="X_SENS" :y2="AXIS + 62" />

            <!-- 焦点 F 与焦距 f：v 略大于 f，这条尺寸正好显出"对焦行程" -->
            <circle class="pt" :cx="X_F" :cy="AXIS" r="4" />
            <text :x="X_F - 6" :y="AXIS - 10">F</text>
            <g class="dim">
                <line :x1="X_LENS" :y1="AXIS + 76" :x2="X_F" :y2="AXIS + 76" />
                <line :x1="X_LENS" :y1="AXIS + 68" :x2="X_LENS" :y2="AXIS + 84" />
                <line :x1="X_F" :y1="AXIS + 68" :x2="X_F" :y2="AXIS + 84" />
                <text :x="(X_LENS + X_F) / 2" :y="AXIS + 100" text-anchor="middle">焦距 f</text>
            </g>

            <!-- 物点 -->
            <circle class="pt" :cx="X_OBJ" :cy="AXIS" r="7" />

            <!-- 景深总括号：箭头尖端落在尺寸界线上，箭身朝内（长 9，半宽 2.2 ≈ 27°） -->
            <g class="dof">
                <line :x1="xFar" :y1="140" :x2="xFar" :y2="112" />
                <line :x1="xNear" :y1="140" :x2="xNear" :y2="112" />
                <line :x1="xFar" :y1="124" :x2="xNear" :y2="124" />
                <path :d="`M ${xFar} 124 L ${xFar + 9} 121.8 L ${xFar + 9} 126.2 Z`" class="head" />
                <path :d="`M ${xNear} 124 L ${xNear - 9} 121.8 L ${xNear - 9} 126.2 Z`" class="head" />
                <text :x="(xFar + xNear) / 2" y="104" text-anchor="middle" class="big">景深</text>
                <line class="dash" :x1="xFar" :y1="140" :x2="xFar" :y2="486" />
                <line class="dash" :x1="X_OBJ" :y1="140" :x2="X_OBJ" :y2="486" />
                <line class="dash" :x1="xNear" :y1="140" :x2="xNear" :y2="486" />
            </g>

            <!-- 后景深 / 前景深：链式尺寸，每段两端箭头尖端都落在界线上 -->
            <g class="dof">
                <line :x1="xFar" :y1="470" :x2="X_OBJ" :y2="470" />
                <path :d="`M ${xFar} 470 L ${xFar + 9} 467.8 L ${xFar + 9} 472.2 Z`" class="head" />
                <path :d="`M ${X_OBJ} 470 L ${X_OBJ - 9} 467.8 L ${X_OBJ - 9} 472.2 Z`" class="head" />
                <text :x="(xFar + X_OBJ) / 2" y="462" text-anchor="middle">后景深</text>

                <line :x1="X_OBJ" :y1="470" :x2="xNear" :y2="470" />
                <path :d="`M ${X_OBJ} 470 L ${X_OBJ + 9} 467.8 L ${X_OBJ + 9} 472.2 Z`" class="head" />
                <path :d="`M ${xNear} 470 L ${xNear - 9} 467.8 L ${xNear - 9} 472.2 Z`" class="head" />
                <text :x="(X_OBJ + xNear) / 2" y="462" text-anchor="middle">前景深</text>
            </g>

            <!-- 焦深：同为尖端落在界线上的双向箭头 -->
            <g class="dof">
                <line :x1="X_SENS - 14" :y1="140" :x2="X_SENS - 14" :y2="112" />
                <line :x1="X_SENS + 14" :y1="140" :x2="X_SENS + 14" :y2="112" />
                <line :x1="X_SENS - 14" :y1="124" :x2="X_SENS + 14" :y2="124" />
                <path :d="`M ${X_SENS - 14} 124 L ${X_SENS - 5} 121.8 L ${X_SENS - 5} 126.2 Z`" class="head" />
                <path :d="`M ${X_SENS + 14} 124 L ${X_SENS + 5} 121.8 L ${X_SENS + 5} 126.2 Z`" class="head" />
                <text :x="X_SENS" y="104" text-anchor="middle" class="big">焦深</text>
                <line class="dash" :x1="X_SENS - 14" :y1="140" :x2="X_SENS - 14" :y2="AXIS + 40" />
                <line class="dash" :x1="X_SENS + 14" :y1="140" :x2="X_SENS + 14" :y2="AXIS + 40" />
                <!-- 前/后焦深：竖排，紧贴传感器两侧 -->
                <text class="vert" :x="X_SENS - 34" :y="AXIS + 52">前焦深</text>
                <text class="vert" :x="X_SENS + 46" :y="AXIS + 52">后焦深</text>
                <!-- δ：光锥与焦深边界交点处的锥高，引线带进焦深带中间
                     （尺寸只有 ~10px，按制图惯例小尺寸不画箭头，只画界线 + 尺寸线） -->
                <line :x1="X_SENS - 14" :y1="AXIS - deltaHalf" :x2="X_SENS + 16" :y2="AXIS - deltaHalf" />
                <line :x1="X_SENS - 14" :y1="AXIS + deltaHalf" :x2="X_SENS + 16" :y2="AXIS + deltaHalf" />
                <line :x1="X_SENS + 10" :y1="AXIS - deltaHalf" :x2="X_SENS + 10" :y2="AXIS + deltaHalf" />
                <line :x1="X_SENS + 10" :y1="AXIS" :x2="X_SENS + 22" :y2="AXIS" /><text :x="X_SENS + 26" :y="AXIS + 4">δ</text>
            </g>

            <!-- 底部尺寸 -->
            <g class="dim">
                <line :x1="X_OBJ" :y1="588" :x2="X_LENS" :y2="588" />
                <line :x1="X_OBJ" :y1="580" :x2="X_OBJ" :y2="596" />
                <line :x1="X_LENS" :y1="580" :x2="X_LENS" :y2="596" />
                <text :x="(X_OBJ + X_LENS) / 2" :y="612" text-anchor="middle" class="big dimT">物距 u</text>

                <line :x1="X_LENS" :y1="588" :x2="X_SENS" :y2="588" />
                <line :x1="X_SENS" :y1="580" :x2="X_SENS" :y2="596" />
                <text :x="(X_LENS + X_SENS) / 2" :y="612" text-anchor="middle" class="big dimT">像距 v</text>

                <line :x1="X_OBJ" :y1="650" :x2="X_SENS" :y2="650" />
                <line :x1="X_OBJ" :y1="642" :x2="X_OBJ" :y2="658" />
                <line :x1="X_SENS" :y1="642" :x2="X_SENS" :y2="658" />
                <text :x="(X_OBJ + X_SENS) / 2" :y="676" text-anchor="middle" class="big dimT">对焦距离</text>
            </g>

            <!-- 元件名 -->
            <text :x="X_OBJ" :y="AXIS - 74" text-anchor="middle">物面</text>
            <text :x="X_LENS - 4" :y="262" text-anchor="middle">镜头</text>
            <text :x="X_SENS" :y="AXIS - 82" text-anchor="middle">传感器</text>
        </svg>
    </div>
</template>

<style scoped>
.wrap {
    position: relative;
    flex: 1 1 auto;
    min-height: 0;
    overflow: hidden;
}
.optics {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
}
.axis {
    stroke: var(--border-strong);
    stroke-width: 1;
    stroke-dasharray: 5 7;
}
.body {
    fill: none;
    stroke: #bdbdc2;
    stroke-width: 1.4;
}
.beam {
    fill: rgba(43, 116, 212, 0.14);
    stroke: rgba(43, 116, 212, 0.5);
    stroke-width: 1.2;
}
.lens {
    fill: rgba(43, 116, 212, 0.16);
    stroke: rgba(43, 116, 212, 0.6);
    stroke-width: 1.2;
}
.sensor {
    stroke: #4a4a50;
    stroke-width: 6;
    stroke-linecap: round;
}
.pt {
    fill: #d98a00;
}
.stop rect {
    fill: #d98a00;
}
.dof line {
    stroke: #d98a00;
    stroke-width: 1;
}
.dof .dash {
    stroke-dasharray: 5 6;
    opacity: 0.7;
}
.head {
    fill: #d98a00;
}
.dim line {
    stroke: #b9b9bf;
    stroke-width: 1;
}
text {
    font-size: 13px;
    fill: var(--dim);
}
.dof text {
    fill: #a5640a;
    font-size: 13px;
}
.big {
    font-size: 18px;
    font-weight: 600;
}
.dof .big {
    fill: #d98a00;
}
.dimT {
    fill: #6e6e73;
}
.vert {
    writing-mode: vertical-rl;
    letter-spacing: 2px;
}
.stop text {
    fill: #a5640a;
}
</style>
