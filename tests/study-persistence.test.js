import test from 'node:test'
import assert from 'node:assert/strict'
import { data, initialData, restoreStudyState } from '../src/lib/db.js'
import { listDiagnosticPapers, submitDiagnosticPaper, generateStudyPlan, getActiveStudyPlan,
  togglePlanTask, exportDemoPackage, importDemoPackage, resetToSeed } from '../src/lib/index.js'
import { mountProgressPage } from '../src/pages/studyProgress.js'
import { localDay } from '../src/core/store.js'

test('study progress survives refresh, remains editable and respects demo reset and import', async () => {
  const cache = new Map()
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    getItem: key => cache.get(key) ?? null,
    setItem: (key, value) => cache.set(key, value),
    removeItem: key => cache.delete(key),
  } })
  try {
    await resetToSeed()
    const subjectId = 'subj_primary'
    const [paper] = await listDiagnosticPapers(subjectId)
    const attempt = await submitDiagnosticPaper({ paperId: paper.id })
    const plan = await generateStudyPlan({ subjectId, attemptId: attempt.id,
      examDate: localDay(), targetScore: 85, weeklyHours: 4 })
    const toggle = { planId: plan.id, weekNumber: 1, taskId: plan.weeks[0].tasks[0].id }
    await togglePlanTask({ ...toggle, completed: true })
    const saved = await exportDemoPackage()

    // Replace the mock memory exactly as a page reload does, then restore storage.
    Object.assign(data, initialData())
    restoreStudyState()
    const restored = await getActiveStudyPlan(subjectId)
    assert.equal(restored.id, plan.id)
    assert.equal(restored.weeks[0].tasks[0].completed, true)
    assert.deepEqual(restored.weeks[0].tasks[0].checkedDates, [localDay()])

    const page = { innerHTML: '', querySelector() { return { innerHTML: '' } } }
    await mountProgressPage(page, { subjectId, on() {} })
    assert.match(page.innerHTML, /已完成 1 \//)
    await togglePlanTask({ ...toggle, completed: false })
    assert.equal((await getActiveStudyPlan(subjectId)).weeks[0].tasks[0].completed, false)

    await resetToSeed()
    restoreStudyState()
    assert.equal(await getActiveStudyPlan(subjectId), null)
    await importDemoPackage(saved)
    Object.assign(data, initialData())
    restoreStudyState()
    assert.equal((await getActiveStudyPlan(subjectId)).weeks[0].tasks[0].completed, true)
  } finally {
    await resetToSeed()
    delete globalThis.localStorage
  }
})
