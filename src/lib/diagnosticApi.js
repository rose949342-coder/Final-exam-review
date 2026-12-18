import { bySubject, copy, data, newId, required, persistStudyState } from './db.js'
import { grade } from './practiceApi.js'
import { localDay } from '../core/store.js'

export async function listDiagnosticPapers(subjectId) { return copy(bySubject(data.diagnosticPapers, subjectId)) }
export async function getDiagnosticPaper(paperId) {
  const paper = required(data.diagnosticPapers, paperId, '诊断卷')
  return copy({ ...paper, questions: paper.questionIds.map(id => required(data.questions, id, '题目')) })
}
export async function submitDiagnosticPaper({ paperId, answers = {}, durationSec = 0 }) {
  const paper = await getDiagnosticPaper(paperId)
  const topics = bySubject(data.topics, paper.subjectId)
  const axes = topics.filter(t => t.parentId === null).sort((a,b) => a.order-b.order).slice(0,5)
  const mastery = axes.map(t => ({ topicId: t.id, topicName: t.name, total: 0, correct: 0 }))
  const details = paper.questions.map(q => {
    const userAnswer = answers[q.id] ?? null
    const isCorrect = grade(q, userAnswer)
    let topic = topics.find(t => t.id === q.topicId)
    while (topic?.parentId) topic = topics.find(t => t.id === topic.parentId)
    const axis = mastery.find(t => t.topicId === topic?.id)
    if (axis) { axis.total++; if (isCorrect) axis.correct++ }
    return { questionId: q.id, topicId: q.topicId, userAnswer: copy(userAnswer), correctAnswer: q.answer, isCorrect }
  })
  for (const axis of mastery) {
    axis.score = axis.total ? Math.round(axis.correct * 100 / axis.total) : 0
    axis.level = axis.score >= 80 ? 'strong' : axis.score >= 60 ? 'medium' : 'weak'
  }
  const correctCount = details.filter(d => d.isCorrect).length
  const attempt = { id: newId('attempt'), subjectId: paper.subjectId, paperId,
    score: Math.round(100 * correctCount / details.length), correctCount, totalCount: details.length,
    durationSec, topicMastery: mastery, details, createdAt: new Date().toISOString() }
  data.diagnosticAttempts.unshift(attempt)
  persistStudyState()
  return copy(attempt)
}
export async function getDiagnosticAttempt(attemptId) {
  const latest = !attemptId || attemptId === 'latest'
  return copy((latest ? data.diagnosticAttempts[0] : data.diagnosticAttempts.find(a => a.id === attemptId)) ?? null)
}
export async function generateStudyPlan({ attemptId, subjectId, targetScore, examDate, weeklyHours,
  currentLevel = 'medium', templateId }) {
  const attempt = attemptId && attemptId !== 'latest' ? required(data.diagnosticAttempts, attemptId, '测评记录')
    : bySubject(data.diagnosticAttempts, subjectId)[0]
  const days = (Date.parse(examDate) - Date.parse(localDay())) / 86400000 + 1
  if (!Number.isInteger(days) || days < 1 || days > 3660 || !Number.isFinite(weeklyHours)
    || weeklyHours <= 0 || weeklyHours > 168 || !Number.isFinite(targetScore) || targetScore < 0 || targetScore > 100
    || !['weak','medium','strong'].includes(currentLevel) || (attempt && subjectId !== attempt.subjectId)) {
    throw new Error('请检查诊断学科、目标分、未来考试日期和每周可用时长。')
  }
  const topics = attempt ? [...attempt.topicMastery].sort((a,b) => a.score-b.score)
    : bySubject(data.topics, subjectId).map(t => ({ topicId: t.id, topicName: t.name }))
  if (!topics.length) throw new Error('该学科尚无知识点。')
  const suggested = weeklyHours < 4 ? 'tpl_light' : days <= 21 || currentLevel === 'weak' ? 'tpl_intensive' : 'tpl_balanced'
  const template = required(data.planTemplates, templateId || suggested, '计划模板')
  const weeks = Array.from({ length: Math.ceil(days / 7) }, (_, i) => {
    const focus = topics[i % topics.length]
    const titles = [template.name + '练习：' + focus.topicName, '复盘本周错题']
    if (template.id === 'tpl_intensive') titles.push('限时诊断自测')
    return { weekNumber: i + 1, focusTopicName: focus.topicName, tasks: titles.map((title,j) => ({
      id: 'w' + (i + 1) + '_t' + (j + 1), title, topicId: focus.topicId, completed: false })) }
  })
  const now = new Date().toISOString()
  const plan = { id: newId('plan'), subjectId, attemptId: attempt?.id ?? null, targetScore, examDate,
    weeklyHours, currentLevel, templateId: template.id, weeks, createdAt: now, updatedAt: now }
  data.studyPlans.unshift(plan)
  persistStudyState()
  return copy(plan)
}
export async function getActiveStudyPlan(subjectId) { return copy(bySubject(data.studyPlans, subjectId)[0] ?? null) }
export async function togglePlanTask({ planId, weekNumber, taskId, completed }) {
  const plan = required(data.studyPlans, planId, '计划')
  const task = plan.weeks.find(w => w.weekNumber === weekNumber)?.tasks.find(t => t.id === taskId)
  if (!task || typeof completed !== 'boolean') throw new Error('任务或打卡状态无效。')
  if (task.completed !== completed) {
    const day = localDay()
    const dates = Array.isArray(task.checkedDates) ? task.checkedDates : []
    task.checkedDates = completed ? [...new Set([...dates, day])] : dates.filter(date => date !== day)
    task.completed = completed
    plan.updatedAt = new Date().toISOString()
    persistStudyState()
  }
  return copy(plan)
}
