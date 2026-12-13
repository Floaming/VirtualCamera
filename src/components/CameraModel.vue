<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import * as THREE from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

// ═══════════════════════════════════════════════════════════════
// Canon EOS R50 + RF-S18-45 教学模型（单位：毫米，全部为真实尺寸）
//
// 机身 116.3 × 85.5 × 68.8
// 镜头 直径 69、收纳长度 44.3（含前端 49mm 滤镜口）
// 传感器 22.3 × 14.9（APS-C）
//
// 坐标：x = 光轴（0 = 机身正面，机身向 +x，镜头向 -x）
//       y = 竖向，z = 横向
// ═══════════════════════════════════════════════════════════════

const BODY_T = 68.8 // 机身厚度（沿光轴）
const BODY_W = 116.3 // 机身宽（横向）
const BODY_H = 85.5 // 机身高（竖向）

const LENS_L = 44.3 // 镜头收纳长度
const LENS_R = 34.5 // 镜头最大半径（直径 69）
const MOUNT_R = 31 // 卡口半径

const SENS_W = 22.3 // 传感器宽
const SENS_H = 14.9 // 传感器高
const SENS_X = 34 // 传感器在机身内的位置
const GLASS_R = 20.4 // 前镜片半径（光路在前镜片处折向像面）

const VIEW_H = 196 // 默认正交视野（毫米），resize 时按画布比例重算

// 与左侧参数面板联动：焦距（18–45mm）、光圈（f/4.5–6.3）、工作距离（mm）
const props = withDefaults(
    defineProps<{
        focal?: number
        aperture?: number
        distance?: number
        near?: number
        far?: number
    }>(),
    { focal: 18, aperture: 4.5, distance: 1000, near: 0, far: 0 },
)

const canvas = ref<HTMLCanvasElement | null>(null)

type Label = {
    key: string
    sym: string
    text: string
    p: THREE.Vector3
    slot: [number, number]
    /** 工程图式的引出线方向：右侧 / 左侧，决定 45° 折向 */
    side?: 'right' | 'left'
    /** 暖色用于景深一类"区间"标注，和光路的蓝区分开 */
    tone?: 'amber'
    /** 引出线方向：水平 / 上斜 / 下斜 */
    dir?: 'h' | 'up' | 'down'
}

// 标注锚点用真实毫米坐标；slot 是标签在画布上的落点（0..1）
// 引出线：单段直线，锚点取轮廓外沿，不会出现锐角折点
const LABELS: Label[] = [
    { key: 'body', sym: '', text: '机身', p: new THREE.Vector3(BODY_T * 0.55, BODY_H / 2, 0), slot: [0.79, 0.15], dir: 'up' },
    { key: 'lens', sym: '', text: '镜头', p: new THREE.Vector3(-LENS_L * 0.55, LENS_R, 0), slot: [0.6, 0.29], dir: 'up' },
    { key: 'sensor', sym: '', text: '传感器', p: new THREE.Vector3(SENS_X, SENS_H / 2, 0), slot: [0.8, 0.52], dir: 'up' },
    { key: 'grip', sym: '', text: '握柄', p: new THREE.Vector3(BODY_T * 0.5, 0, BODY_W / 2), slot: [0.79, 0.79], dir: 'down' },
    { key: 'hzw', sym: '', text: '横向视角', p: new THREE.Vector3(-LENS_L * 0.55, LENS_R, 0), slot: [0.42, 0.94], dir: 'up' },
    { key: 'dof', sym: '', text: '景深', p: new THREE.Vector3(-296, -40, 0), slot: [0.2, 0.94], dir: 'down', tone: 'amber' },
    { key: 'fov', sym: '', text: '视场', p: new THREE.Vector3(-188, 44, -30), slot: [0.33, 0.24], dir: 'down' },
]

/** 标注只写名称，不写数值（数值在左侧参数与结果卡里） */
function labelText(l: Label): string {
    return l.text
}

const placed = ref<
    Array<{
        key: string
        sym: string
        text: string
        ax: number
        ay: number
        lx: number
        ly: number
        d: string
        tone?: 'amber'
    }>
>([])
const size = ref({ w: 800, h: 320 })

let renderer: THREE.WebGLRenderer | null = null
let scene: THREE.Scene | null = null
let camera: THREE.OrthographicCamera | null = null
let raf = 0
let ro: ResizeObserver | null = null
let shellMats: THREE.MeshStandardMaterial[] = []
const disposables: Array<THREE.BufferGeometry | THREE.Material> = []

const transparentShell = ref(false)

// ── 材质 ───────────────────────────────────────────────────────
const matBody = new THREE.MeshStandardMaterial({ color: 0x33333a, metalness: 0.3, roughness: 0.6 })
const matGrip = new THREE.MeshStandardMaterial({ color: 0x1e1e22, metalness: 0.1, roughness: 0.92 })
const matMetal = new THREE.MeshStandardMaterial({ color: 0x3c3c44, metalness: 0.75, roughness: 0.32 })
const matDark = new THREE.MeshStandardMaterial({ color: 0x15151a, metalness: 0.35, roughness: 0.55 })
const matRubber = new THREE.MeshStandardMaterial({ color: 0x121216, metalness: 0.05, roughness: 0.95 })
const matGlass = new THREE.MeshPhysicalMaterial({
    color: 0x0b1526,
    metalness: 0.35,
    roughness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    envMapIntensity: 1.4,
})
const matSensor = new THREE.MeshStandardMaterial({ color: 0x101826, metalness: 0.5, roughness: 0.35 })

/** 光圈叶片缝隙的线色：比挡板略亮，透视时能看出层次 */
const matSeam = new THREE.LineBasicMaterial({ color: 0x4e4e58 })

const matLens = new THREE.MeshStandardMaterial({ color: 0x22222a, metalness: 0.45, roughness: 0.48 })

let lensGroup: THREE.Group | null = null
let aperture: THREE.Mesh | null = null
let apertureGeo: THREE.BufferGeometry | null = null
let seams: THREE.LineSegments | null = null

/** 透视时要一起变透明的材质：整台相机（机身、握柄、镜头、卡口、取景器…） */
shellMats = [matBody, matGrip, matMetal, matDark, matRubber, matLens, matSensor]

/** 往镜头组里加部件（组原点在卡口面，缩放即伸缩） */
function addLens(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    lensGroup!.add(m)
    disposables.push(geo)
    return m
}

// ── 几何辅助 ───────────────────────────────────────────────────

/** 圆角矩形截面，沿 x 挤出（厚度）。宽 z、高 y、厚 x。 */
function slab(depth: number, width: number, height: number, radius: number, bevel = 1.6): THREE.BufferGeometry {
    const s = new THREE.Shape()
    const hw = width / 2 - bevel
    const hh = height / 2 - bevel
    const r = Math.min(radius, hw, hh)

    s.moveTo(-hw + r, -hh)
    s.lineTo(hw - r, -hh)
    s.quadraticCurveTo(hw, -hh, hw, -hh + r)
    s.lineTo(hw, hh - r)
    s.quadraticCurveTo(hw, hh, hw - r, hh)
    s.lineTo(-hw + r, hh)
    s.quadraticCurveTo(-hw, hh, -hw, hh - r)
    s.lineTo(-hw, -hh + r)
    s.quadraticCurveTo(-hw, -hh, -hw + r, -hh)

    const d = Math.max(depth - bevel * 2, 0.4)
    const g = new THREE.ExtrudeGeometry(s, {
        depth: d,
        bevelEnabled: true,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 2,
        curveSegments: 8,
    })
    g.center()
    g.rotateY(-Math.PI / 2) // 挤出轴 Z → X，截面 x → z
    return g
}

/** 圆柱，沿 x 轴 */
function tubeX(radius: number, length: number, seg = 40): THREE.BufferGeometry {
    const g = new THREE.CylinderGeometry(radius, radius, length, seg, 1, false)
    g.rotateZ(-Math.PI / 2)
    return g
}

function add(geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y = 0, z = 0) {
    const m = new THREE.Mesh(geo, mat)
    m.position.set(x, y, z)
    scene!.add(m)
    disposables.push(geo)
    return m
}

// ── 部件拾取 ───────────────────────────────────────────────────
const selected = ref<string | null>(null)

const PART_INFO: Record<string, { title: string; lines: string[] }> = {
    body: {
        title: '机身 · Body',
        lines: [
            '遮光、避震，把镜头固定在传感器正前方',
            '本身不参与成像——画质由镜头与传感器决定',
            '单反有反光镜和五棱镜；微单取消后机身薄得多',
        ],
    },
    lens: {
        title: '镜头 · Lens',
        lines: [
            '把物方的光收进机身，在传感器上会聚成像',
            '焦距 f 决定视场角：f 越小视角越宽，f 越大越远',
            '光圈 N 决定进光量与景深：N 越小，景深越浅',
        ],
    },
    sensor: {
        title: '传感器 · Sensor',
        lines: [
            '把光转换成电信号，是画质的最终来源',
            '尺寸 w×h 决定同焦距下的视场，也决定 mm/px',
            '像元越小，同尺寸下像素越多，但单个像元进光越少',
        ],
    },
    grip: {
        title: '握柄 · Grip',
        lines: [
            '容纳电池与存储卡，提供握持重心',
            '机身内部还有主板、散热与各种接口',
            '它的大小由电池仓决定，不是光学上的需要',
        ],
    },
    theta: {
        title: '视场角 · θ',
        lines: [
            '传感器两端在光心张开的夹角，左右各 θ/2',
            'θ = 2·arctan(w / 2f)：传感器越宽、焦距越短，视角越大',
            '横向视角和纵向视角分开算，因为传感器是长方形',
        ],
    },
    dof: {
        title: '景深 · DOF',
        lines: [
            '在传感器上仍然"足够清晰"的那段物距范围',
            '光圈 N 越小、焦距 f 越长、物距 u 越近，景深越浅',
            '近点 / 远点由超焦距 H 和物距共同决定',
        ],
    },
    fov: {
        title: '视场 · FOV',
        lines: [
            '镜头能"看到"的物方矩形，四条边由视场角决定',
            '物越远，这个矩形越大——所以近处拍不全、远处拍得全',
            '工作台里"视场宽 405.6 mm"就是这块矩形的宽',
        ],
    },
}

const info = computed(() => (selected.value ? PART_INFO[selected.value] : null))

const emit = defineEmits<{ toggle: [xray: boolean, exploded: boolean] }>()

const exploded = ref(false)
const hovered = ref<string | null>(null)
let hoverLine: THREE.LineSegments | null = null
let explodeT = 0
let sensorMesh: THREE.Mesh | null = null
let frameMesh: THREE.Mesh | null = null
let highlight: THREE.LineSegments | null = null
/** 视角弧两端的锚点，构建时写入，投影标注时取用 */
const ARC_ANCHOR: Record<string, THREE.Vector3> = {}

function tag<T extends THREE.Object3D>(o: T, part: string): T {
    o.userData.part = part
    return o
}

/** 命中的物体属于哪个部件：优先看 userData，其次按材质/位置猜 */
function partAt(o: THREE.Object3D): string | null {
    if (typeof o.userData.part === 'string') return o.userData.part
    const m = (o as THREE.Mesh).material as THREE.Material | undefined
    if (m === matGrip) return 'grip'
    if (m === matSensor) return 'sensor'
    if (m === matLens || m === matRubber || m === matGlass) return 'lens'
    const w = new THREE.Vector3()
    o.getWorldPosition(w)
    return w.x < -4 ? 'lens' : 'body'
}

function clearHighlight() {
    if (highlight) {
        highlight.parent?.remove(highlight)
        highlight.geometry.dispose()
        highlight = null
    }
}

/** 给某个物体套一圈线框；颜色与粗细由调用方决定 */
function outline(obj: THREE.Mesh, color: number, scale = 1.01): THREE.LineSegments | null {
    if (!obj.geometry) return null
    const line = new THREE.LineSegments(
        new THREE.EdgesGeometry(obj.geometry, 22),
        new THREE.LineBasicMaterial({ color }),
    )
    line.scale.setScalar(scale)
    obj.add(line)
    return line
}

function clearHover() {
    if (hoverLine) {
        hoverLine.parent?.remove(hoverLine)
        hoverLine.geometry.dispose()
        hoverLine = null
    }
    hovered.value = null
}

/* ── 悬停标注：把该部件的所有网格都描一圈边 ─────────────────────── */
const tagLines: THREE.LineSegments[] = []

function hoverTag(key: string) {
    clearTagHover()
    const part = LABEL_PART[key]
    if (!part || !scene) return
    scene.traverse((o) => {
        const m = o as THREE.Mesh
        if (m.isMesh && m.userData.part === part) {
            const l = outline(m, 0x2b74d4, 1.012)
            if (l) tagLines.push(l)
        }
    })
}

function clearTagHover() {
    for (const l of tagLines) {
        l.parent?.remove(l)
        l.geometry.dispose()
    }
    tagLines.length = 0
}

function move(e: PointerEvent) {
    if (!camera || !canvas.value || !scene) return
    const r = canvas.value.getBoundingClientRect()
    const ndc = new THREE.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -((e.clientY - r.top) / r.height) * 2 + 1,
    )
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, camera)
    const hit = ray.intersectObjects(scene.children, true).find((h) => h.object.visible)
    const part = hit ? partAt(hit.object) : null

    if (part === hovered.value) return
    clearHover()
    hovered.value = part
    canvas.value.style.cursor = part ? 'pointer' : 'default'
    if (hit && part && part !== selected.value) {
        hoverLine = outline(hit.object as THREE.Mesh, 0xa8a8ae, 1.008)
    }
}

function pick(e: PointerEvent) {
    if (!camera || !canvas.value || !scene) return
    const r = canvas.value.getBoundingClientRect()
    const ndc = new THREE.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -((e.clientY - r.top) / r.height) * 2 + 1,
    )
    const ray = new THREE.Raycaster()
    ray.setFromCamera(ndc, camera)
    const hit = ray.intersectObjects(scene.children, true).find((h) => h.object.visible)

    clearHighlight()
    selectPart(hit ? partAt(hit.object) : null)
}

/* ── 选中：部件或概念标注，共用一张知识卡 ─────────────────────── */
const LABEL_PART: Record<string, string | null> = {
    body: 'body',
    lens: 'lens',
    sensor: 'sensor',
    grip: 'grip',
    hzw: null,
    vtw: null,
    dof: null,
    fov: null,
}
const REAL_PARTS = new Set(['body', 'lens', 'sensor', 'grip'])

// 从标注进入传感器时自动开透视，退出时还原
let shellBackup: boolean | null = null

function selectPart(part: string | null, fromLabel = false) {
    if (selected.value === part) {
        clearSelection()
        return
    }
    selected.value = part
    tintPart(part && REAL_PARTS.has(part) ? part : null)
    if (fromLabel && part === 'sensor' && !transparentShell.value) {
        shellBackup = false
        toggleShell()
    }
    clearHighlight()
    placeLabels()
    draw()
}

function clearSelection() {
    selected.value = null
    tintPart(null)
    clearHighlight()
    if (shellBackup !== null) {
        if (transparentShell.value !== shellBackup) toggleShell()
        shellBackup = null
    }
    placeLabels()
    draw()
}

/** 点标注：选中对应部件（没有实体就只弹卡），并在需要时开透视 */
function pickLabel(key: string) {
    selectPart(LABEL_PART[key] ?? key, true)
}

/* 选中的部件整体染一点蓝；按 mesh 克隆材质，避免共享材质把别的部件一起染上 */
const tinted: Array<{ mesh: THREE.Mesh; orig: any; clone: any }> = []

function clearTint() {
    for (const t of tinted) {
        t.mesh.material = t.orig
        t.clone.dispose()
    }
    tinted.length = 0
}

function tintPart(part: string | null) {
    clearTint()
    if (!part || !scene) return
    scene.traverse((o) => {
        const mesh = o as THREE.Mesh
        const m: any = (mesh as any).material
        if (!m || !m.emissive || !mesh.visible) return
        if (partAt(mesh) !== part) return
        const clone = m.clone()
        clone.emissive.setHex(0x2b74d4)
        clone.emissiveIntensity = 0.5
        tinted.push({ mesh, orig: m, clone })
        mesh.material = clone
    })
    draw()
}

// ── 建模 ───────────────────────────────────────────────────────
function buildCamera() {
    // 机身：正面在 x = 0，向后到 x = BODY_T
    tag(add(slab(BODY_T, BODY_W, BODY_H, 12), matBody, BODY_T / 2), 'body')

    // 握柄：机身右前侧（z 正方向）凸出
    const grip = tag(add(slab(46, 26, 74, 11), matGrip, BODY_T * 0.52, -2, BODY_W / 2 - 6), 'grip')
    grip.rotation.x = 0.04

    // 取景器凸起（顶部靠中间）
    tag(add(slab(30, 42, 18, 8), matBody, BODY_T * 0.42, BODY_H / 2 + 6, 0), 'body')

    // 顶部热靴
    tag(add(slab(22, 26, 3, 1), matMetal, BODY_T * 0.4, BODY_H / 2 + 16, 0), 'body')

    // 模式转盘 + 快门按钮
    const dial = tag(new THREE.Mesh(new THREE.CylinderGeometry(11, 11, 7, 32), matMetal), 'body')
    dial.position.set(BODY_T * 0.5, BODY_H / 2 + 4, -BODY_W * 0.3)
    scene!.add(dial)

    const shutter = tag(new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 5, 24), matDark), 'body')
    shutter.position.set(BODY_T * 0.62, BODY_H / 2 + 3, BODY_W * 0.26)
    scene!.add(shutter)

    // 卡口：机身正面的金属环
    tag(add(tubeX(MOUNT_R + 1.5, 3), matMetal, 1.2), 'body')

    // ── 镜头（沿 -x 伸出）────────────────────────────────────
    // 整组放在 lensGroup 里，原点在卡口面：改焦距时沿 x 缩放即可伸缩
    lensGroup = new THREE.Group()
    scene!.add(lensGroup)

    const profile: Array<[number, number]> = [
        [30.5, 0],
        [32.4, 1.6],
        [34.5, 5.2],
        [34.5, 19.5],
        [33.0, 21.2],
        [33.0, 30.5],
        [34.4, 32.2],
        [34.4, 40.6],
        [32.0, 43.2],
        [30.4, 44.3],
    ]
    const pts = profile.map(([r, a]) => new THREE.Vector2(r, a))
    const barrelGeo = new THREE.LatheGeometry(pts, 56)
    barrelGeo.rotateZ(-Math.PI / 2) // 旋转体轴 Y → X
    const barrel = new THREE.Mesh(barrelGeo, matLens)
    barrel.position.x = -LENS_L
    tag(barrel, 'lens')
    lensGroup.add(barrel)
    disposables.push(barrelGeo)

    // 变焦环 / 对焦环：橡胶质感，略粗一圈
    tag(addLens(tubeX(LENS_R + 0.9, 14.3), matRubber, -5.2 - 7.1), 'lens')
    tag(addLens(tubeX(LENS_R - 0.3, 8.4), matRubber, -32.2 - 4.2), 'lens')

    // 前端装饰环 + 平的前镜片 + 内圈遮光
    tag(addLens(tubeX(24.5, 0.6), matMetal, -43.4), 'lens')

    const glass = new THREE.Mesh(new THREE.CircleGeometry(20.4, 56), matGlass)
    glass.rotation.y = -Math.PI / 2
    glass.position.set(-43.25, 0, 0)
    tag(glass, 'lens')
    lensGroup.add(glass)

    const inner = new THREE.Mesh(new THREE.CylinderGeometry(21.2, 21.2, 2.6, 48, 1, true), matDark)
    inner.rotation.z = -Math.PI / 2
    inner.position.set(-41.8, 0, 0)
    tag(inner, 'lens')
    lensGroup.add(inner)

    // 七片光圈：一块带七边形孔的挡板，改 f 值时重建孔形
    aperture = new THREE.Mesh(new THREE.BufferGeometry(), matDark)
    aperture.rotation.y = -Math.PI / 2
    aperture.position.set(-24, 0, 0) // 放在镜筒中段，前后都能看到
    tag(aperture, 'lens')
    lensGroup.add(aperture)

    // 叶片缝隙：七条从孔边向外的细线，避免只有"一个多边形洞"
    seams = new THREE.LineSegments(new THREE.BufferGeometry(), matSeam)
    seams.position.z = 0.15
    aperture.add(seams)
    updateAperture(props.aperture)
    updateLens(props.focal)

    // 传感器：机身内部，面向 -x
    const sensor = tag(new THREE.Mesh(new THREE.PlaneGeometry(SENS_W, SENS_H), matSensor), 'sensor')
    sensor.rotation.y = -Math.PI / 2
    sensor.position.set(SENS_X, 0, 0)
    scene!.add(sensor)
    sensorMesh = sensor

    // 传感器边框
    const frame = tag(new THREE.Mesh(new THREE.TorusGeometry(13.6, 0.7, 8, 4), matMetal), 'sensor')
    frame.rotation.y = Math.PI / 2
    frame.position.set(SENS_X + 0.6, 0, 0)
    scene!.add(frame)
    frameMesh = frame
}

// ── 光路：物面 → 镜头 → 传感器（距离压缩显示，角度保持真实）──────
let raysGroup: THREE.Group | null = null
const showRays = ref(true)

/** 显示用物距：把真实 u 压到 60–180mm，否则物面会跑到画布外 */
const MAP_A = 320 // 物距映射的渐近幅度（毫米）：越大，物面离镜头越远
const mapX = (u: number) => 60 + MAP_A * (1 - Math.exp(-u / 800))
const uDisp = computed(() => mapX(props.distance))

/** 景深远平面在画布上的 x（与 buildRays 里 ×2 放大保持一致） */
function dofFarX(): number {
    const u = props.distance
    const near = props.near > 0 ? props.near : u
    const far = props.far > u ? props.far : u
    const mid = (mapX(near) + mapX(far)) / 2
    return -(mid + (mapX(far) - mid) * 2)
}

function buildRays() {
    if (!scene) return
    if (raysGroup) {
        scene.remove(raysGroup)
        raysGroup.traverse((o) => {
            const m = o as THREE.Mesh
            if (m.geometry) m.geometry.dispose()
        })
    }
    raysGroup = new THREE.Group()
    raysGroup.visible = showRays.value
    scene.add(raysGroup)

    const d = uDisp.value
    const k = d / SENS_X // 物面 / 像面 比例
    const ow = (SENS_W * k) / 2
    const oh = (SENS_H * k) / 2
    const matLine = new THREE.LineBasicMaterial({ color: 0x2b74d4, transparent: true, opacity: 0.5 })

    const rect = [
        new THREE.Vector3(-d, -oh, -ow),
        new THREE.Vector3(-d, oh, -ow),
        new THREE.Vector3(-d, oh, ow),
        new THREE.Vector3(-d, -oh, ow),
        new THREE.Vector3(-d, -oh, -ow),
    ]
    raysGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(rect), matLine))

    // 四条主光线：物面角 → 前镜片 → 像面角（上下左右都翻转）
    // 顺序必须首尾相接成环，否则四棱台的两条边会交叉成"蝴蝶结"
    const corners: Array<[number, number, number, number]> = [
        [-oh, -ow, SENS_H / 2, SENS_W / 2],
        [-oh, ow, SENS_H / 2, -SENS_W / 2],
        [oh, ow, -SENS_H / 2, -SENS_W / 2],
        [oh, -ow, -SENS_H / 2, SENS_W / 2],
    ]
    const BEND_X = -LENS_L // 光线在前镜片处折向像面
    for (const [oy, oz, sy, sz] of corners) {
        const len = Math.hypot(oy, oz)
        const pts = [
            new THREE.Vector3(-d, oy, oz),
            new THREE.Vector3(BEND_X, (oy / len) * GLASS_R, (oz / len) * GLASS_R),
            new THREE.Vector3(SENS_X, sy, sz),
        ]
        raysGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), matLine))
    }

    // 视角弧：画在物面前方（离物面近），双端实心箭头，不写数值
    if (raysGroup) {
        const rg: THREE.Group = raysGroup
        const matArrow = new THREE.MeshBasicMaterial({ color: 0x2b74d4, side: THREE.DoubleSide })
        const halfH = Math.atan(SENS_W / 2 / SENS_X) // 水平半视场角
        // 弧的圆心放在镜头光心，半径取到物面前 86% 处：两端正好落在光锥边缘上
        const R = (d + BEND_X) * 0.97
        // axis='z' 画在水平面（横向视角），axis='y' 画在竖直面（纵向视角）
        const drawArc = (axis: 'z' | 'y', half: number) => {
            const n = 24
            const at = (a: number) =>
                axis === 'z'
                    ? new THREE.Vector3(BEND_X - R * Math.cos(a), 0, R * Math.sin(a))
                    : new THREE.Vector3(BEND_X - R * Math.cos(a), R * Math.sin(a), 0)
            const pts: THREE.Vector3[] = []
            for (let i = 0; i <= n; i++) pts.push(at(-half + (2 * half * i) / n))
            rg.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), matLine))

            // 端点箭头：沿切线方向的小三角
            const head = (a: number, dir: number) => {
                const p = at(a)
                const t =
                    axis === 'z'
                        ? new THREE.Vector3(Math.sin(a), 0, Math.cos(a))
                        : new THREE.Vector3(Math.sin(a), Math.cos(a), 0)
                const nrm =
                    axis === 'z'
                        ? new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
                        : new THREE.Vector3(Math.cos(a), Math.sin(a), 0)
                const L = 7
                const W = 2.6
                // 实心三角箭头
                const tri = new THREE.BufferGeometry().setFromPoints([
                    p.clone().addScaledVector(t, dir * L),
                    p.clone().addScaledVector(nrm, W),
                    p.clone().addScaledVector(nrm, -W),
                ])
                tri.setIndex([0, 1, 2])
                rg.add(new THREE.Mesh(tri, matArrow))
            }
            head(-half, -1)
            head(half, 1)
        }
        drawArc('z', halfH)
        ARC_ANCHOR.hzw = new THREE.Vector3(BEND_X - R * Math.cos(halfH), 0, R * Math.sin(halfH))
    }

    // 景深体：近点/远点两片半透明面，夹出"只有这段清晰"的区间
    // 方向压缩后 940–1068mm 只差几个毫米，画面上放大 3 倍才看得见（示意，非等比）
    if (props.near > 0 && props.far > props.near) {
        const dx = mapX
        const mid = (dx(props.near) + dx(props.far)) / 2
        const plane = (u: number) => {
            const x = -(mid + (dx(u) - mid) * 2)
            const s = Math.abs(x) / SENS_X
            const w = (SENS_W * s) / 2
            const h = (SENS_H * s) / 2
            return { x, w, h }
        }
        const n = plane(props.near)
        const f = plane(props.far)
        const matBand = new THREE.MeshBasicMaterial({
            color: 0xd98a00,
            transparent: true,
            opacity: 0.08,
            side: THREE.DoubleSide,
            depthWrite: false,
        })
        for (const p of [n, f]) {
            const g = new THREE.PlaneGeometry(p.w * 2, p.h * 2)
            const m = new THREE.Mesh(g, matBand)
            m.position.set(p.x, 0, 0)
            m.rotation.y = Math.PI / 2
            raysGroup.add(m)
        }
        // 只画四条棱，不画整圈矩形，否则会和物面矩形叠成一个"箱子"
        const matAmber = new THREE.LineBasicMaterial({ color: 0xd98a00, transparent: true, opacity: 0.55 })
        for (const [sy, sz] of [
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
        ]) {
            const pts = [
                new THREE.Vector3(n.x, sy * n.h, sz * n.w),
                new THREE.Vector3(f.x, sy * f.h, sz * f.w),
            ]
            raysGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), matAmber))
        }
        // 尺寸标注：两个临界平面下缘各引一条垂线，底部用一条水平线连起来
        const yEnd = -Math.max(n.h, f.h) - 30
        for (const p of [n, f]) {
            raysGroup.add(
                new THREE.Line(
                    new THREE.BufferGeometry().setFromPoints([
                        new THREE.Vector3(p.x, -p.h, 0),
                        new THREE.Vector3(p.x, yEnd, 0),
                    ]),
                    matAmber,
                ),
            )
        }
        raysGroup.add(
            new THREE.Line(
                new THREE.BufferGeometry().setFromPoints([
                    new THREE.Vector3(n.x, yEnd, 0),
                    new THREE.Vector3(f.x, yEnd, 0),
                ]),
                matAmber,
            ),
        )
        // 尺寸线两端的 45° 短斜线（工程制图习惯）
        for (const p of [n, f]) {
            raysGroup.add(
                new THREE.Line(
                    new THREE.BufferGeometry().setFromPoints([
                        new THREE.Vector3(p.x - 6, yEnd - 6, 0),
                        new THREE.Vector3(p.x + 6, yEnd + 6, 0),
                    ]),
                    matAmber,
                ),
            )
        }
        ARC_ANCHOR.dof = new THREE.Vector3((n.x + f.x) / 2, yEnd, 0)
    }

    // 两个锥体的半透明面：物方锥（物面 → 前镜片）与像方锥（前镜片 → 像面）
    const objPts = corners.map(([oy, oz]) => new THREE.Vector3(-d, oy, oz))
    const ring = corners.map(([oy, oz]) => {
        const len = Math.hypot(oy, oz)
        return new THREE.Vector3(BEND_X, (oy / len) * GLASS_R, (oz / len) * GLASS_R)
    })
    const senPts = corners.map(([, , sy, sz]) => new THREE.Vector3(SENS_X, sy, sz))

    raysGroup.add(cone(objPts, ring, 0.07))
    raysGroup.add(cone(ring, senPts, 0.12))
}

/** 用 8 个顶点拼一个四棱台（两端各 4 点，顺序一致） */
function cone(a: THREE.Vector3[], b: THREE.Vector3[], opacity: number): THREE.Mesh {
    const pos: number[] = []
    for (let i = 0; i < 4; i++) {
        const a0 = a[i], a1 = a[(i + 1) % 4]
        const b0 = b[i], b1 = b[(i + 1) % 4]
        pos.push(a0.x, a0.y, a0.z, a1.x, a1.y, a1.z, b1.x, b1.y, b1.z)
        pos.push(a0.x, a0.y, a0.z, b1.x, b1.y, b1.z, b0.x, b0.y, b0.z)
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    const mat = new THREE.MeshBasicMaterial({
        color: 0x2b74d4,
        transparent: true,
        opacity,
        side: THREE.DoubleSide,
        depthWrite: false,
    })
    const mesh = new THREE.Mesh(geo, mat)
    mesh.renderOrder = 2
    return mesh
}

function toggleRays() {
    showRays.value = !showRays.value
    // 打开光路时顺带打开透视，否则光线会被机身挡住
    if (showRays.value && !transparentShell.value) toggleShell()
    if (raysGroup) raysGroup.visible = showRays.value
    draw()
}

/** 七边形内孔的光圈挡板 */
function apertureGeometry(rIn: number): THREE.BufferGeometry {

    const outer = 25
    const shape = new THREE.Shape()
    shape.absarc(0, 0, outer, 0, Math.PI * 2, false)

    const hole = new THREE.Path()
    const n = 7
    for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2 + Math.PI / 2
        const x = Math.cos(a) * rIn
        const y = Math.sin(a) * rIn
        if (i === 0) hole.moveTo(x, y)
        else hole.lineTo(x, y)
    }
    shape.holes.push(hole)
    return new THREE.ShapeGeometry(shape, 48)
}

/** f 值 → 孔径。真实孔径太小（18/4.5≈4mm）看不见，这里做视觉放大 */
function updateAperture(n: number) {
    if (!aperture) return
    const rIn = Math.max(5.5, 16.5 - (n - 4.5) * 3.6)
    apertureGeo?.dispose()
    apertureGeo = apertureGeometry(rIn)
    aperture.geometry = apertureGeo

    // 叶片缝隙：七个顶点各拉一条到外缘的线
    if (seams) {
        const pts: THREE.Vector3[] = []
        for (let i = 0; i < 7; i++) {
            const a = (i / 7) * Math.PI * 2 + Math.PI / 2
            pts.push(new THREE.Vector3(Math.cos(a) * rIn, Math.sin(a) * rIn, 0))
            pts.push(new THREE.Vector3(Math.cos(a) * 24.4, Math.sin(a) * 24.4, 0))
        }
        seams.geometry.dispose()
        seams.geometry = new THREE.BufferGeometry().setFromPoints(pts)
    }
    draw()
}

/** 焦距 → 镜筒伸缩：18mm 伸出最多，45mm 收回 */
function updateLens(f: number) {
    if (!lensGroup) return
    const t = Math.min(Math.max((f - 18) / (45 - 18), 0), 1)
    lensGroup.scale.x = 1.22 - 0.22 * t
    draw()
}

watch(() => props.focal, (v) => updateLens(v))
watch(() => props.aperture, (v) => updateAperture(v))
watch(() => props.distance, () => buildRays())
watch(() => [props.near, props.far], () => buildRays())
// 参数变了，取景也跟着变（否则景深平面会被裁掉）
watch(() => [props.distance, props.near, props.far], () => resize())

// ── 渲染循环 ───────────────────────────────────────────────────
function resize() {
    if (!renderer || !camera || !canvas.value) return
    const el = canvas.value
    const w = el.clientWidth || 800
    const h = el.clientHeight || 320
    if (w === 0 || h === 0) return

    size.value = { w, h }
    renderer.setSize(w, h, false)

    const aspect = w / h
    // 按内容取景：先算当前参数下真正的横向跨度（物面 / 景深远平面 / 机身右缘），
    // 再让竖向视野恰好装得下 —— 任何窗口比例、任何光圈都不裁边
    const farX = dofFarX()
    const needLeft = Math.min(-uDisp.value - 70, farX - 70)
    const needRight = 100
    const spanX = needRight - needLeft
    // 竖屏窄画布（手机）下 aspect 很小，按内容装下会把模型缩成一团，
    // 所以给 vh 加个上限：允许裁掉一点光路远端，保证机身和光锥看得清
    const maxVh = w < 520 ? 520 : Infinity
    const vh = Math.min(Math.max(spanX / aspect, 330), maxVh)
    camera.left = (-vh * aspect) / 2
    camera.right = (vh * aspect) / 2
    camera.top = vh / 2
    camera.bottom = -vh / 2
    camera.updateProjectionMatrix()
    camera.lookAt((needLeft + needRight) / 2, 14, 0)
    draw()
}

function draw() {
    if (!renderer || !scene || !camera) return

    // 拆解动画：每帧向目标靠近 12%
    const target = exploded.value ? 1 : 0
    if (Math.abs(explodeT - target) > 0.001) {
        explodeT += (target - explodeT) * 0.12
        if (lensGroup) lensGroup.position.x = -explodeT * 26
        if (sensorMesh) sensorMesh.position.x = SENS_X + explodeT * 46
        if (frameMesh) frameMesh.position.x = SENS_X + 0.6 + explodeT * 46
    }

    renderer.render(scene, camera)
    placeLabels()
}

function placeLabels() {
    if (!camera || !canvas.value) return
    const { w, h } = size.value
    const v = new THREE.Vector3()

    // 拆解时零件位置已变，不再画引线（点了哪个部件就单独显示）
    if (explodeT > 0.15 && !selected.value) {
        placed.value = []
        return
    }

    const list = selected.value ? LABELS.filter((l) => l.key === selected.value) : LABELS
    // θ/2 与景深只属于光路，光路关掉就一起收起
    const shown = showRays.value
        ? list
        : list.filter((l) => l.key !== 'hzw' && l.key !== 'vtw' && l.key !== 'dof' && l.key !== 'fov')

    placed.value = shown.map((l) => {
        v.copy(ARC_ANCHOR[l.key] ?? l.p).project(camera!)
        const ax = (v.x * 0.5 + 0.5) * w
        const ay = (-v.y * 0.5 + 0.5) * h
        const lx = Math.min(Math.max(l.slot[0] * w, 54), w - 54)
        const ly = Math.min(Math.max(l.slot[1] * h, 18), h - 18)
        // 两段式引线：45° 斜线 + 水平肩线（转折恒为钝角，不会出现锐角）
        // 标签都放在图外（边距里），所以引线会走出画面边界
        const half = 30
        const gap = 8
        const ex = lx + (ax >= lx ? -half - gap : half + gap) * 0.55
        const shoulderY = ly
        const dy = Math.abs(shoulderY - ay)
        const dx = Math.min(dy, Math.abs(ex - ax) - 12)
        const kneeX = ax + (ex >= ax ? dx : -dx)
        const d = `M ${ax.toFixed(1)} ${ay.toFixed(1)} L ${kneeX.toFixed(1)} ${shoulderY.toFixed(1)} L ${ex.toFixed(1)} ${shoulderY.toFixed(1)}`
        return {
            key: l.key,
            sym: l.sym,
            text: labelText(l),
            ax,
            ay,
            lx,
            ly,
            d,
            tone: l.tone,
        }
    })
}

function animate() {
    raf = requestAnimationFrame(animate)
    draw()
}

// ── 透视：整台相机半透明，露出内部结构 ────────────────────────
function toggleShell() {
    transparentShell.value = !transparentShell.value
    const on = transparentShell.value
    for (const m of shellMats) {
        m.transparent = on
        m.opacity = on ? 0.16 : 1
        // 关掉深度写入，否则前面的壳会挡住里面的光圈和传感器
        m.depthWrite = !on
        m.needsUpdate = true
    }
    emit('toggle', on, exploded.value)
    draw()
}

// ── 拆解：镜头前移、传感器后移，露出内部 ──────────────────────
function toggleExplode() {
    exploded.value = !exploded.value
    if (exploded.value) {
        selected.value = null
        // 拆解时关掉光路：零件已散开，光锥会横穿零件，反而看不清
        if (showRays.value) {
            showRays.value = false
            if (raysGroup) raysGroup.visible = false
        }
    }
    emit('toggle', transparentShell.value, exploded.value)
    draw()
}

defineExpose({ toggleShell, toggleExplode, toggleRays })

onMounted(() => {
    const el = canvas.value!
    const w = el.clientWidth || 800
    const h = el.clientHeight || 320

    renderer = new THREE.WebGLRenderer({ canvas: el, antialias: true, alpha: true, preserveDrawingBuffer: true })
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.setSize(w, h, false)
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.18

    el.addEventListener('pointerdown', pick)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerleave', clearHover)
    el.style.cursor = 'default'

    scene = new THREE.Scene()

    // 环境贴图（程序生成，无外部文件）：给金属和玻璃提供反射
    const pmrem = new THREE.PMREMGenerator(renderer)
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
    scene.environment = env
    pmrem.dispose()

    const aspect = w / h
    camera = new THREE.OrthographicCamera((-VIEW_H * aspect) / 2, (VIEW_H * aspect) / 2, VIEW_H / 2, -VIEW_H / 2, 1, 2000)
    // 3/4 视角：从右前上方看，光轴朝屏幕左
    camera.position.set(-182, 76, 150)
    camera.lookAt(-141, 14, 0)

    // 灯光
    scene.add(new THREE.AmbientLight(0xffffff, 0.62))
    const key = new THREE.DirectionalLight(0xffffff, 2.1)
    key.position.set(180, 220, 160)
    scene.add(key)
    const fill = new THREE.DirectionalLight(0xdfe6f5, 0.8)
    fill.position.set(-200, 60, -120)
    scene.add(fill)
    const rim = new THREE.DirectionalLight(0xffffff, 0.9)
    rim.position.set(-60, -120, -160)
    scene.add(rim)

    buildCamera()
    buildRays()

    ro = new ResizeObserver(() => resize())
    ro.observe(el)
    resize()
    animate()
})

onBeforeUnmount(() => {
    cancelAnimationFrame(raf)
    ro?.disconnect()
    canvas.value?.removeEventListener('pointerdown', pick)
    canvas.value?.removeEventListener('pointermove', move)
    canvas.value?.removeEventListener('pointerleave', clearHover)
    clearHighlight()
    clearHover()
    for (const d of disposables) d.dispose()
    matBody.dispose()
    matGrip.dispose()
    matMetal.dispose()
    matDark.dispose()
    matRubber.dispose()
    matGlass.dispose()
    matSensor.dispose()
    renderer?.dispose()
})
</script>

<template>
    <div class="model" :class="{ xray: transparentShell }">
        <canvas ref="canvas" class="stage"></canvas>

        <svg class="overlay" :viewBox="`0 0 ${size.w} ${size.h}`" preserveAspectRatio="none">
            <g v-for="l in placed" :key="l.key">
                <path class="leader" :class="l.tone" :d="l.d" />
                <circle class="dot" :class="l.tone" :cx="l.ax" :cy="l.ay" r="2.4" />
            </g>
        </svg>

        <div
            v-for="l in placed"
            :key="l.key + '-box'"
            :class="['tag', l.tone, { on: selected === l.key }]"
            :style="{ left: l.lx + 'px', top: l.ly + 'px' }"
            @click.stop="pickLabel(l.key)"
            @mouseenter="hoverTag(l.key)"
            @mouseleave="clearTagHover()"
        >
            <i v-if="l.sym">{{ l.sym }}</i>
            <span>{{ l.text }}</span>
        </div>

        <div v-if="info" class="partCard">
            <h5>{{ info.title }}</h5>
            <p v-for="line in info.lines" :key="line">{{ line }}</p>
        </div>
    </div>
</template>

<style scoped>
.model {
    position: relative;
    width: 100%;
    flex: 1 1 auto;
    min-height: 420px;
    height: 100%;
    overflow: hidden;
}

.stage {
    display: block;
    width: 100%;
    height: 100%;
    cursor: default;
}

.overlay {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    pointer-events: none;
}

.leader {
    fill: none;
    stroke: #c7c7cc;
    stroke-width: 1;
}

.leader.amber {
    stroke: #e0a24a;
}

.dot {
    fill: #b0b0b8;
}

.dot.amber {
    fill: #d98a00;
}

.tag {
    position: absolute;
    display: flex;
    align-items: baseline;
    gap: 4px;
    padding: 2px 7px;
    border: 1px solid var(--border);
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.9);
    font-size: 11px;
    line-height: 1.5;
    color: var(--text);
    white-space: nowrap;
    transform: translate(-50%, -50%);
    pointer-events: auto;
    cursor: pointer;
    backdrop-filter: blur(4px);
}

.tag.amber {
    border-color: #f0c98e;
    background: rgba(255, 248, 236, 0.94);
    color: #a5640a;
}

.tag i {
    font-family: KaTeX_Math, 'Times New Roman', serif;
    font-style: italic;
    font-size: 12px;
    color: #6e6e73;
}

/* 选中部件的说明卡：浮在画布左下角 */
.partCard {
    position: absolute;
    left: 12px;
    bottom: 12px;
    max-width: 240px;
    padding: 12px 14px;
    border-radius: 12px;
    background: rgb(255 255 255 / 0.94);
    border: 1px solid var(--border);
    box-shadow: 0 10px 30px rgb(0 0 0 / 0.1);
    backdrop-filter: blur(8px);
}

.partCard h5 {
    margin: 0 0 6px;
    font-size: 13px;
    font-weight: 600;
    color: var(--text);
}

.partCard p {
    margin: 0;
    font-size: 11.5px;
    line-height: 1.65;
    color: #6e6e73;
    font-variant-numeric: tabular-nums;
}

.partCard .tip {
    display: block;
    margin-top: 6px;
    font-size: 10.5px;
    color: var(--dim);
}

@media (max-width: 900px) {
    .model {
        min-height: 300px;
    }
}
</style>
