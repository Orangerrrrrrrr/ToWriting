import type { ThemeConfig, ValidationReport } from './types.js';
import { sanitizeWechatHtml } from './sanitizer.js';
import { CURRENT_THEME_SCHEMA_VERSION, validateThemeConfig } from './theme-schema.js';
import { validateWechatHtml } from './validator.js';

export type DistillMode = 'theme' | 'snippet';

export interface DistilledSnippetPayload {
  name: string;
  category: string;
  description: string;
  html: string;
}

export interface DistillParseResult {
  kind: DistillMode;
  theme?: ThemeConfig;
  snippet?: DistilledSnippetPayload;
  changes: string[];
  validation: ValidationReport;
  error?: string;
}

/**
 * 生成可直接复制给外部多模态 Agent（Gemini / Claude / GPT / Kimi 等）的截图蒸馏提示词。
 * 目标：一次性产出可直接导入 ToWriting 的标准 JSON（整套主题 或 单个合规组件）。
 */
export function buildDistillPrompt(mode: DistillMode): string {
  if (mode === 'snippet') {
    return `你是一位精通微信公众号 HTML/CSS 排版规范的资深视觉设计师。请观察我上传的参考排版截图，**提炼它的视觉结构与排版气质**（不要抄袭原文字和版权配图，用中性占位文案替代），直接输出一个**可导入 ToWriting 素材库的严格 JSON 对象**。

### 绝对合规红线（违反任意一条将被微信编辑器剥离）
1. 只能使用 \`<section>\`、\`<p>\`、\`<span>\`、\`<strong>\`、\`<br>\`、\`<img>\`（或简单纯色内联 \`<svg>\`），**严禁使用 \`<div>\`、\`<style>\`、\`<script>\`、\`<link>\`**。
2. 所有样式必须写在 \`style="..."\` 内联属性里，**严禁 \`class\`、\`id\`、\`var(--x)\`、\`position:fixed|absolute|sticky\`、\`float\`、\`display:grid\`、\`@media\`、\`@keyframes\`**。
3. **禁止使用 \`linear-gradient\` / \`radial-gradient\` 渐变背景**，请用纯色或 \`rgba()\` 纯色替代（避免微信暗色模式异常）。
4. **所有可见中文与文本节点必须包裹在 \`<span leaf="">...</span>\` 内**。
5. \`border-bottom\` 和 \`font-size\` 不要挂在 \`<strong>\` 上，请改用 \`<span>\` 包裹。

### 只输出以下严格 JSON 格式（不要输出多余解释）
\`\`\`json
{
  "name": "组件中文名称（例如：琥珀左线重点卡）",
  "category": "线条片段 | 提示卡片 | 金句卡片 | 导语卡片 | 分割线",
  "description": "一句简短描述该组件的视觉风格与适用场景",
  "html": "<section style=\\"margin:20px 20px;...\\"><p style=\\"...\\"><span leaf=\\"\\">这里填写示例正文</span></p></section>"
}
\`\`\``;
  }

  return `你是一位精通微信公众号刊物排版的资深视觉设计师。请观察我上传的 1~3 张参考排版截图，**蒸馏其配色体系、字号字距层级、圆角边框与组件骨架**（请用原创风格表达，不要照搬他人文案），直接输出一个**可直接导入 ToWriting 作为可复用主题的严格 JSON 对象**。

### 可选骨架枚举值（必须从以下枚举中挑选）
- \`variants.cover\`: \`editorial_bar\` | \`folio_frame\` | \`masthead\` | \`card\` | \`minimal\` | \`none\`
- \`variants.chapterHeading\`: \`editorial_index\` | \`broadsheet_rule\` | \`pill_badge\` | \`number_split\` | \`centered_quiet\` | \`badge_serif\` | \`accent_underline\` | \`minimal_bar\`
- \`variants.subHeading\`: \`left_bar\` | \`underline\` | \`dot_prefix\` | \`tinted_text\`
- \`variants.quoteCard\`: \`editorial_tinted\` | \`corner_quote\` | \`double_rule\` | \`dashed_box\` | \`left_line_open\` | \`underline_open\`
- \`variants.conflictCallout\`: \`badge_strip\` | \`amber_box\` | \`left_rule_open\` | \`tinted_label_open\`
- \`variants.blockquote\`: \`boxed\` | \`left_line\` | \`indented_muted\`
- \`variants.list\`: \`number_pill\` | \`boxed_badge\` | \`clean_number\` | \`clean_dash\`
- \`variants.divider\`: \`diamond_rule\` | \`short_rule\` | \`dots\` | \`hairline\` | \`blank_space\`
- \`variants.signature\`: \`card\` | \`receipt\` | \`minimal_line\`

### 可选 \`slotTemplates\` 自定义组件 HTML（可选，仅当枚举无法还原截图精髓时填写）
支持的键：\`cover\`（变量 \`{{title}}\` \`{{subtitle}}\` \`{{dateLabel}}\` \`{{chapterCount}}\`）、\`introQuote\`（\`{{innerHtml}}\`）、\`chapterHeading\`（\`{{index}}\` \`{{num}}\` \`{{title}}\` \`{{enLabel}}\`）、\`subHeading\`（\`{{innerHtml}}\`）、\`quoteCard\`（\`{{innerHtml}}\` \`{{label}}\`）、\`conflictCallout\`（\`{{innerHtml}}\` \`{{label}}\`）、\`divider\`、\`signature\`（\`{{author}}\` \`{{authorBio}}\`）。
**若填写 \`slotTemplates\`，HTML 必须严格遵守微信合规规则**：仅 \`<section>/<p>/<span>/<strong>/<br>\`、全内联 \`style\`、禁 \`<div>/class/id/var(--)/position:absolute|fixed|sticky/float/grid/gradient\`、所有文本必须包裹 \`<span leaf="">...</span>\`。

### 只输出以下严格 JSON 格式（不要输出多余解释）
\`\`\`json
{
  "id": "distilled-style-name",
  "name": "中文主题名（4~6字，例如：暖陶 · 周刊）",
  "englishName": "English Name",
  "description": "一句话说明该主题的视觉特征与排版力度",
  "scenes": "适用写作场景",
  "schemaVersion": ${CURRENT_THEME_SCHEMA_VERSION},
  "density": "editorial",
  "palette": {
    "primary": "#HEX主点缀色",
    "primarySoft": "#HEX浅主色背景",
    "primaryBorder": "#HEX浅主色边框",
    "accent": "#HEX辅强调色",
    "accentSoft": "#HEX浅辅色背景",
    "accentText": "#HEX辅强调深色文字",
    "title": "#HEX标题墨色",
    "body": "#000000",
    "muted": "#HEX次要文字色",
    "divider": "#HEX分割线色",
    "surface": "#HEX画布背景色",
    "surfaceAlt": "#HEX次级底色",
    "underlineCss": "border-bottom:2px solid #HEX;color:#HEX;font-weight:600;"
  },
  "typography": {
    "bodyFont": "-apple-system,BlinkMacSystemFont,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif",
    "headingFont": "'Noto Serif SC','Songti SC','STSong',Georgia,serif",
    "monoFont": "'SF Mono',Consolas,Monaco,monospace",
    "bodySize": 15,
    "headingSize": 18,
    "subHeadingSize": 15.5,
    "lineHeight": 1.9,
    "letterSpacing": 0.4,
    "paragraphSpacing": 18,
    "sectionPaddingX": 0,
    "maxWidth": 677
  },
  "shape": {
    "radius": 6,
    "borderWidth": 1,
    "borderColor": "#HEX"
  },
  "defaults": {
    "showCover": true,
    "showHeaderImage": true,
    "showFooterImage": true,
    "showIntroQuote": true,
    "showToc": true,
    "showSignature": true,
    "showImageCaption": true
  },
  "variants": {
    "cover": "editorial_bar",
    "chapterHeading": "editorial_index",
    "subHeading": "left_bar",
    "quoteCard": "editorial_tinted",
    "conflictCallout": "badge_strip",
    "blockquote": "left_line",
    "list": "number_pill",
    "divider": "diamond_rule",
    "signature": "minimal_line"
  }
}
\`\`\``;
}

function extractJsonCandidate(raw: string): Record<string, unknown> {
  const trimmed = String(raw || '').trim();
  if (!trimmed) {
    throw new Error('请先粘贴外部智能体返回的 JSON 内容');
  }
  const candidates: string[] = [trimmed];
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    candidates.unshift(fenceMatch[1].trim());
  }
  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const cand of candidates) {
    try {
      const parsed = JSON.parse(cand);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      try {
        const cleaned = cand.replace(/,\s*([}\]])/g, '$1');
        const parsed = JSON.parse(cleaned);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed as Record<string, unknown>;
        }
      } catch {
        continue;
      }
    }
  }
  throw new Error('未能解析为有效 JSON 对象，请确认完整复制了智能体输出的 JSON 代码块');
}

function sanitizeSlotTemplates(rawTemplates: ThemeConfig['slotTemplates'], changes: string[]): ThemeConfig['slotTemplates'] {
  if (!rawTemplates) return undefined;
  const cleaned: NonNullable<ThemeConfig['slotTemplates']> = {};
  const keys = Object.keys(rawTemplates) as Array<keyof NonNullable<ThemeConfig['slotTemplates']>>;
  for (const key of keys) {
    const html = rawTemplates[key];
    if (typeof html !== 'string' || !html.trim()) continue;
    const res = sanitizeWechatHtml(html, { flattenGradients: true });
    cleaned[key] = res.html;
    if (res.changes.length) {
      changes.push(`slotTemplates.${key}：${res.changes.join('、')}`);
    }
  }
  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

/**
 * 解析并清洗外部 Agent 返回的蒸馏 JSON（支持整套 ThemeConfig 或单个组件片段）。
 */
export function parseDistillResult(rawText: string, expectedMode: 'auto' | DistillMode = 'auto'): DistillParseResult {
  let obj: Record<string, unknown>;
  try {
    obj = extractJsonCandidate(rawText);
  } catch (err) {
    return {
      kind: expectedMode === 'snippet' ? 'snippet' : 'theme',
      changes: [],
      validation: { ok: false, spanLeafCount: 0, errorCount: 1, warningCount: 0, issues: [], punctuationFixes: [] },
      error: (err as Error).message,
    };
  }

  const looksLikeSnippet = typeof obj.html === 'string' && !obj.palette && !obj.variants;
  const mode: DistillMode =
    expectedMode === 'auto' ? (looksLikeSnippet ? 'snippet' : 'theme') : expectedMode;

  if (mode === 'snippet') {
    const rawHtml = typeof obj.html === 'string' ? obj.html.trim() : '';
    if (!rawHtml) {
      return {
        kind: 'snippet',
        changes: [],
        validation: { ok: false, spanLeafCount: 0, errorCount: 1, warningCount: 0, issues: [], punctuationFixes: [] },
        error: '组件 JSON 缺少 html 字段，请确认复制了完整输出',
      };
    }
    const sanitized = sanitizeWechatHtml(rawHtml, { flattenGradients: true });
    return {
      kind: 'snippet',
      snippet: {
        name: typeof obj.name === 'string' && obj.name.trim() ? obj.name.trim() : '蒸馏组件片段',
        category: typeof obj.category === 'string' && obj.category.trim() ? obj.category.trim() : '线条片段',
        description: typeof obj.description === 'string' ? obj.description.trim() : '外部智能体视觉蒸馏组件',
        html: sanitized.html,
      },
      changes: sanitized.changes,
      validation: sanitized.validation,
    };
  }

  // Theme mode
  const rawId = typeof obj.id === 'string' && obj.id.trim()
    ? obj.id.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '-')
    : `distill-${Date.now().toString(36)}`;
  const safeId = rawId.length >= 2 ? rawId : `distill-${Date.now().toString(36)}`;

  const checked = validateThemeConfig({
    ...obj,
    id: safeId,
    readonly: false,
    schemaVersion: CURRENT_THEME_SCHEMA_VERSION,
  });
  if (!checked.ok || !checked.theme) {
    return {
      kind: 'theme',
      changes: [],
      validation: { ok: false, spanLeafCount: 0, errorCount: 1, warningCount: 0, issues: [], punctuationFixes: [] },
      error: checked.error || '主题 JSON 校验失败',
    };
  }

  const changes: string[] = [];
  const cleanedSlots = sanitizeSlotTemplates(checked.theme.slotTemplates, changes);
  const finalTheme: ThemeConfig = {
    ...checked.theme,
    slotTemplates: cleanedSlots,
    readonly: false,
    schemaVersion: CURRENT_THEME_SCHEMA_VERSION,
  };

  // 对所有自定义 slotTemplates 做合并合规检查
  const combinedSlotHtml = cleanedSlots ? Object.values(cleanedSlots).join('\n') : '';
  const validation = combinedSlotHtml
    ? validateWechatHtml(combinedSlotHtml)
    : { ok: true, spanLeafCount: 0, errorCount: 0, warningCount: 0, issues: [], punctuationFixes: [] };

  if (cleanedSlots) {
    changes.unshift(`包含 ${Object.keys(cleanedSlots).length} 个自定义 slotTemplates 组件`);
  }

  return {
    kind: 'theme',
    theme: finalTheme,
    changes,
    validation,
  };
}
