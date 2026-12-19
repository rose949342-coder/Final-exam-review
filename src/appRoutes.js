import { mountHomePage } from './pages/home.js'
import { mountPracticePage } from './pages/practice.js'
import { mountWrongBookPage } from './pages/wrongBook.js'
import { mountDiagnosticPage } from './pages/diagnostic.js'
import { mountReportPage } from './pages/report.js'
import { mountPlanPage } from './pages/plan.js'
import { mountProgressPage } from './pages/studyProgress.js'
import { mountUploadPage } from './pages/upload.js'
import { mountSettingsPage } from './pages/settings.js'

export const routes = [
  ['/', '手册首页', mountHomePage],
  ['/practice', '自由练习', mountPracticePage],
  ['/practice/:topicId', '知识点练习', mountPracticePage],
  ['/wrong-book', '错题本', mountWrongBookPage],
  ['/diagnostic', '诊断测评', mountDiagnosticPage],
  ['/report', '掌握度报告', mountReportPage],
  ['/report/:attemptId', '测评报告', mountReportPage],
  ['/plan', '学习计划', mountPlanPage],
  ['/progress', '学习进度', mountProgressPage],
  ['/upload', '资料重点', mountUploadPage],
  ['/c/analysis/:docId', '重点清单', mountUploadPage],
  ['/c/paste', '粘贴正文', mountUploadPage],
  ['/settings', '演示设置', mountSettingsPage],
  ['*', '未找到页面', el => {
    el.innerHTML = '<h1>没有找到这个页面</h1><a href="#/">回到手册首页</a>'
  }],
].map(([path, title, mount]) => ({ path, title, mount }))
