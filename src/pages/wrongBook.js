import { listWrongQuestions, getWrongBookStats } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState } from '../components/states.js'
export async function mountWrongBookPage(el, { subjectId, match }) {
  const topicId = match.query.topicId
  const [items, stats] = await Promise.all([listWrongQuestions({ subjectId, topicId }), getWrongBookStats(subjectId)])
  el.innerHTML = '<h1>错题本</h1><p>待重练 ' + stats.activeCount + ' 题　已掌握 ' + stats.masteredCount + ' 题</p>'
    + (items.length ? '<a class="button" href="#/practice?mode=wrong' + (topicId ? '&amp;topicId=' + encodeURIComponent(topicId) : '')
      + '">开始重练</a><ul>' + items.map(row => '<li>' + e(row.question.stem) + ' · 错 '
        + e(row.wrongCount) + ' 次</li>').join('') + '</ul>' : renderEmptyState('这里还没有待重练的题目。'))
}
