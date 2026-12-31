import type { ThemeConfig, ThemeMetadata, ThemeRenderer } from '../types.js';
import {
  BUILTIN_THEME_CONFIGS,
  DEFAULT_STARTER_THEMES,
  buildThemeRenderer,
} from '../theme-schema.js';

const BUILTIN_RENDERER_MAP = new Map<string, ThemeRenderer>(
  BUILTIN_THEME_CONFIGS.map((cfg) => [cfg.id, buildThemeRenderer(cfg)])
);
const FALLBACK_RENDERER: ThemeRenderer = buildThemeRenderer(DEFAULT_STARTER_THEMES[0]);

const CUSTOM_THEME_CONFIG_MAP = new Map<string, ThemeConfig>();
const THEME_MAP = new Map<string, ThemeRenderer>();

function rebuildThemeMap(): void {
  THEME_MAP.clear();
  // 原创与自定义 JSON 主题优先
  for (const [id, cfg] of CUSTOM_THEME_CONFIG_MAP.entries()) {
    if (BUILTIN_RENDERER_MAP.has(id)) continue;
    THEME_MAP.set(id, buildThemeRenderer(cfg));
  }
  for (const [id, renderer] of BUILTIN_RENDERER_MAP.entries()) {
    THEME_MAP.set(id, renderer);
  }
}

// 初始化加载原创默认 JSON 主题作为默认种子
for (const cfg of DEFAULT_STARTER_THEMES) {
  CUSTOM_THEME_CONFIG_MAP.set(cfg.id, cfg);
}
rebuildThemeMap();

export function getTheme(themeId: string): ThemeRenderer {
  return THEME_MAP.get(themeId) ?? THEME_MAP.get('kepu-plain') ?? FALLBACK_RENDERER;
}

export function listThemes(): ThemeMetadata[] {
  return Array.from(THEME_MAP.values()).map((t) => t.meta);
}

export function listThemeConfigs(): ThemeConfig[] {
  const custom = Array.from(CUSTOM_THEME_CONFIG_MAP.values());
  return [...custom, ...BUILTIN_THEME_CONFIGS];
}

export function getThemeConfig(themeId: string): ThemeConfig | undefined {
  return CUSTOM_THEME_CONFIG_MAP.get(themeId) ?? BUILTIN_THEME_CONFIGS.find((c) => c.id === themeId);
}

export function registerTheme(theme: ThemeRenderer): void {
  THEME_MAP.set(theme.meta.id, theme);
}

export function registerJsonTheme(config: ThemeConfig): void {
  if (BUILTIN_RENDERER_MAP.has(config.id)) return;
  CUSTOM_THEME_CONFIG_MAP.set(config.id, config);
  rebuildThemeMap();
}

export function unregisterTheme(themeId: string): boolean {
  if (BUILTIN_RENDERER_MAP.has(themeId)) return false;
  const removed = CUSTOM_THEME_CONFIG_MAP.delete(themeId);
  if (removed) rebuildThemeMap();
  return removed;
}

export function syncCustomThemes(configs: ThemeConfig[]): void {
  CUSTOM_THEME_CONFIG_MAP.clear();
  for (const cfg of configs) {
    if (!BUILTIN_RENDERER_MAP.has(cfg.id)) {
      CUSTOM_THEME_CONFIG_MAP.set(cfg.id, cfg);
    }
  }
  rebuildThemeMap();
}
