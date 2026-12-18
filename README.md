# 学科复习手册 · G0 联调骨架

原生 ES Modules + Vite。使用 Node.js 22.12+（22.x）或 24+。首次运行 `npm ci`，然后 `npm run dev`。运行 `npm test` 验证契约，`npm run build` 生成 `dist/`，`npm run preview` 可在本机断开互联网后预览静态产物。

## 联调入口

- [路由、页面与状态管理](docs/ARCHITECTURE_ROUTER_STORE.md)
- [数据实体与公开接口](docs/DATA_CONTRACT.md)
- [固定组分支、PR 与保护规则](docs/GIT_WORKFLOW.md)

当前为 mock 数据层。诊断记录、学习计划及打卡状态临时通过数据层写入本地缓存，其他业务数据仍使用内存，刷新后恢复对应 seed。G2 接入 IndexedDB 时统一迁移。需保留现场时在设置页导出 JSON，刷新后导入。轻量偏好使用本机 localStorage。模型连接测试和增强接口提供显式 mock 反馈及本地规则结果。

题库使用数学联调样例，主学科仍由 G0 在 D2 决定。G1 可按 `content/questions.template.csv` 准备正式内容。G2 后续在 `src/lib/` 内接入 IndexedDB，页面统一从 `src/lib/index.js` 导入。项目根目录的较早草案留作参考，接口和分支以 `docs/` 三份约定为准。
