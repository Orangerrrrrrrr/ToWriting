# ToWriting 开发日志与实测报告

---

 一、项目定位与核心痛点

(一)项目开发背景与定位

实际用下来，目前主流的公众号排版助手、Skills 或在线工具，普遍有这几个问题：

一是排版过度用力。内置的一键模板太花哨，反而给不同偏好的作者添了不少麻烦，真要改模板成本又太高，最后经常拖慢编辑进度。ToWriting 在内置基础模板的同时，把排版力度做成了可自定义调节，作者可以按自己的偏好决定样式的轻重。

二是编辑和预览不同步。很多采用静态 HTML 预览方案的 Skills 或工作台，改完文字没法实时看到样式变化，左右位置也很难一眼对照上。ToWriting 做了“编辑台高亮标记”与预览联动，方便作者快速定位，也支持在局部区域里直接自定义样式。

三是 AI 介入的权重不是过大就是过小。主流工具要么全盘交给 AI，作者只能等结果出来再修改；要么 AI 辅助权重太小，作者完全感受不到帮助。ToWriting 想做的是“可控的人机协作”，守住作者的创作主体，把自己定位成一张“写字台”，让作者在 AI 辅助下充分发挥个人风格，避免全自动重写和包办排版。AI 只负责识别并标记关键句、语病和金句供参考，作者也能自己设置样式，只要未点采纳，绝不主动污染稿件。

个人认为，一个好的公众号排版从来不是把花样全堆上去，而是帮读者在三秒钟内看懂哪句话值得停下来。一个好的写作工作台，应该像一张趁手的校样桌。ToWriting 会更适合那些排版收放得当、不追求花哨版面的文章作者，在强视觉冲击的宣传效果上可能不如花哨的版面设计，希望各位结合自身风格使用。

()解决的 4 个真实痛点

1. **AI 一键润色破坏作者个人风格**：市面上的写作 AI 往往直接改写全文，输出千篇一律的“安全书面语”。创作者真正需要的是标出精彩句、冲突句、语病和核心词，决定权留在自己手里。
2. **LLM 直接吐 HTML 不可靠**：让大模型直接生成公众号 HTML，常出现 `<div>`、`<style>`、`class`、`position:absolute`、渐变背景、漏包 `<span leaf="">` 或静默改动原文标点/数字等事故，粘贴后大面积丢样式。
3. **跨编辑器与本地工具链割裂**：在 IDE / Claude / 桌面 Agent 中写好的稿件，往往还要反复复制粘贴到第三方排版网站；而第三方排版工具的素材与规则无法通过本地文件或协议复用。
4. **公众号富文本粘贴边界复杂**：微信公众平台后台会过滤外链字体、CSS 变量、`grid`、`float` 和部分交互标签，且本地图片无法随 HTML 剪贴板直接带入后台。

### 核心设计立场

- **AI 只负责判断，本地代码负责渲染**：模型输出受控的语义标注 JSON，不碰最终 HTML。
- **宁可提示，绝不静默篡改原文**：语病、标点、局部金句抽离均遵循显式确认或无损渲染。
- **审美可控高于全自动**：保留主题微调、单句样式覆盖、三档排版力度与素材组合能力。

---

## 二、核心开发日志与架构演进

### 2.1 4 包 TypeScript 单仓职责

根目录 `package.json`（v1.1.0，要求 Node `>=20.0.0`）通过 npm workspaces 划分为 4 个职责清晰的子包，合计 **43 个源码文件、20,569 行代码**（含空行）：

| 子包 | 路径 | 源码规模 | 运行时依赖 | 核心职责 |
| :--- | :--- | :--- | :--- | :--- |
| `@towriting/core` | `packages/core` | 15 文件 / 6,381 行 | **0**（仅开发依赖 `@types/node`、`typescript`） | 锚点消歧、确定性 HTML 编译、14 项微信合规校验、标点建议、外部 HTML 清洗、主题 Schema、文本归一化、本地启发式增强、截图蒸馏解析、图床抽象、`FileStorage` 存储层 |
| `@towriting/server` | `packages/server` | 5 文件 / 1,737 行 | `@towriting/core`、`mammoth` | 本地 HTTP API（默认 `3821` 端口，顺延探测 20 个端口）、SSE 实时热刷新、多协议 AI 网关（OpenAI 兼容 / Gemini / Anthropic）、`.md/.txt/.docx` 导入、静态资源与生产 SPA 托管 |
| `@towriting/mcp` | `packages/mcp` | 1 文件 / 343 行 | `@modelcontextprotocol/sdk`、`@towriting/core`、`zod` | 暴露 7 个 Stdio MCP 工具，支持在线 HTTP+SSE 与离线直写磁盘双模式 |
| `@towriting/web` | `packages/web` | 22 文件（16 组件）/ 12,108 行 | React 19、CodeMirror 6 套件（5 包）、`lucide-react`、`@towriting/core` | 三栏工作台 UI、CM6 批注编辑与源码折叠、实时预览、海报/艺术字工坊、互动图集配置、配图提示词与本地图片交接抽屉 |

**架构权衡**：把全部编译、校验、清洗和存储核心下沉到零运行时依赖的 `@towriting/core`，换来两个直接收益——前后端共享同一套校验与渲染逻辑（浏览器侧零延迟实时预览，Node 侧与 MCP 侧编译结果完全一致），以及核心单测不依赖任何外部服务即可在 1 秒内跑完。

### 2.2 4 步上下文锚点消歧（`packages/core/src/anchor.ts`）

大模型不擅长精确计算字符下标，直接让模型返回 `start/end` 在长文中高频出错。ToWriting 改为让模型返回 `quote + contextBefore + contextAfter`（上下文窗口 `CONTEXT_WINDOW = 16`），由本地 `locateAnnotation()` 按 4 步策略确定性定位：

1. **现有下标直复用（零开销校验）**：若标注已有 `start/end` 且 `text.slice(start, end) === quote`，直接返回区间。
2. **唯一精确匹配**：扫描原文全部精确命中；若 `hits.length === 1`，直接锁定。
3. **多命中上下文打分消歧**：若全文多次出现同一句，分别计算前文最长公共后缀（`commonSuffixLen`）与后文最长公共前缀（`commonPrefixLen`），叠加可选距离惩罚项（`Math.abs(idx - item.start) / 10000`），取综合得分最高位置。
4. **容错空白匹配（`findFlexibleMatch`）**：剥离原文与 `quote` 中的所有空白字符（`\s+`）后匹配，再通过索引映射表还原回原始文本的准确字符区间。

当用户采纳语病修改时，`applyGrammarSuggestion()` 仅替换被精确锚定的区间，按长度差 `delta` 顺移后续标注下标，作废与修改区间重叠的旧标注偏移，并调用 `reconcileAnnotations()` 全量重校准。

### 2.3 「AI 只输出标注 JSON + 本地确定性微信 HTML 编译」

- **AI 网关约束（`packages/server/src/prompts.ts`、`ai-gateway.ts`）**：系统提示词强制模型只输出包含 `annotations` 数组的严格 JSON，限定 4 类标注（`highlight` / `conflict` / `grammar` / `keyword`），要求 `quote` 逐字原样复制且禁止编造。网关同时兼容 `openai_compatible`、`gemini`、`anthropic` 三种协议：对 OpenAI 兼容接口支持最多 2 次 400 参数自动降级重试（`response_format`、`temperature`、`max_completion_tokens`），内置 60 秒分析超时与 15 秒连通性测试超时、错误日志密钥脱敏、Markdown 代码块/尾随逗号容错 JSON 解析，并按 `kind:quote` 去重。
- **确定性编译引擎（`packages/core/src/compiler.ts`）**：将 Markdown + 标注 + 主题配置编译为纯 `<section>` + 全内联 `style` + `<span leaf="">` 的微信兼容 HTML：
  - **扁平原子区间合并**：`renderFlatInlineHtml()` 将 Markdown 行内语法（`**加粗**`、`==高亮==`、`++下划线++`、`<u>下划线</u>`、`~~删除线~~`、`` `code` ``、`[文字](url)`）与标注区间切分为无重叠原子段，用 `Map` 扁平合并内联 CSS；遵循微信兼容规则，不把 `border-bottom` / `font-size` 直接挂在 `<strong>` 上，而是改包 `<span>`。
  - **局部金句原地切分（相对早期规划的演进）**：`ARCHITECTURE.md` 记录的一期规则为“覆盖 `< 85%` 时保留原段并在下方抽离复现”；**当前实际源码已完成升级**（`compiler.ts` L1220–L1299）：覆盖率 `>= 85%` 时整段转为卡片；覆盖率 `< 85%` 时**原地切分**为「前文普通段 → 原位金句/冲突块 → 后文普通段」，确保同一句话在阅读顺序中只出现一次，不重复渲染。卡片内部仍允许嵌套 `keyword` / `inline_underline` / `inline_highlight`。
  - **扩展排版指令**：支持 `:::material[...]:::`、`:::img[...]:::`、`:::swipe[...]:::`（原生 flex 横向滑动）、`:::carousel[...]:::`（零 JS 的 SVG SMIL 自动轮播）、`:::expand[...]:::`（SVG SMIL 点击展开）、`:::bg[...]:::`、`:::surround[...]:::`（flex 三栏左右包围或上下夹击，严禁 `position:absolute` / `float`）。
- **免 AI 本地启发式增强（`packages/core/src/normalize.ts`）**：在无 API Key 时，提供 `normalizePlainTextToMarkdown()`（启发式识别标题、单换行自然段补空行，不改措辞）和 `detectLocalHighlights()`（本地识别转折/反问句、判断句与关键数据锚点）。
- **数据驱动 JSON 主题系统（`packages/core/src/theme-schema.ts`）**：当前为 `schemaVersion: 2`，内置 **6 套可编辑原创默认 JSON 主题**（落盘于 `data/themes/`：`kepu-plain` 科普·素笺、`yetan-ink` 夜谈·微墨、`duihua-qa` 问答·对谈、`qingdan-list` 清单·速读、`shuying-note` 书影·折页、`baokan-mono` 黑白·报刊），支持「素净 / 刊物 / 浓墨」三档排版力度、文章级独立 `themeOverride` 以及可选 `slotTemplates` 单组件覆盖。若文章元数据引用了已移除的旧 `themeId`，编译与渲染会平滑回退至 `kepu-plain`。
- **外部 HTML 清洗与截图蒸馏（`sanitizer.ts`、`distill.ts`）**：前后端通用的 HTML 清洗导入器可剥离禁用标签/属性/不兼容 CSS、将渐变背景回退为纯色、补全 `<span leaf="">` 并可选映射主色；截图蒸馏模块可生成发给外部多模态模型的标准 Prompt，导入其返回的主题或组件 JSON 后自动清洗并执行合规校验。

### 2.4 语病硬隔离与标点非破坏式修复

- **双层语病硬隔离**：编译器在构建 `activeRanges` 时显式过滤 `a.kind !== 'grammar'`（`compiler.ts` L829），且在 `renderFlatInlineHtml()` 入口再次跳过 `if (ann.kind === 'grammar') continue;`（L356）。即使外部调用方强行传入 `enabledForLayout: true`，语病标注也绝不会泄漏进最终公众号 HTML（单测中有专门断言）。只有用户在编辑器或诊断面板主动点击「采纳替换」才会改写原文。
- **标点底线**：`findPunctuationFixes()` 预计算豁免掩码，严格跳过围栏代码块、行内代码、URL 与 Markdown 链接目标、自定义排版指令、HTML 标签，以及小数（`3.5%`）、比例（`16:9`）、时间（`10:30`）、版本号（`v2.0`）、千分位（`1,000`）和英文缩略词（`don't`/`it's`）。工具绝不静默替换标点，而是生成带上下文的修复清单，由用户确认后通过 `applyPunctuationFixes()` 逆序替换（防止偏移漂移）。

### 2.5 双模式 7 工具 MCP（`packages/mcp/src/index.ts`）

`packages/mcp` 通过 `StdioServerTransport` 向桌面 AI 客户端或 IDE 暴露 **7 个 MCP 工具**，运行时先读取 `data/.runtime.json` 并以 500ms 超时探测 `/api/health`（校验 `service === 'towriting-server'`）：

- **在线模式（`online_sse`）**：转发 HTTP 请求到本地服务，写入后通过 SSE 事件总线即时刷新打开的工作台页面。
- **离线模式（`offline_disk`）**：探测失败时自动回退到共享的 `@towriting/core/storage`（`FileStorage`）直接读写本地 `data/` 目录，避免 `ECONNREFUSED` 报错。在 `merge` 模式下，在线与离线双通道均保护 `source === 'manual'` 的人工标注不被覆盖。

| 序号 | 工具名 | 用途 |
| :---: | :--- | :--- |
| 1 | `towriting_list_articles` | 列出草稿箱中的所有公众号文章 |
| 2 | `towriting_get_article` | 读取指定文章的 Markdown 正文、元数据与当前标注清单 |
| 3 | `towriting_upsert_article` | 新建或更新文章正文（在线 SSE 热更新，离线直写落盘） |
| 4 | `towriting_apply_annotations` | 推送 4 类标注 JSON（支持 `merge`/`replace`，自动经锚点校准） |
| 5 | `towriting_render_wechat_html` | 按指定主题确定性编译合规 HTML 并返回校验报告 |
| 6 | `towriting_list_materials` | 按主题查询合规 HTML 片段与视觉图片素材 |
| 7 | `towriting_save_illustrations` | 推送 1–12 条 AI 生图插图推荐提示词（中英双语、比例、插入位置、负面词） |

### 2.6 CodeMirror 6 交互与素材 / 海报工作流

- **视觉气质演进**：早期规划文档记载为 Risograph Studio（克莱因蓝 `#2546F0`），当前 `packages/web/src/styles/tokens.css` 已演进为 **Eucalyptus-Sage Editorial Studio**（画纸白 `#F9F8F4`、桉树森绿 `#2D6E56`，保留 `--klein` 别名兼容），搭配日系荧光马克笔四色标注语义。
- **CM6 编辑内核（`EditorPane.tsx`）**：选用 CodeMirror 6 而非手搓 `contenteditable`，以保证中文 IME 输入法组词、撤销重做栈（`history()`）和重叠装饰器稳定性。核心交互包括：
  - **Live Preview 风格源码折叠（`mediaFoldField`）**：光标离开指令行时，自动将 `![](...)`、`:::img:::`、`:::surround`、`:::bg`、`:::swipe:::`、`:::carousel:::`、`:::expand:::`、`:::material:::` 折叠为含缩略图/色块的紧凑胶囊，光标移入时无损展开源码。
  - **重叠标注切分与三档降噪**：`annotationDecoField` 支持重叠区间的原子化 CSS 类合并；提供「全部标注 / 仅语病 / 纯净」三档降噪，且右栏切到「智能诊断」时联动点亮荧光底色（`vividMode`）。
  - **可控批注与单句样式微调**：划词弹出快捷条（4 类标注 + 文字底色/整块背景色 + 样式面板）；点击已有标注弹出悬浮卡（语病支持一键「采纳替换」或「忽略」；其余类型支持开关「联动排版」、切换 6 种渲染变体，以及通过 `InlineStyleControls` 调整字号 11–32px、文字色、底色、加粗/斜体/下划线、字间距 0–6px 与自定义卡片眉标 `customLabel`）。
  - **零 friction 导入**：支持拖拽上传图片、粘贴纯文本自动识别标题/段落结构（不改措辞）及一键「免AI增强」。
- **素材库与海报工坊**：
  - **公共视觉素材（`data/materials/common/`）**：经扫描含 **78 张图片资产**，覆盖 9 个分类（透明线条 12、包围装饰 12、分割符 9、尾图落款 9、表情贴纸 10、首图封面 8、印章角标 8、艺术字 4、动图GIF 6），支持按极简刊物 / 东方书卷 / 复古票据 / 几何现代 4 大风格筛选、SVG 动态随主题改色、2x/3x 透明 PNG 导出、收藏与自定义分类 CRUD。
  - **海报与艺术字工坊（`PosterStudioModal.tsx`）**：基于 Canvas 提供 5 类模板——首图封面（900×383）、尾图落款（900×240）、金句海报（720×960）、海报艺术字（840×320）、印章角标（400×400），并内置 **10 款本地免费商用字体**（`data/fonts/`，仅 Canvas 渲染导出 PNG 时加载，不拖累公众号 HTML）。
  - **互动图集与 AI 配图**：`GalleryComposerModal.tsx` 提供可视化参数面板实时预览 `swipe`/`carousel`/`expand` 三类组件；`IllustrationModal.tsx` 支持 AI / 本地模板 / MCP 三通道生成 3–5 组中英双语生图提示词。
- **剪贴板与本地图片交接（`lib/clipboard.ts`、`lib/image-handoff.ts`、`ImageHandoffDrawer.tsx`）**：通过拦截 `copy` 事件直接写入原始 `text/html` 与 `text/plain`，绕开浏览器序列化器注入脏样式；遇到本地图片/SVG 时，自动替换为带编号的虚线槽位并弹出非阻塞交接抽屉，支持将 SVG 光栅化为高清透明 2x PNG 一键复制进剪贴板（GIF 自动降级为下载提示）。同时在 `@towriting/core/src/image-uploader.ts` 中预留了统一的 `ImageUploadProvider` 接口，方便后续接入 R2 / SM.MS / 七牛 / OSS。

---

## 三、核心测试覆盖面

`packages/core/src/__tests__/core.test.ts` 的单元测试覆盖（运行方式：`npm test`）：
- 标点保护（小数、比例、时间、版本、千分位、代码、URL、英文缩略词）与显式全角/弯引号修复；
- 重复句子基于 `contextBefore`/`contextAfter` 的锚点消歧；
- 语病硬隔离（含误传 `enabledForLayout: true`）、局部句原地切分不重复渲染、重叠标注扁平合并、`applyGrammarSuggestion` 精准替换；
- 素材片段展开、纯文本归一化（含中文括号小节标题与单换行分段）；
- 6 套原创默认主题在 `plain`/`editorial`/`rich` 三档密度下的全矩阵 0 error / 0 warning 编译，以及已移除旧 `themeId` 平滑回退至 `kepu-plain`；
- 纯黑正文 `#000000` 与 `0px` 水平边距基线校验；
- 外部 HTML 清洗器（转 `<section>`、剥离禁用标签/属性/CSS、渐变转纯色、补全 `<span leaf="">`、主色映射）；
- JSON 主题 CRUD（含 starter `schemaVersion` 自动升级）与自定义素材分类生命周期；
- 自定义尺寸图片、微信安全 `:::surround`（左右 flex / 上下夹击）、行内 `customBg` 与 `:::bg`、卡片联动改色、`customLabel` 改写与隐藏；
- 截图蒸馏 Prompt 构建与 JSON 解析清洗；
- 互动图集 `swipe` / `carousel` / `expand` 指令的零 JS、无 `id=` SMIL SVG 编译校验。

### 3.3 14 项微信禁用标签 / CSS 校验规则（`packages/core/src/validator.ts`）

`FORBIDDEN_RULES` 实际包含 **14 条 error 级正则规则**，外加 4 项结构/文本检查：

| 规则编码（`FORBIDDEN_RULES`） | 拦截对象 | 原因 |
| :--- | :--- | :--- |
| `forbidden-style-tag` | `<style>` | 微信会过滤样式标签，必须内联 |
| `forbidden-script-tag` | `<script>` | 脚本标签会被过滤 |
| `forbidden-div-tag` | `<div>` / `</div>` | 会被微信改写，统一使用 `<section>` |
| `forbidden-link-tag` | `<link>` | 外部样式/字体引用会被过滤 |
| `forbidden-class-attr` | `class=` | 会被剥离，须使用内联 `style` |
| `forbidden-id-attr` | `id=` | 会被剥离 |
| `forbidden-position` | `position: fixed/absolute/sticky` | 微信编辑器不支持 |
| `forbidden-float` | `float:` | 不支持浮动布局 |
| `forbidden-media` | `@media` | 不支持媒体查询 |
| `forbidden-keyframes` | `@keyframes` | 不支持 CSS 关键帧动画 |
| `forbidden-import` | `@import` | 不支持样式导入 |
| `forbidden-grid` | `display: grid` | 不支持网格布局，须改用 `flex` |
| `forbidden-css-var` | `var(--...)` | 不支持 CSS 变量，须写死值 |
| `forbidden-ext-font` | 外部字体 URL（`woff/woff2/ttf/otf/eot`） | 不支持外链字体 |

**附加流式扫描校验**：
1. `darkmode-no-gradient`（warning）：检测渐变背景，避免触发微信暗色模式异常；
2. `missing-span-leaf`（error）：全文含中文但完全缺失 `<span leaf="">`；
3. `partial-unwrapped-leaf`（warning）：部分中文文本未被 `<span leaf="">` 包裹；
4. `half-width-punctuation`（warning）：紧邻中文的半角标点或直引号（附精准修复建议列表）。

---

## 四、3 篇真实文章实测报告与数据结论

- **测试日期**：2026-12-30
- **测试模型**：DeepSeek V4.1 Flash
- **测试样本**：3 篇真实公众号文章（人工实测）

| 评估维度 | 实测结果（原样记录） | 解读与边界说明 |
| :--- | :--- | :--- |
| **批注总数与准确度** | 3 篇文章共生成 **40 处**结构化标注（约 **13 处/篇**），整体准确度高，每篇仅出现 **1–2 处**不合理标注 | 模型在“只输出标注 JSON、不改写原文”的强约束下可用性较高，误报处于人工扫读可接受范围 |
| **采纳与审美微调行为** | 直接采纳 **10+ 处**批注，同时在多数段落上基于个人审美做了手动排版样式微调 | 作者并未把 AI 输出当成“终稿”，而是将其作为加速初筛的草稿脚手架，再用样式控件落定审美细节 |
| **效率提升对比** | 单篇排版耗时从手工 **20 分钟以上**压缩到 **6–7 分钟内** | **统计口径限定**：仅统计文字整理与基础模板套用，**不含找图配图耗时** |
| **微信后台粘贴还原度** | 整体良好；部分 **emoji / 贴纸格式**粘贴后仍需微调 | 属于微信公众平台编辑器的已知富文本兼容限制，未通过当前 HTML 编译规则完全消除 |
| **开源发布节奏** | **已完成 MIT 开源准备** | 移除旧兜底主题、补齐本地安全边界与开源文档后发布 |

### 核心产品洞察

这轮实测最直接的验证在于：**在强个人表达属性的创作工具中，「可控的人机协作（悬浮卡片逐条采纳/忽略 + 单句样式微调）」优于「AI 全自动重写」**。全自动重写即使只有 10% 的改动不符合语感，作者也得逐句排查“哪里被改坏了”，心理成本反而高于自己改；而 ToWriting 把 AI 的能力限定在“先帮你划出 13 处候选，你挑 3–4 处直接采纳、其余忽略或微调”，既吃到了效率红利（省下结构整理与基础套版的大头时间），又守住了作者个人风格。

---

## 五、产品复盘与后续迭代重点

### 5.1 本轮验证做对了什么

- **边界克制**：把语病与排版硬隔离、把标点修复做成显式确认、把 HTML 编译收口到本地零依赖代码，直接降低了创作工具最致命的“误伤信任成本”。
- **双通道覆盖合理**：既支持填 API Key 开箱即用，也支持通过 7 工具 MCP 与已有 AI 客户端联动，不绑定单一模型供应商。
- **架构与测试匹配**：`core` 零依赖 + 19 条高密度断言测试 + 4 包严格 `tsc --noEmit`，使主题改版、指令扩展和卡片微调都能低成本回归验证。

### 5.2 真实短板与已知边界

- **审美微调仍有高频手工操作**：实测中多数段落仍依赖手动样式微调，说明当前“默认主题 + 标注变体”离个人化审美直出仍有距离，还缺一层可复用的“作者个人排版偏好预设”。
- **emoji 与贴纸粘贴兼容**：微信后台对特殊 emoji、组合符号和部分贴纸格式的粘贴解析存在已知限制，目前只能在实测后手动补调，尚未在校验器或粘贴前预处理中建立明确风险提示。
- **实测样本规模偏小**：当前仅有 3 篇真实文章、单一模型（DeepSeek V4.1 Flash）数据，尚不足以得出跨文体、跨模型、跨字数的稳定性结论；同时耗时口径尚未拆分计入找图配图与最终发布检查环节。
- **本地图片与图床闭环未完全自动化**：虽然已实现透明 2x PNG 交接抽屉和 `ImageUploadProvider` 抽象，但默认仍为本地磁盘存储，高频发文时还需手动替换槽位。
- **文档演进说明**：仓库根目录 `ARCHITECTURE.md`、`README.md` 与 `THIRD_PARTY_NOTICES.md` 已随开源版本同步至 `v1.1.0`。

### 5.3 后续迭代方向

1. **扩大实测矩阵**：补充至 15–20 篇不同体裁（科普、观点、教程、随笔）文章，并横向对比 2–3 款主流模型在 4 类标注上的误报率与采纳率。
2. **沉淀个人排版偏好 Preset**：允许作者把常用字号、强调色、眉标习惯、段距微调偏好固化为可一键切换的个人预设，减少“多数段落逐个手动微调”的重复动作。
3. **补齐 emoji / 贴纸兼容边界处理**：整理微信后台常见粘贴异常的 emoji 与贴纸清单，在导出前或校验报告中给出轻量 warning 提示（不做静默删除）。
4. **接入至少一个轻量化图床实现**：基于现有 `ImageUploadProvider` 抽象落地 R2 / OSS / SM.MS 插件，打通“一键复制带外链图直接发布”的完整闭环。

---
