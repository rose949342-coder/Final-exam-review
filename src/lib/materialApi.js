import { data, bySubject, copy, newId, required } from './db.js'

async function pdfPages(file) {
  const pdf = await import('pdfjs-dist/build/pdf.mjs')
  const { default: workerUrl } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdf.GlobalWorkerOptions.workerSrc = workerUrl
  const document = await pdf.getDocument({ data: await file.arrayBuffer(), isEvalSupported: false,
    useSystemFonts: true, disableFontFace: true }).promise
  try {
    const pages = []
    for (let i = 1; i <= document.numPages; i++) {
      const page = await document.getPage(i)
      const content = await page.getTextContent()
      pages.push(content.items.map(item => item.str ?? '').join(' '))
    }
    return pages
  } finally { await document.destroy() }
}

async function officePages(file, format) {
  const { default: JSZip } = await import('jszip')
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const entries = format === 'docx' ? [zip.file('word/document.xml')].filter(Boolean)
    : zip.file(/^ppt\/slides\/slide\d+\.xml$/).sort((a,b) =>
      Number(a.name.match(/(\d+)\.xml$/)[1]) - Number(b.name.match(/(\d+)\.xml$/)[1]))
  return Promise.all(entries.map(async entry => {
    const xml = new DOMParser().parseFromString(await entry.async('string'), 'application/xml')
    if (xml.querySelector('parsererror')) throw new Error('文档结构不完整。')
    return Array.from(xml.getElementsByTagNameNS('*', 't'), node => node.textContent).join('')
  }))
}

export async function parseAndAnalyzeMaterial({ file, rawText, title, subjectId = 'subj_primary' }) {
  required(data.subjects, subjectId, '学科')
  const format = file ? file.name.split('.').pop().toLowerCase() : 'txt'
  let pages
  if (!['csv','txt','pdf','docx','pptx'].includes(format)) {
    throw new Error('支持 PDF、DOCX、PPTX、CSV 或 TXT，也可以粘贴文字。')
  }
  try {
    if (!file) pages = String(rawText ?? '').split('\f')
    else if (format === 'pdf') pages = await pdfPages(file)
    else if (format === 'docx' || format === 'pptx') pages = await officePages(file, format)
    else pages = (await file.text()).split('\f')
  } catch {
    throw new Error('无法读取这份资料，请检查文件或粘贴可复制的文字。')
  }
  if (!pages.some(page => page.trim())) throw new Error('未找到可复制的文字，请使用粘贴文本入口。')
  const focusItems = []
  for (const topic of bySubject(data.topics, subjectId)) {
    let hitCount = 0
    let snippet = ''
    const sourcePages = []
    pages.forEach((text, i) => {
      const words = [...new Set([topic.name, ...topic.keywords])].filter(Boolean)
      const hits = words.reduce((sum, word) => sum + text.split(word).length - 1, 0)
      if (!hits) return
      hitCount += hits
      sourcePages.push(i + 1)
      if (!snippet) {
        const first = Math.min(...words.map(word => text.indexOf(word)).filter(n => n >= 0))
        snippet = text.slice(Math.max(0, first - 20), first + 100)
      }
    })
    if (hitCount) focusItems.push({ id: newId('foc'), keyword: topic.name, hitCount,
      score: Math.min(100, Math.round(40 + topic.weight * 50 + hitCount * 8)),
      matchedTopicId: topic.id, matchedTopicName: topic.name, sourcePages, snippet })
  }
  const material = { id: newId('mat'), subjectId, title: title || file?.name || '粘贴的资料', format,
    pageCount: pages.length, charCount: pages.join('').length, uploadedAt: new Date().toISOString(),
    focusItems: focusItems.sort((a,b) => b.score - a.score) }
  data.materials.unshift(material)
  return copy(material)
}
export async function listMaterials(subjectId) { return copy(bySubject(data.materials, subjectId)) }
export async function getMaterialFocus(materialId) { return copy(data.materials.find(m => m.id === materialId) ?? null) }
