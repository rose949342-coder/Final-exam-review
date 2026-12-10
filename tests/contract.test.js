import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import * as api from '../src/lib/index.js'
import { localDay } from '../src/core/store.js'

beforeEach(() => api.resetToSeed())
const subjectId = 'subj_primary'

test('seed is idempotent and filtered questions are independent snapshots', async () => {
  const info = await api.initDataLayer()
  assert.deepEqual(info, await api.initDataLayer())
  assert.equal(info.questionCount, 20)
  assert.equal((await api.listSubjects())[1].status, 'coming_soon')
  assert.equal((await api.getTopicTree(subjectId)).filter(t => t.parentId === null).length, 5)
  const [q] = await api.listQuestions({ subjectId, type: 'multi_choice', topicId: 'top_1', difficulty: 2, year: '2024', limit: 1 })
  q.options[0].text = 'changed'
  assert.notEqual((await api.listQuestions({ type: 'multi_choice' }))[0].options[0].text, 'changed')
  assert.equal((await api.listQuestions({ limit: 0 })).length, 0)
})

test('wrong answers reopen entries, only two correct retries mark them mastered', async () => {
  const [q] = await api.listQuestions({ type: 'multi_choice' })
  const submit = (userAnswer, mode) => api.submitAnswer({ questionId: q.id, userAnswer, mode })
  assert.equal((await submit([])).addedToWrongBook, true)
  await submit(q.answer)
  await submit([...q.answer].reverse(), 'wrong_retry')
  assert.equal((await api.listWrongQuestions())[0].consecutiveCorrect, 1)
  await submit(q.answer, 'wrong_retry')
  assert.deepEqual(await api.getWrongBookStats(subjectId), { total: 1, activeCount: 0, masteredCount: 1 })
  assert.equal((await api.listWrongQuestions()).length, 0)
  await submit([])
  assert.equal((await api.listWrongQuestions())[0].wrongCount, 2)
})

test('diagnostic submission, latest lookup, rule report, weekly plan and reversible check-in', async () => {
  assert.equal(await api.getDiagnosticAttempt(), null)
  const [entry] = await api.listDiagnosticPapers(subjectId)
  const paper = await api.getDiagnosticPaper(entry.id)
  assert.deepEqual(paper.questions.map(q => q.id), paper.questionIds)
  const answers = Object.fromEntries(paper.questions.slice(0, 15).map(q => [q.id, q.answer]))
  const attempt = await api.submitDiagnosticPaper({ paperId: paper.id, answers, durationSec: 60 })
  assert.equal(attempt.score, 75)
  assert.equal(attempt.topicMastery.length, 5)
  assert.equal((await api.getDiagnosticAttempt('latest')).id, attempt.id)
  const input = { subjectId, attemptId: attempt.id, targetScore: 90, examDate: localDay(), weeklyHours: 4 }
  const plan = await api.generateStudyPlan(input)
  assert.equal(plan.weeks.length, 1)
  assert.equal(plan.weeks[0].focusTopicName, attempt.topicMastery.at(-1).topicName)
  const task = { planId: plan.id, weekNumber: 1, taskId: plan.weeks[0].tasks[0].id }
  await api.togglePlanTask({ ...task, completed: true })
  assert.equal((await api.getActiveStudyPlan(subjectId)).weeks[0].tasks[0].completed, true)
  assert.equal((await api.togglePlanTask({ ...task, completed: false })).weeks[0].tasks[0].completed, false)
  assert.equal((await api.enhanceDiagnosticReport({ attempt })).source, 'rule_fallback')
  assert.equal((await api.enhancePlanAdvice({ plan })).weeklyTips.length, 1)
})

test('samples, source pages, topic navigation and honest empty/error states', async () => {
  assert.equal((await api.listMaterials(subjectId)).length, 3)
  const material = await api.parseAndAnalyzeMaterial({ rawText: '引言\f数列的公差与公比' })
  const focus = (await api.getMaterialFocus(material.id)).focusItems[0]
  assert.deepEqual(focus.sourcePages, [2])
  assert.ok((await api.listQuestions({ topicId: focus.matchedTopicId })).length)
  const file = new File(['概率与统计'], 'review.csv')
  assert.equal((await api.parseAndAnalyzeMaterial({ file })).format, 'csv')
  assert.deepEqual((await api.parseAndAnalyzeMaterial({ rawText: '无关内容' })).focusItems, [])
  await assert.rejects(api.parseAndAnalyzeMaterial({ rawText: ' ' }), /文字/)
  await assert.rejects(api.parseAndAnalyzeMaterial({ file: new File([], 'scan.jpg') }), /支持/)
  assert.equal((await api.enhanceMaterialSummary({ material })).source, 'rule_fallback')
  assert.equal((await api.testLlmConnection({})).ok, false)
})

test('package restore is atomic, includes records and cache, excludes local model settings', async () => {
  const pkg = await api.exportDemoPackage()
  const attempt = await api.submitDiagnosticPaper({ paperId: pkg.data.diagnosticPapers[0].id, answers: {} })
  const withAttempt = await api.exportDemoPackage()
  const broken = structuredClone(pkg)
  broken.data.topics[0].parentId = broken.data.topics[0].id
  await assert.rejects(api.importDemoPackage(broken), /无效/)
  assert.equal((await api.getDiagnosticAttempt()).id, attempt.id)
  await api.resetToSeed()
  assert.equal(await api.getDiagnosticAttempt(), null)
  await api.importDemoPackage(withAttempt)
  assert.equal((await api.getDiagnosticAttempt()).id, attempt.id)
  assert.equal(JSON.stringify(withAttempt).includes('apiKey'), false)
  const encoded = api.encodeStateToUrl({ path: '/practice', text: '公差' })
  assert.deepEqual(api.decodeStateFromUrl(encoded), { path: '/practice', text: '公差' })
  assert.equal(api.decodeStateFromUrl('bad'), null)
  assert.throws(() => api.encodeStateToUrl({ apiKey: 'private' }))
})
