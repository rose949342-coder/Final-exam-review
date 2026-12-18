import { escapeHtml } from '../core/dom.js'
const links = [['/', '手册首页'], ['/practice', '练习'], ['/wrong-book', '错题本'], ['/diagnostic', '测评'],
  ['/report', '报告'], ['/plan', '计划'], ['/progress', '进度'], ['/upload', '资料'], ['/settings', '设置']]
export function renderNavbar({ route, ui }) {
  const linksHtml = links.map(([path, title]) => {
    const active = route.path === path || (path !== '/' && route.path.startsWith(path + '/'))
    return '<a href="#' + path + '"' + (active ? ' aria-current="page"' : '') + '>' + escapeHtml(title) + '</a>'
  }).join('')
  return '<div class="mast"><a class="brand" href="#/">学科复习手册</a><span class="local">'
    + (ui.offline ? '离线模式' : '本地演示') + '</span></div><nav aria-label="主导航">' + linksHtml + '</nav>'
}
