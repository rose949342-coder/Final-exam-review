import { getActiveStudyPlan, togglePlanTask } from '../lib/index.js'
import { escapeHtml as e, qsa } from '../core/dom.js'
import { renderLoading, renderEmptyState, renderError } from '../components/states.js'
import { localDay } from '../core/store.js'

// B4 本地缓存：当前数据层是内存版，刷新会清空，这里做一层兜底
const CACHE_KEY = 'review-demo.b4.plan.v1'

function readCache() {
  try { return JSON.parse(localStorage.getItem(CACHE_KEY) || '{}') } catch { return {} }
}
function writeCache(all) {
  try { localStorage.setItem(CACHE_KEY, JSON.stringify(all)) } catch { /* 隐私模式忽略 */ }
}

// '2026-12-20' -> 本地零点 Date，避免时区差一天
function parseDay(value) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(value || ''))
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(NaN)
}
function addDays(date, n) {
  const d = new Date(date)
  d.setDate(d.getDate() + n)
  return d
}
function fmtDay(date) {
  return (date.getMonth() + 1) + '月' + date.getDate() + '日'
}

export async function mountPlanPage(el, { subjectId, on }) {
  el.innerHTML = renderLoading()

  // 1) 拿计划：先走数据层；刷新后内存清空，就用本地缓存兜底
  const all = readCache()
  let saved = all[subjectId] || null
  let plan
  try {
    plan = await getActiveStudyPlan(subjectId)
  } catch (err) {
    el.innerHTML = '<h1>学习计划</h1>' + renderError(err.message) + '<p><a href="#/">返回首页</a></p>'
    return
  }
  if (!plan && saved?.plan) plan = saved.plan
  if (plan && saved?.plan?.id !== plan.id) saved = null // 换了新计划，旧勾选作废
  if (plan && saved) {
    const done = new Set(saved.plan.weeks.flatMap(w => w.tasks.filter(t => t.completed).map(t => t.id)))
    plan.weeks.forEach(w => w.tasks.forEach(t => { if (done.has(t.id)) t.completed = true }))
  }
  if (!plan) {
    el.innerHTML = '<h1>学习计划</h1>' + renderEmptyState('完成测评后，可从报告生成周计划。')
      + '<p><a href="#/report">查看最近报告</a></p>'
    return
  }

  // 2) 日期区间：以计划生成日为第 1 周起点，每周 7 天，最后一周截到考试日
  const today = parseDay(localDay())
  const exam = parseDay(plan.examDate)
  const born = new Date(plan.createdAt)
  const base = new Date(born.getFullYear(), born.getMonth(), born.getDate())
  const ranges = plan.weeks.map(w => {
    const start = addDays(base, (w.weekNumber - 1) * 7)
    const rawEnd = addDays(start, 6)
    return { weekNumber: w.weekNumber, start, end: rawEnd > exam ? exam : rawEnd }
  })
  let currentWeek = 1
  for (const r of ranges) if (today >= r.start) currentWeek = r.weekNumber

  // 3) 打卡日志：{ taskId: ['YYYY-MM-DD'] }，用来算连续天数
  const logs = saved?.logs || {}
  function logCheck(taskId, completed) {
    const arr = logs[taskId] || (logs[taskId] = [])
    const day = localDay()
    const at = arr.indexOf(day)
    if (completed && at < 0) arr.push(day)
    if (!completed && at >= 0) arr.splice(at, 1)
  }
  function streak() {
    const days = new Set(Object.values(logs).flat())
    let cursor = new Date(today)
    if (!days.has(localDay(cursor))) cursor = addDays(cursor, -1) // 今天还没打卡就从昨天算
    let n = 0
    while (days.has(localDay(cursor))) { n++; cursor = addDays(cursor, -1) }
    return n
  }
  function save() {
    const now = readCache()
    now[subjectId] = { planId: plan.id, plan, logs }
    writeCache(now)
  }
  save()

  // 每个任务的 HTML：勾选框 + 去练链接（跳 A 线同知识点）
  function taskHtml(t, weekNumber) {
    const href = t.topicId ? '#/practice?topicId=' + e(t.topicId) : '#/practice'
    return '<label class="choice"><input type="checkbox" data-task="' + e(t.id)
      + '" data-week="' + weekNumber + '"' + (t.completed ? ' checked' : '') + '> '
      + e(t.title) + '</label> <a class="secondary" href="' + href + '">去练</a>'
  }

  function draw() {
    // 重绘前记住每周围展开/折叠，勾选后不重置
    const opened = new Set(qsa('details[data-week]', el).filter(d => d.open).map(d => Number(d.dataset.week)))
    const tasks = plan.weeks.flatMap(w => w.tasks)
    const doneCount = tasks.filter(t => t.completed).length
    const percent = tasks.length ? Math.round(doneCount * 100 / tasks.length) : 0
    const todayTasks = plan.weeks.filter(w => w.weekNumber === currentWeek)
      .flatMap(w => w.tasks.filter(t => !t.completed).map(t => ({ t, weekNumber: w.weekNumber })))

    el.innerHTML = '<h1>学习计划</h1>'
      + '<p class="muted">考试日期 ' + e(plan.examDate) + '　每周 ' + e(plan.weeklyHours)
        + ' 小时　目标 ' + e(plan.targetScore) + ' 分</p>'
      + '<div class="notice"><strong>总进度 ' + percent + '%</strong>（' + doneCount + '/' + tasks.length
        + ' 项）　连续打卡 ' + streak() + ' 天</div>'
      + '<h2>今天要做的事</h2>'
      + (todayTasks.length
        ? todayTasks.map(({ t, weekNumber }) => '<div>' + taskHtml(t, weekNumber) + '</div>').join('')
        : '<p class="muted">本周都完成了，可以展开其他周继续练。</p>')
      + '<h2>按周计划</h2>'
      + plan.weeks.map(w => {
          const r = ranges.find(x => x.weekNumber === w.weekNumber)
          const isCurrent = w.weekNumber === currentWeek
          const isOpen = opened.size ? opened.has(w.weekNumber) : isCurrent
          const done = w.tasks.filter(t => t.completed).length
          return '<details data-week="' + w.weekNumber + '"' + (isOpen ? ' open' : '') + '>'
            + '<summary>第 ' + w.weekNumber + ' 周 · ' + e(w.focusTopicName) + ' · '
              + fmtDay(r.start) + '–' + fmtDay(r.end) + ' · ' + done + '/' + w.tasks.length
              + (isCurrent ? ' · 本周' : '') + '</summary>'
            + w.tasks.map(t => taskHtml(t, w.weekNumber)).join('')
            + '</details>'
        }).join('')
  }
  draw()

  // 4) 勾选闭环：调真实接口 -> 记打卡日期 -> 存缓存 -> 重绘
  on('change', '[data-task]', async (_, input) => {
    const weekNumber = Number(input.dataset.week)
    const taskId = input.dataset.task
    const completed = input.checked
    plan = await togglePlanTask({ planId: plan.id, weekNumber, taskId, completed })
    logCheck(taskId, completed)
    save()
    draw()
  })
}
