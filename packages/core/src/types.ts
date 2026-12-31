export type AnnotationKind = 'highlight' | 'conflict' | 'grammar' | 'keyword';

export type RenderStyleVariant =
  | 'quote_card'
  | 'inline_highlight'
  | 'inline_underline'
  | 'conflict_callout'
  | 'anchor_bold'
  | 'none';

export type AnnotationStatus = 'active' | 'accepted' | 'dismissed';

export type AnnotationSource = 'ai' | 'mcp' | 'manual';

export interface AnnotationItem {
  id: string;
  kind: AnnotationKind;
  quote: string;
  contextBefore?: string;
  contextAfter?: string;
  start?: number;
  end?: number;
  reason: string;
  suggestion?: string;
  status: AnnotationStatus;
  enabledForLayout: boolean;
  styleVariant: RenderStyleVariant;
  /** 可选：自定义行内背景色（例如 #FEF3C7），用于 inline_highlight 或单句样式覆盖 */
  customBg?: string;
  /** 可选：自定义文字颜色（例如 #2D6E56） */
  customColor?: string;
  /** 可选：自定义字号（px，11–32） */
  customFontSize?: number;
  /** 可选：是否加粗覆盖 */
  customBold?: boolean;
  /** 可选：是否斜体覆盖 */
  customItalic?: boolean;
  /** 可选：是否下划线覆盖 */
  customUnderline?: boolean;
  /** 可选：自定义字间距（px，0–6） */
  customLetterSpacing?: number;
  /** 可选：自定义块级卡片眉标文字（如「核心结论」）；空字符串 '' 表示隐藏标签，undefined 使用主题默认 */
  customLabel?: string;
  source: AnnotationSource;
  createdAt?: string;
}

export type LayoutDensity = 'plain' | 'editorial' | 'rich';

export interface ArticleLayoutOverrides {
  density?: LayoutDensity;
  showCover?: boolean;
  showHeaderImage?: boolean;
  showFooterImage?: boolean;
  showIntroQuote?: boolean;
  showToc?: boolean;
  showSignature?: boolean;
  showImageCaption?: boolean;
}

export interface ArticleMeta {
  id: string;
  title: string;
  themeId: string;
  author: string;
  authorBio: string;
  summary?: string;
  headerImage?: string;
  footerImage?: string;
  layout?: ArticleLayoutOverrides;
  /** 文章级主题独立微调覆盖（不影响全局主题及其他文章） */
  themeOverride?: ThemeConfig;
  createdAt: string;
  updatedAt: string;
  wordCount: number;
}

export interface IllustrationPromptItem {
  id: string;
  title: string;
  placement: string;
  purpose: string;
  aspectRatio: string;
  promptZh: string;
  promptEn: string;
  negativePrompt: string;
  createdAt?: string;
  source?: 'ai' | 'local' | 'mcp' | 'manual';
}

export interface IllustrationPreferences {
  count: number;
  style: string;
  customStyle?: string;
  aspectRatio: string;
  language: 'bilingual' | 'zh' | 'en';
}

export interface ArticleDocument {
  meta: ArticleMeta;
  markdown: string;
  annotations: AnnotationItem[];
  illustrations?: IllustrationPromptItem[];
}

export interface ArticleSummary extends ArticleMeta {
  annotationCounts: {
    highlight: number;
    conflict: number;
    grammar: number;
    keyword: number;
  };
}

export type MaterialKind = 'snippet' | 'image';

export type MaterialStyleFamily = 'editorial' | 'oriental' | 'vintage' | 'geometric';

export interface MaterialItem {
  id: string;
  themeId: string;
  kind: MaterialKind;
  name: string;
  category: string;
  description?: string;
  /** Optional aesthetic family tag for filtering */
  style?: MaterialStyleFamily;
  /** Optional searchable tags */
  tags?: string[];
  /** For kind === 'snippet': compliant inline WeChat HTML fragment */
  html?: string;
  /** For kind === 'image': relative filename under data/materials/<themeId>/images/ */
  filename?: string;
  /** Accessible URL path when served by server (/media/materials/<themeId>/images/<filename>) */
  url?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaterialManifest {
  themeId: string;
  categories?: string[];
  items: MaterialItem[];
  updatedAt: string;
}

export interface ThemePalette {
  primary: string;
  primarySoft: string;
  primaryBorder: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  title: string;
  body: string;
  muted: string;
  divider: string;
  surface: string;
  surfaceAlt: string;
  underlineCss: string;
}

export interface ThemeMetadata {
  id: string;
  name: string;
  englishName: string;
  description: string;
  scenes: string;
  palette: ThemePalette;
  readonly?: boolean;
  source?: 'builtin' | 'json';
}

export type CoverVariant = 'card' | 'minimal' | 'editorial_bar' | 'masthead' | 'folio_frame' | 'none';
export type ChapterHeadingVariant =
  | 'number_split'
  | 'badge_serif'
  | 'accent_underline'
  | 'minimal_bar'
  | 'centered_quiet'
  | 'editorial_index'
  | 'broadsheet_rule'
  | 'pill_badge';
export type SubHeadingVariant = 'left_bar' | 'underline' | 'dot_prefix' | 'tinted_text';
export type QuoteCardVariant = 'dashed_box' | 'double_rule' | 'left_line_open' | 'underline_open' | 'editorial_tinted' | 'corner_quote';
export type ConflictCalloutVariant = 'amber_box' | 'left_rule_open' | 'tinted_label_open' | 'badge_strip';
export type BlockquoteVariant = 'boxed' | 'left_line' | 'indented_muted';
export type ListVariant = 'boxed_badge' | 'clean_dash' | 'clean_number' | 'number_pill';
export type DividerVariant = 'dots' | 'hairline' | 'short_rule' | 'blank_space' | 'diamond_rule';
export type SignatureVariant = 'card' | 'receipt' | 'minimal_line';

export interface ThemeTypography {
  bodyFont: string;
  headingFont: string;
  monoFont: string;
  bodySize: number;
  headingSize: number;
  subHeadingSize: number;
  lineHeight: number;
  letterSpacing: number;
  paragraphSpacing: number;
  sectionPaddingX: number;
  maxWidth: number;
}

export interface ThemeShape {
  radius: number;
  borderWidth: number;
  borderColor?: string;
}

export interface ThemeLayoutDefaults {
  showCover: boolean;
  showHeaderImage: boolean;
  showFooterImage: boolean;
  showIntroQuote: boolean;
  showToc: boolean;
  showSignature: boolean;
  showImageCaption?: boolean;
  headerImage?: string;
  footerImage?: string;
}

export interface ThemeVariants {
  cover: CoverVariant;
  chapterHeading: ChapterHeadingVariant;
  subHeading: SubHeadingVariant;
  quoteCard: QuoteCardVariant;
  conflictCallout: ConflictCalloutVariant;
  blockquote: BlockquoteVariant;
  list: ListVariant;
  divider: DividerVariant;
  signature: SignatureVariant;
}

export interface ThemeSlotTemplates {
  cover?: string;
  introQuote?: string;
  chapterHeading?: string;
  subHeading?: string;
  quoteCard?: string;
  conflictCallout?: string;
  divider?: string;
  signature?: string;
}

export interface ThemeConfig {
  id: string;
  name: string;
  englishName: string;
  description: string;
  scenes: string;
  schemaVersion?: number;
  density?: LayoutDensity;
  readonly?: boolean;
  isDefault?: boolean;
  palette: ThemePalette;
  typography: ThemeTypography;
  shape: ThemeShape;
  defaults: ThemeLayoutDefaults;
  variants: ThemeVariants;
  slotTemplates?: ThemeSlotTemplates;
  updatedAt?: string;
}

export interface CardStyleOverride {
  textColor?: string;
  bgColor?: string;
  accentColor?: string;
  fontSize?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  letterSpacing?: number;
}

export interface HeadingContext {
  index: number;
  isLast: boolean;
  title: string;
  enLabel: string;
}

export interface ThemeRenderer {
  meta: ThemeMetadata;
  config?: ThemeConfig;
  wrapDocument(innerHtml: string): string;
  renderHeaderImage?(src: string, alt?: string): string;
  renderFooterImage?(src: string, alt?: string): string;
  renderCover(opts: { title: string; subtitle?: string; dateLabel: string; chapterCount: number }): string;
  renderIntroQuote(innerHtml: string): string;
  renderToc(chapters: HeadingContext[]): string;
  renderChapterHeading(ctx: HeadingContext): string;
  renderSubHeading(innerHtml: string): string;
  renderParagraph(innerHtml: string, opts?: { isFirstBody?: boolean }): string;
  renderBlockquote(innerHtml: string): string;
  renderQuoteCard(innerHtml: string, opts?: { label?: string; sourceText?: string; style?: CardStyleOverride }): string;
  renderConflictCallout(innerHtml: string, opts?: { label?: string; style?: CardStyleOverride }): string;
  renderList(itemsHtml: string[], ordered: boolean): string;
  renderCodeBlock(lines: string[], lang?: string): string;
  renderInlineCode(code: string): string;
  renderImage(src: string, alt?: string, isGif?: boolean): string;
  renderPlaceholder(text: string): string;
  renderDivider(): string;
  renderSignature(author: string, authorBio: string): string;
  inlineStyles: {
    bold: string;
    highlight: string;
    underline: string;
    strike: string;
    conflictInline: string;
    anchorBold: string;
    link: string;
  };
}

export interface PunctuationFix {
  id: string;
  start: number;
  end: number;
  original: string;
  replacement: string;
  context: string;
  reason: string;
}

export interface ValidationIssue {
  level: 'error' | 'warning';
  code: string;
  message: string;
  sample?: string;
}

export interface ValidationReport {
  ok: boolean;
  spanLeafCount: number;
  errorCount: number;
  warningCount: number;
  issues: ValidationIssue[];
  punctuationFixes: PunctuationFix[];
}

export interface CompileOptions {
  themeId: string;
  themeConfigOverride?: ThemeConfig;
  density?: LayoutDensity;
  author?: string;
  authorBio?: string;
  showCover?: boolean;
  showHeaderImage?: boolean;
  showFooterImage?: boolean;
  showIntroQuote?: boolean;
  showToc?: boolean;
  showSignature?: boolean;
  showImageCaption?: boolean;
  headerImage?: string;
  footerImage?: string;
  materials?: Record<string, MaterialItem>;
  /** Map from materialId -> inline HTML or image src */
  resolveMaterial?: (ref: string) => MaterialItem | undefined;
  /** Optional chapter date label override for deterministic testing */
  dateLabel?: string;
}

export interface CompileResult {
  html: string;
  themeId: string;
  title: string;
  chapters: HeadingContext[];
  extractedCards: number;
  localImages: string[];
  validation: ValidationReport;
}

export type AIProviderType = 'openai_compatible' | 'gemini' | 'anthropic';

export interface AIChannelConfig {
  id: string;
  name: string;
  provider: AIProviderType;
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature?: number;
}

export interface DiagnosticPreset {
  id: string;
  name: string;
  description: string;
  highlightRule: string;
  conflictRule: string;
  grammarRule: string;
  keywordRule: string;
  isDefault?: boolean;
}

export interface AppConfig {
  activeChannelId: string;
  activePresetId: string;
  defaultAuthor: string;
  defaultAuthorBio: string;
  channels: AIChannelConfig[];
  presets: DiagnosticPreset[];
}

export interface PublicAIChannelConfig extends Omit<AIChannelConfig, 'apiKey'> {
  hasApiKey: boolean;
  apiKeyMasked: string;
}

export interface PublicAppConfig extends Omit<AppConfig, 'channels'> {
  channels: PublicAIChannelConfig[];
}

export interface RuntimeInfo {
  port: number;
  pid: number;
  startedAt: string;
}

export const DEFAULT_STYLE_VARIANT: Record<AnnotationKind, RenderStyleVariant> = {
  highlight: 'quote_card',
  conflict: 'conflict_callout',
  grammar: 'none',
  keyword: 'inline_underline',
};
