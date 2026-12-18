import seed from './seed.json' with { type: 'json' }

// D1–D5 in-memory adapter. Only the data-layer modules access these collections.
export function initialData() {
  return { ...structuredClone(seed), practiceRecords: [], wrongBook: [], diagnosticAttempts: [], studyPlans: [], llmCache: [] }
}
export const data = initialData()

// Temporary persistence for study plans and their diagnostic attempts during mock development.
const STUDY_CACHE_KEY = 'review-demo.b4.plan.v1'

function validPlan(plan) {
  return typeof plan?.id === 'string' && data.subjects.some(s => s.id === plan.subjectId)
    && data.planTemplates.some(t => t.id === plan.templateId) && Array.isArray(plan.weeks)
    && plan.weeks.every(w => Array.isArray(w?.tasks) && w.tasks.every(t => t && typeof t.completed === 'boolean'))
}

export function restoreStudyState() {
  try {
    const saved = JSON.parse(globalThis.localStorage?.getItem(STUDY_CACHE_KEY) || 'null')
    if (!saved || typeof saved !== 'object') return
    if (saved.version === 2 && Array.isArray(saved.studyPlans) && Array.isArray(saved.diagnosticAttempts)) {
      data.diagnosticAttempts = saved.diagnosticAttempts.filter(a =>
        typeof a?.id === 'string' && data.diagnosticPapers.some(p => p.id === a.paperId && p.subjectId === a.subjectId)
        && Array.isArray(a.details) && Array.isArray(a.topicMastery))
      const attemptIds = new Set(data.diagnosticAttempts.map(a => a.id))
      data.studyPlans = saved.studyPlans.filter(validPlan)
        .map(plan => ({ ...plan, attemptId: attemptIds.has(plan.attemptId) ? plan.attemptId : null }))
      return
    }
    // Older B4 previews stored one plan and local check-in dates per subject.
    data.studyPlans = Object.values(saved).filter(entry => validPlan(entry?.plan)).map(({ plan, logs }) => ({
      ...plan, attemptId: null,
      weeks: plan.weeks.map(w => ({ ...w, tasks: w.tasks.map(t => ({
        ...t, checkedDates: Array.isArray(logs?.[t.id]) ? logs[t.id] : [],
      })) })),
    }))
  } catch { /* Treat unavailable or invalid storage as an empty study cache. */ }
}
export function persistStudyState() {
  try {
    globalThis.localStorage?.setItem(STUDY_CACHE_KEY, JSON.stringify({
      version: 2, diagnosticAttempts: data.diagnosticAttempts, studyPlans: data.studyPlans,
    }))
  } catch { /* The current session remains usable if storage is unavailable. */ }
}
restoreStudyState()
export const copy = structuredClone
export function required(rows, id, label) {
  const row = rows.find(item => item.id === id)
  if (!row) throw new Error('找不到' + label + '，请重新选择。')
  return row
}
export function newId(prefix) {
  const bytes = crypto.getRandomValues(new Uint32Array(4))
  return prefix + '_' + [...bytes].map(n => n.toString(16).padStart(8, '0')).join('')
}
export function bySubject(rows, subjectId) {
  return rows.filter(row => !subjectId || row.subjectId === subjectId)
}
