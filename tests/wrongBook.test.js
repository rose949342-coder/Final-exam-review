import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as api from '../src/lib/index.js'
import { selectRetryQuestions } from '../src/pages/wrongRetry.js'

test('移出仅影响当前学科的待重练项，保留历史，重新答错后再次收录', async () => {
  await api.resetToSeed()
  const [q] = await api.listQuestions()
  const key = { questionId: q.id, subjectId: q.subjectId }
  const answerWrong = () => api.submitAnswer({ questionId: q.id, userAnswer: 'incorrect' })
  await answerWrong()
  await assert.rejects(api.removeWrongQuestion({ ...key, subjectId: 'other' }))
  assert.equal((await api.listWrongQuestions()).length, 1)
  await api.removeWrongQuestion(key)
  await assert.rejects(api.removeWrongQuestion(key))
  const pack = await api.exportDemoPackage()
  assert.equal(pack.data.practiceRecords.length, 1)
  await api.importDemoPackage(pack)
  assert.equal((await api.getWrongBookStats(q.subjectId)).activeCount, 0)
  await answerWrong()
  assert.equal((await api.listWrongQuestions())[0].wrongCount, 1)
  for (let i = 0; i < 2; i++) {
    await api.submitAnswer({ questionId: q.id, userAnswer: q.answer, mode: 'wrong_retry' })
  }
  await assert.rejects(api.removeWrongQuestion(key))
  assert.equal((await api.getWrongBookStats(q.subjectId)).masteredCount, 1)
})

test('错题重练精确选题，批量不重复且最多 20 题，恢复时沿用原题序', () => {
  const rows = Array.from({ length: 35 }, (_, i) => ({
    questionId: 'q' + i, question: { id: 'q' + i },
  }))
  assert.deepEqual(selectRetryQuestions(rows, 'q34'), [rows[34].question])
  assert.deepEqual(selectRetryQuestions(rows, 'absent'), [])
  const small = rows.slice(0, 8)
  assert.deepEqual(selectRetryQuestions(small), small.map(row => row.question))
  const batch = selectRetryQuestions(rows)
  const ids = batch.map(q => q.id)
  assert.equal(batch.length, 20)
  assert.equal(new Set(ids).size, 20)
  assert.deepEqual(selectRetryQuestions(rows, null, ids), batch)
  const remaining = rows.filter(row => row.questionId !== ids[0])
  assert.ok(selectRetryQuestions(remaining, null, ids).every(q => q.id !== ids[0]))
})
