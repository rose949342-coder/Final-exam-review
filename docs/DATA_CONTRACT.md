# 数据契约与 `src/lib` 统一接口草案（D2 M1 冻结版）

> **核心铁律**：
> 1. 所有业务页面（`src/pages/*`）**只能调用 `src/lib/index.js` 导出的异步函数**，严禁直接操作 `window.indexedDB` 或 `Dexie` 实例。
> 2. **D2（12/12）M1 冻结后，字段名与函数签名只增不改**。
> 3. D1–D5 期间由 mock 数据层实现下列签名；D6–D8 由 G2 平滑切换到底层 `Dexie.js` + 真实 `seed.json`，页面零改动。

---

## 一、核心数据实体 Schema（含 `seed.json` 结构）

### 1. `Subject`（学科）
```json
{
  "id": "subj_primary",
  "name": "主学科名称（D2 确定）",
  "shortName": "主学科",
  "description": "首期深做学科简介",
  "isPrimary": true,
  "status": "active",          // "active" | "coming_soon"（第二学科仅门面占位）
  "questionCount": 150
}
```

### 2. `Topic`（知识点树节点，兼五维雷达图维度）
```json
{
  "id": "top_1",
  "subjectId": "subj_primary",
  "parentId": null,            // 一级知识点为 null；二级填父节点 id
  "name": "核心概念与基础定义",
  "weight": 0.25,              // 权重之和建议为 1，用于重点分析与画像加权
  "order": 1,
  "keywords": ["定义", "性质", "定理"] // 供链路 C 规则引擎匹配考察重点
}
```
> **雷达图约定**：首期取 `parentId === null` 的前 5 个一级知识点作为五维能力雷达图坐标轴，请 G1 在 D3 提交知识点树 v1 时确保一级节点控制在 **5 个**（二级节点自由扩展）。

### 3. `Question`（题目，沿用 `exameow` 多题型结构）
```json
{
  "id": "q_001",
  "subjectId": "subj_primary",
  "topicId": "top_1",
  "type": "single_choice",     // "single_choice" | "multi_choice" | "judge" | "fill_blank" | "short_answer"
  "difficulty": 2,             // 1（基础）| 2（中等）| 3（提高）
  "year": "2025",              // 年份标签，支持按年份/题型/考点三级筛选
  "stem": "题干文本",
  "options": [                 // 单选/多选/判断必填；填空/简答为空数组 []
    { "key": "A", "text": "选项 A 内容" },
    { "key": "B", "text": "选项 B 内容" }
  ],
  "answer": "B",               // 多选为数组 ["A", "C"]；判断为 "T" 或 "F"；其余为字符串
  "explanation": "详细解析文本",
  "sourceRef": "第 2 章 / 2025 真题第 3 题"
}
```
> **给 G1 教研组的导入说明**：不收 Word 自由排版。G1 按 G2 提供的 CSV/JSON 模板（字段同上）交付 150 题 + 2 套诊断卷（每套 20 题的 `questionIds` 列表）。

### 4. `PracticeRecord` & `WrongBookItem`（练习记录与错题本）
```json
// PracticeRecord
{
  "id": "rec_1",
  "questionId": "q_001",
  "subjectId": "subj_primary",
  "topicId": "top_1",
  "sessionId": "sess_1733800000",
  "mode": "practice",          // "practice" | "wrong_retry"
  "userAnswer": "A",
  "isCorrect": false,
  "createdAt": "2026-12-10T12:00:00.000Z"
}

// WrongBookItem（主健 questionId）
{
  "questionId": "q_001",
  "subjectId": "subj_primary",
  "topicId": "top_1",
  "wrongCount": 1,
  "consecutiveCorrect": 0,     // 重练连续答对 >= 2 次自动标为 mastered
  "status": "active",          // "active" | "mastered"
  "lastUserAnswer": "A",
  "updatedAt": "2026-12-10T12:00:00.000Z"
}
```

### 5. `DiagnosticPaper` & `DiagnosticAttempt`（诊断卷与测评画像）
```json
// DiagnosticPaper
{
  "id": "diag_paper_1",
  "subjectId": "subj_primary",
  "title": "学科诊断测评卷 A（20 题）",
  "durationMinutes": 25,
  "questionIds": ["q_001", "...共20题"]
}

// DiagnosticAttempt
{
  "id": "attempt_1733800000",
  "paperId": "diag_paper_1",
  "subjectId": "subj_primary",
  "score": 75,                 // 百分制得分 0-100
  "correctCount": 15,
  "totalCount": 20,
  "durationSec": 640,
  "topicMastery": [            // 对应五维雷达图数据
    { "topicId": "top_1", "topicName": "核心概念", "total": 4, "correct": 3, "score": 75, "level": "medium" }
  ],
  "details": [
    { "questionId": "q_001", "topicId": "top_1", "userAnswer": "B", "correctAnswer": "B", "isCorrect": true }
  ],
  "createdAt": "2026-12-10T12:15:00.000Z"
}
```
> 掌握度等级阈值：`score >= 80` 为 `"strong"`，`60 <= score < 80` 为 `"medium"`，`< 60` 为 `"weak"`。

### 6. `StudyPlan`（学习计划与打卡）
```json
{
  "id": "plan_1733800000",
  "subjectId": "subj_primary",
  "attemptId": "attempt_1733800000",
  "targetScore": 85,
  "examDate": "2027-01-10",
  "weeklyHours": 8,
  "currentLevel": "medium",    // "weak" | "medium" | "strong"
  "templateId": "tpl_balanced",
  "weeks": [
    {
      "weekNumber": 1,
      "focusTopicName": "计算推导与公式应用",
      "tasks": [
        { "id": "w1_t1", "title": "重点突破：...", "topicId": "top_2", "completed": false }
      ]
    }
  ],
  "createdAt": "2026-12-10T12:20:00.000Z",
  "updatedAt": "2026-12-10T12:20:00.000Z"
}
```

### 7. `Material` & `FocusItem`（上传资料与考察重点）
```json
{
  "id": "mat_1733800000",
  "subjectId": "subj_primary",
  "title": "第1-3章复习课件.pptx",
  "format": "pptx",            // "pdf" | "docx" | "pptx" | "csv" | "txt"
  "pageCount": 24,
  "charCount": 4820,
  "uploadedAt": "2026-12-10T12:30:00.000Z",
  "focusItems": [
    {
      "id": "foc_1",
      "keyword": "计算推导与公式应用",
      "hitCount": 6,
      "score": 86,             // 重点度 0-100
      "matchedTopicId": "top_2",
      "matchedTopicName": "计算推导与公式应用",
      "sourcePages": [11, 14, 15],
      "snippet": "匹配上下文或规则摘要（用于页面展示与跳转定位）"
    }
  ]
}
```

---

## 二、`src/lib/index.js` 对外函数接口清单

### 1. 基础与学科（供所有页面）
| 函数名 | 入参 | 返回值（Promise） | 说明 |
|---|---|---|---|
| `initDataLayer()` | 无 | `{ ready, subjectCount, questionCount }` | 应用启动时调用，若 IndexedDB 为空则自动灌入 `seed.json` |
| `listSubjects()` | 无 | `Subject[]` | 首页展示主学科与第二学科占位卡 |
| `getTopicTree(subjectId)` | `string` | `Topic[]` | 获取有序知识点列表 |

### 2. 链路 A：练习与错题本（供 G3）
| 函数名 | 入参 | 返回值（Promise） | 说明 |
|---|---|---|---|
| `listQuestions(filters)` | `{ subjectId?, topicId?, type?, year?, difficulty?, limit? }` | `Question[]` | 支持首页直接开练（30 秒内答第一题）及三级筛选 |
| `submitAnswer(payload)` | `{ questionId, userAnswer, mode?, sessionId? }` | `{ questionId, isCorrect, correctAnswer, explanation, addedToWrongBook, wrongBookEntry }` | 即时判分并自动维护错题本 |
| `listWrongQuestions(filters)` | `{ subjectId?, topicId?, onlyActive? }` | `Array<WrongBookItem & { question }>` | 默认仅返回 `status === 'active'` 的待重练错题 |
| `getWrongBookStats(subjectId?)` | `string?` | `{ total, activeCount, masteredCount }` | 首页/错题本顶部统计 |

### 3. 链路 B：诊断与计划（供 G4）
| 函数名 | 入参 | 返回值（Promise） | 说明 |
|---|---|---|---|
| `listDiagnosticPapers(subjectId?)` | `string?` | `DiagnosticPaper[]` | 列出可用诊断卷 |
| `getDiagnosticPaper(paperId)` | `string` | `DiagnosticPaper & { questions: Question[] }` | 拉取完整试卷及有序题目 |
| `submitDiagnosticPaper(payload)` | `{ paperId, answers: Record<qid, ans>, durationSec? }` | `DiagnosticAttempt` | 交卷即时计算总分与五维掌握度 |
| `getDiagnosticAttempt(attemptId?)` | `string?` | `DiagnosticAttempt \| null` | 不传或传 `'latest'` 返回最近一次 |
| `generateStudyPlan(input)` | `{ attemptId?, subjectId, targetScore, examDate, weeklyHours, currentLevel?, templateId? }` | `StudyPlan` | 按模板 + 规则生成周任务表（断网可用） |
| `getActiveStudyPlan(subjectId?)` | `string?` | `StudyPlan \| null` | 获取当前生效的学习计划 |
| `togglePlanTask(payload)` | `{ planId, weekNumber, taskId, completed }` | `StudyPlan` | 勾选/取消周任务打卡 |

### 4. 链路 C：资料解析与考察重点（供 G5）
| 函数名 | 入参 | 返回值（Promise） | 说明 |
|---|---|---|---|
| `parseAndAnalyzeMaterial(input)` | `{ file?: File, rawText?: string, title?, subjectId? }` | `Material` | 自动分发 PDF/DOCX/PPTX/CSV/纯文本，返回含来源页码的 `focusItems` |
| `listMaterials(subjectId?)` | `string?` | `Material[]` | 含内置 3 份样例资料及用户本地上传记录 |
| `getMaterialFocus(materialId)` | `string` | `Material \| null` | 查看某份资料的重点清单并跳 `#/practice/:matchedTopicId` |

> **解析异常约定**：传入不支持的后缀（如 `.jpg`/`.zip`）或扫描件无文字时，函数明确 `throw new Error(友好中文提示)`，G5 捕获后展示错误态并引导至“手动粘贴文本入口”。

### 5. 大模型可选增强与规则兜底（供 G4 / G5 / G0）
| 函数名 | 入参 | 返回值（Promise） | 说明 |
|---|---|---|---|
| `testLlmConnection(llmConfig)` | `{ baseUrl, apiKey, model }` | `{ ok: boolean, message: string }` | 设置页“测试连接”按钮 |
| `enhanceDiagnosticReport({ attempt, llmConfig, llmUsage })` | 对象 | `{ source: 'llm' \| 'rule_fallback', summary, suggestions, fallbackReason? }` | 报告文字解读；未填 Key/断网/超限/格式错自动退回规则结果 |
| `enhancePlanAdvice({ plan, llmConfig, llmUsage })` | 对象 | `{ source, weeklyTips, fallbackReason? }` | 周计划文字建议 |
| `enhanceMaterialSummary({ material, llmConfig, llmUsage })` | 对象 | `{ source, highlights, fallbackReason? }` | 上传资料重点归纳 |

### 6. 演示包导入导出与重置（供 G0 / G6 设置页）
| 函数名 | 入参 | 返回值 | 说明 |
|---|---|---|---|
| `exportDemoPackage()` | 无 | `Promise<DemoPackageJson>` | 导出全量本地数据（含已生成的模型缓存，**绝不导出用户 API Key**） |
| `importDemoPackage(pkgJson)` | `object` | `Promise<{ importedAt, questionCount, wrongCount }>` | 校验结构后覆盖恢复本地数据，供对外演示统一画面 |
| `resetToSeed()` | 无 | `Promise<{ reset: true }>` | 一键恢复到初始内置 `seed` 状态 |
| `encodeStateToUrl(payload)` / `decodeStateFromUrl(str)` | — | `string` / `object \| null` | 可选增强（LZ-String 压缩分享，D10 未完成可砍） |

---

## 三、D2 契约冻结前需确认事项（G0 + G1 + G2）

1. **主学科定名**：D1 G1 发学科调查表，D2 G0 汇总后定下唯一主学科名称并更新 `Subject`。
2. **一级知识点 5 维划分**：G1 在 D3 提交知识点树 v1 时，保证 5 个一级节点名称清晰，直接映射到雷达图与重点分析关键词。
3. **题库 CSV/JSON 转换模板**：G2 在 D2 前发出 1 份 `content/questions.template.csv` 示例，确保 G1 的 150 题无需人工二次返工。
