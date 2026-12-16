// A1 · 继续上次练习：进度只存 sessionStorage（任务单红线唯一允许的本地存储）。
// 数据层 / 判分 / 错题一律走 src/lib，这里不碰。

const KEY = 'review-demo.practice.progress.v1'

export function scopeKey({ subjectId, topicId, mode = 'practice', type, year }) {
  const scope = [subjectId, topicId || 'all', mode]
  if (type || year) scope.push(type ?? '', year ?? '')
  return scope.join('|')
}

export function readProgress() {
  try {
    const raw = globalThis.sessionStorage?.getItem(KEY)
    if (!raw) return null
    const value = JSON.parse(raw)
    if (!value || typeof value !== 'object') return null
    if (typeof value.scope !== 'string') return null
    if (!Number.isInteger(value.index) || value.index < 0) return null
    if (!Number.isInteger(value.total) || value.total <= 0) return null
    if (!Number.isInteger(value.answered) || value.answered < 0) return null
    return value
  } catch {
    return null
  }
}

export function writeProgress(session) {
  try {
    globalThis.sessionStorage?.setItem(KEY, JSON.stringify(session))
  } catch {
    // 隐私模式下 sessionStorage 不可用，忽略即可。
  }
}

export function clearProgress() {
  try {
    globalThis.sessionStorage?.removeItem(KEY)
  } catch {
    // 同上。
  }
}
