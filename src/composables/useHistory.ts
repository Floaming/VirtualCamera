import { computed, shallowRef } from 'vue'

// 连续输入合并成一步：这段时间内的改动只记一条历史
const COALESCE_MS = 400

export function useHistory<T>(initial: T, limit = 50) {
    const present = shallowRef<T>(initial)
    const past = shallowRef<T[]>([])
    const future = shallowRef<T[]>([])
    let lastAt = 0

    const canUndo = computed(() => past.value.length > 0)
    const canRedo = computed(() => future.value.length > 0)

    function push(prev: T) {
        past.value = [...past.value, prev].slice(-limit)
        future.value = []
    }

    // 结构性改动：加 / 删 / 移动 / 清空，一次一步
    function commit(next: T) {
        push(present.value)
        lastAt = 0
        present.value = next
    }

    // 参数微调：COALESCE_MS 内的连续改动合并成一步
    function tweak(next: T) {
        if (Date.now() - lastAt > COALESCE_MS) push(present.value)
        lastAt = Date.now()
        present.value = next
    }

    function undo() {
        if (!past.value.length) return
        future.value = [present.value, ...future.value]
        present.value = past.value[past.value.length - 1]
        past.value = past.value.slice(0, -1)
        lastAt = 0
    }

    function redo() {
        if (!future.value.length) return
        past.value = [...past.value, present.value]
        present.value = future.value[0]
        future.value = future.value.slice(1)
        lastAt = 0
    }

    function reset(value: T) {
        past.value = []
        future.value = []
        lastAt = 0
        present.value = value
    }

    return { state: present, commit, tweak, undo, redo, reset, canUndo, canRedo }
}