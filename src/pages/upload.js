import { listMaterials, getMaterialFocus, parseAndAnalyzeMaterial } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState } from '../components/states.js'

export async function mountUploadPage(el, { subjectId, match, on, navigate }) {
  const materials = await listMaterials(subjectId)
  let selected = null
  if (match.query.materialId) {
    selected = await getMaterialFocus(match.query.materialId)
    if (!selected) throw new Error('找不到这份资料，请重新选择。')
  }
  el.innerHTML = '<h1>资料重点</h1><form><fieldset><legend>导入复习资料</legend>'
    + '<label class="drop">选择或拖入 PDF、DOCX、PPTX、CSV、TXT<input type="file" accept=".pdf,.docx,.pptx,.csv,.txt"></label>'
    + '<label>或粘贴正文<textarea name="text" rows="3"></textarea></label><button>提取考点</button>'
    + '<p class="muted" role="status"></p></fieldset></form><h2>资料目录</h2>'
    + (materials.length ? '<ul>' + materials.map(m => '<li><a href="#/upload?materialId='
      + encodeURIComponent(m.id) + '">' + e(m.title) + '</a></li>').join('') + '</ul>' : renderEmptyState('还没有资料。'))
  if (selected) {
    el.innerHTML += '<h2>' + e(selected.title) + '</h2>' + (selected.focusItems.length
      ? selected.focusItems.map(item => '<article><h3>' + e(item.keyword) + '</h3><p>' + e(item.snippet)
        + '</p><p>' + (selected.format === 'docx' || selected.format === 'txt' || selected.format === 'csv' ? '文本分段 ' : '来源页 ')
        + e(item.sourcePages.join('、')) + '</p>' + (item.matchedTopicId ? '<a href="#/practice/'
          + encodeURIComponent(item.matchedTopicId) + '">练习这个知识点</a>' : '') + '</article>').join('')
      : renderEmptyState('没有匹配到知识点，可以补充章节标题或正文后再试。'))
  }
  let busy = false
  async function analyze(input) {
    if (busy) return
    busy = true
    const button = el.querySelector('button')
    const status = el.querySelector('[role=status]')
    button.disabled = true
    status.textContent = '正在本地解析…'
    try {
      const result = await parseAndAnalyzeMaterial({ subjectId, ...input })
      navigate('/upload', { materialId: result.id })
    } finally {
      busy = false
      button.disabled = false
      status.textContent = ''
    }
  }
  on('dragover', '.drop', event => event.preventDefault())
  on('drop', '.drop', event => {
    event.preventDefault()
    return analyze({ file: event.dataTransfer.files[0] })
  })
  on('submit', 'form', (event, form) => {
    event.preventDefault()
    return analyze({ file: form.querySelector('[type=file]').files[0], rawText: new FormData(form).get('text') })
  })
}
