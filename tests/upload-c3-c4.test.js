import { test } from 'node:test'
import assert from 'node:assert/strict'
import { routes } from '../src/appRoutes.js'
import {
  PAGE_CHIP_LIMIT,
  PASTE_MIN_CHARS,
  PRACTICE_LIMIT,
  buildPracticeHref,
  canUseMaterialAi,
  countPasteChars,
  getFocusScore,
  getPasteShortfall,
  getSourcePageChips,
  renderMaterialFocusPage,
  sortFocusItems,
} from '../src/pages/upload.js'

const material = {
  id: 'mat_1',
  subjectId: 'subj_primary',
  title: '测试资料',
  format: 'pptx',
  pageCount: 12,
  focusItems: [
    {
      id: 'f1',
      keyword: '重点 A',
      score: 77,
      hitCount: 3,
      matchedTopicId: 'top_1',
      sourcePages: [4, 1, 2, 3],
      snippet: '第一行原文\n第二行原文',
    },
  ],
}

test('C3 sorts focus items by score descending and clamps scores to 0-100', () => {
  const sorted = sortFocusItems([
    { id: 'low', score: 20 },
    { id: 'bad', score: 'nope' },
    { id: 'high', score: 90 },
    { id: 'over', score: 140 },
  ])
  assert.deepEqual(sorted.map(item => item.id), ['over', 'high', 'low', 'bad'])
  assert.equal(getFocusScore({ score: 140 }), 100)
  assert.equal(getFocusScore({ score: -5 }), 0)
  assert.equal(getFocusScore(null), 0)
})

test('C3 keeps at most 3 source-page chips and folds the rest into +N', () => {
  assert.equal(PAGE_CHIP_LIMIT, 3)
  assert.deepEqual(getSourcePageChips([9, 2, 2, 5, 7]), {
    visible: [2, 5, 7],
    hiddenCount: 1,
    all: [2, 5, 7, 9],
  })
  assert.deepEqual(getSourcePageChips([]), { visible: [], hiddenCount: 0, all: [] })
  assert.deepEqual(getSourcePageChips([0, -1, 'x']), { visible: [], hiddenCount: 0, all: [] })
})

test('C3 renders bar width, page chips, +N, snippet, and the four-parameter practice link', () => {
  const html = renderMaterialFocusPage(material, { hasApiKey: false })
  assert.match(html, /style="width: 77%"/)
  assert.equal((html.match(/data-c3-toggle=/g) || []).length, 4)
  assert.match(html, /\+1<\/button>/)
  assert.match(html, /第一行原文\n第二行原文/)
  assert.match(html, /data-c3-snippet/)
  assert.match(html, /href="#\/practice\/top_1\?/)
  assert.match(html, /pointIds=top_1/)
  assert.match(html, /limit=10/)
  assert.match(html, /from=doc%3Amat_1/)
})

test('C3 hides the AI button without a key and shows it with a key', () => {
  assert.equal(canUseMaterialAi(null), false)
  assert.equal(canUseMaterialAi({ apiKey: '' }), false)
  assert.equal(canUseMaterialAi({ apiKey: 'sk-demo' }), true)

  const noKey = renderMaterialFocusPage(material, { hasApiKey: false })
  const withKey = renderMaterialFocusPage(material, { hasApiKey: true })
  assert.equal(noKey.includes('data-c3-ai>'), false)
  assert.equal(withKey.includes('data-c3-ai>'), true)
})

test('C3 empty focus list points to changing the file or subject', () => {
  const empty = renderMaterialFocusPage({ ...material, focusItems: [] }, { hasApiKey: true })
  assert.match(empty, /没有匹配到考察重点/)
  assert.match(empty, /换一份文件/)
  assert.match(empty, /返回首页/)
  assert.equal(empty.includes('data-c3-ai>'), false)
})

test('C3 practice link carries subjectId, pointIds, limit and from', () => {
  const href = buildPracticeHref(
    { id: 'mat_1', subjectId: 'subj_primary' },
    { matchedTopicId: 'top_1' },
  )
  assert.equal(PRACTICE_LIMIT, 10)
  assert.match(href, /^#\/practice\/top_1\?/)
  const query = new URLSearchParams(href.split('?')[1])
  assert.equal(query.get('subjectId'), 'subj_primary')
  assert.equal(query.get('pointIds'), 'top_1')
  assert.equal(query.get('limit'), '10')
  assert.equal(query.get('from'), 'doc:mat_1')

  const multi = buildPracticeHref(
    { id: 'mat_2', subjectId: 'subj_primary' },
    { pointIds: ['p1', 'p2'] },
  )
  const multiQuery = new URLSearchParams(multi.split('?')[1])
  assert.equal(multiQuery.get('pointIds'), 'p1,p2')
  assert.match(multi, /^#\/practice\/p1\?/)
  assert.equal(buildPracticeHref({ id: 'm' }, {}), '')
})

test('C4 requires at least 200 characters and reports the shortfall', () => {
  assert.equal(PASTE_MIN_CHARS, 200)
  assert.equal(countPasteChars('  第一行\n第二行  '), 7)
  assert.equal(getPasteShortfall('a'.repeat(199)), 1)
  assert.equal(getPasteShortfall('a'.repeat(200)), 0)
  assert.equal(getPasteShortfall('a'.repeat(260)), 0)
  assert.equal(getPasteShortfall('   '), 200)
})

test('C3/C4 task-doc routes are registered as aliases without removing /upload', () => {
  assert.ok(routes.some(route => route.path === '/upload'))
  assert.ok(routes.some(route => route.path === '/c/analysis/:docId'))
  assert.ok(routes.some(route => route.path === '/c/paste'))
})
