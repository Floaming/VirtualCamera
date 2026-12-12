# VirtualCamera 复现计划

> 从 `D:\Code\VirtualCamera\demo02`（旧项目，Vue 3 + Vite 1 + 全局 opencv.js + 已下线后端）重写为一个可维护的虚拟相机 / 图像处理学习项目。
> 本文档是活文档：每当一个里程碑完成，更新 §2 状态表与 §12 变更记录。

---

## 0. 怎么用这份文档

- 每次开始工作前：看 §2 状态，确认下一步是什么。
- 每完成一个里程碑：跑完它的「验收」，勾掉复选框，提交，更新 §12。
- 遇到诡异 bug：先查 §10 排查手册，大多数坑已经踩过一遍。

---

## 1. 目标

1. **学会**：Vue 3 + TypeScript + Vite 的现代前端工程；OpenCV.js 的图像处理；浏览器里的实时视频管线。
2. **做出来**：一个能把「图片 / 摄像头 / 视频」送进同一条算法流水线、并且能标定尺寸的网页工具。
3. **告别旧项目的病**：算法逻辑散落在组件里、参数与算法不同步、Mat 内存泄漏、加一个算法要改五个文件。

---

## 2. 状态

| 里程碑 | 内容 | 状态 |
|---|---|---|
| M0 | 骨架 + OpenCV 冒烟（图变灰） | ✅ `c62e363` |
| M1 | 算子表 + 流水线 + 自检页 | ✅ `1250272` / `2e75f6c` |
| M1.5 | 轮廓算子（数组型对象释放 + 数据通道） | ✅ `497f364` |
| M2 | 图片工作台（载入 / 算子链 / 运行 / 日志） | ✅ `0d30e51` / `1727a6a` |
| M3a | schema 驱动的参数面板 + 自动重跑 | ✅ 已落盘验收 |
| M3b | 撤销/重做（历史栈）+ 配置持久化 | 🟡 会话保住了（内存 store），撤销/重做未做 |
| M4 | 视频与摄像头（限帧 / 内存仪表） | ⬜ 未开始 |
| M5 | 标定与尺寸测量 | ✅ 相机页 + 工作台比例尺（见 §6-M5） |
| — | 频域页（FFT / 滤波 / 陷波）※ 计划外新增 | ✅ `a4163da` 起 |
| — | 相机页 3D 立体 + 2D 剖面 ※ 计划外新增 | ✅ 含 KaTeX 公式与符号表 |
| M6 | 工程化（测试 / Worker / 构建 / 部署） | 🟡 `pnpm build` 已通过；测试仍为 0，Worker/部署未做 |

### 当前待办（下一步做什么）

1. 提交工作区里的清理改动（删 HelloWorld / icons.svg / 两个无用导出 / `@techstark/opencv-js`）
2. **拆 Camera chunk**：`871.59 kB / gzip 234.55 kB`，three.js 应改成动态 import（剖面模式不需要它）
3. **补 Vitest**：`measure` / `camera` / `contours` / `threshold` / `equalize` / FFT 往返，都是纯函数
4. `public/img/frostmoon.png` 4.9MB → 转 WebP 或限宽 1200px
5. 之后才是 M4 视频、频域竖条噪声、工作台导出 CSV

---

## 3. 环境

| 项 | 版本 / 值 |
|---|---|
| 仓库 | `D:\Code\VirtualCamera\VirtualCamera`（独立 git 仓库，`demo02` 是兄弟目录、不在仓库内） |
| Node | v24.15.0 |
| 包管理 | pnpm 9.13.2 |
| Vite | 8.3.6（rolldown 预打包） |
| Vue | 3.5.44 |
| TypeScript | ~6.0.3 |
| OpenCV | `@techstark/opencv-js` 4.12.0-release.1（已安装，但**当前实际加载的是** `public/opencv/opencv.js`） |
| Dev server | `pnpm dev` → http://localhost:5173 |

**运行时依赖只有 `vue` + `@techstark/opencv-js`。** Pinia、vue-router 均未安装——按需引入，见 §12 决策。

**OpenCV 的加载方式（重要）**：不走 npm import，而是把单文件构建拷进 `public/opencv/opencv.js`，用 `index.html` 里的 `<script src="/opencv/opencv.js"></script>` 加载，代码里读全局 `window.cv`。

理由：10MB 的内嵌 wasm 交给打包器处理会引入模块互操作问题，且实例是否唯一难以确认。走静态脚本后 `window.cv` 可以在 Console 直接检查，问题排查成本大幅下降。

---

## 4. 架构

三层，单向依赖：

```
UI 层        src/views/**  src/components/**
             只碰 DOM、只调 store 和 vision 的公开函数
   ↓
应用层        src/stores/**（Pinia，M3b/M4 引入）
             配置（持久化）+ 运行时状态（不持久化）
   ↓
视觉内核      src/vision/**（纯 TypeScript，零 Vue 依赖）
             算法、流水线、内存管理
```

### 铁律

`src/vision/**` 里**不许出现**：`defineStore`、`ref`、`computed`、`.vue` 导入、`document`（`sources.ts` 例外，它专门负责取帧）。

违反这条的后果：内核无法单测、无法搬进 Web Worker、无法复用。这是整个重构最重要的约束。

---

## 5. 目录结构（当前）

```
VirtualCamera/
├── public/
│   ├── img/zidane.jpg              人像测试图（来自旧项目）
│   ├── img/pills.jpg               药片 + 硬币测试图（M1.5 起，标定也用）
│   └── opencv/opencv.js            10MB 单文件 OpenCV（进 git，见 §12）
├── src/
│   ├── vision/                     ← 纯 TS 内核
│   │   ├── cv.ts                   getCv()：拿到已就绪的 cv 对象（唯一入口）
│   │   ├── types.ts                OpField / OpDef / Step / Ctx
│   │   ├── pipeline.ts             runPipeline()：顺序执行 + Mat 生命周期 + ctx 数据通道
│   │   ├── sources.ts              （M4）帧源抽象：图片 / 摄像头 / 视频文件
│   │   ├── measure.ts              （M5）标定与尺寸计算
│   │   └── ops/
│   │       ├── index.ts            注册表：OPS / OPS_BY_ID / defaultParams
│   │       ├── gray.ts
│   │       ├── blur.ts
│   │       ├── threshold.ts        含 Otsu（auto 开关）
│   │       ├── canny.ts
│   │       ├── contours.ts         输出标注图 + ctx.data.contours
│   │       └── ensure.ts           ensureGray()：单通道转换的共用逻辑
│   ├── stores/                     （M3b/M4）settings 持久化 + workspace 运行时
│   ├── components/
│   │   ├── CanvasViewer.vue        画布显示 + 像素坐标换算（命令式，defineExpose）
│   │   └── OpForm.vue              参数面板（由 fields 生成）
│   ├── views/
│   │   ├── Workbench.vue           图片工作台（当前唯一页面）
│   │   ├── Pipeline.vue            （M3b）算法配置
│   │   ├── Video.vue               （M4）视频与摄像头
│   │   └── Calibration.vue         （M5）标定与测量
│   ├── App.vue                     当前：只挂 Workbench
│   ├── style.css                   全局 token（Apple-light 皮肤）
│   └── main.ts
├── _probe/                         脚手架产物/交互脚本/待落盘代码（未进 git 的部分需自行清理）
└── PLAN.md                         本文档
```

---

## 6. 里程碑

### M0 ✅ 骨架 + OpenCV 冒烟（`c62e363`）

- 产出：`src/vision/cv.ts`、`App.vue`（图 → 灰度 → 画布）
- 验收：✅ 变灰成功；✅ 日志显示 OpenCV 版本；✅ Console 无红字；✅ 连点 20 次 wasm 堆不涨

### M1 ✅ 算子表 + 流水线（`1250272`、`2e75f6c`）

- 产出：`types.ts`、`ops/*`（gray / blur / threshold / canny）、`pipeline.ts`、自检页
- 验收：
  - [x] 四组全部出耗时，画布停在边缘图
  - [x] 日志 `堆 A→B MB` 两数相等
  - [x] 负面测试：`k: 4` 报「必须是正奇数」；`op: 'xxx'` 报「未知算子」
  - [x] 连点 20 次堆不涨
- 追加重构（`2e75f6c`）：抽出 `ensureGray`、`threshold`/`canny` 用 `try/finally` 收尾、自检每个 case 独立 try（一组失败不拖累其它组）

### M1.5 ✅ 轮廓算子 + 数据通道（`497f364`）

- 产出：`ops/contours.ts`、`pipeline` 的 `ctx` 第四参、`Ctx { data, log }`
- 关键决策：**算子只能返回 Mat，附加数据走 `ctx.data`**（见 §12）
- 踩到的坑：`MatVector.get(i)` 每次返回新句柄，必须单独 `delete`
- 验收：
  - [x] 药片图检出 6 个轮廓（含硬币），图上绿框 + 编号
  - [x] `ctx.data.contours` 拿到 `{x,y,w,h,area,perimeter}`
  - [x] 忘加二值化时报「轮廓检测需要二值图」
- 顺带修正：二值化从 `contours` 内部拆出去，`threshold` 增加 `auto`（Otsu）开关——避免两个阈值参数打架

### M2 ✅ 图片工作台（`0d30e51`、`1727a6a`）

- 产出：`views/Workbench.vue`、`components/CanvasViewer.vue`、全局 token 皮肤
- 关键决策：**原图存在一张非 DOM 的 canvas 里，每次运行都重新 `imread`**，永不覆盖原图
- 关键决策：**撤销不用"覆盖 canvas"，用"原图 + 步骤栈重放"**
- 验收：
  - [x] 载入本地图片 / URL / 拖拽三种入口
  - [x] 加算子 → 运行 → 结果出图
  - [x] 上移 / 下移 / 删除 / 清空 / 看原图
  - [x] 窗口缩放不变形
  - [x] 失败时顶栏红字（不弹 alert、不炸控制台）
- 修掉的 bug（`1727a6a`）：`runPipeline` 抛错时 `src` Mat 泄漏
- 未做：保存/下载图片（挪到 M6 一起做导出）

### M3a ✅ schema 驱动的参数面板

- 目标：删掉旧 `Algo.vue` 800 行手写表单
- 产出：
  - `components/OpForm.vue`：按 `fields` 渲染 number / bool / select
  - `types.ts`：`OpField` 增 `step?`
  - `Workbench.vue`：步骤可展开、参数可改、**改完自动重跑**（watch deep + 200ms 防抖 + busy/queued 重入保护）
- 关键：**参数默认值只存在于 `OpDef.fields[].def`**，表单读它、运行时读它、持久化也读它
- 验收：
  - [ ] 载入药片图 → 加「二值化」→ 不用点按钮，自动出结果，顶栏有耗时
  - [ ] 点开该步改阈值 125 → 60，图随改而变
  - [ ] 加「轮廓」→ 自动跑，顶栏出现 `N 个轮廓`
  - [ ] 把轮廓上移到二值化之前 → 自动重跑 → 顶栏报「需要二值图」
  - [ ] 高斯模糊核大小步进为 2（1,3,5…）
  - [ ] 手动输入偶数 4 → 报「必须是正奇数」，图不变
  - [ ] 删除中间一项 → 展开态跟着目标走
  - [ ] 清空 → 回到原图
- 提交：`feat(web): schema-driven op params with auto rerun`

### M3b 🟡 撤销/重做 + 配置持久化

- 目标：Ctrl+Z / Ctrl+Shift+Z；关掉页面再打开，算子链与参数还在
- 待先回答的设计题：**什么算子算"一步"**（每次参数变化都记一步？连续输入合并成一步？只在聚焦/失焦时记？）
- 产出：`stores/workspace.ts`（历史栈）、`stores/settings.ts`（localStorage）、`main.ts` 装 Pinia
- 外部输入（localStorage）要用**严格版合并**：只接受 `fields` 里声明过的键，其余丢弃并 `console.warn`
- 验收：改 5 次参数 → Ctrl+Z 逐步回退 → Ctrl+Shift+Z 前进；刷新页面配置还在；手改 localStorage 加一个不存在的键不会崩

### M4 ⬜ 视频与摄像头

- 产出：`vision/sources.ts`（`FrameSource` 接口：`read(): Mat`、`stop()`）、`views/Video.vue`
- 必须处理（旧项目的三个病）：
  1. **每帧 new Mat 不 delete** → 改成常驻 Mat + `finally` 释放
  2. **rAF 60Hz 跑满** → 限帧（按 `runPipeline` 实际耗时自适应，或固定 30fps）
  3. **停流靠 `location.reload()`** → 走 `stop()` 清理轨道与计时器
- 加内存仪表：页面常显 `wasm 堆 MB` 与 `每帧耗时 ms`
- 验收：连续跑 5 分钟，堆稳定、无卡顿；停流后摄像头指示灯灭

### M5 ✅ 标定与尺寸测量

- 产出：`vision/measure.ts`、`views/Calibration.vue`
- **必须修正旧项目的公式错误**：

  ```
  旧（错）：widthActual = 宽像素数 × 像元尺寸/1000 × 工作距离 / (焦距 × 像元尺寸/1000)
                       化简后 = 宽像素数 × 工作距离 / 焦距   ← 量纲不是长度
  新（对）：真实尺寸(mm) = 像素数 × 像元尺寸(mm/px) × 工作距离(mm) / 焦距(mm)
          验算：681px × 0.005 mm/px × 100 mm / 50 mm = 6.81 mm
  ```

- **量尺寸用外接矩形，不要用 `contourArea`**：硬币在阈值 90 与 Otsu(95) 下面积差 34%，外接矩形都是 122×116
- 硬币标定实测：美国 quarter 直径 24.26mm ↔ 122px → 0.1989 mm/px
- 可继承的公式（旧 `camera.vue` 验算过是对的）：视场、景深（前景深 = F·r·(f+s)² / (f² + F·r·(f+s))，后景深分母取减）
- 验收：用已知直径的硬币标定，误差 < 5%
- **实际落地**：未单独做 `Calibration.vue`，功能并入两处 —— `views/Camera.vue`（参数页：每像素 mm/px + 传感器/光学/景深三张结果卡 + 3D 立体示意 + 2D 剖面 + 符号公式表）与 `views/Workbench.vue`（比例尺：计算 / 标定 / 两点标定 / 手动，四种来源同屏比较）

### M6 🟡 工程化

- Vitest 单测（内核纯 TS，可直接测）
- Web Worker + OffscreenCanvas（把 `vision/` 搬进去，`cv` 在新环境要重新初始化一份 wasm）
- 导出图片/视频、`pnpm build` + 预览、README、部署（GitHub Pages / 静态托管）
- 验收：`pnpm build` 产物能离线跑；单测全绿
- **当前进度**：`pnpm build` 已通过（约 1s），但 Vitest 仍为 0 个测试；Worker 与部署未做

---

## 7. 核心约定（算子契约）

这些是整套架构的价值所在，改代码前先对照：

| # | 约定 | 违反的后果 |
|---|---|---|
| 1 | `apply(cv, src, p, ctx)` **只返回新 Mat，绝不 delete 入参** | 入参属于调用者，删了就野指针 |
| 2 | 算子在内部临时创建的 Mat，**自己 `finally` 收尾** | 异常路径泄漏 |
| 3 | `runPipeline` 删它自己产生的中间产物，**最后一个交给调用方** | 调用方必须 `out.delete()` |
| 4 | 参数默认值**只写在 `OpDef.fields[].def`** | 散落多处必然错位（旧项目实证） |
| 5 | 算子 id 用**英文**，与 `label` 分离 | 旧项目拿中文名当 key，改文案就断 |
| 6 | 附加数据（轮廓列表等）写进 `ctx.data`，**不要塞进返回值** | 一个函数只能返回一个值，联合类型难用 |
| 7 | 需要特定输入格式的算子**自己断言**（如 contours 要求 8UC1 二值图） | 上游配错时静默算出垃圾 |
| 8 | 二值化只由 `threshold` 负责，**下游算子不许偷偷再切一次** | 两个阈值参数互相打架（旧项目实证） |

补充：

- 空流水线返回的就是入参本身，**不要 delete**（`if (r.out !== src) r.out.delete()`）
- `pipeline` 出错时会删掉它管的部分，然后 `throw` 继续上抛（不吞异常）
- 算子内部临时对象（如转灰度用的 `gray`）不归 pipeline 管

---

## 8. 参数与默认值（当前实现）

| 算子 | id | 参数 | 默认值 | 备注 |
|---|---|---|---|---|
| 灰度 | `gray` | — | — | 已是单通道则 `clone()` |
| 高斯模糊 | `blur` | `k` | 5（min 1 / max 31 / step 2） | 必须正奇数，否则抛错 |
| 二值化 | `threshold` | `auto` / `thres` | true / 125 | `auto` 开启时走 Otsu，`thres` 被忽略 |
| 边缘检测 | `canny` | `low` / `high` | 50 / 200 | `low >= high` 抛错 |
| 轮廓检测 | `contours` | `minArea` / `mode` | 500 / `external` | 只吃 8UC1 二值图 |

继承自旧项目的数值（M5 可能用）：亮度 alpha 1 / beta 10、分水岭 `DIST_L2` + maskSize 3、相机模拟 600×400。
旧项目的畸变校正内参矩阵、`guangQuan` 等硬编码数值保留在 `demo02` 里备查。

---

## 9. 旧项目问题清单（对照表）

| 旧项目的问题 | 新做法 |
|---|---|
| `About.vue` 1331 行 / `Algo.vue` 1126 行 | 拆成 vision（算法）+ stores（状态）+ components（展示） |
| `switch (中文算法名)` 在两个组件里各写一遍 | 算子表，一份实现 |
| 参数默认值写在 `data()`，读取时错位（`focalLength` 被赋 `workDistance`） | 默认值只在 `fields[].def` |
| 分水岭/相机模拟参数在 `save()` 里被注释，`message()` 却在读 | 参数与 schema 绑定，不存在"忘了写" |
| 每帧 `new cv.Mat()` 不释放 | 常驻 Mat + `finally` |
| 停摄像头 `location.reload()` | `FrameSource.stop()` |
| `Array.prototype.remove` 猴补丁 | 原生 `filter` |
| CDN + 全局 script 混用，离线即挂 | 本地 vendor + 依赖锁定 |
| `app.use(Cookie)`（js-cookie 不是 Vue 插件） | 不用插件式缓存 |
| 状态整体 dump 到 sessionStorage | Pinia 分离配置/运行时，只持久化配置 |
| 尺寸测量公式量纲错误 | §6-M5 的修正公式 |
| `face.xml` 不存在，人脸检测必失败 | M5 之后视需要，用 `opencvjs/haarcascade_frontalface_default.xml` |
| 1920 基准 rem + 绝对定位布局 | 常规 flex/grid + token（M2 起） |
| 错误处理靠 `alert()` | 错误落到顶栏状态行，异常在 UI 层转成数据 |

---

## 10. 排查手册

### 10.1 Promise 永远 pending（不成功、不失败、无报错）

**症状**：`await getCv()` 之后一行都不执行；页面可能直接卡死（微任务无限循环）。

**元凶**：被 `resolve` 的对象是 **thenable**。OpenCV 的 Emscripten Module 自带 `Module["then"]`，`resolve(module)` 会触发 Promise 的 thenable 展开，而它又把 Module 自己交回来 → 无限展开。

**修法**：

```ts
delete cv.then        // 落定之前摘掉
resolve(cv)
```

**一句话排查**：`typeof window.cv.then === 'function'` → 就是它。

### 10.2 改了代码但页面行为没变

前端最烦的一类问题，和真 bug 长得一样，但没有报错。

先验"现在跑的是什么"：

```js
import('/src/vision/cv.ts').then(m => console.log(m.getCv.toString()))
```

若确认是旧代码：关标签页（`Ctrl+W`）重开，或换带参数的 URL（`?t=99`）。`Ctrl+Shift+R` 有时不够。

### 10.3 量 wasm 内存

wasm 的内存**不在 JS 堆里**，`performance.memory` 看不到：

```js
cv.HEAPU8.buffer.byteLength / 1048576     // 单位 MB
```

正常约 256MB 且**不随处理次数增长**。增长说明 Mat 漏了。

### 10.4 OpenCV 初始化到底有没有好

```js
typeof window.cv          // 'object'
typeof window.cv.Mat      // 'function'
window.cv.calledRun       // true 表示 runtime 已跑过
```

`calledRun === true` 但 `Mat` 不存在 → 初始化中止（`ABORT`），换构建或查 Console 的 emscripten 报错。

### 10.5 TS 报「后续属性声明必须属于同一类型」

同一作用域里出现了**两个同名 `interface`**，TS 会做声明合并，属性类型冲突就报这个错。

报错指向的是**第一次**声明的位置，不是错的那处。`Ctrl+F` 搜 `interface Xxx` 数个数即可。

### 10.6 子组件改不了 `props`（`v-model` 直接绑 `props` 报错）

`props` 是只读的，`v-model="props.x"` 编译/运行都会失败。正确做法：`:value` 读 + `@input` 发 `emit`，父组件造新对象存回去。

### 10.7 设置 `canvas.width` 后图没了

`canvas.width = n` 会**重置整块位图**（像素清空、context 状态复位）。所以顺序必须是先设尺寸、再 `drawImage`，反过来画的东西会被抹掉。

### 10.8 同一个 Mat 被删两次

`cv.Mat.delete()` 后句柄失效，再 `delete` 会抛错或破坏堆。典型来源：空流水线时 `r.out === src`，调用方又分别删了两次。用 `if (r.out !== src)` 挡住。

---

## 11. 常用命令

```powershell
# 开发
cd D:\Code\VirtualCamera\VirtualCamera
pnpm dev                      # http://localhost:5173

# 类型检查 / 构建（M6）
pnpm vue-tsc --noEmit
pnpm build

# 提交（英文祈使句，type(scope): subject）
git add -A
git commit -m "feat(vision): add operator table and pipeline"
```

提交规范：

- 格式 `type(scope): subject`，全小写，不加句号，subject ≤ 50 字符
- 动词用祈使句：`add` / `fix` / `refactor` / `extract` / `simplify` / `guard` / `wire up`
- 一条提交只做一件事；细节放第二段（`-m` 写两次）

---

## 12. 决策与变更记录

### 决策

| 日期 | 决策 | 理由 |
|---|---|---|
| — | 只在 `VirtualCamera/` 子目录建仓库 | `demo02` 是旧项目，不该进版本库；兄弟目录天然隔离 |
| — | TypeScript | 内核要能被约束和单测；参数的形状必须显式 |
| — | 砍掉登录/用户/注册/统计/改密 | 旧项目这 5 页全靠已下线服务器（`175.27.215.95:8080`），复现无意义 |
| — | 算子表（`OpDef`）替代 `switch` | 加算法从改 5 处变成加 1 文件 + 1 行 |
| — | OpenCV 走 `public/opencv` 静态脚本而非 npm import | 绕开打包器与 wasm 互操作问题，`window.cv` 可诊断 |
| — | `public/opencv/opencv.js` 进 git | 学习项目优先"clone 即跑"，接受 10MB 仓库体积 |
| 11-26 | 算子附加数据走 `ctx.data`（`apply` 第四参） | 一个函数只能返回一个值；联合类型难用；ctx 还兼做日志 |
| 11-26 | 二值化归 `threshold`（含 Otsu），`contours` 只吃二值图 | 否则 M3 参数面板会出现两个"阈值"互相打架 |
| 11-26 | 尺寸测量用外接矩形，不用 `contourArea` | 同一硬币不同阈值下面积差 34%，外接矩形稳定 |
| 11-26 | Pinia / vue-router **暂不安装** | 单页 + 单组件状态用 `ref` 足够；M3b 需要持久化时再装 |
| 11-26 | 视觉风格：Apple-light（灰底白卡 + 单一系统蓝） | 图像工具需要中性底；token 集中在 `style.css` 的 9 个变量 |
| 11-29 | 参数面板由 `fields` 生成，不写死表单 | 加算子零 UI 改动；对照旧项目 800 行手写表单 |
| 11-29 | 参数改动自动重跑 + 200ms 防抖 + busy/queued | opencv wasm 单线程，并发跑流水线会互相踩内存 |

### 变更记录

| 日期 | 内容 |
|---|---|
| 11-25 | M0：`cv.ts` + 灰度过冒烟，修掉 thenable 导致的 Promise 永不落定 |
| 11-25 | M1：算子表（gray/blur/threshold/canny）+ `runPipeline` + 自检页（`1250272`） |
| 11-26 | M1 重构：`ensureGray` 抽出、异常路径 `try/finally`（`2e75f6c`） |
| 11-26 | M1.5：`contours` + `ctx` 数据通道；二值化拆出 `contours` 并加 Otsu（`497f364`） |
| 11-26 | M2：工作台 + `CanvasViewer` + Apple-light token（`0d30e51`） |
| 11-29 | M2 修复：`runPipeline` 抛错时 `src` 泄漏（`1727a6a`） |
| 11-29 | M3a：`OpForm` + 步骤展开 + 自动重跑 + 重入保护（待提交） |

---

## 13. 术语速查

| 词 | 含义 |
|---|---|
| `Mat` | OpenCV 的矩阵，一张图 / 一个掩码 / 一组坐标都可以是 Mat。**必须手动 `delete`** |
| `channels()` | 通道数：1 灰度、3 BGR、4 RGBA |
| `CV_8UC1` | 8 位无符号单通道（0–255 灰度图） |
| thenable | 有 `then` 方法的对象，会被 Promise 特殊对待 |
| schema | "描述数据形状的数据"，这里指 `OpField[]`——表单、校验、持久化都从它生成 |
| 流水线 / pipeline | 一串按顺序执行的算子，前一个的输出是后一个的输入 |
| ctx | 一次流水线执行期间共享的上下文对象（`data` 收集数据、`log` 写日志） |
| 命令式组件 | 通过 `defineExpose` 暴露方法的组件（`CanvasViewer`），父组件"命令"它做事 |
| token | CSS 变量，如 `--accent`；换皮肤只改变量 |
| 重入保护 | 正在跑的任务没结束又来了新请求时，记一笔、结束后补跑最后一次 |
