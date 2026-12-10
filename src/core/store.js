const storageKey = 'review-demo.settings.v1'
const preferenceKeys = ['activeSubjectId', 'llmConfig', 'llmUsage']

export function localDay(date = new Date()) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}

function defaults() {
  return {
    initialized: false, loading: false, error: null, activeSubjectId: 'subj_primary',
    route: { path: '/', params: {}, query: {} },
    llmConfig: { enabled: false, baseUrl: 'https://api.openai.com/v1', apiKey: '',
      model: 'gpt-4o-mini', dailyLimit: 20, maxChars: 6000 },
    llmUsage: { date: localDay(), count: 0 },
    ui: { toast: null, offline: globalThis.navigator?.onLine === false },
  }
}

function immutable(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.values(value).forEach(immutable)
    Object.freeze(value)
  }
  return value
}

export function createStore(options = {}) {
  let storage
  const initial = defaults()
  try {
    storage = 'storage' in options ? options.storage : globalThis.localStorage
    const saved = JSON.parse(storage?.getItem(storageKey) || '{}')
    if (typeof saved.activeSubjectId === 'string') initial.activeSubjectId = saved.activeSubjectId
    for (const [key, value] of Object.entries(initial.llmConfig)) {
      if (typeof saved.llmConfig?.[key] === typeof value) initial.llmConfig[key] = saved.llmConfig[key]
    }
    if (saved.llmUsage?.date === localDay() && Number.isInteger(saved.llmUsage.count)) {
      initial.llmUsage.count = Math.max(0, saved.llmUsage.count)
    }
  } catch { /* Settings are optional in private browsing. */ }

  let state = immutable(initial)
  const subscriptions = new Set()
  function setState(patchOrFn) {
    const changes = typeof patchOrFn === 'function' ? patchOrFn(state) : patchOrFn
    const keys = Object.keys(changes).filter(key => !Object.is(changes[key], state[key]))
    if (!keys.length) return state
    const before = state
    state = immutable({ ...before, ...structuredClone(changes) })
    if (keys.some(key => preferenceKeys.includes(key))) {
      try {
        storage?.setItem(storageKey, JSON.stringify(Object.fromEntries(preferenceKeys.map(key => [key, state[key]]))))
      } catch { /* Keep preferences in memory if storage is unavailable. */ }
    }
    for (const { selector, listener } of subscriptions) {
      const previous = selector(before)
      const next = selector(state)
      if (!Object.is(previous, next)) listener(next, previous)
    }
    return state
  }
  return {
    getState: () => state, setState,
    subscribe(listener, selector = snapshot => snapshot) {
      const entry = { listener, selector }
      subscriptions.add(entry)
      return () => subscriptions.delete(entry)
    },
    showToast(message, type = 'info') {
      setState({ ui: { ...state.ui, toast: { id: Date.now(), message, type } } })
    },
    clearToast() { setState({ ui: { ...state.ui, toast: null } }) },
    resetSettings() {
      const fresh = defaults()
      setState(Object.fromEntries(preferenceKeys.map(key => [key, fresh[key]])))
      try { storage?.removeItem(storageKey) } catch { /* Private mode. */ }
    },
  }
}
export const store = createStore()
