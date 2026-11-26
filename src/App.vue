<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { getCv } from './vision/cv'
import { runPipeline } from './vision/pipeline'

const img = ref<HTMLImageElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const log = ref('等待操作')

function say(s: string) {
  log.value = s
  console.log('[log]', s)
}

function heapMB(cv: any) {
  return Math.round(cv.HEAPU8.buffer.byteLength / 1048576)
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

const CASES: { name: string; steps: any[] }[] = [
  { name: '灰度', steps: [{ op: 'gray' }] },
  { name: '灰度→模糊5', steps: [{ op: 'gray' }, { op: 'blur', params: { k: 5 } }] },
  { name: '灰度→二值化125', steps: [{ op: 'gray' }, { op: 'threshold', params: { thres: 125 } }] },
  { name: '灰度→Canny', steps: [{ op: 'gray' }, { op: 'canny', params: { low: 50, high: 200 } }] },

  { name: '灰度→二值化125', steps: [
      { op: 'gray' },
      { op: 'threshold', params: { auto: false, thres: 125 } },
  ] },  
  { name: '灰度→二值化(Otsu)→轮廓', steps: [
      { op: 'gray' },
      { op: 'threshold' },
      { op: 'contours', params: { minArea: 500 } },
  ] },
]

async function selfTest() {
  let src: any = null
  try {
    const cv = await getCv()
    const c = canvas.value!
    src = cv.imread(c)
    const before = heapMB(cv)
    const parts: string[] = []

    for (const kase of CASES) {
      try {
        const r = runPipeline(cv, src, kase.steps)
        cv.imshow(c, r.out)
        const n = (r.data.contours as unknown[] | undefined)?.length
        parts.push(`${kase.name} ${r.ms.toFixed(1)}ms${n === undefined ? '' : ` [${n} 个轮廓]`}`)
        r.out.delete()
      } catch (e) {
        parts.push(`${kase.name} ✗ ${(e as Error)?.message ?? e}`)
      }
    }

    say(`${parts.join(' · ')} · 堆 ${before}→${heapMB(cv)}MB`)
  } catch (e) {
    say('✗ ' + ((e as Error)?.message ?? String(e)))
  } finally {
    if (src) src.delete()
  }
}
</script>

<template>
  <div class="wrap">
    <img ref="img" src="/img/pills.jpg" alt="" style="display: none" />
    <canvas ref="canvas" class="stage" />
    <div class="bar">
      <button @click="selfTest">跑自检</button>
      <span class="log">{{ log }}</span>
    </div>
  </div>
</template>

<style scoped>
.wrap { padding: 24px; font-family: system-ui, sans-serif; }
.stage { max-width: 100%; border: 1px solid #ddd; }
.bar { display: flex; gap: 12px; align-items: center; margin-top: 12px; }
.log { color: #555; font-size: 13px; }
</style>