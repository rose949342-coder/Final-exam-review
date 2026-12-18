import LZString from 'lz-string'
import { data, initialData, copy, persistStudyState } from './db.js'

function check(valid) {
  if (!valid) throw new Error('演示包格式、版本或数据引用无效，原数据已保留。')
}
function publicJson(value) {
  return JSON.stringify(value, (key, item) => {
    if (['apiKey','llmConfig','authorization','__proto__','constructor','prototype'].includes(key)) {
      throw new Error('分享数据中含有设置或保留字段。')
    }
    return item
  })
}
function indexed(rows, key = 'id') {
  const ids = new Set()
  for (const row of rows) {
    check(row && typeof row[key] === 'string' && row[key] && !ids.has(row[key]))
    ids.add(row[key])
  }
  return ids
}

// Validate into a separate snapshot before replacing any live collection.
function validate(pkg) {
  check(pkg?.version === 1 && pkg.data)
  const snapshot = {}
  for (const key of Object.keys(data)) {
    check(Array.isArray(pkg.data[key]))
    snapshot[key] = copy(pkg.data[key])
  }
  publicJson(snapshot)
  const { subjects, topics, questions, diagnosticPapers, planTemplates, practiceRecords, wrongBook,
    diagnosticAttempts, studyPlans, materials, llmCache } = snapshot
  const subjectIds = indexed(subjects)
  const topicIds = indexed(topics)
  const questionIds = indexed(questions)
  const paperIds = indexed(diagnosticPapers)
  const attemptIds = indexed(diagnosticAttempts)
  const templateIds = indexed(planTemplates)
  indexed(wrongBook, 'questionId')
  indexed(practiceRecords)
  indexed(studyPlans)
  indexed(materials)
  check(subjects.some(s => s.status === 'active'))
  const topicById = new Map(topics.map(t => [t.id, t]))
  for (const topic of topics) {
    check(subjectIds.has(topic.subjectId) && typeof topic.name === 'string'
      && Array.isArray(topic.keywords) && topic.keywords.every(k => typeof k === 'string'))
    const seen = new Set([topic.id])
    let node = topic
    while (node.parentId !== null) {
      node = topicById.get(node.parentId)
      check(node && node.subjectId === topic.subjectId && !seen.has(node.id))
      seen.add(node.id)
    }
  }
  for (const q of questions) {
    check(topicById.get(q.topicId)?.subjectId === q.subjectId && subjectIds.has(q.subjectId)
      && typeof q.stem === 'string' && Array.isArray(q.options)
      && q.options.every(o => o && typeof o.key === 'string' && typeof o.text === 'string')
      && (q.type === 'multi_choice' ? Array.isArray(q.answer) : typeof q.answer === 'string'))
  }
  for (const p of diagnosticPapers) check(subjectIds.has(p.subjectId) && Array.isArray(p.questionIds)
    && p.questionIds.length && p.questionIds.every(id => questionIds.has(id)))
  for (const r of [...practiceRecords, ...wrongBook]) check(questionIds.has(r.questionId) && subjectIds.has(r.subjectId))
  for (const a of diagnosticAttempts) check(paperIds.has(a.paperId) && Array.isArray(a.details)
    && Array.isArray(a.topicMastery) && a.topicMastery.every(t => t && topicIds.has(t.topicId)))
  for (const p of studyPlans) check(subjectIds.has(p.subjectId) && templateIds.has(p.templateId)
    && (!p.attemptId || attemptIds.has(p.attemptId)) && Array.isArray(p.weeks)
    && p.weeks.every(w => w && Array.isArray(w.tasks) && w.tasks.every(t => t && typeof t.completed === 'boolean')))
  for (const m of materials) check(subjectIds.has(m.subjectId) && Array.isArray(m.focusItems)
    && m.focusItems.every(f => f && Array.isArray(f.sourcePages) && (!f.matchedTopicId || topicIds.has(f.matchedTopicId))))
  for (const c of llmCache) check(c && typeof c.feature === 'string' && typeof c.recordId === 'string' && c.result?.source === 'llm')
  return snapshot
}

export async function exportDemoPackage() {
  return { version: 1, exportedAt: new Date().toISOString(), data: JSON.parse(publicJson(data)) }
}
export async function importDemoPackage(pkgJson) {
  Object.assign(data, validate(pkgJson))
  persistStudyState()
  return { importedAt: new Date().toISOString(), questionCount: data.questions.length, wrongCount: data.wrongBook.length }
}
export async function resetToSeed() {
  Object.assign(data, initialData())
  persistStudyState()
  return { reset: true }
}
export function encodeStateToUrl(payload) { return LZString.compressToEncodedURIComponent(publicJson(payload)) }
export function decodeStateFromUrl(str) {
  try {
    const value = JSON.parse(LZString.decompressFromEncodedURIComponent(str))
    if (!value || typeof value !== 'object') return null
    publicJson(value)
    return value
  } catch { return null }
}
