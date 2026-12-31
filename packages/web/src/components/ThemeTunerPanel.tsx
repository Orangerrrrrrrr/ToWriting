import React, { useRef, useState } from 'react';
import { CopyPlus, Image as ImageIcon, ImagePlus, RotateCcw, Save, Trash2, Upload, X } from 'lucide-react';
import {
  cloneThemeConfig,
  type ArticleLayoutOverrides,
  type ArticleMeta,
  type MaterialItem,
  type ThemeConfig,
} from '@towriting/core';
import { api, fileToDataUrl } from '../lib/api';

interface ThemeTunerPanelProps {
  articleId: string | null;
  articleMeta: ArticleMeta | null;
  articleMarkdown: string;
  onUpdateMarkdown: (next: string) => void;
  defaultAuthor: string;
  defaultAuthorBio: string;
  activeTheme: ThemeConfig;
  draftTheme: ThemeConfig;
  hasArticleOverride: boolean;
  isThemeDirty: boolean;
  imageMaterials: MaterialItem[];
  onDraftChange: (next: ThemeConfig) => void;
  onResetDraft: () => void;
  onApplyArticleOverride: (cfg: ThemeConfig) => void;
  onClearArticleOverride: () => void;
  onSaveTheme: (cfg: ThemeConfig) => Promise<void>;
  onCloneTheme: (cfg: ThemeConfig, newName: string) => Promise<void>;
  onDeleteTheme: (themeId: string) => Promise<void>;
  onUpdateArticleMeta: (patch: Partial<Pick<ArticleMeta, 'author' | 'authorBio' | 'headerImage' | 'footerImage' | 'layout' | 'themeOverride'>>) => void;
  illustrationCount?: number;
  onOpenIllustrations?: () => void;
  onNotify: (msg: string) => void;
}

const ColorRow: React.FC<{ label: string; value: string; onChange: (val: string) => void }> = ({
  label,
  value,
  onChange,
}) => (
  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontSize: 11.5 }}>
    <span style={{ color: 'var(--ink-soft)' }}>{label}</span>
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      <input
        type="color"
        value={/^#[0-9a-fA-F]{6}$/.test(value) ? value : '#0F766E'}
        onChange={(e) => onChange(e.target.value)}
        style={{ width: 22, height: 20, padding: 0, border: '1px solid var(--rule)', borderRadius: 4, cursor: 'pointer', background: 'none' }}
      />
      <input
        className="tw-input"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{ width: 72, height: 22, padding: '1px 5px', fontSize: 10.5, fontFamily: 'var(--font-mono)' }}
      />
    </span>
  </label>
);

const RangeRow: React.FC<{
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (val: number) => void;
}> = ({ label, value, min, max, step, unit = '', onChange }) => (
  <div style={{ marginBottom: 7 }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5, marginBottom: 2 }}>
      <span style={{ color: 'var(--ink-soft)' }}>{label}</span>
      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10.5, color: 'var(--ink-muted)' }}>
        {value}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      style={{ width: '100%', accentColor: 'var(--klein)', cursor: 'pointer' }}
    />
  </div>
);

export const ThemeTunerPanel: React.FC<ThemeTunerPanelProps> = ({
  articleId,
  articleMeta,
  articleMarkdown,
  onUpdateMarkdown,
  defaultAuthor,
  defaultAuthorBio,
  activeTheme,
  draftTheme,
  hasArticleOverride,
  isThemeDirty,
  imageMaterials,
  onDraftChange,
  onResetDraft,
  onApplyArticleOverride,
  onClearArticleOverride,
  onSaveTheme,
  onCloneTheme,
  onDeleteTheme,
  onUpdateArticleMeta,
  illustrationCount = 0,
  onOpenIllustrations,
  onNotify,
}) => {
  const [cloneOpen, setCloneOpen] = useState(false);
  const [cloneName, setCloneName] = useState('');
  const [saving, setSaving] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<'header' | 'footer' | null>(null);
  const headerFileRef = useRef<HTMLInputElement>(null);
  const footerFileRef = useRef<HTMLInputElement>(null);

  const layout: ArticleLayoutOverrides = articleMeta?.layout ?? {};
  const defaults = draftTheme.defaults;

  type LayoutBoolKey = Exclude<keyof ArticleLayoutOverrides, 'density'>;
  const effectiveFlag = (key: LayoutBoolKey): boolean => {
    const val = layout[key];
    return typeof val === 'boolean' ? val : (defaults[key] ?? true);
  };

  // 解析本文内所有 Markdown 图片（用于可视化编辑或清空图注）
  const bodyImages: Array<{ full: string; alt: string; src: string; index: number }> = [];
  const imgRe = /!\[([^\]]*)\]\(([^)]+)\)/g;
  let imgMatch: RegExpExecArray | null;
  while ((imgMatch = imgRe.exec(articleMarkdown)) !== null) {
    bodyImages.push({
      full: imgMatch[0],
      alt: imgMatch[1],
      src: imgMatch[2],
      index: imgMatch.index,
    });
  }

  // 检测「导语按语」「文章目录」触发条件，避免用户点开开关却不知道为何没变化
  const h2Count = (articleMarkdown.match(/^##\s+\S+/gm) || []).length;
  const firstBlocks = articleMarkdown
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .slice(0, 3);
  const hasOpeningQuote = firstBlocks.some((l) => l.startsWith('>'));

  const updateBodyImageCaption = (targetIndex: number, full: string, src: string, nextAlt: string) => {
    const cleanAlt = nextAlt.replace(/[\[\]]/g, '');
    const replacement = `![${cleanAlt}](${src})`;
    const next =
      articleMarkdown.slice(0, targetIndex) +
      replacement +
      articleMarkdown.slice(targetIndex + full.length);
    onUpdateMarkdown(next);
  };

  const toggleFlag = (key: LayoutBoolKey) => {
    onUpdateArticleMeta({ layout: { ...layout, [key]: !effectiveFlag(key) } });
  };

  const handleUploadBanner = async (target: 'header' | 'footer', file: File) => {
    if (!articleId) return;
    try {
      const dataUrl = await fileToDataUrl(file);
      const res = await api.uploadArticleImage(articleId, file.name, dataUrl);
      onUpdateArticleMeta(
        target === 'header'
          ? { headerImage: res.url, layout: { ...layout, showHeaderImage: true } }
          : { footerImage: res.url, layout: { ...layout, showFooterImage: true } }
      );
      onNotify(`已上传并设置为${target === 'header' ? '首图' : '尾图'}`);
    } catch (err) {
      onNotify('上传失败：' + (err as Error).message);
    }
  };

  const updatePalette = (key: keyof ThemeConfig['palette'], val: string) => {
    onDraftChange(cloneThemeConfig(draftTheme, { palette: { ...draftTheme.palette, [key]: val } }));
  };

  const updateType = (key: keyof ThemeConfig['typography'], val: number | string) => {
    onDraftChange(cloneThemeConfig(draftTheme, { typography: { ...draftTheme.typography, [key]: val } }));
  };

  const updateShape = (key: keyof ThemeConfig['shape'], val: number | string) => {
    onDraftChange(cloneThemeConfig(draftTheme, { shape: { ...draftTheme.shape, [key]: val } }));
  };

  const updateVariant = <K extends keyof ThemeConfig['variants']>(key: K, val: ThemeConfig['variants'][K]) => {
    onDraftChange(cloneThemeConfig(draftTheme, { variants: { ...draftTheme.variants, [key]: val } }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSaveTheme(draftTheme);
    } finally {
      setSaving(false);
    }
  };

  const handleClone = async () => {
    const trimmed = cloneName.trim();
    if (!trimmed) {
      onNotify('请输入新主题名称');
      return;
    }
    setSaving(true);
    try {
      await onCloneTheme(draftTheme, trimmed);
      setCloneName('');
      setCloneOpen(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="tw-scroll" style={{ padding: '10px 10px 28px' }}>
      {/* === 智能插图推荐入口 === */}
      {onOpenIllustrations && (
        <section className="tw-tuner-section" style={{ marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
            <div className="tw-tuner-title" style={{ marginBottom: 0 }}>智能配图</div>
            {illustrationCount > 0 && (
              <span
                style={{
                  fontSize: 10,
                  fontFamily: 'var(--font-mono)',
                  fontWeight: 700,
                  color: 'var(--klein)',
                  background: 'var(--klein-soft)',
                  padding: '1px 6px',
                  borderRadius: 999,
                }}
              >
                已存 {illustrationCount} 组
              </span>
            )}
          </div>
          <p style={{ margin: '0 0 8px', fontSize: 11, color: 'var(--ink-muted)', lineHeight: 1.5 }}>
            结合正文生成 3–5 条中英双语生图提示词，可直接复制去生图 AI 出图。
          </p>
          <button
            type="button"
            className="tw-btn tw-btn-primary tw-btn-sm"
            style={{ width: '100%', justifyContent: 'center' }}
            disabled={!articleMeta}
            onClick={onOpenIllustrations}
          >
            <ImagePlus size={12} /> 插图推荐
          </button>
        </section>
      )}

      {/* === 文章级开关与首尾图 === */}
      {articleMeta && (
        <section className="tw-tuner-section">
          <div className="tw-tuner-title">本文排版开关</div>
          <div className="tw-tuner-grid">
            {(
              [
                ['showHeaderImage', '首图'],
                ['showFooterImage', '尾图'],
                ['showCover', '标题排版'],
                ['showImageCaption', '图片图注'],
                ['showIntroQuote', '导语按语'],
                ['showToc', '文章目录'],
                ['showSignature', '文末签名'],
              ] as Array<[LayoutBoolKey, string]>
            ).map(([k, label]) => (
              <label key={k} className="tw-check-chip">
                <input type="checkbox" checked={effectiveFlag(k)} onChange={() => toggleFlag(k)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
          {((effectiveFlag('showIntroQuote') && !hasOpeningQuote) || (effectiveFlag('showToc') && h2Count < 2)) && (
            <div style={{ marginTop: 6, fontSize: 10.5, color: 'var(--warn)', lineHeight: 1.55 }}>
              {effectiveFlag('showIntroQuote') && !hasOpeningQuote && (
                <div>· 导语按语未显示：需在正文开头前 3 行添加 <code>&gt; 导语</code>。</div>
              )}
              {effectiveFlag('showToc') && h2Count < 2 && (
                <div>· 文章目录未显示：需至少 2 个 <code>## 小节</code>（当前 {h2Count} 个，可点中栏「整理结构」）。</div>
              )}
            </div>
          )}

          {/* 首图 & 尾图选择器 */}
          {(['header', 'footer'] as const).map((target) => {
            const label = target === 'header' ? '首图' : '尾图';
            const value = target === 'header' ? articleMeta.headerImage ?? '' : articleMeta.footerImage ?? '';
            const ref = target === 'header' ? headerFileRef : footerFileRef;
            return (
              <div key={target} style={{ marginTop: 9 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                  <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-soft)' }}>{label}</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    <button
                      className="tw-btn tw-btn-subtle tw-btn-sm"
                      style={{ height: 22, padding: '0 6px', fontSize: 10.5 }}
                      onClick={() => setPickerTarget(pickerTarget === target ? null : target)}
                      title="从素材库图片选择"
                    >
                      <ImageIcon size={10} /> 素材库
                    </button>
                    <button
                      className="tw-btn tw-btn-subtle tw-btn-sm"
                      style={{ height: 22, padding: '0 6px', fontSize: 10.5 }}
                      onClick={() => ref.current?.click()}
                    >
                      <Upload size={10} /> 上传
                    </button>
                    {value && (
                      <button
                        className="tw-btn tw-btn-subtle tw-btn-sm"
                        style={{ height: 22, padding: '0 5px', fontSize: 10.5 }}
                        onClick={() =>
                          onUpdateArticleMeta(target === 'header' ? { headerImage: '' } : { footerImage: '' })
                        }
                        title="清除"
                      >
                        <X size={10} />
                      </button>
                    )}
                    <input
                      ref={ref}
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleUploadBanner(target, f);
                        e.target.value = '';
                      }}
                    />
                  </div>
                </div>
                <input
                  className="tw-input"
                  style={{ height: 26, fontSize: 11, fontFamily: 'var(--font-mono)' }}
                  placeholder={`填入${label}图片 URL 或从素材库选择`}
                  value={value}
                  onChange={(e) =>
                    onUpdateArticleMeta(
                      target === 'header' ? { headerImage: e.target.value } : { footerImage: e.target.value }
                    )
                  }
                />
                {value && (
                  <img
                    src={value}
                    alt={label}
                    style={{
                      width: '100%',
                      maxHeight: 62,
                      objectFit: 'cover',
                      borderRadius: 4,
                      border: '1px solid var(--rule-soft)',
                      marginTop: 4,
                    }}
                  />
                )}
                {pickerTarget === target && (
                  <div
                    style={{
                      marginTop: 5,
                      padding: 6,
                      border: '1px solid var(--rule)',
                      borderRadius: 6,
                      background: 'var(--sheet)',
                      maxHeight: 150,
                      overflowY: 'auto',
                    }}
                  >
                    {imageMaterials.length === 0 ? (
                      <div style={{ fontSize: 11, color: 'var(--ink-muted)', textAlign: 'center', padding: 8 }}>
                        素材库暂无图片，先去「素材库」上传吧
                      </div>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
                        {imageMaterials.map((img) => (
                          <button
                            key={`${img.themeId}/${img.id}`}
                            style={{
                              padding: 3,
                              border: '1px solid var(--rule-soft)',
                              borderRadius: 4,
                              background: 'var(--paper)',
                              cursor: 'pointer',
                              textAlign: 'left',
                            }}
                            onClick={() => {
                              if (!img.url) return;
                              onUpdateArticleMeta(
                                target === 'header'
                                  ? { headerImage: img.url, layout: { ...layout, showHeaderImage: true } }
                                  : { footerImage: img.url, layout: { ...layout, showFooterImage: true } }
                              );
                              setPickerTarget(null);
                              onNotify(`已选择「${img.name}」为${label}`);
                            }}
                          >
                            {img.url && (
                              <img
                                src={img.url}
                                alt={img.name}
                                style={{ width: '100%', height: 42, objectFit: 'cover', borderRadius: 3, display: 'block' }}
                              />
                            )}
                            <div
                              style={{
                                fontSize: 10,
                                color: 'var(--ink-soft)',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                                marginTop: 2,
                              }}
                            >
                              {img.name}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {/* 正文图片图注自定义编辑 */}
          {bodyImages.length > 0 && (
            <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--rule-soft)' }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-soft)', marginBottom: 6 }}>
                本文图片图注（留空即隐藏）
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {bodyImages.map((img, i) => (
                  <div key={`${img.src}-${img.index}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <img
                      src={img.src}
                      alt=""
                      style={{
                        width: 34,
                        height: 26,
                        objectFit: 'cover',
                        borderRadius: 4,
                        border: '1px solid var(--rule-soft)',
                        flexShrink: 0,
                      }}
                    />
                    <input
                      className="tw-input"
                      style={{ height: 25, fontSize: 11, flex: 1 }}
                      placeholder={`图 ${i + 1} 图注（留空不显示）`}
                      value={img.alt}
                      onChange={(e) => updateBodyImageCaption(img.index, img.full, img.src, e.target.value)}
                    />
                    {img.alt && (
                      <button
                        className="tw-btn tw-btn-subtle tw-btn-sm"
                        style={{ height: 24, width: 22, padding: 0, border: 0 }}
                        onClick={() => updateBodyImageCaption(img.index, img.full, img.src, '')}
                        title="清空图注"
                      >
                        <X size={10} />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 文章级作者署名覆盖 */}
          <div style={{ marginTop: 10, paddingTop: 8, borderTop: '1px solid var(--rule-soft)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--ink-soft)' }}>本文署名（开启签名时生效）</span>
              <button
                className="tw-btn tw-btn-subtle tw-btn-sm"
                style={{ height: 20, padding: '0 5px', fontSize: 10, border: 0 }}
                onClick={() => onUpdateArticleMeta({ author: defaultAuthor, authorBio: defaultAuthorBio })}
              >
                用默认
              </button>
            </div>
            <input
              className="tw-input"
              style={{ height: 26, fontSize: 11.5, marginBottom: 5 }}
              placeholder="作者名"
              value={articleMeta.author}
              onChange={(e) => onUpdateArticleMeta({ author: e.target.value })}
            />
            <input
              className="tw-input"
              style={{ height: 26, fontSize: 11.5 }}
              placeholder="一句话简介"
              value={articleMeta.authorBio}
              onChange={(e) => onUpdateArticleMeta({ authorBio: e.target.value })}
            />
          </div>
        </section>
      )}

      {/* === 主题可视化微调（支持单篇独立覆盖 / 沉淀全局新主题） === */}
      <section className="tw-tuner-section" style={{ marginTop: 10 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <div className="tw-tuner-title" style={{ marginBottom: 0 }}>
            排版风格 · {activeTheme.name}
          </div>
          {hasArticleOverride ? (
            <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--klein)', fontFamily: 'var(--font-mono)' }}>
              本文独立
            </span>
          ) : isThemeDirty ? (
            <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--warn)', fontFamily: 'var(--font-mono)' }}>
              预览中
            </span>
          ) : null}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, marginBottom: 6 }}>
          <button
            className="tw-btn tw-btn-primary tw-btn-sm"
            onClick={() => onApplyArticleOverride(draftTheme)}
            disabled={!articleMeta}
            title="只保存为当前这篇文章的独立排版，不影响全局主题与其他文章"
          >
            <Save size={11} /> 仅应用本文
          </button>
          <button
            className="tw-btn tw-btn-sm"
            onClick={() => setCloneOpen((v) => !v)}
            title="把当前排版沉淀为全局可复用的新 JSON 主题"
          >
            <CopyPlus size={11} /> 沉淀为新主题
          </button>
        </div>

        <div style={{ display: 'flex', gap: 5, marginBottom: 10, flexWrap: 'wrap' }}>
          {!activeTheme.readonly && (
            <button
              className="tw-btn tw-btn-subtle tw-btn-sm"
              style={{ flex: 1 }}
              disabled={(!isThemeDirty && !hasArticleOverride) || saving}
              onClick={() => void handleSave()}
              title="将当前微调同步覆盖到全局主题文件"
            >
              同步到全局
            </button>
          )}
          {(isThemeDirty || hasArticleOverride) && (
            <button
              className="tw-btn tw-btn-subtle tw-btn-sm"
              onClick={() => {
                if (hasArticleOverride) onClearArticleOverride();
                onResetDraft();
              }}
              title="清除本文独立微调并恢复主题默认"
            >
              <RotateCcw size={11} /> 恢复默认
            </button>
          )}
          {!activeTheme.readonly && (
            <button
              className="tw-btn tw-btn-subtle tw-btn-sm"
              onClick={() => void onDeleteTheme(activeTheme.id)}
              title="删除自定义主题"
            >
              <Trash2 size={11} />
            </button>
          )}
        </div>

        {cloneOpen && (
          <div style={{ display: 'flex', gap: 5, marginBottom: 10 }}>
            <input
              className="tw-input"
              style={{ height: 26, fontSize: 11.5 }}
              placeholder="新主题名称，如：夜谈 · 深海"
              value={cloneName}
              onChange={(e) => setCloneName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void handleClone();
              }}
            />
            <button className="tw-btn tw-btn-primary tw-btn-sm" onClick={() => void handleClone()}>
              确认
            </button>
          </div>
        )}

        {/* 色彩 */}
        <div className="tw-tuner-sub">配色（点缀色 / 画布 / 文字）</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5, marginBottom: 10 }}>
          <ColorRow label="主点缀色" value={draftTheme.palette.primary} onChange={(v) => updatePalette('primary', v)} />
          <ColorRow label="辅强调色" value={draftTheme.palette.accent} onChange={(v) => updatePalette('accent', v)} />
          <ColorRow label="标题文字" value={draftTheme.palette.title} onChange={(v) => updatePalette('title', v)} />
          <ColorRow label="正文文字" value={draftTheme.palette.body} onChange={(v) => updatePalette('body', v)} />
          <ColorRow label="次要文字" value={draftTheme.palette.muted} onChange={(v) => updatePalette('muted', v)} />
          <ColorRow label="画布背景" value={draftTheme.palette.surface} onChange={(v) => updatePalette('surface', v)} />
          <ColorRow label="分割细线" value={draftTheme.palette.divider} onChange={(v) => updatePalette('divider', v)} />
        </div>

        {/* 字体与排版 */}
        <div className="tw-tuner-sub">字号 / 行高 / 间距 / 圆角</div>
        <RangeRow label="正文字号" value={draftTheme.typography.bodySize} min={13} max={18} step={0.5} unit="px" onChange={(v) => updateType('bodySize', v)} />
        <RangeRow label="章节标题" value={draftTheme.typography.headingSize} min={15} max={24} step={0.5} unit="px" onChange={(v) => updateType('headingSize', v)} />
        <RangeRow label="行高" value={draftTheme.typography.lineHeight} min={1.45} max={2.3} step={0.02} onChange={(v) => updateType('lineHeight', v)} />
        <RangeRow label="字间距" value={draftTheme.typography.letterSpacing} min={0} max={2} step={0.1} unit="px" onChange={(v) => updateType('letterSpacing', v)} />
        <RangeRow label="段落间距" value={draftTheme.typography.paragraphSpacing} min={8} max={32} step={1} unit="px" onChange={(v) => updateType('paragraphSpacing', v)} />
        <RangeRow label="左右边距" value={draftTheme.typography.sectionPaddingX} min={0} max={36} step={2} unit="px" onChange={(v) => updateType('sectionPaddingX', v)} />
        <RangeRow label="圆角" value={draftTheme.shape.radius} min={0} max={16} step={1} unit="px" onChange={(v) => updateShape('radius', v)} />
        <RangeRow label="边框粗细" value={draftTheme.shape.borderWidth} min={0} max={3} step={0.5} unit="px" onChange={(v) => updateShape('borderWidth', v)} />

        {/* 组件骨架变体 */}
        <div className="tw-tuner-sub" style={{ marginTop: 10 }}>组件骨架样式</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <label className="tw-var-row">
            <span>封面风格</span>
            <select
              className="tw-select"
              value={draftTheme.variants.cover}
              onChange={(e) => updateVariant('cover', e.target.value as ThemeConfig['variants']['cover'])}
            >
              <option value="editorial_bar">刊物顶色条卡片</option>
              <option value="folio_frame">折页细框衬线</option>
              <option value="masthead">报刊通栏报头</option>
              <option value="card">杂志色块卡片</option>
              <option value="minimal">极简无框</option>
              <option value="none">不显示封面</option>
            </select>
          </label>
          <label className="tw-var-row">
            <span>章节标题</span>
            <select
              className="tw-select"
              value={draftTheme.variants.chapterHeading}
              onChange={(e) => updateVariant('chapterHeading', e.target.value as ThemeConfig['variants']['chapterHeading'])}
            >
              <option value="editorial_index">色块章号 + 英文眉标</option>
              <option value="broadsheet_rule">报刊横线栏号</option>
              <option value="pill_badge">胶囊 Section 徽章</option>
              <option value="number_split">大数字左右分栏</option>
              <option value="centered_quiet">居中眉标短线</option>
              <option value="badge_serif">序号分割（衬线）</option>
              <option value="accent_underline">下划线（无底色）</option>
              <option value="minimal_bar">细竖条（无底色）</option>
            </select>
          </label>
          <label className="tw-var-row">
            <span>二级小标题</span>
            <select
              className="tw-select"
              value={draftTheme.variants.subHeading}
              onChange={(e) => updateVariant('subHeading', e.target.value as ThemeConfig['variants']['subHeading'])}
            >
              <option value="dot_prefix">圆方点前缀</option>
              <option value="underline">下划线</option>
              <option value="tinted_text">纯着色</option>
              <option value="left_bar">左竖条</option>
            </select>
          </label>
          <label className="tw-var-row">
            <span>金句提炼</span>
            <select
              className="tw-select"
              value={draftTheme.variants.quoteCard}
              onChange={(e) => updateVariant('quoteCard', e.target.value as ThemeConfig['variants']['quoteCard'])}
            >
              <option value="editorial_tinted">刊物底色标签卡</option>
              <option value="corner_quote">大引号居中微底卡</option>
              <option value="double_rule">上下粗细双线</option>
              <option value="dashed_box">虚线框</option>
              <option value="left_line_open">左细线（无底色）</option>
              <option value="underline_open">居中下划线（无底色）</option>
            </select>
          </label>
          <label className="tw-var-row">
            <span>冲突强调</span>
            <select
              className="tw-select"
              value={draftTheme.variants.conflictCallout}
              onChange={(e) => updateVariant('conflictCallout', e.target.value as ThemeConfig['variants']['conflictCallout'])}
            >
              <option value="badge_strip">角标强调焦点卡</option>
              <option value="amber_box">浅底强调框</option>
              <option value="left_rule_open">左细线（无底色）</option>
              <option value="tinted_label_open">着色下划线（无底色）</option>
            </select>
          </label>
          <label className="tw-var-row">
            <span>引用块</span>
            <select
              className="tw-select"
              value={draftTheme.variants.blockquote}
              onChange={(e) => updateVariant('blockquote', e.target.value as ThemeConfig['variants']['blockquote'])}
            >
              <option value="left_line">左细线（无底色）</option>
              <option value="indented_muted">纯缩进淡色</option>
              <option value="boxed">浅底框</option>
            </select>
          </label>
          <label className="tw-var-row">
            <span>列表样式</span>
            <select
              className="tw-select"
              value={draftTheme.variants.list}
              onChange={(e) => updateVariant('list', e.target.value as ThemeConfig['variants']['list'])}
            >
              <option value="number_pill">徽章序号卡片</option>
              <option value="boxed_badge">浅底卡片框</option>
              <option value="clean_number">清爽编号（无底色）</option>
              <option value="clean_dash">破折号（无底色）</option>
            </select>
          </label>
          <label className="tw-var-row">
            <span>分割线</span>
            <select
              className="tw-select"
              value={draftTheme.variants.divider}
              onChange={(e) => updateVariant('divider', e.target.value as ThemeConfig['variants']['divider'])}
            >
              <option value="diamond_rule">菱点中线分割</option>
              <option value="short_rule">短横线</option>
              <option value="dots">留白三点</option>
              <option value="hairline">通栏细线</option>
              <option value="blank_space">纯留白</option>
            </select>
          </label>
        </div>
      </section>
    </div>
  );
};
