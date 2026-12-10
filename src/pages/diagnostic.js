import { listDiagnosticPapers, getDiagnosticPaper, submitDiagnosticPaper } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState } from '../components/states.js'
import { answerField, answerValue } from './forms.js'
export async function mountDiagnosticPage(el, { match, subjectId, on, navigate }) {
  if (!match.query.paperId) {
    const papers = await listDiagnosticPapers(subjectId)
    el.innerHTML = '<h1>诊断测评</h1>' + (papers.length ? papers.map(p => '<article><h2>' + e(p.title)
      + '</h2><p>' + e(p.questionIds.length) + ' 题　建议 ' + e(p.durationMinutes)
      + ' 分钟</p><a class="button" href="#/diagnostic?paperId=' + encodeURIComponent(p.id) + '">开始测评</a></article>').join('')
      : renderEmptyState('该学科暂无试卷。'))
    return
  }
  const paper = await getDiagnosticPaper(match.query.paperId)
  const start = Date.now()
  el.innerHTML = '<h1>' + e(paper.title) + '</h1><form>' + paper.questions.map((q,i) =>
    '<fieldset><legend>' + (i+1) + '. ' + e(q.stem) + '</legend>' + answerField(q) + '</fieldset>').join('')
    + '<p>未答题目按错误计分。</p><button>交卷并查看报告</button></form>'
  on('submit', 'form', async (event, form) => {
    event.preventDefault()
    form.querySelector('button').disabled = true
    const values = new FormData(form)
    const answers = Object.fromEntries(paper.questions.map(q => [q.id, answerValue(values,q)]))
    const attempt = await submitDiagnosticPaper({ paperId: paper.id, answers, durationSec: Math.round((Date.now()-start)/1000) })
    navigate('/report/' + encodeURIComponent(attempt.id))
  })
}
