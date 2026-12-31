# 参与贡献（Contributing）

欢迎提交 Issue 或 Pull Request 一起打磨 ToWriting！

## 本地开发环境

前置要求：**Node.js >= 20.0.0**。

```bash
git clone https://github.com/Orangerrrrrrrr/ToWriting.git
cd ToWriting
npm install
npm run build
npm test
```

前后端联调：

```bash
npm run dev:server   # 终端 1：启动本地 API（默认 127.0.0.1:3821）
npm run dev:web      # 终端 2：启动 Vite 前端（默认 5173）
```

## 目录分工

- `packages/core`：零运行时依赖的核心引擎（编译、校验、锚点、清洗、主题 Schema、存储层）与单元测试。
- `packages/server`：本地 HTTP API、SSE、多协议 AI 网关、`.md/.txt/.docx` 导入。
- `packages/mcp`：7 工具 stdio MCP Server（在线 SSE / 离线直写）。
- `packages/web`：React 19 + CodeMirror 6 前端工作台。

## 提交规范

- 提交前请确保 `npm run build` 与 `npm test` 全部通过；
- **切勿提交** `data/articles/`、`data/config.local.json`、`.env*`、`.cache/` 或任何个人草稿与密钥；
- 若涉及第三方素材、字体或代码引用，请同步更新 `THIRD_PARTY_NOTICES.md` 并确认开源协议兼容（本仓库为 **MIT License**）；
- 修改排版编译规则时，请保留「语病硬隔离」与「不静默篡改原文标点」两条底线，并补充对应单测。
