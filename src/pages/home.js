import { listSubjects, getTopicTree, getWrongBookStats } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'

export async function mountHomePage(el, { store }) {
  const subjects = await listSubjects()
  const subject = subjects.find(s => s.id === store.getState().activeSubjectId && s.status === 'active')
    ?? subjects.find(s => s.status === 'active')
  if (!subject) throw new Error('暂无可用学科。')
  if (store.getState().activeSubjectId !== subject.id) store.setState({ activeSubjectId: subject.id })
  const [topics, stats] = await Promise.all([getTopicTree(subject.id), getWrongBookStats(subject.id)])
  el.innerHTML = '<section class="cover"><div><p class="subject">当前学科 · 联调样例</p><h1>' + e(subject.name)
    + '</h1><p>' + e(subject.questionCount) + ' 道练习题　/　' + topics.length + ' 个知识点</p>'
    + '<a class="button" href="#/practice">开始练习</a></div><aside><h2>知识点目录</h2>'
    + topics.map((t,i) => '<a href="#/practice/' + encodeURIComponent(t.id) + '"><span>'
      + String(i+1).padStart(2,'0') + '</span>' + e(t.name) + '</a>').join('') + '</aside></section>'
    + '<div class="entries"><a href="#/diagnostic"><h2>诊断测评</h2><p>完成测评，生成每周复习计划。</p></a>'
    + '<a href="#/upload"><h2>资料重点</h2><p>从课件定位考点，直接进入练习。</p></a>'
    + '<a href="#/wrong-book"><h2>错题本</h2><p>' + stats.activeCount + ' 道题等待重练</p></a></div>'
    + subjects.filter(s => s.status === 'coming_soon').map(s =>
      '<p class="muted">' + e(s.name) + ' · 内容准备中</p>').join('')
}
