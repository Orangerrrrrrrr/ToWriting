import React, { useState } from 'react';
import { Check, Eye, Monitor, Smartphone, Stethoscope, Trash2, Type, X } from 'lucide-react';
import type { AnnotationItem, AnnotationKind, ArticleLayoutOverrides, CompileResult, LayoutDensity, RenderStyleVariant } from '@towriting/core';
import { InlineStyleControls } from './InlineStyleControls';

interface RightPaneProps {
  tab: 'preview' | 'diagnostics';
  onTabChange: (tab: 'preview' | 'diagnostics') => void;
  compileResult: CompileResult;
  annotations: AnnotationItem[];
  density: LayoutDensity;
  modules: {
    showCover: boolean;
    showIntroQuote: boolean;
    showToc: boolean;
    showSignature: boolean;
  };
  onUpdateLayout: (patch: Partial<ArticleLayoutOverrides>) => void;
  onJumpToAnnotation: (ann: AnnotationItem) => void;
  onAcceptGrammar: (id: string) => void;
  onDismissAnnotation: (id: string) => void;
  onUpdateAnnotation: (id: string, patch: Partial<AnnotationItem>) => void;
  onDeleteAnnotation: (id: string) => void;
}

const KIND_LABELS: Record<AnnotationKind, string> = {
  highlight: '精彩句',
  conflict: '冲突句',
  grammar: '语病',
  keyword: '关键词',
};

const VARIANT_OPTIONS: Array<{ value: RenderStyleVariant; label: string }> = [
  { value: 'quote_card', label: '独立金句卡' },
  { value: 'conflict_callout', label: '冲突焦点框' },
  { value: 'inline_highlight', label: '浅底高亮' },
  { value: 'inline_underline', label: '关键词下划线' },
  { value: 'anchor_bold', label: '锚点加粗' },
  { value: 'none', label: '仅标记不排版' },
];

export const RightPane: React.FC<RightPaneProps> = ({
  tab,
  onTabChange,
  compileResult,
  annotations,
  density,
  modules,
  onUpdateLayout,
  onJumpToAnnotation,
  onAcceptGrammar,
  onDismissAnnotation,
  onUpdateAnnotation,
  onDeleteAnnotation,
}) => {
  const [viewport, setViewport] = useState<'mobile' | 'desktop'>('mobile');
  const [kindFilter, setKindFilter] = useState<'all' | AnnotationKind>('all');
  const [expandedStyleId, setExpandedStyleId] = useState<string | null>(null);

  const visibleAnns = annotations.filter((a) => {
    if (kindFilter !== 'all' && a.kind !== kindFilter) return false;
    return true;
  });

  const activeCount = annotations.filter((a) => a.status !== 'dismissed' && !(a.kind === 'grammar' && a.status === 'accepted')).length;

  return (
    <section className="tw-right-pane">
      <div className="tw-pane-header">
        <div className="tw-seg">
          <button
            className={`tw-seg-btn ${tab === 'preview' ? 'active' : ''}`}
            onClick={() => onTabChange('preview')}
          >
            <Eye size={12} /> 实时预览
          </button>
          <button
            className={`tw-seg-btn ${tab === 'diagnostics' ? 'active' : ''}`}
            onClick={() => onTabChange('diagnostics')}
          >
            <Stethoscope size={12} /> 智能诊断
            <span
              style={{
                fontFamily: 'var(--font-mono)',
                fontSize: 10,
                padding: '0 4px',
                borderRadius: 3,
                background: tab === 'diagnostics' ? 'var(--klein-soft)' : 'var(--sheet)',
                color: tab === 'diagnostics' ? 'var(--klein)' : 'var(--ink-muted)',
              }}
            >
              {activeCount}
            </span>
          </button>
        </div>

        {tab === 'preview' ? (
          <div className="tw-seg">
            <button
              className={`tw-seg-btn ${viewport === 'mobile' ? 'active' : ''}`}
              onClick={() => setViewport('mobile')}
              title="手机阅读宽度 390px"
            >
              <Smartphone size={12} /> 390
            </button>
            <button
              className={`tw-seg-btn ${viewport === 'desktop' ? 'active' : ''}`}
              onClick={() => setViewport('desktop')}
              title="公众号桌面宽度 677px"
            >
              <Monitor size={12} /> 677
            </button>
          </div>
        ) : (
          <select
            className="tw-select"
            style={{ width: 106, height: 26, padding: '0 6px', fontSize: 11.5 }}
            value={kindFilter}
            onChange={(e) => setKindFilter(e.target.value as 'all' | AnnotationKind)}
          >
            <option value="all">全部类型</option>
            <option value="highlight">精彩句</option>
            <option value="conflict">冲突句</option>
            <option value="grammar">语病</option>
            <option value="keyword">关键词</option>
          </select>
        )}
      </div>

      {tab === 'preview' ? (
        <div key="preview" className="tw-panel-enter" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              flexWrap: 'wrap',
              padding: '7px 12px',
              background: 'var(--sheet)',
              borderBottom: '1px solid var(--rule-soft)',
              flexShrink: 0,
            }}
          >
            <div className="tw-seg" role="group" aria-label="排版力度">
              {(
                [
                  { id: 'plain', label: '素净' },
                  { id: 'editorial', label: '刊物' },
                  { id: 'rich', label: '浓墨' },
                ] as Array<{ id: LayoutDensity; label: string }>
              ).map((item) => (
                <button
                  key={item.id}
                  className={`tw-seg-btn ${density === item.id ? 'active' : ''}`}
                  style={{ fontSize: 11, padding: '2px 8px' }}
                  onClick={() => onUpdateLayout({ density: item.id })}
                  title={`切换排版力度为「${item.label}」`}
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              {(
                [
                  { key: 'showCover', label: '封面', active: modules.showCover },
                  { key: 'showIntroQuote', label: '导语', active: modules.showIntroQuote },
                  { key: 'showToc', label: '目录', active: modules.showToc },
                  { key: 'showSignature', label: '署名', active: modules.showSignature },
                ] as const
              ).map((mod) => (
                <button
                  key={mod.key}
                  className={`tw-cat-chip ${mod.active ? 'active' : ''}`}
                  style={{
                    height: 22,
                    padding: '0 7px',
                    fontSize: 10.5,
                    borderStyle: mod.active ? 'solid' : 'dashed',
                    opacity: mod.active ? 1 : 0.65,
                  }}
                  onClick={() => onUpdateLayout({ [mod.key]: !mod.active })}
                  title={mod.active ? `点击隐藏「${mod.label}」模块` : `点击开启「${mod.label}」模块`}
                >
                  {mod.active ? mod.label : `+ ${mod.label}`}
                </button>
              ))}
            </div>
          </div>
          <div className="tw-preview-stage">
            <div className={`tw-reader-frame ${viewport}`}>
              <div className="tw-reader-chrome">
                <span>{viewport === 'mobile' ? 'WECHAT · 390PX' : 'WECHAT · 677PX'}</span>
                <span>
                  {compileResult.extractedCards > 0 ? `抽离金句卡 ${compileResult.extractedCards} · ` : ''}
                  {compileResult.validation.errorCount === 0 ? '0 ERROR' : `${compileResult.validation.errorCount} ERR`}
                </span>
              </div>
              <div
                style={{ background: '#FFFFFF', padding: viewport === 'mobile' ? '12px 16px 28px' : '16px 20px 32px' }}
                dangerouslySetInnerHTML={{ __html: compileResult.html }}
              />
            </div>
          </div>
        </div>
      ) : (
        <div key="diagnostics" className="tw-scroll tw-panel-enter" style={{ paddingBottom: 24 }}>
          {visibleAnns.length === 0 ? (
            <div style={{ padding: '44px 20px', textAlign: 'center', color: 'var(--ink-muted)', fontSize: 13, lineHeight: 1.8 }}>
              暂无标注。<br />
              点击顶栏「智能分析」，或在中栏选中文字手动划词标注，也可以通过 MCP 从外部 AI 推送。
            </div>
          ) : (
            visibleAnns.map((ann) => {
              const isResolved = ann.status === 'dismissed' || (ann.kind === 'grammar' && ann.status === 'accepted');
              return (
                <div
                  key={ann.id}
                  className={`tw-diag-card kind-${ann.kind}`}
                  style={{ opacity: isResolved ? 0.55 : 1 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span
                        className={`tw-mini-pill ${
                          ann.kind === 'highlight' ? 'hl' : ann.kind === 'conflict' ? 'cf' : ann.kind === 'grammar' ? 'gr' : 'kw'
                        }`}
                      >
                        {KIND_LABELS[ann.kind]}
                      </span>
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: 10, color: 'var(--ink-faint)' }}>
                        {ann.source.toUpperCase()}
                      </span>
                      {ann.status === 'accepted' && (
                        <span style={{ fontSize: 10, color: 'var(--ok)', fontWeight: 700 }}>已采纳</span>
                      )}
                      {ann.status === 'dismissed' && (
                        <span style={{ fontSize: 10, color: 'var(--ink-muted)', fontWeight: 700 }}>已忽略</span>
                      )}
                    </div>
                    <button
                      className="tw-btn tw-btn-subtle"
                      style={{ border: 0, height: 22, width: 22, padding: 0 }}
                      onClick={() => onDeleteAnnotation(ann.id)}
                      title="删除标注"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>

                  <p
                    onClick={() => onJumpToAnnotation(ann)}
                    style={{
                      margin: '0 0 6px',
                      fontSize: 12.5,
                      lineHeight: 1.6,
                      color: 'var(--ink)',
                      cursor: 'pointer',
                      fontWeight: 600,
                    }}
                    title="点击定位到正文"
                  >
                    “{ann.quote}”
                  </p>
                  <p style={{ margin: '0 0 8px', fontSize: 11.5, color: 'var(--ink-muted)', lineHeight: 1.55 }}>
                    {ann.reason}
                  </p>

                  {ann.kind === 'grammar' && ann.suggestion && ann.status === 'active' && (
                    <div
                      style={{
                        background: 'var(--ok-soft)',
                        border: '1px solid #A7F3D0',
                        borderRadius: 5,
                        padding: '6px 8px',
                        fontSize: 12,
                        color: '#065F46',
                        marginBottom: 8,
                      }}
                    >
                      建议改为：<strong>{ann.suggestion}</strong>
                    </div>
                  )}

                  {ann.kind === 'grammar' ? (
                    ann.status === 'active' && (
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          className="tw-btn tw-btn-primary tw-btn-sm"
                          style={{ flex: 1 }}
                          onClick={() => onAcceptGrammar(ann.id)}
                        >
                          <Check size={12} /> 采纳替换
                        </button>
                        <button className="tw-btn tw-btn-subtle tw-btn-sm" onClick={() => onDismissAnnotation(ann.id)}>
                          <X size={12} /> 忽略
                        </button>
                      </div>
                    )
                  ) : (
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: 11.5, cursor: 'pointer', color: 'var(--ink-soft)' }}>
                          <input
                            type="checkbox"
                            checked={ann.enabledForLayout}
                            onChange={(e) => onUpdateAnnotation(ann.id, { enabledForLayout: e.target.checked })}
                          />
                          联动排版
                        </label>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                          <button
                            className={`tw-btn tw-btn-sm ${expandedStyleId === ann.id ? 'tw-btn-primary' : 'tw-btn-subtle'}`}
                            style={{ height: 24, padding: '0 7px', fontSize: 10.5 }}
                            onClick={() => setExpandedStyleId((cur) => (cur === ann.id ? null : ann.id))}
                            title="单独调整字号、文字色、底色、加粗、斜体、字间距"
                          >
                            <Type size={11} /> 样式
                          </button>
                          <select
                            className="tw-select"
                            style={{ width: 112, height: 24, padding: '0 6px', fontSize: 11 }}
                            value={ann.styleVariant}
                            onChange={(e) =>
                              onUpdateAnnotation(ann.id, { styleVariant: e.target.value as RenderStyleVariant })
                            }
                          >
                            {VARIANT_OPTIONS.map((v) => (
                              <option key={v.value} value={v.value}>
                                {v.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      {expandedStyleId === ann.id && (
                        <InlineStyleControls
                          compact
                          ann={ann}
                          onUpdate={(patch) => onUpdateAnnotation(ann.id, patch)}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </section>
  );
};
