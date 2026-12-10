import { data, copy, bySubject } from './db.js'
export async function initDataLayer() {
  return { ready: true, subjectCount: data.subjects.length, questionCount: data.questions.length }
}
export async function listSubjects() { return copy(data.subjects) }
export async function getTopicTree(subjectId) {
  return copy(bySubject(data.topics, subjectId).sort((a, b) => a.order - b.order))
}
