import { beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as api from '../src/lib/index.js'
import {
  ALLOWED_FORMATS,
  MAX_FILE_BYTES,
  RECENT_LIMIT,
  PARSE_PHASES,
  STALL_WARNING_MS,
  validateUploadFile,
  getRecentMaterials,
  normalizeProgress,
  formatPhaseLabel,
  isScanLikeError,
  createProgressController,
  resetUploadSessionForTest,
  mountUploadPage,
} from '../src/pages/upload.js'

class FakeClassList {
  constructor() {
    this.set = new Set()
  }
  toggle(cls, force) {
    if (force === undefined) {
      if (this.set.has(cls)) this.set.delete(cls)
      else this.set.add(cls)
    } else if (force) {
      this.set.add(cls)
    } else {
      this.set.delete(cls)
    }
  }
  contains(cls) {
    return this.set.has(cls)
  }
}

class FakeEl extends EventTarget {
  constructor(tag = 'div') {
    super()
    this.tagName = tag.toUpperCase()
    this.classList = new FakeClassList()
    this.dataset = {}
    this._html = ''
    this.textContent = ''
    this.files = []
    this.value = ''
    this.disabled = false
    this.focused = false
    this.scrolled = false
    this.children = []
  }
  get innerHTML() {
    return this._html
  }
  set innerHTML(val) {
    this._html = String(val)
  }
  contains(other) {
    return other === this || this.children.includes(other)
  }
  querySelector(sel) {
    return this._nodes?.[sel] ?? null
  }
  focus() {
    this.focused = true
  }
  scrollIntoView() {
    this.scrolled = true
  }
}

async function flushMicrotasks() {
  for (let i = 0; i < 8; i += 1) {
    await new Promise(resolve => setImmediate(resolve))
  }
}

function createBrowserEnv({ manualRaf = false } = {}) {
  const prevWindow = Object.getOwnPropertyDescriptor(globalThis, 'window')
  const prevElement = Object.getOwnPropertyDescriptor(globalThis, 'Element')
  const prevRaf = Object.getOwnPropertyDescriptor(globalThis, 'requestAnimationFrame')

  const win = new EventTarget()
  const rafTimers = []
  const manualQueue = []

  Object.defineProperty(globalThis, 'window', { configurable: true, writable: true, value: win })
  Object.defineProperty(globalThis, 'Element', { configurable: true, writable: true, value: FakeEl })
  Object.defineProperty(globalThis, 'requestAnimationFrame', {
    configurable: true,
    writable: true,
    value: cb => {
      if (manualRaf) {
        manualQueue.push(cb)
        return manualQueue.length
      }
      const id = setTimeout(cb, 5)
      rafTimers.push(id)
      return id
    },
  })

  function createPage() {
    const dropzone = new FakeEl('div')
    const dropTitle = new FakeEl('p')
    const rejectionsEl = new FakeEl('div')
    const parsingEl = new FakeEl('div')
    const queueEl = new FakeEl('div')
    const recentEl = new FakeEl('div')
    const pasteHintEl = new FakeEl('div')
    const fileInput = new FakeEl('input')
    const pasteTextarea = new FakeEl('textarea')
    const page = new FakeEl('section')
    page.children = [dropzone, dropTitle, rejectionsEl, parsingEl, queueEl, recentEl, pasteHintEl, fileInput, pasteTextarea]
    page._nodes = {
      '[data-c1-dropzone]': dropzone,
      '[data-c1-drop-title]': dropTitle,
      '[data-c1-rejections]': rejectionsEl,
      '[data-c2-parsing]': parsingEl,
      '[data-c1-queue]': queueEl,
      '[data-c1-recent]': recentEl,
      '[data-c2-paste-hint]': pasteHintEl,
      '[data-c1-paste-form] textarea': pasteTextarea,
    }

    const delegated = new Map()
    const on = (evt, sel, fn) => delegated.set(`${evt}|${sel}`, fn)
    const trigger = (evt, sel, eventObj, target) => delegated.get(`${evt}|${sel}`)?.(eventObj, target)
    const navCalls = []
    const toasts = []
    const store = { showToast: (msg, type) => toasts.push({ msg, type }) }

    return {
      page,
      dropzone,
      dropTitle,
      rejectionsEl,
      parsingEl,
      queueEl,
      recentEl,
      pasteHintEl,
      fileInput,
      pasteTextarea,
      on,
      trigger,
      navCalls,
      toasts,
      store,
      async mount(query = {}) {
        return mountUploadPage(page, {
          subjectId: 'subj_primary',
          match: { query },
          on,
          navigate: (p, q) => navCalls.push({ p, q }),
          store,
        })
      },
    }
  }

  return {
    win,
    createPage,
    async flushNextRaf() {
      const cb = manualQueue.shift()
      assert.ok(cb, 'Expected a pending requestAnimationFrame callback')
      cb()
      await flushMicrotasks()
    },
    async flushAllRaf() {
      let steps = 0
      while (manualQueue.length) {
        steps += 1
        assert.ok(steps <= 20, 'RAF flush exceeded safety limit')
        const cb = manualQueue.shift()
        cb()
        await flushMicrotasks()
      }
    },
    teardown() {
      rafTimers.forEach(clearTimeout)
      manualQueue.length = 0
      if (prevWindow) Object.defineProperty(globalThis, 'window', prevWindow)
      else delete globalThis.window
      if (prevElement) Object.defineProperty(globalThis, 'Element', prevElement)
      else delete globalThis.Element
      if (prevRaf) Object.defineProperty(globalThis, 'requestAnimationFrame', prevRaf)
      else delete globalThis.requestAnimationFrame
    },
  }
}

beforeEach(async () => {
  resetUploadSessionForTest()
  await api.resetToSeed()
})

test('upload.js respects red line and keeps no direct parser library imports', () => {
  const src = readFileSync(new URL('../src/pages/upload.js', import.meta.url), 'utf8')
  assert.doesNotMatch(src, /pdfjs-dist|mammoth|jszip|papaparse/i)
  assert.match(src, /from\s+['"]\.\.\/lib\/index\.js['"]/)
})

test('C1 validation blocks unsupported formats, MIME spoofing, empty files and >30MB; recent list caps at 5', () => {
  assert.deepEqual([...ALLOWED_FORMATS], ['pdf', 'docx', 'pptx', 'csv', 'txt'])
  assert.equal(MAX_FILE_BYTES, 30 * 1024 * 1024)
  assert.equal(RECENT_LIMIT, 5)

  for (const name of ['a.pdf', 'b.DOCX', 'c.Pptx', 'd.csv', 'e.txt', 'dir.v1.pdf']) {
    assert.equal(validateUploadFile({ name, size: 512, type: '' }).ok, true, name)
  }
  for (const name of ['pic.png', 'run.exe', 'README', '.env', 'dot.']) {
    const res = validateUploadFile({ name, size: 512, type: '' })
    assert.equal(res.ok, false, name)
    assert.equal(res.code, 'UNSUPPORTED_FORMAT', name)
  }
  assert.equal(validateUploadFile({ name: 'spoof.txt', size: 100, type: 'image/jpeg' }).code, 'UNSUPPORTED_FORMAT')
  assert.equal(validateUploadFile({ name: 'spoof.pdf', size: 100, type: 'application/x-msdownload' }).code, 'UNSUPPORTED_FORMAT')
  assert.equal(validateUploadFile({ name: 'empty.txt', size: 0, type: 'text/plain' }).code, 'EMPTY_FILE')
  assert.equal(validateUploadFile({ name: 'exact30.pdf', size: MAX_FILE_BYTES, type: 'application/pdf' }).ok, true)

  const over = validateUploadFile({ name: 'huge.pptx', size: Math.round(38.2 * 1024 * 1024), type: '' })
  assert.equal(over.ok, false)
  assert.equal(over.code, 'FILE_TOO_LARGE')
  assert.match(over.message, /文件过大（38\.2 MB）/)

  const mats = [
    { id: 'n1', uploadedAt: '2026-12-12T10:00:00Z' },
    { id: 'o1', uploadedAt: '2026-12-10T00:00:00Z' },
    { id: 'o2', uploadedAt: '2026-12-10T00:00:00Z' },
    { id: 'm1', uploadedAt: '2026-12-11T00:00:00Z' },
    { id: 'n2', uploadedAt: '2026-12-12T10:00:00Z' },
    { id: 'x0', uploadedAt: '2026-12-09T00:00:00Z' },
  ]
  assert.deepEqual(getRecentMaterials(mats).map(m => m.id), ['n1', 'n2', 'm1', 'o1', 'o2'])
})

test('C2 enforces strictly 4 phases, labels, clamping and 3-second stall controller', async () => {
  assert.deepEqual([...PARSE_PHASES], ['read', 'extract', 'analyze', 'done'])
  assert.equal(STALL_WARNING_MS, 3000)
  assert.equal(normalizeProgress({ phase: 'invalid', percent: 42 }).phase, 'extract')
  assert.equal(normalizeProgress({ phase: 'read', percent: -10 }).percent, 0)
  assert.equal(normalizeProgress({ phase: 'done', percent: 150 }).percent, 100)
  assert.equal(normalizeProgress({ phase: 'extract', page: 2, total: 8 }).percent, 35)
  assert.equal(formatPhaseLabel({ phase: 'read' }), '读取文件…')
  assert.equal(formatPhaseLabel({ phase: 'extract', page: 3, total: 12 }), '提取第 3 / 12 页')
  assert.equal(formatPhaseLabel({ phase: 'extract', page: 4 }), '提取第 4 页')
  assert.equal(formatPhaseLabel({ phase: 'analyze' }), '计算重点…')
  assert.equal(formatPhaseLabel({ phase: 'done' }), '完成')
  assert.equal(isScanLikeError('未找到可复制的文字，请使用粘贴文本入口。'), true)
  assert.equal(isScanLikeError('无法读取这份资料，请检查文件或粘贴可复制的文字。'), true)

  const events = []
  const ctrl = createProgressController({
    stallMs: 35,
    onUpdate: snap => events.push(snap),
  })
  try {
    ctrl.report({ phase: 'extract', percent: 50, page: 2, total: 5 })
    assert.equal(events.at(-1).phase, 'extract')
    assert.equal(events.at(-1).stalled, false)
    await new Promise(resolve => setTimeout(resolve, 60))
    assert.equal(events.some(ev => ev.stalled === true), true)
    ctrl.report({ phase: 'analyze', percent: 90, page: 5, total: 5 })
    assert.equal(events.at(-1).stalled, false)
    ctrl.complete()
    assert.equal(events.at(-1).phase, 'done')
    assert.equal(events.at(-1).percent, 100)
  } finally {
    ctrl.stop()
  }
})

test('C1 drag highlight, global drop guard and listener cleanup', async () => {
  const env = createBrowserEnv()
  try {
    const p1 = env.createPage()
    const cleanup = await p1.mount()

    const enter1 = new Event('dragenter', { cancelable: true })
    const enter2 = new Event('dragenter', { cancelable: true })
    p1.dropzone.dispatchEvent(enter1)
    p1.dropzone.dispatchEvent(enter2)
    assert.equal(enter1.defaultPrevented, true)
    assert.equal(p1.dropzone.classList.contains('is-dragover'), true)
    assert.equal(p1.dropTitle.textContent, '松手即可加入解析队列')

    p1.dropzone.dispatchEvent(new Event('dragleave', { cancelable: true }))
    assert.equal(p1.dropzone.classList.contains('is-dragover'), true)
    p1.dropzone.dispatchEvent(new Event('dragleave', { cancelable: true }))
    assert.equal(p1.dropzone.classList.contains('is-dragover'), false)

    const winOver = new Event('dragover', { cancelable: true })
    winOver.dataTransfer = { dropEffect: '' }
    env.win.dispatchEvent(winOver)
    assert.equal(winOver.defaultPrevented, true)
    assert.equal(winOver.dataTransfer.dropEffect, 'none')

    const winDrop = new Event('drop', { cancelable: true })
    env.win.dispatchEvent(winDrop)
    assert.equal(winDrop.defaultPrevented, true)

    cleanup()
    const winDropAfter = new Event('drop', { cancelable: true })
    env.win.dispatchEvent(winDropAfter)
    assert.equal(winDropAfter.defaultPrevented, false)
  } finally {
    env.teardown()
    resetUploadSessionForTest()
  }
})

test('C2 single-file auto-navigates without success toast; mixed batch stays on upload page', async () => {
  const env = createBrowserEnv({ manualRaf: true })
  try {
    const p1 = env.createPage()
    const cleanup1 = await p1.mount()
    const good = new File(['函数与图像 对称轴'], 'ok.txt', { type: 'text/plain' })
    const dropEvt1 = new Event('drop', { cancelable: true })
    dropEvt1.dataTransfer = { files: [good] }
    p1.dropzone.dispatchEvent(dropEvt1)

    assert.match(p1.parsingEl.innerHTML, /data-c2-state="parsing"/)
    assert.match(p1.parsingEl.innerHTML, /role="progressbar"/)

    await env.flushAllRaf()
    assert.equal(p1.navCalls.length, 1)
    assert.equal(p1.navCalls[0].p, '/upload')
    assert.ok(p1.navCalls[0].q.materialId)
    assert.equal(p1.toasts.some(t => /成功/.test(t.msg)), false)
    assert.equal(p1.queueEl.innerHTML, '')
    cleanup1()

    resetUploadSessionForTest()
    await api.resetToSeed()

    const p2 = env.createPage()
    const cleanup2 = await p2.mount()
    const mixGood = new File(['概率 方差'], 'mix.txt', { type: 'text/plain' })
    const bad = new File(['x'], 'bad.png', { type: 'image/png' })
    const dropEvt2 = new Event('drop', { cancelable: true })
    dropEvt2.dataTransfer = { files: [mixGood, bad] }
    p2.dropzone.dispatchEvent(dropEvt2)

    await env.flushAllRaf()
    assert.equal(p2.navCalls.length, 0)
    assert.match(p2.rejectionsEl.innerHTML, /bad\.png/)
    assert.match(p2.queueEl.innerHTML, /已完成/)
    assert.match(p2.queueEl.innerHTML, /查看重点清单/)
    cleanup2()
  } finally {
    env.teardown()
    resetUploadSessionForTest()
  }
})

test('C2 failure panel exposes 3 exits and multi-file serial queue isolates errors', async () => {
  const env = createBrowserEnv({ manualRaf: true })
  try {
    const p1 = env.createPage()
    const cleanup1 = await p1.mount()
    const scan = new File(['   '], 'scan_doc.txt', { type: 'text/plain' })
    const dropEvt1 = new Event('drop', { cancelable: true })
    dropEvt1.dataTransfer = { files: [scan] }
    p1.dropzone.dispatchEvent(dropEvt1)

    await env.flushAllRaf()
    assert.match(p1.parsingEl.innerHTML, /data-c2-state="error"/)
    assert.match(p1.parsingEl.innerHTML, /重试/)
    assert.match(p1.parsingEl.innerHTML, /改用粘贴/)
    assert.match(p1.parsingEl.innerHTML, /返回上传/)
    assert.match(p1.parsingEl.innerHTML, /扫描件/)

    p1.trigger('click', '[data-c2-use-paste]', new Event('click'), { dataset: { c2UsePaste: 'scan_doc.txt' } })
    assert.match(p1.pasteHintEl.innerHTML, /scan_doc\.txt/)
    assert.equal(p1.pasteTextarea.focused, true)

    p1.trigger('click', '[data-c2-back-upload]', new Event('click'), {})
    assert.equal(p1.parsingEl.innerHTML, '')
    assert.equal(p1.queueEl.innerHTML, '')
    cleanup1()

    resetUploadSessionForTest()
    await api.resetToSeed()

    const p2 = env.createPage()
    const cleanup2 = await p2.mount()
    const f1 = new File(['函数与图像 对称轴'], 'ok1.txt', { type: 'text/plain' })
    const f2 = new File(['   '], 'blank.txt', { type: 'text/plain' })
    const f3 = new File(['概率 方差 均值'], 'ok2.csv', { type: 'text/csv' })
    const dropEvt2 = new Event('drop', { cancelable: true })
    dropEvt2.dataTransfer = { files: [f1, f2, f3] }
    p2.dropzone.dispatchEvent(dropEvt2)

    assert.match(p2.queueEl.innerHTML, /解析中…/)
    assert.equal((p2.queueEl.innerHTML.match(/等待中/g) || []).length, 2)

    await env.flushAllRaf()
    assert.equal((p2.queueEl.innerHTML.match(/已完成/g) || []).length, 2)
    assert.equal((p2.queueEl.innerHTML.match(/解析失败/g) || []).length, 1)
    assert.equal(p2.navCalls.length, 0)
    cleanup2()
  } finally {
    env.teardown()
    resetUploadSessionForTest()
  }
})

test('C2 leave/return while parsing preserves progress, avoids duplicate parsing, and escapes XSS filenames', async () => {
  const env = createBrowserEnv({ manualRaf: true })
  try {
    const p1 = env.createPage()
    const cleanup1 = await p1.mount()
    const f1 = new File(['函数 图像'], '<script>x</script>.txt', { type: 'text/plain' })
    const f2 = new File(['数列 公差'], 'second.txt', { type: 'text/plain' })
    const dropEvt = new Event('drop', { cancelable: true })
    dropEvt.dataTransfer = { files: [f1, f2] }
    p1.dropzone.dispatchEvent(dropEvt)

    const frozenParsing = p1.parsingEl.innerHTML
    const frozenQueue = p1.queueEl.innerHTML
    cleanup1()

    // Advance f1 while unmounted: unmounted DOM must remain completely frozen.
    await env.flushNextRaf()
    assert.equal(p1.parsingEl.innerHTML, frozenParsing)
    assert.equal(p1.queueEl.innerHTML, frozenQueue)
    assert.equal(p1.navCalls.length, 0)

    // Remount while f2 is still paused in progress.
    const p2 = env.createPage()
    const cleanup2 = await p2.mount()
    assert.match(p2.parsingEl.innerHTML, /data-c2-state="parsing"/)
    assert.match(p2.parsingEl.innerHTML, /second\.txt/)
    assert.equal((p2.queueEl.innerHTML.match(/已完成/g) || []).length, 1)
    assert.equal((p2.queueEl.innerHTML.match(/解析中…/g) || []).length, 1)

    await env.flushNextRaf()
    assert.equal((p2.queueEl.innerHTML.match(/已完成/g) || []).length, 2)
    assert.equal(p2.parsingEl.innerHTML, '')
    assert.doesNotMatch(p2.recentEl.innerHTML, /<script>x<\/script>/)
    assert.match(p2.recentEl.innerHTML, /&lt;script&gt;x&lt;\/script&gt;\.txt/)
    assert.equal((await api.listMaterials('subj_primary')).length, 5)
    assert.equal(p1.parsingEl.innerHTML, frozenParsing)
    cleanup2()
  } finally {
    env.teardown()
    resetUploadSessionForTest()
  }
})

test('C2 leave/return after queue finishes while unmounted still restores completed results', async () => {
  const env = createBrowserEnv({ manualRaf: true })
  try {
    const p1 = env.createPage()
    const cleanup1 = await p1.mount()
    const f1 = new File(['函数 图像'], 'a.txt', { type: 'text/plain' })
    const f2 = new File(['数列 公差'], 'b.txt', { type: 'text/plain' })
    const dropEvt = new Event('drop', { cancelable: true })
    dropEvt.dataTransfer = { files: [f1, f2] }
    p1.dropzone.dispatchEvent(dropEvt)

    const frozenQueue = p1.queueEl.innerHTML
    cleanup1()

    // Finish the entire queue while unmounted.
    await env.flushAllRaf()
    assert.equal(p1.queueEl.innerHTML, frozenQueue)
    assert.equal(p1.navCalls.length, 0)

    // Remount after completion: completed queue and recent list must be hydrated immediately.
    const p2 = env.createPage()
    const cleanup2 = await p2.mount()
    assert.equal((p2.queueEl.innerHTML.match(/已完成/g) || []).length, 2)
    assert.equal(p2.parsingEl.innerHTML, '')
    assert.match(p2.recentEl.innerHTML, /a\.txt/)
    assert.match(p2.recentEl.innerHTML, /b\.txt/)
    assert.equal((await api.listMaterials('subj_primary')).length, 5)
    assert.equal(p1.queueEl.innerHTML, frozenQueue)
    cleanup2()
  } finally {
    env.teardown()
    resetUploadSessionForTest()
  }
})
