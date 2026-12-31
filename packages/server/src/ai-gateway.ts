import crypto from 'node:crypto';
import {
  DEFAULT_STYLE_VARIANT,
  reconcileAnnotations,
  type AIChannelConfig,
  type AIProviderType,
  type AnnotationItem,
  type AnnotationKind,
  type DiagnosticPreset,
  type IllustrationPreferences,
  type IllustrationPromptItem,
} from '@towriting/core';
import {
  buildIllustrationSystemPrompt,
  buildIllustrationUserPrompt,
  buildSystemPrompt,
  buildUserPrompt,
  describeIllustrationStyle,
} from './prompts.js';

interface RawAIAnnotation {
  kind?: string;
  quote?: string;
  contextBefore?: string;
  contextAfter?: string;
  reason?: string;
  suggestion?: string;
}

const VALID_KINDS = new Set<AnnotationKind>(['highlight', 'conflict', 'grammar', 'keyword']);

function extractJsonObject<T = Record<string, unknown>>(raw: string): T {
  const trimmed = raw.trim();
  const candidates: string[] = [trimmed];

  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) candidates.unshift(fenceMatch[1].trim());

  const firstBrace = trimmed.indexOf('{');
  const lastBrace = trimmed.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    candidates.push(trimmed.slice(firstBrace, lastBrace + 1));
  }

  for (const cand of candidates) {
    try {
      return JSON.parse(cand) as T;
    } catch {
      // try trailing comma cleanup
      try {
        return JSON.parse(cand.replace(/,\s*([}\]])/g, '$1')) as T;
      } catch {
        continue;
      }
    }
  }
  throw new Error('模型返回的内容无法解析为有效 JSON，请重试或更换更稳定的模型');
}

function normalizeAnnotations(rawList: RawAIAnnotation[], markdown: string): AnnotationItem[] {
  const items: AnnotationItem[] = [];
  const seen = new Set<string>();

  for (const entry of rawList) {
    const kind = entry.kind as AnnotationKind;
    const quote = typeof entry.quote === 'string' ? entry.quote.trim() : '';
    if (!VALID_KINDS.has(kind) || !quote) continue;

    const dedupeKey = `${kind}:${quote}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    items.push({
      id: `ai-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      kind,
      quote,
      contextBefore: typeof entry.contextBefore === 'string' ? entry.contextBefore : undefined,
      contextAfter: typeof entry.contextAfter === 'string' ? entry.contextAfter : undefined,
      reason: typeof entry.reason === 'string' && entry.reason.trim() ? entry.reason.trim() : '智能识别标注',
      suggestion: kind === 'grammar' && typeof entry.suggestion === 'string' ? entry.suggestion : undefined,
      status: 'active',
      enabledForLayout: kind !== 'grammar',
      styleVariant: DEFAULT_STYLE_VARIANT[kind],
      source: 'ai',
      createdAt: new Date().toISOString(),
    });
  }

  return reconcileAnnotations(markdown, items);
}

const ANALYZE_TIMEOUT_MS = 60_000;
const TEST_TIMEOUT_MS = 15_000;

export interface ChannelTestResult {
  latencyMs: number;
  endpoint: string;
  model: string;
  replyPreview: string;
}

function redactSecret(text: string, secret: string): string {
  if (!text) return '';
  let safe = text.replace(/([?&]key=)[^&\s"']+/gi, '$1***');
  const trimmed = secret.trim();
  if (trimmed.length >= 6) {
    safe = safe.split(trimmed).join('***');
  }
  return safe;
}

function normalizeBaseUrl(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/\/+$/, '');
  if (!cleaned) {
    throw new Error('Base URL 不能为空，请填写完整的接口地址（例如 https://api.deepseek.com）');
  }
  if (!/^https?:\/\//i.test(cleaned)) {
    throw new Error(`Base URL 必须以 http:// 或 https:// 开头（当前：${cleaned}）`);
  }
  return cleaned;
}

function resolveOpenAIEndpoint(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl);
  if (base.endsWith('/chat/completions')) return base;
  try {
    const parsed = new URL(base);
    const pathname = parsed.pathname.replace(/\/+$/, '');
    if (!pathname) {
      if (parsed.hostname === 'api.openai.com' || parsed.hostname === 'api.x.ai' || parsed.hostname === 'api.anthropic.com') {
        return `${base}/v1/chat/completions`;
      }
      if (parsed.hostname === 'openrouter.ai') {
        return `${base}/api/v1/chat/completions`;
      }
      if (parsed.hostname === 'api.groq.com') {
        return `${base}/openai/v1/chat/completions`;
      }
    }
  } catch {
    // fallback below
  }
  return `${base}/chat/completions`;
}

function resolveGeminiEndpoint(baseUrl: string, model: string, apiKey: string): string {
  let base = normalizeBaseUrl(baseUrl);
  try {
    const parsed = new URL(base);
    if (!parsed.pathname || parsed.pathname === '/') {
      base = `${base}/v1beta`;
    }
  } catch {
    // keep normalized base
  }
  const cleanModel = model.trim().replace(/^models\//i, '');
  return `${base}/models/${encodeURIComponent(cleanModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
}

function resolveAnthropicEndpoint(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl);
  if (base.endsWith('/messages')) return base;
  if (/\/v\d+(?:beta)?$/i.test(base)) {
    return `${base}/messages`;
  }
  return `${base}/v1/messages`;
}

function isReasoningModel(model: string): boolean {
  return /^(o1|o3|o4|gpt-5|deepseek-reasoner|qwq)/i.test(model.trim());
}

function extractOpenAIContentText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        if (typeof part === 'string') return part;
        if (part && typeof part === 'object' && 'text' in part && typeof (part as { text?: unknown }).text === 'string') {
          return (part as { text: string }).text;
        }
        return '';
      })
      .join('');
  }
  return '';
}

function getDisplayEndpoint(url: string): string {
  return url.replace(/([?&]key=)[^&]+/gi, '$1***');
}

function formatFetchError(err: unknown, endpoint: string, secret: string, timeoutMs: number): Error {
  const displayUrl = getDisplayEndpoint(endpoint);
  let host = displayUrl;
  try {
    host = new URL(endpoint).host;
  } catch {
    // keep displayUrl
  }

  const e = err as { name?: string; message?: string; code?: string; cause?: { code?: string; message?: string; errno?: number } };
  if (e?.name === 'AbortError') {
    return new Error(`请求 ${host} 超时（超过 ${Math.round(timeoutMs / 1000)} 秒），请检查网络或更换响应更快的接口/模型`);
  }

  const causeCode = e?.cause?.code || e?.code || '';
  const causeMsg = e?.cause?.message || '';
  const baseMsg = e?.message || String(err);

  if (/ENOTFOUND|EAI_AGAIN/i.test(causeCode)) {
    return new Error(`无法解析域名 ${host}（${causeCode}），请检查 Base URL 是否拼写正确或本机 DNS / 网络状态`);
  }
  if (/ECONNREFUSED/i.test(causeCode)) {
    return new Error(`连接 ${host} 被拒绝（${causeCode}），请确认服务地址与端口是否正确`);
  }
  if (/ETIMEDOUT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_HEADERS_TIMEOUT/i.test(causeCode)) {
    return new Error(`连接 ${host} 超时（${causeCode}）。若接口在海外（如 api.openai.com / Google），Node 服务默认不走系统代理，请改用国内直连 API 或中转地址`);
  }
  if (/ECONNRESET|UND_ERR_SOCKET/i.test(causeCode)) {
    return new Error(`与 ${host} 的连接被中断（${causeCode}），常见于直连海外接口被拦截或中转站限流`);
  }
  if (/CERT|TLS|SSL/i.test(causeCode) || /certificate|self[- ]signed|TLS/i.test(causeMsg)) {
    return new Error(`与 ${host} 建立 HTTPS 安全连接失败（${causeCode || causeMsg}），请检查系统时间或接口证书`);
  }

  const detail = [causeCode, causeMsg || baseMsg].filter(Boolean).join(': ');
  return new Error(redactSecret(`请求 ${host} 失败：${detail}`, secret));
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  secret: string
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    throw formatFetchError(err, url, secret, timeoutMs);
  } finally {
    clearTimeout(timer);
  }
}

function normalizeChannel(channel: AIChannelConfig): AIChannelConfig {
  return {
    ...channel,
    name: (channel.name || '').trim() || '未命名渠道',
    baseUrl: normalizeBaseUrl(channel.baseUrl),
    apiKey: (channel.apiKey || '').trim(),
    model: (channel.model || '').trim(),
  };
}

async function callOpenAICompatible(
  channel: AIChannelConfig,
  systemPrompt: string,
  userPrompt: string,
  options?: { jsonMode?: boolean; maxTokens?: number; timeoutMs?: number }
): Promise<{ content: string; endpoint: string }> {
  const endpoint = resolveOpenAIEndpoint(channel.baseUrl);
  const timeoutMs = options?.timeoutMs ?? ANALYZE_TIMEOUT_MS;
  const jsonMode = options?.jsonMode ?? true;

  const send = async (opts: {
    useResponseFormat: boolean;
    omitTemperature: boolean;
    useMaxCompletionTokens: boolean;
  }) => {
    const body: Record<string, unknown> = {
      model: channel.model,
      messages: [
        ...(systemPrompt ? [{ role: 'system', content: systemPrompt }] : []),
        { role: 'user', content: userPrompt },
      ],
    };
    if (!opts.omitTemperature) {
      body.temperature = channel.temperature ?? 0.3;
    }
    if (opts.useResponseFormat) {
      body.response_format = { type: 'json_object' };
    }
    if (typeof options?.maxTokens === 'number') {
      if (opts.useMaxCompletionTokens) {
        body.max_completion_tokens = options.maxTokens;
      } else {
        body.max_tokens = options.maxTokens;
      }
    }

    return fetchWithTimeout(
      endpoint,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${channel.apiKey}`,
        },
        body: JSON.stringify(body),
      },
      timeoutMs,
      channel.apiKey
    );
  };

  let useResponseFormat = jsonMode;
  let omitTemperature = isReasoningModel(channel.model);
  let useMaxCompletionTokens = /^(o1|o3|o4|gpt-5)/i.test(channel.model.trim());

  let resp = await send({ useResponseFormat, omitTemperature, useMaxCompletionTokens });

  // 针对国内/海外不同兼容协议的常见 400 参数差异做最多 2 次自动降级重试
  for (let attempt = 0; attempt < 2 && !resp.ok && resp.status === 400; attempt++) {
    const errText = await resp.text().catch(() => '');
    let retried = false;
    if (useResponseFormat && /response_format|json_object/i.test(errText)) {
      useResponseFormat = false;
      retried = true;
    }
    if (!omitTemperature && /temperature/i.test(errText)) {
      omitTemperature = true;
      retried = true;
    }
    if (!useMaxCompletionTokens && /max_completion_tokens|max_tokens/i.test(errText)) {
      useMaxCompletionTokens = true;
      retried = true;
    }
    if (!retried) {
      throw new Error(
        redactSecret(`接口返回 HTTP 400: ${errText.slice(0, 240)}`, channel.apiKey)
      );
    }
    resp = await send({ useResponseFormat, omitTemperature, useMaxCompletionTokens });
  }

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const hint =
      resp.status === 401
        ? '（API Key 无效或未开通）'
        : resp.status === 404
          ? '（接口路径或模型名不存在，请检查 Base URL 是否需带 /v1 及模型名）'
          : resp.status === 429
            ? '（请求频率受限或账户余额不足）'
            : '';
    throw new Error(
      redactSecret(`接口返回 HTTP ${resp.status}${hint}: ${errText.slice(0, 240)}`, channel.apiKey)
    );
  }

  const data = (await resp.json()) as {
    choices?: Array<{ message?: { content?: unknown } }>;
  };
  const content = extractOpenAIContentText(data.choices?.[0]?.message?.content);
  if (!content) {
    throw new Error('模型未返回有效文本内容');
  }
  return { content, endpoint };
}

async function callAnthropicNative(
  channel: AIChannelConfig,
  systemPrompt: string,
  userPrompt: string,
  options?: { maxTokens?: number; timeoutMs?: number }
): Promise<{ content: string; endpoint: string }> {
  const endpoint = resolveAnthropicEndpoint(channel.baseUrl);
  const timeoutMs = options?.timeoutMs ?? ANALYZE_TIMEOUT_MS;

  const payload: Record<string, unknown> = {
    model: channel.model,
    max_tokens: options?.maxTokens ?? 4096,
    temperature: channel.temperature ?? 0.3,
    messages: [{ role: 'user', content: userPrompt }],
  };
  if (systemPrompt) {
    payload.system = systemPrompt;
  }

  const resp = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': channel.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify(payload),
    },
    timeoutMs,
    channel.apiKey
  );

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    const hint =
      resp.status === 401
        ? '（API Key 无效或未开通）'
        : resp.status === 404
          ? '（接口路径或模型名不存在，请检查 Base URL 与模型名）'
          : resp.status === 429
            ? '（请求频率受限或账户余额不足）'
            : '';
    throw new Error(
      redactSecret(`Anthropic 接口返回 HTTP ${resp.status}${hint}: ${errText.slice(0, 240)}`, channel.apiKey)
    );
  }

  const data = (await resp.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const content = (data.content || [])
    .filter((block) => block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text || '')
    .join('')
    .trim();
  if (!content) {
    throw new Error('Anthropic 未返回有效文本内容');
  }
  return { content, endpoint };
}

async function callGeminiNative(
  channel: AIChannelConfig,
  systemPrompt: string,
  userPrompt: string,
  options?: { jsonMode?: boolean; maxTokens?: number; timeoutMs?: number }
): Promise<{ content: string; endpoint: string }> {
  const endpoint = resolveGeminiEndpoint(channel.baseUrl, channel.model, channel.apiKey);
  const timeoutMs = options?.timeoutMs ?? ANALYZE_TIMEOUT_MS;
  const jsonMode = options?.jsonMode ?? true;

  const generationConfig: Record<string, unknown> = {
    temperature: channel.temperature ?? 0.3,
  };
  if (jsonMode) generationConfig.responseMimeType = 'application/json';
  if (typeof options?.maxTokens === 'number') generationConfig.maxOutputTokens = options.maxTokens;

  const payload: Record<string, unknown> = {
    contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
    generationConfig,
  };
  if (systemPrompt) {
    payload.systemInstruction = { parts: [{ text: systemPrompt }] };
  }

  const resp = await fetchWithTimeout(
    endpoint,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
    timeoutMs,
    channel.apiKey
  );

  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(
      redactSecret(`Gemini 接口返回 HTTP ${resp.status}: ${errText.slice(0, 240)}`, channel.apiKey)
    );
  }

  const data = (await resp.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }>;
  };
  const parts = data.candidates?.[0]?.content?.parts || [];
  const content = parts
    .filter((p) => !p.thought && typeof p.text === 'string')
    .map((p) => p.text || '')
    .join('')
    .trim();
  if (!content) {
    throw new Error('Gemini 未返回有效文本内容');
  }
  return { content, endpoint: getDisplayEndpoint(endpoint) };
}

async function callChannel(
  provider: AIProviderType,
  channel: AIChannelConfig,
  systemPrompt: string,
  userPrompt: string,
  options?: { jsonMode?: boolean; maxTokens?: number; timeoutMs?: number }
): Promise<{ content: string; endpoint: string }> {
  if (provider === 'gemini') {
    return callGeminiNative(channel, systemPrompt, userPrompt, options);
  }
  if (provider === 'anthropic') {
    return callAnthropicNative(channel, systemPrompt, userPrompt, options);
  }
  return callOpenAICompatible(channel, systemPrompt, userPrompt, options);
}

export async function testAIChannel(rawChannel: AIChannelConfig): Promise<ChannelTestResult> {
  const channel = normalizeChannel(rawChannel);
  if (!channel.apiKey) {
    throw new Error(`渠道「${channel.name}」尚未填入 API Key`);
  }
  if (!channel.model) {
    throw new Error(`渠道「${channel.name}」尚未填写模型名`);
  }

  const startedAt = Date.now();
  const res = await callChannel(channel.provider, channel, '', '请只回复 ok', {
    jsonMode: false,
    maxTokens: channel.provider === 'gemini' ? 256 : 128,
    timeoutMs: TEST_TIMEOUT_MS,
  });

  return {
    latencyMs: Date.now() - startedAt,
    endpoint: res.endpoint,
    model: channel.model,
    replyPreview: res.content.replace(/\s+/g, ' ').trim().slice(0, 40),
  };
}

export async function runAIAnalysis(
  markdown: string,
  rawChannel: AIChannelConfig,
  preset: DiagnosticPreset
): Promise<AnnotationItem[]> {
  const channel = normalizeChannel(rawChannel);
  if (!channel.apiKey) {
    throw new Error(`当前渠道「${channel.name}」尚未配置 API Key，请先在右上角「设置」中填入并保存，或改用 MCP 联动模式。`);
  }
  if (!channel.model) {
    throw new Error(`当前渠道「${channel.name}」尚未填写模型名，请先在右上角「设置」中补充。`);
  }
  const systemPrompt = buildSystemPrompt(preset);
  const userPrompt = buildUserPrompt(markdown);

  const { content: rawText } = await callChannel(channel.provider, channel, systemPrompt, userPrompt);

  const parsed = extractJsonObject<{ annotations?: RawAIAnnotation[] }>(rawText);
  if (!Array.isArray(parsed.annotations)) {
    throw new Error('模型 JSON 缺少 annotations 数组');
  }
  return normalizeAnnotations(parsed.annotations, markdown);
}

interface RawIllustrationItem {
  title?: string;
  placement?: string;
  purpose?: string;
  aspectRatio?: string;
  promptZh?: string;
  promptEn?: string;
  negativePrompt?: string;
}

const VALID_RATIOS = new Set(['2.35:1', '16:9', '4:3', '3:4', '1:1']);

function normalizeIllustrations(
  rawList: RawIllustrationItem[],
  prefs: IllustrationPreferences,
  source: 'ai' | 'local' | 'mcp'
): IllustrationPromptItem[] {
  const fallbackRatio = prefs.aspectRatio && prefs.aspectRatio !== 'auto' ? prefs.aspectRatio : '16:9';
  const items: IllustrationPromptItem[] = [];
  for (let i = 0; i < rawList.length && items.length < 5; i++) {
    const entry = rawList[i];
    if (!entry) continue;
    const promptZh = typeof entry.promptZh === 'string' ? entry.promptZh.trim() : '';
    const promptEn = typeof entry.promptEn === 'string' ? entry.promptEn.trim() : '';
    if (!promptZh && !promptEn) continue;
    const rawRatio = typeof entry.aspectRatio === 'string' ? entry.aspectRatio.trim() : '';
    const aspectRatio =
      prefs.aspectRatio && prefs.aspectRatio !== 'auto'
        ? prefs.aspectRatio
        : VALID_RATIOS.has(rawRatio)
          ? rawRatio
          : i === 0
            ? '2.35:1'
            : fallbackRatio;

    items.push({
      id: `ill-${Date.now().toString(36)}-${i}-${crypto.randomBytes(2).toString('hex')}`,
      title: typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : `配图方案 ${i + 1}`,
      placement:
        typeof entry.placement === 'string' && entry.placement.trim()
          ? entry.placement.trim()
          : i === 0
            ? '首图封面'
            : `正文第 ${i + 1} 处配图`,
      purpose: typeof entry.purpose === 'string' && entry.purpose.trim() ? entry.purpose.trim() : '增强段落视觉节奏与画面感',
      aspectRatio,
      promptZh,
      promptEn,
      negativePrompt:
        typeof entry.negativePrompt === 'string' && entry.negativePrompt.trim()
          ? entry.negativePrompt.trim()
          : 'text, watermark, logo, blurry, low quality, oversaturated, distorted anatomy',
      source,
      createdAt: new Date().toISOString(),
    });
  }
  return items;
}

export function buildLocalFallbackIllustrations(
  title: string,
  markdown: string,
  prefs: IllustrationPreferences
): IllustrationPromptItem[] {
  const count = Math.min(5, Math.max(3, Math.round(prefs.count || 4)));
  const cleanTitle = title.trim() || '这篇公众号文章';
  const styleDesc = describeIllustrationStyle(prefs);
  const headings = Array.from(markdown.matchAll(/^##\s+(.+)$/gm))
    .map((m) => m[1].trim())
    .filter(Boolean);
  const paragraphs = markdown
    .split(/\n{2,}/)
    .map((p) => p.replace(/[#>*_`!\[\]()]/g, '').trim())
    .filter((p) => p.length >= 24);
  const firstRatio = prefs.aspectRatio !== 'auto' ? prefs.aspectRatio : '2.35:1';
  const bodyRatio = prefs.aspectRatio !== 'auto' ? prefs.aspectRatio : '16:9';

  const result: IllustrationPromptItem[] = [
    {
      id: `ill-local-0-${Date.now().toString(36)}`,
      title: '主题封面主视觉',
      placement: '首图封面（文章顶部）',
      purpose: `概括《${cleanTitle}》的核心氛围，吸引读者点开阅读`,
      aspectRatio: firstRatio,
      promptZh: `围绕主题「${cleanTitle}」设计一张极具刊物质感的公众号首图。画面以一个象征核心观点的视觉主体居中或三分法构图，周围保留大片柔和呼吸感留白，光线自然克制，色调低饱和沉稳。整体风格：${styleDesc}。无文字、无水印、高细节质感。`,
      promptEn: `Editorial cover visual representing the theme "${cleanTitle}", a single strong symbolic focal object framed with generous negative space and balanced rule-of-thirds composition, soft natural directional lighting, restrained muted color palette, subtle paper texture, style: ${styleDesc}. No text, no watermark, high craftsmanship.`,
      negativePrompt: 'text, Chinese characters, typography, watermark, logo, cluttered background, neon glow, low quality, blurry',
      source: 'local',
      createdAt: new Date().toISOString(),
    },
  ];

  for (let i = 1; i < count; i++) {
    const heading = headings[i - 1];
    const snippet = (paragraphs[i] || paragraphs[0] || cleanTitle).slice(0, 48).replace(/\s+/g, ' ');
    const isLast = i === count - 1;
    const placement = heading
      ? `章节「${heading}」开头`
      : isLast
        ? '文末结语上方'
        : `正文第 ${i + 1} 段后`;
    const itemTitle = heading
      ? heading.slice(0, 12)
      : isLast
        ? '文末收束意象'
        : `核心场景配图 ${i}`;
    const ratio = isLast && prefs.aspectRatio === 'auto' ? '4:3' : bodyRatio;

    result.push({
      id: `ill-local-${i}-${Date.now().toString(36)}`,
      title: itemTitle,
      placement,
      purpose: `视觉化承接「${snippet}」这一段的情绪与观点`,
      aspectRatio: ratio,
      promptZh: `对应段落内容「${snippet}」创作一张叙事插图。采用近景或中景视角，把抽象观点转化为具体桌面物件、光影变化或安静的日常场景，层次清晰，背景干净留白，色温与首图保持统一。风格：${styleDesc}。无文字、无水印。`,
      promptEn: `Narrative editorial illustration capturing the mood of "${heading || snippet}", close-to-medium shot translating the abstract idea into tactile everyday objects and quiet atmospheric light, clean minimalist background with breathing room, cohesive muted palette matching the cover, style: ${styleDesc}. No text, no watermark.`,
      negativePrompt: 'text, watermark, signature, logo, harsh flash, oversaturated colors, distorted proportions, messy clutter',
      source: 'local',
      createdAt: new Date().toISOString(),
    });
  }

  return result;
}

export async function runIllustrationRecommendation(
  title: string,
  markdown: string,
  rawChannel: AIChannelConfig,
  prefs: IllustrationPreferences
): Promise<IllustrationPromptItem[]> {
  const channel = normalizeChannel(rawChannel);
  if (!channel.apiKey) {
    throw new Error(`当前渠道「${channel.name}」尚未配置 API Key，请先在右上角「设置」中填入并保存。`);
  }
  if (!channel.model) {
    throw new Error(`当前渠道「${channel.name}」尚未填写模型名，请先在右上角「设置」中补充。`);
  }
  const systemPrompt = buildIllustrationSystemPrompt(prefs);
  const userPrompt = buildIllustrationUserPrompt(title, markdown, prefs);
  const { content: rawText } = await callChannel(channel.provider, channel, systemPrompt, userPrompt, {
    jsonMode: channel.provider !== 'anthropic',
    maxTokens: 3000,
    timeoutMs: ANALYZE_TIMEOUT_MS,
  });

  const parsed = extractJsonObject<{ illustrations?: RawIllustrationItem[] }>(rawText);
  if (!Array.isArray(parsed.illustrations) || parsed.illustrations.length === 0) {
    throw new Error('模型 JSON 缺少有效的 illustrations 数组，请重试或更换模型');
  }
  const items = normalizeIllustrations(parsed.illustrations, prefs, 'ai');
  if (items.length === 0) {
    throw new Error('模型返回的插图提示词为空，请重试');
  }
  return items;
}
