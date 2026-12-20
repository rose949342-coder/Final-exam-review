import { getTopicTree, listWrongQuestions, getWrongBookStats } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState } from '../components/states.js'

function formatDate(value) {
  if (!value) return '暂无记录时间'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '暂无记录时间'
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date)
}
function groupByTopic(items, topics) {
  const topicNames = new Map(topics.map(topic => [topic.id, topic.name]))
  const parentNames = new Map(topics.map(topic => [topic.id, topicNames.get(topic.parentId)]))
  const groups = new Map()

  for (const item of items) {
    const topicId = item.topicId || item.question.topicId || 'uncategorized'
    const topicName = topicNames.get(topicId) || '未分类'
    const parentName = parentNames.get(topicId)
    const name = parentName ? `${parentName} / ${topicName}` : topicName

    if (!groups.has(topicId)) {
      groups.set(topicId, { name, items: [] })
    }
    groups.get(topicId).items.push(item)
  }

  return [...groups.values()]
}
function renderGroup(group) {
  return `<details class="a-wrong-group" open>
    <summary><span>${e(group.name)}</span><span class="a-wrong-group-count">${group.items.length} 题</span></summary>
    <ul class="a-wrong-list">${group.items.map(item => `<li class="a-wrong-item">
      <div class="a-wrong-question-row">
        <p class="a-wrong-stem">${e(item.question.stem)}</p>
        <a class="button a-wrong-practice" href="#/practice?mode=wrong&amp;questionId=${encodeURIComponent(item.questionId)}">练这题</a>
              </div>
      <div class="a-wrong-meta"><span>错 ${e(item.wrongCount)} 次</span><span>最近记录：${e(formatDate(item.updatedAt))}</span></div>
    </li>`).join('')}</ul>
  </details>`
}
export async function mountWrongBookPage(el, { subjectId, match }) {
  const topicId = match.query.topicId
  const [items, stats, topics] = await Promise.all([
    listWrongQuestions({ subjectId, topicId }),
    getWrongBookStats(subjectId),
    getTopicTree(subjectId),
  ])

  const groups = groupByTopic(items, topics)
  const retryHref = '#/practice?mode=wrong'
    + (topicId ? '&topicId=' + encodeURIComponent(topicId) : '')

  el.innerHTML = '<h1>错题本</h1><p>待重练 ' + stats.activeCount + ' 题　已掌握 ' + stats.masteredCount + ' 题</p>'
    + (items.length
      ? '<a class="button" href="' + retryHref + '">开始重练</a><section class="a-wrong-groups">'
        + groups.map(renderGroup).join('') + '</section>'
      : renderEmptyState('这里还没有待重练的题目。'))
}
