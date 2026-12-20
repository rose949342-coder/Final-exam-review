import { listQuestions, listWrongQuestions, submitAnswer, getTopicTree } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState } from '../components/states.js'
import { answerField, answerValue } from './forms.js'
import { selectRetryQuestions } from './wrongRetry.js'
import { readProgress, writeProgress, clearProgress, scopeKey } from './progress.js'

export async function mountPracticePage(el, { match, subjectId, on }) {
  const { type, year, mode, questionId } = match.query
  const topicId = match.params.topicId || match.query.topicId
  const retry = mode === 'wrong'
  const scope = scopeKey({ subjectId, topicId: questionId || topicId, type, year, mode: retry ? 'wrong_retry' : 'practice' })

  const saved = readProgress()
  const questions = retry
    ? selectRetryQuestions(await listWrongQuestions({ subjectId, topicId }), questionId,
        saved?.scope === scope ? saved.retryIds : null)
    : await listQuestions({ subjectId, topicId, year, type })

  const topicNames = new Map((await getTopicTree(subjectId)).map(t => [t.id, t.name]))

  let index = 0
  const results = new Map()
  let startedAt = Date.now()
  let submitting = false
  let finished = false

  const sameBatch = !retry || (saved?.retryIds?.length === questions.length
    && questions.every((q, i) => saved.retryIds[i] === q.id))
  if (saved && saved.scope === scope && sameBatch && saved.index < questions.length) {
    index = saved.index
    if (saved.results) {
      for (const question of questions) {
        const result = saved.results[question.id]
        if (result?.questionId === question.id) results.set(question.id, result)
      }
    }
    if (saved.startedAt) startedAt = saved.startedAt
  }

  function persist() {
    if (!questions.length) return
    const serialized = {}
    results.forEach((v, k) => { serialized[k] = v })
    writeProgress({
      scope,
      index,
      total: questions.length,
      ...(retry ? { retryIds: questions.map(q => q.id) } : {}),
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

  // ---- A4 · 交卷结果视图 ----
  function formatAnswer(q, ans) {
    if (ans == null || ans === '' || (Array.isArray(ans) && !ans.length)) return '未作答'
    const opts = q.options || []
    if (Array.isArray(ans)) {
      return ans.map(k => {
        const o = opts.find(x => x.key === k)
        return o ? `${o.key}. ${o.text}` : String(k)
      }).join('　')
    }
    if (q.type === 'judge') {
      const t = String(ans).toLowerCase()
      if (t === 't' || t === 'true' || t === '1') return '正确'
      if (t === 'f' || t === 'false' || t === '0') return '错误'
      return String(ans)
    }
    const o = opts.find(x => x.key === ans)
    return o ? `${o.key}. ${o.text}` : String(ans)
  }

  function optionsHTML(q, r) {
    if (!q.options || !q.options.length) return ''
    const correctKeys = new Set(Array.isArray(r && r.correctAnswer) ? r.correctAnswer : String((r && r.correctAnswer) ?? '').split(''))
    const userKeys = new Set(Array.isArray(r && r.userAnswer) ? r.userAnswer : String((r && r.userAnswer) ?? '').split(''))
    const items = q.options.map(o => {
      const chosen = userKeys.has(o.key)
      const right = correctKeys.has(o.key)
      let cls = 'a-opt'
      if (chosen && right) cls += ' is-chosen is-right'
      else if (chosen) cls += ' is-chosen is-wrong'
      else if (right) cls += ' is-answer'
      const mark = chosen
        ? (right ? '<span class="a-opt-mark is-right" aria-hidden="true">✓</span>' : '<span class="a-opt-mark is-wrong" aria-hidden="true">✕</span>')
        : (right ? '<span class="a-opt-mark is-answer" aria-hidden="true">✓</span>' : '')
      return `<li class="${cls}"><span class="a-opt-key">${e(o.key)}</span><span class="a-opt-text">${e(o.text)}</span>${mark}</li>`
    }).join('')
    return `<ul class="a-opts">${items}</ul>`
  }

  function cardHTML(q, i) {
    const r = results.get(q.id)
    const state = r ? (r.isCorrect ? 'ok' : 'wrong') : 'pending'
    const badge = r ? (r.isCorrect ? '答对' : '答错') : '未作答'
    return `<article class="a-q-card is-${state}">
      <button type="button" class="a-q-head" aria-expanded="false" aria-controls="a-q-body-${i}">
        <span class="a-q-no">${i + 1}</span>
        <span class="a-q-stem">${e(q.stem)}</span>
        <span class="a-q-badge is-${state}">${badge}</span>
        <svg class="a-q-chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </button>
      <div class="a-q-body" id="a-q-body-${i}">
        <div class="a-q-body-inner">
          <p class="a-q-stem-full">${e(q.stem)}</p>
          ${optionsHTML(q, r)}
          <div class="a-q-compare">
            <div class="a-q-my">我的答案<span>${e(formatAnswer(q, r ? r.userAnswer : null))}</span></div>
            <div class="a-q-correct">正确答案<span>${e(formatAnswer(q, r ? r.correctAnswer : null))}</span></div>
          </div>
          <div class="a-q-analysis"><span class="a-q-analysis-label">解析</span><p>${e(r && r.explanation ? r.explanation : '暂无解析')}</p></div>
        </div>
      </div>
    </article>`
  }

  function renderResult() {
    const total = questions.length
    const answered = [...results.values()]
    const correctCount = answered.filter(r => r.isCorrect).length
    const wrongCount = answered.filter(r => !r.isCorrect).length
    const accuracy = total ? Math.round(correctCount / total * 100) : 0
    const durationSec = Math.floor((Date.now() - startedAt) / 1000)
    const R = 54
    const CIRC = 2 * Math.PI * R
    const ringDash = (accuracy / 100) * CIRC

    const agg = new Map()
    for (const q of questions) {
      const r = results.get(q.id)
      const tid = q.topicId || '__none'
      if (!agg.has(tid)) agg.set(tid, { id: tid, total: 0, correct: 0 })
      const s = agg.get(tid)
      s.total += 1
      if (r && r.isCorrect) s.correct += 1
    }
    const bars = [...agg.values()].map(s => ({
      ...s,
      name: topicNames.get(s.id) || (s.id === '__none' ? '未分类' : s.id),
      pct: s.total ? Math.round(s.correct / s.total * 100) : 0
    })).sort((a, b) => a.pct - b.pct)

    const pointsHTML = bars.map((b, i) => {
      const tone = b.pct >= 80 ? 'is-good' : b.pct >= 60 ? 'is-mid' : 'is-low'
      return `<li class="a-point">
        <div class="a-point-top">
          <span class="a-point-name">${e(b.name)}</span>
          <span class="a-point-meta">${b.correct} / ${b.total}<em>· ${b.pct}%</em></span>
        </div>
        <div class="a-point-track" role="progressbar" aria-valuenow="${b.pct}" aria-valuemin="0" aria-valuemax="100">
          <span class="a-point-fill ${tone}" style="width:${b.pct}%;--i:${i}"></span>
        </div>
      </li>`
    }).join('')

    const parts = []
    if (retry) parts.push('mode=wrong', 'round=' + Date.now())
    else {
      if (type) parts.push('type=' + encodeURIComponent(type))
      if (year) parts.push('year=' + encodeURIComponent(year))
    }
    const retryHref = '#' + (topicId ? '/practice/' + encodeURIComponent(topicId) : '/practice') + (parts.length ? '?' + parts.join('&') : '')

    return `<h1>${retry ? '错题重练结果' : '练习结果'}</h1>
      <div class="a-result">
        <section class="a-hero">
          <div class="a-score">
            <div class="a-score-ring">
              <svg class="a-ring" viewBox="0 0 128 128" aria-hidden="true">
                <circle class="a-ring-bg" cx="64" cy="64" r="${R}"></circle>
                <circle class="a-ring-fg" cx="64" cy="64" r="${R}" stroke-dasharray="${ringDash.toFixed(2)} ${CIRC.toFixed(2)}"></circle>
              </svg>
              <div class="a-score-center"><span class="a-score-num">${accuracy}</span><span class="a-score-unit">%</span></div>
            </div>
            <div class="a-score-label">得分率</div>
          </div>
          <dl class="a-hero-stats">
            <div class="a-hero-stat"><dt>答对</dt><dd><b>${correctCount}</b><span>/ ${total}</span></dd></div>
            <div class="a-hero-stat"><dt>用时</dt><dd><b>${formatTime(durationSec)}</b></dd></div>
            <div class="a-hero-stat"><dt>错题</dt><dd><b>${wrongCount}</b><span>题</span></dd></div>
          </dl>
        </section>
        ${bars.length ? `<section class="a-accuracy"><h2 class="a-h2">知识点正确率</h2><ul class="a-accuracy-list">${pointsHTML}</ul></section>` : ''}
        <section class="a-questions">
          <h2 class="a-h2">逐题回顾<span class="a-h2-sub">点击题目展开解析与答案</span></h2>
          <div class="a-q-list">${questions.map((q, i) => cardHTML(q, i)).join('')}</div>
        </section>
        <div class="a-actions">
          <a class="a-btn a-btn-primary" href="${retryHref}">再练一组</a>
          <a class="a-btn a-btn-ghost" href="#/wrong-book">看错题本</a>
        </div>
      </div>`
  }

  function draw() {
    const q = questions[index]
    const heading = '<h1>' + (retry ? '错题重练' : '自由练习') + '</h1>'
    if (finished) {
      el.innerHTML = renderResult()
      return
    }
    if (!q) {
      el.innerHTML = heading + renderEmptyState('当前条件下没有题目。') + '<a href="#/practice">查看全部练习</a>'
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
        const style = r
          ? (r.isCorrect ? 'background:#dcfce7;color:#166534;' : 'background:#fee2e2;color:#991b1b;')
          : 'background:#f3f4f6;color:#374151;'
        return '<button type="button" data-index="' + i + '" style="' + style + (i === index ? 'outline:2px solid #2563eb;' : '') + '">' + (i + 1) + '</button>'
      }).join('')
      + '</div></details>'
      + (unansweredCount > 0 ? '<p class="muted">还有 ' + unansweredCount + ' 题未答</p >' : '')
      + '<p><a href="#/wrong-book">查看错题本</a ></p >'
  }

  const timer = setInterval(() => {
    const span = el.querySelector('#practice-timer')
    if (span) span.textContent = formatTime(Math.floor((Date.now() - startedAt) / 1000))
  }, 1000)

  draw()
  persist()

  on('click', '[data-index]', (_, button) => {
    if (submitting) return
    index = Number(button.dataset.index)
    persist()
    draw()
  })

  on('click', '.a-q-head', (_, head) => {
    const card = head.closest('.a-q-card')
    if (!card) return
    const open = card.classList.toggle('is-open')
    head.setAttribute('aria-expanded', String(open))
  })

  on('change', 'form input[type=radio]', (_, input) => input.form?.requestSubmit())
  on('submit', 'form', async (event, form) => {
    event.preventDefault()
    const q = questions[index]
    if (!q || results.has(q.id) || submitting) return
    const userAnswer = answerValue(new FormData(form), q)
    if (!userAnswer.length) throw new Error('请先作答。')
    const button = form.querySelector('button[type=submit]')
    submitting = true
    button.disabled = true
    try {
      const result = await submitAnswer({
        questionId: q.id,
        userAnswer,
        mode: retry ? 'wrong_retry' : 'practice',
        sessionId: scope
      })
      results.set(q.id, { ...result, userAnswer })
      persist()
      draw()
    } finally {
      submitting = false
      button.disabled = false
    }
  })

  on('click', '#finish-btn', () => {
    if (submitting || finished) return
    const unanswered = questions.length - results.size
    if (unanswered > 0 && !confirm('还有 ' + unanswered + ' 题未答，确定交卷？')) return
    finished = true
    clearInterval(timer)
    clearProgress()
    draw()
  })

  return () => clearInterval(timer)
}
