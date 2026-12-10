import { data, bySubject, copy, newId, required } from './db.js'

export function grade(question, answer) {
  if (question.type === 'multi_choice') {
    return Array.isArray(answer) && answer.length === question.answer.length
      && question.answer.every(key => answer.includes(key))
  }
  return typeof answer === 'string' && answer.trim().toLowerCase() === String(question.answer).trim().toLowerCase()
}

export async function listQuestions({ subjectId, topicId, type, year, difficulty, limit } = {}) {
  const rows = bySubject(data.questions, subjectId).filter(q =>
    (!topicId || q.topicId === topicId) && (!type || q.type === type)
    && (!year || q.year === String(year)) && (difficulty == null || q.difficulty === Number(difficulty)))
  return copy(limit == null ? rows : rows.slice(0, Math.max(0, limit)))
}
export async function submitAnswer({ questionId, userAnswer, mode = 'practice', sessionId = 'default' }) {
  const question = required(data.questions, questionId, '题目')
  const { subjectId, topicId, explanation, answer: correctAnswer } = question
  const isCorrect = grade(question, userAnswer)
  const now = new Date().toISOString()
  const record = { id: newId('rec'), questionId, subjectId, topicId, mode, sessionId,
    userAnswer: copy(userAnswer), isCorrect, createdAt: now }
  let entry = data.wrongBook.find(row => row.questionId === questionId)
  const addedToWrongBook = !isCorrect && !entry
  if (addedToWrongBook) {
    entry = { questionId, subjectId, topicId, wrongCount: 0, consecutiveCorrect: 0, status: 'active' }
    data.wrongBook.push(entry)
  }
  if (entry) {
    if (!isCorrect) {
      entry.wrongCount++
      entry.consecutiveCorrect = 0
      entry.status = 'active'
    } else if (entry.status === 'active' && mode === 'wrong_retry') {
      entry.consecutiveCorrect++
      if (entry.consecutiveCorrect >= 2) entry.status = 'mastered'
    }
    entry.lastUserAnswer = copy(userAnswer)
    entry.updatedAt = now
  }
  data.practiceRecords.push(record)
  return copy({ questionId, isCorrect, correctAnswer, explanation, addedToWrongBook, wrongBookEntry: entry ?? null })
}
export async function listWrongQuestions({ subjectId, topicId, onlyActive = true } = {}) {
  return copy(bySubject(data.wrongBook, subjectId)
    .filter(row => (!topicId || row.topicId === topicId) && (!onlyActive || row.status === 'active'))
    .map(row => ({ ...row, question: required(data.questions, row.questionId, '错题') })))
}
export async function getWrongBookStats(subjectId) {
  const list = bySubject(data.wrongBook, subjectId)
  const masteredCount = list.filter(row => row.status === 'mastered').length
  return { total: list.length, activeCount: list.length - masteredCount, masteredCount }
}
