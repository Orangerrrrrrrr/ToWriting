/**
 * 纯文本启发式归一化为 Markdown 草稿。
 * 底线：严禁改写、增删用户的任何措辞，仅推断空行、标题层级与列表结构。
 */

const CN_SECTION_RE = /^(?:[一二三四五六七八九十]+[、.．]\s*\S+|[（(][一二三四五六七八九十\d]+[）)]\s*\S+|第[一二三四五六七八九十\d]+[部分章节篇]\s*\S*)/;
const NUM_SECTION_RE = /^0?[1-9]\d?[\s、.．·]\s*\S+/;
const MARKDOWN_HEADING_RE = /^#{1,3}\s+\S+/m;

export function hasMarkdownStructure(input: string): boolean {
  return MARKDOWN_HEADING_RE.test(input);
}

export function normalizePlainTextToMarkdown(raw: string): string {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return '';
  // 已经含有 Markdown 标题结构时保持原样
  if (hasMarkdownStructure(normalized)) {
    return normalized;
  }

  const lines = normalized.split('\n');
  const out: string[] = [];
  let titleAssigned = false;

  for (let i = 0; i < lines.length; i++) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      if (out.length > 0 && out[out.length - 1] !== '') {
        out.push('');
      }
      continue;
    }

    const prevBlank = i === 0 || lines[i - 1].trim() === '';
    const nextBlank = i === lines.length - 1 || lines[i + 1].trim() === '';

    // 首个简短独立行视为文章标题
    if (
      !titleAssigned &&
      i === 0 &&
      trimmed.length <= 42 &&
      !/[。！？；，]$/.test(trimmed) &&
      (lines.length === 1 || nextBlank || lines[1].trim().length > trimmed.length)
    ) {
      out.push(`# ${trimmed}`);
      out.push('');
      titleAssigned = true;
      continue;
    }

    // 启发式识别章节标题（独立行、较短、无句号结尾）
    if (
      trimmed.length <= 28 &&
      !/[。！？；]$/.test(trimmed) &&
      (CN_SECTION_RE.test(trimmed) || (prevBlank && NUM_SECTION_RE.test(trimmed)))
    ) {
      if (out.length > 0 && out[out.length - 1] !== '') out.push('');
      out.push(`## ${trimmed}`);
      out.push('');
      continue;
    }

    // 连续中文自然段之间自动补空行（单换行粘贴稿也能独立分段，绝不改任何措辞）
    if (out.length > 0 && out[out.length - 1] !== '') {
      const prevLine = out[out.length - 1];
      if (!prevLine.startsWith('#') && /[。！？；”」』]$/.test(prevLine)) {
        out.push('');
      }
    }

    out.push(trimmed);
  }

  // 移除尾部多余空行
  while (out.length > 0 && out[out.length - 1] === '') {
    out.pop();
  }
  return out.join('\n');
}

export function extractTitleFromMarkdown(markdown: string, fallback = '未命名稿件'): string {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    const match = line.match(/^#\s+(.+)$/);
    if (match && match[1].trim()) {
      return match[1].trim();
    }
  }
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith('>') && !trimmed.startsWith(':::')) {
      return trimmed.slice(0, 32) + (trimmed.length > 32 ? '…' : '');
    }
  }
  return fallback;
}

export function countArticleWords(markdown: string): number {
  const stripped = markdown
    .replace(/```[\s\S]*?```/g, '')
    .replace(/:::material\[[^\]]+\]:::/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/[#>*_`~\[\]()-]/g, '')
    .trim();
  if (!stripped) return 0;
  const cjk = (stripped.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) || []).length;
  const latinWords = (stripped.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, ' ').match(/[A-Za-z0-9]+(?:[-'][A-Za-z0-9]+)*/g) || []).length;
  return cjk + latinWords;
}

/**
 * 免 AI 本地启发式视觉增强：
 * 绝不改写任何一字原文！仅在整理结构的基础上，自动识别高信号关键句/数据句/反问句，
 * 返回可直接合并进 annotations 的克制标注清单（下划线 / 原位金句 / 冲突强调）。
 */
export interface LocalAutoAnnotation {
  kind: 'highlight' | 'conflict' | 'keyword';
  quote: string;
  reason: string;
  styleVariant: 'quote_card' | 'conflict_callout' | 'inline_underline';
}

export function detectLocalHighlights(markdown: string): LocalAutoAnnotation[] {
  const src = markdown.replace(/\r\n/g, '\n');
  const lines = src.split('\n');
  const results: LocalAutoAnnotation[] = [];
  const seen = new Set<string>();
  const usedParaCount = new Map<number, number>();
  let hlCount = 0;
  let cfCount = 0;
  let kwCount = 0;

  for (let li = 0; li < lines.length; li++) {
    const line = lines[li].trim();
    if (!line || line.startsWith('#') || line.startsWith('>') || line.startsWith(':::') || line.startsWith('![')) {
      continue;
    }
    const sentences = line.match(/[^。！？；]+[。！？；]?/g) || [];
    for (const sRaw of sentences) {
      const s = sRaw.trim();
      if (s.length < 10 || s.length > 64 || seen.has(s)) continue;
      if ((usedParaCount.get(li) ?? 0) >= 1 && kwCount >= 4) continue;

      // 冲突/反问/转折信号（优先挑选最具张力的短句）
      if (
        cfCount < 4 &&
        (/[？?]$/.test(s) || /(不是.{2,22}而是|恰恰相反|却|然而|反而|问题在于|误区在于|真正的.{0,6}是)/.test(s))
      ) {
        results.push({
          kind: 'conflict',
          quote: s,
          reason: '本地识别：转折/反问/强对比张力句',
          styleVariant: 'conflict_callout',
        });
        seen.add(s);
        usedParaCount.set(li, (usedParaCount.get(li) ?? 0) + 1);
        cfCount++;
        continue;
      }

      // 凝练金句/判断洞察信号
      if (
        hlCount < 4 &&
        s.length >= 14 &&
        s.length <= 48 &&
        /(说明|意味着|本质是|本质在于|关键在于|核心在于|更重要的是|值得注意的是|换句话说|真正决定|从来不是)/.test(s)
      ) {
        results.push({
          kind: 'highlight',
          quote: s,
          reason: '本地识别：核心判断/金句',
          styleVariant: 'quote_card',
        });
        seen.add(s);
        usedParaCount.set(li, (usedParaCount.get(li) ?? 0) + 1);
        hlCount++;
        continue;
      }

      // 关键数据短句（克制下划线）
      if (kwCount < 8 && /\d+(?:\.\d+)?%|\d+万|\d+亿|\d+倍/.test(s)) {
        const match = s.match(/[\u4e00-\u9fffA-Za-z]{0,8}\d+(?:\.\d+)?(?:%|万|亿|倍)(?:[\u4e00-\u9fff]{0,4})/);
        if (match && match[0].length >= 4 && !seen.has(match[0])) {
          results.push({
            kind: 'keyword',
            quote: match[0],
            reason: '本地识别：关键数据锚点',
            styleVariant: 'inline_underline',
          });
          seen.add(match[0]);
          kwCount++;
        }
      }
    }
  }

  // 若正文没有任何判断句命中金句，兜底挑选 1~2 句长度适中、语义完整的独立短段作为金句
  if (hlCount === 0) {
    for (let li = 0; li < lines.length && hlCount < 2; li++) {
      const line = lines[li].trim();
      if (
        line.length >= 16 &&
        line.length <= 42 &&
        !line.startsWith('#') &&
        !line.startsWith('>') &&
        !line.startsWith(':::') &&
        !line.startsWith('![') &&
        !line.startsWith('-') &&
        !/^\d+[.、]/.test(line) &&
        /[。！]$/.test(line) &&
        !seen.has(line)
      ) {
        results.push({
          kind: 'highlight',
          quote: line,
          reason: '本地识别：独立短段观点句',
          styleVariant: 'quote_card',
        });
        seen.add(line);
        hlCount++;
      }
    }
  }

  return results;
}
