import type { HeadingContext, LayoutDensity, ThemeConfig, ThemeRenderer } from './types.js';

export const CURRENT_THEME_SCHEMA_VERSION = 2;

export const DEFAULT_SANS_FONT =
  "-apple-system,BlinkMacSystemFont,'PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif";
export const DEFAULT_SERIF_FONT = "'Noto Serif SC','Songti SC','STSong',Georgia,serif";
export const DEFAULT_MONO_FONT = "'SF Mono',Consolas,Monaco,monospace";

function leaf(text: string): string {
  return `<span leaf="">${text}</span>`;
}

function escapeText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeAttr(text: string): string {
  return escapeText(text).replace(/"/g, '&quot;');
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.trim().replace('#', '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return `rgba(${r},${g},${b},${alpha})`;
  }
  return hex;
}

function interpolateTemplate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => vars[key] ?? '');
}

function px(n: number): string {
  const clamped = Number.isFinite(n) ? n : 0;
  return `${clamped}px`;
}

/**
 * 原创首发主题 1：「科普 · 素笺」
 * 零文字背景板，冷青克制下划线与着色，预留首尾图，默认无刊号/编者按/目录/感谢语。
 */
export const KEPU_PLAIN_THEME: ThemeConfig = {
  id: 'kepu-plain',
  name: '科普 · 素笺',
  englishName: 'Clear Explainer',
  description: '冷青科学期刊风，顶色条封面、清晰分栏章号、浅底金句卡与要点冲突框，开箱即成刊',
  scenes: '知识科普、原理拆解、事实核查、结构化笔记',
  schemaVersion: CURRENT_THEME_SCHEMA_VERSION,
  density: 'editorial',
  isDefault: true,
  palette: {
    primary: '#0F766E',
    primarySoft: '#F0FDFA',
    primaryBorder: '#99F6E4',
    accent: '#0E7490',
    accentSoft: '#ECFEFF',
    accentText: '#155E75',
    title: '#111827',
    body: '#000000',
    muted: '#64748B',
    divider: '#DCE6E5',
    surface: '#FFFFFF',
    surfaceAlt: '#F4F8F8',
    underlineCss: 'border-bottom:2px solid #5EEAD4;color:#0F766E;font-weight:600;',
  },
  typography: {
    bodyFont: DEFAULT_SANS_FONT,
    headingFont: DEFAULT_SANS_FONT,
    monoFont: DEFAULT_MONO_FONT,
    bodySize: 15,
    headingSize: 18,
    subHeadingSize: 15.5,
    lineHeight: 1.88,
    letterSpacing: 0.4,
    paragraphSpacing: 18,
    sectionPaddingX: 0,
    maxWidth: 677,
  },
  shape: {
    radius: 8,
    borderWidth: 1,
    borderColor: '#CFE2E0',
  },
  defaults: {
    showCover: true,
    showHeaderImage: true,
    showFooterImage: true,
    showIntroQuote: true,
    showToc: true,
    showSignature: true,
    showImageCaption: true,
  },
  variants: {
    cover: 'editorial_bar',
    chapterHeading: 'editorial_index',
    subHeading: 'left_bar',
    quoteCard: 'editorial_tinted',
    conflictCallout: 'badge_strip',
    blockquote: 'left_line',
    list: 'number_pill',
    divider: 'diamond_rule',
    signature: 'minimal_line',
  },
};

/**
 * 原创首发主题 2：「夜谈 · 微墨」
 * 柔和纸白无边框，衬线标题 + 宽松行高 + 温润赭琥珀点缀，预留首尾图，默认零冗余模块。
 */
export const YETAN_INK_THEME: ThemeConfig = {
  id: 'yetan-ink',
  name: '夜谈 · 微墨',
  englishName: 'Quiet Essay',
  description: '微暖纸感文学刊物风，折页细框衬线封面、居中章节眉标、大引号金句卡与温和琥珀点缀',
  scenes: '夜谈思考、个人随笔、书影音观察、慢节奏复盘',
  schemaVersion: CURRENT_THEME_SCHEMA_VERSION,
  density: 'editorial',
  palette: {
    primary: '#8C5E34',
    primarySoft: '#FAF4EC',
    primaryBorder: '#E5D2BC',
    accent: '#A66E38',
    accentSoft: '#FDF7EE',
    accentText: '#784C24',
    title: '#1F1B18',
    body: '#000000',
    muted: '#7E746B',
    divider: '#E6DCD0',
    surface: '#FCF9F5',
    surfaceAlt: '#F5EFE6',
    underlineCss: 'border-bottom:1.5px solid #C8A27A;color:#1F1B18;font-weight:600;',
  },
  typography: {
    bodyFont: DEFAULT_SANS_FONT,
    headingFont: DEFAULT_SERIF_FONT,
    monoFont: DEFAULT_MONO_FONT,
    bodySize: 15,
    headingSize: 18.5,
    subHeadingSize: 15.5,
    lineHeight: 1.96,
    letterSpacing: 0.55,
    paragraphSpacing: 19,
    sectionPaddingX: 0,
    maxWidth: 677,
  },
  shape: {
    radius: 6,
    borderWidth: 1,
    borderColor: '#E2D4C3',
  },
  defaults: {
    showCover: true,
    showHeaderImage: true,
    showFooterImage: true,
    showIntroQuote: true,
    showToc: true,
    showSignature: true,
    showImageCaption: true,
  },
  variants: {
    cover: 'folio_frame',
    chapterHeading: 'centered_quiet',
    subHeading: 'tinted_text',
    quoteCard: 'corner_quote',
    conflictCallout: 'amber_box',
    blockquote: 'boxed',
    list: 'clean_dash',
    divider: 'dots',
    signature: 'receipt',
  },
};

export const BUILTIN_THEME_CONFIGS: ThemeConfig[] = [];

/**
 * 原创主题 3：「问答 · 对谈」
 * 深靛与暖铜轻点缀，无背景盒，清晰问答与对比节奏。
 */
export const DUIHUA_QA_THEME: ThemeConfig = {
  id: 'duihua-qa',
  name: '问答 · 对谈',
  englishName: 'Dialogue Notes',
  description: '深靛与暖铜专栏风，色块封面、胶囊章号、双层语义卡片，适合访谈与观点碰撞',
  scenes: '问答对话、访谈纪要、观点碰撞、播客文稿',
  schemaVersion: CURRENT_THEME_SCHEMA_VERSION,
  density: 'editorial',
  palette: {
    primary: '#334155',
    primarySoft: '#F1F5F9',
    primaryBorder: '#CBD5E1',
    accent: '#B45309',
    accentSoft: '#FFF7ED',
    accentText: '#92400E',
    title: '#0F172A',
    body: '#000000',
    muted: '#64748B',
    divider: '#E2E8F0',
    surface: '#FFFFFF',
    surfaceAlt: '#F8FAFC',
    underlineCss: 'border-bottom:2px solid #D97706;color:#0F172A;font-weight:600;',
  },
  typography: {
    bodyFont: DEFAULT_SANS_FONT,
    headingFont: DEFAULT_SANS_FONT,
    monoFont: DEFAULT_MONO_FONT,
    bodySize: 15,
    headingSize: 17.5,
    subHeadingSize: 15,
    lineHeight: 1.86,
    letterSpacing: 0.35,
    paragraphSpacing: 16,
    sectionPaddingX: 0,
    maxWidth: 677,
  },
  shape: { radius: 8, borderWidth: 1, borderColor: '#CBD5E1' },
  defaults: {
    showCover: true,
    showHeaderImage: true,
    showFooterImage: true,
    showIntroQuote: true,
    showToc: true,
    showSignature: true,
    showImageCaption: true,
  },
  variants: {
    cover: 'card',
    chapterHeading: 'pill_badge',
    subHeading: 'left_bar',
    quoteCard: 'editorial_tinted',
    conflictCallout: 'badge_strip',
    blockquote: 'boxed',
    list: 'number_pill',
    divider: 'hairline',
    signature: 'card',
  },
};

/**
 * 原创主题 4：「清单 · 速读」
 * 鼠尾草绿（契合品牌调性），无文字底色盒，序号清晰利落。
 */
export const QINGDAN_LIST_THEME: ThemeConfig = {
  id: 'qingdan-list',
  name: '清单 · 速读',
  englishName: 'Field Checklist',
  description: '品牌鼠尾草绿工具书风，大号分栏章号、卡片列表与柔和强调框，扫读效率高',
  scenes: '效率清单、书单片单、操作步骤、年度复盘',
  schemaVersion: CURRENT_THEME_SCHEMA_VERSION,
  density: 'editorial',
  palette: {
    primary: '#2D6E56',
    primarySoft: '#ECF4F0',
    primaryBorder: '#B8D5C9',
    accent: '#4A7C67',
    accentSoft: '#F1F7F4',
    accentText: '#1F513F',
    title: '#1A2420',
    body: '#000000',
    muted: '#64736C',
    divider: '#DCE6E1',
    surface: '#FFFFFF',
    surfaceAlt: '#F5F8F6',
    underlineCss: 'border-bottom:2px solid #8CB8A5;color:#1F513F;font-weight:600;',
  },
  typography: {
    bodyFont: DEFAULT_SANS_FONT,
    headingFont: DEFAULT_SANS_FONT,
    monoFont: DEFAULT_MONO_FONT,
    bodySize: 14.5,
    headingSize: 17.5,
    subHeadingSize: 15,
    lineHeight: 1.85,
    letterSpacing: 0.4,
    paragraphSpacing: 16,
    sectionPaddingX: 0,
    maxWidth: 677,
  },
  shape: { radius: 8, borderWidth: 1, borderColor: '#CFE0D8' },
  defaults: {
    showCover: true,
    showHeaderImage: true,
    showFooterImage: true,
    showIntroQuote: true,
    showToc: true,
    showSignature: true,
    showImageCaption: true,
  },
  variants: {
    cover: 'editorial_bar',
    chapterHeading: 'number_split',
    subHeading: 'dot_prefix',
    quoteCard: 'dashed_box',
    conflictCallout: 'amber_box',
    blockquote: 'boxed',
    list: 'number_pill',
    divider: 'diamond_rule',
    signature: 'card',
  },
};

/**
 * 原创主题 5：「书影 · 折页」
 * 柔和暖白与暗绛红点缀，衬线标题 + 上下细线金句。
 */
export const SHUYING_NOTE_THEME: ThemeConfig = {
  id: 'shuying-note',
  name: '书影 · 折页',
  englishName: 'Paperback Folio',
  description: '人文书评折页风，衬线细框封面、居中章节眉标、暗绛红双线引号卡与票据落款',
  scenes: '读书笔记、电影短评、艺术展览、人文漫谈',
  schemaVersion: CURRENT_THEME_SCHEMA_VERSION,
  density: 'editorial',
  palette: {
    primary: '#7F3D45',
    primarySoft: '#FAF2F3',
    primaryBorder: '#E5C6CA',
    accent: '#9E5A62',
    accentSoft: '#FBF5F6',
    accentText: '#693038',
    title: '#231A1B',
    body: '#000000',
    muted: '#7F7274',
    divider: '#E8DCDE',
    surface: '#FDFBFB',
    surfaceAlt: '#F7F1F2',
    underlineCss: 'border-bottom:1.5px solid #C99CA1;color:#693038;font-weight:600;',
  },
  typography: {
    bodyFont: DEFAULT_SANS_FONT,
    headingFont: DEFAULT_SERIF_FONT,
    monoFont: DEFAULT_MONO_FONT,
    bodySize: 15,
    headingSize: 18.5,
    subHeadingSize: 15.5,
    lineHeight: 1.94,
    letterSpacing: 0.45,
    paragraphSpacing: 18,
    sectionPaddingX: 0,
    maxWidth: 677,
  },
  shape: { radius: 6, borderWidth: 1, borderColor: '#E5D1D4' },
  defaults: {
    showCover: true,
    showHeaderImage: true,
    showFooterImage: true,
    showIntroQuote: true,
    showToc: true,
    showSignature: true,
    showImageCaption: true,
  },
  variants: {
    cover: 'folio_frame',
    chapterHeading: 'centered_quiet',
    subHeading: 'underline',
    quoteCard: 'corner_quote',
    conflictCallout: 'badge_strip',
    blockquote: 'boxed',
    list: 'clean_dash',
    divider: 'diamond_rule',
    signature: 'receipt',
  },
};

/**
 * 原创主题 6：「黑白 · 报刊」
 * 纯墨黑与炭灰，零彩色干扰，靠字重/间距/细线撑起高级感。
 */
export const BAOKAN_MONO_THEME: ThemeConfig = {
  id: 'baokan-mono',
  name: '黑白 · 报刊',
  englishName: 'Mono Broadsheet',
  description: '纯粹黑白灰报刊头版风，粗黑通栏报头、栏号横线章节与双实线金句框，高级耐看',
  scenes: '深度评论、时代观察、严肃写作、长篇纪实',
  schemaVersion: CURRENT_THEME_SCHEMA_VERSION,
  density: 'editorial',
  palette: {
    primary: '#18181B',
    primarySoft: '#F4F4F5',
    primaryBorder: '#D4D4D8',
    accent: '#3F3F46',
    accentSoft: '#F4F4F5',
    accentText: '#18181B',
    title: '#09090B',
    body: '#000000',
    muted: '#71717A',
    divider: '#D4D4D8',
    surface: '#FFFFFF',
    surfaceAlt: '#F8F8F8',
    underlineCss: 'border-bottom:2px solid #18181B;color:#09090B;font-weight:600;',
  },
  typography: {
    bodyFont: DEFAULT_SANS_FONT,
    headingFont: DEFAULT_SERIF_FONT,
    monoFont: DEFAULT_MONO_FONT,
    bodySize: 15,
    headingSize: 18.5,
    subHeadingSize: 15.5,
    lineHeight: 1.9,
    letterSpacing: 0.4,
    paragraphSpacing: 18,
    sectionPaddingX: 0,
    maxWidth: 677,
  },
  shape: { radius: 2, borderWidth: 1, borderColor: '#D4D4D8' },
  defaults: {
    showCover: true,
    showHeaderImage: true,
    showFooterImage: true,
    showIntroQuote: true,
    showToc: true,
    showSignature: true,
    showImageCaption: true,
  },
  variants: {
    cover: 'masthead',
    chapterHeading: 'broadsheet_rule',
    subHeading: 'underline',
    quoteCard: 'double_rule',
    conflictCallout: 'amber_box',
    blockquote: 'left_line',
    list: 'clean_number',
    divider: 'hairline',
    signature: 'receipt',
  },
};

export const DEFAULT_STARTER_THEMES: ThemeConfig[] = [
  KEPU_PLAIN_THEME,
  YETAN_INK_THEME,
  DUIHUA_QA_THEME,
  QINGDAN_LIST_THEME,
  SHUYING_NOTE_THEME,
  BAOKAN_MONO_THEME,
];

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * 校验并补全 JSON Theme 配置，防止缺字段导致编译异常。
 */
export function validateThemeConfig(raw: unknown): { ok: boolean; theme?: ThemeConfig; error?: string } {
  if (!isRecord(raw)) {
    return { ok: false, error: '主题配置必须是 JSON 对象' };
  }
  const id = typeof raw.id === 'string' ? raw.id.trim() : '';
  if (!id || !/^[a-zA-Z0-9_-]{2,64}$/.test(id)) {
    return { ok: false, error: '主题 id 必须是 2-64 位字母、数字、下划线或短横线' };
  }
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) {
    return { ok: false, error: '主题名称 name 不能为空' };
  }

  const base = KEPU_PLAIN_THEME;
  const p = isRecord(raw.palette) ? raw.palette : {};
  const t = isRecord(raw.typography) ? raw.typography : {};
  const s = isRecord(raw.shape) ? raw.shape : {};
  const d = isRecord(raw.defaults) ? raw.defaults : {};
  const v = isRecord(raw.variants) ? raw.variants : {};

  const str = (val: unknown, fallback: string) => (typeof val === 'string' && val.trim() ? val.trim() : fallback);
  const num = (val: unknown, fallback: number, min: number, max: number) => {
    const n = typeof val === 'number' ? val : Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };
  const bool = (val: unknown, fallback: boolean) => (typeof val === 'boolean' ? val : fallback);

  const primary = str(p.primary, base.palette.primary);
  const borderColor = str(s.borderColor, str(p.divider, base.palette.divider));

  const theme: ThemeConfig = {
    id,
    name,
    englishName: str(raw.englishName, name),
    description: str(raw.description, '自定义 JSON 主题'),
    scenes: str(raw.scenes, '通用公众号排版'),
    readonly: Boolean(raw.readonly),
    isDefault: Boolean(raw.isDefault),
    schemaVersion: typeof raw.schemaVersion === 'number' ? raw.schemaVersion : 1,
    density: raw.density === 'plain' || raw.density === 'editorial' || raw.density === 'rich' ? raw.density : undefined,
    palette: {
      primary,
      primarySoft: str(p.primarySoft, base.palette.primarySoft),
      primaryBorder: str(p.primaryBorder, base.palette.primaryBorder),
      accent: str(p.accent, primary),
      accentSoft: str(p.accentSoft, base.palette.accentSoft),
      accentText: str(p.accentText, primary),
      title: str(p.title, base.palette.title),
      body: str(p.body, base.palette.body),
      muted: str(p.muted, base.palette.muted),
      divider: str(p.divider, base.palette.divider),
      surface: str(p.surface, base.palette.surface),
      surfaceAlt: str(p.surfaceAlt, base.palette.surfaceAlt),
      underlineCss: str(p.underlineCss, `border-bottom:2px solid ${hexToRgba(primary, 0.45)};color:${primary};font-weight:600;`),
    },
    typography: {
      bodyFont: str(t.bodyFont, base.typography.bodyFont),
      headingFont: str(t.headingFont, base.typography.headingFont),
      monoFont: str(t.monoFont, base.typography.monoFont),
      bodySize: num(t.bodySize, base.typography.bodySize, 12, 20),
      headingSize: num(t.headingSize, base.typography.headingSize, 15, 26),
      subHeadingSize: num(t.subHeadingSize, base.typography.subHeadingSize, 13, 22),
      lineHeight: num(t.lineHeight, base.typography.lineHeight, 1.35, 2.5),
      letterSpacing: num(t.letterSpacing, base.typography.letterSpacing, 0, 3),
      paragraphSpacing: num(t.paragraphSpacing, base.typography.paragraphSpacing, 6, 40),
      sectionPaddingX: num(t.sectionPaddingX, base.typography.sectionPaddingX, 0, 40),
      maxWidth: num(t.maxWidth, base.typography.maxWidth, 360, 800),
    },
    shape: {
      radius: num(s.radius, base.shape.radius, 0, 24),
      borderWidth: num(s.borderWidth, base.shape.borderWidth, 0, 4),
      borderColor,
    },
    defaults: {
      showCover: bool(d.showCover, true),
      showHeaderImage: bool(d.showHeaderImage, true),
      showFooterImage: bool(d.showFooterImage, true),
      showIntroQuote: bool(d.showIntroQuote, false),
      showToc: bool(d.showToc, false),
      showSignature: bool(d.showSignature, false),
      showImageCaption: bool(d.showImageCaption, true),
      headerImage: typeof d.headerImage === 'string' && d.headerImage.trim() ? d.headerImage.trim() : undefined,
      footerImage: typeof d.footerImage === 'string' && d.footerImage.trim() ? d.footerImage.trim() : undefined,
    },
    variants: {
      cover: str(v.cover, base.variants.cover) as ThemeConfig['variants']['cover'],
      chapterHeading: str(v.chapterHeading, base.variants.chapterHeading) as ThemeConfig['variants']['chapterHeading'],
      subHeading: str(v.subHeading, base.variants.subHeading) as ThemeConfig['variants']['subHeading'],
      quoteCard: str(v.quoteCard, base.variants.quoteCard) as ThemeConfig['variants']['quoteCard'],
      conflictCallout: str(v.conflictCallout, base.variants.conflictCallout) as ThemeConfig['variants']['conflictCallout'],
      blockquote: str(v.blockquote, base.variants.blockquote) as ThemeConfig['variants']['blockquote'],
      list: str(v.list, base.variants.list) as ThemeConfig['variants']['list'],
      divider: str(v.divider, base.variants.divider) as ThemeConfig['variants']['divider'],
      signature: str(v.signature, base.variants.signature) as ThemeConfig['variants']['signature'],
    },
    slotTemplates: isRecord(raw.slotTemplates) ? (raw.slotTemplates as ThemeConfig['slotTemplates']) : undefined,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
  };

  return { ok: true, theme };
}

export function cloneThemeConfig(base: ThemeConfig, overrides?: Partial<ThemeConfig>): ThemeConfig {
  return {
    ...base,
    ...overrides,
    palette: { ...base.palette, ...(overrides?.palette ?? {}) },
    typography: { ...base.typography, ...(overrides?.typography ?? {}) },
    shape: { ...base.shape, ...(overrides?.shape ?? {}) },
    defaults: { ...base.defaults, ...(overrides?.defaults ?? {}) },
    variants: { ...base.variants, ...(overrides?.variants ?? {}) },
    slotTemplates: base.slotTemplates ? { ...base.slotTemplates, ...(overrides?.slotTemplates ?? {}) } : overrides?.slotTemplates,
  };
}

/**
 * 根据「素净 / 刊物 / 浓墨」三档排版力度动态调整主题视觉密度（保留主题配色基因）。
 */
export function applyDensityToThemeConfig(config: ThemeConfig, density: LayoutDensity): ThemeConfig {
  if (density === 'plain') {
    return cloneThemeConfig(config, {
      density: 'plain',
      variants: {
        cover: 'minimal',
        chapterHeading: 'minimal_bar',
        subHeading: 'dot_prefix',
        quoteCard: 'left_line_open',
        conflictCallout: 'left_rule_open',
        blockquote: 'left_line',
        list: 'clean_number',
        divider: 'short_rule',
        signature: 'minimal_line',
      },
    });
  }
  if (density === 'rich') {
    return cloneThemeConfig(config, {
      density: 'rich',
      variants: {
        ...config.variants,
        cover: config.variants.cover === 'masthead' ? 'masthead' : 'card',
        chapterHeading: config.variants.chapterHeading === 'broadsheet_rule' ? 'broadsheet_rule' : 'pill_badge',
        quoteCard: config.variants.quoteCard === 'double_rule' ? 'double_rule' : 'corner_quote',
        conflictCallout: 'badge_strip',
        blockquote: 'boxed',
        list: 'number_pill',
        divider: 'diamond_rule',
        signature: 'card',
      },
    });
  }
  return cloneThemeConfig(config, { density: 'editorial' });
}

/**
 * 将纯 JSON ThemeConfig 确定性编译为 100% 合规的 ThemeRenderer。
 * 绝不输出 <div>、class、id、var(--x) 或渐变背景；所有文本包裹 <span leaf="">。
 */
export function buildThemeRenderer(config: ThemeConfig): ThemeRenderer {
  const { palette: p, typography: ty, shape: sh, variants: v, slotTemplates: tpl } = config;
  const padX = px(ty.sectionPaddingX);
  const borderCol = sh.borderColor || p.divider;
  const bw = sh.borderWidth > 0 ? `${sh.borderWidth}px` : '0px';
  const r = px(sh.radius);
  const pGap = px(ty.paragraphSpacing);
  const primaryUnderline = p.underlineCss || `border-bottom:2px solid ${hexToRgba(p.primary, 0.45)};color:${p.primary};font-weight:600;`;
  const accentSoftBg = hexToRgba(p.accent, 0.12);
  const primarySoftBg = hexToRgba(p.primary, 0.08);

  return {
    meta: {
      id: config.id,
      name: config.name,
      englishName: config.englishName,
      description: config.description,
      scenes: config.scenes,
      palette: p,
      readonly: config.readonly,
      source: config.readonly ? 'builtin' : 'json',
    },
    config,
    inlineStyles: {
      bold: `color:${p.title};font-weight:700;`,
      highlight: `background:${accentSoftBg};color:${p.title};padding:1px 4px;border-radius:3px;font-weight:600;`,
      underline: primaryUnderline,
      strike: `color:${p.muted};text-decoration:line-through;padding:0 2px;`,
      conflictInline: `border-bottom:2px solid ${p.accent};color:${p.accentText};font-weight:600;padding:0 1px;`,
      anchorBold: `color:${p.primary};font-weight:700;border-bottom:1.5px solid ${hexToRgba(p.primary, 0.45)};`,
      link: `color:${p.primary};text-decoration:none;border-bottom:1px solid ${hexToRgba(p.primary, 0.5)};`,
    },
    wrapDocument(innerHtml: string): string {
      return `<section style="max-width:${px(ty.maxWidth)};margin:0 auto;background:${p.surface};font-family:${ty.bodyFont};color:${p.body};line-height:${ty.lineHeight};letter-spacing:${ty.letterSpacing}px;padding:10px 0 24px;box-sizing:border-box;">\n${innerHtml}\n</section>`;
    },
    renderHeaderImage(src: string, alt?: string): string {
      const safeSrc = escapeAttr(src);
      const safeAlt = alt ? escapeAttr(alt) : '';
      return `<section style="margin:0 ${padX} ${px(ty.paragraphSpacing + 6)};text-align:center;">\n  <span leaf=""><img src="${safeSrc}" alt="${safeAlt}" style="max-width:100%;height:auto;display:block;margin:0 auto;border-radius:${r};"></span>\n</section>`;
    },
    renderFooterImage(src: string, alt?: string): string {
      const safeSrc = escapeAttr(src);
      const safeAlt = alt ? escapeAttr(alt) : '';
      return `<section style="margin:${px(ty.paragraphSpacing + 12)} ${padX} 8px;text-align:center;">\n  <span leaf=""><img src="${safeSrc}" alt="${safeAlt}" style="max-width:100%;height:auto;display:block;margin:0 auto;border-radius:${r};"></span>\n</section>`;
    },
    renderCover({ title, subtitle, dateLabel, chapterCount }): string {
      const safeTitle = escapeText(title);
      const safeSub = subtitle ? escapeText(subtitle) : '';
      if (tpl?.cover) {
        return interpolateTemplate(tpl.cover, {
          title: safeTitle,
          subtitle: safeSub,
          dateLabel: escapeText(dateLabel),
          chapterCount: String(chapterCount),
        });
      }
      if (v.cover === 'none') return '';
      if (v.cover === 'minimal') {
        return `<section style="margin:14px ${padX} ${px(ty.paragraphSpacing + 10)};padding:0 0 16px;">\n  <p style="margin:0 0 ${safeSub ? '10px' : '12px'};font-size:${px(ty.headingSize + 4)};font-weight:800;color:${p.title};line-height:1.42;letter-spacing:0.2px;font-family:${ty.headingFont};">${leaf(safeTitle)}</p>${
          safeSub ? `\n  <p style="margin:0 0 12px;font-size:13.5px;color:${p.muted};line-height:1.75;">${leaf(safeSub)}</p>` : ''
        }\n  <p style="margin:0;line-height:0;font-size:0;"><span style="display:inline-block;width:38px;height:2.5px;background:${p.primary};"><span leaf=""><br></span></span></p>\n</section>`;
      }
      if (v.cover === 'editorial_bar') {
        return `<section style="margin:10px ${padX} 26px;background:${p.surfaceAlt};border:${bw} solid ${borderCol};border-top:4px solid ${p.primary};border-radius:0 0 ${r} ${r};padding:22px 20px 18px;">\n  <section style="display:flex;align-items:center;justify-content:space-between;margin-bottom:14px;">\n    <span style="display:inline-block;background:${p.primarySoft};color:${p.primary};border:1px solid ${p.primaryBorder};font-size:10px;font-weight:700;letter-spacing:1.6px;padding:2px 8px;border-radius:3px;">${leaf(escapeText(config.name))}</span>\n    <span style="font-size:10.5px;color:${p.muted};letter-spacing:1px;">${leaf(escapeText(dateLabel))}</span>\n  </section>\n  <p style="margin:0 0 ${safeSub ? '10px' : '12px'};font-size:${px(ty.headingSize + 4)};font-weight:800;color:${p.title};line-height:1.4;font-family:${ty.headingFont};">${leaf(safeTitle)}</p>${
          safeSub ? `\n  <p style="margin:0 0 12px;font-size:13px;color:${p.muted};line-height:1.7;">${leaf(safeSub)}</p>` : ''
        }\n  <section style="display:flex;align-items:center;gap:8px;padding-top:10px;border-top:1px solid ${p.divider};">\n    <span style="display:inline-block;width:22px;height:2px;background:${p.primary};"><span leaf=""><br></span></span>\n    <span style="font-size:10.5px;color:${p.muted};letter-spacing:0.8px;">${leaf(chapterCount > 0 ? `${chapterCount} 个章节` : '精选阅读')}</span>\n  </section>\n</section>`;
      }
      if (v.cover === 'folio_frame') {
        return `<section style="margin:10px ${padX} 28px;border:1px solid ${borderCol};border-radius:${r};padding:6px;background:${p.surface};">\n  <section style="border:1px solid ${hexToRgba(p.primary, 0.25)};padding:24px 20px 20px;text-align:center;background:${p.primarySoft};">\n    <p style="margin:0 0 12px;font-size:10px;font-weight:700;color:${p.primary};letter-spacing:2.4px;">${leaf(`${escapeText(config.englishName).toUpperCase()} · ${escapeText(dateLabel)}`)}</p>\n    <p style="margin:0 0 12px;font-size:${px(ty.headingSize + 3.5)};font-weight:700;color:${p.title};line-height:1.48;font-family:${ty.headingFont};">${leaf(safeTitle)}</p>\n    <p style="margin:0;line-height:0;font-size:0;"><span style="display:inline-block;width:32px;height:1.5px;background:${p.primary};"><span leaf=""><br></span></span></p>${
          safeSub ? `\n    <p style="margin:12px 0 0;font-size:12.5px;color:${p.muted};line-height:1.7;">${leaf(safeSub)}</p>` : ''
        }\n  </section>\n</section>`;
      }
      if (v.cover === 'masthead') {
        return `<section style="margin:10px ${padX} 28px;border-top:4px solid ${p.primary};border-bottom:1.5px solid ${p.primary};padding:14px 0 18px;">\n  <section style="display:flex;align-items:center;justify-content:space-between;padding-bottom:10px;margin-bottom:14px;border-bottom:1px solid ${p.divider};">\n    <span style="font-size:10.5px;font-weight:800;color:${p.primary};letter-spacing:2px;">${leaf(escapeText(config.name))}</span>\n    <span style="font-size:10px;color:${p.muted};letter-spacing:1.2px;">${leaf(`${escapeText(dateLabel)}${chapterCount > 0 ? ` · ${chapterCount} PARTS` : ''}`)}</span>\n  </section>\n  <p style="margin:0${safeSub ? ' 0 10px' : ''};font-size:${px(ty.headingSize + 5)};font-weight:900;color:${p.title};line-height:1.36;font-family:${ty.headingFont};">${leaf(safeTitle)}</p>${
          safeSub ? `\n  <p style="margin:0;font-size:13px;color:${p.muted};line-height:1.7;">${leaf(safeSub)}</p>` : ''
        }\n</section>`;
      }
      // card
      return `<section style="margin:0 ${padX} 26px;background:${p.surface};border:${bw} solid ${borderCol};border-radius:${r};overflow:hidden;">\n  <section style="padding:24px 22px 20px;">\n    <section style="display:flex;align-items:center;gap:8px;margin-bottom:14px;">\n      <span style="display:inline-block;width:6px;height:6px;background:${p.primary};border-radius:50%;"><span leaf=""><br></span></span>\n      <span style="font-size:10.5px;font-weight:700;letter-spacing:1.8px;color:${p.primary};">${leaf(escapeText(config.englishName).toUpperCase())}</span>\n      <section style="flex:1;height:1px;background:${p.divider};"><span leaf=""><br></span></section>\n      <span style="font-size:10px;color:${p.muted};">${leaf(escapeText(dateLabel))}</span>\n    </section>\n    <p style="font-size:${px(ty.headingSize + 4)};font-weight:800;color:${p.title};margin:0 0 10px;line-height:1.4;font-family:${ty.headingFont};">${leaf(safeTitle)}</p>\n    <section style="width:40px;height:2.5px;background:${p.primary};border-radius:2px;margin-bottom:8px;"><span leaf=""><br></span></section>${
        safeSub ? `\n    <p style="font-size:13px;color:${p.muted};margin:0;line-height:1.7;">${leaf(safeSub)}</p>` : ''
      }\n  </section>\n  <section style="background:${p.primary};padding:9px 22px;display:flex;align-items:center;justify-content:space-between;">\n    <p style="font-size:11.5px;color:#FFFFFF;margin:0;font-weight:600;">${leaf(escapeText(config.name))}</p>\n    <span style="font-size:10px;color:rgba(255,255,255,0.85);letter-spacing:1px;">${leaf(chapterCount > 0 ? `${chapterCount} PARTS` : 'READ')}</span>\n  </section>\n</section>`;
    },
    renderIntroQuote(innerHtml: string): string {
      if (tpl?.introQuote) {
        return interpolateTemplate(tpl.introQuote, { innerHtml });
      }
      if (v.blockquote === 'left_line' || v.blockquote === 'indented_muted') {
        return `<section style="margin:0 ${padX} ${px(ty.paragraphSpacing + 6)};padding:2px 0 2px 14px;border-left:2px solid ${p.primary};">\n  <p style="margin:0;font-size:${px(ty.bodySize - 0.5)};color:${p.muted};line-height:${ty.lineHeight};text-align:justify;">${innerHtml}</p>\n</section>`;
      }
      return `<section style="margin:0 ${padX} 24px;background:${p.primarySoft};border-left:3px solid ${p.primary};border-radius:0 ${r} ${r} 0;padding:14px 18px;">\n  <p style="margin:0;font-size:${px(ty.bodySize - 0.5)};color:${p.body};line-height:1.85;text-align:justify;">${innerHtml}</p>\n</section>`;
    },
    renderToc(chapters: HeadingContext[]): string {
      const picked = chapters.slice(0, 4);
      if (picked.length < 2) return '';
      const rows = picked
        .map(
          (c, i) =>
            `<p style="margin:0 0 ${i === picked.length - 1 ? '0' : '7px'};font-size:13px;color:${p.body};line-height:1.55;"><span style="display:inline-block;background:${p.primarySoft};color:${p.primary};font-size:10.5px;font-weight:700;padding:1px 6px;border-radius:3px;margin-right:8px;">${leaf(String(c.index).padStart(2, '0'))}</span>${leaf(escapeText(c.title))}</p>`
        )
        .join('\n  ');
      return `<section style="margin:0 ${padX} ${px(ty.paragraphSpacing + 8)};padding:12px 14px;background:${p.surfaceAlt};border:${bw} solid ${p.divider};border-radius:${r};">\n  <p style="margin:0 0 8px;font-size:10px;font-weight:700;color:${p.muted};letter-spacing:1.8px;">${leaf(`目录 · ${picked.length} PARTS`)}</p>\n  ${rows}\n</section>`;
    },
    renderChapterHeading(ctx: HeadingContext): string {
      const safeTitle = escapeText(ctx.title);
      const topGap = ctx.index === 1 ? '20px' : '38px';
      if (tpl?.chapterHeading) {
        return interpolateTemplate(tpl.chapterHeading, {
          index: String(ctx.index),
          num: String(ctx.index).padStart(2, '0'),
          title: safeTitle,
          enLabel: escapeText(ctx.enLabel),
        });
      }
      if (v.chapterHeading === 'minimal_bar') {
        return `<section style="margin:${topGap} ${padX} 16px;">\n  <p style="margin:0;font-size:${px(ty.headingSize)};font-weight:800;color:${p.title};line-height:1.45;font-family:${ty.headingFont};border-left:3px solid ${p.primary};padding-left:10px;">${leaf(safeTitle)}</p>\n</section>`;
      }
      if (v.chapterHeading === 'accent_underline') {
        return `<section style="margin:${topGap} ${padX} 18px;">\n  <p style="margin:0;font-size:${px(ty.headingSize)};font-weight:800;color:${p.title};line-height:1.5;font-family:${ty.headingFont};"><span style="border-bottom:2.5px solid ${p.primary};padding-bottom:4px;">${leaf(safeTitle)}</span></p>\n</section>`;
      }
      if (v.chapterHeading === 'centered_quiet') {
        const num = String(ctx.index).padStart(2, '0');
        return `<section style="margin:${topGap} ${padX} 20px;text-align:center;">\n  <p style="margin:0 0 6px;font-size:10px;font-weight:700;color:${p.primary};letter-spacing:2.4px;">${leaf(`— ${num} —`)}</p>\n  <p style="margin:0 0 8px;font-size:${px(ty.headingSize)};font-weight:700;color:${p.title};line-height:1.5;font-family:${ty.headingFont};letter-spacing:0.8px;">${leaf(safeTitle)}</p>\n  <p style="margin:0;line-height:0;font-size:0;"><span style="display:inline-block;width:30px;height:1.5px;background:${p.primary};"><span leaf=""><br></span></span></p>\n</section>`;
      }
      if (v.chapterHeading === 'editorial_index') {
        const numLabel = ctx.isLast ? 'END' : String(ctx.index).padStart(2, '0');
        return `<section style="margin:${topGap} ${padX} 18px;display:flex;align-items:center;gap:12px;padding-bottom:10px;border-bottom:1px solid ${p.divider};">\n  <span style="display:inline-block;background:${p.primary};color:#FFFFFF;font-size:12px;font-weight:800;padding:4px 9px;border-radius:4px;letter-spacing:0.8px;flex-shrink:0;">${leaf(numLabel)}</span>\n  <section style="flex:1;min-width:0;">\n    <p style="margin:0;font-size:${px(ty.headingSize)};font-weight:800;color:${p.title};line-height:1.38;font-family:${ty.headingFont};">${leaf(safeTitle)}</p>\n    <p style="margin:2px 0 0;font-size:9.5px;font-weight:600;color:${p.muted};letter-spacing:1.4px;">${leaf(escapeText(ctx.enLabel))}</p>\n  </section>\n</section>`;
      }
      if (v.chapterHeading === 'broadsheet_rule') {
        const num = String(ctx.index).padStart(2, '0');
        return `<section style="margin:${topGap} ${padX} 18px;border-top:2px solid ${p.primary};padding-top:10px;">\n  <section style="display:flex;align-items:baseline;gap:10px;">\n    <span style="font-size:11px;font-weight:800;color:${p.primary};letter-spacing:1.6px;flex-shrink:0;">${leaf(`PART ${num}`)}</span>\n    <span style="font-size:9.5px;color:${p.muted};letter-spacing:1.2px;">${leaf(escapeText(ctx.enLabel))}</span>\n  </section>\n  <p style="margin:4px 0 0;font-size:${px(ty.headingSize + 0.5)};font-weight:800;color:${p.title};line-height:1.42;font-family:${ty.headingFont};">${leaf(safeTitle)}</p>\n</section>`;
      }
      if (v.chapterHeading === 'pill_badge') {
        const num = ctx.isLast ? 'FIN' : `0${ctx.index}`.slice(-2);
        return `<section style="margin:${topGap} ${padX} 18px;">\n  <p style="margin:0 0 6px;"><span style="display:inline-block;background:${p.primarySoft};color:${p.primary};border:1px solid ${p.primaryBorder};font-size:10px;font-weight:800;letter-spacing:1.5px;padding:2px 8px;border-radius:999px;">${leaf(`SECTION ${num}`)}</span></p>\n  <p style="margin:0;font-size:${px(ty.headingSize)};font-weight:800;color:${p.title};line-height:1.42;font-family:${ty.headingFont};">${leaf(safeTitle)}</p>\n</section>`;
      }
      if (v.chapterHeading === 'badge_serif') {
        return `<section style="margin:${topGap} ${padX} 18px;border-top:1px solid ${p.divider};padding-top:14px;">\n  <p style="margin:0;font-size:${px(ty.headingSize)};font-weight:800;color:${p.title};line-height:1.5;font-family:${ty.headingFont};"><span style="color:${p.primary};font-weight:800;margin-right:8px;">${leaf(String(ctx.index).padStart(2, '0'))}</span>${leaf(safeTitle)}</p>\n</section>`;
      }
      // number_split
      const numLabel = ctx.isLast ? '///' : String(ctx.index).padStart(2, '0');
      return `<section style="margin:${topGap} ${padX} 18px;display:flex;align-items:center;gap:12px;">\n  <span style="font-size:22px;font-weight:900;color:${p.primary};line-height:1;flex-shrink:0;">${leaf(numLabel)}</span>\n  <span style="display:inline-block;width:1px;height:24px;background:${p.divider};flex-shrink:0;"><span leaf=""><br></span></span>\n  <p style="margin:0;font-size:${px(ty.headingSize)};font-weight:800;color:${p.title};line-height:1.4;font-family:${ty.headingFont};">${leaf(safeTitle)}</p>\n</section>`;
    },
    renderSubHeading(innerHtml: string): string {
      if (tpl?.subHeading) {
        return interpolateTemplate(tpl.subHeading, { innerHtml });
      }
      if (v.subHeading === 'underline') {
        return `<p style="margin:24px ${padX} 12px;font-size:${px(ty.subHeadingSize)};font-weight:700;color:${p.title};line-height:1.55;font-family:${ty.headingFont};"><span style="border-bottom:2px solid ${hexToRgba(p.primary, 0.55)};padding-bottom:2px;">${innerHtml}</span></p>`;
      }
      if (v.subHeading === 'dot_prefix') {
        return `<p style="margin:24px ${padX} 12px;font-size:${px(ty.subHeadingSize)};font-weight:700;color:${p.title};line-height:1.55;font-family:${ty.headingFont};"><span style="color:${p.primary};margin-right:7px;">${leaf('▪')}</span>${innerHtml}</p>`;
      }
      if (v.subHeading === 'tinted_text') {
        return `<p style="margin:24px ${padX} 12px;font-size:${px(ty.subHeadingSize)};font-weight:700;color:${p.primary};line-height:1.55;font-family:${ty.headingFont};">${innerHtml}</p>`;
      }
      // left_bar
      return `<p style="margin:24px ${padX} 12px;font-size:${px(ty.subHeadingSize)};font-weight:700;color:${p.title};line-height:1.55;border-left:3px solid ${p.primary};padding-left:10px;font-family:${ty.headingFont};">${innerHtml}</p>`;
    },
    renderParagraph(innerHtml: string): string {
      return `<p style="margin:0 ${padX} ${pGap};font-size:${px(ty.bodySize)};color:${p.body};line-height:${ty.lineHeight};letter-spacing:${ty.letterSpacing}px;text-align:justify;">${innerHtml}</p>`;
    },
    renderBlockquote(innerHtml: string): string {
      if (v.blockquote === 'left_line') {
        return `<section style="margin:18px ${padX} ${px(ty.paragraphSpacing + 4)};padding:2px 0 2px 14px;border-left:2px solid ${p.primary};">\n  <p style="margin:0;font-size:${px(ty.bodySize - 0.5)};color:${p.muted};line-height:${ty.lineHeight};text-align:justify;">${innerHtml}</p>\n</section>`;
      }
      if (v.blockquote === 'indented_muted') {
        return `<section style="margin:18px ${padX} ${px(ty.paragraphSpacing + 4)};padding:0 16px;">\n  <p style="margin:0;font-size:${px(ty.bodySize - 0.5)};color:${p.muted};line-height:${ty.lineHeight};text-align:justify;">${innerHtml}</p>\n</section>`;
      }
      return `<section style="margin:18px ${padX} 22px;background:${p.surfaceAlt};border:${bw} dashed ${borderCol};border-radius:${r};padding:12px 16px;text-align:justify;">\n  <p style="font-size:${px(ty.bodySize - 0.5)};color:${p.body};margin:0;line-height:1.8;">${innerHtml}</p>\n</section>`;
    },
    renderQuoteCard(innerHtml: string, opts): string {
      const st = opts?.style;
      const accent = st?.accentColor || p.primary;
      const textCol = st?.textColor || p.title;
      const bgCol = st?.bgColor || p.primarySoft;
      const fSize = (baseDelta = 0.5) => (st?.fontSize ? `${st.fontSize}px` : px(ty.bodySize + baseDelta));
      const fw = st?.bold === false ? '400' : '700';
      const fs = st?.italic === true ? 'font-style:italic;' : '';
      const ls = typeof st?.letterSpacing === 'number' ? `letter-spacing:${st.letterSpacing}px;` : '';
      const td = st?.underline === true ? 'text-decoration:underline;' : '';

      if (tpl?.quoteCard) {
        return interpolateTemplate(tpl.quoteCard, {
          innerHtml,
          label: escapeText(opts?.label || ''),
        });
      }
      if (v.quoteCard === 'left_line_open') {
        const openBg = st?.bgColor ? `background:${st.bgColor};padding:10px 14px;border-radius:0 ${r} ${r} 0;` : 'padding:4px 0 4px 14px;';
        return `<section style="margin:22px ${padX} 24px;${openBg}border-left:2.5px solid ${accent};">\n  <p style="margin:0;font-size:${fSize(0.5)};line-height:${ty.lineHeight};color:${st?.textColor || p.primary};font-weight:${fw};${fs}${ls}${td}text-align:justify;">${innerHtml}</p>\n</section>`;
      }
      if (v.quoteCard === 'underline_open') {
        const openBg = st?.bgColor ? `background:${st.bgColor};border-radius:${r};padding:12px 14px;` : 'padding:6px 8px;';
        return `<section style="margin:24px ${padX} 26px;text-align:center;${openBg}">\n  <p style="margin:0;font-size:${fSize(1)};line-height:${ty.lineHeight};color:${textCol};font-weight:${fw};font-family:${ty.headingFont};${fs}${ls}"><span style="border-bottom:2px solid ${hexToRgba(accent, 0.55)};padding-bottom:3px;${td}">${innerHtml}</span></p>\n</section>`;
      }
      if (v.quoteCard === 'double_rule') {
        const ruleCol = st?.accentColor || p.primary;
        return `<section style="margin:24px ${padX} 26px;background:${st?.bgColor || p.surface};border-top:2px solid ${ruleCol};border-bottom:1px solid ${st?.accentColor ? ruleCol : p.divider};padding:16px 14px;text-align:center;">\n  <p style="margin:0;font-size:${fSize(1)};font-weight:${fw};color:${textCol};line-height:1.85;font-family:${ty.headingFont};${fs}${ls}${td}"><span style="color:${accent};margin-right:4px;">${leaf('「')}</span>${innerHtml}<span style="color:${accent};margin-left:4px;">${leaf('」')}</span></p>\n</section>`;
      }
      if (v.quoteCard === 'editorial_tinted') {
        const quoteLabel = opts?.label !== undefined ? opts.label.trim() : 'HIGHLIGHT · 金句';
        const labelHtml = quoteLabel
          ? `\n  <p style="margin:0 0 6px;font-size:10px;font-weight:800;color:${accent};letter-spacing:1.8px;">${leaf(escapeText(quoteLabel))}</p>`
          : '';
        return `<section style="margin:22px ${padX} 24px;background:${bgCol};border:1px solid ${st?.accentColor ? accent : p.primaryBorder};border-left:4px solid ${accent};border-radius:0 ${r} ${r} 0;padding:14px 18px;">${labelHtml}\n  <p style="margin:0;font-size:${fSize(0.5)};line-height:1.85;color:${st?.textColor || p.title};font-weight:${fw};${fs}${ls}${td}text-align:justify;">${innerHtml}</p>\n</section>`;
      }
      if (v.quoteCard === 'corner_quote') {
        return `<section style="margin:24px ${padX} 26px;background:${bgCol};border:1px solid ${st?.accentColor ? accent : p.primaryBorder};border-radius:${r};padding:18px 20px;text-align:center;">\n  <p style="margin:0 0 4px;font-size:24px;line-height:1;font-family:Georgia,serif;color:${accent};font-weight:700;">${leaf('“')}</p>\n  <p style="margin:0;font-size:${fSize(1)};line-height:1.88;color:${textCol};font-weight:${fw};font-family:${ty.headingFont};${fs}${ls}${td}">${innerHtml}</p>\n  <p style="margin:8px 0 0;line-height:0;font-size:0;"><span style="display:inline-block;width:28px;height:2px;background:${accent};"><span leaf=""><br></span></span></p>\n</section>`;
      }
      // dashed_box
      return `<section style="margin:20px ${padX} 24px;background:${st?.bgColor || p.surface};border:${bw} dashed ${st?.accentColor ? accent : p.primaryBorder};border-radius:${r};padding:16px 18px;text-align:center;">\n  <p style="margin:0;font-size:${fSize(0.5)};line-height:1.8;color:${st?.textColor || p.primary};font-weight:${fw};${fs}${ls}"><span style="border-bottom:2px solid ${st?.accentColor ? accent : p.accent};padding-bottom:2px;${td}">${innerHtml}</span></p>\n</section>`;
    },
    renderConflictCallout(innerHtml: string, opts): string {
      const st = opts?.style;
      const accent = st?.accentColor || p.accent;
      const textCol = st?.textColor || p.accentText;
      const bgCol = st?.bgColor || p.accentSoft;
      const fSize = st?.fontSize ? `${st.fontSize}px` : px(ty.bodySize);
      const fw = st?.bold === false ? '400' : '600';
      const fs = st?.italic === true ? 'font-style:italic;' : '';
      const ls = typeof st?.letterSpacing === 'number' ? `letter-spacing:${st.letterSpacing}px;` : '';
      const td = st?.underline === true ? 'text-decoration:underline;' : '';
      const label = opts?.label !== undefined ? escapeText(opts.label.trim()) : '转折 · 冲突';
      if (tpl?.conflictCallout) {
        return interpolateTemplate(tpl.conflictCallout, { innerHtml, label });
      }
      if (v.conflictCallout === 'left_rule_open') {
        const openBg = st?.bgColor ? `background:${st.bgColor};padding:10px 14px;border-radius:0 ${r} ${r} 0;` : 'padding:4px 0 4px 14px;';
        return `<section style="margin:20px ${padX} 22px;${openBg}border-left:2.5px solid ${accent};">\n  <p style="margin:0;font-size:${fSize};color:${st?.textColor || p.title};line-height:${ty.lineHeight};font-weight:${fw};${fs}${ls}${td}text-align:justify;">${innerHtml}</p>\n</section>`;
      }
      if (v.conflictCallout === 'tinted_label_open') {
        const openBg = st?.bgColor ? `background:${st.bgColor};padding:10px 14px;border-radius:${r};` : 'padding:4px 0;';
        return `<section style="margin:20px ${padX} 22px;${openBg}">\n  <p style="margin:0;font-size:${fSize};color:${textCol};line-height:${ty.lineHeight};font-weight:${fw};${fs}${ls}text-align:justify;"><span style="border-bottom:2px solid ${hexToRgba(accent, 0.55)};padding-bottom:1px;${td}">${innerHtml}</span></p>\n</section>`;
      }
      if (v.conflictCallout === 'badge_strip') {
        const badgeHtml = label
          ? `\n  <p style="margin:0 0 6px;"><span style="display:inline-block;background:${accent};color:#FFFFFF;font-size:10px;font-weight:700;padding:2px 7px;border-radius:3px;letter-spacing:1px;">${leaf(label)}</span></p>`
          : '';
        return `<section style="margin:20px ${padX} 24px;background:${bgCol};border:1px solid ${hexToRgba(accent, 0.28)};border-left:4px solid ${accent};border-radius:0 ${r} ${r} 0;padding:13px 16px;">${badgeHtml}\n  <p style="font-size:${fSize};color:${textCol};margin:0;line-height:1.82;font-weight:${fw};${fs}${ls}${td}text-align:justify;">${innerHtml}</p>\n</section>`;
      }
      // amber_box
      return `<section style="margin:20px ${padX} 24px;background:${bgCol};border-left:3.5px solid ${accent};border-radius:0 ${r} ${r} 0;padding:14px 18px;">\n  <p style="font-size:${st?.fontSize ? fSize : px(ty.bodySize - 0.5)};color:${textCol};margin:0;line-height:1.82;font-weight:${fw};${fs}${ls}${td}text-align:justify;">${innerHtml}</p>\n</section>`;
    },
    renderList(itemsHtml: string[], ordered: boolean): string {
      if (v.list === 'number_pill') {
        const rows = itemsHtml
          .map((item, idx) => {
            const marker = ordered ? String(idx + 1).padStart(2, '0') : '•';
            return `<p style="margin:0 0 ${idx === itemsHtml.length - 1 ? '0' : '9px'};font-size:${px(ty.bodySize - 0.25)};color:${p.body};line-height:1.8;text-align:justify;"><span style="display:inline-block;background:${p.primarySoft};color:${p.primary};border:1px solid ${p.primaryBorder};font-size:11px;font-weight:800;padding:1px 6px;border-radius:4px;margin-right:8px;">${leaf(marker)}</span>${item}</p>`;
          })
          .join('\n  ');
        return `<section style="margin:10px ${padX} ${px(ty.paragraphSpacing + 4)};padding:13px 15px;background:${p.surfaceAlt};border:${bw} solid ${borderCol};border-radius:${r};">\n  ${rows}\n</section>`;
      }
      if (v.list === 'clean_number' || v.list === 'clean_dash') {
        const rows = itemsHtml
          .map((item, idx) => {
            const marker =
              ordered || v.list === 'clean_number'
                ? `<span style="color:${p.primary};font-weight:700;margin-right:8px;">${leaf(`${idx + 1}.`)}</span>`
                : `<span style="color:${p.primary};font-weight:700;margin-right:8px;">${leaf('—')}</span>`;
            return `<p style="margin:0 0 ${idx === itemsHtml.length - 1 ? '0' : '8px'};font-size:${px(ty.bodySize)};color:${p.body};line-height:${ty.lineHeight};text-align:justify;">${marker}${item}</p>`;
          })
          .join('\n  ');
        return `<section style="margin:6px ${padX} ${px(ty.paragraphSpacing + 2)};padding:0 4px;">\n  ${rows}\n</section>`;
      }
      const rows = itemsHtml
        .map((item, idx) => {
          const marker = ordered ? String(idx + 1).padStart(2, '0') : '•';
          return `<p style="margin:0 0 ${idx === itemsHtml.length - 1 ? '0' : '8px'};font-size:${px(ty.bodySize - 0.5)};color:${p.body};line-height:1.85;text-align:justify;"><span style="color:${p.primary};font-weight:700;margin-right:8px;">${leaf(marker)}</span>${item}</p>`;
        })
        .join('\n  ');
      return `<section style="margin:0 ${padX} ${pGap};padding:12px 14px;background:${p.surfaceAlt};border:${bw} solid ${borderCol};border-radius:${r};">\n  ${rows}\n</section>`;
    },
    renderCodeBlock(lines: string[], lang?: string): string {
      const lineHtml = lines
        .map((line) => {
          const preserved = escapeText(line.replace(/^( +)/, (m) => '　'.repeat(Math.ceil(m.length / 2))));
          return `<p style="margin:0;font-family:${ty.monoFont};font-size:12.5px;line-height:1.65;color:${p.title};word-break:break-all;">${leaf(preserved || ' ')}</p>`;
        })
        .join('\n    ');
      const header = lang
        ? `<section style="padding:6px 12px;border-bottom:1px solid ${p.divider};"><span style="font-size:11px;color:${p.muted};font-family:${ty.monoFont};">${leaf(escapeText(lang))}</span></section>`
        : '';
      return `<section style="margin:18px ${padX} 20px;border-radius:${r};overflow:hidden;border:${bw || '1px'} solid ${borderCol};border-left:3px solid ${p.primary};background:${p.surfaceAlt};">\n  ${header}\n  <section style="padding:11px 14px;">\n    ${lineHtml}\n  </section>\n</section>`;
    },
    renderInlineCode(code: string): string {
      return `<span style="background:${primarySoftBg};color:${p.primary};padding:1px 5px;border-radius:3px;font-family:${ty.monoFont};font-size:13px;">${leaf(escapeText(code))}</span>`;
    },
    renderImage(src: string, alt?: string, isGif?: boolean): string {
      const safeSrc = escapeAttr(src);
      const safeAlt = alt ? escapeAttr(alt) : '';
      const caption = alt
        ? `<p style="font-size:12px;color:${p.muted};text-align:center;margin:8px ${padX} ${px(ty.paragraphSpacing + 4)};line-height:1.6;">${
            isGif
              ? `<span style="color:${p.primary};font-weight:700;margin-right:6px;">${leaf('[GIF]')}</span>`
              : ''
          }${leaf(escapeText(alt))}</p>`
        : '';
      return `<section style="margin:18px ${padX} ${alt ? '0' : px(ty.paragraphSpacing + 4)};text-align:center;">\n  <span leaf=""><img src="${safeSrc}" alt="${safeAlt}" style="max-width:100%;height:auto;display:block;margin:0 auto;border-radius:${r};"></span>\n</section>${caption}`;
    },
    renderPlaceholder(text: string): string {
      return `<section style="margin:18px ${padX} ${px(ty.paragraphSpacing + 4)};padding:20px 14px;border:1px dashed ${p.divider};border-radius:${r};text-align:center;">\n  <p style="margin:0 0 4px;font-size:11.5px;font-weight:700;color:${p.primary};letter-spacing:1px;">${leaf('待补素材')}</p>\n  <p style="margin:0;font-size:13px;color:${p.muted};line-height:1.7;">${leaf(escapeText(text))}</p>\n</section>`;
    },
    renderDivider(): string {
      if (tpl?.divider) return tpl.divider;
      if (v.divider === 'blank_space') {
        return `<section style="margin:26px ${padX};height:8px;"><span leaf=""><br></span></section>`;
      }
      if (v.divider === 'hairline') {
        return `<section style="margin:26px ${padX};border-top:1px solid ${p.divider};"><span leaf=""><br></span></section>`;
      }
      if (v.divider === 'diamond_rule') {
        return `<section style="margin:26px ${padX};display:flex;align-items:center;gap:10px;">\n  <section style="flex:1;height:1px;background:${p.divider};"><span leaf=""><br></span></section>\n  <span style="font-size:10px;color:${p.primary};line-height:1;">${leaf('◆')}</span>\n  <section style="flex:1;height:1px;background:${p.divider};"><span leaf=""><br></span></section>\n</section>`;
      }
      if (v.divider === 'short_rule') {
        return `<section style="margin:28px ${padX};text-align:center;"><span style="display:inline-block;width:44px;height:1.5px;background:${hexToRgba(p.primary, 0.5)};"><span leaf=""><br></span></span></section>`;
      }
      return `<section style="margin:26px ${padX};text-align:center;">\n  <p style="margin:0;font-size:12px;color:${hexToRgba(p.primary, 0.6)};letter-spacing:8px;">${leaf('· · ·')}</p>\n</section>`;
    },
    renderSignature(author: string, authorBio: string): string {
      const safeAuthor = escapeText(author || '{{作者名}}');
      const safeBio = escapeText(authorBio || '{{一句话简介}}');
      if (tpl?.signature) {
        return interpolateTemplate(tpl.signature, { author: safeAuthor, authorBio: safeBio });
      }
      if (v.signature === 'minimal_line') {
        return `<section style="margin:30px ${padX} 12px;padding-top:14px;border-top:1px solid ${p.divider};">\n  <p style="margin:0;font-size:13px;color:${p.muted};line-height:1.75;"><strong style="color:${p.title};">${leaf(safeAuthor)}</strong>${safeBio ? leaf(` · ${safeBio}`) : ''}</p>\n</section>`;
      }
      if (v.signature === 'receipt') {
        return `<section style="margin:32px ${padX} 16px;border:${bw || '1px'} solid ${p.primary};border-radius:${r};overflow:hidden;">\n  <section style="padding:16px 18px;">\n    <p style="margin:0 0 6px;font-size:14px;color:${p.body};line-height:1.8;">${leaf('作者：')}<strong style="color:${p.title};">${leaf(safeAuthor)}</strong></p>\n    <p style="margin:0;font-size:13px;color:${p.muted};line-height:1.75;">${leaf(safeBio)}</p>\n  </section>\n</section>`;
      }
      return `<section style="margin:32px ${padX} 16px;background:${accentSoftBg};border:${bw || '1px'} solid ${p.primaryBorder};border-radius:${r};padding:16px 18px;">\n  <p style="margin:0 0 6px;font-size:14px;color:${p.body};line-height:1.8;">${leaf('我是 ')}<strong style="color:${p.primary};">${leaf(safeAuthor)}</strong>${leaf(`，${safeBio}`)}</p>\n  <p style="margin:0;font-size:13px;color:${p.muted};line-height:1.75;">${leaf('感谢阅读，欢迎留言交流。')}</p>\n</section>`;
    },
  };
}
