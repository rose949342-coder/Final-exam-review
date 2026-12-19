import { listMaterials, getMaterialFocus, parseAndAnalyzeMaterial } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState } from '../components/states.js'

export const ALLOWED_FORMATS = Object.freeze(['pdf', 'docx', 'pptx', 'csv', 'txt'])
export const MAX_FILE_BYTES = 30 * 1024 * 1024
export const RECENT_LIMIT = 5
export const PARSE_PHASES = Object.freeze(['read', 'extract', 'analyze', 'done'])
export const STALL_WARNING_MS = 3000

const DISALLOWED_MIME_PREFIXES = ['image/', 'video/', 'audio/']
const DISALLOWED_MIMES = new Set([
  'application/x-msdownload',
  'application/x-dosexec',
  'application/x-executable',
])

const PHASE_DEFAULT_PERCENT = Object.freeze({
  read: 5,
  extract: 35,
  analyze: 88,
  done: 100,
})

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

/**
 * Normalize raw progress callback payload into one of the 4 contracted phases.
 * @param {{ phase?: string, percent?: number, page?: number | null, total?: number | null }} [payload]
 * @returns {{ phase: 'read' | 'extract' | 'analyze' | 'done', percent: number, page: number | null, total: number | null }}
 */
export function normalizeProgress(payload = {}) {
  const rawPhase = typeof payload?.phase === 'string' ? payload.phase.trim().toLowerCase() : ''
  const hasValidPhase = PARSE_PHASES.includes(rawPhase)
  const rawPercent = payload?.percent
  const hasPercent = rawPercent !== null && rawPercent !== undefined && rawPercent !== '' && Number.isFinite(Number(rawPercent))

  let percent = hasPercent ? Math.max(0, Math.min(100, Math.round(Number(rawPercent)))) : null
  let phase = hasValidPhase ? rawPhase : ''

  if (!phase) {
    const p = percent ?? 0
    if (p >= 100) phase = 'done'
    else if (p >= 85) phase = 'analyze'
    else if (p >= 15) phase = 'extract'
    else phase = 'read'
  }

  if (percent === null) {
    percent = PHASE_DEFAULT_PERCENT[phase]
  }

  const rawPage = Number(payload?.page)
  const rawTotal = Number(payload?.total)
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) : null
  const total = Number.isFinite(rawTotal) && rawTotal >= 1 ? Math.floor(rawTotal) : null

  return { phase, percent, page, total }
}

/**
 * Format the contracted 4-phase progress status text.
 * @param {{ phase?: string, page?: number | null, total?: number | null }} [progress]
 * @returns {string}
 */
export function formatPhaseLabel(progress = {}) {
  const phase = PARSE_PHASES.includes(progress?.phase) ? progress.phase : 'read'
  if (phase === 'read') return '读取文件…'
  if (phase === 'extract') {
    const page = progress?.page || 1
    const total = progress?.total
    return total ? `提取第 ${page} / ${total} 页` : `提取第 ${page} 页`
  }
  if (phase === 'analyze') return '计算重点…'
  return '完成'
}

/**
 * Detect whether an error message likely comes from a scanned or text-empty document.
 * @param {string} message
 * @returns {boolean}
 */
export function isScanLikeError(message) {
  return /未找到可复制的文字|扫描|无文字|粘贴可复制的文字/i.test(String(message ?? ''))
}

/**
 * Create a dual-mode progress & 3-second stall controller for one parse job.
 * Supports real `onProgress` updates when available, and local 4-phase progression otherwise.
 * @param {{ onUpdate?: (snapshot: object) => void, stallMs?: number }} [options]
 */
export function createProgressController({ onUpdate, stallMs = STALL_WARNING_MS } = {}) {
  let stopped = false
  let receivedRealProgress = false
  let stallTimer = null
  const fallbackTimers = []
  let state = { phase: 'read', percent: 5, page: 1, total: null, stalled: false }

  function clearFallbackTimers() {
    while (fallbackTimers.length) {
      clearTimeout(fallbackTimers.pop())
    }
  }

  function clearAllTimers() {
    clearFallbackTimers()
    if (stallTimer !== null) {
      clearTimeout(stallTimer)
      stallTimer = null
    }
  }

  function emit() {
    if (stopped) return
    onUpdate?.({ ...state })
  }

  function armStallTimer() {
    if (stallTimer !== null) {
      clearTimeout(stallTimer)
      stallTimer = null
    }
    if (stopped) return
    stallTimer = setTimeout(() => {
      if (stopped) return
      if (!state.stalled) {
        state = { ...state, stalled: true }
        emit()
      }
    }, stallMs)
  }

  function advance(next) {
    if (stopped) return
    const changed =
      next.phase !== state.phase ||
      next.percent !== state.percent ||
      next.page !== state.page ||
      next.total !== state.total
    if (!changed) return
    state = { ...next, stalled: false }
    armStallTimer()
    emit()
  }

  armStallTimer()
  fallbackTimers.push(
    setTimeout(() => {
      if (!receivedRealProgress) advance({ phase: 'extract', percent: 35, page: 1, total: null })
    }, 120),
    setTimeout(() => {
      if (!receivedRealProgress) advance({ phase: 'analyze', percent: 88, page: 1, total: null })
    }, 450)
  )

  return {
    getSnapshot() {
      return { ...state }
    },
    report(rawProgress) {
      if (stopped) return
      receivedRealProgress = true
      clearFallbackTimers()
      advance(normalizeProgress(rawProgress))
    },
    complete() {
      if (stopped) return
      clearAllTimers()
      state = { phase: 'done', percent: 100, page: state.page, total: state.total, stalled: false }
      onUpdate?.({ ...state })
      stopped = true
    },
    stop() {
      stopped = true
      clearAllTimers()
    },
  }
}

function createEmptySession(subjectId = 'subj_primary') {
  return {
    subjectId,
    processing: false,
    runTotalCount: 0,
    runHadRejections: false,
    queueSeq: 0,
    queue: [],
    rejections: [],
    activeJob: null,
    failedJob: null,
    pasteTitleHint: '',
    activeController: null,
  }
}

let session = createEmptySession()
let activeView = null

/**
 * Reset module-level upload/parse session state (for deterministic unit tests).
 */
export function resetUploadSessionForTest() {
  session.activeController?.stop()
  session = createEmptySession()
  activeView = null
}

function withActiveView(fn) {
  if (!activeView || activeView.disposed || activeView.subjectId !== session.subjectId) return
  fn(activeView)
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
.c1-rejects li { margin: .2rem 0; overflow-wrap: anywhere; }
.c1-link-btn {
  background: transparent;
  border: 0;
  color: inherit;
  padding: .15rem .35rem;
  text-decoration: underline;
  font-size: .86rem;
}
.c2-panel { display: grid; gap: .8rem; border-left: 4px solid var(--teal); }
.c2-panel--error { border-left-color: #853600; background: #fffaf6; }
.c2-file-meta { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; min-width: 0; }
.c2-percent { font-variant-numeric: tabular-nums; font-weight: 700; color: var(--teal); }
.c2-bar {
  width: 100%;
  height: 10px;
  border-radius: 999px;
  background: var(--wash);
  border: 1px solid var(--line);
  overflow: hidden;
}
.c2-bar-fill {
  height: 100%;
  background: var(--teal);
  transition: width .2s ease;
}
.c2-steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: .45rem;
}
.c2-step {
  font-size: .82rem;
  padding: .35rem .5rem;
  border-radius: 4px;
  border: 1px solid var(--line);
  background: var(--paper);
  color: var(--muted);
  text-align: center;
  overflow-wrap: anywhere;
}
.c2-step.is-active { border-color: var(--teal); background: #d9efe7; color: var(--ink); font-weight: 700; }
.c2-step.is-done { border-color: var(--teal); background: var(--wash); color: var(--teal); }
.c2-phase-text { margin: 0; font-weight: 600; color: var(--ink); }
.c2-stall {
  margin: 0;
  padding: .55rem .8rem;
  border-radius: var(--radius);
  background: #fdf3dc;
  color: #7c4a03;
  border: 1px solid #ead19a;
  font-size: .9rem;
}
.c2-error-msg { margin: 0; color: #853600; font-weight: 600; overflow-wrap: anywhere; }
.c2-scan-tip { margin: 0; font-size: .9rem; color: var(--muted); }
.c2-exits { display: flex; flex-wrap: wrap; gap: .55rem; }
.c2-paste-hint { margin: 0 0 .5rem; font-size: .88rem; color: var(--teal); font-weight: 600; }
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
@media (max-width: 520px) {
  .c2-steps { grid-template-columns: repeat(2, minmax(0, 1fr)); }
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

function renderParsingSection(activeJob, failedJob) {
  if (activeJob) {
    const p = activeJob.progress || { phase: 'read', percent: 5, page: 1, total: null, stalled: false }
    const activeIdx = Math.max(0, PARSE_PHASES.indexOf(p.phase))
    const stepLabels = [
      ['read', '读取'],
      ['extract', p.phase === 'extract' ? formatPhaseLabel(p) : '提取第 N 页'],
      ['analyze', '计算重点'],
      ['done', '完成'],
    ]
    return `<section class="c1-card c2-panel" data-c2-state="parsing" aria-label="解析进度">
      <div class="c1-card-head">
        <div class="c2-file-meta">
          <h2>正在解析：${e(activeJob.name)}</h2>
          <span class="c1-tag">.${e(activeJob.format.toUpperCase())}</span>
          <span class="muted">${e(formatFileSize(activeJob.size))}</span>
        </div>
        <span class="c2-percent" data-c2-percent>${p.percent}%</span>
      </div>
      <div class="c2-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p.percent}">
        <div class="c2-bar-fill" style="width: ${p.percent}%"></div>
      </div>
      <ol class="c2-steps">
        ${stepLabels.map(([key, label], idx) => {
          const cls = idx < activeIdx ? ' is-done' : idx === activeIdx ? ' is-active' : ''
          return `<li class="c2-step${cls}" data-c2-step="${e(key)}">${e(label)}</li>`
        }).join('')}
      </ol>
      <p class="c2-phase-text" data-c2-phase="${e(p.phase)}" role="status">${e(formatPhaseLabel(p))}</p>
      ${p.stalled ? '<p class="c2-stall" data-c2-stall role="status">仍在解析，请勿关闭</p>' : ''}
    </section>`
  }

  if (failedJob) {
    return `<section class="c1-card c2-panel c2-panel--error" data-c2-state="error" role="alert" aria-label="解析失败处理">
      <div class="c1-card-head">
        <div class="c2-file-meta">
          <h2>解析未能完成：${e(failedJob.name)}</h2>
          <span class="c1-tag">.${e(failedJob.format.toUpperCase())}</span>
        </div>
      </div>
      <p class="c2-error-msg">${e(failedJob.error)}</p>
      ${failedJob.isScanLike ? '<p class="c2-scan-tip">该文件可能是扫描件或纯图片页面，建议直接改用下方手动粘贴正文入口继续分析。</p>' : ''}
      <div class="c2-exits">
        <button type="button" data-c2-retry="${e(failedJob.id)}">重试</button>
        <button type="button" class="secondary" data-c2-use-paste="${e(failedJob.name)}">改用粘贴</button>
        <button type="button" class="secondary" data-c2-back-upload>返回上传</button>
      </div>
    </section>`
  }

  return ''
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
        + `<button type="button" class="secondary" data-c1-focus-paste="${e(item.name)}">改用粘贴</button>`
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

function renderPasteHint(pasteTitleHint) {
  if (!pasteTitleHint) return ''
  return `<p class="c2-paste-hint">当前关联文件名：${e(pasteTitleHint)}</p>`
}

async function processQueue() {
  if (session.processing) return
  session.processing = true
  session.failedJob = null
  let lastItem = null

  withActiveView(v => {
    v.renderQueue()
    v.renderParsing()
  })

  try {
    while (true) {
      const nextItem = session.queue.find(item => item.status === 'waiting')
      if (!nextItem) break
      lastItem = nextItem
      nextItem.status = 'parsing'
      nextItem.error = ''
      session.failedJob = null

      const controller = createProgressController({
        onUpdate(progress) {
          if (session.activeJob && session.activeJob.id === nextItem.id) {
            session.activeJob = { ...session.activeJob, progress }
            withActiveView(v => v.renderParsing())
          }
        },
      })
      session.activeController = controller
      session.activeJob = {
        id: nextItem.id,
        name: nextItem.name,
        format: nextItem.format,
        size: nextItem.size,
        progress: controller.getSnapshot(),
      }

      withActiveView(v => {
        v.renderQueue()
        v.renderParsing()
      })

      // Yield a frame so "解析中…" and remaining "等待中" items paint before parsing starts.
      await new Promise(resolve => requestAnimationFrame(resolve))

      try {
        const result = await parseAndAnalyzeMaterial({
          subjectId: session.subjectId,
          file: nextItem.file,
          onProgress: progress => controller.report(progress),
        })
        controller.complete()
        nextItem.status = 'done'
        nextItem.materialId = result.id
        nextItem.focusCount = Array.isArray(result.focusItems) ? result.focusItems.length : 0
        session.activeJob = null
        session.activeController = null

        const latestMaterials = await listMaterials(session.subjectId)
        withActiveView(v => v.renderRecent(latestMaterials))
      } catch (err) {
        controller.stop()
        const errMsg = err?.message || '解析失败，请重试或改用粘贴。'
        nextItem.status = 'error'
        nextItem.error = errMsg
        session.activeJob = null
        session.activeController = null
        session.failedJob = {
          id: nextItem.id,
          name: nextItem.name,
          format: nextItem.format,
          size: nextItem.size,
          error: errMsg,
          isScanLike: isScanLikeError(errMsg),
        }
      }

      withActiveView(v => {
        v.renderQueue()
        v.renderParsing()
      })
    }
  } finally {
    session.processing = false
    session.activeJob = null
    session.activeController = null
    withActiveView(v => {
      if (session.runTotalCount === 1 && !session.runHadRejections && lastItem?.status === 'done' && lastItem.materialId) {
        session.queue.length = 0
        session.runTotalCount = 0
        v.renderQueue()
        v.renderParsing()
        v.navigate('/upload', { materialId: lastItem.materialId })
        return
      }
      v.renderQueue()
      v.renderParsing()
    })
  }
}

export async function mountUploadPage(el, { subjectId, match, on, navigate, store }) {
  if (session.subjectId !== subjectId) {
    if (!session.processing) {
      session.activeController?.stop()
      session = createEmptySession(subjectId)
    } else {
      session.subjectId = subjectId
    }
  }

  let materials = await listMaterials(subjectId)
  let selected = null
  if (match.query.materialId) {
    selected = await getMaterialFocus(match.query.materialId)
    if (!selected) throw new Error('找不到这份资料，请重新选择。')
    if (!session.processing) {
      session.failedJob = null
    }
  }

  let dragDepth = 0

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

    <div data-c2-parsing aria-live="polite"></div>
    <div data-c1-queue aria-live="polite"></div>
    <div data-c1-recent></div>
    <div data-c1-focus>${renderSelectedFocusSection(selected)}</div>

    <section class="c1-card" aria-label="手动粘贴正文">
      <form class="c1-paste-form" data-c1-paste-form>
        <fieldset>
          <legend>手动粘贴正文（兜底入口）</legend>
          <div data-c2-paste-hint></div>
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
  const parsingEl = el.querySelector('[data-c2-parsing]')
  const queueEl = el.querySelector('[data-c1-queue]')
  const recentEl = el.querySelector('[data-c1-recent]')
  const pasteHintEl = el.querySelector('[data-c2-paste-hint]')

  const view = {
    disposed: false,
    subjectId,
    navigate,
    renderRejections() {
      if (!view.disposed) rejectionsEl.innerHTML = renderRejectionBox(session.rejections)
    },
    renderParsing() {
      if (!view.disposed) parsingEl.innerHTML = renderParsingSection(session.activeJob, session.failedJob)
    },
    renderQueue() {
      if (!view.disposed) queueEl.innerHTML = renderQueueSection(session.queue, session.processing)
    },
    renderRecent(nextMaterials) {
      if (nextMaterials) materials = nextMaterials
      if (!view.disposed) recentEl.innerHTML = renderRecentSection(materials, selected?.id)
    },
    renderPasteHint() {
      if (!view.disposed && pasteHintEl) pasteHintEl.innerHTML = renderPasteHint(session.pasteTitleHint)
    },
  }
  activeView = view
  view.renderRejections()
  view.renderParsing()
  view.renderQueue()
  view.renderRecent()
  view.renderPasteHint()

  function setDragHighlight(active) {
    if (view.disposed) return
    dropzone.classList.toggle('is-dragover', active)
    dropTitle.textContent = active
      ? '松手即可加入解析队列'
      : '将课件或笔记拖到这里，或点击选择文件'
  }

  function enqueueFiles(fileList) {
    const files = Array.from(fileList || [])
    if (!files.length || view.disposed) return

    const nextRejections = []
    const validItems = []

    for (const file of files) {
      const check = validateUploadFile(file)
      if (!check.ok) {
        nextRejections.push({ name: file?.name || '未知文件', message: check.message })
        continue
      }
      validItems.push({
        id: `q_${++session.queueSeq}`,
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

    session.rejections = nextRejections
    view.renderRejections()
    if (nextRejections.length && store?.showToast) {
      store.showToast(nextRejections[0].message, 'warning')
    }

    if (!validItems.length) return

    if (!session.processing) {
      // Clear finished items from an earlier completed batch before starting a fresh batch.
      if (session.queue.length && session.queue.every(item => item.status !== 'waiting' && item.status !== 'parsing')) {
        session.queue.length = 0
      }
      session.runTotalCount = validItems.length
      session.runHadRejections = nextRejections.length > 0
      session.failedJob = null
    } else {
      session.runTotalCount += validItems.length
      session.runHadRejections = session.runHadRejections || nextRejections.length > 0
    }

    session.queue.push(...validItems)
    view.renderQueue()
    processQueue()
  }

  function retryItem(itemId) {
    const item = session.queue.find(entry => entry.id === itemId)
    if (!item || item.status !== 'error') return
    item.status = 'waiting'
    item.error = ''
    session.failedJob = null
    session.runTotalCount = session.processing || session.queue.length > 1 ? Math.max(2, session.queue.length) : 1
    session.runHadRejections = session.rejections.length > 0
    view.renderQueue()
    view.renderParsing()
    processQueue()
  }

  function focusPasteFallback(filenameHint = '') {
    if (filenameHint) {
      session.pasteTitleHint = filenameHint
      view.renderPasteHint()
    }
    const textarea = el.querySelector('[data-c1-paste-form] textarea')
    if (!textarea) return
    textarea.scrollIntoView({ behavior: 'smooth', block: 'center' })
    textarea.focus()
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
    session.rejections = []
    view.renderRejections()
  })

  on('click', '[data-c1-clear-queue]', () => {
    if (session.processing) return
    session.queue.length = 0
    session.runTotalCount = 0
    session.runHadRejections = false
    session.failedJob = null
    view.renderQueue()
    view.renderParsing()
  })

  on('click', '[data-c1-retry]', (_, button) => retryItem(button.dataset.c1Retry))
  on('click', '[data-c2-retry]', (_, button) => retryItem(button.dataset.c2Retry))

  on('click', '[data-c1-focus-paste]', (_, button) => focusPasteFallback(button.dataset.c1FocusPaste))
  on('click', '[data-c2-use-paste]', (_, button) => focusPasteFallback(button.dataset.c2UsePaste))

  on('click', '[data-c2-back-upload]', () => {
    session.failedJob = null
    session.rejections = []
    if (!session.processing && session.queue.every(item => item.status === 'error' || item.status === 'done')) {
      session.queue.length = 0
      session.runTotalCount = 0
      session.runHadRejections = false
    }
    view.renderRejections()
    view.renderQueue()
    view.renderParsing()
    dropzone.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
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
      const result = await parseAndAnalyzeMaterial({
        subjectId,
        rawText,
        title: session.pasteTitleHint || undefined,
      })
      session.pasteTitleHint = ''
      session.failedJob = null
      if (!view.disposed) navigate('/upload', { materialId: result.id })
    } finally {
      pasteBusy = false
      if (!view.disposed) {
        button.disabled = false
        status.textContent = ''
      }
    }
  })

  return () => {
    view.disposed = true
    if (activeView === view) activeView = null
    window.removeEventListener('dragover', onWindowDragOver)
    window.removeEventListener('drop', onWindowDrop)
    window.removeEventListener('dragend', onWindowDragEnd)
    dropzone.removeEventListener('dragenter', onDropzoneDragEnter)
    dropzone.removeEventListener('dragover', onDropzoneDragOver)
    dropzone.removeEventListener('dragleave', onDropzoneDragLeave)
    dropzone.removeEventListener('drop', onDropzoneDrop)
  }
}
