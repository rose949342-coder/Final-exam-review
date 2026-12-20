export const retryLimit = 20

export function selectRetryQuestions(rows, questionId, savedIds) {
  const byId = new Map(rows.map(row => [row.questionId, row.question]))
  if (questionId) return byId.has(questionId) ? [byId.get(questionId)] : []

  // 恢复未交卷的重练时保持原题序，避免进度和题目错位。
  const count = Math.min(byId.size, retryLimit)
  if (Array.isArray(savedIds) && savedIds.length === count && new Set(savedIds).size === count
      && savedIds.every(id => byId.has(id))) {
    return savedIds.map(id => byId.get(id))
  }

  const questions = [...byId.values()]
  if (questions.length <= retryLimit) return questions
  // 只随机打乱前 20 个位置，不修改数据层返回的列表。
  for (let i = 0; i < retryLimit; i++) {
    const j = i + Math.floor(Math.random() * (questions.length - i))
    ;[questions[i], questions[j]] = [questions[j], questions[i]]
  }
  return questions.slice(0, retryLimit)
}
