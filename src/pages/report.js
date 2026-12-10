import { getDiagnosticAttempt, enhanceDiagnosticReport, generateStudyPlan } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState } from '../components/states.js'
import { renderRadarChart } from '../components/radarChart.js'
import { localDay } from '../core/store.js'
export async function mountReportPage(el, { match, store, on, navigate }) {
  const attempt = await getDiagnosticAttempt(match.params.attemptId)
  el.innerHTML = '<h1>掌握度报告</h1>'
  if (!attempt) {
    el.innerHTML += renderEmptyState('尚无此测评记录，请先完成一套诊断卷。') + '<a href="#/diagnostic">选择测评</a>'
    return
  }
  const { llmConfig, llmUsage } = store.getState()
  const report = await enhanceDiagnosticReport({ attempt, llmConfig, llmUsage })
  el.innerHTML += '<p>' + e(report.summary) + '　' + e(attempt.score) + ' 分</p><div class="profile">'
    + renderRadarChart(attempt.topicMastery) + '<ul>' + attempt.topicMastery.map(t =>
      '<li>' + e(t.topicName) + '　' + e(t.score) + '%</li>').join('') + '</ul></div>'
    + '<h2>安排复习计划</h2><form><label>目标分数<input required type="number" name="score" min="0" max="100" value="85"></label>'
    + '<label>考试日期<input required type="date" name="exam" min="' + localDay() + '"></label>'
    + '<label>每周投入（小时）<input required type="number" name="hours" min="0.5" max="168" step="0.5" value="6"></label>'
    + '<label>当前水平<select name="level"><option value="weak">基础较弱</option><option value="medium" selected>中等</option>'
    + '<option value="strong">熟练</option></select></label><button>生成周计划</button></form>'
  on('submit', 'form', async (event, form) => {
    event.preventDefault()
    const values = new FormData(form)
    await generateStudyPlan({ attemptId: attempt.id, subjectId: attempt.subjectId,
      targetScore: Number(values.get('score')), examDate: values.get('exam'), weeklyHours: Number(values.get('hours')),
      currentLevel: values.get('level') })
    navigate('/plan')
  })
}
