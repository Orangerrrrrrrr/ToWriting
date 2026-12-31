import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Copy, Eye, EyeOff, Loader2, Play, Plus, Trash2, X, Zap } from 'lucide-react';
import type { DiagnosticPreset, PublicAppConfig } from '@towriting/core';
import { api } from '../lib/api';
import { copyPlainText } from '../lib/clipboard';
import { ModalShell } from './ModalShell';

interface SettingsModalProps {
  config: PublicAppConfig;
  mcpEntry: string;
  onClose: () => void;
  onSaved: (nextConfig: PublicAppConfig) => void;
  onNotify: (msg: string) => void;
  onReplaySplash?: () => void;
}

interface EditableChannel {
  id: string;
  name: string;
  provider: 'openai_compatible' | 'gemini' | 'anthropic';
  baseUrl: string;
  apiKey: string;
  hasApiKey: boolean;
  apiKeyMasked: string;
  model: string;
  temperature?: number;
}

interface ChannelPreset {
  id: string;
  label: string;
  name: string;
  provider: 'openai_compatible' | 'gemini' | 'anthropic';
  baseUrl: string;
  model: string;
}

const DOMESTIC_PRESETS: ChannelPreset[] = [
  { id: 'deepseek', label: 'DeepSeek', name: 'DeepSeek 官方', provider: 'openai_compatible', baseUrl: 'https://api.deepseek.com', model: 'deepseek-chat' },
  { id: 'siliconflow', label: '硅基流动', name: '硅基流动 SiliconFlow', provider: 'openai_compatible', baseUrl: 'https://api.siliconflow.cn/v1', model: 'deepseek-ai/DeepSeek-V3' },
  { id: 'dashscope', label: '通义千问', name: '阿里云百炼 · 通义千问', provider: 'openai_compatible', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  { id: 'zhipu', label: '智谱 GLM', name: '智谱开放平台 GLM', provider: 'openai_compatible', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', model: 'glm-4-flash' },
  { id: 'moonshot', label: 'Kimi', name: '月之暗面 Kimi', provider: 'openai_compatible', baseUrl: 'https://api.moonshot.cn/v1', model: 'moonshot-v1-8k' },
  { id: 'ark', label: '豆包', name: '火山方舟 · 豆包', provider: 'openai_compatible', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', model: 'doubao-1-5-pro-32k-250115' },
  { id: 'minimax', label: 'MiniMax', name: 'MiniMax 开放平台', provider: 'openai_compatible', baseUrl: 'https://api.minimax.chat/v1', model: 'MiniMax-Text-01' },
];

const OVERSEAS_PRESETS: ChannelPreset[] = [
  { id: 'openai', label: 'OpenAI', name: 'OpenAI 官方', provider: 'openai_compatible', baseUrl: 'https://api.openai.com/v1', model: 'gpt-4o-mini' },
  { id: 'gemini', label: 'Gemini', name: 'Google Gemini 原生', provider: 'gemini', baseUrl: 'https://generativelanguage.googleapis.com/v1beta', model: 'gemini-2.5-flash' },
  { id: 'anthropic', label: 'Claude', name: 'Anthropic Claude 原生', provider: 'anthropic', baseUrl: 'https://api.anthropic.com', model: 'claude-sonnet-4-20250514' },
  { id: 'openrouter', label: 'OpenRouter', name: 'OpenRouter 聚合', provider: 'openai_compatible', baseUrl: 'https://openrouter.ai/api/v1', model: 'openai/gpt-4o-mini' },
];

type ChannelTestFeedback =
  | { state: 'testing' }
  | { state: 'ok'; message: string }
  | { state: 'error'; message: string };

export const SettingsModal: React.FC<SettingsModalProps> = ({
  config,
  mcpEntry,
  onClose,
  onSaved,
  onNotify,
  onReplaySplash,
}) => {
  const [tab, setTab] = useState<'channels' | 'presets' | 'mcp' | 'author' | 'guide' | 'about'>('channels');
  const [activeChannelId, setActiveChannelId] = useState(config.activeChannelId);
  const [activePresetId, setActivePresetId] = useState(config.activePresetId);
  const [defaultAuthor, setDefaultAuthor] = useState(config.defaultAuthor);
  const [defaultAuthorBio, setDefaultAuthorBio] = useState(config.defaultAuthorBio);
  const [channels, setChannels] = useState<EditableChannel[]>(
    config.channels.map((c) => ({ ...c, apiKey: '' }))
  );
  const [presets, setPresets] = useState<DiagnosticPreset[]>(config.presets);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showKeyMap, setShowKeyMap] = useState<Record<string, boolean>>({});
  const [testMap, setTestMap] = useState<Record<string, ChannelTestFeedback>>({});

  const selectedPreset = presets.find((p) => p.id === activePresetId) ?? presets[0];

  const mcpSnippet = JSON.stringify(
    {
      mcpServers: {
        towriting: {
          command: 'node',
          args: [mcpEntry],
        },
      },
    },
    null,
    2
  );

  const updateChannel = (id: string, patch: Partial<EditableChannel>) => {
    setSaveError(null);
    setChannels((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
    if ('baseUrl' in patch || 'apiKey' in patch || 'model' in patch || 'provider' in patch) {
      setTestMap((prev) => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
    }
  };

  const applyChannelPreset = (channelId: string, preset: ChannelPreset) => {
    updateChannel(channelId, {
      name: preset.name,
      provider: preset.provider,
      baseUrl: preset.baseUrl,
      model: preset.model,
    });
    setActiveChannelId(channelId);
    onNotify(`已填入 ${preset.label} 接口模板，粘贴 API Key 后可点「测试连接」并保存`);
  };

  const handleTestChannel = async (ch: EditableChannel) => {
    const trimmedKey = ch.apiKey.trim();
    if (!trimmedKey && !ch.hasApiKey) {
      setTestMap((prev) => ({
        ...prev,
        [ch.id]: { state: 'error', message: '请先粘贴 API Key，再点击「测试连接」' },
      }));
      return;
    }
    const trimmedUrl = ch.baseUrl.trim();
    if (!/^https?:\/\//i.test(trimmedUrl)) {
      setTestMap((prev) => ({
        ...prev,
        [ch.id]: { state: 'error', message: 'Base URL 必须以 http:// 或 https:// 开头' },
      }));
      return;
    }

    setTestMap((prev) => ({ ...prev, [ch.id]: { state: 'testing' } }));
    try {
      const res = await api.testChannel({
        id: ch.id,
        name: ch.name.trim(),
        provider: ch.provider,
        baseUrl: trimmedUrl,
        apiKey: trimmedKey,
        model: ch.model.trim(),
        temperature: ch.temperature,
      });
      setTestMap((prev) => ({
        ...prev,
        [ch.id]: {
          state: 'ok',
          message: `连接成功（${res.result.latencyMs} ms）· 模型 ${res.result.model} 已响应，记得点右下角「保存设置」`,
        },
      }));
    } catch (err) {
      setTestMap((prev) => ({
        ...prev,
        [ch.id]: { state: 'error', message: (err as Error).message },
      }));
    }
  };

  const addChannel = () => {
    const id = `ch-${Date.now().toString(36)}`;
    setChannels((prev) => [
      ...prev,
      {
        id,
        name: '自定义中转渠道',
        provider: 'openai_compatible',
        baseUrl: 'https://api.openai.com/v1',
        apiKey: '',
        hasApiKey: false,
        apiKeyMasked: '',
        model: 'gpt-4o-mini',
        temperature: 0.3,
      },
    ]);
    setActiveChannelId(id);
  };

  const updatePreset = (id: string, patch: Partial<DiagnosticPreset>) => {
    setPresets((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const addPreset = () => {
    const id = `preset-${Date.now().toString(36)}`;
    setPresets((prev) => [
      ...prev,
      {
        id,
        name: '新诊断规则预设',
        description: '自定义你的精彩句、冲突句、语病与关键词判定标准。',
        highlightRule: selectedPreset.highlightRule,
        conflictRule: selectedPreset.conflictRule,
        grammarRule: selectedPreset.grammarRule,
        keywordRule: selectedPreset.keywordRule,
      },
    ]);
    setActivePresetId(id);
  };

  const handleSave = async (requestClose: () => void) => {
    setSaveError(null);
    for (const ch of channels) {
      const trimmedUrl = ch.baseUrl.trim();
      if (!trimmedUrl || !/^https?:\/\//i.test(trimmedUrl)) {
        setTab('channels');
        setSaveError(`渠道「${ch.name || '未命名'}」的 Base URL 必须以 http:// 或 https:// 开头`);
        return;
      }
      if (!ch.model.trim()) {
        setTab('channels');
        setSaveError(`渠道「${ch.name || '未命名'}」的模型名不能为空`);
        return;
      }
    }

    setSaving(true);
    try {
      const res = await api.saveConfig({
        activeChannelId,
        activePresetId,
        defaultAuthor,
        defaultAuthorBio,
        channels: channels.map((c) => ({
          id: c.id,
          name: c.name.trim(),
          provider: c.provider,
          baseUrl: c.baseUrl.trim().replace(/\/+$/, ''),
          apiKey: c.apiKey.trim(),
          model: c.model.trim(),
          temperature: c.temperature,
        })),
        presets,
      });
      onSaved(res.config);
      onNotify('设置已保存到本地 data/config.local.json');
      requestClose();
    } catch (err) {
      const msg = '保存失败：' + (err as Error).message;
      setSaveError(msg);
      onNotify(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalShell width={760} ariaLabel="ToWriting 设置" onClose={onClose}>
      {(requestClose) => (
        <>
          <div className="tw-modal-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <strong style={{ fontSize: 15 }}>ToWriting 设置</strong>
              <div className="tw-seg">
                <button className={`tw-seg-btn ${tab === 'channels' ? 'active' : ''}`} onClick={() => setTab('channels')}>
                  AI 渠道
                </button>
                <button className={`tw-seg-btn ${tab === 'presets' ? 'active' : ''}`} onClick={() => setTab('presets')}>
                  诊断规则
                </button>
                <button className={`tw-seg-btn ${tab === 'mcp' ? 'active' : ''}`} onClick={() => setTab('mcp')}>
                  MCP 联动
                </button>
                <button className={`tw-seg-btn ${tab === 'author' ? 'active' : ''}`} onClick={() => setTab('author')}>
                  默认署名
                </button>
                <button className={`tw-seg-btn ${tab === 'guide' ? 'active' : ''}`} onClick={() => setTab('guide')}>
                  使用说明
                </button>
                <button className={`tw-seg-btn ${tab === 'about' ? 'active' : ''}`} onClick={() => setTab('about')}>
                  关于
                </button>
              </div>
            </div>
            <button
              className="tw-btn tw-btn-subtle tw-btn-icon"
              style={{ height: 28, width: 28 }}
              onClick={requestClose}
              aria-label="关闭设置"
            >
              <X size={14} />
            </button>
          </div>

          <div className="tw-modal-body">
            <div key={tab} className="tw-panel-enter">
          {tab === 'channels' && (
            <div>
              <p style={{ fontSize: 12, color: 'var(--ink-muted)', marginTop: 0, lineHeight: 1.6 }}>
                所有 API Key 仅保存在本机 <code>data/config.local.json</code>（已加入 <code>.gitignore</code>）。国内网络推荐优先使用下方国内直连预设（Node 后台默认不走系统代理）。
              </p>
              {saveError && (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: 6,
                    padding: '8px 10px',
                    marginBottom: 10,
                    borderRadius: 6,
                    background: 'var(--gr-berry-soft)',
                    border: '1px solid #FDA4AF',
                    color: 'var(--gr-berry-ink)',
                    fontSize: 12,
                    lineHeight: 1.5,
                  }}
                >
                  <AlertCircle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>{saveError}</span>
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {channels.map((ch) => {
                  const isActive = ch.id === activeChannelId;
                  const showKey = Boolean(showKeyMap[ch.id]);
                  const hasDraftKey = ch.apiKey.trim().length > 0;
                  const feedback = testMap[ch.id];
                  return (
                    <div
                      key={ch.id}
                      style={{
                        border: `1px solid ${isActive ? 'var(--klein)' : 'var(--rule)'}`,
                        borderRadius: 6,
                        padding: 12,
                        background: isActive ? 'var(--klein-soft)' : 'var(--paper)',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 700, cursor: 'pointer' }}>
                          <input
                            type="radio"
                            name="activeChannel"
                            checked={isActive}
                            onChange={() => setActiveChannelId(ch.id)}
                          />
                          设为当前分析渠道
                        </label>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                          {hasDraftKey ? (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: 999,
                                background: 'var(--warn-soft)',
                                border: '1px solid #FDE68A',
                                color: 'var(--warn)',
                              }}
                            >
                              新密钥待保存
                            </span>
                          ) : ch.hasApiKey ? (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: 999,
                                background: 'var(--ok-soft)',
                                border: '1px solid #A7F3D0',
                                color: 'var(--ok)',
                                fontFamily: 'var(--font-mono)',
                              }}
                            >
                              已保存 · {ch.apiKeyMasked}
                            </span>
                          ) : (
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: 999,
                                background: 'var(--surface-muted)',
                                border: '1px solid var(--rule)',
                                color: 'var(--ink-muted)',
                              }}
                            >
                              未配置密钥
                            </span>
                          )}
                          {channels.length > 1 && (
                            <button
                              className="tw-btn tw-btn-subtle tw-btn-sm"
                              title="删除渠道"
                              onClick={() => setChannels((prev) => prev.filter((c) => c.id !== ch.id))}
                            >
                              <Trash2 size={11} />
                            </button>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginBottom: 6 }}>
                        <span style={{ fontSize: 11, color: 'var(--ink-muted)', marginRight: 2 }}>国内直连：</span>
                        {DOMESTIC_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            className="tw-btn tw-btn-subtle tw-btn-sm"
                            style={{ height: 22, padding: '0 7px', fontSize: 11 }}
                            onClick={() => applyChannelPreset(ch.id, preset)}
                            title={`填入 ${preset.baseUrl}（模型：${preset.model}）`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap', marginBottom: 8 }}>
                        <span style={{ fontSize: 11, color: 'var(--ink-muted)', marginRight: 2 }}>海外常用：</span>
                        {OVERSEAS_PRESETS.map((preset) => (
                          <button
                            key={preset.id}
                            type="button"
                            className="tw-btn tw-btn-subtle tw-btn-sm"
                            style={{ height: 22, padding: '0 7px', fontSize: 11 }}
                            onClick={() => applyChannelPreset(ch.id, preset)}
                            title={`填入 ${preset.baseUrl}（模型：${preset.model}）`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 168px', gap: 8, marginBottom: 8 }}>
                        <input
                          className="tw-input"
                          placeholder="渠道名称"
                          value={ch.name}
                          onChange={(e) => updateChannel(ch.id, { name: e.target.value })}
                        />
                        <select
                          className="tw-select"
                          value={ch.provider}
                          onChange={(e) =>
                            updateChannel(ch.id, {
                              provider: e.target.value as 'openai_compatible' | 'gemini' | 'anthropic',
                            })
                          }
                        >
                          <option value="openai_compatible">OpenAI 兼容</option>
                          <option value="gemini">Gemini 原生</option>
                          <option value="anthropic">Claude 原生</option>
                        </select>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 180px', gap: 8, marginBottom: 8 }}>
                        <input
                          className="tw-input"
                          placeholder="Base URL，如 https://api.deepseek.com"
                          value={ch.baseUrl}
                          onChange={(e) => updateChannel(ch.id, { baseUrl: e.target.value })}
                        />
                        <input
                          className="tw-input"
                          placeholder="模型名，如 deepseek-chat"
                          value={ch.model}
                          onChange={(e) => updateChannel(ch.id, { model: e.target.value })}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                        <input
                          className="tw-input"
                          style={{ flex: 1, fontFamily: showKey ? 'var(--font-mono)' : undefined }}
                          type={showKey ? 'text' : 'password'}
                          autoComplete="off"
                          spellCheck={false}
                          placeholder={ch.hasApiKey ? `已保存（${ch.apiKeyMasked}），留空则保留原密钥` : '粘贴 API Key（如 sk-...）'}
                          value={ch.apiKey}
                          onChange={(e) => updateChannel(ch.id, { apiKey: e.target.value })}
                        />
                        <button
                          type="button"
                          className="tw-btn tw-btn-subtle tw-btn-icon"
                          style={{ height: 34, width: 34, flexShrink: 0 }}
                          onClick={() => setShowKeyMap((prev) => ({ ...prev, [ch.id]: !prev[ch.id] }))}
                          title={showKey ? '隐藏 API Key' : '显示 API Key'}
                          aria-label={showKey ? '隐藏 API Key' : '显示 API Key'}
                        >
                          {showKey ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                        <button
                          type="button"
                          className="tw-btn tw-btn-subtle tw-btn-sm"
                          style={{ height: 34, flexShrink: 0, whiteSpace: 'nowrap' }}
                          disabled={feedback?.state === 'testing'}
                          onClick={() => void handleTestChannel(ch)}
                        >
                          {feedback?.state === 'testing' ? (
                            <>
                              <Loader2 size={12} style={{ animation: 'twSpin 0.9s linear infinite' }} /> 测试中…
                            </>
                          ) : (
                            <>
                              <Zap size={12} /> 测试连接
                            </>
                          )}
                        </button>
                      </div>
                      {feedback && feedback.state !== 'testing' && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'flex-start',
                            gap: 6,
                            marginTop: 8,
                            padding: '7px 9px',
                            borderRadius: 5,
                            fontSize: 11.5,
                            lineHeight: 1.5,
                            background: feedback.state === 'ok' ? 'var(--ok-soft)' : 'var(--gr-berry-soft)',
                            border: `1px solid ${feedback.state === 'ok' ? '#A7F3D0' : '#FDA4AF'}`,
                            color: feedback.state === 'ok' ? '#065F46' : 'var(--gr-berry-ink)',
                          }}
                        >
                          {feedback.state === 'ok' ? (
                            <CheckCircle2 size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                          ) : (
                            <AlertCircle size={13} style={{ flexShrink: 0, marginTop: 2 }} />
                          )}
                          <span style={{ wordBreak: 'break-word' }}>{feedback.message}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <button className="tw-btn tw-btn-subtle tw-btn-sm" style={{ marginTop: 10 }} onClick={addChannel}>
                <Plus size={12} /> 新增渠道
              </button>
            </div>
          )}

          {tab === 'presets' && selectedPreset && (
            <div>
              <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
                <select
                  className="tw-select"
                  value={activePresetId}
                  onChange={(e) => setActivePresetId(e.target.value)}
                >
                  {presets.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <button className="tw-btn tw-btn-subtle" onClick={addPreset}>
                  <Plus size={13} /> 新建预设
                </button>
              </div>
              <div className="tw-field">
                <label>预设名称</label>
                <input
                  className="tw-input"
                  value={selectedPreset.name}
                  onChange={(e) => updatePreset(selectedPreset.id, { name: e.target.value })}
                />
              </div>
              <div className="tw-field">
                <label>精彩句（highlight）判定标准</label>
                <textarea
                  className="tw-textarea"
                  value={selectedPreset.highlightRule}
                  onChange={(e) => updatePreset(selectedPreset.id, { highlightRule: e.target.value })}
                />
              </div>
              <div className="tw-field">
                <label>冲突句（conflict）判定标准</label>
                <textarea
                  className="tw-textarea"
                  value={selectedPreset.conflictRule}
                  onChange={(e) => updatePreset(selectedPreset.id, { conflictRule: e.target.value })}
                />
              </div>
              <div className="tw-field">
                <label>语病（grammar）排查标准</label>
                <textarea
                  className="tw-textarea"
                  value={selectedPreset.grammarRule}
                  onChange={(e) => updatePreset(selectedPreset.id, { grammarRule: e.target.value })}
                />
              </div>
              <div className="tw-field">
                <label>关键词（keyword）提取标准</label>
                <textarea
                  className="tw-textarea"
                  value={selectedPreset.keywordRule}
                  onChange={(e) => updatePreset(selectedPreset.id, { keywordRule: e.target.value })}
                />
              </div>
            </div>
          )}

          {tab === 'mcp' && (
            <div>
              <p style={{ fontSize: 12.5, color: 'var(--ink-soft)', lineHeight: 1.7, marginTop: 0 }}>
                无需额外购买 API Key——把下面配置加入 <strong>Antigravity / Codex / WorkBuddy</strong> 的 MCP 配置文件后，AI 助手即可直接读取草稿、推送精彩句/冲突句/语病并触发界面实时热刷新。
              </p>
              <div style={{ padding: '8px 10px', borderRadius: 6, background: 'var(--ok-soft)', border: '1px solid #A7F3D0', fontSize: 12, color: '#065F46', marginBottom: 12, lineHeight: 1.6 }}>
                <strong>双模式运行已内置：</strong>工作台开启时自动读取 <code>data/.runtime.json</code> 走 HTTP + SSE 实时刷新；工作台未开启时自动直连共享存储落盘，不报连接拒绝。
              </div>
              <pre
                style={{
                  background: '#18181B',
                  color: '#F4F4F5',
                  padding: 14,
                  borderRadius: 6,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 12,
                  lineHeight: 1.6,
                  overflowX: 'auto',
                  margin: '0 0 10px',
                }}
              >
                {mcpSnippet}
              </pre>
              <button
                className="tw-btn tw-btn-primary tw-btn-sm"
                onClick={async () => {
                  const ok = await copyPlainText(mcpSnippet);
                  onNotify(ok ? '已复制 MCP 配置 JSON' : '复制失败，请手动选中复制');
                }}
              >
                <Copy size={12} /> 一键复制 MCP 配置 JSON
              </button>
              <div style={{ marginTop: 14, fontSize: 12, color: 'var(--ink-muted)', lineHeight: 1.7 }}>
                <strong>已暴露工具（7 个）：</strong>
                <code>towriting_list_articles</code>、<code>towriting_get_article</code>、<code>towriting_upsert_article</code>、<code>towriting_apply_annotations</code>、<code>towriting_render_wechat_html</code>、<code>towriting_list_materials</code>、<code>towriting_save_illustrations</code>
              </div>
              <p style={{ marginTop: 10, fontSize: 11.5, color: 'var(--ink-muted)', lineHeight: 1.6 }}>
                任何支持标准 MCP stdio 协议的客户端（无论接的是国内还是海外模型，如 Antigravity、Claude Desktop、Cursor、Codex、WorkBuddy、Cherry Studio 等）都可以直接挂载使用。
              </p>
            </div>
          )}

              {tab === 'author' && (
                <div>
                  <div className="tw-field">
                    <label>默认作者署名（用于文末签名卡）</label>
                    <input
                      className="tw-input"
                      value={defaultAuthor}
                      onChange={(e) => setDefaultAuthor(e.target.value)}
                    />
                  </div>
                  <div className="tw-field">
                    <label>默认一句话简介</label>
                    <textarea
                      className="tw-textarea"
                      value={defaultAuthorBio}
                      onChange={(e) => setDefaultAuthorBio(e.target.value)}
                    />
                  </div>
                </div>
              )}

              {tab === 'guide' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div className="tw-about-card">
                    <h4 className="tw-about-card-title">从写稿到发出</h4>
                    <p className="tw-about-card-body">
                      在左栏「草稿」新建或导入 <code>.md</code>、<code>.txt</code>、<code>.docx</code> 文稿，正文直接粘贴到中间编辑器。写完后点顶栏「智能成稿」，系统会标出精彩句、冲突句、语病和关键词，你逐条决定留不留、改不改。右侧预览满意后，点「复制到公众号 / 135」，回到编辑器按 <code>Ctrl+V</code> 即可。
                    </p>
                  </div>

                  <div className="tw-about-card">
                    <h4 className="tw-about-card-title">AI 渠道与插图推荐</h4>
                    <p className="tw-about-card-body">
                      打开「AI 渠道」选一个模板（国内推荐 DeepSeek、硅基流动、通义千问、智谱、Kimi、豆包、MiniMax；海外支持 OpenAI、Gemini、Claude 和 OpenRouter），填好 API Key 后点「测试连接」，通了再点右下角保存。需要配图时切到左栏「排版」，点「插图推荐」即可根据正文生成 3 到 5 条中英双语生图提示词，直接复制给即梦、可灵、Midjourney 或 Flux 出图。还没配 Key 也能先用本地模板出一版，或者把整理好的需求复制给网页版 AI。
                    </p>
                  </div>

                  <div className="tw-about-card">
                    <h4 className="tw-about-card-title">不想配 Key？用 MCP 联动</h4>
                    <p className="tw-about-card-body">
                      把「MCP 联动」里的 JSON 复制到 Antigravity、Claude Desktop、Cursor、Codex、WorkBuddy 或 Cherry Studio 的配置文件。之后你直接让助手读稿、推送标注或写入插图提示词。工作台开着时界面会自动刷新，没开时改动也会存进本机 <code>data/</code> 目录。
                    </p>
                  </div>

                  <div className="tw-about-card">
                    <h4 className="tw-about-card-title">排版微调与图片说明</h4>
                    <p className="tw-about-card-body">
                      左栏「排版」里的修改默认只预览，点「仅应用本文」不会影响其他稿件；调出顺手的组合可以「沉淀为新主题」。导语卡片需要正文前 3 行有 <code>&gt; 引用</code>，自动目录需要至少 2 个 <code>## 二级标题</code>。文章里有本地图片时，微信后台无法直接抓取本机路径，复制后会附带配图槽位清单，按提示补传到公众号后台就行。
                    </p>
                  </div>

                  <div className="tw-about-card">
                    <h4 className="tw-about-card-title">连不上或报错时怎么查</h4>
                    <p className="tw-about-card-body">
                      海外接口超时，多半是因为后台 Node 服务默认不走系统代理，换国内直连或中转地址最快。提示 401 检查 Key 有没有多粘空格或欠费，提示 404 检查模型名和 Base URL 末尾是否需要 <code>/v1</code>。合规徽章报提醒时，点开徽章用「一键修复中文标点」即可清掉常见标点问题。
                    </p>
                  </div>
                </div>
              )}

              {tab === 'about' && (
                <div>
                  <div className="tw-about-hero">
                    <img src="/favicon.png" alt="ToWriting" className="tw-about-logo" />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <span className="tw-about-word">ToWriting</span>
                        <span className="tw-about-ver">v1.1.0</span>
                      </div>
                      <p style={{ margin: '5px 0 0', fontSize: 12.5, color: 'var(--ink-muted)', lineHeight: 1.5 }}>
                        公众号写作、语义诊断与确定性合规排版本地工坊
                      </p>
                    </div>
                  </div>

                  <div className="tw-about-card">
                    <h4 className="tw-about-card-title">制作人声明</h4>
                    <p className="tw-about-card-body">
                      本软件由 <strong>W1cheng</strong> 独立设计与开发（Design &amp; Developed by{' '}
                      <code style={{ fontFamily: 'var(--font-mono)', fontSize: 12 }}>W1cheng</code>）。
                      所有原创 JSON 主题、品牌图标与启动动画、透明矢量装饰素材及编辑器交互体系均围绕「克制、确定、可直接直贴公众号」的创作体验打磨。
                    </p>
                    <p className="tw-about-card-body" style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                      <span>问题反馈与建议：</span>
                      <a
                        href="https://github.com/Orangerrrrrrrr/ToWriting/issues"
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          fontFamily: 'var(--font-mono)',
                          fontSize: 12,
                          color: 'var(--klein)',
                          textDecoration: 'none',
                          borderBottom: '1px solid rgba(45, 110, 86, 0.35)',
                        }}
                      >
                        GitHub Issues
                      </a>
                      <button
                        type="button"
                        className="tw-btn tw-btn-subtle tw-btn-sm"
                        style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
                        onClick={async () => {
                          const ok = await copyPlainText('https://github.com/Orangerrrrrrrr/ToWriting/issues');
                          onNotify(ok ? '已复制 GitHub Issues 链接' : '复制失败，请手动选中复制');
                        }}
                      >
                        <Copy size={10} /> 复制链接
                      </button>
                    </p>
                  </div>

                  <div className="tw-about-card">
                    <h4 className="tw-about-card-title">本地优先与隐私说明</h4>
                    <p className="tw-about-card-body">
                      所有文稿、标注、主题配置、上传图片素材与 API Key 均仅保存在你的本机 <code>data/</code> 目录内（配置密钥默认不入库）。仅在你主动点击「智能分析」时，才会向你本人配置的 AI 渠道发送当前正文内容。
                    </p>
                  </div>

                  <div className="tw-about-card">
                    <h4 className="tw-about-card-title">开源组件与字体素材致谢</h4>
                    <p className="tw-about-card-body">
                      ToWriting 以 <code style={{ fontFamily: 'var(--font-mono)', fontSize: 11.5 }}>MIT License</code> 开源发布。感谢以下开源项目、图标库与字体作者的支持（完整授权明细见仓库根目录 <code>THIRD_PARTY_NOTICES.md</code>）：
                    </p>
                    <div className="tw-about-credits">
                      <span className="tw-about-chip">CodeMirror 6 · MIT</span>
                      <span className="tw-about-chip">Lucide Icons · ISC</span>
                      <span className="tw-about-chip">FluentUI Emoji · MIT</span>
                      <span className="tw-about-chip">React 19 · MIT</span>
                      <span className="tw-about-chip">Space Grotesk</span>
                      <span className="tw-about-chip">Caveat / Bungee</span>
                      <span className="tw-about-chip">Basteleur / Tektur</span>
                      <span className="tw-about-chip">庞门正道标题体</span>
                      <span className="tw-about-chip">站酷快乐体 / 文艺体</span>
                      <span className="tw-about-chip">沐瑶软笔手写体</span>
                      <span className="tw-about-chip">龙藏体 (Long Cang)</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="tw-modal-footer" style={{ alignItems: 'center' }}>
            {tab === 'about' || tab === 'guide' ? (
              <>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--ink-faint)', marginRight: 'auto' }}>
                  © 2026 W1cheng · ToWriting
                </span>
                {tab === 'about' && onReplaySplash && (
                  <button
                    className="tw-btn tw-btn-subtle tw-btn-sm"
                    onClick={() => {
                      requestClose();
                      window.setTimeout(() => onReplaySplash(), 180);
                    }}
                  >
                    <Play size={11} /> 重播启动动画
                  </button>
                )}
                <button className="tw-btn tw-btn-primary" onClick={requestClose}>
                  关闭
                </button>
              </>
            ) : (
              <>
                <button className="tw-btn tw-btn-subtle" onClick={requestClose}>
                  取消
                </button>
                <button className="tw-btn tw-btn-primary" onClick={() => void handleSave(requestClose)} disabled={saving}>
                  {saving ? '保存中…' : '保存设置'}
                </button>
              </>
            )}
          </div>
        </>
      )}
    </ModalShell>
  );
};
