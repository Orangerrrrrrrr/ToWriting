import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPaste, Copy, Sparkles, X } from 'lucide-react';
import {
  buildDistillPrompt,
  compileArticleToWechatHtml,
  parseDistillResult,
  sanitizeWechatHtml,
  type DistillMode,
  type ThemeConfig,
} from '@towriting/core';
import { api } from '../lib/api';
import { copyPlainText } from '../lib/clipboard';
import { ModalShell } from './ModalShell';

interface HtmlSanitizerModalProps {
  themes: ThemeConfig[];
  defaultThemeId: string;
  categories: string[];
  onClose: () => void;
  onSaved: () => void;
  onThemeImported?: (theme: ThemeConfig) => Promise<void> | void;
  onNotify: (msg: string) => void;
}

const SAMPLE_PREVIEW_MD = `# 示例文章标题：克制而有力

> 好的排版让重点自然浮出水面，读者三秒就能抓住核心判断。

## 第一节 结构与呼吸感

这是正文段落示例，展示字号、行高、段距与留白的实际搭配效果。

工具的本质是放大你的判断，而不是用廉价特效淹没文字本身。

但是真正决定阅读完成率的，往往不是花哨装饰，而是清晰节奏。

- 要点一：核心层级清晰
- 要点二：配色柔和耐看

## 结语

愿每一篇文字都被安静、妥帖地呈现。`;

export const HtmlSanitizerModal: React.FC<HtmlSanitizerModalProps> = ({
  themes,
  defaultThemeId,
  categories,
  onClose,
  onSaved,
  onThemeImported,
  onNotify,
}) => {
  const [tab, setTab] = useState<'html' | 'image'>('html');

  // === Tab 1: HTML / 富文本内部蒸馏 ===
  const [rawHtml, setRawHtml] = useState('');
  const [pasteHint, setPasteHint] = useState<string | null>(null);
  const [targetThemeId, setTargetThemeId] = useState(defaultThemeId);
  const [name, setName] = useState('');
  const [category, setCategory] = useState(categories[0] || '外部导入片段');
  const [mapColor, setMapColor] = useState(false);
  const [flattenGradients, setFlattenGradients] = useState(true);

  // === Tab 2: 截图 → 外部智能体蒸馏 ===
  const [distillMode, setDistillMode] = useState<DistillMode>('theme');
  const [agentJson, setAgentJson] = useState('');
  const [saving, setSaving] = useState(false);

  const targetTheme = themes.find((t) => t.id === targetThemeId) ?? themes[0];
  const promptText = useMemo(() => buildDistillPrompt(distillMode), [distillMode]);

  const sanitized = useMemo(() => {
    if (!rawHtml.trim()) return null;
    return sanitizeWechatHtml(rawHtml, {
      mapToThemePalette: mapColor && targetTheme ? targetTheme.palette : undefined,
      flattenGradients,
    });
  }, [rawHtml, mapColor, flattenGradients, targetTheme]);

  const distilled = useMemo(() => {
    if (!agentJson.trim()) return null;
    return parseDistillResult(agentJson, 'auto');
  }, [agentJson]);

  const distilledThemePreview = useMemo(() => {
    if (!distilled || distilled.error || distilled.kind !== 'theme' || !distilled.theme) return '';
    return compileArticleToWechatHtml(
      SAMPLE_PREVIEW_MD,
      [
        {
          id: 'p-hl',
          kind: 'highlight',
          quote: '工具的本质是放大你的判断，而不是用廉价特效淹没文字本身。',
          reason: '示例金句',
          status: 'active',
          enabledForLayout: true,
          styleVariant: 'quote_card',
          source: 'manual',
        },
        {
          id: 'p-cf',
          kind: 'conflict',
          quote: '但是真正决定阅读完成率的，往往不是花哨装饰，而是清晰节奏。',
          reason: '示例冲突',
          status: 'active',
          enabledForLayout: true,
          styleVariant: 'conflict_callout',
          source: 'manual',
        },
      ],
      {
        themeId: distilled.theme.id,
        themeConfigOverride: distilled.theme,
        dateLabel: '2026.12',
      }
    ).html;
  }, [distilled]);

  const handleHtmlPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const rich = e.clipboardData?.getData('text/html');
    const plain = e.clipboardData?.getData('text/plain') || '';
    // 若剪贴板包含带标签的富文本且纯文本并非 HTML 源码，则优先提取 text/html（免 F12）
    if (rich && /<[a-z]/i.test(rich) && !/^\s*</.test(plain)) {
      e.preventDefault();
      // 去掉浏览器包裹的 StartFragment / EndFragment 注释
      const cleaned = rich
        .replace(/<!--StartFragment-->|<!--EndFragment-->/gi, '')
        .replace(/^[\s\S]*?<body[^>]*>/i, '')
        .replace(/<\/body>[\s\S]*$/i, '')
        .trim();
      setRawHtml(cleaned || rich);
      setPasteHint('已自动从剪贴板提取富文本 HTML（含原内联样式，无需打开 F12）');
    } else {
      setPasteHint(null);
    }
  };

  const handleSaveHtmlSnippet = async () => {
    if (!sanitized || !sanitized.html.trim()) {
      onNotify('请先粘贴需要清洗蒸馏的 HTML 或富文本');
      return;
    }
    if (!name.trim()) {
      onNotify('请填写素材名称');
      return;
    }
    setSaving(true);
    try {
      await api.saveSnippetMaterial({
        themeId: targetThemeId,
        name: name.trim(),
        category: category.trim() || '外部导入片段',
        description: sanitized.changes.join('；') || '经蒸馏清洗导入的合规 HTML 片段',
        html: sanitized.html,
      });
      onSaved();
      onNotify(`已蒸馏清洗并存入「${targetTheme?.name || targetThemeId}」素材库`);
      onClose();
    } catch (err) {
      onNotify('保存失败：' + (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveDistilled = async () => {
    if (!distilled || distilled.error) {
      onNotify('请先粘贴有效的蒸馏成果 JSON');
      return;
    }
    setSaving(true);
    try {
      if (distilled.kind === 'theme' && distilled.theme) {
        if (onThemeImported) {
          await onThemeImported(distilled.theme);
        } else {
          await api.createTheme(distilled.theme);
        }
        onNotify(`已导入可复用新主题「${distilled.theme.name}」并切换生效`);
        onClose();
      } else if (distilled.kind === 'snippet' && distilled.snippet) {
        await api.saveSnippetMaterial({
          themeId: targetThemeId,
          name: distilled.snippet.name,
          category: distilled.snippet.category,
          description: distilled.snippet.description,
          html: distilled.snippet.html,
        });
        onSaved();
        onNotify(`已将蒸馏组件「${distilled.snippet.name}」存入素材库`);
        onClose();
      }
    } catch (err) {
      onNotify('入库失败：' + (err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell width={920} ariaLabel="排版蒸馏与清洗导入" onClose={onClose}>
      {(requestClose) => (
        <>
          <div className="tw-modal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Sparkles size={15} color="var(--accent)" />
                <strong style={{ fontSize: 15 }}>排版蒸馏导入</strong>
              </div>
              <div className="tw-seg" role="tablist">
                <button
                  className={`tw-seg-btn ${tab === 'html' ? 'active' : ''}`}
                  onClick={() => setTab('html')}
                >
                  HTML / 富文本内部蒸馏
                </button>
                <button
                  className={`tw-seg-btn ${tab === 'image' ? 'active' : ''}`}
                  onClick={() => setTab('image')}
                >
                  图片 / 截图 → 外部智能体蒸馏
                </button>
              </div>
            </div>
            <button
              className="tw-btn tw-btn-subtle tw-btn-icon"
              style={{ height: 28, width: 28 }}
              onClick={requestClose}
              aria-label="关闭"
            >
              <X size={14} />
            </button>
          </div>

          <div className="tw-modal-body">
            {tab === 'html' ? (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8, marginBottom: 10 }}>
                  <div className="tw-field" style={{ marginBottom: 0 }}>
                    <label>素材名称</label>
                    <input
                      className="tw-input"
                      placeholder="例如：简约引语短线"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <div className="tw-field" style={{ marginBottom: 0 }}>
                    <label>存入主题</label>
                    <select className="tw-select" value={targetThemeId} onChange={(e) => setTargetThemeId(e.target.value)}>
                      {themes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="tw-field" style={{ marginBottom: 0 }}>
                    <label>素材分类</label>
                    <input
                      className="tw-input"
                      list="tw-sanitize-cats"
                      value={category}
                      onChange={(e) => setCategory(e.target.value)}
                      placeholder="可输入自定义分类"
                    />
                    <datalist id="tw-sanitize-cats">
                      {categories.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginBottom: 10, fontSize: 12, flexWrap: 'wrap' }}>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={flattenGradients} onChange={(e) => setFlattenGradients(e.target.checked)} />
                    渐变背景转为纯色（防微信暗色模式异常）
                  </label>
                  <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                    <input type="checkbox" checked={mapColor} onChange={(e) => setMapColor(e.target.checked)} />
                    尝试将明显强调色映射为「{targetTheme?.name}」主色
                  </label>
                </div>

                <div className="tw-field" style={{ marginBottom: 10 }}>
                  <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <span>直接粘贴浏览器富文本（Ctrl+V 自动读 HTML，免开 F12）或源码</span>
                    {pasteHint && (
                      <span style={{ fontSize: 11, color: 'var(--ok)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        <ClipboardPaste size={12} /> {pasteHint}
                      </span>
                    )}
                  </label>
                  <textarea
                    className="tw-textarea"
                    placeholder={'在公众号网页/135 编辑器拖选一段喜欢的排版 Ctrl+C，再回到这里 Ctrl+V 粘贴；也可直接粘贴 <div>/<section> HTML 源码…'}
                    value={rawHtml}
                    onPaste={handleHtmlPaste}
                    onChange={(e) => setRawHtml(e.target.value)}
                    style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, minHeight: 110 }}
                  />
                </div>

                {sanitized && (
                  <>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: `1px solid ${sanitized.validation.errorCount === 0 ? '#A7F3D0' : '#FDA4AF'}`,
                        background: sanitized.validation.errorCount === 0 ? 'var(--ok-soft)' : 'var(--gr-berry-soft)',
                        fontSize: 12,
                        marginBottom: 10,
                      }}
                    >
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                        {sanitized.validation.errorCount === 0 ? (
                          <>
                            <CheckCircle2 size={14} color="var(--ok)" /> 清洗后完全合规（0 ERROR · {sanitized.validation.warningCount} WARN · leaf ×{sanitized.validation.spanLeafCount}）
                          </>
                        ) : (
                          <>
                            <AlertTriangle size={14} color="var(--gr-berry-ink)" /> 仍有 {sanitized.validation.errorCount} 个错误需人工检查
                          </>
                        )}
                      </div>
                      {sanitized.changes.length > 0 && (
                        <div style={{ fontSize: 11, color: 'var(--ink-soft)' }}>
                          {sanitized.changes.join(' · ')}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 10 }}>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 4 }}>原样预览（未清洗）</div>
                        <iframe
                          title="未清洗 HTML 沙箱预览"
                          sandbox=""
                          srcDoc={`<!doctype html><html><head><meta charset="utf-8"><style>body{margin:0;padding:10px;font-family:-apple-system,BlinkMacSystemFont,'PingFang SC','Microsoft YaHei',sans-serif;font-size:14px;color:#111827;background:#fff;}</style></head><body>${rawHtml}</body></html>`}
                          style={{
                            width: '100%',
                            height: 190,
                            border: '1px solid var(--rule)',
                            borderRadius: 6,
                            background: '#fff',
                            display: 'block',
                          }}
                        />
                      </div>
                      <div>
                        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--ok)', marginBottom: 4 }}>清洗后预览（纯 &lt;section&gt; 合规）</div>
                        <div
                          style={{
                            border: '1px solid #A7F3D0',
                            borderRadius: 6,
                            background: '#fff',
                            padding: 10,
                            maxHeight: 190,
                            overflowY: 'auto',
                          }}
                          dangerouslySetInnerHTML={{ __html: sanitized.html }}
                        />
                      </div>
                    </div>

                    <details style={{ fontSize: 11.5 }}>
                      <summary style={{ cursor: 'pointer', color: 'var(--ink-muted)', fontWeight: 600 }}>
                        查看清洗后的 HTML 源码
                      </summary>
                      <pre
                        style={{
                          marginTop: 6,
                          padding: 10,
                          background: '#18181B',
                          color: '#F4F4F5',
                          borderRadius: 6,
                          fontFamily: 'var(--font-mono)',
                          fontSize: 11,
                          overflowX: 'auto',
                          maxHeight: 140,
                        }}
                      >
                        {sanitized.html}
                      </pre>
                    </details>
                  </>
                )}
              </>
            ) : (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    flexWrap: 'wrap',
                    gap: 8,
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--paper)',
                    border: '1px solid var(--rule)',
                    marginBottom: 12,
                  }}
                >
                  <div style={{ fontSize: 12, color: 'var(--ink-soft)', lineHeight: 1.55 }}>
                    <strong>步骤 1：</strong>选目标产物 → 复制提示词，连同 <strong>1~3 张参考排版截图</strong>发给外部多模态智能体（Gemini / Claude / GPT / Kimi 等）。
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <div className="tw-seg">
                      <button
                        className={`tw-seg-btn ${distillMode === 'theme' ? 'active' : ''}`}
                        style={{ fontSize: 11 }}
                        onClick={() => setDistillMode('theme')}
                      >
                        整套主题 JSON
                      </button>
                      <button
                        className={`tw-seg-btn ${distillMode === 'snippet' ? 'active' : ''}`}
                        style={{ fontSize: 11 }}
                        onClick={() => setDistillMode('snippet')}
                      >
                        单个组件片段
                      </button>
                    </div>
                    <button
                      className="tw-btn tw-btn-primary tw-btn-sm"
                      onClick={async () => {
                        const ok = await copyPlainText(promptText);
                        onNotify(ok ? '已复制外部智能体蒸馏提示词！附带截图发送给 Agent 即可' : '复制失败，请手动选中复制');
                      }}
                    >
                      <Copy size={12} /> 复制提示词
                    </button>
                  </div>
                </div>

                <details style={{ marginBottom: 12, fontSize: 11.5 }}>
                  <summary style={{ cursor: 'pointer', color: 'var(--ink-muted)', fontWeight: 600 }}>
                    展开查看 / 手动复制蒸馏提示词（已包含 ToWriting 全套枚举与微信合规红线）
                  </summary>
                  <pre
                    style={{
                      marginTop: 6,
                      padding: 10,
                      background: '#18181B',
                      color: '#F4F4F5',
                      borderRadius: 6,
                      fontFamily: 'var(--font-mono)',
                      fontSize: 11,
                      lineHeight: 1.55,
                      whiteSpace: 'pre-wrap',
                      maxHeight: 190,
                      overflowY: 'auto',
                    }}
                  >
                    {promptText}
                  </pre>
                </details>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, alignItems: 'start' }}>
                  <div>
                    <div className="tw-field" style={{ marginBottom: 8 }}>
                      <label>
                        <strong>步骤 2：</strong>粘贴外部智能体返回的 JSON 成果（支持自动识别整套主题或单组件）
                      </label>
                      <textarea
                        className="tw-textarea"
                        style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5, minHeight: 220 }}
                        placeholder={'直接粘贴 Agent 输出的完整内容（带 ```json 代码块也可以），系统会自动清洗校验并实时预览效果…'}
                        value={agentJson}
                        onChange={(e) => setAgentJson(e.target.value)}
                      />
                    </div>
                    {distilled && distilled.kind === 'snippet' && !distilled.error && (
                      <div className="tw-field" style={{ marginBottom: 0 }}>
                        <label>存入目标主题素材库</label>
                        <select className="tw-select" value={targetThemeId} onChange={(e) => setTargetThemeId(e.target.value)}>
                          {themes.map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                    {distilled && (
                      <div
                        style={{
                          marginTop: 8,
                          padding: '8px 10px',
                          borderRadius: 6,
                          fontSize: 11.5,
                          lineHeight: 1.55,
                          border: `1px solid ${distilled.error || distilled.validation.errorCount > 0 ? '#FDA4AF' : '#A7F3D0'}`,
                          background: distilled.error || distilled.validation.errorCount > 0 ? 'var(--gr-berry-soft)' : 'var(--ok-soft)',
                          color: distilled.error || distilled.validation.errorCount > 0 ? 'var(--gr-berry-ink)' : '#065F46',
                        }}
                      >
                        {distilled.error ? (
                          <span><AlertTriangle size={12} style={{ verticalAlign: -2, marginRight: 4 }} />{distilled.error}</span>
                        ) : distilled.kind === 'theme' && distilled.theme ? (
                          <span>
                            <CheckCircle2 size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                            识别为可复用主题「<strong>{distilled.theme.name}</strong>」（<code>{distilled.theme.id}</code>）· {distilled.validation.errorCount} ERROR
                            {distilled.changes.length > 0 ? ` · ${distilled.changes.join('；')}` : ''}
                          </span>
                        ) : distilled.snippet ? (
                          <span>
                            <CheckCircle2 size={12} style={{ verticalAlign: -2, marginRight: 4 }} />
                            识别为组件「<strong>{distilled.snippet.name}</strong>」（{distilled.snippet.category}）· {distilled.validation.errorCount} ERROR
                            {distilled.changes.length > 0 ? ` · ${distilled.changes.join('；')}` : ''}
                          </span>
                        ) : null}
                      </div>
                    )}
                  </div>

                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink-muted)', marginBottom: 6 }}>
                      实时入库效果预览
                    </div>
                    <div
                      style={{
                        border: '1px solid var(--rule-strong)',
                        borderRadius: 8,
                        background: '#FFFFFF',
                        padding: 10,
                        maxHeight: 330,
                        overflowY: 'auto',
                      }}
                    >
                      {!distilled || distilled.error ? (
                        <div style={{ padding: '68px 16px', textAlign: 'center', fontSize: 12, color: 'var(--ink-faint)', lineHeight: 1.7 }}>
                          粘贴 Agent 返回的 JSON 后<br />这里会用示例文章实时渲染预览
                        </div>
                      ) : distilled.kind === 'theme' ? (
                        <div dangerouslySetInnerHTML={{ __html: distilledThemePreview }} />
                      ) : (
                        <div dangerouslySetInnerHTML={{ __html: distilled.snippet?.html || '' }} />
                      )}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>

          <div className="tw-modal-footer">
            {tab === 'html' && sanitized && (
              <button
                className="tw-btn tw-btn-subtle"
                style={{ marginRight: 'auto' }}
                onClick={async () => {
                  const ok = await copyPlainText(sanitized.html);
                  onNotify(ok ? '已复制合规 <section> HTML 源码' : '复制失败');
                }}
              >
                <Copy size={12} /> 复制合规源码
              </button>
            )}
            <button className="tw-btn tw-btn-subtle" onClick={requestClose}>
              取消
            </button>
            {tab === 'html' ? (
              <button className="tw-btn tw-btn-primary" disabled={!sanitized || saving} onClick={() => void handleSaveHtmlSnippet()}>
                {saving ? '存入中…' : '一键存入素材库'}
              </button>
            ) : (
              <button
                className="tw-btn tw-btn-primary"
                disabled={!distilled || Boolean(distilled.error) || saving}
                onClick={() => void handleSaveDistilled()}
              >
                {saving
                  ? '入库中…'
                  : distilled?.kind === 'snippet'
                    ? '一键存入素材库'
                    : '一键入库为新主题'}
              </button>
            )}
          </div>
        </>
      )}
    </ModalShell>
  );
};
