# 项目骨架、Hash 路由与状态管理设计文档（G0 技术底座）

> 本文件由 **G0 技术主程** 维护，作为全团队工程结构、路由跳转与状态通信的统一约定。

---

## 一、技术栈与工程原则

- **运行形态**：纯静态前端 SPA（构建产物仅为 HTML / JS / CSS，可部署到 GitHub Pages / Vercel / 内网静态托管，支持完全断网运行）。
- **语言与工具**：原生 JavaScript（ES Modules）+ 原生 CSS + `Vite`（仅作本地开发热更新与依赖打包，确保 `pdfjs-dist` / `dexie` 等库打包进产物，离线可用）。
- **明确不引入**：React、Vue、TypeScript、Redux、Tailwind 等重型框架或额外编译复杂度。
- **公共 UI 组件写法**：写成返回 HTML 字符串的纯函数（例如 `renderNavbar(state)`、`renderEmptyState(msg)`），统一通过 `escapeHtml()` 防 XSS，事件使用外层容器委托（`delegate`）。

---

## 二、推荐项目目录结构

```text
review-antigravity-demo/
├── index.html                    # 单页入口（挂载 #app）
├── package.json                  # scripts: dev / build / preview / test
├── vite.config.js                # base: './'，兼容子路径静态托管
├── .gitignore
├── .github/
│   └── pull_request_template.md  # PR 合并自检清单（对应 DoD 五条）
├── docs/
│   ├── GIT_WORKFLOW.md           # GitHub 分支与协作规范
│   ├── ARCHITECTURE_ROUTER_STORE.md  # 骨架、路由与状态管理设计（本文）
│   └── DATA_CONTRACT.md          # 数据契约与 src/lib 接口草案
├── content/                      # [G1] 教研原始 CSV/JSON 与样例资料
├── public/                       # 静态资源、样例资料下载文件（如需）
├── src/
│   ├── main.js                   # [G0] 启动入口：初始化 store、数据层、路由挂载
│   ├── core/                     # [G0] 基础设施（禁止业务组擅改）
│   │   ├── router.js             # Hash 路由器
│   │   ├── store.js              # 状态管理 + localStorage 持久化
│   │   └── dom.js                # escapeHtml / qs / renderHtml / delegate
│   ├── styles/                   # [G0+G6] 全局 Token 与基础样式
│   │   ├── tokens.css            # 颜色、圆角、字号变量
│   │   └── base.css              # 布局、卡片、按钮、响应式（375px 不塌）
│   ├── components/               # [G6] 通用 HTML 字符串组件
│   │   ├── navbar.js             # 顶栏导航 + 离线/演示状态标识
│   │   ├── states.js             # 空态 / 加载态 / 错误态 / Toast
│   │   └── radarChart.js         # 手写 SVG 五维掌握度雷达图
│   ├── lib/                      # [G2] 唯一数据层与核心逻辑（页面只能调这里）
│   │   ├── index.js              # 统一出口（barrel）
│   │   ├── db.js                 # Dexie.js IndexedDB 表结构定义
│   │   ├── seed.json             # 随包内置种子数据
│   │   ├── subjectApi.js         # 学科与知识点树
│   │   ├── practiceApi.js        # 题目查询、判分、错题本（链路 A）
│   │   ├── diagnosticApi.js      # 诊断测评、画像、计划生成与打卡（链路 B）
│   │   ├── materialApi.js        # 本地文档解析与重点规则提取（链路 C）
│   │   ├── llmApi.js             # OpenAI-compatible 浏览器直连与规则兜底
│   │   └── demoPackageApi.js     # 演示包 JSON 导出 / 导入 / 重置 / URL 压缩
│   └── pages/                    # 各前端组页面视图
│       ├── home.js               # [G3] 首页（学科卡片 + 三条链路入口）
│       ├── practice.js           # [G3] 自由练习页（逐题/答题卡切换+即时解析）
│       ├── wrongBook.js          # [G3] 错题本与错题重练页
│       ├── diagnostic.js         # [G4] 诊断测评作答页
│       ├── report.js             # [G4] 掌握度画像报告 + 目标表单页
│       ├── plan.js               # [G4] 周学习计划日历与打卡页
│       ├── upload.js             # [G5] 资料拖拽上传、解析进度与重点清单页
│       └── settings.js           # [G0/G2/G6] 模型 Key 设置与演示包管理页
└── tests/                        # [G6+G2+G0] 单元测试与核心链路验证
```

---

## 三、Hash 路由设计规范（`src/core/router.js`）

为什么用 Hash 路由（`#/path`）：静态托管（如 GitHub Pages、本地双击或任意子目录部署）无需服务端配置 `try_files` 重写，刷新页面永远不会 404。

### 1. 标准路由表（D2 M1 冻结清单）

| 路径 | 所属组 | 页面模块 | 支持参数 / Query | 说明 |
|---|---|---|---|---|
| `#/` | G3 | `home.js` | — | 首页：选学科、30 秒进入第一题、三条链路总入口 |
| `#/practice` | G3 | `practice.js` | `?topicId=&type=&year=&mode=` | 链路 A：自由练习与错题重练 |
| `#/practice/:topicId` | G3 | `practice.js` | `:topicId`, `?mode=wrong` | 从链路 C“考察重点”一键跳入指定知识点练习 |
| `#/wrong-book` | G3 | `wrongBook.js` | `?topicId=` | 链路 A：错题本管理与一键重练入口 |
| `#/diagnostic` | G4 | `diagnostic.js` | `?paperId=` | 链路 B：20 题诊断卷作答与交卷 |
| `#/report` | G4 | `report.js` | — | 查看最近一次诊断报告 |
| `#/report/:attemptId` | G4 | `report.js` | `:attemptId` | 链路 B：掌握度五维雷达图 + 目标参数填写表单 |
| `#/plan` | G4 | `plan.js` | — | 链路 B：按周排布的学习计划与任务打卡 |
| `#/upload` | G5 | `upload.js` | `?materialId=` | 链路 C：拖拽上传资料 / 粘贴文本 → 重点清单与出处页码 |
| `#/settings` | G0/G2/G6 | `settings.js` | — | 模型 Key 设置、连接测试、演示包导入导出、一键重置 |
| `*` | G0 | fallback | — | 未匹配路由自动提示并引导回首页 `#/` |

### 2. 路由 API 接口约定

```js
// 创建并启动路由
const router = createRouter(routes, {
  onChange(match) {
    // match = { route, path, params, query }
  }
});
router.start();

// 代码内跳转（例如链路 C 重点清单点击跳转到知识点练习）
router.navigate('/practice/top_2', { from: 'upload' });
// 结果 hash: #/practice/top_2?from=upload

// 获取当前匹配信息
const current = router.getCurrent();
```

---

## 四、状态管理设计规范（`src/core/store.js`）

采用“**单一状态对象 + 订阅通知 + `localStorage` 轻设置持久化**”模式，与 IndexedDB 业务数据严格分层：

| 存储位置 | 存放内容 | 访问入口 |
|---|---|---|
| **Store（内存 + `localStorage`）** | 当前激活学科 ID、当前路由态、全局 Loading/Toast/断网状态、用户填写的模型设置（`llmConfig`）、每日调用计数（`llmUsage`） | `store.getState()` / `store.setState()` / `store.subscribe()` |
| **IndexedDB（via `Dexie.js`）** | 学科、知识点树、150 道题目、做题记录、错题本、诊断卷与得分记录、周学习计划、上传资料解析结果、模型结果缓存 | **必须通过 `src/lib/*` 导出函数读写** |

### 1. 全局 State 结构草案

```js
{
  initialized: false,        // 数据层 seed 是否灌入完成
  loading: false,            // 全局加载态
  error: null,               // 全局错误消息
  activeSubjectId: 'subj_primary',
  route: {
    path: '/',
    params: {},
    query: {}
  },
  llmConfig: {
    enabled: false,          // 总开关，默认关闭（约定第 6 条）
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',              // 仅存本地 localStorage，永不写入代码仓或演示包
    model: 'gpt-4o-mini',
    dailyLimit: 20,          // 每日调用次数上限（约定第 3 条）
    maxChars: 6000           // 单次发送字符上限（约定第 3 条）
  },
  llmUsage: {
    date: '2026-12-10',
    count: 0
  },
  ui: {
    toast: null,             // { id, type, message }
    offline: false           // navigator.onLine 监听同步
  }
}
```

### 2. Store 核心方法

- `store.getState()`：获取当前只读快照。
- `store.setState(patchOrFn)`：浅合并顶层字段并触发订阅者；对 `activeSubjectId`、`llmConfig`、`llmUsage` 自动持久化到 `localStorage`。
- `store.subscribe(listener, selector?)`：支持传入 `selector`（如 `s => s.ui.toast`），仅在选中切片变化时触发回调；返回 `unsubscribe()` 以便页面切换时清理订阅，防止内存泄漏。
- `store.showToast(message, type)` / `store.clearToast()`：统一操作反馈。
- `store.resetSettings()`：清空本地设置（用于设置页重置）。

---

## 五、页面开发规范（所有前端组必读）

1. **页面生命周期约定**：每个页面模块导出统一的渲染/挂载函数（如 `export async function mountPracticePage(container, ctx)`），返回可选的 `cleanup()` 函数用于在路由切换时注销事件与 Store 订阅。
2. **安全渲染**：任何用户输入、题目题干/解析、文件名、模型返回文本拼入 HTML 字符串前，**必须经过 `escapeHtml()`**。
3. **三态完备**：每个依赖异步数据的页面必须使用公共态组件处理 `Loading`、`Empty`（无题目/无错题/未上传资料）、`Error`（文件格式不支持/解析为空），不许出现白屏或卡在加载中。
4. **移动端底线**：页面容器内禁止出现固定超宽像素表格或撑破 375px 视口的元素（参考 `base.css` 的 `@media (max-width: 768px)` 单列降级）。
