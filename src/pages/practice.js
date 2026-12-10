import { listQuestions, listWrongQuestions, submitAnswer } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState } from '../components/states.js'
import { answerField, answerValue } from './forms.js'

export async function mountPracticePage(el, { match, subjectId, on }) {
  const { type, year, mode } = match.query
  const topicId = match.params.topicId || match.query.topicId
  const retry = mode === 'wrong'
  const questions = retry
    ? (await listWrongQuestions({ subjectId, topicId })).map(row => row.question)
    : await listQuestions({ subjectId, topicId, year, type })
  let index = 0
  const results = new Map()
  function draw() {
    const q = questions[index]
    const heading = '<h1>' + (retry ? '错题重练' : '自由练习') + '</h1>'
    if (!q) {
      el.innerHTML = heading + renderEmptyState('当前条件下没有题目。') + '<a href="#/practice">查看全部练习</a>'
      return
    }
    const result = results.get(q.id)
    el.innerHTML = heading + '<p class="muted">第 ' + (index + 1) + ' / ' + questions.length + ' 题</p>'
      + '<form><fieldset><legend>' + e(q.stem) + '</legend>' + (result
        ? '<p>' + (result.isCorrect ? '回答正确' : '需要复习') + ' · 参考答案 ' + e([result.correctAnswer].flat().join('、'))
          + '</p><p>' + e(result.explanation) + '</p>'
        : answerField(q) + '<button>提交答案</button>') + '</fieldset></form>'
      + '<details><summary>答题卡</summary><div class="pager">' + questions.map((item,i) =>
        '<button data-index="' + i + '">' + (i+1) + (results.has(item.id) ? ' ✓' : '') + '</button>').join('')
      + '</div></details>' + (index + 1 < questions.length ? '<button data-index="' + (index+1)
        + '">下一题</button>' : '<a href="#/wrong-book">查看错题本</a>')
  }
  draw()
  on('click', '[data-index]', (_, button) => { index = Number(button.dataset.index); draw() })
  on('submit', 'form', async (event, form) => {
    event.preventDefault()
    const q = questions[index]
    const userAnswer = answerValue(new FormData(form), q)
    if (!userAnswer.length) throw new Error('请先填写或选择答案。')
    form.querySelector('button').disabled = true
    const result = await submitAnswer({ questionId: q.id, userAnswer, mode: retry ? 'wrong_retry' : 'practice' })
    results.set(q.id, result)
    draw()
  })
}
