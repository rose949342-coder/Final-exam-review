import { copy, data } from './db.js'

export async function testLlmConnection(llmConfig) {
  if (!llmConfig?.baseUrl || !llmConfig?.apiKey || !llmConfig?.model) {
    return { ok: false, message: '请先填写接口地址、API Key 和模型名称。' }
  }
  return { ok: false, message: '当前为 mock 模式，使用本地规则，无需联网。' }
}
function enhancement(feature, record, config, usage, fallback) {
  const cached = data.llmCache.find(item => item.feature === feature && item.recordId === record.id)
  if (cached && config?.enabled) return copy(cached.result)
  let fallbackReason = 'mock_mode'
  if (!config?.enabled) fallbackReason = 'disabled'
  else if (!config.apiKey) fallbackReason = 'missing_key'
  else if (globalThis.navigator?.onLine === false) fallbackReason = 'offline'
  else if (usage?.count >= config.dailyLimit) fallbackReason = 'daily_limit'
  return { source: 'rule_fallback', ...fallback, fallbackReason }
}
export async function enhanceDiagnosticReport({ attempt, llmConfig, llmUsage }) {
  const weak = attempt.topicMastery.filter(t => t.level === 'weak')
  return enhancement('report', attempt, llmConfig, llmUsage, {
    summary: '本次正确 ' + attempt.correctCount + ' / ' + attempt.totalCount + ' 题。',
    suggestions: weak.map(t => '优先复习' + t.topicName),
  })
}
export async function enhancePlanAdvice({ plan, llmConfig, llmUsage }) {
  return enhancement('plan', plan, llmConfig, llmUsage, {
    weeklyTips: plan.weeks.map(w => '第 ' + w.weekNumber + ' 周集中练习' + w.focusTopicName),
  })
}
export async function enhanceMaterialSummary({ material, llmConfig, llmUsage }) {
  return enhancement('material', material, llmConfig, llmUsage, {
    highlights: material.focusItems.map(item => item.keyword + '：' + item.snippet),
  })
}
