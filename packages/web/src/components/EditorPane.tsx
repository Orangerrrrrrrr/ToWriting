import React, { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { EditorState, RangeSetBuilder, StateEffect, StateField } from '@codemirror/state';
import { Decoration, type DecorationSet, EditorView, WidgetType, keymap, placeholder } from '@codemirror/view';
import { defaultKeymap, history, historyKeymap, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import { markdown as markdownLang } from '@codemirror/lang-markdown';
import { Check, Eye, EyeOff, Highlighter, Redo2, Sparkles, Trash2, Undo2, Wand2, X } from 'lucide-react';
import {
  DEFAULT_STYLE_VARIANT,
  hasMarkdownStructure,
  locateAnnotation,
  normalizePlainTextToMarkdown,
  type AnnotationItem,
  type AnnotationKind,
  type RenderStyleVariant,
} from '@towriting/core';
import { api, fileToDataUrl } from '../lib/api';
import { BG_SWATCHES, InlineStyleControls } from './InlineStyleControls';

export type NoiseMode = 'all' | 'grammar' | 'clean';

export interface EditorHandle {
  insertAtCursor: (text: string) => void;
  jumpToAnnotation: (ann: AnnotationItem) => void;
}

interface EditorPaneProps {
  articleId: string | null;
  value: string;
  annotations: AnnotationItem[];
  vividMode: boolean; // 右栏切到「智能诊断」Tab 时自动点亮荧光底色
  wordCount: number;
  onChange: (nextValue: string) => void;
  onAddAnnotation: (item: Omit<AnnotationItem, 'id'>) => string | void;
  onUpdateAnnotation: (id: string, patch: Partial<AnnotationItem>) => void;
  onAcceptGrammar: (id: string) => void;
  onDismissAnnotation: (id: string) => void;
  onDeleteAnnotation: (id: string) => void;
  onLocalEnhance: () => void;
  onNotify: (msg: string) => void;
}

interface DecorationPayload {
  annotations: AnnotationItem[];
  noiseMode: NoiseMode;
  focusedId: string | null;
}

const setDecorationsEffect = StateEffect.define<DecorationPayload>();

function shortNameFromUrl(url: string): string {
  try {
    const clean = url.split('?')[0].split('#')[0];
    const base = decodeURIComponent(clean.slice(clean.lastIndexOf('/') + 1));
    return base.length > 18 ? base.slice(0, 15) + '…' : base;
  } catch {
    return '图片';
  }
}

class MediaChipWidget extends WidgetType {
  constructor(
    public readonly label: string,
    public readonly meta: string,
    public readonly thumbUrl?: string,
    public readonly swatchColor?: string
  ) {
    super();
  }
  eq(other: MediaChipWidget): boolean {
    return (
      other.label === this.label &&
      other.meta === this.meta &&
      other.thumbUrl === this.thumbUrl &&
      other.swatchColor === this.swatchColor
    );
  }
  toDOM(): HTMLElement {
    const wrap = document.createElement('span');
    wrap.className = 'tw-media-chip';
    wrap.title = '点击展开查看/编辑原始指令';
    if (this.swatchColor) {
      const dot = document.createElement('span');
      dot.style.cssText = `width:14px;height:14px;border-radius:3px;background:${this.swatchColor};border:1px solid rgba(24,24,27,0.22);flex-shrink:0;display:inline-block;`;
      wrap.appendChild(dot);
    } else if (this.thumbUrl) {
      const img = document.createElement('img');
      img.src = this.thumbUrl;
      img.alt = '';
      wrap.appendChild(img);
    }
    const text = document.createElement('span');
    text.textContent = this.label;
    wrap.appendChild(text);
    if (this.meta) {
      const m = document.createElement('span');
      m.className = 'tw-media-chip-meta';
      m.textContent = this.meta;
      wrap.appendChild(m);
    }
    return wrap;
  }
  ignoreEvent(): boolean {
    return false;
  }
}

/**
 * Obsidian Live Preview 风格折叠：
 * 光标不在该行时，把冗长的 ![...](url)、:::img[...]::、:::surround[...]、:::material[...] 折成紧凑胶囊（含缩略图），
 * 光标点击进入该行时自动展开源码，保存/复制/撤销完全无损！
 */
function buildMediaFoldSet(state: EditorState): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const doc = state.doc;
  const cursorHead = state.selection.main.head;
  const cursorLine = doc.lineAt(cursorHead).number;

  for (let ln = 1; ln <= doc.lines; ln++) {
    if (ln === cursorLine) continue;
    const line = doc.line(ln);
    const raw = line.text;
    const trimmed = raw.trim();
    if (!trimmed) continue;

    // 标准 Markdown 图片 ![alt](url)
    const mdImg = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (mdImg) {
      const alt = mdImg[1].trim();
      const url = mdImg[2].trim();
      const label = alt ? `图片 · ${alt.slice(0, 14)}` : `图片 · ${shortNameFromUrl(url)}`;
      builder.add(line.from, line.to, Decoration.replace({ widget: new MediaChipWidget(label, '点击编辑', url) }));
      continue;
    }

    // 自定义尺寸/对齐图片 :::img[url|width=...|align=...]:::
    const customImg = trimmed.match(/^:::img\[([^\]]+)\]:::$/);
    if (customImg) {
      const parts = customImg[1].split('|');
      const url = (parts[0] || '').trim();
      const kv = new Map<string, string>();
      for (const p of parts.slice(1)) {
        const eq = p.indexOf('=');
        if (eq > 0) kv.set(p.slice(0, eq).trim().toLowerCase(), p.slice(eq + 1).trim());
      }
      const w = kv.get('width') || kv.get('w') || '100%';
      const align = kv.get('align') === 'left' ? '左' : kv.get('align') === 'right' ? '右' : '中';
      const cap = kv.get('caption') || '';
      const label = cap ? `图 · ${cap.slice(0, 12)}` : shortNameFromUrl(url);
      builder.add(line.from, line.to, Decoration.replace({ widget: new MediaChipWidget(label, `${w}·${align}`, url) }));
      continue;
    }

    // 包围块开始标记 :::surround[...]
    const sur = trimmed.match(/^:::surround\[([^\]]+)\]$/);
    if (sur) {
      const isLR = /\b(left|right)=/i.test(sur[1]);
      const thumb = (sur[1].match(/(?:top|left)=([^|\]]+)/i) || [])[1];
      const wMatch = sur[1].match(/\bw=([^|\]]+)/i);
      const label = isLR ? '左右包围' : '上下夹击';
      const meta = wMatch ? wMatch[1] : '';
      builder.add(line.from, line.to, Decoration.replace({ widget: new MediaChipWidget(label, meta, thumb) }));
      continue;
    }

    // 背景色块开始标记 :::bg[#FAF3E3|p=16|r=8]
    const bgMatch = trimmed.match(/^:::bg\[([^\]]+)\]$/);
    if (bgMatch) {
      const col = (bgMatch[1].split('|')[0] || '#FAF3E3').replace(/^(bg|color)=/i, '').trim();
      builder.add(line.from, line.to, Decoration.replace({ widget: new MediaChipWidget(`背景块`, col, undefined, col) }));
      continue;
    }

    // 包围/背景块结束标记 :::
    if (trimmed === ':::') {
      builder.add(line.from, line.to, Decoration.replace({ widget: new MediaChipWidget('结束区块', '') }));
      continue;
    }

    // 左右滑动多图 :::swipe[url1|url2|...]:::
    const swipeM = trimmed.match(/^:::swipe\[([^\]]+)\]:::$/);
    if (swipeM) {
      const urls = swipeM[1].split('|').map((s) => s.trim()).filter((s) => s && !/^[a-zA-Z_][a-zA-Z0-9_]*=/.test(s));
      builder.add(line.from, line.to, Decoration.replace({ widget: new MediaChipWidget(`左右滑图 · ${urls.length} 张`, '点击编辑', urls[0]) }));
      continue;
    }

    // 多图自动轮播 :::carousel[url1|url2|...]:::
    const carM = trimmed.match(/^:::carousel\[([^\]]+)\]:::$/);
    if (carM) {
      const urls = carM[1].split('|').map((s) => s.trim()).filter((s) => s && !/^[a-zA-Z_][a-zA-Z0-9_]*=/.test(s));
      const ivMatch = carM[1].match(/\binterval=([^|\]]+)/i);
      builder.add(line.from, line.to, Decoration.replace({ widget: new MediaChipWidget(`自动轮播 · ${urls.length} 张`, ivMatch ? `${ivMatch[1]}s` : 'SVG', urls[0]) }));
      continue;
    }

    // 点击展开图片 :::expand[cover|detail|...]:::
    const expM = trimmed.match(/^:::expand\[([^\]]+)\]:::$/);
    if (expM) {
      const urls = expM[1].split('|').map((s) => s.trim()).filter((s) => s && !/^[a-zA-Z_][a-zA-Z0-9_]*=/.test(s));
      builder.add(line.from, line.to, Decoration.replace({ widget: new MediaChipWidget(`点击展开 · ${urls.length > 1 ? '双图' : '长图'}`, 'SVG', urls[0]) }));
      continue;
    }

    // 素材引用 :::material[theme/id]:::
    const mat = trimmed.match(/^:::material\[([^\]]+)\]:::$/);
    if (mat) {
      const ref = mat[1].trim();
      const shortId = ref.includes('/') ? ref.split('/')[1] : ref;
      builder.add(line.from, line.to, Decoration.replace({ widget: new MediaChipWidget(`素材 · ${shortId}`, '点击编辑') }));
    }
  }
  return builder.finish();
}

const mediaFoldField = StateField.define<DecorationSet>({
  create(state) {
    return buildMediaFoldSet(state);
  },
  update(decos, tr) {
    if (tr.docChanged || tr.selection) {
      return buildMediaFoldSet(tr.state);
    }
    return decos;
  },
  provide: (f) => EditorView.decorations.from(f),
});

function buildDecorationSet(docText: string, payload: DecorationPayload): DecorationSet {
  if (payload.noiseMode === 'clean' || !payload.annotations.length) {
    return Decoration.none;
  }
  const len = docText.length;

  interface RangeHit {
    from: number;
    to: number;
    cls: string;
  }
  const hits: RangeHit[] = [];

  for (const ann of payload.annotations) {
    if (payload.noiseMode === 'grammar' && ann.kind !== 'grammar') continue;
    if (ann.kind === 'grammar' && ann.status !== 'active') continue;
    if (ann.status === 'dismissed') continue;
    const range = locateAnnotation(docText, ann);
    if (!range) continue;
    const from = Math.max(0, Math.min(len, range.start));
    const to = Math.max(from, Math.min(len, range.end));
    if (to <= from) continue;

    const focused = ann.id === payload.focusedId ? ' tw-mark-focused' : '';
    const dim = ann.kind !== 'grammar' && !ann.enabledForLayout ? ' tw-mark-dismissed' : '';
    hits.push({
      from,
      to,
      cls: `tw-mark tw-mark-${ann.kind}${focused}${dim}`,
    });
  }

  if (!hits.length) return Decoration.none;
  const pts = new Set<number>();
  for (const h of hits) {
    pts.add(h.from);
    pts.add(h.to);
  }
  const sortedPts = Array.from(pts).sort((a, b) => a - b);
  const builder = new RangeSetBuilder<Decoration>();

  for (let i = 0; i < sortedPts.length - 1; i++) {
    const s = sortedPts[i];
    const e = sortedPts[i + 1];
    if (e <= s) continue;
    const classes = new Set<string>();
    for (const h of hits) {
      if (h.from <= s && h.to >= e) {
        h.cls.split(/\s+/).forEach((c) => c && classes.add(c));
      }
    }
    if (classes.size > 0) {
      builder.add(s, e, Decoration.mark({ class: Array.from(classes).join(' ') }));
    }
  }
  return builder.finish();
}

const annotationDecoField = StateField.define<DecorationSet>({
  create() {
    return Decoration.none;
  },
  update(decos, tr) {
    for (const eff of tr.effects) {
      if (eff.is(setDecorationsEffect)) {
        return buildDecorationSet(tr.state.doc.toString(), eff.value);
      }
    }
    if (tr.docChanged) {
      return decos.map(tr.changes);
    }
    return decos;
  },
  provide: (f) => EditorView.decorations.from(f),
});

export const EditorPane = React.forwardRef<EditorHandle, EditorPaneProps>(
  (
    {
      articleId,
      value,
      annotations,
      vividMode,
      wordCount,
      onChange,
      onAddAnnotation,
      onUpdateAnnotation,
      onAcceptGrammar,
      onDismissAnnotation,
      onDeleteAnnotation,
      onLocalEnhance,
      onNotify,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const viewRef = useRef<EditorView | null>(null);
    const onChangeRef = useRef(onChange);
    const annotationsRef = useRef(annotations);
    const articleIdRef = useRef(articleId);
    const noiseModeRef = useRef<NoiseMode>('all');

    onChangeRef.current = onChange;
    annotationsRef.current = annotations;
    articleIdRef.current = articleId;

    const [noiseMode, setNoiseMode] = useState<NoiseMode>('all');
    const [canUndo, setCanUndo] = useState(false);
    const [canRedo, setCanRedo] = useState(false);
    const [focusedAnnId, setFocusedAnnId] = useState<string | null>(null);
    const [selectionBar, setSelectionBar] = useState<{
      left: number;
      top: number;
      from: number;
      to: number;
      text: string;
    } | null>(null);
    const [bgPickerOpen, setBgPickerOpen] = useState(false);
    const [customBgHex, setCustomBgHex] = useState('#FEF3C7');
    const [activePopover, setActivePopover] = useState<{
      left: number;
      top: number;
      annId: string;
    } | null>(null);
    const [dragOver, setDragOver] = useState(false);

    noiseModeRef.current = noiseMode;

    const syncHistoryState = (view: EditorView) => {
      setCanUndo(undoDepth(view.state) > 0);
      setCanRedo(redoDepth(view.state) > 0);
    };

    const pushDecorations = (nextAnns: AnnotationItem[], nextMode: NoiseMode, nextFocused: string | null) => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: setDecorationsEffect.of({
          annotations: nextAnns,
          noiseMode: nextMode,
          focusedId: nextFocused,
        }),
      });
    };

    useImperativeHandle(ref, () => ({
      insertAtCursor(text: string) {
        const view = viewRef.current;
        if (!view) return;
        const sel = view.state.selection.main;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: text },
          selection: { anchor: sel.from + text.length },
        });
        syncHistoryState(view);
        view.focus();
      },
      jumpToAnnotation(ann: AnnotationItem) {
        const view = viewRef.current;
        if (!view) return;
        const docText = view.state.doc.toString();
        const range = locateAnnotation(docText, ann);
        if (!range) {
          onNotify('当前正文中未找到该句（可能已被修改）');
          return;
        }
        setFocusedAnnId(ann.id);
        view.dispatch({
          selection: { anchor: range.start, head: range.end },
          effects: EditorView.scrollIntoView(range.start, { y: 'center' }),
        });
        view.focus();
        const coords = view.coordsAtPos(range.start);
        if (coords) {
          setActivePopover({
            left: Math.max(12, Math.min(window.innerWidth - 340, coords.left)),
            top: Math.max(62, Math.min(window.innerHeight - 230, coords.bottom + 8)),
            annId: ann.id,
          });
        }
      },
    }));

    // 初始化 CodeMirror 6 实例
    useEffect(() => {
      if (!containerRef.current) return;

      const handleUpdate = EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          onChangeRef.current(update.state.doc.toString());
        }
        if (update.docChanged || update.transactions.length > 0) {
          syncHistoryState(update.view);
        }
        if (update.selectionSet) {
          const sel = update.state.selection.main;
          if (!sel.empty) {
            const text = update.state.sliceDoc(sel.from, sel.to).trim();
            if (text.length >= 2 && text.length <= 240) {
              const coords = update.view.coordsAtPos(sel.from);
              if (coords) {
                setActivePopover(null);
                setSelectionBar({
                  left: Math.max(12, Math.min(window.innerWidth - 300, coords.left)),
                  top: Math.max(58, coords.top - 44),
                  from: sel.from,
                  to: sel.to,
                  text,
                });
              }
            } else {
              setSelectionBar(null);
            }
          } else {
            setSelectionBar(null);
            setBgPickerOpen(false);
          }
        }
      });

      const handleClick = EditorView.domEventHandlers({
        click: (_event, view) => {
          const sel = view.state.selection.main;
          if (!sel.empty) return false;
          if (noiseModeRef.current === 'clean') {
            setActivePopover(null);
            return false;
          }
          const pos = sel.head;
          const docText = view.state.doc.toString();
          const hit = annotationsRef.current.find((a) => {
            if (noiseModeRef.current === 'grammar' && a.kind !== 'grammar') return false;
            if (a.kind === 'grammar' && a.status !== 'active') return false;
            if (a.status === 'dismissed') return false;
            const r = locateAnnotation(docText, a);
            return Boolean(r && pos >= r.start && pos <= r.end);
          });
          if (hit) {
            const coords = view.coordsAtPos(pos);
            setFocusedAnnId(hit.id);
            if (coords) {
              setActivePopover({
                left: Math.max(12, Math.min(window.innerWidth - 350, coords.left)),
                top: Math.max(62, Math.min(window.innerHeight - 240, coords.bottom + 8)),
                annId: hit.id,
              });
            }
          } else {
            setFocusedAnnId(null);
            setActivePopover(null);
          }
          return false;
        },
        paste: (event, view) => {
          const items = event.clipboardData?.items;
          if (!items) return false;
          if (articleIdRef.current) {
            const imgFile = Array.from(items).find((i) => i.type.startsWith('image/'))?.getAsFile();
            if (imgFile) {
              event.preventDefault();
              void uploadAndInsertImage(view, imgFile);
              return true;
            }
          }
          const plain = event.clipboardData?.getData('text/plain') || '';
          const lines = plain.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim().length > 0);
          const curDoc = view.state.doc.toString().trim();
          const sel = view.state.selection.main;
          const replacingAll = !curDoc || (sel.from === 0 && sel.to === view.state.doc.length);
          if (replacingAll && lines.length >= 2 && !hasMarkdownStructure(plain)) {
            const structured = normalizePlainTextToMarkdown(plain);
            if (structured !== plain.trim()) {
              event.preventDefault();
              view.dispatch({
                changes: { from: sel.from, to: sel.to, insert: structured },
                selection: { anchor: sel.from + structured.length },
              });
              onNotify('已按原文自动识别标题与段落结构（未改任何措辞，点撤销或 Ctrl+Z 可还原）');
              return true;
            }
          }
          return false;
        },
      });

      const state = EditorState.create({
        doc: value,
        extensions: [
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          markdownLang(),
          EditorView.lineWrapping,
          placeholder('直接粘贴公众号文案，或使用 Markdown 开始写作…\n\n插入的图片会自动折叠成简洁胶囊，不影响写作；点击胶囊可展开编辑，Ctrl+Z / 工具栏撤销随时还原。'),
          mediaFoldField,
          annotationDecoField,
          handleUpdate,
          handleClick,
        ],
      });

      const view = new EditorView({
        state,
        parent: containerRef.current,
      });
      viewRef.current = view;
      pushDecorations(annotations, noiseMode, focusedAnnId);
      syncHistoryState(view);

      return () => {
        view.destroy();
        viewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // 外部文档切换 / SSE 更新时同步 CodeMirror 文档（避免输入回环）
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const cur = view.state.doc.toString();
      if (cur !== value) {
        view.dispatch({
          changes: { from: 0, to: cur.length, insert: value },
        });
      }
    }, [value]);

    // 同步装饰器
    useEffect(() => {
      pushDecorations(annotations, noiseMode, focusedAnnId);
    }, [annotations, noiseMode, focusedAnnId, value]);

    async function uploadAndInsertImage(view: EditorView, file: File) {
      const artId = articleIdRef.current;
      if (!artId) return;
      try {
        const dataUrl = await fileToDataUrl(file);
        const res = await api.uploadArticleImage(artId, file.name || 'image.png', dataUrl);
        const imgUrl = res.url || res.src || '';
        const snippet = `\n\n![](${imgUrl})\n\n`;
        const sel = view.state.selection.main;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: snippet },
          selection: { anchor: sel.from + snippet.length },
        });
        syncHistoryState(view);
        onNotify('已插入图片（已自动折叠源码，点击胶囊可展开）');
      } catch (err) {
        onNotify('图片上传失败：' + (err as Error).message);
      }
    }

    const handleUndo = () => {
      const view = viewRef.current;
      if (!view) return;
      undo(view);
      syncHistoryState(view);
      view.focus();
    };

    const handleRedo = () => {
      const view = viewRef.current;
      if (!view) return;
      redo(view);
      syncHistoryState(view);
      view.focus();
    };

    const handleApplyInlineBg = (hex: string) => {
      if (!selectionBar || !viewRef.current) return;
      const docText = viewRef.current.state.doc.toString();
      onAddAnnotation({
        kind: 'highlight',
        quote: selectionBar.text,
        contextBefore: docText.slice(Math.max(0, selectionBar.from - 14), selectionBar.from),
        contextAfter: docText.slice(selectionBar.to, Math.min(docText.length, selectionBar.to + 14)),
        start: selectionBar.from,
        end: selectionBar.to,
        reason: `自定义浅底背景色 ${hex}`,
        status: 'active',
        enabledForLayout: true,
        styleVariant: 'inline_highlight',
        customBg: hex,
        source: 'manual',
        createdAt: new Date().toISOString(),
      });
      setBgPickerOpen(false);
      setSelectionBar(null);
      onNotify(`已给选中文字添加底色 ${hex}`);
    };

    const handleWrapBgBlock = (hex: string) => {
      const view = viewRef.current;
      if (!selectionBar || !view) return;
      const wrapped = `\n:::bg[${hex}|p=16|r=6]\n${selectionBar.text}\n:::\n`;
      view.dispatch({
        changes: { from: selectionBar.from, to: selectionBar.to, insert: wrapped },
        selection: { anchor: selectionBar.from + wrapped.length },
      });
      syncHistoryState(view);
      setBgPickerOpen(false);
      setSelectionBar(null);
      onNotify(`已包裹为纯色背景块 ${hex}（可点击撤销还原）`);
    };

    const handleManualTag = (kind: AnnotationKind) => {
      if (!selectionBar || !viewRef.current) return;
      const docText = viewRef.current.state.doc.toString();
      const contextBefore = docText.slice(Math.max(0, selectionBar.from - 14), selectionBar.from);
      const contextAfter = docText.slice(selectionBar.to, Math.min(docText.length, selectionBar.to + 14));
      let suggestion: string | undefined;
      if (kind === 'grammar') {
        const input = window.prompt(`标为语病「${selectionBar.text}」\n请输入建议替换文字（留空则仅标记）：`, selectionBar.text);
        if (input === null) return;
        suggestion = input.trim() || undefined;
      }
      const newId = onAddAnnotation({
        kind,
        quote: selectionBar.text,
        contextBefore,
        contextAfter,
        start: selectionBar.from,
        end: selectionBar.to,
        reason: kind === 'highlight' ? '手动标记精彩句' : kind === 'conflict' ? '手动标记冲突句' : kind === 'grammar' ? '手动标记语病' : '手动标记关键词',
        suggestion,
        status: 'active',
        enabledForLayout: kind !== 'grammar',
        styleVariant: DEFAULT_STYLE_VARIANT[kind],
        source: 'manual',
        createdAt: new Date().toISOString(),
      });
      setSelectionBar(null);
      onNotify(`已标记为「${kind === 'highlight' ? '精彩句' : kind === 'conflict' ? '冲突句' : kind === 'grammar' ? '语病' : '关键词'}」`);
      return newId;
    };

    const handleOpenCustomStyle = () => {
      if (!selectionBar || !viewRef.current) return;
      const docText = viewRef.current.state.doc.toString();
      const contextBefore = docText.slice(Math.max(0, selectionBar.from - 14), selectionBar.from);
      const contextAfter = docText.slice(selectionBar.to, Math.min(docText.length, selectionBar.to + 14));
      const newId = onAddAnnotation({
        kind: 'highlight',
        quote: selectionBar.text,
        contextBefore,
        contextAfter,
        start: selectionBar.from,
        end: selectionBar.to,
        reason: '单句自定义字号与样式',
        status: 'active',
        enabledForLayout: true,
        styleVariant: 'none',
        source: 'manual',
        createdAt: new Date().toISOString(),
      });
      const left = Math.min(window.innerWidth - 332, Math.max(12, selectionBar.left));
      const top = Math.min(window.innerHeight - 360, Math.max(60, selectionBar.top + 36));
      setBgPickerOpen(false);
      setSelectionBar(null);
      if (typeof newId === 'string') {
        setActivePopover({ annId: newId, left, top });
      }
    };

    const popoverAnn = activePopover ? annotations.find((a) => a.id === activePopover.annId) : null;

    return (
      <section
        className="tw-center-pane"
        onDragOver={(e) => {
          if (e.dataTransfer?.types?.includes('Files')) {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          setDragOver(false);
          const file = Array.from(e.dataTransfer?.files || []).find((f) => f.type.startsWith('image/'));
          if (file && viewRef.current) {
            e.preventDefault();
            void uploadAndInsertImage(viewRef.current, file);
          }
        }}
        style={dragOver ? { outline: '2px dashed var(--klein)', outlineOffset: -4 } : undefined}
      >
        <div className="tw-pane-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <div className="tw-seg" role="group" aria-label="标注降噪开关">
              <button
                className={`tw-seg-btn ${noiseMode === 'all' ? 'active' : ''}`}
                onClick={() => setNoiseMode('all')}
              >
                <Highlighter size={12} /> 全部
              </button>
              <button
                className={`tw-seg-btn ${noiseMode === 'grammar' ? 'active' : ''}`}
                onClick={() => setNoiseMode('grammar')}
              >
                <Eye size={12} /> 语病
              </button>
              <button
                className={`tw-seg-btn ${noiseMode === 'clean' ? 'active' : ''}`}
                onClick={() => setNoiseMode('clean')}
              >
                <EyeOff size={12} /> 纯净
              </button>
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
              <button
                className="tw-btn tw-btn-subtle tw-btn-sm"
                style={{ height: 26, width: 26, padding: 0 }}
                disabled={!canUndo}
                onClick={handleUndo}
                title="撤销上一步 (Ctrl+Z)"
              >
                <Undo2 size={12} />
              </button>
              <button
                className="tw-btn tw-btn-subtle tw-btn-sm"
                style={{ height: 26, width: 26, padding: 0 }}
                disabled={!canRedo}
                onClick={handleRedo}
                title="重做 (Ctrl+Y / Ctrl+Shift+Z)"
              >
                <Redo2 size={12} />
              </button>
            </div>
          </div>

          <div className="tw-editor-meta">
            <button
              className="tw-btn tw-btn-subtle tw-btn-sm"
              style={{ height: 24, padding: '0 7px', fontSize: 11 }}
              title="按原文自动识别标题（# / ##）与空行结构，不改任何用词"
              onClick={() => {
                const view = viewRef.current;
                if (!view) return;
                const cur = view.state.doc.toString();
                if (!cur.trim()) return;
                const next = normalizePlainTextToMarkdown(cur);
                if (next === cur.trim()) {
                  onNotify('当前文稿已具备标题结构，可直接划词标注或点「免 AI 增强」');
                  return;
                }
                view.dispatch({
                  changes: { from: 0, to: cur.length, insert: next },
                });
                syncHistoryState(view);
                onNotify('已整理标题与段落结构（点撤销或 Ctrl+Z 可还原）');
              }}
            >
              <Wand2 size={11} /> 整理结构
            </button>
            <button
              className="tw-btn tw-btn-primary tw-btn-sm"
              style={{ height: 24, padding: '0 7px', fontSize: 11, boxShadow: 'none' }}
              title="无需 AI Key：自动识别结构 + 高信号金句/转折句/数据下划线（绝不改原文一字）"
              onClick={onLocalEnhance}
            >
              <Sparkles size={11} /> 免AI增强
            </button>
            <span className="tw-editor-tech-tag">CM6</span>
            <span>{wordCount} 字</span>
          </div>
        </div>

        <div ref={containerRef} className={`tw-editor-wrap ${vividMode ? 'tw-editor-vivid' : ''}`} />

        {selectionBar && (
          <div style={{ position: 'fixed', left: selectionBar.left, top: selectionBar.top, zIndex: 88 }}>
            <div className="tw-selection-bar" style={{ position: 'relative', left: 0, top: 0 }}>
              <button className="tw-sel-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => handleManualTag('highlight')}>
                <span className="tw-sel-dot" style={{ background: 'var(--hl-lime)' }} /> 精彩句
              </button>
              <button className="tw-sel-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => handleManualTag('conflict')}>
                <span className="tw-sel-dot" style={{ background: 'var(--cf-peach)' }} /> 冲突句
              </button>
              <button className="tw-sel-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => handleManualTag('grammar')}>
                <span className="tw-sel-dot" style={{ background: 'var(--gr-berry)' }} /> 语病
              </button>
              <button className="tw-sel-btn" onMouseDown={(e) => e.preventDefault()} onClick={() => handleManualTag('keyword')}>
                <span className="tw-sel-dot" style={{ background: 'var(--kw-sky)' }} /> 关键词
              </button>
              <button
                className="tw-sel-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setBgPickerOpen((v) => !v)}
                style={bgPickerOpen ? { background: '#2C2C31' } : undefined}
              >
                <span className="tw-sel-dot" style={{ background: customBgHex }} /> 底色
              </button>
              <button
                className="tw-sel-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={handleOpenCustomStyle}
                title="单独调整选中句子的字号、文字色、加粗、斜体、字间距等"
              >
                <span style={{ fontFamily: 'var(--font-display)', fontWeight: 700, fontSize: 12 }}>Aa</span> 样式
              </button>
            </div>

            {bgPickerOpen && (
              <div
                className="tw-popover"
                style={{ position: 'relative', left: 0, top: 6, width: 280, padding: '9px 10px' }}
                onMouseDown={(e) => e.preventDefault()}
              >
                <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
                  选底色（点色块直接给文字上底色）
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                  {BG_SWATCHES.map((sw) => (
                    <button
                      key={sw.color}
                      title={`${sw.label} ${sw.color}`}
                      onClick={() => {
                        setCustomBgHex(sw.color);
                        handleApplyInlineBg(sw.color);
                      }}
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: 5,
                        background: sw.color,
                        border: '1px solid rgba(24,24,27,0.22)',
                        cursor: 'pointer',
                      }}
                    />
                  ))}
                  <input
                    type="color"
                    value={customBgHex}
                    onChange={(e) => setCustomBgHex(e.target.value)}
                    title="自定义取色"
                    style={{ width: 26, height: 24, padding: 0, border: '1px solid var(--rule)', borderRadius: 4, cursor: 'pointer', background: 'none' }}
                  />
                </div>
                <div style={{ display: 'flex', gap: 5 }}>
                  <button
                    className="tw-btn tw-btn-primary tw-btn-sm"
                    style={{ flex: 1, boxShadow: 'none' }}
                    onClick={() => handleApplyInlineBg(customBgHex)}
                  >
                    仅文字底色
                  </button>
                  <button
                    className="tw-btn tw-btn-subtle tw-btn-sm"
                    style={{ flex: 1 }}
                    onClick={() => handleWrapBgBlock(customBgHex)}
                  >
                    整块背景色
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {activePopover && popoverAnn && (
          <div className="tw-popover" style={{ left: activePopover.left, top: activePopover.top, width: 320 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <span
                className={`tw-mini-pill ${
                  popoverAnn.kind === 'highlight'
                    ? 'hl'
                    : popoverAnn.kind === 'conflict'
                      ? 'cf'
                      : popoverAnn.kind === 'grammar'
                        ? 'gr'
                        : 'kw'
                }`}
              >
                {popoverAnn.kind === 'highlight'
                  ? '精彩句'
                  : popoverAnn.kind === 'conflict'
                    ? '冲突句'
                    : popoverAnn.kind === 'grammar'
                      ? '语病提示'
                      : '关键词'}
              </span>
              <div style={{ display: 'flex', gap: 4 }}>
                <button
                  className="tw-btn tw-btn-subtle"
                  style={{ height: 22, width: 22, padding: 0, border: 0 }}
                  title="删除该标注"
                  onClick={() => {
                    onDeleteAnnotation(popoverAnn.id);
                    setActivePopover(null);
                  }}
                >
                  <Trash2 size={11} />
                </button>
                <button
                  className="tw-btn tw-btn-subtle"
                  style={{ height: 22, width: 22, padding: 0, border: 0 }}
                  onClick={() => setActivePopover(null)}
                >
                  <X size={12} />
                </button>
              </div>
            </div>
            <p style={{ margin: '0 0 8px', fontSize: 12, color: 'var(--ink-soft)', lineHeight: 1.55 }}>
              {popoverAnn.reason}
            </p>
            {popoverAnn.kind === 'grammar' ? (
              <>
                {popoverAnn.suggestion && (
                  <div style={{ padding: '6px 8px', background: 'var(--ok-soft)', border: '1px solid #A7F3D0', borderRadius: 5, fontSize: 12, color: '#065F46', marginBottom: 8 }}>
                    改为：<strong>{popoverAnn.suggestion}</strong>
                  </div>
                )}
                <div style={{ display: 'flex', gap: 6 }}>
                  {popoverAnn.suggestion && (
                    <button
                      className="tw-btn tw-btn-primary tw-btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => {
                        onAcceptGrammar(popoverAnn.id);
                        setActivePopover(null);
                      }}
                    >
                      <Check size={12} /> 采纳替换
                    </button>
                  )}
                  <button
                    className="tw-btn tw-btn-subtle tw-btn-sm"
                    onClick={() => {
                      onDismissAnnotation(popoverAnn.id);
                      setActivePopover(null);
                    }}
                  >
                    忽略
                  </button>
                </div>
              </>
            ) : (
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 12, cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={popoverAnn.enabledForLayout}
                      onChange={(e) => onUpdateAnnotation(popoverAnn.id, { enabledForLayout: e.target.checked })}
                    />
                    联动排版
                  </label>
                  <select
                    className="tw-select"
                    style={{ width: 132, height: 26, padding: '0 6px', fontSize: 11.5 }}
                    value={popoverAnn.styleVariant}
                    onChange={(e) =>
                      onUpdateAnnotation(popoverAnn.id, { styleVariant: e.target.value as RenderStyleVariant })
                    }
                  >
                    <option value="quote_card">独立金句卡</option>
                    <option value="conflict_callout">冲突焦点框</option>
                    <option value="inline_highlight">浅底高亮</option>
                    <option value="inline_underline">关键词下划线</option>
                    <option value="anchor_bold">锚点加粗</option>
                    <option value="none">仅标记不排版</option>
                  </select>
                </div>
                <InlineStyleControls
                  ann={popoverAnn}
                  onUpdate={(patch) => onUpdateAnnotation(popoverAnn.id, patch)}
                />
              </div>
            )}
          </div>
        )}

        <div className="tw-editor-footer">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, minWidth: 0, flex: 1, overflow: 'hidden' }}>
            <Sparkles size={11} color="var(--accent)" style={{ flexShrink: 0 }} />
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              图片/线条自动折叠成胶囊 · 点击展开源码 · 支持撤销/重做
            </span>
          </span>
          <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, flexShrink: 0, marginLeft: 10 }}>
            {annotations.filter((a) => a.status !== 'dismissed' && !(a.kind === 'grammar' && a.status === 'accepted')).length} MARKS
          </span>
        </div>
      </section>
    );
  }
);
