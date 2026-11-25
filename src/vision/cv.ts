export type CV = any  // 官方 d.ts 覆盖不全

let ready: Promise<CV> | null = null

export function getCv(): Promise<CV> {
    if (ready) return ready

    ready = new Promise<CV>((resolve, reject) => {
        const t0 = Date.now()

        const tick = () => {
            const cv = (window as any).cv
            if (cv && cv.Mat) {
                // Module 自带 then（为 `await Module` 设计）：不摘掉的话
                // resolve(cv) 会被当成 thenable 展开，而它会把 Module 自己交回来
                // → 无限展开，Promise 永不落定
                delete cv.then
                return resolve(cv)
            }
            if (Date.now() - t0 > 30_000) return reject(new Error('OpenCV 初始化超时'))
            setTimeout(tick, 50)
        }
        tick()
    })

    return ready
}