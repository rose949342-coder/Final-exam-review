import { escapeHtml } from '../core/dom.js'
export function renderRadarChart(axes) {
  if (axes.length < 3) return ''
  const points = scores => scores.map((score, i) => {
    const angle = 2 * Math.PI * i / scores.length - Math.PI / 2
    return [100 + 85 * score / 100 * Math.cos(angle), 100 + 85 * score / 100 * Math.sin(angle)].join(',')
  }).join(' ')
  const levels = [25,50,75,100].map(n =>
    '<polygon fill="none" stroke="#aebfbd" points="' + points(axes.map(() => n)) + '"/>').join('')
  const values = axes.map(axis => Math.max(0, Math.min(100, Number(axis.score) || 0)))
  const label = axes.map(a => a.topicName + ' ' + a.score + '%').join('，')
  return '<svg class="radar" viewBox="0 0 200 200" role="img" aria-label="' + escapeHtml(label) + '">'
    + levels + '<polygon fill="#65bca6" fill-opacity=".5" stroke="#16756b" points="' + points(values) + '"/></svg>'
}
