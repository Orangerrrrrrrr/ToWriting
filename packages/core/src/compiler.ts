import type {
  AnnotationItem,
  CardStyleOverride,
  CompileOptions,
  CompileResult,
  HeadingContext,
  RenderStyleVariant,
  ThemeRenderer,
} from './types.js';
import { getTheme } from './themes/index.js';
import { applyDensityToThemeConfig, buildThemeRenderer } from './theme-schema.js';
import { reconcileAnnotations } from './anchor.js';
import { validateWechatHtml } from './validator.js';

function escapeText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeText(text).replace(/"/g, '&quot;');
}

function leaf(text: string): string {
  return `<span leaf="">${text}</span>`;
}

function inferChapterEnLabel(title: string, isLast: boolean): string {
  if (isLast || /(结语|写在最后|总结|尾声|最后)/.test(title)) return 'CONCLUSION';
  if (/(实测|测试|对比|评测)/.test(title)) return 'TEST & REVIEW';
  if (/(教程|步骤|怎么|如何|方法|指南|搭建|配置)/.test(title)) return 'HOW IT WORKS';
  if (/(案例|故事|实战|复盘)/.test(title)) return 'CASE STUDY';
  if (/(思考|观点|观察|反思|本质|洞察)/.test(title)) return 'INSIGHT';
  if (/(清单|工具|推荐|盘点)/.test(title)) return 'CURATED LIST';
  if (/(问题|痛点|困境|为什么|误区)/.test(title)) return 'THE PROBLEM';
  if (/(结论|建议|行动|方案)/.test(title)) return 'ACTION PLAN';
  return 'CHAPTER';
}

function isLocalImageUrl(src: string): boolean {
  const s = src.trim();
  if (!s) return false;
  if (/^https?:\/\//i.test(s) || /^data:/i.test(s)) return false;
  return true;
}

interface ActiveRange {
  start: number;
  end: number;
  kind: AnnotationItem['kind'];
  variant: RenderStyleVariant;
  customBg?: string;
  customColor?: string;
  customFontSize?: number;
  customBold?: boolean;
  customItalic?: boolean;
  customUnderline?: boolean;
  customLetterSpacing?: number;
  customLabel?: string;
  reason: string;
}

const SAFE_COLOR_RE = /^#[0-9a-fA-F]{3,8}$|^rgba?\([^)]+\)$/;

function hasCustomInlineStyle(a: Pick<
  AnnotationItem,
  'customBg' | 'customColor' | 'customFontSize' | 'customBold' | 'customItalic' | 'customUnderline' | 'customLetterSpacing'
>): boolean {
  return Boolean(
    a.customBg ||
      a.customColor ||
      typeof a.customFontSize === 'number' ||
      typeof a.customBold === 'boolean' ||
      typeof a.customItalic === 'boolean' ||
      typeof a.customUnderline === 'boolean' ||
      typeof a.customLetterSpacing === 'number'
  );
}

function buildCardStyleOverride(ann: ActiveRange): CardStyleOverride | undefined {
  const safeColor = (v?: string) => (v && SAFE_COLOR_RE.test(v.trim()) ? v.trim() : undefined);
  const textColor = safeColor(ann.customColor);
  const bgColor = safeColor(ann.customBg);
  const accentColor = textColor;
  const fontSize =
    typeof ann.customFontSize === 'number' && Number.isFinite(ann.customFontSize)
      ? Math.min(32, Math.max(11, Math.round(ann.customFontSize)))
      : undefined;
  const letterSpacing =
    typeof ann.customLetterSpacing === 'number' && Number.isFinite(ann.customLetterSpacing)
      ? Math.min(6, Math.max(0, Number(ann.customLetterSpacing.toFixed(1))))
      : undefined;

  if (
    !textColor &&
    !bgColor &&
    fontSize === undefined &&
    ann.customBold === undefined &&
    ann.customItalic === undefined &&
    ann.customUnderline === undefined &&
    letterSpacing === undefined
  ) {
    return undefined;
  }

  return {
    textColor,
    bgColor,
    accentColor,
    fontSize,
    bold: ann.customBold,
    italic: ann.customItalic,
    underline: ann.customUnderline,
    letterSpacing,
  };
}

function buildCustomInlineCss(ann: ActiveRange): string {
  const parts: string[] = [];
  if (ann.customBg && SAFE_COLOR_RE.test(ann.customBg.trim())) {
    parts.push(`background:${ann.customBg.trim()}`);
    parts.push('padding:1px 4px');
    parts.push('border-radius:3px');
  }
  if (ann.customColor && SAFE_COLOR_RE.test(ann.customColor.trim())) {
    parts.push(`color:${ann.customColor.trim()}`);
  }
  if (typeof ann.customFontSize === 'number' && Number.isFinite(ann.customFontSize)) {
    const fs = Math.min(32, Math.max(11, Math.round(ann.customFontSize)));
    parts.push(`font-size:${fs}px`);
  }
  if (ann.customBold === true) parts.push('font-weight:700');
  else if (ann.customBold === false) parts.push('font-weight:400');
  if (ann.customItalic === true) parts.push('font-style:italic');
  else if (ann.customItalic === false) parts.push('font-style:normal');
  if (ann.customUnderline === true) parts.push('text-decoration:underline');
  if (typeof ann.customLetterSpacing === 'number' && Number.isFinite(ann.customLetterSpacing)) {
    const ls = Math.min(6, Math.max(0, Number(ann.customLetterSpacing.toFixed(1))));
    parts.push(`letter-spacing:${ls}px`);
  }
  return parts.length ? `${parts.join(';')};` : '';
}

interface InlineSpanStyle {
  start: number;
  end: number;
  css: string;
  tag: 'span' | 'strong';
  priority: number;
  rawHtml?: string;
}

/**
 * 解析段落中的轻量 Markdown 行内标记，同时保留原文本偏移映射到纯渲染文本。
 * 支持：**bold**、==highlight==、<u>underline</u>、++underline++、~~strike~~、`code`、[text](url)。
 */
function parseInlineMarkdown(
  source: string,
  sourceBaseOffset: number,
  theme: ThemeRenderer
): { plain: string; spans: InlineSpanStyle[]; sourceMap: number[] } {
  const plainChars: string[] = [];
  const sourceMap: number[] = [];
  const spans: InlineSpanStyle[] = [];

  const pushPlain = (ch: string, srcIdx: number) => {
    plainChars.push(ch);
    sourceMap.push(sourceBaseOffset + srcIdx);
  };

  let i = 0;
  while (i < source.length) {
    // 行内代码 `...`
    if (source[i] === '`') {
      const end = source.indexOf('`', i + 1);
      if (end !== -1 && end > i + 1) {
        const code = source.slice(i + 1, end);
        const startPlain = plainChars.length;
        for (let k = 0; k < code.length; k++) pushPlain(code[k], i + 1 + k);
        spans.push({
          start: startPlain,
          end: plainChars.length,
          css: '',
          tag: 'span',
          priority: 100,
          rawHtml: theme.renderInlineCode(code),
        });
        i = end + 1;
        continue;
      }
    }

    // **加粗**
    if (source.startsWith('**', i)) {
      const end = source.indexOf('**', i + 2);
      if (end !== -1 && end > i + 2) {
        const startPlain = plainChars.length;
        for (let k = i + 2; k < end; k++) pushPlain(source[k], k);
        spans.push({ start: startPlain, end: plainChars.length, css: theme.inlineStyles.bold, tag: 'strong', priority: 20 });
        i = end + 2;
        continue;
      }
    }

    // ==高亮==
    if (source.startsWith('==', i)) {
      const end = source.indexOf('==', i + 2);
      if (end !== -1 && end > i + 2) {
        const startPlain = plainChars.length;
        for (let k = i + 2; k < end; k++) pushPlain(source[k], k);
        spans.push({ start: startPlain, end: plainChars.length, css: theme.inlineStyles.highlight, tag: 'span', priority: 25 });
        i = end + 2;
        continue;
      }
    }

    // ++下划线++
    if (source.startsWith('++', i)) {
      const end = source.indexOf('++', i + 2);
      if (end !== -1 && end > i + 2) {
        const startPlain = plainChars.length;
        for (let k = i + 2; k < end; k++) pushPlain(source[k], k);
        spans.push({ start: startPlain, end: plainChars.length, css: theme.inlineStyles.underline, tag: 'span', priority: 18 });
        i = end + 2;
        continue;
      }
    }

    // <u>下划线</u>
    if (source.startsWith('<u>', i)) {
      const end = source.indexOf('</u>', i + 3);
      if (end !== -1 && end > i + 3) {
        const startPlain = plainChars.length;
        for (let k = i + 3; k < end; k++) pushPlain(source[k], k);
        spans.push({ start: startPlain, end: plainChars.length, css: theme.inlineStyles.underline, tag: 'span', priority: 18 });
        i = end + 4;
        continue;
      }
    }

    // ~~删除线~~
    if (source.startsWith('~~', i)) {
      const end = source.indexOf('~~', i + 2);
      if (end !== -1 && end > i + 2) {
        const startPlain = plainChars.length;
        for (let k = i + 2; k < end; k++) pushPlain(source[k], k);
        spans.push({ start: startPlain, end: plainChars.length, css: theme.inlineStyles.strike, tag: 'span', priority: 22 });
        i = end + 2;
        continue;
      }
    }

    // [文字](URL)
    if (source[i] === '[') {
      const m = source.slice(i).match(/^\[([^\]]+)\]\(([^)]+)\)/);
      if (m) {
        const label = m[1];
        const url = m[2].trim();
        const startPlain = plainChars.length;
        for (let k = 0; k < label.length; k++) pushPlain(label[k], i + 1 + k);
        spans.push({
          start: startPlain,
          end: plainChars.length,
          css: theme.inlineStyles.link,
          tag: 'span',
          priority: 30,
          rawHtml: `<a href="${escapeAttr(url)}" style="${theme.inlineStyles.link}">${leaf(escapeText(label))}</a>`,
        });
        i += m[0].length;
        continue;
      }
    }

    pushPlain(source[i], i);
    i++;
  }

  return { plain: plainChars.join(''), spans, sourceMap };
}

function mapSourceRangeToPlain(
  sourceMap: number[],
  plainLen: number,
  srcStart: number,
  srcEnd: number
): { start: number; end: number } | null {
  let start = -1;
  let end = -1;
  for (let p = 0; p < plainLen; p++) {
    const sIdx = sourceMap[p];
    if (sIdx >= srcStart && sIdx < srcEnd) {
      if (start === -1) start = p;
      end = p + 1;
    }
  }
  if (start === -1 || end <= start) return null;
  return { start, end };
}

function mergeCssDeclarations(styles: string[]): string {
  const declMap = new Map<string, string>();
  for (const s of styles) {
    if (!s) continue;
    for (const part of s.split(';')) {
      const colon = part.indexOf(':');
      if (colon === -1) continue;
      const key = part.slice(0, colon).trim().toLowerCase();
      const val = part.slice(colon + 1).trim();
      if (key && val) declMap.set(key, val);
    }
  }
  return Array.from(declMap.entries())
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
}

function variantToInlineCss(variant: RenderStyleVariant, theme: ThemeRenderer): string | null {
  switch (variant) {
    case 'inline_underline':
      return theme.inlineStyles.underline;
    case 'inline_highlight':
      return theme.inlineStyles.highlight;
    case 'anchor_bold':
      return theme.inlineStyles.anchorBold;
    case 'conflict_callout':
      return theme.inlineStyles.conflictInline;
    case 'quote_card':
      return null;
    case 'none':
    default:
      return null;
  }
}

/**
 * 扁平原子区间渲染：将 Markdown 行内样式与外部标注切分为无重叠原子片段，
 * 合并内联 style 后单层输出并包裹 <span leaf="">，绝不产生非法嵌套 DOM。
 */
function renderFlatInlineHtml(
  source: string,
  sourceBaseOffset: number,
  activeAnnotations: ActiveRange[],
  theme: ThemeRenderer,
  options?: { allowBlockVariantsAsInline?: boolean }
): string {
  const parsed = parseInlineMarkdown(source, sourceBaseOffset, theme);
  const { plain, sourceMap } = parsed;
  if (!plain) return '';

  const allSpans: InlineSpanStyle[] = [...parsed.spans];

  for (const ann of activeAnnotations) {
    // 规则 1：grammar 永不进入编译输出
    if (ann.kind === 'grammar') continue;
    const customCss = buildCustomInlineCss(ann);
    // 跳过仅作块级抽离的变体（避免原段重复加框）；但若有显式自定义字号/颜色等样式，允许在块内或原位生效
    const isBlockVariant = ann.variant === 'quote_card' || ann.variant === 'conflict_callout';
    if (isBlockVariant && !options?.allowBlockVariantsAsInline && !customCss) {
      continue;
    }
    const baseCss =
      isBlockVariant && !options?.allowBlockVariantsAsInline ? null : variantToInlineCss(ann.variant, theme);
    if (!baseCss && !customCss) continue;
    const finalCss = mergeCssDeclarations([baseCss || '', customCss]);
    const mapped = mapSourceRangeToPlain(sourceMap, plain.length, ann.start, ann.end);
    if (!mapped) continue;
    allSpans.push({
      start: mapped.start,
      end: mapped.end,
      css: finalCss,
      tag: ann.variant === 'anchor_bold' || ann.customBold === true ? 'strong' : 'span',
      priority: customCss ? 50 : ann.kind === 'keyword' ? 15 : 35,
    });
  }

  // 构建断点集合
  const points = new Set<number>([0, plain.length]);
  for (const sp of allSpans) {
    points.add(Math.max(0, Math.min(plain.length, sp.start)));
    points.add(Math.max(0, Math.min(plain.length, sp.end)));
  }
  const sortedPoints = Array.from(points).sort((a, b) => a - b);

  const out: string[] = [];
  let skipUntil = 0;

  for (let i = 0; i < sortedPoints.length - 1; i++) {
    const segStart = sortedPoints[i];
    const segEnd = sortedPoints[i + 1];
    if (segEnd <= segStart || segStart < skipUntil) continue;

    // 优先处理原子 rawHtml（行内代码、链接）
    const atomic = allSpans.find((s) => s.rawHtml && s.start === segStart && s.end > segStart);
    if (atomic && atomic.rawHtml) {
      out.push(atomic.rawHtml);
      skipUntil = atomic.end;
      continue;
    }

    const covering = allSpans
      .filter((s) => !s.rawHtml && s.start <= segStart && s.end >= segEnd)
      .sort((a, b) => a.priority - b.priority);

    const text = escapeText(plain.slice(segStart, segEnd));
    if (!covering.length) {
      out.push(leaf(text));
    } else {
      const mergedCss = mergeCssDeclarations(covering.map((c) => c.css));
      const useStrong = covering.some((c) => c.tag === 'strong');
      // 微信编辑器兼容性约束：border-bottom/font-size 不挂在 <strong> 上，外包 <span>
      if (useStrong && /border-bottom|font-size/i.test(mergedCss)) {
        out.push(`<span style="${mergedCss};font-weight:700;">${leaf(text)}</span>`);
      } else if (useStrong) {
        out.push(`<strong style="${mergedCss};">${leaf(text)}</strong>`);
      } else {
        out.push(`<span style="${mergedCss};">${leaf(text)}</span>`);
      }
    }
  }

  return out.join('');
}

interface ParsedBlock {
  type:
    | 'h1'
    | 'h2'
    | 'h3'
    | 'paragraph'
    | 'blockquote'
    | 'code'
    | 'list'
    | 'hr'
    | 'image'
    | 'custom_img'
    | 'swipe'
    | 'carousel'
    | 'expand'
    | 'surround'
    | 'bg_block'
    | 'placeholder'
    | 'material';
  start: number;
  end: number;
  raw: string;
  lines?: string[];
  ordered?: boolean;
  lang?: string;
  src?: string;
  urls?: string[];
  alt?: string;
  ref?: string;
  params?: Record<string, string>;
}

function parseRatioHeight(ratio: string | undefined, baseWidth = 640, fallbackRatio = '16:9'): number {
  const raw = (ratio || fallbackRatio).trim();
  const m = raw.match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/);
  if (!m) return Math.round((baseWidth * 9) / 16);
  const w = Number(m[1]);
  const h = Number(m[2]);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return Math.round((baseWidth * 9) / 16);
  return Math.max(120, Math.min(2000, Math.round((baseWidth * h) / w)));
}

function parseGalleryDirective(raw: string): { urls: string[]; params: Record<string, string> } {
  const urls: string[] = [];
  const params: Record<string, string> = {};
  for (const part of raw.split('|')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf('=');
    // URL 里本身可能含 ?foo=bar，因此只有左侧是纯参数名（字母/下划线）才视作 k=v
    if (eq > 0 && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(trimmed.slice(0, eq).trim())) {
      params[trimmed.slice(0, eq).trim().toLowerCase()] = trimmed.slice(eq + 1).trim();
    } else {
      urls.push(trimmed);
    }
  }
  return { urls, params };
}

function parseDirectiveParams(raw: string): Record<string, string> {
  const out: Record<string, string> = {};
  const parts = raw.split('|');
  if (parts[0] && !parts[0].includes('=')) {
    out.src = parts[0].trim();
  }
  for (const part of parts) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const k = part.slice(0, eq).trim().toLowerCase();
    const v = part.slice(eq + 1).trim();
    if (k) out[k] = v;
  }
  return out;
}

function parseMarkdownBlocks(markdown: string): ParsedBlock[] {
  const blocks: ParsedBlock[] = [];
  const src = markdown.replace(/\r\n/g, '\n');
  let pos = 0;

  const lineBounds: Array<{ text: string; start: number; end: number }> = [];
  while (pos <= src.length) {
    const nl = src.indexOf('\n', pos);
    if (nl === -1) {
      lineBounds.push({ text: src.slice(pos), start: pos, end: src.length });
      break;
    }
    lineBounds.push({ text: src.slice(pos, nl), start: pos, end: nl });
    pos = nl + 1;
  }

  let i = 0;
  while (i < lineBounds.length) {
    const line = lineBounds[i];
    const trimmed = line.text.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // 围栏代码块
    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      const start = line.start;
      i++;
      while (i < lineBounds.length && !lineBounds[i].text.trim().startsWith('```')) {
        codeLines.push(lineBounds[i].text);
        i++;
      }
      const end = i < lineBounds.length ? lineBounds[i].end : lineBounds[lineBounds.length - 1].end;
      if (i < lineBounds.length) i++;
      blocks.push({ type: 'code', start, end, raw: src.slice(start, end), lines: codeLines, lang });
      continue;
    }

    // 素材嵌入 :::material[themeId/materialId]:::
    const matMatch = trimmed.match(/^:::material\[([^\]]+)\]:::$/);
    if (matMatch) {
      blocks.push({ type: 'material', start: line.start, end: line.end, raw: trimmed, ref: matMatch[1].trim() });
      i++;
      continue;
    }

    // 自定义尺寸/对齐图片 :::img[url|width=60%|align=center|mt=16|mb=16|caption=]:::
    const customImgMatch = trimmed.match(/^:::img\[([^\]]+)\]:::$/);
    if (customImgMatch) {
      const params = parseDirectiveParams(customImgMatch[1]);
      blocks.push({
        type: 'custom_img',
        start: line.start,
        end: line.end,
        raw: trimmed,
        src: params.src || params.url || '',
        alt: params.caption || '',
        params,
      });
      i++;
      continue;
    }

    // 左右滑动多图 :::swipe[url1|url2|w=82%|gap=10|ratio=4:3|r=8|hint=...]:::
    const swipeMatch = trimmed.match(/^:::swipe\[([^\]]+)\]:::$/);
    if (swipeMatch) {
      const parsed = parseGalleryDirective(swipeMatch[1]);
      blocks.push({
        type: 'swipe',
        start: line.start,
        end: line.end,
        raw: trimmed,
        urls: parsed.urls,
        params: parsed.params,
      });
      i++;
      continue;
    }

    // 多图自动轮播（SVG SMIL 零 JS） :::carousel[url1|url2|interval=3|ratio=16:9|r=8|caption=...]:::
    const carouselMatch = trimmed.match(/^:::carousel\[([^\]]+)\]:::$/);
    if (carouselMatch) {
      const parsed = parseGalleryDirective(carouselMatch[1]);
      blocks.push({
        type: 'carousel',
        start: line.start,
        end: line.end,
        raw: trimmed,
        urls: parsed.urls,
        params: parsed.params,
      });
      i++;
      continue;
    }

    // 点击展开图片（SVG SMIL 交互） :::expand[coverUrl|detailUrl|label=...|ratio=16:9|eratio=3:4|r=8]:::
    const expandMatch = trimmed.match(/^:::expand\[([^\]]+)\]:::$/);
    if (expandMatch) {
      const parsed = parseGalleryDirective(expandMatch[1]);
      blocks.push({
        type: 'expand',
        start: line.start,
        end: line.end,
        raw: trimmed,
        urls: parsed.urls,
        params: parsed.params,
      });
      i++;
      continue;
    }

    // 微信安全背景色块 :::bg[#FAF6F0|p=16|r=8] \n 文字段落 \n :::
    const bgOpen = trimmed.match(/^:::bg\[([^\]]+)\]$/);
    if (bgOpen) {
      const params = parseDirectiveParams(bgOpen[1]);
      const bodyLines: string[] = [];
      const start = line.start;
      i++;
      while (i < lineBounds.length && lineBounds[i].text.trim() !== ':::') {
        bodyLines.push(lineBounds[i].text);
        i++;
      }
      const end = i < lineBounds.length ? lineBounds[i].end : lineBounds[lineBounds.length - 1].end;
      if (i < lineBounds.length) i++;
      blocks.push({
        type: 'bg_block',
        start,
        end,
        raw: bodyLines.join('\n').trim(),
        lines: bodyLines,
        params,
      });
      continue;
    }

    // 微信安全透明线条包围块 :::surround[...] \n 文字 \n :::
    const surroundOpen = trimmed.match(/^:::surround\[([^\]]+)\]$/);
    if (surroundOpen) {
      const params = parseDirectiveParams(surroundOpen[1]);
      const bodyLines: string[] = [];
      const start = line.start;
      i++;
      while (i < lineBounds.length && lineBounds[i].text.trim() !== ':::') {
        bodyLines.push(lineBounds[i].text);
        i++;
      }
      const end = i < lineBounds.length ? lineBounds[i].end : lineBounds[lineBounds.length - 1].end;
      if (i < lineBounds.length) i++;
      blocks.push({
        type: 'surround',
        start,
        end,
        raw: bodyLines.join('\n').trim(),
        lines: bodyLines,
        params,
      });
      continue;
    }

    // 分割线
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ type: 'hr', start: line.start, end: line.end, raw: trimmed });
      i++;
      continue;
    }

    // H1 / H2 / H3
    const hMatch = line.text.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      const level = hMatch[1].length;
      const prefixLen = line.text.indexOf(hMatch[2]);
      blocks.push({
        type: level === 1 ? 'h1' : level === 2 ? 'h2' : 'h3',
        start: line.start + prefixLen,
        end: line.end,
        raw: hMatch[2].trim(),
      });
      i++;
      continue;
    }

    // 独立图片 ![alt](src)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch) {
      blocks.push({
        type: 'image',
        start: line.start,
        end: line.end,
        raw: trimmed,
        alt: imgMatch[1].trim(),
        src: imgMatch[2].trim(),
      });
      i++;
      continue;
    }

    // 独立待补素材占位 【插入...】
    if (/^【[^】]{2,80}】$/.test(trimmed) && /(插入|录屏|图片|视频|GIF|配图|截图|音频)/.test(trimmed)) {
      blocks.push({ type: 'placeholder', start: line.start, end: line.end, raw: trimmed.slice(1, -1) });
      i++;
      continue;
    }

    // 引用块 >
    if (trimmed.startsWith('>')) {
      const start = line.start;
      const quoteLines: string[] = [];
      let end = line.end;
      while (i < lineBounds.length && lineBounds[i].text.trim().startsWith('>')) {
        quoteLines.push(lineBounds[i].text.replace(/^\s*>\s?/, ''));
        end = lineBounds[i].end;
        i++;
      }
      blocks.push({ type: 'blockquote', start, end, raw: quoteLines.join('\n'), lines: quoteLines });
      continue;
    }

    // 列表（无序 - / * 或 有序 1.）
    const ulMatch = line.text.match(/^\s*[-*]\s+(.+)$/);
    const olMatch = line.text.match(/^\s*\d+[.)、]\s+(.+)$/);
    if (ulMatch || olMatch) {
      const ordered = Boolean(olMatch);
      const start = line.start;
      const items: string[] = [];
      let end = line.end;
      while (i < lineBounds.length) {
        const cur = lineBounds[i];
        const m = ordered
          ? cur.text.match(/^\s*\d+[.)、]\s+(.+)$/)
          : cur.text.match(/^\s*[-*]\s+(.+)$/);
        if (!m) break;
        items.push(m[1].trim());
        end = cur.end;
        i++;
      }
      blocks.push({ type: 'list', start, end, raw: src.slice(start, end), lines: items, ordered });
      continue;
    }

    // 普通段落（连续非空行合并）
    const start = line.start;
    const pLines: string[] = [line.text];
    let end = line.end;
    i++;
    while (i < lineBounds.length) {
      const nextLine = lineBounds[i];
      const nextTrim = nextLine.text.trim();
      if (
        !nextTrim ||
        nextTrim.startsWith('```') ||
        nextTrim.startsWith('#') ||
        nextTrim.startsWith('>') ||
        /^:::material\[/.test(nextTrim) ||
        /^:::img\[/.test(nextTrim) ||
        /^:::swipe\[/.test(nextTrim) ||
        /^:::carousel\[/.test(nextTrim) ||
        /^:::expand\[/.test(nextTrim) ||
        /^:::surround\[/.test(nextTrim) ||
        /^:::bg\[/.test(nextTrim) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(nextTrim) ||
        /^!\[[^\]]*\]\([^)]+\)$/.test(nextTrim) ||
        /^\s*[-*]\s+/.test(nextLine.text) ||
        /^\s*\d+[.)、]\s+/.test(nextLine.text)
      ) {
        break;
      }
      // 兼容单换行粘贴的中文自然段：上一行以句末标点结尾，或上一行/下一行是短小节标题，自动断开
      const prevTrim = pLines[pLines.length - 1].trim();
      const looksLikeHeading = (s: string) =>
        s.length <= 28 &&
        !/[。！？；]$/.test(s) &&
        /^(?:[一二三四五六七八九十]+[、.．]|[（(][一二三四五六七八九十\d]+[）)]|第[一二三四五六七八九十\d]+[部分章节篇])/.test(s);
      if (/[。！？；”」』]$/.test(prevTrim) || looksLikeHeading(prevTrim) || looksLikeHeading(nextTrim)) {
        break;
      }
      pLines.push(nextLine.text);
      end = nextLine.end;
      i++;
    }
    blocks.push({ type: 'paragraph', start, end, raw: pLines.join('\n') });
  }

  return blocks;
}

function nonWsLength(s: string): number {
  return s.replace(/\s+/g, '').length;
}

/**
 * 确定性排版编译器：
 * 输入 Markdown 原文 + 标注列表 + 主题配置 → 100% 合规纯 <section> HTML。
 */
export function compileArticleToWechatHtml(
  markdown: string,
  annotations: AnnotationItem[],
  options: CompileOptions
): CompileResult {
  const baseTheme = options.themeConfigOverride
    ? buildThemeRenderer(options.themeConfigOverride)
    : getTheme(options.themeId);
  const effectiveDensity = options.density ?? baseTheme.config?.density;
  const theme =
    effectiveDensity && baseTheme.config
      ? buildThemeRenderer(applyDensityToThemeConfig(baseTheme.config, effectiveDensity))
      : baseTheme;
  const defaults = theme.config?.defaults;
  const showCover = options.showCover ?? defaults?.showCover ?? true;
  const showHeaderImage = options.showHeaderImage ?? defaults?.showHeaderImage ?? false;
  const showFooterImage = options.showFooterImage ?? defaults?.showFooterImage ?? false;
  const showIntroQuote = options.showIntroQuote ?? defaults?.showIntroQuote ?? true;
  const showToc = options.showToc ?? defaults?.showToc ?? true;
  const showSignature = options.showSignature ?? defaults?.showSignature ?? true;
  const showImageCaption = options.showImageCaption ?? defaults?.showImageCaption ?? true;
  const headerImage = options.headerImage !== undefined ? options.headerImage : defaults?.headerImage;
  const footerImage = options.footerImage !== undefined ? options.footerImage : defaults?.footerImage;

  const src = markdown.replace(/\r\n/g, '\n');
  const reconciled = reconcileAnnotations(src, annotations);

  // 规则 1：grammar 永不进入编译输出；仅保留启用且已定位的标注（允许 styleVariant==='none' 但带自定义字号/颜色等样式）
  const activeRanges: ActiveRange[] = reconciled
    .filter(
      (a): a is AnnotationItem & { start: number; end: number } =>
        a.kind !== 'grammar' &&
        a.status !== 'dismissed' &&
        a.enabledForLayout &&
        (a.styleVariant !== 'none' || hasCustomInlineStyle(a)) &&
        typeof a.start === 'number' &&
        typeof a.end === 'number' &&
        a.end > a.start
    )
    .map((a) => ({
      start: a.start,
      end: a.end,
      kind: a.kind,
      variant: a.styleVariant,
      customBg: a.customBg,
      customColor: a.customColor,
      customFontSize: a.customFontSize,
      customBold: a.customBold,
      customItalic: a.customItalic,
      customUnderline: a.customUnderline,
      customLetterSpacing: a.customLetterSpacing,
      customLabel: a.customLabel,
      reason: a.reason,
    }));

  const blocks = parseMarkdownBlocks(src);

  // 提取标题与章节列表
  let title = '';
  const h2Blocks = blocks.filter((b) => b.type === 'h2');
  const chapters: HeadingContext[] = h2Blocks.map((b, idx) => {
    const isLast = h2Blocks.length >= 2 && idx === h2Blocks.length - 1;
    return {
      index: idx + 1,
      isLast,
      title: b.raw,
      enLabel: inferChapterEnLabel(b.raw, isLast),
    };
  });

  const out: string[] = [];
  const localImages: string[] = [];
  let extractedCards = 0;
  let h2Cursor = 0;
  let coverRendered = false;
  let tocInserted = false;
  let introConsumed = false;

  // 首图（若开启且已配置图片）
  if (showHeaderImage && headerImage && headerImage.trim()) {
    const cleanHeader = headerImage.trim();
    if (isLocalImageUrl(cleanHeader)) localImages.push(cleanHeader);
    out.push(
      theme.renderHeaderImage
        ? theme.renderHeaderImage(cleanHeader, '首图')
        : theme.renderImage(cleanHeader, undefined, /\.gif(\?|#|$)/i.test(cleanHeader))
    );
  }

  const dateLabel =
    options.dateLabel ??
    (() => {
      const now = new Date();
      return `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}`;
    })();

  for (let bi = 0; bi < blocks.length; bi++) {
    const block = blocks[bi];

    if (block.type === 'h1') {
      if (!title) title = block.raw;
      if (showCover && !coverRendered) {
        out.push(theme.renderCover({ title: block.raw, dateLabel, chapterCount: chapters.length }));
        coverRendered = true;
      }
      continue;
    }

    // 开篇导语：首个非空块若是 blockquote 且尚未出现正文/章节
    if (block.type === 'blockquote' && showIntroQuote && !introConsumed && h2Cursor === 0 && bi <= 2) {
      const inner = renderFlatInlineHtml(block.raw, block.start, activeRanges, theme);
      out.push(theme.renderIntroQuote(inner));
      introConsumed = true;
      if (showToc && !tocInserted && chapters.length >= 2) {
        const toc = theme.renderToc(chapters);
        if (toc) out.push(toc);
        tocInserted = true;
      }
      continue;
    }

    if (showToc && !tocInserted && block.type === 'h2' && chapters.length >= 2) {
      const toc = theme.renderToc(chapters);
      if (toc) out.push(toc);
      tocInserted = true;
    }

    if (block.type === 'h2') {
      const ctx = chapters[h2Cursor++];
      out.push(theme.renderChapterHeading(ctx));
      continue;
    }

    if (block.type === 'h3') {
      const inner = renderFlatInlineHtml(block.raw, block.start, activeRanges, theme);
      out.push(theme.renderSubHeading(inner));
      continue;
    }

    if (block.type === 'hr') {
      out.push(theme.renderDivider());
      continue;
    }

    if (block.type === 'code') {
      out.push(theme.renderCodeBlock(block.lines ?? [], block.lang));
      continue;
    }

    if (block.type === 'image' && block.src) {
      if (isLocalImageUrl(block.src)) localImages.push(block.src);
      const isGif = /\.gif(\?|#|$)/i.test(block.src);
      out.push(theme.renderImage(block.src, showImageCaption ? block.alt : undefined, isGif));
      continue;
    }

    if (block.type === 'custom_img' && block.src) {
      if (isLocalImageUrl(block.src)) localImages.push(block.src);
      const p = block.params ?? {};
      const width = /^[0-9.]+(%|px)$/.test(p.width || p.w || '') ? (p.width || p.w)! : '100%';
      const align = p.align === 'left' || p.align === 'right' ? p.align : 'center';
      const mt = Number.isFinite(Number(p.mt)) ? Number(p.mt) : 16;
      const mb = Number.isFinite(Number(p.mb)) ? Number(p.mb) : 16;
      const marginAuto = align === 'left' ? '0 auto 0 0' : align === 'right' ? '0 0 0 auto' : '0 auto';
      const padX = theme.config?.typography.sectionPaddingX ?? 0;
      const safeSrc = escapeAttr(block.src);
      const safeAlt = escapeAttr(block.alt || '');
      const capHtml =
        showImageCaption && block.alt
          ? `<p style="margin:6px 0 0;font-size:12px;color:${theme.meta.palette.muted};text-align:${align};line-height:1.6;">${leaf(escapeText(block.alt))}</p>`
          : '';
      out.push(
        `<section style="margin:${mt}px ${padX}px ${mb}px;text-align:${align};">\n  <span leaf=""><img src="${safeSrc}" alt="${safeAlt}" style="width:${width};max-width:100%;height:auto;display:block;margin:${marginAuto};"></span>${capHtml ? '\n  ' + capHtml : ''}\n</section>`
      );
      continue;
    }

    if (block.type === 'swipe' && block.urls && block.urls.length > 0) {
      const p = block.params ?? {};
      const padX = theme.config?.typography.sectionPaddingX ?? 0;
      const itemW = /^[0-9.]+(%|px)$/.test(p.w || p.width || '') ? (p.w || p.width)! : '82%';
      const gap = Number.isFinite(Number(p.gap)) ? Math.max(4, Math.min(28, Number(p.gap))) : 10;
      const radius = Number.isFinite(Number(p.r || p.radius)) ? Math.max(0, Math.min(24, Number(p.r || p.radius))) : (theme.config?.shape.radius ?? 8);
      const ratioCss = (p.ratio || '4:3').replace(':', '/');
      const hint = p.hint !== undefined ? p.hint : `← 左右滑动查看全部 ${block.urls.length} 张 →`;
      const cards = block.urls
        .map((u) => {
          if (isLocalImageUrl(u)) localImages.push(u);
          return `<section style="flex-shrink:0;width:${itemW};box-sizing:border-box;">\n    <span leaf=""><img src="${escapeAttr(u)}" alt="" style="width:100%;aspect-ratio:${ratioCss};object-fit:cover;display:block;border-radius:${radius}px;border:1px solid ${theme.meta.palette.divider};"></span>\n  </section>`;
        })
        .join('\n  ');
      const hintHtml = hint
        ? `\n  <p style="margin:6px 0 0;font-size:11px;color:${theme.meta.palette.muted};text-align:center;letter-spacing:0.6px;">${leaf(escapeText(hint))}</p>`
        : '';
      out.push(
        `<section style="margin:18px ${padX}px 22px;">\n  <section style="display:flex;gap:${gap}px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding:2px 0 6px;">\n  ${cards}\n  </section>${hintHtml}\n</section>`
      );
      continue;
    }

    if (block.type === 'carousel' && block.urls && block.urls.length > 0) {
      const p = block.params ?? {};
      const padX = theme.config?.typography.sectionPaddingX ?? 0;
      const urls = block.urls;
      urls.forEach((u) => {
        if (isLocalImageUrl(u)) localImages.push(u);
      });
      const interval = Number.isFinite(Number(p.interval)) ? Math.max(1.5, Math.min(12, Number(p.interval))) : 3;
      const radius = Number.isFinite(Number(p.r || p.radius)) ? Math.max(0, Math.min(24, Number(p.r || p.radius))) : (theme.config?.shape.radius ?? 8);
      const W = 640;
      const H = parseRatioHeight(p.ratio, W, '16:9');
      const n = urls.length;
      const totalDur = Number((n * interval).toFixed(2));
      const fadeFrac = Math.min(0.18, 0.45 / totalDur);

      const slides = urls
        .map((u, idx) => {
          const safeSrc = escapeAttr(u);
          if (n === 1) {
            return `<image href="${safeSrc}" xlink:href="${safeSrc}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice" />`;
          }
          const t0 = idx / n;
          const t1 = (idx + 1) / n;
          const kt: number[] = [];
          const vals: number[] = [];
          if (idx === 0) {
            kt.push(0, Math.max(0.01, t1 - fadeFrac), t1, 1);
            vals.push(1, 1, 0, 1);
          } else {
            kt.push(0, Math.max(0.01, t0 - fadeFrac), t0, Math.max(t0 + 0.01, t1 - fadeFrac), t1, 1);
            vals.push(0, 0, 1, 1, 0, 0);
          }
          const ktStr = kt.map((x) => Math.min(1, Math.max(0, x)).toFixed(3)).join(';');
          const valStr = vals.join(';');
          return `<g opacity="${idx === 0 ? 1 : 0}"><image href="${safeSrc}" xlink:href="${safeSrc}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice" /><animate attributeName="opacity" values="${valStr}" keyTimes="${ktStr}" dur="${totalDur}s" repeatCount="indefinite" /></g>`;
        })
        .join('\n    ');

      const dotGap = 16;
      const dotsStartX = W / 2 - ((n - 1) * dotGap) / 2;
      const dots =
        n > 1
          ? urls
              .map((_, idx) => {
                const cx = dotsStartX + idx * dotGap;
                const t0 = idx / n;
                const t1 = (idx + 1) / n;
                const ktStr = idx === 0
                  ? `0;${Math.max(0.01, t1 - 0.01).toFixed(3)};${t1.toFixed(3)};1`
                  : `0;${Math.max(0.01, t0 - 0.01).toFixed(3)};${t0.toFixed(3)};${Math.max(t0 + 0.01, t1 - 0.01).toFixed(3)};${t1.toFixed(3)};1`;
                const valStr = idx === 0 ? '1;1;0.38;1' : '0.38;0.38;1;1;0.38;0.38';
                return `<circle cx="${cx}" cy="${H - 22}" r="4.5" fill="#FFFFFF" opacity="${idx === 0 ? 1 : 0.38}"><animate attributeName="opacity" values="${valStr}" keyTimes="${ktStr}" dur="${totalDur}s" repeatCount="indefinite" /></circle>`;
              })
              .join('\n    ')
          : '';

      const capText = p.caption !== undefined ? p.caption : n > 1 ? `自动轮播 · 每 ${interval} 秒切换` : '';
      const capHtml = capText
        ? `\n  <p style="margin:6px 0 0;font-size:11px;color:${theme.meta.palette.muted};text-align:center;letter-spacing:0.6px;">${leaf(escapeText(capText))}</p>`
        : '';
      out.push(
        `<section style="margin:18px ${padX}px 22px;">\n  <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="100%" style="display:block;border-radius:${radius}px;overflow:hidden;border:1px solid ${theme.meta.palette.divider};">\n    ${slides}\n    ${dots}\n  </svg>${capHtml}\n</section>`
      );
      continue;
    }

    if (block.type === 'expand' && block.urls && block.urls.length > 0) {
      const p = block.params ?? {};
      const padX = theme.config?.typography.sectionPaddingX ?? 0;
      const coverUrl = block.urls[0];
      const detailUrl = block.urls[1] || coverUrl;
      if (isLocalImageUrl(coverUrl)) localImages.push(coverUrl);
      if (detailUrl !== coverUrl && isLocalImageUrl(detailUrl)) localImages.push(detailUrl);
      const W = 640;
      const H1 = parseRatioHeight(p.ratio, W, '16:9');
      const H2 = Math.max(H1 + 100, parseRatioHeight(p.eratio, W, '3:4'));
      const radius = Number.isFinite(Number(p.r || p.radius)) ? Math.max(0, Math.min(24, Number(p.r || p.radius))) : (theme.config?.shape.radius ?? 8);
      const label = p.label || '点击展开查看完整内容 ↓';
      const safeCover = escapeAttr(coverUrl);
      const safeDetail = escapeAttr(detailUrl);
      const safeLabel = escapeText(label);
      const primary = theme.meta.palette.primary;
      const btnW = Math.min(340, Math.max(180, label.length * 16 + 44));
      const btnX = Math.round((W - btnW) / 2);
      const btnY = Math.round(H1 - 58);

      out.push(
        `<section style="margin:18px ${padX}px 22px;">\n  <svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H1}" width="100%" style="display:block;border-radius:${radius}px;overflow:hidden;border:1px solid ${theme.meta.palette.divider};cursor:pointer;">\n    <animate attributeName="viewBox" from="0 0 ${W} ${H1}" to="0 0 ${W} ${H2}" dur="0.45s" begin="click" fill="freeze" />\n    <image href="${safeDetail}" xlink:href="${safeDetail}" x="0" y="0" width="${W}" height="${H2}" preserveAspectRatio="xMidYMid slice" />\n    <g opacity="1">\n      ${detailUrl !== coverUrl ? `<image href="${safeCover}" xlink:href="${safeCover}" x="0" y="0" width="${W}" height="${H1}" preserveAspectRatio="xMidYMid slice" />` : ''}\n      <rect x="0" y="${Math.max(0, H1 - 86)}" width="${W}" height="86" fill="rgba(24,24,27,0.38)" />\n      <rect x="${btnX}" y="${btnY}" width="${btnW}" height="38" rx="19" fill="${primary}" />\n      <text x="${W / 2}" y="${btnY + 24}" text-anchor="middle" fill="#FFFFFF" font-size="14" font-weight="700">${safeLabel}</text>\n      <animate attributeName="opacity" from="1" to="0" dur="0.3s" begin="click" fill="freeze" />\n    </g>\n  </svg>\n</section>`
      );
      continue;
    }

    if (block.type === 'bg_block') {
      const p = block.params ?? {};
      const bgRaw = p.src || p.bg || p.color || theme.meta.palette.primarySoft;
      const bg = /^#[0-9a-fA-F]{3,8}$|^rgba?\([^)]+\)$/.test(bgRaw.trim())
        ? bgRaw.trim()
        : theme.meta.palette.primarySoft;
      const pad = Number.isFinite(Number(p.p || p.pad)) ? Number(p.p || p.pad) : 16;
      const radius = Number.isFinite(Number(p.r || p.radius)) ? Number(p.r || p.radius) : (theme.config?.shape.radius ?? 6);
      const padX = theme.config?.typography.sectionPaddingX ?? 0;
      const bodySize = theme.config?.typography.bodySize ?? 15;
      const lh = theme.config?.typography.lineHeight ?? 1.9;
      const borderPart =
        p.border && /^#[0-9a-fA-F]{3,8}$/.test(p.border.trim()) ? `border:1px solid ${p.border.trim()};` : '';

      const paras = (block.lines ?? []).filter((l) => l.trim().length > 0);
      const pHtml = paras
        .map((lineText, idx) => {
          const pos = src.indexOf(lineText, block.start);
          const base = pos !== -1 ? pos : block.start;
          const trimLead = lineText.length - lineText.trimStart().length;
          const inner = renderFlatInlineHtml(lineText.trim(), base + trimLead, activeRanges, theme, {
            allowBlockVariantsAsInline: true,
          });
          return `<p style="margin:0 0 ${idx === paras.length - 1 ? '0' : '10px'};font-size:${bodySize}px;color:${theme.meta.palette.body};line-height:${lh};text-align:justify;">${inner}</p>`;
        })
        .join('\n  ');
      out.push(
        `<section style="margin:18px ${padX}px 20px;background:${bg};${borderPart}border-radius:${radius}px;padding:${pad}px ${pad + 2}px;">\n  ${pHtml}\n</section>`
      );
      continue;
    }

    if (block.type === 'surround') {
      const p = block.params ?? {};
      const padX = theme.config?.typography.sectionPaddingX ?? 0;
      const mt = Number.isFinite(Number(p.mt)) ? Number(p.mt) : 20;
      const mb = Number.isFinite(Number(p.mb)) ? Number(p.mb) : 22;
      const align = p.align === 'left' || p.align === 'right' ? p.align : 'center';
      // 逐行精准映射源码偏移（修复旧版误用 :::surround[...] 指令行起始位置导致内文标注全部失效的 Bug）
      let searchFrom = block.start;
      const surLines = (block.lines ?? []).filter((l) => l.trim().length > 0);
      const inner = surLines
        .map((lineText) => {
          const found = src.indexOf(lineText, searchFrom);
          const base = found !== -1 ? found : block.start;
          searchFrom = found !== -1 ? found + lineText.length : searchFrom;
          const trimLead = lineText.length - lineText.trimStart().length;
          return renderFlatInlineHtml(lineText.trim(), base + trimLead, activeRanges, theme, {
            allowBlockVariantsAsInline: true,
          });
        })
        .join('<br>');
      const pal = theme.meta.palette;
      const bodySize = theme.config?.typography.bodySize ?? 15;
      const lh = theme.config?.typography.lineHeight ?? 1.9;
      const headingFont = theme.config?.typography.headingFont ?? theme.config?.typography.bodyFont ?? 'sans-serif';

      if (p.left || p.right) {
        // 微信安全左右包围：display:flex 三栏（严禁 position:absolute / float）
        const sideW = /^[0-9.]+(px|%)$/.test(p.w || p.width || '') ? (p.w || p.width)! : '28px';
        if (p.left && isLocalImageUrl(p.left)) localImages.push(p.left);
        if (p.right && isLocalImageUrl(p.right)) localImages.push(p.right);
        const leftNode = p.left
          ? `<section style="flex-shrink:0;width:${sideW};display:flex;align-items:center;justify-content:center;"><span leaf=""><img src="${escapeAttr(p.left)}" alt="" style="width:100%;max-width:100%;height:auto;display:block;"></span></section>`
          : '';
        const rightNode = p.right
          ? `<section style="flex-shrink:0;width:${sideW};display:flex;align-items:center;justify-content:center;"><span leaf=""><img src="${escapeAttr(p.right)}" alt="" style="width:100%;max-width:100%;height:auto;display:block;"></span></section>`
          : '';
        out.push(
          `<section style="margin:${mt}px ${padX}px ${mb}px;display:flex;align-items:center;justify-content:center;gap:12px;">\n  ${leftNode}\n  <section style="flex:1;min-width:0;text-align:${align};">\n    <p style="margin:0;font-size:${bodySize}px;line-height:${lh};color:${pal.title};font-family:${headingFont};font-weight:600;">${inner}</p>\n  </section>\n  ${rightNode}\n</section>`
        );
      } else {
        // 微信安全上下夹击：顶装饰线 + 文字 + 底装饰线
        const imgW = /^[0-9.]+(px|%)$/.test(p.w || p.width || '') ? (p.w || p.width)! : '72%';
        const marginAuto = align === 'left' ? '0 auto 0 0' : align === 'right' ? '0 0 0 auto' : '0 auto';
        if (p.top && isLocalImageUrl(p.top)) localImages.push(p.top);
        if (p.bottom && isLocalImageUrl(p.bottom)) localImages.push(p.bottom);
        const topNode = p.top
          ? `<section style="margin:0 0 10px;text-align:${align};"><span leaf=""><img src="${escapeAttr(p.top)}" alt="" style="width:${imgW};max-width:100%;height:auto;display:block;margin:${marginAuto};"></span></section>`
          : '';
        const bottomNode = p.bottom
          ? `<section style="margin:10px 0 0;text-align:${align};"><span leaf=""><img src="${escapeAttr(p.bottom)}" alt="" style="width:${imgW};max-width:100%;height:auto;display:block;margin:${marginAuto};"></span></section>`
          : '';
        out.push(
          `<section style="margin:${mt}px ${padX}px ${mb}px;text-align:${align};">\n  ${topNode}\n  <p style="margin:0;font-size:${bodySize}px;line-height:${lh};color:${pal.title};font-family:${headingFont};font-weight:600;padding:2px 6px;">${inner}</p>\n  ${bottomNode}\n</section>`
        );
      }
      continue;
    }

    if (block.type === 'placeholder') {
      out.push(theme.renderPlaceholder(block.raw));
      continue;
    }

    if (block.type === 'material' && block.ref) {
      const mat = options.resolveMaterial?.(block.ref) ?? options.materials?.[block.ref];
      if (!mat) {
        out.push(theme.renderPlaceholder(`未找到主题素材：${block.ref}`));
      } else if (mat.kind === 'snippet' && mat.html) {
        out.push(mat.html);
      } else if (mat.kind === 'image' && mat.url) {
        if (isLocalImageUrl(mat.url)) localImages.push(mat.url);
        out.push(theme.renderImage(mat.url, showImageCaption ? mat.description : undefined, /\.gif(\?|#|$)/i.test(mat.url)));
      }
      continue;
    }

    if (block.type === 'list') {
      const itemsHtml = (block.lines ?? []).map((item) => {
        const idx = src.indexOf(item, block.start);
        const base = idx !== -1 ? idx : block.start;
        return renderFlatInlineHtml(item, base, activeRanges, theme);
      });
      out.push(theme.renderList(itemsHtml, Boolean(block.ordered)));
      continue;
    }

    if (block.type === 'blockquote') {
      const inner = renderFlatInlineHtml(block.raw, block.start, activeRanges, theme);
      out.push(theme.renderBlockquote(inner));
      continue;
    }

    if (block.type === 'paragraph') {
      const overlapping = activeRanges.filter((r) => r.end > block.start && r.start < block.end);
      const blockAnns = overlapping.filter(
        (r) => r.variant === 'quote_card' || r.variant === 'conflict_callout'
      );

      // 新规则：独立金句卡 / 冲突焦点框直接在原位置切分替换，绝不重复渲染同一句话两遍
      const pNonWs = Math.max(1, nonWsLength(block.raw));
      let replacedByCard = false;

      if (blockAnns.length > 0) {
        const sortedBlockAnns = [...blockAnns].sort((a, b) => a.start - b.start);
        const primary = [...blockAnns].sort((a, b) => (b.end - b.start) - (a.end - a.start))[0];
        const ovStart = Math.max(block.start, primary.start);
        const ovEnd = Math.min(block.end, primary.end);
        const coverage = nonWsLength(src.slice(ovStart, ovEnd)) / pNonWs;

        if (coverage >= 0.85) {
          // 整段覆盖：直接渲染为块级样式（联动整张卡片的自定义色/底色/字号等，且允许内部叠加行内 keyword 下划线）
          const cardInlineRanges = overlapping.filter(
            (r) => r.kind === 'keyword' || r.variant === 'inline_underline' || r.variant === 'inline_highlight'
          );
          const inner = renderFlatInlineHtml(block.raw, block.start, cardInlineRanges, theme);
          const cardStyle = buildCardStyleOverride(primary);
          const cardOpts: { label?: string; style?: CardStyleOverride } = {};
          if (primary.customLabel !== undefined) cardOpts.label = primary.customLabel;
          if (cardStyle) cardOpts.style = cardStyle;
          if (primary.variant === 'quote_card') {
            out.push(theme.renderQuoteCard(inner, Object.keys(cardOpts).length ? cardOpts : undefined));
          } else {
            out.push(theme.renderConflictCallout(inner, Object.keys(cardOpts).length ? cardOpts : undefined));
          }
          replacedByCard = true;
        } else {
          // 局部句：原地切分为 [前文普通段] → [原位金句/冲突块] → [后文普通段]
          const nonOverlappingAnns: ActiveRange[] = [];
          let lastEnd = block.start;
          for (const ann of sortedBlockAnns) {
            const s = Math.max(block.start, ann.start);
            const e = Math.min(block.end, ann.end);
            if (e <= s || s < lastEnd) continue;
            nonOverlappingAnns.push({ ...ann, start: s, end: e });
            lastEnd = e;
          }

          let cursor = block.start;
          const inlineOnly = overlapping.filter(
            (r) => r.kind === 'keyword' || r.variant === 'inline_underline' || r.variant === 'inline_highlight' || r.variant === 'anchor_bold'
          );
          for (const ann of nonOverlappingAnns) {
            if (ann.start > cursor) {
              const beforeRaw = src.slice(cursor, ann.start).trim();
              if (beforeRaw) {
                const beforeOffset = cursor + src.slice(cursor, ann.start).indexOf(beforeRaw);
                out.push(theme.renderParagraph(renderFlatInlineHtml(beforeRaw, beforeOffset, inlineOnly, theme)));
              }
            }
            const midRaw = src.slice(ann.start, ann.end).trim();
            if (midRaw) {
              const midOffset = ann.start + src.slice(ann.start, ann.end).indexOf(midRaw);
              const cardInlineRanges = overlapping.filter(
                (r) => r.kind === 'keyword' || r.variant === 'inline_underline' || r.variant === 'inline_highlight'
              );
              const cardInner = renderFlatInlineHtml(midRaw, midOffset, cardInlineRanges, theme);
              const cardStyle = buildCardStyleOverride(ann);
              const cardOpts: { label?: string; style?: CardStyleOverride } = {};
              if (ann.customLabel !== undefined) cardOpts.label = ann.customLabel;
              if (cardStyle) cardOpts.style = cardStyle;
              if (ann.variant === 'quote_card') {
                out.push(theme.renderQuoteCard(cardInner, Object.keys(cardOpts).length ? cardOpts : undefined));
              } else {
                out.push(theme.renderConflictCallout(cardInner, Object.keys(cardOpts).length ? cardOpts : undefined));
              }
              extractedCards++;
            }
            cursor = ann.end;
          }
          if (cursor < block.end) {
            const afterRaw = src.slice(cursor, block.end).trim();
            if (afterRaw) {
              const afterOffset = cursor + src.slice(cursor, block.end).indexOf(afterRaw);
              out.push(theme.renderParagraph(renderFlatInlineHtml(afterRaw, afterOffset, inlineOnly, theme)));
            }
          }
          replacedByCard = true;
        }
      }

      if (!replacedByCard) {
        // 原段落完整输出（仅应用行内样式）
        const inner = renderFlatInlineHtml(block.raw, block.start, overlapping, theme);
        out.push(theme.renderParagraph(inner));
      }
    }
  }

  // 尾图（若开启且已配置图片）
  if (showFooterImage && footerImage && footerImage.trim()) {
    const cleanFooter = footerImage.trim();
    if (isLocalImageUrl(cleanFooter)) localImages.push(cleanFooter);
    out.push(
      theme.renderFooterImage
        ? theme.renderFooterImage(cleanFooter, '尾图')
        : theme.renderImage(cleanFooter, undefined, /\.gif(\?|#|$)/i.test(cleanFooter))
    );
  }

  if (showSignature) {
    out.push(theme.renderSignature(options.author ?? '{{作者名}}', options.authorBio ?? '{{一句话简介}}'));
  }

  const html = theme.wrapDocument(out.join('\n'));
  const validation = validateWechatHtml(html, src);

  return {
    html,
    themeId: theme.meta.id,
    title: title || '未命名稿件',
    chapters,
    extractedCards,
    localImages: Array.from(new Set(localImages)),
    validation,
  };
}
