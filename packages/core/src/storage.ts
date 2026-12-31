import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type {
  AnnotationItem,
  AppConfig,
  ArticleDocument,
  ArticleMeta,
  ArticleSummary,
  DiagnosticPreset,
  IllustrationPromptItem,
  MaterialItem,
  MaterialManifest,
  PublicAppConfig,
  RuntimeInfo,
  ThemeConfig,
} from './types.js';
import { reconcileAnnotations } from './anchor.js';
import { countArticleWords, extractTitleFromMarkdown } from './normalize.js';
import {
  BUILTIN_THEME_CONFIGS,
  DEFAULT_STARTER_THEMES,
  validateThemeConfig,
} from './theme-schema.js';

export const DEFAULT_PRESETS: DiagnosticPreset[] = [
  {
    id: 'default-editorial',
    name: '通用深度编辑（默认）',
    description: '兼顾观点锐度、冲突张力与语言准确度，适合大多数公众号深度文与干货拆解。',
    highlightRule: '识别观点凝练、反常识、比喻贴切或情绪共鸣极强的金句，单句 12–60 字，每千字 2–4 处。',
    conflictRule: '识别打破读者惯性认知的强对比、尖锐追问、行业矛盾或反差事实，突出文章张力节点，每千字 1–3 处。',
    grammarRule: '严格排查错别字、搭配不当、成分残缺、指代不明、重复啰嗦或明显逻辑跳跃；只改病句不改作者风格。',
    keywordRule: '每个自然段挑选 1–2 个最核心短语（4–14 字），用于下划线视觉锚点。',
    isDefault: true,
  },
  {
    id: 'sharp-opinion',
    name: '锐利观点专栏',
    description: '提高冲突句与金句门槛，偏爱冷静锋利、去套话的评论表达。',
    highlightRule: '只挑选可直接截图发朋友圈的原创洞察句，剔除空洞鸡汤。',
    conflictRule: '重点捕捉新旧范式冲突、主流叙事与现实落差、反直觉数据。',
    grammarRule: '检查语义重复、绝对化表述漏洞、欧化长句与标点断句问题。',
    keywordRule: '每段标注 1 个核心论点短语即可，保持版面克制。',
  },
];

export function createDefaultConfig(): AppConfig {
  return {
    activeChannelId: 'openai-default',
    activePresetId: 'default-editorial',
    defaultAuthor: 'ToWriting 作者',
    defaultAuthorBio: '专注于高质量内容创作与排版观察',
    channels: [
      {
        id: 'openai-default',
        name: 'OpenAI 兼容接口（DeepSeek / 中转）',
        provider: 'openai_compatible',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        model: 'gpt-4o-mini',
        temperature: 0.3,
      },
      {
        id: 'gemini-default',
        name: 'Gemini 原生 API',
        provider: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        apiKey: '',
        model: 'gemini-2.5-flash',
        temperature: 0.3,
      },
    ],
    presets: DEFAULT_PRESETS,
  };
}

function maskKey(key: string): string {
  if (!key) return '';
  if (key.length <= 8) return '••••';
  return `${key.slice(0, 4)}••••${key.slice(-4)}`;
}

export function toPublicConfig(cfg: AppConfig): PublicAppConfig {
  return {
    activeChannelId: cfg.activeChannelId,
    activePresetId: cfg.activePresetId,
    defaultAuthor: cfg.defaultAuthor,
    defaultAuthorBio: cfg.defaultAuthorBio,
    presets: cfg.presets,
    channels: cfg.channels.map(({ apiKey, ...rest }) => ({
      ...rest,
      hasApiKey: Boolean(apiKey && apiKey.trim().length > 0),
      apiKeyMasked: maskKey(apiKey),
    })),
  };
}

function safeSegment(id: string): string {
  const cleaned = id.replace(/[^a-zA-Z0-9_-]/g, '');
  if (!cleaned) throw new Error(`非法标识符: ${id}`);
  return cleaned;
}

function formatStamp(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const DEMO_MARKDOWN = `# 为什么 90% 的公众号排版，输在“过度用力”

> 好的版式从来不是把花样全部堆上去，而是帮读者在三秒钟内看懂哪句话值得停下来。

## 先把判断交还给文字本身

很多创作者一打开排版工具，第一反应就是去找各种炫目的边框、渐变底色和会动的分割线。结果文章发出去，读者满眼都是装饰，真正核心的观点却淹没在视觉噪音里。

工具的本质是放大你的判断，而不是用廉价特效掩盖内容的平庸。

当你在稿件里写下 3.5% 的转化提升，或者 16:9 的构图比例时，确定性编译引擎会严格保护这些数字与英文短语，绝不会静默把它们改得面目全非。

## 建立一套低摩擦的审校流程

你可以先在左栏切换主题或管理分主题素材库，再在中栏像用荧光马克笔一样标记精彩句、冲突句和待修改的语病。

如果文章里出现了“我们必须不断持续地优化这个工作流”，系统只会轻轻用红波浪提示你，绝不会擅自覆盖你的手写原句——点一下「采纳」才会完成替换。

## 结语

好的写作工作台，应该像一张趁手的校样桌：平时安静克制，需要发力时每一笔都落得干脆利落。
`;

const DEMO_ANNOTATIONS: AnnotationItem[] = [
  {
    id: 'demo-hl-1',
    kind: 'highlight',
    quote: '工具的本质是放大你的判断，而不是用廉价特效掩盖内容的平庸。',
    reason: '观点凝练、对比鲜明，适合作为独立金句卡提炼',
    status: 'active',
    enabledForLayout: true,
    styleVariant: 'quote_card',
    source: 'manual',
  },
  {
    id: 'demo-cf-1',
    kind: 'conflict',
    quote: '结果文章发出去，读者满眼都是装饰，真正核心的观点却淹没在视觉噪音里。',
    reason: '典型“用心排版 vs 读者失焦”的冲突反差句',
    status: 'active',
    enabledForLayout: true,
    styleVariant: 'conflict_callout',
    source: 'manual',
  },
  {
    id: 'demo-gr-1',
    kind: 'grammar',
    quote: '不断持续地',
    reason: '语义重复（“不断”与“持续”表达同一意思）',
    suggestion: '持续',
    status: 'active',
    enabledForLayout: false,
    styleVariant: 'none',
    source: 'manual',
  },
  {
    id: 'demo-kw-1',
    kind: 'keyword',
    quote: '确定性编译引擎',
    reason: '核心架构概念，适合下划线锚点',
    status: 'active',
    enabledForLayout: true,
    styleVariant: 'inline_underline',
    source: 'manual',
  },
];

export class FileStorage {
  public readonly dataDir: string;
  public readonly articlesDir: string;
  public readonly materialsDir: string;
  public readonly themesDir: string;
  public readonly configFile: string;
  public readonly runtimeFile: string;

  constructor(rootDir: string) {
    this.dataDir = path.join(rootDir, 'data');
    this.articlesDir = path.join(this.dataDir, 'articles');
    this.materialsDir = path.join(this.dataDir, 'materials');
    this.themesDir = path.join(this.dataDir, 'themes');
    this.configFile = path.join(this.dataDir, 'config.local.json');
    this.runtimeFile = path.join(this.dataDir, '.runtime.json');
    this.ensureDirs();
  }

  public ensureDirs(): void {
    fs.mkdirSync(this.articlesDir, { recursive: true });
    fs.mkdirSync(this.materialsDir, { recursive: true });
    fs.mkdirSync(this.themesDir, { recursive: true });
    this.seedIfEmpty();
  }

  private seedIfEmpty(): void {
    const entries = fs.readdirSync(this.articlesDir).filter((f) => {
      const full = path.join(this.articlesDir, f);
      return fs.statSync(full).isDirectory();
    });
    if (entries.length === 0) {
      this.createArticle({
        id: 'welcome-towriting',
        title: '为什么 90% 的公众号排版，输在“过度用力”',
        themeId: 'kepu-plain',
        markdown: DEMO_MARKDOWN,
        annotations: DEMO_ANNOTATIONS,
      });
    }

    // 预置/自动升级 6 套原创默认 JSON 主题到 data/themes/（绝不碰用户自建的 custom-* 主题）
    for (const theme of DEFAULT_STARTER_THEMES) {
      const target = path.join(this.themesDir, `${theme.id}.json`);
      let shouldWrite = !fs.existsSync(target);
      if (!shouldWrite) {
        try {
          const existing = JSON.parse(fs.readFileSync(target, 'utf8')) as Partial<ThemeConfig>;
          if ((existing.schemaVersion ?? 1) < (theme.schemaVersion ?? 2)) {
            shouldWrite = true;
          }
        } catch {
          shouldWrite = true;
        }
      }
      if (shouldWrite) {
        fs.writeFileSync(
          target,
          JSON.stringify({ ...theme, updatedAt: new Date().toISOString() }, null, 2),
          'utf8'
        );
      }
    }

    // 为 2 套原创首发主题预置零底色板线条片段与默认图片分类
    this.seedThemeMaterials(
      'kepu-plain',
      [
        {
          id: 'kepu-divider-rule',
          name: '素笺 · 冷青短线分割',
          category: '线条片段',
          description: '无底色板，克制短横线分隔段落节奏。',
          html: `<section style="margin:26px 0;text-align:center;"><span style="display:inline-block;width:44px;height:1.5px;background:#0F766E;"><span leaf=""><br></span></span></section>`,
        },
        {
          id: 'kepu-key-note',
          name: '素笺 · 左线重点句',
          category: '线条片段',
          description: '无背景色，仅用冷青细竖线标出科普核心结论。',
          html: `<section style="margin:20px 0;padding:3px 0 3px 14px;border-left:2.5px solid #0F766E;"><p style="margin:0;font-size:14.5px;color:#000000;line-height:1.85;font-weight:600;"><span leaf="">这里填写需要读者记住的核心科普结论。</span></p></section>`,
        },
      ],
      ['首图', '尾图', '正文配图', '线条片段']
    );

    this.seedThemeMaterials(
      'yetan-ink',
      [
        {
          id: 'yetan-divider-dots',
          name: '微墨 · 留白三点分割',
          category: '线条片段',
          description: '安静的章节喘息分隔，无背景板。',
          html: `<section style="margin:28px 0;text-align:center;"><p style="margin:0;font-size:12px;color:#A66E38;letter-spacing:10px;"><span leaf="">· · ·</span></p></section>`,
        },
        {
          id: 'yetan-quiet-quote',
          name: '微墨 · 下划线静语',
          category: '线条片段',
          description: '衬线居中短句配合温润下划线，适合夜谈停顿。',
          html: `<section style="margin:24px 0;text-align:center;"><p style="margin:0;font-size:15.5px;color:#000000;line-height:1.95;font-family:'Noto Serif SC','Songti SC',Georgia,serif;font-weight:700;"><span style="border-bottom:1.5px solid #C8A27A;padding-bottom:3px;"><span leaf="">在这里写下一句想让读者停顿两秒的话。</span></span></p></section>`,
        },
      ],
      ['首图', '尾图', '正文配图', '线条片段']
    );
  }

  private seedThemeMaterials(
    themeId: string,
    snippets: Array<{ id: string; name: string; category: string; description: string; html: string }>,
    defaultCategories?: string[]
  ): void {
    const dir = path.join(this.materialsDir, themeId);
    const manifestPath = path.join(dir, 'manifest.json');
    if (fs.existsSync(manifestPath)) return;
    fs.mkdirSync(path.join(dir, 'snippets'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
    const now = new Date().toISOString();
    const items: MaterialItem[] = snippets.map((s) => {
      fs.writeFileSync(path.join(dir, 'snippets', `${s.id}.html`), s.html, 'utf8');
      return {
        id: s.id,
        themeId,
        kind: 'snippet',
        name: s.name,
        category: s.category,
        description: s.description,
        html: s.html,
        createdAt: now,
        updatedAt: now,
      };
    });
    const categories = defaultCategories ?? Array.from(new Set(items.map((i) => i.category)));
    const manifest: MaterialManifest = { themeId, categories, items, updatedAt: now };
    fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  }

  // ===== 数据驱动 JSON 主题 CRUD =====
  public listThemeConfigs(): ThemeConfig[] {
    const custom: ThemeConfig[] = [];
    const builtinIds = new Set(BUILTIN_THEME_CONFIGS.map((b) => b.id));
    if (fs.existsSync(this.themesDir)) {
      const files = fs
        .readdirSync(this.themesDir)
        .filter((f) => f.endsWith('.json'))
        .sort();
      for (const file of files) {
        try {
          const raw = JSON.parse(fs.readFileSync(path.join(this.themesDir, file), 'utf8'));
          const checked = validateThemeConfig(raw);
          if (checked.ok && checked.theme && !builtinIds.has(checked.theme.id)) {
            custom.push({ ...checked.theme, readonly: false });
          }
        } catch {
          // 跳过损坏的自定义 JSON
        }
      }
    }
    return [...custom, ...BUILTIN_THEME_CONFIGS];
  }

  public getThemeConfig(id: string): ThemeConfig | undefined {
    const safeId = safeSegment(id);
    const builtin = BUILTIN_THEME_CONFIGS.find((b) => b.id === safeId);
    if (builtin) return builtin;
    const p = path.join(this.themesDir, `${safeId}.json`);
    if (!fs.existsSync(p)) return undefined;
    try {
      const raw = JSON.parse(fs.readFileSync(p, 'utf8'));
      const checked = validateThemeConfig(raw);
      return checked.ok && checked.theme ? { ...checked.theme, readonly: false } : undefined;
    } catch {
      return undefined;
    }
  }

  public saveThemeConfig(raw: unknown): ThemeConfig {
    const checked = validateThemeConfig(raw);
    if (!checked.ok || !checked.theme) {
      throw new Error(checked.error || '无效的主题 JSON');
    }
    const builtinIds = new Set(BUILTIN_THEME_CONFIGS.map((b) => b.id));
    if (builtinIds.has(checked.theme.id)) {
      throw new Error(`「${checked.theme.name}」为只读内置兜底主题，请先另存为新主题再修改`);
    }
    const safeId = safeSegment(checked.theme.id);
    const saved: ThemeConfig = {
      ...checked.theme,
      id: safeId,
      readonly: false,
      updatedAt: new Date().toISOString(),
    };
    fs.mkdirSync(this.themesDir, { recursive: true });
    fs.writeFileSync(path.join(this.themesDir, `${safeId}.json`), JSON.stringify(saved, null, 2), 'utf8');
    // 确保对应素材目录存在
    this.themeMatDir(safeId);
    return saved;
  }

  public deleteThemeConfig(id: string): boolean {
    const safeId = safeSegment(id);
    if (BUILTIN_THEME_CONFIGS.some((b) => b.id === safeId)) {
      throw new Error('内置测试兜底主题不允许删除');
    }
    const p = path.join(this.themesDir, `${safeId}.json`);
    if (!fs.existsSync(p)) return false;
    fs.unlinkSync(p);
    return true;
  }

  // ===== Runtime 端口发现 =====
  public writeRuntimeInfo(info: RuntimeInfo): void {
    const tmp = `${this.runtimeFile}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(info, null, 2), 'utf8');
    fs.renameSync(tmp, this.runtimeFile);
  }

  public readRuntimeInfo(): RuntimeInfo | null {
    if (!fs.existsSync(this.runtimeFile)) return null;
    try {
      return JSON.parse(fs.readFileSync(this.runtimeFile, 'utf8')) as RuntimeInfo;
    } catch {
      return null;
    }
  }

  public clearRuntimeInfo(): void {
    try {
      if (fs.existsSync(this.runtimeFile)) fs.unlinkSync(this.runtimeFile);
    } catch {
      // ignore cleanup failures
    }
  }

  // ===== 配置管理 =====
  public getConfig(): AppConfig {
    if (!fs.existsSync(this.configFile)) {
      const def = createDefaultConfig();
      this.saveConfig(def);
      return def;
    }
    try {
      const raw = JSON.parse(fs.readFileSync(this.configFile, 'utf8')) as Partial<AppConfig>;
      const def = createDefaultConfig();
      return {
        activeChannelId: raw.activeChannelId || def.activeChannelId,
        activePresetId: raw.activePresetId || def.activePresetId,
        defaultAuthor: raw.defaultAuthor ?? def.defaultAuthor,
        defaultAuthorBio: raw.defaultAuthorBio ?? def.defaultAuthorBio,
        channels: Array.isArray(raw.channels) && raw.channels.length > 0 ? raw.channels : def.channels,
        presets: Array.isArray(raw.presets) && raw.presets.length > 0 ? raw.presets : def.presets,
      };
    } catch {
      return createDefaultConfig();
    }
  }

  public saveConfig(config: AppConfig): AppConfig {
    fs.mkdirSync(this.dataDir, { recursive: true });
    fs.writeFileSync(this.configFile, JSON.stringify(config, null, 2), 'utf8');
    return config;
  }

  // ===== 文章 CRUD =====
  private articleDir(id: string): string {
    return path.join(this.articlesDir, safeSegment(id));
  }

  public listArticles(): ArticleSummary[] {
    if (!fs.existsSync(this.articlesDir)) return [];
    const summaries: ArticleSummary[] = [];
    for (const entry of fs.readdirSync(this.articlesDir)) {
      const metaPath = path.join(this.articlesDir, entry, 'meta.json');
      if (!fs.existsSync(metaPath)) continue;
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as ArticleMeta;
        const annPath = path.join(this.articlesDir, entry, 'annotations.json');
        const anns: AnnotationItem[] = fs.existsSync(annPath)
          ? JSON.parse(fs.readFileSync(annPath, 'utf8'))
          : [];
        const counts = { highlight: 0, conflict: 0, grammar: 0, keyword: 0 };
        for (const a of anns) {
          if (a.status === 'dismissed') continue;
          if (a.kind === 'grammar' && a.status === 'accepted') continue;
          counts[a.kind]++;
        }
        summaries.push({ ...meta, annotationCounts: counts });
      } catch {
        // skip corrupted folder
      }
    }
    return summaries.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  public getArticle(id: string): ArticleDocument | null {
    const dir = this.articleDir(id);
    const metaPath = path.join(dir, 'meta.json');
    if (!fs.existsSync(metaPath)) return null;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as ArticleMeta;
    const mdPath = path.join(dir, 'article.md');
    const markdown = fs.existsSync(mdPath) ? fs.readFileSync(mdPath, 'utf8') : '';
    const annPath = path.join(dir, 'annotations.json');
    const rawAnns: AnnotationItem[] = fs.existsSync(annPath)
      ? JSON.parse(fs.readFileSync(annPath, 'utf8'))
      : [];
    const illPath = path.join(dir, 'illustrations.json');
    let illustrations: IllustrationPromptItem[] = [];
    if (fs.existsSync(illPath)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(illPath, 'utf8'));
        if (Array.isArray(parsed)) illustrations = parsed as IllustrationPromptItem[];
      } catch {
        illustrations = [];
      }
    }
    return {
      meta,
      markdown,
      annotations: reconcileAnnotations(markdown, rawAnns),
      illustrations,
    };
  }

  public createArticle(input?: {
    id?: string;
    title?: string;
    themeId?: string;
    markdown?: string;
    annotations?: AnnotationItem[];
    illustrations?: IllustrationPromptItem[];
    author?: string;
    authorBio?: string;
  }): ArticleDocument {
    const now = new Date().toISOString();
    const id = input?.id ? safeSegment(input.id) : `art-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const dir = this.articleDir(id);
    fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'backups'), { recursive: true });

    const markdown = input?.markdown ?? '# 新建公众号文章\n\n从这里开始写作，或直接粘贴你的文案。';
    const title = input?.title || extractTitleFromMarkdown(markdown);
    const cfg = this.existsConfig() ? this.getConfig() : createDefaultConfig();

    const meta: ArticleMeta = {
      id,
      title,
      themeId: input?.themeId || 'kepu-plain',
      author: input?.author ?? cfg.defaultAuthor,
      authorBio: input?.authorBio ?? cfg.defaultAuthorBio,
      createdAt: now,
      updatedAt: now,
      wordCount: countArticleWords(markdown),
    };
    const annotations = reconcileAnnotations(markdown, input?.annotations ?? []);
    const illustrations = input?.illustrations ?? [];

    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2), 'utf8');
    fs.writeFileSync(path.join(dir, 'article.md'), markdown, 'utf8');
    fs.writeFileSync(path.join(dir, 'annotations.json'), JSON.stringify(annotations, null, 2), 'utf8');
    fs.writeFileSync(path.join(dir, 'illustrations.json'), JSON.stringify(illustrations, null, 2), 'utf8');

    return { meta, markdown, annotations, illustrations };
  }

  private existsConfig(): boolean {
    return fs.existsSync(this.configFile);
  }

  private backupArticle(dir: string): void {
    const mdPath = path.join(dir, 'article.md');
    if (!fs.existsSync(mdPath)) return;
    const backupDir = path.join(dir, 'backups');
    fs.mkdirSync(backupDir, { recursive: true });
    const name = `article.${formatStamp()}-${Date.now() % 1000}.md`;
    fs.copyFileSync(mdPath, path.join(backupDir, name));

    const files = fs
      .readdirSync(backupDir)
      .filter((f) => f.endsWith('.md'))
      .map((f) => {
        const full = path.join(backupDir, f);
        return { full, mtime: fs.statSync(full).mtimeMs };
      })
      .sort((a, b) => b.mtime - a.mtime);

    for (const old of files.slice(10)) {
      try {
        fs.unlinkSync(old.full);
      } catch {
        // ignore
      }
    }
  }

  public updateArticle(
    id: string,
    patch: {
      markdown?: string;
      annotations?: AnnotationItem[];
      illustrations?: IllustrationPromptItem[];
      meta?: Partial<
        Pick<
          ArticleMeta,
          | 'title'
          | 'themeId'
          | 'author'
          | 'authorBio'
          | 'summary'
          | 'headerImage'
          | 'footerImage'
          | 'layout'
          | 'themeOverride'
        >
      >;
    }
  ): ArticleDocument | null {
    const existing = this.getArticle(id);
    if (!existing) return null;
    const dir = this.articleDir(id);

    const nextMarkdown = patch.markdown !== undefined ? patch.markdown : existing.markdown;
    if (patch.markdown !== undefined && patch.markdown !== existing.markdown) {
      this.backupArticle(dir);
      fs.writeFileSync(path.join(dir, 'article.md'), nextMarkdown, 'utf8');
    }

    const nextAnns = reconcileAnnotations(
      nextMarkdown,
      patch.annotations !== undefined ? patch.annotations : existing.annotations
    );
    fs.writeFileSync(path.join(dir, 'annotations.json'), JSON.stringify(nextAnns, null, 2), 'utf8');

    const nextIllustrations =
      patch.illustrations !== undefined ? patch.illustrations : existing.illustrations ?? [];
    if (patch.illustrations !== undefined) {
      fs.writeFileSync(path.join(dir, 'illustrations.json'), JSON.stringify(nextIllustrations, null, 2), 'utf8');
    }

    const derivedTitle =
      patch.meta?.title ??
      (patch.markdown !== undefined ? extractTitleFromMarkdown(nextMarkdown, existing.meta.title) : existing.meta.title);

    const nextMeta: ArticleMeta = {
      ...existing.meta,
      ...patch.meta,
      layout: patch.meta?.layout ? { ...(existing.meta.layout ?? {}), ...patch.meta.layout } : existing.meta.layout,
      themeOverride:
        patch.meta && 'themeOverride' in patch.meta
          ? patch.meta.themeOverride ?? undefined
          : existing.meta.themeOverride,
      title: derivedTitle,
      wordCount: countArticleWords(nextMarkdown),
      updatedAt: new Date().toISOString(),
    };
    fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(nextMeta, null, 2), 'utf8');

    return { meta: nextMeta, markdown: nextMarkdown, annotations: nextAnns, illustrations: nextIllustrations };
  }

  public deleteArticle(id: string): boolean {
    const dir = this.articleDir(id);
    if (!fs.existsSync(dir)) return false;
    fs.rmSync(dir, { recursive: true, force: true });
    return true;
  }

  public saveArticleImage(articleId: string, filename: string, buffer: Buffer): { filename: string; url: string } {
    const safeId = safeSegment(articleId);
    const imgDir = path.join(this.articleDir(safeId), 'images');
    fs.mkdirSync(imgDir, { recursive: true });
    const finalName = this.uniqueFilename(imgDir, filename);
    fs.writeFileSync(path.join(imgDir, finalName), buffer);
    return {
      filename: finalName,
      url: `/media/articles/${safeId}/images/${encodeURIComponent(finalName)}`,
    };
  }

  // ===== 分主题混合素材库 CRUD =====
  private themeMatDir(themeId: string): string {
    const dir = path.join(this.materialsDir, safeSegment(themeId));
    fs.mkdirSync(path.join(dir, 'snippets'), { recursive: true });
    fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
    return dir;
  }

  private readManifest(themeId: string): MaterialManifest {
    const dir = this.themeMatDir(themeId);
    const manifestPath = path.join(dir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      return { themeId, categories: ['首图', '尾图', '正文配图', '线条片段'], items: [], updatedAt: new Date().toISOString() };
    }
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as MaterialManifest;
      // 确保 snippet HTML 最新
      const items = (m.items || []).map((item) => {
        if (item.kind === 'snippet') {
          const snipPath = path.join(dir, 'snippets', `${safeSegment(item.id)}.html`);
          if (fs.existsSync(snipPath)) {
            return { ...item, html: fs.readFileSync(snipPath, 'utf8') };
          }
        }
        return item;
      });
      const derivedCats = Array.from(
        new Set([...(Array.isArray(m.categories) ? m.categories : []), ...items.map((i) => i.category).filter(Boolean)])
      );
      return { themeId, categories: derivedCats, items, updatedAt: m.updatedAt || new Date().toISOString() };
    } catch {
      return { themeId, categories: ['首图', '尾图', '正文配图', '线条片段'], items: [], updatedAt: new Date().toISOString() };
    }
  }

  public getMaterialCategories(themeId: string): string[] {
    return this.readManifest(themeId).categories ?? [];
  }

  public saveMaterialCategories(themeId: string, categories: string[]): string[] {
    const safeTheme = safeSegment(themeId);
    const manifest = this.readManifest(safeTheme);
    const cleaned = Array.from(new Set(categories.map((c) => c.trim()).filter(Boolean)));
    manifest.categories = cleaned;
    manifest.updatedAt = new Date().toISOString();
    this.writeManifest(manifest);
    return cleaned;
  }

  public renameMaterialCategory(themeId: string, oldName: string, newName: string): { categories: string[]; updatedCount: number } {
    const safeTheme = safeSegment(themeId);
    const from = oldName.trim();
    const to = newName.trim();
    if (!from || !to) throw new Error('分类名称不能为空');
    const manifest = this.readManifest(safeTheme);
    const cats = (manifest.categories ?? []).map((c) => (c === from ? to : c));
    if (!cats.includes(to)) cats.push(to);
    let updatedCount = 0;
    manifest.items = manifest.items.map((item) => {
      if (item.category === from) {
        updatedCount++;
        return { ...item, category: to, updatedAt: new Date().toISOString() };
      }
      return item;
    });
    manifest.categories = Array.from(new Set(cats));
    manifest.updatedAt = new Date().toISOString();
    this.writeManifest(manifest);
    return { categories: manifest.categories, updatedCount };
  }

  public deleteMaterialCategory(themeId: string, name: string): { categories: string[]; reassignedCount: number } {
    const safeTheme = safeSegment(themeId);
    const target = name.trim();
    const manifest = this.readManifest(safeTheme);
    let reassignedCount = 0;
    manifest.items = manifest.items.map((item) => {
      if (item.category === target) {
        reassignedCount++;
        return { ...item, category: '未分类', updatedAt: new Date().toISOString() };
      }
      return item;
    });
    const nextCats = (manifest.categories ?? []).filter((c) => c !== target);
    if (reassignedCount > 0 && !nextCats.includes('未分类')) nextCats.push('未分类');
    manifest.categories = nextCats;
    manifest.updatedAt = new Date().toISOString();
    this.writeManifest(manifest);
    return { categories: manifest.categories, reassignedCount };
  }

  private writeManifest(manifest: MaterialManifest): void {
    const dir = this.themeMatDir(manifest.themeId);
    fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  }

  public listMaterials(themeId?: string): MaterialItem[] {
    if (themeId) {
      return this.readManifest(themeId).items;
    }
    const all: MaterialItem[] = [];
    if (!fs.existsSync(this.materialsDir)) return all;
    for (const entry of fs.readdirSync(this.materialsDir)) {
      const full = path.join(this.materialsDir, entry);
      if (fs.statSync(full).isDirectory()) {
        all.push(...this.readManifest(entry).items);
      }
    }
    return all;
  }

  public getMaterialByRef(ref: string): MaterialItem | undefined {
    const [themeId, matId] = ref.split('/');
    if (!themeId || !matId) return undefined;
    return this.readManifest(themeId).items.find((i) => i.id === matId);
  }

  public upsertSnippetMaterial(input: {
    themeId: string;
    id?: string;
    name: string;
    category: string;
    description?: string;
    html: string;
  }): MaterialItem {
    const safeTheme = safeSegment(input.themeId);
    const dir = this.themeMatDir(safeTheme);
    const manifest = this.readManifest(safeTheme);
    const id = input.id ? safeSegment(input.id) : `snip-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`;
    const now = new Date().toISOString();

    fs.writeFileSync(path.join(dir, 'snippets', `${id}.html`), input.html, 'utf8');
    const existingIdx = manifest.items.findIndex((i) => i.id === id);
    const item: MaterialItem = {
      id,
      themeId: safeTheme,
      kind: 'snippet',
      name: input.name,
      category: input.category || '自定义片段',
      description: input.description,
      html: input.html,
      createdAt: existingIdx >= 0 ? manifest.items[existingIdx].createdAt : now,
      updatedAt: now,
    };
    if (existingIdx >= 0) {
      manifest.items[existingIdx] = item;
    } else {
      manifest.items.unshift(item);
    }
    manifest.categories = Array.from(new Set([...(manifest.categories ?? []), item.category]));
    manifest.updatedAt = now;
    this.writeManifest(manifest);
    return item;
  }

  public addImageMaterial(input: {
    themeId: string;
    name: string;
    category: string;
    description?: string;
    filename: string;
    buffer: Buffer;
  }): MaterialItem {
    const safeTheme = safeSegment(input.themeId);
    const dir = this.themeMatDir(safeTheme);
    const imgDir = path.join(dir, 'images');
    const finalName = this.uniqueFilename(imgDir, input.filename);
    fs.writeFileSync(path.join(imgDir, finalName), input.buffer);

    const manifest = this.readManifest(safeTheme);
    const now = new Date().toISOString();
    const item: MaterialItem = {
      id: `img-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      themeId: safeTheme,
      kind: 'image',
      name: input.name || finalName,
      category: input.category || '视觉配图',
      description: input.description,
      filename: finalName,
      url: `/media/materials/${safeTheme}/images/${encodeURIComponent(finalName)}`,
      createdAt: now,
      updatedAt: now,
    };
    manifest.items.unshift(item);
    manifest.categories = Array.from(new Set([...(manifest.categories ?? []), item.category]));
    manifest.updatedAt = now;
    this.writeManifest(manifest);
    return item;
  }

  public deleteMaterial(themeId: string, id: string): boolean {
    const safeTheme = safeSegment(themeId);
    const safeId = safeSegment(id);
    const dir = this.themeMatDir(safeTheme);
    const manifest = this.readManifest(safeTheme);
    const target = manifest.items.find((i) => i.id === safeId);
    if (!target) return false;

    if (target.kind === 'snippet') {
      const p = path.join(dir, 'snippets', `${safeId}.html`);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    } else if (target.kind === 'image' && target.filename) {
      const p = path.join(dir, 'images', path.basename(target.filename));
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }

    manifest.items = manifest.items.filter((i) => i.id !== safeId);
    manifest.updatedAt = new Date().toISOString();
    this.writeManifest(manifest);
    return true;
  }

  private uniqueFilename(dir: string, rawName: string): string {
    const parsed = path.parse(rawName || 'image.png');
    const safeBase = (parsed.name || 'image').replace(/[^a-zA-Z0-9_\-\u4e00-\u9fa5]/g, '_').slice(0, 60) || 'image';
    const safeExt = (parsed.ext || '.png').toLowerCase().replace(/[^a-z0-9.]/g, '') || '.png';
    let candidate = `${safeBase}${safeExt}`;
    let idx = 1;
    while (fs.existsSync(path.join(dir, candidate))) {
      candidate = `${safeBase}-${idx}${safeExt}`;
      idx++;
    }
    return candidate;
  }
}
