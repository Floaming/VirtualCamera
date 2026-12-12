# VirtualCamera

一个纯浏览器端的图像处理与光学测量工具：把「图片 / 摄像头 / 视频」送进同一条 OpenCV.js 算法流水线，并能在图上标定比例、量出毫米尺寸。

三个页面：**图片工作台**（算子链 + 测量）、**相机参数**（光学参数换算 + 3D 示意 + 2D 剖面）、**频域处理**（FFT 滤波 + 手绘/陷波掩膜）。

## 它是干什么的

- **算子链**：灰度、伽马、直方图均衡、高斯模糊、二值化、边缘检测、腐蚀、膨胀、轮廓检测，每一步的参数都能调，改完自动重跑
- **尺寸测量**：用已知长度的参照物标定（或手动填比例尺），把像素换算成毫米，轮廓的宽高、面积、周长都能带出去
- **光学计算**：焦距/光圈/物距/传感器尺寸 → 视场角、景深、超焦距、每像素对应的实际尺寸；配 3D 相机示意和 2D 成像剖面
- **频域**：频谱图、理想/高斯/巴特沃斯低通高通、陷波滤波、手绘掩膜

## 技术栈

Vue 3 + TypeScript + Vite，渲染用 Canvas 2D 与 Three.js，图像算法走 [OpenCV.js](https://docs.opencv.org/4.x/d5/d10/tutorial_js_root.html)（wasm，随仓库自带）。

## 本地运行

```bash
pnpm install
pnpm dev        # http://localhost:5173
```

其它命令：

```bash
pnpm test       # vitest（只覆盖纯函数：measure / camera / steps）
pnpm build      # 类型检查 + 生产构建，产物在 dist/
pnpm preview    # 预览构建产物
```

## 目录结构

```
src/
  vision/          纯函数内核：算子、流水线、比例尺、相机公式、FFT
    ops/           每个算子一个文件，实现 OpDef 契约
    __tests__/     vitest 单测
  components/      画布、表单、图标、2D 剖面、3D 相机模型
  views/           三个页面
  stores/          跨页会话状态（内存，不落盘）
public/
  opencv/opencv.js OpenCV.js 运行时
  img/             示例图
```

## License

MIT
