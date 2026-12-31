import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  compileArticleToWechatHtml,
  DEFAULT_STYLE_VARIANT,
  listThemes,
  reconcileAnnotations,
  sanitizeWechatHtml,
  syncCustomThemes,
  type AnnotationItem,
  type AppConfig,
  type DiagnosticPreset,
  type IllustrationPreferences,
  type IllustrationPromptItem,
  type ThemeConfig,
  type ThemePalette,
} from '@towriting/core';
import { FileStorage, toPublicConfig } from '@towriting/core/storage';
import { eventHub } from './sse.js';
import {
  buildLocalFallbackIllustrations,
  runAIAnalysis,
  runIllustrationRecommendation,
  testAIChannel,
} from './ai-gateway.js';
import { importDraftFromFile } from './importer.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
// packages/server/dist/index.js -> project root
const ROOT_DIR = path.resolve(__dirname, '../../..');
const WEB_DIST_DIR = path.join(ROOT_DIR, 'packages', 'web', 'dist');
const START_PORT = Number(process.env.TOWRITING_PORT || process.env.PORT || 3821);
const MAX_PORT = START_PORT + 20;

const storage = new FileStorage(ROOT_DIR);

function refreshThemeRegistry(): ThemeConfig[] {
  const all = storage.listThemeConfigs();
  syncCustomThemes(all.filter((t) => !t.readonly));
  return all;
}
refreshThemeRegistry();

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.ico': 'image/x-icon',
};

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function sendError(res: http.ServerResponse, status: number, message: string): void {
  sendJson(res, status, { ok: false, error: message });
}

async function readJsonBody<T>(req: http.IncomingMessage, maxBytes = 30 * 1024 * 1024): Promise<T> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('请求体过大（上限 30MB）'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve((raw ? JSON.parse(raw) : {}) as T);
      } catch (err) {
        reject(new Error('无效的 JSON 请求体: ' + (err as Error).message));
      }
    });
    req.on('error', reject);
  });
}

const ALLOWED_UPLOAD_EXTS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg']);

function decodeDataUrl(dataUrl: string): { buffer: Buffer; ext: string } {
  const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new Error('无效的 Base64 文件数据');
  const mime = match[1].toLowerCase();
  const extMap: Record<string, string> = {
    'image/png': '.png',
    'image/jpeg': '.jpg',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'image/svg+xml': '.svg',
  };
  const ext = extMap[mime];
  if (!ext) {
    throw new Error(`不支持的图片类型: ${mime}`);
  }
  return {
    buffer: Buffer.from(match[2], 'base64'),
    ext,
  };
}

function sanitizeUploadFilename(rawName: string | undefined, fallbackExt: string): string {
  const ext = ALLOWED_UPLOAD_EXTS.has(fallbackExt.toLowerCase()) ? fallbackExt.toLowerCase() : '.png';
  if (!rawName || !rawName.trim()) return `image${ext}`;
  const base = path.basename(rawName.trim());
  const rawExt = path.extname(base).toLowerCase();
  const stem = rawExt ? base.slice(0, -rawExt.length) : base;
  const safeExt = ALLOWED_UPLOAD_EXTS.has(rawExt) ? rawExt : ext;
  return `${stem || 'image'}${safeExt}`;
}

function getOriginOrNull(rawUrl: string): string | null {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return null;
  }
}

function isAllowedCorsOrigin(origin: string | undefined, port: number): boolean {
  if (!origin) return false;
  if (origin === `http://127.0.0.1:${port}` || origin === `http://localhost:${port}`) {
    return true;
  }
  // 允许本地 Vite 开发服务器（5173 及其常见备用端口）
  return /^http:\/\/(127\.0\.0\.1|localhost):(5173|5174|4173)$/.test(origin);
}

function mergeAnnotations(
  existing: AnnotationItem[],
  incoming: AnnotationItem[],
  mode: 'replace' | 'merge' = 'merge'
): AnnotationItem[] {
  if (mode === 'replace') return incoming;
  const map = new Map<string, AnnotationItem>();
  // 保留所有手动标注及已处理的 AI 标注
  for (const item of existing) {
    const key = `${item.kind}:${item.quote}`;
    map.set(key, item);
  }
  for (const item of incoming) {
    const key = `${item.kind}:${item.quote}`;
    const prev = map.get(key);
    if (prev && prev.source === 'manual') continue;
    map.set(key, item);
  }
  return Array.from(map.values());
}

function serveStaticFile(res: http.ServerResponse, baseDir: string, relPath: string, spaFallback = false): void {
  const normalizedBase = path.resolve(baseDir);
  const target = path.resolve(normalizedBase, relPath.replace(/^\/+/, ''));
  if (target !== normalizedBase && !target.startsWith(normalizedBase + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }
  fs.stat(target, (err, stat) => {
    if (err || !stat.isFile()) {
      if (spaFallback) {
        const indexHtml = path.join(normalizedBase, 'index.html');
        if (fs.existsSync(indexHtml)) {
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          fs.createReadStream(indexHtml).pipe(res);
          return;
        }
      }
      sendError(res, 404, 'Not Found');
      return;
    }
    const ext = path.extname(target).toLowerCase();
    const headers: Record<string, string> = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    };
    if (ext === '.svg') {
      headers['Content-Security-Policy'] = "sandbox; default-src 'none'; style-src 'unsafe-inline'";
    }
    res.writeHead(200, headers);
    fs.createReadStream(target).pipe(res);
  });
}

let activePort = START_PORT;

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = decodeURIComponent(urlObj.pathname);
    const method = (req.method || 'GET').toUpperCase();

    // 仅允许本机同源及本地 Vite 开发端口跨域（防止恶意网页窃取草稿或滥用本地接口）
    const origin = req.headers.origin;
    if (origin && isAllowedCorsOrigin(origin, activePort)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    }
    if (method === 'OPTIONS') {
      res.writeHead(origin && isAllowedCorsOrigin(origin, activePort) ? 204 : 403);
      res.end();
      return;
    }
    if (origin && !isAllowedCorsOrigin(origin, activePort)) {
      return sendError(res, 403, '已拒绝非本机来源的跨域请求');
    }

    // === Health & Info ===
    if (method === 'GET' && pathname === '/api/health') {
      sendJson(res, 200, {
        ok: true,
        service: 'towriting-server',
        port: activePort,
        pid: process.pid,
        rootDir: ROOT_DIR,
        dataDir: storage.dataDir,
        mcpEntry: path.join(ROOT_DIR, 'packages', 'mcp', 'dist', 'index.js'),
      });
      return;
    }

    // === SSE ===
    if (method === 'GET' && pathname === '/api/events') {
      eventHub.subscribe(req, res);
      return;
    }

    // === Themes (Data-Driven JSON Theme Schema CRUD) ===
    if (method === 'GET' && pathname === '/api/themes') {
      const themeConfigs = refreshThemeRegistry();
      sendJson(res, 200, { ok: true, themes: listThemes(), themeConfigs });
      return;
    }

    if (method === 'POST' && pathname === '/api/themes') {
      const body = await readJsonBody<{ theme: unknown }>(req);
      const saved = storage.saveThemeConfig(body.theme ?? body);
      const themeConfigs = refreshThemeRegistry();
      eventHub.broadcast({ type: 'themes_updated', themeId: saved.id });
      sendJson(res, 201, { ok: true, theme: saved, themes: listThemes(), themeConfigs });
      return;
    }

    const themeMatch = pathname.match(/^\/api\/themes\/([^/]+)$/);
    if (themeMatch) {
      const themeId = themeMatch[1];
      if (method === 'GET') {
        const cfg = storage.getThemeConfig(themeId);
        if (!cfg) return sendError(res, 404, '未找到该主题');
        sendJson(res, 200, { ok: true, theme: cfg });
        return;
      }
      if (method === 'PUT') {
        const body = await readJsonBody<{ theme?: Record<string, unknown> } & Record<string, unknown>>(req);
        const payload = (body.theme ?? body) as Record<string, unknown>;
        const saved = storage.saveThemeConfig({ ...payload, id: themeId });
        const themeConfigs = refreshThemeRegistry();
        eventHub.broadcast({ type: 'themes_updated', themeId: saved.id });
        sendJson(res, 200, { ok: true, theme: saved, themes: listThemes(), themeConfigs });
        return;
      }
      if (method === 'DELETE') {
        const ok = storage.deleteThemeConfig(themeId);
        if (!ok) return sendError(res, 404, '未找到该自定义主题');
        const themeConfigs = refreshThemeRegistry();
        eventHub.broadcast({ type: 'themes_updated', themeId });
        sendJson(res, 200, { ok: true, themes: listThemes(), themeConfigs });
        return;
      }
    }

    // === Config ===
    if (method === 'GET' && pathname === '/api/config') {
      const cfg = storage.getConfig();
      sendJson(res, 200, {
        ok: true,
        config: toPublicConfig(cfg),
        mcpEntry: path.join(ROOT_DIR, 'packages', 'mcp', 'dist', 'index.js'),
      });
      return;
    }

    if (method === 'PUT' && pathname === '/api/config') {
      const body = await readJsonBody<{
        activeChannelId?: string;
        activePresetId?: string;
        defaultAuthor?: string;
        defaultAuthorBio?: string;
        channels?: Array<{
          id: string;
          name: string;
          provider: 'openai_compatible' | 'gemini' | 'anthropic';
          baseUrl: string;
          apiKey?: string;
          model: string;
          temperature?: number;
        }>;
        presets?: DiagnosticPreset[];
      }>(req);

      const current = storage.getConfig();
      const nextChannels = Array.isArray(body.channels)
        ? body.channels.map((ch) => {
            const old = current.channels.find((c) => c.id === ch.id);
            // 若前端未填新 key 且已有旧 key，保留原 key
            const resolvedKey =
              typeof ch.apiKey === 'string' && ch.apiKey.trim().length > 0
                ? ch.apiKey.trim()
                : ch.apiKey === '' && !old
                  ? ''
                  : old?.apiKey ?? '';
            return {
              id: ch.id,
              name: (ch.name || '').trim(),
              provider: ch.provider,
              baseUrl: (ch.baseUrl || '').trim().replace(/\/+$/, ''),
              apiKey: resolvedKey,
              model: (ch.model || '').trim(),
              temperature: ch.temperature ?? 0.3,
            };
          })
        : current.channels;

      const updated: AppConfig = {
        activeChannelId: body.activeChannelId || current.activeChannelId,
        activePresetId: body.activePresetId || current.activePresetId,
        defaultAuthor: body.defaultAuthor ?? current.defaultAuthor,
        defaultAuthorBio: body.defaultAuthorBio ?? current.defaultAuthorBio,
        channels: nextChannels,
        presets: Array.isArray(body.presets) && body.presets.length > 0 ? body.presets : current.presets,
      };
      storage.saveConfig(updated);
      eventHub.broadcast({ type: 'config_updated' });
      sendJson(res, 200, { ok: true, config: toPublicConfig(updated) });
      return;
    }

    if (method === 'POST' && pathname === '/api/config/test') {
      const body = await readJsonBody<{
        id?: string;
        name?: string;
        provider: 'openai_compatible' | 'gemini' | 'anthropic';
        baseUrl: string;
        apiKey?: string;
        model: string;
        temperature?: number;
      }>(req);
      const current = storage.getConfig();
      const existing = body.id ? current.channels.find((c) => c.id === body.id) : undefined;
      const typedKey = typeof body.apiKey === 'string' ? body.apiKey.trim() : '';
      const targetBaseUrl = body.baseUrl || existing?.baseUrl || '';
      const sameOriginAsExisting =
        Boolean(existing?.baseUrl) && getOriginOrNull(targetBaseUrl) === getOriginOrNull(existing!.baseUrl);
      if (!typedKey && existing?.apiKey && !sameOriginAsExisting) {
        return sendError(res, 400, '检测到接口域名已变更，请重新输入该接口对应的 API Key 后再测试');
      }
      const resolvedKey = typedKey || (sameOriginAsExisting ? existing?.apiKey || '' : '');
      const result = await testAIChannel({
        id: body.id || 'test-channel',
        name: body.name || existing?.name || '测试渠道',
        provider: body.provider || existing?.provider || 'openai_compatible',
        baseUrl: targetBaseUrl,
        apiKey: resolvedKey,
        model: body.model || existing?.model || '',
        temperature: body.temperature ?? existing?.temperature ?? 0.3,
      });
      sendJson(res, 200, { ok: true, result });
      return;
    }

    // === Articles ===
    if (method === 'GET' && pathname === '/api/articles') {
      sendJson(res, 200, { ok: true, articles: storage.listArticles() });
      return;
    }

    if (method === 'POST' && pathname === '/api/articles') {
      const body = await readJsonBody<{
        title?: string;
        themeId?: string;
        markdown?: string;
        annotations?: AnnotationItem[];
      }>(req);
      const doc = storage.createArticle(body);
      eventHub.broadcast({ type: 'article_created', articleId: doc.meta.id });
      sendJson(res, 201, { ok: true, article: doc });
      return;
    }

    const articleMatch = pathname.match(/^\/api\/articles\/([^/]+)$/);
    if (articleMatch) {
      const articleId = articleMatch[1];
      if (method === 'GET') {
        const doc = storage.getArticle(articleId);
        if (!doc) return sendError(res, 404, '未找到该文章');
        sendJson(res, 200, { ok: true, article: doc });
        return;
      }
      if (method === 'PUT') {
        const body = await readJsonBody<{
          markdown?: string;
          annotations?: AnnotationItem[];
          illustrations?: IllustrationPromptItem[];
          meta?: {
            title?: string;
            themeId?: string;
            author?: string;
            authorBio?: string;
            summary?: string;
            headerImage?: string;
            footerImage?: string;
            layout?: Record<string, boolean | string | undefined>;
            themeOverride?: ThemeConfig | null;
          };
          source?: string;
        }>(req);
        const nextMeta = body.meta ? { ...body.meta } : undefined;
        if (nextMeta && 'themeOverride' in nextMeta && nextMeta.themeOverride === null) {
          nextMeta.themeOverride = undefined;
        }
        const doc = storage.updateArticle(articleId, {
          ...body,
          meta: nextMeta as Parameters<typeof storage.updateArticle>[1]['meta'],
        });
        if (!doc) return sendError(res, 404, '未找到该文章');
        eventHub.broadcast({ type: 'article_updated', articleId, source: body.source || 'web' });
        sendJson(res, 200, { ok: true, article: doc });
        return;
      }
      if (method === 'DELETE') {
        const ok = storage.deleteArticle(articleId);
        if (!ok) return sendError(res, 404, '未找到该文章');
        eventHub.broadcast({ type: 'article_deleted', articleId });
        sendJson(res, 200, { ok: true });
        return;
      }
    }

    // Apply annotations (for MCP or batch updates)
    const annMatch = pathname.match(/^\/api\/articles\/([^/]+)\/annotations$/);
    if (annMatch && method === 'POST') {
      const articleId = annMatch[1];
      const existing = storage.getArticle(articleId);
      if (!existing) return sendError(res, 404, '未找到该文章');
      const body = await readJsonBody<{
        annotations: Array<Partial<AnnotationItem> & { kind: AnnotationItem['kind']; quote: string }>;
        mode?: 'replace' | 'merge';
        source?: 'ai' | 'mcp' | 'manual';
      }>(req);
      const source = body.source || 'mcp';
      const normalized: AnnotationItem[] = (body.annotations || [])
        .filter((a) => a && a.kind && a.quote)
        .map((a) => ({
          id: a.id || `${source}-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
          kind: a.kind,
          quote: a.quote,
          contextBefore: a.contextBefore,
          contextAfter: a.contextAfter,
          reason: a.reason || '标注说明',
          suggestion: a.suggestion,
          status: a.status || 'active',
          enabledForLayout: a.enabledForLayout ?? a.kind !== 'grammar',
          styleVariant: a.styleVariant || DEFAULT_STYLE_VARIANT[a.kind],
          source: a.source || source,
          createdAt: a.createdAt || new Date().toISOString(),
        }));
      const merged = mergeAnnotations(existing.annotations, normalized, body.mode || 'merge');
      const reconciled = reconcileAnnotations(existing.markdown, merged);
      const updated = storage.updateArticle(articleId, { annotations: reconciled });
      eventHub.broadcast({ type: 'article_updated', articleId, source });
      sendJson(res, 200, { ok: true, article: updated, addedCount: normalized.length });
      return;
    }

    // AI Analyze
    const analyzeMatch = pathname.match(/^\/api\/articles\/([^/]+)\/analyze$/);
    if (analyzeMatch && method === 'POST') {
      const articleId = analyzeMatch[1];
      const doc = storage.getArticle(articleId);
      if (!doc) return sendError(res, 404, '未找到该文章');
      const body = await readJsonBody<{
        channelId?: string;
        presetId?: string;
        markdown?: string;
        mode?: 'replace' | 'merge';
      }>(req);
      const cfg = storage.getConfig();
      const channel = cfg.channels.find((c) => c.id === (body.channelId || cfg.activeChannelId)) ?? cfg.channels[0];
      const preset = cfg.presets.find((p) => p.id === (body.presetId || cfg.activePresetId)) ?? cfg.presets[0];
      const targetMarkdown = body.markdown ?? doc.markdown;
      if (!targetMarkdown.trim()) return sendError(res, 400, '文章内容为空，请先输入文案');

      const aiAnnotations = await runAIAnalysis(targetMarkdown, channel, preset);
      // 仅替换旧 AI 标注，保留手动标注
      const keptExisting =
        body.mode === 'replace' ? doc.annotations.filter((a) => a.source === 'manual') : doc.annotations;
      const merged = mergeAnnotations(keptExisting, aiAnnotations, 'merge');
      const updated = storage.updateArticle(articleId, { markdown: targetMarkdown, annotations: merged });
      eventHub.broadcast({ type: 'article_updated', articleId, source: 'ai' });
      sendJson(res, 200, {
        ok: true,
        article: updated,
        foundCount: aiAnnotations.length,
        channelName: channel.name,
        presetName: preset.name,
      });
      return;
    }

    // Illustration Prompt Recommendations (AI + local fallback + save)
    const illustrationsMatch = pathname.match(/^\/api\/articles\/([^/]+)\/illustrations$/);
    if (illustrationsMatch && method === 'POST') {
      const articleId = illustrationsMatch[1];
      const doc = storage.getArticle(articleId);
      if (!doc) return sendError(res, 404, '未找到该文章');
      const body = await readJsonBody<{
        channelId?: string;
        title?: string;
        markdown?: string;
        mode?: 'auto' | 'ai' | 'local';
        preferences?: Partial<IllustrationPreferences>;
      }>(req);
      const cfg = storage.getConfig();
      const channel = cfg.channels.find((c) => c.id === (body.channelId || cfg.activeChannelId)) ?? cfg.channels[0];
      const targetMarkdown = body.markdown ?? doc.markdown;
      const targetTitle = body.title ?? doc.meta.title;
      if (!targetMarkdown.trim()) return sendError(res, 400, '文章内容为空，请先输入文案');

      const prefs: IllustrationPreferences = {
        count: Math.min(5, Math.max(3, Math.round(body.preferences?.count ?? 4))),
        style: body.preferences?.style || 'editorial_minimal',
        customStyle: body.preferences?.customStyle || '',
        aspectRatio: body.preferences?.aspectRatio || 'auto',
        language: body.preferences?.language || 'bilingual',
      };

      const wantLocal = body.mode === 'local' || (body.mode !== 'ai' && !channel?.apiKey?.trim());
      if (wantLocal) {
        const items = buildLocalFallbackIllustrations(targetTitle, targetMarkdown, prefs);
        const updated = storage.updateArticle(articleId, { illustrations: items });
        eventHub.broadcast({ type: 'article_updated', articleId, source: 'local' });
        sendJson(res, 200, {
          ok: true,
          article: updated,
          illustrations: items,
          usedFallback: true,
          source: 'local',
          channelName: channel?.name || '本地模板',
        });
        return;
      }

      const items = await runIllustrationRecommendation(targetTitle, targetMarkdown, channel, prefs);
      const updated = storage.updateArticle(articleId, { illustrations: items });
      eventHub.broadcast({ type: 'article_updated', articleId, source: 'ai' });
      sendJson(res, 200, {
        ok: true,
        article: updated,
        illustrations: items,
        usedFallback: false,
        source: 'ai',
        channelName: channel.name,
      });
      return;
    }

    if (illustrationsMatch && method === 'PUT') {
      const articleId = illustrationsMatch[1];
      const doc = storage.getArticle(articleId);
      if (!doc) return sendError(res, 404, '未找到该文章');
      const body = await readJsonBody<{
        illustrations: IllustrationPromptItem[];
        source?: 'ai' | 'local' | 'mcp' | 'manual' | 'web';
      }>(req);
      if (!Array.isArray(body.illustrations)) {
        return sendError(res, 400, 'illustrations 必须为数组');
      }
      const source = body.source || 'web';
      const cleaned: IllustrationPromptItem[] = body.illustrations
        .filter((item) => item && (item.promptZh?.trim() || item.promptEn?.trim()))
        .slice(0, 12)
        .map((item, i) => ({
          id: item.id || `ill-${Date.now().toString(36)}-${i}-${crypto.randomBytes(2).toString('hex')}`,
          title: (item.title || `配图方案 ${i + 1}`).trim(),
          placement: (item.placement || `正文第 ${i + 1} 处配图`).trim(),
          purpose: (item.purpose || '增强段落视觉层次').trim(),
          aspectRatio: (item.aspectRatio || (i === 0 ? '2.35:1' : '16:9')).trim(),
          promptZh: (item.promptZh || '').trim(),
          promptEn: (item.promptEn || '').trim(),
          negativePrompt: (item.negativePrompt || '').trim(),
          source: item.source || (source === 'web' ? 'manual' : source),
          createdAt: item.createdAt || new Date().toISOString(),
        }));
      const updated = storage.updateArticle(articleId, { illustrations: cleaned });
      eventHub.broadcast({ type: 'article_updated', articleId, source });
      sendJson(res, 200, { ok: true, article: updated, count: cleaned.length });
      return;
    }

    // Compile Render API
    const renderMatch = pathname.match(/^\/api\/articles\/([^/]+)\/render$/);
    if (renderMatch && method === 'POST') {
      const articleId = renderMatch[1];
      const doc = storage.getArticle(articleId);
      if (!doc) return sendError(res, 404, '未找到该文章');
      const body = await readJsonBody<{ themeId?: string }>(req);
      const themeId = body.themeId || doc.meta.themeId;
      refreshThemeRegistry();
      const result = compileArticleToWechatHtml(doc.markdown, doc.annotations, {
        themeId,
        themeConfigOverride: doc.meta.themeOverride,
        density: doc.meta.layout?.density,
        author: doc.meta.author,
        authorBio: doc.meta.authorBio,
        headerImage: doc.meta.headerImage,
        footerImage: doc.meta.footerImage,
        showCover: doc.meta.layout?.showCover,
        showHeaderImage: doc.meta.layout?.showHeaderImage,
        showFooterImage: doc.meta.layout?.showFooterImage,
        showIntroQuote: doc.meta.layout?.showIntroQuote,
        showToc: doc.meta.layout?.showToc,
        showSignature: doc.meta.layout?.showSignature,
        showImageCaption: doc.meta.layout?.showImageCaption,
        resolveMaterial: (ref) => storage.getMaterialByRef(ref),
      });
      sendJson(res, 200, { ok: true, result });
      return;
    }

    // Upload image for article
    const artImgMatch = pathname.match(/^\/api\/articles\/([^/]+)\/images$/);
    if (artImgMatch && method === 'POST') {
      const articleId = artImgMatch[1];
      if (!storage.getArticle(articleId)) return sendError(res, 404, '未找到该文章');
      const body = await readJsonBody<{ filename?: string; dataUrl: string }>(req);
      const { buffer, ext } = decodeDataUrl(body.dataUrl);
      const name = sanitizeUploadFilename(body.filename, ext);
      const saved = storage.saveArticleImage(articleId, name, buffer);
      sendJson(res, 201, { ok: true, ...saved });
      return;
    }

    // Import .md / .txt / .docx
    if (method === 'POST' && pathname === '/api/import') {
      const body = await readJsonBody<{ filename: string; contentBase64: string; themeId?: string }>(req);
      if (!body.filename || !body.contentBase64) {
        return sendError(res, 400, '缺少文件名或文件内容');
      }
      const buffer = Buffer.from(body.contentBase64, 'base64');
      const imported = await importDraftFromFile(body.filename, buffer);
      const doc = storage.createArticle({
        title: imported.title,
        markdown: imported.markdown,
        themeId: body.themeId || 'kepu-plain',
      });
      eventHub.broadcast({ type: 'article_created', articleId: doc.meta.id });
      sendJson(res, 201, { ok: true, article: doc, warnings: imported.warnings });
      return;
    }

    // === Theme Material Library & Custom Categories ===
    if (method === 'GET' && pathname === '/api/materials/categories') {
      const themeId = urlObj.searchParams.get('themeId') || 'kepu-plain';
      sendJson(res, 200, { ok: true, themeId, categories: storage.getMaterialCategories(themeId) });
      return;
    }

    if (method === 'PUT' && pathname === '/api/materials/categories') {
      const body = await readJsonBody<{ themeId: string; categories: string[] }>(req);
      if (!body.themeId || !Array.isArray(body.categories)) {
        return sendError(res, 400, '缺少 themeId 或 categories 数组');
      }
      const categories = storage.saveMaterialCategories(body.themeId, body.categories);
      eventHub.broadcast({ type: 'materials_updated', themeId: body.themeId });
      sendJson(res, 200, { ok: true, themeId: body.themeId, categories });
      return;
    }

    if (method === 'POST' && pathname === '/api/materials/categories/rename') {
      const body = await readJsonBody<{ themeId: string; oldName: string; newName: string }>(req);
      if (!body.themeId || !body.oldName || !body.newName) {
        return sendError(res, 400, 'themeId、oldName、newName 均为必填');
      }
      const result = storage.renameMaterialCategory(body.themeId, body.oldName, body.newName);
      eventHub.broadcast({ type: 'materials_updated', themeId: body.themeId });
      sendJson(res, 200, { ok: true, themeId: body.themeId, ...result });
      return;
    }

    if (method === 'POST' && pathname === '/api/materials/categories/delete') {
      const body = await readJsonBody<{ themeId: string; name: string }>(req);
      if (!body.themeId || !body.name) {
        return sendError(res, 400, 'themeId 与 name 均为必填');
      }
      const result = storage.deleteMaterialCategory(body.themeId, body.name);
      eventHub.broadcast({ type: 'materials_updated', themeId: body.themeId });
      sendJson(res, 200, { ok: true, themeId: body.themeId, ...result });
      return;
    }

    if (method === 'POST' && pathname === '/api/materials/sanitize') {
      const body = await readJsonBody<{ html: string; mapToThemeId?: string; flattenGradients?: boolean }>(req);
      if (!body.html) return sendError(res, 400, '缺少待清洗的 HTML 内容');
      let mapToThemePalette: ThemePalette | undefined;
      if (body.mapToThemeId) {
        const cfg = storage.getThemeConfig(body.mapToThemeId);
        if (cfg) mapToThemePalette = cfg.palette;
      }
      const result = sanitizeWechatHtml(body.html, {
        mapToThemePalette,
        flattenGradients: body.flattenGradients,
      });
      sendJson(res, 200, { ok: true, result });
      return;
    }

    if (method === 'GET' && pathname === '/api/materials') {
      const themeId = urlObj.searchParams.get('themeId') || undefined;
      const materials = storage.listMaterials(themeId);
      const categories = themeId ? storage.getMaterialCategories(themeId) : undefined;
      sendJson(res, 200, { ok: true, materials, ...(categories ? { categories } : {}) });
      return;
    }

    if (method === 'POST' && pathname === '/api/materials/snippet') {
      const body = await readJsonBody<{
        themeId: string;
        id?: string;
        name: string;
        category: string;
        description?: string;
        html: string;
      }>(req);
      if (!body.themeId || !body.name || !body.html) {
        return sendError(res, 400, '主题、素材名称和 HTML 片段均为必填');
      }
      const item = storage.upsertSnippetMaterial(body);
      eventHub.broadcast({ type: 'materials_updated', themeId: body.themeId });
      sendJson(res, 201, { ok: true, material: item });
      return;
    }

    if (method === 'POST' && pathname === '/api/materials/image') {
      const body = await readJsonBody<{
        themeId: string;
        name: string;
        category: string;
        description?: string;
        filename?: string;
        dataUrl: string;
      }>(req);
      if (!body.themeId || !body.dataUrl) {
        return sendError(res, 400, '缺少主题或图片数据');
      }
      const { buffer, ext } = decodeDataUrl(body.dataUrl);
      const filename = sanitizeUploadFilename(body.filename || 'material', ext);
      const item = storage.addImageMaterial({
        themeId: body.themeId,
        name: body.name || filename,
        category: body.category || '视觉配图',
        description: body.description,
        filename,
        buffer,
      });
      eventHub.broadcast({ type: 'materials_updated', themeId: body.themeId });
      sendJson(res, 201, { ok: true, material: item });
      return;
    }

    const delMatMatch = pathname.match(/^\/api\/materials\/([^/]+)\/([^/]+)$/);
    if (delMatMatch && method === 'DELETE') {
      const [, themeId, matId] = delMatMatch;
      const ok = storage.deleteMaterial(themeId, matId);
      if (!ok) return sendError(res, 404, '未找到该素材');
      eventHub.broadcast({ type: 'materials_updated', themeId });
      sendJson(res, 200, { ok: true });
      return;
    }

    // === Static Media Files ===
    if (method === 'GET' && pathname.startsWith('/media/articles/')) {
      const rel = pathname.slice('/media/articles/'.length);
      serveStaticFile(res, storage.articlesDir, rel, false);
      return;
    }

    if (method === 'GET' && pathname.startsWith('/media/materials/')) {
      const rel = pathname.slice('/media/materials/'.length);
      serveStaticFile(res, storage.materialsDir, rel, false);
      return;
    }

    if (method === 'GET' && pathname.startsWith('/fonts/')) {
      const rel = pathname.slice('/fonts/'.length);
      serveStaticFile(res, path.join(storage.dataDir, 'fonts'), rel, false);
      return;
    }

    // === API 404 ===
    if (pathname.startsWith('/api/')) {
      return sendError(res, 404, `未知接口: ${method} ${pathname}`);
    }

    // === Production Static Web SPA ===
    if (fs.existsSync(WEB_DIST_DIR)) {
      serveStaticFile(res, WEB_DIST_DIR, pathname === '/' ? 'index.html' : pathname, true);
      return;
    }

    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ToWriting API server is running. Start packages/web or run npm run build first.');
  } catch (err) {
    console.error('[ToWriting Server Error]', err);
    const e = err as { message?: string; cause?: { code?: string; message?: string } };
    const causeHint = e?.cause?.code ? ` (${e.cause.code})` : '';
    sendError(res, 500, `${e?.message || '服务器内部错误'}${causeHint}`);
  }
});

function cleanupRuntime(): void {
  const info = storage.readRuntimeInfo();
  if (info && info.pid === process.pid) {
    storage.clearRuntimeInfo();
  }
}

process.on('SIGINT', () => {
  cleanupRuntime();
  process.exit(0);
});
process.on('SIGTERM', () => {
  cleanupRuntime();
  process.exit(0);
});
process.on('exit', cleanupRuntime);

function listen(port: number): void {
  server.once('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && port < MAX_PORT) {
      listen(port + 1);
    } else {
      console.error('Failed to start ToWriting server:', err);
      process.exit(1);
    }
  });
  server.listen(port, '127.0.0.1', () => {
    activePort = port;
    storage.writeRuntimeInfo({
      port,
      pid: process.pid,
      startedAt: new Date().toISOString(),
    });
    console.log(`ToWriting server running at http://127.0.0.1:${port}`);
    console.log(`Data directory: ${storage.dataDir}`);
  });
}

listen(START_PORT);
