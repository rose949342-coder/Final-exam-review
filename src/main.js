import './styles/base.css'
import './styles/a.css'
import { createRouter } from './core/router.js'
import { store } from './core/store.js'
import { delegate } from './core/dom.js'
import { initDataLayer } from './lib/index.js'
import { renderNavbar } from './components/navbar.js'
import { renderError, renderLoading, renderToast } from './components/states.js'
import { routes } from './appRoutes.js'

const app = document.querySelector('#app')
app.innerHTML = '<header></header><main id="content"></main><div class="toast" aria-live="polite"></div>'
const main = app.querySelector('main')
const header = app.querySelector('header')
const toast = app.querySelector('.toast')
let toastTimer
function renderHeader() { header.innerHTML = renderNavbar(store.getState()) }
store.subscribe(renderHeader, s => s.route)
store.subscribe(renderHeader, s => s.ui.offline)
store.subscribe(value => {
  toast.innerHTML = renderToast(value)
  clearTimeout(toastTimer)
  if (value) toastTimer = setTimeout(() => store.clearToast(), 4500)
}, s => s.ui.toast)
function syncNetwork() {
  store.setState(s => ({ ui: { ...s.ui, offline: !navigator.onLine } }))
}
window.addEventListener('online', syncNetwork)
window.addEventListener('offline', syncNetwork)
renderHeader()

let unmount = () => {}
const router = createRouter(routes, { onChange: mount })
async function mount(match) {
  unmount()
  const removers = []
  const page = document.createElement('section')
  const feedback = document.createElement('div')
  main.replaceChildren(page, feedback)
  page.innerHTML = renderLoading()
  unmount = () => removers.splice(0).forEach(remove => remove())
  store.setState({ route: { path: match.path, query: match.query, params: match.params } })
  function on(event, selector, handler) {
    removers.push(delegate(page, event, selector, async (...args) => {
      feedback.replaceChildren()
      try { await handler(...args) } catch (error) { feedback.innerHTML = renderError(error.message) }
    }))
  }
  try {
    const cleanup = await match.route.mount(page, { store, match, on,
      subjectId: store.getState().activeSubjectId,
      navigate(path, query) { if (page.isConnected) router.navigate(path, query) },
    })
    if (typeof cleanup === 'function') removers.push(cleanup)
    if (!page.isConnected) removers.splice(0).forEach(remove => remove())
  } catch (error) {
    page.innerHTML = renderError(error.message) + '<a href="#/">返回首页</a>'
  }
}
async function start() {
  main.innerHTML = renderLoading()
  store.setState({ loading: true })
  try {
    await initDataLayer()
    store.setState({ initialized: true, loading: false })
    router.start()
  } catch (error) {
    store.setState({ loading: false, error: error.message })
    main.innerHTML = renderError(error.message)
  }
}
start()
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {
    store.showToast('离线缓存不可用，请保持当前页面打开。', 'warning')
  })
}
