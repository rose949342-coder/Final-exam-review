import { getActiveStudyPlan } from '../lib/index.js'
import { escapeHtml as e } from '../core/dom.js'
import { renderEmptyState, renderLoading } from '../components/states.js'

// 与 radarChart.js 同一套配色，纯 SVG + 本地数据，断网可渲染
const RING_R = 50
const RING_C = 2 * Math.PI * RING_R

function ringImage(rate, done, total) {
  const r = Math.max(0, Math.min(100, rate))
  const dash = r / 100 * RING_C
  return '<svg viewBox="0 0 120 120" role="img" aria-label="总体完成率 ' + r + '%"'
    + ' style="width:120px;height:120px;flex:none">'
    + '<circle cx="60" cy="60" r="' + RING_R + '" fill="none" stroke="#e6ecea" stroke-width="10"/>'
    + '<circle cx="60" cy="60" r="' + RING_R + '" fill="none" stroke="#16756b" stroke-width="10"'
      + ' stroke-linecap="round" stroke-dasharray="' + dash.toFixed(1) + ' ' + RING_C.toFixed(1) + '"'
      + ' transform="rotate(-90 60 60)"/>'
    + '<text x="60" y="57" text-anchor="middle" font-size="24" font-weight="700"'
      + ' fill="#143f3a">' + r + '%</text>'
    + '<text x="60" y="76" text-anchor="middle" font-size="11" fill="#5b716e">'
      + done + '/' + total + ' 任务</text>'
    + '</svg>'
}

function barImage(stats, selected) {
  if (!stats.length) return ''
  const W = 320, H = 210, left = 30, right = 12, top = 18, bottom = 40
  const pw = W - left - right, ph = H - top - bottom
  const slot = pw / stats.length
  const barW = Math.min(44, slot * 0.62)
  const grid = [0, 25, 50, 75, 100].map(n => {
    const y = top + ph - n / 100 * ph
    return '<line x1="' + left + '" x2="' + (W - right) + '" y1="' + y + '" y2="' + y
      + '" stroke="#e6ecea" stroke-width="1" stroke-dasharray="' + (n === 0 ? '0' : '3 3') + '"/>'
      + '<text x="' + (left - 5) + '" y="' + (y + 3) + '" text-anchor="end" font-size="9"'
      + ' fill="#8aa19e">' + n + '</text>'
  }).join('')
  const bars = stats.map((s, i) => {
    const cx = left + slot * i + slot / 2
    const bh = s.rate > 0 ? Math.max(2, s.rate / 100 * ph) : 0
    const y = top + ph - bh
    const on = s.weekNumber === selected
    return '<g data-week="' + s.weekNumber + '" role="button" tabindex="0"'
      + ' aria-label="查看第' + s.weekNumber + '周，完成率' + s.rate + '%" style="cursor:pointer">'
      + '<rect x="' + (cx - barW / 2).toFixed(1) + '" y="' + y.toFixed(1)
        + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="4"'
        + ' fill="' + (on ? '#16756b' : '#8fcfbf') + '"/>'
      + '<text x="' + cx.toFixed(1) + '" y="' + (y - 4).toFixed(1) + '" text-anchor="middle"'
        + ' font-size="10" font-weight="600" fill="' + (on ? '#143f3a' : '#5b716e') + '">'
        + s.rate + '%</text>'
      + '<text x="' + cx.toFixed(1) + '" y="' + (H - 12) + '" text-anchor="middle" font-size="10"'
        + ' fill="' + (on ? '#143f3a' : '#5b716e') + '">第' + s.weekNumber + '周</text>'
      + '</g>'
  }).join('')
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="各周完成率柱状图"'
    + ' style="width:100%;max-width:' + W + 'px;height:auto">' + grid + bars + '</svg>'
}

function tabsImage(stats, selected) {
  return '<div style="display:flex;flex-wrap:wrap;gap:8px;margin:8px 0">'
    + stats.map(s => {
      const on = s.weekNumber === selected
      return '<button type="button" data-week="' + s.weekNumber + '" aria-pressed="' + on + '"'
        + ' style="padding:6px 12px;border-radius:6px;border:1px solid '
        + (on ? '#16756b' : '#c7d6d3') + ';background:' + (on ? '#16756b' : '#fff')
        + ';color:' + (on ? '#fff' : '#143f3a') + ';cursor:pointer;font-size:13px">'
        + '第' + s.weekNumber + '周 ' + s.done + '/' + s.total + '</button>'
    }).join('') + '</div>'
}

function detailImage(stat) {
  if (!stat) return renderEmptyState('暂无周数据。')
  const title = '第 ' + stat.weekNumber + ' 周'
    + (stat.focusTopicName ? ' · ' + e(stat.focusTopicName) : '')
  const rows = stat.tasks.length
    ? stat.tasks.map((t, i) => '<li style="list-style:none;padding:4px 0;'
        + (t.completed ? 'color:#5b716e;text-decoration:line-through' : 'color:#143f3a') + '">'
        + '<span aria-hidden="true">' + (t.completed ? '☑' : '☐') + '</span> '
        + (i + 1) + '. ' + e(t.title)
        + ' <small style="color:#8aa19e">' + (t.completed ? '已完成' : '未完成') + '</small></li>').join('')
    : '<li style="list-style:none;color:#8aa19e">（本周暂无任务）</li>'
  return '<div style="border-top:1px solid #e6ecea;margin-top:10px;padding-top:8px">'
    + '<h3 style="margin:6px 0;font-size:15px">' + title + '　' + stat.done + '/' + stat.total
      + '　' + stat.rate + '%</h3><ul style="margin:0;padding:0">' + rows + '</ul></div>'
}

export async function mountProgressPage(el, { subjectId, on }) {
  el.innerHTML = renderLoading()
  const plan = await getActiveStudyPlan(subjectId)
  if (!plan) {
    el.innerHTML = '<h1>学习进度</h1>'
      + renderEmptyState('还没有学习计划，先完成测评并生成周计划后再来看进度。')
      + '<a class="button" href="#/report">查看最近报告</a>'
    return
  }

  const weeks = (plan.weeks || []).slice().sort((a, b) => a.weekNumber - b.weekNumber)
  const stats = weeks.map(w => {
    const tasks = Array.isArray(w.tasks) ? w.tasks : []
    const done = tasks.filter(t => t.completed).length
    const total = tasks.length
    return { weekNumber: w.weekNumber, focusTopicName: w.focusTopicName, done, total,
      rate: total ? Math.round(done * 100 / total) : 0, tasks }
  })
  const totalDone = stats.reduce((s, w) => s + w.done, 0)
  const totalTasks = stats.reduce((s, w) => s + w.total, 0)
  const overall = totalTasks ? Math.round(totalDone * 100 / totalTasks) : 0
  let selected = stats.length ? stats[0].weekNumber : null

  function paintDynamic() {
    const box = el.querySelector('#progress-dynamic')
    if (!box) return
    const stat = stats.find(s => s.weekNumber === selected)
    box.innerHTML = barImage(stats, selected) + tabsImage(stats, selected) + detailImage(stat)
  }

  el.innerHTML = '<h1>学习进度</h1>'
    + '<p>考试日期 ' + e(plan.examDate) + '　每周 ' + e(plan.weeklyHours) + ' 小时'
      + '　共 ' + stats.length + ' 周</p>'
    + '<div style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">'
      + ringImage(overall, totalDone, totalTasks)
      + '<div><strong style="font-size:17px">总体完成率 ' + overall + '%</strong>'
        + '<p style="margin:6px 0 0;color:#5b716e">已完成 ' + totalDone + ' / ' + totalTasks
        + ' 个任务。图表数据取自打卡记录，点柱形或下方按钮切换查看各周。</p>'
        + '<a href="#/plan">去打卡 →</a></div></div>'
    + '<div id="progress-dynamic"></div>'

  paintDynamic()

  function selectWeek(target) {
    const n = Number(target.getAttribute('data-week'))
    if (!stats.some(s => s.weekNumber === n)) return
    selected = n
    paintDynamic()
  }
  on('click', '[data-week]', (_, target) => selectWeek(target))
  on('keydown', 'g[data-week]', (event, target) => {
    if (event.key !== 'Enter' && event.key !== ' ') return
    event.preventDefault()
    selectWeek(target)
  })
}
