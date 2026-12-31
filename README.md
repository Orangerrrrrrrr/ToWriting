<div align="center">
  <img src="assets/ToWriting.png" width="96" alt="ToWriting Logo" />
  <h1>ToWriting</h1>
  <p><strong>公众号智能诊断与确定性合规排版工作台</strong></p>
  <p>API Key + MCP 双通道 · 语病硬隔离 · 纯 <code>&lt;section&gt;</code> 内联编译 · 本地优先</p>
  <p>
    <a href="https://github.com/Orangerrrrrrrr/ToWriting/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/Orangerrrrrrrr/ToWriting/actions/workflows/ci.yml/badge.svg" /></a>
    <a href="LICENSE"><img alt="License: MIT" src="https://img.shields.io/badge/License-MIT-2D6E56.svg" /></a>
    <img alt="Node" src="https://img.shields.io/badge/Node-%3E%3D20.0.0-18181B.svg" />
    <img alt="Platform" src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux-52525B.svg" />
  </p>
</div>

---

## 为什么做 ToWriting？

目前主流的公众号排版助手、Skills 或在线工具，普遍有这几个问题：

- **一是排版过度用力。** 内置的一键模板太花哨，反而给不同偏好的作者添了不少麻烦，真要改模板成本又太高，最后经常拖慢编辑进度。ToWriting 在内置基础模板的同时，把排版力度做成了可自定义调节，作者可以按自己的偏好决定样式的轻重。
- **二是编辑和预览不同步。** 很多采用静态 HTML 预览方案的 Skills 或工作台，改完文字没法实时看到样式变化，左右位置也很难一眼对照上。ToWriting 做了“编辑台高亮标记”与预览联动，方便作者快速定位，也支持在局部区域里直接自定义样式。
- **三是 AI 介入的权重不是过大就是过小。** 主流工具要么全盘交给 AI，作者只能等结果出来再修改；要么 AI 辅助权重太小，作者完全感受不到帮助。ToWriting 想做的是“可控的人机协作”，守住作者的创作主体，把自己定位成一张“写字台”，让作者在 AI 辅助下充分发挥个人风格，避免全自动重写和包办排版。AI 只负责识别并标记关键句、语病和金句供参考，作者也能自己设置样式，只要未点采纳，绝不主动污染稿件。

> 个人认为，一个好的公众号排版从来不是把花样全堆上去，而是帮读者在三秒钟内看懂哪句话值得停下来。一个好的写作工作台，应该像一张趁手的校样桌。ToWriting 会更适合那些排版收放得当、不追求花哨版面的文章作者，在强视觉冲击的宣传效果上可能不如花哨的版面设计，希望各位结合自身风格使用。

技术上，ToWriting 守住一条原则：**AI 只负责判断（输出受控的语义标注 JSON），本地确定性引擎负责编译微信兼容 HTML。** 所有稿件、主题、素材和 API Key 都只保存在你自己的电脑 `data/` 目录里。

### 核心能力

- **三栏编辑与联动预览**：基于 CodeMirror 6（原生中文 IME 与撤销栈），支持划词批注、三档降噪（全部 / 仅语病 / 纯净）与实时右侧预览。
- **可控 AI 协作（支持多模型）**：内置 DeepSeek、硅基流动、通义千问、智谱 GLM、Kimi、豆包、MiniMax、OpenAI、Gemini、Claude、OpenRouter 模板，识别金句 / 冲突句 / 语病 / 关键词；语病**硬隔离**，绝不进入最终排版 HTML，点「采纳」才改原文。
- **双模式 7 工具 MCP**：无需额外填 Key，可挂载到 Antigravity、Claude Desktop、Cursor、Codex、WorkBuddy、Cherry Studio 等客户端；在线时通过 SSE 实时刷新界面，离线时直写本地磁盘。
- **6 套原创 JSON 主题 + 主题微调**：内置 `kepu-plain`（科普 · 素笺）、`yetan-ink`（夜谈 · 微墨）、`duihua-qa`（问答 · 对谈）、`qingdan-list`（清单 · 速读）、`shuying-note`（书影 · 折页）、`baokan-mono`（黑白 · 报刊），支持「素净 / 刊物 / 浓墨」三档密度和单句样式覆盖。
- **标点非破坏式校验**：保护小数、比例、时间、版本号、URL 和代码块，只给出修复建议，点「一键修复」才执行。
- **海报工坊 & 78+ 通用素材 & HTML 清洗器**：内置 Canvas 海报/首尾图/艺术字/印章工坊（10 款本地字体）、SVG 动态改色素材库、外部 HTML 合规清洗（未清洗预览运行在隔离沙箱内）与零 JS 互动图集（`swipe` / `carousel` / `expand`）。

---

## 快速开始

### 方式一：源码运行（Windows / macOS / Linux）

前置要求：**Node.js >= 20.0.0**。

```bash
git clone https://github.com/Orangerrrrrrrr/ToWriting.git
cd ToWriting
npm install
npm run build
npm start
```

打开浏览器访问 `http://127.0.0.1:3821` 即可（端口被占用会自动向后顺延）。

Windows 用户也可以直接双击 `launch-app.vbs` 以无黑框独立桌面窗口启动；或运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\start.ps1
```

开发模式（前后端热联调）：

```bash
# 终端 1：启动后端 API 服务
npm run dev:server

# 终端 2：启动 Vite 前端（默认 5173，已在 CORS 白名单内）
npm run dev:web
```

### 方式二：打包 Windows 免安装便携包

在 Windows 上运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\scripts\pack-portable.ps1
```

脚本会构建项目、编译无黑框启动器 `ToWriting.exe` 并内置 Node 运行时，输出到 `release/`（不会打包你的 `data/articles/`、`data/config.local.json` 与 `.cache/`）。通过 `-OutDir` 可自定义输出目录。

> **关于 Windows SmartScreen / 杀毒提示**：自编译的 `ToWriting.exe` 未购买商业代码签名证书，首次双击或运行安装脚本时可能触发 Windows Defender / 安全软件提醒，核对来源后选择「仍要运行」即可。

---

## 关于「本地图片无法一次粘贴进公众号」

**这是微信公众平台编辑器的硬限制，而非工具故障**：微信后台无法读取你电脑的 `file://` 或 `http://127.0.0.1` 图片地址，对混合富文本 HTML 中的 Base64 图片也极不稳定。

ToWriting 采用务实的默认策略：
- 复制 HTML 到公众号时，本地图片会自动替换为带编号的**槽位占位符**；
- 同时弹出「图片交接抽屉」，支持将 SVG 自动光栅化为高清 **2x 透明 PNG**，逐张一键复制到剪贴板后在公众号对应位置 `Ctrl+V` 上传（GIF 支持下载后手动插入）。
- 如需全自动带图直贴，仓库已在 `@towriting/core/src/image-uploader.ts` 预留 `ImageUploadProvider` 接口，后续可接入自备公网图床（R2 / OSS / SM.MS 等）。

---

## MCP 接入

打开工作台右上角「设置 → MCP 联动」，复制生成的 JSON 加入你的 MCP 客户端配置即可。已暴露 7 个工具：

- `towriting_list_articles`
- `towriting_get_article`
- `towriting_upsert_article`
- `towriting_apply_annotations`
- `towriting_render_wechat_html`
- `towriting_list_materials`
- `towriting_save_illustrations`

---

## 本地安全与隐私说明

- 服务仅监听 `127.0.0.1` 回环地址，且仅允许本机同源及 Vite 本地开发端口跨域请求。
- `/api/config/test` 仅在目标 `baseUrl` 与已存渠道同源时自动复用已保存的 API Key，切换接口域名时要求重新输入 Key。
- 外部未清洗 HTML 预览运行在 `<iframe sandbox="">` 沙箱中；静态 SVG 返回 `Content-Security-Policy: sandbox`；上传文件严格限制图片后缀白名单。
- 所有稿件、主题配置与 API Key 仅保存在本机 `data/` 目录（已被 `.gitignore` 显式忽略）。

---

## 项目结构

```text
ToWriting/
├── packages/
│   ├── core/        # 零依赖核心：确定性编译、14 项微信校验、锚点消歧、主题 Schema、清洗器
│   ├── server/      # 本地 HTTP API（127.0.0.1）、SSE 热刷新、多协议 AI 网关
│   ├── mcp/         # 7 工具 stdio MCP Server（在线 SSE / 离线直写）
│   └── web/         # React 19 + CodeMirror 6 三栏工作台 UI
├── data/
│   ├── themes/      # 6 套原创默认 JSON 主题
│   ├── materials/   # 官方内置通用视觉素材（common / kepu-plain / yetan-ink）
│   └── fonts/       # 海报工坊本地字体（仅 Canvas 导出时加载）
├── packaging/       # Windows 原生启动器与安装/卸载脚本
├── scripts/         # 便携包打包脚本（pack-portable.ps1）
└── docs/            # 开发日志与实测报告
```

---

## 常用命令

```bash
npm run build   # 构建全部 4 个工作区子包
npm test        # 构建 @towriting/core 并运行单元测试
npm start       # 启动本地服务（默认 http://127.0.0.1:3821）
npm run mcp     # 独立启动 stdio MCP Server
```

---

## 反馈与致谢

- Bug 反馈与功能建议：[GitHub Issues](https://github.com/Orangerrrrrrrr/ToWriting/issues)
- 参与贡献：[CONTRIBUTING.md](CONTRIBUTING.md) · 更新日志：[CHANGELOG.md](CHANGELOG.md) · 安全说明：[SECURITY.md](SECURITY.md)
- 第三方组件、素材与内置字体声明：[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)
- 开源协议：[MIT License](LICENSE)
- 开发日志与架构说明：[ARCHITECTURE.md](ARCHITECTURE.md) · [docs/ToWriting_开发日志与实测报告.md](docs/ToWriting_开发日志与实测报告.md)
