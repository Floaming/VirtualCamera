import { reactive } from 'vue'
import type { Step } from '../vision/types'

/**
 * 工作台的会话状态：只存在内存里。
 *
 * - 三个页面之间切换：SPA 路由不会重新加载模块，所以这里的数据一直在
 * - 刷新 / 关标签：JS 重新执行，reactive() 回到初始值，图片自然消失
 *
 * 刻意不写 localStorage / sessionStorage——"关闭即清"靠的是不落盘，
 * 而不是卸载时去删（卸载阶段写存储并不可靠）。
 */
export const workbenchSession = reactive<{
    image: string
    steps: Step[]
    scaleSrc: 'spec' | 'calib' | 'manual'
    manualMm: number
    calibMm: number
}>({
    image: '',
    steps: [],
    scaleSrc: 'spec',
    manualMm: 0,
    calibMm: 0,
})
