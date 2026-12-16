import { listDiagnosticPapers, getDiagnosticPaper, submitDiagnosticPaper } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState, renderLoading } from '../components/states.js'
import { answerField, answerValue } from './forms.js'

// 吸底条用内联样式定位，避免改动归 G6 所有的 styles/ 目录
const STICK = 'position:sticky;bottom:0;z-index:2;display:flex;gap:.8rem;align-items:center;'
  + 'flex-wrap:wrap;padding:.7rem 0;background:var(--paper);border-top:1px solid var(--line)'

export async function mountDiagnosticPage(el, { match, subjectId, on, navigate }) {
  // 无 paperId：列出可选诊断卷
  if (!match.query.paperId) {
    el.innerHTML = renderLoading()
    const papers = await listDiagnosticPapers(subjectId)
    el.innerHTML = '<h1>诊断测评</h1>' + (papers.length
      ? papers.map(p => '<article><h2>' + e(p.title) + '</h2><p>' + e(p.questionIds.length)
        + ' 题　建议 ' + e(p.durationMinutes) + ' 分钟</p><a class="button" href="#/diagnostic?paperId='
        + encodeURIComponent(p.id) + '">开始测评</a></article>').join('')
      : renderEmptyState('该学科暂无试卷。'))
    return
  }

  // 有 paperId：加载整卷
  el.innerHTML = renderLoading()
  const paper = await getDiagnosticPaper(match.query.paperId)
  const questions = paper.questions || []
  if (!questions.length) {
    el.innerHTML = '<h1>诊断测评</h1>' + renderEmptyState('诊断卷内容未就绪，请稍后重试。')
      + '<p><a href="#/">返回首页</a></p>'
    return
  }

  const start = Date.now()
  const total = questions.length
  let pendingSubmit = false

  el.innerHTML = '<h1>' + e(paper.title) + '</h1>'
    + '<p class="muted">' + total + ' 题 · 建议 ' + e(paper.durationMinutes)
    + ' 分钟 · 中途不判分，交卷后统一出报告</p>'
    + '<form id="diagnose-form">'
    + questions.map((q, i) => '<fieldset><legend>' + (i + 1) + '. ' + e(q.stem)
      + '</legend>' + answerField(q) + '</fieldset>').join('')
    + '<div id="diagnose-confirm"></div>'
    + '<div style="' + STICK + '">'
    + '<div aria-hidden="true" style="flex:1;min-width:120px;height:8px;border-radius:99px;'
    + 'background:var(--line);overflow:hidden">'
    + '<div id="diagnose-bar" style="height:100%;width:0;background:var(--teal);transition:width .2s"></div></div>'
    + '<span id="diagnose-count" aria-live="polite">已答 0/' + total + '</span>'
    + '<button type="submit" id="diagnose-submit">交卷并查看报告</button>'
    + '</div></form>'

  const form = el.querySelector('#diagnose-form')
  const answerMap = () => {
    const values = new FormData(form)
    return Object.fromEntries(questions.map(q => [q.id, answerValue(values, q)]))
  }
  const isAnswered = v => Array.isArray(v) ? v.length > 0 : String(v || '').trim() !== ''
  const answeredCount = answers => questions.reduce((n, q) => n + (isAnswered(answers[q.id]) ? 1 : 0), 0)

  // 选中即更新进度条与计数，不判对错
  function updateProgress() {
    pendingSubmit = false
    const n = answeredCount(answerMap())
    el.querySelector('#diagnose-count').textContent = '已答 ' + n + '/' + total
    el.querySelector('#diagnose-bar').style.width = (100 * n / total) + '%'
  }
  on('input', 'input', updateProgress)
  on('change', 'input', updateProgress)

  // 未答二次确认：不用 alert/confirm，就地渲染确认条
  on('click', '[data-act="keep"]', () => {
    pendingSubmit = false
    el.querySelector('#diagnose-confirm').innerHTML = ''
    const answers = answerMap()
    const firstMissing = questions.find(q => !isAnswered(answers[q.id]))
    if (firstMissing) {
      form.querySelectorAll('fieldset')[questions.indexOf(firstMissing)]?.scrollIntoView({ block: 'center' })
    }
  })
  on('click', '[data-act="confirm"]', () => {
    pendingSubmit = true
    form.requestSubmit()
  })

  on('submit', 'form', async (event) => {
    event.preventDefault()
    const answers = answerMap()
    const n = answeredCount(answers)
    if (n < total && !pendingSubmit) {
      el.querySelector('#diagnose-confirm').innerHTML = '<p class="notice" role="alert">还有 '
        + (total - n) + ' 题未答，未答按错计分。确认交卷还是返回补答？</p>'
        + '<p><button type="button" data-act="confirm">确认交卷</button> '
        + '<button type="button" class="secondary" data-act="keep">返回补答</button></p>'
      return
    }
    el.querySelector('#diagnose-submit').disabled = true
    const attempt = await submitDiagnosticPaper({
      paperId: paper.id,
      answers,
      durationSec: Math.round((Date.now() - start) / 1000),
    })
    navigate('/report/' + encodeURIComponent(attempt.id))
  })
}
