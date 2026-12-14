import { listQuestions, listWrongQuestions, submitAnswer } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState } from '../components/states.js'
import { answerField, answerValue } from './forms.js'
import { readProgress, writeProgress, clearProgress, scopeKey } from './progress.js'

export async function mountPracticePage(el, { match, subjectId, on }) {
  const { type, year, mode } = match.query
  const topicId = match.params.topicId || match.query.topicId
  const retry = mode === 'wrong'
  const scope = scopeKey({ subjectId, topicId, mode: retry ? 'wrong_retry' : 'practice' })

  const questions = retry
    ? (await listWrongQuestions({ subjectId, topicId })).map(row => row.question)
    : await listQuestions({ subjectId, topicId, year, type })

  let index = 0
  const results = new Map()
  let startedAt = Date.now()
  let timer = null

  const saved = readProgress()
  if (saved && saved.scope === scope && saved.index < questions.length) {
    index = saved.index
    if (saved.results) {
      Object.entries(saved.results).forEach(([k, v]) => results.set(k, v))
    }
    if (saved.startedAt) startedAt = saved.startedAt
  }

  function persist() {
    if (!questions.length) return
    if (results.size >= questions.length) return clearProgress()
    const serialized = {}
    results.forEach((v, k) => { serialized[k] = v })
    writeProgress({
      scope,
      index,
      total: questions.length,
      answered: results.size,
      results: serialized,
      startedAt
    })
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60).toString().padStart(2, '0')
    const s = (sec % 60).toString().padStart(2, '0')
    return `${m}:${s}`
  }

  function draw() {
    const q = questions[index]
    const heading = '<h1>' + (retry ? '错题重练' : '自由练习') + '</h1>'
    if (!q) {
      el.innerHTML = heading + renderEmptyState('当前条件下没有题目。') + '<a href=" ">查看全部练习</a >'
      return
    }

    const result = results.get(q.id)
    const answeredCount = results.size
    const unansweredCount = questions.length - answeredCount

    el.innerHTML = heading
      + '<p class="muted">第 ' + (index + 1) + ' / ' + questions.length + ' 题</p >'
      + '<p class="muted">用时：<span id="practice-timer">' + formatTime(Math.floor((Date.now() - startedAt) / 1000)) + '</span> · 已答 ' + answeredCount + ' / ' + questions.length + '</p >'
      + '<form><fieldset><legend>' + e(q.stem) + '</legend>'
      + (result
        ? '<p>' + (result.isCorrect ? '回答正确' : '需要复习') + ' · 参考答案 ' + e([result.correctAnswer].flat().join('、')) + '</p >'
          + '<p>' + e(result.explanation) + '</p >'
        : answerField(q) + '<button type="submit">提交答案</button>')
      + '</fieldset></form>'
      + '<p>'
      + (index > 0 ? '<button type="button" data-index="' + (index - 1) + '">上一题</button>' : '')
      + (index + 1 < questions.length
        ? '<button type="button" data-index="' + (index + 1) + '">下一题</button>'
        : '<button type="button" id="finish-btn">交卷</button>')
      + '</p >'
      + '<details open><summary>答题卡</summary><div class="pager">'
      + questions.map((item, i) => {
        const r = results.get(item.id)
        const cls = r ? (r.isCorrect ? 'correct' : 'wrong') : 'unanswered'
        const style = r
          ? (r.isCorrect ? 'background:#dcfce7;color:#166534;' : 'background:#fee2e2;color:#991b1b;')
          : 'background:#f3f4f6;color:#374151;'
        return '<button type="button" data-index="' + i + '" style="' + style + (i === index ? 'outline:2px solid #2563eb;' : '') + '">' + (i + 1) + '</button>'
      }).join('')
      + '</div></details>'
      + (unansweredCount > 0 ? '<p class="muted">还有 ' + unansweredCount + ' 题未答</p >' : '')
      + '<p><a href="#/wrong-book">查看错题本</a ></p >'
  }

  if (timer) clearInterval(timer)
  timer = setInterval(() => {
    const span = el.querySelector('#practice-timer')
    if (span) span.textContent = formatTime(Math.floor((Date.now() - startedAt) / 1000))
  }, 1000)

  draw()
  persist()

  const offClick = on('click', '[data-index]', (_, button) => {
    index = Number(button.dataset.index)
    persist()
    draw()
  })

  const offSubmit = on('submit', 'form', async (event, form) => {
    event.preventDefault()
    const q = questions[index]
    if (!q || results.has(q.id)) return
    const userAnswer = answerValue(form, q)
    if (!userAnswer || (Array.isArray(userAnswer) && userAnswer.length === 0)) {
      alert('请先作答')
      return
    }
    const res = await submitAnswer({
      questionId: q.id,
      userAnswer,
      mode: retry ? 'wrong_retry' : 'practice',
      sessionId: scope
    })
    results.set(q.id, res)
    persist()
    draw()
  })

  const offFinish = on('click', '#finish-btn', () => {
    const unanswered = questions.length - results.size
    if (unanswered > 0) {
      const ok = confirm('还有 ' + unanswered + ' 题未答，确定交卷？')
      if (!ok) return
    }
    const correctCount = Array.from(results.values()).filter(r => r.isCorrect).length
    clearProgress()
    if (typeof window !== 'undefined') {
      window.location.hash = '#/report'
    }
    alert('交卷完成：答对 ' + correctCount + ' / ' + questions.length)
  })

  return () => {
    if (timer) clearInterval(timer)
    offClick()
    offSubmit()
    offFinish()
  }
}
