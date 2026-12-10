import seed from './seed.json' with { type: 'json' }

// D1–D5 in-memory adapter. Only the data-layer modules access these collections.
export function initialData() {
  return { ...structuredClone(seed), practiceRecords: [], wrongBook: [], diagnosticAttempts: [], studyPlans: [], llmCache: [] }
}
export const data = initialData()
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
