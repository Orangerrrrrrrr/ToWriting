import React, { useRef, useState } from 'react';
import { FilePlus2, FileText, FolderOpen, Layers, Palette, Trash2 } from 'lucide-react';
import type { ArticleMeta, ArticleSummary, MaterialItem, ThemeConfig } from '@towriting/core';
import { MaterialPanel } from './MaterialPanel';
import { ThemeTunerPanel } from './ThemeTunerPanel';

interface LeftSidebarProps {
  articles: ArticleSummary[];
  activeArticleId: string | null;
  activeArticleMeta: ArticleMeta | null;
  articleMarkdown: string;
  onUpdateMarkdown: (next: string) => void;
  defaultAuthor: string;
  defaultAuthorBio: string;
  onSelectArticle: (id: string) => void;
  onCreateArticle: () => void;
  onImportFile: (file: File) => void;
  onDeleteArticle: (id: string) => void;
  themes: ThemeConfig[];
  activeThemeId: string;
  activeTheme: ThemeConfig;
  draftTheme: ThemeConfig;
  hasArticleOverride: boolean;
  isThemeDirty: boolean;
  onDraftThemeChange: (next: ThemeConfig) => void;
  onResetDraftTheme: () => void;
  onApplyArticleOverride: (cfg: ThemeConfig) => void;
  onClearArticleOverride: () => void;
  onSaveTheme: (cfg: ThemeConfig) => Promise<void>;
  onImportTheme: (cfg: ThemeConfig) => Promise<void>;
  onCloneTheme: (cfg: ThemeConfig, newName: string) => Promise<void>;
  onDeleteTheme: (themeId: string) => Promise<void>;
  onUpdateArticleMeta: (patch: Partial<Pick<ArticleMeta, 'author' | 'authorBio' | 'headerImage' | 'footerImage' | 'layout' | 'themeOverride'>>) => void;
  illustrationCount?: number;
  onOpenIllustrations?: () => void;
  materials: MaterialItem[];
  onRefreshMaterials: () => void;
  onInsertMaterial: (snippet: string) => void;
  onNotify: (msg: string) => void;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  articles,
  activeArticleId,
  activeArticleMeta,
  articleMarkdown,
  onUpdateMarkdown,
  defaultAuthor,
  defaultAuthorBio,
  onSelectArticle,
  onCreateArticle,
  onImportFile,
  onDeleteArticle,
  themes,
  activeThemeId,
  activeTheme,
  draftTheme,
  hasArticleOverride,
  isThemeDirty,
  onDraftThemeChange,
  onResetDraftTheme,
  onApplyArticleOverride,
  onClearArticleOverride,
  onSaveTheme,
  onImportTheme,
  onCloneTheme,
  onDeleteTheme,
  onUpdateArticleMeta,
  illustrationCount,
  onOpenIllustrations,
  materials,
  onRefreshMaterials,
  onInsertMaterial,
  onNotify,
}) => {
  const [tab, setTab] = useState<'drafts' | 'materials' | 'layout'>('drafts');
  const importRef = useRef<HTMLInputElement>(null);

  const imageMaterials = materials.filter((m) => m.kind === 'image' && m.url);

  return (
    <aside className="tw-left-rail">
      <div className="tw-pane-header" style={{ padding: '0 8px' }}>
        <div className="tw-seg" style={{ width: '100%' }}>
          <button
            className={`tw-seg-btn ${tab === 'drafts' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center', padding: '4px 4px', fontSize: 11 }}
            onClick={() => setTab('drafts')}
          >
            <FileText size={11} /> 草稿
          </button>
          <button
            className={`tw-seg-btn ${tab === 'materials' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center', padding: '4px 4px', fontSize: 11 }}
            onClick={() => setTab('materials')}
          >
            <Layers size={11} /> 素材
          </button>
          <button
            className={`tw-seg-btn ${tab === 'layout' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center', padding: '4px 4px', fontSize: 11 }}
            onClick={() => setTab('layout')}
          >
            <Palette size={11} /> 排版
          </button>
        </div>
      </div>

      <div key={tab} className="tw-panel-enter" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
      {tab === 'drafts' ? (
        <>
          <div style={{ padding: '10px 10px 8px', display: 'flex', gap: 6, borderBottom: '1px solid var(--rule-soft)' }}>
            <button className="tw-btn tw-btn-sm" style={{ flex: 1 }} onClick={onCreateArticle}>
              <FilePlus2 size={12} /> 新建稿件
            </button>
            <button
              className="tw-btn tw-btn-subtle tw-btn-sm"
              onClick={() => importRef.current?.click()}
              title="导入 .md / .txt / .docx"
            >
              <FolderOpen size={12} /> 导入
            </button>
            <input
              ref={importRef}
              type="file"
              accept=".md,.markdown,.txt,.docx"
              hidden
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportFile(file);
                e.target.value = '';
              }}
            />
          </div>
          <div className="tw-scroll">
            {articles.map((art) => {
              const isActive = art.id === activeArticleId;
              const c = art.annotationCounts;
              const dateStr = art.updatedAt.slice(5, 16).replace('T', ' ');
              return (
                <div
                  key={art.id}
                  className={`tw-list-item ${isActive ? 'active' : ''}`}
                  onClick={() => onSelectArticle(art.id)}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 6 }}>
                    <p className="tw-list-title">{art.title || '未命名稿件'}</p>
                    {articles.length > 1 && (
                      <button
                        className="tw-btn tw-btn-subtle"
                        style={{ height: 22, width: 22, padding: 0, border: 0, flexShrink: 0, opacity: 0.6 }}
                        title="删除稿件"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteArticle(art.id);
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                  <div className="tw-list-meta">
                    <span>{art.wordCount} 字</span>
                    <span>{dateStr}</span>
                  </div>
                  {(c.highlight > 0 || c.conflict > 0 || c.grammar > 0 || c.keyword > 0) && (
                    <div className="tw-mini-pills">
                      {c.highlight > 0 && <span className="tw-mini-pill hl">精 {c.highlight}</span>}
                      {c.conflict > 0 && <span className="tw-mini-pill cf">冲 {c.conflict}</span>}
                      {c.grammar > 0 && <span className="tw-mini-pill gr">病 {c.grammar}</span>}
                      {c.keyword > 0 && <span className="tw-mini-pill kw">词 {c.keyword}</span>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      ) : tab === 'materials' ? (
        <MaterialPanel
          themes={themes}
          activeThemeId={activeThemeId}
          activeTheme={draftTheme}
          defaultTitle={activeArticleMeta?.title || ''}
          materials={materials}
          onRefresh={onRefreshMaterials}
          onInsert={onInsertMaterial}
          onThemeImported={onImportTheme}
          onSetHeaderImage={(url, name) => {
            onUpdateArticleMeta({
              headerImage: url,
              layout: { ...(activeArticleMeta?.layout ?? {}), showHeaderImage: true },
            });
            onNotify(`已将「${name}」设为本文首图`);
          }}
          onSetFooterImage={(url, name) => {
            onUpdateArticleMeta({
              footerImage: url,
              layout: { ...(activeArticleMeta?.layout ?? {}), showFooterImage: true },
            });
            onNotify(`已将「${name}」设为本文尾图`);
          }}
          onNotify={onNotify}
        />
      ) : (
        <ThemeTunerPanel
          articleId={activeArticleId}
          articleMeta={activeArticleMeta}
          articleMarkdown={articleMarkdown}
          onUpdateMarkdown={onUpdateMarkdown}
          defaultAuthor={defaultAuthor}
          defaultAuthorBio={defaultAuthorBio}
          activeTheme={activeTheme}
          draftTheme={draftTheme}
          hasArticleOverride={hasArticleOverride}
          isThemeDirty={isThemeDirty}
          imageMaterials={imageMaterials}
          onDraftChange={onDraftThemeChange}
          onResetDraft={onResetDraftTheme}
          onApplyArticleOverride={onApplyArticleOverride}
          onClearArticleOverride={onClearArticleOverride}
          onSaveTheme={onSaveTheme}
          onCloneTheme={onCloneTheme}
          onDeleteTheme={onDeleteTheme}
          onUpdateArticleMeta={onUpdateArticleMeta}
          illustrationCount={illustrationCount}
          onOpenIllustrations={onOpenIllustrations}
          onNotify={onNotify}
        />
      )}
      </div>
    </aside>
  );
};
