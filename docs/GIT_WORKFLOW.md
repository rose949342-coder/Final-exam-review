# GitHub 协作与分支规范（20 人 / 7 组）

> 适用范围：学科复习产品首期 Demo（2026.12.10 – 12.24）全员 GitHub 协作。  
> 核心目标：20 人并行不踩踏、每天至少合并一次、`main` 随时可构建可演示。

---

## 一、分支模型

### 1. 主干分支：`main`
- **定位**：唯一受保护的稳定分支，任何时刻必须保证 `npm install && npm run build` 通过、无白屏、无控制台报错。
- **保护规则（G0 主程在 GitHub Settings → Branches 配置）**：
  - 禁止直接 `git push origin main`（包括主程自己也建议走 PR）。
  - 必须通过 Pull Request 合并。
  - **审批人数要求**：至少 **2 人审批**（`G0 技术主程` + `该组组长`）。
  - 禁止 Force Push、禁止删除 `main`。
  - 合入 `main` 前，GitHub Actions 的 `npm test` 和 `npm run build` 两项检查必须全部通过。每次向 PR 推送新提交都会重新检查。

### 2. 各组 Feature 分支（固定 7 条）
按分工计划“每组一条 feature 分支，每天至少合并一次”：

| 组别 | 固定分支名 | 负责模块 | 组内合并人 |
|---|---|---|---|
| G0 | `feat/g0-infra` | 仓库骨架、路由、状态管理、契约文档、公共基座 | G0 主程 |
| G1 | `feat/g1-content` | `content/` 教研原始数据、seed 内容包、演示脚本 | G1 组长 |
| G2 | `feat/g2-data-core` | `src/lib/` 数据层、Dexie、规则引擎、解析器、演示包 | G2 组长 |
| G3 | `feat/g3-practice` | `src/pages/home.js`、`practice.js`、`wrongBook.js`（链路 A） | G3 组长 |
| G4 | `feat/g4-plan` | `src/pages/diagnostic.js`、`report.js`、`plan.js`（链路 B） | G4 组长 |
| G5 | `feat/g5-upload` | `src/pages/upload.js`（链路 C） | G5 组长 |
| G6 | `feat/g6-ui-qa` | `src/styles/`、`src/components/`、`tests/`、部署脚本 | G6 组长 |

> **组内多人同时改同一组代码怎么办？**  
> 组员可从本组分支切出个人短分支（命名：`wip/g3-姓名-功能`，例如 `wip/g3-zhangsan-answersheet`），自测通过后提 PR 或合入本组的 `feat/g3-practice`，再由组长每天统一向 `main` 提 PR。个人短分支合并后立即删除。

---

## 二、目录所有权矩阵（避免文件冲突铁律）

20 人并行最容易在公共文件产生合并冲突。严格按目录划分写入权限：

| 目录 / 文件 | 唯一修改权限组 | 说明 |
|---|---|---|
| `index.html`、`vite.config.js`、`package.json` | **G0** | 如需新增依赖，在群里 @G0 主程统一安装并合入 `main` |
| `docs/` | **G0**（G1/G2 协同补充内容规范） | 契约文档 D2 冻结后只增不改 |
| `src/core/`（`router.js`、`store.js`、`dom.js`） | **G0** | 其他组只引用不修改；需新增路由先找 G0 登记 |
| `src/lib/`（`index.js`、`db.js`、各 `*Api.js`） | **G2**（D0-D2 由 G0 协同出草案） | 页面层禁止绕过 `src/lib/index.js` 直接读写 IndexedDB |
| `src/styles/`、`src/components/` | **G6**（样式与公共组件） | 各前端组若需新公共组件，先在群里对齐 G6 统一抽离 |
| `src/pages/home.js`、`practice.js`、`wrongBook.js` | **G3** | 链路 A 专属 |
| `src/pages/diagnostic.js`、`report.js`、`plan.js` | **G4** | 链路 B 专属 |
| `src/pages/upload.js` | **G5** | 链路 C 专属 |
| `src/pages/settings.js` | **G0 + G2 + G6** | 模型 Key 设置、演示包导入/导出/重置 |
| `content/`（教研 CSV/JSON 源文件） | **G1** | 按 G2 提供的字段模板提交，由 G2 脚本或工具合入 `seed.json` |
| `tests/` | **G6 + G2 + G0** | 联调与回归测试用例 |

**跨目录修改原则**：任何组不得在未通知的情况下修改其他组负责目录的文件；若确实需要，先在群里拉对应组长和 G0 对齐。

---

## 三、每日协作与合并节奏

1. **每天拉取最新 `main`**：开工前先同步 `main` 到本组分支，减少积压冲突：
   ```bash
   git checkout main
   git pull origin main
   git checkout feat/g3-practice
   git merge main
   ```
2. **每天至少一次向 `main` 提 PR**：
   - 建议截止时间：每天 **20:30 前** 发起 PR，**21:00 站会后** 由 `G0 主程 + 对应组长` 集中 Review 并合入 `main`。
   - 哪怕当天只完成了骨架或部分页面，只要保证“可构建、不阻塞主流程、控制台不报错”，也要小步合并。
3. **卡点升级机制**：
   - 本地环境/Git 冲突/接口不对齐超过 **4 小时** 未解决，直接 @G0 主程处理，不要等到晚上站会。

---

## 四、Commit Message 规范

统一采用简洁前缀格式：`[组别] 动作: 简短描述` 或 Conventional Commits：

- `feat(g3): 实现自由练习答题卡与逐题切换`
- `fix(g2): 修复错题连续答对2次未标记已掌握的问题`
- `docs(g0): 冻结 D2 数据契约与路由清单`
- `style(g6): 补充移动端 375px 宽度适配样式`
- `chore(g1): 导入主学科 150 道题库 JSON`

---

## 五、关键里程碑与 Git 操作要求

| 节点 | 日期 | Git 动作要求 |
|---|---|---|
| **M0** | D0 (12/10) | G0 建仓、开启 `main` 保护、创建 7 条组分支并推送；全员完成 `git clone` 并本地跑通 `npm run dev` |
| **M1** | D2 (12/12) | 契约文档、路由表、组件清单、`src/lib` mock 层全部合并进 `main`，打 tag `v0.1-contract-freeze` |
| **M2** | D5 (12/15) | 三条链路假数据贯通合并进 `main`，记录断点 Issue，打 tag `v0.2-m2-integration` |
| **M3** | D10 (12/20) | 功能冻结后合并进 `main`，打 tag `v0.3-feature-freeze`；D10 后只允许 `fix:` 类提交，禁止 `feat:` |
| **M4/M5** | D13–D14 | 彩排通过后合入最终演示包与说明，打发布 tag `v1.0-demo` 并部署静态站点 |

---

## 六、新成员 5 分钟上手指令清单

```bash
# 1. 克隆仓库（每组组长需确保所有组员能走通这一步）
git clone <REPO_URL>
cd <REPO_DIR>

# 2. 安装依赖并验证本地启动
npm install
npm run dev

# 3. 切换到自己组的分支（以 G3 为例）
git checkout -b feat/g3-practice origin/feat/g3-practice

# 4. 日常开发后提交并推送
git add .
git commit -m "feat(g3): 完成知识点筛选条"
git pull origin main --no-rebase   # 先同步当天 main 最新代码，本地解冲突
git push origin feat/g3-practice

# 5. 去 GitHub 网页端发起 PR：feat/g3-practice -> main
# 按 PR 模板勾选完成定义（DoD），@本组组长 和 @G0主程 Review
```
