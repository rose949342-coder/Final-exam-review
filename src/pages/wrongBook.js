import { getTopicTree, listWrongQuestions, getWrongBookStats, removeWrongQuestion } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { retryLimit } from './wrongRetry.js'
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
      groups.set(topicId, { topicId, name, items: [] })
    }
    groups.get(topicId).items.push(item)
  }

  return [...groups.values()]
}
function summary(stem) {
  const chars = Array.from(stem.trim())
  return chars.length > 60 ? chars.slice(0, 60).join('') + '…' : chars.join('')
}

function renderGroup(group, closed) {
  return `<details class="a-wrong-group" data-topic="${e(group.topicId)}" ${closed.has(group.topicId) ? '' : 'open'}>
    <summary><span>${e(group.name)}</span><span class="a-wrong-group-count">${group.items.length} 题</span></summary>
    <ul class="a-wrong-list">${group.items.map(item => `<li class="a-wrong-item">
      <div class="a-wrong-question-row">
        <div class="a-wrong-info">
          <p class="a-wrong-stem">${e(summary(item.question.stem))}</p>
          <div class="a-wrong-meta">
            <span>错 ${e(item.wrongCount)} 次</span>
            ${item.consecutiveCorrect === 1 ? '<span>已连对 1 次</span>' : ''}
            <span>最近记录：${e(formatDate(item.updatedAt))}</span>
          </div>
        </div>
        <div class="a-wrong-actions">
          <a class="button a-wrong-practice" href="#/practice?mode=wrong&amp;questionId=${encodeURIComponent(item.questionId)}">练这题</a>
          <button class="secondary" data-remove-wrong="${e(item.questionId)}">移出</button>
        </div>
      </div>
    </li>`).join('')}</ul>
  </details>`
}

export async function mountWrongBookPage(el, { subjectId, match, on, store }) {
  const topicId = match.query.topicId
  const [items, stats, topics] = await Promise.all([
    listWrongQuestions({ subjectId, topicId }),
    getWrongBookStats(subjectId),
    getTopicTree(subjectId),
  ])
  const retryHref = '#/practice?mode=wrong'
    + (topicId ? '&topicId=' + encodeURIComponent(topicId) : '')

  function draw() {
    const closed = new Set([...el.querySelectorAll('.a-wrong-group:not([open])')].map(group => group.dataset.topic))
    const groups = groupByTopic(items, topics)
    const count = items.length > retryLimit ? '随机 ' + retryLimit + ' 题' : items.length + ' 题'
    const batch = `<a class="button" href="${retryHref}">${topicId ? '重练本知识点' : '重练全部错题'}（${count}）</a>`
    el.innerHTML = '<h1>错题本</h1>'
      + (topicId ? '<a href="#/wrong-book">查看全部知识点</a>' : '')
      + (items.length
        ? `<div class="a-wrong-toolbar"><p>待重练 ${items.length} 题 · 涉及 ${groups.length} 个知识点 · 全科已掌握 ${stats.masteredCount} 题</p>${batch}</div>
          <section class="a-wrong-groups">${groups.map(group => renderGroup(group, closed)).join('')}</section>
          <div class="a-actions">${batch}</div>
          <dialog class="a-wrong-dialog" aria-labelledby="a-remove-title">
            <h2 id="a-remove-title">移出错题本？</h2>
            <p data-stem></p>
            <p>移出后保留答题记录，下次答错将重新收录。</p>
            <div class="a-wrong-actions">
              <button class="secondary" data-cancel-remove autofocus>取消</button>
              <button data-confirm-remove>确认移出</button>
            </div>
          </dialog>`
        : renderEmptyState(topicId ? '这个知识点暂无待重练的题目。' : '这里还没有待重练的题目。')
          + (stats.masteredCount ? '<p>全科已掌握 ' + stats.masteredCount + ' 题</p>' : '')
          + '<a class="button" href="#/practice">去练习</a>')
  }

  draw()
  on('click', '[data-remove-wrong]', (_, button) => {
    const dialog = el.querySelector('dialog')
    dialog.dataset.questionId = button.dataset.removeWrong
    dialog.querySelector('[data-stem]').textContent = button.closest('li').querySelector('.a-wrong-stem').textContent
    dialog.showModal()
  })
  on('click', '[data-cancel-remove]', (_, button) => button.closest('dialog').close())
  on('click', '[data-confirm-remove]', async (_, button) => {
    const dialog = button.closest('dialog')
    const index = items.findIndex(row => row.questionId === dialog.dataset.questionId)
    if (index < 0 || button.disabled) return
    button.disabled = true
    try {
      await removeWrongQuestion({ subjectId, questionId: items[index].questionId })
      dialog.close()
      items.splice(index, 1)
      draw()
      store.showToast('已移出错题本')
    } catch (error) {
      button.disabled = false
      dialog.close()
      throw error
    }
  })
}
