import { getActiveStudyPlan, togglePlanTask } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState } from '../components/states.js'
export async function mountPlanPage(el, { subjectId, on }) {
  const plan = await getActiveStudyPlan(subjectId)
  el.innerHTML = '<h1>学习计划</h1>' + (plan ? '<p>考试日期 ' + e(plan.examDate) + '　每周 ' + e(plan.weeklyHours) + ' 小时</p>'
    + plan.weeks.map(w => '<fieldset><legend>第 ' + e(w.weekNumber) + ' 周 · ' + e(w.focusTopicName) + '</legend>'
      + w.tasks.map(t => '<label class="choice"><input type="checkbox" data-task="' + e(t.id)
        + '" data-week="' + e(w.weekNumber) + '" ' + (t.completed ? 'checked' : '') + '> ' + e(t.title) + '</label>').join('')
      + '</fieldset>').join('') : renderEmptyState('完成测评后，可从报告生成周计划。') + '<a href="#/report">查看最近报告</a>')
  on('change', '[data-task]', async (_, input) => {
    await togglePlanTask({ planId: plan.id, weekNumber: Number(input.dataset.week), taskId: input.dataset.task, completed: input.checked })
  })
}
