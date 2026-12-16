import { getDiagnosticAttempt, enhanceDiagnosticReport, generateStudyPlan } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState, renderError, renderLoading } from '../components/states.js'
import { renderRadarChart } from '../components/radarChart.js'
import { localDay } from '../core/store.js'

// 本地时区日期：YYYY-MM-DD，禁用 toISOString（东八区 00:00-08:00 会早一天）
function addDays(dayStr, n) {
  const [y, m, d] = dayStr.split('-').map(Number)
  const dt = new Date(y, m - 1, d + n)
  return dt.getFullYear() + '-' + String(dt.getMonth() + 1).padStart(2, '0')
    + '-' + String(dt.getDate()).padStart(2, '0')
}
function daysBetween(fromStr, toStr) {
  const [fy, fm, fd] = fromStr.split('-').map(Number)
  const [ty, tm, td] = toStr.split('-').map(Number)
  return Math.round((new Date(ty, tm - 1, td) - new Date(fy, fm - 1, fd)) / 86400000)
}

export async function mountReportPage(el, { match, store, on, navigate }) {
  el.innerHTML = renderLoading()
  const attempt = await getDiagnosticAttempt(match.params.attemptId)
  if (!attempt) {
    el.innerHTML = '<h1>掌握度报告</h1>'
      + renderEmptyState('尚无此测评记录，请先完成一套诊断卷。')
      + '<p><a class="button" href="#/diagnostic">选择测评</a></p>'
    return
  }

  const score = Number(attempt.score) || 0
  const full = 100
  const today = localDay()
  // 诊断得分即"当前分"，作为目标分校验基准（全员版 currentLevel 另外用枚举表达）
  const current = score
  const avg = (attempt.topicMastery || []).length
    ? Math.round((attempt.topicMastery).reduce((s, t) => s + (Number(t.score) || 0), 0) / attempt.topicMastery.length)
    : score
  const inferredLevel = avg >= 80 ? 'strong' : avg >= 60 ? 'medium' : 'weak'

  el.innerHTML = '<h1>掌握度报告</h1>'
    + '<div class="mast"><div><span class="muted">本次得分</span>　<strong style="font-size:2.4rem">'
    + e(score) + '</strong><span class="muted"> / ' + full + '</span>'
    + '<p id="goal-gap" class="muted">填写目标分数后显示差距</p></div>'
    + '<div>' + renderRadarChart(attempt.topicMastery || []) + '</div></div>'
    + '<ul>' + (attempt.topicMastery || []).map(t =>
      '<li>' + e(t.topicName) + '　' + e(t.score) + '%'
      + ' <a href="#/practice?topicId=' + encodeURIComponent(t.topicId)
      + '&limit=5">去练这 5 题</a></li>').join('') + '</ul>'
    + '<div id="report-interpret"><p class="muted">正在生成解读…</p></div>'
    + '<h2>安排复习计划</h2>'
    + '<form id="goal-form" novalidate>'
    + '<label>目标分数<input required type="number" name="score" min="0" max="' + full
      + '" step="1" value="' + Math.min(full, current + 10) + '"></label>'
    + '<label>当前水平<select name="level">'
      + '<option value="weak"' + (inferredLevel === 'weak' ? ' selected' : '') + '>基础较弱</option>'
      + '<option value="medium"' + (inferredLevel === 'medium' ? ' selected' : '') + '>中等</option>'
      + '<option value="strong"' + (inferredLevel === 'strong' ? ' selected' : '') + '>熟练</option>'
      + '</select></label>'
    + '<label>考试日期<input required type="date" name="exam" min="' + addDays(today, 1) + '"></label>'
    + '<label>每周投入（小时）<span class="muted">1–40</span>'
      + '<span style="display:flex;gap:.6rem;align-items:center;flex-wrap:wrap">'
      + '<input type="range" name="hoursRange" min="1" max="40" step="1" value="6" style="max-width:20rem">'
      + '<input required type="number" name="hours" min="1" max="40" step="1" value="6" style="max-width:6rem">'
      + '</span></label>'
    + '<div id="goal-errors" role="alert"></div>'
    + '<button>生成周计划</button></form>'

  const form = el.querySelector('#goal-form')
  const errBox = el.querySelector('#goal-errors')
  const gapBox = el.querySelector('#goal-gap')

  // 滑块与数字双向同步，越界 clamp 回填
  const hoursRange = form.elements.hoursRange
  const hoursInput = form.elements.hours
  const clampHours = v => Math.min(40, Math.max(1, Number(v) || 1))
  on('input', '[name="hoursRange"]', () => { hoursInput.value = hoursRange.value })
  on('input', '[name="hours"]', () => {
    const v = clampHours(hoursInput.value)
    hoursInput.value = v
    hoursRange.value = v
  })

  // 目标分变化时实时显示与当前的差距
  function refreshGap() {
    const target = Number(form.elements.score.value)
    if (!Number.isFinite(target)) { gapBox.textContent = '填写目标分数后显示差距'; return }
    const diff = Math.round(current - target)
    gapBox.textContent = diff > 0
      ? '已超过目标线 ' + diff + ' 分'
      : diff < 0 ? '距目标线还差 ' + (-diff) + ' 分' : '正好达到目标线'
  }
  on('input', '[name="score"]', refreshGap)
  refreshGap()

  // AI 解读：有 Key 走模型，无 Key / 失败一律退回规则文案，不报错不转圈
  const { llmConfig, llmUsage } = store.getState()
  let report
  try {
    report = await enhanceDiagnosticReport({ attempt, llmConfig, llmUsage })
  } catch (error) {
    report = { source: 'rule_fallback', summary: error.message }
  }
  el.querySelector('#report-interpret').innerHTML = '<h2>' + (report.source === 'llm' ? 'AI 解读' : '规则解读')
    + '</h2><p class="notice">' + e(report.summary || '') + '</p>'
    + (report.suggestions?.length
      ? '<ul>' + report.suggestions.map(s => '<li>' + e(s) + '</li>').join('') + '</ul>' : '')

  // 提交：一次全量校验，错误定位到字段下方，不用 alert
  on('submit', 'form', async (event) => {
    event.preventDefault()
    const values = new FormData(form)
    const target = Number(values.get('score'))
    const exam = String(values.get('exam') || '')
    const hours = clampHours(values.get('hours'))
    const errors = []

    if (!Number.isFinite(target) || target < 0 || target > full) errors.push('目标分数需在 0–' + full + ' 之间。')
    else if (target <= current) errors.push('目标分数需高于当前水平（' + current + '）。')
    if (!exam) errors.push('请选择考试日期。')
    else if (exam < addDays(today, 1)) errors.push('考试日期需晚于今天。')
    if (!Number.isFinite(Number(values.get('hours'))) || Number(values.get('hours')) < 1
      || Number(values.get('hours')) > 40) errors.push('每周时长需在 1–40 小时之间。')

    const days = exam ? daysBetween(today, exam) : 0
    if (!errors.length && days >= 1 && days < 7) {
      // 不足 7 天允许提交，但提示压缩，不拦截
      store.showToast('周数不足，计划将压缩到每天约 ' + (hours * 60 / days).toFixed(0) + ' 分钟。', 'warning')
    }

    if (errors.length) {
      errBox.innerHTML = renderError(errors.map(msg => e(msg)).join(' '))
      return
    }
    errBox.innerHTML = ''

    const button = form.querySelector('button')
    button.disabled = true
    try {
      await generateStudyPlan({
        attemptId: attempt.id,
        subjectId: attempt.subjectId,
        targetScore: target,
        examDate: exam,
        weeklyHours: hours,
        currentLevel: values.get('level'),
      })
      navigate('/plan')
    } catch (error) {
      button.disabled = false
      errBox.innerHTML = renderError(error.message)
    }
  })
}
