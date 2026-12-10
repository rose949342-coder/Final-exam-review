import { escapeHtml as e } from '../core/dom.js'
export function answerField(q) {
  if (!q.options.length) return '<input aria-label="作答" autocomplete="off" name="' + e(q.id) + '">'
  const type = q.type === 'multi_choice' ? 'checkbox' : 'radio'
  return q.options.map(o => '<label class="choice"><input type="' + type + '" name="' + e(q.id)
    + '" value="' + e(o.key) + '"> ' + e(o.text) + '</label>').join('')
}
export function answerValue(formData, q) {
  return q.type === 'multi_choice' ? formData.getAll(q.id) : String(formData.get(q.id) ?? '').trim()
}
