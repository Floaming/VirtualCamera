<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getCv } from './vision/cv'

const img = ref<HTMLImageElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const log = ref('等待操作')

function say(s: string) {
  log.value = s
  console.log('[step]', s)
}

function draw() {
  const el = img.value!
  const c = canvas.value!
  c.width = el.naturalWidth
  c.height = el.naturalHeight
  c.getContext('2d')!.drawImage(el, 0, 0)
  say(`已载入 ${c.width}×${c.height}`)
}

onMounted(() => {
  const el = img.value!
  if (el.complete) draw()
  else el.onload = draw
})

async function toGray() {
  try {
    say('1 正在加载 OpenCV…')
    const cv = await getCv()
    say('2 OpenCV 就绪')
    const c = canvas.value!
    const src = cv.imread(c)
    const gray = new cv.Mat()
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY)
    cv.imshow(c, gray)
    src.delete()
    gray.delete()

    const ver = (cv.getBuildInformation().match(/OpenCV\s*([\d.]+)/) || [])[1] ?? '未知'
    const mb = Math.round(cv.HEAPU8.buffer.byteLength / 1048576)
    say(`3 完成 · OpenCV ${ver} · wasm 堆 ${mb} MB`)
  } catch (e) {
    say('✗ ' + ((e as Error)?.message ?? String(e)))
  }
}
</script>

<template>
  <div class="wrap">
    <img ref="img" src="/img/zidane.jpg" alt="" style="display: none" />
    <canvas ref="canvas" class="stage" />
    <div class="bar">
      <button @click="toGray">变灰</button>
      <span class="log">{{ log }}</span>
    </div>
  </div>
</template>

<style scoped>
.wrap { padding: 24px; font-family: system-ui, sans-serif; }
.stage { max-width: 100%; border: 1px solid #ddd; }
.bar { display: flex; gap: 12px; align-items: center; margin-top: 12px; }
.log { color: #555; font-size: 14px; }
</style>