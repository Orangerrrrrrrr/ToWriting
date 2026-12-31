import type { PunctuationFix, ValidationIssue, ValidationReport } from './types.js';

const FORBIDDEN_RULES: Array<{ re: RegExp; level: 'error' | 'warning'; code: string; message: string }> = [
  { re: /<style[\s>]/gi, level: 'error', code: 'forbidden-style-tag', message: '<style> 标签会被微信过滤，样式必须内联' },
  { re: /<script[\s>]/gi, level: 'error', code: 'forbidden-script-tag', message: '<script> 标签会被过滤' },
  { re: /<\/?div[\s>]/gi, level: 'error', code: 'forbidden-div-tag', message: '<div> 会被改写，请用 <section>' },
  { re: /<link[\s>]/gi, level: 'error', code: 'forbidden-link-tag', message: '外部 <link>（CSS/字体）会被过滤' },
  { re: /\sclass\s*=/gi, level: 'error', code: 'forbidden-class-attr', message: 'class 属性会被剥离，请用内联 style' },
  { re: /\sid\s*=/gi, level: 'error', code: 'forbidden-id-attr', message: 'id 属性会被剥离' },
  { re: /position\s*:\s*(fixed|absolute|sticky)/gi, level: 'error', code: 'forbidden-position', message: 'position fixed/absolute/sticky 不被支持' },
  { re: /float\s*:/gi, level: 'error', code: 'forbidden-float', message: 'float 不被支持' },
  { re: /@media/gi, level: 'error', code: 'forbidden-media', message: '@media 媒体查询不被支持' },
  { re: /@keyframes/gi, level: 'error', code: 'forbidden-keyframes', message: '@keyframes 动画不被支持' },
  { re: /@import/gi, level: 'error', code: 'forbidden-import', message: '@import 不被支持' },
  { re: /display\s*:\s*grid/gi, level: 'error', code: 'forbidden-grid', message: 'display:grid 不被支持，请用 flex' },
  { re: /var\s*\(\s*--/gi, level: 'error', code: 'forbidden-css-var', message: 'CSS 变量 var(--x) 不被支持，请写死值' },
  { re: /url\s*\(\s*['"]?https?:\/\/[^)]*\.(woff2?|ttf|otf|eot)/gi, level: 'error', code: 'forbidden-ext-font', message: '外部字体不被支持' },
];

const CJK_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/;
const SKIP_TAGS = new Set(['head', 'title', 'style', 'script']);
const CODE_STYLE_RE = /monospace|white-space\s*:\s*pre|courier|consolas|sf mono/i;
const CSS_NON_FUNCTION_RE = /\/\*[\s\S]*?\*\/|url\(\s*(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|(?:\\.|[^)])*)\s*\)|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/gi;
const GRADIENT_BG_RE = /(?:^|;)\s*background(?:-image)?\s*:[^;]*\b(?:repeating-)?(?:linear|radial|conic)-gradient\s*\(/i;

const HALF_TO_FULL: Record<string, string> = {
  ',': '，',
  ';': '；',
  '!': '！',
  '?': '？',
  ':': '：',
};

function isCjk(ch: string | undefined): boolean {
  return Boolean(ch && CJK_RE.test(ch));
}

function isDigitOrAsciiWord(ch: string | undefined): boolean {
  return Boolean(ch && /[A-Za-z0-9]/.test(ch));
}

/**
 * 在 Markdown 原文中生成精准的标点修复建议。
 * 严格豁免：围栏代码块、行内代码、URL、小数(3.5%)、比例(16:9)、时间(10:30)、版本号(v2.0)、英文缩略词(don't)。
 * 绝不静默修改原文，仅返回建议清单供用户一键确认修复。
 */
export function findPunctuationFixes(markdown: string): PunctuationFix[] {
  const fixes: PunctuationFix[] = [];
  const src = markdown;
  const len = src.length;

  // 预计算豁免区间（围栏代码块、行内代码、URL、Markdown 链接目标）
  const masked = new Uint8Array(len);
  const markRange = (s: number, e: number) => {
    for (let i = Math.max(0, s); i < Math.min(len, e); i++) masked[i] = 1;
  };

  // 1) 围栏代码块
  const fenceRe = /```[\s\S]*?```/g;
  let m: RegExpExecArray | null;
  while ((m = fenceRe.exec(src)) !== null) {
    markRange(m.index, m.index + m[0].length);
  }
  // 2) 行内代码
  const inlineCodeRe = /`[^`\n]+`/g;
  while ((m = inlineCodeRe.exec(src)) !== null) {
    markRange(m.index, m.index + m[0].length);
  }
  // 3) URL 与 Markdown 图片/链接 URL 部分
  const mdUrlRe = /!?\[[^\]]*\]\(([^)]+)\)/g;
  while ((m = mdUrlRe.exec(src)) !== null) {
    const parenStart = m.index + m[0].indexOf('(');
    markRange(parenStart, m.index + m[0].length);
  }
  const urlRe = /https?:\/\/[^\s)>\]]+/gi;
  while ((m = urlRe.exec(src)) !== null) {
    markRange(m.index, m.index + m[0].length);
  }
  // 4) 素材与互动图集指令 :::material[...]:: / :::swipe[...]:: / :::carousel[...]:: / :::expand[...]::
  const matRe = /:::(?:material|img|swipe|carousel|expand)\[[^\]]+\]:::/g;
  while ((m = matRe.exec(src)) !== null) {
    markRange(m.index, m.index + m[0].length);
  }
  // 5) 保护 HTML 标签属性（如 <u>、src="..."）
  const tagRe = /<\/?[a-zA-Z][^>]*>/g;
  while ((m = tagRe.exec(src)) !== null) {
    markRange(m.index, m.index + m[0].length);
  }

  let doubleQuoteOpen = true;
  let singleQuoteOpen = true;

  for (let i = 0; i < len; i++) {
    const ch = src[i];
    if (ch === '\n') {
      // 每段重置未闭合引号配对方向，避免跨段连锁翻转
      if (src[i + 1] === '\n') {
        doubleQuoteOpen = true;
        singleQuoteOpen = true;
      }
      continue;
    }
    if (masked[i]) continue;

    const prev = src[i - 1];
    const next = src[i + 1];

    // 紧邻中文的半角 , ; ! ? :
    if (ch in HALF_TO_FULL) {
      // 豁免时间/比例/数字间冒号与逗号（如 10:30, 16:9, 1,000）
      if ((ch === ':' || ch === ',') && isDigitOrAsciiWord(prev) && isDigitOrAsciiWord(next)) {
        continue;
      }
      // 只在左侧是中文，或右侧是中文且左侧不是英文/数字时提示
      const shouldFlag = isCjk(prev) || (isCjk(next) && !isDigitOrAsciiWord(prev));
      if (shouldFlag) {
        const replacement = HALF_TO_FULL[ch];
        const snippet = src.slice(Math.max(0, i - 6), Math.min(len, i + 7)).replace(/\n/g, ' ');
        fixes.push({
          id: `pf-${i}-${ch.charCodeAt(0)}`,
          start: i,
          end: i + 1,
          original: ch,
          replacement,
          context: snippet,
          reason: `中文正文建议使用全角「${replacement}」`,
        });
      }
      continue;
    }

    // 英文直双引号（仅当其前后至少一侧紧邻中文或中文标点）
    if (ch === '"') {
      const touchesCjk =
        isCjk(prev) ||
        isCjk(next) ||
        (prev !== undefined && /[，。！？：；（）「」]/.test(prev)) ||
        (next !== undefined && /[，。！？：；（）「」]/.test(next));
      if (touchesCjk) {
        const replacement = doubleQuoteOpen ? '“' : '”';
        doubleQuoteOpen = !doubleQuoteOpen;
        const snippet = src.slice(Math.max(0, i - 6), Math.min(len, i + 7)).replace(/\n/g, ' ');
        fixes.push({
          id: `pf-${i}-dq`,
          start: i,
          end: i + 1,
          original: ch,
          replacement,
          context: snippet,
          reason: `中文正文建议使用弯引号「${replacement}」`,
        });
      }
      continue;
    }

    // 英文直单引号（豁免英文缩略词 don't / it's / user's）
    if (ch === "'") {
      if (isDigitOrAsciiWord(prev) && isDigitOrAsciiWord(next)) {
        continue;
      }
      const touchesCjk = isCjk(prev) || isCjk(next);
      if (touchesCjk) {
        const replacement = singleQuoteOpen ? '‘' : '’';
        singleQuoteOpen = !singleQuoteOpen;
        const snippet = src.slice(Math.max(0, i - 6), Math.min(len, i + 7)).replace(/\n/g, ' ');
        fixes.push({
          id: `pf-${i}-sq`,
          start: i,
          end: i + 1,
          original: ch,
          replacement,
          context: snippet,
          reason: `中文正文建议使用弯引号「${replacement}」`,
        });
      }
    }
  }

  return fixes;
}

/**
 * 显式应用标点修复列表（逆序替换保证偏移不漂移）。
 */
export function applyPunctuationFixes(markdown: string, fixes: PunctuationFix[]): string {
  if (!fixes.length) return markdown;
  const sorted = [...fixes].sort((a, b) => b.start - a.start);
  let out = markdown;
  for (const fix of sorted) {
    if (out.slice(fix.start, fix.end) === fix.original) {
      out = out.slice(0, fix.start) + fix.replacement + out.slice(fix.end);
    }
  }
  return out;
}

function decodeBasicEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&');
}

interface ParsedTagFrame {
  tag: string;
  isLeaf: boolean;
  isCode: boolean;
}

/**
 * 浏览器与 Node 通用的纯 TS 公众号 HTML 合规校验器。
 */
export function validateWechatHtml(html: string, sourceMarkdown?: string): ValidationReport {
  const issues: ValidationIssue[] = [];

  for (const rule of FORBIDDEN_RULES) {
    rule.re.lastIndex = 0;
    const hits = html.match(rule.re);
    if (hits && hits.length > 0) {
      issues.push({
        level: rule.level,
        code: rule.code,
        message: `${rule.message}（命中 ${hits.length} 处）`,
      });
    }
  }

  // 轻量流式扫描：检查 <span leaf> 包裹、渐变背景与遗漏字符
  const tokenRe = /<!--[\s\S]*?-->|<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*?)?\/?>|[^<]+/g;
  const stack: ParsedTagFrame[] = [];
  let leafDepth = 0;
  let codeDepth = 0;
  let spanLeafCount = 0;
  let gradientCount = 0;
  const unwrapped: string[] = [];

  let tok: RegExpExecArray | null;
  while ((tok = tokenRe.exec(html)) !== null) {
    const raw = tok[0];
    if (raw.startsWith('<!--')) continue;

    if (raw.startsWith('</')) {
      const m = raw.match(/^<\/([a-zA-Z][a-zA-Z0-9-]*)/);
      if (!m) continue;
      const closeTag = m[1].toLowerCase();
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === closeTag) {
          for (let j = i; j < stack.length; j++) {
            if (stack[j].isLeaf) leafDepth--;
            if (stack[j].isCode) codeDepth--;
          }
          stack.splice(i);
          break;
        }
      }
      continue;
    }

    if (raw.startsWith('<')) {
      const m = raw.match(/^<([a-zA-Z][a-zA-Z0-9-]*)/);
      if (!m) continue;
      const tag = m[1].toLowerCase();
      const selfClosing = raw.endsWith('/>') || tag === 'img' || tag === 'br' || tag === 'hr';
      const styleMatch = raw.match(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
      const style = styleMatch ? (styleMatch[1] ?? styleMatch[2] ?? '') : '';

      const inSkip = SKIP_TAGS.has(tag) || stack.some((f) => SKIP_TAGS.has(f.tag));
      if (!inSkip && style) {
        const cleaned = style.replace(CSS_NON_FUNCTION_RE, '');
        if (GRADIENT_BG_RE.test(cleaned)) {
          gradientCount++;
        }
      }

      const isLeaf = tag === 'span' && /\sleaf(?:\s*=|\s|\/?>)/i.test(raw);
      const isCode = CODE_STYLE_RE.test(style);
      if (isLeaf) spanLeafCount++;

      if (!selfClosing) {
        if (isLeaf) leafDepth++;
        if (isCode) codeDepth++;
        stack.push({ tag, isLeaf, isCode });
      }
      continue;
    }

    // 文本节点
    const text = decodeBasicEntities(raw).trim();
    if (!text || !CJK_RE.test(text)) continue;
    if (stack.some((f) => SKIP_TAGS.has(f.tag) || f.tag === 'svg')) continue;
    if (leafDepth === 0) {
      const parent = stack[stack.length - 1]?.tag ?? 'root';
      const snippet = text.slice(0, 22) + (text.length > 22 ? '…' : '');
      unwrapped.push(`「${snippet}」(<${parent}>)`);
    }
  }

  if (gradientCount > 0) {
    issues.push({
      level: 'warning',
      code: 'darkmode-no-gradient',
      message: `${gradientCount} 处渐变背景可能触发微信暗色模式检测，建议改为纯色/rgba 纯色`,
    });
  }

  const hasCjk = CJK_RE.test(html);
  if (hasCjk && spanLeafCount === 0) {
    issues.push({
      level: 'error',
      code: 'missing-span-leaf',
      message: '全文没有任何 <span leaf=""> 包裹——粘贴到公众号后样式会大面积丢失',
    });
  } else if (unwrapped.length > 0) {
    issues.push({
      level: 'warning',
      code: 'partial-unwrapped-leaf',
      message: `${unwrapped.length} 处中文文本未被 <span leaf=""> 包裹`,
      sample: unwrapped.slice(0, 4).join('；'),
    });
  }

  const punctuationFixes = sourceMarkdown ? findPunctuationFixes(sourceMarkdown) : [];
  if (punctuationFixes.length > 0) {
    issues.push({
      level: 'warning',
      code: 'half-width-punctuation',
      message: `正文检测到 ${punctuationFixes.length} 处紧邻中文的半角标点或直引号（已豁免数字/比例/时间/代码/URL）`,
      sample: punctuationFixes.slice(0, 4).map((f) => `「${f.context}」`).join('；'),
    });
  }

  const errorCount = issues.filter((i) => i.level === 'error').length;
  const warningCount = issues.filter((i) => i.level === 'warning').length;

  return {
    ok: errorCount === 0,
    spanLeafCount,
    errorCount,
    warningCount,
    issues,
    punctuationFixes,
  };
}
