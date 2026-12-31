import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Code2,
  Download,
  Edit3,
  Image as ImageIcon,
  Images,
  Palette,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type { MaterialItem, MaterialStyleFamily, ThemeConfig } from '@towriting/core';
import { api, fileToDataUrl } from '../lib/api';
import { HtmlSanitizerModal } from './HtmlSanitizerModal';
import { PosterStudioModal } from './PosterStudioModal';
import { InsertImageComposerModal } from './InsertImageComposerModal';
import { GalleryComposerModal } from './GalleryComposerModal';

interface MaterialPanelProps {
  themes: ThemeConfig[];
  activeThemeId: string;
  activeTheme: ThemeConfig;
  defaultTitle: string;
  materials: MaterialItem[];
  onRefresh: () => void;
  onInsert: (markdownSnippet: string) => void;
  onThemeImported?: (theme: ThemeConfig) => Promise<void> | void;
  onSetHeaderImage: (url: string, name: string) => void;
  onSetFooterImage: (url: string, name: string) => void;
  onNotify: (msg: string) => void;
}

const DEFAULT_COMMON_CATS = [
  '首图封面',
  '尾图落款',
  '透明线条',
  '包围装饰',
  '分割符',
  '印章角标',
  '艺术字',
  '动图GIF',
  '表情贴纸',
  '正文配图',
];

const STYLE_FILTERS: Array<{ id: 'all' | MaterialStyleFamily; label: string }> = [
  { id: 'all', label: '全风格' },
  { id: 'editorial', label: '极简刊物' },
  { id: 'oriental', label: '东方书卷' },
  { id: 'vintage', label: '复古票据' },
  { id: 'geometric', label: '几何现代' },
];

const COMPACT_CATEGORIES = new Set(['包围装饰', '分割符', '印章角标', '表情贴纸', '动图GIF']);
const FAV_STORAGE_KEY = 'towriting.materialFavorites';

const TINTABLE_ACCENTS = /#(0f766e|9e2a2b|8c5e34|4a5d52|2c3a3b|059669|c98a2e)/gi;

function loadFavorites(): string[] {
  try {
    const raw = localStorage.getItem(FAV_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

async function fetchSvgText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return await res.text();
}

function tintSvgText(svg: string, primaryHex: string): string {
  return svg.replace(TINTABLE_ACCENTS, primaryHex);
}

async function exportAssetAsPng(url: string, name: string, tintHex?: string): Promise<void> {
  const isSvg = /\.svg(\?|#|$)/i.test(url);
  let drawSrc = url;
  let revokeUrl = '';

  if (isSvg && tintHex) {
    const raw = await fetchSvgText(url);
    const tinted = tintSvgText(raw, tintHex);
    const blob = new Blob([tinted], { type: 'image/svg+xml;charset=utf-8' });
    drawSrc = URL.createObjectURL(blob);
    revokeUrl = drawSrc;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = 'anonymous';
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('图片加载失败'));
      el.src = drawSrc;
    });
    const w = img.naturalWidth || 600;
    const h = img.naturalHeight || 200;
    const scale = w >= 700 ? 2 : 3;
    const canvas = document.createElement('canvas');
    canvas.width = w * scale;
    canvas.height = h * scale;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('浏览器不支持 Canvas 导出');
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const link = document.createElement('a');
    const safeName = name.replace(/[\s/\\:*?"<>|]+/g, '-').slice(0, 32) || 'material';
    link.download = `${safeName}-2x.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  } finally {
    if (revokeUrl) URL.revokeObjectURL(revokeUrl);
  }
}

const TintedSvgThumb: React.FC<{ url: string; tintHex: string; alt?: string }> = ({ url, tintHex, alt = '' }) => {
  const [dataUri, setDataUri] = useState<string>(url);

  useEffect(() => {
    let active = true;
    if (!/\.svg(\?|#|$)/i.test(url)) {
      setDataUri(url);
      return;
    }
    fetchSvgText(url)
      .then((raw) => {
        if (!active) return;
        const tinted = tintSvgText(raw, tintHex);
        setDataUri(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(tinted)}`);
      })
      .catch(() => {
        if (active) setDataUri(url);
      });
    return () => {
      active = false;
    };
  }, [url, tintHex]);

  return (
    <img
      src={dataUri}
      alt={alt}
      loading="lazy"
      style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }}
    />
  );
};

export const MaterialPanel: React.FC<MaterialPanelProps> = ({
  themes,
  activeThemeId,
  activeTheme,
  defaultTitle,
  materials,
  onRefresh,
  onInsert,
  onThemeImported,
  onSetHeaderImage,
  onSetFooterImage,
  onNotify,
}) => {
  const [filterThemeId, setFilterThemeId] = useState<string>('common');
  const [categories, setCategories] = useState<string[]>(DEFAULT_COMMON_CATS);
  const [activeCat, setActiveCat] = useState<string>('全部');
  const [activeStyle, setActiveStyle] = useState<'all' | MaterialStyleFamily>('all');
  const [query, setQuery] = useState('');
  const [onlyFav, setOnlyFav] = useState(false);
  const [tintWithTheme, setTintWithTheme] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(loadFavorites);

  const [newCatOpen, setNewCatOpen] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [renamingCat, setRenamingCat] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');

  const [addingSnippet, setAddingSnippet] = useState(false);
  const [sanitizerOpen, setSanitizerOpen] = useState(false);
  const [studioOpen, setStudioOpen] = useState(false);
  const [studioInitBg, setStudioInitBg] = useState<string | undefined>(undefined);
  const [studioInitTpl, setStudioInitTpl] = useState<'header' | 'footer' | 'quote' | 'wordart' | 'stamp' | undefined>(undefined);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [composingItem, setComposingItem] = useState<MaterialItem | null>(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('透明线条');
  const [html, setHtml] = useState(
    '<section style="margin:16px 0;padding:3px 0 3px 14px;border-left:2.5px solid #0F766E;">\n  <p style="margin:0;font-size:14.5px;color:#000000;line-height:1.85;font-weight:600;"><span leaf="">在这里填写你的零底色板组件内容。</span></p>\n</section>'
  );
  const fileRef = useRef<HTMLInputElement>(null);

  const toggleFavorite = (item: MaterialItem) => {
    const key = `${item.themeId}/${item.id}`;
    setFavorites((prev) => {
      const next = prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key];
      try {
        localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore quota errors
      }
      return next;
    });
  };

  const loadCategories = async (tid: string) => {
    try {
      const res = await api.getMaterialCategories(tid);
      setCategories(
        res.categories.length ? res.categories : tid === 'common' ? DEFAULT_COMMON_CATS : ['首图', '尾图', '正文配图', '线条片段']
      );
    } catch {
      // ignore transient
    }
  };

  useEffect(() => {
    void loadCategories(filterThemeId);
    setActiveCat('全部');
    setActiveStyle('all');
  }, [filterThemeId]);

  const scopedByTheme = useMemo(() => materials.filter((m) => m.themeId === filterThemeId), [materials, filterThemeId]);

  const scoped = useMemo(() => {
    const q = query.trim().toLowerCase();
    return scopedByTheme.filter((m) => {
      if (activeCat !== '全部' && m.category !== activeCat) return false;
      if (activeStyle !== 'all' && m.style !== activeStyle) return false;
      if (onlyFav && !favorites.includes(`${m.themeId}/${m.id}`)) return false;
      if (q) {
        const hay = `${m.name} ${m.category} ${m.description || ''} ${(m.tags || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [scopedByTheme, activeCat, activeStyle, onlyFav, favorites, query]);

  const wideItems = useMemo(
    () => scoped.filter((m) => m.kind === 'snippet' || !COMPACT_CATEGORIES.has(m.category)),
    [scoped]
  );
  const compactItems = useMemo(
    () => scoped.filter((m) => m.kind === 'image' && COMPACT_CATEGORIES.has(m.category)),
    [scoped]
  );
  const allImages = useMemo(() => materials.filter((m) => m.kind === 'image' && m.url), [materials]);

  const openInStudio = (item: MaterialItem) => {
    if (!item.url) return;
    setStudioInitBg(item.url);
    if (item.category === '尾图落款') setStudioInitTpl('footer');
    else if (item.category === '印章角标') setStudioInitTpl('stamp');
    else if (item.category === '艺术字') setStudioInitTpl('wordart');
    else setStudioInitTpl('header');
    setStudioOpen(true);
  };

  const handleExportPng = async (item: MaterialItem) => {
    if (!item.url) return;
    try {
      await exportAssetAsPng(item.url, item.name, tintWithTheme ? activeTheme.palette.primary : undefined);
      onNotify(`已导出「${item.name}」高清 2x PNG`);
    } catch (err) {
      onNotify('导出 PNG 失败：' + (err as Error).message);
    }
  };

  const handleAddCategory = async () => {
    const trimmed = newCatName.trim();
    if (!trimmed) return;
    if (categories.includes(trimmed)) {
      onNotify(`分类「${trimmed}」已存在`);
      return;
    }
    try {
      const next = [...categories, trimmed];
      const res = await api.saveMaterialCategories(filterThemeId, next);
      setCategories(res.categories);
      setActiveCat(trimmed);
      setNewCatName('');
      setNewCatOpen(false);
      onNotify(`已新建素材分类「${trimmed}」`);
    } catch (err) {
      onNotify('新建分类失败：' + (err as Error).message);
    }
  };

  const handleRenameCategory = async () => {
    if (!renamingCat || !renameVal.trim()) return;
    const nextName = renameVal.trim();
    try {
      const res = await api.renameMaterialCategory(filterThemeId, renamingCat, nextName);
      setCategories(res.categories);
      if (activeCat === renamingCat) setActiveCat(nextName);
      setRenamingCat(null);
      setRenameVal('');
      onRefresh();
      onNotify(`已重命名为「${nextName}」`);
    } catch (err) {
      onNotify('重命名失败：' + (err as Error).message);
    }
  };

  const handleDeleteCategory = async (cat: string) => {
    try {
      const res = await api.deleteMaterialCategory(filterThemeId, cat);
      setCategories(res.categories);
      if (activeCat === cat) setActiveCat('全部');
      onRefresh();
      onNotify(
        res.reassignedCount > 0 ? `已删除分类「${cat}」，${res.reassignedCount} 个素材移至「未分类」` : `已删除分类「${cat}」`
      );
    } catch (err) {
      onNotify('删除分类失败：' + (err as Error).message);
    }
  };

  const handleSaveSnippet = async () => {
    if (!name.trim() || !html.trim()) {
      onNotify('请填写素材名称和 HTML 片段');
      return;
    }
    const targetCat = category.trim() || (activeCat !== '全部' ? activeCat : '线条片段');
    try {
      await api.saveSnippetMaterial({
        themeId: filterThemeId,
        name: name.trim(),
        category: targetCat,
        html: html.trim(),
      });
      setName('');
      setAddingSnippet(false);
      onRefresh();
      void loadCategories(filterThemeId);
      onNotify('已保存到素材库');
    } catch (err) {
      onNotify('保存失败：' + (err as Error).message);
    }
  };

  const handleUploadImages = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const uploadCat = activeCat !== '全部' ? activeCat : filterThemeId === 'common' ? '正文配图' : categories[0] || '正文配图';
    let okCount = 0;
    try {
      for (const file of files) {
        const dataUrl = await fileToDataUrl(file);
        await api.uploadImageMaterial({
          themeId: filterThemeId,
          name: file.name.replace(/\.[^.]+$/, ''),
          category: uploadCat,
          filename: file.name,
          dataUrl,
        });
        okCount++;
      }
      onRefresh();
      void loadCategories(filterThemeId);
      onNotify(`已批量上传 ${okCount} 张图片到「${uploadCat}」`);
    } catch (err) {
      onNotify('上传失败：' + (err as Error).message);
    } finally {
      e.target.value = '';
    }
  };

  const handleDelete = async (item: MaterialItem) => {
    try {
      await api.deleteMaterial(item.themeId, item.id);
      onRefresh();
      onNotify(`已删除素材「${item.name}」`);
    } catch (err) {
      onNotify('删除失败：' + (err as Error).message);
    }
  };

  const renderCard = (item: MaterialItem, compact: boolean) => {
    const favKey = `${item.themeId}/${item.id}`;
    const isFav = favorites.includes(favKey);
    const isSvg = Boolean(item.url && /\.svg(\?|#|$)/i.test(item.url));
    const thumbH = compact ? 54 : item.category === '透明线条' ? 38 : item.category === '首图封面' ? 76 : 64;

    return (
      <div
        key={favKey}
        style={{
          background: 'var(--sheet)',
          border: '1px solid var(--rule)',
          borderRadius: 6,
          padding: compact ? '6px 7px' : '8px 9px',
          display: 'flex',
          flexDirection: 'column',
          minWidth: 0,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 3 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
            {!compact && (item.kind === 'snippet' ? <Code2 size={11} color="var(--klein)" /> : <ImageIcon size={11} color="var(--ok)" />)}
            <span
              style={{
                fontSize: compact ? 11 : 12,
                fontWeight: 700,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
              title={item.description || item.name}
            >
              {item.name}
            </span>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', flexShrink: 0 }}>
            <button
              className="tw-btn tw-btn-subtle tw-btn-sm"
              style={{ border: 0, padding: '0 3px', height: 20, color: isFav ? '#D97706' : 'var(--ink-faint)' }}
              onClick={() => toggleFavorite(item)}
              aria-label={isFav ? '取消收藏' : '收藏素材'}
              title={isFav ? '取消收藏' : '收藏'}
            >
              <Star size={10.5} fill={isFav ? '#F59E0B' : 'none'} />
            </button>
            <button
              className="tw-btn tw-btn-subtle tw-btn-sm"
              style={{ border: 0, padding: '0 3px', height: 20 }}
              onClick={() => void handleDelete(item)}
              aria-label={`删除素材 ${item.name}`}
              title="删除"
            >
              <Trash2 size={10.5} />
            </button>
          </div>
        </div>

        {!compact && (
          <div style={{ fontSize: 10, color: 'var(--ink-muted)', fontFamily: 'var(--font-mono)', margin: '2px 0 5px' }}>
            {item.category} · {item.kind === 'snippet' ? 'HTML' : isSvg ? 'SVG' : 'IMG'}
            {item.style ? ` · ${STYLE_FILTERS.find((s) => s.id === item.style)?.label || item.style}` : ''}
          </div>
        )}

        {item.kind === 'image' && item.url && (
          <div
            style={{
              width: '100%',
              height: thumbH,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: 4,
              border: '1px solid var(--rule-soft)',
              marginTop: compact ? 5 : 0,
              marginBottom: 6,
              padding: compact ? 4 : 5,
              background: 'repeating-conic-gradient(#F3F1EA 0% 25%, #FFFFFF 0% 50%) 50% / 12px 12px',
              overflow: 'hidden',
            }}
          >
            {tintWithTheme && isSvg ? (
              <TintedSvgThumb url={item.url} tintHex={activeTheme.palette.primary} alt={item.name} />
            ) : (
              <img
                src={item.url}
                alt={item.name}
                loading="lazy"
                style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain', display: 'block' }}
              />
            )}
          </div>
        )}

        {item.kind === 'snippet' && item.html && (
          <div
            style={{
              maxHeight: 74,
              overflow: 'hidden',
              border: '1px solid var(--rule-soft)',
              borderRadius: 4,
              background: '#fff',
              padding: 4,
              marginBottom: 6,
              pointerEvents: 'none',
            }}
          >
            <div style={{ transform: 'scale(0.62)', transformOrigin: 'top left', width: '161%' }} dangerouslySetInnerHTML={{ __html: item.html }} />
          </div>
        )}

        {item.kind === 'image' && item.url ? (
          <div style={{ display: 'flex', gap: 3, flexWrap: compact ? 'nowrap' : 'wrap' }}>
            <button
              className="tw-btn tw-btn-primary tw-btn-sm"
              style={{ flex: 1, padding: '0 4px', fontSize: 10.5, height: 24, boxShadow: 'none' }}
              onClick={() => setComposingItem(item)}
              title="自定义大小、对齐，或上下夹击/左右包围文字"
            >
              插入
            </button>
            {!compact && (
              <>
                <button className="tw-btn tw-btn-subtle tw-btn-sm" style={{ padding: '0 5px', fontSize: 10.5, height: 24 }} onClick={() => onSetHeaderImage(item.url!, item.name)}>
                  首图
                </button>
                <button className="tw-btn tw-btn-subtle tw-btn-sm" style={{ padding: '0 5px', fontSize: 10.5, height: 24 }} onClick={() => onSetFooterImage(item.url!, item.name)}>
                  尾图
                </button>
              </>
            )}
            <button
              className="tw-btn tw-btn-subtle tw-btn-sm"
              style={{ padding: '0 5px', fontSize: 10.5, height: 24 }}
              onClick={() => openInStudio(item)}
              title="带入创作工坊二次排版加字"
              aria-label="在创作工坊中编辑"
            >
              <Wand2 size={10.5} />
            </button>
            <button
              className="tw-btn tw-btn-subtle tw-btn-sm"
              style={{ padding: '0 5px', fontSize: 10.5, height: 24 }}
              onClick={() => void handleExportPng(item)}
              title={tintWithTheme ? '按当前主题色导出 2x PNG' : '导出高清 2x PNG'}
              aria-label="导出 2x PNG"
            >
              <Download size={10.5} />
            </button>
          </div>
        ) : (
          <button
            className="tw-btn tw-btn-subtle tw-btn-sm"
            style={{ width: '100%', height: 24, fontSize: 11 }}
            onClick={() => onInsert(`\n\n:::material[${item.themeId}/${item.id}]:::\n\n`)}
          >
            插入到正文
          </button>
        )}
      </div>
    );
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div style={{ padding: '10px 10px 8px', borderBottom: '1px solid var(--rule-soft)' }}>
        <div style={{ display: 'flex', gap: 5, marginBottom: 6 }}>
          <select
            className="tw-select"
            style={{ height: 28, padding: '2px 8px', fontSize: 12, fontWeight: 600 }}
            value={filterThemeId}
            onChange={(e) => setFilterThemeId(e.target.value)}
          >
            <option value="common">通用素材（全主题共用）</option>
            {themes.map((t) => (
              <option key={t.id} value={t.id}>
                主题：{t.name}
              </option>
            ))}
          </select>
        </div>

        {/* 工具栏 */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, marginBottom: 5 }}>
          <button
            className="tw-btn tw-btn-primary tw-btn-sm"
            onClick={() => {
              setStudioInitBg(undefined);
              setStudioInitTpl(undefined);
              setStudioOpen(true);
            }}
            title="打开创作工坊：首图/尾图/金句/艺术字/印章 2x 高清本地导出"
          >
            <Palette size={11} /> 创作工坊
          </button>
          <button className="tw-btn tw-btn-sm" onClick={() => setSanitizerOpen(true)} title="HTML / 富文本清洗或蒸馏导入">
            <Sparkles size={11} /> 蒸馏导入
          </button>
        </div>
        <button
          className="tw-btn tw-btn-subtle tw-btn-sm"
          style={{ width: '100%', marginBottom: 5 }}
          onClick={() => setGalleryOpen(true)}
          title="插入左右滑动多图、多图自动轮播、点击展开图片"
        >
          <Images size={11} /> 互动图集（滑图 / 轮播 / 展开）
        </button>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, marginBottom: 7 }}>
          <button className="tw-btn tw-btn-subtle tw-btn-sm" onClick={() => fileRef.current?.click()} title="批量上传图片、SVG、GIF">
            <Upload size={11} /> 批量传图
          </button>
          <button className="tw-btn tw-btn-subtle tw-btn-sm" onClick={() => setAddingSnippet((v) => !v)} title="新增合规 HTML 片段">
            <Plus size={11} /> 组件片段
          </button>
          <input ref={fileRef} type="file" accept="image/*,.svg,.gif" multiple hidden onChange={handleUploadImages} />
        </div>

        {/* 搜索框 */}
        <div style={{ position: 'relative', marginBottom: 6 }}>
          <Search size={12} color="var(--ink-faint)" style={{ position: 'absolute', left: 8, top: 7, pointerEvents: 'none' }} />
          <input
            className="tw-input"
            style={{ height: 26, fontSize: 11.5, paddingLeft: 26, paddingRight: query ? 24 : 8 }}
            placeholder="搜名称、风格、标签…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="搜索素材"
          />
          {query && (
            <button
              style={{
                position: 'absolute',
                right: 6,
                top: 5,
                border: 0,
                background: 'none',
                padding: 0,
                cursor: 'pointer',
                color: 'var(--ink-muted)',
              }}
              onClick={() => setQuery('')}
              aria-label="清空搜索"
            >
              <X size={12} />
            </button>
          )}
        </div>

        {/* 风格族与快捷筛选 */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginBottom: 6, alignItems: 'center' }}>
          {STYLE_FILTERS.map((sf) => (
            <button
              key={sf.id}
              className={`tw-cat-chip ${activeStyle === sf.id ? 'active' : ''}`}
              style={{ fontSize: 10.5, padding: '2px 7px' }}
              onClick={() => setActiveStyle(sf.id)}
            >
              {sf.label}
            </button>
          ))}
          <button
            className={`tw-cat-chip ${onlyFav ? 'active' : ''}`}
            style={{ fontSize: 10.5, padding: '2px 6px' }}
            onClick={() => setOnlyFav((v) => !v)}
            title="只看收藏素材"
          >
            <Star size={10} fill={onlyFav ? 'currentColor' : 'none'} /> 收藏
          </button>
          <button
            className={`tw-cat-chip ${tintWithTheme ? 'active' : ''}`}
            style={{ fontSize: 10.5, padding: '2px 6px' }}
            onClick={() => setTintWithTheme((v) => !v)}
            title="动态将 SVG 素材点缀色预览/导出为当前主题主色"
          >
            <Palette size={10} /> 随主题色
          </button>
        </div>

        {/* 分类筛选 */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
          <button className={`tw-cat-chip ${activeCat === '全部' ? 'active' : ''}`} onClick={() => setActiveCat('全部')}>
            全部 ({scopedByTheme.length})
          </button>
          {categories.map((cat) => (
            <button key={cat} className={`tw-cat-chip ${activeCat === cat ? 'active' : ''}`} onClick={() => setActiveCat(cat)}>
              {cat}
            </button>
          ))}
          <button
            className="tw-cat-chip"
            style={{ borderStyle: 'dashed', color: 'var(--klein)' }}
            onClick={() => setNewCatOpen((v) => !v)}
            title="自定义新分类"
          >
            + 分类
          </button>
        </div>

        {activeCat !== '全部' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6, fontSize: 10.5, color: 'var(--ink-muted)' }}>
            <span>当前分类：{activeCat}</span>
            <button
              className="tw-btn tw-btn-subtle"
              style={{ height: 18, padding: '0 4px', fontSize: 10, border: 0 }}
              onClick={() => {
                setRenamingCat(activeCat);
                setRenameVal(activeCat);
              }}
              title="重命名分类"
            >
              <Edit3 size={10} />
            </button>
            <button
              className="tw-btn tw-btn-subtle"
              style={{ height: 18, padding: '0 4px', fontSize: 10, border: 0 }}
              onClick={() => void handleDeleteCategory(activeCat)}
              title="删除此分类（素材移至未分类）"
            >
              <Trash2 size={10} />
            </button>
          </div>
        )}

        {newCatOpen && (
          <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
            <input
              className="tw-input"
              style={{ height: 24, fontSize: 11 }}
              placeholder="新分类名"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleAddCategory(); }}
            />
            <button className="tw-btn tw-btn-primary tw-btn-sm" style={{ height: 24 }} onClick={() => void handleAddCategory()}>
              添加
            </button>
          </div>
        )}

        {renamingCat && (
          <div style={{ display: 'flex', gap: 4, marginTop: 6 }}>
            <input
              className="tw-input"
              style={{ height: 24, fontSize: 11 }}
              value={renameVal}
              onChange={(e) => setRenameVal(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') void handleRenameCategory(); }}
            />
            <button className="tw-btn tw-btn-primary tw-btn-sm" style={{ height: 24 }} onClick={() => void handleRenameCategory()}>
              改名
            </button>
            <button className="tw-btn tw-btn-subtle tw-btn-sm" style={{ height: 24, padding: '0 5px' }} onClick={() => setRenamingCat(null)}>
              <X size={10} />
            </button>
          </div>
        )}
      </div>

      {addingSnippet && (
        <div style={{ padding: 10, borderBottom: '1px solid var(--rule)', background: 'var(--sheet)' }}>
          <input
            className="tw-input"
            placeholder="素材名称，如：左线重点句"
            value={name}
            onChange={(e) => setName(e.target.value)}
            style={{ marginBottom: 6, fontSize: 12 }}
          />
          <input
            className="tw-input"
            list="tw-mat-cats"
            placeholder="分类"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            style={{ marginBottom: 6, fontSize: 12 }}
          />
          <datalist id="tw-mat-cats">
            {categories.map((c) => (<option key={c} value={c} />))}
          </datalist>
          <textarea
            className="tw-textarea"
            value={html}
            onChange={(e) => setHtml(e.target.value)}
            style={{ fontFamily: 'var(--font-mono)', fontSize: 11, minHeight: 80, marginBottom: 6 }}
          />
          <div style={{ display: 'flex', gap: 6 }}>
            <button className="tw-btn tw-btn-primary tw-btn-sm" style={{ flex: 1 }} onClick={() => void handleSaveSnippet()}>
              保存片段
            </button>
            <button className="tw-btn tw-btn-subtle tw-btn-sm" onClick={() => setAddingSnippet(false)}>
              取消
            </button>
          </div>
        </div>
      )}

      <div className="tw-scroll" style={{ padding: 8 }}>
        {scoped.length === 0 ? (
          <div style={{ padding: '24px 12px', textAlign: 'center', fontSize: 12, color: 'var(--ink-muted)', lineHeight: 1.7 }}>
            没有匹配的素材。试试切换风格筛选、清空搜索词，或点「创作工坊」现场生成一个。
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {wideItems.length > 0 && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {wideItems.map((item) => renderCard(item, false))}
              </div>
            )}
            {compactItems.length > 0 && (
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
                {compactItems.map((item) => renderCard(item, true))}
              </div>
            )}
          </div>
        )}
      </div>

      {sanitizerOpen && (
        <HtmlSanitizerModal
          themes={themes}
          defaultThemeId={filterThemeId === 'common' ? activeThemeId : filterThemeId}
          categories={categories}
          onClose={() => setSanitizerOpen(false)}
          onSaved={() => {
            onRefresh();
            void loadCategories(filterThemeId);
          }}
          onThemeImported={onThemeImported}
          onNotify={onNotify}
        />
      )}

      {galleryOpen && (
        <GalleryComposerModal
          activeTheme={activeTheme}
          imageMaterials={allImages}
          onClose={() => setGalleryOpen(false)}
          onInsert={onInsert}
          onRefreshMaterials={() => {
            onRefresh();
            if (filterThemeId === 'common') void loadCategories('common');
          }}
          onNotify={onNotify}
        />
      )}

      {studioOpen && (
        <PosterStudioModal
          activeTheme={activeTheme}
          defaultTitle={defaultTitle}
          initialBgImage={studioInitBg}
          initialTpl={studioInitTpl}
          onClose={() => {
            setStudioOpen(false);
            setStudioInitBg(undefined);
            setStudioInitTpl(undefined);
          }}
          onSavedMaterial={() => {
            onRefresh();
            if (filterThemeId === 'common') void loadCategories('common');
          }}
          onInsertMarkdown={onInsert}
          onSetHeaderImage={onSetHeaderImage}
          onSetFooterImage={onSetFooterImage}
          onNotify={onNotify}
        />
      )}

      {composingItem && (
        <InsertImageComposerModal
          item={composingItem}
          allImages={allImages}
          onClose={() => setComposingItem(null)}
          onInsert={onInsert}
        />
      )}
    </div>
  );
};
