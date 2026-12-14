import { listMaterials, getMaterialFocus, parseAndAnalyzeMaterial } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState } from '../components/states.js'

export const ALLOWED_FORMATS = Object.freeze(['pdf', 'docx', 'pptx', 'csv', 'txt'])
export const MAX_FILE_BYTES = 30 * 1024 * 1024
export const RECENT_LIMIT = 5

const DISALLOWED_MIME_PREFIXES = ['image/', 'video/', 'audio/']
const DISALLOWED_MIMES = new Set([
  'application/x-msdownload',
  'application/x-dosexec',
  'application/x-executable',
])

/**
 * Extract lowercase extension without leading dot; returns '' when absent.
 * @param {string} filename
 * @returns {string}
 */
export function getFileExtension(filename) {
  const name = String(filename ?? '').trim()
  const dot = name.lastIndexOf('.')
  if (dot <= 0 || dot === name.length - 1) return ''
  return name.slice(dot + 1).toLowerCase()
}

/**
 * Format byte count as megabytes with 1 decimal place (1 MiB = 1024 * 1024 B).
 * @param {number} bytes
 * @returns {string}
 */
export function formatFileSizeMB(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value < 0) return '0.0'
  return (value / (1024 * 1024)).toFixed(1)
}

/**
 * Format byte count into human-readable B / KB / MB string.
 * @param {number} bytes
 * @returns {string}
 */
export function formatFileSize(bytes) {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value < 0) return '0 B'
  if (value < 1024) return `${Math.round(value)} B`
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
  return `${formatFileSizeMB(value)} MB`
}

/**
 * Pre-validate an upload File before entering the parse queue.
 * @param {File | { name?: string, size?: number, type?: string } | null | undefined} file
 * @returns {{ ok: true, format: string } | { ok: false, code: string, message: string }}
 */
export function validateUploadFile(file) {
  if (!file || typeof file.name !== 'string' || !file.name.trim()) {
    return {
      ok: false,
      code: 'INVALID_FILE',
      message: '未检测到有效文件，未进入解析队列。',
    }
  }

  const ext = getFileExtension(file.name)
  if (!ALLOWED_FORMATS.includes(ext)) {
    const label = ext ? `.${ext}` : '无扩展名'
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT',
      message: `不支持「${label}」格式，仅支持 PDF、DOCX、PPTX、CSV、TXT，未进入解析队列。`,
    }
  }

  const mime = String(file.type ?? '').toLowerCase().trim()
  if (
    mime &&
    (DISALLOWED_MIME_PREFIXES.some(prefix => mime.startsWith(prefix)) || DISALLOWED_MIMES.has(mime))
  ) {
    return {
      ok: false,
      code: 'UNSUPPORTED_FORMAT',
      message: `文件类型（${mime}）与所选文档格式不匹配，未进入解析队列。`,
    }
  }

  const size = Number(file.size ?? 0)
  if (size > MAX_FILE_BYTES) {
    return {
      ok: false,
      code: 'FILE_TOO_LARGE',
      message: `文件过大（${formatFileSizeMB(size)} MB），单文件上限 30 MB，未进入解析队列。`,
    }
  }

  if (size <= 0) {
    return {
      ok: false,
      code: 'EMPTY_FILE',
      message: '文件内容为空（0 B），未进入解析队列。',
    }
  }

  return { ok: true, format: ext }
}

/**
 * Return up to `limit` most recent materials sorted stably by uploadedAt descending.
 * @param {Array<object>} materials
 * @param {number} [limit=5]
 * @returns {Array<object>}
 */
export function getRecentMaterials(materials, limit = RECENT_LIMIT) {
  if (!Array.isArray(materials) || limit <= 0) return []
  return materials
    .map((item, idx) => {
      const ts = Date.parse(item?.uploadedAt ?? '')
      return { item, idx, ts: Number.isFinite(ts) ? ts : 0 }
    })
    .sort((a, b) => b.ts - a.ts || a.idx - b.idx)
    .slice(0, limit)
    .map(entry => entry.item)
}

function renderScopedStyles() {
  return `<style>
.c1-page { display: grid; gap: 1.25rem; }
.c1-head h1 { margin-bottom: .35rem; }
.c1-sub { margin: 0; color: var(--muted); font-size: .95rem; }
.c1-card { border: 1px solid var(--line); border-radius: var(--radius); background: #fff; padding: 1.1rem 1.25rem; min-width: 0; }
.c1-card-head { display: flex; justify-content: space-between; align-items: center; gap: .75rem; flex-wrap: wrap; margin-bottom: .75rem; }
.c1-card-head h2 { margin: 0; font-size: 1.2rem; }
.c1-dropzone {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: .6rem;
  padding: 2rem 1.25rem;
  border: 2px dashed var(--teal);
  border-radius: var(--radius);
  background: var(--wash);
  transition: background-color .15s ease, border-color .15s ease, box-shadow .15s ease, transform .15s ease;
}
.c1-dropzone.is-dragover {
  border-style: solid;
  border-color: var(--teal);
  background: #d2eae0;
  box-shadow: 0 0 0 4px rgba(18, 108, 96, .18);
  transform: translateY(-1px);
}
.c1-drop-title { margin: 0; font-size: 1.08rem; font-weight: 700; color: var(--ink); }
.c1-drop-hint { margin: 0; font-size: .88rem; color: var(--muted); }
.c1-dropzone input.c1-sr-only {
  position: absolute;
  left: 0;
  top: 0;
  width: 1px;
  height: 1px;
  max-width: 1px;
  padding: 0;
  margin: 0;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
  opacity: 0;
}
.c1-picker-btn { margin-top: .25rem; cursor: pointer; }
.c1-rejects { margin-top: .85rem; padding: .75rem 1rem; border-radius: var(--radius); background: #f6e9df; color: #853600; border: 1px solid #e6c5ae; }
.c1-rejects-head { display: flex; justify-content: space-between; align-items: center; gap: .5rem; margin-bottom: .35rem; font-weight: 700; }
.c1-rejects ul { margin: 0; padding-left: 1.2rem; }
.c1-rejects li { margin: .2rem 0; }
.c1-link-btn {
  background: transparent;
  border: 0;
  color: inherit;
  padding: .15rem .35rem;
  text-decoration: underline;
  font-size: .86rem;
}
.c1-queue-list, .c1-recent-list { list-style: none; margin: 0; padding: 0; display: grid; gap: .6rem; }
.c1-queue-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: .75rem;
  flex-wrap: wrap;
  padding: .75rem .9rem;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  background: var(--paper);
}
.c1-queue-main { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; min-width: 0; }
.c1-queue-name { font-weight: 600; overflow-wrap: anywhere; }
.c1-queue-actions { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; }
.c1-tag {
  display: inline-block;
  font-size: .78rem;
  padding: .12rem .45rem;
  border-radius: 4px;
  background: var(--wash);
  color: var(--ink);
  border: 1px solid var(--line);
}
.c1-badge {
  display: inline-block;
  font-size: .82rem;
  font-weight: 600;
  padding: .18rem .55rem;
  border-radius: 999px;
}
.c1-badge--waiting { background: #eef2ef; color: var(--muted); }
.c1-badge--parsing { background: #d9efe7; color: var(--teal); }
.c1-badge--done { background: #d4ede1; color: #0f5b4e; }
.c1-badge--error { background: #f6e9df; color: #853600; }
.c1-queue-err { width: 100%; margin: .25rem 0 0; font-size: .86rem; color: #853600; }
.c1-recent-link {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: .75rem;
  flex-wrap: wrap;
  padding: .7rem .9rem;
  border: 1px solid var(--line);
  border-radius: var(--radius);
  text-decoration: none;
  color: var(--ink);
  background: var(--paper);
}
.c1-recent-link:hover { border-color: var(--teal); text-decoration: none; background: var(--wash); }
.c1-recent-link.is-active { border-color: var(--teal); border-left: 4px solid var(--teal); background: var(--wash); }
.c1-recent-title { font-weight: 600; overflow-wrap: anywhere; }
.c1-recent-meta { font-size: .85rem; color: var(--muted); display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; }
.c1-focus-grid { display: grid; gap: .85rem; }
.c1-focus-item { margin: 0; }
.c1-focus-item h3 { margin-top: 0; }
.c1-paste-form { max-width: none; }
.c1-paste-form textarea { max-width: 100%; }
@media (max-width: 768px) {
  .c1-card { padding: .9rem; }
  .c1-dropzone { padding: 1.4rem .85rem; }
  .c1-queue-item, .c1-recent-link { align-items: flex-start; }
}
</style>`
}

function renderRejectionBox(rejections) {
  if (!rejections.length) return ''
  return `<div class="c1-rejects" role="alert">
    <div class="c1-rejects-head">
      <span>以下文件未通过校验，未进入解析队列</span>
      <button type="button" class="c1-link-btn" data-c1-clear-rejects>关闭提示</button>
    </div>
    <ul>${rejections.map(item => `<li><strong>${e(item.name)}</strong>：${e(item.message)}</li>`).join('')}</ul>
  </div>`
}

function renderQueueSection(queue, processing) {
  if (!queue.length) return ''
  const doneCount = queue.filter(item => item.status === 'done').length
  const statusBadge = item => {
    if (item.status === 'waiting') return '<span class="c1-badge c1-badge--waiting">等待中</span>'
    if (item.status === 'parsing') return '<span class="c1-badge c1-badge--parsing">解析中…</span>'
    if (item.status === 'done') {
      return `<span class="c1-badge c1-badge--done">已完成（${item.focusCount} 条重点）</span>`
    }
    return '<span class="c1-badge c1-badge--error">解析失败</span>'
  }
  const actionsHtml = item => {
    if (item.status === 'done' && item.materialId) {
      return `<a class="button secondary" href="#/upload?materialId=${encodeURIComponent(item.materialId)}">查看重点清单</a>`
    }
    if (item.status === 'error') {
      return `<button type="button" class="secondary" data-c1-retry="${e(item.id)}">重试</button>`
        + '<button type="button" class="secondary" data-c1-focus-paste>改用粘贴</button>'
    }
    return ''
  }

  return `<section class="c1-card" aria-label="解析队列">
    <div class="c1-card-head">
      <h2>解析队列（${doneCount} / ${queue.length}）</h2>
      ${!processing ? '<button type="button" class="secondary" data-c1-clear-queue>清空队列</button>' : '<span class="muted">串行解析中，其余文件依次等待</span>'}
    </div>
    <ul class="c1-queue-list">
      ${queue.map(item => `<li class="c1-queue-item" data-queue-status="${e(item.status)}">
        <div class="c1-queue-main">
          <span class="c1-queue-name">${e(item.name)}</span>
          <span class="c1-tag">.${e(item.format.toUpperCase())}</span>
          <span class="muted">${e(formatFileSize(item.size))}</span>
        </div>
        <div class="c1-queue-actions">
          ${statusBadge(item)}
          ${actionsHtml(item)}
        </div>
        ${item.status === 'error' && item.error ? `<p class="c1-queue-err">${e(item.error)}</p>` : ''}
      </li>`).join('')}
    </ul>
  </section>`
}

function renderRecentSection(materials, selectedId) {
  const recent = getRecentMaterials(materials, RECENT_LIMIT)
  const body = recent.length
    ? `<ul class="c1-recent-list">${recent.map(m => {
        const active = selectedId && selectedId === m.id ? ' is-active' : ''
        const focusLen = Array.isArray(m.focusItems) ? m.focusItems.length : 0
        const unitLabel = m.format === 'pptx' ? `${m.pageCount ?? 1} 页` : m.format === 'pdf' ? `${m.pageCount ?? 1} 页` : `${m.pageCount ?? 1} 段`
        return `<li><a class="c1-recent-link${active}" href="#/upload?materialId=${encodeURIComponent(m.id)}">
          <span class="c1-recent-title">${e(m.title)}</span>
          <span class="c1-recent-meta">
            <span class="c1-tag">${e(String(m.format || 'txt').toUpperCase())}</span>
            <span>${e(unitLabel)}</span>
            <span>${focusLen} 条重点</span>
          </span>
        </a></li>`
      }).join('')}</ul>`
    : renderEmptyState('还没有资料，请拖入文件或粘贴正文。')

  return `<section class="c1-card" aria-label="最近 5 份文档">
    <div class="c1-card-head">
      <h2>最近 ${RECENT_LIMIT} 份文档</h2>
      <span class="muted">点击直接查看重点清单</span>
    </div>
    ${body}
  </section>`
}

function renderSelectedFocusSection(selected) {
  if (!selected) return ''
  const useSegmentLabel = selected.format === 'docx' || selected.format === 'txt' || selected.format === 'csv'
  const itemsHtml = selected.focusItems.length
    ? `<div class="c1-focus-grid">${selected.focusItems.map(item => `<article class="c1-focus-item">
        <h3>${e(item.keyword)}</h3>
        <p>${e(item.snippet)}</p>
        <p class="muted">${useSegmentLabel ? '文本分段 ' : '来源页 '}${e((item.sourcePages || []).join('、'))}</p>
        ${item.matchedTopicId ? `<a href="#/practice/${encodeURIComponent(item.matchedTopicId)}">练习这个知识点</a>` : ''}
      </article>`).join('')}</div>`
    : renderEmptyState('没有匹配到知识点，可以补充章节标题或正文后再试。')

  return `<section class="c1-card" aria-label="重点清单">
    <div class="c1-card-head">
      <h2>${e(selected.title)}</h2>
      <a class="button secondary" href="#/upload">收起清单</a>
    </div>
    ${itemsHtml}
  </section>`
}

export async function mountUploadPage(el, { subjectId, match, on, navigate, store }) {
  let materials = await listMaterials(subjectId)
  let selected = null
  if (match.query.materialId) {
    selected = await getMaterialFocus(match.query.materialId)
    if (!selected) throw new Error('找不到这份资料，请重新选择。')
  }

  let disposed = false
  let dragDepth = 0
  let processing = false
  let runTotalCount = 0
  let runHadRejections = false
  let queueSeq = 0
  const queue = []
  let rejections = []

  el.innerHTML = `<div class="c1-page">
    ${renderScopedStyles()}
    <div class="c1-head">
      <h1>资料重点</h1>
      <p class="c1-sub">拖入或选择复习资料（支持 PDF、DOCX、PPTX、CSV、TXT，单文件不超过 30 MB），浏览器本地解析并提取考察重点。</p>
    </div>

    <section class="c1-card" aria-label="上传资料">
      <div class="c1-dropzone" data-c1-dropzone>
        <p class="c1-drop-title" data-c1-drop-title>将课件或笔记拖到这里，或点击选择文件</p>
        <p class="c1-drop-hint">支持同时选择多个文件，系统将按顺序串行解析</p>
        <label class="button c1-picker-btn">
          选择本地文件
          <input class="c1-sr-only" type="file" data-c1-file-input multiple accept=".pdf,.docx,.pptx,.csv,.txt">
        </label>
      </div>
      <div data-c1-rejections aria-live="assertive"></div>
    </section>

    <div data-c1-queue aria-live="polite"></div>
    <div data-c1-recent>${renderRecentSection(materials, selected?.id)}</div>
    <div data-c1-focus>${renderSelectedFocusSection(selected)}</div>

    <section class="c1-card" aria-label="手动粘贴正文">
      <form class="c1-paste-form" data-c1-paste-form>
        <fieldset>
          <legend>手动粘贴正文（兜底入口）</legend>
          <label>当资料为扫描件或想快速分析文本时，可直接粘贴正文
            <textarea name="text" rows="4" placeholder="粘贴课件提纲、章节正文或复习笔记…"></textarea>
          </label>
          <div class="actions">
            <button type="submit">提取考点</button>
            <span class="muted" data-c1-paste-status role="status"></span>
          </div>
        </fieldset>
      </form>
    </section>
  </div>`

  const dropzone = el.querySelector('[data-c1-dropzone]')
  const dropTitle = el.querySelector('[data-c1-drop-title]')
  const rejectionsEl = el.querySelector('[data-c1-rejections]')
  const queueEl = el.querySelector('[data-c1-queue]')
  const recentEl = el.querySelector('[data-c1-recent]')

  function setDragHighlight(active) {
    dropzone.classList.toggle('is-dragover', active)
    dropTitle.textContent = active
      ? '松手即可加入解析队列'
      : '将课件或笔记拖到这里，或点击选择文件'
  }

  function renderRejections() {
    if (disposed) return
    rejectionsEl.innerHTML = renderRejectionBox(rejections)
  }

  function renderQueue() {
    if (disposed) return
    queueEl.innerHTML = renderQueueSection(queue, processing)
  }

  function renderRecent() {
    if (disposed) return
    recentEl.innerHTML = renderRecentSection(materials, selected?.id)
  }

  async function processQueue() {
    if (processing || disposed) return
    processing = true
    let lastItem = null
    renderQueue()

    try {
      while (!disposed) {
        const nextItem = queue.find(item => item.status === 'waiting')
        if (!nextItem) break
        lastItem = nextItem
        nextItem.status = 'parsing'
        nextItem.error = ''
        renderQueue()

        // Yield a frame so "解析中…" and remaining "等待中" items paint before parsing starts.
        await new Promise(resolve => requestAnimationFrame(resolve))
        if (disposed) return

        try {
          const result = await parseAndAnalyzeMaterial({ subjectId, file: nextItem.file })
          if (disposed) return
          nextItem.status = 'done'
          nextItem.materialId = result.id
          nextItem.focusCount = Array.isArray(result.focusItems) ? result.focusItems.length : 0
          materials = await listMaterials(subjectId)
          if (disposed) return
          renderRecent()
        } catch (err) {
          if (disposed) return
          nextItem.status = 'error'
          nextItem.error = err?.message || '解析失败，请重试或改用粘贴。'
        }
        renderQueue()
      }
    } finally {
      processing = false
      if (!disposed) {
        renderQueue()
        if (runTotalCount === 1 && !runHadRejections && lastItem?.status === 'done' && lastItem.materialId) {
          navigate('/upload', { materialId: lastItem.materialId })
        }
      }
    }
  }

  function enqueueFiles(fileList) {
    const files = Array.from(fileList || [])
    if (!files.length || disposed) return

    const nextRejections = []
    const validItems = []

    for (const file of files) {
      const check = validateUploadFile(file)
      if (!check.ok) {
        nextRejections.push({ name: file?.name || '未知文件', message: check.message })
        continue
      }
      validItems.push({
        id: `q_${++queueSeq}`,
        file,
        name: file.name,
        size: file.size,
        format: check.format,
        status: 'waiting',
        materialId: null,
        focusCount: 0,
        error: '',
      })
    }

    rejections = nextRejections
    renderRejections()
    if (nextRejections.length && store?.showToast) {
      store.showToast(nextRejections[0].message, 'warning')
    }

    if (!validItems.length) return

    if (!processing) {
      // Clear finished items from an earlier completed batch before starting a fresh batch.
      if (queue.length && queue.every(item => item.status !== 'waiting' && item.status !== 'parsing')) {
        queue.length = 0
      }
      runTotalCount = validItems.length
      runHadRejections = nextRejections.length > 0
    } else {
      runTotalCount += validItems.length
      runHadRejections = runHadRejections || nextRejections.length > 0
    }

    queue.push(...validItems)
    renderQueue()
    processQueue()
  }

  // Prevent browser from navigating to or opening dragged files anywhere on the page.
  function onWindowDragOver(event) {
    event.preventDefault()
    if (event.dataTransfer) {
      const insideDropzone = event.target instanceof Element && dropzone.contains(event.target)
      event.dataTransfer.dropEffect = insideDropzone ? 'copy' : 'none'
    }
  }

  function onWindowDrop(event) {
    event.preventDefault()
    dragDepth = 0
    setDragHighlight(false)
  }

  function onWindowDragEnd() {
    dragDepth = 0
    setDragHighlight(false)
  }

  function onDropzoneDragEnter(event) {
    event.preventDefault()
    dragDepth += 1
    setDragHighlight(true)
  }

  function onDropzoneDragOver(event) {
    event.preventDefault()
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy'
  }

  function onDropzoneDragLeave(event) {
    event.preventDefault()
    dragDepth = Math.max(0, dragDepth - 1)
    if (dragDepth === 0) setDragHighlight(false)
  }

  function onDropzoneDrop(event) {
    event.preventDefault()
    event.stopPropagation()
    dragDepth = 0
    setDragHighlight(false)
    enqueueFiles(event.dataTransfer?.files)
  }

  window.addEventListener('dragover', onWindowDragOver)
  window.addEventListener('drop', onWindowDrop)
  window.addEventListener('dragend', onWindowDragEnd)
  dropzone.addEventListener('dragenter', onDropzoneDragEnter)
  dropzone.addEventListener('dragover', onDropzoneDragOver)
  dropzone.addEventListener('dragleave', onDropzoneDragLeave)
  dropzone.addEventListener('drop', onDropzoneDrop)

  on('change', '[data-c1-file-input]', (_, input) => {
    const selectedFiles = Array.from(input.files || [])
    input.value = ''
    enqueueFiles(selectedFiles)
  })

  on('click', '[data-c1-clear-rejects]', () => {
    rejections = []
    renderRejections()
  })

  on('click', '[data-c1-clear-queue]', () => {
    if (processing) return
    queue.length = 0
    runTotalCount = 0
    renderQueue()
  })

  on('click', '[data-c1-retry]', (_, button) => {
    const item = queue.find(entry => entry.id === button.dataset.c1Retry)
    if (!item || item.status !== 'error') return
    item.status = 'waiting'
    item.error = ''
    runTotalCount = processing || queue.length > 1 ? Math.max(2, queue.length) : 1
    runHadRejections = rejections.length > 0
    renderQueue()
    processQueue()
  })

  on('click', '[data-c1-focus-paste]', () => {
    const textarea = el.querySelector('[data-c1-paste-form] textarea')
    if (!textarea) return
    textarea.scrollIntoView({ behavior: 'smooth', block: 'center' })
    textarea.focus()
  })

  let pasteBusy = false
  on('submit', '[data-c1-paste-form]', async (event, form) => {
    event.preventDefault()
    if (pasteBusy) return
    const rawText = String(new FormData(form).get('text') ?? '')
    const button = form.querySelector('button[type=submit]')
    const status = form.querySelector('[data-c1-paste-status]')
    pasteBusy = true
    button.disabled = true
    status.textContent = '正在本地解析…'
    try {
      const result = await parseAndAnalyzeMaterial({ subjectId, rawText })
      if (!disposed) navigate('/upload', { materialId: result.id })
    } finally {
      pasteBusy = false
      if (!disposed) {
        button.disabled = false
        status.textContent = ''
      }
    }
  })

  return () => {
    disposed = true
    window.removeEventListener('dragover', onWindowDragOver)
    window.removeEventListener('drop', onWindowDrop)
    window.removeEventListener('dragend', onWindowDragEnd)
    dropzone.removeEventListener('dragenter', onDropzoneDragEnter)
    dropzone.removeEventListener('dragover', onDropzoneDragOver)
    dropzone.removeEventListener('dragleave', onDropzoneDragLeave)
    dropzone.removeEventListener('drop', onDropzoneDrop)
  }
}
