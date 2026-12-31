# ToWriting 架构与工程规范

ToWriting 是一个 4 包 TypeScript monorepo（Node `>=20.0.0`，MIT License）：

- `@towriting/core`（零运行时依赖）：锚点消歧、确定性微信 HTML 编译、14 项合规校验、标点建议、外部 HTML 清洗、数据驱动 JSON 主题 Schema、本地启发式增强、截图蒸馏解析、`ImageUploadProvider` 抽象、`FileStorage` 存储层。
- `@towriting/server`：本地 HTTP API（默认 `127.0.0.1:3821`，顺延探测 20 个端口）、SSE 实时热刷新、多协议 AI 网关（OpenAI 兼容 / Gemini / Anthropic）、`.md/.txt/.docx` 导入、静态资源与生产 SPA 托管。
- `@towriting/mcp`：基于 `StdioServerTransport` 暴露 7 个 MCP 工具，在线走 HTTP + SSE，离线直写本地 `data/` 目录。
- `@towriting/web`：React 19 + CodeMirror 6 三栏写作校样工作台（Eucalyptus-Sage Editorial Studio 视觉气质，画纸白 `#F9F8F4`、桉树森绿 `#2D6E56`）。

## 核心工程原则

1. **单向确定性编译**：AI（API Key 或 MCP）只输出语义标注 JSON（`quote + contextBefore/After`），由 `@towriting/core` 确定性编译纯 `<section>` + 全内联 `style` + `<span leaf="">` HTML。
2. **CodeMirror 6 编辑内核**：原生支持中文 IME 组词、撤销栈、重叠装饰器与悬浮 Widget 批注卡，不使用手搓 `contenteditable`。
3. **块级 / 行内编译冲突规则**：
   - `grammar`（语病）双层硬隔离，永不进入编译输出，仅在编辑区/诊断面板提示，点「采纳」才修改原文；
   - 局部金句/冲突句（覆盖段落 `< 85%`）原地切分为「前文普通段 → 原位块级卡片 → 后文普通段」，不重复渲染；
   - 块级卡片内部允许嵌套行内 `keyword` 下划线；
   - 重叠行内标注切分为无重叠原子区间，扁平合并内联样式。
4. **标点底线**：绝不静默篡改原文（保护小数点、比例、时间、版本号、URL、代码与英文缩略词），校验器生成精准修复建议，提供显式「一键修复中文标点」按钮。
5. **数据驱动 JSON 主题（`schemaVersion: 2`）**：默认提供 6 套原创可编辑 JSON 主题（落盘于 `data/themes/`：`kepu-plain`、`yetan-ink`、`duihua-qa`、`qingdan-list`、`shuying-note`、`baokan-mono`）；引用不存在或已移除的旧 `themeId` 时平滑回退至 `kepu-plain`。
6. **MCP 双模式运行**：`packages/server` 启动时写入 `data/.runtime.json`；`packages/mcp` 动态探测健康接口在线走 HTTP + SSE，离线直接复用 `@towriting/core/storage`。
7. **外部 HTML 清洗与安全边界**：
   - 服务端仅监听 `127.0.0.1`，CORS 收敛至本机同源及 Vite 本地开发端口；
   - `/api/config/test` 仅在目标 `baseUrl` 与已存渠道同源时复用已保存的 `apiKey`；
   - 上传文件限制图片扩展名白名单，静态 SVG 返回 `Content-Security-Policy: sandbox`；
   - 未清洗 HTML 预览置于 `<iframe sandbox="">` 沙箱中。
8. **轻量化图床预留**：`packages/core/src/image-uploader.ts` 定义统一 `ImageUploadProvider` 抽象，默认本地磁盘存储配合图片交接抽屉（SVG → 2x PNG 复制），后续可接入 R2 / OSS / SM.MS 等图床。

## 常用命令

- 构建全部子包：`npm run build`
- 运行核心单测：`npm test`
- 启动本地服务：`npm start`
- 开发模式：`npm run dev:server` 与 `npm run dev:web`
- 独立启动 MCP Server：`npm run mcp`
- Windows 一键启动：双击 `launch-app.vbs`
- Windows 便携版打包：`powershell -ExecutionPolicy Bypass -File .\scripts\pack-portable.ps1`
