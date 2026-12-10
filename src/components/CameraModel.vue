<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import Icon from './Icon.vue'

// ═══════════════════════════════════════════════════════════════
// 教学用相机模型：不追求写实，只求"一眼看懂每个参数指什么"
// 坐标约定：光轴沿 +x，镜头中心平面在 x = 0，机身内部在 x > 0
// ═══════════════════════════════════════════════════════════════

const OBJ_X = -50 // 物面
const LENS_X = 0 // 镜头中心
const SEN_X = 12 // 传感器
const SEN_W = 9.6 // 传感器宽（= w）
const SEN_H = 7.2 // 传感器高（= h）
const BODY_W = 13 // 机身厚度（沿光轴）
const BODY_H = 20 // 机身半高
const BODY_D = 40 // 机身半深（横向）
const F_X = 7.5 // 焦点（近似 v 的位置，教学示意）

const OBJ_W = 46
const OBJ_H = 32

const canvas = ref<HTMLCanvasElement | null>(null)

// 标注：3D 锚点 + 屏幕上固定的落点（0..1 归一化）
type Label = {
    key: string
    sym: string
    text: string
    p: THREE.Vector3
    slot: [number, number]
}

const LABELS: Label[] = [
    { key: 'obj', sym: '', text: '物面', p: new THREE.Vector3(OBJ_X, OBJ_H, 0), slot: [0.08, 0.24] },
    { key: 'u', sym: 'u', text: '物距', p: new THREE.Vector3(OBJ_X / 2, -26, 0), slot: [0.24, 0.9] },
    { key: 'lens', sym: '', text: '镜头', p: new THREE.Vector3(-9, 12, 0), slot: [0.5, 0.12] },
    { key: 'fov', sym: 'θ', text: '视场角', p: new THREE.Vector3(-26, 12, 0), slot: [0.36, 0.44] },
    { key: 'f', sym: 'f', text: '焦距', p: new THREE.Vector3(F_X, 0, 0), slot: [0.63, 0.9] },
    { key: 'v', sym: 'v', text: '像距', p: new THREE.Vector3((LENS_X + SEN_X) / 2, -22, 0), slot: [0.8, 0.9] },
    { key: 'sensor', sym: 'w×h', text: '传感器', p: new THREE.Vector3(SEN_X, SEN_H / 2, 0), slot: [0.87, 0.56] },
    { key: 'body', sym: '', text: '机身', p: new THREE.Vector3(SEN_X + BODY_W / 2, BODY_H, 0), slot: [0.78, 0.16] },
]

// 屏幕上标签的位置，每帧更新
const placed = ref<Array<{ key: string; sym: string; text: string; ax: number; ay: number; lx: number; ly: number; d: string }>>([])
const size = ref({ w: 800, h: 300 })

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.OrthographicCamera | null = null
let raf = 0
let ro: ResizeObserver | null = null

const transparentShell = ref(false)

onMounted(() => {
    const el = canvas.value!
    const w = el.clientWidth || 800
    const h = el.clientHeight || 300

    renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)

    scene = new THREE.Scene()

    const aspect = w / h
    const viewH = 108
    camera = new THREE.OrthographicCamera((-viewH * aspect) / 2, (viewH * aspect) / 2, viewH / 2, -viewH / 2, 1, 2000)
    camera.position.set(130, 96, 165)
    camera.lookAt(-12, 4, 0)

    try {
        build()
    } catch (e) {
        console.error('[CameraModel]', e)
        document.title = 'MODEL-ERR ' + (e as Error).message
    }

    // 光
    const key = new THREE.DirectionalLight(0xffffff, 2.1)
    key.position.set(80, 140, 120)
    scene.add(key)

    const fill = new THREE.DirectionalLight(0xdfe7ff, 0.9)
    fill.position.set(-60, 40, -90)
    scene.add(fill)

    const hemi = new THREE.HemisphereLight(0xffffff, 0x9aa0ad, 1.7)
    scene.add(hemi)

    // 程序生成的环境贴图：不加它金属就是灰的
    const pmrem = new THREE.PMREMGenerator(renderer)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04)
    scene.environment = env.texture
    scene.environmentIntensity = 0.9
    pmrem.dispose()

    ro = new ResizeObserver(() => resize())
    ro.observe(el)
    resize()

    tick()
})

onBeforeUnmount(() => {
    cancelAnimationFrame(raf)
    ro?.disconnect()
    renderer?.dispose()
})

function resize() {
    const el = canvas.value
    if (!el || !renderer || !camera) return
    const w = el.clientWidth || 800
    const h = el.clientHeight || 300
    if (w === size.value.w && h === size.value.h) return
    const aspect = w / h
    const viewH = 108
    camera.left = (-viewH * aspect) / 2
    camera.right = (viewH * aspect) / 2
    camera.top = viewH / 2
    camera.bottom = -viewH / 2
    camera.updateProjectionMatrix()
    renderer.setSize(w, h, false)
    size.value = { w, h }
}

// ── 材质 ──────────────────────────────────────────────────────
// 机身材质一开始就开 transparent：运行时再切 transparent 需要 needsUpdate，容易忘
const matBody = new THREE.MeshStandardMaterial({ color: 0x3a3a40, metalness: 0.35, roughness: 0.5, transparent: true, opacity: 1 })
const matBodyTop = new THREE.MeshStandardMaterial({ color: 0x45454c, metalness: 0.35, roughness: 0.45, transparent: true, opacity: 1 })
const matLens = new THREE.MeshStandardMaterial({ color: 0x2a2a31, metalness: 0.28, roughness: 0.62 })
const matRing = new THREE.MeshStandardMaterial({ color: 0xc9c9cf, metalness: 0.8, roughness: 0.3 })
const matDark = new THREE.MeshStandardMaterial({ color: 0x17171b, metalness: 0.5, roughness: 0.4 })
const matSensor = new THREE.MeshStandardMaterial({ color: 0x2b6a8f, metalness: 0.2, roughness: 0.6 })
const matGlass = new THREE.MeshStandardMaterial({ color: 0x101018, metalness: 0.9, roughness: 0.15 })

const shellMeshes: THREE.Mesh[] = []

// 圆角长方体：截面用圆角矩形，沿 x 挤出并倒角
// 相机身上几乎没有直角，这一条决定了"像不像实体"
function rbox(
    dx: number,
    dy: number,
    dz: number,
    r: number,
    mat: THREE.Material,
    x: number,
    y: number,
    z: number,
    opts: { shell?: boolean } = {}
) {
    const w = dz
    const h = dy
    const rr = Math.min(r, Math.min(w, h) / 2 - 0.05)
    const hw = w / 2 - rr
    const hh = h / 2 - rr

    const s = new THREE.Shape()
    s.moveTo(-hw, -h / 2)
    s.lineTo(hw, -h / 2)
    s.quadraticCurveTo(w / 2, -h / 2, w / 2, -hh)
    s.lineTo(w / 2, hh)
    s.quadraticCurveTo(w / 2, h / 2, hw, h / 2)
    s.lineTo(-hw, h / 2)
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, hh)
    s.lineTo(-w / 2, -hh)
    s.quadraticCurveTo(-w / 2, -h / 2, -hw, -h / 2)

    const bt = rr * 0.55
    const g = new THREE.ExtrudeGeometry(s, {
        depth: Math.max(0.2, dx - 2 * bt),
        bevelEnabled: true,
        bevelThickness: bt,
        bevelSize: bt,
        bevelSegments: 3,
        curveSegments: 6,
    })
    g.center()

    const m = new THREE.Mesh(g, mat)
    m.rotation.y = Math.PI / 2
    m.position.set(x, y, z)
    m.castShadow = true
    scene!.add(m)
    if (opts.shell) shellMeshes.push(m)
    return m
}

function cyl(
    r0: number,
    r1: number,
    len: number,
    mat: THREE.Material,
    x: number,
    opts: { shell?: boolean; seg?: number } = {}
) {
    const g = new THREE.CylinderGeometry(r0, r1, len, opts.seg ?? 32)
    const m = new THREE.Mesh(g, mat)
    m.rotation.z = Math.PI / 2
    m.position.set(x, 0, 0)
    m.castShadow = true
    scene!.add(m)
    if (opts.shell) shellMeshes.push(m)
    return m
}

function build() {
    // ── 机身（圆角实体）────────────────────────────────────
    rbox(BODY_W, BODY_H * 2, BODY_D, 2.6, matBody, SEN_X + BODY_W / 2, 0, 0, { shell: true })
    // 顶盖：略窄略浅，让轮廓有层次
    rbox(BODY_W - 1.2, 3.6, BODY_D - 2.2, 1.6, matBodyTop, SEN_X + BODY_W / 2, BODY_H + 1.3, 0, { shell: true })
    // 取景器凸起（顶部前中）
    rbox(7.4, 5.2, 15, 1.4, matBodyTop, SEN_X - 1.0, BODY_H + 4.6, 0, { shell: true })
    // 右手握把：靠 -z 一侧，向前凸出
    rbox(15, BODY_H * 2 - 2.4, 11.5, 5, matBody, SEN_X + 3.2, -0.8, -BODY_D / 2 + 2.6, { shell: true })
    // 快门按钮 + 模式拨盘
    cyl(2.6, 2.6, 2.4, matDark, SEN_X + 4.5, { seg: 20 }).position.set(SEN_X + 4.5, BODY_H + 3.4, 6)
    cyl(3.6, 3.6, 2.8, matRing, SEN_X + 4.5, { seg: 24 }).position.set(SEN_X + 7.0, BODY_H + 3.4, -8)

    // ── 卡口环 ──────────────────────────────────────────────
    const mount = new THREE.Mesh(new THREE.TorusGeometry(10.2, 0.85, 14, 48), matRing)
    mount.rotation.y = Math.PI / 2
    mount.position.set(SEN_X - 0.4, 0, 0)
    scene!.add(mount)

    // ── 镜筒：一条剖面线绕轴旋转（锥度 + 台阶一次成型）──────────
    // [半径, 轴向位置]，从卡口(0) 到前缘(-18)
    const profile: Array<[number, number]> = [
        [9.4, 0],
        [9.6, -0.6],
        [9.6, -2.2],
        [10.4, -2.8],
        [10.4, -6.8],
        [10.9, -7.4],
        [10.9, -11.2],
        [11.4, -11.8],
        [11.4, -14.4],
        [13.1, -17.4],
        [13.1, -18],
    ]
    const lathePts = profile.map(([r, a]) => new THREE.Vector2(r, a))
    const barrel = new THREE.Mesh(new THREE.LatheGeometry(lathePts, 56), matLens)
    barrel.rotation.z = -Math.PI / 2
    scene!.add(barrel)

    // 台阶处的细亮环：只留两条，多了像螺纹
    for (const [x, rr] of [
        [-14.45, 11.36],
        [-11.85, 11.36],
    ] as Array<[number, number]>) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.12, 8, 56), matRing)
        ring.rotation.y = Math.PI / 2
        ring.position.set(x, 0, 0)
        scene!.add(ring)
    }

    // 镜片（前组）
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(11.2, 11.2, 0.5, 48), matGlass)
    glass.rotation.z = Math.PI / 2
    glass.position.set(-15.9, 0, 0)
    scene!.add(glass)
    // 镜片外的压圈
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(11.5, 0.55, 12, 48), matDark)
    bezel.rotation.y = Math.PI / 2
    bezel.position.set(-17.6, 0, 0)
    scene!.add(bezel)

    // 变焦环上的刻度带（一条亮线，示意"这里是操作环"）
    const band = new THREE.Mesh(new THREE.TorusGeometry(10.05, 0.3, 8, 48), matRing)
    band.rotation.y = Math.PI / 2
    band.position.set(-5.0, 0, 0)
    scene!.add(band)

    // ── 传感器（装在机身内）──────────────────────────────────
    const sen = new THREE.Mesh(new THREE.BoxGeometry(0.6, SEN_H, SEN_W), matSensor)
    sen.position.set(SEN_X, 0, 0)
    scene!.add(sen)
    const senFrame = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(0.7, SEN_H + 1.2, SEN_W + 1.2)),
        new THREE.LineBasicMaterial({ color: 0x4d93b8 })
    )
    senFrame.position.set(SEN_X, 0, 0)
    scene!.add(senFrame)

    // ── 物面（浅蓝半透明矩形）────────────────────────────────
    const objGeom = new THREE.PlaneGeometry(OBJ_W, OBJ_H)
    const objMat = new THREE.MeshBasicMaterial({ color: 0x2b74d4, transparent: true, opacity: 0.08, side: THREE.DoubleSide })
    const objPlane = new THREE.Mesh(objGeom, objMat)
    objPlane.position.set(OBJ_X, 0, 0)
    objPlane.rotation.y = Math.PI / 2
    scene!.add(objPlane)
    const objEdge = new THREE.LineSegments(
        new THREE.EdgesGeometry(objGeom),
        new THREE.LineBasicMaterial({ color: 0x7aa7e0, transparent: true, opacity: 0.85 })
    )
    objEdge.position.copy(objPlane.position)
    objEdge.rotation.copy(objPlane.rotation)
    scene!.add(objEdge)

    // ── 光锥：物面四角 → 镜片边缘 → 传感器四角 ─────────────────
    const coneMat = new THREE.MeshBasicMaterial({
        color: 0x2b74d4,
        transparent: true,
        opacity: 0.13,
        side: THREE.DoubleSide,
        depthWrite: false,
    })
    const corners: Array<[number, number]> = [
        [-OBJ_H / 2, -OBJ_W / 2],
        [OBJ_H / 2, -OBJ_W / 2],
        [OBJ_H / 2, OBJ_W / 2],
        [-OBJ_H / 2, OBJ_W / 2],
    ]
    const senCorners: Array<[number, number]> = [
        [SEN_H / 2, SEN_W / 2],
        [-SEN_H / 2, SEN_W / 2],
        [-SEN_H / 2, -SEN_W / 2],
        [SEN_H / 2, -SEN_W / 2],
    ]
    // 侧面四个三角形（物面边 → 镜头）
    for (let i = 0; i < 4; i++) {
        const a = corners[i]
        const b = corners[(i + 1) % 4]
        const g = new THREE.BufferGeometry()
        g.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(
                [OBJ_X, a[0], a[1], OBJ_X, b[0], b[1], LENS_X - 6, 0, 0],
                3
            )
        )
        g.computeVertexNormals()
        scene!.add(new THREE.Mesh(g, coneMat))
    }
    // 像方：镜头 → 传感器四角（细锥）
    for (let i = 0; i < 4; i++) {
        const a = senCorners[i]
        const b = senCorners[(i + 1) % 4]
        const g = new THREE.BufferGeometry()
        g.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(
                [LENS_X + 1, 0, 0, SEN_X, a[0], a[1], SEN_X, b[0], b[1]],
                3
            )
        )
        g.computeVertexNormals()
        scene!.add(new THREE.Mesh(g, coneMat))
    }

    // ── 光轴（虚线）─────────────────────────────────────────
    const axisGeom = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(OBJ_X, 0, 0),
        new THREE.Vector3(SEN_X + BODY_W, 0, 0),
    ])
    const axis = new THREE.Line(
        axisGeom,
        new THREE.LineDashedMaterial({ color: 0x9a9aa4, dashSize: 2, gapSize: 2 })
    )
    axis.computeLineDistances()
    scene!.add(axis)

    // 焦点
    const focus = new THREE.Mesh(new THREE.SphereGeometry(1.1, 16, 12), new THREE.MeshBasicMaterial({ color: 0xe0662f }))
    focus.position.set(F_X, 0, 0)
    scene!.add(focus)
}

// ── 渲染循环 + 标注投影 ───────────────────────────────────────
const tmp = new THREE.Vector3()

function tick() {
    raf = requestAnimationFrame(tick)
    if (!renderer || !scene || !camera) return

    // 透明外壳
    for (const m of shellMeshes) {
        const mat = m.material as THREE.MeshStandardMaterial
        const target = transparentShell.value ? 0.22 : 1
        mat.opacity += (target - mat.opacity) * 0.15
        mat.depthWrite = mat.opacity > 0.85
    }

    renderer.render(scene, camera)

    const { w, h } = size.value
    const out: typeof placed.value = []
    for (const l of LABELS) {
        tmp.copy(l.p).project(camera)
        const ax = (tmp.x * 0.5 + 0.5) * w
        const ay = (-tmp.y * 0.5 + 0.5) * h
        const lx = Math.min(Math.max(l.slot[0] * w, 52), w - 52)
        const ly = l.slot[1] * h
        // 引线：先水平出线，再斜到标签
        const dir = lx >= ax ? 1 : -1
        const kx = ax + dir * 16
        out.push({ key: l.key, sym: l.sym, text: l.text, ax, ay, lx, ly, d: `M${ax},${ay} L${kx},${ay} L${lx},${ly}` })
    }
    placed.value = out
}

function toggleShell() {
    transparentShell.value = !transparentShell.value
}

defineExpose({ toggleShell })
</script>

<template>
    <div class="model">
        <canvas ref="canvas" class="stage" />
        <button class="shellBtn" :class="{ on: transparentShell }" @click="transparentShell = !transparentShell">
            <Icon name="layers" :size="13" />
            {{ transparentShell ? '实体' : '透视' }}
        </button>
        <svg class="leaders" :viewBox="`0 0 ${size.w} ${size.h}`" preserveAspectRatio="none">
            <g v-for="l in placed" :key="l.key">
                <path :d="l.d" />
                <circle :cx="l.ax" :cy="l.ay" r="1.8" />
            </g>
        </svg>
        <span v-for="l in placed" :key="l.key" class="lab" :style="{ left: `${l.lx}px`, top: `${l.ly}px` }">
            <b v-if="l.sym">{{ l.sym }}</b>
            <em>{{ l.text }}</em>
        </span>
    </div>
</template>

<style scoped>
.model {
    position: relative;
    /* 高度由宽高比决定，绝不让 canvas 反过来撑高父容器（会形成 ResizeObserver 死循环） */
    aspect-ratio: 817 / 300;
}

/* 透视开关：浮在画布右上角 */
.shellBtn {
    position: absolute;
    top: 8px;
    right: 8px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 26px;
    padding: 0 10px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: rgb(255 255 255 / 0.9);
    color: var(--dim);
    font-size: 12px;
    cursor: pointer;
    backdrop-filter: blur(6px);
    transition: color var(--t) var(--ease), border-color var(--t) var(--ease);
}

.shellBtn:hover {
    color: var(--text);
}

.shellBtn.on {
    border-color: rgb(var(--accent-rgb) / 0.45);
    color: var(--accent);
}

.stage {
    position: absolute;
    inset: 0;
    display: block;
    width: 100%;
    height: 100%;
}

/* 引线层：不挡鼠标 */
.leaders {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
}

.leaders path {
    fill: none;
    stroke: #b6b6be;
    stroke-width: 1;
}

.leaders circle {
    fill: #8f8f99;
}

.lab {
    position: absolute;
    transform: translate(-50%, -50%);
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    padding: 1px 5px;
    border-radius: 4px;
    background: rgb(255 255 255 / 0.86);
    font-size: 11px;
    line-height: 1.4;
    white-space: nowrap;
    color: #3a3a3c;
    pointer-events: none;
}

.lab b {
    font-family: var(--font-math, 'Times New Roman', serif);
    font-style: italic;
    font-size: 12px;
    color: #1d1d1f;
}

.lab em {
    font-style: normal;
    color: #6e6e73;
}
</style>
