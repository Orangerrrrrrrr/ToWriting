import React, { useState, useRef, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Code2,
  Copy,
  Image as ImageIcon,
  PanelLeft,
  Settings,
  Sparkles,
  Wrench,
} from 'lucide-react';
import type { ThemeMetadata, ValidationReport } from '@towriting/core';

interface TopBarProps {
  sidebarOpen: boolean;
  onToggleSidebar: () => void;
  themes: ThemeMetadata[];
  activeThemeId: string;
  onSelectTheme: (id: string) => void;
  saveState: 'saved' | 'dirty' | 'saving' | 'offline';
  analyzing: boolean;
  onAnalyze: () => void;
  validation: ValidationReport;
  onFixPunctuation: () => void;
  onCopyRichHtml: () => void;
  onCopyRawRichHtml: () => void;
  onOpenImageHandoff: () => void;
  onCopySourceHtml: () => void;
  onOpenSettings: () => void;
  localImageCount: number;
}

export const TopBar: React.FC<TopBarProps> = ({
  sidebarOpen,
  onToggleSidebar,
  themes,
  activeThemeId,
  onSelectTheme,
  saveState,
  analyzing,
  onAnalyze,
  validation,
  onFixPunctuation,
  onCopyRichHtml,
  onCopyRawRichHtml,
  onOpenImageHandoff,
  onCopySourceHtml,
  onOpenSettings,
  localImageCount,
}) => {
  const [issuesOpen, setIssuesOpen] = useState(false);
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const issuesRef = useRef<HTMLDivElement>(null);
  const copyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (issuesRef.current && !issuesRef.current.contains(e.target as Node)) setIssuesOpen(false);
      if (copyRef.current && !copyRef.current.contains(e.target as Node)) setCopyMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const saveLabel =
    saveState === 'saving'
      ? '保存中'
      : saveState === 'dirty'
        ? '未保存'
        : saveState === 'offline'
          ? '已离线'
          : '已同步';

  const hasErrors = validation.errorCount > 0;
  const hasWarnings = validation.warningCount > 0;
  const punctCount = validation.punctuationFixes.length;

  return (
    <header className="tw-topbar">
      <div className="tw-topbar-group">
        <button
          className="tw-btn tw-btn-subtle tw-btn-icon"
          onClick={onToggleSidebar}
          title={sidebarOpen ? '收起左栏' : '展开左栏'}
        >
          <PanelLeft size={15} />
        </button>
        <div className="tw-brand">
          <img src="/favicon.png" alt="ToWriting" className="tw-brand-logo" />
          <span>ToWriting</span>
        </div>
        <span className={`tw-save-badge ${saveState === 'dirty' ? 'dirty' : saveState === 'offline' ? 'offline' : ''}`}>
          <span className="tw-save-dot" />
          {saveLabel}
        </span>
      </div>

      <div className="tw-topbar-group">
        {themes.length <= 4 ? (
          <div className="tw-theme-pills" role="group" aria-label="排版主题">
            {themes.map((t) => (
              <button
                key={t.id}
                className={`tw-theme-pill ${t.id === activeThemeId ? 'active' : ''}`}
                onClick={() => onSelectTheme(t.id)}
                title={t.description}
              >
                <span className="tw-swatch" style={{ background: t.palette.primary }} />
                {t.name}
              </button>
            ))}
          </div>
        ) : (
          <select
            className="tw-select"
            style={{ width: 156, height: 30, padding: '2px 8px', fontSize: 12, fontWeight: 700 }}
            value={activeThemeId}
            onChange={(e) => onSelectTheme(e.target.value)}
            aria-label="排版主题"
          >
            {themes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="tw-topbar-group">
        {/* 合规状态徽章与显式标点修复 */}
        <div ref={issuesRef} style={{ position: 'relative' }}>
          <button
            className={`tw-badge ${hasErrors ? 'err' : hasWarnings ? 'warn' : 'ok'}`}
            onClick={() => setIssuesOpen((v) => !v)}
            title="查看公众号/135 合规校验报告"
          >
            {hasErrors ? (
              <>
                <AlertTriangle size={12} /> {validation.errorCount} 错误
              </>
            ) : hasWarnings ? (
              <>
                <AlertTriangle size={12} /> {validation.warningCount} 提醒
              </>
            ) : (
              <>
                <CheckCircle2 size={12} /> 0 错误 · 合规
              </>
            )}
          </button>

          {issuesOpen && (
            <div className="tw-popover" style={{ right: 0, top: 34, width: 320 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <strong style={{ fontSize: 12.5 }}>排版合规体检</strong>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-muted)' }}>
                  leaf ×{validation.spanLeafCount}
                </span>
              </div>
              {validation.issues.length === 0 ? (
                <p style={{ fontSize: 12, color: 'var(--ok)', margin: '4px 0' }}>
                  完全合规，无禁用标签、无渐变背景、无未包裹文本，可直接粘贴至微信公众平台 / 135 编辑器。
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, maxHeight: 220, overflowY: 'auto' }}>
                  {validation.issues.map((issue, idx) => (
                    <div
                      key={idx}
                      style={{
                        fontSize: 11.5,
                        lineHeight: 1.5,
                        padding: '6px 8px',
                        borderRadius: 5,
                        background: issue.level === 'error' ? 'var(--gr-berry-soft)' : 'var(--warn-soft)',
                        border: `1px solid ${issue.level === 'error' ? '#FDA4AF' : '#FDE68A'}`,
                      }}
                    >
                      <div style={{ fontWeight: 700 }}>{issue.message}</div>
                      {issue.sample && (
                        <div style={{ color: 'var(--ink-muted)', marginTop: 2, fontFamily: 'var(--font-mono)', fontSize: 10.5 }}>
                          {issue.sample}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {punctCount > 0 && (
                <button
                  className="tw-btn tw-btn-primary tw-btn-sm"
                  style={{ width: '100%', marginTop: 10 }}
                  onClick={() => {
                    onFixPunctuation();
                    setIssuesOpen(false);
                  }}
                >
                  <Wrench size={12} /> 一键修复正文中文标点（{punctCount} 处）
                </button>
              )}
              {localImageCount > 0 && (
                <div style={{ marginTop: 8, fontSize: 11, color: 'var(--ink-muted)', lineHeight: 1.5 }}>
                  提示：本文含 {localImageCount} 张本地图片，微信/135 无法抓取本地地址，粘贴后请在编辑器内补传。
                </div>
              )}
            </div>
          )}
        </div>

        <button
          className="tw-btn"
          onClick={onAnalyze}
          disabled={analyzing}
          title="一键整理结构 + 识别金句/冲突句/语病/关键词并配齐刊物版式（无 API Key 自动降级本地引擎）"
        >
          <Sparkles size={14} color="var(--accent)" />
          {analyzing ? '成稿中…' : '智能成稿'}
        </button>

        {/* 双模式复制按钮 */}
        <div ref={copyRef} style={{ position: 'relative', display: 'inline-flex' }}>
          <button
            className="tw-btn tw-btn-primary"
            style={{ borderTopRightRadius: 0, borderBottomRightRadius: 0, borderRight: '1px solid rgba(255,255,255,0.22)' }}
            onClick={onCopyRichHtml}
          >
            <Copy size={13} /> 复制到公众号 / 135
          </button>
          <button
            className="tw-btn tw-btn-primary"
            style={{ borderTopLeftRadius: 0, borderBottomLeftRadius: 0, padding: '0 8px' }}
            onClick={() => setCopyMenuOpen((v) => !v)}
            title="更多复制方式"
            aria-label="更多复制方式"
          >
            <ChevronDown size={13} />
          </button>
          {copyMenuOpen && (
            <div className="tw-popover" style={{ right: 0, top: 38, padding: 6, width: 248 }}>
              <button
                className="tw-btn tw-btn-subtle tw-btn-sm"
                style={{ width: '100%', justifyContent: 'flex-start', border: 0 }}
                onClick={() => {
                  onCopyRichHtml();
                  setCopyMenuOpen(false);
                }}
              >
                <Copy size={12} />
                {localImageCount > 0 ? '复制富文本（含配图槽位）' : '复制富文本（推荐直贴）'}
              </button>
              {localImageCount > 0 && (
                <>
                  <button
                    className="tw-btn tw-btn-subtle tw-btn-sm"
                    style={{ width: '100%', justifyContent: 'flex-start', border: 0, marginTop: 2 }}
                    onClick={() => {
                      onOpenImageHandoff();
                      setCopyMenuOpen(false);
                    }}
                  >
                    <ImageIcon size={12} /> 打开配图槽位清单
                  </button>
                  <button
                    className="tw-btn tw-btn-subtle tw-btn-sm"
                    style={{ width: '100%', justifyContent: 'flex-start', border: 0, marginTop: 2 }}
                    onClick={() => {
                      onCopyRawRichHtml();
                      setCopyMenuOpen(false);
                    }}
                  >
                    <Copy size={12} /> 保留原 &lt;img&gt; 复制（图床/135）
                  </button>
                </>
              )}
              <button
                className="tw-btn tw-btn-subtle tw-btn-sm"
                style={{ width: '100%', justifyContent: 'flex-start', border: 0, marginTop: 2 }}
                onClick={() => {
                  onCopySourceHtml();
                  setCopyMenuOpen(false);
                }}
              >
                <Code2 size={12} /> 复制纯 &lt;section&gt; 源码
              </button>
            </div>
          )}
        </div>

        <button className="tw-btn tw-btn-subtle tw-btn-icon" onClick={onOpenSettings} title="设置（API Key / 规则预设 / MCP）">
          <Settings size={15} />
        </button>
      </div>
    </header>
  );
};
