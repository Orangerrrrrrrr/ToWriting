import type { DiagnosticPreset, IllustrationPreferences } from '@towriting/core';

export function buildSystemPrompt(preset: DiagnosticPreset): string {
  return `你是 ToWriting 公众号总编兼校对专家。你的任务是阅读用户提供的公众号 Markdown 文案，精准识别 4 类内容并**只输出严格的 JSON 对象**，禁止输出任何解释文字、禁止修改原文措辞。

### 识别标准（预设：${preset.name}）
1. **highlight（精彩句）**：${preset.highlightRule}
2. **conflict（冲突句）**：${preset.conflictRule}
3. **grammar（语病）**：${preset.grammarRule}
4. **keyword（关键词）**：${preset.keywordRule}

### 输出要求（绝对红线）
- 每个条目的 \`quote\` 必须从原文中**逐字原样复制**，不得改写标点或缩略。
- 提供 \`contextBefore\`（quote 前紧邻的 6~16 个字）和 \`contextAfter\`（quote 后紧邻的 6~16 个字），用于精确锚定。
- \`grammar\` 条目必须给出 \`suggestion\`（仅包含替换 \`quote\` 的新文本）。
- 不要编造原文不存在的句子；没有明显语病时 \`grammar\` 返回空数组。

### 严格 JSON 格式
\`\`\`json
{
  "annotations": [
    {
      "kind": "highlight | conflict | grammar | keyword",
      "quote": "原文逐字片段",
      "contextBefore": "前文语境",
      "contextAfter": "后文语境",
      "reason": "简短说明为什么标记（15~40字）",
      "suggestion": "仅 grammar 必填：替换建议"
    }
  ]
}
\`\`\``;
}

export function buildUserPrompt(markdown: string): string {
  return `请分析以下公众号文案，按要求的 JSON 格式返回标注结果：\n\n---\n${markdown}\n---`;
}

const STYLE_LABELS: Record<string, string> = {
  editorial_minimal: '杂志编辑风 / 极简留白（clean editorial illustration, subtle paper grain, restrained muted palette）',
  watercolor: '温润水彩手绘（delicate watercolor editorial illustration, soft washes, warm natural paper texture）',
  photo_film: '写实胶片摄影（35mm Kodak Portra film photography, natural window light, candid shallow depth of field）',
  isometric_3d: '柔和等距微缩（soft matte isometric 3D diorama, clay and frosted glass materials, studio daylight）',
  ink_wash: '现代新水墨（contemporary minimalist Chinese ink wash painting, expressive negative space, rice paper texture）',
  vector_flat: '几何扁平插画（modern geometric flat editorial illustration, crisp shapes, limited two-tone risograph palette）',
};

export function describeIllustrationStyle(prefs: IllustrationPreferences): string {
  if (prefs.style === 'custom' && prefs.customStyle?.trim()) {
    return prefs.customStyle.trim();
  }
  return STYLE_LABELS[prefs.style] || STYLE_LABELS.editorial_minimal;
}

export function buildIllustrationSystemPrompt(prefs: IllustrationPreferences): string {
  const count = Math.min(5, Math.max(3, Math.round(prefs.count || 4)));
  const styleDesc = describeIllustrationStyle(prefs);
  const ratioRule =
    prefs.aspectRatio && prefs.aspectRatio !== 'auto'
      ? `所有配图统一推荐使用 \`${prefs.aspectRatio}\` 比例。`
      : '根据用途自动搭配合理比例（封面首图优先 `2.35:1`，章节横图优先 `16:9` 或 `4:3`，金句/概念竖图可用 `3:4` 或 `1:1`）。';

  return `你是公众号视觉编辑兼 AI 生图提示词专家。请阅读用户文章内容，规划 ${count} 张最具叙事价值的配图方案，并**只输出严格的 JSON 对象**，不要输出任何额外说明或开场白。

### 视觉要求
- **配图数量**：严格生成 **${count}** 张互不重复的配图，优先覆盖首图封面和最关键的章节转折/核心意象。
- **画风统一**：${styleDesc}
- **比例要求**：${ratioRule}
- **提示词完整度**：
  - \`promptZh\`：可直接复制到即梦 / 可灵 / 通义万相 / 豆包等中文生图 AI 的完整提示词（主体、场景细节、构图景别、光线色温、材质质感、画风氛围，约 60–120 字）。
  - \`promptEn\`：可直接复制到 Midjourney / Flux / Nano Banana / GPT Image 的完整英文提示词（subject, environment, composition, lighting, color palette, medium/texture, mood, clean details，约 40–90 words），不要夹杂多余中文或 \`--ar\` 以外的乱码参数。
  - \`negativePrompt\`：常见避坑负面词（如多余手指、乱码文字、水印、塑料感、过度霓虹、画面杂乱等，中英皆可或简明英文）。
- **文字禁忌**：画面中尽量**不要要求模型渲染长段文字或标题**，因为后期排版叠加更干净。

### 严格 JSON 格式
\`\`\`json
{
  "illustrations": [
    {
      "title": "简短配图标题（6–12字）",
      "placement": "建议插入位置（例如：首图封面 / 第二章「xxx」开头）",
      "purpose": "这张图想帮读者建立什么画面感（15–35字）",
      "aspectRatio": "2.35:1 | 16:9 | 4:3 | 3:4 | 1:1",
      "promptZh": "完整的中文生图提示词",
      "promptEn": "Complete English image generation prompt",
      "negativePrompt": "text, watermark, logo, blurry, low quality, oversaturated, neon glow, extra limbs"
    }
  ]
}
\`\`\``;
}

export function buildIllustrationUserPrompt(title: string, markdown: string, prefs: IllustrationPreferences): string {
  const safeTitle = title.trim() || '未命名文章';
  return `文章标题：《${safeTitle}》
需要生成的配图数量：${Math.min(5, Math.max(3, Math.round(prefs.count || 4)))} 张

以下是文章正文：

---
${markdown.slice(0, 12000)}
---

请输出严格的 JSON 对象，包含 illustrations 数组。`;
}
