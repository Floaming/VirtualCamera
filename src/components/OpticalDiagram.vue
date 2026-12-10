<script setup lang="ts">
// 静态概念图：不接参数、不按真实比例，只回答"每个符号指哪儿"
// 左：侧视剖面（高度方向）  右：俯视剖面（宽度方向）
// 比例上只保证"方向对"：像比物小、v 比 u 短、W 比 w 大

const AXIS_Y = 150

// ---- 左：侧视 ----
const OBJ_X = 80
const LENS_X = 250
const SENSOR_X = 340
const OBJ_H = 60
const LENS_H = 40
const IMG_H = 18
const F_X = 305 // 焦点：比像面靠前一点（v > f）

const R_SIDE = 90
const A_SIDE = Math.atan2(OBJ_H, LENS_X - OBJ_X)
const SIDE_ARC = {
    x: LENS_X - R_SIDE * Math.cos(A_SIDE),
    y: AXIS_Y - R_SIDE * Math.sin(A_SIDE),
}

// ---- 右：俯视 ----
const TOP_OBJ_X = 460
const TOP_CX = 610
const TOP_SENSOR_X = 690
const TOP_W = 60
const TOP_WI = 26
const LENS_R = 34
const R_TOP = 80
const A_TOP = Math.atan2(TOP_W, TOP_CX - TOP_OBJ_X)
const TOP_ARC = {
    x: TOP_CX - R_TOP * Math.cos(A_TOP),
    y: AXIS_Y - R_TOP * Math.sin(A_TOP),
}
</script>

<template>
    <svg class="diagram" viewBox="0 0 760 300" role="img" aria-label="成像与视场示意">
        <!-- ================= 左：侧视 ================= -->
        <text class="cap" x="30" y="28">侧视 · 看高度方向</text>
        <text class="small" :x="OBJ_X" y="60" text-anchor="middle">物面</text>
        <text class="small" :x="LENS_X" y="60" text-anchor="middle">镜头</text>
        <text class="small" :x="SENSOR_X" y="60" text-anchor="middle">传感器</text>

        <line class="axis" x1="40" :y1="AXIS_Y" x2="400" :y2="AXIS_Y" />

        <line class="plane" :x1="OBJ_X" :y1="AXIS_Y - OBJ_H" :x2="OBJ_X" :y2="AXIS_Y + OBJ_H" />
        <line class="plane" :x1="SENSOR_X" :y1="AXIS_Y - IMG_H" :x2="SENSOR_X" :y2="AXIS_Y + IMG_H" />

        <path
            class="ray"
            :d="`M${OBJ_X} ${AXIS_Y - OBJ_H} L${LENS_X} ${AXIS_Y} L${SENSOR_X} ${AXIS_Y + IMG_H}`"
        />
        <path
            class="ray"
            :d="`M${OBJ_X} ${AXIS_Y + OBJ_H} L${LENS_X} ${AXIS_Y} L${SENSOR_X} ${AXIS_Y - IMG_H}`"
        />

        <!-- 镜头：侧看是一条竖线 -->
        <line class="lens" :x1="LENS_X" :y1="AXIS_Y - LENS_H" :x2="LENS_X" :y2="AXIS_Y + LENS_H" />
        <path class="head" :d="`M${LENS_X} ${AXIS_Y - LENS_H - 9} l-4 9 h8 z`" />
        <path class="head" :d="`M${LENS_X} ${AXIS_Y + LENS_H + 9} l-4 -9 h8 z`" />
        <text class="sym" :x="LENS_X" :y="AXIS_Y - LENS_H - 26" text-anchor="middle">D</text>

        <!-- 焦点 F 与焦距 f -->
        <circle class="focus" :cx="F_X" :cy="AXIS_Y" r="3" />
        <text class="sym" :x="F_X + 9" :y="AXIS_Y + 5">F</text>

        <g class="dimGroup">
            <line :x1="F_X" :y1="AXIS_Y" :x2="F_X" :y2="176" />
            <line :x1="LENS_X" :y1="AXIS_Y" :x2="LENS_X" :y2="176" />
            <line :x1="LENS_X" y1="176" :x2="F_X" y2="176" />
        </g>
        <text class="sym" :x="(LENS_X + F_X) / 2" y="196" text-anchor="middle">f</text>

        <!-- 弥散圆 c -->
        <circle class="blur" :cx="SENSOR_X" :cy="AXIS_Y" r="6" />
        <text class="sym" :x="SENSOR_X + 12" :y="AXIS_Y + 4">c</text>

        <!-- h_o / h_i -->
        <g class="dimGroup">
            <line :x1="62" :y1="AXIS_Y - OBJ_H" :x2="62" :y2="AXIS_Y + OBJ_H" />
            <line :x1="58" :y1="AXIS_Y - OBJ_H" :x2="66" :y2="AXIS_Y - OBJ_H" />
            <line :x1="58" :y1="AXIS_Y + OBJ_H" :x2="66" :y2="AXIS_Y + OBJ_H" />
        </g>
        <text class="sym" x="54" :y="AXIS_Y - 6" text-anchor="end">h_o</text>

        <g class="dimGroup">
            <line :x1="372" :y1="AXIS_Y - IMG_H" :x2="372" :y2="AXIS_Y + IMG_H" />
            <line :x1="368" :y1="AXIS_Y - IMG_H" :x2="376" :y2="AXIS_Y - IMG_H" />
            <line :x1="368" :y1="AXIS_Y + IMG_H" :x2="376" :y2="AXIS_Y + IMG_H" />
        </g>
        <text class="sym" x="380" :y="AXIS_Y - 6">h_i</text>

        <!-- u / v -->
        <g class="dimGroup">
            <line :x1="OBJ_X" y1="252" :x2="LENS_X" y2="252" />
            <line :x1="OBJ_X" y1="248" :x2="OBJ_X" y2="256" />
            <line :x1="LENS_X" y1="248" :x2="LENS_X" y2="256" />
        </g>
        <text class="sym" :x="(OBJ_X + LENS_X) / 2" y="270" text-anchor="middle">u</text>

        <g class="dimGroup">
            <line :x1="LENS_X" y1="252" :x2="SENSOR_X" y2="252" />
            <line :x1="SENSOR_X" y1="248" :x2="SENSOR_X" y2="256" />
        </g>
        <text class="sym" :x="(LENS_X + SENSOR_X) / 2" y="270" text-anchor="middle">v</text>

        <!-- θ_v / 2：光轴与上边缘光线的夹角 -->
        <path
            class="arc"
            :d="`M${LENS_X - R_SIDE} ${AXIS_Y} A${R_SIDE} ${R_SIDE} 0 0 0 ${SIDE_ARC.x} ${SIDE_ARC.y}`"
        />
        <text class="sym" :x="LENS_X - R_SIDE + 14" :y="AXIS_Y - 10">θ_v / 2</text>

        <!-- ================= 右：俯视 ================= -->
        <text class="cap" x="440" y="28">俯视 · 看宽度方向</text>
        <text class="small" :x="TOP_OBJ_X" y="60" text-anchor="middle">物面</text>
        <text class="small" :x="TOP_CX" y="60" text-anchor="middle">镜头</text>
        <text class="small" :x="TOP_SENSOR_X" y="60" text-anchor="middle">传感器</text>

        <line class="axis" x1="440" :y1="AXIS_Y" x2="750" :y2="AXIS_Y" />

        <line class="plane" :x1="TOP_OBJ_X" :y1="AXIS_Y - TOP_W" :x2="TOP_OBJ_X" :y2="AXIS_Y + TOP_W" />
        <line
            class="plane"
            :x1="TOP_SENSOR_X"
            :y1="AXIS_Y - TOP_WI"
            :x2="TOP_SENSOR_X"
            :y2="AXIS_Y + TOP_WI"
        />

        <path
            class="ray"
            :d="`M${TOP_OBJ_X} ${AXIS_Y - TOP_W} L${TOP_CX} ${AXIS_Y} L${TOP_SENSOR_X} ${AXIS_Y + TOP_WI}`"
        />
        <path
            class="ray"
            :d="`M${TOP_OBJ_X} ${AXIS_Y + TOP_W} L${TOP_CX} ${AXIS_Y} L${TOP_SENSOR_X} ${AXIS_Y - TOP_WI}`"
        />

        <!-- 俯视时镜头是一个圆盘 -->
        <circle class="lensDisc" :cx="TOP_CX" :cy="AXIS_Y" :r="LENS_R" />

        <g class="dimGroup">
            <line :x1="TOP_OBJ_X - 14" :y1="AXIS_Y - TOP_W" :x2="TOP_OBJ_X - 14" :y2="AXIS_Y + TOP_W" />
            <line :x1="TOP_OBJ_X - 18" :y1="AXIS_Y - TOP_W" :x2="TOP_OBJ_X - 10" :y2="AXIS_Y - TOP_W" />
            <line :x1="TOP_OBJ_X - 18" :y1="AXIS_Y + TOP_W" :x2="TOP_OBJ_X - 10" :y2="AXIS_Y + TOP_W" />
        </g>
        <text class="sym" :x="TOP_OBJ_X - 22" :y="AXIS_Y - 6" text-anchor="end">W</text>

        <g class="dimGroup">
            <line :x1="TOP_SENSOR_X + 14" :y1="AXIS_Y - TOP_WI" :x2="TOP_SENSOR_X + 14" :y2="AXIS_Y + TOP_WI" />
            <line :x1="TOP_SENSOR_X + 10" :y1="AXIS_Y - TOP_WI" :x2="TOP_SENSOR_X + 18" :y2="AXIS_Y - TOP_WI" />
            <line :x1="TOP_SENSOR_X + 10" :y1="AXIS_Y + TOP_WI" :x2="TOP_SENSOR_X + 18" :y2="AXIS_Y + TOP_WI" />
        </g>
        <text class="sym" :x="TOP_SENSOR_X + 22" :y="AXIS_Y - 6">w</text>

        <path
            class="arc"
            :d="`M${TOP_CX - R_TOP} ${AXIS_Y} A${R_TOP} ${R_TOP} 0 0 0 ${TOP_ARC.x} ${TOP_ARC.y}`"
        />
        <text class="sym" :x="TOP_CX - R_TOP - 2" :y="AXIS_Y - 10" text-anchor="end">θ_h / 2</text>

        <text class="note" x="30" y="294">
            左图看高度方向，右图看宽度方向；蓝线是视场边缘光线，穿过镜头中心后在像面上交叉成倒像。
        </text>
    </svg>
</template>

<style scoped>
.diagram {
    display: block;
    width: 100%;
    max-width: 760px;
    height: auto;
}

.cap {
    font-size: 12px;
    fill: var(--dim);
}

.sym {
    font-size: 13px;
    font-style: italic;
    fill: #1d1d1f;
}

.note {
    font-size: 11px;
    fill: var(--dim);
}

.small {
    font-size: 10px;
    fill: #a1a1a6;
    letter-spacing: 0.02em;
}

.axis {
    stroke: #d2d2d7;
    stroke-width: 1;
    stroke-dasharray: 5 4;
}

.plane,
.lens {
    stroke: #1d1d1f;
    stroke-width: 2.4;
    stroke-linecap: round;
}

.head {
    fill: #1d1d1f;
}

.lensDisc {
    fill: rgba(43, 116, 212, 0.08);
    stroke: #1d1d1f;
    stroke-width: 1.6;
}

.ray {
    fill: none;
    stroke: #2b74d4;
    stroke-width: 1.5;
    stroke-linejoin: round;
}

.dimGroup line {
    stroke: #86868b;
    stroke-width: 1;
}

.focus {
    fill: #1d1d1f;
}

.blur {
    fill: none;
    stroke: #86868b;
    stroke-width: 1;
    stroke-dasharray: 3 2;
}

.arc {
    fill: none;
    stroke: #86868b;
    stroke-width: 1;
}
</style>
