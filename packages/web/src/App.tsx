import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  applyGrammarSuggestion,
  applyPunctuationFixes,
  cloneThemeConfig,
  compileArticleToWechatHtml,
  countArticleWords,
  detectLocalHighlights,
  listThemeConfigs,
  listThemes,
  normalizePlainTextToMarkdown,
  reconcileAnnotations,
  syncCustomThemes,
  type AnnotationItem,
  type ArticleDocument,
  type ArticleMeta,
  type ArticleSummary,
  type MaterialItem,
  type PublicAppConfig,
  type ThemeConfig,
  type ThemeMetadata,
} from '@towriting/core';
import { api, fileToBase64 } from './lib/api';
import { copyPlainText, copyWechatRichHtml } from './lib/clipboard';
import { TopBar } from './components/TopBar';
import { LeftSidebar } from './components/LeftSidebar';
import { EditorPane, type EditorHandle } from './components/EditorPane';
import { RightPane } from './components/RightPane';
import { SettingsModal } from './components/SettingsModal';
import { IllustrationModal } from './components/IllustrationModal';
import { SplashScreen } from './components/SplashScreen';
import { ImageHandoffDrawer } from './components/ImageHandoffDrawer';
import { prepareWechatHtmlWithSlots, type ImageSlotItem } from './lib/image-handoff';

const SPLASH_SESSION_KEY = 'towriting:splash-shown';
const PANE_SIZES_KEY = 'towriting:pane-sizes';
const MIN_LEFT_W = 188;
const MAX_LEFT_W = 480;
const MIN_RIGHT_W = 280;
const MIN_CENTER_W = 260;

function getDefaultPaneWidths(): { left: number; right: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  if (vw <= 980) return { left: 192, right: 330 };
  if (vw <= 1360) return { left: 228, right: 400 };
  return { left: 268, right: 460 };
}

function loadSavedPaneWidths(): { left: number; right: number } {
  const fallback = getDefaultPaneWidths();
  try {
    const raw = window.localStorage.getItem(PANE_SIZES_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<{ left: number; right: number }>;
    const left =
      typeof parsed.left === 'number' && Number.isFinite(parsed.left)
        ? Math.min(MAX_LEFT_W, Math.max(MIN_LEFT_W, Math.round(parsed.left)))
        : fallback.left;
    const right =
      typeof parsed.right === 'number' && Number.isFinite(parsed.right)
        ? Math.max(MIN_RIGHT_W, Math.round(parsed.right))
        : fallback.right;
    return { left, right };
  } catch {
    return fallback;
  }
}

export const App: React.FC = () => {
  const editorRef = useRef<EditorHandle>(null);
  const saveTimerRef = useRef<number | null>(null);
  const ignoreSseUntilRef = useRef<number>(0);

  const [themes, setThemes] = useState<ThemeMetadata[]>(() => listThemes());
  const [themeConfigs, setThemeConfigs] = useState<ThemeConfig[]>(() => listThemeConfigs());
  const [draftTheme, setDraftTheme] = useState<ThemeConfig | null>(null);
  const [isThemeDirty, setIsThemeDirty] = useState(false);

  const [articles, setArticles] = useState<ArticleSummary[]>([]);
  const [activeDoc, setActiveDoc] = useState<ArticleDocument | null>(null);
  const [markdown, setMarkdown] = useState('');
  const [annotations, setAnnotations] = useState<AnnotationItem[]>([]);
  const [activeThemeId, setActiveThemeId] = useState('kepu-plain');
  const [materials, setMaterials] = useState<MaterialItem[]>([]);
  const [config, setConfig] = useState<PublicAppConfig | null>(null);
  const [mcpEntry, setMcpEntry] = useState('');

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [paneWidths, setPaneWidths] = useState<{ left: number; right: number }>(() => loadSavedPaneWidths());
  const [draggingSplit, setDraggingSplit] = useState<'left' | 'right' | null>(null);
  const workspaceRef = useRef<HTMLElement>(null);
  const [rightTab, setRightTab] = useState<'preview' | 'diagnostics'>('preview');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [illustrationsOpen, setIllustrationsOpen] = useState(false);
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem(SPLASH_SESSION_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const [splashKey, setSplashKey] = useState(0);
  const [handoffSlots, setHandoffSlots] = useState<ImageSlotItem[] | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'offline'>('saved');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  }, []);

  const applyThemePayload = useCallback((nextThemes?: ThemeMetadata[], nextConfigs?: ThemeConfig[]) => {
    const safeConfigs = Array.isArray(nextConfigs) && nextConfigs.length > 0 ? nextConfigs : listThemeConfigs();
    const safeThemes =
      Array.isArray(nextThemes) && nextThemes.length > 0
        ? nextThemes
        : safeConfigs.map((c) => ({
            id: c.id,
            name: c.name,
            englishName: c.englishName,
            description: c.description,
            scenes: c.scenes,
            palette: c.palette,
            readonly: c.readonly,
            source: c.readonly ? ('builtin' as const) : ('json' as const),
          }));
    syncCustomThemes(safeConfigs.filter((t) => !t.readonly));
    setThemes(safeThemes);
    setThemeConfigs(safeConfigs);
  }, []);

  const refreshThemes = useCallback(async () => {
    try {
      const res = await api.getThemes();
      applyThemePayload(res.themes, res.themeConfigs);
    } catch {
      // ignore transient
    }
  }, [applyThemePayload]);

  const loadArticlesList = useCallback(async (preferredId?: string) => {
    const res = await api.listArticles();
    setArticles(res.articles);
    const targetId = preferredId ?? res.articles[0]?.id;
    if (targetId) {
      const docRes = await api.getArticle(targetId);
      setActiveDoc(docRes.article);
      setMarkdown(docRes.article.markdown);
      setAnnotations(docRes.article.annotations);
      setActiveThemeId(docRes.article.meta.themeId || 'kepu-plain');
    }
  }, []);

  const refreshMaterials = useCallback(async () => {
    try {
      const res = await api.listMaterials();
      setMaterials(res.materials);
    } catch {
      // ignore transient
    }
  }, []);

  // 初始化加载（分通道容错，避免单个接口异常阻断设置与工作台）
  useEffect(() => {
    void (async () => {
      try {
        const cfgRes = await api.getConfig();
        setConfig(cfgRes.config);
        setMcpEntry(cfgRes.mcpEntry);
      } catch (err) {
        setSaveState('offline');
        notify('连接本地服务失败：' + (err as Error).message);
      }
      try {
        const themesRes = await api.getThemes();
        applyThemePayload(themesRes.themes, themesRes.themeConfigs);
        if (!Array.isArray(themesRes.themeConfigs)) {
          notify('检测到旧版后台服务仍在运行，请重启 ToWriting 服务以启用二期全部功能');
        }
      } catch {
        // 保留内置默认主题兜底
      }
      try {
        await Promise.all([loadArticlesList(), refreshMaterials()]);
      } catch (err) {
        setSaveState('offline');
        notify('加载本地稿件失败：' + (err as Error).message);
      }
    })();
  }, [applyThemePayload, loadArticlesList, refreshMaterials, notify]);

  const activeThemeConfig = useMemo<ThemeConfig>(() => {
    return (
      themeConfigs.find((t) => t.id === activeThemeId) ??
      themeConfigs.find((t) => t.id === 'kepu-plain') ??
      themeConfigs[0]
    );
  }, [themeConfigs, activeThemeId]);

  const effectiveDraftTheme = useMemo<ThemeConfig>(() => {
    if (draftTheme && draftTheme.id === activeThemeConfig.id) return draftTheme;
    if (activeDoc?.meta.themeOverride) return activeDoc.meta.themeOverride;
    return activeThemeConfig;
  }, [draftTheme, activeThemeConfig, activeDoc?.meta.themeOverride]);

  const hasArticleOverride = Boolean(activeDoc?.meta.themeOverride);

  // SSE 热监听（MCP 推送 / 外部变动即时刷新）
  useEffect(() => {
    const es = new EventSource('/api/events');
    es.addEventListener('message', (ev) => {
      try {
        const data = JSON.parse(ev.data) as {
          type: string;
          articleId?: string;
          source?: string;
        };
        if (Date.now() < ignoreSseUntilRef.current && data.source === 'web') return;
        if (data.type === 'materials_updated') {
          void refreshMaterials();
          return;
        }
        if (data.type === 'themes_updated') {
          void refreshThemes();
          return;
        }
        if (data.type === 'article_created' || data.type === 'article_deleted') {
          void api.listArticles().then((r) => setArticles(r.articles));
          return;
        }
        if (data.type === 'article_updated' && data.source !== 'web') {
          void api.listArticles().then((r) => setArticles(r.articles));
          if (data.articleId && activeDoc && data.articleId === activeDoc.meta.id) {
            void api.getArticle(data.articleId).then((r) => {
              setActiveDoc(r.article);
              setMarkdown(r.article.markdown);
              setAnnotations(r.article.annotations);
              setActiveThemeId(r.article.meta.themeId);
              notify(data.source === 'mcp' ? '已收到 MCP 推送并实时刷新' : '稿件已从外部更新');
            });
          }
        }
      } catch {
        // ignore parse noise
      }
    });
    es.onerror = () => {
      setSaveState('offline');
    };
    return () => es.close();
  }, [activeDoc, notify, refreshMaterials, refreshThemes]);

  // 实时保存（防抖 450ms）
  const persistArticle = useCallback(
    async (
      docId: string,
      nextMarkdown: string,
      nextAnns: AnnotationItem[],
      nextThemeId: string,
      metaPatch?: Partial<
        Pick<ArticleMeta, 'author' | 'authorBio' | 'headerImage' | 'footerImage' | 'layout' | 'themeOverride'>
      >
    ) => {
      setSaveState('saving');
      ignoreSseUntilRef.current = Date.now() + 900;
      try {
        const res = await api.updateArticle(docId, {
          markdown: nextMarkdown,
          annotations: nextAnns,
          meta: { themeId: nextThemeId, ...(metaPatch || {}) },
        });
        setActiveDoc(res.article);
        setSaveState('saved');
        const listRes = await api.listArticles();
        setArticles(listRes.articles);
      } catch (err) {
        setSaveState('offline');
        notify('自动保存失败：' + (err as Error).message);
      }
    },
    [notify]
  );

  const scheduleSave = useCallback(
    (
      nextMd: string,
      nextAnns: AnnotationItem[],
      nextThemeId: string,
      metaPatch?: Partial<
        Pick<ArticleMeta, 'author' | 'authorBio' | 'headerImage' | 'footerImage' | 'layout' | 'themeOverride'>
      >
    ) => {
      if (!activeDoc) return;
      setSaveState('dirty');
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      const id = activeDoc.meta.id;
      saveTimerRef.current = window.setTimeout(() => {
        void persistArticle(id, nextMd, nextAnns, nextThemeId, metaPatch);
      }, 450);
    },
    [activeDoc, persistArticle]
  );

  // 0ms 本地确定性编译预览 + 实时合规校验
  const materialMap = useMemo(() => {
    const map: Record<string, MaterialItem> = {};
    for (const m of materials) {
      map[`${m.themeId}/${m.id}`] = m;
    }
    return map;
  }, [materials]);

  const effectiveDensity = activeDoc?.meta.layout?.density ?? effectiveDraftTheme.density ?? 'editorial';
  const effectiveModules = useMemo(() => {
    const d = effectiveDraftTheme.defaults;
    const l = activeDoc?.meta.layout;
    return {
      showCover: l?.showCover ?? d.showCover ?? true,
      showIntroQuote: l?.showIntroQuote ?? d.showIntroQuote ?? true,
      showToc: l?.showToc ?? d.showToc ?? true,
      showSignature: l?.showSignature ?? d.showSignature ?? true,
    };
  }, [activeDoc?.meta.layout, effectiveDraftTheme.defaults]);

  const compileResult = useMemo(() => {
    const meta = activeDoc?.meta;
    return compileArticleToWechatHtml(markdown, annotations, {
      themeId: activeThemeId,
      themeConfigOverride: isThemeDirty || hasArticleOverride ? effectiveDraftTheme : undefined,
      density: meta?.layout?.density,
      author: meta?.author ?? config?.defaultAuthor ?? 'ToWriting 作者',
      authorBio: meta?.authorBio ?? config?.defaultAuthorBio ?? '专注于高质量内容创作与排版观察',
      headerImage: meta?.headerImage,
      footerImage: meta?.footerImage,
      showCover: meta?.layout?.showCover,
      showHeaderImage: meta?.layout?.showHeaderImage,
      showFooterImage: meta?.layout?.showFooterImage,
      showIntroQuote: meta?.layout?.showIntroQuote,
      showToc: meta?.layout?.showToc,
      showSignature: meta?.layout?.showSignature,
      showImageCaption: meta?.layout?.showImageCaption,
      materials: materialMap,
    });
  }, [markdown, annotations, activeThemeId, activeDoc, config, materialMap, isThemeDirty, effectiveDraftTheme]);

  const wordCount = useMemo(() => countArticleWords(markdown), [markdown]);

  // 交互处理
  const handleSelectArticle = async (id: string) => {
    try {
      const res = await api.getArticle(id);
      setActiveDoc(res.article);
      setMarkdown(res.article.markdown);
      setAnnotations(res.article.annotations);
      setActiveThemeId(res.article.meta.themeId || 'kepu-plain');
      setDraftTheme(null);
      setIsThemeDirty(false);
      setSaveState('saved');
    } catch (err) {
      notify('加载稿件失败：' + (err as Error).message);
    }
  };

  const handleCreateArticle = async () => {
    try {
      const res = await api.createArticle({ themeId: activeThemeId });
      const listRes = await api.listArticles();
      setArticles(listRes.articles);
      setActiveDoc(res.article);
      setMarkdown(res.article.markdown);
      setAnnotations(res.article.annotations);
      setActiveThemeId(res.article.meta.themeId);
      setSaveState('saved');
      notify('已新建稿件');
    } catch (err) {
      notify('新建失败：' + (err as Error).message);
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const contentBase64 = await fileToBase64(file);
      const res = await api.importDraft(file.name, contentBase64, activeThemeId);
      const listRes = await api.listArticles();
      setArticles(listRes.articles);
      setActiveDoc(res.article);
      setMarkdown(res.article.markdown);
      setAnnotations(res.article.annotations);
      notify(`已导入「${res.article.meta.title}」`);
    } catch (err) {
      notify('导入失败：' + (err as Error).message);
    }
  };

  const handleDeleteArticle = async (id: string) => {
    try {
      await api.deleteArticle(id);
      const listRes = await api.listArticles();
      setArticles(listRes.articles);
      if (activeDoc?.meta.id === id) {
        const nextId = listRes.articles[0]?.id;
        if (nextId) {
          await handleSelectArticle(nextId);
        } else {
          setActiveDoc(null);
          setMarkdown('');
          setAnnotations([]);
        }
      }
      notify('已删除稿件');
    } catch (err) {
      notify('删除失败：' + (err as Error).message);
    }
  };

  const handleMarkdownChange = (nextVal: string) => {
    setMarkdown(nextVal);
    scheduleSave(nextVal, annotations, activeThemeId);
  };

  const handleSelectTheme = (themeId: string) => {
    const hadOverride = Boolean(activeDoc?.meta.themeOverride);
    const nextName = themes.find((t) => t.id === themeId)?.name || themeId;
    setActiveThemeId(themeId);
    setDraftTheme(null);
    setIsThemeDirty(false);
    if (activeDoc) {
      const nextMeta: ArticleMeta = { ...activeDoc.meta, themeId };
      delete nextMeta.themeOverride;
      setActiveDoc({ ...activeDoc, meta: nextMeta });
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
      setSaveState('saving');
      ignoreSseUntilRef.current = Date.now() + 900;
      void api
        .updateArticle(activeDoc.meta.id, {
          markdown,
          annotations,
          meta: { themeId, themeOverride: null },
        })
        .then((res) => {
          setActiveDoc(res.article);
          setSaveState('saved');
          void api.listArticles().then((l) => setArticles(l.articles));
        })
        .catch(() => setSaveState('offline'));
      if (hadOverride) {
        notify(`已切换为「${nextName}」（已清除本文独立微调覆盖）`);
      }
    }
  };

  const handleUpdateArticleMeta = (
    patch: Partial<
      Pick<ArticleMeta, 'author' | 'authorBio' | 'headerImage' | 'footerImage' | 'layout' | 'themeOverride'>
    >
  ) => {
    if (!activeDoc) return;
    const nextMeta: ArticleMeta = {
      ...activeDoc.meta,
      ...patch,
      layout: patch.layout ? { ...(activeDoc.meta.layout ?? {}), ...patch.layout } : activeDoc.meta.layout,
    };
    setActiveDoc({ ...activeDoc, meta: nextMeta });
    scheduleSave(markdown, annotations, activeThemeId, patch);
  };

  const handleApplyArticleOverride = (cfg: ThemeConfig) => {
    handleUpdateArticleMeta({ themeOverride: cfg });
    setDraftTheme(null);
    setIsThemeDirty(false);
    notify('已保存为本文独立排版（不影响其他文章）');
  };

  const handleClearArticleOverride = () => {
    if (!activeDoc) return;
    const nextMeta: ArticleMeta = { ...activeDoc.meta };
    delete nextMeta.themeOverride;
    setActiveDoc({ ...activeDoc, meta: nextMeta });
    setDraftTheme(null);
    setIsThemeDirty(false);
    // 发送 null 通知服务端显式清除 themeOverride
    void api.updateArticle(activeDoc.meta.id, {
      markdown,
      annotations,
      meta: { themeOverride: null },
    });
    notify('已恢复为全局主题默认排版');
  };

  // 主题微调 CRUD
  const handleSaveTheme = async (cfg: ThemeConfig) => {
    try {
      const res = await api.updateTheme(cfg.id, cfg);
      applyThemePayload(res.themes, res.themeConfigs);
      setDraftTheme(null);
      setIsThemeDirty(false);
      notify(`已保存主题「${res.theme.name}」到 data/themes/${res.theme.id}.json`);
    } catch (err) {
      notify('保存主题失败：' + (err as Error).message);
    }
  };

  const handleImportTheme = async (cfg: ThemeConfig) => {
    const uniqueId = themeConfigs.some((t) => t.id === cfg.id)
      ? `${cfg.id}-${Date.now().toString(36).slice(-4)}`
      : cfg.id;
    const nextCfg: ThemeConfig = { ...cfg, id: uniqueId, readonly: false };
    const res = await api.createTheme(nextCfg);
    applyThemePayload(res.themes, res.themeConfigs);
    setActiveThemeId(res.theme.id);
    setDraftTheme(null);
    setIsThemeDirty(false);
    scheduleSave(markdown, annotations, res.theme.id);
  };

  const handleCloneTheme = async (cfg: ThemeConfig, newName: string) => {
    const newId = `custom-${Date.now().toString(36)}`;
    const nextCfg = cloneThemeConfig(cfg, {
      id: newId,
      name: newName,
      englishName: newName,
      readonly: false,
      isDefault: false,
      description: `基于「${cfg.name}」复制微调的自定义 JSON 主题`,
    });
    try {
      const res = await api.createTheme(nextCfg);
      applyThemePayload(res.themes, res.themeConfigs);
      setActiveThemeId(res.theme.id);
      setDraftTheme(null);
      setIsThemeDirty(false);
      scheduleSave(markdown, annotations, res.theme.id);
      notify(`已创建新主题「${res.theme.name}」并切换生效`);
    } catch (err) {
      notify('创建主题失败：' + (err as Error).message);
    }
  };

  const handleDeleteTheme = async (themeId: string) => {
    try {
      const res = await api.deleteTheme(themeId);
      applyThemePayload(res.themes, res.themeConfigs);
      const fallbackId = res.themes[0]?.id || 'kepu-plain';
      setActiveThemeId(fallbackId);
      setDraftTheme(null);
      setIsThemeDirty(false);
      scheduleSave(markdown, annotations, fallbackId);
      notify('已删除自定义主题');
    } catch (err) {
      notify('删除主题失败：' + (err as Error).message);
    }
  };

  const handleAddAnnotation = (item: Omit<AnnotationItem, 'id'>): string => {
    const newId = `manual-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`;
    const newItem: AnnotationItem = {
      ...item,
      id: newId,
    };
    const next = reconcileAnnotations(markdown, [newItem, ...annotations]);
    setAnnotations(next);
    scheduleSave(markdown, next, activeThemeId);
    return newId;
  };

  const handleUpdateAnnotation = (id: string, patch: Partial<AnnotationItem>) => {
    const next = annotations.map((a) => (a.id === id ? { ...a, ...patch } : a));
    setAnnotations(next);
    scheduleSave(markdown, next, activeThemeId);
  };

  const handleDeleteAnnotation = (id: string) => {
    const next = annotations.filter((a) => a.id !== id);
    setAnnotations(next);
    scheduleSave(markdown, next, activeThemeId);
  };

  const handleDismissAnnotation = (id: string) => {
    handleUpdateAnnotation(id, { status: 'dismissed', enabledForLayout: false });
  };

  const handleAcceptGrammar = (id: string) => {
    const res = applyGrammarSuggestion(markdown, annotations, id);
    if (!res.applied) {
      notify('未能定位该语病原文，请检查是否已手动改动');
      return;
    }
    setMarkdown(res.text);
    setAnnotations(res.annotations);
    scheduleSave(res.text, res.annotations, activeThemeId);
    notify('已采纳修改并更新原文');
  };

  const handleFixPunctuation = () => {
    const fixes = compileResult.validation.punctuationFixes;
    if (!fixes.length) return;
    const nextMd = applyPunctuationFixes(markdown, fixes);
    const nextAnns = reconcileAnnotations(nextMd, annotations);
    setMarkdown(nextMd);
    setAnnotations(nextAnns);
    scheduleSave(nextMd, nextAnns, activeThemeId);
    notify(`已修复 ${fixes.length} 处中文标点`);
  };

  const handleLocalEnhance = () => {
    if (!markdown.trim()) {
      notify('请先粘贴或输入正文');
      return;
    }
    const structured = normalizePlainTextToMarkdown(markdown);
    const hits = detectLocalHighlights(structured);
    const existingKeys = new Set(annotations.map((a) => `${a.kind}:${a.quote}`));
    const fresh: AnnotationItem[] = hits
      .filter((h) => !existingKeys.has(`${h.kind}:${h.quote}`))
      .map((h) => ({
        id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        kind: h.kind,
        quote: h.quote,
        reason: h.reason,
        status: 'active',
        enabledForLayout: true,
        styleVariant: h.styleVariant,
        source: 'manual',
        createdAt: new Date().toISOString(),
      }));
    const nextAnns = reconcileAnnotations(structured, [...fresh, ...annotations]);
    setMarkdown(structured);
    setAnnotations(nextAnns);
    scheduleSave(structured, nextAnns, activeThemeId);
    notify(
      fresh.length > 0
        ? `已完成免 AI 增强：整理结构并识别出 ${fresh.length} 处原位金句/转折/数据标注`
        : '已整理标题与段落结构（如需更多高亮，可划词标注或接 AI）'
    );
  };

  const handleAnalyze = async () => {
    if (!activeDoc) return;
    if (!markdown.trim()) {
      notify('请先粘贴或输入正文');
      return;
    }

    const structured = normalizePlainTextToMarkdown(markdown);
    const activeChannel = config?.channels.find((c) => c.id === config.activeChannelId) ?? config?.channels[0];
    const hasKey = Boolean(activeChannel?.hasApiKey);

    setAnalyzing(true);
    try {
      if (hasKey) {
        const res = await api.analyzeArticle(activeDoc.meta.id, structured, 'replace');
        setMarkdown(structured);
        setActiveDoc(res.article);
        setAnnotations(res.article.annotations);
        const listRes = await api.listArticles();
        setArticles(listRes.articles);
        notify(`已完成智能成稿（${res.channelName}）：整理结构并识别 ${res.foundCount} 条标注`);
      } else {
        // 无 API Key 时无缝走本地启发式引擎，一键成稿零门槛
        const hits = detectLocalHighlights(structured);
        const existingKeys = new Set(annotations.map((a) => `${a.kind}:${a.quote}`));
        const fresh: AnnotationItem[] = hits
          .filter((h) => !existingKeys.has(`${h.kind}:${h.quote}`))
          .map((h) => ({
            id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            kind: h.kind,
            quote: h.quote,
            reason: h.reason,
            status: 'active',
            enabledForLayout: true,
            styleVariant: h.styleVariant,
            source: 'manual',
            createdAt: new Date().toISOString(),
          }));
        const nextAnns = reconcileAnnotations(structured, [...fresh, ...annotations]);
        setMarkdown(structured);
        setAnnotations(nextAnns);
        scheduleSave(structured, nextAnns, activeThemeId);
        notify(
          fresh.length > 0
            ? `已完成免 AI 智能成稿：整理结构并挂载 ${fresh.length} 处金句/冲突/数据标注`
            : '已完成结构整理（如需更深度标注，可在「设置」接入国内 API Key 或手动划词）'
        );
      }
    } catch (err) {
      const msg = (err as Error).message;
      // 若在线 AI 失败，回退到本地引擎兜底同时提示具体原因
      const hits = detectLocalHighlights(structured);
      if (hits.length > 0) {
        const existingKeys = new Set(annotations.map((a) => `${a.kind}:${a.quote}`));
        const fresh: AnnotationItem[] = hits
          .filter((h) => !existingKeys.has(`${h.kind}:${h.quote}`))
          .map((h) => ({
            id: `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
            kind: h.kind,
            quote: h.quote,
            reason: h.reason,
            status: 'active',
            enabledForLayout: true,
            styleVariant: h.styleVariant,
            source: 'manual',
            createdAt: new Date().toISOString(),
          }));
        const nextAnns = reconcileAnnotations(structured, [...fresh, ...annotations]);
        setMarkdown(structured);
        setAnnotations(nextAnns);
        scheduleSave(structured, nextAnns, activeThemeId);
        notify(`在线 AI 失败（${msg.slice(0, 60)}），已自动降级免 AI 成稿（${fresh.length} 处标注）`);
      } else {
        notify(msg);
      }
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCopyRichHtml = () => {
    const { html: slottedHtml, slots } = prepareWechatHtmlWithSlots(compileResult.html);
    const ok = copyWechatRichHtml(slots.length > 0 ? slottedHtml : compileResult.html);
    if (!ok) {
      notify('浏览器阻止了复制，请换 Edge/Chrome 重试');
      return;
    }
    if (slots.length > 0) {
      setHandoffSlots(slots);
      notify(`已复制含 ${slots.length} 个配图槽位的富文本！在右下清单点「复制图片」替换即可`);
    } else {
      setHandoffSlots(null);
      notify('已复制富文本！去微信公众平台或 135 编辑器 Ctrl+V 即可');
    }
  };

  const handleCopyRawRichHtml = () => {
    const ok = copyWechatRichHtml(compileResult.html);
    if (!ok) {
      notify('浏览器阻止了复制，请换 Edge/Chrome 重试');
      return;
    }
    notify('已复制原始富文本（保留 <img> 标签）');
  };

  const handleOpenImageHandoff = () => {
    const { slots } = prepareWechatHtmlWithSlots(compileResult.html);
    if (slots.length === 0) {
      notify('当前文章没有需要替换的本地图片');
      return;
    }
    setHandoffSlots(slots);
  };

  const handleCopySourceHtml = async () => {
    const ok = await copyPlainText(compileResult.html);
    notify(ok ? '已复制纯 <section> 源码，可用于 135 编辑器源码模式' : '复制源码失败');
  };

  const startSplitDrag = useCallback(
    (side: 'left' | 'right', e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startX = e.clientX;
      const startLeft = paneWidths.left;
      const startRight = paneWidths.right;
      const totalW = workspaceRef.current?.getBoundingClientRect().width || window.innerWidth;

      setDraggingSplit(side);
      document.body.classList.add('tw-is-resizing');

      let latestLeft = startLeft;
      let latestRight = startRight;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        if (side === 'left') {
          const maxLeft = Math.min(MAX_LEFT_W, totalW - startRight - MIN_CENTER_W);
          latestLeft = Math.round(Math.max(MIN_LEFT_W, Math.min(maxLeft, startLeft + dx)));
          setPaneWidths((prev) => ({ ...prev, left: latestLeft }));
        } else {
          const leftOcc = sidebarOpen ? startLeft : 0;
          const maxRight = Math.min(Math.round(totalW * 0.65), totalW - leftOcc - MIN_CENTER_W);
          latestRight = Math.round(Math.max(MIN_RIGHT_W, Math.min(maxRight, startRight - dx)));
          setPaneWidths((prev) => ({ ...prev, right: latestRight }));
        }
      };

      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
        setDraggingSplit(null);
        document.body.classList.remove('tw-is-resizing');
        try {
          window.localStorage.setItem(PANE_SIZES_KEY, JSON.stringify({ left: latestLeft, right: latestRight }));
        } catch {
          // ignore storage errors
        }
      };

      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [paneWidths.left, paneWidths.right, sidebarOpen]
  );

  const resetSplitWidth = useCallback((side: 'left' | 'right') => {
    const def = getDefaultPaneWidths();
    setPaneWidths((prev) => {
      const next = side === 'left' ? { ...prev, left: def.left } : { ...prev, right: def.right };
      try {
        window.localStorage.setItem(PANE_SIZES_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
    notify(side === 'left' ? '已重置左栏宽度' : '已重置预览栏宽度');
  }, [notify]);

  return (
    <div className="tw-app">
      <TopBar
        sidebarOpen={sidebarOpen}
        onToggleSidebar={() => setSidebarOpen((v) => !v)}
        themes={themes}
        activeThemeId={activeThemeId}
        onSelectTheme={handleSelectTheme}
        saveState={saveState}
        analyzing={analyzing}
        onAnalyze={() => void handleAnalyze()}
        validation={compileResult.validation}
        onFixPunctuation={handleFixPunctuation}
        onCopyRichHtml={handleCopyRichHtml}
        onCopyRawRichHtml={handleCopyRawRichHtml}
        onOpenImageHandoff={handleOpenImageHandoff}
        onCopySourceHtml={() => void handleCopySourceHtml()}
        onOpenSettings={() => {
          if (!config) {
            void api
              .getConfig()
              .then((r) => {
                setConfig(r.config);
                setMcpEntry(r.mcpEntry);
                setSettingsOpen(true);
              })
              .catch(() => {
                notify('无法读取本地设置，请确认 ToWriting 后台服务已启动');
              });
            return;
          }
          setSettingsOpen(true);
        }}
        localImageCount={compileResult.localImages.length}
      />

      <main
        ref={workspaceRef}
        className="tw-workspace"
        style={
          {
            '--left-rail-w': `${paneWidths.left}px`,
            '--right-pane-w': `${paneWidths.right}px`,
          } as React.CSSProperties
        }
      >
        <div className={`tw-left-rail-slot ${sidebarOpen ? '' : 'is-collapsed'}`} aria-hidden={!sidebarOpen}>
          <LeftSidebar
            articles={articles}
            activeArticleId={activeDoc?.meta.id ?? null}
            activeArticleMeta={activeDoc?.meta ?? null}
            articleMarkdown={markdown}
            onUpdateMarkdown={handleMarkdownChange}
            defaultAuthor={config?.defaultAuthor ?? 'ToWriting 作者'}
            defaultAuthorBio={config?.defaultAuthorBio ?? '专注于高质量内容创作与排版观察'}
            onSelectArticle={(id) => void handleSelectArticle(id)}
            onCreateArticle={() => void handleCreateArticle()}
            onImportFile={(file) => void handleImportFile(file)}
            onDeleteArticle={(id) => void handleDeleteArticle(id)}
            themes={themeConfigs}
            activeThemeId={activeThemeId}
            activeTheme={activeThemeConfig}
            draftTheme={effectiveDraftTheme}
            hasArticleOverride={hasArticleOverride}
            isThemeDirty={isThemeDirty}
            onDraftThemeChange={(next) => {
              setDraftTheme(next);
              setIsThemeDirty(true);
            }}
            onResetDraftTheme={() => {
              setDraftTheme(null);
              setIsThemeDirty(false);
            }}
            onApplyArticleOverride={handleApplyArticleOverride}
            onClearArticleOverride={handleClearArticleOverride}
            onSaveTheme={handleSaveTheme}
            onImportTheme={handleImportTheme}
            onCloneTheme={handleCloneTheme}
            onDeleteTheme={handleDeleteTheme}
            onUpdateArticleMeta={handleUpdateArticleMeta}
            illustrationCount={activeDoc?.illustrations?.length ?? 0}
            onOpenIllustrations={() => {
              if (!activeDoc) {
                notify('请先选择或新建一篇稿件');
                return;
              }
              setIllustrationsOpen(true);
            }}
            materials={materials}
            onRefreshMaterials={() => void refreshMaterials()}
            onInsertMaterial={(snippet) => {
              editorRef.current?.insertAtCursor(snippet);
              notify('已插入素材标记');
            }}
            onNotify={notify}
          />
        </div>

        {sidebarOpen && (
          <div
            className={`tw-splitter ${draggingSplit === 'left' ? 'is-dragging' : ''}`}
            onPointerDown={(e) => startSplitDrag('left', e)}
            onDoubleClick={() => resetSplitWidth('left')}
            title="左右拖拽调整左栏宽度（双击恢复默认）"
            role="separator"
            aria-orientation="vertical"
            aria-label="调整左栏宽度"
          />
        )}

        <EditorPane
          ref={editorRef}
          articleId={activeDoc?.meta.id ?? null}
          value={markdown}
          annotations={annotations}
          vividMode={rightTab === 'diagnostics'}
          wordCount={wordCount}
          onChange={handleMarkdownChange}
          onAddAnnotation={handleAddAnnotation}
          onUpdateAnnotation={handleUpdateAnnotation}
          onAcceptGrammar={handleAcceptGrammar}
          onDismissAnnotation={handleDismissAnnotation}
          onDeleteAnnotation={handleDeleteAnnotation}
          onLocalEnhance={handleLocalEnhance}
          onNotify={notify}
        />

        <div
          className={`tw-splitter ${draggingSplit === 'right' ? 'is-dragging' : ''}`}
          onPointerDown={(e) => startSplitDrag('right', e)}
          onDoubleClick={() => resetSplitWidth('right')}
          title="左右拖拽调整预览栏宽度（双击恢复默认）"
          role="separator"
          aria-orientation="vertical"
          aria-label="调整预览栏宽度"
        />

        <RightPane
          tab={rightTab}
          onTabChange={setRightTab}
          compileResult={compileResult}
          annotations={annotations}
          density={effectiveDensity}
          modules={effectiveModules}
          onUpdateLayout={(patch) => handleUpdateArticleMeta({ layout: patch })}
          onJumpToAnnotation={(ann) => editorRef.current?.jumpToAnnotation(ann)}
          onAcceptGrammar={handleAcceptGrammar}
          onDismissAnnotation={handleDismissAnnotation}
          onUpdateAnnotation={handleUpdateAnnotation}
          onDeleteAnnotation={handleDeleteAnnotation}
        />
      </main>

      {settingsOpen && config && (
        <SettingsModal
          config={config}
          mcpEntry={mcpEntry}
          onClose={() => setSettingsOpen(false)}
          onSaved={(next) => setConfig(next)}
          onNotify={notify}
          onReplaySplash={() => {
            setSplashKey((k) => k + 1);
            setShowSplash(true);
          }}
        />
      )}

      {illustrationsOpen && activeDoc && (
        <IllustrationModal
          articleId={activeDoc.meta.id}
          articleTitle={activeDoc.meta.title}
          articleMarkdown={markdown}
          initialItems={activeDoc.illustrations ?? []}
          config={config}
          onClose={() => setIllustrationsOpen(false)}
          onItemsUpdated={(nextItems) => {
            setActiveDoc((cur) => (cur ? { ...cur, illustrations: nextItems } : cur));
          }}
          onInsertPlaceholder={(snippet) => {
            editorRef.current?.insertAtCursor(snippet);
          }}
          onOpenSettings={() => {
            if (!config) {
              void api
                .getConfig()
                .then((r) => {
                  setConfig(r.config);
                  setMcpEntry(r.mcpEntry);
                  setSettingsOpen(true);
                })
                .catch(() => {
                  notify('无法读取本地设置，请确认 ToWriting 后台服务已启动');
                });
              return;
            }
            setSettingsOpen(true);
          }}
          onNotify={notify}
        />
      )}

      {showSplash && (
        <SplashScreen
          key={splashKey}
          onDone={() => {
            try {
              window.sessionStorage.setItem(SPLASH_SESSION_KEY, '1');
            } catch {
              // ignore storage failures
            }
            setShowSplash(false);
          }}
        />
      )}

      {handoffSlots && handoffSlots.length > 0 && (
        <ImageHandoffDrawer
          slots={handoffSlots}
          onClose={() => setHandoffSlots(null)}
          onNotify={notify}
        />
      )}

      {toast && <div className="tw-toast">{toast}</div>}
    </div>
  );
};
