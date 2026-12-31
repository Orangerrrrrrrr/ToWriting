import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  compileArticleToWechatHtml,
  DEFAULT_STYLE_VARIANT,
  reconcileAnnotations,
  syncCustomThemes,
  type AnnotationItem,
  type IllustrationPromptItem,
} from '@towriting/core';
import { FileStorage } from '@towriting/core/storage';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '../../..');
const storage = new FileStorage(ROOT_DIR);

/**
 * 动态发现正在运行的 server 端口（读 data/.runtime.json + /api/health 探测）。
 * 在线时走 HTTP 触发浏览器 SSE 热刷新；离线时回退到共享 FileStorage 直写落盘，绝不报 ECONNREFUSED。
 */
async function findLiveServerPort(): Promise<number | null> {
  const info = storage.readRuntimeInfo();
  if (!info?.port) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 500);
  try {
    const resp = await fetch(`http://127.0.0.1:${info.port}/api/health`, { signal: controller.signal });
    if (resp.ok) {
      const data = (await resp.json().catch(() => null)) as { ok?: boolean; service?: string } | null;
      if (data?.ok && data?.service === 'towriting-server') return info.port;
    }
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
  return null;
}

function mergeAnnotationsOffline(
  existing: AnnotationItem[],
  incoming: AnnotationItem[],
  mode: 'merge' | 'replace'
): AnnotationItem[] {
  if (mode === 'replace') return incoming;
  const map = new Map<string, AnnotationItem>();
  for (const item of existing) {
    map.set(`${item.kind}:${item.quote}`, item);
  }
  for (const item of incoming) {
    const key = `${item.kind}:${item.quote}`;
    const prev = map.get(key);
    if (prev && prev.source === 'manual') continue;
    map.set(key, item);
  }
  return Array.from(map.values());
}

async function callLiveApi<T>(port: number, route: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(`http://127.0.0.1:${port}${route}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = (await resp.json()) as { ok?: boolean; error?: string } & T;
  if (!resp.ok || data.ok === false) {
    throw new Error(data.error || `HTTP ${resp.status}`);
  }
  return data;
}

function asTextResult(payload: unknown) {
  return {
    content: [{ type: 'text' as const, text: JSON.stringify(payload, null, 2) }],
  };
}

const server = new McpServer({
  name: 'towriting-mcp',
  version: '1.1.0',
});

server.tool(
  'towriting_list_articles',
  '列出 ToWriting 工作台草稿箱中的所有公众号文章',
  {},
  async () => {
    const port = await findLiveServerPort();
    if (port) {
      const data = await callLiveApi<{ articles: unknown[] }>(port, '/api/articles');
      return asTextResult({ mode: 'online_sse', port, articles: data.articles });
    }
    return asTextResult({ mode: 'offline_disk', articles: storage.listArticles() });
  }
);

server.tool(
  'towriting_get_article',
  '读取指定文章的 Markdown 正文、元数据与当前标注清单',
  {
    articleId: z.string().describe('文章 ID（可通过 towriting_list_articles 获取）'),
  },
  async ({ articleId }) => {
    const port = await findLiveServerPort();
    if (port) {
      const data = await callLiveApi<{ article: unknown }>(port, `/api/articles/${encodeURIComponent(articleId)}`);
      return asTextResult({ mode: 'online_sse', port, article: data.article });
    }
    const article = storage.getArticle(articleId);
    if (!article) throw new Error(`未找到文章: ${articleId}`);
    return asTextResult({ mode: 'offline_disk', article });
  }
);

server.tool(
  'towriting_upsert_article',
  '新建或更新 ToWriting 中的文章正文（在线时浏览器实时热更新，离线时直接落盘）',
  {
    articleId: z.string().optional().describe('已有文章 ID；不传则新建'),
    title: z.string().optional().describe('文章标题'),
    themeId: z.string().optional().describe('主题 ID（如 kepu-plain / yetan-ink）'),
    markdown: z.string().describe('完整 Markdown 正文'),
  },
  async ({ articleId, title, themeId, markdown }) => {
    const port = await findLiveServerPort();
    if (port) {
      if (articleId) {
        const data = await callLiveApi<{ article: unknown }>(port, `/api/articles/${encodeURIComponent(articleId)}`, {
          method: 'PUT',
          body: JSON.stringify({
            markdown,
            meta: { ...(title ? { title } : {}), ...(themeId ? { themeId } : {}) },
            source: 'mcp',
          }),
        });
        return asTextResult({ mode: 'online_sse', port, article: data.article });
      }
      const data = await callLiveApi<{ article: unknown }>(port, '/api/articles', {
        method: 'POST',
        body: JSON.stringify({ title, themeId, markdown }),
      });
      return asTextResult({ mode: 'online_sse', port, article: data.article });
    }

    if (articleId) {
      const updated = storage.updateArticle(articleId, {
        markdown,
        meta: { ...(title ? { title } : {}), ...(themeId ? { themeId } : {}) },
      });
      if (!updated) throw new Error(`未找到文章: ${articleId}`);
      return asTextResult({ mode: 'offline_disk', article: updated });
    }
    const created = storage.createArticle({ title, themeId, markdown });
    return asTextResult({ mode: 'offline_disk', article: created });
  }
);

server.tool(
  'towriting_apply_annotations',
  '向指定文章推送精彩句/冲突句/语病/关键词标注（自动通过 quote + context 锚定校准，在线时即时点亮工作台）',
  {
    articleId: z.string().describe('文章 ID'),
    mode: z.enum(['merge', 'replace']).optional().default('merge').describe('merge=合并保留手动标注，replace=替换'),
    annotations: z
      .array(
        z.object({
          kind: z.enum(['highlight', 'conflict', 'grammar', 'keyword']),
          quote: z.string().describe('原文逐字片段'),
          contextBefore: z.string().optional(),
          contextAfter: z.string().optional(),
          reason: z.string().describe('识别理由'),
          suggestion: z.string().optional().describe('仅 grammar 使用：建议替换文本'),
          styleVariant: z
            .enum(['quote_card', 'inline_highlight', 'inline_underline', 'conflict_callout', 'anchor_bold', 'none'])
            .optional(),
        })
      )
      .describe('标注数组'),
  },
  async ({ articleId, mode, annotations }) => {
    const port = await findLiveServerPort();
    if (port) {
      const data = await callLiveApi<{ article: unknown; addedCount: number }>(
        port,
        `/api/articles/${encodeURIComponent(articleId)}/annotations`,
        {
          method: 'POST',
          body: JSON.stringify({ annotations, mode, source: 'mcp' }),
        }
      );
      return asTextResult({ mode: 'online_sse', port, addedCount: data.addedCount, article: data.article });
    }

    const existing = storage.getArticle(articleId);
    if (!existing) throw new Error(`未找到文章: ${articleId}`);
    const normalized: AnnotationItem[] = annotations.map((a) => ({
      id: `mcp-${Date.now().toString(36)}-${crypto.randomBytes(2).toString('hex')}`,
      kind: a.kind,
      quote: a.quote,
      contextBefore: a.contextBefore,
      contextAfter: a.contextAfter,
      reason: a.reason,
      suggestion: a.suggestion,
      status: 'active',
      enabledForLayout: a.kind !== 'grammar',
      styleVariant: a.styleVariant || DEFAULT_STYLE_VARIANT[a.kind],
      source: 'mcp',
      createdAt: new Date().toISOString(),
    }));
    const nextList = mergeAnnotationsOffline(existing.annotations, normalized, mode);
    const updated = storage.updateArticle(articleId, { annotations: reconcileAnnotations(existing.markdown, nextList) });
    return asTextResult({ mode: 'offline_disk', addedCount: normalized.length, article: updated });
  }
);

server.tool(
  'towriting_render_wechat_html',
  '按指定主题把文章确定性编译为可直接粘贴到微信公众平台/135编辑器的合规 <section> HTML，并附校验报告',
  {
    articleId: z.string().describe('文章 ID'),
    themeId: z.string().optional().describe('可选主题 ID（不传则用文章当前主题）'),
  },
  async ({ articleId, themeId }) => {
    const port = await findLiveServerPort();
    if (port) {
      const data = await callLiveApi<{ result: unknown }>(
        port,
        `/api/articles/${encodeURIComponent(articleId)}/render`,
        { method: 'POST', body: JSON.stringify({ themeId }) }
      );
      return asTextResult({ mode: 'online_sse', port, result: data.result });
    }
    const doc = storage.getArticle(articleId);
    if (!doc) throw new Error(`未找到文章: ${articleId}`);
    syncCustomThemes(storage.listThemeConfigs().filter((t) => !t.readonly));
    const result = compileArticleToWechatHtml(doc.markdown, doc.annotations, {
      themeId: themeId || doc.meta.themeId,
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
    return asTextResult({ mode: 'offline_disk', result });
  }
);

server.tool(
  'towriting_list_materials',
  '按主题查看 ToWriting 素材库中的合规 HTML 片段与视觉图片素材',
  {
    themeId: z.string().optional().describe('可选主题 ID，不传则返回全部'),
  },
  async ({ themeId }) => {
    const port = await findLiveServerPort();
    if (port) {
      const q = themeId ? `?themeId=${encodeURIComponent(themeId)}` : '';
      const data = await callLiveApi<{ materials: unknown[] }>(port, `/api/materials${q}`);
      return asTextResult({ mode: 'online_sse', port, materials: data.materials });
    }
    return asTextResult({ mode: 'offline_disk', materials: storage.listMaterials(themeId) });
  }
);

server.tool(
  'towriting_save_illustrations',
  '向指定文章推送 3–5 条 AI 生图插图推荐提示词（支持中英双语、建议插入位置与负面词；在线时即时刷新工作台）',
  {
    articleId: z.string().describe('文章 ID'),
    illustrations: z
      .array(
        z.object({
          title: z.string().describe('配图简短标题'),
          placement: z.string().describe('建议插入位置'),
          purpose: z.string().describe('画面用途说明'),
          aspectRatio: z.string().optional().default('16:9').describe('推荐比例，如 2.35:1 / 16:9 / 4:3 / 3:4 / 1:1'),
          promptZh: z.string().describe('完整中文生图提示词'),
          promptEn: z.string().describe('Complete English image generation prompt'),
          negativePrompt: z.string().optional().default('').describe('避坑负面提示词'),
        })
      )
      .min(1)
      .max(12)
      .describe('插图提示词推荐列表'),
  },
  async ({ articleId, illustrations }) => {
    const port = await findLiveServerPort();
    if (port) {
      const data = await callLiveApi<{ article: unknown; count: number }>(
        port,
        `/api/articles/${encodeURIComponent(articleId)}/illustrations`,
        {
          method: 'PUT',
          body: JSON.stringify({ illustrations, source: 'mcp' }),
        }
      );
      return asTextResult({ mode: 'online_sse', port, count: data.count, article: data.article });
    }

    const existing = storage.getArticle(articleId);
    if (!existing) throw new Error(`未找到文章: ${articleId}`);
    const cleaned: IllustrationPromptItem[] = illustrations.map((item, i) => ({
      id: `ill-mcp-${Date.now().toString(36)}-${i}-${crypto.randomBytes(2).toString('hex')}`,
      title: item.title.trim(),
      placement: item.placement.trim(),
      purpose: item.purpose.trim(),
      aspectRatio: (item.aspectRatio || (i === 0 ? '2.35:1' : '16:9')).trim(),
      promptZh: item.promptZh.trim(),
      promptEn: item.promptEn.trim(),
      negativePrompt: (item.negativePrompt || '').trim(),
      source: 'mcp',
      createdAt: new Date().toISOString(),
    }));
    const updated = storage.updateArticle(articleId, { illustrations: cleaned });
    return asTextResult({ mode: 'offline_disk', count: cleaned.length, article: updated });
  }
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('ToWriting MCP Server failed:', err);
  process.exit(1);
});
