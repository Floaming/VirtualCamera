<script setup lang="ts">
// 等轴测（2.5D）示意：三个平面 + 双锥光束
// 投影：光轴 = 屏幕 x 方向；高度 = 屏幕 y 方向；横向 = 斜上方（0.52, -0.30）
// 图不按真实比例，只保证"物比像大、u 比 v 长、像倒立"这三个关系

type Pt = { x: number; y: number }

const OX = 96
const OY = 200
const KX = 0.52
const KY = 0.3

const LENS_X = 270
const SEN_X = 500

const HW = 60 // 物面半宽（横向）
const HH = 44 // 物面半高
const LW = 26 // 传感器半宽
const LH = 22 // 传感器半高
const R = 38 // 镜头半径

const P = (x: number, w: number, h: number): Pt => ({ x: OX + x + w * KX, y: OY - h - w * KY })

const at = (p: Pt) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`

// 物面四角
const obj = {
    tl: P(0, -HW, HH),
    tr: P(0, HW, HH),
    br: P(0, HW, -HH),
    bl: P(0, -HW, -HH),
}

// 传感器四角：高度取反 = 倒像
const sen = {
    tl: P(SEN_X, -LW, -LH),
    tr: P(SEN_X, LW, -LH),
    br: P(SEN_X, LW, LH),
    bl: P(SEN_X, -LW, LH),
}

// 镜头：横向-高度平面里的圆，投影成椭圆（取样 24 点即可）
const ring = Array.from({ length: 24 }, (_, i) => {
    const t = (i / 24) * Math.PI * 2
    return at(P(LENS_X, R * Math.cos(t), R * Math.sin(t)))
}).join(' ')

const lensAt = (deg: number) => {
    const t = (deg * Math.PI) / 180
    return P(LENS_X, R * Math.cos(t), R * Math.sin(t))
}

// 四条母线：物角 → 镜头边缘 → 像角（上下颠倒，所以交叉）
const rays = [
    [obj.tl, lensAt(135), sen.tl],
    [obj.tr, lensAt(45), sen.tr],
    [obj.br, lensAt(315), sen.br],
    [obj.bl, lensAt(225), sen.bl],
]

const objLabel = { x: obj.tl.x - 12, y: obj.tl.y - 6 }
const lensLabel = { x: lensAt(90).x, y: lensAt(90).y - 12 }
// 传感器三个字放在方块下方，避免和 h_i、w 挤在一起
const senLabel = { x: (sen.tl.x + sen.tr.x) / 2, y: Math.max(sen.tl.y, sen.bl.y) + 26 }

const wLabel = { x: (obj.tl.x + obj.tr.x) / 2, y: (obj.tl.y + obj.tr.y) / 2 - 10 }
// w 贴在传感器右侧，h_i 放到左侧，两个尺寸线不再打架
const wiLabel = { x: sen.br.x + 12, y: 200 }

const U_Y = 296
const V_LABEL_Y = 318
</script>

<template>
    <svg class="diagram" viewBox="10 116 680 240" role="img" aria-label="等轴测成像示意">
        <!-- 光轴 -->
        <line class="axis" :x1="OX" :y1="OY" :x2="OX + SEN_X" :y2="OY" />

        <!-- 物面 -->
        <polygon
            class="plane"
            :points="`${at(obj.tl)} ${at(obj.tr)} ${at(obj.br)} ${at(obj.bl)}`"
        />

        <!-- 传感器（倒立的矩形） -->
        <polygon
            class="sensor"
            :points="`${at(sen.tl)} ${at(sen.tr)} ${at(sen.br)} ${at(sen.bl)}`"
        />

        <!-- 镜头圆盘 -->
        <polygon class="lens" :points="ring" />

        <!-- 四条母线 -->
        <polyline
            v-for="(r, i) in rays"
            :key="i"
            class="ray"
            :points="`${at(r[0])} ${at(r[1])} ${at(r[2])}`"
        />

        <!-- 三个平面的名字 -->
        <text class="small" :x="objLabel.x" :y="objLabel.y" text-anchor="end">物面</text>
        <text class="small" :x="lensLabel.x" :y="lensLabel.y" text-anchor="middle">镜头</text>
        <text class="small" :x="senLabel.x" :y="senLabel.y" text-anchor="middle">传感器</text>

        <!-- 平面尺寸：W（物面宽） / w（像面宽） -->
        <text class="sym" :x="wLabel.x" :y="wLabel.y" text-anchor="middle">W</text>
        <text class="sym" :x="wiLabel.x" :y="wiLabel.y">w</text>

        <!-- h_o：物面左侧 -->
        <g class="dim">
            <line :x1="obj.tl.x - 16" :y1="obj.tl.y" :x2="obj.tl.x - 16" :y2="obj.bl.y" />
            <line :x1="obj.tl.x - 20" :y1="obj.tl.y" :x2="obj.tl.x - 12" :y2="obj.tl.y" />
            <line :x1="obj.tl.x - 20" :y1="obj.bl.y" :x2="obj.tl.x - 12" :y2="obj.bl.y" />
        </g>
        <text class="sym" :x="obj.tl.x - 24" :y="(obj.tl.y + obj.bl.y) / 2 + 4" text-anchor="end">h_o</text>

        <!-- h_i：传感器左侧 -->
        <g class="dim">
            <line :x1="sen.tl.x - 14" :y1="sen.tr.y" :x2="sen.tl.x - 14" :y2="sen.tl.y" />
            <line :x1="sen.tl.x - 18" :y1="sen.tr.y" :x2="sen.tl.x - 10" :y2="sen.tr.y" />
            <line :x1="sen.tl.x - 18" :y1="sen.tl.y" :x2="sen.tl.x - 10" :y2="sen.tl.y" />
        </g>
        <text class="sym" :x="sen.tl.x - 22" :y="216" text-anchor="end">h_i</text>

        <!-- u / v -->
        <g class="dim">
            <line :x1="OX" :y1="U_Y" :x2="OX + LENS_X" :y2="U_Y" />
            <line :x1="OX" :y1="U_Y - 4" :x2="OX" :y2="U_Y + 4" />
            <line :x1="OX + LENS_X" :y1="U_Y - 4" :x2="OX + LENS_X" :y2="U_Y + 4" />
        </g>
        <text class="sym" :x="OX + LENS_X / 2" :y="V_LABEL_Y" text-anchor="middle">u</text>

        <g class="dim">
            <line :x1="OX + LENS_X" :y1="U_Y" :x2="OX + SEN_X" :y2="U_Y" />
            <line :x1="OX + SEN_X" :y1="U_Y - 4" :x2="OX + SEN_X" :y2="U_Y + 4" />
        </g>
        <text class="sym" :x="OX + LENS_X + (SEN_X - LENS_X) / 2" :y="V_LABEL_Y" text-anchor="middle">
            v
        </text>

        <!-- f：镜头中心 → 焦点，压在光轴上，白描边让它在虚线上可读 -->
        <text class="sym halo" :x="OX + LENS_X + 58" :y="OY + 4" text-anchor="middle">f</text>

        <text class="note" x="20" y="344">
            镜头把物面的矩形“收束”成一个小矩形，且上下左右颠倒 —— 这就是倒像；u / v 是两个距离，W / w 是两个宽度。
        </text>
    </svg>
</template>

<style scoped>
.diagram {
    display: block;
    width: 100%;
    max-width: 700px;
    height: auto;
}

.sym {
    font-size: 13px;
    font-style: italic;
    fill: #1d1d1f;
}

.small {
    font-size: 11px;
    fill: #86868b;
}

.note {
    font-size: 11px;
    fill: var(--dim);
}

.halo {
    paint-order: stroke;
    stroke: #fff;
    stroke-width: 4;
    stroke-linejoin: round;
}

.axis {
    stroke: #c7c7cc;
    stroke-width: 1;
    stroke-dasharray: 5 4;
}

.plane {
    fill: rgba(0, 0, 0, 0.04);
    stroke: #1d1d1f;
    stroke-width: 2;
    stroke-linejoin: round;
}

.sensor {
    fill: rgba(0, 0, 0, 0.08);
    stroke: #1d1d1f;
    stroke-width: 1.8;
    stroke-linejoin: round;
}

.lens {
    fill: rgba(43, 116, 212, 0.07);
    stroke: #1d1d1f;
    stroke-width: 1.4;
}

.ray {
    fill: none;
    stroke: #2b74d4;
    stroke-width: 1.3;
    stroke-linejoin: round;
    opacity: 0.9;
}

.dim line {
    stroke: #86868b;
    stroke-width: 1;
}
</style>
