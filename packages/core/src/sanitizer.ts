import type { ThemePalette, ValidationReport } from './types.js';
import { validateWechatHtml } from './validator.js';

export interface SanitizeOptions {
  /** 可选：尝试把原片段中的明显强调色映射为当前主题主色 */
  mapToThemePalette?: ThemePalette;
  /** 将线性/径向渐变回退为首个纯色（避免微信暗色模式警告） */
  flattenGradients?: boolean;
}

export interface SanitizeResult {
  html: string;
  changes: string[];
  validation: ValidationReport;
}

const VOID_TAGS = new Set(['img', 'br', 'hr', 'meta', 'link', 'input', 'source', 'area', 'base', 'col', 'embed', 'param', 'track', 'wbr']);
const CONTAINER_TO_SECTION = new Set(['div', 'article', 'main', 'header', 'footer', 'aside', 'nav', 'figure', 'figcaption']);
const DROP_WITH_CONTENT = new Set(['style', 'script', 'head', 'title', 'noscript', 'iframe']);

function parseColorRgb(val: string): [number, number, number] | null {
  const s = val.trim().toLowerCase();
  const hex6 = s.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  if (hex6) {
    return [parseInt(hex6[1], 16), parseInt(hex6[2], 16), parseInt(hex6[3], 16)];
  }
  const hex3 = s.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
  if (hex3) {
    return [parseInt(hex3[1] + hex3[1], 16), parseInt(hex3[2] + hex3[2], 16), parseInt(hex3[3] + hex3[3], 16)];
  }
  const rgb = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgb) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  }
  return null;
}

function isChromaticAccent(rgb: [number, number, number]): boolean {
  const [r, g, b] = rgb;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const sat = max === 0 ? 0 : (max - min) / max;
  const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  // 排除纯白、纯黑、中性灰
  return sat > 0.22 && lum > 0.1 && lum < 0.96;
}

function isLightColor(rgb: [number, number, number]): boolean {
  const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  return lum > 0.8;
}

function sanitizeStyleValue(
  rawStyle: string,
  options: SanitizeOptions,
  stats: {
    cssCleaned: number;
    gradientsFlattened: number;
    colorsMapped: number;
  }
): string {
  const kept: string[] = [];
  const parts = rawStyle.split(';');
  for (const part of parts) {
    const colon = part.indexOf(':');
    if (colon === -1) continue;
    const prop = part.slice(0, colon).trim().toLowerCase();
    let val = part.slice(colon + 1).trim();
    if (!prop || !val) continue;

    // 移除禁用属性
    if (prop === 'position' && /^(fixed|absolute|sticky)\b/i.test(val)) {
      stats.cssCleaned++;
      continue;
    }
    if (prop === 'float') {
      stats.cssCleaned++;
      continue;
    }
    if (prop === 'display' && /^grid\b/i.test(val)) {
      val = 'flex';
      stats.cssCleaned++;
    }
    if (/var\s*\(\s*--/i.test(val)) {
      stats.cssCleaned++;
      continue;
    }
    if (/@media|@keyframes|@import/i.test(val)) {
      stats.cssCleaned++;
      continue;
    }
    if (/url\s*\(\s*['"]?https?:\/\/[^)]*\.(woff2?|ttf|otf|eot)/i.test(val)) {
      stats.cssCleaned++;
      continue;
    }

    // 渐变转纯色（避免微信暗色模式警告）
    if (
      options.flattenGradients !== false &&
      (prop === 'background' || prop === 'background-image') &&
      /(repeating-)?(linear|radial|conic)-gradient\s*\(/i.test(val)
    ) {
      const firstColor = val.match(/#[0-9a-fA-F]{3,8}|rgba?\([^)]+\)/);
      if (firstColor) {
        val = firstColor[0];
        stats.gradientsFlattened++;
      } else {
        stats.cssCleaned++;
        continue;
      }
    }

    // 可选：主题主色映射（仅替换明显彩色强调色，保护黑白灰可读性）
    if (options.mapToThemePalette) {
      const pal = options.mapToThemePalette;
      const isBg = prop === 'background' || prop === 'background-color';
      val = val.replace(/#[0-9a-fA-F]{3,6}|rgba?\(\s*\d+\s*,\s*\d+\s*,\s*\d+(?:\s*,\s*[\d.]+)?\s*\)/g, (tok) => {
        const rgb = parseColorRgb(tok);
        if (!rgb || !isChromaticAccent(rgb)) return tok;
        stats.colorsMapped++;
        if (isBg && isLightColor(rgb)) {
          return pal.primarySoft;
        }
        return pal.primary;
      });
    }

    kept.push(`${prop}:${val}`);
  }
  return kept.join(';');
}

function cleanOpeningAttributes(
  rawTag: string,
  tagName: string,
  options: SanitizeOptions,
  stats: {
    attrsRemoved: number;
    cssCleaned: number;
    gradientsFlattened: number;
    colorsMapped: number;
  }
): { attrs: string; isLeaf: boolean } {
  const attrStr = rawTag
    .replace(/^<[a-zA-Z][a-zA-Z0-9-]*/, '')
    .replace(/\/?>$/, '');

  const attrRe = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  const kept: string[] = [];
  let isLeaf = false;
  let m: RegExpExecArray | null;

  while ((m = attrRe.exec(attrStr)) !== null) {
    const name = m[1].toLowerCase();
    const val = m[2] ?? m[3] ?? m[4] ?? '';

    if (name === 'leaf' && tagName === 'span') {
      isLeaf = true;
      kept.push('leaf=""');
      continue;
    }

    // 剥离微信禁用属性与事件处理器
    if (
      name === 'class' ||
      name === 'id' ||
      name === 'contenteditable' ||
      name === 'draggable' ||
      name.startsWith('on') ||
      name.startsWith('data-')
    ) {
      stats.attrsRemoved++;
      continue;
    }

    if (name === 'style') {
      const cleaned = sanitizeStyleValue(val, options, stats);
      if (cleaned) kept.push(`style="${cleaned.replace(/"/g, '&quot;')}"`);
      continue;
    }

    // 只保留常用安全属性
    if (
      name === 'src' ||
      name === 'alt' ||
      name === 'href' ||
      name === 'width' ||
      name === 'height' ||
      name === 'colspan' ||
      name === 'rowspan' ||
      name === 'viewbox' ||
      name === 'xmlns' ||
      name === 'fill' ||
      name === 'stroke' ||
      name === 'stroke-width' ||
      name === 'd' ||
      name === 'cx' ||
      name === 'cy' ||
      name === 'r' ||
      name === 'x' ||
      name === 'y' ||
      name === 'x1' ||
      name === 'y1' ||
      name === 'x2' ||
      name === 'y2' ||
      name === 'points'
    ) {
      if (name === 'href' && /^\s*javascript:/i.test(val)) {
        stats.attrsRemoved++;
        continue;
      }
      const attrName = name === 'viewbox' ? 'viewBox' : name === 'stroke-width' ? 'stroke-width' : name;
      kept.push(`${attrName}="${val.replace(/"/g, '&quot;')}"`);
    } else {
      stats.attrsRemoved++;
    }
  }

  return { attrs: kept.length ? ' ' + kept.join(' ') : '', isLeaf };
}

/**
 * 外部公众号 / 135 编辑器 HTML 清洗导入器（纯 TS，前后端通用）。
 * - 移除 <style>/<script>/<link>/注释/class/id/on* 事件
 * - <div> 等语义块统一转为 <section>
 * - 清洗禁用 CSS（position:fixed|absolute|sticky、float、grid、var(--x)、@media、外链字体）
 * - 渐变背景可选扁平为纯色（避免微信暗色模式警告）
 * - 补全未包裹的 <span leaf="">
 * - 可选映射主色到当前主题
 * - 最终运行 validateWechatHtml() 返回完整体检报告
 */
export function sanitizeWechatHtml(rawHtml: string, options: SanitizeOptions = {}): SanitizeResult {
  const stats = {
    tagsDropped: 0,
    convertedToSection: 0,
    attrsRemoved: 0,
    cssCleaned: 0,
    gradientsFlattened: 0,
    leafWrapped: 0,
    colorsMapped: 0,
  };

  let src = String(rawHtml || '').trim();
  // 移除注释与危险块标签（含内容）
  src = src.replace(/<!--[\s\S]*?-->/g, () => {
    stats.tagsDropped++;
    return '';
  });
  for (const tag of DROP_WITH_CONTENT) {
    const re = new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}>`, 'gi');
    src = src.replace(re, () => {
      stats.tagsDropped++;
      return '';
    });
  }
  // 移除自闭合 <link> / <meta>
  src = src.replace(/<(link|meta)\b[^>]*\/?>/gi, () => {
    stats.tagsDropped++;
    return '';
  });

  const tokenRe = /<\/?[a-zA-Z][a-zA-Z0-9-]*(?:\s+[^<>]*?)?\/?>|[^<]+/g;
  const out: string[] = [];
  let leafDepth = 0;
  let svgDepth = 0;
  const stack: Array<{ tag: string; isLeaf: boolean; isSvg: boolean }> = [];

  let tok: RegExpExecArray | null;
  while ((tok = tokenRe.exec(src)) !== null) {
    const raw = tok[0];

    // 闭合标签
    if (raw.startsWith('</')) {
      const m = raw.match(/^<\/([a-zA-Z][a-zA-Z0-9-]*)/);
      if (!m) continue;
      let tag = m[1].toLowerCase();
      if (CONTAINER_TO_SECTION.has(tag)) tag = 'section';
      if (tag === 'font') tag = 'span';
      if (VOID_TAGS.has(tag)) continue;

      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].tag === tag) {
          for (let j = i; j < stack.length; j++) {
            if (stack[j].isLeaf) leafDepth--;
            if (stack[j].isSvg) svgDepth--;
          }
          stack.splice(i);
          break;
        }
      }
      out.push(`</${tag}>`);
      continue;
    }

    // 开始标签
    if (raw.startsWith('<')) {
      const m = raw.match(/^<([a-zA-Z][a-zA-Z0-9-]*)/);
      if (!m) continue;
      const origTag = m[1].toLowerCase();
      let tag = origTag;
      if (CONTAINER_TO_SECTION.has(tag)) {
        tag = 'section';
        stats.convertedToSection++;
      } else if (tag === 'font') {
        tag = 'span';
      }

      const selfClosing = raw.endsWith('/>') || VOID_TAGS.has(tag);
      const { attrs, isLeaf } = cleanOpeningAttributes(raw, tag, options, stats);
      const isSvg = tag === 'svg';

      if (selfClosing) {
        out.push(VOID_TAGS.has(tag) ? `<${tag}${attrs}>` : `<${tag}${attrs} />`);
      } else {
        if (isLeaf) leafDepth++;
        if (isSvg) svgDepth++;
        stack.push({ tag, isLeaf, isSvg });
        out.push(`<${tag}${attrs}>`);
      }
      continue;
    }

    // 文本节点
    if (!raw) continue;
    if (svgDepth > 0 || leafDepth > 0 || !raw.trim()) {
      out.push(raw);
    } else {
      out.push(`<span leaf="">${raw}</span>`);
      stats.leafWrapped++;
    }
  }

  // 自动闭合未收口的标签
  while (stack.length > 0) {
    const frame = stack.pop()!;
    out.push(`</${frame.tag}>`);
  }

  let html = out.join('').trim();
  // 若片段没有顶层 <section> 包裹，包一层干净 <section>
  if (html && !/^<section\b/i.test(html)) {
    html = `<section style="margin:16px 0;">\n${html}\n</section>`;
  }

  const changes: string[] = [];
  if (stats.tagsDropped > 0) changes.push(`移除禁用标签/注释 ${stats.tagsDropped} 处`);
  if (stats.convertedToSection > 0) changes.push(`<div> 等容器转为 <section> ${stats.convertedToSection} 处`);
  if (stats.attrsRemoved > 0) changes.push(`剥离禁用属性（class/id/on*/data-*）${stats.attrsRemoved} 处`);
  if (stats.cssCleaned > 0) changes.push(`清理不兼容 CSS（position/float/grid/var）${stats.cssCleaned} 处`);
  if (stats.gradientsFlattened > 0) changes.push(`渐变背景回退为纯色 ${stats.gradientsFlattened} 处`);
  if (stats.leafWrapped > 0) changes.push(`补全 <span leaf=""> 包裹 ${stats.leafWrapped} 处`);
  if (stats.colorsMapped > 0) changes.push(`映射强调色到当前主题 ${stats.colorsMapped} 处`);

  const validation = validateWechatHtml(html);
  return { html, changes, validation };
}
