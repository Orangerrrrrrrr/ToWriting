import type {
  AnnotationItem,
  ArticleDocument,
  ArticleSummary,
  DiagnosticPreset,
  IllustrationPreferences,
  IllustrationPromptItem,
  MaterialItem,
  PublicAppConfig,
  SanitizeResult,
  ThemeConfig,
  ThemeMetadata,
} from '@towriting/core';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const resp = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers || {}),
    },
  });
  const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string } & T;
  if (!resp.ok || data.ok === false) {
    throw new Error(data.error || `请求失败 (${resp.status})`);
  }
  return data;
}

export const api = {
  getHealth: () => request<{ port: number; mcpEntry: string; dataDir: string }>('/api/health'),
  getThemes: () => request<{ themes: ThemeMetadata[]; themeConfigs: ThemeConfig[] }>('/api/themes'),
  createTheme: (theme: ThemeConfig) =>
    request<{ theme: ThemeConfig; themes: ThemeMetadata[]; themeConfigs: ThemeConfig[] }>('/api/themes', {
      method: 'POST',
      body: JSON.stringify({ theme }),
    }),
  updateTheme: (id: string, theme: ThemeConfig) =>
    request<{ theme: ThemeConfig; themes: ThemeMetadata[]; themeConfigs: ThemeConfig[] }>(
      `/api/themes/${encodeURIComponent(id)}`,
      { method: 'PUT', body: JSON.stringify({ theme }) }
    ),
  deleteTheme: (id: string) =>
    request<{ ok: boolean; themes: ThemeMetadata[]; themeConfigs: ThemeConfig[] }>(
      `/api/themes/${encodeURIComponent(id)}`,
      { method: 'DELETE' }
    ),
  getConfig: () => request<{ config: PublicAppConfig; mcpEntry: string }>('/api/config'),
  saveConfig: (payload: {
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
  }) => request<{ config: PublicAppConfig }>('/api/config', { method: 'PUT', body: JSON.stringify(payload) }),
  testChannel: (payload: {
    id?: string;
    name?: string;
    provider: 'openai_compatible' | 'gemini' | 'anthropic';
    baseUrl: string;
    apiKey?: string;
    model: string;
    temperature?: number;
  }) =>
    request<{ result: { latencyMs: number; endpoint: string; model: string; replyPreview: string } }>(
      '/api/config/test',
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  listArticles: () => request<{ articles: ArticleSummary[] }>('/api/articles'),
  getArticle: (id: string) => request<{ article: ArticleDocument }>(`/api/articles/${encodeURIComponent(id)}`),
  createArticle: (payload?: { title?: string; themeId?: string; markdown?: string }) =>
    request<{ article: ArticleDocument }>('/api/articles', { method: 'POST', body: JSON.stringify(payload || {}) }),
  updateArticle: (
    id: string,
    payload: { markdown?: string; annotations?: AnnotationItem[]; meta?: Record<string, unknown> }
  ) =>
    request<{ article: ArticleDocument }>(`/api/articles/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify({ ...payload, source: 'web' }),
    }),
  deleteArticle: (id: string) =>
    request<{ ok: boolean }>(`/api/articles/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  analyzeArticle: (id: string, markdown: string, mode: 'merge' | 'replace' = 'replace') =>
    request<{ article: ArticleDocument; foundCount: number; channelName: string; presetName: string }>(
      `/api/articles/${encodeURIComponent(id)}/analyze`,
      { method: 'POST', body: JSON.stringify({ markdown, mode }) }
    ),

  generateIllustrations: (
    id: string,
    payload: {
      title?: string;
      markdown?: string;
      mode?: 'auto' | 'ai' | 'local';
      preferences: Partial<IllustrationPreferences>;
    }
  ) =>
    request<{
      article: ArticleDocument;
      illustrations: IllustrationPromptItem[];
      usedFallback: boolean;
      source: 'ai' | 'local';
      channelName: string;
    }>(`/api/articles/${encodeURIComponent(id)}/illustrations`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  saveIllustrations: (id: string, illustrations: IllustrationPromptItem[]) =>
    request<{ article: ArticleDocument; count: number }>(
      `/api/articles/${encodeURIComponent(id)}/illustrations`,
      { method: 'PUT', body: JSON.stringify({ illustrations, source: 'web' }) }
    ),

  uploadArticleImage: (id: string, filename: string, dataUrl: string) =>
    request<{ src?: string; url: string; filename: string }>(
      `/api/articles/${encodeURIComponent(id)}/images`,
      { method: 'POST', body: JSON.stringify({ filename, dataUrl }) }
    ),

  importDraft: (filename: string, contentBase64: string, themeId: string) =>
    request<{ article: ArticleDocument; warnings: string[] }>('/api/import', {
      method: 'POST',
      body: JSON.stringify({ filename, contentBase64, themeId }),
    }),

  listMaterials: (themeId?: string) =>
    request<{ materials: MaterialItem[]; categories?: string[] }>(
      themeId ? `/api/materials?themeId=${encodeURIComponent(themeId)}` : '/api/materials'
    ),
  getMaterialCategories: (themeId: string) =>
    request<{ themeId: string; categories: string[] }>(
      `/api/materials/categories?themeId=${encodeURIComponent(themeId)}`
    ),
  saveMaterialCategories: (themeId: string, categories: string[]) =>
    request<{ themeId: string; categories: string[] }>('/api/materials/categories', {
      method: 'PUT',
      body: JSON.stringify({ themeId, categories }),
    }),
  renameMaterialCategory: (themeId: string, oldName: string, newName: string) =>
    request<{ themeId: string; categories: string[]; updatedCount: number }>('/api/materials/categories/rename', {
      method: 'POST',
      body: JSON.stringify({ themeId, oldName, newName }),
    }),
  deleteMaterialCategory: (themeId: string, name: string) =>
    request<{ themeId: string; categories: string[]; reassignedCount: number }>('/api/materials/categories/delete', {
      method: 'POST',
      body: JSON.stringify({ themeId, name }),
    }),
  sanitizeHtml: (html: string, mapToThemeId?: string) =>
    request<{ result: SanitizeResult }>('/api/materials/sanitize', {
      method: 'POST',
      body: JSON.stringify({ html, mapToThemeId }),
    }),
  saveSnippetMaterial: (payload: {
    themeId: string;
    id?: string;
    name: string;
    category: string;
    description?: string;
    html: string;
  }) => request<{ material: MaterialItem }>('/api/materials/snippet', { method: 'POST', body: JSON.stringify(payload) }),
  uploadImageMaterial: (payload: {
    themeId: string;
    name: string;
    category: string;
    description?: string;
    filename: string;
    dataUrl: string;
  }) => request<{ material: MaterialItem }>('/api/materials/image', { method: 'POST', body: JSON.stringify(payload) }),
  deleteMaterial: (themeId: string, id: string) =>
    request<{ ok: boolean }>(`/api/materials/${encodeURIComponent(themeId)}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    }),
};

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}
