import type { AnnotationItem } from './types.js';

export interface TextRange {
  start: number;
  end: number;
}

const CONTEXT_WINDOW = 16;

export function buildContext(text: string, start: number, end: number): { contextBefore: string; contextAfter: string } {
  const safeStart = Math.max(0, start);
  const safeEnd = Math.min(text.length, end);
  return {
    contextBefore: text.slice(Math.max(0, safeStart - CONTEXT_WINDOW), safeStart),
    contextAfter: text.slice(safeEnd, Math.min(text.length, safeEnd + CONTEXT_WINDOW)),
  };
}

function commonSuffixLen(a: string, b: string): number {
  let i = 0;
  const max = Math.min(a.length, b.length);
  while (i < max && a[a.length - 1 - i] === b[b.length - 1 - i]) i++;
  return i;
}

function commonPrefixLen(a: string, b: string): number {
  let i = 0;
  const max = Math.min(a.length, b.length);
  while (i < max && a[i] === b[i]) i++;
  return i;
}

function findAllOccurrences(text: string, needle: string): number[] {
  const hits: number[] = [];
  if (!needle) return hits;
  let from = 0;
  while (from <= text.length - needle.length) {
    const idx = text.indexOf(needle, from);
    if (idx === -1) break;
    hits.push(idx);
    from = idx + 1;
  }
  return hits;
}

/**
 * 容错空白匹配：忽略连续空白与全角/半角空格差异，返回原文字符索引区间。
 */
function findFlexibleMatch(text: string, quote: string): TextRange | null {
  const cleanQuote = quote.replace(/\s+/g, '');
  if (!cleanQuote) return null;

  const chars: string[] = [];
  const indices: number[] = [];
  for (let i = 0; i < text.length; i++) {
    if (!/\s/.test(text[i])) {
      chars.push(text[i]);
      indices.push(i);
    }
  }
  const stripped = chars.join('');
  const pos = stripped.indexOf(cleanQuote);
  if (pos === -1) return null;

  return {
    start: indices[pos],
    end: indices[pos + cleanQuote.length - 1] + 1,
  };
}

/**
 * 用 quote + contextBefore / contextAfter 做确定性消歧定位，彻底避开大模型算错下标。
 */
export function locateAnnotation(text: string, item: Pick<AnnotationItem, 'quote' | 'contextBefore' | 'contextAfter' | 'start' | 'end'>): TextRange | null {
  const quote = item.quote;
  if (!quote) return null;

  // 若已有 start/end 且原文完全吻合，直接复用（零开销）
  if (
    typeof item.start === 'number' &&
    typeof item.end === 'number' &&
    item.start >= 0 &&
    item.end <= text.length &&
    text.slice(item.start, item.end) === quote
  ) {
    return { start: item.start, end: item.end };
  }

  const hits = findAllOccurrences(text, quote);
  if (hits.length === 1) {
    return { start: hits[0], end: hits[0] + quote.length };
  }

  if (hits.length > 1) {
    const before = item.contextBefore ?? '';
    const after = item.contextAfter ?? '';
    let bestIdx = hits[0];
    let bestScore = -1;

    for (const idx of hits) {
      const actualBefore = text.slice(Math.max(0, idx - Math.max(CONTEXT_WINDOW, before.length)), idx);
      const actualAfter = text.slice(idx + quote.length, idx + quote.length + Math.max(CONTEXT_WINDOW, after.length));
      const scoreBefore = before ? commonSuffixLen(actualBefore, before) : 0;
      const scoreAfter = after ? commonPrefixLen(actualAfter, after) : 0;
      const distancePenalty = typeof item.start === 'number' ? Math.abs(idx - item.start) / 10000 : 0;
      const score = scoreBefore + scoreAfter - distancePenalty;
      if (score > bestScore) {
        bestScore = score;
        bestIdx = idx;
      }
    }
    return { start: bestIdx, end: bestIdx + quote.length };
  }

  return findFlexibleMatch(text, quote);
}

export function reconcileAnnotations(text: string, items: AnnotationItem[]): AnnotationItem[] {
  return items.map((item) => {
    const range = locateAnnotation(text, item);
    if (!range) {
      return { ...item, start: undefined, end: undefined };
    }
    const ctx = buildContext(text, range.start, range.end);
    return {
      ...item,
      start: range.start,
      end: range.end,
      contextBefore: item.contextBefore ?? ctx.contextBefore,
      contextAfter: item.contextAfter ?? ctx.contextAfter,
    };
  });
}

/**
 * 采纳语病修改：仅替换被精确锚定的语病区间，并同步重算其余标注偏移。
 */
export function applyGrammarSuggestion(
  text: string,
  items: AnnotationItem[],
  annotationId: string
): { text: string; annotations: AnnotationItem[]; applied: boolean } {
  const target = items.find((a) => a.id === annotationId);
  if (!target || target.kind !== 'grammar' || typeof target.suggestion !== 'string') {
    return { text, annotations: items, applied: false };
  }
  const range = locateAnnotation(text, target);
  if (!range) {
    return { text, annotations: items, applied: false };
  }

  const nextText = text.slice(0, range.start) + target.suggestion + text.slice(range.end);
  const delta = target.suggestion.length - (range.end - range.start);

  const nextAnnotations = items.map((item) => {
    if (item.id === annotationId) {
      return {
        ...item,
        quote: target.suggestion!,
        start: range.start,
        end: range.start + target.suggestion!.length,
        status: 'accepted' as const,
        enabledForLayout: false,
      };
    }
    if (typeof item.start === 'number' && typeof item.end === 'number') {
      if (item.start >= range.end) {
        return { ...item, start: item.start + delta, end: item.end + delta };
      }
      if (item.end > range.start && item.start <= range.start) {
        return { ...item, start: undefined, end: undefined };
      }
    }
    return item;
  });

  return {
    text: nextText,
    annotations: reconcileAnnotations(nextText, nextAnnotations),
    applied: true,
  };
}
