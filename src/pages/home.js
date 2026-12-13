import { listSubjects, getTopicTree, listQuestions, getWrongBookStats } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { readProgress, scopeKey } from './progress.js'

export async function mountHomePage(el, { store, on }) {
  const subjects = await listSubjects()
  const subject = subjects.find(s => s.id === store.getState().activeSubjectId && s.status === 'active')
    ?? subjects.find(s => s.status === 'active')
  if (!subject) throw new Error('暂无可用学科。')
  if (store.getState().activeSubjectId !== subject.id) store.setState({ activeSubjectId: subject.id })

  const [topics, questions, stats] = await Promise.all([
    getTopicTree(subject.id),
    listQuestions({ subjectId: subject.id }),
    getWrongBookStats(subject.id),
  ])

  const soon = subjects.find(s => s.status === 'coming_soon')
  const scope = scopeKey({ subjectId: subject.id })
  const progress = readProgress()
  const canResume = !!progress && progress.scope === scope && progress.answered < progress.total
  const resumeNo = canResume ? Math.min(progress.index + 1, progress.total) : 0

  el.innerHTML = `
    <div class="a-stats" aria-label="学习数据">
      <div class="a-stat"><b>${questions.length}</b><small>可用题量</small></div>
      <div class="a-stat"><b>${topics.length}</b><small>知识点</small></div>
      <div class="a-stat"><b>${stats.activeCount}</b><small>待复习错题</small></div>
    </div>
    ${canResume
      ? '<a class="a-resume" href="#/practice">继续上次练习（第 ' + resumeNo + '/' + progress.total + ' 题）</a>'
      : ''}
    <section class="cover a-cover">
      <div>
        <p class="subject">主学科 · 打开就能练</p>
        <h1>${e(subject.name)}</h1>
        <p class="a-hero-sub">${questions.length} 道练习题 / ${topics.length} 个知识点</p>
        <a class="button a-main-card" href="#/practice">
          <span>开始练习</span>
          <span class="a-go">选知识点 → 答题 → 看解析</span>
        </a>
      </div>
      <aside class="a-points">
        <h2>知识点目录</h2>
        ${topics.map((t, i) => '<a href="#/practice/' + encodeURIComponent(t.id) + '"><span>'
          + String(i + 1).padStart(2, '0') + '</span>' + e(t.name) + '</a>').join('')}
      </aside>
    </section>
    <div class="entries a-entries">
      <a href="#/diagnostic"><h2>诊断测评</h2><p>先测一次，看看你在哪。</p></a>
      <a href="#/upload"><h2>资料重点</h2><p>有课件？直接传上来。</p></a>
    </div>
    ${soon
      ? '<button type="button" class="a-soon" data-soon><b>' + e(soon.name)
        + '</b> · 内容准备中，二期开放</button>'
      : ''}`

  on('click', '[data-soon]', () => store.showToast('二期开放'))
}
