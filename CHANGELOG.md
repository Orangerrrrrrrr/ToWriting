# 更新日志（Changelog）

本文件记录 ToWriting 的主要版本变更，格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)。

## [1.1.0] - 2026-12-31

### 开源首发（MIT License）

- **单向确定性编译引擎（`@towriting/core`）**：零运行时依赖，将 Markdown + 语义标注 JSON 确定性编译为纯 `<section>` + 全内联 `style` + `<span leaf="">` 微信兼容 HTML。
- **语病硬隔离与非破坏式标点修复**：`grammar` 永不进入最终排版输出；标点校验保护小数、比例、时间、版本号、URL 与代码，仅提供显式一键修复。
- **双通道 AI 协作**：内置 OpenAI 兼容 / Gemini / Anthropic 多协议网关，并通过 `@towriting/mcp` 暴露 7 个支持在线 SSE / 离线直写双模式的 stdio MCP 工具。
- **6 套原创默认 JSON 主题**：`kepu-plain`、`yetan-ink`、`duihua-qa`、`qingdan-list`、`shuying-note`、`baokan-mono`，支持三档排版密度、单句样式覆盖与旧主题平滑回退（`kepu-plain`）。
- **创作与素材工具链**：CodeMirror 6 编辑内核、78+ 通用视觉素材、Canvas 海报/艺术字/印章工坊（10 款本地字体）、外部 HTML 清洗器与零 JS 互动图集（`swipe` / `carousel` / `expand`）。
- **本地安全加固**：
  - 服务端仅监听 `127.0.0.1`，CORS 收敛至本机同源及 Vite 开发端口；
  - `POST /api/config/test` 仅在目标 `baseUrl` 与已存渠道同源时复用已保存的 API Key；
  - 未清洗外部 HTML 预览隔离至 `<iframe sandbox="">`；
  - 上传限制图片扩展名白名单，静态 SVG 返回 `Content-Security-Policy: sandbox`，静态文件校验补齐 `path.sep`。
- **工程配套**：补齐 `LICENSE`（MIT）、`README.md`、`THIRD_PARTY_NOTICES.md`、`ARCHITECTURE.md`、GitHub Actions CI 及社区 Issue / PR 模板。
