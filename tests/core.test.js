import test from 'node:test'
import assert from 'node:assert/strict'
import { routes } from '../src/appRoutes.js'
import { buildHash, createRouter, matchRoute, parseHash } from '../src/core/router.js'
import { createStore, localDay } from '../src/core/store.js'
import { escapeHtml } from '../src/core/dom.js'

test('all contracted paths, encoded dynamic segments, fallback and query round-trip', () => {
  for (const route of routes.filter(r => r.path !== '*')) {
    assert.equal(matchRoute(route.path.replace(/:\w+/, 'sample'), routes).route, route)
  }
  const hash = buildHash('/practice/' + encodeURIComponent('第一章/基础'), { from: 'a&b', mode: 'wrong' })
  const { path, query } = parseHash(hash)
  assert.deepEqual(query, { from: 'a&b', mode: 'wrong' })
  assert.equal(matchRoute(path, routes).params.topicId, '第一章/基础')
  assert.equal(matchRoute('/practice/%zz', routes).route.path, '*')
  assert.equal(matchRoute('/absent', routes).route.path, '*')
  assert.equal(parseHash('#/practice?type=a?b').query.type, 'a?b')
  assert.match(escapeHtml('<x title="&">'), /&lt;x title=&quot;&amp;&quot;&gt;/)
})

test('router current state follows hash changes and stops notifying after stop', () => {
  const browser = new EventTarget()
  browser.location = { hash: '' }
  globalThis.window = browser
  try {
    let changes = 0
    const router = createRouter(routes, { onChange: () => changes++ })
    router.start()
    router.start()
    assert.equal(changes, 1)
    router.navigate('/report/example', { from: 'test' })
    browser.dispatchEvent(new Event('hashchange'))
    assert.equal(router.getCurrent().params.attemptId, 'example')
    router.stop()
    browser.dispatchEvent(new Event('hashchange'))
    assert.equal(changes, 2)
  } finally { delete globalThis.window }
})

test('store snapshots are immutable, selected subscriptions and settings have separate lifetimes', () => {
  const values = new Map()
  const storage = { getItem: k => values.get(k), setItem: (k,v) => values.set(k,v), removeItem: k => values.delete(k) }
  const store = createStore({ storage })
  const toasts = []
  const unsubscribe = store.subscribe(t => toasts.push(t?.message), s => s.ui.toast)
  store.setState({ loading: true })
  store.showToast('完成', 'success')
  unsubscribe()
  store.clearToast()
  assert.deepEqual(toasts, ['完成'])
  assert.throws(() => { store.getState().llmConfig.enabled = true }, TypeError)
  store.setState(s => ({ llmConfig: { ...s.llmConfig, model: 'custom' }, llmUsage: { date: '2000-01-01', count: 2 } }))
  const reloaded = createStore({ storage }).getState()
  assert.equal(reloaded.loading, false)
  assert.equal(reloaded.llmConfig.model, 'custom')
  assert.deepEqual(reloaded.llmUsage, { date: localDay(), count: 0 })
  store.resetSettings()
  assert.equal(values.size, 0)
})
