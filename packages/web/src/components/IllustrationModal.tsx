import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  ImagePlus,
  Loader2,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  IllustrationPreferences,
  IllustrationPromptItem,
  PublicAppConfig,
} from '@towriting/core';
import { api } from '../lib/api';
import { copyPlainText } from '../lib/clipboard';
import { ModalShell } from './ModalShell';

interface IllustrationModalProps {
  articleId: string;
  articleTitle: string;
  articleMarkdown: string;
  initialItems: IllustrationPromptItem[];
  config: PublicAppConfig | null;
  onClose: () => void;
  onItemsUpdated: (items: IllustrationPromptItem[]) => void;
  onInsertPlaceholder: (snippet: string) => void;
  onOpenSettings: () => void;
  onNotify: (msg: string) => void;
}

const STYLE_OPTIONS = [
  { id: 'editorial_minimal', label: '杂志极简', desc: '干净留白、轻微纸纹、克制低饱和' },
  { id: 'photo_film', label: '胶片摄影', desc: '35mm 自然光、真实质感、浅景深' },
  { id: 'watercolor', label: '温润水彩', desc: '手绘水彩晕染、暖纸肌理' },
  { id: 'isometric_3d', label: '等距微缩', desc: '哑光黏土与磨砂玻璃微缩场景' },
  { id: 'ink_wash', label: '现代水墨', desc: '宣纸留白、当代极简水墨气韵' },
  { id: 'vector_flat', label: '几何扁平', desc: '利落几何块面、双色孔版套印' },
  { id: 'custom', label: '自定义', desc: '手填你偏好的画风关键词' },
];

const RATIO_OPTIONS = [
  { id: 'auto', label: '自动搭配' },
  { id: '2.35:1', label: '2.35:1 首图' },
  { id: '16:9', label: '16:9 横图' },
  { id: '4:3', label: '4:3 刊物' },
  { id: '3:4', label: '3:4 竖图' },
  { id: '1:1', label: '1:1 方形' },
];

function formatCardText(item: IllustrationPromptItem, lang: IllustrationPreferences['language']): string {
  const parts = [`【${item.title}】`, `位置：${item.placement} | 比例：${item.aspectRatio}`, `画面构思：${item.purpose}`];
  if (lang !== 'en' && item.promptZh) parts.push(`中文提示词：\n${item.promptZh}`);
  if (lang !== 'zh' && item.promptEn) parts.push(`英文提示词：\n${item.promptEn}`);
  if (item.negativePrompt) parts.push(`负面提示词：${item.negativePrompt}`);
  return parts.join('\n\n');
}

function buildExternalBrief(title: string, markdown: string, prefs: IllustrationPreferences): string {
  const styleLabel =
    prefs.style === 'custom' && prefs.customStyle?.trim()
      ? prefs.customStyle.trim()
      : STYLE_OPTIONS.find((s) => s.id === prefs.style)?.label || '杂志极简';
  const ratioText = prefs.aspectRatio === 'auto' ? '首图建议 2.35:1，正文配图建议 16:9 或 4:3' : `统一 ${prefs.aspectRatio}`;
  return `请根据以下公众号文章，设计 ${prefs.count} 张可直接交给生图 AI（即梦 / 可灵 / Midjourney / Flux / GPT Image）使用的配图提示词方案。

要求：
1. 画风统一为：${styleLabel}
2. 比例建议：${ratioText}
3. 不要在画面中生成长段文字或标题，留白干净方便后期排版。
4. 每张方案输出：标题、建议插入位置、画面构思、推荐比例、完整中文提示词、完整英文提示词、负面提示词。

文章标题：《${title.trim() || '未命名文章'}》

文章正文：
---
${markdown.slice(0, 8000)}
---`;
}

export const IllustrationModal: React.FC<IllustrationModalProps> = ({
  articleId,
  articleTitle,
  articleMarkdown,
  initialItems,
  config,
  onClose,
  onItemsUpdated,
  onInsertPlaceholder,
  onOpenSettings,
  onNotify,
}) => {
  const [items, setItems] = useState<IllustrationPromptItem[]>(initialItems);
  const [count, setCount] = useState<number>(Math.min(5, Math.max(3, initialItems.length || 4)));
  const [style, setStyle] = useState<string>('editorial_minimal');
  const [customStyle, setCustomStyle] = useState<string>('');
  const [aspectRatio, setAspectRatio] = useState<string>('auto');
  const [language, setLanguage] = useState<IllustrationPreferences['language']>('bilingual');

  const [generating, setGenerating] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const activeChannel = useMemo(() => {
    if (!config) return null;
    return config.channels.find((c) => c.id === config.activeChannelId) ?? config.channels[0] ?? null;
  }, [config]);

  const hasApiKey = Boolean(activeChannel?.hasApiKey);

  useEffect(() => {
    setItems(initialItems);
  }, [initialItems, articleId]);

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, []);

  const scheduleSave = (nextItems: IllustrationPromptItem[]) => {
    setSaveStatus('saving');
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(() => {
      void api
        .saveIllustrations(articleId, nextItems)
        .then(() => {
          setSaveStatus('saved');
          onItemsUpdated(nextItems);
        })
        .catch(() => {
          setSaveStatus('error');
        });
    }, 520);
  };

  const handleCopy = async (key: string, text: string, label: string) => {
    const ok = await copyPlainText(text);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1400);
      onNotify(`已复制${label}`);
    } else {
      onNotify('复制失败，请手动选中复制');
    }
  };

  const handleGenerate = async (mode: 'auto' | 'ai' | 'local') => {
    if (!articleMarkdown.trim()) {
      setErrorMsg('当前文章正文为空，请先写入文案再生成配图推荐。');
      return;
    }
    setErrorMsg(null);
    setGenerating(true);
    try {
      const res = await api.generateIllustrations(articleId, {
        title: articleTitle,
        markdown: articleMarkdown,
        mode,
        preferences: {
          count,
          style,
          customStyle,
          aspectRatio,
          language,
        },
      });
      setItems(res.illustrations);
      onItemsUpdated(res.illustrations);
      setSaveStatus('saved');
      if (res.usedFallback) {
        onNotify(`已生成 ${res.illustrations.length} 条本地兜底配图提示词`);
      } else {
        onNotify(`已通过「${res.channelName}」生成 ${res.illustrations.length} 条插图推荐`);
      }
    } catch (err) {
      setErrorMsg((err as Error).message);
    } finally {
      setGenerating(false);
    }
  };

  const updateItem = (id: string, patch: Partial<IllustrationPromptItem>) => {
    setItems((prev) => {
      const next = prev.map((it) => (it.id === id ? { ...it, ...patch } : it));
      scheduleSave(next);
      return next;
    });
  };

  const deleteItem = (id: string) => {
    setItems((prev) => {
      const next = prev.filter((it) => it.id !== id);
      scheduleSave(next);
      return next;
    });
  };

  const addBlankCard = () => {
    const idx = items.length + 1;
    const blank: IllustrationPromptItem = {
      id: `ill-manual-${Date.now().toString(36)}`,
      title: `自定义配图 ${idx}`,
      placement: idx === 1 ? '首图封面' : `正文第 ${idx} 处配图`,
      purpose: '补充文章画面感与阅读节奏',
      aspectRatio: aspectRatio !== 'auto' ? aspectRatio : idx === 1 ? '2.35:1' : '16:9',
      promptZh: '',
      promptEn: '',
      negativePrompt: 'text, watermark, logo, blurry, low quality',
      source: 'manual',
      createdAt: new Date().toISOString(),
    };
    setItems((prev) => {
      const next = [...prev, blank];
      scheduleSave(next);
      return next;
    });
  };

  const handleCopyAll = () => {
    if (items.length === 0) return;
    const joined = items.map((it, idx) => `### 方案 ${idx + 1}\n${formatCardText(it, language)}`).join('\n\n---\n\n');
    void handleCopy('all', joined, `全部 ${items.length} 条提示词`);
  };

  const sourceTag = (src?: IllustrationPromptItem['source']) => {
    if (src === 'ai') return { text: 'AI', bg: 'var(--klein-soft)', color: 'var(--klein)', border: 'var(--klein)' };
    if (src === 'mcp') return { text: 'MCP', bg: 'var(--ok-soft)', color: '#065F46', border: '#6EE7B7' };
    if (src === 'local') return { text: '本地模板', bg: 'var(--warn-soft)', color: 'var(--warn)', border: '#FCD34D' };
    return { text: '手动', bg: 'var(--surface-muted)', color: 'var(--ink-muted)', border: 'var(--rule)' };
  };

  return (
    <ModalShell width={980} maxHeight="88vh" ariaLabel="智能插图推荐" onClose={onClose}>
      {(requestClose) => (
        <>
          <div className="tw-modal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 15, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <ImagePlus size={16} color="var(--klein)" />
                插图推荐
              </strong>
              <span
                style={{
                  fontSize: 11,
                  fontFamily: 'var(--font-mono)',
                  color: 'var(--ink-muted)',
                  padding: '2px 7px',
                  borderRadius: 999,
                  background: 'var(--paper)',
                  border: '1px solid var(--rule-soft)',
                }}
              >
                {items.length} 组方案
              </span>
              {saveStatus === 'saving' && (
                <span style={{ fontSize: 11, color: 'var(--ink-muted)' }}>保存中…</span>
              )}
              {saveStatus === 'saved' && (
                <span style={{ fontSize: 11, color: 'var(--ok)' }}>已保存到本文草稿</span>
              )}
              {saveStatus === 'error' && (
                <span style={{ fontSize: 11, color: 'var(--gr-berry-ink)' }}>保存失败</span>
              )}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              {items.length > 0 && (
                <button className="tw-btn tw-btn-subtle tw-btn-sm" onClick={handleCopyAll}>
                  {copiedKey === 'all' ? <Check size={12} /> : <Copy size={12} />} 复制整组
                </button>
              )}
              <button
                className="tw-btn tw-btn-subtle tw-btn-icon"
                style={{ height: 28, width: 28 }}
                onClick={requestClose}
                aria-label="关闭插图推荐"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div
            className="tw-modal-body"
            style={{
              display: 'grid',
              gridTemplateColumns: '264px minmax(0, 1fr)',
              gap: 16,
              padding: 16,
              overflow: 'hidden',
              minHeight: 460,
            }}
          >
            {/* 左侧参数栏 */}
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                borderRight: '1px solid var(--rule-soft)',
                paddingRight: 14,
                overflowY: 'auto',
              }}
            >
              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>推荐数量</div>
                <div className="tw-seg" style={{ width: '100%' }}>
                  {[3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`tw-seg-btn ${count === n ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center' }}
                      onClick={() => setCount(n)}
                    >
                      {n} 张
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>画面风格</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  {STYLE_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={`tw-cat-chip ${style === opt.id ? 'active' : ''}`}
                      style={{ height: 25, padding: '0 9px', fontSize: 11 }}
                      onClick={() => setStyle(opt.id)}
                      title={opt.desc}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                {style === 'custom' && (
                  <input
                    className="tw-input"
                    style={{ marginTop: 7, height: 28, fontSize: 11.5 }}
                    placeholder="如：日系木刻版画、低饱和暖黄"
                    value={customStyle}
                    onChange={(e) => setCustomStyle(e.target.value)}
                  />
                )}
              </div>

              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>推荐比例</div>
                <select
                  className="tw-select"
                  style={{ height: 30, fontSize: 12 }}
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value)}
                >
                  {RATIO_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--ink)', marginBottom: 6 }}>提示词展示语言</div>
                <div className="tw-seg" style={{ width: '100%' }}>
                  {(
                    [
                      ['bilingual', '双语'],
                      ['zh', '仅中文'],
                      ['en', '仅英文'],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      className={`tw-seg-btn ${language === k ? 'active' : ''}`}
                      style={{ flex: 1, justifyContent: 'center', fontSize: 11 }}
                      onClick={() => setLanguage(k)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {/* 当前渠道提示 */}
              <div
                style={{
                  padding: '9px 10px',
                  borderRadius: 6,
                  background: hasApiKey ? 'var(--ok-soft)' : 'var(--warn-soft)',
                  border: `1px solid ${hasApiKey ? '#A7F3D0' : '#FDE68A'}`,
                  fontSize: 11.5,
                  lineHeight: 1.55,
                  color: hasApiKey ? '#065F46' : 'var(--warn)',
                }}
              >
                {hasApiKey ? (
                  <>
                    当前渠道：<strong>{activeChannel?.name}</strong>
                    <div style={{ fontSize: 10.5, opacity: 0.85, fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                      {activeChannel?.model}
                    </div>
                  </>
                ) : (
                  <>
                    尚未配置 API Key。点下方可直接生成<strong>本地模板推荐</strong>，也可复制需求去豆包、ChatGPT、Gemini 等网页端生成。
                  </>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 2 }}>
                <button
                  type="button"
                  className="tw-btn tw-btn-primary"
                  style={{ width: '100%', justifyContent: 'center' }}
                  disabled={generating}
                  onClick={() => void handleGenerate(hasApiKey ? 'ai' : 'local')}
                >
                  {generating ? (
                    <>
                      <Loader2 size={13} style={{ animation: 'twSpin 0.9s linear infinite' }} /> 正在构思提示词…
                    </>
                  ) : hasApiKey ? (
                    <>
                      <Sparkles size={13} /> {items.length > 0 ? '重新 AI 生成' : 'AI 生成插图推荐'}
                    </>
                  ) : (
                    <>
                      <Sparkles size={13} /> 生成本地兜底推荐
                    </>
                  )}
                </button>

                {hasApiKey && (
                  <button
                    type="button"
                    className="tw-btn tw-btn-subtle tw-btn-sm"
                    style={{ width: '100%', justifyContent: 'center' }}
                    disabled={generating}
                    onClick={() => void handleGenerate('local')}
                  >
                    <RefreshCw size={11} /> 用本地模板生成（零额度）
                  </button>
                )}

                <button
                  type="button"
                  className="tw-btn tw-btn-subtle tw-btn-sm"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={() => {
                    const brief = buildExternalBrief(articleTitle, articleMarkdown, {
                      count,
                      style,
                      customStyle,
                      aspectRatio,
                      language,
                    });
                    void handleCopy('brief', brief, '给外部 AI 的完整请求词');
                  }}
                >
                  {copiedKey === 'brief' ? <Check size={11} /> : <Copy size={11} />} 复制需求给网页 AI
                </button>

                <button
                  type="button"
                  className="tw-btn tw-btn-subtle tw-btn-sm"
                  style={{ width: '100%', justifyContent: 'center' }}
                  onClick={addBlankCard}
                >
                  <Plus size={11} /> 手动新增空白卡片
                </button>

                {!hasApiKey && (
                  <button
                    type="button"
                    className="tw-btn tw-btn-subtle tw-btn-sm"
                    style={{ width: '100%', justifyContent: 'center', marginTop: 2 }}
                    onClick={() => {
                      requestClose();
                      window.setTimeout(() => onOpenSettings(), 180);
                    }}
                  >
                    <Settings2 size={11} /> 去设置 AI 渠道
                  </button>
                )}
              </div>
            </div>

            {/* 右侧推荐卡片列表 */}
            <div style={{ overflowY: 'auto', paddingRight: 4, display: 'flex', flexDirection: 'column', gap: 12 }}>
              {errorMsg && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 8,
                    padding: '9px 11px',
                    borderRadius: 6,
                    background: 'var(--gr-berry-soft)',
                    border: '1px solid #FDA4AF',
                    color: 'var(--gr-berry-ink)',
                    fontSize: 12,
                    lineHeight: 1.55,
                  }}
                >
                  <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                  <div style={{ flex: 1 }}>
                    <div>{errorMsg}</div>
                    <button
                      type="button"
                      className="tw-btn tw-btn-subtle tw-btn-sm"
                      style={{ marginTop: 6, height: 22, fontSize: 11 }}
                      onClick={() => void handleGenerate('local')}
                    >
                      改用本地模板先出一版
                    </button>
                  </div>
                </div>
              )}

              {items.length === 0 ? (
                <div
                  style={{
                    flex: 1,
                    minHeight: 300,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    padding: '32px 24px',
                    border: '1px dashed var(--rule)',
                    borderRadius: 8,
                    background: 'var(--paper)',
                    color: 'var(--ink-muted)',
                  }}
                >
                  <ImagePlus size={28} strokeWidth={1.6} style={{ opacity: 0.45, marginBottom: 10 }} />
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--ink-soft)', marginBottom: 6 }}>
                    还没有为这篇文章生成配图提示词
                  </div>
                  <p style={{ margin: 0, fontSize: 12, lineHeight: 1.7, maxWidth: 380 }}>
                    在左侧选好数量（3–5 张）和画风后点生成，结果会自动保存到本文草稿，方便你随时复制去即梦、可灵、Midjourney 或 Flux 出图。
                  </p>
                </div>
              ) : (
                items.map((item, idx) => {
                  const badge = sourceTag(item.source);
                  const cleanPlaceholderTitle = item.title.replace(/[【】]/g, '').slice(0, 32) || `配图${idx + 1}`;
                  return (
                    <div
                      key={item.id}
                      style={{
                        border: '1px solid var(--rule)',
                        borderRadius: 8,
                        padding: 12,
                        background: 'var(--sheet)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      {/* 卡片顶栏 */}
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontFamily: 'var(--font-mono)',
                            fontSize: 11,
                            fontWeight: 700,
                            padding: '2px 6px',
                            borderRadius: 4,
                            background: 'var(--ink)',
                            color: '#FFFFFF',
                          }}
                        >
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <input
                          className="tw-input"
                          style={{ flex: 1, minWidth: 140, height: 27, fontWeight: 700, fontSize: 12.5, padding: '2px 8px' }}
                          value={item.title}
                          onChange={(e) => updateItem(item.id, { title: e.target.value })}
                          aria-label="配图标题"
                        />
                        <span
                          style={{
                            fontSize: 10.5,
                            fontFamily: 'var(--font-mono)',
                            padding: '2px 6px',
                            borderRadius: 4,
                            background: 'var(--paper)',
                            border: '1px solid var(--rule-soft)',
                            color: 'var(--ink-soft)',
                          }}
                        >
                          {item.aspectRatio}
                        </span>
                        <span
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            padding: '1px 6px',
                            borderRadius: 999,
                            background: badge.bg,
                            color: badge.color,
                            border: `1px solid ${badge.border}`,
                          }}
                        >
                          {badge.text}
                        </span>
                      </div>

                      {/* 插入位置 & 画面构思 */}
                      <div style={{ display: 'grid', gridTemplateColumns: '190px 1fr', gap: 6 }}>
                        <input
                          className="tw-input"
                          style={{ height: 25, fontSize: 11, padding: '1px 7px' }}
                          placeholder="建议位置"
                          value={item.placement}
                          onChange={(e) => updateItem(item.id, { placement: e.target.value })}
                        />
                        <input
                          className="tw-input"
                          style={{ height: 25, fontSize: 11, padding: '1px 7px' }}
                          placeholder="画面构思说明"
                          value={item.purpose}
                          onChange={(e) => updateItem(item.id, { purpose: e.target.value })}
                        />
                      </div>

                      {/* 中文提示词 */}
                      {language !== 'en' && (
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-soft)' }}>
                              中文提示词（即梦 / 可灵 / 豆包 / 通义万相）
                            </span>
                            <button
                              type="button"
                              className="tw-btn tw-btn-subtle tw-btn-sm"
                              style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
                              onClick={() => void handleCopy(`${item.id}-zh`, item.promptZh, '中文提示词')}
                            >
                              {copiedKey === `${item.id}-zh` ? <Check size={10} /> : <Copy size={10} />} 复制中文
                            </button>
                          </div>
                          <textarea
                            className="tw-textarea"
                            style={{ minHeight: 68, fontSize: 12, lineHeight: 1.6, padding: '7px 9px' }}
                            value={item.promptZh}
                            onChange={(e) => updateItem(item.id, { promptZh: e.target.value })}
                            placeholder="填入中文生图提示词"
                          />
                        </div>
                      )}

                      {/* 英文提示词 */}
                      {language !== 'zh' && (
                        <div>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--ink-soft)' }}>
                              英文提示词（Midjourney / Flux / GPT Image）
                            </span>
                            <button
                              type="button"
                              className="tw-btn tw-btn-subtle tw-btn-sm"
                              style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
                              onClick={() => void handleCopy(`${item.id}-en`, item.promptEn, '英文提示词')}
                            >
                              {copiedKey === `${item.id}-en` ? <Check size={10} /> : <Copy size={10} />} 复制英文
                            </button>
                          </div>
                          <textarea
                            className="tw-textarea"
                            style={{
                              minHeight: 68,
                              fontSize: 11.5,
                              lineHeight: 1.55,
                              padding: '7px 9px',
                              fontFamily: 'var(--font-mono)',
                            }}
                            value={item.promptEn}
                            onChange={(e) => updateItem(item.id, { promptEn: e.target.value })}
                            placeholder="English prompt for Midjourney / Flux..."
                          />
                        </div>
                      )}

                      {/* 负面提示词 */}
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 3 }}>
                          <span style={{ fontSize: 10.5, fontWeight: 600, color: 'var(--ink-muted)' }}>负面提示词（Negative）</span>
                          {item.negativePrompt && (
                            <button
                              type="button"
                              className="tw-btn tw-btn-subtle tw-btn-sm"
                              style={{ height: 20, padding: '0 6px', fontSize: 10, border: 0 }}
                              onClick={() => void handleCopy(`${item.id}-neg`, item.negativePrompt, '负面提示词')}
                            >
                              {copiedKey === `${item.id}-neg` ? <Check size={10} /> : <Copy size={10} />} 复制
                            </button>
                          )}
                        </div>
                        <input
                          className="tw-input"
                          style={{ height: 25, fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--ink-muted)' }}
                          value={item.negativePrompt}
                          onChange={(e) => updateItem(item.id, { negativePrompt: e.target.value })}
                          placeholder="text, watermark, blurry..."
                        />
                      </div>

                      {/* 卡片底栏动作 */}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 4, borderTop: '1px solid var(--rule-soft)' }}>
                        <div style={{ display: 'flex', gap: 6 }}>
                          <button
                            type="button"
                            className="tw-btn tw-btn-subtle tw-btn-sm"
                            style={{ height: 24, fontSize: 11 }}
                            onClick={() => {
                              onInsertPlaceholder(`\n\n【配图：${cleanPlaceholderTitle}（${item.aspectRatio}）】\n\n`);
                              onNotify(`已向正文光标处插入「${cleanPlaceholderTitle}」配图占位`);
                            }}
                            title="在正文光标处插入合规待补配图占位符"
                          >
                            <ImagePlus size={11} /> 插入配图占位
                          </button>
                          <button
                            type="button"
                            className="tw-btn tw-btn-subtle tw-btn-sm"
                            style={{ height: 24, fontSize: 11 }}
                            onClick={() => void handleCopy(`${item.id}-full`, formatCardText(item, language), '整张卡片')}
                          >
                            {copiedKey === `${item.id}-full` ? <Check size={11} /> : <Copy size={11} />} 复制卡片
                          </button>
                        </div>
                        <button
                          type="button"
                          className="tw-btn tw-btn-subtle tw-btn-sm"
                          style={{ height: 24, width: 24, padding: 0, border: 0 }}
                          onClick={() => deleteItem(item.id)}
                          title="删除此推荐"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          <div className="tw-modal-footer" style={{ alignItems: 'center' }}>
            <span style={{ fontSize: 11.5, color: 'var(--ink-muted)', marginRight: 'auto' }}>
              改动自动保存到本文 <code>illustrations.json</code>；也可直接通过 MCP 推送配图提示词。
            </span>
            <button className="tw-btn tw-btn-primary" onClick={requestClose}>
              完成
            </button>
          </div>
        </>
      )}
    </ModalShell>
  );
};
