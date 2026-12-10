# 首期 Demo · G0 技术契约与 GitHub 协作

**版本** 0.1 草案　**维护** G0 技术主程、G2 数据与核心逻辑　**评审节点** 2026-12-12（D2）

这份文档供 G0–G6 在开工和联调时使用。D2 前共同确认页面入口、字段和 mock 接口。D2 后以 `main` 上的版本为准，跨组接口只做向后兼容的扩展。

## 1. 项目骨架与职责

采用原生 JavaScript ES Modules、HTML 和 CSS，Vite 负责启动与打包。Hash 路由支持 GitHub Pages 等静态子路径部署。页面通过 G2 的异步数据接口读写业务数据，首轮接 mock，正式实现接 Dexie / IndexedDB。浏览器偏好和临时进度可通过数据适配层保存到 `localStorage`。三条主流程的判分、计划和重点分析可以用本地规则完成。

| 约定路径 | 维护组 | 内容 |
| --- | --- | --- |
| `index.html`、`src/main.js`、Vite 配置 | G0 | 应用入口、外壳和启动流程 |
| `src/app/router.js`、`src/app/store.js` | G0 | 路由解析、导航和共享界面状态 |
| `src/pages/practice/` | G3 | 首页、自由练习、错题本 |
| `src/pages/plan/` | G4 | 诊断作答、报告、学习计划 |
| `src/pages/materials/` | G5 | 资料输入、重点清单和来源定位 |
| `src/pages/settings/` | G0 / G2 | 演示包与本地设置入口，G0 管页面接线，G2 管数据操作 |
| `src/lib/index.js`、`src/lib/` | G2 | 页面唯一业务数据入口、mock、持久化和算法 |
| `src/content/seed.json`、`src/content/samples/` | G1 / G2 | G1 交内容，G2 校验字段和入库 |
| `src/components/`、`src/styles/` | G6 / 前端组 | 共用按钮、表单字段、弹窗、空态、加载态、错误态和样式规则 |

业务页面的入口由所属组维护。接新页面或修改共用路由、状态、组件时，由所属组提 PR，对应维护组确认后合并。

## 2. 路由表

跨页通过路由名和查询参数传递记录 ID。刷新、浏览器前进和后退时，路由重新解析，目标页用 ID 向数据层取数。题目内容、作答记录、报告正文和模型 Key 均留在各自的数据边界内。

| 路由名 | Hash 路径 | 查询参数 | 维护组 |
| --- | --- | --- | --- |
| `home` | `#/` | 无 | G3 |
| `practice` | `#/practice` | `subjectId`、`topicId` 可选，`mode` 可为 `free` 或 `mistakes`，默认 `free` | G3 |
| `mistakes` | `#/mistakes` | `subjectId` 可选 | G3 |
| `diagnostics` | `#/diagnostics` | `subjectId`、`paperId` 可选。无 `paperId` 时显示试卷列表 | G4 |
| `report` | `#/report` | `reportId` 必填 | G4 |
| `plan` | `#/plan` | `reportId` 用于生成计划，`planId` 用于打开已有计划。两者都有时以 `planId` 为准 | G4 |
| `materials` | `#/materials` | `subjectId` 可选 | G5 |
| `highlights` | `#/materials/highlights` | `materialId` 必填 | G5 |
| `settings` | `#/settings` | 无 | G0 / G2 |

- 资料重点跳练习时，G5 传 `subjectId` 和 `topicId` 给 `practice`，G3 按同一字段筛题。未匹配到知识点的重点仍显示来源，练习入口置为不可用。
- 报告页点生成计划时，G4 传 `reportId`。创建成功后用返回的 `planId` 打开计划。没有可用 ID 或记录不存在时，页面给出提示和返回入口。
- 空 Hash 进入首页。未知路径进入统一的未找到页。参数通过 `URLSearchParams` 读写。资料来源位置使用从 1 开始的页码或幻灯片号。

## 3. 状态管理约定

| 接口草案 | 约定 |
| --- | --- |
| `getState()` | 取得当前共享界面状态快照。初始字段为 `route` 和 `selectedSubjectId` |
| `setState(patch)` | 按顶层字段合并，仅在值变化时通知订阅方。参与更新的对象使用新引用 |
| `subscribe(listener)` | 状态变化时收到新旧快照，返回取消订阅函数。页面离开时释放监听 |
| 路由状态 | 路由模块统一写入 `route`，其字段为 `name`、`path`、`query`。页面通过导航接口更新 URL |
| 导航接口 | `navigate(name, query?)` 用于跳转，`routeHref(name, query?)` 用于生成可点击的链接 |

可分享或可定向打开的信息以路由参数为准，学科偏好只作为无参数时的默认值。答题页当前题号、上传进度、表单草稿和弹窗状态由所在页面管理。已提交的答案、错题、诊断报告、计划和解析结果通过数据层写入本机。页面切换后，旧页面尚未完成的请求结果应由旧页面忽略。

## 4. 数据接口草案

前端统一从 `src/lib/index.js` 导入。所有接口返回 Promise，mock 与正式实现使用同一签名、返回结构和错误码。列表无数据时返回空数组。找不到单条记录时抛出 `NOT_FOUND`。写入函数在处理完成后才返回结果。

**跨组字段**

| 对象 | 约定字段 |
| --- | --- |
| `Subject` | `id`、`name`、`available`。第二学科占位卡的 `available` 为 `false` |
| `Topic` | `id`、`subjectId`、`parentId`、`title`。根节点 `parentId` 为 `null` |
| `Question` | `id`、`subjectId`、`topicIds`、`type`、`difficulty`、`stem`、`options`。`options` 元素含 `id`、`text`。题型暂定 `single` / `multiple` / `boolean` |
| `PracticeResult` | `questionId`、`selectedOptionIds`、`correct`、`correctOptionIds`、`explanation` |
| `Mistake` | `questionId`、`wrongCount`、`correctStreak`、`lastWrongAt`、`question` |
| `DiagnosticPaper` | `id`、`subjectId`、`title`、`questionIds`。详情额外返回按试卷顺序排列的 `questions` |
| `DiagnosticReport` | `id`、`paperId`、`subjectId`、`submittedAt`、`correctCount`、`total`、`mastery`、`results`。`mastery` 元素为 `topicId`、`correctCount`、`total`、`percent` |
| `Plan` | `id`、`reportId`、`subjectId`、`templateId`、`goalScore`、`examDate`、`weeklyHours`、`currentLevel`、`weeks`。周含 `week`、`startDate`、`tasks`。任务含 `id`、`topicId`、`title`、`hours`、`done` |
| `Material` | `id`、`subjectId`、`title`、`format`、`sections`、`highlights`。片段含 `id`、`text`、`location`。位置为 `{ kind, number, label? }`，`kind` 可为 `page`、`slide`、`paragraph` 或 `text`，`number` 从 1 开始。重点含 `id`、`title`、可空的 `topicId`、`weight`、`sourceSectionIds` |

ID 统一用字符串。事件时间用 ISO 8601，日历日期用 `YYYY-MM-DD`。掌握度与百分制目标分都用 `0–100`。题库 seed 含 `correctOptionIds` 和 `explanation`，供数据层判分，练习列表和诊断作答用的 `Question` 只含题面字段。答题统一提交选项 ID 数组。

### A · 自由练习与错题（G3）

| 接口 | 返回及行为 |
| --- | --- |
| `listSubjects()` | `Subject[]`，含可用学科和占位学科 |
| `listTopics(subjectId)` | `Topic[]`，按 `parentId` 还原树 |
| `listQuestions({ subjectId, topicId? })` | `Question[]`，选中父知识点时包含子节点的题 |
| `submitPracticeAnswer({ submissionId, questionId, selectedOptionIds })` | `PracticeResult`，提交错误答案后更新错题。同一 `submissionId` 重试返回原结果 |
| `listMistakes({ subjectId })` | `Mistake[]`，按最近错题时间倒序。错题重练复用答题接口 |

G2 实现错题移出规则，D2 时与 G3 对齐连续答对阈值及计数口径。前端通过错题列表判断该题是否仍在错题本。

### B · 诊断、画像与计划（G4）

| 接口 | 返回及行为 |
| --- | --- |
| `listDiagnosticPapers(subjectId)`、`getDiagnosticPaper(paperId)` | 诊断卷列表、单卷作答详情 |
| `submitDiagnostic({ submissionId, paperId, answersByQuestionId })` | `DiagnosticReport`。答案对象以题目 ID 为键，漏答计错。同一 `submissionId` 重试返回原报告 |
| `getDiagnosticReport(reportId)` | 已保存的 `DiagnosticReport`，供报表页重载 |
| `createPlan({ reportId, goalScore, examDate, weeklyHours, currentLevel })` | `Plan`，根据报告和目标生成按周任务并保存 |
| `getPlan(planId)`、`setPlanTaskDone({ planId, taskId, done })` | 返回 `Plan`，明确传 `done: true` 或 `false` 以支持勾选、取消和安全重试 |

### C · 资料分析与练习跳转（G5）

| 接口 | 返回及行为 |
| --- | --- |
| `listMaterials(subjectId)` | 资料摘要列表，字段为 `id`、`subjectId`、`title`、`format` |
| `getMaterial(materialId)` | `Material`，含重点、来源位置及解析后的页面文字 |
| `analyzeMaterial({ subjectId, title, file?, text?, onProgress? })` | `Material`。文件和粘贴正文二选一。`onProgress` 接收 `stage` 和可空的 `percent`。阶段暂定 `reading`、`parsing`、`analyzing`、`saving` |

首期拟支持可提取文字的 PDF、DOCX、PPTX。PDF 显示页码，PPTX 显示幻灯片号，DOCX 显示段落号并可带章节标题。G5 用 `sourceSectionIds` 定位到资料片段。扫描件或纯图片资料进入粘贴文本兜底。D5 可先用预置 `Material` 联调重点展示和跳转。

### 演示包、本地设置与错误（G0 / G2 / G6）

| 接口 | 返回及行为 |
| --- | --- |
| `exportDemoPack()` | 可序列化的对象，外层为 `schemaVersion`、`seedVersion`、`exportedAt`、`data` |
| `importDemoPack(pack)` | 校验成功后整体替换当前演示数据并返回导入摘要。校验或写入失败时保留原数据 |
| `resetDemo()` | 将演示业务数据恢复到当前 seed 对应的初始状态 |

`data` 记录练习、错题、报告、计划和解析后的资料，具体集合由 G2 在 D2 与导入导出用例一起确认。演示包可携带预生成的模型结果。模型 Key 留在用户本机设置，演示包和仓库均不包含 Key。在线模型只增强文案。断网、调用失败或达到用量上限时，页面继续展示本地规则结果。

| 错误码 | 页面处理 |
| --- | --- |
| `NOT_FOUND` | 提示记录不可用，提供返回或重新选择入口 |
| `INVALID_INPUT` | 保留原填写内容，提示对应字段或文件格式错误 |
| `UNSUPPORTED_FORMAT`、`NO_TEXT` | 提示支持的文件类型，并展示粘贴文本入口 |
| `STORAGE_ERROR` | 保留当前输入，提示保存失败和重试入口 |

## 5. Seed 与首次联调

- `seed.json` 建议包含 `schemaVersion`、`seedVersion`、`subjects`、`topics`、`questions`、`diagnosticPapers`、`planTemplates`、`materials`。G1 用 G2 约定的 JSON 或 CSV 模板提交内容。G2 检查 ID 唯一性、题目与选项的引用、试卷题序、来源页及知识点匹配。
- D2 的 mock 用最小样例覆盖可用主学科、占位学科、两级知识点、答题正误、诊断卷、周计划和含来源页的资料重点，以便三个前端组独立开发。
- 真数据目标为一个主学科的知识点树、150 道带解析的题、两套诊断卷、三套计划模板和三份样例资料。诊断演示卷按 20 题设计。G0 在 12 月 12 日按调查结果确定主学科，G1 在 12 月 17 日交齐内容。

| 链路 | 12 月 15 日（D5）mock 验收 |
| --- | --- |
| A | 首页选学科和知识点，提交一次错误答案，查看解析和错题，并打开重练 |
| B | 打开诊断卷并交卷，查看掌握度，生成周计划并勾选任务 |
| C | 选择样例资料或粘贴正文，查看重点和来源，跳到对应知识点的练习页 |

## 6. GitHub 分支与合并

`main` 是默认分支，用于集成、验收和发布静态构建。各组从同一个 `main` 初始提交创建组分支。组内可以从组分支创建短期任务分支，任务 PR 先回组分支，组长再组织集成 PR。

| 分支 | 负责范围 |
| --- | --- |
| `feature/g0-foundation` | 仓库骨架、技术契约、路由、状态和应用外壳 |
| `feature/g1-content` | 知识点、题库、试卷、模板、样例资料和演示脚本 |
| `feature/g2-core-data` | 数据接口、mock、持久化、核心规则、导入导出 |
| `feature/g3-practice` | 首页、练习和错题本 |
| `feature/g4-diagnostics-plan` | 诊断、掌握度报告、计划和打卡 |
| `feature/g5-materials` | 资料输入、解析反馈、考察重点和练习跳转 |
| `feature/g6-qa-delivery` | 共用样式、测试、部署和交付材料 |

1. 有可合并变更的开发日，各组至少安排一次集成。提 PR 前把最新 `main` 合入组分支，在组分支解决冲突。共享组分支禁止强推。
2. 集成 PR 目标分支为 `main`，标题以组号开头，例如 `[G5] 重点清单跳转练习`。写明改动、涉及的路由或接口、验证步骤和需要其他组跟进的事项。
3. 集成 PR 由 G0 主程和对应组组长评审。作者占其中一个角色时，由 G0 指定具备仓库写权限的替补评审，保留两名独立审批人。G0 自己的集成 PR 由另一位 G0 成员和受影响组的组长评审。
4. G0 在 GitHub 为 `main` 开启必须走 PR、两人审批、解决评审讨论，并禁止直接推送、强推及删除。保护规则同时约束管理员。构建检查接入并至少成功运行一次后，再设为必过项。若当前仓库方案无法开启所需保护，由 G0 统一执行 PR 和双人评审约定。 [GitHub 分支保护说明](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
5. 长期组分支合入 `main` 采用 merge commit，保留共同提交历史，便于下一轮增量联调。组分支在首期交付前保留。当天合入的 PR 和跨组阻塞由 G0 汇总到联调记录。

## 7. G0 冻结与验收节点

| 日期 | 主程应确认 |
| --- | --- |
| 12 月 12 日 · D2 | 默认分支和保护规则已确认，项目可启动。路由表、组件清单、seed 样例和可调用 mock 随契约合入 `main` |
| 12 月 15 日 · D5 | 三组分别从首页走到各自结果页，无阻断报错。断点有负责人和修复安排 |
| 12 月 20 日 · D10 | 功能冻结，真 seed 已联调。样例 PPTX 可产出重点，演示包可导入导出，模型失败可退回规则结果 |
| 12 月 23 日 · D13 | 按演示脚本连续走通三遍，验证 Chrome、Safari 和断网流程 |
| 12 月 24 日 · D14 | 静态链接、演示数据包、录屏、一页说明和反馈表齐备 |

D2 评审优先确认四处交接点：G1 与 G2 的 seed 字段、G2 与 G3 的错题计数、G2 与 G5 的资料来源字段及进度阶段、G2 与 G6 的演示包字段和版本兼容。冻结后若现有字段确实需要调整，先安排兼容窗口，更新文档和 mock 后由受影响组一起确认切换。
